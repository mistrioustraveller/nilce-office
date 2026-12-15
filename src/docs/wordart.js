// WordArt: styled text drawn on a canvas and inserted as a picture, so it looks the
// same in Nilce Docs, in PDF and in Word.
export const WORDART_STYLES = [
  { id: 'sunset', name: 'Sunset', font: '900 80px Impact, "Arial Black", sans-serif', fill: ['#ff9a00', '#ff2d55'], stroke: '#7a1030', strokeWidth: 4, shadow: ['rgba(0,0,0,.35)', 6, 4, 4] },
  { id: 'ocean', name: 'Ocean', font: '900 80px "Arial Black", Impact, sans-serif', fill: ['#00c6ff', '#0050d5'], stroke: '#002a70', strokeWidth: 4, shadow: ['rgba(0,0,60,.4)', 8, 4, 5] },
  { id: 'gold', name: 'Gold', font: 'bold italic 80px Georgia, serif', fill: ['#fff3a0', '#d4a017', '#8a6410'], stroke: '#5c420a', strokeWidth: 3, shadow: ['rgba(0,0,0,.35)', 5, 3, 3] },
  { id: 'neon', name: 'Neon', font: 'bold 80px "Segoe UI", Arial, sans-serif', fill: ['#ffffff'], stroke: '#ff00e6', strokeWidth: 3, shadow: ['#ff00e6', 22, 0, 0] },
  { id: 'outline', name: 'Outline', font: '900 80px Impact, "Arial Black", sans-serif', fill: null, stroke: '#1d1d27', strokeWidth: 3, shadow: null },
  { id: 'forest', name: 'Forest', font: 'bold 80px "Trebuchet MS", sans-serif', fill: ['#b7f06a', '#1f9d55'], stroke: '#0b4a27', strokeWidth: 4, shadow: ['rgba(0,0,0,.3)', 5, 3, 3] },
  { id: 'purple', name: 'Royal', font: 'bold 80px "Palatino Linotype", Georgia, serif', fill: ['#d9b3ff', '#5b2bd6'], stroke: '#2a0f6e', strokeWidth: 3, shadow: ['rgba(40,0,90,.4)', 6, 3, 4] },
  { id: 'mono', name: 'Classic', font: 'bold 80px Georgia, serif', fill: ['#333333', '#000000'], stroke: null, strokeWidth: 0, shadow: ['rgba(0,0,0,.25)', 4, 3, 3] }
];

export function drawWordArt(canvas, text, styleId, scale = 1) {
  const st = WORDART_STYLES.find((s) => s.id === styleId) || WORDART_STYLES[0];
  const pad = 36;
  const ctx = canvas.getContext('2d');
  ctx.font = st.font;
  const lines = text.split('\n');
  const size = parseInt(/(\d+)px/.exec(st.font)[1], 10);
  const lineH = size * 1.2;
  const w = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + pad * 2;
  const h = Math.ceil(lineH * lines.length) + pad * 2;
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  ctx.scale(scale, scale);
  ctx.font = st.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  lines.forEach((line, i) => {
    const x = w / 2;
    const y = pad + lineH * i + lineH / 2;
    if (st.shadow) {
      ctx.shadowColor = st.shadow[0]; ctx.shadowBlur = st.shadow[1]; ctx.shadowOffsetX = st.shadow[2]; ctx.shadowOffsetY = st.shadow[3];
    }
    if (st.fill) {
      const g = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
      st.fill.forEach((c, k) => g.addColorStop(st.fill.length === 1 ? 0 : k / (st.fill.length - 1), c));
      ctx.fillStyle = g;
      ctx.fillText(line, x, y);
    }
    ctx.shadowColor = 'transparent';
    if (st.stroke) { ctx.lineWidth = st.strokeWidth; ctx.strokeStyle = st.stroke; ctx.strokeText(line, x, y); }
  });
  return { width: w, height: h };
}

// Returns an <img> HTML string sized for the page.
export function wordArtHtml(text, styleId) {
  const canvas = document.createElement('canvas');
  const { width, height } = drawWordArt(canvas, text, styleId, 2);
  const shown = Math.min(width * 0.6, 560);
  const ratio = shown / width;
  const alt = text.replace(/"/g, '&quot;').replace(/\n/g, ' ');
  return `<img src="${canvas.toDataURL('image/png')}" alt="WordArt: ${alt}" width="${Math.round(shown)}" height="${Math.round(height * ratio)}">`;
}
