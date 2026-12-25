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
  heightMm: number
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
        drawX = x + (widthMm - drawW) / 2;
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
  }
): boolean {
  const dataUrl = typeof settings?.ttdKepsek === 'string' ? settings.ttdKepsek.trim() : '';
  if (!dataUrl.startsWith('data:image/')) return false;

  const scaleRaw = Number(settings?.ttdKepsekScale ?? 1);
  const scale = Number.isFinite(scaleRaw) ? Math.min(1.6, Math.max(0.6, scaleRaw)) : 1;
  const offsetXPx = Number(settings?.ttdKepsekOffsetX ?? 0);
  const offsetXMm = Number.isFinite(offsetXPx)
    ? Math.min(15, Math.max(-15, offsetXPx * 0.25))
    : 0;
  const offsetPx = Number(settings?.ttdKepsekOffsetY ?? 0);
  const offsetMm = Number.isFinite(offsetPx)
    ? Math.min(6, Math.max(-6, offsetPx * 0.25))
    : 0;

  const baseW = options?.widthMm ?? 32;
  const baseH = options?.heightMm ?? 14;
  const drawW = baseW * scale;
  const drawH = baseH * scale;
  const drawX = (options?.align === 'center' ? anchorX - drawW / 2 : anchorX) + offsetXMm;
  const drawY = topY + (baseH - drawH) / 2 + offsetMm;

  return drawImageDataUrlInPdf(doc, dataUrl, drawX, drawY, drawW, drawH);
}

export async function compressSchoolMediaImage(
  file: File,
  options?: {
    maxWidth?: number;
    maxHeight?: number;
    maxDataUrlLength?: number;
    preserveTransparency?: boolean;
  }
): Promise<{ dataUrl: string; width: number; height: number; mimeType: string }> {
  const maxWidth = options?.maxWidth ?? 520;
  const maxHeight = options?.maxHeight ?? 520;
  const maxDataUrlLength = options?.maxDataUrlLength ?? 240_000;
  const preserveTransparency = options?.preserveTransparency ?? true;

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
    return canvas;
  };

  if (preserveTransparency || file.type === 'image/png') {
    for (let attempt = 0; attempt < 4; attempt++) {
      const canvas = renderCanvas(targetW, targetH, false);
      const pngUrl = canvas.toDataURL('image/png');
      if (pngUrl.length <= maxDataUrlLength) {
        return { dataUrl: pngUrl, width: targetW, height: targetH, mimeType: 'image/png' };
      }
      ratio *= 0.72;
      targetW = Math.max(80, Math.round(srcW * ratio));
      targetH = Math.max(60, Math.round(srcH * ratio));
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
