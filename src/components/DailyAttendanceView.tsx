import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarOff,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Lock,
  Printer,
  Save,
  Search,
  Sparkles,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  createStudentInFirestore,
  markAllPresentInFirestore,
  upsertAttendanceRecord,
} from '../services/firestoreService';
import {
  formatIndonesianDate,
  getLocalDateISO,
  STATUS_META,
  type AttendanceRecord,
  type AttendanceStatus,
  type ClassName,
  type HolidayItem,
  type HomeroomTeacher,
  type Model8355Entry,
  type SchoolSettings,
  type Student,
} from '../types';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { formatIndonesianDateWithDay, getDayHolidayInfo } from '../utils/holidays';
import { usePrint } from './PrintProvider';
import { SignatureBlock } from './SignatureBlock';
import { useToast } from './Toast';

interface DailyAttendanceViewProps {
  activeClass: ClassName;
  selectedDate: string;
  onDateChange: (date: string) => void;
  students: Student[];
  model8355ByStudent?: Record<string, Model8355Entry>;
  attendanceRecords: AttendanceRecord[];
  customHolidays: HolidayItem[];
  settings: SchoolSettings;
  teacher?: HomeroomTeacher;
  uid: string;
  onGoToStudents: () => void;
  onGoToModel8355?: () => void;
  absensiSubTabs?: React.ReactNode;
}

export const DailyAttendanceView: React.FC<DailyAttendanceViewProps> = ({
  activeClass,
  selectedDate,
  onDateChange,
  students,
  model8355ByStudent = {},
  attendanceRecords,
  customHolidays,
  settings,
  teacher,
  uid,
  onGoToStudents,
  onGoToModel8355,
  absensiSubTabs,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();
  const [searchQuery, setSearchQuery] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingBatch, setSavingBatch] = useState(false);
  const [unlockHolidayOverride, setUnlockHolidayOverride] = useState(false);

  const holidayInfo = useMemo(
    () => getDayHolidayInfo(selectedDate, customHolidays),
    [selectedDate, customHolidays]
  );

  useEffect(() => {
    setUnlockHolidayOverride(false);
  }, [selectedDate]);

  const isInputLocked = holidayInfo.isHoliday && !unlockHolidayOverride;

  const recordByStudent = useMemo(() => {
    const map: Record<string, AttendanceRecord> = {};
    attendanceRecords.forEach((rec) => {
      if (rec.className === activeClass && rec.date === selectedDate) {
        map[rec.studentId] = rec;
      }
    });
    return map;
  }, [attendanceRecords, activeClass, selectedDate]);

  useEffect(() => {
    const nextDrafts: Record<string, string> = {};
    students.forEach((s) => {
      nextDrafts[s.id] = recordByStudent[s.id]?.note || '';
    });
    setNoteDrafts(nextDrafts);
  }, [students, recordByStudent]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q)
    );
  }, [students, searchQuery]);

  const counts = useMemo(() => {
    let h = 0,
      s = 0,
      i = 0,
      a = 0,
      recorded = 0,
      male = 0,
      female = 0;
    students.forEach((stu) => {
      const g = model8355ByStudent[stu.id]?.gender;
      if (g === 'L') male++;
      else if (g === 'P') female++;

      const st = recordByStudent[stu.id]?.status;
      if (st === 'H') {
        h++;
        recorded++;
      } else if (st === 'S') {
        s++;
        recorded++;
      } else if (st === 'I') {
        i++;
        recorded++;
      } else if (st === 'A') {
        a++;
        recorded++;
      }
    });
    return { total: students.length, h, s, i, a, recorded, male, female };
  }, [students, recordByStudent, model8355ByStudent]);

  const pct = (n: number) => (counts.total > 0 ? `${((n / counts.total) * 100).toFixed(1)}%` : '0%');

  const shiftDate = (delta: number) => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + delta);
    onDateChange(getLocalDateISO(dt));
  };

  const handleStatusClick = async (studentId: string, status: AttendanceStatus) => {
    if (isInputLocked) return;
    const existingRecord = recordByStudent[studentId];
    const note = noteDrafts[studentId] ?? existingRecord?.note ?? '';
    if (
      existingRecord &&
      existingRecord.className === activeClass &&
      existingRecord.status === status &&
      (existingRecord.note || '').trim() === note.trim()
    ) {
      return;
    }
    try {
      await upsertAttendanceRecord({
        className: activeClass,
        date: selectedDate,
        studentId,
        status,
        note,
        uid,
        existingRecord,
      });
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menyimpan status absensi: ${err.message}` : 'Gagal menyimpan status absensi.',
        'error'
      );
    }
  };

  const handleNoteBlur = async (studentId: string) => {
    if (isInputLocked) return;
    const existingRecord = recordByStudent[studentId];
    const draft = (noteDrafts[studentId] ?? '').trim();
    const currentNote = (existingRecord?.note ?? '').trim();
    if (draft === currentNote) return;
    if (!existingRecord && !draft) return;

    try {
      await upsertAttendanceRecord({
        className: activeClass,
        date: selectedDate,
        studentId,
        status: existingRecord?.status || 'H',
        note: draft,
        uid,
        existingRecord,
      });
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menyimpan keterangan absensi: ${err.message}` : 'Gagal menyimpan keterangan.',
        'error'
      );
    }
  };

  const handleMarkAllPresent = async () => {
    if (isInputLocked) {
      showToast(
        'Tanggal ini merupakan hari libur. Klik "Buka Input Khusus Hari Libur" terlebih dahulu untuk mengisi absensi.',
        'info'
      );
      return;
    }
    if (students.length === 0) {
      showToast('Belum ada siswa di kelas ini.', 'error');
      return;
    }
    setSavingBatch(true);
    try {
      const updatedCount = await markAllPresentInFirestore({
        className: activeClass,
        date: selectedDate,
        students,
        existingByStudent: recordByStudent,
        noteDrafts,
        uid,
      });
      if (updatedCount === 0) {
        showToast(
          `Semua siswa ${activeClass} sudah tercatat Hadir (tidak ada perubahan).`,
          'info'
        );
      } else {
        showToast(`${updatedCount} siswa ${activeClass} ditandai Hadir di Cloud.`, 'success');
      }
    } catch (err) {
      showToast(
        err instanceof Error
          ? `Gagal menyimpan absensi massal: ${err.message}`
          : 'Gagal menandai semua hadir. Periksa koneksi atau data siswa.',
        'error'
      );
    } finally {
      setSavingBatch(false);
    }
  };

  const handleExplicitSave = async () => {
    if (isInputLocked) {
      showToast(
        'Tanggal ini merupakan hari libur. Klik "Buka Input Khusus Hari Libur" terlebih dahulu untuk menyimpan absensi.',
        'info'
      );
      return;
    }
    const pendingOps = students.filter((stu) => {
      const existingRecord = recordByStudent[stu.id];
      const draft = (noteDrafts[stu.id] ?? '').trim();
      const currentNote = (existingRecord?.note ?? '').trim();
      return draft !== currentNote && (Boolean(existingRecord) || Boolean(draft));
    });
    if (pendingOps.length === 0) {
      showToast('Semua data absensi kelas ini sudah tersimpan (tidak ada perubahan).', 'info');
      return;
    }
    setSavingBatch(true);
    try {
      for (const stu of pendingOps) {
        const existingRecord = recordByStudent[stu.id];
        await upsertAttendanceRecord({
          className: activeClass,
          date: selectedDate,
          studentId: stu.id,
          status: existingRecord?.status || 'H',
          note: (noteDrafts[stu.id] ?? '').trim(),
          uid,
          existingRecord,
        });
      }
      showToast(
        `${pendingOps.length} perubahan absensi ${activeClass} (${formatIndonesianDate(selectedDate)}) tersimpan.`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menyimpan absensi: ${err.message}` : 'Gagal menyimpan absensi.',
        'error'
      );
    } finally {
      setSavingBatch(false);
    }
  };

  const handleSeedSamples = async () => {
    setSavingBatch(true);
    try {
      const sample = [
        { nis: '2026001', nisn: '0154829101', name: 'Aisyah Putri Rahmawati' },
        { nis: '2026002', nisn: '0154829102', name: 'Bagas Pratama Putra' },
        { nis: '2026003', nisn: '0154829103', name: 'Citra Dewi Lestari' },
        { nis: '2026004', nisn: '0154829104', name: 'Dimas Aditya Saputra' },
        { nis: '2026005', nisn: '0154829105', name: 'Eka Nurul Hidayah' },
      ];
      for (let idx = 0; idx < sample.length; idx++) {
        await createStudentInFirestore({
          className: activeClass,
          nis: sample[idx].nis,
          nisn: sample[idx].nisn,
          name: sample[idx].name,
          orderIndex: idx,
          uid,
        });
      }
      showToast(`5 siswa contoh berhasil ditambahkan ke ${activeClass}.`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menambahkan siswa contoh: ${err.message}` : 'Gagal menambahkan siswa contoh.',
        'error'
      );
    } finally {
      setSavingBatch(false);
    }
  };

  return (
    <section className="space-y-4">
      {/* Print Header */}
      <div className="print-only mb-4 border-b-2 border-slate-900 pb-3">
        <div className="flex items-center justify-center gap-4 text-center">
          <img
            src={getSchoolLogoSrc(settings)}
            alt="Logo Resmi Sekolah"
            className="h-14 w-14 shrink-0 object-contain"
          />
          <div>
            <h2 className="text-base font-bold uppercase tracking-wide">
              {settings.schoolName || 'SEKOLAH DASAR'}
            </h2>
            <p className="text-xs text-slate-700">{settings.schoolAddress}</p>
            <p className="mt-1.5 text-sm font-bold uppercase">DAFTAR HADIR HARIAN SISWA — {activeClass}</p>
            <p className="text-xs">
              Hari/Tanggal: {formatIndonesianDateWithDay(selectedDate)}
              {holidayInfo.isHoliday ? ` (${holidayInfo.label})` : ''} · Tahun Ajaran {settings.academicYear} · Semester{' '}
              {settings.semester}
            </p>
          </div>
        </div>
      </div>

      {/* Action Toolbar */}
      <div className="no-print flex flex-col gap-3 rounded-2xl border border-emerald-200/80 bg-[linear-gradient(180deg,#F0FDF9_0%,#FFFFFF_55%)] p-3.5 shadow-xs sm:p-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="daily-date-picker" className="mb-1 block text-xs font-semibold text-emerald-950">
              Tanggal Absensi ({holidayInfo.dayName})
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftDate(-1)}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-emerald-200/90 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-900"
                title="Hari sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                type="date"
                id="daily-date-picker"
                value={selectedDate}
                onChange={(e) => e.target.value && onDateChange(e.target.value)}
                className="h-10 rounded-lg border border-emerald-200/90 bg-white px-3 font-mono text-sm text-slate-900 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15"
              />
              <button
                type="button"
                onClick={() => shiftDate(1)}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-emerald-200/90 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-900"
                title="Hari berikutnya"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onDateChange(getLocalDateISO())}
                className="h-10 shrink-0 whitespace-nowrap rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-900 hover:bg-sky-100"
              >
                Hari Ini
              </button>
            </div>
          </div>

          <div className="min-w-[210px] flex-1 sm:flex-initial">
            <label htmlFor="daily-search" className="mb-1 block text-xs font-semibold text-emerald-950">
              Cari Siswa
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-500" />
              <input
                type="text"
                id="daily-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nama, NIS, atau NISN..."
                className="h-10 w-full rounded-lg border border-emerald-200/90 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15 sm:w-60"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 lg:items-end">
          {absensiSubTabs}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingBatch}
              onClick={handleMarkAllPresent}
              className={`inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold text-white shadow-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                isInputLocked
                  ? 'bg-emerald-600/60 hover:bg-emerald-600/75'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <CheckCheck className="h-4 w-4" />
              <span>{savingBatch ? 'Menyimpan...' : 'Tandai Semua Hadir'}</span>
            </button>
            <button
              type="button"
              disabled={savingBatch}
              onClick={handleExplicitSave}
              className={`inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold text-white shadow-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                isInputLocked
                  ? 'bg-sky-700/60 hover:bg-sky-700/75'
                  : 'bg-sky-700 hover:bg-sky-800'
              }`}
            >
              <Save className="h-4 w-4" />
              <span>Simpan Absensi</span>
            </button>
            <button
              type="button"
              onClick={() =>
                printDocument({
                  title: `Absensi_Harian_${activeClass}_${selectedDate}`,
                  orientation: 'landscape',
                })
              }
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-emerald-200/90 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-emerald-50"
            >
              <Printer className="h-4 w-4 text-sky-700" />
              <span>Cetak</span>
            </button>
          </div>
        </div>
      </div>

      {/* Holiday Notice Banner */}
      {holidayInfo.isHoliday && (
        <div
          className={`no-print flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
            isInputLocked
              ? 'border-rose-200 bg-rose-50/75 text-rose-950'
              : 'border-amber-200 bg-amber-50/80 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                isInputLocked ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
              }`}
            >
              <CalendarOff className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold">
                Hari Libur — {formatIndonesianDateWithDay(selectedDate)}
              </p>
              <p className="mt-0.5 text-xs font-medium text-slate-700">
                Keterangan: <span className="font-semibold">{holidayInfo.label}</span>.{' '}
                {isInputLocked
                  ? 'Input absensi otomatis dikunci pada hari Sabtu, Minggu, dan Hari Libur Nasional agar persentase kehadiran efektif tetap akurat.'
                  : 'Mode input khusus hari libur sedang aktif untuk pencatatan kegiatan sekolah tertentu.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setUnlockHolidayOverride((prev) => !prev)}
            className="no-print inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            {isInputLocked ? (
              <>
                <Unlock className="h-3.5 w-3.5" />
                <span>Buka Input Khusus Hari Libur</span>
              </>
            ) : (
              <>
                <Lock className="h-3.5 w-3.5" />
                <span>Kunci Kembali Hari Libur</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Real-Time Summary Cards */}
      <div className="print-summary-strip grid grid-cols-2 gap-2 sm:grid-cols-5">
        <div className="rounded-lg border border-sky-200/80 bg-sky-50/55 px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <p className="truncate text-[11px] font-medium text-sky-900">Total Siswa</p>
            <p className="font-mono text-base font-bold leading-none tabular-nums text-sky-950 sm:text-lg">
              {counts.total}
            </p>
          </div>
          <p className="mt-0.5 truncate text-[10px] leading-tight text-sky-800/80">
            {formatIndonesianDateWithDay(selectedDate)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <p className="truncate text-[11px] font-medium text-emerald-700">Hadir (H)</p>
            <p className="font-mono text-base font-bold leading-none tabular-nums text-emerald-700 sm:text-lg">
              {counts.h}
            </p>
          </div>
          <p className="mt-0.5 text-right font-mono text-[10px] leading-tight tabular-nums text-slate-500">
            {pct(counts.h)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <p className="truncate text-[11px] font-medium text-amber-700">Sakit (S)</p>
            <p className="font-mono text-base font-bold leading-none tabular-nums text-amber-600 sm:text-lg">
              {counts.s}
            </p>
          </div>
          <p className="mt-0.5 text-right font-mono text-[10px] leading-tight tabular-nums text-slate-500">
            {pct(counts.s)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <p className="truncate text-[11px] font-medium text-sky-700">Izin (I)</p>
            <p className="font-mono text-base font-bold leading-none tabular-nums text-sky-700 sm:text-lg">
              {counts.i}
            </p>
          </div>
          <p className="mt-0.5 text-right font-mono text-[10px] leading-tight tabular-nums text-slate-500">
            {pct(counts.i)}
          </p>
        </div>
        <div className="col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 sm:col-span-1">
          <div className="flex items-center justify-between gap-1.5">
            <p className="truncate text-[11px] font-medium text-rose-700">Alpa (A)</p>
            <p className="font-mono text-base font-bold leading-none tabular-nums text-rose-600 sm:text-lg">
              {counts.a}
            </p>
          </div>
          <p className="mt-0.5 text-right font-mono text-[10px] leading-tight tabular-nums text-slate-500">
            {pct(counts.a)}
          </p>
        </div>
      </div>

      {/* Attendance Table */}
      <div className="print-card overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-navy-900">
            <span>Daftar Kehadiran Siswa</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-medium text-slate-600">{activeClass}</span>
          </div>
          <p className="text-xs tabular-nums text-slate-500">
            {holidayInfo.isHoliday && counts.recorded === 0
              ? `Hari Libur (${holidayInfo.reasons[0]})`
              : `Tercatat ${counts.recorded} dari ${counts.total} siswa`}
            {(counts.male > 0 || counts.female > 0) && ` · L: ${counts.male} · P: ${counts.female}`}
          </p>
        </div>

        {students.length > 0 ? (
          <div className="print-table-wrap overflow-x-auto">
            <table className="print-table w-full min-w-[820px] border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="w-12 px-4 py-3 text-center">No</th>
                  <th className="w-28 px-4 py-3">NIS</th>
                  <th className="w-32 px-4 py-3">NISN</th>
                  <th className="px-4 py-3">Nama Siswa</th>
                  <th className="w-14 px-2.5 py-3 text-center">L/P</th>
                  <th className="w-[330px] print:w-20 px-4 py-3">Status Kehadiran</th>
                  <th className="w-56 px-4 py-3">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                      Tidak ada siswa yang cocok dengan pencarian &ldquo;<strong>{searchQuery}</strong>&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((stu, idx) => {
                    const rec = recordByStudent[stu.id];
                    const currentStatus = rec?.status;
                    const gender = model8355ByStudent[stu.id]?.gender || '';
                    return (
                      <tr key={stu.id} className={isInputLocked ? 'bg-slate-50/40' : 'hover:bg-slate-50/70'}>
                        <td className="px-4 py-2.5 text-center font-mono text-xs tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-700">
                          {stu.nis}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-700">
                          {stu.nisn}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{stu.name}</td>
                        <td className="px-2.5 py-2.5 text-center font-mono text-xs font-semibold text-slate-600">
                          {gender || '-'}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="no-print flex items-center gap-1.5">
                            {(['H', 'S', 'I', 'A'] as AttendanceStatus[]).map((code) => {
                              const meta = STATUS_META[code];
                              const isSelected = currentStatus === code;
                              return (
                                <button
                                  key={code}
                                  type="button"
                                  disabled={isInputLocked}
                                  aria-pressed={isSelected}
                                  onClick={() => handleStatusClick(stu.id, code)}
                                  className={`inline-flex h-8 items-center justify-center whitespace-nowrap rounded-md border px-2.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                                    isSelected
                                      ? meta.activeClass
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                                  }`}
                                >
                                  {meta.label}
                                </button>
                              );
                            })}
                          </div>
                          <div className="print-only font-mono text-xs font-semibold">
                            {currentStatus
                              ? STATUS_META[currentStatus].label
                              : holidayInfo.isHoliday
                              ? 'Libur'
                              : '-'}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            maxLength={200}
                            disabled={isInputLocked}
                            value={noteDrafts[stu.id] ?? ''}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({ ...prev, [stu.id]: e.target.value }))
                            }
                            onBlur={() => handleNoteBlur(stu.id)}
                            placeholder={isInputLocked ? 'Hari libur...' : 'Keterangan singkat...'}
                            className="no-print h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                          />
                          <span className="print-only text-xs">
                            {rec?.note || (holidayInfo.isHoliday ? holidayInfo.reasons[0] : '-')}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-navy-50 text-navy-900">
              <Users className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-slate-900">
              Belum ada data siswa di {activeClass}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              Impor daftar siswa dari file Excel melalui Model 8355 atau tambahkan melalui Data Master → Siswa agar daftar siswa muncul otomatis di Absensi Harian.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {onGoToModel8355 && (
                <button
                  type="button"
                  onClick={onGoToModel8355}
                  className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>Import dari Model 8355</span>
                </button>
              )}
              <button
                type="button"
                onClick={onGoToStudents}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800"
              >
                <UserPlus className="h-4 w-4" />
                <span>Buka Data Master Siswa</span>
              </button>
              <button
                type="button"
                disabled={savingBatch}
                onClick={handleSeedSamples}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                <span>Isi 5 Contoh Siswa</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Official Signature Block */}
      <SignatureBlock
        settings={settings}
        activeClass={activeClass}
        teacher={teacher}
        dateDisplayText={formatIndonesianDate(selectedDate)}
      />
    </section>
  );
};
