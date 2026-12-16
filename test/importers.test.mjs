import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const imp = require('../importers.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nilce-imp-'));
const f = (n) => path.join(dir, n);
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

test('txt, md, html', async () => {
  fs.writeFileSync(f('a.txt'), 'Hola mundo\nSegunda línea');
  assert.equal(text(await imp.loadDocHtml(f('a.txt'))), 'Hola mundo Segunda línea');
  fs.writeFileSync(f('a.md'), '# Título\n\nTexto **negrita**\n');
  const md = await imp.loadDocHtml(f('a.md'));
  assert.match(md, /<h1>Título<\/h1>/); assert.match(md, /<strong>negrita<\/strong>/);
  fs.writeFileSync(f('a.html'), '<html><body><h1>Hola</h1><script>alert(1)</script></body></html>');
  assert.equal(text(await imp.loadDocHtml(f('a.html'))), 'Hola');
});
test('rtf with accents and unicode', async () => {
  fs.writeFileSync(f('a.rtf'), "{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}\\pard Hola \\b mundo\\b0\\par Segunda l\\'ednea con \\u241?\\par}", 'latin1');
  assert.equal(text(await imp.loadDocHtml(f('a.rtf'))), 'Hola mundo Segunda línea con ñ');
});
test('odt', async () => {
  const z = new JSZip();
  z.file('content.xml', '<office:document-content xmlns:office="o" xmlns:text="t"><office:body><office:text><text:h text:outline-level="1">Título</text:h><text:p>Uno &amp; <text:span>dos</text:span></text:p></office:text></office:body></office:document-content>');
  fs.writeFileSync(f('a.odt'), await z.generateAsync({ type: 'nodebuffer' }));
  assert.equal(text(await imp.loadDocHtml(f('a.odt'))), 'Título Uno & dos');
});
test('pdf text layer and csv', async () => {
  const pdf = await PDFDocument.create(); const font = await pdf.embedFont(StandardFonts.Helvetica);
  const p = pdf.addPage(); p.drawText('Primera linea', { x: 50, y: 700, font, size: 14 }); p.drawText('Otro parrafo', { x: 50, y: 620, font, size: 14 });
  fs.writeFileSync(f('a.pdf'), await pdf.save());
  const html = await imp.loadDocHtml(f('a.pdf'));
  assert.match(text(html), /Primera linea/); assert.match(text(html), /Otro parrafo/);
  fs.writeFileSync(f('a.csv'), 'nombre;edad\nAna;30\n');
  const ExcelJS = require('exceljs'); const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await imp.textToXlsxBytes(f('a.csv'))));
  const ws = wb.worksheets[0];
  assert.equal(ws.getCell('A1').value, 'nombre'); assert.equal(ws.getCell('B2').value, 30);
});
