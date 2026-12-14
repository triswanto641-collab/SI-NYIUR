import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  FileDown,
  FileSpreadsheet,
  Lock,
  NotebookPen,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  createTeachingJournalInFirestore,
  deleteTeachingJournalInFirestore,
  saveTeachingJournalsBatchInFirestore,
  updateTeachingJournalInFirestore,
} from '../services/firestoreService';
import {
  buildSampleTeachingJournalDrafts,
  CLASS_LIST,
  computeJournalAttendanceSummary,
  formatIndonesianDate,
  formatJournalDateWithDay,
  getLocalDateISO,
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
import { usePrint } from './PrintProvider';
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
  learningObjective: string;
  activitySummary: string;
  reflectionFollowUp: string;
}

const CUSTOM_SUBJECT_OPTION = '__CUSTOM_SUBJECT__';

export const JurnalKuView: React.FC<JurnalKuViewProps> = ({
  journals,
  settings,
  allStudents,
  availableClasses,
  teachersByClass,
  allAttendanceRecords,
  tpConfigs,
  activeClass,
  onClassChange,
  teacherRestrictedClass,
  teacherDisplayName,
  isAdmin,
  uid,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();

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
      .sort((a, b) => {
        if (a.journalDate !== b.journalDate) return a.journalDate.localeCompare(b.journalDate);
        const jamCompare = a.jamKe.localeCompare(b.jamKe, 'id', { numeric: true });
        if (jamCompare !== 0) return jamCompare;
        return (a.createdAtMs || 0) - (b.createdAtMs || 0);
      });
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
    journalDate: getLocalDateISO(),
    subjectName: 'Bahasa Indonesia',
    customSubjectName: '',
    jamKe: '1 - 2',
    learningObjective: '',
    activitySummary: '',
    reflectionFollowUp: '',
  });

  // New journal modal / quick composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [newForm, setNewForm] = useState<JournalDraftFormState>({
    journalDate: getLocalDateISO(),
    subjectName: subjectOptions[0] || 'Bahasa Indonesia',
    customSubjectName: '',
    jamKe: '1 - 2',
    learningObjective: '',
    activitySummary: '',
    reflectionFollowUp: '',
  });

  useEffect(() => {
    if (subjectFilter !== 'ALL') {
      setNewForm((prev) => ({ ...prev, subjectName: subjectFilter }));
    } else if (subjectOptions.length > 0 && !subjectOptions.includes(newForm.subjectName)) {
      setNewForm((prev) => ({ ...prev, subjectName: subjectOptions[0] }));
    }
  }, [subjectFilter, subjectOptions, newForm.subjectName]);

  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [savingAllSamples, setSavingAllSamples] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const displayedEntries = useMemo(() => {
    const merged = [...savedEntriesForScope, ...sampleDrafts];
    return merged.sort((a, b) => {
      if (a.journalDate !== b.journalDate) return a.journalDate.localeCompare(b.journalDate);
      return a.jamKe.localeCompare(b.jamKe, 'id', { numeric: true });
    });
  }, [savedEntriesForScope, sampleDrafts]);

  const todayDisplay = useMemo(() => formatIndonesianDate(getLocalDateISO()), []);

  const attendanceForNewDate = useMemo(
    () =>
      computeJournalAttendanceSummary({
        attendanceRecords: allAttendanceRecords,
        allStudents,
        className: effectiveClass,
        journalDate: newForm.journalDate,
      }),
    [allAttendanceRecords, allStudents, effectiveClass, newForm.journalDate]
  );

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
      jamKe: entry.jamKe || '1 - 2',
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
      showToast('Kolom Jam Ke- wajib diisi.', 'error');
      return;
    }
    if (!inlineForm.learningObjective.trim()) {
      showToast('Tujuan Pembelajaran / Materi Pokok wajib diisi.', 'error');
      return;
    }
    if (!inlineForm.activitySummary.trim()) {
      showToast('Ringkasan Kegiatan Pembelajaran wajib diisi.', 'error');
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
          journalDate: inlineForm.journalDate,
          jamKe: inlineForm.jamKe.trim(),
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
          journalDate: inlineForm.journalDate,
          jamKe: inlineForm.jamKe.trim(),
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
      showToast('Kolom Jam Ke- wajib diisi.', 'error');
      return;
    }
    if (!newForm.learningObjective.trim()) {
      showToast('Tujuan Pembelajaran / Materi Pokok wajib diisi.', 'error');
      return;
    }
    if (!newForm.activitySummary.trim()) {
      showToast('Ringkasan Kegiatan Pembelajaran wajib diisi.', 'error');
      return;
    }

    setSavingRowId('__NEW__');
    try {
      await createTeachingJournalInFirestore({
        academicYear,
        semester,
        className: effectiveClass,
        subjectName: resolvedSubject,
        journalDate: newForm.journalDate,
        jamKe: newForm.jamKe.trim(),
        learningObjective: newForm.learningObjective.trim(),
        activitySummary: newForm.activitySummary.trim(),
        reflectionFollowUp: newForm.reflectionFollowUp.trim(),
        teacherName: resolvedTeacherName,
        uid,
      });
      setComposerOpen(false);
      setNewForm({
        journalDate: getLocalDateISO(),
        subjectName:
          subjectFilter !== 'ALL'
            ? subjectFilter
            : subjectOptions.includes(resolvedSubject)
            ? resolvedSubject
            : subjectOptions[0] || 'Bahasa Indonesia',
        customSubjectName: '',
        jamKe: '1 - 2',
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

  const handleExportExcel = () => {
    if (displayedEntries.length === 0) {
      showToast('Belum ada data jurnal untuk diekspor.', 'info');
      return;
    }

    const rows = displayedEntries.map((entry, idx) => {
      const att = computeJournalAttendanceSummary({
        attendanceRecords: allAttendanceRecords,
        allStudents,
        className: entry.className,
        journalDate: entry.journalDate,
      });
      return {
        No: idx + 1,
        'Hari / Tanggal': formatJournalDateWithDay(entry.journalDate),
        'Mata Pelajaran': entry.subjectName,
        'Jam Ke-': entry.jamKe,
        'Tujuan Pembelajaran / Materi Pokok': entry.learningObjective,
        'Ringkasan Kegiatan Pembelajaran': entry.activitySummary,
        'Kehadiran Siswa (S / I / A)': att.hasAttendanceInput
          ? `S: ${att.sick} / I: ${att.permission} / A: ${att.absent} (Hadir ${att.present}/${att.classTotal || att.recordedCount})`
          : 'S: 0 / I: 0 / A: 0 (Belum ada input absen)',
        'Refleksi & Tindak Lanjut': entry.reflectionFollowUp || '-',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 24 },
      { wch: 22 },
      { wch: 10 },
      { wch: 42 },
      { wch: 48 },
      { wch: 28 },
      { wch: 40 },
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
        attendanceRecords: allAttendanceRecords,
        allStudents,
        todayDisplay,
      });
      showToast(`PDF berhasil diunduh: ${fileName}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat file PDF.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrint = () => {
    const safeSubj = subjectFilter === 'ALL' ? 'Semua Mata Pelajaran' : subjectFilter;
    printDocument({
      title: `JurnalKu - ${effectiveClass} (${semester}) - ${safeSubj}`,
      orientation: 'landscape',
      paperSize: 'A4',
    });
  };

  return (
    <div className="space-y-5">
      {/* Control & Filter Card */}
      <section className="no-print overflow-hidden rounded-2xl border border-sky-200/80 bg-white shadow-xs">
        <div className="bg-[linear-gradient(132deg,#0B2D48_0%,#155E8E_55%,#059669_100%)] p-5 text-white">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-emerald-100 shadow-xs">
                <NotebookPen className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Jurnal Harian Mengajar Guru (JurnalKu)
                </h2>
                <p className="mt-0.5 text-xs text-sky-100/90">
                  Catat pelaksanaan pembelajaran harian per kelas, semester, dan mata pelajaran. Kolom
                  kehadiran (S / I / A) terhubung otomatis dengan data menu Absensi.
                </p>
              </div>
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
                onClick={handlePrint}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Cetak</span>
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
            </div>
          </div>
        </div>

        {/* Selector Row: Kelas, Semester, Mata Pelajaran */}
        <div className="grid grid-cols-1 gap-3 bg-[linear-gradient(180deg,#F0F9FF_0%,#FFFFFF_65%)] p-5 sm:grid-cols-3">
          <div>
            <label
              htmlFor="jurnalku-class-select"
              className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-sky-950"
            >
              <span>Kelas</span>
              {isClassLocked && (
                <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                  <Lock className="h-2.5 w-2.5" />
                  Terkunci Wali Kelas
                </span>
              )}
            </label>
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
                  Hari / Tanggal
                </label>
                <input
                  type="date"
                  required
                  value={newForm.journalDate}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, journalDate: e.target.value }))}
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {formatJournalDateWithDay(newForm.journalDate)}
                </p>
              </div>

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
                <label className="mb-1 block text-xs font-semibold text-slate-600">Jam Ke-</label>
                <input
                  type="text"
                  required
                  placeholder="Misal: 1 - 2"
                  value={newForm.jamKe}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, jamKe: e.target.value }))}
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Kehadiran Siswa (Otomatis Absensi)
                </label>
                <div className="flex h-10 items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                      S: {attendanceForNewDate.sick}
                    </span>
                    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-800">
                      I: {attendanceForNewDate.permission}
                    </span>
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-800">
                      A: {attendanceForNewDate.absent}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {attendanceForNewDate.hasAttendanceInput ? 'Sinkron' : 'Kosong'}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tujuan Pembelajaran / Materi Pokok
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Tuliskan TP dan pokok bahasan pembelajaran..."
                  value={newForm.learningObjective}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, learningObjective: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 p-2.5 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Ringkasan Kegiatan Pembelajaran
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Tuliskan langkah inti kegiatan belajar mengajar..."
                  value={newForm.activitySummary}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, activitySummary: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 p-2.5 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Refleksi & Tindak Lanjut
                </label>
                <textarea
                  rows={3}
                  placeholder="Catatan capaian siswa, kendala, & rencana remedial/pengayaan..."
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
              &nbsp;|&nbsp; Tahun Pelajaran: {academicYear}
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
            <table className="print-table w-full min-w-[1040px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-navy-900 text-[11px] font-semibold uppercase tracking-wide text-white">
                  <th className="w-12 px-3 py-3 text-center">No</th>
                  <th className="w-40 px-3 py-3">Hari / Tanggal</th>
                  <th className="w-24 px-3 py-3 text-center">Jam Ke-</th>
                  <th className="w-60 px-3 py-3">Tujuan Pembelajaran / Materi Pokok</th>
                  <th className="w-72 px-3 py-3">Ringkasan Kegiatan Pembelajaran</th>
                  <th className="w-40 px-3 py-3 text-center">Kehadiran Siswa (S / I / A)</th>
                  <th className="w-56 px-3 py-3">Refleksi & Tindak Lanjut</th>
                  <th className="no-print w-24 px-3 py-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {displayedEntries.map((entry, idx) => {
                  const isEditing = editingRowId === entry.id;
                  const targetDate = isEditing ? inlineForm.journalDate : entry.journalDate;
                  const att = computeJournalAttendanceSummary({
                    attendanceRecords: allAttendanceRecords,
                    allStudents,
                    className: entry.className,
                    journalDate: targetDate,
                  });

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
                      <td className="px-3 py-3 text-center font-bold text-slate-700">{idx + 1}</td>

                      {/* Hari / Tanggal */}
                      <td className="px-3 py-3 text-slate-800">
                        {isEditing ? (
                          <div className="space-y-1.5">
                            <input
                              type="date"
                              value={inlineForm.journalDate}
                              onChange={(e) =>
                                setInlineForm((prev) => ({
                                  ...prev,
                                  journalDate: e.target.value,
                                }))
                              }
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs focus:border-navy-900 focus:outline-none"
                            />
                            <p className="text-[11px] font-medium text-slate-600">
                              {formatJournalDateWithDay(inlineForm.journalDate)}
                            </p>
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

                      {/* Jam Ke- */}
                      <td className="px-3 py-3 text-center text-slate-800">
                        {isEditing ? (
                          <input
                            type="text"
                            value={inlineForm.jamKe}
                            onChange={(e) =>
                              setInlineForm((prev) => ({ ...prev, jamKe: e.target.value }))
                            }
                            placeholder="1 - 2"
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-center text-xs focus:border-navy-900 focus:outline-none"
                          />
                        ) : (
                          <span className="inline-block rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800">
                            {entry.jamKe}
                          </span>
                        )}
                      </td>

                      {/* Tujuan Pembelajaran / Materi Pokok */}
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
                              {entry.learningObjective}
                            </p>
                          </div>
                        )}
                      </td>

                      {/* Ringkasan Kegiatan Pembelajaran */}
                      <td className="px-3 py-3 text-slate-800">
                        {isEditing ? (
                          <textarea
                            rows={4}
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
                            {entry.activitySummary}
                          </p>
                        )}
                      </td>

                      {/* Kehadiran Siswa (S / I / A) Otomatis dari Absensi */}
                      <td className="px-3 py-3 text-center">
                        <div className="inline-flex flex-col items-center gap-1">
                          <div className="flex items-center justify-center gap-1 font-semibold tabular-nums">
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800">
                              S: {att.sick}
                            </span>
                            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] text-sky-800">
                              I: {att.permission}
                            </span>
                            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] text-rose-800">
                              A: {att.absent}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-500">
                            {att.hasAttendanceInput
                              ? `Hadir ${att.present}/${att.classTotal || att.recordedCount} · Otomatis Absensi`
                              : 'Belum ada absen tgl ini'}
                          </span>
                        </div>
                      </td>

                      {/* Refleksi & Tindak Lanjut */}
                      <td className="px-3 py-3 text-slate-800">
                        {isEditing ? (
                          <textarea
                            rows={4}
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
            <div className="h-14" />
            <p className="font-bold underline">{resolvedTeacherName}</p>
            <p>{activeTeacher?.nip ? `NIP. ${activeTeacher.nip}` : 'NIP. -'}</p>
          </div>
        </div>
      </div>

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
