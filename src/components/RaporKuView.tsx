import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  DatabaseZap,
  Eye,
  FileDown,
  FileSpreadsheet,
  Lock,
  Printer,
  Sparkles,
} from 'lucide-react';
import {
  computeClassAcademicRankings,
  formatIndonesianDate,
  getBaseSubjectsForFase,
  getFaseFromClassName,
  getLocalDateISO,
  getTingkatFromClassName,
  SENI_BRANCH_OPTIONS,
  type AttendanceRecord,
  type ClassName,
  type HolidayItem,
  type HomeroomTeacher,
  type KokurikulerActivity,
  type KokurikulerClassConfig,
  type KokurikulerStudentRecord,
  type RaporGradeRecord,
  type RaporStudentSupplement,
  type RaporSubTab,
  type RaporTpConfig,
  type SchoolSettings,
  type SeniBranch,
  type Student,
} from '../types';
import {
  exportRaporBatchPdfA4,
  exportRaporStudentPdfA4,
} from '../utils/raporPdf';
import { KokurikulerSection } from './raporku/KokurikulerSection';
import { RaporInputNilaiTab } from './raporku/RaporInputNilaiTab';
import { RaporKelengkapanTab } from './raporku/RaporKelengkapanTab';
import { RaporRekapNilaiTab } from './raporku/RaporRekapNilaiTab';
import { RaporSavedGradesTab } from './raporku/RaporSavedGradesTab';
import {
  RaporBatchPreview,
  RaporSheetPreview,
  type RaporBatchItemData,
  type RaporBatchScope,
} from './raporku/RaporSheetPreview';
import { RaporTpKkmTab } from './raporku/RaporTpKkmTab';
import { useToast } from './Toast';

interface RaporKuViewProps {
  settings: SchoolSettings;
  allStudents: Student[];
  availableClasses: ClassName[];
  teachersByClass: Partial<Record<ClassName, HomeroomTeacher>>;
  allAttendanceRecords: AttendanceRecord[];
  customHolidays: HolidayItem[];
  tpConfigs: RaporTpConfig[];
  raporGrades: RaporGradeRecord[];
  raporSupplements: RaporStudentSupplement[];
  kokurikulerActivities: KokurikulerActivity[];
  kokurikulerClassConfigs: KokurikulerClassConfig[];
  kokurikulerRecords: KokurikulerStudentRecord[];
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  teacherRestrictedClass: ClassName | '';
  isAdmin: boolean;
  uid: string;
}

const RAPOR_SUB_TABS: Array<{
  id: RaporSubTab;
  label: string;
  shortLabel: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'tp-kkm',
    label: '1. Input TP & KKM',
    shortLabel: 'TP & KKM',
    Icon: BookOpenCheck,
  },
  {
    id: 'input-nilai',
    label: '2. Input Nilai',
    shortLabel: 'Input Nilai',
    Icon: ClipboardCheck,
  },
  {
    id: 'nilai-tersimpan',
    label: '3. Nilai Tersimpan',
    shortLabel: 'Nilai Tersimpan',
    Icon: DatabaseZap,
  },
  {
    id: 'kelengkapan',
    label: '4. Input Kelengkapan Rapor',
    shortLabel: 'Kelengkapan',
    Icon: FileSpreadsheet,
  },
  {
    id: 'kokurikuler',
    label: '5. Kokurikuler',
    shortLabel: 'Kokurikuler',
    Icon: Sparkles,
  },
  {
    id: 'cetak-rapor',
    label: '6. Cetak Rapor / Simpan PDF',
    shortLabel: 'Cetak Rapor',
    Icon: Printer,
  },
  {
    id: 'rekap-nilai',
    label: '7. Rekap Nilai',
    shortLabel: 'Rekap Nilai',
    Icon: BarChart3,
  },
];

export const RaporKuView: React.FC<RaporKuViewProps> = ({
  settings,
  allStudents,
  availableClasses,
  teachersByClass,
  allAttendanceRecords,
  customHolidays,
  tpConfigs,
  raporGrades,
  raporSupplements,
  kokurikulerActivities,
  kokurikulerClassConfigs,
  kokurikulerRecords,
  activeClass,
  onClassChange,
  teacherRestrictedClass,
  isAdmin,
  uid,
}) => {
  const { showToast } = useToast();

  const [subTab, setSubTab] = useState<RaporSubTab>('tp-kkm');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(settings.semester || 'Ganjil');
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [previewStudentId, setPreviewStudentId] = useState<string | null>(null);
  const [previewBatchMode, setPreviewBatchMode] = useState(false);
  const [batchScope, setBatchScope] = useState<RaporBatchScope>('completed');
  const [issueCity, setIssueCity] = useState<string>(settings.city || 'Jakarta');
  const [issueDateIso, setIssueDateIso] = useState<string>(getLocalDateISO());
  const [downloadingStudentId, setDownloadingStudentId] = useState<string | null>(null);
  const [downloadingBatchPdf, setDownloadingBatchPdf] = useState(false);

  useEffect(() => {
    setSemester(settings.semester || 'Ganjil');
  }, [settings.semester]);

  useEffect(() => {
    if (settings.city) {
      setIssueCity((prev) => (prev.trim() ? prev : settings.city));
    }
  }, [settings.city]);

  const isClassLocked = Boolean(!isAdmin && teacherRestrictedClass);
  const effectiveClass = isClassLocked ? teacherRestrictedClass : activeClass;
  const activeFase = useMemo(() => getFaseFromClassName(effectiveClass), [effectiveClass]);
  const activeTingkat = useMemo(
    () => getTingkatFromClassName(effectiveClass, activeFase),
    [effectiveClass, activeFase]
  );
  const academicYear = settings.academicYear || '2026/2027';

  const classStudents = useMemo(
    () => allStudents.filter((s) => s.className === effectiveClass),
    [allStudents, effectiveClass]
  );

  // Close student print preview if class or semester switches away
  useEffect(() => {
    setPreviewStudentId(null);
    setPreviewBatchMode(false);
  }, [effectiveClass, semester, academicYear]);

  // Dynamically resolve subjects for activeFase + per-class (activeTingkat) TP configs / grades
  const subjectOptions = useMemo(() => {
    const baseSubjects = getBaseSubjectsForFase(activeFase);

    const matchesTpScope = (cfg: RaporTpConfig) =>
      cfg.academicYear === academicYear &&
      cfg.semester === semester &&
      (cfg.tingkat === activeTingkat || (!cfg.tingkat && cfg.fase === activeFase));

    const configuredSeni = new Set<string>();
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

    // Include any extra custom subject names saved in tpConfigs (for this Tingkat/Fase) or raporGrades (for this class)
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

  useEffect(() => {
    if (subjectOptions.length > 0 && !subjectOptions.includes(selectedSubject)) {
      setSelectedSubject(subjectOptions[0]);
    }
  }, [subjectOptions, selectedSubject]);

  const activeSubject = subjectOptions.includes(selectedSubject)
    ? selectedSubject
    : subjectOptions[0] || '';

  const activeTpConfig = useMemo(() => {
    return (
      tpConfigs.find(
        (cfg) =>
          cfg.academicYear === academicYear &&
          cfg.semester === semester &&
          cfg.tingkat === activeTingkat &&
          cfg.subjectName === activeSubject
      ) ||
      tpConfigs.find(
        (cfg) =>
          cfg.academicYear === academicYear &&
          cfg.semester === semester &&
          !cfg.tingkat &&
          cfg.fase === activeFase &&
          cfg.subjectName === activeSubject
      )
    );
  }, [tpConfigs, academicYear, semester, activeTingkat, activeFase, activeSubject]);

  const subjectOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    subjectOptions.forEach((s, idx) => map.set(s, idx));
    return map;
  }, [subjectOptions]);

  const gradesByStudentForClass = useMemo(() => {
    const map: Record<string, RaporGradeRecord[]> = {};
    raporGrades.forEach((g) => {
      if (
        g.academicYear === academicYear &&
        g.semester === semester &&
        g.className === effectiveClass
      ) {
        if (!map[g.studentId]) map[g.studentId] = [];
        map[g.studentId].push(g);
      }
    });
    Object.values(map).forEach((arr) => {
      arr.sort((a, b) => {
        const ia = subjectOrderMap.get(a.subjectName) ?? 999;
        const ib = subjectOrderMap.get(b.subjectName) ?? 999;
        return ia - ib || a.subjectName.localeCompare(b.subjectName, 'id');
      });
    });
    return map;
  }, [raporGrades, academicYear, semester, effectiveClass, subjectOrderMap]);

  const supplementByStudentForClass = useMemo(() => {
    const map: Record<string, RaporStudentSupplement> = {};
    raporSupplements.forEach((rec) => {
      if (
        rec.academicYear === academicYear &&
        rec.semester === semester &&
        rec.className === effectiveClass
      ) {
        map[rec.studentId] = rec;
      }
    });
    return map;
  }, [raporSupplements, academicYear, semester, effectiveClass]);

  const kokurikulerByStudentForClass = useMemo(() => {
    const map: Record<string, KokurikulerStudentRecord> = {};
    kokurikulerRecords.forEach((rec) => {
      if (
        rec.academicYear === academicYear &&
        rec.semester === semester &&
        rec.className === effectiveClass
      ) {
        map[rec.studentId] = rec;
      }
    });
    return map;
  }, [kokurikulerRecords, academicYear, semester, effectiveClass]);

  const classRankings = useMemo(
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

  const activeTeacher = teachersByClass[effectiveClass];
  const previewStudent = useMemo(
    () => classStudents.find((s) => s.id === previewStudentId) || null,
    [classStudents, previewStudentId]
  );

  const completedStudents = useMemo(
    () =>
      classStudents.filter((stu) => {
        const stuGrades = gradesByStudentForClass[stu.id] || [];
        const stuSup = supplementByStudentForClass[stu.id];
        return stuGrades.length > 0 && Boolean(stuSup?.homeroomNote?.trim());
      }),
    [classStudents, gradesByStudentForClass, supplementByStudentForClass]
  );

  const studentsWithGrades = useMemo(
    () =>
      classStudents.filter((stu) => (gradesByStudentForClass[stu.id] || []).length > 0),
    [classStudents, gradesByStudentForClass]
  );

  const selectedBatchStudents = useMemo(() => {
    if (batchScope === 'completed') return completedStudents;
    if (batchScope === 'with-grades') return studentsWithGrades;
    return classStudents;
  }, [batchScope, completedStudents, studentsWithGrades, classStudents]);

  const buildBatchItem = (stu: Student): RaporBatchItemData => {
    const stuGrades = gradesByStudentForClass[stu.id] || [];
    const stuSup = supplementByStudentForClass[stu.id];
    const stuKokurikuler = kokurikulerByStudentForClass[stu.id];
    const academicRankLabel = classRankings[stu.id]?.label || '';
    return {
      student: stu,
      grades: stuGrades,
      kokurikulerRecord: stuKokurikuler,
      extracurriculars: stuSup?.extracurriculars || [],
      sick: stuSup?.sick ?? 0,
      permission: stuSup?.permission ?? 0,
      absent: stuSup?.absent ?? 0,
      homeroomNote: stuSup?.homeroomNote || '',
      heightCm: stuSup?.heightCm || '',
      weightKg: stuSup?.weightKg || '',
      healthHearing: stuSup?.healthHearing || '',
      healthVision: stuSup?.healthVision || '',
      healthDental: stuSup?.healthDental || '',
      achievementAcademic: stuSup?.achievementAcademic || '',
      achievementSports: stuSup?.achievementSports || '',
      achievementArts: stuSup?.achievementArts || '',
      academicRankLabel,
    };
  };

  const batchItems = useMemo(
    () =>
      selectedBatchStudents.map((stu) => {
        const stuGrades = gradesByStudentForClass[stu.id] || [];
        const stuSup = supplementByStudentForClass[stu.id];
        const stuKokurikuler = kokurikulerByStudentForClass[stu.id];
        const academicRankLabel = classRankings[stu.id]?.label || '';
        return {
          student: stu,
          grades: stuGrades,
          kokurikulerRecord: stuKokurikuler,
          extracurriculars: stuSup?.extracurriculars || [],
          sick: stuSup?.sick ?? 0,
          permission: stuSup?.permission ?? 0,
          absent: stuSup?.absent ?? 0,
          homeroomNote: stuSup?.homeroomNote || '',
          heightCm: stuSup?.heightCm || '',
          weightKg: stuSup?.weightKg || '',
          healthHearing: stuSup?.healthHearing || '',
          healthVision: stuSup?.healthVision || '',
          healthDental: stuSup?.healthDental || '',
          achievementAcademic: stuSup?.achievementAcademic || '',
          achievementSports: stuSup?.achievementSports || '',
          achievementArts: stuSup?.achievementArts || '',
          academicRankLabel,
        } satisfies RaporBatchItemData;
      }),
    [
      selectedBatchStudents,
      gradesByStudentForClass,
      supplementByStudentForClass,
      kokurikulerByStudentForClass,
      classRankings,
    ]
  );

  const handleQuickDownloadPdf = async (stu: Student) => {
    setDownloadingStudentId(stu.id);
    try {
      const item = buildBatchItem(stu);
      const filename = await exportRaporStudentPdfA4({
        student: item.student,
        className: effectiveClass,
        fase: activeFase,
        academicYear,
        semester,
        grades: item.grades,
        kokurikulerRecord: item.kokurikulerRecord,
        extracurriculars: item.extracurriculars,
        sick: item.sick,
        permission: item.permission,
        absent: item.absent,
        homeroomNote: item.homeroomNote,
        heightCm: item.heightCm,
        weightKg: item.weightKg,
        healthHearing: item.healthHearing,
        healthVision: item.healthVision,
        healthDental: item.healthDental,
        achievementAcademic: item.achievementAcademic?.trim() || item.academicRankLabel || '',
        achievementSports: item.achievementSports,
        achievementArts: item.achievementArts,
        settings,
        teacher: activeTeacher,
        issueCity,
        issueDateDisplay: formatIndonesianDate(issueDateIso),
      });
      showToast(`PDF Rapor ${stu.name} diunduh: ${filename}`, 'success');
    } catch (err) {
      console.error('Quick export PDF Rapor error:', err);
      showToast('Gagal membuat file PDF Rapor. Silakan coba lagi.', 'error');
    } finally {
      setDownloadingStudentId(null);
    }
  };

  const handleQuickDownloadBatchPdf = async () => {
    if (batchItems.length === 0) {
      showToast('Belum ada rapor siswa pada cakupan yang dipilih.', 'info');
      return;
    }
    setDownloadingBatchPdf(true);
    try {
      const issueDateDisplay = formatIndonesianDate(issueDateIso);
      const pdfItems = batchItems.map((item) => ({
        student: item.student,
        className: effectiveClass,
        fase: activeFase,
        academicYear,
        semester,
        grades: item.grades,
        kokurikulerRecord: item.kokurikulerRecord,
        extracurriculars: item.extracurriculars.filter((e) => e.name.trim()).slice(0, 5),
        sick: item.sick,
        permission: item.permission,
        absent: item.absent,
        homeroomNote: item.homeroomNote,
        heightCm: item.heightCm,
        weightKg: item.weightKg,
        healthHearing: item.healthHearing,
        healthVision: item.healthVision,
        healthDental: item.healthDental,
        achievementAcademic:
          item.achievementAcademic?.trim() || item.academicRankLabel?.trim() || '',
        achievementSports: item.achievementSports || '',
        achievementArts: item.achievementArts || '',
        settings,
        teacher: activeTeacher,
        issueCity,
        issueDateDisplay,
      }));
      const { filename, count } = await exportRaporBatchPdfA4({
        items: pdfItems,
        className: effectiveClass,
        semester,
        settings,
      });
      showToast(`PDF gabungan ${count} rapor berhasil diunduh: ${filename}`, 'success');
    } catch (err) {
      console.error('Batch export PDF Rapor error:', err);
      showToast('Gagal membuat file PDF gabungan Rapor. Silakan coba lagi.', 'error');
    } finally {
      setDownloadingBatchPdf(false);
    }
  };

  const handleOpenBatchPreview = () => {
    if (batchItems.length === 0) {
      showToast('Belum ada rapor siswa pada cakupan yang dipilih.', 'info');
      return;
    }
    setPreviewStudentId(null);
    setPreviewBatchMode(true);
  };

  return (
    <div className="space-y-4">
      {/* Top Navigation & Periode Card */}
      <div className="no-print overflow-hidden rounded-2xl border border-emerald-200/80 bg-white shadow-xs">
        <div className="bg-[linear-gradient(132deg,#0B2D48_0%,#155E8E_52%,#059669_100%)] p-5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-white">
                RaporKu — Pengolahan Rapor Kurikulum Merdeka
              </h2>
              <p className="mt-0.5 text-xs text-emerald-100/90">
                Kelola TP &amp; KKM, Nilai Rapor, Kelengkapan Rapor, Kokurikuler (8 Dimensi Profil Lulusan), Cetak / Simpan PDF, hingga Rekap Nilai dalam satu tempat.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex h-10 items-center rounded-lg border border-white/25 bg-white/15 px-3 text-xs font-semibold text-white">
                TA {academicYear}
              </div>
              <div className="flex items-center rounded-lg border border-white/25 bg-white/15 p-1">
                {(['Ganjil', 'Genap'] as const).map((sem) => (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => setSemester(sem)}
                    className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors ${
                      semester === sem
                        ? 'bg-white text-emerald-950 shadow-xs'
                        : 'text-emerald-50 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    Sem. {sem}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 7 Sub-menu Navigation */}
        <div className="bg-[linear-gradient(180deg,#F0FDF9_0%,#FFFFFF_65%)] p-5">
          <nav
            className="flex flex-wrap gap-2"
            aria-label="Sub-menu RaporKu"
          >
            {RAPOR_SUB_TABS.map(({ id, label, Icon }) => {
              const isActive = subTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setSubTab(id);
                    if (id !== 'cetak-rapor') {
                      setPreviewStudentId(null);
                      setPreviewBatchMode(false);
                    }
                  }}
                  className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'border border-emerald-200/80 bg-white text-slate-700 hover:bg-emerald-50 hover:text-emerald-950'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Sub-Menu 1: Input TP & KKM */}
      {subTab === 'tp-kkm' && (
        <RaporTpKkmTab
          academicYear={academicYear}
          semester={semester}
          tpConfigs={tpConfigs}
          initialTingkat={activeTingkat}
          uid={uid}
        />
      )}

      {/* Sub-Menu 2: Input Nilai */}
      {subTab === 'input-nilai' && (
        <RaporInputNilaiTab
          settings={settings}
          academicYear={academicYear}
          semester={semester}
          activeClass={effectiveClass}
          onClassChange={onClassChange}
          availableClasses={availableClasses}
          isClassLocked={isClassLocked}
          activeFase={activeFase}
          subjectOptions={subjectOptions}
          selectedSubject={activeSubject}
          onSubjectChange={setSelectedSubject}
          students={classStudents}
          tpConfig={activeTpConfig}
          savedGrades={raporGrades}
          onGoToTpKkm={() => setSubTab('tp-kkm')}
          uid={uid}
        />
      )}

      {/* Sub-Menu 3: Nilai Tersimpan */}
      {subTab === 'nilai-tersimpan' && (
        <RaporSavedGradesTab
          academicYear={academicYear}
          semester={semester}
          activeClass={effectiveClass}
          onClassChange={onClassChange}
          availableClasses={availableClasses}
          isClassLocked={isClassLocked}
          activeFase={activeFase}
          subjectOptions={subjectOptions}
          selectedSubject={activeSubject}
          onSubjectChange={setSelectedSubject}
          students={classStudents}
          tpConfig={activeTpConfig}
          savedGrades={raporGrades}
        />
      )}

      {/* Sub-Menu 4: Input Kelengkapan Rapor */}
      {subTab === 'kelengkapan' && (
        <RaporKelengkapanTab
          settings={settings}
          academicYear={academicYear}
          semester={semester}
          activeClass={effectiveClass}
          onClassChange={onClassChange}
          availableClasses={availableClasses}
          isClassLocked={isClassLocked}
          students={classStudents}
          supplements={raporSupplements}
          raporGrades={raporGrades}
          tpConfigs={tpConfigs}
          customHolidays={customHolidays}
          allAttendanceRecords={allAttendanceRecords}
          uid={uid}
        />
      )}

      {/* Sub-Menu 5: Kokurikuler */}
      {subTab === 'kokurikuler' && (
        <KokurikulerSection
          settings={settings}
          academicYear={academicYear}
          semester={semester}
          showTopHeader={false}
          allStudents={allStudents}
          availableClasses={availableClasses}
          activeClass={effectiveClass}
          onClassChange={onClassChange}
          isClassLocked={isClassLocked}
          activities={kokurikulerActivities}
          classConfigs={kokurikulerClassConfigs}
          records={kokurikulerRecords}
          uid={uid}
        />
      )}

      {/* Sub-Menu 6: Cetak Rapor / Simpan PDF */}
      {subTab === 'cetak-rapor' &&
        (previewStudent ? (
          <RaporSheetPreview
            student={previewStudent}
            className={effectiveClass}
            fase={activeFase}
            academicYear={academicYear}
            semester={semester}
            grades={gradesByStudentForClass[previewStudent.id] || []}
            kokurikulerRecord={kokurikulerByStudentForClass[previewStudent.id]}
            extracurriculars={
              supplementByStudentForClass[previewStudent.id]?.extracurriculars || []
            }
            sick={supplementByStudentForClass[previewStudent.id]?.sick ?? 0}
            permission={supplementByStudentForClass[previewStudent.id]?.permission ?? 0}
            absent={supplementByStudentForClass[previewStudent.id]?.absent ?? 0}
            homeroomNote={
              supplementByStudentForClass[previewStudent.id]?.homeroomNote || ''
            }
            heightCm={supplementByStudentForClass[previewStudent.id]?.heightCm || ''}
            weightKg={supplementByStudentForClass[previewStudent.id]?.weightKg || ''}
            healthHearing={supplementByStudentForClass[previewStudent.id]?.healthHearing || ''}
            healthVision={supplementByStudentForClass[previewStudent.id]?.healthVision || ''}
            healthDental={supplementByStudentForClass[previewStudent.id]?.healthDental || ''}
            achievementAcademic={
              supplementByStudentForClass[previewStudent.id]?.achievementAcademic || ''
            }
            achievementSports={
              supplementByStudentForClass[previewStudent.id]?.achievementSports || ''
            }
            achievementArts={supplementByStudentForClass[previewStudent.id]?.achievementArts || ''}
            academicRankLabel={classRankings[previewStudent.id]?.label || ''}
            settings={settings}
            teacher={activeTeacher}
            issueCity={issueCity}
            issueDateIso={issueDateIso}
            onBack={() => setPreviewStudentId(null)}
          />
        ) : previewBatchMode ? (
          <RaporBatchPreview
            items={batchItems}
            className={effectiveClass}
            fase={activeFase}
            academicYear={academicYear}
            semester={semester}
            settings={settings}
            teacher={activeTeacher}
            issueCity={issueCity}
            issueDateIso={issueDateIso}
            batchScope={batchScope}
            onBatchScopeChange={setBatchScope}
            counts={{
              completed: completedStudents.length,
              withGrades: studentsWithGrades.length,
              all: classStudents.length,
            }}
            onBack={() => {
              setPreviewBatchMode(false);
            }}
          />
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="border-b border-slate-100 pb-4">
                <h3 className="text-base font-bold text-navy-900">
                  Cetak Rapor / Simpan PDF (Format A4 Portrait)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Pilih siswa untuk melihat pratinjau format e-Rapor Kurikulum Merdeka, mencetak langsung, atau mengunduh dokumen PDF satuan maupun gabungan sekaligus.
                </p>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="rapor-cetak-kelas"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Kelas ({activeFase})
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
                      id="rapor-cetak-kelas"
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

                <div>
                  <label
                    htmlFor="rapor-cetak-kota"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Tempat Penetapan Rapor
                  </label>
                  <input
                    id="rapor-cetak-kota"
                    type="text"
                    maxLength={80}
                    value={issueCity}
                    onChange={(e) => setIssueCity(e.target.value)}
                    placeholder="Contoh: Jakarta"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="rapor-cetak-tanggal"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Tanggal Rapor
                  </label>
                  <input
                    id="rapor-cetak-tanggal"
                    type="date"
                    value={issueDateIso}
                    onChange={(e) => setIssueDateIso(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                  />
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Wali Kelas Penandatangan
                  </span>
                  <div className="flex h-10 flex-col justify-center rounded-lg border border-slate-200 bg-slate-50 px-3">
                    <p className="truncate text-xs font-bold text-navy-900">
                      {activeTeacher?.name || 'Belum diatur di Data Master PTK'}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {activeTeacher?.nip ? `NIP. ${activeTeacher.nip}` : 'NIP. -'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Menu Pratinjau Semua / Simpan Semua */}
              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-navy-900">
                      Pratinjau Semua / Simpan Semua Rapor ({effectiveClass})
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      <span className="font-semibold text-emerald-700">
                        {completedStudents.length} selesai lengkap
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{studentsWithGrades.length} sudah ada nilai</span>
                      <span aria-hidden="true"> · </span>
                      <span>{classStudents.length} total siswa</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      id="rapor-batch-scope"
                      aria-label="Pilih cakupan siswa untuk Pratinjau Semua atau Simpan Semua"
                      value={batchScope}
                      onChange={(e) => setBatchScope(e.target.value as RaporBatchScope)}
                      className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-navy-900 focus:outline-none"
                    >
                      <option value="completed">
                        Rapor Selesai / Lengkap ({completedStudents.length} siswa)
                      </option>
                      <option value="with-grades">
                        Sudah Ada Nilai ({studentsWithGrades.length} siswa)
                      </option>
                      <option value="all">
                        Semua Siswa di Kelas ({classStudents.length} siswa)
                      </option>
                    </select>

                    <button
                      type="button"
                      disabled={batchItems.length === 0}
                      onClick={handleOpenBatchPreview}
                      className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-navy-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Eye className="h-4 w-4 shrink-0" />
                      <span>Pratinjau Semua ({batchItems.length})</span>
                    </button>

                    <button
                      type="button"
                      disabled={downloadingBatchPdf || batchItems.length === 0}
                      onClick={handleQuickDownloadBatchPdf}
                      className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <FileDown className="h-4 w-4 shrink-0" />
                      <span>
                        {downloadingBatchPdf
                          ? `Menyimpan PDF (${batchItems.length})...`
                          : `Simpan Semua PDF (${batchItems.length})`}
                      </span>
                    </button>
                  </div>
                </div>

                {batchScope === 'completed' &&
                  completedStudents.length === 0 &&
                  studentsWithGrades.length > 0 && (
                    <p className="mt-2.5 text-xs text-amber-800">
                      Belum ada siswa berstatus <strong>Lengkap</strong> (nilai mapel dan catatan wali kelas terisi). Anda dapat memilih{' '}
                      <strong>Sudah Ada Nilai ({studentsWithGrades.length} siswa)</strong> jika ingin langsung mencetak atau menyimpan rapor yang nilainya sudah masuk.
                    </p>
                  )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white">
              {classStudents.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Belum ada data siswa pada kelas <strong>{effectiveClass}</strong>.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="w-12 px-4 py-3 text-center">No</th>
                        <th className="px-4 py-3 text-left">Nama Peserta Didik</th>
                        <th className="w-36 px-4 py-3 text-left">NISN / NIS</th>
                        <th className="w-32 px-4 py-3 text-center">Mapel Dinilai</th>
                        <th className="w-32 px-4 py-3 text-center">Kokurikuler</th>
                        <th className="w-36 px-4 py-3 text-center">Kelengkapan Rapor</th>
                        <th className="w-72 px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {classStudents.map((stu, idx) => {
                        const stuGrades = gradesByStudentForClass[stu.id] || [];
                        const stuKokurikuler = kokurikulerByStudentForClass[stu.id];
                        const stuSup = supplementByStudentForClass[stu.id];
                        const hasSup = Boolean(stuSup);
                        const hasNote = Boolean(stuSup?.homeroomNote?.trim());
                        const isDownloading = downloadingStudentId === stu.id;

                        return (
                          <tr key={stu.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-3 font-semibold text-slate-900">
                              {stu.name}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600">
                              {stu.nisn || '-'} / {stu.nis || '-'}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                                  stuGrades.length > 0
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {stuGrades.length > 0 && (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                {stuGrades.length} Mapel
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span
                                className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold ${
                                  stuKokurikuler?.deskripsiRaporKokurikuler?.trim() ||
                                  stuKokurikuler?.narrative?.trim()
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {stuKokurikuler?.deskripsiRaporKokurikuler?.trim() ||
                                stuKokurikuler?.narrative?.trim()
                                  ? 'Terisi'
                                  : 'Belum Diisi'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span
                                className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold ${
                                  hasSup && hasNote
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : hasSup
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {hasSup && hasNote
                                  ? 'Lengkap'
                                  : hasSup
                                  ? 'Tersimpan'
                                  : 'Belum Diisi'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setPreviewStudentId(stu.id)}
                                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-navy-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>Pratinjau / Cetak Rapor (PDF)</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isDownloading}
                                  onClick={() => handleQuickDownloadPdf(stu)}
                                  title={`Unduh langsung PDF Rapor ${stu.name}`}
                                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-60"
                                >
                                  <FileDown className="h-3.5 w-3.5" />
                                  <span>{isDownloading ? '...' : 'PDF'}</span>
                                </button>
                              </div>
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
        ))}

      {/* Sub-Menu 7: Rekap Nilai */}
      {subTab === 'rekap-nilai' && (
        <RaporRekapNilaiTab
          settings={settings}
          allStudents={allStudents}
          availableClasses={availableClasses}
          teachersByClass={teachersByClass}
          tpConfigs={tpConfigs}
          raporGrades={raporGrades}
          activeClass={effectiveClass}
          onClassChange={onClassChange}
          teacherRestrictedClass={teacherRestrictedClass}
          isAdmin={isAdmin}
          uid={uid}
          semester={semester}
        />
      )}
    </div>
  );
};
