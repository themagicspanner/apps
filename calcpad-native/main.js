// Canvas, the native shell for Linux and Windows (it was called Calc pad). Loads the same
// calc_pad.html as the web version, unchanged.
const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL, fileURLToPath } = require('url');

// Packaged: the tools sit in resources/tools. From source: they are the repo's own files.
const TOOLS = app.isPackaged ? path.join(process.resourcesPath, 'tools') : path.join(__dirname, '..');
const PAGE = path.join(TOOLS, 'calc_pad.html');
const DEV = !app.isPackaged || process.argv.includes('--devtools');

const WIN = process.platform === 'win32';

// The tests keep what the app stores in a folder of their own
if (process.env.CANVAS_USER_DATA) app.setPath('userData', process.env.CANVAS_USER_DATA);

const wins = new Set(); // the app's windows: each shows calc_pad.html, and there can be several

/* ---- Window size and position, kept between runs ---- */
// The app was called Calc pad. What it kept under that name (the folders opened, the calcs
// that are not in a folder, the window's place) comes along the first time Canvas starts.
try {
  const now = app.getPath('userData'), old = path.join(path.dirname(now), 'Calc pad');
  const fresh = !fs.existsSync(path.join(now, 'folders.json')) && !fs.existsSync(path.join(now, 'Local Storage'));
  if (fresh && fs.existsSync(old) && !fs.existsSync(path.join(old, 'SingletonLock'))) {
    fs.rmSync(now, { recursive: true, force: true });
    fs.renameSync(old, now);
  }
} catch {}
const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (s.width >= 400 && s.height >= 300) return s;
  } catch {}
  return { width: 1400, height: 900 };
}
function saveState(win) {
  if (!win || win.isDestroyed()) return;
  const s = { ...win.getNormalBounds(), maximized: win.isMaximized() };
  try { fs.writeFileSync(stateFile(), JSON.stringify(s)); } catch {}
}

/* ---- Folder projects ----
   A folder the user has picked is a project: its *.calc.html files are its calcs and its
   *.md.html files its documents. The page
   asks for everything through these calls, and only for folders picked in the folder dialog
   (kept in folders.json) and the folders inside them: their sub folders are projects too. */
const META = '.calcpad.json';
// Each kind of file is a finished page with its source inside, under its own id
const KINDS = [
  { ext: '.calc.html', re: /<script type="application\/json" id="calcpad-source">([^]*?)<\/script>/ },
  { ext: '.md.html', re: /<script type="application\/json" id="canvas-md-source">([^]*?)<\/script>/ }
];
// Pictures and PDFs in a folder are shown on its canvas as they are; the app never writes them
const PIC_RE = /\.(png|jpe?g|gif|webp|bmp|avif|svg|pdf)$/i;
const kindOf = name => KINDS.find(k => String(name).toLowerCase().endsWith(k.ext)) || null;
const LIBS = [
  { end: '/marked.min.js', file: 'marked.min.js', type: 'text/javascript' },
  { end: '/highlight.min.js', file: 'highlight.min.js', type: 'text/javascript' },
  { end: '/styles/github.min.css', file: 'github.min.css', type: 'text/css' },
  // for the first page of a PDF on its card
  { end: '/pdf.js/3.11.174/pdf.min.js', file: 'pdf.min.js', type: 'text/javascript' },
  { end: '/pdf.js/3.11.174/pdf.worker.min.js', file: 'pdf.worker.min.js', type: 'text/javascript' }
];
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
// <winpaths>
/* The page writes every folder path with '/'. On Windows the paths it sends are turned into
   Windows paths on the way in, and the path of a picked folder goes out written with '/'. */
const toNative = d => {
  if (!WIN || typeof d !== 'string') return d;
  let s = d.replace(/\//g, '\\');
  if (/^[A-Za-z]:$/.test(s)) s += '\\'; // a whole drive
  // a path that goes by way of '..' is left as it is, to be refused like any that is not plain
  return s.split('\\').some(x => x === '..' || x === '.') ? s : path.normalize(s);
};
const toPage = d => (WIN ? d.replace(/\\/g, '/').replace(/(.)\/+$/, '$1') : d);
// which arguments of a call are folders
const dirArgs = (op, args) => (WIN ? args.map((a, i) => (i === 0 || (i === 2 && (op === 'move' || op === 'picMove')) || (i === 1 && op === 'moveDir') ? toNative(a) : a)) : args);
// Names Windows will not have: its reserved characters and names, and a dot or space at the end
const winBad = name => WIN && (/[<>:"|?*]/.test(name) || /[. ]$/.test(name) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(name));
const samePath = (a, b) => (WIN ? a.toLowerCase() === b.toLowerCase() : a === b);
const within = (dir, root) => dir === root || dir.startsWith(root.endsWith(path.sep) ? root : root + path.sep);
// </winpaths>
// A picked folder or a folder inside one. A link that leads out of the picked folder doesn't count.
function dirOf(dir, below) {
  const ok = typeof dir === 'string' && dir === path.resolve(dir) &&
    [...folders()].some(root => {
      if (!within(dir, root) || (below && dir === root)) return false;
      try { return within(fs.realpathSync(dir), fs.realpathSync(root)); } catch { return true; } // not there yet
    });
  if (!ok) throw new Error('That folder has not been opened in Canvas');
  return dir;
}
function dirName(name) {
  if (typeof name !== 'string' || !name.trim() || name !== path.basename(name) || name.startsWith('.') || /[\\/\u0000-\u001f]/.test(name) || winBad(name))
    throw new Error('Not a folder name');
  return name;
}
function picIn(dir, name) {
  dirOf(dir);
  if (typeof name !== 'string' || !name || name !== path.basename(name) || name.startsWith('.') || !PIC_RE.test(name) || winBad(name))
    throw new Error('Not a picture file name');
  return path.join(dir, name);
}
function fileIn(dir, name) {
  dirOf(dir);
  if (typeof name !== 'string' || !name || name !== path.basename(name) || name.startsWith('.') || !kindOf(name) || winBad(name))
    throw new Error('Not a calc or document file name');
  return path.join(dir, name);
}
// Writes through a temporary file, so a crash can't leave half a file behind
function writeWhole(file, text) {
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.' + process.pid + '.tmp');
  try {
    fs.writeFileSync(tmp, text);
    // On Windows a file that something else has open for a moment (a virus scanner, a sync
    // tool) can't be replaced just then: try a few times before giving up
    for (let i = 0; ; i++) {
      try { fs.renameSync(tmp, file); break; }
      catch (e) {
        if (!WIN || i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
      }
    }
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch {}
    throw e;
  }
}
const MAX_DEPTH = 8, MAX_FOLDERS = 500;
// Folders inside an opened folder are left out for the time being: the app shows only what is
// directly in the folder that was opened. The work on showing them (frames on the canvas) is
// still here and still tested; CANVAS_SUBFOLDERS=1 turns it on.
const SUBFOLDERS = process.env.CANVAS_SUBFOLDERS === '1';

/* Watching: every folder shown is watched, and the page is told when a calc file or a folder
   in one of them changes, so it can look again. What the app itself has just written, moved
   or deleted is not news. Where watching isn't possible (some network drives, or too many
   folders for the system) the page still looks again whenever the window gets the focus. */
const watchers = new Map(); // folder -> its watcher
// What the app itself last did to a path: the date it left the file or folder with, or null
// if it took it away. A change that leaves the path like that is the app's own.
const ours = new Map();
const stamp = p => {
  try { return fs.statSync(p).mtimeMs; } catch { return null; }
};
const mine = (...paths) => paths.forEach(p => ours.set(p, stamp(p)));
let tellTimer = null;
function tellPage() {
  if (tellTimer) return;
  tellTimer = setTimeout(() => {
    tellTimer = null;
    for (const w of wins) if (!w.isDestroyed()) w.webContents.send('folders-changed');
  }, 300);
}
// One window changed a file: the other windows are told, as they would be of a change made
// outside the app (the watcher keeps quiet about the app's own writes)
const QUIET = new Set(['pick', 'load', 'read', 'count', 'reveal', 'writeMeta', 'picOpen', 'picReveal', 'picRead']);
function tellOthers(sender, op) {
  if (QUIET.has(op) || wins.size < 2) return;
  setTimeout(() => {
    for (const w of wins) if (!w.isDestroyed() && w.webContents !== sender) w.webContents.send('folders-changed');
  }, 150);
}
// Windows will not rename or remove a folder while it, or a folder in it, is being watched.
// The page looks again after either, which starts the watching afresh.
function unwatch(dir) {
  if (!WIN) return;
  for (const [d, w] of watchers) {
    if (!within(d, dir)) continue;
    w.close();
    watchers.delete(d);
  }
}
function watchDirs(root, dirs) {
  const want = new Set(dirs);
  for (const [d, w] of watchers) {
    if (!within(d, root) || want.has(d)) continue;
    w.close();
    watchers.delete(d);
  }
  for (const d of want) {
    if (watchers.has(d)) continue;
    try {
      const w = fs.watch(d, (ev, name) => {
        if (!name) return tellPage();
        const n = String(name), full = path.join(d, n);
        if (n.startsWith('.')) return; // the layout file, and files being written
        if (ours.has(full) && ours.get(full) === stamp(full)) return;
        ours.delete(full);
        let isDir = watchers.has(full);
        if (!isDir) try { isDir = fs.statSync(full).isDirectory(); } catch {}
        if (isDir || kindOf(n) || PIC_RE.test(n)) tellPage();
      });
      w.on('error', () => {
        w.close();
        watchers.delete(d);
        tellPage();
      });
      watchers.set(d, w);
    } catch {}
  }
}
// A calc file read before is not read again while its date and size are the same
const seen = new Map(); // path -> { mtime, size, entry }
const sourceOf = (raw, name) => {
  const k = kindOf(name), m = k && k.re.exec(raw);
  try {
    const t = m ? JSON.parse(m[1]) : null;
    return typeof t === 'string' ? t : null;
  } catch { return null; }
};
// One folder's calcs with their source, and its layout file
function readCalcs(dir, names) {
  const files = [], pics = [];
  for (const name of names) {
    if (!name.startsWith('.') && PIC_RE.test(name) && pics.length < 500)
      try {
        const st = fs.statSync(path.join(dir, name));
        if (st.isFile()) pics.push({ name, mtime: st.mtimeMs });
      } catch {}
    if (name.startsWith('.') || !kindOf(name)) continue;
    try {
      const file = path.join(dir, name), st = fs.statSync(file);
      if (!st.isFile() || st.size > 64e6) continue;
      const had = seen.get(file);
      if (had && had.mtime === st.mtimeMs && had.size === st.size) {
        files.push({ ...had.entry });
        continue;
      }
      const raw = fs.readFileSync(file, 'utf8');
      const entry = {
        name,
        text: sourceOf(raw, name), // null: not one of the app's files
        stub: raw.includes('<meta name="calcpad-stub"'),
        mtime: st.mtimeMs,
        born: st.birthtimeMs || st.mtimeMs
      };
      seen.set(file, { mtime: st.mtimeMs, size: st.size, entry });
      files.push({ ...entry });
    } catch {}
  }
  let meta = null;
  if (names.includes(META)) try { meta = JSON.parse(fs.readFileSync(path.join(dir, META), 'utf8')); } catch {}
  return { files, pics, meta };
}
// How many files a folder holds, all the way down (for the question before it is deleted)
function countFiles(dir) {
  let n = 0;
  const walk = d => {
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (n >= 100000) return;
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (e.name !== META) n++;
    }
  };
  walk(dir);
  return n;
}
const folderOps = {
  async pick() {
    const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() || [...wins][0], { title: 'Open a folder as a project', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const dir = path.resolve(r.filePaths[0]);
    folders().add(dir);
    keepFolders();
    return { path: toPage(dir), name: path.basename(dir) || dir };
  },
  // The folder and every folder inside it: each one's calcs with their source, and its layout
  // file. Hidden folders and links to folders are left out.
  load(dir) {
    try { fs.readdirSync(dirOf(dir)); } catch (e) { return { ok: false, error: e.code === 'ENOENT' ? 'Folder not found' : e.message }; }
    const out = [];
    let more = false;
    const walk = (abs, rel, depth) => {
      let ents;
      try { ents = fs.readdirSync(abs, { withFileTypes: true }); } catch { return; }
      out.push({ rel, ...readCalcs(abs, ents.map(e => e.name)) });
      const subs = ents.filter(e => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules' && !(WIN && (e.name.startsWith('$') || e.name === 'System Volume Information')))
        .map(e => e.name).sort((x, y) => x.localeCompare(y));
      if (!SUBFOLDERS) return;
      for (const name of subs) {
        if (depth >= MAX_DEPTH || out.length >= MAX_FOLDERS) { more = true; return; }
        walk(path.join(abs, name), rel ? rel + '/' + name : name, depth + 1);
      }
    };
    walk(dir, '', 0);
    watchDirs(dir, out.map(f => (f.rel ? path.join(dir, f.rel) : dir)));
    return { ok: true, folders: out, more };
  },
  read: (dir, name) => fs.readFileSync(fileIn(dir, name), 'utf8'),
  // create: the calc is new, so a file already there under that name is not replaced
  // was: the calc as the page last knew its file ({ text, mtime }). If the file now holds
  // something else it was changed outside the app, and it is not overwritten: the page asks.
  write(dir, name, html, create, was) {
    const file = fileIn(dir, name);
    if (typeof html !== 'string') throw new Error('Nothing to write');
    if (create && fs.existsSync(file)) throw new Error('There is already a file called ' + name);
    if (!create && was && typeof was.text === 'string') {
      let st = null;
      try { st = fs.statSync(file); } catch {}
      if (st && st.mtimeMs !== was.mtime) {
        const now = sourceOf(fs.readFileSync(file, 'utf8'), name);
        if (now === null || now.replace(/\r\n?/g, '\n') !== was.text) throw new Error('CHANGED');
      }
    }
    writeWhole(file, html);
    mine(file);
    return { mtime: fs.statSync(file).mtimeMs };
  },
  writeMeta(dir, obj) {
    writeWhole(path.join(dirOf(dir), META), JSON.stringify(obj, null, 1));
    return true;
  },
  rename(dir, from, to) {
    const a = fileIn(dir, from), b = fileIn(dir, to);
    // on Windows a name that differs only in capitals is the same file, and may be given
    if (fs.existsSync(b) && !(WIN && a !== b && samePath(a, b))) throw new Error('There is already a file called ' + to);
    fs.renameSync(a, b);
    mine(a, b);
    return { mtime: fs.statSync(b).mtimeMs };
  },
  // A calc's file goes to another folder, under a name that is free there
  move(dir, name, toDir, toName) {
    const a = fileIn(dir, name), b = fileIn(toDir, toName);
    if (fs.existsSync(b)) throw new Error('There is already a file called ' + toName);
    try { fs.renameSync(a, b); }
    catch (e) {
      if (e.code !== 'EXDEV') throw e; // another disk: copy, then take the original away
      fs.copyFileSync(a, b, fs.constants.COPYFILE_EXCL);
      fs.unlinkSync(a);
    }
    mine(a, b);
    return { mtime: fs.statSync(b).mtimeMs };
  },
  mkdir(dir, name) {
    const made = path.join(dirOf(dir), dirName(name));
    fs.mkdirSync(made);
    mine(made);
    return true;
  },
  // Sub folders only: a picked folder itself is never renamed or deleted from here
  renameDir(dir, name) {
    const to = path.join(path.dirname(dirOf(dir, true)), dirName(name));
    if (fs.existsSync(to) && !(WIN && dir !== to && samePath(dir, to))) throw new Error('There is already a folder called ' + name);
    unwatch(dir);
    fs.renameSync(dir, to);
    mine(dir, to);
    return true;
  },
  // A sub folder goes into another folder of the app's, with everything in it
  moveDir(dir, toDir) {
    const name = path.basename(dirOf(dir, true)), to = path.join(dirOf(toDir), dirName(name));
    if (within(toDir, dir)) throw new Error('A folder can\u2019t go inside itself');
    if (fs.existsSync(to)) throw new Error('There is already a folder called ' + name + ' there');
    unwatch(dir);
    try { fs.renameSync(dir, to); }
    catch (e) { throw e.code === 'EXDEV' ? new Error('that folder is on another disk') : e; }
    mine(dir, to);
    return true;
  },
  count: dir => countFiles(dirOf(dir, true)),
  async trashDir(dir) {
    ours.set(dirOf(dir, true), null);
    unwatch(dir);
    await shell.trashItem(dir);
    return true;
  },
  async trash(dir, name) {
    const file = fileIn(dir, name);
    ours.set(file, null);
    await shell.trashItem(file);
    return true;
  },
  // A picture in a folder: opened in its usual app, shown in the file manager, or binned
  async picOpen(dir, name) {
    const err = await shell.openPath(picIn(dir, name));
    if (err) throw new Error(err);
    return true;
  },
  // a PDF's bytes, for drawing its first page on its card
  picRead(dir, name) {
    const file = picIn(dir, name);
    if (fs.statSync(file).size > 200e6) throw new Error('too large to preview');
    return new Uint8Array(fs.readFileSync(file));
  },
  picReveal(dir, name) {
    shell.showItemInFolder(picIn(dir, name));
    return true;
  },
  // to another folder of the app's, never over a file that is there
  picMove(dir, name, toDir) {
    const a = picIn(dir, name), b = picIn(toDir, name);
    if (fs.existsSync(b)) throw new Error('There is already a file called ' + name);
    try { fs.renameSync(a, b); }
    catch (e) {
      if (e.code !== 'EXDEV') throw e;
      fs.copyFileSync(a, b, fs.constants.COPYFILE_EXCL);
      fs.unlinkSync(a);
    }
    return true;
  },
  // A picture or a PDF dropped on the canvas: copied into the folder (from a path) or written
  // there (from bytes), never over a file that is there. Answers the name it was given.
  picAdd(dir, name, src) {
    picIn(dir, name);
    const ext = path.extname(name), stem = name.slice(0, name.length - ext.length);
    const fromPath = typeof src === 'string';
    if (fromPath) {
      if (!path.isAbsolute(src) || !fs.statSync(src).isFile()) throw new Error('Not a file');
      if (samePath(path.dirname(src), dir)) return name; // it is in this folder already
    } else if (!(src instanceof Uint8Array)) throw new Error('Nothing to add');
    for (let i = 1; i < 1000; i++) {
      const as = i === 1 ? name : `${stem} (${i})${ext}`, file = picIn(dir, as);
      try {
        if (fromPath) fs.copyFileSync(src, file, fs.constants.COPYFILE_EXCL);
        else fs.writeFileSync(file, src, { flag: 'wx' });
        return as;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
      }
    }
    throw new Error('Too many files called ' + name);
  },
  async picTrash(dir, name) {
    await shell.trashItem(picIn(dir, name));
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
    watchDirs(dir, []);
    return true;
  }
};
// Only Calc pad's own page may ask
const fromPage = e => {
  try { return samePath(fileURLToPath(new URL(e.senderFrame.url)), PAGE) && e.senderFrame === e.sender.mainFrame; } catch { return false; }
};
async function folderCall(e, op, args) {
  try {
    if (!fromPage(e) || !Object.prototype.hasOwnProperty.call(folderOps, op)) throw new Error('Not allowed');
    const value = await folderOps[op](...dirArgs(op, args));
    tellOthers(e.sender, op);
    return { value };
  } catch (err) {
    return { error: String((err && err.message) || err) };
  }
}
// Another window of the app, from the page (Settings, or Ctrl+Shift+N)
ipcMain.handle('new-window', e => {
  if (fromPage(e)) createWindow();
  return true;
});
ipcMain.handle('folders', (e, op, ...args) => folderCall(e, op, args));
// The same calls answered at once, for start-up and for the last save as the window closes
ipcMain.on('folders-sync', (e, op, ...args) => {
  try {
    if (!fromPage(e) || !['load', 'write', 'writeMeta'].includes(op)) throw new Error('Not allowed');
    e.returnValue = { value: folderOps[op](...dirArgs(op, args)) };
    tellOthers(e.sender, op);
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
    return samePath(path.dirname(p), TOOLS) && fs.existsSync(p) ? p : null;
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
  plugins: true, // the built-in PDF viewer, for a PDF opened from its card
  spellcheck: false
});
function openTool(file) {
  const w = new BrowserWindow({ width: 1100, height: 800, autoHideMenuBar: true, webPreferences: webPreferences() });
  guard(w.webContents);
  w.loadURL(pathToFileURL(file).href);
}

function createWindow() {
  const s = readState();
  // a further window opens a little down and right of the one in front
  const front = BrowserWindow.getFocusedWindow() || [...wins].pop();
  if (front && !front.isDestroyed()) {
    const b = front.getNormalBounds();
    Object.assign(s, { x: b.x + 32, y: b.y + 32, width: b.width, height: b.height, maximized: false });
  }
  const win = new BrowserWindow({
    x: s.x, y: s.y, width: s.width, height: s.height,
    minWidth: 480, minHeight: 360,
    title: 'Canvas',
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: webPreferences()
  });
  if (s.maximized) win.maximize();
  guard(win.webContents);
  win.once('ready-to-show', () => win.show());
  win.on('close', () => saveState(win));
  win.on('closed', () => wins.delete(win));
  wins.add(win);
  win.loadURL(pathToFileURL(PAGE).href);
}

if (WIN) app.setAppUserModelId('io.github.themagicspanner.canvas'); // one taskbar button, under the app's name
if (!app.requestSingleInstanceLock()) app.quit();
else {
  // Starting the app again opens another window. Every window belongs to the one running
  // app, so they share what it keeps and know of each other's changes.
  app.on('second-instance', () => {
    if (app.isReady()) createWindow();
  });
  app.whenReady().then(() => {
    // Calc pad has its own menus and shortcuts (Ctrl+S, Ctrl+O, Ctrl+P ...); Electron's
    // default menu would take some of them (Ctrl+R, Ctrl+W), so there is none.
    Menu.setApplicationMenu(null);
    // The Markdown editor asks the internet for two libraries. The app carries its own copies,
    // so documents work with no connection; every other request goes out as usual.
    protocol.handle('https', req => {
      const lib = LIBS.find(l => req.url.startsWith('https://cdnjs.cloudflare.com/ajax/libs/') && req.url.endsWith(l.end));
      if (lib)
        try {
          return new Response(fs.readFileSync(path.join(__dirname, 'vendor', lib.file)), {
            headers: { 'content-type': lib.type, 'access-control-allow-origin': '*' }
          });
        } catch {}
      return net.fetch(req, { bypassCustomProtocolHandlers: true });
    });
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
