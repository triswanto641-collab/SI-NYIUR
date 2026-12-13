import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileDown,
  Lock,
  Printer,
  Trophy,
  Upload,
} from 'lucide-react';
import { saveRaporGradesBatchInFirestore } from '../../services/firestoreService';
import {
  computeClassAcademicRankings,
  composeRaporCompetenceDescription,
  formatIndonesianDate,
  getBaseSubjectsForFase,
  getFaseFromClassName,
  getLocalDateISO,
  getTingkatFromClassName,
  SENI_BRANCH_OPTIONS,
  type ClassName,
  type HomeroomTeacher,
  type RaporGradeRecord,
  type RaporTpConfig,
  type SchoolSettings,
  type SeniBranch,
  type Student,
} from '../../types';
import {
  downloadRekapNilaiTemplateExcel,
  parseRekapNilaiExcelBuffer,
} from '../../utils/excelRaporParser';
import {
  exportRekapNilaiPdfA4Landscape,
  getShortSubjectHeader,
} from '../../utils/rekapNilaiPdf';
import { getSchoolLogoSrc } from '../../utils/schoolMedia';
import { formatAppErrorMessage } from '../../utils/errorFormatter';
import { PrincipalSignatureImage } from '../PrincipalSignatureImage';
import { usePrint } from '../PrintProvider';
import { useToast } from '../Toast';

interface RaporRekapNilaiTabProps {
  settings: SchoolSettings;
  allStudents: Student[];
  availableClasses: ClassName[];
  teachersByClass: Partial<Record<ClassName, HomeroomTeacher>>;
  tpConfigs: RaporTpConfig[];
  raporGrades: RaporGradeRecord[];
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  teacherRestrictedClass: ClassName | '';
  isAdmin: boolean;
  uid: string;
  semester?: 'Ganjil' | 'Genap';
}

export const RaporRekapNilaiTab: React.FC<RaporRekapNilaiTabProps> = ({
  settings,
  allStudents,
  availableClasses,
  teachersByClass,
  tpConfigs,
  raporGrades,
  activeClass,
  onClassChange,
  teacherRestrictedClass,
  isAdmin,
  uid,
  semester: controlledSemester,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [localSemester, setLocalSemester] = useState<'Ganjil' | 'Genap'>(
    controlledSemester || settings.semester || 'Ganjil'
  );
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  useEffect(() => {
    setLocalSemester(controlledSemester || settings.semester || 'Ganjil');
  }, [controlledSemester, settings.semester]);

  const semester = controlledSemester ?? localSemester;

  const isClassLocked = Boolean(!isAdmin && teacherRestrictedClass);
  const effectiveClass = isClassLocked ? teacherRestrictedClass : activeClass;
  const activeFase = useMemo(() => getFaseFromClassName(effectiveClass), [effectiveClass]);
  const activeTingkat = useMemo(
    () => getTingkatFromClassName(effectiveClass, activeFase),
    [effectiveClass, activeFase]
  );
  const academicYear = settings.academicYear || '2026/2027';
  const activeTeacher = teachersByClass[effectiveClass];

  const classStudents = useMemo(
    () => allStudents.filter((s) => s.className === effectiveClass),
    [allStudents, effectiveClass]
  );

  const subjectOptions = useMemo(() => {
    const baseSubjects = getBaseSubjectsForFase(activeFase);
    const configuredSeni = new Set<string>();
    const matchesTpScope = (cfg: RaporTpConfig) =>
      cfg.academicYear === academicYear &&
      cfg.semester === semester &&
      (cfg.tingkat === activeTingkat || (!cfg.tingkat && cfg.fase === activeFase));

    tpConfigs.forEach((cfg) => {
      if (
        matchesTpScope(cfg) &&
        (cfg.baseSubject === 'Seni' ||
          (SENI_BRANCH_OPTIONS as readonly string[]).includes(cfg.subjectName))
      ) {
        configuredSeni.add(cfg.subjectName);
      }
    });

    raporGrades.forEach((g) => {
      if (
        g.academicYear === academicYear &&
        g.semester === semester &&
        g.className === effectiveClass &&
        (SENI_BRANCH_OPTIONS as readonly string[]).includes(g.subjectName)
      ) {
        configuredSeni.add(g.subjectName);
      }
    });

    const orderedSeniBranches =
      configuredSeni.size > 0
        ? SENI_BRANCH_OPTIONS.filter((b: SeniBranch) => configuredSeni.has(b))
        : [...SENI_BRANCH_OPTIONS];

    const resolved: string[] = [];
    const seen = new Set<string>();
    const pushUnique = (name: string) => {
      const clean = name.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      resolved.push(clean);
    };

    baseSubjects.forEach((subj) => {
      if (subj === 'Seni') {
        orderedSeniBranches.forEach(pushUnique);
      } else {
        pushUnique(subj);
      }
    });

    tpConfigs.forEach((cfg) => {
      if (matchesTpScope(cfg)) {
        pushUnique(cfg.subjectName);
      }
    });

    raporGrades.forEach((g) => {
      if (
        g.academicYear === academicYear &&
        g.semester === semester &&
        g.className === effectiveClass
      ) {
        pushUnique(g.subjectName);
      }
    });

    return resolved;
  }, [activeFase, activeTingkat, academicYear, semester, effectiveClass, tpConfigs, raporGrades]);

  const kkmBySubject = useMemo(() => {
    const map: Record<string, number> = {};
    tpConfigs.forEach((cfg) => {
      if (
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        !cfg.tingkat &&
        cfg.fase === activeFase
      ) {
        map[cfg.subjectName] = cfg.kkm;
      }
    });
    tpConfigs.forEach((cfg) => {
      if (
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        cfg.tingkat === activeTingkat
      ) {
        map[cfg.subjectName] = cfg.kkm;
      }
    });
    return map;
  }, [tpConfigs, academicYear, semester, activeTingkat, activeFase]);

  const gradeRecordByStudentAndSubject = useMemo(() => {
    const map: Record<string, Record<string, RaporGradeRecord>> = {};
    raporGrades.forEach((g) => {
      if (
        g.academicYear === academicYear &&
        g.semester === semester &&
        g.className === effectiveClass
      ) {
        if (!map[g.studentId]) map[g.studentId] = {};
        map[g.studentId][g.subjectName] = g;
      }
    });
    return map;
  }, [raporGrades, academicYear, semester, effectiveClass]);

  const scoresByStudentAndSubject = useMemo(() => {
    const map: Record<string, Record<string, number | null>> = {};
    classStudents.forEach((stu) => {
      const stuGrades = gradeRecordByStudentAndSubject[stu.id] || {};
      const rowScores: Record<string, number | null> = {};
      subjectOptions.forEach((subj) => {
        const rec = stuGrades[subj];
        rowScores[subj] = rec ? rec.score : null;
      });
      map[stu.id] = rowScores;
    });
    return map;
  }, [classStudents, subjectOptions, gradeRecordByStudentAndSubject]);

  const rankingsByStudent = useMemo(
    () =>
      computeClassAcademicRankings({
        students: classStudents,
        grades: raporGrades,
        academicYear,
        semester,
        className: effectiveClass,
      }),
    [classStudents, raporGrades, academicYear, semester, effectiveClass]
  );

  const handlePrint = () => {
    printDocument({
      title: `Rekap_Nilai_${effectiveClass}_${semester}`,
      orientation: 'landscape',
      paperSize: 'A4',
    });
  };

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    try {
      const filename = await exportRekapNilaiPdfA4Landscape({
        settings,
        className: effectiveClass,
        fase: activeFase,
        academicYear,
        semester,
        teacher: activeTeacher,
        subjectOptions,
        students: classStudents,
        scoresByStudentAndSubject,
        rankingsByStudent,
      });
      showToast(`PDF Rekap Nilai A4 Landscape diunduh: ${filename}`, 'success');
    } catch (err) {
      console.error('Export Rekap Nilai PDF error:', err);
      showToast(
        formatAppErrorMessage(err, 'Gagal membuat PDF Rekap Nilai. Silakan coba lagi.'),
        'error'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadExcel = () => {
    if (classStudents.length === 0) {
      showToast('Belum ada siswa pada kelas ini.', 'info');
      return;
    }
    const filename = downloadRekapNilaiTemplateExcel({
      schoolName: settings.schoolName,
      className: effectiveClass,
      academicYear,
      semester,
      subjectOptions,
      students: classStudents,
      scoresByStudentAndSubject,
    });
    showToast(`Format Excel Rekap Nilai diunduh: ${filename}`, 'success');
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (classStudents.length === 0) {
      showToast('Belum ada data siswa pada kelas aktif untuk dicocokkan.', 'error');
      return;
    }

    setIsImporting(true);
    try {
      const buffer = await file.arrayBuffer();
      const { rows, matchedSubjects } = parseRekapNilaiExcelBuffer(
        buffer,
        file.name,
        subjectOptions
      );

      const byNisn = new Map<string, Student>();
      const byNis = new Map<string, Student>();
      const byName = new Map<string, Student>();
      classStudents.forEach((stu) => {
        const cleanNisn = stu.nisn?.trim();
        const cleanNis = stu.nis?.trim();
        if (cleanNisn && cleanNisn !== '-' && !/^0+$/.test(cleanNisn)) {
          byNisn.set(cleanNisn, stu);
        }
        if (cleanNis && cleanNis !== '-' && !/^0+$/.test(cleanNis)) {
          byNis.set(cleanNis, stu);
        }
        if (stu.name) {
          byName.set(stu.name.trim().toLowerCase().replace(/\s+/g, ' '), stu);
        }
      });

      const invalidMessages: string[] = [];
      const entriesBySubject = new Map<
        string,
        Array<{
          student: Student;
          score: number;
          optimalTpIds: string[];
          improvementTpIds: string[];
          description: string;
          existingRecord?: RaporGradeRecord;
        }>
      >();
      let matchedStudentCount = 0;

      rows.forEach((row) => {
        const cleanRowNisn = row.nisn.trim();
        const cleanRowNis = row.nis.trim();
        const cleanRowName = row.name.trim().toLowerCase().replace(/\s+/g, ' ');
        const stu =
          (cleanRowNisn && cleanRowNisn !== '-' && !/^0+$/.test(cleanRowNisn)
            ? byNisn.get(cleanRowNisn)
            : undefined) ||
          (cleanRowNis && cleanRowNis !== '-' && !/^0+$/.test(cleanRowNis)
            ? byNis.get(cleanRowNis)
            : undefined) ||
          byName.get(cleanRowName);

        if (!stu) return;
        matchedStudentCount++;

        if (row.invalidSubjects.length > 0) {
          invalidMessages.push(
            `Baris ${row.rowNumber} (${stu.name}): ${row.invalidSubjects.join(', ')}`
          );
        }

        matchedSubjects.forEach((subj) => {
          const importedScore = row.scoresBySubject[subj];
          if (typeof importedScore !== 'number' || !Number.isFinite(importedScore)) return;

          const existing = gradeRecordByStudentAndSubject[stu.id]?.[subj];
          let optIds = existing?.optimalTpIds || [];
          let impIds = existing?.improvementTpIds || [];
          let desc = existing?.description || '';

          if (!desc) {
            const cfg =
              tpConfigs.find(
                (c) =>
                  c.academicYear === academicYear &&
                  c.semester === semester &&
                  c.tingkat === activeTingkat &&
                  c.subjectName === subj
              ) ||
              tpConfigs.find(
                (c) =>
                  c.academicYear === academicYear &&
                  c.semester === semester &&
                  !c.tingkat &&
                  c.fase === activeFase &&
                  c.subjectName === subj
              );
            if (cfg && cfg.tpItems.length > 0) {
              const kkm = cfg.kkm ?? 75;
              const isAboveKkm = importedScore >= kkm;
              if (optIds.length === 0 && impIds.length === 0) {
                optIds = isAboveKkm ? cfg.tpItems.slice(0, 2).map((t) => t.id) : [];
                impIds = !isAboveKkm ? cfg.tpItems.slice(0, 1).map((t) => t.id) : [];
              }
              desc = composeRaporCompetenceDescription(
                cfg.tpItems.filter((t) => optIds.includes(t.id)).map((t) => t.description),
                cfg.tpItems.filter((t) => impIds.includes(t.id)).map((t) => t.description)
              );
            }
          }

          if (!entriesBySubject.has(subj)) entriesBySubject.set(subj, []);
          entriesBySubject.get(subj)!.push({
            student: stu,
            score: importedScore,
            optimalTpIds: optIds,
            improvementTpIds: impIds,
            description: desc,
            existingRecord: existing,
          });
        });
      });

      if (matchedStudentCount === 0 || entriesBySubject.size === 0) {
        showToast(
          'Tidak ada nilai siswa pada file Excel yang cocok dengan kelas aktif.',
          'error'
        );
        return;
      }

      let savedGradesCount = 0;
      for (const [subj, entries] of entriesBySubject.entries()) {
        if (entries.length === 0) continue;
        savedGradesCount += await saveRaporGradesBatchInFirestore({
          academicYear,
          semester,
          className: effectiveClass,
          fase: activeFase,
          subjectName: subj,
          entries,
          uid,
        });
      }

      if (invalidMessages.length > 0) {
        showToast(
          `${savedGradesCount} nilai tersimpan, namun ada sel tidak valid (${invalidMessages.slice(0, 2).join('; ')}).`,
          'info'
        );
      } else {
        showToast(
          `Berhasil mengimpor & menyimpan ${savedGradesCount} nilai (${matchedStudentCount} siswa × ${entriesBySubject.size} mapel).`,
          'success'
        );
      }
    } catch (err) {
      showToast(
        formatAppErrorMessage(err, 'Gagal membaca atau menyimpan file Excel Rekap Nilai.'),
        'error'
      );
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Control Header & Toolbar */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-navy-900">
              Rekap Nilai Rapor Seluruh Mata Pelajaran
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Pantau nilai seluruh mata pelajaran per kelas lengkap dengan Jumlah Nilai, Rata-rata, Peringkat kelas, cetak A4 Landscape, serta ekspor/impor Excel.
            </p>
          </div>

          {!controlledSemester && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-navy-900">
                TA {academicYear}
              </div>
              <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1">
                {(['Ganjil', 'Genap'] as const).map((sem) => (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => setLocalSemester(sem)}
                    className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors ${
                      semester === sem
                        ? 'bg-navy-900 text-white'
                        : 'text-slate-600 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    Sem. {sem}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-56">
              <label
                htmlFor="rekap-nilai-kelas"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Kelas Aktif ({activeFase})
              </label>
              {isClassLocked ? (
                <div className="flex h-10 items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-navy-900">
                  <span>{effectiveClass}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                    <Lock className="h-3.5 w-3.5" />
                    Kelas Anda
                  </span>
                </div>
              ) : (
                <select
                  id="rekap-nilai-kelas"
                  value={effectiveClass}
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

            <div className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-600">
              <span>{classStudents.length} Siswa</span>
              <span>·</span>
              <span>{subjectOptions.length} Mapel</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Download className="h-4 w-4 text-emerald-600" />
              <span>Unduh Format Excel</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleImportExcel}
              className="hidden"
            />
            <button
              type="button"
              disabled={isImporting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              <Upload className="h-4 w-4 text-sky-600" />
              <span>{isImporting ? 'Mengimpor...' : 'Impor Data'}</span>
            </button>

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={handleDownloadPdf}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
            >
              <FileDown className="h-4 w-4" />
              <span>{isExportingPdf ? 'Membuat PDF...' : 'Simpan PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
            >
              <Printer className="h-4 w-4" />
              <span>Pratinjau / Cetak</span>
            </button>
          </div>
        </div>
      </div>

      {/* Printable Matrix Card */}
      <div className="print-card rounded-xl border border-slate-200 bg-white p-5 print:border-0 print:p-0">
        {/* Print Kop Header */}
        <div className="mb-4 hidden items-center gap-4 border-b-2 border-navy-900 pb-3 print:flex">
          <img
            src={getSchoolLogoSrc(settings)}
            alt="Logo Sekolah"
            className="h-12 w-12 shrink-0 object-contain"
          />
          <div className="min-w-0 flex-1 text-center">
            <p className="text-sm font-bold uppercase tracking-wide text-navy-900">
              Rekapitulasi Nilai Rapor Peserta Didik
            </p>
            <p className="text-xs font-bold uppercase text-slate-900">
              {settings.schoolName || 'Sekolah Dasar'}
            </p>
            <p className="text-[11px] text-slate-600">
              Kelas: {effectiveClass} ({activeFase}) · Semester {semester} · Tahun Pelajaran {academicYear}
            </p>
          </div>
          <div className="w-12 shrink-0" aria-hidden="true" />
        </div>

        {classStudents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada data siswa pada kelas <strong>{effectiveClass}</strong>.
          </div>
        ) : (
          <div className="print-table-wrap overflow-x-auto print:overflow-visible">
            <table className="print-table w-full min-w-[960px] border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-navy-900">
                  <th className="w-10 border border-slate-300 px-2 py-2.5 text-center font-bold">
                    No
                  </th>
                  <th className="min-w-[180px] border border-slate-300 px-3 py-2.5 text-left font-bold">
                    Nama Peserta Didik
                  </th>
                  <th className="w-28 border border-slate-300 px-2 py-2.5 text-center font-bold">
                    NISN / NIS
                  </th>
                  {subjectOptions.map((subj) => (
                    <th
                      key={subj}
                      title={subj}
                      className="min-w-[68px] border border-slate-300 px-1.5 py-2.5 text-center font-bold"
                    >
                      <span className="block leading-tight">{getShortSubjectHeader(subj)}</span>
                      {kkmBySubject[subj] !== undefined && (
                        <span className="mt-0.5 block text-[10px] font-normal text-slate-500">
                          KKM {kkmBySubject[subj]}
                        </span>
                      )}
                    </th>
                  ))}
                  <th className="w-20 border border-slate-300 bg-slate-200/70 px-2 py-2.5 text-center font-bold">
                    Jumlah Nilai
                  </th>
                  <th className="w-20 border border-slate-300 bg-slate-200/70 px-2 py-2.5 text-center font-bold">
                    Rata-rata
                  </th>
                  <th className="w-24 border border-slate-300 bg-amber-50 px-2 py-2.5 text-center font-bold text-amber-900">
                    Peringkat
                  </th>
                </tr>
              </thead>
              <tbody>
                {classStudents.map((stu, idx) => {
                  const scoreMap = scoresByStudentAndSubject[stu.id] || {};
                  const rankInfo = rankingsByStudent[stu.id];
                  const hasGrades = (rankInfo?.subjectCount || 0) > 0;
                  const isTopThree =
                    rankInfo?.rank !== null && rankInfo.rank !== undefined && rankInfo.rank <= 3;

                  return (
                    <tr key={stu.id} className="hover:bg-slate-50/70">
                      <td className="border border-slate-300 px-2 py-2 text-center font-mono font-semibold tabular-nums text-slate-600">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 font-semibold text-slate-900">
                        {stu.name}
                      </td>
                      <td className="border border-slate-300 px-2 py-2 text-center font-mono text-[11px] tabular-nums text-slate-600">
                        {stu.nisn || '-'} / {stu.nis || '-'}
                      </td>
                      {subjectOptions.map((subj) => {
                        const score = scoreMap[subj];
                        const kkm = kkmBySubject[subj];
                        const belowKkm =
                          typeof score === 'number' &&
                          typeof kkm === 'number' &&
                          score < kkm;
                        return (
                          <td
                            key={subj}
                            className={`border border-slate-300 px-2 py-2 text-center font-mono font-semibold tabular-nums ${
                              belowKkm
                                ? 'bg-rose-50 text-rose-700'
                                : typeof score === 'number'
                                ? 'text-slate-900'
                                : 'text-slate-400'
                            }`}
                          >
                            {typeof score === 'number' ? score : '-'}
                          </td>
                        );
                      })}
                      <td className="border border-slate-300 bg-slate-50 px-2 py-2 text-center font-mono font-bold tabular-nums text-navy-900">
                        {hasGrades ? rankInfo.totalScore : '-'}
                      </td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-2 text-center font-mono font-bold tabular-nums text-navy-900">
                        {hasGrades ? rankInfo.averageScore : '-'}
                      </td>
                      <td className="border border-slate-300 bg-amber-50/40 px-2 py-2 text-center font-mono font-bold tabular-nums">
                        {rankInfo?.rank ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
                              isTopThree
                                ? 'bg-amber-100 text-amber-900'
                                : 'text-slate-800'
                            }`}
                          >
                            {isTopThree && <Trophy className="no-print h-3 w-3 text-amber-600" />}
                            {rankInfo.rank}
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Print Footer Signatures */}
        <div className="mt-6 hidden justify-between px-4 text-xs text-slate-900 print:flex">
          <div>
            <p>Mengetahui,</p>
            <p>Kepala Sekolah,</p>
            <PrincipalSignatureImage settings={settings} align="left" heightClass="h-14" />
            <p className="font-bold">
              {settings.principalName || '........................................'}
            </p>
            <p className="text-[11px] text-slate-600">
              {settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -'}
            </p>
          </div>
          <div>
            <p>
              {settings.city || 'Jakarta'}, {formatIndonesianDate(getLocalDateISO())}
            </p>
            <p>Wali {effectiveClass},</p>
            <div className="h-14" />
            <p className="font-bold">
              {activeTeacher?.name || '........................................'}
            </p>
            <p className="text-[11px] text-slate-600">
              {activeTeacher?.nip ? `NIP. ${activeTeacher.nip}` : 'NIP. -'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
