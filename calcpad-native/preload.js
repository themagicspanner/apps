// Runs before calc_pad.html in an isolated world. The page stays the same file as the web
// version; it looks for window.calcpadNative to tell it is running as the native app.
// Every call goes to main.js, which only works inside folders the user has picked.
const { contextBridge, ipcRenderer } = require('electron');

const unwrap = r => {
  if (!r || r.error) throw new Error((r && r.error) || 'No answer');
  return r.value;
};
const call = (op, ...args) => ipcRenderer.invoke('folders', op, ...args).then(unwrap);
const callSync = (op, ...args) => unwrap(ipcRenderer.sendSync('folders-sync', op, ...args));

contextBridge.exposeInMainWorld('calcpadNative', {
  platform: process.platform,
  home: process.env.HOME || '',
  folders: {
    pick: () => call('pick'),
    load: dir => call('load', dir),
    loadSync: dir => callSync('load', dir),
    read: (dir, name) => call('read', dir, name),
    write: (dir, name, html, create) => call('write', dir, name, html, !!create),
    writeSync: (dir, name, html, create) => callSync('write', dir, name, html, !!create),
    writeMeta: (dir, obj) => call('writeMeta', dir, obj),
    writeMetaSync: (dir, obj) => callSync('writeMeta', dir, obj),
    rename: (dir, from, to) => call('rename', dir, from, to),
    move: (dir, name, toDir, toName) => call('move', dir, name, toDir, toName),
    mkdir: (dir, name) => call('mkdir', dir, name),
    renameDir: (dir, name) => call('renameDir', dir, name),
    count: dir => call('count', dir),
    trashDir: dir => call('trashDir', dir),
    trash: (dir, name) => call('trash', dir, name),
    reveal: (dir, name) => call('reveal', dir, name),
    forget: dir => call('forget', dir)
  }
});
