import { PEMDA_SAMBAS_LOGO_URL, SCHOOL_LOGO_URL } from '../types';

export type LetterTemplateId =
  | 'keterangan'
  | 'keterangan-kolektif'
  | 'pindah'
  | 'rekomendasi'
  | 'tugas'
  | 'undangan'
  | 'lainnya';
export type LetterPaperSize = 'A4' | 'F4';
export type LetterFontSize = 10 | 11 | 12;
export type LetterLineHeight = 1.0 | 1.15 | 1.5;
export type LetterMarginPreset = 'standar' | 'sempit';

export type LetterFieldType = 'text' | 'date' | 'textarea' | 'select';

export interface LetterNumberReference {
  code: string;
  label: string;
  description: string;
}

export const LETTER_NUMBER_REFERENCES: ReadonlyArray<LetterNumberReference> = [
  {
    code: '800.1.11.1',
    label: '800.1.11.1',
    description: 'Surat Tugas',
  },
  {
    code: '400.7.22.1',
    label: '400.7.22.1',
    description: 'Surat Keterangan',
  },
  {
    code: '400.3.12.1',
    label: '400.3.12.1',
    description: 'Data peserta didik, pendidik dan tenaga kependidikan',
  },
  {
    code: '400.3.12.2',
    label: '400.3.12.2',
    description: 'Data Satuan Pendidikan',
  },
];

export interface LetterFieldSchema {
  key: string;
  label: string;
  type: LetterFieldType;
  placeholder?: string;
  required?: boolean;
  rows?: number;
  halfWidth?: boolean;
  helperText?: string;
  options?: string[];
  /** Optional datalist suggestions for free-text inputs */
  suggestions?: string[];
  quickPick?: 'student' | 'teacher' | 'signer';
  section?: string;
  /** Optional visibility predicate based on current template form values */
  showWhen?: (values: Record<string, string>) => boolean;
}

export interface CollectiveStudentRow {
  id: string;
  nama: string;
  nisn: string;
  kelas: string;
  ttl: string;
  keterangan: string;
}

export interface CollectiveTableRow {
  id: string;
  cells: string[];
}

export interface CollectiveTable {
  id: string;
  title: string;
  columns: string[];
  rows: CollectiveTableRow[];
}

export const DEFAULT_COLLECTIVE_COLUMNS: ReadonlyArray<string> = [
  'Nama Siswa',
  'NISN',
  'Kelas',
  'Tempat, Tgl. Lahir',
  'Keterangan',
];

function makeCollectiveId(prefix: string, idx = 0): string {
  return `${prefix}_${idx}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createDefaultCollectiveTable(
  title = '',
  columns: string[] = [...DEFAULT_COLLECTIVE_COLUMNS]
): CollectiveTable {
  return {
    id: makeCollectiveId('tbl'),
    title,
    columns: columns.length > 0 ? [...columns] : [...DEFAULT_COLLECTIVE_COLUMNS],
    rows: [],
  };
}

export function parseCollectiveStudents(raw: string | undefined): CollectiveStudentRow[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r === 'object')
      .map((r, idx) => ({
        id: typeof r.id === 'string' && r.id ? r.id : makeCollectiveId('row', idx),
        nama: String(r.nama ?? ''),
        nisn: String(r.nisn ?? ''),
        kelas: String(r.kelas ?? ''),
        ttl: String(r.ttl ?? ''),
        keterangan: String(r.keterangan ?? ''),
      }));
  } catch {
    return [];
  }
}

export function serializeCollectiveStudents(rows: CollectiveStudentRow[]): string {
  try {
    return JSON.stringify(rows);
  } catch {
    return '[]';
  }
}

/**
 * Parse multi-table collective data (`daftar_tabel_json`), seamlessly falling back
 * to legacy single-table `daftar_siswa_json` if present.
 */
export function parseCollectiveTables(
  rawTables: string | undefined,
  legacyRawStudents?: string
): CollectiveTable[] {
  if (rawTables && rawTables.trim()) {
    try {
      const parsed = JSON.parse(rawTables);
      if (Array.isArray(parsed)) {
        const normalized: CollectiveTable[] = parsed
          .filter((t) => t && typeof t === 'object')
          .map((t, tIdx) => {
            const colsRaw: string[] = Array.isArray(t.columns)
              ? t.columns.map((c: unknown) => String(c ?? ''))
              : [...DEFAULT_COLLECTIVE_COLUMNS];
            const columns: string[] =
              colsRaw.length > 0 ? colsRaw : [...DEFAULT_COLLECTIVE_COLUMNS];
            const rowsRaw = Array.isArray(t.rows) ? t.rows : [];
            const rows: CollectiveTableRow[] = rowsRaw
              .filter((r: unknown) => r && typeof r === 'object')
              .map((r: { id?: unknown; cells?: unknown }, rIdx: number) => {
                const rawCells: string[] = Array.isArray(r.cells)
                  ? r.cells.map((c: unknown) => String(c ?? ''))
                  : [];
                const cells = columns.map((_, cIdx) => rawCells[cIdx] ?? '');
                return {
                  id: typeof r.id === 'string' && r.id ? r.id : makeCollectiveId('row', rIdx),
                  cells,
                };
              });
            return {
              id: typeof t.id === 'string' && t.id ? t.id : makeCollectiveId('tbl', tIdx),
              title: String(t.title ?? ''),
              columns,
              rows,
            };
          });
        if (normalized.length > 0) {
          const isEmptyDefaultOnly =
            normalized.length === 1 &&
            normalized[0].id === 'tbl_default_1' &&
            normalized[0].rows.length === 0 &&
            !normalized[0].title.trim();
          const legacyCheck = isEmptyDefaultOnly ? parseCollectiveStudents(legacyRawStudents) : [];
          if (isEmptyDefaultOnly && legacyCheck.length > 0) {
            return [
              {
                ...normalized[0],
                rows: legacyCheck.map((r) => ({
                  id: r.id,
                  cells: [r.nama, r.nisn, r.kelas, r.ttl, r.keterangan],
                })),
              },
            ];
          }
          return normalized;
        }
      }
    } catch {
      // fall through to legacy migration
    }
  }

  const legacyRows = parseCollectiveStudents(legacyRawStudents);
  const migratedRows: CollectiveTableRow[] = legacyRows.map((r) => ({
    id: r.id,
    cells: [r.nama, r.nisn, r.kelas, r.ttl, r.keterangan],
  }));
  return [
    {
      id: 'tbl_default_1',
      title: '',
      columns: [...DEFAULT_COLLECTIVE_COLUMNS],
      rows: migratedRows,
    },
  ];
}

export function serializeCollectiveTables(tables: CollectiveTable[]): string {
  try {
    return JSON.stringify(tables);
  } catch {
    return '[]';
  }
}

export interface LetterheadConfig {
  pemerintahKabupaten: string;
  dinasPendidikan: string;
  namaSekolah: string;
  alamat: string;
  npsn: string;
  akreditasi: string;
  nss: string;
  kontak: string;
  kotaSurat: string;
  logoPemdaUrl: string;
  logoSekolahUrl: string;
}

export interface LetterFormatSettings {
  paperSize: LetterPaperSize;
  showKop: boolean;
  fontSizePt: LetterFontSize;
  lineHeight: LetterLineHeight;
  marginPreset: LetterMarginPreset;
  showPrincipalSignature: boolean;
}

export interface LetterDraftSnapshot {
  id: string;
  templateId: LetterTemplateId;
  templateLabel: string;
  nomorSurat: string;
  summaryTitle: string;
  paperSize: LetterPaperSize;
  values: Record<string, string>;
  manualBodyEnabled: boolean;
  manualBody: string;
  format: LetterFormatSettings;
  savedAtMs: number;
}

export interface LetterKeyValueRow {
  label: string;
  value: string;
  bold?: boolean;
}

export interface LetterReplySlipData {
  instruction: string;
  nssBoxesCount: number;
  fields: string[];
}

export interface LetterStructuredContent {
  layout: 'centered-title' | 'official-memo';
  title?: string;
  subtitleNomor?: string;
  memoRows?: LetterKeyValueRow[];
  recipientLines?: string[];
  greeting?: string;
  openingParagraphs: string[];
  /** Optional first key-value block (e.g., data penandatangan on Surat Tugas / Surat Rekomendasi) */
  introRows?: LetterKeyValueRow[];
  /** Paragraph directly before main detailRows */
  beforeDetailParagraphs?: string[];
  detailRows?: LetterKeyValueRow[];
  /** Optional collective student tables with customizable titles & columns (Surat Keterangan Kolektif) */
  collectiveTables?: CollectiveTable[];
  /** @deprecated Legacy single collective student table */
  studentTableRows?: CollectiveStudentRow[];
  /** Paragraph directly before optional secondary rows (e.g., data orang tua on Surat Pindah) */
  secondaryHeading?: string;
  secondaryRows?: LetterKeyValueRow[];
  middleParagraphs?: string[];
  /** Numbered list (e.g., persyaratan administrasi on Surat Rekomendasi) */
  numberedListTitle?: string;
  numberedList?: string[];
  closingParagraphs: string[];
  signatureRole: string;
  signatureName: string;
  signatureNip: string;
  signaturePlaceDate: string;
  /** Optional return slip printed below signature (Surat Pindah Sekolah) */
  replySlip?: LetterReplySlipData;
}

export interface LetterTemplateContext {
  schoolName: string;
  schoolCity: string;
  schoolAddress: string;
  formattedDate: string;
}

export interface LetterTemplateDefinition {
  id: LetterTemplateId;
  name: string;
  shortName: string;
  description: string;
  defaultClassificationCode: string;
  defaultNumberHint: string;
  fields: LetterFieldSchema[];
  defaultValues: Record<string, string>;
  buildContent: (
    values: Record<string, string>,
    ctx: LetterTemplateContext
  ) => LetterStructuredContent;
  buildPlainBody: (
    values: Record<string, string>,
    ctx: LetterTemplateContext
  ) => string;
  getSummaryTitle: (values: Record<string, string>) => string;
}

export const SAMPLE_LETTER_NUMBER = '400.7.22.1/61/SDN-06/2026';

export const PAPER_SIZE_SPECS: Record<
  LetterPaperSize,
  { label: string; widthMm: number; heightMm: number; dimLabel: string }
> = {
  A4: {
    label: 'A4',
    widthMm: 210,
    heightMm: 297,
    dimLabel: '210 × 297 mm',
  },
  F4: {
    label: 'F4 / Folio',
    widthMm: 215,
    heightMm: 330,
    dimLabel: '215 × 330 mm',
  },
};

export const MARGIN_PRESET_SPECS: Record<
  LetterMarginPreset,
  { label: string; topMm: number; rightMm: number; bottomMm: number; leftMm: number; desc: string }
> = {
  standar: {
    label: 'Standar',
    topMm: 14,
    rightMm: 18,
    bottomMm: 15,
    leftMm: 20,
    desc: '14 / 18 / 15 / 20 mm',
  },
  sempit: {
    label: 'Sempit',
    topMm: 9,
    rightMm: 12,
    bottomMm: 10,
    leftMm: 13,
    desc: '9 / 12 / 10 / 13 mm',
  },
};

export const DEFAULT_LETTER_FORMAT: LetterFormatSettings = {
  paperSize: 'A4',
  showKop: true,
  fontSizePt: 11,
  lineHeight: 1.15,
  marginPreset: 'standar',
  showPrincipalSignature: true,
};

/**
 * Shared signature geometry (in mm) used identically by BOTH
 * LetterPaperPreview (HTML/CSS) and generatedLetterPdf (jsPDF).
 * Shifted cleanly to the right edge of the content area (flush right margin).
 */
export const LETTER_SIGNATURE_LAYOUT = {
  boxWidthMm: 58,
  sigAreaHeightMm: 10,
  sigImageWidthMm: 50,
  sigImageHeightMm: 15,
  sigBaseOffsetYMm: -0.5,
  pxToMm: 25.4 / 96,
} as const;

/**
 * Konfigurasi default kop surat sesuai referensi resmi SD Negeri 06 Nyiur Melambai.
 * Logo Pemda di sebelah KIRI, Logo Sekolah di sebelah KANAN.
 * Baris NPSN, Akreditasi, dan NSS sejajar di atas garis ganda bawah kop.
 */
export const DEFAULT_LETTERHEAD_CONFIG: LetterheadConfig = {
  pemerintahKabupaten: 'PEMERINTAH KABUPATEN SAMBAS',
  dinasPendidikan: '',
  namaSekolah: 'SEKOLAH DASAR NEGERI 06 NYIUR MELAMBAI',
  alamat: 'Jln. Pendidikan No. 56 Desa Jelu Air Kecamatan Jawai Selatan, Sambas,',
  npsn: '30100638',
  akreditasi: 'B',
  nss: '101130116006',
  kontak: 'Kalimantan Barat 79454 Pos-el: sdnnyiurmelambai@gmail.com',
  kotaSurat: 'Jelu Air',
  logoPemdaUrl: PEMDA_SAMBAS_LOGO_URL,
  logoSekolahUrl: SCHOOL_LOGO_URL,
};

const INDONESIAN_MONTHS = [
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

export function formatLetterDateId(isoDate: string): string {
  const clean = String(isoDate || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return clean || '............................';
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = INDONESIAN_MONTHS[monthIdx];
  if (!monthName || !day) return clean;
  return `${String(day).padStart(2, '0')} ${monthName} ${year}`;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildLetterNumber(
  classificationCode: string,
  seq: number = 1,
  separator: 'dash' | 'dot' = 'dash'
): string {
  const year = new Date().getFullYear();
  const padded = String(Math.max(1, seq)).padStart(2, '0');
  const schoolCode = separator === 'dot' ? 'SDN.06' : 'SDN-06';
  return `${classificationCode}/${padded}/${schoolCode}/${year}`;
}

/**
 * Replace the classification code prefix of an existing letter number
 * while preserving the sequence number, school code, and year.
 */
export function applyClassificationCodeToNumber(
  currentNumber: string,
  newCode: string
): string {
  const clean = String(currentNumber || '').trim();
  const parts = clean.split('/').map((p) => p.trim());
  if (parts.length >= 3) {
    parts[0] = newCode;
    return parts.join('/');
  }
  return buildLetterNumber(newCode, 1, newCode === '800.1.11.1' ? 'dot' : 'dash');
}

export function formatTaskPeriod(startIso: string, endIso: string): string {
  const start = String(startIso || '').trim();
  const end = String(endIso || '').trim();
  if (!start && !end) return '-';
  if (!end || start === end) return formatLetterDateId(start || end);
  return `${formatLetterDateId(start)} s.d. ${formatLetterDateId(end)}`;
}

function buildRowsText(rows?: LetterKeyValueRow[], pad = 22): string {
  if (!rows || rows.length === 0) return '';
  return rows.map((r) => `${r.label.padEnd(pad, ' ')}: ${r.value}`).join('\n');
}

function formatStandardPlainBody(c: LetterStructuredContent): string {
  const parts: string[] = [];
  if (c.greeting) parts.push(c.greeting);
  if (c.openingParagraphs.length > 0) parts.push(c.openingParagraphs.join('\n\n'));
  if (c.introRows && c.introRows.length > 0) parts.push(buildRowsText(c.introRows));
  if (c.beforeDetailParagraphs && c.beforeDetailParagraphs.length > 0) {
    parts.push(c.beforeDetailParagraphs.join('\n\n'));
  }
  if (c.detailRows && c.detailRows.length > 0) parts.push(buildRowsText(c.detailRows));
  if (c.secondaryHeading) parts.push(c.secondaryHeading);
  if (c.secondaryRows && c.secondaryRows.length > 0) parts.push(buildRowsText(c.secondaryRows));
  if (c.middleParagraphs && c.middleParagraphs.length > 0) {
    parts.push(c.middleParagraphs.join('\n\n'));
  }
  if (c.numberedList && c.numberedList.length > 0) {
    const listLines = c.numberedList.map((item, i) => `${i + 1}. ${item}`).join('\n');
    parts.push(c.numberedListTitle ? `${c.numberedListTitle}\n${listLines}` : listLines);
  }
  if (c.closingParagraphs.length > 0) parts.push(c.closingParagraphs.join('\n\n'));
  return parts.join('\n\n');
}

export const LETTER_TEMPLATES: LetterTemplateDefinition[] = [
  {
    id: 'keterangan',
    name: 'Surat Keterangan',
    shortName: 'Keterangan',
    description: 'Surat keterangan per siswa dengan judul SURAT KETERANGAN dan isi opsional bebas.',
    defaultClassificationCode: '400.7.22.1',
    defaultNumberHint: '400.7.22.1/61/SDN-06/2026',
    fields: [
      {
        key: 'nomor_surat',
        label: 'Nomor Surat',
        type: 'text',
        placeholder: '400.7.22.1/61/SDN-06/2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggal_surat',
        label: 'Tanggal Surat',
        type: 'date',
        required: true,
        halfWidth: true,
      },
      {
        key: 'judul_keterangan',
        label: 'Isi Keterangan (Opsional)',
        type: 'text',
        placeholder: 'Ketik bebas, mis: Aktif Belajar / Berkelakuan Baik / Aktivasi PIP',
        suggestions: [
          'Aktif Belajar',
          'Berkelakuan Baik',
          'Peserta Didik',
          'Aktivasi Rekening PIP',
          'Penerima Bantuan Pendidikan',
        ],
        required: false,
        helperText: 'Opsional — boleh dikosongkan atau diketik manual sesuai kebutuhan. Judul tetap SURAT KETERANGAN.',
      },
      {
        key: 'nama_siswa',
        label: 'Nama Siswa',
        type: 'text',
        placeholder: 'Masukkan nama lengkap siswa',
        required: true,
        quickPick: 'student',
      },
      {
        key: 'nisn',
        label: 'NISN',
        type: 'text',
        placeholder: '10 digit NISN',
        halfWidth: true,
      },
      {
        key: 'kelas',
        label: 'Kelas',
        type: 'text',
        placeholder: 'Contoh: V (Lima)',
        halfWidth: true,
      },
      {
        key: 'isi_keterangan_manual',
        label: 'Kalimat Keterangan Tambahan (Opsional)',
        type: 'textarea',
        rows: 2,
        placeholder: 'Kosongkan untuk kalimat otomatis, atau ketik kalimat keterangan sendiri...',
        required: false,
      },
      {
        key: 'keperluan',
        label: 'Keperluan (Opsional)',
        type: 'textarea',
        rows: 2,
        placeholder: 'Contoh: Sebagai persyaratan administrasi pengajuan bantuan pendidikan.',
        required: false,
      },
      {
        key: 'penandatangan',
        label: 'Penandatangan',
        type: 'text',
        placeholder: 'Nama Kepala Sekolah / pejabat',
        required: true,
        halfWidth: true,
        quickPick: 'signer',
      },
      {
        key: 'nip_penandatangan',
        label: 'NIP Penandatangan',
        type: 'text',
        placeholder: '19XXXXXXXXXXXXXXXX',
        halfWidth: true,
      },
    ],
    defaultValues: {
      judul_keterangan: '',
      isi_keterangan_manual: '',
      nomor_surat: '400.7.22.1/61/SDN-06/2026',
      tanggal_surat: getTodayIso(),
      nama_siswa: '',
      nisn: '',
      kelas: '',
      keperluan: '',
      penandatangan: '',
      nip_penandatangan: '',
    },
    buildContent: (values, ctx) => {
      const jenisRaw = (values.judul_keterangan || '').trim();
      const jenisLower = jenisRaw.toLowerCase();
      const customKalimat = (values.isi_keterangan_manual || '').trim();
      const nama = values.nama_siswa?.trim() || '........................................';
      const nisn = values.nisn?.trim() || '-';
      const kelas = values.kelas?.trim() || '-';
      const keperluan = (values.keperluan || '').trim();
      const schoolName = ctx.schoolName || 'SD Negeri 06 Nyiur Melambai';

      let statusSentence = '';
      if (customKalimat) {
        statusSentence = customKalimat;
      } else if (jenisLower === 'aktif belajar') {
        statusSentence = `Benar adalah peserta didik yang terdaftar dan masih aktif mengikuti kegiatan belajar mengajar di ${schoolName} pada saat surat ini diterbitkan.`;
      } else if (jenisLower === 'berkelakuan baik') {
        statusSentence = `Benar adalah peserta didik ${schoolName} yang selama mengikuti kegiatan belajar mengajar menunjukkan sikap sopan santun serta berkelakuan baik.`;
      } else if (jenisLower === 'peserta didik') {
        statusSentence = `Benar adalah peserta didik yang terdaftar di ${schoolName}.`;
      } else if (jenisRaw) {
        statusSentence = `Benar adalah peserta didik yang terdaftar di ${schoolName} dan surat keterangan ini diterbitkan terkait ${jenisRaw}.`;
      } else {
        statusSentence = `Benar adalah peserta didik yang terdaftar dan aktif mengikuti kegiatan belajar mengajar di ${schoolName}.`;
      }

      const closingParagraphs: string[] = [];
      if (keperluan) {
        closingParagraphs.push(`Surat keterangan ini diberikan untuk keperluan: ${keperluan}`);
      }
      closingParagraphs.push(
        'Demikian surat keterangan ini kami buat dengan sebenar-benarnya semoga dapat dipergunakan sebagaimana mestinya.'
      );

      return {
        layout: 'centered-title',
        // Cukup SURAT KETERANGAN tanpa embel-embel Aktif Belajar
        title: 'SURAT KETERANGAN',
        subtitleNomor: `Nomor : ${values.nomor_surat?.trim() || '400.7.22.1/61/SDN-06/2026'}`,
        openingParagraphs: [
          `Yang bertanda tangan di bawah ini Kepala ${schoolName} Kecamatan Jawai Selatan Kabupaten Sambas Provinsi Kalimantan Barat, menerangkan bahwa :`,
        ],
        detailRows: [
          { label: 'Nama', value: nama, bold: true },
          { label: 'NISN', value: nisn },
          { label: 'Kelas', value: kelas },
          { label: 'Satuan Pendidikan', value: schoolName },
        ],
        middleParagraphs: [statusSentence],
        closingParagraphs,
        signatureRole: 'Kepala Sekolah',
        signatureName: values.penandatangan?.trim() || '........................................',
        signatureNip: values.nip_penandatangan?.trim() || '',
        signaturePlaceDate: `${ctx.schoolCity || 'Jelu Air'}, ${ctx.formattedDate}`,
      };
    },
    buildPlainBody: (values, ctx) =>
      formatStandardPlainBody(getLetterTemplateById('keterangan').buildContent(values, ctx)),
    getSummaryTitle: (values) =>
      `Surat Keterangan — ${values.nama_siswa?.trim() || 'Tanpa Nama'}`,
  },
  {
    id: 'keterangan-kolektif',
    name: 'Surat Keterangan Kolektif',
    shortName: 'Keterangan Kolektif',
    description: 'Surat keterangan kolektif banyak siswa dalam tabel (mis. Aktivasi Rekening PIP).',
    defaultClassificationCode: '400.7.22.1',
    defaultNumberHint: '400.7.22.1/62/SDN-06/2026',
    fields: [
      {
        key: 'judul_surat',
        label: 'Judul Surat',
        type: 'text',
        placeholder: 'SURAT KETERANGAN',
        suggestions: [
          'SURAT KETERANGAN',
          'SURAT KETERANGAN KOLEKTIF',
          'SURAT KETERANGAN AKTIVASI PIP',
        ],
        required: true,
      },
      {
        key: 'nomor_surat',
        label: 'Nomor Surat',
        type: 'text',
        placeholder: '400.7.22.1/62/SDN-06/2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggal_surat',
        label: 'Tanggal Surat',
        type: 'date',
        required: true,
        halfWidth: true,
      },
      {
        key: 'keperluan',
        label: 'Keperluan Kolektif (Opsional)',
        type: 'text',
        placeholder: 'Contoh: Aktivasi Rekening Program Indonesia Pintar (PIP)',
        suggestions: [
          'Aktivasi Rekening Program Indonesia Pintar (PIP)',
          'Pengambilan Dana Bantuan Program Indonesia Pintar (PIP)',
          'Keterangan Aktif Belajar Kolektif',
        ],
      },
      {
        key: 'kalimat_pembuka',
        label: 'Paragraf Pembuka',
        type: 'textarea',
        rows: 2,
        required: true,
      },
      {
        key: 'kalimat_isi',
        label: 'Kalimat Keterangan / Isi (Opsional)',
        type: 'textarea',
        rows: 2,
        placeholder: 'Keterangan yang berlaku untuk seluruh siswa di dalam tabel...',
      },
      {
        key: 'kalimat_penutup',
        label: 'Paragraf Penutup',
        type: 'textarea',
        rows: 2,
        required: true,
      },
      {
        key: 'jabatan_penandatangan',
        label: 'Jabatan Penandatangan',
        type: 'text',
        placeholder: 'Kepala Sekolah / Plt. Kepala Sekolah',
        halfWidth: true,
      },
      {
        key: 'penandatangan',
        label: 'Penandatangan',
        type: 'text',
        placeholder: 'Nama Kepala Sekolah / Plt.',
        required: true,
        halfWidth: true,
        quickPick: 'signer',
      },
      {
        key: 'nip_penandatangan',
        label: 'NIP Penandatangan',
        type: 'text',
        placeholder: '19XXXXXXXXXXXXXXXX',
        halfWidth: true,
      },
    ],
    defaultValues: {
      judul_surat: 'SURAT KETERANGAN',
      nomor_surat: '400.7.22.1/62/SDN-06/2026',
      tanggal_surat: getTodayIso(),
      keperluan: 'Aktivasi Rekening Program Indonesia Pintar (PIP)',
      kalimat_pembuka:
        'Yang bertanda tangan di bawah ini Kepala Sekolah Dasar Negeri 06 Nyiur Melambai Kecamatan Jawai Selatan Kabupaten Sambas Provinsi Kalimantan Barat, dengan ini menerangkan bahwa nama-nama peserta didik di bawah ini :',
      kalimat_isi:
        'Benar adalah peserta didik yang terdaftar dan aktif mengikuti kegiatan belajar mengajar di Sekolah Dasar Negeri 06 Nyiur Melambai serta berhak mengajukan Aktivasi Rekening Program Indonesia Pintar (PIP).',
      kalimat_penutup:
        'Demikian surat keterangan ini kami buat dengan sebenar-benarnya agar dapat dipergunakan sebagaimana mestinya.',
      jabatan_penandatangan: 'Kepala Sekolah',
      penandatangan: '',
      nip_penandatangan: '',
      daftar_siswa_json: '[]',
      daftar_tabel_json: JSON.stringify([
        {
          id: 'tbl_default_1',
          title: '',
          columns: [...DEFAULT_COLLECTIVE_COLUMNS],
          rows: [],
        },
      ]),
    },
    buildContent: (values, ctx) => {
      const tables = parseCollectiveTables(values.daftar_tabel_json, values.daftar_siswa_json);
      const opening =
        values.kalimat_pembuka?.trim() ||
        `Yang bertanda tangan di bawah ini Kepala ${ctx.schoolName || 'Sekolah Dasar Negeri 06 Nyiur Melambai'} menerangkan bahwa nama-nama peserta didik berikut ini :`;
      const middle: string[] = [];
      if (values.kalimat_isi?.trim()) middle.push(values.kalimat_isi.trim());
      const closing: string[] = [];
      if (values.keperluan?.trim()) {
        closing.push(`Keperluan: ${values.keperluan.trim()}.`);
      }
      closing.push(
        values.kalimat_penutup?.trim() ||
          'Demikian surat keterangan ini kami buat dengan sebenar-benarnya agar dapat dipergunakan sebagaimana mestinya.'
      );

      return {
        layout: 'centered-title',
        title: (values.judul_surat?.trim() || 'SURAT KETERANGAN').toUpperCase(),
        subtitleNomor: `Nomor : ${values.nomor_surat?.trim() || '400.7.22.1/62/SDN-06/2026'}`,
        openingParagraphs: [opening],
        collectiveTables: tables,
        middleParagraphs: middle,
        closingParagraphs: closing,
        signatureRole: values.jabatan_penandatangan?.trim() || 'Kepala Sekolah',
        signatureName: values.penandatangan?.trim() || '........................................',
        signatureNip: values.nip_penandatangan?.trim() || '',
        signaturePlaceDate: `${ctx.schoolCity || 'Jelu Air'}, ${ctx.formattedDate}`,
      };
    },
    buildPlainBody: (values, ctx) => {
      const c = getLetterTemplateById('keterangan-kolektif').buildContent(values, ctx);
      const tables = c.collectiveTables || [];
      const tablesText = tables
        .map((tbl, tIdx) => {
          const heading = tbl.title.trim()
            ? tbl.title.trim()
            : tables.length > 1
              ? `Tabel ${tIdx + 1}`
              : '';
          const header = tbl.columns.join(' | ');
          const body =
            tbl.rows.length > 0
              ? tbl.rows
                  .map((r, rIdx) => `${rIdx + 1}. ${r.cells.map((v) => v || '-').join(' | ')}`)
                  .join('\n')
              : '(Daftar kosong)';
          return [heading, header, body].filter(Boolean).join('\n');
        })
        .join('\n\n');
      return [
        ...c.openingParagraphs,
        tablesText,
        ...(c.middleParagraphs || []),
        ...c.closingParagraphs,
      ]
        .filter(Boolean)
        .join('\n\n');
    },
    getSummaryTitle: (values) => {
      const tables = parseCollectiveTables(values.daftar_tabel_json, values.daftar_siswa_json);
      const totalRows = tables.reduce((sum, t) => sum + t.rows.length, 0);
      const kep = values.keperluan?.trim() || 'Kolektif';
      const tblInfo = tables.length > 1 ? `, ${tables.length} tabel` : '';
      return `${kep} (${totalRows} baris${tblInfo})`;
    },
  },
  {
    id: 'pindah',
    name: 'Surat Pindah',
    shortName: 'Surat Pindah',
    description: 'Surat keterangan pindah sekolah lengkap dengan lembar balasan & 12 kotak NSS.',
    defaultClassificationCode: '400.3.12.1',
    defaultNumberHint: '400.3.12.1/01/SDN-06/2026',
    fields: [
      {
        key: 'nomor_surat',
        label: 'Nomor Surat',
        type: 'text',
        placeholder: '400.3.12.1/01/SDN-06/2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggal_surat',
        label: 'Tanggal Surat',
        type: 'date',
        required: true,
        halfWidth: true,
      },
      {
        key: 'nama_siswa',
        label: 'Nama Siswa',
        type: 'text',
        placeholder: 'Masukkan nama lengkap siswa',
        required: true,
        quickPick: 'student',
      },
      {
        key: 'ttl_siswa',
        label: 'Tempat, Tgl. Lahir',
        type: 'text',
        placeholder: 'Contoh: Sambas, 17 Oktober 2013',
        halfWidth: true,
      },
      {
        key: 'nis_nisn',
        label: 'Nomor Induk / NISN',
        type: 'text',
        placeholder: 'Contoh: 2127 / 0139913485',
        halfWidth: true,
      },
      {
        key: 'jenis_kelamin',
        label: 'Jenis Kelamin',
        type: 'select',
        options: ['Laki - Laki', 'Perempuan'],
        halfWidth: true,
      },
      {
        key: 'tingkat_kelas',
        label: 'Murid Tingkat / Kelas',
        type: 'text',
        placeholder: 'Contoh: V (Lima)',
        halfWidth: true,
      },
      {
        key: 'nama_orangtua',
        label: 'Nama Orang Tua / Wali',
        type: 'text',
        placeholder: 'Nama lengkap ayah/ibu/wali',
        required: true,
        halfWidth: true,
      },
      {
        key: 'pekerjaan_orangtua',
        label: 'Pekerjaan Orang Tua / Wali',
        type: 'text',
        placeholder: 'Contoh: Wiraswasta / Petani',
        halfWidth: true,
      },
      {
        key: 'sekolah_tujuan',
        label: 'Sekolah Tujuan',
        type: 'text',
        placeholder: 'Contoh: SDN 02 SENTEBANG KECAMATAN JAWAI',
        required: true,
      },
      {
        key: 'alasan_pindah',
        label: 'Alasan Pindah',
        type: 'text',
        placeholder: 'Contoh: pindah mengikuti orang tua',
        required: true,
      },
      {
        key: 'jabatan_penandatangan',
        label: 'Jabatan Penandatangan',
        type: 'text',
        placeholder: 'Contoh: Kepala Sekolah / Plt. Kepala Sekolah',
        halfWidth: true,
      },
      {
        key: 'penandatangan',
        label: 'Penandatangan',
        type: 'text',
        placeholder: 'Nama Kepala Sekolah / Plt.',
        required: true,
        halfWidth: true,
        quickPick: 'signer',
      },
      {
        key: 'nip_penandatangan',
        label: 'NIP Penandatangan',
        type: 'text',
        placeholder: '19XXXXXXXXXXXXXXXX',
        halfWidth: true,
      },
    ],
    defaultValues: {
      nomor_surat: '400.3.12.1/01/SDN-06/2026',
      tanggal_surat: getTodayIso(),
      nama_siswa: '',
      ttl_siswa: '',
      nis_nisn: '',
      jenis_kelamin: 'Laki - Laki',
      tingkat_kelas: '',
      nama_orangtua: '',
      pekerjaan_orangtua: '',
      sekolah_tujuan: '',
      alasan_pindah: 'pindah mengikuti orang tua',
      jabatan_penandatangan: 'Kepala Sekolah',
      penandatangan: '',
      nip_penandatangan: '',
    },
    buildContent: (values, ctx) => {
      const nama = values.nama_siswa?.trim() || '........................................';
      const sekolahTujuan = values.sekolah_tujuan?.trim() || '........................................';
      const alasan = values.alasan_pindah?.trim() || 'pindah mengikuti orang tua';
      const schoolName = ctx.schoolName || 'Sekolah Dasar Negeri 06 Nyiur Melambai';

      return {
        layout: 'centered-title',
        title: 'SURAT KETERANGAN PINDAH SEKOLAH',
        subtitleNomor: `Nomor : ${values.nomor_surat?.trim() || '400.3.12.1/01/SDN-06/2026'}`,
        openingParagraphs: [
          `Yang bertanda tangan di bawah ini Kepala ${schoolName} Kecamatan Jawai Selatan Kabupaten Sambas Provinsi Kalimantan Barat, menerangkan bahwa :`,
        ],
        detailRows: [
          { label: 'Nama', value: nama },
          { label: 'Tempat Tgl. Lahir', value: values.ttl_siswa?.trim() || '-' },
          { label: 'Nomor Induk/NISN', value: values.nis_nisn?.trim() || '-' },
          { label: 'Jenis Kelamin', value: values.jenis_kelamin?.trim() || '-' },
          { label: 'Murid Tingkat', value: values.tingkat_kelas?.trim() || '-' },
        ],
        secondaryHeading: 'Sesuai Surat Permohonan Pindah Sekolah oleh orang tua/wali murid',
        secondaryRows: [
          { label: 'Nama', value: values.nama_orangtua?.trim() || '........................' },
          { label: 'Pekerjaan', value: values.pekerjaan_orangtua?.trim() || '-' },
        ],
        middleParagraphs: [
          `Telah mengajukan pindah sekolah ke ${sekolahTujuan.toUpperCase()} dengan alasan ${alasan}.`,
        ],
        closingParagraphs: [
          'Demikian surat Keterangan Pindah Sekolah ini kami buat dengan sebenar-benarnya semoga dapat dipergunakan sebagaimana mestinya.',
        ],
        signatureRole: values.jabatan_penandatangan?.trim() || 'Kepala Sekolah',
        signatureName: values.penandatangan?.trim() || '........................................',
        signatureNip: values.nip_penandatangan?.trim() || '',
        signaturePlaceDate: `${ctx.schoolCity || 'Jelu Air'}, ${ctx.formattedDate}`,
        replySlip: {
          instruction:
            'Setelah anak tersebut diterima di Sekolah ini, isian di bawah ini harap diisi dan lembaran kedua dikirim kembali kepada kami.',
          nssBoxesCount: 12,
          fields: [
            'NAMA SEKOLAH',
            'STATUS SEKOLAH',
            'ALAMAT',
            'DESA/KELURAHAN',
            'KECAMATAN',
            'KAB/KOTA',
            'PROVINSI',
            'DITERIMA TANGGAL',
            'DITINGKAT KELAS',
          ],
        },
      };
    },
    buildPlainBody: (values, ctx) =>
      formatStandardPlainBody(getLetterTemplateById('pindah').buildContent(values, ctx)),
    getSummaryTitle: (values) =>
      `Surat Pindah — ${values.nama_siswa?.trim() || 'Tanpa Nama'}`,
  },
  {
    id: 'rekomendasi',
    name: 'Surat Rekomendasi',
    shortName: 'Rekomendasi',
    description: 'Surat rekomendasi kesediaan menerima siswa pindah masuk.',
    defaultClassificationCode: '400.3.12.1',
    defaultNumberHint: '400.3.12.1/45/SDN.06/2026',
    fields: [
      {
        key: 'nomor_surat',
        label: 'Nomor Surat',
        type: 'text',
        placeholder: '400.3.12.1/45/SDN.06/2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggal_surat',
        label: 'Tanggal Surat',
        type: 'date',
        required: true,
        halfWidth: true,
      },
      {
        key: 'penandatangan',
        label: 'Nama Penandatangan',
        type: 'text',
        placeholder: 'Nama Kepala Sekolah / Plt.',
        required: true,
        halfWidth: true,
        quickPick: 'signer',
      },
      {
        key: 'nip_penandatangan',
        label: 'NIP Penandatangan',
        type: 'text',
        placeholder: '19XXXXXXXXXXXXXXXX',
        halfWidth: true,
      },
      {
        key: 'pangkat_penandatangan',
        label: 'Pangkat / Gol. Ruang',
        type: 'text',
        placeholder: 'Contoh: Penata Ahli Muda Tk I, III/c',
        halfWidth: true,
      },
      {
        key: 'jabatan_penandatangan',
        label: 'Jabatan Penandatangan',
        type: 'text',
        placeholder: 'Contoh: Plt. Kepala Sekolah',
        halfWidth: true,
      },
      {
        key: 'nama_siswa',
        label: 'Nama Siswa',
        type: 'text',
        placeholder: 'Masukkan nama lengkap siswa',
        required: true,
      },
      {
        key: 'jenis_kelamin',
        label: 'Jenis Kelamin',
        type: 'select',
        options: ['Perempuan', 'Laki - Laki'],
        halfWidth: true,
      },
      {
        key: 'kelas',
        label: 'Kelas',
        type: 'text',
        placeholder: 'Contoh: II (Dua)',
        halfWidth: true,
      },
      {
        key: 'ttl_siswa',
        label: 'Tempat Tanggal Lahir',
        type: 'text',
        placeholder: 'Contoh: Singkawang, 02 Mei 2019',
      },
      {
        key: 'asal_sekolah',
        label: 'Asal Sekolah',
        type: 'text',
        placeholder: 'Contoh: SEKOLAH DASAR NEGERI 05 MATANG TERAP',
        required: true,
      },
      {
        key: 'kecamatan_asal',
        label: 'Kecamatan Asal',
        type: 'text',
        placeholder: 'Contoh: JAWAI SELATAN',
        halfWidth: true,
      },
      {
        key: 'kabupaten_asal',
        label: 'Kabupaten / Kota Asal',
        type: 'text',
        placeholder: 'Contoh: SAMBAS',
        halfWidth: true,
      },
      {
        key: 'provinsi_asal',
        label: 'Provinsi Asal',
        type: 'text',
        placeholder: 'Contoh: KALIMANTAN BARAT',
      },
      {
        key: 'persyaratan',
        label: 'Persyaratan Administrasi (1 baris per poin)',
        type: 'textarea',
        rows: 3,
        placeholder: 'Satu syarat per baris...',
      },
    ],
    defaultValues: {
      nomor_surat: '400.3.12.1/45/SDN.06/2026',
      tanggal_surat: getTodayIso(),
      penandatangan: '',
      nip_penandatangan: '',
      pangkat_penandatangan: '',
      jabatan_penandatangan: 'Kepala Sekolah',
      nama_siswa: '',
      jenis_kelamin: 'Perempuan',
      kelas: '',
      ttl_siswa: '',
      asal_sekolah: '',
      kecamatan_asal: 'JAWAI SELATAN',
      kabupaten_asal: 'SAMBAS',
      provinsi_asal: 'KALIMANTAN BARAT',
      persyaratan: [
        'Surat keterangan pindah (mutasi) dari Kepala Sekolah yang bersangkutan.',
        'KK Orangtua, KTP dan Raport',
        'Surat Mutasi (Dapodik)',
      ].join('\n'),
    },
    buildContent: (values, ctx) => {
      const persyaratanList = (values.persyaratan || '')
        .split(/\r?\n/)
        .map((line) => line.replace(/^\d+\.\s*/, '').trim())
        .filter(Boolean);
      const jabatan = values.jabatan_penandatangan?.trim() || 'Kepala Sekolah';

      return {
        layout: 'centered-title',
        title: 'SURAT REKOMENDASI',
        subtitleNomor: `Nomor : ${values.nomor_surat?.trim() || '400.3.12.1/45/SDN.06/2026'}`,
        openingParagraphs: ['Yang bertanda tangan di bawah ini :'],
        introRows: [
          {
            label: 'Nama',
            value: values.penandatangan?.trim() || '........................................',
            bold: true,
          },
          { label: 'NIP', value: values.nip_penandatangan?.trim() || '-' },
          { label: 'Pangkat/Gol Ruang', value: values.pangkat_penandatangan?.trim() || '-' },
          { label: 'Jabatan', value: jabatan },
          { label: 'Nama Sekolah', value: 'SDN 06 NYIUR MELAMBAI' },
          {
            label: 'Alamat',
            value: ctx.schoolAddress || 'Jln. Pendidikan No. 56 Desa Jelu Air Kec. Jawai Selatan',
          },
          { label: 'Kecamatan', value: 'Jawai Selatan' },
          { label: 'Kabupaten', value: 'Sambas' },
          { label: 'Provinsi', value: 'Kalimantan Barat' },
        ],
        beforeDetailParagraphs: [
          'Mengingat daya tampung masih memungkinkan, maka pada dasarnya kami tidak berkeberatan untuk menerima siswa tersebut di bawah ini :',
        ],
        detailRows: [
          {
            label: 'Nama',
            value: values.nama_siswa?.trim() || '........................................',
          },
          { label: 'Jenis Kelamin', value: values.jenis_kelamin?.trim() || '-' },
          { label: 'Kelas', value: values.kelas?.trim() || '-' },
          { label: 'Tempat Tanggal Lahir', value: values.ttl_siswa?.trim() || '-' },
          {
            label: 'Asal Sekolah',
            value: values.asal_sekolah?.trim() || '........................................',
          },
          { label: 'Kecamatan', value: values.kecamatan_asal?.trim() || '-' },
          { label: 'Kabupaten/Kota', value: values.kabupaten_asal?.trim() || '-' },
          { label: 'Provinsi', value: values.provinsi_asal?.trim() || '-' },
        ],
        numberedListTitle: persyaratanList.length > 0 ? 'Dengan melengkapi administrasi :' : undefined,
        numberedList: persyaratanList.length > 0 ? persyaratanList : undefined,
        closingParagraphs: [
          'Demikian surat rekomendasi ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
        ],
        signatureRole: `${jabatan} SDN 06 NYIUR MELAMBAI`,
        signatureName: values.penandatangan?.trim() || '........................................',
        signatureNip: values.nip_penandatangan?.trim() || '',
        signaturePlaceDate: `${ctx.schoolCity || 'Jelu Air'}, ${ctx.formattedDate}`,
      };
    },
    buildPlainBody: (values, ctx) =>
      formatStandardPlainBody(getLetterTemplateById('rekomendasi').buildContent(values, ctx)),
    getSummaryTitle: (values) =>
      `Rekomendasi — ${values.nama_siswa?.trim() || 'Tanpa Nama'}`,
  },
  {
    id: 'tugas',
    name: 'Surat Tugas',
    shortName: 'Surat Tugas',
    description: 'Penugasan resmi guru atau tenaga kependidikan.',
    defaultClassificationCode: '800.1.11.1',
    defaultNumberHint: '800.1.11.1/52/SDN.06/2026',
    fields: [
      {
        key: 'nomor_surat',
        label: 'Nomor Surat',
        type: 'text',
        placeholder: '800.1.11.1/52/SDN.06/2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggal_surat',
        label: 'Tanggal Surat',
        type: 'date',
        required: true,
        halfWidth: true,
      },
      {
        key: 'penandatangan',
        label: 'Nama Pemberi Tugas (Kepsek)',
        type: 'text',
        placeholder: 'Nama Kepala Sekolah / Plt.',
        required: true,
        halfWidth: true,
        quickPick: 'signer',
      },
      {
        key: 'nip_penandatangan',
        label: 'NIP Pemberi Tugas',
        type: 'text',
        placeholder: '19XXXXXXXXXXXXXXXX',
        halfWidth: true,
      },
      {
        key: 'jabatan_penandatangan',
        label: 'Jabatan Pemberi Tugas',
        type: 'text',
        placeholder: 'Contoh: Plt. Kepala Sekolah',
        halfWidth: true,
      },
      {
        key: 'unit_kerja',
        label: 'Unit Kerja',
        type: 'text',
        placeholder: 'SDN 06 NYIUR MELAMBAI',
        halfWidth: true,
      },
      {
        key: 'nama_pegawai',
        label: 'Nama Pegawai / Guru',
        type: 'text',
        placeholder: 'Masukkan nama pegawai yang ditugaskan',
        required: true,
        quickPick: 'teacher',
      },
      {
        key: 'nip',
        label: 'NIP Pegawai',
        type: 'text',
        placeholder: 'NIP pegawai (atau - jika belum ada)',
        halfWidth: true,
      },
      {
        key: 'pangkat_gol',
        label: 'Pangkat / Gol',
        type: 'text',
        placeholder: 'Contoh: Ahli Pertama / III/a',
        halfWidth: true,
      },
      {
        key: 'jabatan',
        label: 'Jabatan',
        type: 'text',
        placeholder: 'Contoh: Guru Kelas IV',
        required: true,
      },
      {
        key: 'maksud_tugas',
        label: 'Maksud / Kegiatan Tugas',
        type: 'textarea',
        rows: 2,
        placeholder: 'Contoh: mengikuti Bimbingan Teknis (Bimtek) Pendidikan Inklusif Jenjang SD Tahun 2026 oleh Dinas Pendidikan dan Kebudayaan Kabupaten Sambas',
        required: true,
      },
      {
        key: 'tanggal_mulai',
        label: 'Tanggal Mulai',
        type: 'date',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggal_selesai',
        label: 'Tanggal Selesai',
        type: 'date',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tempat_tugas',
        label: 'Tempat Tugas',
        type: 'text',
        placeholder: 'Contoh: Hotel Pantura Jaya Jl. Tabrani Sambas',
        required: true,
      },
    ],
    defaultValues: {
      nomor_surat: '800.1.11.1/52/SDN.06/2026',
      tanggal_surat: getTodayIso(),
      penandatangan: '',
      nip_penandatangan: '',
      jabatan_penandatangan: 'Kepala Sekolah',
      unit_kerja: 'SDN 06 NYIUR MELAMBAI',
      nama_pegawai: '',
      nip: '',
      pangkat_gol: '',
      jabatan: '',
      maksud_tugas: '',
      tanggal_mulai: getTodayIso(),
      tanggal_selesai: getTodayIso(),
      tempat_tugas: '',
    },
    buildContent: (values, ctx) => {
      const jabatanSigner = values.jabatan_penandatangan?.trim() || 'Kepala Sekolah';
      const maksud =
        values.maksud_tugas?.trim() || 'melaksanakan kegiatan dinas sebagaimana mestinya';
      const periode = formatTaskPeriod(values.tanggal_mulai, values.tanggal_selesai);
      const tempat = values.tempat_tugas?.trim() || '........................';

      return {
        layout: 'centered-title',
        title: 'SURAT TUGAS',
        subtitleNomor: `Nomor : ${values.nomor_surat?.trim() || '800.1.11.1/52/SDN.06/2026'}`,
        openingParagraphs: ['Yang bertanda tangan di bawah ini :'],
        introRows: [
          {
            label: 'Nama',
            value: values.penandatangan?.trim() || '........................................',
            bold: true,
          },
          { label: 'NIP', value: values.nip_penandatangan?.trim() || '-' },
          { label: 'Jabatan', value: jabatanSigner },
          { label: 'Unit Kerja', value: values.unit_kerja?.trim() || 'SDN 06 NYIUR MELAMBAI' },
        ],
        beforeDetailParagraphs: ['Dengan ini memberikan tugas kepada :'],
        detailRows: [
          {
            label: 'Nama',
            value: values.nama_pegawai?.trim() || '........................................',
            bold: true,
          },
          { label: 'NIP', value: values.nip?.trim() || '-' },
          { label: 'Pangkat/Gol', value: values.pangkat_gol?.trim() || '-' },
          { label: 'Jabatan', value: values.jabatan?.trim() || '-' },
        ],
        middleParagraphs: [
          `Untuk ${maksud} yang akan diselenggarakan pada tanggal ${periode} di ${tempat}.`,
        ],
        closingParagraphs: [
          'Demikian surat tugas ini dibuat, untuk dapat dipergunakan sebagaimana mestinya.',
        ],
        signatureRole: `${jabatanSigner} SDN 06 NYIUR MELAMBAI`,
        signatureName: values.penandatangan?.trim() || '........................................',
        signatureNip: values.nip_penandatangan?.trim() || '',
        signaturePlaceDate: `${ctx.schoolCity || 'Jelu Air'}, ${ctx.formattedDate}`,
      };
    },
    buildPlainBody: (values, ctx) =>
      formatStandardPlainBody(getLetterTemplateById('tugas').buildContent(values, ctx)),
    getSummaryTitle: (values) =>
      `Tugas — ${values.nama_pegawai?.trim() || 'Tanpa Nama'}`,
  },
  {
    id: 'undangan',
    name: 'Surat Undangan',
    shortName: 'Undangan',
    description: 'Undangan rapat orang tua, komite, atau kegiatan sekolah.',
    defaultClassificationCode: '400.7.22.1',
    defaultNumberHint: '400.7.22.1/61/SDN-06/2026',
    fields: [
      {
        key: 'nomor_surat',
        label: 'Nomor Surat',
        type: 'text',
        placeholder: '400.7.22.1/61/SDN-06/2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggal_surat',
        label: 'Tanggal Surat',
        type: 'date',
        required: true,
        halfWidth: true,
      },
      {
        key: 'lampiran',
        label: 'Lampiran',
        type: 'text',
        placeholder: '-',
        halfWidth: true,
      },
      {
        key: 'perihal',
        label: 'Perihal',
        type: 'text',
        placeholder: 'Contoh: Undangan Rapat Orang Tua / Wali Murid',
        required: true,
        halfWidth: true,
      },
      {
        key: 'kepada',
        label: 'Kepada Yth.',
        type: 'textarea',
        rows: 2,
        placeholder: 'Contoh: Bapak/Ibu Orang Tua / Wali Murid Kelas I–VI\ndi Tempat',
        required: true,
      },
      {
        key: 'hari_tanggal',
        label: 'Hari / Tanggal',
        type: 'text',
        placeholder: 'Contoh: Kamis, 14 Januari 2027',
        required: true,
        halfWidth: true,
      },
      {
        key: 'waktu',
        label: 'Waktu',
        type: 'text',
        placeholder: 'Contoh: 08.30 WIB s.d. selesai',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tempat',
        label: 'Tempat',
        type: 'text',
        placeholder: 'Contoh: Ruang Kelas VI SDN 06 Nyiur Melambai',
        required: true,
      },
      {
        key: 'agenda',
        label: 'Agenda / Acara',
        type: 'textarea',
        rows: 2,
        placeholder: 'Contoh: Koordinasi kegiatan semester genap dan pembagian rapor.',
        required: true,
      },
      {
        key: 'penandatangan',
        label: 'Penandatangan',
        type: 'text',
        placeholder: 'Nama Kepala Sekolah / pejabat',
        required: true,
        halfWidth: true,
        quickPick: 'signer',
      },
      {
        key: 'nip_penandatangan',
        label: 'NIP Penandatangan',
        type: 'text',
        placeholder: 'Opsional (19XXXXXXXXXXXXXXXX)',
        halfWidth: true,
      },
    ],
    defaultValues: {
      nomor_surat: '400.7.22.1/61/SDN-06/2026',
      tanggal_surat: getTodayIso(),
      lampiran: '-',
      perihal: 'Undangan Rapat',
      kepada: 'Bapak/Ibu Orang Tua / Wali Murid\ndi Tempat',
      hari_tanggal: '',
      waktu: '08.30 WIB s.d. selesai',
      tempat: 'SD Negeri 06 Nyiur Melambai',
      agenda: '',
      penandatangan: '',
      nip_penandatangan: '',
    },
    buildContent: (values, ctx) => {
      const recipientLines = (values.kepada || 'Bapak/Ibu\ndi Tempat')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const schoolName = ctx.schoolName || 'SD Negeri 06 Nyiur Melambai';
      return {
        layout: 'official-memo',
        memoRows: [
          { label: 'Nomor', value: values.nomor_surat?.trim() || '400.7.22.1/61/SDN-06/2026' },
          { label: 'Lampiran', value: values.lampiran?.trim() || '-' },
          { label: 'Perihal', value: values.perihal?.trim() || 'Undangan' },
        ],
        recipientLines: recipientLines.length > 0 ? recipientLines : ['Bapak/Ibu', 'di Tempat'],
        greeting: 'Dengan hormat,',
        openingParagraphs: [
          `Sehubungan dengan akan dilaksanakannya kegiatan di ${schoolName}, bersama ini kami mengharapkan kehadiran Bapak/Ibu/Saudara pada:`,
        ],
        detailRows: [
          { label: 'Hari / Tanggal', value: values.hari_tanggal?.trim() || '........................' },
          { label: 'Waktu', value: values.waktu?.trim() || '........................' },
          { label: 'Tempat', value: values.tempat?.trim() || schoolName },
          { label: 'Agenda / Acara', value: values.agenda?.trim() || '........................' },
        ],
        closingParagraphs: [
          'Mengingat pentingnya acara tersebut, dimohon Bapak/Ibu/Saudara dapat hadir tepat pada waktunya.',
          'Demikian surat undangan ini kami sampaikan. Atas perhatian dan kehadirannya, kami ucapkan terima kasih.',
        ],
        signatureRole: 'Kepala Sekolah',
        signatureName: values.penandatangan?.trim() || '........................................',
        signatureNip: values.nip_penandatangan?.trim() || '',
        signaturePlaceDate: `${ctx.schoolCity || 'Jelu Air'}, ${ctx.formattedDate}`,
      };
    },
    buildPlainBody: (values, ctx) =>
      formatStandardPlainBody(getLetterTemplateById('undangan').buildContent(values, ctx)),
    getSummaryTitle: (values) => values.perihal?.trim() || 'Undangan',
  },
  {
    id: 'lainnya',
    name: 'Surat Lainnya',
    shortName: 'Lainnya',
    description: 'Desain surat bebas: pilih judul tengah bergaris bawah + Nomor atau format memo resmi.',
    defaultClassificationCode: '400.3.12.2',
    defaultNumberHint: '400.3.12.2/01/SDN-06/2026',
    fields: [
      {
        key: 'model_header',
        label: 'Model Kepala Surat',
        type: 'select',
        options: [
          'Judul Tengah + Nomor',
          'Memo Resmi (Nomor / Perihal / Kepada)',
        ],
        required: true,
        helperText: 'Pilih "Judul Tengah + Nomor" untuk format seperti SURAT REKOMENDASI, SURAT PERNYATAAN, BERITA ACARA, dll.',
      },
      {
        key: 'judul_surat',
        label: 'Judul Surat (Huruf Kapital)',
        type: 'text',
        placeholder: 'Contoh: SURAT REKOMENDASI / SURAT PERNYATAAN',
        suggestions: [
          'SURAT REKOMENDASI',
          'SURAT PERNYATAAN',
          'SURAT EDARAN',
          'SURAT KUASA',
          'BERITA ACARA',
          'SURAT PENGANTAR',
          'SURAT KEPUTUSAN',
        ],
        showWhen: (v) => v.model_header !== 'Memo Resmi (Nomor / Perihal / Kepada)',
        required: false,
      },
      {
        key: 'nomor_surat',
        label: 'Nomor Surat',
        type: 'text',
        placeholder: '400.3.12.1/45/SDN.06/2026',
        required: true,
        halfWidth: true,
      },
      {
        key: 'tanggal_surat',
        label: 'Tanggal Surat',
        type: 'date',
        required: true,
        halfWidth: true,
      },
      {
        key: 'lampiran',
        label: 'Lampiran',
        type: 'text',
        placeholder: '-',
        halfWidth: true,
        showWhen: (v) => v.model_header === 'Memo Resmi (Nomor / Perihal / Kepada)',
      },
      {
        key: 'perihal',
        label: 'Perihal',
        type: 'text',
        placeholder: 'Contoh: Permohonan Bantuan / Pemberitahuan',
        required: true,
        halfWidth: true,
        showWhen: (v) => v.model_header === 'Memo Resmi (Nomor / Perihal / Kepada)',
      },
      {
        key: 'penerima',
        label: 'Penerima (Kepada Yth.)',
        type: 'textarea',
        rows: 2,
        placeholder: 'Contoh: Kepala Dinas Pendidikan dan Kebudayaan\nKabupaten Sambas',
        required: true,
        showWhen: (v) => v.model_header === 'Memo Resmi (Nomor / Perihal / Kepada)',
      },
      {
        key: 'sapaan',
        label: 'Sapaan Pembuka (Opsional)',
        type: 'text',
        placeholder: 'Kosongkan bila tidak perlu, atau isi: Dengan hormat,',
        suggestions: ['Dengan hormat,', 'Assalamu’alaikum Warahmatullahi Wabarakatuh,'],
        required: false,
      },
      {
        key: 'paragraf_pembuka',
        label: 'Paragraf Pembuka (Opsional)',
        type: 'textarea',
        rows: 2,
        placeholder: 'Contoh: Yang bertanda tangan di bawah ini :',
        required: false,
      },
      {
        key: 'rincian_titik_dua',
        label: 'Daftar Rincian Label : Isi (Opsional)',
        type: 'textarea',
        rows: 3,
        placeholder: 'Satu baris per data, pisahkan dengan tanda titik dua (:)\nNama : ...\nNIP : ...\nJabatan : ...',
        helperText: 'Otomatis dirapikan sejajar dengan tanda titik dua (:) di pratinjau maupun PDF.',
        required: false,
      },
      {
        key: 'isi_utama',
        label: 'Isi Utama Surat',
        type: 'textarea',
        rows: 5,
        placeholder: 'Tulis isi pokok surat secara bebas. Tekan Enter 2 kali untuk membuat paragraf baru...',
        required: false,
      },
      {
        key: 'paragraf_penutup',
        label: 'Paragraf Penutup (Opsional)',
        type: 'textarea',
        rows: 2,
        placeholder: 'Contoh: Demikian surat ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
        required: false,
      },
      {
        key: 'jabatan_penandatangan',
        label: 'Jabatan Penandatangan',
        type: 'text',
        placeholder: 'Kepala Sekolah / Plt. Kepala Sekolah',
        halfWidth: true,
      },
      {
        key: 'penandatangan',
        label: 'Penandatangan',
        type: 'text',
        placeholder: 'Nama Kepala Sekolah / pejabat',
        required: true,
        halfWidth: true,
        quickPick: 'signer',
      },
      {
        key: 'nip_penandatangan',
        label: 'NIP Penandatangan',
        type: 'text',
        placeholder: 'Opsional (19XXXXXXXXXXXXXXXX)',
        halfWidth: true,
      },
    ],
    defaultValues: {
      model_header: 'Judul Tengah + Nomor',
      judul_surat: '',
      nomor_surat: '400.3.12.1/45/SDN.06/2026',
      tanggal_surat: getTodayIso(),
      lampiran: '-',
      perihal: 'Pemberitahuan',
      penerima: 'Bapak/Ibu / Pimpinan Instansi\ndi Tempat',
      sapaan: '',
      paragraf_pembuka: '',
      rincian_titik_dua: '',
      isi_utama: '',
      paragraf_penutup:
        'Demikian surat ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
      jabatan_penandatangan: 'Kepala Sekolah',
      penandatangan: '',
      nip_penandatangan: '',
    },
    buildContent: (values, ctx) => {
      const isMemo = values.model_header === 'Memo Resmi (Nomor / Perihal / Kepada)';
      const recipientLines = (values.penerima || 'Bapak/Ibu\ndi Tempat')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const opening = values.paragraf_pembuka?.trim();
      const body = values.isi_utama?.trim();
      const closing = values.paragraf_penutup?.trim();
      const greeting = values.sapaan?.trim() || (isMemo ? 'Dengan hormat,' : '');

      const detailRows: LetterKeyValueRow[] = (values.rincian_titik_dua || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const colonIdx = line.indexOf(':');
          if (colonIdx === -1) {
            return { label: line, value: '' };
          }
          return {
            label: line.slice(0, colonIdx).trim(),
            value: line.slice(colonIdx + 1).trim(),
          };
        })
        .filter((r) => r.label.length > 0);

      const nomorVal = values.nomor_surat?.trim() || '400.3.12.1/45/SDN.06/2026';
      const titleVal = (
        values.judul_surat?.trim() ||
        values.perihal?.trim() ||
        'JUDUL SURAT'
      ).toUpperCase();

      const commonBody = {
        greeting: greeting || undefined,
        openingParagraphs: opening ? opening.split(/\n{2,}/) : [],
        detailRows: detailRows.length > 0 ? detailRows : undefined,
        middleParagraphs: body ? body.split(/\n{2,}/) : [],
        closingParagraphs: closing ? closing.split(/\n{2,}/) : [],
        signatureRole: values.jabatan_penandatangan?.trim() || 'Kepala Sekolah',
        signatureName: values.penandatangan?.trim() || '........................................',
        signatureNip: values.nip_penandatangan?.trim() || '',
        signaturePlaceDate: `${ctx.schoolCity || 'Jelu Air'}, ${ctx.formattedDate}`,
      };

      if (isMemo) {
        return {
          layout: 'official-memo',
          memoRows: [
            { label: 'Nomor', value: nomorVal },
            { label: 'Lampiran', value: values.lampiran?.trim() || '-' },
            { label: 'Perihal', value: values.perihal?.trim() || 'Pemberitahuan' },
          ],
          recipientLines: recipientLines.length > 0 ? recipientLines : ['Bapak/Ibu', 'di Tempat'],
          ...commonBody,
        };
      }

      return {
        layout: 'centered-title',
        title: titleVal,
        subtitleNomor: `Nomor : ${nomorVal}`,
        ...commonBody,
      };
    },
    buildPlainBody: (values, ctx) =>
      formatStandardPlainBody(getLetterTemplateById('lainnya').buildContent(values, ctx)),
    getSummaryTitle: (values) =>
      values.model_header === 'Memo Resmi (Nomor / Perihal / Kepada)'
        ? values.perihal?.trim() || 'Surat Lainnya'
        : values.judul_surat?.trim() || values.perihal?.trim() || 'Surat Lainnya',
  },
];

export function getLetterTemplateById(id: LetterTemplateId): LetterTemplateDefinition {
  return LETTER_TEMPLATES.find((t) => t.id === id) || LETTER_TEMPLATES[0];
}
