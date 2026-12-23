import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  FilePenLine,
  History,
  Image as ImageIcon,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  applyClassificationCodeToNumber,
  buildLetterNumber,
  DEFAULT_LETTER_FORMAT,
  DEFAULT_LETTERHEAD_CONFIG,
  formatLetterDateId,
  getLetterTemplateById,
  LETTER_TEMPLATES,
  MARGIN_PRESET_SPECS,
  PAPER_SIZE_SPECS,
  parseCollectiveTables,
  SAMPLE_LETTER_NUMBER,
  serializeCollectiveTables,
  type CollectiveTable,
  type CollectiveTableRow,
  type LetterDraftSnapshot,
  type LetterFieldSchema,
  type LetterFontSize,
  type LetterFormatSettings,
  type LetterheadConfig,
  type LetterLineHeight,
  type LetterMarginPreset,
  type LetterPaperSize,
  type LetterTemplateId,
} from '../data/letterTemplates';
import {
  PERMENDAGRI_83_CODES,
  PERMENDAGRI_83_GROUPS,
  type PermendagriGroupFilter,
} from '../data/permendagri83Codes';
import { downloadGeneratedLetterPdf } from '../utils/generatedLetterPdf';
import {
  clearCustomLetterheadConfig,
  deleteLetterHistorySnapshot,
  loadActiveLetterWorkspace,
  loadLetterheadConfig,
  loadLetterHistory,
  saveActiveLetterWorkspace,
  saveLetterheadConfig,
  saveLetterHistorySnapshot,
} from '../utils/letterStorage';
import { compressSchoolMediaImage, getSchoolLogoSrc } from '../utils/schoolMedia';
import {
  PEMDA_SAMBAS_LOGO_URL,
  type Model8355Entry,
  type SchoolLetter,
  type SchoolSettings,
  type Student,
  type TeacherItem,
} from '../types';
import { LetterPaperPreview } from './LetterPaperPreview';
import { useToast } from './Toast';

interface GeneratorSuratViewProps {
  settings: SchoolSettings;
  allStudents: Student[];
  teachersList: TeacherItem[];
  schoolLetters: SchoolLetter[];
  model8355ByStudent?: Record<string, Model8355Entry>;
  onOpenArchive?: () => void;
}

function buildInitialValuesByTemplate(
  settings: SchoolSettings
): Record<LetterTemplateId, Record<string, string>> {
  const result = {} as Record<LetterTemplateId, Record<string, string>>;
  for (const tpl of LETTER_TEMPLATES) {
    result[tpl.id] = {
      ...tpl.defaultValues,
      penandatangan: settings.principalName || tpl.defaultValues.penandatangan || '',
      nip_penandatangan: settings.principalNip || tpl.defaultValues.nip_penandatangan || '',
    };
  }
  return result;
}

function formatSavedTimestamp(ms: number): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

function loadInitialLetterhead(settings: SchoolSettings): LetterheadConfig {
  const loaded = loadLetterheadConfig({
    ...DEFAULT_LETTERHEAD_CONFIG,
    logoPemdaUrl: PEMDA_SAMBAS_LOGO_URL,
    logoSekolahUrl: getSchoolLogoSrc(settings),
  });
  // Upgrade legacy placeholder defaults cleanly to the real reference values
  const hasLegacyPlaceholder =
    loaded.npsn === '30100XXX' ||
    loaded.nss === '10113010XXXX' ||
    loaded.kontak.includes('sdn06nyiurmelambai@gmail.com');
  if (hasLegacyPlaceholder) {
    const upgraded: LetterheadConfig = {
      ...DEFAULT_LETTERHEAD_CONFIG,
      logoPemdaUrl: loaded.logoPemdaUrl || PEMDA_SAMBAS_LOGO_URL,
      logoSekolahUrl: loaded.logoSekolahUrl || getSchoolLogoSrc(settings),
    };
    saveLetterheadConfig(upgraded);
    return upgraded;
  }
  return loaded;
}

export const GeneratorSuratView: React.FC<GeneratorSuratViewProps> = ({
  settings,
  allStudents,
  teachersList,
  schoolLetters,
  model8355ByStudent,
  onOpenArchive,
}) => {
  const { showToast } = useToast();

  const initialWorkspace = useMemo(() => loadActiveLetterWorkspace(), []);

  const [templateId, setTemplateId] = useState<LetterTemplateId>(
    initialWorkspace?.templateId || 'keterangan'
  );
  const [valuesByTemplate, setValuesByTemplate] = useState<
    Record<LetterTemplateId, Record<string, string>>
  >(() => {
    const base = buildInitialValuesByTemplate(settings);
    if (!initialWorkspace?.valuesByTemplate) return base;
    for (const tpl of LETTER_TEMPLATES) {
      const saved = initialWorkspace.valuesByTemplate[tpl.id];
      if (saved && typeof saved === 'object') {
        base[tpl.id] = { ...base[tpl.id], ...saved };
      }
    }
    return base;
  });

  const [manualBodyEnabled, setManualBodyEnabled] = useState<boolean>(
    Boolean(initialWorkspace?.manualBodyEnabled)
  );
  const [manualBody, setManualBody] = useState<string>(initialWorkspace?.manualBody || '');
  const [format, setFormat] = useState<LetterFormatSettings>(
    initialWorkspace?.format || DEFAULT_LETTER_FORMAT
  );
  const [letterhead, setLetterhead] = useState<LetterheadConfig>(() =>
    loadInitialLetterhead(settings)
  );

  const [mobileTab, setMobileTab] = useState<'form' | 'preview'>('form');
  const [showTemplateMenu, setShowTemplateMenu] = useState(false);
  const [showFormatPanel, setShowFormatPanel] = useState(false);
  const [showCodeRef, setShowCodeRef] = useState(false);
  const [codeSearch, setCodeSearch] = useState('');
  const [codeGroup, setCodeGroup] = useState<PermendagriGroupFilter>('Semua');
  const [showKopEditor, setShowKopEditor] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState<LetterDraftSnapshot[]>(() =>
    loadLetterHistory()
  );
  const [historySearch, setHistorySearch] = useState('');
  const [zoomMode, setZoomMode] = useState<'fit' | '75' | '100'>('fit');
  const [previewContainerWidth, setPreviewContainerWidth] = useState<number>(680);
  const [lastAutoSavedMs, setLastAutoSavedMs] = useState<number | null>(
    initialWorkspace?.updatedAtMs ?? null
  );
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [uploadingLogoSide, setUploadingLogoSide] = useState<'pemda' | 'sekolah' | null>(null);

  const previewOuterRef = useRef<HTMLDivElement | null>(null);
  const pemdaFileRef = useRef<HTMLInputElement | null>(null);
  const sekolahFileRef = useRef<HTMLInputElement | null>(null);

  const activeTemplate = useMemo(() => getLetterTemplateById(templateId), [templateId]);
  const activeValues = valuesByTemplate[templateId] || activeTemplate.defaultValues;

  // Fill blank signer fields when school settings load asynchronously
  useEffect(() => {
    if (!settings.principalName && !settings.principalNip) return;
    setValuesByTemplate((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const tpl of LETTER_TEMPLATES) {
        const cur = prev[tpl.id] || {};
        if (!cur.penandatangan?.trim() && settings.principalName) {
          next[tpl.id] = {
            ...cur,
            penandatangan: settings.principalName,
            nip_penandatangan: cur.nip_penandatangan?.trim()
              ? cur.nip_penandatangan
              : settings.principalNip || '',
          };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [settings.principalName, settings.principalNip]);

  // Auto-save active draft locally for offline resilience
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const now = Date.now();
      const ok = saveActiveLetterWorkspace({
        templateId,
        valuesByTemplate,
        manualBodyEnabled,
        manualBody,
        format,
        updatedAtMs: now,
      });
      if (ok) setLastAutoSavedMs(now);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [templateId, valuesByTemplate, manualBodyEnabled, manualBody, format]);

  // Responsive preview scaling
  useEffect(() => {
    const el = previewOuterRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width;
      if (width && width > 120) {
        setPreviewContainerWidth(width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [mobileTab]);

  const templateCtx = useMemo(
    () => ({
      schoolName: letterhead.namaSekolah
        ? letterhead.namaSekolah
            .toLowerCase()
            .replace(/\b\w/g, (c) => c.toUpperCase())
            .replace(/\bSd\b/g, 'SD')
            .replace(/\bSdn\b/g, 'SDN')
        : 'Sekolah Dasar Negeri 06 Nyiur Melambai',
      schoolCity: letterhead.kotaSurat || 'Jelu Air',
      schoolAddress: letterhead.alamat || DEFAULT_LETTERHEAD_CONFIG.alamat,
      formattedDate: formatLetterDateId(activeValues.tanggal_surat || ''),
    }),
    [letterhead, activeValues.tanggal_surat]
  );

  const structuredContent = useMemo(
    () => activeTemplate.buildContent(activeValues, templateCtx),
    [activeTemplate, activeValues, templateCtx]
  );

  const generatedPlainBody = useMemo(
    () => activeTemplate.buildPlainBody(activeValues, templateCtx),
    [activeTemplate, activeValues, templateCtx]
  );

  const computedPreviewScale = useMemo(() => {
    if (zoomMode === '100') return 1;
    if (zoomMode === '75') return 0.75;
    const paperPx = PAPER_SIZE_SPECS[format.paperSize].widthMm * 3.7795275591;
    const available = Math.max(260, previewContainerWidth - 32);
    return Math.min(1, Math.max(0.36, available / paperPx));
  }, [zoomMode, previewContainerWidth, format.paperSize]);

  const sortedStudents = useMemo(
    () =>
      [...allStudents].sort(
        (a, b) =>
          (a.className || '').localeCompare(b.className || '') ||
          (a.name || '').localeCompare(b.name || '')
      ),
    [allStudents]
  );

  const sortedTeachers = useMemo(
    () => [...teachersList].sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [teachersList]
  );

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    for (const s of allStudents) {
      if (s.className?.trim()) set.add(s.className.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'id'));
  }, [allStudents]);

  const collectiveTables = useMemo(
    () =>
      templateId === 'keterangan-kolektif'
        ? parseCollectiveTables(activeValues.daftar_tabel_json, activeValues.daftar_siswa_json)
        : [],
    [templateId, activeValues.daftar_tabel_json, activeValues.daftar_siswa_json]
  );

  const suggestedNextNumber = useMemo(() => {
    const year = String(new Date().getFullYear());
    const outgoingCount = schoolLetters.filter(
      (l) => l.letterType === 'Surat Keluar' && (l.letterDate || '').startsWith(year)
    ).length;
    return buildLetterNumber(
      activeTemplate.defaultClassificationCode,
      outgoingCount > 0 ? outgoingCount + 1 : 1,
      activeTemplate.id === 'tugas' || activeTemplate.id === 'rekomendasi' ? 'dot' : 'dash'
    );
  }, [schoolLetters, activeTemplate]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return historyItems;
    return historyItems.filter(
      (item) =>
        item.templateLabel.toLowerCase().includes(q) ||
        item.nomorSurat.toLowerCase().includes(q) ||
        item.summaryTitle.toLowerCase().includes(q) ||
        item.paperSize.toLowerCase().includes(q)
    );
  }, [historyItems, historySearch]);

  const filteredPermendagriCodes = useMemo(() => {
    const q = codeSearch.trim().toLowerCase();
    return PERMENDAGRI_83_CODES.filter((item) => {
      if (codeGroup === 'Favorit Sekolah' && !item.priority) return false;
      if (
        codeGroup !== 'Semua' &&
        codeGroup !== 'Favorit Sekolah' &&
        item.group !== codeGroup
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        (item.note || '').toLowerCase().includes(q)
      );
    });
  }, [codeSearch, codeGroup]);

  const updateFieldValue = (key: string, value: string) => {
    setValuesByTemplate((prev) => ({
      ...prev,
      [templateId]: {
        ...(prev[templateId] || activeTemplate.defaultValues),
        [key]: value,
      },
    }));
  };

  const setCollectiveTablesState = (tables: CollectiveTable[]) => {
    setValuesByTemplate((prev) => ({
      ...prev,
      [templateId]: {
        ...(prev[templateId] || activeTemplate.defaultValues),
        daftar_tabel_json: serializeCollectiveTables(tables),
        daftar_siswa_json: '[]',
      },
    }));
  };

  const mapStudentToRowCells = (stu: Student, columns: string[]): string[] => {
    const m8355 = model8355ByStudent?.[stu.id];
    const birthDateText = m8355?.birthDate ? formatLetterDateId(m8355.birthDate) : '';
    const ttlText = [m8355?.birthPlace, birthDateText].filter(Boolean).join(', ');
    const genderLabel =
      m8355?.gender === 'P' ? 'Perempuan' : m8355?.gender === 'L' ? 'Laki-laki' : '';
    const parentName = m8355?.motherName || m8355?.fatherName || m8355?.parentName || '';

    return columns.map((col) => {
      const lower = col.toLowerCase();
      if (lower.includes('ibu') || lower.includes('ayah') || lower.includes('orang tua') || lower.includes('wali')) {
        return parentName;
      }
      if (lower.includes('nama')) return stu.name || '';
      if (lower.includes('nisn')) return stu.nisn || stu.nis || '';
      if (lower.includes('nis')) return stu.nis || stu.nisn || '';
      if (lower.includes('kelas') || lower.includes('tingkat')) return stu.className || '';
      if (lower.includes('lahir') || lower.includes('ttl')) return ttlText;
      if (lower.includes('kelamin') || lower === 'jk' || lower === 'l/p') return genderLabel;
      if (lower.includes('keterangan') || lower === 'ket') return 'Aktif / Aktivasi PIP';
      return '';
    });
  };

  const handleAddCollectiveColumn = (tableId: string) => {
    setCollectiveTablesState(
      collectiveTables.map((t) => {
        if (t.id !== tableId) return t;
        const nextCols = [...t.columns, `Kolom ${t.columns.length + 1}`];
        const nextRows = t.rows.map((r) => ({ ...r, cells: [...r.cells, ''] }));
        return { ...t, columns: nextCols, rows: nextRows };
      })
    );
  };

  const handleUpdateCollectiveTableTitle = (tableId: string, title: string) => {
    setCollectiveTablesState(
      collectiveTables.map((t) => (t.id === tableId ? { ...t, title } : t))
    );
  };

  const handleRenameCollectiveColumn = (tableId: string, colIdx: number, name: string) => {
    setCollectiveTablesState(
      collectiveTables.map((t) => {
        if (t.id !== tableId) return t;
        const nextCols = t.columns.map((c, idx) => (idx === colIdx ? name : c));
        return { ...t, columns: nextCols };
      })
    );
  };

  const handleRemoveCollectiveColumn = (tableId: string, colIdx: number) => {
    setCollectiveTablesState(
      collectiveTables.map((t) => {
        if (t.id !== tableId || t.columns.length <= 1) return t;
        const nextCols = t.columns.filter((_, idx) => idx !== colIdx);
        const nextRows = t.rows.map((r) => ({
          ...r,
          cells: r.cells.filter((_, idx) => idx !== colIdx),
        }));
        return { ...t, columns: nextCols, rows: nextRows };
      })
    );
  };

  const handleAddCollectiveManualRow = (tableId: string) => {
    setCollectiveTablesState(
      collectiveTables.map((t) => {
        if (t.id !== tableId) return t;
        const newRow: CollectiveTableRow = {
          id: `col_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          cells: t.columns.map((col) =>
            col.toLowerCase().includes('keterangan') || col.toLowerCase() === 'ket'
              ? 'Aktif / Aktivasi PIP'
              : ''
          ),
        };
        return { ...t, rows: [...t.rows, newRow] };
      })
    );
  };

  const handleAddCollectiveStudent = (tableId: string, studentId: string) => {
    const stu = sortedStudents.find((s) => s.id === studentId);
    const tbl = collectiveTables.find((t) => t.id === tableId);
    if (!stu || !tbl) return;
    const nameColIdx = tbl.columns.findIndex((c) => c.toLowerCase().includes('nama') && !c.toLowerCase().includes('ibu') && !c.toLowerCase().includes('ayah') && !c.toLowerCase().includes('orang'));
    const nisnColIdx = tbl.columns.findIndex((c) => c.toLowerCase().includes('nisn'));
    const stuNameKey = (stu.name || '').trim().toLowerCase();
    const stuNisnKey = (stu.nisn || stu.nis || '').trim().toLowerCase();

    const exists =
      nameColIdx >= 0 &&
      tbl.rows.some((r) => {
        const sameName = (r.cells[nameColIdx] || '').trim().toLowerCase() === stuNameKey;
        const sameNisn =
          nisnColIdx < 0 || (r.cells[nisnColIdx] || '').trim().toLowerCase() === stuNisnKey;
        return sameName && sameNisn;
      });
    if (exists) {
      showToast(`${stu.name} sudah ada di dalam tabel ini.`, 'info');
      return;
    }

    const newRow: CollectiveTableRow = {
      id: `col_${stu.id}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      cells: mapStudentToRowCells(stu, tbl.columns),
    };
    setCollectiveTablesState(
      collectiveTables.map((t) => (t.id === tableId ? { ...t, rows: [...t.rows, newRow] } : t))
    );
    showToast(`${stu.name} ditambahkan ke tabel.`, 'success');
  };

  const handleAddCollectiveClass = (tableId: string, className: string) => {
    const tbl = collectiveTables.find((t) => t.id === tableId);
    if (!className || !tbl) return;
    const nameColIdx = tbl.columns.findIndex((c) => c.toLowerCase().includes('nama') && !c.toLowerCase().includes('ibu') && !c.toLowerCase().includes('ayah') && !c.toLowerCase().includes('orang'));
    const nisnColIdx = tbl.columns.findIndex((c) => c.toLowerCase().includes('nisn'));

    const existingKeys = new Set(
      tbl.rows.map(
        (r) =>
          `${nameColIdx >= 0 ? (r.cells[nameColIdx] || '').trim().toLowerCase() : ''}|${nisnColIdx >= 0 ? (r.cells[nisnColIdx] || '').trim().toLowerCase() : ''}`
      )
    );
    const additions: CollectiveTableRow[] = [];
    for (const stu of sortedStudents) {
      if ((stu.className || '').trim() !== className) continue;
      const key = `${nameColIdx >= 0 ? (stu.name || '').trim().toLowerCase() : ''}|${nisnColIdx >= 0 ? (stu.nisn || stu.nis || '').trim().toLowerCase() : ''}`;
      if (nameColIdx >= 0 && existingKeys.has(key)) continue;
      existingKeys.add(key);
      additions.push({
        id: `col_${stu.id}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        cells: mapStudentToRowCells(stu, tbl.columns),
      });
    }
    if (additions.length === 0) {
      showToast(`Seluruh siswa ${className} sudah ada di dalam tabel.`, 'info');
      return;
    }
    setCollectiveTablesState(
      collectiveTables.map((t) =>
        t.id === tableId ? { ...t, rows: [...t.rows, ...additions] } : t
      )
    );
    showToast(`${additions.length} siswa dari ${className} ditambahkan.`, 'success');
  };

  const handleUpdateCollectiveCell = (
    tableId: string,
    rowId: string,
    colIdx: number,
    value: string
  ) => {
    setCollectiveTablesState(
      collectiveTables.map((t) => {
        if (t.id !== tableId) return t;
        return {
          ...t,
          rows: t.rows.map((r) => {
            if (r.id !== rowId) return r;
            const nextCells = t.columns.map((_, idx) => (idx === colIdx ? value : r.cells[idx] ?? ''));
            return { ...r, cells: nextCells };
          }),
        };
      })
    );
  };

  const handleRemoveCollectiveRow = (tableId: string, rowId: string) => {
    setCollectiveTablesState(
      collectiveTables.map((t) =>
        t.id === tableId ? { ...t, rows: t.rows.filter((r) => r.id !== rowId) } : t
      )
    );
  };

  const handleClearCollectiveTableRows = (tableId: string) => {
    setCollectiveTablesState(
      collectiveTables.map((t) => (t.id === tableId ? { ...t, rows: [] } : t))
    );
    showToast('Baris data pada tabel dikosongkan.', 'info');
  };

  const handleTemplateSwitch = (nextId: LetterTemplateId) => {
    setTemplateId(nextId);
    if (manualBodyEnabled) {
      const nextTpl = getLetterTemplateById(nextId);
      const nextVals = valuesByTemplate[nextId] || nextTpl.defaultValues;
      setManualBody(
        nextTpl.buildPlainBody(nextVals, {
          ...templateCtx,
          formattedDate: formatLetterDateId(nextVals.tanggal_surat || ''),
        })
      );
    }
  };

  const handleToggleManualBody = () => {
    if (!manualBodyEnabled) {
      setManualBody(generatedPlainBody);
      setManualBodyEnabled(true);
    } else {
      setManualBodyEnabled(false);
    }
  };

  const handleResetManualBody = () => {
    setManualBody(generatedPlainBody);
    showToast('Isi manual disinkronkan ulang dari form.', 'info');
  };

  const handleSaveDraftSnapshot = () => {
    const now = Date.now();
    const id = `draft_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const snapshot: LetterDraftSnapshot = {
      id,
      templateId,
      templateLabel: activeTemplate.name,
      nomorSurat: activeValues.nomor_surat?.trim() || SAMPLE_LETTER_NUMBER,
      summaryTitle: activeTemplate.getSummaryTitle(activeValues),
      paperSize: format.paperSize,
      values: { ...activeValues },
      manualBodyEnabled,
      manualBody: manualBodyEnabled ? manualBody : generatedPlainBody,
      format: { ...format },
      savedAtMs: now,
    };
    const { ok, items } = saveLetterHistorySnapshot(snapshot);
    setHistoryItems(items);
    if (ok) {
      showToast('Draft surat tersimpan di riwayat lokal perangkat.', 'success');
    } else {
      showToast('Gagal menyimpan draft. Penyimpanan browser penuh.', 'error');
    }
  };

  const handleLoadSnapshot = (snapshot: LetterDraftSnapshot) => {
    setTemplateId(snapshot.templateId);
    setValuesByTemplate((prev) => ({
      ...prev,
      [snapshot.templateId]: {
        ...getLetterTemplateById(snapshot.templateId).defaultValues,
        ...snapshot.values,
      },
    }));
    setManualBodyEnabled(Boolean(snapshot.manualBodyEnabled));
    setManualBody(snapshot.manualBody || '');
    setFormat({ ...DEFAULT_LETTER_FORMAT, ...snapshot.format });
    setHistoryOpen(false);
    showToast(`Draft "${snapshot.summaryTitle}" dimuat.`, 'success');
  };

  const handleDeleteSnapshot = (id: string) => {
    const { ok, items } = deleteLetterHistorySnapshot(id);
    setHistoryItems(items);
    if (ok) {
      showToast('Snapshot dihapus dari riwayat lokal.', 'info');
    }
  };

  const handleResetCurrentForm = () => {
    setValuesByTemplate((prev) => ({
      ...prev,
      [templateId]: {
        ...activeTemplate.defaultValues,
        nomor_surat: suggestedNextNumber,
        penandatangan: settings.principalName || '',
        nip_penandatangan: settings.principalNip || '',
      },
    }));
    setManualBodyEnabled(false);
    setManualBody('');
    showToast(`Formulir ${activeTemplate.name} direset.`, 'info');
  };

  const handleUpdateLetterhead = (patch: Partial<LetterheadConfig>) => {
    setLetterhead((prev) => {
      const next = { ...prev, ...patch };
      saveLetterheadConfig(next);
      return next;
    });
  };

  const handleResetLetterhead = () => {
    clearCustomLetterheadConfig();
    const fresh: LetterheadConfig = {
      ...DEFAULT_LETTERHEAD_CONFIG,
      logoPemdaUrl: PEMDA_SAMBAS_LOGO_URL,
      logoSekolahUrl: getSchoolLogoSrc(settings),
    };
    setLetterhead(fresh);
    showToast('Konfigurasi kop dikembalikan ke referensi default.', 'info');
  };

  const handleLogoUpload = async (side: 'pemda' | 'sekolah', file: File | null) => {
    if (!file) return;
    setUploadingLogoSide(side);
    try {
      const { dataUrl } = await compressSchoolMediaImage(file, {
        maxWidth: 320,
        maxHeight: 320,
        maxDataUrlLength: 160_000,
        preserveTransparency: true,
      });
      if (side === 'pemda') {
        handleUpdateLetterhead({ logoPemdaUrl: dataUrl });
      } else {
        handleUpdateLetterhead({ logoSekolahUrl: dataUrl });
      }
      showToast(
        side === 'pemda' ? 'Logo Pemda (kiri) diperbarui.' : 'Logo Sekolah (kanan) diperbarui.',
        'success'
      );
    } catch {
      showToast('Gagal memuat berkas gambar logo.', 'error');
    } finally {
      setUploadingLogoSide(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const cleanNomor = (activeValues.nomor_surat || 'Surat').replace(/[/\\:*?"<>|]/g, '-');
      const savedName = await downloadGeneratedLetterPdf({
        filename: `${activeTemplate.shortName}_${cleanNomor}`,
        letterhead,
        content: structuredContent,
        format,
        manualBodyEnabled,
        manualBody,
        schoolSettings: settings,
      });
      showToast(`PDF berhasil diunduh: ${savedName}`, 'success');
    } catch {
      showToast('Gagal membuat file PDF. Silakan coba kembali.', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const renderQuickPick = (field: LetterFieldSchema) => {
    if (field.quickPick === 'student' && sortedStudents.length > 0) {
      return (
        <select
          aria-label="Pilih dari data siswa"
          defaultValue=""
          onChange={(e) => {
            const stu = sortedStudents.find((s) => s.id === e.target.value);
            if (!stu) return;
            const m8355 = model8355ByStudent?.[stu.id];
            const birthDateText = m8355?.birthDate ? formatLetterDateId(m8355.birthDate) : '';
            const ttlText = [m8355?.birthPlace, birthDateText].filter(Boolean).join(', ');
            const nisNisn = [stu.nis, stu.nisn].filter(Boolean).join(' / ');
            const genderLabel =
              m8355?.gender === 'P'
                ? 'Perempuan'
                : m8355?.gender === 'L'
                  ? 'Laki - Laki'
                  : '';
            const parentName = m8355?.fatherName || m8355?.motherName || m8355?.parentName || '';

            setValuesByTemplate((prev) => {
              const cur = prev[templateId] || activeTemplate.defaultValues;
              if (templateId === 'pindah') {
                return {
                  ...prev,
                  [templateId]: {
                    ...cur,
                    nama_siswa: stu.name || '',
                    ttl_siswa: ttlText || cur.ttl_siswa || '',
                    nis_nisn: nisNisn || cur.nis_nisn || '',
                    jenis_kelamin: genderLabel || cur.jenis_kelamin || 'Laki - Laki',
                    tingkat_kelas: stu.className || cur.tingkat_kelas || '',
                    nama_orangtua: parentName || cur.nama_orangtua || '',
                  },
                };
              }
              return {
                ...prev,
                [templateId]: {
                  ...cur,
                  nama_siswa: stu.name || '',
                  nisn: stu.nisn || stu.nis || '',
                  kelas: stu.className || '',
                },
              };
            });
            e.target.value = '';
          }}
          className="h-7 max-w-[175px] rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
        >
          <option value="">Ambil dari Siswa...</option>
          {sortedStudents.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.className})
            </option>
          ))}
        </select>
      );
    }

    if (field.quickPick === 'teacher' && sortedTeachers.length > 0) {
      return (
        <select
          aria-label="Pilih dari data PTK"
          defaultValue=""
          onChange={(e) => {
            const t = sortedTeachers.find((item) => item.id === e.target.value);
            if (!t) return;
            setValuesByTemplate((prev) => ({
              ...prev,
              [templateId]: {
                ...(prev[templateId] || activeTemplate.defaultValues),
                nama_pegawai: t.name || '',
                nip: t.nip || '',
                jabatan: t.position || (t.assignedClass ? `Wali ${t.assignedClass}` : 'Guru'),
              },
            }));
            e.target.value = '';
          }}
          className="h-7 max-w-[175px] rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
        >
          <option value="">Ambil dari PTK...</option>
          {sortedTeachers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      );
    }

    if (field.quickPick === 'signer' && (settings.principalName || sortedTeachers.length > 0)) {
      return (
        <select
          aria-label="Pilih penandatangan"
          defaultValue=""
          onChange={(e) => {
            const val = e.target.value;
            if (val === '__kepsek__') {
              setValuesByTemplate((prev) => ({
                ...prev,
                [templateId]: {
                  ...(prev[templateId] || activeTemplate.defaultValues),
                  penandatangan: settings.principalName || '',
                  nip_penandatangan: settings.principalNip || '',
                },
              }));
            } else {
              const t = sortedTeachers.find((item) => item.id === val);
              if (t) {
                setValuesByTemplate((prev) => ({
                  ...prev,
                  [templateId]: {
                    ...(prev[templateId] || activeTemplate.defaultValues),
                    penandatangan: t.name || '',
                    nip_penandatangan: t.nip || '',
                  },
                }));
              }
            }
            e.target.value = '';
          }}
          className="h-7 max-w-[160px] rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
        >
          <option value="">Pilih Pejabat...</option>
          {settings.principalName && <option value="__kepsek__">Kepala Sekolah</option>}
          {sortedTeachers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      );
    }

    return null;
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      {/* Header Toolbar */}
      <div className="no-print rounded-xl border border-teal-900/15 bg-gradient-to-r from-navy-900 via-[#103354] to-teal-900 px-5 py-4 text-white shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-teal-200">
              <FilePenLine className="h-4 w-4 shrink-0" />
              <span className="text-xs font-medium">Administrasi Sekolah · Template Statis</span>
            </div>
            <h2 className="mt-0.5 text-lg font-bold tracking-tight text-white">
              Generator Surat
            </h2>
            <p className="mt-0.5 text-xs text-blue-100/85 tabular-nums">
              {PAPER_SIZE_SPECS[format.paperSize].label} ({PAPER_SIZE_SPECS[format.paperSize].dimLabel})
              <span aria-hidden="true"> · </span>
              Penyimpanan lokal siap luring
              {lastAutoSavedMs && (
                <>
                  <span aria-hidden="true"> · </span>
                  Tersimpan otomatis {formatSavedTimestamp(lastAutoSavedMs)}
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenArchive && (
              <button
                type="button"
                onClick={onOpenArchive}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>Arsip Surat</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <History className="h-3.5 w-3.5" />
              <span>Riwayat Lokal ({historyItems.length})</span>
            </button>
            <button
              type="button"
              onClick={handleSaveDraftSnapshot}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/15 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/25"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Simpan Draft</span>
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-white px-3.5 text-xs font-bold text-navy-900 shadow-xs transition-colors hover:bg-teal-50 disabled:opacity-65"
            >
              {downloadingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>{downloadingPdf ? 'Menyiapkan...' : 'Download PDF'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Tab Switcher */}
      <div className="no-print flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('form')}
          className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
            mobileTab === 'form'
              ? 'bg-white text-navy-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FilePenLine className="h-3.5 w-3.5" />
          <span>Isi &amp; Format</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
            mobileTab === 'preview'
              ? 'bg-white text-navy-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Preview</span>
        </button>
      </div>

      {/* Desktop 2-Column Workspace */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(370px,445px)_minmax(0,1fr)]">
        {/* LEFT COLUMN: Form & Format Controls */}
        <div
          className={`no-print space-y-4 ${mobileTab === 'form' ? 'block' : 'hidden lg:block'}`}
        >
          {/* 1. Template Selector (collapsible vertical list) */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-2 px-4 py-3">
              <button
                type="button"
                onClick={() => setShowTemplateMenu((v) => !v)}
                aria-expanded={showTemplateMenu}
                className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-navy-900">Pilih Jenis Surat</h3>
                  <p className="truncate text-xs text-slate-600">
                    {activeTemplate.name}
                    <span aria-hidden="true"> · </span>
                    <span className="text-slate-500">Klik untuk ganti</span>
                  </p>
                </div>
                {showTemplateMenu ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                )}
              </button>
              <button
                type="button"
                onClick={handleResetCurrentForm}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-navy-900"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </div>

            {showTemplateMenu && (
              <div className="flex flex-col space-y-1 border-t border-slate-100 p-2">
                {LETTER_TEMPLATES.map((tpl) => {
                  const active = tpl.id === templateId;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        handleTemplateSwitch(tpl.id);
                        setShowTemplateMenu(false);
                      }}
                      className={`flex w-full items-start justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'bg-teal-50 text-teal-950'
                          : 'text-slate-700 hover:bg-slate-50 hover:text-navy-900'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold">{tpl.name}</p>
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                          {tpl.description}
                        </p>
                      </div>
                      {active && <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* 2. Format & Paper Controls (hidden by default, click to expand) */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setShowFormatPanel((v) => !v)}
              aria-expanded={showFormatPanel}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
            >
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-navy-900">Format &amp; Kertas</h3>
                <p className="truncate text-xs text-slate-500 tabular-nums">
                  {PAPER_SIZE_SPECS[format.paperSize].label}
                  <span aria-hidden="true"> · </span>
                  {format.fontSizePt}pt
                  <span aria-hidden="true"> · </span>
                  Spasi {format.lineHeight}
                  <span aria-hidden="true"> · </span>
                  Margin {MARGIN_PRESET_SPECS[format.marginPreset].label}
                  <span aria-hidden="true"> · </span>
                  {format.showKop ? 'Kop Aktif' : 'Tanpa Kop'}
                </p>
              </div>
              {showFormatPanel ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
              )}
            </button>

            {showFormatPanel && (
              <div className="space-y-3 border-t border-slate-100 p-4">
              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-600">
                  Ukuran Kertas
                </span>
                <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
                  {(['A4', 'F4'] as LetterPaperSize[]).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setFormat((prev) => ({ ...prev, paperSize: size }))}
                      className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                        format.paperSize === size
                          ? 'bg-white text-navy-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {PAPER_SIZE_SPECS[size].label} (
                      {PAPER_SIZE_SPECS[size].dimLabel.replace(' mm', '')})
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">
                    Ukuran Font
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                    {([10, 11, 12] as LetterFontSize[]).map((pt) => (
                      <button
                        key={pt}
                        type="button"
                        onClick={() => setFormat((prev) => ({ ...prev, fontSizePt: pt }))}
                        className={`rounded-md py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                          format.fontSizePt === pt
                            ? 'bg-white text-navy-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {pt}pt
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">
                    Spasi Baris
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                    {([1.0, 1.15, 1.5] as LetterLineHeight[]).map((lh) => (
                      <button
                        key={lh}
                        type="button"
                        onClick={() => setFormat((prev) => ({ ...prev, lineHeight: lh }))}
                        className={`rounded-md py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                          format.lineHeight === lh
                            ? 'bg-white text-navy-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {lh.toFixed(lh === 1.15 ? 2 : 1)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-600">Margin</span>
                <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
                  {(['standar', 'sempit'] as LetterMarginPreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFormat((prev) => ({ ...prev, marginPreset: preset }))}
                      className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        format.marginPreset === preset
                          ? 'bg-white text-navy-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {MARGIN_PRESET_SPECS[preset].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <label className="flex cursor-pointer items-center justify-between gap-3 text-xs font-medium text-slate-700">
                  <span>Tampilkan Kop Sekolah</span>
                  <input
                    type="checkbox"
                    checked={format.showKop}
                    onChange={(e) =>
                      setFormat((prev) => ({ ...prev, showKop: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                </label>

                {settings.ttdKepsek && (
                  <label className="flex cursor-pointer items-center justify-between gap-3 text-xs font-medium text-slate-700">
                    <span>Sertakan TTD &amp; Stempel Digital Kepsek</span>
                    <input
                      type="checkbox"
                      checked={format.showPrincipalSignature}
                      onChange={(e) =>
                        setFormat((prev) => ({
                          ...prev,
                          showPrincipalSignature: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                  </label>
                )}
              </div>
              </div>
            )}
          </section>

          {/* 3. Dynamic Form Fields + Collapsible Permendagri 83/2022 Code Reference */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-navy-900">Data {activeTemplate.name}</h3>
              <button
                type="button"
                onClick={() => updateFieldValue('nomor_surat', suggestedNextNumber)}
                className="whitespace-nowrap text-[11px] font-semibold text-teal-700 hover:text-teal-900"
              >
                Pakai Nomor Urut
              </button>
            </div>

            {/* Collapsible Referensi Kode Nomor Surat & Permendagri Nomor 83 Tahun 2022 */}
            <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setShowCodeRef((v) => !v)}
                aria-expanded={showCodeRef}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800">
                    Referensi Kode Nomor Surat &amp; Klasifikasi Arsip
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    Permendagri Nomor 83 Tahun 2022 · Klik untuk tampilkan
                  </p>
                </div>
                {showCodeRef ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                )}
              </button>

              {showCodeRef && (
                <div className="space-y-2.5 border-t border-slate-200 p-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_165px]">
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={codeSearch}
                        onChange={(e) => setCodeSearch(e.target.value)}
                        placeholder="Cari kode / uraian..."
                        className="h-8 w-full rounded-md border border-slate-300 bg-white pr-2 pl-8 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                    <select
                      aria-label="Filter kelompok kode klasifikasi"
                      value={codeGroup}
                      onChange={(e) => setCodeGroup(e.target.value as PermendagriGroupFilter)}
                      className="h-8 rounded-md border border-slate-300 bg-white px-2 text-[11px] text-slate-800 focus:border-teal-600 focus:outline-none"
                    >
                      {PERMENDAGRI_83_GROUPS.map((grp) => (
                        <option key={grp} value={grp}>
                          {grp}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-white">
                    {filteredPermendagriCodes.length === 0 ? (
                      <p className="px-3 py-4 text-center text-[11px] text-slate-500">
                        Kode tidak ditemukan. Coba kata kunci lain.
                      </p>
                    ) : (
                      filteredPermendagriCodes.map((ref) => {
                        const isActiveCode = (activeValues.nomor_surat || '').startsWith(ref.code);
                        return (
                          <button
                            key={ref.code}
                            type="button"
                            onClick={() => {
                              updateFieldValue(
                                'nomor_surat',
                                applyClassificationCodeToNumber(
                                  activeValues.nomor_surat || activeTemplate.defaultNumberHint,
                                  ref.code
                                )
                              );
                              showToast(`Kode ${ref.code} diterapkan ke Nomor Surat.`, 'info');
                            }}
                            className={`flex w-full items-start justify-between gap-2 px-2.5 py-2 text-left text-[11px] transition-colors ${
                              isActiveCode
                                ? 'bg-teal-50 text-teal-950'
                                : 'text-slate-700 hover:bg-slate-50 hover:text-navy-900'
                            }`}
                          >
                            <span
                              className={`shrink-0 font-mono font-semibold tabular-nums ${
                                ref.priority ? 'text-teal-800' : 'text-navy-900'
                              }`}
                            >
                              {ref.code}
                            </span>
                            <span className="min-w-0 flex-1 text-right leading-snug">
                              <span className={ref.priority ? 'font-semibold' : ''}>
                                {ref.label}
                              </span>
                              {ref.note && (
                                <span className="block text-[10px] text-slate-500">
                                  {ref.note}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                  <p className="text-[10px] leading-snug text-slate-500">
                    Acuan: Peraturan Menteri Dalam Negeri Nomor 83 Tahun 2022 tentang Kode Klasifikasi Arsip di Lingkungan Kemendagri dan Pemerintah Daerah. Klik baris kode untuk menerapkan ke Nomor Surat.
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {activeTemplate.fields.map((field) => {
                if (field.showWhen && !field.showWhen(activeValues)) {
                  return null;
                }
                const value = activeValues[field.key] ?? '';
                const colSpan = field.halfWidth ? 'sm:col-span-1' : 'sm:col-span-2';
                const quickPickNode = renderQuickPick(field);

                return (
                  <div key={`${templateId}-${field.key}`} className={colSpan}>
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                      <label
                        htmlFor={`ls-${templateId}-${field.key}`}
                        className="text-xs font-semibold text-slate-700"
                      >
                        {field.label}
                        {field.required && <span className="ml-0.5 text-rose-600">*</span>}
                      </label>
                      {quickPickNode}
                    </div>

                    {field.type === 'textarea' ? (
                      <textarea
                        id={`ls-${templateId}-${field.key}`}
                        rows={field.rows || 3}
                        value={value}
                        onChange={(e) => updateFieldValue(field.key, e.target.value)}
                        placeholder={field.placeholder}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                      />
                    ) : field.type === 'select' ? (
                      <select
                        id={`ls-${templateId}-${field.key}`}
                        value={value}
                        onChange={(e) => updateFieldValue(field.key, e.target.value)}
                        className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                      >
                        {(field.options || []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <>
                        <input
                          id={`ls-${templateId}-${field.key}`}
                          type={field.type === 'date' ? 'date' : 'text'}
                          list={
                            field.type !== 'date' && field.suggestions?.length
                              ? `ls-list-${templateId}-${field.key}`
                              : undefined
                          }
                          value={value}
                          onChange={(e) => updateFieldValue(field.key, e.target.value)}
                          placeholder={field.placeholder}
                          className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                        />
                        {field.type !== 'date' && field.suggestions && field.suggestions.length > 0 && (
                          <datalist id={`ls-list-${templateId}-${field.key}`}>
                            {field.suggestions.map((opt) => (
                              <option key={opt} value={opt} />
                            ))}
                          </datalist>
                        )}
                      </>
                    )}
                    {field.helperText && (
                      <p className="mt-1 text-[11px] text-slate-500">{field.helperText}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3b. Single Collective Table Editor with Always-Visible Editable Columns */}
          {templateId === 'keterangan-kolektif' && (() => {
            const tbl = collectiveTables[0];
            if (!tbl) return null;
            return (
              <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-navy-900">
                      Tabel Daftar Peserta Didik
                    </h3>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {tbl.columns.length} kolom · {tbl.rows.length} baris data
                    </p>
                  </div>
                  {tbl.rows.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleClearCollectiveTableRows(tbl.id)}
                      className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Kosongkan Data</span>
                    </button>
                  )}
                </div>

                {/* Optional table title */}
                <div>
                  <label
                    htmlFor={`tbl-title-${tbl.id}`}
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Judul Tabel (Opsional)
                  </label>
                  <input
                    id={`tbl-title-${tbl.id}`}
                    type="text"
                    value={tbl.title}
                    onChange={(e) => handleUpdateCollectiveTableTitle(tbl.id, e.target.value)}
                    placeholder="Contoh: Daftar Penerima PIP Tahap 1 Tahun 2026"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                {/* Always-visible editable horizontal columns */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-800">
                        Judul Kolom (Ke Samping Kanan)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Kolom &ldquo;No&rdquo; dibuat otomatis di paling kiri. Ubah nama kolom sesuai kebutuhan.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddCollectiveColumn(tbl.id)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-navy-900 px-3 text-xs font-semibold text-white hover:bg-navy-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Tambah Kolom</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {tbl.columns.map((col, cIdx) => (
                      <div key={`${tbl.id}-cfg-${cIdx}`} className="flex items-center gap-1.5">
                        <span className="inline-flex h-8 w-6 shrink-0 items-center justify-center rounded-md bg-slate-200/80 text-[11px] font-bold text-slate-600 tabular-nums">
                          {cIdx + 1}
                        </span>
                        <input
                          type="text"
                          value={col}
                          onChange={(e) =>
                            handleRenameCollectiveColumn(tbl.id, cIdx, e.target.value)
                          }
                          aria-label={`Judul kolom ${cIdx + 1}`}
                          placeholder={`Judul kolom ${cIdx + 1}`}
                          className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                        />
                        {tbl.columns.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveCollectiveColumn(tbl.id, cIdx)}
                            aria-label={`Hapus kolom ${col || cIdx + 1}`}
                            title="Hapus kolom ini"
                            className="inline-flex h-8 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Quick row actions */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => handleAddCollectiveManualRow(tbl.id)}
                    className="inline-flex h-9 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-teal-700 bg-teal-50 px-2.5 text-xs font-semibold text-teal-900 hover:bg-teal-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah Baris</span>
                  </button>

                  <select
                    aria-label="Tambah satu siswa ke tabel"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        handleAddCollectiveStudent(tbl.id, e.target.value);
                        e.target.value = '';
                      }
                    }}
                    disabled={sortedStudents.length === 0}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:border-teal-600 focus:outline-none disabled:opacity-50"
                  >
                    <option value="">Tambah dari Siswa...</option>
                    {sortedStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.className})
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Tambah satu kelas ke tabel"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        handleAddCollectiveClass(tbl.id, e.target.value);
                        e.target.value = '';
                      }
                    }}
                    disabled={availableClasses.length === 0}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:border-teal-600 focus:outline-none disabled:opacity-50"
                  >
                    <option value="">Tambah 1 Kelas...</option>
                    {availableClasses.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Data rows */}
                {tbl.rows.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3 py-5 text-center text-xs text-slate-500">
                    Belum ada data siswa. Gunakan tombol Tambah Baris, pilih satu siswa, atau masukkan satu kelas sekaligus.
                  </div>
                ) : (
                  <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                    {tbl.rows.map((row, rIdx) => (
                      <div
                        key={row.id}
                        className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5"
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-navy-900 tabular-nums">
                            Siswa #{rIdx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveCollectiveRow(tbl.id, row.id)}
                            aria-label={`Hapus baris ${rIdx + 1}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {tbl.columns.map((col, cIdx) => {
                            const isWide = cIdx === 0 && tbl.columns.length % 2 === 1;
                            const labelText = col.trim() || `Kolom ${cIdx + 1}`;
                            return (
                              <div key={`${row.id}-inp-${cIdx}`} className={isWide ? 'sm:col-span-2' : ''}>
                                <label className="mb-0.5 block truncate text-[10px] font-semibold text-slate-500">
                                  {labelText}
                                </label>
                                <input
                                  type="text"
                                  value={row.cells[cIdx] ?? ''}
                                  onChange={(e) =>
                                    handleUpdateCollectiveCell(
                                      tbl.id,
                                      row.id,
                                      cIdx,
                                      e.target.value
                                    )
                                  }
                                  placeholder={labelText}
                                  aria-label={`${labelText} baris ${rIdx + 1}`}
                                  className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })()}

          {/* 4. Manual Body Editor */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-navy-900">Edit Isi Surat Manual</h3>
                <p className="text-xs text-slate-500">
                  Aktifkan bila ingin mengubah redaksi isi surat secara bebas sebelum diunduh.
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleManualBody}
                className={`h-8 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  manualBodyEnabled
                    ? 'border-teal-700 bg-teal-50 text-teal-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {manualBodyEnabled ? 'Mode Manual Aktif' : 'Edit Manual'}
              </button>
            </div>

            {manualBodyEnabled && (
              <div className="mt-3 space-y-2">
                <textarea
                  rows={10}
                  value={manualBody}
                  onChange={(e) => setManualBody(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs leading-relaxed text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                  aria-label="Kolom edit isi surat manual"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    Saat mode manual aktif, perubahan form di atas tidak menimpa teks ini.
                  </span>
                  <button
                    type="button"
                    onClick={handleResetManualBody}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-teal-700 hover:text-teal-900"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset ke Template</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 5. Collapsible Kop Sekolah Configuration */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setShowKopEditor((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
              aria-expanded={showKopEditor}
            >
              <div>
                <h3 className="text-sm font-bold text-navy-900">Konfigurasi Kop Sekolah</h3>
                <p className="text-xs text-slate-500">
                  Logo Pemda di kiri, Logo Sekolah di kanan · Tersimpan lokal
                </p>
              </div>
              {showKopEditor ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
              )}
            </button>

            {showKopEditor && (
              <div className="space-y-3 border-t border-slate-100 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Pemerintah Kabupaten
                    </label>
                    <input
                      type="text"
                      value={letterhead.pemerintahKabupaten}
                      onChange={(e) =>
                        handleUpdateLetterhead({ pemerintahKabupaten: e.target.value })
                      }
                      className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Dinas Pendidikan (opsional)
                    </label>
                    <input
                      type="text"
                      value={letterhead.dinasPendidikan}
                      placeholder="Kosongkan sesuai referensi kop resmi"
                      onChange={(e) =>
                        handleUpdateLetterhead({ dinasPendidikan: e.target.value })
                      }
                      className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Nama Sekolah
                    </label>
                    <input
                      type="text"
                      value={letterhead.namaSekolah}
                      onChange={(e) => handleUpdateLetterhead({ namaSekolah: e.target.value })}
                      className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Alamat Baris 1
                    </label>
                    <input
                      type="text"
                      value={letterhead.alamat}
                      onChange={(e) => handleUpdateLetterhead({ alamat: e.target.value })}
                      className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Alamat Baris 2 / Pos-el
                    </label>
                    <input
                      type="text"
                      value={letterhead.kontak}
                      onChange={(e) => handleUpdateLetterhead({ kontak: e.target.value })}
                      className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">NPSN</label>
                    <input
                      type="text"
                      value={letterhead.npsn}
                      onChange={(e) => handleUpdateLetterhead({ npsn: e.target.value })}
                      className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Akreditasi
                    </label>
                    <input
                      type="text"
                      value={letterhead.akreditasi}
                      onChange={(e) => handleUpdateLetterhead({ akreditasi: e.target.value })}
                      className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">NSS</label>
                    <input
                      type="text"
                      value={letterhead.nss}
                      onChange={(e) => handleUpdateLetterhead({ nss: e.target.value })}
                      className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Tempat / Kota Surat
                    </label>
                    <input
                      type="text"
                      value={letterhead.kotaSurat}
                      onChange={(e) => handleUpdateLetterhead({ kotaSurat: e.target.value })}
                      className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2">
                  <div>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Logo Pemda (Kiri)
                    </span>
                    <input
                      ref={pemdaFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => void handleLogoUpload('pemda', e.target.files?.[0] || null)}
                    />
                    <button
                      type="button"
                      disabled={uploadingLogoSide === 'pemda'}
                      onClick={() => pemdaFileRef.current?.click()}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                    >
                      {uploadingLogoSide === 'pemda' ? (
                        <ImageIcon className="h-3.5 w-3.5" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>Ganti Logo Kiri</span>
                    </button>
                  </div>
                  <div>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Logo Sekolah (Kanan)
                    </span>
                    <input
                      ref={sekolahFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        void handleLogoUpload('sekolah', e.target.files?.[0] || null)
                      }
                    />
                    <button
                      type="button"
                      disabled={uploadingLogoSide === 'sekolah'}
                      onClick={() => sekolahFileRef.current?.click()}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                    >
                      {uploadingLogoSide === 'sekolah' ? (
                        <ImageIcon className="h-3.5 w-3.5" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>Ganti Logo Kanan</span>
                    </button>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={handleResetLetterhead}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-navy-900"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Kembalikan Kop Default</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Live Paper Preview */}
        <div
          className={`lg:sticky lg:top-[76px] ${
            mobileTab === 'preview' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="no-print mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
            <div className="text-xs text-slate-600 tabular-nums">
              <span className="font-semibold text-navy-900">Pratinjau Kertas</span>
              <span aria-hidden="true"> · </span>
              <span>
                {PAPER_SIZE_SPECS[format.paperSize].label} (
                {PAPER_SIZE_SPECS[format.paperSize].dimLabel})
              </span>
              <span aria-hidden="true"> · </span>
              <span>{format.fontSizePt}pt</span>
              <span aria-hidden="true"> · </span>
              <span>Spasi {format.lineHeight}</span>
              <span aria-hidden="true"> · </span>
              <span>Margin {MARGIN_PRESET_SPECS[format.marginPreset].label}</span>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
              {(
                [
                  { id: 'fit', label: 'Pas' },
                  { id: '75', label: '75%' },
                  { id: '100', label: '100%' },
                ] as const
              ).map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setZoomMode(z.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
                    zoomMode === z.id
                      ? 'bg-white text-navy-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>
          </div>

          <div
            ref={previewOuterRef}
            className="no-print max-h-[calc(100vh-160px)] overflow-auto rounded-xl border border-slate-300 bg-slate-200/80 p-4"
          >
            <LetterPaperPreview
              letterhead={letterhead}
              content={structuredContent}
              format={format}
              manualBodyEnabled={manualBodyEnabled}
              manualBody={manualBody}
              schoolSettings={settings}
              previewScale={computedPreviewScale}
            />
          </div>

          {/* Dedicated unscaled Print Root */}
          <div id="print-workspace" className="print-only">
            <LetterPaperPreview
              letterhead={letterhead}
              content={structuredContent}
              format={format}
              manualBodyEnabled={manualBodyEnabled}
              manualBody={manualBody}
              schoolSettings={settings}
              previewScale={1}
              forPrintRoot
            />
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom Action Bar */}
      <div className="no-print fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t border-slate-200 bg-white/95 px-3 py-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur-sm lg:hidden">
        <button
          type="button"
          onClick={() => setHistoryOpen(true)}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
          aria-label="Buka riwayat lokal"
        >
          <History className="h-4 w-4" />
          <span className="tabular-nums">{historyItems.length}</span>
        </button>
        <button
          type="button"
          onClick={handleSaveDraftSnapshot}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-teal-700 bg-teal-50 px-3 text-xs font-semibold text-teal-900"
        >
          <Save className="h-4 w-4" />
          <span>Simpan Draft</span>
        </button>
        <button
          type="button"
          disabled={downloadingPdf}
          onClick={() => void handleDownloadPdf()}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-navy-900 px-3 text-xs font-semibold text-white disabled:opacity-65"
        >
          {downloadingPdf ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          <span>{downloadingPdf ? 'PDF...' : 'Download PDF'}</span>
        </button>
      </div>

      {/* Local History Modal */}
      {historyOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="letter-history-title"
        >
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <h3 id="letter-history-title" className="text-base font-bold text-navy-900">
                  Riwayat Draft Lokal
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tersimpan di perangkat ini (mendukung mode luring tanpa internet).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                aria-label="Tutup riwayat lokal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-slate-100 px-5 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Cari nomor surat, jenis, atau nama penerima..."
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
              {filteredHistory.length === 0 ? (
                <div className="px-5 py-12 text-center">
                  <Clock className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-semibold text-slate-700">
                    Belum ada draft tersimpan
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Klik tombol Simpan Draft untuk menyimpan snapshot surat beserta ukuran kertas dan
                    nomor surat.
                  </p>
                </div>
              ) : (
                filteredHistory.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy-900">
                        {item.summaryTitle}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums">
                        {item.templateLabel}
                        <span aria-hidden="true"> · </span>
                        {item.nomorSurat}
                        <span aria-hidden="true"> · </span>
                        {item.paperSize}
                        <span aria-hidden="true"> · </span>
                        {formatSavedTimestamp(item.savedAtMs)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleLoadSnapshot(item)}
                        className="h-8 whitespace-nowrap rounded-lg bg-navy-900 px-3 text-xs font-semibold text-white hover:bg-navy-800"
                      >
                        Muat
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSnapshot(item.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                        aria-label={`Hapus draft ${item.summaryTitle}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
