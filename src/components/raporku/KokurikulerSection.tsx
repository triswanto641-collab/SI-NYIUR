import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardList,
  Edit3,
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
  saveKokurikulerClassConfigInFirestore,
  saveKokurikulerRecordsBatchInFirestore,
  toggleKokurikulerActivityStatusInFirestore,
} from '../../services/firestoreService';
import {
  findKokurikulerPresetCategory,
  KOKURIKULER_PRESET_CATEGORIES,
  PROFIL_LULUSAN_DIMENSI,
  susunDeskripsiKokurikuler,
  type ClassName,
  type ItemDimensi,
  type KokurikulerActivity,
  type KokurikulerActivityAssessment,
  type KokurikulerClassActivityRef,
  type KokurikulerClassConfig,
  type KokurikulerPresetItem,
  type KokurikulerStudentRecord,
  type KokurikulerSubTab,
  type SchoolSettings,
  type StatusDimensi,
  type Student,
} from '../../types';
import {
  callKokurikulerBatchNarrativeApi,
  callKokurikulerNarrativeApi,
} from '../../utils/modulApi';
import { formatAppErrorMessage } from '../../utils/errorFormatter';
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
  classConfigs?: KokurikulerClassConfig[];
  records: KokurikulerStudentRecord[];
  uid: string;
}

interface ActivityDimensionSelection {
  strengthenedDimensions: string[];
  needsStrengtheningDimensions: string[];
}

interface StudentKokurikulerDraft {
  assessmentsByActivityId: Record<string, ActivityDimensionSelection>;
  narrative: string;
}

const SHORT_DIMENSI_LABELS: Record<string, string> = {
  'Keimanan dan Ketakwaan terhadap Tuhan YME': 'Keimanan & Ketakwaan',
  Kewargaan: 'Kewargaan',
  'Penalaran Kritis': 'Penalaran Kritis',
  Kreativitas: 'Kreativitas',
  Kolaborasi: 'Kolaborasi',
  Kemandirian: 'Kemandirian',
  Kesehatan: 'Kesehatan',
  Komunikasi: 'Komunikasi',
};

function normalizeActivityKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

function matchesPresetItem(activityName: string, item: KokurikulerPresetItem): boolean {
  const clean = normalizeActivityKey(activityName);
  const labelKey = normalizeActivityKey(item.label);
  const nameKey = normalizeActivityKey(item.name);
  return clean === labelKey || clean === nameKey || clean.startsWith(`${nameKey}:`);
}

function isPresetActivity(activityName: string): boolean {
  return KOKURIKULER_PRESET_CATEGORIES.some((group) =>
    group.items.some((item) => matchesPresetItem(activityName, item))
  );
}

function makeEmptyStudentDraft(): StudentKokurikulerDraft {
  return {
    assessmentsByActivityId: {},
    narrative: '',
  };
}

function summarizeStudentAssessments(
  draft: StudentKokurikulerDraft | undefined,
  classActivities: KokurikulerClassActivityRef[]
): {
  activityAssessments: KokurikulerActivityAssessment[];
  strengthenedDimensions: string[];
  needsStrengtheningDimensions: string[];
  dimensiList: ItemDimensi[];
  hasAnyDimensions: boolean;
} {
  const byActId = draft?.assessmentsByActivityId || {};
  const activityAssessments: KokurikulerActivityAssessment[] = [];
  const statusMap = new Map<string, StatusDimensi>();

  const applyDim = (dim: string, status: StatusDimensi) => {
    const clean = dim.trim();
    if (!clean) return;
    if (status === 'kuning') {
      statusMap.set(clean, 'kuning');
    } else if (status === 'hijau' && statusMap.get(clean) !== 'kuning') {
      statusMap.set(clean, 'hijau');
    }
  };

  classActivities.forEach((act) => {
    const entry = byActId[act.activityId];
    const strong = entry?.strengthenedDimensions || [];
    const weak = entry?.needsStrengtheningDimensions || [];
    strong.forEach((d) => applyDim(d, 'hijau'));
    weak.forEach((d) => applyDim(d, 'kuning'));
    activityAssessments.push({
      activityId: act.activityId,
      activityName: act.activityName,
      strengthenedDimensions: [...strong],
      needsStrengtheningDimensions: [...weak],
    });
  });

  // Also include any legacy assessments from removed activities if classActivities is empty
  if (classActivities.length === 0) {
    Object.values(byActId).forEach((entry) => {
      entry.strengthenedDimensions.forEach((d) => applyDim(d, 'hijau'));
      entry.needsStrengtheningDimensions.forEach((d) => applyDim(d, 'kuning'));
    });
  }

  const strengthenedDimensions: string[] = [];
  const needsStrengtheningDimensions: string[] = [];
  const dimensiList: ItemDimensi[] = [];

  statusMap.forEach((status, nama) => {
    dimensiList.push({ nama, status });
    if (status === 'hijau') strengthenedDimensions.push(nama);
    else if (status === 'kuning') needsStrengtheningDimensions.push(nama);
  });

  return {
    activityAssessments,
    strengthenedDimensions,
    needsStrengtheningDimensions,
    dimensiList,
    hasAnyDimensions: strengthenedDimensions.length > 0 || needsStrengtheningDimensions.length > 0,
  };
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
  classConfigs = [],
  records,
  uid,
}) => {
  const { showToast } = useToast();

  const [innerTab, setInnerTab] = useState<KokurikulerSubTab>('kegiatan');

  // ==================== TAB 1: PILIH KEGIATAN ====================
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [customActivityInput, setCustomActivityInput] = useState('');
  const [editingCustomActivity, setEditingCustomActivity] =
    useState<KokurikulerActivity | null>(null);
  const [savingCustomActivity, setSavingCustomActivity] = useState(false);

  // ==================== TAB 2: INPUT NILAI MURID (MULTI-KEGIATAN PER KELAS) ====================
  const [selectedClassActivities, setSelectedClassActivities] = useState<
    KokurikulerClassActivityRef[]
  >([]);
  const [activeAssessmentActivityId, setActiveAssessmentActivityId] = useState<string>('');
  const [pickerActivityId, setPickerActivityId] = useState<string>('');
  const [draftsByStudent, setDraftsByStudent] = useState<
    Record<string, StudentKokurikulerDraft>
  >({});
  const [generatingBatchAi, setGeneratingBatchAi] = useState(false);
  const [generatingSingleStudentId, setGeneratingSingleStudentId] = useState<string | null>(
    null
  );
  const [savingBatch, setSavingBatch] = useState(false);

  const hydratedContextRef = useRef<string>('');
  const hydratedConfigContextRef = useRef<string>('');
  const classConfigDirtyRef = useRef<boolean>(false);
  const dirtyStudentIdsRef = useRef<Set<string>>(new Set());
  const aiAbortRef = useRef<AbortController | null>(null);
  const singleAiAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      aiAbortRef.current?.abort();
      singleAiAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    aiAbortRef.current?.abort();
    singleAiAbortRef.current?.abort();
    setGeneratingBatchAi(false);
    setGeneratingSingleStudentId(null);
  }, [academicYear, semester, activeClass]);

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

  const customActivities = useMemo(
    () => sortedActivities.filter((a) => !isPresetActivity(a.name)),
    [sortedActivities]
  );

  const availableToAddActivities = useMemo(() => {
    const selectedIds = new Set(selectedClassActivities.map((a) => a.activityId));
    const selectedNames = new Set(
      selectedClassActivities.map((a) => normalizeActivityKey(a.activityName))
    );
    return activeActivities.filter(
      (act) =>
        !selectedIds.has(act.id) && !selectedNames.has(normalizeActivityKey(act.name))
    );
  }, [activeActivities, selectedClassActivities]);

  const groupedAvailableToAdd = useMemo(() => {
    const groups: Array<{ category: string; items: KokurikulerActivity[] }> =
      KOKURIKULER_PRESET_CATEGORIES.map((cat) => ({
        category: cat.category,
        items: [],
      }));
    const otherItems: KokurikulerActivity[] = [];

    availableToAddActivities.forEach((act) => {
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
      populated.push({ category: 'Kegiatan Kokurikuler Kustom', items: otherItems });
    }
    return populated;
  }, [availableToAddActivities]);

  useEffect(() => {
    if (availableToAddActivities.length === 0) {
      setPickerActivityId('');
      return;
    }
    if (!availableToAddActivities.some((a) => a.id === pickerActivityId)) {
      setPickerActivityId(availableToAddActivities[0].id);
    }
  }, [availableToAddActivities, pickerActivityId]);

  useEffect(() => {
    if (selectedClassActivities.length === 0) {
      setActiveAssessmentActivityId('');
      return;
    }
    if (!selectedClassActivities.some((a) => a.activityId === activeAssessmentActivityId)) {
      setActiveAssessmentActivityId(selectedClassActivities[0].activityId);
    }
  }, [selectedClassActivities, activeAssessmentActivityId]);

  const activeAssessmentActivity = useMemo(
    () =>
      selectedClassActivities.find((a) => a.activityId === activeAssessmentActivityId) ||
      null,
    [selectedClassActivities, activeAssessmentActivityId]
  );

  const classStudents = useMemo(
    () => allStudents.filter((s) => s.className === activeClass),
    [allStudents, activeClass]
  );

  const savedClassConfig = useMemo(() => {
    return (
      classConfigs.find(
        (cfg) =>
          cfg.academicYear === academicYear &&
          cfg.semester === semester &&
          cfg.className === activeClass
      ) || null
    );
  }, [classConfigs, academicYear, semester, activeClass]);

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

  // Hydrate class active activities list from saved config or fallback to saved student records
  useEffect(() => {
    const contextKey = `${academicYear}|${semester}|${activeClass}`;
    const isContextSwitch = hydratedConfigContextRef.current !== contextKey;
    if (isContextSwitch) {
      hydratedConfigContextRef.current = contextKey;
      classConfigDirtyRef.current = false;
    } else if (classConfigDirtyRef.current) {
      return;
    }

    if (savedClassConfig) {
      setSelectedClassActivities(savedClassConfig.kegiatanAktifKelas || []);
      return;
    }

    const derivedMap = new Map<string, KokurikulerClassActivityRef>();
    Object.values(savedRecordByStudentId).forEach((rec) => {
      if (Array.isArray(rec.selectedActivities) && rec.selectedActivities.length > 0) {
        rec.selectedActivities.forEach((act) => {
          if (act.activityId && act.activityName && !derivedMap.has(act.activityId)) {
            derivedMap.set(act.activityId, {
              activityId: act.activityId,
              activityName: act.activityName,
            });
          }
        });
      } else if (Array.isArray(rec.activityAssessments) && rec.activityAssessments.length > 0) {
        rec.activityAssessments.forEach((act) => {
          if (act.activityId && act.activityName && !derivedMap.has(act.activityId)) {
            derivedMap.set(act.activityId, {
              activityId: act.activityId,
              activityName: act.activityName,
            });
          }
        });
      } else if (rec.activityId && rec.activityName && !derivedMap.has(rec.activityId)) {
        derivedMap.set(rec.activityId, {
          activityId: rec.activityId,
          activityName: rec.activityName,
        });
      }
    });

    setSelectedClassActivities(Array.from(derivedMap.values()));
  }, [savedClassConfig, savedRecordByStudentId, academicYear, semester, activeClass]);

  // Hydrate batch drafts when class/period changes, preserving dirty student rows across Firestore snapshots
  useEffect(() => {
    const contextKey = `${academicYear}|${semester}|${activeClass}`;
    const isContextSwitch = hydratedContextRef.current !== contextKey;
    if (isContextSwitch) {
      hydratedContextRef.current = contextKey;
      dirtyStudentIdsRef.current = new Set();
    }

    setDraftsByStudent((prev) => {
      const next: Record<string, StudentKokurikulerDraft> = {};
      classStudents.forEach((stu) => {
        if (!isContextSwitch && dirtyStudentIdsRef.current.has(stu.id) && prev[stu.id]) {
          next[stu.id] = prev[stu.id];
          return;
        }
        const saved = savedRecordByStudentId[stu.id];
        if (saved) {
          const assessmentsByActivityId: Record<string, ActivityDimensionSelection> = {};
          if (Array.isArray(saved.activityAssessments) && saved.activityAssessments.length > 0) {
            saved.activityAssessments.forEach((item) => {
              if (!item.activityId) return;
              assessmentsByActivityId[item.activityId] = {
                strengthenedDimensions: item.strengthenedDimensions || [],
                needsStrengtheningDimensions: item.needsStrengtheningDimensions || [],
              };
            });
          } else if (saved.activityId) {
            assessmentsByActivityId[saved.activityId] = {
              strengthenedDimensions: saved.strengthenedDimensions || [],
              needsStrengtheningDimensions: saved.needsStrengtheningDimensions || [],
            };
          }
          next[stu.id] = {
            assessmentsByActivityId,
            narrative: saved.deskripsiRaporKokurikuler || saved.narrative || '',
          };
        } else {
          next[stu.id] = makeEmptyStudentDraft();
        }
      });
      return next;
    });
  }, [classStudents, savedRecordByStudentId, academicYear, semester, activeClass]);

  // ==================== HANDLERS TAB 1: PILIH KEGIATAN ====================
  const findActivityForPreset = (item: KokurikulerPresetItem): KokurikulerActivity | undefined =>
    sortedActivities.find((act) => matchesPresetItem(act.name, item));

  const handleTogglePresetCard = async (item: KokurikulerPresetItem) => {
    const existing = findActivityForPreset(item);
    setTogglingKey(item.label);
    try {
      if (existing) {
        await toggleKokurikulerActivityStatusInFirestore({
          activity: existing,
          isActive: !existing.isActive,
          uid,
        });
        showToast(
          !existing.isActive
            ? `"${item.name}" diaktifkan.`
            : `"${item.name}" dinonaktifkan.`,
          'success'
        );
      } else {
        await saveKokurikulerActivityInFirestore({
          name: item.label,
          isActive: true,
          orderIndex: sortedActivities.length,
          uid,
        });
        showToast(`"${item.name}" ditambahkan & diaktifkan.`, 'success');
      }
    } catch (err) {
      console.error('Toggle preset kokurikuler error:', err);
      showToast(
        formatAppErrorMessage(err, 'Gagal mengubah status kegiatan kokurikuler.'),
        'error'
      );
    } finally {
      setTogglingKey(null);
    }
  };

  const handleToggleExistingActivity = async (activity: KokurikulerActivity) => {
    setTogglingKey(activity.id);
    try {
      await toggleKokurikulerActivityStatusInFirestore({
        activity,
        isActive: !activity.isActive,
        uid,
      });
      showToast(
        !activity.isActive
          ? `"${activity.name}" diaktifkan.`
          : `"${activity.name}" dinonaktifkan.`,
        'success'
      );
    } catch (err) {
      console.error('Toggle custom activity error:', err);
      showToast(
        formatAppErrorMessage(err, 'Gagal memperbarui status kegiatan kokurikuler.'),
        'error'
      );
    } finally {
      setTogglingKey(null);
    }
  };

  const handleSaveCustomActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customActivityInput.trim();
    if (!clean) {
      showToast('Tuliskan nama kegiatan kokurikuler terlebih dahulu.', 'error');
      return;
    }

    const duplicate = sortedActivities.find(
      (a) =>
        normalizeActivityKey(a.name) === normalizeActivityKey(clean) &&
        a.id !== editingCustomActivity?.id
    );
    if (duplicate) {
      showToast('Kegiatan kokurikuler dengan nama tersebut sudah ada.', 'info');
      return;
    }

    setSavingCustomActivity(true);
    try {
      await saveKokurikulerActivityInFirestore({
        name: clean,
        isActive: editingCustomActivity ? editingCustomActivity.isActive : true,
        orderIndex: editingCustomActivity?.orderIndex ?? sortedActivities.length,
        existingActivity: editingCustomActivity || undefined,
        uid,
      });
      showToast(
        editingCustomActivity
          ? `Kegiatan "${clean}" diperbarui.`
          : `Kegiatan "${clean}" ditambahkan & aktif.`,
        'success'
      );
      setCustomActivityInput('');
      setEditingCustomActivity(null);
    } catch (err) {
      console.error('Save custom kokurikuler activity error:', err);
      showToast(
        formatAppErrorMessage(err, 'Gagal menyimpan kegiatan kokurikuler.'),
        'error'
      );
    } finally {
      setSavingCustomActivity(false);
    }
  };

  const handleDeleteCustomActivity = (activity: KokurikulerActivity) => {
    setConfirmState({
      open: true,
      title: 'Hapus Kegiatan Kokurikuler',
      message: (
        <span>
          Hapus kegiatan <strong>{activity.name}</strong> dari daftar? Data deskripsi
          murid yang sudah tersimpan tidak akan ikut terhapus.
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
              await deleteKokurikulerActivityInFirestore(activity.id);
              if (editingCustomActivity?.id === activity.id) {
                setEditingCustomActivity(null);
                setCustomActivityInput('');
              }
              showToast(`Kegiatan "${activity.name}" dihapus.`, 'success');
            } catch (err) {
              console.error('Delete kokurikuler activity error:', err);
              showToast(
                formatAppErrorMessage(err, 'Gagal menghapus kegiatan kokurikuler.'),
                'error'
              );
            }
          },
        },
      ],
    });
  };

  // ==================== HANDLERS TAB 2: MULTI-KEGIATAN, TRI-STATE PILLS & UNIFIED AI/FALLBACK ====================
  const handleAddClassActivity = () => {
    if (!pickerActivityId) {
      showToast('Pilih kegiatan kokurikuler terlebih dahulu.', 'info');
      return;
    }
    const picked = activeActivities.find((a) => a.id === pickerActivityId);
    if (!picked) {
      showToast('Kegiatan tidak ditemukan atau tidak aktif.', 'error');
      return;
    }
    const isDuplicate = selectedClassActivities.some(
      (a) =>
        a.activityId === picked.id ||
        normalizeActivityKey(a.activityName) === normalizeActivityKey(picked.name)
    );
    if (isDuplicate) {
      showToast(`"${picked.name}" sudah ada pada daftar kegiatan aktif ${activeClass}.`, 'info');
      return;
    }

    classConfigDirtyRef.current = true;
    setSelectedClassActivities((prev) => [
      ...prev,
      { activityId: picked.id, activityName: picked.name },
    ]);
    setActiveAssessmentActivityId(picked.id);
    showToast(`"${picked.name}" ditambahkan ke ${activeClass}.`, 'success');
  };

  const handleRemoveClassActivity = (activityId: string) => {
    const target = selectedClassActivities.find((a) => a.activityId === activityId);
    classConfigDirtyRef.current = true;
    setSelectedClassActivities((prev) => prev.filter((a) => a.activityId !== activityId));
    if (target) {
      showToast(`"${target.activityName}" dihapus dari kegiatan aktif ${activeClass}.`, 'info');
    }
  };

  const handleCycleDimension = (studentId: string, dimensi: string) => {
    if (!activeAssessmentActivity) {
      showToast('Tambahkan minimal satu Kegiatan Kokurikuler Aktif untuk kelas ini terlebih dahulu.', 'info');
      return;
    }
    const actId = activeAssessmentActivity.activityId;
    dirtyStudentIdsRef.current.add(studentId);

    setDraftsByStudent((prev) => {
      const current = prev[studentId] || makeEmptyStudentDraft();
      const prevActEntry = current.assessmentsByActivityId[actId] || {
        strengthenedDimensions: [],
        needsStrengtheningDimensions: [],
      };

      const isStrong = prevActEntry.strengthenedDimensions.includes(dimensi);
      const isWeak = prevActEntry.needsStrengtheningDimensions.includes(dimensi);

      let nextStrong = prevActEntry.strengthenedDimensions.filter((d) => d !== dimensi);
      let nextWeak = prevActEntry.needsStrengtheningDimensions.filter((d) => d !== dimensi);

      if (!isStrong && !isWeak) {
        // Click 1: Neutral -> Green (Sudah Diperkuat)
        nextStrong = [...nextStrong, dimensi];
      } else if (isStrong) {
        // Click 2: Green -> Yellow (Perlu Penguatan)
        nextWeak = [...nextWeak, dimensi];
      }
      // Click 3: Yellow -> Neutral (Unselected)

      return {
        ...prev,
        [studentId]: {
          ...current,
          assessmentsByActivityId: {
            ...current.assessmentsByActivityId,
            [actId]: {
              strengthenedDimensions: nextStrong,
              needsStrengtheningDimensions: nextWeak,
            },
          },
        },
      };
    });
  };

  const handleNarrativeChange = (studentId: string, narrative: string) => {
    dirtyStudentIdsRef.current.add(studentId);
    setDraftsByStudent((prev) => {
      const current = prev[studentId] || makeEmptyStudentDraft();
      return {
        ...prev,
        [studentId]: {
          ...current,
          narrative,
        },
      };
    });
  };

  const buildFallbackNarrative = (
    stu: Student,
    summary: ReturnType<typeof summarizeStudentAssessments>
  ): string => {
    return susunDeskripsiKokurikuler({
      namaMurid: stu.name,
      kegiatanTerpilih: selectedClassActivities.map((a) => a.activityName),
      dimensiList: summary.dimensiList,
    });
  };

  const handleGenerateAllAiNarratives = async () => {
    if (selectedClassActivities.length === 0) {
      showToast(
        'Tambahkan minimal satu Kegiatan Kokurikuler Aktif untuk kelas ini terlebih dahulu.',
        'error'
      );
      return;
    }

    const targets = classStudents
      .map((stu) => {
        const d = draftsByStudent[stu.id];
        const summary = summarizeStudentAssessments(d, selectedClassActivities);
        return { stu, summary };
      })
      .filter((item) => item.summary.hasAnyDimensions);

    if (targets.length === 0) {
      showToast(
        'Klik minimal 1 dimensi Profil Lulusan pada siswa terlebih dahulu sebelum membuat narasi AI.',
        'info'
      );
      return;
    }

    aiAbortRef.current?.abort();
    singleAiAbortRef.current?.abort();
    setGeneratingSingleStudentId(null);
    const controller = new AbortController();
    aiAbortRef.current = controller;

    setGeneratingBatchAi(true);
    try {
      const result = await callKokurikulerBatchNarrativeApi(
        {
          className: activeClass,
          semester,
          academicYear,
          activityName: selectedClassActivities.map((a) => a.activityName).join(', '),
          activities: selectedClassActivities.map((a) => a.activityName),
          students: targets.map(({ stu, summary }) => ({
            studentId: stu.id,
            studentName: stu.name,
            strengthenedDimensions: summary.strengthenedDimensions,
            needsStrengtheningDimensions: summary.needsStrengtheningDimensions,
            activityAssessments: summary.activityAssessments.map((a) => ({
              activityName: a.activityName,
              strengthenedDimensions: a.strengthenedDimensions,
              needsStrengtheningDimensions: a.needsStrengtheningDimensions,
            })),
          })),
        },
        controller.signal
      );

      if (controller.signal.aborted) return;

      const narrativeMap = new Map<string, string>();
      result.items.forEach((item) => {
        if (item.studentId && item.narrative.trim()) {
          narrativeMap.set(item.studentId, item.narrative.trim());
        }
      });

      let aiUsedCount = 0;
      let fallbackCount = 0;
      targets.forEach(({ stu }) => {
        if (narrativeMap.has(stu.id)) aiUsedCount++;
        else fallbackCount++;
      });

      setDraftsByStudent((prev) => {
        const next = { ...prev };
        targets.forEach(({ stu, summary }) => {
          dirtyStudentIdsRef.current.add(stu.id);
          const aiText = narrativeMap.get(stu.id);
          const finalText = aiText || buildFallbackNarrative(stu, summary);
          const cur = next[stu.id] || makeEmptyStudentDraft();
          next[stu.id] = {
            ...cur,
            narrative: finalText,
          };
        });
        return next;
      });

      if (fallbackCount > 0) {
        const partialNote = result.partialError ? ` (${result.partialError})` : '';
        showToast(
          `Narasi terpadu selesai (${aiUsedCount} AI Gemini, ${fallbackCount} template lokal) untuk ${targets.length} siswa.${partialNote}`,
          'info'
        );
      } else {
        showToast(
          `Narasi terpadu Gemini AI selesai dibuat untuk ${targets.length} siswa di ${activeClass}.`,
          'success'
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      // Seamless quota-safe fallback to template composer
      setDraftsByStudent((prev) => {
        const next = { ...prev };
        targets.forEach(({ stu, summary }) => {
          dirtyStudentIdsRef.current.add(stu.id);
          const cur = next[stu.id] || makeEmptyStudentDraft();
          next[stu.id] = {
            ...cur,
            narrative: buildFallbackNarrative(stu, summary),
          };
        });
        return next;
      });
      const reason = formatAppErrorMessage(err, 'Kuota Gemini AI sedang padat.');
      showToast(
        `${reason} Narasi otomatis disusun menggunakan template terpadu untuk ${targets.length} siswa.`,
        'info'
      );
    } finally {
      if (aiAbortRef.current === controller) {
        aiAbortRef.current = null;
      }
      setGeneratingBatchAi(false);
    }
  };

  const handleGenerateSingleRowAi = async (stu: Student) => {
    if (generatingBatchAi || generatingSingleStudentId !== null) return;

    if (selectedClassActivities.length === 0) {
      showToast('Tambahkan minimal satu Kegiatan Kokurikuler Aktif untuk kelas ini.', 'error');
      return;
    }
    const d = draftsByStudent[stu.id];
    const summary = summarizeStudentAssessments(d, selectedClassActivities);
    if (!summary.hasAnyDimensions) {
      showToast(`Klik minimal 1 dimensi untuk ${stu.name} terlebih dahulu.`, 'info');
      return;
    }

    singleAiAbortRef.current?.abort();
    const controller = new AbortController();
    singleAiAbortRef.current = controller;

    setGeneratingSingleStudentId(stu.id);
    try {
      const result = await callKokurikulerNarrativeApi(
        {
          studentName: stu.name,
          className: activeClass,
          semester,
          academicYear,
          activityName: selectedClassActivities.map((a) => a.activityName).join(', '),
          activities: summary.activityAssessments.map((a) => ({
            activityName: a.activityName,
            strengthenedDimensions: a.strengthenedDimensions,
            needsStrengtheningDimensions: a.needsStrengtheningDimensions,
          })),
          strengthenedDimensions: summary.strengthenedDimensions,
          needsStrengtheningDimensions: summary.needsStrengtheningDimensions,
        },
        controller.signal
      );

      if (controller.signal.aborted) return;

      dirtyStudentIdsRef.current.add(stu.id);
      setDraftsByStudent((prev) => {
        const cur = prev[stu.id] || makeEmptyStudentDraft();
        return {
          ...prev,
          [stu.id]: {
            ...cur,
            narrative: result.narrative,
          },
        };
      });
      showToast(`Narasi terpadu AI untuk ${stu.name} diperbarui.`, 'success');
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        controller.signal.aborted
      ) {
        return;
      }
      dirtyStudentIdsRef.current.add(stu.id);
      const fallbackText = buildFallbackNarrative(stu, summary);
      setDraftsByStudent((prev) => {
        const cur = prev[stu.id] || makeEmptyStudentDraft();
        return {
          ...prev,
          [stu.id]: {
            ...cur,
            narrative: fallbackText,
          },
        };
      });
      const reason = formatAppErrorMessage(err, 'Layanan Gemini AI sedang padat.');
      showToast(`${reason} Narasi ${stu.name} disusun via template terpadu.`, 'info');
    } finally {
      if (singleAiAbortRef.current === controller) {
        singleAiAbortRef.current = null;
        setGeneratingSingleStudentId(null);
      }
    }
  };

  const handleSaveAllClassData = async () => {
    if (selectedClassActivities.length === 0 && !savedClassConfig) {
      showToast(
        'Tambahkan minimal satu Kegiatan Kokurikuler Aktif untuk kelas ini terlebih dahulu.',
        'error'
      );
      return;
    }

    const sameActivityRefs = (
      a: Array<{ activityId: string; activityName: string }> = [],
      b: Array<{ activityId: string; activityName: string }> = []
    ) =>
      a.length === b.length &&
      a.every(
        (item, idx) =>
          item.activityId === b[idx].activityId && item.activityName === b[idx].activityName
      );
    const sameStringArray = (a: string[] = [], b: string[] = []) =>
      a.length === b.length && a.every((val, idx) => val === b[idx]);
    const sameAssessments = (
      a: Array<{
        activityId: string;
        activityName: string;
        strengthenedDimensions: string[];
        needsStrengtheningDimensions: string[];
      }> = [],
      b: Array<{
        activityId: string;
        activityName: string;
        strengthenedDimensions: string[];
        needsStrengtheningDimensions: string[];
      }> = []
    ) =>
      a.length === b.length &&
      a.every(
        (item, idx) =>
          item.activityId === b[idx].activityId &&
          item.activityName === b[idx].activityName &&
          sameStringArray(item.strengthenedDimensions || [], b[idx].strengthenedDimensions || []) &&
          sameStringArray(
            item.needsStrengtheningDimensions || [],
            b[idx].needsStrengtheningDimensions || []
          )
      );

    const configChanged =
      !savedClassConfig ||
      !sameActivityRefs(savedClassConfig.kegiatanAktifKelas || [], selectedClassActivities);

    const primaryActivity = selectedClassActivities[0];
    const entries = classStudents
      .map((stu) => {
        const d = draftsByStudent[stu.id];
        if (!d) return null;
        const summary = summarizeStudentAssessments(d, selectedClassActivities);
        const hasNarrative = d.narrative.trim().length > 0;
        if (!summary.hasAnyDimensions && !hasNarrative) return null;

        const finalNarrative = (d.narrative.trim() || buildFallbackNarrative(stu, summary)).slice(
          0,
          2500
        );
        const activityId =
          primaryActivity?.activityId || savedRecordByStudentId[stu.id]?.activityId || 'kokurikuler';
        const activityName = (
          selectedClassActivities.map((a) => a.activityName).join(', ') ||
          savedRecordByStudentId[stu.id]?.activityName ||
          'Kegiatan Kokurikuler'
        ).slice(0, 160);
        const existingRecord = savedRecordByStudentId[stu.id];

        if (existingRecord) {
          const cleanStudentName = (stu.name || 'Siswa').trim().slice(0, 120) || 'Siswa';
          const cleanNis = (stu.nis || '-').trim().slice(0, 30) || '-';
          const cleanNisn = (stu.nisn || '-').trim().slice(0, 30) || '-';
          const isUnchanged =
            existingRecord.className === activeClass &&
            existingRecord.studentName === cleanStudentName &&
            existingRecord.nis === cleanNis &&
            existingRecord.nisn === cleanNisn &&
            existingRecord.activityId === activityId &&
            existingRecord.activityName === activityName &&
            sameStringArray(
              existingRecord.strengthenedDimensions || [],
              summary.strengthenedDimensions
            ) &&
            sameStringArray(
              existingRecord.needsStrengtheningDimensions || [],
              summary.needsStrengtheningDimensions
            ) &&
            sameActivityRefs(existingRecord.selectedActivities || [], selectedClassActivities) &&
            sameAssessments(
              existingRecord.activityAssessments || [],
              summary.activityAssessments
            ) &&
            (existingRecord.deskripsiRaporKokurikuler || existingRecord.narrative || '') ===
              finalNarrative;

          if (isUnchanged) return null;
        }

        return {
          student: stu,
          activityId,
          activityName,
          strengthenedDimensions: summary.strengthenedDimensions,
          needsStrengtheningDimensions: summary.needsStrengtheningDimensions,
          selectedActivities: selectedClassActivities,
          activityAssessments: summary.activityAssessments,
          deskripsiRaporKokurikuler: finalNarrative,
          narrative: finalNarrative,
          existingRecord,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (!configChanged && entries.length === 0) {
      classConfigDirtyRef.current = false;
      dirtyStudentIdsRef.current = new Set();
      showToast('Semua data Kokurikuler kelas ini sudah tersimpan (tidak ada perubahan).', 'info');
      return;
    }

    setSavingBatch(true);
    try {
      if (configChanged) {
        await saveKokurikulerClassConfigInFirestore({
          academicYear,
          semester,
          className: activeClass,
          kegiatanAktifKelas: selectedClassActivities,
          existingConfig: savedClassConfig || undefined,
          uid,
        });
      }
      classConfigDirtyRef.current = false;

      let savedCount = 0;
      if (entries.length > 0) {
        savedCount = await saveKokurikulerRecordsBatchInFirestore({
          academicYear,
          semester,
          className: activeClass,
          entries,
          uid,
        });
      }
      dirtyStudentIdsRef.current = new Set();

      if (savedCount > 0) {
        showToast(
          `${configChanged ? 'Daftar kegiatan & ' : ''}${savedCount} perubahan data Kokurikuler siswa kelas ${activeClass} berhasil disimpan.`,
          'success'
        );
      } else {
        showToast(
          `Daftar kegiatan aktif kelas ${activeClass} tersimpan (tidak ada perubahan nilai murid).`,
          'success'
        );
      }
    } catch (err) {
      console.error('Batch save kokurikuler error:', err);
      showToast(
        formatAppErrorMessage(
          err,
          'Gagal menyimpan data Kokurikuler kelas. Silakan coba lagi.'
        ),
        'error'
      );
    } finally {
      setSavingBatch(false);
    }
  };

  const handleDeleteSavedRecord = (stu: Student, record: KokurikulerStudentRecord) => {
    setConfirmState({
      open: true,
      title: 'Hapus Data Kokurikuler Murid',
      message: (
        <span>
          Hapus data Kokurikuler milik <strong>{stu.name}</strong> ({activeClass})?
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
              await deleteKokurikulerRecordInFirestore(record.id);
              dirtyStudentIdsRef.current.delete(stu.id);
              setDraftsByStudent((prev) => ({
                ...prev,
                [stu.id]: makeEmptyStudentDraft(),
              }));
              showToast(`Data Kokurikuler ${stu.name} berhasil dihapus.`, 'success');
            } catch (err) {
              console.error('Delete kokurikuler record error:', err);
              showToast(
                formatAppErrorMessage(err, 'Gagal menghapus data Kokurikuler murid.'),
                'error'
              );
            }
          },
        },
      ],
    });
  };

  const readyCount = useMemo(() => {
    return classStudents.filter((stu) => {
      const summary = summarizeStudentAssessments(
        draftsByStudent[stu.id],
        selectedClassActivities
      );
      return summary.hasAnyDimensions;
    }).length;
  }, [classStudents, draftsByStudent, selectedClassActivities]);

  const savedClassCount = useMemo(() => {
    return classStudents.filter((stu) => Boolean(savedRecordByStudentId[stu.id])).length;
  }, [classStudents, savedRecordByStudentId]);

  const assessedCountByActivityId = useMemo(() => {
    const counts: Record<string, number> = {};
    selectedClassActivities.forEach((act) => {
      counts[act.activityId] = classStudents.filter((stu) => {
        const entry = draftsByStudent[stu.id]?.assessmentsByActivityId?.[act.activityId];
        return Boolean(
          entry &&
            (entry.strengthenedDimensions.length > 0 ||
              entry.needsStrengtheningDimensions.length > 0)
        );
      }).length;
    });
    return counts;
  }, [selectedClassActivities, classStudents, draftsByStudent]);

  return (
    <div className="space-y-4">
      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        buttons={confirmState.buttons}
        onClose={() => setConfirmState((p) => ({ ...p, open: false }))}
      />

      {/* Header & 2-Step Tab Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div
          className={`flex flex-wrap items-center justify-between gap-3 ${
            showTopHeader ? 'border-b border-slate-100 pb-4' : ''
          }`}
        >
          <div>
            <h3 className="text-base font-bold tracking-tight text-navy-900">
              Kokurikuler — 8 Dimensi Profil Lulusan
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Alur cepat 2 langkah: pilih kegiatan aktif lalu nilai seluruh murid satu kelas sekaligus.
              {' · '}
              <span className="font-semibold text-navy-900">
                {activeActivities.length} kegiatan aktif
              </span>
              {' · '}
              <span className="font-semibold text-emerald-700">
                {savedClassCount}/{classStudents.length} murid tersimpan ({activeClass})
              </span>
            </p>
          </div>

          {showTopHeader && onSemesterChange && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-navy-900">
                TA {academicYear}
              </div>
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
            </div>
          )}
        </div>

        <nav
          className="mt-4 flex flex-wrap gap-2"
          aria-label="Sub-halaman Kokurikuler"
        >
          <button
            type="button"
            onClick={() => setInnerTab('kegiatan')}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors ${
              innerTab === 'kegiatan'
                ? 'bg-navy-900 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ClipboardList className="h-4 w-4 shrink-0" />
            <span>1. Pilih Kegiatan</span>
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
            <Users className="h-4 w-4 shrink-0" />
            <span>2. Input Nilai Murid</span>
          </button>
        </nav>
      </div>

      {/* ==================== TAB 1: PILIH KEGIATAN ==================== */}
      {innerTab === 'kegiatan' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h4 className="text-sm font-bold text-navy-900">
                  Klik Kartu Kegiatan untuk Mengaktifkan / Menonaktifkan
                </h4>
                <p className="mt-0.5 text-xs text-slate-500">
                  Kartu berwarna <strong className="text-emerald-700">Hijau (Aktif)</strong> akan muncul sebagai pilihan pada langkah <strong>2. Input Nilai Murid</strong>.
                </p>
              </div>
              {activeActivities.length > 0 && (
                <button
                  type="button"
                  onClick={() => setInnerTab('deskripsi-murid')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
                >
                  <span>Lanjut Input Nilai Murid</span>
                </button>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
              {KOKURIKULER_PRESET_CATEGORIES.map((group) => (
                <div
                  key={group.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                >
                  <h5 className="mb-2.5 border-b border-slate-200 pb-2 text-xs font-bold text-navy-900">
                    {group.category}
                  </h5>
                  <div className="space-y-2">
                    {group.items.map((item) => {
                      const existing = findActivityForPreset(item);
                      const isActive = Boolean(existing?.isActive);
                      const isBusy = togglingKey === item.label;
                      return (
                        <button
                          key={item.label}
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleTogglePresetCard(item)}
                          className={`flex w-full items-start justify-between gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-all ${
                            isActive
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-950 shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900">{item.name}</p>
                            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                              {item.detail}
                            </p>
                          </div>
                          <span
                            className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              isActive
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : isActive ? (
                              <Check className="h-3 w-3" />
                            ) : null}
                            <span>{isActive ? 'Aktif' : 'Nonaktif'}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Daftar Kegiatan Kustom (Jika Ada) */}
            {customActivities.length > 0 && (
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                <h5 className="mb-2.5 text-xs font-bold text-navy-900">
                  Kegiatan Kustom Sekolah
                </h5>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {customActivities.map((act) => {
                    const isBusy = togglingKey === act.id;
                    return (
                      <div
                        key={act.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                          act.isActive
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleExistingActivity(act)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          <span
                            className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              act.isActive
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {isBusy ? '...' : act.isActive ? 'Aktif' : 'Nonaktif'}
                          </span>
                          <span className="truncate font-semibold">{act.name}</span>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCustomActivity(act);
                              setCustomActivityInput(act.name);
                            }}
                            title="Edit nama kegiatan"
                            className="rounded p-1 text-slate-500 hover:bg-white hover:text-navy-900"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomActivity(act)}
                            title="Hapus kegiatan"
                            className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Form Kustom Sederhana di Bagian Bawah */}
            <form
              onSubmit={handleSaveCustomActivity}
              className="mt-5 flex flex-col gap-2.5 border-t border-slate-100 pt-4 sm:flex-row sm:items-end"
            >
              <div className="flex-1">
                <label
                  htmlFor="kok-custom-input"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  {editingCustomActivity
                    ? 'Edit Kegiatan Kustom'
                    : 'Tambah Kegiatan Kustom'}
                </label>
                <input
                  id="kok-custom-input"
                  type="text"
                  maxLength={160}
                  value={customActivityInput}
                  onChange={(e) => setCustomActivityInput(e.target.value)}
                  placeholder="Contoh: Projek Kokurikuler Tema Kewirausahaan"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-navy-900 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                {editingCustomActivity && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomActivity(null);
                      setCustomActivityInput('');
                    }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <X className="h-4 w-4" />
                    <span>Batal</span>
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingCustomActivity}
                  className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  <span>
                    {savingCustomActivity
                      ? 'Menyimpan...'
                      : editingCustomActivity
                      ? 'Simpan'
                      : 'Tambah'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: INPUT NILAI MURID (MULTI-KEGIATAN PER KELAS) ==================== */}
      {innerTab === 'deskripsi-murid' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h4 className="text-sm font-bold text-navy-900">
                  Input Penilaian Kokurikuler Satu Kelas (Multi-Kegiatan &amp; Narasi Terpadu)
                </h4>
                <p className="mt-0.5 text-xs text-slate-500">
                  Pilih 1 atau lebih kegiatan aktif untuk kelas ini, nilai 8 Dimensi per kegiatan (
                  <strong className="text-emerald-700">1x Hijau</strong> ·{' '}
                  <strong className="text-amber-700">2x Kuning</strong> ·{' '}
                  <strong className="text-slate-600">3x Batal</strong>), lalu buat{' '}
                  <strong>satu paragraf deskripsi terpadu</strong> per murid.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    generatingBatchAi ||
                    selectedClassActivities.length === 0 ||
                    classStudents.length === 0
                  }
                  onClick={handleGenerateAllAiNarratives}
                  className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-800 transition-colors hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {generatingBatchAi ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4 text-indigo-600" />
                  )}
                  <span>
                    {generatingBatchAi
                      ? 'Menyusun Narasi AI...'
                      : `Generate Semua Narasi dengan AI (${readyCount})`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={
                    savingBatch ||
                    (selectedClassActivities.length === 0 && !savedClassConfig) ||
                    classStudents.length === 0
                  }
                  onClick={handleSaveAllClassData}
                  className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {savingBatch ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>
                    {savingBatch ? 'Menyimpan...' : 'Simpan Semua Data Kelas'}
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]">
              {/* Pilihan Kelas */}
              <div>
                <label
                  htmlFor="kok-batch-kelas"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Kelas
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
                    id="kok-batch-kelas"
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

              {/* Multi-Pilihan Kegiatan Kokurikuler Aktif per Kelas */}
              <div>
                <label
                  htmlFor="kok-batch-kegiatan-picker"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Kegiatan Kokurikuler (Aktif) untuk {activeClass} ({selectedClassActivities.length} dipilih)
                </label>

                {activeActivities.length === 0 ? (
                  <div className="flex h-10 items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs text-amber-800">
                    <span>Belum ada kegiatan yang berstatus Aktif.</span>
                    <button
                      type="button"
                      onClick={() => setInnerTab('kegiatan')}
                      className="font-bold text-navy-900 underline underline-offset-2"
                    >
                      Pilih Kegiatan
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        id="kok-batch-kegiatan-picker"
                        value={pickerActivityId}
                        onChange={(e) => setPickerActivityId(e.target.value)}
                        disabled={availableToAddActivities.length === 0}
                        className="h-10 min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-navy-900 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                      >
                        {availableToAddActivities.length === 0 ? (
                          <option value="">Semua kegiatan aktif sudah ditambahkan</option>
                        ) : (
                          groupedAvailableToAdd.map((group) => (
                            <optgroup key={group.category} label={group.category}>
                              {group.items.map((act) => (
                                <option key={act.id} value={act.id}>
                                  {act.name}
                                </option>
                              ))}
                            </optgroup>
                          ))
                        )}
                      </select>

                      <button
                        type="button"
                        disabled={!pickerActivityId || availableToAddActivities.length === 0}
                        onClick={handleAddClassActivity}
                        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-navy-700 bg-navy-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Tambah Kegiatan</span>
                      </button>
                    </div>

                    {/* Daftar Chip/Tag Kegiatan Terpilih */}
                    {selectedClassActivities.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {selectedClassActivities.map((act) => (
                          <span
                            key={act.activityId}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900"
                          >
                            <span>{act.activityName}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveClassActivity(act.activityId)}
                              aria-label={`Hapus ${act.activityName} dari ${activeClass}`}
                              className="inline-flex h-4 w-4 items-center justify-center rounded hover:bg-emerald-200/80 text-emerald-800"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        <span>
                          Belum ada kegiatan dipilih untuk <strong>{activeClass}</strong>. Pilih kegiatan di atas lalu klik <strong>+ Tambah Kegiatan</strong> agar penilaian 8 Dimensi dan narasi rapor dapat disusun.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Sub-tab Per Kegiatan Aktif di Kelas untuk Input 8 Dimensi */}
            {selectedClassActivities.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-3.5">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Pilih Sub-Tab Kegiatan untuk Menilai 8 Dimensi Profil Lulusan:
                </p>
                <div className="flex flex-wrap gap-2">
                  {selectedClassActivities.map((act, idx) => {
                    const isActive = act.activityId === activeAssessmentActivityId;
                    const assessed = assessedCountByActivityId[act.activityId] || 0;
                    return (
                      <button
                        key={act.activityId}
                        type="button"
                        onClick={() => setActiveAssessmentActivityId(act.activityId)}
                        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                          isActive
                            ? 'border-navy-900 bg-navy-900 text-white shadow-xs'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span>{act.activityName}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-white text-slate-600 border border-slate-200'
                          }`}
                        >
                          {assessed}/{classStudents.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Batch Student Table */}
          <div className="rounded-xl border border-slate-200 bg-white">
            {classStudents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Belum ada data murid pada kelas <strong>{activeClass}</strong>.
              </div>
            ) : selectedClassActivities.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Tambahkan minimal satu <strong>Kegiatan Kokurikuler (Aktif)</strong> untuk kelas{' '}
                <strong>{activeClass}</strong> di panel atas sebelum menilai 8 Dimensi murid.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1060px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="w-12 px-3 py-3 text-center">No</th>
                      <th className="w-52 px-3 py-3 text-left">Nama Murid</th>
                      <th className="min-w-[430px] px-3 py-3 text-left">
                        8 Dimensi ({activeAssessmentActivity?.activityName || 'Kegiatan'})
                      </th>
                      <th className="min-w-[320px] px-3 py-3 text-left">
                        Narasi Deskripsi Rapor (Satu Paragraf Terpadu)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {classStudents.map((stu, idx) => {
                      const draft = draftsByStudent[stu.id] || makeEmptyStudentDraft();
                      const actAssessment =
                        (activeAssessmentActivity &&
                          draft.assessmentsByActivityId[activeAssessmentActivity.activityId]) || {
                          strengthenedDimensions: [],
                          needsStrengtheningDimensions: [],
                        };
                      const summary = summarizeStudentAssessments(
                        draft,
                        selectedClassActivities
                      );
                      const saved = savedRecordByStudentId[stu.id];
                      const isSingleGenerating = generatingSingleStudentId === stu.id;

                      return (
                        <tr key={stu.id} className="align-top hover:bg-slate-50/60">
                          <td className="px-3 py-3 text-center font-mono text-xs font-semibold tabular-nums text-slate-600">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-semibold text-slate-900">{stu.name}</p>
                            <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                              NISN: {stu.nisn || '-'}
                            </p>
                            {selectedClassActivities.length > 1 && (
                              <p className="mt-1 text-[10px] text-slate-500">
                                Total: <strong className="text-emerald-700">{summary.strengthenedDimensions.length} kuat</strong> ·{' '}
                                <strong className="text-amber-700">{summary.needsStrengtheningDimensions.length} perlu penguatan</strong>
                              </p>
                            )}
                            {saved && (
                              <div className="mt-1.5 flex items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Tersimpan
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSavedRecord(stu, saved)}
                                  title={`Hapus data tersimpan ${stu.name}`}
                                  className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-1.5">
                              {PROFIL_LULUSAN_DIMENSI.map((dim) => {
                                const isStrong =
                                  actAssessment.strengthenedDimensions.includes(dim);
                                const isWeak =
                                  actAssessment.needsStrengtheningDimensions.includes(dim);
                                const shortLabel = SHORT_DIMENSI_LABELS[dim] || dim;
                                return (
                                  <button
                                    key={dim}
                                    type="button"
                                    onClick={() => handleCycleDimension(stu.id, dim)}
                                    title={`${dim} (${activeAssessmentActivity?.activityName || ''}) — 1x Hijau: Sudah Diperkuat, 2x Kuning: Perlu Penguatan, 3x Netral`}
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                                      isStrong
                                        ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                                        : isWeak
                                        ? 'border-amber-300 bg-amber-100 text-amber-900'
                                        : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                                    }`}
                                  >
                                    <span
                                      className={`h-2 w-2 rounded-full ${
                                        isStrong
                                          ? 'bg-emerald-600'
                                          : isWeak
                                          ? 'bg-amber-500'
                                          : 'bg-slate-400'
                                      }`}
                                    />
                                    <span className="whitespace-nowrap">{shortLabel}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="space-y-1.5">
                              <textarea
                                rows={3}
                                maxLength={2500}
                                value={draft.narrative}
                                onChange={(e) =>
                                  handleNarrativeChange(stu.id, e.target.value)
                                }
                                placeholder="Klik 'Generate Semua Narasi dengan AI' atau tulis manual satu paragraf terpadu di sini..."
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs leading-relaxed text-slate-800 focus:border-navy-900 focus:outline-none"
                              />
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  disabled={
                                    generatingSingleStudentId !== null ||
                                    generatingBatchAi ||
                                    selectedClassActivities.length === 0
                                  }
                                  onClick={() => handleGenerateSingleRowAi(stu)}
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/70 px-2 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                                >
                                  {isSingleGenerating ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Sparkles className="h-3 w-3" />
                                  )}
                                  <span>
                                    {isSingleGenerating ? 'Menyusun...' : 'Buat AI Baris Ini'}
                                  </span>
                                </button>
                              </div>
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
    </div>
  );
};
