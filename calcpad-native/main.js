// Calc pad, native shell. Loads the same calc_pad.html as the web version, unchanged.
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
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
