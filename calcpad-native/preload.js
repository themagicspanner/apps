// Runs before calc_pad.html in an isolated world. The page stays the same file as the web
// version; it can look for window.calcpadNative to tell it is running as the native app.
// File access is added here, one narrow call at a time.
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('calcpadNative', {
  platform: process.platform
});
