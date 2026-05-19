// main.js — orchestrator

const Main = (() => {
  let dataset = null;
  let columns = [];
  let fileName = '';
  let pendingHeaderRows = null;

  // Undo stack (feature 8)
  const undoStack = [];
  const MAX_UNDO = 30;

  function init() {
    ThemeConfig.init();
    Drawer.init();
    setupFileImport();
    setupSidebarToggle();
    setupAddChart();
    setupExportPdf();
    setupConfirmModal();
    setupGlobalPalette();
    setupSaveLoad();
    setupUndoRedo();
    window.addEventListener('themechange', () => ChartBuilder.rerenderAll());
  }

  // ─── file import ────────────────────────────────────────────────────────
  function setupFileImport() {
    const dz = document.getElementById('dropZone');
    const input = document.getElementById('fileInput');
    dz.addEventListener('click', () => input.click());
    dz.addEventListener('dragover', e => {
      e.preventDefault();
      dz.classList.add('border-violet-500', 'bg-violet-50');
    });
    dz.addEventListener('dragleave', () => {
      dz.classList.remove('border-violet-500', 'bg-violet-50');
    });
    dz.addEventListener('drop', e => {
      e.preventDefault();
      dz.classList.remove('border-violet-500', 'bg-violet-50');
      if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
    });
    input.addEventListener('change', e => {
      if (e.target.files[0]) handleFile(e.target.files[0]);
    });
    document.getElementById('changeFileBtn').addEventListener('click', () => {
      if (ChartBuilder.getAll().length > 0) {
        confirm('Change file?', 'All charts will be cleared.', () => input.click());
      } else {
        input.click();
      }
    });
  }

  async function handleFile(file) {
    document.getElementById('parseSpinner').classList.remove('hidden');
    document.getElementById('headerConfirm').classList.add('hidden');
    try {
      const rows = await Parser.parseFile(file);
      if (rows.length < 2) {
        toast('File has no data rows.', 'error');
        document.getElementById('parseSpinner').classList.add('hidden');
        return;
      }
      fileName = file.name;
      const looks = Parser.looksLikeHeader(rows);
      pendingHeaderRows = rows;
      if (!looks) {
        document.getElementById('parseSpinner').classList.add('hidden');
        document.getElementById('headerConfirm').classList.remove('hidden');
      } else {
        finalizeDataset(true);
      }
    } catch (e) {
      console.error(e);
      toast('Failed to parse file: ' + e.message, 'error');
      document.getElementById('parseSpinner').classList.add('hidden');
    }
  }

  function finalizeDataset(hasHeader) {
    document.getElementById('headerConfirm').classList.add('hidden');
    const rows = pendingHeaderRows;
    pendingHeaderRows = null;
    let truncated = false;
    let workingRows = rows;
    if ((hasHeader ? rows.length - 1 : rows.length) > Parser.MAX_ROWS_DISPLAY) {
      workingRows = hasHeader
        ? [rows[0], ...rows.slice(1, Parser.MAX_ROWS_DISPLAY + 1)]
        : rows.slice(0, Parser.MAX_ROWS_DISPLAY);
      truncated = true;
    }
    dataset = Parser.buildDataset(workingRows, hasHeader);
    columns = Parser.analyzeColumns(dataset);

    document.getElementById('parseSpinner').classList.add('hidden');
    document.getElementById('dropZone').classList.add('hidden');
    document.getElementById('fileInfo').classList.remove('hidden');
    document.getElementById('fileName').textContent = fileName;
    document.getElementById('fileMeta').textContent = `${dataset.records.length} rows · ${dataset.headers.length} cols`;
    document.getElementById('columnsPanel').classList.remove('hidden');
    document.getElementById('globalPalettePanel').classList.remove('hidden');
    document.getElementById('addChartBtn').disabled = false;
    document.getElementById('dashboardSubtitle').textContent =
      `${dataset.records.length} rows · ${dataset.headers.length} columns from ${fileName}`;

    const banner = document.getElementById('rowBanner');
    if (truncated) {
      banner.classList.remove('hidden');
      document.getElementById('rowBannerText').textContent =
        `Showing first ${Parser.MAX_ROWS_DISPLAY} rows for performance.`;
      document.getElementById('rowBannerClose').onclick = () => banner.classList.add('hidden');
    } else {
      banner.classList.add('hidden');
    }

    renderColumns();
    renderPreview();
    renderStats();
    ChartBuilder.clear();
    undoStack.length = 0;
    updateUndoBtn();
    onChartChanged();

    if (dataset.records.length < 1) {
      toast('Single-row file: not enough data to chart.', 'error');
    }
  }

  function renderColumns() {
    const list = document.getElementById('columnsList');
    list.innerHTML = columns.map(c => {
      const stats = [];
      if (c.type === 'number' && c.min != null) stats.push(`min ${formatNum(c.min)}`, `max ${formatNum(c.max)}`);
      stats.push(`${c.uniqueCount} unique`);
      if (c.nullCount) stats.push(`${c.nullCount} null`);
      return `
        <div class="rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-2 ${c.allNull ? 'opacity-60' : ''}">
          <div class="flex items-center justify-between gap-2">
            <div class="text-sm font-medium truncate">${escapeHtml(c.name)}</div>
            <span class="type-chip type-${c.mixed ? 'mixed' : c.type}">${c.mixed ? 'mixed' : c.type}</span>
          </div>
          <div class="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">${stats.join(' · ')}${c.allNull ? ' · all null' : ''}</div>
        </div>`;
    }).join('');
  }

  function renderPreview() {
    const panel = document.getElementById('previewPanel');
    panel.classList.remove('hidden');
    const tbl = document.getElementById('previewTable');
    const head = `<thead><tr>${dataset.headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>`;
    const body = `<tbody>${dataset.records.slice(0, 10).map(r =>
      `<tr>${dataset.headers.map(h => {
        let v = r[h];
        if (v === null || v === undefined || v === '') return `<td class="text-gray-400 px-3 py-1.5">—</td>`;
        if (v instanceof Date) v = v.toLocaleDateString();
        return `<td class="px-3 py-1.5">${escapeHtml(String(v))}</td>`;
      }).join('')}</tr>`
    ).join('')}</tbody>`;
    tbl.innerHTML = head + body;

    document.getElementById('previewToggle').onclick = () => {
      const body = document.getElementById('previewBody');
      const btn = document.getElementById('previewToggle');
      const hidden = body.classList.toggle('hidden');
      btn.textContent = hidden ? 'Show' : 'Hide';
    };
  }

  // ─── stats (feature 3) ───────────────────────────────────────────────────
  function renderStats() {
    const panel = document.getElementById('statsPanel');
    if (!panel || !dataset || !columns) return;
    const numCols = columns.filter(c => c.type === 'number' && !c.allNull);
    if (!numCols.length) { panel.classList.add('hidden'); return; }
    panel.classList.remove('hidden');
    const list = document.getElementById('statsList');
    list.innerHTML = numCols.map(c => {
      const vals = dataset.records.map(r => Number(r[c.name])).filter(v => !isNaN(v));
      const sum = vals.reduce((a, b) => a + b, 0);
      const avg = vals.length ? sum / vals.length : 0;
      const sorted = [...vals].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      const median = sorted.length
        ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2)
        : 0;
      return `
        <div class="stats-row rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-2">
          <div class="text-xs font-medium truncate text-gray-700 dark:text-gray-300 mb-1.5">${escapeHtml(c.name)}</div>
          <div class="grid grid-cols-4 gap-1">
            <div class="stat-cell"><div class="stat-label">Min</div><div class="stat-val">${formatNum(c.min)}</div></div>
            <div class="stat-cell"><div class="stat-label">Max</div><div class="stat-val">${formatNum(c.max)}</div></div>
            <div class="stat-cell"><div class="stat-label">Avg</div><div class="stat-val">${formatNum(avg)}</div></div>
            <div class="stat-cell"><div class="stat-label">Med</div><div class="stat-val">${formatNum(median)}</div></div>
          </div>
        </div>`;
    }).join('');
  }

  // ─── sidebar toggle ─────────────────────────────────────────────────────
  function setupSidebarToggle() {
    const btn = document.getElementById('sidebarToggle');
    const sb  = document.getElementById('sidebar');
    const bd  = document.getElementById('sidebarBackdrop');
    btn.addEventListener('click', () => {
      const isOpen = sb.classList.toggle('open');
      bd?.classList.toggle('hidden', !isOpen);
    });
    bd?.addEventListener('click', () => {
      sb.classList.remove('open');
      bd.classList.add('hidden');
    });
  }

  function setupAddChart() {
    document.getElementById('addChartBtn').addEventListener('click', () => {
      if (!dataset) return;
      ChartBuilder.createCard(dataset, columns);
      onChartChanged();
    });
  }

  // ─── pdf export ──────────────────────────────────────────────────────────
  function setupExportPdf() {
    const btn  = document.getElementById('exportPdfBtn');
    const btnM = document.getElementById('exportPdfBtnMobile');
    const handle = () => {
      const charts = ChartBuilder.getAll().filter(c => c.config.generated);
      if (!charts.length) return;
      openDescModal(charts);
    };
    btn.addEventListener('click', handle);
    btnM.addEventListener('click', handle);

    document.getElementById('descModalClose').addEventListener('click', closeDescModal);
    document.getElementById('descCancelBtn').addEventListener('click', closeDescModal);
    document.getElementById('descExportBtn').addEventListener('click', () => runExport());
  }

  function openDescModal(charts) {
    const list = document.getElementById('descList');
    list.innerHTML = charts.map((c, i) => `
      <div class="space-y-1.5" data-chart-id="${c.id}">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-semibold truncate">${escapeHtml(c.config.title || `Chart ${i + 1}`)}</span>
          <button type="button" class="auto-gen-btn shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/40 border border-violet-200 dark:border-violet-800 transition-all" data-idx="${i}">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z"/></svg>
            Auto-generate
          </button>
        </div>
        <textarea class="desc-textarea w-full rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm px-3 py-2 resize-none focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 transition-all" rows="3" placeholder="Optional description for this chart…" data-idx="${i}"></textarea>
      </div>
    `).join('');

    list.querySelectorAll('.auto-gen-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = +btn.dataset.idx;
        const ta = list.querySelector(`.desc-textarea[data-idx="${idx}"]`);
        btn.textContent = '…';
        btn.disabled = true;
        setTimeout(() => {
          ta.value = ChartBuilder.autoDescribe(charts[idx]);
          btn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z"/></svg> Auto-generate`;
          btn.disabled = false;
        }, 120);
      });
    });

    document.getElementById('descModal').classList.remove('hidden');
  }

  function closeDescModal() {
    document.getElementById('descModal').classList.add('hidden');
  }

  async function runExport() {
    const charts = ChartBuilder.getAll().filter(c => c.config.generated);
    const list = document.getElementById('descList');
    const descriptions = charts.map((_, i) => {
      const ta = list.querySelector(`.desc-textarea[data-idx="${i}"]`);
      return ta ? ta.value.trim() : '';
    });

    closeDescModal();

    const btn  = document.getElementById('exportPdfBtn');
    const btnM = document.getElementById('exportPdfBtnMobile');
    const label = document.getElementById('exportPdfLabel');
    const original = label.textContent;
    label.innerHTML = `<span class="inline-flex items-center gap-2"><span class="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin inline-block"></span> Generating…</span>`;
    btn.disabled = true;
    btnM.disabled = true;
    try {
      await PDFExport.exportAll(dataset, fileName, descriptions);
    } catch (e) {
      toast('PDF export failed: ' + e.message, 'error');
    }
    label.textContent = original;
    onChartChanged();
  }

  // ─── save / load (feature 5) ─────────────────────────────────────────────
  function setupSaveLoad() {
    document.getElementById('saveDashBtn')?.addEventListener('click', saveDashboard);
    const loadInput = document.getElementById('loadDashInput');
    document.getElementById('loadDashBtn')?.addEventListener('click', () => loadInput?.click());
    loadInput?.addEventListener('change', e => {
      if (e.target.files[0]) { loadDashboard(e.target.files[0]); e.target.value = ''; }
    });
  }

  function saveDashboard() {
    const charts = ChartBuilder.getAll();
    if (!charts.length) { toast('No charts to save.', 'error'); return; }
    const payload = {
      version: 1,
      fileName,
      savedAt: new Date().toISOString(),
      charts: charts.map(s => s.config),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dataviz-${(fileName || 'dashboard').replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Dashboard saved.', 'info');
  }

  function loadDashboard(file) {
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const payload = JSON.parse(e.target.result);
        if (!dataset) { toast('Import a data file first, then load the dashboard.', 'error'); return; }
        ChartBuilder.clear();
        undoStack.length = 0;
        updateUndoBtn();
        (payload.charts || []).forEach(cfg => ChartBuilder.restoreCard(dataset, columns, cfg));
        onChartChanged();
        toast(`Loaded ${(payload.charts || []).length} chart(s).`, 'info');
      } catch (err) {
        toast('Failed to load dashboard: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
  }

  // ─── undo/redo (feature 8) ────────────────────────────────────────────────
  function pushHistory(state, type) {
    undoStack.push({
      type: type || 'update',
      id: state.id,
      config: JSON.parse(JSON.stringify(state.config)),
      dataset: state.dataset,
      columns: state.columns,
    });
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    updateUndoBtn();
  }

  function setupUndoRedo() {
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      }
    });
    document.getElementById('undoBtn')?.addEventListener('click', undo);
  }

  function undo() {
    if (!undoStack.length) return;
    const entry = undoStack.pop();
    if (entry.type === 'remove') {
      ChartBuilder.restoreCard(entry.dataset, entry.columns, entry.config);
    } else {
      ChartBuilder.revertCard(entry.id, entry.config);
    }
    onChartChanged();
    updateUndoBtn();
    toast('Undone', 'info');
  }

  function updateUndoBtn() {
    const btn = document.getElementById('undoBtn');
    if (btn) btn.disabled = undoStack.length === 0;
  }

  // ─── dashboard state ──────────────────────────────────────────────────────
  function onChartChanged() {
    const all = ChartBuilder.getAll();
    const generated = all.filter(c => c.config.generated);
    const empty = document.getElementById('emptyState');
    if (all.length === 0) empty.classList.remove('hidden');
    else empty.classList.add('hidden');

    document.getElementById('exportPdfBtn').disabled = generated.length === 0;
    document.getElementById('exportPdfBtnMobile').disabled = generated.length === 0;
    const saveBtn = document.getElementById('saveDashBtn');
    if (saveBtn) saveBtn.disabled = all.length === 0;
    updateUndoBtn();
  }

  function setupConfirmModal() {
    document.getElementById('confirmCancel').addEventListener('click', () => {
      document.getElementById('confirmModal').classList.add('hidden');
    });
    document.getElementById('headerYes').addEventListener('click', () => finalizeDataset(true));
    document.getElementById('headerNo').addEventListener('click', () => finalizeDataset(false));
  }

  function confirm(title, msg, onOk) {
    const modal = document.getElementById('confirmModal');
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMsg').textContent = msg;
    modal.classList.remove('hidden');
    const ok = document.getElementById('confirmOk');
    const handler = () => { modal.classList.add('hidden'); ok.removeEventListener('click', handler); onOk(); };
    ok.addEventListener('click', handler);
  }

  function setupGlobalPalette() {
    const wrap = document.getElementById('globalPaletteOptions');
    const render = () => {
      wrap.innerHTML = ThemeConfig.getPaletteNames().map(p => `
        <div class="palette-option ${ThemeConfig.getGlobalPalette() === p ? 'active':''}" data-gp="${p}">
          <div class="palette-swatches">
            ${ThemeConfig.getPalette(p).slice(0,5).map(c => `<div class="palette-swatch" style="background:${c}"></div>`).join('')}
          </div>
          <span class="text-xs">${p}</span>
        </div>
      `).join('');
      wrap.querySelectorAll('[data-gp]').forEach(el => {
        el.addEventListener('click', () => { ThemeConfig.setGlobalPalette(el.dataset.gp); render(); });
      });
    };
    render();
  }

  function toast(msg, kind = 'info') {
    const wrap = document.getElementById('toastWrap');
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = msg;
    wrap.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity 200ms'; }, 3500);
    setTimeout(() => t.remove(), 4000);
  }

  function formatNum(n) {
    if (typeof n !== 'number') return String(n);
    if (Math.abs(n) >= 1000) return n.toLocaleString();
    return Number(n.toFixed(2)).toString();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  return { init, onChartChanged, confirm, toast, pushHistory };
})();

document.addEventListener('DOMContentLoaded', Main.init);
