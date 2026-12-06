import * as XLSX from 'xlsx';
import {
  LIBRARY_BOOK_CATEGORIES,
  type LibraryCondition,
} from '../types';

export interface LibraryBookImportRow {
  bookCode: string;
  title: string;
  category: string;
  author: string;
  totalCopies: number;
  availableStock: number;
  condition: LibraryCondition;
}

export interface LibraryAssetImportRow {
  assetCode: string;
  assetName: string;
  quantity: number;
  condition: LibraryCondition;
  notes: string;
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

  // Strip common Indonesian/English quantity units
  s = s
    .replace(/\b(eksemplar|eks|buku|buah|unit|pcs|set|lembar|exp|bh)\b/gi, '')
    .trim();

  // Strip trailing decimal zeros like "10.00" or "10,00"
  s = s.replace(/([.,]0+)(?=\s*$)/, '').trim();

  // Handle thousand separators like "1.500" or "1,500"
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) {
    const compact = s.replace(/[.,]/g, '');
    const parsed = Number.parseInt(compact, 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  // Handle standard decimal like "10,5" or "10.5"
  const normalizedDec = s.replace(',', '.');
  if (/^-?\d+(\.\d+)?$/.test(normalizedDec)) {
    const num = Number(normalizedDec);
    return Number.isFinite(num) ? Math.round(num) : null;
  }

  // Fallback: extract first integer token (before any decimal dot/comma)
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

function normalizeConditionInput(raw: string): LibraryCondition {
  const lower = raw.trim().toLowerCase();
  if (!lower || lower === 'baik' || lower === 'bagus' || lower === 'layak') {
    return 'Baik';
  }
  if (lower.includes('berat') || lower === 'rusak berat') {
    return 'Rusak Berat';
  }
  if (lower.includes('ringan') || lower.includes('rusak') || lower.includes('sedang')) {
    return 'Rusak Ringan';
  }
  return 'Baik';
}

function normalizeCategoryInput(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!cleaned) return LIBRARY_BOOK_CATEGORIES[0];
  const matched = LIBRARY_BOOK_CATEGORIES.find(
    (c) => c.toLowerCase() === cleaned.toLowerCase()
  );
  return matched || cleaned;
}

function isSummaryOrExampleRow(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return true;
  return (
    /^contoh[:\s]/i.test(lower) ||
    lower === 'total' ||
    lower === 'jumlah' ||
    lower === 'jumlah total' ||
    lower === 'jumlah keseluruhan' ||
    lower === 'rekapitulasi' ||
    lower.startsWith('total:') ||
    lower.startsWith('jumlah:') ||
    lower.startsWith('total buku') ||
    lower.startsWith('total eksemplar') ||
    lower.startsWith('total keseluruhan') ||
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
    .replace(/[:*]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseLibraryBooksExcelBuffer(
  buffer: ArrayBuffer,
  fileName: string
): { rows: LibraryBookImportRow[]; sheetName: string } {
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
    let colCode = -1;
    let colTitle = -1;
    let colCategory = -1;
    let colAuthor = -1;
    let colTotal = -1;
    let colAvailable = -1;
    let colCondition = -1;

    const maxScan = Math.min(matrix.length, 25);
    for (let r = 0; r < maxScan; r++) {
      const row = matrix[r] || [];
      const normalizedCells = row.map(normalizeHeaderCell);

      let fCode = -1;
      let fTitle = -1;
      let fCategory = -1;
      let fAuthor = -1;
      let fTotal = -1;
      let fAvailable = -1;
      let fCondition = -1;

      normalizedCells.forEach((h, idx) => {
        if (!h) return;
        if (
          fCode === -1 &&
          (h === 'kode' ||
            h === 'kode buku' ||
            h === 'kd buku' ||
            h === 'no buku' ||
            h === 'nomor buku' ||
            h === 'book code' ||
            h === 'code')
        ) {
          fCode = idx;
          return;
        }
        if (
          fTitle === -1 &&
          (h === 'judul' ||
            h === 'judul buku' ||
            h === 'nama buku' ||
            h === 'title' ||
            h === 'book title' ||
            h.includes('judul buku'))
        ) {
          fTitle = idx;
          return;
        }
        if (
          fCategory === -1 &&
          (h === 'kategori' ||
            h === 'jenis' ||
            h === 'jenis buku' ||
            h === 'kategori buku' ||
            h === 'category')
        ) {
          fCategory = idx;
          return;
        }
        if (
          fAuthor === -1 &&
          (h === 'pengarang' ||
            h === 'penulis' ||
            h === 'penerbit' ||
            h === 'pengarang / penerbit' ||
            h === 'author')
        ) {
          fAuthor = idx;
          return;
        }
        if (
          fTotal === -1 &&
          (h === 'jumlah' ||
            h === 'jumlah total' ||
            h === 'jumlah buku' ||
            h === 'jumlah eksemplar' ||
            h === 'total' ||
            h === 'total buku' ||
            h === 'total eksemplar' ||
            h === 'jml' ||
            h === 'jml total' ||
            h === 'jml buku' ||
            h === 'banyak' ||
            h === 'banyaknya' ||
            h === 'qty' ||
            h === 'stok awal' ||
            h === 'eksemplar' ||
            h === 'stok total' ||
            h === 'total copies' ||
            h.includes('jumlah total') ||
            h.includes('total eksemplar'))
        ) {
          fTotal = idx;
          return;
        }
        if (
          fAvailable === -1 &&
          (h === 'stok' ||
            h === 'stok buku' ||
            h === 'stok tersedia' ||
            h === 'jumlah tersedia' ||
            h === 'jml tersedia' ||
            h === 'sisa stok' ||
            h === 'stok akhir' ||
            h === 'tersedia' ||
            h === 'sisa' ||
            h === 'available' ||
            h === 'available stock' ||
            h.includes('stok tersedia'))
        ) {
          fAvailable = idx;
          return;
        }
        if (
          fCondition === -1 &&
          (h === 'kondisi' || h === 'kondisi buku' || h === 'keadaan' || h === 'condition')
        ) {
          fCondition = idx;
        }
      });

      if (fTitle !== -1) {
        headerRowIdx = r;
        colCode = fCode;
        colTitle = fTitle;
        colCategory = fCategory;
        colAuthor = fAuthor;
        colTotal = fTotal;
        colAvailable = fAvailable;
        colCondition = fCondition;
        break;
      }
    }

    if (headerRowIdx === -1 || colTitle === -1) {
      continue;
    }

    const parsedRows: LibraryBookImportRow[] = [];
    const usedCodes = new Set<string>();
    let autoSeq = 1;

    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const title = getFormattedOrRawCellString(sheet, r, colTitle, row[colTitle])
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 200);

      if (!title || isSummaryOrExampleRow(title)) continue;

      const rawCode =
        colCode !== -1
          ? getFormattedOrRawCellString(sheet, r, colCode, row[colCode])
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 40)
          : '';

      let bookCode = rawCode;
      if (!bookCode) {
        while (usedCodes.has(`bk-${String(autoSeq).padStart(3, '0')}`)) {
          autoSeq++;
        }
        bookCode = `BK-${String(autoSeq).padStart(3, '0')}`;
        autoSeq++;
      }
      usedCodes.add(bookCode.toLowerCase());

      const rawCategory =
        colCategory !== -1
          ? getFormattedOrRawCellString(sheet, r, colCategory, row[colCategory])
          : '';
      const rawAuthor =
        colAuthor !== -1
          ? getFormattedOrRawCellString(sheet, r, colAuthor, row[colAuthor])
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 120)
          : '';
      const rawCondition =
        colCondition !== -1
          ? getFormattedOrRawCellString(sheet, r, colCondition, row[colCondition])
          : '';

      const parsedTotalRaw =
        colTotal !== -1 ? parseNumericCell(row[colTotal], sheet, r, colTotal) : null;
      const parsedAvailRaw =
        colAvailable !== -1
          ? parseNumericCell(row[colAvailable], sheet, r, colAvailable)
          : null;

      let totalCopies = 1;
      if (parsedTotalRaw !== null && parsedTotalRaw >= 1) {
        totalCopies = Math.min(10000, parsedTotalRaw);
      } else if (parsedAvailRaw !== null && parsedAvailRaw >= 1) {
        totalCopies = Math.min(10000, parsedAvailRaw);
      }

      const availableStock =
        parsedAvailRaw !== null
          ? Math.max(0, Math.min(totalCopies, parsedAvailRaw))
          : totalCopies;

      parsedRows.push({
        bookCode,
        title,
        category: normalizeCategoryInput(rawCategory),
        author: rawAuthor || '-',
        totalCopies,
        availableStock,
        condition: normalizeConditionInput(rawCondition),
      });
    }

    if (parsedRows.length > 0) {
      return { rows: parsedRows, sheetName };
    }
  }

  throw new Error(
    'Kolom "Judul Buku" tidak ditemukan atau tidak ada baris data buku yang valid pada file Excel/CSV. Gunakan tombol "Template Excel" agar format kolom sesuai.'
  );
}

export function parseLibraryAssetsExcelBuffer(
  buffer: ArrayBuffer,
  fileName: string
): { rows: LibraryAssetImportRow[]; sheetName: string } {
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
    let colCode = -1;
    let colName = -1;
    let colQuantity = -1;
    let colCondition = -1;
    let colNotes = -1;

    const maxScan = Math.min(matrix.length, 25);
    for (let r = 0; r < maxScan; r++) {
      const row = matrix[r] || [];
      const normalizedCells = row.map(normalizeHeaderCell);

      let fCode = -1;
      let fName = -1;
      let fQuantity = -1;
      let fCondition = -1;
      let fNotes = -1;

      normalizedCells.forEach((h, idx) => {
        if (!h) return;
        if (
          fCode === -1 &&
          (h === 'kode' ||
            h === 'kode aset' ||
            h === 'kode barang' ||
            h === 'kd aset' ||
            h === 'no aset' ||
            h === 'asset code' ||
            h === 'code')
        ) {
          fCode = idx;
          return;
        }
        if (
          fName === -1 &&
          (h === 'nama barang' ||
            h === 'nama aset' ||
            h === 'barang' ||
            h === 'aset' ||
            h === 'inventaris' ||
            h === 'asset name' ||
            h.includes('nama barang') ||
            h.includes('nama aset'))
        ) {
          fName = idx;
          return;
        }
        if (
          fQuantity === -1 &&
          (h === 'jumlah' ||
            h === 'jumlah barang' ||
            h === 'jumlah aset' ||
            h === 'jml' ||
            h === 'total' ||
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
          (h === 'kondisi' || h === 'kondisi barang' || h === 'keadaan' || h === 'condition')
        ) {
          fCondition = idx;
          return;
        }
        if (
          fNotes === -1 &&
          (h === 'keterangan' || h === 'catatan' || h === 'notes' || h === 'note')
        ) {
          fNotes = idx;
        }
      });

      if (fName !== -1) {
        headerRowIdx = r;
        colCode = fCode;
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

    const parsedRows: LibraryAssetImportRow[] = [];
    const usedCodes = new Set<string>();
    let autoSeq = 1;

    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const assetName = getFormattedOrRawCellString(sheet, r, colName, row[colName])
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);

      if (!assetName || isSummaryOrExampleRow(assetName)) continue;

      const rawCode =
        colCode !== -1
          ? getFormattedOrRawCellString(sheet, r, colCode, row[colCode])
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 40)
          : '';

      let assetCode = rawCode;
      if (!assetCode) {
        while (usedCodes.has(`ast-${String(autoSeq).padStart(3, '0')}`)) {
          autoSeq++;
        }
        assetCode = `AST-${String(autoSeq).padStart(3, '0')}`;
        autoSeq++;
      }
      usedCodes.add(assetCode.toLowerCase());

      const parsedQtyRaw =
        colQuantity !== -1
          ? parseNumericCell(row[colQuantity], sheet, r, colQuantity)
          : null;
      const quantity =
        parsedQtyRaw !== null && parsedQtyRaw >= 1 ? Math.min(10000, parsedQtyRaw) : 1;

      const rawCondition =
        colCondition !== -1
          ? getFormattedOrRawCellString(sheet, r, colCondition, row[colCondition])
          : '';
      const rawNotes =
        colNotes !== -1
          ? getFormattedOrRawCellString(sheet, r, colNotes, row[colNotes])
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 250)
          : '';

      parsedRows.push({
        assetCode,
        assetName,
        quantity,
        condition: normalizeConditionInput(rawCondition),
        notes: rawNotes,
      });
    }

    if (parsedRows.length > 0) {
      return { rows: parsedRows, sheetName };
    }
  }

  throw new Error(
    'Kolom "Nama Barang" tidak ditemukan atau tidak ada baris data aset yang valid pada file Excel/CSV. Gunakan tombol "Template Excel" agar format kolom sesuai.'
  );
}
