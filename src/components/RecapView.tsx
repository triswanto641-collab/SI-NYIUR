import React, { useMemo, useState } from 'react';
import { CalendarOff, FileSpreadsheet, Printer } from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  CLASS_LIST,
  MONTH_NAMES,
  type AttendanceRecord,
  type AttendanceStatus,
  type ClassName,
  type HolidayItem,
  type HomeroomTeacher,
  type Model8355Entry,
  type SchoolSettings,
  type Student,
} from '../types';
import { getEffectiveSchoolDaysInMonth } from '../utils/holidays';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { usePrint } from './PrintProvider';
import { SignatureBlock } from './SignatureBlock';
import { useToast } from './Toast';

interface RecapViewProps {
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  allowedClasses?: ClassName[];
  selectedMonth: number;
  selectedYear: number;
  onMonthChange: (month: number) => void;
  onYearChange: (year: number) => void;
  students: Student[];
  model8355ByStudent?: Record<string, Model8355Entry>;
  monthlyRecords: AttendanceRecord[];
  customHolidays: HolidayItem[];
  settings: SchoolSettings;
  teacher?: HomeroomTeacher;
  absensiSubTabs?: React.ReactNode;
}

export const RecapView: React.FC<RecapViewProps> = ({
  activeClass,
  onClassChange,
  allowedClasses,
  selectedMonth,
  selectedYear,
  onMonthChange,
  onYearChange,
  students,
  model8355ByStudent = {},
  monthlyRecords,
  customHolidays,
  settings,
  teacher,
  absensiSubTabs,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();
  const [mode, setMode] = useState<'matrix' | 'summary'>('matrix');

  const classList = useMemo(() => {
    const base = allowedClasses && allowedClasses.length > 0 ? [...allowedClasses] : [...CLASS_LIST];
    if (activeClass && !base.includes(activeClass)) {
      base.unshift(activeClass);
    }
    return base;
  }, [allowedClasses, activeClass]);

  const currentYear = new Date().getFullYear();
  const yearOptions = useMemo(() => {
    const arr: number[] = [];
    for (let y = currentYear - 3; y <= currentYear + 3; y++) arr.push(y);
    return arr;
  }, [currentYear]);

  const monthStats = useMemo(
    () => getEffectiveSchoolDaysInMonth(selectedYear, selectedMonth, customHolidays),
    [selectedYear, selectedMonth, customHolidays]
  );

  const daysInMonth = monthStats.totalDays;
  const monthStr = String(selectedMonth).padStart(2, '0');
  const monthName = MONTH_NAMES[selectedMonth - 1] || 'Januari';

  const recapRows = useMemo(() => {
    const statusMap: Record<string, Record<string, AttendanceStatus>> = {};
    monthlyRecords.forEach((rec) => {
      if (rec.className !== activeClass) return;
      if (!statusMap[rec.studentId]) statusMap[rec.studentId] = {};
      statusMap[rec.studentId][rec.date] = rec.status;
    });

    return students.map((stu, idx) => {
      const days: Array<{
        status: AttendanceStatus | '';
        isHoliday: boolean;
        isWeekend: boolean;
        isNationalOrCustom: boolean;
        tooltip: string;
      }> = [];
      let h = 0,
        s = 0,
        i = 0,
        a = 0;

      for (let d = 1; d <= daysInMonth; d++) {
        const dateKey = `${selectedYear}-${monthStr}-${String(d).padStart(2, '0')}`;
        const dayInfo = monthStats.dayInfos[d - 1];
        const st = statusMap[stu.id]?.[dateKey] || '';
        const isNationalOrCustom = Boolean(dayInfo?.isNational || dayInfo?.isCustom);

        days.push({
          status: st,
          isHoliday: Boolean(dayInfo?.isHoliday),
          isWeekend: Boolean(dayInfo?.isWeekend),
          isNationalOrCustom,
          tooltip: dayInfo?.isHoliday
            ? `${dayInfo.dayName}, ${d} ${monthName} ${selectedYear} — ${dayInfo.label}`
            : `${dayInfo?.dayName || ''}, ${d} ${monthName} ${selectedYear}`,
        });

        if (st === 'H') h++;
        else if (st === 'S') s++;
        else if (st === 'I') i++;
        else if (st === 'A') a++;
      }

      const totalRecorded = h + s + i + a;
      const pct = totalRecorded > 0 ? (h / totalRecorded) * 100 : 0;

      return {
        no: idx + 1,
        id: stu.id,
        nis: stu.nis,
        nisn: stu.nisn,
        name: stu.name,
        gender: model8355ByStudent[stu.id]?.gender || '',
        days,
        h,
        s,
        i,
        a,
        totalRecorded,
        pct,
      };
    });
  }, [
    students,
    model8355ByStudent,
    monthlyRecords,
    activeClass,
    daysInMonth,
    selectedYear,
    monthStr,
    monthStats,
    monthName,
  ]);

  const totals = useMemo(() => {
    let h = 0,
      s = 0,
      i = 0,
      a = 0;
    recapRows.forEach((r) => {
      h += r.h;
      s += r.s;
      i += r.i;
      a += r.a;
    });
    const totalAll = h + s + i + a;
    const pct = totalAll > 0 ? ((h / totalAll) * 100).toFixed(1) : '0.0';
    return { h, s, i, a, pct };
  }, [recapRows]);

  const lastDayLabel = `${daysInMonth} ${monthName} ${selectedYear}`;

  const handleDownloadExcel = () => {
    if (recapRows.length === 0) {
      showToast('Tidak ada data siswa untuk diekspor pada kelas ini.', 'error');
      return;
    }

    const wb = XLSX.utils.book_new();
    const city = settings.city || 'Tempat';
    const effectiveSummary = `Hari Efektif: ${monthStats.effectiveDays} hari | Hari Libur (Sabtu/Minggu/Nasional): ${monthStats.holidayDays} hari`;

    // Sheet 1: Rekap Ringkas
    const summaryAoa: Array<Array<string | number>> = [
      [(settings.schoolName || 'SEKOLAH DASAR').toUpperCase()],
      [`REKAPITULASI KEHADIRAN SISWA - ${activeClass.toUpperCase()}`],
      [
        `Periode: ${monthName} ${selectedYear} | Tahun Ajaran: ${settings.academicYear} | Semester: ${settings.semester} | ${effectiveSummary}`,
      ],
      [],
      ['No', 'NIS', 'NISN', 'Nama', 'L/P', 'H', 'S', 'I', 'A', '%'],
    ];

    recapRows.forEach((r) => {
      summaryAoa.push([
        r.no,
        r.nis,
        r.nisn,
        r.name,
        r.gender || '-',
        r.h,
        r.s,
        r.i,
        r.a,
        `${r.pct.toFixed(1)}%`,
      ]);
    });

    summaryAoa.push([
      '',
      '',
      '',
      'TOTAL AKUMULASI',
      '',
      totals.h,
      totals.s,
      totals.i,
      totals.a,
      `${totals.pct}%`,
    ]);

    if (monthStats.holidayListForMonth.length > 0) {
      summaryAoa.push([]);
      summaryAoa.push(['', `Libur Nasional / Cuti Bersama Bulan ${monthName} ${selectedYear}:`]);
      monthStats.holidayListForMonth.forEach((item) => {
        summaryAoa.push([
          '',
          `${item.day} ${monthName} ${selectedYear} (${item.dayName})`,
          item.names.join(', '),
        ]);
      });
    }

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
      settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -',
      '',
      '',
      '',
      '',
      '',
      teacher?.nip ? `NIP. ${teacher.nip}` : 'NIP. -',
    ]);

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
    wsSummary['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 9 } },
    ];
    wsSummary['!cols'] = [
      { wch: 5 },
      { wch: 16 },
      { wch: 24 },
      { wch: 32 },
      { wch: 6 },
      { wch: 7 },
      { wch: 7 },
      { wch: 7 },
      { wch: 7 },
      { wch: 10 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap Ringkas');

    // Sheet 2: Matriks Harian (Tgl 1-31)
    const dayCols = Array.from({ length: daysInMonth }, (_, idx) => idx + 1);
    const matrixHeader = ['No', 'NIS', 'NISN', 'Nama', 'L/P', ...dayCols, 'H', 'S', 'I', 'A', '%'];
    const lastColIdx = matrixHeader.length - 1;

    const matrixAoa: Array<Array<string | number>> = [
      [(settings.schoolName || 'SEKOLAH DASAR').toUpperCase()],
      [`MATRIKS KEHADIRAN HARIAN SISWA - ${activeClass.toUpperCase()}`],
      [
        `Periode: ${monthName} ${selectedYear} | Tahun Ajaran: ${settings.academicYear} | Semester: ${settings.semester} | ${effectiveSummary}`,
      ],
      [],
      matrixHeader,
    ];

    recapRows.forEach((r) => {
      matrixAoa.push([
        r.no,
        r.nis,
        r.nisn,
        r.name,
        r.gender || '-',
        ...r.days.map((d) => (d.status ? d.status : d.isHoliday ? 'L' : '-')),
        r.h,
        r.s,
        r.i,
        r.a,
        `${r.pct.toFixed(1)}%`,
      ]);
    });

    matrixAoa.push([]);
    matrixAoa.push([
      '',
      'Keterangan: H = Hadir, S = Sakit, I = Izin, A = Alpa, L = Libur (Sabtu, Minggu & Hari Libur Nasional)',
    ]);
    if (monthStats.holidayListForMonth.length > 0) {
      matrixAoa.push([
        '',
        `Libur Nasional / Khusus: ${monthStats.holidayListForMonth
          .map((item) => `${item.day} ${monthName} (${item.names.join(', ')})`)
          .join(' | ')}`,
      ]);
    }

    matrixAoa.push([], []);
    const sigRow1 = new Array(lastColIdx + 1).fill('');
    sigRow1[1] = 'Mengetahui,';
    sigRow1[Math.max(4, lastColIdx - 6)] = `${city}, ${lastDayLabel}`;

    const sigRow2 = new Array(lastColIdx + 1).fill('');
    sigRow2[1] = 'Kepala Sekolah';
    sigRow2[Math.max(4, lastColIdx - 6)] = `Wali ${activeClass}`;

    const sigRowName = new Array(lastColIdx + 1).fill('');
    sigRowName[1] = settings.principalName || '....................................';
    sigRowName[Math.max(4, lastColIdx - 6)] = teacher?.name || '....................................';

    const sigRowNip = new Array(lastColIdx + 1).fill('');
    sigRowNip[1] = settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -';
    sigRowNip[Math.max(4, lastColIdx - 6)] = teacher?.nip ? `NIP. ${teacher.nip}` : 'NIP. -';

    matrixAoa.push(sigRow1, sigRow2, [], [], [], sigRowName, sigRowNip);

    const wsMatrix = XLSX.utils.aoa_to_sheet(matrixAoa);
    wsMatrix['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIdx } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIdx } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: lastColIdx } },
    ];
    wsMatrix['!cols'] = [
      { wch: 5 },
      { wch: 13 },
      { wch: 15 },
      { wch: 28 },
      { wch: 5 },
      ...Array.from({ length: daysInMonth }, () => ({ wch: 3.5 })),
      { wch: 5 },
      { wch: 5 },
      { wch: 5 },
      { wch: 5 },
      { wch: 8 },
    ];
    XLSX.utils.book_append_sheet(wb, wsMatrix, 'Matriks Harian');

    const safeClass = activeClass.replace(/\s+/g, '_');
    const filename = `Rekap_Absensi_${safeClass}_${monthName}_${selectedYear}.xlsx`;
    XLSX.writeFile(wb, filename);
    showToast(`File ${filename} berhasil diunduh.`, 'success');
  };

  const statusCellColor: Record<string, string> = {
    H: 'text-emerald-700 font-semibold',
    S: 'text-amber-700 font-semibold bg-amber-50/50',
    I: 'text-sky-700 font-semibold bg-sky-50/50',
    A: 'text-rose-700 font-bold bg-rose-50/60',
  };

  return (
    <section className="space-y-6">
      {/* Filters & Export Controls */}
      <div className="no-print flex flex-col gap-3 rounded-2xl border border-emerald-200/80 bg-[linear-gradient(180deg,#F0FDF9_0%,#FFFFFF_55%)] p-3.5 shadow-xs sm:p-4">
        {absensiSubTabs && <div className="flex items-center justify-between">{absensiSubTabs}</div>}
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="recap-class-select" className="mb-1 block text-xs font-semibold text-emerald-950">
              Kelas
            </label>
            <select
              id="recap-class-select"
              value={activeClass}
              onChange={(e) => onClassChange(e.target.value as ClassName)}
              disabled={classList.length <= 1}
              className="h-10 w-full rounded-lg border border-emerald-200/90 bg-white px-3 text-sm font-medium text-slate-900 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15 disabled:bg-slate-50 disabled:text-slate-700"
            >
              {classList.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="recap-month-select" className="mb-1 block text-xs font-semibold text-emerald-950">
              Bulan
            </label>
            <select
              id="recap-month-select"
              value={selectedMonth}
              onChange={(e) => onMonthChange(Number(e.target.value))}
              className="h-10 w-full rounded-lg border border-emerald-200/90 bg-white px-3 text-sm font-medium text-slate-900 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15"
            >
              {MONTH_NAMES.map((name, idx) => (
                <option key={name} value={idx + 1}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="recap-year-select" className="mb-1 block text-xs font-semibold text-emerald-950">
              Tahun
            </label>
            <select
              id="recap-year-select"
              value={selectedYear}
              onChange={(e) => onYearChange(Number(e.target.value))}
              className="h-10 w-full rounded-lg border border-emerald-200/90 bg-white px-3 font-mono text-sm font-medium text-slate-900 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="mb-1 block text-xs font-semibold text-emerald-950">Tampilan Tabel</span>
            <div className="flex h-10 rounded-lg border border-emerald-200/90 bg-emerald-50/70 p-1">
              <button
                type="button"
                onClick={() => setMode('matrix')}
                className={`flex-1 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors ${
                  mode === 'matrix'
                    ? 'bg-sky-700 text-white shadow-sm'
                    : 'text-sky-900 hover:bg-white'
                }`}
              >
                Tgl 1–31
              </button>
              <button
                type="button"
                onClick={() => setMode('summary')}
                className={`flex-1 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors ${
                  mode === 'summary'
                    ? 'bg-sky-700 text-white shadow-sm'
                    : 'text-sky-900 hover:bg-white'
                }`}
              >
                Ringkasan
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownloadExcel}
            className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Download Rekap Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={() =>
              printDocument({
                title: `Rekap_Absensi_${activeClass}_${monthName}_${selectedYear}`,
                orientation: 'landscape',
              })
            }
            className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-sky-800"
          >
            <Printer className="h-4 w-4" />
            <span>Cetak / Simpan PDF</span>
          </button>
        </div>
        </div>
      </div>

      {/* Recap Report Sheet */}
      <div className="print-card overflow-hidden rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="mb-5 flex flex-col items-center justify-center gap-3 border-b border-slate-200 pb-4 text-center sm:flex-row sm:gap-5">
          <img
            src={getSchoolLogoSrc(settings)}
            alt="Logo Resmi Sekolah"
            className="h-16 w-16 shrink-0 object-contain"
          />
          <div>
            <h2 className="text-base font-bold uppercase tracking-wide text-navy-900 sm:text-lg">
              {settings.schoolName || 'SEKOLAH DASAR'}
            </h2>
            <p className="text-xs text-slate-500">{settings.schoolAddress}</p>
            <h3 className="mt-2 text-sm font-bold uppercase tracking-wide text-slate-900">
              REKAPITULASI KEHADIRAN SISWA — {activeClass}
            </h3>
            <p className="mt-0.5 text-xs font-medium text-slate-600">
              Bulan {monthName} {selectedYear} · Tahun Ajaran {settings.academicYear} · Semester {settings.semester}
            </p>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              <strong className="text-emerald-700">H</strong> = Hadir
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-amber-700">S</strong> = Sakit
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-sky-700">I</strong> = Izin
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-rose-700">A</strong> = Alpa
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-rose-600">L</strong> = Libur (Sabtu/Minggu/Nasional)
            </span>
          </div>
          <span className="tabular-nums text-slate-500">
            {monthStats.effectiveDays} hari efektif · {monthStats.holidayDays} hari libur · Persentase: H / (H+S+I+A)
          </span>
        </div>

        {recapRows.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-semibold text-slate-800">Belum ada data siswa pada kelas ini.</p>
            <p className="mt-1 text-xs text-slate-500">
              Silakan tambahkan atau impor siswa terlebih dahulu pada tab Data Siswa.
            </p>
          </div>
        ) : (
          <div className="print-table-wrap overflow-x-auto rounded-lg border border-slate-200">
            {mode === 'matrix' ? (
              <table className="print-table matrix-table w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                  <tr>
                    <th className="w-10 px-2 py-2.5 text-center">No</th>
                    <th className="px-2.5 py-2.5">NIS</th>
                    <th className="px-2.5 py-2.5">NISN</th>
                    <th className="min-w-[160px] px-3 py-2.5">Nama Siswa</th>
                    <th className="w-10 px-2 py-2.5 text-center">L/P</th>
                    {Array.from({ length: daysInMonth }, (_, idx) => {
                      const info = monthStats.dayInfos[idx];
                      const isNat = Boolean(info?.isNational || info?.isCustom);
                      const isWknd = Boolean(info?.isWeekend);
                      const headerTone = isNat
                        ? 'bg-rose-100/80 text-rose-800'
                        : isWknd
                        ? 'bg-slate-200/80 text-slate-600'
                        : '';
                      const titleText = info?.isHoliday
                        ? `${info.dayName}, ${idx + 1} ${monthName} ${selectedYear} — ${info.label}`
                        : `${info?.dayName || ''}, ${idx + 1} ${monthName} ${selectedYear}`;
                      return (
                        <th
                          key={idx + 1}
                          title={titleText}
                          className={`w-6 border-x border-slate-200 px-1 py-2 text-center font-mono text-[11px] tabular-nums ${headerTone}`}
                        >
                          {idx + 1}
                        </th>
                      );
                    })}
                    <th className="border-l border-slate-300 bg-emerald-50/70 px-2 py-2.5 text-center text-emerald-800">
                      H
                    </th>
                    <th className="bg-amber-50/70 px-2 py-2.5 text-center text-amber-800">S</th>
                    <th className="bg-sky-50/70 px-2 py-2.5 text-center text-sky-800">I</th>
                    <th className="bg-rose-50/70 px-2 py-2.5 text-center text-rose-800">A</th>
                    <th className="bg-navy-50/70 px-2.5 py-2.5 text-right text-navy-900">%</th>
                  </tr>
                </thead>
                <tbody>
                  {recapRows.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-2 py-2 text-center font-mono tabular-nums text-slate-500">{r.no}</td>
                      <td className="whitespace-nowrap px-2.5 py-2 font-mono tabular-nums text-slate-700">
                        {r.nis}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 font-mono tabular-nums text-slate-700">
                        {r.nisn}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-900 print:min-w-[90px] print:whitespace-normal">{r.name}</td>
                      <td className="px-2 py-2 text-center font-mono text-[11px] font-semibold text-slate-600">
                        {r.gender || '-'}
                      </td>
                      {r.days.map((cell, idx) => {
                        let cellTone = 'text-slate-300';
                        let displayChar: string = '·';

                        if (cell.status) {
                          cellTone = statusCellColor[cell.status] || 'text-slate-700';
                          displayChar = cell.status;
                        } else if (cell.isNationalOrCustom) {
                          cellTone = 'bg-rose-50/70 font-semibold text-rose-500';
                          displayChar = 'L';
                        } else if (cell.isWeekend) {
                          cellTone = 'bg-slate-100/75 font-medium text-slate-400';
                          displayChar = 'L';
                        }

                        return (
                          <td
                            key={idx}
                            title={cell.tooltip}
                            className={`border-x border-slate-100 px-1 py-2 text-center font-mono text-[11px] ${cellTone}`}
                          >
                            {displayChar}
                          </td>
                        );
                      })}
                      <td className="border-l border-slate-200 px-2 py-2 text-center font-mono font-semibold tabular-nums text-emerald-700">
                        {r.h}
                      </td>
                      <td className="px-2 py-2 text-center font-mono font-semibold tabular-nums text-amber-700">
                        {r.s}
                      </td>
                      <td className="px-2 py-2 text-center font-mono font-semibold tabular-nums text-sky-700">
                        {r.i}
                      </td>
                      <td className="px-2 py-2 text-center font-mono font-semibold tabular-nums text-rose-700">
                        {r.a}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 text-right font-mono font-bold tabular-nums text-navy-900">
                        {r.pct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-semibold text-slate-800">
                  <tr>
                    <td colSpan={5 + daysInMonth} className="px-3 py-2.5 text-right text-xs">
                      Total Akumulasi Kelas
                    </td>
                    <td className="border-l border-slate-200 px-2 py-2.5 text-center font-mono tabular-nums text-emerald-700">
                      {totals.h}
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono tabular-nums text-amber-700">{totals.s}</td>
                    <td className="px-2 py-2.5 text-center font-mono tabular-nums text-sky-700">{totals.i}</td>
                    <td className="px-2 py-2.5 text-center font-mono tabular-nums text-rose-700">{totals.a}</td>
                    <td className="px-2.5 py-2.5 text-right font-mono tabular-nums text-navy-900">{totals.pct}%</td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <table className="print-table w-full min-w-[720px] border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                  <tr>
                    <th className="w-12 px-4 py-3 text-center">No</th>
                    <th className="w-28 px-4 py-3">NIS</th>
                    <th className="w-32 px-4 py-3">NISN</th>
                    <th className="px-4 py-3">Nama Siswa</th>
                    <th className="w-14 px-2.5 py-3 text-center">L/P</th>
                    <th className="w-20 px-3 py-3 text-center text-emerald-700">Hadir (H)</th>
                    <th className="w-20 px-3 py-3 text-center text-amber-700">Sakit (S)</th>
                    <th className="w-20 px-3 py-3 text-center text-sky-700">Izin (I)</th>
                    <th className="w-20 px-3 py-3 text-center text-rose-700">Alpa (A)</th>
                    <th className="w-36 px-4 py-3 text-right text-navy-900">Kehadiran (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {recapRows.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 text-center font-mono text-xs tabular-nums text-slate-500">
                        {r.no}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-700">{r.nis}</td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-700">{r.nisn}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{r.name}</td>
                      <td className="px-2.5 py-2.5 text-center font-mono text-xs font-semibold text-slate-600">
                        {r.gender || '-'}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-emerald-700">
                        {r.h}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-amber-700">
                        {r.s}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-sky-700">
                        {r.i}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-rose-700">
                        {r.a}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-navy-900">
                        {r.pct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-semibold text-slate-800">
                  <tr>
                    <td colSpan={5} className="px-4 py-3 text-right text-xs">
                      Total Akumulasi Kelas
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-emerald-700">{totals.h}</td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-amber-700">{totals.s}</td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-sky-700">{totals.i}</td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-rose-700">{totals.a}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-navy-900">{totals.pct}%</td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>
        )}

        {/* Monthly National / Custom Holiday Note */}
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-700">
          <div className="flex items-start gap-2">
            <CalendarOff className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div className="space-y-1">
              <p className="font-semibold text-slate-800">
                Kalender Libur Bulan {monthName} {selectedYear} ({monthStats.effectiveDays} Hari Efektif Sekolah ·{' '}
                {monthStats.holidayDays} Hari Libur)
              </p>
              <p className="text-slate-600">
                Hari Sabtu &amp; Minggu ({monthStats.weekendDays} hari) otomatis ditetapkan sebagai libur akhir pekan.
                {monthStats.holidayListForMonth.length > 0
                  ? ` Libur Nasional / Khusus bulan ini: ${monthStats.holidayListForMonth
                      .map((item) => `${item.day} ${monthName} (${item.dayName}: ${item.names.join(', ')})`)
                      .join(' · ')}.`
                  : ' Tidak ada hari libur nasional tambahan pada bulan ini.'}
              </p>
            </div>
          </div>
        </div>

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
