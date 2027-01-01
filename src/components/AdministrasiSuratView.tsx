import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileCheck2,
  FilePenLine,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Inbox,
  Loader2,
  Lock,
  Mail,
  Pencil,
  Plus,
  Printer,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  createSchoolLetterInFirestore,
  deleteSchoolLetterInFirestore,
  loadSchoolLetterOriginalDataUrl,
  updateSchoolLetterInFirestore,
} from '../services/firestoreService';
import {
  formatIndonesianDate,
  getLocalDateISO,
  LETTER_TYPES,
  type LetterType,
  type SchoolLetter,
  type SchoolSettings,
} from '../types';
import { formatAppErrorMessage } from '../utils/errorFormatter';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import {
  buildAutoLetterNumber,
  buildNextAgendaNumber,
  defaultPartyForType,
  extractLetterMetadataAsync,
  extractLetterMetadataFromFilenameOnly,
  type LetterNumberSource,
} from '../utils/letterExtractor';
import {
  calcSavingsPercent,
  compressLetterAttachmentFile,
  decompressGzipDataUrlIfNeeded,
  isGzipCompressedDataUrl,
} from '../utils/fileCompression';
import {
  decodeDataUrlToBytes,
  extractLetterBodyPreviewText,
  formatLetterFileSize,
  hasStoredLetterAttachment,
  inferMimeTypeFromFileName,
  isImageLetterAttachment,
  isPdfLetterAttachment,
  MAX_LETTER_DATA_URL_LENGTH,
  MAX_LETTER_RAW_FILE_BYTES,
  renderAllPdfPagesAsImages,
  renderPdfPage1Thumbnail,
} from '../utils/letterAttachmentPreview';
import { buildLetterArchivePdfBlob } from '../utils/letterPdf';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { usePrint } from './PrintProvider';
import { useToast } from './Toast';

interface AdministrasiSuratViewProps {
  letters: SchoolLetter[];
  settings: SchoolSettings;
  userEmail?: string;
  archivedByName: string;
  isAdmin: boolean;
  uid: string;
  onOpenGenerator?: () => void;
}

function buildArchiveFilename(params: {
  letterType: LetterType;
  agendaNumber: string;
  letterDate: string;
  subject: string;
  ext?: string;
}): string {
  const typePrefix = params.letterType.replace(/\s+/g, '_');
  const safeAgenda = (params.agendaNumber || '001')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const safeDate = params.letterDate || getLocalDateISO();
  const safeSubject = (params.subject || 'Surat')
    .trim()
    .replace(/[^a-zA-Z0-9\s_-]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 48);
  return `${typePrefix}_${safeAgenda}_${safeDate}_${safeSubject || 'Arsip'}.${params.ext || 'pdf'}`;
}

const INDONESIAN_MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

const LETTER_TYPE_PRINT_ORDER: Record<LetterType, number> = {
  'Surat Masuk': 0,
  'Surat Keluar': 1,
  'Surat Lainnya': 2,
};

function getLetterMonthKey(letter: SchoolLetter): string {
  const rawDate = /^\d{4}-\d{2}/.test(letter.letterDate || '')
    ? letter.letterDate
    : /^\d{4}-\d{2}/.test(letter.archiveDate || '')
    ? letter.archiveDate
    : '';
  return rawDate ? rawDate.slice(0, 7) : 'TANPA_TANGGAL';
}

function formatLetterMonthLabel(monthKey: string): string {
  if (monthKey === 'TANPA_TANGGAL') return 'Tanpa Tanggal';
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const monthName = INDONESIAN_MONTH_NAMES[monthIdx];
  return monthName ? `${monthName} ${year}` : monthKey;
}

function compareLettersForAgenda(a: SchoolLetter, b: SchoolLetter): number {
  const typeDiff =
    (LETTER_TYPE_PRINT_ORDER[a.letterType] ?? 99) -
    (LETTER_TYPE_PRINT_ORDER[b.letterType] ?? 99);
  if (typeDiff !== 0) return typeDiff;

  const dateA = /^\d{4}-\d{2}-\d{2}$/.test(a.letterDate || '')
    ? a.letterDate
    : /^\d{4}-\d{2}-\d{2}$/.test(a.archiveDate || '')
    ? a.archiveDate
    : '9999-99-99';
  const dateB = /^\d{4}-\d{2}-\d{2}$/.test(b.letterDate || '')
    ? b.letterDate
    : /^\d{4}-\d{2}-\d{2}$/.test(b.archiveDate || '')
    ? b.archiveDate
    : '9999-99-99';
  if (dateA !== dateB) return dateA.localeCompare(dateB);

  const agendaDiff = (a.agendaNumber || '').localeCompare(b.agendaNumber || '', 'id', {
    numeric: true,
    sensitivity: 'base',
  });
  if (agendaDiff !== 0) return agendaDiff;

  return (a.createdAtMs || 0) - (b.createdAtMs || 0);
}

async function prepareCompressedLetterAttachment(
  file: File,
  onProgress?: (text: string) => void
): Promise<{
  fileName: string;
  fileMimeType: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  savedPercent: number;
  wasCompressed: boolean;
  compressionLabel: string;
  fileDataUrl: string;
  chunkDataUrl?: string;
  tooLarge: boolean;
}> {
  const fileName = file.name.slice(0, 200);
  const rawSize = file.size || 0;
  const inferredMimeType = inferMimeTypeFromFileName(fileName, file.type);

  if (rawSize > MAX_LETTER_RAW_FILE_BYTES) {
    return {
      fileName,
      fileMimeType: inferredMimeType,
      originalSizeBytes: rawSize,
      compressedSizeBytes: rawSize,
      savedPercent: 0,
      wasCompressed: false,
      compressionLabel: '',
      fileDataUrl: '',
      tooLarge: true,
    };
  }

  const compressed = await compressLetterAttachmentFile({
    file,
    inferredMimeType,
    onProgress,
  });

  const savedPercent = calcSavingsPercent(
    compressed.originalSizeBytes,
    compressed.compressedSizeBytes
  );

  if (!compressed.dataUrl) {
    return {
      fileName: compressed.fileName,
      fileMimeType: compressed.fileMimeType,
      originalSizeBytes: compressed.originalSizeBytes,
      compressedSizeBytes: compressed.compressedSizeBytes,
      savedPercent: 0,
      wasCompressed: false,
      compressionLabel: '',
      fileDataUrl: '',
      tooLarge: false,
    };
  }

  // Normalize base64 body whitespace & header
  let normalizedDataUrl = compressed.dataUrl;
  const commaIdx = compressed.dataUrl.indexOf(',');
  if (commaIdx !== -1) {
    const header = compressed.dataUrl.slice(0, commaIdx);
    const body = compressed.dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
    if (
      compressed.fileMimeType &&
      compressed.fileMimeType !== 'application/octet-stream' &&
      (header === 'data:;base64' || header === 'data:application/octet-stream;base64')
    ) {
      normalizedDataUrl = `data:${compressed.fileMimeType};base64,${body}`;
    } else if (body.length !== compressed.dataUrl.length - commaIdx - 1) {
      normalizedDataUrl = `${header},${body}`;
    }
  }

  if (normalizedDataUrl.length <= MAX_LETTER_DATA_URL_LENGTH) {
    return {
      fileName: compressed.fileName,
      fileMimeType: compressed.fileMimeType,
      originalSizeBytes: compressed.originalSizeBytes,
      compressedSizeBytes: compressed.compressedSizeBytes,
      savedPercent,
      wasCompressed: compressed.wasCompressed,
      compressionLabel: compressed.compressionLabel,
      fileDataUrl: normalizedDataUrl,
      tooLarge: false,
    };
  }

  // Store compressed file in ordered Firestore chunks when still > 910 KB base64
  return {
    fileName: compressed.fileName,
    fileMimeType: compressed.fileMimeType,
    originalSizeBytes: compressed.originalSizeBytes,
    compressedSizeBytes: compressed.compressedSizeBytes,
    savedPercent,
    wasCompressed: compressed.wasCompressed,
    compressionLabel: compressed.compressionLabel,
    fileDataUrl: '',
    chunkDataUrl: normalizedDataUrl,
    tooLarge: false,
  };
}

const LetterAttachmentCell: React.FC<{
  letter: SchoolLetter;
  canEdit: boolean;
  isDownloading: boolean;
  forPrint?: boolean;
  onView: () => void;
  onDownload: () => void;
  onAttachFile: () => void;
}> = ({ letter, canEdit, isDownloading, forPrint = false, onView, onDownload, onAttachFile }) => {
  const isImage = isImageLetterAttachment(letter);
  const isPdf = isPdfLetterAttachment(letter);
  const hasStoredFile = hasStoredLetterAttachment(letter);
  const isChunkedFile = !letter.fileDataUrl && Boolean(letter.fileChunkCount && letter.fileChunkCount > 0);
  const isLegacyScan = /_scan\.jpe?g$/i.test(letter.fileName || '');
  const sizeLabel = formatLetterFileSize(letter.fileSizeBytes);
  const [pdfThumb, setPdfThumb] = useState<string>('');
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    if (forPrint) return;
    let cancelled = false;
    setPdfThumb('');
    setThumbFailed(false);

    if (!letter.fileDataUrl || !isPdf) return;
    const resolvedDataUrl = decompressGzipDataUrlIfNeeded(
      letter.fileDataUrl,
      letter.fileMimeType || 'application/pdf'
    );
    const cacheKey = `${letter.id}_${letter.fileDataUrl.length}`;
    renderPdfPage1Thumbnail(cacheKey, resolvedDataUrl).then((url) => {
      if (cancelled) return;
      if (url) {
        setPdfThumb(url);
      } else {
        setThumbFailed(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [forPrint, letter.id, letter.fileDataUrl, letter.fileMimeType, isPdf]);

  if (!hasStoredFile) {
    return (
      <div className="space-y-1.5">
        <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
          <AlertCircle className="h-3 w-3 shrink-0" />
          <span>File Surat Belum Dilampirkan</span>
        </span>
        {letter.fileName && (
          <p className="max-w-[190px] truncate text-[11px] text-slate-400" title={letter.fileName}>
            {letter.fileName}
          </p>
        )}
        <div className="no-print flex flex-wrap items-center gap-1.5">
          {canEdit && (
            <button
              type="button"
              onClick={onAttachFile}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100"
            >
              <Upload className="h-3 w-3 shrink-0" />
              <span>Lampirkan</span>
            </button>
          )}
          <button
            type="button"
            onClick={onView}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Eye className="h-3 w-3 shrink-0" />
            <span>Arsip</span>
          </button>
        </div>
      </div>
    );
  }

  const fileExtLabel = isPdf
    ? 'PDF'
    : isImage
    ? 'IMG'
    : letter.fileName.split('.').pop()?.toUpperCase().slice(0, 4) || 'DOK';

  return (
    <div className="flex items-start gap-2.5">
      <button
        type="button"
        onClick={onView}
        title="Klik untuk melihat file surat asli"
        className="no-print group relative h-16 w-12 shrink-0 overflow-hidden rounded-md border border-slate-300 bg-white shadow-xs transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-navy-700/30"
      >
        {isImage && letter.fileDataUrl && !isGzipCompressedDataUrl(letter.fileDataUrl) ? (
          <img
            src={letter.fileDataUrl}
            alt={letter.fileName || letter.subject}
            className="h-full w-full object-cover object-top"
          />
        ) : isPdf && pdfThumb ? (
          <img
            src={pdfThumb}
            alt={letter.fileName || letter.subject}
            className="h-full w-full object-cover object-top"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-slate-50 px-1 text-center">
            {isImage ? (
              <ImageIcon className="h-5 w-5 text-teal-700" />
            ) : (
              <FileText
                className={`h-5 w-5 ${
                  thumbFailed && !isChunkedFile ? 'text-slate-400' : isPdf ? 'text-rose-700' : 'text-navy-700'
                }`}
              />
            )}
            <span className="mt-0.5 text-[8px] font-bold uppercase text-slate-700">
              {fileExtLabel}
            </span>
          </div>
        )}
      </button>

      <div className="min-w-0 flex-1 space-y-1">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
          {isImage ? (
            <ImageIcon className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{isLegacyScan ? 'Hasil Scan Lama' : 'Berkas Asli Tersimpan'}</span>
        </span>
        {letter.fileName && (
          <p className="max-w-[155px] truncate text-[11px] text-slate-500" title={letter.fileName}>
            {letter.fileName}
            {sizeLabel ? ` · ${sizeLabel}` : ''}
          </p>
        )}
        <div className="no-print flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={onView}
            className="inline-flex h-6 items-center gap-1 rounded border border-navy-200 bg-navy-50 px-2 text-[10px] font-semibold text-navy-900 transition-colors hover:bg-navy-100"
          >
            <Eye className="h-3 w-3 shrink-0" />
            <span>Lihat Surat</span>
          </button>
          <button
            type="button"
            onClick={onDownload}
            disabled={isDownloading}
            className="inline-flex h-6 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-navy-900 disabled:opacity-60"
          >
            {isDownloading ? (
              <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
            ) : (
              <Download className="h-3 w-3 shrink-0" />
            )}
            <span>Unduh</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const AdministrasiSuratView: React.FC<AdministrasiSuratViewProps> = ({
  letters,
  settings,
  archivedByName,
  isAdmin,
  uid,
  onOpenGenerator,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extractReqIdRef = useRef(0);

  const [typeFilter, setTypeFilter] = useState<'ALL' | LetterType>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedMonths, setExpandedMonths] = useState<Record<string, boolean>>({});

  // Add / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLetter, setEditingLetter] = useState<SchoolLetter | null>(null);
  const [formType, setFormType] = useState<LetterType>('Surat Masuk');
  const [formAgendaNumber, setFormAgendaNumber] = useState('');
  const [formLetterNumber, setFormLetterNumber] = useState('');
  const [letterNumberSource, setLetterNumberSource] = useState<LetterNumberSource>('auto');
  const [formLetterDate, setFormLetterDate] = useState(getLocalDateISO());
  const [formArchiveDate, setFormArchiveDate] = useState(getLocalDateISO());
  const [formSenderOrRecipient, setFormSenderOrRecipient] = useState('');
  const [formSubject, setFormSubject] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [matchedArchiveInfo, setMatchedArchiveInfo] = useState<SchoolLetter | null>(null);
  const [autoFilledFromFile, setAutoFilledFromFile] = useState(false);
  const [extractingFile, setExtractingFile] = useState(false);
  const [isDragOverFile, setIsDragOverFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingProgressText, setSavingProgressText] = useState('');
  const [viewingLetter, setViewingLetter] = useState<SchoolLetter | null>(null);
  const [viewingDataUrl, setViewingDataUrl] = useState<string>('');
  const [viewingFileLoading, setViewingFileLoading] = useState(false);
  const [viewingFileError, setViewingFileError] = useState<string>('');
  const [viewingBlobUrl, setViewingBlobUrl] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'attachment' | 'archive_sheet'>('attachment');
  const [pdfRenderMode, setPdfRenderMode] = useState<'pages' | 'native'>('pages');
  const [zoomed, setZoomed] = useState(false);
  const [pdfPreviewPages, setPdfPreviewPages] = useState<string[]>([]);
  const [pdfPreviewTotalPages, setPdfPreviewTotalPages] = useState(0);
  const [pdfPreviewLoading, setPdfPreviewLoading] = useState(false);
  const [downloadingLetterId, setDownloadingLetterId] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  // Load original attachment bytes on demand (0 reads for inline docs, session-cached for chunked docs)
  useEffect(() => {
    setZoomed(false);
    setViewingFileError('');
    setPdfRenderMode('pages');
    if (!viewingLetter) {
      setViewingDataUrl('');
      setViewingFileLoading(false);
      return;
    }

    const hasFile = hasStoredLetterAttachment(viewingLetter);
    setViewMode(hasFile ? 'attachment' : 'archive_sheet');

    if (!hasFile) {
      setViewingDataUrl('');
      setViewingFileLoading(false);
      return;
    }

    if (viewingLetter.fileDataUrl) {
      setViewingDataUrl(
        decompressGzipDataUrlIfNeeded(viewingLetter.fileDataUrl, viewingLetter.fileMimeType)
      );
      setViewingFileLoading(false);
      return;
    }

    let cancelled = false;
    setViewingDataUrl('');
    setViewingFileLoading(true);
    loadSchoolLetterOriginalDataUrl(viewingLetter)
      .then((dataUrl) => {
        if (cancelled) return;
        setViewingDataUrl(dataUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        setViewingFileError(
          formatAppErrorMessage(err, 'Gagal memuat file surat asli dari server.')
        );
      })
      .finally(() => {
        if (!cancelled) setViewingFileLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [viewingLetter]);

  // Build PDF Blob URL + crisp multi-page images once viewingDataUrl is ready
  useEffect(() => {
    if (!viewingLetter || !viewingDataUrl) {
      setViewingBlobUrl(null);
      setPdfPreviewPages([]);
      setPdfPreviewTotalPages(0);
      setPdfPreviewLoading(false);
      return;
    }

    const isPdf = isPdfLetterAttachment({
      fileMimeType: viewingLetter.fileMimeType,
      fileName: viewingLetter.fileName,
      fileDataUrl: viewingDataUrl,
    });
    if (!isPdf) {
      setViewingBlobUrl(null);
      setPdfPreviewPages([]);
      setPdfPreviewTotalPages(0);
      setPdfPreviewLoading(false);
      return;
    }

    let createdUrl: string | null = null;
    const decoded = decodeDataUrlToBytes(viewingDataUrl);
    if (decoded) {
      const blob = new Blob([decoded.bytes.slice()], { type: 'application/pdf' });
      createdUrl = URL.createObjectURL(blob);
      setViewingBlobUrl(createdUrl);
    } else {
      setViewingBlobUrl(null);
    }

    let cancelled = false;
    setPdfPreviewLoading(true);
    setPdfPreviewPages([]);
    setPdfPreviewTotalPages(0);
    renderAllPdfPagesAsImages(
      `${viewingLetter.id}_${viewingDataUrl.length}`,
      viewingDataUrl
    )
      .then((res) => {
        if (cancelled) return;
        setPdfPreviewPages(res.pages);
        setPdfPreviewTotalPages(res.totalPages);
        if (res.pages.length === 0 && createdUrl) {
          setPdfRenderMode('native');
        }
      })
      .finally(() => {
        if (!cancelled) setPdfPreviewLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [viewingLetter, viewingDataUrl]);

  const extractedDocPreviewText = useMemo(() => {
    if (!viewingLetter || !viewingDataUrl) return '';
    const meta = {
      fileDataUrl: viewingDataUrl,
      fileName: viewingLetter.fileName,
      fileMimeType: viewingLetter.fileMimeType,
    };
    if (isImageLetterAttachment(meta) || isPdfLetterAttachment(meta)) return '';
    return extractLetterBodyPreviewText(meta);
  }, [viewingLetter, viewingDataUrl]);

  const todayIso = useMemo(() => getLocalDateISO(), []);
  const todayDisplay = useMemo(() => formatIndonesianDate(todayIso), [todayIso]);

  const stats = useMemo(() => {
    let incoming = 0;
    let outgoing = 0;
    let other = 0;
    let withAttachment = 0;
    letters.forEach((l) => {
      if (l.letterType === 'Surat Masuk') incoming++;
      else if (l.letterType === 'Surat Keluar') outgoing++;
      else other++;
      if (hasStoredLetterAttachment(l)) withAttachment++;
    });
    return {
      total: letters.length,
      incoming,
      outgoing,
      other,
      withAttachment,
    };
  }, [letters]);

  const availableMonths = useMemo(() => {
    const map = new Map<
      string,
      { monthKey: string; label: string; total: number; incoming: number; outgoing: number; other: number }
    >();
    letters.forEach((l) => {
      const key = getLetterMonthKey(l);
      let entry = map.get(key);
      if (!entry) {
        entry = {
          monthKey: key,
          label: formatLetterMonthLabel(key),
          total: 0,
          incoming: 0,
          outgoing: 0,
          other: 0,
        };
        map.set(key, entry);
      }
      entry.total++;
      if (l.letterType === 'Surat Masuk') entry.incoming++;
      else if (l.letterType === 'Surat Keluar') entry.outgoing++;
      else entry.other++;
    });

    return Array.from(map.values()).sort((a, b) => {
      if (a.monthKey === 'TANPA_TANGGAL') return 1;
      if (b.monthKey === 'TANPA_TANGGAL') return -1;
      return b.monthKey.localeCompare(a.monthKey);
    });
  }, [letters]);

  useEffect(() => {
    if (monthFilter !== 'ALL' && !availableMonths.some((m) => m.monthKey === monthFilter)) {
      setMonthFilter('ALL');
    }
  }, [availableMonths, monthFilter]);

  useEffect(() => {
    if (availableMonths.length === 0) return;
    setExpandedMonths((prev) => {
      const next = { ...prev };
      let changed = false;
      const hasAnyExisting = availableMonths.some((m) => m.monthKey in prev);
      if (!hasAnyExisting) {
        availableMonths.forEach((m, idx) => {
          next[m.monthKey] = idx === 0;
        });
        return next;
      }
      availableMonths.forEach((m) => {
        if (!(m.monthKey in next)) {
          next[m.monthKey] = false;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [availableMonths]);

  const filteredLetters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return letters.filter((l) => {
      if (typeFilter !== 'ALL' && l.letterType !== typeFilter) return false;
      if (monthFilter !== 'ALL' && getLetterMonthKey(l) !== monthFilter) return false;
      if (!q) return true;
      return (
        l.agendaNumber.toLowerCase().includes(q) ||
        l.letterNumber.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        l.senderOrRecipient.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q) ||
        l.fileName.toLowerCase().includes(q) ||
        formatLetterMonthLabel(getLetterMonthKey(l)).toLowerCase().includes(q)
      );
    });
  }, [letters, typeFilter, monthFilter, searchQuery]);

  // Flat list ordered strictly: Surat Masuk -> Surat Keluar -> Surat Lainnya (used for printing & Excel)
  const orderedPrintLetters = useMemo(() => {
    return [...filteredLetters].sort(compareLettersForAgenda);
  }, [filteredLetters]);

  // Grouped per month (newest month first) for tidy on-screen browsing
  const groupedLettersByMonth = useMemo(() => {
    const map = new Map<
      string,
      {
        monthKey: string;
        label: string;
        items: SchoolLetter[];
        incoming: number;
        outgoing: number;
        other: number;
      }
    >();

    filteredLetters.forEach((l) => {
      const key = getLetterMonthKey(l);
      let group = map.get(key);
      if (!group) {
        group = {
          monthKey: key,
          label: formatLetterMonthLabel(key),
          items: [],
          incoming: 0,
          outgoing: 0,
          other: 0,
        };
        map.set(key, group);
      }
      group.items.push(l);
      if (l.letterType === 'Surat Masuk') group.incoming++;
      else if (l.letterType === 'Surat Keluar') group.outgoing++;
      else group.other++;
    });

    return Array.from(map.values())
      .map((group) => ({
        ...group,
        items: [...group.items].sort(compareLettersForAgenda),
      }))
      .sort((a, b) => {
        if (a.monthKey === 'TANPA_TANGGAL') return 1;
        if (b.monthKey === 'TANPA_TANGGAL') return -1;
        return b.monthKey.localeCompare(a.monthKey);
      });
  }, [filteredLetters]);

  const forceExpandAllGroups =
    searchQuery.trim().length > 0 || monthFilter !== 'ALL' || groupedLettersByMonth.length === 1;

  const isMonthExpanded = (monthKey: string) =>
    forceExpandAllGroups ? true : Boolean(expandedMonths[monthKey]);

  const toggleMonthGroup = (monthKey: string) => {
    if (forceExpandAllGroups) return;
    setExpandedMonths((prev) => ({
      ...prev,
      [monthKey]: !prev[monthKey],
    }));
  };

  const handleExpandAllMonths = () => {
    const next: Record<string, boolean> = {};
    groupedLettersByMonth.forEach((g) => {
      next[g.monthKey] = true;
    });
    setExpandedMonths((prev) => ({ ...prev, ...next }));
  };

  const handleCollapseAllMonths = () => {
    const next: Record<string, boolean> = {};
    groupedLettersByMonth.forEach((g) => {
      next[g.monthKey] = false;
    });
    setExpandedMonths((prev) => ({ ...prev, ...next }));
  };

  const allMonthsExpanded =
    groupedLettersByMonth.length > 0 &&
    groupedLettersByMonth.every((g) => Boolean(expandedMonths[g.monthKey]));

  const handleFileSelected = async (file: File | null) => {
    const reqId = ++extractReqIdRef.current;
    setSelectedFile(file);

    if (!file) {
      setExtractingFile(false);
      setMatchedArchiveInfo(null);
      setAutoFilledFromFile(false);
      if (!editingLetter) {
        const today = getLocalDateISO();
        setFormLetterNumber(buildAutoLetterNumber(letters, formType, today));
        setLetterNumberSource('auto');
      }
      return;
    }

    // Immediate filename pass so fields fill without delay
    const initialParsed = extractLetterMetadataFromFilenameOnly({
      fileName: file.name,
      fileSizeBytes: file.size,
      lastModifiedMs: file.lastModified,
      existingLetters: letters,
      fallbackType: formType,
      schoolName: settings.schoolName,
    });

    setMatchedArchiveInfo(initialParsed.matchedArchive);
    setAutoFilledFromFile(true);

    if (!editingLetter) {
      setFormType(initialParsed.letterType);
      setFormAgendaNumber(initialParsed.agendaNumber);
      setFormLetterNumber(initialParsed.letterNumber);
      setLetterNumberSource(initialParsed.letterNumberSource);
      setFormLetterDate(initialParsed.letterDate);
      setFormArchiveDate(initialParsed.archiveDate);
      setFormSenderOrRecipient(initialParsed.senderOrRecipient);
      setFormSubject(initialParsed.subject);
      setFormDescription(initialParsed.description);
    } else {
      if (!formSubject.trim()) setFormSubject(initialParsed.subject);
      if (!formSenderOrRecipient.trim()) setFormSenderOrRecipient(initialParsed.senderOrRecipient);
      if (!formLetterNumber.trim() || initialParsed.letterNumberSource === 'filename') {
        setFormLetterNumber(initialParsed.letterNumber);
        setLetterNumberSource(initialParsed.letterNumberSource);
      }
      if (!formDescription.trim()) setFormDescription(initialParsed.description);
    }

    if (initialParsed.matchedArchive) {
      setExtractingFile(false);
      showToast(
        'File sudah pernah tersimpan & terarsipkan — seluruh data surat terisi otomatis.',
        'info'
      );
      return;
    }

    // Deep content pass (PDF / DOCX / Excel / Text / OCR gambar)
    setExtractingFile(true);
    try {
      const deepParsed = await extractLetterMetadataAsync({
        file,
        existingLetters: letters,
        fallbackType: formType,
        schoolName: settings.schoolName,
      });

      if (extractReqIdRef.current !== reqId) return;

      if (!editingLetter) {
        setFormType(deepParsed.letterType);
        setFormAgendaNumber(deepParsed.agendaNumber);
        setFormLetterNumber(deepParsed.letterNumber);
        setLetterNumberSource(deepParsed.letterNumberSource);
        setFormLetterDate(deepParsed.letterDate);
        setFormArchiveDate(deepParsed.archiveDate);
        setFormSenderOrRecipient(deepParsed.senderOrRecipient);
        setFormSubject(deepParsed.subject);
        setFormDescription(deepParsed.description);
      } else {
        if (
          deepParsed.letterNumberSource === 'content' ||
          deepParsed.letterNumberSource === 'filename' ||
          !formLetterNumber.trim()
        ) {
          setFormLetterNumber(deepParsed.letterNumber);
          setLetterNumberSource(deepParsed.letterNumberSource);
        }
        if (!formSubject.trim()) setFormSubject(deepParsed.subject);
        if (!formSenderOrRecipient.trim()) setFormSenderOrRecipient(deepParsed.senderOrRecipient);
        if (!formDescription.trim()) setFormDescription(deepParsed.description);
      }

      if (deepParsed.letterNumberSource === 'content') {
        showToast(
          `Nomor surat (${deepParsed.letterNumber}) terbaca otomatis dari isi lampiran.`,
          'success'
        );
      } else if (deepParsed.letterNumberSource === 'filename') {
        showToast(
          `Nomor surat (${deepParsed.letterNumber}) terbaca otomatis dari nama file lampiran.`,
          'success'
        );
      } else {
        showToast('Data surat terisi otomatis dari file yang dilampirkan.', 'success');
      }
    } catch (err) {
      console.error('Deep letter extraction error:', err);
      if (extractReqIdRef.current === reqId) {
        showToast('Sebagian data terisi dari nama file. Lengkapi kolom lain bila perlu.', 'info');
      }
    } finally {
      if (extractReqIdRef.current === reqId) {
        setExtractingFile(false);
      }
    }
  };

  const openAddModal = (defaultType: LetterType = 'Surat Masuk') => {
    if (!isAdmin) return;
    extractReqIdRef.current++;
    const today = getLocalDateISO();
    setEditingLetter(null);
    setExtractingFile(false);
    setFormType(defaultType);
    setFormAgendaNumber(buildNextAgendaNumber(letters, defaultType, today));
    setFormLetterNumber(buildAutoLetterNumber(letters, defaultType, today));
    setLetterNumberSource('auto');
    setFormLetterDate(today);
    setFormArchiveDate(today);
    setFormSenderOrRecipient('');
    setFormSubject('');
    setFormDescription('');
    setSelectedFile(null);
    setMatchedArchiveInfo(null);
    setAutoFilledFromFile(false);
    setModalOpen(true);
  };

  const openEditModal = (letter: SchoolLetter) => {
    if (!isAdmin) return;
    extractReqIdRef.current++;
    setEditingLetter(letter);
    setExtractingFile(false);
    setFormType(letter.letterType);
    setFormAgendaNumber(letter.agendaNumber);
    setFormLetterNumber(letter.letterNumber);
    setLetterNumberSource('manual');
    setFormLetterDate(letter.letterDate);
    setFormArchiveDate(letter.archiveDate);
    setFormSenderOrRecipient(letter.senderOrRecipient);
    setFormSubject(letter.subject);
    setFormDescription(letter.description);
    setSelectedFile(null);
    setMatchedArchiveInfo(null);
    setAutoFilledFromFile(false);
    setModalOpen(true);
  };

  const handleTypeSwitchInModal = (nextType: LetterType) => {
    setFormType(nextType);
    if (!editingLetter) {
      setFormAgendaNumber(buildNextAgendaNumber(letters, nextType, formArchiveDate));
      if (!formLetterNumber.trim() || letterNumberSource === 'auto') {
        setFormLetterNumber(buildAutoLetterNumber(letters, nextType, formLetterDate));
        setLetterNumberSource('auto');
      }
      if (
        !formSenderOrRecipient.trim() ||
        formSenderOrRecipient === 'Pengirim / Instansi Terlampir' ||
        formSenderOrRecipient === 'Penerima / Tujuan Terlampir' ||
        formSenderOrRecipient === (settings.schoolName || 'Arsip Internal Sekolah')
      ) {
        if (selectedFile) {
          setFormSenderOrRecipient(defaultPartyForType(nextType, settings.schoolName));
        }
      }
    }
  };

  const resolveSaveFields = () => {
    const fallbackMeta = selectedFile
      ? extractLetterMetadataFromFilenameOnly({
          fileName: selectedFile.name,
          fileSizeBytes: selectedFile.size,
          lastModifiedMs: selectedFile.lastModified,
          existingLetters: letters,
          fallbackType: formType,
          schoolName: settings.schoolName,
        })
      : null;

    const cleanLetterDate = /^\d{4}-\d{2}-\d{2}$/.test(formLetterDate)
      ? formLetterDate
      : fallbackMeta?.letterDate || getLocalDateISO();
    const cleanArchiveDate = /^\d{4}-\d{2}-\d{2}$/.test(formArchiveDate)
      ? formArchiveDate
      : getLocalDateISO();
    const cleanAgenda = (
      formAgendaNumber.trim() ||
      fallbackMeta?.agendaNumber ||
      buildNextAgendaNumber(letters, formType, cleanArchiveDate)
    ).slice(0, 40);
    const cleanNumber = (
      formLetterNumber.trim() ||
      fallbackMeta?.letterNumber ||
      buildAutoLetterNumber(letters, formType, cleanLetterDate)
    ).slice(0, 80);
    const cleanSubject = (
      formSubject.trim() ||
      fallbackMeta?.subject ||
      'Arsip Surat'
    ).slice(0, 200);
    const cleanParty = (
      formSenderOrRecipient.trim() ||
      fallbackMeta?.senderOrRecipient ||
      defaultPartyForType(formType, settings.schoolName)
    ).slice(0, 150);
    const cleanDesc = (
      formDescription.trim() ||
      fallbackMeta?.description ||
      ''
    ).slice(0, 2000);

    return {
      cleanLetterDate,
      cleanArchiveDate,
      cleanAgenda,
      cleanNumber,
      cleanSubject,
      cleanParty,
      cleanDesc,
    };
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    if (!selectedFile && !editingLetter) {
      if (!formSubject.trim()) {
        showToast('Lampirkan file surat atau isi Perihal / Judul Surat terlebih dahulu.', 'error');
        return;
      }
      if (!formSenderOrRecipient.trim()) {
        showToast(
          formType === 'Surat Masuk'
            ? 'Pengirim / asal surat wajib diisi jika tidak melampirkan file.'
            : 'Tujuan / pihak terkait wajib diisi jika tidak melampirkan file.',
          'error'
        );
        return;
      }
    }

    const {
      cleanLetterDate,
      cleanArchiveDate,
      cleanAgenda,
      cleanNumber,
      cleanSubject,
      cleanParty,
      cleanDesc,
    } = resolveSaveFields();

    setSaving(true);
    setSavingProgressText(selectedFile ? 'Mengompresi file lampiran...' : 'Menyimpan arsip...');
    try {
      let fileName = editingLetter?.fileName || '';
      let fileMimeType = editingLetter?.fileMimeType || '';
      let fileSizeBytes = editingLetter?.fileSizeBytes || 0;
      let fileDataUrl = editingLetter?.fileDataUrl || '';
      let fileChunkCount = editingLetter?.fileChunkCount || 0;
      let chunkDataUrl: string | undefined;
      let savedCompressionSummary = '';
      const previousChunkCount = editingLetter?.fileChunkCount || 0;

      if (selectedFile) {
        const prepared = await prepareCompressedLetterAttachment(selectedFile, (text) => {
          setSavingProgressText(text);
        });
        if (prepared.tooLarge) {
          showToast(
            `Ukuran file (${formatLetterFileSize(prepared.originalSizeBytes)}) melebihi batas maksimal 6 MB. Silakan gunakan file berukuran lebih kecil.`,
            'error'
          );
          setSaving(false);
          setSavingProgressText('');
          return;
        }
        fileName = prepared.fileName;
        fileMimeType = prepared.fileMimeType;
        fileSizeBytes = prepared.compressedSizeBytes;
        fileDataUrl = prepared.fileDataUrl;
        chunkDataUrl = prepared.chunkDataUrl;
        fileChunkCount = 0;
        if (prepared.wasCompressed && prepared.savedPercent > 0) {
          savedCompressionSummary = ` (dikompres otomatis: ${formatLetterFileSize(
            prepared.originalSizeBytes
          )} → ${formatLetterFileSize(prepared.compressedSizeBytes)}, hemat ${prepared.savedPercent}%)`;
        }
        setSavingProgressText('Menyimpan arsip surat...');
      } else if (!fileName) {
        fileName = buildArchiveFilename({
          letterType: formType,
          agendaNumber: cleanAgenda,
          letterDate: cleanLetterDate,
          subject: cleanSubject,
          ext: 'pdf',
        }).slice(0, 200);
        fileMimeType = 'application/pdf';
      }

      if (editingLetter) {
        await updateSchoolLetterInFirestore({
          letterId: editingLetter.id,
          letterType: formType,
          agendaNumber: cleanAgenda,
          letterNumber: cleanNumber,
          letterDate: cleanLetterDate,
          archiveDate: cleanArchiveDate,
          senderOrRecipient: cleanParty,
          subject: cleanSubject,
          description: cleanDesc,
          fileName,
          fileMimeType,
          fileSizeBytes,
          fileDataUrl,
          fileChunkCount,
          previousChunkCount,
          chunkDataUrl,
          archivedByName: (archivedByName || 'Guru / Admin').slice(0, 120),
          uid,
        });
      } else {
        await createSchoolLetterInFirestore({
          letterType: formType,
          agendaNumber: cleanAgenda,
          letterNumber: cleanNumber,
          letterDate: cleanLetterDate,
          archiveDate: cleanArchiveDate,
          senderOrRecipient: cleanParty,
          subject: cleanSubject,
          description: cleanDesc,
          fileName,
          fileMimeType,
          fileSizeBytes,
          fileDataUrl,
          chunkDataUrl,
          archivedByName: (archivedByName || 'Guru / Admin').slice(0, 120),
          uid,
        });
      }

      const savedMonthKey = /^\d{4}-\d{2}/.test(cleanLetterDate)
        ? cleanLetterDate.slice(0, 7)
        : /^\d{4}-\d{2}/.test(cleanArchiveDate)
        ? cleanArchiveDate.slice(0, 7)
        : 'TANPA_TANGGAL';
      setExpandedMonths((prev) => ({ ...prev, [savedMonthKey]: true }));
      setModalOpen(false);
      if (selectedFile) {
        showToast(
          `Surat "${cleanSubject}" berhasil diarsipkan${savedCompressionSummary || ` (${fileName})`}.`,
          'success'
        );
      } else {
        showToast(`Arsip surat "${cleanSubject}" berhasil disimpan.`, 'success');
      }
    } catch (err) {
      showToast(formatAppErrorMessage(err, 'Gagal menyimpan arsip surat.'), 'error');
    } finally {
      setSaving(false);
      setSavingProgressText('');
    }
  };

  const handleDeleteLetter = (letter: SchoolLetter) => {
    if (!isAdmin) return;
    setConfirmState({
      open: true,
      title: 'Hapus Arsip Surat',
      message: (
        <>
          Hapus arsip surat <strong>{letter.subject}</strong> (No. Agenda{' '}
          <span className="font-mono">{letter.agendaNumber}</span>) dari aplikasi?
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Hapus Arsip',
          variant: 'danger',
          onClick: async () => {
            try {
              await deleteSchoolLetterInFirestore(letter.id, letter.fileChunkCount || 0);
              if (viewingLetter?.id === letter.id) setViewingLetter(null);
              showToast('Arsip surat berhasil dihapus dari aplikasi.', 'success');
            } catch (err) {
              showToast(formatAppErrorMessage(err, 'Gagal menghapus arsip surat.'), 'error');
            }
          },
        },
      ],
    });
  };

  const handleDownloadPdfSheet = async (letter: SchoolLetter) => {
    try {
      const blob = await buildLetterArchivePdfBlob({
        settings,
        letterType: letter.letterType,
        agendaNumber: letter.agendaNumber,
        letterNumber: letter.letterNumber,
        letterDate: letter.letterDate,
        archiveDate: letter.archiveDate,
        senderOrRecipient: letter.senderOrRecipient,
        subject: letter.subject,
        description: letter.description,
        archivedByName: letter.archivedByName,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = buildArchiveFilename({
        letterType: letter.letterType,
        agendaNumber: letter.agendaNumber,
        letterDate: letter.letterDate,
        subject: letter.subject,
        ext: 'pdf',
      });
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      showToast('Gagal membuat file PDF lembar arsip surat.', 'error');
    }
  };

  const handleDownloadAttachedOrPdf = async (letter: SchoolLetter) => {
    if (hasStoredLetterAttachment(letter)) {
      setDownloadingLetterId(letter.id);
      try {
        const dataUrl =
          viewingLetter?.id === letter.id && viewingDataUrl
            ? viewingDataUrl
            : await loadSchoolLetterOriginalDataUrl(letter);
        if (!dataUrl) {
          showToast('File surat asli belum tersedia. Mengunduh lembar arsip PDF.', 'info');
          await handleDownloadPdfSheet(letter);
          return;
        }

        const decoded = decodeDataUrlToBytes(dataUrl);
        let blobUrl: string | null = null;
        if (decoded) {
          const mime = inferMimeTypeFromFileName(
            letter.fileName || '',
            letter.fileMimeType || decoded.mimeType
          );
          const blob = new Blob([decoded.bytes.slice()], { type: mime });
          blobUrl = URL.createObjectURL(blob);
        }

        const link = document.createElement('a');
        link.href = blobUrl || dataUrl;
        link.download = letter.fileName || buildArchiveFilename({
          letterType: letter.letterType,
          agendaNumber: letter.agendaNumber,
          letterDate: letter.letterDate,
          subject: letter.subject,
          ext: 'pdf',
        });
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        if (blobUrl) {
          window.setTimeout(() => URL.revokeObjectURL(blobUrl as string), 10000);
        }
      } catch (err) {
        showToast(formatAppErrorMessage(err, 'Gagal mengunduh file surat asli.'), 'error');
      } finally {
        setDownloadingLetterId(null);
      }
      return;
    }

    showToast('File surat asli belum dilampirkan. Mengunduh lembar arsip PDF (F4).', 'info');
    await handleDownloadPdfSheet(letter);
  };

  const handleExportExcel = () => {
    if (orderedPrintLetters.length === 0) {
      showToast('Belum ada data surat sesuai filter untuk diekspor.', 'info');
      return;
    }
    const periodLabel =
      monthFilter === 'ALL'
        ? 'Semua Bulan'
        : `Bulan ${formatLetterMonthLabel(monthFilter)}`;
    const aoa: Array<Array<string | number>> = [
      ['BUKU AGENDA ARSIP SURAT (MASUK, KELUAR & LAINNYA)'],
      [(settings.schoolName || 'SEKOLAH DASAR').toUpperCase()],
      [`Arsip Tersimpan di Aplikasi · ${periodLabel} · Per Tanggal ${todayDisplay}`],
      [],
      [
        'No',
        'No. Agenda',
        'Jenis Surat',
        'Nomor Surat',
        'Tanggal Surat',
        'Tanggal Arsip',
        'Pengirim / Tujuan',
        'Perihal',
        'Keterangan',
        'Nama Lampiran',
        'Diarsipkan Oleh',
      ],
      ...orderedPrintLetters.map((l, idx) => [
        idx + 1,
        l.agendaNumber,
        l.letterType,
        l.letterNumber,
        l.letterDate,
        l.archiveDate,
        l.senderOrRecipient,
        l.subject,
        l.description || '-',
        l.fileName || '-',
        l.archivedByName || '-',
      ]),
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 10 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 10 } },
    ];
    ws['!cols'] = [
      { wch: 5 },
      { wch: 15 },
      { wch: 15 },
      { wch: 24 },
      { wch: 13 },
      { wch: 13 },
      { wch: 24 },
      { wch: 28 },
      { wch: 30 },
      { wch: 26 },
      { wch: 22 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Arsip_Surat');
    const suffix = monthFilter === 'ALL' ? todayIso : `${monthFilter}_${todayIso}`;
    XLSX.writeFile(wb, `Arsip_Surat_${suffix}.xlsx`);
    showToast('Buku Agenda Arsip Surat berhasil diekspor ke Excel.', 'success');
  };

  const renderLetterRow = (
    letter: SchoolLetter,
    displayNo: number,
    options: { forPrint: boolean }
  ) => {
    const typeColorClass =
      letter.letterType === 'Surat Masuk'
        ? 'bg-sky-50 text-sky-800 border-sky-200'
        : letter.letterType === 'Surat Keluar'
        ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
        : 'bg-slate-100 text-slate-800 border-slate-200';

    return (
      <tr key={`${options.forPrint ? 'p' : 's'}_${letter.id}`} className="align-top hover:bg-slate-50/70">
        <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-500">
          {displayNo}
        </td>
        <td className="whitespace-nowrap px-3 py-3 font-mono font-semibold tabular-nums text-navy-900">
          {letter.agendaNumber}
        </td>
        <td className="whitespace-nowrap px-3 py-3">
          <span
            className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${typeColorClass}`}
          >
            {letter.letterType}
          </span>
        </td>
        <td className="px-3 py-3 font-mono text-slate-800">
          {letter.letterNumber}
        </td>
        <td className="whitespace-nowrap px-3 py-3 font-mono tabular-nums text-slate-700">
          {formatIndonesianDate(letter.letterDate)}
        </td>
        <td className="px-3 py-3 font-medium text-slate-800">
          {letter.senderOrRecipient}
        </td>
        <td className="px-3 py-3">
          <p className="font-semibold text-slate-900">{letter.subject}</p>
          {letter.description && (
            <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
              {letter.description}
            </p>
          )}
        </td>
        <td className="px-3 py-3">
          <LetterAttachmentCell
            letter={letter}
            canEdit={isAdmin}
            isDownloading={downloadingLetterId === letter.id}
            forPrint={options.forPrint}
            onView={() => setViewingLetter(letter)}
            onDownload={() => void handleDownloadAttachedOrPdf(letter)}
            onAttachFile={() => openEditModal(letter)}
          />
        </td>
        {!options.forPrint && (
          <td className="no-print px-3 py-2.5 text-right">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewingLetter(letter)}
                title="Lihat Detail & Lampiran Surat"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-navy-700 transition-colors hover:bg-navy-50 hover:text-navy-900"
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditModal(letter)}
                    title="Edit Arsip Surat"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-navy-900"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteLetter(letter)}
                    title="Hapus Arsip Surat"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 transition-colors hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </td>
        )}
      </tr>
    );
  };

  return (
    <section className="space-y-6">
      {/* Header Card */}
      <div className="no-print overflow-hidden rounded-2xl border border-teal-700/25 bg-[linear-gradient(132deg,#091A31_0%,#0F294A_48%,#0F766E_100%)] p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-teal-100">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white sm:text-lg">
                Arsip Surat
              </h2>
              <p className="mt-0.5 text-xs text-teal-100/90">
                {settings.schoolName} · Pengarsipan Surat Masuk, Surat Keluar, dan Surat Lainnya tersusun per bulan di database aplikasi (cetak tetap urut Surat Masuk, Keluar &amp; Lainnya).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-emerald-300/40 bg-emerald-500/85 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-600"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Export Agenda Excel</span>
            </button>

            <button
              type="button"
              onClick={() =>
                printDocument({
                  title: 'Buku_Agenda_Arsip_Surat',
                  orientation: 'landscape',
                  paperSize: 'F4',
                })
              }
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak Agenda (F4)</span>
            </button>

            {onOpenGenerator && (
              <button
                type="button"
                onClick={onOpenGenerator}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-white/25 bg-white/15 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
              >
                <FilePenLine className="h-4 w-4" />
                <span>Generator Surat</span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => openAddModal(typeFilter === 'ALL' ? 'Surat Masuk' : typeFilter)}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-white px-4 text-xs font-semibold text-teal-950 shadow-xs transition-colors hover:bg-teal-50"
              >
                <Plus className="h-4 w-4" />
                <span>Arsipkan Surat Baru</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {!isAdmin && (
        <div className="no-print flex items-center gap-2.5 rounded-xl border border-teal-200 bg-teal-50/75 px-4 py-3 text-xs text-teal-950">
          <Lock className="h-4 w-4 shrink-0 text-teal-700" />
          <span>
            <strong>Mode Lihat Saja:</strong> Data dan arsip surat hanya dapat ditambahkan, diedit, atau dihapus oleh <strong>Admin Sekolah</strong>. Anda tetap dapat melihat pratinjau, mengunduh berkas, mengekspor Excel, dan mencetak agenda surat.
          </span>
        </div>
      )}

      {/* Stats & Filter Bar */}
      <div className="no-print space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <button
            type="button"
            onClick={() => setTypeFilter('ALL')}
            className={`rounded-xl border px-4 py-3.5 text-left transition-all ${
              typeFilter === 'ALL'
                ? 'border-teal-700 bg-teal-50/70 ring-2 ring-teal-700/15'
                : 'border-teal-200/75 bg-white hover:border-teal-300'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-800">
              Total Arsip
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-teal-950">
              {stats.total}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('Surat Masuk')}
            className={`rounded-xl border px-4 py-3.5 text-left transition-all ${
              typeFilter === 'Surat Masuk'
                ? 'border-sky-600 bg-sky-50 ring-2 ring-sky-600/20'
                : 'border-sky-200 bg-sky-50/50 hover:border-sky-300'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">
              Surat Masuk
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-900">
              {stats.incoming}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('Surat Keluar')}
            className={`rounded-xl border px-4 py-3.5 text-left transition-all ${
              typeFilter === 'Surat Keluar'
                ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-600/20'
                : 'border-indigo-200 bg-indigo-50/50 hover:border-indigo-300'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
              Surat Keluar
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-indigo-900">
              {stats.outgoing}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('Surat Lainnya')}
            className={`rounded-xl border px-4 py-3.5 text-left transition-all ${
              typeFilter === 'Surat Lainnya'
                ? 'border-slate-700 bg-slate-100 ring-2 ring-slate-700/15'
                : 'border-slate-200 bg-slate-50/80 hover:border-slate-300'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Surat Lainnya
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {stats.other}
            </p>
          </button>
          <div className="col-span-2 rounded-xl border border-emerald-200 bg-emerald-50/55 px-4 py-3.5 sm:col-span-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
              Berkas Tersimpan
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-800">
              {stats.withAttachment}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-teal-200/75 bg-white p-4 shadow-xs xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', ...LETTER_TYPES] as const).map((t) => {
              const active = typeFilter === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                      : 'border-teal-200/80 bg-teal-50/40 text-teal-950 hover:bg-teal-50'
                  }`}
                >
                  {t === 'Surat Masuk' && <Inbox className="h-3.5 w-3.5" />}
                  {t === 'Surat Keluar' && <Send className="h-3.5 w-3.5" />}
                  {t === 'Surat Lainnya' && <FileText className="h-3.5 w-3.5" />}
                  <span>{t === 'ALL' ? 'Semua Jenis Surat' : t}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center xl:flex-1 xl:justify-end">
            <div className="relative sm:w-56">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-600" />
              <select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                aria-label="Filter bulan arsip surat"
                className="h-10 w-full rounded-lg border border-teal-200/80 bg-white pl-9 pr-3 text-xs font-semibold text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              >
                <option value="ALL">
                  Semua Bulan ({letters.length})
                </option>
                {availableMonths.map((m) => (
                  <option key={m.monthKey} value={m.monthKey}>
                    {m.label} ({m.total})
                  </option>
                ))}
              </select>
            </div>

            <div className="relative flex-1 sm:min-w-[240px] xl:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari no. agenda, no. surat, perihal..."
                className="h-10 w-full rounded-lg border border-teal-200/80 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            {!forceExpandAllGroups && groupedLettersByMonth.length > 1 && (
              <button
                type="button"
                onClick={allMonthsExpanded ? handleCollapseAllMonths : handleExpandAllMonths}
                className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-teal-200 bg-teal-50/70 px-3 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100"
              >
                {allMonthsExpanded ? 'Tutup Semua' : 'Buka Semua'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Printable Ledger Sheet */}
      <div className="print-card overflow-hidden rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="mb-5 flex flex-col items-center justify-center gap-3 border-b border-slate-200 pb-4 text-center sm:flex-row sm:gap-5">
          <img
            src={getSchoolLogoSrc(settings)}
            alt="Logo Resmi Sekolah"
            className="h-16 w-16 shrink-0 object-contain"
          />
          <div>
            <h2 className="text-base font-bold uppercase tracking-wide text-navy-900 sm:text-lg">
              {settings.schoolName || 'SEKOLAH DASAR'}
            </h2>
            <p className="text-xs text-slate-500">{settings.schoolAddress}</p>
            <h3 className="mt-2 text-sm font-bold uppercase tracking-wide text-slate-900">
              {typeFilter === 'ALL'
                ? 'BUKU AGENDA ARSIP SURAT (MASUK, KELUAR & LAINNYA)'
                : `BUKU AGENDA ${typeFilter.toUpperCase()}`}
            </h3>
            <p className="mt-0.5 text-xs font-medium text-slate-600">
              Tahun Ajaran {settings.academicYear} · Semester {settings.semester}
              {monthFilter !== 'ALL' ? ` · Periode ${formatLetterMonthLabel(monthFilter)}` : ' · Semua Bulan'} · Per Tanggal{' '}
              {todayDisplay}
            </p>
          </div>
        </div>

        {letters.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <FolderOpen className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-slate-900">
              Belum ada surat yang diarsipkan
            </h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              Tambahkan Surat Masuk, Surat Keluar, atau Surat Lainnya. Cukup lampirkan file surat dan data lainnya otomatis terisi dan tersimpan di aplikasi.
            </p>
            {isAdmin && (
              <div className="no-print mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openAddModal('Surat Masuk')}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800"
                >
                  <Plus className="h-4 w-4" />
                  <span>Arsipkan Surat Pertama</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* On-screen View: Grouped Per Month (collapsible folders so archive stays tidy) */}
            <div className="no-print space-y-3.5">
              {groupedLettersByMonth.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-10 text-center">
                  <p className="text-sm font-medium text-slate-600">
                    Tidak ada arsip surat yang sesuai dengan filter atau pencarian.
                  </p>
                  {(typeFilter !== 'ALL' || monthFilter !== 'ALL' || searchQuery.trim()) && (
                    <button
                      type="button"
                      onClick={() => {
                        setTypeFilter('ALL');
                        setMonthFilter('ALL');
                        setSearchQuery('');
                      }}
                      className="mt-3 inline-flex h-9 items-center rounded-lg border border-teal-300 bg-white px-3 text-xs font-semibold text-teal-800 hover:bg-teal-50"
                    >
                      Tampilkan Semua Arsip
                    </button>
                  )}
                </div>
              ) : (
                groupedLettersByMonth.map((group) => {
                  const isOpen = isMonthExpanded(group.monthKey);
                  return (
                    <div
                      key={group.monthKey}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs"
                    >
                      <button
                        type="button"
                        onClick={() => toggleMonthGroup(group.monthKey)}
                        aria-expanded={isOpen}
                        className={`flex w-full flex-col gap-2 px-4 py-3 text-left transition-colors sm:flex-row sm:items-center sm:justify-between ${
                          isOpen
                            ? 'border-b border-teal-200/80 bg-teal-50/60 hover:bg-teal-50'
                            : 'bg-slate-50/80 hover:bg-slate-100/80'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-700/10 text-teal-800">
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-navy-900">
                              {group.label}
                            </p>
                            <p className="text-[11px] font-medium text-slate-500">
                              {group.items.length} arsip surat
                              {!forceExpandAllGroups && (isOpen ? ' · Klik untuk tutup' : ' · Klik untuk buka')}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pl-10 sm:pl-0">
                          {group.incoming > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                              <Inbox className="h-3 w-3" />
                              <span>Masuk: {group.incoming}</span>
                            </span>
                          )}
                          {group.outgoing > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">
                              <Send className="h-3 w-3" />
                              <span>Keluar: {group.outgoing}</span>
                            </span>
                          )}
                          {group.other > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                              <FileText className="h-3 w-3" />
                              <span>Lainnya: {group.other}</span>
                            </span>
                          )}
                        </div>
                      </button>

                      {isOpen && (
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
                            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                              <tr>
                                <th className="w-11 px-3 py-2.5 text-center">No</th>
                                <th className="w-28 px-3 py-2.5">No. Agenda</th>
                                <th className="w-28 px-3 py-2.5">Jenis</th>
                                <th className="min-w-[140px] px-3 py-2.5">Nomor Surat</th>
                                <th className="w-28 px-3 py-2.5">Tgl Surat</th>
                                <th className="min-w-[150px] px-3 py-2.5">Pengirim / Tujuan</th>
                                <th className="min-w-[200px] px-3 py-2.5">Perihal &amp; Keterangan</th>
                                <th className="w-60 px-3 py-2.5">Tampilan Berkas Surat</th>
                                <th className="no-print w-28 px-3 py-2.5 text-right">Aksi</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {group.items.map((letter, idx) =>
                                renderLetterRow(letter, idx + 1, { forPrint: false })
                              )}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Print View: Single Flat Agenda Ordered Strictly by Surat Masuk -> Surat Keluar -> Surat Lainnya */}
            <div className="print-only print-table-wrap overflow-x-auto rounded-lg border border-slate-200">
              <table className="print-table w-full min-w-[940px] border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                  <tr>
                    <th className="w-11 px-3 py-3 text-center">No</th>
                    <th className="w-28 px-3 py-3">No. Agenda</th>
                    <th className="w-28 px-3 py-3">Jenis</th>
                    <th className="min-w-[140px] px-3 py-3">Nomor Surat</th>
                    <th className="w-28 px-3 py-3">Tgl Surat</th>
                    <th className="min-w-[150px] px-3 py-3">Pengirim / Tujuan</th>
                    <th className="min-w-[200px] px-3 py-3">Perihal &amp; Keterangan</th>
                    <th className="w-56 px-3 py-3">Berkas Surat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orderedPrintLetters.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                        Tidak ada arsip surat yang sesuai dengan filter atau pencarian.
                      </td>
                    </tr>
                  ) : (
                    orderedPrintLetters.map((letter, idx) =>
                      renderLetterRow(letter, idx + 1, { forPrint: true })
                    )
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="print-only signature-block mt-8 flex justify-end">
          <div className="w-64 text-center text-xs text-slate-900">
            <p>
              {settings.city}, {todayDisplay}
            </p>
            <p className="mt-0.5 font-semibold">Kepala Sekolah,</p>
            <PrincipalSignatureImage settings={settings} align="center" />
            <p className="font-bold underline">
              {settings.principalName || '_________________________'}
            </p>
            <p>NIP. {settings.principalNip || '-'}</p>
          </div>
        </div>
      </div>

      {/* Modal Tambah / Edit Arsip Surat */}
      {modalOpen && isAdmin && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-navy-900">
                  {editingLetter ? 'Edit Arsip Surat' : 'Arsipkan Surat Baru'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Cukup lampirkan file surat — data agenda &amp; arsip terisi otomatis dan tersimpan di aplikasi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="mt-4 space-y-4">
              {/* Step 1: Lampiran File Surat */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOverFile(true);
                }}
                onDragLeave={() => setIsDragOverFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOverFile(false);
                  const dropped = e.dataTransfer.files?.[0] || null;
                  if (dropped) handleFileSelected(dropped);
                }}
                className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
                  isDragOverFile
                    ? 'border-navy-700 bg-navy-50/80'
                    : 'border-navy-200 bg-slate-50/80'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-bold text-navy-900">
                        Lampirkan File Surat (Cukup Lampirkan File Saja)
                      </p>
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        <Sparkles className="h-3 w-3" />
                        <span>Kompresi &amp; Pengisian Otomatis Aktif</span>
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Pilih atau seret file (PDF, JPG/Foto, Word, Excel, atau lainnya hingga <strong>6 MB</strong>). File otomatis dikompresi untuk menghemat ruang penyimpanan dan tetap tampil &amp; terunduh sesuai format aslinya.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 text-xs font-semibold text-white hover:bg-navy-800"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{selectedFile ? 'Ganti File' : 'Pilih File Surat'}</span>
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    handleFileSelected(f);
                    e.target.value = '';
                  }}
                />

                {selectedFile ? (
                  <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                      <span className="flex min-w-0 items-center gap-2">
                        <FileCheck2 className="h-4 w-4 shrink-0 text-emerald-700" />
                        <span className="truncate font-medium">
                          {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleFileSelected(null)}
                        className="shrink-0 text-[11px] font-semibold text-rose-700 hover:underline"
                      >
                        Hapus Lampiran
                      </button>
                    </div>

                    {extractingFile && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                        Sedang membaca nomor surat &amp; isi lampiran secara otomatis...
                      </div>
                    )}

                    {matchedArchiveInfo && (
                      <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-900">
                        File ini terdeteksi sudah pernah tersimpan &amp; terarsipkan (Agenda{' '}
                        <strong className="font-mono">{matchedArchiveInfo.agendaNumber}</strong>). Data surat di bawah telah diisi otomatis dari arsip tersebut.
                      </div>
                    )}
                  </div>
                ) : editingLetter?.fileName ? (
                  <p className="mt-2 text-[11px] text-slate-600">
                    Lampiran tersimpan saat ini: <span className="font-medium">{editingLetter.fileName}</span>
                  </p>
                ) : null}
              </div>

              {/* Jenis Surat */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="block text-xs font-semibold text-slate-700">
                    Jenis Surat
                  </span>
                  {autoFilledFromFile && (
                    <span className="text-[11px] font-medium text-emerald-700">
                      Data terisi otomatis — Anda masih bisa menyesuaikan jika perlu
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {LETTER_TYPES.map((typeOption) => {
                    const active = formType === typeOption;
                    return (
                      <button
                        key={typeOption}
                        type="button"
                        onClick={() => handleTypeSwitchInModal(typeOption)}
                        className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-navy-900 bg-navy-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {typeOption === 'Surat Masuk' && <Inbox className="h-3.5 w-3.5" />}
                        {typeOption === 'Surat Keluar' && <Send className="h-3.5 w-3.5" />}
                        {typeOption === 'Surat Lainnya' && <FileText className="h-3.5 w-3.5" />}
                        <span>{typeOption}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="surat-agenda" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Nomor Agenda (Otomatis)
                  </label>
                  <input
                    id="surat-agenda"
                    type="text"
                    maxLength={40}
                    value={formAgendaNumber}
                    onChange={(e) => setFormAgendaNumber(e.target.value)}
                    placeholder="Terisi otomatis (Contoh: SM-001/2026)"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label htmlFor="surat-number" className="text-xs font-semibold text-slate-700">
                      Nomor Surat (Otomatis)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setFormLetterNumber(
                          buildAutoLetterNumber(letters, formType, formLetterDate)
                        );
                        setLetterNumberSource('auto');
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-navy-800 hover:text-navy-900"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Buat Ulang</span>
                    </button>
                  </div>
                  <input
                    id="surat-number"
                    type="text"
                    maxLength={80}
                    value={formLetterNumber}
                    onChange={(e) => {
                      setFormLetterNumber(e.target.value);
                      setLetterNumberSource('manual');
                    }}
                    placeholder="Terisi otomatis mengikuti surat yang dilampirkan"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                  {selectedFile && !extractingFile && (
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        letterNumberSource === 'content' || letterNumberSource === 'filename'
                          ? 'text-emerald-700'
                          : letterNumberSource === 'archive'
                          ? 'text-sky-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {letterNumberSource === 'content'
                        ? 'Nomor surat terbaca otomatis dari isi surat yang dilampirkan.'
                        : letterNumberSource === 'filename'
                        ? 'Nomor surat terbaca otomatis dari nama file yang dilampirkan.'
                        : letterNumberSource === 'archive'
                        ? 'Mengikuti nomor surat pada arsip sebelumnya.'
                        : letterNumberSource === 'manual'
                        ? 'Nomor surat disesuaikan secara manual.'
                        : 'Nomor surat tidak ditemukan di dalam lampiran — menggunakan nomor otomatis sistem.'}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="surat-date" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Tanggal Surat (Otomatis)
                  </label>
                  <input
                    id="surat-date"
                    type="date"
                    value={formLetterDate}
                    onChange={(e) => setFormLetterDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>

                <div>
                  <label htmlFor="surat-archive-date" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Tanggal Diarsipkan (Otomatis)
                  </label>
                  <input
                    id="surat-archive-date"
                    type="date"
                    value={formArchiveDate}
                    onChange={(e) => setFormArchiveDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="surat-party" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {formType === 'Surat Masuk'
                    ? 'Pengirim / Asal Surat (Otomatis jika file dilampirkan)'
                    : formType === 'Surat Keluar'
                    ? 'Tujuan / Penerima Surat (Otomatis jika file dilampirkan)'
                    : 'Pihak Terkait / Asal / Tujuan (Otomatis jika file dilampirkan)'}
                </label>
                <input
                  id="surat-party"
                  type="text"
                  maxLength={150}
                  value={formSenderOrRecipient}
                  onChange={(e) => setFormSenderOrRecipient(e.target.value)}
                  placeholder={
                    selectedFile
                      ? 'Terisi otomatis dari lampiran file'
                      : formType === 'Surat Masuk'
                      ? 'Contoh: Dinas Pendidikan & Kebudayaan'
                      : 'Contoh: Orang Tua / Wali Murid Kelas 1–6'
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>

              <div>
                <label htmlFor="surat-subject" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Perihal / Judul Surat (Otomatis jika file dilampirkan)
                </label>
                <input
                  id="surat-subject"
                  type="text"
                  maxLength={200}
                  value={formSubject}
                  onChange={(e) => setFormSubject(e.target.value)}
                  placeholder={
                    selectedFile
                      ? 'Terisi otomatis dari nama file surat'
                      : 'Contoh: Undangan Rapat Kerja Awal Semester'
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>

              <div>
                <label htmlFor="surat-desc" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Ringkasan / Isi Surat
                </label>
                <textarea
                  id="surat-desc"
                  rows={2}
                  maxLength={2000}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Terisi otomatis dari keterangan lampiran atau isi secara manual..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || extractingFile}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {extractingFile
                      ? 'Membaca Lampiran...'
                      : saving
                      ? savingProgressText || 'Menyimpan Arsip...'
                      : editingLetter
                      ? 'Simpan Perubahan'
                      : 'Simpan & Arsipkan di Aplikasi'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pratinjau / Lihat Arsip Surat */}
      {viewingLetter && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-navy-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                    {viewingLetter.agendaNumber}
                  </span>
                  <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-900">
                    {viewingLetter.letterType}
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-700">
                    No: {viewingLetter.letterNumber}
                  </span>
                </div>
                <h3 className="mt-1.5 truncate text-base font-bold text-navy-900">
                  {viewingLetter.subject}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setViewingLetter(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                aria-label="Tutup pratinjau surat"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* Metadata Grid */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <span className="block font-semibold text-slate-500">Tanggal Surat</span>
                  <span className="mt-0.5 block font-mono font-semibold text-slate-900">
                    {formatIndonesianDate(viewingLetter.letterDate)}
                  </span>
                </div>
                <div>
                  <span className="block font-semibold text-slate-500">Tanggal Diarsipkan</span>
                  <span className="mt-0.5 block font-mono font-semibold text-slate-900">
                    {formatIndonesianDate(viewingLetter.archiveDate)}
                  </span>
                </div>
                <div>
                  <span className="block font-semibold text-slate-500">
                    {viewingLetter.letterType === 'Surat Masuk'
                      ? 'Pengirim / Asal'
                      : 'Tujuan / Pihak Terkait'}
                  </span>
                  <span className="mt-0.5 block font-semibold text-slate-900">
                    {viewingLetter.senderOrRecipient}
                  </span>
                </div>
                <div>
                  <span className="block font-semibold text-slate-500">Diarsipkan Oleh</span>
                  <span className="mt-0.5 block font-semibold text-slate-900">
                    {viewingLetter.archivedByName}
                  </span>
                </div>
                {viewingLetter.description && (
                  <div className="sm:col-span-2 lg:col-span-4 border-t border-slate-200/80 pt-2.5">
                    <span className="block font-semibold text-slate-500">Ringkasan / Isi Surat</span>
                    <p className="mt-0.5 text-slate-800">{viewingLetter.description}</p>
                  </div>
                )}
              </div>

              {/* Mode Toggle + Document Preview Stage */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode('attachment')}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                      viewMode === 'attachment'
                        ? 'bg-navy-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Tampilan File Surat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('archive_sheet')}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                      viewMode === 'archive_sheet'
                        ? 'bg-navy-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Lembar Arsip</span>
                  </button>
                </div>

                {viewMode === 'attachment' &&
                  Boolean(viewingDataUrl) &&
                  (isImageLetterAttachment({
                    fileMimeType: viewingLetter.fileMimeType,
                    fileName: viewingLetter.fileName,
                    fileDataUrl: viewingDataUrl,
                  }) ||
                    pdfPreviewPages.length > 0 ||
                    isPdfLetterAttachment({
                      fileMimeType: viewingLetter.fileMimeType,
                      fileName: viewingLetter.fileName,
                      fileDataUrl: viewingDataUrl,
                    })) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {isPdfLetterAttachment({
                        fileMimeType: viewingLetter.fileMimeType,
                        fileName: viewingLetter.fileName,
                        fileDataUrl: viewingDataUrl,
                      }) &&
                        viewingBlobUrl && (
                          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setPdfRenderMode('pages')}
                              className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                                pdfRenderMode === 'pages'
                                  ? 'bg-teal-700 text-white'
                                  : 'text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              Halaman
                            </button>
                            <button
                              type="button"
                              onClick={() => setPdfRenderMode('native')}
                              className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                                pdfRenderMode === 'native'
                                  ? 'bg-teal-700 text-white'
                                  : 'text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              PDF Asli
                            </button>
                          </div>
                        )}
                      {(isImageLetterAttachment({
                        fileMimeType: viewingLetter.fileMimeType,
                        fileName: viewingLetter.fileName,
                        fileDataUrl: viewingDataUrl,
                      }) ||
                        (pdfRenderMode === 'pages' && pdfPreviewPages.length > 0)) && (
                        <button
                          type="button"
                          onClick={() => setZoomed((prev) => !prev)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {zoomed ? (
                            <>
                              <ZoomOut className="h-3.5 w-3.5" />
                              <span>Sesuaikan Layar</span>
                            </>
                          ) : (
                            <>
                              <ZoomIn className="h-3.5 w-3.5" />
                              <span>Perbesar Dokumen</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
              </div>

              {/_scan\.jpe?g$/i.test(viewingLetter.fileName || '') && viewMode === 'attachment' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                  <span>
                    Arsip lama ini tersimpan sebelum pembaruan sebagai gambar scan. Jika ingin mengunduh dalam format PDF asli, silakan klik <strong>Ganti dengan File Asli</strong> lalu unggah ulang file aslinya.
                  </span>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingLetter;
                        setViewingLetter(null);
                        openEditModal(target);
                      }}
                      className="shrink-0 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
                    >
                      Ganti dengan File Asli
                    </button>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-100 p-4">
                {viewMode === 'attachment' ? (
                  viewingFileLoading ? (
                    <div className="flex flex-col items-center justify-center py-14 text-slate-600">
                      <Loader2 className="h-7 w-7 animate-spin text-teal-700" />
                      <p className="mt-2.5 text-xs font-semibold">
                        Memuat berkas surat asli dari server...
                      </p>
                      {viewingLetter.fileSizeBytes > 0 && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          {viewingLetter.fileName} · {formatLetterFileSize(viewingLetter.fileSizeBytes)}
                        </p>
                      )}
                    </div>
                  ) : viewingFileError ? (
                    <div className="mx-auto max-w-lg rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
                      <AlertCircle className="mx-auto h-9 w-9 text-rose-600" />
                      <h4 className="mt-2.5 text-sm font-bold text-rose-950">
                        Berkas Surat Asli Tidak Dapat Dimuat
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-rose-900">
                        {viewingFileError}
                      </p>
                    </div>
                  ) : !viewingDataUrl ? (
                    <div className="mx-auto max-w-lg rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
                      <AlertCircle className="mx-auto h-9 w-9 text-amber-600" />
                      <h4 className="mt-2.5 text-sm font-bold text-amber-950">
                        File Surat Asli Belum Tersimpan
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-amber-900">
                        Arsip ini baru menyimpan keterangan surat. Silakan unggah/lampirkan file surat asli (PDF, foto/scan surat, Word, atau Excel hingga 6 MB) agar tampil &amp; dapat diunduh persis seperti aslinya.
                      </p>
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              const target = viewingLetter;
                              setViewingLetter(null);
                              openEditModal(target);
                            }}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 text-xs font-semibold text-white hover:bg-navy-800"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span>Lampirkan File Surat</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setViewMode('archive_sheet')}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 text-xs font-semibold text-amber-950 hover:bg-amber-100/50"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>Lihat Lembar Arsip</span>
                        </button>
                      </div>
                    </div>
                  ) : isImageLetterAttachment({
                      fileMimeType: viewingLetter.fileMimeType,
                      fileName: viewingLetter.fileName,
                      fileDataUrl: viewingDataUrl,
                    }) ? (
                    <div className="overflow-auto rounded-lg bg-slate-200/70 p-2 text-center">
                      <img
                        src={viewingDataUrl}
                        alt={viewingLetter.fileName || viewingLetter.subject}
                        className={`mx-auto rounded-lg border border-slate-300 bg-white object-contain shadow-sm transition-all ${
                          zoomed ? 'w-[140%] max-w-none' : 'max-h-[65vh] w-auto max-w-full'
                        }`}
                      />
                    </div>
                  ) : isPdfLetterAttachment({
                      fileMimeType: viewingLetter.fileMimeType,
                      fileName: viewingLetter.fileName,
                      fileDataUrl: viewingDataUrl,
                    }) ? (
                    pdfRenderMode === 'native' && viewingBlobUrl ? (
                      <iframe
                        src={viewingBlobUrl}
                        title={viewingLetter.fileName || viewingLetter.subject}
                        className="h-[68vh] w-full rounded-lg border border-slate-200 bg-white"
                      />
                    ) : pdfPreviewLoading ? (
                      <div className="flex flex-col items-center justify-center py-12 text-slate-600">
                        <Loader2 className="h-7 w-7 animate-spin text-navy-800" />
                        <p className="mt-2.5 text-xs font-semibold">
                          Memuat tampilan halaman surat PDF asli...
                        </p>
                      </div>
                    ) : pdfPreviewPages.length > 0 ? (
                      <div className="space-y-4 overflow-auto">
                        {pdfPreviewPages.map((pageUrl, pageIdx) => (
                          <div key={pageIdx} className="space-y-1.5 text-center">
                            <div className="inline-block rounded-full bg-slate-200 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700">
                              Halaman {pageIdx + 1} dari {pdfPreviewTotalPages || pdfPreviewPages.length}
                            </div>
                            <img
                              src={pageUrl}
                              alt={`Halaman ${pageIdx + 1} - ${viewingLetter.subject}`}
                              className={`mx-auto rounded-lg border border-slate-300 bg-white shadow-sm ${
                                zoomed ? 'w-[135%] max-w-none' : 'w-full max-w-2xl'
                              }`}
                            />
                          </div>
                        ))}
                        {pdfPreviewTotalPages > pdfPreviewPages.length && (
                          <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-center text-[11px] text-sky-900">
                            Menampilkan {pdfPreviewPages.length} dari {pdfPreviewTotalPages} halaman. Klik{' '}
                            <strong>PDF Asli</strong> atau <strong>Unduh File Asli</strong> untuk membuka seluruh halaman.
                          </p>
                        )}
                      </div>
                    ) : viewingBlobUrl ? (
                      <iframe
                        src={viewingBlobUrl}
                        title={viewingLetter.fileName || viewingLetter.subject}
                        className="h-[68vh] w-full rounded-lg border border-slate-200 bg-white"
                      />
                    ) : (
                      <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-5 text-center">
                        <FileText className="mx-auto h-8 w-8 text-navy-700" />
                        <p className="mt-2 text-xs text-slate-700">
                          File PDF ({viewingLetter.fileName}) tersimpan utuh di aplikasi. Silakan unduh untuk membuka.
                        </p>
                      </div>
                    )
                  ) : extractedDocPreviewText ? (
                    <div className="mx-auto max-w-2xl rounded-lg border border-slate-300 bg-white p-6 shadow-sm">
                      <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2 text-xs text-slate-500">
                        <span className="font-semibold text-navy-900">
                          Isi Dokumen: {viewingLetter.fileName}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase">
                          Pratinjau Teks
                        </span>
                      </div>
                      <pre className="max-h-[54vh] overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800">
                        {extractedDocPreviewText}
                      </pre>
                    </div>
                  ) : (
                    <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center">
                      <FileText className="mx-auto h-8 w-8 text-navy-700" />
                      <p className="mt-2 text-xs font-semibold text-slate-800">
                        {viewingLetter.fileName || viewingLetter.subject}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-600">
                        Berkas asli tersimpan utuh di aplikasi. Klik <strong>Unduh File Asli</strong> di bawah untuk membukanya dengan format aslinya.
                      </p>
                    </div>
                  )
                ) : (
                  /* Official Formatted Archive Sheet Preview */
                  <div className="mx-auto max-w-2xl rounded-lg border border-slate-300 bg-white p-6 text-slate-900 shadow-sm">
                    <div className="flex items-center gap-4 border-b-2 border-slate-900 pb-3">
                      <img
                        src={getSchoolLogoSrc(settings)}
                        alt="Logo Sekolah"
                        className="h-14 w-14 shrink-0 object-contain"
                      />
                      <div className="flex-1 text-center">
                        <p className="text-sm font-bold uppercase tracking-wide text-navy-900">
                          {settings.schoolName || 'SEKOLAH DASAR'}
                        </p>
                        <p className="text-[11px] text-slate-600">{settings.schoolAddress}</p>
                      </div>
                    </div>

                    <div className="mt-4 text-center">
                      <h4 className="text-sm font-bold uppercase underline">
                        LEMBAR ARSIP {viewingLetter.letterType.toUpperCase()}
                      </h4>
                      <p className="mt-0.5 font-mono text-xs text-slate-600">
                        No. Agenda: {viewingLetter.agendaNumber}
                      </p>
                    </div>

                    <dl className="mt-4 divide-y divide-slate-100 text-xs">
                      <div className="grid grid-cols-3 py-2">
                        <dt className="font-semibold text-slate-600">Nomor Surat</dt>
                        <dd className="col-span-2 font-mono font-semibold">{viewingLetter.letterNumber}</dd>
                      </div>
                      <div className="grid grid-cols-3 py-2">
                        <dt className="font-semibold text-slate-600">Tanggal Surat</dt>
                        <dd className="col-span-2">{formatIndonesianDate(viewingLetter.letterDate)}</dd>
                      </div>
                      <div className="grid grid-cols-3 py-2">
                        <dt className="font-semibold text-slate-600">Pengirim / Tujuan</dt>
                        <dd className="col-span-2">{viewingLetter.senderOrRecipient}</dd>
                      </div>
                      <div className="grid grid-cols-3 py-2">
                        <dt className="font-semibold text-slate-600">Perihal</dt>
                        <dd className="col-span-2 font-semibold">{viewingLetter.subject}</dd>
                      </div>
                      <div className="grid grid-cols-3 py-2">
                        <dt className="font-semibold text-slate-600">Lampiran</dt>
                        <dd className="col-span-2 font-mono text-[11px]">{viewingLetter.fileName || '-'}</dd>
                      </div>
                    </dl>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <span className="text-xs text-slate-500">
                File:{' '}
                <span className="font-medium text-slate-700">
                  {viewingLetter.fileName || '-'}
                  {viewingLetter.fileSizeBytes > 0
                    ? ` (${formatLetterFileSize(viewingLetter.fileSizeBytes)})`
                    : ''}
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {hasStoredLetterAttachment(viewingLetter) && (
                  <button
                    type="button"
                    disabled={downloadingLetterId === viewingLetter.id}
                    onClick={() => void handleDownloadAttachedOrPdf(viewingLetter)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                  >
                    {downloadingLetterId === viewingLetter.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>Unduh File Asli</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDownloadPdfSheet(viewingLetter)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Unduh PDF Arsip (F4)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingLetter(null)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Tutup
                </button>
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
