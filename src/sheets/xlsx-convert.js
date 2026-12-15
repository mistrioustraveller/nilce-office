// Converts between ExcelJS workbooks (.xlsx files) and Univer workbook data.
import ExcelJS from 'exceljs';

const rgbFromArgb = (argb) => (argb && argb.length >= 6 ? `#${argb.slice(-6)}` : undefined);
const argbFromRgb = (rgb) => (rgb ? `FF${rgb.replace('#', '').toUpperCase()}` : undefined);

function cellValue(cell) {
  const v = cell.value;
  if (v === null || v === undefined) return {};
  if (typeof v === 'object' && !(v instanceof Date)) {
    if ('formula' in v || 'sharedFormula' in v) {
      const result = v.result && typeof v.result === 'object' && 'error' in v.result ? v.result.error : v.result;
      return { f: `=${v.formula || ''}`, v: result ?? '' };
    }
    if (v.richText) return { v: v.richText.map((r) => r.text).join('') };
    if (v.text) return { v: v.text };            // hyperlink
    if ('error' in v) return { v: v.error };
  }
  if (v instanceof Date) return { v: v.toISOString().slice(0, 10) };
  if (typeof v === 'boolean') return { v: v ? 1 : 0, t: 3 };
  return { v };
}

function cellStyle(cell) {
  const s = {};
  const f = cell.font || {};
  if (f.bold) s.bl = 1;
  if (f.italic) s.it = 1;
  if (f.underline) s.ul = { s: 1 };
  if (f.size) s.fs = f.size;
  if (f.name) s.ff = f.name;
  if (f.color && f.color.argb) s.cl = { rgb: rgbFromArgb(f.color.argb) };
  const fill = cell.fill;
  if (fill && fill.type === 'pattern' && fill.fgColor && fill.fgColor.argb) s.bg = { rgb: rgbFromArgb(fill.fgColor.argb) };
  const a = cell.alignment || {};
  if (a.horizontal) s.ht = { left: 1, center: 2, right: 3 }[a.horizontal];
  if (a.wrapText) s.tb = 3;
  if (cell.numFmt && cell.numFmt !== 'General') s.n = { pattern: cell.numFmt };
  return Object.keys(s).length ? s : undefined;
}

export async function xlsxToUniver(arrayBuffer, name) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(arrayBuffer);
  const sheets = {};
  const sheetOrder = [];
  wb.eachSheet((ws, idx) => {
    const id = `sheet-${idx}`;
    const cellData = {};
    let maxRow = 0;
    let maxCol = 0;
    ws.eachRow({ includeEmpty: false }, (row, r) => {
      row.eachCell({ includeEmpty: false }, (cell, c) => {
        const data = cellValue(cell);
        const s = cellStyle(cell);
        if (s) data.s = s;
        if (data.v === undefined && !data.f && !data.s) return;
        (cellData[r - 1] ||= {})[c - 1] = data;
        maxRow = Math.max(maxRow, r);
        maxCol = Math.max(maxCol, c);
      });
    });
    const columnData = {};
    ws.columns.forEach((col, i) => { if (col && col.width) columnData[i] = { w: Math.round(col.width * 7.5) }; });
    const mergeData = Object.values((ws.model && ws.model.merges) || []).map((m) => {
      const [a, b] = m.split(':');
      const p = (ref) => {
        const mm = /^([A-Z]+)(\d+)$/.exec(ref);
        const col = mm[1].split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        return [parseInt(mm[2], 10) - 1, col];
      };
      const [r1, c1] = p(a);
      const [r2, c2] = p(b);
      return { startRow: r1, endRow: r2, startColumn: c1, endColumn: c2 };
    });
    sheets[id] = {
      id, name: ws.name, cellData, columnData, mergeData,
      rowCount: Math.max(100, maxRow + 20), columnCount: Math.max(26, maxCol + 5)
    };
    sheetOrder.push(id);
  });
  if (!sheetOrder.length) return null;
  return { id: 'wb-' + Date.now(), name, appVersion: '1.0.0', locale: 'enUS', styles: {}, sheetOrder, sheets };
}

const colLetter = (n) => { let s = ''; for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

export async function univerToXlsx(snapshot) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Nilce Office';
  const styles = snapshot.styles || {};
  for (const id of snapshot.sheetOrder) {
    const sheet = snapshot.sheets[id];
    const ws = wb.addWorksheet(sheet.name || id);
    for (const [r, cols] of Object.entries(sheet.cellData || {})) {
      for (const [c, cell] of Object.entries(cols)) {
        const x = ws.getCell(Number(r) + 1, Number(c) + 1);
        if (cell.f) x.value = { formula: cell.f.replace(/^=/, ''), result: cell.v };
        else if (cell.v !== undefined && cell.v !== null && cell.v !== '') x.value = cell.t === 3 ? !!cell.v : cell.v;
        const s = typeof cell.s === 'string' ? styles[cell.s] : cell.s;
        if (!s) continue;
        const font = {};
        if (s.bl) font.bold = true;
        if (s.it) font.italic = true;
        if (s.ul && s.ul.s) font.underline = true;
        if (s.fs) font.size = s.fs;
        if (s.ff) font.name = s.ff;
        if (s.cl && s.cl.rgb) font.color = { argb: argbFromRgb(s.cl.rgb) };
        if (Object.keys(font).length) x.font = font;
        if (s.bg && s.bg.rgb) x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argbFromRgb(s.bg.rgb) } };
        const align = {};
        if (s.ht) align.horizontal = { 1: 'left', 2: 'center', 3: 'right' }[s.ht];
        if (s.tb === 3) align.wrapText = true;
        if (Object.keys(align).length) x.alignment = align;
        if (s.n && s.n.pattern) x.numFmt = s.n.pattern;
      }
    }
    for (const [i, col] of Object.entries(sheet.columnData || {})) {
      if (col && col.w) ws.getColumn(Number(i) + 1).width = col.w / 7.5;
    }
    for (const m of sheet.mergeData || []) {
      ws.mergeCells(`${colLetter(m.startColumn)}${m.startRow + 1}:${colLetter(m.endColumn)}${m.endRow + 1}`);
    }
  }
  return wb.xlsx.writeBuffer();
}

// ---- Other formats for Save As ----
function grid(snapshot, sheetId) {
  const sheet = snapshot.sheets[sheetId || snapshot.sheetOrder[0]];
  const data = sheet.cellData || {};
  let maxR = -1;
  let maxC = -1;
  for (const [r, cols] of Object.entries(data)) {
    for (const [c, cell] of Object.entries(cols)) {
      if (cell.v === undefined || cell.v === null || cell.v === '') continue;
      maxR = Math.max(maxR, Number(r)); maxC = Math.max(maxC, Number(c));
    }
  }
  const rows = [];
  for (let r = 0; r <= maxR; r += 1) {
    const row = [];
    for (let c = 0; c <= maxC; c += 1) {
      const cell = data[r] && data[r][c];
      row.push(cell && cell.v !== undefined && cell.v !== null ? cell.v : '');
    }
    rows.push(row);
  }
  return { name: sheet.name, rows };
}

export function univerToCsv(snapshot, sheetId, delimiter = ',') {
  const { rows } = grid(snapshot, sheetId);
  const q = (v) => { const s = String(v); return s.includes(delimiter) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\uFEFF' + rows.map((r) => r.map(q).join(delimiter)).join('\r\n') + '\r\n';
}

export function univerToHtmlTable(snapshot, sheetId) {
  const { name, rows } = grid(snapshot, sheetId);
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = rows.map((r, i) => `<tr>${r.map((v) => (i === 0 ? `<th>${esc(v)}</th>` : `<td>${esc(v)}</td>`)).join('')}</tr>`).join('');
  return { name, html: `<h2>${esc(name)}</h2><table><tbody>${body}</tbody></table>` };
}
