// Electronic signatures and email drafts. Everything is free and works offline:
// a personal self-signed certificate is created on this PC and used to sign files.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const forge = require('node-forge');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

function makeIdentity(name, email) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = crypto.randomBytes(8).toString('hex');
  cert.validity.notBefore = new Date(Date.now() - 24 * 3600 * 1000);
  cert.validity.notAfter = new Date(Date.now() + 10 * 365 * 24 * 3600 * 1000);
  const attrs = [{ name: 'commonName', value: name }, { name: 'organizationName', value: 'Nilce Office' }];
  if (email) attrs.push({ name: 'emailAddress', value: email });
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, nonRepudiation: true }
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { privateKeyPem: forge.pki.privateKeyToPem(keys.privateKey), certPem: forge.pki.certificateToPem(cert) };
}

// Loads or creates the personal identity stored in `dir`.
function loadIdentity(dir, name, email) {
  const file = path.join(dir, 'signing-identity.json');
  try {
    const id = JSON.parse(fs.readFileSync(file, 'utf8'));
    const cn = forge.pki.certificateFromPem(id.certPem).subject.getField('CN').value;
    if (cn === name) return id;
  } catch { /* create a new one */ }
  const id = makeIdentity(name, email);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(id), { mode: 0o600 });
  return id;
}

function toP12(identity, passphrase) {
  const key = forge.pki.privateKeyFromPem(identity.privateKeyPem);
  const cert = forge.pki.certificateFromPem(identity.certPem);
  const asn1 = forge.pkcs12.toPkcs12Asn1(key, [cert], passphrase, { algorithm: '3des' });
  return Buffer.from(forge.asn1.toDer(asn1).getBytes(), 'binary');
}

// Signs a PDF with a visible stamp on the last page and a real PKCS#7 digital signature.
async function signPdf(pdfBytes, identity, { name, reason = 'Approved', location = '' }) {
  const { SignPdf } = await import('@signpdf/signpdf');
  const { P12Signer } = await import('@signpdf/signer-p12');
  const { pdflibAddPlaceholder } = await import('@signpdf/placeholder-pdf-lib');

  const pdf = await PDFDocument.load(pdfBytes);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.getPages()[pdf.getPageCount() - 1];
  const { width } = page.getSize();
  const stamp = { x: width - 270, y: 40, w: 230, h: 56 };
  page.drawRectangle({ x: stamp.x, y: stamp.y, width: stamp.w, height: stamp.h, borderColor: rgb(0.36, 0.29, 1), borderWidth: 1, color: rgb(0.97, 0.97, 1) });
  page.drawText('Digitally signed by', { x: stamp.x + 8, y: stamp.y + 41, size: 7, font, color: rgb(0.4, 0.4, 0.5) });
  page.drawText(name.slice(0, 34), { x: stamp.x + 8, y: stamp.y + 27, size: 13, font: bold, color: rgb(0.1, 0.1, 0.2) });
  page.drawText(new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC', { x: stamp.x + 8, y: stamp.y + 13, size: 8, font, color: rgb(0.3, 0.3, 0.4) });
  pdflibAddPlaceholder({ pdfDoc: pdf, reason, contactInfo: '', name, location, signatureLength: 16000 });
  const withPlaceholder = Buffer.from(await pdf.save({ useObjectStreams: false }));
  const signer = new P12Signer(toP12(identity, ''));
  return new SignPdf().sign(withPlaceholder, signer);
}

// Places a drawn/typed/image signature (PNG) and an optional date on a PDF.
async function stampSignature(pdfBytes, png, { pages = 'last', position = 'bottom-right', date = true, name = '', width = 180 } = {}) {
  const pdf = await PDFDocument.load(pdfBytes);
  const img = await pdf.embedPng(png);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const all = pdf.getPages();
  let targets;
  if (pages === 'all') targets = all;
  else if (pages === 'first') targets = [all[0]];
  else if (/^\d+$/.test(String(pages))) targets = [all[Math.min(all.length, Math.max(1, Number(pages))) - 1]];
  else targets = [all[all.length - 1]];
  const label = `${name ? `${name} - ` : ''}${new Date().toLocaleDateString('es', { year: 'numeric', month: 'long', day: 'numeric' })}`;
  for (const page of targets) {
    const { width: pw } = page.getSize();
    const w = Math.min(width, pw / 2);
    const h = (img.height / img.width) * w;
    const margin = 48;
    const x = position.endsWith('left') ? margin : position.endsWith('center') ? (pw - w) / 2 : pw - w - margin;
    const y = position.startsWith('top') ? page.getSize().height - margin - h - 14 : margin + 14;
    page.drawImage(img, { x, y, width: w, height: h });
    if (date) page.drawText(label.slice(0, 60), { x, y: y - 12, size: 9, font, color: rgb(0.25, 0.25, 0.3) });
  }
  return Buffer.from(await pdf.save());
}

// Signs any file (docx, xlsx, pptx...) with a detached signature stored next to it.
function signFileDetached(bytes, identity, { name, fileName }) {
  const buf = Buffer.from(bytes);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  const key = forge.pki.privateKeyFromPem(identity.privateKeyPem);
  const md = forge.md.sha256.create();
  md.update(hash, 'utf8');
  const signature = forge.util.encode64(key.sign(md));
  return {
    format: 'nilce-signature-v1',
    file: fileName, algorithm: 'SHA256withRSA', sha256: hash,
    signer: name, signedAt: new Date().toISOString(),
    certificate: identity.certPem, signature
  };
}

function verifyFileSignature(bytes, sig) {
  const hash = crypto.createHash('sha256').update(Buffer.from(bytes)).digest('hex');
  if (hash !== sig.sha256) return { valid: false, reason: 'The file was changed after it was signed.' };
  const cert = forge.pki.certificateFromPem(sig.certificate);
  const md = forge.md.sha256.create();
  md.update(hash, 'utf8');
  const ok = cert.publicKey.verify(md.digest().bytes(), forge.util.decode64(sig.signature));
  return ok ? { valid: true, signer: sig.signer, signedAt: sig.signedAt } : { valid: false, reason: 'The signature does not match.' };
}

// Builds an unsent email (.eml) with attachments. Outlook, Thunderbird and Windows Mail open it as a draft.
function buildEml({ to = '', subject = '', body = '', attachments = [] }) {
  const boundary = 'nilce-' + crypto.randomBytes(8).toString('hex');
  const enc = (s) => `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
  const lines = [
    'X-Unsent: 1',
    `To: ${to}`,
    `Subject: ${enc(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(body, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n')
  ];
  for (const a of attachments) {
    lines.push(`--${boundary}`,
      `Content-Type: ${a.type || 'application/octet-stream'}; name="${enc(a.name)}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${enc(a.name)}"`,
      '',
      Buffer.from(a.data).toString('base64').replace(/(.{76})/g, '$1\r\n'));
  }
  lines.push(`--${boundary}--`, '');
  return lines.join('\r\n');
}

module.exports = { stampSignature, loadIdentity, signPdf, signFileDetached, verifyFileSignature, buildEml };
