// Exposes a small, safe API to the app's pages.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nilce', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (next) => ipcRenderer.invoke('settings:set', next),
  openDoc: () => ipcRenderer.invoke('docs:open'),
  saveDoc: (data) => ipcRenderer.invoke('docs:save', data),
  ai: (action, text, options) => ipcRenderer.invoke('ai:run', { action, text, options }),
  openBinary: (filter) => ipcRenderer.invoke('files:openBinary', filter),
  saveBinary: (args) => ipcRenderer.invoke('files:saveBinary', args),
  version: () => ipcRenderer.invoke('app:version')
});
