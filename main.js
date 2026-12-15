// Nilce Office: main process.
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const mammoth = require('mammoth');
const HTMLToDOCX = require('html-to-docx');
const { runAction } = require('./ai');
const path = require('path');
const fs = require('fs');

const DEFAULT_SETTINGS = {
  aiProvider: 'ollama',            // 'ollama' (free, runs locally) | 'openai-compatible' | 'anthropic'
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  apiBaseUrl: '',
  apiKey: '',
  apiModel: '',
  language: 'en'
};

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function readSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function writeSettings(next) {
  const merged = { ...readSettings(), ...next };
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(merged, null, 2));
  return merged;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: 'Nilce Office',
    backgroundColor: '#f7f7fb',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  // Open external links in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

ipcMain.handle('settings:get', () => readSettings());
ipcMain.handle('settings:set', (_e, next) => writeSettings(next));
ipcMain.handle('docs:open', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, {
    filters: [{ name: 'Documents', extensions: ['docx', 'html', 'txt'] }],
    properties: ['openFile']
  });
  if (r.canceled) return null;
  const file = r.filePaths[0];
  const ext = path.extname(file).toLowerCase();
  let html;
  if (ext === '.docx') {
    html = (await mammoth.convertToHtml({ path: file })).value;
  } else {
    const raw = fs.readFileSync(file, 'utf8');
    html = ext === '.html' ? raw : raw.split(/\r?\n/).map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join('');
  }
  return { file, name: path.basename(file), html };
});

ipcMain.handle('docs:save', async (e, { html, file }) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  let target = file && file.toLowerCase().endsWith('.docx') ? file : null;
  if (!target) {
    const r = await dialog.showSaveDialog(win, {
      defaultPath: file ? file.replace(/\.[^.]+$/, '.docx') : 'Document.docx',
      filters: [{ name: 'Word document', extensions: ['docx'] }]
    });
    if (r.canceled) return null;
    target = r.filePath;
  }
  const doc = await HTMLToDOCX(`<!DOCTYPE html><html><body>${html}</body></html>`, null, {});
  fs.writeFileSync(target, Buffer.from(doc));
  return { file: target, name: path.basename(target) };
});

ipcMain.handle('files:openBinary', async (e, filter) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { filters: [filter], properties: ['openFile'] });
  if (r.canceled) return null;
  const file = r.filePaths[0];
  const buf = fs.readFileSync(file);
  return { file, name: path.basename(file), data: new Uint8Array(buf) };
});

ipcMain.handle('files:saveBinary', async (e, { data, file, ext, label }) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  let target = file && file.toLowerCase().endsWith(`.${ext}`) ? file : null;
  if (!target) {
    const r = await dialog.showSaveDialog(win, {
      defaultPath: file ? file.replace(/\.[^.]+$/, `.${ext}`) : `Untitled.${ext}`,
      filters: [{ name: label, extensions: [ext] }]
    });
    if (r.canceled) return null;
    target = r.filePath;
  }
  fs.writeFileSync(target, Buffer.from(data));
  return { file: target, name: path.basename(target) };
});

ipcMain.handle('ai:run', async (_e, { action, text, options }) => {
  try {
    return { ok: true, text: await runAction(readSettings(), action, text, options) };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('app:version', () => app.getVersion());

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
