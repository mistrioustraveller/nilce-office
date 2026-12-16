// Slide deck model: themes, layouts and helpers. Slides are 960 x 540 units.
export const W = 960;
export const H = 540;

export const THEMES = [
  { id: 'clean', name: 'Clean', bg: '#ffffff', title: '#1d1d27', text: '#3a3a4a', accent: '#5b4bff', font: 'Calibri' },
  { id: 'night', name: 'Night', bg: '#14142b', title: '#ffffff', text: '#d6d6ee', accent: '#8b7bff', font: 'Segoe UI' },
  { id: 'ocean', name: 'Ocean', bg: '#eaf6ff', title: '#0b3a66', text: '#27506f', accent: '#0a84d6', font: 'Verdana' },
  { id: 'sunset', name: 'Sunset', bg: '#fff4ea', title: '#7a2a12', text: '#5a3a2a', accent: '#ff6a2b', font: 'Georgia' },
  { id: 'forest', name: 'Forest', bg: '#f0f8f1', title: '#0e4a2a', text: '#2d5a40', accent: '#1f9d55', font: 'Trebuchet MS' },
  { id: 'violet', name: 'Violet', bg: '#f6f2ff', title: '#2b1a6b', text: '#3d3470', accent: '#7c4dff', font: 'Segoe UI' },
  { id: 'coral', name: 'Coral', bg: '#fff1f0', title: '#7a1d2c', text: '#5a2f36', accent: '#ef476f', font: 'Calibri' },
  { id: 'mono', name: 'Mono', bg: '#f2f2f2', title: '#111111', text: '#333333', accent: '#111111', font: 'Arial' },
  { id: 'bold', name: 'Bold', bg: '#ffd84a', title: '#111111', text: '#222222', accent: '#111111', font: 'Arial Black' }
];

export const LAYOUTS = [
  { id: 'title', name: 'Title' },
  { id: 'content', name: 'Title and bullets' },
  { id: 'two', name: 'Two columns' },
  { id: 'image', name: 'Bullets and image' },
  { id: 'imageLeft', name: 'Image and bullets' },
  { id: 'imageFull', name: 'Full picture with title' },
  { id: 'quote', name: 'Quote' },
  { id: 'stats', name: 'Big numbers' },
  { id: 'section', name: 'Section divider' },
  { id: 'closing', name: 'Closing' },
  { id: 'blank', name: 'Blank' }
];

let counter = 0;
export const uid = () => `e${Date.now().toString(36)}${(counter++).toString(36)}`;

export const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

function text(role, t, x, y, w, h, size, theme, extra = {}) {
  const color = role === 'title' ? theme.title : theme.text;
  return { id: uid(), type: 'text', role, x, y, w, h, text: t, size, bold: role === 'title', italic: false, color, align: 'left', font: theme.font, ...extra };
}

const shape = (role, x, y, w, h, fill, extra = {}) => ({ id: uid(), type: 'shape', role, shape: 'rect', x, y, w, h, fill, ...extra });
const circle = (role, x, y, d, fill, alpha) => ({ id: uid(), type: 'shape', role, shape: 'ellipse', x, y, w: d, h: d, fill, alpha });
const picture = (role, x, y, w, h, prompt, query, fallback) => ({ id: uid(), type: 'image', role, x, y, w, h, src: '', prompt, query: query || '', fallback: fallback || '' });
const WHITE = '#ffffff';

// Builds the elements of a slide for a layout. content = { title, subtitle, bullets: [], bullets2: [] }
export function buildSlide(layoutId, content, theme) {
  const t = content.title || '';
  const bullets = (content.bullets || []).join('\n');
  const q = content.searchQuery || '';
  const ip = content.imagePrompt || t;
  const els = [];
  const heading = () => {
    els.push(circle('deco', 800, -90, 260, theme.accent, 0.1));
    els.push(text('title', t, 60, 36, 840, 80, 36, theme));
    els.push(shape('accent', 60, 118, 120, 5, theme.accent));
  };
  let bg = theme.bg;
  if (layoutId === 'title') {
    els.push(shape('accent', 0, 0, 24, H, theme.accent));
    els.push(circle('deco', 640, 250, 520, theme.accent, 0.1));
    els.push(circle('deco', 780, -120, 300, theme.accent, 0.16));
    els.push(text('title', t, 80, 170, 800, 110, 48, theme, { valign: 'bottom' }));
    els.push(text('body', content.subtitle || '', 80, 300, 800, 80, 24, theme));
  } else if (layoutId === 'cover') {
    els.push(picture('image', 0, 0, W, H, content.imagePrompt || t, content.searchQuery || t, content.topic));
    els.push(shape('overlay', 0, 0, W, H, '#000000', { alpha: 0.5 }));
    els.push(shape('onaccent', 70, 238, 90, 6, theme.accent));
    els.push(text('onimage', t, 70, 110, 820, 120, 54, theme, { color: WHITE, valign: 'bottom' }));
    els.push(text('onimage', content.subtitle || '', 70, 262, 820, 90, 24, theme, { color: '#e8e8f0', bold: false }));
  } else if (layoutId === 'section') {
    bg = theme.accent;
    els.push(circle('deco', 560, 120, 560, WHITE, 0.1));
    els.push(text('onaccent', t, 80, 170, 760, 170, 54, theme, { color: WHITE, valign: 'middle' }));
    if (content.subtitle || bullets) els.push(text('onaccent', content.subtitle || (content.bullets || [])[0] || '', 80, 350, 760, 70, 22, theme, { color: WHITE, bold: false }));
  } else if (layoutId === 'closing') {
    bg = theme.accent;
    els.push(circle('deco', -120, 260, 520, WHITE, 0.1));
    els.push(circle('deco', 700, -140, 420, WHITE, 0.1));
    els.push(text('onaccent', t, 80, 150, 800, 150, 56, theme, { color: WHITE, align: 'center', valign: 'bottom' }));
    els.push(text('onaccent', content.subtitle || (content.bullets || [])[0] || '', 120, 320, 720, 100, 24, theme, { color: WHITE, align: 'center', bold: false }));
  } else if (layoutId === 'quote') {
    els.push(circle('deco', -80, 330, 340, theme.accent, 0.1));
    els.push(text('accenttext', '\u201C', 70, 20, 200, 200, 190, theme, { color: theme.accent, font: 'Georgia' }));
    els.push(text('title', content.quote || t, 110, 140, 740, 250, 36, theme, { italic: true, bold: false, valign: 'middle', font: 'Georgia' }));
    els.push(shape('accent', 110, 410, 80, 5, theme.accent));
    els.push(text('body', content.author || (content.bullets || [])[1] || '', 110, 425, 740, 50, 22, theme));
  } else if (layoutId === 'stats') {
    heading();
    const stats = (content.stats && content.stats.length ? content.stats : (content.bullets || []).map((b) => { const m = /^\s*([~≈+\-]?\d[\d.,]*\s?(?:%|x|X|k|K|M|millones|mil|billones)?)\s*(.*)$/.exec(b); return m ? { value: m[1].trim(), label: m[2] } : { value: b.split(/\s+/)[0], label: b.split(/\s+/).slice(1).join(' ') }; })).slice(0, 4);
    const n = Math.max(1, stats.length); const gap = 24; const cw = (840 - gap * (n - 1)) / n;
    stats.forEach((st, i) => {
      const x = 60 + i * (cw + gap);
      els.push(shape('card', x, 160, cw, 300, theme.accent, { alpha: 0.12 }));
      els.push(shape('accent', x, 160, cw, 8, theme.accent));
      els.push(text('accenttext', String(st.value || ''), x + 10, 200, cw - 20, 110, n > 3 ? 54 : 66, theme, { color: theme.accent, align: 'center', valign: 'middle' }));
      els.push(text('body', String(st.label || ''), x + 16, 320, cw - 32, 120, 20, theme, { align: 'center' }));
    });
  } else if (layoutId === 'imageFull') {
    els.push(picture('image', 0, 0, W, H, ip, q || t, content.topic));
    els.push(shape('overlay', 0, 270, W, 270, '#000000', { alpha: 0.55 }));
    els.push(text('onimage', t, 60, 300, 840, 110, 44, theme, { color: WHITE, valign: 'bottom' }));
    els.push(text('onimage', (content.bullets || [])[0] || '', 60, 420, 840, 80, 22, theme, { color: '#e8e8f0', bold: false }));
  } else if (layoutId === 'imageLeft') {
    els.push(picture('image', 0, 0, 400, H, ip, q || t, content.topic));
    els.push(text('title', t, 450, 50, 450, 110, 34, theme));
    els.push(shape('accent', 450, 168, 100, 5, theme.accent));
    els.push(text('body', bullets, 450, 195, 450, 300, 22, theme, { bullets: true }));
  } else if (layoutId === 'two') {
    heading();
    const all = content.bullets || [];
    const half = Math.ceil(all.length / 2);
    els.push(text('body', (content.bullets2 ? content.bullets : all.slice(0, half)).join('\n'), 60, 150, 410, 340, 22, theme, { bullets: true }));
    els.push(text('body', (content.bullets2 || all.slice(half)).join('\n'), 490, 150, 410, 340, 22, theme, { bullets: true }));
  } else if (layoutId === 'image') {
    heading();
    els.push(text('body', bullets, 60, 150, 440, 340, 22, theme, { bullets: true }));
    els.push(picture('image', 540, 150, 360, 340, ip, q || t, content.topic));
  } else if (layoutId === 'blank') {
    // nothing
  } else {
    heading();
    els.push(text('body', bullets, 60, 150, 840, 340, 24, theme, { bullets: true }));
  }
  return { id: uid(), layout: layoutId, bg, notes: content.notes || '', elements: els };
}

export function newDeck(themeId = 'clean') {
  const theme = themeById(themeId);
  return {
    theme: themeId,
    slides: [buildSlide('title', { title: 'Presentation title', subtitle: 'Subtitle or author' }, theme)]
  };
}

// Applies a theme to every slide (recolors by role).
export function applyTheme(deck, themeId) {
  const theme = themeById(themeId);
  deck.theme = themeId;
  for (const s of deck.slides) {
    s.bg = ['section', 'closing'].includes(s.layout) ? theme.accent : theme.bg;
    for (const e of s.elements) {
      if (e.role === 'accenttext') { e.color = theme.accent; continue; }
      if (e.role === 'card' || e.role === 'deco') { if (e.role === 'card' || e.fill !== '#ffffff') e.fill = theme.accent; continue; }
      if (e.role === 'title') { e.color = theme.title; e.font = theme.font; }
      else if (e.role === 'body') { e.color = theme.text; e.font = theme.font; }
      else if (e.role === 'accent') e.fill = theme.accent;
    }
  }
}

// Re-flows a slide's text into another layout.
export function changeLayout(slide, layoutId, theme) {
  const title = slide.elements.find((e) => e.role === 'title');
  const bodies = slide.elements.filter((e) => e.role === 'body');
  const bullets = bodies.flatMap((b) => b.text.split('\n').filter(Boolean));
  const fresh = buildSlide(layoutId, { title: title ? title.text : '', bullets, notes: slide.notes }, theme);
  const keep = slide.elements.filter((e) => !e.role || e.role === 'free');
  const oldImg = slide.elements.find((e) => e.type === 'image' && e.role === 'image');
  const newImg = fresh.elements.find((e) => e.type === 'image' && e.role === 'image');
  if (oldImg && newImg) { newImg.src = oldImg.src; newImg.prompt = oldImg.prompt; }
  else if (oldImg && oldImg.src) keep.push({ ...oldImg, role: 'free' });
  slide.layout = layoutId;
  slide.elements = [...fresh.elements, ...keep];
}

// Reads the JSON a language model returns, tolerating code fences and extra words.
export function parseDeckJson(raw) {
  const str = String(raw).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = str.indexOf('{');
  const end = str.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('The AI did not return a presentation.');
  const data = JSON.parse(str.slice(start, end + 1));
  if (!Array.isArray(data.slides) || !data.slides.length) throw new Error('The AI returned no slides.');
  return {
    title: String(data.title || data.slides[0].title || 'Presentation'),
    subtitle: String(data.subtitle || ''),
    cover: String(data.cover || ''),
    slides: data.slides.map((x) => ({
      layout: String(x.layout || ''),
      title: String(x.title || ''),
      bullets: (Array.isArray(x.bullets) ? x.bullets : String(x.bullets || '').split('\n')).map(String).filter(Boolean).slice(0, 8),
      quote: String(x.quote || ''),
      author: String(x.author || ''),
      stats: (Array.isArray(x.stats) ? x.stats : []).filter((z) => z && z.value).map((z) => ({ value: String(z.value), label: String(z.label || '') })).slice(0, 4),
      notes: String(x.notes || ''),
      imagePrompt: String(x.imagePrompt || ''),
      searchQuery: String(x.searchQuery || '')
    }))
  };
}

const KNOWN = new Set(['content', 'two', 'image', 'imageLeft', 'imageFull', 'quote', 'stats', 'section', 'closing']);

const startsWithNumber = (b) => /^\s*[~≈+\-]?\d/.test(b);
const norm = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Turns the AI outline into a designed deck: a cover, then a visual rhythm of layouts
// (the AI's choice is respected unless it would repeat or look flat), and a closing slide.
export function deckFromOutline(outline, themeId) {
  const theme = themeById(themeId);
  // Remove repeated slides and repeated bullets that small models sometimes produce.
  const seen = new Set();
  const items = outline.slides.filter((s) => { const k = norm(s.title); if (seen.has(k)) return false; seen.add(k); return true; })
    .map((s) => ({ ...s, topic: outline.title, bullets: [...new Set(s.bullets.map((b) => b.trim()).filter(Boolean))] }))
    .map((s) => (s.title ? s : { ...s, title: s.bullets.shift() || outline.title }));
  const slides = [buildSlide('cover', { title: outline.title, subtitle: outline.subtitle, imagePrompt: outline.cover || outline.title, topic: outline.title, searchQuery: items[0] && items[0].searchQuery ? items[0].searchQuery : outline.title }, theme)];
  const cycle = ['image', 'content', 'imageLeft', 'two', 'image', 'content'];
  let prev = 'cover'; let used = 0;
  items.forEach((s, i) => {
    const last = i === items.length - 1;
    let layout = KNOWN.has(s.layout) ? s.layout : '';
    const numeric = s.bullets.filter(startsWithNumber).length >= 2;
    if (layout === 'quote' && s.bullets.length < 1) layout = '';
    if (layout === 'stats' && !(numeric || s.stats.length)) layout = '';
    if (layout === 'closing' && !last) layout = '';
    if (last && (layout === 'closing' || /gracias|thank|contact|pregunt|question|conclu|llamad|call to action|siguiente/i.test(s.title))) layout = 'closing';
    else if (layout === 'closing') layout = '';
    if (numeric && layout !== 'stats' && layout !== 'closing' && prev !== 'stats') layout = 'stats';
    else if (layout === 'content' && s.bullets.length >= 5 && prev !== 'two') layout = 'two';
    if (!layout || layout === prev || (layout === 'content' && prev === 'content')) {
      if (numeric) layout = 'stats';
      else if (i % 4 === 3 && s.bullets.length <= 2) layout = 'imageFull';
      else layout = cycle[used++ % cycle.length];
      if (layout === prev) layout = cycle[used++ % cycle.length];
    }
    if (layout === 'two' && s.bullets.length < 3) layout = 'imageLeft';
    prev = layout;
    slides.push(buildSlide(layout, { ...s, quote: s.quote || s.bullets[0] || s.title, author: s.author || s.bullets[1] || '' }, theme));
  });
  return { theme: themeId, slides };
}
