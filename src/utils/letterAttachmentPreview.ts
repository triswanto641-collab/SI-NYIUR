import { unzipSync, strFromU8 } from 'fflate';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import * as XLSX from 'xlsx';

export const MAX_LETTER_DATA_URL_LENGTH = 910000;
export const LETTER_CHUNK_MAX_CHARS = 750000;
export const MAX_LETTER_CHUNKS = 12;
export const MAX_LETTER_RAW_FILE_BYTES = 6 * 1024 * 1024; // 6 MB exact original file limit

export function inferMimeTypeFromFileName(fileName: string, fallbackMime = ''): string {
  const cleanFallback = String(fallbackMime || '').trim();
  if (cleanFallback && cleanFallback !== 'application/octet-stream') {
    return cleanFallback.slice(0, 120);
  }
  const ext = String(fileName || '').toLowerCase().split('.').pop() || '';
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'bmp':
      return 'image/bmp';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'doc':
      return 'application/msword';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'xls':
      return 'application/vnd.ms-excel';
    case 'pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case 'ppt':
      return 'application/vnd.ms-powerpoint';
    case 'csv':
      return 'text/csv';
    case 'txt':
      return 'text/plain';
    default:
      return cleanFallback || 'application/octet-stream';
  }
}

export function formatLetterFileSize(bytes: number): string {
  const safe = Number(bytes) || 0;
  if (safe <= 0) return '';
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${Math.max(1, Math.round(safe / 1024))} KB`;
  return `${(safe / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export function hasStoredLetterAttachment(letter: {
  fileDataUrl?: string;
  fileChunkCount?: number;
}): boolean {
  return Boolean(letter.fileDataUrl || (letter.fileChunkCount && letter.fileChunkCount > 0));
}

const pdfThumbCache = new Map<string, string>();
const pdfPagesCache = new Map<string, { pages: string[]; totalPages: number }>();

export function decodeDataUrlToBytes(
  dataUrl: string
): { mimeType: string; bytes: Uint8Array } | null {
  if (!dataUrl) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = header.match(/^data:([^;]+)/i);
  const mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  try {
    const base64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { mimeType, bytes };
  } catch {
    return null;
  }
}

export function isImageLetterAttachment(params: {
  fileMimeType?: string;
  fileName?: string;
  fileDataUrl?: string;
}): boolean {
  const mime = (params.fileMimeType || '').toLowerCase();
  const name = (params.fileName || '').toLowerCase();
  const url = (params.fileDataUrl || '').toLowerCase();
  return (
    mime.startsWith('image/') ||
    url.startsWith('data:image/') ||
    (!url.startsWith('data:application/pdf') && /\.(png|jpe?g|webp|gif|bmp)$/i.test(name))
  );
}

export function isPdfLetterAttachment(params: {
  fileMimeType?: string;
  fileName?: string;
  fileDataUrl?: string;
}): boolean {
  const mime = (params.fileMimeType || '').toLowerCase();
  const name = (params.fileName || '').toLowerCase();
  const url = (params.fileDataUrl || '').toLowerCase();
  if (url.startsWith('data:image/')) return false;
  return (
    url.startsWith('data:application/pdf') ||
    mime.includes('pdf') ||
    name.endsWith('.pdf')
  );
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Gagal membaca file lampiran.'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageDataUrlForLetter(
  file: File,
  maxLength = MAX_LETTER_DATA_URL_LENGTH
): Promise<{ dataUrl: string; mimeType: string }> {
  const rawUrl = await readFileAsDataUrl(file);
  if (rawUrl && rawUrl.length <= maxLength) {
    return { dataUrl: rawUrl, mimeType: file.type || 'image/jpeg' };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      for (const maxDim of [1600, 1280, 960]) {
        let width = img.naturalWidth || 1000;
        let height = img.naturalHeight || 1000;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: '', mimeType: file.type || '' });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        for (const quality of [0.82, 0.68, 0.52, 0.38]) {
          const compressed = canvas.toDataURL('image/jpeg', quality);
          if (compressed.length <= maxLength) {
            resolve({ dataUrl: compressed, mimeType: 'image/jpeg' });
            return;
          }
        }
      }
      resolve({ dataUrl: '', mimeType: file.type || '' });
    };
    img.onerror = () => resolve({ dataUrl: '', mimeType: file.type || '' });
    img.src = rawUrl;
  });
}

export async function rasterizeLargePdfToJpegDataUrl(
  file: File,
  maxLength = MAX_LETTER_DATA_URL_LENGTH
): Promise<{ dataUrl: string; pageCount: number; renderedPages: number } | null> {
  try {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
    const totalPages = pdf.numPages || 1;
    const pagesToRender = Math.min(totalPages, 4);

    const pageCanvases: HTMLCanvasElement[] = [];
    for (let pageNum = 1; pageNum <= pagesToRender; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const targetWidth = 1050;
      const scale = Math.min(1.8, Math.max(0.7, targetWidth / Math.max(1, baseViewport.width)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        pageCanvases.push(canvas);
      }
    }

    if (pageCanvases.length === 0) return null;

    const gap = 14;
    const rawTotalWidth = Math.max(...pageCanvases.map((c) => c.width));
    const rawTotalHeight =
      pageCanvases.reduce((sum, c) => sum + c.height, 0) + gap * Math.max(0, pageCanvases.length - 1);

    for (const scaleFactor of [1, 0.78, 0.62]) {
      const outH = Math.min(5400, Math.max(320, Math.round(rawTotalHeight * scaleFactor)));
      const effectiveScale = outH < rawTotalHeight * scaleFactor ? outH / rawTotalHeight : scaleFactor;
      const finalW = Math.max(320, Math.round(rawTotalWidth * effectiveScale));
      const finalH = Math.max(320, Math.round(rawTotalHeight * effectiveScale));

      const composite = document.createElement('canvas');
      composite.width = finalW;
      composite.height = finalH;
      const ctx = composite.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, 0, finalW, finalH);

      let offsetY = 0;
      for (const pc of pageCanvases) {
        const drawW = Math.round(pc.width * effectiveScale);
        const drawH = Math.round(pc.height * effectiveScale);
        const offsetX = Math.round((finalW - drawW) / 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(offsetX, offsetY, drawW, drawH);
        ctx.drawImage(pc, offsetX, offsetY, drawW, drawH);
        offsetY += drawH + Math.round(gap * effectiveScale);
      }

      for (const quality of [0.78, 0.64, 0.5, 0.36]) {
        const jpeg = composite.toDataURL('image/jpeg', quality);
        if (jpeg.length <= maxLength) {
          return { dataUrl: jpeg, pageCount: totalPages, renderedPages: pageCanvases.length };
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function renderPdfPage1Thumbnail(
  cacheKey: string,
  fileDataUrl: string
): Promise<string> {
  if (!fileDataUrl) return '';
  const hit = pdfThumbCache.get(cacheKey);
  if (hit) return hit;

  const decoded = decodeDataUrlToBytes(fileDataUrl);
  if (!decoded) return '';

  try {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const pdf = await pdfjsLib.getDocument({ data: decoded.bytes }).promise;
    const page = await pdf.getPage(1);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.min(0.6, Math.max(0.2, 220 / Math.max(1, baseVp.width)));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const thumb = canvas.toDataURL('image/jpeg', 0.72);
    pdfThumbCache.set(cacheKey, thumb);
    return thumb;
  } catch {
    return '';
  }
}

export async function renderAllPdfPagesAsImages(
  cacheKey: string,
  fileDataUrl: string
): Promise<{ pages: string[]; totalPages: number }> {
  const empty = { pages: [], totalPages: 0 };
  if (!fileDataUrl) return empty;
  const hit = pdfPagesCache.get(cacheKey);
  if (hit) return hit;

  const decoded = decodeDataUrlToBytes(fileDataUrl);
  if (!decoded) return empty;

  try {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const pdf = await pdfjsLib.getDocument({ data: decoded.bytes }).promise;
    const totalPages = pdf.numPages || 0;
    const maxPages = Math.min(totalPages, 25);
    const pages: string[] = [];

    for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const scale = Math.min(2.2, Math.max(1.2, 1280 / Math.max(1, baseVp.width)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      pages.push(canvas.toDataURL('image/jpeg', 0.86));
    }

    const res = { pages, totalPages };
    if (pages.length > 0) {
      pdfPagesCache.set(cacheKey, res);
    }
    return res;
  } catch {
    return empty;
  }
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractWordXmlText(xml: string): string {
  const withBreaks = xml
    .replace(/<w:tab\b[^>]*\/?>/gi, '  ')
    .replace(/<w:br\b[^>]*\/?>/gi, '\n')
    .replace(/<\/w:tc>/gi, ' | ')
    .replace(/<\/w:p>/gi, '\n')
    .replace(/<\/w:tr>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeXmlEntities(withBreaks)
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export function extractLetterBodyPreviewText(params: {
  fileDataUrl: string;
  fileName: string;
  fileMimeType: string;
}): string {
  const decoded = decodeDataUrlToBytes(params.fileDataUrl);
  if (!decoded) return '';

  const name = (params.fileName || '').toLowerCase();
  const mime = (params.fileMimeType || decoded.mimeType || '').toLowerCase();

  try {
    if (
      name.endsWith('.docx') ||
      mime.includes('wordprocessingml.document')
    ) {
      const entries = unzipSync(decoded.bytes);
      const xmlNames = Object.keys(entries)
        .filter((k) => /^word\/(header\d*|document|footer\d*)\.xml$/i.test(k))
        .sort((a, b) => {
          const rank = (k: string) => (k.includes('header') ? 0 : k.includes('document') ? 1 : 2);
          return rank(a) - rank(b);
        });
      const chunks: string[] = [];
      for (const xmlName of xmlNames) {
        const text = extractWordXmlText(strFromU8(entries[xmlName]));
        if (text) chunks.push(text);
      }
      return chunks.join('\n\n').trim();
    }

    if (
      name.endsWith('.xlsx') ||
      name.endsWith('.xls') ||
      mime.includes('spreadsheet') ||
      mime.includes('ms-excel')
    ) {
      const wb = XLSX.read(decoded.bytes, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) return '';
      const sheet = wb.Sheets[firstSheet];
      const rows = XLSX.utils.sheet_to_json<Array<string | number | boolean | null>>(sheet, {
        header: 1,
        defval: '',
      });
      return rows
        .slice(0, 120)
        .map((row) =>
          row
            .map((cell) => String(cell ?? '').trim())
            .filter(Boolean)
            .join('  |  ')
        )
        .filter(Boolean)
        .join('\n');
    }

    if (
      mime.startsWith('text/') ||
      /\.(txt|csv|html?|md)$/i.test(name)
    ) {
      const text = new TextDecoder('utf-8', { fatal: false }).decode(decoded.bytes);
      return text.replace(/<[^>]+>/g, ' ').trim();
    }

    if (name.endsWith('.doc') || mime === 'application/msword') {
      const chunks: string[] = [];
      let current = '';
      for (let i = 0; i < Math.min(decoded.bytes.length, 400000); i++) {
        const b = decoded.bytes[i];
        if ((b >= 32 && b <= 126) || b === 10 || b === 13 || b === 9) {
          current += String.fromCharCode(b);
        } else {
          if (current.trim().length >= 4) chunks.push(current.trim());
          current = '';
        }
      }
      if (current.trim().length >= 4) chunks.push(current.trim());
      return chunks.join('\n').trim();
    }
  } catch {
    return '';
  }

  return '';
}
