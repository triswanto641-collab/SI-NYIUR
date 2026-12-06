import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Info,
  Loader2,
  Sparkles,
  Square,
  UserCheck,
} from 'lucide-react';
import {
  FASE_KELAS_OPTIONS,
  MAPEL_SD_OPTIONS,
  MODEL_PEMBELAJARAN_DESCRIPTIONS,
  MODEL_PEMBELAJARAN_OPTIONS,
  PROFIL_PANCASILA_OPTIONS,
  SEMESTER_OPTIONS,
  type ModulFormData,
} from '../types/modul';
import type { TeacherItem } from '../types';

interface TeacherFormPanelProps {
  formData: ModulFormData;
  onChange: (updated: ModulFormData) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancelStream: () => void;
  isGenerating: boolean;
  validationError: string | null;
  resetNonce?: number;
  teachersList?: TeacherItem[];
  remainingQuota?: number;
  dailyQuotaLimit?: number;
}

const CUSTOM_MAPEL_VALUE = '__CUSTOM_MAPEL__';

function mapClassNameToFase(assignedClass?: string): ModulFormData['faseKelas'] | null {
  if (!assignedClass) return null;
  if (assignedClass.startsWith('Kelas 1')) return 'Fase A - Kelas 1';
  if (assignedClass.startsWith('Kelas 2')) return 'Fase A - Kelas 2';
  if (assignedClass.startsWith('Kelas 3')) return 'Fase B - Kelas 3';
  if (assignedClass.startsWith('Kelas 4')) return 'Fase B - Kelas 4';
  if (assignedClass.startsWith('Kelas 5')) return 'Fase C - Kelas 5';
  if (assignedClass.startsWith('Kelas 6')) return 'Fase C - Kelas 6';
  return null;
}

export const TeacherFormPanel: React.FC<TeacherFormPanelProps> = ({
  formData,
  onChange,
  onSubmit,
  onCancelStream,
  isGenerating,
  validationError,
  resetNonce = 0,
  teachersList = [],
  remainingQuota = 5,
  dailyQuotaLimit = 5,
}) => {
  const isQuotaExhausted = remainingQuota <= 0;
  const isKnownPreset = (val: string) =>
    (MAPEL_SD_OPTIONS as readonly string[]).includes(val);

  const [isCustomMapelMode, setIsCustomMapelMode] = useState<boolean>(
    () => Boolean(formData.mataPelajaran.trim()) && !isKnownPreset(formData.mataPelajaran)
  );
  const customMapelInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const val = formData.mataPelajaran.trim();
    if (val && isKnownPreset(val)) {
      setIsCustomMapelMode(false);
    } else if (val && !isKnownPreset(val)) {
      setIsCustomMapelMode(true);
    }
  }, [formData.mataPelajaran]);

  useEffect(() => {
    if (resetNonce === 0) return;
    const val = formData.mataPelajaran.trim();
    setIsCustomMapelMode(Boolean(val) && !isKnownPreset(val));
  }, [resetNonce, formData.mataPelajaran]);

  const updateField = <K extends keyof ModulFormData>(key: K, value: ModulFormData[K]) => {
    onChange({
      ...formData,
      [key]: value,
    });
  };

  const toggleProfilPancasila = (dimensi: string) => {
    const exists = formData.profilPancasila.includes(dimensi);
    const next = exists
      ? formData.profilPancasila.filter((d) => d !== dimensi)
      : [...formData.profilPancasila, dimensi];
    updateField('profilPancasila', next);
  };

  const activeTeachers = teachersList.filter(
    (t) => t.isActive && (t.name || '').trim().length > 0
  );

  const handleSelectPtk = (ptkId: string) => {
    if (!ptkId) return;
    const found = activeTeachers.find((t) => t.id === ptkId);
    if (!found) return;
    const mappedFase = mapClassNameToFase(found.assignedClass);
    onChange({
      ...formData,
      namaPenyusun: (found.name || '').trim(),
      nipPenyusun: (found.nip || '').trim(),
      faseKelas: mappedFase || formData.faseKelas,
    });
  };

  const mapelSelectValue = isCustomMapelMode
    ? CUSTOM_MAPEL_VALUE
    : isKnownPreset(formData.mataPelajaran)
    ? formData.mataPelajaran
    : '';

  const handleMapelSelectChange = (val: string) => {
    if (val === CUSTOM_MAPEL_VALUE) {
      setIsCustomMapelMode(true);
      if (isKnownPreset(formData.mataPelajaran)) {
        updateField('mataPelajaran', '');
      }
      window.setTimeout(() => customMapelInputRef.current?.focus(), 20);
      return;
    }
    setIsCustomMapelMode(false);
    updateField('mataPelajaran', val);
  };

  return (
    <form
      onSubmit={onSubmit}
      className="no-print bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
            <BookOpen className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              Formulir Input Data Guru
            </h2>
            <p className="text-xs text-slate-500">
              Lengkapi identitas &amp; materi ajar lalu klik Buat Modul Ajar Sekarang.
            </p>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {validationError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Bagian 1: Identitas Penyusun, Kepala Sekolah & Sekolah */}
        <div className="space-y-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-800">
            <UserCheck className="h-3.5 w-3.5" />
            <span>1. Identitas Penyusun &amp; Sekolah</span>
          </div>

          {activeTeachers.length > 0 && (
            <div>
              <label htmlFor="mk-ptk-picker" className="block text-xs font-semibold text-slate-700 mb-1">
                Pilih Cepat dari Data Master PTK (Opsional)
              </label>
              <select
                id="mk-ptk-picker"
                value={
                  activeTeachers.find(
                    (t) =>
                      (t.name || '').trim().toLowerCase() === formData.namaPenyusun.trim().toLowerCase()
                  )?.id || ''
                }
                onChange={(e) => handleSelectPtk(e.target.value)}
                className="w-full h-9 rounded-lg border border-blue-200 bg-blue-50/40 px-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15 cursor-pointer"
              >
                <option value="">-- Pilih Guru dari Data PTK atau Ketik Manual --</option>
                {activeTeachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.assignedClass ? ` (${t.assignedClass})` : t.position ? ` · ${t.position}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Identitas Guru */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="mk-penyusun" className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Guru <span className="text-rose-600">*</span>
              </label>
              <input
                id="mk-penyusun"
                type="text"
                value={formData.namaPenyusun}
                onChange={(e) => updateField('namaPenyusun', e.target.value)}
                placeholder="Contoh: Budi, S.Pd."
                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label htmlFor="mk-nip-penyusun" className="block text-xs font-semibold text-slate-700 mb-1">
                NIP Guru
              </label>
              <input
                id="mk-nip-penyusun"
                type="text"
                value={formData.nipPenyusun}
                onChange={(e) => updateField('nipPenyusun', e.target.value)}
                placeholder="Contoh: 19850412 201001 1 015"
                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          {/* Identitas Kepala Sekolah */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
              Identitas Kepala Sekolah (untuk Kolom Pengesahan)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="mk-kepsek" className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Kepala Sekolah
                </label>
                <input
                  id="mk-kepsek"
                  type="text"
                  value={formData.namaKepalaSekolah}
                  onChange={(e) => updateField('namaKepalaSekolah', e.target.value)}
                  placeholder="Contoh: Drs. Ahmad Suryadi, M.Pd."
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>

              <div>
                <label htmlFor="mk-nip-kepsek" className="block text-xs font-semibold text-slate-700 mb-1">
                  NIP Kepala Sekolah
                </label>
                <input
                  id="mk-nip-kepsek"
                  type="text"
                  value={formData.nipKepalaSekolah}
                  onChange={(e) => updateField('nipKepalaSekolah', e.target.value)}
                  placeholder="Contoh: 19680915 199403 1 008"
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            </div>
          </div>

          {/* Nama Sekolah (SD), Tahun Penyusunan & Semester di bawah Identitas Kepala Sekolah */}
          <div>
            <label htmlFor="mk-sekolah" className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Sekolah (SD) <span className="text-rose-600">*</span>
            </label>
            <input
              id="mk-sekolah"
              type="text"
              value={formData.namaSekolah}
              onChange={(e) => updateField('namaSekolah', e.target.value)}
              placeholder="Contoh: SDN 06 Nyiur Melambai"
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="mk-tahun" className="block text-xs font-semibold text-slate-700 mb-1">
                Tahun Penyusunan
              </label>
              <input
                id="mk-tahun"
                type="text"
                value={formData.tahunPenyusunan}
                onChange={(e) => updateField('tahunPenyusunan', e.target.value)}
                placeholder="2026/2027"
                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label htmlFor="mk-semester" className="block text-xs font-semibold text-slate-700 mb-1">
                Semester
              </label>
              <select
                id="mk-semester"
                value={formData.semester}
                onChange={(e) =>
                  updateField('semester', e.target.value as ModulFormData['semester'])
                }
                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 cursor-pointer"
              >
                {SEMESTER_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Bagian 2: Informasi Pembelajaran */}
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <div className="text-xs font-bold uppercase tracking-wider text-blue-800">
            2. Informasi Pembelajaran
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="mk-fase" className="block text-xs font-semibold text-slate-700 mb-1">
                Fase &amp; Kelas
              </label>
              <select
                id="mk-fase"
                value={formData.faseKelas}
                onChange={(e) =>
                  updateField('faseKelas', e.target.value as ModulFormData['faseKelas'])
                }
                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 cursor-pointer"
              >
                {FASE_KELAS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="mk-alokasi" className="block text-xs font-semibold text-slate-700 mb-1">
                Alokasi Waktu <span className="text-rose-600">*</span>
              </label>
              <input
                id="mk-alokasi"
                type="text"
                value={formData.alokasiWaktu}
                onChange={(e) => updateField('alokasiWaktu', e.target.value)}
                placeholder="2 x 35 Menit (1 Pertemuan)"
                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          {/* Mata Pelajaran: Klik untuk memilih dari daftar dropdown + opsi tulis sendiri */}
          <div className="space-y-2">
            <label htmlFor="mk-mapel-select" className="block text-xs font-semibold text-slate-700">
              Mata Pelajaran <span className="text-rose-600">*</span>
            </label>
            <select
              id="mk-mapel-select"
              value={mapelSelectValue}
              onChange={(e) => handleMapelSelectChange(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 cursor-pointer"
            >
              <option value="">-- Klik untuk Pilih Mata Pelajaran --</option>
              {MAPEL_SD_OPTIONS.map((mapel) => (
                <option key={mapel} value={mapel}>
                  {mapel}
                </option>
              ))}
              <option value={CUSTOM_MAPEL_VALUE}>Lainnya (Tulis Mata Pelajaran Sendiri)...</option>
            </select>

            {isCustomMapelMode && (
              <input
                ref={customMapelInputRef}
                id="mk-mapel-custom"
                type="text"
                value={formData.mataPelajaran}
                onChange={(e) => updateField('mataPelajaran', e.target.value)}
                placeholder="Ketik nama mata pelajaran (contoh: Bahasa Daerah / Mulok)..."
                className="w-full h-9 rounded-lg border border-blue-300 bg-blue-50/40 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            )}
          </div>

          {/* Bab bebas diisi sendiri di bilah atas Topik / Materi Pokok */}
          <div>
            <label htmlFor="mk-bab" className="block text-xs font-semibold text-slate-700 mb-1">
              Bab
            </label>
            <input
              id="mk-bab"
              type="text"
              value={formData.bab}
              onChange={(e) => updateField('bab', e.target.value)}
              placeholder="Isi sendiri sesuai bab yang diajarkan (contoh: Bab 4 — Mengenal Siklus Air)"
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div>
            <label htmlFor="mk-topik" className="block text-xs font-semibold text-slate-700 mb-1">
              Topik / Materi Pokok <span className="text-rose-600">*</span>
            </label>
            <input
              id="mk-topik"
              type="text"
              value={formData.topikMateri}
              onChange={(e) => updateField('topikMateri', e.target.value)}
              placeholder="Contoh: Siklus Air dan Pentingnya Menjaga Kelestarian Air Bersih"
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div>
            <label htmlFor="mk-model" className="block text-xs font-semibold text-slate-700 mb-1">
              Model Pembelajaran
            </label>
            <select
              id="mk-model"
              value={formData.modelPembelajaran}
              onChange={(e) =>
                updateField(
                  'modelPembelajaran',
                  e.target.value as ModulFormData['modelPembelajaran']
                )
              }
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 cursor-pointer"
            >
              {MODEL_PEMBELAJARAN_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>

            {/* Penjelasan Model Pembelajaran (tulisan lebih kecil namun jelas terbaca) */}
            <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-900">
                <Info className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                <span>Penjelasan Model Pembelajaran:</span>
              </div>
              <ul className="space-y-1 text-[11px] leading-snug text-slate-600">
                {MODEL_PEMBELAJARAN_OPTIONS.map((opt) => {
                  const isSelected = formData.modelPembelajaran === opt;
                  return (
                    <li
                      key={opt}
                      className={`rounded px-1.5 py-1 transition-colors ${
                        isSelected
                          ? 'bg-blue-100/80 text-blue-950 font-medium'
                          : 'text-slate-600'
                      }`}
                    >
                      <span className="font-semibold text-slate-800">{opt}:</span>{' '}
                      <span>{MODEL_PEMBELAJARAN_DESCRIPTIONS[opt]}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>

        {/* Bagian 3: Dimensi Profil Pelajar Pancasila */}
        <div className="space-y-2.5 border-t border-slate-200 pt-4">
          <div className="text-xs font-bold uppercase tracking-wider text-blue-800">
            3. Dimensi Profil Pelajar Pancasila
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {PROFIL_PANCASILA_OPTIONS.map((dimensi) => {
              const checked = formData.profilPancasila.includes(dimensi);
              return (
                <button
                  key={dimensi}
                  type="button"
                  onClick={() => toggleProfilPancasila(dimensi)}
                  className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                    checked
                      ? 'border-blue-300 bg-blue-50/90 font-semibold text-blue-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                  <span className="leading-snug">{dimensi}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bagian 4: Tujuan & Catatan */}
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <div className="text-xs font-bold uppercase tracking-wider text-blue-800">
            4. Tujuan &amp; Kondisi Kelas
          </div>

          <div>
            <label htmlFor="mk-tujuan" className="mb-1 block text-xs font-semibold text-slate-700">
              Tujuan Pembelajaran / Capaian Pembelajaran (Opsional)
            </label>
            <textarea
              id="mk-tujuan"
              rows={3}
              value={formData.tujuanPembelajaran}
              onChange={(e) => updateField('tujuanPembelajaran', e.target.value)}
              placeholder="Tuliskan tujuan atau capaian pembelajaran spesifik jika ada..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div>
            <label htmlFor="mk-catatan" className="mb-1 block text-xs font-semibold text-slate-700">
              Catatan Tambahan / Kondisi Kelas (Opsional)
            </label>
            <textarea
              id="mk-catatan"
              rows={2}
              value={formData.catatanTambahan}
              onChange={(e) => updateField('catatanTambahan', e.target.value)}
              placeholder="Contoh: Sarana proyektor, jumlah siswa 28 anak, atau kebutuhan khusus siswa..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>
        </div>

        {/* Tombol Submit / Hentikan */}
        <div className="pt-2 flex flex-col gap-2">
          {isQuotaExhausted && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Kuota pembuatan modul ajar hari ini ({dailyQuotaLimit} modul per hari) telah habis.
                Kuota akan otomatis diperbarui kembali besok.
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={isGenerating || isQuotaExhausted}
            className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Menyusun Modul Ajar...</span>
              </>
            ) : isQuotaExhausted ? (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Kuota Hari Ini Habis (0/{dailyQuotaLimit})</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Buat Modul Ajar Sekarang</span>
              </>
            )}
          </button>

          {isGenerating && (
            <button
              type="button"
              onClick={onCancelStream}
              className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Hentikan Penulisan</span>
            </button>
          )}
        </div>
      </div>
    </form>
  );
};
