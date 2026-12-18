import type { DocumentationDraftFile } from '../types';
import { compressPdfBytesToRealPdf } from './fileCompression';

const MAX_FULL_IMAGE_DATA_URL_CHARS = 760000;
const TARGET_FULL_IMAGE_DATA_URL_CHARS = 220000;
const MAX_COVER_THUMBNAIL_CHARS = 55000;
const MAX_PDF_DATA_URL_CHARS = 920000;
const MAX_RAW_DOCUMENTATION_PDF_BYTES = 6 * 1024 * 1024;

export const MAX_DOCUMENTATION_PHOTOS = 3;
export const MAX_DOCUMENTATION_TOTAL_FILES = 20;

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function calcCompressionSavingsPercent(originalBytes: number, compressedBytes: number): number {
  if (!originalBytes || originalBytes <= 0 || compressedBytes >= originalBytes) return 0;
  return Math.round(((originalBytes - compressedBytes) / originalBytes) * 100);
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error(`Gagal membaca file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Format gambar tidak dapat diproses oleh browser.'));
    img.src = src;
  });
}

function renderScaledJpeg(
  img: HTMLImageElement,
  maxDim: number,
  qualities: number[],
  maxChars: number
): string {
  let width = img.naturalWidth || 1152;
  let height = img.naturalHeight || 864;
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
    if (candidate.length <= maxChars) {
      return candidate;
    }
  }
  return latest;
}

export async function compressDocumentationImage(file: File): Promise<{
  fileDataUrl: string;
  thumbnailDataUrl: string;
  compressedSizeBytes: number;
  wasCompressed: boolean;
}> {
  const rawDataUrl = await readFileAsDataUrl(file);
  if (!rawDataUrl) {
    throw new Error(`File "${file.name}" kosong atau tidak terbaca.`);
  }

  const img = await loadImageElement(rawDataUrl);

  // Automatic multi-step Canvas compression tuned for fast upload & clear preview
  let compressedDataUrl = renderScaledJpeg(
    img,
    1152,
    [0.75, 0.58, 0.45],
    TARGET_FULL_IMAGE_DATA_URL_CHARS
  );

  if (!compressedDataUrl || compressedDataUrl.length > TARGET_FULL_IMAGE_DATA_URL_CHARS) {
    compressedDataUrl = renderScaledJpeg(
      img,
      880,
      [0.64, 0.48],
      TARGET_FULL_IMAGE_DATA_URL_CHARS
    );
  }

  if (compressedDataUrl.length > MAX_FULL_IMAGE_DATA_URL_CHARS) {
    compressedDataUrl = renderScaledJpeg(
      img,
      680,
      [0.54, 0.4],
      MAX_FULL_IMAGE_DATA_URL_CHARS
    );
  }

  if (!compressedDataUrl || compressedDataUrl.length > MAX_FULL_IMAGE_DATA_URL_CHARS) {
    throw new Error(`Foto "${file.name}" gagal dikompresi ke ukuran yang aman untuk penyimpanan.`);
  }

  // Compact cover thumbnail (~380px) for instant Gallery card rendering
  let thumbnailDataUrl = renderScaledJpeg(
    img,
    380,
    [0.68, 0.5],
    MAX_COVER_THUMBNAIL_CHARS
  );
  if (thumbnailDataUrl.length > MAX_COVER_THUMBNAIL_CHARS) {
    thumbnailDataUrl = renderScaledJpeg(img, 260, [0.54, 0.4], MAX_COVER_THUMBNAIL_CHARS);
  }
  if (thumbnailDataUrl.length > MAX_COVER_THUMBNAIL_CHARS) {
    thumbnailDataUrl = '';
  }

  const compressedSizeBytes = estimateDataUrlBytes(compressedDataUrl);
  return {
    fileDataUrl: compressedDataUrl,
    thumbnailDataUrl,
    compressedSizeBytes,
    wasCompressed: compressedSizeBytes < file.size || file.type !== 'image/jpeg',
  };
}

export async function createCoverThumbnailFromDataUrl(imageDataUrl: string): Promise<string> {
  if (!imageDataUrl) return '';
  try {
    const img = await loadImageElement(imageDataUrl);
    let thumbnailDataUrl = renderScaledJpeg(
      img,
      380,
      [0.68, 0.5],
      MAX_COVER_THUMBNAIL_CHARS
    );
    if (thumbnailDataUrl.length > MAX_COVER_THUMBNAIL_CHARS) {
      thumbnailDataUrl = renderScaledJpeg(img, 260, [0.54, 0.4], MAX_COVER_THUMBNAIL_CHARS);
    }
    return thumbnailDataUrl.length <= MAX_COVER_THUMBNAIL_CHARS ? thumbnailDataUrl : '';
  } catch {
    return '';
  }
}

function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name);
}

function isPdfFile(file: File): boolean {
  if (file.type === 'application/pdf') return true;
  return /\.pdf$/i.test(file.name);
}

function makeDraftLocalId(): string {
  return `docf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

export async function processDocumentationFiles(
  fileList: FileList | File[],
  existingCount = 0,
  maxTotalFiles = MAX_DOCUMENTATION_TOTAL_FILES,
  onFileProcessed?: (processed: number, total: number) => void,
  existingPhotoCount = 0,
  maxPhotos = MAX_DOCUMENTATION_PHOTOS
): Promise<{ accepted: DocumentationDraftFile[]; errors: string[] }> {
  const files = Array.from(fileList);
  const accepted: DocumentationDraftFile[] = [];
  const errors: string[] = [];
  const allowedTotalCount = Math.max(0, maxTotalFiles - existingCount);
  const allowedPhotoCount = Math.max(0, maxPhotos - existingPhotoCount);

  let acceptedPhotos = 0;
  let totalLimitNotified = false;
  let photoLimitNotified = false;

  for (let i = 0; i < files.length; i += 1) {
    if (accepted.length >= allowedTotalCount) {
      if (!totalLimitNotified) {
        errors.push(`Maksimal ${maxTotalFiles} lampiran per kegiatan.`);
        totalLimitNotified = true;
      }
      break;
    }

    const file = files[i];
    const safeName = file.name.trim().slice(0, 200) || 'lampiran';

    if (isImageFile(file)) {
      if (acceptedPhotos >= allowedPhotoCount) {
        if (!photoLimitNotified) {
          errors.push(`Maksimal ${maxPhotos} foto per kegiatan.`);
          photoLimitNotified = true;
        }
      } else {
        try {
          const result = await compressDocumentationImage(file);
          const jpegName = safeName.replace(/\.[^.]+$/, '') + '.jpg';
          accepted.push({
            localId: makeDraftLocalId(),
            fileKind: 'image',
            fileName: jpegName.slice(0, 200),
            fileMimeType: 'image/jpeg',
            originalSizeBytes: file.size,
            compressedSizeBytes: result.compressedSizeBytes,
            fileDataUrl: result.fileDataUrl,
            thumbnailDataUrl: result.thumbnailDataUrl,
            storageUrl: '',
            wasCompressed: result.wasCompressed,
          });
          acceptedPhotos += 1;
        } catch (err) {
          errors.push(err instanceof Error ? err.message : `Gagal memproses foto "${safeName}".`);
        }
      }
    } else if (isPdfFile(file)) {
      try {
        if (file.size > MAX_RAW_DOCUMENTATION_PDF_BYTES) {
          errors.push(
            `PDF "${safeName}" (${formatFileSize(file.size)}) melebihi batas maksimal unggah 6 MB.`
          );
        } else {
          const rawBuffer = await file.arrayBuffer();
          const rawBytes = new Uint8Array(rawBuffer);
          const header = new TextDecoder('ascii', { fatal: false }).decode(rawBytes.slice(0, 8));
          if (!header.startsWith('%PDF')) {
            errors.push(`File "${safeName}" bukan dokumen PDF yang valid.`);
          } else {
            const pdfResult = await compressPdfBytesToRealPdf({
              pdfBytes: rawBytes,
              maxDataUrlChars: MAX_PDF_DATA_URL_CHARS,
              maxPages: 12,
              preset: 'documentation',
            });

            if (pdfResult.dataUrl.length > MAX_PDF_DATA_URL_CHARS) {
              errors.push(
                `PDF "${safeName}" (${formatFileSize(file.size)}) setelah dikompresi otomatis (${formatFileSize(pdfResult.compressedBytes)}) masih melebihi batas 680 KB per file.`
              );
            } else {
              accepted.push({
                localId: makeDraftLocalId(),
                fileKind: 'pdf',
                fileName: safeName,
                fileMimeType: 'application/pdf',
                originalSizeBytes: file.size,
                compressedSizeBytes: pdfResult.compressedBytes,
                fileDataUrl: pdfResult.dataUrl,
                thumbnailDataUrl: '',
                storageUrl: '',
                wasCompressed: pdfResult.wasCompressed,
              });
            }
          }
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Gagal memproses PDF "${safeName}".`);
      }
    } else {
      errors.push(
        `Format "${safeName}" tidak didukung. Unggah foto (JPG/PNG/WebP) atau dokumen PDF.`
      );
    }

    onFileProcessed?.(i + 1, files.length);
    if (i < files.length - 1) {
      await yieldToMainThread();
    }
  }

  return { accepted, errors };
}
