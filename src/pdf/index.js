// Nilce PDF: viewer and editor (pages, zoom, search, text, highlight, draw, cover, signature, page tools).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { WorkerMessageHandler } from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';

globalThis.pdfjsWorker = { WorkerMessageHandler };

const $ = (s) => document.querySelector(s);
let bytes = null;          // current PDF bytes (without pending annotations)
let doc = null;            // pdf.js document
let scale = 1.25;
let tool = 'select';
let anns = [];             // { id, page, type, x, y, w, h, text, size, color, points, src }
let selId = null;
let currentFile = null;
let docName = 'Untitled';
let pageInfos = [];        // { w, h, rotate } in points, as displayed (rotated)
let nextId = 1;
let dirty = false;
let loadToken = 0;

const status = (m, err) => { const el = $('#pdf-status'); el.textContent = m || ''; el.className = `status-msg${err ? ' error' : ''}`; if (m && !err) setTimeout(() => { if (el.textContent === m) el.textContent = ''; }, 4000); };

// ---------------- Loading and rendering ----------------
async function load(newBytes, keepScroll) {
  const token = ++loadToken;
  bytes = newBytes;
  if (doc) { try { await doc.destroy(); } catch (_) { /* ignore */ } }
  doc = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice()), useSystemFonts: true, verbosity: 0 }).promise;
  if (token !== loadToken) return;
  const scroller = $('#pdf-pages');
  const top = keepScroll ? scroller.scrollTop : 0;
  scroller.textContent = '';
  pageInfos = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    pageInfos.push({ w: vp.width, h: vp.height, rotate: page.rotate });
    const wrap = document.createElement('div');
    wrap.className = 'pdf-page'; wrap.dataset.page = i - 1;
    wrap.innerHTML = '<canvas></canvas><div class="textLayer"></div><div class="pdf-ov"></div>';
    scroller.appendChild(wrap);
  }
  $('#pdf-pagecount').textContent = String(doc.numPages);
  layout();
  await renderVisible();
  scroller.scrollTop = top;
  renderThumbs();
}

function layout() {
  document.querySelectorAll('.pdf-page').forEach((wrap) => {
    const i = Number(wrap.dataset.page); const info = pageInfos[i];
    wrap.style.width = `${info.w * scale}px`; wrap.style.height = `${info.h * scale}px`;
    wrap.dataset.rendered = '';
  });
  $('#pdf-zoom-label').textContent = `${Math.round(scale * 80)}%`;
  document.querySelectorAll('.pdf-page').forEach((w) => renderOverlay(Number(w.dataset.page)));
}

async function renderPage(i) {
  const wrap = document.querySelector(`.pdf-page[data-page="${i}"]`);
  if (!wrap || wrap.dataset.rendered === String(scale)) return;
  wrap.dataset.rendered = String(scale);
  const page = await doc.getPage(i + 1);
  const ratio = window.devicePixelRatio || 1;
  const vp = page.getViewport({ scale: scale * ratio });
  const canvas = wrap.querySelector('canvas');
  canvas.width = vp.width; canvas.height = vp.height;
  canvas.style.width = `${vp.width / ratio}px`; canvas.style.height = `${vp.height / ratio}px`;
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  const tl = wrap.querySelector('.textLayer');
  tl.textContent = '';
  try {
    const cssVp = page.getViewport({ scale });
    tl.style.setProperty('--total-scale-factor', String(scale));
    tl.style.width = `${cssVp.width}px`; tl.style.height = `${cssVp.height}px`;
    const layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: cssVp });
    await layer.render();
  } catch (_) { /* text selection is optional */ }
}

async function renderVisible() {
  const sc = $('#pdf-pages'); const r = sc.getBoundingClientRect();
  const wraps = Array.from(document.querySelectorAll('.pdf-page'));
  for (const w of wraps) {
    const b = w.getBoundingClientRect();
    if (b.bottom > r.top - 400 && b.top < r.bottom + 400) await renderPage(Number(w.dataset.page));
  }
  const mid = r.top + r.height / 3;
  const cur = wraps.findIndex((w) => w.getBoundingClientRect().bottom > mid);
  $('#pdf-pagenum').value = String(Math.max(1, cur + 1));
}

async function renderThumbs() {
  const box = $('#pdf-thumbs'); box.textContent = '';
  for (let i = 0; i < doc.numPages; i++) {
    const page = await doc.getPage(i + 1);
    const vp = page.getViewport({ scale: 0.2 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    const item = document.createElement('div'); item.className = 'pdf-thumb'; item.dataset.page = i;
    item.appendChild(c);
    const n = document.createElement('span'); n.textContent = String(i + 1); item.appendChild(n);
    item.addEventListener('click', () => goPage(i));
    box.appendChild(item);
    page.render({ canvasContext: c.getContext('2d'), viewport: vp });
  }
}

function goPage(i) {
  const w = document.querySelector(`.pdf-page[data-page="${i}"]`);
  if (w) w.scrollIntoView({ block: 'start' });
}

// ---------------- Annotations (overlay) ----------------
function renderOverlay(pageIdx) {
  const wrap = document.querySelector(`.pdf-page[data-page="${pageIdx}"]`);
  if (!wrap) return;
  const ov = wrap.querySelector('.pdf-ov');
  ov.textContent = '';
  anns.filter((a) => a.page === pageIdx).forEach((a) => {
    const el = document.createElement('div');
    el.className = `ann ann-${a.type}${a.id === selId ? ' selected' : ''}`;
    el.dataset.id = a.id;
    const px = (v) => `${v * scale}px`;
    if (a.type === 'draw') {
      const xs = a.points.map((p) => p[0]); const ys = a.points.map((p) => p[1]);
      const x0 = Math.min(...xs); const y0 = Math.min(...ys); const w = Math.max(...xs) - x0 + 2; const h = Math.max(...ys) - y0 + 2;
      el.style.cssText = `left:${px(x0)};top:${px(y0)};width:${px(w)};height:${px(h)}`;
      el.innerHTML = `<svg width="100%" height="100%" viewBox="${x0} ${y0} ${w} ${h}" preserveAspectRatio="none"><polyline fill="none" stroke="${a.color}" stroke-width="${a.size}" stroke-linecap="round" stroke-linejoin="round" points="${a.points.map((p) => p.join(',')).join(' ')}"/></svg>`;
      a.x = x0; a.y = y0; a.w = w; a.h = h;
    } else {
      el.style.cssText = `left:${px(a.x)};top:${px(a.y)};width:${px(a.w)};height:${px(a.h)}`;
      if (a.type === 'highlight') el.style.background = a.color;
      if (a.type === 'whiteout') el.style.background = '#fff';
      if (a.type === 'rect') el.style.border = `${Math.max(1, a.size / 2) * scale}px solid ${a.color}`;
      if (a.type === 'image') el.innerHTML = `<img src="${a.src}" alt="">`;
      if (a.type === 'text') {
        el.textContent = a.text;
        el.style.fontSize = px(a.size); el.style.color = a.color; el.style.lineHeight = '1.15';
        el.contentEditable = a.id === selId && a.editing ? 'true' : 'false';
      }
    }
    if (a.id === selId) { const h = document.createElement('span'); h.className = 'ann-handle'; el.appendChild(h); }
    ov.appendChild(el);
    if (a.type === 'text' && a.editing && a.id === selId) { el.focus(); placeCaretEnd(el); }
  });
}
function placeCaretEnd(el) { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }

function pointIn(wrap, e) { const b = wrap.getBoundingClientRect(); return [(e.clientX - b.left) / scale, (e.clientY - b.top) / scale]; }
const opts = () => ({ color: $('#pdf-color').value, size: Number($('#pdf-size').value) || 14 });

function addAnn(a) { a.id = nextId++; anns.push(a); selId = a.id; dirty = true; renderOverlay(a.page); return a; }

function wireInteractions() {
  const sc = $('#pdf-pages');
  sc.addEventListener('scroll', () => renderVisible());
  sc.addEventListener('pointerdown', async (e) => {
    const wrap = e.target.closest('.pdf-page');
    if (!wrap) return;
    const page = Number(wrap.dataset.page);
    const annEl = e.target.closest('.ann');
    if (annEl && e.target.closest('[contenteditable=true]')) return;
    if (tool === 'select' || annEl) {
      if (!annEl) { if (selId) { const p = anns.find((a) => a.id === selId); selId = null; if (p) renderOverlay(p.page); } return; }
      const a = anns.find((x) => x.id === Number(annEl.dataset.id));
      const prev = selId; selId = a.id; if (prev && prev !== a.id) { const p = anns.find((x) => x.id === prev); if (p) renderOverlay(p.page); }
      renderOverlay(page);
      const resize = e.target.classList.contains('ann-handle');
      const [sx, sy] = pointIn(wrap, e); const ox = a.x; const oy = a.y; const ow = a.w; const oh = a.h; const opts0 = a.points && a.points.map((p) => p.slice());
      const move = (ev) => {
        const [x, y] = pointIn(wrap, ev); const dx = x - sx; const dy = y - sy;
        if (resize && a.type !== 'draw' && a.type !== 'text') { a.w = Math.max(6, ow + dx); a.h = Math.max(6, oh + dy); }
        else if (resize && a.type === 'text') { a.size = Math.max(6, Math.round(a.size + dy * 0.2)); }
        else if (a.type === 'draw') a.points = opts0.map((p) => [p[0] + dx, p[1] + dy]);
        else { a.x = ox + dx; a.y = oy + dy; }
        dirty = true; renderOverlay(page);
      };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      e.preventDefault();
      return;
    }
    const [x, y] = pointIn(wrap, e);
    const { color, size } = opts();
    if (tool === 'text') {
      const a = addAnn({ page, type: 'text', x, y, w: 200, h: size * 1.6, text: 'Text', size, color, editing: true });
      renderOverlay(page);
      const el = wrap.querySelector(`.ann[data-id="${a.id}"]`);
      if (el) { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); el.addEventListener('input', () => { a.text = el.innerText; dirty = true; }); el.addEventListener('blur', () => { a.editing = false; a.text = el.innerText || ''; if (!a.text.trim()) anns = anns.filter((z) => z.id !== a.id); renderOverlay(page); }); }
      setTool('select');
      e.preventDefault();
      return;
    }
    if (tool === 'signature') {
      const png = await window.getSignature();
      if (!png) return;
      const img = new Image(); img.src = png; await img.decode();
      const w = 160; addAnn({ page, type: 'image', x: Math.max(0, x - w / 2), y: Math.max(0, y - (img.height / img.width) * w / 2), w, h: (img.height / img.width) * w, src: png });
      setTool('select');
      return;
    }
    if (tool === 'draw') {
      const a = addAnn({ page, type: 'draw', points: [[x, y]], color, size: Math.max(1, size / 5), x, y, w: 2, h: 2 });
      const move = (ev) => { a.points.push(pointIn(wrap, ev)); renderOverlay(page); };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); if (a.points.length < 2) a.points.push([x + 1, y + 1]); renderOverlay(page); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      e.preventDefault();
      return;
    }
    // Rectangle-like tools: drag to size.
    const type = tool;
    const color2 = type === 'highlight' ? '#ffe83a99' : color;
    const a = addAnn({ page, type, x, y, w: 1, h: 1, color: color2, size: Math.max(2, size / 4) });
    const move = (ev) => { const [mx, my] = pointIn(wrap, ev); a.x = Math.min(x, mx); a.y = Math.min(y, my); a.w = Math.abs(mx - x); a.h = Math.abs(my - y); renderOverlay(page); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); if (a.w < 4 || a.h < 4) { anns = anns.filter((z) => z.id !== a.id); } renderOverlay(page); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    e.preventDefault();
  });
  sc.addEventListener('dblclick', (e) => {
    const el = e.target.closest('.ann-text'); if (!el) return;
    const a = anns.find((x) => x.id === Number(el.dataset.id)); if (!a) return;
    a.editing = true; selId = a.id; renderOverlay(a.page);
    const n = document.querySelector(`.ann[data-id="${a.id}"]`);
    n.addEventListener('input', () => { a.text = n.innerText; dirty = true; });
    n.addEventListener('blur', () => { a.editing = false; a.text = n.innerText || ''; if (!a.text.trim()) anns = anns.filter((z) => z.id !== a.id); renderOverlay(a.page); });
  });
  document.addEventListener('keydown', (e) => {
    if (document.body.dataset.view !== 'pdf' || e.target.closest('input, textarea, select, [contenteditable=true]')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selId) { const a = anns.find((x) => x.id === selId); anns = anns.filter((x) => x.id !== selId); selId = null; if (a) renderOverlay(a.page); dirty = true; }
    else if (e.key === 'Escape') setTool('select');
  });
}

function setTool(t) {
  tool = t;
  document.querySelectorAll('[data-pdf-tool]').forEach((b) => b.classList.toggle('active', b.dataset.pdfTool === t));
  $('#pdf-pages').dataset.tool = t;
}

// ---------------- Saving: bake annotations into the PDF ----------------
function toPdf(rot, w, h, u, v) {
  if (rot === 90) return [v, u];
  if (rot === 180) return [w - u, v];
  if (rot === 270) return [w - v, h - u];
  return [u, h - v];
}
const winAnsi = (t) => String(t).replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF€‘’“”•–—]/g, '?');
function hexColor(c) { const m = /^#([0-9a-f]{6})/i.exec(c) || [null, '000000']; const n = parseInt(m[1], 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); }
function alphaOf(c) { const m = /^#[0-9a-f]{6}([0-9a-f]{2})$/i.exec(c); return m ? parseInt(m[1], 16) / 255 : 1; }

async function bake() {
  const pdf = await PDFDocument.load(bytes);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const pages = pdf.getPages();
  for (const a of anns) {
    const page = pages[a.page]; if (!page) continue;
    const rot = ((page.getRotation().angle % 360) + 360) % 360;
    const { width: pw, height: ph } = page.getSize();
    const map = (u, v) => toPdf(rot, pw, ph, u, v);
    if (['highlight', 'whiteout', 'rect'].includes(a.type)) {
      const p1 = map(a.x, a.y); const p2 = map(a.x + a.w, a.y + a.h);
      const x = Math.min(p1[0], p2[0]); const y = Math.min(p1[1], p2[1]); const w = Math.abs(p1[0] - p2[0]); const h = Math.abs(p1[1] - p2[1]);
      if (a.type === 'rect') page.drawRectangle({ x, y, width: w, height: h, borderColor: hexColor(a.color), borderWidth: Math.max(1, a.size / 2) });
      else if (a.type === 'whiteout') page.drawRectangle({ x, y, width: w, height: h, color: rgb(1, 1, 1) });
      else page.drawRectangle({ x, y, width: w, height: h, color: hexColor(a.color), opacity: alphaOf(a.color) || 0.4 });
    } else if (a.type === 'draw') {
      for (let i = 1; i < a.points.length; i++) {
        const s = map(a.points[i - 1][0], a.points[i - 1][1]); const e = map(a.points[i][0], a.points[i][1]);
        page.drawLine({ start: { x: s[0], y: s[1] }, end: { x: e[0], y: e[1] }, thickness: a.size, color: hexColor(a.color), lineCap: 1 });
      }
    } else if (a.type === 'text') {
      const lines = winAnsi(a.text).split(/\r?\n/);
      lines.forEach((line, i) => { const [x, y] = map(a.x, a.y + a.size * (0.95 + i * 1.15)); page.drawText(line, { x, y, size: a.size, font, color: hexColor(a.color), rotate: degrees(rot) }); });
    } else if (a.type === 'image') {
      const img = await pdf.embedPng(a.src);
      const [x, y] = map(a.x, a.y + a.h);
      page.drawImage(img, { x, y, width: a.w, height: a.h, rotate: degrees(rot) });
    }
  }
  return new Uint8Array(await pdf.save());
}

// Applies pending annotations and keeps the result as the new base.
async function commit() {
  if (anns.length) { const out = await bake(); anns = []; selId = null; return out; }
  return bytes;
}

async function pageOp(fn) {
  if (!doc) return;
  try {
    const base = await commit();
    const pdf = await PDFDocument.load(base);
    await fn(pdf);
    dirty = true;
    await load(new Uint8Array(await pdf.save()), true);
  } catch (err) { status(`Could not change the pages: ${err.message}`, true); }
}
const curPage = () => Math.max(0, (Number($('#pdf-pagenum').value) || 1) - 1);

// ---------------- Search ----------------
let lastSearch = { q: '', page: -1 };
async function search(next = true) {
  const q = $('#pdf-find').value.trim().toLowerCase();
  if (!q || !doc) return;
  let start = q === lastSearch.q ? lastSearch.page + 1 : curPage();
  for (let n = 0; n < doc.numPages; n++) {
    const i = (start + n) % doc.numPages;
    const tc = await (await doc.getPage(i + 1)).getTextContent();
    if (tc.items.map((it) => it.str).join(' ').toLowerCase().includes(q)) {
      lastSearch = { q, page: i }; goPage(i); status(`Found on page ${i + 1}`);
      setTimeout(() => highlightText(i, q), 300);
      return;
    }
  }
  status('Not found', true);
}
function highlightText(i, q) {
  document.querySelectorAll('.textLayer .hit').forEach((s) => s.classList.remove('hit'));
  document.querySelectorAll(`.pdf-page[data-page="${i}"] .textLayer span`).forEach((s) => { if (s.textContent.toLowerCase().includes(q)) s.classList.add('hit'); });
}

// ---------------- Public API ----------------
export async function openPdfBytes(data, name, file) {
  anns = []; selId = null; dirty = false; docName = name || 'Untitled.pdf'; currentFile = file || null;
  $('#pdf-name').textContent = docName;
  try { await load(new Uint8Array(data)); status(''); }
  catch (err) { status(`Could not open the PDF: ${err.message}`, true); }
}
export const pdfGetFile = () => currentFile;
export function pdfSetFile(file, name) { currentFile = file; docName = name; $('#pdf-name').textContent = name; dirty = false; }
export const pdfBaseName = () => docName.replace(/\.pdf$/i, '');
export const pdfMessage = (m, err) => status(m, err);
export async function pdfBytesOut() { return bytes ? bake() : new Uint8Array(); }
export const pdfCurrentBytes = () => bytes;
export const pdfHasDocument = () => !!doc;
export async function pdfPrintHtml() {
  const imgs = [];
  for (let i = 0; i < doc.numPages; i++) {
    const page = await doc.getPage(i + 1); const vp = page.getViewport({ scale: 1.6 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    imgs.push(`<img src="${c.toDataURL('image/jpeg', 0.9)}" style="width:100%;page-break-after:always;display:block">`);
  }
  return imgs.join('');
}

let wired = false;
export function wirePdfUi() {
  if (wired) return; wired = true;
  wireInteractions();
  document.querySelectorAll('[data-pdf-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.pdfTool)));
  $('#pdf-zoom-in').addEventListener('click', () => { scale = Math.min(4, scale * 1.2); layout(); renderVisible(); });
  $('#pdf-zoom-out').addEventListener('click', () => { scale = Math.max(0.4, scale / 1.2); layout(); renderVisible(); });
  $('#pdf-fit').addEventListener('click', () => { const w = $('#pdf-pages').clientWidth - 48; scale = Math.max(0.4, Math.min(4, w / (pageInfos[0]?.w || 600))); layout(); renderVisible(); });
  $('#pdf-pagenum').addEventListener('change', () => goPage(curPage()));
  $('#pdf-find').addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
  $('#pdf-find-next').addEventListener('click', () => search());
  $('#pdf-rotate').addEventListener('click', () => pageOp(async (pdf) => { const p = pdf.getPage(curPage()); p.setRotation(degrees((p.getRotation().angle + 90) % 360)); }));
  $('#pdf-delete-page').addEventListener('click', () => pageOp(async (pdf) => { if (pdf.getPageCount() > 1) pdf.removePage(curPage()); else throw new Error('A PDF needs at least one page.'); }));
  $('#pdf-blank-page').addEventListener('click', () => pageOp(async (pdf) => { const i = curPage(); const ref = pdf.getPage(i); pdf.insertPage(i + 1, [ref.getWidth(), ref.getHeight()]); }));
  $('#pdf-move-up').addEventListener('click', () => pageOp(async (pdf) => { const i = curPage(); if (i === 0) return; const [p] = await pdf.copyPages(pdf, [i]); pdf.removePage(i); pdf.insertPage(i - 1, p); }));
  $('#pdf-move-down').addEventListener('click', () => pageOp(async (pdf) => { const i = curPage(); if (i >= pdf.getPageCount() - 1) return; const [p] = await pdf.copyPages(pdf, [i]); pdf.removePage(i); pdf.insertPage(i + 1, p); }));
  $('#pdf-merge').addEventListener('click', async () => {
    const f = await window.nilce.openBinary({ name: 'PDF', extensions: ['pdf'] });
    if (!f) return;
    pageOp(async (pdf) => { const other = await PDFDocument.load(f.data); const pages = await pdf.copyPages(other, other.getPageIndices()); pages.forEach((p) => pdf.addPage(p)); });
  });
  $('#pdf-to-doc').addEventListener('click', async () => {
    const data = await pdfBytesOut();
    const res = await window.nilce.pdfToHtml(data);
    if (!res.ok) { status(res.error, true); return; }
    showView('docs'); setDoc(res.html, null, `${pdfBaseName()}`);
    if (window.toast) window.toast('PDF converted to an editable document.', 4000);
  });
  window.addEventListener('resize', () => { if (document.body.dataset.view === 'pdf') renderVisible(); });
  setTool('select');
}
