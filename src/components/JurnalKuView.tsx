import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  Copy,
  Download,
  FileDown,
  FileSpreadsheet,
  Lock,
  NotebookPen,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  createTeachingJournalInFirestore,
  deleteTeachingJournalInFirestore,
  deleteTeachingJournalsBatchInFirestore,
  saveTeachingJournalsBatchInFirestore,
  updateTeachingJournalInFirestore,
} from '../services/firestoreService';
import {
  buildSampleTeachingJournalDrafts,
  CLASS_LIST,
  compareTeachingJournalOrder,
  formatIndonesianDate,
  formatJournalDateWithDay,
  getFaseFromClassName,
  getLocalDateISO,
  getTingkatFromClassName,
  resolveSubjectsForClassAndSemester,
  type AttendanceRecord,
  type ClassName,
  type HomeroomTeacher,
  type RaporTpConfig,
  type SchoolSettings,
  type Student,
  type TeachingJournalEntry,
} from '../types';
import { exportJurnalKuPdfA4 } from '../utils/jurnalPdf';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { useToast } from './Toast';

interface JurnalKuViewProps {
  journals: TeachingJournalEntry[];
  settings: SchoolSettings;
  allStudents: Student[];
  availableClasses: ClassName[];
  teachersByClass: Partial<Record<ClassName, HomeroomTeacher>>;
  allAttendanceRecords: AttendanceRecord[];
  tpConfigs: RaporTpConfig[];
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  teacherRestrictedClass: ClassName | '';
  teacherDisplayName: string;
  isAdmin: boolean;
  uid: string;
}

interface JournalDraftFormState {
  journalDate: string;
  subjectName: string;
  customSubjectName: string;
  jamKe: string;
  tpNumber: string;
  learningObjective: string;
  activitySummary: string;
  reflectionFollowUp: string;
}

const CUSTOM_SUBJECT_OPTION = '__CUSTOM_SUBJECT__';

interface ParsedImportJournalRow {
  rowIndex: number;
  subjectNameFromFile: string;
  jamKe: string;
  tpNumber: string;
  learningObjective: string;
  activitySummary: string;
  reflectionFollowUp: string;
  journalDate: string;
}

function normalizeExcelHeader(raw: unknown): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[._/\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseExcelDateOrText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(
        parsed.d
      ).padStart(2, '0')}`;
    }
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${String(raw.getMonth() + 1).padStart(2, '0')}-${String(
      raw.getDate()
    ).padStart(2, '0')}`;
  }
  return String(raw).trim().slice(0, 120);
}

function extractSubjectPrefixFromObjective(rawObjective: string): {
  subjectName: string;
  objective: string;
} {
  const match = /^\s*\[([^\[\]\n]{1,120})\]\s*\r?\n([\s\S]*)$/.exec(rawObjective);
  if (match) {
    return {
      subjectName: match[1].trim(),
      objective: match[2].trim(),
    };
  }
  return {
    subjectName: '',
    objective: rawObjective.trim(),
  };
}

export const JurnalKuView: React.FC<JurnalKuViewProps> = ({
  journals,
  settings,
  availableClasses,
  teachersByClass,
  tpConfigs,
  activeClass,
  onClassChange,
  teacherRestrictedClass,
  teacherDisplayName,
  isAdmin,
  uid,
}) => {
  const { showToast } = useToast();

  const isClassLocked = Boolean(!isAdmin && teacherRestrictedClass);
  const effectiveClass = isClassLocked ? teacherRestrictedClass : activeClass;
  const academicYear = settings.academicYear || '2026/2027';

  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(settings.semester || 'Ganjil');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');

  const classList = useMemo(() => {
    const base =
      availableClasses && availableClasses.length > 0 ? [...availableClasses] : [...CLASS_LIST];
    if (effectiveClass && !base.includes(effectiveClass)) {
      base.unshift(effectiveClass);
    }
    return base;
  }, [availableClasses, effectiveClass]);

  const activeTingkat = useMemo(
    () => getTingkatFromClassName(effectiveClass, getFaseFromClassName(effectiveClass)),
    [effectiveClass]
  );

  // Other rombels in the exact same grade level (e.g. Kelas 6 B <-> Kelas 6 A)
  const parallelClasses = useMemo(() => {
    return classList.filter((cls) => {
      if (cls === effectiveClass) return false;
      const clsTingkat = getTingkatFromClassName(cls, getFaseFromClassName(cls));
      return clsTingkat === activeTingkat;
    });
  }, [classList, effectiveClass, activeTingkat]);

  useEffect(() => {
    setSemester(settings.semester || 'Ganjil');
  }, [settings.semester]);

  const savedEntriesForScope = useMemo(() => {
    return journals
      .filter(
        (j) =>
          j.academicYear === academicYear &&
          j.semester === semester &&
          j.className === effectiveClass
      )
      .filter((j) => subjectFilter === 'ALL' || j.subjectName === subjectFilter)
      .sort(compareTeachingJournalOrder);
  }, [journals, academicYear, semester, effectiveClass, subjectFilter]);

  const extraSavedSubjects = useMemo(() => {
    return journals
      .filter(
        (j) =>
          j.academicYear === academicYear &&
          j.semester === semester &&
          j.className === effectiveClass
      )
      .map((j) => j.subjectName);
  }, [journals, academicYear, semester, effectiveClass]);

  const subjectOptions = useMemo(
    () =>
      resolveSubjectsForClassAndSemester({
        className: effectiveClass,
        academicYear,
        semester,
        tpConfigs,
        extraSubjects: extraSavedSubjects,
      }),
    [effectiveClass, academicYear, semester, tpConfigs, extraSavedSubjects]
  );

  // Reset subjectFilter to ALL if selected subject disappears after switching class
  useEffect(() => {
    if (subjectFilter !== 'ALL' && !subjectOptions.includes(subjectFilter)) {
      setSubjectFilter('ALL');
    }
  }, [subjectOptions, subjectFilter]);

  const activeTeacher = teachersByClass[effectiveClass];
  const resolvedTeacherName = activeTeacher?.name || teacherDisplayName || 'Guru Kelas';

  // Editable sample entries state (shown automatically when no saved entries exist, or when loaded manually)
  const [sampleDrafts, setSampleDrafts] = useState<TeachingJournalEntry[]>([]);
  const [samplesDismissedKey, setSamplesDismissedKey] = useState<string>('');
  const scopeKey = `${academicYear}__${semester}__${effectiveClass}__${subjectFilter}`;

  useEffect(() => {
    if (savedEntriesForScope.length === 0 && samplesDismissedKey !== scopeKey) {
      setSampleDrafts(
        buildSampleTeachingJournalDrafts({
          academicYear,
          semester,
          className: effectiveClass,
          subjectFilter,
          teacherName: resolvedTeacherName,
        })
      );
    } else if (savedEntriesForScope.length > 0 && samplesDismissedKey !== scopeKey) {
      // Clear auto-samples once real saved records exist unless explicitly loaded
      setSampleDrafts([]);
    }
  }, [
    savedEntriesForScope.length,
    academicYear,
    semester,
    effectiveClass,
    subjectFilter,
    resolvedTeacherName,
    scopeKey,
    samplesDismissedKey,
  ]);

  // Inline table editing state (works on both saved rows and sample rows)
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [inlineForm, setInlineForm] = useState<JournalDraftFormState>({
    journalDate: '',
    subjectName: 'Bahasa Indonesia',
    customSubjectName: '',
    jamKe: '2 JP',
    tpNumber: '',
    learningObjective: '',
    activitySummary: '',
    reflectionFollowUp: '',
  });

  // New journal modal / quick composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [newForm, setNewForm] = useState<JournalDraftFormState>({
    journalDate: '',
    subjectName: subjectOptions[0] || 'Bahasa Indonesia',
    customSubjectName: '',
    jamKe: '2 JP',
    tpNumber: '',
    learningObjective: '',
    activitySummary: '',
    reflectionFollowUp: '',
  });

  useEffect(() => {
    if (subjectFilter !== 'ALL') {
      setNewForm((prev) => ({ ...prev, subjectName: subjectFilter }));
    } else if (
      newForm.subjectName !== CUSTOM_SUBJECT_OPTION &&
      subjectOptions.length > 0 &&
      !subjectOptions.includes(newForm.subjectName)
    ) {
      setNewForm((prev) => ({ ...prev, subjectName: subjectOptions[0] }));
    }
  }, [subjectFilter, subjectOptions, newForm.subjectName]);

  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [savingAllSamples, setSavingAllSamples] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importRows, setImportRows] = useState<ParsedImportJournalRow[]>([]);
  const [importSkippedInvalidCount, setImportSkippedInvalidCount] = useState(0);
  const [importDefaultSubject, setImportDefaultSubject] = useState<string>('Bahasa Indonesia');
  const [importCustomSubject, setImportCustomSubject] = useState<string>('');
  const [importSkipDuplicates, setImportSkipDuplicates] = useState(true);
  const [importingTemplate, setImportingTemplate] = useState(false);
  const [pullModalOpen, setPullModalOpen] = useState(false);
  const [pullSourceClass, setPullSourceClass] = useState<ClassName | ''>('');
  const [pullSubjectFilter, setPullSubjectFilter] = useState<string>('ALL');
  const [pullSkipDuplicates, setPullSkipDuplicates] = useState(true);
  const [pullingFromRombel, setPullingFromRombel] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const buildJournalFingerprint = (entry: {
    subjectName: string;
    journalDate: string;
    jamKe: string;
    tpNumber?: string;
    learningObjective: string;
    activitySummary: string;
    reflectionFollowUp: string;
  }): string => {
    return [
      entry.subjectName,
      entry.journalDate,
      entry.jamKe,
      entry.tpNumber || '',
      entry.learningObjective,
      entry.activitySummary,
      entry.reflectionFollowUp,
    ]
      .map((val) => String(val || '').trim().toLowerCase().replace(/\s+/g, ' '))
      .join('||');
  };

  // Count saved entries per parallel rombel for the active academic year & semester
  const parallelCountsByClass = useMemo(() => {
    const map: Record<string, number> = {};
    parallelClasses.forEach((cls) => {
      map[cls] = 0;
    });
    journals.forEach((j) => {
      if (j.academicYear === academicYear && j.semester === semester && j.className in map) {
        map[j.className] += 1;
      }
    });
    return map;
  }, [journals, parallelClasses, academicYear, semester]);

  const effectivePullSourceClass = useMemo<ClassName | ''>(() => {
    if (pullSourceClass && parallelClasses.includes(pullSourceClass)) {
      return pullSourceClass;
    }
    const withData = parallelClasses.find((cls) => (parallelCountsByClass[cls] || 0) > 0);
    return withData || parallelClasses[0] || '';
  }, [pullSourceClass, parallelClasses, parallelCountsByClass]);

  const pullSourceEntriesAll = useMemo(() => {
    if (!effectivePullSourceClass) return [];
    return journals
      .filter(
        (j) =>
          j.academicYear === academicYear &&
          j.semester === semester &&
          j.className === effectivePullSourceClass
      )
      .sort(compareTeachingJournalOrder);
  }, [journals, academicYear, semester, effectivePullSourceClass]);

  const pullSourceSubjects = useMemo(() => {
    const set = new Set<string>();
    pullSourceEntriesAll.forEach((e) => {
      if (e.subjectName.trim()) set.add(e.subjectName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [pullSourceEntriesAll]);

  const effectivePullSubjectFilter = useMemo(() => {
    if (pullSubjectFilter === 'ALL') return 'ALL';
    return pullSourceSubjects.includes(pullSubjectFilter) ? pullSubjectFilter : 'ALL';
  }, [pullSubjectFilter, pullSourceSubjects]);

  const existingTargetFingerprints = useMemo(() => {
    const set = new Set<string>();
    journals.forEach((j) => {
      if (
        j.academicYear === academicYear &&
        j.semester === semester &&
        j.className === effectiveClass
      ) {
        set.add(buildJournalFingerprint(j));
      }
    });
    return set;
  }, [journals, academicYear, semester, effectiveClass]);

  const pullCandidateEntries = useMemo(() => {
    return pullSourceEntriesAll.filter(
      (e) => effectivePullSubjectFilter === 'ALL' || e.subjectName === effectivePullSubjectFilter
    );
  }, [pullSourceEntriesAll, effectivePullSubjectFilter]);

  const pullEntriesToCopy = useMemo(() => {
    if (!pullSkipDuplicates) return pullCandidateEntries;
    return pullCandidateEntries.filter(
      (e) => !existingTargetFingerprints.has(buildJournalFingerprint(e))
    );
  }, [pullCandidateEntries, pullSkipDuplicates, existingTargetFingerprints]);

  const pullDuplicateCount = pullCandidateEntries.length - pullEntriesToCopy.length;

  const handleOpenPullModal = () => {
    const withData = parallelClasses.find((cls) => (parallelCountsByClass[cls] || 0) > 0);
    setPullSourceClass(withData || parallelClasses[0] || '');
    setPullSubjectFilter(subjectFilter !== 'ALL' ? subjectFilter : 'ALL');
    setPullSkipDuplicates(true);
    setPullModalOpen(true);
  };

  const handlePullFromRombel = async () => {
    if (!effectivePullSourceClass) {
      showToast('Pilih rombel sumber terlebih dahulu.', 'error');
      return;
    }
    if (pullEntriesToCopy.length === 0) {
      showToast('Tidak ada catatan baru untuk ditarik.', 'info');
      return;
    }

    setPullingFromRombel(true);
    try {
      await saveTeachingJournalsBatchInFirestore({
        entries: pullEntriesToCopy.map((item) => ({
          academicYear,
          semester,
          className: effectiveClass,
          subjectName: item.subjectName,
          journalDate: item.journalDate,
          jamKe: item.jamKe,
          tpNumber: item.tpNumber || '',
          learningObjective: item.learningObjective,
          activitySummary: item.activitySummary,
          reflectionFollowUp: item.reflectionFollowUp,
          teacherName: resolvedTeacherName,
        })),
        uid,
      });
      setSamplesDismissedKey(scopeKey);
      setSampleDrafts([]);
      setEditingRowId(null);
      setPullModalOpen(false);
      showToast(
        `${pullEntriesToCopy.length} catatan jurnal berhasil ditarik dari ${effectivePullSourceClass} ke ${effectiveClass}.`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menarik jurnal dari rombel sumber.',
        'error'
      );
    } finally {
      setPullingFromRombel(false);
    }
  };

  const resolvedImportDefaultSubject =
    importDefaultSubject === CUSTOM_SUBJECT_OPTION
      ? importCustomSubject.trim()
      : importDefaultSubject.trim();

  const importCandidateRows = useMemo(() => {
    return importRows.map((row) => ({
      ...row,
      resolvedSubjectName: row.subjectNameFromFile || resolvedImportDefaultSubject || 'Bahasa Indonesia',
    }));
  }, [importRows, resolvedImportDefaultSubject]);

  const importRowsToSave = useMemo(() => {
    if (!importSkipDuplicates) return importCandidateRows;
    return importCandidateRows.filter(
      (row) =>
        !existingTargetFingerprints.has(
          buildJournalFingerprint({
            subjectName: row.resolvedSubjectName,
            journalDate: row.journalDate,
            jamKe: row.jamKe,
            tpNumber: row.tpNumber,
            learningObjective: row.learningObjective,
            activitySummary: row.activitySummary,
            reflectionFollowUp: row.reflectionFollowUp,
          })
        )
    );
  }, [importCandidateRows, importSkipDuplicates, existingTargetFingerprints]);

  const importDuplicateCount = importCandidateRows.length - importRowsToSave.length;

  const handleDownloadTemplateExcel = () => {
    const templateRows = [
      {
        'JUMLAH JP': '2 JP',
        'NO TP': 'TP 1',
        'TUJUAN PEMBELAJARAN':
          'Contoh: Memahami konsep dasar materi pembelajaran sesuai capaian pada pertemuan ini.',
        'MATERI POKOK': 'Contoh: Konsep dasar dan penerapan materi dalam kehidupan sehari-hari.',
        PENILAIAN: 'Contoh: Observasi diskusi kelompok dan tes tertulis singkat.',
        'HARI/TANGGAL': 'Januari 2027 (minggu ke 1 s.d. ke 2)',
      },
    ];

    const guideRows = [
      { Kolom: 'JUMLAH JP', Keterangan: 'Jumlah jam pelajaran (contoh: 2 JP, 3 JP). Wajib diisi.' },
      { Kolom: 'NO TP', Keterangan: 'Nomor Tujuan Pembelajaran (contoh: TP 1, TP 2). Boleh dikosongkan.' },
      { Kolom: 'TUJUAN PEMBELAJARAN', Keterangan: 'Uraian tujuan pembelajaran (maksimal 600 karakter). Wajib diisi.' },
      { Kolom: 'MATERI POKOK', Keterangan: 'Ringkasan materi pokok pembelajaran (maksimal 1200 karakter). Wajib diisi.' },
      { Kolom: 'PENILAIAN', Keterangan: 'Bentuk asesmen / penilaian (maksimal 800 karakter). Boleh dikosongkan.' },
      {
        Kolom: 'HARI/TANGGAL',
        Keterangan:
          'Bisa diisi tanggal atau teks manual (maksimal 120 karakter), contoh: Januari 2027 (minggu ke 1 s.d. ke 2).',
      },
      {
        Kolom: 'Catatan',
        Keterangan:
          'Hapus atau ubah baris contoh pada sheet Template_JurnalKu. Anda juga dapat menambahkan kolom opsional MATA PELAJARAN jika satu file berisi beberapa mapel.',
      },
      {
        Kolom: 'Target Aktif Saat Unduh',
        Keterangan: `${effectiveClass} | Semester ${semester} (${academicYear}) | ${
          subjectFilter === 'ALL' ? 'Pilih mapel saat impor' : subjectFilter
        }`,
      },
    ];

    const wsTemplate = XLSX.utils.json_to_sheet(templateRows);
    wsTemplate['!cols'] = [
      { wch: 14 },
      { wch: 12 },
      { wch: 46 },
      { wch: 44 },
      { wch: 38 },
      { wch: 34 },
    ];

    const wsGuide = XLSX.utils.json_to_sheet(guideRows);
    wsGuide['!cols'] = [{ wch: 24 }, { wch: 80 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsTemplate, 'Template_JurnalKu');
    XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk');

    const safeCls = effectiveClass.replace(/\s+/g, '_');
    const safeSubj =
      subjectFilter === 'ALL' ? 'Semua_Mapel' : subjectFilter.replace(/[^\w]+/g, '_');
    XLSX.writeFile(wb, `Template_JurnalKu_${safeCls}_${semester}_${safeSubj}.xlsx`);
    showToast('Template Excel JurnalKu berhasil diunduh.', 'success');
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        showToast('File Excel tidak memiliki lembar kerja (sheet).', 'error');
        return;
      }

      const worksheet = workbook.Sheets[firstSheetName];
      const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
        header: 1,
        defval: '',
        blankrows: false,
      });

      if (rawMatrix.length < 2) {
        showToast('Isi template masih kosong. Tambahkan minimal 1 baris data.', 'error');
        return;
      }

      const headerRow = (rawMatrix[0] as unknown[]).map(normalizeExcelHeader);
      const findColIndex = (candidates: string[]): number =>
        headerRow.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

      const jpIdx = findColIndex(['JUMLAH JP', 'JP', 'JAM KE']);
      const tpIdx = findColIndex(['NO TP', 'NOMOR TP', 'TP NUMBER']);
      const objIdx = findColIndex(['TUJUAN PEMBELAJARAN', 'TUJUAN']);
      const matIdx = findColIndex(['MATERI POKOK', 'MATERI', 'RINGKASAN KEGIATAN']);
      const penIdx = findColIndex(['PENILAIAN', 'ASESMEN', 'REFLEKSI']);
      const dateIdx = findColIndex(['HARI TANGGAL', 'HARI', 'TANGGAL', 'DATE']);
      const subjIdx = findColIndex(['MATA PELAJARAN', 'MAPEL']);

      if (objIdx === -1 && matIdx === -1) {
        showToast(
          'Format header tidak sesuai. Gunakan file dari Unduh Template JurnalKu.',
          'error'
        );
        return;
      }

      const parsed: ParsedImportJournalRow[] = [];
      let skippedInvalid = 0;

      for (let i = 1; i < rawMatrix.length; i += 1) {
        const row = rawMatrix[i] as unknown[];
        const readStr = (idx: number) => (idx >= 0 ? String(row[idx] ?? '').trim() : '');

        const rawJp = readStr(jpIdx);
        const rawTp = readStr(tpIdx);
        const rawObjFull = readStr(objIdx);
        const rawMat = readStr(matIdx);
        const rawPen = readStr(penIdx);
        const rawDate = dateIdx >= 0 ? parseExcelDateOrText(row[dateIdx]) : '';
        const rawSubjCol = readStr(subjIdx);

        // Skip completely empty rows
        if (!rawJp && !rawTp && !rawObjFull && !rawMat && !rawPen && !rawDate && !rawSubjCol) {
          continue;
        }

        const extracted = extractSubjectPrefixFromObjective(rawObjFull);
        const finalObjective = extracted.objective.slice(0, 600);
        const finalMaterial = rawMat.slice(0, 1200);
        if (!finalObjective || !finalMaterial) {
          skippedInvalid += 1;
          continue;
        }

        parsed.push({
          rowIndex: i + 1,
          subjectNameFromFile: (rawSubjCol || extracted.subjectName).slice(0, 120),
          jamKe: (rawJp || '2 JP').slice(0, 40),
          tpNumber: rawTp.slice(0, 40),
          learningObjective: finalObjective,
          activitySummary: finalMaterial,
          reflectionFollowUp: rawPen.slice(0, 800),
          journalDate: (rawDate || getLocalDateISO()).slice(0, 120),
        });
      }

      if (parsed.length === 0) {
        showToast(
          'Tidak ada baris valid yang dapat diimpor. Pastikan kolom Tujuan Pembelajaran & Materi Pokok terisi.',
          'error'
        );
        return;
      }

      setImportFileName(file.name);
      setImportRows(parsed);
      setImportSkippedInvalidCount(skippedInvalid);
      setImportDefaultSubject(
        subjectFilter !== 'ALL' ? subjectFilter : subjectOptions[0] || 'Bahasa Indonesia'
      );
      setImportCustomSubject('');
      setImportSkipDuplicates(true);
      setImportModalOpen(true);
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal membaca file Excel: ${err.message}` : 'Gagal membaca file Excel.',
        'error'
      );
    }
  };

  const handleConfirmImportTemplate = async () => {
    const needsDefaultSubject = importRowsToSave.some((row) => !row.subjectNameFromFile);
    if (needsDefaultSubject && !resolvedImportDefaultSubject) {
      showToast('Mata pelajaran wajib dipilih atau diisi untuk baris impor.', 'error');
      return;
    }
    if (importRowsToSave.length === 0) {
      showToast('Tidak ada baris baru untuk diimpor.', 'info');
      return;
    }

    setImportingTemplate(true);
    try {
      await saveTeachingJournalsBatchInFirestore({
        entries: importRowsToSave.map((item) => ({
          academicYear,
          semester,
          className: effectiveClass,
          subjectName: item.resolvedSubjectName,
          journalDate: item.journalDate,
          jamKe: item.jamKe,
          tpNumber: item.tpNumber,
          learningObjective: item.learningObjective,
          activitySummary: item.activitySummary,
          reflectionFollowUp: item.reflectionFollowUp,
          teacherName: resolvedTeacherName,
        })),
        uid,
      });
      setSamplesDismissedKey(scopeKey);
      setSampleDrafts([]);
      setEditingRowId(null);
      setImportModalOpen(false);
      setImportRows([]);
      showToast(
        `${importRowsToSave.length} catatan jurnal berhasil diimpor ke ${effectiveClass}.`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mengimpor template jurnal.',
        'error'
      );
    } finally {
      setImportingTemplate(false);
    }
  };

  const displayedEntries = useMemo(() => {
    const merged = [...savedEntriesForScope, ...sampleDrafts];
    return merged.sort(compareTeachingJournalOrder);
  }, [savedEntriesForScope, sampleDrafts]);

  const todayDisplay = useMemo(() => formatIndonesianDate(getLocalDateISO()), []);

  const resolveSubjectInput = (form: JournalDraftFormState): string => {
    if (form.subjectName === CUSTOM_SUBJECT_OPTION) {
      return form.customSubjectName.trim();
    }
    return form.subjectName.trim();
  };

  const handleLoadSamples = () => {
    setSamplesDismissedKey('');
    setEditingRowId(null);
    setSampleDrafts(
      buildSampleTeachingJournalDrafts({
        academicYear,
        semester,
        className: effectiveClass,
        subjectFilter,
        teacherName: resolvedTeacherName,
      })
    );
    showToast('Contoh isian jurnal siap diedit atau disimpan ke database.', 'info');
  };

  const handleHideSamples = () => {
    setSamplesDismissedKey(scopeKey);
    setSampleDrafts([]);
    if (editingRowId && editingRowId.startsWith('sample_jurnal_')) {
      setEditingRowId(null);
    }
  };

  const handleStartEditRow = (entry: TeachingJournalEntry) => {
    const isInOptions = subjectOptions.includes(entry.subjectName);
    setEditingRowId(entry.id);
    setInlineForm({
      journalDate: entry.journalDate || getLocalDateISO(),
      subjectName: isInOptions ? entry.subjectName : CUSTOM_SUBJECT_OPTION,
      customSubjectName: isInOptions ? '' : entry.subjectName,
      jamKe: entry.jamKe || '2 JP',
      tpNumber: entry.tpNumber || '',
      learningObjective: entry.learningObjective || '',
      activitySummary: entry.activitySummary || '',
      reflectionFollowUp: entry.reflectionFollowUp || '',
    });
  };

  const handleSaveInlineEdit = async (entry: TeachingJournalEntry) => {
    const resolvedSubject = resolveSubjectInput(inlineForm);
    if (!resolvedSubject) {
      showToast('Mata pelajaran wajib dipilih atau diisi.', 'error');
      return;
    }
    if (!inlineForm.jamKe.trim()) {
      showToast('Kolom Jumlah JP wajib diisi.', 'error');
      return;
    }
    if (!inlineForm.learningObjective.trim()) {
      showToast('Tujuan Pembelajaran wajib diisi.', 'error');
      return;
    }
    if (!inlineForm.activitySummary.trim()) {
      showToast('Materi Pokok wajib diisi.', 'error');
      return;
    }

    if (!inlineForm.journalDate.trim()) {
      showToast('Kolom Hari / Tanggal wajib diisi.', 'error');
      return;
    }

    setSavingRowId(entry.id);
    try {
      if (entry.isSampleDraft) {
        await createTeachingJournalInFirestore({
          academicYear,
          semester,
          className: effectiveClass,
          subjectName: resolvedSubject,
          journalDate: inlineForm.journalDate.trim(),
          jamKe: inlineForm.jamKe.trim(),
          tpNumber: inlineForm.tpNumber.trim(),
          learningObjective: inlineForm.learningObjective.trim(),
          activitySummary: inlineForm.activitySummary.trim(),
          reflectionFollowUp: inlineForm.reflectionFollowUp.trim(),
          teacherName: resolvedTeacherName,
          uid,
        });
        setSampleDrafts((prev) => prev.filter((item) => item.id !== entry.id));
        if (sampleDrafts.length <= 1) {
          setSamplesDismissedKey(scopeKey);
        }
        showToast('Contoh jurnal berhasil diedit & disimpan ke database.', 'success');
      } else {
        await updateTeachingJournalInFirestore({
          journalId: entry.id,
          academicYear,
          semester,
          className: effectiveClass,
          subjectName: resolvedSubject,
          journalDate: inlineForm.journalDate.trim(),
          jamKe: inlineForm.jamKe.trim(),
          tpNumber: inlineForm.tpNumber.trim(),
          learningObjective: inlineForm.learningObjective.trim(),
          activitySummary: inlineForm.activitySummary.trim(),
          reflectionFollowUp: inlineForm.reflectionFollowUp.trim(),
          teacherName: entry.teacherName || resolvedTeacherName,
          uid,
        });
        showToast('Perubahan jurnal berhasil disimpan.', 'success');
      }
      setEditingRowId(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan jurnal.', 'error');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleSaveAllSamples = async () => {
    if (sampleDrafts.length === 0) return;
    setSavingAllSamples(true);
    try {
      await saveTeachingJournalsBatchInFirestore({
        entries: sampleDrafts.map((item) => ({
          academicYear,
          semester,
          className: effectiveClass,
          subjectName: item.subjectName,
          journalDate: item.journalDate,
          jamKe: item.jamKe,
          tpNumber: item.tpNumber || '',
          learningObjective: item.learningObjective,
          activitySummary: item.activitySummary,
          reflectionFollowUp: item.reflectionFollowUp,
          teacherName: resolvedTeacherName,
        })),
        uid,
      });
      setSamplesDismissedKey(scopeKey);
      setSampleDrafts([]);
      setEditingRowId(null);
      showToast(
        `${sampleDrafts.length} contoh jurnal berhasil disimpan ke database dan dapat langsung diedit kapan saja.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan contoh jurnal.', 'error');
    } finally {
      setSavingAllSamples(false);
    }
  };

  const handleCreateNewEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedSubject = resolveSubjectInput(newForm);
    if (!resolvedSubject) {
      showToast('Mata pelajaran wajib dipilih atau diisi.', 'error');
      return;
    }
    if (!newForm.jamKe.trim()) {
      showToast('Kolom Jumlah JP wajib diisi.', 'error');
      return;
    }
    if (!newForm.learningObjective.trim()) {
      showToast('Tujuan Pembelajaran wajib diisi.', 'error');
      return;
    }
    if (!newForm.activitySummary.trim()) {
      showToast('Materi Pokok wajib diisi.', 'error');
      return;
    }

    if (!newForm.journalDate.trim()) {
      showToast('Kolom Hari / Tanggal wajib diisi.', 'error');
      return;
    }

    setSavingRowId('__NEW__');
    try {
      await createTeachingJournalInFirestore({
        academicYear,
        semester,
        className: effectiveClass,
        subjectName: resolvedSubject,
        journalDate: newForm.journalDate.trim(),
        jamKe: newForm.jamKe.trim(),
        tpNumber: newForm.tpNumber.trim(),
        learningObjective: newForm.learningObjective.trim(),
        activitySummary: newForm.activitySummary.trim(),
        reflectionFollowUp: newForm.reflectionFollowUp.trim(),
        teacherName: resolvedTeacherName,
        uid,
      });
      setComposerOpen(false);
      setNewForm({
        journalDate: '',
        subjectName:
          subjectFilter !== 'ALL'
            ? subjectFilter
            : subjectOptions.includes(resolvedSubject)
            ? resolvedSubject
            : subjectOptions[0] || 'Bahasa Indonesia',
        customSubjectName: '',
        jamKe: '2 JP',
        tpNumber: '',
        learningObjective: '',
        activitySummary: '',
        reflectionFollowUp: '',
      });
      showToast('Entri JurnalKu baru berhasil disimpan.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambahkan entri jurnal.', 'error');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleDeleteRow = (entry: TeachingJournalEntry) => {
    if (entry.isSampleDraft) {
      setSampleDrafts((prev) => prev.filter((item) => item.id !== entry.id));
      if (editingRowId === entry.id) setEditingRowId(null);
      if (sampleDrafts.length <= 1) setSamplesDismissedKey(scopeKey);
      return;
    }

    setConfirmState({
      open: true,
      title: 'Hapus Entri Jurnal',
      message: (
        <span>
          Apakah Anda yakin ingin menghapus catatan jurnal{' '}
          <strong>{entry.subjectName}</strong> tanggal{' '}
          <strong>{formatJournalDateWithDay(entry.journalDate)}</strong>?
        </span>
      ),
      buttons: [
        {
          label: 'Batal',
          variant: 'secondary',
          onClick: () => setConfirmState((prev) => ({ ...prev, open: false })),
        },
        {
          label: 'Ya, Hapus',
          variant: 'danger',
          onClick: async () => {
            setConfirmState((prev) => ({ ...prev, open: false }));
            try {
              await deleteTeachingJournalInFirestore(entry.id);
              if (editingRowId === entry.id) setEditingRowId(null);
              showToast('Entri jurnal berhasil dihapus.', 'success');
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Gagal menghapus jurnal.', 'error');
            }
          },
        },
      ],
    });
  };

  const handleDeleteAllRows = () => {
    const savedIds = savedEntriesForScope.map((entry) => entry.id);
    const sampleCount = sampleDrafts.length;
    if (savedIds.length === 0 && sampleCount === 0) {
      showToast('Tidak ada catatan jurnal untuk dihapus pada filter ini.', 'info');
      return;
    }

    const subjectLabel =
      subjectFilter === 'ALL' ? 'Semua Mata Pelajaran' : `Mata Pelajaran ${subjectFilter}`;

    setConfirmState({
      open: true,
      title: 'Hapus Semua Isian JurnalKu',
      message: (
        <div className="space-y-2">
          <p>
            Apakah Anda yakin ingin menghapus <strong>seluruh isian JurnalKu</strong> untuk:
          </p>
          <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-900">
            <div>
              Kelas: <strong>{effectiveClass}</strong> · Semester <strong>{semester}</strong> ({academicYear})
            </div>
            <div>
              Cakupan: <strong>{subjectLabel}</strong>
            </div>
            <div className="mt-1">
              Jumlah yang dihapus:{' '}
              <strong>
                {savedIds.length > 0 ? `${savedIds.length} data tersimpan` : ''}
                {savedIds.length > 0 && sampleCount > 0 ? ' + ' : ''}
                {sampleCount > 0 ? `${sampleCount} baris contoh` : ''}
              </strong>
            </div>
          </div>
          <p className="text-[11px] text-slate-600">
            Tindakan ini tidak dapat dibatalkan. Data kelas, semester, atau mata pelajaran lain tetap aman.
          </p>
        </div>
      ),
      buttons: [
        {
          label: 'Batal',
          variant: 'secondary',
          onClick: () => setConfirmState((prev) => ({ ...prev, open: false })),
        },
        {
          label: 'Ya, Hapus Semua',
          variant: 'danger',
          onClick: async () => {
            setConfirmState((prev) => ({ ...prev, open: false }));
            setDeletingAll(true);
            try {
              if (savedIds.length > 0) {
                await deleteTeachingJournalsBatchInFirestore(savedIds);
              }
              setSamplesDismissedKey(scopeKey);
              setSampleDrafts([]);
              setEditingRowId(null);
              showToast(
                savedIds.length > 0
                  ? `${savedIds.length} catatan jurnal berhasil dihapus dari ${effectiveClass} (${subjectLabel}).`
                  : 'Seluruh baris contoh jurnal berhasil dibersihkan.',
                'success'
              );
            } catch (err) {
              showToast(
                err instanceof Error ? err.message : 'Gagal menghapus seluruh catatan jurnal.',
                'error'
              );
            } finally {
              setDeletingAll(false);
            }
          },
        },
      ],
    });
  };

  const handleExportExcel = () => {
    if (displayedEntries.length === 0) {
      showToast('Belum ada data jurnal untuk diekspor.', 'info');
      return;
    }

    const rows = displayedEntries.map((entry) => {
      const objectiveText =
        subjectFilter === 'ALL'
          ? `[${entry.subjectName}]\n${entry.learningObjective}`
          : entry.learningObjective;
      return {
        'JUMLAH JP': entry.jamKe || '-',
        'NO TP': entry.tpNumber || '-',
        'TUJUAN PEMBELAJARAN': objectiveText,
        'MATERI POKOK': entry.activitySummary || '-',
        PENILAIAN: entry.reflectionFollowUp || '-',
        'HARI/TANGGAL': formatJournalDateWithDay(entry.journalDate),
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 14 },
      { wch: 12 },
      { wch: 44 },
      { wch: 42 },
      { wch: 38 },
      { wch: 26 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'JurnalKu');
    const safeCls = effectiveClass.replace(/\s+/g, '_');
    const safeSubj =
      subjectFilter === 'ALL' ? 'Semua_Mapel' : subjectFilter.replace(/[^\w]+/g, '_');
    XLSX.writeFile(wb, `JurnalKu_${safeCls}_${semester}_${safeSubj}.xlsx`);
    showToast('File Excel JurnalKu berhasil diunduh.', 'success');
  };

  const handleExportPdf = async () => {
    if (displayedEntries.length === 0) {
      showToast('Belum ada data jurnal untuk disimpan ke PDF.', 'info');
      return;
    }
    setExportingPdf(true);
    try {
      const fileName = await exportJurnalKuPdfA4({
        entries: displayedEntries,
        activeClass: effectiveClass,
        semester,
        subjectFilter,
        settings,
        teacher: activeTeacher,
        teacherDisplayName: resolvedTeacherName,
        todayDisplay,
      });
      showToast(`PDF berhasil diunduh: ${fileName}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat file PDF.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Control & Filter Card */}
      <section className="no-print overflow-hidden rounded-2xl border border-sky-200/80 bg-white shadow-xs">
        <div className="bg-[linear-gradient(132deg,#0B2D48_0%,#155E8E_55%,#059669_100%)] p-5 text-white">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-emerald-100 shadow-xs">
                <NotebookPen className="h-5 w-5" />
              </div>
              <h2 className="text-base font-bold text-white">
                Jurnal Harian Mengajar Guru (JurnalKu)
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingRowId(null);
                  setComposerOpen((prev) => !prev);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3.5 text-xs font-semibold text-sky-950 shadow-xs transition-colors hover:bg-sky-50"
              >
                <Plus className="h-4 w-4" />
                <span>{composerOpen ? 'Tutup Form' : 'Tambah Entri Jurnal'}</span>
              </button>

              <button
                type="button"
                onClick={handleLoadSamples}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/25"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Muat Contoh Isian</span>
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300/40 bg-emerald-500/85 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-600"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Excel</span>
              </button>

              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleExportPdf}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-300/40 bg-rose-600/90 px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-rose-700 disabled:opacity-60"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>{exportingPdf ? 'Menyiapkan PDF...' : 'Simpan PDF'}</span>
              </button>

              <button
                type="button"
                disabled={deletingAll || displayedEntries.length === 0}
                onClick={handleDeleteAllRows}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/30 bg-rose-950/65 px-3 text-xs font-semibold text-rose-50 shadow-xs transition-colors hover:bg-rose-950/85 disabled:cursor-not-allowed disabled:opacity-45"
                title="Hapus seluruh isian JurnalKu sesuai kelas, semester, dan mata pelajaran yang aktif"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deletingAll ? 'Menghapus...' : 'Hapus Semua'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Selector Row: Kelas, Semester, Mata Pelajaran */}
        <div className="grid grid-cols-1 gap-3 bg-[linear-gradient(180deg,#F0F9FF_0%,#FFFFFF_65%)] p-5 sm:grid-cols-3">
          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
              <label
                htmlFor="jurnalku-class-select"
                className="flex items-center gap-1.5 text-xs font-semibold text-sky-950"
              >
                <span>Kelas</span>
                {isClassLocked && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                    <Lock className="h-2.5 w-2.5" />
                    Terkunci Wali Kelas
                  </span>
                )}
              </label>

              {parallelClasses.length > 0 && (
                <button
                  type="button"
                  onClick={handleOpenPullModal}
                  title={`Tarik catatan jurnal dari rombel ${activeTingkat} lainnya`}
                  className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800 transition-colors hover:border-sky-300 hover:bg-sky-100"
                >
                  <Copy className="h-3 w-3" />
                  <span>Tarik dari Rombel</span>
                </button>
              )}
            </div>
            <select
              id="jurnalku-class-select"
              value={effectiveClass}
              disabled={isClassLocked}
              onChange={(e) => {
                setEditingRowId(null);
                onClassChange(e.target.value as ClassName);
              }}
              className="h-10 w-full rounded-lg border border-sky-200/90 bg-white px-3 text-sm font-medium text-slate-800 focus:border-sky-700 focus:outline-none disabled:cursor-not-allowed disabled:opacity-75"
            >
              {classList.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="jurnalku-semester-select"
              className="mb-1 block text-xs font-semibold text-sky-950"
            >
              Semester
            </label>
            <select
              id="jurnalku-semester-select"
              value={semester}
              onChange={(e) => {
                setEditingRowId(null);
                setSemester(e.target.value === 'Genap' ? 'Genap' : 'Ganjil');
              }}
              className="h-10 w-full rounded-lg border border-sky-200/90 bg-white px-3 text-sm font-medium text-slate-800 focus:border-sky-700 focus:outline-none"
            >
              <option value="Ganjil">Semester Ganjil ({academicYear})</option>
              <option value="Genap">Semester Genap ({academicYear})</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="jurnalku-subject-select"
              className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-sky-950"
            >
              <BookOpen className="h-3.5 w-3.5 text-sky-700" />
              <span>Mata Pelajaran</span>
            </label>
            <select
              id="jurnalku-subject-select"
              value={subjectFilter}
              onChange={(e) => {
                setEditingRowId(null);
                setSubjectFilter(e.target.value);
              }}
              className="h-10 w-full rounded-lg border border-sky-200/90 bg-white px-3 text-sm font-medium text-slate-800 focus:border-sky-700 focus:outline-none"
            >
              <option value="ALL">Semua Mata Pelajaran</option>
              {subjectOptions.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Excel Template Download & Import Bar inside the same card */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-sky-100 bg-sky-50/45 px-5 py-3">
          <input
            ref={importFileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleImportFileChange}
            className="hidden"
          />
            <button
              type="button"
              onClick={handleDownloadTemplateExcel}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 text-xs font-semibold text-emerald-800 shadow-xs transition-colors hover:border-emerald-300 hover:bg-emerald-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Unduh Template JurnalKu</span>
            </button>

            <button
              type="button"
              onClick={() => importFileInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Impor Template JurnalKu</span>
            </button>
        </div>
      </section>

      {/* Add New Entry Panel */}
      {composerOpen && (
        <section className="no-print rounded-xl border border-indigo-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-navy-900">Tambah Catatan Jurnal Mengajar</h3>
              <p className="text-xs text-slate-500">
                {effectiveClass} · Semester {semester} · Guru: {resolvedTeacherName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Tutup form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleCreateNewEntry} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Mata Pelajaran
                </label>
                <select
                  value={newForm.subjectName}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, subjectName: e.target.value }))
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                >
                  {subjectOptions.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                  <option value={CUSTOM_SUBJECT_OPTION}>+ Ketik Mata Pelajaran Lain...</option>
                </select>
                {newForm.subjectName === CUSTOM_SUBJECT_OPTION && (
                  <input
                    type="text"
                    required
                    placeholder="Nama mata pelajaran..."
                    value={newForm.customSubjectName}
                    onChange={(e) =>
                      setNewForm((prev) => ({ ...prev, customSubjectName: e.target.value }))
                    }
                    className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-800 focus:border-navy-900 focus:outline-none"
                  />
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Jumlah JP
                </label>
                <input
                  type="text"
                  required
                  placeholder="Misal: 2 JP"
                  value={newForm.jamKe}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, jamKe: e.target.value }))}
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">No TP</label>
                <input
                  type="text"
                  placeholder="Misal: TP 1"
                  value={newForm.tpNumber}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, tpNumber: e.target.value }))}
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Hari / Tanggal
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="Contoh: Januari 2027 (minggu ke 1 s.d. ke 2)"
                  value={newForm.journalDate}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, journalDate: e.target.value }))}
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {/^\d{4}-\d{2}-\d{2}$/.test(newForm.journalDate.trim())
                    ? formatJournalDateWithDay(newForm.journalDate.trim())
                    : 'Dapat diisi manual, misal: Januari 2027 (minggu ke 1 s.d. ke 2)'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tujuan Pembelajaran
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Tuliskan tujuan pembelajaran yang dicapai..."
                  value={newForm.learningObjective}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, learningObjective: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 p-2.5 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Materi Pokok
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Tuliskan materi pokok pembelajaran..."
                  value={newForm.activitySummary}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, activitySummary: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 p-2.5 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Penilaian</label>
                <textarea
                  rows={3}
                  placeholder="Contoh: Tes tertulis, observasi, unjuk kerja..."
                  value={newForm.reflectionFollowUp}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, reflectionFollowUp: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 p-2.5 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingRowId === '__NEW__'}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingRowId === '__NEW__' ? 'Menyimpan...' : 'Simpan Jurnal'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Banner when editable sample entries are visible */}
      {sampleDrafts.length > 0 && (
        <div className="no-print flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-xs text-indigo-900">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <div>
              <p className="font-semibold">
                Contoh Isian Jurnal Mengajar Ditampilkan ({sampleDrafts.length} baris siap edit)
              </p>
              <p className="mt-0.5 text-indigo-700">
                Klik tombol <strong>Edit</strong> pada salah satu baris contoh di bawah untuk
                mengubah dan menyimpannya langsung, atau simpan semua contoh ke database.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingAllSamples}
              onClick={handleSaveAllSamples}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{savingAllSamples ? 'Menyimpan...' : 'Simpan Semua Contoh'}</span>
            </button>
            <button
              type="button"
              onClick={handleHideSamples}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Tutup Contoh</span>
            </button>
          </div>
        </div>
      )}

      {/* Printable Header (visible on print / HTML fallback print preview) */}
      <div className="print-only hidden border-b-2 border-slate-800 pb-3">
        <div className="flex items-center gap-4">
          <img
            src={getSchoolLogoSrc(settings)}
            alt="Logo Sekolah"
            className="h-14 w-14 object-contain"
          />
          <div className="flex-1 text-center">
            <h2 className="text-base font-bold uppercase text-slate-900">
              {settings.schoolName || 'SEKOLAH DASAR'}
            </h2>
            {settings.schoolAddress && (
              <p className="text-xs text-slate-600">{settings.schoolAddress}</p>
            )}
            <p className="mt-1 text-sm font-bold text-slate-900">
              JURNAL HARIAN MENGAJAR GURU (JURNALKU)
            </p>
            <p className="text-xs text-slate-700">
              Kelas: {effectiveClass} &nbsp;|&nbsp; Semester: {semester} &nbsp;|&nbsp; Mata
              Pelajaran: {subjectFilter === 'ALL' ? 'Semua Mata Pelajaran' : subjectFilter}{' '}
              &nbsp;|&nbsp; Tahun Ajaran: {academicYear}
            </p>
          </div>
        </div>
      </div>

      {/* Main Journal Table Card */}
      <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <CalendarDays className="h-4 w-4 text-navy-800" />
            <span>
              <strong>{effectiveClass}</strong> · Semester <strong>{semester}</strong> ·{' '}
              <strong>
                {subjectFilter === 'ALL' ? 'Semua Mata Pelajaran' : subjectFilter}
              </strong>
            </span>
          </div>
          <span className="text-xs font-medium text-slate-500">
            Total {displayedEntries.length} catatan ({savedEntriesForScope.length} tersimpan
            {sampleDrafts.length > 0 ? `, ${sampleDrafts.length} contoh` : ''})
          </span>
        </div>

        {displayedEntries.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <NotebookPen className="h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-700">
              Belum ada catatan jurnal untuk filter ini.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Klik <strong>Tambah Entri Jurnal</strong> atau muat contoh isian yang siap diedit.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Entri Jurnal</span>
              </button>
              <button
                type="button"
                onClick={handleLoadSamples}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Muat Contoh Isian</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="print-table-wrap overflow-x-auto">
            <table className="print-table w-full min-w-[960px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-navy-900 text-[11px] font-semibold uppercase tracking-wide text-white">
                  <th className="w-24 px-3 py-3 text-center">JUMLAH JP</th>
                  <th className="w-24 px-3 py-3 text-center">NO TP</th>
                  <th className="w-72 px-3 py-3">TUJUAN PEMBELAJARAN</th>
                  <th className="w-72 px-3 py-3">MATERI POKOK</th>
                  <th className="w-60 px-3 py-3">PENILAIAN</th>
                  <th className="w-44 px-3 py-3">HARI/TANGGAL</th>
                  <th className="no-print w-24 px-3 py-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {displayedEntries.map((entry) => {
                  const isEditing = editingRowId === entry.id;

                  return (
                    <tr
                      key={entry.id}
                      className={`align-top transition-colors ${
                        isEditing
                          ? 'bg-indigo-50/60'
                          : entry.isSampleDraft
                          ? 'bg-amber-50/35 hover:bg-amber-50/60'
                          : 'bg-white hover:bg-slate-50/80'
                      }`}
                    >
                      {/* JUMLAH JP */}
                      <td className="px-3 py-3 text-center text-slate-800">
                        {isEditing ? (
                          <input
                            type="text"
                            value={inlineForm.jamKe}
                            onChange={(e) =>
                              setInlineForm((prev) => ({ ...prev, jamKe: e.target.value }))
                            }
                            placeholder="2 JP"
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-center text-xs focus:border-navy-900 focus:outline-none"
                          />
                        ) : (
                          <span className="inline-block rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800">
                            {entry.jamKe || '-'}
                          </span>
                        )}
                      </td>

                      {/* NO TP */}
                      <td className="px-3 py-3 text-center text-slate-800">
                        {isEditing ? (
                          <input
                            type="text"
                            value={inlineForm.tpNumber}
                            onChange={(e) =>
                              setInlineForm((prev) => ({ ...prev, tpNumber: e.target.value }))
                            }
                            placeholder="TP 1"
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-center text-xs focus:border-navy-900 focus:outline-none"
                          />
                        ) : (
                          <span className="inline-block rounded bg-sky-50 px-2 py-0.5 font-semibold text-sky-900">
                            {entry.tpNumber || '-'}
                          </span>
                        )}
                      </td>

                      {/* TUJUAN PEMBELAJARAN */}
                      <td className="px-3 py-3 text-slate-800">
                        {isEditing ? (
                          <div className="space-y-1.5">
                            <select
                              value={inlineForm.subjectName}
                              onChange={(e) =>
                                setInlineForm((prev) => ({
                                  ...prev,
                                  subjectName: e.target.value,
                                }))
                              }
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium focus:border-navy-900 focus:outline-none"
                            >
                              {subjectOptions.map((subj) => (
                                <option key={subj} value={subj}>
                                  {subj}
                                </option>
                              ))}
                              <option value={CUSTOM_SUBJECT_OPTION}>+ Ketik Mapel Lain...</option>
                            </select>
                            {inlineForm.subjectName === CUSTOM_SUBJECT_OPTION && (
                              <input
                                type="text"
                                placeholder="Nama mata pelajaran..."
                                value={inlineForm.customSubjectName}
                                onChange={(e) =>
                                  setInlineForm((prev) => ({
                                    ...prev,
                                    customSubjectName: e.target.value,
                                  }))
                                }
                                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs focus:border-navy-900 focus:outline-none"
                              />
                            )}
                            <textarea
                              rows={3}
                              placeholder="Tuliskan tujuan pembelajaran..."
                              value={inlineForm.learningObjective}
                              onChange={(e) =>
                                setInlineForm((prev) => ({
                                  ...prev,
                                  learningObjective: e.target.value,
                                }))
                              }
                              className="w-full rounded border border-slate-300 bg-white p-1.5 text-xs focus:border-navy-900 focus:outline-none"
                            />
                          </div>
                        ) : (
                          <div>
                            {subjectFilter === 'ALL' && (
                              <span className="mb-1 inline-block rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                {entry.subjectName}
                              </span>
                            )}
                            <p className="whitespace-pre-line leading-relaxed text-slate-800">
                              {entry.learningObjective || '-'}
                            </p>
                          </div>
                        )}
                      </td>

                      {/* MATERI POKOK */}
                      <td className="px-3 py-3 text-slate-800">
                        {isEditing ? (
                          <textarea
                            rows={4}
                            placeholder="Tuliskan materi pokok..."
                            value={inlineForm.activitySummary}
                            onChange={(e) =>
                              setInlineForm((prev) => ({
                                ...prev,
                                activitySummary: e.target.value,
                              }))
                            }
                            className="w-full rounded border border-slate-300 bg-white p-1.5 text-xs focus:border-navy-900 focus:outline-none"
                          />
                        ) : (
                          <p className="whitespace-pre-line leading-relaxed text-slate-700">
                            {entry.activitySummary || '-'}
                          </p>
                        )}
                      </td>

                      {/* PENILAIAN */}
                      <td className="px-3 py-3 text-slate-800">
                        {isEditing ? (
                          <textarea
                            rows={4}
                            placeholder="Contoh: Tes tertulis, observasi..."
                            value={inlineForm.reflectionFollowUp}
                            onChange={(e) =>
                              setInlineForm((prev) => ({
                                ...prev,
                                reflectionFollowUp: e.target.value,
                              }))
                            }
                            className="w-full rounded border border-slate-300 bg-white p-1.5 text-xs focus:border-navy-900 focus:outline-none"
                          />
                        ) : (
                          <p className="whitespace-pre-line leading-relaxed text-slate-700">
                            {entry.reflectionFollowUp || '-'}
                          </p>
                        )}
                      </td>

                      {/* HARI/TANGGAL */}
                      <td className="px-3 py-3 text-slate-800">
                        {isEditing ? (
                          <div className="space-y-1.5">
                            <input
                              type="text"
                              maxLength={120}
                              placeholder="Januari 2027 (minggu ke 1 s.d. ke 2)"
                              value={inlineForm.journalDate}
                              onChange={(e) =>
                                setInlineForm((prev) => ({
                                  ...prev,
                                  journalDate: e.target.value,
                                }))
                              }
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs focus:border-navy-900 focus:outline-none"
                            />
                            {/^\d{4}-\d{2}-\d{2}$/.test(inlineForm.journalDate.trim()) && (
                              <p className="text-[11px] font-medium text-slate-600">
                                {formatJournalDateWithDay(inlineForm.journalDate.trim())}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div>
                            <p className="font-semibold text-slate-800">
                              {formatJournalDateWithDay(entry.journalDate)}
                            </p>
                            {entry.isSampleDraft && (
                              <span className="no-print mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                Contoh (Siap Edit)
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Aksi */}
                      <td className="no-print px-3 py-3 text-center">
                        {isEditing ? (
                          <div className="flex flex-col items-center gap-1.5">
                            <button
                              type="button"
                              disabled={savingRowId === entry.id}
                              onClick={() => handleSaveInlineEdit(entry)}
                              className="inline-flex w-full items-center justify-center gap-1 rounded bg-emerald-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                            >
                              <Check className="h-3 w-3" />
                              <span>{savingRowId === entry.id ? '...' : 'Simpan'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRowId(null)}
                              className="inline-flex w-full items-center justify-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                            >
                              <X className="h-3 w-3" />
                              <span>Batal</span>
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEditRow(entry)}
                              title="Edit baris ini"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(entry)}
                              title="Hapus baris ini"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Print Footer Signature Block */}
      <div className="print-only hidden pt-6">
        <div className="signature-grid grid grid-cols-2 gap-8 text-xs text-slate-900">
          <div className="pl-6">
            <p>Mengetahui,</p>
            <p>Kepala Sekolah,</p>
            <PrincipalSignatureImage settings={settings} />
            <p className="font-bold underline">{settings.principalName || '.........................'}</p>
            <p>{settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -'}</p>
          </div>
          <div className="pl-16">
            <p>
              {settings.city || 'Tempat'}, {todayDisplay}
            </p>
            <p>Guru / Wali {effectiveClass},</p>
            <div className="h-10" />
            <p className="font-bold underline">{resolvedTeacherName}</p>
            <p>{activeTeacher?.nip ? `NIP. ${activeTeacher.nip}` : 'NIP. -'}</p>
          </div>
        </div>
      </div>

      {/* Pull Journals From Parallel Rombel Modal */}
      {pullModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!pullingFromRombel) setPullModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 bg-sky-50/70 px-5 py-4">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-sky-950">
                  <Copy className="h-4 w-4 text-sky-700" />
                  <span>Tarik Jurnal dari Rombel {activeTingkat}</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Salin catatan jurnal ke <strong>{effectiveClass}</strong> (Semester {semester},{' '}
                  {academicYear}) tanpa mengetik ulang. Data rombel sumber tetap aman.
                </p>
              </div>
              <button
                type="button"
                disabled={pullingFromRombel}
                onClick={() => setPullModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-600 disabled:opacity-50"
                aria-label="Tutup modal tarik rombel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="jurnalku-pull-source"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Tarik dari Rombel Sumber
                  </label>
                  <select
                    id="jurnalku-pull-source"
                    value={effectivePullSourceClass}
                    onChange={(e) => {
                      setPullSourceClass(e.target.value as ClassName);
                      setPullSubjectFilter('ALL');
                    }}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-sky-700 focus:outline-none"
                  >
                    {parallelClasses.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls} ({parallelCountsByClass[cls] || 0} catatan)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="jurnalku-pull-subject"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Mata Pelajaran
                  </label>
                  <select
                    id="jurnalku-pull-subject"
                    value={effectivePullSubjectFilter}
                    onChange={(e) => setPullSubjectFilter(e.target.value)}
                    disabled={pullSourceSubjects.length === 0}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-sky-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                  >
                    <option value="ALL">
                      Semua Mata Pelajaran ({pullSourceEntriesAll.length} catatan)
                    </option>
                    {pullSourceSubjects.map((subj) => {
                      const count = pullSourceEntriesAll.filter((e) => e.subjectName === subj).length;
                      return (
                        <option key={subj} value={subj}>
                          {subj} ({count} catatan)
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={pullSkipDuplicates}
                  onChange={(e) => setPullSkipDuplicates(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600"
                />
                <span>
                  Lewati catatan yang isinya sudah sama di <strong>{effectiveClass}</strong>{' '}
                  (mencegah data ganda)
                </span>
              </label>

              {/* Summary strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-100 bg-sky-50/60 px-3.5 py-2.5 text-xs">
                <span className="text-slate-700">
                  Ditemukan <strong>{pullCandidateEntries.length}</strong> catatan di{' '}
                  <strong>{effectivePullSourceClass || '-'}</strong>
                  {pullSkipDuplicates && pullDuplicateCount > 0
                    ? ` · ${pullDuplicateCount} sudah ada (dilewati)`
                    : ''}
                </span>
                <span className="font-bold text-emerald-700">
                  {pullEntriesToCopy.length} siap ditarik
                </span>
              </div>

              {/* Preview table */}
              {pullCandidateEntries.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
                  Belum ada catatan jurnal tersimpan di <strong>{effectivePullSourceClass}</strong>{' '}
                  untuk Semester {semester}.
                </div>
              ) : (
                <div className="max-h-56 overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <thead className="sticky top-0 bg-slate-100 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-2.5 py-2">Mapel</th>
                        <th className="px-2 py-2 text-center">JP</th>
                        <th className="px-2 py-2 text-center">No TP</th>
                        <th className="px-2.5 py-2">Tujuan Pembelajaran</th>
                        <th className="px-2.5 py-2">Hari/Tanggal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pullCandidateEntries.map((item) => {
                        const isDup =
                          pullSkipDuplicates &&
                          existingTargetFingerprints.has(buildJournalFingerprint(item));
                        return (
                          <tr
                            key={item.id}
                            className={isDup ? 'bg-slate-50 text-slate-400 line-through' : 'bg-white'}
                          >
                            <td className="whitespace-nowrap px-2.5 py-2 font-medium">
                              {item.subjectName}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 text-center">
                              {item.jamKe || '-'}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 text-center">
                              {item.tpNumber || '-'}
                            </td>
                            <td className="px-2.5 py-2">
                              <span className="line-clamp-2">{item.learningObjective || '-'}</span>
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2">
                              {formatJournalDateWithDay(item.journalDate)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
              <button
                type="button"
                disabled={pullingFromRombel}
                onClick={() => setPullModalOpen(false)}
                className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={pullingFromRombel || pullEntriesToCopy.length === 0}
                onClick={handlePullFromRombel}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-700 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>
                  {pullingFromRombel
                    ? 'Menarik Jurnal...'
                    : `Tarik & Simpan (${pullEntriesToCopy.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import Excel Template Preview Modal */}
      {importModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!importingTemplate) setImportModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 bg-emerald-50/70 px-5 py-4">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-950">
                  <Upload className="h-4 w-4 text-emerald-700" />
                  <span>Impor Template JurnalKu</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  File: <strong>{importFileName}</strong> · Tujuan:{' '}
                  <strong>{effectiveClass}</strong> (Semester {semester}, {academicYear})
                </p>
              </div>
              <button
                type="button"
                disabled={importingTemplate}
                onClick={() => setImportModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-600 disabled:opacity-50"
                aria-label="Tutup modal impor template"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="jurnalku-import-subject"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Mata Pelajaran (untuk baris tanpa kolom Mapel)
                  </label>
                  <select
                    id="jurnalku-import-subject"
                    value={importDefaultSubject}
                    onChange={(e) => setImportDefaultSubject(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-emerald-700 focus:outline-none"
                  >
                    {subjectOptions.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                    <option value={CUSTOM_SUBJECT_OPTION}>+ Ketik Mata Pelajaran Lain...</option>
                  </select>
                  {importDefaultSubject === CUSTOM_SUBJECT_OPTION && (
                    <input
                      type="text"
                      placeholder="Nama mata pelajaran..."
                      value={importCustomSubject}
                      onChange={(e) => setImportCustomSubject(e.target.value)}
                      className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-800 focus:border-emerald-700 focus:outline-none"
                    />
                  )}
                </div>

                <div className="flex items-end">
                  <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={importSkipDuplicates}
                      onChange={(e) => setImportSkipDuplicates(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>
                      Lewati catatan yang isinya sudah sama di <strong>{effectiveClass}</strong>
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-100 bg-emerald-50/60 px-3.5 py-2.5 text-xs">
                <span className="text-slate-700">
                  Terbaca <strong>{importCandidateRows.length}</strong> baris valid
                  {importSkippedInvalidCount > 0
                    ? ` · ${importSkippedInvalidCount} baris dilewati (TP/Materi kosong)`
                    : ''}
                  {importSkipDuplicates && importDuplicateCount > 0
                    ? ` · ${importDuplicateCount} sudah ada (dilewati)`
                    : ''}
                </span>
                <span className="font-bold text-emerald-700">
                  {importRowsToSave.length} siap diimpor
                </span>
              </div>

              <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead className="sticky top-0 bg-slate-100 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="px-2 py-2 text-center">JUMLAH JP</th>
                      <th className="px-2 py-2 text-center">NO TP</th>
                      <th className="px-2.5 py-2">TUJUAN PEMBELAJARAN</th>
                      <th className="px-2.5 py-2">MATERI POKOK</th>
                      <th className="px-2.5 py-2">PENILAIAN</th>
                      <th className="px-2.5 py-2">HARI/TANGGAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importCandidateRows.map((row) => {
                      const isDup =
                        importSkipDuplicates &&
                        existingTargetFingerprints.has(
                          buildJournalFingerprint({
                            subjectName: row.resolvedSubjectName,
                            journalDate: row.journalDate,
                            jamKe: row.jamKe,
                            tpNumber: row.tpNumber,
                            learningObjective: row.learningObjective,
                            activitySummary: row.activitySummary,
                            reflectionFollowUp: row.reflectionFollowUp,
                          })
                        );
                      return (
                        <tr
                          key={`${row.rowIndex}-${row.jamKe}-${row.tpNumber}`}
                          className={isDup ? 'bg-slate-50 text-slate-400 line-through' : 'bg-white'}
                        >
                          <td className="whitespace-nowrap px-2 py-2 text-center font-medium">
                            {row.jamKe || '-'}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 text-center">
                            {row.tpNumber || '-'}
                          </td>
                          <td className="px-2.5 py-2">
                            <span className="mb-0.5 inline-block rounded bg-indigo-50 px-1 py-0.5 text-[9px] font-semibold text-indigo-700">
                              {row.resolvedSubjectName}
                            </span>
                            <p className="line-clamp-2">{row.learningObjective}</p>
                          </td>
                          <td className="px-2.5 py-2">
                            <p className="line-clamp-2">{row.activitySummary}</p>
                          </td>
                          <td className="px-2.5 py-2">
                            <p className="line-clamp-2">{row.reflectionFollowUp || '-'}</p>
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2">
                            {formatJournalDateWithDay(row.journalDate)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
              <button
                type="button"
                disabled={importingTemplate}
                onClick={() => setImportModalOpen(false)}
                className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importingTemplate || importRowsToSave.length === 0}
                onClick={handleConfirmImportTemplate}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {importingTemplate
                    ? 'Mengimpor...'
                    : `Impor & Simpan (${importRowsToSave.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        buttons={confirmState.buttons}
        onClose={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
};
