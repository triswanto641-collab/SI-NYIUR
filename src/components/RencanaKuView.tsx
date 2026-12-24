import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpenCheck,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  FileSpreadsheet,
  Layers,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatIndonesianDate,
  getLocalDateISO,
  type SchoolSettings,
  type TeacherItem,
} from '../types';
import {
  createEmptyRencanaKuData,
  createRencanaId,
  createSeedRencanaKuData,
  DEFAULT_SATUAN_PENDIDIKAN,
  formatRencanaBackupFilename,
  getAtpCode,
  loadRencanaKuData,
  makePromesWeekKey,
  parseAndMigrateRencanaKuPayload,
  saveRencanaKuData,
  SD_FASE_KELAS_SUGGESTIONS,
  SD_FASE_OPTIONS,
  SD_SUBJECT_SUGGESTIONS,
  SEMESTER_LABELS,
  SEMESTER_MONTHS,
  sumPromesRowWeeks,
  WEEKS_PER_MONTH,
  type CpItem,
  type RencanaIdentity,
  type RencanaKuData,
  type RencanaSemester,
  type TpItem,
} from '../utils/rencanaKuStorage';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { usePrint } from './PrintProvider';
import { useToast } from './Toast';

interface RencanaKuViewProps {
  settings: SchoolSettings;
  teachersList?: TeacherItem[];
  defaultTeacherName?: string;
}

type RencanaSubTab = 'bank' | 'prota' | 'promes';

interface EnrichedAtpRow {
  tp: TpItem;
  atpIndex: number; // 0-based index across all tpItems
  atpCode: string; // e.g. ATP-1
  cp: CpItem | null;
}

export const RencanaKuView: React.FC<RencanaKuViewProps> = ({
  settings,
  teachersList = [],
  defaultTeacherName = '',
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const defaultTeacherNip = useMemo(() => {
    const cleanName = defaultTeacherName.trim().toLowerCase();
    if (!cleanName) return '';
    const found = teachersList.find((t) => (t.name || '').trim().toLowerCase() === cleanName);
    return found?.nip || '';
  }, [defaultTeacherName, teachersList]);

  const [data, setData] = useState<RencanaKuData>(() =>
    loadRencanaKuData({
      tahunAjaran: settings.academicYear || '2025/2026',
      namaGuru: defaultTeacherName,
      nipGuru: defaultTeacherNip,
    })
  );

  const [activeSubTab, setActiveSubTab] = useState<RencanaSubTab>('bank');
  const [atpSemesterFilter, setAtpSemesterFilter] = useState<'ALL' | RencanaSemester>('ALL');
  const [promesSemester, setPromesSemester] = useState<RencanaSemester>('1');

  // CP Form State
  const [editingCpId, setEditingCpId] = useState<string | null>(null);
  const [cpElemen, setCpElemen] = useState('');
  const [cpFase, setCpFase] = useState('Fase B');
  const [cpTeks, setCpTeks] = useState('');

  // TP Form State
  const [editingTpId, setEditingTpId] = useState<string | null>(null);
  const [tpCpId, setTpCpId] = useState('');
  const [tpKode, setTpKode] = useState('');
  const [tpDeskripsi, setTpDeskripsi] = useState('');
  const [tpJp, setTpJp] = useState('');
  const [tpSemester, setTpSemester] = useState<RencanaSemester>('1');
  const [tpKeterangan, setTpKeterangan] = useState('');

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  // Auto-save every change to localStorage
  useEffect(() => {
    saveRencanaKuData(data);
  }, [data]);

  // Keep selected CP dropdown valid when CP list changes
  useEffect(() => {
    if (editingTpId) return;
    if (data.cpItems.length === 0) {
      if (tpCpId) setTpCpId('');
    } else if (!data.cpItems.some((c) => c.id === tpCpId)) {
      setTpCpId(data.cpItems[0].id);
    }
  }, [data.cpItems, tpCpId, editingTpId]);

  const todayDisplay = useMemo(() => formatIndonesianDate(getLocalDateISO()), []);

  const cpById = useMemo(() => {
    const map = new Map<string, CpItem>();
    data.cpItems.forEach((cp) => map.set(cp.id, cp));
    return map;
  }, [data.cpItems]);

  // Master enriched ATP list (auto-numbered ATP-1, ATP-2, ...)
  const enrichedAtpList = useMemo<EnrichedAtpRow[]>(
    () =>
      data.tpItems.map((tp, idx) => ({
        tp,
        atpIndex: idx,
        atpCode: getAtpCode(idx),
        cp: cpById.get(tp.cpId) || null,
      })),
    [data.tpItems, cpById]
  );

  const visibleAtpList = useMemo(
    () =>
      atpSemesterFilter === 'ALL'
        ? enrichedAtpList
        : enrichedAtpList.filter((row) => row.tp.semester === atpSemesterFilter),
    [enrichedAtpList, atpSemesterFilter]
  );

  const semester1AtpRows = useMemo(
    () => enrichedAtpList.filter((row) => row.tp.semester === '1'),
    [enrichedAtpList]
  );

  const semester2AtpRows = useMemo(
    () => enrichedAtpList.filter((row) => row.tp.semester === '2'),
    [enrichedAtpList]
  );

  const totalJpSem1 = useMemo(
    () => semester1AtpRows.reduce((sum, row) => sum + (Number(row.tp.alokasiJp) || 0), 0),
    [semester1AtpRows]
  );

  const totalJpSem2 = useMemo(
    () => semester2AtpRows.reduce((sum, row) => sum + (Number(row.tp.alokasiJp) || 0), 0),
    [semester2AtpRows]
  );

  const totalJpYear = totalJpSem1 + totalJpSem2;

  const activePromesRows = useMemo(
    () => (promesSemester === '1' ? semester1AtpRows : semester2AtpRows),
    [promesSemester, semester1AtpRows, semester2AtpRows]
  );

  const promesMonths = SEMESTER_MONTHS[promesSemester];

  const promesTotals = useMemo(() => {
    let targetTotal = 0;
    let scheduledTotal = 0;
    const perWeek: Record<string, number> = {};

    activePromesRows.forEach(({ tp }) => {
      targetTotal += Number(tp.alokasiJp) || 0;
      const alloc = data.promesAllocations[tp.id];
      scheduledTotal += sumPromesRowWeeks(alloc);
      if (alloc) {
        for (let m = 0; m < 6; m++) {
          for (const w of WEEKS_PER_MONTH) {
            const key = makePromesWeekKey(m, w);
            const val = Number(alloc.weeks[key] || 0);
            if (Number.isFinite(val) && val > 0) {
              perWeek[key] = (perWeek[key] || 0) + val;
            }
          }
        }
      }
    });

    return {
      targetTotal,
      scheduledTotal,
      remainingTotal: targetTotal - scheduledTotal,
      perWeek,
    };
  }, [activePromesRows, data.promesAllocations]);

  const handleIdentityChange = (field: keyof RencanaIdentity, value: string) => {
    setData((prev) => ({
      ...prev,
      identity: {
        ...prev.identity,
        [field]: value,
      },
    }));
  };

  // ==================== CP HANDLERS ====================
  const resetCpForm = () => {
    setEditingCpId(null);
    setCpElemen('');
    setCpFase(data.identity.faseKelas.match(/Fase\s+[A-C]/i)?.[0] || 'Fase B');
    setCpTeks('');
  };

  const handleSubmitCp = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanElemen = cpElemen.trim();
    const cleanFase = cpFase.trim() || 'Fase B';
    const cleanTeks = cpTeks.trim();

    if (!cleanElemen) {
      showToast('Elemen CP wajib diisi.', 'error');
      return;
    }
    if (!cleanTeks) {
      showToast('Teks Capaian Pembelajaran (CP) wajib diisi.', 'error');
      return;
    }

    if (editingCpId) {
      setData((prev) => ({
        ...prev,
        cpItems: prev.cpItems.map((cp) =>
          cp.id === editingCpId
            ? { ...cp, elemen: cleanElemen, fase: cleanFase, teksCp: cleanTeks }
            : cp
        ),
      }));
      showToast('Data CP berhasil diperbarui.', 'success');
    } else {
      const newCp: CpItem = {
        id: createRencanaId('cp'),
        elemen: cleanElemen,
        fase: cleanFase,
        teksCp: cleanTeks,
        createdAt: Date.now(),
      };
      setData((prev) => ({
        ...prev,
        cpItems: [...prev.cpItems, newCp],
      }));
      setTpCpId(newCp.id);
      showToast(`CP "${cleanElemen}" ditambahkan ke Bank CP.`, 'success');
    }

    resetCpForm();
  };

  const handleEditCp = (cp: CpItem) => {
    setEditingCpId(cp.id);
    setCpElemen(cp.elemen);
    setCpFase(cp.fase);
    setCpTeks(cp.teksCp);
    document.getElementById('rencanaku-cp-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleDeleteCp = (cp: CpItem) => {
    const linkedTps = data.tpItems.filter((tp) => tp.cpId === cp.id);
    setConfirmState({
      open: true,
      title: 'Hapus Capaian Pembelajaran (CP)',
      message:
        linkedTps.length > 0 ? (
          <>
            Hapus CP <strong>{cp.elemen} ({cp.fase})</strong>? Sebanyak{' '}
            <strong>{linkedTps.length} Tujuan Pembelajaran (TP)</strong> yang terikat pada CP ini beserta alokasi Promesnya juga akan dihapus.
          </>
        ) : (
          <>
            Hapus CP <strong>{cp.elemen} ({cp.fase})</strong> dari Bank CP?
          </>
        ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus CP',
          variant: 'danger',
          onClick: () => {
            const removedTpIds = new Set(linkedTps.map((t) => t.id));
            setData((prev) => {
              const nextAlloc = { ...prev.promesAllocations };
              removedTpIds.forEach((id) => {
                delete nextAlloc[id];
              });
              return {
                ...prev,
                cpItems: prev.cpItems.filter((item) => item.id !== cp.id),
                tpItems: prev.tpItems.filter((tp) => tp.cpId !== cp.id),
                promesAllocations: nextAlloc,
              };
            });
            if (editingCpId === cp.id) resetCpForm();
            if (editingTpId && removedTpIds.has(editingTpId)) resetTpForm();
            showToast('CP berhasil dihapus.', 'info');
          },
        },
      ],
    });
  };

  // ==================== TP & ATP HANDLERS ====================
  const resetTpForm = () => {
    setEditingTpId(null);
    setTpKode('');
    setTpDeskripsi('');
    setTpJp('');
    setTpKeterangan('');
  };

  const handleSubmitTp = (e: React.FormEvent) => {
    e.preventDefault();
    if (data.cpItems.length === 0) {
      showToast('Tambahkan minimal 1 CP terlebih dahulu sebelum menambahkan TP.', 'error');
      return;
    }
    const targetCpId = tpCpId && cpById.has(tpCpId) ? tpCpId : data.cpItems[0].id;
    const cleanDeskripsi = tpDeskripsi.trim();
    const cleanKode = tpKode.trim() || `TP-${data.tpItems.length + 1}`;
    const parsedJp = Number(tpJp);

    if (!cleanDeskripsi) {
      showToast('Deskripsi Tujuan Pembelajaran (TP) wajib diisi.', 'error');
      return;
    }
    if (!Number.isFinite(parsedJp) || parsedJp <= 0) {
      showToast('Alokasi Waktu (JP) harus berupa angka lebih dari 0.', 'error');
      return;
    }

    if (editingTpId) {
      setData((prev) => ({
        ...prev,
        tpItems: prev.tpItems.map((tp) =>
          tp.id === editingTpId
            ? {
                ...tp,
                cpId: targetCpId,
                kodeTp: cleanKode,
                deskripsiTp: cleanDeskripsi,
                alokasiJp: parsedJp,
                semester: tpSemester,
                keterangan: tpKeterangan.trim(),
              }
            : tp
        ),
      }));
      showToast(`TP "${cleanKode}" berhasil diperbarui.`, 'success');
    } else {
      const newTp: TpItem = {
        id: createRencanaId('tp'),
        cpId: targetCpId,
        kodeTp: cleanKode,
        deskripsiTp: cleanDeskripsi,
        alokasiJp: parsedJp,
        semester: tpSemester,
        keterangan: tpKeterangan.trim(),
        createdAt: Date.now(),
      };
      setData((prev) => ({
        ...prev,
        tpItems: [...prev.tpItems, newTp],
      }));
      showToast(`${cleanKode} ditambahkan ke urutan ${getAtpCode(data.tpItems.length)} (Semester ${tpSemester}).`, 'success');
    }

    resetTpForm();
  };

  const handleEditTp = (tp: TpItem) => {
    setEditingTpId(tp.id);
    setTpCpId(tp.cpId);
    setTpKode(tp.kodeTp);
    setTpDeskripsi(tp.deskripsiTp);
    setTpJp(String(tp.alokasiJp));
    setTpSemester(tp.semester);
    setTpKeterangan(tp.keterangan);
    document.getElementById('rencanaku-tp-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleDeleteTp = (tp: TpItem) => {
    setConfirmState({
      open: true,
      title: 'Hapus Tujuan Pembelajaran (TP)',
      message: (
        <>
          Hapus <strong>{tp.kodeTp}</strong> — {tp.deskripsiTp} ({tp.alokasiJp} JP)? Distribusi minggu pada Promes untuk baris ini juga akan dihapus.
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus TP',
          variant: 'danger',
          onClick: () => {
            setData((prev) => {
              const nextAlloc = { ...prev.promesAllocations };
              delete nextAlloc[tp.id];
              return {
                ...prev,
                tpItems: prev.tpItems.filter((item) => item.id !== tp.id),
                promesAllocations: nextAlloc,
              };
            });
            if (editingTpId === tp.id) resetTpForm();
            showToast(`TP "${tp.kodeTp}" berhasil dihapus dan nomor ATP diperbarui otomatis.`, 'info');
          },
        },
      ],
    });
  };

  const handleMoveAtp = (tpId: string, direction: 'up' | 'down') => {
    setData((prev) => {
      const visibleIndices: number[] = [];
      prev.tpItems.forEach((tp, idx) => {
        if (atpSemesterFilter === 'ALL' || tp.semester === atpSemesterFilter) {
          visibleIndices.push(idx);
        }
      });
      const pos = visibleIndices.findIndex((idx) => prev.tpItems[idx].id === tpId);
      if (pos === -1) return prev;
      const targetPos = direction === 'up' ? pos - 1 : pos + 1;
      if (targetPos < 0 || targetPos >= visibleIndices.length) return prev;

      const idxA = visibleIndices[pos];
      const idxB = visibleIndices[targetPos];
      const next = [...prev.tpItems];
      const tmp = next[idxA];
      next[idxA] = next[idxB];
      next[idxB] = tmp;
      return { ...prev, tpItems: next };
    });
  };

  // ==================== PROMES HANDLERS ====================
  const handlePromesCellChange = (rowId: string, monthIndex: number, weekNumber: number, raw: string) => {
    const cleaned = raw.replace(/[^\d]/g, '');
    const numeric = cleaned === '' ? 0 : Math.min(999, Math.max(0, parseInt(cleaned, 10) || 0));
    const key = makePromesWeekKey(monthIndex, weekNumber);

    setData((prev) => {
      const existing = prev.promesAllocations[rowId] || { weeks: {}, keterangan: '' };
      const nextWeeks = { ...existing.weeks };
      if (numeric > 0) {
        nextWeeks[key] = numeric;
      } else {
        delete nextWeeks[key];
      }
      return {
        ...prev,
        promesAllocations: {
          ...prev.promesAllocations,
          [rowId]: {
            ...existing,
            weeks: nextWeeks,
          },
        },
      };
    });
  };

  const handlePromesNoteChange = (rowId: string, value: string) => {
    setData((prev) => {
      const existing = prev.promesAllocations[rowId] || { weeks: {}, keterangan: '' };
      return {
        ...prev,
        promesAllocations: {
          ...prev.promesAllocations,
          [rowId]: {
            ...existing,
            keterangan: value,
          },
        },
      };
    });
  };

  // ==================== BACKUP, IMPORT & RESET ====================
  const handleExportJson = () => {
    try {
      const jsonStr = JSON.stringify(data, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = formatRencanaBackupFilename(data.identity);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('File backup JSON RencanaKu berhasil diunduh.', 'success');
    } catch {
      showToast('Gagal mengekspor file JSON.', 'error');
    }
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const imported = parseAndMigrateRencanaKuPayload(parsed, {
          tahunAjaran: settings.academicYear || '2025/2026',
          namaGuru: defaultTeacherName,
          nipGuru: defaultTeacherNip,
        });
        if (!imported) {
          showToast('Format file JSON tidak valid atau bukan backup RencanaKu.', 'error');
          return;
        }
        setData(imported);
        resetCpForm();
        resetTpForm();
        showToast(
          `Backup berhasil diimpor (${imported.cpItems.length} CP, ${imported.tpItems.length} TP/ATP).`,
          'success'
        );
      } catch {
        showToast('Gagal membaca file JSON. Pastikan file backup tidak rusak.', 'error');
      }
    };
    reader.onerror = () => {
      showToast('Gagal membuka file JSON.', 'error');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleResetData = () => {
    setConfirmState({
      open: true,
      title: 'Reset Data RencanaKu',
      message: (
        <>
          Pilih tindakan reset untuk data lokal <strong>Bank CP, TP, ATP, Prota &amp; Promes</strong> di perangkat ini: muat ulang <strong>1 contoh data awal</strong> atau <strong>kosongkan seluruh data</strong>.
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Muat Data Contoh',
          variant: 'primary',
          onClick: () => {
            setData(
              createSeedRencanaKuData({
                tahunAjaran: settings.academicYear || '2025/2026',
                namaGuru: defaultTeacherName,
                nipGuru: defaultTeacherNip,
              })
            );
            resetCpForm();
            resetTpForm();
            showToast('Contoh data awal (Matematika Fase B / Kelas IV) dimuat.', 'success');
          },
        },
        {
          label: 'Kosongkan Semua',
          variant: 'danger',
          onClick: () => {
            setData(
              createEmptyRencanaKuData({
                tahunAjaran: settings.academicYear || '2025/2026',
                namaGuru: defaultTeacherName,
                nipGuru: defaultTeacherNip,
              })
            );
            resetCpForm();
            resetTpForm();
            showToast('Seluruh data RencanaKu telah dikosongkan.', 'info');
          },
        },
      ],
    });
  };

  const handlePrint = () => {
    const mapelPart = data.identity.mataPelajaran.trim() || 'Mata_Pelajaran';
    if (activeSubTab === 'bank') {
      // Switch to Prota printable sheet if clicked from Bank tab
      setActiveSubTab('prota');
      window.setTimeout(() => {
        printDocument({
          title: `Prota_ATP_${mapelPart}_${data.identity.tahunAjaran.replace('/', '-')}`,
          orientation: 'landscape',
          paperSize: 'A4',
        });
      }, 150);
      return;
    }
    const docTitle =
      activeSubTab === 'prota'
        ? `Prota_ATP_${mapelPart}_${data.identity.tahunAjaran.replace('/', '-')}`
        : `Promes_Sem_${promesSemester}_${mapelPart}_${data.identity.tahunAjaran.replace('/', '-')}`;
    printDocument({
      title: docTitle,
      orientation: 'landscape',
      paperSize: 'A4',
    });
  };

  const getSisaStatusMeta = (sisa: number) => {
    if (sisa === 0) {
      return {
        className: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        badgeText: 'Pas',
      };
    }
    if (sisa > 0) {
      return {
        className: 'bg-amber-100 text-amber-900 border-amber-300',
        badgeText: 'Kurang',
      };
    }
    return {
      className: 'bg-rose-100 text-rose-900 border-rose-300',
      badgeText: 'Lebih',
    };
  };

  const renderProtaGroupRows = (rows: EnrichedAtpRow[], semester: RencanaSemester, subtotalJp: number) => {
    const semInfo = SEMESTER_LABELS[semester];
    return (
      <React.Fragment key={`prota-sem-${semester}`}>
        <tr className="bg-teal-50/90 text-teal-950">
          <td
            colSpan={6}
            className="border border-slate-300 px-3 py-2 text-xs font-bold uppercase tracking-wide"
          >
            {semInfo.long} ({semInfo.range}) · {rows.length} Alur TP
          </td>
        </tr>
        {rows.length === 0 ? (
          <tr>
            <td
              colSpan={6}
              className="border border-slate-300 px-3 py-4 text-center text-xs italic text-slate-400"
            >
              Belum ada TP/ATP untuk {semInfo.short}. Tambahkan di tab Bank CP, TP &amp; ATP.
            </td>
          </tr>
        ) : (
          rows.map(({ tp, atpCode, cp }, idx) => (
            <tr key={tp.id} className="align-top odd:bg-white even:bg-slate-50/50">
              <td className="border border-slate-300 px-2 py-2.5 text-center font-mono text-xs tabular-nums text-slate-700">
                {idx + 1}
              </td>
              <td className="border border-slate-300 px-2 py-2.5 text-center font-mono text-xs font-bold whitespace-nowrap text-teal-900">
                {atpCode}
              </td>
              <td className="border border-slate-300 px-3 py-2.5 text-xs text-slate-800">
                {cp ? (
                  <>
                    <div className="font-bold text-slate-900">
                      {cp.elemen}{' '}
                      <span className="font-normal text-slate-500">({cp.fase})</span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-600 line-clamp-3 print:line-clamp-none">
                      {cp.teksCp}
                    </p>
                  </>
                ) : (
                  <span className="italic text-slate-400">CP belum terhubung</span>
                )}
              </td>
              <td className="border border-slate-300 px-3 py-2.5 text-xs leading-relaxed text-slate-900">
                <span className="mr-1.5 inline-block rounded bg-navy-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-navy-900">
                  {tp.kodeTp}
                </span>
                <span className="font-medium">{tp.deskripsiTp}</span>
              </td>
              <td className="border border-slate-300 px-2.5 py-2.5 text-center font-mono text-xs font-bold tabular-nums text-navy-900">
                {tp.alokasiJp}
              </td>
              <td className="border border-slate-300 px-3 py-2.5 text-xs text-slate-600">
                {tp.keterangan || '-'}
              </td>
            </tr>
          ))
        )}
        <tr className="bg-slate-100/90 font-semibold text-slate-900">
          <td
            colSpan={4}
            className="border border-slate-300 px-3 py-2 text-right text-xs uppercase tracking-wide"
          >
            Total JP {semInfo.short}
          </td>
          <td className="border border-slate-300 px-2.5 py-2 text-center font-mono text-xs font-bold tabular-nums text-navy-900">
            {subtotalJp}
          </td>
          <td className="border border-slate-300 px-3 py-2 text-[11px] text-slate-600">JP</td>
        </tr>
      </React.Fragment>
    );
  };

  return (
    <section className="space-y-5">
      {/* Hidden Import File Input */}
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportJsonFile}
      />

      {/* Header & Main Tabs */}
      <div className="no-print overflow-hidden rounded-2xl border border-teal-200/80 bg-white shadow-xs">
        <div className="bg-[linear-gradient(132deg,#091A31_0%,#0F294A_50%,#0F766E_100%)] p-5 text-white sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-teal-100">
                <CalendarRange className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white sm:text-lg">
                  RencanaKu — Bank CP/TP/ATP, Prota &amp; Promes
                </h2>
                <p className="mt-0.5 text-xs text-teal-100/90">
                  Hierarki CP → TP → ATP tersinkron otomatis ke Prota &amp; Promes · Tersimpan lokal di browser
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-300/40 bg-emerald-600/90 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                title="Unduh cadangan JSON untuk pindah perangkat"
              >
                <Download className="h-4 w-4" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300/40 bg-sky-600/90 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-700"
                title="Pulihkan data dari file backup JSON"
              >
                <Upload className="h-4 w-4" />
                <span>Import JSON</span>
              </button>
              <button
                type="button"
                onClick={handleResetData}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-rose-700"
              >
                <Printer className="h-4 w-4" />
                <span>
                  {activeSubTab === 'promes' ? 'Cetak Promes (PDF)' : 'Cetak Prota (PDF)'}
                </span>
              </button>
            </div>
          </div>

          <div
            className="mt-4 flex flex-col gap-1 rounded-xl border border-white/20 bg-white/10 p-1 sm:inline-flex sm:flex-row"
            role="tablist"
            aria-label="Tab RencanaKu"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSubTab === 'bank'}
              onClick={() => setActiveSubTab('bank')}
              className={`flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                activeSubTab === 'bank'
                  ? 'bg-white text-teal-950 shadow-sm'
                  : 'text-teal-50 hover:bg-white/10'
              }`}
            >
              <Layers className="h-4 w-4" />
              <span>1. Bank CP, TP &amp; ATP</span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                  activeSubTab === 'bank' ? 'bg-teal-100 text-teal-900' : 'bg-white/15 text-white'
                }`}
              >
                {data.tpItems.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSubTab === 'prota'}
              onClick={() => setActiveSubTab('prota')}
              className={`flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                activeSubTab === 'prota'
                  ? 'bg-white text-teal-950 shadow-sm'
                  : 'text-teal-50 hover:bg-white/10'
              }`}
            >
              <ClipboardList className="h-4 w-4" />
              <span>2. Prota (Program Tahunan)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSubTab === 'promes'}
              onClick={() => setActiveSubTab('promes')}
              className={`flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                activeSubTab === 'promes'
                  ? 'bg-white text-teal-950 shadow-sm'
                  : 'text-teal-50 hover:bg-white/10'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>3. Promes (Program Semester)</span>
            </button>
          </div>
        </div>
      </div>

      {/* ========================= TAB 1: BANK CP, TP & ATP ========================= */}
      {activeSubTab === 'bank' && (
        <div className="space-y-5">
          {/* Identitas Dokumen */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-navy-900">Identitas Dokumen</h3>
                <p className="text-[11px] text-slate-500">
                  Otomatis terhubung ke Prota, Promes, dan kop dokumen saat dicetak.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Tersimpan Otomatis
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="rk-school" className="mb-1 block text-xs font-semibold text-slate-700">
                  Satuan Pendidikan
                </label>
                <input
                  id="rk-school"
                  type="text"
                  value={data.identity.satuanPendidikan}
                  onChange={(e) => handleIdentityChange('satuanPendidikan', e.target.value)}
                  placeholder={DEFAULT_SATUAN_PENDIDIKAN}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
              </div>

              <div>
                <label htmlFor="rk-subject" className="mb-1 block text-xs font-semibold text-slate-700">
                  Mata Pelajaran
                </label>
                <input
                  id="rk-subject"
                  type="text"
                  list="rencanaku-subjects"
                  value={data.identity.mataPelajaran}
                  onChange={(e) => handleIdentityChange('mataPelajaran', e.target.value)}
                  placeholder="Contoh: Matematika"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
                <datalist id="rencanaku-subjects">
                  {SD_SUBJECT_SUGGESTIONS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div>
                <label htmlFor="rk-fase" className="mb-1 block text-xs font-semibold text-slate-700">
                  Fase / Kelas
                </label>
                <input
                  id="rk-fase"
                  type="text"
                  list="rencanaku-fase"
                  value={data.identity.faseKelas}
                  onChange={(e) => handleIdentityChange('faseKelas', e.target.value)}
                  placeholder="Contoh: Fase B / Kelas IV"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
                <datalist id="rencanaku-fase">
                  {SD_FASE_KELAS_SUGGESTIONS.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </div>

              <div>
                <label htmlFor="rk-year" className="mb-1 block text-xs font-semibold text-slate-700">
                  Tahun Ajaran
                </label>
                <input
                  id="rk-year"
                  type="text"
                  value={data.identity.tahunAjaran}
                  onChange={(e) => handleIdentityChange('tahunAjaran', e.target.value)}
                  placeholder="Contoh: 2025/2026"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
              </div>

              <div>
                <label htmlFor="rk-teacher" className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Guru (Untuk Tanda Tangan)
                </label>
                <input
                  id="rk-teacher"
                  type="text"
                  value={data.identity.namaGuru}
                  onChange={(e) => handleIdentityChange('namaGuru', e.target.value)}
                  placeholder="Opsional, nama guru penyusun"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
              </div>

              <div>
                <label htmlFor="rk-nip" className="mb-1 block text-xs font-semibold text-slate-700">
                  NIP Guru (Opsional)
                </label>
                <input
                  id="rk-nip"
                  type="text"
                  value={data.identity.nipGuru}
                  onChange={(e) => handleIdentityChange('nipGuru', e.target.value)}
                  placeholder="Kosongkan jika belum ada"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs tabular-nums text-slate-900 placeholder:font-sans focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
              </div>
            </div>
          </div>

          {/* Summary Mini Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-800">
                Total CP
              </p>
              <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-indigo-950">
                {data.cpItems.length}
              </p>
            </div>
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-teal-800">
                Total TP / ATP
              </p>
              <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-teal-950">
                {data.tpItems.length}
              </p>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-800">
                JP Sem 1 / Sem 2
              </p>
              <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-sky-950">
                {totalJpSem1} <span className="text-sm font-normal text-sky-600">/</span> {totalJpSem2}
              </p>
            </div>
            <div className="rounded-xl border border-navy-200 bg-navy-50/80 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-navy-700">
                Total JP Tahun
              </p>
              <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-navy-900">
                {totalJpYear} <span className="font-sans text-xs font-semibold text-navy-600">JP</span>
              </p>
            </div>
          </div>

          {/* Grid: Form CP & Form TP */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* A. Form & Daftar CP */}
            <div className="space-y-4 xl:col-span-5">
              <form
                id="rencanaku-cp-form"
                onSubmit={handleSubmitCp}
                className="rounded-2xl border border-indigo-200/80 bg-white p-4 shadow-xs sm:p-5"
              >
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <BookOpenCheck className="h-4 w-4 text-indigo-700" />
                    <h3 className="text-sm font-bold text-navy-900">
                      {editingCpId ? 'Edit Capaian Pembelajaran (CP)' : 'Tambah CP'}
                    </h3>
                  </div>
                  {editingCpId && (
                    <button
                      type="button"
                      onClick={resetCpForm}
                      className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      <X className="h-3 w-3" />
                      Batal
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="rk-cp-elemen" className="mb-1 block text-xs font-semibold text-slate-700">
                      Elemen CP <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="rk-cp-elemen"
                      type="text"
                      required
                      value={cpElemen}
                      onChange={(e) => setCpElemen(e.target.value)}
                      placeholder="Contoh: Bilangan, Geometri, Membaca"
                      className="h-10 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>
                  <div>
                    <label htmlFor="rk-cp-fase" className="mb-1 block text-xs font-semibold text-slate-700">
                      Fase
                    </label>
                    <select
                      id="rk-cp-fase"
                      value={cpFase}
                      onChange={(e) => setCpFase(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    >
                      {SD_FASE_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-3">
                  <label htmlFor="rk-cp-teks" className="mb-1 block text-xs font-semibold text-slate-700">
                    Teks Capaian Pembelajaran (CP) <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    id="rk-cp-teks"
                    required
                    rows={3}
                    value={cpTeks}
                    onChange={(e) => setCpTeks(e.target.value)}
                    placeholder="Tuliskan rumusan lengkap CP untuk elemen ini..."
                    className="w-full rounded-lg border border-slate-200 p-3 text-xs leading-relaxed text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                  />
                </div>

                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="submit"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 text-xs font-semibold text-white hover:bg-indigo-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{editingCpId ? 'Simpan CP' : 'Tambah CP'}</span>
                  </button>
                </div>
              </form>

              {/* Daftar CP Tersimpan */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="mb-2.5 flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    Daftar Bank CP ({data.cpItems.length})
                  </h4>
                </div>
                {data.cpItems.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-5 text-center text-xs text-slate-500">
                    Belum ada CP. Tambahkan minimal 1 CP di atas.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.cpItems.map((cp) => {
                      const linkedCount = data.tpItems.filter((tp) => tp.cpId === cp.id).length;
                      return (
                        <div
                          key={cp.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 transition-colors hover:border-indigo-200"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-navy-900">{cp.elemen}</span>
                                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                                  {cp.fase}
                                </span>
                                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 border border-slate-200">
                                  {linkedCount} TP
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                                {cp.teksCp}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleEditCp(cp)}
                                title="Edit CP"
                                className="flex h-7 w-7 items-center justify-center rounded border border-sky-200 bg-white text-sky-700 hover:bg-sky-50"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCp(cp)}
                                title="Hapus CP"
                                className="flex h-7 w-7 items-center justify-center rounded border border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* B. Form TP terikat cpId */}
            <div className="space-y-4 xl:col-span-7">
              <form
                id="rencanaku-tp-form"
                onSubmit={handleSubmitTp}
                className="rounded-2xl border border-teal-200/80 bg-white p-4 shadow-xs sm:p-5"
              >
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Edit3 className="h-4 w-4 text-teal-700" />
                    <h3 className="text-sm font-bold text-navy-900">
                      {editingTpId
                        ? 'Edit Tujuan Pembelajaran (TP)'
                        : 'Tambah Tujuan Pembelajaran (TP)'}
                    </h3>
                  </div>
                  {editingTpId && (
                    <button
                      type="button"
                      onClick={resetTpForm}
                      className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      <X className="h-3 w-3" />
                      Batal Edit
                    </button>
                  )}
                </div>

                {data.cpItems.length === 0 && (
                  <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                    <span>Tambahkan minimal 1 CP di sebelah kiri agar TP dapat terhubung ke CP induknya.</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-12">
                    <label htmlFor="rk-tp-cp" className="mb-1 block text-xs font-semibold text-slate-700">
                      CP Induk (Elemen &amp; Fase) <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id="rk-tp-cp"
                      required
                      disabled={data.cpItems.length === 0}
                      value={tpCpId}
                      onChange={(e) => setTpCpId(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 disabled:bg-slate-100"
                    >
                      {data.cpItems.length === 0 ? (
                        <option value="">-- Belum ada CP --</option>
                      ) : (
                        data.cpItems.map((cp) => (
                          <option key={cp.id} value={cp.id}>
                            {cp.elemen} ({cp.fase}) — {cp.teksCp.slice(0, 80)}
                            {cp.teksCp.length > 80 ? '...' : ''}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label htmlFor="rk-tp-kode" className="mb-1 block text-xs font-semibold text-slate-700">
                      Kode TP
                    </label>
                    <input
                      id="rk-tp-kode"
                      type="text"
                      value={tpKode}
                      onChange={(e) => setTpKode(e.target.value)}
                      placeholder={`Misal: TP-${data.tpItems.length + 1}`}
                      className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs text-slate-900 placeholder:font-sans focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label htmlFor="rk-tp-jp" className="mb-1 block text-xs font-semibold text-slate-700">
                      Alokasi (JP) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="rk-tp-jp"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      required
                      value={tpJp}
                      onChange={(e) => setTpJp(e.target.value)}
                      placeholder="Contoh: 15"
                      className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs tabular-nums text-slate-900 placeholder:font-sans focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                    />
                  </div>

                  <div className="sm:col-span-5">
                    <label htmlFor="rk-tp-sem" className="mb-1 block text-xs font-semibold text-slate-700">
                      Semester
                    </label>
                    <select
                      id="rk-tp-sem"
                      value={tpSemester}
                      onChange={(e) => setTpSemester(e.target.value as RencanaSemester)}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                    >
                      <option value="1">1 - Ganjil (Juli–Desember)</option>
                      <option value="2">2 - Genap (Januari–Juni)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-12">
                    <label htmlFor="rk-tp-desc" className="mb-1 block text-xs font-semibold text-slate-700">
                      Deskripsi Tujuan Pembelajaran (TP) <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      id="rk-tp-desc"
                      required
                      rows={2}
                      value={tpDeskripsi}
                      onChange={(e) => setTpDeskripsi(e.target.value)}
                      placeholder="Tuliskan deskripsi tujuan pembelajaran yang ingin dicapai peserta didik..."
                      className="w-full rounded-lg border border-slate-200 p-3 text-xs leading-relaxed text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                    />
                  </div>

                  <div className="sm:col-span-12">
                    <label htmlFor="rk-tp-ket" className="mb-1 block text-xs font-semibold text-slate-700">
                      Keterangan (Opsional)
                    </label>
                    <input
                      id="rk-tp-ket"
                      type="text"
                      value={tpKeterangan}
                      onChange={(e) => setTpKeterangan(e.target.value)}
                      placeholder="Contoh: Termasuk asesmen formatif / praktik"
                      className="h-10 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                    />
                  </div>
                </div>

                <div className="mt-3.5 flex justify-end gap-2">
                  <button
                    type="submit"
                    disabled={data.cpItems.length === 0}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{editingTpId ? 'Simpan Perubahan TP' : 'Tambah TP ke ATP'}</span>
                  </button>
                </div>
              </form>

              {/* C. Pengaturan Urutan ATP */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-navy-900">
                      Alur Tujuan Pembelajaran (ATP) — Auto-Numbering
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Gunakan tombol <strong>Naik / Turun</strong> untuk mengatur urutan alur. Prota &amp; Promes otomatis mengikuti urutan ini.
                    </p>
                  </div>

                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                    {([
                      { id: 'ALL', label: 'Semua' },
                      { id: '1', label: 'Sem 1' },
                      { id: '2', label: 'Sem 2' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAtpSemesterFilter(opt.id)}
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          atpSemesterFilter === opt.id
                            ? 'bg-teal-700 text-white shadow-xs'
                            : 'text-slate-600 hover:bg-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {visibleAtpList.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
                    Belum ada TP pada daftar ATP{atpSemesterFilter !== 'ALL' ? ` Semester ${atpSemesterFilter}` : ''}.
                  </p>
                ) : (
                  <div className="overflow-x-auto touch-pan-x">
                    <table className="w-full min-w-[640px] border-collapse border border-slate-200 text-left text-xs">
                      <thead>
                        <tr className="bg-navy-900 text-white">
                          <th className="w-20 border border-slate-300 px-2 py-2 text-center font-semibold">
                            Alur ATP
                          </th>
                          <th className="w-20 border border-slate-300 px-2 py-2 text-center font-semibold">
                            Sem
                          </th>
                          <th className="border border-slate-300 px-3 py-2 font-semibold">
                            Kode, TP &amp; CP Terkait
                          </th>
                          <th className="w-16 border border-slate-300 px-2 py-2 text-center font-semibold">
                            JP
                          </th>
                          <th className="w-36 border border-slate-300 px-2 py-2 text-right font-semibold">
                            Urut / Aksi
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleAtpList.map(({ tp, atpCode, cp }, idx) => (
                          <tr key={tp.id} className="align-top odd:bg-white even:bg-slate-50/50">
                            <td className="border border-slate-200 px-2 py-2.5 text-center">
                              <span className="inline-block rounded bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-bold text-teal-900 border border-teal-200">
                                {atpCode}
                              </span>
                            </td>
                            <td className="border border-slate-200 px-2 py-2.5 text-center">
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  tp.semester === '1'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-sky-100 text-sky-800'
                                }`}
                              >
                                Sem {tp.semester}
                              </span>
                            </td>
                            <td className="border border-slate-200 px-3 py-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded bg-navy-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-navy-900">
                                  {tp.kodeTp}
                                </span>
                                {cp ? (
                                  <span className="text-[10px] font-semibold text-indigo-700">
                                    CP: {cp.elemen} ({cp.fase})
                                  </span>
                                ) : (
                                  <span className="text-[10px] italic text-rose-600">
                                    CP terhapus
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 font-medium leading-snug text-slate-900">
                                {tp.deskripsiTp}
                              </p>
                              {tp.keterangan && (
                                <p className="mt-0.5 text-[10px] text-slate-500">{tp.keterangan}</p>
                              )}
                            </td>
                            <td className="border border-slate-200 px-2 py-2.5 text-center font-mono font-bold tabular-nums text-navy-900">
                              {tp.alokasiJp}
                            </td>
                            <td className="border border-slate-200 px-2 py-2 text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveAtp(tp.id, 'up')}
                                  title="Naikkan urutan ATP"
                                  className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === visibleAtpList.length - 1}
                                  onClick={() => handleMoveAtp(tp.id, 'down')}
                                  title="Turunkan urutan ATP"
                                  className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleEditTp(tp)}
                                  title="Edit TP"
                                  className="flex h-7 w-7 items-center justify-center rounded border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTp(tp)}
                                  title="Hapus TP"
                                  className="flex h-7 w-7 items-center justify-center rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {data.tpItems.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <span className="text-[11px] text-slate-500">
                      Urutan di atas langsung disinkronkan ke Tab Prota &amp; Tab Promes.
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveSubTab('prota')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3 text-xs font-semibold text-teal-900 hover:bg-teal-100"
                      >
                        <ClipboardList className="h-3.5 w-3.5" />
                        Lihat Prota
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSubTab('promes')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        Atur Promes
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================ TAB 2: PROTA ============================ */}
      {activeSubTab === 'prota' && (
        <div className="space-y-5">
          {/* Summary & Shortcut Bar */}
          <div className="no-print flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
            <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-teal-800">
                  Total JP Semester 1 (Ganjil)
                </p>
                <p className="font-mono text-lg font-bold tabular-nums text-teal-950">
                  {totalJpSem1} <span className="font-sans text-xs font-semibold text-teal-700">JP</span>
                </p>
              </div>
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-800">
                  Total JP Semester 2 (Genap)
                </p>
                <p className="font-mono text-lg font-bold tabular-nums text-sky-950">
                  {totalJpSem2} <span className="font-sans text-xs font-semibold text-sky-700">JP</span>
                </p>
              </div>
              <div className="rounded-xl border border-navy-200 bg-navy-50/80 px-3.5 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-navy-700">
                  Total JP Satu Tahun
                </p>
                <p className="font-mono text-lg font-bold tabular-nums text-navy-900">
                  {totalJpYear} <span className="font-sans text-xs font-semibold text-navy-600">JP</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-end">
              <button
                type="button"
                onClick={() => setActiveSubTab('bank')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3 text-xs font-semibold text-teal-900 hover:bg-teal-100"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Kelola CP, TP &amp; ATP</span>
              </button>
              <span className="text-[10px] text-slate-500">
                Otomatis mengikuti urutan ATP
              </span>
            </div>
          </div>

          {/* Printable Prota Document */}
          <div className="print-card rencanaku-doc overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
            {/* Kop Dokumen */}
            <div className="mb-4 border-b-2 border-slate-900 pb-3.5">
              <div className="flex items-center gap-4">
                <img
                  src={getSchoolLogoSrc(settings)}
                  alt="Logo Resmi Sekolah"
                  className="h-14 w-14 shrink-0 object-contain"
                />
                <div className="flex-1 text-center">
                  <h3 className="text-base font-bold uppercase tracking-wide text-slate-900">
                    {data.identity.satuanPendidikan.trim() || DEFAULT_SATUAN_PENDIDIKAN}
                  </h3>
                  {settings.schoolAddress && (
                    <p className="text-[11px] text-slate-600">{settings.schoolAddress}</p>
                  )}
                  <h4 className="mt-1 text-sm font-bold uppercase text-navy-900">
                    PROGRAM TAHUNAN (PROTA) BERBASIS CP, TP &amp; ATP
                  </h4>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-xs text-slate-800 sm:grid-cols-3">
                <p>
                  <span className="font-semibold text-slate-600">Mata Pelajaran:</span>{' '}
                  <strong className="text-slate-900">{data.identity.mataPelajaran || '-'}</strong>
                </p>
                <p>
                  <span className="font-semibold text-slate-600">Fase / Kelas:</span>{' '}
                  <strong className="text-slate-900">{data.identity.faseKelas || '-'}</strong>
                </p>
                <p>
                  <span className="font-semibold text-slate-600">Tahun Ajaran:</span>{' '}
                  <strong className="text-slate-900">{data.identity.tahunAjaran || '-'}</strong>
                </p>
              </div>
            </div>

            {/* Tabel Rekapitulasi Prota */}
            <div className="print-table-wrap overflow-x-auto touch-pan-x">
              <table className="print-table w-full min-w-[780px] border-collapse border border-slate-300 text-left text-xs">
                <thead>
                  <tr className="bg-navy-900 text-white">
                    <th className="w-11 border border-slate-300 px-2 py-2.5 text-center font-semibold">
                      No
                    </th>
                    <th className="w-20 border border-slate-300 px-2 py-2.5 text-center font-semibold">
                      Alur ATP
                    </th>
                    <th className="w-64 border border-slate-300 px-3 py-2.5 font-semibold">
                      CP Terkait (Elemen / Fase)
                    </th>
                    <th className="border border-slate-300 px-3 py-2.5 font-semibold">
                      Tujuan Pembelajaran (Kode &amp; Deskripsi TP)
                    </th>
                    <th className="w-20 border border-slate-300 px-2.5 py-2.5 text-center font-semibold">
                      Alokasi (JP)
                    </th>
                    <th className="w-44 border border-slate-300 px-3 py-2.5 font-semibold">
                      Keterangan
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {renderProtaGroupRows(semester1AtpRows, '1', totalJpSem1)}
                  {renderProtaGroupRows(semester2AtpRows, '2', totalJpSem2)}
                </tbody>
                <tfoot>
                  <tr className="bg-navy-900 text-white">
                    <td
                      colSpan={4}
                      className="border border-slate-300 px-3 py-2.5 text-right text-xs font-bold uppercase tracking-wide"
                    >
                      Total JP Satu Tahun (Sem 1: {totalJpSem1} JP + Sem 2: {totalJpSem2} JP)
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2.5 text-center font-mono text-sm font-bold tabular-nums">
                      {totalJpYear}
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5 text-xs font-semibold">
                      JP
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Print Signature Block */}
            <div className="signature-block print-only mt-8">
              <div className="signature-grid grid grid-cols-2 gap-6 text-center text-xs text-slate-900">
                <div>
                  <p>Mengetahui,</p>
                  <p className="mt-0.5 font-semibold">Kepala Sekolah,</p>
                  <PrincipalSignatureImage settings={settings} align="center" />
                  <p className="font-bold underline">
                    {settings.principalName || '_________________________'}
                  </p>
                  <p>NIP. {settings.principalNip || '-'}</p>
                </div>
                <div>
                  <p>
                    {settings.city || 'Tempat'}, {todayDisplay}
                  </p>
                  <p className="mt-0.5 font-semibold">Guru Kelas / Mata Pelajaran,</p>
                  <div className="h-16" />
                  <p className="font-bold underline">
                    {data.identity.namaGuru.trim() || defaultTeacherName || '_________________________'}
                  </p>
                  <p>NIP. {data.identity.nipGuru.trim() || defaultTeacherNip || '-'}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================ TAB 3: PROMES ============================ */}
      {activeSubTab === 'promes' && (
        <div className="space-y-5">
          {/* Filter & Identitas Terhubung */}
          <div className="no-print rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-navy-900">
                    Identitas &amp; Filter Program Semester (Sesuai Urutan ATP)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('bank')}
                    className="inline-flex items-center gap-1 rounded border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                  >
                    <Layers className="h-3 w-3" />
                    Ubah di Bank CP/TP/ATP
                  </button>
                </div>
                <p className="text-xs text-slate-600">
                  <strong className="text-slate-900">
                    {data.identity.satuanPendidikan.trim() || DEFAULT_SATUAN_PENDIDIKAN}
                  </strong>
                  {' · '}Mapel: <strong className="text-slate-900">{data.identity.mataPelajaran || '-'}</strong>
                  {' · '}Fase/Kelas: <strong className="text-slate-900">{data.identity.faseKelas || '-'}</strong>
                  {' · '}TA: <strong className="text-slate-900">{data.identity.tahunAjaran || '-'}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label htmlFor="promes-semester-select" className="text-xs font-semibold text-slate-700">
                  Pilih Semester:
                </label>
                <select
                  id="promes-semester-select"
                  value={promesSemester}
                  onChange={(e) => setPromesSemester(e.target.value as RencanaSemester)}
                  className="h-10 rounded-lg border border-teal-300 bg-white px-3 text-xs font-bold text-teal-950 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                >
                  <option value="1">Ganjil (Juli – Desember)</option>
                  <option value="2">Genap (Januari – Juni)</option>
                </select>
              </div>
            </div>

            {/* Ringkasan JP & Legenda Warna */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-800">
                  Target: <span className="font-mono">{promesTotals.targetTotal} JP</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 font-semibold text-sky-900">
                  Terjadwal: <span className="font-mono">{promesTotals.scheduledTotal} JP</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-semibold ${
                    getSisaStatusMeta(promesTotals.remainingTotal).className
                  }`}
                >
                  Sisa JP: <span className="font-mono">{promesTotals.remainingTotal} JP</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold">
                <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Hijau: Sisa 0 (Pas)
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-800">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Kuning: Masih Ada Sisa
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-rose-800">
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  Merah: Melebihi Target
                </span>
              </div>
            </div>
          </div>

          {/* Printable Promes Document */}
          <div className="print-card rencanaku-doc rencanaku-promes overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
            {/* Kop Dokumen */}
            <div className="mb-4 border-b-2 border-slate-900 pb-3.5">
              <div className="flex items-center gap-4">
                <img
                  src={getSchoolLogoSrc(settings)}
                  alt="Logo Resmi Sekolah"
                  className="h-14 w-14 shrink-0 object-contain"
                />
                <div className="flex-1 text-center">
                  <h3 className="text-base font-bold uppercase tracking-wide text-slate-900">
                    {data.identity.satuanPendidikan.trim() || DEFAULT_SATUAN_PENDIDIKAN}
                  </h3>
                  {settings.schoolAddress && (
                    <p className="text-[11px] text-slate-600">{settings.schoolAddress}</p>
                  )}
                  <h4 className="mt-1 text-sm font-bold uppercase text-navy-900">
                    PROGRAM SEMESTER (PROMES) — {SEMESTER_LABELS[promesSemester].short.toUpperCase()} ({SEMESTER_LABELS[promesSemester].range.toUpperCase()})
                  </h4>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-xs text-slate-800 sm:grid-cols-3">
                <p>
                  <span className="font-semibold text-slate-600">Mata Pelajaran:</span>{' '}
                  <strong className="text-slate-900">{data.identity.mataPelajaran || '-'}</strong>
                </p>
                <p>
                  <span className="font-semibold text-slate-600">Fase / Kelas:</span>{' '}
                  <strong className="text-slate-900">{data.identity.faseKelas || '-'}</strong>
                </p>
                <p>
                  <span className="font-semibold text-slate-600">Tahun Ajaran:</span>{' '}
                  <strong className="text-slate-900">{data.identity.tahunAjaran || '-'}</strong>
                </p>
              </div>
            </div>

            {activePromesRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-5 py-10 text-center">
                <AlertTriangle className="mx-auto h-7 w-7 text-amber-600" />
                <p className="mt-2 text-sm font-bold text-amber-950">
                  Belum Ada TP/ATP untuk {SEMESTER_LABELS[promesSemester].short}
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs text-amber-800">
                  Baris matriks Promes ditarik otomatis sesuai urutan ATP dari tab Bank CP, TP &amp; ATP. Tambahkan TP untuk {SEMESTER_LABELS[promesSemester].long} terlebih dahulu.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTpSemester(promesSemester);
                    setActiveSubTab('bank');
                  }}
                  className="no-print mt-4 inline-flex h-10 items-center gap-1.5 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah TP di Bank CP, TP &amp; ATP</span>
                </button>
              </div>
            ) : (
              <>
                <p className="no-print mb-2 text-[11px] text-slate-500">
                  Geser tabel ke samping untuk mengisi minggu pada bulan {promesMonths[0]} sampai {promesMonths[5]}. Baris ditampilkan mengikuti urutan ATP.
                </p>
                <div className="print-table-wrap overflow-x-auto touch-pan-x pb-1">
                  <table className="print-table promes-matrix-table w-full min-w-[1480px] border-collapse border border-slate-300 text-left text-[11px]">
                    <thead>
                      <tr className="bg-navy-900 text-white">
                        <th
                          rowSpan={2}
                          className="sticky-col-no w-10 border border-slate-300 bg-navy-900 px-1.5 py-2 text-center font-semibold"
                        >
                          No
                        </th>
                        <th
                          rowSpan={2}
                          className="sticky-col-tp w-64 min-w-[220px] border border-slate-300 bg-navy-900 px-2.5 py-2 font-semibold"
                        >
                          ATP / TP &amp; CP Terkait
                        </th>
                        <th
                          rowSpan={2}
                          className="w-16 border border-slate-300 px-1.5 py-2 text-center font-semibold leading-tight"
                        >
                          Target JP
                        </th>
                        {promesMonths.map((month) => (
                          <th
                            key={month}
                            colSpan={5}
                            className="border border-slate-300 px-1 py-1.5 text-center font-semibold"
                          >
                            {month}
                          </th>
                        ))}
                        <th
                          rowSpan={2}
                          className="w-16 border border-slate-300 px-1.5 py-2 text-center font-semibold leading-tight"
                        >
                          Terjadwal
                        </th>
                        <th
                          rowSpan={2}
                          className="w-20 border border-slate-300 px-1.5 py-2 text-center font-semibold leading-tight"
                        >
                          Sisa JP
                        </th>
                        <th
                          rowSpan={2}
                          className="w-48 min-w-[160px] border border-slate-300 px-2.5 py-2 font-semibold"
                        >
                          Keterangan
                        </th>
                      </tr>
                      <tr className="bg-navy-800 text-white">
                        {promesMonths.map((month) =>
                          WEEKS_PER_MONTH.map((week) => (
                            <th
                              key={`${month}-w${week}`}
                              className="w-9 border border-slate-300 px-0.5 py-1 text-center font-mono text-[10px] font-semibold"
                            >
                              {week}
                            </th>
                          ))
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {activePromesRows.map(({ tp, atpCode, cp }, idx) => {
                        const allocation = data.promesAllocations[tp.id];
                        const scheduled = sumPromesRowWeeks(allocation);
                        const sisa = (Number(tp.alokasiJp) || 0) - scheduled;
                        const statusMeta = getSisaStatusMeta(sisa);

                        return (
                          <tr key={tp.id} className="align-middle odd:bg-white even:bg-slate-50/40">
                            <td className="sticky-col-no border border-slate-300 bg-inherit px-1.5 py-2 text-center font-mono tabular-nums text-slate-700">
                              {idx + 1}
                            </td>
                            <td className="sticky-col-tp border border-slate-300 bg-inherit px-2.5 py-2">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="rounded bg-teal-50 px-1 py-0.5 font-mono text-[9px] font-bold text-teal-900 border border-teal-200">
                                  {atpCode}
                                </span>
                                <span className="rounded bg-navy-50 px-1 py-0.5 font-mono text-[9px] font-bold text-navy-900">
                                  {tp.kodeTp}
                                </span>
                              </div>
                              <p className="mt-0.5 font-semibold leading-snug text-slate-900">
                                {tp.deskripsiTp}
                              </p>
                              <p className="mt-0.5 text-[10px] leading-snug text-slate-500">
                                {cp ? `CP: ${cp.elemen} (${cp.fase})` : 'CP belum terhubung'}
                              </p>
                            </td>
                            <td className="border border-slate-300 px-1.5 py-2 text-center font-mono font-bold tabular-nums text-navy-900">
                              {tp.alokasiJp}
                            </td>

                            {promesMonths.map((month, monthIdx) =>
                              WEEKS_PER_MONTH.map((weekNum) => {
                                const key = makePromesWeekKey(monthIdx, weekNum);
                                const val = allocation?.weeks[key] || 0;
                                return (
                                  <td
                                    key={`${tp.id}-${month}-w${weekNum}`}
                                    className={`border border-slate-300 p-0.5 text-center ${
                                      val > 0 ? 'bg-sky-50/90' : ''
                                    }`}
                                  >
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min={0}
                                      max={999}
                                      aria-label={`${atpCode} ${tp.kodeTp} - ${month} Minggu ${weekNum}`}
                                      value={val > 0 ? val : ''}
                                      onChange={(e) =>
                                        handlePromesCellChange(tp.id, monthIdx, weekNum, e.target.value)
                                      }
                                      placeholder="-"
                                      className={`no-print h-9 w-9 rounded border border-transparent bg-transparent text-center font-mono text-xs tabular-nums focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600/30 ${
                                        val > 0
                                          ? 'font-bold text-sky-900'
                                          : 'text-slate-400 placeholder:text-slate-300'
                                      }`}
                                    />
                                    <span className="print-only font-mono font-semibold tabular-nums">
                                      {val > 0 ? val : ''}
                                    </span>
                                  </td>
                                );
                              })
                            )}

                            <td className="border border-slate-300 bg-sky-50/50 px-1.5 py-2 text-center font-mono font-bold tabular-nums text-sky-950">
                              {scheduled}
                            </td>
                            <td
                              className={`promes-status-cell border px-1.5 py-2 text-center font-mono font-bold tabular-nums ${statusMeta.className}`}
                            >
                              <div>{sisa}</div>
                              <div className="no-print font-sans text-[9px] font-semibold uppercase tracking-wide opacity-80">
                                {statusMeta.badgeText}
                              </div>
                            </td>
                            <td className="border border-slate-300 p-1">
                              <input
                                type="text"
                                aria-label={`Keterangan untuk ${atpCode} ${tp.kodeTp}`}
                                value={allocation?.keterangan || ''}
                                onChange={(e) => handlePromesNoteChange(tp.id, e.target.value)}
                                placeholder="Catatan libur / asesmen..."
                                className="no-print h-9 w-full rounded border border-transparent bg-transparent px-2 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600/30"
                              />
                              <span className="print-only text-[10px] leading-snug">
                                {allocation?.keterangan || ''}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 font-bold text-slate-900">
                        <td
                          colSpan={2}
                          className="sticky-col-no border border-slate-300 bg-slate-100 px-2.5 py-2 text-right uppercase tracking-wide"
                        >
                          Jumlah JP
                        </td>
                        <td className="border border-slate-300 px-1.5 py-2 text-center font-mono tabular-nums text-navy-900">
                          {promesTotals.targetTotal}
                        </td>
                        {promesMonths.map((month, monthIdx) =>
                          WEEKS_PER_MONTH.map((weekNum) => {
                            const key = makePromesWeekKey(monthIdx, weekNum);
                            const sum = promesTotals.perWeek[key] || 0;
                            return (
                              <td
                                key={`tot-${month}-w${weekNum}`}
                                className="border border-slate-300 px-0.5 py-2 text-center font-mono text-[10px] tabular-nums text-slate-700"
                              >
                                {sum > 0 ? sum : ''}
                              </td>
                            );
                          })
                        )}
                        <td className="border border-slate-300 bg-sky-100/70 px-1.5 py-2 text-center font-mono tabular-nums text-sky-950">
                          {promesTotals.scheduledTotal}
                        </td>
                        <td
                          className={`promes-status-cell border px-1.5 py-2 text-center font-mono tabular-nums ${
                            getSisaStatusMeta(promesTotals.remainingTotal).className
                          }`}
                        >
                          {promesTotals.remainingTotal}
                        </td>
                        <td className="border border-slate-300 px-2 py-2 text-[10px] font-medium text-slate-600">
                          Total JP
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            )}

            {/* Print Signature Block */}
            <div className="signature-block print-only mt-8">
              <div className="signature-grid grid grid-cols-2 gap-6 text-center text-xs text-slate-900">
                <div>
                  <p>Mengetahui,</p>
                  <p className="mt-0.5 font-semibold">Kepala Sekolah,</p>
                  <PrincipalSignatureImage settings={settings} align="center" />
                  <p className="font-bold underline">
                    {settings.principalName || '_________________________'}
                  </p>
                  <p>NIP. {settings.principalNip || '-'}</p>
                </div>
                <div>
                  <p>
                    {settings.city || 'Tempat'}, {todayDisplay}
                  </p>
                  <p className="mt-0.5 font-semibold">Guru Kelas / Mata Pelajaran,</p>
                  <div className="h-16" />
                  <p className="font-bold underline">
                    {data.identity.namaGuru.trim() || defaultTeacherName || '_________________________'}
                  </p>
                  <p>NIP. {data.identity.nipGuru.trim() || defaultTeacherNip || '-'}</p>
                </div>
              </div>
            </div>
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
