// Nilce Office: keyboard shortcuts and the shortcuts help.
(function () {
  const $ = (s) => document.querySelector(s);
  const view = () => document.body.dataset.view;
  const click = (sel) => { const b = $(sel); if (b) b.click(); };
  const exec = (c, v) => { $('#editor').focus(); document.execCommand(c, false, v); };

  const LIST = [
    ['General', [['Ctrl+N', 'New file'], ['Ctrl+O', 'Open'], ['Ctrl+S', 'Save'], ['Ctrl+Shift+S', 'Save as'], ['Ctrl+P', 'Print'],
      ['Alt+1 / 2 / 3 / 4 / 5', 'Home / Docs / Sheets / Slides / PDF'], ['Ctrl+Shift+A', 'Show or hide the AI panel'], ['Ctrl+Shift+E', 'Share, sign or email'], ['Ctrl+Shift+D', 'Dark / light theme'], ['F1 or Ctrl+/', 'This help'], ['Esc', 'Close menus']]],
    ['Documents', [['Ctrl+B / I / U', 'Bold / italic / underline'], ['Ctrl+E / L / R / J', 'Center / left / right / justify'], ['Ctrl+Alt+1 / 2 / 3', 'Heading 1 / 2 / 3'], ['Ctrl+Alt+0', 'Normal text'],
      ['Ctrl+Shift+7 / 8', 'Numbered / bulleted list'], ['Ctrl+K', 'Insert link'], ['Ctrl+F', 'Find and replace'], ['Ctrl+Enter', 'Page break'], ['Ctrl+\\', 'Clear formatting'],
      ['Ctrl+Z / Y', 'Undo / redo'], ['Alt+P', 'Page layout'], ['Ctrl+Alt+C', 'Insert chart'], ['Ctrl+Shift+F', 'Fix grammar with AI'], ['Ctrl+Shift+T', 'Translate with AI'], ['Right click', 'Picture, table and text menu']]],
    ['Presentations', [['F5', 'Start the presentation'], ['Ctrl+M', 'New slide'], ['Ctrl+D', 'Duplicate element (or slide)'], ['Arrows', 'Move the selected element (Shift = bigger steps)'],
      ['PageUp / PageDown', 'Previous / next slide'], ['Delete', 'Delete the selected element'], ['Ctrl+Z / Y', 'Undo / redo'], ['Double click', 'Edit text']]]
  ];
  const box = $('#keys-list');
  LIST.forEach(([t, rows]) => {
    const h = document.createElement('h3'); h.textContent = t; box.appendChild(h);
    rows.forEach(([k, d]) => { const r = document.createElement('div'); r.innerHTML = '<span></span><kbd></kbd>'; r.firstChild.textContent = d; r.lastChild.textContent = k; box.appendChild(r); });
  });
  const open = () => { $('#keys-modal').hidden = false; };
  $('#more-keys').addEventListener('click', open);
  $('#keys-close').addEventListener('click', () => { $('#keys-modal').hidden = true; });
  window.openShortcuts = open;

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
    if (e.key === 'Escape') { document.querySelectorAll('.modal').forEach((m) => { if (m.id !== 'slides-present') m.hidden = true; }); return; }
    if (e.key === 'F1' || (mod && e.key === '/')) { e.preventDefault(); open(); return; }
    if (e.altKey && !mod && ['1', '2', '3', '4', '5'].includes(e.key)) { e.preventDefault(); showView(['home', 'docs', 'sheets', 'slides', 'pdf'][+e.key - 1]); return; }
    if (e.key === 'F5' && view() === 'slides') { e.preventDefault(); click('#slides-present-btn'); return; }
    if (!mod && !(e.altKey && k === 'p')) return;
    if (e.altKey && !mod && k === 'p' && view() === 'docs') { e.preventDefault(); click('#page-setup'); return; }
    if (mod && e.shiftKey && k === 'a') { e.preventDefault(); click('#ai-toggle'); return; }
    if (mod && e.shiftKey && k === 'e') { e.preventDefault(); click('#suite-share'); return; }
    if (mod && e.shiftKey && k === 'd') { e.preventDefault(); click('#theme-toggle'); return; }
    if (view() !== 'docs') return;
    const inField = e.target.closest && e.target.closest('input, textarea, select');
    if (inField) return;
    const run = (fn) => { e.preventDefault(); fn(); };
    if (mod && e.altKey && ['1', '2', '3'].includes(e.key)) run(() => exec('formatBlock', `h${e.key}`));
    else if (mod && e.altKey && e.key === '0') run(() => exec('formatBlock', 'p'));
    else if (mod && e.altKey && k === 'c') run(() => click('#insert-chart'));
    else if (mod && !e.shiftKey && k === 'e') run(() => exec('justifyCenter'));
    else if (mod && !e.shiftKey && k === 'l') run(() => exec('justifyLeft'));
    else if (mod && !e.shiftKey && k === 'r') run(() => exec('justifyRight'));
    else if (mod && !e.shiftKey && k === 'j') run(() => exec('justifyFull'));
    else if (mod && e.shiftKey && (e.key === '&' || e.key === '7')) run(() => exec('insertOrderedList'));
    else if (mod && e.shiftKey && (e.key === '*' || e.key === '8')) run(() => exec('insertUnorderedList'));
    else if (mod && k === 'k') run(() => { click('[data-menu="menu-link"]'); setTimeout(() => $('#link-url').focus(), 30); });
    else if (mod && e.key === '\\') run(() => exec('removeFormat'));
    else if (mod && e.key === 'Enter') run(() => click('#insert-pagebreak'));
    else if (mod && e.shiftKey && k === 'f') run(() => click('.ai-btn[data-ai="fix"]'));
    else if (mod && e.shiftKey && k === 't') run(() => click('.ai-btn[data-ai="translate"]'));
  });
})();
