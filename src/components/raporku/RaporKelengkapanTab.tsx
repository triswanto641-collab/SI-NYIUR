import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CalendarOff,
  Download,
  GraduationCap,
  HeartPulse,
  Loader2,
  Lock,
  MessageSquareText,
  Plus,
  RefreshCw,
  Ruler,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
import { saveRaporSupplementsBatchInFirestore } from '../../services/firestoreService';
import {
  computeClassAcademicRankings,
  EKSTRAKURIKULER_PREDIKAT_OPTIONS,
  generateCatatanWaliKelas,
  getFaseFromClassName,
  getTingkatFromClassName,
  isGradeSixClassName,
  type AttendanceRecord,
  type ClassName,
  type HolidayItem,
  type RaporEkskulItem,
  type RaporGradeRecord,
  type RaporKelengkapanSubTab,
  type RaporPromotionDecision,
  type RaporStudentSupplement,
  type RaporTpConfig,
  type SchoolSettings,
  type Student,
} from '../../types';
import { formatAppErrorMessage } from '../../utils/errorFormatter';
import {
  downloadRaporFisikTemplateExcel,
  downloadRaporKelengkapanTemplateExcel,
  downloadRaporKesehatanTemplateExcel,
  downloadRaporPrestasiTemplateExcel,
  parseRaporFisikExcelBuffer,
  parseRaporKelengkapanExcelBuffer,
  parseRaporKesehatanExcelBuffer,
  parseRaporPrestasiExcelBuffer,
} from '../../utils/excelRaporParser';
import { getEffectiveSchoolDaysInMonth } from '../../utils/holidays';
import {
  callCatatanWaliKelasApi,
  callCatatanWaliKelasBatchApi,
} from '../../utils/modulApi';
import { useToast } from '../Toast';

interface RaporKelengkapanTabProps {
  settings: SchoolSettings;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  availableClasses: ClassName[];
  isClassLocked: boolean;
  students: Student[];
  supplements: RaporStudentSupplement[];
  raporGrades: RaporGradeRecord[];
  tpConfigs?: RaporTpConfig[];
  customHolidays?: HolidayItem[];
  allAttendanceRecords: AttendanceRecord[];
  uid: string;
}

interface SupplementDraft {
  sick: string;
  permission: string;
  absent: string;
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
  promotionDecision: RaporPromotionDecision;
  promotionTargetClass: string;
}

function makeDefaultDraft(defaultAcademicRankLabel = ''): SupplementDraft {
  return {
    sick: '0',
    permission: '0',
    absent: '0',
    extracurriculars: [],
    homeroomNote: '',
    heightCm: '',
    weightKg: '',
    healthHearing: '',
    healthVision: '',
    healthDental: '',
    achievementAcademic: defaultAcademicRankLabel,
    achievementSports: '',
    achievementArts: '',
    promotionDecision: '',
    promotionTargetClass: '',
  };
}

export const RaporKelengkapanTab: React.FC<RaporKelengkapanTabProps> = ({
  settings,
  academicYear,
  semester,
  activeClass,
  onClassChange,
  availableClasses,
  isClassLocked,
  students,
  supplements,
  raporGrades,
  tpConfigs = [],
  customHolidays = [],
  allAttendanceRecords,
  uid,
}) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [innerTab, setInnerTab] = useState<RaporKelengkapanSubTab>('kehadiran');
  const [drafts, setDrafts] = useState<Record<string, SupplementDraft>>({});
  const [classEkskulNames, setClassEkskulNames] = useState<string[]>([
    'Pramuka',
    '',
    '',
    '',
    '',
  ]);
  const [isSaving, setIsSaving] = useState(false);
  const [generatingCatatanBatch, setGeneratingCatatanBatch] = useState(false);
  const [generatingCatatanStudentId, setGeneratingCatatanStudentId] = useState<string | null>(null);

  const hydratedContextRef = useRef<string>('');
  const dirtyStudentIdsRef = useRef<Set<string>>(new Set());
  const catatanAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      catatanAbortRef.current?.abort();
    };
  }, []);

  const isSemesterGenap = semester === 'Genap';
  const isKelasEnam = useMemo(() => isGradeSixClassName(activeClass), [activeClass]);

  // Sembunyikan & reset sub-tab Keputusan saat berpindah ke Semester 1 (Ganjil)
  useEffect(() => {
    if (!isSemesterGenap && innerTab === 'keputusan') {
      setInnerTab('kehadiran');
    }
  }, [isSemesterGenap, innerTab]);

  const savedByStudentId = useMemo(() => {
    const map: Record<string, RaporStudentSupplement> = {};
    supplements.forEach((rec) => {
      if (
        rec.academicYear === academicYear &&
        rec.semester === semester &&
        rec.className === activeClass
      ) {
        map[rec.studentId] = rec;
      }
    });
    return map;
  }, [supplements, academicYear, semester, activeClass]);

  const academicRankings = useMemo(
    () =>
      computeClassAcademicRankings({
        students,
        grades: raporGrades,
        academicYear,
        semester,
        className: activeClass,
      }),
    [students, raporGrades, academicYear, semester, activeClass]
  );

  useEffect(() => {
    const contextKey = `${academicYear}|${semester}|${activeClass}`;
    const isContextSwitch = hydratedContextRef.current !== contextKey;
    if (isContextSwitch) {
      hydratedContextRef.current = contextKey;
      dirtyStudentIdsRef.current = new Set();
    }

    setDrafts((prev) => {
      const next: Record<string, SupplementDraft> = {};
      students.forEach((stu) => {
        if (!isContextSwitch && dirtyStudentIdsRef.current.has(stu.id) && prev[stu.id]) {
          next[stu.id] = prev[stu.id];
          return;
        }
        const existing = savedByStudentId[stu.id];
        const autoRankLabel = academicRankings[stu.id]?.label || '';
        if (existing) {
          next[stu.id] = {
            sick: String(existing.sick ?? 0),
            permission: String(existing.permission ?? 0),
            absent: String(existing.absent ?? 0),
            extracurriculars: (existing.extracurriculars || []).slice(0, 5),
            homeroomNote: existing.homeroomNote || '',
            heightCm: existing.heightCm || '',
            weightKg: existing.weightKg || '',
            healthHearing: existing.healthHearing || '',
            healthVision: existing.healthVision || '',
            healthDental: existing.healthDental || '',
            achievementAcademic: existing.achievementAcademic?.trim() || autoRankLabel,
            achievementSports: existing.achievementSports || '',
            achievementArts: existing.achievementArts || '',
            promotionDecision: existing.promotionDecision || '',
            promotionTargetClass: existing.promotionTargetClass || '',
          };
        } else {
          next[stu.id] = makeDefaultDraft(autoRankLabel);
        }
      });
      return next;
    });
  }, [students, savedByStudentId, academicRankings, activeClass, academicYear, semester]);

  const updateDraft = (studentId: string, updater: (prev: SupplementDraft) => SupplementDraft) => {
    dirtyStudentIdsRef.current.add(studentId);
    setDrafts((prev) => ({
      ...prev,
      [studentId]: updater(prev[studentId] || makeDefaultDraft(academicRankings[studentId]?.label || '')),
    }));
  };

  const activeFase = useMemo(() => getFaseFromClassName(activeClass), [activeClass]);
  const activeTingkat = useMemo(
    () => getTingkatFromClassName(activeClass, activeFase),
    [activeClass, activeFase]
  );

  const defaultKktp = useMemo(() => {
    const exactConfigs = tpConfigs.filter(
      (cfg) =>
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        cfg.tingkat === activeTingkat &&
        Number.isFinite(cfg.kkm)
    );
    const classConfigs =
      exactConfigs.length > 0
        ? exactConfigs
        : tpConfigs.filter(
            (cfg) =>
              cfg.academicYear === academicYear &&
              cfg.semester === semester &&
              !cfg.tingkat &&
              cfg.fase === activeFase &&
              Number.isFinite(cfg.kkm)
          );
    if (classConfigs.length === 0) return 75;
    const sum = classConfigs.reduce((acc, cfg) => acc + Number(cfg.kkm || 75), 0);
    return Math.round(sum / classConfigs.length);
  }, [tpConfigs, academicYear, semester, activeTingkat, activeFase]);

  const totalHariEfektifSemester = useMemo(() => {
    const yearsMatch = academicYear.match(/(\d{4})\D+(\d{4})/);
    const fallbackYear = new Date().getFullYear();
    const startYear = yearsMatch ? Number(yearsMatch[1]) : fallbackYear;
    const endYear = yearsMatch ? Number(yearsMatch[2]) : startYear + 1;
    const targetYear = semester === 'Ganjil' ? startYear : endYear;
    const months = semester === 'Ganjil' ? [7, 8, 9, 10, 11, 12] : [1, 2, 3, 4, 5, 6];
    const total = months.reduce(
      (sum, m) => sum + getEffectiveSchoolDaysInMonth(targetYear, m, customHolidays).effectiveDays,
      0
    );
    return total > 0 ? total : 110;
  }, [academicYear, semester, customHolidays]);

  const buildStudentCatatanPayload = (stu: Student, draft: SupplementDraft) => {
    const nilaiMapel = raporGrades
      .filter(
        (g) =>
          g.academicYear === academicYear &&
          g.semester === semester &&
          g.className === activeClass &&
          g.studentId === stu.id
      )
      .map((g) => ({
        nama: g.subjectName,
        nilai: g.score,
      }));
    const rankLabel = academicRankings[stu.id]?.label || '';
    return {
      nilaiMapel,
      kktp: defaultKktp,
      sakit: Math.max(0, Math.round(Number(draft.sick) || 0)),
      izin: Math.max(0, Math.round(Number(draft.permission) || 0)),
      alpha: Math.max(0, Math.round(Number(draft.absent) || 0)),
      totalHariEfektif: totalHariEfektifSemester,
      prestasi: [
        draft.achievementAcademic.trim() || rankLabel,
        draft.achievementSports.trim(),
        draft.achievementArts.trim(),
      ].filter((item) => item.length > 0 && item !== '-'),
    };
  };

  const buildStudentHomeroomNote = (stu: Student, draft: SupplementDraft): string => {
    const info = buildStudentCatatanPayload(stu, draft);
    return generateCatatanWaliKelas({
      namaSiswa: stu.name,
      nilaiMapel: info.nilaiMapel,
      kktp: info.kktp,
      sakit: info.sakit,
      izin: info.izin,
      alpha: info.alpha,
      totalHariEfektif: info.totalHariEfektif,
      prestasi: info.prestasi,
    });
  };

  const handleGenerateAllCatatan = async () => {
    if (students.length === 0 || generatingCatatanBatch || generatingCatatanStudentId) return;
    catatanAbortRef.current?.abort();
    const controller = new AbortController();
    catatanAbortRef.current = controller;

    setGeneratingCatatanBatch(true);
    try {
      const payloadStudents = students.map((stu) => {
        const cur = drafts[stu.id] || makeDefaultDraft(academicRankings[stu.id]?.label || '');
        const info = buildStudentCatatanPayload(stu, cur);
        return {
          studentId: stu.id,
          studentName: stu.name,
          nilaiMapel: info.nilaiMapel,
          kktp: info.kktp,
          sakit: info.sakit,
          izin: info.izin,
          alpha: info.alpha,
          totalHariEfektif: info.totalHariEfektif,
          prestasi: info.prestasi,
        };
      });

      let aiMap = new Map<string, string>();
      let usedAiCount = 0;
      let fallbackReason = '';

      try {
        const res = await callCatatanWaliKelasBatchApi(
          {
            className: activeClass,
            semester,
            academicYear,
            kktp: defaultKktp,
            totalHariEfektif: totalHariEfektifSemester,
            students: payloadStudents,
          },
          controller.signal
        );
        aiMap = new Map(
          res.items
            .filter((item) => item.studentId && item.note.trim())
            .map((item) => [item.studentId, item.note.trim()])
        );
        students.forEach((stu) => {
          if (aiMap.has(stu.id)) usedAiCount++;
        });
        if (res.partialError) {
          fallbackReason = res.partialError;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        fallbackReason = formatAppErrorMessage(err, 'Layanan AI sedang sibuk.');
      }

      if (controller.signal.aborted) return;

      students.forEach((stu) => dirtyStudentIdsRef.current.add(stu.id));
      setDrafts((prev) => {
        const next = { ...prev };
        students.forEach((stu) => {
          const cur = next[stu.id] || makeDefaultDraft(academicRankings[stu.id]?.label || '');
          const aiNote = aiMap.get(stu.id)?.trim();
          next[stu.id] = {
            ...cur,
            homeroomNote: aiNote || buildStudentHomeroomNote(stu, cur),
          };
        });
        return next;
      });

      const templateCount = students.length - usedAiCount;
      if (usedAiCount === students.length) {
        showToast(
          `Catatan Wali Kelas Gemini AI berhasil disusun untuk ${students.length} siswa kelas ${activeClass}. Klik "Simpan Semua Data" untuk menyimpan.`,
          'success'
        );
      } else if (usedAiCount > 0) {
        const detail = fallbackReason ? ` (${fallbackReason})` : '';
        showToast(
          `Catatan selesai (${usedAiCount} AI Gemini, ${templateCount} template otomatis) untuk ${students.length} siswa kelas ${activeClass}.${detail}`,
          'info'
        );
      } else {
        showToast(
          `${fallbackReason} Catatan disusun menggunakan template otomatis bawaan untuk ${students.length} siswa kelas ${activeClass}.`,
          'info'
        );
      }
    } finally {
      if (catatanAbortRef.current === controller) {
        catatanAbortRef.current = null;
      }
      setGeneratingCatatanBatch(false);
    }
  };

  const handleGenerateSingleCatatan = async (stu: Student) => {
    if (generatingCatatanBatch || generatingCatatanStudentId) return;
    catatanAbortRef.current?.abort();
    const controller = new AbortController();
    catatanAbortRef.current = controller;

    setGeneratingCatatanStudentId(stu.id);
    try {
      const cur = drafts[stu.id] || makeDefaultDraft(academicRankings[stu.id]?.label || '');
      const info = buildStudentCatatanPayload(stu, cur);
      let generated = '';
      let usedAi = false;
      let fallbackReason = '';

      try {
        const res = await callCatatanWaliKelasApi(
          {
            studentName: stu.name,
            className: activeClass,
            semester,
            academicYear,
            nilaiMapel: info.nilaiMapel,
            kktp: info.kktp,
            sakit: info.sakit,
            izin: info.izin,
            alpha: info.alpha,
            totalHariEfektif: info.totalHariEfektif,
            prestasi: info.prestasi,
          },
          controller.signal
        );
        generated = res.note.trim();
        usedAi = Boolean(generated);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        fallbackReason = formatAppErrorMessage(err, 'Layanan AI sedang sibuk.');
        generated = '';
      }

      if (controller.signal.aborted) return;

      const finalNote = generated || buildStudentHomeroomNote(stu, cur);
      updateDraft(stu.id, (p) => ({
        ...p,
        homeroomNote: finalNote,
      }));
      showToast(
        usedAi
          ? `Catatan Wali Kelas Gemini AI untuk ${stu.name} diperbarui.`
          : `${fallbackReason ? `${fallbackReason} ` : ''}Catatan otomatis bawaan untuk ${stu.name} diperbarui.`,
        usedAi ? 'success' : 'info'
      );
    } finally {
      if (catatanAbortRef.current === controller) {
        catatanAbortRef.current = null;
      }
      setGeneratingCatatanStudentId(null);
    }
  };

  const handleSyncFromDailyAttendance = () => {
    if (students.length === 0) return;
    const semesterMonths =
      semester === 'Ganjil'
        ? new Set(['07', '08', '09', '10', '11', '12'])
        : new Set(['01', '02', '03', '04', '05', '06']);

    const counts: Record<string, { S: number; I: number; A: number }> = {};
    students.forEach((s) => {
      counts[s.id] = { S: 0, I: 0, A: 0 };
      dirtyStudentIdsRef.current.add(s.id);
    });

    allAttendanceRecords.forEach((rec) => {
      if (rec.className !== activeClass) return;
      const mm = rec.monthKey.slice(5, 7);
      if (!semesterMonths.has(mm)) return;
      if (!counts[rec.studentId]) return;
      if (rec.status === 'S') counts[rec.studentId].S += 1;
      else if (rec.status === 'I') counts[rec.studentId].I += 1;
      else if (rec.status === 'A') counts[rec.studentId].A += 1;
    });

    setDrafts((prev) => {
      const next = { ...prev };
      students.forEach((stu) => {
        const cur = next[stu.id] || makeDefaultDraft();
        const c = counts[stu.id] || { S: 0, I: 0, A: 0 };
        next[stu.id] = {
          ...cur,
          sick: String(c.S),
          permission: String(c.I),
          absent: String(c.A),
        };
      });
      return next;
    });

    showToast(
      `Rekap ketidakhadiran Semester ${semester} berhasil ditarik dari Absensi Harian. Periksa lalu klik Simpan Data.`,
      'info'
    );
  };

  const handleFillDefaultHealthGood = () => {
    if (students.length === 0) return;
    students.forEach((stu) => dirtyStudentIdsRef.current.add(stu.id));
    setDrafts((prev) => {
      const next = { ...prev };
      students.forEach((stu) => {
        const cur = next[stu.id] || makeDefaultDraft();
        next[stu.id] = {
          ...cur,
          healthHearing: cur.healthHearing.trim() || 'Baik',
          healthVision: cur.healthVision.trim() || 'Baik',
          healthDental: cur.healthDental.trim() || 'Baik',
        };
      });
      return next;
    });
    showToast('Kondisi kesehatan kosong diisi "Baik" untuk seluruh siswa. Klik Simpan Data untuk menyimpan.', 'info');
  };

  const handleSyncAcademicRankings = () => {
    if (students.length === 0) return;
    let updatedCount = 0;
    students.forEach((stu) => {
      if (academicRankings[stu.id]?.label) {
        dirtyStudentIdsRef.current.add(stu.id);
        updatedCount++;
      }
    });
    if (updatedCount === 0) {
      showToast(
        'Belum ada nilai akademik siswa pada semester ini untuk dihitung peringkatnya.',
        'info'
      );
      return;
    }
    setDrafts((prev) => {
      const next = { ...prev };
      students.forEach((stu) => {
        const info = academicRankings[stu.id];
        if (!info?.label) return;
        const cur = next[stu.id] || makeDefaultDraft();
        next[stu.id] = {
          ...cur,
          achievementAcademic: info.label,
        };
      });
      return next;
    });
    showToast(
      `Peringkat akademis otomatis untuk ${updatedCount} siswa berhasil disinkronkan. Klik Simpan Data untuk menyimpan.`,
      'success'
    );
  };

  const handleApplyClassEkskulSlots = () => {
    const validNames = classEkskulNames.map((s) => s.trim()).filter(Boolean).slice(0, 5);
    if (validNames.length === 0) {
      showToast('Isi minimal 1 nama kegiatan ekstrakurikuler terlebih dahulu.', 'error');
      return;
    }
    students.forEach((stu) => dirtyStudentIdsRef.current.add(stu.id));
    setDrafts((prev) => {
      const next = { ...prev };
      students.forEach((stu) => {
        const cur = next[stu.id] || makeDefaultDraft();
        const merged: RaporEkskulItem[] = validNames.map((ekskulName) => {
          const existingItem = cur.extracurriculars.find(
            (e) => e.name.trim().toLowerCase() === ekskulName.toLowerCase()
          );
          return (
            existingItem || {
              name: ekskulName,
              grade: 'Baik',
              description: `Mengikuti kegiatan ekstrakurikuler ${ekskulName} dengan baik.`,
            }
          );
        });
        next[stu.id] = {
          ...cur,
          extracurriculars: merged,
        };
      });
      return next;
    });
    showToast(
      `${validNames.length} jenis ekstrakurikuler diterapkan ke seluruh siswa kelas ${activeClass}.`,
      'success'
    );
  };

  const handleAddStudentEkskul = (studentId: string) => {
    updateDraft(studentId, (cur) => {
      if (cur.extracurriculars.length >= 5) return cur;
      return {
        ...cur,
        extracurriculars: [
          ...cur.extracurriculars,
          { name: '', grade: 'Baik', description: '' },
        ],
      };
    });
  };

  const handleUpdateStudentEkskul = (
    studentId: string,
    slotIdx: number,
    patch: Partial<RaporEkskulItem>
  ) => {
    updateDraft(studentId, (cur) => ({
      ...cur,
      extracurriculars: cur.extracurriculars.map((item, idx) =>
        idx === slotIdx ? { ...item, ...patch } : item
      ),
    }));
  };

  const handleRemoveStudentEkskul = (studentId: string, slotIdx: number) => {
    updateDraft(studentId, (cur) => ({
      ...cur,
      extracurriculars: cur.extracurriculars.filter((_, idx) => idx !== slotIdx),
    }));
  };

  const handleDownloadTemplate = () => {
    if (students.length === 0) {
      showToast('Belum ada siswa pada kelas ini.', 'info');
      return;
    }

    if (innerTab === 'fisik') {
      const filename = downloadRaporFisikTemplateExcel({
        schoolName: settings.schoolName,
        className: activeClass,
        academicYear,
        semester,
        students,
        draftsByStudent: drafts,
      });
      showToast(`Format Excel Tinggi & Berat Badan diunduh: ${filename}`, 'success');
      return;
    }

    if (innerTab === 'kesehatan') {
      const filename = downloadRaporKesehatanTemplateExcel({
        schoolName: settings.schoolName,
        className: activeClass,
        academicYear,
        semester,
        students,
        draftsByStudent: drafts,
      });
      showToast(`Format Excel Kondisi Kesehatan diunduh: ${filename}`, 'success');
      return;
    }

    if (innerTab === 'prestasi') {
      const filename = downloadRaporPrestasiTemplateExcel({
        schoolName: settings.schoolName,
        className: activeClass,
        academicYear,
        semester,
        students,
        draftsByStudent: drafts,
      });
      showToast(`Format Excel Prestasi Siswa diunduh: ${filename}`, 'success');
      return;
    }

    const filename = downloadRaporKelengkapanTemplateExcel({
      schoolName: settings.schoolName,
      className: activeClass,
      academicYear,
      semester,
      students,
      draftsByStudent: drafts,
    });
    showToast(`Format Excel Kelengkapan Rapor diunduh: ${filename}`, 'success');
  };

  const buildStudentLookup = () => {
    const byNisn = new Map<string, Student>();
    const byNis = new Map<string, Student>();
    const byName = new Map<string, Student>();
    students.forEach((stu) => {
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
    return (row: { nisn: string; nis: string; name: string }) => {
      const cleanRowNisn = row.nisn.trim();
      const cleanRowNis = row.nis.trim();
      const cleanRowName = row.name.trim().toLowerCase().replace(/\s+/g, ' ');
      return (
        (cleanRowNisn && cleanRowNisn !== '-' && !/^0+$/.test(cleanRowNisn)
          ? byNisn.get(cleanRowNisn)
          : undefined) ||
        (cleanRowNis && cleanRowNis !== '-' && !/^0+$/.test(cleanRowNis)
          ? byNis.get(cleanRowNis)
          : undefined) ||
        byName.get(cleanRowName)
      );
    };
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const matchStudent = buildStudentLookup();

      if (innerTab === 'fisik') {
        const { rows } = parseRaporFisikExcelBuffer(buffer, file.name);
        const patches: Record<string, (typeof rows)[number]> = {};
        let matchedCount = 0;
        rows.forEach((row) => {
          const matched = matchStudent(row);
          if (!matched) return;
          matchedCount++;
          patches[matched.id] = row;
          dirtyStudentIdsRef.current.add(matched.id);
        });
        if (matchedCount === 0) {
          showToast('Tidak ada data siswa pada file Excel yang cocok dengan kelas aktif.', 'error');
          return;
        }
        setDrafts((prev) => {
          const next = { ...prev };
          Object.entries(patches).forEach(([studentId, row]) => {
            const cur = next[studentId] || makeDefaultDraft();
            next[studentId] = {
              ...cur,
              heightCm: row.heightCm !== null ? row.heightCm : cur.heightCm,
              weightKg: row.weightKg !== null ? row.weightKg : cur.weightKg,
            };
          });
          return next;
        });
        showToast(
          `Data Tinggi & Berat Badan untuk ${matchedCount} siswa berhasil diimpor. Klik Simpan Data untuk menyimpan permanen.`,
          'success'
        );
        return;
      }

      if (innerTab === 'kesehatan') {
        const { rows } = parseRaporKesehatanExcelBuffer(buffer, file.name);
        const patches: Record<string, (typeof rows)[number]> = {};
        let matchedCount = 0;
        rows.forEach((row) => {
          const matched = matchStudent(row);
          if (!matched) return;
          matchedCount++;
          patches[matched.id] = row;
          dirtyStudentIdsRef.current.add(matched.id);
        });
        if (matchedCount === 0) {
          showToast('Tidak ada data siswa pada file Excel yang cocok dengan kelas aktif.', 'error');
          return;
        }
        setDrafts((prev) => {
          const next = { ...prev };
          Object.entries(patches).forEach(([studentId, row]) => {
            const cur = next[studentId] || makeDefaultDraft();
            next[studentId] = {
              ...cur,
              healthHearing: row.healthHearing !== null ? row.healthHearing : cur.healthHearing,
              healthVision: row.healthVision !== null ? row.healthVision : cur.healthVision,
              healthDental: row.healthDental !== null ? row.healthDental : cur.healthDental,
            };
          });
          return next;
        });
        showToast(
          `Data Kondisi Kesehatan untuk ${matchedCount} siswa berhasil diimpor. Klik Simpan Data untuk menyimpan permanen.`,
          'success'
        );
        return;
      }

      if (innerTab === 'prestasi') {
        const { rows } = parseRaporPrestasiExcelBuffer(buffer, file.name);
        const patches: Record<string, (typeof rows)[number]> = {};
        let matchedCount = 0;
        rows.forEach((row) => {
          const matched = matchStudent(row);
          if (!matched) return;
          matchedCount++;
          patches[matched.id] = row;
          dirtyStudentIdsRef.current.add(matched.id);
        });
        if (matchedCount === 0) {
          showToast('Tidak ada data siswa pada file Excel yang cocok dengan kelas aktif.', 'error');
          return;
        }
        setDrafts((prev) => {
          const next = { ...prev };
          Object.entries(patches).forEach(([studentId, row]) => {
            const cur = next[studentId] || makeDefaultDraft();
            next[studentId] = {
              ...cur,
              achievementAcademic:
                row.achievementAcademic !== null ? row.achievementAcademic : cur.achievementAcademic,
              achievementSports:
                row.achievementSports !== null ? row.achievementSports : cur.achievementSports,
              achievementArts:
                row.achievementArts !== null ? row.achievementArts : cur.achievementArts,
            };
          });
          return next;
        });
        showToast(
          `Data Prestasi untuk ${matchedCount} siswa berhasil diimpor. Klik Simpan Data untuk menyimpan permanen.`,
          'success'
        );
        return;
      }

      const { rows } = parseRaporKelengkapanExcelBuffer(buffer, file.name);
      const patchesByStudentId: Record<string, (typeof rows)[number]> = {};
      let matchedCount = 0;

      rows.forEach((row) => {
        const matched = matchStudent(row);
        if (!matched) return;
        matchedCount++;
        patchesByStudentId[matched.id] = row;
        dirtyStudentIdsRef.current.add(matched.id);
      });

      if (matchedCount > 0) {
        setDrafts((prev) => {
          const next = { ...prev };
          Object.entries(patchesByStudentId).forEach(([studentId, row]) => {
            const cur = next[studentId] || makeDefaultDraft();
            next[studentId] = {
              ...cur,
              sick: row.sick !== null ? String(row.sick) : cur.sick,
              permission: row.permission !== null ? String(row.permission) : cur.permission,
              absent: row.absent !== null ? String(row.absent) : cur.absent,
              extracurriculars: row.hasExtracurricularCols
                ? row.extracurriculars.slice(0, 5)
                : cur.extracurriculars,
              homeroomNote:
                row.homeroomNote !== null ? row.homeroomNote : cur.homeroomNote,
            };
          });
          return next;
        });
      }

      if (matchedCount === 0) {
        showToast(
          'Tidak ada data siswa pada file Excel yang cocok dengan kelas aktif.',
          'error'
        );
      } else {
        showToast(
          `Data kelengkapan untuk ${matchedCount} siswa berhasil diimpor. Klik Simpan Data untuk menyimpan permanen.`,
          'success'
        );
      }
    } catch (err) {
      showToast(formatAppErrorMessage(err, 'Gagal membaca file Excel.'), 'error');
    }
  };

  const handleSaveAll = async () => {
    if (students.length === 0) {
      showToast('Belum ada data siswa pada kelas ini.', 'info');
      return;
    }

    const entriesToSave = [];
    for (const stu of students) {
      const d = drafts[stu.id] || makeDefaultDraft(academicRankings[stu.id]?.label || '');
      const parseNonNeg = (raw: string) => {
        const n = Number(raw);
        if (!Number.isFinite(n)) return 0;
        return Math.max(0, Math.min(365, Math.round(n)));
      };

      const sick = parseNonNeg(d.sick);
      const permission = parseNonNeg(d.permission);
      const absent = parseNonNeg(d.absent);
      const extracurriculars = (d.extracurriculars || [])
        .filter((item) => item.name.trim().length > 0)
        .slice(0, 5)
        .map((item) => ({
          name: item.name.trim().slice(0, 80),
          grade: (item.grade || '').trim().slice(0, 40) || 'Baik',
          description: (item.description || '').trim().slice(0, 300),
        }));
      const homeroomNote = d.homeroomNote.trim().slice(0, 1500);
      const heightCm = d.heightCm.trim().slice(0, 20);
      const weightKg = d.weightKg.trim().slice(0, 20);
      const healthHearing = d.healthHearing.trim().slice(0, 80);
      const healthVision = d.healthVision.trim().slice(0, 80);
      const healthDental = d.healthDental.trim().slice(0, 80);
      const achievementAcademic = (
        d.achievementAcademic.trim() ||
        academicRankings[stu.id]?.label ||
        ''
      ).slice(0, 160);
      const achievementSports = d.achievementSports.trim().slice(0, 160);
      const achievementArts = d.achievementArts.trim().slice(0, 160);
      const rawDecision = d.promotionDecision || '';
      const promotionDecision: RaporPromotionDecision = isSemesterGenap
        ? isKelasEnam
          ? rawDecision === 'lulus' || rawDecision === 'tidak_lulus'
            ? rawDecision
            : ''
          : rawDecision === 'naik' || rawDecision === 'tidak_naik'
            ? rawDecision
            : ''
        : '';
      const promotionTargetClass =
        isSemesterGenap && !isKelasEnam && promotionDecision === 'naik'
          ? d.promotionTargetClass.trim().slice(0, 40)
          : '';
      const existingRecord = savedByStudentId[stu.id];

      if (existingRecord) {
        const existingEkskul = (existingRecord.extracurriculars || []).slice(0, 5);
        const sameEkskul =
          existingEkskul.length === extracurriculars.length &&
          existingEkskul.every(
            (ex, idx) =>
              (ex.name || '') === extracurriculars[idx].name &&
              (ex.grade || 'Baik') === extracurriculars[idx].grade &&
              (ex.description || '') === extracurriculars[idx].description
          );
        const cleanStudentName = (stu.name || 'Siswa').trim().slice(0, 120) || 'Siswa';
        const cleanNis = (stu.nis || '-').trim().slice(0, 30) || '-';
        const cleanNisn = (stu.nisn || '-').trim().slice(0, 30) || '-';

        const isUnchanged =
          existingRecord.className === activeClass &&
          existingRecord.studentName === cleanStudentName &&
          existingRecord.nis === cleanNis &&
          existingRecord.nisn === cleanNisn &&
          (existingRecord.sick ?? 0) === sick &&
          (existingRecord.permission ?? 0) === permission &&
          (existingRecord.absent ?? 0) === absent &&
          sameEkskul &&
          (existingRecord.homeroomNote || '') === homeroomNote &&
          (existingRecord.heightCm || '') === heightCm &&
          (existingRecord.weightKg || '') === weightKg &&
          (existingRecord.healthHearing || '') === healthHearing &&
          (existingRecord.healthVision || '') === healthVision &&
          (existingRecord.healthDental || '') === healthDental &&
          (existingRecord.achievementAcademic || '') === achievementAcademic &&
          (existingRecord.achievementSports || '') === achievementSports &&
          (existingRecord.achievementArts || '') === achievementArts &&
          (existingRecord.promotionDecision || '') === promotionDecision &&
          (existingRecord.promotionTargetClass || '') === promotionTargetClass;

        if (isUnchanged) continue;
      } else {
        const hasAnyData =
          sick > 0 ||
          permission > 0 ||
          absent > 0 ||
          extracurriculars.length > 0 ||
          homeroomNote !== '' ||
          heightCm !== '' ||
          weightKg !== '' ||
          healthHearing !== '' ||
          healthVision !== '' ||
          healthDental !== '' ||
          achievementAcademic !== '' ||
          achievementSports !== '' ||
          achievementArts !== '' ||
          promotionDecision !== '' ||
          promotionTargetClass !== '';

        if (!hasAnyData && !dirtyStudentIdsRef.current.has(stu.id)) {
          continue;
        }
      }

      entriesToSave.push({
        student: stu,
        sick,
        permission,
        absent,
        extracurriculars,
        homeroomNote,
        heightCm,
        weightKg,
        healthHearing,
        healthVision,
        healthDental,
        achievementAcademic,
        achievementSports,
        achievementArts,
        promotionDecision,
        promotionTargetClass,
        existingRecord,
      });
    }

    if (entriesToSave.length === 0) {
      dirtyStudentIdsRef.current.clear();
      showToast('Semua data kelengkapan siswa sudah tersimpan (tidak ada perubahan).', 'info');
      return;
    }

    setIsSaving(true);
    try {
      const count = await saveRaporSupplementsBatchInFirestore({
        academicYear,
        semester,
        className: activeClass,
        entries: entriesToSave,
        uid,
      });
      dirtyStudentIdsRef.current.clear();
      showToast(
        `Kelengkapan Rapor (${count} perubahan siswa ${activeClass}) berhasil disimpan.`,
        'success'
      );
    } catch (err) {
      console.error('Save RaporKu supplements error:', err);
      showToast(
        formatAppErrorMessage(err, 'Gagal menyimpan Kelengkapan Rapor. Silakan coba lagi.'),
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-navy-900">Input Kelengkapan Rapor</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Kelola data Kehadiran, Ekstrakurikuler, Tinggi &amp; Berat Badan, Kondisi Kesehatan, Prestasi, Catatan Wali Kelas{isSemesterGenap ? (isKelasEnam ? ', dan Keputusan Kelulusan' : ', dan Kenaikan Kelas') : ''} secara manual atau via Excel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Download className="h-4 w-4 text-emerald-600" />
              <span>Unduh Format Excel</span>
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
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Upload className="h-4 w-4 text-sky-600" />
              <span>Impor Data</span>
            </button>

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
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div className="w-full sm:w-56">
            <label
              htmlFor="rapor-kelengkapan-kelas"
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
                id="rapor-kelengkapan-kelas"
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

          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1">
            {(
              [
                { id: 'kehadiran', label: 'Kehadiran', Icon: CalendarOff },
                { id: 'ekskul', label: 'Ekstrakurikuler', Icon: Award },
                { id: 'fisik', label: 'Tinggi & Berat Badan', Icon: Ruler },
                { id: 'kesehatan', label: 'Kondisi Kesehatan', Icon: HeartPulse },
                { id: 'prestasi', label: 'Prestasi', Icon: Trophy },
                { id: 'catatan', label: 'Catatan Wali Kelas', Icon: MessageSquareText },
                ...(isSemesterGenap
                  ? [
                      {
                        id: 'keputusan' as const,
                        label: isKelasEnam ? 'Kelulusan' : 'Kenaikan Kelas',
                        Icon: GraduationCap,
                      },
                    ]
                  : []),
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = innerTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setInnerTab(id)}
                  className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-navy-900 text-white'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Section 1: Kehadiran */}
      {innerTab === 'kehadiran' && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <div>
              <p className="text-sm font-bold text-navy-900">
                Rekap Ketidakhadiran — {activeClass}
              </p>
              <p className="text-xs text-slate-500">
                Isi jumlah hari Sakit, Izin, dan Tanpa Keterangan secara manual atau tarik otomatis dari Absensi Harian.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSyncFromDailyAttendance}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-navy-900 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Tarik dari Absensi Harian</span>
            </button>
          </div>

          {students.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada siswa di kelas {activeClass}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="w-12 px-4 py-3 text-center">No</th>
                    <th className="px-4 py-3 text-left">Nama</th>
                    <th className="w-36 px-4 py-3 text-left">NISN / NIS</th>
                    <th className="w-32 px-4 py-3 text-center">Sakit (Hari)</th>
                    <th className="w-32 px-4 py-3 text-center">Izin (Hari)</th>
                    <th className="w-40 px-4 py-3 text-center">Tanpa Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {students.map((stu, idx) => {
                    const d = drafts[stu.id] || makeDefaultDraft();
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{stu.name}</td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-600">
                          {stu.nisn || '-'} / {stu.nis || '-'}
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            max={365}
                            value={d.sick}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({ ...p, sick: e.target.value }))
                            }
                            aria-label={`Sakit ${stu.name}`}
                            className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-center font-mono text-sm font-semibold tabular-nums text-slate-900 focus:border-navy-900 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            max={365}
                            value={d.permission}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({ ...p, permission: e.target.value }))
                            }
                            aria-label={`Izin ${stu.name}`}
                            className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-center font-mono text-sm font-semibold tabular-nums text-slate-900 focus:border-navy-900 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            max={365}
                            value={d.absent}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({ ...p, absent: e.target.value }))
                            }
                            aria-label={`Tanpa Keterangan ${stu.name}`}
                            className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-center font-mono text-sm font-semibold tabular-nums text-slate-900 focus:border-navy-900 focus:outline-none"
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
      )}

      {/* Section 2: Nilai Ekstrakurikuler (maks. 5) */}
      {innerTab === 'ekskul' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-navy-900">
                  Pengaturan Cepat Nama Ekstrakurikuler Kelas (Maksimal 5 Ekskul)
                </p>
                <p className="text-xs text-slate-500">
                  Opsional: isi nama ekskul kelas lalu klik terapkan agar langsung muncul di setiap baris siswa.
                </p>
              </div>
              <button
                type="button"
                onClick={handleApplyClassEkskulSlots}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Terapkan ke Semua Siswa</span>
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-5">
              {classEkskulNames.map((val, idx) => (
                <input
                  key={idx}
                  type="text"
                  maxLength={80}
                  value={val}
                  onChange={(e) =>
                    setClassEkskulNames((prev) =>
                      prev.map((item, i) => (i === idx ? e.target.value : item))
                    )
                  }
                  placeholder={`Ekskul ${idx + 1}`}
                  className="h-9 rounded-lg border border-slate-300 px-3 text-xs text-slate-800 focus:border-navy-900 focus:outline-none"
                />
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white">
            {students.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Belum ada siswa di kelas {activeClass}.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {students.map((stu, idx) => {
                  const d = drafts[stu.id] || makeDefaultDraft();
                  return (
                    <div key={stu.id} className="p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 font-mono text-xs font-bold tabular-nums text-navy-900">
                            {idx + 1}
                          </span>
                          <div>
                            <p className="text-sm font-bold text-slate-900">{stu.name}</p>
                            <p className="font-mono text-[11px] tabular-nums text-slate-500">
                              NISN: {stu.nisn || '-'} · NIS: {stu.nis || '-'}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={d.extracurriculars.length >= 5}
                          onClick={() => handleAddStudentEkskul(stu.id)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Tambah Ekskul ({d.extracurriculars.length}/5)</span>
                        </button>
                      </div>

                      {d.extracurriculars.length === 0 ? (
                        <p className="mt-2.5 text-xs text-slate-400">
                          Belum ada data ekstrakurikuler untuk siswa ini.
                        </p>
                      ) : (
                        <div className="mt-3 space-y-2">
                          {d.extracurriculars.map((item, slotIdx) => (
                            <div
                              key={slotIdx}
                              className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-[1.2fr_150px_1.8fr_36px]"
                            >
                              <input
                                type="text"
                                maxLength={80}
                                value={item.name}
                                onChange={(e) =>
                                  handleUpdateStudentEkskul(stu.id, slotIdx, {
                                    name: e.target.value,
                                  })
                                }
                                placeholder={`Nama Ekskul ${slotIdx + 1}`}
                                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
                              />
                              <select
                                value={item.grade}
                                onChange={(e) =>
                                  handleUpdateStudentEkskul(stu.id, slotIdx, {
                                    grade: e.target.value,
                                  })
                                }
                                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-navy-900 focus:border-navy-900 focus:outline-none"
                              >
                                {EKSTRAKURIKULER_PREDIKAT_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                maxLength={300}
                                value={item.description}
                                onChange={(e) =>
                                  handleUpdateStudentEkskul(stu.id, slotIdx, {
                                    description: e.target.value,
                                  })
                                }
                                placeholder="Keterangan capaian ekstrakurikuler..."
                                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-navy-900 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveStudentEkskul(stu.id, slotIdx)}
                                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                                title="Hapus ekskul ini"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Section 3: Tinggi dan Berat Badan */}
      {innerTab === 'fisik' && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <p className="text-sm font-bold text-navy-900">
              Tinggi dan Berat Badan — {activeClass}
            </p>
            <p className="text-xs text-slate-500">
              Input data Tinggi Badan (cm) dan Berat Badan (kg) peserta didik untuk ditampilkan pada Blok D Cetak Rapor.
            </p>
          </div>

          {students.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada siswa di kelas {activeClass}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="w-12 px-4 py-3 text-center">No</th>
                    <th className="px-4 py-3 text-left">Nama</th>
                    <th className="w-40 px-4 py-3 text-left">NISN / NIS</th>
                    <th className="w-44 px-4 py-3 text-center">Tinggi Badan (cm)</th>
                    <th className="w-44 px-4 py-3 text-center">Berat Badan (kg)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {students.map((stu, idx) => {
                    const d = drafts[stu.id] || makeDefaultDraft();
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{stu.name}</td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-600">
                          {stu.nisn || '-'} / {stu.nis || '-'}
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="text"
                            maxLength={20}
                            value={d.heightCm}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({ ...p, heightCm: e.target.value }))
                            }
                            placeholder="Contoh: 132"
                            aria-label={`Tinggi Badan ${stu.name}`}
                            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-center font-mono text-sm font-semibold text-slate-900 focus:border-navy-900 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="text"
                            maxLength={20}
                            value={d.weightKg}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({ ...p, weightKg: e.target.value }))
                            }
                            placeholder="Contoh: 28"
                            aria-label={`Berat Badan ${stu.name}`}
                            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-center font-mono text-sm font-semibold text-slate-900 focus:border-navy-900 focus:outline-none"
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
      )}

      {/* Section 4: Kondisi Kesehatan */}
      {innerTab === 'kesehatan' && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <div>
              <p className="text-sm font-bold text-navy-900">
                Kondisi Kesehatan — {activeClass}
              </p>
              <p className="text-xs text-slate-500">
                Catat pemeriksaan kesehatan Pendengaran, Penglihatan, dan Gigi siswa untuk Blok E Cetak Rapor.
              </p>
            </div>
            <button
              type="button"
              onClick={handleFillDefaultHealthGood}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-navy-900 hover:bg-slate-50"
            >
              <HeartPulse className="h-3.5 w-3.5 text-emerald-600" />
              <span>Isi &quot;Baik&quot; untuk Kolom Kosong</span>
            </button>
          </div>

          {students.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada siswa di kelas {activeClass}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="w-12 px-4 py-3 text-center">No</th>
                    <th className="px-4 py-3 text-left">Nama</th>
                    <th className="w-36 px-4 py-3 text-left">NISN / NIS</th>
                    <th className="w-44 px-4 py-3 text-left">Pendengaran</th>
                    <th className="w-44 px-4 py-3 text-left">Penglihatan</th>
                    <th className="w-44 px-4 py-3 text-left">Gigi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {students.map((stu, idx) => {
                    const d = drafts[stu.id] || makeDefaultDraft();
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{stu.name}</td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-600">
                          {stu.nisn || '-'} / {stu.nis || '-'}
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="text"
                            maxLength={80}
                            value={d.healthHearing}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({
                                ...p,
                                healthHearing: e.target.value,
                              }))
                            }
                            placeholder="Baik"
                            aria-label={`Pendengaran ${stu.name}`}
                            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="text"
                            maxLength={80}
                            value={d.healthVision}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({
                                ...p,
                                healthVision: e.target.value,
                              }))
                            }
                            placeholder="Baik"
                            aria-label={`Penglihatan ${stu.name}`}
                            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="text"
                            maxLength={80}
                            value={d.healthDental}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({
                                ...p,
                                healthDental: e.target.value,
                              }))
                            }
                            placeholder="Baik"
                            aria-label={`Gigi ${stu.name}`}
                            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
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
      )}

      {/* Section 5: Prestasi (Akademis Otomatis + Olahraga + Kesenian) */}
      {innerTab === 'prestasi' && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <div>
              <p className="text-sm font-bold text-navy-900">
                Prestasi Siswa — {activeClass}
              </p>
              <p className="text-xs text-slate-500">
                Kolom <strong>Akademis</strong> menghitung peringkat kelas otomatis dari nilai rapor tersimpan, sedangkan <strong>Olahraga</strong> &amp; <strong>Kesenian</strong> dapat diisi manual atau melalui Excel.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSyncAcademicRankings}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-navy-900 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5 text-emerald-600" />
              <span>Sinkronkan Peringkat Akademis</span>
            </button>
          </div>

          {students.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada siswa di kelas {activeClass}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="w-12 px-4 py-3 text-center">No</th>
                    <th className="w-52 px-4 py-3 text-left">Nama Siswa</th>
                    <th className="w-64 px-4 py-3 text-left">Akademis (Otomatis / Edit)</th>
                    <th className="px-4 py-3 text-left">Olahraga</th>
                    <th className="px-4 py-3 text-left">Kesenian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {students.map((stu, idx) => {
                    const d = drafts[stu.id] || makeDefaultDraft();
                    const rankInfo = academicRankings[stu.id];
                    return (
                      <tr key={stu.id} className="align-top hover:bg-slate-50/60">
                        <td className="px-4 py-3 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{stu.name}</p>
                          <p className="font-mono text-[11px] tabular-nums text-slate-500">
                            NISN: {stu.nisn || '-'}
                          </p>
                          {rankInfo?.label ? (
                            <span className="mt-1 inline-flex items-center rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              {rankInfo.label} (Rata-rata {rankInfo.averageScore})
                            </span>
                          ) : (
                            <span className="mt-1 inline-block text-[11px] text-slate-400">
                              Belum ada nilai rapor
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            maxLength={160}
                            value={d.achievementAcademic}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({
                                ...p,
                                achievementAcademic: e.target.value,
                              }))
                            }
                            placeholder={rankInfo?.label || 'Contoh: Peringkat 1 / Juara Lomba Sains'}
                            aria-label={`Prestasi Akademis ${stu.name}`}
                            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            maxLength={160}
                            value={d.achievementSports}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({
                                ...p,
                                achievementSports: e.target.value,
                              }))
                            }
                            placeholder="-"
                            aria-label={`Prestasi Olahraga ${stu.name}`}
                            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            maxLength={160}
                            value={d.achievementArts}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({
                                ...p,
                                achievementArts: e.target.value,
                              }))
                            }
                            placeholder="-"
                            aria-label={`Prestasi Kesenian ${stu.name}`}
                            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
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
      )}

      {/* Section 6: Catatan Wali Kelas */}
      {innerTab === 'catatan' && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <p className="text-sm font-bold text-navy-900">
                Catatan Wali Kelas — {activeClass}
              </p>
              <p className="text-xs text-slate-500">
                Susun catatan otomatis berdasarkan nilai rapor (KKM {defaultKktp}), kehadiran ({totalHariEfektifSemester} hari efektif), dan prestasi, lalu edit bebas bila perlu.
              </p>
            </div>
            {students.length > 0 && (
              <button
                type="button"
                disabled={generatingCatatanBatch || Boolean(generatingCatatanStudentId)}
                onClick={handleGenerateAllCatatan}
                className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-800 transition-colors hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {generatingCatatanBatch ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                )}
                <span>
                  {generatingCatatanBatch
                    ? 'Menyusun Catatan AI...'
                    : 'Generate Otomatis Semua Siswa (AI)'}
                </span>
              </button>
            )}
          </div>

          {students.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada siswa di kelas {activeClass}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="w-12 px-4 py-3 text-center">No</th>
                    <th className="w-52 px-4 py-3 text-left">Nama</th>
                    <th className="w-36 px-4 py-3 text-left">NISN / NIS</th>
                    <th className="px-4 py-3 text-left">Catatan Wali Kelas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {students.map((stu, idx) => {
                    const d = drafts[stu.id] || makeDefaultDraft();
                    const isGeneratingThis = generatingCatatanStudentId === stu.id;
                    return (
                      <tr key={stu.id} className="align-top hover:bg-slate-50/60">
                        <td className="px-4 py-3 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{stu.name}</td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600">
                          {stu.nisn || '-'} / {stu.nis || '-'}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="space-y-1.5">
                            <textarea
                              rows={3}
                              maxLength={1500}
                              value={d.homeroomNote}
                              onChange={(e) =>
                                updateDraft(stu.id, (p) => ({
                                  ...p,
                                  homeroomNote: e.target.value,
                                }))
                              }
                              placeholder={`Tuliskan catatan wali kelas untuk ${stu.name} atau klik Buat Otomatis...`}
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 focus:border-navy-900 focus:outline-none"
                            />
                            <div className="flex justify-end">
                              <button
                                type="button"
                                disabled={generatingCatatanBatch || Boolean(generatingCatatanStudentId)}
                                onClick={() => handleGenerateSingleCatatan(stu)}
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/70 px-2.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {isGeneratingThis ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Sparkles className="h-3 w-3" />
                                )}
                                <span>
                                  {isGeneratingThis ? 'Menyusun...' : 'Buat Otomatis (AI)'}
                                </span>
                              </button>
                            </div>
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
      )}

      {/* Section 7: Keputusan Kenaikan Kelas / Kelulusan (Khusus Semester 2 / Genap) */}
      {isSemesterGenap && innerTab === 'keputusan' && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <p className="text-sm font-bold text-navy-900">
                {isKelasEnam
                  ? `Keputusan Kelulusan — ${activeClass}`
                  : `Keputusan Kenaikan Kelas — ${activeClass}`}
              </p>
              <p className="text-xs text-slate-500">
                {isKelasEnam
                  ? 'Khusus Semester 2 (Genap) Kelas 6. Pilihan Lulus / Tidak Lulus akan tercetak otomatis pada rapor siswa.'
                  : 'Khusus Semester 2 (Genap). Pilihan Naik Kelas / Tidak Naik Kelas akan tercetak otomatis pada rapor siswa.'}
              </p>
            </div>

            {students.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const defaultDecision: RaporPromotionDecision = isKelasEnam ? 'lulus' : 'naik';
                    students.forEach((stu) => {
                      dirtyStudentIdsRef.current.add(stu.id);
                    });
                    setDrafts((prev) => {
                      const next = { ...prev };
                      students.forEach((stu) => {
                        const existingDraft =
                          next[stu.id] || makeDefaultDraft(academicRankings[stu.id]?.label || '');
                        next[stu.id] = {
                          ...existingDraft,
                          promotionDecision: defaultDecision,
                          promotionTargetClass: isKelasEnam
                            ? ''
                            : existingDraft.promotionTargetClass,
                        };
                      });
                      return next;
                    });
                    showToast(
                      isKelasEnam
                        ? `Semua siswa ${activeClass} disetel Lulus. Jangan lupa klik Simpan Data.`
                        : `Semua siswa ${activeClass} disetel Naik Kelas. Jangan lupa klik Simpan Data.`,
                      'info'
                    );
                  }}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                >
                  <GraduationCap className="h-3.5 w-3.5 text-emerald-700" />
                  <span>{isKelasEnam ? 'Setel Semua Lulus' : 'Setel Semua Naik Kelas'}</span>
                </button>
              </div>
            )}
          </div>

          {students.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada siswa di kelas {activeClass}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="w-12 px-4 py-3 text-center">No</th>
                    <th className="w-56 px-4 py-3 text-left">Nama</th>
                    <th className="w-36 px-4 py-3 text-left">NISN / NIS</th>
                    <th className="px-4 py-3 text-left">
                      {isKelasEnam ? 'Keputusan Kelulusan' : 'Keputusan Kenaikan Kelas'}
                    </th>
                    {!isKelasEnam && (
                      <th className="w-56 px-4 py-3 text-left">Tujuan Kelas</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {students.map((stu, idx) => {
                    const d = drafts[stu.id] || makeDefaultDraft();
                    const positiveValue: RaporPromotionDecision = isKelasEnam ? 'lulus' : 'naik';
                    const negativeValue: RaporPromotionDecision = isKelasEnam
                      ? 'tidak_lulus'
                      : 'tidak_naik';
                    const isPositive = d.promotionDecision === positiveValue;
                    const isNegative = d.promotionDecision === negativeValue;

                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{stu.name}</td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600">
                          {stu.nisn || '-'} / {stu.nis || '-'}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(stu.id, (p) => ({
                                  ...p,
                                  promotionDecision: positiveValue,
                                  promotionTargetClass: isKelasEnam
                                    ? ''
                                    : p.promotionTargetClass,
                                }))
                              }
                              className={`inline-flex h-8 items-center rounded-lg border px-3 text-xs font-semibold transition-colors ${
                                isPositive
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800'
                              }`}
                            >
                              {isKelasEnam ? 'Lulus' : 'Naik Kelas'}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(stu.id, (p) => ({
                                  ...p,
                                  promotionDecision: negativeValue,
                                  promotionTargetClass: '',
                                }))
                              }
                              className={`inline-flex h-8 items-center rounded-lg border px-3 text-xs font-semibold transition-colors ${
                                isNegative
                                  ? 'border-rose-600 bg-rose-600 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800'
                              }`}
                            >
                              {isKelasEnam ? 'Tidak Lulus' : 'Tidak Naik Kelas'}
                            </button>

                            {(isPositive || isNegative) && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft(stu.id, (p) => ({
                                    ...p,
                                    promotionDecision: '',
                                    promotionTargetClass: '',
                                  }))
                                }
                                className="inline-flex h-8 items-center rounded-lg border border-transparent px-2 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </td>
                        {!isKelasEnam && (
                          <td className="px-4 py-2.5">
                            {isPositive ? (
                              <input
                                type="text"
                                maxLength={40}
                                value={d.promotionTargetClass}
                                onChange={(e) =>
                                  updateDraft(stu.id, (p) => ({
                                    ...p,
                                    promotionTargetClass: e.target.value,
                                  }))
                                }
                                placeholder="Isi tujuan kelas secara manual"
                                className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
                              />
                            ) : isNegative ? (
                              <span className="inline-flex h-8 items-center text-xs font-medium text-rose-700">
                                Tinggal di {activeClass}
                              </span>
                            ) : (
                              <span className="inline-flex h-8 items-center text-xs text-slate-400">
                                Pilih keputusan terlebih dahulu
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
