// File menu (like the Office "File" tab): New, Open, Save, Save As, Export, Print, Share.
// It works the same way for Docs, Sheets and Slides through the small adapters below.
const APPS = {
  docs: {
    label: 'Document', native: 'docx',
    formats: [['docx', 'Word Document'], ['pdf', 'PDF'], ['odt', 'OpenDocument Text'], ['rtf', 'Rich Text Format'], ['html', 'Web Page'], ['txt', 'Plain Text'], ['md', 'Markdown']],
    base: () => baseNameFor('docs'),
    getFile: () => currentFile,
    setFile: (file, name) => { currentFile = file; $('#doc-name').textContent = name; },
    bytes: (ext) => formatBytes(ext),
    msg: (m) => setStatus(m),
    print: () => window.nilce.printHtml({ html: window.withPage(editor.innerHTML), slides: false })
  },
  sheets: {
    label: 'Spreadsheet', native: 'xlsx',
    formats: [['xlsx', 'Excel Workbook'], ['csv', 'CSV (comma delimited)'], ['tsv', 'Text (tab delimited)'], ['html', 'Web Page'], ['pdf', 'PDF']],
    base: () => NilceSheetsApp.sheetBaseName(),
    getFile: () => NilceSheetsApp.sheetGetFile(),
    setFile: (file, name) => NilceSheetsApp.sheetSetFile(file, name),
    bytes: (ext) => NilceSheetsApp.sheetBytes(ext),
    msg: (m, err) => NilceSheetsApp.sheetMessage(m, err),
    print: () => window.nilce.printHtml({ html: NilceSheetsApp.sheetPrintHtml(), slides: false })
  },
  slides: {
    label: 'Presentation', native: 'pptx',
    formats: [['pptx', 'PowerPoint Presentation'], ['pdf', 'PDF']],
    base: () => NilceSlidesApp.slidesBaseName(),
    getFile: () => NilceSlidesApp.slidesGetFile(),
    setFile: (file, name) => NilceSlidesApp.slidesSetFile(file, name),
    bytes: (ext) => NilceSlidesApp.slidesBytes(ext),
    msg: (m, err) => NilceSlidesApp.slidesMessage(m, err),
    print: () => window.nilce.printHtml({ html: NilceSlidesApp.slidesPdfHtml(), slides: true })
  }
};

APPS.pdf = {
  label: 'PDF', native: 'pdf',
  formats: [['pdf', 'PDF']],
  base: () => NilcePdfApp.pdfBaseName(),
  getFile: () => NilcePdfApp.pdfGetFile(),
  setFile: (file, name) => NilcePdfApp.pdfSetFile(file, name),
  bytes: () => NilcePdfApp.pdfBytesOut(),
  msg: (m, err) => NilcePdfApp.pdfMessage(m, err),
  print: async () => window.nilce.printHtml({ html: await NilcePdfApp.pdfPrintHtml(), slides: true })
};

const extOf = (f) => (f && f.includes('.') ? f.split('.').pop().toLowerCase() : '');
const folderOfPath = (f) => (f ? f.replace(/[\\/][^\\/]*$/, '') : '');

// A clear message when Windows refuses to let the app write (Controlled folder access, read-only folder...).
async function explainSaveError(app, res) {
  const blocked = res.code === 'EPERM' || res.code === 'EACCES';
  if (!blocked) { alert(`The file could not be saved.\n\n${res.error}`); return; }
  const open = confirm(
    'Windows did not allow Nilce Office to save in this folder:\n' + res.file + '\n\n' +
    'This is usually Windows Security "Controlled folder access", which protects Documents, Pictures and Desktop.\n\n' +
    'To allow it: Windows Security > Virus & threat protection > Ransomware protection > ' +
    'Allow an app through Controlled folder access > Add an allowed app > choose Nilce Office.\n\n' +
    'Press OK to open Windows Security now. You can also save in another folder, such as Downloads.');
  if (open) await window.nilce.openSecurity();
}

async function writeAs(app, file, ext) {
  const data = await app.bytes(ext);
  const res = await window.nilce.writeFile({ file, data });
  if (!res.ok) { await explainSaveError(app, res); throw new Error(res.code === 'EPERM' || res.code === 'EACCES' ? 'Windows blocked saving in that folder.' : res.error); }
  if (ext === app.native) app.setFile(res.file, res.name);
  app.msg(`Saved ${res.name}`);
  return res;
}

async function fileSaveAs(appId, preferredExt, folder) {
  const app = APPS[appId];
  if (!app) return;
  const first = preferredExt || app.native;
  const order = [first, ...app.formats.map((f) => f[0]).filter((e) => e !== first)];
  const nameOf = (ext) => (app.formats.find((f) => f[0] === ext) || [ext, ext])[1];
  const filters = order.map((ext) => ({ name: `${nameOf(ext)} (*.${ext})`, extensions: [ext] }));
  try {
    const choice = await window.nilce.chooseSavePath({ suggestedName: `${app.base()}.${first}`, filters, folder: folder || folderOfPath(app.getFile()) });
    if (!choice) return;
    let { file, ext } = choice;
    if (!order.includes(ext)) { ext = first; file = `${file}.${ext}`; }
    await writeAs(app, file, ext);
  } catch (err) { app.msg(`Could not save: ${err.message}`, true); }
}

async function fileSave(appId) {
  const app = APPS[appId];
  if (!app) return;
  const file = app.getFile();
  if (file && extOf(file) === app.native) {
    try { await writeAs(app, file, app.native); } catch (err) { app.msg(`Could not save: ${err.message}`, true); }
  } else {
    await fileSaveAs(appId);
  }
}

async function filePrint(appId) {
  const app = APPS[appId];
  if (!app) return;
  try {
    const r = await app.print();
    if (r && r.ok === false && r.reason && r.reason !== 'cancelled') app.msg(`Could not print: ${r.reason}`, true);
  } catch (err) { app.msg(`Could not print: ${err.message}`, true); }
}

async function exportSlidePictures() {
  const folder = await window.nilce.chooseFolder('Choose a folder for the slide pictures');
  if (!folder) return;
  try {
    NilceSlidesApp.slidesMessage('Creating pictures...');
    const pngs = await window.nilce.exportSlidesPng(NilceSlidesApp.slidePageHtmls());
    const base = NilceSlidesApp.slidesBaseName();
    const files = pngs.map((data, i) => ({ name: `${base} - slide ${i + 1}.png`, data }));
    await window.nilce.writeMany({ folder, files });
    NilceSlidesApp.slidesMessage(`Saved ${files.length} pictures in ${folder}`);
  } catch (err) { NilceSlidesApp.slidesMessage(`Could not create pictures: ${err.message}`, true); }
}

// ---------------- File menu screen ----------------
const bs = { el: $('#backstage'), pane: $('#bs-pane'), section: 'open' };

function activeAppId() {
  return currentApp();
}

function bsButton(label, hint, onClick, primary) {
  const b = document.createElement('button');
  b.className = `bs-item${primary ? ' primary' : ''}`;
  b.innerHTML = `<strong>${label}</strong>${hint ? `<span>${hint}</span>` : ''}`;
  b.addEventListener('click', onClick);
  return b;
}

function bsTitle(text) {
  const h = document.createElement('h2');
  h.textContent = text;
  return h;
}

function bsNote(text) {
  const p = document.createElement('p');
  p.className = 'hint';
  p.textContent = text;
  return p;
}

async function renderPane(section) {
  bs.section = section;
  $$('.bs-nav [data-bs]').forEach((b) => b.classList.toggle('active', b.dataset.bs === section));
  const pane = bs.pane;
  pane.innerHTML = '';
  const appId = activeAppId();
  const app = appId && APPS[appId];
  const needsFile = ['save', 'saveas', 'export', 'print', 'share'].includes(section);
  if (needsFile && !app) {
    pane.append(bsTitle('Nothing open'), bsNote('Open or create a document, spreadsheet or presentation first.'));
    return;
  }

  if (section === 'new') {
    pane.append(bsTitle('New'));
    const row = document.createElement('div');
    row.className = 'bs-tiles';
    [['Blank document', '#suite-new-doc'], ['Blank spreadsheet', '#suite-new-sheet'], ['Blank presentation', '#suite-new-slides']].forEach(([label, sel]) =>
      row.append(bsButton(label, '', () => { closeBackstage(); $(sel).click(); })));
    pane.append(row);
  } else if (section === 'open') {
    pane.append(bsTitle('Open'));
    pane.append(bsButton('Browse...', 'Choose a file from any folder', () => { closeBackstage(); $('#suite-open').click(); }, true));
    const recent = await window.nilce.recentFiles();
    pane.append(Object.assign(document.createElement('h3'), { textContent: 'Recent' }));
    if (!recent.length) pane.append(bsNote('Files you open or save will appear here.'));
    recent.forEach((r) => pane.append(bsButton(r.name, r.folder, async () => {
      const doc = await window.nilce.openPath(r.file);
      if (doc.error) { alert(doc.error); return renderPane('open'); }
      closeBackstage();
      openInSuite(doc);
    })));
  } else if (section === 'save') {
    closeBackstage();
    fileSave(appId);
  } else if (section === 'saveas') {
    pane.append(bsTitle('Save As'));
    pane.append(bsNote('Choose where to save. The next window lets you pick the folder, the file name and the file type.'));
    const q = await window.nilce.quickFolders();
    const where = [['Browse...', 'Pick any folder on this computer', '', true], ['Last used folder', q.last, q.last], ['Documents', q.documents, q.documents], ['Desktop', q.desktop, q.desktop], ['Downloads', q.downloads, q.downloads]];
    where.forEach(([label, hint, folder, primary]) => pane.append(bsButton(label, hint, () => { closeBackstage(); fileSaveAs(appId, null, folder); }, primary)));
  } else if (section === 'export') {
    pane.append(bsTitle('Export'));
    pane.append(Object.assign(document.createElement('h3'), { textContent: 'PDF' }));
    if (app.formats.some((f) => f[0] === 'pdf')) pane.append(bsButton('Create PDF', 'Keep the layout and share it with anyone', () => { closeBackstage(); fileSaveAs(appId, 'pdf'); }, true));
    pane.append(Object.assign(document.createElement('h3'), { textContent: 'Change file type' }));
    app.formats.filter((f) => f[0] !== 'pdf').forEach(([ext, name]) => pane.append(bsButton(name, `.${ext}`, () => { closeBackstage(); fileSaveAs(appId, ext); })));
    if (appId === 'slides') {
      pane.append(Object.assign(document.createElement('h3'), { textContent: 'Pictures' }));
      pane.append(bsButton('PNG pictures', 'One picture for each slide, saved in a folder', () => { closeBackstage(); exportSlidePictures(); }));
    }
  } else if (section === 'print') {
    pane.append(bsTitle('Print'));
    pane.append(bsButton('Print', 'Choose a printer, or "Save as PDF", in the next window', () => { closeBackstage(); filePrint(appId); }, true));
  } else if (section === 'share') {
    pane.append(bsTitle('Share'));
    pane.append(bsButton('Sign and email', 'Add your electronic signature and open an email with the file attached', () => { closeBackstage(); $('#suite-share').click(); }, true));
    pane.append(bsButton('Sign and save', 'Create a signed PDF or a signed copy of the file', () => { closeBackstage(); $('#suite-share').click(); }));
    pane.append(bsButton('Verify a signature', 'Check that a signed file was not changed', () => { closeBackstage(); $('#suite-verify').click(); }));
  } else if (section === 'options') {
    closeBackstage();
    showView('settings');
  }
}

function openBackstage(section) {
  bs.el.hidden = false;
  renderPane(section || (activeAppId() ? 'saveas' : 'open'));
}
function closeBackstage() { bs.el.hidden = true; }

$('#suite-file').addEventListener('click', () => openBackstage());
$('#bs-back').addEventListener('click', closeBackstage);
$$('.bs-nav [data-bs]').forEach((b) => b.addEventListener('click', () => renderPane(b.dataset.bs)));
$$('.fs-save').forEach((b) => b.addEventListener('click', () => fileSave(activeAppId())));
$$('.fs-saveas').forEach((b) => b.addEventListener('click', () => fileSaveAs(activeAppId())));

// Keyboard shortcuts, like Office
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !bs.el.hidden) { closeBackstage(); return; }
  if (!(e.ctrlKey || e.metaKey) || e.target.closest('input, textarea, select')) return;
  const k = e.key.toLowerCase();
  const id = activeAppId();
  if (k === 's' && id) { e.preventDefault(); e.shiftKey ? fileSaveAs(id) : fileSave(id); }
  else if (k === 'o') { e.preventDefault(); $('#suite-open').click(); }
  else if (k === 'n') { e.preventDefault(); $({ docs: '#suite-new-doc', sheets: '#suite-new-sheet', slides: '#suite-new-slides' }[id] || '#suite-new-doc').click(); }
  else if (k === 'p' && id) { e.preventDefault(); filePrint(id); }
});
