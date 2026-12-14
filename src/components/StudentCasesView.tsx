import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  FileDown,
  Pencil,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  createStudentCaseInFirestore,
  deleteStudentCaseInFirestore,
  updateStudentCaseInFirestore,
} from '../services/firestoreService';
import {
  calculateAgeDetail,
  CLASS_LIST,
  formatIndonesianDate,
  getLocalDateISO,
  type ClassName,
  type Model8355Entry,
  type SchoolSettings,
  type Student,
  type StudentCase,
  type TeacherItem,
} from '../types';
import { formatIndonesianDateWithDay } from '../utils/holidays';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { usePrint } from './PrintProvider';
import { useToast } from './Toast';

interface StudentCasesViewProps {
  cases: StudentCase[];
  allStudents: Student[];
  availableClasses?: ClassName[];
  model8355ByStudent?: Record<string, Model8355Entry>;
  settings: SchoolSettings;
  teachersList?: TeacherItem[];
  reporterName: string;
  uid: string;
}

const MANUAL_TEACHER_VALUE = '__MANUAL_TEACHER__';
const LEGACY_STUDENT_VALUE = '__LEGACY_STUDENT__';

function getNextCaseNumber(cases: StudentCase[]): string {
  let maxNum = cases.length;
  for (const item of cases) {
    const match = String(item.caseNumber || '').trim().match(/(\d+)\s*$/);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return String(maxNum + 1).padStart(3, '0');
}

export const StudentCasesView: React.FC<StudentCasesViewProps> = ({
  cases,
  allStudents,
  availableClasses,
  model8355ByStudent = {},
  settings,
  teachersList = [],
  reporterName,
  uid,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();
  const classList = useMemo(() => {
    const base =
      availableClasses && availableClasses.length > 0 ? [...availableClasses] : [...CLASS_LIST];
    const seen = new Set(base.map((c) => c.toLowerCase()));
    allStudents.forEach((s) => {
      if (s.className && !seen.has(s.className.toLowerCase())) {
        seen.add(s.className.toLowerCase());
        base.push(s.className);
      }
    });
    return base;
  }, [availableClasses, allStudents]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [caseNumber, setCaseNumber] = useState<string>(() => getNextCaseNumber(cases));
  const [isCaseNumberDirty, setIsCaseNumberDirty] = useState(false);
  const [caseDate, setCaseDate] = useState<string>(getLocalDateISO());
  const [dutyTeacherSelect, setDutyTeacherSelect] = useState<string>('');
  const [dutyTeacherManual, setDutyTeacherManual] = useState<string>('');
  const [className, setClassName] = useState<ClassName | ''>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [studentName, setStudentName] = useState('');
  const [caseNote, setCaseNote] = useState('');
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (!editingId && !isCaseNumberDirty) {
      setCaseNumber(getNextCaseNumber(cases));
    }
  }, [cases, editingId, isCaseNumberDirty]);

  // Table search & filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterClass, setFilterClass] = useState<string>('ALL');

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const studentsByClassMap = useMemo(() => {
    const map: Record<string, Student[]> = {};
    classList.forEach((cls) => {
      map[cls] = [];
    });
    allStudents.forEach((stu) => {
      if (!map[stu.className]) {
        map[stu.className] = [];
      }
      map[stu.className].push(stu);
    });
    return map;
  }, [allStudents, classList]);

  const studentsInSelectedClass = useMemo(() => {
    if (!className) return allStudents;
    return studentsByClassMap[className] || [];
  }, [allStudents, className, studentsByClassMap]);

  const findMatchedStudent = (nameVal: string, classVal: ClassName | '') => {
    const cleanName = nameVal.trim().toLowerCase();
    if (!cleanName) return undefined;
    return allStudents.find(
      (s) =>
        s.name.trim().toLowerCase() === cleanName &&
        (!classVal || s.className === classVal)
    );
  };

  const selectedStudent = useMemo(
    () => allStudents.find((s) => s.id === selectedStudentId) || null,
    [allStudents, selectedStudentId]
  );

  const selectedStudent8355 = useMemo(
    () => (selectedStudent ? model8355ByStudent[selectedStudent.id] : undefined),
    [selectedStudent, model8355ByStudent]
  );

  const selectedStudentAge = useMemo(() => {
    if (!selectedStudent8355?.birthDate) return null;
    return calculateAgeDetail(selectedStudent8355.birthDate, getLocalDateISO());
  }, [selectedStudent8355]);

  // Daftar Guru & Tendik aktif dari Data Master PTK serta Kepala Sekolah
  const schoolTeacherChoices = useMemo(() => {
    const directoryTeachers = [...teachersList]
      .filter((t) => t.isActive !== false && String(t.name || '').trim())
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));

    const directoryNamesLower = new Set(
      directoryTeachers.map((t) => t.name.trim().toLowerCase())
    );

    const rawPrincipalName = String(settings.principalName || '').trim();
    const principalName =
      rawPrincipalName && !directoryNamesLower.has(rawPrincipalName.toLowerCase())
        ? rawPrincipalName
        : '';

    const validNamesSet = new Set<string>();
    teachersList.forEach((t) => {
      const clean = String(t.name || '').trim();
      if (clean) validNamesSet.add(clean);
    });
    if (rawPrincipalName) validNamesSet.add(rawPrincipalName);

    return {
      directoryTeachers,
      principalName,
      validNamesSet,
    };
  }, [teachersList, settings.principalName]);

  const resolvedDutyTeacher =
    dutyTeacherSelect === MANUAL_TEACHER_VALUE
      ? dutyTeacherManual.trim()
      : dutyTeacherSelect.trim();

  const resetForm = (nextCases: StudentCase[] = cases) => {
    setEditingId(null);
    setIsCaseNumberDirty(false);
    setCaseNumber(getNextCaseNumber(nextCases));
    setCaseDate(getLocalDateISO());
    setDutyTeacherSelect('');
    setDutyTeacherManual('');
    setClassName('');
    setSelectedStudentId('');
    setStudentName('');
    setCaseNote('');
  };

  const handleClassFilterChange = (nextClass: ClassName | '') => {
    setClassName(nextClass);
    if (selectedStudentId && selectedStudentId !== LEGACY_STUDENT_VALUE) {
      const currentStu = allStudents.find((s) => s.id === selectedStudentId);
      if (currentStu && nextClass && currentStu.className !== nextClass) {
        setSelectedStudentId('');
        setStudentName('');
      }
    }
  };

  const handleSelectStudentFromClass = (studentId: string) => {
    setSelectedStudentId(studentId);
    if (!studentId) {
      setStudentName('');
      return;
    }
    if (studentId === LEGACY_STUDENT_VALUE) {
      return;
    }
    const found = allStudents.find((s) => s.id === studentId);
    if (found) {
      setStudentName(found.name);
      setClassName(found.className);
    }
  };

  const handleDutyTeacherSelectChange = (val: string) => {
    setDutyTeacherSelect(val);
    if (val !== MANUAL_TEACHER_VALUE) {
      setDutyTeacherManual('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNumber = caseNumber.trim();
    const cleanName = studentName.trim();
    const cleanNote = caseNote.trim();
    const cleanDate = caseDate.trim();
    const cleanDutyTeacher = resolvedDutyTeacher;

    if (
      !cleanNumber ||
      !cleanName ||
      !cleanNote ||
      !cleanDutyTeacher ||
      !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)
    ) {
      showToast(
        'Nomor, Tanggal, Guru Piket / Penanggung Jawab, Nama Siswa, dan Catatan Kasus Siswa wajib diisi.',
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateStudentCaseInFirestore({
          caseId: editingId,
          caseNumber: cleanNumber,
          studentName: cleanName,
          className,
          caseNote: cleanNote,
          caseDate: cleanDate,
          dutyTeacher: cleanDutyTeacher,
          reporterName,
          uid,
        });
        showToast('Catatan kasus siswa berhasil diperbarui.', 'success');
        resetForm(cases);
      } else {
        await createStudentCaseInFirestore({
          caseNumber: cleanNumber,
          studentName: cleanName,
          className,
          caseNote: cleanNote,
          caseDate: cleanDate,
          dutyTeacher: cleanDutyTeacher,
          reporterName,
          uid,
        });
        showToast('Catatan Buku Kasus Siswa berhasil disimpan ke Cloud Firestore.', 'success');
        resetForm([
          ...cases,
          {
            id: 'temp',
            schoolId: '',
            caseNumber: cleanNumber,
            studentName: cleanName,
            className,
            caseNote: cleanNote,
            caseDate: cleanDate,
            dutyTeacher: cleanDutyTeacher,
            reporterName,
            createdAtMs: Date.now(),
            updatedAtMs: Date.now(),
          },
        ]);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyimpan catatan kasus siswa.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (item: StudentCase) => {
    setEditingId(item.id);
    setIsCaseNumberDirty(true);
    setCaseNumber(item.caseNumber);
    setCaseDate(item.caseDate);

    const existingDuty = (item.dutyTeacher || item.reporterName || '').trim();
    if (existingDuty && schoolTeacherChoices.validNamesSet.has(existingDuty)) {
      setDutyTeacherSelect(existingDuty);
      setDutyTeacherManual('');
    } else if (existingDuty) {
      setDutyTeacherSelect(MANUAL_TEACHER_VALUE);
      setDutyTeacherManual(existingDuty);
    } else {
      setDutyTeacherSelect('');
      setDutyTeacherManual('');
    }

    setClassName(item.className);
    setStudentName(item.studentName);
    const matched = allStudents.find(
      (s) =>
        s.name.trim().toLowerCase() === item.studentName.trim().toLowerCase() &&
        (!item.className || s.className === item.className)
    );
    setSelectedStudentId(matched ? matched.id : item.studentName ? LEGACY_STUDENT_VALUE : '');
    setCaseNote(item.caseNote);
    document.getElementById('main-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = (item: StudentCase) => {
    setConfirmState({
      open: true,
      title: 'Hapus Catatan Kasus Siswa',
      message: (
        <>
          Anda yakin ingin menghapus catatan kasus nomor <strong>{item.caseNumber}</strong> atas nama{' '}
          <strong>{item.studentName}</strong>?
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus',
          variant: 'danger',
          onClick: async () => {
            try {
              await deleteStudentCaseInFirestore(item.id);
              if (editingId === item.id) {
                resetForm(cases.filter((c) => c.id !== item.id));
              }
              showToast('Catatan kasus siswa berhasil dihapus.', 'info');
            } catch (err) {
              showToast(
                err instanceof Error ? `Gagal menghapus catatan kasus: ${err.message}` : 'Gagal menghapus catatan kasus.',
                'error'
              );
            }
          },
        },
      ],
    });
  };

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases.filter((c) => {
      if (filterClass !== 'ALL' && c.className !== filterClass) {
        return false;
      }
      if (!q) return true;
      return (
        c.caseNumber.toLowerCase().includes(q) ||
        c.studentName.toLowerCase().includes(q) ||
        c.caseNote.toLowerCase().includes(q) ||
        c.caseDate.toLowerCase().includes(q) ||
        c.className.toLowerCase().includes(q) ||
        (c.dutyTeacher || c.reporterName || '').toLowerCase().includes(q)
      );
    });
  }, [cases, searchQuery, filterClass]);

  const handleExportExcel = () => {
    if (filteredCases.length === 0) {
      showToast('Belum ada data Buku Kasus Siswa untuk diekspor.', 'info');
      return;
    }

    const aoa: Array<Array<string | number>> = [
      ['BUKU KASUS SISWA'],
      [settings.schoolName],
      [`Tahun Pelajaran ${settings.academicYear} · Semester ${settings.semester}`],
      [],
      [
        'Nomor',
        'Tanggal',
        'Nama Siswa',
        'L/P',
        'Kelas',
        'NIS / NISN',
        'Orang Tua (Ayah / Ibu)',
        'Catatan Kasus Siswa',
        'Guru Piket / Penanggung Jawab',
      ],
      ...filteredCases.map((item) => {
        const matched = findMatchedStudent(item.studentName, item.className);
        const ext = matched ? model8355ByStudent[matched.id] : undefined;
        const parentLabel =
          [ext?.fatherName, ext?.motherName].filter(Boolean).join(' / ') ||
          ext?.parentName ||
          '-';
        const nisLabel = matched
          ? [matched.nis !== '-' ? matched.nis : '', matched.nisn !== '-' ? matched.nisn : '']
              .filter(Boolean)
              .join(' / ') || '-'
          : '-';
        return [
          item.caseNumber,
          formatIndonesianDate(item.caseDate),
          item.studentName,
          ext?.gender || '-',
          item.className || '-',
          nisLabel,
          parentLabel,
          item.caseNote,
          item.dutyTeacher || item.reporterName || '-',
        ];
      }),
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 12 },
      { wch: 20 },
      { wch: 28 },
      { wch: 6 },
      { wch: 14 },
      { wch: 22 },
      { wch: 28 },
      { wch: 52 },
      { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Buku Kasus Siswa');
    XLSX.writeFile(wb, `Buku_Kasus_Siswa_${getLocalDateISO()}.xlsx`);
    showToast('File Excel Buku Kasus Siswa berhasil diunduh.', 'success');
  };

  const hasConfiguredTeachers =
    schoolTeacherChoices.directoryTeachers.length > 0 ||
    Boolean(schoolTeacherChoices.principalName);

  return (
    <section className="space-y-6">
      {/* Print-Only Official School Header */}
      <div className="print-only mb-4 border-b-2 border-slate-900 pb-3">
        <div className="flex items-center gap-4">
          <img src={getSchoolLogoSrc(settings)} alt="Logo Sekolah" className="h-14 w-14 object-contain" />
          <div className="flex-1 text-center">
            <h2 className="text-base font-bold uppercase tracking-wide text-slate-900">
              {settings.schoolName}
            </h2>
            <p className="text-xs text-slate-700">{settings.schoolAddress}</p>
            <h3 className="mt-1 text-sm font-bold uppercase text-slate-900">
              BUKU KASUS SISWA
            </h3>
            <p className="text-xs text-slate-700">
              {filterClass === 'ALL' ? 'Semua Kelas' : filterClass} · Tahun Pelajaran {settings.academicYear} · Semester {settings.semester}
            </p>
          </div>
        </div>
      </div>

      {/* Header Card */}
      <div className="no-print overflow-hidden rounded-2xl border border-rose-700/20 bg-[linear-gradient(132deg,#1E293B_0%,#6D1D3A_55%,#B45309_100%)] p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-amber-100">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white sm:text-lg">Buku Kasus Siswa</h2>
              <p className="mt-0.5 text-xs text-rose-100/90">
                {settings.schoolName} · Pencatatan pembinaan dan kasus siswa memuat Nomor, Tanggal, Nama Siswa per kelas, Catatan Kasus, serta Guru Piket / Penanggung Jawab.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-emerald-300/40 bg-emerald-500/85 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-600"
            >
              <FileDown className="h-4 w-4" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                printDocument({
                  title: `Buku_Kasus_Siswa_${filterClass === 'ALL' ? 'Semua_Kelas' : filterClass}`,
                  orientation: 'landscape',
                })
              }
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-white px-3.5 text-xs font-semibold text-rose-950 shadow-xs transition-colors hover:bg-rose-50"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak</span>
            </button>
          </div>
        </div>
      </div>

      {/* Form Input Buku Kasus Siswa */}
      <form
        onSubmit={handleSubmit}
        className="no-print rounded-2xl border border-rose-200/80 bg-[linear-gradient(180deg,#FFF8F6_0%,#FFFFFF_35%)] p-5 shadow-xs sm:p-6"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-rose-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-100 text-rose-800">
              <Plus className="h-4 w-4" />
            </div>
            <h3 className="text-sm font-bold text-rose-950">
              {editingId ? 'Edit Catatan Kasus Siswa' : 'Tambah Catatan Kasus Siswa'}
            </h3>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={() => resetForm(cases)}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 text-xs font-medium text-rose-800 hover:bg-rose-50"
            >
              <X className="h-3.5 w-3.5" />
              <span>Batal Edit</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          {/* Baris 1: Nomor, Tanggal, Guru Piket / Penanggung Jawab */}
          <div className="sm:col-span-3">
            <label htmlFor="case-number" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Nomor
            </label>
            <input
              id="case-number"
              type="text"
              required
              maxLength={40}
              value={caseNumber}
              onChange={(e) => {
                setCaseNumber(e.target.value);
                setIsCaseNumberDirty(true);
              }}
              placeholder="Contoh: 001 atau BK-001"
              className="h-10 w-full rounded-lg border border-rose-200/90 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-700/15"
            />
          </div>

          <div className="sm:col-span-4">
            <label htmlFor="case-date" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Tanggal
            </label>
            <input
              id="case-date"
              type="date"
              required
              value={caseDate}
              onChange={(e) => setCaseDate(e.target.value)}
              className="h-10 w-full rounded-lg border border-rose-200/90 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-700/15"
            />
          </div>

          <div className="sm:col-span-5">
            <label
              htmlFor="case-duty-teacher"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Guru Piket / Penanggung Jawab
            </label>
            <select
              id="case-duty-teacher"
              required={dutyTeacherSelect !== MANUAL_TEACHER_VALUE}
              value={dutyTeacherSelect}
              onChange={(e) => handleDutyTeacherSelectChange(e.target.value)}
              className="h-10 w-full rounded-lg border border-rose-200/90 bg-white px-3 text-sm text-slate-900 focus:border-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-700/15"
            >
              <option value="">
                {hasConfiguredTeachers
                  ? '-- Pilih Guru / Tendik --'
                  : '-- Belum ada data di Data Master → PTK --'}
              </option>
              {schoolTeacherChoices.directoryTeachers.length > 0 && (
                <optgroup label="Daftar Guru &amp; Tendik (Data Master PTK)">
                  {schoolTeacherChoices.directoryTeachers.map((t) => (
                    <option key={t.id} value={t.name}>
                      {t.name}
                      {t.position ? ` · ${t.position}` : ''}
                      {t.assignedClass ? ` (${t.assignedClass})` : ''}
                    </option>
                  ))}
                </optgroup>
              )}
              {schoolTeacherChoices.principalName && (
                <optgroup label="Kepala Sekolah">
                  <option value={schoolTeacherChoices.principalName}>
                    {schoolTeacherChoices.principalName} (Kepala Sekolah)
                  </option>
                </optgroup>
              )}
              <option value={MANUAL_TEACHER_VALUE}>+ Ketik Nama Guru Lainnya (Manual)</option>
            </select>

            {dutyTeacherSelect === MANUAL_TEACHER_VALUE && (
              <input
                type="text"
                required
                maxLength={120}
                value={dutyTeacherManual}
                onChange={(e) => setDutyTeacherManual(e.target.value)}
                placeholder="Ketik nama Guru Piket / Penanggung Jawab"
                aria-label="Ketik nama Guru Piket atau Penanggung Jawab secara manual"
                className="mt-2 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
              />
            )}
          </div>

          {/* Baris 2: Pilihan Kelas & Pilihan Nama Siswa Per Kelas */}
          <div className="sm:col-span-5">
            <label htmlFor="case-class" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Pilih Kelas (Menampilkan Siswa Per Kelas)
            </label>
            <select
              id="case-class"
              value={className}
              onChange={(e) => handleClassFilterChange(e.target.value as ClassName | '')}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
            >
              <option value="">-- Semua Kelas ({allStudents.length} siswa) --</option>
              {classList.map((cls) => {
                const count = (studentsByClassMap[cls] || []).length;
                return (
                  <option key={cls} value={cls}>
                    {cls} ({count} siswa)
                  </option>
                );
              })}
            </select>
          </div>

          <div className="sm:col-span-7">
            <label
              htmlFor="case-class-student"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              {className
                ? `Nama Siswa — ${className} (${studentsInSelectedClass.length} siswa)`
                : 'Nama Siswa (Per Kelas)'}
            </label>
            <select
              id="case-class-student"
              required
              value={selectedStudentId}
              onChange={(e) => handleSelectStudentFromClass(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
            >
              <option value="">
                {className
                  ? studentsInSelectedClass.length > 0
                    ? `-- Pilih nama siswa di ${className} --`
                    : `-- Belum ada siswa terdaftar di ${className} --`
                  : '-- Pilih kelas atau pilih nama siswa per kelas --'}
              </option>
              {selectedStudentId === LEGACY_STUDENT_VALUE && studentName && (
                <option value={LEGACY_STUDENT_VALUE}>
                  {studentName} (Data Tersimpan)
                </option>
              )}
              {className
                ? studentsInSelectedClass.map((stu, idx) => {
                    const g = model8355ByStudent[stu.id]?.gender;
                    return (
                      <option key={stu.id} value={stu.id}>
                        {idx + 1}. {stu.name}
                        {g ? ` · ${g}` : ''}
                        {stu.nis && stu.nis !== '-' ? ` · NIS ${stu.nis}` : ''}
                      </option>
                    );
                  })
                : classList.map((cls) => {
                    const list = studentsByClassMap[cls] || [];
                    if (list.length === 0) return null;
                    return (
                      <optgroup key={cls} label={`${cls} (${list.length} siswa)`}>
                        {list.map((stu, idx) => {
                          const g = model8355ByStudent[stu.id]?.gender;
                          return (
                            <option key={stu.id} value={stu.id}>
                              {idx + 1}. {stu.name}
                              {g ? ` · ${g}` : ''}
                              {stu.nis && stu.nis !== '-' ? ` · NIS ${stu.nis}` : ''}
                            </option>
                          );
                        })}
                      </optgroup>
                    );
                  })}
            </select>
          </div>

          {selectedStudent && (
            <div className="sm:col-span-12 rounded-xl border border-amber-200/80 bg-amber-50/55 px-4 py-3 text-xs text-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/70 pb-2">
                <span className="font-semibold text-amber-950">
                  Identitas Siswa (Data Model 8355) — {selectedStudent.name}
                </span>
                <span className="font-mono tabular-nums text-amber-900">
                  {selectedStudent.className}
                  {selectedStudent8355?.gender
                    ? ` · ${selectedStudent8355.gender === 'L' ? 'Laki-laki' : 'Perempuan'}`
                    : ''}
                  {selectedStudent.nis && selectedStudent.nis !== '-' ? ` · NIS ${selectedStudent.nis}` : ''}
                  {selectedStudent.nisn && selectedStudent.nisn !== '-' ? ` · NISN ${selectedStudent.nisn}` : ''}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <span className="text-slate-500">TTL &amp; Umur: </span>
                  <span className="font-medium text-slate-800">
                    {[selectedStudent8355?.birthPlace, selectedStudent8355?.birthDate]
                      .filter(Boolean)
                      .join(', ') || '-'}
                    {selectedStudentAge ? ` (${selectedStudentAge.shortLabel})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">NIK: </span>
                  <span className="font-mono tabular-nums font-medium text-slate-800">
                    {selectedStudent8355?.nik || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Orang Tua (Ayah / Ibu): </span>
                  <span className="font-medium text-slate-800">
                    {[selectedStudent8355?.fatherName, selectedStudent8355?.motherName]
                      .filter(Boolean)
                      .join(' / ') ||
                      selectedStudent8355?.parentName ||
                      '-'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Alamat: </span>
                  <span className="font-medium text-slate-800">
                    {selectedStudent8355?.address || '-'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Baris 3: Catatan Kasus Siswa */}
          <div className="sm:col-span-12">
            <label htmlFor="case-note" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Catatan Kasus Siswa
            </label>
            <textarea
              id="case-note"
              rows={3}
              required
              maxLength={2000}
              value={caseNote}
              onChange={(e) => setCaseNote(e.target.value)}
              placeholder="Tuliskan kronologi, catatan perilaku/kedisiplinan, serta tindak lanjut pembinaan siswa..."
              className="w-full rounded-lg border border-rose-200/90 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-700/15"
            />
          </div>
        </div>

        <div className="mt-4 flex justify-end border-t border-rose-100 pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-rose-800 px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-rose-900 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>
              {saving
                ? 'Menyimpan...'
                : editingId
                ? 'Simpan Perubahan Kasus'
                : 'Simpan Catatan Kasus'}
            </span>
          </button>
        </div>
      </form>

      {/* Filter & Search Toolbar */}
      <div className="no-print flex flex-col gap-3 rounded-2xl border border-rose-200/75 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-rose-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nomor, nama siswa, guru piket, atau catatan..."
              className="h-10 w-full rounded-lg border border-rose-200/80 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-700/15 sm:w-80"
            />
          </div>

          <select
            aria-label="Filter berdasarkan kelas"
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="h-10 rounded-lg border border-rose-200/80 bg-white px-3 text-sm text-slate-800 focus:border-rose-700 focus:outline-none"
          >
            <option value="ALL">Semua Kelas</option>
            {classList.map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
          </select>
        </div>

        <p className="font-mono text-xs font-medium tabular-nums text-rose-900">
          Menampilkan {filteredCases.length} dari {cases.length} catatan kasus
        </p>
      </div>

      {/* Table Daftar Buku Kasus Siswa */}
      <div className="print-card overflow-hidden rounded-xl border border-slate-200 bg-white">
        {cases.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <BookOpen className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-slate-900">
              Belum ada catatan pada Buku Kasus Siswa
            </h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              Gunakan formulir di atas untuk mencatat Nomor, Tanggal, Nama Siswa, Catatan Kasus Siswa, dan Guru Piket / Penanggung Jawab.
            </p>
          </div>
        ) : (
          <div className="print-table-wrap overflow-x-auto">
            <table className="print-table w-full min-w-[820px] border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-700">
                <tr>
                  <th className="w-24 px-4 py-3">Nomor</th>
                  <th className="w-44 px-4 py-3">Tanggal</th>
                  <th className="w-52 px-4 py-3">Nama Siswa</th>
                  <th className="px-4 py-3">Catatan Kasus Siswa</th>
                  <th className="w-48 px-4 py-3">Guru Piket / Penanggung Jawab</th>
                  <th className="no-print w-36 px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCases.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                      Tidak ada catatan kasus yang sesuai dengan pencarian atau filter.
                    </td>
                  </tr>
                ) : (
                  filteredCases.map((item) => {
                    const matched = findMatchedStudent(item.studentName, item.className);
                    const ext = matched ? model8355ByStudent[matched.id] : undefined;
                    const subParts = [
                      item.className,
                      ext?.gender ? (ext.gender === 'L' ? 'L' : 'P') : '',
                      matched?.nis && matched.nis !== '-' ? `NIS ${matched.nis}` : '',
                    ].filter(Boolean);
                    const parentText =
                      [ext?.fatherName, ext?.motherName].filter(Boolean).join(' / ') ||
                      ext?.parentName ||
                      '';
                    return (
                      <tr key={item.id} className="align-top hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums text-navy-900">
                          {item.caseNumber}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-xs font-medium text-slate-700">
                          {formatIndonesianDateWithDay(item.caseDate)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{item.studentName}</p>
                          {subParts.length > 0 && (
                            <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
                              {subParts.join(' · ')}
                            </p>
                          )}
                          {parentText && (
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              Ortu: {parentText}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                          {item.caseNote}
                        </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800">
                        {item.dutyTeacher || item.reporterName || '-'}
                      </td>
                      <td className="no-print px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(item)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Print-Only Signature Footer */}
      <div className="print-only signature-block mt-8 flex justify-end">
        <div className="w-64 text-center text-xs text-slate-900">
          <p>
            {settings.city}, {formatIndonesianDate(getLocalDateISO())}
          </p>
          <p className="mt-0.5 font-semibold">Kepala Sekolah,</p>
          <PrincipalSignatureImage settings={settings} align="center" />
          <p className="font-bold underline">{settings.principalName || '_________________________'}</p>
          <p>NIP. {settings.principalNip || '-'}</p>
        </div>
      </div>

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
