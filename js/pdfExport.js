// pdfExport.js — PDF export using jsPDF + html2canvas

const PDFExport = (() => {
  async function exportAll(dataset, fileName, descriptions = []) {
    const cards = ChartBuilder.getAll().filter(c => c.config.generated);
    if (!cards.length) return;

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();

    const isDark = ThemeConfig.getDark();
    const bg     = isDark ? '#030712' : '#f9fafb';
    const fg     = isDark ? '#f9fafb' : '#111827';
    const muted  = isDark ? '#9ca3af' : '#6b7280';
    const accent = '#7c3aed';

    // Cover page
    pdf.setFillColor(bg);
    pdf.rect(0, 0, pageW, pageH, 'F');
    pdf.setTextColor(accent);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(36);
    pdf.text('DataViz Studio', 50, 100);
    pdf.setTextColor(fg);
    pdf.setFontSize(20);
    pdf.text('Report', 50, 130);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(12);
    pdf.setTextColor(muted);
    pdf.text(`Dataset: ${fileName || '—'}`, 50, 180);
    pdf.text(`Charts: ${cards.length}`, 50, 200);
    pdf.text(`Rows: ${dataset.records.length}`, 50, 220);
    pdf.text(`Generated: ${new Date().toLocaleString()}`, 50, 240);

    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      const desc = descriptions[i] || '';
      pdf.addPage();
      pdf.setFillColor(bg);
      pdf.rect(0, 0, pageW, pageH, 'F');

      // Title
      pdf.setTextColor(fg);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(16);
      pdf.text(c.config.title || `Chart ${i+1}`, 40, 46);

      // Description (if any)
      let chartTop = 60;
      if (desc) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(muted);
        const lines = pdf.splitTextToSize(desc, pageW - 80);
        pdf.text(lines, 40, 62);
        chartTop = 62 + lines.length * 14 + 4;
      }

      const canvas = c.dom.querySelector('canvas');
      try {
        const dataUrl = await canvasToImage(canvas, c.dom);
        const maxW = pageW - 80;
        const maxH = pageH - chartTop - 50;
        const ratio = canvas.width / canvas.height;
        let imgW = maxW;
        let imgH = imgW / ratio;
        if (imgH > maxH) { imgH = maxH; imgW = imgH * ratio; }
        const x = 40 + (maxW - imgW) / 2;
        pdf.addImage(dataUrl, 'PNG', x, chartTop, imgW, imgH);
      } catch (e) {
        console.warn('Chart capture failed', e);
      }

      // Footer
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(muted);
      const footer = `${fileName || 'dataset'}  ·  ${dataset.records.length} rows  ·  X: ${c.config.xAxis || '—'}  ·  Y: ${c.config.yAxes.join(', ') || '—'}  ·  ${new Date().toLocaleString()}`;
      pdf.text(footer, 40, pageH - 20);
    }

    const ts = new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
    const safeName = (fileName || 'dataset').replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '_');
    pdf.save(`dataviz-studio-${safeName}-${ts}.pdf`);
  }

  async function canvasToImage(canvas, container) {
    try {
      const opts = {
        backgroundColor: ThemeConfig.getDark() ? '#111827' : '#ffffff',
        scale: 3, logging: false, useCORS: true,
      };
      const c = await html2canvas(container.querySelector('.chart-area'), opts);
      return c.toDataURL('image/png');
    } catch {
      return canvas.toDataURL('image/png');
    }
  }

  return { exportAll };
})();
