// Nilce Docs: page layout (paper, margins, header/footer, page numbers).
(function () {
  const $ = (s) => document.querySelector(s);
  const SIZES = { letter: [8.5, 11], a4: [8.27, 11.69], legal: [8.5, 14] };
  const DEFAULT = { size: 'letter', orient: 'portrait', mt: 2.54, mb: 2.54, ml: 2.54, mr: 2.54, header: '', footer: '', number: false };
  let page = Object.assign({}, DEFAULT, JSON.parse(localStorage.getItem('nilce-page') || '{}'));
  const editor = $('#editor');

  function apply() {
    let [w, h] = SIZES[page.size] || SIZES.letter;
    if (page.orient === 'landscape') [w, h] = [h, w];
    const cm = 96 / 2.54;
    editor.style.maxWidth = `${Math.round(w * 96)}px`;
    editor.style.minHeight = `${Math.round(h * 96)}px`;
    editor.style.padding = `${Math.round(page.mt * cm)}px ${Math.round(page.mr * cm)}px ${Math.round(page.mb * cm)}px ${Math.round(page.ml * cm)}px`;
    editor.dataset.header = page.header;
    editor.dataset.footer = (page.footer + (page.number ? (page.footer ? '   |   ' : '') + 'Page 1' : '')).trim();
    editor.classList.toggle('has-header', !!page.header);
    editor.classList.toggle('has-footer', !!editor.dataset.footer);
    localStorage.setItem('nilce-page', JSON.stringify(page));
  }
  function fill() {
    $('#pg-size').value = page.size; $('#pg-orient').value = page.orient;
    $('#pg-mt').value = page.mt; $('#pg-mb').value = page.mb; $('#pg-ml').value = page.ml; $('#pg-mr').value = page.mr;
    $('#pg-header').value = page.header; $('#pg-footer').value = page.footer; $('#pg-number').checked = page.number;
  }
  $('#page-setup').addEventListener('click', () => { fill(); $('#page-modal').hidden = false; });
  $('#pg-cancel').addEventListener('click', () => { $('#page-modal').hidden = true; });
  $('#pg-ok').addEventListener('click', () => {
    const num = (id, d) => Math.min(6, Math.max(0.5, parseFloat($(id).value) || d));
    page = { size: $('#pg-size').value, orient: $('#pg-orient').value, mt: num('#pg-mt', 2.54), mb: num('#pg-mb', 2.54), ml: num('#pg-ml', 2.54), mr: num('#pg-mr', 2.54),
      header: $('#pg-header').value.trim(), footer: $('#pg-footer').value.trim(), number: $('#pg-number').checked };
    apply();
    $('#page-modal').hidden = true;
  });
  apply();

  // HTML handed to the main process (docx, PDF, print, share) carries the page layout in a leading marker.
  window.withPage = (html) => `<div data-nilce-page="${encodeURIComponent(JSON.stringify(page))}"></div>${html}`;
})();
