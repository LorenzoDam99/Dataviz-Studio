// parser.js — file parsing + column type detection

const Parser = (() => {
  const MAX_ROWS_DISPLAY = 500;

  async function parseFile(file) {
    const buf = await file.arrayBuffer();
    let rows;
    if (file.name.toLowerCase().endsWith('.csv')) {
      const text = new TextDecoder().decode(buf);
      const wb = XLSX.read(text, { type: 'string' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: false });
    } else {
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });
    }
    rows = rows.filter(r => r && r.some(c => c !== null && c !== undefined && c !== ''));
    if (rows.length < 1) throw new Error('Empty file');
    return rows;
  }

  function looksLikeHeader(rows) {
    if (rows.length < 2) return true;
    const first = rows[0];
    const second = rows[1];
    let firstStringRatio = 0;
    let secondNumRatio = 0;
    first.forEach(c => { if (typeof c === 'string' && isNaN(Number(c))) firstStringRatio++; });
    second.forEach(c => { if (c !== null && (typeof c === 'number' || !isNaN(Number(c)))) secondNumRatio++; });
    firstStringRatio /= Math.max(first.length, 1);
    secondNumRatio /= Math.max(second.length, 1);
    return firstStringRatio > 0.5 && secondNumRatio > 0.3;
  }

  function buildDataset(rows, hasHeader) {
    const headers = hasHeader
      ? rows[0].map((c, i) => (c == null || c === '') ? `Column ${i+1}` : String(c))
      : rows[0].map((_, i) => `Column ${i+1}`);
    const dataRows = hasHeader ? rows.slice(1) : rows;
    const records = dataRows.map(r => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = r[i] === undefined ? null : r[i]; });
      return obj;
    });
    return { headers, records };
  }

  function detectType(values) {
    let numCount = 0, dateCount = 0, boolCount = 0, pctCount = 0, textCount = 0, total = 0;
    const types = new Set();
    for (const v of values) {
      if (v === null || v === undefined || v === '') continue;
      total++;
      if (typeof v === 'boolean' || v === 'true' || v === 'false' || v === 'TRUE' || v === 'FALSE') {
        boolCount++; types.add('boolean'); continue;
      }
      if (v instanceof Date && !isNaN(v.valueOf())) {
        dateCount++; types.add('date'); continue;
      }
      if (typeof v === 'string' && /^-?\d+(\.\d+)?\s*%$/.test(v.trim())) {
        pctCount++; types.add('percentage'); continue;
      }
      if (typeof v === 'number' && !isNaN(v)) {
        numCount++; types.add('number'); continue;
      }
      if (typeof v === 'string') {
        const trimmed = v.trim();
        const num = Number(trimmed);
        if (!isNaN(num) && trimmed !== '') {
          numCount++; types.add('number'); continue;
        }
        if (/^\d{4}-\d{1,2}-\d{1,2}/.test(trimmed) || /^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(trimmed)) {
          const d = new Date(trimmed);
          if (!isNaN(d.valueOf())) { dateCount++; types.add('date'); continue; }
        }
        textCount++; types.add('text');
      } else {
        textCount++; types.add('text');
      }
    }
    if (total === 0) return { type: 'text', allNull: true };
    if (types.size > 1) {
      const counts = { number: numCount, date: dateCount, boolean: boolCount, percentage: pctCount, text: textCount };
      const sorted = Object.entries(counts).sort((a,b) => b[1] - a[1]);
      const dominant = sorted[0][0];
      const dominantRatio = sorted[0][1] / total;
      if (dominantRatio < 0.85) return { type: dominant, mixed: true, allNull: false };
      return { type: dominant, mixed: false, allNull: false };
    }
    return { type: [...types][0], mixed: false, allNull: false };
  }

  function analyzeColumns(dataset) {
    const cols = dataset.headers.map(h => {
      const values = dataset.records.map(r => r[h]);
      const det = detectType(values);
      const nonNull = values.filter(v => v !== null && v !== undefined && v !== '');
      const unique = new Set(nonNull.map(v => v instanceof Date ? v.toISOString() : v));
      let min = null, max = null;
      if (det.type === 'number' && !det.allNull) {
        const nums = nonNull.map(v => typeof v === 'number' ? v : Number(v)).filter(n => !isNaN(n));
        if (nums.length) { min = Math.min(...nums); max = Math.max(...nums); }
      }
      return {
        name: h,
        type: det.type,
        mixed: det.mixed || false,
        allNull: det.allNull || false,
        nullCount: values.length - nonNull.length,
        uniqueCount: unique.size,
        min, max,
      };
    });
    return cols;
  }

  return { parseFile, looksLikeHeader, buildDataset, analyzeColumns, MAX_ROWS_DISPLAY };
})();
