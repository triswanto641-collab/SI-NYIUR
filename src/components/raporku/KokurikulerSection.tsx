import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Edit3,
  FileText,
  Loader2,
  Lock,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  deleteKokurikulerActivityInFirestore,
  deleteKokurikulerRecordInFirestore,
  saveKokurikulerActivityInFirestore,
  saveKokurikulerRecordInFirestore,
  toggleKokurikulerActivityStatusInFirestore,
} from '../../services/firestoreService';
import {
  findKokurikulerPresetCategory,
  KOKURIKULER_PRESET_CATEGORIES,
  PROFIL_LULUSAN_DIMENSI,
  type ClassName,
  type KokurikulerActivity,
  type KokurikulerPresetItem,
  type KokurikulerStudentRecord,
  type KokurikulerSubTab,
  type SchoolSettings,
  type Student,
} from '../../types';
import { callKokurikulerNarrativeApi } from '../../utils/modulApi';
import { ConfirmModal, type ConfirmModalButton } from '../ConfirmModal';
import { useToast } from '../Toast';

interface KokurikulerSectionProps {
  settings: SchoolSettings;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  onSemesterChange?: (sem: 'Ganjil' | 'Genap') => void;
  showTopHeader?: boolean;
  allStudents: Student[];
  availableClasses: ClassName[];
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  isClassLocked: boolean;
  activities: KokurikulerActivity[];
  records: KokurikulerStudentRecord[];
  uid: string;
}

const PRESET_ACTIVATE_PREFIX = '__preset__:';

function normalizeActivityKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

function matchesPresetItem(activityName: string, item: KokurikulerPresetItem): boolean {
  const clean = normalizeActivityKey(activityName);
  const labelKey = normalizeActivityKey(item.label);
  const nameKey = normalizeActivityKey(item.name);
  return clean === labelKey || clean === nameKey || clean.startsWith(`${nameKey}:`);
}

export const KokurikulerSection: React.FC<KokurikulerSectionProps> = ({
  academicYear,
  semester,
  onSemesterChange,
  showTopHeader = false,
  allStudents,
  availableClasses,
  activeClass,
  onClassChange,
  isClassLocked,
  activities,
  records,
  uid,
}) => {
  const { showToast } = useToast();

  const [innerTab, setInnerTab] = useState<KokurikulerSubTab>('kegiatan');

  // ==================== TAB A: DAFTAR KEGIATAN KOKURIKULER ====================
  const [selectedPresetValue, setSelectedPresetValue] = useState<string>('');
  const [activityNameInput, setActivityNameInput] = useState('');
  const [activityActiveInput, setActivityActiveInput] = useState(true);
  const [editingActivity, setEditingActivity] = useState<KokurikulerActivity | null>(null);
  const [savingActivity, setSavingActivity] = useState(false);
  const [addingPresetLabel, setAddingPresetLabel] = useState<string | null>(null);
  const [bulkAddingPresets, setBulkAddingPresets] = useState(false);
  const [showPresetCatalog, setShowPresetCatalog] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // ==================== TAB B: INPUT DESKRIPSI KOKURIKULER MURID ====================
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [selectedActivityId, setSelectedActivityId] = useState<string>('');
  const [strengthenedDims, setStrengthenedDims] = useState<string[]>([]);
  const [needsStrengtheningDims, setNeedsStrengtheningDims] = useState<string[]>([]);
  const [narrativeInput, setNarrativeInput] = useState<string>('');
  const [generatingNarrative, setGeneratingNarrative] = useState(false);
  const [narrativeError, setNarrativeError] = useState<string | null>(null);
  const [savingRecord, setSavingRecord] = useState(false);
  const [activatingTabBActivity, setActivatingTabBActivity] = useState(false);

  const narrativeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      narrativeAbortRef.current?.abort();
    };
  }, []);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const sortedActivities = useMemo(() => {
    return [...activities].sort(
      (a, b) =>
        (a.orderIndex ?? 0) - (b.orderIndex ?? 0) ||
        (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0) ||
        a.name.localeCompare(b.name, 'id')
    );
  }, [activities]);

  const activeActivities = useMemo(
    () => sortedActivities.filter((a) => a.isActive),
    [sortedActivities]
  );

  // Presets that do not yet exist in activities (respecting deactivated presets in Tab A)
  const unregisteredPresetCategories = useMemo(() => {
    return KOKURIKULER_PRESET_CATEGORIES.map((cat) => ({
      ...cat,
      items: cat.items.filter(
        (item) => !sortedActivities.some((act) => matchesPresetItem(act.name, item))
      ),
    })).filter((cat) => cat.items.length > 0);
  }, [sortedActivities]);

  const groupedActiveActivities = useMemo(() => {
    const groups: Array<{ category: string; items: KokurikulerActivity[] }> =
      KOKURIKULER_PRESET_CATEGORIES.map((cat) => ({
        category: cat.category,
        items: [],
      }));
    const otherItems: KokurikulerActivity[] = [];

    activeActivities.forEach((act) => {
      const cat = findKokurikulerPresetCategory(act.name);
      const targetGroup = cat ? groups.find((g) => g.category === cat) : undefined;
      if (targetGroup) {
        targetGroup.items.push(act);
      } else {
        otherItems.push(act);
      }
    });

    const populated = groups.filter((g) => g.items.length > 0);
    if (otherItems.length > 0) {
      populated.push({ category: 'Kegiatan Kokurikuler Lainnya', items: otherItems });
    }
    return populated;
  }, [activeActivities]);

  const classStudents = useMemo(
    () => allStudents.filter((s) => s.className === activeClass),
    [allStudents, activeClass]
  );

  const savedRecordByStudentId = useMemo(() => {
    const map: Record<string, KokurikulerStudentRecord> = {};
    records.forEach((rec) => {
      if (
        rec.academicYear === academicYear &&
        rec.semester === semester &&
        rec.className === activeClass
      ) {
        map[rec.studentId] = rec;
      }
    });
    return map;
  }, [records, academicYear, semester, activeClass]);

  // Keep selectedStudentId valid when activeClass changes
  useEffect(() => {
    if (classStudents.length === 0) {
      setSelectedStudentId('');
      return;
    }
    if (!classStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(classStudents[0].id);
    }
  }, [classStudents, selectedStudentId]);

  const selectedStudent = useMemo(
    () => classStudents.find((s) => s.id === selectedStudentId) || null,
    [classStudents, selectedStudentId]
  );

  // Hydrate Tab B form whenever student, semester, academicYear, or saved record changes
  useEffect(() => {
    setNarrativeError(null);
    if (!selectedStudentId) {
      setSelectedActivityId(activeActivities[0]?.id || '');
      setStrengthenedDims([]);
      setNeedsStrengtheningDims([]);
      setNarrativeInput('');
      return;
    }
    const existing = savedRecordByStudentId[selectedStudentId];
    if (existing) {
      const matchedAct = activeActivities.find(
        (a) => a.id === existing.activityId || a.name === existing.activityName
      );
      setSelectedActivityId(matchedAct?.id || existing.activityId || activeActivities[0]?.id || '');
      setStrengthenedDims(existing.strengthenedDimensions || []);
      setNeedsStrengtheningDims(existing.needsStrengtheningDimensions || []);
      setNarrativeInput(existing.narrative || '');
    } else {
      setSelectedActivityId((prev) =>
        activeActivities.some((a) => a.id === prev) ? prev : activeActivities[0]?.id || ''
      );
      setStrengthenedDims([]);
      setNeedsStrengtheningDims([]);
      setNarrativeInput('');
    }
  }, [selectedStudentId, savedRecordByStudentId, activeActivities]);

  // ==================== HANDLERS: TAB A ====================

  const handleResetActivityForm = () => {
    setEditingActivity(null);
    setSelectedPresetValue('');
    setActivityNameInput('');
    setActivityActiveInput(true);
  };

  const handlePresetDropdownChange = (val: string) => {
    setSelectedPresetValue(val);
    if (val && val !== '__custom__') {
      setActivityNameInput(val);
    } else if (val === '__custom__' && !editingActivity) {
      setActivityNameInput('');
    }
  };

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = activityNameInput.trim();
    if (!cleanName) {
      showToast('Nama Kegiatan Kokurikuler wajib diisi atau dipilih.', 'error');
      return;
    }

    setSavingActivity(true);
    try {
      await saveKokurikulerActivityInFirestore({
        name: cleanName,
        isActive: activityActiveInput,
        orderIndex: editingActivity
          ? editingActivity.orderIndex
          : sortedActivities.length + 1,
        existingActivity: editingActivity || undefined,
        uid,
      });
      showToast(
        editingActivity
          ? `Kegiatan "${cleanName}" berhasil diperbarui.`
          : `Kegiatan "${cleanName}" berhasil ditambahkan.`,
        'success'
      );
      handleResetActivityForm();
    } catch (err) {
      console.error('Save Kokurikuler activity error:', err);
      showToast('Gagal menyimpan kegiatan kokurikuler.', 'error');
    } finally {
      setSavingActivity(false);
    }
  };

  const handleQuickAddPreset = async (item: KokurikulerPresetItem) => {
    if (sortedActivities.some((act) => matchesPresetItem(act.name, item))) {
      showToast(`Kegiatan "${item.name}" sudah ada di daftar.`, 'info');
      return;
    }
    setAddingPresetLabel(item.label);
    try {
      await saveKokurikulerActivityInFirestore({
        name: item.label,
        isActive: true,
        orderIndex: sortedActivities.length + 1,
        uid,
      });
      showToast(`Kegiatan "${item.name}" ditambahkan dan diaktifkan.`, 'success');
    } catch (err) {
      console.error('Quick add Kokurikuler preset error:', err);
      showToast('Gagal menambahkan pilihan kegiatan kokurikuler.', 'error');
    } finally {
      setAddingPresetLabel(null);
    }
  };

  const handleBulkAddMissingPresets = async () => {
    const missingItems = unregisteredPresetCategories.flatMap((c) => c.items);
    if (missingItems.length === 0) {
      showToast('Seluruh 16 pilihan kegiatan kokurikuler sudah terdaftar.', 'info');
      return;
    }
    setBulkAddingPresets(true);
    try {
      let nextOrder = sortedActivities.length + 1;
      for (const item of missingItems) {
        await saveKokurikulerActivityInFirestore({
          name: item.label,
          isActive: true,
          orderIndex: nextOrder++,
          uid,
        });
      }
      showToast(`${missingItems.length} kegiatan kokurikuler berhasil ditambahkan & diaktifkan.`, 'success');
    } catch (err) {
      console.error('Bulk add Kokurikuler presets error:', err);
      showToast('Sebagian kegiatan gagal ditambahkan. Silakan coba kembali.', 'error');
    } finally {
      setBulkAddingPresets(false);
    }
  };

  const handleEditActivity = (act: KokurikulerActivity) => {
    setEditingActivity(act);
    setSelectedPresetValue(
      KOKURIKULER_PRESET_CATEGORIES.some((c) => c.items.some((i) => i.label === act.name))
        ? act.name
        : '__custom__'
    );
    setActivityNameInput(act.name);
    setActivityActiveInput(act.isActive);
  };

  const handleToggleActivityStatus = async (act: KokurikulerActivity) => {
    setTogglingId(act.id);
    try {
      const nextStatus = !act.isActive;
      await toggleKokurikulerActivityStatusInFirestore({
        activity: act,
        isActive: nextStatus,
        uid,
      });
      showToast(
        `Status "${act.name}" diubah menjadi ${nextStatus ? 'Aktif' : 'Tidak Aktif'}.`,
        'success'
      );
    } catch (err) {
      console.error('Toggle Kokurikuler status error:', err);
      showToast('Gagal memperbarui status kegiatan.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDeleteActivity = (act: KokurikulerActivity) => {
    setConfirmState({
      open: true,
      title: 'Hapus Kegiatan Kokurikuler',
      message: (
        <span>
          Hapus kegiatan <strong>{act.name}</strong> dari daftar kegiatan kokurikuler? Data deskripsi murid yang sudah tersimpan tidak ikut terhapus.
        </span>
      ),
      buttons: [
        {
          label: 'Batal',
          variant: 'secondary',
          onClick: () => setConfirmState((p) => ({ ...p, open: false })),
        },
        {
          label: 'Hapus',
          variant: 'danger',
          onClick: async () => {
            setConfirmState((p) => ({ ...p, open: false }));
            try {
              await deleteKokurikulerActivityInFirestore(act.id);
              if (editingActivity?.id === act.id) {
                handleResetActivityForm();
              }
              showToast(`Kegiatan "${act.name}" berhasil dihapus.`, 'success');
            } catch (err) {
              console.error('Delete Kokurikuler activity error:', err);
              showToast('Gagal menghapus kegiatan kokurikuler.', 'error');
            }
          },
        },
      ],
    });
  };

  // ==================== HANDLERS: TAB B ====================

  const handleSelectActivityInTabB = async (val: string) => {
    if (!val.startsWith(PRESET_ACTIVATE_PREFIX)) {
      setSelectedActivityId(val);
      return;
    }

    const presetLabel = val.slice(PRESET_ACTIVATE_PREFIX.length);
    const existing = sortedActivities.find(
      (a) => normalizeActivityKey(a.name) === normalizeActivityKey(presetLabel)
    );
    if (existing) {
      setSelectedActivityId(existing.id);
      return;
    }

    setActivatingTabBActivity(true);
    try {
      const savedId = await saveKokurikulerActivityInFirestore({
        name: presetLabel,
        isActive: true,
        orderIndex: sortedActivities.length + 1,
        uid,
      });
      setSelectedActivityId(savedId);
      showToast(`Kegiatan "${presetLabel}" otomatis diaktifkan dan dipilih.`, 'success');
    } catch (err) {
      console.error('Activate Kokurikuler preset in Tab B error:', err);
      showToast('Gagal mengaktifkan pilihan kegiatan kokurikuler.', 'error');
    } finally {
      setActivatingTabBActivity(false);
    }
  };

  const handleToggleDimension = (
    dimension: string,
    category: 'strengthened' | 'needs_strengthening'
  ) => {
    if (category === 'strengthened') {
      setStrengthenedDims((prev) =>
        prev.includes(dimension) ? prev.filter((d) => d !== dimension) : [...prev, dimension]
      );
      setNeedsStrengtheningDims((prev) => prev.filter((d) => d !== dimension));
    } else {
      setNeedsStrengtheningDims((prev) =>
        prev.includes(dimension) ? prev.filter((d) => d !== dimension) : [...prev, dimension]
      );
      setStrengthenedDims((prev) => prev.filter((d) => d !== dimension));
    }
  };

  const resolvedSelectedActivityName = useMemo(() => {
    const foundActive = activeActivities.find((a) => a.id === selectedActivityId);
    if (foundActive) return foundActive.name;
    const foundAny = sortedActivities.find((a) => a.id === selectedActivityId);
    if (foundAny) return foundAny.name;
    const existingRec = selectedStudentId ? savedRecordByStudentId[selectedStudentId] : undefined;
    return existingRec?.activityName || '';
  }, [activeActivities, sortedActivities, selectedActivityId, selectedStudentId, savedRecordByStudentId]);

  const handleGenerateNarrative = async () => {
    if (!selectedStudent) {
      showToast('Pilih nama murid terlebih dahulu.', 'error');
      return;
    }
    if (!resolvedSelectedActivityName) {
      showToast(
        'Pilih Kegiatan Kokurikuler yang berstatus Aktif terlebih dahulu.',
        'error'
      );
      return;
    }
    if (strengthenedDims.length === 0 && needsStrengtheningDims.length === 0) {
      showToast(
        'Pilih minimal satu dimensi Profil Lulusan (Sudah Diperkuat atau Perlu Penguatan).',
        'error'
      );
      return;
    }

    narrativeAbortRef.current?.abort();
    const controller = new AbortController();
    narrativeAbortRef.current = controller;

    setNarrativeError(null);
    setGeneratingNarrative(true);
    try {
      const result = await callKokurikulerNarrativeApi(
        {
          studentName: selectedStudent.name,
          className: activeClass,
          semester,
          academicYear,
          activityName: resolvedSelectedActivityName,
          strengthenedDimensions: strengthenedDims,
          needsStrengtheningDimensions: needsStrengtheningDims,
        },
        controller.signal
      );

      setNarrativeInput(result.narrative);
      showToast(
        'Narasi deskripsi kokurikuler berhasil disusun menggunakan Gemini AI. Anda dapat mengeditnya sebelum menyimpan.',
        'success'
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menyusun narasi kokurikuler dengan Gemini AI.';
      setNarrativeError(msg);
      showToast(msg, 'error');
    } finally {
      if (narrativeAbortRef.current === controller) {
        narrativeAbortRef.current = null;
      }
      setGeneratingNarrative(false);
    }
  };

  const handleSaveStudentRecord = async () => {
    if (!selectedStudent) {
      showToast('Pilih murid yang akan disimpan datanya.', 'error');
      return;
    }
    if (!resolvedSelectedActivityName) {
      showToast(
        'Pilih Kegiatan Kokurikuler yang berstatus Aktif terlebih dahulu.',
        'error'
      );
      return;
    }
    if (strengthenedDims.length === 0 && needsStrengtheningDims.length === 0) {
      showToast(
        'Pilih minimal satu dimensi pada Kategori 1 atau Kategori 2.',
        'error'
      );
      return;
    }

    const finalNarrative = narrativeInput.trim();
    if (!finalNarrative) {
      showToast(
        'Silakan klik "Buat Narasi Otomatis" atau ketik narasi deskripsi kokurikuler terlebih dahulu.',
        'error'
      );
      return;
    }

    setSavingRecord(true);
    try {
      await saveKokurikulerRecordInFirestore({
        academicYear,
        semester,
        className: activeClass,
        student: selectedStudent,
        activityId: selectedActivityId || 'kegiatan',
        activityName: resolvedSelectedActivityName,
        strengthenedDimensions: strengthenedDims,
        needsStrengtheningDimensions: needsStrengtheningDims,
        narrative: finalNarrative,
        existingRecord: savedRecordByStudentId[selectedStudent.id],
        uid,
      });
      setNarrativeInput(finalNarrative);
      showToast(
        `Deskripsi Kokurikuler untuk ${selectedStudent.name} berhasil disimpan.`,
        'success'
      );
    } catch (err) {
      console.error('Save Kokurikuler student record error:', err);
      showToast('Gagal menyimpan deskripsi kokurikuler murid.', 'error');
    } finally {
      setSavingRecord(false);
    }
  };

  const handleConfirmDeleteRecord = (rec: KokurikulerStudentRecord) => {
    setConfirmState({
      open: true,
      title: 'Hapus Deskripsi Kokurikuler Murid',
      message: (
        <span>
          Hapus data kokurikuler milik <strong>{rec.studentName}</strong> ({rec.className}) untuk Semester {semester}?
        </span>
      ),
      buttons: [
        {
          label: 'Batal',
          variant: 'secondary',
          onClick: () => setConfirmState((p) => ({ ...p, open: false })),
        },
        {
          label: 'Hapus Data',
          variant: 'danger',
          onClick: async () => {
            setConfirmState((p) => ({ ...p, open: false }));
            try {
              await deleteKokurikulerRecordInFirestore(rec.id);
              showToast(`Data kokurikuler ${rec.studentName} berhasil dihapus.`, 'success');
            } catch (err) {
              console.error('Delete Kokurikuler record error:', err);
              showToast('Gagal menghapus data kokurikuler murid.', 'error');
            }
          },
        },
      ],
    });
  };

  const recordedCountInClass = useMemo(
    () => Object.keys(savedRecordByStudentId).length,
    [savedRecordByStudentId]
  );

  const missingPresetsCount = useMemo(
    () => unregisteredPresetCategories.reduce((sum, cat) => sum + cat.items.length, 0),
    [unregisteredPresetCategories]
  );

  return (
    <div className="space-y-4">
      {showTopHeader && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-navy-900">
                Kokurikuler — 8 Dimensi Profil Lulusan
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Kelola daftar kegiatan kokurikuler aktif serta deskripsi capaian 8 Dimensi Profil Lulusan per peserta didik yang otomatis tampil pada RaporKu.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-navy-900">
                TA {academicYear}
              </div>
              {onSemesterChange ? (
                <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1">
                  {(['Ganjil', 'Genap'] as const).map((sem) => (
                    <button
                      key={sem}
                      type="button"
                      onClick={() => onSemesterChange(sem)}
                      className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors ${
                        semester === sem
                          ? 'bg-navy-900 text-white'
                          : 'text-slate-600 hover:bg-white hover:text-slate-900'
                      }`}
                    >
                      Sem. {sem}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700">
                  Semester {semester}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tabs Navigation: Tab A & Tab B */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setInnerTab('kegiatan')}
              className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors ${
                innerTab === 'kegiatan'
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ClipboardList className="h-4 w-4" />
              <span>Tab A: Daftar Kegiatan Kokurikuler ({sortedActivities.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setInnerTab('deskripsi-murid')}
              className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors ${
                innerTab === 'deskripsi-murid'
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Users className="h-4 w-4" />
              <span>
                Tab B: Input Deskripsi Kokurikuler Murid ({recordedCountInClass}/{classStudents.length})
              </span>
            </button>
          </div>

          <div className="text-xs text-slate-500">
            Kegiatan Aktif: <strong className="text-emerald-700">{activeActivities.length}</strong>
          </div>
        </div>
      </div>

      {/* ==================== TAB A: DAFTAR KEGIATAN KOKURIKULER ==================== */}
      {innerTab === 'kegiatan' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveActivity}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-navy-900">
                {editingActivity ? 'Edit Kegiatan Kokurikuler' : 'Tambah Kegiatan Kokurikuler'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Pilih dari daftar pilihan kegiatan kokurikuler (7KAIH, Pembelajaran Kolaboratif Lintas Mapel, Ekstensi Literasi/Numerasi/Teknologi) atau ketik manual. Hanya kegiatan berstatus <strong>Aktif</strong> yang muncul pada Tab B.
              </p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <label
                  htmlFor="kok-act-preset"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Pilihan Standar Nama Kegiatan Kokurikuler
                </label>
                <select
                  id="kok-act-preset"
                  value={selectedPresetValue}
                  onChange={(e) => handlePresetDropdownChange(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                >
                  <option value="">-- Pilih dari 3 Kategori Kegiatan Kokurikuler --</option>
                  {KOKURIKULER_PRESET_CATEGORIES.map((group) => (
                    <optgroup key={group.id} label={group.category}>
                      {group.items.map((item) => (
                        <option key={item.label} value={item.label}>
                          {item.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option value="__custom__">Ketik Manual / Kegiatan Kustom...</option>
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_160px_auto] sm:items-end">
                <div>
                  <label
                    htmlFor="kok-act-name"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Nama Kegiatan Kokurikuler
                  </label>
                  <input
                    id="kok-act-name"
                    type="text"
                    maxLength={160}
                    value={activityNameInput}
                    onChange={(e) => setActivityNameInput(e.target.value)}
                    placeholder="Otomatis terisi dari pilihan atau ketik manual..."
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="kok-act-status"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Status
                  </label>
                  <select
                    id="kok-act-status"
                    value={activityActiveInput ? 'aktif' : 'nonaktif'}
                    onChange={(e) => setActivityActiveInput(e.target.value === 'aktif')}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-900 focus:outline-none"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="nonaktif">Tidak Aktif</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  {editingActivity && (
                    <button
                      type="button"
                      onClick={handleResetActivityForm}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <X className="h-4 w-4" />
                      <span>Batal</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingActivity}
                    className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
                  >
                    {editingActivity ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    <span>
                      {savingActivity
                        ? 'Menyimpan...'
                        : editingActivity
                        ? 'Simpan Perubahan'
                        : 'Tambah Kegiatan'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Katalog Pilihan Cepat 3 Kategori */}
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowPresetCatalog((prev) => !prev)}
                  className="inline-flex items-center gap-2 text-xs font-bold text-navy-900"
                >
                  <span>Pilihan Cepat Kegiatan Kokurikuler (Klik untuk Langsung Tambah &amp; Aktifkan)</span>
                  {showPresetCatalog ? (
                    <ChevronUp className="h-4 w-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-500" />
                  )}
                </button>

                {missingPresetsCount > 0 && (
                  <button
                    type="button"
                    disabled={bulkAddingPresets}
                    onClick={handleBulkAddMissingPresets}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-navy-900/20 bg-white px-3 text-xs font-semibold text-navy-900 hover:bg-navy-50 disabled:opacity-60"
                  >
                    {bulkAddingPresets ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {bulkAddingPresets
                        ? 'Menambahkan...'
                        : `Tambahkan Semua Pilihan (${missingPresetsCount})`}
                    </span>
                  </button>
                )}
              </div>

              {showPresetCatalog && (
                <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
                  {KOKURIKULER_PRESET_CATEGORIES.map((group) => (
                    <div
                      key={group.id}
                      className="rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <h4 className="mb-2 border-b border-slate-100 pb-1.5 text-xs font-bold text-navy-900">
                        {group.category}
                      </h4>
                      <div className="space-y-1.5">
                        {group.items.map((item) => {
                          const alreadyExists = sortedActivities.some((act) =>
                            matchesPresetItem(act.name, item)
                          );
                          const isAdding = addingPresetLabel === item.label;
                          return (
                            <button
                              key={item.label}
                              type="button"
                              disabled={alreadyExists || isAdding || bulkAddingPresets}
                              onClick={() => handleQuickAddPreset(item)}
                              className={`flex w-full items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                                alreadyExists
                                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                                  : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:border-navy-900/40 hover:bg-white'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900">{item.name}</p>
                                <p className="text-[11px] leading-snug text-slate-500">
                                  {item.detail}
                                </p>
                              </div>
                              <span className="mt-0.5 shrink-0">
                                {isAdding ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin text-navy-900" />
                                ) : alreadyExists ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Plus className="h-3.5 w-3.5 text-navy-900" />
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </form>

          {/* Table Daftar Kegiatan Kokurikuler */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h4 className="text-sm font-bold text-navy-900">Daftar Kegiatan Kokurikuler</h4>
            </div>

            {sortedActivities.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Belum ada kegiatan kokurikuler yang didaftarkan. Pilih dari daftar kategori di atas atau tambahkan kegiatan kustom.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="w-16 px-4 py-3 text-center">No</th>
                      <th className="px-4 py-3 text-left">Nama Kegiatan Kokurikuler</th>
                      <th className="w-40 px-4 py-3 text-center">Status</th>
                      <th className="w-44 px-4 py-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {sortedActivities.map((act, idx) => {
                      const cat = findKokurikulerPresetCategory(act.name);
                      return (
                        <tr key={act.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{act.name}</p>
                            {cat && (
                              <p className="mt-0.5 text-[11px] font-medium text-slate-500">{cat}</p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              type="button"
                              disabled={togglingId === act.id}
                              onClick={() => handleToggleActivityStatus(act)}
                              title="Klik untuk mengubah status Aktif / Tidak Aktif"
                              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-60 ${
                                act.isActive
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  act.isActive ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                              />
                              <span>{act.isActive ? 'Aktif' : 'Tidak Aktif'}</span>
                            </button>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleEditActivity(act)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <Edit3 className="h-3.5 w-3.5 text-navy-900" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleConfirmDeleteActivity(act)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Hapus</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB B: INPUT DESKRIPSI KOKURIKULER MURID ==================== */}
      {innerTab === 'deskripsi-murid' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-navy-900">
                  Input Deskripsi Kokurikuler Murid — 8 Dimensi Profil Lulusan
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Pilih kelas, murid, kegiatan kokurikuler aktif, dan centang dimensi yang sudah diperkuat maupun yang masih perlu penguatan.
                </p>
              </div>
              <button
                type="button"
                disabled={savingRecord || !selectedStudent || !resolvedSelectedActivityName}
                onClick={handleSaveStudentRecord}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{savingRecord ? 'Menyimpan...' : 'Simpan Deskripsi Murid'}</span>
              </button>
            </div>

            {/* Filter: Kelas, Nama Murid, Kegiatan Kokurikuler */}
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label
                  htmlFor="kok-murid-kelas"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Pilih Kelas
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
                    id="kok-murid-kelas"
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
                  htmlFor="kok-murid-siswa"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Pilih Nama Murid
                </label>
                <select
                  id="kok-murid-siswa"
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  disabled={classStudents.length === 0}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-900 focus:outline-none disabled:bg-slate-50"
                >
                  {classStudents.length === 0 ? (
                    <option value="">Belum ada siswa di kelas ini</option>
                  ) : (
                    classStudents.map((stu, idx) => {
                      const hasSaved = Boolean(savedRecordByStudentId[stu.id]);
                      return (
                        <option key={stu.id} value={stu.id}>
                          {idx + 1}. {stu.name} {hasSaved ? '✓' : ''}
                        </option>
                      );
                    })
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="kok-murid-kegiatan"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Nama Kegiatan Kokurikuler (Aktif)
                </label>
                <select
                  id="kok-murid-kegiatan"
                  value={selectedActivityId}
                  disabled={activatingTabBActivity}
                  onChange={(e) => void handleSelectActivityInTabB(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-900 focus:outline-none disabled:bg-slate-50"
                >
                  {activeActivities.length === 0 && (
                    <option value="">-- Pilih Kegiatan Kokurikuler --</option>
                  )}
                  {groupedActiveActivities.map((group) => (
                    <optgroup key={group.category} label={group.category}>
                      {group.items.map((act) => (
                        <option key={act.id} value={act.id}>
                          {act.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  {unregisteredPresetCategories.map((group) => (
                    <optgroup
                      key={`preset_${group.id}`}
                      label={`${group.category} (Pilih untuk Aktifkan)`}
                    >
                      {group.items.map((item) => (
                        <option
                          key={item.label}
                          value={`${PRESET_ACTIVATE_PREFIX}${item.label}`}
                        >
                          + {item.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>

            {/* 8 Dimensi Profil Lulusan: 2 Kategori Penilaian */}
            <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Kategori 1 */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-emerald-950">
                      Kategori 1: Dimensi yang Sudah Diperkuat
                    </h4>
                    <p className="text-[11px] text-emerald-800/80">
                      Pilih dimensi Profil Lulusan yang telah berkembang optimal pada murid.
                    </p>
                  </div>
                  <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800">
                    {strengthenedDims.length}/8
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {PROFIL_LULUSAN_DIMENSI.map((dim, idx) => {
                    const checked = strengthenedDims.includes(dim);
                    return (
                      <label
                        key={dim}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
                          checked
                            ? 'border-emerald-400 bg-white font-semibold text-emerald-950 shadow-xs'
                            : 'border-emerald-200/70 bg-white/80 text-slate-700 hover:bg-white'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleDimension(dim, 'strengthened')}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className="leading-snug">
                          {idx + 1}. {dim}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Kategori 2 */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-amber-950">
                      Kategori 2: Dimensi yang Masih Perlu Penguatan
                    </h4>
                    <p className="text-[11px] text-amber-800/80">
                      Pilih dimensi yang masih memerlukan bimbingan dan penguatan lebih lanjut.
                    </p>
                  </div>
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 font-mono text-xs font-bold text-amber-900">
                    {needsStrengtheningDims.length}/8
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {PROFIL_LULUSAN_DIMENSI.map((dim, idx) => {
                    const checked = needsStrengtheningDims.includes(dim);
                    return (
                      <label
                        key={dim}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
                          checked
                            ? 'border-amber-400 bg-white font-semibold text-amber-950 shadow-xs'
                            : 'border-amber-200/70 bg-white/80 text-slate-700 hover:bg-white'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleDimension(dim, 'needs_strengthening')}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                        />
                        <span className="leading-snug">
                          {idx + 1}. {dim}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Otomatisasi Gemini AI & Edit Manual Narasi */}
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label
                    htmlFor="kok-narasi-textarea"
                    className="flex items-center gap-1.5 text-xs font-bold text-navy-900"
                  >
                    <FileText className="h-4 w-4 text-navy-900" />
                    <span>Narasi / Deskripsi Kokurikuler Murid</span>
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Klik &ldquo;Buat Narasi Otomatis&rdquo; untuk menyusun deskripsi personal dengan Gemini Flash AI, lalu edit seperlunya sebelum disimpan.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={generatingNarrative || !selectedStudent || !resolvedSelectedActivityName}
                  onClick={() => void handleGenerateNarrative()}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-navy-900 bg-white px-3.5 text-xs font-semibold text-navy-900 transition-colors hover:bg-navy-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {generatingNarrative ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {generatingNarrative ? 'Menyusun Narasi...' : 'Buat Narasi Otomatis'}
                  </span>
                </button>
              </div>

              {narrativeError && (
                <div className="mb-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {narrativeError}
                </div>
              )}

              <textarea
                id="kok-narasi-textarea"
                rows={4}
                maxLength={2500}
                value={narrativeInput}
                onChange={(e) => setNarrativeInput(e.target.value)}
                placeholder="Klik tombol 'Buat Narasi Otomatis' (Gemini AI) atau ketik deskripsi kegiatan kokurikuler murid secara manual..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 focus:border-navy-900 focus:outline-none"
              />
            </div>
          </div>

          {/* Ringkasan Deskripsi Tersimpan per Kelas */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h4 className="text-sm font-bold text-navy-900">
                Rekap Deskripsi Kokurikuler — {activeClass} ({semester}, TA {academicYear})
              </h4>
            </div>

            {classStudents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Belum ada data siswa pada kelas <strong>{activeClass}</strong>.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[880px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="w-12 px-4 py-3 text-center">No</th>
                      <th className="w-48 px-4 py-3 text-left">Nama Murid</th>
                      <th className="w-52 px-4 py-3 text-left">Kegiatan Kokurikuler</th>
                      <th className="px-4 py-3 text-left">Narasi Deskripsi</th>
                      <th className="w-36 px-4 py-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {classStudents.map((stu, idx) => {
                      const rec = savedRecordByStudentId[stu.id];
                      const isSelected = stu.id === selectedStudentId;
                      return (
                        <tr
                          key={stu.id}
                          className={
                            isSelected ? 'bg-sky-50/50' : 'hover:bg-slate-50/70'
                          }
                        >
                          <td className="px-4 py-3 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                              <span>{stu.name}</span>
                              {rec && (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              )}
                            </div>
                            <p className="font-mono text-[11px] text-slate-500">
                              NISN: {stu.nisn || '-'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-700">
                            {rec ? (
                              <div>
                                <p className="font-semibold text-navy-900">{rec.activityName}</p>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  Diperkuat: {rec.strengthenedDimensions.length} · Perlu Penguatan:{' '}
                                  {rec.needsStrengtheningDimensions.length}
                                </p>
                              </div>
                            ) : (
                              <span className="text-slate-400">Belum diisi</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs leading-relaxed text-slate-700">
                            {rec?.narrative ? (
                              <p className="line-clamp-3">{rec.narrative}</p>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedStudentId(stu.id)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>{rec ? 'Edit' : 'Isi'}</span>
                              </button>
                              {rec && (
                                <button
                                  type="button"
                                  onClick={() => handleConfirmDeleteRecord(rec)}
                                  className="inline-flex h-8 items-center justify-center rounded-lg border border-rose-200 bg-white px-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                                  title={`Hapus data ${stu.name}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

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
