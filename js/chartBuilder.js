// chartBuilder.js — per-card chart builder

const ChartBuilder = (() => {
  let nextId = 1;
  const cards = new Map();
  let dragSrcId = null;

  /* ── helpers ── */
  function fmtDate(d) {
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function toLabel(x) { return x instanceof Date ? fmtDate(x) : String(x); }
  function fmtNum(n) {
    if (typeof n !== 'number' || isNaN(n)) return String(n);
    return Math.abs(n) >= 1000 ? n.toLocaleString() : Number(n.toFixed(2)).toString();
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escapeAttr(s) { return escapeHtml(s); }

  /* ── linear regression ── */
  function linearRegression(pts) {
    const n = pts.length;
    if (n < 2) return null;
    let sx = 0, sy = 0, sxy = 0, sx2 = 0;
    pts.forEach(([x, y]) => { sx += x; sy += y; sxy += x * y; sx2 += x * x; });
    const denom = n * sx2 - sx * sx;
    if (denom === 0) return null;
    const m = (n * sxy - sx * sy) / denom;
    const b = (sy - m * sx) / n;
    return { m, b };
  }

  /* ── chart type definitions ── */
  const CHART_TYPES = [
    { id: 'bar',           label: 'Bar',     icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="6" y1="20" x2="6" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="18" y1="20" x2="18" y2="14"/></svg>' },
    { id: 'groupedBar',    label: 'Grouped', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="5" y1="20" x2="5" y2="12"/><line x1="9" y1="20" x2="9" y2="8"/><line x1="14" y1="20" x2="14" y2="14"/><line x1="18" y1="20" x2="18" y2="6"/></svg>' },
    { id: 'horizontalBar', label: 'H-Bar',   icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="6" x2="14" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="10" y2="18"/></svg>' },
    { id: 'line',          label: 'Line',    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 17 9 11 13 15 21 6"/></svg>' },
    { id: 'area',          label: 'Area',    icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17 L9 11 L13 15 L21 6 L21 20 L3 20 Z" fill="currentColor" fill-opacity="0.2"/></svg>' },
    { id: 'scatter',       label: 'Scatter', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="6" cy="14" r="1.5"/><circle cx="10" cy="9" r="1.5"/><circle cx="14" cy="16" r="1.5"/><circle cx="17" cy="7" r="1.5"/><circle cx="19" cy="13" r="1.5"/></svg>' },
    { id: 'pie',           label: 'Pie',     icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 12 L12 3 A9 9 0 0 1 21 12 Z" fill="currentColor"/></svg>' },
    { id: 'donut',         label: 'Donut',   icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>' },
  ];

  function suggestTypes(xCol, yCols) {
    if (!xCol) return [];
    const s = new Set();
    if (xCol.type === 'date' && yCols.some(c => c.type === 'number')) s.add('line').add('area');
    if (xCol.type === 'text' && yCols.some(c => c.type === 'number')) s.add('bar').add('horizontalBar');
    if (yCols.length > 1) s.add('groupedBar').add('line');
    if (xCol.type === 'text' && yCols.length === 1 && (xCol.uniqueCount || 0) <= 12) s.add('pie').add('donut');
    if (xCol.type === 'number' && yCols.some(c => c.type === 'number')) s.add('scatter');
    return [...s];
  }

  function defaultConfig() {
    return {
      title: 'Untitled Chart',
      type: 'bar',
      xAxis: null,
      yAxes: [],
      group: null,
      paletteName: ThemeConfig.getGlobalPalette(),
      customColors: null,
      bgColor: 'transparent',
      fontColor: '',
      fontSize: 'medium',
      gridOn: true,
      gridColor: '',
      borderRadius: 4,
      legendPosition: 'top',
      showTrendline: false,
      sortMode: 'none',
      filterCol: null,
      filterVal: '',
      generated: false,
      expanded: false,
      fullWidth: false,
      appearanceOpen: false,
      dataOpen: false,
      showTable: false,
    };
  }

  /* ── card lifecycle ── */
  function createCard(dataset, columns, existingConfig) {
    const id = nextId++;
    const config = existingConfig ? Object.assign(defaultConfig(), existingConfig) : defaultConfig();
    config.generated = false;
    config.expanded = true;
    config.showTable = false;

    const card = document.createElement('div');
    card.className = 'chart-card bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden';
    card.dataset.id = id;
    card.draggable = true;
    document.getElementById('chartGrid').appendChild(card);

    const state = { id, config, dataset, columns, chart: null, dom: card };
    cards.set(id, state);

    wireDrag(state);
    renderCard(state);
    setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    return state;
  }

  /* ── drag-drop reorder (feature 6) ── */
  function wireDrag(state) {
    const el = state.dom;
    el.addEventListener('dragstart', e => {
      dragSrcId = state.id;
      e.dataTransfer.effectAllowed = 'move';
      setTimeout(() => el.classList.add('opacity-40'), 0);
    });
    el.addEventListener('dragend', () => el.classList.remove('opacity-40'));
    el.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      el.classList.add('ring-2', 'ring-violet-400');
    });
    el.addEventListener('dragleave', () => el.classList.remove('ring-2', 'ring-violet-400'));
    el.addEventListener('drop', e => {
      e.preventDefault();
      el.classList.remove('ring-2', 'ring-violet-400');
      if (dragSrcId === null || dragSrcId === state.id) return;
      const srcEl = cards.get(dragSrcId)?.dom;
      if (!srcEl) return;
      const grid = document.getElementById('chartGrid');
      const allCards = [...grid.children];
      const srcIdx = allCards.indexOf(srcEl);
      const dstIdx = allCards.indexOf(el);
      if (srcIdx < dstIdx) grid.insertBefore(srcEl, el.nextSibling);
      else grid.insertBefore(srcEl, el);
      dragSrcId = null;
    });
  }

  /* ── render ── */
  function renderCard(state) {
    const { config, dom } = state;
    const isCollapsed = config.generated && !config.expanded;

    // header action buttons
    const tableActive = config.showTable ? 'text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/30' : 'text-gray-500';

    dom.innerHTML = `
      <div class="flex items-center gap-2 px-3 py-2.5 border-b border-gray-200 dark:border-gray-700" style="cursor:grab">
        <svg class="drag-handle shrink-0 text-gray-300 dark:text-gray-600 cursor-grab" width="12" height="20" viewBox="0 0 12 20" fill="currentColor">
          <circle cx="3" cy="4" r="1.5"/><circle cx="9" cy="4" r="1.5"/>
          <circle cx="3" cy="10" r="1.5"/><circle cx="9" cy="10" r="1.5"/>
          <circle cx="3" cy="16" r="1.5"/><circle cx="9" cy="16" r="1.5"/>
        </svg>
        <input class="title-input bg-transparent font-semibold text-sm flex-1 min-w-0 outline-none cursor-text" value="${escapeAttr(config.title)}" placeholder="Chart title…" />
        <div class="flex items-center gap-0.5 shrink-0">
          <button class="table-btn w-7 h-7 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center ${tableActive}" title="${config.showTable ? 'Show chart' : 'Show table'}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
          </button>
          ${config.generated ? `
          <button class="png-btn w-7 h-7 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center text-gray-500" title="Download PNG">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </button>` : ''}
          <button class="expand-btn w-7 h-7 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center text-gray-500" title="Toggle wide">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
          </button>
          <button class="duplicate-btn w-7 h-7 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center text-gray-500" title="Duplicate">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
          </button>
          <button class="remove-btn w-7 h-7 rounded-md hover:bg-red-100 dark:hover:bg-red-950 hover:text-red-600 flex items-center justify-center text-gray-500" title="Remove">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2"/></svg>
          </button>
        </div>
      </div>

      ${isCollapsed ? `
        <div class="px-4 py-2 border-b border-gray-200 dark:border-gray-700">
          <button class="edit-btn text-xs text-violet-600 dark:text-violet-400 hover:underline">Edit ▾</button>
        </div>
      ` : `
        <div class="config-section p-4 space-y-4 border-b border-gray-200 dark:border-gray-700">
          ${configHtml(state)}
        </div>
      `}

      <div class="chart-area p-4">
        ${config.showTable ? tableHtml(state) : config.generated ? `
          <div class="chart-canvas-wrap" style="position:relative;height:300px;"><canvas></canvas></div>
        ` : '<div class="text-center text-sm text-gray-500 dark:text-gray-400 py-6">Configure and click Generate to render the chart</div>'}
      </div>
    `;

    // header wiring
    dom.querySelector('.title-input').addEventListener('input', e => { config.title = e.target.value; });
    dom.querySelector('.title-input').addEventListener('mousedown', e => e.stopPropagation());
    dom.querySelector('.remove-btn').addEventListener('click', () => removeCard(state));
    dom.querySelector('.duplicate-btn').addEventListener('click', () => duplicateCard(state));
    dom.querySelector('.expand-btn').addEventListener('click', () => toggleExpand(state));
    dom.querySelector('.table-btn').addEventListener('click', () => toggleTable(state));
    dom.querySelector('.png-btn')?.addEventListener('click', () => downloadPng(state));

    if (isCollapsed) {
      dom.querySelector('.edit-btn').addEventListener('click', () => { config.expanded = true; renderCard(state); reapplyChart(state); });
    } else {
      wireConfig(state);
    }

    dom.classList.toggle('lg:col-span-2', !!config.fullWidth);
    if (config.generated && !config.showTable) {
      dom.querySelector('.chart-area > div:not(.chart-canvas-wrap)')?.remove();
      generateChart(state);
    }
  }

  /* ── table view (feature 7) ── */
  function tableHtml(state) {
    const { config, dataset } = state;
    if (!config.xAxis && config.yAxes.length === 0) return '<p class="text-sm text-gray-500 py-4 text-center">Generate a chart first to see its data.</p>';
    const cols = [config.xAxis, ...config.yAxes].filter(Boolean);
    const rows = applyFilterSort(dataset.records, config).slice(0, 200);
    return `
      <div class="overflow-auto max-h-72 rounded border border-gray-200 dark:border-gray-700">
        <table class="w-full text-xs">
          <thead>
            <tr>${cols.map(c => `<th class="sticky top-0 bg-gray-100 dark:bg-gray-800 px-3 py-2 text-left font-semibold whitespace-nowrap">${escapeHtml(c)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${rows.map(r => `<tr class="border-t border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50">${cols.map(c => {
              let v = r[c];
              if (v === null || v === undefined || v === '') return '<td class="px-3 py-1.5 text-gray-400">—</td>';
              if (v instanceof Date) v = fmtDate(v);
              return `<td class="px-3 py-1.5 whitespace-nowrap">${escapeHtml(String(v))}</td>`;
            }).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>
      ${rows.length === 200 ? '<p class="text-xs text-gray-400 mt-1.5">Showing first 200 rows.</p>' : ''}
    `;
  }

  function toggleTable(state) {
    state.config.showTable = !state.config.showTable;
    if (state.chart && state.config.showTable) { state.chart.destroy(); state.chart = null; }
    renderCard(state);
    if (!state.config.showTable && state.config.generated) generateChart(state);
  }

  /* ── PNG download (feature 9) ── */
  function downloadPng(state) {
    const canvas = state.dom.querySelector('canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = (state.config.title || 'chart').replace(/[^a-z0-9_-]/gi, '_') + '.png';
    a.click();
  }

  /* ── config HTML ── */
  function configHtml(state) {
    const { config, columns, dataset } = state;
    const xCol = columns.find(c => c.name === config.xAxis);
    const yCols = config.yAxes.map(n => columns.find(c => c.name === n)).filter(Boolean);
    const suggested = suggestTypes(xCol, yCols);
    const usableCols = columns.filter(c => !c.allNull);
    const listId = `xcols-${state.id}`;

    // filter value options
    const filterVals = config.filterCol
      ? [...new Set(dataset.records.map(r => r[config.filterCol]).filter(v => v !== null && v !== undefined && v !== '').map(toLabel))].sort().slice(0, 100)
      : [];

    return `
      <div>
        <label class="block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">Chart Type</label>
        <div class="grid grid-cols-4 gap-1.5">
          ${CHART_TYPES.map(t => `
            <button type="button" data-type="${t.id}" class="chart-type-btn ${config.type === t.id ? 'active' : ''} ${suggested.includes(t.id) ? 'suggested' : ''}">
              ${t.icon}<span>${t.label}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label class="block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">X Axis</label>
          <datalist id="${listId}">
            ${usableCols.map(c => `<option value="${escapeAttr(c.name)}">`).join('')}
          </datalist>
          <input list="${listId}" class="x-search select" placeholder="Search column…" value="${escapeAttr(config.xAxis || '')}" autocomplete="off" />
        </div>
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">Y Axis (multi)</label>
          <div class="pill-list y-pill-list">
            ${config.yAxes.map(n => `<span class="pill">${escapeHtml(n)}<button type="button" data-y-remove="${escapeAttr(n)}">×</button></span>`).join('')}
            <select class="y-add" style="flex:1;min-width:100px;border:none;font-size:13px;outline:none;">
              <option value="">+ Add Y…</option>
              ${usableCols.filter(c => c.type === 'number' && !config.yAxes.includes(c.name)).map(c => `<option value="${escapeAttr(c.name)}">${escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      <div>
        <label class="block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">Group / Series (optional)</label>
        <select class="select group-select">
          <option value="">— None —</option>
          ${usableCols.map(c => `<option value="${escapeAttr(c.name)}" ${config.group === c.name ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
        </select>
      </div>

      <!-- Data panel: sort + filter (feature 2) -->
      <div class="rounded-md border border-gray-200 dark:border-gray-700">
        <button type="button" class="data-toggle w-full text-left px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-between">
          <span>Sort &amp; Filter</span>
          <svg class="data-chevron w-3 h-3 transition-transform duration-200${config.dataOpen ? ' rotate-180' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
        <div class="data-body ${config.dataOpen ? '' : 'hidden'} p-3 space-y-3">
          <div>
            <label class="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1.5">Sort X values</label>
            <div class="flex flex-wrap gap-1 sort-toggle">
              ${[['none','None'],['asc','A→Z'],['desc','Z→A'],['top5','Top 5'],['top10','Top 10']].map(([v,l]) =>
                `<button type="button" data-sort="${v}" class="px-2 py-1 text-xs rounded-md border ${config.sortMode === v ? 'bg-violet-600 text-white border-violet-600' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}">${l}</button>`
              ).join('')}
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">Filter column</label>
              <select class="select filter-col-select">
                <option value="">— None —</option>
                ${usableCols.map(c => `<option value="${escapeAttr(c.name)}" ${config.filterCol === c.name ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">Filter value</label>
              <select class="select filter-val-select" ${!config.filterCol ? 'disabled' : ''}>
                <option value="">— All —</option>
                ${filterVals.map(v => `<option value="${escapeAttr(v)}" ${config.filterVal === v ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>
      </div>

      <!-- Appearance panel -->
      <div class="rounded-md border border-gray-200 dark:border-gray-700 appearance-panel">
        <button type="button" class="appearance-toggle w-full text-left px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-between">
          <span>Appearance</span>
          <svg class="appearance-chevron w-3 h-3 transition-transform duration-200${config.appearanceOpen ? ' rotate-180' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
        <div class="appearance-body ${config.appearanceOpen ? '' : 'hidden'} p-3 space-y-3">

          <div>
            <label class="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1.5">Palette</label>
            <div class="grid grid-cols-2 gap-1.5">
              ${ThemeConfig.getPaletteNames().map(p => `
                <div class="palette-option ${config.paletteName === p && !config.customColors ? 'active' : ''}" data-palette="${p}">
                  <div class="palette-swatches">${ThemeConfig.getPalette(p).slice(0,5).map(c => `<div class="palette-swatch" style="background:${c}"></div>`).join('')}</div>
                  <span class="text-xs">${p}</span>
                </div>`).join('')}
              <div class="palette-option ${config.customColors ? 'active' : ''}" data-palette="custom">
                <div class="palette-swatches"><div class="palette-swatch" style="background:linear-gradient(45deg,#f00,#0f0,#00f);"></div></div>
                <span class="text-xs">Custom</span>
              </div>
            </div>
            <div class="custom-colors mt-2 ${config.customColors ? '' : 'hidden'}">
              <div class="flex flex-wrap gap-1.5">
                ${(config.customColors || ThemeConfig.getPalette(config.paletteName)).slice(0, Math.max(4, config.yAxes.length || 1)).map((c,i) => `<input type="color" data-color-idx="${i}" value="${c}"/>`).join('')}
              </div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <label class="text-xs flex items-center justify-between">
              <span class="font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Background</span>
              <input type="color" class="bg-color" value="${config.bgColor === 'transparent' ? '#ffffff' : config.bgColor}"/>
            </label>
            <label class="text-xs flex items-center justify-between">
              <span class="font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Font color</span>
              <input type="color" class="font-color" value="${config.fontColor || ThemeConfig.defaults().fontColor}"/>
            </label>
          </div>

          <div>
            <label class="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1.5">Font Size</label>
            <div class="flex gap-1">
              ${['small','medium','large'].map(s => `<button type="button" data-fs="${s}" class="flex-1 py-1.5 text-xs rounded-md border ${config.fontSize === s ? 'bg-violet-600 text-white border-violet-600' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}">${s[0].toUpperCase()+s.slice(1)}</button>`).join('')}
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3 items-center">
            <label class="text-xs flex items-center gap-2">
              <input type="checkbox" class="grid-toggle" ${config.gridOn ? 'checked' : ''}/>
              <span class="font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Grid lines</span>
            </label>
            <label class="text-xs flex items-center justify-between">
              <span class="font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Grid color</span>
              <input type="color" class="grid-color" value="${config.gridColor || '#e5e7eb'}"/>
            </label>
          </div>

          <div>
            <label class="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1.5">Bar radius <span class="bar-radius-val ml-1 normal-case font-normal">${config.borderRadius}px</span></label>
            <input type="range" min="0" max="20" value="${config.borderRadius}" class="bar-radius w-full"/>
          </div>

          <div>
            <label class="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1.5">Legend</label>
            <div class="flex gap-1 flex-wrap">
              ${['top','bottom','left','right','hidden'].map(p => `<button type="button" data-legend="${p}" class="px-2 py-1 text-xs rounded-md border ${config.legendPosition === p ? 'bg-violet-600 text-white border-violet-600' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}">${p}</button>`).join('')}
            </div>
          </div>

          <label class="text-xs flex items-center gap-2">
            <input type="checkbox" class="trendline-toggle" ${config.showTrendline ? 'checked' : ''}/>
            <span class="font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Trendline</span>
          </label>

        </div>
      </div>

      <div class="flex gap-2 items-center flex-wrap">
        <button type="button" class="generate-btn btn-primary ${config.yAxes.length === 0 ? 'opacity-50 cursor-not-allowed' : ''}" ${config.yAxes.length === 0 ? 'disabled' : ''}>
          ${config.generated ? 'Regenerate' : 'Generate'}
        </button>
        ${config.generated ? `<button type="button" class="collapse-btn btn-ghost">Done editing</button>` : ''}
      </div>
    `;
  }

  /* ── wire config events ── */
  function wireConfig(state) {
    const { config, dom } = state;

    // Appearance toggle
    const appToggle = dom.querySelector('.appearance-toggle');
    const appBody   = dom.querySelector('.appearance-body');
    const appChevron= dom.querySelector('.appearance-chevron');
    appToggle?.addEventListener('click', () => {
      config.appearanceOpen = !config.appearanceOpen;
      appBody.classList.toggle('hidden', !config.appearanceOpen);
      appChevron.style.transform = config.appearanceOpen ? 'rotate(180deg)' : '';
    });

    // Data (sort/filter) toggle
    const dataToggle = dom.querySelector('.data-toggle');
    const dataBody   = dom.querySelector('.data-body');
    const dataChevron= dom.querySelector('.data-chevron');
    dataToggle?.addEventListener('click', () => {
      config.dataOpen = !config.dataOpen;
      dataBody.classList.toggle('hidden', !config.dataOpen);
      dataChevron.style.transform = config.dataOpen ? 'rotate(180deg)' : '';
    });

    // Chart type
    dom.querySelectorAll('.chart-type-btn').forEach(b =>
      b.addEventListener('click', () => { config.type = b.dataset.type; refreshConfig(state); }));

    // X axis search (feature 11)
    const xSearch = dom.querySelector('.x-search');
    xSearch?.addEventListener('change', e => {
      const val = e.target.value.trim();
      const match = state.columns.find(c => c.name === val);
      config.xAxis = match ? match.name : (val || null);
      refreshConfig(state);
    });
    xSearch?.addEventListener('input', e => {
      // live clear
      if (e.target.value === '') { config.xAxis = null; }
    });

    // Y axis
    dom.querySelector('.y-add').addEventListener('change', e => {
      if (e.target.value) { config.yAxes.push(e.target.value); refreshConfig(state); }
    });
    dom.querySelectorAll('[data-y-remove]').forEach(b =>
      b.addEventListener('click', () => { config.yAxes = config.yAxes.filter(n => n !== b.dataset.yRemove); refreshConfig(state); }));

    dom.querySelector('.group-select').addEventListener('change', e => { config.group = e.target.value || null; });

    // Sort (feature 2)
    dom.querySelectorAll('[data-sort]').forEach(b =>
      b.addEventListener('click', () => { config.sortMode = b.dataset.sort; refreshConfig(state); }));

    // Filter (feature 2)
    dom.querySelector('.filter-col-select')?.addEventListener('change', e => {
      config.filterCol = e.target.value || null;
      config.filterVal = '';
      refreshConfig(state);
    });
    dom.querySelector('.filter-val-select')?.addEventListener('change', e => { config.filterVal = e.target.value; });

    // Palette
    dom.querySelectorAll('[data-palette]').forEach(el =>
      el.addEventListener('click', () => {
        if (el.dataset.palette === 'custom') {
          config.customColors = config.customColors || ThemeConfig.getPalette(config.paletteName).slice();
        } else {
          config.paletteName = el.dataset.palette;
          config.customColors = null;
        }
        refreshConfig(state);
      }));
    dom.querySelectorAll('[data-color-idx]').forEach(inp =>
      inp.addEventListener('input', e => {
        config.customColors = config.customColors || ThemeConfig.getPalette(config.paletteName).slice();
        config.customColors[+inp.dataset.colorIdx] = e.target.value;
      }));

    dom.querySelector('.bg-color')?.addEventListener('input', e => { config.bgColor = e.target.value; });
    dom.querySelector('.font-color')?.addEventListener('input', e => { config.fontColor = e.target.value; });
    dom.querySelectorAll('[data-fs]').forEach(b =>
      b.addEventListener('click', () => { config.fontSize = b.dataset.fs; refreshConfig(state); }));
    dom.querySelector('.grid-toggle')?.addEventListener('change', e => { config.gridOn = e.target.checked; });
    dom.querySelector('.grid-color')?.addEventListener('input', e => { config.gridColor = e.target.value; });
    dom.querySelector('.bar-radius')?.addEventListener('input', e => {
      config.borderRadius = +e.target.value;
      dom.querySelector('.bar-radius-val').textContent = `${config.borderRadius}px`;
    });
    dom.querySelectorAll('[data-legend]').forEach(b =>
      b.addEventListener('click', () => { config.legendPosition = b.dataset.legend; refreshConfig(state); }));

    // Trendline (feature 4)
    dom.querySelector('.trendline-toggle')?.addEventListener('change', e => { config.showTrendline = e.target.checked; });

    // Generate
    dom.querySelector('.generate-btn')?.addEventListener('click', () => {
      if (config.yAxes.length === 0) return;
      Main.pushHistory(state);
      config.generated = true;
      config.expanded = false;
      renderCard(state);
      Main.onChartChanged();
    });
    dom.querySelector('.collapse-btn')?.addEventListener('click', () => {
      config.expanded = false;
      renderCard(state);
      reapplyChart(state);
    });
  }

  function refreshConfig(state) {
    const section = state.dom.querySelector('.config-section');
    if (section) { section.innerHTML = configHtml(state); wireConfig(state); }
  }

  function reapplyChart(state) {
    if (state.config.generated && !state.config.showTable) generateChart(state);
  }

  /* ── filter + sort logic (feature 2) ── */
  function applyFilterSort(records, config) {
    let rows = records;
    // filter
    if (config.filterCol && config.filterVal) {
      rows = rows.filter(r => {
        const v = r[config.filterCol];
        return v !== null && v !== undefined && toLabel(v) === config.filterVal;
      });
    }
    // sort / top-N on Y axis
    const yKey = config.yAxes[0];
    if (yKey) {
      if (config.sortMode === 'top5' || config.sortMode === 'top10') {
        const n = config.sortMode === 'top5' ? 5 : 10;
        // aggregate by xKey
        const agg = new Map();
        rows.forEach(r => {
          const x = r[config.xAxis];
          if (x === null || x === undefined) return;
          const k = toLabel(x);
          agg.set(k, (agg.get(k) || 0) + (Number(r[yKey]) || 0));
        });
        const topKeys = new Set([...agg.entries()].sort((a,b) => b[1]-a[1]).slice(0,n).map(([k])=>k));
        rows = rows.filter(r => {
          const x = r[config.xAxis];
          return x !== null && x !== undefined && topKeys.has(toLabel(x));
        });
      } else if (config.sortMode === 'asc' || config.sortMode === 'desc') {
        const dir = config.sortMode === 'asc' ? 1 : -1;
        rows = [...rows].sort((a, b) => {
          const av = toLabel(a[config.xAxis] ?? '');
          const bv = toLabel(b[config.xAxis] ?? '');
          return av.localeCompare(bv) * dir;
        });
      }
    }
    return rows;
  }

  /* ── chart data builder ── */
  function getColors(config, count) {
    const base = config.customColors || ThemeConfig.getPalette(config.paletteName);
    return Array.from({ length: count }, (_, i) => base[i % base.length]);
  }
  function fontSizeFor(config) { return { small: 10, medium: 12, large: 14 }[config.fontSize] || 12; }

  function buildChartData(state) {
    const { config, dataset } = state;
    const records = applyFilterSort(dataset.records, config);
    const xKey = config.xAxis;
    const yKeys = config.yAxes;
    const groupKey = config.group;
    if (!xKey || yKeys.length === 0) return null;

    const isPie = config.type === 'pie' || config.type === 'donut';

    if (isPie) {
      const yKey = yKeys[0];
      const map = new Map(); const rowMap = new Map();
      records.forEach(r => {
        const x = r[xKey]; const v = Number(r[yKey]);
        if (x === null || x === undefined || x === '' || isNaN(v)) return;
        const k = toLabel(x);
        map.set(k, (map.get(k) || 0) + v);
        if (!rowMap.has(k)) rowMap.set(k, r);
      });
      let entries = [...map.entries()].sort((a,b) => b[1]-a[1]);
      if (entries.length > 12) {
        entries = [...entries.slice(0,11), ['Other', entries.slice(11).reduce((s,[,v])=>s+v,0)]];
      }
      const labels = entries.map(([k])=>k);
      const data   = entries.map(([,v])=>v);
      const colors = getColors(config, labels.length);
      return { labels, datasets: [{ data, backgroundColor: colors, borderColor: ThemeConfig.defaults().surface, borderWidth: 2 }], _rows: labels.map(l => rowMap.get(l) || {}) };
    }

    if (config.type === 'scatter') {
      const yKey = yKeys[0];
      let datasets;
      if (groupKey) {
        const groups = new Map();
        records.forEach(r => {
          const g = r[groupKey]; const x = Number(r[xKey]); const y = Number(r[yKey]);
          if (g === null || isNaN(x) || isNaN(y)) return;
          if (!groups.has(g)) groups.set(g, []);
          groups.get(g).push({ x, y, _row: r });
        });
        const names = [...groups.keys()]; const colors = getColors(config, names.length);
        datasets = names.map((g,i) => ({ label:String(g), data:groups.get(g), backgroundColor:colors[i], borderColor:colors[i], pointRadius:4, pointHoverRadius:6 }));
      } else {
        const data = records.map(r => { const x=Number(r[xKey]),y=Number(r[yKey]); return (isNaN(x)||isNaN(y))?null:{x,y,_row:r}; }).filter(Boolean);
        const colors = getColors(config, 1);
        datasets = [{ label:yKey, data, backgroundColor:colors[0], borderColor:colors[0], pointRadius:4, pointHoverRadius:6 }];
      }
      // trendline (feature 4)
      if (config.showTrendline) {
        const allPts = datasets.flatMap(ds => ds.data.map(p => [p.x, p.y]));
        const reg = linearRegression(allPts);
        if (reg) {
          const xs = allPts.map(([x])=>x);
          const minX = Math.min(...xs), maxX = Math.max(...xs);
          datasets.push({ label:'Trend', data:[{x:minX,y:reg.m*minX+reg.b},{x:maxX,y:reg.m*maxX+reg.b}], type:'line', borderColor:'#f97316', borderWidth:2, borderDash:[5,4], pointRadius:0, fill:false });
        }
      }
      return { datasets };
    }

    // bar / line / area / groupedBar / horizontalBar
    const labels = []; const labelRows = new Map(); const seen = new Set();
    records.forEach(r => {
      const x = r[xKey];
      if (x === null || x === undefined || x === '') return;
      const k = toLabel(x);
      if (!seen.has(k)) { seen.add(k); labels.push(k); labelRows.set(k, r); }
    });

    let datasets = [];
    if (groupKey && ['bar','groupedBar','horizontalBar','line','area'].includes(config.type)) {
      const groups = new Map();
      records.forEach(r => { const g=r[groupKey]; if(g===null||g===undefined)return; if(!groups.has(g))groups.set(g,new Map()); });
      records.forEach(r => {
        const g=r[groupKey],x=r[xKey];
        if(g===null||g===undefined||x===null||x===undefined||x==='')return;
        const k=toLabel(x),v=Number(r[yKeys[0]]);
        if(!isNaN(v)){const m=groups.get(g);m.set(k,(m.get(k)||0)+v);}
      });
      const names=[...groups.keys()],colors=getColors(config,names.length);
      datasets = names.map((g,i) => ({ label:String(g), data:labels.map(l=>groups.get(g).get(l)??0), backgroundColor:colors[i], borderColor:colors[i], borderRadius:config.borderRadius, fill:config.type==='area' }));
    } else {
      const colors = getColors(config, yKeys.length);
      datasets = yKeys.map((yK,i) => {
        const data = labels.map(l => records.filter(r=>toLabel(r[xKey])===l).reduce((s,r)=>s+(Number(r[yK])||0),0));
        return { label:yK, data, backgroundColor:config.type==='area'?colors[i]+'55':colors[i], borderColor:colors[i], borderRadius:config.borderRadius, fill:config.type==='area'?'origin':false, tension:(config.type==='line'||config.type==='area')?0.3:0 };
      });
    }

    // trendline on line/area (feature 4)
    if (config.showTrendline && (config.type==='line'||config.type==='area') && datasets.length > 0) {
      const pts = datasets[0].data.map((y,i) => [i, y]);
      const reg = linearRegression(pts);
      if (reg) {
        datasets.push({ label:'Trend', data:pts.map(([x])=>reg.m*x+reg.b), type:'line', borderColor:'#f97316', borderWidth:2, borderDash:[5,4], pointRadius:0, fill:false, tension:0 });
      }
    }

    return { labels, datasets, _labelRows: labelRows };
  }

  /* ── chart render ── */
  function generateChart(state) {
    const { config, dom } = state;
    if (state.chart) { state.chart.destroy(); state.chart = null; }
    const data = buildChartData(state);
    if (!data) return;

    const def = ThemeConfig.defaults();
    const fontColor = config.fontColor || def.fontColor;
    const gridColor = config.gridColor || def.gridColor;
    const fs = fontSizeFor(config);

    const canvas = dom.querySelector('canvas');
    const wrap   = dom.querySelector('.chart-canvas-wrap');
    wrap.style.background = (config.bgColor && config.bgColor !== 'transparent') ? config.bgColor : 'transparent';

    let chartType = config.type; let indexAxis = 'x';
    if (config.type === 'horizontalBar') { chartType = 'bar'; indexAxis = 'y'; }
    if (config.type === 'groupedBar') chartType = 'bar';
    if (config.type === 'area') chartType = 'line';
    if (config.type === 'donut') chartType = 'doughnut';
    const isPie = chartType === 'pie' || chartType === 'doughnut';

    const options = {
      responsive: true, maintainAspectRatio: false, indexAxis,
      animation: { duration: 500, easing: 'easeOutQuart' },
      plugins: {
        legend: { display: config.legendPosition !== 'hidden', position: config.legendPosition === 'hidden' ? 'top' : config.legendPosition, labels: { color: fontColor, font: { size: fs, family: 'Inter' } } },
        tooltip: { backgroundColor: def.surface, titleColor: fontColor, bodyColor: fontColor, borderColor: gridColor, borderWidth: 1, padding: 10, cornerRadius: 6, titleFont: { family: 'Inter', size: fs }, bodyFont: { family: 'Inter', size: fs } },
      },
      onClick: (evt, elements) => {
        if (!elements.length) return;
        const el = elements[0];
        const ds = data.datasets[el.datasetIndex];
        let row;
        if (chartType === 'scatter') row = ds.data[el.index]?._row;
        else if (isPie) row = data._rows?.[el.index];
        else if (data._labelRows) row = data._labelRows.get(data.labels[el.index]);
        if (row) Drawer.open(row, state.dataset.headers);
      },
    };

    if (!isPie) {
      options.scales = {
        x: { ticks: { color: fontColor, font: { size: fs, family: 'Inter' }, maxRotation: 45 }, grid: { display: config.gridOn, color: gridColor } },
        y: { ticks: { color: fontColor, font: { size: fs, family: 'Inter' } }, grid: { display: config.gridOn, color: gridColor }, beginAtZero: true },
      };
    }
    if (config.type === 'donut') options.cutout = '60%';

    state.chart = new Chart(canvas, { type: chartType, data, options });
  }

  /* ── card actions ── */
  function removeCard(state) {
    const doRemove = () => {
      Main.pushHistory(state, 'remove');
      if (state.chart) state.chart.destroy();
      state.dom.remove();
      cards.delete(state.id);
      Main.onChartChanged();
    };
    if (state.config.generated) Main.confirm('Remove chart?', 'This will delete the generated chart.', doRemove);
    else doRemove();
  }

  function duplicateCard(state) {
    const cfg = JSON.parse(JSON.stringify(state.config));
    cfg.title += ' (copy)';
    const newState = createCard(state.dataset, state.columns);
    Object.assign(newState.config, cfg);
    newState.config.generated = false;
    newState.config.expanded = true;
    renderCard(newState);
    Main.onChartChanged();
  }

  function toggleExpand(state) {
    state.config.fullWidth = !state.config.fullWidth;
    state.dom.classList.toggle('lg:col-span-2', !!state.config.fullWidth);
    if (state.chart) state.chart.resize();
  }

  /* ── public API ── */
  function getAll() { return [...cards.values()]; }
  function clear() { for (const s of cards.values()) { if(s.chart)s.chart.destroy(); s.dom.remove(); } cards.clear(); }
  function rerenderAll() { for (const s of cards.values()) if(s.config.generated&&!s.config.showTable) generateChart(s); }

  function autoDescribe(state) {
    const { config, dataset } = state;
    const typeLabel = { bar:'Bar chart',groupedBar:'Grouped bar chart',horizontalBar:'Horizontal bar chart',line:'Line chart',area:'Area chart',scatter:'Scatter plot',pie:'Pie chart',donut:'Donut chart' }[config.type]||'Chart';
    let base = `${typeLabel} showing ${config.yAxes.join(', ')||'—'} by ${config.xAxis||'—'}.`;
    if (config.group) base += ` Grouped by ${config.group}.`;
    if (config.filterCol && config.filterVal) base += ` Filtered: ${config.filterCol} = ${config.filterVal}.`;
    const yKey = config.yAxes[0];
    if (yKey) {
      const vals = dataset.records.map(r=>Number(r[yKey])).filter(n=>!isNaN(n));
      if (vals.length) {
        const sum=vals.reduce((a,b)=>a+b,0), avg=sum/vals.length, max=Math.max(...vals), min=Math.min(...vals);
        if (config.type==='line'||config.type==='area') {
          const trend = vals[vals.length-1]>vals[0]*1.05?'upward':vals[vals.length-1]<vals[0]*0.95?'downward':'stable';
          base += ` ${trend.charAt(0).toUpperCase()+trend.slice(1)} trend. Range: ${fmtNum(min)}–${fmtNum(max)}.`;
        } else if (config.type==='pie'||config.type==='donut') {
          base += ` Total: ${fmtNum(sum)}.`;
        } else {
          base += ` Avg: ${fmtNum(avg)}. Max: ${fmtNum(max)}.`;
        }
      }
    }
    base += ` (${dataset.records.length} rows)`;
    return base;
  }

  /* ── restore (for undo/load, features 5 & 8) ── */
  function restoreCard(dataset, columns, cfg) {
    const state = createCard(dataset, columns, cfg);
    if (cfg.generated) {
      state.config.generated = true;
      state.config.expanded = false;
      renderCard(state);
      generateChart(state);
    }
    return state;
  }

  function revertCard(id, savedConfig) {
    const state = cards.get(id);
    if (!state) return;
    Object.assign(state.config, savedConfig);
    renderCard(state);
    if (state.config.generated && !state.config.showTable) generateChart(state);
  }

  return { createCard, getAll, clear, rerenderAll, autoDescribe, restoreCard, revertCard };
})();
