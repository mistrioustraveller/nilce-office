// Nilce Office: right-click menus (generic menu, Docs text/picture/table menus).
(function () {
  const $ = (s) => document.querySelector(s);
  const menu = $('#ctx-menu');

  window.showCtx = function (x, y, items) {
    menu.innerHTML = '';
    items.forEach((it) => {
      if (it === 'sep') { menu.appendChild(document.createElement('hr')); return; }
      if (it.title) { const t = document.createElement('div'); t.className = 'ctx-title'; t.textContent = it.title; menu.appendChild(t); return; }
      const b = document.createElement('button');
      if (it.danger) b.className = 'danger';
      b.innerHTML = `<svg class="ic"><use href="#i-${it.icon || 'check'}"/></svg><span></span>`;
      b.querySelector('span').textContent = it.label;
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => { menu.hidden = true; it.run(); });
      menu.appendChild(b);
    });
    menu.hidden = false;
    const r = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(x, innerWidth - r.width - 6))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, innerHeight - r.height - 6))}px`;
  };
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('#ctx-menu')) menu.hidden = true; });
  window.addEventListener('blur', () => { menu.hidden = true; });
  document.addEventListener('scroll', () => { menu.hidden = true; }, true);

  // Small text prompt (window.prompt is not available in Electron).
  window.askText = function (title, value) {
    return new Promise((resolve) => {
      const m = document.createElement('div');
      m.className = 'modal';
      m.innerHTML = '<div class="modal-card"><h2></h2><input type="text"><div class="modal-actions"><button class="primary ok">Accept</button><button class="no">Cancel</button></div></div>';
      m.querySelector('h2').textContent = title;
      const input = m.querySelector('input');
      input.value = value || '';
      const done = (v) => { m.remove(); resolve(v); };
      m.querySelector('.ok').onclick = () => done(input.value);
      m.querySelector('.no').onclick = () => done(null);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value); if (e.key === 'Escape') done(null); });
      document.body.appendChild(m);
      input.focus(); input.select();
    });
  };

  // ---------- Docs ----------
  const editor = $('#editor');
  const exec = (c, v) => { editor.focus(); document.execCommand(c, false, v); };
  const CONTENT_W = 648;

  function blockOf(img) {
    let p = img.parentElement;
    if (p === editor) { const w = document.createElement('p'); img.replaceWith(w); w.appendChild(img); p = w; }
    return p;
  }
  function setImgWidth(img, px) {
    const ratio = img.naturalHeight && img.naturalWidth ? img.naturalHeight / img.naturalWidth : (img.height / img.width) || 1;
    const w = Math.max(24, Math.round(px));
    img.setAttribute('width', w);
    img.setAttribute('height', Math.round(w * ratio));
    img.style.width = `${w}px`; img.style.height = 'auto';
  }
  function touch() { editor.dispatchEvent(new Event('input', { bubbles: true })); }

  function imageItems(img) {
    const natural = img.naturalWidth || img.width;
    const pct = (p) => ({ label: `Size ${p}% of page width`, icon: 'image', run: () => { setImgWidth(img, CONTENT_W * p / 100); touch(); } });
    return [
      { title: 'Picture' },
      pct(25), pct(50), pct(75), pct(100),
      { label: 'Original size', icon: 'rotate', run: () => { setImgWidth(img, Math.min(natural, CONTENT_W)); touch(); } },
      'sep',
      { label: 'Align left', icon: 'alignleft', run: () => { blockOf(img).style.textAlign = 'left'; touch(); } },
      { label: 'Center', icon: 'aligncenter', run: () => { blockOf(img).style.textAlign = 'center'; touch(); } },
      { label: 'Align right', icon: 'alignright', run: () => { blockOf(img).style.textAlign = 'right'; touch(); } },
      'sep',
      { label: 'Alternative text...', icon: 'text', run: async () => { const v = await window.askText('Alternative text (describes the picture)', img.alt); if (v !== null) { img.alt = v; touch(); } } },
      { label: 'Replace picture...', icon: 'image', run: () => {
        const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*';
        input.onchange = () => { const f = input.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { img.src = r.result; touch(); }; r.readAsDataURL(f); };
        input.click();
      } },
      { label: 'Flip horizontally', icon: 'fliph', run: () => { img.style.transform = img.style.transform.includes('scaleX(-1)') ? '' : 'scaleX(-1)'; touch(); } },
      { label: 'Rounded corners', icon: 'rect', run: () => { img.style.borderRadius = img.style.borderRadius ? '' : '16px'; touch(); } },
      { label: 'Border', icon: 'rect', run: () => { img.style.border = img.style.border ? '' : '2px solid #333'; touch(); } },
      { label: 'Copy picture', icon: 'copy', run: () => { const r = document.createRange(); r.selectNode(img); const s = getSelection(); s.removeAllRanges(); s.addRange(r); exec('copy'); } },
      'sep',
      { label: 'Delete picture', icon: 'trash', danger: true, run: () => { img.remove(); touch(); } }
    ];
  }

  function tableItems(cell) {
    const row = cell.parentElement; const table = cell.closest('table');
    const idx = Array.from(row.children).indexOf(cell);
    const mkRow = () => { const r = document.createElement('tr'); for (let i = 0; i < row.children.length; i++) r.innerHTML += '<td><br></td>'; return r; };
    return [
      { title: 'Table' },
      { label: 'Insert row above', icon: 'plus', run: () => { row.before(mkRow()); touch(); } },
      { label: 'Insert row below', icon: 'plus', run: () => { row.after(mkRow()); touch(); } },
      { label: 'Insert column left', icon: 'plus', run: () => { table.querySelectorAll('tr').forEach((r) => { const c = document.createElement('td'); c.innerHTML = '<br>'; r.insertBefore(c, r.children[idx]); }); touch(); } },
      { label: 'Insert column right', icon: 'plus', run: () => { table.querySelectorAll('tr').forEach((r) => { const c = document.createElement('td'); c.innerHTML = '<br>'; r.insertBefore(c, r.children[idx + 1] || null); }); touch(); } },
      { label: 'Delete row', icon: 'trash', run: () => { if (table.rows.length <= 1) table.remove(); else row.remove(); touch(); } },
      { label: 'Delete column', icon: 'trash', run: () => { if (row.children.length <= 1) table.remove(); else table.querySelectorAll('tr').forEach((r) => r.children[idx] && r.children[idx].remove()); touch(); } },
      { label: 'Delete table', icon: 'trash', danger: true, run: () => { table.remove(); touch(); } }
    ];
  }

  editor.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const img = e.target.closest('img');
    const items = [];
    if (img) {
      items.push(...imageItems(img), 'sep');
    } else if (getSelection().isCollapsed) {
      // Put the caret where the user clicked so the menu acts there.
      const pos = document.caretPositionFromPoint ? document.caretPositionFromPoint(e.clientX, e.clientY) : null;
      if (pos) { const r = document.createRange(); r.setStart(pos.offsetNode, pos.offset); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    }
    const cell = e.target.closest('td, th');
    if (cell && !img) items.push(...tableItems(cell), 'sep');
    const hasSel = !getSelection().isCollapsed;
    items.push(
      { title: 'Edit' },
      { label: 'Cut', icon: 'clear', run: () => exec('cut') },
      { label: 'Copy', icon: 'copy', run: () => exec('copy') },
      { label: 'Paste', icon: 'down', run: () => exec('paste') },
      { label: 'Select all', icon: 'check', run: () => exec('selectAll') },
      'sep',
      { label: 'Bold', icon: 'bold', run: () => exec('bold') },
      { label: 'Italic', icon: 'italic', run: () => exec('italic') },
      { label: 'Underline', icon: 'underline', run: () => exec('underline') },
      { label: 'Remove link', icon: 'link', run: () => exec('unlink') },
      { label: 'Insert picture...', icon: 'image', run: () => $('#insert-image').click() },
      { label: 'Insert WordArt...', icon: 'wordart', run: () => $('#insert-wordart').click() },
      'sep',
      { label: hasSel ? 'Fix selection with AI' : 'Fix whole document with AI', icon: 'sparkle', run: () => document.querySelector('.ai-btn[data-ai="fix"]').click() },
      { label: hasSel ? 'Rewrite selection with AI' : 'Rewrite document with AI', icon: 'sparkle', run: () => document.querySelector('.ai-btn[data-ai="rewrite"]').click() },
      { label: 'Translate with AI', icon: 'sparkle', run: () => document.querySelector('.ai-btn[data-ai="translate"]').click() }
    );
    window.showCtx(e.clientX, e.clientY, items);
  });
})();
