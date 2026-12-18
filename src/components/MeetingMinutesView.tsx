import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  FileSpreadsheet,
  FileText,
  ListChecks,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  createMeetingMinutesInFirestore,
  deleteMeetingMinutesInFirestore,
  updateMeetingMinutesInFirestore,
  type MeetingMinutesPayloadInput,
} from '../services/firestoreService';
import {
  formatIndonesianDate,
  getLocalDateISO,
  MEETING_CATEGORIES,
  type MeetingCategory,
  type MeetingFollowUpItem,
  type MeetingMinutesItem,
  type MeetingStatus,
  type SchoolSettings,
  type TeacherItem,
} from '../types';
import { formatAppErrorMessage } from '../utils/errorFormatter';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { ConfirmModal } from './ConfirmModal';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { usePrint } from './PrintProvider';
import { useToast } from './Toast';

interface MeetingMinutesViewProps {
  minutes: MeetingMinutesItem[];
  loading: boolean;
  onRefresh: () => void;
  onMinutesChange: (updater: (prev: MeetingMinutesItem[]) => MeetingMinutesItem[]) => void;
  settings: SchoolSettings;
  teachersList: TeacherItem[];
  defaultNotetakerName: string;
  canManageAll: boolean;
  uid: string;
}

type MeetingSubTab = 'list' | 'form';

interface MeetingDraft extends MeetingMinutesPayloadInput {
  id: string | null;
}

const MAX_FOLLOW_UPS = 10;

const CATEGORY_BADGE_STYLES: Record<MeetingCategory, string> = {
  'Rapat Guru': 'bg-teal-50 text-teal-800 border-teal-200',
  'Rapat Komite / Wali Murid': 'bg-sky-50 text-sky-800 border-sky-200',
  'Bimtek / Workshop': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  'KKG / Pelatihan': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Koordinasi / Briefing': 'bg-amber-50 text-amber-800 border-amber-200',
  'Pertemuan Lainnya': 'bg-slate-100 text-slate-700 border-slate-200',
};

function suggestNextMeetingNumber(
  existing: MeetingMinutesItem[],
  meetingDate: string
): string {
  const year = /^\d{4}/.test(meetingDate) ? meetingDate.slice(0, 4) : String(new Date().getFullYear());
  const sameYearCount = existing.filter((item) => item.meetingDate.startsWith(year)).length;
  const seq = String(sameYearCount + 1).padStart(3, '0');
  return `NOT-${seq}/${year}`;
}

function createEmptyDraft(
  settings: SchoolSettings,
  existing: MeetingMinutesItem[],
  defaultNotetakerName: string
): MeetingDraft {
  const today = getLocalDateISO();
  return {
    id: null,
    category: 'Rapat Guru',
    academicYear: settings.academicYear || '2026/2027',
    semester: settings.semester === 'Genap' ? 'Genap' : 'Ganjil',
    meetingNumber: suggestNextMeetingNumber(existing, today),
    title: '',
    meetingDate: today,
    startTime: '08:00',
    endTime: '10:00',
    location: 'Ruang Guru',
    chairperson: settings.principalName || '',
    notetakerName: defaultNotetakerName || '',
    participants: '',
    participantCount: 0,
    agenda: '',
    discussionSummary: '',
    decisions: '',
    followUps: [{ task: '', pic: '', dueDate: '', done: false }],
    status: 'Draf',
    principalName: settings.principalName || '',
    principalNip: settings.principalNip || '',
  };
}

function draftFromItem(item: MeetingMinutesItem): MeetingDraft {
  return {
    id: item.id,
    category: item.category,
    academicYear: item.academicYear,
    semester: item.semester,
    meetingNumber: item.meetingNumber,
    title: item.title,
    meetingDate: item.meetingDate,
    startTime: item.startTime,
    endTime: item.endTime,
    location: item.location,
    chairperson: item.chairperson,
    notetakerName: item.notetakerName,
    participants: item.participants,
    participantCount: item.participantCount,
    agenda: item.agenda,
    discussionSummary: item.discussionSummary,
    decisions: item.decisions,
    followUps:
      item.followUps.length > 0
        ? item.followUps.map((f) => ({ ...f }))
        : [{ task: '', pic: '', dueDate: '', done: false }],
    status: item.status,
    principalName: item.principalName,
    principalNip: item.principalNip,
  };
}

function cleanFollowUpsForComparison(items: MeetingFollowUpItem[]): MeetingFollowUpItem[] {
  return items
    .slice(0, MAX_FOLLOW_UPS)
    .map((f) => ({
      task: f.task.trim(),
      pic: f.pic.trim(),
      dueDate: f.dueDate.trim(),
      done: Boolean(f.done),
    }))
    .filter((f) => f.task.length > 0 || f.pic.length > 0 || f.dueDate.length > 0);
}

function isSameMeetingPayload(a: MeetingMinutesItem, b: MeetingDraft): boolean {
  const normA = JSON.stringify({
    category: a.category,
    academicYear: a.academicYear.trim(),
    semester: a.semester,
    meetingNumber: a.meetingNumber.trim(),
    title: a.title.trim(),
    meetingDate: a.meetingDate.trim(),
    startTime: a.startTime.trim(),
    endTime: a.endTime.trim(),
    location: a.location.trim(),
    chairperson: a.chairperson.trim(),
    notetakerName: a.notetakerName.trim(),
    participants: a.participants.trim(),
    participantCount: Math.max(0, Math.floor(Number(a.participantCount) || 0)),
    agenda: a.agenda.trim(),
    discussionSummary: a.discussionSummary.trim(),
    decisions: a.decisions.trim(),
    followUps: cleanFollowUpsForComparison(a.followUps),
    status: a.status,
    principalName: a.principalName.trim(),
    principalNip: a.principalNip.trim(),
  });
  const normB = JSON.stringify({
    category: b.category,
    academicYear: b.academicYear.trim(),
    semester: b.semester,
    meetingNumber: b.meetingNumber.trim(),
    title: b.title.trim(),
    meetingDate: b.meetingDate.trim(),
    startTime: b.startTime.trim(),
    endTime: b.endTime.trim(),
    location: b.location.trim(),
    chairperson: b.chairperson.trim(),
    notetakerName: b.notetakerName.trim(),
    participants: b.participants.trim(),
    participantCount: Math.max(0, Math.floor(Number(b.participantCount) || 0)),
    agenda: b.agenda.trim(),
    discussionSummary: b.discussionSummary.trim(),
    decisions: b.decisions.trim(),
    followUps: cleanFollowUpsForComparison(b.followUps),
    status: b.status,
    principalName: b.principalName.trim(),
    principalNip: b.principalNip.trim(),
  });
  return normA === normB;
}

function sortMinutes(list: MeetingMinutesItem[]): MeetingMinutesItem[] {
  return [...list].sort(
    (a, b) =>
      b.meetingDate.localeCompare(a.meetingDate) ||
      (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0)
  );
}

export const MeetingMinutesView: React.FC<MeetingMinutesViewProps> = ({
  minutes,
  loading,
  onRefresh,
  onMinutesChange,
  settings,
  teachersList,
  defaultNotetakerName,
  canManageAll,
  uid,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();

  const [subTab, setSubTab] = useState<MeetingSubTab>('list');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterYear, setFilterYear] = useState<string>('ALL');
  const [filterSemester, setFilterSemester] = useState<'ALL' | 'Ganjil' | 'Genap'>('ALL');
  const [filterCategory, setFilterCategory] = useState<'ALL' | MeetingCategory>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | MeetingStatus>('ALL');

  const [draft, setDraft] = useState<MeetingDraft>(() =>
    createEmptyDraft(settings, minutes, defaultNotetakerName)
  );
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MeetingMinutesItem | null>(null);
  const [previewItem, setPreviewItem] = useState<MeetingMinutesItem | null>(null);

  const canEditRecord = (item: MeetingMinutesItem): boolean => {
    if (canManageAll) return true;
    return Boolean(uid && item.createdBy && item.createdBy === uid);
  };

  const academicYearOptions = useMemo(() => {
    const years = new Set<string>();
    if (settings.academicYear) years.add(settings.academicYear);
    minutes.forEach((m) => {
      if (m.academicYear) years.add(m.academicYear);
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [minutes, settings.academicYear]);

  const teacherNameSuggestions = useMemo(() => {
    const names = new Set<string>();
    if (settings.principalName) names.add(settings.principalName);
    if (defaultNotetakerName) names.add(defaultNotetakerName);
    teachersList.forEach((t) => {
      if (t.name?.trim()) names.add(t.name.trim());
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'id'));
  }, [teachersList, settings.principalName, defaultNotetakerName]);

  const filteredMinutes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return minutes.filter((item) => {
      if (filterYear !== 'ALL' && item.academicYear !== filterYear) return false;
      if (filterSemester !== 'ALL' && item.semester !== filterSemester) return false;
      if (filterCategory !== 'ALL' && item.category !== filterCategory) return false;
      if (filterStatus !== 'ALL' && item.status !== filterStatus) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.meetingNumber.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.chairperson.toLowerCase().includes(q) ||
        item.notetakerName.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.agenda.toLowerCase().includes(q) ||
        item.decisions.toLowerCase().includes(q)
      );
    });
  }, [minutes, searchTerm, filterYear, filterSemester, filterCategory, filterStatus]);

  const stats = useMemo(() => {
    let finalCount = 0;
    let draftCount = 0;
    let openFollowUps = 0;
    filteredMinutes.forEach((item) => {
      if (item.status === 'Final') finalCount++;
      else draftCount++;
      item.followUps.forEach((f) => {
        if (f.task.trim() && !f.done) openFollowUps++;
      });
    });
    return {
      total: filteredMinutes.length,
      finalCount,
      draftCount,
      openFollowUps,
    };
  }, [filteredMinutes]);

  const handleOpenCreate = () => {
    setDraft(createEmptyDraft(settings, minutes, defaultNotetakerName));
    setSubTab('form');
  };

  const handleOpenEdit = (item: MeetingMinutesItem) => {
    if (!canEditRecord(item)) {
      showToast('Notulen ini dibuat oleh guru lain sehingga hanya dapat dilihat atau dicetak.', 'info');
      return;
    }
    setDraft(draftFromItem(item));
    setPreviewItem(null);
    setSubTab('form');
  };

  const handleResetForm = () => {
    if (draft.id) {
      const original = minutes.find((m) => m.id === draft.id);
      if (original) {
        setDraft(draftFromItem(original));
        return;
      }
    }
    setDraft(createEmptyDraft(settings, minutes, defaultNotetakerName));
  };

  const handleAddFollowUpRow = () => {
    setDraft((prev) => {
      if (prev.followUps.length >= MAX_FOLLOW_UPS) return prev;
      return {
        ...prev,
        followUps: [...prev.followUps, { task: '', pic: '', dueDate: '', done: false }],
      };
    });
  };

  const handleUpdateFollowUp = (
    idx: number,
    patch: Partial<MeetingFollowUpItem>
  ) => {
    setDraft((prev) => {
      const next = prev.followUps.map((row, i) => (i === idx ? { ...row, ...patch } : row));
      return { ...prev, followUps: next };
    });
  };

  const handleRemoveFollowUp = (idx: number) => {
    setDraft((prev) => {
      const filtered = prev.followUps.filter((_, i) => i !== idx);
      return {
        ...prev,
        followUps:
          filtered.length > 0
            ? filtered
            : [{ task: '', pic: '', dueDate: '', done: false }],
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const cleanTitle = draft.title.trim();
    if (!cleanTitle) {
      showToast('Judul / perihal rapat atau kegiatan wajib diisi.', 'error');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.meetingDate)) {
      showToast('Tanggal pelaksanaan belum valid.', 'error');
      return;
    }

    const payload: MeetingMinutesPayloadInput = {
      category: draft.category,
      academicYear: draft.academicYear.trim() || settings.academicYear || '2026/2027',
      semester: draft.semester,
      meetingNumber: draft.meetingNumber.trim(),
      title: cleanTitle,
      meetingDate: draft.meetingDate,
      startTime: draft.startTime.trim(),
      endTime: draft.endTime.trim(),
      location: draft.location.trim(),
      chairperson: draft.chairperson.trim(),
      notetakerName: draft.notetakerName.trim() || defaultNotetakerName,
      participants: draft.participants.trim(),
      participantCount: Math.max(0, Math.min(2000, Math.floor(Number(draft.participantCount) || 0))),
      agenda: draft.agenda.trim(),
      discussionSummary: draft.discussionSummary.trim(),
      decisions: draft.decisions.trim(),
      followUps: cleanFollowUpsForComparison(draft.followUps),
      status: draft.status,
      principalName: draft.principalName.trim() || settings.principalName || '',
      principalNip: draft.principalNip.trim() || settings.principalNip || '',
    };

    if (draft.id) {
      const existing = minutes.find((m) => m.id === draft.id);
      if (existing && !canEditRecord(existing)) {
        showToast('Anda tidak memiliki izin mengubah notulen milik pengguna lain.', 'error');
        return;
      }
      if (existing && isSameMeetingPayload(existing, draft)) {
        showToast('Tidak ada perubahan baru untuk disimpan.', 'info');
        setSubTab('list');
        return;
      }
    }

    setSaving(true);
    try {
      if (draft.id) {
        const minuteId = draft.id;
        const updated = await updateMeetingMinutesInFirestore({
          minuteId,
          uid,
          ...payload,
        });
        onMinutesChange((prev) =>
          sortMinutes(
            prev.map((item) =>
              item.id === minuteId
                ? {
                    ...item,
                    ...updated,
                  }
                : item
            )
          )
        );
        showToast('Notulen rapat berhasil diperbarui.', 'success');
      } else {
        const created = await createMeetingMinutesInFirestore({
          uid,
          ...payload,
        });
        onMinutesChange((prev) => sortMinutes([created, ...prev]));
        showToast('Notulen rapat baru berhasil disimpan.', 'success');
      }
      setSubTab('list');
    } catch (err) {
      showToast(formatAppErrorMessage(err, 'Gagal menyimpan notulen rapat.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete || deletingId) return;
    const target = confirmDelete;
    setDeletingId(target.id);
    try {
      await deleteMeetingMinutesInFirestore(target.id);
      onMinutesChange((prev) => prev.filter((item) => item.id !== target.id));
      if (previewItem?.id === target.id) setPreviewItem(null);
      if (draft.id === target.id) {
        setDraft(createEmptyDraft(settings, minutes.filter((m) => m.id !== target.id), defaultNotetakerName));
      }
      showToast('Notulen rapat telah dihapus.', 'success');
      setConfirmDelete(null);
    } catch (err) {
      showToast(formatAppErrorMessage(err, 'Gagal menghapus notulen rapat.'), 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportExcel = () => {
    if (filteredMinutes.length === 0) {
      showToast('Belum ada data notulen untuk diekspor.', 'info');
      return;
    }
    const rows = filteredMinutes.map((item, idx) => {
      const rtlText = item.followUps
        .map(
          (f, i) =>
            `${i + 1}. ${f.task}${f.pic ? ` (PIC: ${f.pic})` : ''}${f.dueDate ? ` [Batas: ${f.dueDate}]` : ''}${f.done ? ' - Selesai' : ' - Belum'}`
        )
        .join('\n');
      return {
        No: idx + 1,
        'No. Notulen': item.meetingNumber || '-',
        Kategori: item.category,
        'Tahun Ajaran': item.academicYear,
        Semester: item.semester,
        Tanggal: item.meetingDate,
        Waktu: item.startTime && item.endTime ? `${item.startTime} - ${item.endTime}` : item.startTime || '-',
        'Judul / Perihal': item.title,
        'Tempat / Media': item.location || '-',
        'Pimpinan / Narasumber': item.chairperson || '-',
        Notulis: item.notetakerName || '-',
        'Jml Peserta': item.participantCount,
        Peserta: item.participants || '-',
        Agenda: item.agenda || '-',
        'Hasil Pembahasan': item.discussionSummary || '-',
        Keputusan: item.decisions || '-',
        'Rencana Tindak Lanjut': rtlText || '-',
        Status: item.status,
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet['!cols'] = [
      { wch: 5 },
      { wch: 16 },
      { wch: 24 },
      { wch: 14 },
      { wch: 10 },
      { wch: 13 },
      { wch: 14 },
      { wch: 36 },
      { wch: 20 },
      { wch: 24 },
      { wch: 22 },
      { wch: 11 },
      { wch: 28 },
      { wch: 36 },
      { wch: 46 },
      { wch: 38 },
      { wch: 42 },
      { wch: 10 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Notulen Rapat');
    const safeYear = (filterYear === 'ALL' ? settings.academicYear : filterYear).replace(/[^0-9]/g, '-');
    XLSX.writeFile(workbook, `Notulen_Rapat_${safeYear || getLocalDateISO()}.xlsx`);
    showToast(`Berhasil mengekspor ${filteredMinutes.length} notulen ke Excel.`, 'success');
  };

  const handlePrintPreview = (item: MeetingMinutesItem) => {
    setPreviewItem(item);
    window.setTimeout(() => {
      printDocument({
        title: `Notulen_${item.meetingNumber || item.meetingDate || 'Rapat'}`,
        orientation: 'portrait',
        paperSize: 'A4',
      });
    }, 80);
  };

  const schoolLogoSrc = getSchoolLogoSrc(settings);

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
              subTab === 'list'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <FileText className="h-4 w-4" />
            Arsip Notulen
            <span
              className={`rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums ${
                subTab === 'list' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {minutes.length}
            </span>
          </button>
          <button
            type="button"
            onClick={handleOpenCreate}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
              subTab === 'form'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Plus className="h-4 w-4" />
            {draft.id && subTab === 'form' ? 'Edit Notulen' : 'Catat Notulen Baru'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            title="Muat ulang data terbaru dari server"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
          {subTab === 'list' && (
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredMinutes.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Ekspor Excel
            </button>
          )}
        </div>
      </div>

      {/* LIST / ARCHIVE VIEW */}
      {subTab === 'list' && (
        <div className="no-print space-y-4">
          {/* KPI Summary Row */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Total Notulen</span>
                <FileText className="h-4 w-4 text-teal-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-navy-900 tabular-nums">{stats.total}</p>
            </div>
            <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Status Final</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">{stats.finalCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Masih Draf</span>
                <Clock className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-amber-700 tabular-nums">{stats.draftCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Tindak Lanjut Aktif</span>
                <ListChecks className="h-4 w-4 text-sky-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-sky-700 tabular-nums">{stats.openFollowUps}</p>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
              <div className="relative lg:col-span-4">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari judul, nomor, pimpinan, lokasi..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
              <div className="lg:col-span-2">
                <select
                  value={filterYear}
                  onChange={(e) => setFilterYear(e.target.value)}
                  aria-label="Filter Tahun Ajaran"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                >
                  <option value="ALL">Semua TA</option>
                  {academicYearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <select
                  value={filterSemester}
                  onChange={(e) => setFilterSemester(e.target.value as 'ALL' | 'Ganjil' | 'Genap')}
                  aria-label="Filter Semester"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                >
                  <option value="ALL">Semua Semester</option>
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value as 'ALL' | MeetingCategory)}
                  aria-label="Filter Kategori"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                >
                  <option value="ALL">Semua Kategori</option>
                  {MEETING_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value as 'ALL' | MeetingStatus)}
                  aria-label="Filter Status"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                >
                  <option value="ALL">Semua Status</option>
                  <option value="Final">Final</option>
                  <option value="Draf">Draf</option>
                </select>
              </div>
            </div>
          </div>

          {/* Records Table / Cards */}
          <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
            {loading && minutes.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-14 text-slate-500">
                <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
                <p className="text-sm font-medium">Memuat arsip notulen rapat...</p>
              </div>
            ) : filteredMinutes.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                  <FileText className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-navy-900">
                    {minutes.length === 0
                      ? 'Belum ada catatan notulen rapat'
                      : 'Tidak ada notulen yang cocok dengan filter'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {minutes.length === 0
                      ? 'Klik tombol "Catat Notulen Baru" untuk mulai merekam hasil rapat, bimtek, atau pertemuan.'
                      : 'Ubah kata kunci pencarian atau pilih filter lainnya.'}
                  </p>
                </div>
                {minutes.length === 0 && (
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <Plus className="h-4 w-4" />
                    Catat Notulen Baru
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold uppercase tracking-wide text-slate-600">
                        <th className="px-4 py-3">Tanggal & Nomor</th>
                        <th className="px-4 py-3">Judul / Kegiatan</th>
                        <th className="px-4 py-3">Kategori</th>
                        <th className="px-4 py-3">Pimpinan & Notulis</th>
                        <th className="px-4 py-3 text-center">RTL</th>
                        <th className="px-4 py-3 text-center">Status</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredMinutes.map((item) => {
                        const editable = canEditRecord(item);
                        const totalRtl = item.followUps.filter((f) => f.task.trim()).length;
                        const doneRtl = item.followUps.filter((f) => f.task.trim() && f.done).length;
                        return (
                          <tr key={item.id} className="transition-colors hover:bg-slate-50/70">
                            <td className="px-4 py-3.5 align-top whitespace-nowrap">
                              <p className="font-semibold text-navy-900 tabular-nums">
                                {item.meetingDate ? formatIndonesianDate(item.meetingDate) : '-'}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                                {item.meetingNumber || 'Tanpa nomor'}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 align-top">
                              <button
                                type="button"
                                onClick={() => setPreviewItem(item)}
                                className="text-left font-semibold text-navy-900 hover:text-teal-700"
                              >
                                {item.title}
                              </button>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                                {item.location && (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="h-3 w-3" />
                                    {item.location}
                                  </span>
                                )}
                                {item.participantCount > 0 && (
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Users className="h-3 w-3" />
                                    {item.participantCount} peserta
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 align-top whitespace-nowrap">
                              <span
                                className={`inline-block rounded-md border px-2 py-0.5 text-xs font-medium ${CATEGORY_BADGE_STYLES[item.category]}`}
                              >
                                {item.category}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 align-top text-xs text-slate-600">
                              <p className="font-medium text-slate-800">{item.chairperson || '-'}</p>
                              <p className="mt-0.5 text-slate-500">Notulis: {item.notetakerName || '-'}</p>
                            </td>
                            <td className="px-4 py-3.5 text-center align-top whitespace-nowrap text-xs tabular-nums">
                              {totalRtl > 0 ? (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold ${
                                    doneRtl === totalRtl
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-sky-50 text-sky-700'
                                  }`}
                                >
                                  {doneRtl}/{totalRtl}
                                </span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-center align-top whitespace-nowrap">
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${
                                  item.status === 'Final'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {item.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right align-top whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setPreviewItem(item)}
                                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-navy-900"
                                  title="Lihat Detail"
                                  aria-label="Lihat Detail"
                                >
                                  <Eye className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handlePrintPreview(item)}
                                  className="rounded-lg p-1.5 text-slate-600 hover:bg-teal-50 hover:text-teal-700"
                                  title="Cetak A4"
                                  aria-label="Cetak A4"
                                >
                                  <Printer className="h-4 w-4" />
                                </button>
                                {editable ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEdit(item)}
                                      className="rounded-lg p-1.5 text-slate-600 hover:bg-sky-50 hover:text-sky-700"
                                      title="Edit Notulen"
                                      aria-label="Edit Notulen"
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDelete(item)}
                                      className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                                      title="Hapus Notulen"
                                      aria-label="Hapus Notulen"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  </>
                                ) : (
                                  <span
                                    className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-1 text-[11px] font-medium text-slate-500"
                                    title="Hanya pembuat notulen atau Admin/Kepala Sekolah yang dapat mengubah"
                                  >
                                    <Lock className="h-3 w-3" />
                                    Baca
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="divide-y divide-slate-100 md:hidden">
                  {filteredMinutes.map((item) => {
                    const editable = canEditRecord(item);
                    return (
                      <div key={item.id} className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span
                              className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-medium ${CATEGORY_BADGE_STYLES[item.category]}`}
                            >
                              {item.category}
                            </span>
                            <h3 className="mt-1.5 text-sm font-bold text-navy-900">{item.title}</h3>
                          </div>
                          <span
                            className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              item.status === 'Final'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {item.meetingDate ? formatIndonesianDate(item.meetingDate) : '-'}
                          </span>
                          {item.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {item.location}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600">
                          Pimpinan: <span className="font-medium">{item.chairperson || '-'}</span> · Notulis:{' '}
                          <span className="font-medium">{item.notetakerName || '-'}</span>
                        </p>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Detail
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintPreview(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Cetak
                          </button>
                          {editable && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-50"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(item)}
                                className="ml-auto rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                                aria-label="Hapus Notulen"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* CREATE / EDIT FORM */}
      {subTab === 'form' && (
        <form onSubmit={handleSave} className="no-print space-y-5">
          <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-navy-900">
                  {draft.id ? 'Edit Notulen Rapat / Kegiatan' : 'Catat Notulen Rapat / Kegiatan Baru'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Isi rincian rapat, pertemuan, bimtek, atau koordinasi lalu tekan Simpan.
                </p>
              </div>
              <span
                className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                  draft.status === 'Final'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                Status: {draft.status}
              </span>
            </div>

            <datalist id="meeting-teacher-suggestions">
              {teacherNameSuggestions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-4">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Kategori Kegiatan
                </label>
                <select
                  value={draft.category}
                  onChange={(e) => setDraft((p) => ({ ...p, category: e.target.value as MeetingCategory }))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                >
                  {MEETING_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nomor Notulen
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.meetingNumber}
                  onChange={(e) => setDraft((p) => ({ ...p, meetingNumber: e.target.value }))}
                  placeholder="NOT-001/2026"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
              <div className="md:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tahun Ajaran
                </label>
                <input
                  type="text"
                  maxLength={30}
                  value={draft.academicYear}
                  onChange={(e) => setDraft((p) => ({ ...p, academicYear: e.target.value }))}
                  placeholder="2026/2027"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Semester</label>
                <select
                  value={draft.semester}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, semester: e.target.value === 'Genap' ? 'Genap' : 'Ganjil' }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>

              <div className="md:col-span-12">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Judul / Perihal Rapat atau Kegiatan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={draft.title}
                  onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Contoh: Rapat Persiapan Asesmen Sumatif Akhir Semester Genap"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>

              <div className="md:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tanggal Pelaksanaan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={draft.meetingDate}
                  onChange={(e) => setDraft((p) => ({ ...p, meetingDate: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Jam Mulai</label>
                <input
                  type="time"
                  value={draft.startTime}
                  onChange={(e) => setDraft((p) => ({ ...p, startTime: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Jam Selesai</label>
                <input
                  type="time"
                  value={draft.endTime}
                  onChange={(e) => setDraft((p) => ({ ...p, endTime: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
              <div className="md:col-span-5">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tempat / Media Pelaksanaan
                </label>
                <input
                  type="text"
                  maxLength={150}
                  value={draft.location}
                  onChange={(e) => setDraft((p) => ({ ...p, location: e.target.value }))}
                  placeholder="Contoh: Ruang Guru / Aula / Zoom Meeting"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>

              <div className="md:col-span-5">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Pimpinan Rapat / Narasumber
                </label>
                <input
                  type="text"
                  list="meeting-teacher-suggestions"
                  maxLength={120}
                  value={draft.chairperson}
                  onChange={(e) => setDraft((p) => ({ ...p, chairperson: e.target.value }))}
                  placeholder="Nama pimpinan rapat atau narasumber"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
              <div className="md:col-span-5">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Notulis</label>
                <input
                  type="text"
                  list="meeting-teacher-suggestions"
                  maxLength={120}
                  value={draft.notetakerName}
                  onChange={(e) => setDraft((p) => ({ ...p, notetakerName: e.target.value }))}
                  placeholder="Nama pencatat notulen"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Jml. Peserta
                </label>
                <input
                  type="number"
                  min={0}
                  max={2000}
                  value={draft.participantCount}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      participantCount: Math.max(0, Math.min(2000, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 tabular-nums focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>

              <div className="md:col-span-12">
                <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Daftar / Unsur Peserta Hadir</span>
                  <span className="font-normal text-slate-400 tabular-nums">
                    {draft.participants.length}/800
                  </span>
                </label>
                <textarea
                  rows={2}
                  maxLength={800}
                  value={draft.participants}
                  onChange={(e) => setDraft((p) => ({ ...p, participants: e.target.value }))}
                  placeholder="Contoh: Kepala Sekolah, seluruh dewan guru kelas dan mapel, operator sekolah, serta tenaga kependidikan."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
            </div>
          </div>

          {/* Substance Section */}
          <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
            <h3 className="border-b border-slate-100 pb-2 text-sm font-bold text-navy-900">
              Isi & Hasil Pertemuan
            </h3>
            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Agenda / Susunan Acara</span>
                <span className="font-normal text-slate-400 tabular-nums">{draft.agenda.length}/1500</span>
              </label>
              <textarea
                rows={3}
                maxLength={1500}
                value={draft.agenda}
                onChange={(e) => setDraft((p) => ({ ...p, agenda: e.target.value }))}
                placeholder={'1. Pembukaan\n2. Pengarahan Kepala Sekolah\n3. Pembahasan pokok materi\n4. Tanya jawab & penutup'}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Hasil Pembahasan / Ringkasan Materi Bimtek</span>
                <span className="font-normal text-slate-400 tabular-nums">
                  {draft.discussionSummary.length}/4000
                </span>
              </label>
              <textarea
                rows={6}
                maxLength={4000}
                value={draft.discussionSummary}
                onChange={(e) => setDraft((p) => ({ ...p, discussionSummary: e.target.value }))}
                placeholder="Catat poin-poin penting hasil diskusi, paparan narasumber, atau materi bimtek secara ringkas dan jelas."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Keputusan / Kesepakatan</span>
                <span className="font-normal text-slate-400 tabular-nums">
                  {draft.decisions.length}/2500
                </span>
              </label>
              <textarea
                rows={4}
                maxLength={2500}
                value={draft.decisions}
                onChange={(e) => setDraft((p) => ({ ...p, decisions: e.target.value }))}
                placeholder="Tuliskan kesimpulan akhir atau keputusan bersama yang telah disepakati."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>

          {/* Follow-up Action Plan (RTL) */}
          <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div>
                <h3 className="text-sm font-bold text-navy-900">
                  Rencana Tindak Lanjut (RTL)
                </h3>
                <p className="text-xs text-slate-500">Maksimal {MAX_FOLLOW_UPS} butir tindak lanjut.</p>
              </div>
              <button
                type="button"
                onClick={handleAddFollowUpRow}
                disabled={draft.followUps.length >= MAX_FOLLOW_UPS}
                className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Baris
              </button>
            </div>

            <div className="space-y-2.5">
              {draft.followUps.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 md:grid-cols-12"
                >
                  <div className="md:col-span-5">
                    <input
                      type="text"
                      maxLength={200}
                      value={row.task}
                      onChange={(e) => handleUpdateFollowUp(idx, { task: e.target.value })}
                      placeholder={`Tugas / tindak lanjut #${idx + 1}`}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <input
                      type="text"
                      list="meeting-teacher-suggestions"
                      maxLength={100}
                      value={row.pic}
                      onChange={(e) => handleUpdateFollowUp(idx, { pic: e.target.value })}
                      placeholder="Penanggung jawab (PIC)"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <input
                      type="date"
                      value={row.dueDate}
                      onChange={(e) => handleUpdateFollowUp(idx, { dueDate: e.target.value })}
                      aria-label={`Batas waktu tindak lanjut ${idx + 1}`}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 md:col-span-2 md:justify-end">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={row.done}
                        onChange={(e) => handleUpdateFollowUp(idx, { done: e.target.checked })}
                        className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-500"
                      />
                      Selesai
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemoveFollowUp(idx)}
                      className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Hapus baris"
                      aria-label="Hapus baris"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Status & Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-slate-700">Status Dokumen:</span>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5">
                {(['Draf', 'Final'] as MeetingStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, status: st }))}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      draft.status === st
                        ? st === 'Final'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500 text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetForm}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => setSubTab('list')}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {draft.id ? 'Simpan Perubahan' : 'Simpan Notulen'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* DETAIL / PRINTABLE PREVIEW MODAL */}
      {previewItem && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-[2px] sm:p-6"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-navy-900 sm:text-base">
                  Detail Notulen Rapat
                </h2>
                <p className="text-xs text-slate-500">
                  {previewItem.meetingNumber || 'Tanpa nomor'} · {previewItem.category}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    printDocument({
                      title: `Notulen_${previewItem.meetingNumber || previewItem.meetingDate || 'Rapat'}`,
                      orientation: 'portrait',
                      paperSize: 'A4',
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Cetak A4
                </button>
                {canEditRecord(previewItem) && (
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(previewItem)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                  aria-label="Tutup"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-5 sm:p-7 space-y-5 text-sm text-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-md border px-2.5 py-0.5 text-xs font-semibold ${CATEGORY_BADGE_STYLES[previewItem.category]}`}
                >
                  {previewItem.category}
                </span>
                <span
                  className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${
                    previewItem.status === 'Final'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {previewItem.status}
                </span>
                <span className="text-xs text-slate-500">
                  TA {previewItem.academicYear} · Semester {previewItem.semester}
                </span>
              </div>

              <h3 className="text-lg font-bold text-navy-900">{previewItem.title}</h3>

              <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-slate-500">Hari / Tanggal:</span>{' '}
                  <span className="font-medium text-slate-900">
                    {previewItem.meetingDate ? formatIndonesianDate(previewItem.meetingDate) : '-'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-500">Waktu:</span>{' '}
                  <span className="font-medium text-slate-900">
                    {previewItem.startTime || '-'}
                    {previewItem.endTime ? ` s.d. ${previewItem.endTime}` : ''}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-500">Tempat / Media:</span>{' '}
                  <span className="font-medium text-slate-900">{previewItem.location || '-'}</span>
                </div>
                <div>
                  <span className="font-semibold text-slate-500">Jumlah Peserta:</span>{' '}
                  <span className="font-medium text-slate-900 tabular-nums">
                    {previewItem.participantCount} orang
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-500">Pimpinan / Narasumber:</span>{' '}
                  <span className="font-medium text-slate-900">{previewItem.chairperson || '-'}</span>
                </div>
                <div>
                  <span className="font-semibold text-slate-500">Notulis:</span>{' '}
                  <span className="font-medium text-slate-900">{previewItem.notetakerName || '-'}</span>
                </div>
                {previewItem.participants && (
                  <div className="sm:col-span-2">
                    <span className="font-semibold text-slate-500">Peserta:</span>{' '}
                    <span className="text-slate-900">{previewItem.participants}</span>
                  </div>
                )}
              </div>

              {previewItem.agenda && (
                <div>
                  <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Agenda / Susunan Acara
                  </h4>
                  <p className="whitespace-pre-line rounded-lg border border-slate-100 bg-white p-3 leading-relaxed">
                    {previewItem.agenda}
                  </p>
                </div>
              )}

              <div>
                <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  Hasil Pembahasan / Materi
                </h4>
                <p className="whitespace-pre-line rounded-lg border border-slate-100 bg-white p-3 leading-relaxed">
                  {previewItem.discussionSummary || '-'}
                </p>
              </div>

              <div>
                <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  Keputusan / Kesepakatan
                </h4>
                <p className="whitespace-pre-line rounded-lg border border-teal-100 bg-teal-50/40 p-3 leading-relaxed">
                  {previewItem.decisions || '-'}
                </p>
              </div>

              {previewItem.followUps.length > 0 && (
                <div>
                  <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Rencana Tindak Lanjut (RTL)
                  </h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                          <th className="px-3 py-2 w-8 text-center">No</th>
                          <th className="px-3 py-2">Tindak Lanjut</th>
                          <th className="px-3 py-2">PIC</th>
                          <th className="px-3 py-2 whitespace-nowrap">Batas Waktu</th>
                          <th className="px-3 py-2 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {previewItem.followUps.map((f, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 text-center tabular-nums">{idx + 1}</td>
                            <td className="px-3 py-2">{f.task || '-'}</td>
                            <td className="px-3 py-2">{f.pic || '-'}</td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                              {f.dueDate ? formatIndonesianDate(f.dueDate) : '-'}
                            </td>
                            <td className="px-3 py-2 text-center">
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 font-semibold ${
                                  f.done
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {f.done ? 'Selesai' : 'Proses'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* A4 PRINT SHEET */}
      {previewItem && (
        <div className="print-only hidden print:block text-black">
          <div className="mx-auto max-w-[210mm] p-6 font-serif text-[11pt] leading-relaxed">
            {/* School Header / Kop */}
            <div className="mb-4 flex items-center gap-4 border-b-4 border-double border-black pb-3">
              <img
                src={schoolLogoSrc}
                alt="Logo Sekolah"
                className="h-16 w-16 shrink-0 object-contain"
              />
              <div className="flex-1 text-center">
                <p className="text-[12pt] font-bold uppercase tracking-wide">{settings.schoolName}</p>
                {settings.schoolAddress && (
                  <p className="text-[9.5pt]">{settings.schoolAddress}</p>
                )}
                <p className="text-[9.5pt]">{settings.city}</p>
              </div>
              <div className="w-16 shrink-0" />
            </div>

            <div className="mb-4 text-center">
              <h2 className="text-[13pt] font-bold uppercase underline">NOTULEN RAPAT / KEGIATAN</h2>
              {previewItem.meetingNumber && (
                <p className="mt-0.5 text-[10pt]">Nomor: {previewItem.meetingNumber}</p>
              )}
            </div>

            <table className="mb-4 w-full border-collapse text-[10.5pt]">
              <tbody>
                <tr>
                  <td className="w-44 py-0.5 font-semibold">Jenis / Kategori</td>
                  <td className="w-3 py-0.5">:</td>
                  <td className="py-0.5">{previewItem.category}</td>
                </tr>
                <tr>
                  <td className="py-0.5 font-semibold">Perihal / Judul</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5 font-bold">{previewItem.title}</td>
                </tr>
                <tr>
                  <td className="py-0.5 font-semibold">Tahun Ajaran / Semester</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">
                    {previewItem.academicYear} / {previewItem.semester}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 font-semibold">Tanggal Pelaksanaan</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">
                    {previewItem.meetingDate ? formatIndonesianDate(previewItem.meetingDate) : '-'}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 font-semibold">Waktu</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">
                    {previewItem.startTime || '-'}
                    {previewItem.endTime ? ` s.d. ${previewItem.endTime}` : ''} WIB
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 font-semibold">Tempat / Media</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">{previewItem.location || '-'}</td>
                </tr>
                <tr>
                  <td className="py-0.5 font-semibold">Pimpinan / Narasumber</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">{previewItem.chairperson || '-'}</td>
                </tr>
                <tr>
                  <td className="py-0.5 font-semibold">Notulis</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">{previewItem.notetakerName || '-'}</td>
                </tr>
                <tr>
                  <td className="py-0.5 font-semibold">Peserta ({previewItem.participantCount} orang)</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">{previewItem.participants || '-'}</td>
                </tr>
              </tbody>
            </table>

            {previewItem.agenda && (
              <div className="mb-3">
                <p className="font-bold">A. Agenda / Susunan Acara</p>
                <p className="mt-1 whitespace-pre-line pl-4">{previewItem.agenda}</p>
              </div>
            )}

            <div className="mb-3">
              <p className="font-bold">B. Hasil Pembahasan / Ringkasan Materi</p>
              <p className="mt-1 whitespace-pre-line pl-4">{previewItem.discussionSummary || '-'}</p>
            </div>

            <div className="mb-4">
              <p className="font-bold">C. Keputusan / Kesepakatan</p>
              <p className="mt-1 whitespace-pre-line pl-4">{previewItem.decisions || '-'}</p>
            </div>

            {previewItem.followUps.length > 0 && (
              <div className="mb-6">
                <p className="mb-1.5 font-bold">D. Rencana Tindak Lanjut (RTL)</p>
                <table className="w-full border-collapse border border-black text-[9.5pt]">
                  <thead>
                    <tr>
                      <th className="w-8 border border-black px-2 py-1 text-center">No</th>
                      <th className="border border-black px-2 py-1 text-left">Tindak Lanjut</th>
                      <th className="w-36 border border-black px-2 py-1 text-left">PIC</th>
                      <th className="w-28 border border-black px-2 py-1 text-center">Batas Waktu</th>
                      <th className="w-20 border border-black px-2 py-1 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewItem.followUps.map((f, idx) => (
                      <tr key={idx}>
                        <td className="border border-black px-2 py-1 text-center">{idx + 1}</td>
                        <td className="border border-black px-2 py-1">{f.task || '-'}</td>
                        <td className="border border-black px-2 py-1">{f.pic || '-'}</td>
                        <td className="border border-black px-2 py-1 text-center">
                          {f.dueDate ? formatIndonesianDate(f.dueDate) : '-'}
                        </td>
                        <td className="border border-black px-2 py-1 text-center">
                          {f.done ? 'Selesai' : 'Proses'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-8 grid grid-cols-2 gap-8 text-[10.5pt]">
              <div className="text-center">
                <p>Mengetahui,</p>
                <p>Kepala Sekolah</p>
                <div className="relative mx-auto my-2 flex h-16 items-center justify-center">
                  <PrincipalSignatureImage settings={settings} align="center" />
                </div>
                <p className="font-bold underline">
                  {previewItem.principalName || settings.principalName || '...........................'}
                </p>
                <p className="text-[9.5pt]">
                  NIP. {previewItem.principalNip || settings.principalNip || '-'}
                </p>
              </div>
              <div className="text-center">
                <p>
                  {settings.city},{' '}
                  {previewItem.meetingDate ? formatIndonesianDate(previewItem.meetingDate) : ''}
                </p>
                <p>Notulis</p>
                <div className="my-2 h-16" />
                <p className="font-bold underline">
                  {previewItem.notetakerName || '...........................'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Hapus Notulen Rapat"
        message={
          confirmDelete ? (
            <>
              Hapus notulen <strong>{confirmDelete.title}</strong> ({confirmDelete.meetingDate}) secara permanen?
            </>
          ) : (
            ''
          )
        }
        buttons={[
          { label: 'Batal', variant: 'secondary' },
          {
            label: deletingId ? 'Menghapus...' : 'Ya, Hapus',
            variant: 'danger',
            onClick: handleConfirmDelete,
          },
        ]}
        onClose={() => setConfirmDelete(null)}
      />
    </div>
  );
};
