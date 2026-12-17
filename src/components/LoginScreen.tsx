import React, { Suspense, lazy, useState } from 'react';
import {
  BookOpenCheck,
  Building2,
  Database,
  Layers,
  LogIn,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  APP_LOGO_URL,
  APP_VERSION,
  DEFAULT_DEVELOPER_PROFILE,
  DEVELOPER_APP_DIDIKIN_LOGO_URL,
  DEVELOPER_APP_KELASSAKU_LOGO_URL,
  DEVELOPER_APP_SINYIUR_LOGO_URL,
  LOGIN_SCHOOL_LOGO_URL,
  PEMDA_SAMBAS_LOGO_URL,
  TUT_WURI_LOGO_URL,
} from '../types';
import { LiveClock } from './LiveClock';
import { OfflineIndicator } from './OfflineIndicator';

const DeveloperAboutModal = lazy(() =>
  import('./DeveloperAboutModal').then((m) => ({ default: m.DeveloperAboutModal }))
);

interface LoginScreenProps {
  onGoogleLogin: () => Promise<void>;
  errorMessage?: string | null;
  infoMessage?: string | null;
}

const APP_PILLARS: ReadonlyArray<{
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { label: 'Data Terpusat', Icon: Database },
  { label: 'Manajemen Sekolah', Icon: Building2 },
  { label: 'Administrasi Kelas', Icon: BookOpenCheck },
  { label: 'Sistem Terintegrasi', Icon: Layers },
];

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

function formatLastUpdatedIndonesian(): string {
  const rawBuildId = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';
  const parsed = rawBuildId ? new Date(rawBuildId) : new Date();
  const targetDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(targetDate);
    const getPart = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((p) => p.type === type)?.value ?? '';
    const year = Number(getPart('year'));
    const month = Number(getPart('month'));
    const day = Number(getPart('day'));
    const rawHour = getPart('hour');
    const hour = rawHour === '24' ? '00' : rawHour.padStart(2, '0');
    const minute = getPart('minute').padStart(2, '0');
    if (year && month && day && SHORT_MONTH_NAMES[month - 1]) {
      return `${day} ${SHORT_MONTH_NAMES[month - 1]} ${year}, ${hour}:${minute} WIB`;
    }
  } catch {
    // Fallback to local calendar fields
  }
  const fallbackHour = String(targetDate.getHours()).padStart(2, '0');
  const fallbackMinute = String(targetDate.getMinutes()).padStart(2, '0');
  return `${targetDate.getDate()} ${SHORT_MONTH_NAMES[targetDate.getMonth()]} ${targetDate.getFullYear()}, ${fallbackHour}:${fallbackMinute}`;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onGoogleLogin,
  errorMessage,
  infoMessage,
}) => {
  const [loading, setLoading] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const lastUpdatedText = formatLastUpdatedIndonesian();

  const handleLogin = async () => {
    setLoading(true);
    try {
      await onGoogleLogin();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-12">
      {/* Sisi Kiri: Panel Identitas & Visual SI-NYIUR */}
      <aside className="relative flex flex-col justify-between gap-10 overflow-hidden bg-navy-950 bg-[linear-gradient(142deg,#071932_0%,#0E305A_38%,#155E8E_72%,#1C7D73_100%)] px-6 py-8 text-white sm:px-10 sm:py-10 lg:col-span-6 lg:px-12 lg:py-12">
        {/* Aksen gradasi khas logo SI-NYIUR: biru cerah, hijau daun, dan sentuhan kuning lembut */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 h-80 w-80 rounded-full bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.26)_0%,rgba(250,204,21,0.14)_48%,transparent_72%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-10 h-96 w-96 rounded-full bg-[radial-gradient(circle_at_center,rgba(74,222,128,0.24)_0%,rgba(250,204,21,0.14)_45%,transparent_72%)]"
        />

        {/* Sentuhan motif IT: grid digital & jalur sirkuit geometris halus */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 800"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
        >
          <defs>
            <pattern id="sinyiur-it-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path
                d="M 48 0 L 0 0 0 48"
                fill="none"
                stroke="rgba(186,230,253,0.45)"
                strokeWidth="0.75"
              />
              <circle cx="0" cy="0" r="1.4" fill="rgba(186,230,253,0.65)" />
            </pattern>
          </defs>
          <rect width="800" height="800" fill="url(#sinyiur-it-grid)" />
          {/* Jalur sirkuit / konektivitas digital halus */}
          <g fill="none" stroke="rgba(167,243,208,0.65)" strokeWidth="1.25">
            <path d="M520 96 H640 L676 132 H760" />
            <circle cx="520" cy="96" r="4" />
            <circle cx="760" cy="132" r="3.5" />
            <path d="M460 192 H568 L600 224 V312" />
            <circle cx="460" cy="192" r="3.5" />
            <circle cx="600" cy="312" r="4" />
            <path d="M40 624 H168 L208 664 H360" />
            <circle cx="40" cy="624" r="3.5" />
            <circle cx="360" cy="664" r="4" />
            <path d="M490 672 H612 L652 632 H768" />
            <circle cx="490" cy="672" r="4" />
            <circle cx="768" cy="632" r="3.5" />
          </g>
        </svg>

        {/* Pojok Atas: Logo Tut Wuri Handayani, Pemda, Logo Sekolah & Nama Sekolah dalam 1 kotak abu-abu samar */}
        <div className="relative z-10">
          <div
            aria-label="Logo Tut Wuri Handayani, Pemerintah Kabupaten Sambas, dan SD NEGERI 06 NYIUR MELAMBAI"
            className="inline-flex w-fit max-w-full flex-wrap items-center gap-2.5 rounded-2xl border border-white/20 bg-slate-300/20 px-3.5 py-2 shadow-xs backdrop-blur-sm sm:flex-nowrap sm:gap-3"
          >
            <div className="flex shrink-0 items-center gap-2">
              <img
                src={TUT_WURI_LOGO_URL}
                alt="Logo Tut Wuri Handayani"
                width={34}
                height={34}
                referrerPolicy="no-referrer"
                decoding="async"
                className="h-7 w-7 object-contain drop-shadow-xs sm:h-8 sm:w-8"
              />
              <img
                src={PEMDA_SAMBAS_LOGO_URL}
                alt="Logo Pemerintah Kabupaten Sambas"
                width={34}
                height={34}
                referrerPolicy="no-referrer"
                decoding="async"
                className="h-7 w-7 object-contain drop-shadow-xs sm:h-8 sm:w-8"
              />
              <img
                src={LOGIN_SCHOOL_LOGO_URL}
                alt="Logo SD NEGERI 06 NYIUR MELAMBAI"
                width={34}
                height={34}
                referrerPolicy="no-referrer"
                decoding="async"
                className="h-7 w-7 object-contain drop-shadow-xs sm:h-8 sm:w-8"
              />
            </div>

            <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-white/25 sm:inline-block" />

            <p className="font-display whitespace-nowrap text-xs font-bold tracking-tight text-white sm:text-sm xl:text-[15px]">
              SD NEGERI 06 NYIUR MELAMBAI
            </p>
          </div>
        </div>

        {/* Konten Utama Identitas, Visi & 4 Pilar Aplikasi */}
        <div className="relative z-10 my-auto max-w-2xl py-4">
          <div className="inline-block rounded-none border border-white/15 bg-white/[0.06] px-3.5 py-1.5 backdrop-blur-xs">
            <p className="text-sm font-semibold tracking-wide text-emerald-200 sm:text-base">
              Sistem Informasi &amp; Produktivitas Guru
            </p>
          </div>

          <h1 className="font-editorial mt-3.5 text-[1.45rem] font-bold leading-[1.22] tracking-tight text-white sm:text-[1.85rem] lg:text-[1.65rem] xl:text-[2rem] 2xl:text-[2.2rem]">
            <span className="block sm:whitespace-nowrap">
              Kelola Administrasi &amp; Pembelajaran
            </span>
            <span className="mt-1 block text-emerald-200">
              Lebih Cepat &amp; Terpadu
            </span>
          </h1>

          <p className="mt-4 max-w-xl text-xs leading-relaxed text-sky-100/90 sm:text-sm">
            <span className="block">Platform digital terintegrasi untuk mendukung kinerja</span>
            <span className="block">Kepala Sekolah, Guru dan Tenaga Administrasi</span>
            <span className="block">di era Kurikulum Merdeka</span>
          </p>

          {/* 4 Pilar Utama Aplikasi */}
          <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {APP_PILLARS.map(({ label, Icon }) => (
              <div
                key={label}
                className="flex flex-col items-start gap-2 rounded-xl border border-white/15 bg-white/[0.08] px-3 py-2.5 backdrop-blur-xs"
              >
                <Icon className="h-4 w-4 shrink-0 text-emerald-200" />
                <span className="text-xs font-semibold leading-snug text-white">{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Bagian Bawah: Informasi Versi, Inisiator & Update Terakhir */}
        <div className="relative z-10 flex flex-col gap-2.5 border-t border-white/15 pt-4">
          <div>
            <span className="block font-mono text-xs font-semibold tracking-wide tabular-nums text-amber-200/95 sm:text-sm">
              Versi {APP_VERSION}
            </span>
            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-sky-100/90 sm:text-sm">
              <span>Inisiator</span>
              <User className="h-3.5 w-3.5 shrink-0 text-emerald-200" aria-hidden="true" />
              <span className="font-semibold tracking-wide text-white">TRISWANTO, S.I.P.</span>
            </div>
          </div>

          <div className="self-end inline-flex flex-wrap items-center justify-end gap-x-1 gap-y-0.5 rounded-md border border-white/15 bg-white/[0.07] px-2 py-0.5 text-right text-[10px] leading-tight backdrop-blur-xs">
            <span className="text-sky-100/80">Update Terakhir:</span>
            <span className="font-semibold tabular-nums text-white">{lastUpdatedText}</span>
          </div>
        </div>
      </aside>

      {/* Sisi Kanan: Panel Login Terfokus dengan Sentuhan Warna Abu-abu & Nuansa IT */}
      <section className="relative flex flex-col justify-between overflow-hidden bg-slate-200/75 bg-[linear-gradient(160deg,#e2e8f0_0%,#f1f5f9_55%,#dfe6ef_100%)] px-5 py-6 sm:px-10 sm:py-8 lg:col-span-6 lg:px-12">
        {/* Latar belakang nuansa IT (grid halus, node konektivitas, dan jalur sirkuit ringan) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 800"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-90"
        >
          <defs>
            <pattern
              id="sinyiur-right-it-grid"
              width="44"
              height="44"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 44 0 L 0 0 0 44"
                fill="none"
                stroke="rgba(15,41,74,0.055)"
                strokeWidth="0.75"
              />
              <circle cx="0" cy="0" r="1.35" fill="rgba(14,116,144,0.14)" />
            </pattern>
          </defs>
          <rect width="800" height="800" fill="url(#sinyiur-right-it-grid)" />
          <g fill="none" stroke="rgba(15,41,74,0.095)" strokeWidth="1.25">
            <path d="M24 112 H152 L192 152 V240" />
            <circle cx="24" cy="112" r="3.5" fill="rgba(14,116,144,0.15)" />
            <circle cx="192" cy="240" r="3.5" />
            <path d="M72 590 H210 L256 544 H352" />
            <circle cx="72" cy="590" r="3.5" />
            <circle cx="352" cy="544" r="3.5" fill="rgba(16,185,129,0.22)" />
            <path d="M510 664 H648 L688 624 H780" />
            <circle cx="510" cy="664" r="3.5" />
            <circle cx="780" cy="624" r="3.5" fill="rgba(14,116,144,0.18)" />
            <path d="M620 430 H710 L746 394 V290" />
            <circle cx="620" cy="430" r="3" />
            <circle cx="746" cy="290" r="3.5" />
          </g>
        </svg>

        {/* Aksen bulat-bulat dekoratif di pojok kanan atas */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 h-72 w-72 overflow-hidden"
        >
          <div className="absolute -top-20 -right-20 h-60 w-60 rounded-full border border-navy-900/10 bg-navy-900/[0.045]" />
          <div className="absolute -top-8 -right-8 h-40 w-40 rounded-full border border-sky-600/15 bg-sky-400/10" />
          <div className="absolute top-6 right-24 h-12 w-12 rounded-full border border-emerald-600/20 bg-emerald-400/15" />
          <div className="absolute top-24 right-8 h-8 w-8 rounded-full border border-navy-800/15 bg-white/55" />
          <div className="absolute top-5 right-40 h-4 w-4 rounded-full bg-amber-400/35" />
          <div className="absolute top-16 right-40 h-2.5 w-2.5 rounded-full bg-navy-800/20" />
          <div className="absolute top-36 right-20 h-3.5 w-3.5 rounded-full bg-sky-500/25" />
          <div className="absolute top-36 right-5 h-5 w-5 rounded-full bg-emerald-500/20" />
        </div>

        {/* Top Utility Strip */}
        <header className="relative z-10 flex w-full flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setAboutModalOpen(true)}
            title="Sambutan & Biodata Inisiator"
            aria-label="Tampilkan Sambutan dan Biodata Inisiator"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-300/90 bg-white/90 text-xs font-extrabold leading-none text-navy-900 shadow-xs backdrop-blur-xs transition-colors hover:border-navy-900 hover:bg-navy-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-700"
          >
            !
          </button>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <LiveClock variant="header" />
            <OfflineIndicator />
          </div>
        </header>

        {/* Formulir / Tombol Masuk */}
        <main className="relative z-10 mx-auto my-8 w-full max-w-md">
          <div className="rounded-2xl border border-slate-300/80 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
                <img
                  src={APP_LOGO_URL}
                  alt="Logo Aplikasi SI-NYIUR"
                  width={72}
                  height={72}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>

              <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-navy-700">
                Portal Resmi Aplikasi Sekolah
              </p>
              <h2 className="mt-1 font-display text-xl font-bold tracking-tight text-navy-900 sm:text-2xl [text-wrap:balance]">
                Masuk ke Aplikasi SI-NYIUR
              </h2>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                Kepala Sekolah, Guru, Admin Sekolah dapat masuk otomatis menggunakan akun yang sudah
                terdaftar.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {errorMessage}
              </div>
            )}

            {!errorMessage && infoMessage && (
              <div
                role="status"
                className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800"
              >
                {infoMessage}
              </div>
            )}

            <div className="mt-6">
              <button
                type="button"
                onClick={handleLogin}
                disabled={loading}
                className="inline-flex h-12 w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-navy-900 px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-navy-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <LogIn className="h-4 w-4 shrink-0" />
                <span>{loading ? 'Menghubungkan ke Google...' : 'Masuk'}</span>
              </button>
              <p className="mt-2.5 text-center text-xs text-slate-500">
                Menggunakan akun Google atau belajar.id
              </p>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50 px-3.5 py-2 text-center text-xs font-medium text-slate-600">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>Data tersimpan aman di cloud</span>
              </div>
              <p className="mt-3 text-center text-[11px] font-medium tabular-nums tracking-wide text-slate-500">
                © 2026 SI-NYIUR
              </p>
            </div>
          </div>
        </main>

        {/* Footer Aplikasi Inisiator (Tengah Bawah Bilah Kanan dalam 1 Kotak Tanpa Sudut) */}
        <footer className="relative z-10 flex w-full justify-center text-xs text-slate-600">
          <div
            aria-label="Aplikasi Inisiator: SI-NYIUR, Didik.In, dan Kelas Saku"
            className="flex flex-col items-center gap-1.5"
          >
            <span className="text-[10px] font-semibold tracking-wide text-slate-600">
              Aplikasi Inisiator
            </span>
            <div className="inline-flex items-center justify-center gap-3.5 rounded-none border border-slate-300/80 bg-white/80 px-3.5 py-1.5 shadow-xs backdrop-blur-xs">
              <div className="flex flex-col items-center gap-0.5" title="SI-NYIUR">
                <div className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-none border border-slate-300/80 bg-white p-0.5 sm:h-7 sm:w-7">
                  <img
                    src={DEVELOPER_APP_SINYIUR_LOGO_URL}
                    alt="Logo Aplikasi SI-NYIUR"
                    width={28}
                    height={28}
                    decoding="async"
                    className="h-full w-full object-contain"
                  />
                </div>
                <span className="text-[9px] font-semibold tracking-tight text-slate-700">
                  SI-NYIUR
                </span>
              </div>

              <span aria-hidden="true" className="h-6 w-px bg-slate-300/75" />

              <div className="flex flex-col items-center gap-0.5" title="Didik.In">
                <div className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-none border border-slate-300/80 bg-white p-0.5 sm:h-7 sm:w-7">
                  <img
                    src={DEVELOPER_APP_DIDIKIN_LOGO_URL}
                    alt="Logo Aplikasi Didik.In"
                    width={28}
                    height={28}
                    decoding="async"
                    className="h-full w-full object-contain"
                  />
                </div>
                <span className="text-[9px] font-semibold tracking-tight text-slate-700">
                  Didik.In
                </span>
              </div>

              <span aria-hidden="true" className="h-6 w-px bg-slate-300/75" />

              <div className="flex flex-col items-center gap-0.5" title="CO-PILOT KELAS SAKU">
                <div className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-none border border-slate-300/80 bg-white p-0.5 sm:h-7 sm:w-7">
                  <img
                    src={DEVELOPER_APP_KELASSAKU_LOGO_URL}
                    alt="Logo Aplikasi CO-PILOT KELAS SAKU"
                    width={28}
                    height={28}
                    loading="eager"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="h-full w-full object-contain"
                  />
                </div>
                <span className="whitespace-nowrap text-[9px] font-semibold tracking-tight text-slate-700">
                  Kelas Saku
                </span>
              </div>
            </div>
          </div>
        </footer>
      </section>

      {aboutModalOpen && (
        <Suspense fallback={null}>
          <DeveloperAboutModal
            open={aboutModalOpen}
            onClose={() => setAboutModalOpen(false)}
            developerProfile={DEFAULT_DEVELOPER_PROFILE}
            isDeveloperAccount={false}
            onSaveDeveloperProfile={async () => {}}
          />
        </Suspense>
      )}
    </div>
  );
};
