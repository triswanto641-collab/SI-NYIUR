import React, { useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  FileDown,
  FileSpreadsheet,
  Pencil,
  Plus,
  Printer,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  createTeacherInFirestore,
  deleteTeacherInFirestore,
  ensureClassInSchoolSettings,
  importTeachersBatch,
  renameClassInFirestore,
  updateTeacherInFirestore,
} from '../services/firestoreService';
import {
  CLASS_LIST,
  formatIndonesianDate,
  getLocalDateISO,
  normalizeClassLabel,
  type ClassName,
  type SchoolSettings,
  type TeacherItem,
} from '../types';
import { parseTeacherExcelBuffer } from '../utils/excelTeacherParser';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { usePrint } from './PrintProvider';
import { useToast } from './Toast';

interface MasterPtkViewProps {
  teachersList: TeacherItem[];
  availableClasses?: ClassName[];
  hasExistingSettings?: boolean;
  settings: SchoolSettings;
  isAdmin: boolean;
  uid: string;
}

const PTK_POSITION_OPTIONS = [
  'Kepala Sekolah',
  'Guru Kelas',
  'Guru Mata Pelajaran',
  'Guru Pendidikan Agama Islam',
  'Guru PJOK',
  'Guru Bahasa Inggris',
  'Staf Tata Usaha (TU)',
  'Operator Sekolah',
  'Pustakawan',
  'Penjaga / Tenaga Kebersihan',
  'Operator / Tenaga Kependidikan',
] as const;

function isTendikPosition(position: string): boolean {
  const lower = position.trim().toLowerCase();
  return (
    lower.includes('tata usaha') ||
    lower.includes('tu') ||
    lower.includes('operator') ||
    lower.includes('tendik') ||
    lower.includes('tenaga kependidikan') ||
    lower.includes('pustakawan') ||
    lower.includes('penjaga') ||
    lower.includes('kebersihan') ||
    lower.includes('satpam') ||
    lower.includes('staf')
  );
}

export const MasterPtkView: React.FC<MasterPtkViewProps> = ({
  teachersList,
  availableClasses,
  hasExistingSettings = false,
  settings,
  isAdmin,
  uid,
}) => {
  const classList = useMemo(
    () => (availableClasses && availableClasses.length > 0 ? availableClasses : [...CLASS_LIST]),
    [availableClasses]
  );
  const { showToast } = useToast();
  const { printDocument } = usePrint();
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'GURU' | 'TENDIK'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [importing, setImporting] = useState(false);

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [nipInput, setNipInput] = useState('');
  const [positionInput, setPositionInput] = useState<string>('Guru Kelas');
  const [subjectInput, setSubjectInput] = useState('');
  const [assignedClassInput, setAssignedClassInput] = useState<ClassName | ''>('');
  const [originalAssignedClass, setOriginalAssignedClass] = useState<ClassName | ''>('');
  const [cascadeRename, setCascadeRename] = useState(true);
  const [activeInput, setActiveInput] = useState(true);
  const [saving, setSaving] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const stats = useMemo(() => {
    let guruCount = 0;
    let tendikCount = 0;
    let activeCount = 0;
    teachersList.forEach((item) => {
      if (isTendikPosition(item.position)) {
        tendikCount++;
      } else {
        guruCount++;
      }
      if (item.isActive) activeCount++;
    });
    return {
      total: teachersList.length,
      guruCount,
      tendikCount,
      activeCount,
    };
  }, [teachersList]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teachersList.filter((item) => {
      if (categoryFilter === 'GURU' && isTendikPosition(item.position)) return false;
      if (categoryFilter === 'TENDIK' && !isTendikPosition(item.position)) return false;
      if (statusFilter === 'ACTIVE' && !item.isActive) return false;
      if (statusFilter === 'INACTIVE' && item.isActive) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.nip.toLowerCase().includes(q) ||
        item.position.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.assignedClass.toLowerCase().includes(q)
      );
    });
  }, [teachersList, searchQuery, categoryFilter, statusFilter]);

  const openAddModal = () => {
    if (!isAdmin) return;
    setEditingId(null);
    setNameInput('');
    setNipInput('');
    setPositionInput('Guru Kelas');
    setSubjectInput('');
    setAssignedClassInput('');
    setOriginalAssignedClass('');
    setCascadeRename(true);
    setActiveInput(true);
    setModalOpen(true);
  };

  const openEditModal = (item: TeacherItem) => {
    if (!isAdmin) return;
    setEditingId(item.id);
    setNameInput(item.name);
    setNipInput(item.nip);
    setPositionInput(item.position || 'Guru Kelas');
    setSubjectInput(item.subject);
    setAssignedClassInput(item.assignedClass);
    setOriginalAssignedClass(item.assignedClass);
    setCascadeRename(true);
    setActiveInput(item.isActive);
    setModalOpen(true);
  };

  const handleSavePtk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const cleanName = nameInput.trim();
    if (!cleanName) {
      showToast('Nama lengkap PTK wajib diisi.', 'error');
      return;
    }
    const cleanAssignedClass = normalizeClassLabel(assignedClassInput);
    const oldCleanClass = normalizeClassLabel(originalAssignedClass);
    const shouldCascadeRename = Boolean(
      editingId &&
        cascadeRename &&
        oldCleanClass &&
        cleanAssignedClass &&
        oldCleanClass !== cleanAssignedClass
    );
    const isNewCustomClass = Boolean(
      cleanAssignedClass &&
        !classList.some((c) => c.toLowerCase() === cleanAssignedClass.toLowerCase())
    );

    setSaving(true);
    try {
      if (editingId) {
        await updateTeacherInFirestore({
          teacherId: editingId,
          name: cleanName,
          nip: nipInput.trim(),
          position: positionInput.trim() || 'Guru Kelas',
          subject: subjectInput.trim(),
          assignedClass: cleanAssignedClass,
          isActive: activeInput,
          uid,
        });
        if (shouldCascadeRename) {
          const res = await renameClassInFirestore({
            oldClassName: oldCleanClass,
            newClassName: cleanAssignedClass,
            currentClassList: classList,
            settings,
            hasExistingSettings,
            uid,
          });
          showToast(
            `Data PTK "${cleanName}" diperbarui & kelas "${oldCleanClass}" → "${cleanAssignedClass}" disinkronkan (${res.updatedDocs} data terkait).`,
            'success'
          );
        } else {
          if (isNewCustomClass) {
            await ensureClassInSchoolSettings({
              className: cleanAssignedClass,
              currentClassList: classList,
              settings,
              hasExistingSettings,
              uid,
            });
          }
          showToast(`Data PTK "${cleanName}" berhasil diperbarui.`, 'success');
        }
      } else {
        await createTeacherInFirestore({
          name: cleanName,
          nip: nipInput.trim(),
          position: positionInput.trim() || 'Guru Kelas',
          subject: subjectInput.trim(),
          assignedClass: cleanAssignedClass,
          isActive: activeInput,
          uid,
        });
        if (isNewCustomClass) {
          await ensureClassInSchoolSettings({
            className: cleanAssignedClass,
            currentClassList: classList,
            settings,
            hasExistingSettings,
            uid,
          });
        }
        showToast(`PTK "${cleanName}" berhasil ditambahkan ke database.`, 'success');
      }
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan data PTK.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePtk = (item: TeacherItem) => {
    if (!isAdmin) return;
    setConfirmState({
      open: true,
      title: 'Hapus Data PTK',
      message: (
        <>
          Hapus data PTK <strong>{item.name}</strong> ({item.position || 'Guru'}) dari database
          sekolah?
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus',
          variant: 'danger',
          onClick: async () => {
            try {
              await deleteTeacherInFirestore(item.id);
              showToast(`Data PTK "${item.name}" berhasil dihapus.`, 'success');
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Gagal menghapus data PTK.', 'error');
            }
          },
        },
      ],
    });
  };

  const handleDownloadTemplate = () => {
    const aoa = [
      ['DATABASE PENDIDIK & TENAGA KEPENDIDIKAN (PTK)'],
      [`${settings.schoolName} - Tahun Pelajaran ${settings.academicYear}`],
      [],
      ['No', 'Nama Lengkap', 'NIP / NUPTK', 'Jabatan / Jenis PTK', 'Mapel / Bidang Tugas', 'Rombel Tugas', 'Status'],
      [1, 'Contoh: Ahmad Fauzi, S.Pd.', '198501012010011001', 'Guru Kelas', 'Tematik', 'Kelas 1 A', 'Aktif'],
      [2, 'Contoh: Siti Aminah, S.Pd.I.', '198805122014022003', 'Guru Pendidikan Agama Islam', 'Pendidikan Agama Islam', 'Lintas Kelas', 'Aktif'],
      [3, 'Contoh: Budi Santoso, S.Kom.', '199203152019031002', 'Operator Sekolah', 'Administrasi & Dapodik', 'Lintas Kelas', 'Aktif'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 30 },
      { wch: 24 },
      { wch: 28 },
      { wch: 24 },
      { wch: 16 },
      { wch: 12 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template PTK');
    XLSX.writeFile(wb, 'Template_Database_PTK.xlsx');
    showToast('Template Excel PTK berhasil diunduh.', 'success');
  };

  const handleExportExcel = () => {
    if (filteredList.length === 0) {
      showToast('Tidak ada data PTK untuk diekspor.', 'error');
      return;
    }
    const aoa: (string | number)[][] = [
      ['DATABASE PENDIDIK & TENAGA KEPENDIDIKAN (PTK)'],
      [`${settings.schoolName} — TA ${settings.academicYear} (Semester ${settings.semester})`],
      [],
      ['No', 'Nama Lengkap', 'NIP / NUPTK', 'Jabatan / Jenis PTK', 'Mapel / Bidang Tugas', 'Rombel Tugas', 'Status'],
      ...filteredList.map((item, idx) => [
        idx + 1,
        item.name,
        item.nip || '-',
        item.position || 'Guru Kelas',
        item.subject || '-',
        item.assignedClass || 'Lintas Kelas / Non-Rombel',
        item.isActive ? 'Aktif' : 'Nonaktif',
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 30 },
      { wch: 24 },
      { wch: 28 },
      { wch: 24 },
      { wch: 24 },
      { wch: 12 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Data PTK');
    XLSX.writeFile(wb, `Database_PTK_${settings.schoolName.replace(/\s+/g, '_')}.xlsx`);
    showToast(`Berhasil mengekspor ${filteredList.length} data PTK ke Excel.`, 'success');
  };

  const handleImportExcelFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isAdmin) return;

    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const buffer = ev.target?.result;
        if (!(buffer instanceof ArrayBuffer)) {
          throw new Error('File Excel gagal dibaca.');
        }
        const { rows } = parseTeacherExcelBuffer(buffer, file.name);
        if (rows.length === 0) {
          throw new Error('Tidak ada baris data PTK yang ditemukan.');
        }

        const executeImport = async (mode: 'append' | 'replace') => {
          setImporting(true);
          try {
            const res = await importTeachersBatch({
              rows,
              mode,
              existingTeachers: teachersList,
              uid,
            });
            const uniqueNewClasses = Array.from(
              new Set(
                rows
                  .map((r) => normalizeClassLabel(r.assignedClass))
                  .filter(
                    (c) =>
                      Boolean(c) &&
                      !classList.some((existing) => existing.toLowerCase() === c.toLowerCase())
                  )
              )
            );
            for (const customCls of uniqueNewClasses) {
              await ensureClassInSchoolSettings({
                className: customCls,
                currentClassList: classList,
                settings,
                hasExistingSettings,
                uid,
              });
            }
            showToast(
              `Impor PTK selesai: ${res.createdCount} ditambah, ${res.updatedCount} diperbarui.`,
              'success'
            );
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Gagal mengimpor data PTK.', 'error');
          } finally {
            setImporting(false);
          }
        };

        if (teachersList.length === 0) {
          await executeImport('append');
          return;
        }

        setConfirmState({
          open: true,
          title: 'Impor Data PTK dari Excel',
          message: (
            <>
              Ditemukan <strong>{rows.length} data PTK</strong> dari file{' '}
              <strong>{file.name}</strong>. Saat ini sudah ada{' '}
              <strong>{teachersList.length} PTK</strong> tersimpan. Pilih metode impor:
            </>
          ),
          buttons: [
            { label: 'Batal', variant: 'secondary' },
            {
              label: 'Tambahkan / Perbarui',
              variant: 'primary',
              onClick: () => executeImport('append'),
            },
            {
              label: 'Ganti Semua Data PTK',
              variant: 'danger',
              onClick: () => executeImport('replace'),
            },
          ],
        });
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Gagal membaca file Excel PTK.',
          'error'
        );
      }
    };
    reader.readAsArrayBuffer(file);
  };

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <div className="no-print overflow-hidden rounded-2xl border border-indigo-200/80 bg-white shadow-xs">
        <div className="relative bg-[linear-gradient(132deg,#141C44_0%,#1E3A8A_55%,#3730A3_100%)] p-5 text-white">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white">
                  <Briefcase className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-bold tracking-tight text-white">
                    Data Master PTK (Pendidik &amp; Tenaga Kependidikan)
                  </h2>
                  <p className="text-xs text-indigo-100/90">
                    Database terpadu guru, kepala sekolah, operator, tata usaha, dan staf {settings.schoolName}.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={openAddModal}
                    className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-white px-3.5 text-sm font-semibold text-indigo-950 shadow-xs transition-colors hover:bg-indigo-50"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Tambah PTK</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    <FileDown className="h-4 w-4" />
                    <span>Template Excel</span>
                  </button>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => excelInputRef.current?.click()}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-50"
                  >
                    <Upload className="h-4 w-4" />
                    <span>{importing ? 'Mengimpor...' : 'Impor Excel'}</span>
                  </button>
                  <input
                    ref={excelInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleImportExcelFile}
                    className="hidden"
                  />
                </>
              )}
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-300/40 bg-emerald-400/20 px-3 text-xs font-semibold text-emerald-50 transition-colors hover:bg-emerald-400/30"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>Ekspor Excel</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  printDocument({
                    title: `Daftar PTK - ${settings.schoolName}`,
                    orientation: 'landscape',
                  })
                }
                className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <Printer className="h-4 w-4" />
                <span>Cetak</span>
              </button>
            </div>
          </div>
        </div>

        <div className="bg-[linear-gradient(180deg,#F5F7FF_0%,#FFFFFF_55%)] p-5">
          {!isAdmin && (
            <div className="mb-4 flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Mode Lihat Saja: Penambahan, pengubahan, dan penghapusan data PTK hanya dapat dilakukan oleh Admin Sekolah.
              </span>
            </div>
          )}

          {/* Summary Metrics */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3.5 py-2.5">
              <p className="text-xs font-medium text-indigo-800">Total PTK</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums text-indigo-950">{stats.total}</p>
            </div>
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 px-3.5 py-2.5">
              <p className="text-xs font-medium text-sky-800">Pendidik (Guru &amp; KS)</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums text-sky-950">{stats.guruCount}</p>
            </div>
            <div className="rounded-xl border border-violet-200/80 bg-violet-50/70 px-3.5 py-2.5">
              <p className="text-xs font-medium text-violet-800">Tendik (TU / Staf)</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums text-violet-950">{stats.tendikCount}</p>
            </div>
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5">
              <p className="text-xs font-medium text-emerald-700">Status Aktif</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums text-emerald-900">{stats.activeCount}</p>
            </div>
          </div>

          {/* Search & Filter Row */}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-indigo-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama PTK, NIP/NUPTK, jabatan, atau bidang tugas..."
                className="h-10 w-full rounded-lg border border-indigo-200/80 bg-white pr-3 pl-9 text-sm text-slate-800 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | 'GURU' | 'TENDIK')}
              className="h-10 rounded-lg border border-indigo-200/80 bg-white px-3 text-sm text-slate-700 outline-none focus:border-indigo-600"
            >
              <option value="ALL">Semua Kategori PTK</option>
              <option value="GURU">Pendidik (Guru &amp; KS)</option>
              <option value="TENDIK">Tenaga Kependidikan (Staf/TU)</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
              className="h-10 rounded-lg border border-indigo-200/80 bg-white px-3 text-sm text-slate-700 outline-none focus:border-indigo-600"
            >
              <option value="ALL">Semua Status</option>
              <option value="ACTIVE">Aktif</option>
              <option value="INACTIVE">Nonaktif</option>
            </select>
          </div>
        </div>
      </div>

      {/* Printable & Interactive Table Area */}
      <div id="ptk-print-area" className="rounded-2xl border border-indigo-200/75 bg-white p-5 shadow-xs">
        {/* Print-Only Header */}
        <div className="hidden print:mb-4 print:flex print:items-center print:gap-4 print:border-b-2 print:border-slate-800 print:pb-3">
          <img src={getSchoolLogoSrc(settings)} alt="Logo Sekolah" className="h-14 w-14 object-contain" />
          <div>
            <h2 className="text-base font-bold uppercase text-slate-900">
              DAFTAR PENDIDIK DAN TENAGA KEPENDIDIKAN (PTK)
            </h2>
            <p className="text-xs font-semibold text-slate-700">
              {settings.schoolName} — {settings.schoolAddress}
            </p>
            <p className="text-xs text-slate-600">
              Tahun Pelajaran {settings.academicYear} · Semester {settings.semester}
            </p>
          </div>
        </div>

        <div className="no-print mb-3 flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-slate-500">
            Menampilkan <span className="font-semibold tabular-nums text-indigo-950">{filteredList.length}</span> dari{' '}
            <span className="font-semibold tabular-nums text-indigo-950">{teachersList.length}</span> data PTK
          </p>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
            Terhubung otomatis ke Buku Induk, Absensi, Kasus, Perpustakaan &amp; Akun Guru
          </span>
        </div>

        {filteredList.length === 0 ? (
          <div className="rounded-lg border border-dashed border-indigo-200 py-12 text-center">
            <Users className="mx-auto h-9 w-9 text-indigo-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              {teachersList.length === 0
                ? 'Belum ada data PTK tersimpan'
                : 'Tidak ada data PTK yang sesuai pencarian/filter'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {teachersList.length === 0 && isAdmin
                ? 'Klik "Tambah PTK" atau "Impor Excel" untuk mulai mengisi database Guru & Staf.'
                : 'Coba ubah kata kunci pencarian atau filter kategori/status.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-indigo-200/80 bg-indigo-50/75 text-xs font-semibold text-indigo-950">
                  <th className="w-12 px-3 py-2.5 text-center">No</th>
                  <th className="px-3 py-2.5">Nama Lengkap &amp; Gelar</th>
                  <th className="px-3 py-2.5">NIP / NUPTK</th>
                  <th className="px-3 py-2.5">Jabatan / Jenis PTK</th>
                  <th className="px-3 py-2.5">Mapel / Bidang Tugas</th>
                  <th className="px-3 py-2.5">Rombel Tugas</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                  {isAdmin && <th className="no-print w-24 px-3 py-2.5 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredList.map((item, idx) => (
                  <tr key={item.id} className="hover:bg-indigo-50/35">
                    <td className="px-3 py-2.5 text-center font-mono text-xs tabular-nums text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{item.name}</td>
                    <td className="px-3 py-2.5 font-mono text-xs tabular-nums text-slate-600">
                      {item.nip || '-'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{item.position || 'Guru Kelas'}</td>
                    <td className="px-3 py-2.5 text-slate-600">{item.subject || '-'}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {item.assignedClass || 'Lintas Kelas'}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`text-xs font-semibold ${
                          item.isActive ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {item.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="no-print px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Edit PTK"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-navy-900"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePtk(item)}
                            title="Hapus PTK"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 transition-colors hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="print-only mt-8 hidden justify-end print:flex">
          <div className="min-w-[240px] text-sm text-slate-800">
            <p>
              {settings.city || 'Tempat'}, {formatIndonesianDate(getLocalDateISO())}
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
      </div>

      {/* Add / Edit PTK Modal */}
      {modalOpen && isAdmin && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-base font-bold text-navy-900">
                {editingId ? 'Edit Data PTK' : 'Tambah Data PTK Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSavePtk} className="space-y-4 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Lengkap &amp; Gelar <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Contoh: Ahmad Fauzi, S.Pd."
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-navy-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    NIP / NUPTK
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={nipInput}
                    onChange={(e) => setNipInput(e.target.value)}
                    placeholder="Opsional"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 outline-none focus:border-navy-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Jabatan / Jenis PTK
                  </label>
                  <select
                    value={
                      (PTK_POSITION_OPTIONS as readonly string[]).includes(positionInput)
                        ? positionInput
                        : 'CUSTOM'
                    }
                    onChange={(e) => {
                      if (e.target.value !== 'CUSTOM') setPositionInput(e.target.value);
                    }}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-navy-900"
                  >
                    {PTK_POSITION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                    {!(PTK_POSITION_OPTIONS as readonly string[]).includes(positionInput) && (
                      <option value="CUSTOM">{positionInput}</option>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Mapel / Bidang Tugas
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={subjectInput}
                    onChange={(e) => setSubjectInput(e.target.value)}
                    placeholder="Contoh: Tematik / Operator Dapodik"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-navy-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Rombel Tugas
                  </label>
                  <div className="space-y-2">
                    <select
                      aria-label="Pilih Rombel Tugas cepat"
                      value={
                        assignedClassInput === ''
                          ? ''
                          : classList.includes(assignedClassInput)
                          ? assignedClassInput
                          : '__MANUAL__'
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__MANUAL__') {
                          if (!assignedClassInput) setAssignedClassInput('');
                        } else {
                          setAssignedClassInput(val as ClassName | '');
                        }
                      }}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-navy-900"
                    >
                      <option value="">Lintas Kelas / Non-Rombel</option>
                      {classList.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                      {assignedClassInput !== '' && !classList.includes(assignedClassInput) && (
                        <option value="__MANUAL__">Custom: {assignedClassInput}</option>
                      )}
                    </select>
                    <input
                      type="text"
                      maxLength={40}
                      value={assignedClassInput}
                      onChange={(e) => setAssignedClassInput(e.target.value)}
                      placeholder="Atau ketik / ubah nama kelas manual (misal: Kelas 1 C)"
                      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-navy-900"
                    />
                  </div>
                </div>
              </div>

              {editingId &&
                normalizeClassLabel(originalAssignedClass) &&
                normalizeClassLabel(assignedClassInput) &&
                normalizeClassLabel(assignedClassInput) !==
                  normalizeClassLabel(originalAssignedClass) && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50/80 px-3 py-2.5 text-xs text-sky-950">
                    <input
                      type="checkbox"
                      checked={cascadeRename}
                      onChange={(e) => setCascadeRename(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-sky-400 text-navy-900"
                    />
                    <span>
                      Sinkronkan perubahan nama kelas{' '}
                      <strong>{normalizeClassLabel(originalAssignedClass)}</strong> →{' '}
                      <strong>{normalizeClassLabel(assignedClassInput)}</strong> ke Buku Induk Siswa,
                      Administrasi Kelas, Absensi, Buku Kasus, Perpustakaan, Jadwal &amp; Akun Guru
                    </span>
                  </label>
                )}

              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={activeInput}
                  onChange={(e) => setActiveInput(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-navy-900"
                />
                <span>Status PTK Aktif (ditampilkan di daftar Guru Piket &amp; Pilihan Aktif)</span>
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan PTK'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
