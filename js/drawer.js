// drawer.js — slide-in detail drawer

const Drawer = (() => {
  const drawer = () => document.getElementById('drawer');
  const backdrop = () => document.getElementById('drawerBackdrop');
  const content = () => document.getElementById('drawerContent');

  function init() {
    document.getElementById('drawerClose').addEventListener('click', close);
    backdrop().addEventListener('click', close);
  }

  function open(rowData, headers) {
    const html = headers.map(h => {
      let v = rowData[h];
      if (v === null || v === undefined || v === '') v = '—';
      else if (v instanceof Date) v = v.toLocaleString();
      else v = String(v);
      return `<div class="kv-row"><div class="kv-key">${escapeHtml(h)}</div><div class="kv-val">${escapeHtml(v)}</div></div>`;
    }).join('');
    content().innerHTML = html;
    backdrop().classList.remove('hidden');
    drawer().classList.remove('translate-x-full');
  }

  function close() {
    drawer().classList.add('translate-x-full');
    backdrop().classList.add('hidden');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  return { init, open, close };
})();
