// Runs before calc_pad.html in an isolated world. The page stays the same file as the web
// version; it looks for window.calcpadNative to tell it is running as the native app.
// Every call goes to main.js, which only works inside folders the user has picked.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const unwrap = r => {
  if (!r || r.error) throw new Error((r && r.error) || 'No answer');
  return r.value;
};
const call = (op, ...args) => ipcRenderer.invoke('folders', op, ...args).then(unwrap);
const callSync = (op, ...args) => unwrap(ipcRenderer.sendSync('folders-sync', op, ...args));

contextBridge.exposeInMainWorld('calcpadNative', {
  platform: process.platform,
  home: process.platform === 'win32' ? '' : process.env.HOME || '', // Windows paths are shown whole
  subfolders: process.env.CANVAS_SUBFOLDERS === '1', // off for the time being (see main.js)
  newWindow: () => ipcRenderer.invoke('new-window'),
  folders: {
    pick: () => call('pick'),
    load: dir => call('load', dir),
    loadSync: dir => callSync('load', dir),
    read: (dir, name) => call('read', dir, name),
    write: (dir, name, html, create, was) => call('write', dir, name, html, !!create, was || null),
    writeSync: (dir, name, html, create, was) => callSync('write', dir, name, html, !!create, was || null),
    writeMeta: (dir, obj) => call('writeMeta', dir, obj),
    writeMetaSync: (dir, obj) => callSync('writeMeta', dir, obj),
    rename: (dir, from, to) => call('rename', dir, from, to),
    move: (dir, name, toDir, toName) => call('move', dir, name, toDir, toName),
    mkdir: (dir, name) => call('mkdir', dir, name),
    renameDir: (dir, name) => call('renameDir', dir, name),
    moveDir: (dir, toDir) => call('moveDir', dir, toDir),
    count: dir => call('count', dir),
    trashDir: dir => call('trashDir', dir),
    trash: (dir, name) => call('trash', dir, name),
    reveal: (dir, name) => call('reveal', dir, name),
    picOpen: (dir, name) => call('picOpen', dir, name),
    picRead: (dir, name) => call('picRead', dir, name),
    picReveal: (dir, name) => call('picReveal', dir, name),
    picTrash: (dir, name) => call('picTrash', dir, name),
    picMove: (dir, name, toDir) => call('picMove', dir, name, toDir),
    // a dropped File: copied from where it is on disk, or written from its bytes when it is
    // not a file on disk (dragged out of a web page, say). Answers the name it has in the folder.
    picAdd: async (dir, file) => {
      let from = '';
      try { from = webUtils.getPathForFile(file) || ''; } catch { }
      return call('picAdd', dir, file.name, from || new Uint8Array(await file.arrayBuffer()));
    },
    forget: dir => call('forget', dir),
    // Called when a calc file or a folder changed in a folder that is showing
    onChange: cb => void ipcRenderer.on('folders-changed', () => cb())
  }
});
