import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { loadIdentity, signPdf, signFileDetached, verifyFileSignature, buildEml } = require('../sign.js');
const { PDFDocument } = require('pdf-lib');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nilce-sign-'));

test('signs a PDF with a real digital signature', async () => {
  const id = loadIdentity(dir, 'Ana Pérez', 'ana@example.com');
  const doc = await PDFDocument.create();
  doc.addPage();
  const signed = await signPdf(Buffer.from(await doc.save()), id, { name: 'Ana Pérez' });
  const text = signed.toString('latin1');
  assert.match(text, /\/ByteRange/);
  assert.match(text, /\/SubFilter\s*\/adbe\.pkcs7\.detached/);
  await PDFDocument.load(signed); // still a valid PDF
});

test('detached signature verifies and detects tampering', () => {
  const id = loadIdentity(dir, 'Ana Pérez', 'ana@example.com');
  const bytes = Buffer.from('contract contents');
  const sig = signFileDetached(bytes, id, { name: 'Ana Pérez', fileName: 'c.docx' });
  assert.equal(verifyFileSignature(bytes, sig).valid, true);
  assert.equal(verifyFileSignature(Buffer.from('changed'), sig).valid, false);
});

test('email draft includes the attachment', () => {
  const eml = buildEml({ to: 'a@b.com', subject: 'Hola', body: 'Texto', attachments: [{ name: 'x.pdf', data: Buffer.from('PDF') }] });
  assert.match(eml, /X-Unsent: 1/);
  assert.match(eml, /Content-Disposition: attachment/);
});
