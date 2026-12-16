// Nilce Office: free local AI setup (guided download with progress bar).
(function () {
  const mb = (n) => (n / 1048576 >= 1024 ? `${(n / 1073741824).toFixed(1)} GB` : `${Math.round(n / 1048576)} MB`);
  const mounts = new Set();
  let downloading = null;

  async function render(el) {
    const st = await window.nilce.aiSetupStatus();
    const any = st.models.some((m) => m.downloaded);
    el.className = 'aiset';
    el.innerHTML = '';
    const head = document.createElement('p');
    head.className = any ? 'badge-ok' : 'hint';
    head.textContent = any
      ? 'Lista: la IA gratuita está integrada y funciona sin internet.'
      : 'No se encontró la IA integrada. Puedes descargarla (gratis); mientras tanto se usa un servicio en línea gratuito, que puede ser lento.';
    el.appendChild(head);
    st.models.forEach((m) => {
      const row = document.createElement('div');
      row.className = 'model';
      const isDl = downloading === m.id;
      row.innerHTML = `<div class="info"><strong></strong> <span class="hint"></span><div class="bar" hidden><i></i></div><div class="hint prog"></div></div>`;
      row.querySelector('strong').textContent = m.name;
      row.querySelector('.hint').textContent = `${m.description} (${mb(m.size)})`;
      const act = document.createElement('div');
      act.className = 'row';
      if (m.downloaded) {
        if (st.active === m.id) { const b = document.createElement('span'); b.className = 'badge-ok'; b.textContent = 'En uso'; act.appendChild(b); }
        else { const b = document.createElement('button'); b.textContent = 'Usar'; b.onclick = async () => { await window.nilce.aiSetupUse(m.id); render(el); }; act.appendChild(b); }
        const r = document.createElement('button'); r.textContent = 'Quitar';
        r.onclick = async () => { await window.nilce.aiSetupRemove(m.id); render(el); };
        act.appendChild(r);
      } else if (isDl) {
        row.querySelector('.bar').hidden = false;
        const c = document.createElement('button'); c.textContent = 'Cancelar';
        c.onclick = () => window.nilce.aiSetupCancel();
        act.appendChild(c);
      } else {
        const b = document.createElement('button'); b.className = 'primary'; b.textContent = 'Descargar';
        b.disabled = !!downloading;
        b.onclick = () => start(m.id);
        act.appendChild(b);
      }
      row.appendChild(act);
      el.appendChild(row);
    });
    const test = document.createElement('div');
    test.className = 'row';
    test.innerHTML = '<button class="t-run">Probar la IA</button><span class="hint t-out"></span>';
    test.querySelector('.t-run').onclick = async () => {
      const out = test.querySelector('.t-out'); out.className = 'hint t-out'; out.textContent = 'Probando (la primera vez tarda unos segundos)...';
      const t0 = Date.now();
      const r = await window.nilce.ai('fix', 'Ola komo estas, yo estoi byen', {});
      out.className = r.ok ? 'badge-ok t-out' : 'hint error t-out';
      out.textContent = r.ok ? `Funciona: "${r.text}" (${Math.round((Date.now() - t0) / 1000)} s)` : r.error;
    };
    el.appendChild(test);
    const msg = document.createElement('p');
    msg.className = 'hint msg';
    el.appendChild(msg);
  }

  async function start(id) {
    downloading = id;
    mounts.forEach(render);
    const r = await window.nilce.aiSetupDownload(id);
    downloading = null;
    await Promise.all([...mounts].map(render));
    if (!r.ok) mounts.forEach((el) => { const m = el.querySelector('.msg'); if (m) { m.className = 'hint error msg'; m.textContent = `No se pudo descargar: ${r.error}`; } });
    else if (window.toast) window.toast('IA instalada. Ya puedes usarla.');
  }

  window.nilce.onAiProgress((p) => {
    mounts.forEach((el) => {
      const i = el.querySelector('.bar > i'); const t = el.querySelector('.prog');
      if (!i) return;
      i.style.width = `${Math.min(100, (p.received / p.total) * 100)}%`;
      t.textContent = `${mb(p.received)} de ${mb(p.total)}`;
    });
  });

  window.mountAiSetup = (el) => { mounts.add(el); render(el); };
  window.openAiSetup = () => { $('#aisetup-modal').hidden = false; };
  $('#ai-setup-card') && window.mountAiSetup($('#ai-setup-card'));
  window.mountAiSetup($('#aisetup-modal-body'));
  $('#aisetup-close').addEventListener('click', () => { $('#aisetup-modal').hidden = true; });

  // Show a clear message for an AI result that failed; open the setup when no AI is available.
  window.aiFailText = (r) => {
    if (r.code === 'NO_AI') setTimeout(window.openAiSetup, 0);
    return r.error;
  };
})();
