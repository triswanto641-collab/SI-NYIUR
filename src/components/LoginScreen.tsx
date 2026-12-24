import React, { Suspense, lazy, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  BookOpenCheck,
  Building2,
  Database,
  Layers,
  Loader2,
  LogIn,
  ShieldCheck,
  User,
} from 'lucide-react';
import { db } from '../firebase';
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
  type DeveloperProfile,
} from '../types';
import {
  loadCachedDeveloperProfile,
  normalizeDeveloperProfile,
  saveCachedDeveloperProfile,
} from '../utils/developerProfile';
import { OfflineIndicator } from './OfflineIndicator';

const DeveloperAboutModal = lazy(() =>
  import('./DeveloperAboutModal').then((m) => ({ default: m.DeveloperAboutModal }))
);

interface LoginScreenProps {
  onGoogleLogin: () => Promise<void>;
  developerProfile?: DeveloperProfile;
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

const INITIATOR_APPS: ReadonlyArray<{
  name: string;
  title: string;
  logoUrl: string;
  alt: string;
}> = [
  {
    name: 'SI-NYIUR',
    title: 'SI-NYIUR',
    logoUrl: DEVELOPER_APP_SINYIUR_LOGO_URL,
    alt: 'Logo Aplikasi SI-NYIUR',
  },
  {
    name: 'Didik.In',
    title: 'Didik.In',
    logoUrl: DEVELOPER_APP_DIDIKIN_LOGO_URL,
    alt: 'Logo Aplikasi Didik.In',
  },
  {
    name: 'Kelas Saku',
    title: 'CO-PILOT KELAS SAKU',
    logoUrl: DEVELOPER_APP_KELASSAKU_LOGO_URL,
    alt: 'Logo Aplikasi CO-PILOT KELAS SAKU',
  },
];

const MERDEKA_LOGOS: ReadonlyArray<{
  src: string;
  alt: string;
  title: string;
  width: number;
  height: number;
}> = [
  {
    src: '/assets/aistudio/Logo_Merdeka_Belajar_merah_solid-07_27985e76.png',
    alt: 'Logo Merdeka Belajar',
    title: 'Merdeka Belajar',
    width: 167,
    height: 96,
  },
  {
    src: '/assets/aistudio/Kurikulum_Merdeka_f9641a8c.png',
    alt: 'Logo Kurikulum Merdeka',
    title: 'Kurikulum Merdeka',
    width: 258,
    height: 96,
  },
  {
    src: '/assets/aistudio/merdeka-mengajar_89b39028.webp',
    alt: 'Logo Merdeka Mengajar',
    title: 'Merdeka Mengajar',
    width: 247,
    height: 96,
  },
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
  developerProfile,
  errorMessage,
  infoMessage,
}) => {
  const [loading, setLoading] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [liveProfile, setLiveProfile] = useState<DeveloperProfile>(
    () => developerProfile ?? loadCachedDeveloperProfile() ?? DEFAULT_DEVELOPER_PROFILE
  );
  const lastUpdatedText = formatLastUpdatedIndonesian();

  useEffect(() => {
    if (developerProfile) {
      setLiveProfile(developerProfile);
    }
  }, [developerProfile]);

  useEffect(() => {
    if (!aboutModalOpen) return;
    let cancelled = false;
    const fetchPublicDeveloperProfile = async () => {
      try {
        const snap = await getDoc(doc(db, 'developer_profile', 'main'));
        if (cancelled || !snap.exists()) return;
        const normalized = normalizeDeveloperProfile(snap.data());
        setLiveProfile(normalized);
        saveCachedDeveloperProfile(normalized);
      } catch {
        // Offline or network error: keep prop/cached profile visible
      }
    };
    void fetchPublicDeveloperProfile();
    return () => {
      cancelled = true;
    };
  }, [aboutModalOpen]);

  const handleLogin = async () => {
    setLoading(true);
    try {
      await onGoogleLogin();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 font-sans lg:grid-cols-[3fr_2fr]">
      {/* Sisi Kiri (60% Desktop): Branding & Informasi */}
      <aside className="relative order-2 flex flex-col justify-between gap-10 overflow-hidden bg-[#061830] bg-[linear-gradient(142deg,#041124_0%,#0A2547_38%,#0D4B6A_72%,#0D736B_100%)] px-6 py-9 text-white sm:px-10 sm:py-11 lg:order-1 lg:min-h-screen lg:px-14 lg:py-12">
        {/* Ambient lighting orbs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-24 h-96 w-96 rounded-full bg-[radial-gradient(circle_at_center,rgba(45,212,191,0.22)_0%,rgba(56,189,248,0.08)_46%,transparent_72%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-20 h-[28rem] w-[28rem] rounded-full bg-[radial-gradient(circle_at_center,rgba(14,165,233,0.16)_0%,rgba(16,185,129,0.12)_48%,transparent_74%)]"
        />

        {/* Minimalist circuit lines & smooth abstract waves */}
        <svg
          aria-hidden="true"
          viewBox="0 0 900 900"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.13]"
        >
          <defs>
            <pattern id="sinyiur-login-dots" width="42" height="42" patternUnits="userSpaceOnUse">
              <circle cx="1.5" cy="1.5" r="1" fill="rgba(186,230,253,0.65)" />
            </pattern>
          </defs>
          <rect width="900" height="900" fill="url(#sinyiur-login-dots)" />
          <g fill="none" stroke="rgba(153,246,228,0.7)" strokeWidth="1.25">
            <path d="M580 112 H712 L748 148 H856" />
            <circle cx="580" cy="112" r="3.5" />
            <circle cx="856" cy="148" r="3" />
            <path d="M520 220 H636 L668 252 V348" />
            <circle cx="520" cy="220" r="3" />
            <circle cx="668" cy="348" r="3.5" />
            <path d="M36 690 H164 L204 730 H348" />
            <circle cx="36" cy="690" r="3" />
            <circle cx="348" cy="730" r="3.5" />
            <path d="M570 760 H696 L732 724 H864" />
            <circle cx="570" cy="760" r="3.5" />
            <circle cx="864" cy="724" r="3" />
          </g>
        </svg>

        <svg
          aria-hidden="true"
          viewBox="0 0 1200 320"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-48 w-full opacity-25 sm:h-64"
        >
          <path
            d="M0,192 C200,120 380,260 620,196 C840,136 1020,210 1200,148 L1200,320 L0,320 Z"
            fill="rgba(45,212,191,0.18)"
          />
          <path
            d="M0,236 C240,180 460,290 740,224 C950,174 1080,236 1200,204 L1200,320 L0,320 Z"
            fill="rgba(56,189,248,0.16)"
          />
          <path
            d="M0,272 C280,230 560,310 860,256 C1020,228 1120,260 1200,248 L1200,320 L0,320 Z"
            fill="rgba(255,255,255,0.06)"
          />
        </svg>

        {/* Header Kiri Atas: Glassmorphism Pill Badge Sekolah */}
        <header className="relative z-10">
          <div
            aria-label="Logo Tut Wuri Handayani, Pemerintah Kabupaten Sambas, dan SD NEGERI 06 NYIUR MELAMBAI"
            className="inline-flex w-fit max-w-full flex-wrap items-center gap-3 rounded-full border border-white/20 bg-white/10 px-4 py-2 shadow-[0_8px_32px_rgba(0,0,0,0.16)] backdrop-blur-md sm:flex-nowrap"
          >
            <div className="flex shrink-0 items-center gap-2">
              <img
                src={TUT_WURI_LOGO_URL}
                alt="Logo Tut Wuri Handayani"
                width={32}
                height={32}
                referrerPolicy="no-referrer"
                decoding="async"
                className="h-7 w-7 object-contain drop-shadow-xs sm:h-8 sm:w-8"
              />
              <img
                src={PEMDA_SAMBAS_LOGO_URL}
                alt="Logo Pemerintah Kabupaten Sambas"
                width={32}
                height={32}
                referrerPolicy="no-referrer"
                decoding="async"
                className="h-7 w-7 object-contain drop-shadow-xs sm:h-8 sm:w-8"
              />
              <img
                src={LOGIN_SCHOOL_LOGO_URL}
                alt="Logo SD NEGERI 06 NYIUR MELAMBAI"
                width={32}
                height={32}
                referrerPolicy="no-referrer"
                decoding="async"
                className="h-7 w-7 object-contain drop-shadow-xs sm:h-8 sm:w-8"
              />
            </div>

            <span aria-hidden="true" className="hidden h-5 w-px shrink-0 bg-white/25 sm:inline-block" />

            <p className="font-display whitespace-nowrap text-xs font-bold tracking-wide text-white sm:text-sm">
              SD NEGERI 06 NYIUR MELAMBAI
            </p>
          </div>
        </header>

        {/* Konten Utama (Tengah) */}
        <div className="relative z-10 my-auto max-w-2xl py-2 lg:py-6">
          <div className="inline-flex items-center rounded-full border border-teal-200/25 bg-white/10 px-4 py-1.5 backdrop-blur-sm">
            <span className="text-xs font-semibold tracking-wide text-teal-100 sm:text-sm">
              Sistem Informasi &amp; Produktivitas Guru
            </span>
          </div>

          <h1 className="font-display mt-5 text-[1.85rem] font-extrabold leading-[1.16] tracking-tight text-white [text-wrap:balance] sm:text-[2.45rem] lg:text-[2.25rem] xl:text-[2.85rem]">
            <span className="block">Kelola Administrasi &amp; Pembelajaran</span>
            <span className="mt-1.5 block text-teal-300">Lebih Cepat &amp; Terpadu</span>
          </h1>

          <p className="mt-5 max-w-xl text-sm leading-relaxed text-sky-100/85 sm:text-[15px]">
            Platform digital terintegrasi untuk mendukung kinerja Kepala Sekolah, Guru dan Tenaga
            Administrasi di era Kurikulum Merdeka.
          </p>

          {/* 4 Kartu Fitur (Glassmorphism) */}
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-3.5">
            {APP_PILLARS.map(({ label, Icon }) => (
              <div
                key={label}
                className="group flex flex-col items-start gap-3 rounded-2xl border border-white/15 bg-white/[0.08] p-4 backdrop-blur-md transition-all duration-200 hover:border-white/30 hover:bg-white/[0.13]"
              >
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-teal-200 transition-colors duration-200 group-hover:bg-teal-300/20 group-hover:text-teal-100">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <span className="text-xs font-semibold leading-snug text-white/95 sm:text-[13px]">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Footer Kiri Bawah */}
        <footer className="relative z-10 flex flex-col gap-3 border-t border-white/15 pt-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <p className="font-mono text-xs font-semibold tracking-wide tabular-nums text-teal-200 sm:text-[13px]">
              Versi {APP_VERSION}
            </p>
            <div className="flex items-center gap-1.5 text-xs text-sky-100/90 sm:text-sm">
              <User className="h-3.5 w-3.5 shrink-0 text-teal-300" aria-hidden="true" />
              <span className="text-sky-100/80">Inisiator:</span>
              <span className="font-semibold tracking-wide text-white">TRISWANTO, S.I.P.</span>
            </div>
          </div>

          <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 py-1.5 text-[11px] leading-tight backdrop-blur-sm">
            <span className="text-sky-100/80">Updated:</span>
            <span className="font-semibold tabular-nums text-white">{lastUpdatedText}</span>
          </div>
        </footer>
      </aside>

      {/* Sisi Kanan (40% Desktop): Portal Login */}
      <section className="relative order-1 flex flex-col justify-between overflow-hidden bg-[#F8FAFC] px-5 py-6 sm:px-8 sm:py-8 lg:order-2 lg:min-h-screen lg:px-10">
        {/* Subtle grid pattern background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(15,41,74,0.045)_1px,transparent_1px),linear-gradient(to_bottom,rgba(15,41,74,0.045)_1px,transparent_1px)] bg-[size:32px_32px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(255,255,255,0.25)_0%,rgba(248,250,252,0.88)_78%,#F8FAFC_100%)]"
        />

        {/* Pojok Atas: Info Inisiator + Logo Merdeka & Indikator Offline */}
        <header className="relative z-10 flex w-full flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setAboutModalOpen(true)}
            title="Sambutan & Biodata Inisiator"
            aria-label="Tampilkan Sambutan dan Biodata Inisiator"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-xs font-extrabold leading-none text-navy-900 shadow-[0_4px_14px_-4px_rgba(15,41,74,0.12)] transition-all duration-150 hover:border-navy-900 hover:bg-navy-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-700"
          >
            !
          </button>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <OfflineIndicator />
            <div
              aria-label="Merdeka Belajar, Kurikulum Merdeka, dan Merdeka Mengajar"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/90 px-2.5 py-1.5 shadow-[0_6px_18px_-8px_rgba(15,41,74,0.1)] backdrop-blur-sm sm:gap-2.5 sm:px-3"
            >
              {MERDEKA_LOGOS.map((logo, idx) => (
                <React.Fragment key={logo.title}>
                  {idx > 0 && (
                    <span aria-hidden="true" className="h-4 w-px shrink-0 bg-slate-200/90 sm:h-5" />
                  )}
                  <img
                    src={logo.src}
                    alt={logo.alt}
                    title={logo.title}
                    width={logo.width}
                    height={logo.height}
                    decoding="async"
                    className="h-5 w-auto shrink-0 object-contain sm:h-6"
                  />
                </React.Fragment>
              ))}
            </div>
          </div>
        </header>

        {/* Kartu Login Utama (Tengah) */}
        <main className="relative z-10 mx-auto my-8 w-full max-w-[432px] lg:my-6">
          <div className="rounded-3xl border border-slate-200/80 bg-white p-7 shadow-[0_24px_60px_-20px_rgba(15,41,74,0.14),0_6px_20px_-8px_rgba(15,41,74,0.06)] sm:p-9">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-slate-100 bg-white p-1.5 shadow-[0_10px_28px_-10px_rgba(15,41,74,0.18)]">
                <img
                  src={APP_LOGO_URL}
                  alt="Logo Aplikasi SI-NYIUR"
                  width={72}
                  height={72}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>

              <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.14em] text-navy-700/85">
                PORTAL RESMI APLIKASI SEKOLAH
              </p>
              <h2 className="mt-1.5 font-display text-[1.4rem] font-extrabold tracking-tight text-navy-950 [text-wrap:balance] sm:text-[1.6rem]">
                Masuk ke Aplikasi SI-NYIUR
              </h2>
              <p className="mt-2.5 max-w-[34ch] text-[13px] leading-relaxed text-slate-500">
                Kepala Sekolah, Guru, Admin Sekolah dapat masuk otomatis menggunakan akun yang sudah
                terdaftar.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-rose-200 border-l-4 border-l-rose-500 bg-rose-50/90 px-4 py-3 text-left text-xs font-medium leading-relaxed text-rose-800"
              >
                {errorMessage}
              </div>
            )}

            {!errorMessage && infoMessage && (
              <div
                role="status"
                className="mt-5 rounded-xl border border-amber-200/80 border-l-4 border-l-amber-400 bg-amber-50/95 px-4 py-3 text-left text-xs font-medium leading-relaxed text-amber-900"
              >
                {infoMessage}
              </div>
            )}

            <div className="mt-6">
              <button
                type="button"
                onClick={handleLogin}
                disabled={loading}
                className="inline-flex h-12 w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-[linear-gradient(135deg,#0B2545_0%,#0F3560_52%,#0E5A78_100%)] px-6 text-sm font-semibold text-white shadow-[0_12px_26px_-10px_rgba(15,41,74,0.52)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_30px_-10px_rgba(15,41,74,0.58)] hover:brightness-110 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-65 disabled:hover:translate-y-0 sm:h-[52px]"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                ) : (
                  <span className="flex shrink-0 items-center gap-2" aria-hidden="true">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white p-0.5 shadow-2xs">
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                    </span>
                    <LogIn className="h-4 w-4 shrink-0" />
                  </span>
                )}
                <span>{loading ? 'Menghubungkan ke Google...' : 'Masuk'}</span>
              </button>
              <p className="mt-3 text-center text-xs text-slate-500">
                Menggunakan akun Google atau belajar.id
              </p>
            </div>

            <div className="mt-6 flex flex-col items-center border-t border-slate-100 pt-5">
              <div className="inline-flex items-center justify-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50/80 px-4 py-1.5 text-xs font-medium text-emerald-800">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>Data tersimpan aman di cloud</span>
              </div>
              <p className="mt-3.5 text-center text-[11px] font-medium tracking-wide tabular-nums text-slate-400">
                © 2026 SI-NYIUR
              </p>
            </div>
          </div>
        </main>

        {/* Bagian Bawah Kartu Login: Aplikasi Inisiator */}
        <footer className="relative z-10 flex w-full flex-col items-center gap-2 text-center">
          <span className="text-[11px] font-semibold tracking-wide text-slate-500">
            Aplikasi Inisiator
          </span>
          <div
            aria-label="Aplikasi Inisiator: SI-NYIUR, Didik.In, dan Kelas Saku"
            className="inline-flex items-center justify-center gap-3 rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-2 shadow-[0_6px_20px_-8px_rgba(15,41,74,0.08)] backdrop-blur-sm sm:gap-4"
          >
            {INITIATOR_APPS.map((app, index) => (
              <React.Fragment key={app.name}>
                {index > 0 && <span aria-hidden="true" className="h-7 w-px bg-slate-200" />}
                <div
                  className="flex flex-col items-center gap-1"
                  title={app.title}
                >
                  <div className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-lg border border-slate-200/70 bg-white p-0.5 shadow-2xs sm:h-8 sm:w-8">
                    <img
                      src={app.logoUrl}
                      alt={app.alt}
                      width={30}
                      height={30}
                      loading={app.name === 'Kelas Saku' ? 'eager' : undefined}
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <span className="whitespace-nowrap text-[10px] font-semibold tracking-tight text-slate-600">
                    {app.name}
                  </span>
                </div>
              </React.Fragment>
            ))}
          </div>
        </footer>
      </section>

      {aboutModalOpen && (
        <Suspense fallback={null}>
          <DeveloperAboutModal
            open={aboutModalOpen}
            onClose={() => setAboutModalOpen(false)}
            developerProfile={liveProfile}
            isDeveloperAccount={false}
            onSaveDeveloperProfile={async () => {}}
          />
        </Suspense>
      )}
    </div>
  );
};
