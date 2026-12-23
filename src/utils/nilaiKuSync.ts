import {
  buildRaporGradeDocId,
  computeNilaiKuSummary,
  createDefaultNilaiKuColumns,
  getFaseFromClassName,
  getTingkatFromClassName,
  type ClassName,
  type NilaiKuConfig,
  type NilaiKuGradeRecord,
  type RaporFase,
  type RaporGradeRecord,
  type RaporTpConfig,
  type Student,
} from '../types';

export interface LiveNilaiKuScoreEntry {
  student: Student;
  nilaiKuRecord: NilaiKuGradeRecord;
  rawFinalScore: number;
  roundedScore: number;
}

function normalizeKey(raw: string | undefined | null): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function isUsefulStudentCode(raw: string | undefined | null): boolean {
  const clean = String(raw ?? '').trim().toLowerCase();
  if (!clean) return false;
  if (clean === '-' || clean === '--' || clean === 'n/a' || clean === 'na' || clean === 'null') {
    return false;
  }
  return !/^0+$/.test(clean);
}

function buildStudentMatcher(students: Student[]) {
  const byId = new Map<string, Student>();
  const nisnCounts = new Map<string, number>();
  const nisCounts = new Map<string, number>();
  const nameCounts = new Map<string, number>();

  students.forEach((stu) => {
    byId.set(stu.id, stu);
    if (isUsefulStudentCode(stu.nisn)) {
      const k = stu.nisn.trim();
      nisnCounts.set(k, (nisnCounts.get(k) || 0) + 1);
    }
    if (isUsefulStudentCode(stu.nis)) {
      const k = stu.nis.trim();
      nisCounts.set(k, (nisCounts.get(k) || 0) + 1);
    }
    const nk = normalizeKey(stu.name);
    if (nk) nameCounts.set(nk, (nameCounts.get(nk) || 0) + 1);
  });

  const byNisn = new Map<string, Student>();
  const byNis = new Map<string, Student>();
  const byName = new Map<string, Student>();

  students.forEach((stu) => {
    if (isUsefulStudentCode(stu.nisn) && nisnCounts.get(stu.nisn.trim()) === 1) {
      byNisn.set(stu.nisn.trim(), stu);
    }
    if (isUsefulStudentCode(stu.nis) && nisCounts.get(stu.nis.trim()) === 1) {
      byNis.set(stu.nis.trim(), stu);
    }
    const nk = normalizeKey(stu.name);
    if (nk && nameCounts.get(nk) === 1) {
      byName.set(nk, stu);
    }
  });

  return (rec: NilaiKuGradeRecord): Student | undefined => {
    const direct = byId.get(rec.studentId);
    if (direct) return direct;
    const cleanNisn = isUsefulStudentCode(rec.nisn) ? rec.nisn.trim() : '';
    if (cleanNisn && byNisn.has(cleanNisn)) return byNisn.get(cleanNisn);
    const cleanNis = isUsefulStudentCode(rec.nis) ? rec.nis.trim() : '';
    if (cleanNis && byNis.has(cleanNis)) return byNis.get(cleanNis);
    const cleanName = normalizeKey(rec.studentName);
    if (cleanName && byName.has(cleanName)) return byName.get(cleanName);
    return undefined;
  };
}

function clampScore100(val: number): number {
  return Math.max(0, Math.min(100, Math.round(val * 100) / 100));
}

export function resolveEffectiveNilaiKuScore(
  rec: NilaiKuGradeRecord,
  config?: NilaiKuConfig
): {
  finalScore: number | null;
  avgFormative: number | null;
  avgSummativeLm: number | null;
  sasScore: number | null;
} {
  const defaults = createDefaultNilaiKuColumns();
  const formativeUnits = config?.formativeUnits?.length
    ? config.formativeUnits
    : defaults.formativeUnits;
  const summativeUnits = config?.summativeUnits?.length
    ? config.summativeUnits
    : defaults.summativeUnits;

  const summary = computeNilaiKuSummary({
    formativeUnits,
    summativeUnits,
    formativeScores: rec.formativeScores || [],
    summativeUnitScores: rec.summativeUnitScores || [],
    stsScore: rec.stsScore,
    sasScore: rec.sasScore,
    calculationMode: config?.calculationMode || defaults.calculationMode,
    formativeWeight: config?.formativeWeight ?? defaults.formativeWeight,
    summativeWeight: config?.summativeWeight ?? defaults.summativeWeight,
  });

  const hasSavedFinal =
    typeof rec.finalScore === 'number' && Number.isFinite(rec.finalScore);

  const sasScore =
    typeof rec.sasScore === 'number' && Number.isFinite(rec.sasScore)
      ? clampScore100(rec.sasScore)
      : null;

  // Prefer recomputed score when the grade record has matching component entries;
  // fall back to stored finalScore so grades created with legacy/custom columns are never dropped.
  if (summary.filledCount > 0 && summary.finalScore !== null) {
    return {
      finalScore: clampScore100(summary.finalScore),
      avgFormative: summary.avgFormative,
      avgSummativeLm: summary.avgSummativeLm,
      sasScore,
    };
  }

  if (hasSavedFinal) {
    return {
      finalScore: clampScore100(rec.finalScore as number),
      avgFormative: summary.avgFormative,
      avgSummativeLm: summary.avgSummativeLm,
      sasScore,
    };
  }

  return {
    finalScore: null,
    avgFormative: summary.avgFormative,
    avgSummativeLm: summary.avgSummativeLm,
    sasScore,
  };
}

export function buildLiveNilaiKuScoreMap(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  subjectName: string;
  students: Student[];
  nilaiKuConfigs?: NilaiKuConfig[];
  nilaiKuGrades?: NilaiKuGradeRecord[];
}): Record<string, LiveNilaiKuScoreEntry> {
  const {
    academicYear,
    semester,
    className,
    subjectName,
    students,
    nilaiKuConfigs = [],
    nilaiKuGrades = [],
  } = params;

  const targetClassKey = normalizeKey(className);
  const targetSubjectKey = normalizeKey(subjectName);
  if (!targetClassKey || !targetSubjectKey || students.length === 0 || nilaiKuGrades.length === 0) {
    return {};
  }

  const matchStudent = buildStudentMatcher(students);

  // Pick newest matching NilaiKu config for this exact class & subject
  const matchingConfigs = nilaiKuConfigs
    .filter(
      (cfg) =>
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        normalizeKey(cfg.className) === targetClassKey &&
        normalizeKey(cfg.subjectName) === targetSubjectKey
    )
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  const activeCfg = matchingConfigs[0];

  const result: Record<string, LiveNilaiKuScoreEntry> = {};

  nilaiKuGrades.forEach((rec) => {
    if (
      rec.academicYear !== academicYear ||
      rec.semester !== semester ||
      normalizeKey(rec.className) !== targetClassKey ||
      normalizeKey(rec.subjectName) !== targetSubjectKey
    ) {
      return;
    }

    const stu = matchStudent(rec);
    if (!stu) return;

    const resolved = resolveEffectiveNilaiKuScore(rec, activeCfg);
    if (resolved.finalScore === null) return;

    const prev = result[stu.id];
    if (!prev || (rec.updatedAtMs || 0) >= (prev.nilaiKuRecord.updatedAtMs || 0)) {
      result[stu.id] = {
        student: stu,
        nilaiKuRecord: rec,
        rawFinalScore: resolved.finalScore,
        roundedScore: Math.max(0, Math.min(100, Math.round(resolved.finalScore))),
      };
    }
  });

  return result;
}

export function mergeRaporGradesWithNilaiKu(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  fase: RaporFase;
  students: Student[];
  subjectOptions: string[];
  raporGrades: RaporGradeRecord[];
  nilaiKuConfigs?: NilaiKuConfig[];
  nilaiKuGrades?: NilaiKuGradeRecord[];
}): RaporGradeRecord[] {
  const {
    academicYear,
    semester,
    className,
    fase,
    students,
    subjectOptions,
    raporGrades,
    nilaiKuConfigs = [],
    nilaiKuGrades = [],
  } = params;

  const targetClassKey = normalizeKey(className);
  if (!targetClassKey || nilaiKuGrades.length === 0 || students.length === 0) {
    return raporGrades;
  }

  const matchStudent = buildStudentMatcher(students);

  // Map normalized subject name -> canonical RaporKu subject option
  const canonicalSubjectByKey = new Map<string, string>();
  subjectOptions.forEach((subj) => {
    const clean = subj.trim();
    if (clean) canonicalSubjectByKey.set(normalizeKey(clean), clean);
  });

  // Lookup NilaiKu config by normalized subject (prefer newest)
  const configBySubjectKey = new Map<string, NilaiKuConfig>();
  nilaiKuConfigs
    .filter(
      (cfg) =>
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        normalizeKey(cfg.className) === targetClassKey
    )
    .sort((a, b) => (a.updatedAtMs || 0) - (b.updatedAtMs || 0))
    .forEach((cfg) => {
      configBySubjectKey.set(normalizeKey(cfg.subjectName), cfg);
    });

  // Resolve latest NilaiKu score per (canonicalSubjectKey :: studentId)
  const liveByKey = new Map<
    string,
    {
      canonicalSubject: string;
      student: Student;
      roundedScore: number;
      updatedAtMs: number;
    }
  >();

  nilaiKuGrades.forEach((rec) => {
    if (
      rec.academicYear !== academicYear ||
      rec.semester !== semester ||
      normalizeKey(rec.className) !== targetClassKey
    ) {
      return;
    }
    const stu = matchStudent(rec);
    if (!stu) return;

    const rawSubj = (rec.subjectName || '').trim();
    if (!rawSubj) return;
    const rawKey = normalizeKey(rawSubj);
    const canonicalSubject = canonicalSubjectByKey.get(rawKey) || rawSubj;
    const groupKey = normalizeKey(canonicalSubject);

    const cfg = configBySubjectKey.get(rawKey) || configBySubjectKey.get(groupKey);
    const resolved = resolveEffectiveNilaiKuScore(rec, cfg);
    if (resolved.finalScore === null) return;

    const roundedScore = Math.max(0, Math.min(100, Math.round(resolved.finalScore)));
    const mapKey = `${groupKey}::${stu.id}`;
    const prev = liveByKey.get(mapKey);
    const updatedAtMs = rec.updatedAtMs || 0;
    if (!prev || updatedAtMs >= prev.updatedAtMs) {
      liveByKey.set(mapKey, {
        canonicalSubject,
        student: stu,
        roundedScore,
        updatedAtMs,
      });
    }
  });

  if (liveByKey.size === 0) return raporGrades;

  const matchedLiveKeys = new Set<string>();
  const merged: RaporGradeRecord[] = raporGrades.map((g) => {
    if (
      g.academicYear !== academicYear ||
      g.semester !== semester ||
      normalizeKey(g.className) !== targetClassKey
    ) {
      return g;
    }
    const mapKey = `${normalizeKey(g.subjectName)}::${g.studentId}`;
    const live = liveByKey.get(mapKey);
    if (!live) return g;
    matchedLiveKeys.add(mapKey);
    if (g.score === live.roundedScore) return g;
    return {
      ...g,
      score: live.roundedScore,
      updatedAtMs: Math.max(g.updatedAtMs || 0, live.updatedAtMs),
    };
  });

  liveByKey.forEach((live, mapKey) => {
    if (matchedLiveKeys.has(mapKey)) return;
    merged.push({
      id: buildRaporGradeDocId(
        academicYear,
        semester,
        className,
        live.canonicalSubject,
        live.student.id
      ),
      schoolId: '',
      academicYear,
      semester,
      className,
      fase,
      subjectName: live.canonicalSubject,
      studentId: live.student.id,
      studentName: (live.student.name || 'Siswa').trim() || 'Siswa',
      nis: (live.student.nis || '-').trim() || '-',
      nisn: (live.student.nisn || '-').trim() || '-',
      score: live.roundedScore,
      optimalTpIds: [],
      improvementTpIds: [],
      description: '',
      updatedAtMs: live.updatedAtMs,
    });
  });

  return merged;
}

function getTingkatOfClass(className: string): string {
  const fase = getFaseFromClassName(className);
  return getTingkatFromClassName(className, fase);
}

export function resolveKkmFromNilaiKu(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className?: ClassName;
  tingkat?: string;
  subjectName: string;
  nilaiKuConfigs?: NilaiKuConfig[];
  tpConfig?: RaporTpConfig;
}): { kkm: number; source: 'nilaiku' | 'tp' | 'default' } {
  const {
    academicYear,
    semester,
    className,
    tingkat,
    subjectName,
    nilaiKuConfigs = [],
    tpConfig,
  } = params;

  const targetSubjKey = normalizeKey(subjectName);
  const targetClassKey = normalizeKey(className);
  const effectiveTingkat = tingkat || (className ? getTingkatOfClass(className) : '');
  const classMatchesTingkat =
    Boolean(className) && (!effectiveTingkat || getTingkatOfClass(className!) === effectiveTingkat);

  if (targetSubjKey && nilaiKuConfigs.length > 0) {
    const scopeConfigs = nilaiKuConfigs.filter(
      (cfg) =>
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        normalizeKey(cfg.subjectName) === targetSubjKey &&
        typeof cfg.kkm === 'number' &&
        Number.isFinite(cfg.kkm)
    );

    if (classMatchesTingkat && targetClassKey) {
      const exactMatches = scopeConfigs
        .filter((cfg) => normalizeKey(cfg.className) === targetClassKey)
        .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      if (exactMatches.length > 0) {
        return { kkm: clampScore100(exactMatches[0].kkm as number), source: 'nilaiku' };
      }
    }

    if (effectiveTingkat) {
      const tingkatMatches = scopeConfigs
        .filter((cfg) => getTingkatOfClass(cfg.className) === effectiveTingkat)
        .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      if (tingkatMatches.length > 0) {
        return { kkm: clampScore100(tingkatMatches[0].kkm as number), source: 'nilaiku' };
      }
    }
  }

  if (typeof tpConfig?.kkm === 'number' && Number.isFinite(tpConfig.kkm)) {
    return { kkm: clampScore100(tpConfig.kkm), source: 'tp' };
  }

  return { kkm: 75, source: 'default' };
}

export function buildKkmMapFromNilaiKu(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  tingkat: string;
  fase: RaporFase;
  subjectOptions?: string[];
  nilaiKuConfigs?: NilaiKuConfig[];
  tpConfigs?: RaporTpConfig[];
}): Record<string, number> {
  const {
    academicYear,
    semester,
    className,
    tingkat,
    fase,
    subjectOptions = [],
    nilaiKuConfigs = [],
    tpConfigs = [],
  } = params;

  const canonicalByKey = new Map<string, string>();
  subjectOptions.forEach((subj) => {
    const clean = subj.trim();
    if (clean) canonicalByKey.set(normalizeKey(clean), clean);
  });

  const toCanonical = (name: string) => canonicalByKey.get(normalizeKey(name)) || name;
  const map: Record<string, number> = {};

  // 1. Legacy Fase-scoped TP configs
  tpConfigs.forEach((cfg) => {
    if (
      cfg.academicYear === academicYear &&
      cfg.semester === semester &&
      !cfg.tingkat &&
      cfg.fase === fase &&
      typeof cfg.kkm === 'number' &&
      Number.isFinite(cfg.kkm)
    ) {
      map[toCanonical(cfg.subjectName)] = clampScore100(cfg.kkm);
    }
  });

  // 2. Exact Tingkat-scoped TP configs
  tpConfigs.forEach((cfg) => {
    if (
      cfg.academicYear === academicYear &&
      cfg.semester === semester &&
      cfg.tingkat === tingkat &&
      typeof cfg.kkm === 'number' &&
      Number.isFinite(cfg.kkm)
    ) {
      map[toCanonical(cfg.subjectName)] = clampScore100(cfg.kkm);
    }
  });

  // 3. NilaiKu configs for same Tingkat (oldest first so newest wins)
  const targetClassKey = normalizeKey(className);
  const tingkatNilaiKu = nilaiKuConfigs
    .filter(
      (cfg) =>
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        getTingkatOfClass(cfg.className) === tingkat &&
        typeof cfg.kkm === 'number' &&
        Number.isFinite(cfg.kkm)
    )
    .sort((a, b) => (a.updatedAtMs || 0) - (b.updatedAtMs || 0));

  tingkatNilaiKu.forEach((cfg) => {
    map[toCanonical(cfg.subjectName)] = clampScore100(cfg.kkm as number);
  });

  // 4. Exact class match in NilaiKu (highest priority, newest wins)
  const exactNilaiKu = tingkatNilaiKu.filter(
    (cfg) => normalizeKey(cfg.className) === targetClassKey
  );
  exactNilaiKu.forEach((cfg) => {
    map[toCanonical(cfg.subjectName)] = clampScore100(cfg.kkm as number);
  });

  return map;
}

export function resolveDefaultKktpFromNilaiKu(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  tingkat: string;
  fase: RaporFase;
  nilaiKuConfigs?: NilaiKuConfig[];
  tpConfigs?: RaporTpConfig[];
}): number {
  const kkmMap = buildKkmMapFromNilaiKu(params);
  const values = Object.values(kkmMap).filter((v) => Number.isFinite(v));
  if (values.length === 0) return 75;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return Math.round(sum / values.length);
}

