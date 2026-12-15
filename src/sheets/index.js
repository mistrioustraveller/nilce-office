// Nilce Sheets: spreadsheet app built on the open-source Univer engine (Apache-2.0).
import { createUniver, LocaleType, mergeLocales } from '@univerjs/presets';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import sheetsCoreEnUS from '@univerjs/preset-sheets-core/locales/en-US';
import '@univerjs/preset-sheets-core/lib/index.css';
import { xlsxToUniver, univerToXlsx, univerToCsv, univerToHtmlTable } from './xlsx-convert.js';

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

export function newSheet() {
  replaceWorkbook(emptyWorkbook());
  currentFile = null; setName('Untitled'); setStatus('');
}

export async function openSheetBytes(data, name, file) {
  try {
    const wb = await xlsxToUniver(data, name);
    if (!wb) throw new Error('The file has no sheets.');
    replaceWorkbook(wb);
    currentFile = file; setName(name); setStatus('Opened.');
  } catch (e) { setStatus(`Could not open the file: ${e.message}`, true); }
}

export async function sheetXlsxBytes() {
  return new Uint8Array(await univerToXlsx(univerAPI.getActiveWorkbook().save()));
}

export function sheetBaseName() {
  return (document.getElementById('sheet-name').textContent || 'Untitled').replace(/\.xlsx$/i, '');
}

export function wireSheetsUi() {
  document.getElementById('sheet-saveas').addEventListener('change', async (ev) => {
    const fmt = ev.target.value;
    ev.target.value = '';
    if (!fmt) return;
    try {
      const wb = univerAPI.getActiveWorkbook();
      const snapshot = wb.save();
      const sheetId = wb.getActiveSheet().getSheetId();
      const base = sheetBaseName();
      const enc = (t) => new TextEncoder().encode(t);
      let data; let label;
      if (fmt === 'xlsx') { data = new Uint8Array(await univerToXlsx(snapshot)); label = 'Excel workbook'; }
      else if (fmt === 'csv') { data = enc(univerToCsv(snapshot, sheetId)); label = 'CSV (comma separated)'; }
      else if (fmt === 'html') {
        const t = univerToHtmlTable(snapshot, sheetId);
        data = enc(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${base}</title><style>body{font-family:Calibri,Arial,sans-serif}table{border-collapse:collapse}td,th{border:1px solid #999;padding:4px 8px}th{background:#f0f0f7}</style></head><body>${t.html}</body></html>`);
        label = 'Web page';
      } else {
        data = await window.nilce.exportPdf(univerToHtmlTable(snapshot, sheetId).html);
        label = 'PDF';
      }
      const res = await window.nilce.saveBinary({ data, file: `${base}.${fmt}`, ext: fmt, label, forceDialog: true });
      setStatus(res ? `Saved as ${res.name}` : '');
    } catch (e) { setStatus(`Could not save: ${e.message}`, true); }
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
