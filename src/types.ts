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
export const SCHOOL_LOGO_URL = '/assets/aistudio/logo_baru_sd_2_e4a73bd9.png';
export const LOGIN_SCHOOL_LOGO_URL = '/assets/aistudio/LOGO_SEKOLAH_VERSI_3_730b6b19.png';
export const TUT_WURI_LOGO_URL = '/assets/aistudio/Logo-Tut-Wuri-Handayani-PNG-Warna_89d0e38f.png';
export const PEMDA_SAMBAS_LOGO_URL = '/assets/aistudio/LOGO-KABUPATEN-SAMBAS_c319ab6e.png';
export const APP_LOGO_URL = '/logo-sinyiur.png';
export const APP_VERSION = '2.1.1';
export const DEVELOPER_PHOTO_URL = '/assets/aistudio/11111111111111_2b5757cb.png';
export const SCHOOL_VISION_IMAGE_URL = '/assets/aistudio/WhatsApp_Image_2026-11-06_at_10.44.17_e048538d.jpeg';
export const CLOUDFLARE_DASHBOARD_URL = 'https://dash.cloudflare.com/';
export const SI_NYIUR_WEB_URL = 'https://si-nyiur.triswanto641.workers.dev/';
export const NETLIFY_PROJECT_URL = CLOUDFLARE_DASHBOARD_URL;

export type AppTab = 'home' | 'announcements' | 'ptk' | 'master-students' | 'daily' | 'recap' | 'students' | 'settings' | 'homeroom' | 'cases' | 'model8355' | 'schedules' | 'sarpras' | 'letters' | 'documentation' | 'library-circulation' | 'library-books' | 'library-assets' | 'modulku' | 'raporku' | 'custom';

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
  studentsLabel: 'Data Siswa',
  showVisiMisi: true,
  showDeveloperBanner: true,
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
  logoSekolah?: string;
  ttdKepsek?: string;
  ttdKepsekScale?: number;
  ttdKepsekOffsetY?: number;
  classList?: ClassName[];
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

export type StaffSpecialRole = 'none' | 'kepala_sekolah' | 'pustakawan';

export interface StaffRoleEntry {
  id: string;
  schoolId: string;
  email: string;
  roleType: StaffSpecialRole;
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
  const lower = String(raw ?? '').trim().toLowerCase();
  if (!lower) return 'none';
  if (lower.includes('pustakawan') || lower.includes('perpustakaan')) {
    return 'pustakawan';
  }
  if (lower.includes('kepala sekolah') || lower.includes('kepsek')) {
    return 'kepala_sekolah';
  }
  return 'none';
}

export function resolveAccountSpecialRole(params: {
  email?: string;
  teacherName?: string;
  notes?: string;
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
        if (fromPos !== 'none') return fromPos;
      }
    }

    const principalClean = String(params.settings?.principalName ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
    if (principalClean && principalClean === cleanName) {
      return 'kepala_sekolah';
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
  | 'catatan';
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
  createdBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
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

export interface InputCatatanWaliKelas {
  namaSiswa: string;
  nilaiMapel: { nama: string; nilai: number }[];
  kktp: number; // KKM default, misal 75
  sakit: number;
  izin: number;
  alpha: number;
  totalHariEfektif: number; // misal 110 hari dalam 1 semester
  prestasi: string[]; // daftar prestasi jika ada
}

export function generateCatatanWaliKelas(data: InputCatatanWaliKelas): string {
  const {
    namaSiswa,
    nilaiMapel,
    kktp,
    sakit,
    izin,
    alpha,
    totalHariEfektif,
    prestasi,
  } = data;

  const cleanName = namaSiswa.trim() || 'Peserta didik';
  const validGrades = nilaiMapel.filter(
    (m) => m.nama.trim().length > 0 && Number.isFinite(m.nilai)
  );

  // 1. Analisis Akademik
  let catatanAkademik = '';
  if (validGrades.length === 0) {
    catatanAkademik = `${cleanName} diharapkan terus meningkatkan motivasi belajar serta ketekunan dalam menyelesaikan seluruh tugas pembelajaran di kelas.`;
  } else {
    const totalNilai = validGrades.reduce((sum, m) => sum + m.nilai, 0);
    const rataRata = totalNilai / validGrades.length;
    const sorted = [...validGrades].sort((a, b) => b.nilai - a.nilai);
    const mapelTertinggi = sorted[0];
    const mapelTerendah = sorted[sorted.length - 1];
    const mapelRemedial = validGrades.filter((m) => m.nilai < kktp);

    if (rataRata >= 88 && mapelRemedial.length === 0) {
      catatanAkademik = `${cleanName} menunjukkan capaian belajar yang sangat baik (rata-rata ${rataRata.toFixed(1)}), khususnya pada mata pelajaran ${mapelTertinggi.nama}. Pertahankan semangat belajarnya.`;
    } else if (mapelRemedial.length === 0) {
      catatanAkademik =
        mapelTertinggi.nama !== mapelTerendah.nama
          ? `${cleanName} telah menuntaskan seluruh mata pelajaran dengan baik (rata-rata ${rataRata.toFixed(1)}), unggul pada ${mapelTertinggi.nama} serta tetap jaga konsistensi pada ${mapelTerendah.nama}.`
          : `${cleanName} telah menuntaskan seluruh mata pelajaran dengan baik (rata-rata ${rataRata.toFixed(1)}). Pertahankan semangat dan ketekunan belajarnya.`;
    } else {
      const daftarKurang = formatIndonesianPhraseList(mapelRemedial.map((m) => m.nama));
      catatanAkademik = `${cleanName} memperoleh rata-rata ${rataRata.toFixed(1)} dan masih memerlukan bimbingan tambahan pada mata pelajaran ${daftarKurang}.`;
    }
  }

  // 2. Analisis Kehadiran
  const safeSakit = Math.max(0, Math.round(sakit));
  const safeIzin = Math.max(0, Math.round(izin));
  const safeAlpha = Math.max(0, Math.round(alpha));
  const safeEffective = totalHariEfektif > 0 ? totalHariEfektif : 110;
  const totalAbsen = safeSakit + safeIzin + safeAlpha;
  const persenHadir = Math.max(
    0,
    Math.min(100, ((safeEffective - totalAbsen) / safeEffective) * 100)
  );

  let catatanKehadiran = '';
  if (safeAlpha === 0 && safeSakit + safeIzin <= 2) {
    catatanKehadiran = `Kedisiplinan dan tingkat kehadirannya di sekolah sangat baik (${persenHadir.toFixed(0)}%).`;
  } else if (safeAlpha > 2) {
    catatanKehadiran = `Perlu perhatian lebih terhadap kedisiplinan kehadiran karena tercatat ${safeAlpha} hari tanpa keterangan (alpa).`;
  } else {
    catatanKehadiran = `Kehadiran tercatat sebesar ${persenHadir.toFixed(0)}% (Sakit: ${safeSakit}, Izin: ${safeIzin}, Alpa: ${safeAlpha}).`;
  }

  // 3. Analisis Prestasi & Motivasi Penutup
  const prestasiValid = prestasi
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p !== '-');
  let catatanPrestasi = '';
  if (prestasiValid.length > 0) {
    catatanPrestasi = `Apresiasi atas prestasi yang diraih, yaitu ${formatIndonesianPhraseList(prestasiValid)}. Terus tingkatkan potensi diri di semester berikutnya.`;
  } else {
    catatanPrestasi = `Terus kembangkan sikap positif, kemandirian, dan rasa percaya diri di semester berikutnya.`;
  }

  return `${catatanAkademik} ${catatanKehadiran} ${catatanPrestasi}`.trim();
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

export type StatusDimensi = 'netral' | 'hijau' | 'kuning';

export interface ItemDimensi {
  nama: string;
  status: StatusDimensi;
}

export interface KokurikulerClassActivityRef {
  activityId: string;
  activityName: string;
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

export interface KokurikulerActivityAssessment {
  activityId: string;
  activityName: string;
  strengthenedDimensions: string[];
  needsStrengtheningDimensions: string[];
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
  ).slice(0, 32)}`.slice(0, 120);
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

export function gabungDaftar(items: string[]): string {
  return formatIndonesianPhraseList(items);
}

export function susunDeskripsiKokurikuler(params: {
  namaMurid: string;
  kegiatanTerpilih: string[];
  dimensiList: ItemDimensi[];
}): string {
  const { namaMurid, kegiatanTerpilih, dimensiList } = params;
  const cleanName = namaMurid.trim() || 'Peserta didik';
  const kegiatanUnik = Array.from(
    new Set(kegiatanTerpilih.map((k) => k.trim()).filter(Boolean))
  );

  const sudahBaik = Array.from(
    new Set(
      dimensiList
        .filter((d) => d.status === 'hijau')
        .map((d) => d.nama.trim())
        .filter(Boolean)
    )
  );
  const perluBimbingan = Array.from(
    new Set(
      dimensiList
        .filter((d) => d.status === 'kuning')
        .map((d) => d.nama.trim())
        .filter(Boolean)
    )
  );

  const teksKegiatan =
    kegiatanUnik.length > 0
      ? gabungDaftar(kegiatanUnik)
      : 'kegiatan kokurikuler kelas pada semester ini';
  const pembuka = `${cleanName} aktif mengikuti rangkaian kegiatan kokurikuler ${teksKegiatan} sepanjang semester ini dengan antusias.`;

  const bagianDimensi: string[] = [];
  if (sudahBaik.length > 0) {
    bagianDimensi.push(
      `Melalui seluruh kegiatan tersebut, ia menunjukkan perkembangan yang sangat baik pada dimensi ${gabungDaftar(sudahBaik)}.`
    );
  }
  if (perluBimbingan.length > 0) {
    bagianDimensi.push(
      `Adapun penguatan serta pendampingan berkelanjutan masih terus didorong pada aspek ${gabungDaftar(perluBimbingan)}.`
    );
  }
  if (sudahBaik.length === 0 && perluBimbingan.length === 0) {
    bagianDimensi.push(
      'Ia berpartisipasi cukup baik dan konsisten dalam setiap tahapan kegiatan pembelajaran kokurikuler bersama teman sekelasnya.'
    );
  }

  return `${pembuka} ${bagianDimensi.join(' ')}`.replace(/\s{2,}/g, ' ').trim();
}

export function composeKokurikulerNarrative(params: {
  studentName?: string;
  activityName: string;
  strengthenedDimensions: string[];
  needsStrengtheningDimensions: string[];
  activities?: Array<{
    activityName: string;
    strengthenedDimensions: string[];
    needsStrengtheningDimensions: string[];
  }>;
}): string {
  const activeList = Array.isArray(params.activities) ? params.activities : [];
  if (activeList.length > 0) {
    const kegiatanTerpilih = activeList
      .map((a) => a.activityName.trim())
      .filter(Boolean);
    const statusMap = new Map<string, StatusDimensi>();
    for (const act of activeList) {
      for (const dim of act.strengthenedDimensions) {
        const clean = dim.trim();
        if (clean && statusMap.get(clean) !== 'kuning') {
          statusMap.set(clean, 'hijau');
        }
      }
      for (const dim of act.needsStrengtheningDimensions) {
        const clean = dim.trim();
        if (clean) {
          statusMap.set(clean, 'kuning');
        }
      }
    }
    // Preserve overall strengthened dimensions even if another activity flagged another dimension
    const dimensiList: ItemDimensi[] = Array.from(statusMap.entries()).map(([nama, status]) => ({
      nama,
      status,
    }));
    // Include any top-level strengthened/needs not captured above
    for (const dim of params.strengthenedDimensions) {
      const clean = dim.trim();
      if (clean && !dimensiList.some((d) => d.nama === clean)) {
        dimensiList.push({ nama: clean, status: 'hijau' });
      }
    }
    for (const dim of params.needsStrengtheningDimensions) {
      const clean = dim.trim();
      if (clean && !dimensiList.some((d) => d.nama === clean)) {
        dimensiList.push({ nama: clean, status: 'kuning' });
      }
    }
    return susunDeskripsiKokurikuler({
      namaMurid: params.studentName?.trim() || 'Peserta didik',
      kegiatanTerpilih,
      dimensiList,
    });
  }

  const singleDimMap = new Map<string, StatusDimensi>();
  for (const dim of params.strengthenedDimensions) {
    const clean = dim.trim();
    if (clean) singleDimMap.set(clean, 'hijau');
  }
  for (const dim of params.needsStrengtheningDimensions) {
    const clean = dim.trim();
    if (clean) singleDimMap.set(clean, 'kuning');
  }
  return susunDeskripsiKokurikuler({
    namaMurid: params.studentName?.trim() || 'Peserta didik',
    kegiatanTerpilih: params.activityName.trim() ? [params.activityName.trim()] : [],
    dimensiList: Array.from(singleDimMap.entries()).map(([nama, status]) => ({
      nama,
      status,
    })),
  });
}


