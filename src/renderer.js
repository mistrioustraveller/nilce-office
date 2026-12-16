// Nilce Office: home screen and settings.
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

// Navigation between views.
function showView(name) {
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  document.body.dataset.view = name;
  if (name === 'sheets') openSheets();
  if (name === 'slides') openSlides();
  if (name === 'pdf') NilcePdfApp.wirePdfUi();
}

let slidesReady = false;
function openSlides() {
  if (slidesReady) { setTimeout(() => window.dispatchEvent(new Event('resize')), 0); return; }
  slidesReady = true;
  NilceSlidesApp.wireSlidesUi();
  setTimeout(() => NilceSlidesApp.initSlides(), 0);
}

let sheetsReady = false;
function openSheets() {
  if (sheetsReady) return;
  sheetsReady = true;
  NilceSheetsApp.initSheets();
  NilceSheetsApp.wireSheetsUi();
}
$$('.nav-item').forEach((btn) => btn.addEventListener('click', () => showView(btn.dataset.view)));
$$('.tile.clickable').forEach((t) => t.addEventListener('click', () => showView(t.dataset.view)));

const form = $('#settings-form');

function showProviderFields() {
  const provider = form.aiProvider.value;
  $$('fieldset[data-provider]').forEach((fs) => {
    fs.hidden = !fs.dataset.provider.split(' ').includes(provider);
  });
  $('.only-openai').hidden = provider !== 'openai-compatible';
}

async function loadSettings() {
  const s = await window.nilce.getSettings();
  form.aiProvider.value = s.aiProvider;
  form.imageProvider.value = s.imageProvider || 'pollinations';
  for (const key of ['ollamaUrl', 'ollamaModel', 'apiBaseUrl', 'apiKey', 'apiModel', 'sdUrl', 'imageBaseUrl', 'imageKey', 'imageModel']) {
    form[key].value = s[key] || '';
  }
  showProviderFields();
}

form.addEventListener('change', showProviderFields);

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  await window.nilce.setSettings(data);
  $('#save-result').textContent = 'Saved.';
  setTimeout(() => ($('#save-result').textContent = ''), 2000);
});

$('#test-ollama').addEventListener('click', async () => {
  const out = $('#test-result');
  out.textContent = 'Checking...';
  try {
    const res = await fetch(`${form.ollamaUrl.value.replace(/\/$/, '')}/api/tags`);
    const json = await res.json();
    const names = (json.models || []).map((m) => m.name);
    out.textContent = names.length
      ? `Connected. Models on this PC: ${names.join(', ')}`
      : 'Connected, but no models are installed yet.';
  } catch {
    out.textContent = 'Could not reach Ollama. Is it installed and running?';
  }
});

window.nilce.version().then((v) => ($('#version').textContent = `Version ${v}`));
loadSettings();

// ---------------- Nilce Docs ----------------
const editor = $('#editor');
let currentFile = null;
let savedRange = null;

function setStatus(msg) {
  $('#doc-status').textContent = msg;
  if (msg) setTimeout(() => { if ($('#doc-status').textContent === msg) $('#doc-status').textContent = ''; }, 3000);
}

function setDoc(html, file, name) {
  editor.innerHTML = html || '<p><br></p>';
  currentFile = file || null;
  $('#doc-name').textContent = name || 'Untitled';
}

// Remember the selection so toolbar and AI buttons can use it.
document.addEventListener('selectionchange', () => {
  const sel = window.getSelection();
  if (sel.rangeCount && editor.contains(sel.anchorNode)) savedRange = sel.getRangeAt(0).cloneRange();
});

function restoreSelection() {
  editor.focus();
  if (savedRange) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(savedRange);
  }
}

// Keep the editor selection when pressing toolbar buttons.
$$('.toolbar button, .ai-btn').forEach((b) => b.addEventListener('mousedown', (e) => e.preventDefault()));
$$('.toolbar button[data-cmd]').forEach((b) =>
  b.addEventListener('click', () => { restoreSelection(); document.execCommand(b.dataset.cmd); })
);
$('#insert-table').addEventListener('click', () => {
  restoreSelection();
  const rows = Math.min(30, Math.max(1, parseInt($('#tbl-rows').value, 10) || 3));
  const cols = Math.min(12, Math.max(1, parseInt($('#tbl-cols').value, 10) || 3));
  const row = `<tr>${'<td><br></td>'.repeat(cols)}</tr>`;
  document.execCommand('insertHTML', false, `<table><tbody>${row.repeat(rows)}</tbody></table><p><br></p>`);
});
$('#insert-image').addEventListener('click', () => $('#image-input').click());
$('#image-input').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { restoreSelection(); document.execCommand('insertImage', false, reader.result); };
  reader.readAsDataURL(file);
  e.target.value = '';
});
$('#fmt-block').addEventListener('change', (e) => {
  restoreSelection();
  document.execCommand('formatBlock', false, e.target.value);
});

// Save As: every format goes through one place.
async function formatBytes(fmt) {
  const html = editor.innerHTML;
  const enc = (t) => new TextEncoder().encode(t);
  switch (fmt) {
    case 'docx': return window.nilce.exportDocx(withPage(html));
    case 'pdf': return window.nilce.exportPdf(withPage(html));
    case 'html': return enc(NilceDocsTools.toStandaloneHtml(html, baseNameFor('docs')));
    case 'txt': return enc(NilceDocsTools.toText(editor));
    case 'md': return enc(NilceDocsTools.toMarkdown(html));
    case 'rtf': return enc(NilceDocsTools.toRtf(editor));
    case 'odt': return NilceDocsTools.toOdt(html);
    default: throw new Error(`Unknown format ${fmt}`);
  }
}



// AI actions: work on the selection, or on the whole document.
const escapeHtml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

$$('.ai-btn').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const status = $('#ai-status');
    restoreSelection();
    const sel = window.getSelection();
    const hasSelection = sel.rangeCount && !sel.isCollapsed && editor.contains(sel.anchorNode);
    if (!hasSelection) {
      const range = document.createRange();
      range.selectNodeContents(editor);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    const text = hasSelection
      ? sel.toString()
      : Array.from(editor.children).map((el) => el.innerText.replace(/\n+$/, '')).join('\n');
    if (!text.trim()) { status.className = 'hint error'; status.textContent = 'Write some text first.'; return; }

    const target = sel.getRangeAt(0).cloneRange();
    $$('.ai-btn').forEach((b) => (b.disabled = true));
    status.className = 'hint';
    status.textContent = 'Working...';
    const action = btn.dataset.ai;
    if (action === 'custom' && !$('#ai-custom').value.trim()) { $$('.ai-btn').forEach((b) => (b.disabled = false)); status.className = 'hint error'; status.textContent = 'Write the instruction first.'; return; }
    const result = await window.nilce.ai(action, text, {
      style: $('#ai-style').value,
      language: $('#ai-lang').value,
      prompt: $('#ai-custom').value
    });
    $$('.ai-btn').forEach((b) => (b.disabled = false));

    if (!result.ok) {
      status.className = 'hint error';
      status.textContent = aiFailText(result);
      return;
    }
    const toHtml = (t) => t.split(/\n+/).map((l) => `<p>${escapeHtml(l)}</p>`).join('');
    const apply = (txt) => {
      // Insert through the editor's own command so Undo works.
      editor.focus();
      sel.removeAllRanges();
      const r = target.cloneRange();
      if (action === 'continue') { if (!hasSelection) r.selectNodeContents(editor); r.collapse(false); }
      sel.addRange(r);
      if (action === 'continue') document.execCommand('insertHTML', false, toHtml(txt));
      else document.execCommand('insertHTML', false, hasSelection && !txt.includes('\n') ? escapeHtml(txt) : toHtml(txt));
      status.className = 'hint';
      status.textContent = 'Done. Use Undo to revert.';
    };
    if (action === 'variants') {
      let list = [];
      try { list = JSON.parse(result.text); } catch (_) { list = [result.text]; }
      const box = $('#variants-list');
      box.textContent = '';
      list.forEach((v, i) => {
        const bt = document.createElement('button');
        bt.className = 'variant';
        bt.innerHTML = '<strong></strong><span></span>';
        bt.firstChild.textContent = `Version ${i + 1}`;
        bt.lastChild.textContent = v;
        bt.addEventListener('click', () => { $('#variants-modal').hidden = true; apply(v); });
        box.appendChild(bt);
      });
      $('#variants-modal').hidden = false;
      status.textContent = 'Pick a version.';
      return;
    }
    apply(result.text);
  });
});

// ---------------- Suite-wide actions (one Open, one New, one Share for every app) ----------------
function ensureSheets() { openSheets(); }

async function openInSuite(doc) {
  if (!doc || doc.error) { if (doc && window.toast) window.toast(doc.error, 6000); return; }
  if (doc.kind === 'pdf') {
    showView('pdf');
    await NilcePdfApp.openPdfBytes(doc.data, doc.name, doc.file);
    return;
  }
  if (doc.kind === 'slides') {
    showView('slides');
    await NilceSlidesApp.openSlidesBytes(doc.data, doc.name, doc.file);
    return;
  }
  if (doc.kind === 'sheets') {
    showView('sheets');
    ensureSheets();
    await NilceSheetsApp.openSheetBytes(doc.data, doc.name, doc.file);
  } else {
    showView('docs');
    setDoc(doc.html, doc.file, doc.name);
    setStatus('Opened.');
  }
}

$('#suite-open').addEventListener('click', async () => {
  const doc = await window.nilce.suiteOpen();
  if (doc) openInSuite(doc);
});

$('#suite-new-doc').addEventListener('click', () => {
  if (editor.innerText.trim() && !confirm('Start a new document? Unsaved changes will be lost.')) return;
  showView('docs');
  setDoc('', null, 'Untitled');
});

$('#suite-new-slides').addEventListener('click', () => {
  showView('slides');
  NilceSlidesApp.newSlides();
});

$('#suite-new-sheet').addEventListener('click', () => {
  showView('sheets');
  ensureSheets();
  NilceSheetsApp.newSheet();
});

// Share dialog
const modal = $('#share-modal');
let shareApp = null;

function currentApp() {
  if ($('#view-sheets').classList.contains('active')) return 'sheets';
  if ($('#view-slides').classList.contains('active')) return 'slides';
  if ($('#view-docs').classList.contains('active')) return 'docs';
  if ($('#view-pdf').classList.contains('active')) return 'pdf';
  return null;
}

$('#suite-share').addEventListener('click', async () => {
  shareApp = currentApp();
  if (!shareApp) { alert('Open a document, spreadsheet or presentation first.'); return; }
  const s = await window.nilce.getSettings();
  $('#share-signer').value = s.signerName || '';
  $('#share-signer-email').value = s.signerEmail || '';
  const isSheet = shareApp === 'sheets';
  const pdfOption = document.querySelector('input[name=share-mode][value=pdf]');
  pdfOption.disabled = isSheet;
  document.querySelector('input[name=share-mode][value=file]').parentElement.lastChild.textContent = ' The file itself plus a signature file (.docx, .xlsx or .pptx)';
  document.querySelector('input[name=share-mode][value=file]').checked = isSheet;
  pdfOption.checked = !isSheet;
  const base = baseNameFor(shareApp);
  $('#share-target').textContent = `${isSheet ? 'Spreadsheet' : shareApp === 'slides' ? 'Presentation' : 'Document'}: ${base}`;
  $('#share-subject').value = base;
  $('#share-status').textContent = '';
  modal.hidden = false;
});

function baseNameFor(app) {
  const name = app === 'sheets' ? NilceSheetsApp.sheetBaseName() : app === 'slides' ? NilceSlidesApp.slidesBaseName() : $('#doc-name').textContent;
  return (name || 'Untitled').replace(/\.(docx|xlsx|pptx|html|txt)$/i, '');
}

async function shareArgs() {
  const mode = document.querySelector('input[name=share-mode]:checked').value;
  const args = {
    app: shareApp, mode, baseName: baseNameFor(shareApp),
    signer: $('#share-signer').value, signerEmail: $('#share-signer-email').value,
    to: $('#share-to').value, subject: $('#share-subject').value, body: $('#share-body').value
  };
  if (shareApp === 'docs') args.html = withPage(editor.innerHTML);
  else if (shareApp === 'slides') { args.html = NilceSlidesApp.slidesPdfHtml(); args.bytes = await NilceSlidesApp.slidesPptxBytes(); }
  else args.xlsx = await NilceSheetsApp.sheetXlsxBytes();
  return args;
}

function shareBusy(on, msg) {
  ['#share-save', '#share-email'].forEach((s) => ($(s).disabled = on));
  const st = $('#share-status');
  st.className = 'hint';
  st.textContent = msg || '';
}

$('#share-save').addEventListener('click', async () => {
  shareBusy(true, 'Signing...');
  const res = await window.nilce.shareSave(await shareArgs());
  shareBusy(false);
  const st = $('#share-status');
  if (!res.ok) { st.className = 'hint error'; st.textContent = res.error; return; }
  st.textContent = res.canceled ? '' : `Saved and signed: ${res.file}`;
});

$('#share-email').addEventListener('click', async () => {
  shareBusy(true, 'Signing and creating the email...');
  const res = await window.nilce.shareEmail(await shareArgs());
  shareBusy(false);
  const st = $('#share-status');
  if (!res.ok) { st.className = 'hint error'; st.textContent = res.error; return; }
  st.textContent = 'The email draft opened in your mail program with the signed file attached.';
});

$('#share-cancel').addEventListener('click', () => (modal.hidden = true));

$('#suite-verify').addEventListener('click', async () => {
  const res = await window.nilce.shareVerify();
  if (!res) return;
  alert(!res.ok ? res.error : res.valid ? `Valid signature by ${res.signer}, signed ${res.signedAt}.` : `Not valid: ${res.reason}`);
});

// ---------------- Nilce Docs: Word-style tools ----------------
document.execCommand('styleWithCSS', false, true);

function updateCount() {
  const text = editor.innerText.trim();
  const words = text ? text.split(/\s+/).length : 0;
  $('#doc-count').textContent = `${words} words, ${text.length} characters`;
}
editor.addEventListener('input', updateCount);
new MutationObserver(updateCount).observe(editor, { childList: true });
updateCount();

$('#fmt-font').addEventListener('change', (e) => { restoreSelection(); document.execCommand('fontName', false, e.target.value); });

$('#fmt-size').addEventListener('change', (e) => {
  restoreSelection();
  document.execCommand('fontSize', false, '7');
  const pt = `${e.target.value}pt`;
  editor.querySelectorAll('font[size="7"], span').forEach((el) => {
    if (el.tagName === 'FONT') {
      const span = document.createElement('span');
      span.style.fontSize = pt;
      span.innerHTML = el.innerHTML;
      el.replaceWith(span);
    } else if (el.style.fontSize === '-webkit-xxx-large' || el.style.fontSize === 'xxx-large') {
      el.style.fontSize = pt;
    }
  });
});

$('#fmt-color').addEventListener('input', (e) => { restoreSelection(); document.execCommand('foreColor', false, e.target.value); });
$('#fmt-highlight').addEventListener('input', (e) => { restoreSelection(); document.execCommand('hiliteColor', false, e.target.value); });

$('#fmt-spacing').addEventListener('change', (e) => {
  if (!e.target.value) return;
  restoreSelection();
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  Array.from(editor.children).forEach((block) => {
    if (range.intersectsNode(block)) block.style.lineHeight = e.target.value;
  });
  e.target.value = '';
});

$('#insert-link').addEventListener('click', () => {
  let url = $('#link-url').value.trim();
  if (!url) return;
  if (!/^[a-z]+:/i.test(url)) url = `https://${url}`;
  if (!/^(https?|mailto):/i.test(url)) return;
  restoreSelection();
  const sel = window.getSelection();
  if (sel.isCollapsed) document.execCommand('insertHTML', false, `<a href="${url.replace(/"/g, '')}">${url.replace(/</g, '')}</a>`);
  else document.execCommand('createLink', false, url);
  $('#link-url').value = '';
});

$('#insert-hr').addEventListener('click', () => { restoreSelection(); document.execCommand('insertHorizontalRule'); });
$('#insert-pagebreak').addEventListener('click', () => {
  restoreSelection();
  document.execCommand('insertHTML', false, '<hr class="page-break"><p><br></p>');
});

// Find and replace
const findBar = $('#find-bar');
$('#find-toggle').addEventListener('click', () => { findBar.hidden = !findBar.hidden; if (!findBar.hidden) $('#find-text').focus(); });
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && $('#view-docs').classList.contains('active')) {
    e.preventDefault(); findBar.hidden = false; $('#find-text').focus();
  }
});
$('#find-next').addEventListener('click', () => {
  const t = $('#find-text').value;
  if (!t) return;
  const found = window.find(t, false, false, true);
  $('#find-result').textContent = found ? '' : 'Not found';
});
$('#find-text').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#find-next').click(); });
$('#replace-all').addEventListener('click', () => {
  const t = $('#find-text').value;
  if (!t) return;
  const re = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  const rep = $('#replace-text').value;
  let count = 0;
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach((n) => {
    const next = n.nodeValue.replace(re, () => { count += 1; return rep; });
    if (next !== n.nodeValue) n.nodeValue = next;
  });
  $('#find-result').textContent = count ? `Replaced ${count}` : 'Not found';
});

// WordArt
const waModal = $('#wordart-modal');
let waStyle = NilceDocsTools.WORDART_STYLES[0].id;
function drawWaPreview() {
  NilceDocsTools.drawWordArt($('#wa-canvas'), $('#wa-text').value || ' ', waStyle, 1);
}
NilceDocsTools.WORDART_STYLES.forEach((st) => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = st.name; b.dataset.id = st.id;
  b.addEventListener('click', () => {
    waStyle = st.id;
    $$('#wa-styles button').forEach((x) => x.classList.toggle('active', x === b));
    drawWaPreview();
  });
  $('#wa-styles').appendChild(b);
});
$('#insert-wordart').addEventListener('click', () => {
  $$('#wa-styles button').forEach((x) => x.classList.toggle('active', x.dataset.id === waStyle));
  waModal.hidden = false;
  drawWaPreview();
});
$('#wa-text').addEventListener('input', drawWaPreview);
$('#wa-cancel').addEventListener('click', () => (waModal.hidden = true));
$('#wa-insert').addEventListener('click', () => {
  const text = $('#wa-text').value.trim();
  if (!text) return;
  waModal.hidden = true;
  restoreSelection();
  document.execCommand('insertHTML', false, `<p>${NilceDocsTools.wordArtHtml(text, waStyle)}</p>`);
});

// ---------------- AI images (shared by Docs and Slides) ----------------
window.nilceGenerateImage = async (prompt, w, h) => {
  const res = await window.nilce.aiImage(prompt, w, h);
  if (!res.ok) throw new Error(res.error);
  return res.src;
};

const aiImgModal = $('#aiimage-modal');
let aiImgSrc = null;
let aiImgCredit = '';
$('#insert-aiimage').addEventListener('click', () => { aiImgModal.hidden = false; });
$('#aiimg-close').addEventListener('click', () => (aiImgModal.hidden = true));
$('#aiimg-generate').addEventListener('click', async () => {
  const prompt = $('#aiimg-prompt').value.trim();
  if (!prompt) return;
  const [w, h] = $('#aiimg-shape').value.split('x').map(Number);
  const st = $('#aiimg-status');
  st.hidden = false; st.className = 'hint'; st.textContent = 'Creating the picture, this can take up to a minute...';
  $('#aiimg-generate').disabled = true; $('#aiimg-insert').disabled = true;
  try {
    aiImgSrc = await window.nilceGenerateImage(prompt, w, h);
    $('#aiimg-preview').src = aiImgSrc; $('#aiimg-preview').style.display = 'block';
    st.hidden = true; $('#aiimg-insert').disabled = false;
  } catch (err) { st.className = 'hint error'; st.textContent = err.message; }
  $('#aiimg-generate').disabled = false;
});
$('#aiimg-photos').addEventListener('click', async () => {
  const q = $('#aiimg-prompt').value.trim();
  if (!q) return;
  const st = $('#aiimg-status'); const grid = $('#aiimg-results');
  st.hidden = false; st.className = 'hint'; st.textContent = 'Searching free photos...';
  grid.textContent = '';
  const shape = $('#aiimg-shape').value;
  const res = await window.nilce.photoSearch({ query: q, count: 8, shape: shape === '1024x576' ? 'wide' : shape === '576x1024' ? 'tall' : 'square' });
  if (!res.ok || !res.photos.length) { st.className = 'hint error'; st.textContent = 'No photos found. Try other words, in English if possible, or check your internet connection.'; return; }
  st.hidden = true;
  res.photos.forEach((p) => {
    const b = document.createElement('button'); b.className = 'photo'; b.title = `${p.title} (${p.license}) ${p.source}`;
    const im = document.createElement('img'); im.src = p.thumb; im.alt = p.title; b.appendChild(im);
    b.addEventListener('click', async () => {
      st.hidden = false; st.textContent = 'Downloading the photo...';
      const f = await window.nilce.photoFetch(p.thumb || p.url);
      if (!f.ok) { st.className = 'hint error'; st.textContent = f.error; return; }
      aiImgSrc = f.src; aiImgCredit = `Photo: ${p.title}${p.creator ? ` by ${p.creator}` : ''} (${p.license}) ${p.landing}`;
      $('#aiimg-preview').src = aiImgSrc; $('#aiimg-preview').style.display = 'block'; st.hidden = true; $('#aiimg-insert').disabled = false;
    });
    grid.appendChild(b);
  });
});
$('#aiimg-insert').addEventListener('click', () => {
  if (!aiImgSrc) return;
  aiImgModal.hidden = true;
  restoreSelection();
  const cap = aiImgCredit ? `<br><small>${escapeHtml(aiImgCredit)}</small>` : '';
  document.execCommand('insertHTML', false, `<p><img src="${aiImgSrc}" alt="${$('#aiimg-prompt').value.replace(/"/g, '')}" width="480">${cap}</p>`);
  aiImgCredit = '';
});
