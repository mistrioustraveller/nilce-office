// Nilce Office: home screen and settings.
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

// Navigation between views.
$$('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b === btn));
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${btn.dataset.view}`));
  });
});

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
