import React, { useMemo, useState } from 'react';
import {
  Compass,
  GraduationCap,
  Mail,
  Megaphone,
  Target,
  Users,
  X,
} from 'lucide-react';
import {
  CLASS_LIST,
  getShortClassLabel,
  splitAppBrandName,
  type AnnouncementItem,
  type AppConfig,
  type ClassName,
  type DeveloperProfile,
  type HolidayItem,
  type Model8355Entry,
  type SchoolSettings,
  type Student,
} from '../types';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { DeveloperAboutModal } from './DeveloperAboutModal';
import { DeveloperBanner } from './DeveloperBanner';

interface HomeViewProps {
  settings: SchoolSettings;
  appConfig: AppConfig;
  developerProfile: DeveloperProfile;
  isDeveloperAccount: boolean;
  onSaveDeveloperProfile: (
    nextProfile: Omit<DeveloperProfile, 'schoolId' | 'updatedAtMs'>
  ) => Promise<void>;
  allStudents: Student[];
  availableClasses?: ClassName[];
  model8355ByStudent?: Record<string, Model8355Entry>;
  customHolidays: HolidayItem[];
  latestAnnouncement?: AnnouncementItem;
  onOpenAnnouncements?: () => void;
  welcomeUserName?: string;
  showWelcomeGreeting?: boolean;
  onDismissWelcomeGreeting?: () => void;
}

const MISI_SEKOLAH = [
  'Membiasakan peserta didik mengamalkan ajaran agama dan menunjukkan akhlak mulia dalam kehidupan sehari-hari.',
  'Menyelenggarakan pembelajaran yang menumbuhkan rasa ingin tahu, kemampuan bertanya, menganalisis informasi, memecahkan masalah, dan melakukan refleksi.',
  'Mengembangkan kreativitas peserta didik melalui kegiatan seni, literasi, sains, teknologi sederhana, permainan edukatif, proyek, dan karya nyata.',
  'Membudayakan perilaku hidup bersih dan sehat, aktivitas fisik, pola makan sehat, kesehatan diri, serta kepedulian terhadap lingkungan.',
  'Menciptakan lingkungan belajar yang aman, nyaman, inklusif, ramah anak, bebas dari kekerasan dan perundungan.',
  'Mengembangkan kolaborasi antara sekolah, orang tua, komite, dan masyarakat untuk mendukung perkembangan peserta didik.',
  'Meningkatkan kompetensi guru melalui refleksi, kolaborasi sejawat, KKG, pelatihan, dan praktik pembelajaran yang berkelanjutan.',
] as const;

const TUJUAN_SEKOLAH = [
  'Peserta didik memiliki keimanan, ketakwaan, dan akhlak mulia serta membiasakan perilaku baik.',
  'Peserta didik mampu membaca, memahami, mengomunikasikan, dan menggunakan informasi secara tepat sesuai tahap perkembangannya.',
  'Peserta didik mampu bernalar kritis melalui kegiatan mengamati, bertanya, mengumpulkan informasi, menganalisis, menyimpulkan, dan merefleksikan.',
  'Peserta didik mampu memecahkan masalah kehidupan sehari-hari dengan strategi yang logis dan bertanggung jawab.',
  'Peserta didik mampu menghasilkan gagasan, karya, atau solusi kreatif berdasarkan minat dan konteks lingkungan.',
  'Peserta didik menerapkan kebiasaan hidup bersih dan sehat, aktif bergerak, menjaga kesehatan diri, dan peduli lingkungan.',
  'Peserta didik mampu berkomunikasi dengan santun, bekerja sama, menghargai perbedaan, dan bertanggung jawab.',
] as const;

export const HomeView: React.FC<HomeViewProps> = ({
  settings,
  appConfig,
  developerProfile,
  isDeveloperAccount,
  onSaveDeveloperProfile,
  allStudents,
  availableClasses,
  model8355ByStudent = {},
  latestAnnouncement,
  onOpenAnnouncements,
  welcomeUserName,
  showWelcomeGreeting = false,
  onDismissWelcomeGreeting,
}) => {
  const [aboutModalOpen, setAboutModalOpen] = useState(false);

  const classList = useMemo(
    () => (availableClasses && availableClasses.length > 0 ? availableClasses : [...CLASS_LIST]),
    [availableClasses]
  );

  const rombelCounts = useMemo(() => {
    const counts: Record<ClassName, number> = {};
    classList.forEach((cls) => {
      counts[cls] = 0;
    });
    allStudents.forEach((student) => {
      counts[student.className] = (counts[student.className] || 0) + 1;
    });
    return counts;
  }, [allStudents, classList]);

  const genderCounts = useMemo(() => {
    let male = 0;
    let female = 0;
    let unspecified = 0;
    allStudents.forEach((student) => {
      const gender = model8355ByStudent[student.id]?.gender;
      if (gender === 'L') {
        male++;
      } else if (gender === 'P') {
        female++;
      } else {
        unspecified++;
      }
    });
    return { male, female, unspecified };
  }, [allStudents, model8355ByStudent]);

  return (
    <section className="space-y-5">
      {/* Ucapan Selamat Datang Kembali (Dapat Ditutup) */}
      {showWelcomeGreeting && (
        <div
          role="status"
          className="no-print relative overflow-hidden rounded-2xl border border-emerald-200/90 bg-[linear-gradient(125deg,#ECFDF5_0%,#F0F9FF_56%,#EFF6FF_100%)] px-4 py-3.5 shadow-xs sm:px-5"
        >
          <div className="flex items-start justify-between gap-3 sm:items-center">
            <div className="flex min-w-0 items-start gap-3 sm:items-center">
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#F59E0B_0%,#EA580C_100%)] text-white shadow-[0_0_16px_rgba(245,158,11,0.45)] ring-2 ring-amber-200/80">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  className="h-6 w-6"
                  aria-hidden="true"
                >
                  <path
                    d="M12 1.75V3.5M4.75 4.75L6 6M19.25 4.75L18 6M2.25 11.5H4M20 11.5H21.75"
                    stroke="#FEF08A"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                  <path
                    d="M8.5 14.5C7.4 13.55 6.75 12.15 6.75 10.6C6.75 7.7 9.1 5.35 12 5.35C14.9 5.35 17.25 7.7 17.25 10.6C17.25 12.15 16.6 13.55 15.5 14.5C14.85 15.08 14.5 15.82 14.5 16.65V17.25H9.5V16.65C9.5 15.82 9.15 15.08 8.5 14.5Z"
                    fill="#FEF9C3"
                    stroke="#FFFFFF"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M10.4 10.8L11.4 12.2L12.6 10.4L13.6 12.2"
                    stroke="#D97706"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M9.75 19.25H14.25M10.5 21.25H13.5"
                    stroke="#FFFFFF"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium leading-snug text-slate-800 sm:text-[15px]">
                  Selamat datang kembali,{' '}
                  <span className="font-extrabold text-navy-900">
                    {welcomeUserName?.trim() || 'Bapak/Ibu Guru'}
                  </span>
                  ! Mari menginspirasi hari ini.
                </p>
              </div>
            </div>
            {onDismissWelcomeGreeting && (
              <button
                type="button"
                onClick={onDismissWelcomeGreeting}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200/80 bg-white/85 text-slate-500 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-navy-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
                aria-label="Tutup ucapan selamat datang"
                title="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* School Welcome Header Card (Modern Institutional Hero) */}
      <div className="relative overflow-hidden rounded-2xl border border-navy-800/30 bg-[linear-gradient(132deg,#091A31_0%,#0F294A_40%,#155E8E_78%,#1B7A72_100%)] p-5 text-white shadow-sm sm:p-6">
        {/* Ambient radial accents */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.24)_0%,rgba(250,204,21,0.12)_48%,transparent_72%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-[radial-gradient(circle_at_center,rgba(52,211,153,0.2)_0%,transparent_70%)]"
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 800 260"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.09]"
        >
          <defs>
            <pattern id="home-hero-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="rgba(224,242,254,0.55)"
                strokeWidth="0.75"
              />
              <circle cx="0" cy="0" r="1.2" fill="rgba(167,243,208,0.8)" />
            </pattern>
          </defs>
          <rect width="800" height="260" fill="url(#home-hero-grid)" />
        </svg>

        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/95 p-1.5 shadow-sm">
              <img
                src={getSchoolLogoSrc(settings)}
                alt="Logo Resmi Sekolah"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              {(() => {
                const brand = splitAppBrandName(appConfig.appName);
                return (
                  <>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-200">
                      Selamat Datang di Portal
                    </p>
                    <p className="mt-0.5 font-display text-sm font-extrabold leading-tight tracking-wide text-white sm:text-base">
                      {brand.title}
                    </p>
                    {brand.subtitle && (
                      <p className="text-[11px] font-medium leading-snug text-sky-100/90">
                        {brand.subtitle}
                      </p>
                    )}
                  </>
                );
              })()}
              <h2 className="mt-1 text-lg font-bold text-amber-100 sm:text-xl [text-wrap:balance]">
                {settings.schoolName}
              </h2>
              <p className="mt-0.5 text-xs text-sky-100/85">
                {settings.schoolAddress} · Tahun Ajaran {settings.academicYear} · Semester{' '}
                {settings.semester}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAboutModalOpen(true)}
            className="no-print group inline-flex min-h-10 shrink-0 items-center gap-2 self-start rounded-xl border border-white/25 bg-white/12 px-3 py-2 text-left text-white backdrop-blur-xs transition-colors hover:bg-white/22 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            title="Lihat Sambutan & Biodata Inisiator Aplikasi SI-NYIUR"
            aria-label="Tentang Aplikasi"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-200/60 bg-emerald-300/20 text-xs font-extrabold leading-none text-emerald-100 transition-transform group-hover:scale-105 group-hover:bg-white group-hover:text-navy-900">
              !
            </span>
            <span className="whitespace-nowrap text-xs font-semibold leading-tight text-white">
              Tentang Aplikasi
            </span>
          </button>
        </div>
      </div>

      {/* Pengumuman Real-Time dari Admin */}
      {(latestAnnouncement || appConfig.announcementText.trim()) && (
        <div className="rounded-xl border border-sky-200/90 bg-[linear-gradient(135deg,#F0F9FF_0%,#ECFEFF_55%,#F0FDF9_100%)] p-4 sm:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[linear-gradient(135deg,#0284C7_0%,#0F766E_100%)] text-white shadow-xs">
                <Megaphone className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wide text-sky-900">
                  {latestAnnouncement ? `Pengumuman: ${latestAnnouncement.title}` : 'Pengumuman Sekolah'}
                </p>
                <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-slate-800">
                  {latestAnnouncement ? latestAnnouncement.content : appConfig.announcementText}
                </p>
              </div>
            </div>
            {onOpenAnnouncements && (
              <button
                type="button"
                onClick={onOpenAnnouncements}
                className="inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-lg border border-sky-300 bg-white px-3.5 text-xs font-semibold text-sky-900 transition-colors hover:bg-sky-50"
              >
                Buka Menu Pengumuman
              </button>
            )}
          </div>
        </div>
      )}

      {/* Sambutan Inisiator Aplikasi (Hanya di Tampilan Awal - Versi Ringkas) */}
      {appConfig.showDeveloperBanner && (
        <DeveloperBanner compact developerProfile={developerProfile} />
      )}

      {/* Ringkasan Singkat Sekolah */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-sky-200/80 bg-[linear-gradient(180deg,#F3F8FF_0%,#FFFFFF_55%)] p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-sky-900/80">Rombongan Belajar</p>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-100 text-sky-800">
              <GraduationCap className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-navy-900">
            {classList.length}
          </p>
          <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
            {classList.map((cls) => (
              <div
                key={cls}
                className="flex items-center justify-between gap-1 rounded-lg border border-sky-200/70 bg-sky-50/70 px-2.5 py-1.5 text-[11px] transition-colors hover:bg-sky-100/75"
                title={cls}
              >
                <span className="truncate font-medium text-slate-700">{getShortClassLabel(cls)}:</span>
                <span className="font-mono font-bold tabular-nums text-sky-900">
                  {rombelCounts[cls] || 0}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-teal-200/80 bg-[linear-gradient(180deg,#F2FBF8_0%,#FFFFFF_55%)] p-4">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-teal-900/80">Jumlah Siswa Terdaftar</p>
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-100 text-teal-800">
                <Users className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-navy-900">
              {allStudents.length}
            </p>
          </div>

          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center justify-between rounded-lg border border-sky-200/80 bg-sky-50/80 px-3 py-1.5 text-xs">
                <span className="font-semibold text-sky-900/80">Laki-laki (L) :</span>
                <span className="font-mono text-sm font-bold tabular-nums text-sky-900">
                  {genderCounts.male}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-rose-200/80 bg-rose-50/75 px-3 py-1.5 text-xs">
                <span className="font-semibold text-rose-900/80">Perempuan (P) :</span>
                <span className="font-mono text-sm font-bold tabular-nums text-rose-900">
                  {genderCounts.female}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              {genderCounts.unspecified > 0
                ? `Tersinkronisasi di cloud · ${genderCounts.unspecified} siswa belum dilengkapi data L/P di Model 8355`
                : 'Tersinkronisasi di cloud'}
            </p>
          </div>
        </div>
      </div>

      {/* Visi, Misi dan Tujuan Sekolah (SD Negeri 06 Nyiur Melambai) */}
      {appConfig.showVisiMisi && (
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white">
        {/* Section Header */}
        <div className="border-b border-navy-800/20 bg-[linear-gradient(128deg,#091A31_0%,#0F294A_48%,#155E8E_85%,#1B7A72_100%)] px-5 py-4 text-white sm:px-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-200">
              SD Negeri 06 Nyiur Melambai · Kec. Jawai Selatan
            </p>
            <h3 className="mt-0.5 text-base font-bold tracking-tight sm:text-lg [text-wrap:balance]">
              Visi, Misi dan Tujuan Sekolah
            </h3>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {/* Visi Sekolah Highlight */}
          <div className="mb-6 rounded-xl border border-sky-200/90 bg-[linear-gradient(135deg,#EFF6FF_0%,#ECFEFF_52%,#ECFDF5_100%)] p-5 text-center">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-900">
              <Compass className="h-4 w-4 text-teal-700" />
              <span>Visi Sekolah</span>
            </div>
            <p className="mt-2 text-base font-bold uppercase tracking-wide text-navy-900 sm:text-lg [text-wrap:balance]">
              &ldquo;Terwujudnya Peserta Didik yang Beriman, Bernalar Kritis, Kreatif, dan Sehat&rdquo;
            </p>
          </div>

          {/* Misi & Tujuan Sekolah (2 Columns) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-indigo-200/75 bg-[linear-gradient(180deg,#F6F8FF_0%,#FFFFFF_55%)] p-5">
              <div className="mb-3 flex items-center gap-2 border-b border-indigo-100 pb-2.5">
                <Target className="h-4 w-4 text-navy-800" />
                <h4 className="text-sm font-bold uppercase tracking-wide text-navy-900">
                  Misi Sekolah
                </h4>
              </div>
              <ol className="space-y-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {MISI_SEKOLAH.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[linear-gradient(135deg,#1E3A8A_0%,#0F294A_100%)] font-mono text-[11px] font-bold tabular-nums text-white">
                      {idx + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-xl border border-teal-200/75 bg-[linear-gradient(180deg,#F2FBF9_0%,#FFFFFF_55%)] p-5">
              <div className="mb-3 flex items-center gap-2 border-b border-teal-100 pb-2.5">
                <GraduationCap className="h-4 w-4 text-teal-700" />
                <h4 className="text-sm font-bold uppercase tracking-wide text-navy-900">
                  Tujuan Sekolah
                </h4>
              </div>
              <ol className="space-y-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {TUJUAN_SEKOLAH.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[linear-gradient(135deg,#0F766E_0%,#0369A1_100%)] font-mono text-[11px] font-bold tabular-nums text-white">
                      {idx + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* Motto & Contact Strip */}
          <div className="mt-5 flex flex-col gap-2 rounded-xl border border-sky-200/80 bg-[linear-gradient(90deg,#EFF6FF_0%,#F0FDFA_100%)] px-4 py-3 text-xs text-slate-700 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-semibold italic text-navy-900">
              &ldquo;Mari bersama-sama mewujudkan visi dan misi sekolah kita demi masa depan yang lebih cemerlang&rdquo;
            </p>
            <div className="flex flex-wrap items-center gap-3 font-medium text-slate-600">
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5 text-teal-700" />
                sdnnyiurmelambai@gmail.com
              </span>
              <span aria-hidden="true">·</span>
              <span>SDN 06 Nyiur Melambai</span>
            </div>
          </div>
        </div>
      </div>
      )}

      <DeveloperAboutModal
        open={aboutModalOpen}
        onClose={() => setAboutModalOpen(false)}
        developerProfile={developerProfile}
        isDeveloperAccount={isDeveloperAccount}
        onSaveDeveloperProfile={onSaveDeveloperProfile}
      />
    </section>
  );
};
