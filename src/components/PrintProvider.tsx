import React, { createContext, useCallback, useContext, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';

export type PrintOrientation = 'landscape' | 'portrait';
export type PrintPaperSize = 'A4' | 'F4';

export interface PrintOptions {
  title?: string;
  orientation?: PrintOrientation;
  paperSize?: PrintPaperSize;
}

interface PrintContextValue {
  printDocument: (options?: PrintOptions) => void;
}

const PrintContext = createContext<PrintContextValue | null>(null);

export function usePrint(): PrintContextValue {
  const ctx = useContext(PrintContext);
  if (!ctx) {
    return {
      printDocument: () => {
        try {
          window.print();
        } catch {
          // Ignore if blocked
        }
      },
    };
  }
  return ctx;
}

function sanitizeFilename(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 80) || 'Dokumen_SI_NYIUR'
  );
}

function getPageSizeCss(paperSize: PrintPaperSize, orientation: PrintOrientation): string {
  if (paperSize === 'F4') {
    return orientation === 'landscape' ? '330mm 215mm' : '215mm 330mm';
  }
  return `A4 ${orientation}`;
}

function getPageMarginCss(paperSize: PrintPaperSize, orientation: PrintOrientation): string {
  if (paperSize === 'F4') return '8mm 10mm';
  if (paperSize === 'A4' && orientation === 'portrait') return '12mm 14mm';
  return '10mm 12mm';
}

function applyDynamicPageOrientation(
  orientation: PrintOrientation,
  paperSize: PrintPaperSize = 'A4'
): () => void {
  const styleEl = document.createElement('style');
  const margin = getPageMarginCss(paperSize, orientation);
  styleEl.setAttribute('data-print-orientation', `${paperSize}-${orientation}`);
  styleEl.textContent = `@media print { @page { size: ${getPageSizeCss(paperSize, orientation)}; margin: ${margin}; } }`;
  document.head.appendChild(styleEl);
  return () => {
    if (styleEl.parentNode) {
      styleEl.parentNode.removeChild(styleEl);
    }
  };
}

function collectPrintStylesCss(): string {
  const chunks: string[] = [];
  Array.from(document.styleSheets).forEach((sheet) => {
    try {
      const rules = sheet.cssRules;
      if (rules) {
        for (let i = 0; i < rules.length; i++) {
          chunks.push(rules[i].cssText);
        }
      }
    } catch {
      // Skip cross-origin stylesheets (e.g. Google Fonts)
    }
  });
  return chunks.join('\n');
}

async function imageToDataUrl(img: HTMLImageElement): Promise<string> {
  const src = img.getAttribute('src') || '';
  if (!src || src.startsWith('data:')) return src;
  try {
    const absoluteUrl = new URL(src, window.location.origin).href;
    const response = await fetch(absoluteUrl);
    if (!response.ok) return absoluteUrl;
    const blob = await response.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : absoluteUrl);
      reader.onerror = () => resolve(absoluteUrl);
      reader.readAsDataURL(blob);
    });
  } catch {
    try {
      return new URL(src, window.location.origin).href;
    } catch {
      return src;
    }
  }
}

async function buildStandalonePrintableHtml(
  sourceEl: HTMLElement,
  docTitle: string,
  orientation: PrintOrientation,
  paperSize: PrintPaperSize = 'A4'
): Promise<string> {
  const clone = sourceEl.cloneNode(true) as HTMLElement;

  // Remove non-printable elements from the cloned DOM
  clone.querySelectorAll('.no-print').forEach((el) => el.remove());

  // Make print-only elements visible
  clone.querySelectorAll('.print-only').forEach((el) => {
    el.classList.remove('print-only');
    (el as HTMLElement).style.display = 'block';
  });

  // Inline images as data URLs so downloaded HTML always shows the school logo offline
  const imgs = Array.from(clone.querySelectorAll('img'));
  await Promise.all(
    imgs.map(async (img) => {
      const dataUrl = await imageToDataUrl(img);
      if (dataUrl) img.setAttribute('src', dataUrl);
    })
  );

  const existingCss = collectPrintStylesCss();
  const isA4Portrait = paperSize === 'A4' && orientation === 'portrait';
  const pageMarginCss = getPageMarginCss(paperSize, orientation);
  const sheetMaxWidth = isA4Portrait ? '210mm' : '1120px';
  const sheetPadding = isA4Portrait ? '12mm 14mm' : '24px';

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${docTitle.replace(/</g, '&lt;')}</title>
  <style>
    ${existingCss}
    @page {
      size: ${getPageSizeCss(paperSize, orientation)};
      margin: ${pageMarginCss};
    }
    body {
      background: #f1f5f9;
      color: #0f172a;
      font-family: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;
      margin: 0;
      padding: 20px;
    }
    .standalone-toolbar {
      max-width: ${sheetMaxWidth};
      margin: 0 auto 16px auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 12px 16px;
    }
    .standalone-btn {
      background: #0F294A;
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 9px 16px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .standalone-sheet {
      width: 100%;
      max-width: ${sheetMaxWidth};
      box-sizing: border-box;
      margin: 0 auto;
      background: #ffffff;
      padding: ${sheetPadding};
      border-radius: 10px;
      border: 1px solid #cbd5e1;
    }
    .standalone-sheet .print-table-wrap {
      overflow-x: auto;
    }
    .standalone-sheet table.print-table {
      width: 100%;
      min-width: 0 !important;
      border-collapse: collapse;
      font-size: 11px;
    }
    .standalone-sheet table.print-table th,
    .standalone-sheet table.print-table td {
      border: 1px solid #64748b;
      padding: 4px 6px;
    }
    .standalone-sheet table.print-table thead th {
      background: #f1f5f9;
    }
    .standalone-sheet .signature-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 24px;
    }
    @media print {
      body {
        background: #ffffff;
        padding: 0;
      }
      .standalone-toolbar {
        display: none !important;
      }
      .standalone-sheet {
        max-width: none;
        border: none;
        border-radius: 0;
        padding: 0;
      }
    }
  </style>
</head>
<body>
  <div class="standalone-toolbar">
    <div style="font-size:13px;font-weight:600;color:#0F294A;">${docTitle.replace(/</g, '&lt;')}</div>
    <button class="standalone-btn" onclick="window.print()">Cetak / Simpan PDF</button>
  </div>
  <div class="standalone-sheet">
    ${clone.innerHTML}
  </div>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () {
        try { window.print(); } catch (e) {}
      }, 250);
    });
  </script>
</body>
</html>`;
}

export const PrintProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [fallbackState, setFallbackState] = useState<{
    open: boolean;
    title: string;
    orientation: PrintOrientation;
    paperSize: PrintPaperSize;
    previewHtml: string;
  }>({
    open: false,
    title: '',
    orientation: 'landscape',
    paperSize: 'A4',
    previewHtml: '',
  });
  const [downloadingHtml, setDownloadingHtml] = useState(false);

  const openFallbackModal = useCallback(
    (docTitle: string, orientation: PrintOrientation, paperSize: PrintPaperSize) => {
      const target = document.getElementById('print-workspace');
      let previewHtml = '';
      if (target) {
        const clone = target.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('.no-print').forEach((el) => el.remove());
        clone.querySelectorAll('.print-only').forEach((el) => {
          el.classList.remove('print-only');
          (el as HTMLElement).style.display = 'block';
        });
        previewHtml = clone.innerHTML;
      }
      setFallbackState({
        open: true,
        title: docTitle,
        orientation,
        paperSize,
        previewHtml,
      });
    },
    []
  );

  const printDocument = useCallback(
    (options?: PrintOptions) => {
      const docTitle = options?.title?.trim() || document.title || 'Dokumen SI-NYIUR';
      const orientation: PrintOrientation = options?.orientation || 'landscape';
      const paperSize: PrintPaperSize = options?.paperSize || 'A4';
      const previousTitle = document.title;
      const cleanupPageStyle = applyDynamicPageOrientation(orientation, paperSize);

      document.title = docTitle;

      let beforePrintFired = false;
      const onBeforePrint = () => {
        beforePrintFired = true;
      };
      const restoreAfterPrint = () => {
        document.title = previousTitle;
        cleanupPageStyle();
        window.removeEventListener('beforeprint', onBeforePrint);
        window.removeEventListener('afterprint', restoreAfterPrint);
      };

      window.addEventListener('beforeprint', onBeforePrint);
      window.addEventListener('afterprint', restoreAfterPrint);

      const start = performance.now();
      let threwError = false;
      try {
        window.print();
      } catch {
        threwError = true;
      }
      const elapsed = performance.now() - start;

      // If browser / sandboxed iframe silently ignored window.print(), beforeprint never fires
      // and window.print() returns almost instantaneously.
      window.setTimeout(() => {
        if (threwError || (!beforePrintFired && elapsed < 100)) {
          restoreAfterPrint();
          openFallbackModal(docTitle, orientation, paperSize);
        } else if (!beforePrintFired) {
          restoreAfterPrint();
        }
      }, 150);
    },
    [openFallbackModal]
  );

  const handleDownloadPrintableHtml = async () => {
    const target = document.getElementById('print-workspace');
    if (!target) return;
    setDownloadingHtml(true);
    try {
      const html = await buildStandalonePrintableHtml(
        target,
        fallbackState.title || 'Dokumen SI-NYIUR',
        fallbackState.orientation,
        fallbackState.paperSize
      );
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilename(fallbackState.title)}_Siap_Cetak.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setDownloadingHtml(false);
    }
  };

  const handleRetryNativePrint = () => {
    const cleanup = applyDynamicPageOrientation(
      fallbackState.orientation,
      fallbackState.paperSize
    );
    const prev = document.title;
    document.title = fallbackState.title || prev;
    try {
      window.print();
    } catch {
      // Ignore
    }
    window.setTimeout(() => {
      document.title = prev;
      cleanup();
    }, 500);
  };

  return (
    <PrintContext.Provider value={{ printDocument }}>
      {children}

      {fallbackState.open && (
        <div
          className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="print-fallback-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <h3 id="print-fallback-title" className="text-base font-bold text-navy-900">
                  Pratinjau Cetak Dokumen{' '}
                  {fallbackState.paperSize === 'F4' ? '(Kertas F4 / 330 × 215 mm)' : '(Kertas A4)'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Jendela pratinjau aplikasi membatasi dialog cetak langsung. Unduh dokumen siap cetak atau coba cetak browser secara langsung.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={downloadingHtml}
                  onClick={handleDownloadPrintableHtml}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                >
                  <Download className="h-4 w-4" />
                  <span>{downloadingHtml ? 'Menyiapkan...' : 'Unduh Dokumen Siap Cetak (.html)'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRetryNativePrint}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
                >
                  <Printer className="h-4 w-4" />
                  <span>Cetak Browser</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFallbackState((prev) => ({ ...prev, open: false }))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                  aria-label="Tutup pratinjau cetak"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-6">
              <div
                className={`print-fallback-preview mx-auto w-full rounded-lg border border-slate-200 bg-white shadow-sm ${
                  fallbackState.paperSize === 'A4' && fallbackState.orientation === 'portrait'
                    ? 'max-w-[210mm] px-6 py-6 sm:px-[14mm] sm:py-[12mm]'
                    : 'max-w-[1060px] p-6'
                }`}
                dangerouslySetInnerHTML={{ __html: fallbackState.previewHtml }}
              />
            </div>
          </div>
        </div>
      )}
    </PrintContext.Provider>
  );
};
