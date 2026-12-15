// Slide deck model: themes, layouts and helpers. Slides are 960 x 540 units.
export const W = 960;
export const H = 540;

export const THEMES = [
  { id: 'clean', name: 'Clean', bg: '#ffffff', title: '#1d1d27', text: '#3a3a4a', accent: '#5b4bff', font: 'Calibri' },
  { id: 'night', name: 'Night', bg: '#14142b', title: '#ffffff', text: '#d6d6ee', accent: '#8b7bff', font: 'Segoe UI' },
  { id: 'ocean', name: 'Ocean', bg: '#eaf6ff', title: '#0b3a66', text: '#27506f', accent: '#0a84d6', font: 'Verdana' },
  { id: 'sunset', name: 'Sunset', bg: '#fff4ea', title: '#7a2a12', text: '#5a3a2a', accent: '#ff6a2b', font: 'Georgia' },
  { id: 'forest', name: 'Forest', bg: '#f0f8f1', title: '#0e4a2a', text: '#2d5a40', accent: '#1f9d55', font: 'Trebuchet MS' },
  { id: 'bold', name: 'Bold', bg: '#ffd84a', title: '#111111', text: '#222222', accent: '#111111', font: 'Arial Black' }
];

export const LAYOUTS = [
  { id: 'title', name: 'Title' },
  { id: 'content', name: 'Title and bullets' },
  { id: 'two', name: 'Two columns' },
  { id: 'image', name: 'Bullets and image' },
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

// Builds the elements of a slide for a layout. content = { title, subtitle, bullets: [], bullets2: [] }
export function buildSlide(layoutId, content, theme) {
  const t = content.title || '';
  const bullets = (content.bullets || []).join('\n');
  const els = [];
  if (layoutId === 'title') {
    els.push(shape('accent', 0, 0, 24, H, theme.accent));
    els.push(text('title', t, 80, 170, 800, 110, 48, theme, { valign: 'bottom' }));
    els.push(text('body', content.subtitle || '', 80, 300, 800, 80, 24, theme));
  } else if (layoutId === 'two') {
    els.push(text('title', t, 60, 36, 840, 80, 36, theme));
    els.push(shape('accent', 60, 118, 120, 5, theme.accent));
    const all = content.bullets || [];
    const half = Math.ceil(all.length / 2);
    els.push(text('body', (content.bullets2 ? content.bullets : all.slice(0, half)).join('\n'), 60, 150, 410, 340, 22, theme, { bullets: true }));
    els.push(text('body', (content.bullets2 || all.slice(half)).join('\n'), 490, 150, 410, 340, 22, theme, { bullets: true }));
  } else if (layoutId === 'image') {
    els.push(text('title', t, 60, 36, 840, 80, 36, theme));
    els.push(shape('accent', 60, 118, 120, 5, theme.accent));
    els.push(text('body', bullets, 60, 150, 440, 340, 22, theme, { bullets: true }));
    els.push({ id: uid(), type: 'image', role: 'image', x: 540, y: 150, w: 360, h: 340, src: '', prompt: content.imagePrompt || t });
  } else if (layoutId === 'blank') {
    // nothing
  } else {
    els.push(text('title', t, 60, 36, 840, 80, 36, theme));
    els.push(shape('accent', 60, 118, 120, 5, theme.accent));
    els.push(text('body', bullets, 60, 150, 840, 340, 24, theme, { bullets: true }));
  }
  return { id: uid(), layout: layoutId, bg: theme.bg, notes: content.notes || '', elements: els };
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
    s.bg = theme.bg;
    for (const e of s.elements) {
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
  const s = String(raw).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('The AI did not return a presentation.');
  const data = JSON.parse(s.slice(start, end + 1));
  if (!Array.isArray(data.slides) || !data.slides.length) throw new Error('The AI returned no slides.');
  return {
    title: String(data.title || data.slides[0].title || 'Presentation'),
    slides: data.slides.map((x) => ({
      title: String(x.title || ''),
      bullets: (Array.isArray(x.bullets) ? x.bullets : String(x.bullets || '').split('\n')).map(String).filter(Boolean).slice(0, 8),
      notes: String(x.notes || ''),
      imagePrompt: String(x.imagePrompt || '')
    }))
  };
}

// Turns the AI outline into a designed deck: a title slide, then varied layouts.
export function deckFromOutline(outline, themeId) {
  const theme = themeById(themeId);
  const slides = [buildSlide('title', { title: outline.title, subtitle: '' }, theme)];
  outline.slides.forEach((s, i) => {
    let layout = 'content';
    if (s.imagePrompt && i % 2 === 0) layout = 'image';
    else if (s.bullets.length >= 6) layout = 'two';
    slides.push(buildSlide(layout, s, theme));
  });
  return { theme: themeId, slides };
}
