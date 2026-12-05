// Calc pad, native shell. Loads the same calc_pad.html as the web version, unchanged.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL, fileURLToPath } = require('url');

// Packaged: the tools sit in resources/tools. From source: they are the repo's own files.
const TOOLS = app.isPackaged ? path.join(process.resourcesPath, 'tools') : path.join(__dirname, '..');
const PAGE = path.join(TOOLS, 'calc_pad.html');
const DEV = !app.isPackaged || process.argv.includes('--devtools');

let win = null;

/* ---- Window size and position, kept between runs ---- */
const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (s.width >= 400 && s.height >= 300) return s;
  } catch {}
  return { width: 1400, height: 900 };
}
function saveState() {
  if (!win || win.isDestroyed()) return;
  const s = { ...win.getNormalBounds(), maximized: win.isMaximized() };
  try { fs.writeFileSync(stateFile(), JSON.stringify(s)); } catch {}
}

/* ---- Folder projects ----
   A folder the user has picked is a project: its *.calc.html files are its calcs. The page
   asks for everything through these calls, and only for folders picked in the folder dialog
   (kept in folders.json) and only for calc files directly inside them. */
const EXT = '.calc.html', META = '.calcpad.json';
const SOURCE_RE = /<script type="application\/json" id="calcpad-source">([^]*?)<\/script>/;
const foldersFile = () => path.join(app.getPath('userData'), 'folders.json');
let allowed = null;
function folders() {
  if (!allowed) {
    try { allowed = new Set(JSON.parse(fs.readFileSync(foldersFile(), 'utf8')).filter(x => typeof x === 'string')); }
    catch { allowed = new Set(); }
  }
  return allowed;
}
function keepFolders() {
  try { fs.writeFileSync(foldersFile(), JSON.stringify([...folders()])); } catch {}
}
function dirOf(dir) {
  if (typeof dir !== 'string' || !folders().has(dir)) throw new Error('That folder has not been opened in Calc pad');
  return dir;
}
function fileIn(dir, name) {
  dirOf(dir);
  if (typeof name !== 'string' || !name || name !== path.basename(name) || name.startsWith('.') || !name.toLowerCase().endsWith(EXT))
    throw new Error('Not a calc file name');
  return path.join(dir, name);
}
// Writes through a temporary file, so a crash can't leave half a file behind
function writeWhole(file, text) {
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.' + process.pid + '.tmp');
  try {
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch {}
    throw e;
  }
}
const folderOps = {
  async pick() {
    const r = await dialog.showOpenDialog(win, { title: 'Open a folder as a project', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const dir = path.resolve(r.filePaths[0]);
    folders().add(dir);
    keepFolders();
    return { path: dir, name: path.basename(dir) || dir };
  },
  // Every calc in the folder with its source, and the folder's layout file
  load(dir) {
    let names;
    try { names = fs.readdirSync(dirOf(dir)); } catch (e) { return { ok: false, error: e.code === 'ENOENT' ? 'Folder not found' : e.message }; }
    const files = [];
    for (const name of names) {
      if (name.startsWith('.') || !name.toLowerCase().endsWith(EXT)) continue;
      try {
        const file = path.join(dir, name), st = fs.statSync(file);
        if (!st.isFile() || st.size > 64e6) continue;
        const raw = fs.readFileSync(file, 'utf8'), m = SOURCE_RE.exec(raw);
        let text = null;
        try { text = m ? JSON.parse(m[1]) : null; } catch {}
        files.push({
          name,
          text: typeof text === 'string' ? text : null, // null: not a Calc pad sheet
          stub: raw.includes('<meta name="calcpad-stub"'),
          mtime: st.mtimeMs,
          born: st.birthtimeMs || st.mtimeMs
        });
      } catch {}
    }
    let meta = null;
    try { meta = JSON.parse(fs.readFileSync(path.join(dir, META), 'utf8')); } catch {}
    return { ok: true, files, meta };
  },
  read: (dir, name) => fs.readFileSync(fileIn(dir, name), 'utf8'),
  // create: the calc is new, so a file already there under that name is not replaced
  write(dir, name, html, create) {
    const file = fileIn(dir, name);
    if (typeof html !== 'string') throw new Error('Nothing to write');
    if (create && fs.existsSync(file)) throw new Error('There is already a file called ' + name);
    writeWhole(file, html);
    return { mtime: fs.statSync(file).mtimeMs };
  },
  writeMeta(dir, obj) {
    writeWhole(path.join(dirOf(dir), META), JSON.stringify(obj, null, 1));
    return true;
  },
  rename(dir, from, to) {
    const a = fileIn(dir, from), b = fileIn(dir, to);
    if (fs.existsSync(b)) throw new Error('There is already a file called ' + to);
    fs.renameSync(a, b);
    return { mtime: fs.statSync(b).mtimeMs };
  },
  async trash(dir, name) {
    await shell.trashItem(fileIn(dir, name));
    return true;
  },
  reveal(dir, name) {
    if (name) shell.showItemInFolder(fileIn(dir, name));
    else shell.openPath(dirOf(dir));
    return true;
  },
  // The folder stops being a project. Nothing in it is touched.
  forget(dir) {
    folders().delete(dir);
    keepFolders();
    return true;
  }
};
// Only Calc pad's own page may ask
const fromPage = e => {
  try { return fileURLToPath(new URL(e.senderFrame.url)) === PAGE && e.senderFrame === e.sender.mainFrame; } catch { return false; }
};
async function folderCall(e, op, args) {
  try {
    if (!fromPage(e) || !Object.prototype.hasOwnProperty.call(folderOps, op)) throw new Error('Not allowed');
    return { value: await folderOps[op](...args) };
  } catch (err) {
    return { error: String((err && err.message) || err) };
  }
}
ipcMain.handle('folders', (e, op, ...args) => folderCall(e, op, args));
// The same calls answered at once, for start-up and for the last save as the window closes
ipcMain.on('folders-sync', (e, op, ...args) => {
  try {
    if (!fromPage(e) || !['load', 'write', 'writeMeta'].includes(op)) throw new Error('Not allowed');
    e.returnValue = { value: folderOps[op](...args) };
  } catch (err) {
    e.returnValue = { error: String((err && err.message) || err) };
  }
});

/* ---- Links ---- */
// A tool that ships beside calc_pad.html (the Projects page) opens in its own window;
// web links go to the system browser; nothing else opens.
function localTool(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'file:') return null;
    const p = fileURLToPath(u);
    return path.dirname(p) === TOOLS && fs.existsSync(p) ? p : null;
  } catch { return null; }
}
function guard(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    else if (localTool(url)) openTool(localTool(url));
    return { action: 'deny' };
  });
  contents.on('will-navigate', (e, url) => {
    if (localTool(url)) return;
    e.preventDefault();
    if (/^https?:/i.test(url)) shell.openExternal(url);
  });
  // A page that asks to be kept open (a live sheet with changed values) gets a real question
  contents.on('will-prevent-unload', e => {
    const w = BrowserWindow.fromWebContents(contents);
    const leave = dialog.showMessageBoxSync(w, {
      type: 'question',
      buttons: ['Close', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: 'Close without saving?',
      detail: 'Changes that have not been saved will be lost.'
    }) === 0;
    if (leave) e.preventDefault();
  });
  if (DEV) contents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') contents.toggleDevTools();
  });
}
const webPreferences = () => ({
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  spellcheck: false
});
function openTool(file) {
  const w = new BrowserWindow({ width: 1100, height: 800, autoHideMenuBar: true, webPreferences: webPreferences() });
  guard(w.webContents);
  w.loadURL(pathToFileURL(file).href);
}

function createWindow() {
  const s = readState();
  win = new BrowserWindow({
    x: s.x, y: s.y, width: s.width, height: s.height,
    minWidth: 480, minHeight: 360,
    title: 'Calc pad',
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: webPreferences()
  });
  if (s.maximized) win.maximize();
  guard(win.webContents);
  win.once('ready-to-show', () => win.show());
  win.on('close', saveState);
  win.on('closed', () => { win = null; });
  win.loadURL(pathToFileURL(PAGE).href);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    // Calc pad has its own menus and shortcuts (Ctrl+S, Ctrl+O, Ctrl+P ...); Electron's
    // default menu would take some of them (Ctrl+R, Ctrl+W), so there is none.
    Menu.setApplicationMenu(null);
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
