import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Armchair,
  ArrowLeftRight,
  Award,
  BarChart3,
  BookCopy,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  Boxes,
  Briefcase,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Database,
  ExternalLink,
  FileCheck2,
  FilePenLine,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  GraduationCap,
  Home,
  IdCard,
  Layers,
  Library,
  LogOut,
  Mail,
  Maximize2,
  Megaphone,
  Minimize2,
  NotebookPen,
  PanelLeft,
  Settings,
  X,
} from 'lucide-react';
import { HomeView } from './components/HomeView';
import type { LibrarySubTab } from './components/LibraryView';
import { LiveClock } from './components/LiveClock';
import { LoginScreen } from './components/LoginScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PrintProvider } from './components/PrintProvider';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useToast } from './components/Toast';
import { performHardAutoRefresh } from './utils/autoRefresh';
import {
  loadCachedDeveloperProfile,
  normalizeDeveloperProfile,
  saveCachedDeveloperProfile,
} from './utils/developerProfile';
import { lazyWithRetry } from './utils/lazyWithRetry';

const AdministrasiSuratView = lazyWithRetry(() =>
  import('./components/AdministrasiSuratView').then((m) => ({ default: m.AdministrasiSuratView }))
);
const GeneratorSuratView = lazyWithRetry(() =>
  import('./components/GeneratorSuratView').then((m) => ({ default: m.GeneratorSuratView }))
);
const AnnouncementsView = lazyWithRetry(() =>
  import('./components/AnnouncementsView').then((m) => ({ default: m.AnnouncementsView }))
);
const CustomMenuView = lazyWithRetry(() =>
  import('./components/CustomMenuView').then((m) => ({ default: m.CustomMenuView }))
);
const DailyAttendanceView = lazyWithRetry(() =>
  import('./components/DailyAttendanceView').then((m) => ({ default: m.DailyAttendanceView }))
);
const DocumentationArchiveView = lazyWithRetry(() =>
  import('./components/DocumentationArchiveView').then((m) => ({
    default: m.DocumentationArchiveView,
  }))
);
const HomeroomSettingsView = lazyWithRetry(() =>
  import('./components/HomeroomSettingsView').then((m) => ({ default: m.HomeroomSettingsView }))
);
const JurnalKuView = lazyWithRetry(() =>
  import('./components/JurnalKuView').then((m) => ({ default: m.JurnalKuView }))
);
const KisiSoalView = lazyWithRetry(() =>
  import('./components/KisiSoalView').then((m) => ({ default: m.KisiSoalView }))
);
const LessonSchedulesView = lazyWithRetry(() =>
  import('./components/LessonSchedulesView').then((m) => ({ default: m.LessonSchedulesView }))
);
const LibraryView = lazyWithRetry(() =>
  import('./components/LibraryView').then((m) => ({ default: m.LibraryView }))
);
const MasterPtkView = lazyWithRetry(() =>
  import('./components/MasterPtkView').then((m) => ({ default: m.MasterPtkView }))
);
const MasterStudentsView = lazyWithRetry(() =>
  import('./components/MasterStudentsView').then((m) => ({ default: m.MasterStudentsView }))
);
const MeetingMinutesView = lazyWithRetry(() =>
  import('./components/MeetingMinutesView').then((m) => ({ default: m.MeetingMinutesView }))
);
const Model8355View = lazyWithRetry(() =>
  import('./components/Model8355View').then((m) => ({ default: m.Model8355View }))
);
const KartuNisn = lazyWithRetry(() =>
  import('./components/KartuNisn').then((m) => ({ default: m.KartuNisn }))
);
const ModulKuView = lazyWithRetry(() =>
  import('./components/ModulKuView').then((m) => ({ default: m.ModulKuView }))
);
const NilaiKuView = lazyWithRetry(() =>
  import('./components/NilaiKuView').then((m) => ({ default: m.NilaiKuView }))
);
const RaporKuView = lazyWithRetry(() =>
  import('./components/RaporKuView').then((m) => ({ default: m.RaporKuView }))
);
const RecapView = lazyWithRetry(() =>
  import('./components/RecapView').then((m) => ({ default: m.RecapView }))
);
const SarprasView = lazyWithRetry(() =>
  import('./components/SarprasView').then((m) => ({ default: m.SarprasView }))
);
const SettingsView = lazyWithRetry(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const StudentCasesView = lazyWithRetry(() =>
  import('./components/StudentCasesView').then((m) => ({ default: m.StudentCasesView }))
);
const SemesterRecapView = lazyWithRetry(() =>
  import('./components/SemesterRecapView').then((m) => ({ default: m.SemesterRecapView }))
);
const SupervisiAkademikView = lazyWithRetry(() =>
  import('./components/SupervisiAkademikView').then((m) => ({ default: m.SupervisiAkademikView }))
);
import {
  auth,
  db,
  firebaseConfig,
  FIRESTORE_DATABASE_ID,
  googleProvider,
  handleFirestoreError,
  isFirestoreQuotaExceededError,
  isTransientFirestoreOfflineError,
  OperationType,
} from './firebase';
import {
  ensureUserProfile,
  listMeetingMinutesOnceFromFirestore,
  saveDeveloperProfileInFirestore,
  syncStaffRolesBatchInFirestore,
} from './services/firestoreService';
import {
  isSupabaseFallbackActive,
  onSupabaseFallbackChange,
  resilientGetDoc,
  resilientGetDocs,
  subscribeFirestoreDoc,
  subscribeFirestoreQuery,
} from './services/resilientFirestore';
import {
  getSupabasePermissionDeniedReason,
  isSupabasePermissionError,
  onSupabasePermissionDenied,
} from './services/supabaseBackup';
import {
  APP_LOGO_URL,
  buildAvailableClassList,
  CLASS_LIST,
  CLOUDFLARE_DASHBOARD_URL,
  computeSupervisionSummary,
  DEFAULT_APP_CONFIG,
  DEFAULT_DEVELOPER_PROFILE,
  DEFAULT_SCHOOL_SETTINGS,
  DOCUMENTATION_CATEGORIES,
  getLocalDateISO,
  isBootstrappedAdminEmail,
  isSupervisionAuthorizedRole,
  LETTER_TYPES,
  LIBRARY_CONDITION_OPTIONS,
  normalizeClassLabel,
  parseAssignedClassFromNotes,
  RAPOR_FASE_OPTIONS,
  resolveAccountSpecialRole,
  SARPRAS_ROOMS,
  SARPRAS_SPECIAL_ROOMS,
  SCHEDULE_DAYS,
  SCHOOL_ID,
  SENI_BRANCH_OPTIONS,
  SI_NYIUR_WEB_URL,
  splitAppBrandName,
  SUPERVISION_INDICATOR_COUNT,
  type AcademicSupervisionItem,
  type AnnouncementItem,
  type AppConfig,
  type AppTab,
  type AttendanceRecord,
  type AttendanceStatus,
  type ClassName,
  type CustomMenuItem,
  type DeveloperProfile,
  type DocumentationCategory,
  type HolidayItem,
  type HomeroomTeacher,
  type HomeShortcutIconName,
  type HomeShortcutItem,
  type HomeShortcutTheme,
  type KisiSoalAssessmentType,
  type KisiSoalDifficulty,
  type KisiSoalDifficultyMode,
  type KisiSoalFormatMode,
  type KisiSoalPacket,
  type KisiSoalQuestionFormat,
  type KisiSoalQuestionItem,
  type KokurikulerActivity,
  type KokurikulerActivityAssessment,
  type KokurikulerClassActivityRef,
  type KokurikulerClassConfig,
  type KokurikulerStudentRecord,
  type LessonScheduleItem,
  type LetterType,
  type LibraryAssetItem,
  type LibraryBookItem,
  type LibraryCondition,
  type LibraryLoanItem,
  type MeetingMinutesItem,
  type Model8355Entry,
  type ModulArchiveItem,
  type NilaiKuCalculationMode,
  type NilaiKuConfig,
  type NilaiKuFormativeScoreItem,
  type NilaiKuFormativeUnit,
  type NilaiKuGradeRecord,
  type NilaiKuSummativeScoreItem,
  type NilaiKuSummativeUnit,
  type PromotionOutcome,
  type PromotionRecord,
  type RaporEkskulItem,
  type RaporFase,
  type RaporGradeRecord,
  type RaporStudentSupplement,
  type RaporTpConfig,
  type RaporTpItem,
  type SarprasAssetItem,
  type SarprasRoom,
  type ScheduleDay,
  type SchoolDocumentation,
  type SchoolLetter,
  type SchoolSettings,
  type SeniBranch,
  type StaffRoleEntry,
  type StaffSpecialRole,
  type Student,
  type StudentCase,
  type TeacherAccountItem,
  type TeacherItem,
  type TeachingJournalEntry,
  type UserProfile,
} from './types';

function readSeenAnnouncementMs(uid: string): number {
  try {
    const raw = localStorage.getItem(`si_nyiur_ann_seen_${uid}`);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveSeenAnnouncementMs(uid: string, ts: number): void {
  try {
    localStorage.setItem(`si_nyiur_ann_seen_${uid}`, String(ts));
  } catch {
    // Ignore storage errors in restricted iframes
  }
}

const IDLE_TIMEOUT_MS = 20 * 60 * 1000; // 20 menit tidak aktif -> keluar otomatis
const ACTIVITY_MEMORY_THROTTLE_MS = 3 * 1000;
const ACTIVITY_PERSIST_THROTTLE_MS = 15 * 1000;
const IDLE_CHECK_INTERVAL_MS = 15 * 1000;

function getLastActivityStorageKey(uid: string): string {
  return `sinyiur_last_activity_${uid}`;
}

function readLastActivityMs(uid: string): number {
  try {
    const raw = localStorage.getItem(getLastActivityStorageKey(uid));
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeLastActivityMs(uid: string, ts: number): void {
  try {
    localStorage.setItem(getLastActivityStorageKey(uid), String(ts));
  } catch {
    // Ignore storage errors in restricted iframes
  }
}

function clearLastActivityMs(uid?: string | null): void {
  if (!uid) return;
  try {
    localStorage.removeItem(getLastActivityStorageKey(uid));
  } catch {
    // Ignore storage errors in restricted iframes
  }
}

interface CachedVerifiedSession {
  uid: string;
  email: string;
  grantedExplicitAdmin: boolean;
  teacherName: string;
  verifiedAt: number;
}

function getVerifiedSessionStorageKey(uid: string): string {
  return `sinyiur_verified_session_${uid}`;
}

function readCachedVerifiedSession(uid: string, emailLower: string): CachedVerifiedSession | null {
  try {
    const raw = localStorage.getItem(getVerifiedSessionStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedVerifiedSession>;
    if (
      parsed &&
      parsed.uid === uid &&
      typeof parsed.email === 'string' &&
      parsed.email.trim().toLowerCase() === emailLower
    ) {
      return {
        uid,
        email: emailLower,
        grantedExplicitAdmin: Boolean(parsed.grantedExplicitAdmin),
        teacherName: typeof parsed.teacherName === 'string' ? parsed.teacherName : '',
        verifiedAt: typeof parsed.verifiedAt === 'number' ? parsed.verifiedAt : 0,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedVerifiedSession(session: CachedVerifiedSession): void {
  try {
    localStorage.setItem(getVerifiedSessionStorageKey(session.uid), JSON.stringify(session));
  } catch {
    // Ignore storage errors in restricted iframes
  }
}

function clearCachedVerifiedSession(uid?: string | null): void {
  if (!uid) return;
  try {
    localStorage.removeItem(getVerifiedSessionStorageKey(uid));
  } catch {
    // Ignore storage errors in restricted iframes
  }
}

function useGraceActive(active: boolean, graceMs: number): boolean {
  const [engaged, setEngaged] = useState<boolean>(active);

  useEffect(() => {
    if (active) {
      setEngaged(true);
      return;
    }
    const timerId = window.setTimeout(() => {
      setEngaged(false);
    }, graceMs);
    return () => window.clearTimeout(timerId);
  }, [active, graceMs]);

  return engaged;
}

export default function App() {
  const { showToast } = useToast();
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  // Auth State
  const [authReady, setAuthReady] = useState(false);
  const [authVerificationLoading, setAuthVerificationLoading] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [verifiedTeacherName, setVerifiedTeacherName] = useState<string>('');
  const [welcomeBannerDismissed, setWelcomeBannerDismissed] = useState(false);
  const authCheckSeqRef = useRef(0);
  const justLoggedInRef = useRef(false);
  const lastActivityAtRef = useRef<number>(Date.now());
  const idleLogoutInFlightRef = useRef(false);

  // Navigation & UI State
  const [activeClass, setActiveClass] = useState<ClassName>(CLASS_LIST[0]);
  const [activeSarprasRoom, setActiveSarprasRoom] = useState<SarprasRoom>(SARPRAS_ROOMS[0]);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [activeCustomMenuId, setActiveCustomMenuId] = useState<string | null>(null);
  const [isPageVisible, setIsPageVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVis = () => {
      setIsPageVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', handleVis);
    return () => document.removeEventListener('visibilitychange', handleVis);
  }, []);

  // Keep streams warm briefly (60s hidden / 180s inactive tab) to avoid thrashing reads
  // while stopping idle background tabs from draining daily Firestore quotas.
  const isStreamAllowed = useGraceActive(isPageVisible, 60_000);
  const TAB_LISTENER_GRACE_MS = 180_000;

  const hasVisitedAttendanceTab = useGraceActive(
    isStreamAllowed &&
      (activeTab === 'daily' ||
        activeTab === 'recap' ||
        activeTab === 'students' ||
        activeTab === 'jurnalku' ||
        activeTab === 'raporku' ||
        activeTab === 'settings'),
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedCasesTab = useGraceActive(
    isStreamAllowed && activeTab === 'cases',
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedModel8355Tab = useGraceActive(
    isStreamAllowed &&
      (activeTab === 'home' ||
        activeTab === 'daily' ||
        activeTab === 'recap' ||
        activeTab === 'students' ||
        activeTab === 'master-students' ||
        activeTab === 'cases' ||
        activeTab === 'model8355' ||
        activeTab === 'kartu-nisn' ||
        activeTab === 'letter-generator'),
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedSchedulesTab = useGraceActive(
    isStreamAllowed && activeTab === 'schedules',
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedSarprasTab = useGraceActive(
    isStreamAllowed && activeTab === 'sarpras',
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedLettersTab = useGraceActive(
    isStreamAllowed && (activeTab === 'letters' || activeTab === 'letter-generator'),
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedDocumentationTab = useGraceActive(
    isStreamAllowed && activeTab === 'documentation',
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedMasterStudentsTab = useGraceActive(
    isStreamAllowed && activeTab === 'master-students',
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedLibraryTab = useGraceActive(
    isStreamAllowed &&
      (activeTab === 'library-books' ||
        activeTab === 'library-circulation' ||
        activeTab === 'library-assets'),
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedModulkuTab = useGraceActive(
    isStreamAllowed && activeTab === 'modulku',
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedRaporTpTab = useGraceActive(
    isStreamAllowed &&
      (activeTab === 'raporku' ||
        activeTab === 'nilaiku' ||
        activeTab === 'jurnalku' ||
        activeTab === 'kisisoal'),
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedRaporkuTab = useGraceActive(
    isStreamAllowed && activeTab === 'raporku',
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedRaporGradesTab = useGraceActive(
    isStreamAllowed && (activeTab === 'raporku' || activeTab === 'nilaiku'),
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedJurnalkuTab = useGraceActive(
    isStreamAllowed && activeTab === 'jurnalku',
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedKisisoalTab = useGraceActive(
    isStreamAllowed && activeTab === 'kisisoal',
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedNilaikuTab = useGraceActive(
    isStreamAllowed && (activeTab === 'nilaiku' || activeTab === 'raporku'),
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedSettingsTab = useGraceActive(
    isStreamAllowed && activeTab === 'settings',
    TAB_LISTENER_GRACE_MS
  );
  const hasVisitedSupervisionTab = useGraceActive(
    isStreamAllowed && activeTab === 'supervision',
    TAB_LISTENER_GRACE_MS
  );

  useEffect(() => {
    if (
      !authReady ||
      authVerificationLoading ||
      !firebaseUser ||
      activeTab !== 'home' ||
      welcomeBannerDismissed
    ) {
      return;
    }
    const timerId = window.setTimeout(() => {
      setWelcomeBannerDismissed(true);
    }, 5000);
    return () => window.clearTimeout(timerId);
  }, [authReady, authVerificationLoading, firebaseUser, activeTab, welcomeBannerDismissed]);
  const [dataMasterOpen, setDataMasterOpen] = useState(false);
  const [administrasiSekolahOpen, setAdministrasiSekolahOpen] = useState(false);
  const [administrasiKelasOpen, setAdministrasiKelasOpen] = useState(false);
  const [libraryMenuOpen, setLibraryMenuOpen] = useState(false);
  const [extraMenusOpen, setExtraMenusOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Date & Recap Filter State
  const [selectedDailyDate, setSelectedDailyDate] = useState<string>(getLocalDateISO());
  const now = useMemo(() => new Date(), []);
  const [recapMonth, setRecapMonth] = useState<number>(now.getMonth() + 1);
  const [recapYear, setRecapYear] = useState<number>(now.getFullYear());

  // Firestore Real-Time Data State
  const [settings, setSettings] = useState<SchoolSettings>(DEFAULT_SCHOOL_SETTINGS);
  const [hasExistingSettings, setHasExistingSettings] = useState(false);
  const [appConfig, setAppConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const [hasExistingAppConfig, setHasExistingAppConfig] = useState(false);
  const [developerProfile, setDeveloperProfile] = useState<DeveloperProfile>(
    () => loadCachedDeveloperProfile() ?? DEFAULT_DEVELOPER_PROFILE
  );
  const [customMenus, setCustomMenus] = useState<CustomMenuItem[]>([]);
  const [homeShortcuts, setHomeShortcuts] = useState<HomeShortcutItem[]>([]);
  const [teachersByClass, setTeachersByClass] = useState<Partial<Record<ClassName, HomeroomTeacher>>>({});
  const [existingTeacherClasses, setExistingTeacherClasses] = useState<Set<ClassName>>(new Set());
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [allAttendanceRecords, setAllAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [customHolidays, setCustomHolidays] = useState<HolidayItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [studentCases, setStudentCases] = useState<StudentCase[]>([]);
  const [model8355ByStudent, setModel8355ByStudent] = useState<Record<string, Model8355Entry>>({});
  const [lessonSchedules, setLessonSchedules] = useState<LessonScheduleItem[]>([]);
  const [sarprasAssets, setSarprasAssets] = useState<SarprasAssetItem[]>([]);
  const [academicSupervisions, setAcademicSupervisions] = useState<AcademicSupervisionItem[]>([]);
  const [schoolLetters, setSchoolLetters] = useState<SchoolLetter[]>([]);
  const [meetingMinutes, setMeetingMinutes] = useState<MeetingMinutesItem[]>([]);
  const [meetingMinutesLoading, setMeetingMinutesLoading] = useState<boolean>(false);
  const [schoolDocumentations, setSchoolDocumentations] = useState<SchoolDocumentation[]>([]);
  const [teachersList, setTeachersList] = useState<TeacherItem[]>([]);
  const [teacherAccounts, setTeacherAccounts] = useState<TeacherAccountItem[]>([]);
  const [staffRoles, setStaffRoles] = useState<StaffRoleEntry[]>([]);
  const [registeredUsers, setRegisteredUsers] = useState<UserProfile[]>([]);
  const [promotionRecords, setPromotionRecords] = useState<PromotionRecord[]>([]);
  const [libraryBooks, setLibraryBooks] = useState<LibraryBookItem[]>([]);
  const [libraryLoans, setLibraryLoans] = useState<LibraryLoanItem[]>([]);
  const [libraryAssets, setLibraryAssets] = useState<LibraryAssetItem[]>([]);
  const [modulArchives, setModulArchives] = useState<ModulArchiveItem[]>([]);
  const [raporTpConfigs, setRaporTpConfigs] = useState<RaporTpConfig[]>([]);
  const [raporGrades, setRaporGrades] = useState<RaporGradeRecord[]>([]);
  const [raporSupplements, setRaporSupplements] = useState<RaporStudentSupplement[]>([]);
  const [kokurikulerActivities, setKokurikulerActivities] = useState<KokurikulerActivity[]>([]);
  const [kokurikulerRecords, setKokurikulerRecords] = useState<KokurikulerStudentRecord[]>([]);
  const [kokurikulerClassConfigs, setKokurikulerClassConfigs] = useState<KokurikulerClassConfig[]>([]);
  const [teachingJournals, setTeachingJournals] = useState<TeachingJournalEntry[]>([]);
  const [kisiSoalPackets, setKisiSoalPackets] = useState<KisiSoalPacket[]>([]);
  const [nilaiKuConfigs, setNilaiKuConfigs] = useState<NilaiKuConfig[]>([]);
  const [nilaiKuGrades, setNilaiKuGrades] = useState<NilaiKuGradeRecord[]>([]);

  const syncedStaffRolesFingerprintRef = useRef<string>('');
  const initialAppConfigLoadedRef = useRef(false);
  const lastConfigVersionRef = useRef<number>(DEFAULT_APP_CONFIG.configVersion);
  const lastReloadTokenRef = useRef<number>(DEFAULT_APP_CONFIG.forceReloadToken);
  const initialCustomMenusLoadedRef = useRef(false);
  const knownCustomMenuIdsRef = useRef<Set<string>>(new Set());
  const meetingMinutesLoadedRef = useRef(false);

  const [lastSeenAnnouncementMs, setLastSeenAnnouncementMs] = useState<number>(0);
  const [firestoreQuotaExceeded, setFirestoreQuotaExceeded] = useState<boolean>(() =>
    isSupabaseFallbackActive()
  );
  const [supabasePermissionDenied, setSupabasePermissionDenied] = useState<string | null>(() =>
    getSupabasePermissionDeniedReason()
  );
  const [quotaBannerDismissed, setQuotaBannerDismissed] = useState<boolean>(false);
  const quotaToastShownRef = useRef<boolean>(false);

  const markQuotaExceededRef = useRef<() => void>(() => {});
  markQuotaExceededRef.current = () => {
    setFirestoreQuotaExceeded(true);
    if (!quotaToastShownRef.current) {
      quotaToastShownRef.current = true;
      showToastRef.current(
        getSupabasePermissionDeniedReason()
          ? 'Kuota baca harian Firestore telah tercapai. Data lokal tersimpan (cache) tetap ditampilkan.'
          : 'Kuota harian Firestore tercapai. Aplikasi beralih otomatis ke cadangan Supabase.',
        'info'
      );
    }
  };

  useEffect(() => {
    if (isSupabaseFallbackActive()) {
      markQuotaExceededRef.current();
    }
    const unsubFallback = onSupabaseFallbackChange((active) => {
      if (active) {
        markQuotaExceededRef.current();
      }
    });
    const unsubPerm = onSupabasePermissionDenied((reason) => {
      setSupabasePermissionDenied(reason);
    });
    return () => {
      unsubFallback();
      unsubPerm();
    };
  }, []);

  // Error State to propagate unexpected non-quota/non-offline onSnapshot errors to ErrorBoundary
  const [fatalError, setFatalError] = useState<Error | null>(null);
  if (fatalError) {
    throw fatalError;
  }

  const handleListenerErrorRef = useRef<
    (error: unknown, op: OperationType, path: string, fatalIfOther?: boolean) => void
  >(() => {});
  handleListenerErrorRef.current = (error, op, path, fatalIfOther = false) => {
    if (isTransientFirestoreOfflineError(error)) {
      console.warn(`Sinkronisasi ${path} tertunda (mode offline).`);
      return;
    }
    if (isFirestoreQuotaExceededError(error)) {
      console.warn(`Kuota baca harian Firestore penuh saat memuat ${path}; memakai cache/cadangan.`);
      markQuotaExceededRef.current();
      return;
    }
    if (isSupabasePermissionError(error)) {
      console.warn(`Izin tabel cadangan Supabase belum aktif saat memuat ${path}; memakai cache lokal.`);
      markQuotaExceededRef.current();
      return;
    }
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      if (fatalIfOther) {
        setFatalError(wrapped as Error);
      } else {
        console.warn(`Gagal memuat ${path}:`, wrapped);
      }
    }
  };

  // Listen to Firebase Auth State & Verify Registration
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      const seq = ++authCheckSeqRef.current;

      const resetSignedOutState = () => {
        setFirebaseUser(null);
        setUserProfile(null);
        setVerifiedTeacherName('');
        setWelcomeBannerDismissed(false);
        setLastSeenAnnouncementMs(0);
        setFirestoreQuotaExceeded(false);
        setQuotaBannerDismissed(false);
        quotaToastShownRef.current = false;
        setSettings(DEFAULT_SCHOOL_SETTINGS);
        setHasExistingSettings(false);
        setAppConfig(DEFAULT_APP_CONFIG);
        setHasExistingAppConfig(false);
        setDeveloperProfile(loadCachedDeveloperProfile() ?? DEFAULT_DEVELOPER_PROFILE);
        setCustomMenus([]);
        setHomeShortcuts([]);
        setActiveCustomMenuId(null);
        setAnnouncements([]);
        setStudentCases([]);
        setModel8355ByStudent({});
        setLessonSchedules([]);
        setSarprasAssets([]);
        setSchoolLetters([]);
        setSchoolDocumentations([]);
        setTeachersList([]);
        setTeacherAccounts([]);
        setStaffRoles([]);
        syncedStaffRolesFingerprintRef.current = '';
        setRegisteredUsers([]);
        setPromotionRecords([]);
        setLibraryBooks([]);
        setLibraryLoans([]);
        setLibraryAssets([]);
        setModulArchives([]);
        setRaporTpConfigs([]);
        setRaporGrades([]);
        setRaporSupplements([]);
        setKokurikulerActivities([]);
        setKokurikulerRecords([]);
        setKokurikulerClassConfigs([]);
        setTeachingJournals([]);
        setKisiSoalPackets([]);
        setNilaiKuConfigs([]);
        setNilaiKuGrades([]);
        setAcademicSupervisions([]);
        setMeetingMinutes([]);
        setMeetingMinutesLoading(false);
        meetingMinutesLoadedRef.current = false;
        initialAppConfigLoadedRef.current = false;
        lastConfigVersionRef.current = DEFAULT_APP_CONFIG.configVersion;
        lastReloadTokenRef.current = DEFAULT_APP_CONFIG.forceReloadToken;
        initialCustomMenusLoadedRef.current = false;
        knownCustomMenuIdsRef.current = new Set();
        setTeachersByClass({});
        setExistingTeacherClasses(new Set());
        setAllStudents([]);
        setAllAttendanceRecords([]);
        setCustomHolidays([]);
        setAuthVerificationLoading(false);
        setAuthReady(true);
      };

      if (!user) {
        resetSignedOutState();
        return;
      }

      const verifyAndBootUser = async () => {
        setAuthVerificationLoading(true);
        const emailLower = (user.email || '').trim().toLowerCase();
        const isBootAdmin = Boolean(isBootstrappedAdminEmail(emailLower) && user.emailVerified);

        if (!user.emailVerified || !emailLower) {
          justLoggedInRef.current = false;
          clearCachedVerifiedSession(user.uid);
          setAuthError(
            'Akun Google Anda belum terverifikasi. Gunakan akun Google / belajar.id yang valid dan terverifikasi.'
          );
          try {
            await signOut(auth);
          } catch {
            // Ignore signOut failure
          }
          if (seq === authCheckSeqRef.current) {
            resetSignedOutState();
          }
          return;
        }

        const bootNow = Date.now();
        if (!justLoggedInRef.current) {
          const storedLastActivity = readLastActivityMs(user.uid);
          if (storedLastActivity > 0 && bootNow - storedLastActivity >= IDLE_TIMEOUT_MS) {
            clearLastActivityMs(user.uid);
            clearCachedVerifiedSession(user.uid);
            setAuthError(null);
            setAuthNotice(
              'Sesi berakhir otomatis karena aplikasi tidak digunakan selama 20 menit. Silakan klik Masuk untuk login kembali menggunakan akun Google atau belajar.id yang terdaftar.'
            );
            try {
              await signOut(auth);
            } catch {
              // Ignore signOut failure
            }
            if (seq === authCheckSeqRef.current) {
              resetSignedOutState();
            }
            return;
          }
        }

        let grantedExplicitAdmin = false;
        let verifiedRegisteredName = '';
        let restoredFromOfflineCache = false;
        if (!isBootAdmin) {
          const isDeviceOffline =
            typeof navigator !== 'undefined' && navigator.onLine === false;
          const cachedVerified = readCachedVerifiedSession(user.uid, emailLower);

          if (isDeviceOffline && cachedVerified) {
            grantedExplicitAdmin = cachedVerified.grantedExplicitAdmin;
            verifiedRegisteredName = cachedVerified.teacherName;
            restoredFromOfflineCache = true;
          } else {
            try {
              const adminRef = doc(db, 'admins', user.uid);
              const accountsQuery = query(
                collection(db, 'teacher_accounts'),
                where('email', '==', emailLower)
              );
              const [adminSnap, accSnap] = await Promise.all([
                resilientGetDoc(adminRef),
                resilientGetDocs(accountsQuery, {
                  collectionName: 'teacher_accounts',
                  schoolId: null,
                  filterFn: (d) => String(d.email || '').trim().toLowerCase() === emailLower,
                }),
              ]);
              const adminExists = adminSnap.exists();
              const accDocsData = accSnap.docs.map((d) => d.data() as Record<string, unknown>);

              if (seq !== authCheckSeqRef.current) return;

              grantedExplicitAdmin = adminExists;
              const matchingAccounts = accDocsData.filter(
                (d) => !d.schoolId || d.schoolId === SCHOOL_ID
              );
              const activeMatchedAcc =
                matchingAccounts.find((acc) => acc.isActive !== false) || matchingAccounts[0];
              verifiedRegisteredName = String(activeMatchedAcc?.teacherName || '').trim();

              if (!grantedExplicitAdmin) {
                if (matchingAccounts.length === 0) {
                  justLoggedInRef.current = false;
                  clearCachedVerifiedSession(user.uid);
                  setAuthError(
                    'Akun Anda Belum terdaftar. Silahkan hubungi Admin SI-NYIUR.'
                  );
                  try {
                    await signOut(auth);
                  } catch {
                    // Ignore signOut failure
                  }
                  if (seq === authCheckSeqRef.current) {
                    resetSignedOutState();
                  }
                  return;
                }

                const hasActiveAccount = matchingAccounts.some((acc) => acc.isActive !== false);
                if (!hasActiveAccount) {
                  justLoggedInRef.current = false;
                  clearCachedVerifiedSession(user.uid);
                  setAuthError(
                    `Akun Guru Anda (${emailLower}) berstatus Nonaktif. Silakan hubungi Admin Sekolah untuk mengaktifkan kembali akun Anda.`
                  );
                  try {
                    await signOut(auth);
                  } catch {
                    // Ignore signOut failure
                  }
                  if (seq === authCheckSeqRef.current) {
                    resetSignedOutState();
                  }
                  return;
                }
              }

              writeCachedVerifiedSession({
                uid: user.uid,
                email: emailLower,
                grantedExplicitAdmin,
                teacherName: verifiedRegisteredName,
                verifiedAt: Date.now(),
              });
            } catch (verifyErr) {
              console.warn('Gagal memverifikasi pendaftaran akun guru:', verifyErr);
              if (seq !== authCheckSeqRef.current) return;
              if (
                cachedVerified &&
                (isDeviceOffline || isTransientFirestoreOfflineError(verifyErr))
              ) {
                grantedExplicitAdmin = cachedVerified.grantedExplicitAdmin;
                verifiedRegisteredName = cachedVerified.teacherName;
                restoredFromOfflineCache = true;
              } else {
                justLoggedInRef.current = false;
                setAuthError(
                  isFirestoreQuotaExceededError(verifyErr) || isSupabasePermissionError(verifyErr)
                    ? 'Kuota baca harian Firestore telah tercapai dan cadangan Supabase belum diberi izin akses tabel backup_records. Silakan aktifkan GRANT tabel Supabase atau coba kembali setelah kuota reset.'
                    : 'Gagal memverifikasi status pendaftaran akun Anda. Pastikan koneksi internet aktif lalu coba masuk kembali.'
                );
                try {
                  await signOut(auth);
                } catch {
                  // Ignore signOut failure
                }
                if (seq === authCheckSeqRef.current) {
                  resetSignedOutState();
                }
                return;
              }
            }
          }
        }

        if (seq !== authCheckSeqRef.current) return;

        if (justLoggedInRef.current) {
          lastActivityAtRef.current = bootNow;
          writeLastActivityMs(user.uid, bootNow);
          setAuthNotice(null);
        } else {
          const storedLastActivity = readLastActivityMs(user.uid);
          const initialActivity = storedLastActivity > 0 ? storedLastActivity : bootNow;
          lastActivityAtRef.current = initialActivity;
          if (storedLastActivity === 0) {
            writeLastActivityMs(user.uid, bootNow);
          }
        }

        const initialRole: 'admin' | 'user' =
          isBootAdmin || grantedExplicitAdmin ? 'admin' : 'user';

        setVerifiedTeacherName(verifiedRegisteredName);
        setFirebaseUser(user);
        setUserProfile({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email?.split('@')[0] || 'Pengguna',
          role: initialRole,
        });
        setAuthError(null);
        setAuthNotice(null);
        setLastSeenAnnouncementMs(readSeenAnnouncementMs(user.uid));
        setAuthVerificationLoading(false);
        setAuthReady(true);

        if (justLoggedInRef.current) {
          justLoggedInRef.current = false;
          setWelcomeBannerDismissed(false);
          setActiveTab('home');
          setDataMasterOpen(false);
          setAdministrasiSekolahOpen(false);
          setAdministrasiKelasOpen(false);
          setLibraryMenuOpen(false);
          showToastRef.current('Berhasil masuk dan menyinkronkan data dari Cloud Firestore.', 'success');
        } else if (restoredFromOfflineCache) {
          showToastRef.current(
            'Mode Offline aktif — menggunakan data tersimpan lokal. Perubahan akan disinkronkan otomatis saat internet kembali.',
            'info'
          );
        }

        void ensureUserProfile(user, {
          knownIsAdmin: isBootAdmin || grantedExplicitAdmin,
        })
          .then((profile) => {
            if (seq === authCheckSeqRef.current) {
              setUserProfile(profile);
            }
          })
          .catch((err) => {
            console.warn('Background user profile sync skipped:', err);
          });
      };

      void verifyAndBootUser();
    });
    return () => unsubscribe();
  }, []);

  // Auto-logout jika tidak ada aktivitas selama 20 menit
  useEffect(() => {
    if (!authReady || authVerificationLoading || !firebaseUser) return;

    const uid = firebaseUser.uid;
    const storageKey = getLastActivityStorageKey(uid);
    idleLogoutInFlightRef.current = false;

    const nowInit = Date.now();
    const storedInit = readLastActivityMs(uid);
    if (storedInit > 0 && nowInit - storedInit < IDLE_TIMEOUT_MS) {
      lastActivityAtRef.current = Math.max(lastActivityAtRef.current, storedInit);
    } else if (storedInit === 0) {
      lastActivityAtRef.current = nowInit;
      writeLastActivityMs(uid, nowInit);
    }

    let lastPersistedAt = lastActivityAtRef.current;

    const performIdleLogout = async () => {
      if (idleLogoutInFlightRef.current) return;
      idleLogoutInFlightRef.current = true;
      justLoggedInRef.current = false;
      clearLastActivityMs(uid);
      clearCachedVerifiedSession(uid);
      setAuthError(null);
      setAuthNotice(
        'Sesi berakhir otomatis karena aplikasi tidak digunakan selama 20 menit. Silakan klik Masuk untuk login kembali menggunakan akun yang terdaftar.'
      );
      setActiveTab('home');
      setDataMasterOpen(false);
      setAdministrasiSekolahOpen(false);
      setAdministrasiKelasOpen(false);
      setLibraryMenuOpen(false);
      try {
        await signOut(auth);
        showToastRef.current(
          'Anda keluar otomatis karena aplikasi tidak digunakan selama 20 menit.',
          'info'
        );
      } catch (err) {
        console.warn('Auto logout error:', err);
      } finally {
        idleLogoutInFlightRef.current = false;
      }
    };

    const isExpiredAt = (nowMs: number): boolean => {
      const stored = readLastActivityMs(uid);
      const effectiveLast = Math.max(lastActivityAtRef.current, stored);
      return effectiveLast > 0 && nowMs - effectiveLast >= IDLE_TIMEOUT_MS;
    };

    const checkIdleExpiry = () => {
      if (idleLogoutInFlightRef.current) return;
      if (isExpiredAt(Date.now())) {
        void performIdleLogout();
      }
    };

    const recordActivity = () => {
      if (idleLogoutInFlightRef.current) return;
      const nowMs = Date.now();
      const elapsedMemory = nowMs - lastActivityAtRef.current;
      if (elapsedMemory >= 0 && elapsedMemory < ACTIVITY_MEMORY_THROTTLE_MS) {
        return;
      }
      if (isExpiredAt(nowMs)) {
        void performIdleLogout();
        return;
      }
      lastActivityAtRef.current = nowMs;
      if (nowMs - lastPersistedAt >= ACTIVITY_PERSIST_THROTTLE_MS) {
        lastPersistedAt = nowMs;
        writeLastActivityMs(uid, nowMs);
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      checkIdleExpiry();
    };

    const handleStorageSync = (event: StorageEvent) => {
      if (event.key !== storageKey || !event.newValue) return;
      const parsed = Number(event.newValue);
      if (Number.isFinite(parsed) && parsed > lastActivityAtRef.current) {
        lastActivityAtRef.current = parsed;
        lastPersistedAt = parsed;
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'scroll',
      'touchstart',
      'mousemove',
    ];

    activityEvents.forEach((evt) =>
      window.addEventListener(evt, recordActivity, { passive: true })
    );
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('storage', handleStorageSync);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const intervalId = window.setInterval(checkIdleExpiry, IDLE_CHECK_INTERVAL_MS);

    return () => {
      activityEvents.forEach((evt) =>
        window.removeEventListener(evt, recordActivity)
      );
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('storage', handleStorageSync);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
  }, [authReady, authVerificationLoading, firebaseUser]);

  // Subscribe to Core Shared School Collections when Authenticated
  useEffect(() => {
    if (!authReady || !firebaseUser) return;

    const unsubSettings = subscribeFirestoreDoc({
      collectionName: 'school_settings',
      docId: 'main',
      ref: doc(db, 'school_settings', 'main'),
      onNext: (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          const parsedClassList = Array.isArray(d.classList)
            ? (d.classList as unknown[])
                .map((c) => normalizeClassLabel(String(c ?? '')))
                .filter(Boolean)
            : undefined;
          setHasExistingSettings(true);
          setSettings({
            schoolId: d.schoolId || SCHOOL_ID,
            schoolName: d.schoolName || DEFAULT_SCHOOL_SETTINGS.schoolName,
            schoolAddress: d.schoolAddress ?? '',
            city: d.city || DEFAULT_SCHOOL_SETTINGS.city,
            academicYear: d.academicYear || DEFAULT_SCHOOL_SETTINGS.academicYear,
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            principalName: d.principalName ?? '',
            principalNip: d.principalNip ?? '',
            logoSekolah: typeof d.logoSekolah === 'string' ? d.logoSekolah : '',
            ttdKepsek: typeof d.ttdKepsek === 'string' ? d.ttdKepsek : '',
            ttdKepsekScale: typeof d.ttdKepsekScale === 'number' ? d.ttdKepsekScale : 1,
            ttdKepsekOffsetX: typeof d.ttdKepsekOffsetX === 'number' ? d.ttdKepsekOffsetX : 0,
            ttdKepsekOffsetY: typeof d.ttdKepsekOffsetY === 'number' ? d.ttdKepsekOffsetY : 0,
            classList:
              parsedClassList && parsedClassList.length > 0 ? parsedClassList : undefined,
          });
        } else {
          setHasExistingSettings(false);
          setSettings(DEFAULT_SCHOOL_SETTINGS);
        }
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.GET, 'school_settings/main', false);
      },
    });

    const unsubTeachers = subscribeFirestoreQuery({
      collectionName: 'homeroom_teachers',
      q: query(collection(db, 'homeroom_teachers'), where('schoolId', '==', SCHOOL_ID), limit(200)),
      schoolId: SCHOOL_ID,
      limitCount: 200,
      onNext: (snap) => {
        const nextMap: Partial<Record<ClassName, HomeroomTeacher>> = {};
        const nextSet = new Set<ClassName>();
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const cls = normalizeClassLabel(String(d.className || ''));
          if (cls) {
            nextSet.add(cls);
            nextMap[cls] = {
              schoolId: d.schoolId,
              className: cls,
              name: d.name || '',
              nip: d.nip || '',
            };
          }
        });
        setTeachersByClass(nextMap);
        setExistingTeacherClasses(nextSet);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'homeroom_teachers', false);
      },
    });

    const unsubStudents = subscribeFirestoreQuery({
      collectionName: 'students',
      q: query(collection(db, 'students'), where('schoolId', '==', SCHOOL_ID), limit(5000)),
      schoolId: SCHOOL_ID,
      limitCount: 5000,
      onNext: (snap) => {
        const list: Student[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const cls = normalizeClassLabel(String(d.className || ''));
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId,
            className: cls || (String(d.className || '') as ClassName),
            nis: String(d.nis || ''),
            nisn: String(d.nisn || ''),
            name: String(d.name || ''),
            orderIndex: typeof d.orderIndex === 'number' ? d.orderIndex : 0,
            createdBy: d.createdBy,
          });
        });
        list.sort((a, b) => a.orderIndex - b.orderIndex || a.name.localeCompare(b.name, 'id'));
        setAllStudents(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'students', false);
      },
    });

    return () => {
      unsubSettings();
      unsubTeachers();
      unsubStudents();
    };
  }, [authReady, firebaseUser]);

  // Tab-Scoped Listener: Attendance Records (only when viewing absensi/jurnal/rapor/settings)
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedAttendanceTab) return;

    const unsubAttendance = subscribeFirestoreQuery({
      collectionName: 'attendance',
      q: query(collection(db, 'attendance'), where('schoolId', '==', SCHOOL_ID), limit(10000)),
      schoolId: SCHOOL_ID,
      limitCount: 10000,
      onNext: (snap) => {
        const list: AttendanceRecord[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const cls = normalizeClassLabel(String(d.className || ''));
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId,
            className: cls || (String(d.className || '') as ClassName),
            date: d.date,
            monthKey: d.monthKey,
            studentId: d.studentId,
            status: d.status as AttendanceStatus,
            note: d.note || '',
          });
        });
        setAllAttendanceRecords(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'attendance', false);
      },
    });

    return () => unsubAttendance();
  }, [authReady, firebaseUser, hasVisitedAttendanceTab]);

  // Subscribe to Core Lightweight App Config, Holidays, Custom Menus & Announcements
  useEffect(() => {
    if (!authReady || !firebaseUser) return;

    const unsubHolidays = subscribeFirestoreQuery({
      collectionName: 'holidays',
      q: query(collection(db, 'holidays'), where('schoolId', '==', SCHOOL_ID), limit(500)),
      schoolId: SCHOOL_ID,
      limitCount: 500,
      onNext: (snap) => {
        const list: HolidayItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId,
            date: String(d.date || ''),
            name: String(d.name || ''),
            createdBy: d.createdBy,
          });
        });
        list.sort((a, b) => a.date.localeCompare(b.date));
        setCustomHolidays(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'holidays', false);
      },
    });

    const unsubAppConfig = subscribeFirestoreDoc({
      collectionName: 'app_config',
      docId: 'main',
      ref: doc(db, 'app_config', 'main'),
      onNext: (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          const rawAppName =
            typeof d.appName === 'string' && d.appName.trim()
              ? d.appName.trim()
              : DEFAULT_APP_CONFIG.appName;
          const rawSettingsLabel =
            typeof d.settingsLabel === 'string' && d.settingsLabel.trim()
              ? d.settingsLabel.trim()
              : DEFAULT_APP_CONFIG.settingsLabel;
          const rawRombelLabel =
            typeof d.rombelLabel === 'string' && d.rombelLabel.trim()
              ? d.rombelLabel.trim()
              : DEFAULT_APP_CONFIG.rombelLabel;
          const nextConfig: AppConfig = {
            schoolId: d.schoolId || SCHOOL_ID,
            appName:
              rawAppName === 'ABSENSI SISWA'
                ? DEFAULT_APP_CONFIG.appName
                : rawAppName,
            homeLabel: d.homeLabel || DEFAULT_APP_CONFIG.homeLabel,
            settingsLabel:
              rawSettingsLabel === 'Pengaturan Pejabat & Sekolah'
                ? 'Pengaturan Sekolah'
                : rawSettingsLabel,
            rombelLabel:
              rawRombelLabel === 'Rombongan Belajar' ? 'Pilih Kelas' : rawRombelLabel,
            dailyLabel: d.dailyLabel || DEFAULT_APP_CONFIG.dailyLabel,
            recapLabel: d.recapLabel || DEFAULT_APP_CONFIG.recapLabel,
            studentsLabel:
              !d.studentsLabel || d.studentsLabel === 'Data Siswa' || d.studentsLabel === 'Data Siswa Kelas'
                ? DEFAULT_APP_CONFIG.studentsLabel
                : d.studentsLabel,
            showVisiMisi: typeof d.showVisiMisi === 'boolean' ? d.showVisiMisi : true,
            showDeveloperBanner:
              typeof d.showDeveloperBanner === 'boolean' ? d.showDeveloperBanner : true,
            showLiveClock: typeof d.showLiveClock === 'boolean' ? d.showLiveClock : true,
            announcementText: typeof d.announcementText === 'string' ? d.announcementText : '',
            configVersion: typeof d.configVersion === 'number' ? d.configVersion : 1,
            forceReloadToken: typeof d.forceReloadToken === 'number' ? d.forceReloadToken : 0,
            netlifyProjectUrl:
              typeof d.netlifyProjectUrl === 'string' &&
              d.netlifyProjectUrl.trim() &&
              !d.netlifyProjectUrl.includes('netlify.com')
                ? d.netlifyProjectUrl.trim()
                : CLOUDFLARE_DASHBOARD_URL,
            siNyiurWebUrl:
              typeof d.siNyiurWebUrl === 'string' && d.siNyiurWebUrl.trim()
                ? d.siNyiurWebUrl.trim()
                : SI_NYIUR_WEB_URL,
            netlifyBuildHookUrl:
              typeof d.netlifyBuildHookUrl === 'string' ? d.netlifyBuildHookUrl : '',
            autoSyncNetlify: typeof d.autoSyncNetlify === 'boolean' ? d.autoSyncNetlify : true,
            lastNetlifySyncAt:
              typeof d.lastNetlifySyncAt === 'string' ? d.lastNetlifySyncAt : '',
            lastNetlifySyncEvent:
              typeof d.lastNetlifySyncEvent === 'string' ? d.lastNetlifySyncEvent : '',
          };
          setHasExistingAppConfig(true);
          setAppConfig(nextConfig);

          if (initialAppConfigLoadedRef.current) {
            if (
              nextConfig.forceReloadToken > lastReloadTokenRef.current &&
              nextConfig.forceReloadToken > 0
            ) {
              const tokenStr = String(nextConfig.forceReloadToken);
              let seenToken: string | null = null;
              try {
                seenToken = localStorage.getItem('absensi_last_force_reload_token');
              } catch {
                seenToken = null;
              }
              if (seenToken !== tokenStr) {
                try {
                  localStorage.setItem('absensi_last_force_reload_token', tokenStr);
                } catch {
                  // Ignore storage errors in restricted iframes
                }
                void performHardAutoRefresh({
                  buildId: `admin-reload-${tokenStr}`,
                  message: 'Pembaruan sistem dari Admin diterima. Menyegarkan halaman otomatis...',
                  delayMs: 1200,
                  unregisterSw: true,
                });
              }
            } else if (nextConfig.configVersion > lastConfigVersionRef.current) {
              showToastRef.current('Pembaruan menu & konfigurasi dari Admin diterapkan otomatis.', 'info');
            }
          }

          initialAppConfigLoadedRef.current = true;
          lastConfigVersionRef.current = nextConfig.configVersion;
          lastReloadTokenRef.current = nextConfig.forceReloadToken;
        } else {
          setHasExistingAppConfig(false);
          setAppConfig(DEFAULT_APP_CONFIG);
          initialAppConfigLoadedRef.current = true;
        }
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.GET, 'app_config/main', false);
      },
    });

    const unsubDeveloperProfile = subscribeFirestoreDoc({
      collectionName: 'developer_profile',
      docId: 'main',
      ref: doc(db, 'developer_profile', 'main'),
      onNext: (snap) => {
        if (snap.exists()) {
          const nextProfile = normalizeDeveloperProfile(snap.data());
          setDeveloperProfile(nextProfile);
          saveCachedDeveloperProfile(nextProfile);
        } else {
          setDeveloperProfile(DEFAULT_DEVELOPER_PROFILE);
        }
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.GET, 'developer_profile/main', false);
      },
    });

    const unsubCustomMenus = subscribeFirestoreQuery({
      collectionName: 'custom_menus',
      q: query(collection(db, 'custom_menus'), where('schoolId', '==', SCHOOL_ID), limit(50)),
      schoolId: SCHOOL_ID,
      limitCount: 50,
      onNext: (snap) => {
        const list: CustomMenuItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            title: String(d.title || 'Menu'),
            menuType: d.menuType === 'link' ? 'link' : 'page',
            content: String(d.content || ''),
            url: String(d.url || ''),
            orderIndex: typeof d.orderIndex === 'number' ? d.orderIndex : 0,
            isVisible: Boolean(d.isVisible),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort(
          (a, b) =>
            (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0) ||
            a.orderIndex - b.orderIndex ||
            a.title.localeCompare(b.title, 'id')
        );
        const visibleIds = list.filter((m) => m.isVisible).map((m) => m.id);
        if (initialCustomMenusLoadedRef.current) {
          const hasNewVisibleMenu = visibleIds.some((id) => !knownCustomMenuIdsRef.current.has(id));
          if (hasNewVisibleMenu) {
            setExtraMenusOpen(true);
            showToastRef.current('Menu tambahan terbaru tersedia di bilah Menu Tambahan.', 'info');
          }
        }
        knownCustomMenuIdsRef.current = new Set(visibleIds);
        initialCustomMenusLoadedRef.current = true;
        setCustomMenus(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'custom_menus', false);
      },
    });

    const unsubAnnouncements = subscribeFirestoreQuery({
      collectionName: 'announcements',
      q: query(collection(db, 'announcements'), where('schoolId', '==', SCHOOL_ID), limit(100)),
      schoolId: SCHOOL_ID,
      limitCount: 100,
      onNext: (snap) => {
        const list: AnnouncementItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            title: String(d.title || 'Pengumuman'),
            content: String(d.content || ''),
            priority: d.priority === 'penting' ? 'penting' : 'normal',
            isPinned: Boolean(d.isPinned),
            authorName: String(d.authorName || 'Admin Sekolah'),
            createdBy: String(d.createdBy || ''),
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort(
          (a, b) =>
            Number(b.isPinned) - Number(a.isPinned) ||
            (b.updatedAtMs || b.createdAtMs) - (a.updatedAtMs || a.createdAtMs)
        );
        setAnnouncements(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'announcements', false);
      },
    });

    const unsubHomeShortcuts = subscribeFirestoreQuery({
      collectionName: 'home_shortcuts',
      q: query(collection(db, 'home_shortcuts'), where('schoolId', '==', SCHOOL_ID), limit(50)),
      schoolId: SCHOOL_ID,
      limitCount: 50,
      onNext: (snap) => {
        const list: HomeShortcutItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            title: String(d.title || 'Pintasan'),
            subtitle: String(d.subtitle || ''),
            shortcutType: d.shortcutType === 'link' ? 'link' : 'tab',
            targetTab: String(d.targetTab || ''),
            url: String(d.url || ''),
            iconName: (d.iconName || 'Compass') as HomeShortcutIconName,
            colorTheme: (d.colorTheme || 'sky') as HomeShortcutTheme,
            orderIndex: typeof d.orderIndex === 'number' ? d.orderIndex : 0,
            isVisible: Boolean(d.isVisible),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort(
          (a, b) => a.orderIndex - b.orderIndex || a.title.localeCompare(b.title, 'id')
        );
        setHomeShortcuts(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'home_shortcuts', false);
      },
    });

    return () => {
      unsubHolidays();
      unsubAppConfig();
      unsubDeveloperProfile();
      unsubCustomMenus();
      unsubAnnouncements();
      unsubHomeShortcuts();
    };
  }, [authReady, firebaseUser]);

  // Tab-Scoped Listener: Student Cases
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedCasesTab) return;

    const unsubStudentCases = subscribeFirestoreQuery({
      collectionName: 'student_cases',
      q: query(collection(db, 'student_cases'), where('schoolId', '==', SCHOOL_ID), limit(1500)),
      schoolId: SCHOOL_ID,
      limitCount: 1500,
      onNext: (snap) => {
        const list: StudentCase[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            caseNumber: String(d.caseNumber || ''),
            studentName: String(d.studentName || ''),
            className: normalizeClassLabel(String(d.className || '')),
            caseNote: String(d.caseNote || ''),
            caseDate: String(d.caseDate || ''),
            dutyTeacher: String(d.dutyTeacher || d.reporterName || ''),
            reporterName: String(d.reporterName || 'Guru / Admin'),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort(
          (a, b) =>
            b.caseDate.localeCompare(a.caseDate) ||
            (b.updatedAtMs || b.createdAtMs) - (a.updatedAtMs || a.createdAtMs) ||
            b.caseNumber.localeCompare(a.caseNumber, 'id')
        );
        setStudentCases(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'student_cases', false);
      },
    });

    return () => unsubStudentCases();
  }, [authReady, firebaseUser, hasVisitedCasesTab]);

  // Tab-Scoped Listener: Model 8355 Student Biodata (used on HomeView stats and student forms)
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedModel8355Tab) return;

    const unsubModel8355 = subscribeFirestoreQuery({
      collectionName: 'model_8355',
      q: query(collection(db, 'model_8355'), where('schoolId', '==', SCHOOL_ID), limit(5000)),
      schoolId: SCHOOL_ID,
      limitCount: 5000,
      onNext: (snap) => {
        const nextMap: Record<string, Model8355Entry> = {};
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          nextMap[docSnap.id] = {
            schoolId: d.schoolId || SCHOOL_ID,
            studentId: String(d.studentId || docSnap.id),
            gender: d.gender === 'L' || d.gender === 'P' ? d.gender : '',
            birthPlace: String(d.birthPlace || ''),
            birthDate: String(d.birthDate || ''),
            nik: String(d.nik || ''),
            religion: String(d.religion || ''),
            fatherName: String(d.fatherName || ''),
            motherName: String(d.motherName || ''),
            parentName: String(d.parentName || ''),
            address: String(d.address || ''),
            statusNote: String(d.statusNote || ''),
          };
        });
        setModel8355ByStudent(nextMap);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'model_8355', false);
      },
    });

    return () => unsubModel8355();
  }, [authReady, firebaseUser, hasVisitedModel8355Tab]);

  // Tab-Scoped Listener: Lesson Schedules
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedSchedulesTab) return;

    const unsubLessonSchedules = subscribeFirestoreQuery({
      collectionName: 'lesson_schedules',
      q: query(collection(db, 'lesson_schedules'), where('schoolId', '==', SCHOOL_ID), limit(1500)),
      schoolId: SCHOOL_ID,
      limitCount: 1500,
      onNext: (snap) => {
        const list: LessonScheduleItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const cls = normalizeClassLabel(String(d.className || ''));
          if (!cls) return;
          if (!(SCHEDULE_DAYS as readonly string[]).includes(d.day)) return;
          const day = d.day as ScheduleDay;
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            className: cls,
            day,
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            periodNumber: typeof d.periodNumber === 'number' ? d.periodNumber : 1,
            startTime: String(d.startTime || '07:00'),
            endTime: String(d.endTime || '07:35'),
            subject: String(d.subject || ''),
            teacherName: String(d.teacherName || ''),
            notes: String(d.notes || ''),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort((a, b) => {
          const ia = (CLASS_LIST as readonly string[]).indexOf(a.className);
          const ib = (CLASS_LIST as readonly string[]).indexOf(b.className);
          return (
            (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) ||
            a.className.localeCompare(b.className, 'id') ||
            SCHEDULE_DAYS.indexOf(a.day) - SCHEDULE_DAYS.indexOf(b.day) ||
            a.periodNumber - b.periodNumber ||
            a.startTime.localeCompare(b.startTime)
          );
        });
        setLessonSchedules(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'lesson_schedules', false);
      },
    });

    return () => unsubLessonSchedules();
  }, [authReady, firebaseUser, hasVisitedSchedulesTab]);

  // Tab-Scoped Listener: Sarpras Assets
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedSarprasTab) return;

    const unsubSarprasAssets = subscribeFirestoreQuery({
      collectionName: 'sarpras_assets',
      q: query(collection(db, 'sarpras_assets'), where('schoolId', '==', SCHOOL_ID), limit(2000)),
      schoolId: SCHOOL_ID,
      limitCount: 2000,
      onNext: (snap) => {
        const list: SarprasAssetItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const room = normalizeClassLabel(String(d.room || ''));
          if (!room) return;
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            room,
            assetName: String(d.assetName || ''),
            quantity: typeof d.quantity === 'number' && d.quantity >= 1 ? d.quantity : 1,
            condition: d.condition === 'Rusak' ? 'Rusak' : 'Baik',
            notes: String(d.notes || ''),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort((a, b) => {
          const ia = (SARPRAS_ROOMS as readonly string[]).indexOf(a.room);
          const ib = (SARPRAS_ROOMS as readonly string[]).indexOf(b.room);
          return (
            (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) ||
            a.room.localeCompare(b.room, 'id') ||
            a.assetName.localeCompare(b.assetName, 'id')
          );
        });
        setSarprasAssets(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'sarpras_assets', false);
      },
    });

    return () => unsubSarprasAssets();
  }, [authReady, firebaseUser, hasVisitedSarprasTab]);

  // (Academic Supervisions listener is declared below after role & supervision access state)

  // Tab-Scoped Listener: School Letters (heavy base64 attachments)
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedLettersTab) return;

    const unsubSchoolLetters = subscribeFirestoreQuery({
      collectionName: 'school_letters',
      q: query(collection(db, 'school_letters'), where('schoolId', '==', SCHOOL_ID), limit(1500)),
      schoolId: SCHOOL_ID,
      limitCount: 1500,
      onNext: (snap) => {
        const list: SchoolLetter[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          const letterType: LetterType = (LETTER_TYPES as readonly string[]).includes(d.letterType)
            ? (d.letterType as LetterType)
            : 'Surat Masuk';
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            letterType,
            agendaNumber: String(d.agendaNumber || ''),
            letterNumber: String(d.letterNumber || ''),
            letterDate: String(d.letterDate || ''),
            archiveDate: String(d.archiveDate || ''),
            senderOrRecipient: String(d.senderOrRecipient || ''),
            subject: String(d.subject || ''),
            description: String(d.description || ''),
            fileName: String(d.fileName || ''),
            fileMimeType: String(d.fileMimeType || ''),
            fileSizeBytes: typeof d.fileSizeBytes === 'number' ? d.fileSizeBytes : 0,
            fileDataUrl: String(d.fileDataUrl || ''),
            fileChunkCount:
              typeof d.fileChunkCount === 'number' && d.fileChunkCount > 0
                ? Math.floor(d.fileChunkCount)
                : 0,
            archivedByName: String(d.archivedByName || 'Guru / Admin'),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort(
          (a, b) =>
            b.archiveDate.localeCompare(a.archiveDate) ||
            (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0) ||
            b.agendaNumber.localeCompare(a.agendaNumber, 'id')
        );
        setSchoolLetters(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'school_letters', false);
      },
    });

    return () => unsubSchoolLetters();
  }, [authReady, firebaseUser, hasVisitedLettersTab]);

  // Tab-Scoped Listener: School Documentations (heavy compressed media thumbnails)
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedDocumentationTab) return;

    const unsubSchoolDocumentations = subscribeFirestoreQuery({
      collectionName: 'school_documentations',
      q: query(collection(db, 'school_documentations'), where('schoolId', '==', SCHOOL_ID), limit(1500)),
      schoolId: SCHOOL_ID,
      limitCount: 1500,
      onNext: (snap) => {
        const list: SchoolDocumentation[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          const category: DocumentationCategory = (
            DOCUMENTATION_CATEGORIES as readonly string[]
          ).includes(d.category)
            ? (d.category as DocumentationCategory)
            : 'Akademik';
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            title: String(d.title || ''),
            activityDate: String(d.activityDate || ''),
            category,
            description: String(d.description || ''),
            coverThumbnailDataUrl: String(d.coverThumbnailDataUrl || ''),
            fileCount: typeof d.fileCount === 'number' ? d.fileCount : 0,
            photoCount: typeof d.photoCount === 'number' ? d.photoCount : 0,
            pdfCount: typeof d.pdfCount === 'number' ? d.pdfCount : 0,
            totalOriginalBytes:
              typeof d.totalOriginalBytes === 'number' ? d.totalOriginalBytes : 0,
            totalCompressedBytes:
              typeof d.totalCompressedBytes === 'number' ? d.totalCompressedBytes : 0,
            archivedByName: String(d.archivedByName || 'Guru / Admin'),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort(
          (a, b) =>
            b.activityDate.localeCompare(a.activityDate) ||
            (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0)
        );
        setSchoolDocumentations(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'school_documentations', false);
      },
    });

    return () => unsubSchoolDocumentations();
  }, [authReady, firebaseUser, hasVisitedDocumentationTab]);

  // Core Boot Listener: PTK / Teachers Directory (needed for role, NIP, and homeroom resolution)
  useEffect(() => {
    if (!authReady || !firebaseUser) return;

    const unsubSchoolTeachers = subscribeFirestoreQuery({
      collectionName: 'teachers',
      q: query(collection(db, 'teachers'), where('schoolId', '==', SCHOOL_ID), limit(500)),
      schoolId: SCHOOL_ID,
      limitCount: 500,
      onNext: (snap) => {
        const list: TeacherItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            name: String(d.name || ''),
            nip: String(d.nip || ''),
            position: String(d.position || 'Guru Kelas'),
            subject: String(d.subject || ''),
            assignedClass: normalizeClassLabel(String(d.assignedClass || '')),
            isActive: d.isActive !== false,
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort((a, b) => a.name.localeCompare(b.name, 'id'));
        setTeachersList(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'teachers', false);
      },
    });

    return () => unsubSchoolTeachers();
  }, [authReady, firebaseUser]);

  // Tab-Scoped Listener: Promotion Records (Master Students tab only)
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedMasterStudentsTab) return;

    const unsubPromotionRecords = subscribeFirestoreQuery({
      collectionName: 'promotion_records',
      q: query(collection(db, 'promotion_records'), where('schoolId', '==', SCHOOL_ID), limit(5000)),
      schoolId: SCHOOL_ID,
      limitCount: 5000,
      onNext: (snap) => {
        const list: PromotionRecord[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const srcCls = normalizeClassLabel(String(d.sourceClass || ''));
          if (!srcCls) return;
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          const outcome: PromotionOutcome =
            d.outcome === 'lulus'
              ? 'lulus'
              : d.outcome === 'tidak_naik'
              ? 'tidak_naik'
              : 'naik';
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            academicYear: String(d.academicYear || ''),
            studentId: String(d.studentId || ''),
            studentName: String(d.studentName || ''),
            nis: String(d.nis || '-'),
            nisn: String(d.nisn || '-'),
            sourceClass: srcCls,
            targetClass: normalizeClassLabel(String(d.targetClass || '')),
            outcome,
            notes: String(d.notes || ''),
            recordedByName: String(d.recordedByName || 'Guru / Admin'),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort((a, b) => {
          const ia = (CLASS_LIST as readonly string[]).indexOf(a.sourceClass);
          const ib = (CLASS_LIST as readonly string[]).indexOf(b.sourceClass);
          return (
            b.academicYear.localeCompare(a.academicYear) ||
            (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) ||
            a.sourceClass.localeCompare(b.sourceClass, 'id') ||
            a.studentName.localeCompare(b.studentName, 'id')
          );
        });
        setPromotionRecords(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'promotion_records', false);
      },
    });

    return () => unsubPromotionRecords();
  }, [authReady, firebaseUser, hasVisitedMasterStudentsTab]);

  // Tab-Scoped Listener: Library Books (only when Library tab is visited)
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedLibraryTab) return;

    const unsubLibraryBooks = subscribeFirestoreQuery({
      collectionName: 'library_books',
      q: query(collection(db, 'library_books'), where('schoolId', '==', SCHOOL_ID), limit(5000)),
      schoolId: SCHOOL_ID,
      limitCount: 5000,
      onNext: (snap) => {
        const list: LibraryBookItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          const cond: LibraryCondition = (LIBRARY_CONDITION_OPTIONS as readonly string[]).includes(
            d.condition
          )
            ? (d.condition as LibraryCondition)
            : 'Baik';
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            bookCode: String(d.bookCode || ''),
            title: String(d.title || ''),
            category: String(d.category || 'Buku Pelajaran'),
            author: String(d.author || ''),
            totalCopies: typeof d.totalCopies === 'number' ? d.totalCopies : 1,
            availableStock: typeof d.availableStock === 'number' ? d.availableStock : 0,
            condition: cond,
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort((a, b) => a.title.localeCompare(b.title, 'id'));
        setLibraryBooks(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'library_books', false);
      },
    });

    return () => unsubLibraryBooks();
  }, [authReady, firebaseUser, hasVisitedLibraryTab]);

  // Tab-Scoped Listener: ModulKu Archives (heavy markdown & JSON payloads)
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedModulkuTab) return;

    const unsubModulArchives = subscribeFirestoreQuery({
      collectionName: 'modul_archives',
      q: query(collection(db, 'modul_archives'), where('schoolId', '==', SCHOOL_ID), limit(1500)),
      schoolId: SCHOOL_ID,
      limitCount: 1500,
      onNext: (snap) => {
        const list: ModulArchiveItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            title: String(d.title || 'Modul Ajar'),
            mataPelajaran: String(d.mataPelajaran || ''),
            faseKelas: String(d.faseKelas || ''),
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            academicYear: String(d.academicYear || ''),
            bab: String(d.bab || ''),
            topikMateri: String(d.topikMateri || ''),
            authorName: String(d.authorName || ''),
            formDataJson: String(d.formDataJson || ''),
            markdown: String(d.markdown || ''),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort(
          (a, b) =>
            (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0)
        );
        setModulArchives(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'modul_archives', false);
      },
    });

    return () => unsubModulArchives();
  }, [authReady, firebaseUser, hasVisitedModulkuTab]);

  // Tab-Scoped Listener: RaporKu TP Configs (shared by RaporKu, NilaiKu, JurnalKu, KisiSoal)
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedRaporTpTab) return;

    const unsubRaporTpConfigs = subscribeFirestoreQuery({
      collectionName: 'raporku_tp_configs',
      q: query(collection(db, 'raporku_tp_configs'), where('schoolId', '==', SCHOOL_ID), limit(2000)),
      schoolId: SCHOOL_ID,
      limitCount: 2000,
      onNext: (snap) => {
        const list: RaporTpConfig[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          const fase: RaporFase = RAPOR_FASE_OPTIONS.some((f) => f.value === d.fase)
            ? (d.fase as RaporFase)
            : 'Fase A';
          const semester: 'Ganjil' | 'Genap' = d.semester === 'Genap' ? 'Genap' : 'Ganjil';
          const seniBranch: SeniBranch | '' = (SENI_BRANCH_OPTIONS as readonly string[]).includes(
            d.seniBranch
          )
            ? (d.seniBranch as SeniBranch)
            : '';
          const tpItems: RaporTpItem[] = Array.isArray(d.tpItems)
            ? d.tpItems.map((item: Record<string, unknown>, idx: number) => ({
                id: String(item?.id || `tp_${idx + 1}`),
                tingkat: String(item?.tingkat || 'Kelas 1'),
                fase,
                semester,
                description: String(item?.description || ''),
              }))
            : [];
          const tingkat = typeof d.tingkat === 'string' ? d.tingkat.trim() : '';
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            academicYear: String(d.academicYear || ''),
            semester,
            tingkat,
            fase,
            baseSubject: String(d.baseSubject || d.subjectName || ''),
            seniBranch,
            subjectName: String(d.subjectName || ''),
            kkm: typeof d.kkm === 'number' ? d.kkm : 75,
            tpItems,
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        setRaporTpConfigs(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'raporku_tp_configs', false);
      },
    });

    return () => unsubRaporTpConfigs();
  }, [authReady, firebaseUser, hasVisitedRaporTpTab]);

  // Tab-Scoped Listener: RaporKu Grades (shared by RaporKu and NilaiKu for live sync & delete propagation)
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedRaporGradesTab) return;

    const unsubRaporGrades = subscribeFirestoreQuery({
      collectionName: 'raporku_grades',
      q: query(collection(db, 'raporku_grades'), where('schoolId', '==', SCHOOL_ID), limit(10000)),
      schoolId: SCHOOL_ID,
      limitCount: 10000,
      onNext: (snap) => {
        const list: RaporGradeRecord[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          const fase: RaporFase = RAPOR_FASE_OPTIONS.some((f) => f.value === d.fase)
            ? (d.fase as RaporFase)
            : 'Fase A';
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            academicYear: String(d.academicYear || ''),
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            className: normalizeClassLabel(String(d.className || '')),
            fase,
            subjectName: String(d.subjectName || ''),
            studentId: String(d.studentId || ''),
            studentName: String(d.studentName || ''),
            nis: String(d.nis || '-'),
            nisn: String(d.nisn || '-'),
            score: typeof d.score === 'number' ? d.score : 0,
            optimalTpIds: Array.isArray(d.optimalTpIds)
              ? d.optimalTpIds.map((id: unknown) => String(id || '')).filter(Boolean)
              : [],
            improvementTpIds: Array.isArray(d.improvementTpIds)
              ? d.improvementTpIds.map((id: unknown) => String(id || '')).filter(Boolean)
              : [],
            description: String(d.description || ''),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        setRaporGrades(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'raporku_grades', false);
      },
    });

    return () => {
      unsubRaporGrades();
    };
  }, [authReady, firebaseUser, hasVisitedRaporGradesTab]);

  // Tab-Scoped Listeners: RaporKu Supplements & Kokurikuler (once RaporKu tab is visited)
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedRaporkuTab) return;

    const unsubRaporSupplements = subscribeFirestoreQuery({
      collectionName: 'raporku_kelengkapan',
      q: query(collection(db, 'raporku_kelengkapan'), where('schoolId', '==', SCHOOL_ID), limit(5000)),
      schoolId: SCHOOL_ID,
      limitCount: 5000,
      onNext: (snap) => {
        const list: RaporStudentSupplement[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          const extracurriculars: RaporEkskulItem[] = Array.isArray(d.extracurriculars)
            ? d.extracurriculars.slice(0, 5).map((item: Record<string, unknown>) => ({
                name: String(item?.name || ''),
                grade: String(item?.grade || 'Baik'),
                description: String(item?.description || ''),
              }))
            : [];
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            academicYear: String(d.academicYear || ''),
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            className: normalizeClassLabel(String(d.className || '')),
            studentId: String(d.studentId || ''),
            studentName: String(d.studentName || ''),
            nis: String(d.nis || '-'),
            nisn: String(d.nisn || '-'),
            sick: typeof d.sick === 'number' ? d.sick : 0,
            permission: typeof d.permission === 'number' ? d.permission : 0,
            absent: typeof d.absent === 'number' ? d.absent : 0,
            extracurriculars,
            homeroomNote: String(d.homeroomNote || ''),
            heightCm: String(d.heightCm || ''),
            weightKg: String(d.weightKg || ''),
            healthHearing: String(d.healthHearing || ''),
            healthVision: String(d.healthVision || ''),
            healthDental: String(d.healthDental || ''),
            achievementAcademic: String(d.achievementAcademic || ''),
            achievementSports: String(d.achievementSports || ''),
            achievementArts: String(d.achievementArts || ''),
            promotionDecision:
              d.promotionDecision === 'naik' ||
              d.promotionDecision === 'tidak_naik' ||
              d.promotionDecision === 'lulus' ||
              d.promotionDecision === 'tidak_lulus'
                ? d.promotionDecision
                : '',
            promotionTargetClass: String(d.promotionTargetClass || ''),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        setRaporSupplements(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'raporku_kelengkapan', false);
      },
    });

    const unsubKokurikulerActivities = subscribeFirestoreQuery({
      collectionName: 'kokurikuler_activities',
      q: query(collection(db, 'kokurikuler_activities'), where('schoolId', '==', SCHOOL_ID), limit(500)),
      schoolId: SCHOOL_ID,
      limitCount: 500,
      onNext: (snap) => {
        const list: KokurikulerActivity[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            name: String(d.name || ''),
            isActive: Boolean(d.isActive),
            orderIndex: typeof d.orderIndex === 'number' ? d.orderIndex : 0,
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        setKokurikulerActivities(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'kokurikuler_activities', false);
      },
    });

    const unsubKokurikulerRecords = subscribeFirestoreQuery({
      collectionName: 'kokurikuler_records',
      q: query(collection(db, 'kokurikuler_records'), where('schoolId', '==', SCHOOL_ID), limit(5000)),
      schoolId: SCHOOL_ID,
      limitCount: 5000,
      onNext: (snap) => {
        const list: KokurikulerStudentRecord[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            academicYear: String(d.academicYear || ''),
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            className: normalizeClassLabel(String(d.className || '')),
            studentId: String(d.studentId || ''),
            studentName: String(d.studentName || ''),
            nis: String(d.nis || '-'),
            nisn: String(d.nisn || '-'),
            activityId: String(d.activityId || ''),
            activityName: String(d.activityName || ''),
            strengthenedDimensions: Array.isArray(d.strengthenedDimensions)
              ? d.strengthenedDimensions.map((dim: unknown) => String(dim || '')).filter(Boolean)
              : [],
            needsStrengtheningDimensions: Array.isArray(d.needsStrengtheningDimensions)
              ? d.needsStrengtheningDimensions
                  .map((dim: unknown) => String(dim || ''))
                  .filter(Boolean)
              : [],
            selectedActivities: Array.isArray(d.selectedActivities)
              ? (d.selectedActivities as unknown[])
                  .map((item): KokurikulerClassActivityRef | null => {
                    if (!item || typeof item !== 'object') return null;
                    const row = item as Record<string, unknown>;
                    const activityId = String(row.activityId || '').trim();
                    const activityName = String(row.activityName || '').trim();
                    if (!activityId || !activityName) return null;
                    return { activityId, activityName };
                  })
                  .filter((x): x is KokurikulerClassActivityRef => Boolean(x))
              : undefined,
            activityAssessments: Array.isArray(d.activityAssessments)
              ? (d.activityAssessments as unknown[])
                  .map((item): KokurikulerActivityAssessment | null => {
                    if (!item || typeof item !== 'object') return null;
                    const row = item as Record<string, unknown>;
                    const activityId = String(row.activityId || '').trim();
                    const activityName = String(row.activityName || '').trim();
                    if (!activityId || !activityName) return null;
                    return {
                      activityId,
                      activityName,
                      strengthenedDimensions: Array.isArray(row.strengthenedDimensions)
                        ? row.strengthenedDimensions.map((dim) => String(dim || '')).filter(Boolean)
                        : [],
                      needsStrengtheningDimensions: Array.isArray(row.needsStrengtheningDimensions)
                        ? row.needsStrengtheningDimensions
                            .map((dim) => String(dim || ''))
                            .filter(Boolean)
                        : [],
                    };
                  })
                  .filter((x): x is KokurikulerActivityAssessment => Boolean(x))
              : undefined,
            deskripsiRaporKokurikuler:
              typeof d.deskripsiRaporKokurikuler === 'string'
                ? d.deskripsiRaporKokurikuler
                : String(d.narrative || ''),
            narrative: String(d.narrative || ''),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        setKokurikulerRecords(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'kokurikuler_records', false);
      },
    });

    const unsubKokurikulerClassConfigs = subscribeFirestoreQuery({
      collectionName: 'kokurikuler_class_configs',
      q: query(collection(db, 'kokurikuler_class_configs'), where('schoolId', '==', SCHOOL_ID), limit(1000)),
      schoolId: SCHOOL_ID,
      limitCount: 1000,
      onNext: (snap) => {
        const list: KokurikulerClassConfig[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          const kegiatanAktifKelas = Array.isArray(d.kegiatanAktifKelas)
            ? (d.kegiatanAktifKelas as unknown[])
                .map((item): KokurikulerClassActivityRef | null => {
                  if (!item || typeof item !== 'object') return null;
                  const row = item as Record<string, unknown>;
                  const activityId = String(row.activityId || '').trim();
                  const activityName = String(row.activityName || '').trim();
                  if (!activityId || !activityName) return null;
                  return { activityId, activityName };
                })
                .filter((x): x is KokurikulerClassActivityRef => Boolean(x))
            : [];
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            academicYear: String(d.academicYear || ''),
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            className: normalizeClassLabel(String(d.className || '')),
            kegiatanAktifKelas,
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        setKokurikulerClassConfigs(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'kokurikuler_class_configs', false);
      },
    });

    return () => {
      unsubRaporSupplements();
      unsubKokurikulerActivities();
      unsubKokurikulerRecords();
      unsubKokurikulerClassConfigs();
    };
  }, [authReady, firebaseUser, hasVisitedRaporkuTab]);

  // Tab-Scoped Listener: JurnalKu Teaching Journals
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedJurnalkuTab) return;

    const unsubTeachingJournals = subscribeFirestoreQuery({
      collectionName: 'teaching_journals',
      q: query(collection(db, 'teaching_journals'), where('schoolId', '==', SCHOOL_ID), limit(5000)),
      schoolId: SCHOOL_ID,
      limitCount: 5000,
      onNext: (snap) => {
        const list: TeachingJournalEntry[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            academicYear: String(d.academicYear || ''),
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            className: normalizeClassLabel(String(d.className || '')),
            subjectName: String(d.subjectName || ''),
            journalDate: String(d.journalDate || ''),
            jamKe: String(d.jamKe || ''),
            learningObjective: String(d.learningObjective || ''),
            activitySummary: String(d.activitySummary || ''),
            reflectionFollowUp: String(d.reflectionFollowUp || ''),
            teacherName: String(d.teacherName || ''),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort(
          (a, b) =>
            a.journalDate.localeCompare(b.journalDate) ||
            a.jamKe.localeCompare(b.jamKe, 'id', { numeric: true }) ||
            (a.createdAtMs || 0) - (b.createdAtMs || 0)
        );
        setTeachingJournals(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'teaching_journals', false);
      },
    });

    return () => unsubTeachingJournals();
  }, [authReady, firebaseUser, hasVisitedJurnalkuTab]);

  // Tab-Scoped Listener: KisiSoal Question Packets
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedKisisoalTab) return;

    const unsubKisiSoal = subscribeFirestoreQuery({
      collectionName: 'kisi_soal',
      q: query(collection(db, 'kisi_soal'), where('schoolId', '==', SCHOOL_ID), limit(1500)),
      schoolId: SCHOOL_ID,
      limitCount: 1500,
      onNext: (snap) => {
        const list: KisiSoalPacket[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          const rawItems = Array.isArray(d.items) ? (d.items as unknown[]) : [];
          const items: KisiSoalQuestionItem[] = rawItems
            .map((rawItem, idx): KisiSoalQuestionItem | null => {
              if (!rawItem || typeof rawItem !== 'object') return null;
              const row = rawItem as Record<string, unknown>;
              const formatRaw = String(row.format || 'Pilihan Ganda');
              const format: KisiSoalQuestionFormat =
                formatRaw === 'Isian' || formatRaw === 'Essay' ? formatRaw : 'Pilihan Ganda';
              const diffRaw = String(row.difficulty || 'Sedang');
              const difficulty: KisiSoalDifficulty =
                diffRaw === 'Mudah' || diffRaw === 'Sulit' ? diffRaw : 'Sedang';
              return {
                id: String(row.id || `item_${idx + 1}`),
                orderNumber: Number(row.orderNumber) || idx + 1,
                learningObjective: String(row.learningObjective || ''),
                materialTopic: String(row.materialTopic || ''),
                indicator: String(row.indicator || ''),
                format,
                difficulty,
                cognitiveLevel: String(row.cognitiveLevel || 'L2 (C3)'),
                questionText: String(row.questionText || ''),
                optionA: String(row.optionA || ''),
                optionB: String(row.optionB || ''),
                optionC: String(row.optionC || ''),
                optionD: String(row.optionD || ''),
                answerKey: String(row.answerKey || ''),
                scoringRubric: String(row.scoringRubric || ''),
                scoreWeight: Number(row.scoreWeight) || 1,
              };
            })
            .filter((x): x is KisiSoalQuestionItem => Boolean(x));

          const rawTopics = Array.isArray(d.learningTopics)
            ? d.learningTopics.map((t: unknown) => String(t || '').trim()).filter(Boolean)
            : undefined;

          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            title: String(d.title || ''),
            assessmentType: String(d.assessmentType || 'Ulangan Harian') as KisiSoalAssessmentType,
            formatMode: String(d.formatMode || 'Campuran') as KisiSoalFormatMode,
            difficultyMode: String(d.difficultyMode || 'Campuran') as KisiSoalDifficultyMode,
            academicYear: String(d.academicYear || ''),
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            className: normalizeClassLabel(String(d.className || '')),
            subjectName: String(d.subjectName || ''),
            learningMaterial: String(d.learningMaterial || ''),
            learningTopics: rawTopics && rawTopics.length > 0 ? rawTopics : undefined,
            learningObjective: String(d.learningObjective || ''),
            durationMinutes: Number(d.durationMinutes) || 60,
            teacherName: String(d.teacherName || ''),
            teacherNip: String(d.teacherNip || ''),
            items,
            createdBy: d.createdBy,
            updatedBy: d.updatedBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0));
        setKisiSoalPackets(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'kisi_soal', false);
      },
    });

    return () => unsubKisiSoal();
  }, [authReady, firebaseUser, hasVisitedKisisoalTab]);

  // Tab-Scoped Listeners: NilaiKu Configs & Grades
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedNilaikuTab) return;

    const unsubNilaiKuConfigs = subscribeFirestoreQuery({
      collectionName: 'nilaiku_configs',
      q: query(collection(db, 'nilaiku_configs'), where('schoolId', '==', SCHOOL_ID), limit(2000)),
      schoolId: SCHOOL_ID,
      limitCount: 2000,
      onNext: (snap) => {
        const list: NilaiKuConfig[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          const rawFormative = Array.isArray(d.formativeUnits)
            ? (d.formativeUnits as unknown[])
            : [];
          const formativeUnits: NilaiKuFormativeUnit[] = rawFormative
            .map((rawUnit, uIdx): NilaiKuFormativeUnit | null => {
              if (!rawUnit || typeof rawUnit !== 'object') return null;
              const u = rawUnit as Record<string, unknown>;
              const rawTps = Array.isArray(u.tps) ? (u.tps as unknown[]) : [];
              const tps = rawTps
                .map((rawTp, tIdx) => {
                  if (!rawTp || typeof rawTp !== 'object') return null;
                  const tp = rawTp as Record<string, unknown>;
                  return {
                    id: String(tp.id || `tp_${uIdx + 1}_${tIdx + 1}`),
                    code: String(tp.code || `TP ${tIdx + 1}`),
                    label: String(tp.label || `Tujuan Pembelajaran ${tIdx + 1}`),
                  };
                })
                .filter((x): x is { id: string; code: string; label: string } => Boolean(x));
              return {
                id: String(u.id || `lm_f_${uIdx + 1}`),
                title: String(u.title || `Lingkup Materi ${uIdx + 1}`),
                tps:
                  tps.length > 0
                    ? tps
                    : [
                        {
                          id: `tp_${uIdx + 1}_1`,
                          code: 'TP 1',
                          label: 'Tujuan Pembelajaran 1',
                        },
                      ],
              };
            })
            .filter((x): x is NilaiKuFormativeUnit => Boolean(x));

          const rawSummative = Array.isArray(d.summativeUnits)
            ? (d.summativeUnits as unknown[])
            : [];
          const summativeUnits: NilaiKuSummativeUnit[] = rawSummative
            .map((rawUnit, uIdx): NilaiKuSummativeUnit | null => {
              if (!rawUnit || typeof rawUnit !== 'object') return null;
              const u = rawUnit as Record<string, unknown>;
              return {
                id: String(u.id || `lm_s_${uIdx + 1}`),
                title: String(u.title || `LM ${uIdx + 1}`),
              };
            })
            .filter((x): x is NilaiKuSummativeUnit => Boolean(x));

          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            academicYear: String(d.academicYear || ''),
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            className: normalizeClassLabel(String(d.className || '')),
            subjectName: String(d.subjectName || ''),
            formativeUnits:
              formativeUnits.length > 0
                ? formativeUnits
                : [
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
            summativeUnits:
              summativeUnits.length > 0
                ? summativeUnits
                : [{ id: 'lm_s_1', title: 'LM 1' }],
            calculationMode: (d.calculationMode === 'bobot_komponen'
              ? 'bobot_komponen'
              : 'rata_terisi') as NilaiKuCalculationMode,
            formativeWeight: Number.isFinite(Number(d.formativeWeight))
              ? Number(d.formativeWeight)
              : 40,
            summativeWeight: Number.isFinite(Number(d.summativeWeight))
              ? Number(d.summativeWeight)
              : 60,
            kkm:
              typeof d.kkm === 'number' && Number.isFinite(d.kkm)
                ? d.kkm
                : undefined,
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        setNilaiKuConfigs(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'nilaiku_configs', false);
      },
    });

    const unsubNilaiKuGrades = subscribeFirestoreQuery({
      collectionName: 'nilaiku_grades',
      q: query(collection(db, 'nilaiku_grades'), where('schoolId', '==', SCHOOL_ID), limit(10000)),
      schoolId: SCHOOL_ID,
      limitCount: 10000,
      onNext: (snap) => {
        const list: NilaiKuGradeRecord[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;

          const rawFormative = Array.isArray(d.formativeScores)
            ? (d.formativeScores as unknown[])
            : [];
          const formativeScores: NilaiKuFormativeScoreItem[] = rawFormative
            .map((item): NilaiKuFormativeScoreItem | null => {
              if (!item || typeof item !== 'object') return null;
              const row = item as Record<string, unknown>;
              const score = Number(row.score);
              if (!Number.isFinite(score)) return null;
              return {
                unitId: String(row.unitId || ''),
                tpId: String(row.tpId || ''),
                score,
              };
            })
            .filter((x): x is NilaiKuFormativeScoreItem => Boolean(x));

          const rawSummative = Array.isArray(d.summativeUnitScores)
            ? (d.summativeUnitScores as unknown[])
            : [];
          const summativeUnitScores: NilaiKuSummativeScoreItem[] = rawSummative
            .map((item): NilaiKuSummativeScoreItem | null => {
              if (!item || typeof item !== 'object') return null;
              const row = item as Record<string, unknown>;
              const score = Number(row.score);
              if (!Number.isFinite(score)) return null;
              return {
                unitId: String(row.unitId || ''),
                score,
              };
            })
            .filter((x): x is NilaiKuSummativeScoreItem => Boolean(x));

          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            academicYear: String(d.academicYear || ''),
            semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
            className: normalizeClassLabel(String(d.className || '')),
            subjectName: String(d.subjectName || ''),
            studentId: String(d.studentId || ''),
            studentName: String(d.studentName || ''),
            nis: String(d.nis || '-'),
            nisn: String(d.nisn || '-'),
            formativeScores,
            summativeUnitScores,
            stsScore:
              d.stsScore !== null && d.stsScore !== undefined && Number.isFinite(Number(d.stsScore))
                ? Number(d.stsScore)
                : null,
            sasScore:
              d.sasScore !== null && d.sasScore !== undefined && Number.isFinite(Number(d.sasScore))
                ? Number(d.sasScore)
                : null,
            finalScore:
              d.finalScore !== null &&
              d.finalScore !== undefined &&
              Number.isFinite(Number(d.finalScore))
                ? Number(d.finalScore)
                : null,
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        setNilaiKuGrades(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'nilaiku_grades', false);
      },
    });

    return () => {
      unsubNilaiKuConfigs();
      unsubNilaiKuGrades();
    };
  }, [authReady, firebaseUser, hasVisitedNilaikuTab]);

  const userEmailLowerForRoles = (firebaseUser?.email || '').trim().toLowerCase();
  const hasPrincipalStaffRole = Boolean(
    userEmailLowerForRoles &&
      staffRoles.some(
        (r) =>
          r.email.trim().toLowerCase() === userEmailLowerForRoles &&
          r.isActive &&
          r.roleType === 'kepala_sekolah'
      )
  );

  // Subscribe to Teacher Accounts & Special Staff Roles (Admin & Kepala Sekolah see full list)
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const isBootAdmin = Boolean(
      firebaseUser.emailVerified && isBootstrappedAdminEmail(firebaseUser.email)
    );
    const hasAdminOrPrincipalRole =
      isBootAdmin || userProfile?.role === 'admin' || hasPrincipalStaffRole;
    const userEmailLower = (firebaseUser.email || '').trim().toLowerCase();

    const accountsQuery = hasAdminOrPrincipalRole
      ? query(collection(db, 'teacher_accounts'), where('schoolId', '==', SCHOOL_ID), limit(500))
      : query(collection(db, 'teacher_accounts'), where('email', '==', userEmailLower), limit(20));

    const unsubTeacherAccounts = userEmailLower
      ? subscribeFirestoreQuery({
          collectionName: 'teacher_accounts',
          q: accountsQuery,
          schoolId: hasAdminOrPrincipalRole ? SCHOOL_ID : null,
          limitCount: hasAdminOrPrincipalRole ? 500 : 20,
          filterFn: hasAdminOrPrincipalRole
            ? undefined
            : (d) => String(d.email || '').trim().toLowerCase() === userEmailLower,
          onNext: (snap) => {
            const list: TeacherAccountItem[] = [];
            snap.forEach((docSnap) => {
              const d = docSnap.data();
              const createdAtMs =
                typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
              const updatedAtMs =
                typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
              list.push({
                id: docSnap.id,
                schoolId: d.schoolId || SCHOOL_ID,
                teacherName: String(d.teacherName || ''),
                email: String(d.email || ''),
                role: d.role === 'admin' ? 'admin' : 'user',
                isActive: d.isActive !== false,
                assignedClass: normalizeClassLabel(String(d.assignedClass || '')),
                notes: String(d.notes || ''),
                createdBy: d.createdBy,
                createdAtMs,
                updatedAtMs,
              });
            });
            list.sort((a, b) => a.teacherName.localeCompare(b.teacherName, 'id'));
            setTeacherAccounts(list);
          },
          onError: (error) => {
            handleListenerErrorRef.current(error, OperationType.LIST, 'teacher_accounts', false);
          },
        })
      : () => {};

    const unsubStaffRoles = userEmailLower
      ? hasAdminOrPrincipalRole
        ? subscribeFirestoreQuery({
            collectionName: 'staff_roles',
            q: query(collection(db, 'staff_roles'), where('schoolId', '==', SCHOOL_ID), limit(200)),
            schoolId: SCHOOL_ID,
            limitCount: 200,
            onNext: (snap) => {
              const list: StaffRoleEntry[] = [];
              snap.forEach((docSnap) => {
                const d = docSnap.data();
                const updatedAtMs =
                  typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : 0;
                const roleType: StaffSpecialRole =
                  d.roleType === 'kepala_sekolah' ||
                  d.roleType === 'operator_sekolah' ||
                  d.roleType === 'admin_utama' ||
                  d.roleType === 'pustakawan'
                    ? d.roleType
                    : 'none';
                list.push({
                  id: docSnap.id,
                  schoolId: d.schoolId || SCHOOL_ID,
                  email: String(d.email || docSnap.id).toLowerCase(),
                  roleType,
                  teacherName: String(d.teacherName || ''),
                  isActive: d.isActive !== false,
                  updatedAtMs,
                });
              });
              setStaffRoles(list);
            },
            onError: (error) => {
              handleListenerErrorRef.current(error, OperationType.LIST, 'staff_roles', false);
            },
          })
        : subscribeFirestoreDoc({
            collectionName: 'staff_roles',
            docId: userEmailLower,
            ref: doc(db, 'staff_roles', userEmailLower),
            onNext: (docSnap) => {
              if (!docSnap.exists()) {
                setStaffRoles([]);
                return;
              }
              const d = docSnap.data();
              const updatedAtMs =
                typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : 0;
              const roleType: StaffSpecialRole =
                d.roleType === 'kepala_sekolah' ||
                d.roleType === 'operator_sekolah' ||
                d.roleType === 'admin_utama' ||
                d.roleType === 'pustakawan'
                  ? d.roleType
                  : 'none';
              setStaffRoles([
                {
                  id: docSnap.id,
                  schoolId: d.schoolId || SCHOOL_ID,
                  email: String(d.email || docSnap.id).toLowerCase(),
                  roleType,
                  teacherName: String(d.teacherName || ''),
                  isActive: d.isActive !== false,
                  updatedAtMs,
                },
              ]);
            },
            onError: (error) => {
              handleListenerErrorRef.current(
                error,
                OperationType.GET,
                `staff_roles/${userEmailLower}`,
                false
              );
            },
          })
      : () => {};

    return () => {
      unsubTeacherAccounts();
      unsubStaffRoles();
    };
  }, [authReady, firebaseUser, userProfile?.role, hasPrincipalStaffRole]);

  // Tab-Scoped Listener: Registered Google Users (Admin in Settings tab only)
  useEffect(() => {
    if (!authReady || !firebaseUser || !hasVisitedSettingsTab) return;
    const isBootAdmin = Boolean(
      firebaseUser.emailVerified && isBootstrappedAdminEmail(firebaseUser.email)
    );
    const hasAdminRole = isBootAdmin || userProfile?.role === 'admin';
    if (!hasAdminRole) return;

    const unsubRegisteredUsers = subscribeFirestoreQuery({
      collectionName: 'users',
      q: query(collection(db, 'users'), limit(1000)),
      schoolId: null,
      limitCount: 1000,
      onNext: (snap) => {
        const list: UserProfile[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            uid: String(d.uid || docSnap.id),
            email: String(d.email || ''),
            displayName: String(d.displayName || d.email || 'Pengguna'),
            role: d.role === 'admin' ? 'admin' : 'user',
          });
        });
        list.sort((a, b) => a.displayName.localeCompare(b.displayName, 'id'));
        setRegisteredUsers(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'users', false);
      },
    });

    return () => unsubRegisteredUsers();
  }, [authReady, firebaseUser, userProfile?.role, hasVisitedSettingsTab]);

  const recapMonthKey = `${recapYear}-${String(recapMonth).padStart(2, '0')}`;

  const dailyRecords = useMemo(
    () => allAttendanceRecords.filter((r) => r.date === selectedDailyDate),
    [allAttendanceRecords, selectedDailyDate]
  );

  const monthlyRecords = useMemo(
    () => allAttendanceRecords.filter((r) => r.monthKey === recapMonthKey),
    [allAttendanceRecords, recapMonthKey]
  );

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        } else {
          showToast('Browser ini tidak mendukung mode layar penuh otomatis.', 'info');
        }
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      showToast('Mode layar penuh dibatasi oleh pratinjau iframe. Buka Shared App URL untuk layar penuh.', 'info');
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setAuthNotice(null);
    justLoggedInRef.current = true;
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      justLoggedInRef.current = false;
      const code = (err as { code?: string })?.code || '';
      const rawMsg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      if (code === 'auth/popup-closed-by-user' || rawMsg.includes('popup-closed-by-user')) {
        return;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError(
          'Jendela pop-up login diblokir oleh browser. Silakan izinkan pop-up untuk situs ini lalu coba lagi.'
        );
      } else if (code === 'auth/operation-not-supported-in-this-environment') {
        setAuthError(
          'Browser internal (seperti WhatsApp/Telegram) membatasi login Google. Ketuk menu titik tiga dan pilih "Buka di Chrome / Safari".'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'Domain aplikasi belum diizinkan pada pengaturan Firebase Authentication.'
        );
      } else if (code === 'auth/network-request-failed') {
        setAuthError('Koneksi internet diperlukan saat pertama kali masuk dengan akun Google.');
      } else {
        setAuthError(rawMsg);
      }
    }
  };

  const handleLogout = async () => {
    try {
      justLoggedInRef.current = false;
      clearLastActivityMs(firebaseUser?.uid);
      clearCachedVerifiedSession(firebaseUser?.uid);
      setAuthNotice(null);
      await signOut(auth);
      setActiveTab('home');
      setDataMasterOpen(false);
      setAdministrasiSekolahOpen(false);
      setAdministrasiKelasOpen(false);
      setLibraryMenuOpen(false);
      showToast('Anda telah keluar dari sesi aplikasi.', 'info');
    } catch (err) {
      console.error('Logout error:', err);
      showToast('Gagal keluar dari sesi aplikasi. Silakan coba lagi.', 'error');
    }
  };

  const availableClasses = useMemo(
    () =>
      buildAvailableClassList({
        persistedClassList: settings.classList,
        extraClasses: [
          ...allStudents.map((s) => s.className),
          ...teachersList.map((t) => t.assignedClass),
          ...Object.keys(teachersByClass),
          ...lessonSchedules.map((l) => l.className),
          ...teacherAccounts.map((a) => a.assignedClass),
        ],
      }),
    [settings.classList, allStudents, teachersList, teachersByClass, lessonSchedules, teacherAccounts]
  );

  const isBootstrappedAdminAccount = Boolean(
    firebaseUser?.emailVerified && isBootstrappedAdminEmail(firebaseUser.email)
  );

  const isAdminUser =
    userProfile?.role === 'admin' || isBootstrappedAdminAccount;

  const matchedTeacherAccount = useMemo<TeacherAccountItem | undefined>(() => {
    if (!userEmailLowerForRoles) return undefined;
    return (
      teacherAccounts.find(
        (a) => a.email.trim().toLowerCase() === userEmailLowerForRoles && a.isActive
      ) || teacherAccounts.find((a) => a.email.trim().toLowerCase() === userEmailLowerForRoles)
    );
  }, [teacherAccounts, userEmailLowerForRoles]);

  const detectedSpecialRole = useMemo<StaffSpecialRole>(() => {
    if (!firebaseUser || !userEmailLowerForRoles) return 'none';
    if (matchedTeacherAccount && !matchedTeacherAccount.isActive) {
      return 'none';
    }
    return resolveAccountSpecialRole({
      email: userEmailLowerForRoles,
      teacherName:
        matchedTeacherAccount?.teacherName ||
        userProfile?.displayName ||
        firebaseUser.displayName ||
        '',
      notes: matchedTeacherAccount?.notes || '',
      accountRole: matchedTeacherAccount?.role,
      assignedClass: matchedTeacherAccount?.assignedClass,
      teachersList,
      settings,
      staffRoles,
    });
  }, [
    firebaseUser,
    userEmailLowerForRoles,
    matchedTeacherAccount,
    userProfile?.displayName,
    teachersList,
    settings,
    staffRoles,
  ]);

  const currentSpecialRole: StaffSpecialRole = isAdminUser ? 'none' : detectedSpecialRole;
  const canEditSupervision =
    isBootstrappedAdminAccount || isSupervisionAuthorizedRole(detectedSpecialRole);
  const isRegisteredTeacherForSupervision = Boolean(
    !canEditSupervision &&
      matchedTeacherAccount &&
      matchedTeacherAccount.isActive &&
      matchedTeacherAccount.role === 'user'
  );
  const canAccessSupervision = canEditSupervision || isRegisteredTeacherForSupervision;
  const ownStaffTeacherName = useMemo(() => {
    if (!userEmailLowerForRoles) return '';
    const entry = staffRoles.find(
      (r) => r.email.trim().toLowerCase() === userEmailLowerForRoles && r.isActive !== false
    );
    return (entry?.teacherName || '').trim();
  }, [staffRoles, userEmailLowerForRoles]);

  const isPrincipalUser = !isAdminUser && currentSpecialRole === 'kepala_sekolah';
  const isLibrarianUser = !isAdminUser && currentSpecialRole === 'pustakawan';
  const canAccessCirculation = isAdminUser || isPrincipalUser || isLibrarianUser;
  const canManageLibrary = isAdminUser || isLibrarianUser;
  const canAccessMeetings = Boolean(
    isBootstrappedAdminAccount ||
      isAdminUser ||
      (matchedTeacherAccount && matchedTeacherAccount.isActive)
  );
  const canManageAllMeetings = canEditSupervision;

  const loadMeetingMinutes = useCallback(
    async (force = false) => {
      if (!firebaseUser || !canAccessMeetings) return;
      if (!force && meetingMinutesLoadedRef.current) return;
      meetingMinutesLoadedRef.current = true;
      setMeetingMinutesLoading(true);
      try {
        const items = await listMeetingMinutesOnceFromFirestore(300);
        setMeetingMinutes(items);
      } catch (err) {
        meetingMinutesLoadedRef.current = false;
        handleListenerErrorRef.current(err, OperationType.LIST, 'meeting_minutes', false);
      } finally {
        setMeetingMinutesLoading(false);
      }
    },
    [firebaseUser, canAccessMeetings]
  );

  // Lazy one-time fetch for Notulen Rapat (zero ongoing onSnapshot listener to preserve daily quota)
  useEffect(() => {
    if (!authReady || !firebaseUser || !canAccessMeetings) {
      setMeetingMinutes([]);
      meetingMinutesLoadedRef.current = false;
      return;
    }
    if (activeTab === 'meetings') {
      void loadMeetingMinutes(false);
    }
  }, [authReady, firebaseUser, canAccessMeetings, activeTab, loadMeetingMinutes]);

  // Tab-Scoped Listener: Academic Supervisions (Full for Kepala Sekolah/Operator/Admin Utama; Self-Only Recap for Registered Guru)
  useEffect(() => {
    if (!authReady || !firebaseUser || !canAccessSupervision) {
      setAcademicSupervisions([]);
      return;
    }
    if (!hasVisitedSupervisionTab) return;

    const mapSupervisionSnap = (
      snap: { forEach: (cb: (docSnap: { id: string; data: () => Record<string, any> }) => void) => void }
    ): AcademicSupervisionItem[] => {
      const items: AcademicSupervisionItem[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const createdAtMs =
          typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
        const updatedAtMs =
          typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
        const rawScores = Array.isArray(d.scores) ? d.scores : [];
        const normalizedScores = Array.from({ length: SUPERVISION_INDICATOR_COUNT }, (_, i) => {
          const val = Number(rawScores[i]) || 0;
          return val >= 1 && val <= 4 ? Math.round(val) : 0;
        });
        const rawNotes = Array.isArray(d.notes) ? d.notes : [];
        const normalizedNotes = Array.from({ length: SUPERVISION_INDICATOR_COUNT }, (_, i) =>
          String(rawNotes[i] || '')
        );
        const toRtlRow = (arr: unknown): string[] => {
          const listArr = Array.isArray(arr) ? arr : [];
          return [0, 1, 2].map((i) => String(listArr[i] || ''));
        };
        const computed = computeSupervisionSummary(normalizedScores);
        items.push({
          id: docSnap.id,
          schoolId: String(d.schoolId || SCHOOL_ID),
          academicYear: String(d.academicYear || ''),
          semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
          teacherName: String(d.teacherName || ''),
          teacherEmail: d.teacherEmail ? String(d.teacherEmail).trim().toLowerCase() : '',
          teacherNip: String(d.teacherNip || ''),
          classAndSubject: String(d.classAndSubject || ''),
          supervisionDate: String(d.supervisionDate || ''),
          topicMaterial: String(d.topicMaterial || ''),
          scores: normalizedScores,
          notes: normalizedNotes,
          totalScore:
            typeof d.totalScore === 'number' ? d.totalScore : computed.totalScore,
          finalScore:
            typeof d.finalScore === 'number' ? d.finalScore : computed.finalScore,
          predicate: computed.predicate,
          rtlStrengths: toRtlRow(d.rtlStrengths),
          rtlImprovements: toRtlRow(d.rtlImprovements),
          rtlFollowUps: toRtlRow(d.rtlFollowUps),
          mainFollowUp: String(d.mainFollowUp || ''),
          principalName: String(d.principalName || ''),
          principalNip: String(d.principalNip || ''),
          supervisorName: String(d.supervisorName || ''),
          createdBy: d.createdBy ? String(d.createdBy) : undefined,
          createdAtMs,
          updatedAtMs,
        });
      });
      items.sort(
        (a, b) =>
          b.supervisionDate.localeCompare(a.supervisionDate) ||
          a.teacherName.localeCompare(b.teacherName, 'id')
      );
      return items;
    };

    if (canEditSupervision) {
      const unsubSupervisions = subscribeFirestoreQuery({
        collectionName: 'academic_supervisions',
        q: query(
          collection(db, 'academic_supervisions'),
          where('schoolId', '==', SCHOOL_ID),
          limit(500)
        ),
        schoolId: SCHOOL_ID,
        limitCount: 500,
        onNext: (snap) => {
          setAcademicSupervisions(mapSupervisionSnap(snap));
        },
        onError: (error) => {
          handleListenerErrorRef.current(
            error,
            OperationType.LIST,
            'academic_supervisions',
            false
          );
        },
      });

      return () => unsubSupervisions();
    }

    if (!userEmailLowerForRoles) {
      setAcademicSupervisions([]);
      return;
    }

    let byEmailItems: AcademicSupervisionItem[] = [];
    let byNameItems: AcademicSupervisionItem[] = [];

    const publishMergedOwnSupervisions = () => {
      const mergedMap = new Map<string, AcademicSupervisionItem>();
      byNameItems.forEach((item) => mergedMap.set(item.id, item));
      byEmailItems.forEach((item) => mergedMap.set(item.id, item));
      const merged = Array.from(mergedMap.values()).sort(
        (a, b) =>
          b.supervisionDate.localeCompare(a.supervisionDate) ||
          a.teacherName.localeCompare(b.teacherName, 'id')
      );
      setAcademicSupervisions(merged);
    };

    const unsubByEmail = subscribeFirestoreQuery({
      collectionName: 'academic_supervisions',
      q: query(
        collection(db, 'academic_supervisions'),
        where('schoolId', '==', SCHOOL_ID),
        where('teacherEmail', '==', userEmailLowerForRoles),
        limit(100)
      ),
      schoolId: SCHOOL_ID,
      limitCount: 100,
      filterFn: (d) =>
        String(d.teacherEmail || '').trim().toLowerCase() === userEmailLowerForRoles,
      onNext: (snap) => {
        byEmailItems = mapSupervisionSnap(snap);
        publishMergedOwnSupervisions();
      },
      onError: (error) => {
        handleListenerErrorRef.current(
          error,
          OperationType.LIST,
          'academic_supervisions',
          false
        );
      },
    });

    const unsubByName = ownStaffTeacherName
      ? subscribeFirestoreQuery({
          collectionName: 'academic_supervisions',
          q: query(
            collection(db, 'academic_supervisions'),
            where('schoolId', '==', SCHOOL_ID),
            where('teacherName', '==', ownStaffTeacherName),
            limit(100)
          ),
          schoolId: SCHOOL_ID,
          limitCount: 100,
          filterFn: (d) => String(d.teacherName || '').trim() === ownStaffTeacherName,
          onNext: (snap) => {
            byNameItems = mapSupervisionSnap(snap);
            publishMergedOwnSupervisions();
          },
          onError: (error) => {
            handleListenerErrorRef.current(
              error,
              OperationType.LIST,
              'academic_supervisions',
              false
            );
          },
        })
      : () => {};

    return () => {
      unsubByEmail();
      unsubByName();
    };
  }, [
    authReady,
    firebaseUser,
    hasVisitedSupervisionTab,
    canAccessSupervision,
    canEditSupervision,
    userEmailLowerForRoles,
    ownStaffTeacherName,
  ]);

  const handleOpenShortcutTab = (tab: AppTab) => {
    if ((tab === 'ptk' || tab === 'master-students') && !isAdminUser) return;
    if (tab === 'supervision' && !canAccessSupervision) return;
    if (tab === 'meetings' && !canAccessMeetings) return;
    if (tab === 'library-circulation' && !canAccessCirculation) return;
    if (tab === 'library-assets' && !canManageLibrary) return;
    setActiveTab(tab);
    setActiveCustomMenuId(null);
    setMobileSidebarOpen(false);
    if (tab === 'ptk' || tab === 'master-students') {
      setDataMasterOpen(true);
    } else if (
      tab === 'model8355' ||
      tab === 'kartu-nisn' ||
      tab === 'schedules' ||
      tab === 'sarpras' ||
      tab === 'supervision' ||
      tab === 'letters' ||
      tab === 'letter-generator' ||
      tab === 'meetings' ||
      tab === 'documentation'
    ) {
      setAdministrasiSekolahOpen(true);
    } else if (
      tab === 'daily' ||
      tab === 'recap' ||
      tab === 'students' ||
      tab === 'jurnalku' ||
      tab === 'cases' ||
      tab === 'modulku' ||
      tab === 'kisisoal' ||
      tab === 'nilaiku' ||
      tab === 'raporku'
    ) {
      setAdministrasiKelasOpen(true);
    } else if (
      tab === 'library-books' ||
      tab === 'library-circulation' ||
      tab === 'library-assets'
    ) {
      setLibraryMenuOpen(true);
    }
  };

  // Backfill & repair staff_roles automatically when Admin/Kepala Sekolah loads accounts/PTK/settings
  useEffect(() => {
    if (
      !authReady ||
      !firebaseUser ||
      (!isAdminUser && !isPrincipalUser) ||
      teacherAccounts.length === 0
    ) {
      return;
    }

    const existingByEmail = new Map<string, StaffRoleEntry>();
    staffRoles.forEach((r) => existingByEmail.set(r.email.trim().toLowerCase(), r));

    const entriesToSync: Array<{
      email: string;
      roleType: StaffSpecialRole;
      teacherName: string;
      isActive: boolean;
    }> = [];
    teacherAccounts.forEach((acc) => {
      const emailLower = acc.email.trim().toLowerCase();
      if (!emailLower || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) return;

      const existing = existingByEmail.get(emailLower);
      const detected = resolveAccountSpecialRole({
        email: emailLower,
        teacherName: acc.teacherName,
        notes: acc.notes,
        accountRole: acc.role,
        assignedClass: acc.assignedClass,
        teachersList,
        settings,
        staffRoles,
      });

      const cleanTeacherName = acc.teacherName.trim().slice(0, 120);
      const nextRoleType: StaffSpecialRole =
        detected !== 'none' ? detected : existing?.roleType || 'none';
      const needsCreate = !existing;
      const needsUpdate = Boolean(
        existing &&
          (existing.isActive !== acc.isActive ||
            (detected !== 'none' && existing.roleType !== detected) ||
            (cleanTeacherName && (existing.teacherName || '').trim() !== cleanTeacherName))
      );

      if (needsCreate || needsUpdate) {
        entriesToSync.push({
          email: emailLower,
          roleType: nextRoleType,
          teacherName: cleanTeacherName,
          isActive: acc.isActive,
        });
      }
    });

    if (entriesToSync.length === 0) return;
    const fp = entriesToSync
      .map((e) => `${e.email}:${e.roleType}:${e.teacherName}:${e.isActive ? 1 : 0}`)
      .sort()
      .join('|');
    if (fp === syncedStaffRolesFingerprintRef.current) return;
    syncedStaffRolesFingerprintRef.current = fp;

    void syncStaffRolesBatchInFirestore({
      entries: entriesToSync,
      uid: firebaseUser.uid,
    }).catch((err) => {
      console.warn('Sinkronisasi otomatis staff_roles dilewati:', err);
    });
  }, [authReady, firebaseUser, isAdminUser, isPrincipalUser, teacherAccounts, teachersList, settings, staffRoles]);

  // Tab & Role-Guarded Listener: Library Loans (Admin, Kepala Sekolah, Pustakawan)
  useEffect(() => {
    if (!authReady || !firebaseUser || !canAccessCirculation) {
      setLibraryLoans([]);
      return;
    }
    if (!hasVisitedLibraryTab) return;

    const unsubLibraryLoans = subscribeFirestoreQuery({
      collectionName: 'library_loans',
      q: query(collection(db, 'library_loans'), where('schoolId', '==', SCHOOL_ID), limit(5000)),
      schoolId: SCHOOL_ID,
      limitCount: 5000,
      onNext: (snap) => {
        const list: LibraryLoanItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            borrowerType: d.borrowerType === 'guru' ? 'guru' : 'siswa',
            borrowerId: String(d.borrowerId || ''),
            borrowerName: String(d.borrowerName || ''),
            borrowerInfo: String(d.borrowerInfo || ''),
            bookId: String(d.bookId || ''),
            bookCode: String(d.bookCode || ''),
            bookTitle: String(d.bookTitle || ''),
            borrowDate: String(d.borrowDate || ''),
            dueDate: String(d.dueDate || ''),
            returnDate: String(d.returnDate || ''),
            status: d.status === 'Dikembalikan' ? 'Dikembalikan' : 'Dipinjam',
            notes: String(d.notes || ''),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort(
          (a, b) =>
            (a.status === b.status ? 0 : a.status === 'Dipinjam' ? -1 : 1) ||
            b.borrowDate.localeCompare(a.borrowDate) ||
            (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0)
        );
        setLibraryLoans(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'library_loans', false);
      },
    });

    return () => unsubLibraryLoans();
  }, [authReady, firebaseUser, canAccessCirculation, hasVisitedLibraryTab]);

  // Tab & Role-Guarded Listener: Library Non-Book Assets (Admin, Pustakawan)
  useEffect(() => {
    if (!authReady || !firebaseUser || !canManageLibrary) {
      setLibraryAssets([]);
      return;
    }
    if (!hasVisitedLibraryTab) return;

    const unsubLibraryAssets = subscribeFirestoreQuery({
      collectionName: 'library_assets',
      q: query(collection(db, 'library_assets'), where('schoolId', '==', SCHOOL_ID), limit(1500)),
      schoolId: SCHOOL_ID,
      limitCount: 1500,
      onNext: (snap) => {
        const list: LibraryAssetItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAtMs =
            typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
          const updatedAtMs =
            typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : createdAtMs;
          const cond: LibraryCondition = (LIBRARY_CONDITION_OPTIONS as readonly string[]).includes(
            d.condition
          )
            ? (d.condition as LibraryCondition)
            : 'Baik';
          list.push({
            id: docSnap.id,
            schoolId: d.schoolId || SCHOOL_ID,
            assetCode: String(d.assetCode || ''),
            assetName: String(d.assetName || ''),
            quantity: typeof d.quantity === 'number' && d.quantity >= 1 ? d.quantity : 1,
            condition: cond,
            notes: String(d.notes || ''),
            createdBy: d.createdBy,
            createdAtMs,
            updatedAtMs,
          });
        });
        list.sort((a, b) => a.assetName.localeCompare(b.assetName, 'id'));
        setLibraryAssets(list);
      },
      onError: (error) => {
        handleListenerErrorRef.current(error, OperationType.LIST, 'library_assets', false);
      },
    });

    return () => unsubLibraryAssets();
  }, [authReady, firebaseUser, canManageLibrary, hasVisitedLibraryTab]);

  const teacherRestrictedClass = useMemo<ClassName | ''>(() => {
    if (!firebaseUser || isAdminUser) return '';
    const userEmailLower = (firebaseUser.email || '').trim().toLowerCase();
    if (!userEmailLower) return '';
    const matchedAcc =
      teacherAccounts.find(
        (a) => a.email.trim().toLowerCase() === userEmailLower && a.isActive
      ) ||
      teacherAccounts.find((a) => a.email.trim().toLowerCase() === userEmailLower);
    if (!matchedAcc) return '';
    const directCls = normalizeClassLabel(matchedAcc.assignedClass || '');
    if (directCls) return directCls;
    const notesCls = parseAssignedClassFromNotes(matchedAcc.notes || '', availableClasses);
    if (notesCls) return notesCls;
    const accNameLower = matchedAcc.teacherName.trim().toLowerCase();
    if (accNameLower) {
      const matchedPtk = teachersList.find(
        (t) => t.isActive && t.name.trim().toLowerCase() === accNameLower && t.assignedClass
      );
      if (matchedPtk?.assignedClass) {
        return normalizeClassLabel(matchedPtk.assignedClass);
      }
    }
    return '';
  }, [firebaseUser, isAdminUser, teacherAccounts, availableClasses, teachersList]);

  const absensiClasses = useMemo<ClassName[]>(() => {
    if (!isAdminUser && teacherRestrictedClass) {
      return [teacherRestrictedClass];
    }
    return availableClasses;
  }, [isAdminUser, teacherRestrictedClass, availableClasses]);

  const isAbsensiTabCurrent =
    activeTab === 'daily' || activeTab === 'recap' || activeTab === 'students';
  const isTeacherClassLockedTab =
    isAbsensiTabCurrent || activeTab === 'raporku' || activeTab === 'schedules';

  useEffect(() => {
    if (!isAdminUser && teacherRestrictedClass && isTeacherClassLockedTab) {
      if (activeClass !== teacherRestrictedClass) {
        setActiveClass(teacherRestrictedClass);
      }
      return;
    }
    const validPool = isAbsensiTabCurrent ? absensiClasses : availableClasses;
    if (validPool.length > 0 && !validPool.includes(activeClass)) {
      setActiveClass(validPool[0]);
    }
  }, [
    isAdminUser,
    teacherRestrictedClass,
    isTeacherClassLockedTab,
    isAbsensiTabCurrent,
    absensiClasses,
    availableClasses,
    activeClass,
  ]);

  useEffect(() => {
    if (!isAdminUser && teacherRestrictedClass && activeTab === 'sarpras') {
      if (activeSarprasRoom !== teacherRestrictedClass) {
        setActiveSarprasRoom(teacherRestrictedClass);
      }
      return;
    }
    const validRooms = [...availableClasses, ...SARPRAS_SPECIAL_ROOMS];
    if (validRooms.length > 0 && !validRooms.includes(activeSarprasRoom)) {
      setActiveSarprasRoom(validRooms[0]);
    }
  }, [isAdminUser, teacherRestrictedClass, activeTab, availableClasses, activeSarprasRoom]);

  // Sinkronisasi Wali Kelas otomatis dari Data PTK (Rombel Tugas), dengan fallback data homeroom_teachers lama
  const syncedTeachersByClass = useMemo<Partial<Record<ClassName, HomeroomTeacher>>>(() => {
    const merged: Partial<Record<ClassName, HomeroomTeacher>> = { ...teachersByClass };
    availableClasses.forEach((cls) => {
      const activeAssigned = teachersList.filter(
        (t) => t.isActive && t.assignedClass === cls && t.name.trim()
      );
      if (activeAssigned.length > 0) {
        const preferred =
          activeAssigned.find((t) => {
            const pos = t.position.toLowerCase();
            return pos.includes('guru kelas') || pos.includes('wali');
          }) || activeAssigned[0];
        merged[cls] = {
          schoolId: SCHOOL_ID,
          className: cls,
          name: preferred.name.trim(),
          nip: preferred.nip.trim(),
        };
      }
    });
    return merged;
  }, [teachersByClass, teachersList, availableClasses]);

  const activeClassStudents = useMemo(
    () => allStudents.filter((s) => s.className === activeClass),
    [allStudents, activeClass]
  );

  const activeTeacher = syncedTeachersByClass[activeClass];

  const loggedInTeacherIdentity = useMemo<{ name: string; nip: string }>(() => {
    const cleanEmail = (firebaseUser?.email || '').trim().toLowerCase();
    const matchedAcc = cleanEmail
      ? teacherAccounts.find((a) => a.email.trim().toLowerCase() === cleanEmail && a.isActive) ||
        teacherAccounts.find((a) => a.email.trim().toLowerCase() === cleanEmail)
      : undefined;

    const cleanSpace = (val: string) => val.trim().replace(/\s+/g, ' ').toLowerCase();
    const baseName = (val: string) =>
      val.split(',')[0].trim().replace(/\s+/g, ' ').toLowerCase();

    const candidateNames = [
      matchedAcc?.teacherName || '',
      userProfile?.displayName && userProfile.displayName !== 'Pengguna'
        ? userProfile.displayName
        : '',
      firebaseUser?.displayName || '',
    ]
      .map((n) => n.trim())
      .filter(Boolean);

    let matchedPtk: TeacherItem | undefined;
    for (const candidate of candidateNames) {
      const exact = cleanSpace(candidate);
      const base = baseName(candidate);
      matchedPtk =
        teachersList.find((t) => cleanSpace(t.name) === exact) ||
        teachersList.find((t) => base && baseName(t.name) === base);
      if (matchedPtk) break;
    }

    const assignedClass =
      normalizeClassLabel(matchedAcc?.assignedClass || '') || teacherRestrictedClass;
    const homeroomForUser = assignedClass ? syncedTeachersByClass[assignedClass] : undefined;
    if (!matchedPtk && homeroomForUser?.name) {
      matchedPtk = teachersList.find(
        (t) => cleanSpace(t.name) === cleanSpace(homeroomForUser.name)
      );
    }

    const resolvedName =
      matchedAcc?.teacherName?.trim() ||
      verifiedTeacherName ||
      matchedPtk?.name?.trim() ||
      candidateNames[0] ||
      homeroomForUser?.name?.trim() ||
      '';

    const resolvedNip =
      matchedPtk?.nip?.trim() ||
      homeroomForUser?.nip?.trim() ||
      '';

    return {
      name: resolvedName,
      nip: resolvedNip,
    };
  }, [
    firebaseUser,
    teacherAccounts,
    verifiedTeacherName,
    userProfile?.displayName,
    teachersList,
    teacherRestrictedClass,
    syncedTeachersByClass,
  ]);

  const visibleCustomMenus = useMemo(
    () => customMenus.filter((m) => m.isVisible),
    [customMenus]
  );

  const newestCustomMenuId = useMemo(() => {
    if (visibleCustomMenus.length === 0) return null;
    let latest = visibleCustomMenus[0];
    let latestTs = latest.updatedAtMs || latest.createdAtMs || 0;
    visibleCustomMenus.forEach((m) => {
      const ts = m.updatedAtMs || m.createdAtMs || 0;
      if (ts > latestTs) {
        latest = m;
        latestTs = ts;
      }
    });
    return latestTs > 0 ? latest.id : visibleCustomMenus[0].id;
  }, [visibleCustomMenus]);

  const activeCustomMenu = useMemo(
    () => visibleCustomMenus.find((m) => m.id === activeCustomMenuId) || null,
    [visibleCustomMenus, activeCustomMenuId]
  );

  useEffect(() => {
    if (activeTab === 'custom' && !activeCustomMenu) {
      setActiveTab('home');
      setActiveCustomMenuId(null);
    }
  }, [activeTab, activeCustomMenu]);

  useEffect(() => {
    if (
      !isAdminUser &&
      (activeTab === 'ptk' || activeTab === 'master-students' || activeTab === 'homeroom')
    ) {
      setActiveTab('home');
      setDataMasterOpen(false);
    }
  }, [isAdminUser, activeTab]);

  useEffect(() => {
    if (activeTab === 'library-circulation' && !canAccessCirculation) {
      setActiveTab('library-books');
    } else if (activeTab === 'library-assets' && !canManageLibrary) {
      setActiveTab('library-books');
    }
  }, [activeTab, canAccessCirculation, canManageLibrary]);

  useEffect(() => {
    if (activeTab === 'supervision' && !canAccessSupervision) {
      setActiveTab('home');
    } else if (activeTab === 'meetings' && !canAccessMeetings) {
      setActiveTab('home');
    }
  }, [activeTab, canAccessSupervision, canAccessMeetings]);

  useEffect(() => {
    document.title = `${appConfig.appName} — ${settings.schoolName}`;
  }, [appConfig.appName, settings.schoolName]);

  const lastSeenAnnouncementMsRef = useRef<number>(0);
  lastSeenAnnouncementMsRef.current = lastSeenAnnouncementMs;

  useEffect(() => {
    if (activeTab !== 'announcements' || !firebaseUser?.uid) return;
    const maxAnnTs = announcements.reduce(
      (max, item) => Math.max(max, item.updatedAtMs || item.createdAtMs || 0),
      0
    );
    const nextSeen = Math.max(lastSeenAnnouncementMsRef.current, maxAnnTs, Date.now());
    if (nextSeen > lastSeenAnnouncementMsRef.current) {
      lastSeenAnnouncementMsRef.current = nextSeen;
      setLastSeenAnnouncementMs(nextSeen);
      saveSeenAnnouncementMs(firebaseUser.uid, nextSeen);
    }
  }, [activeTab, announcements, firebaseUser?.uid]);

  const unreadAnnouncementsCount = useMemo(() => {
    if (activeTab === 'announcements') return 0;
    return announcements.filter((item) => {
      const ts = item.updatedAtMs || item.createdAtMs || 0;
      return ts > lastSeenAnnouncementMs;
    }).length;
  }, [activeTab, announcements, lastSeenAnnouncementMs]);

  if (!authReady || authVerificationLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#d7dce3] bg-[linear-gradient(155deg,#d3d8e0_0%,#dce0e6_52%,#cdd3dc_100%)]">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-navy-900 border-t-transparent" />
          <p className="mt-3 text-sm font-medium text-slate-600">
            {authVerificationLoading
              ? 'Memverifikasi pendaftaran akun pada sistem sekolah...'
              : 'Memuat sesi dan database sekolah...'}
          </p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <LoginScreen
        onGoogleLogin={handleGoogleLogin}
        developerProfile={developerProfile}
        errorMessage={authError}
        infoMessage={authNotice}
      />
    );
  }

  const uid = firebaseUser.uid;
  const isBootstrappedAdmin = isBootstrappedAdminAccount;
  const isAdmin = isAdminUser;
  const userRoleLabel = isAdmin
    ? 'Admin'
    : isPrincipalUser
    ? 'Kepala Sekolah'
    : isLibrarianUser
    ? 'Pustakawan'
    : 'Guru / User';
  const isAbsensiTab = activeTab === 'daily' || activeTab === 'recap' || activeTab === 'students';
  const isHarianKuTab = isAbsensiTab || activeTab === 'jurnalku';
  const isNilaiRaporTab = activeTab === 'nilaiku' || activeTab === 'raporku';
  const isLibraryTab =
    activeTab === 'library-circulation' ||
    activeTab === 'library-books' ||
    activeTab === 'library-assets';
  const activeLibrarySubTab: LibrarySubTab =
    activeTab === 'library-assets' && canManageLibrary
      ? 'assets'
      : activeTab === 'library-circulation' && canAccessCirculation
      ? 'circulation'
      : 'books';

  return (
    <PrintProvider>
      <div id="app-shell" className="min-h-screen lg:flex lg:h-screen lg:overflow-hidden">
      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar: 11 Rombel */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-[264px] shrink-0 flex-col bg-[linear-gradient(180deg,#091A31_0%,#0F294A_60%,#12375C_100%)] text-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Navigasi Rombongan Belajar"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-0.5 shadow-sm ring-1 ring-white/25">
                <img
                  src={APP_LOGO_URL}
                  alt="Logo Aplikasi SI-NYIUR"
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0">
                {(() => {
                  const brand = splitAppBrandName(appConfig.appName);
                  return (
                    <>
                      <p className="text-base font-extrabold leading-tight tracking-wide text-white">
                        {brand.title}
                      </p>
                      {brand.subtitle && (
                        <p className="mt-0.5 text-[11px] font-medium leading-tight text-blue-100/95">
                          {brand.subtitle}
                        </p>
                      )}
                    </>
                  );
                })()}
                <p className="mt-1 truncate text-[10.5px] text-blue-200/75">{settings.schoolName}</p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-blue-200 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Tutup menu kelas"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-white/10 px-5 py-3 text-xs text-blue-100/80">
          <div className="flex items-center justify-between gap-2">
            <span>TA {settings.academicYear}</span>
            <span aria-hidden="true">·</span>
            <span>Semester {settings.semester}</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4">
          <div className="mb-3 space-y-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('home');
                setActiveCustomMenuId(null);
                setMobileSidebarOpen(false);
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                activeTab === 'home'
                  ? 'bg-white text-navy-900 shadow-sm'
                  : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Home className={`h-4 w-4 shrink-0 ${activeTab === 'home' ? 'text-navy-900' : 'text-blue-300'}`} />
              <span className="truncate">{appConfig.homeLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('announcements');
                setActiveCustomMenuId(null);
                setMobileSidebarOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                activeTab === 'announcements'
                  ? 'bg-white text-navy-900 shadow-sm'
                  : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Megaphone className={`h-4 w-4 shrink-0 ${activeTab === 'announcements' ? 'text-sky-700' : 'text-sky-300'}`} />
                <span className="truncate">Pengumuman</span>
              </span>
              {unreadAnnouncementsCount > 0 && (
                <span
                  aria-label={`${unreadAnnouncementsCount} pengumuman terbaru`}
                  className="ml-2 inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-md bg-amber-400 px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none tabular-nums text-navy-950"
                >
                  {unreadAnnouncementsCount}
                </span>
              )}
            </button>
          </div>

          {isAdmin && (
            <div className="mb-3 space-y-1">
              <button
                type="button"
                onClick={() => setDataMasterOpen((prev) => !prev)}
                aria-expanded={dataMasterOpen}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  dataMasterOpen || activeTab === 'ptk' || activeTab === 'master-students'
                    ? 'bg-white/10 text-white'
                    : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Database className="h-4 w-4 shrink-0 text-indigo-300" />
                  <span className="truncate">Data Master</span>
                </span>
                <span className="ml-2 flex shrink-0 items-center text-blue-200/80">
                  {dataMasterOpen ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </span>
              </button>

              {dataMasterOpen && (
                <div className="mt-1.5 ml-2 space-y-1 border-l border-indigo-300/25 pl-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('ptk');
                      setActiveCustomMenuId(null);
                      setMobileSidebarOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      activeTab === 'ptk'
                        ? 'bg-white text-navy-900 shadow-sm'
                        : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Briefcase className={`h-4 w-4 shrink-0 ${activeTab === 'ptk' ? 'text-indigo-700' : 'text-indigo-300'}`} />
                    <span className="truncate">PTK</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('master-students');
                      setActiveCustomMenuId(null);
                      setMobileSidebarOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      activeTab === 'master-students'
                        ? 'bg-white text-navy-900 shadow-sm'
                        : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <BookOpenCheck className={`h-4 w-4 shrink-0 ${activeTab === 'master-students' ? 'text-indigo-700' : 'text-indigo-300'}`} />
                    <span className="truncate">Siswa</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="mb-3 space-y-1 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={() => setAdministrasiSekolahOpen((prev) => !prev)}
              aria-expanded={administrasiSekolahOpen}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                administrasiSekolahOpen ||
                activeTab === 'model8355' ||
                activeTab === 'kartu-nisn' ||
                activeTab === 'schedules' ||
                activeTab === 'sarpras' ||
                activeTab === 'supervision' ||
                activeTab === 'letters' ||
                activeTab === 'letter-generator' ||
                activeTab === 'meetings' ||
                activeTab === 'documentation'
                  ? 'bg-white/10 text-white'
                  : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Building2 className="h-4 w-4 shrink-0 text-teal-300" />
                <span className="truncate">Administrasi Sekolah</span>
              </span>
              <span className="ml-2 flex shrink-0 items-center text-blue-200/80">
                {administrasiSekolahOpen ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </span>
            </button>

            {administrasiSekolahOpen && (
              <div className="mt-1.5 ml-2 space-y-1 border-l border-teal-300/25 pl-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('model8355');
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    activeTab === 'model8355'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <FileSpreadsheet className={`h-4 w-4 shrink-0 ${activeTab === 'model8355' ? 'text-teal-700' : 'text-teal-300'}`} />
                  <span className="truncate">Model 8355</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('kartu-nisn');
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    activeTab === 'kartu-nisn'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <IdCard className={`h-4 w-4 shrink-0 ${activeTab === 'kartu-nisn' ? 'text-emerald-700' : 'text-emerald-300'}`} />
                  <span className="truncate">Kartu NISN</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('schedules');
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    activeTab === 'schedules'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <CalendarDays className={`h-4 w-4 shrink-0 ${activeTab === 'schedules' ? 'text-teal-700' : 'text-teal-300'}`} />
                  <span className="truncate">Jadwal Pelajaran</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('sarpras');
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    activeTab === 'sarpras'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Boxes className={`h-4 w-4 shrink-0 ${activeTab === 'sarpras' ? 'text-teal-700' : 'text-teal-300'}`} />
                  <span className="truncate">Sarpras</span>
                </button>

                {canAccessSupervision && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('supervision');
                      setActiveCustomMenuId(null);
                      setMobileSidebarOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      activeTab === 'supervision'
                        ? 'bg-white text-navy-900 shadow-sm'
                        : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <ClipboardCheck className={`h-4 w-4 shrink-0 ${activeTab === 'supervision' ? 'text-teal-700' : 'text-teal-300'}`} />
                    <span className="truncate">Supervisi Akademik</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('letters');
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    activeTab === 'letters'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Mail className={`h-4 w-4 shrink-0 ${activeTab === 'letters' ? 'text-teal-700' : 'text-teal-300'}`} />
                  <span className="truncate">Administrasi Surat</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('letter-generator');
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    activeTab === 'letter-generator'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <FilePenLine className={`h-4 w-4 shrink-0 ${activeTab === 'letter-generator' ? 'text-teal-700' : 'text-teal-300'}`} />
                  <span className="truncate">Generator Surat</span>
                </button>

                {canAccessMeetings && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('meetings');
                      setActiveCustomMenuId(null);
                      setMobileSidebarOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      activeTab === 'meetings'
                        ? 'bg-white text-navy-900 shadow-sm'
                        : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <FileText className={`h-4 w-4 shrink-0 ${activeTab === 'meetings' ? 'text-teal-700' : 'text-teal-300'}`} />
                    <span className="truncate">Notulen Rapat</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('documentation');
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    activeTab === 'documentation'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <FolderArchive className={`h-4 w-4 shrink-0 ${activeTab === 'documentation' ? 'text-teal-700' : 'text-teal-300'}`} />
                  <span className="truncate">Dokumentasi</span>
                </button>
              </div>
            )}
          </div>

          <div className="mb-3 space-y-1 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={() => setAdministrasiKelasOpen((prev) => !prev)}
              aria-expanded={administrasiKelasOpen}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                administrasiKelasOpen ||
                activeTab === 'daily' ||
                activeTab === 'recap' ||
                activeTab === 'students' ||
                activeTab === 'jurnalku' ||
                activeTab === 'cases' ||
                activeTab === 'modulku' ||
                activeTab === 'kisisoal' ||
                activeTab === 'nilaiku' ||
                activeTab === 'raporku'
                  ? 'bg-white/10 text-white'
                  : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <BookMarked className="h-4 w-4 shrink-0 text-emerald-300" />
                <span className="truncate">Administrasi Kelas</span>
              </span>
              <span className="ml-2 flex shrink-0 items-center text-blue-200/80">
                {administrasiKelasOpen ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </span>
            </button>

            {administrasiKelasOpen && (
              <div className="mt-1.5 ml-2 space-y-1.5 border-l border-emerald-300/25 pl-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!isHarianKuTab) {
                      setActiveTab('daily');
                    }
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    isHarianKuTab
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <BookOpenCheck className={`h-4 w-4 shrink-0 ${isHarianKuTab ? 'text-sky-700' : 'text-sky-300'}`} />
                  <span className="truncate">HarianKu</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('cases');
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    activeTab === 'cases'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <BookOpen className={`h-4 w-4 shrink-0 ${activeTab === 'cases' ? 'text-rose-700' : 'text-rose-300'}`} />
                  <span className="truncate">Buku Kasus Siswa</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('modulku');
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    activeTab === 'modulku'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <GraduationCap className={`h-4 w-4 shrink-0 ${activeTab === 'modulku' ? 'text-sky-700' : 'text-sky-300'}`} />
                  <span className="truncate">ModulKu</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('kisisoal');
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    activeTab === 'kisisoal'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <FileCheck2 className={`h-4 w-4 shrink-0 ${activeTab === 'kisisoal' ? 'text-amber-700' : 'text-amber-300'}`} />
                  <span className="truncate">KisiSoal</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!isNilaiRaporTab) {
                      setActiveTab('nilaiku');
                    }
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    isNilaiRaporTab
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <ClipboardCheck className={`h-4 w-4 shrink-0 ${isNilaiRaporTab ? 'text-emerald-700' : 'text-emerald-300'}`} />
                  <span className="truncate">NilaiRapor</span>
                </button>
              </div>
            )}
          </div>

          {/* Menu Dropdown Baru: Perpustakaan (Tepat di bawah Administrasi Kelas) */}
          <div className="mb-3 space-y-1 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={() => setLibraryMenuOpen((prev) => !prev)}
              aria-expanded={libraryMenuOpen}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                libraryMenuOpen || isLibraryTab
                  ? 'bg-white/10 text-white'
                  : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Library className="h-4 w-4 shrink-0 text-amber-300" />
                <span className="truncate">Perpustakaan</span>
              </span>
              <span className="ml-2 flex shrink-0 items-center text-blue-200/80">
                {libraryMenuOpen ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </span>
            </button>

            {libraryMenuOpen && (
              <div className="mt-1.5 ml-2 space-y-1 border-l border-amber-300/25 pl-2.5">
                {canAccessCirculation && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('library-circulation');
                      setActiveCustomMenuId(null);
                      setMobileSidebarOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      activeTab === 'library-circulation'
                        ? 'bg-white text-navy-900 shadow-sm'
                        : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <ArrowLeftRight className={`h-4 w-4 shrink-0 ${activeTab === 'library-circulation' ? 'text-amber-700' : 'text-amber-300'}`} />
                    <span className="truncate">Sirkulasi</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('library-books');
                    setActiveCustomMenuId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    activeTab === 'library-books'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <BookCopy className={`h-4 w-4 shrink-0 ${activeTab === 'library-books' ? 'text-amber-700' : 'text-amber-300'}`} />
                  <span className="truncate">Data &amp; Aset Buku</span>
                </button>

                {canManageLibrary && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('library-assets');
                      setActiveCustomMenuId(null);
                      setMobileSidebarOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      activeTab === 'library-assets'
                        ? 'bg-white text-navy-900 shadow-sm'
                        : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Armchair className={`h-4 w-4 shrink-0 ${activeTab === 'library-assets' ? 'text-amber-700' : 'text-amber-300'}`} />
                    <span className="truncate">Aset Perpustakaan Lainnya</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Slot Tersendiri: Menu Tambahan (Terpisah dari Administrasi Sekolah) */}
          <div className="mt-4 border-t border-white/15 pt-4">
            <div className="mb-1.5 px-2 text-xs font-medium text-blue-200/70">
              Fitur Lainnya
            </div>

            <div className="rounded-xl border border-white/15 bg-white/[0.04] p-1.5">
              <button
                type="button"
                onClick={() => setExtraMenusOpen((prev) => !prev)}
                aria-expanded={extraMenusOpen}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  extraMenusOpen || activeTab === 'custom'
                    ? 'bg-white/15 text-white'
                    : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Layers className="h-4 w-4 shrink-0" />
                  <span className="truncate">Menu Tambahan</span>
                </span>
                <span className="ml-2 flex shrink-0 items-center text-blue-200/80">
                  {extraMenusOpen ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </span>
              </button>

              {extraMenusOpen && (
                <div
                  className="mt-1.5 space-y-1 border-t border-white/10 pt-1.5"
                  aria-label="Bilah Menu Tambahan Terbaru"
                >
                  {visibleCustomMenus.length === 0 ? (
                    <div className="rounded-lg bg-white/5 px-3 py-2.5 text-xs text-blue-100/80">
                      <p>Belum ada menu tambahan terbaru.</p>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('settings');
                            setActiveCustomMenuId(null);
                            setMobileSidebarOpen(false);
                          }}
                          className="mt-1.5 font-semibold text-amber-300 underline underline-offset-2 hover:text-amber-200"
                        >
                          Tambah di Pengaturan Sekolah
                        </button>
                      )}
                    </div>
                  ) : (
                    visibleCustomMenus.map((menu) => {
                      const isNewest = menu.id === newestCustomMenuId;
                      if (menu.menuType === 'link' && menu.url) {
                        return (
                          <a
                            key={menu.id}
                            href={menu.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setMobileSidebarOpen(false)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-blue-100/90 transition-colors hover:bg-white/10 hover:text-white"
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <ExternalLink className="h-4 w-4 shrink-0" />
                              <span className="truncate">{menu.title}</span>
                            </span>
                            {isNewest && (
                              <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                                Terbaru
                              </span>
                            )}
                          </a>
                        );
                      }
                      const isActiveCustom = activeTab === 'custom' && activeCustomMenuId === menu.id;
                      return (
                        <button
                          key={menu.id}
                          type="button"
                          onClick={() => {
                            setActiveCustomMenuId(menu.id);
                            setActiveTab('custom');
                            setMobileSidebarOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                            isActiveCustom
                              ? 'bg-white text-navy-900 shadow-sm'
                              : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <FileText className="h-4 w-4 shrink-0" />
                            <span className="truncate">{menu.title}</span>
                          </span>
                          {isNewest && (
                            <span
                              className={`shrink-0 text-[10px] font-semibold uppercase tracking-wide ${
                                isActiveCustom ? 'text-navy-700' : 'text-amber-300'
                              }`}
                            >
                              Terbaru
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Pengaturan Sekolah (Terpisah di Bagian Paling Bawah) */}
          <div className="mt-3 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={() => {
                setActiveTab('settings');
                setActiveCustomMenuId(null);
                setMobileSidebarOpen(false);
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                activeTab === 'settings'
                  ? 'bg-white text-navy-900 shadow-sm'
                  : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Settings className={`h-4 w-4 shrink-0 ${activeTab === 'settings' ? 'text-cyan-800' : 'text-cyan-300'}`} />
              <span className="truncate">{appConfig.settingsLabel}</span>
            </button>
          </div>
        </div>

        {/* Signed-in User Account Card */}
        <div className="border-t border-white/10 px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">
                {userProfile?.displayName || firebaseUser.displayName || 'Pengguna'}
              </p>
              <p className="truncate text-[11px] text-blue-200/80">
                {userRoleLabel} · {firebaseUser.email}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Keluar dari akun"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-blue-100 transition-colors hover:bg-white/20 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-3 border-t border-white/10 pt-2.5 text-[11px] text-blue-200/75">
            Inisiator: <span className="font-medium text-blue-100">Triswanto, S.I.P.</span>
          </p>
        </div>
      </aside>

      {/* Main Workspace */}
      <div
        id="app-main-col"
        className="flex min-w-0 flex-1 flex-col bg-[#d7dce3] bg-[linear-gradient(155deg,#d3d8e0_0%,#dce0e6_52%,#cdd3dc_100%)] lg:overflow-hidden print:bg-white"
      >
        {/* Top Bar (3-Zone Contract) */}
        <header
          className={`no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-4 bg-white/92 px-4 py-3 shadow-[0_1px_2px_rgba(15,41,74,0.04)] backdrop-blur-md sm:px-6 lg:flex-nowrap lg:gap-8 ${
            activeTab === 'announcements'
              ? 'border-b-2 border-sky-500/40'
              : activeTab === 'ptk' || activeTab === 'master-students'
              ? 'border-b-2 border-indigo-500/40'
              : activeTab === 'model8355' ||
                activeTab === 'kartu-nisn' ||
                activeTab === 'schedules' ||
                activeTab === 'sarpras' ||
                activeTab === 'supervision' ||
                activeTab === 'letters' ||
                activeTab === 'letter-generator' ||
                activeTab === 'meetings' ||
                activeTab === 'documentation' ||
                activeTab === 'homeroom'
              ? 'border-b-2 border-teal-500/40'
              : activeTab === 'cases'
              ? 'border-b-2 border-rose-500/40'
              : activeTab === 'daily' ||
                activeTab === 'recap' ||
                activeTab === 'students' ||
                activeTab === 'jurnalku' ||
                activeTab === 'modulku' ||
                activeTab === 'kisisoal' ||
                activeTab === 'nilaiku' ||
                activeTab === 'raporku'
              ? 'border-b-2 border-emerald-500/40'
              : isLibraryTab
              ? 'border-b-2 border-amber-500/45'
              : activeTab === 'settings'
              ? 'border-b-2 border-cyan-600/40'
              : 'border-b border-slate-300/75'
          }`}
        >
          {/* Zone 1: Active Class Context */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
              aria-label="Pilih Kelas"
            >
              <PanelLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-navy-900 sm:text-lg">
                {activeTab === 'home'
                  ? appConfig.homeLabel
                  : activeTab === 'announcements'
                  ? 'Pengumuman'
                  : activeTab === 'ptk'
                  ? 'Data Master PTK'
                  : activeTab === 'master-students'
                  ? 'Buku Induk Siswa'
                  : activeTab === 'settings'
                  ? appConfig.settingsLabel
                  : activeTab === 'jurnalku'
                  ? 'JurnalKu'
                  : activeTab === 'cases'
                  ? 'Buku Kasus Siswa'
                  : activeTab === 'modulku'
                  ? 'ModulKu'
                  : activeTab === 'kisisoal'
                  ? 'KisiSoal'
                  : activeTab === 'nilaiku'
                  ? 'NilaiKu'
                  : activeTab === 'raporku'
                  ? 'RaporKu'
                  : activeTab === 'model8355'
                  ? 'Model 8355'
                  : activeTab === 'kartu-nisn'
                  ? 'Kartu NISN'
                  : activeTab === 'schedules'
                  ? 'Jadwal Pelajaran'
                  : activeTab === 'sarpras'
                  ? 'Sarpras (Sarana & Prasarana)'
                  : activeTab === 'supervision'
                  ? 'Supervisi Akademik'
                  : activeTab === 'letters'
                  ? 'Administrasi Surat'
                  : activeTab === 'letter-generator'
                  ? 'Generator Surat'
                  : activeTab === 'meetings'
                  ? 'Notulen Rapat'
                  : activeTab === 'documentation'
                  ? 'Dokumentasi Kegiatan Sekolah'
                  : activeTab === 'homeroom'
                  ? 'Pengaturan Wali Kelas'
                  : isLibraryTab
                  ? 'Perpustakaan Sekolah'
                  : activeTab === 'custom'
                  ? activeCustomMenu?.title || appConfig.homeLabel
                  : activeClass}
              </h1>
              <p className="truncate text-xs text-slate-500">
                {activeTab === 'schedules'
                  ? `${activeClass}${activeTeacher?.name ? ` · Wali Kelas: ${activeTeacher.name}` : ` · ${settings.schoolName}`}`
                  : activeTab === 'kartu-nisn'
                  ? `Cetak Kartu Identitas Siswa CR80 dari Data Model 8355 · ${settings.schoolName}`
                  : activeTab === 'sarpras'
                  ? `${activeSarprasRoom} · ${settings.schoolName}`
                  : activeTab === 'supervision'
                  ? `Instrumen Penilaian & Rekapitulasi Supervisi Guru · ${settings.schoolName}`
                  : activeTab === 'letters'
                  ? `Arsip Surat Masuk, Keluar & Lainnya · ${settings.schoolName}`
                  : activeTab === 'letter-generator'
                  ? `Template Surat Dinas Statis & Siap Cetak A4/F4 · ${settings.schoolName}`
                  : activeTab === 'meetings'
                  ? `Catatan Rapat, Pertemuan, Bimtek & Tindak Lanjut · ${settings.schoolName}`
                  : activeTab === 'documentation'
                  ? `Arsip Foto Terkompresi & Dokumen PDF Kegiatan · ${settings.schoolName}`
                  : activeTab === 'ptk'
                  ? `Pendidik & Tenaga Kependidikan (Guru / Staf) · ${settings.schoolName}`
                  : activeTab === 'master-students'
                  ? `Database Induk Siswa Lintas Kelas · ${settings.schoolName}`
                  : activeTab === 'modulku'
                  ? `Kurikulum Merdeka Sekolah Dasar (Fase A, B, dan C) · ${settings.schoolName}`
                  : activeTab === 'kisisoal'
                  ? `Penyusun Kisi-Kisi & Soal · ${settings.schoolName}`
                  : activeTab === 'nilaiku'
                  ? `Penginputan Nilai Siswa · ${settings.schoolName}`
                  : activeTab === 'jurnalku'
                  ? `Jurnal Harian Mengajar Guru · ${settings.schoolName}`
                  : activeTab === 'raporku'
                  ? `Pengolahan Rapor Kurikulum Merdeka & Kokurikuler · ${settings.schoolName}`
                  : activeTab === 'library-circulation'
                  ? `Sirkulasi Peminjaman & Pengembalian Buku · ${settings.schoolName}`
                  : activeTab === 'library-books'
                  ? `Data & Aset Buku Perpustakaan · ${settings.schoolName}`
                  : activeTab === 'library-assets'
                  ? `Aset Non-Buku Ruang Perpustakaan · ${settings.schoolName}`
                  : !isAbsensiTab
                  ? settings.schoolName
                  : activeTeacher?.name
                  ? `Wali Kelas: ${activeTeacher.name}`
                  : isAdmin
                  ? 'Wali Kelas: Belum diatur (atur Rombel Tugas di Data Master > PTK)'
                  : 'Wali Kelas: Belum diatur'}
              </p>
            </div>
          </div>

          {/* Zone 3: Clock, Offline, Fullscreen & PWA Install */}
          <div className="order-2 flex shrink-0 items-center gap-2 lg:order-3">
            {appConfig.showLiveClock && <LiveClock variant="header" />}
            <OfflineIndicator />
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              title="Beralih ke mode layar penuh"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Keluar Penuh' : 'Layar Penuh'}</span>
            </button>
            <PWAInstallButton />
          </div>
        </header>

        {/* Scrollable Content */}
        <main id="main-scroll" className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          {firestoreQuotaExceeded && !quotaBannerDismissed && (
            <div className="no-print mx-auto mb-4 flex max-w-[1280px] items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 shadow-sm">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {supabasePermissionDenied
                      ? 'Kuota Baca Harian Firestore Tercapai (Mode Cache Lokal Aktif)'
                      : 'Kuota Harian Firestore Tercapai (Cadangan Supabase Aktif)'}
                  </p>
                  <p className="leading-relaxed text-amber-800">
                    Batas unit baca gratis harian database (50.000/hari) telah tercapai dan akan direset otomatis besok (00.00 waktu Pacific / ~15.00 WIB). Data yang sudah tersimpan tetap dapat dibuka.{' '}
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold underline"
                    >
                      Buka Database di Firebase Console
                    </a>{' '}
                    ·{' '}
                    <a
                      href="https://firebase.google.com/pricing#cloud-firestore"
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold underline"
                    >
                      Info Kuota Spark Plan
                    </a>
                  </p>
                  {supabasePermissionDenied && (
                    <p className="leading-relaxed text-amber-900">
                      Cadangan Supabase (<code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">public.backup_records</code>) belum memiliki izin role <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">anon</code>. Jalankan di Supabase SQL Editor:{' '}
                      <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px]">
                        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.backup_records TO anon, authenticated;
                      </code>
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuotaBannerDismissed(true)}
                className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
                aria-label="Tutup pemberitahuan kuota"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {isHarianKuTab && (
            <div className={`no-print mx-auto mb-5 flex flex-col gap-2.5 rounded-2xl border border-sky-700/80 bg-[linear-gradient(135deg,#0B2D48_0%,#0369A1_60%,#0284C7_100%)] p-2.5 shadow-sm sm:flex-row sm:items-center sm:justify-between ${isFullscreen ? 'max-w-full' : 'max-w-[1280px]'}`}>
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="tablist"
                aria-label="Tab HarianKu"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isAbsensiTab}
                  onClick={() => {
                    if (!isAbsensiTab) setActiveTab('daily');
                  }}
                  className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition-colors sm:text-sm ${
                    isAbsensiTab
                      ? 'bg-white text-sky-900 shadow-sm'
                      : 'text-sky-50 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  <ClipboardCheck className="h-4 w-4 shrink-0" />
                  <span>Absensi</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'jurnalku'}
                  onClick={() => setActiveTab('jurnalku')}
                  className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition-colors sm:text-sm ${
                    activeTab === 'jurnalku'
                      ? 'bg-white text-sky-900 shadow-sm'
                      : 'text-sky-50 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  <NotebookPen className="h-4 w-4 shrink-0" />
                  <span>JurnalKu</span>
                </button>
              </div>

              {isAbsensiTab ? (
                <div className="flex items-center gap-2 border-t border-white/20 pt-2 sm:border-t-0 sm:pt-0">
                  <label htmlFor="harianku-class-select" className="whitespace-nowrap text-xs font-bold text-sky-50">
                    Kelas:
                  </label>
                  <select
                    id="harianku-class-select"
                    value={activeClass}
                    disabled={absensiClasses.length <= 1}
                    onChange={(e) => setActiveClass(e.target.value as ClassName)}
                    className="h-9 min-w-[140px] rounded-lg border border-sky-200/80 bg-white px-3 text-xs font-semibold text-navy-900 focus:border-white focus:outline-none focus:ring-2 focus:ring-white/40 disabled:cursor-default disabled:bg-sky-50 disabled:text-navy-900"
                  >
                    {absensiClasses.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <span className="hidden px-2 text-xs font-semibold text-sky-50/95 sm:inline">
                  Presensi &amp; Jurnal Harian Kelas
                </span>
              )}
            </div>
          )}

          {isNilaiRaporTab && (
            <div className={`no-print mx-auto mb-5 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-700/80 bg-[linear-gradient(135deg,#0B2D48_0%,#0D736B_52%,#059669_100%)] p-2.5 shadow-sm ${isFullscreen ? 'max-w-full' : 'max-w-[1280px]'}`}>
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="tablist"
                aria-label="Tab NilaiRapor"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'nilaiku'}
                  onClick={() => setActiveTab('nilaiku')}
                  className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition-colors sm:text-sm ${
                    activeTab === 'nilaiku'
                      ? 'bg-white text-emerald-900 shadow-sm'
                      : 'text-emerald-50 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  <ClipboardList className="h-4 w-4 shrink-0" />
                  <span>NilaiKu</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'raporku'}
                  onClick={() => setActiveTab('raporku')}
                  className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition-colors sm:text-sm ${
                    activeTab === 'raporku'
                      ? 'bg-white text-emerald-900 shadow-sm'
                      : 'text-emerald-50 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  <Award className="h-4 w-4 shrink-0" />
                  <span>RaporKu</span>
                </button>
              </div>
              <span className="hidden px-2 text-xs font-semibold text-emerald-50/95 sm:inline">
                Nilai &amp; Rapor Kelas
              </span>
            </div>
          )}

          <div id="print-workspace" className={`print-container mx-auto ${isFullscreen ? 'max-w-full' : 'max-w-[1280px]'}`}>
            <Suspense
              fallback={
                <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 p-8">
                  <div className="text-center">
                    <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-navy-900 border-t-transparent" />
                    <p className="mt-2.5 text-xs font-medium text-slate-600">Memuat halaman...</p>
                  </div>
                </div>
              }
            >
            {activeTab === 'home' && (
              <HomeView
                settings={settings}
                appConfig={appConfig}
                developerProfile={developerProfile}
                isDeveloperAccount={isBootstrappedAdmin}
                onSaveDeveloperProfile={async (nextProfile) => {
                  await saveDeveloperProfileInFirestore({ profile: nextProfile, uid });
                  const normalized = normalizeDeveloperProfile({
                    ...nextProfile,
                    schoolId: SCHOOL_ID,
                    updatedAtMs: Date.now(),
                  });
                  setDeveloperProfile(normalized);
                  saveCachedDeveloperProfile(normalized);
                }}
                allStudents={allStudents}
                availableClasses={availableClasses}
                model8355ByStudent={model8355ByStudent}
                customHolidays={customHolidays}
                latestAnnouncement={announcements[0]}
                onOpenAnnouncements={() => {
                  setActiveTab('announcements');
                  setActiveCustomMenuId(null);
                }}
                homeShortcuts={homeShortcuts}
                uid={uid}
                isAdmin={isAdmin}
                canAccessCirculation={canAccessCirculation}
                canManageLibrary={canManageLibrary}
                canAccessSupervision={canAccessSupervision}
                onNavigateTab={handleOpenShortcutTab}
                welcomeUserName={
                  loggedInTeacherIdentity.name ||
                  userProfile?.displayName ||
                  firebaseUser.displayName ||
                  userRoleLabel
                }
                showWelcomeGreeting={!welcomeBannerDismissed}
                onDismissWelcomeGreeting={() => setWelcomeBannerDismissed(true)}
              />
            )}

            {activeTab === 'announcements' && (
              <AnnouncementsView
                announcements={announcements}
                isAdmin={isAdmin}
                authorName={userProfile?.displayName || firebaseUser.displayName || 'Admin Sekolah'}
                schoolName={settings.schoolName}
                uid={uid}
              />
            )}

            {activeTab === 'ptk' && isAdmin && (
              <MasterPtkView
                teachersList={teachersList}
                settings={settings}
                hasExistingSettings={hasExistingSettings}
                availableClasses={availableClasses}
                isAdmin={isAdmin}
                uid={uid}
              />
            )}

            {activeTab === 'master-students' && isAdmin && (
              <MasterStudentsView
                allStudents={allStudents}
                model8355ByStudent={model8355ByStudent}
                promotionRecords={promotionRecords}
                settings={settings}
                availableClasses={availableClasses}
                teachersByClass={syncedTeachersByClass}
                isAdmin={isAdmin}
                recorderName={userProfile?.displayName || firebaseUser.displayName || 'Guru / Admin'}
                uid={uid}
              />
            )}

            {activeTab === 'custom' && activeCustomMenu && (
              <CustomMenuView
                menu={activeCustomMenu}
                schoolName={settings.schoolName}
                onBackHome={() => {
                  setActiveTab('home');
                  setActiveCustomMenuId(null);
                }}
              />
            )}

            {isAbsensiTab && (() => {
              const absensiSubTabsNode = (
                <div
                  className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-emerald-200/80 bg-white/90 p-0.5"
                  role="tablist"
                  aria-label="Submenu Absensi"
                >
                  {(
                    [
                      { id: 'daily', label: appConfig.dailyLabel, Icon: ClipboardCheck },
                      { id: 'recap', label: appConfig.recapLabel, Icon: BarChart3 },
                      {
                        id: 'students',
                        label:
                          !appConfig.studentsLabel ||
                          appConfig.studentsLabel === 'Data Siswa' ||
                          appConfig.studentsLabel === 'Data Siswa Kelas'
                            ? 'Rekap Semester'
                            : appConfig.studentsLabel,
                        Icon: CalendarDays,
                      },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const isActive = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActiveTab(id)}
                        className={`inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                          isActive
                            ? 'bg-sky-700 text-white shadow-xs'
                            : 'text-slate-600 hover:bg-sky-50 hover:text-sky-900'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              );

              if (activeTab === 'daily') {
                return (
                  <DailyAttendanceView
                    activeClass={activeClass}
                    selectedDate={selectedDailyDate}
                    onDateChange={setSelectedDailyDate}
                    students={activeClassStudents}
                    model8355ByStudent={model8355ByStudent}
                    attendanceRecords={dailyRecords}
                    customHolidays={customHolidays}
                    settings={settings}
                    teacher={activeTeacher}
                    uid={uid}
                    absensiSubTabs={absensiSubTabsNode}
                    onGoToStudents={() => {
                      if (isAdmin) {
                        setDataMasterOpen(true);
                        setActiveTab('master-students');
                        setActiveCustomMenuId(null);
                      } else {
                        setActiveTab('recap');
                      }
                    }}
                    onGoToModel8355={() => {
                      setActiveTab('model8355');
                      setActiveCustomMenuId(null);
                    }}
                  />
                );
              }

              if (activeTab === 'recap') {
                return (
                  <RecapView
                    activeClass={activeClass}
                    onClassChange={setActiveClass}
                    allowedClasses={absensiClasses}
                    selectedMonth={recapMonth}
                    selectedYear={recapYear}
                    onMonthChange={setRecapMonth}
                    onYearChange={setRecapYear}
                    students={activeClassStudents}
                    model8355ByStudent={model8355ByStudent}
                    monthlyRecords={monthlyRecords}
                    customHolidays={customHolidays}
                    settings={settings}
                    teacher={activeTeacher}
                    absensiSubTabs={absensiSubTabsNode}
                  />
                );
              }

              return (
                <SemesterRecapView
                  activeClass={activeClass}
                  onClassChange={setActiveClass}
                  allowedClasses={absensiClasses}
                  students={activeClassStudents}
                  model8355ByStudent={model8355ByStudent}
                  allAttendanceRecords={allAttendanceRecords}
                  customHolidays={customHolidays}
                  settings={settings}
                  teacher={activeTeacher}
                  absensiSubTabs={absensiSubTabsNode}
                />
              );
            })()}

            {activeTab === 'settings' && (
              <SettingsView
                settings={settings}
                hasExistingSettings={hasExistingSettings}
                appConfig={appConfig}
                hasExistingAppConfig={hasExistingAppConfig}
                customMenus={customMenus}
                isAdmin={isAdmin}
                isPrincipal={isPrincipalUser}
                isBootstrappedAdmin={isBootstrappedAdmin}
                teachersByClass={syncedTeachersByClass}
                availableClasses={availableClasses}
                teachersList={teachersList}
                teacherAccounts={teacherAccounts}
                staffRoles={staffRoles}
                registeredUsers={registeredUsers}
                allStudents={allStudents}
                attendanceRecords={allAttendanceRecords}
                customHolidays={customHolidays}
                uid={uid}
              />
            )}

            {activeTab === 'homeroom' && isAdmin && (
              <HomeroomSettingsView
                teachersByClass={syncedTeachersByClass}
                existingTeacherClasses={existingTeacherClasses}
                availableClasses={availableClasses}
                uid={uid}
              />
            )}

            {activeTab === 'jurnalku' && (
              <JurnalKuView
                journals={teachingJournals}
                settings={settings}
                allStudents={allStudents}
                availableClasses={availableClasses}
                teachersByClass={syncedTeachersByClass}
                allAttendanceRecords={allAttendanceRecords}
                tpConfigs={raporTpConfigs}
                activeClass={activeClass}
                onClassChange={setActiveClass}
                teacherRestrictedClass={teacherRestrictedClass}
                teacherDisplayName={userProfile?.displayName || firebaseUser.displayName || ''}
                isAdmin={isAdmin}
                uid={uid}
              />
            )}

            {activeTab === 'cases' && (
              <StudentCasesView
                cases={studentCases}
                allStudents={allStudents}
                model8355ByStudent={model8355ByStudent}
                settings={settings}
                availableClasses={availableClasses}
                teachersList={teachersList}
                reporterName={userProfile?.displayName || firebaseUser.displayName || 'Guru / Admin'}
                uid={uid}
              />
            )}

            {activeTab === 'model8355' && (
              <Model8355View
                allStudents={allStudents}
                model8355ByStudent={model8355ByStudent}
                settings={settings}
                availableClasses={availableClasses}
                teachersByClass={syncedTeachersByClass}
                activeClass={activeClass}
                onClassChange={setActiveClass}
                isAdmin={isAdmin}
                uid={uid}
                onGoToMasterStudents={
                  isAdmin
                    ? () => {
                        setDataMasterOpen(true);
                        setActiveTab('master-students');
                        setActiveCustomMenuId(null);
                      }
                    : undefined
                }
              />
            )}

            {activeTab === 'kartu-nisn' && (
              <KartuNisn
                allStudents={allStudents}
                model8355ByStudent={model8355ByStudent}
                settings={settings}
                availableClasses={availableClasses}
                activeClass={activeClass}
                isAdmin={isAdmin}
              />
            )}

            {activeTab === 'schedules' && (
              <LessonSchedulesView
                schedules={lessonSchedules}
                settings={settings}
                availableClasses={availableClasses}
                teachersByClass={syncedTeachersByClass}
                teachersList={teachersList}
                activeClass={activeClass}
                onClassChange={setActiveClass}
                teacherRestrictedClass={teacherRestrictedClass}
                isAdmin={isAdmin}
                uid={uid}
              />
            )}

            {activeTab === 'sarpras' && (
              <SarprasView
                assets={sarprasAssets}
                settings={settings}
                availableClasses={availableClasses}
                teachersByClass={syncedTeachersByClass}
                activeRoom={activeSarprasRoom}
                onRoomChange={setActiveSarprasRoom}
                teacherRestrictedClass={teacherRestrictedClass}
                isAdmin={isAdmin}
                uid={uid}
              />
            )}

            {activeTab === 'supervision' && canAccessSupervision && (
              <SupervisiAkademikView
                supervisions={academicSupervisions}
                settings={settings}
                teachersList={teachersList}
                teacherAccounts={canEditSupervision ? teacherAccounts : []}
                availableClasses={availableClasses}
                canEdit={canEditSupervision}
                supervisorDisplayName={
                  loggedInTeacherIdentity.name ||
                  userProfile?.displayName ||
                  firebaseUser.displayName ||
                  userRoleLabel
                }
                viewerTeacherName={
                  matchedTeacherAccount?.teacherName ||
                  loggedInTeacherIdentity.name ||
                  userProfile?.displayName ||
                  firebaseUser.displayName ||
                  ''
                }
                viewerTeacherEmail={userEmailLowerForRoles}
                uid={uid}
              />
            )}

            {activeTab === 'letters' && (
              <AdministrasiSuratView
                letters={schoolLetters}
                settings={settings}
                userEmail={firebaseUser.email || ''}
                archivedByName={userProfile?.displayName || firebaseUser.displayName || 'Guru / Admin'}
                isAdmin={isAdmin}
                uid={uid}
                onOpenGenerator={() => {
                  setAdministrasiSekolahOpen(true);
                  setActiveTab('letter-generator');
                  setActiveCustomMenuId(null);
                }}
              />
            )}

            {activeTab === 'letter-generator' && (
              <GeneratorSuratView
                settings={settings}
                allStudents={allStudents}
                teachersList={teachersList}
                schoolLetters={schoolLetters}
                model8355ByStudent={model8355ByStudent}
                onOpenArchive={() => {
                  setAdministrasiSekolahOpen(true);
                  setActiveTab('letters');
                  setActiveCustomMenuId(null);
                }}
              />
            )}

            {activeTab === 'meetings' && canAccessMeetings && (
              <MeetingMinutesView
                minutes={meetingMinutes}
                loading={meetingMinutesLoading}
                onRefresh={() => void loadMeetingMinutes(true)}
                onMinutesChange={setMeetingMinutes}
                settings={settings}
                teachersList={teachersList}
                defaultNotetakerName={
                  matchedTeacherAccount?.teacherName ||
                  loggedInTeacherIdentity.name ||
                  userProfile?.displayName ||
                  firebaseUser.displayName ||
                  ''
                }
                canManageAll={canManageAllMeetings}
                uid={uid}
              />
            )}

            {activeTab === 'documentation' && (
              <DocumentationArchiveView
                documentations={schoolDocumentations}
                settings={settings}
                archivedByName={userProfile?.displayName || firebaseUser.displayName || 'Guru / Admin'}
                isAdmin={isAdmin}
                uid={uid}
              />
            )}

            {isLibraryTab && (
              <LibraryView
                activeSubTab={activeLibrarySubTab}
                onSubTabChange={(sub) => {
                  if (sub === 'circulation' && !canAccessCirculation) {
                    setActiveTab('library-books');
                    return;
                  }
                  if (sub === 'assets' && !canManageLibrary) {
                    setActiveTab('library-books');
                    return;
                  }
                  setActiveTab(
                    sub === 'books'
                      ? 'library-books'
                      : sub === 'assets'
                      ? 'library-assets'
                      : 'library-circulation'
                  );
                }}
                books={libraryBooks}
                loans={libraryLoans}
                assets={libraryAssets}
                allStudents={allStudents}
                availableClasses={availableClasses}
                teachersList={teachersList}
                settings={settings}
                isAdmin={isAdmin}
                canAccessCirculation={canAccessCirculation}
                canManageLibrary={canManageLibrary}
                uid={uid}
              />
            )}

            {activeTab === 'modulku' && (
              <ModulKuView
                settings={settings}
                hasExistingSettings={hasExistingSettings}
                teachersList={teachersList}
                defaultTeacherName={
                  loggedInTeacherIdentity.name ||
                  userProfile?.displayName ||
                  firebaseUser.displayName ||
                  ''
                }
                modulArchives={modulArchives}
                isAdmin={isAdmin}
                uid={uid}
              />
            )}

            {activeTab === 'kisisoal' && (
              <KisiSoalView
                packets={kisiSoalPackets}
                settings={settings}
                availableClasses={availableClasses}
                teachersByClass={syncedTeachersByClass}
                teachersList={teachersList}
                tpConfigs={raporTpConfigs}
                activeClass={activeClass}
                onClassChange={setActiveClass}
                teacherRestrictedClass={teacherRestrictedClass}
                defaultTeacherName={
                  loggedInTeacherIdentity.name ||
                  userProfile?.displayName ||
                  firebaseUser.displayName ||
                  ''
                }
                defaultTeacherNip={loggedInTeacherIdentity.nip}
                isAdmin={isAdmin}
                uid={uid}
              />
            )}

            {activeTab === 'nilaiku' && (
              <NilaiKuView
                settings={settings}
                allStudents={allStudents}
                availableClasses={availableClasses}
                activeClass={activeClass}
                onClassChange={setActiveClass}
                teacherRestrictedClass={teacherRestrictedClass}
                tpConfigs={raporTpConfigs}
                nilaiKuConfigs={nilaiKuConfigs}
                nilaiKuGrades={nilaiKuGrades}
                raporGrades={raporGrades}
                isAdmin={isAdmin}
                uid={uid}
              />
            )}

            {activeTab === 'raporku' && (
              <RaporKuView
                settings={settings}
                allStudents={allStudents}
                availableClasses={availableClasses}
                teachersByClass={syncedTeachersByClass}
                allAttendanceRecords={allAttendanceRecords}
                customHolidays={customHolidays}
                tpConfigs={raporTpConfigs}
                raporGrades={raporGrades}
                raporSupplements={raporSupplements}
                kokurikulerActivities={kokurikulerActivities}
                kokurikulerRecords={kokurikulerRecords}
                kokurikulerClassConfigs={kokurikulerClassConfigs}
                nilaiKuConfigs={nilaiKuConfigs}
                nilaiKuGrades={nilaiKuGrades}
                activeClass={activeClass}
                onClassChange={setActiveClass}
                teacherRestrictedClass={teacherRestrictedClass}
                isAdmin={isAdmin}
                uid={uid}
              />
            )}
            </Suspense>
          </div>
        </main>
      </div>
    </div>
    </PrintProvider>
  );
}
