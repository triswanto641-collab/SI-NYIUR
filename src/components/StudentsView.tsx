import React, { useMemo, useState } from 'react';
import {
  BookOpenCheck,
  FolderOpen,
  Info,
  Pencil,
  Printer,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  clearClassStudentsAndAttendance,
  createStudentInFirestore,
  deleteStudentAndAttendance,
  importStudentsBatch,
  updateStudentInFirestore,
} from '../services/firestoreService';
import {
  calculateAgeDetail,
  DEFAULT_SCHOOL_SETTINGS,
  formatIndonesianDate,
  getLocalDateISO,
  type ClassName,
  type HomeroomTeacher,
  type Model8355Entry,
  type SchoolSettings,
  type Student,
} from '../types';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { usePrint } from './PrintProvider';
import { SignatureBlock } from './SignatureBlock';
import { useToast } from './Toast';

interface StudentsViewProps {
  activeClass: ClassName;
  students: Student[];
  model8355ByStudent?: Record<string, Model8355Entry>;
  settings?: SchoolSettings;
  teacher?: HomeroomTeacher;
  uid: string;
  onGoToMasterStudents?: () => void;
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  activeClass,
  students,
  model8355ByStudent = {},
  settings = DEFAULT_SCHOOL_SETTINGS,
  teacher,
  uid,
  onGoToMasterStudents,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();
  const [searchQuery, setSearchQuery] = useState('');
  const [busy, setBusy] = useState(false);

  // Add / Edit Student Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [nis, setNis] = useState('');
  const [nisn, setNisn] = useState('');
  const [name, setName] = useState('');

  // Confirm Modal
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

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

  const openAddModal = () => {
    setEditingStudent(null);
    setNis('');
    setNisn('');
    setName('');
    setModalOpen(true);
  };

  const openEditModal = (stu: Student) => {
    setEditingStudent(stu);
    setNis(stu.nis);
    setNisn(stu.nisn);
    setName(stu.name);
    setModalOpen(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNis = nis.trim();
    const cleanNisn = nisn.trim();
    const cleanName = name.trim();
    if (!cleanNis || !cleanNisn || !cleanName) {
      showToast('NIS, NISN, dan Nama Siswa wajib diisi.', 'error');
      return;
    }

    setBusy(true);
    try {
      if (editingStudent) {
        await updateStudentInFirestore({
          studentId: editingStudent.id,
          className: activeClass,
          nis: cleanNis,
          nisn: cleanNisn,
          name: cleanName,
          orderIndex: editingStudent.orderIndex,
          uid,
        });
        showToast(`Data siswa "${cleanName}" berhasil diperbarui di Cloud.`, 'success');
      } else {
        const nextOrder = students.reduce((max, s) => Math.max(max, s.orderIndex + 1), 0);
        await createStudentInFirestore({
          className: activeClass,
          nis: cleanNis,
          nisn: cleanNisn,
          name: cleanName,
          orderIndex: nextOrder,
          uid,
        });
        showToast(`Siswa "${cleanName}" ditambahkan ke ${activeClass}.`, 'success');
      }
      setModalOpen(false);
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menyimpan data siswa: ${err.message}` : 'Gagal menyimpan data siswa.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteStudent = (stu: Student) => {
    setConfirmState({
      open: true,
      title: 'Hapus Data Siswa',
      message: (
        <>
          Anda yakin ingin menghapus <strong>{stu.name}</strong> (NIS: {stu.nis}) dari{' '}
          <strong>{activeClass}</strong>? Riwayat absensi siswa ini juga akan dihapus.
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus',
          variant: 'danger',
          onClick: async () => {
            setBusy(true);
            try {
              await deleteStudentAndAttendance(stu.id);
              showToast(`Siswa "${stu.name}" berhasil dihapus.`, 'success');
            } catch (err) {
              showToast(
                err instanceof Error ? `Gagal menghapus siswa: ${err.message}` : 'Gagal menghapus data siswa.',
                'error'
              );
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    });
  };

  const handleClearClass = () => {
    if (students.length === 0) {
      showToast(`Daftar siswa di ${activeClass} sudah kosong.`, 'info');
      return;
    }

    setConfirmState({
      open: true,
      title: `Hapus Semua Siswa di ${activeClass}`,
      message: (
        <>
          Tindakan ini akan menghapus <strong>{students.length} siswa</strong> beserta catatan absensi harian pada{' '}
          <strong>{activeClass}</strong> di Cloud Firestore.
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Hapus Semua',
          variant: 'danger',
          onClick: async () => {
            setBusy(true);
            try {
              await clearClassStudentsAndAttendance(activeClass, students);
              showToast(`Seluruh data siswa di ${activeClass} berhasil dikosongkan.`, 'success');
            } catch (err) {
              showToast(
                err instanceof Error ? `Gagal mengosongkan kelas: ${err.message}` : 'Gagal menghapus siswa di kelas.',
                'error'
              );
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    });
  };

  const handleSeedSamples = async () => {
    setBusy(true);
    try {
      const sample = [
        { nis: '2026001', nisn: '0154829101', name: 'Aisyah Putri Rahmawati' },
        { nis: '2026002', nisn: '0154829102', name: 'Bagas Pratama Putra' },
        { nis: '2026003', nisn: '0154829103', name: 'Citra Dewi Lestari' },
        { nis: '2026004', nisn: '0154829104', name: 'Dimas Aditya Saputra' },
        { nis: '2026005', nisn: '0154829105', name: 'Eka Nurul Hidayah' },
      ];
      await importStudentsBatch({
        className: activeClass,
        rows: sample,
        mode: 'append',
        existingClassStudents: students,
        uid,
      });
      showToast(`5 siswa contoh berhasil ditambahkan ke ${activeClass}.`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menambahkan siswa contoh: ${err.message}` : 'Gagal menambahkan siswa contoh.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-6">
      {/* Print-Only Official School Header */}
      <div className="print-only mb-4 border-b-2 border-slate-900 pb-3">
        <div className="flex items-center justify-center gap-4 text-center">
          <img
            src={getSchoolLogoSrc(settings)}
            alt="Logo Resmi Sekolah"
            className="h-14 w-14 shrink-0 object-contain"
          />
          <div>
            <h2 className="text-base font-bold uppercase tracking-wide text-slate-900">
              {settings.schoolName || 'SEKOLAH DASAR'}
            </h2>
            <p className="text-xs text-slate-700">{settings.schoolAddress}</p>
            <p className="mt-1.5 text-sm font-bold uppercase text-slate-900">
              DAFTAR DATA SISWA — {activeClass}
            </p>
            <p className="text-xs text-slate-700">
              Tahun Pelajaran {settings.academicYear} · Semester {settings.semester}
              {teacher?.name ? ` · Wali Kelas: ${teacher.name}` : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="no-print flex flex-col gap-4 rounded-2xl border border-sky-200/80 bg-[linear-gradient(180deg,#F0F7FF_0%,#FFFFFF_55%)] p-4 shadow-xs sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari NIS, NISN, atau nama siswa..."
              className="h-10 w-full rounded-lg border border-sky-200/90 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15 sm:w-72"
            />
          </div>
          <span className="text-xs font-semibold tabular-nums text-sky-900">
            {students.length} siswa terdaftar di {activeClass}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onGoToMasterStudents && (
            <button
              type="button"
              onClick={onGoToMasterStudents}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 text-sm font-semibold text-indigo-900 transition-colors hover:bg-indigo-100"
            >
              <BookOpenCheck className="h-4 w-4" />
              <span>Buka Data Master Siswa</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={openAddModal}
            className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-sky-800 disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" />
            <span>Tambah Siswa</span>
          </button>
          <button
            type="button"
            onClick={() =>
              printDocument({
                title: `Data_Siswa_${activeClass}`,
                orientation: 'landscape',
              })
            }
            className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-sky-200/90 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-sky-50"
          >
            <Printer className="h-4 w-4 text-sky-700" />
            <span>Cetak</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleClearClass}
            className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-60"
          >
            <Trash2 className="h-4 w-4" />
            <span>Hapus Semua Siswa di Kelas Ini</span>
          </button>
        </div>
      </div>

      {/* Auto-Sync Notice */}
      <div className="no-print rounded-xl border border-sky-200 bg-sky-50/75 px-5 py-3.5 text-xs text-sky-950">
        <div className="flex flex-wrap items-center gap-2">
          <Info className="h-4 w-4 shrink-0 text-sky-700" />
          <span>
            Seluruh daftar siswa pada rombel ini terhubung dan diambil otomatis dari{' '}
            <strong className="text-sky-900">Data Master → Siswa (Buku Induk Siswa)</strong> serta
            tersinkronisasi ke Absensi &amp; Buku Kasus Siswa.
          </span>
        </div>
      </div>

      {/* Students Table */}
      <div className="print-card overflow-hidden rounded-2xl border border-sky-200/80 bg-white shadow-xs">
        {students.length > 0 ? (
          <div className="print-table-wrap overflow-x-auto">
            <table className="print-table w-full min-w-[780px] border-collapse text-left text-sm">
              <thead className="border-b border-sky-200/80 bg-sky-50/80 text-xs font-semibold text-sky-950">
                <tr>
                  <th className="w-14 px-4 py-3 text-center">No</th>
                  <th className="w-28 px-4 py-3">NIS</th>
                  <th className="w-32 px-4 py-3">NISN</th>
                  <th className="px-4 py-3">Nama Lengkap Siswa</th>
                  <th className="w-16 px-3 py-3 text-center">L/P</th>
                  <th className="w-48 px-4 py-3">TTL / Umur (Model 8355)</th>
                  <th className="no-print w-40 px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                      Tidak ditemukan siswa dengan kata kunci &ldquo;<strong>{searchQuery}</strong>&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((stu, idx) => {
                    const ext = model8355ByStudent[stu.id];
                    const age = ext?.birthDate
                      ? calculateAgeDetail(ext.birthDate, getLocalDateISO())
                      : null;
                    const ttlText = [ext?.birthPlace, ext?.birthDate].filter(Boolean).join(', ');
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-center font-mono text-xs tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700">{stu.nis}</td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700">{stu.nisn}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{stu.name}</td>
                        <td className="px-3 py-3 text-center font-mono text-xs font-semibold text-slate-700">
                          {ext?.gender || '-'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {ttlText || age ? (
                            <div>
                              <span className="font-mono tabular-nums">{ttlText || '-'}</span>
                              {age && (
                                <span className="block font-mono text-[11px] tabular-nums text-navy-800">
                                  {age.shortLabel}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="no-print px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(stu)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(stu)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Hapus</span>
                            </button>
                          </div>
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
              <FolderOpen className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-slate-900">Daftar siswa masih kosong</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              Data siswa di setiap rombel diambil otomatis dari menu Data Master → Siswa, atau Anda dapat menambahkan siswa secara manual.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {onGoToMasterStudents && (
                <button
                  type="button"
                  onClick={onGoToMasterStudents}
                  className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800"
                >
                  <BookOpenCheck className="h-4 w-4" />
                  <span>Kelola di Data Master Siswa</span>
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={openAddModal}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4" />
                <span>Tambah Manual</span>
              </button>
              <button
                type="button"
                disabled={busy}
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

      <div className="print-only">
        <SignatureBlock
          settings={settings}
          activeClass={activeClass}
          teacher={teacher}
          dateDisplayText={formatIndonesianDate(getLocalDateISO())}
          compactBorder
        />
      </div>

      {/* Add / Edit Student Modal */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-navy-900">
                {editingStudent ? `Edit Data Siswa — ${activeClass}` : `Tambah Siswa — ${activeClass}`}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="mt-4 space-y-4">
              <div>
                <label htmlFor="stu-nis" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  NIS
                </label>
                <input
                  id="stu-nis"
                  type="text"
                  required
                  maxLength={30}
                  value={nis}
                  onChange={(e) => setNis(e.target.value)}
                  placeholder="Contoh: 2026001"
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>
              <div>
                <label htmlFor="stu-nisn" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  NISN
                </label>
                <input
                  id="stu-nisn"
                  type="text"
                  required
                  maxLength={30}
                  value={nisn}
                  onChange={(e) => setNisn(e.target.value)}
                  placeholder="Contoh: 0154829101"
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>
              <div>
                <label htmlFor="stu-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Nama Lengkap Siswa
                </label>
                <input
                  id="stu-name"
                  type="text"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Aisyah Putri Rahmawati"
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>
              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-10 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                >
                  {busy ? 'Menyimpan...' : 'Simpan Siswa'}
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
    </section>
  );
};
