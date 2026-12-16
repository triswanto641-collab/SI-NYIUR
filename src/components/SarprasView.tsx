import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Lock,
  Pencil,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  Upload,
  AlertTriangle,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  createSarprasAssetInFirestore,
  deleteSarprasAssetInFirestore,
  importSarprasAssetsInFirestore,
  updateSarprasAssetInFirestore,
} from '../services/firestoreService';
import { parseSarprasExcelBuffer } from '../utils/excelSarprasParser';
import {
  CLASS_LIST,
  formatIndonesianDate,
  getLocalDateISO,
  SARPRAS_SPECIAL_ROOMS,
  type ClassName,
  type HomeroomTeacher,
  type SarprasAssetItem,
  type SarprasCondition,
  type SarprasRoom,
  type SchoolSettings,
} from '../types';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { usePrint } from './PrintProvider';
import { SignatureBlock } from './SignatureBlock';
import { useToast } from './Toast';

interface SarprasViewProps {
  assets: SarprasAssetItem[];
  availableClasses?: ClassName[];
  settings: SchoolSettings;
  teachersByClass: Partial<Record<ClassName, HomeroomTeacher>>;
  activeRoom: SarprasRoom;
  onRoomChange: (room: SarprasRoom) => void;
  teacherRestrictedClass: ClassName | '';
  isAdmin: boolean;
  uid: string;
}

const ASSET_NAME_SUGGESTIONS = [
  'Meja Siswa',
  'Kursi Siswa',
  'Meja Guru',
  'Kursi Guru',
  'Meja Kepala Sekolah',
  'Kursi Kepala Sekolah',
  'Papan Tulis Whiteboard',
  'Lemari Kelas',
  'Lemari Arsip',
  'Rak Buku / Pojok Baca',
  'Sofa / Kursi Tamu',
  'Kipas Angin',
  'AC / Pendingin Ruangan',
  'LCD Proyektor',
  'Komputer / Laptop',
  'Printer',
  'Jam Dinding',
  'Papan Pengumuman / Struktur',
  'Tempat Sampah',
  'Alat Kebersihan (Sapu & Pel)',
];

function isClassRoom(room: SarprasRoom): room is ClassName {
  return !(SARPRAS_SPECIAL_ROOMS as readonly string[]).includes(room);
}

export const SarprasView: React.FC<SarprasViewProps> = ({
  assets,
  availableClasses,
  settings,
  teachersByClass,
  activeRoom,
  onRoomChange,
  teacherRestrictedClass,
  isAdmin,
  uid,
}) => {
  const classList = useMemo(
    () => (availableClasses && availableClasses.length > 0 ? availableClasses : [...CLASS_LIST]),
    [availableClasses]
  );
  const isClassLocked = Boolean(!isAdmin && teacherRestrictedClass);
  const effectiveRoom: SarprasRoom = isClassLocked ? teacherRestrictedClass : activeRoom;
  const visibleClassList = useMemo(
    () => (isClassLocked ? [teacherRestrictedClass] : classList),
    [isClassLocked, teacherRestrictedClass, classList]
  );
  const allRooms = useMemo<SarprasRoom[]>(
    () => (isClassLocked ? [teacherRestrictedClass] : [...classList, ...SARPRAS_SPECIAL_ROOMS]),
    [isClassLocked, teacherRestrictedClass, classList]
  );
  const { showToast } = useToast();
  const { printDocument } = usePrint();

  const [viewMode, setViewMode] = useState<'room' | 'summary'>('room');
  const [searchQuery, setSearchQuery] = useState('');
  const [conditionFilter, setConditionFilter] = useState<'ALL' | SarprasCondition>('ALL');

  useEffect(() => {
    if (isClassLocked && viewMode !== 'room') {
      setViewMode('room');
    }
  }, [isClassLocked, viewMode]);

  // Add / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SarprasAssetItem | null>(null);
  const [formRoom, setFormRoom] = useState<SarprasRoom>(effectiveRoom);
  const [formAssetName, setFormAssetName] = useState('');
  const [formQuantity, setFormQuantity] = useState<string>('1');
  const [formCondition, setFormCondition] = useState<SarprasCondition>('Baik');
  const [formNotes, setFormNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const todayIso = useMemo(() => getLocalDateISO(), []);
  const todayDisplay = useMemo(() => formatIndonesianDate(todayIso), [todayIso]);

  const roomAssets = useMemo(
    () => assets.filter((item) => item.room === effectiveRoom),
    [assets, effectiveRoom]
  );

  const filteredRoomAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roomAssets.filter((item) => {
      if (conditionFilter !== 'ALL' && item.condition !== conditionFilter) return false;
      if (!q) return true;
      return (
        item.assetName.toLowerCase().includes(q) ||
        item.condition.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [roomAssets, searchQuery, conditionFilter]);

  const roomStats = useMemo(() => {
    let totalUnits = 0;
    let goodUnits = 0;
    let damagedUnits = 0;
    let goodItems = 0;
    let damagedItems = 0;
    roomAssets.forEach((item) => {
      totalUnits += item.quantity;
      if (item.condition === 'Rusak') {
        damagedUnits += item.quantity;
        damagedItems++;
      } else {
        goodUnits += item.quantity;
        goodItems++;
      }
    });
    return {
      totalItems: roomAssets.length,
      totalUnits,
      goodUnits,
      damagedUnits,
      goodItems,
      damagedItems,
    };
  }, [roomAssets]);

  const roomSummaryRows = useMemo(() => {
    return allRooms.map((room, idx) => {
      const list = assets.filter((a) => a.room === room);
      let totalUnits = 0;
      let goodUnits = 0;
      let damagedUnits = 0;
      list.forEach((item) => {
        totalUnits += item.quantity;
        if (item.condition === 'Rusak') {
          damagedUnits += item.quantity;
        } else {
          goodUnits += item.quantity;
        }
      });
      const teacherName = isClassRoom(room) ? teachersByClass[room]?.name || '-' : '-';
      return {
        no: idx + 1,
        room,
        category: isClassRoom(room) ? 'Ruang Kelas' : 'Ruang Khusus',
        teacherName,
        totalItems: list.length,
        totalUnits,
        goodUnits,
        damagedUnits,
      };
    });
  }, [assets, teachersByClass, allRooms]);

  const grandTotals = useMemo(() => {
    return roomSummaryRows.reduce(
      (acc, r) => ({
        totalItems: acc.totalItems + r.totalItems,
        totalUnits: acc.totalUnits + r.totalUnits,
        goodUnits: acc.goodUnits + r.goodUnits,
        damagedUnits: acc.damagedUnits + r.damagedUnits,
      }),
      { totalItems: 0, totalUnits: 0, goodUnits: 0, damagedUnits: 0 }
    );
  }, [roomSummaryRows]);

  const activeTeacher = isClassRoom(effectiveRoom) ? teachersByClass[effectiveRoom] : undefined;
  const resolvedFormRoom = isClassLocked ? effectiveRoom : formRoom;

  const openAddModal = () => {
    setEditingItem(null);
    setFormRoom(effectiveRoom);
    setFormAssetName('');
    setFormQuantity('1');
    setFormCondition('Baik');
    setFormNotes('');
    setModalOpen(true);
  };

  const openEditModal = (item: SarprasAssetItem) => {
    setEditingItem(item);
    setFormRoom(isClassLocked ? effectiveRoom : item.room);
    setFormAssetName(item.assetName);
    setFormQuantity(String(item.quantity));
    setFormCondition(item.condition);
    setFormNotes(item.notes);
    setModalOpen(true);
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formAssetName.trim();
    if (!cleanName) {
      showToast('Nama aset wajib diisi.', 'error');
      return;
    }
    const parsedQty = Number(formQuantity);
    if (!Number.isFinite(parsedQty) || parsedQty < 1) {
      showToast('Jumlah aset harus minimal 1.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingItem) {
        await updateSarprasAssetInFirestore({
          assetId: editingItem.id,
          room: resolvedFormRoom,
          assetName: cleanName,
          quantity: parsedQty,
          condition: formCondition,
          notes: formNotes,
          uid,
        });
        showToast(`Aset "${cleanName}" berhasil diperbarui.`, 'success');
      } else {
        await createSarprasAssetInFirestore({
          room: resolvedFormRoom,
          assetName: cleanName,
          quantity: parsedQty,
          condition: formCondition,
          notes: formNotes,
          uid,
        });
        showToast(`Aset "${cleanName}" ditambahkan ke ${resolvedFormRoom}.`, 'success');
      }
      if (!isClassLocked && resolvedFormRoom !== effectiveRoom) {
        onRoomChange(resolvedFormRoom);
      }
      setModalOpen(false);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyimpan data aset Sarpras.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleQuickConditionChange = async (
    item: SarprasAssetItem,
    nextCondition: SarprasCondition
  ) => {
    if (item.condition === nextCondition) return;
    setUpdatingId(item.id);
    try {
      await updateSarprasAssetInFirestore({
        assetId: item.id,
        room: item.room,
        assetName: item.assetName,
        quantity: item.quantity,
        condition: nextCondition,
        notes: item.notes,
        uid,
      });
      showToast(
        `Kondisi "${item.assetName}" diubah menjadi ${nextCondition}.`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mengubah kondisi aset.',
        'error'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteAsset = (item: SarprasAssetItem) => {
    setConfirmState({
      open: true,
      title: 'Hapus Data Aset Sarpras',
      message: (
        <>
          Hapus aset <strong>{item.assetName}</strong> ({item.quantity} unit · Kondisi{' '}
          {item.condition}) dari <strong>{item.room}</strong>?
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Hapus Aset',
          variant: 'danger',
          onClick: async () => {
            try {
              await deleteSarprasAssetInFirestore(item.id);
              showToast(`Aset "${item.assetName}" berhasil dihapus.`, 'success');
            } catch (err) {
              showToast(
                err instanceof Error ? err.message : 'Gagal menghapus aset Sarpras.',
                'error'
              );
            }
          },
        },
      ],
    });
  };

  const handleExportExcel = () => {
    if (isClassLocked ? roomAssets.length === 0 : assets.length === 0) {
      showToast('Belum ada data aset Sarpras untuk diekspor.', 'info');
      return;
    }

    const wb = XLSX.utils.book_new();
    const safeRoom = effectiveRoom.replace(/\s+/g, '_');

    const roomAoa: Array<Array<string | number>> = [
      ['DAFTAR INVENTARIS SARANA & PRASARANA (SARPRAS)'],
      [(settings.schoolName || 'SEKOLAH DASAR').toUpperCase()],
      [
        `Ruang / Kelas: ${effectiveRoom} | Tahun Ajaran: ${settings.academicYear} | Semester: ${settings.semester} | Per Tanggal: ${todayIso}`,
      ],
      [],
      ['No', 'Nama Aset', 'Jumlah', 'Kondisi', 'Keterangan'],
      ...roomAssets.map((item, idx) => [
        idx + 1,
        item.assetName,
        item.quantity,
        item.condition,
        item.notes || '-',
      ]),
      [],
      [
        '',
        `Rekap ${effectiveRoom}: Total Jenis = ${roomStats.totalItems}, Total Unit = ${roomStats.totalUnits}, Baik = ${roomStats.goodUnits}, Rusak = ${roomStats.damagedUnits}`,
      ],
    ];
    const wsRoom = XLSX.utils.aoa_to_sheet(roomAoa);
    wsRoom['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 4 } },
    ];
    wsRoom['!cols'] = [
      { wch: 5 },
      { wch: 32 },
      { wch: 12 },
      { wch: 14 },
      { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(wb, wsRoom, `Sarpras_${safeRoom}`.slice(0, 31));

    if (!isClassLocked) {
      const summaryAoa: Array<Array<string | number>> = [
        ['REKAPITULASI SARANA & PRASARANA (SARPRAS) — SELURUH RUANGAN'],
        [(settings.schoolName || 'SEKOLAH DASAR').toUpperCase()],
        [`Tahun Ajaran: ${settings.academicYear} | Semester: ${settings.semester}`],
        [],
        ['No', 'Ruang / Kelas', 'Kategori', 'Jenis Aset', 'Total Unit', 'Kondisi Baik (Unit)', 'Kondisi Rusak (Unit)'],
        ...roomSummaryRows.map((r) => [
          r.no,
          r.room,
          r.category,
          r.totalItems,
          r.totalUnits,
          r.goodUnits,
          r.damagedUnits,
        ]),
        [
          '',
          'TOTAL SELURUH SEKOLAH',
          '',
          grandTotals.totalItems,
          grandTotals.totalUnits,
          grandTotals.goodUnits,
          grandTotals.damagedUnits,
        ],
      ];
      const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
      wsSummary['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } },
        { s: { r: 2, c: 0 }, e: { r: 2, c: 6 } },
      ];
      wsSummary['!cols'] = [
        { wch: 5 },
        { wch: 24 },
        { wch: 16 },
        { wch: 13 },
        { wch: 13 },
        { wch: 18 },
        { wch: 18 },
      ];
      XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap_Sarpras_Sekolah');
    }

    XLSX.writeFile(wb, `Sarpras_${safeRoom}_${todayIso}.xlsx`);
    showToast('File Excel Sarpras berhasil diunduh.', 'success');
  };

  const handleDownloadFormatExcel = () => {
    const wb = XLSX.utils.book_new();
    const safeRoom = effectiveRoom.replace(/\s+/g, '_');

    const formatAoa: Array<Array<string | number>> = [
      ['FORMAT IMPOR DATA SARANA & PRASARANA (SARPRAS)'],
      [
        `Petunjuk: Isi atau ubah data mulai baris ke-5. Kolom Kondisi diisi "Baik" atau "Rusak". ${
          isClassLocked
            ? `Data akan diimpor ke ${effectiveRoom}.`
            : 'Kolom Ruang / Kelas boleh diisi kelas/ruang lain atau dikosongkan (mengikuti ruang aktif).'
        }`,
      ],
      [],
      ['No', 'Ruang / Kelas', 'Nama Aset', 'Jumlah', 'Kondisi', 'Keterangan'],
      [1, effectiveRoom, 'Meja Siswa', 20, 'Baik', 'Pengadaan Dana BOS'],
      [2, effectiveRoom, 'Kursi Siswa', 20, 'Baik', 'Kondisi layak pakai'],
      [3, effectiveRoom, 'Papan Tulis Whiteboard', 1, 'Baik', 'Terpasang di depan kelas'],
    ];

    const wsFormat = XLSX.utils.aoa_to_sheet(formatAoa);
    wsFormat['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } },
    ];
    wsFormat['!cols'] = [
      { wch: 6 },
      { wch: 24 },
      { wch: 30 },
      { wch: 10 },
      { wch: 14 },
      { wch: 32 },
    ];
    XLSX.utils.book_append_sheet(wb, wsFormat, 'Format_Sarpras');

    if (!isClassLocked) {
      const roomGuideAoa: Array<Array<string | number>> = [
        ['DAFTAR NAMA RUANG / KELAS YANG VALID'],
        ['Salin persis nama Ruang / Kelas berikut ke kolom "Ruang / Kelas" saat mengimpor banyak ruangan sekaligus.'],
        [],
        ['No', 'Nama Ruang / Kelas', 'Kategori'],
        ...allRooms.map((room, idx) => [
          idx + 1,
          room,
          isClassRoom(room) ? 'Ruang Kelas' : 'Ruang Khusus',
        ]),
      ];
      const wsRooms = XLSX.utils.aoa_to_sheet(roomGuideAoa);
      wsRooms['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 2 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 2 } },
      ];
      wsRooms['!cols'] = [{ wch: 6 }, { wch: 28 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(wb, wsRooms, 'Daftar_Ruang_Valid');
    }

    XLSX.writeFile(wb, `Format_Import_Sarpras_${safeRoom}.xlsx`);
    showToast('Format Excel Sarpras berhasil diunduh.', 'success');
  };

  const handleImportSarprasFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const { rows, sheetName, skippedInvalidRoomCount, skippedLockedRoomCount } =
        parseSarprasExcelBuffer({
          buffer,
          fileName: file.name,
          fallbackRoom: effectiveRoom,
          allowedRooms: allRooms,
          isClassLocked,
        });

      const targetRooms = Array.from(new Set(rows.map((r) => r.room)));
      const previewItems = rows
        .slice(0, 3)
        .map((r) => `${r.room}: ${r.assetName} (${r.quantity} · ${r.condition})`)
        .join('; ');

      const executeImport = async (mode: 'append' | 'replace') => {
        setImporting(true);
        try {
          const result = await importSarprasAssetsInFirestore({
            rows,
            mode,
            targetRooms,
            existingAssets: assets,
            uid,
          });
          if (!isClassLocked && targetRooms.length === 1 && targetRooms[0] !== effectiveRoom) {
            onRoomChange(targetRooms[0]);
          }
          showToast(
            `Impor Sarpras selesai (${result.createdCount} ditambahkan, ${result.updatedCount} diperbarui).`,
            'success'
          );
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : 'Gagal mengimpor data Sarpras dari Excel.',
            'error'
          );
        } finally {
          setImporting(false);
        }
      };

      setConfirmState({
        open: true,
        title: 'Konfirmasi Impor Sarpras',
        message: (
          <div className="space-y-2.5 text-xs text-slate-700">
            <p>
              Ditemukan <strong>{rows.length}</strong> data aset valid dari sheet{' '}
              <strong>{sheetName}</strong> ({file.name}) untuk{' '}
              <strong>
                {targetRooms.length === 1 ? targetRooms[0] : `${targetRooms.length} ruang/kelas`}
              </strong>
              .
            </p>
            <p className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
              Pratinjau: {previewItems}
              {rows.length > 3 ? ` (+${rows.length - 3} lainnya)` : ''}
            </p>
            {skippedLockedRoomCount > 0 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
                {skippedLockedRoomCount} baris dilewati karena ditujukan untuk ruang/kelas lain di luar{' '}
                <strong>{effectiveRoom}</strong>.
              </p>
            )}
            {skippedInvalidRoomCount > 0 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
                {skippedInvalidRoomCount} baris dilewati karena nama Ruang / Kelas tidak dikenali.
              </p>
            )}
            <p>
              Pilih <strong>Tambahkan / Perbarui</strong> untuk menambah aset baru dan memperbarui aset yang sama, atau{' '}
              <strong>Ganti Data Ruang Terkait</strong> untuk mengganti seluruh data aset pada ruang yang ada di file ini.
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
            label: 'Ganti Data Ruang Terkait',
            variant: 'danger',
            onClick: () => executeImport('replace'),
          },
        ],
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal membaca file Excel/CSV Sarpras.',
        'error'
      );
    }
  };

  return (
    <section className="space-y-6">
      {/* Header & Top Action Bar */}
      <div className="no-print overflow-hidden rounded-2xl border border-teal-200/80 bg-white shadow-xs">
        <div className="bg-[linear-gradient(132deg,#091A31_0%,#0F294A_48%,#0F766E_100%)] p-5 text-white sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-teal-100">
                <Boxes className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white sm:text-lg">
                  Sarana &amp; Prasarana (Sarpras)
                </h2>
                <p className="mt-0.5 text-xs text-teal-100/90">
                  {settings.schoolName} ·{' '}
                  {isClassLocked
                    ? `Inventaris aset khusus ${effectiveRoom}.`
                    : 'Inventaris aset per kelas, Ruang Guru, dan Ruang Kepala Sekolah.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {!isClassLocked && (
                <div className="flex h-10 rounded-lg border border-white/20 bg-white/10 p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode('room')}
                    className={`whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                      viewMode === 'room'
                        ? 'bg-white text-teal-950 shadow-sm'
                        : 'text-teal-50 hover:bg-white/10'
                    }`}
                  >
                    Daftar Per Ruang / Kelas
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
                    Rekap Semua Ruangan
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleDownloadFormatExcel}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <Download className="h-4 w-4" />
                <span>Download Format Excel</span>
              </button>

              <button
                type="button"
                disabled={importing}
                onClick={() => importFileRef.current?.click()}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-amber-300/45 bg-amber-500/90 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-amber-600 disabled:opacity-60"
              >
                <Upload className="h-4 w-4" />
                <span>{importing ? 'Mengimpor...' : 'Impor Sarpras'}</span>
              </button>

              <input
                ref={importFileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportSarprasFile}
                className="hidden"
              />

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
                onClick={() =>
                  printDocument({
                    title:
                      viewMode === 'room' || isClassLocked
                        ? `Sarpras_${effectiveRoom.replace(/\s+/g, '_')}`
                        : 'Rekap_Sarpras_Sekolah',
                    orientation: 'portrait',
                    paperSize: 'F4',
                  })
                }
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <Printer className="h-4 w-4" />
                <span>Cetak (F4)</span>
              </button>

              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-white px-4 text-xs font-semibold text-teal-950 shadow-xs transition-colors hover:bg-teal-50"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Aset</span>
              </button>
            </div>
          </div>
        </div>

        {/* Bilah Atas Pilihan Kelas & Ruang Sekolah */}
        {(viewMode === 'room' || isClassLocked) && (
          <div className="space-y-3 bg-[linear-gradient(180deg,#F2FAF8_0%,#FFFFFF_60%)] p-5">
            {isClassLocked ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div className="inline-flex items-center gap-2 font-semibold text-teal-950">
                  <Lock className="h-4 w-4 text-teal-700" />
                  <span>Kelas Terdaftar: {effectiveRoom}</span>
                </div>
                <span>
                  {activeTeacher?.name ? `Wali Kelas: ${activeTeacher.name}` : 'Akses khusus kelas Anda'}
                </span>
              </div>
            ) : (
              <>
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-teal-800">
                    Pilihan Kelas
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {visibleClassList.map((cls) => {
                      const isActive = effectiveRoom === cls;
                      return (
                        <button
                          key={cls}
                          type="button"
                          onClick={() => onRoomChange(cls)}
                          className={`h-9 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                            isActive
                              ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                              : 'border-teal-200/80 bg-white text-teal-950 hover:bg-teal-50'
                          }`}
                        >
                          {cls}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-teal-800">
                    Ruangan Pimpinan &amp; Guru
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {SARPRAS_SPECIAL_ROOMS.map((room) => {
                      const isActive = effectiveRoom === room;
                      return (
                        <button
                          key={room}
                          type="button"
                          onClick={() => onRoomChange(room)}
                          className={`h-9 rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                            isActive
                              ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                              : 'border-teal-200/80 bg-white text-teal-950 hover:bg-teal-50'
                          }`}
                        >
                          {room}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Filter Toolbar & Stats (Room View) */}
      {(viewMode === 'room' || isClassLocked) && (
        <div className="no-print space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-teal-200/80 bg-teal-50/55 px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-800">
                Jenis Aset
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-teal-950">
                {roomStats.totalItems}
              </p>
            </div>
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/55 px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-800">
                Total Unit
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-950">
                {roomStats.totalUnits}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/55 px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                Kondisi Baik (Unit)
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-800">
                {roomStats.goodUnits}
              </p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/55 px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
                Kondisi Rusak (Unit)
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-700">
                {roomStats.damagedUnits}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-teal-200/75 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Cari aset di ${effectiveRoom}...`}
                className="h-10 w-full rounded-lg border border-teal-200/80 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Filter Kondisi:</span>
              {(['ALL', 'Baik', 'Rusak'] as const).map((cond) => (
                <button
                  key={cond}
                  type="button"
                  onClick={() => setConditionFilter(cond)}
                  className={`h-9 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                    conditionFilter === cond
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-teal-200/80 bg-white text-slate-700 hover:bg-teal-50'
                  }`}
                >
                  {cond === 'ALL' ? 'Semua' : cond}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Printable Sarpras Document Sheet */}
      <div className="print-card overflow-hidden rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        {/* Kop Resmi Sarpras */}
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
              {viewMode === 'room' || isClassLocked
                ? `DAFTAR INVENTARIS SARANA & PRASARANA — ${effectiveRoom.toUpperCase()}`
                : 'REKAPITULASI SARANA & PRASARANA — SELURUH RUANGAN'}
            </h3>
            <p className="mt-0.5 text-xs font-medium text-slate-600">
              Tahun Ajaran {settings.academicYear} · Semester {settings.semester}
              {(viewMode === 'room' || isClassLocked) && activeTeacher?.name
                ? ` · Wali Kelas: ${activeTeacher.name}`
                : ''}
              {' · '}Per Tanggal {todayDisplay}
            </p>
          </div>
        </div>

        {viewMode === 'room' || isClassLocked ? (
          roomAssets.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                <FolderOpen className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                Belum ada aset tercatat di {effectiveRoom}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                Tambahkan inventaris barang atau fasilitas yang ada di {effectiveRoom} beserta jumlah dan kondisinya (Baik / Rusak).
              </p>
              <div className="no-print mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadFormatExcel}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Format Excel</span>
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => importFileRef.current?.click()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                >
                  <Upload className="h-4 w-4" />
                  <span>{importing ? 'Mengimpor...' : 'Impor Sarpras'}</span>
                </button>
                <button
                  type="button"
                  onClick={openAddModal}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah Aset di {effectiveRoom}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="print-table-wrap overflow-x-auto rounded-lg border border-slate-200">
                <table className="print-table w-full border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                    <tr>
                      <th className="w-12 px-3 py-3 text-center">No</th>
                      <th className="min-w-[200px] px-3 py-3">Nama Aset</th>
                      <th className="w-28 px-3 py-3 text-center">Jumlah</th>
                      <th className="w-40 px-3 py-3 text-center">Kondisi</th>
                      <th className="min-w-[160px] px-3 py-3">Keterangan</th>
                      <th className="no-print w-28 px-3 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRoomAssets.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                          Tidak ditemukan aset yang sesuai dengan filter pencarian.
                        </td>
                      </tr>
                    ) : (
                      filteredRoomAssets.map((item, idx) => {
                        const isRusak = item.condition === 'Rusak';
                        const isBusy = updatingId === item.id;
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-3 font-semibold text-slate-900">
                              {item.assetName}
                            </td>
                            <td className="px-3 py-3 text-center font-mono font-semibold tabular-nums text-navy-900">
                              {item.quantity}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <span
                                className={`print-only inline-flex items-center gap-1 font-semibold ${
                                  isRusak ? 'text-rose-700' : 'text-emerald-700'
                                }`}
                              >
                                {item.condition}
                              </span>
                              <div className="no-print inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleQuickConditionChange(item, 'Baik')}
                                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                    !isRusak
                                      ? 'bg-emerald-600 text-white shadow-sm'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  <span>Baik</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleQuickConditionChange(item, 'Rusak')}
                                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                    isRusak
                                      ? 'bg-rose-600 text-white shadow-sm'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  <AlertTriangle className="h-3 w-3" />
                                  <span>Rusak</span>
                                </button>
                              </div>
                            </td>
                            <td className="px-3 py-3 text-slate-600">
                              {item.notes || '-'}
                            </td>
                            <td className="no-print px-3 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(item)}
                                  title="Edit Aset"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-navy-900"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAsset(item)}
                                  title="Hapus Aset"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 transition-colors hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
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

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-700">
                <span className="font-semibold text-slate-800">
                  Ringkasan Inventaris {effectiveRoom}
                </span>
                <span className="font-mono tabular-nums">
                  Jenis Aset: {roomStats.totalItems} · Total Unit: {roomStats.totalUnits} · Baik:{' '}
                  {roomStats.goodUnits} · Rusak: {roomStats.damagedUnits}
                </span>
              </div>

              {isClassRoom(effectiveRoom) ? (
                <SignatureBlock
                  settings={settings}
                  activeClass={effectiveRoom}
                  teacher={activeTeacher}
                  dateDisplayText={todayDisplay}
                  compactBorder
                />
              ) : (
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
              )}
            </>
          )
        ) : (
          <>
            <div className="print-table-wrap overflow-x-auto rounded-lg border border-slate-200">
              <table className="print-table w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                  <tr>
                    <th className="w-12 px-3 py-3 text-center">No</th>
                    <th className="min-w-[160px] px-3 py-3">Ruang / Kelas</th>
                    <th className="w-32 px-3 py-3">Kategori</th>
                    <th className="w-28 px-3 py-3 text-center">Jenis Aset</th>
                    <th className="w-28 px-3 py-3 text-center">Total Unit</th>
                    <th className="w-32 px-3 py-3 text-center text-emerald-700">Baik (Unit)</th>
                    <th className="w-32 px-3 py-3 text-center text-rose-700">Rusak (Unit)</th>
                    <th className="no-print w-24 px-3 py-3 text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {roomSummaryRows.map((row) => (
                    <tr key={row.room} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-500">
                        {row.no}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {row.room}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{row.category}</td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-800">
                        {row.totalItems}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-navy-900">
                        {row.totalUnits}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-emerald-700">
                        {row.goodUnits}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-rose-700">
                        {row.damagedUnits}
                      </td>
                      <td className="no-print px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onRoomChange(row.room);
                            setViewMode('room');
                          }}
                          className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-navy-800 hover:bg-slate-50"
                        >
                          Buka
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                  <tr>
                    <td colSpan={3} className="px-4 py-3 text-right text-xs uppercase tracking-wide">
                      Total Seluruh Sekolah
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums">
                      {grandTotals.totalItems}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-navy-900">
                      {grandTotals.totalUnits}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-emerald-700">
                      {grandTotals.goodUnits}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-rose-700">
                      {grandTotals.damagedUnits}
                    </td>
                    <td className="no-print" />
                  </tr>
                </tfoot>
              </table>
            </div>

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
          </>
        )}
      </div>

      {/* Modal Tambah / Edit Aset Sarpras */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-navy-900">
                  {editingItem ? 'Edit Aset Sarpras' : 'Tambah Aset Sarpras'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Catat aset per kelas atau ruangan khusus (Ruang Guru / Ruang Kepala Sekolah).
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

            <form onSubmit={handleSaveAsset} className="mt-4 space-y-4">
              <div>
                <label htmlFor="sarpras-room" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Ruang / Kelas
                </label>
                <select
                  id="sarpras-room"
                  value={resolvedFormRoom}
                  disabled={isClassLocked}
                  onChange={(e) => setFormRoom(e.target.value as SarprasRoom)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15 disabled:bg-slate-50 disabled:text-slate-600"
                >
                  <optgroup label="Kelas">
                    {visibleClassList.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </optgroup>
                  {!isClassLocked && (
                    <optgroup label="Ruangan Sekolah">
                      {SARPRAS_SPECIAL_ROOMS.map((room) => (
                        <option key={room} value={room}>
                          {room}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div>
                <label htmlFor="sarpras-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Nama Aset
                </label>
                <input
                  id="sarpras-name"
                  type="text"
                  list="sarpras-asset-suggestions"
                  required
                  maxLength={120}
                  value={formAssetName}
                  onChange={(e) => setFormAssetName(e.target.value)}
                  placeholder="Contoh: Meja Siswa, Kursi Guru, Papan Tulis..."
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
                <datalist id="sarpras-asset-suggestions">
                  {ASSET_NAME_SUGGESTIONS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="sarpras-qty" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Jumlah
                  </label>
                  <input
                    id="sarpras-qty"
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={formQuantity}
                    onChange={(e) => setFormQuantity(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Kondisi
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormCondition('Baik')}
                      className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                        formCondition === 'Baik'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Baik</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormCondition('Rusak')}
                      className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                        formCondition === 'Rusak'
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Rusak</span>
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="sarpras-notes" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Keterangan (Opsional)
                </label>
                <input
                  id="sarpras-notes"
                  type="text"
                  maxLength={200}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Contoh: Pengadaan BOS 2025 / perlu perbaikan kaki meja"
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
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
                  disabled={saving}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Aset'}</span>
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
