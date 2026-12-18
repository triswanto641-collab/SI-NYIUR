import { gunzipSync, gzipSync, unzipSync, zipSync } from 'fflate';
import { jsPDF } from 'jspdf';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export const GZIP_DATA_URL_PREFIX = 'data:application/x-ais-gzip;base64,';

export function isGzipCompressedDataUrl(dataUrl: string): boolean {
  return typeof dataUrl === 'string' && dataUrl.startsWith(GZIP_DATA_URL_PREFIX);
}

export function estimateBase64DataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

export function base64ToUint8(base64: string): Uint8Array | null {
  try {
    const clean = base64.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  const safeMime = (mimeType || 'application/octet-stream').trim();
  return `data:${safeMime};base64,${uint8ToBase64(bytes)}`;
}

/**
 * Transparently restores a losslessly gzip-compressed data URL back into
 * its exact original binary format & MIME type.
 */
export function decompressGzipDataUrlIfNeeded(
  dataUrl: string,
  originalMimeType: string
): string {
  if (!dataUrl || !isGzipCompressedDataUrl(dataUrl)) return dataUrl;
  const base64 = dataUrl.slice(GZIP_DATA_URL_PREFIX.length);
  const gzBytes = base64ToUint8(base64);
  if (!gzBytes) return dataUrl;
  try {
    const restored = gunzipSync(gzBytes);
    const safeMime =
      originalMimeType && originalMimeType !== 'application/x-ais-gzip'
        ? originalMimeType
        : 'application/octet-stream';
    return bytesToDataUrl(restored, safeMime);
  } catch {
    return dataUrl;
  }
}

export function calcSavingsPercent(originalBytes: number, compressedBytes: number): number {
  if (!originalBytes || originalBytes <= 0 || compressedBytes >= originalBytes) return 0;
  return Math.round(((originalBytes - compressedBytes) / originalBytes) * 100);
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function loadImageFromSrc(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Format gambar tidak dapat diproses oleh browser.'));
    img.src = src;
  });
}

function renderCanvasToJpegDataUrl(
  img: HTMLImageElement,
  maxDim: number,
  qualities: number[],
  targetChars: number
): string {
  let width = img.naturalWidth || 1200;
  let height = img.naturalHeight || 900;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let latest = '';
  for (const quality of qualities) {
    const candidate = canvas.toDataURL('image/jpeg', quality);
    latest = candidate;
    if (candidate.length <= targetChars) {
      return candidate;
    }
  }
  return latest;
}

export async function compressImageBytesSmart(params: {
  rawDataUrl: string;
  originalBytes: number;
  originalMimeType: string;
  originalFileName: string;
  preset: 'letter' | 'documentation';
}): Promise<{
  dataUrl: string;
  fileName: string;
  mimeType: string;
  compressedBytes: number;
  wasCompressed: boolean;
}> {
  const { rawDataUrl, originalBytes, originalMimeType, originalFileName, preset } = params;
  const img = await loadImageFromSrc(rawDataUrl);

  const steps =
    preset === 'letter'
      ? [
          { maxDim: 1600, qualities: [0.76, 0.64, 0.54], targetChars: 420000 },
          { maxDim: 1360, qualities: [0.64, 0.52], targetChars: 480000 },
          { maxDim: 1120, qualities: [0.56, 0.44], targetChars: 860000 },
        ]
      : [
          { maxDim: 1152, qualities: [0.72, 0.56, 0.44], targetChars: 205000 },
          { maxDim: 880, qualities: [0.62, 0.46], targetChars: 205000 },
          { maxDim: 680, qualities: [0.52, 0.38], targetChars: 750000 },
        ];

  let bestDataUrl = '';
  for (const step of steps) {
    const candidate = renderCanvasToJpegDataUrl(
      img,
      step.maxDim,
      step.qualities,
      step.targetChars
    );
    if (!candidate) continue;
    if (!bestDataUrl || candidate.length < bestDataUrl.length) {
      bestDataUrl = candidate;
    }
    if (candidate.length <= step.targetChars) {
      break;
    }
  }

  if (!bestDataUrl) {
    return {
      dataUrl: rawDataUrl,
      fileName: originalFileName,
      mimeType: originalMimeType,
      compressedBytes: originalBytes,
      wasCompressed: false,
    };
  }

  const candidateBytes = estimateBase64DataUrlBytes(bestDataUrl);
  const jpegName = originalFileName.replace(/\.[^.]+$/, '') + '.jpg';

  // For letter scans: keep original only if it is already smaller than compressed output.
  if (preset === 'letter' && candidateBytes >= originalBytes * 0.96) {
    return {
      dataUrl: rawDataUrl,
      fileName: originalFileName,
      mimeType: originalMimeType,
      compressedBytes: originalBytes,
      wasCompressed: false,
    };
  }

  // For documentation photos: keep original only if already tiny & smaller than JPEG output.
  if (
    preset === 'documentation' &&
    rawDataUrl.length <= 205000 &&
    candidateBytes >= originalBytes &&
    originalMimeType === 'image/jpeg'
  ) {
    return {
      dataUrl: rawDataUrl,
      fileName: originalFileName,
      mimeType: originalMimeType,
      compressedBytes: originalBytes,
      wasCompressed: false,
    };
  }

  return {
    dataUrl: bestDataUrl,
    fileName: jpegName.slice(0, 200),
    mimeType: 'image/jpeg',
    compressedBytes: candidateBytes,
    wasCompressed: candidateBytes < originalBytes,
  };
}

/**
 * Compresses a PDF into a genuine multi-page PDF document (preserving page count,
 * dimensions, and orientation) by re-encoding rendered pages at tuned JPEG quality.
 * Falls back to keeping original bytes whenever compression does not save space.
 */
export async function compressPdfBytesToRealPdf(params: {
  pdfBytes: Uint8Array;
  maxDataUrlChars?: number;
  maxPages?: number;
  preset: 'letter' | 'documentation';
  onProgress?: (text: string) => void;
}): Promise<{
  bytes: Uint8Array;
  dataUrl: string;
  compressedBytes: number;
  wasCompressed: boolean;
  pageCount: number;
}> {
  const { pdfBytes, maxDataUrlChars, preset, onProgress } = params;
  const maxPages = params.maxPages ?? (preset === 'letter' ? 20 : 12);
  const originalDataUrl = bytesToDataUrl(pdfBytes, 'application/pdf');
  const originalLen = pdfBytes.byteLength;

  // Skip rasterizing tiny crisp vector PDFs (< 90 KB) when no hard limit forces shrinking
  if (originalLen < 90 * 1024 && (!maxDataUrlChars || originalDataUrl.length <= maxDataUrlChars)) {
    return {
      bytes: pdfBytes,
      dataUrl: originalDataUrl,
      compressedBytes: originalLen,
      wasCompressed: false,
      pageCount: 0,
    };
  }

  try {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const pdf = await pdfjsLib.getDocument({ data: pdfBytes.slice() }).promise;
    const totalPages = pdf.numPages || 1;

    // Never truncate pages silently
    if (totalPages > maxPages) {
      return {
        bytes: pdfBytes,
        dataUrl: originalDataUrl,
        compressedBytes: originalLen,
        wasCompressed: false,
        pageCount: totalPages,
      };
    }

    const tiers =
      preset === 'letter'
        ? [
            { targetWidth: 1240, quality: 0.72 },
            { targetWidth: 1080, quality: 0.6 },
            { targetWidth: 920, quality: 0.5 },
          ]
        : [
            { targetWidth: 1120, quality: 0.68 },
            { targetWidth: 940, quality: 0.55 },
            { targetWidth: 780, quality: 0.44 },
            { targetWidth: 640, quality: 0.36 },
          ];

    let bestBytes: Uint8Array | null = null;
    let bestDataUrl = '';

    for (let t = 0; t < tiers.length; t++) {
      const tier = tiers[t];
      // For letters, keep the very first tier if it already beats original cleanly
      let outPdf: jsPDF | null = null;

      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        if (totalPages >= 3) {
          onProgress?.(`Mengompresi halaman PDF ${pageNum}/${totalPages}...`);
        }
        const page = await pdf.getPage(pageNum);
        const baseVp = page.getViewport({ scale: 1 });
        const ptW = Math.max(100, baseVp.width);
        const ptH = Math.max(100, baseVp.height);
        const orientation: 'portrait' | 'landscape' = ptW >= ptH ? 'landscape' : 'portrait';

        const scale = Math.min(2.0, Math.max(0.55, tier.targetWidth / Math.max(1, baseVp.width)));
        const renderVp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(renderVp.width));
        canvas.height = Math.max(1, Math.round(renderVp.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport: renderVp }).promise;
        const pageJpeg = canvas.toDataURL('image/jpeg', tier.quality);

        if (!outPdf) {
          outPdf = new jsPDF({
            orientation,
            unit: 'pt',
            format: [ptW, ptH],
            compress: true,
          });
        } else {
          outPdf.addPage([ptW, ptH], orientation);
        }
        outPdf.addImage(pageJpeg, 'JPEG', 0, 0, ptW, ptH, undefined, 'FAST');
      }

      if (!outPdf) break;
      const candidateBuf = outPdf.output('arraybuffer');
      const candidateBytes = new Uint8Array(candidateBuf);
      const candidateDataUrl = bytesToDataUrl(candidateBytes, 'application/pdf');

      if (!bestBytes || candidateBytes.byteLength < bestBytes.byteLength) {
        bestBytes = candidateBytes;
        bestDataUrl = candidateDataUrl;
      }

      const fitsHardLimit = !maxDataUrlChars || candidateDataUrl.length <= maxDataUrlChars;
      const savedEnough = candidateBytes.byteLength < originalLen * 0.92;

      // For letters: accept first crisp tier that saves meaningfully (avoid over-blurring).
      if (preset === 'letter' && fitsHardLimit && savedEnough) {
        return {
          bytes: candidateBytes,
          dataUrl: candidateDataUrl,
          compressedBytes: candidateBytes.byteLength,
          wasCompressed: true,
          pageCount: totalPages,
        };
      }

      // For documentation: accept first tier that fits under the Firestore limit and beats original.
      if (preset === 'documentation' && fitsHardLimit) {
        if (candidateBytes.byteLength < originalLen * 0.94 || originalDataUrl.length > (maxDataUrlChars || Infinity)) {
          return {
            bytes: candidateBytes,
            dataUrl: candidateDataUrl,
            compressedBytes: candidateBytes.byteLength,
            wasCompressed: candidateBytes.byteLength < originalLen,
            pageCount: totalPages,
          };
        }
        break;
      }
    }

    // If best compressed candidate beats original meaningfully, return it
    if (bestBytes && bestBytes.byteLength < originalLen * 0.92) {
      return {
        bytes: bestBytes,
        dataUrl: bestDataUrl,
        compressedBytes: bestBytes.byteLength,
        wasCompressed: true,
        pageCount: totalPages,
      };
    }

    return {
      bytes: pdfBytes,
      dataUrl: originalDataUrl,
      compressedBytes: originalLen,
      wasCompressed: false,
      pageCount: totalPages,
    };
  } catch {
    return {
      bytes: pdfBytes,
      dataUrl: originalDataUrl,
      compressedBytes: originalLen,
      wasCompressed: false,
      pageCount: 0,
    };
  }
}

/**
 * Optimizes OOXML Office documents (.docx, .xlsx, .pptx) by compressing heavy
 * embedded images inside `media/` and repacking the ZIP archive at DEFLATE level 9.
 * Output remains a 100% valid native Word/Excel/PowerPoint file.
 */
async function compressOoxmlBytes(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const entries = unzipSync(bytes);
    const updated: Record<string, Uint8Array> = {};
    let modified = false;

    for (const [entryPath, content] of Object.entries(entries)) {
      const isMediaImage =
        /(^|\/)media\/.+\.(jpe?g|png)$/i.test(entryPath) && content.byteLength > 60 * 1024;

      if (isMediaImage) {
        try {
          const isPng = /\.png$/i.test(entryPath);
          const mime = isPng ? 'image/png' : 'image/jpeg';
          const srcUrl = bytesToDataUrl(content, mime);
          const img = await loadImageFromSrc(srcUrl);
          if (!isPng) {
            // Keep same extension (.jpg/.jpeg) so XML relationships stay 100% valid
            const jpegUrl = renderCanvasToJpegDataUrl(img, 1400, [0.72, 0.58], 350000);
            const comma = jpegUrl.indexOf(',');
            const compressedBytes = comma !== -1 ? base64ToUint8(jpegUrl.slice(comma + 1)) : null;
            if (compressedBytes && compressedBytes.byteLength < content.byteLength * 0.9) {
              updated[entryPath] = compressedBytes;
              modified = true;
              continue;
            }
          }
        } catch {
          // Keep untouched entry on any image decode error
        }
      }
      updated[entryPath] = content;
    }

    const repacked = zipSync(updated, { level: 9 });
    if (repacked.byteLength < bytes.byteLength * (modified ? 0.97 : 0.95)) {
      return repacked;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Lossless gzip compression wrapper for non-image/non-PDF/other files
 * (and vector PDFs that didn't shrink via page optimization).
 * Always decoded transparently back to the exact original bytes on view/download.
 */
export function compressBytesLosslessGzipDataUrl(bytes: Uint8Array): {
  dataUrl: string;
  compressedBytes: number;
  wasCompressed: boolean;
} | null {
  try {
    const gz = gzipSync(bytes, { level: 9 });
    if (gz.byteLength >= bytes.byteLength * 0.9) {
      return null;
    }
    return {
      dataUrl: `${GZIP_DATA_URL_PREFIX}${uint8ToBase64(gz)}`,
      compressedBytes: gz.byteLength,
      wasCompressed: true,
    };
  } catch {
    return null;
  }
}

export async function compressLetterAttachmentFile(params: {
  file: File;
  inferredMimeType: string;
  onProgress?: (text: string) => void;
}): Promise<{
  fileName: string;
  fileMimeType: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  dataUrl: string;
  wasCompressed: boolean;
  compressionLabel: string;
}> {
  const { file, inferredMimeType, onProgress } = params;
  const originalFileName = file.name.slice(0, 200);
  const originalSizeBytes = file.size || 0;
  const lowerName = originalFileName.toLowerCase();
  const lowerMime = (inferredMimeType || '').toLowerCase();

  const isImage =
    lowerMime.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/i.test(lowerName);
  const isPdf = lowerMime.includes('pdf') || lowerName.endsWith('.pdf');
  const isOoxml = /\.(docx|xlsx|pptx)$/i.test(lowerName);

  // 1. Images (JPG, PNG, WebP, GIF, BMP)
  if (isImage) {
    onProgress?.('Mengompresi gambar surat...');
    const buffer = await file.arrayBuffer();
    const rawBytes = new Uint8Array(buffer);
    const rawDataUrl = bytesToDataUrl(rawBytes, inferredMimeType);
    try {
      const result = await compressImageBytesSmart({
        rawDataUrl,
        originalBytes: rawBytes.byteLength,
        originalMimeType: inferredMimeType,
        originalFileName,
        preset: 'letter',
      });
      return {
        fileName: result.fileName,
        fileMimeType: result.mimeType,
        originalSizeBytes: rawBytes.byteLength,
        compressedSizeBytes: result.compressedBytes,
        dataUrl: result.dataUrl,
        wasCompressed: result.wasCompressed,
        compressionLabel: result.wasCompressed ? 'Gambar dikompresi otomatis' : 'Ukuran sudah optimal',
      };
    } catch {
      return {
        fileName: originalFileName,
        fileMimeType: inferredMimeType,
        originalSizeBytes: rawBytes.byteLength,
        compressedSizeBytes: rawBytes.byteLength,
        dataUrl: rawDataUrl,
        wasCompressed: false,
        compressionLabel: 'Ukuran sudah optimal',
      };
    }
  }

  // 2. PDF documents (keep genuine .pdf; fallback to lossless gzip if vector PDF compresses well)
  if (isPdf) {
    onProgress?.('Mengoptimalkan & mengompresi PDF...');
    const buffer = await file.arrayBuffer();
    const rawBytes = new Uint8Array(buffer);
    const pdfRes = await compressPdfBytesToRealPdf({
      pdfBytes: rawBytes,
      preset: 'letter',
      maxPages: 20,
      onProgress,
    });

    if (pdfRes.wasCompressed) {
      return {
        fileName: originalFileName,
        fileMimeType: 'application/pdf',
        originalSizeBytes: rawBytes.byteLength,
        compressedSizeBytes: pdfRes.compressedBytes,
        dataUrl: pdfRes.dataUrl,
        wasCompressed: true,
        compressionLabel: 'PDF dikompresi otomatis',
      };
    }

    // Try lossless gzip for vector/text PDFs (transparently restored on view/download)
    const gz = compressBytesLosslessGzipDataUrl(rawBytes);
    if (gz) {
      return {
        fileName: originalFileName,
        fileMimeType: 'application/pdf',
        originalSizeBytes: rawBytes.byteLength,
        compressedSizeBytes: gz.compressedBytes,
        dataUrl: gz.dataUrl,
        wasCompressed: true,
        compressionLabel: 'PDF dikompresi tanpa hilang kualitas',
      };
    }

    return {
      fileName: originalFileName,
      fileMimeType: 'application/pdf',
      originalSizeBytes: rawBytes.byteLength,
      compressedSizeBytes: rawBytes.byteLength,
      dataUrl: pdfRes.dataUrl,
      wasCompressed: false,
      compressionLabel: 'Ukuran sudah optimal',
    };
  }

  // 3. OOXML Office Documents (.docx, .xlsx, .pptx)
  if (isOoxml) {
    onProgress?.('Mengompresi dokumen Office...');
    const buffer = await file.arrayBuffer();
    const rawBytes = new Uint8Array(buffer);
    const optimized = await compressOoxmlBytes(rawBytes);
    if (optimized) {
      return {
        fileName: originalFileName,
        fileMimeType: inferredMimeType,
        originalSizeBytes: rawBytes.byteLength,
        compressedSizeBytes: optimized.byteLength,
        dataUrl: bytesToDataUrl(optimized, inferredMimeType),
        wasCompressed: true,
        compressionLabel: 'Dokumen Office dikompresi otomatis',
      };
    }
    const gz = compressBytesLosslessGzipDataUrl(rawBytes);
    if (gz) {
      return {
        fileName: originalFileName,
        fileMimeType: inferredMimeType,
        originalSizeBytes: rawBytes.byteLength,
        compressedSizeBytes: gz.compressedBytes,
        dataUrl: gz.dataUrl,
        wasCompressed: true,
        compressionLabel: 'Dokumen dikompresi tanpa hilang kualitas',
      };
    }
    return {
      fileName: originalFileName,
      fileMimeType: inferredMimeType,
      originalSizeBytes: rawBytes.byteLength,
      compressedSizeBytes: rawBytes.byteLength,
      dataUrl: bytesToDataUrl(rawBytes, inferredMimeType),
      wasCompressed: false,
      compressionLabel: 'Ukuran sudah optimal',
    };
  }

  // 4. All other files (.doc, .xls, .ppt, .txt, .csv, .html, etc.) -> lossless gzip
  onProgress?.('Mengompresi file lampiran...');
  const buffer = await file.arrayBuffer();
  const rawBytes = new Uint8Array(buffer);
  const gz = compressBytesLosslessGzipDataUrl(rawBytes);
  if (gz) {
    return {
      fileName: originalFileName,
      fileMimeType: inferredMimeType,
      originalSizeBytes: rawBytes.byteLength,
      compressedSizeBytes: gz.compressedBytes,
      dataUrl: gz.dataUrl,
      wasCompressed: true,
      compressionLabel: 'File dikompresi tanpa hilang kualitas',
    };
  }

  return {
    fileName: originalFileName,
    fileMimeType: inferredMimeType,
    originalSizeBytes: originalSizeBytes || rawBytes.byteLength,
    compressedSizeBytes: rawBytes.byteLength,
    dataUrl: bytesToDataUrl(rawBytes, inferredMimeType),
    wasCompressed: false,
    compressionLabel: 'Ukuran sudah optimal',
  };
}
