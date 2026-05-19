# DataViz Studio

A browser-based data visualization tool that turns Excel and CSV files into interactive charts — no installation, no backend, no dependencies to install.

## Features

- **File import** — drag & drop or browse `.xlsx`, `.xls`, `.csv` files
- **Interactive charts** — bar, line, pie, scatter and more via Chart.js
- **Column stats** — min, max, average, median for numeric columns
- **Color palettes** — global palette picker applied across all charts
- **PDF export** — export your dashboard as a PDF with optional per-chart descriptions
- **Save / Load dashboard** — serialize chart configs to JSON and reload them later
- **Undo** — step back through chart changes (Ctrl+Z)
- **Dark / Light mode** — persistent theme toggle
- **Responsive** — works on mobile with a collapsible sidebar

## Getting started

No build step required. Just open `index.html` in any modern browser.

```
git clone https://github.com/<your-username>/dataviz-studio.git
cd dataviz-studio
# open index.html in your browser
```

A sample dataset (`sample_sales_data.xlsx`) is included to try the tool immediately.

## Usage

1. Drop a `.xlsx`, `.xls`, or `.csv` file onto the sidebar drop zone
2. Click **Add Chart** to create a new chart card
3. Configure chart type, X/Y axes, title, and colors in the chart editor
4. Optionally click **Save** to export your layout as a `.json` file
5. Click **Export PDF** to download a PDF report of all charts

## Tech stack

| Library | Purpose |
|---|---|
| [Chart.js](https://www.chartjs.org/) | Chart rendering |
| [SheetJS](https://sheetjs.com/) | Excel / CSV parsing |
| [jsPDF](https://github.com/parallax/jsPDF) + [html2canvas](https://html2canvas.hertzen.com/) | PDF export |
| [Tailwind CSS](https://tailwindcss.com/) | Styling |
| [Inter](https://rsms.me/inter/) | Font |

All libraries are loaded from CDN — no `npm install` needed.

## License

MIT
