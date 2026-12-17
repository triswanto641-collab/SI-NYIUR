import React, { Suspense, lazy, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Boxes,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Compass,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FileSpreadsheet,
  FolderArchive,
  GraduationCap,
  Library,
  Mail,
  Megaphone,
  NotebookPen,
  Pencil,
  Plus,
  Settings,
  Target,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  CLASS_LIST,
  getShortClassLabel,
  HOME_SHORTCUT_ICONS,
  HOME_SHORTCUT_TARGET_OPTIONS,
  HOME_SHORTCUT_THEMES,
  splitAppBrandName,
  type AnnouncementItem,
  type AppConfig,
  type AppTab,
  type ClassName,
  type DeveloperProfile,
  type HolidayItem,
  type HomeShortcutIconName,
  type HomeShortcutItem,
  type HomeShortcutTheme,
  type HomeShortcutType,
  type Model8355Entry,
  type SchoolSettings,
  type Student,
} from '../types';
import {
  createHomeShortcutInFirestore,
  deleteHomeShortcutInFirestore,
  updateHomeShortcutInFirestore,
} from '../services/firestoreService';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { DeveloperBanner } from './DeveloperBanner';
import { useToast } from './Toast';

const DeveloperAboutModal = lazy(() =>
  import('./DeveloperAboutModal').then((m) => ({ default: m.DeveloperAboutModal }))
);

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
  homeShortcuts?: HomeShortcutItem[];
  uid?: string;
  isAdmin?: boolean;
  canAccessCirculation?: boolean;
  canManageLibrary?: boolean;
  canAccessSupervision?: boolean;
  onNavigateTab?: (tab: AppTab) => void;
  welcomeUserName?: string;
  showWelcomeGreeting?: boolean;
  onDismissWelcomeGreeting?: () => void;
}

const SHORTCUT_ICON_MAP: Record<HomeShortcutIconName, React.FC<{ className?: string }>> = {
  ClipboardCheck,
  BarChart3,
  BookOpen,
  NotebookPen,
  GraduationCap,
  FileCheck2,
  ClipboardList,
  Award,
  CalendarDays,
  Boxes,
  Mail,
  FolderArchive,
  Library,
  Megaphone,
  FileSpreadsheet,
  Settings,
  Compass,
  ExternalLink,
};

const SHORTCUT_ICON_LABELS: Record<HomeShortcutIconName, string> = {
  ClipboardCheck: 'Absensi',
  BarChart3: 'Rekap / Grafik',
  BookOpen: 'Buku / Siswa',
  NotebookPen: 'Jurnal',
  GraduationCap: 'Modul / Akademik',
  FileCheck2: 'Soal / Evaluasi',
  ClipboardList: 'Daftar Nilai',
  Award: 'Rapor / Prestasi',
  CalendarDays: 'Jadwal',
  Boxes: 'Sarpras / Aset',
  Mail: 'Surat',
  FolderArchive: 'Dokumentasi',
  Library: 'Perpustakaan',
  Megaphone: 'Pengumuman',
  FileSpreadsheet: 'Model 8355',
  Settings: 'Pengaturan',
  Compass: 'Navigasi',
  ExternalLink: 'Tautan Luar',
};

const SHORTCUT_THEME_STYLES: Record<
  HomeShortcutTheme,
  {
    label: string;
    card: string;
    iconBox: string;
    dot: string;
  }
> = {
  navy: {
    label: 'Navy',
    card: 'border-slate-200/90 bg-slate-50/75 hover:border-navy-300 hover:bg-slate-100/80',
    iconBox: 'bg-navy-900 text-white',
    dot: 'bg-navy-900',
  },
  sky: {
    label: 'Biru Langit',
    card: 'border-sky-200/90 bg-sky-50/75 hover:border-sky-300 hover:bg-sky-100/75',
    iconBox: 'bg-sky-600 text-white',
    dot: 'bg-sky-600',
  },
  teal: {
    label: 'Teal',
    card: 'border-teal-200/90 bg-teal-50/75 hover:border-teal-300 hover:bg-teal-100/75',
    iconBox: 'bg-teal-600 text-white',
    dot: 'bg-teal-600',
  },
  emerald: {
    label: 'Hijau',
    card: 'border-emerald-200/90 bg-emerald-50/75 hover:border-emerald-300 hover:bg-emerald-100/75',
    iconBox: 'bg-emerald-600 text-white',
    dot: 'bg-emerald-600',
  },
  amber: {
    label: 'Amber',
    card: 'border-amber-200/90 bg-amber-50/75 hover:border-amber-300 hover:bg-amber-100/75',
    iconBox: 'bg-amber-600 text-white',
    dot: 'bg-amber-600',
  },
  indigo: {
    label: 'Indigo',
    card: 'border-indigo-200/90 bg-indigo-50/75 hover:border-indigo-300 hover:bg-indigo-100/75',
    iconBox: 'bg-indigo-600 text-white',
    dot: 'bg-indigo-600',
  },
  rose: {
    label: 'Merah Muda',
    card: 'border-rose-200/90 bg-rose-50/75 hover:border-rose-300 hover:bg-rose-100/75',
    iconBox: 'bg-rose-600 text-white',
    dot: 'bg-rose-600',
  },
};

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
  homeShortcuts = [],
  uid = '',
  isAdmin = false,
  canAccessCirculation = false,
  canManageLibrary = false,
  canAccessSupervision = false,
  onNavigateTab,
  welcomeUserName,
  showWelcomeGreeting = false,
  onDismissWelcomeGreeting,
}) => {
  const { showToast } = useToast();
  const [aboutModalOpen, setAboutModalOpen] = useState(false);

  // Menu Pintasan (Initiator-managed quick shortcuts)
  const [shortcutModalOpen, setShortcutModalOpen] = useState(false);
  const [editingShortcut, setEditingShortcut] = useState<HomeShortcutItem | null>(null);
  const [shortcutTitle, setShortcutTitle] = useState('');
  const [shortcutSubtitle, setShortcutSubtitle] = useState('');
  const [shortcutType, setShortcutType] = useState<HomeShortcutType>('tab');
  const [shortcutTargetTab, setShortcutTargetTab] = useState<string>('daily');
  const [shortcutUrl, setShortcutUrl] = useState('');
  const [shortcutIcon, setShortcutIcon] = useState<HomeShortcutIconName>('ClipboardCheck');
  const [shortcutTheme, setShortcutTheme] = useState<HomeShortcutTheme>('sky');
  const [shortcutOrder, setShortcutOrder] = useState<number>(1);
  const [shortcutVisible, setShortcutVisible] = useState<boolean>(true);
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  const [savingShortcut, setSavingShortcut] = useState(false);
  const [togglingShortcutId, setTogglingShortcutId] = useState<string | null>(null);
  const [confirmDeleteShortcut, setConfirmDeleteShortcut] = useState<HomeShortcutItem | null>(null);
  const [deletingShortcut, setDeletingShortcut] = useState(false);

  const isTargetTabAccessible = (tab: string): boolean => {
    const opt = HOME_SHORTCUT_TARGET_OPTIONS.find((item) => item.tab === tab);
    if (!opt) return false;
    if (opt.adminOnly && !isAdmin) return false;
    if (opt.requiresCirculation && !canAccessCirculation) return false;
    if (opt.requiresLibraryManage && !canManageLibrary) return false;
    if (opt.requiresSupervision && !canAccessSupervision) return false;
    return true;
  };

  const displayedShortcuts = useMemo(() => {
    const sorted = [...homeShortcuts].sort(
      (a, b) => a.orderIndex - b.orderIndex || a.title.localeCompare(b.title, 'id')
    );
    if (isDeveloperAccount) {
      return sorted;
    }
    return sorted.filter((item) => {
      if (!item.isVisible) return false;
      if (item.shortcutType === 'tab') {
        return isTargetTabAccessible(item.targetTab);
      }
      return Boolean(item.url && item.url.startsWith('https://'));
    });
  }, [homeShortcuts, isDeveloperAccount, isAdmin, canAccessCirculation, canManageLibrary, canAccessSupervision]);

  const openCreateShortcutModal = () => {
    const defaultOpt = HOME_SHORTCUT_TARGET_OPTIONS[0];
    setEditingShortcut(null);
    setShortcutTitle('');
    setShortcutSubtitle('');
    setShortcutType('tab');
    setShortcutTargetTab(defaultOpt.tab);
    setShortcutUrl('');
    setShortcutIcon(defaultOpt.defaultIcon);
    setShortcutTheme(defaultOpt.defaultTheme);
    setShortcutOrder(homeShortcuts.length + 1);
    setShortcutVisible(true);
    setShortcutError(null);
    setShortcutModalOpen(true);
  };

  const openEditShortcutModal = (item: HomeShortcutItem) => {
    setEditingShortcut(item);
    setShortcutTitle(item.title);
    setShortcutSubtitle(item.subtitle);
    setShortcutType(item.shortcutType);
    setShortcutTargetTab(item.targetTab || 'daily');
    setShortcutUrl(item.url || '');
    setShortcutIcon(item.iconName);
    setShortcutTheme(item.colorTheme);
    setShortcutOrder(item.orderIndex);
    setShortcutVisible(item.isVisible);
    setShortcutError(null);
    setShortcutModalOpen(true);
  };

  const handleSelectTargetTabChange = (nextTab: string) => {
    setShortcutTargetTab(nextTab);
    const opt = HOME_SHORTCUT_TARGET_OPTIONS.find((item) => item.tab === nextTab);
    if (opt && !editingShortcut) {
      setShortcutIcon(opt.defaultIcon);
      setShortcutTheme(opt.defaultTheme);
      if (!shortcutTitle.trim()) {
        setShortcutTitle(opt.label);
      }
    }
  };

  const handleSaveShortcut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDeveloperAccount || !uid) return;

    const cleanTitle = shortcutTitle.trim();
    if (!cleanTitle) {
      setShortcutError('Judul pintasan wajib diisi.');
      return;
    }

    if (shortcutType === 'link') {
      const cleanUrl = shortcutUrl.trim();
      if (!/^https:\/\/\S+$/i.test(cleanUrl)) {
        setShortcutError('Tautan eksternal harus diawali dengan https:// dan tanpa spasi.');
        return;
      }
    }

    setShortcutError(null);
    setSavingShortcut(true);
    try {
      if (editingShortcut) {
        await updateHomeShortcutInFirestore({
          shortcutId: editingShortcut.id,
          title: cleanTitle,
          subtitle: shortcutSubtitle.trim(),
          shortcutType,
          targetTab: shortcutType === 'tab' ? shortcutTargetTab : '',
          url: shortcutType === 'link' ? shortcutUrl.trim() : '',
          iconName: shortcutIcon,
          colorTheme: shortcutTheme,
          orderIndex: shortcutOrder,
          isVisible: shortcutVisible,
          uid,
        });
        showToast('Menu pintasan berhasil diperbarui.', 'success');
      } else {
        await createHomeShortcutInFirestore({
          title: cleanTitle,
          subtitle: shortcutSubtitle.trim(),
          shortcutType,
          targetTab: shortcutType === 'tab' ? shortcutTargetTab : '',
          url: shortcutType === 'link' ? shortcutUrl.trim() : '',
          iconName: shortcutIcon,
          colorTheme: shortcutTheme,
          orderIndex: shortcutOrder,
          isVisible: shortcutVisible,
          uid,
        });
        showToast('Menu pintasan baru berhasil ditambahkan.', 'success');
      }
      setShortcutModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan menu pintasan.';
      setShortcutError(msg);
    } finally {
      setSavingShortcut(false);
    }
  };

  const handleToggleShortcutVisibility = async (item: HomeShortcutItem) => {
    if (!isDeveloperAccount || !uid || togglingShortcutId) return;
    setTogglingShortcutId(item.id);
    try {
      await updateHomeShortcutInFirestore({
        shortcutId: item.id,
        title: item.title,
        subtitle: item.subtitle,
        shortcutType: item.shortcutType,
        targetTab: item.targetTab,
        url: item.url,
        iconName: item.iconName,
        colorTheme: item.colorTheme,
        orderIndex: item.orderIndex,
        isVisible: !item.isVisible,
        uid,
      });
      showToast(
        !item.isVisible
          ? `Pintasan "${item.title}" ditampilkan di beranda.`
          : `Pintasan "${item.title}" disembunyikan.`,
        'info'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mengubah status tampilan pintasan.',
        'error'
      );
    } finally {
      setTogglingShortcutId(null);
    }
  };

  const handleConfirmDeleteShortcut = async () => {
    if (!confirmDeleteShortcut || !isDeveloperAccount) return;
    setDeletingShortcut(true);
    try {
      await deleteHomeShortcutInFirestore(confirmDeleteShortcut.id);
      showToast(`Pintasan "${confirmDeleteShortcut.title}" dihapus.`, 'success');
      setConfirmDeleteShortcut(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menghapus menu pintasan.',
        'error'
      );
    } finally {
      setDeletingShortcut(false);
    }
  };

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

      {/* Menu Pintasan (Tepat di bawah Pengumuman, dikelola oleh Inisiator Aplikasi) */}
      {(isDeveloperAccount || displayedShortcuts.length > 0) && (
        <section
          aria-label="Menu Pintasan"
          className="no-print rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-white shadow-xs">
                <Zap className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold tracking-tight text-navy-900">
                  Menu Pintasan
                </h3>
                <p className="text-[11px] text-slate-500">
                  Akses cepat menu aplikasi dan tautan penting sekolah
                </p>
              </div>
            </div>

            {isDeveloperAccount && (
              <button
                type="button"
                onClick={openCreateShortcutModal}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-navy-900 px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-navy-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Pintasan</span>
              </button>
            )}
          </div>

          {displayedShortcuts.length === 0 ? (
            <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-4 text-center">
              <p className="text-xs font-medium text-slate-600">
                Belum ada menu pintasan di beranda.
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Klik tombol <span className="font-semibold text-navy-900">Tambah Pintasan</span> untuk menambahkan pintasan menu bagi seluruh pengguna.
              </p>
            </div>
          ) : (
            <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {displayedShortcuts.map((shortcut) => {
                const IconComponent = SHORTCUT_ICON_MAP[shortcut.iconName] || Compass;
                const theme = SHORTCUT_THEME_STYLES[shortcut.colorTheme] || SHORTCUT_THEME_STYLES.sky;
                const isHidden = !shortcut.isVisible;
                const isTabAllowed =
                  shortcut.shortcutType === 'link' || isTargetTabAccessible(shortcut.targetTab);

                const innerBody = (
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-xs ${theme.iconBox}`}
                    >
                      <IconComponent className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1 text-left">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-bold text-navy-900 sm:text-[13px]">
                          {shortcut.title}
                        </p>
                        {isHidden && isDeveloperAccount && (
                          <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            Tersembunyi
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-600">
                        {shortcut.subtitle ||
                          (shortcut.shortcutType === 'link'
                            ? 'Tautan eksternal'
                            : HOME_SHORTCUT_TARGET_OPTIONS.find(
                                (o) => o.tab === shortcut.targetTab
                              )?.label || 'Menu aplikasi')}
                      </p>
                    </div>
                    {shortcut.shortcutType === 'link' ? (
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-navy-700" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-navy-700" />
                    )}
                  </div>
                );

                return (
                  <div
                    key={shortcut.id}
                    className={`group flex flex-col justify-between rounded-xl border transition-colors ${theme.card} ${
                      isHidden ? 'opacity-65' : ''
                    }`}
                  >
                    {shortcut.shortcutType === 'link' ? (
                      <a
                        href={shortcut.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex w-full items-center p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-700"
                      >
                        {innerBody}
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={!isTabAllowed}
                        onClick={() => {
                          if (isTabAllowed && onNavigateTab) {
                            onNavigateTab(shortcut.targetTab as AppTab);
                          }
                        }}
                        className="flex w-full items-center p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {innerBody}
                      </button>
                    )}

                    {isDeveloperAccount && (
                      <div className="flex items-center justify-between border-t border-slate-200/70 bg-white/75 px-2.5 py-1.5 text-[11px] text-slate-600">
                        <span className="font-mono text-[10px] text-slate-400">
                          #{shortcut.orderIndex}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={togglingShortcutId === shortcut.id}
                            onClick={() => void handleToggleShortcutVisibility(shortcut)}
                            className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[10.5px] font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-navy-900 disabled:opacity-50"
                            title={shortcut.isVisible ? 'Sembunyikan pintasan' : 'Tampilkan pintasan'}
                          >
                            {shortcut.isVisible ? (
                              <Eye className="h-3 w-3" />
                            ) : (
                              <EyeOff className="h-3 w-3" />
                            )}
                            <span>{shortcut.isVisible ? 'Tampil' : 'Sembunyi'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditShortcutModal(shortcut)}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 transition-colors hover:bg-sky-100 hover:text-sky-800"
                            aria-label={`Ubah pintasan ${shortcut.title}`}
                            title="Ubah"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteShortcut(shortcut)}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 transition-colors hover:bg-rose-100 hover:text-rose-700"
                            aria-label={`Hapus pintasan ${shortcut.title}`}
                            title="Hapus"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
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

      {aboutModalOpen && (
        <Suspense fallback={null}>
          <DeveloperAboutModal
            open={aboutModalOpen}
            onClose={() => setAboutModalOpen(false)}
            developerProfile={developerProfile}
            isDeveloperAccount={isDeveloperAccount}
            onSaveDeveloperProfile={onSaveDeveloperProfile}
          />
        </Suspense>
      )}

      {/* Modal Tambah / Edit Menu Pintasan (Khusus Inisiator Aplikasi) */}
      {shortcutModalOpen && isDeveloperAccount && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcut-modal-title"
          onClick={() => {
            if (!savingShortcut) setShortcutModalOpen(false);
          }}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 id="shortcut-modal-title" className="text-base font-bold text-navy-900">
                  {editingShortcut ? 'Ubah Menu Pintasan' : 'Tambah Menu Pintasan'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Ditampilkan di bawah pengumuman pada Beranda Awal untuk seluruh pengguna.
                </p>
              </div>
              <button
                type="button"
                disabled={savingShortcut}
                onClick={() => setShortcutModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy-900"
                aria-label="Tutup modal pintasan"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveShortcut(e)} className="mt-4 space-y-4">
              {shortcutError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {shortcutError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Jenis Pintasan
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setShortcutType('tab')}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      shortcutType === 'tab'
                        ? 'border-navy-900 bg-navy-900 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Menu Aplikasi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShortcutType('link');
                      if (!editingShortcut) {
                        setShortcutIcon('ExternalLink');
                      }
                    }}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      shortcutType === 'link'
                        ? 'border-navy-900 bg-navy-900 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Tautan Eksternal (HTTPS)
                  </button>
                </div>
              </div>

              {shortcutType === 'tab' ? (
                <div>
                  <label
                    htmlFor="shortcut-target-tab"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Halaman Menu Tujuan
                  </label>
                  <select
                    id="shortcut-target-tab"
                    value={shortcutTargetTab}
                    onChange={(e) => handleSelectTargetTabChange(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/20"
                  >
                    {HOME_SHORTCUT_TARGET_OPTIONS.map((opt) => (
                      <option key={opt.tab} value={opt.tab}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="shortcut-url"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Alamat Tautan (HTTPS)
                  </label>
                  <input
                    id="shortcut-url"
                    type="url"
                    value={shortcutUrl}
                    onChange={(e) => setShortcutUrl(e.target.value)}
                    placeholder="https://contoh.kemdikbud.go.id"
                    maxLength={300}
                    required
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-800 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/20"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="shortcut-title"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Judul Pintasan <span className="text-rose-600">*</span>
                </label>
                <input
                  id="shortcut-title"
                  type="text"
                  value={shortcutTitle}
                  onChange={(e) => setShortcutTitle(e.target.value)}
                  placeholder="Contoh: Absensi Hari Ini"
                  maxLength={50}
                  required
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-800 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/20"
                />
              </div>

              <div>
                <label
                  htmlFor="shortcut-subtitle"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Keterangan Singkat (Opsional)
                </label>
                <input
                  id="shortcut-subtitle"
                  type="text"
                  value={shortcutSubtitle}
                  onChange={(e) => setShortcutSubtitle(e.target.value)}
                  placeholder="Contoh: Input kehadiran siswa harian"
                  maxLength={100}
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-800 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="shortcut-icon"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Ikon Pintasan
                  </label>
                  <select
                    id="shortcut-icon"
                    value={shortcutIcon}
                    onChange={(e) => setShortcutIcon(e.target.value as HomeShortcutIconName)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/20"
                  >
                    {HOME_SHORTCUT_ICONS.map((iconKey) => (
                      <option key={iconKey} value={iconKey}>
                        {SHORTCUT_ICON_LABELS[iconKey]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="shortcut-order"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Urutan Tampil
                  </label>
                  <input
                    id="shortcut-order"
                    type="number"
                    min={0}
                    max={1000}
                    value={shortcutOrder}
                    onChange={(e) => setShortcutOrder(Number(e.target.value) || 0)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-xs text-slate-800 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/20"
                  />
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tema Warna Kartu
                </span>
                <div className="flex flex-wrap gap-2">
                  {HOME_SHORTCUT_THEMES.map((themeKey) => {
                    const t = SHORTCUT_THEME_STYLES[themeKey];
                    const selected = shortcutTheme === themeKey;
                    return (
                      <button
                        key={themeKey}
                        type="button"
                        onClick={() => setShortcutTheme(themeKey)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                          selected
                            ? 'border-navy-900 bg-navy-50 text-navy-900 ring-1 ring-navy-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span className={`h-2.5 w-2.5 rounded-full ${t.dot}`} />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={shortcutVisible}
                  onChange={(e) => setShortcutVisible(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-navy-700"
                />
                <span>Tampilkan pintasan ini di Beranda Awal</span>
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={savingShortcut}
                  onClick={() => setShortcutModalOpen(false)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingShortcut}
                  className="h-9 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white shadow-xs hover:bg-navy-800 disabled:opacity-60"
                >
                  {savingShortcut
                    ? 'Menyimpan...'
                    : editingShortcut
                      ? 'Simpan Perubahan'
                      : 'Simpan Pintasan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Pintasan */}
      {confirmDeleteShortcut && isDeveloperAccount && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!deletingShortcut) setConfirmDeleteShortcut(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-navy-900">Hapus Menu Pintasan?</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Pintasan <span className="font-semibold text-slate-800">&ldquo;{confirmDeleteShortcut.title}&rdquo;</span> akan dihapus dari Beranda Awal untuk seluruh pengguna.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingShortcut}
                onClick={() => setConfirmDeleteShortcut(null)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingShortcut}
                onClick={() => void handleConfirmDeleteShortcut()}
                className="h-9 rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deletingShortcut ? 'Menghapus...' : 'Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
