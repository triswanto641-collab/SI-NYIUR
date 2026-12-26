import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  LETTER_SIGNATURE_LAYOUT,
  MARGIN_PRESET_SPECS,
  PAPER_SIZE_SPECS,
  type LetterFormatSettings,
  type LetterheadConfig,
  type LetterKeyValueRow,
  type LetterStructuredContent,
} from '../data/letterTemplates';
import type { SchoolSettings } from '../types';
import { drawImageDataUrlInPdf, drawPrincipalSignatureInBoxPdf } from './schoolMedia';

async function loadImageUrlAsDataUrl(url: string | undefined | null): Promise<string | null> {
  const clean = typeof url === 'string' ? url.trim() : '';
  if (!clean) return null;
  if (clean.startsWith('data:image/')) return clean;
  try {
    const absUrl = new URL(clean, window.location.origin).href;
    const res = await fetch(absUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function sanitizePdfFilename(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^\w\s-]/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 90) || 'Surat_SDN_06'
  );
}

/**
 * Render and directly download a formal vector PDF matching the Generator Surat layout.
 * Works 100% offline with zero AI or server calls.
 */
export async function downloadGeneratedLetterPdf(params: {
  filename: string;
  letterhead: LetterheadConfig;
  content: LetterStructuredContent;
  format: LetterFormatSettings;
  manualBodyEnabled: boolean;
  manualBody: string;
  schoolSettings?: Pick<
    SchoolSettings,
    'ttdKepsek' | 'ttdKepsekScale' | 'ttdKepsekOffsetX' | 'ttdKepsekOffsetY'
  > | null;
}): Promise<string> {
  const {
    filename,
    letterhead,
    content,
    format,
    manualBodyEnabled,
    manualBody,
    schoolSettings,
  } = params;

  const paper = PAPER_SIZE_SPECS[format.paperSize];
  const margin = MARGIN_PRESET_SPECS[format.marginPreset];

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [paper.widthMm, paper.heightMm],
    compress: true,
  });

  const pageW = paper.widthMm;
  const pageH = paper.heightMm;
  const contentX = margin.leftMm;
  const contentW = pageW - margin.leftMm - margin.rightMm;
  const maxY = pageH - margin.bottomMm;

  const ptToMm = 0.352778;
  const baseFontPt = format.fontSizePt;
  const lineH = baseFontPt * ptToMm * Math.max(1.05, format.lineHeight * 1.18);
  const paraGap = Math.max(2.2, lineH * 0.55);

  let y = margin.topMm;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > maxY) {
      doc.addPage([paper.widthMm, paper.heightMm], 'portrait');
      y = margin.topMm;
    }
  };

  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);

  // ==================== KOP SEKOLAH ====================
  if (format.showKop) {
    const [pemdaDataUrl, schoolDataUrl] = await Promise.all([
      loadImageUrlAsDataUrl(letterhead.logoPemdaUrl),
      loadImageUrlAsDataUrl(letterhead.logoSekolahUrl),
    ]);

    const logoBox = 20;
    const kopTopY = y;
    const centerX = pageW / 2;

    if (pemdaDataUrl) {
      drawImageDataUrlInPdf(doc, pemdaDataUrl, contentX, kopTopY, logoBox, logoBox);
    }
    if (schoolDataUrl) {
      drawImageDataUrlInPdf(
        doc,
        schoolDataUrl,
        pageW - margin.rightMm - logoBox,
        kopTopY,
        logoBox,
        logoBox
      );
    }

    let textY = kopTopY + 4.2;
    const maxKopTextW = contentW - logoBox * 2 - 6;

    if (letterhead.pemerintahKabupaten.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(12);
      doc.text(letterhead.pemerintahKabupaten.trim().toUpperCase(), centerX, textY, {
        align: 'center',
        maxWidth: maxKopTextW,
      });
      textY += 5.2;
    }

    if (letterhead.dinasPendidikan.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(11);
      doc.text(letterhead.dinasPendidikan.trim().toUpperCase(), centerX, textY, {
        align: 'center',
        maxWidth: maxKopTextW,
      });
      textY += 4.6;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    const schoolTitle =
      letterhead.namaSekolah.trim().toUpperCase() ||
      'SEKOLAH DASAR NEGERI 06 NYIUR MELAMBAI';
    doc.text(schoolTitle, centerX, textY, {
      align: 'center',
      maxWidth: maxKopTextW,
    });
    textY += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    if (letterhead.alamat.trim()) {
      const addrLines = doc.splitTextToSize(letterhead.alamat.trim(), maxKopTextW) as string[];
      doc.text(addrLines, centerX, textY, { align: 'center' });
      textY += addrLines.length * 3.6;
    }
    if (letterhead.kontak.trim()) {
      const contactLines = doc.splitTextToSize(letterhead.kontak.trim(), maxKopTextW) as string[];
      doc.text(contactLines, centerX, textY, { align: 'center' });
      textY += contactLines.length * 3.6;
    }

    const metaY = Math.max(kopTopY + logoBox + 3.2, textY + 2.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    if (letterhead.npsn.trim()) {
      doc.text(`NPSN: ${letterhead.npsn.trim()}`, contentX, metaY, { align: 'left' });
    }
    if (letterhead.akreditasi.trim()) {
      doc.text(`Akreditasi : ${letterhead.akreditasi.trim()}`, centerX, metaY, {
        align: 'center',
      });
    }
    if (letterhead.nss.trim()) {
      doc.text(`NSS: ${letterhead.nss.trim()}`, pageW - margin.rightMm, metaY, {
        align: 'right',
      });
    }

    const lineY = metaY + 2.0;
    doc.setLineWidth(0.75);
    doc.line(contentX, lineY, pageW - margin.rightMm, lineY);
    doc.setLineWidth(0.25);
    doc.line(contentX, lineY + 1.1, pageW - margin.rightMm, lineY + 1.1);

    y = lineY + 6.8;
  }

  // ==================== HEADER JUDUL / MEMO ====================
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(baseFontPt);

  if (content.layout === 'centered-title' && content.title) {
    const titleUpper = content.title.toUpperCase();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(baseFontPt + 1.5);
    const titleW = doc.getTextWidth(titleUpper);
    const cx = pageW / 2;
    doc.text(titleUpper, cx, y, { align: 'center' });
    doc.setLineWidth(0.35);
    doc.line(cx - titleW / 2, y + 0.9, cx + titleW / 2, y + 0.9);
    y += 5.2;

    if (content.subtitleNomor) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(baseFontPt);
      doc.text(content.subtitleNomor, cx, y, { align: 'center' });
      y += 6.5;
    } else {
      y += 3;
    }
  } else if (content.layout === 'official-memo') {
    const memoRows = content.memoRows || [];
    const dateStr = content.signaturePlaceDate;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(baseFontPt);
    doc.text(dateStr, pageW - margin.rightMm, y, { align: 'right' });

    let memoY = y;
    for (const row of memoRows) {
      doc.text(row.label, contentX, memoY);
      doc.text(':', contentX + 20, memoY);
      const wrapped = doc.splitTextToSize(row.value || '-', contentW - 76) as string[];
      doc.text(wrapped, contentX + 23.5, memoY);
      memoY += Math.max(1, wrapped.length) * lineH;
    }
    y = memoY + 4;

    if (content.recipientLines && content.recipientLines.length > 0) {
      doc.text('Kepada Yth.', contentX, y);
      y += lineH;
      for (const line of content.recipientLines) {
        const wrapped = doc.splitTextToSize(line, contentW * 0.65) as string[];
        doc.text(wrapped, contentX, y);
        y += wrapped.length * lineH;
      }
      y += 4;
    }
  }

  // ==================== BODY HELPERS ====================
  const drawParagraph = (text: string, extraGap = paraGap) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(baseFontPt);
    const lines = doc.splitTextToSize(clean, contentW) as string[];
    ensureSpace(lines.length * lineH);
    if (lines.length > 1) {
      doc.text(clean, contentX, y, {
        align: 'justify',
        maxWidth: contentW,
        lineHeightFactor: lineH / (baseFontPt * ptToMm),
      });
    } else {
      doc.text(lines[0] || clean, contentX, y);
    }
    y += lines.length * lineH + extraGap;
  };

  const drawKeyValueRows = (rows: LetterKeyValueRow[] | undefined, indentMm = 0, labelColW = 46) => {
    if (!rows || rows.length === 0) return;
    const xLabel = contentX + indentMm;
    const xColon = xLabel + labelColW;
    const xVal = xColon + 3.5;
    const valW = Math.max(40, pageW - margin.rightMm - xVal);

    for (const row of rows) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(baseFontPt);
      const valLines = doc.splitTextToSize(row.value || '-', valW) as string[];
      const rowH = Math.max(1, valLines.length) * (lineH * 0.96);
      ensureSpace(rowH);
      doc.text(row.label, xLabel, y);
      doc.text(':', xColon, y);
      doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
      doc.text(valLines, xVal, y);
      y += rowH;
    }
    doc.setFont('helvetica', 'normal');
    y += paraGap * 0.85;
  };

  // ==================== BODY ====================
  if (manualBodyEnabled) {
    const paragraphs = String(manualBody || '').split(/\r?\n/);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(baseFontPt);
    for (const p of paragraphs) {
      if (!p.trim()) {
        y += lineH * 0.6;
        continue;
      }
      const lines = doc.splitTextToSize(p, contentW) as string[];
      ensureSpace(lines.length * lineH);
      doc.text(lines, contentX, y);
      y += lines.length * lineH;
    }
    y += 3;
  } else {
    if (content.greeting) drawParagraph(content.greeting, paraGap * 0.7);
    for (const p of content.openingParagraphs) drawParagraph(p);
    if (content.introRows && content.introRows.length > 0) {
      drawKeyValueRows(content.introRows, 4, 44);
    }
    if (content.beforeDetailParagraphs) {
      for (const p of content.beforeDetailParagraphs) drawParagraph(p);
    }
    if (content.detailRows && content.detailRows.length > 0) {
      drawKeyValueRows(content.detailRows, 4, 46);
    }
    if (content.collectiveTables && content.collectiveTables.length > 0) {
      for (const tbl of content.collectiveTables) {
        const cols =
          tbl.columns && tbl.columns.length > 0
            ? tbl.columns
            : ['Nama Siswa', 'NISN', 'Kelas', 'Tempat, Tgl. Lahir', 'Keterangan'];
        const titleText = tbl.title.trim();

        // Keep table title together with header & at least first row
        if (titleText) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(baseFontPt);
          const titleLines = doc.splitTextToSize(titleText, contentW) as string[];
          ensureSpace(titleLines.length * lineH + 18);
          doc.text(titleLines, contentX, y);
          y += titleLines.length * (lineH * 0.92) + 1.2;
        }

        const headRow = ['No', ...cols.map((c, idx) => c.trim() || `Kolom ${idx + 1}`)];
        const tableBody =
          tbl.rows.length === 0
            ? [['-', 'Belum ada baris data ditambahkan.', ...cols.slice(1).map(() => '-')]]
            : tbl.rows.map((row, rIdx) => [
                String(rIdx + 1),
                ...cols.map((_, cIdx) => row.cells[cIdx] || '-'),
              ]);

        const columnStyles: Record<
          number,
          { halign?: 'left' | 'center' | 'right'; fontStyle?: 'normal' | 'bold'; cellWidth?: number }
        > = {
          0: { halign: 'center', cellWidth: 9 },
        };
        cols.forEach((col, cIdx) => {
          const lower = col.toLowerCase();
          const styleObj: {
            halign?: 'left' | 'center' | 'right';
            fontStyle?: 'normal' | 'bold';
            cellWidth?: number;
          } = {};
          if (
            lower.includes('nisn') ||
            lower.includes('nis') ||
            lower.includes('kelas') ||
            lower === 'no' ||
            lower.includes('jk')
          ) {
            styleObj.halign = 'center';
          }
          if (lower.includes('nama')) {
            styleObj.fontStyle = 'bold';
          }
          if (cols.length <= 5) {
            if (lower.includes('nisn')) styleObj.cellWidth = 24;
            else if (lower.includes('kelas')) styleObj.cellWidth = 18;
            else if (lower.includes('lahir') || lower.includes('ttl')) styleObj.cellWidth = 34;
            else if (lower.includes('keterangan')) styleObj.cellWidth = 30;
          }
          columnStyles[cIdx + 1] = styleObj;
        });

        const pdfTableFontSize =
          cols.length >= 7
            ? Math.max(6.8, baseFontPt - 3.2)
            : cols.length === 6
              ? Math.max(7.4, baseFontPt - 2.3)
              : Math.max(8, baseFontPt - 1.5);

        autoTable(doc, {
          startY: y,
          margin: {
            left: margin.leftMm,
            right: margin.rightMm,
            top: margin.topMm,
            bottom: margin.bottomMm,
          },
          head: [headRow],
          body: tableBody,
          showHead: 'everyPage',
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: pdfTableFontSize,
            textColor: [0, 0, 0],
            lineColor: [0, 0, 0],
            lineWidth: 0.2,
            cellPadding: cols.length >= 6 ? 1.4 : 1.8,
            valign: 'top',
            overflow: 'linebreak',
          },
          headStyles: {
            fillColor: [241, 245, 249],
            textColor: [0, 0, 0],
            fontStyle: 'bold',
            halign: 'center',
            valign: 'middle',
          },
          columnStyles,
        });

        const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
          ?.finalY;
        y = (typeof finalY === 'number' ? finalY : y) + paraGap + 1.8;
      }
      doc.setFont('helvetica', 'normal');
    }
    if (content.secondaryHeading) {
      drawParagraph(content.secondaryHeading, paraGap * 0.6);
    }
    if (content.secondaryRows && content.secondaryRows.length > 0) {
      drawKeyValueRows(content.secondaryRows, 4, 46);
    }
    if (content.middleParagraphs) {
      for (const p of content.middleParagraphs) drawParagraph(p);
    }
    if (content.numberedList && content.numberedList.length > 0) {
      if (content.numberedListTitle) {
        drawParagraph(content.numberedListTitle, paraGap * 0.35);
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(baseFontPt);
      content.numberedList.forEach((item, idx) => {
        const prefix = `${idx + 1}.`;
        const textLines = doc.splitTextToSize(item, contentW - 7) as string[];
        const h = textLines.length * (lineH * 0.94);
        ensureSpace(h);
        doc.text(prefix, contentX + 1, y);
        doc.text(textLines, contentX + 7, y);
        y += h;
      });
      y += paraGap * 0.7;
    }
    for (const p of content.closingParagraphs) drawParagraph(p);
  }

  // ==================== SIGNATURE BLOCK (identik dengan Preview & Print dalam satuan mm) ====================
  const roleLineH = baseFontPt * ptToMm * 1.2;
  const sigBlockH = content.signatureNip.trim() ? 39 : 35;
  ensureSpace(sigBlockH + (content.replySlip ? 10 : 0));

  const sigW = LETTER_SIGNATURE_LAYOUT.boxWidthMm;
  const sigX = pageW - margin.rightMm - sigW;
  y += content.replySlip ? 5 : 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(baseFontPt);
  if (content.layout === 'centered-title') {
    doc.text(content.signaturePlaceDate, sigX, y);
    y += baseFontPt * ptToMm * format.lineHeight + 0.6;
  }

  const roleBaselineY = y;
  const roleLines = doc.splitTextToSize(content.signatureRole, sigW) as string[];
  doc.text(roleLines, sigX, roleBaselineY);
  // Bottom edge of the role paragraph box (matches CSS leading-[1.2] mb-0)
  const roleBottomY =
    roleBaselineY +
    (Math.max(1, roleLines.length) - 1) * roleLineH +
    baseFontPt * ptToMm * 0.28;
  const sigSlotCenterY = roleBottomY + LETTER_SIGNATURE_LAYOUT.sigAreaHeightMm / 2;
  const sigSlotBottomY = roleBottomY + LETTER_SIGNATURE_LAYOUT.sigAreaHeightMm;

  const hasTtd =
    format.showPrincipalSignature &&
    Boolean(schoolSettings?.ttdKepsek && schoolSettings.ttdKepsek.startsWith('data:image/'));
  if (hasTtd && schoolSettings) {
    drawPrincipalSignatureInBoxPdf(doc, schoolSettings, sigX, sigSlotCenterY, {
      align: 'left',
      maxWidthMm: LETTER_SIGNATURE_LAYOUT.sigImageWidthMm,
      maxHeightMm: LETTER_SIGNATURE_LAYOUT.sigImageHeightMm,
      baseOffsetYMm: LETTER_SIGNATURE_LAYOUT.sigBaseOffsetYMm,
      pxToMm: LETTER_SIGNATURE_LAYOUT.pxToMm,
    });
  }
  y = sigSlotBottomY + baseFontPt * ptToMm * 0.92;

  const signerName = content.signatureName || '........................................';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(baseFontPt);
  const nameW = doc.getTextWidth(signerName);
  doc.text(signerName, sigX, y);
  doc.setLineWidth(0.3);
  doc.line(sigX, y + 0.7, sigX + nameW, y + 0.7);
  y += baseFontPt * ptToMm * 1.15 + 0.6;

  if (content.signatureNip.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(baseFontPt * 0.94);
    doc.text(`NIP. ${content.signatureNip.trim()}`, sigX, y);
    y += baseFontPt * ptToMm * 1.05;
  }

  // ==================== REPLY SLIP (SURAT PINDAH SEKOLAH) ====================
  if (content.replySlip) {
    const slip = content.replySlip;
    const slipHeightMm = 76;
    ensureSpace(slipHeightMm);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(Math.min(10, baseFontPt));
    const instrLines = doc.splitTextToSize(slip.instruction, contentW) as string[];
    doc.text(instrLines, contentX, y);
    y += instrLines.length * 4.2 + 2;

    // Dashed horizontal divider
    doc.setLineDashPattern([1, 1.2], 0);
    doc.setLineWidth(0.25);
    doc.line(contentX, y, pageW - margin.rightMm, y);
    doc.setLineDashPattern([], 0);
    y += 6;

    // NSS + 12 square boxes
    const boxSize = 5.6;
    const totalBoxesW = slip.nssBoxesCount * boxSize;
    const boxesStartX = pageW - margin.rightMm - totalBoxesW;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('NSS', boxesStartX - 3, y + 4.1, { align: 'right' });
    doc.setLineWidth(0.25);
    for (let i = 0; i < slip.nssBoxesCount; i++) {
      doc.rect(boxesStartX + i * boxSize, y, boxSize, boxSize);
    }
    y += boxSize + 6.5;

    // Dotted fill-in lines
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(Math.min(10, baseFontPt - 0.5));
    const dotLine = '..........................................................................';
    for (const label of slip.fields) {
      ensureSpace(6);
      doc.text(label, contentX, y);
      doc.text(':', contentX + 44, y);
      doc.text(dotLine, contentX + 47, y);
      y += 5.4;
    }
  }

  const finalName = `${sanitizePdfFilename(filename)}.pdf`;
  doc.save(finalName);
  return finalName;
}
