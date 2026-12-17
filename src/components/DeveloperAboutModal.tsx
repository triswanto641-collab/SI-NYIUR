import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Building2,
  Calendar,
  Edit3,
  GraduationCap,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Quote,
  Save,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  DEVELOPER_PHOTO_URL,
  type DeveloperProfile,
} from '../types';
import { useToast } from './Toast';
import { formatAppErrorMessage } from '../utils/errorFormatter';

interface DeveloperAboutModalProps {
  open: boolean;
  onClose: () => void;
  developerProfile: DeveloperProfile;
  isDeveloperAccount: boolean;
  onSaveDeveloperProfile: (
    nextProfile: Omit<DeveloperProfile, 'schoolId' | 'updatedAtMs'>
  ) => Promise<void>;
}

export const DeveloperAboutModal: React.FC<DeveloperAboutModalProps> = ({
  open,
  onClose,
  developerProfile,
  isDeveloperAccount,
  onSaveDeveloperProfile,
}) => {
  const { showToast } = useToast();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [greeting, setGreeting] = useState(developerProfile.greeting);
  const [fullName, setFullName] = useState(developerProfile.fullName);
  const [educations, setEducations] = useState<string[]>(
    developerProfile.educations.length > 0 ? developerProfile.educations : ['']
  );
  const [roleTitle, setRoleTitle] = useState(developerProfile.roleTitle);
  const [institution, setInstitution] = useState(developerProfile.institution);
  const [domicile, setDomicile] = useState(developerProfile.domicile);
  const [visionNote, setVisionNote] = useState(developerProfile.visionNote);
  const [phone, setPhone] = useState(developerProfile.phone);
  const [email, setEmail] = useState(developerProfile.email);
  const [appCreatedDate, setAppCreatedDate] = useState(developerProfile.appCreatedDate);

  useEffect(() => {
    if (!open) {
      setEditing(false);
      return;
    }
    setGreeting(developerProfile.greeting);
    setFullName(developerProfile.fullName);
    setEducations(
      developerProfile.educations.length > 0 ? [...developerProfile.educations] : ['']
    );
    setRoleTitle(developerProfile.roleTitle);
    setInstitution(developerProfile.institution);
    setDomicile(developerProfile.domicile);
    setVisionNote(developerProfile.visionNote);
    setPhone(developerProfile.phone);
    setEmail(developerProfile.email);
    setAppCreatedDate(developerProfile.appCreatedDate);
  }, [open, developerProfile]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleAddEducation = () => {
    if (educations.length >= 10) {
      showToast('Maksimal 10 riwayat pendidikan dapat ditambahkan.', 'info');
      return;
    }
    setEducations((prev) => [...prev, '']);
  };

  const handleEducationChange = (index: number, value: string) => {
    setEducations((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  };

  const handleRemoveEducation = (index: number) => {
    setEducations((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      return next.length > 0 ? next : [''];
    });
  };

  const handleCancelEdit = () => {
    setGreeting(developerProfile.greeting);
    setFullName(developerProfile.fullName);
    setEducations(
      developerProfile.educations.length > 0 ? [...developerProfile.educations] : ['']
    );
    setRoleTitle(developerProfile.roleTitle);
    setInstitution(developerProfile.institution);
    setDomicile(developerProfile.domicile);
    setVisionNote(developerProfile.visionNote);
    setPhone(developerProfile.phone);
    setEmail(developerProfile.email);
    setAppCreatedDate(developerProfile.appCreatedDate);
    setEditing(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDeveloperAccount) {
      showToast('Hanya akun inisiator yang dapat mengedit informasi ini.', 'error');
      return;
    }
    const cleanFullName = fullName.trim();
    if (!cleanFullName) {
      showToast('Nama Lengkap & Gelar inisiator tidak boleh kosong.', 'error');
      return;
    }

    const cleanEducations = educations
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 10);

    setSaving(true);
    try {
      await onSaveDeveloperProfile({
        greeting: greeting.trim(),
        fullName: cleanFullName,
        educations: cleanEducations,
        roleTitle: roleTitle.trim(),
        institution: institution.trim(),
        domicile: domicile.trim(),
        visionNote: visionNote.trim(),
        phone: phone.trim(),
        email: email.trim(),
        appCreatedDate: appCreatedDate.trim(),
      });
      showToast('Sambutan & biodata inisiator berhasil disimpan.', 'success');
      setEditing(false);
    } catch (err) {
      console.error('Save developer profile error:', err);
      showToast(
        formatAppErrorMessage(err, 'Gagal menyimpan sambutan & biodata inisiator.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const displayEducations =
    developerProfile.educations.filter((item) => item.trim().length > 0);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tentang-aplikasi-title"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-navy-900 px-5 py-4 text-white sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
              Tentang Aplikasi · Versi {APP_VERSION}
            </p>
            <h3
              id="tentang-aplikasi-title"
              className="mt-0.5 truncate text-base font-bold tracking-tight sm:text-lg"
            >
              Sambutan &amp; Biodata Inisiator Aplikasi SI-NYIUR
            </h3>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isDeveloperAccount && !editing && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-semibold text-white ring-1 ring-white/25 transition-colors hover:bg-white/25"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Edit Profil</span>
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Tutup jendela Tentang Aplikasi"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {editing && isDeveloperAccount ? (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4">
                <label
                  htmlFor="dev-greeting-input"
                  className="block text-xs font-bold uppercase tracking-wide text-navy-900"
                >
                  Sambutan Inisiator Aplikasi SI-NYIUR
                </label>
                <textarea
                  id="dev-greeting-input"
                  rows={5}
                  maxLength={2500}
                  value={greeting}
                  onChange={(e) => setGreeting(e.target.value)}
                  placeholder="Tuliskan kata sambutan inisiator aplikasi SI-NYIUR..."
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm leading-relaxed text-slate-800 focus:border-navy-900 focus:outline-none"
                />
                <p className="mt-1 text-right font-mono text-[11px] text-slate-500">
                  {greeting.length}/2500
                </p>
              </div>

              <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wide text-navy-900">
                  Biodata Inisiator
                </h4>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="dev-fullname-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Nama Lengkap &amp; Gelar <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="dev-fullname-input"
                      type="text"
                      required
                      maxLength={120}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-900 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-slate-700">
                        Pendidikan (dapat diisi lebih dari 1)
                      </label>
                      <button
                        type="button"
                        onClick={handleAddEducation}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-navy-200 bg-white px-2.5 text-[11px] font-semibold text-navy-800 hover:bg-navy-50"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Tambah Pendidikan</span>
                      </button>
                    </div>
                    <div className="mt-1.5 space-y-2">
                      {educations.map((edu, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className="w-5 shrink-0 text-right font-mono text-xs font-semibold text-slate-500">
                            {idx + 1}.
                          </span>
                          <input
                            type="text"
                            maxLength={160}
                            value={edu}
                            onChange={(e) => handleEducationChange(idx, e.target.value)}
                            placeholder={`Contoh: S1 Ilmu Pemerintahan — Universitas ...`}
                            className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveEducation(idx)}
                            title="Hapus baris pendidikan ini"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="dev-role-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Peran / Jabatan
                    </label>
                    <input
                      id="dev-role-input"
                      type="text"
                      maxLength={120}
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-900 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="dev-institution-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Instansi / Satuan Pendidikan
                    </label>
                    <input
                      id="dev-institution-input"
                      type="text"
                      maxLength={160}
                      value={institution}
                      onChange={(e) => setInstitution(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-900 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="dev-domicile-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Domisili / Wilayah
                    </label>
                    <input
                      id="dev-domicile-input"
                      type="text"
                      maxLength={160}
                      value={domicile}
                      onChange={(e) => setDomicile(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-900 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="dev-created-date-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Tanggal Aplikasi Dibuat
                    </label>
                    <input
                      id="dev-created-date-input"
                      type="text"
                      maxLength={60}
                      value={appCreatedDate}
                      onChange={(e) => setAppCreatedDate(e.target.value)}
                      placeholder="Contoh: 10 Oktober 2026"
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-900 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="dev-phone-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      No Hp
                    </label>
                    <input
                      id="dev-phone-input"
                      type="text"
                      maxLength={40}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Contoh: 08xxxxxxxxxx"
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-900 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="dev-email-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Email
                    </label>
                    <input
                      id="dev-email-input"
                      type="text"
                      maxLength={160}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-900 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="dev-vision-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Visi / Catatan Singkat
                    </label>
                    <textarea
                      id="dev-vision-input"
                      rows={3}
                      maxLength={1000}
                      value={visionNote}
                      onChange={(e) => setVisionNote(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 focus:border-navy-900 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleCancelEdit}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Sambutan Inisiator Aplikasi SI-NYIUR */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  <div className="flex shrink-0 items-center gap-3.5 sm:block">
                    <div className="h-24 w-20 overflow-hidden rounded-xl border border-navy-200 bg-gradient-to-b from-navy-50 to-slate-100 shadow-xs sm:h-28 sm:w-24">
                      <img
                        src={DEVELOPER_PHOTO_URL}
                        alt={`Foto Inisiator ${developerProfile.fullName}`}
                        width={96}
                        height={112}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover object-top"
                      />
                    </div>
                    <div className="sm:hidden">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-700">
                        Sambutan Inisiator Aplikasi SI-NYIUR
                      </p>
                      <h4 className="mt-0.5 text-sm font-bold text-navy-900">
                        {developerProfile.fullName}
                      </h4>
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="hidden items-center gap-1.5 sm:flex">
                      <Quote className="h-3.5 w-3.5 text-navy-700" />
                      <p className="text-xs font-bold uppercase tracking-wide text-navy-800">
                        Sambutan Inisiator Aplikasi SI-NYIUR
                      </p>
                    </div>
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {developerProfile.greeting || '-'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Biodata Inisiator */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
                <div className="mb-3.5 flex items-center justify-between border-b border-slate-200 pb-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-navy-900">
                    Biodata Inisiator
                  </h4>
                  {!isDeveloperAccount && (
                    <span className="text-[11px] font-medium text-slate-500">
                      Mode Baca (Hanya Inisiator dapat menyunting)
                    </span>
                  )}
                </div>

                <dl className="divide-y divide-slate-100 text-sm">
                  <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
                    <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <User className="h-3.5 w-3.5 shrink-0 text-navy-700" />
                      <span>Nama Lengkap &amp; Gelar</span>
                    </dt>
                    <dd className="font-semibold text-navy-900 sm:col-span-2">
                      {developerProfile.fullName || '-'}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
                    <dt className="flex items-start gap-1.5 pt-0.5 text-xs font-semibold text-slate-500">
                      <GraduationCap className="h-3.5 w-3.5 shrink-0 text-navy-700" />
                      <span>Pendidikan</span>
                    </dt>
                    <dd className="text-slate-800 sm:col-span-2">
                      {displayEducations.length > 1 ? (
                        <ul className="list-disc space-y-1 pl-4">
                          {displayEducations.map((edu, idx) => (
                            <li key={idx}>{edu}</li>
                          ))}
                        </ul>
                      ) : (
                        <span>{displayEducations[0] || '-'}</span>
                      )}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
                    <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <Briefcase className="h-3.5 w-3.5 shrink-0 text-navy-700" />
                      <span>Peran / Jabatan</span>
                    </dt>
                    <dd className="text-slate-800 sm:col-span-2">
                      {developerProfile.roleTitle || '-'}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
                    <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-navy-700" />
                      <span>Instansi / Satuan Pendidikan</span>
                    </dt>
                    <dd className="text-slate-800 sm:col-span-2">
                      {developerProfile.institution || '-'}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
                    <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-navy-700" />
                      <span>Domisili / Wilayah</span>
                    </dt>
                    <dd className="text-slate-800 sm:col-span-2">
                      {developerProfile.domicile || '-'}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
                    <dt className="flex items-start gap-1.5 pt-0.5 text-xs font-semibold text-slate-500">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-navy-700" />
                      <span>Visi / Catatan Singkat</span>
                    </dt>
                    <dd className="whitespace-pre-line leading-relaxed text-slate-800 sm:col-span-2">
                      {developerProfile.visionNote || '-'}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
                    <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-navy-700" />
                      <span>No Hp</span>
                    </dt>
                    <dd className="font-mono text-slate-800 sm:col-span-2">
                      {developerProfile.phone || '-'}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
                    <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-navy-700" />
                      <span>Email</span>
                    </dt>
                    <dd className="font-mono text-slate-800 sm:col-span-2">
                      {developerProfile.email || '-'}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
                    <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-navy-700" />
                      <span>Tanggal Aplikasi Dibuat</span>
                    </dt>
                    <dd className="text-slate-800 sm:col-span-2">
                      {developerProfile.appCreatedDate || '-'}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
