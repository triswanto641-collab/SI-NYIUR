import React, { useState } from 'react';
import {
  BookOpenCheck,
  Building2,
  Database,
  Layers,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import {
  APP_LOGO_URL,
  APP_VERSION,
  LOGIN_SCHOOL_LOGO_URL,
  PEMDA_SAMBAS_LOGO_URL,
  TUT_WURI_LOGO_URL,
} from '../types';
import { LiveClock } from './LiveClock';
import { OfflineIndicator } from './OfflineIndicator';

interface LoginScreenProps {
  onGoogleLogin: () => Promise<void>;
  errorMessage?: string | null;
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

export const LoginScreen: React.FC<LoginScreenProps> = ({ onGoogleLogin, errorMessage }) => {
  const [loading, setLoading] = useState(false);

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
            aria-label="Logo Tut Wuri Handayani, Pemerintah Kabupaten Sambas, dan SD Negeri 06 Nyiur Melambai"
            className="inline-flex w-fit max-w-full flex-wrap items-center gap-3 rounded-2xl border border-white/20 bg-slate-300/20 px-4 py-2.5 shadow-xs backdrop-blur-sm sm:gap-3.5"
          >
            <div className="flex shrink-0 items-center gap-2">
              <img
                src={TUT_WURI_LOGO_URL}
                alt="Logo Tut Wuri Handayani"
                width={36}
                height={36}
                referrerPolicy="no-referrer"
                decoding="async"
                className="h-8 w-8 object-contain drop-shadow-xs sm:h-9 sm:w-9"
              />
              <img
                src={PEMDA_SAMBAS_LOGO_URL}
                alt="Logo Pemerintah Kabupaten Sambas"
                width={36}
                height={36}
                referrerPolicy="no-referrer"
                decoding="async"
                className="h-8 w-8 object-contain drop-shadow-xs sm:h-9 sm:w-9"
              />
              <img
                src={LOGIN_SCHOOL_LOGO_URL}
                alt="Logo SD Negeri 06 Nyiur Melambai"
                width={36}
                height={36}
                referrerPolicy="no-referrer"
                decoding="async"
                className="h-8 w-8 object-contain drop-shadow-xs sm:h-9 sm:w-9"
              />
            </div>

            <span aria-hidden="true" className="hidden h-6 w-px bg-white/25 sm:inline-block" />

            <p className="font-display text-sm font-bold tracking-tight text-white sm:text-base">
              SD Negeri 06 Nyiur Melambai
            </p>
          </div>
        </div>

        {/* Konten Utama Identitas, Visi & 4 Pilar Aplikasi */}
        <div className="relative z-10 my-auto max-w-2xl py-4">
          <p className="text-sm font-semibold tracking-wide text-emerald-200 sm:text-base">
            Sistem Informasi &amp; Produktivitas Guru
          </p>

          <h1 className="font-editorial mt-3 text-[1.45rem] font-bold leading-[1.22] tracking-tight text-white sm:text-[1.85rem] lg:text-[1.65rem] xl:text-[2rem] 2xl:text-[2.2rem]">
            <span className="block sm:whitespace-nowrap">
              Kelola Administrasi &amp; Pembelajaran
            </span>
            <span className="mt-1 block text-emerald-200">
              Lebih Cepat &amp; Terpadu
            </span>
          </h1>

          <p className="mt-4 max-w-lg text-sm leading-relaxed text-sky-100/90 sm:text-base">
            Platform digital terintegrasi untuk mendukung kinerja Kepala Sekolah, Guru dan Tenaga Administrasi.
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

        {/* Bagian Bawah: Informasi Versi */}
        <div className="relative z-10 border-t border-white/15 pt-4">
          <span className="font-mono text-xs font-semibold tracking-wide tabular-nums text-amber-200/95 sm:text-sm">
            Versi {APP_VERSION}
          </span>
        </div>
      </aside>

      {/* Sisi Kanan: Panel Login Terfokus dengan Sentuhan Warna Abu-abu */}
      <section className="flex flex-col justify-between bg-slate-200/75 bg-[linear-gradient(160deg,#e2e8f0_0%,#f1f5f9_55%,#dfe6ef_100%)] px-5 py-6 sm:px-10 sm:py-8 lg:col-span-6 lg:px-12">
        {/* Top Utility Strip */}
        <header className="mx-auto flex w-full max-w-md flex-wrap items-center justify-end gap-2 lg:max-w-lg">
          <LiveClock variant="header" />
          <OfflineIndicator />
        </header>

        {/* Formulir / Tombol Masuk */}
        <main className="mx-auto my-8 w-full max-w-md">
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
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                Kepala Sekolah, Guru, dan Admin Sekolah dapat masuk menggunakan akun Google atau
                akun <span className="font-mono font-medium text-slate-800">belajar.id</span>{' '}
                masing-masing untuk langsung mengakses Aplikasi SI-NYIUR secara otomatis.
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

            <div className="mt-6">
              <button
                type="button"
                onClick={handleLogin}
                disabled={loading}
                className="inline-flex h-12 w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-navy-900 px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-navy-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <LogIn className="h-4 w-4 shrink-0" />
                <span>
                  {loading ? 'Menghubungkan ke Google...' : 'Masuk dengan Akun Google / belajar.id'}
                </span>
              </button>
            </div>

            <div className="mt-5 flex items-center justify-center gap-1.5 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Data tersimpan aman di cloud &amp; tetap dapat diakses saat offline.</span>
            </div>
          </div>
        </main>

        {/* Footer Pengembang */}
        <footer className="mx-auto flex w-full max-w-md flex-wrap items-center justify-center gap-1.5 text-center text-xs text-slate-500">
          <span>
            Pengembang: <span className="font-semibold text-slate-700">Triswanto, S.I.P.</span>
          </span>
          <span className="inline-flex items-center gap-1" aria-label="Didukung oleh Google dan Gemini">
            <svg
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5 shrink-0"
              role="img"
              aria-label="Logo Google"
            >
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.1A12 12 0 0 0 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.1z"
              />
              <path
                fill="#EA4335"
                d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.1C6.23 6.87 8.88 4.76 12 4.76z"
              />
            </svg>
            <svg
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5 shrink-0"
              role="img"
              aria-label="Logo Gemini"
            >
              <defs>
                <linearGradient id="login-gemini-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#1A73E8" />
                  <stop offset="50%" stopColor="#8AB4F8" />
                  <stop offset="100%" stopColor="#D96570" />
                </linearGradient>
              </defs>
              <path
                fill="url(#login-gemini-grad)"
                d="M12 1.5c.46 4.74 5.76 10.04 10.5 10.5-4.74.46-10.04 5.76-10.5 10.5-.46-4.74-5.76-10.04-10.5-10.5C6.24 11.54 11.54 6.24 12 1.5z"
              />
            </svg>
          </span>
        </footer>
      </section>
    </div>
  );
};
