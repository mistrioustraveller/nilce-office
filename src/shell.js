// Nilce Office: app shell (menus, theme, home screen, AI panel toggle, zoom, toasts).
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  // ---------- Popover menus ----------
  function closeMenus(except) {
    $$('.menu').forEach((m) => { if (m !== except) m.hidden = true; });
  }
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-menu]');
    if (trigger) {
      const menu = document.getElementById(trigger.dataset.menu);
      const open = menu.hidden;
      closeMenus();
      menu.hidden = !open;
      return;
    }
    const inMenu = e.target.closest('.menu');
    if (inMenu && inMenu.classList.contains('list') && e.target.closest('button')) { inMenu.hidden = true; return; }
    if (inMenu && e.target.closest('#insert-table, #insert-link')) { inMenu.hidden = true; return; }
    if (!inMenu) closeMenus();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenus(); $('#ctx-menu').hidden = true; } });
  // Keep the editor selection when using popover buttons.
  $$('.menu button, .top-actions .tb').forEach((b) => b.addEventListener('mousedown', (e) => { if (!e.target.closest('input,select')) e.preventDefault(); }));

  // ---------- View links ("More" menu) ----------
  $$('[data-view-link]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.viewLink)));

  // ---------- Theme ----------
  function applyTheme(t) { document.documentElement.dataset.theme = t; }
  const stored = localStorage.getItem('nilce-theme');
  applyTheme(stored || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  $('#theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('nilce-theme', next);
    applyTheme(next);
  });

  // ---------- AI panel toggle ----------
  if (localStorage.getItem('nilce-ai-hidden') === '1') document.body.classList.add('ai-hidden');
  $('#ai-toggle').addEventListener('click', () => {
    document.body.classList.toggle('ai-hidden');
    localStorage.setItem('nilce-ai-hidden', document.body.classList.contains('ai-hidden') ? '1' : '0');
    setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
  });

  // ---------- Docs zoom ----------
  const zoom = $('#doc-zoom');
  zoom.addEventListener('input', () => {
    $('#editor').style.zoom = zoom.value / 100;
    $('#doc-zoom-label').textContent = `${zoom.value}%`;
  });

  // ---------- Home ----------
  $('#home-new-doc').addEventListener('click', () => $('#suite-new-doc').click());
  $('#home-new-sheet').addEventListener('click', () => $('#suite-new-sheet').click());
  $('#home-new-slides').addEventListener('click', () => $('#suite-new-slides').click());
  $('#home-open').addEventListener('click', () => $('#suite-open').click());
  $('#home-ai-create').addEventListener('click', () => {
    const topic = $('#home-ai-topic').value.trim();
    if (!topic) { $('#home-ai-topic').focus(); return; }
    showView('slides');
    setTimeout(() => {
      $('#slides-ai-topic').value = topic;
      $('#slides-ai-create').click();
    }, 150);
  });
  const KIND_ICON = { docx: 'doc', doc: 'doc', odt: 'doc', txt: 'doc', md: 'doc', html: 'doc', rtf: 'doc', xlsx: 'sheet', csv: 'sheet', tsv: 'sheet', pptx: 'slide', pdf: 'pdf' };
  async function renderRecent() {
    const box = $('#home-recent');
    let list = [];
    try { list = (await window.nilce.recentFiles()) || []; } catch (_) {}
    if (!list.length) { box.innerHTML = '<p class="hint">Files you open or save will appear here.</p>'; return; }
    box.innerHTML = '';
    list.slice(0, 8).forEach((f) => {
      const p = f.file;
      const name = f.name;
      const ext = (name.split('.').pop() || '').toLowerCase();
      const b = document.createElement('button');
      b.className = 'recent-item';
      b.innerHTML = `<svg class="ic"><use href="#i-${KIND_ICON[ext] || 'doc'}"/></svg><span class="r-name"></span><span class="r-path"></span>`;
      b.querySelector('.r-name').textContent = name;
      b.querySelector('.r-path').textContent = p.slice(0, p.length - name.length);
      b.addEventListener('click', async () => {
        const doc = await window.nilce.openPath(p);
        if (doc) openInSuite(doc);
      });
      box.appendChild(b);
    });
  }
  window.renderRecent = renderRecent;
  renderRecent();
  new MutationObserver(() => { if (document.body.dataset.view === 'home') renderRecent(); })
    .observe(document.body, { attributes: true, attributeFilter: ['data-view'] });

  // ---------- Toast ----------
  window.toast = function (msg, ms = 3000) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(t._t);
    t._t = setTimeout(() => { t.hidden = true; }, ms);
  };

  // Slides stage must refit when the AI panel or window changes.
  window.addEventListener('resize', () => {});
})();
document.getElementById('variants-close').addEventListener('click', () => { document.getElementById('variants-modal').hidden = true; });
