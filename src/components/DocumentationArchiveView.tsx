import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  FolderArchive,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createSchoolDocumentationInFirestore,
  deleteSchoolDocumentationFileInFirestore,
  deleteSchoolDocumentationInFirestore,
  fetchDocumentationFilesFromFirestore,
  updateSchoolDocumentationInFirestore,
} from '../services/firestoreService';
import {
  DOCUMENTATION_CATEGORIES,
  formatIndonesianDate,
  getLocalDateISO,
  type DocumentationCategory,
  type DocumentationFileItem,
  type DocumentationFormState,
  type SchoolDocumentation,
  type SchoolSettings,
} from '../types';
import {
  calcCompressionSavingsPercent,
  formatFileSize,
  MAX_DOCUMENTATION_PHOTOS,
  MAX_DOCUMENTATION_TOTAL_FILES,
  processDocumentationFiles,
} from '../utils/documentationCompression';
import { formatAppErrorMessage } from '../utils/errorFormatter';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { useToast } from './Toast';

interface DocumentationArchiveViewProps {
  documentations: SchoolDocumentation[];
  settings: SchoolSettings;
  archivedByName: string;
  isAdmin: boolean;
  uid: string;
}

const createInitialFormState = (): DocumentationFormState => ({
  title: '',
  activityDate: getLocalDateISO(),
  category: 'Akademik',
  description: '',
  files: [],
});

function dataUrlToBlobUrl(dataUrl: string): string {
  const commaIndex = dataUrl.indexOf(',');
  if (commaIndex === -1) return '';
  const header = dataUrl.slice(0, commaIndex);
  const base64 = dataUrl.slice(commaIndex + 1);
  const mimeMatch = header.match(/^data:([^;]+)/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

function triggerSingleFileDownload(file: { fileName: string; fileDataUrl: string; storageUrl?: string }) {
  const href = file.fileDataUrl || file.storageUrl;
  if (!href) return;
  const link = document.createElement('a');
  link.href = href;
  link.download = file.fileName || 'dokumentasi';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export const DocumentationArchiveView: React.FC<DocumentationArchiveViewProps> = ({
  documentations,
  settings,
  archivedByName,
  isAdmin,
  uid,
}) => {
  const { showToast } = useToast();

  // Primary View Switcher: Arsip (Galeri & Tabel) vs Form Unggah
  const [activeView, setActiveView] = useState<'archive' | 'upload'>('archive');
  const [displayMode, setDisplayMode] = useState<'gallery' | 'table'>('table');

  useEffect(() => {
    if (!isAdmin && activeView !== 'archive') {
      setActiveView('archive');
    }
  }, [isAdmin, activeView]);

  // Clean, Storage/Firestore-ready Form State
  const [formState, setFormState] = useState<DocumentationFormState>(createInitialFormState);
  const [isDragging, setIsDragging] = useState(false);
  const [compressingFiles, setCompressingFiles] = useState(false);
  const [compressProgressText, setCompressProgressText] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveProgressText, setSaveProgressText] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  // Archive Filter & Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | DocumentationCategory>('Semua');
  const [yearFilter, setYearFilter] = useState<string>('Semua');

  // File Cache & Detail / Preview State
  const [filesCache, setFilesCache] = useState<Record<string, DocumentationFileItem[]>>({});
  const [detailDoc, setDetailDoc] = useState<SchoolDocumentation | null>(null);
  const [detailFiles, setDetailFiles] = useState<DocumentationFileItem[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);

  // Edit Metadata Modal State
  const [editingDoc, setEditingDoc] = useState<SchoolDocumentation | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editCategory, setEditCategory] = useState<DocumentationCategory>('Akademik');
  const [editDescription, setEditDescription] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Photo Lightbox & Inline PDF Blob Preview
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [pdfPreviewItem, setPdfPreviewItem] = useState<{
    fileName: string;
    blobUrl: string;
    fileDataUrl: string;
  } | null>(null);

  // Delete Confirmation Modal
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  useEffect(() => {
    return () => {
      if (pdfPreviewItem?.blobUrl) {
        URL.revokeObjectURL(pdfPreviewItem.blobUrl);
      }
    };
  }, [pdfPreviewItem]);

  useEffect(() => {
    if (!detailDoc) return;
    const fresh = documentations.find((d) => d.id === detailDoc.id);
    if (fresh) {
      setDetailDoc(fresh);
    }
  }, [documentations, detailDoc?.id]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    documentations.forEach((item) => {
      const yr = (item.activityDate || '').slice(0, 4);
      if (/^\d{4}$/.test(yr)) years.add(yr);
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [documentations]);

  const filteredDocumentations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documentations.filter((item) => {
      if (categoryFilter !== 'Semua' && item.category !== categoryFilter) return false;
      if (yearFilter !== 'Semua' && !item.activityDate.startsWith(`${yearFilter}-`)) return false;
      if (q) {
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchDesc = item.description.toLowerCase().includes(q);
        if (!matchTitle && !matchDesc) return false;
      }
      return true;
    });
  }, [documentations, categoryFilter, yearFilter, searchQuery]);

  const summaryCounts = useMemo(() => {
    let totalPhotos = 0;
    let totalPdfs = 0;
    let totalOrig = 0;
    let totalComp = 0;
    documentations.forEach((d) => {
      totalPhotos += d.photoCount || 0;
      totalPdfs += d.pdfCount || 0;
      totalOrig += d.totalOriginalBytes || 0;
      totalComp += d.totalCompressedBytes || 0;
    });
    return {
      totalKegiatan: documentations.length,
      totalPhotos,
      totalPdfs,
      savingsPercent: calcCompressionSavingsPercent(totalOrig, totalComp),
    };
  }, [documentations]);

  const formStats = useMemo(() => {
    let originalBytes = 0;
    let compressedBytes = 0;
    let photoCount = 0;
    let pdfCount = 0;
    formState.files.forEach((f) => {
      originalBytes += f.originalSizeBytes;
      compressedBytes += f.compressedSizeBytes;
      if (f.fileKind === 'image') photoCount += 1;
      else pdfCount += 1;
    });
    return {
      originalBytes,
      compressedBytes,
      photoCount,
      pdfCount,
      savingsPercent: calcCompressionSavingsPercent(originalBytes, compressedBytes),
    };
  }, [formState.files]);

  const detailPhotos = useMemo(
    () => detailFiles.filter((f) => f.fileKind === 'image'),
    [detailFiles]
  );
  const detailPdfs = useMemo(
    () => detailFiles.filter((f) => f.fileKind === 'pdf'),
    [detailFiles]
  );

  const detailPhotosLength = detailPhotos.length;

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowLeft' && detailPhotosLength > 1) {
        setLightboxIndex((prev) =>
          prev === null ? 0 : (prev - 1 + detailPhotosLength) % detailPhotosLength
        );
      } else if (e.key === 'ArrowRight' && detailPhotosLength > 1) {
        setLightboxIndex((prev) => (prev === null ? 0 : (prev + 1) % detailPhotosLength));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxIndex, detailPhotosLength]);

  const handleFilesSelected = async (incomingFiles: FileList | File[] | null) => {
    if (!isAdmin || !incomingFiles || incomingFiles.length === 0) return;
    setCompressingFiles(true);
    setCompressProgressText(`Memproses ${incomingFiles.length} file...`);
    try {
      const { accepted, errors } = await processDocumentationFiles(
        incomingFiles,
        formState.files.length,
        MAX_DOCUMENTATION_TOTAL_FILES,
        (processed, total) => {
          setCompressProgressText(`Mengompresi ${processed}/${total} file...`);
        },
        formStats.photoCount,
        MAX_DOCUMENTATION_PHOTOS
      );
      if (accepted.length > 0) {
        setFormState((prev) => ({
          ...prev,
          files: [...prev.files, ...accepted],
        }));
        const compressedPhotoCount = accepted.filter((f) => f.fileKind === 'image').length;
        const compressedPdfCount = accepted.filter(
          (f) => f.fileKind === 'pdf' && f.wasCompressed
        ).length;
        const parts: string[] = [];
        if (compressedPhotoCount > 0) parts.push(`${compressedPhotoCount} foto`);
        if (compressedPdfCount > 0) parts.push(`${compressedPdfCount} PDF`);
        if (parts.length > 0) {
          showToast(
            `${accepted.length} file ditambahkan (${parts.join(' & ')} otomatis dikompresi untuk hemat ruang).`,
            'success'
          );
        } else {
          showToast(`${accepted.length} dokumen siap diarsipkan.`, 'success');
        }
      }
      if (errors.length > 0) {
        showToast(errors[0], 'error');
      }
    } finally {
      setCompressingFiles(false);
      setCompressProgressText('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemoveDraftFile = (localId: string) => {
    setFormState((prev) => ({
      ...prev,
      files: prev.files.filter((f) => f.localId !== localId),
    }));
  };

  const handleResetForm = () => {
    setFormState(createInitialFormState());
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || saving) return;

    if (compressingFiles) {
      showToast('Tunggu sebentar hingga proses kompresi foto selesai.', 'info');
      return;
    }

    const cleanTitle = formState.title.trim();
    if (!cleanTitle) {
      showToast('Judul kegiatan wajib diisi.', 'error');
      titleInputRef.current?.focus();
      titleInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!formState.activityDate) {
      showToast('Tanggal kegiatan wajib diisi.', 'error');
      return;
    }
    if (formState.files.length === 0) {
      showToast('Tambahkan minimal satu foto atau dokumen PDF kegiatan.', 'error');
      return;
    }

    setSaving(true);
    setSaveProgressText('Menyimpan dokumentasi...');
    try {
      const result = await createSchoolDocumentationInFirestore({
        title: cleanTitle,
        activityDate: formState.activityDate || getLocalDateISO(),
        category: formState.category,
        description: formState.description.trim(),
        files: formState.files,
        archivedByName,
        uid,
        onProgress: setSaveProgressText,
      });
      setFilesCache((prev) => ({
        ...prev,
        [result.id]: result.files,
      }));
      showToast(`Dokumentasi "${cleanTitle}" berhasil diarsipkan.`, 'success');
      handleResetForm();
      setActiveView('archive');
    } catch (err) {
      console.error(err);
      showToast(
        err instanceof Error ? err.message : 'Gagal menyimpan dokumentasi kegiatan.',
        'error'
      );
    } finally {
      setSaving(false);
      setSaveProgressText('');
    }
  };

  const handleOpenEdit = (item: SchoolDocumentation) => {
    if (!isAdmin) return;
    setEditingDoc(item);
    setEditTitle(item.title);
    setEditDate(item.activityDate || getLocalDateISO());
    setEditCategory(item.category);
    setEditDescription(item.description || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingDoc || savingEdit) return;
    const cleanTitle = editTitle.trim();
    if (!cleanTitle) {
      showToast('Judul kegiatan wajib diisi.', 'error');
      return;
    }
    setSavingEdit(true);
    try {
      await updateSchoolDocumentationInFirestore({
        documentationId: editingDoc.id,
        title: cleanTitle,
        activityDate: editDate || getLocalDateISO(),
        category: editCategory,
        description: editDescription.trim(),
        uid,
      });
      if (detailDoc?.id === editingDoc.id) {
        setDetailDoc({
          ...detailDoc,
          title: cleanTitle,
          activityDate: editDate || getLocalDateISO(),
          category: editCategory,
          description: editDescription.trim(),
        });
      }
      showToast(`Perubahan pada "${cleanTitle}" berhasil disimpan.`, 'success');
      setEditingDoc(null);
    } catch (err) {
      console.error(err);
      showToast(
        err instanceof Error ? err.message : 'Gagal memperbarui metadata dokumentasi.',
        'error'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const resolveFilesForDocumentation = async (
    docId: string
  ): Promise<DocumentationFileItem[]> => {
    if (filesCache[docId]) return filesCache[docId];
    const fetched = await fetchDocumentationFilesFromFirestore(docId);
    setFilesCache((prev) => ({ ...prev, [docId]: fetched }));
    return fetched;
  };

  const handleOpenDetail = async (item: SchoolDocumentation) => {
    setDetailDoc(item);
    setLightboxIndex(null);
    if (pdfPreviewItem?.blobUrl) {
      URL.revokeObjectURL(pdfPreviewItem.blobUrl);
      setPdfPreviewItem(null);
    }
    if (filesCache[item.id]) {
      setDetailFiles(filesCache[item.id]);
      setLoadingDetail(false);
      return;
    }
    setDetailFiles([]);
    setLoadingDetail(true);
    try {
      const files = await resolveFilesForDocumentation(item.id);
      setDetailFiles(files);
    } catch (err) {
      console.error(err);
      showToast('Gagal memuat lampiran dokumentasi.', 'error');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCloseDetail = () => {
    setDetailDoc(null);
    setDetailFiles([]);
    setLightboxIndex(null);
    if (pdfPreviewItem?.blobUrl) {
      URL.revokeObjectURL(pdfPreviewItem.blobUrl);
      setPdfPreviewItem(null);
    }
  };

  const handleOpenPdfPreview = (file: DocumentationFileItem) => {
    if (pdfPreviewItem?.blobUrl) {
      URL.revokeObjectURL(pdfPreviewItem.blobUrl);
    }
    const blobUrl = dataUrlToBlobUrl(file.fileDataUrl);
    if (!blobUrl) {
      showToast('File PDF tidak dapat dipratinjau. Silakan gunakan tombol Unduh.', 'error');
      return;
    }
    setPdfPreviewItem({
      fileName: file.fileName,
      blobUrl,
      fileDataUrl: file.fileDataUrl,
    });
  };

  const handleDownloadAllForDoc = async (item: SchoolDocumentation) => {
    setDownloadingDocId(item.id);
    try {
      const files = await resolveFilesForDocumentation(item.id);
      if (files.length === 0) {
        showToast('Tidak ditemukan file lampiran pada arsip ini.', 'error');
        return;
      }
      files.forEach((file, index) => {
        window.setTimeout(() => {
          triggerSingleFileDownload(file);
        }, index * 180);
      });
      showToast(
        files.length === 1
          ? `Mengunduh "${files[0].fileName}"...`
          : `Mengunduh ${files.length} file dokumentasi "${item.title}"...`,
        'success'
      );
    } catch (err) {
      console.error(err);
      showToast('Gagal mengunduh lampiran dokumentasi.', 'error');
    } finally {
      setDownloadingDocId(null);
    }
  };

  const handleConfirmDelete = (item: SchoolDocumentation) => {
    if (!isAdmin) return;
    setConfirmState({
      open: true,
      title: 'Hapus Arsip Dokumentasi?',
      message: (
        <p>
          Kegiatan <strong>{item.title}</strong> beserta{' '}
          <strong>{item.fileCount} file lampirannya</strong> akan dihapus permanen dari arsip
          sekolah.
        </p>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Hapus Permanen',
          variant: 'danger',
          onClick: () => {
            void (async () => {
              try {
                await deleteSchoolDocumentationInFirestore(item.id);
                setFilesCache((prev) => {
                  const next = { ...prev };
                  delete next[item.id];
                  return next;
                });
                if (detailDoc?.id === item.id) {
                  handleCloseDetail();
                }
                showToast(`Arsip "${item.title}" berhasil dihapus.`, 'success');
              } catch (err) {
                console.error(err);
                showToast(
                  formatAppErrorMessage(err, 'Gagal menghapus arsip dokumentasi.'),
                  'error'
                );
              }
            })();
          },
        },
      ],
    });
  };

  const handleConfirmDeleteSingleFile = (file: DocumentationFileItem) => {
    if (!isAdmin || !detailDoc || deletingFileId) return;
    const activeDoc = detailDoc;
    const isLastFile = detailFiles.length <= 1;
    const isPhoto = file.fileKind === 'image';

    setConfirmState({
      open: true,
      title: isLastFile
        ? 'Hapus Lampiran Terakhir & Arsip?'
        : isPhoto
        ? 'Hapus Foto Permanen?'
        : 'Hapus Dokumen PDF Permanen?',
      message: isLastFile ? (
        <p>
          File <strong>{file.fileName}</strong> adalah satu-satunya lampiran tersisa pada kegiatan{' '}
          <strong>{activeDoc.title}</strong>. Menghapus file ini juga akan menghapus arsip kegiatan
          tersebut secara permanen dari penyimpanan.
        </p>
      ) : (
        <p>
          {isPhoto ? 'Foto' : 'Dokumen PDF'} <strong>{file.fileName}</strong> akan dihapus permanen
          dari penyimpanan. Lampiran lainnya pada kegiatan ini tetap tersimpan.
        </p>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Hapus Permanen',
          variant: 'danger',
          onClick: () => {
            void (async () => {
              setDeletingFileId(file.id);
              const remainingFiles = detailFiles.filter((f) => f.id !== file.id);
              try {
                const result = await deleteSchoolDocumentationFileInFirestore({
                  documentation: activeDoc,
                  fileToDelete: file,
                  remainingFiles,
                  uid,
                });

                if (result.deletedDocumentation) {
                  setFilesCache((prev) => {
                    const next = { ...prev };
                    delete next[activeDoc.id];
                    return next;
                  });
                  handleCloseDetail();
                  showToast(
                    'Lampiran terakhir dan arsip kegiatan berhasil dihapus permanen.',
                    'success'
                  );
                } else {
                  setFilesCache((prev) => ({
                    ...prev,
                    [activeDoc.id]: remainingFiles,
                  }));
                  setDetailFiles(remainingFiles);
                  if (result.updatedDoc) {
                    setDetailDoc((prev) =>
                      prev && prev.id === activeDoc.id ? { ...prev, ...result.updatedDoc } : prev
                    );
                  }
                  const nextPhotos = remainingFiles.filter((f) => f.fileKind === 'image');
                  setLightboxIndex((prevIdx) => {
                    if (prevIdx === null) return null;
                    if (nextPhotos.length === 0) return null;
                    return Math.min(prevIdx, nextPhotos.length - 1);
                  });
                  showToast(
                    isPhoto
                      ? 'Foto berhasil dihapus permanen dari penyimpanan.'
                      : 'Dokumen PDF berhasil dihapus permanen dari penyimpanan.',
                    'success'
                  );
                }
              } catch (err) {
                console.error(err);
                showToast(
                  formatAppErrorMessage(err, 'Gagal menghapus file dari penyimpanan.'),
                  'error'
                );
              } finally {
                setDeletingFileId(null);
              }
            })();
          },
        },
      ],
    });
  };

  return (
    <div className="space-y-5">
      {/* Header Banner & Main Navigation Tabs */}
      <div className="overflow-hidden rounded-2xl border border-teal-200/80 bg-white shadow-xs">
        <div className="bg-[linear-gradient(132deg,#091A31_0%,#0F294A_48%,#0F766E_100%)] p-5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-teal-100">
                  <FolderArchive className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-white">
                    Arsip Dokumentasi Kegiatan Sekolah
                  </h2>
                  <p className="text-xs text-teal-100/90">
                    {settings.schoolName} · Penyimpanan Foto &amp; Dokumen PDF Terkompresi Otomatis
                  </p>
                </div>
              </div>
            </div>

            <div
              className="inline-flex rounded-lg border border-white/25 bg-white/10 p-1"
              role="tablist"
              aria-label="Tampilan Arsip Dokumentasi"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'archive'}
                onClick={() => setActiveView('archive')}
                className={`inline-flex h-9 items-center gap-2 rounded-md px-3.5 text-xs font-semibold transition-colors ${
                  activeView === 'archive'
                    ? 'bg-white text-teal-950 shadow-sm'
                    : 'text-teal-50 hover:bg-white/10'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Galeri &amp; Tabel Arsip</span>
              </button>
              {isAdmin && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'upload'}
                  onClick={() => setActiveView('upload')}
                  className={`inline-flex h-9 items-center gap-2 rounded-md px-3.5 text-xs font-semibold transition-colors ${
                    activeView === 'upload'
                      ? 'bg-white text-teal-950 shadow-sm'
                      : 'text-teal-50 hover:bg-white/10'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Unggah Dokumentasi</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="bg-[linear-gradient(180deg,#F2FAF8_0%,#FFFFFF_75%)] px-5 py-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span>
              <strong className="font-bold text-teal-950">{summaryCounts.totalKegiatan}</strong>{' '}
              Kegiatan Diarsipkan
            </span>
            <span className="text-teal-300">·</span>
            <span>
              <strong className="font-bold text-teal-950">{summaryCounts.totalPhotos}</strong>{' '}
              Foto
            </span>
            <span className="text-teal-300">·</span>
            <span>
              <strong className="font-bold text-teal-950">{summaryCounts.totalPdfs}</strong>{' '}
              Dokumen PDF
            </span>
            {summaryCounts.savingsPercent > 0 && (
              <>
                <span className="text-teal-300">·</span>
                <span className="font-medium text-emerald-700">
                  Hemat ruang kompresi otomatis {summaryCounts.savingsPercent}%
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {!isAdmin && (
        <div className="flex items-center gap-2.5 rounded-xl border border-teal-200 bg-teal-50/75 px-4 py-3 text-xs text-teal-950">
          <Lock className="h-4 w-4 shrink-0 text-teal-700" />
          <span>
            <strong>Mode Lihat Saja:</strong> Dokumentasi kegiatan hanya dapat diunggah, diedit, atau dihapus oleh <strong>Admin Sekolah</strong>. Anda tetap dapat melihat galeri, membuka pratinjau, dan mengunduh file dokumentasi.
          </span>
        </div>
      )}

      {/* VIEW 1: FORM UNGGAH DOKUMENTASI */}
      {activeView === 'upload' && isAdmin && (
        <form
          noValidate
          onSubmit={handleSubmitForm}
          className="rounded-2xl border border-teal-200/80 bg-[linear-gradient(180deg,#F7FCFB_0%,#FFFFFF_35%)] p-5 shadow-xs sm:p-6"
        >
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-teal-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-teal-950">Form Unggah Dokumentasi</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Lengkapi informasi kegiatan dan lampirkan beberapa foto atau PDF. Foto dan PDF yang
                diunggah dikompresi otomatis sebelum disimpan untuk menghemat ruang.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Kompresi Otomatis Foto &amp; PDF Aktif</span>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label
                htmlFor="doc-title"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Judul Kegiatan <span className="text-rose-600">*</span>
              </label>
              <input
                ref={titleInputRef}
                id="doc-title"
                type="text"
                maxLength={160}
                value={formState.title}
                onChange={(e) => setFormState((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Contoh: Rapat Kerja Awal Tahun Ajaran 2026/2027"
                className="h-10 w-full rounded-lg border border-teal-200/90 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="doc-date"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Tanggal Kegiatan <span className="text-rose-600">*</span>
              </label>
              <input
                id="doc-date"
                type="date"
                required
                value={formState.activityDate}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, activityDate: e.target.value }))
                }
                className="h-10 w-full rounded-lg border border-teal-200/90 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="doc-category"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Kategori <span className="text-rose-600">*</span>
              </label>
              <select
                id="doc-category"
                value={formState.category}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    category: e.target.value as DocumentationCategory,
                  }))
                }
                className="h-10 w-full rounded-lg border border-teal-200/90 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              >
                {DOCUMENTATION_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-12">
              <label
                htmlFor="doc-desc"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Deskripsi Singkat
              </label>
              <textarea
                id="doc-desc"
                rows={3}
                maxLength={2000}
                value={formState.description}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="Ringkasan jalannya kegiatan, peserta yang hadir, atau poin hasil rapat..."
                className="w-full rounded-lg border border-slate-200 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
              />
            </div>

            {/* Drag-and-Drop Multi-File Upload Zone */}
            <div className="sm:col-span-12">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Unggah Foto &amp; Dokumen PDF <span className="text-rose-600">*</span>
                </label>
                <span className="text-[11px] text-slate-500">
                  Maksimal {MAX_DOCUMENTATION_PHOTOS} foto per kegiatan · Foto &amp; PDF otomatis dikompresi · PDF input maks 6 MB (hasil arsip ≤ 680 KB)
                </span>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  void handleFilesSelected(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors ${
                  isDragging
                    ? 'border-navy-700 bg-navy-50/70'
                    : 'border-slate-300 bg-slate-50/60 hover:border-navy-500 hover:bg-slate-50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => void handleFilesSelected(e.target.files)}
                />
                {compressingFiles ? (
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="h-7 w-7 animate-spin text-navy-700" />
                    <p className="text-xs font-semibold text-navy-900">
                      {compressProgressText || 'Mengompresi foto & menyiapkan lampiran...'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-white text-navy-800 shadow-sm border border-slate-200">
                      <Upload className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800">
                      Klik untuk memilih file atau seret foto &amp; PDF ke area ini
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Mendukung multiple foto (JPG, PNG, WebP) dan dokumen PDF sekaligus
                    </p>
                  </>
                )}
              </div>

              {/* Selected Files Preview Grid */}
              {formState.files.length > 0 && (
                <div className="mt-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700 tabular-nums">
                      <span className="font-semibold text-slate-900">
                        {formState.files.length} file siap diarsipkan
                      </span>
                      <span className="text-slate-300">·</span>
                      <span>
                        {formStats.photoCount}/{MAX_DOCUMENTATION_PHOTOS} Foto, {formStats.pdfCount} PDF
                      </span>
                      <span className="text-slate-300">·</span>
                      <span>
                        Ukuran: {formatFileSize(formStats.originalBytes)} →{' '}
                        <strong className="text-emerald-700">
                          {formatFileSize(formStats.compressedBytes)}
                        </strong>
                        {formStats.savingsPercent > 0 && (
                          <span className="ml-1 font-semibold text-emerald-700">
                            (hemat {formStats.savingsPercent}%)
                          </span>
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFormState((prev) => ({ ...prev, files: [] }))}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-700"
                    >
                      Hapus Semua File
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {formState.files.map((file) => {
                      const savedPct = calcCompressionSavingsPercent(
                        file.originalSizeBytes,
                        file.compressedSizeBytes
                      );
                      return (
                        <div
                          key={file.localId}
                          className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2.5"
                        >
                          {file.fileKind === 'image' ? (
                            <img
                              src={file.thumbnailDataUrl || file.fileDataUrl}
                              alt={file.fileName}
                              className="h-14 w-14 shrink-0 rounded-md border border-slate-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-700">
                              <FileText className="h-6 w-6" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              {file.fileName}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                              {file.fileKind === 'image' ? 'Foto' : 'PDF'} ·{' '}
                              {formatFileSize(file.compressedSizeBytes)}
                              {savedPct > 0 && (
                                <span className="ml-1 font-medium text-emerald-700">
                                  (kompres -{savedPct}%)
                                </span>
                              )}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveDraftFile(file.localId)}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            aria-label={`Hapus ${file.fileName}`}
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={handleResetForm}
              disabled={saving}
              className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Reset Form
            </button>
            <button
              type="button"
              onClick={() => setActiveView('archive')}
              disabled={saving}
              className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Kembali ke Arsip
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{saveProgressText || 'Menyimpan Arsip...'}</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  <span>Simpan Dokumentasi</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* VIEW 2: GALERI & TABEL ARSIP */}
      {activeView === 'archive' && (
        <div className="space-y-4">
          {/* Toolbar Search, Category, Year, and Gallery/Table Switcher */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="relative md:col-span-5">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari dokumentasi berdasarkan judul kegiatan..."
                  className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  aria-label="Filter Kategori Kegiatan"
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as 'Semua' | DocumentationCategory)
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                >
                  <option value="Semua">Semua Kategori</option>
                  {DOCUMENTATION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  aria-label="Filter Tahun Kegiatan"
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm tabular-nums text-slate-800 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                >
                  <option value="Semua">Semua Tahun</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      Tahun {yr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end md:col-span-2">
                <div
                  className="inline-flex h-10 w-full rounded-lg border border-slate-200 bg-slate-50 p-1 md:w-auto"
                  role="group"
                  aria-label="Mode Tampilan Arsip"
                >
                  <button
                    type="button"
                    onClick={() => setDisplayMode('gallery')}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors md:flex-initial ${
                      displayMode === 'gallery'
                        ? 'bg-white text-navy-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    <span>Galeri</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisplayMode('table')}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors md:flex-initial ${
                      displayMode === 'table'
                        ? 'bg-white text-navy-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    <span>Tabel</span>
                  </button>
                </div>
              </div>
            </div>

            {(searchQuery.trim() !== '' || categoryFilter !== 'Semua' || yearFilter !== 'Semua') && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                <span className="tabular-nums">
                  Menampilkan <strong className="text-slate-900">{filteredDocumentations.length}</strong>{' '}
                  dari {documentations.length} kegiatan
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCategoryFilter('Semua');
                    setYearFilter('Semua');
                  }}
                  className="font-semibold text-navy-700 hover:text-navy-900"
                >
                  Reset Filter
                </button>
              </div>
            )}
          </div>

          {/* Empty State */}
          {filteredDocumentations.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <Camera className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                {documentations.length === 0
                  ? 'Belum Ada Dokumentasi Kegiatan Tersimpan'
                  : 'Tidak Ada Dokumentasi yang Sesuai Filter'}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                {documentations.length === 0
                  ? 'Mulai arsipkan foto dan dokumen PDF kegiatan sekolah agar mudah dicari dan diunduh kapan saja.'
                  : 'Coba ubah kata kunci pencarian, kategori, atau pilihan tahun di atas.'}
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                {documentations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCategoryFilter('Semua');
                      setYearFilter('Semua');
                    }}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Reset Filter
                  </button>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setActiveView('upload')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Unggah Dokumentasi Baru</span>
                  </button>
                )}
              </div>
            </div>
          ) : displayMode === 'gallery' ? (
            /* GALERI ARSIP */
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredDocumentations.map((item) => {
                const isDownloading = downloadingDocId === item.id;
                return (
                  <article
                    key={item.id}
                    className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white"
                  >
                    <div
                      onClick={() => void handleOpenDetail(item)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void handleOpenDetail(item);
                        }
                      }}
                      className="relative aspect-[16/10] w-full cursor-pointer overflow-hidden border-b border-slate-100 bg-slate-100"
                    >
                      {item.coverThumbnailDataUrl ? (
                        <img
                          src={item.coverThumbnailDataUrl}
                          alt={item.title}
                          className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-50 px-4 text-center">
                          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700">
                            <FileText className="h-5 w-5" />
                          </div>
                          <span className="text-xs font-semibold text-slate-700">
                            Arsip Dokumen PDF · {item.category}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col p-4">
                      <p className="text-[11px] font-medium text-slate-500 tabular-nums">
                        <span className="font-semibold text-navy-800">{item.category}</span>
                        {' · '}
                        <span>{formatIndonesianDate(item.activityDate)}</span>
                        {' · '}
                        <span>
                          {item.photoCount > 0 ? `${item.photoCount} Foto` : ''}
                          {item.photoCount > 0 && item.pdfCount > 0 ? ' & ' : ''}
                          {item.pdfCount > 0 ? `${item.pdfCount} PDF` : ''}
                        </span>
                      </p>

                      <h3 className="mt-1.5 line-clamp-2 text-sm font-bold text-slate-900">
                        {item.title}
                      </h3>

                      {item.description && (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                          {item.description}
                        </p>
                      )}

                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3 mt-4">
                        <span className="truncate text-[11px] text-slate-500">
                          Oleh {item.archivedByName}
                        </span>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleOpenDetail(item)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Detail</span>
                          </button>
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={() => void handleDownloadAllForDoc(item)}
                            className="inline-flex h-8 items-center gap-1 rounded-md bg-navy-900 px-2.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                          >
                            {isDownloading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            <span>Unduh</span>
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(item)}
                                className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-navy-900"
                                aria-label={`Edit ${item.title}`}
                                title="Edit info kegiatan"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleConfirmDelete(item)}
                                className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                                aria-label={`Hapus ${item.title}`}
                                title="Hapus arsip"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* TABEL ARSIP */
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-center w-12">No</th>
                      <th className="px-4 py-3">Judul Kegiatan</th>
                      <th className="px-4 py-3">Tanggal</th>
                      <th className="px-4 py-3">Kategori</th>
                      <th className="px-4 py-3">Lampiran &amp; Ukuran</th>
                      <th className="px-4 py-3">Diarsipkan Oleh</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDocumentations.map((item, idx) => {
                      const isDownloading = downloadingDocId === item.id;
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 text-center font-medium tabular-nums text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              {item.coverThumbnailDataUrl ? (
                                <img
                                  src={item.coverThumbnailDataUrl}
                                  alt={item.title}
                                  className="h-10 w-10 shrink-0 rounded-md border border-slate-200 object-cover"
                                />
                              ) : (
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-700">
                                  <FileText className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0 max-w-xs">
                                <p className="truncate font-semibold text-slate-900">
                                  {item.title}
                                </p>
                                {item.description && (
                                  <p className="truncate text-[11px] text-slate-500">
                                    {item.description}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">
                            {formatIndonesianDate(item.activityDate)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-semibold text-navy-800">
                            {item.category}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">
                            <span>
                              {item.photoCount} Foto · {item.pdfCount} PDF
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              {formatFileSize(item.totalCompressedBytes)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                            {item.archivedByName}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleOpenDetail(item)}
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>Detail</span>
                              </button>
                              <button
                                type="button"
                                disabled={isDownloading}
                                onClick={() => void handleDownloadAllForDoc(item)}
                                className="inline-flex h-8 items-center gap-1 rounded-md bg-navy-900 px-2.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                              >
                                {isDownloading ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Download className="h-3.5 w-3.5" />
                                )}
                                <span>Unduh</span>
                              </button>
                              {isAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEdit(item)}
                                    className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-navy-900"
                                    aria-label={`Edit ${item.title}`}
                                    title="Edit info kegiatan"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmDelete(item)}
                                    className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                                    aria-label={`Hapus ${item.title}`}
                                    title="Hapus arsip"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* DETAIL MODAL */}
      {detailDoc && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="doc-detail-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 tabular-nums">
                  <span className="font-semibold text-navy-800">{detailDoc.category}</span>
                  {' · '}
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    {formatIndonesianDate(detailDoc.activityDate)}
                  </span>
                  {' · '}
                  <span>Diarsipkan oleh {detailDoc.archivedByName}</span>
                </p>
                <h3 id="doc-detail-title" className="mt-1 text-base font-bold text-slate-900">
                  {detailDoc.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCloseDetail}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                aria-label="Tutup detail dokumentasi"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {detailDoc.description && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Deskripsi Kegiatan
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-800">
                    {detailDoc.description}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
                <span>
                  Lampiran: <strong className="text-slate-900">{detailDoc.photoCount} Foto</strong>{' '}
                  · <strong className="text-slate-900">{detailDoc.pdfCount} PDF</strong>
                </span>
                <span>
                  Total ukuran tersimpan:{' '}
                  <strong className="text-slate-900">
                    {formatFileSize(detailDoc.totalCompressedBytes)}
                  </strong>
                  {calcCompressionSavingsPercent(
                    detailDoc.totalOriginalBytes,
                    detailDoc.totalCompressedBytes
                  ) > 0 && (
                    <span className="ml-1.5 font-semibold text-emerald-700">
                      (hemat{' '}
                      {calcCompressionSavingsPercent(
                        detailDoc.totalOriginalBytes,
                        detailDoc.totalCompressedBytes
                      )}
                      % dari {formatFileSize(detailDoc.totalOriginalBytes)})
                    </span>
                  )}
                </span>
              </div>

              {loadingDetail ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-slate-500">
                  <Loader2 className="h-6 w-6 animate-spin text-navy-700" />
                  <span>Memuat foto dan dokumen PDF...</span>
                </div>
              ) : (
                <>
                  {/* Photo Gallery Inside Detail */}
                  {detailPhotos.length > 0 && (
                    <div>
                      <h4 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                        <ImageIcon className="h-3.5 w-3.5 text-navy-700" />
                        <span>Galeri Foto ({detailPhotos.length})</span>
                      </h4>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {detailPhotos.map((photo, idx) => (
                          <div
                            key={photo.id}
                            className="overflow-hidden rounded-lg border border-slate-200 bg-white"
                          >
                            <button
                              type="button"
                              onClick={() => setLightboxIndex(idx)}
                              className="block aspect-[4/3] w-full overflow-hidden bg-slate-100"
                            >
                              <img
                                src={photo.fileDataUrl}
                                alt={photo.fileName}
                                className="h-full w-full object-cover transition-transform duration-200 hover:scale-105"
                              />
                            </button>
                            <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px]">
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-800">
                                  {photo.fileName}
                                </p>
                                <p className="tabular-nums text-slate-500">
                                  {formatFileSize(photo.compressedSizeBytes)}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => triggerSingleFileDownload(photo)}
                                  className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-navy-900"
                                  aria-label={`Unduh ${photo.fileName}`}
                                  title="Unduh foto"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </button>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    disabled={deletingFileId === photo.id}
                                    onClick={() => handleConfirmDeleteSingleFile(photo)}
                                    className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                                    aria-label={`Hapus permanen ${photo.fileName}`}
                                    title="Hapus foto permanen"
                                  >
                                    {deletingFileId === photo.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* PDF Documents List Inside Detail */}
                  {detailPdfs.length > 0 && (
                    <div>
                      <h4 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                        <FileText className="h-3.5 w-3.5 text-rose-700" />
                        <span>Dokumen PDF ({detailPdfs.length})</span>
                      </h4>
                      <div className="space-y-2">
                        {detailPdfs.map((pdf) => (
                          <div
                            key={pdf.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-700">
                                <FileText className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-slate-900">
                                  {pdf.fileName}
                                </p>
                                <p className="text-[11px] tabular-nums text-slate-500">
                                  Dokumen PDF · {formatFileSize(pdf.compressedSizeBytes)}
                                  {calcCompressionSavingsPercent(
                                    pdf.originalSizeBytes,
                                    pdf.compressedSizeBytes
                                  ) > 0 && (
                                    <span className="ml-1 font-medium text-emerald-700">
                                      (hemat{' '}
                                      {calcCompressionSavingsPercent(
                                        pdf.originalSizeBytes,
                                        pdf.compressedSizeBytes
                                      )}
                                      %)
                                    </span>
                                  )}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenPdfPreview(pdf)}
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>Pratinjau</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => triggerSingleFileDownload(pdf)}
                                className="inline-flex h-8 items-center gap-1 rounded-md bg-navy-900 px-2.5 text-xs font-semibold text-white hover:bg-navy-800"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>Unduh</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Inline PDF Previewer */}
                  {pdfPreviewItem && (
                    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3.5 py-2">
                        <span className="truncate text-xs font-semibold text-slate-800">
                          Pratinjau PDF: {pdfPreviewItem.fileName}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            URL.revokeObjectURL(pdfPreviewItem.blobUrl);
                            setPdfPreviewItem(null);
                          }}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                        >
                          Tutup Pratinjau
                        </button>
                      </div>
                      <iframe
                        title={pdfPreviewItem.fileName}
                        src={pdfPreviewItem.blobUrl}
                        className="h-[420px] w-full bg-white"
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <div className="flex items-center gap-2">
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(detailDoc)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit Info</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmDelete(detailDoc)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus Arsip</span>
                    </button>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCloseDetail}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={detailFiles.length === 0}
                  onClick={() => void handleDownloadAllForDoc(detailDoc)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh Semua ({detailDoc.fileCount})</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT METADATA MODAL */}
      {editingDoc && isAdmin && (
        <div
          className="no-print fixed inset-0 z-[55] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-doc-title"
        >
          <form
            noValidate
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <Pencil className="h-4 w-4 text-navy-900" />
                <h3 id="edit-doc-title" className="text-base font-bold text-slate-900">
                  Edit Informasi Dokumentasi
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                aria-label="Tutup dialog edit"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <label htmlFor="edit-doc-judul" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Judul Kegiatan <span className="text-rose-600">*</span>
                </label>
                <input
                  id="edit-doc-judul"
                  type="text"
                  maxLength={160}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-doc-tgl" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Tanggal Kegiatan
                  </label>
                  <input
                    id="edit-doc-tgl"
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
                <div>
                  <label htmlFor="edit-doc-kat" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Kategori
                  </label>
                  <select
                    id="edit-doc-kat"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as DocumentationCategory)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  >
                    {DOCUMENTATION_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="edit-doc-desc" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Deskripsi Singkat
                </label>
                <textarea
                  id="edit-doc-desc"
                  rows={3}
                  maxLength={2000}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 p-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingDoc(null)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
              >
                {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Simpan Perubahan</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PHOTO LIGHTBOX MODAL */}
      {lightboxIndex !== null && detailPhotos[lightboxIndex] && (
        <div
          className="no-print fixed inset-0 z-[60] flex flex-col bg-slate-950/90 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex items-center justify-between text-white">
            <p className="truncate text-xs font-medium text-slate-200 tabular-nums">
              {detailPhotos[lightboxIndex].fileName} ({lightboxIndex + 1} / {detailPhotos.length})
            </p>
            <div className="flex items-center gap-2">
              {isAdmin && (
                <button
                  type="button"
                  disabled={deletingFileId === detailPhotos[lightboxIndex].id}
                  onClick={() => handleConfirmDeleteSingleFile(detailPhotos[lightboxIndex])}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-600/85 px-3 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-50"
                >
                  {deletingFileId === detailPhotos[lightboxIndex].id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>Hapus Foto</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => triggerSingleFileDownload(detailPhotos[lightboxIndex])}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-semibold text-white hover:bg-white/25"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Foto</span>
              </button>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
                aria-label="Tutup pratinjau foto"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center py-4">
            {detailPhotos.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((prev) =>
                    prev === null ? 0 : (prev - 1 + detailPhotos.length) % detailPhotos.length
                  )
                }
                className="absolute left-2 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
                aria-label="Foto sebelumnya"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            <img
              src={detailPhotos[lightboxIndex].fileDataUrl}
              alt={detailPhotos[lightboxIndex].fileName}
              className="max-h-full max-w-full rounded-lg object-contain"
            />

            {detailPhotos.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((prev) =>
                    prev === null ? 0 : (prev + 1) % detailPhotos.length
                  )
                }
                className="absolute right-2 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
                aria-label="Foto berikutnya"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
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
    </div>
  );
};
