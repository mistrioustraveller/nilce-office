// Nilce Office: electronic signature (draw, type or image), placed in documents and on PDFs.
(function () {
  const $ = (s) => document.querySelector(s);
  const FONTS = ['Segoe Script', 'Brush Script MT', 'Lucida Handwriting', 'cursive'];
  let tab = 'draw';
  let imageData = null;
  let resolver = null;
  const cv = $('#sig-canvas');
  const ctx = cv.getContext('2d');
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  let drawing = false; let inked = false;

  function clearCanvas() { ctx.clearRect(0, 0, cv.width, cv.height); inked = false; }
  function pos(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)]; }
  cv.addEventListener('pointerdown', (e) => { drawing = true; cv.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx.strokeStyle = '#10205a'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.1, y + 0.1); ctx.stroke(); inked = true; });
  cv.addEventListener('pointermove', (e) => { if (!drawing) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); });
  cv.addEventListener('pointerup', () => { drawing = false; });
  $('#sig-clear').addEventListener('click', clearCanvas);

  function setTab(t) {
    tab = t;
    ['draw', 'type', 'image'].forEach((n) => { $(`#sig-pane-${n}`).hidden = n !== t; $(`#sig-tab-${n}`).classList.toggle('active', n === t); });
    if (t === 'type') renderTyped();
  }
  ['draw', 'type', 'image'].forEach((n) => $(`#sig-tab-${n}`).addEventListener('click', () => setTab(n)));

  const typed = $('#sig-typed-canvas');
  function renderTyped() {
    const c = typed.getContext('2d');
    c.clearRect(0, 0, typed.width, typed.height);
    const text = $('#sig-text').value || '';
    c.fillStyle = '#10205a';
    c.font = `64px "${$('#sig-font').value}", cursive`;
    c.textBaseline = 'middle';
    c.fillText(text, 20, typed.height / 2, typed.width - 40);
  }
  $('#sig-text').addEventListener('input', renderTyped);
  $('#sig-font').addEventListener('change', renderTyped);
  $('#sig-font').innerHTML = FONTS.map((f) => `<option value="${f}" style="font-family:'${f}'">${f === 'cursive' ? 'Cursive' : f}</option>`).join('');

  $('#sig-file').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => { imageData = r.result; $('#sig-img-preview').src = imageData; $('#sig-img-preview').hidden = false; };
    r.readAsDataURL(f);
  });

  // Crops transparent margins and returns a PNG data URL.
  function trim(canvas) {
    const w = canvas.width; const h = canvas.height;
    const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    let x0 = w; let y0 = h; let x1 = 0; let y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0 || y1 <= y0) return null;
    const pad = 6;
    const out = document.createElement('canvas');
    out.width = x1 - x0 + pad * 2; out.height = y1 - y0 + pad * 2;
    out.getContext('2d').drawImage(canvas, x0, y0, x1 - x0, y1 - y0, pad, pad, x1 - x0, y1 - y0);
    return out.toDataURL('image/png');
  }
  function imageToPng(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 600 / img.width);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
        // Make a white scan background transparent.
        const id = x.getImageData(0, 0, c.width, c.height); const d = id.data;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) d[i + 3] = 0;
        x.putImageData(id, 0, 0);
        resolve(trim(c) || c.toDataURL('image/png'));
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function finish(value) { $('#sig-modal').hidden = true; if (resolver) resolver(value); resolver = null; }
  $('#sig-cancel').addEventListener('click', () => finish(null));
  $('#sig-ok').addEventListener('click', async () => {
    let png = null;
    if (tab === 'draw') png = inked ? trim(cv) : null;
    else if (tab === 'type') png = $('#sig-text').value.trim() ? trim(typed) : null;
    else if (imageData) png = await imageToPng(imageData);
    if (!png) { $('#sig-error').textContent = 'Create your signature first.'; return; }
    if ($('#sig-save').checked) localStorage.setItem('nilce-signature', png);
    finish(png);
  });
  $('#sig-saved-use').addEventListener('click', () => finish(localStorage.getItem('nilce-signature')));
  $('#sig-saved-forget').addEventListener('click', () => { localStorage.removeItem('nilce-signature'); $('#sig-saved').hidden = true; });

  // Resolves with a PNG data URL, or null when cancelled.
  window.getSignature = function () {
    clearCanvas(); imageData = null; $('#sig-img-preview').hidden = true; $('#sig-error').textContent = '';
    const saved = localStorage.getItem('nilce-signature');
    $('#sig-saved').hidden = !saved;
    if (saved) $('#sig-saved-img').src = saved;
    setTab('draw');
    $('#sig-modal').hidden = false;
    return new Promise((r) => { resolver = r; });
  };

  // ---- Documents: place the signature at the cursor, with the date ----
  const editor = $('#editor');
  function dateText() { return new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }); }
  $('#insert-signature').addEventListener('click', async () => {
    const sel = getSelection();
    const range = sel.rangeCount && editor.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
    const png = await window.getSignature();
    if (!png) return;
    const name = ($('#share-signer') && $('#share-signer').value) || '';
    editor.focus();
    if (range) { sel.removeAllRanges(); sel.addRange(range); }
    else { const r = document.createRange(); r.selectNodeContents(editor); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
    document.execCommand('insertHTML', false, `<p><img src="${png}" alt="Signature" height="60"><br>${name ? `${name.replace(/</g, '&lt;')} - ` : ''}${dateText()}</p>`);
  });

  // ---- PDFs: sign any PDF file and save the result ----
  $('#more-signpdf').addEventListener('click', async () => {
    const file = await window.nilce.openBinary({ name: 'PDF', extensions: ['pdf'] });
    if (!file) return;
    window.__signPdfFile = file;
    $('#signpdf-file').textContent = file.name;
    $('#signpdf-status').textContent = '';
    const s = await window.nilce.getSettings();
    $('#signpdf-name').value = s.signerName || '';
    $('#signpdf-modal').hidden = false;
  });
  $('#signpdf-cancel').addEventListener('click', () => { $('#signpdf-modal').hidden = true; });
  $('#signpdf-ok').addEventListener('click', async () => {
    const st = $('#signpdf-status'); const file = window.__signPdfFile;
    const png = await (async () => { $('#signpdf-modal').hidden = true; return window.getSignature(); })();
    if (!png) { $('#signpdf-modal').hidden = false; return; }
    const name = $('#signpdf-name').value.trim();
    const res = await window.nilce.esignPdf({
      bytes: file.data, png: png.split(',')[1], pages: $('#signpdf-pages').value === 'number' ? ($('#signpdf-pagenum').value || '1') : $('#signpdf-pages').value,
      position: $('#signpdf-pos').value, date: $('#signpdf-date').checked, name, digital: $('#signpdf-digital').checked
    });
    if (!res.ok) { $('#signpdf-modal').hidden = false; st.className = 'hint error'; st.textContent = res.error; return; }
    if (name) window.nilce.setSettings({ signerName: name });
    const saved = await window.nilce.saveBinary({ data: res.data, file: file.file.replace(/\.pdf$/i, '-signed.pdf'), ext: 'pdf', label: 'PDF', forceDialog: true });
    if (saved && window.toast) window.toast(`Signed PDF saved: ${saved.name}`, 5000);
  });
  $('#signpdf-pages').addEventListener('change', () => { $('#signpdf-pagenum').hidden = $('#signpdf-pages').value !== 'number'; });
})();
