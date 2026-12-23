import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Lock, Save } from 'lucide-react';
import { saveRaporGradesBatchInFirestore } from '../../services/firestoreService';
import {
  buildRaporGradeDocId,
  composeRaporCompetenceDescription,
  getTingkatFromClassName,
  type ClassName,
  type NilaiKuConfig,
  type NilaiKuGradeRecord,
  type RaporFase,
  type RaporGradeRecord,
  type RaporTpConfig,
  type Student,
} from '../../types';
import { formatAppErrorMessage } from '../../utils/errorFormatter';
import {
  buildLiveNilaiKuScoreMap,
  resolveKkmFromNilaiKu,
} from '../../utils/nilaiKuSync';
import { useToast } from '../Toast';

interface RaporInputNilaiTabProps {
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
  nilaiKuConfigs?: NilaiKuConfig[];
  nilaiKuGrades?: NilaiKuGradeRecord[];
  onGoToTpKkm: () => void;
  uid: string;
}

interface GradeRowDraft {
  optimalTpIds: string[];
  improvementTpIds: string[];
  description: string;
}

function makeEmptyDraft(): GradeRowDraft {
  return {
    optimalTpIds: [],
    improvementTpIds: [],
    description: '',
  };
}

function normalizeSubjectKey(raw: string | undefined | null): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export const RaporInputNilaiTab: React.FC<RaporInputNilaiTabProps> = ({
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
  nilaiKuConfigs = [],
  nilaiKuGrades = [],
  onGoToTpKkm,
  uid,
}) => {
  const { showToast } = useToast();

  const [drafts, setDrafts] = useState<Record<string, GradeRowDraft>>({});
  const [isSaving, setIsSaving] = useState(false);

  const hydratedContextRef = useRef<string>('');
  const dirtyStudentIdsRef = useRef<Set<string>>(new Set());

  const activeTingkat = useMemo(
    () => getTingkatFromClassName(activeClass, activeFase),
    [activeClass, activeFase]
  );

  const { kkm } = useMemo(
    () =>
      resolveKkmFromNilaiKu({
        academicYear,
        semester,
        className: activeClass,
        tingkat: activeTingkat,
        subjectName: selectedSubject,
        nilaiKuConfigs,
        tpConfig,
      }),
    [academicYear, semester, activeClass, activeTingkat, selectedSubject, nilaiKuConfigs, tpConfig]
  );

  const tpItems = useMemo(() => tpConfig?.tpItems || [], [tpConfig]);

  const savedByStudentId = useMemo(() => {
    const map: Record<string, RaporGradeRecord> = {};
    const targetSubjKey = normalizeSubjectKey(selectedSubject);
    savedGrades.forEach((g) => {
      if (
        g.academicYear === academicYear &&
        g.semester === semester &&
        g.className === activeClass &&
        normalizeSubjectKey(g.subjectName) === targetSubjKey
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

  const liveNilaiKuScoreMap = useMemo(
    () =>
      buildLiveNilaiKuScoreMap({
        academicYear,
        semester,
        className: activeClass,
        subjectName: selectedSubject,
        students,
        nilaiKuConfigs,
        nilaiKuGrades,
      }),
    [academicYear, semester, activeClass, selectedSubject, students, nilaiKuConfigs, nilaiKuGrades]
  );

  const resolvedScoreByStudentId = useMemo(() => {
    const map: Record<
      string,
      { score: number | null; source: 'nilaiku' | 'legacy' | 'empty' }
    > = {};
    students.forEach((stu) => {
      const liveEntry = liveNilaiKuScoreMap[stu.id];
      if (liveEntry) {
        map[stu.id] = { score: liveEntry.roundedScore, source: 'nilaiku' };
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
      if (existing && typeof existing.score === 'number' && Number.isFinite(existing.score)) {
        map[stu.id] = {
          score: Math.max(0, Math.min(100, Math.round(existing.score))),
          source: 'legacy',
        };
        return;
      }
      map[stu.id] = { score: null, source: 'empty' };
    });
    return map;
  }, [
    students,
    liveNilaiKuScoreMap,
    savedByStudentId,
    savedByDocId,
    academicYear,
    semester,
    activeClass,
    selectedSubject,
  ]);

  // Hydrate TP & description drafts on context switch while preserving unsaved local edits
  useEffect(() => {
    const contextKey = `${academicYear}|${semester}|${activeClass}|${selectedSubject}`;
    const isContextSwitch = hydratedContextRef.current !== contextKey;
    if (isContextSwitch) {
      hydratedContextRef.current = contextKey;
      dirtyStudentIdsRef.current = new Set();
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

  const liveNilaiKuCount = useMemo(
    () => Object.keys(liveNilaiKuScoreMap).length,
    [liveNilaiKuScoreMap]
  );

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

  const handleSaveAll = async () => {
    if (students.length === 0) {
      showToast('Tidak ada daftar siswa di kelas ini.', 'info');
      return;
    }

    const entriesToSave = [];
    let unchangedSavedCount = 0;

    for (const stu of students) {
      const d = drafts[stu.id] || makeEmptyDraft();
      const scoreInfo = resolvedScoreByStudentId[stu.id];
      const effectiveScore = scoreInfo?.score ?? null;
      const hasAnyOtherContent =
        d.optimalTpIds.length > 0 ||
        d.improvementTpIds.length > 0 ||
        d.description.trim() !== '';

      if (effectiveScore === null && !hasAnyOtherContent) continue;

      if (effectiveScore === null && hasAnyOtherContent) {
        showToast(
          `Nilai Akhir untuk ${stu.name} belum ada di NilaiKu. Silakan isi nilainya di menu NilaiKu terlebih dahulu.`,
          'error'
        );
        return;
      }

      const normalizedScore = Math.max(0, Math.min(100, Math.round(effectiveScore as number)));
      const expectedDocId = buildRaporGradeDocId(
        academicYear,
        semester,
        activeClass,
        selectedSubject,
        stu.id
      );
      const existingRecord = savedByStudentId[stu.id] || savedByDocId[expectedDocId];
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
        score: normalizedScore,
        optimalTpIds: d.optimalTpIds,
        improvementTpIds: cleanImpIds,
        description: cleanDescription,
        existingRecord,
      });
    }

    if (entriesToSave.length === 0) {
      dirtyStudentIdsRef.current.clear();
      if (unchangedSavedCount > 0) {
        showToast('Semua data rapor siswa sudah tersimpan (tidak ada perubahan).', 'info');
      } else {
        showToast(
          'Belum ada Nilai Akhir dari NilaiKu untuk mata pelajaran ini. Isi nilai terlebih dahulu di menu NilaiKu.',
          'info'
        );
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
      showToast(
        `Berhasil menyimpan ${savedCount} data nilai & capaian ${selectedSubject} untuk ${activeClass}.`,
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
              Kolom Nilai Rapor terisi otomatis dan terkunci mengikuti Nilai Akhir di menu NilaiKu. Pilih TP yang tercapai optimal dan perlu peningkatan untuk menyusun deskripsi capaian kompetensi.
            </p>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveAll}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{isSaving ? 'Menyimpan...' : 'Simpan Data'}</span>
          </button>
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
              <span
                className="inline-flex items-center gap-1 font-semibold text-navy-900 tabular-nums"
                title="KKM terkunci dan otomatis mengikuti NilaiKu"
              >
                <Lock className="h-3 w-3 text-slate-400" />
                KKM: {kkm}
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-medium text-slate-700 tabular-nums">
                {tpItems.length} TP tersedia
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-medium text-slate-700 tabular-nums">
                {liveNilaiKuCount}/{students.length} dari NilaiKu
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
                <strong>{selectedSubject}</strong> ({activeTingkat} / {activeFase}, Semester {semester}). Anda tetap bisa mengisi deskripsi manual atau atur TP terlebih dahulu.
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
      </div>

      {/* Assessment Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        {students.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada data siswa pada kelas <strong>{activeClass}</strong>. Tambahkan siswa melalui menu Data Siswa atau Buku Induk Siswa.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="w-12 px-3 py-3 text-center">No</th>
                  <th className="w-48 px-3 py-3 text-left">Nama Siswa</th>
                  <th className="w-32 px-3 py-3 text-left">NISN / NIS</th>
                  <th className="w-32 px-3 py-3 text-center">
                    <span className="inline-flex items-center justify-center gap-1">
                      <Lock className="h-3 w-3 text-slate-400" />
                      Nilai Rapor
                    </span>
                  </th>
                  <th className="w-44 px-3 py-3 text-left">
                    TP yang Diukur &amp; Tercapai Optimal
                  </th>
                  <th className="w-44 px-3 py-3 text-left">
                    TP yang Diukur &amp; Perlu Peningkatan
                  </th>
                  <th className="min-w-[260px] px-3 py-3 text-left">
                    Deskripsi Capaian Kompetensi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {students.map((stu, idx) => {
                  const draft = drafts[stu.id] || makeEmptyDraft();
                  const scoreInfo = resolvedScoreByStudentId[stu.id] || {
                    score: null,
                    source: 'empty' as const,
                  };
                  const numScore = scoreInfo.score;
                  const belowKkm = numScore !== null && numScore < kkm;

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
                        <div
                          title={
                            scoreInfo.source === 'nilaiku'
                              ? 'Nilai otomatis dari Nilai Akhir di menu NilaiKu (terkunci)'
                              : scoreInfo.source === 'legacy'
                                ? 'Nilai tersimpan sebelumnya (terkunci — perbarui lewat menu NilaiKu)'
                                : 'Nilai terkunci — silakan isi nilai melalui menu NilaiKu'
                          }
                          aria-label={`Nilai Rapor ${stu.name} (terkunci)`}
                          className={`flex h-10 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border px-2.5 font-mono text-sm font-bold tabular-nums select-none ${
                            numScore === null
                              ? 'border-slate-200 bg-slate-50 text-slate-400'
                              : belowKkm
                                ? 'border-rose-200 bg-rose-50/60 text-rose-700'
                                : 'border-slate-200 bg-slate-50 text-navy-900'
                          }`}
                        >
                          <Lock className="h-3 w-3 shrink-0 opacity-60" />
                          <span>{numScore !== null ? numScore : '-'}</span>
                        </div>
                        {numScore === null ? (
                          <p className="mt-1 text-center text-[11px] font-medium text-slate-400">
                            Isi di NilaiKu
                          </p>
                        ) : (
                          <p
                            className={`mt-1 text-center text-[11px] font-semibold ${
                              belowKkm ? 'text-rose-600' : 'text-emerald-600'
                            }`}
                          >
                            {belowKkm ? `< KKM (${kkm})` : 'Tuntas'}
                          </p>
                        )}
                        {scoreInfo.source === 'legacy' && (
                          <p className="text-center text-[10px] font-medium text-slate-400">
                            Data lama
                          </p>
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
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
