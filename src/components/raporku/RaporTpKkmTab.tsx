import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenCheck, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  deleteRaporTpConfigInFirestore,
  deleteRaporTpConfigsBatchInFirestore,
  saveRaporTpConfigInFirestore,
} from '../../services/firestoreService';
import {
  getBaseSubjectsForFase,
  getFaseFromTingkat,
  RAPOR_TINGKAT_LIST,
  SENI_BRANCH_OPTIONS,
  type RaporTpConfig,
  type RaporTpItem,
  type SeniBranch,
} from '../../types';
import { formatAppErrorMessage } from '../../utils/errorFormatter';
import { ConfirmModal, type ConfirmModalButton } from '../ConfirmModal';
import { useToast } from '../Toast';

interface RaporTpKkmTabProps {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  tpConfigs: RaporTpConfig[];
  initialTingkat: string;
  uid: string;
}

function makeEmptyTpRows(
  tingkat: string,
  semester: 'Ganjil' | 'Genap',
  count = 5
): RaporTpItem[] {
  const fase = getFaseFromTingkat(tingkat);
  const rows: RaporTpItem[] = [];
  for (let i = 0; i < count; i++) {
    rows.push({
      id: `tp_${i + 1}`,
      tingkat,
      fase,
      semester,
      description: '',
    });
  }
  return rows;
}

export const RaporTpKkmTab: React.FC<RaporTpKkmTabProps> = ({
  academicYear,
  semester,
  tpConfigs,
  initialTingkat,
  uid,
}) => {
  const { showToast } = useToast();

  const normalizedInitialTingkat = (RAPOR_TINGKAT_LIST as readonly string[]).includes(
    initialTingkat
  )
    ? initialTingkat
    : RAPOR_TINGKAT_LIST[0];

  const [selectedTingkat, setSelectedTingkat] = useState<string>(normalizedInitialTingkat);
  const derivedFase = useMemo(() => getFaseFromTingkat(selectedTingkat), [selectedTingkat]);
  const faseSubjects = useMemo(() => getBaseSubjectsForFase(derivedFase), [derivedFase]);
  const [selectedBaseSubject, setSelectedBaseSubject] = useState<string>(faseSubjects[0]);
  const [selectedSeniBranch, setSelectedSeniBranch] = useState<SeniBranch>('Seni Musik');
  const [kkmInput, setKkmInput] = useState<string>('75');
  const [tpRows, setTpRows] = useState<RaporTpItem[]>(() =>
    makeEmptyTpRows(normalizedInitialTingkat, semester, 5)
  );
  const [isAtpEditMode, setIsAtpEditMode] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  // Ensure selectedBaseSubject remains valid when class level (and derived Fase) changes
  useEffect(() => {
    if (!faseSubjects.includes(selectedBaseSubject)) {
      setSelectedBaseSubject(faseSubjects[0]);
    }
  }, [faseSubjects, selectedBaseSubject]);

  const resolvedSubjectName = useMemo(() => {
    if (selectedBaseSubject === 'Seni') {
      return selectedSeniBranch;
    }
    return selectedBaseSubject;
  }, [selectedBaseSubject, selectedSeniBranch]);

  // Strict per-class isolation: only match configs that explicitly belong to selectedTingkat
  const existingConfig = useMemo(() => {
    return tpConfigs.find(
      (cfg) =>
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        cfg.tingkat === selectedTingkat &&
        cfg.subjectName === resolvedSubjectName
    );
  }, [tpConfigs, academicYear, semester, selectedTingkat, resolvedSubjectName]);

  // Detect legacy Fase-shared TP configs (lacking explicit tingkat) for optional cleanup
  const legacySharedConfigs = useMemo(() => {
    return tpConfigs.filter(
      (cfg) =>
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        !cfg.tingkat
    );
  }, [tpConfigs, academicYear, semester]);

  // Sync draft form whenever active (academicYear, semester, selectedTingkat, subject) or saved config changes
  useEffect(() => {
    if (existingConfig) {
      setKkmInput(String(existingConfig.kkm));
      if (existingConfig.tpItems.length > 0) {
        setTpRows(
          existingConfig.tpItems.map((item, idx) => ({
            id: item.id || `tp_${idx + 1}`,
            tingkat: selectedTingkat,
            fase: derivedFase,
            semester,
            description: item.description,
          }))
        );
      } else {
        setTpRows(makeEmptyTpRows(selectedTingkat, semester, 5));
      }
    } else {
      setKkmInput('75');
      setTpRows(makeEmptyTpRows(selectedTingkat, semester, 5));
    }
    setIsAtpEditMode(false);
  }, [existingConfig, selectedTingkat, derivedFase, semester]);

  const handleAddRowOrEditAtp = () => {
    setIsAtpEditMode(true);
    if (tpRows.length >= 30) {
      showToast('Maksimal 30 baris Tujuan Pembelajaran (TP) per mata pelajaran.', 'info');
      return;
    }
    const nextIdx = tpRows.length + 1;
    setTpRows((prev) => [
      ...prev,
      {
        id: `tp_${Date.now().toString(36)}_${nextIdx}`,
        tingkat: selectedTingkat,
        fase: derivedFase,
        semester,
        description: '',
      },
    ]);
  };

  const handleUpdateDescription = (idx: number, description: string) => {
    setTpRows((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              tingkat: selectedTingkat,
              fase: derivedFase,
              semester,
              description,
            }
          : row
      )
    );
  };

  const handleRemoveRow = (idx: number) => {
    if (tpRows.length <= 1) {
      setTpRows(makeEmptyTpRows(selectedTingkat, semester, 1));
      return;
    }
    setTpRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleResetEmptyFive = () => {
    setTpRows(makeEmptyTpRows(selectedTingkat, semester, 5));
  };

  const handleSave = async () => {
    const parsedKkm = Number(kkmInput);
    if (!Number.isFinite(parsedKkm) || parsedKkm < 0 || parsedKkm > 100) {
      showToast('Nilai KKM harus berupa angka antara 0 sampai 100.', 'error');
      return;
    }

    const filledRows = tpRows.filter((row) => row.description.trim().length > 0);
    if (filledRows.length === 0) {
      showToast(
        'Isi minimal 1 Tujuan Pembelajaran (TP) sebelum menyimpan data.',
        'error'
      );
      return;
    }

    const nextSeniBranch = selectedBaseSubject === 'Seni' ? selectedSeniBranch : '';
    const nextTpItems = filledRows.slice(0, 30).map((row, idx) => ({
      id: row.id || `tp_${idx + 1}`,
      tingkat: selectedTingkat,
      fase: derivedFase,
      semester,
      description: row.description.trim().slice(0, 500),
    }));

    if (
      existingConfig &&
      existingConfig.kkm === Math.round(parsedKkm) &&
      (existingConfig.tingkat || '') === selectedTingkat &&
      (existingConfig.baseSubject || '') === selectedBaseSubject &&
      (existingConfig.seniBranch || '') === nextSeniBranch &&
      existingConfig.subjectName === resolvedSubjectName &&
      (existingConfig.tpItems || []).length === nextTpItems.length &&
      (existingConfig.tpItems || []).every(
        (tp, idx) =>
          tp.id === nextTpItems[idx].id &&
          (tp.description || '').trim() === nextTpItems[idx].description &&
          tp.semester === nextTpItems[idx].semester
      )
    ) {
      setIsAtpEditMode(false);
      showToast('Data TP & KKM sudah tersimpan (tidak ada perubahan).', 'info');
      return;
    }

    setIsSaving(true);
    try {
      await saveRaporTpConfigInFirestore({
        academicYear,
        semester,
        tingkat: selectedTingkat,
        fase: derivedFase,
        baseSubject: selectedBaseSubject,
        seniBranch: nextSeniBranch,
        subjectName: resolvedSubjectName,
        kkm: parsedKkm,
        tpItems: nextTpItems,
        existingConfig,
        uid,
      });
      setIsAtpEditMode(false);
      showToast(
        `TP & KKM (${parsedKkm}) untuk ${selectedTingkat} - ${resolvedSubjectName} (${derivedFase}) berhasil disimpan.`,
        'success'
      );
    } catch (err) {
      console.error('Save RaporKu TP & KKM error:', err);
      showToast(
        formatAppErrorMessage(err, 'Gagal menyimpan data TP & KKM. Silakan coba lagi.'),
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCurrentConfig = () => {
    if (!existingConfig) return;
    setConfirmState({
      open: true,
      title: 'Hapus TP & KKM Mapel Ini',
      message: (
        <span>
          Hapus semua Tujuan Pembelajaran dan KKM tersimpan untuk{' '}
          <strong>
            {selectedTingkat} — {resolvedSubjectName}
          </strong>
          ? Nilai siswa yang sudah diinput tidak ikut terhapus.
        </span>
      ),
      buttons: [
        {
          label: 'Batal',
          variant: 'secondary',
          onClick: () => setConfirmState((p) => ({ ...p, open: false })),
        },
        {
          label: 'Hapus TP Mapel',
          variant: 'danger',
          onClick: async () => {
            setConfirmState((p) => ({ ...p, open: false }));
            try {
              await deleteRaporTpConfigInFirestore(existingConfig.id);
              setTpRows(makeEmptyTpRows(selectedTingkat, semester, 5));
              setKkmInput('75');
              showToast(
                `TP & KKM ${selectedTingkat} — ${resolvedSubjectName} berhasil dihapus.`,
                'success'
              );
            } catch (err) {
              console.error('Delete TP config error:', err);
              showToast(formatAppErrorMessage(err, 'Gagal menghapus data TP.'), 'error');
            }
          },
        },
      ],
    });
  };

  const handleCleanupLegacyConfigs = () => {
    if (legacySharedConfigs.length === 0) return;
    setConfirmState({
      open: true,
      title: 'Bersihkan Data TP Lama (Per-Fase)',
      message: (
        <span>
          Ditemukan <strong>{legacySharedConfigs.length}</strong> data TP lama yang masih
          tersimpan dalam format gabungan per-Fase. Bersihkan agar semua data TP rapi
          menggunakan format terpisah per kelas (Kelas 1–6)?
        </span>
      ),
      buttons: [
        {
          label: 'Batal',
          variant: 'secondary',
          onClick: () => setConfirmState((p) => ({ ...p, open: false })),
        },
        {
          label: 'Bersihkan Data Lama',
          variant: 'danger',
          onClick: async () => {
            setConfirmState((p) => ({ ...p, open: false }));
            try {
              const count = await deleteRaporTpConfigsBatchInFirestore(
                legacySharedConfigs.map((c) => c.id)
              );
              showToast(`${count} data TP lama berhasil dibersihkan.`, 'success');
            } catch (err) {
              console.error('Cleanup legacy TP error:', err);
              showToast(
                formatAppErrorMessage(err, 'Gagal membersihkan data TP lama.'),
                'error'
              );
            }
          },
        },
      ],
    });
  };

  const configuredSubjectsCount = useMemo(() => {
    return tpConfigs.filter(
      (cfg) =>
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        cfg.tingkat === selectedTingkat
    ).length;
  }, [tpConfigs, academicYear, semester, selectedTingkat]);

  return (
    <div className="space-y-4">
      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        buttons={confirmState.buttons}
        onClose={() => setConfirmState((p) => ({ ...p, open: false }))}
      />

      {/* Filter & KKM Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-navy-900">
              Input Tujuan Pembelajaran (TP) &amp; KKM
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Data TP dan KKM terpisah spesifik untuk{' '}
              <span className="font-semibold text-navy-900">
                {selectedTingkat} ({derivedFase})
              </span>
              {' · '}
              <span className="font-semibold text-emerald-700">
                {configuredSubjectsCount} mapel tersimpan di {selectedTingkat}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {legacySharedConfigs.length > 0 && (
              <button
                type="button"
                onClick={handleCleanupLegacyConfigs}
                className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus TP Lama ({legacySharedConfigs.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleAddRowOrEditAtp}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Plus className="h-4 w-4 text-navy-900" />
              <span>Tambah Baris / Edit ATP</span>
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Data'}</span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="rapor-tp-tingkat"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Tingkat Kelas
            </label>
            <select
              id="rapor-tp-tingkat"
              value={selectedTingkat}
              onChange={(e) => setSelectedTingkat(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
            >
              {RAPOR_TINGKAT_LIST.map((tingkat) => (
                <option key={tingkat} value={tingkat}>
                  {tingkat} ({getFaseFromTingkat(tingkat)})
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] font-medium text-slate-500">
              Fase otomatis: <strong className="text-navy-900">{derivedFase}</strong>
            </p>
          </div>

          <div>
            <label
              htmlFor="rapor-tp-mapel"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Mata Pelajaran (Mapel)
            </label>
            <select
              id="rapor-tp-mapel"
              value={selectedBaseSubject}
              onChange={(e) => setSelectedBaseSubject(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
            >
              {faseSubjects.map((subj) => (
                <option key={subj} value={subj}>
                  {subj === 'Muatan Lokal' ? 'Muatan Lokal (Opsional)' : subj}
                </option>
              ))}
            </select>
          </div>

          {selectedBaseSubject === 'Seni' ? (
            <div>
              <label
                htmlFor="rapor-tp-seni"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Pilihan Bidang Seni
              </label>
              <select
                id="rapor-tp-seni"
                value={selectedSeniBranch}
                onChange={(e) => setSelectedSeniBranch(e.target.value as SeniBranch)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
              >
                {SENI_BRANCH_OPTIONS.map((branch) => (
                  <option key={branch} value={branch}>
                    {branch}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Status ({selectedTingkat})
              </label>
              <div className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700">
                <BookOpenCheck
                  className={`h-4 w-4 shrink-0 ${
                    existingConfig ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">
                  {existingConfig
                    ? `Tersimpan (${existingConfig.tpItems.length} TP)`
                    : 'Kosong (5 baris siap diisi)'}
                </span>
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="rapor-tp-kkm"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              KKM (Kriteria Ketuntasan Minimal)
            </label>
            <input
              id="rapor-tp-kkm"
              type="number"
              min={0}
              max={100}
              value={kkmInput}
              onChange={(e) => setKkmInput(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm font-semibold tabular-nums text-navy-900 focus:border-navy-900 focus:outline-none"
              placeholder="Contoh: 75"
            />
          </div>
        </div>

        {selectedBaseSubject === 'Seni' && (
          <p className="mt-3 text-xs text-slate-600">
            Bidang Seni aktif pada {selectedTingkat}:{' '}
            <strong className="text-navy-900">{selectedSeniBranch}</strong>
            {' · '}
            {existingConfig
              ? `Tersimpan ${existingConfig.tpItems.length} TP dengan KKM ${existingConfig.kkm}.`
              : 'Belum tersimpan pada kelas & semester ini (tersedia 5 baris kosong siap diisi).'}
          </p>
        )}
      </div>

      {/* Tabel Tujuan Pembelajaran */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <div>
            <p className="text-sm font-bold text-navy-900">
              Daftar Tujuan Pembelajaran — {selectedTingkat} ({resolvedSubjectName})
            </p>
            <p className="text-xs text-slate-500">
              {selectedTingkat} · {derivedFase} · Semester {semester} · TA {academicYear}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAtpEditMode && (
              <span className="rounded-md bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                Mode Edit ATP Aktif ({selectedTingkat})
              </span>
            )}
            {existingConfig && (
              <button
                type="button"
                onClick={handleDeleteCurrentConfig}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                title="Hapus daftar TP & KKM untuk kelas dan mapel ini"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus TP Mapel</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleResetEmptyFive}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
              title="Kembalikan menjadi 5 baris kosong"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>5 Baris Kosong</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="w-14 px-4 py-3 text-center">No</th>
                <th className="w-28 px-3 py-3 text-center">Tingkat</th>
                <th className="w-24 px-3 py-3 text-center">Fase</th>
                <th className="w-24 px-3 py-3 text-center">Semester</th>
                <th className="px-3 py-3 text-left">Tujuan Pembelajaran</th>
                <th className="w-20 px-3 py-3 text-center">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {tpRows.map((row, idx) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                    {idx + 1}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span className="inline-block rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
                      {selectedTingkat}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-center text-xs font-semibold text-navy-900">
                    {derivedFase}
                  </td>
                  <td className="px-3 py-2.5 text-center text-xs font-medium text-slate-700">
                    {semester}
                  </td>
                  <td className="px-3 py-2.5">
                    <textarea
                      rows={2}
                      value={row.description}
                      maxLength={500}
                      onChange={(e) => handleUpdateDescription(idx, e.target.value)}
                      placeholder={`Tuliskan Tujuan Pembelajaran ${idx + 1} untuk ${selectedTingkat}...`}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 focus:border-navy-900 focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(idx)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      title={`Hapus baris TP ${idx + 1}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

