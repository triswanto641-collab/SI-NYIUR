import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CalendarOff,
  Download,
  Lock,
  MessageSquareText,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { saveRaporSupplementsBatchInFirestore } from '../../services/firestoreService';
import {
  EKSTRAKURIKULER_PREDIKAT_OPTIONS,
  type AttendanceRecord,
  type ClassName,
  type RaporEkskulItem,
  type RaporKelengkapanSubTab,
  type RaporStudentSupplement,
  type SchoolSettings,
  type Student,
} from '../../types';
import {
  downloadRaporKelengkapanTemplateExcel,
  parseRaporKelengkapanExcelBuffer,
} from '../../utils/excelRaporParser';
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
  allAttendanceRecords: AttendanceRecord[];
  uid: string;
}

interface SupplementDraft {
  sick: string;
  permission: string;
  absent: string;
  extracurriculars: RaporEkskulItem[];
  homeroomNote: string;
}

function makeDefaultDraft(): SupplementDraft {
  return {
    sick: '0',
    permission: '0',
    absent: '0',
    extracurriculars: [],
    homeroomNote: '',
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

  const hydratedContextRef = useRef<string>('');
  const dirtyStudentIdsRef = useRef<Set<string>>(new Set());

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
        if (existing) {
          next[stu.id] = {
            sick: String(existing.sick ?? 0),
            permission: String(existing.permission ?? 0),
            absent: String(existing.absent ?? 0),
            extracurriculars: (existing.extracurriculars || []).slice(0, 5),
            homeroomNote: existing.homeroomNote || '',
          };
        } else {
          next[stu.id] = makeDefaultDraft();
        }
      });
      return next;
    });
  }, [students, savedByStudentId, activeClass, academicYear, semester]);

  const updateDraft = (studentId: string, updater: (prev: SupplementDraft) => SupplementDraft) => {
    dirtyStudentIdsRef.current.add(studentId);
    setDrafts((prev) => ({
      ...prev,
      [studentId]: updater(prev[studentId] || makeDefaultDraft()),
    }));
  };

  const handleSyncFromDailyAttendance = () => {
    if (students.length === 0) return;
    // Filter semester months if Ganjil (Jul-Dec) or Genap (Jan-Jun)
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

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const { rows } = parseRaporKelengkapanExcelBuffer(buffer, file.name);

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

      const patchesByStudentId: Record<string, typeof rows[number]> = {};
      let matchedCount = 0;

      rows.forEach((row) => {
        const cleanRowNisn = row.nisn.trim();
        const cleanRowNis = row.nis.trim();
        const cleanRowName = row.name.trim().toLowerCase().replace(/\s+/g, ' ');
        const matched =
          (cleanRowNisn && cleanRowNisn !== '-' && !/^0+$/.test(cleanRowNisn)
            ? byNisn.get(cleanRowNisn)
            : undefined) ||
          (cleanRowNis && cleanRowNis !== '-' && !/^0+$/.test(cleanRowNis)
            ? byNis.get(cleanRowNis)
            : undefined) ||
          byName.get(cleanRowName);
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
      const msg = err instanceof Error ? err.message : 'Gagal membaca file Excel.';
      showToast(msg, 'error');
    }
  };

  const handleSaveAll = async () => {
    if (students.length === 0) {
      showToast('Belum ada data siswa pada kelas ini.', 'info');
      return;
    }

    const entries = students.map((stu) => {
      const d = drafts[stu.id] || makeDefaultDraft();
      const parseNonNeg = (raw: string) => {
        const n = Number(raw);
        if (!Number.isFinite(n)) return 0;
        return Math.max(0, Math.min(365, Math.round(n)));
      };
      return {
        student: stu,
        sick: parseNonNeg(d.sick),
        permission: parseNonNeg(d.permission),
        absent: parseNonNeg(d.absent),
        extracurriculars: (d.extracurriculars || [])
          .filter((item) => item.name.trim().length > 0)
          .slice(0, 5),
        homeroomNote: d.homeroomNote.trim(),
        existingRecord: savedByStudentId[stu.id],
      };
    });

    setIsSaving(true);
    try {
      const count = await saveRaporSupplementsBatchInFirestore({
        academicYear,
        semester,
        className: activeClass,
        entries,
        uid,
      });
      dirtyStudentIdsRef.current.clear();
      showToast(
        `Kelengkapan Rapor (${count} siswa ${activeClass}) berhasil disimpan.`,
        'success'
      );
    } catch (err) {
      console.error('Save RaporKu supplements error:', err);
      showToast('Gagal menyimpan Kelengkapan Rapor. Silakan coba lagi.', 'error');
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
              Kelola data Kehadiran, Nilai Ekstrakurikuler (maks. 5), dan Catatan Wali Kelas secara manual atau via Excel.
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
          <div className="w-full sm:w-64">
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
                { id: 'ekskul', label: 'Nilai Ekstrakurikuler', Icon: Award },
                { id: 'catatan', label: 'Catatan Wali Kelas', Icon: MessageSquareText },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = innerTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setInnerTab(id)}
                  className={`inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-md px-3.5 text-xs font-semibold transition-colors ${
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

      {/* Section 3: Catatan Wali Kelas */}
      {innerTab === 'catatan' && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <p className="text-sm font-bold text-navy-900">
              Catatan Wali Kelas — {activeClass}
            </p>
            <p className="text-xs text-slate-500">
              Tuliskan catatan perkembangan, motivasi, dan pesan wali kelas untuk masing-masing peserta didik.
            </p>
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
                    <th className="w-52 px-4 py-3 text-left">Nama</th>
                    <th className="w-36 px-4 py-3 text-left">NISN / NIS</th>
                    <th className="px-4 py-3 text-left">Catatan Wali Kelas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {students.map((stu, idx) => {
                    const d = drafts[stu.id] || makeDefaultDraft();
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
                          <textarea
                            rows={2}
                            maxLength={1500}
                            value={d.homeroomNote}
                            onChange={(e) =>
                              updateDraft(stu.id, (p) => ({
                                ...p,
                                homeroomNote: e.target.value,
                              }))
                            }
                            placeholder={`Tuliskan catatan wali kelas untuk ${stu.name}...`}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 focus:border-navy-900 focus:outline-none"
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
    </div>
  );
};
