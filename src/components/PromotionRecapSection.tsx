import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  Pencil,
  Printer,
  RotateCcw,
  Save,
  Search,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  deletePromotionRecordsBatchInFirestore,
  savePromotionRecordsBatchInFirestore,
  type PromotionRecordInput,
} from '../services/firestoreService';
import {
  buildPromotionRecordId,
  CLASS_LIST,
  formatIndonesianDate,
  getLocalDateISO,
  getNextClassDefault,
  type ClassName,
  type HomeroomTeacher,
  type Model8355Entry,
  type PromotionOutcome,
  type PromotionRecord,
  type SchoolSettings,
  type Student,
} from '../types';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { usePrint } from './PrintProvider';
import { SignatureBlock } from './SignatureBlock';
import { useToast } from './Toast';

interface PromotionRecapSectionProps {
  allStudents: Student[];
  availableClasses?: ClassName[];
  model8355ByStudent: Record<string, Model8355Entry>;
  promotionRecords: PromotionRecord[];
  settings: SchoolSettings;
  teachersByClass: Partial<Record<ClassName, HomeroomTeacher>>;
  isAdmin: boolean;
  recorderName: string;
  uid: string;
  onOpenPromotionModal: (initialClass?: ClassName) => void;
}

interface EditableRowState {
  studentId: string;
  studentName: string;
  nis: string;
  nisn: string;
  outcome: PromotionOutcome;
  targetClass: ClassName | '';
  notes: string;
}

function formatPercent(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0%';
  if (Math.abs(value - 100) < 0.05) return '100%';
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1).replace('.', ',')}%`;
}

function isGrade6Class(cls: ClassName): boolean {
  return /\b6\b/.test(cls) || /kelas\s*6/i.test(cls);
}

function getDefaultTargetForClass(
  sourceClass: ClassName,
  classList: ClassName[]
): {
  defaultOutcome: PromotionOutcome;
  defaultTarget: ClassName | '';
} {
  if (isGrade6Class(sourceClass)) {
    return { defaultOutcome: 'lulus', defaultTarget: '' };
  }
  const next = getNextClassDefault(sourceClass, classList);
  if (next) {
    return { defaultOutcome: 'naik', defaultTarget: next };
  }
  return { defaultOutcome: 'lulus', defaultTarget: '' };
}

export const PromotionRecapSection: React.FC<PromotionRecapSectionProps> = ({
  allStudents,
  availableClasses,
  model8355ByStudent,
  promotionRecords,
  settings,
  teachersByClass,
  isAdmin,
  recorderName,
  uid,
  onOpenPromotionModal,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();
  const todayIso = useMemo(() => getLocalDateISO(), []);
  const classList = useMemo(() => {
    const base =
      availableClasses && availableClasses.length > 0 ? [...availableClasses] : [...CLASS_LIST];
    const seen = new Set(base.map((c) => c.toLowerCase()));
    allStudents.forEach((s) => {
      if (s.className && !seen.has(s.className.toLowerCase())) {
        seen.add(s.className.toLowerCase());
        base.push(s.className);
      }
    });
    promotionRecords.forEach((r) => {
      if (r.sourceClass && !seen.has(r.sourceClass.toLowerCase())) {
        seen.add(r.sourceClass.toLowerCase());
        base.push(r.sourceClass);
      }
    });
    return base;
  }, [availableClasses, allStudents, promotionRecords]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    if (settings.academicYear.trim()) {
      set.add(settings.academicYear.trim());
    }
    promotionRecords.forEach((rec) => {
      if (rec.academicYear.trim()) {
        set.add(rec.academicYear.trim());
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [settings.academicYear, promotionRecords]);

  const [selectedYear, setSelectedYear] = useState<string>(
    settings.academicYear.trim() || availableYears[0] || '2026/2027'
  );
  const [selectedClass, setSelectedClass] = useState<'ALL' | ClassName>('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | 'PROMOTED' | 'RETAINED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline Edit/Record Mode for a chosen class
  const [editMode, setEditMode] = useState(false);
  const [editRows, setEditRows] = useState<EditableRowState[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const recordsForYear = useMemo(() => {
    return promotionRecords.filter((rec) => rec.academicYear === selectedYear);
  }, [promotionRecords, selectedYear]);

  const recordsInScope = useMemo(() => {
    if (selectedClass === 'ALL') return recordsForYear;
    return recordsForYear.filter((rec) => rec.sourceClass === selectedClass);
  }, [recordsForYear, selectedClass]);

  const summaryStats = useMemo(() => {
    let promotedCount = 0;
    let retainedCount = 0;
    recordsInScope.forEach((rec) => {
      if (rec.outcome === 'tidak_naik') {
        retainedCount++;
      } else {
        promotedCount++;
      }
    });
    const total = promotedCount + retainedCount;
    const promotedPct = total > 0 ? (promotedCount / total) * 100 : 0;
    const retainedPct = total > 0 ? (retainedCount / total) * 100 : 0;
    return {
      total,
      promotedCount,
      retainedCount,
      promotedPct,
      retainedPct,
    };
  }, [recordsInScope]);

  const classBreakdown = useMemo(() => {
    return classList.map((cls) => {
      const classRecs = recordsForYear.filter((r) => r.sourceClass === cls);
      const promoted = classRecs.filter((r) => r.outcome !== 'tidak_naik').length;
      const retained = classRecs.filter((r) => r.outcome === 'tidak_naik').length;
      const total = promoted + retained;
      const promotedPct = total > 0 ? (promoted / total) * 100 : 0;
      const retainedPct = total > 0 ? (retained / total) * 100 : 0;
      return {
        className: cls,
        total,
        promoted,
        retained,
        promotedPct,
        retainedPct,
      };
    });
  }, [recordsForYear, classList]);

  const filteredDetailRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recordsInScope.filter((rec) => {
      if (outcomeFilter === 'PROMOTED' && rec.outcome === 'tidak_naik') return false;
      if (outcomeFilter === 'RETAINED' && rec.outcome !== 'tidak_naik') return false;
      if (!q) return true;
      return (
        rec.studentName.toLowerCase().includes(q) ||
        rec.nis.toLowerCase().includes(q) ||
        rec.nisn.toLowerCase().includes(q) ||
        rec.sourceClass.toLowerCase().includes(q) ||
        (rec.notes || '').toLowerCase().includes(q)
      );
    });
  }, [recordsInScope, outcomeFilter, searchQuery]);

  const enterEditModeForClass = (cls: ClassName) => {
    if (!isAdmin) return;
    const { defaultOutcome, defaultTarget } = getDefaultTargetForClass(cls, classList);
    const existingByStudentId = new Map<string, PromotionRecord>();
    recordsForYear
      .filter((r) => r.sourceClass === cls)
      .forEach((r) => existingByStudentId.set(r.studentId, r));

    const rowsMap = new Map<string, EditableRowState>();

    // First include existing promotion records for this class & year
    existingByStudentId.forEach((rec) => {
      rowsMap.set(rec.studentId, {
        studentId: rec.studentId,
        studentName: rec.studentName,
        nis: rec.nis,
        nisn: rec.nisn,
        outcome: rec.outcome,
        targetClass: rec.targetClass,
        notes: rec.notes,
      });
    });

    // Then include any active students currently sitting in this class not yet recorded
    allStudents
      .filter((s) => s.className === cls)
      .sort((a, b) =>
        a.orderIndex !== b.orderIndex
          ? a.orderIndex - b.orderIndex
          : a.name.localeCompare(b.name, 'id')
      )
      .forEach((stu) => {
        if (rowsMap.has(stu.id)) return;
        const statusNote = (model8355ByStudent[stu.id]?.statusNote || 'Aktif').trim().toLowerCase();
        if (statusNote && statusNote !== 'aktif') return;
        rowsMap.set(stu.id, {
          studentId: stu.id,
          studentName: stu.name,
          nis: stu.nis || '-',
          nisn: stu.nisn || '-',
          outcome: defaultOutcome,
          targetClass: defaultTarget,
          notes: '',
        });
      });

    const merged = Array.from(rowsMap.values()).sort((a, b) =>
      a.studentName.localeCompare(b.studentName, 'id')
    );
    if (merged.length === 0) {
      showToast(`Tidak ada siswa aktif maupun catatan rekap di ${cls}.`, 'info');
      return;
    }

    setEditRows(merged);
    setEditMode(true);
  };

  const handleSetAllEditOutcome = (outcome: PromotionOutcome) => {
    const targetCls =
      selectedClass !== 'ALL' ? getDefaultTargetForClass(selectedClass, classList).defaultTarget : '';
    setEditRows((prev) =>
      prev.map((row) => ({
        ...row,
        outcome,
        targetClass:
          outcome === 'naik'
            ? row.targetClass || targetCls
            : outcome === 'tidak_naik' && selectedClass !== 'ALL'
            ? selectedClass
            : '',
      }))
    );
  };

  const handleSaveEditRows = async () => {
    if (!isAdmin || selectedClass === 'ALL' || editRows.length === 0) return;
    setSavingEdit(true);
    try {
      const existingIds = new Set(promotionRecords.map((r) => r.id));
      const entries: PromotionRecordInput[] = editRows.map((row) => ({
        studentId: row.studentId,
        studentName: row.studentName,
        nis: row.nis,
        nisn: row.nisn,
        sourceClass: selectedClass,
        targetClass:
          row.outcome === 'tidak_naik'
            ? selectedClass
            : row.outcome === 'lulus'
            ? ''
            : row.targetClass || getDefaultTargetForClass(selectedClass, classList).defaultTarget,
        outcome: row.outcome,
        notes: row.notes,
      }));

      const savedCount = await savePromotionRecordsBatchInFirestore({
        academicYear: selectedYear,
        entries,
        existingPromotionRecordIds: existingIds,
        recordedByName: recorderName,
        uid,
      });

      showToast(
        `Rekap kenaikan kelas ${selectedClass} (${savedCount} siswa) berhasil disimpan.`,
        'success'
      );
      setEditMode(false);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyimpan rekap kenaikan kelas.',
        'error'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleResetClassRecap = (cls: ClassName) => {
    if (!isAdmin) return;
    const ids = recordsForYear
      .filter((r) => r.sourceClass === cls)
      .map((r) => buildPromotionRecordId(selectedYear, r.studentId));
    if (ids.length === 0) return;

    setConfirmState({
      open: true,
      title: `Hapus Rekap Kenaikan ${cls}`,
      message: (
        <>
          Hapus <strong>{ids.length} catatan rekap</strong> siswa untuk{' '}
          <strong>{cls}</strong> pada Tahun Pelajaran <strong>{selectedYear}</strong>? Data
          biodata siswa di Buku Induk tidak akan terhapus.
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus Rekap',
          variant: 'danger',
          onClick: async () => {
            try {
              await deletePromotionRecordsBatchInFirestore(ids);
              showToast(`Rekap kenaikan kelas ${cls} berhasil dihapus.`, 'success');
              setEditMode(false);
            } catch (err) {
              showToast(
                err instanceof Error ? err.message : 'Gagal menghapus rekap kenaikan kelas.',
                'error'
              );
            }
          },
        },
      ],
    });
  };

  const handleExportExcel = () => {
    if (recordsInScope.length === 0) {
      showToast('Belum ada data rekap kenaikan kelas untuk diekspor.', 'error');
      return;
    }

    const wb = XLSX.utils.book_new();

    const summaryAoa: (string | number)[][] = [
      ['REKAPITULASI SISWA NAIK KELAS & TIDAK NAIK KELAS'],
      [`${settings.schoolName} — Tahun Pelajaran ${selectedYear}`],
      [selectedClass === 'ALL' ? 'Cakupan: Semua Kelas' : `Kelas: ${selectedClass}`],
      [],
      [
        'Kelas',
        'Total Siswa',
        'Naik Kelas / Lulus',
        'Tidak Naik Kelas',
        'Persentase Naik Kelas',
        'Persentase Tidak Naik Kelas',
      ],
      ...(selectedClass === 'ALL'
        ? classBreakdown
        : classBreakdown.filter((c) => c.className === selectedClass)
      ).map((row) => [
        row.className,
        row.total,
        row.promoted,
        row.retained,
        formatPercent(row.promotedPct),
        formatPercent(row.retainedPct),
      ]),
      [
        'TOTAL',
        summaryStats.total,
        summaryStats.promotedCount,
        summaryStats.retainedCount,
        formatPercent(summaryStats.promotedPct),
        formatPercent(summaryStats.retainedPct),
      ],
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
    wsSummary['!cols'] = [
      { wch: 16 },
      { wch: 14 },
      { wch: 20 },
      { wch: 18 },
      { wch: 22 },
      { wch: 24 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan Persentase');

    const detailAoa: (string | number)[][] = [
      ['DAFTAR DETAIL SISWA NAIK & TIDAK NAIK KELAS'],
      [`${settings.schoolName} — Tahun Pelajaran ${selectedYear}`],
      [],
      ['No', 'Kelas Asal', 'NIS', 'NISN', 'Nama Siswa', 'Status', 'Tujuan Kelas', 'Keterangan'],
      ...filteredDetailRecords.map((rec, idx) => [
        idx + 1,
        rec.sourceClass,
        rec.nis || '-',
        rec.nisn || '-',
        rec.studentName,
        rec.outcome === 'lulus'
          ? 'Lulus'
          : rec.outcome === 'tidak_naik'
          ? 'Tidak Naik Kelas'
          : 'Naik Kelas',
        rec.outcome === 'lulus' ? 'Alumni / Tamat' : rec.targetClass || '-',
        rec.notes || '-',
      ]),
    ];
    const wsDetail = XLSX.utils.aoa_to_sheet(detailAoa);
    wsDetail['!cols'] = [
      { wch: 5 },
      { wch: 14 },
      { wch: 12 },
      { wch: 15 },
      { wch: 28 },
      { wch: 18 },
      { wch: 16 },
      { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail Siswa');

    const suffix = selectedClass === 'ALL' ? 'Semua_Kelas' : selectedClass.replace(/\s+/g, '_');
    const yearSlug = selectedYear.replace(/[^\w-]+/g, '_');
    XLSX.writeFile(wb, `Rekap_Naik_Kelas_${suffix}_${yearSlug}.xlsx`);
    showToast('File Excel Rekap Siswa Naik Kelas berhasil diunduh.', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Filter & Action Toolbar */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-navy-900">
              Rekap Siswa Naik Kelas &amp; Tidak Naik Kelas
            </h3>
            <p className="text-xs text-slate-500">
              Pantau persentase kelulusan / kenaikan kelas per rombel maupun seluruh sekolah untuk Tahun Pelajaran {selectedYear}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={() =>
                  onOpenPromotionModal(selectedClass !== 'ALL' ? selectedClass : undefined)
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
              >
                <GraduationCap className="h-4 w-4" />
                <span>Proses Naik Kelas</span>
              </button>
            )}

            {isAdmin && selectedClass !== 'ALL' && !editMode && (
              <button
                type="button"
                onClick={() => enterEditModeForClass(selectedClass)}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Input / Edit Rekap {selectedClass}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Ekspor Excel</span>
            </button>

            <button
              type="button"
              onClick={() =>
                printDocument({
                  title: `Rekap Siswa Naik Kelas - ${
                    selectedClass === 'ALL' ? 'Semua Kelas' : selectedClass
                  }`,
                  orientation: 'portrait',
                })
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak Rekap</span>
            </button>
          </div>
        </div>

        {/* Selectors: Year, Class, Status, Search */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Tahun Pelajaran
            </label>
            <select
              value={selectedYear}
              onChange={(e) => {
                setSelectedYear(e.target.value);
                setEditMode(false);
              }}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 outline-none focus:border-navy-900"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  TA {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Pilih Kelas
            </label>
            <select
              value={selectedClass}
              onChange={(e) => {
                setSelectedClass(e.target.value as 'ALL' | ClassName);
                setEditMode(false);
              }}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 outline-none focus:border-navy-900"
            >
              <option value="ALL">Semua Kelas ({recordsForYear.length} tercatat)</option>
              {classList.map((cls) => {
                const count = recordsForYear.filter((r) => r.sourceClass === cls).length;
                return (
                  <option key={cls} value={cls}>
                    {cls} ({count} tercatat)
                  </option>
                );
              })}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Filter Keterangan
            </label>
            <select
              value={outcomeFilter}
              onChange={(e) =>
                setOutcomeFilter(e.target.value as 'ALL' | 'PROMOTED' | 'RETAINED')
              }
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-navy-900"
            >
              <option value="ALL">Semua Status ({recordsInScope.length})</option>
              <option value="PROMOTED">Naik Kelas / Lulus ({summaryStats.promotedCount})</option>
              <option value="RETAINED">Tidak Naik Kelas ({summaryStats.retainedCount})</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Cari Siswa
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nama / NIS / NISN..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-800 outline-none focus:border-navy-900"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Inline Edit Mode Panel for Chosen Class */}
      {editMode && isAdmin && selectedClass !== 'ALL' && (
        <div className="no-print rounded-xl border border-navy-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h4 className="text-sm font-bold text-navy-900">
                Input / Edit Status Kenaikan — {selectedClass} (TA {selectedYear})
              </h4>
              <p className="text-xs text-slate-500">
                Tandai status masing-masing siswa agar persentase naik kelas dan tidak naik kelas tercatat akurat.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  handleSetAllEditOutcome(isGrade6Class(selectedClass) ? 'lulus' : 'naik')
                }
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                Semua {isGrade6Class(selectedClass) ? 'Lulus' : 'Naik Kelas'}
              </button>
              <button
                type="button"
                onClick={() => handleSetAllEditOutcome('tidak_naik')}
                className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
              >
                Semua Tidak Naik
              </button>
              <button
                type="button"
                onClick={() => setEditMode(false)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
            </div>
          </div>

          <div className="mt-4 max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
            {editRows.map((row, idx) => {
              const isGrade6 = isGrade6Class(selectedClass);
              return (
                <div
                  key={row.studentId}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50/70"
                >
                  <div className="min-w-[200px] flex-1">
                    <p className="text-sm font-semibold text-slate-900">
                      <span className="mr-2 font-mono text-xs text-slate-400">{idx + 1}.</span>
                      {row.studentName}
                    </p>
                    <p className="font-mono text-[11px] tabular-nums text-slate-500">
                      NIS: {row.nis || '-'} · NISN: {row.nisn || '-'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={row.outcome}
                      onChange={(e) => {
                        const nextOutcome = e.target.value as PromotionOutcome;
                        const def = getDefaultTargetForClass(selectedClass, classList);
                        setEditRows((prev) =>
                          prev.map((item) =>
                            item.studentId === row.studentId
                              ? {
                                  ...item,
                                  outcome: nextOutcome,
                                  targetClass:
                                    nextOutcome === 'tidak_naik'
                                      ? selectedClass
                                      : nextOutcome === 'lulus'
                                      ? ''
                                      : item.targetClass || def.defaultTarget,
                                }
                              : item
                          )
                        );
                      }}
                      className={`h-9 rounded-lg border px-2.5 text-xs font-semibold outline-none ${
                        row.outcome === 'tidak_naik'
                          ? 'border-rose-300 bg-rose-50 text-rose-800'
                          : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {!isGrade6 && <option value="naik">Naik Kelas</option>}
                      {isGrade6 && <option value="lulus">Lulus</option>}
                      <option value="tidak_naik">Tidak Naik Kelas</option>
                    </select>

                    {row.outcome === 'naik' && (
                      <select
                        value={row.targetClass}
                        onChange={(e) => {
                          const nextTarget = e.target.value as ClassName;
                          setEditRows((prev) =>
                            prev.map((item) =>
                              item.studentId === row.studentId
                                ? { ...item, targetClass: nextTarget }
                                : item
                            )
                          );
                        }}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 outline-none focus:border-navy-900"
                      >
                        {classList.map((cls) => (
                          <option key={cls} value={cls}>
                            → {cls}
                          </option>
                        ))}
                      </select>
                    )}

                    <input
                      type="text"
                      maxLength={250}
                      value={row.notes}
                      onChange={(e) => {
                        const nextNotes = e.target.value;
                        setEditRows((prev) =>
                          prev.map((item) =>
                            item.studentId === row.studentId
                              ? { ...item, notes: nextNotes }
                              : item
                          )
                        );
                      }}
                      placeholder="Catatan opsional..."
                      className="h-9 w-44 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 outline-none focus:border-navy-900"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditMode(false)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <X className="h-4 w-4" />
              <span>Batal</span>
            </button>
            <button
              type="button"
              disabled={savingEdit}
              onClick={handleSaveEditRows}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{savingEdit ? 'Menyimpan...' : `Simpan Rekap (${editRows.length} Siswa)`}</span>
            </button>
          </div>
        </div>
      )}

      {/* Printable Report Card */}
      <div id="rekap-kenaikan-print-area" className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
        {/* Print Header */}
        <div className="hidden print:mb-4 print:flex print:items-center print:gap-4 print:border-b-2 print:border-slate-800 print:pb-3">
          <img src={getSchoolLogoSrc(settings)} alt="Logo Sekolah" className="h-14 w-14 object-contain" />
          <div>
            <h2 className="text-base font-bold uppercase text-slate-900">
              REKAPITULASI SISWA NAIK KELAS &amp; TIDAK NAIK KELAS
            </h2>
            <p className="text-xs font-semibold text-slate-700">
              {settings.schoolName} — {settings.schoolAddress}
            </p>
            <p className="text-xs text-slate-600">
              {selectedClass === 'ALL' ? 'Semua Kelas' : selectedClass} · Tahun Pelajaran{' '}
              {selectedYear}
            </p>
          </div>
        </div>

        {/* Summary KPI Cards + Percentage Bar */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                Total Siswa Dinilai ({selectedClass === 'ALL' ? 'Semua Kelas' : selectedClass})
              </span>
              <Users className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-navy-900">
              {summaryStats.total}{' '}
              <span className="text-xs font-medium text-slate-500">siswa</span>
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800">
                Siswa Naik Kelas / Lulus
              </span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <p className="text-2xl font-bold tabular-nums text-emerald-900">
                {summaryStats.promotedCount}{' '}
                <span className="text-xs font-medium text-emerald-700">siswa</span>
              </p>
              <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-sm font-bold tabular-nums text-emerald-800">
                {formatPercent(summaryStats.promotedPct)}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-rose-800">
                Siswa Tidak Naik Kelas
              </span>
              <XCircle className="h-4 w-4 text-rose-600" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <p className="text-2xl font-bold tabular-nums text-rose-900">
                {summaryStats.retainedCount}{' '}
                <span className="text-xs font-medium text-rose-700">siswa</span>
              </p>
              <span className="rounded-md bg-rose-100 px-2 py-0.5 font-mono text-sm font-bold tabular-nums text-rose-800">
                {formatPercent(summaryStats.retainedPct)}
              </span>
            </div>
          </div>
        </div>

        {/* Visual Percentage Bar */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <span className="text-emerald-800">
              Naik Kelas / Lulus: {formatPercent(summaryStats.promotedPct)} ({summaryStats.promotedCount} siswa)
            </span>
            <span className="text-rose-700">
              Tidak Naik Kelas: {formatPercent(summaryStats.retainedPct)} ({summaryStats.retainedCount} siswa)
            </span>
          </div>
          <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-slate-200">
            {summaryStats.total > 0 && (
              <>
                <div
                  style={{ width: `${summaryStats.promotedPct}%` }}
                  className="bg-emerald-600 transition-all duration-300"
                  title={`Naik Kelas / Lulus: ${formatPercent(summaryStats.promotedPct)}`}
                />
                <div
                  style={{ width: `${summaryStats.retainedPct}%` }}
                  className="bg-rose-500 transition-all duration-300"
                  title={`Tidak Naik Kelas: ${formatPercent(summaryStats.retainedPct)}`}
                />
              </>
            )}
          </div>
        </div>

        {/* Per-Class Percentage Summary Table when Semua Kelas is selected */}
        {selectedClass === 'ALL' && (
          <div>
            <h4 className="mb-2.5 text-sm font-bold text-navy-900">
              Persentase Kenaikan Siswa Per Kelas (TA {selectedYear})
            </h4>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="px-3 py-2.5">Kelas</th>
                    <th className="px-3 py-2.5 text-center">Jumlah Siswa</th>
                    <th className="px-3 py-2.5 text-center text-emerald-700">Naik Kelas / Lulus</th>
                    <th className="px-3 py-2.5 text-center text-rose-700">Tidak Naik Kelas</th>
                    <th className="px-3 py-2.5 text-center text-emerald-700">% Naik Kelas</th>
                    <th className="px-3 py-2.5 text-center text-rose-700">% Tidak Naik Kelas</th>
                    <th className="no-print px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classBreakdown.map((row) => (
                    <tr key={row.className} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-semibold text-slate-900">{row.className}</td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-700">
                        {row.total}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-emerald-700">
                        {row.promoted}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-rose-700">
                        {row.retained}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span className="inline-flex rounded bg-emerald-50 px-2 py-0.5 font-mono font-bold tabular-nums text-emerald-800">
                          {row.total > 0 ? formatPercent(row.promotedPct) : '-'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span className="inline-flex rounded bg-rose-50 px-2 py-0.5 font-mono font-bold tabular-nums text-rose-700">
                          {row.total > 0 ? formatPercent(row.retainedPct) : '-'}
                        </span>
                      </td>
                      <td className="no-print px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedClass(row.className);
                            setEditMode(false);
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-slate-100"
                        >
                          Pilih Kelas
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900">
                    <td className="px-3 py-2.5">Total Sekolah</td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                      {summaryStats.total}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums text-emerald-700">
                      {summaryStats.promotedCount}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums text-rose-700">
                      {summaryStats.retainedCount}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums text-emerald-800">
                      {summaryStats.total > 0 ? formatPercent(summaryStats.promotedPct) : '-'}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums text-rose-700">
                      {summaryStats.total > 0 ? formatPercent(summaryStats.retainedPct) : '-'}
                    </td>
                    <td className="no-print px-3 py-2.5" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* Detailed Student List */}
        <div>
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-navy-900">
              Daftar Detail Siswa ({selectedClass === 'ALL' ? 'Semua Kelas' : selectedClass})
            </h4>
            {isAdmin && selectedClass !== 'ALL' && recordsInScope.length > 0 && (
              <button
                type="button"
                onClick={() => handleResetClassRecap(selectedClass)}
                className="no-print inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset Rekap {selectedClass}</span>
              </button>
            )}
          </div>

          {filteredDetailRecords.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center">
              <Award className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                Belum ada rekap siswa naik kelas untuk{' '}
                {selectedClass === 'ALL' ? `TA ${selectedYear}` : `${selectedClass} (TA ${selectedYear})`}
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                {isAdmin
                  ? 'Rekap otomatis tersimpan saat Anda menjalankan tombol Naik Kelas, atau Anda dapat langsung mencatat status siswa secara manual.'
                  : 'Rekap kenaikan kelas akan tampil di sini setelah dicatat oleh Admin sekolah.'}
              </p>
              {isAdmin && (
                <div className="no-print mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPromotionModal(selectedClass !== 'ALL' ? selectedClass : undefined)
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <GraduationCap className="h-4 w-4" />
                    <span>Buka Naik Kelas</span>
                  </button>
                  {selectedClass !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => enterEditModeForClass(selectedClass)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200 bg-navy-50 px-3.5 text-xs font-semibold text-navy-900 hover:bg-navy-100"
                    >
                      <ClipboardCheck className="h-4 w-4" />
                      <span>Input Rekap {selectedClass}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="w-10 px-3 py-2.5 text-center">No</th>
                    <th className="px-3 py-2.5">Kelas Asal</th>
                    <th className="px-3 py-2.5">NIS / NISN</th>
                    <th className="px-3 py-2.5">Nama Siswa</th>
                    <th className="px-3 py-2.5 text-center">Status Kenaikan</th>
                    <th className="px-3 py-2.5">Tujuan / Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDetailRecords.map((rec, idx) => {
                    const isRetained = rec.outcome === 'tidak_naik';
                    const badgeLabel =
                      rec.outcome === 'lulus'
                        ? 'Lulus'
                        : isRetained
                        ? 'Tidak Naik Kelas'
                        : 'Naik Kelas';
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-700">
                          {rec.sourceClass}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-slate-600">
                          {rec.nis || '-'} / {rec.nisn || '-'}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900">
                          {rec.studentName}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-center">
                          <span
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                              isRetained
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {badgeLabel}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">
                          {rec.outcome === 'lulus'
                            ? rec.notes || 'Lulus / Tamat SD'
                            : isRetained
                            ? rec.notes || `Tetap di ${rec.sourceClass}`
                            : rec.targetClass
                            ? `Naik ke ${rec.targetClass}${rec.notes ? ` (${rec.notes})` : ''}`
                            : rec.notes || '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Print Signature Block */}
        <div className="print-only mt-8 hidden print:block">
          {selectedClass !== 'ALL' ? (
            <SignatureBlock
              settings={settings}
              activeClass={selectedClass}
              teacher={teachersByClass[selectedClass]}
              dateDisplayText={formatIndonesianDate(todayIso)}
              compactBorder
            />
          ) : (
            <div className="flex justify-end">
              <div className="min-w-[240px] text-sm text-slate-800">
                <p>
                  {settings.city || 'Tempat'}, {formatIndonesianDate(todayIso)}
                </p>
                <p className="font-medium">Kepala Sekolah</p>
                <PrincipalSignatureImage settings={settings} align="left" />
                <p className="font-bold underline decoration-slate-400 underline-offset-4">
                  {settings.principalName || '........................................'}
                </p>
                <p className="mt-0.5 font-mono text-xs text-slate-600">
                  {settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        buttons={confirmState.buttons}
        onClose={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
};
