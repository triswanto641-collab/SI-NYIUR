import type jsPDF from 'jspdf';
import { SCHOOL_LOGO_URL, type SchoolSettings } from '../types';

export function getSchoolLogoSrc(
  settings?: Pick<SchoolSettings, 'logoSekolah'> | null
): string {
  const custom = typeof settings?.logoSekolah === 'string' ? settings.logoSekolah.trim() : '';
  return custom || SCHOOL_LOGO_URL;
}

export async function loadSchoolLogoDataUrl(
  settings?: Pick<SchoolSettings, 'logoSekolah'> | null
): Promise<string | null> {
  const custom = typeof settings?.logoSekolah === 'string' ? settings.logoSekolah.trim() : '';
  if (custom.startsWith('data:image/')) {
    return custom;
  }
  const sourceUrl = custom || SCHOOL_LOGO_URL;
  try {
    const absUrl = new URL(sourceUrl, window.location.origin).href;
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

export function inferJsPdfImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  const lower = dataUrl.slice(0, 40).toLowerCase();
  if (lower.includes('image/jpeg') || lower.includes('image/jpg')) return 'JPEG';
  if (lower.includes('image/webp')) return 'WEBP';
  return 'PNG';
}

export function drawImageDataUrlInPdf(
  doc: jsPDF,
  dataUrl: string | undefined | null,
  x: number,
  y: number,
  widthMm: number,
  heightMm: number,
  options?: { horizontalAlign?: 'left' | 'center' }
): boolean {
  const clean = typeof dataUrl === 'string' ? dataUrl.trim() : '';
  if (!clean.startsWith('data:image/')) return false;
  try {
    const fmt = inferJsPdfImageFormat(clean);
    let drawX = x;
    let drawY = y;
    let drawW = widthMm;
    let drawH = heightMm;

    try {
      const props = doc.getImageProperties(clean);
      const naturalW = Number(props?.width || 0);
      const naturalH = Number(props?.height || 0);
      if (naturalW > 0 && naturalH > 0 && widthMm > 0 && heightMm > 0) {
        const scale = Math.min(widthMm / naturalW, heightMm / naturalH);
        drawW = naturalW * scale;
        drawH = naturalH * scale;
        drawX =
          options?.horizontalAlign === 'left'
            ? x
            : x + (widthMm - drawW) / 2;
        drawY = y + (heightMm - drawH) / 2;
      }
    } catch {
      // Fall back to explicit box dimensions if metadata cannot be parsed
    }

    doc.addImage(clean, fmt, drawX, drawY, drawW, drawH);
    return true;
  } catch {
    return false;
  }
}

export function drawPrincipalSignatureInPdf(
  doc: jsPDF,
  settings:
    | Pick<SchoolSettings, 'ttdKepsek' | 'ttdKepsekScale' | 'ttdKepsekOffsetX' | 'ttdKepsekOffsetY'>
    | undefined,
  anchorX: number,
  topY: number,
  options?: {
    align?: 'left' | 'center';
    widthMm?: number;
    heightMm?: number;
    followOffsets?: boolean;
    fitHorizontalAlign?: 'left' | 'center';
    minXMm?: number;
  }
): boolean {
  const dataUrl = typeof settings?.ttdKepsek === 'string' ? settings.ttdKepsek.trim() : '';
  if (!dataUrl.startsWith('data:image/')) return false;

  const scaleRaw = Number(settings?.ttdKepsekScale ?? 1);
  const scale = Number.isFinite(scaleRaw) ? Math.min(1.6, Math.max(0.6, scaleRaw)) : 1;
  const offsetXMm = options?.followOffsets
    ? (() => {
        const raw = Number(settings?.ttdKepsekOffsetX ?? 0);
        return Number.isFinite(raw) ? Math.min(15, Math.max(-15, raw * 0.25)) : 0;
      })()
    : 0;
  const offsetYMm = options?.followOffsets
    ? (() => {
        const raw = Number(settings?.ttdKepsekOffsetY ?? 0);
        return Number.isFinite(raw) ? Math.min(6, Math.max(-6, raw * 0.25)) : 0;
      })()
    : 0;

  const baseW = options?.widthMm ?? 32;
  const baseH = options?.heightMm ?? 14;
  const drawW = baseW * scale;
  const drawH = baseH * scale;
  let drawX = (options?.align === 'center' ? anchorX - drawW / 2 : anchorX) + offsetXMm;
  if (typeof options?.minXMm === 'number' && Number.isFinite(options.minXMm)) {
    drawX = Math.max(options.minXMm, drawX);
  }
  const drawY = topY + (baseH - drawH) / 2 + offsetYMm;

  return drawImageDataUrlInPdf(doc, dataUrl, drawX, drawY, drawW, drawH, {
    horizontalAlign: options?.fitHorizontalAlign ?? 'center',
  });
}

/**
 * Draw principal signature in jsPDF locked to its fixed box slot
 * (object-fit: contain, aligned left/center, vertically centered at centerY + baseOffsetYMm).
 * Follows Pengaturan Sekolah scale slider while ignoring offset X/Y so exported PDFs never shift.
 */
export function drawPrincipalSignatureInBoxPdf(
  doc: jsPDF,
  settings:
    | Pick<SchoolSettings, 'ttdKepsek' | 'ttdKepsekScale' | 'ttdKepsekOffsetX' | 'ttdKepsekOffsetY'>
    | undefined,
  anchorX: number,
  centerY: number,
  options: {
    align?: 'left' | 'center';
    maxWidthMm: number;
    maxHeightMm: number;
    baseOffsetYMm?: number;
    pxToMm?: number;
  }
): boolean {
  const dataUrl = typeof settings?.ttdKepsek === 'string' ? settings.ttdKepsek.trim() : '';
  if (!dataUrl.startsWith('data:image/')) return false;

  const scaleRaw = Number(settings?.ttdKepsekScale ?? 1);
  const scale = Number.isFinite(scaleRaw) ? Math.min(1.6, Math.max(0.6, scaleRaw)) : 1;

  const fmt = inferJsPdfImageFormat(dataUrl);
  let fitW = options.maxWidthMm;
  let fitH = options.maxHeightMm;
  try {
    const props = doc.getImageProperties(dataUrl);
    const naturalW = Number(props?.width || 0);
    const naturalH = Number(props?.height || 0);
    if (naturalW > 0 && naturalH > 0 && options.maxWidthMm > 0 && options.maxHeightMm > 0) {
      const fit = Math.min(options.maxWidthMm / naturalW, options.maxHeightMm / naturalH);
      fitW = naturalW * fit;
      fitH = naturalH * fit;
    }
  } catch {
    // Keep fallback dimensions if image metadata cannot be parsed
  }

  const drawW = fitW * scale;
  const drawH = fitH * scale;
  const drawX = options.align === 'center' ? anchorX - drawW / 2 : anchorX;
  const drawY = centerY + (options.baseOffsetYMm ?? 0) - drawH / 2;

  try {
    doc.addImage(dataUrl, fmt, drawX, drawY, drawW, drawH);
    return true;
  } catch {
    return false;
  }
}

function stripLightBackgroundToTransparent(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width, height } = canvas;
  if (width <= 0 || height <= 0) return;

  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  // Check border pixels to detect light paper/photo background color
  let borderCount = 0;
  let borderLumaSum = 0;
  let transparentCount = 0;
  const totalPixels = width * height;

  const sampleBorder = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    if (a < 32) return;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (luma >= 165 && sat <= 48) {
      borderLumaSum += luma;
      borderCount += 1;
    }
  };

  for (let x = 0; x < width; x++) {
    sampleBorder(x, 0);
    sampleBorder(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    sampleBorder(0, y);
    sampleBorder(width - 1, y);
  }

  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 16) transparentCount += 1;
  }

  // If image is already mostly transparent with no light border, only clean faint white fringes
  const avgBorderLuma = borderCount > 0 ? borderLumaSum / borderCount : 240;
  const hasLightPaperBg = borderCount > 0 || transparentCount / totalPixels < 0.05;
  if (!hasLightPaperBg) return;

  const clearThreshold = Math.min(226, Math.max(195, avgBorderLuma - 18));
  const softThreshold = Math.max(155, clearThreshold - 42);

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0) continue;

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC - minC;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;

    if (luma >= clearThreshold && sat <= 38) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
    } else if (luma >= softThreshold && sat <= 52) {
      const lumaFactor = (clearThreshold - luma) / Math.max(1, clearThreshold - softThreshold);
      const satBoost = sat > 24 ? Math.min(1, (sat - 24) / 28) : 0;
      const keepRatio = Math.min(1, Math.max(0, Math.max(lumaFactor, satBoost * 0.85)));
      const nextAlpha = Math.round(a * keepRatio);
      data[i + 3] = nextAlpha;
      if (nextAlpha === 0) {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

export async function compressSchoolMediaImage(
  file: File,
  options?: {
    maxWidth?: number;
    maxHeight?: number;
    maxDataUrlLength?: number;
    preserveTransparency?: boolean;
    forcePng?: boolean;
    removeWhiteBackground?: boolean;
  }
): Promise<{ dataUrl: string; width: number; height: number; mimeType: string }> {
  const maxWidth = options?.maxWidth ?? 520;
  const maxHeight = options?.maxHeight ?? 520;
  const maxDataUrlLength = options?.maxDataUrlLength ?? 240_000;
  const forcePng = options?.forcePng ?? false;
  const preserveTransparency = forcePng || (options?.preserveTransparency ?? true);
  const removeWhiteBackground = options?.removeWhiteBackground ?? false;

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Gagal membaca berkas gambar.'));
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Berkas gambar tidak valid atau rusak.'));
    el.src = rawDataUrl;
  });

  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;

  let ratio = Math.min(1, maxWidth / srcW, maxHeight / srcH);
  let targetW = Math.max(1, Math.round(srcW * ratio));
  let targetH = Math.max(1, Math.round(srcH * ratio));

  const renderCanvas = (w: number, h: number, fillWhite: boolean): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Kanvas gambar tidak tersedia di browser ini.');
    if (fillWhite) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    if (!fillWhite && removeWhiteBackground) {
      stripLightBackgroundToTransparent(canvas);
    }
    return canvas;
  };

  if (preserveTransparency || file.type === 'image/png') {
    const maxAttempts = forcePng ? 8 : 4;
    let lastPngUrl = '';
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const canvas = renderCanvas(targetW, targetH, false);
      const pngUrl = canvas.toDataURL('image/png');
      lastPngUrl = pngUrl;
      if (pngUrl.length <= maxDataUrlLength) {
        return { dataUrl: pngUrl, width: targetW, height: targetH, mimeType: 'image/png' };
      }
      ratio *= 0.78;
      targetW = Math.max(80, Math.round(srcW * ratio));
      targetH = Math.max(48, Math.round(srcH * ratio));
    }

    if (forcePng) {
      return {
        dataUrl: lastPngUrl,
        width: targetW,
        height: targetH,
        mimeType: 'image/png',
      };
    }
  }

  for (const quality of [0.88, 0.76, 0.64, 0.5]) {
    const canvas = renderCanvas(targetW, targetH, true);
    const jpegUrl = canvas.toDataURL('image/jpeg', quality);
    if (jpegUrl.length <= maxDataUrlLength) {
      return { dataUrl: jpegUrl, width: targetW, height: targetH, mimeType: 'image/jpeg' };
    }
  }

  const finalW = Math.min(targetW, 240);
  const finalH = Math.max(40, Math.round((finalW / targetW) * targetH));
  const fallbackCanvas = renderCanvas(finalW, finalH, true);
  const fallbackUrl = fallbackCanvas.toDataURL('image/jpeg', 0.45);
  return {
    dataUrl: fallbackUrl,
    width: finalW,
    height: finalH,
    mimeType: 'image/jpeg',
  };
}
