// Exposes a small, safe API to the app's pages.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nilce', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (next) => ipcRenderer.invoke('settings:set', next),
  version: () => ipcRenderer.invoke('app:version')
});
