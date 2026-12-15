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
  suiteOpen: () => ipcRenderer.invoke('suite:open'),
  shareSave: (a) => ipcRenderer.invoke('share:save', a),
  shareEmail: (a) => ipcRenderer.invoke('share:email', a),
  shareVerify: () => ipcRenderer.invoke('share:verify'),
  exportDocx: (html) => ipcRenderer.invoke('export:docx', html),
  exportPdf: (html) => ipcRenderer.invoke('export:pdf', html),
  exportSlidesPdf: (html) => ipcRenderer.invoke('export:slidesPdf', html),
  aiImage: (prompt, w, h) => ipcRenderer.invoke('ai:image', { prompt, w, h }),
  openPath: (file) => ipcRenderer.invoke('suite:openPath', file),
  recentFiles: () => ipcRenderer.invoke('files:recent'),
  chooseSavePath: (a) => ipcRenderer.invoke('files:chooseSavePath', a),
  writeFile: (a) => ipcRenderer.invoke('files:writeFile', a),
  chooseFolder: (t) => ipcRenderer.invoke('files:chooseFolder', t),
  writeMany: (a) => ipcRenderer.invoke('files:writeMany', a),
  revealFile: (f) => ipcRenderer.invoke('files:reveal', f),
  quickFolders: () => ipcRenderer.invoke('files:quickFolders'),
  printHtml: (a) => ipcRenderer.invoke('export:print', a),
  exportSlidesPng: (h) => ipcRenderer.invoke('export:slidesPng', h),
  openSecurity: () => ipcRenderer.invoke('system:openSecurity'),
  openFolder: (f) => ipcRenderer.invoke('system:openFolder', f),
  version: () => ipcRenderer.invoke('app:version')
});
