// Nilce Sheets: spreadsheet app built on the open-source Univer engine (Apache-2.0).
import { createUniver, LocaleType, mergeLocales } from '@univerjs/presets';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import sheetsCoreEnUS from '@univerjs/preset-sheets-core/locales/en-US';
import '@univerjs/preset-sheets-core/lib/index.css';
import { xlsxToUniver, univerToXlsx } from './xlsx-convert.js';

let univerAPI = null;
let currentFile = null;

function emptyWorkbook(name = 'Untitled') {
  return { id: 'wb-' + Date.now(), name, appVersion: '1.0.0', locale: 'enUS', styles: {}, sheetOrder: ['sheet-1'],
    sheets: { 'sheet-1': { id: 'sheet-1', name: 'Sheet1', rowCount: 200, columnCount: 26, cellData: {} } } };
}

export function initSheets() {
  if (univerAPI) return;
  const created = createUniver({
    locale: LocaleType.EN_US,
    locales: { [LocaleType.EN_US]: mergeLocales(sheetsCoreEnUS) },
    presets: [UniverSheetsCorePreset({ container: 'sheets-root', header: true, footer: true })]
  });
  univerAPI = created.univerAPI;
  univerAPI.createWorkbook(emptyWorkbook());
  window.__nilceSheets = { api: univerAPI };
}

function setName(name) { document.getElementById('sheet-name').textContent = name || 'Untitled'; }
function setStatus(msg, isError) {
  const el = document.getElementById('sheet-status');
  el.textContent = msg;
  el.className = isError ? 'hint error' : 'hint';
}

function replaceWorkbook(data) {
  const old = univerAPI.getActiveWorkbook();
  if (old) univerAPI.disposeUnit(old.getId());
  univerAPI.createWorkbook(data);
}

function activeRange() {
  const sheet = univerAPI.getActiveWorkbook().getActiveSheet();
  return sheet.getActiveRange() || sheet.getRange('A1');
}

export function wireSheetsUi() {
  document.getElementById('sheet-new').addEventListener('click', () => {
    if (!confirm('Start a new spreadsheet? Unsaved changes will be lost.')) return;
    replaceWorkbook(emptyWorkbook());
    currentFile = null; setName('Untitled'); setStatus('');
  });

  document.getElementById('sheet-open').addEventListener('click', async () => {
    const f = await window.nilce.openBinary({ name: 'Excel workbook', extensions: ['xlsx'] });
    if (!f) return;
    try {
      const data = await xlsxToUniver(f.data, f.name);
      if (!data) throw new Error('The file has no sheets.');
      replaceWorkbook(data);
      currentFile = f.file; setName(f.name); setStatus('Opened.');
    } catch (e) { setStatus(`Could not open the file: ${e.message}`, true); }
  });

  document.getElementById('sheet-save').addEventListener('click', async () => {
    try {
      const snapshot = univerAPI.getActiveWorkbook().save();
      const buf = await univerToXlsx(snapshot);
      const res = await window.nilce.saveBinary({ data: new Uint8Array(buf), file: currentFile, ext: 'xlsx', label: 'Excel workbook' });
      if (res) { currentFile = res.file; setName(res.name); setStatus('Saved.'); }
    } catch (e) { setStatus(`Could not save: ${e.message}`, true); }
  });

  const aiButtons = Array.from(document.querySelectorAll('[data-sheet-ai]'));
  const aiStatus = document.getElementById('sheet-ai-status');
  const say = (m, err) => { aiStatus.textContent = m; aiStatus.className = err ? 'hint error' : 'hint'; };

  async function ai(action, text) {
    aiButtons.forEach((b) => (b.disabled = true));
    say('Working...');
    const r = await window.nilce.ai(action, text, {});
    aiButtons.forEach((b) => (b.disabled = false));
    if (!r.ok) { say(`${r.error} Check AI settings.`, true); return null; }
    return r.text;
  }

  document.querySelector('[data-sheet-ai=formula]').addEventListener('click', async () => {
    const q = document.getElementById('sheet-ai-prompt').value.trim();
    if (!q) return say('Describe what you want to calculate.', true);
    const range = activeRange();
    const cell = range.getA1Notation();
    const out = await ai('formula', `Selected cell: ${cell}\nRequest: ${q}`);
    if (!out) return;
    const formula = out.split('\n')[0].trim().replace(/^`+|`+$/g, '');
    if (!formula.startsWith('=')) return say(`The AI did not return a formula: ${out}`, true);
    range.setFormula(formula);
    say(`Inserted in ${cell}: ${formula}`);
  });

  document.querySelector('[data-sheet-ai=explain]').addEventListener('click', async () => {
    const range = activeRange();
    const formula = range.getFormula();
    if (!formula) return say('Select a cell that contains a formula.', true);
    const out = await ai('explain', formula);
    if (out) say(out);
  });
}
