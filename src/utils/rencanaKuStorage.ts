export type RencanaSemester = '1' | '2';

export interface RencanaIdentity {
  satuanPendidikan: string;
  mataPelajaran: string;
  faseKelas: string;
  tahunAjaran: string;
  namaGuru: string;
  nipGuru: string;
}

export interface CpItem {
  id: string;
  elemen: string;
  fase: string;
  teksCp: string;
  createdAt: number;
}

export interface TpItem {
  id: string;
  cpId: string;
  kodeTp: string;
  deskripsiTp: string;
  alokasiJp: number;
  semester: RencanaSemester;
  keterangan: string;
  createdAt: number;
}

/**
 * Distribution map for a single TP/ATP row in Promes:
 * key format: `${monthIndex}-${weekNumber}` where monthIndex is 0..5 and weekNumber is 1..5
 */
export interface PromesRowAllocation {
  weeks: Record<string, number>;
  keterangan: string;
}

export interface RencanaKuData {
  version: number;
  identity: RencanaIdentity;
  cpItems: CpItem[];
  tpItems: TpItem[]; // Ordered array defining the ATP sequence (index 0 => ATP-1, etc.)
  promesAllocations: Record<string, PromesRowAllocation>;
}

export const RENCANAKU_STORAGE_KEY = 'si_nyiur_rencanaku_v1';
export const RENCANAKU_SCHEMA_VERSION = 2;
export const DEFAULT_SATUAN_PENDIDIKAN = 'SDN 06 NYIUR MELAMBAI';

export const SEMESTER_MONTHS: Record<RencanaSemester, ReadonlyArray<string>> = {
  '1': ['Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
  '2': ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni'],
};

export const SEMESTER_LABELS: Record<RencanaSemester, { short: string; long: string; range: string }> = {
  '1': { short: 'Semester 1 (Ganjil)', long: 'Semester 1 - Ganjil', range: 'Juli – Desember' },
  '2': { short: 'Semester 2 (Genap)', long: 'Semester 2 - Genap', range: 'Januari – Juni' },
};

export const WEEKS_PER_MONTH = [1, 2, 3, 4, 5] as const;

export const SD_FASE_OPTIONS: ReadonlyArray<string> = [
  'Fase A',
  'Fase B',
  'Fase C',
];

export const SD_SUBJECT_SUGGESTIONS: ReadonlyArray<string> = [
  'Matematika',
  'Bahasa Indonesia',
  'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
  'Pendidikan Pancasila',
  'Pendidikan Agama Islam dan Budi Pekerti',
  'PJOK (Pendidikan Jasmani, Olahraga, dan Kesehatan)',
  'Seni Musik',
  'Seni Rupa',
  'Seni Tari',
  'Seni Teater',
  'Bahasa Inggris',
  'Koding dan Kecerdasan Artifisial',
  'Muatan Lokal / Bahasa Daerah',
];

export const SD_FASE_KELAS_SUGGESTIONS: ReadonlyArray<string> = [
  'Fase A / Kelas I',
  'Fase A / Kelas II',
  'Fase B / Kelas III',
  'Fase B / Kelas IV',
  'Fase C / Kelas V',
  'Fase C / Kelas VI',
];

export function makePromesWeekKey(monthIndex: number, weekNumber: number): string {
  return `${monthIndex}-${weekNumber}`;
}

export function createRencanaId(prefix: 'cp' | 'tp'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getAtpCode(indexZeroBased: number): string {
  return `ATP-${indexZeroBased + 1}`;
}

export function createEmptyRencanaKuData(defaults?: {
  tahunAjaran?: string;
  namaGuru?: string;
  nipGuru?: string;
}): RencanaKuData {
  return {
    version: RENCANAKU_SCHEMA_VERSION,
    identity: {
      satuanPendidikan: DEFAULT_SATUAN_PENDIDIKAN,
      mataPelajaran: '',
      faseKelas: '',
      tahunAjaran: defaults?.tahunAjaran || '2025/2026',
      namaGuru: defaults?.namaGuru || '',
      nipGuru: defaults?.nipGuru || '',
    },
    cpItems: [],
    tpItems: [],
    promesAllocations: {},
  };
}

/**
 * 1 Contoh Data Awal Lokal (Seed Data) — Matematika Fase B / Kelas IV
 * Dapat di-reset atau dikosongkan kapan saja oleh pengguna.
 */
export function createSeedRencanaKuData(defaults?: {
  tahunAjaran?: string;
  namaGuru?: string;
  nipGuru?: string;
}): RencanaKuData {
  const now = Date.now();
  return {
    version: RENCANAKU_SCHEMA_VERSION,
    identity: {
      satuanPendidikan: DEFAULT_SATUAN_PENDIDIKAN,
      mataPelajaran: 'Matematika',
      faseKelas: 'Fase B / Kelas IV',
      tahunAjaran: defaults?.tahunAjaran || '2025/2026',
      namaGuru: defaults?.namaGuru || '',
      nipGuru: defaults?.nipGuru || '',
    },
    cpItems: [
      {
        id: 'seed_cp_bilangan',
        elemen: 'Bilangan',
        fase: 'Fase B',
        teksCp:
          'Peserta didik menunjukkan pemahaman dan intuisi bilangan (number sense) pada bilangan cacah sampai 10.000, dapat membaca, menulis, menentukan nilai tempat, membandingkan, serta melakukan operasi penjumlahan, pengurangan, perkalian, dan pembagian bilangan cacah.',
        createdAt: now,
      },
      {
        id: 'seed_cp_pengukuran',
        elemen: 'Pengukuran',
        fase: 'Fase B',
        teksCp:
          'Peserta didik dapat mengukur panjang dan berat benda menggunakan satuan baku, menentukan hubungan antar-satuan baku panjang (cm, m), serta mengukur dan mengestimasi luas dan volume menggunakan satuan tidak baku dan satuan baku.',
        createdAt: now + 1,
      },
    ],
    tpItems: [
      {
        id: 'seed_tp_1',
        cpId: 'seed_cp_bilangan',
        kodeTp: 'TP-4.1',
        deskripsiTp:
          'Membaca, menulis, menentukan nilai tempat, serta membandingkan dan mengurutkan bilangan cacah sampai 10.000.',
        alokasiJp: 15,
        semester: '1',
        keterangan: 'Termasuk asesmen diagnostik awal',
        createdAt: now + 2,
      },
      {
        id: 'seed_tp_2',
        cpId: 'seed_cp_bilangan',
        kodeTp: 'TP-4.2',
        deskripsiTp:
          'Menyelesaikan masalah kontekstual yang melibatkan operasi hitung penjumlahan, pengurangan, perkalian, dan pembagian bilangan cacah.',
        alokasiJp: 20,
        semester: '1',
        keterangan: 'Projek belanja sederhana & asesmen sumatif',
        createdAt: now + 3,
      },
      {
        id: 'seed_tp_3',
        cpId: 'seed_cp_pengukuran',
        kodeTp: 'TP-4.3',
        deskripsiTp:
          'Mengukur panjang dan berat benda di sekitar kelas menggunakan satuan baku (cm, m, gram, kg) serta menentukan konversinya.',
        alokasiJp: 15,
        semester: '2',
        keterangan: 'Praktik pengukuran langsung',
        createdAt: now + 4,
      },
      {
        id: 'seed_tp_4',
        cpId: 'seed_cp_pengukuran',
        kodeTp: 'TP-4.4',
        deskripsiTp:
          'Mengestimasi dan menghitung luas persegi dan persegi panjang menggunakan satuan tidak baku maupun satuan baku (cm²).',
        alokasiJp: 10,
        semester: '2',
        keterangan: 'Termasuk asesmen akhir semester',
        createdAt: now + 5,
      },
    ],
    promesAllocations: {
      seed_tp_1: {
        weeks: { '0-3': 5, '0-4': 5, '1-1': 5 },
        keterangan: 'Juli M1–M2 MPLS & pengenalan kelas',
      },
      seed_tp_2: {
        weeks: { '1-2': 5, '1-3': 5, '1-4': 5, '2-1': 5 },
        keterangan: 'Pekan sumatif tengah semester di Sept M3',
      },
      seed_tp_3: {
        weeks: { '0-2': 5, '0-3': 5, '1-1': 5 },
        keterangan: 'Praktik mengukur benda kelas',
      },
      seed_tp_4: {
        weeks: { '2-1': 5, '2-2': 5 },
        keterangan: 'Libur awal puasa menyesuaikan kaldik',
      },
    },
  };
}

interface LegacyProtaItem {
  id: string;
  semester: RencanaSemester;
  acuanMateri?: string;
  tujuanPembelajaran?: string;
  alokasiJp?: number;
  keterangan?: string;
  createdAt?: number;
}

/**
 * Safely parses & migrates either v2 (CP/TP/ATP) or legacy v1 (protaItems) payloads.
 */
export function parseAndMigrateRencanaKuPayload(
  raw: unknown,
  defaults?: { tahunAjaran?: string; namaGuru?: string; nipGuru?: string }
): RencanaKuData | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Record<string, unknown>;
  const empty = createEmptyRencanaKuData(defaults);

  const identityRaw = (parsed.identity && typeof parsed.identity === 'object'
    ? parsed.identity
    : {}) as Partial<RencanaIdentity>;

  const identity: RencanaIdentity = {
    satuanPendidikan:
      typeof identityRaw.satuanPendidikan === 'string' && identityRaw.satuanPendidikan.trim()
        ? identityRaw.satuanPendidikan
        : DEFAULT_SATUAN_PENDIDIKAN,
    mataPelajaran: typeof identityRaw.mataPelajaran === 'string' ? identityRaw.mataPelajaran : '',
    faseKelas: typeof identityRaw.faseKelas === 'string' ? identityRaw.faseKelas : '',
    tahunAjaran:
      typeof identityRaw.tahunAjaran === 'string' && identityRaw.tahunAjaran.trim()
        ? identityRaw.tahunAjaran
        : empty.identity.tahunAjaran,
    namaGuru:
      typeof identityRaw.namaGuru === 'string' ? identityRaw.namaGuru : empty.identity.namaGuru,
    nipGuru:
      typeof identityRaw.nipGuru === 'string' ? identityRaw.nipGuru : empty.identity.nipGuru,
  };

  // Parse Promes allocations safely
  const promesAllocations: Record<string, PromesRowAllocation> = {};
  if (parsed.promesAllocations && typeof parsed.promesAllocations === 'object') {
    Object.entries(parsed.promesAllocations as Record<string, unknown>).forEach(([rowId, alloc]) => {
      if (!alloc || typeof alloc !== 'object') return;
      const allocObj = alloc as { weeks?: unknown; keterangan?: unknown };
      const weeks: Record<string, number> = {};
      if (allocObj.weeks && typeof allocObj.weeks === 'object') {
        Object.entries(allocObj.weeks as Record<string, unknown>).forEach(([wk, val]) => {
          const num = Number(val);
          if (Number.isFinite(num) && num > 0) {
            weeks[wk] = num;
          }
        });
      }
      promesAllocations[rowId] = {
        weeks,
        keterangan: typeof allocObj.keterangan === 'string' ? allocObj.keterangan : '',
      };
    });
  }

  // v2 schema: cpItems & tpItems
  if (Array.isArray(parsed.cpItems) || Array.isArray(parsed.tpItems)) {
    const cpItems: CpItem[] = Array.isArray(parsed.cpItems)
      ? parsed.cpItems
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'))
          .map((item) => ({
            id: String(item.id),
            elemen: typeof item.elemen === 'string' ? item.elemen : 'Umum',
            fase: typeof item.fase === 'string' ? item.fase : 'Fase B',
            teksCp: typeof item.teksCp === 'string' ? item.teksCp : '',
            createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now(),
          }))
      : [];

    const tpItems: TpItem[] = Array.isArray(parsed.tpItems)
      ? parsed.tpItems
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'))
          .map((item, idx) => ({
            id: String(item.id),
            cpId: typeof item.cpId === 'string' ? item.cpId : '',
            kodeTp:
              typeof item.kodeTp === 'string' && item.kodeTp.trim()
                ? item.kodeTp
                : `TP-${idx + 1}`,
            deskripsiTp: typeof item.deskripsiTp === 'string' ? item.deskripsiTp : '',
            alokasiJp:
              Number.isFinite(Number(item.alokasiJp)) && Number(item.alokasiJp) >= 0
                ? Number(item.alokasiJp)
                : 0,
            semester: item.semester === '2' ? '2' : '1',
            keterangan: typeof item.keterangan === 'string' ? item.keterangan : '',
            createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now(),
          }))
      : [];

    return {
      version: RENCANAKU_SCHEMA_VERSION,
      identity,
      cpItems,
      tpItems,
      promesAllocations,
    };
  }

  // Backward-compatible migration from v1 (protaItems)
  if (Array.isArray(parsed.protaItems)) {
    const cpByKey = new Map<string, CpItem>();
    const cpItems: CpItem[] = [];
    const tpItems: TpItem[] = [];

    (parsed.protaItems as LegacyProtaItem[]).forEach((legacy, idx) => {
      if (!legacy || typeof legacy !== 'object' || typeof legacy.id !== 'string') return;
      const acuan = (legacy.acuanMateri || 'Capaian Pembelajaran').trim();
      const key = acuan.toLowerCase();
      let cp = cpByKey.get(key);
      if (!cp) {
        cp = {
          id: createRencanaId('cp'),
          elemen: acuan.slice(0, 48),
          fase: identity.faseKelas.match(/Fase\s+[A-C]/i)?.[0] || 'Fase B',
          teksCp: acuan,
          createdAt: legacy.createdAt || Date.now(),
        };
        cpByKey.set(key, cp);
        cpItems.push(cp);
      }
      tpItems.push({
        id: legacy.id,
        cpId: cp.id,
        kodeTp: `TP-${idx + 1}`,
        deskripsiTp: typeof legacy.tujuanPembelajaran === 'string' ? legacy.tujuanPembelajaran : '',
        alokasiJp:
          Number.isFinite(Number(legacy.alokasiJp)) && Number(legacy.alokasiJp) >= 0
            ? Number(legacy.alokasiJp)
            : 0,
        semester: legacy.semester === '2' ? '2' : '1',
        keterangan: typeof legacy.keterangan === 'string' ? legacy.keterangan : '',
        createdAt: legacy.createdAt || Date.now(),
      });
    });

    return {
      version: RENCANAKU_SCHEMA_VERSION,
      identity,
      cpItems,
      tpItems,
      promesAllocations,
    };
  }

  return null;
}

export function loadRencanaKuData(defaults?: {
  tahunAjaran?: string;
  namaGuru?: string;
  nipGuru?: string;
}): RencanaKuData {
  try {
    const raw = window.localStorage.getItem(RENCANAKU_STORAGE_KEY);
    if (!raw) {
      // First time opening RencanaKu: provide 1 local seed example
      return createSeedRencanaKuData(defaults);
    }
    const parsed = JSON.parse(raw);
    const migrated = parseAndMigrateRencanaKuPayload(parsed, defaults);
    return migrated || createSeedRencanaKuData(defaults);
  } catch {
    return createSeedRencanaKuData(defaults);
  }
}

export function saveRencanaKuData(data: RencanaKuData): boolean {
  try {
    window.localStorage.setItem(RENCANAKU_STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function sumPromesRowWeeks(allocation?: PromesRowAllocation): number {
  if (!allocation) return 0;
  let total = 0;
  for (let m = 0; m < 6; m++) {
    for (const w of WEEKS_PER_MONTH) {
      const val = Number(allocation.weeks[makePromesWeekKey(m, w)] || 0);
      if (Number.isFinite(val) && val > 0) {
        total += val;
      }
    }
  }
  return total;
}

export function formatRencanaBackupFilename(identity: RencanaIdentity): string {
  const safeMapel = (identity.mataPelajaran || 'Mapel')
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 32);
  const safeTa = (identity.tahunAjaran || 'TA').replace(/[^\w-]/g, '-');
  return `RencanaKu_Backup_${safeMapel}_${safeTa}.json`;
}
