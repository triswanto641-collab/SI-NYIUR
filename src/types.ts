export const CLASS_LIST = [
  'Kelas 1 A',
  'Kelas 1 B',
  'Kelas 2 A',
  'Kelas 2 B',
  'Kelas 3 A',
  'Kelas 3 B',
  'Kelas 4 A',
  'Kelas 4 B',
  'Kelas 5',
  'Kelas 6 A',
  'Kelas 6 B',
] as const;

export type ClassName = string;

export const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export type AttendanceStatus = 'H' | 'S' | 'I' | 'A';

export const STATUS_META: Record<
  AttendanceStatus,
  { label: string; short: AttendanceStatus; activeClass: string }
> = {
  H: { label: 'Hadir', short: 'H', activeClass: 'bg-emerald-600 text-white border-emerald-600' },
  S: { label: 'Sakit', short: 'S', activeClass: 'bg-amber-500 text-white border-amber-500' },
  I: { label: 'Izin', short: 'I', activeClass: 'bg-sky-600 text-white border-sky-600' },
  A: { label: 'Alpa', short: 'A', activeClass: 'bg-rose-600 text-white border-rose-600' },
};

export const SCHOOL_ID = 'sd_utama';
export const ADMIN_EMAIL = 'triswanto641@admin.sd.belajar.id';
export const OFFICIAL_SCHOOL_ADMIN_EMAIL = 'sdnnyiurmelambai@gmail.com';
export const BOOTSTRAPPED_ADMIN_EMAILS = [
  ADMIN_EMAIL,
  OFFICIAL_SCHOOL_ADMIN_EMAIL,
] as const;

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return false;
  return (BOOTSTRAPPED_ADMIN_EMAILS as readonly string[]).includes(normalized);
}
export const SCHOOL_LOGO_URL = '/assets/aistudio/logo_baru_sd_2_e4a73bd9.png';
export const LOGIN_SCHOOL_LOGO_URL = '/assets/aistudio/LOGO_SEKOLAH_VERSI_3_730b6b19.png';
export const TUT_WURI_LOGO_URL = '/assets/aistudio/Logo-Tut-Wuri-Handayani-PNG-Warna_89d0e38f.png';
export const PEMDA_SAMBAS_LOGO_URL = '/assets/aistudio/LOGO-KABUPATEN-SAMBAS_c319ab6e.png';
export const APP_LOGO_URL = '/logo-sinyiur.png';
export const APP_VERSION = '5.2';
export const DEVELOPER_PHOTO_URL = '/assets/aistudio/11111111111111_2b5757cb.png';
export const DEVELOPER_APP_SINYIUR_LOGO_URL =
  '/assets/aistudio/Gemini_Generated_Image_1keufl1keufl1keu_19490dd8.jpeg';
export const DEVELOPER_APP_DIDIKIN_LOGO_URL =
  '/assets/aistudio/Didik.In_f5146a0c.png';
export const DEVELOPER_APP_KELASSAKU_LOGO_URL =
  '/assets/aistudio/Gemini_Generated_Image_iza477iza477iza4_cb376944.jpeg';
export const CLOUDFLARE_DASHBOARD_URL = 'https://dash.cloudflare.com/';
export const SI_NYIUR_WEB_URL = 'https://si-nyiur.triswanto641.workers.dev/';
export const NETLIFY_PROJECT_URL = CLOUDFLARE_DASHBOARD_URL;

export type AppTab = 'home' | 'announcements' | 'ptk' | 'master-students' | 'daily' | 'recap' | 'students' | 'settings' | 'homeroom' | 'cases' | 'jurnalku' | 'model8355' | 'kartu-nisn' | 'schedules' | 'sarpras' | 'supervision' | 'letters' | 'letter-generator' | 'meetings' | 'documentation' | 'library-circulation' | 'library-books' | 'library-assets' | 'modulku' | 'kisisoal' | 'nilaiku' | 'raporku' | 'custom';

export const DOCUMENTATION_CATEGORIES = ['Akademik', 'Kesiswaan', 'Humas', 'Rapat', 'Lainnya'] as const;
export type DocumentationCategory = (typeof DOCUMENTATION_CATEGORIES)[number];
export type DocumentationFileKind = 'image' | 'pdf';

export interface SchoolDocumentation {
  id: string;
  schoolId: string;
  title: string;
  activityDate: string;
  category: DocumentationCategory;
  description: string;
  coverThumbnailDataUrl: string;
  fileCount: number;
  photoCount: number;
  pdfCount: number;
  totalOriginalBytes: number;
  totalCompressedBytes: number;
  archivedByName: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface DocumentationFileItem {
  id: string;
  schoolId: string;
  documentationId: string;
  fileKind: DocumentationFileKind;
  fileName: string;
  fileMimeType: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  fileDataUrl: string;
  storageUrl: string;
  orderIndex: number;
  createdBy?: string;
  createdAtMs?: number;
}

export interface DocumentationDraftFile {
  localId: string;
  fileKind: DocumentationFileKind;
  fileName: string;
  fileMimeType: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  fileDataUrl: string;
  thumbnailDataUrl: string;
  storageUrl: string;
  wasCompressed: boolean;
}

export interface DocumentationFormState {
  title: string;
  activityDate: string;
  category: DocumentationCategory;
  description: string;
  files: DocumentationDraftFile[];
}

export const LETTER_TYPES = ['Surat Masuk', 'Surat Keluar', 'Surat Lainnya'] as const;
export type LetterType = (typeof LETTER_TYPES)[number];

export interface SchoolLetter {
  id: string;
  schoolId: string;
  letterType: LetterType;
  agendaNumber: string;
  letterNumber: string;
  letterDate: string;
  archiveDate: string;
  senderOrRecipient: string;
  subject: string;
  description: string;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
  fileDataUrl: string;
  fileChunkCount?: number;
  archivedByName: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export const SARPRAS_SPECIAL_ROOMS = ['Ruang Guru', 'Ruang Kepala Sekolah'] as const;
export const SARPRAS_ROOMS = [...CLASS_LIST, ...SARPRAS_SPECIAL_ROOMS] as const;

export type SarprasRoom = string;
export type SarprasCondition = 'Baik' | 'Rusak';

export interface SarprasAssetItem {
  id: string;
  schoolId: string;
  room: SarprasRoom;
  assetName: string;
  quantity: number;
  condition: SarprasCondition;
  notes: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export const SCHEDULE_DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'] as const;

export type ScheduleDay = (typeof SCHEDULE_DAYS)[number];

export interface LessonScheduleItem {
  id: string;
  schoolId: string;
  className: ClassName;
  day: ScheduleDay;
  semester?: 'Ganjil' | 'Genap';
  periodNumber: number;
  startTime: string;
  endTime: string;
  subject: string;
  teacherName: string;
  notes: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface AppConfig {
  schoolId: string;
  appName: string;
  homeLabel: string;
  settingsLabel: string;
  rombelLabel: string;
  dailyLabel: string;
  recapLabel: string;
  studentsLabel: string;
  showVisiMisi: boolean;
  showDeveloperBanner: boolean;
  showLiveClock: boolean;
  announcementText: string;
  configVersion: number;
  forceReloadToken: number;
  netlifyProjectUrl: string;
  siNyiurWebUrl: string;
  netlifyBuildHookUrl: string;
  autoSyncNetlify: boolean;
  lastNetlifySyncAt: string;
  lastNetlifySyncEvent: string;
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  schoolId: SCHOOL_ID,
  appName: 'SI-NYIUR (Sistem Informasi Nyiur Melambai)',
  homeLabel: 'Beranda Awal',
  settingsLabel: 'Pengaturan Sekolah',
  rombelLabel: 'Pilih Kelas',
  dailyLabel: 'Absensi Harian',
  recapLabel: 'Rekap Kehadiran',
  studentsLabel: 'Rekap Semester',
  showVisiMisi: true,
  showDeveloperBanner: false,
  showLiveClock: true,
  announcementText: '',
  configVersion: 1,
  forceReloadToken: 0,
  netlifyProjectUrl: CLOUDFLARE_DASHBOARD_URL,
  siNyiurWebUrl: SI_NYIUR_WEB_URL,
  netlifyBuildHookUrl: '',
  autoSyncNetlify: true,
  lastNetlifySyncAt: '',
  lastNetlifySyncEvent: '',
};

export function splitAppBrandName(appName: string): {
  title: string;
  subtitle: string;
} {
  const clean = String(appName || '').trim();
  const match = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(clean);
  if (match && match[1].trim() && match[2].trim()) {
    return {
      title: match[1].trim(),
      subtitle: match[2].trim(),
    };
  }
  return {
    title: clean || 'SI-NYIUR',
    subtitle: '',
  };
}

export interface CustomMenuItem {
  id: string;
  schoolId: string;
  title: string;
  menuType: 'page' | 'link';
  content: string;
  url: string;
  orderIndex: number;
  isVisible: boolean;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type HomeShortcutType = 'tab' | 'link';

export const HOME_SHORTCUT_ICONS = [
  'ClipboardCheck',
  'BarChart3',
  'BookOpen',
  'NotebookPen',
  'GraduationCap',
  'FileCheck2',
  'ClipboardList',
  'Award',
  'CalendarDays',
  'Boxes',
  'Mail',
  'FolderArchive',
  'Library',
  'Megaphone',
  'FileSpreadsheet',
  'Settings',
  'Compass',
  'ExternalLink',
] as const;

export type HomeShortcutIconName = (typeof HOME_SHORTCUT_ICONS)[number];

export const HOME_SHORTCUT_THEMES = [
  'navy',
  'sky',
  'teal',
  'emerald',
  'amber',
  'indigo',
  'rose',
] as const;

export type HomeShortcutTheme = (typeof HOME_SHORTCUT_THEMES)[number];

export interface HomeShortcutTargetOption {
  tab: Exclude<AppTab, 'home' | 'custom'>;
  label: string;
  defaultIcon: HomeShortcutIconName;
  defaultTheme: HomeShortcutTheme;
  adminOnly?: boolean;
  requiresCirculation?: boolean;
  requiresLibraryManage?: boolean;
  requiresSupervision?: boolean;
}

export const HOME_SHORTCUT_TARGET_OPTIONS: ReadonlyArray<HomeShortcutTargetOption> = [
  { tab: 'daily', label: 'Absensi Harian', defaultIcon: 'ClipboardCheck', defaultTheme: 'sky' },
  { tab: 'recap', label: 'Rekap Kehadiran', defaultIcon: 'BarChart3', defaultTheme: 'sky' },
  { tab: 'students', label: 'Rekap Semester', defaultIcon: 'CalendarDays', defaultTheme: 'sky' },
  { tab: 'jurnalku', label: 'JurnalKu', defaultIcon: 'NotebookPen', defaultTheme: 'sky' },
  { tab: 'cases', label: 'Buku Kasus Siswa', defaultIcon: 'BookOpen', defaultTheme: 'rose' },
  { tab: 'modulku', label: 'ModulKu', defaultIcon: 'GraduationCap', defaultTheme: 'indigo' },
  { tab: 'kisisoal', label: 'KisiSoal', defaultIcon: 'FileCheck2', defaultTheme: 'sky' },
  { tab: 'nilaiku', label: 'NilaiKu', defaultIcon: 'ClipboardList', defaultTheme: 'emerald' },
  { tab: 'raporku', label: 'RaporKu', defaultIcon: 'Award', defaultTheme: 'emerald' },
  { tab: 'model8355', label: 'Model 8355', defaultIcon: 'FileSpreadsheet', defaultTheme: 'teal' },
  { tab: 'kartu-nisn', label: 'Kartu NISN', defaultIcon: 'FileCheck2', defaultTheme: 'emerald' },
  { tab: 'schedules', label: 'Jadwal Pelajaran', defaultIcon: 'CalendarDays', defaultTheme: 'teal' },
  { tab: 'sarpras', label: 'Sarpras', defaultIcon: 'Boxes', defaultTheme: 'teal' },
  {
    tab: 'supervision',
    label: 'Supervisi Akademik',
    defaultIcon: 'ClipboardCheck',
    defaultTheme: 'teal',
    requiresSupervision: true,
  },
  { tab: 'letters', label: 'Administrasi Surat', defaultIcon: 'Mail', defaultTheme: 'teal' },
  { tab: 'letter-generator', label: 'Generator Surat', defaultIcon: 'NotebookPen', defaultTheme: 'teal' },
  { tab: 'meetings', label: 'Notulen Rapat', defaultIcon: 'NotebookPen', defaultTheme: 'teal' },
  { tab: 'documentation', label: 'Dokumentasi', defaultIcon: 'FolderArchive', defaultTheme: 'teal' },
  { tab: 'announcements', label: 'Pengumuman', defaultIcon: 'Megaphone', defaultTheme: 'amber' },
  { tab: 'library-books', label: 'Perpustakaan · Data Buku', defaultIcon: 'Library', defaultTheme: 'amber' },
  {
    tab: 'library-circulation',
    label: 'Perpustakaan · Sirkulasi',
    defaultIcon: 'Library',
    defaultTheme: 'amber',
    requiresCirculation: true,
  },
  {
    tab: 'library-assets',
    label: 'Perpustakaan · Aset',
    defaultIcon: 'Boxes',
    defaultTheme: 'amber',
    requiresLibraryManage: true,
  },
  { tab: 'ptk', label: 'Data Master PTK', defaultIcon: 'Compass', defaultTheme: 'indigo', adminOnly: true },
  {
    tab: 'master-students',
    label: 'Data Master Siswa',
    defaultIcon: 'Compass',
    defaultTheme: 'indigo',
    adminOnly: true,
  },
  { tab: 'settings', label: 'Pengaturan Sekolah', defaultIcon: 'Settings', defaultTheme: 'navy' },
];

export interface HomeShortcutItem {
  id: string;
  schoolId: string;
  title: string;
  subtitle: string;
  shortcutType: HomeShortcutType;
  targetTab: string;
  url: string;
  iconName: HomeShortcutIconName;
  colorTheme: HomeShortcutTheme;
  orderIndex: number;
  isVisible: boolean;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface AnnouncementItem {
  id: string;
  schoolId: string;
  title: string;
  content: string;
  priority: 'normal' | 'penting';
  isPinned: boolean;
  authorName: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  attachmentSizeBytes?: number;
  attachmentDataUrl?: string;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StudentCase {
  id: string;
  schoolId: string;
  caseNumber: string;
  studentName: string;
  className: ClassName | '';
  caseNote: string;
  caseDate: string;
  dutyTeacher: string;
  reporterName: string;
  createdBy?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface Model8355Entry {
  studentId: string;
  schoolId: string;
  gender: '' | 'L' | 'P';
  birthPlace: string;
  birthDate: string;
  nik: string;
  religion: string;
  fatherName: string;
  motherName: string;
  parentName: string;
  address: string;
  statusNote: string;
}

export type PromotionOutcome = 'naik' | 'lulus' | 'tidak_naik';

export interface PromotionRecord {
  id: string;
  schoolId: string;
  academicYear: string;
  studentId: string;
  studentName: string;
  nis: string;
  nisn: string;
  sourceClass: ClassName;
  targetClass: ClassName | '';
  outcome: PromotionOutcome;
  notes: string;
  recordedByName: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export const LIBRARY_CONDITION_OPTIONS = ['Baik', 'Rusak Ringan', 'Rusak Berat'] as const;
export type LibraryCondition = (typeof LIBRARY_CONDITION_OPTIONS)[number];

export const LIBRARY_BOOK_CATEGORIES = [
  'Buku Pelajaran / Teks',
  'Fiksi / Cerita Anak',
  'Nonfiksi / Pengetahuan',
  'Referensi / Kamus',
  'Majalah / Bacaan',
  'Lainnya',
] as const;
export type LibraryBookCategory = (typeof LIBRARY_BOOK_CATEGORIES)[number];

export interface LibraryBookItem {
  id: string;
  schoolId: string;
  bookCode: string;
  title: string;
  category: string;
  author: string;
  totalCopies: number;
  availableStock: number;
  condition: LibraryCondition;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type LibraryBorrowerType = 'siswa' | 'guru';
export type LibraryLoanStatus = 'Dipinjam' | 'Dikembalikan';

export interface LibraryLoanItem {
  id: string;
  schoolId: string;
  borrowerType: LibraryBorrowerType;
  borrowerId: string;
  borrowerName: string;
  borrowerInfo: string;
  bookId: string;
  bookCode: string;
  bookTitle: string;
  borrowDate: string;
  dueDate: string;
  returnDate: string;
  status: LibraryLoanStatus;
  notes: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface LibraryAssetItem {
  id: string;
  schoolId: string;
  assetCode: string;
  assetName: string;
  quantity: number;
  condition: LibraryCondition;
  notes: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface ModulArchiveItem {
  id: string;
  schoolId: string;
  title: string;
  mataPelajaran: string;
  faseKelas: string;
  semester: 'Ganjil' | 'Genap';
  academicYear: string;
  bab: string;
  topikMateri: string;
  authorName: string;
  formDataJson: string;
  markdown: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'user';
}

export interface SchoolSettings {
  schoolId: string;
  schoolName: string;
  schoolAddress: string;
  city: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  principalName: string;
  principalNip: string;
  classList?: ClassName[];
  logoSekolah?: string;
  ttdKepsek?: string;
  ttdKepsekScale?: number;
  ttdKepsekOffsetX?: number;
  ttdKepsekOffsetY?: number;
}

export interface HomeroomTeacher {
  schoolId: string;
  className: ClassName;
  name: string;
  nip: string;
}

export interface TeacherItem {
  id: string;
  schoolId: string;
  name: string;
  nip: string;
  position: string;
  subject: string;
  assignedClass: ClassName | '';
  isActive: boolean;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type StaffSpecialRole =
  | 'none'
  | 'kepala_sekolah'
  | 'operator_sekolah'
  | 'admin_utama'
  | 'pustakawan';

export function isSupervisionAuthorizedRole(role: StaffSpecialRole): boolean {
  return (
    role === 'kepala_sekolah' ||
    role === 'operator_sekolah' ||
    role === 'admin_utama'
  );
}

export interface StaffRoleEntry {
  id: string;
  schoolId: string;
  email: string;
  roleType: StaffSpecialRole;
  teacherName?: string;
  isActive: boolean;
  updatedAtMs?: number;
}

export interface TeacherAccountItem {
  id: string;
  schoolId: string;
  teacherName: string;
  email: string;
  role: 'admin' | 'user';
  isActive: boolean;
  assignedClass?: ClassName | '';
  notes: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface Student {
  id: string;
  schoolId: string;
  className: ClassName;
  nis: string;
  nisn: string;
  name: string;
  orderIndex: number;
  createdBy?: string;
}

export interface AttendanceRecord {
  id: string;
  schoolId: string;
  className: ClassName;
  date: string;
  monthKey: string;
  studentId: string;
  status: AttendanceStatus;
  note: string;
}

export interface HolidayItem {
  id: string;
  schoolId: string;
  date: string;
  name: string;
  isBuiltIn?: boolean;
  createdBy?: string;
}

export function classToSlug(className: ClassName): string {
  const safe = className
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return safe || 'kelas';
}

export function normalizeClassLabel(raw: string | undefined | null): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 40);
}

export function getShortClassLabel(className: string): string {
  const clean = normalizeClassLabel(className);
  if (!clean) return '-';
  const stripped = clean.replace(/^kelas\s+/i, '').trim();
  return (stripped || clean).slice(0, 26);
}

export function buildAvailableClassList(params: {
  persistedClassList?: string[];
  extraClasses?: Array<string | undefined | null>;
}): ClassName[] {
  const seen = new Set<string>();
  const result: ClassName[] = [];

  const pushUnique = (raw: string | undefined | null) => {
    const clean = normalizeClassLabel(raw);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };

  if (params.persistedClassList && params.persistedClassList.length > 0) {
    params.persistedClassList.forEach(pushUnique);
  }
  if (result.length === 0) {
    CLASS_LIST.forEach(pushUnique);
  }
  if (params.extraClasses) {
    params.extraClasses.forEach(pushUnique);
  }

  return result;
}

export function getNextClassDefault(
  sourceClass: string,
  availableClasses: ClassName[]
): ClassName | '' {
  const clean = normalizeClassLabel(sourceClass);
  const gradeMatch = /(\d+)/.exec(clean);
  if (gradeMatch) {
    const grade = Number(gradeMatch[1]);
    if (grade >= 6) return '';
    const nextGrade = grade + 1;
    const afterNum = clean.slice(gradeMatch.index + gradeMatch[0].length).trim().toLowerCase();
    const candidates = availableClasses.filter((cls) => {
      const m = /(\d+)/.exec(cls);
      return m ? Number(m[1]) === nextGrade : false;
    });
    if (candidates.length > 0) {
      if (afterNum) {
        const suffixMatch = candidates.find((cls) => {
          const m = /(\d+)/.exec(cls);
          const sfx = m ? cls.slice(m.index + m[0].length).trim().toLowerCase() : '';
          return sfx === afterNum;
        });
        if (suffixMatch) return suffixMatch;
      }
      return candidates[0];
    }
  }
  const idx = availableClasses.indexOf(clean);
  if (idx >= 0 && idx < availableClasses.length - 1) {
    return availableClasses[idx + 1];
  }
  return '';
}

export function parseAssignedClassFromNotes(
  notes: string,
  availableClasses: ClassName[]
): ClassName | '' {
  const raw = String(notes ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!raw) return '';
  const sorted = [...availableClasses].sort((a, b) => b.length - a.length);
  for (const cls of sorted) {
    const clsLower = cls.toLowerCase();
    const clsCompact = clsLower.replace(/\s+/g, '');
    const rawCompact = raw.replace(/\s+/g, '');
    if (raw.includes(clsLower) || rawCompact.includes(clsCompact)) {
      return cls;
    }
  }
  return '';
}

export function detectSpecialRoleFromText(raw: string | undefined | null): StaffSpecialRole {
  const lower = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!lower) return 'none';
  if (lower.includes('kepala sekolah') || /\bkepsek\b/.test(lower)) {
    return 'kepala_sekolah';
  }
  if (
    lower.includes('admin utama') ||
    lower.includes('inisiator') ||
    lower.includes('pembuat aplikasi') ||
    lower.includes('super admin') ||
    lower.includes('superadmin')
  ) {
    return 'admin_utama';
  }
  if (lower.includes('operator sekolah') || /\boperator\b/.test(lower)) {
    return 'operator_sekolah';
  }
  if (lower.includes('pustakawan') || lower.includes('perpustakaan')) {
    return 'pustakawan';
  }
  return 'none';
}

export function resolveAccountSpecialRole(params: {
  email?: string;
  teacherName?: string;
  notes?: string;
  accountRole?: 'admin' | 'user';
  assignedClass?: string;
  teachersList?: TeacherItem[];
  settings?: SchoolSettings;
  staffRoles?: StaffRoleEntry[];
}): StaffSpecialRole {
  const emailLower = String(params.email ?? '').trim().toLowerCase();
  if (emailLower && params.staffRoles && params.staffRoles.length > 0) {
    const explicit = params.staffRoles.find(
      (r) => r.email.trim().toLowerCase() === emailLower && r.isActive !== false
    );
    if (explicit && explicit.roleType !== 'none') {
      return explicit.roleType;
    }
  }

  const fromNotes = detectSpecialRoleFromText(params.notes);
  if (fromNotes !== 'none') return fromNotes;

  const isRegularUserRole = params.accountRole === 'user';
  const hasAssignedClass = Boolean(String(params.assignedClass ?? '').trim());

  const cleanName = String(params.teacherName ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (cleanName) {
    if (params.teachersList && params.teachersList.length > 0) {
      const matchedPtk = params.teachersList.find(
        (t) =>
          t.isActive !== false &&
          t.name.trim().toLowerCase().replace(/\s+/g, ' ') === cleanName
      );
      if (matchedPtk) {
        const fromPos = detectSpecialRoleFromText(matchedPtk.position);
        if (fromPos !== 'none') {
          if (isRegularUserRole) {
            if (!hasAssignedClass && fromPos === 'pustakawan') {
              return fromPos;
            }
          } else {
            return fromPos;
          }
        }
      }
    }

    if (!isRegularUserRole) {
      const principalClean = String(params.settings?.principalName ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
      if (principalClean && principalClean === cleanName) {
        return 'kepala_sekolah';
      }
    }
  }

  return 'none';
}

export function buildPromotionRecordId(academicYear: string, studentId: string): string {
  const safeYear = (academicYear || 'ta').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'ta';
  const safeStudent = (studentId || 'stu').trim().replace(/[^a-zA-Z0-9_-]+/g, '');
  return `prm_${safeYear}_${safeStudent}`.slice(0, 120);
}

export function getLocalDateISO(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIndonesianDate(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3) return isoDate;
  const [year, month, day] = parts;
  return `${day} ${MONTH_NAMES[month - 1] || ''} ${year}`;
}

export interface AgeDetail {
  years: number;
  months: number;
  days: number;
  label: string;
  shortLabel: string;
}

export function calculateAgeDetail(
  birthDateIso: string,
  referenceDateIso: string = getLocalDateISO()
): AgeDetail | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDateIso) || !/^\d{4}-\d{2}-\d{2}$/.test(referenceDateIso)) {
    return null;
  }
  const [by, bm, bd] = birthDateIso.split('-').map(Number);
  const [ry, rm, rd] = referenceDateIso.split('-').map(Number);
  const birth = new Date(by, bm - 1, bd);
  const ref = new Date(ry, rm - 1, rd);
  if (
    Number.isNaN(birth.getTime()) ||
    Number.isNaN(ref.getTime()) ||
    birth.getFullYear() !== by ||
    birth.getMonth() !== bm - 1 ||
    birth.getDate() !== bd ||
    birth > ref
  ) {
    return null;
  }

  let years = ry - by;
  let months = rm - bm;
  let days = rd - bd;

  if (days < 0) {
    const prevMonthLastDay = new Date(ry, rm - 1, 0).getDate();
    days += prevMonthLastDay;
    months -= 1;
  }
  if (months < 0) {
    months += 12;
    years -= 1;
  }

  return {
    years,
    months,
    days,
    label: `${years} Tahun ${months} Bulan ${days} Hari`,
    shortLabel: `${years} Thn ${months} Bln`,
  };
}

export function generateSafeId(prefix: string = 'stu'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return `${prefix}_${rand}`;
}

export const DEFAULT_SCHOOL_SETTINGS: SchoolSettings = {
  schoolId: SCHOOL_ID,
  schoolName: 'SD Negeri 06 Nyiur Melambai',
  schoolAddress: 'Jl. Pendidikan No. 1, Kec. Merdeka',
  city: 'Jakarta',
  academicYear: '2026/2027',
  semester: 'Ganjil',
  principalName: '',
  principalNip: '',
  logoSekolah: '',
  ttdKepsek: '',
  ttdKepsekScale: 1,
  ttdKepsekOffsetX: 0,
  ttdKepsekOffsetY: 0,
};

// ==================== RAPORKU (KURIKULUM MERDEKA SD) ====================

export type RaporFase = 'Fase A' | 'Fase B' | 'Fase C';
export type RaporSubTab =
  | 'tp-kkm'
  | 'input-nilai'
  | 'nilai-tersimpan'
  | 'kelengkapan'
  | 'kokurikuler'
  | 'cetak-rapor'
  | 'rekap-nilai';
export type RaporKelengkapanSubTab =
  | 'kehadiran'
  | 'ekskul'
  | 'fisik'
  | 'kesehatan'
  | 'prestasi'
  | 'catatan'
  | 'keputusan';
export type RaporPromotionDecision = '' | 'naik' | 'tidak_naik' | 'lulus' | 'tidak_lulus';
export type KokurikulerSubTab = 'kegiatan' | 'deskripsi-murid';

export const RAPOR_TINGKAT_LIST = [
  'Kelas 1',
  'Kelas 2',
  'Kelas 3',
  'Kelas 4',
  'Kelas 5',
  'Kelas 6',
] as const;
export type RaporTingkat = (typeof RAPOR_TINGKAT_LIST)[number];

export const RAPOR_FASE_OPTIONS: Array<{
  value: RaporFase;
  label: string;
  gradeLabel: string;
  tingkatOptions: string[];
}> = [
  {
    value: 'Fase A',
    label: 'Fase A (Kelas I–II)',
    gradeLabel: 'Kelas I–II',
    tingkatOptions: ['Kelas 1', 'Kelas 2', 'Kelas 1–2'],
  },
  {
    value: 'Fase B',
    label: 'Fase B (Kelas III–IV)',
    gradeLabel: 'Kelas III–IV',
    tingkatOptions: ['Kelas 3', 'Kelas 4', 'Kelas 3–4'],
  },
  {
    value: 'Fase C',
    label: 'Fase C (Kelas V–VI)',
    gradeLabel: 'Kelas V–VI',
    tingkatOptions: ['Kelas 5', 'Kelas 6', 'Kelas 5–6'],
  },
];

export const SENI_BRANCH_OPTIONS = [
  'Seni Musik',
  'Seni Rupa',
  'Seni Teater',
  'Seni Tari',
] as const;
export type SeniBranch = (typeof SENI_BRANCH_OPTIONS)[number];

export const FASE_A_SUBJECTS = [
  'Pendidikan Agama dan Budi Pekerti',
  'Pendidikan Pancasila',
  'Bahasa Indonesia',
  'Matematika',
  'PJOK',
  'Seni',
  'Muatan Lokal',
] as const;

export const FASE_B_SUBJECTS = [
  'Pendidikan Agama dan Budi Pekerti',
  'Pendidikan Pancasila',
  'Bahasa Indonesia',
  'Matematika',
  'IPAS',
  'PJOK',
  'Seni',
  'Bahasa Inggris',
  'Muatan Lokal',
] as const;

export const FASE_C_SUBJECTS = [
  'Pendidikan Agama dan Budi Pekerti',
  'Pendidikan Pancasila',
  'Bahasa Indonesia',
  'Matematika',
  'IPAS',
  'PJOK',
  'Seni',
  'Bahasa Inggris',
  'Muatan Lokal',
] as const;

export const EKSTRAKURIKULER_PREDIKAT_OPTIONS = [
  'Sangat Baik',
  'Baik',
  'Cukup',
  'Perlu Bimbingan',
] as const;

export interface RaporTpItem {
  id: string;
  tingkat: string;
  fase: RaporFase;
  semester: 'Ganjil' | 'Genap';
  description: string;
}

export interface RaporTpConfig {
  id: string;
  schoolId: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  tingkat: string;
  fase: RaporFase;
  baseSubject: string;
  seniBranch: SeniBranch | '';
  subjectName: string;
  kkm: number;
  tpItems: RaporTpItem[];
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface RaporGradeRecord {
  id: string;
  schoolId: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  fase: RaporFase;
  subjectName: string;
  studentId: string;
  studentName: string;
  nis: string;
  nisn: string;
  score: number;
  optimalTpIds: string[];
  improvementTpIds: string[];
  description: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface RaporEkskulItem {
  name: string;
  grade: string;
  description: string;
}

export interface RaporStudentSupplement {
  id: string;
  schoolId: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  studentId: string;
  studentName: string;
  nis: string;
  nisn: string;
  sick: number;
  permission: number;
  absent: number;
  extracurriculars: RaporEkskulItem[];
  homeroomNote: string;
  heightCm: string;
  weightKg: string;
  healthHearing: string;
  healthVision: string;
  healthDental: string;
  achievementAcademic: string;
  achievementSports: string;
  achievementArts: string;
  promotionDecision?: RaporPromotionDecision;
  promotionTargetClass?: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export function isGradeSixClassName(className: string): boolean {
  const raw = (className || '').trim();
  if (!raw) return false;
  if (/(?:^|\D)6(?:\D|$)/.test(raw)) return true;
  const upper = raw.toUpperCase();
  return /\bVI\b/.test(upper);
}

export function getNextClassNameSuggestion(className: string): string {
  const raw = (className || '').trim();
  if (!raw) return '';
  if (isGradeSixClassName(raw)) return '';
  const digitMatch = /(\d+)/.exec(raw);
  if (digitMatch) {
    const grade = Number(digitMatch[1]);
    if (grade >= 1 && grade < 6) {
      return raw.replace(digitMatch[1], String(grade + 1));
    }
  }
  return '';
}

export interface RaporStudentRankInfo {
  studentId: string;
  totalScore: number;
  averageScore: number;
  subjectCount: number;
  rank: number | null;
  rankedTotalStudents: number;
  label: string;
}

export function getFaseFromClassName(className: string): RaporFase {
  const match = /(\d+)/.exec(className || '');
  if (match) {
    const grade = Number(match[1]);
    if (grade <= 2) return 'Fase A';
    if (grade <= 4) return 'Fase B';
    return 'Fase C';
  }
  const upper = (className || '').toUpperCase();
  if (upper.includes('I ') || upper.endsWith(' I') || upper.includes('II')) {
    if (!upper.includes('III') && !upper.includes('IV')) return 'Fase A';
  }
  if (upper.includes('III') || upper.includes('IV')) return 'Fase B';
  return 'Fase C';
}

export function getFaseFromTingkat(tingkat: string): RaporFase {
  return getFaseFromClassName(tingkat);
}

export function getTingkatFromClassName(className: string, fallbackFase: RaporFase): string {
  const match = /(\d+)/.exec(className || '');
  if (match) {
    const grade = Math.max(1, Math.min(6, Number(match[1])));
    return `Kelas ${grade}`;
  }
  if (fallbackFase === 'Fase A') return 'Kelas 1';
  if (fallbackFase === 'Fase B') return 'Kelas 3';
  return 'Kelas 5';
}

export function getBaseSubjectsForFase(fase: RaporFase): readonly string[] {
  if (fase === 'Fase A') return FASE_A_SUBJECTS;
  if (fase === 'Fase B') return FASE_B_SUBJECTS;
  return FASE_C_SUBJECTS;
}

export function slugifyRaporPart(raw: string, fallback = 'item'): string {
  const safe = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return safe || fallback;
}

export function buildRaporTpConfigId(
  academicYear: string,
  semester: 'Ganjil' | 'Genap',
  tingkatOrFase: string,
  subjectName: string
): string {
  return `rtp_${slugifyRaporPart(academicYear, 'ta')}_${semester.toLowerCase()}_${slugifyRaporPart(
    tingkatOrFase,
    'kelas'
  )}_${slugifyRaporPart(subjectName, 'mapel')}`.slice(0, 120);
}

export function computeClassAcademicRankings(params: {
  students: Student[];
  grades: RaporGradeRecord[];
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
}): Record<string, RaporStudentRankInfo> {
  const { students, grades, academicYear, semester, className } = params;
  const scopedGrades = grades.filter(
    (g) =>
      g.academicYear === academicYear &&
      g.semester === semester &&
      g.className === className
  );

  const byStudent = new Map<string, { total: number; count: number }>();
  scopedGrades.forEach((g) => {
    const prev = byStudent.get(g.studentId) || { total: 0, count: 0 };
    byStudent.set(g.studentId, {
      total: Math.round((prev.total + (Number.isFinite(g.score) ? g.score : 0)) * 100) / 100,
      count: prev.count + 1,
    });
  });

  const rankedEntries = students
    .map((stu) => {
      const stats = byStudent.get(stu.id);
      const count = stats?.count || 0;
      const total = stats?.total || 0;
      const average = count > 0 ? Math.round((total / count) * 100) / 100 : 0;
      return {
        studentId: stu.id,
        totalScore: total,
        averageScore: average,
        subjectCount: count,
      };
    })
    .filter((entry) => entry.subjectCount > 0)
    .sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return b.averageScore - a.averageScore;
    });

  const rankedTotal = rankedEntries.length;
  const result: Record<string, RaporStudentRankInfo> = {};
  let currentRank = 1;

  rankedEntries.forEach((entry, idx) => {
    if (idx > 0) {
      const prev = rankedEntries[idx - 1];
      if (prev.totalScore !== entry.totalScore || prev.averageScore !== entry.averageScore) {
        currentRank = idx + 1;
      }
    }
    result[entry.studentId] = {
      ...entry,
      rank: currentRank,
      rankedTotalStudents: rankedTotal,
      label: `Peringkat ${currentRank} dari ${rankedTotal} siswa`,
    };
  });

  students.forEach((stu) => {
    if (!result[stu.id]) {
      result[stu.id] = {
        studentId: stu.id,
        totalScore: 0,
        averageScore: 0,
        subjectCount: 0,
        rank: null,
        rankedTotalStudents: rankedTotal,
        label: '',
      };
    }
  });

  return result;
}

export function buildRaporGradeDocId(
  academicYear: string,
  semester: 'Ganjil' | 'Genap',
  className: ClassName,
  subjectName: string,
  studentId: string
): string {
  const stuSafe = String(studentId || 'stu').replace(/[^a-zA-Z0-9_-]+/g, '').slice(0, 32);
  return `rgr_${slugifyRaporPart(academicYear, 'ta')}_${semester.toLowerCase()}_${slugifyRaporPart(
    className,
    'kls'
  ).slice(0, 18)}_${slugifyRaporPart(subjectName, 'mpl').slice(0, 26)}_${stuSafe}`.slice(0, 120);
}

export function buildRaporSupplementDocId(
  academicYear: string,
  semester: 'Ganjil' | 'Genap',
  className: ClassName,
  studentId: string
): string {
  const stuSafe = String(studentId || 'stu').replace(/[^a-zA-Z0-9_-]+/g, '').slice(0, 40);
  return `rkp_${slugifyRaporPart(academicYear, 'ta')}_${semester.toLowerCase()}_${slugifyRaporPart(
    className,
    'kls'
  ).slice(0, 24)}_${stuSafe}`.slice(0, 120);
}

function formatIndonesianPhraseList(items: string[]): string {
  const cleaned = items
    .map((s) => s.trim().replace(/[.]+$/g, ''))
    .filter(Boolean);
  if (cleaned.length === 0) return '';
  if (cleaned.length === 1) return cleaned[0];
  if (cleaned.length === 2) return `${cleaned[0]} dan ${cleaned[1]}`;
  return `${cleaned.slice(0, -1).join(', ')}, dan ${cleaned[cleaned.length - 1]}`;
}

function lowerFirstPhrase(phrase: string): string {
  const trimmed = phrase.trim();
  if (!trimmed) return '';
  const firstWord = trimmed.split(/\s+/)[0] || '';
  // Preserve uppercase acronyms like NKRI, UUD, IPAS, PPKn, SD
  if (firstWord.length > 1 && firstWord === firstWord.toUpperCase()) {
    return trimmed;
  }
  return trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
}

export function composeRaporCompetenceDescription(
  optimalTpDescriptions: string[],
  improvementTpDescriptions: string[]
): string {
  const optList = optimalTpDescriptions.map(lowerFirstPhrase).filter(Boolean);
  const impList = improvementTpDescriptions.map(lowerFirstPhrase).filter(Boolean);

  if (optList.length > 0 && impList.length > 0) {
    return `Menunjukkan penguasaan yang baik dalam ${formatIndonesianPhraseList(
      optList
    )}, namun perlu bimbingan lebih lanjut dalam ${formatIndonesianPhraseList(impList)}.`;
  }
  if (optList.length > 0) {
    return `Menunjukkan penguasaan yang sangat baik dan tuntas dalam ${formatIndonesianPhraseList(
      optList
    )}.`;
  }
  if (impList.length > 0) {
    return `Perlu pendampingan dan bimbingan lebih lanjut dalam ${formatIndonesianPhraseList(
      impList
    )}.`;
  }
  return '';
}

// ==================== KOKURIKULER (8 DIMENSI PROFIL LULUSAN) ====================

export const PROFIL_LULUSAN_DIMENSI = [
  'Keimanan dan Ketakwaan terhadap Tuhan YME',
  'Kewargaan',
  'Penalaran Kritis',
  'Kreativitas',
  'Kolaborasi',
  'Kemandirian',
  'Kesehatan',
  'Komunikasi',
] as const;

export type DimensiProfilLulusan = (typeof PROFIL_LULUSAN_DIMENSI)[number];

export interface KokurikulerPresetItem {
  name: string;
  detail: string;
  label: string;
}

export interface KokurikulerPresetCategory {
  id: string;
  category: string;
  items: KokurikulerPresetItem[];
}

export const KOKURIKULER_PRESET_CATEGORIES: KokurikulerPresetCategory[] = [
  {
    id: '7kaih',
    category: '1. Gerakan 7 Kebiasaan Anak Indonesia Hebat (7KAIH)',
    items: [
      {
        name: 'Jurnal Pagi',
        detail: 'Pembiasaan bangun pagi dan jadwal harian.',
        label: 'Jurnal Pagi: Pembiasaan bangun pagi dan jadwal harian.',
      },
      {
        name: 'Doa & Refleksi',
        detail: 'Pembiasaan ibadah dan catatan syukur.',
        label: 'Doa & Refleksi: Pembiasaan ibadah dan catatan syukur.',
      },
      {
        name: 'Senam Pagi',
        detail: 'Olahraga rutin bersama.',
        label: 'Senam Pagi: Olahraga rutin bersama.',
      },
      {
        name: 'Bekal Sehat',
        detail: 'Mengenal makanan bergizi.',
        label: 'Bekal Sehat: Mengenal makanan bergizi.',
      },
      {
        name: 'Pojok Baca',
        detail: 'Membaca 15 menit dan merangkum buku.',
        label: 'Pojok Baca: Membaca 15 menit dan merangkum buku.',
      },
      {
        name: 'Jumat Bersih & Berbagi',
        detail: 'Kerja bakti dan bakti sosial.',
        label: 'Jumat Bersih & Berbagi: Kerja bakti dan bakti sosial.',
      },
    ],
  },
  {
    id: 'kolaboratif',
    category: '2. Pembelajaran Kolaboratif Lintas Mata Pelajaran',
    items: [
      {
        name: 'Market Day',
        detail: 'Praktik jual beli (Matematika & Bahasa Indonesia).',
        label: 'Market Day: Praktik jual beli (Matematika & Bahasa Indonesia).',
      },
      {
        name: 'Apotek Hidup',
        detail: 'Berkebun tanaman obat/sayur (IPAS & Seni Rupa).',
        label: 'Apotek Hidup: Berkebun tanaman obat/sayur (IPAS & Seni Rupa).',
      },
      {
        name: 'Aksi Hijau (3R)',
        detail: 'Daur ulang sampah dan poster lingkungan.',
        label: 'Aksi Hijau (3R): Daur ulang sampah dan poster lingkungan.',
      },
      {
        name: 'Simulasi Pemilu Mini',
        detail: 'Praktik pemilihan ketua kelas/musyawarah.',
        label: 'Simulasi Pemilu Mini: Praktik pemilihan ketua kelas/musyawarah.',
      },
      {
        name: 'Festival Budaya',
        detail: 'Pengenalan pakaian adat, kuliner, dan lagu daerah.',
        label: 'Festival Budaya: Pengenalan pakaian adat, kuliner, dan lagu daerah.',
      },
      {
        name: 'Kunjungan Edukatif',
        detail: 'Belajar langsung ke museum, perpustakaan, atau UMKM.',
        label: 'Kunjungan Edukatif: Belajar langsung ke museum, perpustakaan, atau UMKM.',
      },
    ],
  },
  {
    id: 'ekstensi',
    category: '3. Ekstensi Literasi, Numerasi, dan Teknologi',
    items: [
      {
        name: 'Klub Sains',
        detail: 'Eksperimen sains sederhana.',
        label: 'Klub Sains: Eksperimen sains sederhana.',
      },
      {
        name: 'Jurnalis Cilik',
        detail: 'Praktik wawancara dan menulis berita.',
        label: 'Jurnalis Cilik: Praktik wawancara dan menulis berita.',
      },
      {
        name: 'Logika & Koding',
        detail: 'Permainan teka-teki dan pemrograman dasar.',
        label: 'Logika & Koding: Permainan teka-teki dan pemrograman dasar.',
      },
      {
        name: 'Pentas Seni',
        detail: 'Drama mini, puisi, atau tari daerah.',
        label: 'Pentas Seni: Drama mini, puisi, atau tari daerah.',
      },
    ],
  },
];

export function findKokurikulerPresetCategory(activityName: string): string | null {
  const clean = activityName.trim().toLowerCase();
  if (!clean) return null;
  for (const group of KOKURIKULER_PRESET_CATEGORIES) {
    for (const item of group.items) {
      if (
        clean === item.label.toLowerCase() ||
        clean === item.name.toLowerCase() ||
        clean.startsWith(`${item.name.toLowerCase()}:`)
      ) {
        return group.category;
      }
    }
  }
  return null;
}

export type StatusDimensi = 'hijau' | 'kuning';

export interface ItemDimensi {
  nama: string;
  status: StatusDimensi;
}

export interface KokurikulerClassActivityRef {
  activityId: string;
  activityName: string;
}

export interface KokurikulerActivityAssessment {
  activityId: string;
  activityName: string;
  strengthenedDimensions: string[];
  needsStrengtheningDimensions: string[];
}

export interface KokurikulerClassConfig {
  id: string;
  schoolId: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  kegiatanAktifKelas: KokurikulerClassActivityRef[];
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface KokurikulerActivity {
  id: string;
  schoolId: string;
  name: string;
  isActive: boolean;
  orderIndex: number;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface KokurikulerStudentRecord {
  id: string;
  schoolId: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  studentId: string;
  studentName: string;
  nis: string;
  nisn: string;
  activityId: string;
  activityName: string;
  strengthenedDimensions: string[];
  needsStrengtheningDimensions: string[];
  selectedActivities?: KokurikulerClassActivityRef[];
  activityAssessments?: KokurikulerActivityAssessment[];
  deskripsiRaporKokurikuler?: string;
  narrative: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export function buildKokurikulerClassConfigDocId(
  academicYear: string,
  semester: 'Ganjil' | 'Genap',
  className: ClassName
): string {
  return `kokcfg_${slugifyRaporPart(academicYear, 'ta')}_${semester.toLowerCase()}_${slugifyRaporPart(
    className,
    'kls'
  ).slice(0, 36)}`.slice(0, 120);
}

export function buildKokurikulerRecordDocId(
  academicYear: string,
  semester: 'Ganjil' | 'Genap',
  className: ClassName,
  studentId: string
): string {
  const stuSafe = String(studentId || 'stu').replace(/[^a-zA-Z0-9_-]+/g, '').slice(0, 40);
  return `kok_${slugifyRaporPart(academicYear, 'ta')}_${semester.toLowerCase()}_${slugifyRaporPart(
    className,
    'kls'
  ).slice(0, 24)}_${stuSafe}`.slice(0, 120);
}

export function susunDeskripsiKokurikuler(params: {
  namaMurid?: string;
  kegiatanTerpilih: string[];
  dimensiList: ItemDimensi[];
}): string {
  const cleanStudent = params.namaMurid?.trim();
  const subjectPrefix = cleanStudent ? `${cleanStudent} mengikuti` : 'Peserta didik mengikuti';

  const cleanActivities = Array.from(
    new Set(
      (params.kegiatanTerpilih || [])
        .map((act) => String(act || '').trim())
        .filter(Boolean)
    )
  );
  const strongDims = Array.from(
    new Set(
      (params.dimensiList || [])
        .filter((d) => d.status === 'hijau' && d.nama.trim())
        .map((d) => d.nama.trim())
    )
  );
  const weakDims = Array.from(
    new Set(
      (params.dimensiList || [])
        .filter((d) => d.status === 'kuning' && d.nama.trim())
        .map((d) => d.nama.trim())
    )
  ).filter((d) => !strongDims.includes(d));

  const sentences: string[] = [];
  if (cleanActivities.length > 1) {
    sentences.push(
      `${subjectPrefix} serangkaian kegiatan kokurikuler yang meliputi ${formatIndonesianPhraseList(
        cleanActivities
      )} dengan baik.`
    );
  } else if (cleanActivities.length === 1) {
    sentences.push(
      `${subjectPrefix} kegiatan kokurikuler "${cleanActivities[0]}" dengan baik.`
    );
  } else {
    sentences.push(`${subjectPrefix} kegiatan kokurikuler pada semester ini dengan baik.`);
  }

  const strongList = formatIndonesianPhraseList(strongDims);
  const weakList = formatIndonesianPhraseList(weakDims);

  if (strongList && weakList) {
    sentences.push(
      `Dimensi Profil Lulusan yang sudah diperkuat meliputi ${strongList}.`
    );
    sentences.push(
      `Sementara itu, dimensi yang masih perlu penguatan dan pendampingan lebih lanjut meliputi ${weakList}.`
    );
  } else if (strongList) {
    sentences.push(
      `Dimensi Profil Lulusan yang sudah diperkuat meliputi ${strongList}.`
    );
  } else if (weakList) {
    sentences.push(
      `Dimensi Profil Lulusan yang masih perlu penguatan dan pendampingan lebih lanjut meliputi ${weakList}.`
    );
  }

  return sentences.join(' ');
}

export function composeKokurikulerNarrative(params: {
  studentName?: string;
  activityName: string;
  activities?: KokurikulerActivityAssessment[];
  strengthenedDimensions: string[];
  needsStrengtheningDimensions: string[];
}): string {
  const activityList = Array.isArray(params.activities)
    ? params.activities
        .map((a) => String(a?.activityName || '').trim())
        .filter(Boolean)
    : [];
  const fallbackActivity = params.activityName.trim();
  const kegiatanTerpilih =
    activityList.length > 0
      ? activityList
      : fallbackActivity
      ? [fallbackActivity]
      : [];

  const statusMap = new Map<string, StatusDimensi>();
  (params.strengthenedDimensions || []).forEach((d) => {
    const clean = String(d || '').trim();
    if (clean) statusMap.set(clean, 'hijau');
  });
  (params.needsStrengtheningDimensions || []).forEach((d) => {
    const clean = String(d || '').trim();
    if (clean) statusMap.set(clean, 'kuning');
  });
  if (Array.isArray(params.activities)) {
    params.activities.forEach((act) => {
      (act.strengthenedDimensions || []).forEach((d) => {
        const clean = String(d || '').trim();
        if (clean && statusMap.get(clean) !== 'kuning') {
          statusMap.set(clean, 'hijau');
        }
      });
      (act.needsStrengtheningDimensions || []).forEach((d) => {
        const clean = String(d || '').trim();
        if (clean) statusMap.set(clean, 'kuning');
      });
    });
  }

  const dimensiList: ItemDimensi[] = [];
  statusMap.forEach((status, nama) => {
    dimensiList.push({ nama, status });
  });

  return susunDeskripsiKokurikuler({
    namaMurid: params.studentName,
    kegiatanTerpilih,
    dimensiList,
  });
}

export function generateCatatanWaliKelas(params: {
  namaSiswa: string;
  nilaiMapel?: Array<{ nama: string; nilai: number }>;
  kktp?: number;
  sakit?: number;
  izin?: number;
  alpha?: number;
  totalHariEfektif?: number;
  prestasi?: string[];
}): string {
  const nama = String(params.namaSiswa || '').trim() || 'Peserta didik';
  const kktp =
    Number.isFinite(Number(params.kktp)) && Number(params.kktp) > 0
      ? Math.round(Number(params.kktp))
      : 75;
  const nilaiList = (params.nilaiMapel || [])
    .map((m) => ({ nama: String(m.nama || '').trim(), nilai: Number(m.nilai) }))
    .filter((m) => m.nama.length > 0 && Number.isFinite(m.nilai));

  const sakit = Math.max(0, Math.round(Number(params.sakit) || 0));
  const izin = Math.max(0, Math.round(Number(params.izin) || 0));
  const alpha = Math.max(0, Math.round(Number(params.alpha) || 0));
  const totalHari =
    Number.isFinite(Number(params.totalHariEfektif)) && Number(params.totalHariEfektif) > 0
      ? Math.round(Number(params.totalHariEfektif))
      : 110;
  const totalAbsen = sakit + izin + alpha;
  const persenHadir = Math.max(
    0,
    Math.min(100, Math.round(((totalHari - totalAbsen) / totalHari) * 100))
  );

  const prestasiList = (params.prestasi || [])
    .map((p) => String(p || '').trim())
    .filter((p) => p.length > 0 && p !== '-');

  const sentences: string[] = [];

  if (nilaiList.length > 0) {
    const sorted = [...nilaiList].sort((a, b) => b.nilai - a.nilai);
    const avg = nilaiList.reduce((acc, m) => acc + m.nilai, 0) / nilaiList.length;
    const top = sorted[0];
    const remedial = sorted.filter((m) => m.nilai < kktp).map((m) => m.nama);

    if (remedial.length === 0) {
      sentences.push(
        `Selamat kepada ${nama} atas capaian belajar yang tuntas di seluruh mata pelajaran dengan rata-rata nilai ${avg.toFixed(
          1
        )}, serta menunjukkan keunggulan menonjol pada mata pelajaran ${top.nama}.`
      );
    } else {
      sentences.push(
        `${nama} menunjukkan perkembangan belajar yang cukup baik dengan rata-rata ${avg.toFixed(
          1
        )} serta menonjol pada mata pelajaran ${top.nama}, namun masih perlu pendampingan dan latihan tambahan pada mata pelajaran ${formatIndonesianPhraseList(
          remedial.slice(0, 3)
        )}.`
      );
    }
  } else {
    sentences.push(
      `${nama} menunjukkan sikap belajar yang baik dan terus berusaha mengikuti seluruh kegiatan pembelajaran di kelas dengan penuh tanggung jawab.`
    );
  }

  if (alpha > 0) {
    sentences.push(
      `Dari sisi kedisiplinan, tingkat kehadiran tercatat ${persenHadir}% sehingga kehadiran tanpa keterangan (${alpha} hari) perlu diperbaiki pada semester mendatang.`
    );
  } else if (totalAbsen === 0) {
    sentences.push(
      `Tingkat kehadiran ${nama} sangat baik (${persenHadir}%) dan konsisten hadir tepat waktu selama pembelajaran berlangsung.`
    );
  } else {
    sentences.push(
      `Kedisiplinan kehadiran terjaga baik dengan persentase hadir ${persenHadir}% selama ${totalHari} hari efektif.`
    );
  }

  if (prestasiList.length > 0) {
    sentences.push(
      `Apresiasi tinggi atas capaian ${formatIndonesianPhraseList(
        prestasiList
      )}; terus pertahankan semangat berprestasi, kemandirian, dan karakter positif di semester berikutnya.`
    );
  } else {
    sentences.push(
      `Terus pertahankan semangat belajar, rasa ingin tahu, serta kebiasaan positif agar semakin berprestasi pada semester berikutnya.`
    );
  }

  return sentences.join(' ');
}

// ==================== JURNALKU (JURNAL HARIAN MENGAJAR GURU) ====================

export interface TeachingJournalEntry {
  id: string;
  schoolId: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  subjectName: string;
  journalDate: string; // YYYY-MM-DD
  jamKe: string; // Jumlah JP (e.g. "2 JP")
  tpNumber?: string; // No TP (e.g. "TP 1")
  learningObjective: string; // Tujuan Pembelajaran
  activitySummary: string; // Materi Pokok
  reflectionFollowUp: string; // Penilaian
  teacherName: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
  isSampleDraft?: boolean;
}

export interface JournalAttendanceSummary {
  sick: number;
  permission: number;
  absent: number;
  present: number;
  recordedCount: number;
  classTotal: number;
  hasAttendanceInput: boolean;
}

export function resolveSubjectsForClassAndSemester(params: {
  className: ClassName;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  tpConfigs?: RaporTpConfig[];
  extraSubjects?: string[];
}): string[] {
  const fase = getFaseFromClassName(params.className);
  const tingkat = getTingkatFromClassName(params.className, fase);
  const baseSubjects = getBaseSubjectsForFase(fase);

  const matchesConfigScope = (cfg: RaporTpConfig) =>
    cfg.academicYear === params.academicYear &&
    cfg.semester === params.semester &&
    (cfg.tingkat === tingkat || (!cfg.tingkat && cfg.fase === fase));

  const configuredSeni = new Set<string>();
  (params.tpConfigs || []).forEach((cfg) => {
    if (
      matchesConfigScope(cfg) &&
      (cfg.baseSubject === 'Seni' ||
        (SENI_BRANCH_OPTIONS as readonly string[]).includes(cfg.subjectName))
    ) {
      configuredSeni.add(cfg.subjectName);
    }
  });

  const orderedSeni =
    configuredSeni.size > 0
      ? SENI_BRANCH_OPTIONS.filter((branch) => configuredSeni.has(branch))
      : ['Seni Rupa', 'Seni Musik'];

  const resolved: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (name: string) => {
    const clean = String(name || '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    resolved.push(clean);
  };

  baseSubjects.forEach((subj) => {
    if (subj === 'Seni') {
      orderedSeni.forEach(pushUnique);
    } else {
      pushUnique(subj);
    }
  });

  (params.tpConfigs || []).forEach((cfg) => {
    if (matchesConfigScope(cfg)) {
      pushUnique(cfg.subjectName);
    }
  });

  (params.extraSubjects || []).forEach(pushUnique);

  return resolved;
}

export function computeJournalAttendanceSummary(params: {
  attendanceRecords: AttendanceRecord[];
  allStudents: Student[];
  className: ClassName;
  journalDate: string;
}): JournalAttendanceSummary {
  const classStudents = params.allStudents.filter((s) => s.className === params.className);
  const classStudentIds = new Set(classStudents.map((s) => s.id));
  const matching = params.attendanceRecords.filter(
    (rec) =>
      rec.className === params.className &&
      rec.date === params.journalDate &&
      (classStudentIds.size === 0 || classStudentIds.has(rec.studentId))
  );

  let sick = 0;
  let permission = 0;
  let absent = 0;
  let present = 0;

  matching.forEach((rec) => {
    if (rec.status === 'S') sick += 1;
    else if (rec.status === 'I') permission += 1;
    else if (rec.status === 'A') absent += 1;
    else if (rec.status === 'H') present += 1;
  });

  return {
    sick,
    permission,
    absent,
    present,
    recordedCount: matching.length,
    classTotal: classStudents.length,
    hasAttendanceInput: matching.length > 0,
  };
}

export function formatJournalDateWithDay(dateIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateIso || '').trim());
  if (!match) return dateIso || '-';
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dateObj = new Date(year, month, day);
  if (Number.isNaN(dateObj.getTime())) return dateIso;
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const monthNames = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  return `${dayNames[dateObj.getDay()]}, ${String(day).padStart(2, '0')} ${monthNames[month]} ${year}`;
}

function getRecentWeekdayIsoOffsets(baseIso: string, offsets: number[]): string[] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseIso);
  const baseDate = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  return offsets.map((offset) => {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() - offset);
    if (d.getDay() === 0) d.setDate(d.getDate() - 2);
    else if (d.getDay() === 6) d.setDate(d.getDate() - 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  });
}

/**
 * Deterministic ordering for JurnalKu entries so Excel template imports and
 * rombel copies always preserve their exact row order instead of getting
 * reshuffled alphabetically by manual Hari/Tanggal text or Jumlah JP.
 */
export function compareTeachingJournalOrder(
  a: Pick<TeachingJournalEntry, 'id' | 'createdAtMs' | 'isSampleDraft'>,
  b: Pick<TeachingJournalEntry, 'id' | 'createdAtMs' | 'isSampleDraft'>
): number {
  const sampleDiff = (a.isSampleDraft ? 1 : 0) - (b.isSampleDraft ? 1 : 0);
  if (sampleDiff !== 0) return sampleDiff;

  // Treat pending serverTimestamp() (0) as newest so newly imported rows stay
  // cleanly at the bottom in exact sequential ID order before server ack.
  const aCreated = a.createdAtMs && a.createdAtMs > 0 ? a.createdAtMs : Number.MAX_SAFE_INTEGER;
  const bCreated = b.createdAtMs && b.createdAtMs > 0 ? b.createdAtMs : Number.MAX_SAFE_INTEGER;
  if (aCreated !== bCreated) return aCreated - bCreated;

  const aId = String(a.id || '');
  const bId = String(b.id || '');
  if (aId < bId) return -1;
  if (aId > bId) return 1;
  return 0;
}

export function buildSampleTeachingJournalDrafts(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  subjectFilter?: string;
  teacherName?: string;
}): TeachingJournalEntry[] {
  const fase = getFaseFromClassName(params.className);
  const teacher = params.teacherName || 'Wali Kelas';
  const todayIso = getLocalDateISO();
  const [date1, date2, date3] = getRecentWeekdayIsoOffsets(todayIso, [2, 1, 0]);
  const specificSubject =
    params.subjectFilter && params.subjectFilter !== 'ALL' ? params.subjectFilter.trim() : '';

  const fallbackSubject3 = fase === 'Fase A' ? 'Pendidikan Pancasila' : 'IPAS';

  const makeEntry = (
    idx: number,
    date: string,
    subjectName: string,
    jamKe: string,
    tpNumber: string,
    learningObjective: string,
    activitySummary: string,
    reflectionFollowUp: string
  ): TeachingJournalEntry => ({
    id: `sample_jurnal_${idx}_${slugifyRaporPart(params.className, 'kls')}_${slugifyRaporPart(
      subjectName,
      'mpl'
    )}`,
    schoolId: SCHOOL_ID,
    academicYear: params.academicYear,
    semester: params.semester,
    className: params.className,
    subjectName,
    journalDate: date,
    jamKe,
    tpNumber,
    learningObjective,
    activitySummary,
    reflectionFollowUp,
    teacherName: teacher,
    isSampleDraft: true,
  });

  if (specificSubject) {
    return [
      makeEntry(
        1,
        date1,
        specificSubject,
        '2 JP',
        'TP 1',
        `Memahami konsep dasar dan kosakata kunci pada materi awal ${specificSubject} di ${params.className}.`,
        `Konsep dasar dan istilah penting ${specificSubject} pada konteks kehidupan sehari-hari.`,
        `Observasi keaktifan diskusi kelompok dan penilaian latihan tertulis sederhana.`
      ),
      makeEntry(
        2,
        date2,
        specificSubject,
        '2 JP',
        'TP 2',
        `Menerapkan pemahaman materi ${specificSubject} melalui pemecahan masalah sederhana dalam konteks sehari-hari.`,
        `Penerapan konsep ${specificSubject} melalui studi kasus dan lembar kerja berpasangan.`,
        `Unjuk kerja presentasi hasil LKPD dan rubrik ketepatan penyelesaian soal.`
      ),
      makeEntry(
        3,
        date3,
        specificSubject,
        '2 JP',
        'TP 3',
        `Mengevaluasi ketercapaian tujuan pembelajaran ${specificSubject} melalui asesmen formatif singkat.`,
        `Penguatan dan review materi ${specificSubject} sebagai persiapan evaluasi berkala.`,
        `Tes formatif tertulis (5 soal uraian singkat) dan umpan balik langsung.`
      ),
    ];
  }

  return [
    makeEntry(
      1,
      date1,
      'Bahasa Indonesia',
      '2 JP',
      'TP 1',
      fase === 'Fase A'
        ? 'Membaca dan menulis kata sederhana serta memahami isi teks pendek dengan lafal yang tepat.'
        : 'Mengidentifikasi gagasan pokok dan informasi penting dari teks bacaan nonfiksi dengan tepat.',
      fase === 'Fase A'
        ? 'Membaca kata sederhana dan memahami isi teks bacaan pendek.'
        : 'Gagasan pokok dan kalimat pendukung pada teks bacaan nonfiksi.',
      `Unjuk kerja membaca nyaring dan latihan tertulis mengidentifikasi isi teks.`
    ),
    makeEntry(
      2,
      date2,
      'Matematika',
      '2 JP',
      'TP 2',
      fase === 'Fase A'
        ? 'Melakukan operasi penjumlahan dan pengurangan bilangan cacah menggunakan benda konkret.'
        : 'Menyelesaikan masalah kontekstual yang berkaitan dengan operasi hitung pecahan dan bilangan cacah.',
      fase === 'Fase A'
        ? 'Penjumlahan dan pengurangan bilangan cacah sampai 20.'
        : 'Operasi hitung pecahan dan bilangan cacah dalam soal cerita.',
      `Tes tertulis latihan mandiri dan observasi proses penggunaan alat peraga.`
    ),
    makeEntry(
      3,
      date3,
      fallbackSubject3,
      '2 JP',
      'TP 3',
      fase === 'Fase A'
        ? 'Mengenal aturan di lingkungan sekolah dan menunjukkan sikap tertib serta saling menghargai.'
        : 'Mengamati perubahan wujud benda serta keterkaitannya dengan peristiwa dalam kehidupan sehari-hari.',
      fase === 'Fase A'
        ? 'Aturan dan tata tertib di lingkungan sekolah.'
        : 'Macam-macam perubahan wujud benda (mencair, membeku, menguap).',
      `Penilaian sikap (observasi), tanya jawab lisan, dan lembar pengamatan siswa.`
    ),
  ];
}

export interface DeveloperProfile {
  schoolId: string;
  greeting: string;
  fullName: string;
  educations: string[];
  roleTitle: string;
  institution: string;
  domicile: string;
  visionNote: string;
  phone: string;
  email: string;
  appCreatedDate: string;
  updatedAtMs?: number;
}

export const DEFAULT_DEVELOPER_PROFILE: DeveloperProfile = {
  schoolId: SCHOOL_ID,
  greeting:
    "Alhamdulillahirabbil'alamin, segala puji bagi Tuhan Yang Maha Esa atas rahmat dan karunia-Nya sehingga pengembangan Aplikasi SI-NYIUR (Sistem Informasi Nyiur Melambai) oleh TRISWANTO, S.I.P. dapat terwujud. Inovasi ini menjadi langkah nyata dalam mendorong transformasi digital administrasi sekolah agar lebih tertib, akurat, cepat, dan terintegrasi. Semoga karya ini membawa manfaat luas bagi kemajuan tata kelola pendidikan serta memudahkan seluruh warga sekolah dalam menjalankan tugas sehari-hari.",
  fullName: 'TRISWANTO, S.I.P.',
  educations: ['S1 Ilmu Pemerintahan (S.I.P.)'],
  roleTitle: 'Inisiator & Admin Sistem Aplikasi SI-NYIUR',
  institution: 'SD Negeri 06 Nyiur Melambai',
  domicile: 'Kec. Jawai Selatan, Kab. Sambas, Kalimantan Barat',
  visionNote:
    'Mendorong digitalisasi administrasi sekolah dan pembelajaran Kurikulum Merdeka yang cepat, akurat, tertib, dan terpadu.',
  phone: '-',
  email: ADMIN_EMAIL,
  appCreatedDate: '2026',
};

// ==================== KISISOAL (PENYUSUN KISI-KISI & SOAL) ====================

export const KISI_SOAL_ASSESSMENT_TYPES = [
  'PR',
  'Latihan',
  'Ulangan Harian',
  'Penilaian Tengah Semester',
  'Sumatif Akhir Semester',
] as const;

export type KisiSoalAssessmentType = (typeof KISI_SOAL_ASSESSMENT_TYPES)[number];

export const KISI_SOAL_QUESTION_FORMATS = [
  'Pilihan Ganda',
  'Isian',
  'Essay',
] as const;

export type KisiSoalQuestionFormat = (typeof KISI_SOAL_QUESTION_FORMATS)[number];

export const KISI_SOAL_FORMAT_MODES = [
  'Pilihan Ganda',
  'Isian',
  'Essay',
  'Campuran',
] as const;

export type KisiSoalFormatMode = (typeof KISI_SOAL_FORMAT_MODES)[number];

export const KISI_SOAL_DIFFICULTIES = [
  'Mudah',
  'Sedang',
  'Sulit',
] as const;

export type KisiSoalDifficulty = (typeof KISI_SOAL_DIFFICULTIES)[number];

export const KISI_SOAL_DIFFICULTY_MODES = [
  'Mudah',
  'Sedang',
  'Sulit',
  'Campuran',
] as const;

export type KisiSoalDifficultyMode = (typeof KISI_SOAL_DIFFICULTY_MODES)[number];

export const KISI_SOAL_COGNITIVE_LEVELS = [
  'L1 (C1-C2)',
  'L2 (C3)',
  'L3 (C4-C6)',
] as const;

export interface KisiSoalQuestionItem {
  id: string;
  orderNumber: number;
  learningObjective: string;
  materialTopic: string;
  indicator: string;
  format: KisiSoalQuestionFormat;
  difficulty: KisiSoalDifficulty;
  cognitiveLevel: string;
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  answerKey: string;
  scoringRubric: string;
  scoreWeight: number;
}

export interface KisiSoalPacket {
  id: string;
  schoolId: string;
  title: string;
  assessmentType: KisiSoalAssessmentType;
  formatMode: KisiSoalFormatMode;
  difficultyMode: KisiSoalDifficultyMode;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  subjectName: string;
  learningMaterial: string;
  learningTopics?: string[];
  learningObjective: string;
  durationMinutes: number;
  teacherName: string;
  teacherNip: string;
  items: KisiSoalQuestionItem[];
  createdBy?: string;
  updatedBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export function getSuggestedCognitiveLevel(difficulty: KisiSoalDifficulty): string {
  if (difficulty === 'Mudah') return 'L1 (C1-C2)';
  if (difficulty === 'Sedang') return 'L2 (C3)';
  return 'L3 (C4-C6)';
}

export function getDefaultScoreWeight(format: KisiSoalQuestionFormat): number {
  if (format === 'Pilihan Ganda') return 1;
  if (format === 'Isian') return 2;
  return 5;
}

export function createEmptyKisiSoalItem(params: {
  orderNumber: number;
  format?: KisiSoalQuestionFormat;
  difficulty?: KisiSoalDifficulty;
  materialTopic?: string;
  learningObjective?: string;
}): KisiSoalQuestionItem {
  const format: KisiSoalQuestionFormat = params.format || 'Pilihan Ganda';
  const difficulty: KisiSoalDifficulty = params.difficulty || 'Sedang';
  const suffix = Math.random().toString(36).slice(2, 7);
  return {
    id: `item_${params.orderNumber}_${suffix}`,
    orderNumber: params.orderNumber,
    learningObjective: (params.learningObjective || '').trim().slice(0, 400),
    materialTopic: (params.materialTopic || '').trim().slice(0, 200),
    indicator: '',
    format,
    difficulty,
    cognitiveLevel: getSuggestedCognitiveLevel(difficulty),
    questionText: '',
    optionA: '',
    optionB: '',
    optionC: '',
    optionD: '',
    answerKey: format === 'Pilihan Ganda' ? 'A' : '',
    scoringRubric:
      format === 'Pilihan Ganda'
        ? 'Jawaban benar mendapat skor penuh; jawaban salah/kosong skor 0.'
        : format === 'Isian'
        ? 'Jawaban tepat sesuai kunci mendapat skor penuh; mendekati konsep mendapat setengah skor.'
        : 'Penilaian berdasarkan ketepatan konsep, kelengkapan alasan, dan keruntutan uraian.',
    scoreWeight: getDefaultScoreWeight(format),
  };
}

export function buildStarterKisiSoalItems(params: {
  count: number;
  formatMode: KisiSoalFormatMode;
  difficultyMode: KisiSoalDifficultyMode;
  subjectName: string;
  learningMaterial: string;
  learningTopics?: string[];
  learningObjective: string;
  className: string;
}): KisiSoalQuestionItem[] {
  const safeCount = Math.max(1, Math.min(50, Math.round(params.count) || 5));
  const cleanTopics = Array.isArray(params.learningTopics)
    ? params.learningTopics.map((t) => String(t || '').trim()).filter(Boolean)
    : [];
  const fallbackTopic =
    params.learningMaterial.trim() ||
    cleanTopics[0] ||
    params.subjectName.trim() ||
    'Materi Pembelajaran';
  const topicsPool = cleanTopics.length > 0 ? cleanTopics : [fallbackTopic];

  const resolveFormat = (idx: number): KisiSoalQuestionFormat => {
    if (params.formatMode !== 'Campuran') return params.formatMode;
    const ratio = idx / safeCount;
    if (ratio < 0.6) return 'Pilihan Ganda';
    if (ratio < 0.85) return 'Isian';
    return 'Essay';
  };

  const resolveDifficulty = (idx: number): KisiSoalDifficulty => {
    if (params.difficultyMode !== 'Campuran') return params.difficultyMode;
    const ratio = idx / safeCount;
    if (ratio < 0.35) return 'Mudah';
    if (ratio < 0.75) return 'Sedang';
    return 'Sulit';
  };

  return Array.from({ length: safeCount }, (_, idx) => {
    const orderNumber = idx + 1;
    const format = resolveFormat(idx);
    const difficulty = resolveDifficulty(idx);
    const itemTopic =
      topicsPool[Math.floor((idx * topicsPool.length) / safeCount)] || fallbackTopic;
    const tp =
      params.learningObjective.trim() ||
      `Peserta didik mampu memahami dan menerapkan konsep ${itemTopic} pada mata pelajaran ${params.subjectName || 'SD'} (${params.className}).`;
    const indicatorVerb =
      difficulty === 'Mudah'
        ? 'mengidentifikasi pengertian atau contoh dasar'
        : difficulty === 'Sedang'
        ? 'menerapkan atau menentukan penyelesaian masalah sederhana terkait'
        : 'menganalisis permasalahan kontekstual dan menyimpulkan langkah tepat mengenai';

    const questionText =
      format === 'Pilihan Ganda'
        ? `[Butir PG #${orderNumber} - ${difficulty}] Perhatikan pernyataan mengenai ${itemTopic} berikut. Manakah jawaban yang paling tepat? (Silakan sesuaikan redaksi soal sesuai materi yang diajarkan)`
        : format === 'Isian'
        ? `[Butir Isian #${orderNumber} - ${difficulty}] Tuliskan istilah atau jawaban singkat yang tepat berkaitan dengan ${itemTopic} pada bagian berikut: ..........`
        : `[Butir Essay #${orderNumber} - ${difficulty}] Jelaskan secara runtut pemahaman atau penyelesaian masalahmu mengenai ${itemTopic} beserta alasan/contohnya!`;

    return {
      id: `item_${orderNumber}_${Math.random().toString(36).slice(2, 7)}`,
      orderNumber,
      learningObjective: tp.slice(0, 400),
      materialTopic: itemTopic.slice(0, 200),
      indicator: `Disajikan konteks ${itemTopic}, peserta didik dapat ${indicatorVerb} materi dengan tepat.`.slice(
        0,
        500
      ),
      format,
      difficulty,
      cognitiveLevel: getSuggestedCognitiveLevel(difficulty),
      questionText,
      optionA: format === 'Pilihan Ganda' ? 'Pilihan jawaban A (sesuaikan)' : '',
      optionB: format === 'Pilihan Ganda' ? 'Pilihan jawaban B (sesuaikan)' : '',
      optionC: format === 'Pilihan Ganda' ? 'Pilihan jawaban C (sesuaikan)' : '',
      optionD: format === 'Pilihan Ganda' ? 'Pilihan jawaban D (sesuaikan)' : '',
      answerKey:
        format === 'Pilihan Ganda'
          ? 'A'
          : format === 'Isian'
          ? `Kata kunci jawaban ${itemTopic} (sesuaikan)`
          : `Poin kunci jawaban uraian ${itemTopic}: 1) Konsep utama, 2) Penjelasan/contoh tepat.`,
      scoringRubric:
        format === 'Pilihan Ganda'
          ? 'Skor penuh jika pilihan jawaban benar; skor 0 jika salah.'
          : format === 'Isian'
          ? 'Skor penuh jika jawaban tepat sesuai kunci; skor sebagian jika mendekati.'
          : 'Skor maksimal bila konsep, contoh/langkah penyelesaian, dan simpulan tepat.',
      scoreWeight: getDefaultScoreWeight(format),
    };
  });
}

export function computeKisiSoalSummary(items: KisiSoalQuestionItem[]) {
  let pgCount = 0;
  let isianCount = 0;
  let essayCount = 0;
  let mudahCount = 0;
  let sedangCount = 0;
  let sulitCount = 0;
  let totalScore = 0;

  items.forEach((item) => {
    if (item.format === 'Pilihan Ganda') pgCount += 1;
    else if (item.format === 'Isian') isianCount += 1;
    else essayCount += 1;

    if (item.difficulty === 'Mudah') mudahCount += 1;
    else if (item.difficulty === 'Sedang') sedangCount += 1;
    else sulitCount += 1;

    totalScore += Number.isFinite(item.scoreWeight) ? item.scoreWeight : 1;
  });

  return {
    totalItems: items.length,
    pgCount,
    isianCount,
    essayCount,
    mudahCount,
    sedangCount,
    sulitCount,
    totalScore,
  };
}

export type NilaiKuCalculationMode = 'rata_terisi' | 'bobot_komponen';

export interface NilaiKuTpColumn {
  id: string;
  code: string;
  label: string;
}

export interface NilaiKuFormativeUnit {
  id: string;
  title: string;
  tps: NilaiKuTpColumn[];
}

export interface NilaiKuSummativeUnit {
  id: string;
  title: string;
}

export interface NilaiKuConfig {
  id: string;
  schoolId: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  subjectName: string;
  formativeUnits: NilaiKuFormativeUnit[];
  summativeUnits: NilaiKuSummativeUnit[];
  calculationMode: NilaiKuCalculationMode;
  formativeWeight: number;
  summativeWeight: number;
  kkm?: number;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface NilaiKuFormativeScoreItem {
  unitId: string;
  tpId: string;
  score: number;
}

export interface NilaiKuSummativeScoreItem {
  unitId: string;
  score: number;
}

export interface NilaiKuGradeRecord {
  id: string;
  schoolId: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  subjectName: string;
  studentId: string;
  studentName: string;
  nis: string;
  nisn: string;
  formativeScores: NilaiKuFormativeScoreItem[];
  summativeUnitScores: NilaiKuSummativeScoreItem[];
  stsScore: number | null;
  sasScore: number | null;
  finalScore: number | null;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export function buildNilaiKuConfigId(
  academicYear: string,
  semester: 'Ganjil' | 'Genap',
  className: string,
  subjectName: string
): string {
  return `nkc_${slugifyRaporPart(academicYear, 'ta')}_${semester.toLowerCase()}_${slugifyRaporPart(
    className,
    'kelas'
  )}_${slugifyRaporPart(subjectName, 'mapel')}`.slice(0, 120);
}

export function buildNilaiKuGradeDocId(
  academicYear: string,
  semester: 'Ganjil' | 'Genap',
  className: string,
  subjectName: string,
  studentId: string
): string {
  return `nkg_${slugifyRaporPart(academicYear, 'ta')}_${semester.toLowerCase()}_${slugifyRaporPart(
    className,
    'kelas'
  )}_${slugifyRaporPart(subjectName, 'mapel')}_${slugifyRaporPart(studentId, 'stu')}`.slice(0, 128);
}

export function createDefaultNilaiKuColumns(): {
  formativeUnits: NilaiKuFormativeUnit[];
  summativeUnits: NilaiKuSummativeUnit[];
  calculationMode: NilaiKuCalculationMode;
  formativeWeight: number;
  summativeWeight: number;
} {
  return {
    formativeUnits: [
      {
        id: 'lm_f_1',
        title: 'Lingkup Materi 1',
        tps: [
          {
            id: 'tp_f_1_1',
            code: 'TP 1',
            label: 'Tujuan Pembelajaran 1',
          },
        ],
      },
    ],
    summativeUnits: [
      {
        id: 'lm_s_1',
        title: 'LM 1',
      },
    ],
    calculationMode: 'bobot_komponen',
    formativeWeight: 20,
    summativeWeight: 80,
  };
}

function roundScore2(num: number): number {
  return Math.round(num * 100) / 100;
}

export function formatNilaiKuScore(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) return '-';
  const rounded = roundScore2(score);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
}

export function computeNilaiKuSummary(params: {
  formativeUnits: NilaiKuFormativeUnit[];
  summativeUnits: NilaiKuSummativeUnit[];
  formativeScores: NilaiKuFormativeScoreItem[];
  summativeUnitScores: NilaiKuSummativeScoreItem[];
  stsScore?: number | null;
  sasScore: number | null;
  calculationMode: NilaiKuCalculationMode;
  formativeWeight: number;
  summativeWeight: number;
}): {
  avgFormative: number | null;
  avgSummativeLm: number | null;
  avgSummative: number | null;
  finalScore: number | null;
  filledCount: number;
} {
  const validTpKeys = new Set<string>();
  params.formativeUnits.forEach((u) => {
    u.tps.forEach((tp) => validTpKeys.add(`${u.id}::${tp.id}`));
  });
  const validSumUnitIds = new Set(params.summativeUnits.map((u) => u.id));

  const formativeVals: number[] = [];
  params.formativeScores.forEach((item) => {
    if (
      validTpKeys.has(`${item.unitId}::${item.tpId}`) &&
      typeof item.score === 'number' &&
      Number.isFinite(item.score)
    ) {
      formativeVals.push(Math.max(0, Math.min(100, item.score)));
    }
  });

  const summativeLmVals: number[] = [];
  params.summativeUnitScores.forEach((item) => {
    if (
      validSumUnitIds.has(item.unitId) &&
      typeof item.score === 'number' &&
      Number.isFinite(item.score)
    ) {
      summativeLmVals.push(Math.max(0, Math.min(100, item.score)));
    }
  });

  const sasVal =
    typeof params.sasScore === 'number' && Number.isFinite(params.sasScore)
      ? Math.max(0, Math.min(100, params.sasScore))
      : null;

  const avgFormative =
    formativeVals.length > 0
      ? roundScore2(formativeVals.reduce((s, v) => s + v, 0) / formativeVals.length)
      : null;
  const avgSummativeLm =
    summativeLmVals.length > 0
      ? roundScore2(summativeLmVals.reduce((s, v) => s + v, 0) / summativeLmVals.length)
      : null;

  // Individual Sumatif Lingkup Materi scores only average into avgSummativeLm;
  // avgSummative combines Rata² Sumatif Lingkup Materi with SAS (not raw per-LM scores).
  const summativeComponentVals: number[] = [];
  if (avgSummativeLm !== null) summativeComponentVals.push(avgSummativeLm);
  if (sasVal !== null) summativeComponentVals.push(sasVal);

  const avgSummative =
    summativeComponentVals.length > 0
      ? roundScore2(
          summativeComponentVals.reduce((s, v) => s + v, 0) / summativeComponentVals.length
        )
      : null;

  const filledCount = formativeVals.length + summativeLmVals.length + (sasVal !== null ? 1 : 0);
  if (filledCount === 0) {
    return {
      avgFormative: null,
      avgSummativeLm: null,
      avgSummative: null,
      finalScore: null,
      filledCount: 0,
    };
  }

  // Fixed exact final grade formula:
  // (Rata² Formatif × 0,2) + (Rata² Sumatif Lingkup Materi × 0,3) + (SAS × 0,5)
  const finalScore = roundScore2(
    (avgFormative ?? 0) * 0.2 + (avgSummativeLm ?? 0) * 0.3 + (sasVal ?? 0) * 0.5
  );

  return {
    avgFormative,
    avgSummativeLm,
    avgSummative,
    finalScore,
    filledCount,
  };
}

export type SupervisionPredicate =
  | '-'
  | 'Sangat Baik (A)'
  | 'Baik (B)'
  | 'Cukup (C)'
  | 'Perlu Pembinaan (D)';

export interface SupervisionIndicatorItem {
  index: number; // 0..14
  number: number; // 1..15
  label: string;
}

export interface SupervisionSectionGroup {
  code: 'A' | 'B' | 'C' | 'D';
  title: string;
  items: SupervisionIndicatorItem[];
}

export const SUPERVISION_SCORE_GUIDE = [
  { score: 4, label: 'Sangat Baik', description: 'Lengkap & Sangat Efektif' },
  { score: 3, label: 'Baik', description: 'Sesuai Rencana & Efektif' },
  { score: 2, label: 'Cukup', description: 'Perlu Perbaikan' },
  { score: 1, label: 'Kurang', description: 'Tidak Terlaksana' },
] as const;

export const SUPERVISION_SECTIONS: ReadonlyArray<SupervisionSectionGroup> = [
  {
    code: 'A',
    title: 'PERENCANAAN PEMBELAJARAN (PRA-OBSERVASI)',
    items: [
      {
        index: 0,
        number: 1,
        label: 'Kesesuaian tujuan pembelajaran (TP/ATP) dengan capaian pembelajaran (CP)',
      },
      {
        index: 1,
        number: 2,
        label: 'Kelengkapan komponen Modul Ajar / RPP (langkah kegiatan, asesmen, alokasi waktu)',
      },
      {
        index: 2,
        number: 3,
        label: 'Kesiapan bahan ajar, media pembelajaran, dan LKPD sesuai kebutuhan siswa',
      },
      {
        index: 3,
        number: 4,
        label: 'Rencana pembelajaran terdiferensiasi (memperhatikan keragaman kemampuan siswa)',
      },
    ],
  },
  {
    code: 'B',
    title: 'PELAKSANAAN PEMBELAJARAN (OBSERVASI KELAS)',
    items: [
      {
        index: 4,
        number: 5,
        label: 'Pendahuluan: Melakukan apersepsi, motivasi, pertanyaan pemantik, dan menyampaikan tujuan belajar',
      },
      {
        index: 5,
        number: 6,
        label: 'Penguasaan Materi: Menyampaikan konsep secara akurat, jelas, dan kontekstual',
      },
      {
        index: 6,
        number: 7,
        label: 'Strategi & Keaktifan: Mendorong siswa aktif bertanya, berdiskusi, dan bereksplorasi',
      },
      {
        index: 7,
        number: 8,
        label: 'Pemanfaatan Media: Menggunakan media/alat peraga/teknologi secara efektif',
      },
      {
        index: 8,
        number: 9,
        label: 'Pengelolaan Kelas: Menjaga iklim belajar yang aman, nyaman, tertib, dan manajemen waktu yang baik',
      },
      {
        index: 9,
        number: 10,
        label: 'Penutup: Membimbing siswa menyimpulkan materi, melakukan refleksi, dan memberi info pertemuan berikutnya',
      },
    ],
  },
  {
    code: 'C',
    title: 'ASESMEN & TINDAK LANJUT',
    items: [
      {
        index: 10,
        number: 11,
        label: 'Melaksanakan asesmen formatif selama proses KBM dan memberikan umpan balik',
      },
      {
        index: 11,
        number: 12,
        label: 'Kesesuaian instrumen penilaian (soal/rubrik) dengan tujuan pembelajaran',
      },
      {
        index: 12,
        number: 13,
        label: 'Kelengkapan dokumen daftar nilai, analisis hasil belajar, serta program remedial/pengayaan',
      },
    ],
  },
  {
    code: 'D',
    title: 'SIKAP PROFESIONAL & REFLEKSI',
    items: [
      {
        index: 13,
        number: 14,
        label: 'Kedisiplinan waktu serta keteladanan sikap/bahasa di hadapan peserta didik',
      },
      {
        index: 14,
        number: 15,
        label: 'Keterbukaan dalam melakukan refleksi diri dan menerima masukan saat diskusi pasca-observasi',
      },
    ],
  },
];

export const SUPERVISION_INDICATOR_COUNT = 15;
export const SUPERVISION_MAX_TOTAL_SCORE = 60;

export function computeSupervisionSummary(scores: number[]): {
  totalScore: number;
  finalScore: number;
  predicate: SupervisionPredicate;
  scoredCount: number;
} {
  let totalScore = 0;
  let scoredCount = 0;
  for (let i = 0; i < SUPERVISION_INDICATOR_COUNT; i++) {
    const raw = Number(scores[i]);
    const val = Number.isInteger(raw) && raw >= 1 && raw <= 4 ? raw : 0;
    if (val > 0) scoredCount++;
    totalScore += val;
  }
  const finalScore = Math.round(((totalScore / SUPERVISION_MAX_TOTAL_SCORE) * 100) * 10) / 10;
  let predicate: SupervisionPredicate = '-';
  if (scoredCount > 0 && totalScore > 0) {
    if (finalScore >= 91) predicate = 'Sangat Baik (A)';
    else if (finalScore >= 81) predicate = 'Baik (B)';
    else if (finalScore >= 71) predicate = 'Cukup (C)';
    else predicate = 'Perlu Pembinaan (D)';
  }
  return { totalScore, finalScore, predicate, scoredCount };
}

export interface AcademicSupervisionItem {
  id: string;
  schoolId: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  teacherName: string;
  teacherEmail?: string;
  teacherNip: string;
  classAndSubject: string;
  supervisionDate: string;
  topicMaterial: string;
  scores: number[]; // length 15, each 0..4
  notes: string[]; // length 15
  totalScore: number;
  finalScore: number;
  predicate: SupervisionPredicate;
  rtlStrengths: string[]; // length 3
  rtlImprovements: string[]; // length 3
  rtlFollowUps: string[]; // length 3
  mainFollowUp: string;
  principalName: string;
  principalNip: string;
  supervisorName: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export const MEETING_CATEGORIES = [
  'Rapat Guru',
  'Rapat Komite / Wali Murid',
  'Bimtek / Workshop',
  'KKG / Pelatihan',
  'Koordinasi / Briefing',
  'Pertemuan Lainnya',
] as const;

export type MeetingCategory = (typeof MEETING_CATEGORIES)[number];

export type MeetingStatus = 'Draf' | 'Final';

export interface MeetingFollowUpItem {
  task: string;
  pic: string;
  dueDate: string;
  done: boolean;
}

export interface MeetingMinutesItem {
  id: string;
  schoolId: string;
  category: MeetingCategory;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  meetingNumber: string;
  title: string;
  meetingDate: string;
  startTime: string;
  endTime: string;
  location: string;
  chairperson: string;
  notetakerName: string;
  participants: string;
  participantCount: number;
  agenda: string;
  discussionSummary: string;
  decisions: string;
  followUps: MeetingFollowUpItem[];
  status: MeetingStatus;
  principalName: string;
  principalNip: string;
  createdBy?: string;
  createdAtMs?: number;
  updatedBy?: string;
  updatedAtMs?: number;
}
