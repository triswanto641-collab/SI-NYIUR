import * as XLSX from 'xlsx';
import type { RaporEkskulItem, Student } from '../types';

export interface RaporGradeImportIssue {
  rowNumber: number;
  name: string;
  reason: string;
}

export interface RaporGradeImportRow {
  rowNumber: number;
  name: string;
  nis: string;
  nisn: string;
  score: number | null;
  rawScoreText: string;
  scoreInvalid: boolean;
  description: string;
}

export interface RaporKelengkapanImportRow {
  name: string;
  nis: string;
  nisn: string;
  sick: number | null;
  permission: number | null;
  absent: number | null;
  extracurriculars: RaporEkskulItem[];
  hasExtracurricularCols: boolean;
  homeroomNote: string | null;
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
    if (w && !/^#+$/.test(w) && !/[eE][+-]?\d+/.test(w)) {
      return w;
    }
  }
  if (cell && cell.v !== undefined && cell.v !== null) {
    return cellToCleanString(cell.v);
  }
  return cellToCleanString(rawVal);
}

function getNumericCellScore(
  sheet: XLSX.WorkSheet,
  rowIdx: number,
  colIdx: number,
  rawVal: unknown
): { score: number | null; rawText: string; invalid: boolean } {
  if (colIdx < 0) return { score: null, rawText: '', invalid: false };
  const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
  const cell = sheet[addr];
  const formattedW = cell && typeof cell.w === 'string' ? cell.w.trim() : '';

  // Direct numeric value from sheet_to_json(raw: true) or cell.v
  const numericCandidate =
    typeof rawVal === 'number' && Number.isFinite(rawVal)
      ? rawVal
      : cell && cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)
      ? cell.v
      : null;

  if (numericCandidate !== null) {
    let val = numericCandidate;
    // Handle percentage-formatted cells like "85%" stored as 0.85
    if (formattedW.endsWith('%') && val >= 0 && val <= 1) {
      val = val * 100;
    }
    if (val < 0 || val > 100) {
      return {
        score: null,
        rawText: formattedW || String(numericCandidate),
        invalid: true,
      };
    }
    return {
      score: Math.round(val * 100) / 100,
      rawText: formattedW || String(numericCandidate),
      invalid: false,
    };
  }

  // Excel formula / error cells
  if (cell && cell.t === 'e') {
    return {
      score: null,
      rawText: formattedW || String(cell.v ?? '#ERROR'),
      invalid: true,
    };
  }

  const rawText = formattedW || cellToCleanString(cell?.v ?? rawVal);
  const trimmed = rawText.trim();
  if (!trimmed || /^[-—–]+$/.test(trimmed)) {
    return { score: null, rawText: trimmed, invalid: false };
  }

  if (/^#(DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!|SPILL!|CALC!)/i.test(trimmed)) {
    return { score: null, rawText: trimmed, invalid: true };
  }

  const parsed = parseScoreStrict(trimmed);
  if (parsed === null) {
    return { score: null, rawText: trimmed, invalid: true };
  }
  return { score: parsed, rawText: trimmed, invalid: false };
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

function parseScoreStrict(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || /^[-—–]+$/.test(trimmed)) return null;
  if (/^#(DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!|SPILL!|CALC!)/i.test(trimmed)) {
    return null;
  }
  // Remove trailing percent sign if present
  const withoutPct = trimmed.replace(/%$/, '').trim();
  // Match a clean number like "85", "85.5", "85,50", or single number in "Nilai: 85"
  const normalized = withoutPct.replace(/,/g, '.');
  const directMatch = /^-?\d+(?:\.\d+)?$/.exec(normalized);
  let num: number | null = null;
  if (directMatch) {
    num = Number(directMatch[0]);
  } else {
    const embeddedMatch = /(?:^|[^\d.])(-?\d+(?:\.\d+)?)(?:\s*$)/.exec(normalized);
    if (embeddedMatch) {
      num = Number(embeddedMatch[1]);
    }
  }
  if (num === null || !Number.isFinite(num) || num < 0 || num > 100) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

function parseScoreOrNull(raw: string): number | null {
  return parseScoreStrict(raw);
}

function parseIntRangeOrNull(raw: string, max: number): number | null {
  const cleaned = raw.replace(/[^0-9-]/g, '').trim();
  if (!cleaned) return null;
  const num = Number.parseInt(cleaned, 10);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(max, num));
}

function isIgnorableFooterOrExample(name: string): boolean {
  const lower = name.trim().toLowerCase();
  if (!lower) return true;
  return (
    /^contoh[:\s]/i.test(lower) ||
    lower === 'total' ||
    lower === 'rata-rata' ||
    lower.startsWith('rata-rata ') ||
    lower.startsWith('jumlah ') ||
    lower.startsWith('mengetahui') ||
    lower.startsWith('wali kelas') ||
    lower.startsWith('catatan:')
  );
}

export function downloadRaporGradesTemplateExcel(params: {
  schoolName: string;
  className: string;
  subjectName: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  kkm: number;
  students: Student[];
  draftsByStudent: Record<string, { score: string; description: string }>;
}): string {
  const {
    schoolName,
    className,
    subjectName,
    academicYear,
    semester,
    kkm,
    students,
    draftsByStudent,
  } = params;

  const sheetRows: Array<Array<string | number>> = [
    ['FORMAT IMPOR NILAI RAPORKU — KURIKULUM MERDEKA'],
    [
      `Sekolah: ${schoolName}`,
      '',
      `Kelas: ${className}`,
      '',
      `Mapel: ${subjectName}`,
      `TA ${academicYear} (${semester}) · KKM: ${kkm}`,
    ],
    [],
    ['No', 'Nama Siswa', 'NISN', 'NIS', 'Nilai Rapor', 'Deskripsi Capaian Kompetensi'],
  ];

  students.forEach((stu, idx) => {
    const draft = draftsByStudent[stu.id];
    const parsedScore = draft?.score !== undefined ? parseScoreOrNull(draft.score) : null;
    sheetRows.push([
      idx + 1,
      stu.name,
      stu.nisn || '-',
      stu.nis || '-',
      parsedScore !== null ? parsedScore : '',
      draft?.description || '',
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 32 },
    { wch: 15 },
    { wch: 14 },
    { wch: 14 },
    { wch: 58 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Format Nilai');
  const safeClass = className.replace(/[^\w-]+/g, '_');
  const safeSubject = subjectName.replace(/[^\w-]+/g, '_').slice(0, 30);
  const filename = `Format_Nilai_${safeClass}_${safeSubject}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function parseRaporGradesExcelBuffer(
  buffer: ArrayBuffer,
  fileName: string
): { rows: RaporGradeImportRow[]; sheetName: string } {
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
    let colName = -1;
    let colNisn = -1;
    let colNis = -1;
    let colScore = -1;
    let colDescription = -1;

    const maxScan = Math.min(matrix.length, 25);
    for (let r = 0; r < maxScan; r++) {
      const row = matrix[r] || [];
      const normalizedCells = row.map((c) =>
        cellToCleanString(c)
          .toLowerCase()
          .replace(/[\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      );

      let fName = -1;
      let fNisn = -1;
      let fNis = -1;
      let fScore = -1;
      let fDesc = -1;

      normalizedCells.forEach((h, idx) => {
        if (!h) return;
        if (
          fName === -1 &&
          (h === 'nama' ||
            h === 'nama siswa' ||
            h === 'nama murid' ||
            h === 'nama peserta didik' ||
            h === 'nama lengkap' ||
            h.includes('nama siswa') ||
            h.includes('nama murid') ||
            h.includes('nama peserta'))
        ) {
          fName = idx;
          return;
        }
        if (fNisn === -1 && (h === 'nisn' || h.includes('nisn'))) {
          fNisn = idx;
          return;
        }
        if (fNis === -1 && (h === 'nis' || h === 'no induk' || h === 'nomor induk')) {
          fNis = idx;
          return;
        }
        if (
          fScore === -1 &&
          (h === 'nilai' ||
            h === 'nilai rapor' ||
            h === 'nilai akhir' ||
            h === 'na' ||
            h === 'skor' ||
            h === 'angka' ||
            h.includes('nilai rapor') ||
            h.includes('nilai akhir') ||
            (h.includes('nilai') &&
              !h.includes('kkm') &&
              !h.includes('deskripsi') &&
              !h.includes('predikat')))
        ) {
          fScore = idx;
          return;
        }
        if (
          fDesc === -1 &&
          (h.includes('deskripsi') ||
            h.includes('capaian kompetensi') ||
            h === 'capaian' ||
            h === 'keterangan')
        ) {
          fDesc = idx;
        }
      });

      if (fName !== -1 && (fScore !== -1 || fDesc !== -1)) {
        headerRowIdx = r;
        colName = fName;
        colNisn = fNisn;
        colNis = fNis;
        colScore = fScore;
        colDescription = fDesc;
        break;
      }
    }

    if (headerRowIdx === -1 || colName === -1) {
      continue;
    }

    const parsedRows: RaporGradeImportRow[] = [];
    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const name = getFormattedOrRawCellString(sheet, r, colName, row[colName])
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      if (!name || isIgnorableFooterOrExample(name)) continue;

      const nisn =
        colNisn !== -1
          ? getFormattedOrRawCellString(sheet, r, colNisn, row[colNisn]).slice(0, 30)
          : '';
      const nis =
        colNis !== -1
          ? getFormattedOrRawCellString(sheet, r, colNis, row[colNis]).slice(0, 30)
          : '';
      const scoreResult = getNumericCellScore(sheet, r, colScore, row[colScore]);
      const rawDesc =
        colDescription !== -1
          ? getFormattedOrRawCellString(sheet, r, colDescription, row[colDescription])
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 2000)
          : '';
      const description = rawDesc === '-' ? '' : rawDesc;

      parsedRows.push({
        rowNumber: r + 1,
        name,
        nis,
        nisn,
        score: scoreResult.score,
        rawScoreText: scoreResult.rawText,
        scoreInvalid: scoreResult.invalid,
        description,
      });
    }

    if (parsedRows.length > 0) {
      return { rows: parsedRows, sheetName };
    }
  }

  throw new Error(
    'Kolom "Nama Siswa" dan "Nilai Rapor" tidak ditemukan pada file Excel/CSV. Gunakan tombol "Download Format Nilai" agar susunan kolom sesuai.'
  );
}

export function downloadRaporKelengkapanTemplateExcel(params: {
  schoolName: string;
  className: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  students: Student[];
  draftsByStudent: Record<
    string,
    {
      sick: string;
      permission: string;
      absent: string;
      extracurriculars: RaporEkskulItem[];
      homeroomNote: string;
    }
  >;
}): string {
  const { schoolName, className, academicYear, semester, students, draftsByStudent } = params;

  const headers = [
    'No',
    'Nama Siswa',
    'NISN',
    'NIS',
    'Sakit',
    'Izin',
    'Tanpa Keterangan',
    'Ekskul 1',
    'Predikat 1',
    'Keterangan 1',
    'Ekskul 2',
    'Predikat 2',
    'Keterangan 2',
    'Ekskul 3',
    'Predikat 3',
    'Keterangan 3',
    'Ekskul 4',
    'Predikat 4',
    'Keterangan 4',
    'Ekskul 5',
    'Predikat 5',
    'Keterangan 5',
    'Catatan Wali Kelas',
  ];

  const rows: Array<Array<string | number>> = [
    ['FORMAT KELENGKAPAN RAPORKU (KEHADIRAN, EKSTRAKURIKULER MAKS. 5, CATATAN WALI KELAS)'],
    [`Sekolah: ${schoolName}`, '', `Kelas: ${className}`, '', `TA ${academicYear} (${semester})`],
    [],
    headers,
  ];

  students.forEach((stu, idx) => {
    const d = draftsByStudent[stu.id];
    const ekskul = d?.extracurriculars || [];
    const ekskulCols: string[] = [];
    for (let i = 0; i < 5; i++) {
      const item = ekskul[i];
      ekskulCols.push(item?.name || '', item?.grade || '', item?.description || '');
    }
    rows.push([
      idx + 1,
      stu.name,
      stu.nisn || '-',
      stu.nis || '-',
      d ? Number(d.sick || 0) : 0,
      d ? Number(d.permission || 0) : 0,
      d ? Number(d.absent || 0) : 0,
      ...ekskulCols,
      d?.homeroomNote || '',
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 30 },
    { wch: 15 },
    { wch: 13 },
    { wch: 8 },
    { wch: 8 },
    { wch: 16 },
    { wch: 18 },
    { wch: 13 },
    { wch: 28 },
    { wch: 18 },
    { wch: 13 },
    { wch: 28 },
    { wch: 18 },
    { wch: 13 },
    { wch: 28 },
    { wch: 18 },
    { wch: 13 },
    { wch: 28 },
    { wch: 18 },
    { wch: 13 },
    { wch: 28 },
    { wch: 44 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Kelengkapan Rapor');
  const safeClass = className.replace(/[^\w-]+/g, '_');
  const filename = `Format_Kelengkapan_Rapor_${safeClass}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function parseRaporKelengkapanExcelBuffer(
  buffer: ArrayBuffer,
  fileName: string
): { rows: RaporKelengkapanImportRow[]; sheetName: string } {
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
    let colName = -1;
    let colNisn = -1;
    let colNis = -1;
    let colSick = -1;
    let colPermission = -1;
    let colAbsent = -1;
    let colNote = -1;
    const colEkskulSlots: Array<{ name: number; grade: number; desc: number }> = [1, 2, 3, 4, 5].map(
      () => ({ name: -1, grade: -1, desc: -1 })
    );

    const maxScan = Math.min(matrix.length, 25);
    for (let r = 0; r < maxScan; r++) {
      const row = matrix[r] || [];
      const normalizedCells = row.map((c) =>
        cellToCleanString(c)
          .toLowerCase()
          .replace(/[\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      );

      let fName = -1;
      let fNisn = -1;
      let fNis = -1;
      let fSick = -1;
      let fPermission = -1;
      let fAbsent = -1;
      let fNote = -1;
      const fSlots = [1, 2, 3, 4, 5].map(() => ({ name: -1, grade: -1, desc: -1 }));

      normalizedCells.forEach((h, idx) => {
        if (!h) return;
        if (
          fName === -1 &&
          (h === 'nama' || h === 'nama siswa' || h === 'nama peserta didik' || h.includes('nama siswa'))
        ) {
          fName = idx;
          return;
        }
        if (fNisn === -1 && (h === 'nisn' || h.includes('nisn'))) {
          fNisn = idx;
          return;
        }
        if (fNis === -1 && (h === 'nis' || h === 'no induk' || h === 'nomor induk')) {
          fNis = idx;
          return;
        }
        if (fSick === -1 && (h === 'sakit' || h === 's')) {
          fSick = idx;
          return;
        }
        if (fPermission === -1 && (h === 'izin' || h === 'i')) {
          fPermission = idx;
          return;
        }
        if (
          fAbsent === -1 &&
          (h === 'tanpa keterangan' || h === 'alpa' || h === 'alpha' || h === 'a')
        ) {
          fAbsent = idx;
          return;
        }
        if (fNote === -1 && (h.includes('catatan') || h.includes('wali kelas'))) {
          fNote = idx;
          return;
        }
        for (let slot = 1; slot <= 5; slot++) {
          if (h === `ekskul ${slot}` || h === `ekstrakurikuler ${slot}` || h === `nama ekskul ${slot}`) {
            fSlots[slot - 1].name = idx;
            return;
          }
          if (h === `predikat ${slot}` || h === `nilai ekskul ${slot}` || h === `nilai ${slot}`) {
            fSlots[slot - 1].grade = idx;
            return;
          }
          if (h === `keterangan ${slot}` || h === `ket ${slot}` || h === `deskripsi ekskul ${slot}`) {
            fSlots[slot - 1].desc = idx;
            return;
          }
        }
      });

      const hasSupplementCols =
        fSick !== -1 ||
        fPermission !== -1 ||
        fAbsent !== -1 ||
        fNote !== -1 ||
        fSlots.some((s) => s.name !== -1);

      if (fName !== -1 && hasSupplementCols) {
        headerRowIdx = r;
        colName = fName;
        colNisn = fNisn;
        colNis = fNis;
        colSick = fSick;
        colPermission = fPermission;
        colAbsent = fAbsent;
        colNote = fNote;
        for (let i = 0; i < 5; i++) {
          colEkskulSlots[i] = fSlots[i];
        }
        break;
      }
    }

    if (headerRowIdx === -1 || colName === -1) {
      continue;
    }

    const hasExtracurricularCols = colEkskulSlots.some((s) => s.name !== -1);
    const parsedRows: RaporKelengkapanImportRow[] = [];

    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const name = getFormattedOrRawCellString(sheet, r, colName, row[colName])
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      if (!name || isIgnorableFooterOrExample(name)) continue;

      const nisn =
        colNisn !== -1
          ? getFormattedOrRawCellString(sheet, r, colNisn, row[colNisn]).slice(0, 30)
          : '';
      const nis =
        colNis !== -1
          ? getFormattedOrRawCellString(sheet, r, colNis, row[colNis]).slice(0, 30)
          : '';

      const sick =
        colSick !== -1
          ? parseIntRangeOrNull(getFormattedOrRawCellString(sheet, r, colSick, row[colSick]), 365)
          : null;
      const permission =
        colPermission !== -1
          ? parseIntRangeOrNull(
              getFormattedOrRawCellString(sheet, r, colPermission, row[colPermission]),
              365
            )
          : null;
      const absent =
        colAbsent !== -1
          ? parseIntRangeOrNull(getFormattedOrRawCellString(sheet, r, colAbsent, row[colAbsent]), 365)
          : null;

      const extracurriculars: RaporEkskulItem[] = [];
      for (let i = 0; i < 5; i++) {
        const slot = colEkskulSlots[i];
        if (slot.name === -1) continue;
        const exName = getFormattedOrRawCellString(sheet, r, slot.name, row[slot.name])
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 80);
        if (!exName) continue;
        const exGrade =
          slot.grade !== -1
            ? getFormattedOrRawCellString(sheet, r, slot.grade, row[slot.grade])
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 40)
            : '';
        const exDesc =
          slot.desc !== -1
            ? getFormattedOrRawCellString(sheet, r, slot.desc, row[slot.desc])
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 300)
            : '';
        extracurriculars.push({
          name: exName,
          grade: exGrade || 'Baik',
          description: exDesc,
        });
      }

      const homeroomNote =
        colNote !== -1
          ? getFormattedOrRawCellString(sheet, r, colNote, row[colNote])
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 1500)
          : null;

      parsedRows.push({
        name,
        nis,
        nisn,
        sick,
        permission,
        absent,
        extracurriculars,
        hasExtracurricularCols,
        homeroomNote,
      });
    }

    if (parsedRows.length > 0) {
      return { rows: parsedRows, sheetName };
    }
  }

  throw new Error(
    'Format kolom Kelengkapan Rapor tidak ditemukan pada file Excel/CSV. Gunakan tombol "Unduh Format Excel" agar kolom sesuai.'
  );
}

// ==================== FISIK (TINGGI & BERAT BADAN) ====================

export interface RaporFisikImportRow {
  name: string;
  nis: string;
  nisn: string;
  heightCm: string | null;
  weightKg: string | null;
}

function cleanMeasurementText(raw: string): string | null {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed || /^[-—–]+$/.test(trimmed)) return null;
  const cleaned = trimmed.replace(/\s*(cm|kg)\s*$/i, '').replace(/,/g, '.').trim();
  return cleaned.slice(0, 20);
}

export function downloadRaporFisikTemplateExcel(params: {
  schoolName: string;
  className: string;
  academicYear: string;
  semester: string;
  students: Student[];
  draftsByStudent: Record<string, { heightCm: string; weightKg: string }>;
}): string {
  const { schoolName, className, academicYear, semester, students, draftsByStudent } = params;
  const rows: Array<Array<string | number>> = [
    ['FORMAT DATA TINGGI DAN BERAT BADAN SISWA'],
    [`Sekolah: ${schoolName}`, '', `Kelas: ${className}`, '', `TA ${academicYear} (${semester})`],
    [],
    ['No', 'Nama Siswa', 'NISN', 'NIS', 'Tinggi Badan (cm)', 'Berat Badan (kg)'],
  ];

  students.forEach((stu, idx) => {
    const d = draftsByStudent[stu.id];
    rows.push([
      idx + 1,
      stu.name,
      stu.nisn || '-',
      stu.nis || '-',
      d?.heightCm || '',
      d?.weightKg || '',
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 30 },
    { wch: 15 },
    { wch: 13 },
    { wch: 18 },
    { wch: 18 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Tinggi & Berat Badan');
  const safeClass = className.replace(/[^\w-]+/g, '_');
  const filename = `Format_Tinggi_Berat_Badan_${safeClass}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function parseRaporFisikExcelBuffer(
  buffer: ArrayBuffer,
  fileName: string
): { rows: RaporFisikImportRow[]; sheetName: string } {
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
    let colName = -1;
    let colNisn = -1;
    let colNis = -1;
    let colHeight = -1;
    let colWeight = -1;

    const maxScan = Math.min(matrix.length, 25);
    for (let r = 0; r < maxScan; r++) {
      const row = matrix[r] || [];
      const normalizedCells = row.map((c) =>
        cellToCleanString(c)
          .toLowerCase()
          .replace(/[\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      );

      let fName = -1;
      let fNisn = -1;
      let fNis = -1;
      let fHeight = -1;
      let fWeight = -1;

      normalizedCells.forEach((h, idx) => {
        if (!h) return;
        if (
          fName === -1 &&
          (h === 'nama' || h === 'nama siswa' || h === 'nama peserta didik' || h.includes('nama siswa'))
        ) {
          fName = idx;
          return;
        }
        if (fNisn === -1 && (h === 'nisn' || h.includes('nisn'))) {
          fNisn = idx;
          return;
        }
        if (fNis === -1 && (h === 'nis' || h === 'no induk' || h === 'nomor induk')) {
          fNis = idx;
          return;
        }
        if (fHeight === -1 && (h.includes('tinggi') || h === 'tb')) {
          fHeight = idx;
          return;
        }
        if (fWeight === -1 && (h.includes('berat') || h === 'bb')) {
          fWeight = idx;
        }
      });

      if (fName !== -1 && (fHeight !== -1 || fWeight !== -1)) {
        headerRowIdx = r;
        colName = fName;
        colNisn = fNisn;
        colNis = fNis;
        colHeight = fHeight;
        colWeight = fWeight;
        break;
      }
    }

    if (headerRowIdx === -1 || colName === -1) continue;

    const parsedRows: RaporFisikImportRow[] = [];
    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const name = getFormattedOrRawCellString(sheet, r, colName, row[colName])
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      if (!name || isIgnorableFooterOrExample(name)) continue;

      const nisn =
        colNisn !== -1
          ? getFormattedOrRawCellString(sheet, r, colNisn, row[colNisn]).slice(0, 30)
          : '';
      const nis =
        colNis !== -1
          ? getFormattedOrRawCellString(sheet, r, colNis, row[colNis]).slice(0, 30)
          : '';
      const heightCm =
        colHeight !== -1
          ? cleanMeasurementText(getFormattedOrRawCellString(sheet, r, colHeight, row[colHeight]))
          : null;
      const weightKg =
        colWeight !== -1
          ? cleanMeasurementText(getFormattedOrRawCellString(sheet, r, colWeight, row[colWeight]))
          : null;

      parsedRows.push({ name, nis, nisn, heightCm, weightKg });
    }

    if (parsedRows.length > 0) {
      return { rows: parsedRows, sheetName };
    }
  }

  throw new Error(
    'Kolom Tinggi Badan / Berat Badan tidak ditemukan pada file Excel/CSV. Gunakan tombol "Unduh Format Excel".'
  );
}

// ==================== KONDISI KESEHATAN ====================

export interface RaporKesehatanImportRow {
  name: string;
  nis: string;
  nisn: string;
  healthHearing: string | null;
  healthVision: string | null;
  healthDental: string | null;
}

export function downloadRaporKesehatanTemplateExcel(params: {
  schoolName: string;
  className: string;
  academicYear: string;
  semester: string;
  students: Student[];
  draftsByStudent: Record<
    string,
    { healthHearing: string; healthVision: string; healthDental: string }
  >;
}): string {
  const { schoolName, className, academicYear, semester, students, draftsByStudent } = params;
  const rows: Array<Array<string | number>> = [
    ['FORMAT DATA KONDISI KESEHATAN SISWA'],
    [`Sekolah: ${schoolName}`, '', `Kelas: ${className}`, '', `TA ${academicYear} (${semester})`],
    [],
    ['No', 'Nama Siswa', 'NISN', 'NIS', 'Pendengaran', 'Penglihatan', 'Gigi'],
  ];

  students.forEach((stu, idx) => {
    const d = draftsByStudent[stu.id];
    rows.push([
      idx + 1,
      stu.name,
      stu.nisn || '-',
      stu.nis || '-',
      d?.healthHearing || 'Baik',
      d?.healthVision || 'Baik',
      d?.healthDental || 'Baik',
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 30 },
    { wch: 15 },
    { wch: 13 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Kondisi Kesehatan');
  const safeClass = className.replace(/[^\w-]+/g, '_');
  const filename = `Format_Kondisi_Kesehatan_${safeClass}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function parseRaporKesehatanExcelBuffer(
  buffer: ArrayBuffer,
  fileName: string
): { rows: RaporKesehatanImportRow[]; sheetName: string } {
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
    let colName = -1;
    let colNisn = -1;
    let colNis = -1;
    let colHearing = -1;
    let colVision = -1;
    let colDental = -1;

    const maxScan = Math.min(matrix.length, 25);
    for (let r = 0; r < maxScan; r++) {
      const row = matrix[r] || [];
      const normalizedCells = row.map((c) =>
        cellToCleanString(c)
          .toLowerCase()
          .replace(/[\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      );

      let fName = -1;
      let fNisn = -1;
      let fNis = -1;
      let fHearing = -1;
      let fVision = -1;
      let fDental = -1;

      normalizedCells.forEach((h, idx) => {
        if (!h) return;
        if (
          fName === -1 &&
          (h === 'nama' || h === 'nama siswa' || h === 'nama peserta didik' || h.includes('nama siswa'))
        ) {
          fName = idx;
          return;
        }
        if (fNisn === -1 && (h === 'nisn' || h.includes('nisn'))) {
          fNisn = idx;
          return;
        }
        if (fNis === -1 && (h === 'nis' || h === 'no induk' || h === 'nomor induk')) {
          fNis = idx;
          return;
        }
        if (fHearing === -1 && h.includes('pendengaran')) {
          fHearing = idx;
          return;
        }
        if (fVision === -1 && h.includes('penglihatan')) {
          fVision = idx;
          return;
        }
        if (fDental === -1 && h.includes('gigi')) {
          fDental = idx;
        }
      });

      if (fName !== -1 && (fHearing !== -1 || fVision !== -1 || fDental !== -1)) {
        headerRowIdx = r;
        colName = fName;
        colNisn = fNisn;
        colNis = fNis;
        colHearing = fHearing;
        colVision = fVision;
        colDental = fDental;
        break;
      }
    }

    if (headerRowIdx === -1 || colName === -1) continue;

    const cleanCellText = (colIdx: number, rowIdx: number, raw: unknown): string | null => {
      if (colIdx === -1) return null;
      return getFormattedOrRawCellString(sheet, rowIdx, colIdx, raw)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
    };

    const parsedRows: RaporKesehatanImportRow[] = [];
    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const name = getFormattedOrRawCellString(sheet, r, colName, row[colName])
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      if (!name || isIgnorableFooterOrExample(name)) continue;

      const nisn =
        colNisn !== -1
          ? getFormattedOrRawCellString(sheet, r, colNisn, row[colNisn]).slice(0, 30)
          : '';
      const nis =
        colNis !== -1
          ? getFormattedOrRawCellString(sheet, r, colNis, row[colNis]).slice(0, 30)
          : '';

      parsedRows.push({
        name,
        nis,
        nisn,
        healthHearing: cleanCellText(colHearing, r, row[colHearing]),
        healthVision: cleanCellText(colVision, r, row[colVision]),
        healthDental: cleanCellText(colDental, r, row[colDental]),
      });
    }

    if (parsedRows.length > 0) {
      return { rows: parsedRows, sheetName };
    }
  }

  throw new Error(
    'Kolom Pendengaran / Penglihatan / Gigi tidak ditemukan pada file Excel/CSV. Gunakan tombol "Unduh Format Excel".'
  );
}

// ==================== PRESTASI ====================

export interface RaporPrestasiImportRow {
  name: string;
  nis: string;
  nisn: string;
  achievementAcademic: string | null;
  achievementSports: string | null;
  achievementArts: string | null;
}

export function downloadRaporPrestasiTemplateExcel(params: {
  schoolName: string;
  className: string;
  academicYear: string;
  semester: string;
  students: Student[];
  draftsByStudent: Record<
    string,
    { achievementAcademic: string; achievementSports: string; achievementArts: string }
  >;
}): string {
  const { schoolName, className, academicYear, semester, students, draftsByStudent } = params;
  const rows: Array<Array<string | number>> = [
    ['FORMAT DATA PRESTASI SISWA'],
    [`Sekolah: ${schoolName}`, '', `Kelas: ${className}`, '', `TA ${academicYear} (${semester})`],
    [],
    ['No', 'Nama Siswa', 'NISN', 'NIS', 'Akademis', 'Olahraga', 'Kesenian'],
  ];

  students.forEach((stu, idx) => {
    const d = draftsByStudent[stu.id];
    rows.push([
      idx + 1,
      stu.name,
      stu.nisn || '-',
      stu.nis || '-',
      d?.achievementAcademic || '',
      d?.achievementSports || '',
      d?.achievementArts || '',
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 30 },
    { wch: 15 },
    { wch: 13 },
    { wch: 30 },
    { wch: 28 },
    { wch: 28 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Prestasi Siswa');
  const safeClass = className.replace(/[^\w-]+/g, '_');
  const filename = `Format_Prestasi_${safeClass}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function parseRaporPrestasiExcelBuffer(
  buffer: ArrayBuffer,
  fileName: string
): { rows: RaporPrestasiImportRow[]; sheetName: string } {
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
    let colName = -1;
    let colNisn = -1;
    let colNis = -1;
    let colAcad = -1;
    let colSports = -1;
    let colArts = -1;

    const maxScan = Math.min(matrix.length, 25);
    for (let r = 0; r < maxScan; r++) {
      const row = matrix[r] || [];
      const normalizedCells = row.map((c) =>
        cellToCleanString(c)
          .toLowerCase()
          .replace(/[\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      );

      let fName = -1;
      let fNisn = -1;
      let fNis = -1;
      let fAcad = -1;
      let fSports = -1;
      let fArts = -1;

      normalizedCells.forEach((h, idx) => {
        if (!h) return;
        if (
          fName === -1 &&
          (h === 'nama' || h === 'nama siswa' || h === 'nama peserta didik' || h.includes('nama siswa'))
        ) {
          fName = idx;
          return;
        }
        if (fNisn === -1 && (h === 'nisn' || h.includes('nisn'))) {
          fNisn = idx;
          return;
        }
        if (fNis === -1 && (h === 'nis' || h === 'no induk' || h === 'nomor induk')) {
          fNis = idx;
          return;
        }
        if (fAcad === -1 && (h.includes('akademis') || h.includes('akademik'))) {
          fAcad = idx;
          return;
        }
        if (fSports === -1 && (h.includes('olahraga') || h.includes('olahrga'))) {
          fSports = idx;
          return;
        }
        if (fArts === -1 && (h.includes('kesenian') || h.includes('seni'))) {
          fArts = idx;
        }
      });

      if (fName !== -1 && (fAcad !== -1 || fSports !== -1 || fArts !== -1)) {
        headerRowIdx = r;
        colName = fName;
        colNisn = fNisn;
        colNis = fNis;
        colAcad = fAcad;
        colSports = fSports;
        colArts = fArts;
        break;
      }
    }

    if (headerRowIdx === -1 || colName === -1) continue;

    const cleanCellText = (colIdx: number, rowIdx: number, raw: unknown): string | null => {
      if (colIdx === -1) return null;
      return getFormattedOrRawCellString(sheet, rowIdx, colIdx, raw)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);
    };

    const parsedRows: RaporPrestasiImportRow[] = [];
    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const name = getFormattedOrRawCellString(sheet, r, colName, row[colName])
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      if (!name || isIgnorableFooterOrExample(name)) continue;

      const nisn =
        colNisn !== -1
          ? getFormattedOrRawCellString(sheet, r, colNisn, row[colNisn]).slice(0, 30)
          : '';
      const nis =
        colNis !== -1
          ? getFormattedOrRawCellString(sheet, r, colNis, row[colNis]).slice(0, 30)
          : '';

      parsedRows.push({
        name,
        nis,
        nisn,
        achievementAcademic: cleanCellText(colAcad, r, row[colAcad]),
        achievementSports: cleanCellText(colSports, r, row[colSports]),
        achievementArts: cleanCellText(colArts, r, row[colArts]),
      });
    }

    if (parsedRows.length > 0) {
      return { rows: parsedRows, sheetName };
    }
  }

  throw new Error(
    'Kolom Prestasi (Akademis / Olahraga / Kesenian) tidak ditemukan pada file Excel/CSV. Gunakan tombol "Unduh Format Excel".'
  );
}

// ==================== REKAP NILAI MULTI-MAPEL ====================

export interface RekapNilaiImportRow {
  rowNumber: number;
  name: string;
  nis: string;
  nisn: string;
  scoresBySubject: Record<string, number | null>;
  invalidSubjects: string[];
}

export function downloadRekapNilaiTemplateExcel(params: {
  schoolName: string;
  className: string;
  academicYear: string;
  semester: string;
  subjectOptions: string[];
  students: Student[];
  scoresByStudentAndSubject: Record<string, Record<string, number | null>>;
}): string {
  const {
    schoolName,
    className,
    academicYear,
    semester,
    subjectOptions,
    students,
    scoresByStudentAndSubject,
  } = params;

  const headers = [
    'No',
    'Nama Siswa',
    'NISN',
    'NIS',
    ...subjectOptions,
    'Jumlah Nilai',
    'Rata-rata',
  ];

  const rows: Array<Array<string | number>> = [
    ['REKAPITULASI NILAI RAPOR SISWA'],
    [`Sekolah: ${schoolName}`, '', `Kelas: ${className}`, '', `TA ${academicYear} (${semester})`],
    [],
    headers,
  ];

  students.forEach((stu, idx) => {
    const stuScores = scoresByStudentAndSubject[stu.id] || {};
    let total = 0;
    let count = 0;
    const subjectCells = subjectOptions.map((subj) => {
      const val = stuScores[subj];
      if (typeof val === 'number' && Number.isFinite(val)) {
        total += val;
        count += 1;
        return val;
      }
      return '';
    });
    const avg = count > 0 ? Math.round((total / count) * 100) / 100 : '';
    rows.push([
      idx + 1,
      stu.name,
      stu.nisn || '-',
      stu.nis || '-',
      ...subjectCells,
      count > 0 ? Math.round(total * 100) / 100 : '',
      avg,
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 30 },
    { wch: 15 },
    { wch: 13 },
    ...subjectOptions.map((subj) => ({ wch: Math.max(14, Math.min(26, subj.length + 2)) })),
    { wch: 13 },
    { wch: 11 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap Nilai');
  const safeClass = className.replace(/[^\w-]+/g, '_');
  const filename = `Format_Rekap_Nilai_${safeClass}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

function normalizeSubjectHeaderKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\r\n]+/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function parseRekapNilaiExcelBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  subjectOptions: string[]
): {
  rows: RekapNilaiImportRow[];
  matchedSubjects: string[];
  sheetName: string;
} {
  const workbook = readWorkbookWithCsvSupport(buffer, fileName);

  const normalizedSubjects = subjectOptions.map((subj) => ({
    original: subj,
    key: normalizeSubjectHeaderKey(subj),
  }));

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
    let colName = -1;
    let colNisn = -1;
    let colNis = -1;
    const subjectCols: Array<{ subject: string; colIdx: number }> = [];

    const maxScan = Math.min(matrix.length, 25);
    for (let r = 0; r < maxScan; r++) {
      const row = matrix[r] || [];
      const normalizedCells = row.map((c) =>
        cellToCleanString(c)
          .toLowerCase()
          .replace(/[\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      );

      let fName = -1;
      let fNisn = -1;
      let fNis = -1;
      const foundSubjectCols: Array<{ subject: string; colIdx: number }> = [];
      const usedSubjects = new Set<string>();

      normalizedCells.forEach((h, idx) => {
        if (!h) return;
        if (
          fName === -1 &&
          (h === 'nama' || h === 'nama siswa' || h === 'nama peserta didik' || h.includes('nama siswa'))
        ) {
          fName = idx;
          return;
        }
        if (fNisn === -1 && (h === 'nisn' || h.includes('nisn'))) {
          fNisn = idx;
          return;
        }
        if (fNis === -1 && (h === 'nis' || h === 'no induk' || h === 'nomor induk')) {
          fNis = idx;
          return;
        }
        if (
          h === 'jumlah' ||
          h === 'jumlah nilai' ||
          h === 'rata rata' ||
          h === 'rata-rata' ||
          h === 'peringkat' ||
          h === 'ranking'
        ) {
          return;
        }

        const rawHeaderKey = normalizeSubjectHeaderKey(h);
        const SUBJECT_HEADER_ALIASES: Record<string, string> = {
          pabp: 'pendidikan agama dan budi pekerti',
          'pend agama': 'pendidikan agama dan budi pekerti',
          pancasila: 'pendidikan pancasila',
          ppkn: 'pendidikan pancasila',
          'b indo': 'bahasa indonesia',
          'bhs indo': 'bahasa indonesia',
          'bhs indonesia': 'bahasa indonesia',
          mtk: 'matematika',
          'b inggris': 'bahasa inggris',
          'bhs inggris': 'bahasa inggris',
          inggris: 'bahasa inggris',
          mulok: 'muatan lokal',
        };
        const headerKey = SUBJECT_HEADER_ALIASES[rawHeaderKey] || rawHeaderKey;
        const exact = normalizedSubjects.find(
          (s) => !usedSubjects.has(s.original) && s.key === headerKey
        );
        if (exact) {
          usedSubjects.add(exact.original);
          foundSubjectCols.push({ subject: exact.original, colIdx: idx });
          return;
        }

        // Fallback partial match for Seni branches (e.g., "Seni" matching "Seni Rupa" or vice versa)
        const partial = normalizedSubjects.find(
          (s) =>
            !usedSubjects.has(s.original) &&
            (headerKey.startsWith(`${s.key} `) ||
              s.key.startsWith(`${headerKey} `) ||
              (s.key.startsWith('seni') && headerKey.startsWith('seni')))
        );
        if (partial) {
          usedSubjects.add(partial.original);
          foundSubjectCols.push({ subject: partial.original, colIdx: idx });
        }
      });

      if (fName !== -1 && foundSubjectCols.length > 0) {
        headerRowIdx = r;
        colName = fName;
        colNisn = fNisn;
        colNis = fNis;
        subjectCols.push(...foundSubjectCols);
        break;
      }
    }

    if (headerRowIdx === -1 || colName === -1 || subjectCols.length === 0) {
      continue;
    }

    const parsedRows: RekapNilaiImportRow[] = [];
    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const name = getFormattedOrRawCellString(sheet, r, colName, row[colName])
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      if (!name || isIgnorableFooterOrExample(name)) continue;

      const nisn =
        colNisn !== -1
          ? getFormattedOrRawCellString(sheet, r, colNisn, row[colNisn]).slice(0, 30)
          : '';
      const nis =
        colNis !== -1
          ? getFormattedOrRawCellString(sheet, r, colNis, row[colNis]).slice(0, 30)
          : '';

      const scoresBySubject: Record<string, number | null> = {};
      const invalidSubjects: string[] = [];

      subjectCols.forEach(({ subject, colIdx }) => {
        const res = getNumericCellScore(sheet, r, colIdx, row[colIdx]);
        if (res.invalid) {
          invalidSubjects.push(`${subject} ("${res.rawText}")`);
        } else if (res.score !== null) {
          scoresBySubject[subject] = res.score;
        } else {
          scoresBySubject[subject] = null;
        }
      });

      parsedRows.push({
        rowNumber: r + 1,
        name,
        nis,
        nisn,
        scoresBySubject,
        invalidSubjects,
      });
    }

    if (parsedRows.length > 0) {
      return {
        rows: parsedRows,
        matchedSubjects: subjectCols.map((s) => s.subject),
        sheetName,
      };
    }
  }

  throw new Error(
    'Kolom Mata Pelajaran atau Nama Siswa tidak ditemukan pada file Rekap Nilai Excel/CSV. Gunakan tombol "Unduh Format Excel".'
  );
}

