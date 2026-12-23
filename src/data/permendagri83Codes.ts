export interface PermendagriCodeItem {
  code: string;
  label: string;
  group: string;
  note?: string;
  priority?: boolean;
}

/**
 * Referensi Kode Klasifikasi Arsip berdasarkan
 * Peraturan Menteri Dalam Negeri (Permendagri) Nomor 83 Tahun 2022
 * tentang Kode Klasifikasi Arsip di Lingkungan Kementerian Dalam Negeri dan Pemerintah Daerah.
 * Fokus pada kelompok kode yang relevan dengan administrasi sekolah dasar (SD).
 */
export const PERMENDAGRI_83_GROUPS = [
  'Semua',
  'Favorit Sekolah',
  '000 Umum',
  '400.3 Pendidikan',
  '400.7 Keterangan / Kesehatan',
  '800.1 Kepegawaian',
  '900 Keuangan',
  '100/500/600/700 Lainnya',
] as const;

export type PermendagriGroupFilter = (typeof PERMENDAGRI_83_GROUPS)[number];

export const PERMENDAGRI_83_CODES: ReadonlyArray<PermendagriCodeItem> = [
  // Kode Favorit / Acuan Utama SDN 06 Nyiur Melambai
  {
    code: '800.1.11.1',
    label: 'Surat Perintah Dinas / Surat Tugas',
    group: '800.1 Kepegawaian',
    note: 'Acuan utama Surat Tugas',
    priority: true,
  },
  {
    code: '400.7.22.1',
    label: 'Surat Keterangan',
    group: '400.7 Keterangan / Kesehatan',
    note: 'Acuan sekolah (di lampiran Permendagri 83/2022, rumpun 400.7 adalah Kesehatan)',
    priority: true,
  },
  {
    code: '400.3.12.1',
    label: 'Data peserta didik, pendidik dan tenaga kependidikan',
    group: '400.3 Pendidikan',
    note: 'Acuan Surat Pindah, Rekomendasi & Keterangan Siswa/PTK',
    priority: true,
  },
  {
    code: '400.3.12.2',
    label: 'Data satuan pendidikan dan proses pembelajaran',
    group: '400.3 Pendidikan',
    note: 'Acuan profil sekolah, kurikulum & laporan KBM',
    priority: true,
  },

  // 000 - UMUM
  {
    code: '000.1',
    label: 'Ketatausahaan dan Kerumahtanggaan',
    group: '000 Umum',
  },
  {
    code: '000.1.2',
    label: 'Persuratan / Naskah Dinas',
    group: '000 Umum',
  },
  {
    code: '000.1.3',
    label: 'Kearsipan',
    group: '000 Umum',
  },
  {
    code: '000.1.5',
    label: 'Keprotokolan, Undangan & Upacara',
    group: '000 Umum',
  },
  {
    code: '000.2',
    label: 'Perlengkapan & Pengadaan Barang/Jasa',
    group: '000 Umum',
  },
  {
    code: '000.4',
    label: 'Perpustakaan',
    group: '000 Umum',
  },
  {
    code: '000.7',
    label: 'Perencanaan',
    group: '000 Umum',
  },
  {
    code: '000.8',
    label: 'Organisasi dan Tata Laksana',
    group: '000 Umum',
  },
  {
    code: '000.9',
    label: 'Penelitian, Pengkajian & Pengembangan',
    group: '000 Umum',
  },

  // 400.3 - PENDIDIKAN
  {
    code: '400.3',
    label: 'Pendidikan (Rumpun Utama)',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.1',
    label: 'Kebijakan di Bidang Pendidikan',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.2',
    label: 'Pendidikan Anak Usia Dini (PAUD)',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.3',
    label: 'Pendidikan Dasar (SD / SMP)',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.4',
    label: 'Pendidik dan Tenaga Kependidikan (Pelatihan / Kursus)',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.5',
    label: 'Kurikulum dan Pembelajaran',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.6',
    label: 'Kelembagaan & Akreditasi Satuan Pendidikan',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.7',
    label: 'Sarana dan Prasarana Pendidikan',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.8',
    label: 'Kesiswaan, Pembinaan Bakat & Ekstrakurikuler',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.9',
    label: 'Bantuan Pendidikan / Beasiswa / PIP',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.10',
    label: 'Penilaian, Evaluasi & Ujian',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.11',
    label: 'Pendidikan Khusus / Layanan Inklusif',
    group: '400.3 Pendidikan',
  },
  {
    code: '400.3.12',
    label: 'Data dan Statistik Pendidikan',
    group: '400.3 Pendidikan',
  },

  // 400.7 - KESEHATAN (Catatan: 400.7.22.1 dipakai sekolah utk surat keterangan)
  {
    code: '400.7',
    label: 'Kesehatan (Rumpun Utama Permendagri 83/2022)',
    group: '400.7 Keterangan / Kesehatan',
  },

  // 800.1 - KEPEGAWAIAN / SDM
  {
    code: '800.1',
    label: 'Sumber Daya Manusia / Kepegawaian ASN',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.1',
    label: 'Penyusunan dan Penetapan Kebutuhan ASN',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.2',
    label: 'Formasi dan Pengadaan Pegawai',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.3',
    label: 'Mutasi Pegawai (Kenaikan Pangkat / Golongan / Jabatan)',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.4',
    label: 'Pengembangan Karier (SKP, Angka Kredit, Penyesuaian Ijazah)',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.5',
    label: 'Pengembangan Kompetensi / Diklat Pegawai',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.7',
    label: 'Pembinaan Disiplin & Kode Etik Pegawai',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.8',
    label: 'Kesejahteraan Pegawai',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.9',
    label: 'Pemberhentian dan Pensiun',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.11',
    label: 'Administrasi Pegawai',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.11.2',
    label: 'Cuti Pegawai',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.11.3',
    label: 'Kenaikan Gaji Berkala (KGB)',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.11.4',
    label: 'Kartu Pegawai / Karis / Karsu',
    group: '800.1 Kepegawaian',
  },
  {
    code: '800.1.11.5',
    label: 'DUK dan Data Induk Pegawai',
    group: '800.1 Kepegawaian',
  },

  // 900 - KEUANGAN
  {
    code: '900.1.1',
    label: 'Anggaran (RKA / RKAS / BOS)',
    group: '900 Keuangan',
  },
  {
    code: '900.1.2',
    label: 'Perbendaharaan',
    group: '900 Keuangan',
  },
  {
    code: '900.1.3',
    label: 'Akuntansi dan Pelaporan Keuangan / SPJ',
    group: '900 Keuangan',
  },
  {
    code: '900.1.4',
    label: 'Verifikasi dan Perpajakan',
    group: '900 Keuangan',
  },

  // LAINNYA (Ringkasan Rumpun Utama)
  {
    code: '100',
    label: 'Pemerintahan (Umum, Otonomi Daerah, Hukum)',
    group: '100/500/600/700 Lainnya',
  },
  {
    code: '500',
    label: 'Perekonomian',
    group: '100/500/600/700 Lainnya',
  },
  {
    code: '600',
    label: 'Pekerjaan Umum & Ketenagakerjaan',
    group: '100/500/600/700 Lainnya',
  },
  {
    code: '700',
    label: 'Pengawasan / Inspektorat / Audit',
    group: '100/500/600/700 Lainnya',
  },
];
