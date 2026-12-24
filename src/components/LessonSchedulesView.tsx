import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  FileSpreadsheet,
  FileText,
  Lock,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  createLessonScheduleInFirestore,
  deleteLessonScheduleInFirestore,
  replaceOrAppendClassSchedulesInFirestore,
  saveClassSemesterSchedulesInFirestore,
  updateLessonScheduleInFirestore,
  type LessonScheduleSeedRow,
} from '../services/firestoreService';
import {
  CLASS_LIST,
  formatIndonesianDate,
  getLocalDateISO,
  getShortClassLabel,
  SCHEDULE_DAYS,
  type ClassName,
  type HomeroomTeacher,
  type LessonScheduleItem,
  type ScheduleDay,
  type SchoolSettings,
  type TeacherItem,
} from '../types';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import {
  exportAllSchedulesSummaryPdfF4,
  exportClassSchedulePdfF4,
} from '../utils/schedulePdf';
import {
  buildDailyListTimelineRows,
  buildMatrixTimelineRows,
  computeChronologicalPeriodBySlotKey,
  computeChronologicalPeriodForSlot,
  isFixedMondayFlagSlot,
  normalizeSlotKey,
} from '../utils/scheduleTimeline';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { SignatureBlock } from './SignatureBlock';
import { useToast } from './Toast';

interface LessonSchedulesViewProps {
  schedules: LessonScheduleItem[];
  availableClasses?: ClassName[];
  settings: SchoolSettings;
  teachersByClass: Partial<Record<ClassName, HomeroomTeacher>>;
  teachersList?: TeacherItem[];
  activeClass: ClassName;
  onClassChange: (cls: ClassName) => void;
  teacherRestrictedClass: ClassName | '';
  isAdmin: boolean;
  uid: string;
}

interface KurikulumMerdekaSubjectOption {
  name: string;
  category: string;
}

const KURIKULUM_MERDEKA_SD_SUBJECTS: KurikulumMerdekaSubjectOption[] = [
  { name: 'Pendidikan Agama Islam dan Budi Pekerti', category: 'Mata Pelajaran Wajib' },
  { name: 'Pendidikan Agama Kristen dan Budi Pekerti', category: 'Mata Pelajaran Wajib' },
  { name: 'Pendidikan Agama Katolik dan Budi Pekerti', category: 'Mata Pelajaran Wajib' },
  { name: 'Pendidikan Agama Hindu dan Budi Pekerti', category: 'Mata Pelajaran Wajib' },
  { name: 'Pendidikan Agama Buddha dan Budi Pekerti', category: 'Mata Pelajaran Wajib' },
  { name: 'Pendidikan Pancasila', category: 'Mata Pelajaran Wajib' },
  { name: 'Bahasa Indonesia', category: 'Mata Pelajaran Wajib' },
  { name: 'Matematika', category: 'Mata Pelajaran Wajib' },
  { name: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)', category: 'Wajib (Fase B & C)' },
  { name: 'PJOK (Pendidikan Jasmani, Olahraga, dan Kesehatan)', category: 'Mata Pelajaran Wajib' },
  { name: 'Seni Musik', category: 'Seni & Budaya' },
  { name: 'Seni Rupa', category: 'Seni & Budaya' },
  { name: 'Seni Tari', category: 'Seni & Budaya' },
  { name: 'Seni Teater', category: 'Seni & Budaya' },
  { name: 'Seni Budaya dan Prakarya (SBdP)', category: 'Seni & Budaya' },
  { name: 'Bahasa Inggris', category: 'Wajib / Pilihan SD' },
  { name: 'Koding dan Kecerdasan Artifisial', category: 'Mata Pelajaran Pilihan' },
  { name: 'Muatan Lokal / Bahasa Daerah', category: 'Muatan Lokal' },
  { name: 'Projek Penguatan Profil Pelajar Pancasila (P5)', category: 'Kokurikuler' },
  { name: 'Pembiasaan & Literasi', category: 'Kegiatan Sekolah' },
  { name: 'Ekstrakurikuler / Pramuka', category: 'Ekstrakurikuler' },
  { name: 'Upacara Bendera', category: 'Kegiatan Baku' },
];

function parseManualScheduleTime(raw: string): { formatted: string; minutes: number } | null {
  const cleaned = raw.trim().replace(/\s+/g, '');
  const match = /^(\d{1,2})[:.](\d{2})$/.exec(cleaned);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  const formatted = `${String(hh).padStart(2, '0')}.${String(mm).padStart(2, '0')}`;
  return { formatted, minutes: hh * 60 + mm };
}

export const LessonSchedulesView: React.FC<LessonSchedulesViewProps> = ({
  schedules,
  availableClasses,
  settings,
  teachersByClass,
  teachersList = [],
  activeClass,
  onClassChange,
  teacherRestrictedClass,
  isAdmin,
  uid,
}) => {
  const classList = useMemo(
    () => (availableClasses && availableClasses.length > 0 ? availableClasses : [...CLASS_LIST]),
    [availableClasses]
  );
  const isClassLocked = Boolean(!isAdmin && teacherRestrictedClass);
  const effectiveClass: ClassName = isClassLocked ? teacherRestrictedClass : activeClass;
  const visibleClassList = useMemo(
    () => (isClassLocked ? [teacherRestrictedClass] : classList),
    [isClassLocked, teacherRestrictedClass, classList]
  );
  const { showToast } = useToast();

  const [selectedSemester, setSelectedSemester] = useState<'Ganjil' | 'Genap'>(
    () => settings.semester || 'Ganjil'
  );
  const hasManuallyPickedSemesterRef = useRef(false);
  const [viewMode, setViewMode] = useState<'class' | 'summary'>('class');
  const [layoutMode, setLayoutMode] = useState<'matrix' | 'list'>('matrix');
  const [selectedDayFilter, setSelectedDayFilter] = useState<'ALL' | ScheduleDay>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [lastSavedText, setLastSavedText] = useState<string>('');

  useEffect(() => {
    if (!hasManuallyPickedSemesterRef.current && settings.semester) {
      setSelectedSemester(settings.semester);
    }
  }, [settings.semester]);

  useEffect(() => {
    if (isClassLocked && viewMode !== 'class') {
      setViewMode('class');
    }
  }, [isClassLocked, viewMode]);

  // Add / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LessonScheduleItem | null>(null);
  const [formClass, setFormClass] = useState<ClassName>(effectiveClass);
  const [formDay, setFormDay] = useState<ScheduleDay>('Senin');
  const [formStartTime, setFormStartTime] = useState<string>('');
  const [formEndTime, setFormEndTime] = useState<string>('');
  const [formSubject, setFormSubject] = useState<string>('');
  const [formTeacher, setFormTeacher] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [subjectDropdownOpen, setSubjectDropdownOpen] = useState(false);
  const subjectPickerRef = useRef<HTMLDivElement | null>(null);
  const [teacherDropdownOpen, setTeacherDropdownOpen] = useState(false);
  const teacherPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!subjectDropdownOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        subjectPickerRef.current &&
        !subjectPickerRef.current.contains(event.target as Node)
      ) {
        setSubjectDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [subjectDropdownOpen]);

  useEffect(() => {
    if (!teacherDropdownOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        teacherPickerRef.current &&
        !teacherPickerRef.current.contains(event.target as Node)
      ) {
        setTeacherDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [teacherDropdownOpen]);

  // Copy Schedule Modal State
  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [copySourceClass, setCopySourceClass] = useState<ClassName>(
    visibleClassList[0] || CLASS_LIST[0]
  );
  const [copySourceSemester, setCopySourceSemester] = useState<'Ganjil' | 'Genap'>('Ganjil');
  const [copyReplace, setCopyReplace] = useState(true);
  const [copying, setCopying] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const todayDisplay = useMemo(() => formatIndonesianDate(getLocalDateISO()), []);

  const activeMasterTeachers = useMemo(
    () =>
      teachersList
        .filter((t) => t.isActive && (t.name || '').trim().length > 0)
        .sort((a, b) => a.name.localeCompare(b.name, 'id')),
    [teachersList]
  );

  const orderedMasterTeachers = useMemo(() => {
    const q = formTeacher.trim().toLowerCase();
    if (!q) return activeMasterTeachers;
    const isExactSelected = activeMasterTeachers.some(
      (t) => t.name.trim().toLowerCase() === q
    );
    if (isExactSelected) return activeMasterTeachers;
    const matched = activeMasterTeachers.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.position || '').toLowerCase().includes(q) ||
        (t.assignedClass || '').toLowerCase().includes(q) ||
        (t.subject || '').toLowerCase().includes(q)
    );
    const matchedIds = new Set(matched.map((t) => t.id));
    const others = activeMasterTeachers.filter((t) => !matchedIds.has(t.id));
    return [...matched, ...others];
  }, [activeMasterTeachers, formTeacher]);

  const orderedKurikulumSubjects = useMemo(() => {
    const q = formSubject.trim().toLowerCase();
    if (!q) return KURIKULUM_MERDEKA_SD_SUBJECTS;
    const isExactSelected = KURIKULUM_MERDEKA_SD_SUBJECTS.some(
      (s) => s.name.trim().toLowerCase() === q
    );
    if (isExactSelected) return KURIKULUM_MERDEKA_SD_SUBJECTS;
    const matched = KURIKULUM_MERDEKA_SD_SUBJECTS.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
    );
    const matchedNames = new Set(matched.map((s) => s.name));
    const others = KURIKULUM_MERDEKA_SD_SUBJECTS.filter((s) => !matchedNames.has(s.name));
    return [...matched, ...others];
  }, [formSubject]);

  const semesterSchedules = useMemo(
    () => schedules.filter((s) => (s.semester || 'Ganjil') === selectedSemester),
    [schedules, selectedSemester]
  );

  const countsByClass = useMemo(() => {
    const map: Record<ClassName, number> = {};
    visibleClassList.forEach((cls) => {
      map[cls] = 0;
    });
    semesterSchedules.forEach((s) => {
      if (isClassLocked && s.className !== effectiveClass) return;
      map[s.className] = (map[s.className] || 0) + 1;
    });
    return map;
  }, [semesterSchedules, visibleClassList, isClassLocked, effectiveClass]);

  const activeClassItems = useMemo(() => {
    const dayIndex = (d: ScheduleDay) => SCHEDULE_DAYS.indexOf(d);
    return semesterSchedules
      .filter((s) => s.className === effectiveClass)
      .sort(
        (a, b) =>
          dayIndex(a.day) - dayIndex(b.day) ||
          a.periodNumber - b.periodNumber ||
          a.startTime.localeCompare(b.startTime)
      );
  }, [semesterSchedules, effectiveClass]);

  const dayCompletion = useMemo(() => {
    const counts: Record<ScheduleDay, number> = {
      Senin: 0,
      Selasa: 0,
      Rabu: 0,
      Kamis: 0,
      Jumat: 0,
    };
    activeClassItems.forEach((item) => {
      if (
        isFixedMondayFlagSlot({
          day: item.day,
          startTime: item.startTime,
          endTime: item.endTime,
        })
      ) {
        return;
      }
      counts[item.day] = (counts[item.day] || 0) + 1;
    });
    const filledDays = SCHEDULE_DAYS.filter((day) => counts[day] > 0);
    const missingDays = SCHEDULE_DAYS.filter((day) => counts[day] === 0);
    return {
      counts,
      filledDays,
      missingDays,
      isComplete: missingDays.length === 0,
    };
  }, [activeClassItems]);

  const matrixRows = useMemo(
    () =>
      buildMatrixTimelineRows({
        items: activeClassItems,
        selectedDayFilter,
        searchQuery,
      }),
    [activeClassItems, selectedDayFilter, searchQuery]
  );

  const dailyListRows = useMemo(
    () =>
      buildDailyListTimelineRows({
        items: activeClassItems,
        selectedDayFilter,
        searchQuery,
      }),
    [activeClassItems, selectedDayFilter, searchQuery]
  );

  const activeTeacher = teachersByClass[effectiveClass];

  const resolvedFormClass = isClassLocked ? effectiveClass : formClass;

  const formClassSemesterItems = useMemo(
    () => semesterSchedules.filter((s) => s.className === resolvedFormClass),
    [semesterSchedules, resolvedFormClass]
  );

  const previewAutoPeriod = useMemo(() => {
    const startParsed = parseManualScheduleTime(formStartTime);
    const endParsed = parseManualScheduleTime(formEndTime);
    if (!startParsed || !endParsed || endParsed.minutes <= startParsed.minutes) {
      return null;
    }
    return computeChronologicalPeriodForSlot({
      classItems: formClassSemesterItems,
      day: formDay,
      startTime: startParsed.formatted,
      endTime: endParsed.formatted,
      excludeId: editingItem?.id,
    });
  }, [formClassSemesterItems, formDay, formStartTime, formEndTime, editingItem]);

  const openAddModal = (
    presetDay?: ScheduleDay,
    presetStartTime?: string,
    presetEndTime?: string
  ) => {
    if (layoutMode !== 'matrix') return;
    setEditingItem(null);
    setFormClass(effectiveClass);
    setFormDay(presetDay || (selectedDayFilter === 'ALL' ? 'Senin' : selectedDayFilter));
    setFormStartTime(presetStartTime ? presetStartTime.replace(':', '.') : '');
    setFormEndTime(presetEndTime ? presetEndTime.replace(':', '.') : '');
    setFormSubject('');
    setFormTeacher('');
    setFormNotes('');
    setSubjectDropdownOpen(false);
    setTeacherDropdownOpen(false);
    setModalOpen(true);
  };

  const openEditModal = (item: LessonScheduleItem) => {
    if (layoutMode !== 'matrix') return;
    setEditingItem(item);
    setFormClass(isClassLocked ? effectiveClass : item.className);
    setFormDay(item.day);
    setFormStartTime(item.startTime.replace(':', '.'));
    setFormEndTime(item.endTime.replace(':', '.'));
    setFormSubject(item.subject);
    setFormTeacher(item.teacherName);
    setFormNotes(item.notes);
    setSubjectDropdownOpen(false);
    setTeacherDropdownOpen(false);
    setModalOpen(true);
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();

    const parsedStart = parseManualScheduleTime(formStartTime);
    if (!parsedStart) {
      showToast('Format jam mulai tidak valid. Isikan manual seperti contoh: 07.00', 'error');
      return;
    }

    const parsedEnd = parseManualScheduleTime(formEndTime);
    if (!parsedEnd) {
      showToast('Format jam selesai tidak valid. Isikan manual seperti contoh: 14.00', 'error');
      return;
    }

    if (parsedEnd.minutes <= parsedStart.minutes) {
      showToast('Jam selesai harus lebih akhir daripada jam mulai.', 'error');
      return;
    }

    if (
      isFixedMondayFlagSlot({
        day: formDay,
        startTime: parsedStart.formatted,
        endTime: parsedEnd.formatted,
      })
    ) {
      showToast(
        'Hari Senin pukul 07.00 – 07.35 adalah jadwal baku untuk Upacara Bendera bagi semua kelas.',
        'error'
      );
      return;
    }

    const overlapsBreak1 = parsedStart.minutes < 9 * 60 && parsedEnd.minutes > 8 * 60 + 45;
    const overlapsBreak2 = parsedStart.minutes < 11 * 60 && parsedEnd.minutes > 10 * 60 + 45;
    if (overlapsBreak1 || overlapsBreak2) {
      showToast(
        'Pukul 08.45 – 09.00 (Istirahat I) dan 10.45 – 11.00 (Istirahat II) adalah jam istirahat baku.',
        'error'
      );
      return;
    }

    const cleanSubject = formSubject.trim();
    if (!cleanSubject) {
      showToast('Nama Mata Pelajaran / Kegiatan wajib diisi.', 'error');
      return;
    }

    const remainingSiblings = formClassSemesterItems.filter((it) => it.id !== editingItem?.id);
    const updatedMap = computeChronologicalPeriodBySlotKey([
      ...remainingSiblings.map((it) => ({
        day: it.day,
        startTime: it.startTime,
        endTime: it.endTime,
      })),
      {
        day: formDay,
        startTime: parsedStart.formatted,
        endTime: parsedEnd.formatted,
      },
    ]);
    const autoPeriodNumber =
      updatedMap.get(normalizeSlotKey(parsedStart.formatted, parsedEnd.formatted)) ?? 1;

    setSaving(true);
    try {
      if (editingItem) {
        await updateLessonScheduleInFirestore({
          scheduleId: editingItem.id,
          className: resolvedFormClass,
          day: formDay,
          semester: selectedSemester,
          periodNumber: autoPeriodNumber,
          startTime: parsedStart.formatted,
          endTime: parsedEnd.formatted,
          subject: cleanSubject,
          teacherName: formTeacher.trim(),
          notes: formNotes.trim(),
          uid,
        });
      } else {
        await createLessonScheduleInFirestore({
          className: resolvedFormClass,
          day: formDay,
          semester: selectedSemester,
          periodNumber: autoPeriodNumber,
          startTime: parsedStart.formatted,
          endTime: parsedEnd.formatted,
          subject: cleanSubject,
          teacherName: formTeacher.trim(),
          notes: formNotes.trim(),
          uid,
        });
      }

      // Sync sibling items whose chronological period number shifted
      const shiftedSiblings = remainingSiblings
        .map((sib) => {
          const nextPeriod =
            updatedMap.get(normalizeSlotKey(sib.startTime, sib.endTime)) ?? sib.periodNumber;
          return nextPeriod !== sib.periodNumber ? { ...sib, periodNumber: nextPeriod } : null;
        })
        .filter((x): x is LessonScheduleItem => x !== null);

      if (shiftedSiblings.length > 0) {
        await saveClassSemesterSchedulesInFirestore({
          items: shiftedSiblings,
          semester: selectedSemester,
          uid,
        });
      }

      showToast(
        editingItem
          ? `Jadwal ${resolvedFormClass} Semester ${selectedSemester} (${formDay}, Jam ke-${autoPeriodNumber}) diperbarui.`
          : `Jadwal ${resolvedFormClass} Semester ${selectedSemester} (${formDay}, Jam ke-${autoPeriodNumber}) ditambahkan.`,
        'success'
      );

      if (!isClassLocked && resolvedFormClass !== effectiveClass) {
        onClassChange(resolvedFormClass);
      }
      setModalOpen(false);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyimpan jadwal pelajaran.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSlot = (item: LessonScheduleItem) => {
    if (layoutMode !== 'matrix') return;
    setConfirmState({
      open: true,
      title: 'Hapus Jadwal Pelajaran',
      message: (
        <>
          Hapus mata pelajaran <strong>{item.subject}</strong> pada hari{' '}
          <strong>{item.day}</strong> ({item.startTime.replace(':', '.')} –{' '}
          {item.endTime.replace(':', '.')}) untuk {item.className}?
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus',
          variant: 'danger',
          onClick: async () => {
            try {
              await deleteLessonScheduleInFirestore(item.id);
              showToast('Slot jadwal pelajaran berhasil dihapus.', 'info');
            } catch (err) {
              showToast(
                err instanceof Error ? `Gagal menghapus slot jadwal: ${err.message}` : 'Gagal menghapus slot jadwal.',
                'error'
              );
            }
          },
        },
      ],
    });
  };

  const handleSaveSemesterSchedule = async () => {
    if (layoutMode !== 'matrix') return;
    if (activeClassItems.length === 0) {
      showToast(
        `Belum ada slot mata pelajaran di ${effectiveClass} Semester ${selectedSemester}. Klik "Tambah Jadwal" terlebih dahulu.`,
        'info'
      );
      return;
    }
    if (!dayCompletion.isComplete) {
      showToast(
        `Jadwal belum lengkap sampai Jumat. Lengkapi hari: ${dayCompletion.missingDays.join(', ')} sebelum menyimpan jadwal.`,
        'error'
      );
      return;
    }

    setSavingBatch(true);
    try {
      const periodMap = computeChronologicalPeriodBySlotKey(activeClassItems);
      const normalizedItems = activeClassItems.map((it) => ({
        ...it,
        periodNumber: periodMap.get(normalizeSlotKey(it.startTime, it.endTime)) ?? it.periodNumber,
      }));
      const savedCount = await saveClassSemesterSchedulesInFirestore({
        items: normalizedItems,
        semester: selectedSemester,
        uid,
      });
      const nowTime = new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());
      setLastSavedText(`${nowTime}`);
      showToast(
        `Berhasil menyimpan ${savedCount} jadwal pelajaran ${effectiveClass} (Semester ${selectedSemester}) ke cloud.`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menyimpan jadwal: ${err.message}` : 'Gagal menyimpan jadwal ke cloud.',
        'error'
      );
    } finally {
      setSavingBatch(false);
    }
  };

  const handleOpenCopyModal = () => {
    if (layoutMode !== 'matrix') return;
    const firstWithData = visibleClassList.find(
      (cls) => cls !== effectiveClass && (countsByClass[cls] || 0) > 0
    );
    setCopySourceClass(
      firstWithData || visibleClassList.find((c) => c !== effectiveClass) || visibleClassList[0]
    );
    setCopySourceSemester(
      isClassLocked ? (selectedSemester === 'Ganjil' ? 'Genap' : 'Ganjil') : selectedSemester
    );
    setCopyReplace(true);
    setCopyModalOpen(true);
  };

  const handleCopySchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedCopySourceClass = isClassLocked ? effectiveClass : copySourceClass;
    if (resolvedCopySourceClass === effectiveClass && copySourceSemester === selectedSemester) {
      showToast('Pilih rombel atau semester sumber yang berbeda dari jadwal aktif.', 'error');
      return;
    }
    const sourceItems = schedules.filter(
      (s) =>
        s.className === resolvedCopySourceClass &&
        (s.semester || 'Ganjil') === copySourceSemester
    );
    if (sourceItems.length === 0) {
      showToast(
        `${resolvedCopySourceClass} (Semester ${copySourceSemester}) belum memiliki jadwal pelajaran untuk disalin.`,
        'error'
      );
      return;
    }

    setCopying(true);
    try {
      const targetTeacher = teachersByClass[effectiveClass]?.name || '';
      const sourceTeacher = teachersByClass[resolvedCopySourceClass]?.name || '';
      const rows: LessonScheduleSeedRow[] = sourceItems.map((item) => ({
        day: item.day,
        periodNumber: item.periodNumber,
        startTime: item.startTime,
        endTime: item.endTime,
        subject: item.subject,
        teacherName:
          sourceTeacher && item.teacherName === sourceTeacher && targetTeacher
            ? targetTeacher
            : item.teacherName,
        notes: item.notes,
      }));
      const count = await replaceOrAppendClassSchedulesInFirestore({
        targetClass: effectiveClass,
        semester: selectedSemester,
        rows,
        existingTargetItems: activeClassItems,
        replaceExisting: copyReplace,
        uid,
      });
      showToast(
        `${count} jadwal berhasil disalin dari ${resolvedCopySourceClass} (Semester ${copySourceSemester}) ke ${effectiveClass} (Semester ${selectedSemester}).`,
        'success'
      );
      setCopyModalOpen(false);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyalin jadwal pelajaran.',
        'error'
      );
    } finally {
      setCopying(false);
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    if (viewMode === 'class' || isClassLocked) {
      const exportRows = buildDailyListTimelineRows({
        items: activeClassItems,
        selectedDayFilter: 'ALL',
      });
      const aoa: Array<Array<string | number>> = [
        [`JADWAL PELAJARAN — ${effectiveClass.toUpperCase()}`],
        [settings.schoolName],
        [
          `Tahun Ajaran ${settings.academicYear} · Semester ${selectedSemester}${
            activeTeacher?.name ? ` · Wali Kelas: ${activeTeacher.name}` : ''
          }`,
        ],
        [],
        ['Hari', 'Nomor', 'Waktu Mulai', 'Waktu Selesai', 'Mata Pelajaran', 'Guru Pengampu', 'Keterangan'],
        ...exportRows.map((row) => [
          row.day,
          row.periodLabel,
          row.startTime,
          row.endTime,
          row.subject,
          row.teacherName || '-',
          row.notes || '-',
        ]),
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [
        { wch: 12 },
        { wch: 12 },
        { wch: 14 },
        { wch: 14 },
        { wch: 36 },
        { wch: 26 },
        { wch: 28 },
      ];
      const sheetTitle = getShortClassLabel(effectiveClass).replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Jadwal';
      XLSX.utils.book_append_sheet(wb, ws, sheetTitle);
      XLSX.writeFile(wb, `Jadwal_Pelajaran_${effectiveClass.replace(/\s+/g, '_')}.xlsx`);
      showToast(`File Excel jadwal ${effectiveClass} berhasil diunduh.`, 'success');
      return;
    }

    // Export Rekap + Sheet per Rombel
    const summaryAoa: Array<Array<string | number>> = [
      [`REKAP JADWAL PELAJARAN SEMUA ROMBEL — SEMESTER ${selectedSemester.toUpperCase()}`],
      [settings.schoolName],
      [`Tahun Ajaran ${settings.academicYear} · Semester ${selectedSemester}`],
      [],
      ['No', 'Rombel / Kelas', 'Wali Kelas', ...SCHEDULE_DAYS, 'Total JP'],
      ...classList.map((cls, idx) => {
        const list = semesterSchedules.filter((s) => s.className === cls);
        return [
          idx + 1,
          cls,
          teachersByClass[cls]?.name || '-',
          ...SCHEDULE_DAYS.map((d) => list.filter((s) => s.day === d).length),
          list.length,
        ];
      }),
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
    wsSummary['!cols'] = [
      { wch: 6 },
      { wch: 16 },
      { wch: 28 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSummary, `Rekap ${classList.length} Rombel`.slice(0, 31));

    classList.forEach((cls) => {
      const clsItems = semesterSchedules.filter((s) => s.className === cls);
      const exportRows = buildDailyListTimelineRows({
        items: clsItems,
        selectedDayFilter: 'ALL',
      });
      const clsAoa: Array<Array<string | number>> = [
        [`JADWAL PELAJARAN — ${cls.toUpperCase()} (SEMESTER ${selectedSemester.toUpperCase()})`],
        ['Hari', 'Nomor', 'Waktu', 'Mata Pelajaran', 'Guru Pengampu', 'Keterangan'],
        ...exportRows.map((row) => [
          row.day,
          row.periodLabel,
          `${row.startTime} - ${row.endTime}`,
          row.subject,
          row.teacherName || '-',
          row.notes || '-',
        ]),
      ];
      const wsCls = XLSX.utils.aoa_to_sheet(clsAoa);
      wsCls['!cols'] = [
        { wch: 12 },
        { wch: 12 },
        { wch: 16 },
        { wch: 36 },
        { wch: 26 },
        { wch: 26 },
      ];
      const clsSheetName = `Kls ${getShortClassLabel(cls)}`.replace(/[\\/?*[\]:]/g, '').slice(0, 31);
      XLSX.utils.book_append_sheet(wb, wsCls, clsSheetName);
    });

    XLSX.writeFile(
      wb,
      `Jadwal_Pelajaran_Semua_Rombel_Sem_${selectedSemester}_${getLocalDateISO()}.xlsx`
    );
    showToast(`File Excel Jadwal Pelajaran Semester ${selectedSemester} berhasil diunduh.`, 'success');
  };

  const handleExportPdfF4 = async () => {
    setExportingPdf(true);
    try {
      const fileName =
        viewMode === 'class' || isClassLocked
          ? await exportClassSchedulePdfF4({
              activeClass: effectiveClass,
              items: activeClassItems,
              settings,
              teacher: activeTeacher,
              todayDisplay,
              semester: selectedSemester,
            })
          : await exportAllSchedulesSummaryPdfF4({
              schedules: semesterSchedules,
              teachersByClass,
              availableClasses: classList,
              settings,
              todayDisplay,
              semester: selectedSemester,
            });
      showToast(`PDF ukuran F4 (${fileName}) berhasil diunduh.`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal membuat file PDF F4 Jadwal Pelajaran.',
        'error'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <section className="space-y-6">
      {/* Header & Top Actions */}
      <div className="no-print overflow-hidden rounded-2xl border border-teal-200/80 bg-white shadow-xs">
        <div className="bg-[linear-gradient(132deg,#091A31_0%,#0F294A_48%,#0F766E_100%)] p-5 text-white sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-teal-100">
                <CalendarDays className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white sm:text-lg">
                  Jadwal Pelajaran
                </h2>
                <p className="mt-0.5 text-xs text-teal-100/90">
                  {settings.schoolName} · Hari Efektif Belajar Senin–Jumat{' '}
                  {isClassLocked
                    ? `khusus untuk ${effectiveClass}.`
                    : `untuk seluruh rombel (${classList.map((c) => getShortClassLabel(c)).join(', ')}).`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Pilihan Semester Ganjil / Genap */}
              <div
                className="flex h-10 rounded-lg border border-white/25 bg-white/10 p-1"
                role="group"
                aria-label="Pilih Semester Jadwal Pelajaran"
              >
                {(['Ganjil', 'Genap'] as const).map((sem) => {
                  const active = selectedSemester === sem;
                  return (
                    <button
                      key={sem}
                      type="button"
                      onClick={() => {
                        hasManuallyPickedSemesterRef.current = true;
                        setSelectedSemester(sem);
                      }}
                      className={`whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-white text-teal-950 shadow-sm'
                          : 'text-teal-50 hover:bg-white/10'
                      }`}
                    >
                      Semester {sem}
                    </button>
                  );
                })}
              </div>

              {!isClassLocked && (
                <div className="flex h-10 rounded-lg border border-white/20 bg-white/10 p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode('class')}
                    className={`whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                      viewMode === 'class'
                        ? 'bg-white text-teal-950 shadow-sm'
                        : 'text-teal-50 hover:bg-white/10'
                    }`}
                  >
                    Jadwal Per Rombel
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('summary')}
                    className={`whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                      viewMode === 'summary'
                        ? 'bg-white text-teal-950 shadow-sm'
                        : 'text-teal-50 hover:bg-white/10'
                    }`}
                  >
                    Rekap Semua Rombel
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-emerald-300/40 bg-emerald-500/85 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-600"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>Export Excel</span>
              </button>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleExportPdfF4}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-rose-300/40 bg-rose-600/90 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
              >
                <FileText className="h-4 w-4" />
                <span>{exportingPdf ? 'Menyiapkan PDF...' : 'Cetak PDF (F4)'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Rombel Bar */}
        {(viewMode === 'class' || isClassLocked) && (
          <div className="bg-[linear-gradient(180deg,#F2FAF8_0%,#FFFFFF_60%)] p-5">
            {isClassLocked ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div className="inline-flex items-center gap-2 font-semibold text-teal-950">
                  <Lock className="h-4 w-4 text-teal-700" />
                  <span>Kelas Terdaftar: {effectiveClass}</span>
                </div>
                <span>
                  {activeTeacher?.name ? `Wali Kelas: ${activeTeacher.name}` : 'Akses khusus kelas Anda'}
                </span>
              </div>
            ) : (
              <>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-teal-950">
                    Pilih Rombongan Belajar (Rombel)
                  </span>
                  <span>
                    Aktif: <strong className="text-teal-900">{effectiveClass}</strong>
                    {activeTeacher?.name ? ` · Wali Kelas: ${activeTeacher.name}` : ''}
                  </span>
                </div>
                <div
                  className="grid grid-cols-3 gap-1.5 sm:grid-cols-6 lg:flex lg:flex-wrap"
                  role="tablist"
                  aria-label="Pilih Rombel Jadwal Pelajaran"
                >
                  {visibleClassList.map((cls) => {
                    const isSelected = cls === effectiveClass;
                    return (
                      <button
                        key={cls}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => onClassChange(cls)}
                        title={cls}
                        className={`flex h-10 items-center justify-center rounded-lg border px-3 text-xs font-semibold transition-colors lg:min-w-[84px] lg:flex-1 ${
                          isSelected
                            ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                            : 'border-teal-200/80 bg-white text-teal-950 hover:border-teal-300 hover:bg-teal-50'
                        }`}
                      >
                        <span className="truncate">Kls {getShortClassLabel(cls)}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Toolbar (Per Class View) */}
      {viewMode === 'class' && (
        <div className="no-print flex flex-col gap-2.5 rounded-2xl border border-teal-200/75 bg-white p-4 shadow-xs">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex h-10 rounded-lg border border-teal-200/80 bg-teal-50/70 p-1">
                <button
                  type="button"
                  onClick={() => setLayoutMode('matrix')}
                  className={`whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                    layoutMode === 'matrix'
                      ? 'bg-teal-700 text-white shadow-sm'
                      : 'text-teal-900 hover:bg-white'
                  }`}
                >
                  Matriks Mingguan
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('list')}
                  className={`whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                    layoutMode === 'list'
                      ? 'bg-teal-700 text-white shadow-sm'
                      : 'text-teal-900 hover:bg-white'
                  }`}
                >
                  Daftar Per Hari
                </button>
              </div>

              <select
                aria-label="Filter hari jadwal pelajaran"
                value={selectedDayFilter}
                onChange={(e) => setSelectedDayFilter(e.target.value as 'ALL' | ScheduleDay)}
                className="h-10 rounded-lg border border-teal-200/80 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-teal-700 focus:outline-none"
              >
                <option value="ALL">Semua Hari Efektif (Senin–Jumat)</option>
                {SCHEDULE_DAYS.map((day) => (
                  <option key={day} value={day}>
                    {day}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 sm:flex-initial">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari mapel atau guru..."
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15 sm:w-56"
                />
              </div>
            </div>

            {layoutMode === 'matrix' ? (
              <div className="flex flex-wrap items-center gap-2">
                {!isClassLocked && (
                  <button
                    type="button"
                    onClick={handleOpenCopyModal}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <Copy className="h-4 w-4 text-navy-700" />
                    <span>Salin dari Rombel Lain</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openAddModal()}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-navy-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah Jadwal</span>
                </button>
                <button
                  type="button"
                  disabled={savingBatch || !dayCompletion.isComplete}
                  onClick={handleSaveSemesterSchedule}
                  title={
                    !dayCompletion.isComplete
                      ? `Lengkapi jadwal sampai Jumat terlebih dahulu. Belum terisi: ${dayCompletion.missingDays.join(', ')}`
                      : 'Simpan seluruh jadwal Senin–Jumat ke cloud'
                  }
                  className={`inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                    savingBatch
                      ? 'bg-emerald-700 text-white opacity-70'
                      : dayCompletion.isComplete
                      ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                      : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400'
                  }`}
                >
                  {savingBatch ? (
                    <Save className="h-4 w-4 animate-pulse" />
                  ) : dayCompletion.isComplete ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}
                  <span>
                    {savingBatch
                      ? 'Menyimpan...'
                      : lastSavedText && dayCompletion.isComplete
                      ? `Simpan (${lastSavedText})`
                      : 'Simpan Jadwal'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600">
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                <span>Terkunci · Input &amp; edit hanya di Matriks Mingguan</span>
              </div>
            )}
          </div>

          {/* Peringatan / Status Kelengkapan Ringkas di dalam Toolbar */}
          {layoutMode === 'matrix' && (
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-[11px] leading-tight ${
                dayCompletion.isComplete
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  : 'border-amber-200 bg-amber-50/80 text-amber-950'
              }`}
            >
              <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                {dayCompletion.isComplete ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                )}
                {dayCompletion.isComplete ? (
                  <span>
                    <strong>Lengkap ({dayCompletion.filledDays.length}/5):</strong>{' '}
                    Senin–Jumat sudah terisi. Klik <strong>Simpan Jadwal</strong> untuk menyimpan ke cloud.
                  </span>
                ) : (
                  <span>
                    <strong>Belum lengkap ({dayCompletion.filledDays.length}/5):</strong>{' '}
                    Lengkapi sampai <strong>Jumat</strong> untuk mengaktifkan Simpan Jadwal · Kurang:{' '}
                    <strong>{dayCompletion.missingDays.join(', ')}</strong>
                    {activeClassItems.length === 0 && (
                      <span className="text-amber-800/90">
                        {' '}· Jadwal baku Senin &amp; Istirahat I–II aktif
                      </span>
                    )}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {SCHEDULE_DAYS.map((day) => {
                  const count = dayCompletion.counts[day] || 0;
                  const filled = count > 0;
                  return filled ? (
                    <span
                      key={day}
                      className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-800"
                    >
                      <CheckCircle2 className="h-2.5 w-2.5 text-emerald-600" />
                      <span>{day}</span>
                      <span className="font-mono text-[9px] text-emerald-600">({count})</span>
                    </span>
                  ) : (
                    <button
                      key={day}
                      type="button"
                      onClick={() => openAddModal(day)}
                      title={`Klik untuk mengisi jadwal hari ${day}`}
                      className="inline-flex items-center gap-0.5 rounded border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-900 transition-colors hover:border-amber-400 hover:bg-amber-100"
                    >
                      <Plus className="h-2.5 w-2.5 text-amber-700" />
                      <span>{day}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Printable Schedule Document Sheet */}
      <div className="print-card overflow-hidden rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        {/* Official Kop Sekolah */}
        <div className="mb-5 border-b-2 border-slate-900 pb-4">
          <div className="flex items-center gap-4">
            <img
              src={getSchoolLogoSrc(settings)}
              alt="Logo Resmi Sekolah"
              className="h-14 w-14 shrink-0 object-contain"
            />
            <div className="flex-1 text-center">
              <h3 className="text-base font-bold uppercase tracking-wide text-slate-900">
                {settings.schoolName}
              </h3>
              {settings.schoolAddress && (
                <p className="text-xs text-slate-600">{settings.schoolAddress}</p>
              )}
              <h4 className="mt-1.5 text-sm font-bold uppercase text-navy-900">
                {viewMode === 'class' || isClassLocked
                  ? `JADWAL PELAJARAN — ${effectiveClass.toUpperCase()}`
                  : 'REKAP JADWAL PELAJARAN SEMUA ROMBEL (KELAS 1A – 6B)'}
              </h4>
              <p className="mt-0.5 text-xs text-slate-600">
                Tahun Ajaran {settings.academicYear} · Semester {selectedSemester}
                {(viewMode === 'class' || isClassLocked) && activeTeacher?.name
                  ? ` · Wali Kelas: ${activeTeacher.name}`
                  : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Mode 1: Class View */}
        {viewMode === 'class' || isClassLocked ? (
          matrixRows.length === 0 && dailyListRows.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Tidak ada jadwal pada {effectiveClass} yang cocok dengan pencarian atau filter saat ini.
            </div>
          ) : (
            <div className="space-y-4">
              {activeClassItems.length === 0 && layoutMode !== 'matrix' && (
                <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-950">
                  <div>
                    <strong>Jadwal Baku Sekolah Aktif</strong> — Daftar Per Hari terkunci (hanya lihat). Buka tab <strong>Matriks Mingguan</strong> untuk menambah atau mengubah mata pelajaran Kurikulum Merdeka di {effectiveClass}.
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLayoutMode('matrix')}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-teal-300 bg-white px-3 text-xs font-semibold text-teal-900 hover:bg-teal-50"
                    >
                      <span>Buka Matriks Mingguan</span>
                    </button>
                  </div>
                </div>
              )}

              {layoutMode === 'matrix' ? (
                /* Weekly Matrix Grid (Senin - Jumat) */
                <div className="print-table-wrap overflow-x-auto">
                  <table className="print-table w-full min-w-[920px] border-collapse border border-slate-300 text-left text-xs">
                      <thead>
                        <tr className="bg-navy-900 text-white">
                          <th className="w-20 border border-slate-300 px-2 py-2.5 text-center font-semibold">
                            Nomor
                          </th>
                          <th className="w-28 border border-slate-300 px-2.5 py-2.5 text-center font-semibold">
                            Waktu
                          </th>
                          {(selectedDayFilter === 'ALL' ? SCHEDULE_DAYS : [selectedDayFilter]).map(
                            (day) => {
                              const count = dayCompletion.counts[day] || 0;
                              return (
                                <th
                                  key={day}
                                  className="border border-slate-300 px-3 py-2.5 text-center font-semibold"
                                >
                                  <span>{day}</span>
                                  <span
                                    className={`no-print ml-1.5 inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                                      count > 0
                                        ? 'bg-emerald-500/25 text-emerald-100'
                                        : 'bg-amber-400/25 text-amber-100'
                                    }`}
                                  >
                                    {count > 0 ? `${count} JP` : 'Kosong'}
                                  </span>
                                </th>
                              );
                            }
                          )}
                        </tr>
                    </thead>
                    <tbody>
                      {matrixRows.map((row) => {
                        const visibleDays =
                          selectedDayFilter === 'ALL' ? SCHEDULE_DAYS : [selectedDayFilter];
                        if (row.kind === 'break') {
                          return (
                            <tr key={row.key} className="bg-amber-50/90">
                              <td className="border border-slate-300 px-2 py-2.5 text-center text-[11px] font-bold uppercase tracking-wide text-amber-900">
                                Istirahat
                              </td>
                              <td className="border border-slate-300 px-2.5 py-2.5 text-center font-mono text-[11px] font-semibold tabular-nums text-amber-900 whitespace-nowrap">
                                {row.breakSlot.startTime} – {row.breakSlot.endTime}
                              </td>
                              <td
                                colSpan={visibleDays.length}
                                className="border border-slate-300 px-3 py-2.5 text-center"
                              >
                                <span className="font-bold uppercase tracking-wide text-amber-900">
                                  {row.breakSlot.label}
                                </span>
                                <span className="ml-2 text-[11px] font-medium text-amber-800">
                                  ({row.breakSlot.startTime} – {row.breakSlot.endTime}) · {row.breakSlot.notes}
                                </span>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={row.key} className="align-top odd:bg-white even:bg-slate-50/50">
                            <td className="border border-slate-300 px-2 py-3 text-center font-mono text-sm font-bold tabular-nums text-navy-900">
                              {row.periodNumber}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-3 text-center font-mono text-[11px] tabular-nums text-slate-700 whitespace-nowrap">
                              {row.startTime} – {row.endTime}
                            </td>
                            {visibleDays.map((day) => {
                              const cellItems = row.byDay[day] || [];
                              return (
                                <td
                                  key={day}
                                  className="border border-slate-300 p-2 align-top"
                                >
                                  {cellItems.length === 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => openAddModal(day, row.startTime, row.endTime)}
                                      className="no-print flex h-full min-h-[48px] w-full items-center justify-center rounded-md border border-dashed border-transparent text-[11px] text-slate-300 transition-colors hover:border-slate-300 hover:bg-slate-100/70 hover:text-slate-600"
                                      title={`Tambah jadwal ${day} pukul ${row.startTime} – ${row.endTime}`}
                                    >
                                      + Isi
                                    </button>
                                  ) : (
                                    <div className="space-y-1.5">
                                      {cellItems.map((entry) => (
                                        <div
                                          key={entry.id}
                                          className={`group relative rounded-md border px-2.5 py-2 transition-colors ${
                                            entry.isFixed
                                              ? 'border-navy-200 bg-navy-50/70'
                                              : 'border-slate-200 bg-white hover:border-navy-300'
                                          }`}
                                        >
                                          <div className="flex items-start justify-between gap-1.5">
                                            <p className="font-semibold leading-snug text-slate-900">
                                              {entry.subject}
                                            </p>
                                            {entry.isFixed && (
                                              <span className="shrink-0 rounded bg-navy-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                                Baku
                                              </span>
                                            )}
                                          </div>
                                          {(entry.teacherName || entry.notes) && (
                                            <p className="mt-1 text-[11px] leading-snug text-slate-600">
                                              {[entry.teacherName, entry.notes]
                                                .filter(Boolean)
                                                .join(' · ')}
                                            </p>
                                          )}
                                          {!entry.isFixed && entry.sourceItem && (
                                            <div className="no-print mt-1.5 flex items-center justify-end gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                              <button
                                                type="button"
                                                onClick={() => openEditModal(entry.sourceItem!)}
                                                className="inline-flex h-6 items-center gap-1 rounded border border-slate-200 bg-white px-1.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                                                title="Edit slot"
                                              >
                                                <Pencil className="h-3 w-3" />
                                                <span>Edit</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleDeleteSlot(entry.sourceItem!)}
                                                className="inline-flex h-6 items-center gap-1 rounded border border-rose-200 bg-rose-50 px-1.5 text-[10px] font-medium text-rose-700 hover:bg-rose-100"
                                                title="Hapus slot"
                                              >
                                                <Trash2 className="h-3 w-3" />
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* List View Grouped / Tabular Per Hari */
                <div className="print-table-wrap overflow-x-auto">
                  <table className="print-table w-full min-w-[760px] border-collapse border border-slate-300 text-left text-xs">
                    <thead>
                      <tr className="bg-navy-900 text-white">
                        <th className="w-24 border border-slate-300 px-3 py-2.5 font-semibold">
                          Hari
                        </th>
                        <th className="w-24 border border-slate-300 px-3 py-2.5 text-center font-semibold">
                          Nomor
                        </th>
                        <th className="w-32 border border-slate-300 px-3 py-2.5 text-center font-semibold">
                          Waktu
                        </th>
                        <th className="border border-slate-300 px-3 py-2.5 font-semibold">
                          Mata Pelajaran / Kegiatan
                        </th>
                        <th className="w-48 border border-slate-300 px-3 py-2.5 font-semibold">
                          Guru Pengampu
                        </th>
                        <th className="w-48 border border-slate-300 px-3 py-2.5 font-semibold">
                          Keterangan
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {dailyListRows.map((row) => (
                        <tr
                          key={row.id}
                          className={
                            row.kind === 'break'
                              ? 'bg-amber-50/90 text-amber-950'
                              : row.isFixed
                              ? 'bg-navy-50/50'
                              : 'odd:bg-white even:bg-slate-50/50 hover:bg-slate-50'
                          }
                        >
                          <td className="border border-slate-300 px-3 py-2.5 font-semibold text-navy-900">
                            {row.day}
                          </td>
                          <td className="border border-slate-300 px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-slate-800">
                            {row.periodLabel}
                          </td>
                          <td className="border border-slate-300 px-3 py-2.5 text-center font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.startTime} – {row.endTime}
                          </td>
                          <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-900">
                            <span>{row.subject}</span>
                            {row.isFixed && row.kind === 'lesson' && (
                              <span className="ml-2 inline-block rounded bg-navy-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                Baku
                              </span>
                            )}
                          </td>
                          <td className="border border-slate-300 px-3 py-2.5 text-slate-700">
                            {row.teacherName || '-'}
                          </td>
                          <td className="border border-slate-300 px-3 py-2.5 text-slate-600">
                            {row.notes || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )
        ) : (
          /* Mode 2: Summary of All 11 Rombels */
          <div className="print-table-wrap overflow-x-auto">
            <table className="print-table w-full min-w-[820px] border-collapse border border-slate-300 text-left text-xs">
              <thead>
                <tr className="bg-navy-900 text-white">
                  <th className="w-12 border border-slate-300 px-3 py-2.5 text-center font-semibold">
                    No
                  </th>
                  <th className="w-36 border border-slate-300 px-3 py-2.5 font-semibold">
                    Rombel / Kelas
                  </th>
                  <th className="border border-slate-300 px-3 py-2.5 font-semibold">
                    Wali Kelas
                  </th>
                  {SCHEDULE_DAYS.map((day) => (
                    <th
                      key={day}
                      className="w-20 border border-slate-300 px-2 py-2.5 text-center font-semibold"
                    >
                      {day}
                    </th>
                  ))}
                  <th className="w-24 border border-slate-300 px-3 py-2.5 text-center font-semibold">
                    Total JP
                  </th>
                  <th className="no-print w-32 border border-slate-300 px-3 py-2.5 text-right font-semibold">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody>
                {classList.map((cls, idx) => {
                  const classItems = semesterSchedules.filter((s) => s.className === cls);
                  return (
                    <tr key={cls} className="odd:bg-white even:bg-slate-50/50 hover:bg-slate-50">
                      <td className="border border-slate-300 px-3 py-2.5 text-center font-mono tabular-nums text-slate-600">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-300 px-3 py-2.5 font-semibold text-navy-900">
                        {cls}
                      </td>
                      <td className="border border-slate-300 px-3 py-2.5 text-slate-700">
                        {teachersByClass[cls]?.name || '-'}
                      </td>
                      {SCHEDULE_DAYS.map((day) => {
                        const count = classItems.filter((s) => s.day === day).length;
                        return (
                          <td
                            key={day}
                            className="border border-slate-300 px-2 py-2.5 text-center font-mono tabular-nums text-slate-700"
                          >
                            {count > 0 ? count : '-'}
                          </td>
                        );
                      })}
                      <td className="border border-slate-300 px-3 py-2.5 text-center font-mono font-bold tabular-nums text-navy-900">
                        {classItems.length} JP
                      </td>
                      <td className="no-print border border-slate-300 px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onClassChange(cls);
                            setViewMode('class');
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                        >
                          <span>Kelola Jadwal</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Signature Block */}
        {viewMode === 'class' || isClassLocked ? (
          <SignatureBlock
            settings={settings}
            activeClass={effectiveClass}
            teacher={activeTeacher}
            dateDisplayText={todayDisplay}
            compactBorder
          />
        ) : (
          <div className="signature-block mt-8 flex justify-end pt-2">
            <div className="w-64 text-center text-xs text-slate-900">
              <p>
                {settings.city || 'Tempat'}, {todayDisplay}
              </p>
              <p className="mt-0.5 font-semibold">Kepala Sekolah,</p>
              <PrincipalSignatureImage settings={settings} align="center" />
              <p className="font-bold underline">
                {settings.principalName || '_________________________'}
              </p>
              <p>NIP. {settings.principalNip || '-'}</p>
            </div>
          </div>
        )}
      </div>

      {/* Modal Tambah / Edit Jadwal Pelajaran */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-modal-title"
        >
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Clock className="h-5 w-5 text-navy-900" />
                <h3 id="schedule-modal-title" className="text-base font-bold text-navy-900">
                  {editingItem ? 'Edit Jadwal Pelajaran' : 'Tambah Jadwal Pelajaran'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSlot} className="space-y-4 p-5">
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-950">
                <strong>Jadwal Baku Semua Kelas:</strong> Senin <strong>07.00 – 07.35</strong> (Upacara Bendera) · <strong>Istirahat I</strong> pukul <strong>08.45 – 09.00</strong> · <strong>Istirahat II</strong> pukul <strong>10.45 – 11.00</strong>.
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <label htmlFor="sch-class" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Rombel / Kelas
                  </label>
                  <select
                    id="sch-class"
                    value={resolvedFormClass}
                    disabled={isClassLocked}
                    onChange={(e) => setFormClass(e.target.value as ClassName)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15 disabled:bg-slate-50 disabled:text-slate-600"
                  >
                    {visibleClassList.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-6">
                  <label htmlFor="sch-day" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Hari
                  </label>
                  <select
                    id="sch-day"
                    value={formDay}
                    onChange={(e) => setFormDay(e.target.value as ScheduleDay)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  >
                    {SCHEDULE_DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:col-span-12">
                  <div>
                    <label htmlFor="sch-start" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Waktu Mulai
                    </label>
                    <input
                      id="sch-start"
                      type="text"
                      inputMode="decimal"
                      required
                      maxLength={5}
                      value={formStartTime}
                      onChange={(e) => setFormStartTime(e.target.value)}
                      placeholder="Contoh: 07.00"
                      className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs tabular-nums text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                    />
                  </div>
                  <div>
                    <label htmlFor="sch-end" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Waktu Selesai
                    </label>
                    <input
                      id="sch-end"
                      type="text"
                      inputMode="decimal"
                      required
                      maxLength={5}
                      value={formEndTime}
                      onChange={(e) => setFormEndTime(e.target.value)}
                      placeholder="Contoh: 07.35"
                      className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs tabular-nums text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                    />
                  </div>
                </div>
                <div className="sm:col-span-12">
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                    {previewAutoPeriod !== null ? (
                      <>
                        Nomor jam pelajaran terisi otomatis sesuai urutan waktu:{' '}
                        <strong className="text-navy-900">Jam ke-{previewAutoPeriod}</strong>.
                      </>
                    ) : (
                      <>
                        Nomor jam pelajaran akan terisi secara otomatis menyesuaikan urutan waktu mulai &amp; selesai yang diinputkan.
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div ref={subjectPickerRef} className="relative">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="sch-subject" className="block text-xs font-semibold text-slate-700">
                    Mata Pelajaran / Kegiatan (Kurikulum Merdeka)
                  </label>
                  <span className="text-[10px] font-medium text-navy-700">
                    Klik untuk pilih Mapel Kurikulum Merdeka
                  </span>
                </div>
                <div className="relative">
                  <input
                    id="sch-subject"
                    type="text"
                    required
                    maxLength={100}
                    autoComplete="off"
                    value={formSubject}
                    onFocus={() => setSubjectDropdownOpen(true)}
                    onClick={() => setSubjectDropdownOpen(true)}
                    onChange={(e) => {
                      setFormSubject(e.target.value);
                      setSubjectDropdownOpen(true);
                    }}
                    placeholder="Klik untuk pilih mapel Kurikulum Merdeka atau ketik manual"
                    className="h-10 w-full rounded-lg border border-slate-200 pl-3 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                  <button
                    type="button"
                    onClick={() => setSubjectDropdownOpen((prev) => !prev)}
                    className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-navy-900"
                    aria-label="Pilih mata pelajaran Kurikulum Merdeka"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>

                {subjectDropdownOpen && (
                  <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white pb-1 shadow-xl">
                    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <BookOpen className="h-3.5 w-3.5 text-navy-700" />
                        <span>Mata Pelajaran Kurikulum Merdeka SD</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSubjectDropdownOpen(false)}
                        className="rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      >
                        Tutup
                      </button>
                    </div>
                    {orderedKurikulumSubjects.map((subj) => {
                      const isSelected =
                        formSubject.trim().toLowerCase() === subj.name.trim().toLowerCase();
                      return (
                        <button
                          key={subj.name}
                          type="button"
                          onClick={() => {
                            setFormSubject(subj.name);
                            setSubjectDropdownOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                            isSelected
                              ? 'bg-navy-50 text-navy-900'
                              : 'text-slate-900 hover:bg-slate-50'
                          }`}
                        >
                          <span className="truncate font-semibold">{subj.name}</span>
                          <span className="shrink-0 truncate text-[11px] text-slate-500">
                            {subj.category}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div ref={teacherPickerRef} className="relative">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label htmlFor="sch-teacher" className="block text-xs font-semibold text-slate-700">
                      Guru Pengampu
                    </label>
                    {activeMasterTeachers.length > 0 && (
                      <span className="text-[10px] font-medium text-navy-700">
                        Klik untuk pilih dari PTK
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="sch-teacher"
                      type="text"
                      maxLength={120}
                      autoComplete="off"
                      value={formTeacher}
                      onFocus={() => setTeacherDropdownOpen(true)}
                      onClick={() => setTeacherDropdownOpen(true)}
                      onChange={(e) => {
                        setFormTeacher(e.target.value);
                        setTeacherDropdownOpen(true);
                      }}
                      placeholder="Klik untuk pilih guru PTK atau ketik manual"
                      className="h-10 w-full rounded-lg border border-slate-200 pl-3 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                    />
                    <button
                      type="button"
                      onClick={() => setTeacherDropdownOpen((prev) => !prev)}
                      className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-navy-900"
                      aria-label="Pilih nama guru dari Data Master PTK"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>

                  {teacherDropdownOpen && (
                    <div className="absolute bottom-full left-0 right-0 z-40 mb-1.5 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white pb-1 shadow-xl">
                      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <UserCheck className="h-3.5 w-3.5 text-navy-700" />
                          <span>Pilih Guru ({activeMasterTeachers.length})</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setTeacherDropdownOpen(false)}
                          className="rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        >
                          Tutup
                        </button>
                      </div>
                      {activeMasterTeachers.length === 0 ? (
                        <p className="px-3 py-2.5 text-xs text-slate-500">
                          Belum ada guru aktif di Data Master PTK. Ketik nama secara manual.
                        </p>
                      ) : (
                        orderedMasterTeachers.map((t) => {
                          const isSelected =
                            formTeacher.trim().toLowerCase() === t.name.trim().toLowerCase();
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                setFormTeacher(t.name.trim());
                                setTeacherDropdownOpen(false);
                              }}
                              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                                isSelected
                                  ? 'bg-navy-50 text-navy-900'
                                  : 'text-slate-900 hover:bg-slate-50'
                              }`}
                            >
                              <span className="truncate font-semibold">{t.name}</span>
                              <span className="shrink-0 truncate text-[11px] text-slate-500">
                                {t.assignedClass || t.subject || t.position}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="sch-notes" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Keterangan / Ruang (Opsional)
                  </label>
                  <input
                    id="sch-notes"
                    type="text"
                    maxLength={150}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Contoh: Ruang Kelas, Lapangan"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Jadwal'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Salin Jadwal dari Rombel Lain */}
      {copyModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="copy-schedule-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Copy className="h-5 w-5 text-navy-900" />
                <h3 id="copy-schedule-title" className="text-base font-bold text-navy-900">
                  Salin Jadwal ke {effectiveClass}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCopyModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCopySchedule} className="space-y-4 p-5">
              <div>
                <label htmlFor="copy-source" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Pilih Rombel Sumber
                </label>
                <select
                  id="copy-source"
                  value={isClassLocked ? effectiveClass : copySourceClass}
                  disabled={isClassLocked}
                  onChange={(e) => setCopySourceClass(e.target.value as ClassName)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none disabled:bg-slate-50"
                >
                  {visibleClassList.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="copy-source-sem" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Semester Sumber
                </label>
                <select
                  id="copy-source-sem"
                  value={copySourceSemester}
                  onChange={(e) =>
                    setCopySourceSemester(e.target.value === 'Genap' ? 'Genap' : 'Ganjil')
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                >
                  <option value="Ganjil">Semester Ganjil</option>
                  <option value="Genap">Semester Genap</option>
                </select>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={copyReplace}
                  onChange={(e) => setCopyReplace(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-navy-700"
                />
                <span>
                  Ganti seluruh jadwal {effectiveClass} yang sudah ada
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setCopyModalOpen(false)}
                  className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={copying}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                >
                  <Copy className="h-4 w-4" />
                  <span>{copying ? 'Menyalin...' : 'Salin Sekarang'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        buttons={confirmState.buttons}
        onClose={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />
    </section>
  );
};
