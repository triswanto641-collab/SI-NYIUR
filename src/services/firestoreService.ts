import {
  collection,
  doc,
  limit,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  auth,
  db,
  extractErrorText,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  resilientCheckDocExists,
  resilientCheckDocExistsLocalOnly,
  resilientDeleteDoc,
  resilientGetDoc,
  resilientGetDocs,
  resilientRunTransaction,
  resilientSetDoc,
  resilientUpdateDoc,
  resilientWriteBatch,
  type ResilientWriteBatch,
} from './resilientFirestore';
import { getCachedCollectionEntries } from './supabaseBackup';
import {
  buildPromotionRecordId,
  CLASS_LIST,
  classToSlug,
  computeSupervisionSummary,
  DEFAULT_APP_CONFIG,
  DOCUMENTATION_CATEGORIES,
  generateSafeId,
  getLocalDateISO,
  HOME_SHORTCUT_ICONS,
  HOME_SHORTCUT_TARGET_OPTIONS,
  HOME_SHORTCUT_THEMES,
  isBootstrappedAdminEmail,
  LETTER_TYPES,
  MEETING_CATEGORIES,
  LIBRARY_BOOK_CATEGORIES,
  LIBRARY_CONDITION_OPTIONS,
  buildRaporGradeDocId,
  buildRaporSupplementDocId,
  buildRaporTpConfigId,
  buildKokurikulerClassConfigDocId,
  buildKokurikulerRecordDocId,
  buildNilaiKuConfigId,
  buildNilaiKuGradeDocId,
  getFaseFromTingkat,
  getSuggestedCognitiveLevel,
  KISI_SOAL_ASSESSMENT_TYPES,
  KISI_SOAL_DIFFICULTIES,
  KISI_SOAL_DIFFICULTY_MODES,
  KISI_SOAL_FORMAT_MODES,
  KISI_SOAL_QUESTION_FORMATS,
  normalizeClassLabel,
  PROFIL_LULUSAN_DIMENSI,
  SARPRAS_SPECIAL_ROOMS,
  SCHEDULE_DAYS,
  SARPRAS_ROOMS,
  SCHOOL_ID,
  SENI_BRANCH_OPTIONS,
  SUPERVISION_INDICATOR_COUNT,
  type AppConfig,
  type AttendanceRecord,
  type AttendanceStatus,
  type ClassName,
  type DeveloperProfile,
  type DocumentationCategory,
  type DocumentationDraftFile,
  type DocumentationFileItem,
  type HomeroomTeacher,
  type HomeShortcutIconName,
  type HomeShortcutTheme,
  type HomeShortcutType,
  type KisiSoalAssessmentType,
  type KisiSoalDifficulty,
  type KisiSoalDifficultyMode,
  type KisiSoalFormatMode,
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
  type LibraryBookCategory,
  type LibraryBookItem,
  type LibraryBorrowerType,
  type LibraryCondition,
  type MeetingCategory,
  type MeetingFollowUpItem,
  type MeetingMinutesItem,
  type MeetingStatus,
  type Model8355Entry,
  type NilaiKuCalculationMode,
  type NilaiKuConfig,
  type NilaiKuFormativeScoreItem,
  type NilaiKuFormativeUnit,
  type NilaiKuGradeRecord,
  type NilaiKuSummativeScoreItem,
  type NilaiKuSummativeUnit,
  type PromotionOutcome,
  type RaporEkskulItem,
  type RaporFase,
  type RaporGradeRecord,
  type RaporStudentSupplement,
  type RaporTpConfig,
  type RaporTpItem,
  type SarprasAssetItem,
  type SarprasCondition,
  type SarprasRoom,
  type ScheduleDay,
  type SchoolDocumentation,
  type SchoolLetter,
  type SchoolSettings,
  type SeniBranch,
  type StaffSpecialRole,
  type Student,
  type TeacherItem,
  type UserProfile,
} from '../types';
import {
  createCoverThumbnailFromDataUrl,
  MAX_DOCUMENTATION_PHOTOS,
  MAX_DOCUMENTATION_TOTAL_FILES,
} from '../utils/documentationCompression';
import type {
  LibraryAssetImportRow,
  LibraryBookImportRow,
} from '../utils/excelLibraryParser';
import type { SarprasImportRow } from '../utils/excelSarprasParser';
import { decompressGzipDataUrlIfNeeded } from '../utils/fileCompression';
import {
  LETTER_CHUNK_MAX_CHARS,
  MAX_LETTER_CHUNKS,
} from '../utils/letterAttachmentPreview';

function clampStr(value: string | undefined | null, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

function isNotFoundFirestoreError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code || '';
  const msg = extractErrorText(error).toLowerCase();
  return (
    code === 'not-found' ||
    msg.includes('no document to update') ||
    msg.includes('not_found') ||
    msg.includes('not-found')
  );
}

function isPermissionDeniedFirestoreError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code || '';
  const msg = extractErrorText(error).toLowerCase();
  return (
    code === 'permission-denied' ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

async function checkDocExistsOnServer(ref: ReturnType<typeof doc>): Promise<boolean> {
  return resilientCheckDocExists(ref);
}

async function safeReplaceLegacyDocInFirestore(params: {
  ref: ReturnType<typeof doc>;
  createPayload: Record<string, unknown>;
  expectedImmutable?: Record<string, unknown>;
  requiredParentRef?: ReturnType<typeof doc>;
  originalError: unknown;
}): Promise<void> {
  const { ref, createPayload, expectedImmutable, requiredParentRef, originalError } = params;
  let snap: Awaited<ReturnType<typeof resilientGetDoc>> | null = null;
  try {
    snap = await resilientGetDoc(ref);
  } catch (readErr) {
    if (!isNotFoundFirestoreError(readErr)) {
      throw originalError;
    }
  }

  if (!snap || !snap.exists()) {
    if (requiredParentRef) {
      const parentExists = await checkDocExistsOnServer(requiredParentRef).catch(() => false);
      if (!parentExists) {
        throw originalError;
      }
    }
    await resilientSetDoc(ref, createPayload);
    return;
  }

  const existingData = snap.data() as Record<string, unknown>;
  const hasValidBaseSchema =
    existingData.schoolId === SCHOOL_ID &&
    typeof existingData.createdBy === 'string' &&
    existingData.createdBy.length > 0 &&
    existingData.createdAt != null;

  const immutableMismatch = expectedImmutable
    ? Object.entries(expectedImmutable).some(([key, val]) => existingData[key] !== val)
    : false;

  // Never delete a valid existing record if immutable keys already match
  if (hasValidBaseSchema && !immutableMismatch) {
    throw originalError;
  }

  if (requiredParentRef) {
    const parentExists = await checkDocExistsOnServer(requiredParentRef).catch(() => false);
    if (!parentExists) {
      throw originalError;
    }
  }

  await resilientDeleteDoc(ref);
  await resilientSetDoc(ref, createPayload);
}

export async function ensureUserProfile(
  user: User,
  options?: { knownIsAdmin?: boolean }
): Promise<UserProfile> {
  const userRef = doc(db, 'users', user.uid);
  const email = clampStr(user.email, 200) || 'pengguna@sekolah.id';
  const displayName = clampStr(user.displayName, 120) || email.split('@')[0] || 'Pengguna';
  const isBootAdmin = isBootstrappedAdminEmail(email) && user.emailVerified;

  try {
    const snap = await resilientGetDoc(userRef);
    let isExplicitAdmin = isBootAdmin || Boolean(options?.knownIsAdmin);

    if (!isExplicitAdmin && options?.knownIsAdmin === undefined) {
      try {
        const adminSnap = await resilientGetDoc(doc(db, 'admins', user.uid));
        if (adminSnap.exists()) isExplicitAdmin = true;
      } catch {
        // Ignore if not admin
      }
    }

    if (!snap.exists()) {
      const role: 'admin' | 'user' = isBootAdmin ? 'admin' : 'user';
      await resilientSetDoc(userRef, {
        uid: user.uid,
        email,
        displayName,
        role,
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
      return {
        uid: user.uid,
        email,
        displayName,
        role: isExplicitAdmin ? 'admin' : role,
      };
    }

    const existing = snap.data();
    const lastLoginMs =
      typeof existing.lastLoginAt?.toMillis === 'function' ? existing.lastLoginAt.toMillis() : 0;
    const needsRoleUpgrade = isBootAdmin && existing.role !== 'admin';
    const shouldRefreshProfile =
      needsRoleUpgrade ||
      existing.displayName !== displayName ||
      lastLoginMs === 0 ||
      Date.now() - lastLoginMs > 24 * 60 * 60 * 1000;

    if (shouldRefreshProfile) {
      await resilientUpdateDoc(userRef, {
        displayName,
        ...(needsRoleUpgrade ? { role: 'admin' } : {}),
        lastLoginAt: serverTimestamp(),
      });
    }

    const resolvedRole: 'admin' | 'user' = isExplicitAdmin ? 'admin' : 'user';

    return {
      uid: user.uid,
      email: existing.email || email,
      displayName,
      role: resolvedRole,
    };
  } catch (error) {
    console.warn('Sync profil pengguna ditunda (menggunakan profil lokal sementara):', error);
    return {
      uid: user.uid,
      email,
      displayName,
      role: isBootAdmin || Boolean(options?.knownIsAdmin) ? 'admin' : 'user',
    };
  }
}

function sanitizeSchoolMediaDataUrl(val: string | undefined | null): string {
  const clean = String(val ?? '').trim();
  if (!clean) return '';
  if (clean.length > 450000) return '';
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(clean)) {
    return clean;
  }
  return '';
}

function clampScaleNumber(val: number | undefined | null, fallback = 1): number {
  const num = Number(val ?? fallback);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(2, Math.max(0.5, Math.round(num * 100) / 100));
}

function clampOffsetXNumber(val: number | undefined | null, fallback = 0): number {
  const num = Number(val ?? fallback);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(60, Math.max(-60, Math.round(num)));
}

function clampOffsetNumber(val: number | undefined | null, fallback = 0): number {
  const num = Number(val ?? fallback);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(30, Math.max(-30, Math.round(num)));
}

export async function saveSchoolSettingsAndTeachers(params: {
  settings: SchoolSettings;
  hasExistingSettings: boolean;
  teachers: Record<ClassName, { name: string; nip: string }>;
  existingTeacherClasses: Set<ClassName>;
  classes?: ClassName[];
  uid: string;
}): Promise<void> {
  const { settings, hasExistingSettings, teachers, existingTeacherClasses, classes, uid } = params;
  const effectiveUid = auth.currentUser?.uid || uid;
  const settingsRef = doc(db, 'school_settings', 'main');

  const safeSettings = {
    schoolName: clampStr(settings.schoolName, 150) || 'SD Negeri',
    schoolAddress: clampStr(settings.schoolAddress, 250),
    city: clampStr(settings.city, 100) || 'Jakarta',
    academicYear: clampStr(settings.academicYear, 30) || '2026/2027',
    semester: settings.semester === 'Genap' ? 'Genap' : 'Ganjil',
    principalName: clampStr(settings.principalName, 120),
    principalNip: clampStr(settings.principalNip, 40),
    logoSekolah: sanitizeSchoolMediaDataUrl(settings.logoSekolah),
    ttdKepsek: sanitizeSchoolMediaDataUrl(settings.ttdKepsek),
    ttdKepsekScale: clampScaleNumber(settings.ttdKepsekScale, 1),
    ttdKepsekOffsetX: clampOffsetXNumber(settings.ttdKepsekOffsetX, 0),
    ttdKepsekOffsetY: clampOffsetNumber(settings.ttdKepsekOffsetY, 0),
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (hasExistingSettings) {
      try {
        await resilientUpdateDoc(settingsRef, safeSettings);
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(settingsRef, {
            schoolId: SCHOOL_ID,
            ...safeSettings,
          });
        } else {
          throw updateErr;
        }
      }
    } else {
      await resilientSetDoc(settingsRef, {
        schoolId: SCHOOL_ID,
        ...safeSettings,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'school_settings/main');
  }

  const targetClasses = classes && classes.length > 0 ? classes : [...CLASS_LIST];
  await saveHomeroomTeachersOnly({
    teachers,
    existingTeacherClasses,
    classes: targetClasses,
    uid: effectiveUid,
  });
}

export async function saveSchoolSettingsOnly(params: {
  settings: SchoolSettings;
  hasExistingSettings: boolean;
  uid: string;
}): Promise<void> {
  const { settings, hasExistingSettings, uid } = params;
  const effectiveUid = auth.currentUser?.uid || uid;
  const settingsRef = doc(db, 'school_settings', 'main');

  const safeSettings = {
    schoolName: clampStr(settings.schoolName, 150) || 'SD Negeri',
    schoolAddress: clampStr(settings.schoolAddress, 250),
    city: clampStr(settings.city, 100) || 'Jakarta',
    academicYear: clampStr(settings.academicYear, 30) || '2026/2027',
    semester: settings.semester === 'Genap' ? 'Genap' : 'Ganjil',
    principalName: clampStr(settings.principalName, 120),
    principalNip: clampStr(settings.principalNip, 40),
    logoSekolah: sanitizeSchoolMediaDataUrl(settings.logoSekolah),
    ttdKepsek: sanitizeSchoolMediaDataUrl(settings.ttdKepsek),
    ttdKepsekScale: clampScaleNumber(settings.ttdKepsekScale, 1),
    ttdKepsekOffsetX: clampOffsetXNumber(settings.ttdKepsekOffsetX, 0),
    ttdKepsekOffsetY: clampOffsetNumber(settings.ttdKepsekOffsetY, 0),
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (hasExistingSettings) {
      try {
        await resilientUpdateDoc(settingsRef, safeSettings);
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(settingsRef, {
            schoolId: SCHOOL_ID,
            ...safeSettings,
          });
        } else {
          throw updateErr;
        }
      }
    } else {
      await resilientSetDoc(settingsRef, {
        schoolId: SCHOOL_ID,
        ...safeSettings,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'school_settings/main');
  }
}

export async function saveHomeroomTeachersOnly(params: {
  teachers: Record<ClassName, { name: string; nip: string }>;
  existingTeacherClasses: Set<ClassName>;
  existingTeachersByClass?: Partial<Record<ClassName, HomeroomTeacher>>;
  classes?: ClassName[];
  uid: string;
}): Promise<number> {
  const { teachers, existingTeacherClasses, existingTeachersByClass, classes, uid } = params;
  const effectiveUid = auth.currentUser?.uid || uid;
  const targetClasses = classes && classes.length > 0 ? classes : [...CLASS_LIST];

  const changedClasses = targetClasses.filter((cls) => {
    if (!existingTeacherClasses.has(cls) || !existingTeachersByClass?.[cls]) {
      return true;
    }
    const tData = teachers[cls] || { name: '', nip: '' };
    const nextName = clampStr(tData.name, 120);
    const nextNip = clampStr(tData.nip, 40);
    const prevName = clampStr(existingTeachersByClass[cls]?.name, 120);
    const prevNip = clampStr(existingTeachersByClass[cls]?.nip, 40);
    return nextName !== prevName || nextNip !== prevNip;
  });

  if (changedClasses.length === 0) {
    return 0;
  }

  const ops: Array<(batch: ResilientWriteBatch) => void> = changedClasses.map((cls) => {
    const slug = classToSlug(cls);
    const tRef = doc(db, 'homeroom_teachers', slug);
    const tData = teachers[cls] || { name: '', nip: '' };
    const safeTeacher = {
      name: clampStr(tData.name, 120),
      nip: clampStr(tData.nip, 40),
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    };
    return (batch) => {
      if (existingTeacherClasses.has(cls)) {
        batch.update(tRef, safeTeacher);
      } else {
        batch.set(tRef, {
          schoolId: SCHOOL_ID,
          className: cls,
          ...safeTeacher,
        });
      }
    };
  });

  try {
    await commitBatchedOperations(ops, 'homeroom_teachers', 10);
    return changedClasses.length;
  } catch (batchErr) {
    for (const cls of changedClasses) {
      const slug = classToSlug(cls);
      const tRef = doc(db, 'homeroom_teachers', slug);
      const tData = teachers[cls] || { name: '', nip: '' };
      const updatePayload = {
        name: clampStr(tData.name, 120),
        nip: clampStr(tData.nip, 40),
        updatedBy: effectiveUid,
        updatedAt: serverTimestamp(),
      };
      const createPayload = {
        schoolId: SCHOOL_ID,
        className: cls,
        ...updatePayload,
      };
      try {
        if (existingTeacherClasses.has(cls)) {
          try {
            await resilientUpdateDoc(tRef, updatePayload);
          } catch (updateErr) {
            if (isNotFoundFirestoreError(updateErr)) {
              await resilientSetDoc(tRef, createPayload);
            } else {
              throw updateErr;
            }
          }
        } else {
          await resilientSetDoc(tRef, createPayload);
        }
      } catch (singleErr) {
        handleFirestoreError(singleErr || batchErr, OperationType.WRITE, `homeroom_teachers/${slug}`);
      }
    }
    return changedClasses.length;
  }
}

export async function createStudentInFirestore(params: {
  className: ClassName;
  nis: string;
  nisn: string;
  name: string;
  orderIndex: number;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('stu');
  const path = `students/${id}`;
  const safeClass = normalizeClassLabel(params.className) || params.className;
  try {
    await resilientSetDoc(doc(db, 'students', id), {
      schoolId: SCHOOL_ID,
      className: safeClass,
      nis: clampStr(params.nis, 30) || '-',
      nisn: clampStr(params.nisn, 30) || '-',
      name: clampStr(params.name, 120) || 'Siswa',
      orderIndex: Math.max(0, Math.min(100000, Math.floor(params.orderIndex))),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudentInFirestore(params: {
  studentId: string;
  className: ClassName;
  nis: string;
  nisn: string;
  name: string;
  orderIndex: number;
  uid: string;
}): Promise<void> {
  const path = `students/${params.studentId}`;
  const safeClass = normalizeClassLabel(params.className) || params.className;
  try {
    await resilientUpdateDoc(doc(db, 'students', params.studentId), {
      className: safeClass,
      nis: clampStr(params.nis, 30) || '-',
      nisn: clampStr(params.nisn, 30) || '-',
      name: clampStr(params.name, 120) || 'Siswa',
      orderIndex: Math.max(0, Math.min(100000, Math.floor(params.orderIndex))),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function commitBatchedOperations(
  ops: Array<(batch: ResilientWriteBatch) => void>,
  errorPath: string,
  chunkSize: number = 400
): Promise<void> {
  const safeChunk = Math.max(1, Math.min(400, chunkSize));
  for (let i = 0; i < ops.length; i += safeChunk) {
    const batch = resilientWriteBatch();
    const slice = ops.slice(i, i + safeChunk);
    slice.forEach((fn) => fn(batch));
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, errorPath);
    }
  }
}

export async function deleteStudentAndAttendance(studentId: string): Promise<void> {
  try {
    const cachedAttendance = getCachedCollectionEntries('attendance', SCHOOL_ID);
    const ops: Array<(batch: ResilientWriteBatch) => void> = [];
    if (cachedAttendance.length > 0) {
      cachedAttendance.forEach((entry) => {
        if (entry.data.studentId === studentId) {
          ops.push((b) => b.delete(doc(db, 'attendance', entry.id)));
        }
      });
    } else {
      const attSnap = await resilientGetDocs(
        query(collection(db, 'attendance'), where('schoolId', '==', SCHOOL_ID)),
        { collectionName: 'attendance' }
      );
      attSnap.forEach((d) => {
        if (d.data().studentId === studentId) {
          ops.push((b) => b.delete(d.ref));
        }
      });
    }
    ops.push((b) => b.delete(doc(db, 'students', studentId)));
    await commitBatchedOperations(ops, `students/${studentId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `students/${studentId}`);
  }

  // Cleanup Model 8355 best-effort using already-booted cache to avoid full collection reads
  try {
    const cachedModels = getCachedCollectionEntries('model_8355', SCHOOL_ID);
    const modelOps: Array<(batch: ResilientWriteBatch) => void> = [];
    if (cachedModels.length > 0) {
      cachedModels.forEach((entry) => {
        if (entry.id === studentId || entry.data.studentId === studentId) {
          modelOps.push((b) => b.delete(doc(db, 'model_8355', entry.id)));
        }
      });
    } else {
      modelOps.push((b) => b.delete(doc(db, 'model_8355', studentId)));
    }
    if (modelOps.length > 0) {
      await commitBatchedOperations(modelOps, `model_8355/${studentId}`);
    }
  } catch {
    // Non-admin teachers do not hold write access on model_8355
  }
}

export async function clearClassStudentsAndAttendance(
  className: ClassName,
  classStudents: Student[]
): Promise<void> {
  const studentIdSet = new Set(classStudents.map((s) => s.id));
  const safeTargetClass = normalizeClassLabel(className) || className;
  try {
    const cachedAttendance = getCachedCollectionEntries('attendance', SCHOOL_ID);
    const ops: Array<(batch: ResilientWriteBatch) => void> = [];
    if (cachedAttendance.length > 0) {
      cachedAttendance.forEach((entry) => {
        const recClass =
          normalizeClassLabel(String(entry.data.className || '')) || String(entry.data.className || '');
        if (recClass === safeTargetClass || studentIdSet.has(String(entry.data.studentId || ''))) {
          ops.push((b) => b.delete(doc(db, 'attendance', entry.id)));
        }
      });
    } else {
      const attSnap = await resilientGetDocs(
        query(collection(db, 'attendance'), where('schoolId', '==', SCHOOL_ID)),
        { collectionName: 'attendance' }
      );
      attSnap.forEach((d) => {
        const recClass = normalizeClassLabel(String(d.data().className || '')) || String(d.data().className || '');
        if (recClass === safeTargetClass || studentIdSet.has(String(d.data().studentId || ''))) {
          ops.push((b) => b.delete(d.ref));
        }
      });
    }
    classStudents.forEach((stu) => {
      ops.push((b) => b.delete(doc(db, 'students', stu.id)));
    });
    await commitBatchedOperations(ops, 'students');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'students');
  }

  // Cleanup Model 8355 best-effort using already-booted cache to avoid full collection reads
  try {
    const cachedModels = getCachedCollectionEntries('model_8355', SCHOOL_ID);
    const modelOps: Array<(batch: ResilientWriteBatch) => void> = [];
    if (cachedModels.length > 0) {
      cachedModels.forEach((entry) => {
        if (studentIdSet.has(entry.id) || studentIdSet.has(String(entry.data.studentId || ''))) {
          modelOps.push((b) => b.delete(doc(db, 'model_8355', entry.id)));
        }
      });
    } else {
      classStudents.forEach((stu) => {
        modelOps.push((b) => b.delete(doc(db, 'model_8355', stu.id)));
      });
    }
    if (modelOps.length > 0) {
      await commitBatchedOperations(modelOps, 'model_8355');
    }
  } catch {
    // Non-admin teachers do not hold write access on model_8355
  }
}

export async function importStudentsBatch(params: {
  className: ClassName;
  rows: Array<{ nis: string; nisn: string; name: string }>;
  mode: 'append' | 'replace';
  existingClassStudents: Student[];
  uid: string;
}): Promise<void> {
  const { className, rows, mode, existingClassStudents, uid } = params;
  const safeClass = normalizeClassLabel(className) || className;

  if (mode === 'replace' && existingClassStudents.length > 0) {
    await clearClassStudentsAndAttendance(safeClass, existingClassStudents);
  }

  const startIndex =
    mode === 'append'
      ? existingClassStudents.reduce((max, s) => Math.max(max, s.orderIndex + 1), 0)
      : 0;

  const ops: Array<(batch: ResilientWriteBatch) => void> = rows.map((row, idx) => {
    const id = generateSafeId('stu');
    const ref = doc(db, 'students', id);
    return (batch) => {
      batch.set(ref, {
        schoolId: SCHOOL_ID,
        className: safeClass,
        nis: clampStr(row.nis, 30) || '-',
        nisn: clampStr(row.nisn, 30) || '-',
        name: clampStr(row.name, 120) || 'Siswa',
        orderIndex: Math.min(100000, startIndex + idx),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    };
  });

  await commitBatchedOperations(ops, 'students');
}

export function buildAttendanceDocId(
  className: ClassName,
  date: string,
  studentId: string
): string {
  return `${classToSlug(className)}_${date}_${studentId}`.slice(0, 128);
}

export async function upsertAttendanceRecord(params: {
  className: ClassName;
  date: string;
  studentId: string;
  status: AttendanceStatus;
  note: string;
  uid: string;
  existingRecord?: AttendanceRecord;
}): Promise<void> {
  const { className, date, studentId, status, note, uid, existingRecord } = params;
  const safeClass = normalizeClassLabel(className) || className;
  const safeNote = clampStr(note, 200);

  if (
    existingRecord &&
    existingRecord.className === safeClass &&
    existingRecord.date === date &&
    existingRecord.studentId === studentId &&
    existingRecord.status === status &&
    (existingRecord.note || '') === safeNote
  ) {
    return;
  }

  const docId = existingRecord?.id || buildAttendanceDocId(safeClass, date, studentId);
  const path = `attendance/${docId}`;
  const ref = doc(db, 'attendance', docId);
  const createPayload = {
    schoolId: SCHOOL_ID,
    className: safeClass,
    date,
    monthKey: date.slice(0, 7),
    studentId,
    status,
    note: safeNote,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingRecord && existingRecord.className === safeClass) {
      try {
        await resilientUpdateDoc(ref, {
          status,
          note: safeNote,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
        return;
      } catch (updateErr) {
        if (!isNotFoundFirestoreError(updateErr)) throw updateErr;
      }
    }
    await resilientSetDoc(ref, createPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markAllPresentInFirestore(params: {
  className: ClassName;
  date: string;
  students: Student[];
  existingByStudent: Record<string, AttendanceRecord>;
  noteDrafts?: Record<string, string>;
  uid: string;
}): Promise<number> {
  const { className, date, students, existingByStudent, noteDrafts, uid } = params;
  const safeClass = normalizeClassLabel(className) || className;
  const monthKey = date.slice(0, 7);

  const ops: Array<(batch: ResilientWriteBatch) => void> = [];
  students.forEach((stu) => {
    const existing = existingByStudent[stu.id];
    const safeNote = clampStr(noteDrafts?.[stu.id] ?? existing?.note ?? '', 200);
    if (
      existing &&
      existing.className === safeClass &&
      existing.date === date &&
      existing.studentId === stu.id &&
      existing.status === 'H' &&
      (existing.note || '') === safeNote
    ) {
      return;
    }

    const docId = existing?.id || buildAttendanceDocId(safeClass, date, stu.id);
    const ref = doc(db, 'attendance', docId);
    if (existing && existing.className === safeClass) {
      ops.push((batch) => {
        batch.update(ref, {
          status: 'H',
          note: safeNote,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      ops.push((batch) => {
        batch.set(ref, {
          schoolId: SCHOOL_ID,
          className: safeClass,
          date,
          monthKey,
          studentId: stu.id,
          status: 'H',
          note: safeNote,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      });
    }
  });

  if (ops.length === 0) {
    return 0;
  }

  // Chunk size 5 prevents hitting Firestore Security Rules' 20-call batch exists() limit
  await commitBatchedOperations(ops, 'attendance', 5);
  return ops.length;
}

export async function migrateLegacyLocalStorageToFirestore(params: {
  rawJson: string;
  uid: string;
  hasExistingSettings: boolean;
  existingTeacherClasses: Set<ClassName>;
}): Promise<{ studentCount: number; attendanceCount: number }> {
  let parsed: any;
  try {
    parsed = JSON.parse(params.rawJson);
  } catch {
    throw new Error('Format data lokal lama tidak valid atau rusak.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Struktur data lokal lama tidak valid.');
  }
  const { uid, hasExistingSettings, existingTeacherClasses } = params;

  const legacyClassKeys = Array.from(
    new Set<ClassName>([
      ...CLASS_LIST,
      ...Object.keys(parsed.settings?.homeroomTeachers || {}).map((c) => normalizeClassLabel(c)).filter(Boolean),
      ...Object.keys(parsed.students || {}).map((c) => normalizeClassLabel(c)).filter(Boolean),
      ...Object.keys(parsed.attendance || {}).map((c) => normalizeClassLabel(c)).filter(Boolean),
    ])
  );

  if (parsed.settings) {
    const teachersObj = {} as Record<ClassName, { name: string; nip: string }>;
    legacyClassKeys.forEach((cls) => {
      const t = parsed.settings?.homeroomTeachers?.[cls];
      teachersObj[cls] = {
        name: clampStr(t?.name, 120),
        nip: clampStr(t?.nip, 40),
      };
    });

    await saveSchoolSettingsAndTeachers({
      settings: {
        schoolId: SCHOOL_ID,
        schoolName: clampStr(parsed.settings.schoolName, 150) || 'SD Negeri',
        schoolAddress: clampStr(parsed.settings.schoolAddress, 250),
        city: clampStr(parsed.settings.city, 100) || 'Jakarta',
        academicYear: clampStr(parsed.settings.academicYear, 30) || '2026/2027',
        semester: parsed.settings.semester === 'Genap' ? 'Genap' : 'Ganjil',
        principalName: clampStr(parsed.settings.principalName, 120),
        principalNip: clampStr(parsed.settings.principalNip, 40),
      },
      hasExistingSettings,
      teachers: teachersObj,
      existingTeacherClasses,
      classes: legacyClassKeys,
      uid,
    });
  }

  const studentIdMap: Record<string, string> = {};
  const studentOps: Array<(batch: ResilientWriteBatch) => void> = [];
  let studentCount = 0;

  legacyClassKeys.forEach((cls) => {
    const list = Array.isArray(parsed.students?.[cls]) ? parsed.students[cls] : [];
    list.forEach((stu: { id?: string; nis?: string; nisn?: string; name?: string }, idx: number) => {
      const newId = generateSafeId('stu');
      if (stu.id) studentIdMap[`${cls}__${stu.id}`] = newId;
      const ref = doc(db, 'students', newId);
      studentCount++;
      studentOps.push((batch) => {
        batch.set(ref, {
          schoolId: SCHOOL_ID,
          className: cls,
          nis: clampStr(stu.nis, 30) || '-',
          nisn: clampStr(stu.nisn, 30) || '-',
          name: clampStr(stu.name, 120) || 'Siswa',
          orderIndex: idx,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      });
    });
  });

  if (studentOps.length > 0) {
    await commitBatchedOperations(studentOps, 'students');
  }

  const attOps: Array<(batch: ResilientWriteBatch) => void> = [];
  let attendanceCount = 0;

  legacyClassKeys.forEach((cls) => {
    const classAtt = parsed.attendance?.[cls];
    if (!classAtt || typeof classAtt !== 'object') return;
    Object.entries(classAtt).forEach(([dateStr, dayMap]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !dayMap || typeof dayMap !== 'object') return;
      Object.entries(dayMap as Record<string, { status?: string; note?: string }>).forEach(
        ([oldStuId, rec]) => {
          const mappedId = studentIdMap[`${cls}__${oldStuId}`];
          const status = rec?.status;
          if (!mappedId || !status || !['H', 'S', 'I', 'A'].includes(status)) return;
          const docId = buildAttendanceDocId(cls, dateStr, mappedId);
          const ref = doc(db, 'attendance', docId);
          attendanceCount++;
          attOps.push((batch) => {
            batch.set(ref, {
              schoolId: SCHOOL_ID,
              className: cls,
              date: dateStr,
              monthKey: dateStr.slice(0, 7),
              studentId: mappedId,
              status,
              note: clampStr(rec.note, 200),
              updatedBy: uid,
              updatedAt: serverTimestamp(),
            });
          });
        }
      );
    });
  });

  if (attOps.length > 0) {
    await commitBatchedOperations(attOps, 'attendance');
  }

  return { studentCount, attendanceCount };
}

export async function createHolidayInFirestore(params: {
  date: string;
  name: string;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('hol');
  const path = `holidays/${id}`;
  try {
    await resilientSetDoc(doc(db, 'holidays', id), {
      schoolId: SCHOOL_ID,
      date: clampStr(params.date, 10),
      name: clampStr(params.name, 150) || 'Hari Libur Sekolah',
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteHolidayInFirestore(holidayId: string): Promise<void> {
  const path = `holidays/${holidayId}`;
  try {
    await resilientDeleteDoc(doc(db, 'holidays', holidayId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function buildSafeAppConfigPayload(
  config: AppConfig,
  uid: string,
  overrides?: Partial<{
    configVersion: number;
    forceReloadToken: number;
    lastNetlifySyncAt: string;
    lastNetlifySyncEvent: string;
  }>
) {
  const safeVersion = Math.max(
    0,
    Math.min(1000000, Math.floor(overrides?.configVersion ?? config.configVersion ?? 1))
  );
  const safeReloadToken = Math.max(
    0,
    Math.min(10000000000000, Math.floor(overrides?.forceReloadToken ?? config.forceReloadToken ?? 0))
  );
  const rawProjectUrl = clampStr(config.netlifyProjectUrl, 300);
  const safeProjectUrl =
    /^https:\/\/[^\s]{1,292}$/.test(rawProjectUrl) && !rawProjectUrl.includes('netlify.com')
      ? rawProjectUrl
      : DEFAULT_APP_CONFIG.netlifyProjectUrl;
  const rawSiNyiurUrl = clampStr(config.siNyiurWebUrl, 300);
  const safeSiNyiurUrl = /^https:\/\/[^\s]{1,292}$/.test(rawSiNyiurUrl)
    ? rawSiNyiurUrl
    : DEFAULT_APP_CONFIG.siNyiurWebUrl;
  const rawHookUrl = clampStr(config.netlifyBuildHookUrl, 300);
  const safeHookUrl = /^https:\/\/[^\s]{1,292}$/.test(rawHookUrl) ? rawHookUrl : '';

  return {
    schoolId: SCHOOL_ID,
    appName: clampStr(config.appName, 80) || DEFAULT_APP_CONFIG.appName,
    homeLabel: clampStr(config.homeLabel, 50) || DEFAULT_APP_CONFIG.homeLabel,
    settingsLabel: clampStr(config.settingsLabel, 60) || DEFAULT_APP_CONFIG.settingsLabel,
    rombelLabel: clampStr(config.rombelLabel, 50) || DEFAULT_APP_CONFIG.rombelLabel,
    dailyLabel: clampStr(config.dailyLabel, 50) || DEFAULT_APP_CONFIG.dailyLabel,
    recapLabel: clampStr(config.recapLabel, 50) || DEFAULT_APP_CONFIG.recapLabel,
    studentsLabel: clampStr(config.studentsLabel, 50) || DEFAULT_APP_CONFIG.studentsLabel,
    showVisiMisi: Boolean(config.showVisiMisi),
    showDeveloperBanner: Boolean(config.showDeveloperBanner),
    showLiveClock: Boolean(config.showLiveClock),
    announcementText: clampStr(config.announcementText, 300),
    configVersion: safeVersion,
    forceReloadToken: safeReloadToken,
    netlifyProjectUrl: safeProjectUrl,
    siNyiurWebUrl: safeSiNyiurUrl,
    netlifyBuildHookUrl: safeHookUrl,
    autoSyncNetlify: typeof config.autoSyncNetlify === 'boolean' ? config.autoSyncNetlify : true,
    lastNetlifySyncAt: clampStr(overrides?.lastNetlifySyncAt ?? config.lastNetlifySyncAt, 40),
    lastNetlifySyncEvent: clampStr(overrides?.lastNetlifySyncEvent ?? config.lastNetlifySyncEvent, 120),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

export async function saveAppConfigInFirestore(params: {
  config: AppConfig;
  hasExistingAppConfig: boolean;
  uid: string;
}): Promise<number> {
  const { config, hasExistingAppConfig, uid } = params;
  const effectiveUid = auth.currentUser?.uid || uid;
  const nextVersion = Math.min(1000000, Math.max(1, Math.floor((config.configVersion || 0) + 1)));
  const ref = doc(db, 'app_config', 'main');
  const payload = buildSafeAppConfigPayload(config, effectiveUid, { configVersion: nextVersion });

  try {
    if (hasExistingAppConfig) {
      try {
        await resilientUpdateDoc(ref, payload);
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(ref, payload);
        } else {
          throw updateErr;
        }
      }
    } else {
      await resilientSetDoc(ref, payload);
    }
    return nextVersion;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'app_config/main');
  }
}

export async function broadcastGlobalReloadInFirestore(params: {
  config: AppConfig;
  hasExistingAppConfig: boolean;
  uid: string;
}): Promise<number> {
  const { config, hasExistingAppConfig, uid } = params;
  const effectiveUid = auth.currentUser?.uid || uid;
  const nextToken = Math.min(10000000000000, Date.now());
  const nextVersion = Math.min(1000000, Math.max(1, Math.floor((config.configVersion || 0) + 1)));
  const ref = doc(db, 'app_config', 'main');
  const payload = buildSafeAppConfigPayload(config, effectiveUid, {
    configVersion: nextVersion,
    forceReloadToken: nextToken,
  });

  try {
    if (hasExistingAppConfig) {
      try {
        await resilientUpdateDoc(ref, payload);
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(ref, payload);
        } else {
          throw updateErr;
        }
      }
    } else {
      await resilientSetDoc(ref, payload);
    }
    return nextToken;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'app_config/main');
  }
}

function clampHttpsUrl(raw: string | undefined | null): string {
  const trimmed = clampStr(raw, 300);
  if (!trimmed) return '';
  if (!/^https:\/\/[^\s]{1,292}$/.test(trimmed)) {
    throw new Error('URL tautan menu harus diawali dengan https:// dan tanpa spasi.');
  }
  return trimmed;
}

export async function createCustomMenuInFirestore(params: {
  title: string;
  menuType: 'page' | 'link';
  content: string;
  url: string;
  orderIndex: number;
  isVisible: boolean;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('menu');
  const path = `custom_menus/${id}`;
  const safeUrl = params.menuType === 'link' ? clampHttpsUrl(params.url) : '';
  const safeContent = params.menuType === 'page' ? clampStr(params.content, 2000) : '';

  try {
    await resilientSetDoc(doc(db, 'custom_menus', id), {
      schoolId: SCHOOL_ID,
      title: clampStr(params.title, 60) || 'Menu Baru',
      menuType: params.menuType === 'link' ? 'link' : 'page',
      content: safeContent,
      url: safeUrl,
      orderIndex: Math.max(0, Math.min(1000, Math.floor(params.orderIndex))),
      isVisible: Boolean(params.isVisible),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCustomMenuInFirestore(params: {
  menuId: string;
  title: string;
  menuType: 'page' | 'link';
  content: string;
  url: string;
  orderIndex: number;
  isVisible: boolean;
  uid: string;
}): Promise<void> {
  const path = `custom_menus/${params.menuId}`;
  const safeUrl = params.menuType === 'link' ? clampHttpsUrl(params.url) : '';
  const safeContent = params.menuType === 'page' ? clampStr(params.content, 2000) : '';

  try {
    await resilientUpdateDoc(doc(db, 'custom_menus', params.menuId), {
      title: clampStr(params.title, 60) || 'Menu Baru',
      menuType: params.menuType === 'link' ? 'link' : 'page',
      content: safeContent,
      url: safeUrl,
      orderIndex: Math.max(0, Math.min(1000, Math.floor(params.orderIndex))),
      isVisible: Boolean(params.isVisible),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCustomMenuInFirestore(menuId: string): Promise<void> {
  const path = `custom_menus/${menuId}`;
  try {
    await resilientDeleteDoc(doc(db, 'custom_menus', menuId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function normalizeHomeShortcutFields(params: {
  title: string;
  subtitle: string;
  shortcutType: HomeShortcutType;
  targetTab: string;
  url: string;
  iconName: HomeShortcutIconName;
  colorTheme: HomeShortcutTheme;
  orderIndex: number;
  isVisible: boolean;
}) {
  const shortcutType: HomeShortcutType = params.shortcutType === 'link' ? 'link' : 'tab';
  const validTab =
    shortcutType === 'tab' &&
    HOME_SHORTCUT_TARGET_OPTIONS.some((opt) => opt.tab === params.targetTab)
      ? params.targetTab
      : shortcutType === 'tab'
        ? 'daily'
        : '';
  const safeUrl = shortcutType === 'link' ? clampHttpsUrl(params.url) : '';
  if (shortcutType === 'link' && !safeUrl) {
    throw new Error('Tautan eksternal harus diawali dengan https:// yang valid.');
  }
  const safeIcon: HomeShortcutIconName = (HOME_SHORTCUT_ICONS as readonly string[]).includes(
    params.iconName
  )
    ? params.iconName
    : shortcutType === 'link'
      ? 'ExternalLink'
      : 'Compass';
  const safeTheme: HomeShortcutTheme = (HOME_SHORTCUT_THEMES as readonly string[]).includes(
    params.colorTheme
  )
    ? params.colorTheme
    : 'sky';

  return {
    title: clampStr(params.title, 50) || 'Pintasan Baru',
    subtitle: clampStr(params.subtitle, 100),
    shortcutType,
    targetTab: validTab,
    url: safeUrl,
    iconName: safeIcon,
    colorTheme: safeTheme,
    orderIndex: Math.max(0, Math.min(1000, Math.floor(params.orderIndex || 0))),
    isVisible: Boolean(params.isVisible),
  };
}

export async function createHomeShortcutInFirestore(params: {
  title: string;
  subtitle: string;
  shortcutType: HomeShortcutType;
  targetTab: string;
  url: string;
  iconName: HomeShortcutIconName;
  colorTheme: HomeShortcutTheme;
  orderIndex: number;
  isVisible: boolean;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('shortcut');
  const path = `home_shortcuts/${id}`;
  const fields = normalizeHomeShortcutFields(params);

  try {
    await resilientSetDoc(doc(db, 'home_shortcuts', id), {
      schoolId: SCHOOL_ID,
      ...fields,
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateHomeShortcutInFirestore(params: {
  shortcutId: string;
  title: string;
  subtitle: string;
  shortcutType: HomeShortcutType;
  targetTab: string;
  url: string;
  iconName: HomeShortcutIconName;
  colorTheme: HomeShortcutTheme;
  orderIndex: number;
  isVisible: boolean;
  uid: string;
}): Promise<void> {
  const path = `home_shortcuts/${params.shortcutId}`;
  const fields = normalizeHomeShortcutFields(params);

  try {
    await resilientUpdateDoc(doc(db, 'home_shortcuts', params.shortcutId), {
      ...fields,
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteHomeShortcutInFirestore(shortcutId: string): Promise<void> {
  const path = `home_shortcuts/${shortcutId}`;
  try {
    await resilientDeleteDoc(doc(db, 'home_shortcuts', shortcutId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createAnnouncementInFirestore(params: {
  title: string;
  content: string;
  priority: 'normal' | 'penting';
  isPinned: boolean;
  authorName: string;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('ann');
  const path = `announcements/${id}`;

  try {
    await resilientSetDoc(doc(db, 'announcements', id), {
      schoolId: SCHOOL_ID,
      title: clampStr(params.title, 120) || 'Pengumuman Sekolah',
      content: clampStr(params.content, 2000) || '-',
      priority: params.priority === 'penting' ? 'penting' : 'normal',
      isPinned: Boolean(params.isPinned),
      authorName: clampStr(params.authorName, 120) || 'Admin Sekolah',
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAnnouncementInFirestore(params: {
  announcementId: string;
  title: string;
  content: string;
  priority: 'normal' | 'penting';
  isPinned: boolean;
  authorName: string;
  uid: string;
}): Promise<void> {
  const path = `announcements/${params.announcementId}`;

  try {
    await resilientUpdateDoc(doc(db, 'announcements', params.announcementId), {
      title: clampStr(params.title, 120) || 'Pengumuman Sekolah',
      content: clampStr(params.content, 2000) || '-',
      priority: params.priority === 'penting' ? 'penting' : 'normal',
      isPinned: Boolean(params.isPinned),
      authorName: clampStr(params.authorName, 120) || 'Admin Sekolah',
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAnnouncementInFirestore(announcementId: string): Promise<void> {
  const path = `announcements/${announcementId}`;
  try {
    await resilientDeleteDoc(doc(db, 'announcements', announcementId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function normalizeOptionalClassName(raw: string | undefined | null): ClassName | '' {
  return normalizeClassLabel(raw);
}

function clampDateIso(raw: string | undefined | null): string {
  const trimmed = clampStr(raw, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : getLocalDateISO();
}

export async function createStudentCaseInFirestore(params: {
  caseNumber: string;
  studentName: string;
  className: ClassName | '';
  caseNote: string;
  caseDate: string;
  dutyTeacher: string;
  reporterName: string;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('case');
  const path = `student_cases/${id}`;
  const safeReporter = clampStr(params.reporterName, 120) || 'Guru / Admin';
  const safeDutyTeacher = clampStr(params.dutyTeacher, 120) || safeReporter;
  try {
    await resilientSetDoc(doc(db, 'student_cases', id), {
      schoolId: SCHOOL_ID,
      caseNumber: clampStr(params.caseNumber, 40) || '001',
      studentName: clampStr(params.studentName, 120) || 'Siswa',
      className: normalizeOptionalClassName(params.className),
      caseNote: clampStr(params.caseNote, 2000) || '-',
      caseDate: clampDateIso(params.caseDate),
      dutyTeacher: safeDutyTeacher,
      reporterName: safeReporter,
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudentCaseInFirestore(params: {
  caseId: string;
  caseNumber: string;
  studentName: string;
  className: ClassName | '';
  caseNote: string;
  caseDate: string;
  dutyTeacher: string;
  reporterName: string;
  uid: string;
}): Promise<void> {
  const path = `student_cases/${params.caseId}`;
  const safeReporter = clampStr(params.reporterName, 120) || 'Guru / Admin';
  const safeDutyTeacher = clampStr(params.dutyTeacher, 120) || safeReporter;
  try {
    await resilientUpdateDoc(doc(db, 'student_cases', params.caseId), {
      caseNumber: clampStr(params.caseNumber, 40) || '001',
      studentName: clampStr(params.studentName, 120) || 'Siswa',
      className: normalizeOptionalClassName(params.className),
      caseNote: clampStr(params.caseNote, 2000) || '-',
      caseDate: clampDateIso(params.caseDate),
      dutyTeacher: safeDutyTeacher,
      reporterName: safeReporter,
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudentCaseInFirestore(caseId: string): Promise<void> {
  const path = `student_cases/${caseId}`;
  try {
    await resilientDeleteDoc(doc(db, 'student_cases', caseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertModel8355EntryInFirestore(params: {
  studentId: string;
  gender: '' | 'L' | 'P';
  birthPlace: string;
  birthDate: string;
  nik: string;
  religion: string;
  fatherName: string;
  motherName: string;
  parentName?: string;
  address: string;
  statusNote: string;
  uid: string;
  hasExisting?: boolean;
}): Promise<void> {
  const path = `model_8355/${params.studentId}`;
  const ref = doc(db, 'model_8355', params.studentId);
  const safeGender: '' | 'L' | 'P' =
    params.gender === 'L' || params.gender === 'P' ? params.gender : '';
  const rawDate = clampStr(params.birthDate, 10);
  const safeBirthDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
  const safeFatherName = clampStr(params.fatherName, 120);
  const safeMotherName = clampStr(params.motherName, 120);
  const combinedParent =
    clampStr(params.parentName, 120) ||
    [safeFatherName, safeMotherName].filter(Boolean).join(' / ').slice(0, 120);

  const effectiveUid = auth.currentUser?.uid || params.uid;
  const payload = {
    schoolId: SCHOOL_ID,
    studentId: params.studentId,
    gender: safeGender,
    birthPlace: clampStr(params.birthPlace, 100),
    birthDate: safeBirthDate,
    nik: clampStr(params.nik, 25),
    religion: clampStr(params.religion, 30),
    fatherName: safeFatherName,
    motherName: safeMotherName,
    parentName: combinedParent,
    address: clampStr(params.address, 250),
    statusNote: clampStr(params.statusNote, 120),
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (params.hasExisting) {
      try {
        await resilientUpdateDoc(ref, payload);
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(ref, payload);
        } else {
          throw updateErr;
        }
      }
    } else {
      await resilientSetDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface Model8355ImportRow {
  name: string;
  nis: string;
  gender: '' | 'L' | 'P';
  nisn: string;
  birthPlace: string;
  birthDate: string;
  nik: string;
  religion: string;
  address: string;
  fatherName: string;
  motherName: string;
}

export async function importModel8355Batch(params: {
  className: ClassName;
  rows: Model8355ImportRow[];
  mode: 'append' | 'replace';
  existingClassStudents: Student[];
  existingModel8355Ids: Set<string>;
  uid: string;
}): Promise<{ createdCount: number; updatedCount: number }> {
  const { className, rows, mode, existingClassStudents, existingModel8355Ids, uid } = params;

  const safeClass = normalizeClassLabel(className) || className;

  if (mode === 'replace' && existingClassStudents.length > 0) {
    await clearClassStudentsAndAttendance(safeClass, existingClassStudents);
  }

  const activeExisting = mode === 'replace' ? [] : existingClassStudents;
  let nextOrderIndex = activeExisting.reduce((max, s) => Math.max(max, s.orderIndex + 1), 0);

  // Build quick lookup maps for upsert matching in append mode
  const byNisn = new Map<string, Student>();
  const byNis = new Map<string, Student>();
  const byName = new Map<string, Student>();
  activeExisting.forEach((stu) => {
    const cleanNisn = stu.nisn.trim();
    const cleanNis = stu.nis.trim();
    const cleanName = stu.name.trim().toLowerCase();
    if (cleanNisn && cleanNisn !== '-') byNisn.set(cleanNisn, stu);
    if (cleanNis && cleanNis !== '-') byNis.set(cleanNis, stu);
    if (cleanName) byName.set(cleanName, stu);
  });

  const studentOps: Array<(batch: ResilientWriteBatch) => void> = [];
  const modelEntries: Array<{ studentId: string; row: Model8355ImportRow; isUpdate: boolean }> = [];
  const consumedMatchedIds = new Set<string>();
  let createdCount = 0;
  let updatedCount = 0;

  rows.forEach((row) => {
    const cleanName = clampStr(row.name, 120);
    if (!cleanName) return;

    const cleanNis = clampStr(row.nis, 30) || '-';
    const cleanNisn = clampStr(row.nisn, 30) || '-';

    let matched: Student | undefined;
    if (mode === 'append') {
      const candidate =
        (cleanNisn !== '-' ? byNisn.get(cleanNisn) : undefined) ||
        (cleanNis !== '-' ? byNis.get(cleanNis) : undefined) ||
        byName.get(cleanName.toLowerCase());
      if (candidate && !consumedMatchedIds.has(candidate.id)) {
        matched = candidate;
        consumedMatchedIds.add(candidate.id);
      }
    }

    if (matched) {
      updatedCount++;
      const stuRef = doc(db, 'students', matched.id);
      const safeOrderIdx = Math.max(0, Math.min(100000, Math.floor(matched.orderIndex || 0)));
      studentOps.push((batch) => {
        batch.update(stuRef, {
          className: safeClass,
          nis: cleanNis !== '-' ? cleanNis : clampStr(matched.nis, 30) || '-',
          nisn: cleanNisn !== '-' ? cleanNisn : clampStr(matched.nisn, 30) || '-',
          name: cleanName,
          orderIndex: safeOrderIdx,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      });
      modelEntries.push({
        studentId: matched.id,
        row,
        isUpdate: existingModel8355Ids.has(matched.id),
      });
    } else {
      createdCount++;
      const newId = generateSafeId('stu');
      const orderIdx = Math.min(100000, nextOrderIndex++);
      const stuRef = doc(db, 'students', newId);
      studentOps.push((batch) => {
        batch.set(stuRef, {
          schoolId: SCHOOL_ID,
          className: safeClass,
          nis: cleanNis,
          nisn: cleanNisn,
          name: cleanName,
          orderIndex: orderIdx,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      });
      modelEntries.push({
        studentId: newId,
        row,
        isUpdate: false,
      });
    }
  });

  // Step 1: Commit all student documents first so exists(/students/{studentId}) passes in Step 2.
  // Use chunkSize=10 when updating existing students because allow update checks isAdmin() (1 exists() per doc).
  if (studentOps.length > 0) {
    await commitBatchedOperations(studentOps, 'students', updatedCount > 0 ? 10 : 400);
  }

  // Step 2: Commit Model 8355 entries in chunks <= 5 to stay well under Firestore's 20-call exists() rule limit
  // (update checks both isAdmin() and exists(/students/{id}) = 2 exists() calls per doc).
  const modelOps: Array<(batch: ResilientWriteBatch) => void> = modelEntries.map(
    ({ studentId, row, isUpdate }) => {
      const ref = doc(db, 'model_8355', studentId);
      const safeGender: '' | 'L' | 'P' =
        row.gender === 'L' || row.gender === 'P' ? row.gender : '';
      const rawDate = clampStr(row.birthDate, 10);
      const safeBirthDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
      const safeFatherName = clampStr(row.fatherName, 120);
      const safeMotherName = clampStr(row.motherName, 120);
      const combinedParent = [safeFatherName, safeMotherName]
        .filter(Boolean)
        .join(' / ')
        .slice(0, 120);

      const payload = {
        schoolId: SCHOOL_ID,
        studentId,
        gender: safeGender,
        birthPlace: clampStr(row.birthPlace, 100),
        birthDate: safeBirthDate,
        nik: clampStr(row.nik, 25),
        religion: clampStr(row.religion, 30),
        fatherName: safeFatherName,
        motherName: safeMotherName,
        parentName: combinedParent,
        address: clampStr(row.address, 250),
        statusNote: 'Aktif',
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      };

      return (batch) => {
        if (isUpdate) {
          batch.update(ref, payload);
        } else {
          batch.set(ref, payload);
        }
      };
    }
  );

  if (modelOps.length > 0) {
    await commitBatchedOperations(modelOps, 'model_8355', 5);
  }

  return { createdCount, updatedCount };
}

export interface StudentPromotionItem {
  student: Student;
  targetClassName?: ClassName;
  existingModel8355?: Model8355Entry;
}

export async function promoteStudentsBatchInFirestore(params: {
  mode: 'promote' | 'graduate';
  items: StudentPromotionItem[];
  allStudents: Student[];
  uid: string;
}): Promise<{ updatedCount: number }> {
  const { mode, items, allStudents, uid } = params;
  if (items.length === 0) {
    return { updatedCount: 0 };
  }

  if (mode === 'graduate') {
    const modelOps: Array<(batch: ResilientWriteBatch) => void> = items.map(
      ({ student, existingModel8355 }) => {
        const ref = doc(db, 'model_8355', student.id);
        const safeGender: '' | 'L' | 'P' =
          existingModel8355?.gender === 'L' || existingModel8355?.gender === 'P'
            ? existingModel8355.gender
            : '';
        const rawDate = clampStr(existingModel8355?.birthDate, 10);
        const safeBirthDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
        const safeFatherName = clampStr(existingModel8355?.fatherName, 120);
        const safeMotherName = clampStr(existingModel8355?.motherName, 120);
        const combinedParent =
          clampStr(existingModel8355?.parentName, 120) ||
          [safeFatherName, safeMotherName].filter(Boolean).join(' / ').slice(0, 120);

        const payload = {
          schoolId: SCHOOL_ID,
          studentId: student.id,
          gender: safeGender,
          birthPlace: clampStr(existingModel8355?.birthPlace, 100),
          birthDate: safeBirthDate,
          nik: clampStr(existingModel8355?.nik, 25),
          religion: clampStr(existingModel8355?.religion, 30),
          fatherName: safeFatherName,
          motherName: safeMotherName,
          parentName: combinedParent,
          address: clampStr(existingModel8355?.address, 250),
          statusNote: 'Lulus',
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        };

        return (batch) => {
          if (existingModel8355) {
            batch.update(ref, payload);
          } else {
            batch.set(ref, payload);
          }
        };
      }
    );

    await commitBatchedOperations(modelOps, 'model_8355', 5);
    return { updatedCount: items.length };
  }

  // mode === 'promote'
  const movingIds = new Set(items.map((item) => item.student.id));
  const nextOrderByClass = new Map<ClassName, number>();
  allStudents.forEach((s) => {
    if (movingIds.has(s.id)) return;
    const prevMax = nextOrderByClass.get(s.className) ?? 0;
    const candidate = Math.max(0, (s.orderIndex || 0) + 1);
    if (candidate > prevMax) {
      nextOrderByClass.set(s.className, candidate);
    }
  });

  const studentOps: Array<(batch: ResilientWriteBatch) => void> = [];
  const modelStatusOps: Array<(batch: ResilientWriteBatch) => void> = [];

  items.forEach(({ student, targetClassName, existingModel8355 }) => {
    const targetClass = normalizeClassNameStrict(targetClassName || student.className);
    const nextOrder = Math.min(100000, Math.max(0, nextOrderByClass.get(targetClass) ?? 0));
    nextOrderByClass.set(targetClass, nextOrder + 1);

    const stuRef = doc(db, 'students', student.id);
    studentOps.push((batch) => {
      batch.update(stuRef, {
        className: targetClass,
        orderIndex: nextOrder,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    });

    if (existingModel8355 && existingModel8355.statusNote && existingModel8355.statusNote !== 'Aktif') {
      const mRef = doc(db, 'model_8355', student.id);
      modelStatusOps.push((batch) => {
        batch.update(mRef, {
          statusNote: 'Aktif',
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      });
    }
  });

  if (studentOps.length > 0) {
    await commitBatchedOperations(studentOps, 'students', 10);
  }
  if (modelStatusOps.length > 0) {
    await commitBatchedOperations(modelStatusOps, 'model_8355', 5);
  }

  return { updatedCount: items.length };
}

function normalizeScheduleTime(raw: string | undefined | null, fallback: string): string {
  const cleaned = clampStr(raw, 10).replace(/\s+/g, '');
  const match = /^(\d{1,2})[:.](\d{2})$/.exec(cleaned);
  if (match) {
    const hh = Number(match[1]);
    const mm = Number(match[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      const sep = cleaned.includes(':') ? ':' : '.';
      return `${String(hh).padStart(2, '0')}${sep}${String(mm).padStart(2, '0')}`;
    }
  }
  return fallback;
}

function normalizeScheduleDay(raw: string | undefined | null): ScheduleDay {
  return (SCHEDULE_DAYS as readonly string[]).includes(String(raw ?? '').trim())
    ? (String(raw).trim() as ScheduleDay)
    : 'Senin';
}

function normalizeClassNameStrict(raw: string | undefined | null): ClassName {
  return normalizeClassLabel(raw) || CLASS_LIST[0];
}

function clampPeriodNumber(raw: number | undefined | null): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 1;
  return Math.max(1, Math.min(20, Math.round(num)));
}

function normalizeScheduleSemester(raw: string | undefined | null): 'Ganjil' | 'Genap' {
  return raw === 'Genap' ? 'Genap' : 'Ganjil';
}

export async function createLessonScheduleInFirestore(params: {
  className: ClassName;
  day: ScheduleDay;
  semester?: 'Ganjil' | 'Genap';
  periodNumber: number;
  startTime: string;
  endTime: string;
  subject: string;
  teacherName: string;
  notes: string;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('sch');
  const path = `lesson_schedules/${id}`;
  try {
    await resilientSetDoc(doc(db, 'lesson_schedules', id), {
      schoolId: SCHOOL_ID,
      className: normalizeClassNameStrict(params.className),
      day: normalizeScheduleDay(params.day),
      semester: normalizeScheduleSemester(params.semester),
      periodNumber: clampPeriodNumber(params.periodNumber),
      startTime: normalizeScheduleTime(params.startTime, '07:00'),
      endTime: normalizeScheduleTime(params.endTime, '07:35'),
      subject: clampStr(params.subject, 100) || 'Mata Pelajaran',
      teacherName: clampStr(params.teacherName, 120),
      notes: clampStr(params.notes, 150),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLessonScheduleInFirestore(params: {
  scheduleId: string;
  className: ClassName;
  day: ScheduleDay;
  semester?: 'Ganjil' | 'Genap';
  periodNumber: number;
  startTime: string;
  endTime: string;
  subject: string;
  teacherName: string;
  notes: string;
  uid: string;
}): Promise<void> {
  const path = `lesson_schedules/${params.scheduleId}`;
  try {
    await resilientUpdateDoc(doc(db, 'lesson_schedules', params.scheduleId), {
      className: normalizeClassNameStrict(params.className),
      day: normalizeScheduleDay(params.day),
      semester: normalizeScheduleSemester(params.semester),
      periodNumber: clampPeriodNumber(params.periodNumber),
      startTime: normalizeScheduleTime(params.startTime, '07:00'),
      endTime: normalizeScheduleTime(params.endTime, '07:35'),
      subject: clampStr(params.subject, 100) || 'Mata Pelajaran',
      teacherName: clampStr(params.teacherName, 120),
      notes: clampStr(params.notes, 150),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLessonScheduleInFirestore(scheduleId: string): Promise<void> {
  const path = `lesson_schedules/${scheduleId}`;
  try {
    await resilientDeleteDoc(doc(db, 'lesson_schedules', scheduleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface LessonScheduleSeedRow {
  day: ScheduleDay;
  periodNumber: number;
  startTime: string;
  endTime: string;
  subject: string;
  teacherName: string;
  notes: string;
}

export async function replaceOrAppendClassSchedulesInFirestore(params: {
  targetClass: ClassName;
  semester?: 'Ganjil' | 'Genap';
  rows: LessonScheduleSeedRow[];
  existingTargetItems: LessonScheduleItem[];
  replaceExisting: boolean;
  uid: string;
}): Promise<number> {
  const { targetClass, semester, rows, existingTargetItems, replaceExisting, uid } = params;
  const safeSemester = normalizeScheduleSemester(semester);
  const ops: Array<(batch: ResilientWriteBatch) => void> = [];

  if (replaceExisting && existingTargetItems.length > 0) {
    existingTargetItems.forEach((item) => {
      const ref = doc(db, 'lesson_schedules', item.id);
      ops.push((batch) => {
        batch.delete(ref);
      });
    });
  }

  let created = 0;
  rows.forEach((row) => {
    const cleanSubject = clampStr(row.subject, 100);
    if (!cleanSubject) return;
    created++;
    const id = generateSafeId('sch');
    const ref = doc(db, 'lesson_schedules', id);
    ops.push((batch) => {
      batch.set(ref, {
        schoolId: SCHOOL_ID,
        className: normalizeClassNameStrict(targetClass),
        day: normalizeScheduleDay(row.day),
        semester: safeSemester,
        periodNumber: clampPeriodNumber(row.periodNumber),
        startTime: normalizeScheduleTime(row.startTime, '07:00'),
        endTime: normalizeScheduleTime(row.endTime, '07:35'),
        subject: cleanSubject,
        teacherName: clampStr(row.teacherName, 120),
        notes: clampStr(row.notes, 150),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    });
  });

  if (ops.length > 0) {
    await commitBatchedOperations(ops, 'lesson_schedules', 300);
  }
  return created;
}

export async function saveClassSemesterSchedulesInFirestore(params: {
  items: LessonScheduleItem[];
  semester: 'Ganjil' | 'Genap';
  uid: string;
}): Promise<number> {
  const safeSemester = normalizeScheduleSemester(params.semester);
  const ops: Array<(batch: ResilientWriteBatch) => void> = params.items.map((item) => {
    const ref = doc(db, 'lesson_schedules', item.id);
    return (batch) => {
      batch.update(ref, {
        className: normalizeClassNameStrict(item.className),
        day: normalizeScheduleDay(item.day),
        semester: safeSemester,
        periodNumber: clampPeriodNumber(item.periodNumber),
        startTime: normalizeScheduleTime(item.startTime, '07:00'),
        endTime: normalizeScheduleTime(item.endTime, '07:35'),
        subject: clampStr(item.subject, 100) || 'Mata Pelajaran',
        teacherName: clampStr(item.teacherName, 120),
        notes: clampStr(item.notes, 150),
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      });
    };
  });

  if (ops.length > 0) {
    await commitBatchedOperations(ops, 'lesson_schedules', 300);
  }
  return ops.length;
}

function normalizeAssignedClass(raw: string | undefined | null): ClassName | '' {
  return normalizeClassLabel(raw);
}

export async function createTeacherInFirestore(params: {
  name: string;
  nip: string;
  position: string;
  subject: string;
  assignedClass: ClassName | '';
  isActive: boolean;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('tch');
  const path = `teachers/${id}`;
  try {
    await resilientSetDoc(doc(db, 'teachers', id), {
      schoolId: SCHOOL_ID,
      name: clampStr(params.name, 120) || 'Guru',
      nip: clampStr(params.nip, 40),
      position: clampStr(params.position, 80) || 'Guru Kelas',
      subject: clampStr(params.subject, 100),
      assignedClass: normalizeAssignedClass(params.assignedClass),
      isActive: Boolean(params.isActive),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTeacherInFirestore(params: {
  teacherId: string;
  name: string;
  nip: string;
  position: string;
  subject: string;
  assignedClass: ClassName | '';
  isActive: boolean;
  uid: string;
}): Promise<void> {
  const path = `teachers/${params.teacherId}`;
  try {
    await resilientUpdateDoc(doc(db, 'teachers', params.teacherId), {
      name: clampStr(params.name, 120) || 'Guru',
      nip: clampStr(params.nip, 40),
      position: clampStr(params.position, 80) || 'Guru Kelas',
      subject: clampStr(params.subject, 100),
      assignedClass: normalizeAssignedClass(params.assignedClass),
      isActive: Boolean(params.isActive),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeacherInFirestore(teacherId: string): Promise<void> {
  const path = `teachers/${teacherId}`;
  try {
    await resilientDeleteDoc(doc(db, 'teachers', teacherId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface TeacherImportPayloadRow {
  name: string;
  nip: string;
  position: string;
  subject: string;
  assignedClass: ClassName | '';
  isActive: boolean;
}

export async function importTeachersBatch(params: {
  rows: TeacherImportPayloadRow[];
  mode: 'append' | 'replace';
  existingTeachers: TeacherItem[];
  uid: string;
}): Promise<{ createdCount: number; updatedCount: number }> {
  const { rows, mode, existingTeachers, uid } = params;
  const ops: Array<(batch: ResilientWriteBatch) => void> = [];

  if (mode === 'replace' && existingTeachers.length > 0) {
    existingTeachers.forEach((item) => {
      const ref = doc(db, 'teachers', item.id);
      ops.push((batch) => {
        batch.delete(ref);
      });
    });
  }

  const byNip = new Map<string, TeacherItem>();
  const byName = new Map<string, TeacherItem>();
  if (mode === 'append') {
    existingTeachers.forEach((item) => {
      const nipKey = item.nip.trim();
      if (nipKey && nipKey !== '-') byNip.set(nipKey, item);
      const nameKey = item.name.trim().toLowerCase();
      if (nameKey) byName.set(nameKey, item);
    });
  }

  let createdCount = 0;
  let updatedCount = 0;

  rows.forEach((row) => {
    const cleanName = clampStr(row.name, 120);
    if (!cleanName) return;
    const cleanNip = clampStr(row.nip, 40);
    const cleanPosition = clampStr(row.position, 80) || 'Guru Kelas';
    const cleanSubject = clampStr(row.subject, 100);
    const cleanClass = normalizeAssignedClass(row.assignedClass);
    const cleanActive = Boolean(row.isActive);

    const existingMatch =
      mode === 'append'
        ? (cleanNip ? byNip.get(cleanNip) : undefined) || byName.get(cleanName.toLowerCase())
        : undefined;

    if (existingMatch) {
      updatedCount++;
      const ref = doc(db, 'teachers', existingMatch.id);
      ops.push((batch) => {
        batch.update(ref, {
          name: cleanName,
          nip: cleanNip,
          position: cleanPosition,
          subject: cleanSubject,
          assignedClass: cleanClass,
          isActive: cleanActive,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      createdCount++;
      const id = generateSafeId('tch');
      const ref = doc(db, 'teachers', id);
      ops.push((batch) => {
        batch.set(ref, {
          schoolId: SCHOOL_ID,
          name: cleanName,
          nip: cleanNip,
          position: cleanPosition,
          subject: cleanSubject,
          assignedClass: cleanClass,
          isActive: cleanActive,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      });
    }
  });

  if (ops.length > 0) {
    await commitBatchedOperations(ops, 'teachers', 300);
  }

  return { createdCount, updatedCount };
}

export async function createTeacherAccountInFirestore(params: {
  teacherName: string;
  email: string;
  role: 'admin' | 'user';
  isActive: boolean;
  assignedClass?: ClassName | '';
  notes: string;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('acc');
  const path = `teacher_accounts/${id}`;
  const cleanEmail = clampStr(params.email, 200).toLowerCase();
  try {
    await resilientSetDoc(doc(db, 'teacher_accounts', id), {
      schoolId: SCHOOL_ID,
      teacherName: clampStr(params.teacherName, 120) || 'Guru',
      email: cleanEmail,
      role: params.role === 'admin' ? 'admin' : 'user',
      isActive: Boolean(params.isActive),
      assignedClass: normalizeAssignedClass(params.assignedClass),
      notes: clampStr(params.notes, 150),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTeacherAccountInFirestore(params: {
  accountId: string;
  teacherName: string;
  email: string;
  role: 'admin' | 'user';
  isActive: boolean;
  assignedClass?: ClassName | '';
  notes: string;
  uid: string;
}): Promise<void> {
  const path = `teacher_accounts/${params.accountId}`;
  const cleanEmail = clampStr(params.email, 200).toLowerCase();
  try {
    await resilientUpdateDoc(doc(db, 'teacher_accounts', params.accountId), {
      teacherName: clampStr(params.teacherName, 120) || 'Guru',
      email: cleanEmail,
      role: params.role === 'admin' ? 'admin' : 'user',
      isActive: Boolean(params.isActive),
      assignedClass: normalizeAssignedClass(params.assignedClass),
      notes: clampStr(params.notes, 150),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeacherAccountInFirestore(accountId: string): Promise<void> {
  const path = `teacher_accounts/${accountId}`;
  try {
    await resilientDeleteDoc(doc(db, 'teacher_accounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateSignedInUserRoleInFirestore(params: {
  targetUid: string;
  targetEmail: string;
  targetDisplayName: string;
  nextRole: 'admin' | 'user';
  adminUid: string;
}): Promise<void> {
  const userPath = `users/${params.targetUid}`;
  const batch = resilientWriteBatch();
  const userRef = doc(db, 'users', params.targetUid);
  const adminRef = doc(db, 'admins', params.targetUid);

  batch.update(userRef, {
    displayName: clampStr(params.targetDisplayName, 120) || 'Pengguna',
    role: params.nextRole,
    lastLoginAt: serverTimestamp(),
  });

  if (params.nextRole === 'admin') {
    batch.set(adminRef, {
      uid: params.targetUid,
      email: clampStr(params.targetEmail, 200).toLowerCase(),
      grantedBy: params.adminUid,
      createdAt: serverTimestamp(),
    });
  } else {
    batch.delete(adminRef);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}


function normalizeSarprasRoom(raw: string): SarprasRoom {
  const clean = clampStr(raw, 60);
  if ((SARPRAS_SPECIAL_ROOMS as readonly string[]).includes(clean)) {
    return clean;
  }
  return normalizeClassLabel(clean) || SARPRAS_ROOMS[0];
}

function normalizeSarprasQuantity(val: number): number {
  const num = Math.round(Number(val));
  if (!Number.isFinite(num) || num < 1) return 1;
  if (num > 100000) return 100000;
  return num;
}

function normalizeSarprasCondition(raw: string): SarprasCondition {
  return raw === 'Rusak' ? 'Rusak' : 'Baik';
}

export async function createSarprasAssetInFirestore(params: {
  room: SarprasRoom;
  assetName: string;
  quantity: number;
  condition: SarprasCondition;
  notes: string;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('srp');
  const path = `sarpras_assets/${id}`;
  try {
    await resilientSetDoc(doc(db, 'sarpras_assets', id), {
      schoolId: SCHOOL_ID,
      room: normalizeSarprasRoom(params.room),
      assetName: clampStr(params.assetName, 120) || 'Aset',
      quantity: normalizeSarprasQuantity(params.quantity),
      condition: normalizeSarprasCondition(params.condition),
      notes: clampStr(params.notes, 200),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSarprasAssetInFirestore(params: {
  assetId: string;
  room: SarprasRoom;
  assetName: string;
  quantity: number;
  condition: SarprasCondition;
  notes: string;
  uid: string;
}): Promise<void> {
  const path = `sarpras_assets/${params.assetId}`;
  try {
    await resilientUpdateDoc(doc(db, 'sarpras_assets', params.assetId), {
      room: normalizeSarprasRoom(params.room),
      assetName: clampStr(params.assetName, 120) || 'Aset',
      quantity: normalizeSarprasQuantity(params.quantity),
      condition: normalizeSarprasCondition(params.condition),
      notes: clampStr(params.notes, 200),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSarprasAssetInFirestore(assetId: string): Promise<void> {
  const path = `sarpras_assets/${assetId}`;
  try {
    await resilientDeleteDoc(doc(db, 'sarpras_assets', assetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importSarprasAssetsInFirestore(params: {
  rows: SarprasImportRow[];
  mode: 'append' | 'replace';
  targetRooms: SarprasRoom[];
  existingAssets: SarprasAssetItem[];
  uid: string;
}): Promise<{ createdCount: number; updatedCount: number; deletedCount: number }> {
  const { rows, mode, targetRooms, existingAssets, uid } = params;
  if (rows.length === 0) {
    return { createdCount: 0, updatedCount: 0, deletedCount: 0 };
  }

  const effectiveUid = auth.currentUser?.uid || uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }

  const ops: Array<(batch: ResilientWriteBatch) => void> = [];
  let createdCount = 0;
  let updatedCount = 0;
  let deletedCount = 0;

  const targetRoomSet = new Set(targetRooms.map((r) => normalizeSarprasRoom(r)));

  if (mode === 'replace') {
    existingAssets.forEach((asset) => {
      if (targetRoomSet.has(normalizeSarprasRoom(asset.room))) {
        deletedCount++;
        const ref = doc(db, 'sarpras_assets', asset.id);
        ops.push((b) => b.delete(ref));
      }
    });
  }

  const existingByKey = new Map<string, SarprasAssetItem>();
  if (mode === 'append') {
    existingAssets.forEach((asset) => {
      const safeRoom = normalizeSarprasRoom(asset.room);
      if (!targetRoomSet.has(safeRoom)) return;
      const key = `${safeRoom}::${asset.assetName.trim().toLowerCase()}::${normalizeSarprasCondition(asset.condition)}`;
      if (!existingByKey.has(key)) {
        existingByKey.set(key, asset);
      }
    });
  }

  const consumedIds = new Set<string>();

  rows.forEach((row) => {
    const safeRoom = normalizeSarprasRoom(row.room);
    if (!targetRoomSet.has(safeRoom)) return;
    const safeName = clampStr(row.assetName, 120) || 'Aset';
    const safeQuantity = normalizeSarprasQuantity(row.quantity);
    const safeCondition = normalizeSarprasCondition(row.condition);
    const safeNotes = clampStr(row.notes, 200);

    const key = `${safeRoom}::${safeName.toLowerCase()}::${safeCondition}`;
    const matched = mode === 'append' ? existingByKey.get(key) : undefined;

    if (matched && !consumedIds.has(matched.id)) {
      consumedIds.add(matched.id);
      if (
        normalizeSarprasRoom(matched.room) === safeRoom &&
        matched.assetName.trim() === safeName &&
        normalizeSarprasQuantity(matched.quantity) === safeQuantity &&
        normalizeSarprasCondition(matched.condition) === safeCondition &&
        clampStr(matched.notes, 200) === safeNotes
      ) {
        return;
      }
      updatedCount++;
      const ref = doc(db, 'sarpras_assets', matched.id);
      ops.push((b) =>
        b.update(ref, {
          room: safeRoom,
          assetName: safeName,
          quantity: safeQuantity,
          condition: safeCondition,
          notes: safeNotes,
          updatedBy: effectiveUid,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      createdCount++;
      const id = generateSafeId('srp');
      const ref = doc(db, 'sarpras_assets', id);
      ops.push((b) =>
        b.set(ref, {
          schoolId: SCHOOL_ID,
          room: safeRoom,
          assetName: safeName,
          quantity: safeQuantity,
          condition: safeCondition,
          notes: safeNotes,
          createdBy: effectiveUid,
          createdAt: serverTimestamp(),
          updatedBy: effectiveUid,
          updatedAt: serverTimestamp(),
        })
      );
    }
  });

  if (ops.length > 0) {
    try {
      await commitBatchedOperations(ops, 'sarpras_assets', 50);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'sarpras_assets');
    }
  }

  return { createdCount, updatedCount, deletedCount };
}

function normalizeLetterType(raw: string): LetterType {
  return (LETTER_TYPES as readonly string[]).includes(raw)
    ? (raw as LetterType)
    : 'Surat Masuk';
}

function normalizeFileDataUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 940000) return '';
  return /^data:[a-zA-Z0-9.+/-]*(;[a-zA-Z0-9.=_+-]+)*;base64,[A-Za-z0-9+/=]+$/.test(trimmed) ? trimmed : '';
}

function normalizeChunkableDataUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.length > LETTER_CHUNK_MAX_CHARS * MAX_LETTER_CHUNKS) return '';
  return /^data:[a-zA-Z0-9.+/-]*(;[a-zA-Z0-9.=_+-]+)*;base64,[A-Za-z0-9+/=]+$/.test(trimmed)
    ? trimmed
    : '';
}

const letterOriginalDataUrlCache = new Map<string, string>();

export function clearSchoolLetterOriginalCache(letterId?: string): void {
  if (!letterId) {
    letterOriginalDataUrlCache.clear();
    return;
  }
  const prefix = `${letterId}_`;
  for (const key of Array.from(letterOriginalDataUrlCache.keys())) {
    if (key.startsWith(prefix)) {
      letterOriginalDataUrlCache.delete(key);
    }
  }
}

function splitDataUrlIntoChunks(dataUrl: string): string[] {
  const chunks: string[] = [];
  for (let offset = 0; offset < dataUrl.length; offset += LETTER_CHUNK_MAX_CHARS) {
    chunks.push(dataUrl.slice(offset, offset + LETTER_CHUNK_MAX_CHARS));
  }
  return chunks;
}

async function writeSchoolLetterChunks(params: {
  letterId: string;
  chunks: string[];
  previousChunkCount: number;
  uid: string;
}): Promise<void> {
  const { letterId, chunks, previousChunkCount, uid } = params;
  const totalChunks = chunks.length;
  for (let idx = 0; idx < totalChunks; idx++) {
    const chunkId = `${letterId}__${idx}`;
    const ref = doc(db, 'school_letter_chunks', chunkId);
    const data = chunks[idx];
    if (idx < previousChunkCount) {
      try {
        await resilientUpdateDoc(ref, {
          totalChunks,
          data,
        });
      } catch (err) {
        if (isNotFoundFirestoreError(err)) {
          await resilientSetDoc(ref, {
            schoolId: SCHOOL_ID,
            letterId,
            chunkIndex: idx,
            totalChunks,
            data,
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        } else {
          throw err;
        }
      }
    } else {
      await resilientSetDoc(ref, {
        schoolId: SCHOOL_ID,
        letterId,
        chunkIndex: idx,
        totalChunks,
        data,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }
  }
}

async function deleteSchoolLetterChunksRange(
  letterId: string,
  fromIdx: number,
  toExclusiveIdx: number
): Promise<void> {
  for (let idx = fromIdx; idx < toExclusiveIdx; idx++) {
    const chunkId = `${letterId}__${idx}`;
    try {
      await resilientDeleteDoc(doc(db, 'school_letter_chunks', chunkId));
    } catch {
      // Ignore already-deleted or missing chunk cleanup errors
    }
  }
}

/**
 * Loads the exact original attachment Data URL for a letter.
 * Uses inline `fileDataUrl` immediately (0 reads), otherwise fetches ordered chunks
 * from `school_letter_chunks` once and caches them in memory for the session.
 */
export async function loadSchoolLetterOriginalDataUrl(
  letter: Pick<
    SchoolLetter,
    'id' | 'fileDataUrl' | 'fileMimeType' | 'fileChunkCount' | 'fileSizeBytes' | 'updatedAtMs'
  >
): Promise<string> {
  if (letter.fileDataUrl) {
    return decompressGzipDataUrlIfNeeded(letter.fileDataUrl, letter.fileMimeType);
  }
  const count = Math.max(0, Math.min(MAX_LETTER_CHUNKS, Math.floor(Number(letter.fileChunkCount) || 0)));
  if (count <= 0) return '';

  const cacheKey = `${letter.id}_${letter.fileSizeBytes || 0}_${count}_${letter.updatedAtMs || 0}`;
  const cached = letterOriginalDataUrlCache.get(cacheKey);
  if (cached) return cached;

  try {
    const snaps = await Promise.all(
      Array.from({ length: count }, (_, idx) =>
        resilientGetDoc(doc(db, 'school_letter_chunks', `${letter.id}__${idx}`))
      )
    );
    const parts: string[] = [];
    for (let idx = 0; idx < snaps.length; idx++) {
      const snap = snaps[idx];
      if (!snap.exists()) {
        throw new Error('Sebagian berkas lampiran tidak ditemukan di server. Silakan unggah ulang file surat.');
      }
      const chunkData = String(snap.data()?.data || '');
      if (!chunkData) {
        throw new Error('Isi berkas lampiran tidak lengkap di server. Silakan unggah ulang file surat.');
      }
      parts.push(chunkData);
    }
    const reassembled = decompressGzipDataUrlIfNeeded(parts.join(''), letter.fileMimeType);
    letterOriginalDataUrlCache.set(cacheKey, reassembled);
    return reassembled;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `school_letter_chunks/${letter.id}`);
  }
}

export async function createSchoolLetterInFirestore(params: {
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
  chunkDataUrl?: string;
  archivedByName: string;
  uid: string;
}): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  const id = generateSafeId('srt');
  const path = `school_letters/${id}`;
  const safeLetterDate = /^\d{4}-\d{2}-\d{2}$/.test(params.letterDate)
    ? params.letterDate
    : getLocalDateISO();
  const safeArchiveDate = /^\d{4}-\d{2}-\d{2}$/.test(params.archiveDate)
    ? params.archiveDate
    : getLocalDateISO();
  const safeSize =
    typeof params.fileSizeBytes === 'number' && Number.isFinite(params.fileSizeBytes)
      ? Math.max(0, Math.min(52428800, Math.round(params.fileSizeBytes)))
      : 0;

  let inlineDataUrl = normalizeFileDataUrl(params.fileDataUrl);
  let fileChunkCount = 0;

  try {
    const cleanChunkSource = params.chunkDataUrl ? normalizeChunkableDataUrl(params.chunkDataUrl) : '';
    if (cleanChunkSource) {
      const chunks = splitDataUrlIntoChunks(cleanChunkSource);
      if (chunks.length > MAX_LETTER_CHUNKS) {
        throw new Error('Ukuran berkas asli melebihi batas maksimal 6 MB.');
      }
      await writeSchoolLetterChunks({
        letterId: id,
        chunks,
        previousChunkCount: 0,
        uid: effectiveUid,
      });
      inlineDataUrl = '';
      fileChunkCount = chunks.length;
    }

    await resilientSetDoc(doc(db, 'school_letters', id), {
      schoolId: SCHOOL_ID,
      letterType: normalizeLetterType(params.letterType),
      agendaNumber: clampStr(params.agendaNumber, 40) || '001',
      letterNumber: clampStr(params.letterNumber, 80) || '-',
      letterDate: safeLetterDate,
      archiveDate: safeArchiveDate,
      senderOrRecipient: clampStr(params.senderOrRecipient, 150) || '-',
      subject: clampStr(params.subject, 200) || 'Surat',
      description: clampStr(params.description, 2000),
      fileName: clampStr(params.fileName, 200),
      fileMimeType: clampStr(params.fileMimeType, 120),
      fileSizeBytes: safeSize,
      fileDataUrl: inlineDataUrl,
      fileChunkCount,
      archivedByName: clampStr(params.archivedByName, 120) || 'Guru / Admin',
      createdBy: effectiveUid,
      createdAt: serverTimestamp(),
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    if (fileChunkCount > 0) {
      await deleteSchoolLetterChunksRange(id, 0, fileChunkCount);
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSchoolLetterInFirestore(params: {
  letterId: string;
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
  previousChunkCount?: number;
  chunkDataUrl?: string;
  archivedByName: string;
  uid: string;
}): Promise<void> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  const path = `school_letters/${params.letterId}`;
  const safeLetterDate = /^\d{4}-\d{2}-\d{2}$/.test(params.letterDate)
    ? params.letterDate
    : getLocalDateISO();
  const safeArchiveDate = /^\d{4}-\d{2}-\d{2}$/.test(params.archiveDate)
    ? params.archiveDate
    : getLocalDateISO();
  const safeSize =
    typeof params.fileSizeBytes === 'number' && Number.isFinite(params.fileSizeBytes)
      ? Math.max(0, Math.min(52428800, Math.round(params.fileSizeBytes)))
      : 0;
  const prevChunks = Math.max(0, Math.min(MAX_LETTER_CHUNKS, Math.floor(Number(params.previousChunkCount) || 0)));

  let inlineDataUrl = normalizeFileDataUrl(params.fileDataUrl);
  let nextChunkCount = Math.max(0, Math.min(MAX_LETTER_CHUNKS, Math.floor(Number(params.fileChunkCount) || 0)));

  try {
    if (params.chunkDataUrl) {
      const cleanChunkSource = normalizeChunkableDataUrl(params.chunkDataUrl);
      if (!cleanChunkSource) {
        throw new Error('Format atau ukuran berkas asli tidak valid (maksimal 6 MB).');
      }
      const chunks = splitDataUrlIntoChunks(cleanChunkSource);
      if (chunks.length > MAX_LETTER_CHUNKS) {
        throw new Error('Ukuran berkas asli melebihi batas maksimal 6 MB.');
      }
      await writeSchoolLetterChunks({
        letterId: params.letterId,
        chunks,
        previousChunkCount: prevChunks,
        uid: effectiveUid,
      });
      inlineDataUrl = '';
      nextChunkCount = chunks.length;
    }

    await resilientUpdateDoc(doc(db, 'school_letters', params.letterId), {
      letterType: normalizeLetterType(params.letterType),
      agendaNumber: clampStr(params.agendaNumber, 40) || '001',
      letterNumber: clampStr(params.letterNumber, 80) || '-',
      letterDate: safeLetterDate,
      archiveDate: safeArchiveDate,
      senderOrRecipient: clampStr(params.senderOrRecipient, 150) || '-',
      subject: clampStr(params.subject, 200) || 'Surat',
      description: clampStr(params.description, 2000),
      fileName: clampStr(params.fileName, 200),
      fileMimeType: clampStr(params.fileMimeType, 120),
      fileSizeBytes: safeSize,
      fileDataUrl: inlineDataUrl,
      fileChunkCount: nextChunkCount,
      archivedByName: clampStr(params.archivedByName, 120) || 'Guru / Admin',
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    });

    if (prevChunks > nextChunkCount) {
      await deleteSchoolLetterChunksRange(params.letterId, nextChunkCount, prevChunks);
    }
    clearSchoolLetterOriginalCache(params.letterId);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSchoolLetterInFirestore(
  letterId: string,
  fileChunkCount = 0
): Promise<void> {
  const path = `school_letters/${letterId}`;
  try {
    await resilientDeleteDoc(doc(db, 'school_letters', letterId));
    const safeCount = Math.max(0, Math.min(MAX_LETTER_CHUNKS, Math.floor(Number(fileChunkCount) || 0)));
    if (safeCount > 0) {
      await deleteSchoolLetterChunksRange(letterId, 0, safeCount);
    }
    clearSchoolLetterOriginalCache(letterId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function normalizeDocumentationCategory(raw: string): DocumentationCategory {
  return (DOCUMENTATION_CATEGORIES as readonly string[]).includes(raw)
    ? (raw as DocumentationCategory)
    : 'Akademik';
}

function normalizeDocumentationThumbnail(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 85000) return '';
  return /^data:image\/[a-zA-Z0-9.+/-]+;base64,[A-Za-z0-9+/=]+$/.test(trimmed) ? trimmed : '';
}

function normalizeDocumentationFileDataUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 950000) return '';
  return /^data:[a-zA-Z0-9.+/-]*(;[a-zA-Z0-9.=_+-]+)*;base64,[A-Za-z0-9+/=]+$/.test(trimmed)
    ? trimmed
    : '';
}

export async function createSchoolDocumentationInFirestore(params: {
  title: string;
  activityDate: string;
  category: DocumentationCategory;
  description: string;
  files: DocumentationDraftFile[];
  archivedByName: string;
  uid: string;
  onProgress?: (statusText: string) => void;
}): Promise<{ id: string; files: DocumentationFileItem[] }> {
  const validFiles: DocumentationDraftFile[] = [];
  let keptPhotos = 0;
  for (const file of params.files) {
    if (validFiles.length >= MAX_DOCUMENTATION_TOTAL_FILES) break;
    if (!normalizeDocumentationFileDataUrl(file.fileDataUrl)) continue;
    if (file.fileKind === 'image') {
      if (keptPhotos >= MAX_DOCUMENTATION_PHOTOS) continue;
      keptPhotos += 1;
    }
    validFiles.push(file);
  }

  if (validFiles.length === 0) {
    throw new Error(
      `Minimal satu lampiran foto (maks. ${MAX_DOCUMENTATION_PHOTOS} foto) atau PDF yang valid wajib disertakan.`
    );
  }

  const docId = generateSafeId('dok');
  const docPath = `school_documentations/${docId}`;
  const safeActivityDate = /^\d{4}-\d{2}-\d{2}$/.test(params.activityDate)
    ? params.activityDate
    : getLocalDateISO();

  const photoFiles = validFiles.filter((f) => f.fileKind === 'image');
  const pdfFiles = validFiles.filter((f) => f.fileKind === 'pdf');
  const firstCoverRaw = photoFiles.find((f) => f.thumbnailDataUrl)?.thumbnailDataUrl || '';
  const coverThumbnailDataUrl = normalizeDocumentationThumbnail(firstCoverRaw);

  const totalOriginalBytes = validFiles.reduce(
    (sum, f) => sum + Math.max(0, Math.round(f.originalSizeBytes || 0)),
    0
  );
  const totalCompressedBytes = validFiles.reduce(
    (sum, f) => sum + Math.max(0, Math.round(f.compressedSizeBytes || 0)),
    0
  );

  params.onProgress?.('Menyimpan informasi kegiatan...');
  try {
    await resilientSetDoc(doc(db, 'school_documentations', docId), {
      schoolId: SCHOOL_ID,
      title: clampStr(params.title, 160) || 'Dokumentasi Kegiatan',
      activityDate: safeActivityDate,
      category: normalizeDocumentationCategory(params.category),
      description: clampStr(params.description, 2000),
      coverThumbnailDataUrl,
      fileCount: validFiles.length,
      photoCount: photoFiles.length,
      pdfCount: pdfFiles.length,
      totalOriginalBytes: Math.min(500000000, totalOriginalBytes),
      totalCompressedBytes: Math.min(100000000, totalCompressedBytes),
      archivedByName: clampStr(params.archivedByName, 120) || 'Guru / Admin',
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }

  // Prepare file payloads and commit batches of 4 files in parallel for maximum throughput
  const savedFiles: DocumentationFileItem[] = [];
  const filePayloads = validFiles.map((file, idx) => {
    const fileId = generateSafeId('dokf');
    const safeDataUrl = normalizeDocumentationFileDataUrl(file.fileDataUrl);
    const safeOrig = Math.max(0, Math.min(104857600, Math.round(file.originalSizeBytes || 0)));
    const safeComp = Math.max(0, Math.min(1048576, Math.round(file.compressedSizeBytes || 0)));
    const fileKind: 'image' | 'pdf' = file.fileKind === 'pdf' ? 'pdf' : 'image';
    const fileName = clampStr(file.fileName, 200) || `lampiran-${idx + 1}`;
    const fileMimeType = clampStr(file.fileMimeType, 120) || 'application/octet-stream';
    const storageUrl = clampStr(file.storageUrl, 500);
    const orderIndex = Math.min(30, idx);

    savedFiles.push({
      id: fileId,
      schoolId: SCHOOL_ID,
      documentationId: docId,
      fileKind,
      fileName,
      fileMimeType,
      originalSizeBytes: safeOrig,
      compressedSizeBytes: safeComp,
      fileDataUrl: safeDataUrl,
      storageUrl,
      orderIndex,
      createdBy: params.uid,
      createdAtMs: Date.now(),
    });

    return {
      fileId,
      data: {
        schoolId: SCHOOL_ID,
        documentationId: docId,
        fileKind,
        fileName,
        fileMimeType,
        originalSizeBytes: safeOrig,
        compressedSizeBytes: safeComp,
        fileDataUrl: safeDataUrl,
        storageUrl,
        orderIndex,
        createdBy: params.uid,
        createdAt: serverTimestamp(),
      },
    };
  });

  const CHUNK_SIZE = 4;
  let uploadedCount = 0;
  params.onProgress?.(`Mengunggah 0/${filePayloads.length} lampiran...`);

  const chunkPromises: Promise<void>[] = [];
  for (let i = 0; i < filePayloads.length; i += CHUNK_SIZE) {
    const chunk = filePayloads.slice(i, i + CHUNK_SIZE);
    const batch = resilientWriteBatch();
    chunk.forEach((item) => {
      batch.set(doc(db, 'school_documentation_files', item.fileId), item.data);
    });
    const commitPromise = batch
      .commit()
      .then(() => {
        uploadedCount += chunk.length;
        params.onProgress?.(`Mengunggah ${uploadedCount}/${filePayloads.length} lampiran...`);
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.WRITE, 'school_documentation_files');
      });
    chunkPromises.push(commitPromise);
  }

  await Promise.all(chunkPromises);
  return { id: docId, files: savedFiles };
}

export async function updateSchoolDocumentationInFirestore(params: {
  documentationId: string;
  title: string;
  activityDate: string;
  category: DocumentationCategory;
  description: string;
  uid: string;
}): Promise<void> {
  const path = `school_documentations/${params.documentationId}`;
  const safeActivityDate = /^\d{4}-\d{2}-\d{2}$/.test(params.activityDate)
    ? params.activityDate
    : getLocalDateISO();

  try {
    await resilientUpdateDoc(doc(db, 'school_documentations', params.documentationId), {
      title: clampStr(params.title, 160) || 'Dokumentasi Kegiatan',
      activityDate: safeActivityDate,
      category: normalizeDocumentationCategory(params.category),
      description: clampStr(params.description, 2000),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchDocumentationFilesFromFirestore(
  documentationId: string
): Promise<DocumentationFileItem[]> {
  const path = `school_documentation_files?documentationId=${documentationId}`;
  try {
    const snap = await resilientGetDocs(
      query(
        collection(db, 'school_documentation_files'),
        where('schoolId', '==', SCHOOL_ID),
        where('documentationId', '==', documentationId)
      ),
      {
        collectionName: 'school_documentation_files',
        filterFn: (d) => String(d.documentationId || '') === documentationId,
      }
    );
    const items: DocumentationFileItem[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const createdAtMs =
        typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : 0;
      items.push({
        id: docSnap.id,
        schoolId: d.schoolId || SCHOOL_ID,
        documentationId: String(d.documentationId || documentationId),
        fileKind: d.fileKind === 'pdf' ? 'pdf' : 'image',
        fileName: String(d.fileName || ''),
        fileMimeType: String(d.fileMimeType || ''),
        originalSizeBytes: typeof d.originalSizeBytes === 'number' ? d.originalSizeBytes : 0,
        compressedSizeBytes: typeof d.compressedSizeBytes === 'number' ? d.compressedSizeBytes : 0,
        fileDataUrl: String(d.fileDataUrl || ''),
        storageUrl: String(d.storageUrl || ''),
        orderIndex: typeof d.orderIndex === 'number' ? d.orderIndex : 0,
        createdBy: d.createdBy,
        createdAtMs,
      });
    });
    items.sort((a, b) => a.orderIndex - b.orderIndex || (a.createdAtMs || 0) - (b.createdAtMs || 0));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteSchoolDocumentationInFirestore(documentationId: string): Promise<void> {
  const path = `school_documentations/${documentationId}`;
  try {
    const filesSnap = await resilientGetDocs(
      query(
        collection(db, 'school_documentation_files'),
        where('schoolId', '==', SCHOOL_ID),
        where('documentationId', '==', documentationId)
      ),
      {
        collectionName: 'school_documentation_files',
        filterFn: (d) => String(d.documentationId || '') === documentationId,
      }
    );
    const deleteOps: Array<(batch: ResilientWriteBatch) => void> = [];
    filesSnap.forEach((fileSnap) => {
      deleteOps.push((batch) => {
        batch.delete(fileSnap.ref);
      });
    });
    deleteOps.push((batch) => {
      batch.delete(doc(db, 'school_documentations', documentationId));
    });
    await commitBatchedOperations(deleteOps, path, 200);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteSchoolDocumentationFileInFirestore(params: {
  documentation: SchoolDocumentation;
  fileToDelete: DocumentationFileItem;
  remainingFiles: DocumentationFileItem[];
  uid: string;
}): Promise<{
  deletedDocumentation: boolean;
  updatedDoc?: Partial<SchoolDocumentation>;
}> {
  const { documentation, fileToDelete, remainingFiles, uid } = params;
  const effectiveUid = auth.currentUser?.uid || uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }

  if (remainingFiles.length === 0) {
    await deleteSchoolDocumentationInFirestore(documentation.id);
    return { deletedDocumentation: true };
  }

  const remainingPhotos = remainingFiles.filter((f) => f.fileKind === 'image');
  const remainingPdfs = remainingFiles.filter((f) => f.fileKind === 'pdf');
  const firstRemainingPhoto = remainingPhotos[0];

  let coverThumbnailDataUrl = '';
  if (firstRemainingPhoto?.fileDataUrl) {
    const generatedThumb = await createCoverThumbnailFromDataUrl(firstRemainingPhoto.fileDataUrl);
    coverThumbnailDataUrl = normalizeDocumentationThumbnail(generatedThumb);
  }

  const totalOriginalBytes = Math.min(
    500000000,
    remainingFiles.reduce((sum, f) => sum + Math.max(0, Math.round(f.originalSizeBytes || 0)), 0)
  );
  const totalCompressedBytes = Math.min(
    100000000,
    remainingFiles.reduce((sum, f) => sum + Math.max(0, Math.round(f.compressedSizeBytes || 0)), 0)
  );

  const fileCount = Math.max(1, Math.min(30, remainingFiles.length));
  const photoCount = Math.min(30, remainingPhotos.length);
  const pdfCount = Math.min(30, remainingPdfs.length);
  const filePath = `school_documentation_files/${fileToDelete.id}`;

  try {
    const batch = resilientWriteBatch();
    batch.delete(doc(db, 'school_documentation_files', fileToDelete.id));
    batch.update(doc(db, 'school_documentations', documentation.id), {
      coverThumbnailDataUrl,
      fileCount,
      photoCount,
      pdfCount,
      totalOriginalBytes,
      totalCompressedBytes,
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      deletedDocumentation: false,
      updatedDoc: {
        coverThumbnailDataUrl,
        fileCount,
        photoCount,
        pdfCount,
        totalOriginalBytes,
        totalCompressedBytes,
        updatedAtMs: Date.now(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, filePath);
  }
}

export interface PromotionRecordInput {
  studentId: string;
  studentName: string;
  nis: string;
  nisn: string;
  sourceClass: ClassName;
  targetClass: ClassName | '';
  outcome: PromotionOutcome;
  notes?: string;
}

export async function savePromotionRecordsBatchInFirestore(params: {
  academicYear: string;
  entries: PromotionRecordInput[];
  existingPromotionRecordIds: Set<string>;
  recordedByName: string;
  uid: string;
}): Promise<number> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  const safeAcademicYear = clampStr(params.academicYear, 30) || '2026/2027';
  const safeRecorder = clampStr(params.recordedByName, 120) || 'Guru / Admin';
  if (params.entries.length === 0) return 0;

  const validEntries = params.entries
    .map((entry) => ({
      entry,
      cleanStudentId: clampStr(entry.studentId, 128).replace(/[^a-zA-Z0-9_-]/g, ''),
    }))
    .filter((item) => Boolean(item.cleanStudentId));

  if (validEntries.length === 0) return 0;

  const buildPayloads = (entry: PromotionRecordInput, cleanStudentId: string) => {
    const safeOutcome: PromotionOutcome =
      entry.outcome === 'lulus'
        ? 'lulus'
        : entry.outcome === 'tidak_naik'
        ? 'tidak_naik'
        : 'naik';
    const safeTargetClass: ClassName | '' = entry.targetClass
      ? normalizeClassLabel(entry.targetClass)
      : '';

    const updatePayload = {
      schoolId: SCHOOL_ID,
      academicYear: safeAcademicYear,
      studentId: cleanStudentId,
      studentName: clampStr(entry.studentName, 120) || 'Siswa',
      nis: clampStr(entry.nis, 30) || '-',
      nisn: clampStr(entry.nisn, 30) || '-',
      sourceClass: normalizeClassNameStrict(entry.sourceClass),
      targetClass: safeTargetClass,
      outcome: safeOutcome,
      notes: clampStr(entry.notes, 250),
      recordedByName: safeRecorder,
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    };
    const createPayload = {
      ...updatePayload,
      createdBy: effectiveUid,
      createdAt: serverTimestamp(),
    };
    return { updatePayload, createPayload };
  };

  const ops: Array<(batch: ResilientWriteBatch) => void> = validEntries.map(
    ({ entry, cleanStudentId }) => {
      const recordId = buildPromotionRecordId(safeAcademicYear, cleanStudentId);
      const ref = doc(db, 'promotion_records', recordId);
      const { updatePayload, createPayload } = buildPayloads(entry, cleanStudentId);

      if (params.existingPromotionRecordIds.has(recordId)) {
        return (batch) => batch.update(ref, updatePayload);
      }
      return (batch) => batch.set(ref, createPayload);
    }
  );

  try {
    await commitBatchedOperations(ops, 'promotion_records', 200);
    return ops.length;
  } catch (batchErr) {
    let savedIndividually = 0;
    let firstFatalErr: unknown = null;

    for (const { entry, cleanStudentId } of validEntries) {
      const recordId = buildPromotionRecordId(safeAcademicYear, cleanStudentId);
      const ref = doc(db, 'promotion_records', recordId);
      const { updatePayload, createPayload } = buildPayloads(entry, cleanStudentId);
      const hadExisting = params.existingPromotionRecordIds.has(recordId);

      try {
        if (hadExisting) {
          try {
            await resilientUpdateDoc(ref, updatePayload);
          } catch (updateErr) {
            if (isNotFoundFirestoreError(updateErr)) {
              await resilientSetDoc(ref, createPayload);
            } else if (isPermissionDeniedFirestoreError(updateErr)) {
              await safeReplaceLegacyDocInFirestore({
                ref,
                createPayload,
                expectedImmutable: {
                  schoolId: SCHOOL_ID,
                  academicYear: safeAcademicYear,
                  studentId: cleanStudentId,
                },
                requiredParentRef: doc(db, 'students', cleanStudentId),
                originalError: updateErr,
              });
            } else {
              throw updateErr;
            }
          }
        } else {
          try {
            await resilientSetDoc(ref, createPayload);
          } catch (createErr) {
            if (isPermissionDeniedFirestoreError(createErr)) {
              try {
                await resilientUpdateDoc(ref, updatePayload);
              } catch (updateErr) {
                if (isNotFoundFirestoreError(updateErr)) throw createErr;
                if (isPermissionDeniedFirestoreError(updateErr)) {
                  await safeReplaceLegacyDocInFirestore({
                    ref,
                    createPayload,
                    expectedImmutable: {
                      schoolId: SCHOOL_ID,
                      academicYear: safeAcademicYear,
                      studentId: cleanStudentId,
                    },
                    requiredParentRef: doc(db, 'students', cleanStudentId),
                    originalError: updateErr,
                  });
                } else {
                  throw updateErr;
                }
              }
            } else {
              throw createErr;
            }
          }
        }
        savedIndividually += 1;
      } catch (singleErr) {
        if (!firstFatalErr) firstFatalErr = singleErr;
      }
    }

    if (savedIndividually > 0 && !firstFatalErr) {
      return savedIndividually;
    }
    throw firstFatalErr || batchErr;
  }
}

export async function deletePromotionRecordsBatchInFirestore(
  recordIds: string[]
): Promise<void> {
  if (recordIds.length === 0) return;
  const ops: Array<(batch: ResilientWriteBatch) => void> = recordIds
    .filter((id) => Boolean(id && id.trim()))
    .map((id) => {
      const ref = doc(db, 'promotion_records', id.trim());
      return (batch) => {
        batch.delete(ref);
      };
    });
  if (ops.length > 0) {
    await commitBatchedOperations(ops, 'promotion_records', 250);
  }
}

export async function deleteSignedInUserInFirestore(params: {
  targetUid: string;
  targetRole: 'admin' | 'user';
  targetEmail: string;
}): Promise<void> {
  const safeUid = clampStr(params.targetUid, 128);
  const emailLower = clampStr(params.targetEmail, 200).toLowerCase();
  if (!safeUid) {
    throw new Error('ID akun pengguna tidak valid.');
  }
  if (isBootstrappedAdminEmail(emailLower)) {
    throw new Error('Akun Admin Utama tidak dapat dihapus.');
  }

  const userPath = `users/${safeUid}`;
  const batch = resilientWriteBatch();
  batch.delete(doc(db, 'users', safeUid));
  if (params.targetRole === 'admin') {
    batch.delete(doc(db, 'admins', safeUid));
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, userPath);
  }
}

function normalizeLibraryCondition(raw: string): LibraryCondition {
  return (LIBRARY_CONDITION_OPTIONS as readonly string[]).includes(raw)
    ? (raw as LibraryCondition)
    : 'Baik';
}

function normalizeLibraryBookCategory(raw: string): LibraryBookCategory | string {
  const trimmed = clampStr(raw, 60);
  if (!trimmed) return LIBRARY_BOOK_CATEGORIES[0];
  return trimmed;
}

function normalizeLibraryCount(val: number, min = 1, max = 10000): number {
  const num = Math.round(Number(val));
  if (!Number.isFinite(num) || num < min) return min;
  if (num > max) return max;
  return num;
}

export async function createLibraryBookInFirestore(params: {
  bookCode: string;
  title: string;
  category: string;
  author: string;
  totalCopies: number;
  availableStock?: number;
  condition: LibraryCondition;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('bk');
  const path = `library_books/${id}`;
  const safeTotal = normalizeLibraryCount(params.totalCopies, 1, 10000);
  const rawAvail =
    typeof params.availableStock === 'number' && Number.isFinite(params.availableStock)
      ? Math.round(params.availableStock)
      : safeTotal;
  const safeAvailable = Math.max(0, Math.min(safeTotal, rawAvail));

  try {
    await resilientSetDoc(doc(db, 'library_books', id), {
      schoolId: SCHOOL_ID,
      bookCode: clampStr(params.bookCode, 40) || 'BK-001',
      title: clampStr(params.title, 200) || 'Judul Buku',
      category: normalizeLibraryBookCategory(params.category),
      author: clampStr(params.author, 120) || '-',
      totalCopies: safeTotal,
      availableStock: safeAvailable,
      condition: normalizeLibraryCondition(params.condition),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLibraryBookInFirestore(params: {
  bookId: string;
  bookCode: string;
  title: string;
  category: string;
  author: string;
  totalCopies: number;
  availableStock: number;
  condition: LibraryCondition;
  uid: string;
}): Promise<void> {
  const path = `library_books/${params.bookId}`;
  const safeTotal = normalizeLibraryCount(params.totalCopies, 1, 10000);
  const safeAvailable = Math.max(0, Math.min(safeTotal, Math.round(Number(params.availableStock) || 0)));

  try {
    await resilientUpdateDoc(doc(db, 'library_books', params.bookId), {
      bookCode: clampStr(params.bookCode, 40) || 'BK-001',
      title: clampStr(params.title, 200) || 'Judul Buku',
      category: normalizeLibraryBookCategory(params.category),
      author: clampStr(params.author, 120) || '-',
      totalCopies: safeTotal,
      availableStock: safeAvailable,
      condition: normalizeLibraryCondition(params.condition),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLibraryBookInFirestore(bookId: string): Promise<void> {
  const path = `library_books/${bookId}`;
  try {
    await resilientDeleteDoc(doc(db, 'library_books', bookId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createLibraryLoanInFirestore(params: {
  borrowerType: LibraryBorrowerType;
  borrowerId: string;
  borrowerName: string;
  borrowerInfo: string;
  bookId: string;
  borrowDate: string;
  dueDate: string;
  notes: string;
  uid: string;
}): Promise<string> {
  const loanId = generateSafeId('ln');
  const path = `library_loans/${loanId}`;
  const safeBorrowDate = /^\d{4}-\d{2}-\d{2}$/.test(params.borrowDate)
    ? params.borrowDate
    : getLocalDateISO();
  const safeDueDate = /^\d{4}-\d{2}-\d{2}$/.test(params.dueDate)
    ? params.dueDate
    : getLocalDateISO();
  const safeType: LibraryBorrowerType = params.borrowerType === 'guru' ? 'guru' : 'siswa';
  const cleanBorrowerId = clampStr(params.borrowerId, 128).replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanBookId = clampStr(params.bookId, 128).replace(/[^a-zA-Z0-9_-]/g, '');

  if (!cleanBorrowerId || !cleanBookId) {
    throw new Error('Peminjam dan buku wajib dipilih.');
  }

  try {
    await resilientRunTransaction(async (tx) => {
      const bookRef = doc(db, 'library_books', cleanBookId);
      const bookSnap = await tx.get(bookRef);
      if (!bookSnap.exists()) {
        throw new Error('Data buku yang dipilih tidak ditemukan.');
      }

      const bookData = bookSnap.data();
      const prevAvailable =
        typeof bookData.availableStock === 'number' && Number.isFinite(bookData.availableStock)
          ? Math.round(bookData.availableStock)
          : 0;

      if (prevAvailable <= 0) {
        throw new Error('Stok buku yang tersedia sedang habis (0).');
      }

      tx.update(bookRef, {
        availableStock: prevAvailable - 1,
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'library_loans', loanId), {
        schoolId: SCHOOL_ID,
        borrowerType: safeType,
        borrowerId: cleanBorrowerId,
        borrowerName: clampStr(params.borrowerName, 120) || 'Peminjam',
        borrowerInfo: clampStr(params.borrowerInfo, 80),
        bookId: cleanBookId,
        bookCode: clampStr(String(bookData.bookCode || ''), 40),
        bookTitle: clampStr(String(bookData.title || ''), 200) || 'Buku Perpustakaan',
        borrowDate: safeBorrowDate,
        dueDate: safeDueDate,
        returnDate: '',
        status: 'Dipinjam',
        notes: clampStr(params.notes, 250),
        createdBy: params.uid,
        createdAt: serverTimestamp(),
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      });
    });

    return loanId;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('tidak ditemukan') ||
        error.message.includes('habis'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function returnLibraryBookInFirestore(params: {
  loanId: string;
  bookId: string;
  returnDate?: string;
  uid: string;
}): Promise<void> {
  const path = `library_loans/${params.loanId}`;
  const safeReturnDate =
    params.returnDate && /^\d{4}-\d{2}-\d{2}$/.test(params.returnDate)
      ? params.returnDate
      : getLocalDateISO();

  try {
    await resilientRunTransaction(async (tx) => {
      const loanRef = doc(db, 'library_loans', params.loanId);
      const loanSnap = await tx.get(loanRef);
      if (!loanSnap.exists()) {
        throw new Error('Data peminjaman tidak ditemukan.');
      }

      const loanData = loanSnap.data();
      if (loanData.status === 'Dikembalikan') {
        throw new Error('Buku ini sudah ditandai dikembalikan.');
      }

      const targetBookId = String(loanData.bookId || params.bookId || '');
      const bookRef = targetBookId ? doc(db, 'library_books', targetBookId) : null;
      const bookSnap = bookRef ? await tx.get(bookRef) : null;

      tx.update(loanRef, {
        status: 'Dikembalikan',
        returnDate: safeReturnDate,
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      });

      if (bookRef && bookSnap && bookSnap.exists()) {
        const bData = bookSnap.data();
        const totalCopies =
          typeof bData.totalCopies === 'number' && Number.isFinite(bData.totalCopies)
            ? Math.max(1, Math.round(bData.totalCopies))
            : 1;
        const prevAvailable =
          typeof bData.availableStock === 'number' && Number.isFinite(bData.availableStock)
            ? Math.max(0, Math.round(bData.availableStock))
            : 0;
        const nextAvailable = Math.min(totalCopies, prevAvailable + 1);

        tx.update(bookRef, {
          availableStock: nextAvailable,
          updatedBy: params.uid,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('tidak ditemukan') ||
        error.message.includes('sudah ditandai dikembalikan'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLibraryLoanInFirestore(params: {
  loanId: string;
  uid: string;
}): Promise<void> {
  const path = `library_loans/${params.loanId}`;
  try {
    await resilientRunTransaction(async (tx) => {
      const loanRef = doc(db, 'library_loans', params.loanId);
      const loanSnap = await tx.get(loanRef);
      if (!loanSnap.exists()) return;

      const loanData = loanSnap.data();
      const targetBookId = String(loanData.bookId || '');
      let bookRef = null;
      let bookSnap = null;
      if (loanData.status === 'Dipinjam' && targetBookId) {
        bookRef = doc(db, 'library_books', targetBookId);
        bookSnap = await tx.get(bookRef);
      }

      if (bookRef && bookSnap && bookSnap.exists()) {
        const bData = bookSnap.data();
        const totalCopies =
          typeof bData.totalCopies === 'number' && Number.isFinite(bData.totalCopies)
            ? Math.max(1, Math.round(bData.totalCopies))
            : 1;
        const prevAvailable =
          typeof bData.availableStock === 'number' && Number.isFinite(bData.availableStock)
            ? Math.max(0, Math.round(bData.availableStock))
            : 0;
        tx.update(bookRef, {
          availableStock: Math.min(totalCopies, prevAvailable + 1),
          updatedBy: params.uid,
          updatedAt: serverTimestamp(),
        });
      }

      tx.delete(loanRef);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createLibraryAssetInFirestore(params: {
  assetCode: string;
  assetName: string;
  quantity: number;
  condition: LibraryCondition;
  notes: string;
  uid: string;
}): Promise<string> {
  const id = generateSafeId('ast');
  const path = `library_assets/${id}`;
  try {
    await resilientSetDoc(doc(db, 'library_assets', id), {
      schoolId: SCHOOL_ID,
      assetCode: clampStr(params.assetCode, 40) || 'AST-001',
      assetName: clampStr(params.assetName, 120) || 'Inventaris Perpustakaan',
      quantity: normalizeLibraryCount(params.quantity, 1, 10000),
      condition: normalizeLibraryCondition(params.condition),
      notes: clampStr(params.notes, 250),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLibraryAssetInFirestore(params: {
  assetId: string;
  assetCode: string;
  assetName: string;
  quantity: number;
  condition: LibraryCondition;
  notes: string;
  uid: string;
}): Promise<void> {
  const path = `library_assets/${params.assetId}`;
  try {
    await resilientUpdateDoc(doc(db, 'library_assets', params.assetId), {
      assetCode: clampStr(params.assetCode, 40) || 'AST-001',
      assetName: clampStr(params.assetName, 120) || 'Inventaris Perpustakaan',
      quantity: normalizeLibraryCount(params.quantity, 1, 10000),
      condition: normalizeLibraryCondition(params.condition),
      notes: clampStr(params.notes, 250),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLibraryAssetInFirestore(assetId: string): Promise<void> {
  const path = `library_assets/${assetId}`;
  try {
    await resilientDeleteDoc(doc(db, 'library_assets', assetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importLibraryBooksBatch(params: {
  rows: LibraryBookImportRow[];
  mode: 'append' | 'replace';
  existingBooks: LibraryBookItem[];
  activeLoansByBookId: Map<string, number>;
  uid: string;
}): Promise<{ createdCount: number; updatedCount: number }> {
  const { rows, mode, existingBooks, activeLoansByBookId, uid } = params;
  if (rows.length === 0) {
    return { createdCount: 0, updatedCount: 0 };
  }

  const ops: Array<(batch: ResilientWriteBatch) => void> = [];
  let createdCount = 0;
  let updatedCount = 0;

  if (mode === 'replace') {
    const hasBorrowed = existingBooks.some(
      (book) => (activeLoansByBookId.get(book.id) || 0) > 0
    );
    if (hasBorrowed) {
      throw new Error(
        'Tidak dapat mengganti seluruh data buku karena masih ada buku yang sedang dipinjam pada menu Sirkulasi. Gunakan mode "Tambahkan / Perbarui" atau kembalikan buku terlebih dahulu.'
      );
    }

    existingBooks.forEach((book) => {
      const ref = doc(db, 'library_books', book.id);
      ops.push((b) => b.delete(ref));
    });
  }

  const existingByCode = new Map<string, LibraryBookItem>();
  if (mode === 'append') {
    existingBooks.forEach((book) => {
      const codeKey = book.bookCode.trim().toLowerCase();
      if (codeKey && !existingByCode.has(codeKey)) {
        existingByCode.set(codeKey, book);
      }
    });
  }

  const consumedIds = new Set<string>();

  rows.forEach((row, idx) => {
    const rawCode = clampStr(row.bookCode, 40);
    let safeCode = rawCode || `BK-${String(idx + 1).padStart(3, '0')}`;
    const safeTitle = clampStr(row.title, 200) || 'Judul Buku';
    const safeCategory = normalizeLibraryBookCategory(row.category);
    const safeAuthor = clampStr(row.author, 120) || '-';
    const safeCondition = normalizeLibraryCondition(row.condition);
    const safeTotal = normalizeLibraryCount(row.totalCopies, 1, 10000);

    const codeKey = safeCode.toLowerCase();
    const matched = mode === 'append' ? existingByCode.get(codeKey) : undefined;

    if (matched && !consumedIds.has(matched.id)) {
      consumedIds.add(matched.id);
      const activeBorrowed = activeLoansByBookId.get(matched.id) || 0;
      const effectiveTotal = Math.max(safeTotal, activeBorrowed);
      const maxAvailable = Math.max(0, effectiveTotal - activeBorrowed);
      const requestedAvailable = Number.isFinite(row.availableStock)
        ? Math.round(row.availableStock)
        : maxAvailable;
      const safeAvailable = Math.max(0, Math.min(maxAvailable, requestedAvailable));

      updatedCount++;
      const ref = doc(db, 'library_books', matched.id);
      ops.push((b) =>
        b.update(ref, {
          bookCode: safeCode,
          title: safeTitle,
          category: safeCategory,
          author: safeAuthor,
          totalCopies: effectiveTotal,
          availableStock: safeAvailable,
          condition: safeCondition,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      if (matched && consumedIds.has(matched.id) && !rawCode) {
        safeCode = `BK-${String(existingBooks.length + createdCount + 1).padStart(3, '0')}`;
      }
      const rawAvail = Number.isFinite(row.availableStock)
        ? Math.round(row.availableStock)
        : safeTotal;
      const safeAvailable = Math.max(0, Math.min(safeTotal, rawAvail));
      createdCount++;
      const id = generateSafeId('bk');
      const ref = doc(db, 'library_books', id);
      ops.push((b) =>
        b.set(ref, {
          schoolId: SCHOOL_ID,
          bookCode: safeCode,
          title: safeTitle,
          category: safeCategory,
          author: safeAuthor,
          totalCopies: safeTotal,
          availableStock: safeAvailable,
          condition: safeCondition,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        })
      );
    }
  });

  if (ops.length > 0) {
    await commitBatchedOperations(ops, 'library_books', 25);
  }

  return { createdCount, updatedCount };
}

export async function importLibraryAssetsBatch(params: {
  rows: LibraryAssetImportRow[];
  mode: 'append' | 'replace';
  existingAssets: LibraryAssetItem[];
  uid: string;
}): Promise<{ createdCount: number; updatedCount: number }> {
  const { rows, mode, existingAssets, uid } = params;
  if (rows.length === 0) {
    return { createdCount: 0, updatedCount: 0 };
  }

  const ops: Array<(batch: ResilientWriteBatch) => void> = [];
  let createdCount = 0;
  let updatedCount = 0;

  if (mode === 'replace') {
    existingAssets.forEach((asset) => {
      const ref = doc(db, 'library_assets', asset.id);
      ops.push((b) => b.delete(ref));
    });
  }

  const existingByCode = new Map<string, LibraryAssetItem>();
  if (mode === 'append') {
    existingAssets.forEach((asset) => {
      const codeKey = asset.assetCode.trim().toLowerCase();
      if (codeKey && !existingByCode.has(codeKey)) {
        existingByCode.set(codeKey, asset);
      }
    });
  }

  const consumedIds = new Set<string>();

  rows.forEach((row, idx) => {
    const rawCode = clampStr(row.assetCode, 40);
    let safeCode = rawCode || `AST-${String(idx + 1).padStart(3, '0')}`;
    const safeName = clampStr(row.assetName, 120) || 'Inventaris Perpustakaan';
    const safeQuantity = normalizeLibraryCount(row.quantity, 1, 10000);
    const safeCondition = normalizeLibraryCondition(row.condition);
    const safeNotes = clampStr(row.notes, 250);

    const codeKey = safeCode.toLowerCase();
    const matched = mode === 'append' ? existingByCode.get(codeKey) : undefined;

    if (matched && !consumedIds.has(matched.id)) {
      consumedIds.add(matched.id);
      updatedCount++;
      const ref = doc(db, 'library_assets', matched.id);
      ops.push((b) =>
        b.update(ref, {
          assetCode: safeCode,
          assetName: safeName,
          quantity: safeQuantity,
          condition: safeCondition,
          notes: safeNotes,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      if (matched && consumedIds.has(matched.id) && !rawCode) {
        safeCode = `AST-${String(existingAssets.length + createdCount + 1).padStart(3, '0')}`;
      }
      createdCount++;
      const id = generateSafeId('ast');
      const ref = doc(db, 'library_assets', id);
      ops.push((b) =>
        b.set(ref, {
          schoolId: SCHOOL_ID,
          assetCode: safeCode,
          assetName: safeName,
          quantity: safeQuantity,
          condition: safeCondition,
          notes: safeNotes,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        })
      );
    }
  });

  if (ops.length > 0) {
    await commitBatchedOperations(ops, 'library_assets', 25);
  }

  return { createdCount, updatedCount };
}

export async function createModulArchiveInFirestore(params: {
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
  uid: string;
}): Promise<string> {
  const id = generateSafeId('mod');
  const path = `modul_archives/${id}`;
  const safeSemester: 'Ganjil' | 'Genap' = params.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const trimmedMd = String(params.markdown || '').trim().slice(0, 120000);
  if (!trimmedMd) {
    throw new Error('Isi modul ajar masih kosong.');
  }

  try {
    await resilientSetDoc(doc(db, 'modul_archives', id), {
      schoolId: SCHOOL_ID,
      title: clampStr(params.title, 200) || 'Modul Ajar Kurikulum Merdeka',
      mataPelajaran: clampStr(params.mataPelajaran, 120) || 'Pembelajaran SD',
      faseKelas: clampStr(params.faseKelas, 40) || 'Fase B - Kelas 4',
      semester: safeSemester,
      academicYear: clampStr(params.academicYear, 30) || '2026/2027',
      bab: clampStr(params.bab, 150),
      topikMateri: clampStr(params.topikMateri, 200) || 'Materi Pembelajaran',
      authorName: clampStr(params.authorName, 120) || 'Guru SD',
      formDataJson: String(params.formDataJson || '').slice(0, 12000),
      markdown: trimmedMd,
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteModulArchiveInFirestore(archiveId: string): Promise<void> {
  const path = `modul_archives/${archiveId}`;
  try {
    await resilientDeleteDoc(doc(db, 'modul_archives', archiveId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function ensureClassInSchoolSettings(params: {
  className: ClassName;
  currentClassList: ClassName[];
  settings: SchoolSettings;
  hasExistingSettings: boolean;
  uid: string;
}): Promise<void> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  const clean = normalizeClassLabel(params.className);
  if (!clean) return;
  const baseList =
    params.currentClassList.length > 0 ? [...params.currentClassList] : [...CLASS_LIST];
  if (baseList.some((c) => c.toLowerCase() === clean.toLowerCase())) return;
  const nextList = [...baseList, clean].slice(0, 40);
  const settingsRef = doc(db, 'school_settings', 'main');
  const createPayload = {
    schoolId: SCHOOL_ID,
    schoolName: clampStr(params.settings.schoolName, 150) || 'SD Negeri',
    schoolAddress: clampStr(params.settings.schoolAddress, 250),
    city: clampStr(params.settings.city, 100) || 'Jakarta',
    academicYear: clampStr(params.settings.academicYear, 30) || '2026/2027',
    semester: params.settings.semester === 'Genap' ? 'Genap' : 'Ganjil',
    principalName: clampStr(params.settings.principalName, 120),
    principalNip: clampStr(params.settings.principalNip, 40),
    classList: nextList,
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };
  try {
    if (params.hasExistingSettings) {
      try {
        await resilientUpdateDoc(settingsRef, {
          classList: nextList,
          updatedBy: effectiveUid,
          updatedAt: serverTimestamp(),
        });
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(settingsRef, createPayload);
        } else {
          throw updateErr;
        }
      }
    } else {
      await resilientSetDoc(settingsRef, createPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'school_settings/main');
  }
}

export async function renameClassInFirestore(params: {
  oldClassName: ClassName;
  newClassName: ClassName;
  currentClassList: ClassName[];
  settings: SchoolSettings;
  hasExistingSettings: boolean;
  uid: string;
}): Promise<{ updatedDocs: number }> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  const oldCls = normalizeClassLabel(params.oldClassName);
  const newCls = normalizeClassLabel(params.newClassName);
  if (!oldCls || !newCls || oldCls === newCls) {
    return { updatedDocs: 0 };
  }

  let updatedDocs = 0;

  try {
    const [
      stuSnap,
      attSnap,
      caseSnap,
      promoSnap,
      schSnap,
      sarprasSnap,
      teachersSnap,
      accSnap,
      loansSnap,
      homeroomSnap,
      raporGradesSnap,
      raporKelengkapanSnap,
      kokRecSnap,
      kokCfgSnap,
      journalSnap,
      kisiSoalSnap,
    ] = await Promise.all([
      resilientGetDocs(query(collection(db, 'students'), where('schoolId', '==', SCHOOL_ID), limit(5000)), { collectionName: 'students', limitCount: 5000 }),
      resilientGetDocs(query(collection(db, 'attendance'), where('schoolId', '==', SCHOOL_ID), limit(10000)), { collectionName: 'attendance', limitCount: 10000 }),
      resilientGetDocs(query(collection(db, 'student_cases'), where('schoolId', '==', SCHOOL_ID), limit(3000)), { collectionName: 'student_cases', limitCount: 3000 }),
      resilientGetDocs(query(collection(db, 'promotion_records'), where('schoolId', '==', SCHOOL_ID), limit(5000)), { collectionName: 'promotion_records', limitCount: 5000 }),
      resilientGetDocs(query(collection(db, 'lesson_schedules'), where('schoolId', '==', SCHOOL_ID), limit(2000)), { collectionName: 'lesson_schedules', limitCount: 2000 }),
      resilientGetDocs(query(collection(db, 'sarpras_assets'), where('schoolId', '==', SCHOOL_ID), limit(3000)), { collectionName: 'sarpras_assets', limitCount: 3000 }),
      resilientGetDocs(query(collection(db, 'teachers'), where('schoolId', '==', SCHOOL_ID), limit(1000)), { collectionName: 'teachers', limitCount: 1000 }),
      resilientGetDocs(query(collection(db, 'teacher_accounts'), where('schoolId', '==', SCHOOL_ID), limit(1000)), { collectionName: 'teacher_accounts', limitCount: 1000 }),
      resilientGetDocs(query(collection(db, 'library_loans'), where('schoolId', '==', SCHOOL_ID), limit(5000)), { collectionName: 'library_loans', limitCount: 5000 }),
      resilientGetDocs(query(collection(db, 'homeroom_teachers'), where('schoolId', '==', SCHOOL_ID), limit(500)), { collectionName: 'homeroom_teachers', limitCount: 500 }),
      resilientGetDocs(query(collection(db, 'raporku_grades'), where('schoolId', '==', SCHOOL_ID), limit(10000)), { collectionName: 'raporku_grades', limitCount: 10000 }),
      resilientGetDocs(query(collection(db, 'raporku_kelengkapan'), where('schoolId', '==', SCHOOL_ID), limit(5000)), { collectionName: 'raporku_kelengkapan', limitCount: 5000 }),
      resilientGetDocs(query(collection(db, 'kokurikuler_records'), where('schoolId', '==', SCHOOL_ID), limit(5000)), { collectionName: 'kokurikuler_records', limitCount: 5000 }),
      resilientGetDocs(query(collection(db, 'kokurikuler_class_configs'), where('schoolId', '==', SCHOOL_ID), limit(1000)), { collectionName: 'kokurikuler_class_configs', limitCount: 1000 }),
      resilientGetDocs(query(collection(db, 'teaching_journals'), where('schoolId', '==', SCHOOL_ID), limit(5000)), { collectionName: 'teaching_journals', limitCount: 5000 }),
      resilientGetDocs(query(collection(db, 'kisi_soal'), where('schoolId', '==', SCHOOL_ID), limit(2000)), { collectionName: 'kisi_soal', limitCount: 2000 }),
    ]);

    const stuOps: Array<(batch: ResilientWriteBatch) => void> = [];
    stuSnap.forEach((d) => {
      if (normalizeClassLabel(String(d.data().className || '')) === oldCls) {
        updatedDocs++;
        stuOps.push((b) =>
          b.update(d.ref, {
            className: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (stuOps.length > 0) await commitBatchedOperations(stuOps, 'students', 10);

    const attOps: Array<(batch: ResilientWriteBatch) => void> = [];
    attSnap.forEach((d) => {
      if (normalizeClassLabel(String(d.data().className || '')) === oldCls) {
        updatedDocs++;
        attOps.push((b) =>
          b.update(d.ref, {
            className: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (attOps.length > 0) await commitBatchedOperations(attOps, 'attendance', 5);

    const caseOps: Array<(batch: ResilientWriteBatch) => void> = [];
    caseSnap.forEach((d) => {
      if (normalizeClassLabel(String(d.data().className || '')) === oldCls) {
        updatedDocs++;
        caseOps.push((b) =>
          b.update(d.ref, {
            className: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (caseOps.length > 0) await commitBatchedOperations(caseOps, 'student_cases', 50);

    const promoOps: Array<(batch: ResilientWriteBatch) => void> = [];
    promoSnap.forEach((d) => {
      const data = d.data();
      const src = normalizeClassLabel(String(data.sourceClass || ''));
      const tgt = normalizeClassLabel(String(data.targetClass || ''));
      if (src === oldCls || tgt === oldCls) {
        updatedDocs++;
        promoOps.push((b) =>
          b.update(d.ref, {
            sourceClass: src === oldCls ? newCls : src,
            targetClass: tgt === oldCls ? newCls : tgt,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (promoOps.length > 0) await commitBatchedOperations(promoOps, 'promotion_records', 50);

    const schOps: Array<(batch: ResilientWriteBatch) => void> = [];
    schSnap.forEach((d) => {
      if (normalizeClassLabel(String(d.data().className || '')) === oldCls) {
        updatedDocs++;
        schOps.push((b) =>
          b.update(d.ref, {
            className: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (schOps.length > 0) await commitBatchedOperations(schOps, 'lesson_schedules', 50);

    const sarprasOps: Array<(batch: ResilientWriteBatch) => void> = [];
    sarprasSnap.forEach((d) => {
      if (normalizeClassLabel(String(d.data().room || '')) === oldCls) {
        updatedDocs++;
        sarprasOps.push((b) =>
          b.update(d.ref, {
            room: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (sarprasOps.length > 0) await commitBatchedOperations(sarprasOps, 'sarpras_assets', 50);

    const tchOps: Array<(batch: ResilientWriteBatch) => void> = [];
    teachersSnap.forEach((d) => {
      if (normalizeClassLabel(String(d.data().assignedClass || '')) === oldCls) {
        updatedDocs++;
        tchOps.push((b) =>
          b.update(d.ref, {
            assignedClass: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (tchOps.length > 0) await commitBatchedOperations(tchOps, 'teachers', 50);

    const accOps: Array<(batch: ResilientWriteBatch) => void> = [];
    accSnap.forEach((d) => {
      const data = d.data();
      const curAssigned = normalizeClassLabel(String(data.assignedClass || ''));
      const curNotes = String(data.notes || '');
      const assignedMatched = curAssigned === oldCls;
      const notesMatched = curNotes.toLowerCase().includes(oldCls.toLowerCase());
      if (assignedMatched || notesMatched) {
        updatedDocs++;
        const escapedOld = oldCls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const nextNotes = notesMatched
          ? curNotes.replace(new RegExp(escapedOld, 'gi'), newCls).slice(0, 150)
          : curNotes;
        accOps.push((b) =>
          b.update(d.ref, {
            assignedClass: assignedMatched ? newCls : curAssigned,
            notes: nextNotes,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (accOps.length > 0) await commitBatchedOperations(accOps, 'teacher_accounts', 50);

    const loanOps: Array<(batch: ResilientWriteBatch) => void> = [];
    loansSnap.forEach((d) => {
      const info = String(d.data().borrowerInfo || '');
      const prefixMatch =
        info === oldCls || info.startsWith(`${oldCls} `) || info.includes(`(${oldCls})`);
      if (prefixMatch) {
        updatedDocs++;
        const escapedOld = oldCls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const nextInfo = info.replace(new RegExp(escapedOld, 'g'), newCls).slice(0, 80);
        loanOps.push((b) =>
          b.update(d.ref, {
            borrowerInfo: nextInfo,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (loanOps.length > 0) await commitBatchedOperations(loanOps, 'library_loans', 50);

    const raporGradeOps: Array<(batch: ResilientWriteBatch) => void> = [];
    raporGradesSnap.forEach((d) => {
      if (normalizeClassLabel(String(d.data().className || '')) === oldCls) {
        updatedDocs++;
        raporGradeOps.push((b) =>
          b.update(d.ref, {
            className: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (raporGradeOps.length > 0) await commitBatchedOperations(raporGradeOps, 'raporku_grades', 5);

    const raporKelOps: Array<(batch: ResilientWriteBatch) => void> = [];
    raporKelengkapanSnap.forEach((d) => {
      if (normalizeClassLabel(String(d.data().className || '')) === oldCls) {
        updatedDocs++;
        raporKelOps.push((b) =>
          b.update(d.ref, {
            className: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (raporKelOps.length > 0) await commitBatchedOperations(raporKelOps, 'raporku_kelengkapan', 5);

    const kokRecOps: Array<(batch: ResilientWriteBatch) => void> = [];
    kokRecSnap.forEach((d) => {
      if (normalizeClassLabel(String(d.data().className || '')) === oldCls) {
        updatedDocs++;
        kokRecOps.push((b) =>
          b.update(d.ref, {
            className: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (kokRecOps.length > 0) await commitBatchedOperations(kokRecOps, 'kokurikuler_records', 5);

    const journalOps: Array<(batch: ResilientWriteBatch) => void> = [];
    journalSnap.forEach((d) => {
      if (normalizeClassLabel(String(d.data().className || '')) === oldCls) {
        updatedDocs++;
        journalOps.push((b) =>
          b.update(d.ref, {
            className: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (journalOps.length > 0) await commitBatchedOperations(journalOps, 'teaching_journals', 50);

    const kisiSoalOps: Array<(batch: ResilientWriteBatch) => void> = [];
    kisiSoalSnap.forEach((d) => {
      if (normalizeClassLabel(String(d.data().className || '')) === oldCls) {
        updatedDocs++;
        kisiSoalOps.push((b) =>
          b.update(d.ref, {
            className: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (kisiSoalOps.length > 0) await commitBatchedOperations(kisiSoalOps, 'kisi_soal', 20);

    const existingKokCfgIds = new Set<string>();
    kokCfgSnap.forEach((d) => existingKokCfgIds.add(d.id));
    for (const d of kokCfgSnap.docs) {
      const data = d.data();
      if (normalizeClassLabel(String(data.className || '')) === oldCls) {
        updatedDocs++;
        const yr = clampStr(String(data.academicYear || '2026/2027'), 30) || '2026/2027';
        const sem: 'Ganjil' | 'Genap' = data.semester === 'Genap' ? 'Genap' : 'Ganjil';
        const newCfgId = buildKokurikulerClassConfigDocId(yr, sem, newCls);
        const newCfgRef = doc(db, 'kokurikuler_class_configs', newCfgId);
        const activities = sanitizeClassActivitiesList(
          data.kegiatanAktifKelas as KokurikulerClassActivityRef[] | undefined
        );
        if (d.id !== newCfgId) {
          if (existingKokCfgIds.has(newCfgId)) {
            await resilientUpdateDoc(newCfgRef, {
              kegiatanAktifKelas: activities,
              updatedBy: effectiveUid,
              updatedAt: serverTimestamp(),
            });
          } else {
            await resilientSetDoc(newCfgRef, {
              schoolId: SCHOOL_ID,
              academicYear: yr,
              semester: sem,
              className: newCls,
              kegiatanAktifKelas: activities,
              createdBy: effectiveUid,
              createdAt: serverTimestamp(),
              updatedBy: effectiveUid,
              updatedAt: serverTimestamp(),
            });
          }
          await resilientDeleteDoc(d.ref);
        }
      }
    }

    const homeroomOps: Array<(batch: ResilientWriteBatch) => void> = [];
    const existingHomeroomSlugs = new Set<string>();
    let oldHomeroomDoc: { id: string; ref: ReturnType<typeof doc>; name: string; nip: string } | null =
      null;
    homeroomSnap.forEach((d) => {
      existingHomeroomSlugs.add(d.id);
      if (normalizeClassLabel(String(d.data().className || '')) === oldCls) {
        oldHomeroomDoc = {
          id: d.id,
          ref: d.ref,
          name: clampStr(String(d.data().name || ''), 120),
          nip: clampStr(String(d.data().nip || ''), 40),
        };
      }
    });
    if (oldHomeroomDoc) {
      updatedDocs++;
      const newSlug = classToSlug(newCls);
      const newRef = doc(db, 'homeroom_teachers', newSlug);
      const foundDoc = oldHomeroomDoc as {
        id: string;
        ref: ReturnType<typeof doc>;
        name: string;
        nip: string;
      };
      if (foundDoc.id === newSlug) {
        homeroomOps.push((b) =>
          b.update(foundDoc.ref, {
            className: newCls,
            updatedBy: effectiveUid,
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        if (existingHomeroomSlugs.has(newSlug)) {
          homeroomOps.push((b) =>
            b.update(newRef, {
              className: newCls,
              name: foundDoc.name,
              nip: foundDoc.nip,
              updatedBy: effectiveUid,
              updatedAt: serverTimestamp(),
            })
          );
        } else {
          homeroomOps.push((b) =>
            b.set(newRef, {
              schoolId: SCHOOL_ID,
              className: newCls,
              name: foundDoc.name,
              nip: foundDoc.nip,
              updatedBy: effectiveUid,
              updatedAt: serverTimestamp(),
            })
          );
        }
        homeroomOps.push((b) => b.delete(foundDoc.ref));
      }
    }
    if (homeroomOps.length > 0) await commitBatchedOperations(homeroomOps, 'homeroom_teachers', 20);

    // Persist renamed class list into school_settings/main so UI tabs/lists reflect the rename
    const baseList =
      params.currentClassList.length > 0 ? [...params.currentClassList] : [...CLASS_LIST];
    const seen = new Set<string>();
    const nextList: ClassName[] = [];
    let replaced = false;
    baseList.forEach((item) => {
      const mapped = item === oldCls ? newCls : item;
      if (item === oldCls) replaced = true;
      const key = mapped.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        nextList.push(mapped);
      }
    });
    if (!replaced && !seen.has(newCls.toLowerCase())) {
      nextList.push(newCls);
    }

    const settingsRef = doc(db, 'school_settings', 'main');
    const createSettingsPayload = {
      schoolId: SCHOOL_ID,
      schoolName: clampStr(params.settings.schoolName, 150) || 'SD Negeri',
      schoolAddress: clampStr(params.settings.schoolAddress, 250),
      city: clampStr(params.settings.city, 100) || 'Jakarta',
      academicYear: clampStr(params.settings.academicYear, 30) || '2026/2027',
      semester: params.settings.semester === 'Genap' ? 'Genap' : 'Ganjil',
      principalName: clampStr(params.settings.principalName, 120),
      principalNip: clampStr(params.settings.principalNip, 40),
      classList: nextList.slice(0, 40),
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    };

    if (params.hasExistingSettings) {
      try {
        await resilientUpdateDoc(settingsRef, {
          classList: nextList.slice(0, 40),
          updatedBy: effectiveUid,
          updatedAt: serverTimestamp(),
        });
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(settingsRef, createSettingsPayload);
        } else {
          throw updateErr;
        }
      }
    } else {
      await resilientSetDoc(settingsRef, createSettingsPayload);
    }

    return { updatedDocs };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'school_settings/main');
  }
}

// ==================== RAPORKU FIRESTORE SERVICES ====================

function normalizeRaporFase(raw: string | undefined | null): RaporFase {
  if (raw === 'Fase A' || raw === 'Fase B' || raw === 'Fase C') return raw;
  return 'Fase A';
}

function normalizeSeniBranch(raw: string | undefined | null): SeniBranch | '' {
  return (SENI_BRANCH_OPTIONS as readonly string[]).includes(String(raw ?? ''))
    ? (String(raw) as SeniBranch)
    : '';
}

function clampRaporScore(raw: number | undefined | null): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num * 100) / 100));
}

function clampSafeIdToken(raw: string | undefined | null, fallback: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export async function saveRaporTpConfigInFirestore(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  tingkat: string;
  fase?: RaporFase;
  baseSubject: string;
  seniBranch: SeniBranch | '';
  subjectName: string;
  kkm: number;
  tpItems: RaporTpItem[];
  existingConfig?: RaporTpConfig;
  uid: string;
}): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  const safeYear = clampStr(params.academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = params.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeTingkat = clampStr(params.tingkat, 30) || 'Kelas 1';
  const safeFase = params.fase
    ? normalizeRaporFase(params.fase)
    : getFaseFromTingkat(safeTingkat);
  const safeBaseSubject = clampStr(params.baseSubject, 100) || 'Mata Pelajaran';
  const safeSeniBranch = normalizeSeniBranch(params.seniBranch);
  const safeSubjectName = clampStr(params.subjectName, 100) || safeBaseSubject;
  const safeKkm = clampRaporScore(params.kkm);

  const safeTpItems = params.tpItems
    .filter((item) => clampStr(item.description, 500).length > 0)
    .slice(0, 30)
    .map((item, idx) => ({
      id: clampSafeIdToken(item.id, `tp_${idx + 1}`),
      tingkat: safeTingkat,
      fase: safeFase,
      semester: item.semester === 'Genap' ? ('Genap' as const) : ('Ganjil' as const),
      description: clampStr(item.description, 500),
    }));

  const configId =
    params.existingConfig?.id ||
    buildRaporTpConfigId(safeYear, safeSemester, safeTingkat, safeSubjectName);
  const path = `raporku_tp_configs/${configId}`;
  const ref = doc(db, 'raporku_tp_configs', configId);

  const updatePayload = {
    tingkat: safeTingkat,
    baseSubject: safeBaseSubject,
    seniBranch: safeSeniBranch,
    kkm: safeKkm,
    tpItems: safeTpItems,
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };
  const createPayload = {
    schoolId: SCHOOL_ID,
    academicYear: safeYear,
    semester: safeSemester,
    tingkat: safeTingkat,
    fase: safeFase,
    baseSubject: safeBaseSubject,
    seniBranch: safeSeniBranch,
    subjectName: safeSubjectName,
    kkm: safeKkm,
    tpItems: safeTpItems,
    createdBy: effectiveUid,
    createdAt: serverTimestamp(),
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };

  const replaceLegacyConfig = async (originalError: unknown): Promise<void> => {
    await safeReplaceLegacyDocInFirestore({
      ref,
      createPayload,
      expectedImmutable: {
        schoolId: SCHOOL_ID,
        academicYear: safeYear,
        semester: safeSemester,
        fase: safeFase,
        subjectName: safeSubjectName,
      },
      originalError,
    });
  };

  try {
    if (params.existingConfig) {
      try {
        await resilientUpdateDoc(ref, updatePayload);
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(ref, createPayload);
        } else if (isPermissionDeniedFirestoreError(updateErr)) {
          await replaceLegacyConfig(updateErr);
        } else {
          throw updateErr;
        }
      }
    } else {
      try {
        await resilientSetDoc(ref, createPayload);
      } catch (createErr) {
        if (isPermissionDeniedFirestoreError(createErr)) {
          try {
            await resilientUpdateDoc(ref, updatePayload);
          } catch (updateErr) {
            if (isNotFoundFirestoreError(updateErr)) {
              throw createErr;
            }
            if (isPermissionDeniedFirestoreError(updateErr)) {
              await replaceLegacyConfig(updateErr);
            } else {
              throw updateErr;
            }
          }
        } else {
          throw createErr;
        }
      }
    }
    return configId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteRaporTpConfigInFirestore(configId: string): Promise<void> {
  const path = `raporku_tp_configs/${configId}`;
  try {
    await resilientDeleteDoc(doc(db, 'raporku_tp_configs', configId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteRaporTpConfigsBatchInFirestore(configIds: string[]): Promise<number> {
  if (configIds.length === 0) return 0;
  const ops: Array<(batch: ResilientWriteBatch) => void> = configIds.map((id) => {
    const ref = doc(db, 'raporku_tp_configs', id);
    return (batch) => batch.delete(ref);
  });
  await commitBatchedOperations(ops, 'raporku_tp_configs', 200);
  return configIds.length;
}

export interface RaporGradeBatchInput {
  student: Student;
  score: number;
  optimalTpIds: string[];
  improvementTpIds: string[];
  description: string;
  existingRecord?: RaporGradeRecord;
}

export async function saveRaporGradeInFirestore(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  fase: RaporFase;
  subjectName: string;
  entry: RaporGradeBatchInput;
  uid: string;
}): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  const safeYear = clampStr(params.academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = params.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeClass = normalizeClassLabel(params.className) || 'Kelas 1 A';
  const safeFase = normalizeRaporFase(params.fase);
  const safeSubject = clampStr(params.subjectName, 100) || 'Mata Pelajaran';
  const { entry } = params;

  const docId =
    entry.existingRecord?.id ||
    buildRaporGradeDocId(safeYear, safeSemester, safeClass, safeSubject, entry.student.id);
  const path = `raporku_grades/${docId}`;
  const ref = doc(db, 'raporku_grades', docId);

  const optIds = entry.optimalTpIds
    .map((id) => clampSafeIdToken(id, ''))
    .filter(Boolean)
    .slice(0, 30);
  const optSet = new Set(optIds);
  const impIds = entry.improvementTpIds
    .map((id) => clampSafeIdToken(id, ''))
    .filter((id) => id && !optSet.has(id))
    .slice(0, 30);

  const commonFields = {
    className: safeClass,
    fase: safeFase,
    studentName: clampStr(entry.student.name, 120) || 'Siswa',
    nis: clampStr(entry.student.nis, 30) || '-',
    nisn: clampStr(entry.student.nisn, 30) || '-',
    score: clampRaporScore(entry.score),
    optimalTpIds: optIds,
    improvementTpIds: impIds,
    description: clampStr(entry.description, 2000),
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };
  const createPayload = {
    schoolId: SCHOOL_ID,
    academicYear: safeYear,
    semester: safeSemester,
    subjectName: safeSubject,
    studentId: entry.student.id,
    ...commonFields,
    createdBy: effectiveUid,
    createdAt: serverTimestamp(),
  };

  const replaceLegacyGrade = async (originalError: unknown): Promise<void> => {
    await safeReplaceLegacyDocInFirestore({
      ref,
      createPayload,
      expectedImmutable: {
        schoolId: SCHOOL_ID,
        academicYear: safeYear,
        semester: safeSemester,
        studentId: entry.student.id,
        subjectName: safeSubject,
      },
      requiredParentRef: doc(db, 'students', entry.student.id),
      originalError,
    });
  };

  try {
    if (entry.existingRecord) {
      try {
        await resilientUpdateDoc(ref, commonFields);
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(ref, createPayload);
        } else if (isPermissionDeniedFirestoreError(updateErr)) {
          await replaceLegacyGrade(updateErr);
        } else {
          throw updateErr;
        }
      }
    } else {
      try {
        await resilientSetDoc(ref, createPayload);
      } catch (createErr) {
        if (isPermissionDeniedFirestoreError(createErr)) {
          try {
            await resilientUpdateDoc(ref, commonFields);
          } catch (updateErr) {
            if (isNotFoundFirestoreError(updateErr)) {
              throw createErr;
            }
            if (isPermissionDeniedFirestoreError(updateErr)) {
              await replaceLegacyGrade(updateErr);
            } else {
              throw updateErr;
            }
          }
        } else {
          throw createErr;
        }
      }
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveRaporGradesBatchInFirestore(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  fase: RaporFase;
  subjectName: string;
  entries: RaporGradeBatchInput[];
  uid: string;
}): Promise<number> {
  const { academicYear, semester, className, fase, subjectName, entries, uid } = params;
  const effectiveUid = auth.currentUser?.uid || uid;
  if (entries.length === 0) return 0;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }

  const safeYear = clampStr(academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeClass = normalizeClassLabel(className) || 'Kelas 1 A';
  const safeFase = normalizeRaporFase(fase);
  const safeSubject = clampStr(subjectName, 100) || 'Mata Pelajaran';

  const existsMap = new Map<string, boolean>();
  await Promise.all(
    entries.map(async (entry) => {
      const docId =
        entry.existingRecord?.id ||
        buildRaporGradeDocId(safeYear, safeSemester, safeClass, safeSubject, entry.student.id);
      if (entry.existingRecord) {
        existsMap.set(docId, true);
        return;
      }
      try {
        const exists = await resilientCheckDocExistsLocalOnly(doc(db, 'raporku_grades', docId));
        existsMap.set(docId, exists);
      } catch {
        existsMap.set(docId, false);
      }
    })
  );

  const ops: Array<(batch: ResilientWriteBatch) => void> = entries.map((entry) => {
    const docId =
      entry.existingRecord?.id ||
      buildRaporGradeDocId(safeYear, safeSemester, safeClass, safeSubject, entry.student.id);
    const ref = doc(db, 'raporku_grades', docId);

    const optIds = entry.optimalTpIds
      .map((id) => clampSafeIdToken(id, ''))
      .filter(Boolean)
      .slice(0, 30);
    const optSet = new Set(optIds);
    const impIds = entry.improvementTpIds
      .map((id) => clampSafeIdToken(id, ''))
      .filter((id) => id && !optSet.has(id))
      .slice(0, 30);

    const commonFields = {
      className: safeClass,
      fase: safeFase,
      studentName: clampStr(entry.student.name, 120) || 'Siswa',
      nis: clampStr(entry.student.nis, 30) || '-',
      nisn: clampStr(entry.student.nisn, 30) || '-',
      score: clampRaporScore(entry.score),
      optimalTpIds: optIds,
      improvementTpIds: impIds,
      description: clampStr(entry.description, 2000),
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    };

    const isUpdate = Boolean(existsMap.get(docId));
    return (batch) => {
      if (isUpdate) {
        batch.update(ref, commonFields);
      } else {
        batch.set(ref, {
          schoolId: SCHOOL_ID,
          academicYear: safeYear,
          semester: safeSemester,
          subjectName: safeSubject,
          studentId: entry.student.id,
          ...commonFields,
          createdBy: effectiveUid,
          createdAt: serverTimestamp(),
        });
      }
    };
  });

  try {
    // Chunk size 5 stays well below Firestore's 20-call batch exists() limit
    await commitBatchedOperations(ops, 'raporku_grades', 5);
    return entries.length;
  } catch (batchErr) {
    let savedIndividually = 0;
    let firstFatalErr: unknown = null;

    for (const entry of entries) {
      try {
        await saveRaporGradeInFirestore({
          academicYear: safeYear,
          semester: safeSemester,
          className: safeClass,
          fase: safeFase,
          subjectName: safeSubject,
          entry,
          uid: effectiveUid,
        });
        savedIndividually += 1;
      } catch (singleErr) {
        if (!firstFatalErr) firstFatalErr = singleErr;
      }
    }

    if (savedIndividually > 0 && !firstFatalErr) {
      return savedIndividually;
    }
    throw firstFatalErr || batchErr;
  }
}

export async function deleteRaporGradeInFirestore(gradeId: string): Promise<void> {
  const path = `raporku_grades/${gradeId}`;
  try {
    await resilientDeleteDoc(doc(db, 'raporku_grades', gradeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteRaporGradesBatchInFirestore(gradeIds: string[]): Promise<number> {
  if (gradeIds.length === 0) return 0;
  const ops: Array<(batch: ResilientWriteBatch) => void> = gradeIds.map((id) => {
    const ref = doc(db, 'raporku_grades', id);
    return (batch) => batch.delete(ref);
  });
  await commitBatchedOperations(ops, 'raporku_grades', 200);
  return gradeIds.length;
}

export interface RaporSupplementBatchInput {
  student: Student;
  sick: number;
  permission: number;
  absent: number;
  extracurriculars: RaporEkskulItem[];
  homeroomNote: string;
  heightCm?: string;
  weightKg?: string;
  healthHearing?: string;
  healthVision?: string;
  healthDental?: string;
  achievementAcademic?: string;
  achievementSports?: string;
  achievementArts?: string;
  promotionDecision?: '' | 'naik' | 'tidak_naik' | 'lulus' | 'tidak_lulus';
  promotionTargetClass?: string;
  existingRecord?: RaporStudentSupplement;
}

function buildRaporSupplementFields(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  entry: RaporSupplementBatchInput;
  uid: string;
}) {
  const safeYear = clampStr(params.academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = params.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeClass = normalizeClassLabel(params.className) || 'Kelas 1 A';
  const { entry, uid } = params;

  const clampDays = (v: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(365, Math.round(n)));
  };

  const safeEkskul = entry.extracurriculars
    .filter((item) => clampStr(item.name, 80).length > 0)
    .slice(0, 5)
    .map((item) => ({
      name: clampStr(item.name, 80),
      grade: clampStr(item.grade, 40) || 'Baik',
      description: clampStr(item.description, 300),
    }));

  const commonFields = {
    className: safeClass,
    studentName: clampStr(entry.student.name, 120) || 'Siswa',
    nis: clampStr(entry.student.nis, 30) || '-',
    nisn: clampStr(entry.student.nisn, 30) || '-',
    sick: clampDays(entry.sick),
    permission: clampDays(entry.permission),
    absent: clampDays(entry.absent),
    extracurriculars: safeEkskul,
    homeroomNote: clampStr(entry.homeroomNote, 1500),
    heightCm: clampStr(entry.heightCm ?? entry.existingRecord?.heightCm ?? '', 20),
    weightKg: clampStr(entry.weightKg ?? entry.existingRecord?.weightKg ?? '', 20),
    healthHearing: clampStr(entry.healthHearing ?? entry.existingRecord?.healthHearing ?? '', 80),
    healthVision: clampStr(entry.healthVision ?? entry.existingRecord?.healthVision ?? '', 80),
    healthDental: clampStr(entry.healthDental ?? entry.existingRecord?.healthDental ?? '', 80),
    achievementAcademic: clampStr(
      entry.achievementAcademic ?? entry.existingRecord?.achievementAcademic ?? '',
      160
    ),
    achievementSports: clampStr(
      entry.achievementSports ?? entry.existingRecord?.achievementSports ?? '',
      160
    ),
    achievementArts: clampStr(
      entry.achievementArts ?? entry.existingRecord?.achievementArts ?? '',
      160
    ),
    promotionDecision: ((): '' | 'naik' | 'tidak_naik' | 'lulus' | 'tidak_lulus' => {
      const raw = entry.promotionDecision ?? entry.existingRecord?.promotionDecision ?? '';
      return raw === 'naik' || raw === 'tidak_naik' || raw === 'lulus' || raw === 'tidak_lulus'
        ? raw
        : '';
    })(),
    promotionTargetClass: clampStr(
      entry.promotionTargetClass ?? entry.existingRecord?.promotionTargetClass ?? '',
      40
    ),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };

  const createPayload = {
    schoolId: SCHOOL_ID,
    academicYear: safeYear,
    semester: safeSemester,
    studentId: entry.student.id,
    ...commonFields,
    createdBy: uid,
    createdAt: serverTimestamp(),
  };

  const docId =
    entry.existingRecord?.id ||
    buildRaporSupplementDocId(safeYear, safeSemester, safeClass, entry.student.id);

  return { docId, commonFields, createPayload };
}

export async function saveRaporSupplementInFirestore(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  entry: RaporSupplementBatchInput;
  uid: string;
}): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  const { docId, commonFields, createPayload } = buildRaporSupplementFields({
    ...params,
    uid: effectiveUid,
  });
  const path = `raporku_kelengkapan/${docId}`;
  const ref = doc(db, 'raporku_kelengkapan', docId);

  const safeYear = clampStr(params.academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = params.semester === 'Genap' ? 'Genap' : 'Ganjil';

  const replaceLegacyRecord = async (originalError: unknown): Promise<void> => {
    await safeReplaceLegacyDocInFirestore({
      ref,
      createPayload,
      expectedImmutable: {
        schoolId: SCHOOL_ID,
        academicYear: safeYear,
        semester: safeSemester,
        studentId: params.entry.student.id,
      },
      requiredParentRef: doc(db, 'students', params.entry.student.id),
      originalError,
    });
  };

  try {
    if (params.entry.existingRecord) {
      try {
        await resilientUpdateDoc(ref, commonFields);
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(ref, createPayload);
        } else if (isPermissionDeniedFirestoreError(updateErr)) {
          await replaceLegacyRecord(updateErr);
        } else {
          throw updateErr;
        }
      }
    } else {
      try {
        await resilientSetDoc(ref, createPayload);
      } catch (createErr) {
        if (isPermissionDeniedFirestoreError(createErr)) {
          try {
            await resilientUpdateDoc(ref, commonFields);
          } catch (updateErr) {
            if (isNotFoundFirestoreError(updateErr)) {
              throw createErr;
            }
            if (isPermissionDeniedFirestoreError(updateErr)) {
              await replaceLegacyRecord(updateErr);
            } else {
              throw updateErr;
            }
          }
        } else {
          throw createErr;
        }
      }
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveRaporSupplementsBatchInFirestore(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  entries: RaporSupplementBatchInput[];
  uid: string;
}): Promise<number> {
  const { academicYear, semester, className, entries, uid } = params;
  const effectiveUid = auth.currentUser?.uid || uid;
  if (entries.length === 0) return 0;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }

  const safeYear = clampStr(academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeClass = normalizeClassLabel(className) || 'Kelas 1 A';

  const existsMap = new Map<string, boolean>();
  await Promise.all(
    entries.map(async (entry) => {
      const docId =
        entry.existingRecord?.id ||
        buildRaporSupplementDocId(safeYear, safeSemester, safeClass, entry.student.id);
      if (entry.existingRecord) {
        existsMap.set(docId, true);
        return;
      }
      try {
        const exists = await resilientCheckDocExistsLocalOnly(doc(db, 'raporku_kelengkapan', docId));
        existsMap.set(docId, exists);
      } catch {
        existsMap.set(docId, false);
      }
    })
  );

  const ops: Array<(batch: ResilientWriteBatch) => void> = entries.map((entry) => {
    const { docId, commonFields, createPayload } = buildRaporSupplementFields({
      academicYear: safeYear,
      semester: safeSemester,
      className: safeClass,
      entry,
      uid: effectiveUid,
    });
    const ref = doc(db, 'raporku_kelengkapan', docId);
    const isUpdate = Boolean(existsMap.get(docId));
    return (batch) => {
      if (isUpdate) {
        batch.update(ref, commonFields);
      } else {
        batch.set(ref, createPayload);
      }
    };
  });

  try {
    await commitBatchedOperations(ops, 'raporku_kelengkapan', 5);
    return entries.length;
  } catch (batchErr) {
    let savedIndividually = 0;
    let firstFatalErr: unknown = null;

    for (const entry of entries) {
      try {
        await saveRaporSupplementInFirestore({
          academicYear: safeYear,
          semester: safeSemester,
          className: safeClass,
          entry,
          uid: effectiveUid,
        });
        savedIndividually += 1;
      } catch (singleErr) {
        if (!firstFatalErr) firstFatalErr = singleErr;
      }
    }

    if (savedIndividually > 0 && !firstFatalErr) {
      return savedIndividually;
    }
    throw firstFatalErr || batchErr;
  }
}

function normalizeStaffSpecialRole(raw: string | undefined | null): StaffSpecialRole {
  if (
    raw === 'kepala_sekolah' ||
    raw === 'operator_sekolah' ||
    raw === 'admin_utama' ||
    raw === 'pustakawan'
  ) {
    return raw;
  }
  return 'none';
}

function normalizeStaffEmail(email: string): string {
  const clean = clampStr(email, 200).toLowerCase();
  if (clean.length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return '';
  }
  return clean;
}

export async function syncStaffRoleInFirestore(params: {
  email: string;
  roleType: StaffSpecialRole;
  teacherName?: string;
  isActive: boolean;
  uid: string;
}): Promise<void> {
  const emailLower = normalizeStaffEmail(params.email);
  if (!emailLower) return;

  const roleRef = doc(db, 'staff_roles', emailLower);
  const path = `staff_roles/${emailLower}`;
  try {
    await resilientSetDoc(roleRef, {
      schoolId: SCHOOL_ID,
      email: emailLower,
      roleType: normalizeStaffSpecialRole(params.roleType),
      teacherName: clampStr(params.teacherName, 120),
      isActive: Boolean(params.isActive),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncStaffRolesBatchInFirestore(params: {
  entries: Array<{ email: string; roleType: StaffSpecialRole; teacherName?: string; isActive: boolean }>;
  uid: string;
}): Promise<void> {
  const validEntries = params.entries
    .map((entry) => ({
      email: normalizeStaffEmail(entry.email),
      roleType: normalizeStaffSpecialRole(entry.roleType),
      teacherName: clampStr(entry.teacherName, 120),
      isActive: Boolean(entry.isActive),
    }))
    .filter((entry) => Boolean(entry.email));

  if (validEntries.length === 0) return;

  const ops: Array<(batch: ResilientWriteBatch) => void> = validEntries.map((entry) => {
    const ref = doc(db, 'staff_roles', entry.email);
    return (batch) => {
      batch.set(ref, {
        schoolId: SCHOOL_ID,
        email: entry.email,
        roleType: entry.roleType,
        teacherName: entry.teacherName,
        isActive: entry.isActive,
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      });
    };
  });

  await commitBatchedOperations(ops, 'staff_roles', 25);
}

export async function deleteStaffRoleInFirestore(email: string): Promise<void> {
  const emailLower = normalizeStaffEmail(email);
  if (!emailLower) return;
  const path = `staff_roles/${emailLower}`;
  try {
    await resilientDeleteDoc(doc(db, 'staff_roles', emailLower));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==================== KOKURIKULER (8 DIMENSI PROFIL LULUSAN) FIRESTORE SERVICES ====================

const VALID_DIMENSI_SET = new Set<string>(PROFIL_LULUSAN_DIMENSI);

function sanitizeDimensionsList(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  raw.forEach((item) => {
    const clean = clampStr(item, 80);
    if (!clean || !VALID_DIMENSI_SET.has(clean) || seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  });
  return out.slice(0, 8);
}

export async function saveKokurikulerActivityInFirestore(params: {
  name: string;
  isActive: boolean;
  orderIndex?: number;
  existingActivity?: KokurikulerActivity;
  uid: string;
}): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  const safeName = clampStr(params.name, 160);
  if (!safeName) {
    throw new Error('Nama kegiatan kokurikuler wajib diisi.');
  }

  const activityId = params.existingActivity?.id || generateSafeId('kokact');
  const path = `kokurikuler_activities/${activityId}`;
  const ref = doc(db, 'kokurikuler_activities', activityId);
  const safeOrderIndex =
    typeof params.orderIndex === 'number' && Number.isFinite(params.orderIndex)
      ? Math.max(0, Math.min(10000, Math.round(params.orderIndex)))
      : params.existingActivity?.orderIndex ?? 0;

  const updatePayload = {
    name: safeName,
    isActive: Boolean(params.isActive),
    orderIndex: safeOrderIndex,
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };
  const createPayload = {
    schoolId: SCHOOL_ID,
    name: safeName,
    isActive: Boolean(params.isActive),
    orderIndex: safeOrderIndex,
    createdBy: effectiveUid,
    createdAt: serverTimestamp(),
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (params.existingActivity) {
      try {
        await resilientUpdateDoc(ref, updatePayload);
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(ref, createPayload);
        } else if (isPermissionDeniedFirestoreError(updateErr)) {
          await safeReplaceLegacyDocInFirestore({
            ref,
            createPayload,
            expectedImmutable: { schoolId: SCHOOL_ID },
            originalError: updateErr,
          });
        } else {
          throw updateErr;
        }
      }
    } else {
      await resilientSetDoc(ref, createPayload);
    }
    return activityId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleKokurikulerActivityStatusInFirestore(params: {
  activity: KokurikulerActivity;
  isActive: boolean;
  uid: string;
}): Promise<void> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  const path = `kokurikuler_activities/${params.activity.id}`;
  const ref = doc(db, 'kokurikuler_activities', params.activity.id);
  const createPayload = {
    schoolId: SCHOOL_ID,
    name: clampStr(params.activity.name, 160) || 'Kegiatan Kokurikuler',
    isActive: Boolean(params.isActive),
    orderIndex:
      typeof params.activity.orderIndex === 'number' &&
      Number.isFinite(params.activity.orderIndex)
        ? Math.max(0, Math.min(10000, Math.round(params.activity.orderIndex)))
        : 0,
    createdBy: effectiveUid,
    createdAt: serverTimestamp(),
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };

  try {
    try {
      await resilientUpdateDoc(ref, {
        isActive: Boolean(params.isActive),
        updatedBy: effectiveUid,
        updatedAt: serverTimestamp(),
      });
    } catch (updateErr) {
      if (isNotFoundFirestoreError(updateErr)) {
        await resilientSetDoc(ref, createPayload);
      } else if (isPermissionDeniedFirestoreError(updateErr)) {
        await safeReplaceLegacyDocInFirestore({
          ref,
          createPayload,
          expectedImmutable: { schoolId: SCHOOL_ID },
          originalError: updateErr,
        });
      } else {
        throw updateErr;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteKokurikulerActivityInFirestore(activityId: string): Promise<void> {
  const path = `kokurikuler_activities/${activityId}`;
  try {
    await resilientDeleteDoc(doc(db, 'kokurikuler_activities', activityId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function sanitizeClassActivitiesList(
  raw: KokurikulerClassActivityRef[] | undefined
): KokurikulerClassActivityRef[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: KokurikulerClassActivityRef[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const activityId = clampSafeIdToken(item.activityId, 'kegiatan');
    const activityName = clampStr(item.activityName, 160);
    if (!activityName || seen.has(activityId)) continue;
    seen.add(activityId);
    result.push({ activityId, activityName });
    if (result.length >= 30) break;
  }
  return result;
}

function sanitizeActivityAssessmentsList(
  raw: KokurikulerActivityAssessment[] | undefined
): KokurikulerActivityAssessment[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: KokurikulerActivityAssessment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const activityId = clampSafeIdToken(item.activityId, 'kegiatan');
    const activityName = clampStr(item.activityName, 160);
    if (!activityName || seen.has(activityId)) continue;
    seen.add(activityId);
    const strengthenedDimensions = sanitizeDimensionsList(item.strengthenedDimensions);
    const strongSet = new Set(strengthenedDimensions);
    const needsStrengtheningDimensions = sanitizeDimensionsList(
      item.needsStrengtheningDimensions
    ).filter((d) => !strongSet.has(d));
    result.push({
      activityId,
      activityName,
      strengthenedDimensions,
      needsStrengtheningDimensions,
    });
    if (result.length >= 30) break;
  }
  return result;
}

export async function saveKokurikulerClassConfigInFirestore(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  kegiatanAktifKelas: KokurikulerClassActivityRef[];
  existingConfig?: KokurikulerClassConfig;
  uid: string;
}): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  const safeYear = clampStr(params.academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = params.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeClass = normalizeClassLabel(params.className) || 'Kelas 1 A';
  const safeActivities = sanitizeClassActivitiesList(params.kegiatanAktifKelas);

  const docId =
    params.existingConfig?.id ||
    buildKokurikulerClassConfigDocId(safeYear, safeSemester, safeClass);
  const path = `kokurikuler_class_configs/${docId}`;
  const ref = doc(db, 'kokurikuler_class_configs', docId);

  const updatePayload = {
    kegiatanAktifKelas: safeActivities,
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };
  const createPayload = {
    schoolId: SCHOOL_ID,
    academicYear: safeYear,
    semester: safeSemester,
    className: safeClass,
    kegiatanAktifKelas: safeActivities,
    createdBy: effectiveUid,
    createdAt: serverTimestamp(),
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };

  const replaceLegacyConfig = async (originalError: unknown): Promise<void> => {
    await safeReplaceLegacyDocInFirestore({
      ref,
      createPayload,
      expectedImmutable: {
        schoolId: SCHOOL_ID,
        academicYear: safeYear,
        semester: safeSemester,
        className: safeClass,
      },
      originalError,
    });
  };

  try {
    if (params.existingConfig) {
      try {
        await resilientUpdateDoc(ref, updatePayload);
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(ref, createPayload);
        } else if (isPermissionDeniedFirestoreError(updateErr)) {
          await replaceLegacyConfig(updateErr);
        } else {
          throw updateErr;
        }
      }
    } else {
      try {
        await resilientSetDoc(ref, createPayload);
      } catch (createErr) {
        if (isPermissionDeniedFirestoreError(createErr)) {
          try {
            await resilientUpdateDoc(ref, updatePayload);
          } catch (updateErr) {
            if (isNotFoundFirestoreError(updateErr)) {
              throw createErr;
            }
            if (isPermissionDeniedFirestoreError(updateErr)) {
              await replaceLegacyConfig(updateErr);
            } else {
              throw updateErr;
            }
          }
        } else {
          throw createErr;
        }
      }
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveKokurikulerRecordInFirestore(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  student: Student;
  activityId: string;
  activityName: string;
  strengthenedDimensions: string[];
  needsStrengtheningDimensions: string[];
  selectedActivities?: KokurikulerClassActivityRef[];
  activityAssessments?: KokurikulerActivityAssessment[];
  deskripsiRaporKokurikuler?: string;
  narrative: string;
  existingRecord?: KokurikulerStudentRecord;
  uid: string;
}): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  const safeYear = clampStr(params.academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = params.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeClass = normalizeClassLabel(params.className) || 'Kelas 1 A';
  const safeActivityName = clampStr(params.activityName, 160) || 'Kegiatan Kokurikuler';
  const safeActivityId = clampSafeIdToken(params.activityId, 'kegiatan');
  const safeStrengthened = sanitizeDimensionsList(params.strengthenedDimensions);
  const strongSet = new Set(safeStrengthened);
  const safeNeedsStrengthening = sanitizeDimensionsList(params.needsStrengtheningDimensions).filter(
    (d) => !strongSet.has(d)
  );
  const safeSelectedActivities = sanitizeClassActivitiesList(params.selectedActivities);
  const safeAssessments = sanitizeActivityAssessmentsList(params.activityAssessments);
  const safeNarrative = clampStr(params.narrative || params.deskripsiRaporKokurikuler, 2500);
  const safeUnifiedDesc = clampStr(params.deskripsiRaporKokurikuler || params.narrative, 2500);

  const docId =
    params.existingRecord?.id ||
    buildKokurikulerRecordDocId(safeYear, safeSemester, safeClass, params.student.id);
  const path = `kokurikuler_records/${docId}`;
  const ref = doc(db, 'kokurikuler_records', docId);

  const commonFields = {
    className: safeClass,
    studentName: clampStr(params.student.name, 120) || 'Siswa',
    nis: clampStr(params.student.nis, 30) || '-',
    nisn: clampStr(params.student.nisn, 30) || '-',
    activityId: safeActivityId,
    activityName: safeActivityName,
    strengthenedDimensions: safeStrengthened,
    needsStrengtheningDimensions: safeNeedsStrengthening,
    selectedActivities: safeSelectedActivities,
    activityAssessments: safeAssessments,
    deskripsiRaporKokurikuler: safeUnifiedDesc,
    narrative: safeNarrative,
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };
  const createPayload = {
    schoolId: SCHOOL_ID,
    academicYear: safeYear,
    semester: safeSemester,
    studentId: params.student.id,
    ...commonFields,
    createdBy: effectiveUid,
    createdAt: serverTimestamp(),
  };

  const replaceLegacyRecord = async (originalError: unknown): Promise<void> => {
    await safeReplaceLegacyDocInFirestore({
      ref,
      createPayload,
      expectedImmutable: {
        schoolId: SCHOOL_ID,
        academicYear: safeYear,
        semester: safeSemester,
        studentId: params.student.id,
      },
      requiredParentRef: doc(db, 'students', params.student.id),
      originalError,
    });
  };

  try {
    if (params.existingRecord) {
      try {
        await resilientUpdateDoc(ref, commonFields);
      } catch (updateErr) {
        if (isNotFoundFirestoreError(updateErr)) {
          await resilientSetDoc(ref, createPayload);
        } else if (isPermissionDeniedFirestoreError(updateErr)) {
          await replaceLegacyRecord(updateErr);
        } else {
          throw updateErr;
        }
      }
    } else {
      try {
        await resilientSetDoc(ref, createPayload);
      } catch (createErr) {
        if (isPermissionDeniedFirestoreError(createErr)) {
          try {
            await resilientUpdateDoc(ref, commonFields);
          } catch (updateErr) {
            if (isNotFoundFirestoreError(updateErr)) {
              throw createErr;
            }
            if (isPermissionDeniedFirestoreError(updateErr)) {
              await replaceLegacyRecord(updateErr);
            } else {
              throw updateErr;
            }
          }
        } else {
          throw createErr;
        }
      }
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteKokurikulerRecordInFirestore(recordId: string): Promise<void> {
  const path = `kokurikuler_records/${recordId}`;
  try {
    await resilientDeleteDoc(doc(db, 'kokurikuler_records', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface KokurikulerRecordBatchInput {
  student: Student;
  activityId: string;
  activityName: string;
  strengthenedDimensions: string[];
  needsStrengtheningDimensions: string[];
  selectedActivities?: KokurikulerClassActivityRef[];
  activityAssessments?: KokurikulerActivityAssessment[];
  deskripsiRaporKokurikuler?: string;
  narrative: string;
  existingRecord?: KokurikulerStudentRecord;
}

export async function saveKokurikulerRecordsBatchInFirestore(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  entries: KokurikulerRecordBatchInput[];
  uid: string;
}): Promise<number> {
  const { academicYear, semester, className, entries, uid } = params;
  const effectiveUid = auth.currentUser?.uid || uid;
  if (entries.length === 0) return 0;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }

  const safeYear = clampStr(academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeClass = normalizeClassLabel(className) || 'Kelas 1 A';

  const existsMap = new Map<string, boolean>();
  await Promise.all(
    entries.map(async (entry) => {
      const docId =
        entry.existingRecord?.id ||
        buildKokurikulerRecordDocId(safeYear, safeSemester, safeClass, entry.student.id);
      if (entry.existingRecord) {
        existsMap.set(docId, true);
        return;
      }
      try {
        const exists = await resilientCheckDocExistsLocalOnly(doc(db, 'kokurikuler_records', docId));
        existsMap.set(docId, exists);
      } catch {
        existsMap.set(docId, false);
      }
    })
  );

  const ops: Array<(batch: ResilientWriteBatch) => void> = entries.map((entry) => {
    const docId =
      entry.existingRecord?.id ||
      buildKokurikulerRecordDocId(safeYear, safeSemester, safeClass, entry.student.id);
    const ref = doc(db, 'kokurikuler_records', docId);

    const safeActivityName = clampStr(entry.activityName, 160) || 'Kegiatan Kokurikuler';
    const safeActivityId = clampSafeIdToken(entry.activityId, 'kegiatan');
    const safeStrengthened = sanitizeDimensionsList(entry.strengthenedDimensions);
    const strongSet = new Set(safeStrengthened);
    const safeNeedsStrengthening = sanitizeDimensionsList(
      entry.needsStrengtheningDimensions
    ).filter((d) => !strongSet.has(d));
    const safeSelectedActivities = sanitizeClassActivitiesList(entry.selectedActivities);
    const safeAssessments = sanitizeActivityAssessmentsList(entry.activityAssessments);
    const safeNarrative = clampStr(entry.narrative || entry.deskripsiRaporKokurikuler, 2500);
    const safeUnifiedDesc = clampStr(entry.deskripsiRaporKokurikuler || entry.narrative, 2500);

    const commonFields = {
      className: safeClass,
      studentName: clampStr(entry.student.name, 120) || 'Siswa',
      nis: clampStr(entry.student.nis, 30) || '-',
      nisn: clampStr(entry.student.nisn, 30) || '-',
      activityId: safeActivityId,
      activityName: safeActivityName,
      strengthenedDimensions: safeStrengthened,
      needsStrengtheningDimensions: safeNeedsStrengthening,
      selectedActivities: safeSelectedActivities,
      activityAssessments: safeAssessments,
      deskripsiRaporKokurikuler: safeUnifiedDesc,
      narrative: safeNarrative,
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    };

    const isUpdate = Boolean(existsMap.get(docId));
    return (batch) => {
      if (isUpdate) {
        batch.update(ref, commonFields);
      } else {
        batch.set(ref, {
          schoolId: SCHOOL_ID,
          academicYear: safeYear,
          semester: safeSemester,
          studentId: entry.student.id,
          ...commonFields,
          createdBy: effectiveUid,
          createdAt: serverTimestamp(),
        });
      }
    };
  });

  try {
    await commitBatchedOperations(ops, 'kokurikuler_records', 5);
    return entries.length;
  } catch (batchErr) {
    // Recover gracefully if one student raced or had legacy schema
    let savedIndividually = 0;
    let firstFatalErr: unknown = null;

    for (const entry of entries) {
      try {
        await saveKokurikulerRecordInFirestore({
          academicYear: safeYear,
          semester: safeSemester,
          className: safeClass,
          student: entry.student,
          activityId: entry.activityId,
          activityName: entry.activityName,
          strengthenedDimensions: entry.strengthenedDimensions,
          needsStrengtheningDimensions: entry.needsStrengtheningDimensions,
          selectedActivities: entry.selectedActivities,
          activityAssessments: entry.activityAssessments,
          deskripsiRaporKokurikuler: entry.deskripsiRaporKokurikuler,
          narrative: entry.narrative,
          existingRecord: entry.existingRecord,
          uid: effectiveUid,
        });
        savedIndividually += 1;
      } catch (singleErr) {
        if (!firstFatalErr) firstFatalErr = singleErr;
      }
    }

    if (savedIndividually > 0 && !firstFatalErr) {
      return savedIndividually;
    }
    throw firstFatalErr || batchErr;
  }
}

export interface TeachingJournalInput {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  subjectName: string;
  journalDate: string;
  jamKe: string;
  tpNumber?: string;
  learningObjective: string;
  activitySummary: string;
  reflectionFollowUp: string;
  teacherName: string;
  uid: string;
}

function buildNormalizedTeachingJournalPayload(params: TeachingJournalInput) {
  const safeAcademicYear = clampStr(params.academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = params.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeClassName = normalizeClassLabel(params.className) || 'Kelas 1 A';
  const safeSubjectName = clampStr(params.subjectName, 120) || 'Bahasa Indonesia';
  const safeJournalDate = clampStr(params.journalDate, 120) || getLocalDateISO();
  const safeJamKe = clampStr(params.jamKe, 40) || '2 JP';
  const safeTpNumber = clampStr(params.tpNumber || '', 40);
  const safeObjective = clampStr(params.learningObjective, 600) || '-';
  const safeSummary = clampStr(params.activitySummary, 1200) || '-';
  const safeReflection = clampStr(params.reflectionFollowUp, 800);
  const safeTeacherName = clampStr(params.teacherName, 120);

  return {
    academicYear: safeAcademicYear,
    semester: safeSemester,
    className: safeClassName,
    subjectName: safeSubjectName,
    journalDate: safeJournalDate,
    jamKe: safeJamKe,
    tpNumber: safeTpNumber,
    learningObjective: safeObjective,
    activitySummary: safeSummary,
    reflectionFollowUp: safeReflection,
    teacherName: safeTeacherName,
  };
}

export async function createTeachingJournalInFirestore(
  params: TeachingJournalInput
): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  const stamp = Date.now().toString(36).padStart(9, '0');
  const nonce =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
      : Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  const id = `jrn_${stamp}_${nonce}`;
  const path = `teaching_journals/${id}`;
  const normalized = buildNormalizedTeachingJournalPayload(params);

  try {
    await resilientSetDoc(doc(db, 'teaching_journals', id), {
      schoolId: SCHOOL_ID,
      ...normalized,
      createdBy: effectiveUid,
      createdAt: serverTimestamp(),
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTeachingJournalInFirestore(
  params: TeachingJournalInput & { journalId: string }
): Promise<void> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  const path = `teaching_journals/${params.journalId}`;
  const ref = doc(db, 'teaching_journals', params.journalId);
  const normalized = buildNormalizedTeachingJournalPayload(params);

  try {
    await resilientUpdateDoc(ref, {
      ...normalized,
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isNotFoundFirestoreError(error)) {
      await resilientSetDoc(ref, {
        schoolId: SCHOOL_ID,
        ...normalized,
        createdBy: effectiveUid,
        createdAt: serverTimestamp(),
        updatedBy: effectiveUid,
        updatedAt: serverTimestamp(),
      });
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveTeachingJournalsBatchInFirestore(params: {
  entries: Array<Omit<TeachingJournalInput, 'uid'>>;
  uid: string;
}): Promise<string[]> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  if (params.entries.length === 0) return [];

  const batchStamp = Date.now().toString(36).padStart(9, '0');
  const batchNonce =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
      : Math.random().toString(36).slice(2, 10).padEnd(8, '0');

  const createdIds: string[] = [];
  const ops: Array<(batch: ResilientWriteBatch) => void> = params.entries.map(
    (entry, index) => {
      const id = `jrn_${batchStamp}_${batchNonce}_${String(index).padStart(5, '0')}`;
      createdIds.push(id);
      const normalized = buildNormalizedTeachingJournalPayload({
        ...entry,
        uid: effectiveUid,
      });
      return (batch) => {
        batch.set(doc(db, 'teaching_journals', id), {
          schoolId: SCHOOL_ID,
          ...normalized,
          createdBy: effectiveUid,
          createdAt: serverTimestamp(),
          updatedBy: effectiveUid,
          updatedAt: serverTimestamp(),
        });
      };
    }
  );

  await commitBatchedOperations(ops, 'teaching_journals', 50);
  return createdIds;
}

export async function deleteTeachingJournalInFirestore(journalId: string): Promise<void> {
  const path = `teaching_journals/${journalId}`;
  try {
    await resilientDeleteDoc(doc(db, 'teaching_journals', journalId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteTeachingJournalsBatchInFirestore(
  journalIds: string[]
): Promise<number> {
  const uniqueIds = Array.from(
    new Set(journalIds.map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return 0;

  const ops: Array<(batch: ResilientWriteBatch) => void> = uniqueIds.map((id) => (batch) => {
    batch.delete(doc(db, 'teaching_journals', id));
  });

  await commitBatchedOperations(ops, 'teaching_journals', 50);
  return uniqueIds.length;
}

export async function saveDeveloperProfileInFirestore(params: {
  profile: Omit<DeveloperProfile, 'schoolId' | 'updatedAtMs'>;
  uid: string;
}): Promise<void> {
  const currentUser = auth.currentUser;
  const callerEmail = (currentUser?.email || '').trim().toLowerCase();
  if (!currentUser?.emailVerified || !isBootstrappedAdminEmail(callerEmail)) {
    throw new Error('Hanya akun inisiator atau akun resmi sekolah yang diizinkan mengubah profil inisiator.');
  }
  const effectiveUid = currentUser.uid || params.uid;
  const ref = doc(db, 'developer_profile', 'main');
  const cleanEducations = Array.isArray(params.profile.educations)
    ? params.profile.educations
        .map((item) => clampStr(item, 160))
        .filter(Boolean)
        .slice(0, 10)
    : [];

  const payload = {
    schoolId: SCHOOL_ID,
    greeting: clampStr(params.profile.greeting, 2500),
    fullName: clampStr(params.profile.fullName, 120) || 'TRISWANTO, S.I.P.',
    educations: cleanEducations,
    roleTitle: clampStr(params.profile.roleTitle, 120),
    institution: clampStr(params.profile.institution, 160),
    domicile: clampStr(params.profile.domicile, 160),
    visionNote: clampStr(params.profile.visionNote, 1000),
    phone: clampStr(params.profile.phone, 40),
    email: clampStr(params.profile.email, 160),
    appCreatedDate: clampStr(params.profile.appCreatedDate, 60),
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };

  try {
    await resilientSetDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'developer_profile/main');
  }
}

// ==================== KISISOAL FIRESTORE SERVICES ====================

export interface KisiSoalPacketInput {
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
  uid: string;
}

function normalizeKisiSoalAssessmentType(raw: string): KisiSoalAssessmentType {
  return (KISI_SOAL_ASSESSMENT_TYPES as readonly string[]).includes(raw)
    ? (raw as KisiSoalAssessmentType)
    : 'Ulangan Harian';
}

function normalizeKisiSoalFormatMode(raw: string): KisiSoalFormatMode {
  return (KISI_SOAL_FORMAT_MODES as readonly string[]).includes(raw)
    ? (raw as KisiSoalFormatMode)
    : 'Campuran';
}

function normalizeKisiSoalDifficultyMode(raw: string): KisiSoalDifficultyMode {
  return (KISI_SOAL_DIFFICULTY_MODES as readonly string[]).includes(raw)
    ? (raw as KisiSoalDifficultyMode)
    : 'Campuran';
}

function normalizeKisiSoalItemFormat(raw: string): KisiSoalQuestionFormat {
  return (KISI_SOAL_QUESTION_FORMATS as readonly string[]).includes(raw)
    ? (raw as KisiSoalQuestionFormat)
    : 'Pilihan Ganda';
}

function normalizeKisiSoalItemDifficulty(raw: string): KisiSoalDifficulty {
  return (KISI_SOAL_DIFFICULTIES as readonly string[]).includes(raw)
    ? (raw as KisiSoalDifficulty)
    : 'Sedang';
}

function buildNormalizedKisiSoalPayload(params: KisiSoalPacketInput) {
  const safeTitle = clampStr(params.title, 160);
  if (!safeTitle) {
    throw new Error('Judul paket kisi-kisi & soal wajib diisi.');
  }
  const safeSubject = clampStr(params.subjectName, 120);
  if (!safeSubject) {
    throw new Error('Mata pelajaran wajib diisi.');
  }
  const rawTopics = Array.isArray(params.learningTopics) ? params.learningTopics : [];
  const cleanTopics = rawTopics
    .map((topic) => clampStr(topic, 200))
    .filter(Boolean)
    .slice(0, 20);
  const safeMaterial =
    clampStr(params.learningMaterial, 1200) ||
    clampStr(cleanTopics.join(' • '), 1200);
  if (!safeMaterial) {
    throw new Error('Topik / materi pembelajaran wajib diisi.');
  }
  const finalTopics = cleanTopics.length > 0 ? cleanTopics : [clampStr(safeMaterial, 200)];
  const safeTeacherName = clampStr(params.teacherName, 120) || 'Guru Kelas / Mapel';

  const rawItems = Array.isArray(params.items) ? params.items : [];
  const validItems = rawItems
    .map((item, idx) => {
      const qText = clampStr(item.questionText, 1500);
      if (!qText) return null;
      const format = normalizeKisiSoalItemFormat(item.format);
      const difficulty = normalizeKisiSoalItemDifficulty(item.difficulty);
      const rawWeight = Number(item.scoreWeight);
      const scoreWeight = Number.isFinite(rawWeight)
        ? Math.max(1, Math.min(100, Math.round(rawWeight)))
        : 1;
      const cleanId = clampSafeIdToken(item.id, `item_${idx + 1}`);
      return {
        id: cleanId,
        orderNumber: idx + 1,
        learningObjective: clampStr(item.learningObjective, 400),
        materialTopic: clampStr(item.materialTopic, 200),
        indicator: clampStr(item.indicator, 500),
        format,
        difficulty,
        cognitiveLevel:
          clampStr(item.cognitiveLevel, 30) || getSuggestedCognitiveLevel(difficulty),
        questionText: qText,
        optionA: format === 'Pilihan Ganda' ? clampStr(item.optionA, 400) : '',
        optionB: format === 'Pilihan Ganda' ? clampStr(item.optionB, 400) : '',
        optionC: format === 'Pilihan Ganda' ? clampStr(item.optionC, 400) : '',
        optionD: format === 'Pilihan Ganda' ? clampStr(item.optionD, 400) : '',
        answerKey: clampStr(item.answerKey, 1000),
        scoringRubric: clampStr(item.scoringRubric, 600),
        scoreWeight,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .slice(0, 50)
    .map((item, idx) => ({ ...item, orderNumber: idx + 1 }));

  if (validItems.length === 0) {
    throw new Error('Tambahkan minimal 1 butir soal dengan teks pertanyaan yang terisi.');
  }

  const rawDuration = Number(params.durationMinutes);
  const safeDuration = Number.isFinite(rawDuration)
    ? Math.max(5, Math.min(300, Math.round(rawDuration)))
    : 60;

  return {
    title: safeTitle,
    assessmentType: normalizeKisiSoalAssessmentType(params.assessmentType),
    formatMode: normalizeKisiSoalFormatMode(params.formatMode),
    difficultyMode: normalizeKisiSoalDifficultyMode(params.difficultyMode),
    academicYear: clampStr(params.academicYear, 30) || '2026/2027',
    semester: params.semester === 'Genap' ? ('Genap' as const) : ('Ganjil' as const),
    className: normalizeClassLabel(params.className) || 'Kelas 1 A',
    subjectName: safeSubject,
    learningMaterial: safeMaterial,
    learningTopics: finalTopics,
    learningObjective: clampStr(params.learningObjective, 800),
    durationMinutes: safeDuration,
    teacherName: safeTeacherName,
    teacherNip: clampStr(params.teacherNip, 40),
    items: validItems,
  };
}

export async function createKisiSoalPacketInFirestore(
  params: KisiSoalPacketInput
): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  const id = generateSafeId('ks');
  const path = `kisi_soal/${id}`;
  const normalized = buildNormalizedKisiSoalPayload(params);

  try {
    await resilientSetDoc(doc(db, 'kisi_soal', id), {
      schoolId: SCHOOL_ID,
      ...normalized,
      createdBy: effectiveUid,
      createdAt: serverTimestamp(),
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateKisiSoalPacketInFirestore(
  params: KisiSoalPacketInput & { packetId: string }
): Promise<void> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }
  const path = `kisi_soal/${params.packetId}`;
  const ref = doc(db, 'kisi_soal', params.packetId);
  const normalized = buildNormalizedKisiSoalPayload(params);

  try {
    await resilientUpdateDoc(ref, {
      ...normalized,
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isNotFoundFirestoreError(error)) {
      await resilientSetDoc(ref, {
        schoolId: SCHOOL_ID,
        ...normalized,
        createdBy: effectiveUid,
        createdAt: serverTimestamp(),
        updatedBy: effectiveUid,
        updatedAt: serverTimestamp(),
      });
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteKisiSoalPacketInFirestore(packetId: string): Promise<void> {
  const path = `kisi_soal/${packetId}`;
  try {
    await resilientDeleteDoc(doc(db, 'kisi_soal', packetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function clampNullableNilaiKuScore(val: number | null | undefined): number | null {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  const clamped = Math.max(0, Math.min(100, val));
  return Math.round(clamped * 100) / 100;
}

export async function saveNilaiKuConfigInFirestore(params: {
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
  existingConfig?: NilaiKuConfig;
  uid: string;
}): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }

  const safeYear = clampStr(params.academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = params.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeClass = normalizeClassLabel(params.className) || 'Kelas 1 A';
  const safeSubject = clampStr(params.subjectName, 120) || 'Mata Pelajaran';
  const docId =
    params.existingConfig?.id ||
    buildNilaiKuConfigId(safeYear, safeSemester, safeClass, safeSubject);
  const path = `nilaiku_configs/${docId}`;
  const ref = doc(db, 'nilaiku_configs', docId);

  const safeFormativeUnits = (params.formativeUnits || [])
    .slice(0, 12)
    .map((u, uIdx) => ({
      id: clampSafeIdToken(u.id, `lm_f_${uIdx + 1}`),
      title: clampStr(u.title, 160) || `Lingkup Materi ${uIdx + 1}`,
      tps: (u.tps && u.tps.length > 0
        ? u.tps
        : [{ id: `tp_f_${uIdx + 1}_1`, code: 'TP 1', label: 'Tujuan Pembelajaran 1' }]
      )
        .slice(0, 15)
        .map((tp, tIdx) => ({
          id: clampSafeIdToken(tp.id, `tp_${uIdx + 1}_${tIdx + 1}`),
          code: clampStr(tp.code, 30) || `TP ${tIdx + 1}`,
          label: clampStr(tp.label, 200) || `Tujuan Pembelajaran ${tIdx + 1}`,
        })),
    }));

  if (safeFormativeUnits.length === 0) {
    safeFormativeUnits.push({
      id: 'lm_f_1',
      title: 'Lingkup Materi 1',
      tps: [{ id: 'tp_f_1_1', code: 'TP 1', label: 'Tujuan Pembelajaran 1' }],
    });
  }

  const safeSummativeUnits = (params.summativeUnits || [])
    .slice(0, 12)
    .map((u, uIdx) => ({
      id: clampSafeIdToken(u.id, `lm_s_${uIdx + 1}`),
      title: clampStr(u.title, 160) || `LM ${uIdx + 1}`,
    }));

  if (safeSummativeUnits.length === 0) {
    safeSummativeUnits.push({ id: 'lm_s_1', title: 'LM 1' });
  }

  const safeMode: NilaiKuCalculationMode =
    params.calculationMode === 'bobot_komponen' ? 'bobot_komponen' : 'rata_terisi';
  const safeFw = Math.max(
    0,
    Math.min(100, Math.round((Number.isFinite(params.formativeWeight) ? params.formativeWeight : 40) * 100) / 100)
  );
  const safeSw = Math.max(
    0,
    Math.min(100, Math.round((Number.isFinite(params.summativeWeight) ? params.summativeWeight : 60) * 100) / 100)
  );
  const safeKkm = Math.max(
    0,
    Math.min(
      100,
      Math.round((typeof params.kkm === 'number' && Number.isFinite(params.kkm) ? params.kkm : 75) * 100) /
        100
    )
  );

  const updateFields = {
    formativeUnits: safeFormativeUnits,
    summativeUnits: safeSummativeUnits,
    calculationMode: safeMode,
    formativeWeight: safeFw,
    summativeWeight: safeSw,
    kkm: safeKkm,
    updatedBy: effectiveUid,
    updatedAt: serverTimestamp(),
  };

  try {
    const existsOnServer = params.existingConfig
      ? true
      : await checkDocExistsOnServer(ref).catch(() => false);
    if (existsOnServer) {
      try {
        await resilientUpdateDoc(ref, updateFields);
        return docId;
      } catch (updateErr) {
        if (!isNotFoundFirestoreError(updateErr)) throw updateErr;
      }
    }
    await resilientSetDoc(ref, {
      schoolId: SCHOOL_ID,
      academicYear: safeYear,
      semester: safeSemester,
      className: safeClass,
      subjectName: safeSubject,
      ...updateFields,
      createdBy: effectiveUid,
      createdAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface NilaiKuGradeBatchInput {
  student: Student;
  formativeScores: NilaiKuFormativeScoreItem[];
  summativeUnitScores: NilaiKuSummativeScoreItem[];
  stsScore: number | null;
  sasScore: number | null;
  finalScore: number | null;
  existingRecord?: NilaiKuGradeRecord;
}

function buildNormalizedNilaiKuGradeFields(params: {
  className: ClassName;
  entry: NilaiKuGradeBatchInput;
  uid: string;
}) {
  const safeClass = normalizeClassLabel(params.className) || 'Kelas 1 A';
  const cleanFormative = (params.entry.formativeScores || [])
    .slice(0, 60)
    .map((item) => ({
      unitId: clampSafeIdToken(item.unitId, 'lm_f_1'),
      tpId: clampSafeIdToken(item.tpId, 'tp_1'),
      score: Math.max(0, Math.min(100, Math.round(item.score * 100) / 100)),
    }))
    .filter((item) => Number.isFinite(item.score));

  const cleanSummative = (params.entry.summativeUnitScores || [])
    .slice(0, 20)
    .map((item) => ({
      unitId: clampSafeIdToken(item.unitId, 'lm_s_1'),
      score: Math.max(0, Math.min(100, Math.round(item.score * 100) / 100)),
    }))
    .filter((item) => Number.isFinite(item.score));

  return {
    className: safeClass,
    studentName: clampStr(params.entry.student.name, 120) || 'Siswa',
    nis: clampStr(params.entry.student.nis, 30) || '-',
    nisn: clampStr(params.entry.student.nisn, 30) || '-',
    formativeScores: cleanFormative,
    summativeUnitScores: cleanSummative,
    stsScore: clampNullableNilaiKuScore(params.entry.stsScore),
    sasScore: clampNullableNilaiKuScore(params.entry.sasScore),
    finalScore: clampNullableNilaiKuScore(params.entry.finalScore),
    updatedBy: params.uid,
    updatedAt: serverTimestamp(),
  };
}

async function saveSingleNilaiKuGradeInFirestore(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  subjectName: string;
  entry: NilaiKuGradeBatchInput;
  uid: string;
}): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  const safeYear = clampStr(params.academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = params.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeClass = normalizeClassLabel(params.className) || 'Kelas 1 A';
  const safeSubject = clampStr(params.subjectName, 120) || 'Mata Pelajaran';
  const docId =
    params.entry.existingRecord?.id ||
    buildNilaiKuGradeDocId(safeYear, safeSemester, safeClass, safeSubject, params.entry.student.id);
  const path = `nilaiku_grades/${docId}`;
  const ref = doc(db, 'nilaiku_grades', docId);
  const commonFields = buildNormalizedNilaiKuGradeFields({
    className: safeClass,
    entry: params.entry,
    uid: effectiveUid,
  });

  try {
    const existsOnServer = params.entry.existingRecord
      ? true
      : await checkDocExistsOnServer(ref).catch(() => false);
    if (existsOnServer) {
      try {
        await resilientUpdateDoc(ref, commonFields);
        return docId;
      } catch (err) {
        if (!isNotFoundFirestoreError(err)) throw err;
      }
    }
    await resilientSetDoc(ref, {
      schoolId: SCHOOL_ID,
      academicYear: safeYear,
      semester: safeSemester,
      subjectName: safeSubject,
      studentId: params.entry.student.id,
      ...commonFields,
      createdBy: effectiveUid,
      createdAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveNilaiKuGradesBatchInFirestore(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  subjectName: string;
  entries: NilaiKuGradeBatchInput[];
  uid: string;
}): Promise<number> {
  const { academicYear, semester, className, subjectName, entries, uid } = params;
  const effectiveUid = auth.currentUser?.uid || uid;
  if (entries.length === 0) return 0;
  if (!effectiveUid) {
    throw new Error('Sesi pengguna belum siap. Silakan muat ulang atau masuk kembali.');
  }

  const safeYear = clampStr(academicYear, 30) || '2026/2027';
  const safeSemester: 'Ganjil' | 'Genap' = semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeClass = normalizeClassLabel(className) || 'Kelas 1 A';
  const safeSubject = clampStr(subjectName, 120) || 'Mata Pelajaran';

  const existsMap = new Map<string, boolean>();
  await Promise.all(
    entries.map(async (entry) => {
      const docId =
        entry.existingRecord?.id ||
        buildNilaiKuGradeDocId(safeYear, safeSemester, safeClass, safeSubject, entry.student.id);
      if (entry.existingRecord) {
        existsMap.set(docId, true);
        return;
      }
      try {
        const exists = await resilientCheckDocExistsLocalOnly(doc(db, 'nilaiku_grades', docId));
        existsMap.set(docId, exists);
      } catch {
        existsMap.set(docId, false);
      }
    })
  );

  const ops: Array<(batch: ResilientWriteBatch) => void> = entries.map((entry) => {
    const docId =
      entry.existingRecord?.id ||
      buildNilaiKuGradeDocId(safeYear, safeSemester, safeClass, safeSubject, entry.student.id);
    const ref = doc(db, 'nilaiku_grades', docId);
    const commonFields = buildNormalizedNilaiKuGradeFields({
      className: safeClass,
      entry,
      uid: effectiveUid,
    });

    const isUpdate = Boolean(existsMap.get(docId));
    return (batch) => {
      if (isUpdate) {
        batch.update(ref, commonFields);
      } else {
        batch.set(ref, {
          schoolId: SCHOOL_ID,
          academicYear: safeYear,
          semester: safeSemester,
          subjectName: safeSubject,
          studentId: entry.student.id,
          ...commonFields,
          createdBy: effectiveUid,
          createdAt: serverTimestamp(),
        });
      }
    };
  });

  try {
    // Chunk size 5 stays well below Firestore's 20-call batch exists() limit
    await commitBatchedOperations(ops, 'nilaiku_grades', 5);
    return entries.length;
  } catch (batchErr) {
    let savedIndividually = 0;
    let firstFatalErr: unknown = null;

    for (const entry of entries) {
      try {
        await saveSingleNilaiKuGradeInFirestore({
          academicYear: safeYear,
          semester: safeSemester,
          className: safeClass,
          subjectName: safeSubject,
          entry,
          uid: effectiveUid,
        });
        savedIndividually += 1;
      } catch (singleErr) {
        if (!firstFatalErr) firstFatalErr = singleErr;
      }
    }

    if (savedIndividually > 0 && !firstFatalErr) {
      return savedIndividually;
    }
    throw firstFatalErr || batchErr;
  }
}

export async function deleteNilaiKuGradeInFirestore(gradeId: string): Promise<void> {
  const path = `nilaiku_grades/${gradeId}`;
  try {
    await resilientDeleteDoc(doc(db, 'nilaiku_grades', gradeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteNilaiKuGradesBatchInFirestore(gradeIds: string[]): Promise<number> {
  if (gradeIds.length === 0) return 0;
  const ops: Array<(batch: ResilientWriteBatch) => void> = gradeIds.map((id) => {
    const ref = doc(db, 'nilaiku_grades', id);
    return (batch) => batch.delete(ref);
  });
  await commitBatchedOperations(ops, 'nilaiku_grades', 200);
  return gradeIds.length;
}

function normalizeAcademicSupervisionPayload(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  teacherName: string;
  teacherEmail?: string;
  teacherNip: string;
  classAndSubject: string;
  supervisionDate: string;
  topicMaterial: string;
  scores: number[];
  notes: string[];
  rtlStrengths: string[];
  rtlImprovements: string[];
  rtlFollowUps: string[];
  mainFollowUp: string;
  principalName: string;
  principalNip: string;
  supervisorName: string;
}) {
  const safeScores: number[] = Array.from({ length: SUPERVISION_INDICATOR_COUNT }, (_, idx) => {
    const raw = Math.floor(Number(params.scores[idx]) || 0);
    return raw >= 1 && raw <= 4 ? raw : 0;
  });
  const safeNotes: string[] = Array.from({ length: SUPERVISION_INDICATOR_COUNT }, (_, idx) =>
    clampStr(params.notes[idx] || '', 300)
  );
  const normalizeRtl = (arr: string[]) => [
    clampStr(arr[0] || '', 250),
    clampStr(arr[1] || '', 250),
    clampStr(arr[2] || '', 250),
  ];
  const rtlStrengths = normalizeRtl(params.rtlStrengths || []);
  const rtlImprovements = normalizeRtl(params.rtlImprovements || []);
  const rtlFollowUps = normalizeRtl(params.rtlFollowUps || []);
  const summary = computeSupervisionSummary(safeScores);
  const rawDate = String(params.supervisionDate || '').trim();
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getLocalDateISO();
  const autoFollowUp = rtlFollowUps.find((x) => x.length > 0) || '';
  const mainFollowUp = clampStr(params.mainFollowUp || autoFollowUp, 250);
  const cleanTeacherEmail = normalizeStaffEmail(params.teacherEmail || '');

  return {
    academicYear: clampStr(params.academicYear, 30) || '2026/2027',
    semester: (params.semester === 'Genap' ? 'Genap' : 'Ganjil') as 'Ganjil' | 'Genap',
    teacherName: clampStr(params.teacherName, 120) || 'Guru',
    teacherEmail: cleanTeacherEmail,
    teacherNip: clampStr(params.teacherNip, 40),
    classAndSubject: clampStr(params.classAndSubject, 120) || 'Kelas / Mapel',
    supervisionDate: safeDate,
    topicMaterial: clampStr(params.topicMaterial, 200),
    scores: safeScores,
    notes: safeNotes,
    totalScore: summary.totalScore,
    finalScore: summary.finalScore,
    predicate: summary.predicate,
    rtlStrengths,
    rtlImprovements,
    rtlFollowUps,
    mainFollowUp,
    principalName: clampStr(params.principalName, 120),
    principalNip: clampStr(params.principalNip, 40),
    supervisorName: clampStr(params.supervisorName, 120) || 'Kepala Sekolah',
  };
}

export async function createAcademicSupervisionInFirestore(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  teacherName: string;
  teacherEmail?: string;
  teacherNip: string;
  classAndSubject: string;
  supervisionDate: string;
  topicMaterial: string;
  scores: number[];
  notes: string[];
  rtlStrengths: string[];
  rtlImprovements: string[];
  rtlFollowUps: string[];
  mainFollowUp: string;
  principalName: string;
  principalNip: string;
  supervisorName: string;
  uid: string;
}): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  const id = generateSafeId('sup');
  const path = `academic_supervisions/${id}`;
  const fields = normalizeAcademicSupervisionPayload(params);

  try {
    await resilientSetDoc(doc(db, 'academic_supervisions', id), {
      schoolId: SCHOOL_ID,
      ...fields,
      createdBy: effectiveUid,
      createdAt: serverTimestamp(),
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAcademicSupervisionInFirestore(params: {
  supervisionId: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  teacherName: string;
  teacherEmail?: string;
  teacherNip: string;
  classAndSubject: string;
  supervisionDate: string;
  topicMaterial: string;
  scores: number[];
  notes: string[];
  rtlStrengths: string[];
  rtlImprovements: string[];
  rtlFollowUps: string[];
  mainFollowUp: string;
  principalName: string;
  principalNip: string;
  supervisorName: string;
  uid: string;
}): Promise<void> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  const path = `academic_supervisions/${params.supervisionId}`;
  const fields = normalizeAcademicSupervisionPayload(params);

  try {
    try {
      await resilientUpdateDoc(doc(db, 'academic_supervisions', params.supervisionId), {
        ...fields,
        updatedBy: effectiveUid,
        updatedAt: serverTimestamp(),
      });
    } catch (updateErr) {
      if (isNotFoundFirestoreError(updateErr)) {
        await resilientSetDoc(doc(db, 'academic_supervisions', params.supervisionId), {
          schoolId: SCHOOL_ID,
          ...fields,
          createdBy: effectiveUid,
          createdAt: serverTimestamp(),
          updatedBy: effectiveUid,
          updatedAt: serverTimestamp(),
        });
      } else {
        throw updateErr;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAcademicSupervisionInFirestore(supervisionId: string): Promise<void> {
  const path = `academic_supervisions/${supervisionId}`;
  try {
    await resilientDeleteDoc(doc(db, 'academic_supervisions', supervisionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface MeetingMinutesPayloadInput {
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
}

function normalizeMeetingMinutesPayload(params: MeetingMinutesPayloadInput) {
  const allowedCategories = MEETING_CATEGORIES as readonly string[];
  const safeCategory: MeetingCategory = allowedCategories.includes(params.category)
    ? params.category
    : 'Rapat Guru';
  const rawDate = String(params.meetingDate || '').trim();
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getLocalDateISO();
  const rawCount = Math.floor(Number(params.participantCount) || 0);
  const safeParticipantCount = Math.max(0, Math.min(2000, rawCount));

  const safeFollowUps: MeetingFollowUpItem[] = (Array.isArray(params.followUps) ? params.followUps : [])
    .slice(0, 10)
    .map((item) => {
      const due = String(item?.dueDate || '').trim();
      return {
        task: clampStr(item?.task, 200),
        pic: clampStr(item?.pic, 100),
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : '',
        done: Boolean(item?.done),
      };
    })
    .filter((item) => item.task.length > 0 || item.pic.length > 0 || item.dueDate.length > 0);

  return {
    category: safeCategory,
    academicYear: clampStr(params.academicYear, 30) || '2026/2027',
    semester: (params.semester === 'Genap' ? 'Genap' : 'Ganjil') as 'Ganjil' | 'Genap',
    meetingNumber: clampStr(params.meetingNumber, 60),
    title: clampStr(params.title, 160) || 'Notulen Pertemuan',
    meetingDate: safeDate,
    startTime: clampStr(params.startTime, 10),
    endTime: clampStr(params.endTime, 10),
    location: clampStr(params.location, 150),
    chairperson: clampStr(params.chairperson, 120),
    notetakerName: clampStr(params.notetakerName, 120),
    participants: clampStr(params.participants, 800),
    participantCount: safeParticipantCount,
    agenda: clampStr(params.agenda, 1500),
    discussionSummary: clampStr(params.discussionSummary, 4000),
    decisions: clampStr(params.decisions, 2500),
    followUps: safeFollowUps,
    status: (params.status === 'Final' ? 'Final' : 'Draf') as MeetingStatus,
    principalName: clampStr(params.principalName, 120),
    principalNip: clampStr(params.principalNip, 40),
  };
}

function mapMeetingMinutesDoc(id: string, d: Record<string, any>): MeetingMinutesItem {
  const allowedCategories = MEETING_CATEGORIES as readonly string[];
  const category: MeetingCategory = allowedCategories.includes(d.category)
    ? (d.category as MeetingCategory)
    : 'Rapat Guru';
  const createdAtMs =
    typeof d.createdAt?.toMillis === 'function'
      ? d.createdAt.toMillis()
      : typeof d.createdAtMs === 'number'
      ? d.createdAtMs
      : 0;
  const updatedAtMs =
    typeof d.updatedAt?.toMillis === 'function'
      ? d.updatedAt.toMillis()
      : typeof d.updatedAtMs === 'number'
      ? d.updatedAtMs
      : createdAtMs;
  const followUps: MeetingFollowUpItem[] = Array.isArray(d.followUps)
    ? d.followUps.slice(0, 10).map((item: any) => ({
        task: String(item?.task || ''),
        pic: String(item?.pic || ''),
        dueDate: String(item?.dueDate || ''),
        done: Boolean(item?.done),
      }))
    : [];

  return {
    id,
    schoolId: String(d.schoolId || SCHOOL_ID),
    category,
    academicYear: String(d.academicYear || '2026/2027'),
    semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
    meetingNumber: String(d.meetingNumber || ''),
    title: String(d.title || ''),
    meetingDate: String(d.meetingDate || ''),
    startTime: String(d.startTime || ''),
    endTime: String(d.endTime || ''),
    location: String(d.location || ''),
    chairperson: String(d.chairperson || ''),
    notetakerName: String(d.notetakerName || ''),
    participants: String(d.participants || ''),
    participantCount: Math.max(0, Number(d.participantCount) || 0),
    agenda: String(d.agenda || ''),
    discussionSummary: String(d.discussionSummary || ''),
    decisions: String(d.decisions || ''),
    followUps,
    status: d.status === 'Final' ? 'Final' : 'Draf',
    principalName: String(d.principalName || ''),
    principalNip: String(d.principalNip || ''),
    createdBy: typeof d.createdBy === 'string' ? d.createdBy : undefined,
    createdAtMs,
    updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : undefined,
    updatedAtMs,
  };
}

/**
 * One-time bounded fetch for Notulen Rapat (quota-friendly: no continuous onSnapshot listener).
 */
export async function listMeetingMinutesOnceFromFirestore(
  maxItems = 300
): Promise<MeetingMinutesItem[]> {
  const safeLimit = Math.max(1, Math.min(500, Math.floor(maxItems)));
  try {
    const q = query(
      collection(db, 'meeting_minutes'),
      where('schoolId', '==', SCHOOL_ID),
      limit(safeLimit)
    );
    const snap = await resilientGetDocs(q, {
      collectionName: 'meeting_minutes',
      schoolId: SCHOOL_ID,
      limitCount: safeLimit,
    });
    const list: MeetingMinutesItem[] = [];
    snap.forEach((docSnap) => {
      list.push(mapMeetingMinutesDoc(docSnap.id, docSnap.data()));
    });
    list.sort(
      (a, b) =>
        b.meetingDate.localeCompare(a.meetingDate) ||
        (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0)
    );
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'meeting_minutes');
  }
}

export async function createMeetingMinutesInFirestore(
  params: MeetingMinutesPayloadInput & { uid: string }
): Promise<MeetingMinutesItem> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  const id = generateSafeId('not');
  const path = `meeting_minutes/${id}`;
  const fields = normalizeMeetingMinutesPayload(params);
  const nowMs = Date.now();

  try {
    await resilientSetDoc(doc(db, 'meeting_minutes', id), {
      schoolId: SCHOOL_ID,
      ...fields,
      createdBy: effectiveUid,
      createdAt: serverTimestamp(),
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      schoolId: SCHOOL_ID,
      ...fields,
      createdBy: effectiveUid,
      createdAtMs: nowMs,
      updatedBy: effectiveUid,
      updatedAtMs: nowMs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMeetingMinutesInFirestore(
  params: MeetingMinutesPayloadInput & { minuteId: string; uid: string }
): Promise<MeetingMinutesPayloadInput & { updatedBy: string; updatedAtMs: number }> {
  const effectiveUid = auth.currentUser?.uid || params.uid;
  const path = `meeting_minutes/${params.minuteId}`;
  const fields = normalizeMeetingMinutesPayload(params);
  const nowMs = Date.now();

  try {
    await resilientUpdateDoc(doc(db, 'meeting_minutes', params.minuteId), {
      ...fields,
      updatedBy: effectiveUid,
      updatedAt: serverTimestamp(),
    });
    return {
      ...fields,
      updatedBy: effectiveUid,
      updatedAtMs: nowMs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMeetingMinutesInFirestore(minuteId: string): Promise<void> {
  const path = `meeting_minutes/${minuteId}`;
  try {
    await resilientDeleteDoc(doc(db, 'meeting_minutes', minuteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type { HomeroomTeacher };
