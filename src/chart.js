// Nilce Office: simple charts (bars, lines, pie) drawn on a canvas and inserted as pictures.
(function () {
  const $ = (s) => document.querySelector(s);
  const COLORS = ['#5b4bff', '#1f9d55', '#e3572b', '#2b6be6', '#d4a017', '#c0338f', '#16a2b8'];
  const cv = $('#ch-canvas');

  function parse(text) {
    const rows = text.split(/\r?\n/).map((l) => l.split(/[,;\t]/).map((c) => c.trim())).filter((r) => r.length > 1 || (r[0] && r[0].length));
    if (rows.length < 2) return null;
    const names = rows[0].slice(1);
    const labels = []; const series = names.map(() => []);
    rows.slice(1).forEach((r) => { labels.push(r[0]); names.forEach((_, i) => series[i].push(parseFloat(String(r[i + 1]).replace(',', '.')) || 0)); });
    return { names, labels, series };
  }

  function draw(canvas, type, title, data) {
    const c = canvas.getContext('2d'); const W = canvas.width; const H = canvas.height;
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#222'; c.font = 'bold 18px Segoe UI, Arial'; c.textAlign = 'center';
    c.fillText(title || '', W / 2, 26);
    if (!data) { c.font = '14px Segoe UI, Arial'; c.fillStyle = '#888'; c.fillText('Write at least a header row and one data row.', W / 2, H / 2); return; }
    const { names, labels, series } = data;
    c.font = '12px Segoe UI, Arial';
    const legendY = H - 12;
    if (type === 'pie') {
      const vals = series[0].map((v) => Math.max(0, v)); const total = vals.reduce((a, b) => a + b, 0) || 1;
      const cx = W * 0.38; const cy = H / 2 + 8; const r = Math.min(H / 2 - 44, W * 0.3);
      let a = -Math.PI / 2;
      vals.forEach((v, i) => { const d = (v / total) * Math.PI * 2; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, a, a + d); c.closePath(); c.fillStyle = COLORS[i % COLORS.length]; c.fill(); a += d; });
      c.textAlign = 'left';
      labels.forEach((l, i) => { const y = 60 + i * 22; c.fillStyle = COLORS[i % COLORS.length]; c.fillRect(W * 0.68, y - 10, 12, 12); c.fillStyle = '#222'; c.fillText(`${l} (${Math.round((vals[i] / total) * 100)}%)`, W * 0.68 + 18, y); });
      return;
    }
    const left = 52; const right = W - 20; const top = 44; const bottom = H - 56;
    const max = Math.max(1, ...series.flat()); const step = Math.pow(10, Math.floor(Math.log10(max))); const top10 = Math.ceil(max / step) * step;
    c.strokeStyle = '#ddd'; c.fillStyle = '#666'; c.textAlign = 'right';
    for (let i = 0; i <= 5; i++) { const y = bottom - ((bottom - top) * i) / 5; c.beginPath(); c.moveTo(left, y); c.lineTo(right, y); c.stroke(); c.fillText(String(Math.round((top10 * i) / 5 * 100) / 100), left - 6, y + 4); }
    const n = labels.length; const slot = (right - left) / n;
    c.textAlign = 'center';
    labels.forEach((l, i) => { c.fillStyle = '#444'; c.fillText(l.slice(0, 12), left + slot * (i + 0.5), bottom + 16); });
    series.forEach((vals, s) => {
      const col = COLORS[s % COLORS.length];
      if (type === 'bar') {
        const bw = (slot * 0.7) / series.length;
        vals.forEach((v, i) => { const h = ((bottom - top) * v) / top10; c.fillStyle = col; c.fillRect(left + slot * i + slot * 0.15 + bw * s, bottom - h, bw - 2, h); });
      } else {
        c.strokeStyle = col; c.lineWidth = 3; c.beginPath();
        vals.forEach((v, i) => { const x = left + slot * (i + 0.5); const y = bottom - ((bottom - top) * v) / top10; if (i) c.lineTo(x, y); else c.moveTo(x, y); });
        c.stroke(); c.lineWidth = 1; c.fillStyle = col;
        vals.forEach((v, i) => { const x = left + slot * (i + 0.5); const y = bottom - ((bottom - top) * v) / top10; c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill(); });
      }
    });
    c.textAlign = 'left'; let x = left;
    names.forEach((nm, i) => { c.fillStyle = COLORS[i % COLORS.length]; c.fillRect(x, legendY - 10, 12, 12); c.fillStyle = '#222'; c.fillText(nm, x + 16, legendY); x += 30 + c.measureText(nm).width; });
  }
  const refresh = () => draw(cv, $('#ch-type').value, $('#ch-title').value, parse($('#ch-data').value));
  ['#ch-type', '#ch-title', '#ch-data'].forEach((id) => $(id).addEventListener('input', refresh));

  let cb = null;
  window.openChart = (fn) => { cb = fn; $('#chart-modal').hidden = false; refresh(); };
  $('#ch-cancel').addEventListener('click', () => { $('#chart-modal').hidden = true; });
  $('#ch-ok').addEventListener('click', () => {
    refresh();
    const src = cv.toDataURL('image/png');
    $('#chart-modal').hidden = true;
    if (cb) cb(src);
  });
  window.nilceDrawChart = draw; window.nilceParseChart = parse;

  $('#insert-chart').addEventListener('click', () => {
    const ed = $('#editor');
    const sel = getSelection();
    const range = sel.rangeCount && ed.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
    window.openChart((src) => {
      ed.focus();
      if (range) { sel.removeAllRanges(); sel.addRange(range); }
      document.execCommand('insertHTML', false, `<p><img src="${src}" alt="Chart" width="560" height="315"></p>`);
    });
  });
})();
