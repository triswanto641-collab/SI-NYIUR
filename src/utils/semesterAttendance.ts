import {
  MONTH_NAMES,
  type AttendanceRecord,
  type AttendanceStatus,
  type ClassName,
  type HolidayItem,
  type Student,
} from '../types';
import { getEffectiveSchoolDaysInMonth } from './holidays';

export interface SemesterMonthInfo {
  month: number; // 1-12
  year: number;
  monthKey: string; // YYYY-MM
  label: string; // e.g. "Juli 2026"
  shortName: string; // e.g. "Jul"
  effectiveDays: number;
  holidayDays: number;
  totalDays: number;
}

export interface StudentMonthAttendance {
  h: number;
  s: number;
  i: number;
  a: number;
}

export interface StudentSemesterAttendance {
  studentId: string;
  h: number;
  s: number;
  i: number;
  a: number;
  totalRecorded: number;
  pct: number;
  byMonth: Record<string, StudentMonthAttendance>;
}

export interface SemesterAttendanceSummary {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  semesterNumber: 1 | 2;
  startYear: number;
  endYear: number;
  periodLabel: string; // e.g. "Semester 1 (Juli – Desember 2026)"
  shortRangeLabel: string; // e.g. "Juli – Desember 2026"
  months: SemesterMonthInfo[];
  totalEffectiveDays: number;
  totalHolidayDays: number;
  byStudentId: Record<string, StudentSemesterAttendance>;
  totals: {
    h: number;
    s: number;
    i: number;
    a: number;
    totalRecorded: number;
    pct: number;
  };
}

const SHORT_MONTH_LABELS: Record<number, string> = {
  1: 'Jan',
  2: 'Feb',
  3: 'Mar',
  4: 'Apr',
  5: 'Mei',
  6: 'Jun',
  7: 'Jul',
  8: 'Agu',
  9: 'Sep',
  10: 'Okt',
  11: 'Nov',
  12: 'Des',
};

export function parseAcademicYearRange(academicYear: string): {
  startYear: number;
  endYear: number;
} {
  const match = String(academicYear || '').match(/(\d{4})\D+(\d{4})/);
  const fallbackYear = new Date().getFullYear();
  if (match) {
    const startYear = Number(match[1]);
    const endYear = Number(match[2]);
    if (Number.isFinite(startYear) && Number.isFinite(endYear)) {
      return { startYear, endYear };
    }
  }
  return { startYear: fallbackYear, endYear: fallbackYear + 1 };
}

export function getSemesterMonths(
  academicYear: string,
  semester: 'Ganjil' | 'Genap',
  customHolidays: HolidayItem[] = []
): {
  startYear: number;
  endYear: number;
  semesterNumber: 1 | 2;
  periodLabel: string;
  shortRangeLabel: string;
  months: SemesterMonthInfo[];
  totalEffectiveDays: number;
  totalHolidayDays: number;
} {
  const { startYear, endYear } = parseAcademicYearRange(academicYear);
  const isGenap = semester === 'Genap';
  const targetYear = isGenap ? endYear : startYear;
  const monthNumbers = isGenap ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12];

  let totalEffectiveDays = 0;
  let totalHolidayDays = 0;

  const months: SemesterMonthInfo[] = monthNumbers.map((month) => {
    const stats = getEffectiveSchoolDaysInMonth(targetYear, month, customHolidays);
    totalEffectiveDays += stats.effectiveDays;
    totalHolidayDays += stats.holidayDays;
    const monthKey = `${targetYear}-${String(month).padStart(2, '0')}`;
    const fullName = MONTH_NAMES[month - 1] || String(month);
    return {
      month,
      year: targetYear,
      monthKey,
      label: `${fullName} ${targetYear}`,
      shortName: SHORT_MONTH_LABELS[month] || fullName.slice(0, 3),
      effectiveDays: stats.effectiveDays,
      holidayDays: stats.holidayDays,
      totalDays: stats.totalDays,
    };
  });

  const semesterNumber: 1 | 2 = isGenap ? 2 : 1;
  const shortRangeLabel = isGenap
    ? `Januari – Juni ${targetYear}`
    : `Juli – Desember ${targetYear}`;
  const periodLabel = `Semester ${semesterNumber} (${shortRangeLabel})`;

  return {
    startYear,
    endYear,
    semesterNumber,
    periodLabel,
    shortRangeLabel,
    months,
    totalEffectiveDays,
    totalHolidayDays,
  };
}

export function computeSemesterAttendanceSummary(params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  className: ClassName;
  students: Student[];
  allAttendanceRecords: AttendanceRecord[];
  customHolidays?: HolidayItem[];
}): SemesterAttendanceSummary {
  const {
    academicYear,
    semester,
    className,
    students,
    allAttendanceRecords,
    customHolidays = [],
  } = params;

  const meta = getSemesterMonths(academicYear, semester, customHolidays);
  const monthKeySet = new Set(meta.months.map((m) => m.monthKey));

  // Deduplicate records per (studentId :: date)
  const latestByStudentAndDate = new Map<
    string,
    { studentId: string; monthKey: string; status: AttendanceStatus }
  >();

  allAttendanceRecords.forEach((rec) => {
    if (rec.className !== className) return;
    const monthKey =
      rec.monthKey && /^\d{4}-\d{2}$/.test(rec.monthKey)
        ? rec.monthKey
        : rec.date
          ? rec.date.slice(0, 7)
          : '';
    if (!monthKeySet.has(monthKey)) return;
    if (!rec.studentId || !rec.date) return;

    const dedupeKey = `${rec.studentId}::${rec.date}`;
    latestByStudentAndDate.set(dedupeKey, {
      studentId: rec.studentId,
      monthKey,
      status: rec.status,
    });
  });

  const byStudentId: Record<string, StudentSemesterAttendance> = {};
  students.forEach((stu) => {
    const byMonth: Record<string, StudentMonthAttendance> = {};
    meta.months.forEach((m) => {
      byMonth[m.monthKey] = { h: 0, s: 0, i: 0, a: 0 };
    });
    byStudentId[stu.id] = {
      studentId: stu.id,
      h: 0,
      s: 0,
      i: 0,
      a: 0,
      totalRecorded: 0,
      pct: 0,
      byMonth,
    };
  });

  latestByStudentAndDate.forEach((entry) => {
    const bucket = byStudentId[entry.studentId];
    if (!bucket) return;
    const monthBucket = bucket.byMonth[entry.monthKey];
    if (entry.status === 'H') {
      bucket.h += 1;
      if (monthBucket) monthBucket.h += 1;
    } else if (entry.status === 'S') {
      bucket.s += 1;
      if (monthBucket) monthBucket.s += 1;
    } else if (entry.status === 'I') {
      bucket.i += 1;
      if (monthBucket) monthBucket.i += 1;
    } else if (entry.status === 'A') {
      bucket.a += 1;
      if (monthBucket) monthBucket.a += 1;
    }
  });

  let totalH = 0;
  let totalS = 0;
  let totalI = 0;
  let totalA = 0;

  Object.values(byStudentId).forEach((stuStat) => {
    stuStat.totalRecorded = stuStat.h + stuStat.s + stuStat.i + stuStat.a;
    stuStat.pct =
      stuStat.totalRecorded > 0 ? (stuStat.h / stuStat.totalRecorded) * 100 : 0;
    totalH += stuStat.h;
    totalS += stuStat.s;
    totalI += stuStat.i;
    totalA += stuStat.a;
  });

  const totalRecordedAll = totalH + totalS + totalI + totalA;
  const totalPct = totalRecordedAll > 0 ? (totalH / totalRecordedAll) * 100 : 0;

  return {
    academicYear,
    semester,
    semesterNumber: meta.semesterNumber,
    startYear: meta.startYear,
    endYear: meta.endYear,
    periodLabel: meta.periodLabel,
    shortRangeLabel: meta.shortRangeLabel,
    months: meta.months,
    totalEffectiveDays: meta.totalEffectiveDays,
    totalHolidayDays: meta.totalHolidayDays,
    byStudentId,
    totals: {
      h: totalH,
      s: totalS,
      i: totalI,
      a: totalA,
      totalRecorded: totalRecordedAll,
      pct: totalPct,
    },
  };
}
