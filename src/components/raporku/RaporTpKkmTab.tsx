import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenCheck, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { saveRaporTpConfigInFirestore } from '../../services/firestoreService';
import {
  getBaseSubjectsForFase,
  RAPOR_FASE_OPTIONS,
  SENI_BRANCH_OPTIONS,
  type RaporFase,
  type RaporTpConfig,
  type RaporTpItem,
  type SeniBranch,
} from '../../types';
import { useToast } from '../Toast';

interface RaporTpKkmTabProps {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  tpConfigs: RaporTpConfig[];
  initialFase: RaporFase;
  uid: string;
}

function makeEmptyTpRows(fase: RaporFase, semester: 'Ganjil' | 'Genap', count = 5): RaporTpItem[] {
  const faseMeta = RAPOR_FASE_OPTIONS.find((f) => f.value === fase);
  const defaultTingkat = faseMeta?.tingkatOptions[0] || 'Kelas 1';
  const rows: RaporTpItem[] = [];
  for (let i = 0; i < count; i++) {
    rows.push({
      id: `tp_${i + 1}`,
      tingkat: defaultTingkat,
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
  initialFase,
  uid,
}) => {
  const { showToast } = useToast();

  const [selectedFase, setSelectedFase] = useState<RaporFase>(initialFase);
  const faseSubjects = useMemo(() => getBaseSubjectsForFase(selectedFase), [selectedFase]);
  const [selectedBaseSubject, setSelectedBaseSubject] = useState<string>(faseSubjects[0]);
  const [selectedSeniBranch, setSelectedSeniBranch] = useState<SeniBranch>('Seni Musik');
  const [kkmInput, setKkmInput] = useState<string>('75');
  const [tpRows, setTpRows] = useState<RaporTpItem[]>(() => makeEmptyTpRows(initialFase, semester, 5));
  const [isAtpEditMode, setIsAtpEditMode] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Ensure selectedBaseSubject remains valid when Fase changes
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

  const existingConfig = useMemo(() => {
    return tpConfigs.find(
      (cfg) =>
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        cfg.fase === selectedFase &&
        cfg.subjectName === resolvedSubjectName
    );
  }, [tpConfigs, academicYear, semester, selectedFase, resolvedSubjectName]);

  // Sync draft form whenever active (academicYear, semester, fase, subject) or saved config changes
  useEffect(() => {
    if (existingConfig) {
      setKkmInput(String(existingConfig.kkm));
      if (existingConfig.tpItems.length > 0) {
        setTpRows(
          existingConfig.tpItems.map((item, idx) => ({
            id: item.id || `tp_${idx + 1}`,
            tingkat: item.tingkat,
            fase: selectedFase,
            semester,
            description: item.description,
          }))
        );
      } else {
        setTpRows(makeEmptyTpRows(selectedFase, semester, 5));
      }
    } else {
      setKkmInput('75');
      setTpRows(makeEmptyTpRows(selectedFase, semester, 5));
    }
  }, [existingConfig, selectedFase, semester]);

  const activeTingkatOptions = useMemo(() => {
    return (
      RAPOR_FASE_OPTIONS.find((f) => f.value === selectedFase)?.tingkatOptions || ['Kelas 1']
    );
  }, [selectedFase]);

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
        tingkat: activeTingkatOptions[0] || 'Kelas 1',
        fase: selectedFase,
        semester,
        description: '',
      },
    ]);
  };

  const handleUpdateRow = (
    idx: number,
    patch: Partial<Pick<RaporTpItem, 'tingkat' | 'description'>>
  ) => {
    setTpRows((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              ...patch,
              fase: selectedFase,
              semester,
            }
          : row
      )
    );
  };

  const handleRemoveRow = (idx: number) => {
    if (tpRows.length <= 1) {
      setTpRows(makeEmptyTpRows(selectedFase, semester, 1));
      return;
    }
    setTpRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleResetEmptyFive = () => {
    setTpRows(makeEmptyTpRows(selectedFase, semester, 5));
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

    setIsSaving(true);
    try {
      await saveRaporTpConfigInFirestore({
        academicYear,
        semester,
        fase: selectedFase,
        baseSubject: selectedBaseSubject,
        seniBranch: selectedBaseSubject === 'Seni' ? selectedSeniBranch : '',
        subjectName: resolvedSubjectName,
        kkm: parsedKkm,
        tpItems: filledRows.map((row, idx) => ({
          id: row.id || `tp_${idx + 1}`,
          tingkat: row.tingkat || activeTingkatOptions[0] || 'Kelas 1',
          fase: selectedFase,
          semester,
          description: row.description.trim(),
        })),
        existingConfig,
        uid,
      });
      setIsAtpEditMode(false);
      showToast(
        `TP & KKM (${parsedKkm}) untuk ${resolvedSubjectName} (${selectedFase}) berhasil disimpan.`,
        'success'
      );
    } catch (err) {
      console.error('Save RaporKu TP & KKM error:', err);
      showToast('Gagal menyimpan data TP & KKM. Silakan coba lagi.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const configuredSubjectsCount = useMemo(() => {
    return tpConfigs.filter(
      (cfg) =>
        cfg.academicYear === academicYear &&
        cfg.semester === semester &&
        cfg.fase === selectedFase
    ).length;
  }, [tpConfigs, academicYear, semester, selectedFase]);

  return (
    <div className="space-y-4">
      {/* Filter & KKM Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-navy-900">
              Input Tujuan Pembelajaran (TP) &amp; KKM
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Atur daftar Tujuan Pembelajaran dan nilai KKM secara manual per Fase dan Mata Pelajaran.
              {' · '}
              <span className="font-semibold text-navy-900">
                {configuredSubjectsCount} mapel tersimpan pada {selectedFase}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              htmlFor="rapor-tp-fase"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Tingkat / Fase
            </label>
            <select
              id="rapor-tp-fase"
              value={selectedFase}
              onChange={(e) => setSelectedFase(e.target.value as RaporFase)}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
            >
              {RAPOR_FASE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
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
                Status Penyimpanan Mapel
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
                    : 'Belum disimpan (5 baris siap diisi)'}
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
            Bidang Seni aktif: <strong className="text-navy-900">{selectedSeniBranch}</strong>
            {' · '}
            {existingConfig
              ? `Tersimpan ${existingConfig.tpItems.length} TP dengan KKM ${existingConfig.kkm}.`
              : 'Belum tersimpan pada semester ini (tersedia 5 baris kosong siap diisi).'}
          </p>
        )}
      </div>

      {/* Tabel Tujuan Pembelajaran */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <div>
            <p className="text-sm font-bold text-navy-900">
              Daftar Tujuan Pembelajaran — {resolvedSubjectName}
            </p>
            <p className="text-xs text-slate-500">
              {selectedFase} · Semester {semester} · TA {academicYear}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isAtpEditMode && (
              <span className="rounded-md bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                Mode Edit ATP Aktif
              </span>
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
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="w-14 px-4 py-3 text-center">No</th>
                <th className="w-36 px-3 py-3 text-left">Tingkat</th>
                <th className="w-28 px-3 py-3 text-center">Fase</th>
                <th className="w-28 px-3 py-3 text-center">Semester</th>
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
                  <td className="px-3 py-2.5">
                    <select
                      value={row.tingkat}
                      onChange={(e) => handleUpdateRow(idx, { tingkat: e.target.value })}
                      aria-label={`Tingkat TP ${idx + 1}`}
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
                    >
                      {activeTingkatOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2.5 text-center text-xs font-semibold text-navy-900">
                    {selectedFase}
                  </td>
                  <td className="px-3 py-2.5 text-center text-xs font-medium text-slate-700">
                    {semester}
                  </td>
                  <td className="px-3 py-2.5">
                    <textarea
                      rows={2}
                      value={row.description}
                      maxLength={500}
                      onChange={(e) => handleUpdateRow(idx, { description: e.target.value })}
                      placeholder={`Tuliskan Tujuan Pembelajaran ${idx + 1}...`}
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
