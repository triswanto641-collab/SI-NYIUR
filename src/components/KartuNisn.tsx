import React, { useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Check,
  Download,
  FileSignature,
  IdCard,
  ImagePlus,
  Layers,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import { TUT_WURI_LOGO_URL, type Model8355Entry, type SchoolSettings, type Student } from '../types';
import {
  compressSchoolMediaImage,
  drawImageDataUrlInPdf,
  getSchoolLogoSrc,
  loadSchoolLogoDataUrl,
} from '../utils/schoolMedia';
import { usePrint } from './PrintProvider';
import { useToast } from './Toast';

export interface KartuNisnStudent {
  id: string;
  nama: string;
  nisn: string;
  ttl: string;
  jenisKelamin: string;
  kelas: string;
  isManual?: boolean;
  isFallback?: boolean;
  hasModel8355?: boolean;
}

export interface KartuNisnProps {
  allStudents?: Student[];
  model8355ByStudent?: Record<string, Model8355Entry>;
  settings?: SchoolSettings;
  availableClasses?: string[];
  activeClass?: string;
}

const SCHOOL_DISPLAY_NAME = 'SD NEGERI 06 NYIUR MELAMBAI';
const SCHOOL_ADDRESS = 'Jl. Pendidikan 52, Desa Jelu Air, Kec. Jawai Selatan, Kab. Sambas';
const DEFAULT_PRINCIPAL_TITLE = 'Plt. Kepala Sekolah';
const DEFAULT_PRINCIPAL_NAME = 'Urai Erna, S.Pd.SD';

const STORAGE_KEY_SIGNATURE = 'si_nyiur_kartu_nisn_ttd_v1';
const STORAGE_KEY_MANUAL_STUDENTS = 'si_nyiur_kartu_nisn_manual_v1';
const STORAGE_KEY_PHOTOS = 'si_nyiur_kartu_nisn_photos_v1';
const STORAGE_KEY_PRINCIPAL_META = 'si_nyiur_kartu_nisn_principal_v1';

// Official fallback sample data shown ONLY when app has no students yet
const FALLBACK_SAMPLE_STUDENTS: KartuNisnStudent[] = [
  {
    id: 'sample-1',
    nama: 'Ahmad Rizki Pratama',
    nisn: '0154829101',
    ttl: 'Jelu Air, 14 Maret 2015',
    jenisKelamin: 'Laki-laki',
    kelas: 'Kelas 5',
    isFallback: true,
  },
  {
    id: 'sample-2',
    nama: 'Siti Aisyah Putri',
    nisn: '0157392044',
    ttl: 'Sambas, 22 Juli 2015',
    jenisKelamin: 'Perempuan',
    kelas: 'Kelas 5',
    isFallback: true,
  },
  {
    id: 'sample-3',
    nama: 'Muhammad Farhan',
    nisn: '0162918305',
    ttl: 'Jawai Selatan, 08 Januari 2016',
    jenisKelamin: 'Laki-laki',
    kelas: 'Kelas 4',
    isFallback: true,
  },
  {
    id: 'sample-4',
    nama: 'Nabila Zahra Ramadhani',
    nisn: '0168402719',
    ttl: 'Jelu Air, 19 November 2016',
    jenisKelamin: 'Perempuan',
    kelas: 'Kelas 4',
    isFallback: true,
  },
];

// Deterministic Code-128 Set B bar-width patterns (values 0..106)
// Every digit/character produces a genuine, scannable, deterministic barcode.
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

function encodeCode128B(rawValue: string): { bars: Array<{ x: number; w: number }>; totalModules: number } {
  const sanitized = (rawValue || '0000000000')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .slice(0, 24) || '0000000000';

  const START_B = 104;
  const STOP = 106;
  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < sanitized.length; i++) {
    const code = Math.max(0, Math.min(94, sanitized.charCodeAt(i) - 32));
    codes.push(code);
    checksum += code * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(STOP);

  const quietZone = 6;
  let cursor = quietZone;
  const bars: Array<{ x: number; w: number }> = [];

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code] || CODE128_PATTERNS[0];
    for (let j = 0; j < pattern.length; j++) {
      const width = Number(pattern[j]);
      if (j % 2 === 0) {
        bars.push({ x: cursor, w: width });
      }
      cursor += width;
    }
  }

  return { bars, totalModules: cursor + quietZone };
}

function formatBirthDateIndo(raw: string): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    const months = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
    ];
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${d} ${months[m - 1]} ${y}`;
    }
  }
  return value;
}

function formatTtlFromModel8355(ext?: Model8355Entry): string {
  if (!ext) return '-';
  const place = (ext.birthPlace || '').trim();
  const date = formatBirthDateIndo(ext.birthDate || '');
  if (place && date) return `${place}, ${date}`;
  if (place) return place;
  if (date) return date;
  return '-';
}

function formatGenderFromModel8355(ext?: Model8355Entry): string {
  const g = (ext?.gender || '').trim().toUpperCase();
  if (g === 'L') return 'Laki-laki';
  if (g === 'P') return 'Perempuan';
  return '-';
}

function getStudentInitials(nama: string): string {
  const parts = (nama || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function safeReadLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteLocal(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function sanitizeFileToken(raw: string): string {
  return (raw || 'Kartu_NISN')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50) || 'Kartu_NISN';
}

const NisnBarcodeSvg: React.FC<{ nisn: string; className?: string }> = ({ nisn, className }) => {
  const { bars, totalModules } = useMemo(() => encodeCode128B(nisn), [nisn]);
  return (
    <svg
      viewBox={`0 0 ${totalModules} 26`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Barcode NISN ${nisn}`}
      className={className || 'h-[7.5mm] w-full'}
    >
      <rect x={0} y={0} width={totalModules} height={26} fill="#ffffff" />
      {bars.map((bar, idx) => (
        <rect key={idx} x={bar.x} y={1} width={bar.w} height={24} fill="#0f172a" />
      ))}
    </svg>
  );
};

async function loadFadedWatermarkDataUrl(src: string, alpha = 0.09): Promise<string | null> {
  try {
    const absUrl = new URL(src, window.location.origin).href;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load watermark'));
      el.src = absUrl;
    });
    const maxDim = 420;
    const natW = img.naturalWidth || 300;
    const natH = img.naturalHeight || 300;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(natW * scale));
    canvas.height = Math.max(1, Math.round(natH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

interface CardRenderProps {
  student: KartuNisnStudent;
  logoSrc: string;
  signatureSrc: string;
  principalTitle: string;
  principalName: string;
  principalNip: string;
  printDateLabel: string;
  photoSrc?: string;
}

const KartuNisnFront: React.FC<CardRenderProps> = ({ student, logoSrc, photoSrc }) => {
  const displayNisn = (student.nisn || '').trim() || '-';
  const barcodeSeed = (student.nisn || '').replace(/\s+/g, '') || student.id;

  return (
    <div className="kartu-nisn-card relative flex h-[53.98mm] w-[85.6mm] shrink-0 flex-col overflow-hidden rounded-[2.6mm] border border-emerald-900/25 bg-white text-slate-900 shadow-sm">
      {/* Decorative subtle right geometric tint & Tut Wuri Handayani watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-[8mm] top-[15mm] h-[34mm] w-[34mm] rounded-full bg-emerald-50/90"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[10mm] -left-[8mm] h-[24mm] w-[24mm] rounded-full bg-amber-100/50"
      />
      <img
        src={TUT_WURI_LOGO_URL}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute right-[5mm] top-[14.5mm] z-0 h-[27mm] w-[27mm] object-contain opacity-[0.09] select-none"
      />

      {/* Emerald Header Band */}
      <div className="relative z-10 flex h-[12.2mm] items-center gap-[2.2mm] bg-[linear-gradient(120deg,#064e3b_0%,#047857_62%,#059669_100%)] px-[3mm] text-white">
        <div className="flex h-[8.4mm] w-[8.4mm] shrink-0 items-center justify-center rounded-full border border-amber-300/80 bg-white p-[0.6mm]">
          <img
            src={logoSrc}
            alt="Logo Sekolah"
            className="h-full w-full object-contain"
          />
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[7.6pt] font-extrabold tracking-wide text-white">
            {SCHOOL_DISPLAY_NAME}
          </p>
          <p className="mt-[0.3mm] truncate text-[5.4pt] font-semibold uppercase tracking-[0.14em] text-amber-300">
            Kartu Identitas Peserta Didik • NISN
          </p>
        </div>
        <div className="shrink-0 rounded-[1.2mm] border border-amber-300/70 bg-amber-400/20 px-[1.5mm] py-[0.7mm] text-center">
          <span className="block text-[4.5pt] font-bold uppercase tracking-wider text-amber-200">
            Kelas
          </span>
          <span className="block text-[6.1pt] font-extrabold leading-none text-white">
            {student.kelas.replace(/^Kelas\s+/i, '') || '-'}
          </span>
        </div>
      </div>

      {/* Yellow Accent Stripe */}
      <div className="relative z-10 h-[1mm] w-full bg-[linear-gradient(90deg,#facc15_0%,#f59e0b_65%,#fbbf24_100%)]" />

      {/* Student Identity Body */}
      <div className="relative z-10 flex flex-1 items-center gap-[2.8mm] px-[3mm] pt-[1.8mm] pb-[0.8mm]">
        {/* Photo / Initials Frame */}
        <div className="flex h-[22mm] w-[16.8mm] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[1.8mm] border-[0.4mm] border-emerald-700/45 bg-[linear-gradient(160deg,#ecfdf5_0%,#d1fae5_100%)]">
          {photoSrc ? (
            <img
              src={photoSrc}
              alt={`Foto ${student.nama}`}
              className="h-full w-full object-cover object-top"
            />
          ) : (
            <>
              <span className="text-[11pt] font-extrabold tracking-tight text-emerald-900">
                {getStudentInitials(student.nama)}
              </span>
              <span className="mt-[0.8mm] rounded-full bg-emerald-800/15 px-[1.4mm] py-[0.2mm] text-[4.4pt] font-bold uppercase tracking-wider text-emerald-800">
                Siswa
              </span>
            </>
          )}
        </div>

        {/* Biodata */}
        <div className="min-w-0 flex-1 space-y-[0.8mm] text-[6pt] leading-[1.22]">
          <div>
            <span className="block text-[4.6pt] font-bold uppercase tracking-wider text-emerald-800/85">
              Nama Lengkap
            </span>
            <p className="line-clamp-2 text-[7.3pt] font-extrabold uppercase leading-[1.15] text-slate-950">
              {student.nama || '-'}
            </p>
          </div>

          <div className="grid grid-cols-[13mm_1fr] gap-y-[0.55mm] pt-[0.3mm]">
            <span className="font-semibold text-slate-500">NISN</span>
            <span className="truncate font-mono text-[6.3pt] font-extrabold text-emerald-900 tabular-nums">
              : {displayNisn}
            </span>

            <span className="font-semibold text-slate-500">TTL</span>
            <span className="truncate font-semibold text-slate-800">
              : {student.ttl || '-'}
            </span>

            <span className="font-semibold text-slate-500">Gender</span>
            <span className="truncate font-semibold text-slate-800">
              : {student.jenisKelamin || '-'}
            </span>

            <span className="font-semibold text-slate-500">Kelas</span>
            <span className="truncate font-semibold text-slate-800">
              : {student.kelas || '-'}
            </span>
          </div>
        </div>
      </div>

      {/* Deterministic Barcode Strip */}
      <div className="relative z-10 mt-auto border-t border-emerald-900/10 bg-white/95 px-[3mm] pt-[0.8mm] pb-[1.6mm]">
        <div className="flex flex-col items-center">
          <NisnBarcodeSvg nisn={barcodeSeed} className="h-[6.8mm] w-full max-w-[66mm]" />
          <span className="mt-[0.3mm] font-mono text-[5.4pt] font-bold tracking-[0.22em] text-slate-700 tabular-nums">
            {displayNisn !== '-' ? displayNisn : 'NISN BELUM DIISI'}
          </span>
        </div>
      </div>

      {/* Bottom Thin Emerald Trim */}
      <div className="relative z-10 h-[1.1mm] w-full bg-emerald-800" />
    </div>
  );
};

const KartuNisnBack: React.FC<CardRenderProps> = ({
  student,
  logoSrc,
  signatureSrc,
  principalTitle,
  principalName,
  principalNip,
  printDateLabel,
}) => {
  return (
    <div className="kartu-nisn-card relative flex h-[53.98mm] w-[85.6mm] shrink-0 flex-col overflow-hidden rounded-[2.6mm] border border-emerald-900/25 bg-white text-slate-900 shadow-sm">
      {/* Subtle Background Emblem & Tut Wuri Handayani Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[7mm] -left-[7mm] h-[28mm] w-[28mm] rounded-full bg-emerald-50/90"
      />
      <img
        src={TUT_WURI_LOGO_URL}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[29mm] z-0 h-[31mm] w-[31mm] -translate-x-1/2 -translate-y-1/2 object-contain opacity-[0.08] select-none"
      />

      {/* Compact Emerald Top Header */}
      <div className="relative z-10 flex h-[8.8mm] items-center justify-between gap-[2mm] bg-[linear-gradient(120deg,#064e3b_0%,#047857_65%,#059669_100%)] px-[3mm] text-white">
        <div className="flex min-w-0 items-center gap-[1.8mm]">
          <div className="flex h-[5.8mm] w-[5.8mm] shrink-0 items-center justify-center rounded-full bg-white p-[0.4mm]">
            <img src={logoSrc} alt="Logo Sekolah" className="h-full w-full object-contain" />
          </div>
          <p className="truncate text-[6.3pt] font-extrabold uppercase tracking-wide">
            {SCHOOL_DISPLAY_NAME}
          </p>
        </div>
        <span className="shrink-0 rounded bg-amber-400 px-[1.5mm] py-[0.4mm] text-[4.8pt] font-extrabold uppercase tracking-wider text-emerald-950">
          Kartu NISN
        </span>
      </div>

      {/* Yellow Accent Stripe */}
      <div className="relative z-10 h-[0.9mm] w-full bg-[linear-gradient(90deg,#facc15_0%,#f59e0b_65%,#fbbf24_100%)]" />

      {/* Address & Rules */}
      <div className="relative z-10 flex flex-1 flex-col justify-between px-[3.2mm] pt-[1.8mm] pb-[1.5mm]">
        <div className="space-y-[1.4mm]">
          <div className="rounded-[1.4mm] border border-emerald-200 bg-emerald-50/75 px-[2.2mm] py-[1.2mm]">
            <p className="text-[4.8pt] font-bold uppercase tracking-wider text-emerald-800">
              Alamat Sekolah
            </p>
            <p className="mt-[0.2mm] text-[5.7pt] font-bold leading-[1.25] text-slate-900">
              {SCHOOL_ADDRESS}
            </p>
          </div>

          <div className="px-[0.4mm]">
            <p className="text-[4.9pt] font-bold uppercase tracking-wider text-emerald-900">
              Ketentuan Penggunaan
            </p>
            <ol className="mt-[0.4mm] list-decimal space-y-[0.35mm] pl-[2.8mm] text-[5.2pt] leading-[1.28] text-slate-700">
              <li>Kartu ini merupakan tanda pengenal resmi siswa aktif.</li>
              <li>Simpan dengan baik dan tidak untuk dipindahtangankan.</li>
              <li>Bila menemukan kartu ini, mohon dikembalikan ke sekolah.</li>
            </ol>
          </div>
        </div>

        {/* Footer: Print Info & Stamped Signature */}
        <div className="mt-[1mm] flex items-end justify-between gap-[2mm]">
          <div className="min-w-0 space-y-[0.4mm] pb-[0.5mm]">
            <p className="text-[4.7pt] font-semibold uppercase tracking-wide text-slate-500">
              NISN Siswa
            </p>
            <p className="font-mono text-[6pt] font-bold text-emerald-900 tabular-nums">
              {student.nisn || '-'}
            </p>
            <p className="text-[4.5pt] text-slate-500">
              Dicetak: {printDateLabel}
            </p>
          </div>

          <div className="relative w-[38mm] shrink-0 text-center">
            <p className="text-[4.7pt] font-semibold leading-tight text-slate-700">
              Jelu Air, {printDateLabel}
            </p>
            <p className="text-[4.7pt] font-bold leading-tight text-slate-900">
              {principalTitle}
            </p>
            <div className="relative mx-auto flex h-[9.5mm] w-[28mm] items-center justify-center overflow-visible">
              {signatureSrc ? (
                <img
                  src={signatureSrc}
                  alt={`Tanda tangan bercap ${principalName}`}
                  className="pointer-events-none max-h-[10.5mm] max-w-[28mm] object-contain mix-blend-multiply select-none"
                />
              ) : (
                <span className="text-[4.2pt] italic text-slate-400">
                  (TTD Bercap)
                </span>
              )}
            </div>
            <p className="border-t border-slate-700 pt-[0.25mm] text-[5.1pt] font-extrabold leading-tight text-slate-950">
              {principalName}
            </p>
            <p className="mt-[0.15mm] font-mono text-[4.2pt] font-semibold leading-none text-slate-700 tabular-nums">
              {principalNip ? `NIP. ${principalNip}` : 'NIP. -'}
            </p>
          </div>
        </div>
      </div>

      {/* Bottom Accent Trim */}
      <div className="relative z-10 h-[1.1mm] w-full bg-emerald-800" />
    </div>
  );
};

function drawPdfCardFront(params: {
  doc: jsPDF;
  x: number;
  y: number;
  student: KartuNisnStudent;
  logoDataUrl: string | null;
  watermarkDataUrl?: string | null;
  photoDataUrl?: string;
}) {
  const { doc, x, y, student, logoDataUrl, watermarkDataUrl, photoDataUrl } = params;
  const W = 85.6;
  const H = 53.98;
  const displayNisn = (student.nisn || '').trim() || '-';
  const barcodeSeed = (student.nisn || '').replace(/\s+/g, '') || student.id;

  // Card white background & border
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, W, H, 2.4, 2.4, 'FD');

  // Subtle decorative tint circle & Tut Wuri Handayani watermark
  doc.setFillColor(236, 253, 245);
  doc.circle(x + W - 12, y + 26, 11, 'F');
  if (watermarkDataUrl) {
    drawImageDataUrlInPdf(doc, watermarkDataUrl, x + W - 32, y + 14.5, 27, 27);
  }

  // Emerald header
  doc.setFillColor(4, 120, 87);
  doc.roundedRect(x, y, W, 12.2, 2.4, 2.4, 'F');
  doc.rect(x, y + 9.2, W, 3, 'F');

  // Yellow stripe
  doc.setFillColor(250, 204, 21);
  doc.rect(x, y + 12.2, W, 1.0, 'F');

  // School logo badge
  doc.setFillColor(255, 255, 255);
  doc.circle(x + 7.2, y + 6.1, 4.2, 'F');
  if (logoDataUrl) {
    drawImageDataUrlInPdf(doc, logoDataUrl, x + 3.6, y + 2.5, 7.2, 7.2);
  }

  // Header text
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(SCHOOL_DISPLAY_NAME, x + 13.4, y + 5.6);

  doc.setTextColor(253, 224, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.0);
  doc.text('KARTU IDENTITAS PESERTA DIDIK • NISN', x + 13.4, y + 8.6);

  // Class pill in header
  doc.setFillColor(6, 78, 59);
  doc.setDrawColor(252, 211, 77);
  doc.setLineWidth(0.2);
  doc.roundedRect(x + W - 12.8, y + 2.4, 9.8, 7.4, 1.2, 1.2, 'FD');
  doc.setTextColor(254, 240, 138);
  doc.setFontSize(4.2);
  doc.text('KELAS', x + W - 7.9, y + 4.8, { align: 'center' });
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(6.2);
  doc.text(student.kelas.replace(/^Kelas\s+/i, '') || '-', x + W - 7.9, y + 8.1, {
    align: 'center',
  });

  // Photo / initials frame
  const px = x + 3.0;
  const py = y + 15.2;
  const pw = 16.8;
  const ph = 22.0;
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(4, 120, 87);
  doc.setLineWidth(0.3);
  doc.roundedRect(px, py, pw, ph, 1.6, 1.6, 'FD');

  if (photoDataUrl) {
    drawImageDataUrlInPdf(doc, photoDataUrl, px + 0.3, py + 0.3, pw - 0.6, ph - 0.6);
  } else {
    doc.setTextColor(6, 78, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(getStudentInitials(student.nama), px + pw / 2, py + ph / 2 + 1, {
      align: 'center',
    });
    doc.setFontSize(4.4);
    doc.setTextColor(5, 150, 105);
    doc.text('SISWA', px + pw / 2, py + ph / 2 + 5.2, { align: 'center' });
  }

  // Student biodata
  const tx = px + pw + 2.8;
  const maxTextW = W - (tx - x) - 2.8;
  doc.setTextColor(6, 95, 70);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.5);
  doc.text('NAMA LENGKAP', tx, y + 17.0);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  const nameLines = doc.splitTextToSize((student.nama || '-').toUpperCase(), maxTextW).slice(0, 2);
  doc.text(nameLines, tx, y + 20.1);
  const metaStartY = nameLines.length > 1 ? y + 25.4 : y + 23.8;

  const rows: Array<[string, string, boolean]> = [
    ['NISN', displayNisn, true],
    ['TTL', student.ttl || '-', false],
    ['Gender', student.jenisKelamin || '-', false],
    ['Kelas', student.kelas || '-', false],
  ];

  rows.forEach(([label, val, highlight], idx) => {
    const ry = metaStartY + idx * 3.1;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, tx, ry);

    doc.setFont(highlight ? 'courier' : 'helvetica', 'bold');
    doc.setFontSize(highlight ? 6.0 : 5.5);
    if (highlight) doc.setTextColor(6, 78, 59);
    else doc.setTextColor(30, 41, 59);
    const clipped = doc.splitTextToSize(`: ${val}`, maxTextW - 12.2)[0] || `: ${val}`;
    doc.text(clipped, tx + 11.8, ry);
  });

  // Separator line above barcode
  doc.setDrawColor(209, 250, 229);
  doc.setLineWidth(0.2);
  doc.line(x + 3, y + 40.2, x + W - 3, y + 40.2);

  // Deterministic vector Code-128B barcode
  const { bars, totalModules } = encodeCode128B(barcodeSeed);
  const barcodeW = 66;
  const barcodeH = 6.9;
  const barcodeX = x + (W - barcodeW) / 2;
  const barcodeY = y + 41.3;
  const moduleW = barcodeW / totalModules;

  doc.setFillColor(255, 255, 255);
  doc.rect(barcodeX, barcodeY, barcodeW, barcodeH, 'F');
  doc.setFillColor(15, 23, 42);
  for (const bar of bars) {
    doc.rect(barcodeX + bar.x * moduleW, barcodeY, bar.w * moduleW, barcodeH, 'F');
  }

  doc.setFont('courier', 'bold');
  doc.setFontSize(5.5);
  doc.setTextColor(51, 65, 85);
  doc.text(displayNisn !== '-' ? displayNisn : 'NISN BELUM DIISI', x + W / 2, y + 50.6, {
    align: 'center',
  });

  // Bottom emerald trim
  doc.setFillColor(6, 95, 70);
  doc.rect(x, y + H - 1.1, W, 1.1, 'F');
}

function drawPdfCardBack(params: {
  doc: jsPDF;
  x: number;
  y: number;
  student: KartuNisnStudent;
  logoDataUrl: string | null;
  watermarkDataUrl?: string | null;
  signatureDataUrl: string;
  principalTitle: string;
  principalName: string;
  principalNip: string;
  printDateLabel: string;
}) {
  const {
    doc,
    x,
    y,
    student,
    logoDataUrl,
    watermarkDataUrl,
    signatureDataUrl,
    principalTitle,
    principalName,
    principalNip,
    printDateLabel,
  } = params;
  const W = 85.6;
  const H = 53.98;

  // Card background
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, W, H, 2.4, 2.4, 'FD');

  // Tut Wuri Handayani background watermark
  if (watermarkDataUrl) {
    drawImageDataUrlInPdf(doc, watermarkDataUrl, x + (W - 31) / 2, y + 13.5, 31, 31);
  }

  // Header
  doc.setFillColor(4, 120, 87);
  doc.roundedRect(x, y, W, 8.8, 2.4, 2.4, 'F');
  doc.rect(x, y + 5.8, W, 3, 'F');

  // Yellow stripe
  doc.setFillColor(250, 204, 21);
  doc.rect(x, y + 8.8, W, 0.9, 'F');

  // Logo mini
  doc.setFillColor(255, 255, 255);
  doc.circle(x + 5.9, y + 4.4, 2.8, 'F');
  if (logoDataUrl) {
    drawImageDataUrlInPdf(doc, logoDataUrl, x + 3.4, y + 1.9, 5.0, 5.0);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.text(SCHOOL_DISPLAY_NAME, x + 10.2, y + 5.2);

  // Badge KARTU NISN
  doc.setFillColor(250, 204, 21);
  doc.roundedRect(x + W - 18.2, y + 2.3, 15.2, 4.2, 1.0, 1.0, 'F');
  doc.setTextColor(6, 78, 59);
  doc.setFontSize(4.7);
  doc.text('KARTU NISN', x + W - 10.6, y + 5.1, { align: 'center' });

  // Address box
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.setLineWidth(0.2);
  doc.roundedRect(x + 3.2, y + 11.4, W - 6.4, 8.8, 1.2, 1.2, 'FD');

  doc.setTextColor(6, 95, 70);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.6);
  doc.text('ALAMAT SEKOLAH', x + 5.2, y + 14.3);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.5);
  const addrLines = doc.splitTextToSize(SCHOOL_ADDRESS, W - 10.4).slice(0, 2);
  doc.text(addrLines, x + 5.2, y + 17.2);

  // Rules
  doc.setTextColor(6, 78, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.8);
  doc.text('KETENTUAN PENGGUNAAN', x + 3.6, y + 23.2);

  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.0);
  doc.text('1. Kartu ini merupakan tanda pengenal resmi siswa aktif.', x + 3.6, y + 26.1);
  doc.text('2. Simpan dengan baik dan tidak untuk dipindahtangankan.', x + 3.6, y + 28.6);
  doc.text('3. Bila menemukan kartu ini, mohon dikembalikan ke sekolah.', x + 3.6, y + 31.1);

  // Left footer metadata
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.5);
  doc.text('NISN SISWA', x + 3.6, y + 43.2);
  doc.setTextColor(6, 78, 59);
  doc.setFont('courier', 'bold');
  doc.setFontSize(5.9);
  doc.text(student.nisn || '-', x + 3.6, y + 46.1);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.4);
  doc.text(`Dicetak: ${printDateLabel}`, x + 3.6, y + 49.0);

  // Right footer stamped signature block
  const sigCenterX = x + W - 21.0;
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.5);
  doc.text(`Jelu Air, ${printDateLabel}`, sigCenterX, y + 33.4, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.6);
  doc.text(principalTitle, sigCenterX, y + 35.8, { align: 'center' });

  if (signatureDataUrl) {
    drawImageDataUrlInPdf(doc, signatureDataUrl, sigCenterX - 13, y + 36.2, 26, 9.6);
  }

  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.25);
  doc.line(sigCenterX - 16.5, y + 46.2, sigCenterX + 16.5, y + 46.2);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.9);
  doc.text(principalName, sigCenterX, y + 48.5, { align: 'center' });

  doc.setTextColor(51, 65, 85);
  doc.setFont('courier', 'bold');
  doc.setFontSize(4.2);
  doc.text(principalNip ? `NIP. ${principalNip}` : 'NIP. -', sigCenterX, y + 50.8, {
    align: 'center',
  });

  // Bottom emerald trim
  doc.setFillColor(6, 95, 70);
  doc.rect(x, y + H - 1.1, W, 1.1, 'F');
}

export const KartuNisn: React.FC<KartuNisnProps> = ({
  allStudents = [],
  model8355ByStudent = {},
  settings,
  availableClasses = [],
  activeClass,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();
  const sigInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [classFilter, setClassFilter] = useState<string>(
    activeClass && availableClasses.includes(activeClass) ? activeClass : 'ALL'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sideMode, setSideMode] = useState<'front' | 'back' | 'both'>('front');
  const [viewMode, setViewMode] = useState<'bulk' | 'single'>('bulk');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [exportingPdf, setExportingPdf] = useState(false);

  // Manual quick-add form state (persisted locally — 100% client-side)
  const [manualStudents, setManualStudents] = useState<KartuNisnStudent[]>(() =>
    safeReadLocalJson<KartuNisnStudent[]>(STORAGE_KEY_MANUAL_STUDENTS, [])
  );
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualNama, setManualNama] = useState('');
  const [manualNisn, setManualNisn] = useState('');
  const [manualTtl, setManualTtl] = useState('');
  const [manualGender, setManualGender] = useState<'Laki-laki' | 'Perempuan'>('Laki-laki');
  const [manualKelas, setManualKelas] = useState<string>(availableClasses[0] || 'Kelas 1');

  // Optional per-student photo overrides (localStorage)
  const [studentPhotos, setStudentPhotos] = useState<Record<string, string>>(() =>
    safeReadLocalJson<Record<string, string>>(STORAGE_KEY_PHOTOS, {})
  );
  const [uploadingPhotoForId, setUploadingPhotoForId] = useState<string | null>(null);

  // Custom stamped principal signature (localStorage; falls back to settings.ttdKepsek)
  const [customSignature, setCustomSignature] = useState<string>(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY_SIGNATURE) || '';
    } catch {
      return '';
    }
  });
  const [useSettingsSignatureFallback, setUseSettingsSignatureFallback] = useState(true);
  const [principalMeta, setPrincipalMeta] = useState<{
    title: string;
    name: string;
    nip: string;
  }>(() => {
    const saved = safeReadLocalJson<{ title?: string; name?: string; nip?: string }>(
      STORAGE_KEY_PRINCIPAL_META,
      {}
    );
    return {
      title: saved.title || DEFAULT_PRINCIPAL_TITLE,
      name: saved.name || DEFAULT_PRINCIPAL_NAME,
      nip: typeof saved.nip === 'string' ? saved.nip : '',
    };
  });
  const [showSignaturePanel, setShowSignaturePanel] = useState(false);

  const effectivePrincipalNip = useMemo(
    () => (principalMeta.nip || '').trim() || (settings?.principalNip || '').trim(),
    [principalMeta.nip, settings?.principalNip]
  );

  const logoSrc = useMemo(() => getSchoolLogoSrc(settings), [settings]);
  const printDateLabel = useMemo(
    () =>
      new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    []
  );

  const activeSignatureSrc = useMemo(() => {
    if (customSignature) return customSignature;
    if (useSettingsSignatureFallback && typeof settings?.ttdKepsek === 'string') {
      return settings.ttdKepsek.trim();
    }
    return '';
  }, [customSignature, useSettingsSignatureFallback, settings?.ttdKepsek]);

  // Persist local additions safely
  useEffect(() => {
    safeWriteLocal(STORAGE_KEY_MANUAL_STUDENTS, JSON.stringify(manualStudents));
  }, [manualStudents]);

  useEffect(() => {
    safeWriteLocal(STORAGE_KEY_PRINCIPAL_META, JSON.stringify(principalMeta));
  }, [principalMeta]);

  // Build normalized students directly from Model 8355 + Master Students
  const appStudents = useMemo<KartuNisnStudent[]>(() => {
    return allStudents.map((stu) => {
      const ext = model8355ByStudent[stu.id];
      return {
        id: stu.id,
        nama: stu.name || '-',
        nisn: (stu.nisn || '').trim(),
        ttl: formatTtlFromModel8355(ext),
        jenisKelamin: formatGenderFromModel8355(ext),
        kelas: stu.className || '-',
        hasModel8355: Boolean(ext),
      };
    });
  }, [allStudents, model8355ByStudent]);

  const usingFallback = appStudents.length === 0 && manualStudents.length === 0;

  const combinedStudents = useMemo<KartuNisnStudent[]>(() => {
    if (usingFallback) return FALLBACK_SAMPLE_STUDENTS;
    return [...manualStudents, ...appStudents];
  }, [usingFallback, manualStudents, appStudents]);

  // Class list combining availableClasses & any class present in student data
  const classOptions = useMemo(() => {
    const set = new Set<string>(availableClasses);
    combinedStudents.forEach((s) => {
      if (s.kelas && s.kelas !== '-') set.add(s.kelas);
    });
    return Array.from(set);
  }, [availableClasses, combinedStudents]);

  const classCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    combinedStudents.forEach((s) => {
      counts[s.kelas] = (counts[s.kelas] || 0) + 1;
    });
    return counts;
  }, [combinedStudents]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return combinedStudents.filter((s) => {
      if (classFilter !== 'ALL' && s.kelas !== classFilter) return false;
      if (!q) return true;
      return (
        s.nama.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q)
      );
    });
  }, [combinedStudents, classFilter, searchQuery]);

  // Keep selected student valid
  useEffect(() => {
    if (filteredStudents.length === 0) {
      setSelectedStudentId('');
      return;
    }
    const stillExists = filteredStudents.some((s) => s.id === selectedStudentId);
    if (!stillExists) {
      setSelectedStudentId(filteredStudents[0].id);
    }
  }, [filteredStudents, selectedStudentId]);

  const selectedStudent = useMemo(
    () => filteredStudents.find((s) => s.id === selectedStudentId) || filteredStudents[0] || null,
    [filteredStudents, selectedStudentId]
  );

  const cardsToDisplay = useMemo(
    () => (viewMode === 'single' ? (selectedStudent ? [selectedStudent] : []) : filteredStudents),
    [viewMode, selectedStudent, filteredStudents]
  );

  const model8355CompleteCount = useMemo(
    () =>
      filteredStudents.filter((s) => s.hasModel8355 && s.ttl !== '-' && s.jenisKelamin !== '-')
        .length,
    [filteredStudents]
  );

  const handleAddManualStudent = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNama = manualNama.trim();
    const cleanNisn = manualNisn.trim();
    if (!cleanNama) {
      showToast('Nama lengkap siswa wajib diisi.', 'error');
      return;
    }
    if (!cleanNisn) {
      showToast('NISN siswa wajib diisi agar barcode dapat dibuat.', 'error');
      return;
    }

    const newEntry: KartuNisnStudent = {
      id: `manual_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      nama: cleanNama,
      nisn: cleanNisn,
      ttl: manualTtl.trim() || '-',
      jenisKelamin: manualGender,
      kelas: manualKelas.trim() || 'Kelas 1',
      isManual: true,
    };

    setManualStudents((prev) => [newEntry, ...prev]);
    setSelectedStudentId(newEntry.id);
    if (classFilter !== 'ALL' && classFilter !== newEntry.kelas) {
      setClassFilter(newEntry.kelas);
    }
    setManualNama('');
    setManualNisn('');
    setManualTtl('');
    setShowManualForm(false);
    showToast(`Kartu manual "${cleanNama}" berhasil ditambahkan.`, 'success');
  };

  const handleRemoveManualStudent = (id: string) => {
    setManualStudents((prev) => prev.filter((s) => s.id !== id));
    setStudentPhotos((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      safeWriteLocal(STORAGE_KEY_PHOTOS, JSON.stringify(next));
      return next;
    });
    showToast('Data siswa manual berhasil dihapus.', 'info');
  };

  const handleSignatureUpload = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Pilih berkas gambar tanda tangan bercap (PNG/JPG/WebP).', 'error');
      return;
    }
    try {
      const { dataUrl } = await compressSchoolMediaImage(file, {
        maxWidth: 480,
        maxHeight: 260,
        maxDataUrlLength: 200_000,
        preserveTransparency: true,
      });
      setCustomSignature(dataUrl);
      const saved = safeWriteLocal(STORAGE_KEY_SIGNATURE, dataUrl);
      showToast(
        saved
          ? 'Tanda tangan bercap Plt. Kepala Sekolah berhasil disimpan.'
          : 'Tanda tangan bercap dimuat (penyimpanan browser penuh).',
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal memproses gambar tanda tangan bercap.',
        'error'
      );
    }
  };

  const handleStudentPhotoUpload = async (file: File | null) => {
    if (!file || !uploadingPhotoForId) return;
    if (!file.type.startsWith('image/')) {
      showToast('Pilih berkas foto siswa (JPG/PNG/WebP).', 'error');
      return;
    }
    try {
      const { dataUrl } = await compressSchoolMediaImage(file, {
        maxWidth: 260,
        maxHeight: 340,
        maxDataUrlLength: 90_000,
        preserveTransparency: false,
      });
      setStudentPhotos((prev) => {
        const next = { ...prev, [uploadingPhotoForId]: dataUrl };
        safeWriteLocal(STORAGE_KEY_PHOTOS, JSON.stringify(next));
        return next;
      });
      showToast('Foto siswa berhasil dipasang pada kartu.', 'success');
    } catch {
      showToast('Gagal memproses foto siswa.', 'error');
    } finally {
      setUploadingPhotoForId(null);
    }
  };

  const handleSavePdf = async () => {
    if (cardsToDisplay.length === 0) {
      showToast('Tidak ada data siswa untuk diekspor ke PDF.', 'info');
      return;
    }
    setExportingPdf(true);
    try {
      const [logoDataUrl, watermarkDataUrl] = await Promise.all([
        loadSchoolLogoDataUrl(settings),
        loadFadedWatermarkDataUrl(TUT_WURI_LOGO_URL, 0.09),
      ]);
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const pageW = 210;
      const cardW = 85.6;
      const cardH = 53.98;
      const gapX = 8;
      const gapY = 8;
      const gridW = cardW * 2 + gapX;
      const startX = (pageW - gridW) / 2; // centered nicely inside 10mm margin
      const startY = 18;

      const drawCutRect = (x: number, y: number) => {
        doc.setDrawColor(100, 116, 139);
        doc.setLineWidth(0.25);
        doc.setLineDashPattern([1.6, 1.4], 0);
        doc.rect(x - 1.2, y - 1.2, cardW + 2.4, cardH + 2.4);
        doc.setLineDashPattern([], 0);
      };

      const drawPageHeader = (subtitle: string) => {
        doc.setTextColor(6, 78, 59);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.text(`${SCHOOL_DISPLAY_NAME} — KARTU NISN (CR80: 85,6 × 53,98 mm)`, pageW / 2, 10, {
          align: 'center',
        });
        doc.setTextColor(100, 116, 139);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.text(subtitle, pageW / 2, 14, { align: 'center' });
      };

      if (viewMode === 'single' && cardsToDisplay.length === 1) {
        const stu = cardsToDisplay[0];
        drawPageHeader(`Mode 1 Siswa • ${stu.nama} (${stu.kelas}) • Dicetak ${printDateLabel}`);

        const leftX = startX;
        const rightX = startX + cardW + gapX;
        const centerY = 30;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(6, 95, 70);
        doc.text('SISI DEPAN', leftX + cardW / 2, centerY - 3.5, { align: 'center' });
        drawCutRect(leftX, centerY);
        drawPdfCardFront({
          doc,
          x: leftX,
          y: centerY,
          student: stu,
          logoDataUrl,
          watermarkDataUrl,
          photoDataUrl: studentPhotos[stu.id],
        });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(6, 95, 70);
        doc.text('SISI BELAKANG', rightX + cardW / 2, centerY - 3.5, { align: 'center' });
        drawCutRect(rightX, centerY);
        drawPdfCardBack({
          doc,
          x: rightX,
          y: centerY,
          student: stu,
          logoDataUrl,
          watermarkDataUrl,
          signatureDataUrl: activeSignatureSrc,
          principalTitle: principalMeta.title || DEFAULT_PRINCIPAL_TITLE,
          principalName: principalMeta.name || DEFAULT_PRINCIPAL_NAME,
          principalNip: effectivePrincipalNip,
          printDateLabel,
        });

        doc.save(`Kartu_NISN_${sanitizeFileToken(stu.nama)}_${sanitizeFileToken(stu.nisn)}.pdf`);
      } else if (sideMode === 'both') {
        const rowsPerPage = 4;
        const totalPages = Math.ceil(cardsToDisplay.length / rowsPerPage);

        for (let page = 0; page < totalPages; page++) {
          if (page > 0) doc.addPage('a4', 'portrait');
          const slice = cardsToDisplay.slice(page * rowsPerPage, (page + 1) * rowsPerPage);
          drawPageHeader(
            `Kelas: ${classFilter === 'ALL' ? 'Semua Kelas' : classFilter} • Depan & Belakang • Hal. ${page + 1}/${totalPages} • ${printDateLabel}`
          );

          slice.forEach((stu, rowIdx) => {
            const cy = startY + rowIdx * (cardH + gapY);
            drawCutRect(startX, cy);
            drawPdfCardFront({
              doc,
              x: startX,
              y: cy,
              student: stu,
              logoDataUrl,
              watermarkDataUrl,
              photoDataUrl: studentPhotos[stu.id],
            });
            const rightX = startX + cardW + gapX;
            drawCutRect(rightX, cy);
            drawPdfCardBack({
              doc,
              x: rightX,
              y: cy,
              student: stu,
              logoDataUrl,
              watermarkDataUrl,
              signatureDataUrl: activeSignatureSrc,
              principalTitle: principalMeta.title || DEFAULT_PRINCIPAL_TITLE,
              principalName: principalMeta.name || DEFAULT_PRINCIPAL_NAME,
              principalNip: effectivePrincipalNip,
              printDateLabel,
            });
          });
        }

        doc.save(
          `Kartu_NISN_${sanitizeFileToken(classFilter === 'ALL' ? 'Semua_Kelas' : classFilter)}_Depan_Belakang.pdf`
        );
      } else {
        const perPage = 8; // 2 cols x 4 rows
        const totalPages = Math.ceil(cardsToDisplay.length / perPage);

        for (let page = 0; page < totalPages; page++) {
          if (page > 0) doc.addPage('a4', 'portrait');
          const slice = cardsToDisplay.slice(page * perPage, (page + 1) * perPage);
          drawPageHeader(
            `Kelas: ${classFilter === 'ALL' ? 'Semua Kelas' : classFilter} • Sisi ${sideMode === 'front' ? 'Depan' : 'Belakang'} • Hal. ${page + 1}/${totalPages} • ${printDateLabel}`
          );

          slice.forEach((stu, idx) => {
            const col = idx % 2;
            const row = Math.floor(idx / 2);
            const cx = startX + col * (cardW + gapX);
            const cy = startY + row * (cardH + gapY);
            drawCutRect(cx, cy);
            if (sideMode === 'front') {
              drawPdfCardFront({
                doc,
                x: cx,
                y: cy,
                student: stu,
                logoDataUrl,
                watermarkDataUrl,
                photoDataUrl: studentPhotos[stu.id],
              });
            } else {
              drawPdfCardBack({
                doc,
                x: cx,
                y: cy,
                student: stu,
                logoDataUrl,
                watermarkDataUrl,
                signatureDataUrl: activeSignatureSrc,
                principalTitle: principalMeta.title || DEFAULT_PRINCIPAL_TITLE,
                principalName: principalMeta.name || DEFAULT_PRINCIPAL_NAME,
                principalNip: effectivePrincipalNip,
                printDateLabel,
              });
            }
          });
        }

        doc.save(
          `Kartu_NISN_${sanitizeFileToken(classFilter === 'ALL' ? 'Semua_Kelas' : classFilter)}_${sideMode === 'front' ? 'Depan' : 'Belakang'}.pdf`
        );
      }

      showToast('File PDF Kartu NISN ukuran CR80 (A4 Portrait) berhasil diunduh.', 'success');
    } catch (err) {
      console.error(err);
      showToast('Gagal membuat file PDF Kartu NISN.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrint = () => {
    if (cardsToDisplay.length === 0) {
      showToast('Tidak ada kartu untuk dicetak.', 'info');
      return;
    }
    printDocument({
      title: `Kartu_NISN_${classFilter === 'ALL' ? 'Semua_Kelas' : classFilter}`,
      orientation: 'portrait',
      paperSize: 'A4',
    });
  };

  return (
    <section className="space-y-5">
      {/* Hidden Inputs */}
      <input
        ref={sigInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          void handleSignatureUpload(e.target.files?.[0] || null);
          e.target.value = '';
        }}
      />
      <input
        ref={photoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          void handleStudentPhotoUpload(e.target.files?.[0] || null);
          e.target.value = '';
        }}
      />

      {/* Emerald Header Banner */}
      <div className="no-print overflow-hidden rounded-2xl border border-emerald-700/30 bg-[linear-gradient(128deg,#064e3b_0%,#047857_56%,#059669_100%)] p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-300/60 bg-white/15 text-amber-300">
              <IdCard className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-white sm:text-lg">
                  Cetak Kartu NISN Siswa
                </h2>
                <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-950">
                  CR80 · 85,6 × 53,98 mm
                </span>
              </div>
              <p className="mt-0.5 text-xs text-emerald-100/95">
                {SCHOOL_DISPLAY_NAME} · Terhubung otomatis dengan data siswa &amp; biodata <strong>Model 8355</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSignaturePanel((prev) => !prev)}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-300/50 bg-amber-400/20 px-3 text-xs font-semibold text-amber-100 transition-colors hover:bg-amber-400/30"
            >
              <FileSignature className="h-4 w-4" />
              <span>TTD Bercap</span>
            </button>
            <button
              type="button"
              onClick={() => setShowManualForm((prev) => !prev)}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Manual</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/15 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak A4</span>
            </button>
            <button
              type="button"
              disabled={exportingPdf || cardsToDisplay.length === 0}
              onClick={() => void handleSavePdf()}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-400 px-4 text-xs font-extrabold text-emerald-950 shadow-xs transition-colors hover:bg-amber-300 disabled:opacity-60"
            >
              {exportingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Simpan PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* Fallback Notice */}
      {usingFallback && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          <span>
            Data siswa pada aplikasi/Model 8355 masih kosong — menampilkan <strong>{FALLBACK_SAMPLE_STUDENTS.length} data contoh</strong> sementara agar tampilan kartu dapat langsung dicek dan dicetak.
          </span>
        </div>
      )}

      {/* Upload Stamped Principal Signature Panel */}
      {showSignaturePanel && (
        <div className="no-print rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-emerald-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-emerald-950">
                Tanda Tangan Bercap Plt. Kepala Sekolah
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Unggah gambar tanda tangan bercap (PNG transparan disarankan) untuk ditampilkan di sisi belakang Kartu NISN. Tersimpan aman di perangkat ini.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSignaturePanel(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Tutup panel tanda tangan"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="space-y-3 md:col-span-6">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Jabatan Penandatangan
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={principalMeta.title}
                  onChange={(e) => setPrincipalMeta((prev) => ({ ...prev, title: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Kepala Sekolah
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={principalMeta.name}
                  onChange={(e) => setPrincipalMeta((prev) => ({ ...prev, name: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  NIP Kepala Sekolah
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={principalMeta.nip}
                  onChange={(e) => setPrincipalMeta((prev) => ({ ...prev, nip: e.target.value }))}
                  placeholder={settings?.principalNip || 'Contoh: 19780512 200501 2 010'}
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                />
                {settings?.principalNip && !principalMeta.nip.trim() && (
                  <p className="mt-1 text-[11px] text-emerald-700">
                    Otomatis mengikuti NIP di Pengaturan Sekolah ({settings.principalNip}).
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => sigInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{customSignature ? 'Ganti TTD Bercap' : 'Upload TTD Bercap'}</span>
                </button>
                {settings?.ttdKepsek && customSignature && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomSignature('');
                      setUseSettingsSignatureFallback(true);
                      try {
                        window.localStorage.removeItem(STORAGE_KEY_SIGNATURE);
                      } catch {
                        // ignore
                      }
                      showToast('Kembali menggunakan tanda tangan dari Pengaturan Sekolah.', 'info');
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Pakai TTD Pengaturan</span>
                  </button>
                )}
                {activeSignatureSrc && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomSignature('');
                      setUseSettingsSignatureFallback(false);
                      try {
                        window.localStorage.removeItem(STORAGE_KEY_SIGNATURE);
                      } catch {
                        // ignore
                      }
                      showToast('Tanda tangan dilepas dari pratinjau kartu.', 'info');
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus TTD</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-4 text-center md:col-span-6">
              <p className="text-[11px] font-semibold text-emerald-900">
                Pratinjau pada Sisi Belakang Kartu
              </p>
              <div className="mt-2 w-[190px] rounded-lg border border-slate-200 bg-white px-3 py-2">
                <p className="text-[10px] text-slate-600">Jelu Air, {printDateLabel}</p>
                <p className="text-[10px] font-bold text-slate-900">{principalMeta.title}</p>
                <div className="flex h-12 items-center justify-center">
                  {activeSignatureSrc ? (
                    <img
                      src={activeSignatureSrc}
                      alt="Pratinjau TTD bercap"
                      className="max-h-12 max-w-[140px] object-contain mix-blend-multiply"
                    />
                  ) : (
                    <span className="text-[10px] italic text-slate-400">Belum ada gambar TTD bercap</span>
                  )}
                </div>
                <p className="border-t border-slate-700 pt-0.5 text-[11px] font-bold text-slate-950">
                  {principalMeta.name}
                </p>
                <p className="mt-0.5 font-mono text-[9.5px] font-semibold text-slate-700 tabular-nums">
                  {effectivePrincipalNip ? `NIP. ${effectivePrincipalNip}` : 'NIP. -'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Manual Add Form */}
      {showManualForm && (
        <form
          onSubmit={handleAddManualStudent}
          className="no-print rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <div className="mb-3 flex items-center justify-between border-b border-emerald-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-emerald-950">
                Tambah Data Kartu Siswa Manual (Cepat)
              </h3>
              <p className="text-xs text-slate-500">
                Data manual disimpan di perangkat ini (tidak mengubah Buku Induk atau Model 8355).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Tutup form manual"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Lengkap <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={manualNama}
                onChange={(e) => setManualNama(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                NISN <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={manualNisn}
                onChange={(e) => setManualNisn(e.target.value)}
                placeholder="Contoh: 0151234567"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tempat, Tanggal Lahir
              </label>
              <input
                type="text"
                value={manualTtl}
                onChange={(e) => setManualTtl(e.target.value)}
                placeholder="Jelu Air, 12 Mei 2015"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Jenis Kelamin
              </label>
              <select
                value={manualGender}
                onChange={(e) => setManualGender(e.target.value as 'Laki-laki' | 'Perempuan')}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              >
                <option value="Laki-laki">Laki-laki</option>
                <option value="Perempuan">Perempuan</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Kelas</label>
              <input
                type="text"
                list="kartu-nisn-class-options"
                value={manualKelas}
                onChange={(e) => setManualKelas(e.target.value)}
                placeholder="Kelas 5"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
              <datalist id="kartu-nisn-class-options">
                {classOptions.map((cls) => (
                  <option key={cls} value={cls} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Tambahkan ke Daftar Cetak</span>
            </button>
          </div>
        </form>
      )}

      {/* Controls Toolbar (Class Selector from Model 8355, Search, Mode & Side Toggle) */}
      <div className="no-print space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Search */}
          <div className="relative lg:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, NISN, atau kelas..."
              className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
            />
          </div>

          {/* Class Selector */}
          <div className="lg:col-span-3">
            <select
              aria-label="Pilih Kelas dari Model 8355"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
            >
              <option value="ALL">Semua Kelas ({combinedStudents.length})</option>
              {classOptions.map((cls) => (
                <option key={cls} value={cls}>
                  {cls} ({classCounts[cls] || 0} siswa)
                </option>
              ))}
            </select>
          </div>

          {/* Side Toggle */}
          <div className="lg:col-span-3">
            <div className="inline-flex h-10 w-full rounded-lg border border-slate-200 bg-slate-50 p-1">
              {(
                [
                  { id: 'front', label: 'Depan' },
                  { id: 'back', label: 'Belakang' },
                  { id: 'both', label: 'Keduanya' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSideMode(opt.id)}
                  className={`flex-1 rounded-md text-xs font-semibold transition-colors ${
                    sideMode === opt.id
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-emerald-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bulk vs Single Toggle */}
          <div className="lg:col-span-2">
            <div className="inline-flex h-10 w-full rounded-lg border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setViewMode('bulk')}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors ${
                  viewMode === 'bulk'
                    ? 'bg-white text-emerald-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Mode Massal (Grid A4)"
              >
                <Users className="h-3.5 w-3.5" />
                <span>A4</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('single')}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors ${
                  viewMode === 'single'
                    ? 'bg-white text-emerald-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Mode 1 Siswa Terpilih"
              >
                <User className="h-3.5 w-3.5" />
                <span>1</span>
              </button>
            </div>
          </div>
        </div>

        {/* Single-student quick picker */}
        {viewMode === 'single' && filteredStudents.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
            <label className="text-xs font-semibold text-slate-600">Pilih Siswa:</label>
            <select
              value={selectedStudent?.id || ''}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="h-9 min-w-[240px] flex-1 rounded-lg border border-emerald-200 bg-emerald-50/40 px-3 text-sm font-semibold text-emerald-950 focus:border-emerald-700 focus:outline-none sm:max-w-sm"
            >
              {filteredStudents.map((stu) => (
                <option key={stu.id} value={stu.id}>
                  {stu.nama} — {stu.kelas} ({stu.nisn || 'NISN -'})
                </option>
              ))}
            </select>
            {selectedStudent && (
              <button
                type="button"
                onClick={() => {
                  setUploadingPhotoForId(selectedStudent.id);
                  photoInputRef.current?.click();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>{studentPhotos[selectedStudent.id] ? 'Ganti Foto Siswa' : 'Pasang Foto Siswa'}</span>
              </button>
            )}
          </div>
        )}

        {/* Quick stats line */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600 tabular-nums">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Menampilkan <strong className="text-emerald-900">{cardsToDisplay.length}</strong> dari{' '}
              <strong>{filteredStudents.length}</strong> siswa
            </span>
            <span className="text-slate-300">·</span>
            <span>
              Kelas:{' '}
              <strong className="text-slate-900">
                {classFilter === 'ALL' ? 'Semua Kelas' : classFilter}
              </strong>
            </span>
            {!usingFallback && (
              <>
                <span className="text-slate-300">·</span>
                <span>
                  Data Model 8355 lengkap:{' '}
                  <strong className="text-emerald-700">{model8355CompleteCount}</strong> siswa
                </span>
              </>
            )}
            {manualStudents.length > 0 && (
              <>
                <span className="text-slate-300">·</span>
                <span>
                  Manual: <strong className="text-amber-700">{manualStudents.length}</strong>
                </span>
              </>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <Layers className="h-3.5 w-3.5 text-emerald-700" />
            <span>
              {viewMode === 'bulk'
                ? sideMode === 'both'
                  ? 'A4 Portrait · 4 siswa/lembar (Depan & Belakang)'
                  : 'A4 Portrait · 8 kartu/lembar'
                : 'A4 Portrait · Pratinjau 1 Siswa'}
            </span>
          </span>
        </div>
      </div>

      {/* Printable Preview Workspace */}
      {cardsToDisplay.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <IdCard className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-2 text-sm font-bold text-slate-800">
            Tidak ada siswa yang sesuai pencarian atau filter kelas.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Ubah kata kunci pencarian, pilih kelas lain, atau tambahkan siswa manual.
          </p>
        </div>
      ) : (
        <div className="kartu-nisn-print-sheet rounded-2xl border border-slate-200 bg-slate-100/80 p-4 sm:p-6">
          {/* Print Header */}
          <div className="print-only mb-[4mm] text-center">
            <p className="text-[10pt] font-bold text-emerald-950">
              {SCHOOL_DISPLAY_NAME} — KARTU NISN SISWA (CR80: 85,6 × 53,98 mm)
            </p>
            <p className="text-[8pt] text-slate-600">
              Kelas: {classFilter === 'ALL' ? 'Semua Kelas' : classFilter} · Dicetak {printDateLabel} · Gunting mengikuti garis putus-putus
            </p>
          </div>

          {viewMode === 'single' && selectedStudent ? (
            <div className="flex flex-col items-center gap-6">
              <div className="flex flex-wrap items-start justify-center gap-6">
                <div className="flex flex-col items-center gap-2">
                  <span className="no-print text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                    Sisi Depan (CR80)
                  </span>
                  <div className="kartu-nisn-cut-cell rounded-[3.2mm] border border-dashed border-slate-400 bg-white/70 p-[1.5mm]">
                    <KartuNisnFront
                      student={selectedStudent}
                      logoSrc={logoSrc}
                      signatureSrc={activeSignatureSrc}
                      principalTitle={principalMeta.title || DEFAULT_PRINCIPAL_TITLE}
                      principalName={principalMeta.name || DEFAULT_PRINCIPAL_NAME}
                      principalNip={effectivePrincipalNip}
                      printDateLabel={printDateLabel}
                      photoSrc={studentPhotos[selectedStudent.id]}
                    />
                  </div>
                </div>

                <div className="flex flex-col items-center gap-2">
                  <span className="no-print text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                    Sisi Belakang (CR80)
                  </span>
                  <div className="kartu-nisn-cut-cell rounded-[3.2mm] border border-dashed border-slate-400 bg-white/70 p-[1.5mm]">
                    <KartuNisnBack
                      student={selectedStudent}
                      logoSrc={logoSrc}
                      signatureSrc={activeSignatureSrc}
                      principalTitle={principalMeta.title || DEFAULT_PRINCIPAL_TITLE}
                      principalName={principalMeta.name || DEFAULT_PRINCIPAL_NAME}
                      principalNip={effectivePrincipalNip}
                      printDateLabel={printDateLabel}
                    />
                  </div>
                </div>
              </div>

              {selectedStudent.isManual && (
                <button
                  type="button"
                  onClick={() => handleRemoveManualStudent(selectedStudent.id)}
                  className="no-print inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus Siswa Manual Ini</span>
                </button>
              )}
            </div>
          ) : (
            <div className="kartu-nisn-grid mx-auto grid w-fit grid-cols-1 justify-items-center gap-[5mm] md:grid-cols-2">
              {cardsToDisplay.map((stu) => (
                <React.Fragment key={stu.id}>
                  {(sideMode === 'front' || sideMode === 'both') && (
                    <div className="kartu-nisn-cut-cell group relative rounded-[3.2mm] border border-dashed border-slate-400 bg-white/60 p-[1.4mm]">
                      <div className="no-print absolute -right-2 -top-2 z-20 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStudentId(stu.id);
                            setViewMode('single');
                          }}
                          className="flex h-6 items-center gap-1 rounded-md border border-emerald-200 bg-white px-2 text-[10px] font-semibold text-emerald-900 shadow-sm hover:bg-emerald-50"
                          title="Fokus 1 Siswa"
                        >
                          <User className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setUploadingPhotoForId(stu.id);
                            photoInputRef.current?.click();
                          }}
                          className="flex h-6 items-center rounded-md border border-slate-200 bg-white px-1.5 text-slate-700 shadow-sm hover:bg-slate-50"
                          title="Pasang Foto Siswa"
                        >
                          <ImagePlus className="h-3 w-3" />
                        </button>
                        {stu.isManual && (
                          <button
                            type="button"
                            onClick={() => handleRemoveManualStudent(stu.id)}
                            className="flex h-6 items-center rounded-md border border-rose-200 bg-rose-50 px-1.5 text-rose-700 shadow-sm hover:bg-rose-100"
                            title="Hapus Data Manual"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <KartuNisnFront
                        student={stu}
                        logoSrc={logoSrc}
                        signatureSrc={activeSignatureSrc}
                        principalTitle={principalMeta.title || DEFAULT_PRINCIPAL_TITLE}
                        principalName={principalMeta.name || DEFAULT_PRINCIPAL_NAME}
                        principalNip={effectivePrincipalNip}
                        printDateLabel={printDateLabel}
                        photoSrc={studentPhotos[stu.id]}
                      />
                    </div>
                  )}

                  {(sideMode === 'back' || sideMode === 'both') && (
                    <div className="kartu-nisn-cut-cell rounded-[3.2mm] border border-dashed border-slate-400 bg-white/60 p-[1.4mm]">
                      <KartuNisnBack
                        student={stu}
                        logoSrc={logoSrc}
                        signatureSrc={activeSignatureSrc}
                        principalTitle={principalMeta.title || DEFAULT_PRINCIPAL_TITLE}
                        principalName={principalMeta.name || DEFAULT_PRINCIPAL_NAME}
                        principalNip={effectivePrincipalNip}
                        printDateLabel={printDateLabel}
                      />
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default KartuNisn;
