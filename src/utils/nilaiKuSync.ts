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

export type NilaiKuOverwriteMode = 'skip-existing' | 'overwrite';

export interface NilaiKuMatchedStudentRow {
  student: Student;
  nilaiKuRecord: NilaiKuGradeRecord;
  rawFinalScore: number;
  roundedScore: number;
  avgFormative: number | null;
  avgSummativeLm: number | null;
  sasScore: number | null;
  existingRaporGrade?: RaporGradeRecord;
  existingScore: number | null;
  isSameScore: boolean;
}

export interface NilaiKuSubjectSummary {
  subjectName: string;
  nilaiKuSubjectNames: string[];
  isStandardRaporSubject: boolean;
  tpConfig?: RaporTpConfig;
  rows: NilaiKuMatchedStudentRow[];
  totalClassStudents: number;
  existingRaporCount: number;
  newCount: number;
  updateDiffCount: number;
  unchangedCount: number;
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

export function buildNilaiKuPullSummaries(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  fase: RaporFase;
  tingkat: string;
  students: Student[];
  subjectOptions: string[];
  nilaiKuConfigs: NilaiKuConfig[];
  nilaiKuGrades: NilaiKuGradeRecord[];
  raporGrades: RaporGradeRecord[];
  tpConfigs: RaporTpConfig[];
}): NilaiKuSubjectSummary[] {
  const {
    academicYear,
    semester,
    className,
    fase,
    tingkat,
    students,
    subjectOptions,
    nilaiKuConfigs,
    nilaiKuGrades,
    raporGrades,
    tpConfigs,
  } = params;

  const targetClassKey = normalizeKey(className);
  const matchStudent = buildStudentMatcher(students);

  // Map normalized subject name -> canonical RaporKu subject option
  const canonicalSubjectByKey = new Map<string, string>();
  const subjectOrder = new Map<string, number>();
  subjectOptions.forEach((subj, idx) => {
    const clean = subj.trim();
    if (!clean) return;
    const key = normalizeKey(clean);
    canonicalSubjectByKey.set(key, clean);
    subjectOrder.set(key, idx);
  });

  // Lookup NilaiKu config by normalized subject
  const configBySubjectKey = new Map<string, NilaiKuConfig>();
  nilaiKuConfigs.forEach((cfg) => {
    if (
      cfg.academicYear === academicYear &&
      cfg.semester === semester &&
      normalizeKey(cfg.className) === targetClassKey
    ) {
      configBySubjectKey.set(normalizeKey(cfg.subjectName), cfg);
    }
  });

  // Lookup TP config for RaporKu by normalized subject
  const tpConfigBySubjectKey = new Map<string, RaporTpConfig>();
  tpConfigs.forEach((cfg) => {
    if (cfg.academicYear !== academicYear || cfg.semester !== semester) return;
    const key = normalizeKey(cfg.subjectName);
    if (cfg.tingkat === tingkat) {
      tpConfigBySubjectKey.set(key, cfg);
    } else if (!cfg.tingkat && cfg.fase === fase && !tpConfigBySubjectKey.has(key)) {
      tpConfigBySubjectKey.set(key, cfg);
    }
  });

  // Index existing RaporKu grades for fast lookup
  const raporBySubjectAndStudent = new Map<string, RaporGradeRecord>();
  const raporByDocId = new Map<string, RaporGradeRecord>();
  raporGrades.forEach((g) => {
    raporByDocId.set(g.id, g);
    if (
      g.academicYear === academicYear &&
      g.semester === semester &&
      normalizeKey(g.className) === targetClassKey
    ) {
      raporBySubjectAndStudent.set(`${normalizeKey(g.subjectName)}::${g.studentId}`, g);
    }
  });

  // Group NilaiKu grades for active scope by canonical subject key
  const grouped = new Map<
    string,
    {
      displayName: string;
      rawNames: Set<string>;
      isStandard: boolean;
      rowsByStudentId: Map<string, NilaiKuMatchedStudentRow>;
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
    const canonicalName = canonicalSubjectByKey.get(rawKey) || rawSubj;
    const groupKey = normalizeKey(canonicalName);

    const cfg = configBySubjectKey.get(rawKey) || configBySubjectKey.get(groupKey);
    const resolved = resolveEffectiveNilaiKuScore(rec, cfg);
    if (resolved.finalScore === null) return;

    const roundedScore = Math.max(0, Math.min(100, Math.round(resolved.finalScore)));
    const expectedDocId = buildRaporGradeDocId(
      academicYear,
      semester,
      className,
      canonicalName,
      stu.id
    );
    const existingRapor =
      raporBySubjectAndStudent.get(`${groupKey}::${stu.id}`) ||
      raporByDocId.get(expectedDocId);
    const existingScore =
      existingRapor && Number.isFinite(existingRapor.score) ? existingRapor.score : null;

    if (!grouped.has(groupKey)) {
      grouped.set(groupKey, {
        displayName: canonicalName,
        rawNames: new Set<string>(),
        isStandard: canonicalSubjectByKey.has(rawKey),
        rowsByStudentId: new Map<string, NilaiKuMatchedStudentRow>(),
      });
    }

    const bucket = grouped.get(groupKey)!;
    bucket.rawNames.add(rawSubj);

    const prevRow = bucket.rowsByStudentId.get(stu.id);
    if (
      !prevRow ||
      (rec.updatedAtMs || 0) >= (prevRow.nilaiKuRecord.updatedAtMs || 0)
    ) {
      bucket.rowsByStudentId.set(stu.id, {
        student: stu,
        nilaiKuRecord: rec,
        rawFinalScore: resolved.finalScore,
        roundedScore,
        avgFormative: resolved.avgFormative,
        avgSummativeLm: resolved.avgSummativeLm,
        sasScore: resolved.sasScore,
        existingRaporGrade: existingRapor,
        existingScore,
        isSameScore: existingScore !== null && existingScore === roundedScore,
      });
    }
  });

  const studentOrder = new Map<string, number>();
  students.forEach((stu, idx) => studentOrder.set(stu.id, idx));

  const summaries: NilaiKuSubjectSummary[] = [];
  grouped.forEach((bucket, groupKey) => {
    const rows = Array.from(bucket.rowsByStudentId.values()).sort(
      (a, b) => (studentOrder.get(a.student.id) ?? 9999) - (studentOrder.get(b.student.id) ?? 9999)
    );

    let existingRaporCount = 0;
    let newCount = 0;
    let updateDiffCount = 0;
    let unchangedCount = 0;

    rows.forEach((r) => {
      if (r.existingRaporGrade) {
        existingRaporCount += 1;
        if (r.isSameScore) unchangedCount += 1;
        else updateDiffCount += 1;
      } else {
        newCount += 1;
      }
    });

    summaries.push({
      subjectName: bucket.displayName,
      nilaiKuSubjectNames: Array.from(bucket.rawNames),
      isStandardRaporSubject: bucket.isStandard,
      tpConfig: tpConfigBySubjectKey.get(groupKey),
      rows,
      totalClassStudents: students.length,
      existingRaporCount,
      newCount,
      updateDiffCount,
      unchangedCount,
    });
  });

  summaries.sort((a, b) => {
    const ia = subjectOrder.get(normalizeKey(a.subjectName)) ?? 999;
    const ib = subjectOrder.get(normalizeKey(b.subjectName)) ?? 999;
    return ia - ib || a.subjectName.localeCompare(b.subjectName, 'id');
  });

  return summaries;
}

export function getEligibleRowsForPull(
  rows: NilaiKuMatchedStudentRow[],
  overwriteMode: NilaiKuOverwriteMode
): NilaiKuMatchedStudentRow[] {
  return rows.filter((row) => {
    if (!row.existingRaporGrade) return true;
    if (overwriteMode === 'overwrite') return !row.isSameScore;
    return false;
  });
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

