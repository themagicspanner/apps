// Photo Editor, the desktop app for Linux. An Electron shell that loads the same
// photo_editor.html as the web version.
//
// The page works on folders through the browser's File System Access API
// (showDirectoryPicker), which Electron's Chromium has. What the shell adds:
//   - Folder access that lasts: a browser asks again after every restart, so the
//     page shows a "reopen" button. Here, a folder picked once in the folder dialog
//     stays allowed (kept in folders.json), so the library opens straight away.
//   - The fonts, carried in vendor/, so it looks the same with no connection.
//   - A last save as the window closes (window.photoEditorFlush in the page).
const { app, BrowserWindow, Menu, dialog, net, protocol, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL, fileURLToPath } = require('url');

// Packaged: the page sits in resources/tools. From source: it is the repo's own file.
const TOOLS = app.isPackaged ? path.join(process.resourcesPath, 'tools') : path.join(__dirname, '..');
const PAGE = path.join(TOOLS, 'photo_editor.html');
const DEV = !app.isPackaged || process.argv.includes('--devtools');
const VENDOR = path.join(__dirname, 'vendor');

// The tests keep what the app stores in a folder of their own
if (process.env.PHOTO_USER_DATA) app.setPath('userData', process.env.PHOTO_USER_DATA);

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

/* ---- Folders ----
   The page only ever gets a folder from the folder dialog (or by dropping one on the
   window), so a request to use a folder is the user's own choice: it is granted and
   the folder is kept. After a restart the page asks whether it may still use the
   folders it kept; the answer is yes for those folders and the folders inside them,
   and no for anything else. */
const foldersFile = () => path.join(app.getPath('userData'), 'folders.json');
let kept = null;
function folders() {
  if (!kept) {
    try { kept = new Set(JSON.parse(fs.readFileSync(foldersFile(), 'utf8')).filter(x => typeof x === 'string')); }
    catch { kept = new Set(); }
  }
  return kept;
}
function keep(dir) {
  if (typeof dir !== 'string' || !path.isAbsolute(dir) || folders().has(dir)) return;
  folders().add(dir);
  try { fs.writeFileSync(foldersFile(), JSON.stringify([...folders()])); } catch {}
}
const within = (p, root) => p === root || p.startsWith(root.endsWith(path.sep) ? root : root + path.sep);
const isKept = p => typeof p === 'string' && [...folders()].some(root => within(path.resolve(p), root));

// Permissions the page uses; everything else (camera, location, notifications ...) is refused
const ALLOWED = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'background-sync']);
const fromPage = wc => {
  try { return fileURLToPath(wc.getURL()) === PAGE; } catch { return false; }
};
function permissions(ses) {
  ses.setPermissionRequestHandler((wc, perm, done, d) => {
    if (perm === 'fileSystem') {
      if (!fromPage(wc)) return done(false);
      // A folder the page was handed holds the files in it; a file on its own is let through
      // without being kept (the page asks for files only inside its folders)
      if (d && d.isDirectory) keep(d.filePath);
      return done(true);
    }
    done(ALLOWED.has(perm));
  });
  ses.setPermissionCheckHandler((wc, perm, origin, d) => {
    if (perm === 'fileSystem') return !!(d && isKept(d.filePath));
    return ALLOWED.has(perm);
  });
  // Chromium won't hand a page the whole home folder or a system folder: say why and
  // open the dialog again, rather than the pick silently doing nothing
  ses.on('file-system-access-restricted', (e, d, done) => {
    if (win && !win.isDestroyed())
      dialog.showMessageBoxSync(win, {
        type: 'info',
        buttons: ['Choose another folder'],
        message: 'That folder can’t be used as a whole',
        detail: `${d.path} holds your settings or system files. Choose a folder of photos inside it instead.`
      });
    done('tryAgain');
  });
}

/* ---- Requests to the internet ----
   The fonts come from the app's own copies. The page's update check is left out: it
   points at the web page on GitHub, which is not how this app is updated. */
function requests() {
  protocol.handle('https', req => {
    const u = new URL(req.url);
    if (u.hostname === 'fonts.googleapis.com' && u.pathname === '/css2')
      return local('fonts.css', 'text/css');
    if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
      const file = path.basename(u.pathname);
      if (/^[\w-]+\.woff2$/.test(file)) return local(file, 'font/woff2');
    }
    if (u.hostname === 'raw.githubusercontent.com') return new Response(null, { status: 204 });
    return net.fetch(req, { bypassCustomProtocolHandlers: true });
  });
}
function local(file, type) {
  try {
    return new Response(fs.readFileSync(path.join(VENDOR, file)), {
      headers: { 'content-type': type, 'access-control-allow-origin': '*' }
    });
  } catch {
    return new Response('', { status: 404 });
  }
}

/* ---- Export ----
   The page exports a photo as a download. Here that opens the Save dialog, starting
   in the folder last exported to (or Pictures), with the name the page gave it. */
const exportFile = () => path.join(app.getPath('userData'), 'export.json');
function exportDir() {
  try {
    const d = JSON.parse(fs.readFileSync(exportFile(), 'utf8')).dir;
    if (typeof d === 'string' && fs.statSync(d).isDirectory()) return d;
  } catch {}
  try { return app.getPath('pictures'); } catch { return app.getPath('home'); }
}
function downloads(ses) {
  ses.on('will-download', (e, item) => {
    item.setSaveDialogOptions({
      title: 'Export photo',
      defaultPath: path.join(exportDir(), item.getFilename()),
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png'] }]
    });
    item.once('done', (ev, state) => {
      const to = item.getSavePath();
      if (state === 'completed' && to)
        try { fs.writeFileSync(exportFile(), JSON.stringify({ dir: path.dirname(to) })); } catch {}
    });
  });
}

/* ---- Links ---- */
// Web links (the map link for a photo's GPS position) open in the system browser;
// the window never goes anywhere but the editor
function guard(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (e, url) => {
    e.preventDefault();
    if (/^https?:/i.test(url)) shell.openExternal(url);
  });
  if (DEV) contents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') contents.toggleDevTools();
  });
}

/* ---- The window ---- */
function createWindow() {
  const s = readState();
  win = new BrowserWindow({
    x: s.x, y: s.y, width: s.width, height: s.height,
    minWidth: 640, minHeight: 420,
    title: 'Photo Editor',
    backgroundColor: '#050608',
    icon: path.join(__dirname, 'build', 'icon.png'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  if (s.maximized) win.maximize();
  guard(win.webContents);
  win.once('ready-to-show', () => win.show());
  // Before the window goes, the page writes what it still has waiting (the last edit,
  // thumbnails, stars). It gets a few seconds; a page that doesn't answer doesn't keep
  // the window open.
  let flushed = false;
  win.on('close', e => {
    saveState();
    if (flushed) return;
    e.preventDefault();
    flushed = true;
    const flush = win.webContents
      .executeJavaScript('window.photoEditorFlush ? window.photoEditorFlush() : null', true)
      .catch(() => {});
    Promise.race([flush, new Promise(r => setTimeout(r, 5000))]).then(() => {
      if (win && !win.isDestroyed()) win.close();
    });
  });
  win.on('closed', () => { win = null; });
  win.loadURL(pathToFileURL(PAGE).href);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  // There is one window: the editor keeps one library, and two windows writing the same
  // folder's edits would undo each other. Starting the app again brings it forward.
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    // The editor has its own shortcuts (Ctrl+Shift+C, \, S, W ...); Electron's default
    // menu would take some of them (Ctrl+R, Ctrl+W), so there is none
    Menu.setApplicationMenu(null);
    permissions(session.defaultSession);
    downloads(session.defaultSession);
    requests();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
