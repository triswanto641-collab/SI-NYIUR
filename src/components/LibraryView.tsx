import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Armchair,
  ArrowLeftRight,
  BookCopy,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Library,
  Lock,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  createLibraryAssetInFirestore,
  createLibraryBookInFirestore,
  createLibraryLoanInFirestore,
  deleteLibraryAssetInFirestore,
  deleteLibraryBookInFirestore,
  deleteLibraryLoanInFirestore,
  importLibraryAssetsBatch,
  importLibraryBooksBatch,
  returnLibraryBookInFirestore,
  updateLibraryAssetInFirestore,
  updateLibraryBookInFirestore,
} from '../services/firestoreService';
import {
  parseLibraryAssetsExcelBuffer,
  parseLibraryBooksExcelBuffer,
} from '../utils/excelLibraryParser';
import {
  CLASS_LIST,
  formatIndonesianDate,
  getLocalDateISO,
  LIBRARY_BOOK_CATEGORIES,
  LIBRARY_CONDITION_OPTIONS,
  type ClassName,
  type LibraryAssetItem,
  type LibraryBookItem,
  type LibraryBorrowerType,
  type LibraryCondition,
  type LibraryLoanItem,
  type SchoolSettings,
  type Student,
  type TeacherItem,
} from '../types';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { usePrint } from './PrintProvider';
import { useToast } from './Toast';

export type LibrarySubTab = 'circulation' | 'books' | 'assets';

interface LibraryViewProps {
  activeSubTab: LibrarySubTab;
  onSubTabChange: (tab: LibrarySubTab) => void;
  books: LibraryBookItem[];
  loans: LibraryLoanItem[];
  assets: LibraryAssetItem[];
  allStudents: Student[];
  availableClasses?: ClassName[];
  teachersList: TeacherItem[];
  settings: SchoolSettings;
  isAdmin: boolean;
  canAccessCirculation?: boolean;
  canManageLibrary?: boolean;
  uid: string;
}

function getDefaultDueDateISO(baseIso: string): string {
  const parts = baseIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return baseIso;
  const d = new Date(parts[0], parts[1] - 1, parts[2] + 7);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getConditionBadgeClass(condition: LibraryCondition): string {
  if (condition === 'Rusak Berat') return 'bg-rose-50 text-rose-700 border border-rose-200';
  if (condition === 'Rusak Ringan') return 'bg-amber-50 text-amber-800 border border-amber-200';
  return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  activeSubTab,
  onSubTabChange,
  books,
  loans,
  assets,
  allStudents,
  availableClasses,
  teachersList,
  settings,
  isAdmin,
  canAccessCirculation = isAdmin,
  canManageLibrary = isAdmin,
  uid,
}) => {
  const { showToast } = useToast();
  const { printDocument } = usePrint();
  const bookFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const assetFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [importingBooks, setImportingBooks] = useState(false);
  const [importingAssets, setImportingAssets] = useState(false);
  const todayIso = useMemo(() => getLocalDateISO(), []);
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

  // Confirm modal
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  // ==================== STATS ====================
  const stats = useMemo(() => {
    const totalTitles = books.length;
    const totalCopies = books.reduce((sum, b) => sum + (b.totalCopies || 0), 0);
    const totalAvailableStock = books.reduce((sum, b) => sum + (b.availableStock || 0), 0);
    const activeBorrowed = canAccessCirculation
      ? loans.filter((l) => l.status === 'Dipinjam').length
      : Math.max(0, totalCopies - totalAvailableStock);
    const totalNonBookAssets = assets.reduce((sum, a) => sum + (a.quantity || 0), 0);
    return {
      totalTitles,
      totalCopies,
      totalAvailableStock,
      activeBorrowed,
      totalNonBookAssets,
    };
  }, [books, loans, assets, canAccessCirculation]);

  // Active loan counts per bookId
  const activeLoansByBookId = useMemo(() => {
    const map = new Map<string, number>();
    loans.forEach((l) => {
      if (l.status === 'Dipinjam') {
        map.set(l.bookId, (map.get(l.bookId) || 0) + 1);
      }
    });
    return map;
  }, [loans]);

  // ==================== TAB 1: SIRKULASI ====================
  const [borrowerType, setBorrowerType] = useState<LibraryBorrowerType>('siswa');
  const [borrowerClassFilter, setBorrowerClassFilter] = useState<'ALL' | ClassName>('ALL');
  const [selectedBorrowerId, setSelectedBorrowerId] = useState<string>('');
  const [selectedBookId, setSelectedBookId] = useState<string>('');
  const [borrowDate, setBorrowDate] = useState<string>(todayIso);
  const [dueDate, setDueDate] = useState<string>(() => getDefaultDueDateISO(todayIso));
  const [loanNotes, setLoanNotes] = useState<string>('');
  const [savingLoan, setSavingLoan] = useState(false);
  const [returningLoanId, setReturningLoanId] = useState<string | null>(null);

  const [loanSearch, setLoanSearch] = useState('');
  const [loanStatusFilter, setLoanStatusFilter] = useState<'ALL' | 'Dipinjam' | 'Dikembalikan'>('ALL');

  const sortedStudents = useMemo(() => {
    return [...allStudents]
      .filter((s) => (borrowerClassFilter === 'ALL' ? true : s.className === borrowerClassFilter))
      .sort((a, b) => {
        const idxA = classList.indexOf(a.className);
        const idxB = classList.indexOf(b.className);
        const ca = idxA === -1 ? 999 : idxA;
        const cb = idxB === -1 ? 999 : idxB;
        if (ca !== cb) return ca - cb;
        return a.name.localeCompare(b.name, 'id');
      });
  }, [allStudents, borrowerClassFilter, classList]);

  const activeTeachers = useMemo(() => {
    return [...teachersList]
      .filter((t) => t.isActive)
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [teachersList]);

  const availableBooks = useMemo(() => {
    return [...books].sort((a, b) => a.title.localeCompare(b.title, 'id'));
  }, [books]);

  const filteredLoans = useMemo(() => {
    const q = loanSearch.trim().toLowerCase();
    return loans.filter((l) => {
      if (loanStatusFilter !== 'ALL' && l.status !== loanStatusFilter) return false;
      if (!q) return true;
      return (
        l.borrowerName.toLowerCase().includes(q) ||
        l.borrowerInfo.toLowerCase().includes(q) ||
        l.bookTitle.toLowerCase().includes(q) ||
        l.bookCode.toLowerCase().includes(q) ||
        (l.notes || '').toLowerCase().includes(q)
      );
    });
  }, [loans, loanSearch, loanStatusFilter]);

  const handleRecordLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAccessCirculation) return;
    if (!selectedBorrowerId) {
      showToast(
        borrowerType === 'siswa'
          ? 'Pilih nama siswa peminjam terlebih dahulu.'
          : 'Pilih nama guru/PTK peminjam terlebih dahulu.',
        'error'
      );
      return;
    }
    if (!selectedBookId) {
      showToast('Pilih judul buku yang akan dipinjam.', 'error');
      return;
    }
    if (!borrowDate || !dueDate) {
      showToast('Tanggal pinjam dan rencana tanggal kembali wajib diisi.', 'error');
      return;
    }
    if (dueDate < borrowDate) {
      showToast('Rencana tanggal kembali tidak boleh lebih awal dari tanggal pinjam.', 'error');
      return;
    }

    let borrowerName = '';
    let borrowerInfo = '';
    if (borrowerType === 'siswa') {
      const stu = allStudents.find((s) => s.id === selectedBorrowerId);
      if (!stu) {
        showToast('Data siswa terpilih tidak ditemukan.', 'error');
        return;
      }
      borrowerName = stu.name;
      borrowerInfo = stu.nis ? `${stu.className} · NIS ${stu.nis}` : stu.className;
    } else {
      const tch = teachersList.find((t) => t.id === selectedBorrowerId);
      if (!tch) {
        showToast('Data guru terpilih tidak ditemukan.', 'error');
        return;
      }
      borrowerName = tch.name;
      borrowerInfo = tch.assignedClass ? `${tch.position} (${tch.assignedClass})` : tch.position;
    }

    setSavingLoan(true);
    try {
      await createLibraryLoanInFirestore({
        borrowerType,
        borrowerId: selectedBorrowerId,
        borrowerName,
        borrowerInfo,
        bookId: selectedBookId,
        borrowDate,
        dueDate,
        notes: loanNotes,
        uid,
      });
      setSelectedBorrowerId('');
      setSelectedBookId('');
      setLoanNotes('');
      showToast('Peminjaman buku berhasil dicatat dan stok buku diperbarui otomatis.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mencatat peminjaman buku.',
        'error'
      );
    } finally {
      setSavingLoan(false);
    }
  };

  const handleReturnBook = async (loan: LibraryLoanItem) => {
    if (!canAccessCirculation) return;
    setReturningLoanId(loan.id);
    try {
      await returnLibraryBookInFirestore({
        loanId: loan.id,
        bookId: loan.bookId,
        returnDate: todayIso,
        uid,
      });
      showToast(
        `Buku "${loan.bookTitle}" telah dikembalikan dan stok tersedia bertambah kembali.`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal memproses pengembalian buku.',
        'error'
      );
    } finally {
      setReturningLoanId(null);
    }
  };

  const handleDeleteLoan = (loan: LibraryLoanItem) => {
    if (!canAccessCirculation) return;
    setConfirmState({
      open: true,
      title: 'Hapus Riwayat Peminjaman',
      message: (
        <>
          Hapus catatan peminjaman buku <strong>{loan.bookTitle}</strong> oleh{' '}
          <strong>{loan.borrowerName}</strong>?
          {loan.status === 'Dipinjam' && (
            <>
              <br />
              <span className="mt-1 block text-xs text-emerald-700">
                Stok tersedia buku ini akan otomatis dikembalikan (+1) karena status masih Dipinjam.
              </span>
            </>
          )}
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus',
          variant: 'danger',
          onClick: async () => {
            try {
              await deleteLibraryLoanInFirestore({ loanId: loan.id, uid });
              showToast('Riwayat peminjaman berhasil dihapus.', 'info');
            } catch (err) {
              showToast(
                err instanceof Error ? err.message : 'Gagal menghapus riwayat peminjaman.',
                'error'
              );
            }
          },
        },
      ],
    });
  };

  // ==================== TAB 2: DATA & ASET BUKU ====================
  const [bookSearch, setBookSearch] = useState('');
  const [bookConditionFilter, setBookConditionFilter] = useState<'ALL' | LibraryCondition>('ALL');
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<LibraryBookItem | null>(null);
  const [bookCode, setBookCode] = useState('');
  const [bookTitle, setBookTitle] = useState('');
  const [bookCategory, setBookCategory] = useState<string>(LIBRARY_BOOK_CATEGORIES[0]);
  const [bookAuthor, setBookAuthor] = useState('');
  const [bookTotalCopies, setBookTotalCopies] = useState<number>(1);
  const [bookAvailableStock, setBookAvailableStock] = useState<number>(1);
  const [bookCondition, setBookCondition] = useState<LibraryCondition>('Baik');
  const [savingBook, setSavingBook] = useState(false);

  const filteredBooks = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    return books.filter((b) => {
      if (bookConditionFilter !== 'ALL' && b.condition !== bookConditionFilter) return false;
      if (!q) return true;
      return (
        b.bookCode.toLowerCase().includes(q) ||
        b.title.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q)
      );
    });
  }, [books, bookSearch, bookConditionFilter]);

  const openAddBookModal = () => {
    if (!canManageLibrary) return;
    setEditingBook(null);
    const nextNum = String(books.length + 1).padStart(3, '0');
    setBookCode(`BK-${nextNum}`);
    setBookTitle('');
    setBookCategory(LIBRARY_BOOK_CATEGORIES[0]);
    setBookAuthor('');
    setBookTotalCopies(5);
    setBookAvailableStock(5);
    setBookCondition('Baik');
    setBookModalOpen(true);
  };

  const openEditBookModal = (book: LibraryBookItem) => {
    if (!canManageLibrary) return;
    setEditingBook(book);
    setBookCode(book.bookCode);
    setBookTitle(book.title);
    setBookCategory(book.category || LIBRARY_BOOK_CATEGORIES[0]);
    setBookAuthor(book.author);
    setBookTotalCopies(book.totalCopies);
    setBookAvailableStock(book.availableStock);
    setBookCondition(book.condition);
    setBookModalOpen(true);
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageLibrary) return;
    if (!bookCode.trim() || !bookTitle.trim()) {
      showToast('Kode buku dan judul buku wajib diisi.', 'error');
      return;
    }
    const safeTotal = Math.max(1, Math.round(Number(bookTotalCopies) || 1));
    const safeAvail = editingBook
      ? Math.max(0, Math.min(safeTotal, Math.round(Number(bookAvailableStock) || 0)))
      : Math.max(0, Math.min(safeTotal, Math.round(Number(bookAvailableStock) || safeTotal)));

    setSavingBook(true);
    try {
      if (editingBook) {
        await updateLibraryBookInFirestore({
          bookId: editingBook.id,
          bookCode: bookCode.trim(),
          title: bookTitle.trim(),
          category: bookCategory.trim() || LIBRARY_BOOK_CATEGORIES[0],
          author: bookAuthor.trim() || '-',
          totalCopies: safeTotal,
          availableStock: safeAvail,
          condition: bookCondition,
          uid,
        });
        showToast(`Data buku "${bookTitle.trim()}" berhasil diperbarui.`, 'success');
      } else {
        await createLibraryBookInFirestore({
          bookCode: bookCode.trim(),
          title: bookTitle.trim(),
          category: bookCategory.trim() || LIBRARY_BOOK_CATEGORIES[0],
          author: bookAuthor.trim() || '-',
          totalCopies: safeTotal,
          availableStock: safeAvail,
          condition: bookCondition,
          uid,
        });
        showToast(`Buku "${bookTitle.trim()}" ditambahkan ke koleksi perpustakaan.`, 'success');
      }
      setBookModalOpen(false);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyimpan data buku.',
        'error'
      );
    } finally {
      setSavingBook(false);
    }
  };

  const handleDeleteBook = (book: LibraryBookItem) => {
    if (!canManageLibrary) return;
    const activeBorrowedCount = activeLoansByBookId.get(book.id) || 0;
    if (activeBorrowedCount > 0) {
      showToast(
        `Buku "${book.title}" masih dipinjam (${activeBorrowedCount} transaksi aktif). Kembalikan buku terlebih dahulu sebelum menghapusnya.`,
        'error'
      );
      return;
    }

    setConfirmState({
      open: true,
      title: 'Hapus Data Buku',
      message: (
        <>
          Hapus buku <strong>{book.title}</strong> ({book.bookCode}) dari katalog perpustakaan?
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus',
          variant: 'danger',
          onClick: async () => {
            try {
              await deleteLibraryBookInFirestore(book.id);
              showToast(`Buku "${book.title}" berhasil dihapus.`, 'info');
            } catch (err) {
              showToast(
                err instanceof Error ? err.message : 'Gagal menghapus data buku.',
                'error'
              );
            }
          },
        },
      ],
    });
  };

  const handleDownloadBooksTemplate = () => {
    if (!canManageLibrary) return;
    const wb = XLSX.utils.book_new();
    const aoa = [
      ['TEMPLATE IMPOR DATA & ASET BUKU PERPUSTAKAAN'],
      ['Petunjuk: Ubah atau tambahkan baris data buku mulai baris ke-5 lalu simpan (.xlsx/.xls/.csv). Kondisi: Baik / Rusak Ringan / Rusak Berat.'],
      [],
      ['No', 'Kode Buku', 'Judul Buku', 'Kategori', 'Pengarang', 'Jumlah Total', 'Stok Tersedia', 'Kondisi'],
      [1, 'BK-001', 'Bahasa Indonesia Kelas IV Kurikulum Merdeka', 'Buku Pelajaran', 'Kemendikbudristek', 10, 10, 'Baik'],
      [2, 'BK-002', 'Atlas Indonesia & Dunia Lengkap', 'Referensi / Ensiklopedia', 'Pustaka Pelajar', 4, 4, 'Baik'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 14 },
      { wch: 38 },
      { wch: 24 },
      { wch: 24 },
      { wch: 14 },
      { wch: 14 },
      { wch: 16 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Template Data Buku');
    XLSX.writeFile(wb, 'Template_Data_Buku_Perpustakaan.xlsx');
    showToast('Template Excel Data & Aset Buku berhasil diunduh.', 'success');
  };

  const handleImportBooksFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canManageLibrary) return;

    try {
      const buffer = await file.arrayBuffer();
      const { rows, sheetName } = parseLibraryBooksExcelBuffer(buffer, file.name);
      const previewTitles = rows
        .slice(0, 3)
        .map((r) => `${r.bookCode} — ${r.title}`)
        .join('; ');
      const hasActiveLoans = books.some(
        (b) => (activeLoansByBookId.get(b.id) || 0) > 0
      );

      const executeImport = async (mode: 'append' | 'replace') => {
        setImportingBooks(true);
        try {
          const result = await importLibraryBooksBatch({
            rows,
            mode,
            existingBooks: books,
            activeLoansByBookId,
            uid,
          });
          showToast(
            `Impor Data Buku selesai (${result.createdCount} baru, ${result.updatedCount} diperbarui).`,
            'success'
          );
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : 'Gagal mengimpor data buku dari Excel.',
            'error'
          );
        } finally {
          setImportingBooks(false);
        }
      };

      const buttons: ConfirmModalButton[] = [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Tambahkan / Perbarui',
          variant: 'primary',
          onClick: () => executeImport('append'),
        },
      ];

      if (!hasActiveLoans) {
        buttons.push({
          label: 'Ganti Semua Data Buku',
          variant: 'danger',
          onClick: () => executeImport('replace'),
        });
      }

      setConfirmState({
        open: true,
        title: 'Konfirmasi Impor Data Buku',
        message: (
          <div className="space-y-2 text-xs text-slate-700">
            <p>
              Ditemukan <strong>{rows.length}</strong> data buku dari sheet{' '}
              <strong>{sheetName}</strong> ({file.name}).
            </p>
            <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
              Pratinjau: {previewTitles}
              {rows.length > 3 ? ` (+${rows.length - 3} lainnya)` : ''}
            </p>
            <p>
              Pilih <strong>Tambahkan / Perbarui</strong> untuk menambah buku baru dan memperbarui kode buku yang sama,
              {hasActiveLoans
                ? ' (mode Ganti Semua dinonaktifkan karena masih ada buku yang sedang dipinjam).'
                : ' atau Ganti Semua Data Buku untuk mengganti seluruh katalog.'}
            </p>
          </div>
        ),
        buttons,
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal membaca file Excel data buku.',
        'error'
      );
    }
  };

  // ==================== TAB 3: ASET PERPUSTAKAAN LAINNYA ====================
  const [assetSearch, setAssetSearch] = useState('');
  const [assetConditionFilter, setAssetConditionFilter] = useState<'ALL' | LibraryCondition>('ALL');
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<LibraryAssetItem | null>(null);
  const [assetCode, setAssetCode] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetQty, setAssetQty] = useState<number>(1);
  const [assetCondition, setAssetCondition] = useState<LibraryCondition>('Baik');
  const [assetNotes, setAssetNotes] = useState('');
  const [savingAsset, setSavingAsset] = useState(false);

  const filteredAssets = useMemo(() => {
    const q = assetSearch.trim().toLowerCase();
    return assets.filter((a) => {
      if (assetConditionFilter !== 'ALL' && a.condition !== assetConditionFilter) return false;
      if (!q) return true;
      return (
        a.assetCode.toLowerCase().includes(q) ||
        a.assetName.toLowerCase().includes(q) ||
        (a.notes || '').toLowerCase().includes(q)
      );
    });
  }, [assets, assetSearch, assetConditionFilter]);

  const openAddAssetModal = () => {
    if (!canManageLibrary) return;
    setEditingAsset(null);
    const nextNum = String(assets.length + 1).padStart(3, '0');
    setAssetCode(`AST-${nextNum}`);
    setAssetName('');
    setAssetQty(1);
    setAssetCondition('Baik');
    setAssetNotes('');
    setAssetModalOpen(true);
  };

  const openEditAssetModal = (asset: LibraryAssetItem) => {
    if (!canManageLibrary) return;
    setEditingAsset(asset);
    setAssetCode(asset.assetCode);
    setAssetName(asset.assetName);
    setAssetQty(asset.quantity);
    setAssetCondition(asset.condition);
    setAssetNotes(asset.notes);
    setAssetModalOpen(true);
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageLibrary) return;
    if (!assetCode.trim() || !assetName.trim()) {
      showToast('Kode aset dan nama barang wajib diisi.', 'error');
      return;
    }
    setSavingAsset(true);
    try {
      if (editingAsset) {
        await updateLibraryAssetInFirestore({
          assetId: editingAsset.id,
          assetCode: assetCode.trim(),
          assetName: assetName.trim(),
          quantity: Math.max(1, Math.round(Number(assetQty) || 1)),
          condition: assetCondition,
          notes: assetNotes.trim(),
          uid,
        });
        showToast(`Aset "${assetName.trim()}" berhasil diperbarui.`, 'success');
      } else {
        await createLibraryAssetInFirestore({
          assetCode: assetCode.trim(),
          assetName: assetName.trim(),
          quantity: Math.max(1, Math.round(Number(assetQty) || 1)),
          condition: assetCondition,
          notes: assetNotes.trim(),
          uid,
        });
        showToast(`Aset "${assetName.trim()}" ditambahkan ke inventaris perpustakaan.`, 'success');
      }
      setAssetModalOpen(false);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyimpan aset perpustakaan.',
        'error'
      );
    } finally {
      setSavingAsset(false);
    }
  };

  const handleDeleteAsset = (asset: LibraryAssetItem) => {
    if (!canManageLibrary) return;
    setConfirmState({
      open: true,
      title: 'Hapus Aset Perpustakaan',
      message: (
        <>
          Hapus inventaris <strong>{asset.assetName}</strong> ({asset.assetCode}) dari daftar aset perpustakaan?
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus',
          variant: 'danger',
          onClick: async () => {
            try {
              await deleteLibraryAssetInFirestore(asset.id);
              showToast(`Aset "${asset.assetName}" dihapus.`, 'info');
            } catch (err) {
              showToast(
                err instanceof Error ? err.message : 'Gagal menghapus aset perpustakaan.',
                'error'
              );
            }
          },
        },
      ],
    });
  };

  const handleDownloadAssetsTemplate = () => {
    if (!canManageLibrary) return;
    const wb = XLSX.utils.book_new();
    const aoa = [
      ['TEMPLATE IMPOR ASET NON-BUKU RUANG PERPUSTAKAAN'],
      ['Petunjuk: Ubah atau tambahkan baris data inventaris mulai baris ke-5 lalu simpan (.xlsx/.xls/.csv). Kondisi: Baik / Rusak Ringan / Rusak Berat.'],
      [],
      ['No', 'Kode Aset', 'Nama Barang', 'Jumlah', 'Kondisi', 'Keterangan'],
      [1, 'AST-001', 'Rak Buku Besi 5 Susun', 4, 'Baik', 'Sudut baca kelas tinggi'],
      [2, 'AST-002', 'Meja Baca Kayu Panjang', 6, 'Baik', 'Area baca utama'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 14 },
      { wch: 32 },
      { wch: 10 },
      { wch: 16 },
      { wch: 32 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Template Aset Perpustakaan');
    XLSX.writeFile(wb, 'Template_Aset_Perpustakaan.xlsx');
    showToast('Template Excel Aset Perpustakaan berhasil diunduh.', 'success');
  };

  const handleImportAssetsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canManageLibrary) return;

    try {
      const buffer = await file.arrayBuffer();
      const { rows, sheetName } = parseLibraryAssetsExcelBuffer(buffer, file.name);
      const previewNames = rows
        .slice(0, 3)
        .map((r) => `${r.assetCode} — ${r.assetName}`)
        .join('; ');

      const executeImport = async (mode: 'append' | 'replace') => {
        setImportingAssets(true);
        try {
          const result = await importLibraryAssetsBatch({
            rows,
            mode,
            existingAssets: assets,
            uid,
          });
          showToast(
            `Impor Aset Perpustakaan selesai (${result.createdCount} baru, ${result.updatedCount} diperbarui).`,
            'success'
          );
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : 'Gagal mengimpor data aset dari Excel.',
            'error'
          );
        } finally {
          setImportingAssets(false);
        }
      };

      setConfirmState({
        open: true,
        title: 'Konfirmasi Impor Aset Perpustakaan',
        message: (
          <div className="space-y-2 text-xs text-slate-700">
            <p>
              Ditemukan <strong>{rows.length}</strong> data aset non-buku dari sheet{' '}
              <strong>{sheetName}</strong> ({file.name}).
            </p>
            <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
              Pratinjau: {previewNames}
              {rows.length > 3 ? ` (+${rows.length - 3} lainnya)` : ''}
            </p>
            <p>
              Pilih <strong>Tambahkan / Perbarui</strong> untuk menambah barang baru dan memperbarui kode aset yang sama, atau{' '}
              <strong>Ganti Semua Data Aset</strong> untuk mengganti seluruh daftar inventaris.
            </p>
          </div>
        ),
        buttons: [
          { label: 'Batal', variant: 'secondary' },
          {
            label: 'Tambahkan / Perbarui',
            variant: 'primary',
            onClick: () => executeImport('append'),
          },
          {
            label: 'Ganti Semua Data Aset',
            variant: 'danger',
            onClick: () => executeImport('replace'),
          },
        ],
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal membaca file Excel aset perpustakaan.',
        'error'
      );
    }
  };

  // ==================== EXPORT EXCEL ====================
  const handleExportCurrentExcel = () => {
    const wb = XLSX.utils.book_new();

    if (activeSubTab === 'circulation' && canAccessCirculation) {
      const aoa = [
        ['RIWAYAT SIRKULASI PEMINJAMAN & PENGEMBALIAN BUKU PERPUSTAKAAN'],
        [settings.schoolName],
        [],
        [
          'No',
          'Kategori Peminjam',
          'Nama Peminjam',
          'Kelas / Jabatan',
          'Kode Buku',
          'Judul Buku',
          'Tanggal Pinjam',
          'Rencana Kembali',
          'Tanggal Kembali',
          'Status',
          'Keterangan',
        ],
        ...filteredLoans.map((l, i) => [
          i + 1,
          l.borrowerType === 'guru' ? 'Guru / PTK' : 'Siswa',
          l.borrowerName,
          l.borrowerInfo || '-',
          l.bookCode || '-',
          l.bookTitle,
          l.borrowDate,
          l.dueDate,
          l.returnDate || '-',
          l.status,
          l.notes || '-',
        ]),
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [
        { wch: 5 },
        { wch: 15 },
        { wch: 24 },
        { wch: 22 },
        { wch: 12 },
        { wch: 30 },
        { wch: 14 },
        { wch: 15 },
        { wch: 15 },
        { wch: 14 },
        { wch: 24 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, 'Sirkulasi Buku');
      XLSX.writeFile(wb, `Sirkulasi_Perpustakaan_${todayIso}.xlsx`);
      showToast('Data sirkulasi perpustakaan berhasil diekspor ke Excel.', 'success');
      return;
    }

    if (activeSubTab === 'books' || !canManageLibrary) {
      const aoa = [
        ['DATA KOLEKSI & ASET BUKU PERPUSTAKAAN'],
        [settings.schoolName],
        [],
        ['No', 'Kode Buku', 'Judul Buku', 'Kategori', 'Pengarang', 'Jumlah Total', 'Stok Tersedia', 'Kondisi'],
        ...filteredBooks.map((b, i) => [
          i + 1,
          b.bookCode,
          b.title,
          b.category,
          b.author,
          b.totalCopies,
          b.availableStock,
          b.condition,
        ]),
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [
        { wch: 5 },
        { wch: 14 },
        { wch: 34 },
        { wch: 20 },
        { wch: 22 },
        { wch: 13 },
        { wch: 14 },
        { wch: 15 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, 'Koleksi Buku');
      XLSX.writeFile(wb, `Data_Buku_Perpustakaan_${todayIso}.xlsx`);
      showToast('Data koleksi buku berhasil diekspor ke Excel.', 'success');
      return;
    }

    const aoa = [
      ['DATA ASET NON-BUKU RUANG PERPUSTAKAAN'],
      [settings.schoolName],
      [],
      ['No', 'Kode Aset', 'Nama Barang', 'Jumlah', 'Kondisi', 'Keterangan'],
      ...filteredAssets.map((a, i) => [
        i + 1,
        a.assetCode,
        a.assetName,
        a.quantity,
        a.condition,
        a.notes || '-',
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 14 },
      { wch: 30 },
      { wch: 10 },
      { wch: 16 },
      { wch: 32 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Aset Perpustakaan');
    XLSX.writeFile(wb, `Aset_Perpustakaan_${todayIso}.xlsx`);
    showToast('Data aset non-buku perpustakaan berhasil diekspor ke Excel.', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary Stat Cards */}
      <div className="no-print overflow-hidden rounded-2xl border border-amber-200/80 bg-white shadow-xs">
        <div className="relative bg-[linear-gradient(132deg,#1C2434_0%,#422A1B_52%,#B45309_100%)] p-5 text-white">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-amber-100">
                <Library className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-bold tracking-tight text-white">
                  Manajemen Perpustakaan Sekolah
                </h2>
                <p className="text-xs text-amber-100/90">
                  Kelola sirkulasi peminjaman buku siswa &amp; guru, koleksi buku, serta inventaris ruang perpustakaan {settings.schoolName}.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCurrentExcel}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-emerald-300/40 bg-emerald-400/20 px-3 text-xs font-semibold text-emerald-50 transition-colors hover:bg-emerald-400/30"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>Ekspor Excel</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  printDocument({
                    title: `Laporan Perpustakaan - ${settings.schoolName}`,
                    orientation: 'landscape',
                  })
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/25"
              >
                <Printer className="h-4 w-4" />
                <span>Cetak Laporan</span>
              </button>
            </div>
          </div>
        </div>

        <div className="bg-[linear-gradient(180deg,#FFFBF2_0%,#FFFFFF_55%)] p-5">
          {/* 4 Summary Stat Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-amber-900">Total Judul Buku</span>
                <BookOpen className="h-4 w-4 text-amber-700" />
              </div>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-amber-950">
                {stats.totalTitles}
              </p>
              <p className="mt-0.5 text-[11px] text-amber-800">Judul terdaftar</p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-emerald-800">Total Eksemplar</span>
                <BookCopy className="h-4 w-4 text-emerald-700" />
              </div>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-900">
                {stats.totalCopies}
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-700">Total fisik koleksi buku</p>
            </div>

            <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-orange-900">Buku Sedang Dipinjam</span>
                <ArrowLeftRight className="h-4 w-4 text-orange-700" />
              </div>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-orange-950">
                {stats.activeBorrowed}
              </p>
              <p className="mt-0.5 text-[11px] text-orange-800">
                {canAccessCirculation ? 'Transaksi aktif' : 'Eksemplar sedang dipinjam'}
              </p>
            </div>

            {canManageLibrary ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-sky-900">Total Aset Non-Buku</span>
                  <Armchair className="h-4 w-4 text-sky-700" />
                </div>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-sky-950">
                  {stats.totalNonBookAssets}
                </p>
                <p className="mt-0.5 text-[11px] text-sky-800">Unit sarana ruang baca</p>
              </div>
            ) : (
              <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-sky-900">Stok Tersedia</span>
                  <BookOpen className="h-4 w-4 text-sky-700" />
                </div>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-sky-950">
                  {stats.totalAvailableStock}
                </p>
                <p className="mt-0.5 text-[11px] text-sky-800">Eksemplar siap dipinjam</p>
              </div>
            )}
          </div>

          {/* Sub-Menu Tabs sesuai peran */}
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-amber-100 pt-4">
            {(
              [
                ...(canAccessCirculation
                  ? [
                      {
                        id: 'circulation' as const,
                        label: 'Sirkulasi (Peminjaman & Pengembalian)',
                        Icon: ArrowLeftRight,
                      },
                    ]
                  : []),
                {
                  id: 'books' as const,
                  label: 'Data & Aset Buku',
                  Icon: BookCopy,
                },
                ...(canManageLibrary
                  ? [
                      {
                        id: 'assets' as const,
                        label: 'Aset Perpustakaan Lainnya',
                        Icon: Armchair,
                      },
                    ]
                  : []),
              ]
            ).map(({ id, label, Icon }) => {
              const isActive = activeSubTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSubTabChange(id)}
                  className={`inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-amber-800 text-white shadow-xs'
                      : 'border border-amber-200/80 bg-white text-amber-950 hover:bg-amber-50'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ==================== TAB 1: SIRKULASI ==================== */}
      {activeSubTab === 'circulation' && canAccessCirculation && (
        <div className="space-y-5">
          {/* Form Catat Peminjaman */}
          <div className="no-print rounded-2xl border border-amber-200/80 bg-[linear-gradient(180deg,#FFFDF7_0%,#FFFFFF_45%)] p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  Catat Peminjaman Buku Baru
                </h3>
                <p className="text-xs text-slate-500">
                  Pilih peminjam dari data master Siswa atau Guru/PTK dan judul buku. Stok tersedia otomatis berkurang saat peminjaman disimpan.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-amber-200/80 bg-amber-50/70 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setBorrowerType('siswa');
                    setSelectedBorrowerId('');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    borrowerType === 'siswa'
                      ? 'bg-amber-800 text-white shadow-xs'
                      : 'text-amber-900 hover:bg-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>Siswa ({allStudents.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBorrowerType('guru');
                    setSelectedBorrowerId('');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    borrowerType === 'guru'
                      ? 'bg-amber-800 text-white shadow-xs'
                      : 'text-amber-900 hover:bg-white'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Guru / PTK ({activeTeachers.length})</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleRecordLoan} className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
              {borrowerType === 'siswa' && (
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Filter Kelas Siswa
                  </label>
                  <select
                    value={borrowerClassFilter}
                    onChange={(e) => {
                      setBorrowerClassFilter(e.target.value as 'ALL' | ClassName);
                      setSelectedBorrowerId('');
                    }}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 outline-none focus:border-navy-900"
                  >
                    <option value="ALL">Semua Kelas</option>
                    {classList.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={borrowerType === 'siswa' ? 'sm:col-span-4' : 'sm:col-span-7'}>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {borrowerType === 'siswa' ? 'Nama Siswa Peminjam' : 'Nama Guru / PTK Peminjam'}{' '}
                  <span className="text-rose-600">*</span>
                </label>
                <select
                  required
                  value={selectedBorrowerId}
                  onChange={(e) => setSelectedBorrowerId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-navy-900"
                >
                  <option value="">
                    {borrowerType === 'siswa'
                      ? `-- Pilih Siswa (${sortedStudents.length}) --`
                      : `-- Pilih Guru / PTK (${activeTeachers.length}) --`}
                  </option>
                  {borrowerType === 'siswa'
                    ? sortedStudents.map((stu) => (
                        <option key={stu.id} value={stu.id}>
                          {stu.name} — {stu.className}
                          {stu.nis ? ` (NIS: ${stu.nis})` : ''}
                        </option>
                      ))
                    : activeTeachers.map((tch) => (
                        <option key={tch.id} value={tch.id}>
                          {tch.name} — {tch.assignedClass || tch.position}
                        </option>
                      ))}
                </select>
              </div>

              <div className="sm:col-span-5">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Pilih Judul Buku <span className="text-rose-600">*</span>
                </label>
                <select
                  required
                  value={selectedBookId}
                  onChange={(e) => setSelectedBookId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-navy-900"
                >
                  <option value="">-- Pilih Buku Perpustakaan --</option>
                  {availableBooks.map((b) => (
                    <option key={b.id} value={b.id} disabled={b.availableStock <= 0}>
                      [{b.bookCode}] {b.title} — Stok: {b.availableStock}/{b.totalCopies}
                      {b.availableStock <= 0 ? ' (Habis)' : ''}
                    </option>
                  ))}
                </select>
                {books.length === 0 && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    {canManageLibrary
                      ? 'Belum ada koleksi buku. Tambahkan buku di tab "Data & Aset Buku" terlebih dahulu.'
                      : 'Belum ada koleksi buku. Hubungi Admin Sekolah atau Pustakawan untuk menambahkan koleksi buku.'}
                  </p>
                )}
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tanggal Pinjam <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={borrowDate}
                  onChange={(e) => {
                    setBorrowDate(e.target.value);
                    if (e.target.value && dueDate < e.target.value) {
                      setDueDate(getDefaultDueDateISO(e.target.value));
                    }
                  }}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 outline-none focus:border-navy-900"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Rencana Tanggal Kembali <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 outline-none focus:border-navy-900"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={loanNotes}
                  onChange={(e) => setLoanNotes(e.target.value)}
                  placeholder="Contoh: Baca di rumah / tugas literasi"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-navy-900"
                />
              </div>

              <div className="flex items-end sm:col-span-2">
                <button
                  type="submit"
                  disabled={savingLoan || books.length === 0}
                  className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-800 px-4 text-xs font-semibold text-white transition-colors hover:bg-amber-900 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>{savingLoan ? 'Menyimpan...' : 'Pinjamkan'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Tabel Riwayat Peminjaman */}
          <div className="rounded-2xl border border-amber-200/75 bg-white p-5 shadow-xs">
            {/* Print Header */}
            <div className="hidden print:mb-4 print:flex print:items-center print:gap-4 print:border-b-2 print:border-slate-800 print:pb-3">
              <img src={getSchoolLogoSrc(settings)} alt="Logo Sekolah" className="h-14 w-14 object-contain" />
              <div>
                <h2 className="text-base font-bold uppercase text-slate-900">
                  LAPORAN SIRKULASI PEMINJAMAN &amp; PENGEMBALIAN BUKU PERPUSTAKAAN
                </h2>
                <p className="text-xs font-semibold text-slate-700">
                  {settings.schoolName} — TA {settings.academicYear} ({settings.semester})
                </p>
              </div>
            </div>

            <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-amber-950">
                Riwayat Peminjaman &amp; Pengembalian Buku ({filteredLoans.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-amber-500" />
                  <input
                    type="text"
                    value={loanSearch}
                    onChange={(e) => setLoanSearch(e.target.value)}
                    placeholder="Cari peminjam atau judul buku..."
                    className="h-9 w-56 rounded-lg border border-amber-200/80 bg-white pr-3 pl-9 text-xs text-slate-800 outline-none focus:border-amber-700"
                  />
                </div>
                <select
                  value={loanStatusFilter}
                  onChange={(e) =>
                    setLoanStatusFilter(e.target.value as 'ALL' | 'Dipinjam' | 'Dikembalikan')
                  }
                  className="h-9 rounded-lg border border-amber-200/80 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-amber-700"
                >
                  <option value="ALL">Semua Status ({loans.length})</option>
                  <option value="Dipinjam">
                    Dipinjam ({loans.filter((l) => l.status === 'Dipinjam').length})
                  </option>
                  <option value="Dikembalikan">
                    Dikembalikan ({loans.filter((l) => l.status === 'Dikembalikan').length})
                  </option>
                </select>
              </div>
            </div>

            {filteredLoans.length === 0 ? (
              <div className="rounded-lg border border-dashed border-amber-200 py-12 text-center">
                <ArrowLeftRight className="mx-auto h-9 w-9 text-amber-300" />
                <p className="mt-2 text-sm font-semibold text-slate-700">
                  Belum ada riwayat peminjaman buku
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Gunakan formulir di atas untuk mencatat peminjaman buku siswa maupun guru.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-amber-200/80 bg-amber-50/75 text-[11px] font-semibold text-amber-950">
                      <th className="w-10 px-3 py-2.5 text-center">No</th>
                      <th className="px-3 py-2.5">Peminjam</th>
                      <th className="px-3 py-2.5">Buku Dipinjam</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Tgl Pinjam</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Rencana Kembali</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Tgl Dikembalikan</th>
                      <th className="px-3 py-2.5 text-center">Status</th>
                      <th className="no-print px-3 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLoans.map((loan, idx) => {
                      const isOverdue =
                        loan.status === 'Dipinjam' && loan.dueDate && loan.dueDate < todayIso;
                      return (
                        <tr key={loan.id} className="hover:bg-amber-50/35">
                          <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-slate-900">{loan.borrowerName}</p>
                            <p className="text-[11px] text-slate-500">
                              <span className="font-medium text-navy-800">
                                {loan.borrowerType === 'guru' ? 'Guru/PTK' : 'Siswa'}
                              </span>
                              {loan.borrowerInfo ? ` · ${loan.borrowerInfo}` : ''}
                            </p>
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-slate-900">{loan.bookTitle}</p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {loan.bookCode || '-'}
                              {loan.notes ? ` · ${loan.notes}` : ''}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-slate-700">
                            {formatIndonesianDate(loan.borrowDate)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-slate-700">
                            <span>{formatIndonesianDate(loan.dueDate)}</span>
                            {isOverdue && (
                              <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-rose-700">
                                <AlertCircle className="h-3 w-3" />
                                Terlambat
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-slate-700">
                            {loan.returnDate ? formatIndonesianDate(loan.returnDate) : '-'}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-center">
                            {loan.status === 'Dikembalikan' ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" />
                                Dikembalikan
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                Dipinjam
                              </span>
                            )}
                          </td>
                          <td className="no-print px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {loan.status === 'Dipinjam' && (
                                <button
                                  type="button"
                                  disabled={returningLoanId === loan.id}
                                  onClick={() => handleReturnBook(loan)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  <span>
                                    {returningLoanId === loan.id
                                      ? 'Memproses...'
                                      : 'Kembalikan Buku'}
                                  </span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteLoan(loan)}
                                title="Hapus riwayat peminjaman"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 transition-colors hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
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

      {/* ==================== TAB 2: DATA & ASET BUKU ==================== */}
      {activeSubTab === 'books' && (
        <div className="rounded-2xl border border-amber-200/75 bg-white p-5 shadow-xs">
          {/* Print Header */}
          <div className="hidden print:mb-4 print:flex print:items-center print:gap-4 print:border-b-2 print:border-slate-800 print:pb-3">
            <img src={getSchoolLogoSrc(settings)} alt="Logo Sekolah" className="h-14 w-14 object-contain" />
            <div>
              <h2 className="text-base font-bold uppercase text-slate-900">
                DATA KOLEKSI &amp; ASET BUKU PERPUSTAKAAN
              </h2>
              <p className="text-xs font-semibold text-slate-700">
                {settings.schoolName} — TA {settings.academicYear} ({settings.semester})
              </p>
            </div>
          </div>

          <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-amber-500" />
                <input
                  type="text"
                  value={bookSearch}
                  onChange={(e) => setBookSearch(e.target.value)}
                  placeholder="Cari kode, judul, kategori, pengarang..."
                  className="h-10 w-64 rounded-lg border border-amber-200/80 bg-white pr-3 pl-9 text-xs text-slate-800 outline-none focus:border-amber-700"
                />
              </div>
              <select
                value={bookConditionFilter}
                onChange={(e) =>
                  setBookConditionFilter(e.target.value as 'ALL' | LibraryCondition)
                }
                className="h-10 rounded-lg border border-amber-200/80 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-amber-700"
              >
                <option value="ALL">Semua Kondisi</option>
                {LIBRARY_CONDITION_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    Kondisi: {c}
                  </option>
                ))}
              </select>
            </div>

            {canManageLibrary && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={bookFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleImportBooksFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleDownloadBooksTemplate}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-amber-200/80 bg-white px-3 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-50"
                >
                  <Download className="h-4 w-4 text-amber-700" />
                  <span>Template Excel</span>
                </button>
                <button
                  type="button"
                  disabled={importingBooks}
                  onClick={() => bookFileInputRef.current?.click()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  <span>{importingBooks ? 'Mengimpor...' : 'Impor Excel'}</span>
                </button>
                <button
                  type="button"
                  onClick={openAddBookModal}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-amber-800 px-4 text-xs font-semibold text-white transition-colors hover:bg-amber-900"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah Buku</span>
                </button>
              </div>
            )}
          </div>

          {!canManageLibrary && (
            <div className="no-print mb-4 flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
              <Lock className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                <strong>Mode Lihat Saja:</strong> Data &amp; Aset Buku hanya dapat ditambah, diimpor, atau diperbarui oleh <strong>Admin Sekolah</strong> atau <strong>Pustakawan</strong>.
              </span>
            </div>
          )}

          {filteredBooks.length === 0 ? (
            <div className="rounded-lg border border-dashed border-amber-200 py-12 text-center">
              <BookCopy className="mx-auto h-9 w-9 text-amber-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                {books.length === 0
                  ? 'Belum ada koleksi buku terdaftar'
                  : 'Tidak ada buku yang sesuai filter/pencarian'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {canManageLibrary
                  ? 'Klik tombol "Tambah Buku" atau gunakan "Impor Excel" untuk mendata buku perpustakaan.'
                  : 'Hubungi Admin Sekolah atau Pustakawan apabila koleksi buku belum tersedia.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-amber-200/80 bg-amber-50/75 text-[11px] font-semibold text-amber-950">
                    <th className="w-10 px-3 py-2.5 text-center">No</th>
                    <th className="whitespace-nowrap px-3 py-2.5">Kode Buku</th>
                    <th className="px-3 py-2.5">Judul Buku</th>
                    <th className="px-3 py-2.5">Kategori</th>
                    <th className="px-3 py-2.5">Pengarang</th>
                    <th className="px-3 py-2.5 text-center">Jumlah Total</th>
                    <th className="px-3 py-2.5 text-center">Stok Tersedia</th>
                    <th className="px-3 py-2.5 text-center">Kondisi</th>
                    {canManageLibrary && <th className="no-print w-24 px-3 py-2.5 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBooks.map((book, idx) => (
                    <tr key={book.id} className="hover:bg-amber-50/35">
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-amber-900">
                        {book.bookCode}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">{book.title}</td>
                      <td className="px-3 py-2.5 text-slate-700">{book.category}</td>
                      <td className="px-3 py-2.5 text-slate-700">{book.author || '-'}</td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-slate-800">
                        {book.totalCopies}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 font-mono font-bold tabular-nums ${
                            book.availableStock <= 0
                              ? 'bg-rose-50 text-rose-700'
                              : book.availableStock < book.totalCopies
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {book.availableStock}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-center">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${getConditionBadgeClass(
                            book.condition
                          )}`}
                        >
                          {book.condition}
                        </span>
                      </td>
                      {canManageLibrary && (
                        <td className="no-print px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditBookModal(book)}
                              title="Edit Buku"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-navy-900"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBook(book)}
                              title="Hapus Buku"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 transition-colors hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: ASET PERPUSTAKAAN LAINNYA ==================== */}
      {activeSubTab === 'assets' && canManageLibrary && (
        <div className="rounded-2xl border border-amber-200/75 bg-white p-5 shadow-xs">
          {/* Print Header */}
          <div className="hidden print:mb-4 print:flex print:items-center print:gap-4 print:border-b-2 print:border-slate-800 print:pb-3">
            <img src={getSchoolLogoSrc(settings)} alt="Logo Sekolah" className="h-14 w-14 object-contain" />
            <div>
              <h2 className="text-base font-bold uppercase text-slate-900">
                INVENTARIS ASET NON-BUKU RUANG PERPUSTAKAAN
              </h2>
              <p className="text-xs font-semibold text-slate-700">
                {settings.schoolName} — TA {settings.academicYear} ({settings.semester})
              </p>
            </div>
          </div>

          <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-amber-500" />
                <input
                  type="text"
                  value={assetSearch}
                  onChange={(e) => setAssetSearch(e.target.value)}
                  placeholder="Cari kode aset, nama barang, keterangan..."
                  className="h-10 w-64 rounded-lg border border-amber-200/80 bg-white pr-3 pl-9 text-xs text-slate-800 outline-none focus:border-amber-700"
                />
              </div>
              <select
                value={assetConditionFilter}
                onChange={(e) =>
                  setAssetConditionFilter(e.target.value as 'ALL' | LibraryCondition)
                }
                className="h-10 rounded-lg border border-amber-200/80 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-amber-700"
              >
                <option value="ALL">Semua Kondisi</option>
                {LIBRARY_CONDITION_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    Kondisi: {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={assetFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportAssetsFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={handleDownloadAssetsTemplate}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-amber-200/80 bg-white px-3 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-50"
              >
                <Download className="h-4 w-4 text-amber-700" />
                <span>Template Excel</span>
              </button>
              <button
                type="button"
                disabled={importingAssets}
                onClick={() => assetFileInputRef.current?.click()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-50"
              >
                <Upload className="h-4 w-4" />
                <span>{importingAssets ? 'Mengimpor...' : 'Impor Excel'}</span>
              </button>
              <button
                type="button"
                onClick={openAddAssetModal}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-amber-800 px-4 text-xs font-semibold text-white transition-colors hover:bg-amber-900"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Aset Non-Buku</span>
              </button>
            </div>
          </div>

          {filteredAssets.length === 0 ? (
            <div className="rounded-lg border border-dashed border-amber-200 py-12 text-center">
              <Armchair className="mx-auto h-9 w-9 text-amber-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                {assets.length === 0
                  ? 'Belum ada aset non-buku perpustakaan tercatat'
                  : 'Tidak ada aset yang sesuai filter/pencarian'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Klik tombol &ldquo;Tambah Aset Non-Buku&rdquo; untuk mendata rak buku, meja baca, kursi, kipas, dan inventaris lainnya.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-amber-200/80 bg-amber-50/75 text-[11px] font-semibold text-amber-950">
                    <th className="w-10 px-3 py-2.5 text-center">No</th>
                    <th className="whitespace-nowrap px-3 py-2.5">Kode Aset</th>
                    <th className="px-3 py-2.5">Nama Barang</th>
                    <th className="px-3 py-2.5 text-center">Jumlah</th>
                    <th className="px-3 py-2.5 text-center">Kondisi</th>
                    <th className="px-3 py-2.5">Keterangan</th>
                    <th className="no-print w-24 px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAssets.map((asset, idx) => (
                    <tr key={asset.id} className="hover:bg-amber-50/35">
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-amber-900">
                        {asset.assetCode}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">{asset.assetName}</td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-slate-800">
                        {asset.quantity}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-center">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${getConditionBadgeClass(
                            asset.condition
                          )}`}
                        >
                          {asset.condition}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{asset.notes || '-'}</td>
                      <td className="no-print px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditAssetModal(asset)}
                            title="Edit Aset"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-navy-900"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAsset(asset)}
                            title="Hapus Aset"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 transition-colors hover:bg-rose-50"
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
        </div>
      )}

      {/* Modal Tambah / Edit Buku */}
      {bookModalOpen && canManageLibrary && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <div className="my-8 w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-base font-bold text-navy-900">
                {editingBook ? 'Edit Data Buku Perpustakaan' : 'Tambah Buku Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setBookModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBook} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Kode Buku <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={bookCode}
                    onChange={(e) => setBookCode(e.target.value)}
                    placeholder="BK-001"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 outline-none focus:border-navy-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Kategori Buku <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={bookCategory}
                    onChange={(e) => setBookCategory(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-navy-900"
                  >
                    {bookCategory &&
                      !(LIBRARY_BOOK_CATEGORIES as readonly string[]).includes(bookCategory) && (
                        <option value={bookCategory}>{bookCategory}</option>
                      )}
                    {LIBRARY_BOOK_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Judul Buku <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={bookTitle}
                  onChange={(e) => setBookTitle(e.target.value)}
                  placeholder="Contoh: Bahasa Indonesia Kelas IV Kurikulum Merdeka"
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-navy-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Pengarang / Penerbit
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={bookAuthor}
                  onChange={(e) => setBookAuthor(e.target.value)}
                  placeholder="Contoh: Kemendikbudristek / Eva Y. Nukman"
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-navy-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Jumlah Total <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={bookTotalCopies}
                    onChange={(e) => {
                      const nextTotal = Math.max(1, Number(e.target.value) || 1);
                      if (!editingBook) {
                        setBookTotalCopies(nextTotal);
                        setBookAvailableStock(nextTotal);
                      } else {
                        const borrowed = Math.max(
                          0,
                          editingBook.totalCopies - editingBook.availableStock
                        );
                        setBookTotalCopies(nextTotal);
                        setBookAvailableStock(Math.max(0, nextTotal - borrowed));
                      }
                    }}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 outline-none focus:border-navy-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Stok Tersedia
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={bookTotalCopies}
                    required
                    value={bookAvailableStock}
                    onChange={(e) =>
                      setBookAvailableStock(
                        Math.max(0, Math.min(bookTotalCopies, Number(e.target.value) || 0))
                      )
                    }
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 outline-none focus:border-navy-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Kondisi Buku
                  </label>
                  <select
                    value={bookCondition}
                    onChange={(e) => setBookCondition(e.target.value as LibraryCondition)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-navy-900"
                  >
                    {LIBRARY_CONDITION_OPTIONS.map((cond) => (
                      <option key={cond} value={cond}>
                        {cond}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setBookModalOpen(false)}
                  className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingBook}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingBook ? 'Menyimpan...' : 'Simpan Buku'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Aset Non-Buku */}
      {assetModalOpen && canManageLibrary && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <div className="my-8 w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-base font-bold text-navy-900">
                {editingAsset ? 'Edit Aset Perpustakaan' : 'Tambah Aset Non-Buku'}
              </h3>
              <button
                type="button"
                onClick={() => setAssetModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAsset} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Kode Aset <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={assetCode}
                    onChange={(e) => setAssetCode(e.target.value)}
                    placeholder="AST-001"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 outline-none focus:border-navy-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Barang / Inventaris <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={assetName}
                    onChange={(e) => setAssetName(e.target.value)}
                    placeholder="Contoh: Rak Buku Besi, Meja Baca, Kursi Kayu"
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-navy-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Jumlah (Unit) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={assetQty}
                    onChange={(e) => setAssetQty(Math.max(1, Number(e.target.value) || 1))}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 outline-none focus:border-navy-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Kondisi Barang
                  </label>
                  <select
                    value={assetCondition}
                    onChange={(e) => setAssetCondition(e.target.value as LibraryCondition)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-navy-900"
                  >
                    {LIBRARY_CONDITION_OPTIONS.map((cond) => (
                      <option key={cond} value={cond}>
                        {cond}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Keterangan (Opsional)
                </label>
                <textarea
                  rows={2}
                  maxLength={250}
                  value={assetNotes}
                  onChange={(e) => setAssetNotes(e.target.value)}
                  placeholder="Contoh: Terletak di sudut baca kelas rendah, pengadaan BOS 2025"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-navy-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setAssetModalOpen(false)}
                  className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAsset}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingAsset ? 'Menyimpan...' : 'Simpan Aset'}</span>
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
    </div>
  );
};
