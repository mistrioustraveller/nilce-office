// Opening documents of many formats as editable HTML (Docs) or workbooks (Sheets).
const fs = require('fs');
const path = require('path');
const mammoth = require('mammoth');
const JSZip = require('jszip');

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const paragraphs = (text) => text.split(/\r?\n/).map((l) => `<p>${esc(l) || '<br>'}</p>`).join('');

// ---- RTF ----
function rtfToHtml(raw) {
  const skip = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'footer', 'footnote', 'generator', 'themedata', 'datastore', 'latentstyles', 'listtable', 'listoverridetable', 'rsidtbl']);
  const out = [];
  let cur = '';
  const stack = [];
  let skipDepth = -1; let uc = 1; let bold = false; let italic = false;
  const flush = () => { out.push(cur); cur = ''; };
  const put = (t) => { if (skipDepth >= 0) return; cur += esc(t); };
  let i = 0;
  while (i < raw.length) {
    const c = raw[i];
    if (c === '{') { stack.push({ bold, italic, uc }); i++; if (raw[i] === '\\' && raw[i + 1] === '*') { skipDepth = skipDepth < 0 ? stack.length : skipDepth; } }
    else if (c === '}') { const st = stack.pop(); if (st) ({ bold, italic, uc } = st); if (skipDepth > stack.length) skipDepth = -1; i++; }
    else if (c === '\\') {
      i++;
      const n = raw[i];
      if (n === '\\' || n === '{' || n === '}') { put(n); i++; }
      else if (n === "'") { put(String.fromCharCode(parseInt(raw.substr(i + 1, 2), 16))); i += 3; }
      else if (n === '~') { put(' '); i++; }
      else if (n === '\n' || n === '\r') { i++; }
      else {
        const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(raw.slice(i));
        if (!m) { i++; continue; }
        i += m[0].length;
        const w = m[1]; const arg = m[2] !== undefined ? parseInt(m[2], 10) : null;
        if (skip.has(w) && skipDepth < 0) skipDepth = stack.length;
        else if (w === 'par' || w === 'line') { if (skipDepth < 0) flush(); }
        else if (w === 'tab') put('\t');
        else if (w === 'u') { put(String.fromCharCode(arg < 0 ? arg + 65536 : arg)); i += uc; }
        else if (w === 'uc') uc = arg;
        else if (w === 'emdash') put('—'); else if (w === 'endash') put('–'); else if (w === 'bullet') put('•');
        else if (w === 'lquote') put('‘'); else if (w === 'rquote') put('’'); else if (w === 'ldblquote') put('“'); else if (w === 'rdblquote') put('”');
      }
    } else if (c === '\r' || c === '\n') { i++; }
    else { put(c); i++; }
  }
  flush();
  return out.map((l) => `<p>${l || '<br>'}</p>`).join('');
}

// ---- ODT ----
async function odtToHtml(file) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const xml = await zip.file('content.xml').async('string');
  const body = xml.slice(xml.indexOf('<office:text'), xml.indexOf('</office:text>'));
  const dec = (t) => t.replace(/<text:s[^>]*\/>/g, ' ').replace(/<text:tab\/>/g, '\t').replace(/<text:line-break\/>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const parts = [];
  const re = /<text:(h|p)\b([^>]*)>([\s\S]*?)<\/text:\1>|<table:table\b[\s\S]*?<\/table:table>/g;
  let m;
  while ((m = re.exec(body))) {
    if (m[1] === 'h') { const lv = Math.min(3, Number(/outline-level="(\d+)"/.exec(m[2])?.[1] || 1)); parts.push(`<h${lv}>${esc(dec(m[3]))}</h${lv}>`); }
    else if (m[1] === 'p') parts.push(`<p>${esc(dec(m[3])).replace(/\n/g, '<br>') || '<br>'}</p>`);
    else {
      const rows = (m[0].match(/<table:table-row[\s\S]*?<\/table:table-row>/g) || []).map((r) => `<tr>${(r.match(/<table:table-cell[\s\S]*?<\/table:table-cell>/g) || []).map((c) => `<td>${esc(dec(c)) || '<br>'}</td>`).join('')}</tr>`);
      parts.push(`<table><tbody>${rows.join('')}</tbody></table>`);
    }
  }
  return parts.join('') || '<p><br></p>';
}

// ---- PDF (text layer) ----
async function pdfToHtml(file) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: true, verbosity: 0 }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    const lines = [];
    let lastY = null; let line = '';
    for (const it of content.items) {
      if (!('str' in it)) continue;
      const y = Math.round(it.transform[5]);
      if (lastY !== null && Math.abs(y - lastY) > 3) { lines.push({ text: line.trim(), gap: Math.abs(y - lastY) }); line = ''; }
      line += it.str + (it.hasEOL ? ' ' : '');
      lastY = y;
    }
    if (line.trim()) lines.push({ text: line.trim(), gap: 0 });
    // Join wrapped lines into paragraphs: a larger vertical gap starts a new paragraph.
    const typical = lines.map((l) => l.gap).filter(Boolean).sort((a, b) => a - b)[Math.floor(lines.length / 2)] || 12;
    let para = '';
    const html = [];
    lines.forEach((l) => { para += (para ? ' ' : '') + l.text; if (l.gap > typical * 1.4 || /[.!?:]$/.test(l.text) && l.text.length < 60) { html.push(`<p>${esc(para)}</p>`); para = ''; } });
    if (para) html.push(`<p>${esc(para)}</p>`);
    pages.push(html.join(''));
  }
  if (doc.destroy) await doc.destroy();
  const text = pages.join('');
  if (!text.replace(/<[^>]+>/g, '').trim()) {
    return '<p><em>This PDF has no text layer (it is probably a scanned image), so there is no text to edit.</em></p>';
  }
  return pages.map((h, i) => (i ? '<hr class="page-break">' : '') + h).join('');
}

// ---- entry point for Docs ----
async function loadDocHtml(file) {
  const ext = path.extname(file).toLowerCase();
  switch (ext) {
    case '.docx': case '.docm': case '.dotx': return (await mammoth.convertToHtml({ path: file })).value || '<p><br></p>';
    case '.doc': {
      const WordExtractor = require('word-extractor');
      const d = await new WordExtractor().extract(file);
      return paragraphs(d.getBody());
    }
    case '.odt': return odtToHtml(file);
    case '.rtf': return rtfToHtml(fs.readFileSync(file, 'latin1'));
    case '.md': case '.markdown': { const { marked } = require('marked'); return marked.parse(fs.readFileSync(file, 'utf8')); }
    case '.html': case '.htm': {
      const raw = fs.readFileSync(file, 'utf8');
      const b = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(raw);
      return (b ? b[1] : raw).replace(/<script[\s\S]*?<\/script>/gi, '');
    }
    case '.pdf': return pdfToHtml(file);
    default: return paragraphs(fs.readFileSync(file, 'utf8'));
  }
}

// ---- Spreadsheets: CSV/TSV become a workbook ----
async function textToXlsxBytes(file) {
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  const ext = path.extname(file).toLowerCase();
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const delim = ext === '.tsv' ? '\t' : (raw.split('\n', 1)[0].split(';').length > raw.split('\n', 1)[0].split(',').length ? ';' : ',');
  const rows = [];
  let row = []; let cell = ''; let q = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (q) { if (c === '"') { if (raw[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && raw[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const ws = wb.addWorksheet('Sheet1');
  rows.forEach((r) => ws.addRow(r.map((v) => (v !== '' && !isNaN(Number(v)) ? Number(v) : v))));
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

module.exports = { loadDocHtml, textToXlsxBytes, rtfToHtml };
