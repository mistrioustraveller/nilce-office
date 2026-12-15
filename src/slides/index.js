// Nilce Slides: presentation editor (text, shapes, images, themes, AI outline, present mode).
import {
  W, H, THEMES, LAYOUTS, uid, themeById, newDeck, buildSlide, applyTheme, changeLayout, parseDeckJson, deckFromOutline
} from './model.js';
import { deckToPptx, pptxToDeck } from './pptx.js';

let deck = newDeck('clean');
let cur = 0;
let selId = null;
let currentFile = null;
let docName = 'Untitled';
let undoStack = [];
let redoStack = [];
let scale = 1;

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slide = () => deck.slides[cur];
const sel = () => (slide().elements.find((e) => e.id === selId) || null);

function status(msg, err) {
  const el = $('#slides-status');
  el.textContent = msg;
  el.className = err ? 'hint error' : 'hint';
}

// ---------- undo ----------
function snapshot() {
  undoStack.push(JSON.stringify({ deck, cur }));
  if (undoStack.length > 60) undoStack.shift();
  redoStack = [];
}
function restore(json) {
  const s = JSON.parse(json);
  deck = s.deck; cur = Math.min(s.cur, deck.slides.length - 1); selId = null;
  render();
}
function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify({ deck, cur })); restore(undoStack.pop()); }
function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify({ deck, cur })); restore(redoStack.pop()); }

// ---------- rendering ----------
function elementStyle(e) {
  let s = `left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${e.h}px;`;
  if (e.type === 'shape') s += `background:${e.fill};${e.shape === 'ellipse' ? 'border-radius:50%;' : ''}`;
  if (e.type === 'text') {
    s += `font-size:${e.size}px;color:${e.color};font-family:'${e.font}',sans-serif;text-align:${e.align};` +
      `font-weight:${e.bold ? 700 : 400};font-style:${e.italic ? 'italic' : 'normal'};` +
      `justify-content:${e.valign === 'bottom' ? 'flex-end' : 'flex-start'};`;
  }
  return s;
}

function elementHtml(e) {
  if (e.type === 'text') {
    const lines = String(e.text).split('\n').map((l) => `<div class="${e.bullets ? 'bl' : ''}">${esc(l) || '<br>'}</div>`).join('');
    return `<div class="txt">${lines}</div>`;
  }
  if (e.type === 'image') {
    return e.src ? `<img src="${e.src}" draggable="false">` : `<div class="img-empty">Image</div>`;
  }
  return '';
}

function slideHtml(s, interactive) {
  const els = s.elements.map((e) =>
    `<div class="el el-${e.type}${interactive && e.id === selId ? ' selected' : ''}" data-id="${e.id}" style="${elementStyle(e)}">${elementHtml(e)}${interactive && e.id === selId ? '<span class="handle"></span>' : ''}</div>`).join('');
  return `<div class="slide-bg" style="background:${s.bg}">${els}</div>`;
}

function fitStage() {
  const wrap = $('#slides-stage-wrap');
  const cw = wrap.clientWidth - 32;
  const ch = wrap.clientHeight - 32;
  scale = Math.max(0.2, Math.min(cw / W, ch / H));
  const stage = $('#slides-stage');
  stage.style.transform = `scale(${scale})`;
  stage.parentElement.style.width = `${W * scale}px`;
  stage.parentElement.style.height = `${H * scale}px`;
}

function render() {
  if (!deck.slides.length) deck.slides.push(buildSlide('blank', {}, themeById(deck.theme)));
  $('#slides-stage').innerHTML = slideHtml(slide(), true);
  $('#slides-thumbs').innerHTML = deck.slides.map((s, i) =>
    `<div class="thumb${i === cur ? ' active' : ''}" data-i="${i}"><span class="n">${i + 1}</span><div class="thumb-view"><div class="thumb-inner">${slideHtml(s, false)}</div></div></div>`).join('');
  fitStage();
  renderProps();
}

function renderProps() {
  const e = sel();
  const p = $('#slides-props');
  const s = slide();
  let h = `<label>Theme <select id="p-theme">${THEMES.map((t) => `<option value="${t.id}"${t.id === deck.theme ? ' selected' : ''}>${t.name}</option>`).join('')}</select></label>`;
  h += `<label>Slide layout <select id="p-layout">${LAYOUTS.map((l) => `<option value="${l.id}"${l.id === s.layout ? ' selected' : ''}>${l.name}</option>`).join('')}</select></label>`;
  h += `<label>Background <input id="p-bg" type="color" value="${s.bg}"></label>`;
  if (e) {
    h += '<hr>';
    if (e.type === 'text') {
      h += `<label>Font size <input id="p-size" type="number" min="8" max="200" value="${e.size}"></label>
        <label>Font <select id="p-font">${['Calibri', 'Arial', 'Segoe UI', 'Georgia', 'Verdana', 'Trebuchet MS', 'Times New Roman', 'Impact', 'Arial Black', 'Courier New'].map((f) => `<option${f === e.font ? ' selected' : ''}>${f}</option>`).join('')}</select></label>
        <label>Color <input id="p-color" type="color" value="${e.color}"></label>
        <div class="row"><button id="p-bold" class="${e.bold ? 'on' : ''}"><b>B</b></button><button id="p-italic" class="${e.italic ? 'on' : ''}"><i>I</i></button>
        <button data-al="left" class="${e.align === 'left' ? 'on' : ''}">Left</button><button data-al="center" class="${e.align === 'center' ? 'on' : ''}">Center</button><button data-al="right" class="${e.align === 'right' ? 'on' : ''}">Right</button></div>
        <button id="p-bullets" class="${e.bullets ? 'on' : ''}">Bullets</button>
        <button id="p-ai-rewrite">Improve text with AI</button>`;
    } else if (e.type === 'shape') {
      h += `<label>Fill <input id="p-fill" type="color" value="${e.fill}"></label>
        <label>Shape <select id="p-shape"><option value="rect"${e.shape === 'rect' ? ' selected' : ''}>Rectangle</option><option value="ellipse"${e.shape === 'ellipse' ? ' selected' : ''}>Ellipse</option></select></label>`;
    } else if (e.type === 'image') {
      h += '<button id="p-img-replace">Choose image file...</button>';
      if (e.prompt) h += `<button id="p-img-ai" title="Create the picture with free AI">Create image with AI</button><div class="hint">${esc(e.prompt)}</div>`;
    }
    h += '<div class="row"><button id="p-front">Bring forward</button><button id="p-back">Send back</button></div><button id="p-delete">Delete element</button>';
  }
  h += `<hr><label>Speaker notes <textarea id="p-notes" rows="3">${esc(s.notes || '')}</textarea></label>`;
  p.innerHTML = h;
  wireProps(e);
}

function mutate(fn, redraw = true) {
  snapshot();
  fn();
  if (redraw) render();
}

function wireProps(e) {
  const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
  on('#p-theme', 'change', (ev) => mutate(() => applyTheme(deck, ev.target.value)));
  on('#p-layout', 'change', (ev) => mutate(() => changeLayout(slide(), ev.target.value, themeById(deck.theme))));
  on('#p-bg', 'change', (ev) => mutate(() => { slide().bg = ev.target.value; }));
  on('#p-notes', 'change', (ev) => { slide().notes = ev.target.value; });
  if (!e) return;
  on('#p-size', 'change', (ev) => mutate(() => { e.size = Math.max(8, Number(ev.target.value) || 24); }));
  on('#p-font', 'change', (ev) => mutate(() => { e.font = ev.target.value; }));
  on('#p-color', 'change', (ev) => mutate(() => { e.color = ev.target.value; }));
  on('#p-bold', 'click', () => mutate(() => { e.bold = !e.bold; }));
  on('#p-italic', 'click', () => mutate(() => { e.italic = !e.italic; }));
  on('#p-bullets', 'click', () => mutate(() => { e.bullets = !e.bullets; }));
  document.querySelectorAll('[data-al]').forEach((b) => b.addEventListener('click', () => mutate(() => { e.align = b.dataset.al; })));
  on('#p-fill', 'change', (ev) => mutate(() => { e.fill = ev.target.value; }));
  on('#p-shape', 'change', (ev) => mutate(() => { e.shape = ev.target.value; }));
  on('#p-delete', 'click', () => mutate(() => { slide().elements = slide().elements.filter((x) => x.id !== e.id); selId = null; }));
  on('#p-front', 'click', () => mutate(() => { const a = slide().elements; a.push(a.splice(a.indexOf(e), 1)[0]); }));
  on('#p-back', 'click', () => mutate(() => { const a = slide().elements; a.unshift(a.splice(a.indexOf(e), 1)[0]); }));
  on('#p-img-replace', 'click', () => pickImage((src) => mutate(() => { e.src = src; })));
  on('#p-img-ai', 'click', () => generateImageFor(e));
  on('#p-ai-rewrite', 'click', async () => {
    status('Improving text...');
    const r = await window.nilce.ai('rewrite', e.text, { style: 'professional' });
    if (!r.ok) return status(`${r.error} Check AI settings.`, true);
    mutate(() => { e.text = r.text; });
    status('Text improved. Use Undo to revert.');
  });
}

// ---------- images ----------
function pickImage(cb) {
  const input = $('#slides-image-input');
  input.onchange = () => {
    const f = input.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => cb(r.result);
    r.readAsDataURL(f);
    input.value = '';
  };
  input.click();
}

// Image generation is provided by the shared image module when it is available.
async function generateImageFor(e) {
  if (!window.nilceGenerateImage) return status('Image generation is not available yet.', true);
  status('Creating image...');
  try {
    const src = await window.nilceGenerateImage(e.prompt, Math.round(e.w), Math.round(e.h));
    mutate(() => { e.src = src; });
    status('Image created.');
  } catch (err) { status(String(err.message || err), true); }
}

// ---------- interaction ----------
function startDrag(ev, e, mode) {
  ev.preventDefault();
  snapshot();
  const sx = ev.clientX; const sy = ev.clientY;
  const o = { x: e.x, y: e.y, w: e.w, h: e.h };
  const el = $(`#slides-stage [data-id="${e.id}"]`);
  const move = (m) => {
    const dx = (m.clientX - sx) / scale; const dy = (m.clientY - sy) / scale;
    if (mode === 'move') { e.x = Math.round(o.x + dx); e.y = Math.round(o.y + dy); }
    else { e.w = Math.max(20, Math.round(o.w + dx)); e.h = Math.max(10, Math.round(o.h + dy)); }
    el.style.left = `${e.x}px`; el.style.top = `${e.y}px`; el.style.width = `${e.w}px`; el.style.height = `${e.h}px`;
  };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); render(); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function wireStage() {
  const stage = $('#slides-stage');
  stage.addEventListener('pointerdown', (ev) => {
    const node = ev.target.closest('.el');
    if (ev.target.closest('[contenteditable=true]')) return;
    if (!node) { if (selId) { selId = null; render(); } return; }
    const e = slide().elements.find((x) => x.id === node.dataset.id);
    if (selId !== e.id) { selId = e.id; render(); }
    startDrag(ev, e, ev.target.classList.contains('handle') ? 'resize' : 'move');
  });
  stage.addEventListener('dblclick', (ev) => {
    const node = ev.target.closest('.el-text');
    if (!node) return;
    const e = slide().elements.find((x) => x.id === node.dataset.id);
    const txt = node.querySelector('.txt');
    txt.contentEditable = 'true';
    txt.focus();
    const done = () => {
      txt.removeEventListener('blur', done);
      const value = txt.innerText.replace(/\n+$/, '');
      if (value !== e.text) { snapshot(); e.text = value; }
      render();
    };
    txt.addEventListener('blur', done);
  });
  $('#slides-thumbs').addEventListener('click', (ev) => {
    const t = ev.target.closest('.thumb');
    if (t) { cur = Number(t.dataset.i); selId = null; render(); }
  });
  window.addEventListener('resize', () => { if ($('#view-slides').classList.contains('active')) fitStage(); });
  document.addEventListener('keydown', (ev) => {
    if (!$('#view-slides').classList.contains('active') || (ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable=true]'))) return;
    if (ev.key === 'Delete' && selId) { mutate(() => { slide().elements = slide().elements.filter((x) => x.id !== selId); selId = null; }); }
    else if (ev.ctrlKey && ev.key.toLowerCase() === 'z') { ev.preventDefault(); undo(); }
    else if (ev.ctrlKey && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); }
    else if (ev.ctrlKey && ev.key.toLowerCase() === 's') { ev.preventDefault(); $('#slides-save').click(); }
  });
}

// ---------- present mode ----------
function present() {
  const ov = $('#slides-present');
  let i = cur;
  const draw = () => {
    const k = Math.min(window.innerWidth / W, window.innerHeight / H);
    ov.innerHTML = `<div class="present-slide" style="width:${W}px;height:${H}px;transform:scale(${k})">${slideHtml(deck.slides[i], false)}</div>`;
  };
  const key = (ev) => {
    if (ev.key === 'Escape') return close();
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(ev.key)) i = Math.min(deck.slides.length - 1, i + 1);
    if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(ev.key)) i = Math.max(0, i - 1);
    draw();
  };
  const close = () => {
    document.removeEventListener('keydown', key, true);
    window.removeEventListener('resize', draw);
    ov.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen();
  };
  ov.onclick = () => { i = Math.min(deck.slides.length - 1, i + 1); draw(); };
  ov.hidden = false;
  document.addEventListener('keydown', key, true);
  window.addEventListener('resize', draw);
  draw();
  if (ov.requestFullscreen) ov.requestFullscreen().catch(() => {});
}

// ---------- files ----------
export function slidesPdfHtml() {
  const pages = deck.slides.map((s) => `<div class="pg" style="width:${W}px;height:${H}px">${slideHtml(s, false)}</div>`).join('');
  const css = `@page{size:10in 5.625in;margin:0}*{box-sizing:border-box}body{margin:0}.pg{position:relative;overflow:hidden;page-break-after:always}
.slide-bg{position:absolute;inset:0}.el{position:absolute;overflow:hidden}.el-text .txt{display:flex;flex-direction:column;height:100%;line-height:1.2}
.bl{position:relative;padding-left:1.1em}.bl::before{content:"\\2022";position:absolute;left:0}.el img{width:100%;height:100%;object-fit:cover}.img-empty{display:none}`;
  return `<style>${css}</style>${pages}`;
}

export async function slidesPptxBytes() { return deckToPptx(deck, docName); }
export function slidesBaseName() { return docName.replace(/\.pptx$/i, ''); }

export async function openSlidesBytes(data, name, file) {
  try {
    deck = await pptxToDeck(data);
    cur = 0; selId = null; undoStack = []; redoStack = [];
    currentFile = file; docName = name;
    $('#slides-name').textContent = name;
    render();
    status('Opened. Imported text, shapes and pictures.');
  } catch (err) { status(`Could not open the file: ${err.message}`, true); }
}

export function newSlides() {
  deck = newDeck('clean'); cur = 0; selId = null; undoStack = []; redoStack = [];
  currentFile = null; docName = 'Untitled';
  $('#slides-name').textContent = docName;
  render(); status('');
}

export function initSlides() {
  wireStage();
  render();
}

export function wireSlidesUi() {
  const fmtBtn = $('#slides-saveas');
  $('#slides-save').addEventListener('click', async () => {
    try {
      const data = await deckToPptx(deck, docName);
      const res = await window.nilce.saveBinary({ data, file: currentFile, ext: 'pptx', label: 'PowerPoint presentation' });
      if (res) { currentFile = res.file; docName = res.name; $('#slides-name').textContent = res.name; status('Saved.'); }
    } catch (err) { status(`Could not save: ${err.message}`, true); }
  });
  fmtBtn.addEventListener('change', async (ev) => {
    const f = ev.target.value; ev.target.value = '';
    if (!f) return;
    try {
      status('Converting...');
      const base = slidesBaseName();
      const data = f === 'pdf' ? await window.nilce.exportSlidesPdf(slidesPdfHtml()) : await deckToPptx(deck, docName);
      const res = await window.nilce.saveBinary({ data, file: `${base}.${f}`, ext: f, label: f === 'pdf' ? 'PDF' : 'PowerPoint presentation', forceDialog: true });
      status(res ? `Saved as ${res.name}` : '');
    } catch (err) { status(`Could not save: ${err.message}`, true); }
  });
  $('#slides-present-btn').addEventListener('click', present);
  $('#slides-undo').addEventListener('click', undo);
  $('#slides-redo').addEventListener('click', redo);

  $('#slides-add').addEventListener('click', () => {
    const layout = $('#slides-add-layout').value;
    mutate(() => { deck.slides.splice(cur + 1, 0, buildSlide(layout, { title: layout === 'blank' ? '' : 'New slide', bullets: layout === 'blank' ? [] : ['Point one', 'Point two'] }, themeById(deck.theme))); cur += 1; selId = null; });
  });
  $('#slides-dup').addEventListener('click', () => mutate(() => {
    const copy = JSON.parse(JSON.stringify(slide()));
    copy.id = uid(); copy.elements.forEach((e) => { e.id = uid(); });
    deck.slides.splice(cur + 1, 0, copy); cur += 1; selId = null;
  }));
  $('#slides-del').addEventListener('click', () => {
    if (deck.slides.length === 1) return status('A presentation needs at least one slide.', true);
    mutate(() => { deck.slides.splice(cur, 1); cur = Math.max(0, cur - 1); selId = null; });
  });
  $('#slides-up').addEventListener('click', () => { if (cur > 0) mutate(() => { const [s] = deck.slides.splice(cur, 1); deck.slides.splice(cur - 1, 0, s); cur -= 1; }); });
  $('#slides-down').addEventListener('click', () => { if (cur < deck.slides.length - 1) mutate(() => { const [s] = deck.slides.splice(cur, 1); deck.slides.splice(cur + 1, 0, s); cur += 1; }); });

  const addEl = (el) => mutate(() => { slide().elements.push(el); selId = el.id; });
  const theme = () => themeById(deck.theme);
  $('#slides-add-text').addEventListener('click', () => addEl({ id: uid(), type: 'text', role: 'free', x: 120, y: 200, w: 400, h: 80, text: 'New text', size: 28, bold: false, italic: false, color: theme().text, align: 'left', font: theme().font }));
  $('#slides-add-rect').addEventListener('click', () => addEl({ id: uid(), type: 'shape', role: 'free', shape: 'rect', x: 200, y: 200, w: 240, h: 140, fill: theme().accent }));
  $('#slides-add-ellipse').addEventListener('click', () => addEl({ id: uid(), type: 'shape', role: 'free', shape: 'ellipse', x: 200, y: 200, w: 180, h: 180, fill: theme().accent }));
  $('#slides-add-image').addEventListener('click', () => pickImage((src) => addEl({ id: uid(), type: 'image', role: 'free', x: 260, y: 140, w: 440, h: 260, src })));

  // AI: create a whole presentation
  $('#slides-ai-create').addEventListener('click', async () => {
    const topic = $('#slides-ai-topic').value.trim();
    if (!topic) return status('Describe the presentation topic first.', true);
    const btn = $('#slides-ai-create');
    btn.disabled = true;
    status('The AI is writing your presentation...');
    const r = await window.nilce.ai('deck', topic, { count: Number($('#slides-ai-count').value) });
    btn.disabled = false;
    if (!r.ok) return status(`${r.error} Check AI settings.`, true);
    try {
      const outline = parseDeckJson(r.text);
      snapshot();
      deck = deckFromOutline(outline, $('#slides-ai-theme').value);
      cur = 0; selId = null;
      docName = `${outline.title.slice(0, 40)}`;
      $('#slides-name').textContent = docName;
      render();
      status(`Created ${deck.slides.length} slides. Edit anything, or change the theme and layouts.`);
    } catch (err) { status(`${err.message} Try again, or use a larger model in AI settings.`, true); }
  });

  $('#slides-ai-theme').innerHTML = THEMES.map((t) => `<option value="${t.id}">${t.name}</option>`).join('');
  $('#slides-add-layout').innerHTML = LAYOUTS.map((l) => `<option value="${l.id}"${l.id === 'content' ? ' selected' : ''}>${l.name}</option>`).join('');

  // "Auto design": picks a layout for each slide from its content.
  // Creates every empty picture box on every slide, one after another.
  $('#slides-allimages').addEventListener('click', async () => {
    const todo = [];
    deck.slides.forEach((sl, si) => sl.elements.forEach((e) => { if (e.type === 'image' && !e.src && e.prompt) todo.push([si, e]); }));
    if (!todo.length) return status('No empty picture boxes. Use the "Bullets and image" layout or add an image box.', true);
    const btn = $('#slides-allimages');
    btn.disabled = true;
    let done = 0;
    for (const [si, e] of todo) {
      status(`Creating image ${done + 1} of ${todo.length}...`);
      try {
        e.src = await window.nilceGenerateImage(e.prompt, Math.round(e.w), Math.round(e.h));
        done += 1;
        if (si === cur) render();
      } catch (err) { status(`${err.message} Created ${done} of ${todo.length}.`, true); btn.disabled = false; render(); return; }
    }
    snapshot();
    btn.disabled = false; render();
    status(`Created ${done} images.`);
  });

  $('#slides-autodesign').addEventListener('click', () => mutate(() => {
    deck.slides.forEach((s, i) => {
      if (i === 0) return;
      const lines = s.elements.filter((e) => e.role === 'body').flatMap((e) => e.text.split('\n').filter(Boolean));
      const hasImage = s.elements.some((e) => e.type === 'image' && e.role === 'image');
      const layout = hasImage ? 'image' : lines.length >= 6 ? 'two' : 'content';
      changeLayout(s, layout, themeById(deck.theme));
    });
    status('Layouts updated for every slide.');
  }));
}
