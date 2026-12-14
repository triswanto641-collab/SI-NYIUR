import React, { useState } from 'react';
import {
  AlertTriangle,
  Megaphone,
  Pencil,
  Pin,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  createAnnouncementInFirestore,
  deleteAnnouncementInFirestore,
  updateAnnouncementInFirestore,
} from '../services/firestoreService';
import type { AnnouncementItem } from '../types';
import { useToast } from './Toast';

interface AnnouncementsViewProps {
  announcements: AnnouncementItem[];
  isAdmin: boolean;
  authorName: string;
  schoolName: string;
  uid: string;
}

function formatDateTimeID(ms: number): string {
  if (!ms) return 'Baru saja';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'long',
      timeStyle: 'short',
    }).format(new Date(ms));
  } catch {
    return '-';
  }
}

export const AnnouncementsView: React.FC<AnnouncementsViewProps> = ({
  announcements,
  isAdmin,
  authorName,
  schoolName,
  uid,
}) => {
  const { showToast } = useToast();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [priority, setPriority] = useState<'normal' | 'penting'>('normal');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setContent('');
    setPriority('normal');
    setIsPinned(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!title.trim() || !content.trim()) {
      showToast('Judul dan isi pengumuman wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateAnnouncementInFirestore({
          announcementId: editingId,
          title: title.trim(),
          content: content.trim(),
          priority,
          isPinned,
          authorName,
          uid,
        });
        showToast('Pengumuman berhasil diperbarui dan disinkronkan ke semua perangkat.', 'success');
      } else {
        await createAnnouncementInFirestore({
          title: title.trim(),
          content: content.trim(),
          priority,
          isPinned,
          authorName,
          uid,
        });
        showToast('Pengumuman baru berhasil diterbitkan ke seluruh akun sekolah.', 'success');
      }
      resetForm();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyimpan pengumuman.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (item: AnnouncementItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setPriority(item.priority);
    setIsPinned(item.isPinned);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id: string) => {
    if (!isAdmin) return;
    setDeletingId(id);
    try {
      await deleteAnnouncementInFirestore(id);
      if (editingId === id) resetForm();
      showToast('Pengumuman berhasil dihapus.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menghapus pengumuman.',
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="space-y-6">
      {/* Header Card */}
      <div className="relative overflow-hidden rounded-2xl border border-sky-700/30 bg-[linear-gradient(132deg,#072A50_0%,#0E4B85_55%,#0284C7_100%)] p-5 text-white shadow-sm sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-12 h-48 w-48 rounded-full bg-[radial-gradient(circle_at_center,rgba(125,211,252,0.28)_0%,transparent_70%)]"
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white backdrop-blur-xs">
            <Megaphone className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white sm:text-lg">
              Papan Pengumuman Resmi Sekolah
            </h2>
            <p className="mt-0.5 text-xs text-sky-100/90">
              {schoolName} · Informasi resmi dari Admin Sekolah untuk seluruh guru dan wali kelas.
            </p>
          </div>
        </div>
      </div>

      {/* Admin-Only Composer or Non-Admin Notice */}
      {isAdmin ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-sky-200/80 bg-[linear-gradient(180deg,#F2F8FF_0%,#FFFFFF_36%)] p-5 shadow-xs sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 pb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
                <Plus className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                {editingId ? 'Edit Pengumuman Sekolah' : 'Buat Pengumuman Baru (Khusus Admin)'}
              </h3>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-sky-200 bg-white px-2.5 text-xs font-medium text-sky-800 hover:bg-sky-50"
              >
                <X className="h-3.5 w-3.5" />
                <span>Batal Edit</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label htmlFor="ann-title" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Judul Pengumuman
              </label>
              <input
                id="ann-title"
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Jadwal Rapat Dewan Guru / Libur Sekolah"
                className="h-10 w-full rounded-lg border border-sky-200/90 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="ann-priority" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Tingkat Prioritas
              </label>
              <select
                id="ann-priority"
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value === 'penting' ? 'penting' : 'normal')
                }
                className="h-10 w-full rounded-lg border border-sky-200/90 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15"
              >
                <option value="normal">Informasi Umum</option>
                <option value="penting">Penting / Segera</option>
              </select>
            </div>

            <div className="flex items-end sm:col-span-3">
              <label className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-sky-200/90 bg-sky-50/70 px-3 text-xs font-semibold text-sky-900 transition-colors hover:bg-sky-100/70">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="h-4 w-4 rounded border-sky-300 text-sky-700"
                />
                <span>Sematkan di Atas</span>
              </label>
            </div>

            <div className="sm:col-span-12">
              <label htmlFor="ann-content" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Isi Pengumuman
              </label>
              <textarea
                id="ann-content"
                rows={4}
                required
                maxLength={2000}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Tuliskan isi pengumuman secara lengkap untuk seluruh guru dan wali kelas..."
                className="w-full rounded-lg border border-sky-200/90 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end border-t border-sky-100 pt-4">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-sky-700 px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-sky-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>
                {saving
                  ? 'Menyimpan...'
                  : editingId
                  ? 'Simpan Perubahan Pengumuman'
                  : 'Terbitkan Pengumuman'}
              </span>
            </button>
          </div>
        </form>
      ) : (
        <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/80 p-4 text-xs text-sky-950">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
          <p>
            Menu Pengumuman hanya dapat diisi, diubah, atau dihapus oleh akun <strong>Admin Sekolah</strong>. Anda dapat membaca pengumuman resmi sekolah di bawah ini secara real-time.
          </p>
        </div>
      )}

      {/* Announcements List */}
      {announcements.length === 0 ? (
        <div className="rounded-2xl border border-sky-200/75 bg-white px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Megaphone className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-slate-900">
            Belum ada pengumuman resmi
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {isAdmin
              ? 'Gunakan formulir di atas untuk menerbitkan pengumuman pertama bagi seluruh guru dan wali kelas.'
              : 'Saat ini belum ada pengumuman yang diterbitkan oleh Admin Sekolah.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {announcements.map((item) => {
            const isImportant = item.priority === 'penting';
            return (
              <article
                key={item.id}
                className={`rounded-2xl border p-5 shadow-xs sm:p-6 ${
                  isImportant
                    ? 'border-amber-300 bg-[linear-gradient(180deg,#FFFBEB_0%,#FFFFFF_45%)]'
                    : 'border-sky-200/80 bg-[linear-gradient(180deg,#F8FBFF_0%,#FFFFFF_35%)]'
                }`}
              >
                <div
                  className={`flex flex-col gap-3 border-b pb-3.5 sm:flex-row sm:items-start sm:justify-between ${
                    isImportant ? 'border-amber-100' : 'border-sky-100'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                      {item.isPinned && (
                        <span className="inline-flex items-center gap-1 text-sky-800">
                          <Pin className="h-3.5 w-3.5" />
                          <span>Disematkan</span>
                        </span>
                      )}
                      {item.isPinned && (
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                      )}
                      {isImportant ? (
                        <span className="inline-flex items-center gap-1 text-amber-800">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span>Penting</span>
                        </span>
                      ) : (
                        <span className="text-sky-700">Informasi Umum</span>
                      )}
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-normal text-slate-500">
                        {formatDateTimeID(item.updatedAtMs || item.createdAtMs)}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-slate-900 sm:text-lg">
                      {item.title}
                    </h3>
                  </div>

                  {isAdmin && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-2.5 text-xs font-semibold text-sky-800 hover:bg-sky-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDelete(item.id)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                  {item.content}
                </div>

                <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  Diterbitkan oleh:{' '}
                  <span className="font-semibold text-slate-800">{item.authorName}</span>
                </p>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
