// Nilce Office: home screen and settings.
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

// Navigation between views.
function showView(name) {
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  if (name === 'sheets') openSheets();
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
  for (const key of ['ollamaUrl', 'ollamaModel', 'apiBaseUrl', 'apiKey', 'apiModel']) {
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
$('#fmt-block').addEventListener('change', (e) => {
  restoreSelection();
  document.execCommand('formatBlock', false, e.target.value);
});

$('#doc-new').addEventListener('click', () => {
  if (editor.innerText.trim() && !confirm('Start a new document? Unsaved changes will be lost.')) return;
  setDoc('', null, 'Untitled');
});

$('#doc-open').addEventListener('click', async () => {
  const doc = await window.nilce.openDoc();
  if (doc) { setDoc(doc.html, doc.file, doc.name); setStatus('Opened.'); }
});

$('#doc-save').addEventListener('click', async () => {
  const res = await window.nilce.saveDoc({ html: editor.innerHTML, file: currentFile });
  if (res) { currentFile = res.file; $('#doc-name').textContent = res.name; setStatus('Saved.'); }
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && $('#view-docs').classList.contains('active')) {
    e.preventDefault();
    $('#doc-save').click();
  }
});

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
    const result = await window.nilce.ai(btn.dataset.ai, text, {
      style: $('#ai-style').value,
      language: $('#ai-lang').value
    });
    $$('.ai-btn').forEach((b) => (b.disabled = false));

    if (!result.ok) {
      status.className = 'hint error';
      status.textContent = `${result.error} Check AI settings.`;
      return;
    }
    // Replace through the editor's own command so Undo works.
    editor.focus();
    sel.removeAllRanges();
    sel.addRange(target);
    const html = result.text.split(/\n+/).map((l) => `<p>${escapeHtml(l)}</p>`).join('');
    document.execCommand('insertHTML', false, hasSelection && !result.text.includes('\n') ? escapeHtml(result.text) : html);
    status.textContent = 'Done. Use Undo to revert.';
  });
});
