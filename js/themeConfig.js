// themeConfig.js — theme + palette configuration (no localStorage)

const ThemeConfig = (() => {
  let isDark = false;

  const PALETTES = {
    Violet: ['#7c3aed', '#a78bfa', '#c4b5fd', '#ddd6fe', '#5b21b6', '#4c1d95'],
    Ocean:  ['#0ea5e9', '#0284c7', '#38bdf8', '#7dd3fc', '#0369a1', '#075985'],
    Sunset: ['#f97316', '#fb923c', '#fbbf24', '#f59e0b', '#dc2626', '#ec4899'],
    Forest: ['#16a34a', '#22c55e', '#4ade80', '#65a30d', '#84cc16', '#10b981'],
    Monochrome: ['#111827', '#374151', '#6b7280', '#9ca3af', '#d1d5db', '#e5e7eb'],
  };

  let globalPaletteName = 'Violet';

  function init() {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    setDark(prefersDark);
    document.getElementById('themeToggle').addEventListener('click', () => setDark(!isDark));
  }

  function setDark(v) {
    isDark = v;
    document.documentElement.classList.toggle('dark', isDark);
    window.dispatchEvent(new CustomEvent('themechange', { detail: { isDark } }));
  }

  function getDark() { return isDark; }

  function getPalette(name) { return PALETTES[name] || PALETTES.Violet; }
  function getPaletteNames() { return Object.keys(PALETTES); }

  function setGlobalPalette(name) { globalPaletteName = name; }
  function getGlobalPalette() { return globalPaletteName; }

  function defaults() {
    return {
      fontColor: isDark ? '#e5e7eb' : '#111827',
      mutedColor: isDark ? '#9ca3af' : '#6b7280',
      gridColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
      surface: isDark ? '#111827' : '#ffffff',
    };
  }

  return { init, setDark, getDark, PALETTES, getPalette, getPaletteNames, setGlobalPalette, getGlobalPalette, defaults };
})();
