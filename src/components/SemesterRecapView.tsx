import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, FileSpreadsheet, Printer } from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  CLASS_LIST,
  MONTH_NAMES,
  type AttendanceRecord,
  type ClassName,
  type HolidayItem,
  type HomeroomTeacher,
  type Model8355Entry,
  type SchoolSettings,
  type Student,
} from '../types';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { computeSemesterAttendanceSummary } from '../utils/semesterAttendance';
import { usePrint } from './PrintProvider';
import { SignatureBlock } from './SignatureBlock';
import { useToast } from './Toast';

interface SemesterRecapViewProps {
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  allowedClasses?: ClassName[];
  students: Student[];
  model8355ByStudent?: Record<string, Model8355Entry>;
  allAttendanceRecords: AttendanceRecord[];
  customHolidays: HolidayItem[];
  settings: SchoolSettings;
  teacher?: HomeroomTeacher;
  absensiSubTabs?: React.ReactNode;
}

export const SemesterRecapView: React.FC<SemesterRecapViewProps> = ({
  activeClass,
  onClassChange,
  allowedClasses,
  students,
  model8355ByStudent = {},
  allAttendanceRecords,
  customHolidays,
  settings,
  teacher,
  absensiSubTabs,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();

  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(settings.semester || 'Ganjil');
  const [mode, setMode] = useState<'summary' | 'monthly'>('summary');

  useEffect(() => {
    setSemester(settings.semester || 'Ganjil');
  }, [settings.semester]);

  const classList = useMemo(() => {
    const base = allowedClasses && allowedClasses.length > 0 ? [...allowedClasses] : [...CLASS_LIST];
    if (activeClass && !base.includes(activeClass)) {
      base.unshift(activeClass);
    }
    return base;
  }, [allowedClasses, activeClass]);

  const academicYear = settings.academicYear || '2026/2027';

  const summary = useMemo(
    () =>
      computeSemesterAttendanceSummary({
        academicYear,
        semester,
        className: activeClass,
        students,
        allAttendanceRecords,
        customHolidays,
      }),
    [academicYear, semester, activeClass, students, allAttendanceRecords, customHolidays]
  );

  const rows = useMemo(
    () =>
      students.map((stu, idx) => {
        const stat = summary.byStudentId[stu.id] || {
          studentId: stu.id,
          h: 0,
          s: 0,
          i: 0,
          a: 0,
          totalRecorded: 0,
          pct: 0,
          byMonth: {},
        };
        return {
          no: idx + 1,
          id: stu.id,
          nis: stu.nis,
          nisn: stu.nisn,
          name: stu.name,
          gender: model8355ByStudent[stu.id]?.gender || '',
          stat,
        };
      }),
    [students, summary, model8355ByStudent]
  );

  const lastMonthInfo = summary.months[summary.months.length - 1];
  const lastDayLabel = lastMonthInfo
    ? `${lastMonthInfo.totalDays} ${MONTH_NAMES[lastMonthInfo.month - 1] || ''} ${lastMonthInfo.year}`
    : '';

  const handleDownloadExcel = () => {
    if (rows.length === 0) {
      showToast('Tidak ada data siswa untuk diekspor pada kelas ini.', 'error');
      return;
    }

    const wb = XLSX.utils.book_new();
    const city = settings.city || 'Tempat';
    const effectiveSummary = `Hari Efektif Semester: ${summary.totalEffectiveDays} hari | Hari Libur: ${summary.totalHolidayDays} hari`;

    // Sheet 1: Rekap Ringkas Semester
    const summaryAoa: Array<Array<string | number>> = [
      [(settings.schoolName || 'SEKOLAH DASAR').toUpperCase()],
      [`REKAPITULASI KEHADIRAN SEMESTER ${summary.semesterNumber} - ${activeClass.toUpperCase()}`],
      [
        `Periode: ${summary.shortRangeLabel} | Tahun Ajaran: ${academicYear} | ${effectiveSummary}`,
      ],
      [],
      ['No', 'NIS', 'NISN', 'Nama Siswa', 'L/P', 'Hadir (H)', 'Sakit (S)', 'Izin (I)', 'Alpa (A)', 'Total Tercatat', 'Kehadiran (%)'],
    ];

    rows.forEach((r) => {
      summaryAoa.push([
        r.no,
        r.nis,
        r.nisn,
        r.name,
        r.gender || '-',
        r.stat.h,
        r.stat.s,
        r.stat.i,
        r.stat.a,
        r.stat.totalRecorded,
        `${r.stat.pct.toFixed(1)}%`,
      ]);
    });

    summaryAoa.push([
      '',
      '',
      '',
      'TOTAL AKUMULASI KELAS',
      '',
      summary.totals.h,
      summary.totals.s,
      summary.totals.i,
      summary.totals.a,
      summary.totals.totalRecorded,
      `${summary.totals.pct.toFixed(1)}%`,
    ]);

    summaryAoa.push([]);
    summaryAoa.push([]);
    summaryAoa.push(['', 'Mengetahui,', '', '', '', '', '', `${city}, ${lastDayLabel}`]);
    summaryAoa.push(['', 'Kepala Sekolah', '', '', '', '', '', `Wali ${activeClass}`]);
    summaryAoa.push([]);
    summaryAoa.push([]);
    summaryAoa.push([]);
    summaryAoa.push([
      '',
      settings.principalName || '....................................',
      '',
      '',
      '',
      '',
      '',
      teacher?.name || '....................................',
    ]);
    summaryAoa.push([
      '',
      `NIP. ${settings.principalNip || '-'}`,
      '',
      '',
      '',
      '',
      '',
      `NIP. ${teacher?.nip || '-'}`,
    ]);

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
    wsSummary['!cols'] = [
      { wch: 5 },
      { wch: 14 },
      { wch: 16 },
      { wch: 28 },
      { wch: 6 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 14 },
      { wch: 14 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap Ringkas');

    // Sheet 2: Rincian Per Bulan
    const monthlyHeaderTop: Array<string | number> = ['No', 'Nama Siswa', 'NISN'];
    const monthlyHeaderSub: Array<string | number> = ['', '', ''];
    const merges: XLSX.Range[] = [
      { s: { r: 4, c: 0 }, e: { r: 5, c: 0 } },
      { s: { r: 4, c: 1 }, e: { r: 5, c: 1 } },
      { s: { r: 4, c: 2 }, e: { r: 5, c: 2 } },
    ];

    summary.months.forEach((m, idx) => {
      const startCol = 3 + idx * 4;
      monthlyHeaderTop.push(m.label, '', '', '');
      monthlyHeaderSub.push('H', 'S', 'I', 'A');
      merges.push({ s: { r: 4, c: startCol }, e: { r: 4, c: startCol + 3 } });
    });

    const totalStartCol = 3 + summary.months.length * 4;
    monthlyHeaderTop.push(`Total Semester ${summary.semesterNumber}`, '', '', '', '');
    monthlyHeaderSub.push('H', 'S', 'I', 'A', '%');
    merges.push({ s: { r: 4, c: totalStartCol }, e: { r: 4, c: totalStartCol + 4 } });

    const monthlyAoa: Array<Array<string | number>> = [
      [(settings.schoolName || 'SEKOLAH DASAR').toUpperCase()],
      [`RINCIAN KEHADIRAN PER BULAN - ${summary.periodLabel.toUpperCase()} - ${activeClass.toUpperCase()}`],
      [`Tahun Ajaran: ${academicYear} | ${effectiveSummary}`],
      [],
      monthlyHeaderTop,
      monthlyHeaderSub,
    ];

    rows.forEach((r) => {
      const line: Array<string | number> = [r.no, r.name, r.nisn];
      summary.months.forEach((m) => {
        const mc = r.stat.byMonth[m.monthKey] || { h: 0, s: 0, i: 0, a: 0 };
        line.push(mc.h, mc.s, mc.i, mc.a);
      });
      line.push(r.stat.h, r.stat.s, r.stat.i, r.stat.a, `${r.stat.pct.toFixed(1)}%`);
      monthlyAoa.push(line);
    });

    const wsMonthly = XLSX.utils.aoa_to_sheet(monthlyAoa);
    wsMonthly['!merges'] = merges;
    wsMonthly['!cols'] = [
      { wch: 5 },
      { wch: 26 },
      { wch: 15 },
      ...summary.months.flatMap(() => [{ wch: 4.5 }, { wch: 4.5 }, { wch: 4.5 }, { wch: 4.5 }]),
      { wch: 5.5 },
      { wch: 5.5 },
      { wch: 5.5 },
      { wch: 5.5 },
      { wch: 9 },
    ];
    XLSX.utils.book_append_sheet(wb, wsMonthly, 'Rincian Per Bulan');

    const safeClass = activeClass.replace(/\s+/g, '_');
    const safeYear = academicYear.replace(/\//g, '-');
    const fileName = `Rekap_Semester_${summary.semesterNumber}_${safeClass}_${safeYear}.xlsx`;
    XLSX.writeFile(wb, fileName);
    showToast(`File Excel berhasil diunduh: ${fileName}`, 'success');
  };

  const handlePrint = () => {
    printDocument({
      title: `Rekap_Semester_${summary.semesterNumber}_${activeClass.replace(/\s+/g, '_')}`,
      orientation: 'landscape',
      paperSize: 'A4',
    });
  };

  return (
    <section className="space-y-5">
      {/* Control Card */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        {absensiSubTabs && <div className="mb-3">{absensiSubTabs}</div>}
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="semester-recap-class"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Kelas
              </label>
              <select
                id="semester-recap-class"
                value={activeClass}
                onChange={(e) => onClassChange(e.target.value)}
                disabled={classList.length <= 1}
                className="h-10 min-w-[140px] rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-700 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600"
              >
                {classList.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Periode Semester
              </span>
              <div className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 p-1">
                {(['Ganjil', 'Genap'] as const).map((sem) => {
                  const isActive = semester === sem;
                  return (
                    <button
                      key={sem}
                      type="button"
                      onClick={() => setSemester(sem)}
                      className={`h-8 whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                        isActive
                          ? 'bg-sky-700 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-white hover:text-slate-900'
                      }`}
                    >
                      {sem === 'Ganjil' ? 'Semester 1 (Jul–Des)' : 'Semester 2 (Jan–Jun)'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Tampilan Tabel
              </span>
              <div className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => setMode('summary')}
                  className={`h-8 whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                    mode === 'summary'
                      ? 'bg-navy-900 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  Ringkas
                </button>
                <button
                  type="button"
                  onClick={() => setMode('monthly')}
                  className={`h-8 whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                    mode === 'monthly'
                      ? 'bg-navy-900 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  Rincian Per Bulan
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-900">
              <CalendarDays className="h-3.5 w-3.5 text-sky-700" />
              TA {academicYear} · {summary.totalEffectiveDays} Hari Efektif
            </span>
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              <span>Unduh Excel</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak / PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* Printable Sheet */}
      <div className="print-sheet rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        {/* School Header */}
        <div className="flex items-center gap-4 border-b-2 border-navy-900 pb-4">
          <img
            src={getSchoolLogoSrc(settings)}
            alt={`Logo ${settings.schoolName}`}
            className="h-14 w-14 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
          />
          <div className="min-w-0 flex-1 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">
              Rekapitulasi Kehadiran Semester {summary.semesterNumber}
            </p>
            <h2 className="mt-0.5 text-lg font-bold uppercase tracking-tight text-navy-900 sm:text-xl">
              {settings.schoolName || 'SEKOLAH DASAR'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {activeClass} · Periode: {summary.shortRangeLabel} · Tahun Ajaran {academicYear}
            </p>
          </div>
          <div className="hidden w-14 shrink-0 sm:block" />
        </div>

        {/* Summary KPI Strip */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-emerald-700">Total Hadir (H)</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-800">
              {summary.totals.h}
            </p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-amber-700">Total Sakit (S)</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-amber-800">
              {summary.totals.s}
            </p>
          </div>
          <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-sky-700">Total Izin (I)</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-sky-800">
              {summary.totals.i}
            </p>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-rose-700">Total Alpa (A)</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-rose-800">
              {summary.totals.a}
            </p>
          </div>
          <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 sm:col-span-1">
            <p className="text-[11px] font-medium text-slate-600">Persentase Hadir</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-navy-900">
              {summary.totals.pct.toFixed(1)}%
            </p>
          </div>
        </div>

        <p className="mt-3 text-xs text-slate-500">
          Data pada tabel ini dihitung otomatis dari Absensi Harian ({summary.shortRangeLabel}) dan tersinkron langsung ke menu <strong>RaporKu → Input Kelengkapan Rapor → Kehadiran</strong>.
        </p>

        {/* Table */}
        {rows.length === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-10 text-center text-sm text-slate-500">
            Belum ada data siswa di <strong>{activeClass}</strong>. Tambahkan siswa melalui menu <strong>Data Master → Siswa</strong>.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
            {mode === 'summary' ? (
              <table className="print-table w-full min-w-[720px] border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                  <tr>
                    <th className="w-12 px-4 py-3 text-center">No</th>
                    <th className="w-28 px-4 py-3">NIS</th>
                    <th className="w-32 px-4 py-3">NISN</th>
                    <th className="px-4 py-3">Nama Siswa</th>
                    <th className="w-14 px-2.5 py-3 text-center">L/P</th>
                    <th className="w-24 px-3 py-3 text-center text-emerald-700">Hadir (H)</th>
                    <th className="w-24 px-3 py-3 text-center text-amber-700">Sakit (S)</th>
                    <th className="w-24 px-3 py-3 text-center text-sky-700">Izin (I)</th>
                    <th className="w-24 px-3 py-3 text-center text-rose-700">Alpa (A)</th>
                    <th className="w-32 px-4 py-3 text-right text-navy-900">Kehadiran (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 text-center font-mono text-xs tabular-nums text-slate-500">
                        {r.no}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-700">
                        {r.nis || '-'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-700">
                        {r.nisn || '-'}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{r.name}</td>
                      <td className="px-2.5 py-2.5 text-center font-mono text-xs font-semibold text-slate-600">
                        {r.gender || '-'}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-emerald-700">
                        {r.stat.h}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-amber-700">
                        {r.stat.s}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-sky-700">
                        {r.stat.i}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-rose-700">
                        {r.stat.a}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-navy-900">
                        {r.stat.pct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-semibold text-slate-800">
                  <tr>
                    <td colSpan={5} className="px-4 py-3 text-right text-xs">
                      Total Akumulasi Kelas
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-emerald-700">
                      {summary.totals.h}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-amber-700">
                      {summary.totals.s}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-sky-700">
                      {summary.totals.i}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-rose-700">
                      {summary.totals.a}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-navy-900">
                      {summary.totals.pct.toFixed(1)}%
                    </td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <table className="print-table w-full min-w-[1120px] border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                  <tr>
                    <th rowSpan={2} className="w-10 border-r border-slate-200 px-2 py-2.5 text-center">
                      No
                    </th>
                    <th rowSpan={2} className="min-w-[180px] border-r border-slate-200 px-3 py-2.5">
                      Nama Siswa
                    </th>
                    {summary.months.map((m) => (
                      <th
                        key={m.monthKey}
                        colSpan={4}
                        className="border-b border-r border-slate-200 px-1.5 py-2 text-center"
                      >
                        <div>{m.shortName} {m.year}</div>
                        <div className="text-[10px] font-normal text-slate-500">
                          {m.effectiveDays} hr efek.
                        </div>
                      </th>
                    ))}
                    <th
                      colSpan={5}
                      className="border-b border-slate-200 bg-sky-50/70 px-2 py-2 text-center text-navy-900"
                    >
                      Total Sem. {summary.semesterNumber}
                    </th>
                  </tr>
                  <tr>
                    {summary.months.map((m) => (
                      <React.Fragment key={`${m.monthKey}-sub`}>
                        <th className="w-8 border-r border-slate-100 px-1 py-1.5 text-center text-[10px] text-emerald-700">H</th>
                        <th className="w-8 border-r border-slate-100 px-1 py-1.5 text-center text-[10px] text-amber-700">S</th>
                        <th className="w-8 border-r border-slate-100 px-1 py-1.5 text-center text-[10px] text-sky-700">I</th>
                        <th className="w-8 border-r border-slate-200 px-1 py-1.5 text-center text-[10px] text-rose-700">A</th>
                      </React.Fragment>
                    ))}
                    <th className="w-9 border-r border-slate-200 bg-sky-50/40 px-1 py-1.5 text-center text-[10px] text-emerald-700">H</th>
                    <th className="w-9 border-r border-slate-200 bg-sky-50/40 px-1 py-1.5 text-center text-[10px] text-amber-700">S</th>
                    <th className="w-9 border-r border-slate-200 bg-sky-50/40 px-1 py-1.5 text-center text-[10px] text-sky-700">I</th>
                    <th className="w-9 border-r border-slate-200 bg-sky-50/40 px-1 py-1.5 text-center text-[10px] text-rose-700">A</th>
                    <th className="w-14 bg-sky-50/40 px-1.5 py-1.5 text-right text-[10px] text-navy-900">%</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="border-r border-slate-200 px-2 py-2 text-center font-mono tabular-nums text-slate-500">
                        {r.no}
                      </td>
                      <td className="border-r border-slate-200 px-3 py-2 font-medium text-slate-900">
                        <div>{r.name}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          NISN: {r.nisn || '-'}
                        </div>
                      </td>
                      {summary.months.map((m) => {
                        const mc = r.stat.byMonth[m.monthKey] || { h: 0, s: 0, i: 0, a: 0 };
                        return (
                          <React.Fragment key={`${r.id}-${m.monthKey}`}>
                            <td className="border-r border-slate-100 px-1 py-2 text-center font-mono tabular-nums text-emerald-700">
                              {mc.h || '-'}
                            </td>
                            <td className="border-r border-slate-100 px-1 py-2 text-center font-mono tabular-nums text-amber-700">
                              {mc.s || '-'}
                            </td>
                            <td className="border-r border-slate-100 px-1 py-2 text-center font-mono tabular-nums text-sky-700">
                              {mc.i || '-'}
                            </td>
                            <td className="border-r border-slate-200 px-1 py-2 text-center font-mono tabular-nums text-rose-700">
                              {mc.a || '-'}
                            </td>
                          </React.Fragment>
                        );
                      })}
                      <td className="border-r border-slate-200 bg-sky-50/25 px-1 py-2 text-center font-mono font-semibold tabular-nums text-emerald-700">
                        {r.stat.h}
                      </td>
                      <td className="border-r border-slate-200 bg-sky-50/25 px-1 py-2 text-center font-mono font-semibold tabular-nums text-amber-700">
                        {r.stat.s}
                      </td>
                      <td className="border-r border-slate-200 bg-sky-50/25 px-1 py-2 text-center font-mono font-semibold tabular-nums text-sky-700">
                        {r.stat.i}
                      </td>
                      <td className="border-r border-slate-200 bg-sky-50/25 px-1 py-2 text-center font-mono font-semibold tabular-nums text-rose-700">
                        {r.stat.a}
                      </td>
                      <td className="bg-sky-50/25 px-1.5 py-2 text-right font-mono font-bold tabular-nums text-navy-900">
                        {r.stat.pct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-semibold text-slate-800">
                  <tr>
                    <td colSpan={2 + summary.months.length * 4} className="border-r border-slate-200 px-3 py-2.5 text-right text-xs">
                      Total Akumulasi Kelas
                    </td>
                    <td className="border-r border-slate-200 px-1 py-2.5 text-center font-mono tabular-nums text-emerald-700">
                      {summary.totals.h}
                    </td>
                    <td className="border-r border-slate-200 px-1 py-2.5 text-center font-mono tabular-nums text-amber-700">
                      {summary.totals.s}
                    </td>
                    <td className="border-r border-slate-200 px-1 py-2.5 text-center font-mono tabular-nums text-sky-700">
                      {summary.totals.i}
                    </td>
                    <td className="border-r border-slate-200 px-1 py-2.5 text-center font-mono tabular-nums text-rose-700">
                      {summary.totals.a}
                    </td>
                    <td className="px-1.5 py-2.5 text-right font-mono tabular-nums text-navy-900">
                      {summary.totals.pct.toFixed(1)}%
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>
        )}

        <SignatureBlock
          settings={settings}
          activeClass={activeClass}
          teacher={teacher}
          dateDisplayText={lastDayLabel}
          compactBorder
        />
      </div>
    </section>
  );
};
