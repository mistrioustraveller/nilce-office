// Nilce Office: main process.
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const mammoth = require('mammoth');
const HTMLToDOCX = require('html-to-docx');
const importers = require('./importers');
const { runAction, generateImage, searchPhotos, fetchPhoto, slideImage } = require('./ai');
const localAi = require('./localai');
const os = require('os');
const sign = require('./sign');
const path = require('path');
const fs = require('fs');

const DEFAULT_SETTINGS = {
  aiProvider: 'auto',              // 'auto' (free, no setup) | 'ollama' | 'openai-compatible' | 'anthropic'
  localModel: '',
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  apiBaseUrl: '',
  apiKey: '',
  apiModel: '',
  language: 'en',
  imageProvider: 'pollinations',
  imageBaseUrl: '',
  imageKey: '',
  imageModel: '',
  sdUrl: 'http://127.0.0.1:7860',
  recentFiles: [],
  lastFolder: '',
  signerName: '',
  signerEmail: ''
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

// ---- File locations and recent files ----
function startFolder() {
  const s = readSettings();
  if (s.lastFolder && fs.existsSync(s.lastFolder)) return s.lastFolder;
  return app.getPath('documents');
}

function rememberFile(file) {
  const s = readSettings();
  const recent = [file, ...(s.recentFiles || []).filter((f) => f !== file)].slice(0, 12);
  writeSettings({ recentFiles: recent, lastFolder: path.dirname(file) });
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
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  // Open external links in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

ipcMain.handle('settings:get', () => readSettings());
ipcMain.handle('settings:set', (_e, next) => writeSettings(next));
async function loadDocFile(file) {
  return { file, name: path.basename(file), html: await importers.loadDocHtml(file) };
}

async function openFilePath(file) {
  try { return await openFilePathUnsafe(file); } catch (err) { return { error: `Could not open ${path.basename(file)}: ${err.message}` }; }
}

async function openFilePathUnsafe(file) {
  const ext = path.extname(file).toLowerCase().slice(1);
  rememberFile(file);
  const base = { file, name: path.basename(file) };
  if (ext === 'pptx') return { kind: 'slides', ...base, data: new Uint8Array(fs.readFileSync(file)) };
  if (ext === 'pdf') return { kind: 'pdf', ...base, data: new Uint8Array(fs.readFileSync(file)) };
  if (ext === 'xlsx') return { kind: 'sheets', ...base, data: new Uint8Array(fs.readFileSync(file)) };
  if (ext === 'csv' || ext === 'tsv') return { kind: 'sheets', file: null, name: path.basename(file).replace(/\.(csv|tsv)$/i, '.xlsx'), data: await importers.textToXlsxBytes(file) };
  if (['xls', 'ods', 'ppt', 'odp', 'key', 'numbers', 'pages'].includes(ext)) return { error: `Nilce Office cannot open .${ext} files yet. Save the file as .xlsx, .pptx or .docx in the original program and open that.` };
  return { kind: 'docs', ...(await loadDocFile(file)) };
}

// One Open dialog for the whole suite: the renderer routes the file by its extension.
ipcMain.handle('suite:open', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, {
    defaultPath: startFolder(),
    filters: [
      { name: 'All supported files', extensions: ['docx', 'doc', 'odt', 'rtf', 'txt', 'md', 'html', 'htm', 'pdf', 'xlsx', 'csv', 'tsv', 'pptx'] },
      { name: 'Documents', extensions: ['docx', 'doc', 'odt', 'rtf', 'txt', 'md', 'html', 'htm', 'pdf'] },
      { name: 'Spreadsheets', extensions: ['xlsx', 'csv', 'tsv'] },
      { name: 'Presentations', extensions: ['pptx'] }
    ],
    properties: ['openFile']
  });
  if (r.canceled) return null;
  return openFilePath(r.filePaths[0]);
});

ipcMain.handle('suite:openPath', async (_e, file) => {
  if (!fs.existsSync(file)) {
    const s = readSettings();
    writeSettings({ recentFiles: (s.recentFiles || []).filter((f) => f !== file) });
    return { error: 'That file no longer exists.' };
  }
  return openFilePath(file);
});

ipcMain.handle('files:recent', () => (readSettings().recentFiles || []).filter((f) => fs.existsSync(f)).map((f) => ({ file: f, name: path.basename(f), folder: path.dirname(f) })));

// Save As, step 1: the native dialog (folder, file name and file type), like Office.
ipcMain.handle('files:chooseSavePath', async (e, { suggestedName, filters, folder }) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, {
    title: 'Save As',
    defaultPath: path.join(folder && fs.existsSync(folder) ? folder : startFolder(), suggestedName),
    filters
  });
  if (r.canceled || !r.filePath) return null;
  return { file: r.filePath, ext: path.extname(r.filePath).toLowerCase().slice(1) };
});

// Save As, step 2: write the bytes the renderer produced for the chosen type.
ipcMain.handle('files:writeFile', async (_e, { file, data }) => {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(data));
  } catch (err) {
    // EPERM / EACCES on Windows is usually "Controlled folder access" or a read-only folder.
    return { ok: false, code: err.code || 'ERROR', error: err.message, file };
  }
  rememberFile(file);
  return { ok: true, file, name: path.basename(file) };
});

// Opens the Windows Security page where Nilce Office can be allowed through Controlled folder access.
ipcMain.handle('system:openSecurity', async () => {
  if (process.platform !== 'win32') return false;
  try { await shell.openExternal('windowsdefender://ransomwareprotection'); return true; } catch { return false; }
});

ipcMain.handle('pdf:toHtml', async (_e, data) => {
  try {
    const tmp = path.join(app.getPath('temp'), `nilce-${Date.now()}.pdf`);
    fs.writeFileSync(tmp, Buffer.from(data));
    try { return { ok: true, html: await importers.loadDocHtml(tmp) }; } finally { fs.rmSync(tmp, { force: true }); }
  } catch (err) { return { ok: false, error: String(err.message || err) }; }
});

ipcMain.handle('pdf:esign', async (_e, { bytes, png, pages, position, date, name, digital, signerEmail }) => {
  try {
    let out = await sign.stampSignature(Buffer.from(bytes), Buffer.from(png, 'base64'), { pages, position, date, name });
    if (digital) {
      if (!(name || '').trim()) throw new Error('Enter the signer name to add the digital certificate.');
      out = await sign.signPdf(out, identityFor(name.trim(), signerEmail), { name: name.trim() });
    }
    return { ok: true, data: new Uint8Array(out) };
  } catch (err) { return { ok: false, error: String(err.message || err) }; }
});

ipcMain.handle('system:openFolder', async (_e, folder) => shell.openPath(folder));

ipcMain.handle('files:chooseFolder', async (e, title) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { title, defaultPath: startFolder(), properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('files:writeMany', async (_e, { folder, files }) => {
  fs.mkdirSync(folder, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(folder, f.name), Buffer.from(f.data));
  writeSettings({ lastFolder: folder });
  return { folder, count: files.length };
});

ipcMain.handle('files:reveal', (_e, file) => { shell.showItemInFolder(file); });
ipcMain.handle('files:quickFolders', () => ({
  documents: app.getPath('documents'), desktop: app.getPath('desktop'), downloads: app.getPath('downloads'), last: startFolder()
}));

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
  fs.writeFileSync(target, await docToDocx(html));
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

ipcMain.handle('files:saveBinary', async (e, { data, file, ext, label, forceDialog }) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  let target = !forceDialog && file && file.toLowerCase().endsWith(`.${ext}`) ? file : null;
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


// ---- Page layout (paper, margins, header/footer) carried in a leading marker ----
const PAPER = { letter: [8.5, 11], a4: [8.27, 11.69], legal: [8.5, 14] };
function parsePage(html) {
  const m = /^<div data-nilce-page="([^"]*)"><\/div>/.exec(html || '');
  let page = {};
  if (m) { try { page = JSON.parse(decodeURIComponent(m[1])); } catch { page = {}; } }
  const dims = PAPER[page.size] || PAPER.letter;
  const landscape = page.orient === 'landscape';
  const cm = (v) => (Number.isFinite(+v) ? +v : 2.54) / 2.54;
  return {
    html: m ? html.slice(m[0].length) : html,
    landscape,
    width: landscape ? dims[1] : dims[0], height: landscape ? dims[0] : dims[1],
    margins: { top: cm(page.mt), bottom: cm(page.mb), left: cm(page.ml), right: cm(page.mr) },
    header: String(page.header || ''), footer: String(page.footer || ''), number: !!page.number
  };
}
const escHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---- Export, electronic signature and email (shared by every app) ----
async function htmlToPdf(html, opts = {}) {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  const lay = opts.slides ? null : parsePage(html);
  if (lay) html = lay.html;
  const page = opts.slides ? `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${html}</body></html>` : `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:Calibri,Arial,sans-serif;font-size:12pt;line-height:1.5}p{margin:0 0 8pt}table{border-collapse:collapse}td,th{border:1px solid #888;padding:4px}img{max-width:100%}</style></head><body>${html}</body></html>`;
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page));
  const pdf = await win.webContents.printToPDF(opts.slides
    ? { pageSize: { width: 10, height: 5.625 }, margins: { marginType: 'none' }, printBackground: true, preferCSSPageSize: true }
    : {
      pageSize: { width: lay.width, height: lay.height }, landscape: false,
      margins: lay.margins, printBackground: true,
      displayHeaderFooter: !!(lay.header || lay.footer || lay.number),
      headerTemplate: `<div style="font-size:9px;color:#666;width:100%;text-align:center;font-family:Calibri,Arial">${escHtml(lay.header)}</div>`,
      footerTemplate: `<div style="font-size:9px;color:#666;width:100%;text-align:center;font-family:Calibri,Arial">${escHtml(lay.footer)}${lay.number ? `${lay.footer ? ' &nbsp;|&nbsp; ' : ''}Page <span class="pageNumber"></span> of <span class="totalPages"></span>` : ''}</div>`
    });
  win.destroy();
  return pdf;
}

async function docToDocx(raw) {
  const lay = parsePage(raw);
  const tw = (inch) => Math.round(inch * 1440);
  const opts = {
    orientation: lay.landscape ? 'landscape' : 'portrait',
    pageSize: { width: tw(lay.landscape ? lay.height : lay.width), height: tw(lay.landscape ? lay.width : lay.height) },
    margins: { top: tw(lay.margins.top), bottom: tw(lay.margins.bottom), left: tw(lay.margins.left), right: tw(lay.margins.right), header: 720, footer: 720, gutter: 0 },
    header: !!lay.header, footer: !!(lay.footer || lay.number), pageNumber: lay.number
  };
  const head = lay.header ? `<p>${escHtml(lay.header)}</p>` : null;
  const foot = lay.footer ? `<p>${escHtml(lay.footer)}</p>` : (lay.number ? '<p></p>' : null);
  return Buffer.from(await HTMLToDOCX(`<!DOCTYPE html><html><body>${lay.html}</body></html>`, head, opts, foot));
}

function identityFor(name, email) {
  return sign.loadIdentity(app.getPath('userData'), name, email);
}

// Builds the file that will be shared: a signed PDF, or the original file plus a signature file.
async function buildShare({ app: appKind, html, xlsx, bytes: given, baseName, mode, signer, signerEmail }) {
  const name = (signer || '').trim();
  if (!name) throw new Error('Enter the signer name first.');
  const identity = identityFor(name, signerEmail);
  const files = [];
  if (mode === 'pdf') {
    if (appKind === 'sheets') throw new Error('PDF export is available for documents and presentations.');
    const pdf = await htmlToPdf(html, { slides: appKind === 'slides' });
    const signed = await sign.signPdf(pdf, identity, { name });
    files.push({ name: `${baseName}.pdf`, data: signed, type: 'application/pdf' });
  } else {
    const ext = { docs: 'docx', sheets: 'xlsx', slides: 'pptx' }[appKind];
    const bytes = appKind === 'docs' ? await docToDocx(html) : Buffer.from(given || xlsx);
    const type = {
      docs: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sheets: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      slides: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    }[appKind];
    files.push({ name: `${baseName}.${ext}`, data: bytes, type });
    const sig = sign.signFileDetached(bytes, identity, { name, fileName: `${baseName}.${ext}` });
    files.push({ name: `${baseName}.${ext}.nilce-signature.json`, data: Buffer.from(JSON.stringify(sig, null, 2)), type: 'application/json' });
  }
  return files;
}

// Conversions used by Save As (the renderer asks, the main process converts).
ipcMain.handle('export:print', async (_e, { html, slides }) => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  const lay = slides ? null : parsePage(html);
  const body = lay ? lay.html : html;
  const fixed = lay ? `${lay.header ? `<div style="position:fixed;top:0;left:0;right:0;text-align:center;font-size:9pt;color:#666">${escHtml(lay.header)}</div>` : ''}${lay.footer ? `<div style="position:fixed;bottom:0;left:0;right:0;text-align:center;font-size:9pt;color:#666">${escHtml(lay.footer)}</div>` : ''}` : '';
  const css = slides ? '' : '<style>body{font-family:Calibri,Arial,sans-serif;font-size:12pt;line-height:1.5}p{margin:0 0 8pt}table{border-collapse:collapse}td,th{border:1px solid #888;padding:4px}img{max-width:100%}</style>';
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<!DOCTYPE html><html><head><meta charset="utf-8">${css}</head><body>${fixed}${body}</body></html>`));
  const opts = { silent: false, printBackground: true };
  if (lay) {
    opts.landscape = false;
    opts.pageSize = { width: Math.round(lay.width * 25400), height: Math.round(lay.height * 25400) };
    opts.pageSize.width = Math.round(lay.width * 25400);
    opts.margins = { marginType: 'custom', top: Math.round(lay.margins.top * 96), bottom: Math.round(lay.margins.bottom * 96), left: Math.round(lay.margins.left * 96), right: Math.round(lay.margins.right * 96) };
  }
  return new Promise((resolve) => win.webContents.print(opts, (ok, reason) => { win.destroy(); resolve({ ok, reason }); }));
});

ipcMain.handle('export:slidesPng', async (_e, htmls) => {
  const out = [];
  for (const html of htmls) {
    const win = new BrowserWindow({ show: false, width: 960, height: 540, useContentSize: true, webPreferences: { sandbox: true, javascript: false, offscreen: false } });
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;overflow:hidden">${html}</body></html>`));
    await new Promise((r) => setTimeout(r, 150));
    const img = await win.webContents.capturePage();
    out.push(new Uint8Array(img.toPNG()));
    win.destroy();
  }
  return out;
});

ipcMain.handle('export:docx', async (_e, html) => new Uint8Array(await docToDocx(html)));
ipcMain.handle('export:slidesPdf', async (_e, html) => new Uint8Array(await htmlToPdf(html, { slides: true })));
ipcMain.handle('export:pdf', async (_e, html) => new Uint8Array(await htmlToPdf(html)));

ipcMain.handle('share:save', async (e, args) => {
  try {
    const win = BrowserWindow.fromWebContents(e.sender);
    writeSettings({ signerName: args.signer, signerEmail: args.signerEmail || '' });
    const files = await buildShare(args);
    const main = files[0];
    const r = await dialog.showSaveDialog(win, { defaultPath: main.name });
    if (r.canceled) return { ok: true, canceled: true };
    fs.writeFileSync(r.filePath, main.data);
    for (const extra of files.slice(1)) fs.writeFileSync(path.join(path.dirname(r.filePath), path.basename(r.filePath) + '.nilce-signature.json'), extra.data);
    return { ok: true, file: r.filePath, signedExtra: files.length > 1 };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('share:email', async (_e, args) => {
  try {
    writeSettings({ signerName: args.signer, signerEmail: args.signerEmail || '' });
    const files = await buildShare(args);
    const eml = sign.buildEml({ to: args.to, subject: args.subject || args.baseName, body: args.body || '', attachments: files });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nilce-mail-'));
    const file = path.join(dir, `${args.baseName}.eml`);
    fs.writeFileSync(file, eml);
    const err = await shell.openPath(file);
    if (err) return { ok: false, error: `Could not open your mail program: ${err}. The draft is saved at ${file}` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('share:verify', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const a = await dialog.showOpenDialog(win, { title: 'Choose the signed file', properties: ['openFile'] });
  if (a.canceled) return null;
  const file = a.filePaths[0];
  const sigFile = `${file}.nilce-signature.json`;
  if (!fs.existsSync(sigFile)) return { ok: false, error: 'No signature file (.nilce-signature.json) found next to this file. Signed PDFs can be checked in any PDF reader.' };
  return { ok: true, ...sign.verifyFileSignature(fs.readFileSync(file), JSON.parse(fs.readFileSync(sigFile, 'utf8'))) };
});

ipcMain.handle('photo:search', async (_e, { query, count, shape }) => {
  try { return { ok: true, photos: await searchPhotos(query, { count, shape }) }; } catch (err) { return { ok: false, error: String(err.message || err) }; }
});
ipcMain.handle('photo:fetch', async (_e, url) => {
  try { return { ok: true, src: await fetchPhoto(url) }; } catch (err) { return { ok: false, error: String(err.message || err) }; }
});
ipcMain.handle('image:slide', async (_e, args) => {
  try { return { ok: true, ...(await slideImage(readSettings(), args)) }; } catch (err) { return { ok: false, error: String(err.message || err) }; }
});

ipcMain.handle('ai:image', async (_e, { prompt, w, h }) => {
  try {
    return { ok: true, src: await generateImage(readSettings(), prompt, w, h) };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

if (app.isPackaged) localAi.setBundledDir(path.join(process.resourcesPath, 'models'));
const modelsDir = () => path.join(app.getPath('userData'), 'models');

ipcMain.handle('ai:run', async (e, { action, text, options }) => {
  try {
    return { ok: true, text: await runAction(readSettings(), { modelsDir: modelsDir(), onProgress: (m) => e.sender.send('ai:progress', m) }, action, text, options) };
  } catch (err) {
    return { ok: false, error: String(err.message || err), code: err.code || 'FAILED' };
  }
});

// ---- Free AI inside the app: status, guided download with progress, remove ----
ipcMain.handle('aisetup:status', () => {
  const models = localAi.listModels(modelsDir());
  const active = localAi.activeModel(modelsDir(), readSettings().localModel);
  return { models, active: active ? active.id : null };
});

ipcMain.handle('aisetup:download', async (e, id) => {
  try {
    await localAi.download(modelsDir(), id, (p) => e.sender.send('aisetup:progress', p));
    writeSettings({ aiProvider: readSettings().aiProvider === 'ollama' ? 'auto' : readSettings().aiProvider, localModel: id });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('aisetup:cancel', () => { localAi.cancelDownload(); return true; });
ipcMain.handle('aisetup:remove', (_e, id) => { localAi.removeModel(modelsDir(), id); return true; });
ipcMain.handle('aisetup:use', (_e, id) => { writeSettings({ localModel: id }); return true; });

ipcMain.handle('app:version', () => app.getVersion());

// Self-test used by the build: runs the AI exactly as the packaged app does and exits 0 only if it answers.
if (process.argv.includes('--ai-selftest')) {
  const outArg = process.argv.find((a) => a.startsWith('--out='));
  const outFile = outArg ? outArg.slice(6) : path.join(app.getPath('temp'), 'nilce-ai-selftest.txt');
  app.whenReady().then(async () => {
    const lines = [`packaged=${app.isPackaged}`, `resources=${process.resourcesPath}`, `arch=${process.arch} platform=${process.platform}`];
    let code = 1;
    try {
      const bundled = path.join(process.resourcesPath, 'models');
      lines.push(`bundledDir=${bundled} exists=${fs.existsSync(bundled)} files=${fs.existsSync(bundled) ? fs.readdirSync(bundled).join(',') : ''}`);
      const text = await runAction({ ...readSettings(), aiProvider: 'auto' }, { modelsDir: modelsDir() }, 'fix', 'Ola komo estas, yo estoi byen', {});
      lines.push(`ANSWER: ${text}`);
      code = text && text.trim() ? 0 : 1;
      // Opening formats and signing, inside the packaged app.
      const { PDFDocument, StandardFonts } = require('pdf-lib');
      const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'nilce-st-'));
      const pdf = await PDFDocument.create(); const font = await pdf.embedFont(StandardFonts.Helvetica);
      pdf.addPage().drawText('Hola desde el PDF', { x: 50, y: 700, font, size: 14 });
      const pdfPath = path.join(tmp, 'a.pdf'); fs.writeFileSync(pdfPath, await pdf.save());
      const pdfHtml = await importers.loadDocHtml(pdfPath);
      lines.push(`PDF_OPEN: ${pdfHtml.replace(/<[^>]+>/g, ' ').trim()}`);
      if (!/Hola desde el PDF/.test(pdfHtml)) code = 1;
      fs.writeFileSync(path.join(tmp, 'a.rtf'), '{\\rtf1\\ansi Hola RTF\\par}');
      const rtf = await importers.loadDocHtml(path.join(tmp, 'a.rtf'));
      if (!/Hola RTF/.test(rtf)) { code = 1; lines.push('RTF_FAIL'); }
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
      const signed = await sign.stampSignature(fs.readFileSync(pdfPath), png, { name: 'Test' });
      const digital = await sign.signPdf(signed, identityFor('Test', ''), { name: 'Test' });
      lines.push(`SIGNED_BYTES: ${digital.length} byterange=${digital.includes('/ByteRange')}`);
      if (!digital.includes('/ByteRange')) code = 1;
    } catch (err) {
      lines.push(`ERROR code=${err.code} message=${err.message}`, String(err.stack || ''));
    }
    fs.writeFileSync(outFile, lines.join('\n'));
    app.exit(code);
  });
} else
app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => { try { localAi.unload(); } catch { /* ignore */ } });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
