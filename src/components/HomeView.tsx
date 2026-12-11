import React, { useMemo, useState } from 'react';
import {
  Compass,
  GraduationCap,
  Mail,
  Maximize2,
  Megaphone,
  Target,
  Users,
  X,
} from 'lucide-react';
import {
  CLASS_LIST,
  getShortClassLabel,
  SCHOOL_VISION_IMAGE_URL,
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
}) => {
  const [posterZoomOpen, setPosterZoomOpen] = useState(false);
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
    <section className="space-y-6">
      {/* School Welcome Header Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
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
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-700">
                      Selamat Datang di Portal
                    </p>
                    <p className="mt-0.5 font-display text-sm font-extrabold leading-tight tracking-wide text-navy-900 sm:text-base">
                      {brand.title}
                    </p>
                    {brand.subtitle && (
                      <p className="text-[11px] font-medium leading-snug text-slate-600">
                        {brand.subtitle}
                      </p>
                    )}
                  </>
                );
              })()}
              <h2 className="mt-1 text-lg font-bold text-navy-900 sm:text-xl">
                {settings.schoolName}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {settings.schoolAddress} · Tahun Pelajaran {settings.academicYear} · Semester{' '}
                {settings.semester}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAboutModalOpen(true)}
            className="no-print group flex shrink-0 flex-col items-center gap-1 rounded-lg px-1.5 py-1 text-center transition-colors hover:bg-navy-50/70 focus:outline-none focus:ring-2 focus:ring-navy-700/30"
            title="Lihat Sambutan & Biodata Pengembang Aplikasi SI-NYIUR"
            aria-label="Tentang Aplikasi"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-navy-700 bg-navy-50 text-base font-extrabold leading-none text-navy-900 shadow-xs transition-transform group-hover:scale-105 group-hover:bg-navy-900 group-hover:text-white">
              !
            </span>
            <span className="whitespace-nowrap text-[10px] font-semibold leading-tight text-navy-800">
              Tentang Aplikasi
            </span>
          </button>
        </div>
      </div>

      {/* Pengumuman Real-Time dari Admin */}
      {(latestAnnouncement || appConfig.announcementText.trim()) && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-4 sm:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-700 text-white">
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
                className="inline-flex h-8 shrink-0 items-center rounded-lg border border-sky-300 bg-white px-3 text-xs font-semibold text-sky-900 hover:bg-sky-100"
              >
                Buka Menu Pengumuman
              </button>
            )}
          </div>
        </div>
      )}

      {/* Sambutan Pengembang Aplikasi (Hanya di Tampilan Awal - Versi Ringkas) */}
      {appConfig.showDeveloperBanner && (
        <DeveloperBanner compact developerProfile={developerProfile} />
      )}

      {/* Ringkasan Singkat Sekolah */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium text-slate-500">Rombongan Belajar</p>
            <GraduationCap className="h-3.5 w-3.5 text-navy-700" />
          </div>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-navy-900">
            {classList.length}
          </p>
          <div className="mt-2 grid grid-cols-4 gap-1 sm:grid-cols-6">
            {classList.map((cls) => (
              <div
                key={cls}
                className="flex items-center justify-between gap-1 rounded border border-slate-200 bg-slate-50/80 px-2 py-1 text-[11px]"
                title={cls}
              >
                <span className="truncate font-medium text-slate-600">{getShortClassLabel(cls)}:</span>
                <span className="font-mono font-bold tabular-nums text-navy-900">
                  {rombelCounts[cls] || 0}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-3">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-slate-500">Jumlah Siswa Terdaftar</p>
              <Users className="h-3.5 w-3.5 text-navy-700" />
            </div>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-navy-900">
              {allStudents.length}
            </p>
          </div>

          <div className="mt-2 space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <div className="flex items-center justify-between rounded border border-slate-200 bg-slate-50/80 px-2.5 py-1 text-[11px]">
                <span className="font-medium text-slate-600">L :</span>
                <span className="font-mono text-xs font-bold tabular-nums text-navy-900">
                  {genderCounts.male}
                </span>
              </div>
              <div className="flex items-center justify-between rounded border border-slate-200 bg-slate-50/80 px-2.5 py-1 text-[11px]">
                <span className="font-medium text-slate-600">P :</span>
                <span className="font-mono text-xs font-bold tabular-nums text-navy-900">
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
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {/* Banner Poster Header */}
        <div className="border-b border-slate-200 bg-navy-900 px-5 py-4 text-white sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-200">
                SD Negeri 06 Nyiur Melambai · Kec. Jawai Selatan
              </p>
              <h3 className="mt-0.5 text-base font-bold tracking-tight sm:text-lg">
                Visi, Misi dan Tujuan Sekolah
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setPosterZoomOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Lihat Poster Penuh</span>
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {/* Official Uploaded Poster Preview */}
          <div className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => setPosterZoomOpen(true)}
              className="group relative block w-full text-left focus:outline-none"
              title="Klik untuk memperbesar poster Visi, Misi dan Tujuan Sekolah"
            >
              <img
                src={SCHOOL_VISION_IMAGE_URL}
                alt="Poster Visi, Misi dan Tujuan Sekolah SD Negeri 06 Nyiur Melambai"
                className="mx-auto max-h-[520px] w-full object-contain"
              />
            </button>
          </div>

          {/* Visi Sekolah Highlight */}
          <div className="mb-6 rounded-xl border border-sky-200 bg-sky-50/70 p-5 text-center">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy-800">
              <Compass className="h-4 w-4 text-sky-700" />
              <span>Visi Sekolah</span>
            </div>
            <p className="mt-2 text-base font-bold uppercase tracking-wide text-navy-900 sm:text-lg">
              &ldquo;Terwujudnya Peserta Didik yang Beriman, Bernalar Kritis, Kreatif, dan Sehat&rdquo;
            </p>
          </div>

          {/* Misi & Tujuan Sekolah (2 Columns) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-5">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-200 pb-2.5">
                <Target className="h-4 w-4 text-navy-800" />
                <h4 className="text-sm font-bold uppercase tracking-wide text-navy-900">
                  Misi Sekolah
                </h4>
              </div>
              <ol className="space-y-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {MISI_SEKOLAH.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-navy-900 font-mono text-[11px] font-bold tabular-nums text-white">
                      {idx + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-5">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-200 pb-2.5">
                <GraduationCap className="h-4 w-4 text-sky-700" />
                <h4 className="text-sm font-bold uppercase tracking-wide text-navy-900">
                  Tujuan Sekolah
                </h4>
              </div>
              <ol className="space-y-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {TUJUAN_SEKOLAH.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-sky-700 font-mono text-[11px] font-bold tabular-nums text-white">
                      {idx + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* Motto & Contact Strip */}
          <div className="mt-5 flex flex-col gap-2 rounded-lg border border-slate-200 bg-navy-50/60 px-4 py-3 text-xs text-slate-700 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-semibold italic text-navy-900">
              &ldquo;Mari bersama-sama mewujudkan visi dan misi sekolah kita demi masa depan yang lebih cemerlang&rdquo;
            </p>
            <div className="flex flex-wrap items-center gap-3 font-medium text-slate-600">
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5 text-navy-700" />
                sdnnyiurmelambai@gmail.com
              </span>
              <span aria-hidden="true">·</span>
              <span>SDN 06 Nyiur Melambai</span>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Lightbox Modal for Full-Screen Poster View */}
      {posterZoomOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setPosterZoomOpen(false)}
        >
          <div
            className="relative max-h-[92vh] max-w-5xl overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPosterZoomOpen(false)}
              className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900/80 text-white hover:bg-slate-900"
              aria-label="Tutup pratinjau poster"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={SCHOOL_VISION_IMAGE_URL}
              alt="Poster Visi, Misi dan Tujuan Sekolah SD Negeri 06 Nyiur Melambai"
              className="max-h-[88vh] w-auto rounded-lg object-contain"
            />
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
