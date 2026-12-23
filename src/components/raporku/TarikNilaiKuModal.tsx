import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  CheckCircle2,
  DatabaseZap,
  Layers,
  Loader2,
  Save,
  X,
} from 'lucide-react';
import {
  formatNilaiKuScore,
  type ClassName,
  type NilaiKuConfig,
  type NilaiKuGradeRecord,
  type RaporFase,
  type RaporGradeRecord,
  type RaporTpConfig,
  type Student,
} from '../../types';
import {
  buildNilaiKuPullSummaries,
  getEligibleRowsForPull,
  type NilaiKuMatchedStudentRow,
  type NilaiKuOverwriteMode,
  type NilaiKuSubjectSummary,
} from '../../utils/nilaiKuSync';
import { saveRaporGradesBatchInFirestore } from '../../services/firestoreService';
import { formatAppErrorMessage } from '../../utils/errorFormatter';
import { useToast } from '../Toast';

interface TarikNilaiKuModalProps {
  open: boolean;
  onClose: () => void;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  activeClass: ClassName;
  activeFase: RaporFase;
  activeTingkat: string;
  selectedSubject: string;
  subjectOptions: string[];
  students: Student[];
  nilaiKuConfigs: NilaiKuConfig[];
  nilaiKuGrades: NilaiKuGradeRecord[];
  raporGrades: RaporGradeRecord[];
  tpConfigs: RaporTpConfig[];
  uid: string;
  /** Draft score map currently in the RaporInputNilaiTab for selectedSubject */
  currentSubjectDraftScores: Record<string, string>;
  /** Apply single-subject scores into the editable Input Nilai table without saving yet */
  onApplyCurrentSubjectDrafts: (rows: NilaiKuMatchedStudentRow[]) => void;
  /** Notify parent after direct Firestore save so dirty refs / summaries stay clean */
  onSavedDirectly: (info: {
    scope: 'single' | 'all';
    subjectNames: string[];
    savedStudentIdsForCurrentSubject: string[];
    totalSaved: number;
  }) => void;
}

export const TarikNilaiKuModal: React.FC<TarikNilaiKuModalProps> = ({
  open,
  onClose,
  academicYear,
  semester,
  activeClass,
  activeFase,
  activeTingkat,
  selectedSubject,
  subjectOptions,
  students,
  nilaiKuConfigs,
  nilaiKuGrades,
  raporGrades,
  tpConfigs,
  uid,
  currentSubjectDraftScores,
  onApplyCurrentSubjectDrafts,
  onSavedDirectly,
}) => {
  const { showToast } = useToast();

  const [pullScope, setPullScope] = useState<'single' | 'all'>('single');
  const [overwriteMode, setOverwriteMode] = useState<NilaiKuOverwriteMode>('skip-existing');
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [selectedSubjectNames, setSelectedSubjectNames] = useState<Set<string>>(new Set());
  const [isSaving, setIsSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<string>('');

  const summaries = useMemo<NilaiKuSubjectSummary[]>(() => {
    if (!open) return [];
    return buildNilaiKuPullSummaries({
      academicYear,
      semester,
      className: activeClass,
      fase: activeFase,
      tingkat: activeTingkat,
      students,
      subjectOptions,
      nilaiKuConfigs,
      nilaiKuGrades,
      raporGrades,
      tpConfigs,
    });
  }, [
    open,
    academicYear,
    semester,
    activeClass,
    activeFase,
    activeTingkat,
    students,
    subjectOptions,
    nilaiKuConfigs,
    nilaiKuGrades,
    raporGrades,
    tpConfigs,
  ]);

  const currentSubjectSummary = useMemo(() => {
    const target = selectedSubject.trim().toLowerCase();
    return summaries.find((s) => s.subjectName.trim().toLowerCase() === target) || null;
  }, [summaries, selectedSubject]);

  // Initialize selections only when modal opens or active context/overwrite mode changes
  useEffect(() => {
    if (!open) return;
    setSaveProgress('');
    if (currentSubjectSummary) {
      const eligibleIds = currentSubjectSummary.rows
        .filter((row) => {
          const hasDraftOrSaved =
            Boolean(row.existingRaporGrade) ||
            Boolean((currentSubjectDraftScores[row.student.id] || '').trim());
          if (!hasDraftOrSaved) return true;
          return overwriteMode === 'overwrite' && !row.isSameScore;
        })
        .map((r) => r.student.id);
      setSelectedStudentIds(new Set(eligibleIds));
    } else {
      setSelectedStudentIds(new Set());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, academicYear, semester, activeClass, selectedSubject, overwriteMode]);

  useEffect(() => {
    if (!open) return;
    const allWithAction = summaries
      .filter((s) => getEligibleRowsForPull(s.rows, overwriteMode).length > 0)
      .map((s) => s.subjectName);
    setSelectedSubjectNames(new Set(allWithAction));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, academicYear, semester, activeClass, overwriteMode]);

  // Also check if NilaiKu has data in other classes/semesters when active scope is empty
  const otherScopeCount = useMemo(() => {
    if (!open || summaries.length > 0) return 0;
    return nilaiKuGrades.filter((g) => g.finalScore !== null || g.sasScore !== null || (g.formativeScores || []).length > 0 || (g.summativeUnitScores || []).length > 0).length;
  }, [open, summaries.length, nilaiKuGrades]);

  if (!open) return null;

  const singleSelectedRows = currentSubjectSummary
    ? currentSubjectSummary.rows.filter((r) => selectedStudentIds.has(r.student.id))
    : [];

  const allSelectedSummaries = summaries.filter((s) =>
    selectedSubjectNames.has(s.subjectName)
  );
  const totalAllEligibleWrites = allSelectedSummaries.reduce(
    (sum, s) => sum + getEligibleRowsForPull(s.rows, overwriteMode).length,
    0
  );

  const toggleStudent = (studentId: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const toggleAllStudents = () => {
    if (!currentSubjectSummary) return;
    if (selectedStudentIds.size === currentSubjectSummary.rows.length) {
      setSelectedStudentIds(new Set());
    } else {
      setSelectedStudentIds(new Set(currentSubjectSummary.rows.map((r) => r.student.id)));
    }
  };

  const toggleSubject = (subjectName: string) => {
    setSelectedSubjectNames((prev) => {
      const next = new Set(prev);
      if (next.has(subjectName)) next.delete(subjectName);
      else next.add(subjectName);
      return next;
    });
  };

  const toggleAllSubjects = () => {
    if (selectedSubjectNames.size === summaries.length) {
      setSelectedSubjectNames(new Set());
    } else {
      setSelectedSubjectNames(new Set(summaries.map((s) => s.subjectName)));
    }
  };

  const handleApplyToDrafts = () => {
    if (singleSelectedRows.length === 0) {
      showToast('Pilih minimal satu siswa untuk dimasukkan ke tabel Input Nilai.', 'info');
      return;
    }
    onApplyCurrentSubjectDrafts(singleSelectedRows);
    onClose();
  };

  const handleSaveSingleDirectly = async () => {
    if (!currentSubjectSummary || singleSelectedRows.length === 0) {
      showToast('Pilih minimal satu siswa terlebih dahulu.', 'info');
      return;
    }
    const entries = singleSelectedRows
      .filter((row) => !(row.existingRaporGrade && row.isSameScore))
      .map((row) => ({
        student: row.student,
        score: row.roundedScore,
        optimalTpIds: row.existingRaporGrade?.optimalTpIds || [],
        improvementTpIds: row.existingRaporGrade?.improvementTpIds || [],
        description: row.existingRaporGrade?.description || '',
        existingRecord: row.existingRaporGrade,
      }));

    if (entries.length === 0) {
      showToast('Semua nilai siswa yang dipilih sudah sama dengan NilaiKu.', 'info');
      onClose();
      return;
    }

    setIsSaving(true);
    setSaveProgress(`Menyimpan ${entries.length} nilai ${currentSubjectSummary.subjectName}...`);
    try {
      const savedCount = await saveRaporGradesBatchInFirestore({
        academicYear,
        semester,
        className: activeClass,
        fase: activeFase,
        subjectName: currentSubjectSummary.subjectName,
        entries,
        uid,
      });
      onSavedDirectly({
        scope: 'single',
        subjectNames: [currentSubjectSummary.subjectName],
        savedStudentIdsForCurrentSubject: entries.map((e) => e.student.id),
        totalSaved: savedCount,
      });
      showToast(
        `Berhasil menarik & menyimpan ${savedCount} nilai akhir ${currentSubjectSummary.subjectName} dari NilaiKu.`,
        'success'
      );
      onClose();
    } catch (err) {
      showToast(
        formatAppErrorMessage(err, 'Gagal menyimpan nilai tarikan dari NilaiKu.'),
        'error'
      );
    } finally {
      setIsSaving(false);
      setSaveProgress('');
    }
  };

  const handleSaveAllSubjects = async () => {
    const plan = allSelectedSummaries
      .map((summary) => ({
        summary,
        rows: getEligibleRowsForPull(summary.rows, overwriteMode),
      }))
      .filter((item) => item.rows.length > 0);

    if (plan.length === 0) {
      showToast(
        overwriteMode === 'skip-existing'
          ? 'Semua nilai mapel yang dipilih sudah terisi di RaporKu. Aktifkan opsi Timpa jika ingin memperbarui.'
          : 'Tidak ada perubahan nilai baru untuk disimpan.',
        'info'
      );
      return;
    }

    setIsSaving(true);
    let totalSaved = 0;
    const savedSubjectNames: string[] = [];
    const savedIdsForCurrentSubject: string[] = [];
    const currentSubjKey = selectedSubject.trim().toLowerCase();

    try {
      for (let i = 0; i < plan.length; i++) {
        const { summary, rows } = plan[i];
        setSaveProgress(
          `Menyimpan ${i + 1}/${plan.length}: ${summary.subjectName} (${rows.length} siswa)...`
        );
        const entries = rows.map((row) => ({
          student: row.student,
          score: row.roundedScore,
          optimalTpIds: row.existingRaporGrade?.optimalTpIds || [],
          improvementTpIds: row.existingRaporGrade?.improvementTpIds || [],
          description: row.existingRaporGrade?.description || '',
          existingRecord: row.existingRaporGrade,
        }));

        const savedCount = await saveRaporGradesBatchInFirestore({
          academicYear,
          semester,
          className: activeClass,
          fase: activeFase,
          subjectName: summary.subjectName,
          entries,
          uid,
        });
        totalSaved += savedCount;
        savedSubjectNames.push(summary.subjectName);
        if (summary.subjectName.trim().toLowerCase() === currentSubjKey) {
          savedIdsForCurrentSubject.push(...entries.map((e) => e.student.id));
        }
      }

      onSavedDirectly({
        scope: 'all',
        subjectNames: savedSubjectNames,
        savedStudentIdsForCurrentSubject: savedIdsForCurrentSubject,
        totalSaved,
      });
      showToast(
        `Berhasil menarik & menyimpan ${totalSaved} nilai dari ${savedSubjectNames.length} mata pelajaran NilaiKu ke RaporKu.`,
        'success'
      );
      onClose();
    } catch (err) {
      showToast(
        formatAppErrorMessage(
          err,
          savedSubjectNames.length > 0
            ? `Sebagian tersimpan (${savedSubjectNames.length} mapel), namun terjadi kendala pada mapel berikutnya.`
            : 'Gagal menarik & menyimpan nilai dari NilaiKu.'
        ),
        'error'
      );
    } finally {
      setIsSaving(false);
      setSaveProgress('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-5 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tarik-nilaiku-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-emerald-200/80 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 bg-[linear-gradient(132deg,#0B2D48_0%,#155E8E_52%,#059669_100%)] px-5 py-4 text-white">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15">
              <DatabaseZap className="h-5 w-5 text-emerald-100" />
            </div>
            <div className="min-w-0">
              <h3 id="tarik-nilaiku-title" className="text-base font-bold text-white">
                Tarik Nilai Akhir dari NilaiKu
              </h3>
              <p className="mt-0.5 text-xs text-emerald-100/95">
                {activeClass} ({activeFase}) · Semester {semester} · TA {academicYear}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/15 hover:text-white disabled:opacity-50"
            aria-label="Tutup jendela Tarik dari NilaiKu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scope Toggle & Overwrite Controls */}
        <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setPullScope('single')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                  pullScope === 'single'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
                <span>Mapel Ini ({selectedSubject})</span>
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setPullScope('all')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                  pullScope === 'all'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Semua Mapel ({summaries.length})</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-600">Jika nilai sudah ada:</span>
              <select
                aria-label="Aturan penimpaan nilai yang sudah ada"
                disabled={isSaving}
                value={overwriteMode}
                onChange={(e) => setOverwriteMode(e.target.value as NilaiKuOverwriteMode)}
                className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-emerald-600 focus:outline-none"
              >
                <option value="skip-existing">Lewati yang sudah terisi (Aman)</option>
                <option value="overwrite">Timpa skor (TP &amp; deskripsi tetap aman)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {summaries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
              <AlertCircle className="h-9 w-9 text-amber-500" />
              <p className="mt-2.5 text-sm font-bold text-slate-800">
                Belum ada nilai akhir di NilaiKu untuk {activeClass} (Semester {semester}, TA {academicYear}).
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Silakan isi dan simpan nilai terlebih dahulu pada menu <strong>NilaiKu</strong> untuk kelas dan semester yang sama agar dapat ditarik ke RaporKu.
                {otherScopeCount > 0 &&
                  ` (Terdeteksi ${otherScopeCount} catatan nilai di kelas/semester/tahun ajaran lain.)`}
              </p>
            </div>
          ) : pullScope === 'single' ? (
            <div className="space-y-4">
              {!currentSubjectSummary ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  <p className="font-semibold">
                    Belum ada nilai akhir di NilaiKu untuk mata pelajaran <strong>{selectedSubject}</strong> di {activeClass}.
                  </p>
                  <p className="mt-1">
                    Tersedia <strong>{summaries.length} mata pelajaran</strong> lain yang sudah berisi nilai di NilaiKu. Beralih ke tab{' '}
                    <button
                      type="button"
                      onClick={() => setPullScope('all')}
                      className="font-bold text-emerald-800 underline underline-offset-2"
                    >
                      Semua Mapel ({summaries.length})
                    </button>{' '}
                    untuk menarik semuanya sekaligus.
                  </p>
                </div>
              ) : (
                <>
                  {/* Compact summary line */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-4 py-2.5 text-xs text-emerald-950">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                      <span>
                        Ditemukan di NilaiKu:{' '}
                        <strong>{currentSubjectSummary.rows.length}</strong> / {students.length} siswa
                      </span>
                      <span className="text-emerald-300">·</span>
                      <span>
                        Baru: <strong>{currentSubjectSummary.newCount}</strong>
                      </span>
                      <span className="text-emerald-300">·</span>
                      <span>
                        Berubah: <strong>{currentSubjectSummary.updateDiffCount}</strong>
                      </span>
                      <span className="text-emerald-300">·</span>
                      <span>
                        Dipilih: <strong className="text-emerald-800">{singleSelectedRows.length}</strong> siswa
                      </span>
                    </div>
                    <span className="text-[11px] text-emerald-800">
                      Desimal dibulatkan ke bilangan bulat standar Rapor
                    </span>
                  </div>

                  {/* Student Preview Table */}
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[680px] border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                          <th className="w-10 px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={
                                currentSubjectSummary.rows.length > 0 &&
                                selectedStudentIds.size === currentSubjectSummary.rows.length
                              }
                              onChange={toggleAllStudents}
                              aria-label="Pilih semua siswa"
                              className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                            />
                          </th>
                          <th className="px-3 py-2.5 text-left">Nama Siswa</th>
                          <th className="w-24 px-2 py-2.5 text-center">Rata² F</th>
                          <th className="w-24 px-2 py-2.5 text-center">Rata² LM</th>
                          <th className="w-20 px-2 py-2.5 text-center">SAS</th>
                          <th className="w-28 px-2 py-2.5 text-center">Nilai Akhir</th>
                          <th className="w-28 px-2 py-2.5 text-center">Di RaporKu</th>
                          <th className="w-32 px-3 py-2.5 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {currentSubjectSummary.rows.map((row) => {
                          const checked = selectedStudentIds.has(row.student.id);
                          const hasDraft = Boolean((currentSubjectDraftScores[row.student.id] || '').trim());
                          const hasDiffDecimal = row.rawFinalScore !== row.roundedScore;
                          return (
                            <tr
                              key={row.student.id}
                              className={`transition-colors hover:bg-slate-50/80 ${
                                checked ? 'bg-emerald-50/25' : ''
                              }`}
                            >
                              <td className="px-3 py-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleStudent(row.student.id)}
                                  aria-label={`Pilih ${row.student.name}`}
                                  className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                />
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-slate-900">
                                {row.student.name}
                              </td>
                              <td className="px-2 py-2.5 text-center font-mono tabular-nums text-slate-600">
                                {formatNilaiKuScore(row.avgFormative)}
                              </td>
                              <td className="px-2 py-2.5 text-center font-mono tabular-nums text-slate-600">
                                {formatNilaiKuScore(row.avgSummativeLm)}
                              </td>
                              <td className="px-2 py-2.5 text-center font-mono tabular-nums text-slate-600">
                                {formatNilaiKuScore(row.sasScore)}
                              </td>
                              <td className="px-2 py-2.5 text-center font-mono font-bold tabular-nums text-emerald-800">
                                {formatNilaiKuScore(row.rawFinalScore)}
                                {hasDiffDecimal && (
                                  <span className="ml-1 text-[10px] font-semibold text-slate-500">
                                    → {row.roundedScore}
                                  </span>
                                )}
                              </td>
                              <td className="px-2 py-2.5 text-center font-mono tabular-nums text-slate-700">
                                {row.existingScore !== null
                                  ? row.existingScore
                                  : hasDraft
                                  ? `${currentSubjectDraftScores[row.student.id]} (draf)`
                                  : '-'}
                              </td>
                              <td className="px-3 py-2.5 text-center">
                                {!row.existingRaporGrade && !hasDraft ? (
                                  <span className="inline-flex rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                    Baru
                                  </span>
                                ) : row.isSameScore ? (
                                  <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                    <CheckCircle2 className="h-3 w-3" />
                                    Sama
                                  </span>
                                ) : (
                                  <span className="inline-flex rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                    {overwriteMode === 'overwrite' ? 'Akan Timpa' : 'Sudah Ada'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-4 py-2.5 text-xs text-emerald-950">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                  <span>
                    Mapel siap dari NilaiKu: <strong>{summaries.length}</strong> mapel
                  </span>
                  <span className="text-emerald-300">·</span>
                  <span>
                    Dipilih: <strong>{allSelectedSummaries.length}</strong> mapel
                  </span>
                  <span className="text-emerald-300">·</span>
                  <span>
                    Total nilai akan ditulis:{' '}
                    <strong className="text-emerald-800">{totalAllEligibleWrites}</strong> baris
                  </span>
                </div>
                <span className="text-[11px] text-emerald-800">
                  TP &amp; deskripsi yang sudah ada tidak dihapus
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[640px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="w-10 px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={
                            summaries.length > 0 &&
                            selectedSubjectNames.size === summaries.length
                          }
                          onChange={toggleAllSubjects}
                          aria-label="Pilih semua mata pelajaran"
                          className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                      </th>
                      <th className="px-3 py-2.5 text-left">Mata Pelajaran</th>
                      <th className="w-28 px-2 py-2.5 text-center">Di NilaiKu</th>
                      <th className="w-28 px-2 py-2.5 text-center">Di RaporKu</th>
                      <th className="w-24 px-2 py-2.5 text-center">Baru</th>
                      <th className="w-24 px-2 py-2.5 text-center">Berubah</th>
                      <th className="w-28 px-3 py-2.5 text-center">Akan Ditarik</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summaries.map((summary) => {
                      const checked = selectedSubjectNames.has(summary.subjectName);
                      const eligibleCount = getEligibleRowsForPull(
                        summary.rows,
                        overwriteMode
                      ).length;
                      return (
                        <tr
                          key={summary.subjectName}
                          className={`transition-colors hover:bg-slate-50/80 ${
                            checked ? 'bg-emerald-50/25' : ''
                          }`}
                        >
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSubject(summary.subjectName)}
                              aria-label={`Pilih mapel ${summary.subjectName}`}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-slate-900">
                              {summary.subjectName}
                            </p>
                            {!summary.isStandardRaporSubject && (
                              <p className="text-[10px] text-amber-700">
                                Mapel tambahan dari NilaiKu (akan ikut tampil di RaporKu)
                              </p>
                            )}
                          </td>
                          <td className="px-2 py-2.5 text-center font-mono tabular-nums text-slate-700">
                            {summary.rows.length} / {summary.totalClassStudents}
                          </td>
                          <td className="px-2 py-2.5 text-center font-mono tabular-nums text-slate-700">
                            {summary.existingRaporCount}
                          </td>
                          <td className="px-2 py-2.5 text-center font-mono font-semibold tabular-nums text-emerald-700">
                            {summary.newCount}
                          </td>
                          <td className="px-2 py-2.5 text-center font-mono font-semibold tabular-nums text-amber-700">
                            {summary.updateDiffCount}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              className={`inline-flex rounded px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                                eligibleCount > 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {eligibleCount} siswa
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-3.5">
          <div className="min-w-0 text-xs text-slate-600">
            {isSaving && saveProgress ? (
              <span className="inline-flex items-center gap-2 font-semibold text-emerald-800">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{saveProgress}</span>
              </span>
            ) : (
              <span>
                Data diambil langsung dari <strong>NilaiKu</strong> tanpa mengubah sumber aslinya.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              Tutup
            </button>

            {summaries.length > 0 && pullScope === 'single' && currentSubjectSummary && (
              <>
                <button
                  type="button"
                  disabled={isSaving || singleSelectedRows.length === 0}
                  onClick={handleApplyToDrafts}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                  <span>Terapkan ke Tabel ({singleSelectedRows.length})</span>
                </button>
                <button
                  type="button"
                  disabled={isSaving || singleSelectedRows.length === 0}
                  onClick={() => void handleSaveSingleDirectly()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>Tarik &amp; Simpan</span>
                </button>
              </>
            )}

            {summaries.length > 0 && pullScope === 'all' && (
              <button
                type="button"
                disabled={isSaving || totalAllEligibleWrites === 0}
                onClick={() => void handleSaveAllSubjects()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>
                  Tarik &amp; Simpan Semua ({allSelectedSummaries.length} Mapel · {totalAllEligibleWrites})
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
