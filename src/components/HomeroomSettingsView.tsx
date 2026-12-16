import React, { useEffect, useMemo, useState } from 'react';
import { Save, UserCheck } from 'lucide-react';
import { saveHomeroomTeachersOnly } from '../services/firestoreService';
import { CLASS_LIST, type ClassName, type HomeroomTeacher } from '../types';
import { useToast } from './Toast';

interface HomeroomSettingsViewProps {
  teachersByClass: Partial<Record<ClassName, HomeroomTeacher>>;
  existingTeacherClasses: Set<ClassName>;
  availableClasses?: ClassName[];
  uid: string;
}

export const HomeroomSettingsView: React.FC<HomeroomSettingsViewProps> = ({
  teachersByClass,
  existingTeacherClasses,
  availableClasses,
  uid,
}) => {
  const classList = useMemo(
    () => (availableClasses && availableClasses.length > 0 ? availableClasses : [...CLASS_LIST]),
    [availableClasses]
  );
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);

  const [teacherForms, setTeacherForms] = useState<
    Record<ClassName, { name: string; nip: string }>
  >(() => {
    const init = {} as Record<ClassName, { name: string; nip: string }>;
    classList.forEach((cls) => {
      init[cls] = {
        name: teachersByClass[cls]?.name || '',
        nip: teachersByClass[cls]?.nip || '',
      };
    });
    return init;
  });

  useEffect(() => {
    const next = {} as Record<ClassName, { name: string; nip: string }>;
    classList.forEach((cls) => {
      next[cls] = {
        name: teachersByClass[cls]?.name || '',
        nip: teachersByClass[cls]?.nip || '',
      };
    });
    setTeacherForms(next);
  }, [teachersByClass, classList]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updatedCount = await saveHomeroomTeachersOnly({
        teachers: teacherForms,
        existingTeacherClasses,
        existingTeachersByClass: teachersByClass,
        classes: classList,
        uid,
      });
      if (updatedCount === 0) {
        showToast('Data Wali Kelas sudah tersimpan (tidak ada perubahan).', 'info');
      } else {
        showToast(
          `${updatedCount} data Wali Kelas berhasil disimpan ke Cloud Firestore.`,
          'success'
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menyimpan wali kelas: ${err.message}` : 'Gagal menyimpan data wali kelas.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-6">
      <form
        onSubmit={handleSubmit}
        className="overflow-hidden rounded-2xl border border-teal-200/80 bg-white shadow-xs"
      >
        <div className="bg-[linear-gradient(132deg,#091A31_0%,#0F294A_48%,#0F766E_100%)] p-5 text-white sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-teal-100">
                <UserCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white sm:text-lg">
                  Pengaturan Wali Kelas ({classList.length} Rombongan Belajar)
                </h2>
                <p className="mt-0.5 text-xs text-teal-100/90">
                  Isikan Nama dan NIP Wali Kelas untuk masing-masing rombongan belajar. Data otomatis tampil pada kop absensi harian dan tanda tangan laporan rekap.
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-white px-4 text-sm font-semibold text-teal-950 shadow-xs transition-colors hover:bg-teal-50 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Wali Kelas'}</span>
            </button>
          </div>
        </div>

        <div className="bg-[linear-gradient(180deg,#F2FAF8_0%,#FFFFFF_35%)] p-5 sm:p-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {classList.map((cls, idx) => (
              <div
                key={cls}
                className="rounded-xl border border-teal-200/75 bg-teal-50/35 p-4 transition-colors hover:border-teal-300"
              >
                <p className="mb-3 text-sm font-bold text-teal-950">{cls}</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={`teacher-name-${idx}`}
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      Nama Wali Kelas
                    </label>
                    <input
                      id={`teacher-name-${idx}`}
                      type="text"
                      maxLength={120}
                      value={teacherForms[cls]?.name || ''}
                      onChange={(e) =>
                        setTeacherForms((prev) => ({
                          ...prev,
                          [cls]: { ...prev[cls], name: e.target.value },
                        }))
                      }
                      placeholder="Nama beserta gelar"
                      className="h-9 w-full rounded-md border border-teal-200/90 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`teacher-nip-${idx}`}
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      NIP Wali Kelas
                    </label>
                    <input
                      id={`teacher-nip-${idx}`}
                      type="text"
                      maxLength={40}
                      value={teacherForms[cls]?.nip || ''}
                      onChange={(e) =>
                        setTeacherForms((prev) => ({
                          ...prev,
                          [cls]: { ...prev[cls], nip: e.target.value },
                        }))
                      }
                      placeholder="NIP (opsional / -)"
                      className="h-9 w-full rounded-md border border-teal-200/90 bg-white px-3 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-teal-100 pt-4">
            <p className="text-xs text-slate-500">
              Seluruh perubahan Wali Kelas langsung disinkronkan ke Cloud Firestore untuk seluruh perangkat tertaut.
            </p>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-teal-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Semua Wali Kelas'}</span>
            </button>
          </div>
        </div>
      </form>
    </section>
  );
};
