import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteRaporGradeInFirestore,
  deleteRaporGradesBatchInFirestore,
  saveRaporGradesBatchInFirestore,
} from '../../services/firestoreService';
import {
  buildRaporGradeDocId,
  composeRaporCompetenceDescription,
  getTingkatFromClassName,
  type ClassName,
  type RaporFase,
  type RaporGradeRecord,
  type RaporTpConfig,
  type SchoolSettings,
  type Student,
} from '../../types';
import {
  downloadRaporGradesTemplateExcel,
  parseRaporGradesExcelBuffer,
} from '../../utils/excelRaporParser';
import { formatAppErrorMessage } from '../../utils/errorFormatter';
import { ConfirmModal, type ConfirmModalButton } from '../ConfirmModal';
import { useToast } from '../Toast';

interface RaporInputNilaiTabProps {
  settings: SchoolSettings;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  availableClasses: ClassName[];
  isClassLocked: boolean;
  activeFase: RaporFase;
  subjectOptions: string[];
  selectedSubject: string;
  onSubjectChange: (subject: string) => void;
  students: Student[];
  tpConfig?: RaporTpConfig;
  savedGrades: RaporGradeRecord[];
  onGoToTpKkm: () => void;
  uid: string;
}

interface GradeRowDraft {
  score: string;
  optimalTpIds: string[];
  improvementTpIds: string[];
  description: string;
}

interface ImportDiagnosticSummary {
  fileName: string;
  matchedCount: number;
  scoreImportedCount: number;
  invalidScoreEntries: Array<{ rowNumber: number; name: string; rawValue: string }>;
  unmatchedEntries: Array<{ rowNumber: number; name: string }>;
}

function makeEmptyDraft(): GradeRowDraft {
  return {
    score: '',
    optimalTpIds: [],
    improvementTpIds: [],
    description: '',
  };
}

function parseDraftScore(raw: string): number | null {
  const trimmed = raw.trim().replace(/,/g, '.');
  if (!trimmed) return null;
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number.NaN;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return Number.NaN;
  return Math.round(num * 100) / 100;
}

function isUsefulStudentCode(raw: string | undefined | null): boolean {
  const clean = String(raw ?? '').trim().toLowerCase();
  if (!clean) return false;
  if (clean === '-' || clean === '--' || clean === 'n/a' || clean === 'na' || clean === 'null') {
    return false;
  }
  if (/^0+$/.test(clean)) return false;
  return true;
}

function normalizeStudentNameKey(raw: string | undefined | null): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function buildStudentLookup(students: Student[]) {
  const nisnCounts = new Map<string, number>();
  const nisnNoZeroCounts = new Map<string, number>();
  const nisCounts = new Map<string, number>();
  const nisNoZeroCounts = new Map<string, number>();
  const nameCounts = new Map<string, number>();

  students.forEach((stu) => {
    if (isUsefulStudentCode(stu.nisn)) {
      const clean = stu.nisn.trim();
      const noZero = clean.replace(/^0+/, '');
      nisnCounts.set(clean, (nisnCounts.get(clean) || 0) + 1);
      if (noZero) nisnNoZeroCounts.set(noZero, (nisnNoZeroCounts.get(noZero) || 0) + 1);
    }
    if (isUsefulStudentCode(stu.nis)) {
      const clean = stu.nis.trim();
      const noZero = clean.replace(/^0+/, '');
      nisCounts.set(clean, (nisCounts.get(clean) || 0) + 1);
      if (noZero) nisNoZeroCounts.set(noZero, (nisNoZeroCounts.get(noZero) || 0) + 1);
    }
    const nameKey = normalizeStudentNameKey(stu.name);
    if (nameKey) {
      nameCounts.set(nameKey, (nameCounts.get(nameKey) || 0) + 1);
    }
  });

  const byNisn = new Map<string, Student>();
  const byNisnNoZero = new Map<string, Student>();
  const byNis = new Map<string, Student>();
  const byNisNoZero = new Map<string, Student>();
  const byName = new Map<string, Student>();

  students.forEach((stu) => {
    if (isUsefulStudentCode(stu.nisn)) {
      const clean = stu.nisn.trim();
      const noZero = clean.replace(/^0+/, '');
      if (nisnCounts.get(clean) === 1) byNisn.set(clean, stu);
      if (noZero && nisnNoZeroCounts.get(noZero) === 1) byNisnNoZero.set(noZero, stu);
    }
    if (isUsefulStudentCode(stu.nis)) {
      const clean = stu.nis.trim();
      const noZero = clean.replace(/^0+/, '');
      if (nisCounts.get(clean) === 1) byNis.set(clean, stu);
      if (noZero && nisNoZeroCounts.get(noZero) === 1) byNisNoZero.set(noZero, stu);
    }
    const nameKey = normalizeStudentNameKey(stu.name);
    if (nameKey && nameCounts.get(nameKey) === 1) {
      byName.set(nameKey, stu);
    }
  });

  return (row: { name: string; nis: string; nisn: string }): Student | undefined => {
    const cleanNisn = isUsefulStudentCode(row.nisn) ? row.nisn.trim() : '';
    const cleanNis = isUsefulStudentCode(row.nis) ? row.nis.trim() : '';
    const cleanName = normalizeStudentNameKey(row.name);

    const byNameMatch = cleanName ? byName.get(cleanName) : undefined;
    const byNisnMatch = cleanNisn
      ? byNisn.get(cleanNisn) || byNisnNoZero.get(cleanNisn.replace(/^0+/, ''))
      : undefined;
    const byNisMatch = cleanNis
      ? byNis.get(cleanNis) || byNisNoZero.get(cleanNis.replace(/^0+/, ''))
      : undefined;

    // If unique name matches AND code matches someone else due to stale Excel NISN/NIS, prefer name match
    if (byNameMatch && byNisnMatch && byNameMatch.id !== byNisnMatch.id) {
      return byNameMatch;
    }
    return byNisnMatch || byNisMatch || byNameMatch;
  };
}

export const RaporInputNilaiTab: React.FC<RaporInputNilaiTabProps> = ({
  settings,
  academicYear,
  semester,
  activeClass,
  onClassChange,
  availableClasses,
  isClassLocked,
  activeFase,
  subjectOptions,
  selectedSubject,
  onSubjectChange,
  students,
  tpConfig,
  savedGrades,
  onGoToTpKkm,
  uid,
}) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [drafts, setDrafts] = useState<Record<string, GradeRowDraft>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isDeletingAll, setIsDeletingAll] = useState(false);
  const [deletingStudentId, setDeletingStudentId] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<ImportDiagnosticSummary | null>(null);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const hydratedContextRef = useRef<string>('');
  const dirtyStudentIdsRef = useRef<Set<string>>(new Set());

  const activeTingkat = useMemo(
    () => getTingkatFromClassName(activeClass, activeFase),
    [activeClass, activeFase]
  );
  const kkm = tpConfig?.kkm ?? 75;
  const tpItems = useMemo(() => tpConfig?.tpItems || [], [tpConfig]);

  const savedByStudentId = useMemo(() => {
    const map: Record<string, RaporGradeRecord> = {};
    savedGrades.forEach((g) => {
      if (
        g.academicYear === academicYear &&
        g.semester === semester &&
        g.className === activeClass &&
        g.subjectName === selectedSubject
      ) {
        map[g.studentId] = g;
      }
    });
    return map;
  }, [savedGrades, academicYear, semester, activeClass, selectedSubject]);

  const savedByDocId = useMemo(() => {
    const map: Record<string, RaporGradeRecord> = {};
    savedGrades.forEach((g) => {
      map[g.id] = g;
    });
    return map;
  }, [savedGrades]);

  // Hydrate drafts on context switch, and preserve dirty/imported unsaved drafts across snapshot ticks
  useEffect(() => {
    const contextKey = `${academicYear}|${semester}|${activeClass}|${selectedSubject}`;
    const isContextSwitch = hydratedContextRef.current !== contextKey;
    if (isContextSwitch) {
      hydratedContextRef.current = contextKey;
      dirtyStudentIdsRef.current = new Set();
      setImportSummary(null);
    }

    setDrafts((prev) => {
      const nextDrafts: Record<string, GradeRowDraft> = {};
      students.forEach((stu) => {
        if (!isContextSwitch && dirtyStudentIdsRef.current.has(stu.id) && prev[stu.id]) {
          nextDrafts[stu.id] = prev[stu.id];
          return;
        }
        const expectedDocId = buildRaporGradeDocId(
          academicYear,
          semester,
          activeClass,
          selectedSubject,
          stu.id
        );
        const existing = savedByStudentId[stu.id] || savedByDocId[expectedDocId];
        if (existing) {
          nextDrafts[stu.id] = {
            score: String(existing.score),
            optimalTpIds: existing.optimalTpIds || [],
            improvementTpIds: existing.improvementTpIds || [],
            description: existing.description || '',
          };
        } else {
          nextDrafts[stu.id] = makeEmptyDraft();
        }
      });
      return nextDrafts;
    });
  }, [students, savedByStudentId, savedByDocId, activeClass, selectedSubject, academicYear, semester]);

  const tpTextById = useMemo(() => {
    const map = new Map<string, string>();
    tpItems.forEach((tp) => map.set(tp.id, tp.description));
    return map;
  }, [tpItems]);

  const handleScoreChange = (studentId: string, val: string) => {
    dirtyStudentIdsRef.current.add(studentId);
    setDrafts((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || makeEmptyDraft()),
        score: val,
      },
    }));
  };

  const handleToggleTp = (
    studentId: string,
    tpId: string,
    targetList: 'optimal' | 'improvement'
  ) => {
    dirtyStudentIdsRef.current.add(studentId);
    setDrafts((prev) => {
      const current = prev[studentId] || makeEmptyDraft();

      let nextOpt = [...current.optimalTpIds];
      let nextImp = [...current.improvementTpIds];

      if (targetList === 'optimal') {
        if (nextOpt.includes(tpId)) {
          nextOpt = nextOpt.filter((id) => id !== tpId);
        } else {
          nextOpt.push(tpId);
          nextImp = nextImp.filter((id) => id !== tpId);
        }
      } else {
        if (nextImp.includes(tpId)) {
          nextImp = nextImp.filter((id) => id !== tpId);
        } else {
          nextImp.push(tpId);
          nextOpt = nextOpt.filter((id) => id !== tpId);
        }
      }

      const optTexts = nextOpt
        .map((id) => tpTextById.get(id) || '')
        .filter(Boolean);
      const impTexts = nextImp
        .map((id) => tpTextById.get(id) || '')
        .filter(Boolean);

      const composed = composeRaporCompetenceDescription(optTexts, impTexts);

      return {
        ...prev,
        [studentId]: {
          ...current,
          optimalTpIds: nextOpt,
          improvementTpIds: nextImp,
          description: composed,
        },
      };
    });
  };

  const handleDescriptionChange = (studentId: string, val: string) => {
    dirtyStudentIdsRef.current.add(studentId);
    setDrafts((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || makeEmptyDraft()),
        description: val,
      },
    }));
  };

  const handleDownloadTemplate = () => {
    if (students.length === 0) {
      showToast('Belum ada siswa pada kelas ini untuk dibuatkan format Excel.', 'info');
      return;
    }
    const filename = downloadRaporGradesTemplateExcel({
      schoolName: settings.schoolName,
      className: activeClass,
      subjectName: selectedSubject,
      academicYear,
      semester,
      kkm,
      students,
      draftsByStudent: drafts,
    });
    showToast(`Format Excel diunduh: ${filename}`, 'success');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const { rows } = parseRaporGradesExcelBuffer(buffer, file.name);

      const matchStudent = buildStudentLookup(students);
      const updatesByStudentId: Record<string, Partial<GradeRowDraft>> = {};
      const invalidScoreEntries: ImportDiagnosticSummary['invalidScoreEntries'] = [];
      const unmatchedEntries: ImportDiagnosticSummary['unmatchedEntries'] = [];
      let matchedCount = 0;
      let scoreImportedCount = 0;

      rows.forEach((row) => {
        const matched = matchStudent(row);
        if (!matched) {
          unmatchedEntries.push({ rowNumber: row.rowNumber, name: row.name });
          return;
        }
        matchedCount++;

        if (row.scoreInvalid) {
          invalidScoreEntries.push({
            rowNumber: row.rowNumber,
            name: matched.name,
            rawValue: row.rawScoreText,
          });
        } else if (row.score !== null) {
          scoreImportedCount++;
        }

        const patch: Partial<GradeRowDraft> = {};
        if (!row.scoreInvalid && row.score !== null) {
          patch.score = String(row.score);
        }
        if (row.description) {
          patch.description = row.description;
        }
        updatesByStudentId[matched.id] = patch;
        dirtyStudentIdsRef.current.add(matched.id);
      });

      if (matchedCount > 0) {
        setDrafts((prev) => {
          const next = { ...prev };
          Object.entries(updatesByStudentId).forEach(([studentId, patch]) => {
            const cur = next[studentId] || makeEmptyDraft();
            next[studentId] = {
              ...cur,
              score: patch.score !== undefined ? patch.score : cur.score,
              description: patch.description !== undefined ? patch.description : cur.description,
            };
          });
          return next;
        });
      }

      setImportSummary({
        fileName: file.name,
        matchedCount,
        scoreImportedCount,
        invalidScoreEntries,
        unmatchedEntries,
      });

      if (matchedCount === 0) {
        showToast(
          'Tidak ada nama/NISN siswa pada file Excel yang cocok dengan daftar siswa kelas ini.',
          'error'
        );
      } else if (invalidScoreEntries.length > 0 || unmatchedEntries.length > 0) {
        showToast(
          `Impor selesai: ${matchedCount} siswa cocok (${scoreImportedCount} nilai terbaca), namun ada ${invalidScoreEntries.length} nilai tidak valid & ${unmatchedEntries.length} baris tidak cocok. Periksa ringkasan impor.`,
          'info'
        );
      } else {
        showToast(
          `Berhasil mengimpor ${scoreImportedCount} nilai siswa. Periksa kembali lalu klik Simpan Data.`,
          'success'
        );
      }
    } catch (err) {
      showToast(formatAppErrorMessage(err, 'Gagal membaca file Excel.'), 'error');
    }
  };

  const handleSaveAll = async () => {
    if (students.length === 0) {
      showToast('Tidak ada daftar siswa di kelas ini.', 'info');
      return;
    }

    const entriesToSave = [];
    let unchangedSavedCount = 0;
    for (const stu of students) {
      const d = drafts[stu.id];
      if (!d) continue;
      const trimmedScore = d.score.trim();
      const hasAnyOtherContent =
        d.optimalTpIds.length > 0 ||
        d.improvementTpIds.length > 0 ||
        d.description.trim() !== '';

      if (trimmedScore === '' && !hasAnyOtherContent) continue;

      if (trimmedScore === '' && hasAnyOtherContent) {
        showToast(
          `Nilai Rapor untuk ${stu.name} belum diisi (masukkan angka 0–100 sebelum menyimpan).`,
          'error'
        );
        return;
      }

      const parsedScore = parseDraftScore(trimmedScore);
      if (parsedScore === null || !Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 100) {
        showToast(
          `Nilai Rapor untuk ${stu.name} harus berupa angka 0–100.`,
          'error'
        );
        return;
      }

      const expectedDocId = buildRaporGradeDocId(
        academicYear,
        semester,
        activeClass,
        selectedSubject,
        stu.id
      );
      const existingRecord = savedByStudentId[stu.id] || savedByDocId[expectedDocId];
      const normalizedScore = Math.max(0, Math.min(100, Math.round(parsedScore)));
      const optSet = new Set(d.optimalTpIds);
      const cleanImpIds = d.improvementTpIds.filter((id) => !optSet.has(id));
      const cleanDescription = d.description.trim().slice(0, 2000);
      const cleanStudentName = (stu.name || 'Siswa').trim().slice(0, 120) || 'Siswa';
      const cleanNis = (stu.nis || '-').trim().slice(0, 30) || '-';
      const cleanNisn = (stu.nisn || '-').trim().slice(0, 30) || '-';

      if (existingRecord) {
        const sameArray = (a: string[] = [], b: string[] = []) =>
          a.length === b.length && a.every((val, idx) => val === b[idx]);
        const isUnchanged =
          existingRecord.className === activeClass &&
          existingRecord.fase === activeFase &&
          existingRecord.studentName === cleanStudentName &&
          existingRecord.nis === cleanNis &&
          existingRecord.nisn === cleanNisn &&
          existingRecord.score === normalizedScore &&
          sameArray(existingRecord.optimalTpIds || [], d.optimalTpIds) &&
          sameArray(existingRecord.improvementTpIds || [], cleanImpIds) &&
          (existingRecord.description || '') === cleanDescription;

        if (isUnchanged) {
          unchangedSavedCount += 1;
          continue;
        }
      }

      entriesToSave.push({
        student: stu,
        score: parsedScore,
        optimalTpIds: d.optimalTpIds,
        improvementTpIds: cleanImpIds,
        description: cleanDescription,
        existingRecord,
      });
    }

    if (entriesToSave.length === 0) {
      dirtyStudentIdsRef.current.clear();
      setImportSummary(null);
      if (unchangedSavedCount > 0) {
        showToast('Semua nilai rapor siswa sudah tersimpan (tidak ada perubahan).', 'info');
      } else {
        showToast('Isi minimal satu Nilai Rapor siswa terlebih dahulu.', 'error');
      }
      return;
    }

    setIsSaving(true);
    try {
      const savedCount = await saveRaporGradesBatchInFirestore({
        academicYear,
        semester,
        className: activeClass,
        fase: activeFase,
        subjectName: selectedSubject,
        entries: entriesToSave,
        uid,
      });
      dirtyStudentIdsRef.current.clear();
      setImportSummary(null);
      showToast(
        `Berhasil menyimpan ${savedCount} perubahan nilai ${selectedSubject} untuk ${activeClass}.`,
        'success'
      );
    } catch (err) {
      console.error('Save RaporKu grades error:', err);
      showToast(
        formatAppErrorMessage(err, 'Gagal menyimpan nilai rapor. Silakan coba lagi.'),
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const savedGradeIdsForSubject = useMemo(() => {
    const ids = new Set<string>();
    Object.values(savedByStudentId).forEach((g) => ids.add(g.id));
    students.forEach((stu) => {
      const expectedDocId = buildRaporGradeDocId(
        academicYear,
        semester,
        activeClass,
        selectedSubject,
        stu.id
      );
      if (savedByDocId[expectedDocId]) {
        ids.add(expectedDocId);
      }
    });
    return Array.from(ids);
  }, [savedByStudentId, savedByDocId, students, academicYear, semester, activeClass, selectedSubject]);

  const filledDraftCount = useMemo(() => {
    return students.reduce((count, stu) => {
      const d = drafts[stu.id];
      if (!d) return count;
      const hasContent =
        d.score.trim() !== '' ||
        d.optimalTpIds.length > 0 ||
        d.improvementTpIds.length > 0 ||
        d.description.trim() !== '';
      return hasContent ? count + 1 : count;
    }, 0);
  }, [students, drafts]);

  const hasDeletableData = savedGradeIdsForSubject.length > 0 || filledDraftCount > 0;

  const handleRequestDeleteRow = (stu: Student) => {
    const expectedDocId = buildRaporGradeDocId(
      academicYear,
      semester,
      activeClass,
      selectedSubject,
      stu.id
    );
    const existingSaved = savedByStudentId[stu.id] || savedByDocId[expectedDocId];
    const d = drafts[stu.id] || makeEmptyDraft();
    const hasDraftContent =
      d.score.trim() !== '' ||
      d.optimalTpIds.length > 0 ||
      d.improvementTpIds.length > 0 ||
      d.description.trim() !== '';

    if (!existingSaved && !hasDraftContent) return;

    if (!existingSaved) {
      dirtyStudentIdsRef.current.delete(stu.id);
      setDrafts((prev) => ({
        ...prev,
        [stu.id]: makeEmptyDraft(),
      }));
      showToast(`Isian nilai sementara untuk ${stu.name} dibersihkan.`, 'success');
      return;
    }

    setConfirmState({
      open: true,
      title: 'Hapus Nilai Siswa',
      message: (
        <span>
          Hapus nilai <strong>{selectedSubject}</strong> milik{' '}
          <strong>{stu.name}</strong> ({activeClass})? Nilai tersimpan dan isian pada baris ini akan dihapus permanen.
        </span>
      ),
      buttons: [
        {
          label: 'Batal',
          variant: 'secondary',
        },
        {
          label: 'Hapus Nilai',
          variant: 'danger',
          onClick: async () => {
            setDeletingStudentId(stu.id);
            try {
              await deleteRaporGradeInFirestore(existingSaved.id);
              dirtyStudentIdsRef.current.delete(stu.id);
              setDrafts((prev) => ({
                ...prev,
                [stu.id]: makeEmptyDraft(),
              }));
              showToast(`Nilai ${stu.name} berhasil dihapus.`, 'success');
            } catch (err) {
              console.error('Delete student grade in Input Nilai error:', err);
              showToast(
                formatAppErrorMessage(err, 'Gagal menghapus nilai siswa.'),
                'error'
              );
            } finally {
              setDeletingStudentId(null);
            }
          },
        },
      ],
    });
  };

  const handleRequestDeleteAll = () => {
    if (!hasDeletableData) return;
    const savedCount = savedGradeIdsForSubject.length;

    setConfirmState({
      open: true,
      title: 'Hapus Semua Nilai Mapel Ini',
      message:
        savedCount > 0 ? (
          <span>
            Sebanyak <strong>{savedCount} nilai tersimpan</strong> beserta seluruh isian/hasil impor Excel untuk mata pelajaran{' '}
            <strong>{selectedSubject}</strong> di <strong>{activeClass}</strong> akan dihapus. Lanjutkan?
          </span>
        ) : (
          <span>
            Sebanyak <strong>{filledDraftCount} isian/hasil impor nilai sementara</strong> untuk mata pelajaran{' '}
            <strong>{selectedSubject}</strong> di <strong>{activeClass}</strong> akan dibersihkan. Lanjutkan?
          </span>
        ),
      buttons: [
        {
          label: 'Batal',
          variant: 'secondary',
        },
        {
          label: 'Ya, Hapus Semua',
          variant: 'danger',
          onClick: async () => {
            setIsDeletingAll(true);
            try {
              if (savedCount > 0) {
                await deleteRaporGradesBatchInFirestore(savedGradeIdsForSubject);
              }
              dirtyStudentIdsRef.current.clear();
              const cleared: Record<string, GradeRowDraft> = {};
              students.forEach((stu) => {
                cleared[stu.id] = makeEmptyDraft();
              });
              setDrafts(cleared);
              setImportSummary(null);
              showToast(
                savedCount > 0
                  ? `${savedCount} nilai ${selectedSubject} (${activeClass}) berhasil dihapus.`
                  : `Isian nilai sementara ${selectedSubject} (${activeClass}) berhasil dibersihkan.`,
                'success'
              );
            } catch (err) {
              console.error('Delete all grades in Input Nilai error:', err);
              showToast(
                formatAppErrorMessage(err, 'Gagal menghapus nilai mata pelajaran.'),
                'error'
              );
            } finally {
              setIsDeletingAll(false);
            }
          },
        },
      ],
    });
  };

  return (
    <div className="space-y-4">
      {/* Header Control Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-navy-900">
              Input Nilai Rapor &amp; Capaian Kompetensi
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Pilih TP yang tercapai optimal dan perlu peningkatan untuk menyusun deskripsi capaian kompetensi secara otomatis tanpa AI.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Download className="h-4 w-4 text-emerald-600" />
              <span>Download Format Nilai</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={isSaving || isDeletingAll}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              <Upload className="h-4 w-4 text-sky-600" />
              <span>Impor Nilai</span>
            </button>

            <button
              type="button"
              disabled={!hasDeletableData || isSaving || isDeletingAll || deletingStudentId !== null}
              onClick={handleRequestDeleteAll}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isDeletingAll ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              <span>{isDeletingAll ? 'Menghapus...' : 'Hapus Nilai'}</span>
            </button>

            <button
              type="button"
              disabled={isSaving || isDeletingAll || deletingStudentId !== null}
              onClick={handleSaveAll}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Data'}</span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="rapor-nilai-kelas"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Kelas Aktif
            </label>
            {isClassLocked ? (
              <div className="flex h-10 items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-navy-900">
                <span>{activeClass}</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <Lock className="h-3.5 w-3.5" />
                  Kelas Anda
                </span>
              </div>
            ) : (
              <select
                id="rapor-nilai-kelas"
                value={activeClass}
                onChange={(e) => onClassChange(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
              >
                {availableClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label
              htmlFor="rapor-nilai-mapel"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Pilih Mata Pelajaran ({activeFase})
            </label>
            <select
              id="rapor-nilai-mapel"
              value={selectedSubject}
              onChange={(e) => onSubjectChange(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
            >
              {subjectOptions.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">
              Informasi KKM &amp; Tujuan Pembelajaran
            </span>
            <div className="flex h-10 items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs">
              <span className="font-semibold text-navy-900 tabular-nums">
                KKM: {kkm}
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-medium text-slate-700 tabular-nums">
                {tpItems.length} TP tersedia
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-medium text-slate-700 tabular-nums">
                {students.length} siswa
              </span>
            </div>
          </div>
        </div>

        {tpItems.length === 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Belum ada Tujuan Pembelajaran (TP) yang tersimpan untuk{' '}
                <strong>{selectedSubject}</strong> ({activeTingkat} / {activeFase}, Semester {semester}). Anda tetap bisa mengisi Nilai &amp; Deskripsi manual atau atur TP terlebih dahulu.
              </span>
            </div>
            <button
              type="button"
              onClick={onGoToTpKkm}
              className="font-semibold text-navy-900 underline underline-offset-2 hover:text-navy-700"
            >
              Buka Input TP &amp; KKM
            </button>
          </div>
        )}

        {importSummary && (
          <div
            className={`mt-4 rounded-lg border px-4 py-3 text-xs ${
              importSummary.invalidScoreEntries.length > 0 ||
              importSummary.unmatchedEntries.length > 0 ||
              importSummary.matchedCount === 0
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                {importSummary.invalidScoreEntries.length > 0 ||
                importSummary.unmatchedEntries.length > 0 ||
                importSummary.matchedCount === 0 ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                )}
                <div className="space-y-1">
                  <p className="font-semibold">
                    Hasil Impor &ldquo;{importSummary.fileName}&rdquo;: {importSummary.matchedCount} siswa cocok, {importSummary.scoreImportedCount} nilai terbaca.
                    {importSummary.matchedCount > 0 && ' Jangan lupa klik tombol Simpan Data.'}
                  </p>
                  {importSummary.invalidScoreEntries.length > 0 && (
                    <p className="text-[11px] text-rose-800">
                      Nilai tidak valid (diabaikan):{' '}
                      {importSummary.invalidScoreEntries
                        .slice(0, 5)
                        .map((item) => `Baris ${item.rowNumber} ${item.name} ("${item.rawValue}")`)
                        .join('; ')}
                      {importSummary.invalidScoreEntries.length > 5 &&
                        ` (+${importSummary.invalidScoreEntries.length - 5} lainnya)`}
                    </p>
                  )}
                  {importSummary.unmatchedEntries.length > 0 && (
                    <p className="text-[11px] text-amber-900">
                      Siswa tidak ditemukan di {activeClass}:{' '}
                      {importSummary.unmatchedEntries
                        .slice(0, 5)
                        .map((item) => `Baris ${item.rowNumber} ${item.name}`)
                        .join('; ')}
                      {importSummary.unmatchedEntries.length > 5 &&
                        ` (+${importSummary.unmatchedEntries.length - 5} lainnya)`}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setImportSummary(null)}
                className="rounded p-1 text-slate-500 hover:bg-black/5 hover:text-slate-700"
                title="Tutup ringkasan impor"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Assessment Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        {students.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada data siswa pada kelas <strong>{activeClass}</strong>. Tambahkan siswa melalui menu Data Siswa atau Buku Induk Siswa.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="w-12 px-3 py-3 text-center">No</th>
                  <th className="w-48 px-3 py-3 text-left">Nama Siswa</th>
                  <th className="w-32 px-3 py-3 text-left">NISN / NIS</th>
                  <th className="w-28 px-3 py-3 text-center">Nilai Rapor</th>
                  <th className="w-44 px-3 py-3 text-left">
                    TP yang Diukur &amp; Tercapai Optimal
                  </th>
                  <th className="w-44 px-3 py-3 text-left">
                    TP yang Diukur &amp; Perlu Peningkatan
                  </th>
                  <th className="min-w-[260px] px-3 py-3 text-left">
                    Deskripsi Capaian Kompetensi
                  </th>
                  <th className="w-24 px-3 py-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {students.map((stu, idx) => {
                  const draft = drafts[stu.id] || makeEmptyDraft();
                  const numScore = parseDraftScore(draft.score);
                  const isInvalidScore =
                    draft.score.trim() !== '' &&
                    (numScore === null || !Number.isFinite(numScore) || numScore < 0 || numScore > 100);
                  const belowKkm =
                    numScore !== null && Number.isFinite(numScore) && numScore >= 0 && numScore < kkm;
                  const expectedDocId = buildRaporGradeDocId(
                    academicYear,
                    semester,
                    activeClass,
                    selectedSubject,
                    stu.id
                  );
                  const existingSaved = savedByStudentId[stu.id] || savedByDocId[expectedDocId];
                  const hasDraftContent =
                    draft.score.trim() !== '' ||
                    draft.optimalTpIds.length > 0 ||
                    draft.improvementTpIds.length > 0 ||
                    draft.description.trim() !== '';
                  const canDeleteRow = Boolean(existingSaved) || hasDraftContent;
                  const isRowDeleting = deletingStudentId === stu.id;

                  return (
                    <tr key={stu.id} className="align-top hover:bg-slate-50/60">
                      <td className="px-3 py-3 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">{stu.name}</p>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs tabular-nums text-slate-600">
                        <div>{stu.nisn || '-'}</div>
                        <div className="text-[11px] text-slate-400">NIS: {stu.nis || '-'}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={draft.score}
                          onChange={(e) => handleScoreChange(stu.id, e.target.value)}
                          placeholder="0-100"
                          aria-label={`Nilai Rapor ${stu.name}`}
                          className={`h-10 w-full rounded-lg border px-2.5 text-center font-mono text-sm font-bold tabular-nums focus:outline-none ${
                            isInvalidScore || belowKkm
                              ? 'border-rose-300 bg-rose-50/50 text-rose-700 focus:border-rose-500'
                              : 'border-slate-300 bg-white text-navy-900 focus:border-navy-900'
                          }`}
                        />
                        {isInvalidScore ? (
                          <p className="mt-1 text-center text-[11px] font-semibold text-rose-600">
                            Harus 0–100
                          </p>
                        ) : (
                          numScore !== null &&
                          Number.isFinite(numScore) && (
                            <p
                              className={`mt-1 text-center text-[11px] font-semibold ${
                                belowKkm ? 'text-rose-600' : 'text-emerald-600'
                              }`}
                            >
                              {belowKkm ? `< KKM (${kkm})` : `Tuntas`}
                            </p>
                          )
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {tpItems.length === 0 ? (
                          <span className="text-xs text-slate-400">Belum ada TP</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {tpItems.map((tp, tpIdx) => {
                              const checked = draft.optimalTpIds.includes(tp.id);
                              return (
                                <label
                                  key={tp.id}
                                  title={`TP ${tpIdx + 1}: ${tp.description}`}
                                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold transition-colors ${
                                    checked
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => handleToggleTp(stu.id, tp.id, 'optimal')}
                                    className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                  />
                                  <span className="font-mono whitespace-nowrap">TP {tpIdx + 1}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {tpItems.length === 0 ? (
                          <span className="text-xs text-slate-400">Belum ada TP</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {tpItems.map((tp, tpIdx) => {
                              const checked = draft.improvementTpIds.includes(tp.id);
                              return (
                                <label
                                  key={tp.id}
                                  title={`TP ${tpIdx + 1}: ${tp.description}`}
                                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold transition-colors ${
                                    checked
                                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      handleToggleTp(stu.id, tp.id, 'improvement')
                                    }
                                    className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                                  />
                                  <span className="font-mono whitespace-nowrap">TP {tpIdx + 1}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <textarea
                          rows={4}
                          maxLength={2000}
                          value={draft.description}
                          onChange={(e) => handleDescriptionChange(stu.id, e.target.value)}
                          placeholder="Otomatis terisi saat TP dipilih, atau tulis/sesuaikan secara manual..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs leading-relaxed text-slate-800 focus:border-navy-900 focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-3 text-center">
                        <button
                          type="button"
                          disabled={
                            !canDeleteRow ||
                            isSaving ||
                            isDeletingAll ||
                            (deletingStudentId !== null && !isRowDeleting) ||
                            isRowDeleting
                          }
                          onClick={() => handleRequestDeleteRow(stu)}
                          title={
                            existingSaved
                              ? `Hapus nilai tersimpan & isian ${stu.name}`
                              : hasDraftContent
                                ? `Bersihkan isian sementara ${stu.name}`
                                : `Belum ada nilai untuk ${stu.name}`
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-300 disabled:hover:bg-white"
                        >
                          {isRowDeleting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          <span>Hapus</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        buttons={confirmState.buttons}
        onClose={() => setConfirmState((p) => ({ ...p, open: false }))}
      />
    </div>
  );
};
