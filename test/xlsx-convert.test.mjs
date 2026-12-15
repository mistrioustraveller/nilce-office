import test from 'node:test';
import assert from 'node:assert/strict';
import { xlsxToUniver, univerToXlsx, univerToCsv, univerToHtmlTable } from '../src/sheets/xlsx-convert.js';

const snapshot = {
  id: 'wb', name: 'x', styles: { s1: { bl: 1, bg: { rgb: '#FFCC00' }, cl: { rgb: '#112233' } } },
  sheetOrder: ['a'],
  sheets: { a: { id: 'a', name: 'Data', cellData: {
    0: { 0: { v: 'Item', s: 's1' }, 1: { v: 'Qty' } },
    1: { 0: { v: 'Pens' }, 1: { v: 5 } },
    2: { 0: { v: 'Total' }, 1: { f: '=SUM(B2:B2)', v: 5 } }
  }, columnData: { 0: { w: 150 } }, mergeData: [{ startRow: 4, endRow: 4, startColumn: 0, endColumn: 2 }] } }
};

test('xlsx round trip keeps values, formulas, styles, widths and merges', async () => {
  const buf = await univerToXlsx(snapshot);
  const back = await xlsxToUniver(buf, 'x.xlsx');
  const cells = back.sheets[back.sheetOrder[0]].cellData;
  assert.equal(back.sheets[back.sheetOrder[0]].name, 'Data');
  assert.equal(cells[1][1].v, 5);
  assert.equal(cells[2][1].f, '=SUM(B2:B2)');
  assert.equal(cells[0][0].s.bl, 1);
  assert.equal(cells[0][0].s.bg.rgb, '#FFCC00');
  assert.equal(cells[0][0].s.cl.rgb, '#112233');
  assert.ok(back.sheets[back.sheetOrder[0]].columnData[0].w > 100);
  assert.equal(back.sheets[back.sheetOrder[0]].mergeData.length, 1);
});

test('CSV and HTML table exports contain the values', () => {
  const csv = univerToCsv(snapshot, 'a');
  assert.match(csv, /Item,Qty/);
  assert.match(csv, /Pens,5/);
  assert.match(csv, /Total,5/);
  assert.match(univerToHtmlTable(snapshot, 'a').html, /<td>Pens<\/td><td>5<\/td>/);
});
