import React, { useMemo, useState } from 'react';
import { Lock, Trash2 } from 'lucide-react';
import {
  deleteRaporGradeInFirestore,
  deleteRaporGradesBatchInFirestore,
} from '../../services/firestoreService';
import {
  getTingkatFromClassName,
  type ClassName,
  type NilaiKuConfig,
  type NilaiKuGradeRecord,
  type RaporFase,
  type RaporGradeRecord,
  type RaporTpConfig,
  type Student,
} from '../../types';
import { formatAppErrorMessage } from '../../utils/errorFormatter';
import {
  buildLiveNilaiKuScoreMap,
  resolveKkmFromNilaiKu,
} from '../../utils/nilaiKuSync';
import { ConfirmModal, type ConfirmModalButton } from '../ConfirmModal';
import { useToast } from '../Toast';

interface RaporSavedGradesTabProps {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  availableClasses: ClassName[];
  isClassLocked: boolean;
  activeFase: RaporFase;
  subjectOptions: string[];
  selectedSubject: string;
  onSubjectChange: (subject: string) => void;
  students: Student[];
  tpConfig?: RaporTpConfig;
  nilaiKuConfigs?: NilaiKuConfig[];
  nilaiKuGrades?: NilaiKuGradeRecord[];
  savedGrades: RaporGradeRecord[];
}

export const RaporSavedGradesTab: React.FC<RaporSavedGradesTabProps> = ({
  academicYear,
  semester,
  activeClass,
  onClassChange,
  availableClasses,
  isClassLocked,
  activeFase,
  subjectOptions,
  selectedSubject,
  onSubjectChange,
  students,
  tpConfig,
  nilaiKuConfigs = [],
  nilaiKuGrades = [],
  savedGrades,
}) => {
  const { showToast } = useToast();
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const activeTingkat = useMemo(
    () => getTingkatFromClassName(activeClass, activeFase),
    [activeClass, activeFase]
  );
  const { kkm } = useMemo(
    () =>
      resolveKkmFromNilaiKu({
        academicYear,
        semester,
        className: activeClass,
        tingkat: activeTingkat,
        subjectName: selectedSubject,
        nilaiKuConfigs,
        tpConfig,
      }),
    [academicYear, semester, activeClass, activeTingkat, selectedSubject, nilaiKuConfigs, tpConfig]
  );

  const subjectGrades = useMemo(() => {
    const filtered = savedGrades.filter(
      (g) =>
        g.academicYear === academicYear &&
        g.semester === semester &&
        g.className === activeClass &&
        g.subjectName === selectedSubject
    );
    const orderByStudentId = new Map<string, number>();
    students.forEach((stu, idx) => orderByStudentId.set(stu.id, idx));
    return [...filtered].sort((a, b) => {
      const ia = orderByStudentId.get(a.studentId) ?? 9999;
      const ib = orderByStudentId.get(b.studentId) ?? 9999;
      return ia - ib || a.studentName.localeCompare(b.studentName, 'id');
    });
  }, [savedGrades, academicYear, semester, activeClass, selectedSubject, students]);

  const stats = useMemo(() => {
    const totalGraded = subjectGrades.length;
    const tuntas = subjectGrades.filter((g) => g.score >= kkm).length;
    const belumTuntas = totalGraded - tuntas;
    const avg =
      totalGraded > 0
        ? Math.round(
            (subjectGrades.reduce((sum, g) => sum + g.score, 0) / totalGraded) * 10
          ) / 10
        : 0;
    return { totalGraded, tuntas, belumTuntas, avg };
  }, [subjectGrades, kkm]);

  const liveNilaiKuScoreMap = useMemo(
    () =>
      buildLiveNilaiKuScoreMap({
        academicYear,
        semester,
        className: activeClass,
        subjectName: selectedSubject,
        students,
        nilaiKuConfigs,
        nilaiKuGrades,
      }),
    [academicYear, semester, activeClass, selectedSubject, students, nilaiKuConfigs, nilaiKuGrades]
  );

  const deletableLegacyGrades = useMemo(
    () => subjectGrades.filter((g) => !liveNilaiKuScoreMap[g.studentId]),
    [subjectGrades, liveNilaiKuScoreMap]
  );

  const handleConfirmDeleteOne = (grade: RaporGradeRecord) => {
    if (liveNilaiKuScoreMap[grade.studentId]) {
      showToast(
        'Nilai ini tersinkron otomatis dari NilaiKu. Ubah atau hapus melalui menu NilaiKu.',
        'info'
      );
      return;
    }
    setConfirmState({
      open: true,
      title: 'Hapus Nilai Siswa',
      message: (
        <span>
          Hapus nilai <strong>{selectedSubject}</strong> milik{' '}
          <strong>{grade.studentName}</strong> ({activeClass})? Anda dapat menginput ulang kapan saja.
        </span>
      ),
      buttons: [
        {
          label: 'Batal',
          variant: 'secondary',
          onClick: () => setConfirmState((p) => ({ ...p, open: false })),
        },
        {
          label: 'Hapus Nilai',
          variant: 'danger',
          onClick: async () => {
            setConfirmState((p) => ({ ...p, open: false }));
            try {
              await deleteRaporGradeInFirestore(grade.id);
              showToast(`Nilai ${grade.studentName} berhasil dihapus.`, 'success');
            } catch (err) {
              console.error('Delete grade error:', err);
              showToast(formatAppErrorMessage(err, 'Gagal menghapus nilai siswa.'), 'error');
            }
          },
        },
      ],
    });
  };

  const handleConfirmDeleteAllBySubject = () => {
    if (deletableLegacyGrades.length === 0) return;
    setConfirmState({
      open: true,
      title: 'Hapus Nilai Lama Mata Pelajaran',
      message: (
        <span>
          Sebanyak <strong>{deletableLegacyGrades.length} nilai lama</strong> (non-NilaiKu) untuk mata pelajaran{' '}
          <strong>{selectedSubject}</strong> di <strong>{activeClass}</strong> akan dihapus. Nilai yang tersinkron dari NilaiKu tetap mengikuti menu NilaiKu. Lanjutkan?
        </span>
      ),
      buttons: [
        {
          label: 'Batal',
          variant: 'secondary',
          onClick: () => setConfirmState((p) => ({ ...p, open: false })),
        },
        {
          label: 'Hapus Semua',
          variant: 'danger',
          onClick: async () => {
            setConfirmState((p) => ({ ...p, open: false }));
            try {
              const deleted = await deleteRaporGradesBatchInFirestore(
                deletableLegacyGrades.map((g) => g.id)
              );
              showToast(
                `${deleted} nilai lama ${selectedSubject} (${activeClass}) berhasil dihapus.`,
                'success'
              );
            } catch (err) {
              console.error('Delete batch grades error:', err);
              showToast(
                formatAppErrorMessage(err, 'Gagal menghapus seluruh nilai mapel.'),
                'error'
              );
            }
          },
        },
      ],
    });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-navy-900">
              Nilai Tersimpan (Cek Nilai Rapor)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Pantau ketuntasan nilai terhadap KKM ({kkm}) per mata pelajaran. Nilai dari NilaiKu tersinkron otomatis dan diubah melalui menu NilaiKu.
            </p>
          </div>

          {deletableLegacyGrades.length > 0 && (
            <button
              type="button"
              onClick={handleConfirmDeleteAllBySubject}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
            >
              <Trash2 className="h-4 w-4" />
              <span>Hapus Nilai Lama ({deletableLegacyGrades.length})</span>
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="rapor-cek-kelas"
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
                id="rapor-cek-kelas"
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

          <div>
            <label
              htmlFor="rapor-cek-mapel"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Pilih Mata Pelajaran ({activeFase})
            </label>
            <select
              id="rapor-cek-mapel"
              value={selectedSubject}
              onChange={(e) => onSubjectChange(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
            >
              {subjectOptions.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Stat Summary */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500">Sudah Dinilai</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-navy-900">
              {stats.totalGraded}{' '}
              <span className="text-xs font-normal text-slate-500">/ {students.length}</span>
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500">Rata-rata Nilai</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-navy-900">
              {stats.avg}
            </p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-emerald-700">Tuntas (≥ KKM {kkm})</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-800">
              {stats.tuntas}
            </p>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-rose-700">Belum Tuntas (&lt; KKM {kkm})</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-rose-800">
              {stats.belumTuntas}
            </p>
          </div>
        </div>
      </div>

      {/* Saved Grades Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        {subjectGrades.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada nilai tersimpan untuk <strong>{selectedSubject}</strong> di kelas{' '}
            <strong>{activeClass}</strong> pada Semester {semester} ({academicYear}).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="w-12 px-4 py-3 text-center">No</th>
                  <th className="px-4 py-3 text-left">Nama</th>
                  <th className="w-36 px-4 py-3 text-left">NISN / NIS</th>
                  <th className="w-28 px-4 py-3 text-center">Nilai Rapor</th>
                  <th className="w-40 px-4 py-3 text-center">Status KKM ({kkm})</th>
                  <th className="px-4 py-3 text-left">Ringkasan Capaian</th>
                  <th className="w-24 px-4 py-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {subjectGrades.map((grade, idx) => {
                  const isTuntas = grade.score >= kkm;
                  return (
                    <tr key={grade.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {grade.studentName}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600">
                        {grade.nisn || '-'} / {grade.nis || '-'}
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-sm font-bold tabular-nums text-navy-900">
                        {grade.score}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold ${
                            isTuntas
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {isTuntas ? 'Tuntas' : 'Belum Tuntas'}
                        </span>
                      </td>
                      <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                        <p className="line-clamp-2">{grade.description || '-'}</p>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {liveNilaiKuScoreMap[grade.studentId] ? (
                          <span
                            title="Nilai otomatis dari NilaiKu — ubah atau hapus melalui menu NilaiKu"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600"
                          >
                            <Lock className="h-3 w-3 text-slate-400" />
                            <span>NilaiKu</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteOne(grade)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Hapus</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        buttons={confirmState.buttons}
        onClose={() => setConfirmState((p) => ({ ...p, open: false }))}
      />
    </div>
  );
};
