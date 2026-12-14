import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Lock,
  Pencil,
  Printer,
  Save,
  Search,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { upsertModel8355EntryInFirestore } from '../services/firestoreService';
import {
  calculateAgeDetail,
  CLASS_LIST,
  formatIndonesianDate,
  getLocalDateISO,
  type ClassName,
  type HomeroomTeacher,
  type Model8355Entry,
  type SchoolSettings,
  type Student,
} from '../types';
import {
  exportModel8355ClassPdfF4,
  exportModel8355SummaryPdfF4,
} from '../utils/model8355Pdf';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { usePrint } from './PrintProvider';
import { SignatureBlock } from './SignatureBlock';
import { useToast } from './Toast';

interface Model8355ViewProps {
  allStudents: Student[];
  availableClasses?: ClassName[];
  model8355ByStudent: Record<string, Model8355Entry>;
  settings: SchoolSettings;
  teachersByClass: Partial<Record<ClassName, HomeroomTeacher>>;
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  isAdmin: boolean;
  uid: string;
  onGoToMasterStudents?: () => void;
}

const RELIGION_OPTIONS = [
  'Islam',
  'Kristen',
  'Katolik',
  'Hindu',
  'Buddha',
  'Konghucu',
] as const;

export const Model8355View: React.FC<Model8355ViewProps> = ({
  allStudents,
  availableClasses,
  model8355ByStudent,
  settings,
  teachersByClass,
  activeClass,
  onClassChange,
  isAdmin,
  uid,
  onGoToMasterStudents,
}) => {
  const classList = useMemo(
    () => (availableClasses && availableClasses.length > 0 ? availableClasses : [...CLASS_LIST]),
    [availableClasses]
  );
  const { showToast } = useToast();
  const { printDocument } = usePrint();

  const [viewMode, setViewMode] = useState<'class' | 'summary'>('class');
  const [searchQuery, setSearchQuery] = useState('');
  const [todayIso, setTodayIso] = useState<string>(() => getLocalDateISO());
  const [exportingPdf, setExportingPdf] = useState(false);

  // Keep running calendar date updated automatically (e.g., across midnight)
  useEffect(() => {
    const syncDate = () => {
      const current = getLocalDateISO();
      setTodayIso((prev) => (prev !== current ? current : prev));
    };
    const timer = window.setInterval(syncDate, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Modal state for editing Model 8355 details of a student
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [gender, setGender] = useState<'' | 'L' | 'P'>('');
  const [birthPlace, setBirthPlace] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [nik, setNik] = useState('');
  const [religion, setReligion] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [address, setAddress] = useState('');
  const [statusNote, setStatusNote] = useState('Aktif');
  const [saving, setSaving] = useState(false);

  const classStudents = useMemo(
    () => allStudents.filter((s) => s.className === activeClass),
    [allStudents, activeClass]
  );

  const filteredClassStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return classStudents;
    return classStudents.filter((stu) => {
      const ext = model8355ByStudent[stu.id];
      return (
        stu.name.toLowerCase().includes(q) ||
        stu.nis.toLowerCase().includes(q) ||
        stu.nisn.toLowerCase().includes(q) ||
        (ext?.nik || '').toLowerCase().includes(q) ||
        (ext?.birthPlace || '').toLowerCase().includes(q) ||
        (ext?.birthDate || '').toLowerCase().includes(q) ||
        (ext?.religion || '').toLowerCase().includes(q) ||
        (ext?.address || '').toLowerCase().includes(q) ||
        (ext?.fatherName || '').toLowerCase().includes(q) ||
        (ext?.motherName || '').toLowerCase().includes(q) ||
        (ext?.parentName || '').toLowerCase().includes(q)
      );
    });
  }, [classStudents, model8355ByStudent, searchQuery]);

  const classStats = useMemo(() => {
    let male = 0;
    let female = 0;
    let unset = 0;
    classStudents.forEach((stu) => {
      const g = model8355ByStudent[stu.id]?.gender || '';
      if (g === 'L') male++;
      else if (g === 'P') female++;
      else unset++;
    });
    return {
      total: classStudents.length,
      male,
      female,
      unset,
    };
  }, [classStudents, model8355ByStudent]);

  const schoolSummaryRows = useMemo(() => {
    return classList.map((cls, idx) => {
      const list = allStudents.filter((s) => s.className === cls);
      let male = 0;
      let female = 0;
      let unset = 0;
      list.forEach((stu) => {
        const g = model8355ByStudent[stu.id]?.gender || '';
        if (g === 'L') male++;
        else if (g === 'P') female++;
        else unset++;
      });
      return {
        no: idx + 1,
        className: cls,
        teacherName: teachersByClass[cls]?.name || '-',
        male,
        female,
        unset,
        total: list.length,
      };
    });
  }, [allStudents, model8355ByStudent, teachersByClass, classList]);

  const grandTotals = useMemo(() => {
    return schoolSummaryRows.reduce(
      (acc, r) => ({
        male: acc.male + r.male,
        female: acc.female + r.female,
        unset: acc.unset + r.unset,
        total: acc.total + r.total,
      }),
      { male: 0, female: 0, unset: 0, total: 0 }
    );
  }, [schoolSummaryRows]);

  const activeTeacher = teachersByClass[activeClass];
  const todayDisplay = formatIndonesianDate(todayIso);
  const modalCalculatedAge = useMemo(
    () => calculateAgeDetail(birthDate, todayIso),
    [birthDate, todayIso]
  );

  const openEditModal = (stu: Student) => {
    if (!isAdmin) return;
    const existing = model8355ByStudent[stu.id];
    setEditingStudent(stu);
    setGender(existing?.gender || '');
    setBirthPlace(existing?.birthPlace || '');
    setBirthDate(existing?.birthDate || '');
    setNik(existing?.nik || '');
    setReligion(existing?.religion || '');
    setFatherName(existing?.fatherName || '');
    setMotherName(existing?.motherName || '');
    setAddress(existing?.address || '');
    setStatusNote(existing?.statusNote || 'Aktif');
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingStudent) return;

    setSaving(true);
    try {
      const hasExisting = Boolean(model8355ByStudent[editingStudent.id]);
      await upsertModel8355EntryInFirestore({
        studentId: editingStudent.id,
        gender,
        birthPlace,
        birthDate,
        nik,
        religion,
        fatherName,
        motherName,
        address,
        statusNote,
        uid,
        hasExisting,
      });
      showToast(`Data Model 8355 "${editingStudent.name}" berhasil disimpan.`, 'success');
      setEditingStudent(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyimpan data Model 8355.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const formatGenderLabel = (g?: '' | 'L' | 'P'): string => {
    if (g === 'L') return 'Laki-laki';
    if (g === 'P') return 'Perempuan';
    return '-';
  };

  const handleExportExcel = () => {
    if (allStudents.length === 0) {
      showToast('Belum ada data siswa untuk diekspor ke format Model 8355.', 'info');
      return;
    }

    const wb = XLSX.utils.book_new();
    const city = settings.city || 'Tempat';

    // Sheet 1: Daftar Siswa Model 8355 Kelas Aktif
    const classAoa: Array<Array<string | number>> = [
      ['DAFTAR IDENTITAS SISWA (MODEL 8355)'],
      [(settings.schoolName || 'SEKOLAH DASAR').toUpperCase()],
      [
        `Kelas: ${activeClass} | Tahun Pelajaran: ${settings.academicYear} | Semester: ${settings.semester} | Per Tanggal: ${todayIso}`,
      ],
      [],
      [
        'No',
        'Nama',
        'NIS',
        'Jenis Kelamin',
        'NISN',
        'Tempat Lahir',
        'Tanggal Lahir (Tahun-Bulan-Tanggal)',
        'NIK',
        'Agama',
        'Alamat',
        'Nama Ayah',
        'Nama Ibu',
        'Umur',
      ],
      ...classStudents.map((stu, idx) => {
        const ext = model8355ByStudent[stu.id];
        const age = ext?.birthDate ? calculateAgeDetail(ext.birthDate, todayIso) : null;
        return [
          idx + 1,
          stu.name,
          stu.nis || '-',
          formatGenderLabel(ext?.gender),
          stu.nisn || '-',
          ext?.birthPlace || '-',
          ext?.birthDate || '-',
          ext?.nik || '-',
          ext?.religion || '-',
          ext?.address || '-',
          ext?.fatherName || '-',
          ext?.motherName || '-',
          age ? age.shortLabel : '-',
        ];
      }),
      [],
      [
        '',
        `Rekap ${activeClass}: Laki-laki = ${classStats.male}, Perempuan = ${classStats.female}, Jumlah = ${classStats.total} siswa`,
      ],
      [],
      ['', 'Mengetahui,', '', '', '', '', '', '', '', '', `${city}, ${todayDisplay}`],
      ['', 'Kepala Sekolah,', '', '', '', '', '', '', '', '', `Wali ${activeClass},`],
      [],
      [],
      [],
      [
        '',
        settings.principalName || '__________________________',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        activeTeacher?.name || '__________________________',
      ],
      [
        '',
        settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        activeTeacher?.nip ? `NIP. ${activeTeacher.nip}` : 'NIP. -',
      ],
    ];

    const wsClass = XLSX.utils.aoa_to_sheet(classAoa);
    wsClass['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 12 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 12 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 12 } },
    ];
    wsClass['!cols'] = [
      { wch: 5 },
      { wch: 26 },
      { wch: 13 },
      { wch: 14 },
      { wch: 15 },
      { wch: 16 },
      { wch: 22 },
      { wch: 20 },
      { wch: 12 },
      { wch: 28 },
      { wch: 22 },
      { wch: 22 },
      { wch: 15 },
    ];
    const safeClass = activeClass.replace(/\s+/g, '_');
    XLSX.utils.book_append_sheet(wb, wsClass, `8355_${safeClass}`.slice(0, 31));

    // Sheet 2: Rekapitulasi Semua Kelas
    const summaryAoa: Array<Array<string | number>> = [
      ['REKAPITULASI MODEL 8355 — SELURUH KELAS'],
      [(settings.schoolName || 'SEKOLAH DASAR').toUpperCase()],
      [`Tahun Pelajaran: ${settings.academicYear} | Semester: ${settings.semester}`],
      [],
      ['No', 'Kelas', 'Wali Kelas', 'Laki-laki (L)', 'Perempuan (P)', 'Belum Diisi L/P', 'Jumlah Siswa'],
      ...schoolSummaryRows.map((r) => [
        r.no,
        r.className,
        r.teacherName,
        r.male,
        r.female,
        r.unset,
        r.total,
      ]),
      [
        '',
        'TOTAL SEKOLAH',
        '',
        grandTotals.male,
        grandTotals.female,
        grandTotals.unset,
        grandTotals.total,
      ],
    ];

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
    wsSummary['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 6 } },
    ];
    wsSummary['!cols'] = [
      { wch: 5 },
      { wch: 14 },
      { wch: 28 },
      { wch: 14 },
      { wch: 14 },
      { wch: 16 },
      { wch: 14 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap_8355_Sekolah');

    XLSX.writeFile(wb, `Model_8355_${safeClass}_${todayIso}.xlsx`);
    showToast('File Excel Model 8355 berhasil diunduh.', 'success');
  };

  const legacyParentHint =
    editingStudent &&
    !fatherName &&
    !motherName &&
    model8355ByStudent[editingStudent.id]?.parentName
      ? model8355ByStudent[editingStudent.id].parentName
      : '';

  return (
    <section className="space-y-6">
      {/* Header & Controls */}
      <div className="no-print overflow-hidden rounded-2xl border border-teal-700/25 bg-[linear-gradient(132deg,#091A31_0%,#0F294A_48%,#0F766E_100%)] p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-teal-100">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white sm:text-lg">Model 8355</h2>
              <p className="mt-0.5 text-xs text-teal-100/90">
                {settings.schoolName} ·{' '}
                {isAdmin
                  ? 'Data diambil otomatis dari Data Master → Siswa ke setiap rombel/kelas'
                  : 'Data identitas siswa per rombel/kelas (Mode Lihat Saja)'}{' '}
                · Umur otomatis per tanggal ({todayIso}).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-10 rounded-lg border border-white/20 bg-white/10 p-1">
              <button
                type="button"
                onClick={() => setViewMode('class')}
                className={`whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                  viewMode === 'class'
                    ? 'bg-white text-teal-950 shadow-sm'
                    : 'text-teal-50 hover:bg-white/10'
                }`}
              >
                Daftar Per Kelas
              </button>
              <button
                type="button"
                onClick={() => setViewMode('summary')}
                className={`whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                  viewMode === 'summary'
                    ? 'bg-white text-teal-950 shadow-sm'
                    : 'text-teal-50 hover:bg-white/10'
                }`}
              >
                Rekap Semua Kelas
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-emerald-300/40 bg-emerald-500/85 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-600"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Export Excel 8355</span>
            </button>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={async () => {
                if (viewMode === 'class' && classStudents.length === 0) {
                  showToast(`Belum ada data siswa di ${activeClass} untuk dicetak ke PDF F4.`, 'error');
                  return;
                }
                setExportingPdf(true);
                try {
                  const filename =
                    viewMode === 'class'
                      ? await exportModel8355ClassPdfF4({
                          activeClass,
                          students: classStudents,
                          model8355ByStudent,
                          settings,
                          teacher: activeTeacher,
                          todayIso,
                          todayDisplay,
                        })
                      : await exportModel8355SummaryPdfF4({
                          schoolSummaryRows,
                          grandTotals,
                          settings,
                          todayDisplay,
                        });
                  showToast(`PDF ukuran F4 (${filename}) berhasil diunduh.`, 'success');
                } catch (err) {
                  showToast(
                    err instanceof Error ? err.message : 'Gagal membuat file PDF F4 Model 8355.',
                    'error'
                  );
                } finally {
                  setExportingPdf(false);
                }
              }}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-rose-300/40 bg-rose-600/90 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
            >
              <FileText className="h-4 w-4" />
              <span>{exportingPdf ? 'Menyiapkan PDF...' : 'Cetak PDF (F4)'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                printDocument({
                  title:
                    viewMode === 'class'
                      ? `Model_8355_${activeClass}_F4`
                      : 'Rekap_Model_8355_Sekolah_F4',
                  orientation: 'landscape',
                  paperSize: 'F4',
                })
              }
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-white px-3.5 text-xs font-semibold text-teal-950 shadow-xs transition-colors hover:bg-teal-50"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak 8355 (F4)</span>
            </button>
          </div>
        </div>
      </div>

      {!isAdmin && (
        <div className="no-print flex items-center gap-2.5 rounded-xl border border-teal-200 bg-teal-50/75 px-4 py-3 text-xs text-teal-950">
          <Lock className="h-4 w-4 shrink-0 text-teal-700" />
          <span>
            <strong>Mode Lihat Saja:</strong> Data identitas siswa pada Model 8355 hanya dapat diperbarui atau diedit oleh <strong>Admin Sekolah</strong>. Anda tetap dapat melihat, mengekspor Excel, maupun mencetak laporan.
          </span>
        </div>
      )}

      {/* Filter & Excel Import Toolbar (Class View) */}
      {viewMode === 'class' && (
        <div className="no-print space-y-3">
          <div className="flex flex-col gap-3 rounded-2xl border border-teal-200/80 bg-[linear-gradient(180deg,#F2FAF8_0%,#FFFFFF_55%)] p-4 shadow-xs xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Pilih kelas untuk Model 8355"
                value={activeClass}
                onChange={(e) => onClassChange(e.target.value as ClassName)}
                className="h-10 rounded-lg border border-teal-200/90 bg-white px-3 text-sm font-medium text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              >
                {classList.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 sm:flex-initial">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, NIS, NISN, NIK, ayah, ibu, alamat..."
                  className="h-10 w-full rounded-lg border border-teal-200/90 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 sm:w-72"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-slate-600">
                <span>Total: {classStats.total}</span>
                <span aria-hidden="true">·</span>
                <span>L: {classStats.male}</span>
                <span aria-hidden="true">·</span>
                <span>P: {classStats.female}</span>
                {classStats.unset > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700">Belum diisi: {classStats.unset}</span>
                  </>
                )}
              </div>
            </div>

            {onGoToMasterStudents && (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-medium text-teal-700">
                  Otomatis tersinkronisasi dari Data Master Siswa
                </span>
                <button
                  type="button"
                  onClick={onGoToMasterStudents}
                  className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-teal-300 bg-teal-50 px-3.5 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100"
                >
                  <BookOpenCheck className="h-4 w-4" />
                  <span>Buka Data Master Siswa</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Printable Model 8355 Document Sheet */}
      <div className="print-card overflow-hidden rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        {/* Kop Resmi Model 8355 */}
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
              {viewMode === 'class'
                ? `DAFTAR IDENTITAS SISWA (MODEL 8355) — ${activeClass}`
                : 'REKAPITULASI DAFTAR SISWA MODEL 8355 — SELURUH KELAS'}
            </h3>
            <p className="mt-0.5 text-xs font-medium text-slate-600">
              Tahun Pelajaran {settings.academicYear} · Semester {settings.semester}
              {viewMode === 'class' && activeTeacher?.name
                ? ` · Wali Kelas: ${activeTeacher.name}`
                : ''}
              {' · '}Per Tanggal {todayDisplay}
            </p>
          </div>
        </div>

        {viewMode === 'class' ? (
          classStudents.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                <FolderOpen className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                Belum ada siswa terdaftar di {activeClass}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                {isAdmin
                  ? 'Data siswa pada Model 8355 diambil otomatis dari menu Data Master → Siswa dan langsung dikelompokkan sesuai rombel/kelas masing-masing.'
                  : 'Belum ada data siswa yang tersedia untuk kelas ini. Hubungi Admin Sekolah untuk melengkapi data siswa.'}
              </p>
              {onGoToMasterStudents && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onGoToMasterStudents}
                    className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800"
                  >
                    <BookOpenCheck className="h-4 w-4" />
                    <span>Buka Data Master Siswa</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="print-table-wrap overflow-x-auto rounded-lg border border-slate-200">
                <table className="print-table model8355-table w-full min-w-[1380px] border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                    <tr>
                      <th className="w-11 px-2.5 py-3 text-center">No</th>
                      <th className="min-w-[170px] px-3 py-3">Nama</th>
                      <th className="w-24 px-2.5 py-3">NIS</th>
                      <th className="w-28 px-2.5 py-3">Jenis Kelamin</th>
                      <th className="w-28 px-2.5 py-3">NISN</th>
                      <th className="min-w-[120px] px-2.5 py-3">Tempat Lahir</th>
                      <th className="w-36 px-2.5 py-3">
                        <span>Tanggal Lahir</span>
                        <span className="block text-[10px] font-normal text-slate-500">
                          (Tahun-Bulan-Tanggal)
                        </span>
                      </th>
                      <th className="w-36 px-2.5 py-3">NIK</th>
                      <th className="w-24 px-2.5 py-3">Agama</th>
                      <th className="min-w-[160px] px-3 py-3">Alamat</th>
                      <th className="min-w-[140px] px-2.5 py-3">Nama Ayah</th>
                      <th className="min-w-[140px] px-2.5 py-3">Nama Ibu</th>
                      <th className="w-28 px-2.5 py-3">Umur</th>
                      {isAdmin && <th className="no-print w-24 px-3 py-3 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredClassStudents.length === 0 ? (
                      <tr>
                        <td colSpan={isAdmin ? 14 : 13} className="px-4 py-8 text-center text-sm text-slate-500">
                          Tidak ditemukan siswa yang sesuai dengan kata kunci pencarian.
                        </td>
                      </tr>
                    ) : (
                      filteredClassStudents.map((stu, idx) => {
                        const ext = model8355ByStudent[stu.id];
                        const age = ext?.birthDate
                          ? calculateAgeDetail(ext.birthDate, todayIso)
                          : null;
                        return (
                          <tr key={stu.id} className="align-top hover:bg-slate-50/70">
                            <td className="px-2.5 py-2.5 text-center font-mono tabular-nums text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2.5 font-semibold text-slate-900">
                              {stu.name}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums text-slate-700">
                              {stu.nis || '-'}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5 text-slate-700">
                              {formatGenderLabel(ext?.gender)}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums text-slate-700">
                              {stu.nisn || '-'}
                            </td>
                            <td className="px-2.5 py-2.5 text-slate-700">
                              {ext?.birthPlace || '-'}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums text-slate-800">
                              {ext?.birthDate || '-'}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums text-slate-700">
                              {ext?.nik || '-'}
                            </td>
                            <td className="px-2.5 py-2.5 text-slate-700">
                              {ext?.religion || '-'}
                            </td>
                            <td className="px-3 py-2.5 text-slate-700">
                              {ext?.address || '-'}
                            </td>
                            <td className="px-2.5 py-2.5 text-slate-700">
                              {ext?.fatherName || '-'}
                            </td>
                            <td className="px-2.5 py-2.5 text-slate-700">
                              {ext?.motherName || '-'}
                            </td>
                            <td
                              className="whitespace-nowrap px-2.5 py-2.5 font-mono font-medium tabular-nums text-navy-900"
                              title={age ? `${age.label} (per ${todayIso})` : undefined}
                            >
                              {age ? age.shortLabel : '-'}
                            </td>
                            {isAdmin && (
                              <td className="no-print px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(stu)}
                                  className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  <span>Isi / Edit</span>
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-700">
                <span className="font-semibold text-slate-800">
                  Ringkasan Keadaan Siswa {activeClass} · Umur dihitung otomatis per {todayDisplay}
                </span>
                <span className="font-mono tabular-nums">
                  Laki-laki: {classStats.male} · Perempuan: {classStats.female} · Jumlah Total:{' '}
                  {classStats.total} siswa
                </span>
              </div>

              <SignatureBlock
                settings={settings}
                activeClass={activeClass}
                teacher={activeTeacher}
                dateDisplayText={todayDisplay}
                compactBorder
              />
            </>
          )
        ) : (
          <>
            <div className="print-table-wrap overflow-x-auto rounded-lg border border-slate-200">
              <table className="print-table w-full min-w-[720px] border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                  <tr>
                    <th className="w-12 px-4 py-3 text-center">No</th>
                    <th className="w-32 px-4 py-3">Kelas</th>
                    <th className="px-4 py-3">Wali Kelas</th>
                    <th className="w-28 px-3 py-3 text-center">Laki-laki (L)</th>
                    <th className="w-32 px-3 py-3 text-center">Perempuan (P)</th>
                    <th className="w-32 px-3 py-3 text-center">Belum Diisi L/P</th>
                    <th className="w-32 px-4 py-3 text-right">Jumlah Siswa</th>
                    <th className="no-print w-28 px-4 py-3 text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schoolSummaryRows.map((row) => (
                    <tr key={row.className} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 text-center font-mono text-xs tabular-nums text-slate-500">
                        {row.no}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-navy-900">{row.className}</td>
                      <td className="px-4 py-2.5 text-slate-700">{row.teacherName}</td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-800">
                        {row.male}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-800">
                        {row.female}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-500">
                        {row.unset}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-navy-900">
                        {row.total}
                      </td>
                      <td className="no-print px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onClassChange(row.className);
                            setViewMode('class');
                          }}
                          className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-navy-800 hover:bg-slate-50"
                        >
                          Buka
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                  <tr>
                    <td colSpan={3} className="px-4 py-3 text-right text-xs uppercase tracking-wide">
                      Total Seluruh Sekolah
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums">
                      {grandTotals.male}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums">
                      {grandTotals.female}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-600">
                      {grandTotals.unset}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-navy-900">
                      {grandTotals.total}
                    </td>
                    <td className="no-print" />
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="print-only signature-block mt-8 flex justify-end">
              <div className="w-64 text-center text-xs text-slate-900">
                <p>
                  {settings.city}, {todayDisplay}
                </p>
                <p className="mt-0.5 font-semibold">Kepala Sekolah,</p>
                <PrincipalSignatureImage settings={settings} align="center" />
                <p className="font-bold underline">
                  {settings.principalName || '_________________________'}
                </p>
                <p>NIP. {settings.principalNip || '-'}</p>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Edit Extended Model 8355 Data Modal */}
      {editingStudent && isAdmin && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-navy-900">
                  Lengkapi Data Model 8355
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {editingStudent.name} · {editingStudent.className} · NIS {editingStudent.nis} · NISN {editingStudent.nisn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="m8355-gender" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Jenis Kelamin
                  </label>
                  <select
                    id="m8355-gender"
                    value={gender}
                    onChange={(e) => setGender(e.target.value as '' | 'L' | 'P')}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  >
                    <option value="">-- Pilih Jenis Kelamin --</option>
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="m8355-nik" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    NIK
                  </label>
                  <input
                    id="m8355-nik"
                    type="text"
                    inputMode="numeric"
                    maxLength={25}
                    value={nik}
                    onChange={(e) => setNik(e.target.value)}
                    placeholder="Nomor Induk Kependudukan (16 digit)"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="m8355-birthplace" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Tempat Lahir
                  </label>
                  <input
                    id="m8355-birthplace"
                    type="text"
                    maxLength={100}
                    value={birthPlace}
                    onChange={(e) => setBirthPlace(e.target.value)}
                    placeholder="Contoh: Manado"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>

                <div>
                  <label htmlFor="m8355-birthdate" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Tanggal Lahir (Tahun-Bulan-Tanggal)
                  </label>
                  <input
                    id="m8355-birthdate"
                    type="date"
                    max={todayIso}
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                    {birthDate ? `Format: ${birthDate}` : 'Format tersimpan: YYYY-MM-DD'}
                    {modalCalculatedAge ? ` · Umur: ${modalCalculatedAge.label}` : ''}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="m8355-religion" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Agama
                  </label>
                  <select
                    id="m8355-religion"
                    value={religion}
                    onChange={(e) => setReligion(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  >
                    <option value="">-- Pilih Agama --</option>
                    {religion.trim() &&
                      !(RELIGION_OPTIONS as readonly string[]).includes(religion.trim()) && (
                        <option value={religion.trim()}>{religion.trim()}</option>
                      )}
                    {RELIGION_OPTIONS.map((rel) => (
                      <option key={rel} value={rel}>
                        {rel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="m8355-status" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Keterangan Status Siswa
                  </label>
                  <input
                    id="m8355-status"
                    type="text"
                    maxLength={120}
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder="Contoh: Aktif"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="m8355-father" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Nama Ayah
                  </label>
                  <input
                    id="m8355-father"
                    type="text"
                    maxLength={120}
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    placeholder="Nama lengkap ayah kandung"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>

                <div>
                  <label htmlFor="m8355-mother" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Nama Ibu
                  </label>
                  <input
                    id="m8355-mother"
                    type="text"
                    maxLength={120}
                    value={motherName}
                    onChange={(e) => setMotherName(e.target.value)}
                    placeholder="Nama lengkap ibu kandung"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
              </div>

              {legacyParentHint && (
                <p className="text-xs text-slate-500">
                  Catatan orang tua/wali sebelumnya: <span className="font-medium text-slate-700">{legacyParentHint}</span>
                </p>
              )}

              <div>
                <label htmlFor="m8355-address" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Alamat
                </label>
                <textarea
                  id="m8355-address"
                  rows={2}
                  maxLength={250}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Alamat lengkap tempat tinggal siswa..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Data 8355'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
