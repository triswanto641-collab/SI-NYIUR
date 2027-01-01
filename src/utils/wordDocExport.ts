export type WordPaperSize = 'A4' | 'F4';
export type WordOrientation = 'portrait' | 'landscape';

export interface WordImageAsset {
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
}

export interface WordColumnSize {
  percent: number;
  pt: number;
  px: number;
}

export interface WordShellOptions {
  title: string;
  bodyHtml: string;
  paperSize?: WordPaperSize;
  orientation?: WordOrientation;
  marginMm?: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  fontFamily?: string;
  baseFontSizePt?: number;
}

const MM_TO_PT = 72 / 25.4;
const PT_TO_PX = 96 / 72;

export function getWordPrintableWidthPt(params?: {
  paperSize?: WordPaperSize;
  orientation?: WordOrientation;
  marginLeftMm?: number;
  marginRightMm?: number;
}): number {
  const paper = params?.paperSize ?? 'A4';
  const orientation = params?.orientation ?? 'portrait';
  const leftMm = params?.marginLeftMm ?? 15;
  const rightMm = params?.marginRightMm ?? 15;

  const pageWidthMm =
    paper === 'F4'
      ? orientation === 'landscape'
        ? 330
        : 215
      : orientation === 'landscape'
      ? 297
      : 210;

  return Math.max(240, (pageWidthMm - leftMm - rightMm) * MM_TO_PT);
}

export function escapeWordHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatWordCheckboxes(escapedText: string): string {
  return escapedText.replace(
    /([☐☑])/g,
    '<span style="font-family:\'Segoe UI Symbol\',\'DejaVu Sans\',\'Arial Unicode MS\',sans-serif;">$1</span>'
  );
}

export function fitImageDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  if (
    !Number.isFinite(naturalWidth) ||
    !Number.isFinite(naturalHeight) ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  ) {
    return { width: Math.round(maxWidth), height: Math.round(maxHeight) };
  }
  const ratio = Math.min(maxWidth / naturalWidth, maxHeight / naturalHeight);
  return {
    width: Math.max(1, Math.round(naturalWidth * ratio)),
    height: Math.max(1, Math.round(naturalHeight * ratio)),
  };
}

/**
 * Loads an image (relative URL, data URL, or WebP) and normalizes it into a
 * Word-safe PNG data URL with accurate natural dimensions so desktop Microsoft Word,
 * LibreOffice Writer, WPS Office, and Google Docs never stretch or drop images.
 */
export async function normalizeImageForWord(
  rawSrc?: string | null
): Promise<WordImageAsset | null> {
  const src = typeof rawSrc === 'string' ? rawSrc.trim() : '';
  if (!src) return null;

  let sourceUrl = src;
  if (!src.startsWith('data:')) {
    try {
      sourceUrl = new URL(src, window.location.origin).href;
    } catch {
      return null;
    }
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      if (!sourceUrl.startsWith('data:')) {
        el.crossOrigin = 'anonymous';
      }
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = sourceUrl;
    });

    const naturalWidth = img.naturalWidth || img.width || 0;
    const naturalHeight = img.naturalHeight || img.height || 0;
    if (naturalWidth <= 0 || naturalHeight <= 0) return null;

    const lowerPrefix = src.slice(0, 40).toLowerCase();
    const isAlreadyWordSafe =
      lowerPrefix.startsWith('data:image/png;base64,') ||
      lowerPrefix.startsWith('data:image/jpeg;base64,') ||
      lowerPrefix.startsWith('data:image/jpg;base64,');

    if (isAlreadyWordSafe) {
      return {
        dataUrl: src,
        naturalWidth,
        naturalHeight,
      };
    }

    const canvas = document.createElement('canvas');
    // Cap extreme dimensions so exported .doc stays fast and crisp
    const maxDim = 900;
    const scale = Math.min(1, maxDim / Math.max(naturalWidth, naturalHeight));
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    return {
      dataUrl: canvas.toDataURL('image/png'),
      naturalWidth,
      naturalHeight,
    };
  } catch {
    // Fallback if canvas is tainted or decoding fails on a pre-existing PNG/JPEG data URL
    const lowerPrefix = src.slice(0, 40).toLowerCase();
    if (
      lowerPrefix.startsWith('data:image/png;base64,') ||
      lowerPrefix.startsWith('data:image/jpeg;base64,') ||
      lowerPrefix.startsWith('data:image/jpg;base64,')
    ) {
      return {
        dataUrl: src,
        naturalWidth: 0,
        naturalHeight: 0,
      };
    }
    return null;
  }
}

/**
 * Measures the live rendered column width ratios of every table matching `selector`
 * inside a preview container so exported Word tables preserve the exact visual layout.
 */
export function measureRenderedTableColumnRatios(
  containerEl: HTMLElement | null,
  selector = 'table.print-table'
): number[][] {
  if (!containerEl) return [];
  const tables = Array.from(containerEl.querySelectorAll<HTMLTableElement>(selector));
  return tables.map((table) => {
    const headerCells = Array.from(
      table.querySelectorAll<HTMLTableCellElement>('thead tr:first-child > th')
    );
    const cells =
      headerCells.length > 0
        ? headerCells
        : Array.from(table.querySelectorAll<HTMLTableCellElement>('tr:first-child > th, tr:first-child > td'));

    if (cells.length === 0) return [];
    const widths = cells.map((c) => Math.max(0, c.getBoundingClientRect().width));
    const total = widths.reduce((sum, w) => sum + w, 0);
    if (total <= 0) return [];

    const ratios = widths.map((w) => w / total);
    const minRatio = 0.04;
    if (ratios.some((r) => r < minRatio)) {
      return [];
    }
    return ratios;
  });
}

function stripMarkdownWeightHint(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeWordTableColumnSizes(
  headers: string[],
  rows: string[][],
  totalWidthPt: number,
  measuredRatios?: number[]
): WordColumnSize[] {
  const colCount = Math.max(1, headers.length);

  let ratios: number[];
  if (colCount === 2) {
    // Matches the exact w-[32%] / w-[68%] identity layout in ModulKu preview & print view
    ratios = [0.32, 0.68];
  } else if (measuredRatios && measuredRatios.length === colCount) {
    const sum = measuredRatios.reduce((acc, v) => acc + v, 0);
    ratios = sum > 0 ? measuredRatios.map((v) => v / sum) : measuredRatios;
  } else {
    const weights = headers.map((header, colIdx) => {
      const cleanHeader = stripMarkdownWeightHint(header).toLowerCase();
      if (/^(no\.?|#|nomor)$/i.test(cleanHeader)) {
        return 0.55;
      }
      if (/^(jp|jam|alokasi|waktu|durasi|menit|skor|bobot|nilai|kode|kkm|kktp|level|tgl|tanggal)$/i.test(cleanHeader)) {
        return 0.95;
      }
      const headerLen = cleanHeader.length;
      const cellLens = rows.map((row) => stripMarkdownWeightHint(row[colIdx] || '').length);
      const maxCellLen = cellLens.length > 0 ? Math.max(...cellLens) : headerLen;
      const avgCellLen =
        cellLens.length > 0
          ? cellLens.reduce((acc, len) => acc + len, 0) / cellLens.length
          : headerLen;
      const blended = Math.max(headerLen, avgCellLen * 0.8 + maxCellLen * 0.25);
      return Math.min(4.2, Math.max(1.0, Math.sqrt(Math.max(4, blended)) / 3.2));
    });
    const totalWeight = weights.reduce((acc, w) => acc + w, 0) || colCount;
    ratios = weights.map((w) => w / totalWeight);
  }

  // Enforce a safe minimum width so Word never crushes a column unreadable
  const minPct = colCount >= 6 ? 7 : 8;
  const rawPcts = ratios.map((r) => Math.max(minPct, r * 100));
  const pctSum = rawPcts.reduce((acc, p) => acc + p, 0) || 100;
  const normalizedPcts = rawPcts.map((p) => (p / pctSum) * 100);

  return normalizedPcts.map((pct, idx) => {
    const roundedPct =
      idx === normalizedPcts.length - 1
        ? Number((100 - normalizedPcts.slice(0, -1).reduce((a, b) => a + Number(b.toFixed(2)), 0)).toFixed(2))
        : Number(pct.toFixed(2));
    const pt = Number(((totalWidthPt * roundedPct) / 100).toFixed(1));
    const px = Math.max(24, Math.round(pt * PT_TO_PX));
    return {
      percent: roundedPct,
      pt,
      px,
    };
  });
}

export function buildWordColGroupHtml(colSizes: WordColumnSize[]): string {
  return `<colgroup>${colSizes
    .map((c) => `<col width="${c.px}" style="width:${c.pt}pt;" />`)
    .join('')}</colgroup>`;
}

/**
 * Wraps body HTML in a full Microsoft Word / Office XML document envelope with
 * Print Layout mode, exact paper size (A4 / F4), exact page margins, and CSS resets
 * that eliminate unwanted Word reflow, missing table borders, or Web Layout drift.
 */
export function buildWordDocumentShell(options: WordShellOptions): string {
  const paper = options.paperSize ?? 'A4';
  const orientation = options.orientation ?? 'portrait';
  const margin = options.marginMm ?? {
    top: 14,
    right: 15,
    bottom: 14,
    left: 15,
  };
  const fontFamily = options.fontFamily ?? "'Segoe UI', Calibri, Arial, sans-serif";
  const baseFontSizePt = options.baseFontSizePt ?? 9.75;

  const sizeDecl =
    paper === 'F4'
      ? orientation === 'landscape'
        ? '330mm 215mm'
        : '215mm 330mm'
      : orientation === 'landscape'
      ? '297mm 210mm'
      : '210mm 297mm';

  return `<html xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns:m="http://schemas.microsoft.com/office/2004/12/omml" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
  <meta charset="utf-8" />
  <title>${escapeWordHtml(options.title)}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
      <w:ValidateAgainstSchemas/>
      <w:SaveIfXMLInvalid>false</w:SaveIfXMLInvalid>
      <w:IgnoreMixedContent>false</w:IgnoreMixedContent>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page WordSection1 {
      size: ${sizeDecl};
      mso-page-orientation: ${orientation};
      margin: ${margin.top}mm ${margin.right}mm ${margin.bottom}mm ${margin.left}mm;
      mso-header-margin: 8mm;
      mso-footer-margin: 8mm;
      mso-paper-source: 0;
    }
    div.WordSection1 {
      page: WordSection1;
    }
    body {
      font-family: ${fontFamily};
      font-size: ${baseFontSizePt}pt;
      color: #1e293b;
      line-height: 1.48;
      margin: 0;
      padding: 0;
      background-color: #ffffff;
    }
    p {
      margin: 0 0 6pt 0;
      mso-margin-top-alt: 0pt;
      mso-margin-bottom-alt: 6pt;
      mso-line-height-rule: at-least;
      line-height: 1.48;
    }
    h1, h2, h3, h4, h5, h6 {
      font-family: ${fontFamily};
      page-break-after: avoid;
      break-after: avoid;
    }
    table {
      border-collapse: collapse;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    thead {
      display: table-header-group;
    }
    tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    ul, ol {
      margin: 2pt 0 7pt 18pt;
      padding-left: 0;
    }
    li {
      margin: 1.5pt 0;
      mso-margin-top-alt: 1.5pt;
      mso-margin-bottom-alt: 1.5pt;
      line-height: 1.46;
    }
    code {
      font-family: Consolas, 'Courier New', monospace;
      font-size: 8.5pt;
      background-color: #f1f5f9;
      color: #1e3a8a;
    }
    img {
      border: 0;
      vertical-align: middle;
    }
  </style>
</head>
<body lang="ID">
  <div class="WordSection1">
    ${options.bodyHtml}
  </div>
</body>
</html>`;
}

export function downloadWordDocHtml(docHtml: string, filename: string): void {
  const safeName = filename.toLowerCase().endsWith('.doc') ? filename : `${filename}.doc`;
  const blob = new Blob(['\ufeff', docHtml], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
