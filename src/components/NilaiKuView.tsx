import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Lock,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteNilaiKuGradeInFirestore,
  deleteNilaiKuGradesBatchInFirestore,
  deleteRaporGradesBatchInFirestore,
  saveNilaiKuConfigInFirestore,
  saveNilaiKuGradesBatchInFirestore,
  saveRaporGradesBatchInFirestore,
  type NilaiKuGradeBatchInput,
  type RaporGradeBatchInput,
} from '../services/firestoreService';
import {
  buildNilaiKuConfigId,
  buildNilaiKuGradeDocId,
  buildRaporGradeDocId,
  computeNilaiKuSummary,
  createDefaultNilaiKuColumns,
  formatNilaiKuScore,
  getBaseSubjectsForFase,
  getFaseFromClassName,
  getTingkatFromClassName,
  SENI_BRANCH_OPTIONS,
  type ClassName,
  type NilaiKuConfig,
  type NilaiKuFormativeScoreItem,
  type NilaiKuFormativeUnit,
  type NilaiKuGradeRecord,
  type NilaiKuSummativeScoreItem,
  type NilaiKuSummativeUnit,
  type RaporGradeRecord,
  type RaporTpConfig,
  type SchoolSettings,
  type SeniBranch,
  type Student,
} from '../types';
import { formatAppErrorMessage } from '../utils/errorFormatter';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { useToast } from './Toast';

interface NilaiKuViewProps {
  settings: SchoolSettings;
  allStudents: Student[];
  availableClasses: ClassName[];
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  teacherRestrictedClass: ClassName | '';
  tpConfigs: RaporTpConfig[];
  nilaiKuConfigs: NilaiKuConfig[];
  nilaiKuGrades: NilaiKuGradeRecord[];
  raporGrades?: RaporGradeRecord[];
  isAdmin: boolean;
  uid: string;
}

interface StudentRowDraft {
  formative: Record<string, string>; // key: `${unitId}::${tpId}`
  summativeUnits: Record<string, string>; // key: unitId
  sas: string;
}

function makeEmptyRowDraft(): StudentRowDraft {
  return {
    formative: {},
    summativeUnits: {},
    sas: '',
  };
}

function makeFormativeKey(unitId: string, tpId: string): string {
  return `${unitId}::${tpId}`;
}

function makeSafeColId(prefix: string): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 6);
  return `${prefix}_${Date.now().toString(36)}_${rand || 'x'}`;
}

function parseScoreInput(raw: string | undefined): {
  empty: boolean;
  valid: boolean;
  value: number | null;
} {
  const trimmed = String(raw ?? '').trim().replace(/,/g, '.');
  if (!trimmed) {
    return { empty: true, valid: true, value: null };
  }
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return { empty: false, valid: false, value: null };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    return { empty: false, valid: false, value: null };
  }
  return {
    empty: false,
    valid: true,
    value: Math.round(num * 100) / 100,
  };
}

function cloneUnits<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function buildDraftFromGradeRecord(rec: NilaiKuGradeRecord): StudentRowDraft {
  const formative: Record<string, string> = {};
  (rec.formativeScores || []).forEach((item) => {
    if (Number.isFinite(item.score)) {
      formative[makeFormativeKey(item.unitId, item.tpId)] = String(item.score);
    }
  });
  const summativeUnits: Record<string, string> = {};
  (rec.summativeUnitScores || []).forEach((item) => {
    if (Number.isFinite(item.score)) {
      summativeUnits[item.unitId] = String(item.score);
    }
  });
  return {
    formative,
    summativeUnits,
    sas: rec.sasScore !== null && Number.isFinite(rec.sasScore) ? String(rec.sasScore) : '',
  };
}

function normNilaiKuScore(v: number | null | undefined): number | null {
  return v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 100) / 100;
}

function areFormativeUnitsEqual(
  a: NilaiKuFormativeUnit[] = [],
  b: NilaiKuFormativeUnit[] = []
): boolean {
  return (
    a.length === b.length &&
    a.every(
      (u, idx) =>
        u.id === b[idx].id &&
        u.title === b[idx].title &&
        (u.tps || []).length === (b[idx].tps || []).length &&
        (u.tps || []).every(
          (tp, tIdx) =>
            tp.id === b[idx].tps[tIdx].id &&
            tp.code === b[idx].tps[tIdx].code &&
            tp.label === b[idx].tps[tIdx].label
        )
    )
  );
}

function areSummativeUnitsEqual(
  a: NilaiKuSummativeUnit[] = [],
  b: NilaiKuSummativeUnit[] = []
): boolean {
  return (
    a.length === b.length &&
    a.every((u, idx) => u.id === b[idx].id && u.title === b[idx].title)
  );
}

function areFormativeScoresEqual(
  a: NilaiKuFormativeScoreItem[] = [],
  b: NilaiKuFormativeScoreItem[] = []
): boolean {
  if (a.length !== b.length) return false;
  const mapA = new Map<string, number>();
  a.forEach((item) => mapA.set(`${item.unitId}::${item.tpId}`, item.score));
  return b.every((item) => mapA.get(`${item.unitId}::${item.tpId}`) === item.score);
}

function areSummativeScoresEqual(
  a: NilaiKuSummativeScoreItem[] = [],
  b: NilaiKuSummativeScoreItem[] = []
): boolean {
  if (a.length !== b.length) return false;
  const mapA = new Map<string, number>();
  a.forEach((item) => mapA.set(item.unitId, item.score));
  return b.every((item) => mapA.get(item.unitId) === item.score);
}

export const NilaiKuView: React.FC<NilaiKuViewProps> = ({
  settings,
  allStudents,
  availableClasses,
  activeClass,
  onClassChange,
  teacherRestrictedClass,
  tpConfigs,
  nilaiKuConfigs,
  nilaiKuGrades,
  raporGrades = [],
  isAdmin,
  uid,
}) => {
  const { showToast } = useToast();

  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(settings.semester || 'Ganjil');
  const [selectedSubject, setSelectedSubject] = useState<string>('');

  const [formativeUnits, setFormativeUnits] = useState<NilaiKuFormativeUnit[]>(
    () => createDefaultNilaiKuColumns().formativeUnits
  );
  const [summativeUnits, setSummativeUnits] = useState<NilaiKuSummativeUnit[]>(
    () => createDefaultNilaiKuColumns().summativeUnits
  );
  const calculationMode = 'bobot_komponen' as const;
  const formativeWeight = 20;
  const summativeWeight = 80;
  const [kkmInput, setKkmInput] = useState<string>('75');

  const [drafts, setDrafts] = useState<Record<string, StudentRowDraft>>({});
  const [showColumnEditor, setShowColumnEditor] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeletingAll, setIsDeletingAll] = useState(false);
  const [deletingStudentId, setDeletingStudentId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const hydratedContextRef = useRef<string>('');
  const dirtyConfigRef = useRef<boolean>(false);
  const dirtyStudentIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setSemester(settings.semester || 'Ganjil');
  }, [settings.semester]);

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

  // Resolve available subjects dynamically for active class/fase + configured/saved subjects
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
    nilaiKuConfigs.forEach((cfg) => {
      if (
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        cfg.className === effectiveClass &&
        (SENI_BRANCH_OPTIONS as readonly string[]).includes(cfg.subjectName)
      ) {
        configuredSeni.add(cfg.subjectName);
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
    nilaiKuConfigs.forEach((cfg) => {
      if (
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        cfg.className === effectiveClass
      ) {
        pushUnique(cfg.subjectName);
      }
    });
    nilaiKuGrades.forEach((g) => {
      if (
        g.academicYear === academicYear &&
        g.semester === semester &&
        g.className === effectiveClass
      ) {
        pushUnique(g.subjectName);
      }
    });

    return resolved;
  }, [
    activeFase,
    activeTingkat,
    academicYear,
    semester,
    effectiveClass,
    tpConfigs,
    nilaiKuConfigs,
    nilaiKuGrades,
  ]);

  useEffect(() => {
    if (subjectOptions.length > 0 && !subjectOptions.includes(selectedSubject)) {
      setSelectedSubject(subjectOptions[0]);
    }
  }, [subjectOptions, selectedSubject]);

  const activeSubject = subjectOptions.includes(selectedSubject)
    ? selectedSubject
    : subjectOptions[0] || 'Bahasa Indonesia';

  const activeTpConfig = useMemo(
    () =>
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
      ),
    [tpConfigs, academicYear, semester, activeTingkat, activeFase, activeSubject]
  );
  const fallbackKkm = activeTpConfig?.kkm ?? 75;

  const activeNilaiKuConfig = useMemo(() => {
    const expectedId = buildNilaiKuConfigId(
      academicYear,
      semester,
      effectiveClass,
      activeSubject
    );
    const targetSubjKey = activeSubject.trim().toLowerCase().replace(/\s+/g, ' ');
    return (
      nilaiKuConfigs.find((cfg) => cfg.id === expectedId) ||
      nilaiKuConfigs.find(
        (cfg) =>
          cfg.academicYear === academicYear &&
          cfg.semester === semester &&
          cfg.className === effectiveClass &&
          cfg.subjectName.trim().toLowerCase().replace(/\s+/g, ' ') === targetSubjKey
      )
    );
  }, [nilaiKuConfigs, academicYear, semester, effectiveClass, activeSubject]);

  const resolvedDefaultKkm =
    typeof activeNilaiKuConfig?.kkm === 'number' && Number.isFinite(activeNilaiKuConfig.kkm)
      ? activeNilaiKuConfig.kkm
      : fallbackKkm;

  const parsedKkm = useMemo(() => parseScoreInput(kkmInput), [kkmInput]);
  const kkm =
    !parsedKkm.empty && parsedKkm.valid && parsedKkm.value !== null
      ? parsedKkm.value
      : resolvedDefaultKkm;

  const savedByStudentId = useMemo(() => {
    const map: Record<string, NilaiKuGradeRecord> = {};
    const targetSubjKey = activeSubject.trim().toLowerCase().replace(/\s+/g, ' ');
    nilaiKuGrades.forEach((g) => {
      if (
        g.academicYear === academicYear &&
        g.semester === semester &&
        g.className === effectiveClass &&
        g.subjectName.trim().toLowerCase().replace(/\s+/g, ' ') === targetSubjKey
      ) {
        map[g.studentId] = g;
      }
    });
    return map;
  }, [nilaiKuGrades, academicYear, semester, effectiveClass, activeSubject]);

  const savedByDocId = useMemo(() => {
    const map: Record<string, NilaiKuGradeRecord> = {};
    nilaiKuGrades.forEach((g) => {
      map[g.id] = g;
    });
    return map;
  }, [nilaiKuGrades]);

  const raporByStudentId = useMemo(() => {
    const map: Record<string, RaporGradeRecord> = {};
    const targetSubjKey = activeSubject.trim().toLowerCase().replace(/\s+/g, ' ');
    raporGrades.forEach((g) => {
      if (
        g.academicYear === academicYear &&
        g.semester === semester &&
        g.className === effectiveClass &&
        g.subjectName.trim().toLowerCase().replace(/\s+/g, ' ') === targetSubjKey
      ) {
        map[g.studentId] = g;
      }
    });
    return map;
  }, [raporGrades, academicYear, semester, effectiveClass, activeSubject]);

  const raporByDocId = useMemo(() => {
    const map: Record<string, RaporGradeRecord> = {};
    raporGrades.forEach((g) => {
      map[g.id] = g;
    });
    return map;
  }, [raporGrades]);

  // Hydrate column configuration & student row drafts when switching context or receiving snapshots
  useEffect(() => {
    const contextKey = `${academicYear}|${semester}|${effectiveClass}|${activeSubject}`;
    const isContextSwitch = hydratedContextRef.current !== contextKey;

    if (isContextSwitch) {
      hydratedContextRef.current = contextKey;
      dirtyConfigRef.current = false;
      dirtyStudentIdsRef.current = new Set();
    }

    if (isContextSwitch || !dirtyConfigRef.current) {
      if (activeNilaiKuConfig) {
        setFormativeUnits(cloneUnits(activeNilaiKuConfig.formativeUnits));
        setSummativeUnits(cloneUnits(activeNilaiKuConfig.summativeUnits));
        setKkmInput(
          String(
            typeof activeNilaiKuConfig.kkm === 'number' && Number.isFinite(activeNilaiKuConfig.kkm)
              ? activeNilaiKuConfig.kkm
              : fallbackKkm
          )
        );
      } else {
        const defaults = createDefaultNilaiKuColumns();
        setFormativeUnits(defaults.formativeUnits);
        setSummativeUnits(defaults.summativeUnits);
        setKkmInput(String(fallbackKkm));
      }
    }

    setDrafts((prev) => {
      const next: Record<string, StudentRowDraft> = {};
      classStudents.forEach((stu) => {
        if (!isContextSwitch && dirtyStudentIdsRef.current.has(stu.id) && prev[stu.id]) {
          next[stu.id] = prev[stu.id];
          return;
        }
        const expectedDocId = buildNilaiKuGradeDocId(
          academicYear,
          semester,
          effectiveClass,
          activeSubject,
          stu.id
        );
        const existing = savedByStudentId[stu.id] || savedByDocId[expectedDocId];
        next[stu.id] = existing ? buildDraftFromGradeRecord(existing) : makeEmptyRowDraft();
      });
      return next;
    });
  }, [
    academicYear,
    semester,
    effectiveClass,
    activeSubject,
    activeNilaiKuConfig,
    fallbackKkm,
    classStudents,
    savedByStudentId,
    savedByDocId,
  ]);

  const totalFormativeTpCols = useMemo(
    () => formativeUnits.reduce((sum, u) => sum + u.tps.length, 0),
    [formativeUnits]
  );

  // Convert a row draft into typed score arrays & live automatic summary
  const rowSummariesByStudentId = useMemo(() => {
    const map: Record<
      string,
      {
        formativeScores: NilaiKuFormativeScoreItem[];
        summativeUnitScores: NilaiKuSummativeScoreItem[];
        sasScore: number | null;
        avgFormative: number | null;
        avgSummativeLm: number | null;
        finalScore: number | null;
        filledCount: number;
        hasInvalidCell: boolean;
        hasAnyDraftText: boolean;
      }
    > = {};

    classStudents.forEach((stu) => {
      const d = drafts[stu.id] || makeEmptyRowDraft();
      let hasInvalidCell = false;
      let hasAnyDraftText = false;

      const formativeScores: NilaiKuFormativeScoreItem[] = [];
      formativeUnits.forEach((unit) => {
        unit.tps.forEach((tp) => {
          const raw = d.formative[makeFormativeKey(unit.id, tp.id)];
          if (String(raw ?? '').trim() !== '') hasAnyDraftText = true;
          const parsed = parseScoreInput(raw);
          if (!parsed.valid) hasInvalidCell = true;
          else if (parsed.value !== null) {
            formativeScores.push({ unitId: unit.id, tpId: tp.id, score: parsed.value });
          }
        });
      });

      const summativeUnitScores: NilaiKuSummativeScoreItem[] = [];
      summativeUnits.forEach((unit) => {
        const raw = d.summativeUnits[unit.id];
        if (String(raw ?? '').trim() !== '') hasAnyDraftText = true;
        const parsed = parseScoreInput(raw);
        if (!parsed.valid) hasInvalidCell = true;
        else if (parsed.value !== null) {
          summativeUnitScores.push({ unitId: unit.id, score: parsed.value });
        }
      });

      if (d.sas.trim() !== '') hasAnyDraftText = true;
      const parsedSas = parseScoreInput(d.sas);
      if (!parsedSas.valid) hasInvalidCell = true;

      const summary = computeNilaiKuSummary({
        formativeUnits,
        summativeUnits,
        formativeScores,
        summativeUnitScores,
        sasScore: parsedSas.value,
        calculationMode,
        formativeWeight,
        summativeWeight,
      });

      map[stu.id] = {
        formativeScores,
        summativeUnitScores,
        sasScore: parsedSas.value,
        avgFormative: summary.avgFormative,
        avgSummativeLm: summary.avgSummativeLm,
        finalScore: summary.finalScore,
        filledCount: summary.filledCount,
        hasInvalidCell,
        hasAnyDraftText,
      };
    });

    return map;
  }, [
    classStudents,
    drafts,
    formativeUnits,
    summativeUnits,
    calculationMode,
    formativeWeight,
    summativeWeight,
  ]);

  const classStats = useMemo(() => {
    let gradedStudents = 0;
    let totalFinal = 0;
    let tuntasCount = 0;
    classStudents.forEach((stu) => {
      const s = rowSummariesByStudentId[stu.id];
      if (s && s.finalScore !== null) {
        gradedStudents += 1;
        totalFinal += s.finalScore;
        if (s.finalScore >= kkm) tuntasCount += 1;
      }
    });
    const classAvg =
      gradedStudents > 0 ? Math.round((totalFinal / gradedStudents) * 100) / 100 : null;
    return { gradedStudents, classAvg, tuntasCount };
  }, [classStudents, rowSummariesByStudentId, kkm]);

  const savedGradeIdsForSubject = useMemo(() => {
    const ids = new Set<string>();
    Object.values(savedByStudentId).forEach((g) => ids.add(g.id));
    classStudents.forEach((stu) => {
      const expectedDocId = buildNilaiKuGradeDocId(
        academicYear,
        semester,
        effectiveClass,
        activeSubject,
        stu.id
      );
      if (savedByDocId[expectedDocId]) ids.add(expectedDocId);
    });
    return Array.from(ids);
  }, [savedByStudentId, savedByDocId, classStudents, academicYear, semester, effectiveClass, activeSubject]);

  const raporGradeIdsForSubject = useMemo(() => {
    const ids = new Set<string>();
    Object.values(raporByStudentId).forEach((g) => ids.add(g.id));
    classStudents.forEach((stu) => {
      const expectedRaporDocId = buildRaporGradeDocId(
        academicYear,
        semester,
        effectiveClass,
        activeSubject,
        stu.id
      );
      if (raporByDocId[expectedRaporDocId]) ids.add(expectedRaporDocId);
    });
    return Array.from(ids);
  }, [raporByStudentId, raporByDocId, classStudents, academicYear, semester, effectiveClass, activeSubject]);

  const hasAnyDeletableGrades = useMemo(() => {
    if (savedGradeIdsForSubject.length > 0 || raporGradeIdsForSubject.length > 0) return true;
    return classStudents.some((stu) => rowSummariesByStudentId[stu.id]?.hasAnyDraftText);
  }, [savedGradeIdsForSubject, raporGradeIdsForSubject, classStudents, rowSummariesByStudentId]);

  const activeContextKey = `${academicYear}|${semester}|${effectiveClass}|${activeSubject}`;

  const hasUnsavedChanges = useMemo(() => {
    if (hydratedContextRef.current !== activeContextKey) return false;

    const kkmVal =
      !parsedKkm.empty && parsedKkm.valid && parsedKkm.value !== null
        ? normNilaiKuScore(parsedKkm.value)
        : null;

    if (activeNilaiKuConfig) {
      const savedKkm = normNilaiKuScore(
        typeof activeNilaiKuConfig.kkm === 'number' ? activeNilaiKuConfig.kkm : 75
      );
      if (kkmVal !== savedKkm) return true;
      if (!areFormativeUnitsEqual(activeNilaiKuConfig.formativeUnits || [], formativeUnits)) {
        return true;
      }
      if (!areSummativeUnitsEqual(activeNilaiKuConfig.summativeUnits || [], summativeUnits)) {
        return true;
      }
    } else {
      const defaults = createDefaultNilaiKuColumns();
      if (kkmVal !== normNilaiKuScore(fallbackKkm)) return true;
      if (!areFormativeUnitsEqual(defaults.formativeUnits, formativeUnits)) return true;
      if (!areSummativeUnitsEqual(defaults.summativeUnits, summativeUnits)) return true;
    }

    for (const stu of classStudents) {
      const s = rowSummariesByStudentId[stu.id];
      if (!s) continue;
      if (s.hasInvalidCell) return true;

      const expectedDocId = buildNilaiKuGradeDocId(
        academicYear,
        semester,
        effectiveClass,
        activeSubject,
        stu.id
      );
      const existingRecord = savedByStudentId[stu.id] || savedByDocId[expectedDocId];

      if (s.filledCount === 0) {
        if (existingRecord) return true;
        continue;
      }

      if (!existingRecord) return true;

      if (
        normNilaiKuScore(existingRecord.sasScore) !== normNilaiKuScore(s.sasScore) ||
        !areFormativeScoresEqual(existingRecord.formativeScores || [], s.formativeScores) ||
        !areSummativeScoresEqual(existingRecord.summativeUnitScores || [], s.summativeUnitScores)
      ) {
        return true;
      }
    }

    return false;
  }, [
    activeContextKey,
    activeNilaiKuConfig,
    fallbackKkm,
    parsedKkm,
    formativeUnits,
    summativeUnits,
    classStudents,
    rowSummariesByStudentId,
    academicYear,
    semester,
    effectiveClass,
    activeSubject,
    savedByStudentId,
    savedByDocId,
  ]);

  // Score input handlers
  const handleFormativeScoreChange = (
    studentId: string,
    unitId: string,
    tpId: string,
    value: string
  ) => {
    dirtyStudentIdsRef.current.add(studentId);
    const key = makeFormativeKey(unitId, tpId);
    setDrafts((prev) => {
      const cur = prev[studentId] || makeEmptyRowDraft();
      return {
        ...prev,
        [studentId]: {
          ...cur,
          formative: {
            ...cur.formative,
            [key]: value,
          },
        },
      };
    });
  };

  const handleSummativeUnitScoreChange = (
    studentId: string,
    unitId: string,
    value: string
  ) => {
    dirtyStudentIdsRef.current.add(studentId);
    setDrafts((prev) => {
      const cur = prev[studentId] || makeEmptyRowDraft();
      return {
        ...prev,
        [studentId]: {
          ...cur,
          summativeUnits: {
            ...cur.summativeUnits,
            [unitId]: value,
          },
        },
      };
    });
  };

  const handleExamScoreChange = (
    studentId: string,
    field: 'sas',
    value: string
  ) => {
    dirtyStudentIdsRef.current.add(studentId);
    setDrafts((prev) => {
      const cur = prev[studentId] || makeEmptyRowDraft();
      return {
        ...prev,
        [studentId]: {
          ...cur,
          [field]: value,
        },
      };
    });
  };

  // Column structure handlers (Formative Lingkup Materi & TP, Summative Lingkup Materi)
  const handleAddFormativeUnit = () => {
    if (formativeUnits.length >= 12) {
      showToast('Maksimal 12 Lingkup Materi Formatif per mata pelajaran.', 'info');
      return;
    }
    dirtyConfigRef.current = true;
    const nextIdx = formativeUnits.length + 1;
    const unitId = makeSafeColId(`lm_f_${nextIdx}`);
    const tpId = makeSafeColId(`tp_f_${nextIdx}_1`);
    setFormativeUnits((prev) => [
      ...prev,
      {
        id: unitId,
        title: `Lingkup Materi ${nextIdx}`,
        tps: [
          {
            id: tpId,
            code: 'TP 1',
            label: `Tujuan Pembelajaran 1 (${nextIdx})`,
          },
        ],
      },
    ]);
  };

  const handleRenameFormativeUnit = (unitId: string, title: string) => {
    dirtyConfigRef.current = true;
    setFormativeUnits((prev) =>
      prev.map((u) => (u.id === unitId ? { ...u, title } : u))
    );
  };

  const handleAddTpToUnit = (unitId: string) => {
    const target = formativeUnits.find((u) => u.id === unitId);
    if (!target) return;
    if (target.tps.length >= 15) {
      showToast('Maksimal 15 TP per Lingkup Materi.', 'info');
      return;
    }
    dirtyConfigRef.current = true;
    const nextTpIdx = target.tps.length + 1;
    const tpId = makeSafeColId(`tp_f_${nextTpIdx}`);
    setFormativeUnits((prev) =>
      prev.map((u) =>
        u.id === unitId
          ? {
              ...u,
              tps: [
                ...u.tps,
                {
                  id: tpId,
                  code: `TP ${nextTpIdx}`,
                  label: `Tujuan Pembelajaran ${nextTpIdx}`,
                },
              ],
            }
          : u
      )
    );
  };

  const handleUpdateTpField = (
    unitId: string,
    tpId: string,
    field: 'code' | 'label',
    value: string
  ) => {
    dirtyConfigRef.current = true;
    setFormativeUnits((prev) =>
      prev.map((u) =>
        u.id === unitId
          ? {
              ...u,
              tps: u.tps.map((tp) => (tp.id === tpId ? { ...tp, [field]: value } : tp)),
            }
          : u
      )
    );
  };

  const handleRemoveTp = (unitId: string, tpId: string) => {
    const unit = formativeUnits.find((u) => u.id === unitId);
    if (!unit || unit.tps.length <= 1) return;
    const tp = unit.tps.find((t) => t.id === tpId);
    const key = makeFormativeKey(unitId, tpId);
    const hasScores = classStudents.some(
      (stu) => String(drafts[stu.id]?.formative[key] ?? '').trim() !== ''
    );

    const doRemove = () => {
      dirtyConfigRef.current = true;
      setFormativeUnits((prev) =>
        prev.map((u) =>
          u.id === unitId ? { ...u, tps: u.tps.filter((t) => t.id !== tpId) } : u
        )
      );
      setDrafts((prev) => {
        const next: Record<string, StudentRowDraft> = {};
        Object.entries(prev).forEach(([stuId, d]) => {
          if (key in d.formative) {
            dirtyStudentIdsRef.current.add(stuId);
            const restFormative = { ...d.formative };
            delete restFormative[key];
            next[stuId] = { ...d, formative: restFormative };
          } else {
            next[stuId] = d;
          }
        });
        return next;
      });
    };

    if (!hasScores) {
      doRemove();
      return;
    }

    setConfirmState({
      open: true,
      title: 'Hapus Kolom TP Formatif',
      message: (
        <span>
          Kolom <strong>{tp?.code || 'TP'}</strong> pada <strong>{unit.title}</strong> sudah memiliki nilai terisi. Menghapus kolom ini akan ikut menghapus nilai pada kolom tersebut. Lanjutkan?
        </span>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        { label: 'Hapus Kolom', variant: 'danger', onClick: doRemove },
      ],
    });
  };

  const handleRemoveFormativeUnit = (unitId: string) => {
    if (formativeUnits.length <= 1) return;
    const unit = formativeUnits.find((u) => u.id === unitId);
    if (!unit) return;
    const keys = unit.tps.map((tp) => makeFormativeKey(unitId, tp.id));
    const hasScores = classStudents.some((stu) =>
      keys.some((k) => String(drafts[stu.id]?.formative[k] ?? '').trim() !== '')
    );

    const doRemove = () => {
      dirtyConfigRef.current = true;
      setFormativeUnits((prev) => prev.filter((u) => u.id !== unitId));
      setDrafts((prev) => {
        const next: Record<string, StudentRowDraft> = {};
        Object.entries(prev).forEach(([stuId, d]) => {
          const restFormative = { ...d.formative };
          let changed = false;
          keys.forEach((k) => {
            if (k in restFormative) {
              delete restFormative[k];
              changed = true;
            }
          });
          if (changed) dirtyStudentIdsRef.current.add(stuId);
          next[stuId] = changed ? { ...d, formative: restFormative } : d;
        });
        return next;
      });
    };

    if (!hasScores) {
      doRemove();
      return;
    }

    setConfirmState({
      open: true,
      title: 'Hapus Lingkup Materi Formatif',
      message: (
        <span>
          <strong>{unit.title}</strong> beserta seluruh kolom TP di dalamnya sudah memiliki nilai siswa. Lanjutkan penghapusan?
        </span>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        { label: 'Hapus', variant: 'danger', onClick: doRemove },
      ],
    });
  };

  const handleAddSummativeUnit = () => {
    if (summativeUnits.length >= 12) {
      showToast('Maksimal 12 Lingkup Materi Sumatif per mata pelajaran.', 'info');
      return;
    }
    dirtyConfigRef.current = true;
    const nextIdx = summativeUnits.length + 1;
    setSummativeUnits((prev) => [
      ...prev,
      {
        id: makeSafeColId(`lm_s_${nextIdx}`),
        title: `LM ${nextIdx}`,
      },
    ]);
  };

  const handleRenameSummativeUnit = (unitId: string, title: string) => {
    dirtyConfigRef.current = true;
    setSummativeUnits((prev) =>
      prev.map((u) => (u.id === unitId ? { ...u, title } : u))
    );
  };

  const handleRemoveSummativeUnit = (unitId: string) => {
    if (summativeUnits.length <= 1) return;
    const unit = summativeUnits.find((u) => u.id === unitId);
    if (!unit) return;
    const hasScores = classStudents.some(
      (stu) => String(drafts[stu.id]?.summativeUnits[unitId] ?? '').trim() !== ''
    );

    const doRemove = () => {
      dirtyConfigRef.current = true;
      setSummativeUnits((prev) => prev.filter((u) => u.id !== unitId));
      setDrafts((prev) => {
        const next: Record<string, StudentRowDraft> = {};
        Object.entries(prev).forEach(([stuId, d]) => {
          if (unitId in d.summativeUnits) {
            dirtyStudentIdsRef.current.add(stuId);
            const restSum = { ...d.summativeUnits };
            delete restSum[unitId];
            next[stuId] = { ...d, summativeUnits: restSum };
          } else {
            next[stuId] = d;
          }
        });
        return next;
      });
    };

    if (!hasScores) {
      doRemove();
      return;
    }

    setConfirmState({
      open: true,
      title: 'Hapus Lingkup Materi Sumatif',
      message: (
        <span>
          Kolom Sumatif <strong>{unit.title}</strong> sudah memiliki nilai siswa. Menghapus kolom ini akan ikut menghapus nilai pada kolom tersebut. Lanjutkan?
        </span>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        { label: 'Hapus Kolom', variant: 'danger', onClick: doRemove },
      ],
    });
  };

  const handleImportTpLabelsFromRaporKu = () => {
    const raporTps = activeTpConfig?.tpItems || [];
    if (raporTps.length === 0) {
      showToast(
        `Belum ada TP tersimpan di RaporKu untuk ${activeSubject} (${activeTingkat}).`,
        'info'
      );
      return;
    }
    dirtyConfigRef.current = true;
    const firstUnit = formativeUnits[0] || {
      id: 'lm_f_1',
      title: 'Lingkup Materi 1',
      tps: [],
    };
    const nextTps = raporTps.slice(0, 15).map((tp, idx) => ({
      id: firstUnit.tps[idx]?.id || makeSafeColId(`tp_f_1_${idx + 1}`),
      code: `TP ${idx + 1}`,
      label: tp.description.slice(0, 200),
    }));
    setFormativeUnits((prev) => [
      { ...firstUnit, tps: nextTps },
      ...prev.slice(1),
    ]);
    showToast(
      `${nextTps.length} Tujuan Pembelajaran dari RaporKu diterapkan ke ${firstUnit.title}.`,
      'success'
    );
  };

  // Save configuration + all student grades
  const handleSaveAll = async () => {
    if (!parsedKkm.valid || parsedKkm.empty || parsedKkm.value === null) {
      showToast('Nilai KKM tidak valid. Masukkan angka antara 0 sampai 100.', 'error');
      return;
    }

    for (const stu of classStudents) {
      const s = rowSummariesByStudentId[stu.id];
      if (s?.hasInvalidCell) {
        showToast(
          `Terdapat nilai tidak valid untuk ${stu.name}. Masukkan angka antara 0 sampai 100.`,
          'error'
        );
        return;
      }
    }

    const safeKkmVal = Math.max(0, Math.min(100, Math.round(parsedKkm.value * 100) / 100));
    const safeFwVal = Math.max(
      0,
      Math.min(100, Math.round((Number.isFinite(formativeWeight) ? formativeWeight : 40) * 100) / 100)
    );
    const safeSwVal = Math.max(
      0,
      Math.min(100, Math.round((Number.isFinite(summativeWeight) ? summativeWeight : 60) * 100) / 100)
    );

    const configChanged =
      !activeNilaiKuConfig ||
      (activeNilaiKuConfig.calculationMode || 'rata_terisi') !== calculationMode ||
      (activeNilaiKuConfig.formativeWeight ?? 40) !== safeFwVal ||
      (activeNilaiKuConfig.summativeWeight ?? 60) !== safeSwVal ||
      (typeof activeNilaiKuConfig.kkm === 'number' ? activeNilaiKuConfig.kkm : 75) !== safeKkmVal ||
      !areFormativeUnitsEqual(activeNilaiKuConfig.formativeUnits || [], formativeUnits) ||
      !areSummativeUnitsEqual(activeNilaiKuConfig.summativeUnits || [], summativeUnits);

    const entriesToSave: NilaiKuGradeBatchInput[] = [];
    const docIdsToDeleteIfEmptied: string[] = [];
    const emptiedStudentIds: string[] = [];
    const raporEntriesToSync: RaporGradeBatchInput[] = [];
    const raporDocIdsToDelete: string[] = [];

    classStudents.forEach((stu) => {
      const s = rowSummariesByStudentId[stu.id];
      if (!s) return;
      const expectedDocId = buildNilaiKuGradeDocId(
        academicYear,
        semester,
        effectiveClass,
        activeSubject,
        stu.id
      );
      const existingRecord = savedByStudentId[stu.id] || savedByDocId[expectedDocId];

      const expectedRaporDocId = buildRaporGradeDocId(
        academicYear,
        semester,
        effectiveClass,
        activeSubject,
        stu.id
      );
      const existingRapor = raporByStudentId[stu.id] || raporByDocId[expectedRaporDocId];

      if (s.filledCount === 0) {
        if (existingRecord) {
          docIdsToDeleteIfEmptied.push(existingRecord.id);
          emptiedStudentIds.push(stu.id);
        }
        if (existingRapor) {
          raporDocIdsToDelete.push(existingRapor.id);
        }
        return;
      }

      if (s.finalScore !== null && Number.isFinite(s.finalScore)) {
        const roundedFinal = Math.max(0, Math.min(100, Math.round(s.finalScore)));
        const raporNeedsSync = !existingRapor || existingRapor.score !== roundedFinal;
        if (raporNeedsSync) {
          raporEntriesToSync.push({
            student: stu,
            score: roundedFinal,
            optimalTpIds: existingRapor?.optimalTpIds || [],
            improvementTpIds: existingRapor?.improvementTpIds || [],
            description: existingRapor?.description || '',
            existingRecord: existingRapor,
          });
        }
      }

      if (existingRecord) {
        const cleanStudentName = (stu.name || 'Siswa').trim().slice(0, 120) || 'Siswa';
        const cleanNis = (stu.nis || '-').trim().slice(0, 30) || '-';
        const cleanNisn = (stu.nisn || '-').trim().slice(0, 30) || '-';
        const isUnchanged =
          existingRecord.className === effectiveClass &&
          existingRecord.studentName === cleanStudentName &&
          existingRecord.nis === cleanNis &&
          existingRecord.nisn === cleanNisn &&
          normNilaiKuScore(existingRecord.stsScore) === null &&
          normNilaiKuScore(existingRecord.sasScore) === normNilaiKuScore(s.sasScore) &&
          normNilaiKuScore(existingRecord.finalScore) === normNilaiKuScore(s.finalScore) &&
          areFormativeScoresEqual(existingRecord.formativeScores || [], s.formativeScores) &&
          areSummativeScoresEqual(existingRecord.summativeUnitScores || [], s.summativeUnitScores);

        if (isUnchanged) return;
      }

      entriesToSave.push({
        student: stu,
        formativeScores: s.formativeScores,
        summativeUnitScores: s.summativeUnitScores,
        stsScore: null,
        sasScore: s.sasScore,
        finalScore: s.finalScore,
        existingRecord,
      });
    });

    if (
      !configChanged &&
      entriesToSave.length === 0 &&
      docIdsToDeleteIfEmptied.length === 0 &&
      raporEntriesToSync.length === 0 &&
      raporDocIdsToDelete.length === 0
    ) {
      dirtyConfigRef.current = false;
      dirtyStudentIdsRef.current.clear();
      showToast('Semua pengaturan & nilai siswa sudah tersimpan (tidak ada perubahan).', 'info');
      return;
    }

    setIsSaving(true);
    try {
      if (configChanged) {
        await saveNilaiKuConfigInFirestore({
          academicYear,
          semester,
          className: effectiveClass,
          subjectName: activeSubject,
          formativeUnits,
          summativeUnits,
          calculationMode,
          formativeWeight,
          summativeWeight,
          kkm: parsedKkm.value,
          existingConfig: activeNilaiKuConfig,
          uid,
        });
      }

      let savedCount = 0;
      if (entriesToSave.length > 0) {
        savedCount = await saveNilaiKuGradesBatchInFirestore({
          academicYear,
          semester,
          className: effectiveClass,
          subjectName: activeSubject,
          entries: entriesToSave,
          uid,
        });
      }
      if (docIdsToDeleteIfEmptied.length > 0) {
        await deleteNilaiKuGradesBatchInFirestore(docIdsToDeleteIfEmptied);
      }

      // Auto-sync Nilai Akhir to RaporKu (raporku_grades)
      let raporSyncError: unknown = null;
      try {
        if (raporEntriesToSync.length > 0) {
          await saveRaporGradesBatchInFirestore({
            academicYear,
            semester,
            className: effectiveClass,
            fase: activeFase,
            subjectName: activeSubject,
            entries: raporEntriesToSync,
            uid,
          });
        }
        const uniqueRaporDeleteIds = Array.from(
          new Set(
            raporDocIdsToDelete.concat(
              emptiedStudentIds.flatMap((sid) => {
                const expectedId = buildRaporGradeDocId(
                  academicYear,
                  semester,
                  effectiveClass,
                  activeSubject,
                  sid
                );
                const existingId = raporByStudentId[sid]?.id || raporByDocId[expectedId]?.id;
                return existingId ? [existingId, expectedId] : [expectedId];
              })
            )
          )
        );
        if (uniqueRaporDeleteIds.length > 0) {
          await deleteRaporGradesBatchInFirestore(uniqueRaporDeleteIds);
        }
      } catch (syncErr) {
        raporSyncError = syncErr;
        console.error('Auto-sync NilaiKu -> RaporKu error:', syncErr);
      }

      dirtyConfigRef.current = false;
      dirtyStudentIdsRef.current.clear();

      if (raporSyncError) {
        showToast(
          `Nilai tersimpan di NilaiKu, tetapi sinkronisasi otomatis ke RaporKu mengalami kendala. Coba simpan ulang.`,
          'info'
        );
      } else {
        showToast(
          savedCount > 0 || docIdsToDeleteIfEmptied.length > 0 || raporEntriesToSync.length > 0
            ? `${configChanged ? `KKM (${parsedKkm.value}), struktur kolom & ` : ''}${savedCount || raporEntriesToSync.length} perubahan nilai ${activeSubject} (${effectiveClass}) berhasil disimpan & disinkronkan ke RaporKu.`
            : `Pengaturan KKM (${parsedKkm.value}) & kolom penilaian ${activeSubject} (${effectiveClass}) berhasil disimpan.`,
          'success'
        );
      }
    } catch (err) {
      console.error('Save NilaiKu error:', err);
      showToast(
        formatAppErrorMessage(err, 'Gagal menyimpan data NilaiKu. Silakan coba lagi.'),
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Delete single student row
  const handleRequestDeleteRow = (stu: Student) => {
    const expectedDocId = buildNilaiKuGradeDocId(
      academicYear,
      semester,
      effectiveClass,
      activeSubject,
      stu.id
    );
    const existingSaved = savedByStudentId[stu.id] || savedByDocId[expectedDocId];
    const hasDraft = Boolean(rowSummariesByStudentId[stu.id]?.hasAnyDraftText);
    if (!existingSaved && !hasDraft) return;

    if (!existingSaved) {
      dirtyStudentIdsRef.current.delete(stu.id);
      setDrafts((prev) => ({ ...prev, [stu.id]: makeEmptyRowDraft() }));
      showToast(`Isian nilai sementara ${stu.name} dibersihkan.`, 'success');
      return;
    }

    const expectedRaporDocId = buildRaporGradeDocId(
      academicYear,
      semester,
      effectiveClass,
      activeSubject,
      stu.id
    );
    const existingRapor = raporByStudentId[stu.id] || raporByDocId[expectedRaporDocId];

    setConfirmState({
      open: true,
      title: 'Hapus Nilai Siswa',
      message: (
        <span>
          Hapus semua nilai Formatif, Sumatif Lingkup Materi, dan SAS milik{' '}
          <strong>{stu.name}</strong> pada mata pelajaran{' '}
          <strong>{activeSubject}</strong> ({effectiveClass})?
          {existingRapor && ' Nilai rapor tersinkron untuk siswa ini juga akan dihapus.'}
        </span>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Hapus Nilai',
          variant: 'danger',
          onClick: async () => {
            setDeletingStudentId(stu.id);
            try {
              await deleteNilaiKuGradeInFirestore(existingSaved.id);
              const raporDeleteIds = Array.from(
                new Set(
                  [existingRapor?.id, expectedRaporDocId].filter((id): id is string => Boolean(id))
                )
              );
              if (raporDeleteIds.length > 0) {
                try {
                  await deleteRaporGradesBatchInFirestore(raporDeleteIds);
                } catch (syncErr) {
                  console.error('Delete synced RaporKu grade error:', syncErr);
                }
              }
              dirtyStudentIdsRef.current.delete(stu.id);
              setDrafts((prev) => ({ ...prev, [stu.id]: makeEmptyRowDraft() }));
              showToast(`Nilai ${stu.name} berhasil dihapus.`, 'success');
            } catch (err) {
              console.error('Delete NilaiKu student grade error:', err);
              showToast(formatAppErrorMessage(err, 'Gagal menghapus nilai siswa.'), 'error');
            } finally {
              setDeletingStudentId(null);
            }
          },
        },
      ],
    });
  };

  // Delete all grades for active class & subject
  const handleRequestDeleteAll = () => {
    if (!hasAnyDeletableGrades) return;
    const savedCount = savedGradeIdsForSubject.length;
    const raporIdsToRemove = Array.from(
      new Set(
        raporGradeIdsForSubject.concat(
          classStudents.flatMap((stu) => {
            const hasNilaiKuDoc = Boolean(
              savedByStudentId[stu.id] ||
                savedByDocId[
                  buildNilaiKuGradeDocId(
                    academicYear,
                    semester,
                    effectiveClass,
                    activeSubject,
                    stu.id
                  )
                ]
            );
            const expectedRaporDocId = buildRaporGradeDocId(
              academicYear,
              semester,
              effectiveClass,
              activeSubject,
              stu.id
            );
            const matchedId = (raporByStudentId[stu.id] || raporByDocId[expectedRaporDocId])?.id;
            if (hasNilaiKuDoc) {
              return matchedId ? [matchedId, expectedRaporDocId] : [expectedRaporDocId];
            }
            return matchedId ? [matchedId] : [];
          })
        )
      )
    );

    setConfirmState({
      open: true,
      title: 'Hapus Semua Nilai Mapel Ini',
      message:
        savedCount > 0 ? (
          <span>
            Sebanyak <strong>{savedCount} nilai siswa tersimpan</strong> beserta seluruh isian pada tabel{' '}
            <strong>{activeSubject}</strong> ({effectiveClass}) akan dihapus
            {raporIdsToRemove.length > 0 ? ' (termasuk nilai tersinkron di RaporKu)' : ''}. Struktur kolom Lingkup Materi &amp; TP tetap dipertahankan. Lanjutkan?
          </span>
        ) : raporGradeIdsForSubject.length > 0 ? (
          <span>
            Bersihkan <strong>{raporGradeIdsForSubject.length} sisa nilai tersinkron di RaporKu</strong> pada tabel{' '}
            <strong>{activeSubject}</strong> ({effectiveClass})?
          </span>
        ) : (
          <span>
            Bersihkan seluruh isian nilai sementara pada tabel{' '}
            <strong>{activeSubject}</strong> ({effectiveClass})?
          </span>
        ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus Semua',
          variant: 'danger',
          onClick: async () => {
            setIsDeletingAll(true);
            try {
              if (savedCount > 0) {
                await deleteNilaiKuGradesBatchInFirestore(savedGradeIdsForSubject);
              }
              if (raporIdsToRemove.length > 0) {
                try {
                  await deleteRaporGradesBatchInFirestore(raporIdsToRemove);
                } catch (syncErr) {
                  console.error('Delete synced RaporKu grades batch error:', syncErr);
                }
              }
              dirtyStudentIdsRef.current.clear();
              const cleared: Record<string, StudentRowDraft> = {};
              classStudents.forEach((stu) => {
                cleared[stu.id] = makeEmptyRowDraft();
              });
              setDrafts(cleared);
              showToast(
                savedCount > 0
                  ? `${savedCount} nilai ${activeSubject} (${effectiveClass}) berhasil dihapus.`
                  : raporGradeIdsForSubject.length > 0
                    ? `${raporGradeIdsForSubject.length} sisa nilai tersinkron di RaporKu berhasil dibersihkan.`
                    : `Isian nilai sementara ${activeSubject} (${effectiveClass}) dibersihkan.`,
                'success'
              );
            } catch (err) {
              console.error('Delete all NilaiKu grades error:', err);
              showToast(formatAppErrorMessage(err, 'Gagal menghapus nilai mapel.'), 'error');
            } finally {
              setIsDeletingAll(false);
            }
          },
        },
      ],
    });
  };

  // Export grouped table to Excel (.xlsx)
  const handleExportExcel = () => {
    if (classStudents.length === 0) {
      showToast('Belum ada data siswa di kelas ini untuk diekspor.', 'info');
      return;
    }

    const totalCols = 3 + totalFormativeTpCols + 1 + summativeUnits.length + 2 + 1;
    const row1: (string | number)[] = new Array(totalCols).fill('');
    const row2: (string | number)[] = new Array(totalCols).fill('');
    const row3: (string | number)[] = new Array(totalCols).fill('');
    const merges: XLSX.Range[] = [];

    row1[0] = 'No';
    row1[1] = 'Nama Siswa';
    row1[2] = 'NISN';
    merges.push({ s: { r: 3, c: 0 }, e: { r: 5, c: 0 } });
    merges.push({ s: { r: 3, c: 1 }, e: { r: 5, c: 1 } });
    merges.push({ s: { r: 3, c: 2 }, e: { r: 5, c: 2 } });

    const fmtStartCol = 3;
    const fmtEndCol = fmtStartCol + totalFormativeTpCols; // includes Rata2 Formatif
    row1[fmtStartCol] = 'Penilaian Formatif';
    merges.push({ s: { r: 3, c: fmtStartCol }, e: { r: 3, c: fmtEndCol } });

    let cursor = fmtStartCol;
    formativeUnits.forEach((u) => {
      const start = cursor;
      const end = cursor + u.tps.length - 1;
      row2[start] = u.title;
      if (end > start) {
        merges.push({ s: { r: 4, c: start }, e: { r: 4, c: end } });
      }
      u.tps.forEach((tp, idx) => {
        row3[start + idx] = tp.code;
      });
      cursor += u.tps.length;
    });

    row2[cursor] = 'Rata-rata Formatif';
    merges.push({ s: { r: 4, c: cursor }, e: { r: 5, c: cursor } });
    cursor += 1;

    const sumStartCol = cursor;
    const sumEndCol = sumStartCol + summativeUnits.length + 1; // LM + Rata2 LM + SAS
    row1[sumStartCol] = 'Penilaian Sumatif';
    merges.push({ s: { r: 3, c: sumStartCol }, e: { r: 3, c: sumEndCol } });

    const lmSumStart = cursor;
    const lmSumEnd = cursor + summativeUnits.length; // includes Rata2 Sumatif LM
    row2[lmSumStart] = 'Sumatif Lingkup Materi';
    if (lmSumEnd > lmSumStart) {
      merges.push({ s: { r: 4, c: lmSumStart }, e: { r: 4, c: lmSumEnd } });
    }
    summativeUnits.forEach((u, idx) => {
      row3[lmSumStart + idx] = u.title;
    });
    row3[lmSumEnd] = 'Rata2 Sumatif Lingkup Materi';
    cursor += summativeUnits.length + 1;

    row2[cursor] = 'Sumatif Akhir Semester (SAS)';
    merges.push({ s: { r: 4, c: cursor }, e: { r: 5, c: cursor } });
    cursor += 1;

    row1[cursor] = 'Nilai Akhir';
    merges.push({ s: { r: 3, c: cursor }, e: { r: 5, c: cursor } });

    const dataRows = classStudents.map((stu, idx) => {
      const d = drafts[stu.id] || makeEmptyRowDraft();
      const s = rowSummariesByStudentId[stu.id];
      const cells: (string | number)[] = [idx + 1, stu.name, stu.nisn || stu.nis || '-'];

      formativeUnits.forEach((u) => {
        u.tps.forEach((tp) => {
          const parsed = parseScoreInput(d.formative[makeFormativeKey(u.id, tp.id)]);
          cells.push(parsed.valid && parsed.value !== null ? parsed.value : '');
        });
      });
      cells.push(s?.avgFormative !== null && s?.avgFormative !== undefined ? s.avgFormative : '');

      summativeUnits.forEach((u) => {
        const parsed = parseScoreInput(d.summativeUnits[u.id]);
        cells.push(parsed.valid && parsed.value !== null ? parsed.value : '');
      });
      cells.push(s?.avgSummativeLm !== null && s?.avgSummativeLm !== undefined ? s.avgSummativeLm : '');
      const parsedSas = parseScoreInput(d.sas);
      cells.push(parsedSas.valid && parsedSas.value !== null ? parsedSas.value : '');
      cells.push(s?.finalScore !== null && s?.finalScore !== undefined ? s.finalScore : '');

      return cells;
    });

    const aoa = [
      [`DAFTAR NILAI MATA PELAJARAN - ${activeSubject.toUpperCase()}`],
      [`${settings.schoolName} | Kelas: ${effectiveClass} | Semester: ${semester} | Tahun Ajaran: ${academicYear} | KKM: ${kkm} | Nilai Akhir: (Rata² Formatif × 0,2) + (Rata² Sumatif LM × 0,3) + (SAS × 0,5)`],
      [],
      row1,
      row2,
      row3,
      ...dataRows,
    ];

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: totalCols - 1 } },
      ...merges,
    ];
    ws['!cols'] = [
      { wch: 5 },
      { wch: 28 },
      { wch: 14 },
      ...Array.from({ length: totalCols - 3 }, () => ({ wch: 11 })),
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'NilaiKu');
    const safeClass = effectiveClass.replace(/[^a-zA-Z0-9]+/g, '_');
    const safeSubj = activeSubject.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 30);
    const filename = `NilaiKu_${safeClass}_${safeSubj}_${semester}.xlsx`;
    XLSX.writeFile(wb, filename);
    showToast(`Rekap nilai berhasil diekspor: ${filename}`, 'success');
  };

  return (
    <div className="space-y-4">
      {/* Header & Filter Card */}
      <div className="overflow-hidden rounded-2xl border border-emerald-200/80 bg-white shadow-xs">
        <div className="bg-[linear-gradient(132deg,#0B2D48_0%,#155E8E_55%,#059669_100%)] p-5 text-white">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold tracking-tight text-white">
                NilaiKu — Administrasi Penilaian Formatif &amp; Sumatif
              </h2>
              <p className="mt-0.5 text-xs text-sky-100/90">
                Kelola nilai per mata pelajaran dan kelas mencakup Penilaian Formatif (Lingkup Materi &amp; TP) serta Penilaian Sumatif (Lingkup Materi &amp; SAS) dengan Nilai Akhir otomatis (Formatif 20%, Sumatif Lingkup Materi 30%, SAS 50%).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-10 items-center rounded-lg border border-white/25 bg-white/15 px-3 text-xs font-semibold text-white">
                TA {academicYear}
              </span>
              <div className="flex items-center rounded-lg border border-white/25 bg-white/15 p-1">
                {(['Ganjil', 'Genap'] as const).map((sem) => (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => setSemester(sem)}
                    className={`h-8 whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                      semester === sem
                        ? 'bg-white text-emerald-950 shadow-xs'
                        : 'text-sky-100 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    Sem. {sem}
                  </button>
                ))}
              </div>
              {hasUnsavedChanges && (
                <span
                  role="status"
                  aria-live="polite"
                  title="Ada perubahan nilai, kolom, atau KKM yang belum disimpan. Klik Simpan Data agar tidak hilang."
                  className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-300/90 bg-amber-400/25 px-3 text-xs font-semibold text-amber-50 shadow-xs"
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span>Belum disimpan</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Context Selectors */}
        <div className="bg-[linear-gradient(180deg,#F0FDF9_0%,#FFFFFF_55%)] p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-3">
              <label
                htmlFor="nilaiku-kelas"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Kelas Aktif
              </label>
              {isClassLocked ? (
                <div className="flex h-10 items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 text-sm font-semibold text-emerald-950">
                  <span>{effectiveClass}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <Lock className="h-3.5 w-3.5" />
                    Kelas Anda
                  </span>
                </div>
              ) : (
                <select
                  id="nilaiku-kelas"
                  value={effectiveClass}
                  onChange={(e) => onClassChange(e.target.value)}
                  className="h-10 w-full rounded-lg border border-emerald-200/90 bg-white px-3 text-sm font-medium text-slate-800 focus:border-sky-700 focus:outline-none"
                >
                  {availableClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="md:col-span-4">
              <label
                htmlFor="nilaiku-mapel"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Mata Pelajaran ({activeFase})
              </label>
              <select
                id="nilaiku-mapel"
                value={activeSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="h-10 w-full rounded-lg border border-emerald-200/90 bg-white px-3 text-sm font-medium text-slate-800 focus:border-sky-700 focus:outline-none"
              >
                {subjectOptions.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                Perhitungan Nilai Akhir Otomatis
              </span>
              <div
                title="(Rata² Formatif × 0,2) + (Rata² Sumatif Lingkup Materi × 0,3) + (SAS Akhir Semester × 0,5)"
                className="flex min-h-10 items-center gap-2 rounded-lg border border-emerald-200/90 bg-emerald-50/50 px-3 py-1.5 text-[11px] font-semibold leading-snug text-emerald-950"
              >
                <Calculator className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span>(Rata² Formatif × 0,2) + (Rata² Sumatif LM × 0,3) + (SAS × 0,5)</span>
              </div>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="nilaiku-kkm"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                KKM (0–100)
              </label>
              <input
                id="nilaiku-kkm"
                type="number"
                min={0}
                max={100}
                step="any"
                value={kkmInput}
                onChange={(e) => {
                  dirtyConfigRef.current = true;
                  setKkmInput(e.target.value);
                }}
                onBlur={() => {
                  if (kkmInput.trim() === '') {
                    setKkmInput(String(resolvedDefaultKkm));
                  }
                }}
                placeholder="75"
                className={`h-10 w-full rounded-lg border px-3 text-center font-mono text-sm font-bold tabular-nums focus:outline-none ${
                  !parsedKkm.valid || parsedKkm.empty
                    ? 'border-rose-400 bg-rose-50 text-rose-700 focus:border-rose-500'
                    : 'border-emerald-200/90 bg-white text-emerald-950 focus:border-sky-700'
                }`}
              />
              {(!parsedKkm.valid || parsedKkm.empty) && (
                <span className="mt-1 block text-[10px] font-semibold text-rose-600">
                  Isi angka 0–100
                </span>
              )}
            </div>
          </div>

          {/* Action Toolbar & Clean Typographic Metadata */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-100 pt-4">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
              <span>
                KKM: <strong className="font-mono text-emerald-950">{kkm}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono text-emerald-950">{classStats.gradedStudents}</strong>/{classStudents.length} Siswa Dinilai
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Tuntas: <strong className="font-mono text-emerald-700">{classStats.tuntasCount}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Rata-rata Kelas: <strong className="font-mono text-sky-900">{formatNilaiKuScore(classStats.classAvg)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {formativeUnits.length} LM Formatif ({totalFormativeTpCols} TP) / {summativeUnits.length} LM Sumatif
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowColumnEditor((v) => !v)}
                className={`inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  showColumnEditor
                    ? 'border-sky-700 bg-sky-50 text-sky-900'
                    : 'border-emerald-200 bg-white text-slate-700 hover:bg-emerald-50'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Atur Materi &amp; TP</span>
                {showColumnEditor ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-emerald-50"
              >
                <Download className="h-3.5 w-3.5 text-emerald-600" />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                disabled={!hasAnyDeletableGrades || isSaving || isDeletingAll || deletingStudentId !== null}
                onClick={handleRequestDeleteAll}
                className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isDeletingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>{isDeletingAll ? 'Menghapus...' : 'Hapus Nilai'}</span>
              </button>

              <button
                type="button"
                disabled={isSaving || isDeletingAll || deletingStudentId !== null}
                onClick={handleSaveAll}
                className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                {isSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Data'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Lingkup Materi & TP Column Manager */}
      {showColumnEditor && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                Pengaturan Lingkup Materi &amp; Tujuan Pembelajaran ({activeSubject})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Ubah nama Lingkup Materi atau kode/deskripsi TP, serta tambah atau hapus kolom penilaian Formatif &amp; Sumatif.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeTpConfig && activeTpConfig.tpItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleImportTpLabelsFromRaporKu}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Ambil TP dari RaporKu ({activeTpConfig.tpItems.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowColumnEditor(false)}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" />
                <span>Tutup</span>
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Formative Units & TPs */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
                  <BookOpen className="h-3.5 w-3.5 text-sky-600" />
                  <span>Penilaian Formatif — Lingkup Materi &amp; TP</span>
                </h4>
                <button
                  type="button"
                  onClick={handleAddFormativeUnit}
                  className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Lingkup Materi</span>
                </button>
              </div>

              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-slate-50/50">
                {formativeUnits.map((unit, uIdx) => (
                  <div key={unit.id} className="space-y-2.5 p-3">
                    <div className="flex items-center gap-2">
                      <span className="w-10 shrink-0 font-mono text-[11px] font-bold text-slate-500">
                        LM {uIdx + 1}
                      </span>
                      <input
                        type="text"
                        maxLength={160}
                        value={unit.title}
                        onChange={(e) => handleRenameFormativeUnit(unit.id, e.target.value)}
                        placeholder={`Nama Lingkup Materi ${uIdx + 1}`}
                        className="h-8 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-navy-900 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddTpToUnit(unit.id)}
                        className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Plus className="h-3 w-3" />
                        <span>TP</span>
                      </button>
                      {formativeUnits.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveFormativeUnit(unit.id)}
                          title={`Hapus ${unit.title}`}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5 pl-12">
                      {unit.tps.map((tp, tIdx) => (
                        <div key={tp.id} className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={30}
                            value={tp.code}
                            onChange={(e) =>
                              handleUpdateTpField(unit.id, tp.id, 'code', e.target.value)
                            }
                            placeholder={`TP ${tIdx + 1}`}
                            aria-label={`Kode TP ${tIdx + 1}`}
                            className="h-8 w-20 shrink-0 rounded-md border border-slate-300 bg-white px-2 text-center font-mono text-[11px] font-semibold text-navy-900 focus:border-navy-900 focus:outline-none"
                          />
                          <input
                            type="text"
                            maxLength={200}
                            value={tp.label}
                            onChange={(e) =>
                              handleUpdateTpField(unit.id, tp.id, 'label', e.target.value)
                            }
                            placeholder={`Deskripsi Tujuan Pembelajaran ${tIdx + 1}`}
                            aria-label={`Deskripsi TP ${tIdx + 1}`}
                            className="h-8 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-700 focus:border-navy-900 focus:outline-none"
                          />
                          {unit.tps.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveTp(unit.id, tp.id)}
                              title={`Hapus ${tp.code}`}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Summative Units */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
                  <BookOpen className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Penilaian Sumatif — Lingkup Materi</span>
                </h4>
                <button
                  type="button"
                  onClick={handleAddSummativeUnit}
                  className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah LM Sumatif</span>
                </button>
              </div>

              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-slate-50/50">
                {summativeUnits.map((unit, uIdx) => (
                  <div key={unit.id} className="flex items-center gap-2 p-3">
                    <span className="w-16 shrink-0 font-mono text-[11px] font-bold text-slate-500">
                      Sumatif {uIdx + 1}
                    </span>
                    <input
                      type="text"
                      maxLength={160}
                      value={unit.title}
                      onChange={(e) => handleRenameSummativeUnit(unit.id, e.target.value)}
                      placeholder={`LM ${uIdx + 1}`}
                      className="h-8 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-navy-900 focus:outline-none"
                    />
                    {summativeUnits.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSummativeUnit(unit.id)}
                        title={`Hapus ${unit.title}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <p className="text-[11px] leading-relaxed text-slate-500">
                Selain Lingkup Materi Sumatif di atas, tabel otomatis menyediakan kolom{' '}
                <strong>Rata² Sumatif Lingkup Materi</strong>,{' '}
                <strong>Sumatif Akhir Semester (SAS)</strong>, dan{' '}
                <strong>Nilai Akhir</strong> yang langsung dihitung otomatis dari nilai yang sudah diinput.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Main Assessment Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-navy-900">
            <span>Tabel Penilaian: {activeSubject}</span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="text-slate-600 font-medium">{effectiveClass}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAddFormativeUnit}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md border border-sky-200 bg-sky-50 px-2.5 text-[11px] font-semibold text-sky-800 transition-colors hover:bg-sky-100"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Lingkup Materi Formatif</span>
            </button>

            <button
              type="button"
              onClick={handleAddSummativeUnit}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Lingkup Materi Sumatif</span>
            </button>
          </div>
        </div>

        {classStudents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada data siswa pada kelas <strong>{effectiveClass}</strong>. Tambahkan siswa melalui menu Data Siswa atau Buku Induk Siswa.
          </div>
        ) : (
          <div className="max-h-[68vh] overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead className="sticky top-0 z-30 shadow-[0_1px_0_0_#cbd5e1]">
                {/* Header Row 1: Top Group Headers */}
                <tr className="bg-slate-50 text-xs font-bold text-navy-900">
                  <th
                    rowSpan={3}
                    className="sticky left-0 z-40 w-12 min-w-[48px] max-w-[48px] border-b border-r border-slate-200 bg-slate-50 px-2.5 py-2.5 text-center"
                  >
                    No
                  </th>
                  <th
                    rowSpan={3}
                    className="sticky left-12 z-40 w-px whitespace-nowrap border-b border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-left"
                  >
                    Nama Siswa
                  </th>
                  <th
                    colSpan={totalFormativeTpCols + 1}
                    className="border-b border-r border-slate-200 bg-sky-100 px-3 py-2 text-center text-sky-900"
                  >
                    <div className="inline-flex items-center gap-2">
                      <span>Penilaian Formatif</span>
                      <button
                        type="button"
                        onClick={handleAddFormativeUnit}
                        title="Tambah Lingkup Materi Formatif"
                        className="inline-flex h-6 items-center gap-0.5 rounded border border-sky-300 bg-white px-1.5 text-[10px] font-semibold text-sky-800 hover:bg-sky-50"
                      >
                        <Plus className="h-3 w-3" />
                        <span>LM</span>
                      </button>
                    </div>
                  </th>
                  <th
                    colSpan={summativeUnits.length + 2}
                    className="border-b border-r border-slate-200 bg-emerald-100 px-3 py-2 text-center text-emerald-900"
                  >
                    Penilaian Sumatif
                  </th>
                  <th
                    rowSpan={3}
                    title="(Rata² Formatif × 0,2) + (Rata² Sumatif Lingkup Materi × 0,3) + (SAS Akhir Semester × 0,5)"
                    className="w-32 border-b border-r border-slate-200 bg-navy-50 px-2.5 py-2.5 text-center text-navy-900"
                  >
                    <div>Nilai Akhir</div>
                    <div className="mt-0.5 text-[10px] font-normal text-slate-500">
                      Otomatis
                    </div>
                    <div className="mt-0.5 text-[9px] font-semibold leading-tight text-navy-700">
                      20% F · 30% LM · 50% SAS
                    </div>
                  </th>
                  <th
                    rowSpan={3}
                    className="w-20 border-b border-slate-200 bg-slate-50 px-2.5 py-2.5 text-center text-slate-700"
                  >
                    Aksi
                  </th>
                </tr>

                {/* Header Row 2: Formative Lingkup Materi & Summative Sub-Groups */}
                <tr className="bg-slate-50 text-[11px] font-semibold text-slate-700">
                  {formativeUnits.map((unit) => (
                    <th
                      key={unit.id}
                      colSpan={unit.tps.length}
                      className="border-b border-r border-slate-200 bg-sky-50 px-2 py-1.5 text-center"
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        <span
                          className="max-w-[140px] truncate font-bold text-slate-800"
                          title={unit.title}
                        >
                          {unit.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddTpToUnit(unit.id)}
                          title={`Tambah TP pada ${unit.title}`}
                          className="inline-flex h-5 items-center gap-0.5 rounded border border-sky-200 bg-white px-1.5 text-[10px] font-semibold text-sky-700 hover:bg-sky-50"
                        >
                          <Plus className="h-2.5 w-2.5" />
                          <span>TP</span>
                        </button>
                        {formativeUnits.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveFormativeUnit(unit.id)}
                            title={`Hapus ${unit.title}`}
                            className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        )}
                      </div>
                    </th>
                  ))}

                  <th
                    rowSpan={2}
                    title="Rata-rata Penilaian Formatif yang sudah diisi"
                    className="w-20 border-b border-r border-slate-200 bg-sky-100 px-2 py-2 text-center text-sky-900"
                  >
                    <div>Rata²</div>
                    <div className="text-[10px] font-normal text-sky-700">Formatif</div>
                  </th>

                  <th
                    colSpan={summativeUnits.length + 1}
                    className="border-b border-r border-slate-200 bg-emerald-50 px-2 py-1.5 text-center"
                  >
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-bold text-slate-800">Sumatif Lingkup Materi</span>
                      <button
                        type="button"
                        onClick={handleAddSummativeUnit}
                        title="Tambah Lingkup Materi Sumatif"
                        className="inline-flex h-5 items-center gap-0.5 rounded border border-emerald-200 bg-white px-1.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-50"
                      >
                        <Plus className="h-2.5 w-2.5" />
                        <span>LM</span>
                      </button>
                    </div>
                  </th>

                  <th
                    rowSpan={2}
                    title="Sumatif Akhir Semester"
                    className="w-20 border-b border-r border-slate-200 bg-emerald-50 px-2 py-2 text-center text-slate-800"
                  >
                    <div>SAS</div>
                    <div className="text-[10px] font-normal text-slate-500">Akhir Sem.</div>
                  </th>
                </tr>

                {/* Header Row 3: Individual TP Columns & Summative Lingkup Materi Columns */}
                <tr className="bg-slate-50 text-[11px] font-semibold text-slate-600">
                  {formativeUnits.map((unit) =>
                    unit.tps.map((tp) => (
                      <th
                        key={`${unit.id}_${tp.id}`}
                        title={`${unit.title} — ${tp.code}: ${tp.label}`}
                        className="w-20 min-w-[78px] border-b border-r border-slate-200 bg-white px-1.5 py-1.5 text-center"
                      >
                        <div className="flex items-center justify-center gap-1">
                          <span className="font-mono text-[11px] font-bold text-navy-900">
                            {tp.code}
                          </span>
                          {unit.tps.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveTp(unit.id, tp.id)}
                              title={`Hapus ${tp.code}`}
                              className="inline-flex h-4 w-4 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      </th>
                    ))
                  )}

                  {summativeUnits.map((unit) => (
                    <th
                      key={unit.id}
                      title={unit.title}
                      className="w-20 min-w-[82px] border-b border-r border-slate-200 bg-white px-1.5 py-1.5 text-center"
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span className="max-w-[68px] truncate font-mono text-[11px] font-bold text-navy-900">
                          {unit.title}
                        </span>
                        {summativeUnits.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSummativeUnit(unit.id)}
                            title={`Hapus ${unit.title}`}
                            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        )}
                      </div>
                    </th>
                  ))}

                  <th
                    title="Rata-rata Sumatif Lingkup Materi yang sudah diisi"
                    className="w-24 min-w-[88px] border-b border-r border-slate-200 bg-emerald-100 px-1.5 py-1.5 text-center text-emerald-900"
                  >
                    <div className="text-[10px] font-bold leading-tight">Rata² Sumatif</div>
                    <div className="text-[9.5px] font-medium leading-tight text-emerald-700">
                      Lingkup Materi
                    </div>
                  </th>
                </tr>
              </thead>

              <tbody>
                {classStudents.map((stu, idx) => {
                  const d = drafts[stu.id] || makeEmptyRowDraft();
                  const summary = rowSummariesByStudentId[stu.id];
                  const expectedDocId = buildNilaiKuGradeDocId(
                    academicYear,
                    semester,
                    effectiveClass,
                    activeSubject,
                    stu.id
                  );
                  const existingSaved = savedByStudentId[stu.id] || savedByDocId[expectedDocId];
                  const canDeleteRow = Boolean(existingSaved) || Boolean(summary?.hasAnyDraftText);
                  const isRowDeleting = deletingStudentId === stu.id;

                  const finalScore = summary?.finalScore ?? null;
                  const isFinalBelowKkm = finalScore !== null && finalScore < kkm;

                  return (
                    <tr key={stu.id} className="group hover:bg-slate-50/70">
                      <td className="sticky left-0 z-10 w-12 min-w-[48px] max-w-[48px] border-b border-r border-slate-200 bg-white px-2.5 py-2 text-center font-mono text-xs font-semibold tabular-nums text-slate-600 group-hover:bg-slate-50">
                        {idx + 1}
                      </td>
                      <td className="sticky left-12 z-10 w-px whitespace-nowrap border-b border-r border-slate-200 bg-white px-3 py-2 group-hover:bg-slate-50">
                        <p className="font-semibold text-slate-900">{stu.name}</p>
                        <p className="font-mono text-[10px] tabular-nums text-slate-400">
                          {stu.nisn || stu.nis || '-'}
                        </p>
                      </td>

                      {/* Formative TP Inputs */}
                      {formativeUnits.map((unit) =>
                        unit.tps.map((tp) => {
                          const key = makeFormativeKey(unit.id, tp.id);
                          const raw = d.formative[key] ?? '';
                          const parsed = parseScoreInput(raw);
                          const isInvalid = !parsed.valid;
                          const belowKkm = parsed.valid && parsed.value !== null && parsed.value < kkm;
                          return (
                            <td key={`${stu.id}_${key}`} className="border-b border-r border-slate-200 px-1.5 py-2 text-center">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step="any"
                                value={raw}
                                onChange={(e) =>
                                  handleFormativeScoreChange(stu.id, unit.id, tp.id, e.target.value)
                                }
                                placeholder="-"
                                aria-label={`${stu.name} - ${unit.title} ${tp.code}`}
                                className={`h-8 w-16 rounded-md border px-1.5 text-center font-mono text-xs font-semibold tabular-nums focus:outline-none ${
                                  isInvalid
                                    ? 'border-rose-400 bg-rose-50 text-rose-700 focus:border-rose-500'
                                    : belowKkm
                                      ? 'border-amber-300 bg-amber-50/60 text-amber-900 focus:border-navy-900'
                                      : 'border-slate-200 bg-white text-navy-900 focus:border-navy-900'
                                }`}
                              />
                              {isInvalid && (
                                <span className="mt-0.5 block text-[10px] font-semibold text-rose-600">
                                  0–100
                                </span>
                              )}
                            </td>
                          );
                        })
                      )}

                      {/* Rata2 Formatif */}
                      <td className="border-b border-r border-slate-200 bg-sky-50/25 px-2 py-2 text-center font-mono text-xs font-bold tabular-nums text-sky-900">
                        {formatNilaiKuScore(summary?.avgFormative)}
                      </td>

                      {/* Summative Lingkup Materi Inputs */}
                      {summativeUnits.map((unit) => {
                        const raw = d.summativeUnits[unit.id] ?? '';
                        const parsed = parseScoreInput(raw);
                        const isInvalid = !parsed.valid;
                        const belowKkm = parsed.valid && parsed.value !== null && parsed.value < kkm;
                        return (
                          <td key={`${stu.id}_${unit.id}`} className="border-b border-r border-slate-200 px-1.5 py-2 text-center">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              value={raw}
                              onChange={(e) =>
                                handleSummativeUnitScoreChange(stu.id, unit.id, e.target.value)
                              }
                              placeholder="-"
                              aria-label={`${stu.name} - Sumatif ${unit.title}`}
                              className={`h-8 w-16 rounded-md border px-1.5 text-center font-mono text-xs font-semibold tabular-nums focus:outline-none ${
                                isInvalid
                                  ? 'border-rose-400 bg-rose-50 text-rose-700 focus:border-rose-500'
                                  : belowKkm
                                    ? 'border-amber-300 bg-amber-50/60 text-amber-900 focus:border-navy-900'
                                    : 'border-slate-200 bg-white text-navy-900 focus:border-navy-900'
                              }`}
                            />
                            {isInvalid && (
                              <span className="mt-0.5 block text-[10px] font-semibold text-rose-600">
                                0–100
                              </span>
                            )}
                          </td>
                        );
                      })}

                      {/* Rata2 Sumatif Lingkup Materi */}
                      <td className="border-b border-r border-slate-200 bg-emerald-50/30 px-2 py-2 text-center font-mono text-xs font-bold tabular-nums text-emerald-900">
                        {formatNilaiKuScore(summary?.avgSummativeLm)}
                      </td>

                      {/* SAS */}
                      {(() => {
                        const raw = d.sas;
                        const parsed = parseScoreInput(raw);
                        const isInvalid = !parsed.valid;
                        const belowKkm = parsed.valid && parsed.value !== null && parsed.value < kkm;
                        return (
                          <td key={`${stu.id}_sas`} className="border-b border-r border-slate-200 px-1.5 py-2 text-center">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              value={raw}
                              onChange={(e) =>
                                handleExamScoreChange(stu.id, 'sas', e.target.value)
                              }
                              placeholder="-"
                              aria-label={`${stu.name} - SAS`}
                              className={`h-8 w-16 rounded-md border px-1.5 text-center font-mono text-xs font-semibold tabular-nums focus:outline-none ${
                                isInvalid
                                  ? 'border-rose-400 bg-rose-50 text-rose-700 focus:border-rose-500'
                                  : belowKkm
                                    ? 'border-amber-300 bg-amber-50/60 text-amber-900 focus:border-navy-900'
                                    : 'border-slate-200 bg-white text-navy-900 focus:border-navy-900'
                              }`}
                            />
                            {isInvalid && (
                              <span className="mt-0.5 block text-[10px] font-semibold text-rose-600">
                                0–100
                              </span>
                            )}
                          </td>
                        );
                      })()}

                      {/* Nilai Akhir (Auto-Computed) */}
                      <td
                        className={`border-b border-r border-slate-200 px-2 py-2 text-center ${
                          finalScore === null
                            ? 'bg-slate-50/50'
                            : isFinalBelowKkm
                              ? 'bg-rose-50/50'
                              : 'bg-navy-50/40'
                        }`}
                      >
                        <div
                          className={`font-mono text-sm font-bold tabular-nums ${
                            finalScore === null
                              ? 'text-slate-400'
                              : isFinalBelowKkm
                                ? 'text-rose-700'
                                : 'text-navy-900'
                          }`}
                        >
                          {formatNilaiKuScore(finalScore)}
                        </div>
                        {finalScore !== null && (
                          <div
                            className={`text-[10px] font-semibold ${
                              isFinalBelowKkm ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {isFinalBelowKkm ? `< KKM (${kkm})` : 'Tuntas'}
                          </div>
                        )}
                      </td>

                      {/* Row Action */}
                      <td className="border-b border-slate-200 px-2 py-2 text-center">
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
                              ? `Hapus nilai tersimpan ${stu.name}`
                              : canDeleteRow
                                ? `Bersihkan isian nilai ${stu.name}`
                                : `Belum ada nilai untuk ${stu.name}`
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-rose-200 bg-white px-2 text-[11px] font-semibold text-rose-600 transition-colors hover:bg-rose-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-300 disabled:hover:bg-white"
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
