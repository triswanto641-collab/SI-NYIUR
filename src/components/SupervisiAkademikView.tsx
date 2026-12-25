import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Lock,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  createAcademicSupervisionInFirestore,
  deleteAcademicSupervisionInFirestore,
  updateAcademicSupervisionInFirestore,
} from '../services/firestoreService';
import {
  computeSupervisionSummary,
  formatIndonesianDate,
  getLocalDateISO,
  SUPERVISION_INDICATOR_COUNT,
  SUPERVISION_MAX_TOTAL_SCORE,
  SUPERVISION_SCORE_GUIDE,
  SUPERVISION_SECTIONS,
  type AcademicSupervisionItem,
  type ClassName,
  type SchoolSettings,
  type SupervisionPredicate,
  type TeacherAccountItem,
  type TeacherItem,
} from '../types';
import { formatAppErrorMessage } from '../utils/errorFormatter';
import { ConfirmModal } from './ConfirmModal';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { usePrint } from './PrintProvider';
import { useToast } from './Toast';

interface SupervisiAkademikViewProps {
  supervisions: AcademicSupervisionItem[];
  settings: SchoolSettings;
  teachersList: TeacherItem[];
  teacherAccounts?: TeacherAccountItem[];
  availableClasses: ClassName[];
  canEdit: boolean;
  supervisorDisplayName: string;
  viewerTeacherName?: string;
  viewerTeacherEmail?: string;
  uid: string;
}

type SupervisionSubTab = 'recap' | 'instrument';

interface SupervisionDraft {
  id: string | null;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  teacherName: string;
  teacherNip: string;
  classAndSubject: string;
  supervisionDate: string;
  topicMaterial: string;
  scores: number[];
  notes: string[];
  rtlStrengths: string[];
  rtlImprovements: string[];
  rtlFollowUps: string[];
  mainFollowUp: string;
  principalName: string;
  principalNip: string;
}

const INDONESIAN_WEEKDAYS = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

function formatDayAndIndonesianDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '-';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dayName = INDONESIAN_WEEKDAYS[dt.getDay()] || '';
  return `${dayName}, ${formatIndonesianDate(isoDate)}`;
}

function getPredicateBadgeClass(predicate: SupervisionPredicate): string {
  switch (predicate) {
    case 'Sangat Baik (A)':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'Baik (B)':
      return 'border-sky-200 bg-sky-50 text-sky-800';
    case 'Cukup (C)':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'Perlu Pembinaan (D)':
      return 'border-rose-200 bg-rose-50 text-rose-800';
    default:
      return 'border-slate-200 bg-slate-50 text-slate-600';
  }
}

function createEmptyDraft(settings: SchoolSettings): SupervisionDraft {
  return {
    id: null,
    academicYear: settings.academicYear || '2026/2027',
    semester: settings.semester === 'Genap' ? 'Genap' : 'Ganjil',
    teacherName: '',
    teacherNip: '',
    classAndSubject: '',
    supervisionDate: getLocalDateISO(),
    topicMaterial: '',
    scores: Array(SUPERVISION_INDICATOR_COUNT).fill(0),
    notes: Array(SUPERVISION_INDICATOR_COUNT).fill(''),
    rtlStrengths: ['', '', ''],
    rtlImprovements: ['', '', ''],
    rtlFollowUps: ['', '', ''],
    mainFollowUp: '',
    principalName: settings.principalName || '',
    principalNip: settings.principalNip || '',
  };
}

function itemToDraft(item: AcademicSupervisionItem, settings: SchoolSettings): SupervisionDraft {
  return {
    id: item.id,
    academicYear: item.academicYear || settings.academicYear,
    semester: item.semester === 'Genap' ? 'Genap' : 'Ganjil',
    teacherName: item.teacherName || '',
    teacherNip: item.teacherNip || '',
    classAndSubject: item.classAndSubject || '',
    supervisionDate: item.supervisionDate || getLocalDateISO(),
    topicMaterial: item.topicMaterial || '',
    scores: Array.from({ length: SUPERVISION_INDICATOR_COUNT }, (_, i) => {
      const s = Number(item.scores?.[i]) || 0;
      return s >= 1 && s <= 4 ? s : 0;
    }),
    notes: Array.from({ length: SUPERVISION_INDICATOR_COUNT }, (_, i) => item.notes?.[i] || ''),
    rtlStrengths: [
      item.rtlStrengths?.[0] || '',
      item.rtlStrengths?.[1] || '',
      item.rtlStrengths?.[2] || '',
    ],
    rtlImprovements: [
      item.rtlImprovements?.[0] || '',
      item.rtlImprovements?.[1] || '',
      item.rtlImprovements?.[2] || '',
    ],
    rtlFollowUps: [
      item.rtlFollowUps?.[0] || '',
      item.rtlFollowUps?.[1] || '',
      item.rtlFollowUps?.[2] || '',
    ],
    mainFollowUp: item.mainFollowUp || '',
    principalName: item.principalName || settings.principalName || '',
    principalNip: item.principalNip || settings.principalNip || '',
  };
}

function normalizeTeacherLookupName(val: string | undefined | null): string {
  return String(val ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function hasSupervisionDraftChanged(
  existing: AcademicSupervisionItem,
  draft: SupervisionDraft,
  settings: SchoolSettings,
  resolvedTeacherEmail: string
): boolean {
  const nextAcademicYear = draft.academicYear.trim() || settings.academicYear;
  const nextPrincipalName = draft.principalName.trim() || settings.principalName || '';
  const nextPrincipalNip = draft.principalNip.trim() || settings.principalNip || '';
  const nextDate = draft.supervisionDate || getLocalDateISO();

  if (
    (existing.academicYear || '') !== nextAcademicYear ||
    existing.semester !== draft.semester ||
    (existing.teacherName || '') !== draft.teacherName.trim() ||
    (existing.teacherEmail || '').trim().toLowerCase() !== resolvedTeacherEmail ||
    (existing.teacherNip || '') !== draft.teacherNip.trim() ||
    (existing.classAndSubject || '') !== draft.classAndSubject.trim() ||
    (existing.supervisionDate || '') !== nextDate ||
    (existing.topicMaterial || '') !== draft.topicMaterial.trim() ||
    (existing.mainFollowUp || '') !== draft.mainFollowUp.trim() ||
    (existing.principalName || '') !== nextPrincipalName ||
    (existing.principalNip || '') !== nextPrincipalNip
  ) {
    return true;
  }

  for (let i = 0; i < SUPERVISION_INDICATOR_COUNT; i++) {
    const existingScore = Number(existing.scores?.[i]) || 0;
    const normalizedExistingScore = existingScore >= 1 && existingScore <= 4 ? existingScore : 0;
    const draftScore = Number(draft.scores[i]) || 0;
    if (normalizedExistingScore !== draftScore) return true;
    if ((existing.notes?.[i] || '') !== (draft.notes[i] || '').trim()) return true;
  }

  for (let i = 0; i < 3; i++) {
    if ((existing.rtlStrengths?.[i] || '') !== (draft.rtlStrengths[i] || '').trim()) return true;
    if ((existing.rtlImprovements?.[i] || '') !== (draft.rtlImprovements[i] || '').trim()) {
      return true;
    }
    if ((existing.rtlFollowUps?.[i] || '') !== (draft.rtlFollowUps[i] || '').trim()) return true;
  }

  return false;
}

export const SupervisiAkademikView: React.FC<SupervisiAkademikViewProps> = React.memo(({
  supervisions,
  settings,
  teachersList,
  teacherAccounts = [],
  availableClasses,
  canEdit,
  supervisorDisplayName,
  viewerTeacherName = '',
  viewerTeacherEmail = '',
  uid,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();

  const [subTab, setSubTab] = useState<SupervisionSubTab>('recap');
  const [filterYear, setFilterYear] = useState<string>('ALL');
  const [filterSemester, setFilterSemester] = useState<'ALL' | 'Ganjil' | 'Genap'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [draft, setDraft] = useState<SupervisionDraft>(() => createEmptyDraft(settings));
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AcademicSupervisionItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!canEdit && subTab !== 'recap') {
      setSubTab('recap');
    }
  }, [canEdit, subTab]);

  const visibleSupervisions = useMemo(() => {
    if (canEdit) return supervisions;
    const cleanViewerEmail = viewerTeacherEmail.trim().toLowerCase();
    const cleanViewerName = normalizeTeacherLookupName(viewerTeacherName);
    return supervisions.filter((item) => {
      const itemEmail = (item.teacherEmail || '').trim().toLowerCase();
      if (cleanViewerEmail && itemEmail && itemEmail === cleanViewerEmail) {
        return true;
      }
      const itemName = normalizeTeacherLookupName(item.teacherName);
      return Boolean(cleanViewerName && itemName && itemName === cleanViewerName);
    });
  }, [canEdit, supervisions, viewerTeacherEmail, viewerTeacherName]);

  const yearOptions = useMemo(() => {
    const set = new Set<string>();
    if (settings.academicYear) set.add(settings.academicYear);
    visibleSupervisions.forEach((s) => {
      if (s.academicYear) set.add(s.academicYear);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a, 'id'));
  }, [settings.academicYear, visibleSupervisions]);

  const filteredSupervisions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleSupervisions.filter((item) => {
      if (filterYear !== 'ALL' && item.academicYear !== filterYear) return false;
      if (filterSemester !== 'ALL' && item.semester !== filterSemester) return false;
      if (!q) return true;
      return (
        item.teacherName.toLowerCase().includes(q) ||
        item.teacherNip.toLowerCase().includes(q) ||
        item.classAndSubject.toLowerCase().includes(q) ||
        item.topicMaterial.toLowerCase().includes(q) ||
        item.predicate.toLowerCase().includes(q)
      );
    });
  }, [visibleSupervisions, filterYear, filterSemester, searchQuery]);

  const recapAggregates = useMemo(() => {
    if (filteredSupervisions.length === 0) {
      return {
        count: 0,
        avgTotalScore: 0,
        avgFinalScore: 0,
        predicates: { a: 0, b: 0, c: 0, d: 0 },
      };
    }
    let sumTotal = 0;
    let sumFinal = 0;
    const predicates = { a: 0, b: 0, c: 0, d: 0 };
    filteredSupervisions.forEach((item) => {
      sumTotal += item.totalScore;
      sumFinal += item.finalScore;
      if (item.predicate === 'Sangat Baik (A)') predicates.a++;
      else if (item.predicate === 'Baik (B)') predicates.b++;
      else if (item.predicate === 'Cukup (C)') predicates.c++;
      else if (item.predicate === 'Perlu Pembinaan (D)') predicates.d++;
    });
    const count = filteredSupervisions.length;
    return {
      count,
      avgTotalScore: Math.round((sumTotal / count) * 10) / 10,
      avgFinalScore: Math.round((sumFinal / count) * 10) / 10,
      predicates,
    };
  }, [filteredSupervisions]);

  const draftSummary = useMemo(() => computeSupervisionSummary(draft.scores), [draft.scores]);

  const activeTeachersSorted = useMemo(() => {
    return [...teachersList]
      .filter((t) => t.isActive)
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [teachersList]);

  const handleOpenNewInstrument = () => {
    setDraft(createEmptyDraft(settings));
    setSubTab('instrument');
  };

  const handleOpenExistingInstrument = (item: AcademicSupervisionItem) => {
    setDraft(itemToDraft(item, settings));
    setSubTab('instrument');
  };

  const handlePrintRecap = () => {
    setSubTab('recap');
    window.setTimeout(() => {
      printDocument({
        title: `Rekapitulasi_Supervisi_Akademik_${settings.academicYear.replace(/\//g, '-')}`,
        orientation: 'landscape',
        paperSize: 'A4',
      });
    }, 60);
  };

  const handlePrintInstrument = (item?: AcademicSupervisionItem) => {
    if (item) {
      setDraft(itemToDraft(item, settings));
    }
    const targetTeacher = item ? item.teacherName : draft.teacherName || 'Guru';
    setSubTab('instrument');
    window.setTimeout(() => {
      printDocument({
        title: `Instrumen_Supervisi_${targetTeacher.replace(/\s+/g, '_')}`,
        orientation: 'portrait',
        paperSize: 'A4',
      });
    }, 80);
  };

  const handleSelectTeacherFromDirectory = (teacherId: string) => {
    const found = activeTeachersSorted.find((t) => t.id === teacherId);
    if (!found) return;
    const classPart = found.assignedClass ? found.assignedClass : availableClasses[0] || '';
    const subjectPart = found.subject || 'Guru Kelas';
    const combinedClassSubject =
      classPart && subjectPart
        ? `${classPart} / ${subjectPart}`
        : classPart || subjectPart || '';
    setDraft((prev) => ({
      ...prev,
      teacherName: found.name,
      teacherNip: found.nip || prev.teacherNip,
      classAndSubject: combinedClassSubject || prev.classAndSubject,
    }));
  };

  const handleSetScore = (indicatorIdx: number, scoreValue: number) => {
    if (!canEdit) return;
    setDraft((prev) => {
      const nextScores = [...prev.scores];
      nextScores[indicatorIdx] = nextScores[indicatorIdx] === scoreValue ? 0 : scoreValue;
      return { ...prev, scores: nextScores };
    });
  };

  const handleSetNote = (indicatorIdx: number, value: string) => {
    if (!canEdit) return;
    setDraft((prev) => {
      const nextNotes = [...prev.notes];
      nextNotes[indicatorIdx] = value.slice(0, 300);
      return { ...prev, notes: nextNotes };
    });
  };

  const handleResetScores = () => {
    if (!canEdit) return;
    setDraft((prev) => ({
      ...prev,
      scores: Array(SUPERVISION_INDICATOR_COUNT).fill(0),
    }));
  };

  const handleRtlChange = (
    field: 'rtlStrengths' | 'rtlImprovements' | 'rtlFollowUps',
    rowIdx: number,
    value: string
  ) => {
    if (!canEdit) return;
    setDraft((prev) => {
      const nextArr = [...prev[field]];
      nextArr[rowIdx] = value.slice(0, 250);
      return { ...prev, [field]: nextArr };
    });
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;

    const cleanTeacher = draft.teacherName.trim();
    const cleanClassSubject = draft.classAndSubject.trim();
    if (!cleanTeacher) {
      showToast('Nama Guru yang disupervisi wajib diisi.', 'error');
      return;
    }
    if (!cleanClassSubject) {
      showToast('Kelas / Mapel wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const existingItem = draft.id
        ? supervisions.find((s) => s.id === draft.id)
        : undefined;
      const targetNameNorm = normalizeTeacherLookupName(cleanTeacher);
      const matchedAccount =
        teacherAccounts.find(
          (a) =>
            a.isActive &&
            a.role === 'user' &&
            normalizeTeacherLookupName(a.teacherName) === targetNameNorm
        ) ||
        teacherAccounts.find(
          (a) => a.isActive && normalizeTeacherLookupName(a.teacherName) === targetNameNorm
        ) ||
        teacherAccounts.find(
          (a) => normalizeTeacherLookupName(a.teacherName) === targetNameNorm
        );
      const resolvedTeacherEmail = (
        matchedAccount?.email ||
        existingItem?.teacherEmail ||
        ''
      )
        .trim()
        .toLowerCase();

      const payload = {
        academicYear: draft.academicYear.trim() || settings.academicYear,
        semester: draft.semester,
        teacherName: cleanTeacher,
        teacherEmail: resolvedTeacherEmail,
        teacherNip: draft.teacherNip.trim(),
        classAndSubject: cleanClassSubject,
        supervisionDate: draft.supervisionDate || getLocalDateISO(),
        topicMaterial: draft.topicMaterial.trim(),
        scores: draft.scores,
        notes: draft.notes,
        rtlStrengths: draft.rtlStrengths,
        rtlImprovements: draft.rtlImprovements,
        rtlFollowUps: draft.rtlFollowUps,
        mainFollowUp: draft.mainFollowUp.trim(),
        principalName: draft.principalName.trim() || settings.principalName || '',
        principalNip: draft.principalNip.trim() || settings.principalNip || '',
        supervisorName: supervisorDisplayName || 'Kepala Sekolah',
        uid,
      };

      if (draft.id) {
        if (
          existingItem &&
          !hasSupervisionDraftChanged(existingItem, draft, settings, resolvedTeacherEmail)
        ) {
          showToast('Tidak ada perubahan baru pada instrumen supervisi.', 'info');
          setSaving(false);
          return;
        }
        await updateAcademicSupervisionInFirestore({
          supervisionId: draft.id,
          ...payload,
        });
        showToast(`Instrumen supervisi ${cleanTeacher} berhasil diperbarui.`, 'success');
      } else {
        const newId = await createAcademicSupervisionInFirestore(payload);
        setDraft((prev) => ({ ...prev, id: newId }));
        showToast(`Instrumen supervisi ${cleanTeacher} berhasil disimpan.`, 'success');
      }
    } catch (err) {
      showToast(
        formatAppErrorMessage(err, 'Gagal menyimpan instrumen supervisi.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (target: AcademicSupervisionItem | null) => {
    if (!target || !canEdit || deleting) return;
    setDeleting(true);
    try {
      await deleteAcademicSupervisionInFirestore(target.id);
      if (draft.id === target.id) {
        setDraft(createEmptyDraft(settings));
      }
      showToast(`Data supervisi "${target.teacherName}" dihapus.`, 'success');
      setDeleteTarget(null);
    } catch (err) {
      showToast(
        formatAppErrorMessage(err, 'Gagal menghapus data supervisi.'),
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleExportRecapExcel = () => {
    if (filteredSupervisions.length === 0) {
      showToast('Belum ada data supervisi pada filter yang dipilih.', 'info');
      return;
    }

    const headerYear =
      filterYear !== 'ALL' ? filterYear : settings.academicYear || '2026/2027';
    const headerSem =
      filterSemester !== 'ALL' ? filterSemester : settings.semester || 'Ganjil / Genap';

    const rows: Array<Array<string | number>> = [
      ['PROGRAM & REKAPITULASI HASIL SUPERVISI AKADEMIK GURU'],
      [`${settings.schoolName} | Tahun Ajaran: ${headerYear} | Semester: ${headerSem}`],
      [],
      [
        'No',
        'Nama Guru',
        'NIP / NUPTK',
        'Kelas / Mapel',
        'Jadwal Supervisi',
        'Total Skor (Maks 60)',
        'Nilai Akhir',
        'Predikat',
        'Tindak Lanjut Utama',
      ],
    ];

    filteredSupervisions.forEach((item, idx) => {
      rows.push([
        idx + 1,
        item.teacherName,
        item.teacherNip || '-',
        item.classAndSubject,
        formatIndonesianDate(item.supervisionDate),
        item.totalScore,
        item.finalScore,
        item.predicate,
        item.mainFollowUp || item.rtlFollowUps.find((x) => x.trim().length > 0) || '-',
      ]);
    });

    rows.push([
      '',
      '',
      '',
      '',
      'RATA-RATA CAPAIAN GURU',
      recapAggregates.avgTotalScore,
      recapAggregates.avgFinalScore,
      '',
      '',
    ]);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 28 },
      { wch: 22 },
      { wch: 24 },
      { wch: 20 },
      { wch: 18 },
      { wch: 12 },
      { wch: 20 },
      { wch: 36 },
    ];
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 8 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 8 } },
      {
        s: { r: rows.length - 1, c: 0 },
        e: { r: rows.length - 1, c: 4 },
      },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Supervisi');
    XLSX.writeFile(
      wb,
      `Rekap_Supervisi_Akademik_${headerYear.replace(/\//g, '-')}.xlsx`
    );
    showToast('File Excel rekapitulasi supervisi berhasil diunduh.', 'success');
  };

  const displayAcademicYear =
    filterYear !== 'ALL' ? filterYear : settings.academicYear || '2026/2027';
  const displaySemester =
    filterSemester !== 'ALL' ? filterSemester : settings.semester || 'Ganjil / Genap';

  return (
    <section className="space-y-5">
      {/* Screen Header & Navigation Tabs (Hidden when printing) */}
      <div className="no-print overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="border-b border-navy-800/15 bg-[linear-gradient(128deg,#091A31_0%,#0F294A_50%,#155E8E_100%)] px-5 py-4 text-white sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-teal-200">
                <ClipboardCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold tracking-tight sm:text-lg">
                  Supervisi Akademik Kepala Sekolah
                </h2>
                <p className="mt-0.5 text-xs text-sky-100/85">
                  Instrumen penilaian pra-observasi, observasi kelas, asesmen, refleksi, dan rekapitulasi hasil supervisi guru yang diisi mandiri oleh Kepala Sekolah, Operator Sekolah, atau Admin Utama / Inisiator.
                </p>
              </div>
            </div>

            {!canEdit && (
              <div className="inline-flex items-center gap-1.5 self-start rounded-lg border border-amber-300/40 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-100">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Mode Guru · Program &amp; Rekapitulasi ({viewerTeacherName || 'Akun Terdaftar'})
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Sub-tab switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 px-5 py-3 sm:px-6">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setSubTab('recap')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                subTab === 'recap'
                  ? 'bg-navy-900 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Program &amp; Rekapitulasi ({visibleSupervisions.length})</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setSubTab('instrument')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  subTab === 'instrument'
                    ? 'bg-navy-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
                }`}
              >
                <ClipboardCheck className="h-4 w-4" />
                <span>
                  {draft.id
                    ? `Instrumen: ${draft.teacherName || 'Terpilih'}`
                    : 'Instrumen Penilaian'}
                </span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subTab === 'recap' ? (
              <>
                <button
                  type="button"
                  onClick={handleExportRecapExcel}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintRecap}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Cetak / PDF Rekap</span>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleOpenNewInstrument}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-navy-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah Supervisi</span>
                  </button>
                )}
              </>
            ) : (
              <>
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleOpenNewInstrument}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Buat Baru</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handlePrintInstrument()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-900 transition-colors hover:bg-sky-100"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Cetak / PDF Instrumen</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ==================== TAB 1: PROGRAM & REKAPITULASI ==================== */}
      {subTab === 'recap' && (
        <div className="space-y-4">
          {/* KPI Summary Row */}
          <div className="no-print grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-slate-500">Guru Tersupervisi</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-navy-900">
                {recapAggregates.count}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                TA {displayAcademicYear} · Semester {displaySemester}
              </p>
            </div>

            <div className="rounded-xl border border-sky-200/80 bg-[linear-gradient(180deg,#F3F8FF_0%,#FFFFFF_70%)] p-4 shadow-xs">
              <p className="text-xs font-semibold text-sky-900/80">Rata-Rata Skor (Maks 60)</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-navy-900">
                {recapAggregates.count > 0 ? recapAggregates.avgTotalScore.toFixed(1) : '0.0'}
              </p>
              <p className="mt-1 text-[11px] text-sky-800/80">
                Rata-rata Nilai Akhir:{' '}
                <span className="font-mono font-bold">
                  {recapAggregates.count > 0 ? recapAggregates.avgFinalScore.toFixed(1) : '0.0'}
                </span>
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200/80 bg-[linear-gradient(180deg,#F2FBF8_0%,#FFFFFF_70%)] p-4 shadow-xs">
              <p className="text-xs font-semibold text-emerald-900/80">Sebaran Predikat</p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-800">
                  A: {recapAggregates.predicates.a}
                </span>
                <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-sky-800">
                  B: {recapAggregates.predicates.b}
                </span>
                <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-800">
                  C: {recapAggregates.predicates.c}
                </span>
                <span className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-rose-800">
                  D: {recapAggregates.predicates.d}
                </span>
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="no-print flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama guru, NIP, kelas/mapel, topik, atau predikat..."
                className="h-9 w-full rounded-lg border border-slate-300 pr-3 pl-9 text-xs text-slate-800 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/20"
              />
            </div>

            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              aria-label="Filter Tahun Ajaran"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-navy-700 focus:outline-none"
            >
              <option value="ALL">Semua Tahun Ajaran</option>
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  TA {yr}
                </option>
              ))}
            </select>

            <select
              value={filterSemester}
              onChange={(e) =>
                setFilterSemester(e.target.value as 'ALL' | 'Ganjil' | 'Genap')
              }
              aria-label="Filter Semester"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-navy-700 focus:outline-none"
            >
              <option value="ALL">Semua Semester</option>
              <option value="Ganjil">Semester Ganjil</option>
              <option value="Genap">Semester Genap</option>
            </select>
          </div>

          {/* Printable Program & Rekapitulasi Sheet */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-6">
            {/* Document Header */}
            <div className="mb-4 text-center">
              <h3 className="text-sm font-extrabold uppercase tracking-wide text-navy-900 sm:text-base">
                PROGRAM &amp; REKAPITULASI HASIL SUPERVISI AKADEMIK GURU
              </h3>
              <p className="mt-1 text-xs font-medium text-slate-600">
                {settings.schoolName} · Tahun Ajaran: {displayAcademicYear} &nbsp;|&nbsp; Semester:{' '}
                {displaySemester}
              </p>
            </div>

            {filteredSupervisions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-10 text-center">
                <ClipboardCheck className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-2 text-sm font-semibold text-slate-700">
                  {canEdit
                    ? 'Belum ada data supervisi akademik'
                    : 'Belum ada data supervisi akademik untuk akun Anda'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {canEdit
                    ? 'Klik tombol "Tambah Supervisi" untuk mengisi instrumen penilaian supervisi guru.'
                    : 'Hasil rekapitulasi supervisi milik Anda akan tampil di sini setelah diisi oleh Kepala Sekolah, Operator Sekolah, atau Admin Utama.'}
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleOpenNewInstrument}
                    className="no-print mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Isi Instrumen Supervisi Pertama</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="print-table-wrap overflow-x-auto">
                <table className="print-table w-full min-w-[860px] border-collapse text-xs">
                  <thead>
                    <tr className="bg-navy-900 text-white">
                      <th className="w-10 border border-slate-300 px-2.5 py-2.5 text-center font-semibold">
                        No
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 text-left font-semibold">
                        Nama Guru
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 text-left font-semibold">
                        NIP / NUPTK
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 text-left font-semibold">
                        Kelas / Mapel
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 text-center font-semibold">
                        Jadwal Supervisi
                      </th>
                      <th className="w-28 border border-slate-300 px-2.5 py-2.5 text-center font-semibold">
                        Total Skor (Maks 60)
                      </th>
                      <th className="w-24 border border-slate-300 px-2.5 py-2.5 text-center font-semibold">
                        Nilai Akhir
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 text-center font-semibold">
                        Predikat
                      </th>
                      <th className="border border-slate-300 px-3 py-2.5 text-left font-semibold">
                        Tindak Lanjut Utama
                      </th>
                      {canEdit && (
                        <th className="no-print w-28 border border-slate-300 px-2.5 py-2.5 text-center font-semibold">
                          Aksi
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSupervisions.map((item, index) => {
                      const followUpText =
                        item.mainFollowUp ||
                        item.rtlFollowUps.find((x) => x.trim().length > 0) ||
                        '-';
                      return (
                        <tr
                          key={item.id}
                          className={index % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}
                        >
                          <td className="border border-slate-300 px-2.5 py-2 text-center font-mono tabular-nums text-slate-700">
                            {index + 1}
                          </td>
                          <td className="border border-slate-300 px-3 py-2 font-semibold text-navy-900">
                            {item.teacherName}
                          </td>
                          <td className="border border-slate-300 px-3 py-2 font-mono text-[11px] text-slate-700">
                            {item.teacherNip || '-'}
                          </td>
                          <td className="border border-slate-300 px-3 py-2 text-slate-700">
                            {item.classAndSubject}
                          </td>
                          <td className="border border-slate-300 px-3 py-2 text-center whitespace-nowrap text-slate-700">
                            {formatIndonesianDate(item.supervisionDate)}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-2 text-center font-mono font-bold tabular-nums text-navy-900">
                            {item.totalScore}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-2 text-center font-mono font-bold tabular-nums text-sky-900">
                            {item.finalScore.toFixed(1)}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-2 text-center">
                            <span
                              className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getPredicateBadgeClass(
                                item.predicate
                              )}`}
                            >
                              {item.predicate}
                            </span>
                          </td>
                          <td className="border border-slate-300 px-3 py-2 text-slate-700">
                            {followUpText}
                          </td>
                          {canEdit && (
                            <td className="no-print border border-slate-300 px-2 py-2 text-center">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenExistingInstrument(item)}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-sky-50 hover:text-sky-800"
                                  title="Buka & Ubah Instrumen"
                                  aria-label={`Buka instrumen ${item.teacherName}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handlePrintInstrument(item)}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-800"
                                  title="Cetak / PDF Instrumen Guru Ini"
                                  aria-label={`Cetak instrumen ${item.teacherName}`}
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(item)}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-rose-600 hover:bg-rose-50"
                                  title="Hapus Data Supervisi"
                                  aria-label={`Hapus ${item.teacherName}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-sky-50 font-bold text-navy-900">
                      <td
                        colSpan={5}
                        className="border border-slate-300 px-3 py-2.5 text-right uppercase tracking-wide"
                      >
                        RATA-RATA CAPAIAN GURU
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2.5 text-center font-mono tabular-nums">
                        {recapAggregates.avgTotalScore.toFixed(1)}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2.5 text-center font-mono tabular-nums">
                        {recapAggregates.avgFinalScore.toFixed(1)}
                      </td>
                      <td colSpan={2} className="border border-slate-300 px-3 py-2.5" />
                      {canEdit && (
                        <td className="no-print border border-slate-300 px-2 py-2.5" />
                      )}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {/* Print-only Recap Signature Block */}
            {filteredSupervisions.length > 0 && (
              <div className="print-only mt-8">
                <div className="signature-grid grid grid-cols-2 gap-8 text-xs text-slate-800">
                  <div />
                  <div className="text-center">
                    <p>
                      {settings.city || 'Jawai Selatan'}, {formatIndonesianDate(getLocalDateISO())}
                    </p>
                    <p className="font-semibold">Kepala Sekolah,</p>
                    <div className="my-0 flex justify-center">
                      <PrincipalSignatureImage settings={settings} align="center" heightClass="h-10" />
                    </div>
                    <p className="font-bold underline">
                      {settings.principalName || '........................................'}
                    </p>
                    <p>NIP. {settings.principalNip || '........................................'}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: INSTRUMEN PENILAIAN (PER GURU) ==================== */}
      {canEdit && subTab === 'instrument' && (
        <form onSubmit={(e) => void handleSaveDraft(e)} className="space-y-4">
          {/* Quick Selection & Assistant Bar (Hidden when printing) */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="sup-select-existing"
                  className="text-xs font-semibold text-slate-600"
                >
                  Data Tersimpan:
                </label>
                <select
                  id="sup-select-existing"
                  value={draft.id || ''}
                  onChange={(e) => {
                    const selectedId = e.target.value;
                    if (!selectedId) {
                      setDraft(createEmptyDraft(settings));
                    } else {
                      const found = supervisions.find((s) => s.id === selectedId);
                      if (found) setDraft(itemToDraft(found, settings));
                    }
                  }}
                  className="h-9 max-w-[240px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-navy-700 focus:outline-none"
                >
                  <option value="">-- Entri Baru --</option>
                  {supervisions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.teacherName} ({formatIndonesianDate(item.supervisionDate)})
                    </option>
                  ))}
                </select>
              </div>

              {canEdit && activeTeachersSorted.length > 0 && (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="sup-pick-ptk"
                    className="text-xs font-semibold text-slate-600"
                  >
                    Pilih Guru PTK:
                  </label>
                  <select
                    id="sup-pick-ptk"
                    defaultValue=""
                    onChange={(e) => {
                      handleSelectTeacherFromDirectory(e.target.value);
                      e.target.value = '';
                    }}
                    className="h-9 max-w-[220px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-navy-700 focus:outline-none"
                  >
                    <option value="">-- Ambil dari Daftar PTK --</option>
                    {activeTeachersSorted.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {t.assignedClass ? ` (${t.assignedClass})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {canEdit && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-slate-500">
                  Penilaian mandiri (Kepala Sekolah / Inisiator Aplikasi) · Pilih skor 1–4 pada tiap indikator
                </span>
                <button
                  type="button"
                  onClick={handleResetScores}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  title="Kosongkan skor penilaian untuk mengisi ulang secara manual"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset Skor</span>
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-navy-800 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>
                    {saving
                      ? 'Menyimpan...'
                      : draft.id
                        ? 'Simpan Perubahan'
                        : 'Simpan Instrumen'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Printable & Interactive Instrument Document Sheet */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-7">
            {/* Title */}
            <div className="border-b border-slate-200 pb-4 text-center">
              <h3 className="text-sm font-extrabold uppercase tracking-wide text-navy-900 sm:text-base">
                INSTRUMEN PENILAIAN SUPERVISI AKADEMIK KEPALA SEKOLAH
              </h3>
              <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-slate-700">
                <span>Tahun Ajaran:</span>
                {canEdit ? (
                  <input
                    type="text"
                    value={draft.academicYear}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, academicYear: e.target.value }))
                    }
                    maxLength={30}
                    className="no-print h-7 w-28 rounded border border-slate-300 px-2 text-center text-xs font-semibold text-navy-900"
                  />
                ) : null}
                <span className={canEdit ? 'print-only' : ''}>{draft.academicYear}</span>
                <span>|</span>
                <span>Semester:</span>
                {canEdit ? (
                  <select
                    value={draft.semester}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        semester: e.target.value === 'Genap' ? 'Genap' : 'Ganjil',
                      }))
                    }
                    className="no-print h-7 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-navy-900"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                ) : null}
                <span className={canEdit ? 'print-only' : ''}>{draft.semester}</span>
              </div>
            </div>

            {/* Identity Metadata Grid */}
            <div className="mt-4 grid grid-cols-1 gap-3 text-xs md:grid-cols-2 md:gap-x-8">
              <div className="space-y-2">
                <div className="grid grid-cols-[120px_10px_1fr] items-center">
                  <span className="font-semibold text-slate-700">Nama Sekolah</span>
                  <span className="font-semibold text-slate-500">:</span>
                  <span className="font-semibold text-navy-900">{settings.schoolName}</span>
                </div>

                <div className="grid grid-cols-[120px_10px_1fr] items-center">
                  <label htmlFor="sup-teacher-name" className="font-semibold text-slate-700">
                    Nama Guru
                  </label>
                  <span className="font-semibold text-slate-500">:</span>
                  {canEdit ? (
                    <>
                      <input
                        id="sup-teacher-name"
                        type="text"
                        value={draft.teacherName}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, teacherName: e.target.value }))
                        }
                        placeholder="Nama lengkap guru yang disupervisi"
                        maxLength={120}
                        required
                        className="no-print h-8 w-full rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-slate-800 focus:border-navy-700 focus:outline-none"
                      />
                      <span className="print-only font-semibold text-navy-900">
                        {draft.teacherName || '-'}
                      </span>
                    </>
                  ) : (
                    <span className="font-semibold text-navy-900">
                      {draft.teacherName || '-'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-[120px_10px_1fr] items-center">
                  <label htmlFor="sup-teacher-nip" className="font-semibold text-slate-700">
                    NIP / NUPTK
                  </label>
                  <span className="font-semibold text-slate-500">:</span>
                  {canEdit ? (
                    <>
                      <input
                        id="sup-teacher-nip"
                        type="text"
                        value={draft.teacherNip}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, teacherNip: e.target.value }))
                        }
                        placeholder="Nomor NIP atau NUPTK"
                        maxLength={40}
                        className="no-print h-8 w-full rounded-lg border border-slate-300 px-2.5 font-mono text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
                      />
                      <span className="print-only font-mono text-slate-800">
                        {draft.teacherNip || '-'}
                      </span>
                    </>
                  ) : (
                    <span className="font-mono text-slate-800">{draft.teacherNip || '-'}</span>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="grid grid-cols-[120px_10px_1fr] items-center">
                  <label htmlFor="sup-date" className="font-semibold text-slate-700">
                    Hari / Tanggal
                  </label>
                  <span className="font-semibold text-slate-500">:</span>
                  {canEdit ? (
                    <>
                      <input
                        id="sup-date"
                        type="date"
                        value={draft.supervisionDate}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, supervisionDate: e.target.value }))
                        }
                        required
                        className="no-print h-8 w-full rounded-lg border border-slate-300 px-2.5 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
                      />
                      <span className="print-only font-medium text-slate-800">
                        {formatDayAndIndonesianDate(draft.supervisionDate)}
                      </span>
                    </>
                  ) : (
                    <span className="font-medium text-slate-800">
                      {formatDayAndIndonesianDate(draft.supervisionDate)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-[120px_10px_1fr] items-center">
                  <label htmlFor="sup-class-subject" className="font-semibold text-slate-700">
                    Kelas / Mapel
                  </label>
                  <span className="font-semibold text-slate-500">:</span>
                  {canEdit ? (
                    <>
                      <input
                        id="sup-class-subject"
                        type="text"
                        value={draft.classAndSubject}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, classAndSubject: e.target.value }))
                        }
                        placeholder="Contoh: Kelas 4 / Matematika"
                        maxLength={120}
                        required
                        className="no-print h-8 w-full rounded-lg border border-slate-300 px-2.5 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
                      />
                      <span className="print-only font-medium text-slate-800">
                        {draft.classAndSubject || '-'}
                      </span>
                    </>
                  ) : (
                    <span className="font-medium text-slate-800">
                      {draft.classAndSubject || '-'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-[120px_10px_1fr] items-center">
                  <label htmlFor="sup-topic" className="font-semibold text-slate-700">
                    Topik / Materi
                  </label>
                  <span className="font-semibold text-slate-500">:</span>
                  {canEdit ? (
                    <>
                      <input
                        id="sup-topic"
                        type="text"
                        value={draft.topicMaterial}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, topicMaterial: e.target.value }))
                        }
                        placeholder="Topik atau materi pembelajaran yang diamati"
                        maxLength={200}
                        className="no-print h-8 w-full rounded-lg border border-slate-300 px-2.5 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
                      />
                      <span className="print-only font-medium text-slate-800">
                        {draft.topicMaterial || '-'}
                      </span>
                    </>
                  ) : (
                    <span className="font-medium text-slate-800">
                      {draft.topicMaterial || '-'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Score Guide */}
            <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-[11px] italic text-slate-700">
              <span className="font-bold not-italic text-navy-900">Petunjuk Pengisian Skor:</span>{' '}
              {SUPERVISION_SCORE_GUIDE.map(
                (g, i) =>
                  `${g.score} = ${g.label} (${g.description})${
                    i < SUPERVISION_SCORE_GUIDE.length - 1 ? '  |  ' : ''
                  }`
              )}
            </div>

            {/* 15-Indicator Rubric Table */}
            <div className="print-table-wrap mt-3 overflow-x-auto">
              <table className="print-table w-full min-w-[740px] border-collapse text-xs">
                <thead>
                  <tr className="bg-navy-900 text-white">
                    <th className="w-10 border border-slate-300 px-2 py-2.5 text-center font-semibold">
                      No
                    </th>
                    <th className="border border-slate-300 px-3 py-2.5 text-left font-semibold">
                      Aspek &amp; Indikator yang Dinilai
                    </th>
                    <th className="w-36 border border-slate-300 px-2.5 py-2.5 text-center font-semibold">
                      Skor (1–4)
                    </th>
                    <th className="w-64 border border-slate-300 px-3 py-2.5 text-left font-semibold">
                      Catatan / Bukti Temuan
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {SUPERVISION_SECTIONS.map((group) => (
                    <React.Fragment key={group.code}>
                      <tr className="bg-sky-100/80 font-bold text-navy-900">
                        <td className="border border-slate-300 px-2 py-2 text-center">
                          {group.code}.
                        </td>
                        <td colSpan={3} className="border border-slate-300 px-3 py-2">
                          {group.title}
                        </td>
                      </tr>
                      {group.items.map((ind) => {
                        const currentScore = draft.scores[ind.index] || 0;
                        const currentNote = draft.notes[ind.index] || '';
                        return (
                          <tr key={ind.number} className="bg-white hover:bg-slate-50/60">
                            <td className="border border-slate-300 px-2 py-2 text-center font-mono font-semibold text-slate-700">
                              {ind.number}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 leading-relaxed text-slate-800">
                              {ind.label}
                            </td>
                            <td className="border border-slate-300 px-2 py-2 text-center">
                              {canEdit && (
                                <div
                                  className="no-print inline-flex items-center gap-1"
                                  role="group"
                                  aria-label={`Skor indikator ${ind.number}`}
                                >
                                  {[1, 2, 3, 4].map((val) => {
                                    const active = currentScore === val;
                                    return (
                                      <button
                                        key={val}
                                        type="button"
                                        onClick={() => handleSetScore(ind.index, val)}
                                        className={`h-7 w-7 rounded-md border font-mono text-xs font-bold transition-colors ${
                                          active
                                            ? val === 4
                                              ? 'border-emerald-600 bg-emerald-600 text-white'
                                              : val === 3
                                                ? 'border-sky-600 bg-sky-600 text-white'
                                                : val === 2
                                                  ? 'border-amber-500 bg-amber-500 text-white'
                                                  : 'border-rose-600 bg-rose-600 text-white'
                                            : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                                        }`}
                                      >
                                        {val}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                              <span
                                className={`${
                                  canEdit ? 'print-only' : ''
                                } font-mono text-sm font-bold text-navy-900`}
                              >
                                {currentScore > 0 ? currentScore : '-'}
                              </span>
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5">
                              {canEdit ? (
                                <>
                                  <input
                                    type="text"
                                    value={currentNote}
                                    onChange={(e) => handleSetNote(ind.index, e.target.value)}
                                    placeholder="Catatan / bukti temuan..."
                                    maxLength={300}
                                    className="no-print h-8 w-full rounded border border-slate-200 px-2 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
                                  />
                                  <span className="print-only text-slate-700">
                                    {currentNote}
                                  </span>
                                </>
                              ) : (
                                <span className="text-slate-700">{currentNote || '-'}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 font-bold text-navy-900">
                    <td colSpan={2} className="border border-slate-300 px-3 py-2 text-right">
                      TOTAL SKOR (Maksimal {SUPERVISION_MAX_TOTAL_SCORE})
                    </td>
                    <td className="border border-slate-300 px-2 py-2 text-center font-mono text-sm tabular-nums">
                      {draftSummary.totalScore}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-[11px] font-medium text-slate-500">
                      {draftSummary.scoredCount}/{SUPERVISION_INDICATOR_COUNT} indikator dinilai
                    </td>
                  </tr>
                  <tr className="bg-slate-100 font-bold text-navy-900">
                    <td colSpan={2} className="border border-slate-300 px-3 py-2 text-right">
                      NILAI AKHIR = (Total Skor / 60) x 100
                    </td>
                    <td className="border border-slate-300 px-2 py-2 text-center font-mono text-sm tabular-nums text-sky-900">
                      {draftSummary.finalScore.toFixed(1)}
                    </td>
                    <td className="border border-slate-300 px-3 py-2" />
                  </tr>
                  <tr className="bg-sky-50 font-bold text-navy-900">
                    <td colSpan={2} className="border border-slate-300 px-3 py-2 text-right">
                      PREDIKAT / KATEGORI PENILAIAN
                    </td>
                    <td colSpan={2} className="border border-slate-300 px-3 py-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-0.5 text-xs font-bold ${getPredicateBadgeClass(
                          draftSummary.predicate
                        )}`}
                      >
                        <Award className="h-3.5 w-3.5" />
                        <span>{draftSummary.predicate}</span>
                      </span>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <p className="mt-2 text-[11px] italic text-slate-600">
              <span className="font-semibold not-italic text-slate-700">Keterangan Predikat:</span>{' '}
              91–100 = Sangat Baik (A) &nbsp;|&nbsp; 81–90 = Baik (B) &nbsp;|&nbsp; 71–80 = Cukup (C) &nbsp;|&nbsp; &le; 70 = Perlu Pembinaan (D)
            </p>

            {/* CATATAN PASCA-OBSERVASI & RENCANA TINDAK LANJUT (RTL) */}
            <div className="mt-5">
              <h4 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-navy-900">
                CATATAN PASCA-OBSERVASI &amp; RENCANA TINDAK LANJUT (RTL)
              </h4>
              <div className="print-table-wrap overflow-x-auto">
                <table className="print-table w-full min-w-[680px] border-collapse text-xs">
                  <thead>
                    <tr className="bg-navy-900 text-white">
                      <th className="w-1/3 border border-slate-300 px-3 py-2 text-left font-semibold">
                        Hal Baik yang Perlu Dipertahankan
                      </th>
                      <th className="w-1/3 border border-slate-300 px-3 py-2 text-left font-semibold">
                        Area yang Perlu Ditingkatkan
                      </th>
                      <th className="w-1/3 border border-slate-300 px-3 py-2 text-left font-semibold">
                        Bentuk Tindak Lanjut (Pendampingan/KKG/Pelatihan)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {[0, 1, 2].map((rowIdx) => (
                      <tr key={rowIdx} className="bg-white">
                        <td className="border border-slate-300 px-2.5 py-2 align-top">
                          <div className="flex items-start gap-1.5">
                            <span className="mt-1 font-mono font-semibold text-slate-600">
                              {rowIdx + 1}.
                            </span>
                            {canEdit ? (
                              <>
                                <input
                                  type="text"
                                  value={draft.rtlStrengths[rowIdx] || ''}
                                  onChange={(e) =>
                                    handleRtlChange('rtlStrengths', rowIdx, e.target.value)
                                  }
                                  maxLength={250}
                                  placeholder="Hal baik..."
                                  className="no-print h-8 w-full rounded border border-slate-200 px-2 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
                                />
                                <span className="print-only text-slate-800">
                                  {draft.rtlStrengths[rowIdx]}
                                </span>
                              </>
                            ) : (
                              <span className="text-slate-800">
                                {draft.rtlStrengths[rowIdx] || '-'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 align-top">
                          <div className="flex items-start gap-1.5">
                            <span className="mt-1 font-mono font-semibold text-slate-600">
                              {rowIdx + 1}.
                            </span>
                            {canEdit ? (
                              <>
                                <input
                                  type="text"
                                  value={draft.rtlImprovements[rowIdx] || ''}
                                  onChange={(e) =>
                                    handleRtlChange('rtlImprovements', rowIdx, e.target.value)
                                  }
                                  maxLength={250}
                                  placeholder="Area peningkatan..."
                                  className="no-print h-8 w-full rounded border border-slate-200 px-2 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
                                />
                                <span className="print-only text-slate-800">
                                  {draft.rtlImprovements[rowIdx]}
                                </span>
                              </>
                            ) : (
                              <span className="text-slate-800">
                                {draft.rtlImprovements[rowIdx] || '-'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 align-top">
                          <div className="flex items-start gap-1.5">
                            <span className="mt-1 font-mono font-semibold text-slate-600">
                              {rowIdx + 1}.
                            </span>
                            {canEdit ? (
                              <>
                                <input
                                  type="text"
                                  value={draft.rtlFollowUps[rowIdx] || ''}
                                  onChange={(e) =>
                                    handleRtlChange('rtlFollowUps', rowIdx, e.target.value)
                                  }
                                  maxLength={250}
                                  placeholder="Tindak lanjut..."
                                  className="no-print h-8 w-full rounded border border-slate-200 px-2 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
                                />
                                <span className="print-only text-slate-800">
                                  {draft.rtlFollowUps[rowIdx]}
                                </span>
                              </>
                            ) : (
                              <span className="text-slate-800">
                                {draft.rtlFollowUps[rowIdx] || '-'}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {canEdit && (
                <div className="no-print mt-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <label
                    htmlFor="sup-main-followup"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Tindak Lanjut Utama di Tabel Rekapitulasi (Opsional — otomatis mengambil baris 1 jika kosong)
                  </label>
                  <input
                    id="sup-main-followup"
                    type="text"
                    value={draft.mainFollowUp}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, mainFollowUp: e.target.value }))
                    }
                    maxLength={250}
                    placeholder={
                      draft.rtlFollowUps[0] ||
                      'Contoh: Pendampingan penyusunan modul ajar terdiferensiasi melalui KKG'
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Signature Block (Page 2 of Reference PDF) */}
            <div className="signature-block signature-grid mt-8 grid grid-cols-1 gap-6 border-t border-slate-200 pt-6 text-xs text-slate-800 sm:grid-cols-2">
              <div className="text-center">
                <p>Mengetahui,</p>
                <p className="font-bold">Kepala Sekolah</p>
                <div className="my-0 flex justify-center">
                  <PrincipalSignatureImage settings={settings} align="center" heightClass="h-10" />
                </div>
                <p className="font-bold underline">
                  {draft.principalName ||
                    settings.principalName ||
                    '( ..................................................... )'}
                </p>
                <p className="font-mono text-[11px] text-slate-600">
                  NIP. {draft.principalNip || settings.principalNip || '................................'}
                </p>
              </div>

              <div className="text-center">
                <p>
                  {settings.city || 'Jawai Selatan'}, {formatIndonesianDate(draft.supervisionDate)}
                </p>
                <p className="font-bold">Guru yang Disupervisi</p>
                <div className="h-10" />
                <p className="font-bold underline">
                  {draft.teacherName || '( ..................................................... )'}
                </p>
                <p className="font-mono text-[11px] text-slate-600">
                  NIP. {draft.teacherNip || '................................'}
                </p>
              </div>
            </div>
          </div>

          {canEdit && (
            <div className="no-print flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSubTab('recap')}
                className="h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Kembali ke Rekapitulasi
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-navy-900 px-5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-navy-800 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>
                  {saving
                    ? 'Menyimpan...'
                    : draft.id
                      ? 'Simpan Perubahan'
                      : 'Simpan Instrumen Supervisi'}
                </span>
              </button>
            </div>
          )}
        </form>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Data Supervisi Akademik?"
        message={
          deleteTarget
            ? `Data instrumen supervisi milik "${deleteTarget.teacherName}" (${formatIndonesianDate(
                deleteTarget.supervisionDate
              )}) akan dihapus permanen.`
            : ''
        }
        buttons={[
          {
            label: 'Batal',
            variant: 'secondary',
            onClick: () => setDeleteTarget(null),
          },
          {
            label: deleting ? 'Menghapus...' : 'Hapus Permanen',
            variant: 'danger',
            onClick: () => void handleConfirmDelete(deleteTarget),
          },
        ]}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </section>
  );
});
