import * as XLSX from 'xlsx';
import type { SarprasCondition, SarprasRoom } from '../types';

export interface SarprasImportRow {
  room: SarprasRoom;
  assetName: string;
  quantity: number;
  condition: SarprasCondition;
  notes: string;
}

export interface SarprasExcelParseResult {
  rows: SarprasImportRow[];
  sheetName: string;
  skippedInvalidRoomCount: number;
  skippedLockedRoomCount: number;
}

function cellToCleanString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '';
    if (Number.isInteger(val)) {
      return val.toLocaleString('fullwide', { useGrouping: false });
    }
    return String(val).trim();
  }
  return String(val).trim();
}

function getFormattedOrRawCellString(
  sheet: XLSX.WorkSheet,
  rowIdx: number,
  colIdx: number,
  rawVal: unknown
): string {
  if (colIdx < 0) return '';
  const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
  const cell = sheet[addr];
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    return cellToCleanString(rawVal);
  }
  if (cell && typeof cell.w === 'string') {
    const w = cell.w.trim();
    if (w && w !== '###' && !/[eE][+-]?\d+/.test(w)) {
      return w;
    }
  }
  return cellToCleanString(rawVal);
}

function parseNumericString(rawStr: string): number | null {
  let s = rawStr.trim();
  if (!s || s === '-' || s === '###') return null;

  s = s
    .replace(/\b(unit|buah|pcs|set|lembar|bh|item|eksemplar)\b/gi, '')
    .trim();
  s = s.replace(/([.,]0+)(?=\s*$)/, '').trim();

  if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) {
    const compact = s.replace(/[.,]/g, '');
    const parsed = Number.parseInt(compact, 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const normalizedDec = s.replace(',', '.');
  if (/^-?\d+(\.\d+)?$/.test(normalizedDec)) {
    const num = Number(normalizedDec);
    return Number.isFinite(num) ? Math.round(num) : null;
  }

  const firstToken = s.match(/-?\d+/);
  if (!firstToken) return null;
  const parsed = Number.parseInt(firstToken[0], 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseNumericCell(
  rawVal: unknown,
  sheet: XLSX.WorkSheet,
  rowIdx: number,
  colIdx: number
): number | null {
  if (colIdx < 0) return null;
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    return Math.round(rawVal);
  }
  const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
  const cell = sheet[addr];
  if (cell && cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    return Math.round(cell.v);
  }
  const strFromRaw = cellToCleanString(rawVal);
  if (strFromRaw) {
    const parsedRaw = parseNumericString(strFromRaw);
    if (parsedRaw !== null) return parsedRaw;
  }
  if (cell && typeof cell.w === 'string') {
    return parseNumericString(cell.w);
  }
  return null;
}

function readWorkbookWithCsvSupport(buffer: ArrayBuffer, fileName: string): XLSX.WorkBook {
  try {
    const lowerName = fileName.toLowerCase();
    if (lowerName.endsWith('.csv')) {
      const text = new TextDecoder('utf-8').decode(buffer);
      const firstLine = text.split(/\r?\n/)[0] || '';
      const semiCount = (firstLine.match(/;/g) || []).length;
      const commaCount = (firstLine.match(/,/g) || []).length;
      const fsSep = semiCount > commaCount ? ';' : ',';
      return XLSX.read(text, { type: 'string', FS: fsSep });
    }
    return XLSX.read(buffer, { type: 'array' });
  } catch {
    throw new Error(`File "${fileName}" tidak dapat dibaca sebagai file Excel (.xlsx/.xls/.csv).`);
  }
}

function normalizeConditionInput(raw: string): SarprasCondition {
  const lower = raw.trim().toLowerCase();
  if (!lower || lower === 'baik' || lower === 'bagus' || lower === 'layak' || lower === 'b') {
    return 'Baik';
  }
  if (
    lower.includes('rusak') ||
    lower === 'r' ||
    lower === 'rb' ||
    lower === 'rr' ||
    lower.includes('kurang baik') ||
    lower.includes('tidak baik') ||
    lower.includes('berat') ||
    lower.includes('ringan')
  ) {
    return 'Rusak';
  }
  return 'Baik';
}

function normalizeRoomKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function resolveAllowedRoom(
  rawRoom: string,
  allowedRooms: SarprasRoom[]
): SarprasRoom | null {
  const cleaned = rawRoom.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

  const exact = allowedRooms.find((r) => r.toLowerCase() === cleaned.toLowerCase());
  if (exact) return exact;

  const compactTarget = normalizeRoomKey(cleaned);
  const compactMatch = allowedRooms.find(
    (r) => normalizeRoomKey(r) === compactTarget
  );
  if (compactMatch) return compactMatch;

  // Match shorthand like "1A" or "1 A" -> "Kelas 1 A"
  const withKelasPrefix = cleaned.toLowerCase().startsWith('kelas')
    ? compactTarget
    : `kelas${compactTarget}`;
  const kelasMatch = allowedRooms.find(
    (r) => normalizeRoomKey(r) === withKelasPrefix
  );
  return kelasMatch || null;
}

function isSummaryOrMetaRow(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return true;
  return (
    /^contoh[:\s]/i.test(lower) ||
    lower === 'total' ||
    lower === 'jumlah' ||
    lower === 'jumlah total' ||
    lower === 'rekapitulasi' ||
    lower.startsWith('total:') ||
    lower.startsWith('jumlah:') ||
    lower.startsWith('total seluruh') ||
    lower.startsWith('rekap ') ||
    lower.startsWith('mengetahui') ||
    lower.startsWith('catatan:') ||
    lower.startsWith('petunjuk:')
  );
}

function normalizeHeaderCell(val: unknown): string {
  return cellToCleanString(val)
    .toLowerCase()
    .replace(/[\r\n]+/g, ' ')
    .replace(/\([^)]*\)/g, '')
    .replace(/[:*]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseSarprasExcelBuffer(params: {
  buffer: ArrayBuffer;
  fileName: string;
  fallbackRoom: SarprasRoom;
  allowedRooms: SarprasRoom[];
  isClassLocked: boolean;
}): SarprasExcelParseResult {
  const { buffer, fileName, fallbackRoom, allowedRooms, isClassLocked } = params;
  const workbook = readWorkbookWithCsvSupport(buffer, fileName);

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: true,
    });
    if (matrix.length === 0) continue;

    let headerRowIdx = -1;
    let colRoom = -1;
    let colName = -1;
    let colQuantity = -1;
    let colCondition = -1;
    let colNotes = -1;

    const maxScan = Math.min(matrix.length, 25);
    for (let r = 0; r < maxScan; r++) {
      const row = matrix[r] || [];
      const normalizedCells = row.map(normalizeHeaderCell);

      let fRoom = -1;
      let fName = -1;
      let fQuantity = -1;
      let fCondition = -1;
      let fNotes = -1;

      normalizedCells.forEach((h, idx) => {
        if (!h) return;
        if (
          fRoom === -1 &&
          (h === 'ruang' ||
            h === 'ruangan' ||
            h === 'kelas' ||
            h === 'ruang / kelas' ||
            h === 'ruang/kelas' ||
            h === 'lokasi' ||
            h === 'room' ||
            h === 'class')
        ) {
          fRoom = idx;
          return;
        }
        if (
          fName === -1 &&
          (h === 'nama aset' ||
            h === 'nama barang' ||
            h === 'aset' ||
            h === 'barang' ||
            h === 'inventaris' ||
            h === 'nama sarana' ||
            h === 'sarana' ||
            h === 'asset name' ||
            h.includes('nama aset') ||
            h.includes('nama barang'))
        ) {
          fName = idx;
          return;
        }
        if (
          fQuantity === -1 &&
          (h === 'jumlah' ||
            h === 'jml' ||
            h === 'jumlah unit' ||
            h === 'total unit' ||
            h === 'unit' ||
            h === 'qty' ||
            h === 'banyak' ||
            h === 'banyaknya' ||
            h === 'quantity')
        ) {
          fQuantity = idx;
          return;
        }
        if (
          fCondition === -1 &&
          (h === 'kondisi' ||
            h === 'kondisi aset' ||
            h === 'kondisi barang' ||
            h === 'keadaan' ||
            h === 'condition')
        ) {
          fCondition = idx;
          return;
        }
        if (
          fNotes === -1 &&
          (h === 'keterangan' || h === 'ket' || h === 'catatan' || h === 'notes' || h === 'note')
        ) {
          fNotes = idx;
        }
      });

      if (fName !== -1) {
        headerRowIdx = r;
        colRoom = fRoom;
        colName = fName;
        colQuantity = fQuantity;
        colCondition = fCondition;
        colNotes = fNotes;
        break;
      }
    }

    if (headerRowIdx === -1 || colName === -1) {
      continue;
    }

    const parsedRows: SarprasImportRow[] = [];
    let skippedInvalidRoomCount = 0;
    let skippedLockedRoomCount = 0;

    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const assetName = getFormattedOrRawCellString(sheet, r, colName, row[colName])
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);

      if (!assetName || isSummaryOrMetaRow(assetName)) continue;

      const rawRoom =
        colRoom !== -1
          ? getFormattedOrRawCellString(sheet, r, colRoom, row[colRoom])
              .replace(/\s+/g, ' ')
              .trim()
          : '';

      let targetRoom: SarprasRoom = fallbackRoom;
      if (rawRoom && rawRoom !== '-') {
        const matched = resolveAllowedRoom(rawRoom, allowedRooms);
        if (!matched) {
          if (isClassLocked) {
            skippedLockedRoomCount++;
          } else {
            skippedInvalidRoomCount++;
          }
          continue;
        }
        targetRoom = matched;
      }

      const parsedQtyRaw =
        colQuantity !== -1
          ? parseNumericCell(row[colQuantity], sheet, r, colQuantity)
          : null;
      const quantity =
        parsedQtyRaw !== null && parsedQtyRaw >= 1 ? Math.min(100000, parsedQtyRaw) : 1;

      const rawCondition =
        colCondition !== -1
          ? getFormattedOrRawCellString(sheet, r, colCondition, row[colCondition])
          : '';

      const rawNotes =
        colNotes !== -1
          ? getFormattedOrRawCellString(sheet, r, colNotes, row[colNotes])
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 200)
          : '';

      parsedRows.push({
        room: targetRoom,
        assetName,
        quantity,
        condition: normalizeConditionInput(rawCondition),
        notes: rawNotes === '-' ? '' : rawNotes,
      });
    }

    if (parsedRows.length > 0) {
      return {
        rows: parsedRows,
        sheetName,
        skippedInvalidRoomCount,
        skippedLockedRoomCount,
      };
    }

    if (skippedLockedRoomCount > 0) {
      throw new Error(
        `Semua baris pada file (${skippedLockedRoomCount} baris) ditujukan untuk kelas/ruang lain. Akun Anda hanya dapat mengimpor data untuk ${fallbackRoom}.`
      );
    }

    if (skippedInvalidRoomCount > 0) {
      throw new Error(
        `Tidak ada baris dengan nama Ruang / Kelas yang valid (${skippedInvalidRoomCount} baris dilewati). Periksa kembali kolom "Ruang / Kelas" sesuai daftar pada Format Excel.`
      );
    }
  }

  throw new Error(
    'Kolom "Nama Aset" tidak ditemukan atau tidak ada baris data Sarpras yang valid pada file Excel/CSV. Gunakan tombol "Download Format Excel" agar format kolom sesuai.'
  );
}
