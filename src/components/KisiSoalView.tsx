import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Copy,
  FileCheck2,
  FileDown,
  FilePlus2,
  FileSpreadsheet,
  Loader2,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  createKisiSoalPacketInFirestore,
  deleteKisiSoalPacketInFirestore,
  updateKisiSoalPacketInFirestore,
} from '../services/firestoreService';
import {
  buildStarterKisiSoalItems,
  CLASS_LIST,
  computeKisiSoalSummary,
  createEmptyKisiSoalItem,
  formatIndonesianDate,
  getDefaultScoreWeight,
  getLocalDateISO,
  getSuggestedCognitiveLevel,
  KISI_SOAL_ASSESSMENT_TYPES,
  KISI_SOAL_COGNITIVE_LEVELS,
  KISI_SOAL_DIFFICULTIES,
  KISI_SOAL_DIFFICULTY_MODES,
  KISI_SOAL_FORMAT_MODES,
  KISI_SOAL_QUESTION_FORMATS,
  resolveSubjectsForClassAndSemester,
  type ClassName,
  type HomeroomTeacher,
  type KisiSoalAssessmentType,
  type KisiSoalDifficulty,
  type KisiSoalDifficultyMode,
  type KisiSoalFormatMode,
  type KisiSoalPacket,
  type KisiSoalQuestionFormat,
  type KisiSoalQuestionItem,
  type RaporTpConfig,
  type SchoolSettings,
  type TeacherItem,
} from '../types';
import { callKisiSoalGenerateApi } from '../utils/modulApi';
import { buildKisiSoalWordDocHtml } from '../utils/kisiSoalWordExport';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import {
  downloadWordDocHtml,
  measureRenderedTableColumnRatios,
  normalizeImageForWord,
} from '../utils/wordDocExport';
import { ConfirmModal } from './ConfirmModal';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { usePrint } from './PrintProvider';
import { useToast } from './Toast';

interface KisiSoalViewProps {
  packets: KisiSoalPacket[];
  settings: SchoolSettings;
  availableClasses: ClassName[];
  teachersByClass: Partial<Record<ClassName, HomeroomTeacher>>;
  teachersList: TeacherItem[];
  tpConfigs: RaporTpConfig[];
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  teacherRestrictedClass: ClassName | '';
  defaultTeacherName: string;
  defaultTeacherNip?: string;
  isAdmin: boolean;
  uid: string;
}

type KisiSoalTab = 'builder' | 'preview' | 'archive';
type PrintSheetMode = 'kisi' | 'soal' | 'kunci';

const CUSTOM_SUBJECT_OPTION = '__CUSTOM_SUBJECT__';

function getDifficultyBadgeClass(difficulty: KisiSoalDifficulty): string {
  if (difficulty === 'Mudah') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
  if (difficulty === 'Sedang') {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }
  return 'border-rose-200 bg-rose-50 text-rose-700';
}

function getFormatBadgeClass(format: KisiSoalQuestionFormat): string {
  if (format === 'Pilihan Ganda') {
    return 'border-sky-200 bg-sky-50 text-sky-700';
  }
  if (format === 'Isian') {
    return 'border-indigo-200 bg-indigo-50 text-indigo-700';
  }
  return 'border-purple-200 bg-purple-50 text-purple-700';
}

export const KisiSoalView: React.FC<KisiSoalViewProps> = ({
  packets,
  settings,
  availableClasses,
  teachersByClass,
  teachersList,
  tpConfigs,
  activeClass,
  onClassChange,
  teacherRestrictedClass,
  defaultTeacherName,
  defaultTeacherNip = '',
  isAdmin,
  uid,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();

  const isClassLocked = Boolean(!isAdmin && teacherRestrictedClass);
  const effectiveClass = isClassLocked ? teacherRestrictedClass : activeClass;
  const academicYear = settings.academicYear || '2026/2027';

  const classList = useMemo(() => {
    const base =
      availableClasses && availableClasses.length > 0 ? [...availableClasses] : [...CLASS_LIST];
    if (effectiveClass && !base.includes(effectiveClass)) {
      base.unshift(effectiveClass);
    }
    return base;
  }, [availableClasses, effectiveClass]);

  const [subTab, setSubTab] = useState<KisiSoalTab>('builder');
  const [printSheetMode, setPrintSheetMode] = useState<PrintSheetMode>('kisi');

  // Active editing packet ID (null means new unsaved draft)
  const [editingPacketId, setEditingPacketId] = useState<string | null>(null);
  const [editingOwnerUid, setEditingOwnerUid] = useState<string | null>(null);

  // Form Metadata State
  const [title, setTitle] = useState('');
  const [assessmentType, setAssessmentType] = useState<KisiSoalAssessmentType>('Ulangan Harian');
  const [formatMode, setFormatMode] = useState<KisiSoalFormatMode>('Campuran');
  const [difficultyMode, setDifficultyMode] = useState<KisiSoalDifficultyMode>('Campuran');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(settings.semester || 'Ganjil');
  const [subjectSelection, setSubjectSelection] = useState<string>('');
  const [customSubjectName, setCustomSubjectName] = useState<string>('');
  const [learningTopics, setLearningTopics] = useState<string[]>(['']);
  const [learningObjective, setLearningObjective] = useState('');
  const [durationMinutes, setDurationMinutes] = useState<number>(60);

  const cleanLearningTopics = useMemo(
    () => learningTopics.map((t) => t.trim()).filter(Boolean).slice(0, 20),
    [learningTopics]
  );
  const combinedLearningMaterial = useMemo(
    () => cleanLearningTopics.join(' • ').slice(0, 1200),
    [cleanLearningTopics]
  );

  const defaultHomeroom = teachersByClass[effectiveClass];
  const personalMatchedTeacher = useMemo(() => {
    const cleanDefault = defaultTeacherName.trim().replace(/\s+/g, ' ').toLowerCase();
    const baseDefault = defaultTeacherName.split(',')[0].trim().replace(/\s+/g, ' ').toLowerCase();
    if (!cleanDefault) return undefined;
    return (
      teachersList.find(
        (t) => t.name.trim().replace(/\s+/g, ' ').toLowerCase() === cleanDefault
      ) ||
      teachersList.find(
        (t) =>
          baseDefault &&
          t.name.split(',')[0].trim().replace(/\s+/g, ' ').toLowerCase() === baseDefault
      )
    );
  }, [defaultTeacherName, teachersList]);

  const resolvedDefaultTeacherName = useMemo(
    () =>
      defaultTeacherName.trim() ||
      personalMatchedTeacher?.name?.trim() ||
      defaultHomeroom?.name?.trim() ||
      '',
    [defaultTeacherName, personalMatchedTeacher?.name, defaultHomeroom?.name]
  );

  const resolvedDefaultTeacherNip = useMemo(
    () =>
      defaultTeacherNip.trim() ||
      personalMatchedTeacher?.nip?.trim() ||
      (!defaultTeacherName.trim() ? defaultHomeroom?.nip?.trim() || '' : ''),
    [defaultTeacherNip, personalMatchedTeacher?.nip, defaultTeacherName, defaultHomeroom?.nip]
  );

  const teacherEditedManuallyRef = useRef(false);
  const [teacherName, setTeacherName] = useState<string>(resolvedDefaultTeacherName);
  const [teacherNip, setTeacherNip] = useState<string>(resolvedDefaultTeacherNip);

  // Items
  const [items, setItems] = useState<KisiSoalQuestionItem[]>(() => [
    createEmptyKisiSoalItem({ orderNumber: 1, format: 'Pilihan Ganda', difficulty: 'Mudah' }),
  ]);

  // Generation & Saving State
  const [starterCount, setStarterCount] = useState<number>(5);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiProgress, setAiProgress] = useState<{ done: number; total: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<KisiSoalPacket | null>(null);
  const previewSheetRef = useRef<HTMLDivElement>(null);

  // Archive Filters
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveTypeFilter, setArchiveTypeFilter] = useState<string>('ALL');
  const [archiveClassFilter, setArchiveClassFilter] = useState<string>('ALL');
  const [archiveFormatFilter, setArchiveFormatFilter] = useState<string>('ALL');
  const [archiveDifficultyFilter, setArchiveDifficultyFilter] = useState<string>('ALL');

  useEffect(() => {
    setSemester(settings.semester || 'Ganjil');
  }, [settings.semester]);

  const availableSubjects = useMemo(() => {
    return resolveSubjectsForClassAndSemester({
      className: effectiveClass,
      academicYear,
      semester,
      tpConfigs,
    });
  }, [academicYear, effectiveClass, semester, tpConfigs]);

  useEffect(() => {
    if (!subjectSelection) {
      setSubjectSelection(availableSubjects[0] || CUSTOM_SUBJECT_OPTION);
    }
  }, [availableSubjects, subjectSelection]);

  useEffect(() => {
    if (!editingPacketId && !teacherEditedManuallyRef.current) {
      setTeacherName(resolvedDefaultTeacherName);
      setTeacherNip(resolvedDefaultTeacherNip);
    }
  }, [editingPacketId, resolvedDefaultTeacherName, resolvedDefaultTeacherNip]);

  const resolvedSubjectName =
    subjectSelection === CUSTOM_SUBJECT_OPTION
      ? customSubjectName.trim()
      : subjectSelection.trim();

  const summary = useMemo(() => computeKisiSoalSummary(items), [items]);

  const canModifyEditingPacket = useMemo(() => {
    if (!editingPacketId) return true;
    return isAdmin || !editingOwnerUid || editingOwnerUid === uid;
  }, [editingOwnerUid, editingPacketId, isAdmin, uid]);

  const schoolLogoSrc = useMemo(() => getSchoolLogoSrc(settings), [settings]);

  const formatTopicSummary = (topics: string[]) => {
    if (topics.length === 0) return '';
    if (topics.length === 1) return topics[0];
    if (topics.length === 2) return `${topics[0]} & ${topics[1]}`;
    return `${topics[0]}, ${topics[1]} (+${topics.length - 2} materi)`;
  };

  const resetDraft = (preserveMeta = false) => {
    setEditingPacketId(null);
    setEditingOwnerUid(null);
    teacherEditedManuallyRef.current = false;
    if (!preserveMeta) {
      setTitle('');
      setAssessmentType('Ulangan Harian');
      setFormatMode('Campuran');
      setDifficultyMode('Campuran');
      setLearningTopics(['']);
      setLearningObjective('');
      setDurationMinutes(60);
      setSubjectSelection(availableSubjects[0] || CUSTOM_SUBJECT_OPTION);
      setCustomSubjectName('');
    }
    setTeacherName(resolvedDefaultTeacherName);
    setTeacherNip(resolvedDefaultTeacherNip);
    setItems([
      createEmptyKisiSoalItem({
        orderNumber: 1,
        format: formatMode === 'Campuran' ? 'Pilihan Ganda' : formatMode,
        difficulty: difficultyMode === 'Campuran' ? 'Mudah' : difficultyMode,
      }),
    ]);
  };

  const applySuggestedTitle = () => {
    const subj = resolvedSubjectName || 'Mata Pelajaran';
    const matSummary = formatTopicSummary(cleanLearningTopics);
    const nextTitle = matSummary
      ? `${assessmentType} ${subj} - ${matSummary}`
      : `${assessmentType} ${subj} (${effectiveClass})`;
    setTitle(nextTitle.slice(0, 160));
  };

  const handleLoadPacketToEditor = (packet: KisiSoalPacket, asDuplicate = false) => {
    if (!asDuplicate && !isClassLocked) {
      onClassChange(packet.className);
    }
    if (asDuplicate) {
      setEditingPacketId(null);
      setEditingOwnerUid(null);
      setTitle(`${packet.title} (Salinan)`.slice(0, 160));
    } else {
      setEditingPacketId(packet.id);
      setEditingOwnerUid(packet.createdBy || null);
      setTitle(packet.title);
    }

    setAssessmentType(packet.assessmentType);
    setFormatMode(packet.formatMode);
    setDifficultyMode(packet.difficultyMode);
    setSemester(packet.semester);

    const subj = packet.subjectName || '';
    const subjForPacketClass = resolveSubjectsForClassAndSemester({
      className: isClassLocked ? effectiveClass : packet.className,
      academicYear: packet.academicYear || academicYear,
      semester: packet.semester,
      tpConfigs,
    });
    if (subjForPacketClass.includes(subj)) {
      setSubjectSelection(subj);
      setCustomSubjectName('');
    } else {
      setSubjectSelection(CUSTOM_SUBJECT_OPTION);
      setCustomSubjectName(subj);
    }

    if (Array.isArray(packet.learningTopics) && packet.learningTopics.length > 0) {
      setLearningTopics(packet.learningTopics.map((t) => t.trim()).filter(Boolean));
    } else if (packet.learningMaterial) {
      const splitTopics = packet.learningMaterial
        .split(/\s*[•\n]\s*/)
        .map((t) => t.trim())
        .filter(Boolean);
      setLearningTopics(splitTopics.length > 0 ? splitTopics : ['']);
    } else {
      setLearningTopics(['']);
    }

    setLearningObjective(packet.learningObjective || '');
    setDurationMinutes(packet.durationMinutes || 60);
    teacherEditedManuallyRef.current = Boolean(packet.teacherName?.trim());
    setTeacherName(packet.teacherName || resolvedDefaultTeacherName || '');
    setTeacherNip(packet.teacherNip || (packet.teacherName ? '' : resolvedDefaultTeacherNip));

    const clonedItems = (packet.items || []).map((it, idx) => ({
      ...it,
      id: asDuplicate ? `item_${idx + 1}_${Math.random().toString(36).slice(2, 7)}` : it.id,
      orderNumber: idx + 1,
    }));
    setItems(
      clonedItems.length > 0
        ? clonedItems
        : [createEmptyKisiSoalItem({ orderNumber: 1 })]
    );
    setSubTab('builder');
  };

  const handleAddLearningTopic = () => {
    if (learningTopics.length >= 20) {
      showToast('Maksimal 20 topik / materi pembelajaran per paket soal.', 'info');
      return;
    }
    setLearningTopics((prev) => [...prev, '']);
  };

  const handleUpdateLearningTopic = (idx: number, val: string) => {
    setLearningTopics((prev) => prev.map((t, i) => (i === idx ? val : t)));
  };

  const handleRemoveLearningTopic = (idx: number) => {
    if (learningTopics.length <= 1) {
      setLearningTopics(['']);
      return;
    }
    setLearningTopics((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddItem = () => {
    if (items.length >= 50) {
      showToast('Maksimal 50 butir soal per paket KisiSoal.', 'error');
      return;
    }
    const defaultFmt: KisiSoalQuestionFormat =
      formatMode === 'Campuran' ? 'Pilihan Ganda' : formatMode;
    const defaultDiff: KisiSoalDifficulty =
      difficultyMode === 'Campuran' ? 'Sedang' : difficultyMode;
    const defaultTopic =
      cleanLearningTopics.length > 0
        ? cleanLearningTopics[items.length % cleanLearningTopics.length]
        : '';
    setItems((prev) => [
      ...prev,
      createEmptyKisiSoalItem({
        orderNumber: prev.length + 1,
        format: defaultFmt,
        difficulty: defaultDiff,
        materialTopic: defaultTopic,
        learningObjective,
      }),
    ]);
  };

  const handleUpdateItem = (
    index: number,
    patch: Partial<KisiSoalQuestionItem>
  ) => {
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const next: KisiSoalQuestionItem = { ...item, ...patch };
        if (patch.format && patch.format !== item.format) {
          if (patch.format === 'Pilihan Ganda') {
            next.answerKey = ['A', 'B', 'C', 'D'].includes(next.answerKey)
              ? next.answerKey
              : 'A';
          } else if (['A', 'B', 'C', 'D'].includes(next.answerKey)) {
            next.answerKey = '';
          }
          next.scoreWeight = getDefaultScoreWeight(patch.format);
        }
        if (patch.difficulty && patch.difficulty !== item.difficulty && !patch.cognitiveLevel) {
          next.cognitiveLevel = getSuggestedCognitiveLevel(patch.difficulty);
        }
        return next;
      })
    );
  };

  const handleMoveItem = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next.map((it, idx) => ({ ...it, orderNumber: idx + 1 }));
    });
  };

  const handleDuplicateItem = (index: number) => {
    if (items.length >= 50) {
      showToast('Maksimal 50 butir soal per paket KisiSoal.', 'error');
      return;
    }
    setItems((prev) => {
      const source = prev[index];
      const clone: KisiSoalQuestionItem = {
        ...source,
        id: `item_${prev.length + 1}_${Math.random().toString(36).slice(2, 7)}`,
      };
      const next = [...prev.slice(0, index + 1), clone, ...prev.slice(index + 1)];
      return next.map((it, idx) => ({ ...it, orderNumber: idx + 1 }));
    });
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) {
      showToast('Minimal harus terdapat 1 butir soal.', 'error');
      return;
    }
    setItems((prev) =>
      prev
        .filter((_, idx) => idx !== index)
        .map((it, idx) => ({ ...it, orderNumber: idx + 1 }))
    );
  };

  const handleSyncModeToAllItems = () => {
    setItems((prev) =>
      prev.map((it) => {
        const nextFormat: KisiSoalQuestionFormat =
          formatMode === 'Campuran' ? it.format : formatMode;
        const nextDiff: KisiSoalDifficulty =
          difficultyMode === 'Campuran' ? it.difficulty : difficultyMode;
        return {
          ...it,
          format: nextFormat,
          difficulty: nextDiff,
          cognitiveLevel: getSuggestedCognitiveLevel(nextDiff),
          answerKey:
            nextFormat === 'Pilihan Ganda'
              ? ['A', 'B', 'C', 'D'].includes(it.answerKey)
                ? it.answerKey
                : 'A'
              : ['A', 'B', 'C', 'D'].includes(it.answerKey)
              ? ''
              : it.answerKey,
          scoreWeight:
            nextFormat !== it.format ? getDefaultScoreWeight(nextFormat) : it.scoreWeight,
        };
      })
    );
    showToast('Pengaturan bentuk dan kesulitan telah diterapkan ke seluruh butir soal.', 'success');
  };

  const handleBuildTemplateItems = () => {
    if (!resolvedSubjectName) {
      showToast('Pilih atau isi Mata Pelajaran terlebih dahulu.', 'error');
      return;
    }
    const topicsForTemplate =
      cleanLearningTopics.length > 0 ? cleanLearningTopics : [resolvedSubjectName];
    const generated = buildStarterKisiSoalItems({
      count: starterCount,
      formatMode,
      difficultyMode,
      subjectName: resolvedSubjectName,
      learningMaterial: combinedLearningMaterial || resolvedSubjectName,
      learningTopics: topicsForTemplate,
      learningObjective,
      className: effectiveClass,
    });
    setItems(generated);
    if (!title.trim()) {
      const matSummary = formatTopicSummary(cleanLearningTopics);
      setTitle(
        `${assessmentType} ${resolvedSubjectName}${matSummary ? ` - ${matSummary}` : ''}`.slice(
          0,
          160
        )
      );
    }
    showToast(
      `Berhasil menyiapkan ${generated.length} kerangka kisi-kisi & soal (${formatMode}, ${difficultyMode}) mencakup ${topicsForTemplate.length} materi. Silakan lengkapi redaksi soalnya.`,
      'success'
    );
  };

  const handleGenerateWithAi = async () => {
    if (!resolvedSubjectName) {
      showToast('Pilih atau isi Mata Pelajaran terlebih dahulu.', 'error');
      return;
    }
    if (cleanLearningTopics.length === 0) {
      showToast('Isi minimal 1 Topik / Materi Pembelajaran terlebih dahulu.', 'error');
      return;
    }
    setGeneratingAi(true);
    setAiProgress({ done: 0, total: starterCount });
    try {
      const res = await callKisiSoalGenerateApi(
        {
          assessmentType,
          formatMode,
          difficultyMode,
          className: effectiveClass,
          semester,
          subjectName: resolvedSubjectName,
          learningMaterial: combinedLearningMaterial,
          learningTopics: cleanLearningTopics,
          learningObjective: learningObjective.trim(),
          questionCount: starterCount,
        },
        undefined,
        (done, total) => setAiProgress({ done, total })
      );
      setItems(res.items);
      if (!title.trim()) {
        const matSummary = formatTopicSummary(cleanLearningTopics);
        setTitle(`${assessmentType} ${resolvedSubjectName} - ${matSummary}`.slice(0, 160));
      }
      if (res.partialError) {
        showToast(
          `Tersusun ${res.items.length} dari ${starterCount} butir soal (${res.partialError}). Anda dapat melengkapi sisanya atau menyunting langsung.`,
          'info'
        );
      } else {
        showToast(
          `Berhasil menyusun ${res.items.length} butir kisi-kisi & soal otomatis mencakup ${cleanLearningTopics.length} materi. Silakan tinjau dan sesuaikan seperlunya.`,
          'success'
        );
      }
    } catch (err) {
      const fallbackItems = buildStarterKisiSoalItems({
        count: starterCount,
        formatMode,
        difficultyMode,
        subjectName: resolvedSubjectName,
        learningMaterial: combinedLearningMaterial,
        learningTopics: cleanLearningTopics,
        learningObjective,
        className: effectiveClass,
      });
      setItems(fallbackItems);
      if (!title.trim()) {
        const matSummary = formatTopicSummary(cleanLearningTopics);
        setTitle(`${assessmentType} ${resolvedSubjectName} - ${matSummary}`.slice(0, 160));
      }
      const errMsg = err instanceof Error ? err.message : 'Layanan AI sedang tidak tersedia.';
      showToast(
        `${errMsg} Kerangka kisi-kisi & soal terstruktur (${fallbackItems.length} butir) disiapkan otomatis agar Anda tetap dapat mengedit.`,
        'error'
      );
    } finally {
      setGeneratingAi(false);
      setAiProgress(null);
    }
  };

  const handleSavePacket = async (saveAsNew = false) => {
    const matSummary = formatTopicSummary(cleanLearningTopics);
    const effectiveTitle =
      title.trim() ||
      (resolvedSubjectName && matSummary ? `${assessmentType} ${resolvedSubjectName} - ${matSummary}` : '');
    if (!effectiveTitle) {
      showToast('Isi Judul Paket atau Materi Pembelajaran terlebih dahulu.', 'error');
      return;
    }
    if (!resolvedSubjectName) {
      showToast('Mata Pelajaran wajib dipilih atau diisi.', 'error');
      return;
    }
    if (cleanLearningTopics.length === 0) {
      showToast('Minimal 1 Topik / Materi Pembelajaran wajib diisi.', 'error');
      return;
    }
    if (!teacherName.trim()) {
      showToast('Nama Guru / Penyusun wajib diisi.', 'error');
      return;
    }
    const validItems = items.filter((it) => it.questionText.trim().length > 0);
    if (validItems.length === 0) {
      showToast('Isi minimal 1 pertanyaan soal sebelum menyimpan.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: effectiveTitle,
        assessmentType,
        formatMode,
        difficultyMode,
        academicYear,
        semester,
        className: effectiveClass,
        subjectName: resolvedSubjectName,
        learningMaterial: combinedLearningMaterial,
        learningTopics: cleanLearningTopics,
        learningObjective: learningObjective.trim(),
        durationMinutes,
        teacherName: teacherName.trim(),
        teacherNip: teacherNip.trim(),
        items: validItems,
        uid,
      };

      if (editingPacketId && !saveAsNew && canModifyEditingPacket) {
        await updateKisiSoalPacketInFirestore({
          ...payload,
          packetId: editingPacketId,
        });
        showToast('Perubahan paket KisiSoal berhasil disimpan ke cloud.', 'success');
      } else {
        const newId = await createKisiSoalPacketInFirestore(payload);
        setEditingPacketId(newId);
        setEditingOwnerUid(uid);
        if (!title.trim()) setTitle(effectiveTitle);
        showToast('Paket KisiSoal baru berhasil disimpan ke cloud.', 'success');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyimpan paket KisiSoal.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingId(deleteTarget.id);
    try {
      await deleteKisiSoalPacketInFirestore(deleteTarget.id);
      if (editingPacketId === deleteTarget.id) {
        resetDraft(true);
      }
      showToast('Paket KisiSoal berhasil dihapus.', 'success');
      setDeleteTarget(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menghapus paket KisiSoal.',
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const filteredPackets = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    return packets.filter((pkt) => {
      if (archiveTypeFilter !== 'ALL' && pkt.assessmentType !== archiveTypeFilter) return false;
      if (archiveClassFilter !== 'ALL' && pkt.className !== archiveClassFilter) return false;
      if (archiveFormatFilter !== 'ALL' && pkt.formatMode !== archiveFormatFilter) return false;
      if (archiveDifficultyFilter !== 'ALL' && pkt.difficultyMode !== archiveDifficultyFilter)
        return false;
      if (q) {
        const topicsStr = (pkt.learningTopics || []).join(' ');
        const hay = `${pkt.title} ${pkt.subjectName} ${pkt.learningMaterial} ${topicsStr} ${pkt.teacherName} ${pkt.className}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    archiveClassFilter,
    archiveDifficultyFilter,
    archiveFormatFilter,
    archiveSearch,
    archiveTypeFilter,
    packets,
  ]);

  const handlePrintActiveSheet = () => {
    const docLabel =
      printSheetMode === 'kisi'
        ? 'Kisi_Kisi_Soal'
        : printSheetMode === 'soal'
        ? 'Naskah_Soal'
        : 'Kunci_Jawaban_Penskoran';
    printDocument({
      title: `${docLabel}_${resolvedSubjectName || 'KisiSoal'}_${effectiveClass}`,
      orientation: printSheetMode === 'kisi' ? 'landscape' : 'portrait',
      paperSize: 'A4',
    });
  };

  const printableTitle =
    title.trim() ||
    `${assessmentType}${resolvedSubjectName ? ` ${resolvedSubjectName}` : ''}${
      cleanLearningTopics.length > 0 ? ` - ${formatTopicSummary(cleanLearningTopics)}` : ''
    }`;

  const handleDownloadWordActiveSheet = async () => {
    if (exportingWord) return;
    setExportingWord(true);
    try {
      const measuredRatiosList =
        printSheetMode === 'kisi' || printSheetMode === 'kunci'
          ? measureRenderedTableColumnRatios(previewSheetRef.current, 'table.print-table')
          : [];
      const [logoAsset, ttdAsset] = await Promise.all([
        normalizeImageForWord(schoolLogoSrc),
        normalizeImageForWord(settings.ttdKepsek),
      ]);
      const docHtml = buildKisiSoalWordDocHtml({
        mode: printSheetMode,
        settings,
        assessmentType,
        printableTitle,
        subjectName: resolvedSubjectName,
        className: effectiveClass,
        semester,
        academicYear,
        durationMinutes,
        learningTopics: cleanLearningTopics,
        learningMaterial: combinedLearningMaterial,
        defaultLearningObjective: learningObjective,
        teacherName,
        teacherNip,
        items,
        totalScore: summary.totalScore,
        logoAsset,
        ttdAsset,
        measuredTableRatios: measuredRatiosList[0],
      });

      const docLabel =
        printSheetMode === 'kisi'
          ? 'Kisi_Kisi_Soal'
          : printSheetMode === 'soal'
          ? 'Naskah_Soal'
          : 'Kunci_Jawaban_Penskoran';
      const safePart = (val: string) =>
        val
          .trim()
          .replace(/[^\w\s-]/g, '')
          .replace(/\s+/g, '_')
          .slice(0, 48);
      const fileName = `${docLabel}_${safePart(resolvedSubjectName || 'KisiSoal')}_${safePart(
        effectiveClass || 'Kelas'
      )}.doc`;
      downloadWordDocHtml(docHtml, fileName);

      const sheetLabel =
        printSheetMode === 'kisi'
          ? 'Lembar Kisi-Kisi'
          : printSheetMode === 'soal'
          ? 'Naskah Soal Siswa'
          : 'Kunci & Pedoman Penskoran';
      showToast(`${sheetLabel} (.doc) berhasil diunduh sesuai desain di aplikasi.`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error
          ? `Gagal mengunduh Word (.doc): ${err.message}`
          : 'Gagal mengunduh dokumen Word (.doc). Silakan coba kembali.',
        'error'
      );
    } finally {
      setExportingWord(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Navigasi Sub-Tab KisiSoal */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200/80 bg-[linear-gradient(180deg,#F3F8FF_0%,#FFFFFF_70%)] p-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'builder'}
            onClick={() => setSubTab('builder')}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
              subTab === 'builder'
                ? 'bg-sky-800 text-white shadow-xs'
                : 'text-slate-600 hover:bg-sky-50 hover:text-sky-900'
            }`}
          >
            <FilePlus2 className="h-4 w-4" />
            <span>Penyusun Kisi &amp; Soal</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'preview'}
            onClick={() => setSubTab('preview')}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
              subTab === 'preview'
                ? 'bg-sky-800 text-white shadow-xs'
                : 'text-slate-600 hover:bg-sky-50 hover:text-sky-900'
            }`}
          >
            <Printer className="h-4 w-4" />
            <span>Pratinjau &amp; Cetak A4</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'archive'}
            onClick={() => setSubTab('archive')}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
              subTab === 'archive'
                ? 'bg-sky-800 text-white shadow-xs'
                : 'text-slate-600 hover:bg-sky-50 hover:text-sky-900'
            }`}
          >
            <Archive className="h-4 w-4" />
            <span>Arsip KisiSoal ({packets.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {editingPacketId && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{canModifyEditingPacket ? 'Mode Edit Paket' : 'Mode Lihat Paket Guru Lain'}</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              resetDraft(false);
              setSubTab('builder');
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Paket Baru</span>
          </button>
        </div>
      </div>

      {/* ==================== TAB 1: PENYUSUN KISI & SOAL ==================== */}
      {subTab === 'builder' && (
        <div className="space-y-5">
          {editingPacketId && !canModifyEditingPacket && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-sky-600" />
                <span>
                  Paket ini disusun oleh guru lain ({teacherName}). Anda dapat menyunting salinannya
                  lalu klik <strong>Simpan Sebagai Paket Baru</strong>.
                </span>
              </div>
            </div>
          )}

          {/* Card Pengaturan & Identitas KisiSoal */}
          <section className="rounded-2xl border border-sky-200/80 bg-white p-5 shadow-xs sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-sky-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-800">
                  <ClipboardList className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-sky-950">
                    Identitas Pembelajaran &amp; Pengaturan Asesmen
                  </h3>
                  <p className="text-xs text-slate-500">
                    Sesuaikan jenis penilaian, kelas, mata pelajaran, bentuk soal, dan tingkat kesulitan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={applySuggestedTitle}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
              >
                <Sparkles className="h-3.5 w-3.5 text-sky-700" />
                <span>Isi Judul Otomatis</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              {/* Judul Paket */}
              <div className="md:col-span-6">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Judul Paket Kisi-Kisi &amp; Soal <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={160}
                  placeholder="Contoh: Ulangan Harian IPAS - Siklus Air"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>

              {/* Jenis Penilaian */}
              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Jenis Penilaian <span className="text-rose-600">*</span>
                </label>
                <select
                  value={assessmentType}
                  onChange={(e) => setAssessmentType(e.target.value as KisiSoalAssessmentType)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                >
                  {KISI_SOAL_ASSESSMENT_TYPES.map((typeOption) => (
                    <option key={typeOption} value={typeOption}>
                      {typeOption}
                    </option>
                  ))}
                </select>
              </div>

              {/* Kelas / Rombel */}
              <div className="md:col-span-3">
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <span>Kelas / Rombel</span>
                  {isClassLocked && <Lock className="h-3 w-3 text-amber-600" />}
                </label>
                <select
                  value={effectiveClass}
                  disabled={isClassLocked}
                  onChange={(e) => onClassChange(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 disabled:bg-slate-100 disabled:text-slate-600 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                >
                  {classList.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              </div>

              {/* Bentuk Soal */}
              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Bentuk Soal
                </label>
                <select
                  value={formatMode}
                  onChange={(e) => setFormatMode(e.target.value as KisiSoalFormatMode)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                >
                  {KISI_SOAL_FORMAT_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode === 'Campuran' ? 'Campuran (PG, Isian, Essay)' : mode}
                    </option>
                  ))}
                </select>
              </div>

              {/* Tingkat Kesulitan */}
              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tingkat Kesulitan
                </label>
                <select
                  value={difficultyMode}
                  onChange={(e) => setDifficultyMode(e.target.value as KisiSoalDifficultyMode)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                >
                  {KISI_SOAL_DIFFICULTY_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode === 'Campuran' ? 'Campuran (Mudah/Sedang/Sulit)' : mode}
                    </option>
                  ))}
                </select>
              </div>

              {/* Mata Pelajaran */}
              <div className="md:col-span-4">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Mata Pelajaran <span className="text-rose-600">*</span>
                </label>
                <select
                  value={subjectSelection}
                  onChange={(e) => setSubjectSelection(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                >
                  {availableSubjects.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                  <option value={CUSTOM_SUBJECT_OPTION}>+ Mata Pelajaran Lainnya...</option>
                </select>
                {subjectSelection === CUSTOM_SUBJECT_OPTION && (
                  <input
                    type="text"
                    value={customSubjectName}
                    onChange={(e) => setCustomSubjectName(e.target.value)}
                    maxLength={120}
                    placeholder="Ketik nama mata pelajaran..."
                    className="mt-2 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                  />
                )}
              </div>

              {/* Semester */}
              <div className="md:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Semester
                </label>
                <select
                  value={semester}
                  onChange={(e) => setSemester(e.target.value as 'Ganjil' | 'Genap')}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-navy-700 focus:outline-none"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>

              {/* Materi Pembelajaran (Multi Topik untuk UH / PTS / SAS) */}
              <div className="md:col-span-6">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Topik / Materi Pembelajaran yang Diajarkan <span className="text-rose-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleAddLearningTopic}
                    disabled={learningTopics.length >= 20}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Tambah Topik / Materi</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {learningTopics.map((topicVal, topicIdx) => (
                    <div key={topicIdx} className="flex items-center gap-2">
                      <span className="flex h-9 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs font-bold text-slate-600">
                        {topicIdx + 1}
                      </span>
                      <input
                        type="text"
                        value={topicVal}
                        onChange={(e) => handleUpdateLearningTopic(topicIdx, e.target.value)}
                        maxLength={200}
                        placeholder={
                          topicIdx === 0
                            ? 'Contoh: Bab 1 - Operasi Hitung Pecahan'
                            : `Topik / Materi ke-${topicIdx + 1} (untuk PTS / SAS)...`
                        }
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                      />
                      {learningTopics.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLearningTopic(topicIdx)}
                          title="Hapus topik ini"
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition-colors hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Klik <strong>+ Tambah Topik / Materi</strong> untuk memasukkan beberapa materi sekaligus (sangat membantu untuk PTS &amp; Sumatif Akhir Semester).
                </p>
              </div>

              {/* Nama Penyusun & NIP (Terisi Otomatis dari Akun Login) */}
              <div className="md:col-span-3">
                <div className="mb-1.5 flex items-center justify-between gap-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Guru Penyusun <span className="text-rose-600">*</span>
                  </label>
                  {resolvedDefaultTeacherName && (
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Otomatis Akun
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={teacherName}
                  onChange={(e) => {
                    teacherEditedManuallyRef.current = true;
                    setTeacherName(e.target.value);
                  }}
                  maxLength={120}
                  placeholder="Nama lengkap & gelar guru"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                />
              </div>

              {/* NIP & Durasi */}
              <div className="grid grid-cols-2 gap-2 md:col-span-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    NIP Penyusun
                  </label>
                  <input
                    type="text"
                    value={teacherNip}
                    onChange={(e) => {
                      teacherEditedManuallyRef.current = true;
                      setTeacherNip(e.target.value);
                    }}
                    maxLength={40}
                    placeholder="Terisi otomatis / opsional"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Waktu (Menit)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                  />
                </div>
              </div>

              {/* Tujuan Pembelajaran Umum */}
              <div className="md:col-span-12">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tujuan Pembelajaran / Kompetensi Acuan
                </label>
                <textarea
                  rows={2}
                  value={learningObjective}
                  onChange={(e) => setLearningObjective(e.target.value)}
                  maxLength={800}
                  placeholder="Tuliskan tujuan pembelajaran yang diajarkan di kelas sebagai acuan penyusunan indikator kisi-kisi & soal..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>
            </div>

            {/* Bilah Aksi Susun Draf & Simpan */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-semibold text-slate-600" htmlFor="kisisoal-count">
                  Jumlah Butir Draf:
                </label>
                <select
                  id="kisisoal-count"
                  value={starterCount}
                  onChange={(e) => setStarterCount(Number(e.target.value))}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800"
                >
                  {[3, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50].map((n) => (
                    <option key={n} value={n}>
                      {n} Soal
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={generatingAi}
                  onClick={handleGenerateWithAi}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {generatingAi
                      ? aiProgress && aiProgress.total > 15
                        ? `Menyusun Kisi & Soal (${aiProgress.done}/${aiProgress.total})...`
                        : 'Menyusun Kisi & Soal...'
                      : 'Susun Draf dengan AI'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleBuildTemplateItems}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-navy-700" />
                  <span>Buat Kerangka Manual</span>
                </button>

                {(formatMode !== 'Campuran' || difficultyMode !== 'Campuran') && (
                  <button
                    type="button"
                    onClick={handleSyncModeToAllItems}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200 bg-navy-50 px-3 text-xs font-semibold text-navy-800 transition-colors hover:bg-navy-100"
                  >
                    <span>Terapkan Mode ke Semua Butir</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {editingPacketId && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSavePacket(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Simpan Sebagai Paket Baru</span>
                  </button>
                )}

                {(!editingPacketId || canModifyEditingPacket) && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSavePacket(false)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-navy-800 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>
                      {saving
                        ? 'Menyimpan...'
                        : editingPacketId
                        ? 'Simpan Perubahan'
                        : 'Simpan ke Cloud'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Ringkasan Distribusi Kisi-Kisi & Soal */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">Total Butir</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-navy-900">
                {summary.totalItems}
              </p>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-sky-700">Pilihan Ganda</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-sky-900">{summary.pgCount}</p>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-indigo-700">Isian Singkat</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-indigo-900">
                {summary.isianCount}
              </p>
            </div>
            <div className="rounded-xl border border-purple-200 bg-purple-50/70 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-purple-700">Essay / Uraian</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-purple-900">
                {summary.essayCount}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-emerald-700">Mudah</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-900">
                {summary.mudahCount}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-amber-800">Sedang</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-amber-900">
                {summary.sedangCount}
              </p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-rose-700">Sulit</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-rose-900">
                {summary.sulitCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">Total Skor</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-navy-900">
                {summary.totalScore}
              </p>
            </div>
          </div>

          {/* Daftar Editor Butir Kisi-Kisi & Soal */}
          <div className="space-y-4">
            {items.map((item, idx) => (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-7 items-center rounded-lg bg-navy-900 px-2.5 text-xs font-bold tabular-nums text-white">
                      Butir #{idx + 1}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${getFormatBadgeClass(
                        item.format
                      )}`}
                    >
                      {item.format}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${getDifficultyBadgeClass(
                        item.difficulty
                      )}`}
                    >
                      {item.difficulty}
                    </span>
                    <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600">
                      {item.cognitiveLevel} · Bobot {item.scoreWeight}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveItem(idx, -1)}
                      title="Geser ke atas"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => handleMoveItem(idx, 1)}
                      title="Geser ke bawah"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateItem(idx)}
                      title="Duplikasi butir"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(idx)}
                      title="Hapus butir"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  {/* Kolom Kiri: Struktur Kisi-Kisi */}
                  <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 lg:col-span-5">
                    <p className="text-xs font-bold uppercase tracking-wider text-navy-800">
                      1. Kisi-Kisi Butir Soal
                    </p>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Bentuk Soal
                        </label>
                        <select
                          value={item.format}
                          onChange={(e) =>
                            handleUpdateItem(idx, {
                              format: e.target.value as KisiSoalQuestionFormat,
                            })
                          }
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900"
                        >
                          {KISI_SOAL_QUESTION_FORMATS.map((fmt) => (
                            <option key={fmt} value={fmt}>
                              {fmt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Tingkat Kesulitan
                        </label>
                        <select
                          value={item.difficulty}
                          onChange={(e) =>
                            handleUpdateItem(idx, {
                              difficulty: e.target.value as KisiSoalDifficulty,
                            })
                          }
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900"
                        >
                          {KISI_SOAL_DIFFICULTIES.map((diff) => (
                            <option key={diff} value={diff}>
                              {diff}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Level Kognitif
                        </label>
                        <select
                          value={item.cognitiveLevel}
                          onChange={(e) =>
                            handleUpdateItem(idx, { cognitiveLevel: e.target.value })
                          }
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900"
                        >
                          {KISI_SOAL_COGNITIVE_LEVELS.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {lvl}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Bobot Skor
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={item.scoreWeight}
                          onChange={(e) =>
                            handleUpdateItem(idx, {
                              scoreWeight: Math.max(1, Math.min(100, Number(e.target.value) || 1)),
                            })
                          }
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        Submateri Pokok
                      </label>
                      <input
                        type="text"
                        list="kisisoal-topics-datalist"
                        value={item.materialTopic}
                        onChange={(e) =>
                          handleUpdateItem(idx, { materialTopic: e.target.value })
                        }
                        maxLength={200}
                        placeholder="Pilih atau ketik submateri..."
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        Tujuan Pembelajaran (TP)
                      </label>
                      <textarea
                        rows={2}
                        value={item.learningObjective}
                        onChange={(e) =>
                          handleUpdateItem(idx, { learningObjective: e.target.value })
                        }
                        maxLength={400}
                        placeholder="Tujuan pembelajaran yang diukur butir soal ini..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        Indikator Soal
                      </label>
                      <textarea
                        rows={2}
                        value={item.indicator}
                        onChange={(e) =>
                          handleUpdateItem(idx, { indicator: e.target.value })
                        }
                        maxLength={500}
                        placeholder="Disajikan ..., peserta didik dapat ... dengan tepat."
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  {/* Kolom Kanan: Butir Pertanyaan, Pilihan Jawaban & Kunci */}
                  <div className="space-y-3 lg:col-span-7">
                    <p className="text-xs font-bold uppercase tracking-wider text-navy-800">
                      2. Naskah Soal, Kunci Jawaban &amp; Penskoran
                    </p>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Pertanyaan Soal <span className="text-rose-600">*</span>
                      </label>
                      <textarea
                        rows={3}
                        value={item.questionText}
                        onChange={(e) =>
                          handleUpdateItem(idx, { questionText: e.target.value })
                        }
                        maxLength={1500}
                        placeholder="Tuliskan redaksi soal secara jelas dan sesuai jenjang siswa..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                      />
                    </div>

                    {item.format === 'Pilihan Ganda' ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {(
                            [
                              { key: 'optionA', label: 'A', val: item.optionA },
                              { key: 'optionB', label: 'B', val: item.optionB },
                              { key: 'optionC', label: 'C', val: item.optionC },
                              { key: 'optionD', label: 'D', val: item.optionD },
                            ] as const
                          ).map(({ key, label, val }) => (
                            <div key={key} className="flex items-center gap-2">
                              <span
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-bold ${
                                  item.answerKey === label
                                    ? 'border-emerald-500 bg-emerald-600 text-white'
                                    : 'border-slate-300 bg-slate-50 text-slate-700'
                                }`}
                              >
                                {label}
                              </span>
                              <input
                                type="text"
                                value={val}
                                onChange={(e) =>
                                  handleUpdateItem(idx, { [key]: e.target.value })
                                }
                                maxLength={400}
                                placeholder={`Pilihan ${label}`}
                                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                              />
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <span className="text-xs font-semibold text-slate-700">
                            Kunci Jawaban Benar:
                          </span>
                          {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                            <label
                              key={opt}
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                                item.answerKey === opt
                                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`kunci-${item.id}`}
                                checked={item.answerKey === opt}
                                onChange={() => handleUpdateItem(idx, { answerKey: opt })}
                                className="accent-emerald-600"
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          {item.format === 'Isian'
                            ? 'Kunci Jawaban Singkat'
                            : 'Kunci Jawaban / Poin Uraian Essay'}
                        </label>
                        <textarea
                          rows={item.format === 'Isian' ? 2 : 3}
                          value={item.answerKey}
                          onChange={(e) =>
                            handleUpdateItem(idx, { answerKey: e.target.value })
                          }
                          maxLength={1000}
                          placeholder={
                            item.format === 'Isian'
                              ? 'Tuliskan kata/angka kunci jawaban...'
                              : 'Tuliskan rincian kunci jawaban essay yang diharapkan...'
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        Pedoman Penskoran / Pembahasan
                      </label>
                      <input
                        type="text"
                        value={item.scoringRubric}
                        onChange={(e) =>
                          handleUpdateItem(idx, { scoringRubric: e.target.value })
                        }
                        maxLength={600}
                        placeholder="Kriteria pemberian skor untuk butir soal ini..."
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              </article>
            ))}

            <datalist id="kisisoal-topics-datalist">
              {cleanLearningTopics.map((tp, tIdx) => (
                <option key={tIdx} value={tp} />
              ))}
            </datalist>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-4">
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-navy-900 border border-slate-300 shadow-xs transition-colors hover:bg-slate-50"
              >
                <Plus className="h-4 w-4 text-emerald-600" />
                <span>Tambah Butir Soal (#{items.length + 1})</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubTab('preview')}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-4 w-4" />
                  <span>Lihat Pratinjau Cetak</span>
                </button>
                {(!editingPacketId || canModifyEditingPacket) && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSavePacket(false)}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-navy-900 px-5 text-sm font-semibold text-white shadow-xs hover:bg-navy-800 disabled:opacity-60"
                  >
                    <Save className="h-4 w-4" />
                    <span>{saving ? 'Menyimpan...' : 'Simpan Paket KisiSoal'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: PRATINJAU & CETAK A4 ==================== */}
      {subTab === 'preview' && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPrintSheetMode('kisi')}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                  printSheetMode === 'kisi'
                    ? 'bg-navy-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Lembar Kisi-Kisi</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintSheetMode('soal')}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                  printSheetMode === 'soal'
                    ? 'bg-navy-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Naskah Soal Siswa</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintSheetMode('kunci')}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                  printSheetMode === 'kunci'
                    ? 'bg-navy-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                <span>Kunci &amp; Pedoman Penskoran</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportingWord}
                onClick={handleDownloadWordActiveSheet}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 shadow-xs transition-colors hover:bg-emerald-100 disabled:opacity-50"
              >
                {exportingWord ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileDown className="h-4 w-4" />
                )}
                <span>{exportingWord ? 'Menyiapkan...' : 'Unduh Word (.doc)'}</span>
              </button>

              <button
                type="button"
                onClick={handlePrintActiveSheet}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white shadow-xs hover:bg-navy-800"
              >
                <Printer className="h-4 w-4" />
                <span>Cetak / Simpan PDF (A4)</span>
              </button>
            </div>
          </div>

          <div
            ref={previewSheetRef}
            className="mx-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 print:border-none print:p-0 print:shadow-none"
          >
            {/* Kop Sekolah */}
            <header className="mb-5 flex items-center gap-4 border-b-2 border-slate-800 pb-4">
              <img
                src={schoolLogoSrc}
                alt={`Logo ${settings.schoolName}`}
                className="h-14 w-14 shrink-0 object-contain"
              />
              <div className="min-w-0 flex-1 text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  PEMERINTAH KABUPATEN / KOTA · DINAS PENDIDIKAN
                </p>
                <h2 className="text-lg font-bold uppercase tracking-wide text-slate-900">
                  {settings.schoolName}
                </h2>
                {settings.schoolAddress && (
                  <p className="text-xs text-slate-600">{settings.schoolAddress}</p>
                )}
              </div>
              <div className="hidden w-14 shrink-0 sm:block" />
            </header>

            <div className="mb-5 text-center">
              <h3 className="text-base font-bold uppercase tracking-wide text-slate-900">
                {printSheetMode === 'kisi'
                  ? `KISI-KISI PENULISAN SOAL ${assessmentType.toUpperCase()}`
                  : printSheetMode === 'soal'
                  ? `NASKAH SOAL ${assessmentType.toUpperCase()}`
                  : `KUNCI JAWABAN & PEDOMAN PENSKORAN (${assessmentType.toUpperCase()})`}
              </h3>
              <p className="mt-0.5 text-xs font-semibold text-slate-700">{printableTitle}</p>
            </div>

            {/* Tabel Identitas Dokumen */}
            <div className="mb-5 grid grid-cols-1 gap-x-6 gap-y-1 rounded-lg border border-slate-300 bg-slate-50/50 p-3 text-xs sm:grid-cols-2">
              <div className="flex gap-2">
                <span className="w-32 shrink-0 font-semibold text-slate-700">Mata Pelajaran</span>
                <span>: {resolvedSubjectName || '-'}</span>
              </div>
              <div className="flex gap-2">
                <span className="w-32 shrink-0 font-semibold text-slate-700">Kelas / Semester</span>
                <span>
                  : {effectiveClass} / {semester} ({academicYear})
                </span>
              </div>
              <div className="flex gap-2">
                <span className="w-32 shrink-0 font-semibold text-slate-700">Jenis Penilaian</span>
                <span>: {assessmentType}</span>
              </div>
              <div className="flex gap-2">
                <span className="w-32 shrink-0 font-semibold text-slate-700">Alokasi Waktu</span>
                <span>: {durationMinutes} Menit</span>
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <span className="w-32 shrink-0 font-semibold text-slate-700">Materi Pokok</span>
                <div className="flex-1">
                  {cleanLearningTopics.length > 1 ? (
                    <ol className="list-inside list-decimal space-y-0.5">
                      {cleanLearningTopics.map((tp, tIdx) => (
                        <li key={tIdx}>{tp}</li>
                      ))}
                    </ol>
                  ) : (
                    <span>: {combinedLearningMaterial || '-'}</span>
                  )}
                </div>
              </div>
            </div>

            {/* LEMBAR 1: KISI-KISI */}
            {printSheetMode === 'kisi' && (
              <div className="print-table-wrap overflow-x-auto">
                <table className="print-table w-full border-collapse border border-slate-400 text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-left text-slate-900">
                      <th className="w-10 border border-slate-400 px-2 py-2 text-center">No</th>
                      <th className="border border-slate-400 px-2.5 py-2">Tujuan Pembelajaran</th>
                      <th className="border border-slate-400 px-2.5 py-2">Materi Pokok</th>
                      <th className="border border-slate-400 px-2.5 py-2">Indikator Soal</th>
                      <th className="w-24 border border-slate-400 px-2 py-2 text-center">Level</th>
                      <th className="w-20 border border-slate-400 px-2 py-2 text-center">Kesulitan</th>
                      <th className="w-24 border border-slate-400 px-2 py-2 text-center">Bentuk</th>
                      <th className="w-14 border border-slate-400 px-2 py-2 text-center">Skor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it, i) => (
                      <tr key={it.id} className="align-top">
                        <td className="border border-slate-400 px-2 py-2 text-center font-semibold">
                          {i + 1}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2">
                          {it.learningObjective || learningObjective || '-'}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2">
                          {it.materialTopic || cleanLearningTopics[0] || '-'}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2">
                          {it.indicator || '-'}
                        </td>
                        <td className="border border-slate-400 px-2 py-2 text-center">
                          {it.cognitiveLevel}
                        </td>
                        <td className="border border-slate-400 px-2 py-2 text-center">
                          {it.difficulty}
                        </td>
                        <td className="border border-slate-400 px-2 py-2 text-center">
                          {it.format}
                        </td>
                        <td className="border border-slate-400 px-2 py-2 text-center font-semibold">
                          {it.scoreWeight}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* LEMBAR 2: NASKAH SOAL SISWA */}
            {printSheetMode === 'soal' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-300 px-3.5 py-2.5 text-xs sm:grid-cols-3">
                  <div>Nama Siswa: ...........................................</div>
                  <div>Kelas / No. Absen: .........................</div>
                  <div>Tanggal: ....................................</div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-xs text-slate-700">
                  <strong>Petunjuk Pengerjaan:</strong> Berdoalah sebelum mengerjakan. Bacalah
                  setiap soal dengan cermat dan kerjakan sesuai bentuk soal dengan jujur serta teliti.
                </div>

                <ol className="space-y-4 text-sm text-slate-900">
                  {items.map((it, i) => (
                    <li key={it.id} className="break-inside-avoid">
                      <div className="flex items-start gap-2.5">
                        <span className="font-bold tabular-nums">{i + 1}.</span>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="whitespace-pre-wrap leading-relaxed">
                            {it.questionText || '(Pertanyaan belum diisi)'}
                          </p>

                          {it.format === 'Pilihan Ganda' && (
                            <div className="grid grid-cols-1 gap-1 pl-1 text-sm sm:grid-cols-2">
                              <div>A. {it.optionA || '-'}</div>
                              <div>B. {it.optionB || '-'}</div>
                              <div>C. {it.optionC || '-'}</div>
                              <div>D. {it.optionD || '-'}</div>
                            </div>
                          )}

                          {it.format === 'Isian' && (
                            <p className="pt-1 text-xs text-slate-500">
                              Jawaban: ........................................................................
                            </p>
                          )}

                          {it.format === 'Essay' && (
                            <div className="space-y-2 pt-1.5">
                              <div className="border-b border-dotted border-slate-400 py-1.5" />
                              <div className="border-b border-dotted border-slate-400 py-1.5" />
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {/* LEMBAR 3: KUNCI JAWABAN & PENSKORAN */}
            {printSheetMode === 'kunci' && (
              <div className="space-y-4">
                <div className="print-table-wrap overflow-x-auto">
                  <table className="print-table w-full border-collapse border border-slate-400 text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-left text-slate-900">
                        <th className="w-10 border border-slate-400 px-2 py-2 text-center">No</th>
                        <th className="w-24 border border-slate-400 px-2 py-2 text-center">Bentuk</th>
                        <th className="w-20 border border-slate-400 px-2 py-2 text-center">Kesulitan</th>
                        <th className="border border-slate-400 px-2.5 py-2">Kunci Jawaban</th>
                        <th className="border border-slate-400 px-2.5 py-2">Pedoman Penskoran</th>
                        <th className="w-16 border border-slate-400 px-2 py-2 text-center">Skor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((it, i) => (
                        <tr key={it.id} className="align-top">
                          <td className="border border-slate-400 px-2 py-2 text-center font-semibold">
                            {i + 1}
                          </td>
                          <td className="border border-slate-400 px-2 py-2 text-center">
                            {it.format}
                          </td>
                          <td className="border border-slate-400 px-2 py-2 text-center">
                            {it.difficulty}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-2 font-semibold whitespace-pre-wrap">
                            {it.answerKey || '-'}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-2">
                            {it.scoringRubric || '-'}
                          </td>
                          <td className="border border-slate-400 px-2 py-2 text-center font-semibold">
                            {it.scoreWeight}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-50 font-bold">
                        <td colSpan={5} className="border border-slate-400 px-2.5 py-2 text-right">
                          Total Skor Maksimal
                        </td>
                        <td className="border border-slate-400 px-2 py-2 text-center">
                          {summary.totalScore}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 text-xs text-slate-700">
                  <strong>Rumus Nilai Akhir:</strong> Nilai = (Skor Perolehan ÷ {summary.totalScore}) ×
                  100
                </div>
              </div>
            )}

            {/* Tanda Tangan Pengesahan */}
            <div className="signature-grid mt-8 grid grid-cols-2 gap-8 text-xs text-slate-800">
              <div className="text-center">
                <p>Mengetahui,</p>
                <p className="font-semibold">Kepala Sekolah</p>
                <div className="my-0 flex min-h-10 items-center justify-center">
                  <PrincipalSignatureImage settings={settings} />
                </div>
                <p className="font-bold underline">{settings.principalName || '.........................'}</p>
                <p>NIP. {settings.principalNip || '-'}</p>
              </div>

              <div className="text-center">
                <p>
                  {settings.city || 'Sambas'}, {formatIndonesianDate(getLocalDateISO())}
                </p>
                <p className="font-semibold">Guru Penyusun</p>
                <div className="my-0 min-h-10" />
                <p className="font-bold underline">{teacherName.trim() || '.........................'}</p>
                <p>NIP. {teacherNip.trim() || '-'}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: ARSIP KISISOAL ==================== */}
      {subTab === 'archive' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-12">
            <div className="relative md:col-span-4">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
                placeholder="Cari judul, mapel, materi, guru..."
                className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <select
                value={archiveTypeFilter}
                onChange={(e) => setArchiveTypeFilter(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
              >
                <option value="ALL">Semua Penilaian</option>
                {KISI_SOAL_ASSESSMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={archiveClassFilter}
                onChange={(e) => setArchiveClassFilter(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
              >
                <option value="ALL">Semua Kelas</option>
                {classList.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={archiveFormatFilter}
                onChange={(e) => setArchiveFormatFilter(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
              >
                <option value="ALL">Semua Bentuk</option>
                {KISI_SOAL_FORMAT_MODES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={archiveDifficultyFilter}
                onChange={(e) => setArchiveDifficultyFilter(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
              >
                <option value="ALL">Semua Kesulitan</option>
                {KISI_SOAL_DIFFICULTY_MODES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredPackets.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-xs">
              <ClipboardList className="mx-auto h-10 w-10 text-slate-300" />
              <h3 className="mt-3 text-base font-bold text-navy-900">
                Belum Ada Paket KisiSoal Tersimpan
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 sm:text-sm">
                Mulai susun kisi-kisi dan soal pada tab <strong>Penyusun Kisi &amp; Soal</strong>,
                lalu klik Simpan ke Cloud.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('builder')}
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <Plus className="h-4 w-4" />
                <span>Buat Paket Pertama</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredPackets.map((pkt) => {
                const pktSummary = computeKisiSoalSummary(pkt.items || []);
                const canDeleteOrEdit = isAdmin || pkt.createdBy === uid;
                return (
                  <article
                    key={pkt.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-md border border-navy-200 bg-navy-50 px-2.5 py-0.5 text-[11px] font-bold text-navy-800">
                          {pkt.assessmentType}
                        </span>
                        <span className="text-xs font-medium text-slate-500">
                          {pkt.className} · {pkt.semester} {pkt.academicYear}
                        </span>
                      </div>

                      <h4 className="mt-2.5 text-base font-bold text-navy-900">{pkt.title}</h4>
                      <p className="mt-1 text-xs font-semibold text-emerald-700">
                        {pkt.subjectName} —{' '}
                        {pkt.learningTopics && pkt.learningTopics.length > 1
                          ? `${pkt.learningTopics.length} Topik Materi (${pkt.learningTopics.slice(0, 2).join(', ')}${pkt.learningTopics.length > 2 ? ', ...' : ''})`
                          : pkt.learningMaterial}
                      </p>

                      <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700">
                          {pktSummary.totalItems} Soal (Skor {pktSummary.totalScore})
                        </span>
                        <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-medium text-sky-700">
                          Bentuk: {pkt.formatMode}
                        </span>
                        <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                          Kesulitan: {pkt.difficultyMode}
                        </span>
                      </div>

                      <p className="mt-2.5 text-xs text-slate-500">
                        Penyusun: <strong className="text-slate-700">{pkt.teacherName}</strong>
                      </p>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoadPacketToEditor(pkt, false)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-navy-900 px-3 text-xs font-semibold text-white hover:bg-navy-800"
                        >
                          <span>{canDeleteOrEdit ? 'Buka & Edit' : 'Buka Paket'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleLoadPacketToEditor(pkt, false);
                            setSubTab('preview');
                          }}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>Cetak</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLoadPacketToEditor(pkt, true)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>Duplikasi</span>
                        </button>
                      </div>

                      {canDeleteOrEdit && (
                        <button
                          type="button"
                          disabled={deletingId === pkt.id}
                          onClick={() => setDeleteTarget(pkt)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Paket KisiSoal?"
        message={
          deleteTarget
            ? `Paket "${deleteTarget.title}" beserta seluruh butir kisi-kisi dan soalnya akan dihapus permanen.`
            : ''
        }
        buttons={[
          {
            label: 'Batal',
            variant: 'secondary',
            onClick: () => setDeleteTarget(null),
          },
          {
            label: deletingId ? 'Menghapus...' : 'Ya, Hapus Paket',
            variant: 'danger',
            onClick: handleConfirmDelete,
          },
        ]}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
};
