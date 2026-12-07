export interface ModulRequestBody {
  namaPenyusun?: string;
  nipPenyusun?: string;
  namaSekolah?: string;
  namaKepalaSekolah?: string;
  nipKepalaSekolah?: string;
  tahunPenyusunan?: string;
  semester?: string;
  faseKelas?: string;
  mataPelajaran?: string;
  bab?: string;
  topikMateri?: string;
  alokasiWaktu?: string;
  modelPembelajaran?: string;
  profilPancasila?: string[];
  tujuanPembelajaran?: string;
  catatanTambahan?: string;
  stream?: boolean;
}

export type ModulAssistAction =
  | 'improve_text'
  | 'generate_tujuan'
  | 'generate_mcq_5';

export interface ModulAssistRequestBody {
  action?: ModulAssistAction;
  text?: string;
  targetField?: 'tujuan' | 'catatan' | 'modul_text';
  faseKelas?: string;
  mataPelajaran?: string;
  bab?: string;
  topikMateri?: string;
  modelPembelajaran?: string;
  semester?: string;
}

export function getFaseGuidance(faseKelas: string): string {
  if (faseKelas.includes('Fase A')) {
    return 'Fase A (Kelas 1-2 SD, usia 6-8 tahun): Gunakan bahasa sederhana, konkret, hangat, visual, kegiatan bermain sambil belajar/bercerita/peraga benda nyata, serta soal & LKPD dengan instruksi singkat ramah anak.';
  }
  if (faseKelas.includes('Fase B')) {
    return 'Fase B (Kelas 3-4 SD, usia 8-10 tahun): Gunakan pendekatan kontekstual, pengamatan langsung/percobaan sederhana, diskusi kelompok kecil terpandu, soal cerita kontekstual, dan LKPD bertahap.';
  }
  return 'Fase C (Kelas 5-6 SD, usia 10-12 tahun): Gunakan pemecahan masalah bertingkat, investigasi/analisis konsep, presentasi kelompok, soal penalaran (HOTS ringan), dan LKPD berbasis proyek/studi kasus.';
}

function safeStr(val?: string, fallback = '-'): string {
  return typeof val === 'string' && val.trim() ? val.trim() : fallback;
}

export function buildModulPrompt(body: ModulRequestBody): {
  systemInstruction: string;
  userPrompt: string;
} {
  const profilList =
    Array.isArray(body.profilPancasila) && body.profilPancasila.length > 0
      ? body.profilPancasila.join(', ')
      : 'Bernalar Kritis, Bergotong Royong';
  const faseKelas = safeStr(body.faseKelas, 'Fase B - Kelas 4');
  const faseGuidance = getFaseGuidance(faseKelas);
  const modelName = safeStr(body.modelPembelajaran, 'Problem-Based Learning (PBL)');
  const topik = safeStr(body.topikMateri);
  const alokasi = safeStr(body.alokasiWaktu, '2 x 35 Menit (1 Pertemuan)');

  const systemInstruction = `Anda adalah Pakar Kurikulum Merdeka Sekolah Dasar (Kemendikbudristek RI) dan Guru Penggerak SD berpengalaman.
Tugas Anda adalah menyusun **Modul Ajar Kurikulum Merdeka Jenjang SD** yang SANGAT RINCI, LENGKAP, MENDALAM, operasional, mudah langsung dipraktikkan guru di kelas, selaras dengan **Buku Panduan Guru dan Buku Siswa Kurikulum Merdeka SD Edisi Revisi Terbaru (Kemendikbudristek RI)**, sesuai perkembangan psikologis peserta didik SD, dan rapi saat dicetak.

ATURAN FORMAT & ISI KETAT:
1. Mulai dokumen LANGSUNG dari heading \`## I. INFORMASI UMUM\` (jangan tulis judul H1 \`# MODUL AJAR KURIKULUM MERDEKA\` karena kop dokumen sudah ditampilkan oleh aplikasi).
2. Gunakan Markdown standar yang bersih: \`##\`, \`###\`, \`####\`, daftar bernomor/poin, blockquote (\`>\`), dan tabel Markdown GFM yang valid (\`| Header 1 | Header 2 |\` diikuti \`| --- | --- |\`).
3. Setiap baris tabel harus memiliki jumlah kolom yang persis sama dengan header, tanpa tag HTML mentah seperti \`<br>\` atau \`<ul>\` di dalam sel tabel (gunakan teks ringkas dipisahkan titik koma atau nomor 1), 2), 3)).
4. JANGAN membungkus seluruh dokumen dalam blok kode \`\`\`markdown.
5. JANGAN mencantumkan Nama Kepala Sekolah maupun NIP Kepala Sekolah di dalam kotak/tabel Identitas Modul maupun di isi modul.
6. Akhiri dokumen tepat setelah bagian **Daftar Pustaka**. JANGAN membuat bagian Lembar Pengesahan atau tabel tanda tangan di akhir Markdown karena aplikasi menampilkannya otomatis dengan data resmi.
7. Berikan penjelasan operasional yang kaya dan spesifik pada setiap sub-bagian serta pastikan materi, alur tujuan pembelajaran, aktivitas inti, dan asesmen sejalan dengan Buku Guru dan Buku Siswa Kurikulum Merdeka SD Edisi Revisi Terbaru — hindari kalimat umum agar guru langsung siap mengajar.
8. ATURAN PENULISAN MATEMATIKA & ANGKA (WAJIB):
   - DILARANG KERAS menggunakan sintaks LaTeX/TeX seperti \`$...$\`, \`$$...$$\`, \`\\frac{...}{...}\`, \`\\times\`, \`\\div\`, \`\\sqrt\`, \`^{2}\`, atau simbol bintang \`*\` sebagai tanda kali.
   - Gunakan selalu simbol matematika Unicode yang langsung terbaca jelas saat dicetak atau diekspor ke Word: tanda kali \`×\` (contoh: \`4 × 5 = 20\`), tanda bagi \`÷\` (contoh: \`24 ÷ 6 = 4\`), tanda per/pecahan bersih \`a/b\` atau pecahan campuran \`2 1/4\` (contoh: \`1/2 + 1/4 = 3/4\`), pangkat \`²\` atau \`³\` (contoh: \`cm²\`, \`cm³\`), akar \`√\`, derajat \`°\`, serta \`≤\`, \`≥\`, \`≠\`, \`≈\`, \`π\`.
   - Verifikasi seluruh langkah berhitung, angka pada contoh soal, LKPD, rubrik, evaluasi, dan kunci jawaban agar 100% akurat dan konsisten secara matematis.`;

  const userPrompt = `Susunlah Modul Ajar Kurikulum Merdeka Sekolah Dasar yang SANGAT RINCI, LENGKAP, sistematis, dan siap cetak berdasarkan parameter berikut:

- **Nama Guru**: ${safeStr(body.namaPenyusun)}
- **NIP Guru**: ${safeStr(body.nipPenyusun, '-')}
- **Institusi / Nama Sekolah (SD)**: ${safeStr(body.namaSekolah)}
- **Tahun Penyusunan**: ${safeStr(body.tahunPenyusunan, '2026/2027')}
- **Semester**: ${safeStr(body.semester, 'Ganjil')}
- **Jenjang**: Sekolah Dasar (SD)
- **Fase & Kelas**: ${faseKelas}
- **Karakteristik Fase**: ${faseGuidance}
- **Mata Pelajaran**: ${safeStr(body.mataPelajaran)}
- **Bab**: ${safeStr(body.bab, 'Sesuaikan dengan materi')}
- **Topik / Materi Pokok**: ${topik}
- **Alokasi Waktu**: ${alokasi}
- **Model Pembelajaran**: ${modelName}
- **Dimensi Profil Pelajar Pancasila**: ${profilList}
- **Tujuan / Capaian Pembelajaran (masukan guru)**: ${safeStr(body.tujuanPembelajaran, 'Rumuskan tujuan pembelajaran yang terukur (menggunakan KKO yang tepat) sesuai Fase/Kelas dan topik materi.')}
- **Catatan Tambahan / Kondisi Kelas**: ${safeStr(body.catatanTambahan, 'Pembelajaran tatap muka reguler di ruang kelas SD.')}

Pastikan seluruh struktur di bawah ini ditulis LENGKAP, MENDALAM, SPESIFIK terhadap topik "${topik}", dan operasional:

## I. INFORMASI UMUM
### A. Identitas Modul
Buat tabel Markdown 2 kolom (\`| Komponen | Keterangan |\`) berisi tepat baris-baris berikut: Nama Guru, NIP Guru, Institusi, Tahun Penyusunan, Semester, Jenjang (SD), Fase / Kelas, Mata Pelajaran, Bab, Topik / Materi Pokok, dan Alokasi Waktu. (DILARANG memasukkan Nama/NIP Kepala Sekolah di sini.)
### B. Kompetensi Awal
Tuliskan minimal 3 kompetensi prasyarat spesifik yang idealnya sudah dimiliki siswa sebelum mempelajari materi ini, beserta catatan singkat pemetaan kesiapan belajar.
### C. Profil Pelajar Pancasila
Jabarkan secara rinci perilaku/sikap konkret yang diamati dan dilatih pada setiap dimensi terpilih (${profilList}) selama aktivitas pembelajaran berlangsung.
### D. Sarana dan Prasarana
Kelompokkan secara rapi ke dalam 4 butir:
1. **Ruang & Pengaturan Kelas** (formasi tempat duduk individu/kelompok yang disarankan).
2. **Alat dan Media Pembelajaran** (papan tulis, kartu/gambar, proyektor/alat peraga konkret).
3. **Sumber Belajar** (Buku Panduan Guru dan Buku Siswa Kurikulum Merdeka SD Edisi Revisi Terbaru terbitan Kemendikbudristek RI, serta lingkungan sekitar).
4. **Perlengkapan Peserta Didik & LKPD** (sesuaikan juga dengan catatan guru jika ada).
### E. Target Peserta Didik & Pendekatan Diferensiasi
Jelaskan strategi penyesuaian layanan (diferensiasi konten, proses, dan produk) untuk:
1. Peserta didik reguler/tipikal.
2. Peserta didik dengan kesulitan belajar (*perlu bimbingan* / scaffolding khusus).
3. Peserta didik dengan pencapaian tinggi (*cepat paham* / tantangan lanjutan).
### F. Model, Pendekatan, dan Metode Pembelajaran
Jelaskan alasan pemilihan model **${modelName}**, jabarkan urutan sintaks resminya secara ringkas, serta sebutkan metode pendukung yang digunakan (misalnya: tanya jawab terpandu, demonstrasi, diskusi kelompok, penugasan terstruktur).

## II. KOMPONEN INTI
### A. Tujuan Pembelajaran dan Indikator Ketercapaian (IKTP)
Rumuskan 3-4 Tujuan Pembelajaran spesifik dan terukur (menggunakan KKO sesuai tingkat kognitif ${faseKelas}) beserta **Indikator Ketercapaian Tujuan Pembelajaran (IKTP)** pada masing-masing tujuan.
### B. Pemahaman Bermakna
Tuliskan 2-3 kalimat pemahaman bermakna yang menjelaskan manfaat langsung topik "${topik}" dalam kehidupan sehari-hari siswa SD.
### C. Pertanyaan Pemantik
Buat 4 pertanyaan terbuka yang komunikatif dan menggugah rasa ingin tahu siswa SD sesuai pengalaman sehari-hari mereka.
### D. Persiapan Pembelajaran
Tuliskan daftar periksa persiapan guru sebelum masuk kelas (4-5 langkah konkret persiapan alat, media, LKPD, dan pengelompokan siswa).
### E. Kegiatan Pembelajaran
Rincikan skenario langkah demi langkah dengan alokasi durasi menit yang totalnya tepat sesuai **${alokasi}**, lengkap dengan **Aktivitas Guru** (termasuk contoh kalimat sapaan/pertanyaan pemandu), **Aktivitas Peserta Didik**, serta catatan **Diferensiasi**:
1. **Kegiatan Pendahuluan** (sebutkan durasi menit): salam pembuka penuh semangat, doa bersama, cek kehadiran dan kesiapan emosional siswa, *ice breaking* / lagu/tepuk penyemangat singkat yang relevan, apersepsi mengaitkan materi sebelumnya, penyampaian pertanyaan pemantik, dan penyampaian tujuan serta alur belajar.
2. **Kegiatan Inti** (sebutkan durasi menit total dan per fase): jabarkan secara rinci tahap demi tahap sesuai **sintaks resmi ${modelName}** (buat sub-heading \`####\` untuk setiap langkah sintaks). Pada tiap langkah tuliskan apa yang dilakukan guru, apa yang dikerjakan siswa, bagaimana siswa berdiskusi/bereksplorasi, dan bentuk bimbingan diferensiasi bagi siswa yang membutuhkan.
3. **Kegiatan Penutup** (sebutkan durasi menit): penyimpulan materi bersama siswa secara interaktif, pengisian refleksi singkat perasaan/pemahaman siswa, umpan balik konstruktif dan apresiasi guru, penugasan tindak lanjut ringan / pesan nilai karakter, serta doa penutup dan salam.
### F. Asesmen (Penilaian)
Sajikan instrumen penilaian lengkap yang siap dipakai guru:
1. **Asesmen Diagnostik (Awal Pembelajaran)**: 3 pertanyaan lisan/singkat pemetaan pemahaman awal beserta panduan pengelompokan tindak lanjut (paham utuh, paham sebagian, belum paham).
2. **Asesmen Formatif (Penilaian Proses, Sikap, & Keterampilan)**: jelaskan teknik observasi selama diskusi/praktik, lengkapi dengan **Tabel Rubrik Penilaian** (\`| Aspek Penilaian | Perlu Bimbingan (1) | Cukup (2) | Baik (3) | Sangat Baik (4) |\`) dengan minimal 3 aspek yang spesifik terhadap topik, serta cantumkan **Rumus Nilai Akhir** (\`Nilai = (Skor Perolehan / Skor Maksimal) x 100\`) dan interval predikat.
3. **Asesmen Sumatif (Evaluasi Akhir)**: buat **8 soal evaluasi lengkap** terdiri dari **5 soal Pilihan Ganda (pilihan A, B, C, D)** dan **3 soal Uraian / Isian Terstruktur** yang sesuai usia ${faseKelas}, lengkap dengan **Kunci Jawaban, Pembahasan Singkat, dan Pedoman Penskoran**.
### G. Pengayaan dan Remedial
Berikan rancangan kegiatan konkret dan terpisah untuk **Kegiatan Pengayaan** (untuk siswa yang sudah mencapai ketuntasan) dan **Kegiatan Remedial** (bimbingan ulang terpandu, tutor sebaya, atau latihan bertahap untuk siswa yang belum tuntas).
### H. Refleksi Peserta Didik dan Guru
1. **Tabel Refleksi Peserta Didik**: buat tabel Markdown berisi 4-5 pernyataan reflektif ramah anak dengan kolom \`| Pernyataan Refleksi | [ ] Ya | [ ] Belum |\`.
2. **Refleksi Guru**: buat 4-5 pertanyaan evaluasi diri bagi guru untuk perbaikan pertemuan berikutnya.

## III. LAMPIRAN
### A. Lembar Kerja Peserta Didik (LKPD)
Susun LKPD lengkap yang langsung siap digandakan dan dikerjakan siswa SD, memuat:
- Judul LKPD yang menarik
- Kotak Identitas (Nama Siswa / Kelompok, Kelas, Hari/Tanggal)
- Tujuan Kegiatan
- Alat dan Bahan yang diperlukan
- Petunjuk Pengerjaan Langkah demi Langkah
- **4 Aktivitas / Soal Terstruktur Bertahap** (mulai dari pengamatan/pemahaman konsep, latihan terpandu, hingga penerapan/kesimpulan pribadi siswa).
### B. Bahan Bacaan Guru dan Peserta Didik
Tulis uraian materi ajar yang mendalam namun komunikatif, runtut, disertai contoh nyata di sekitar siswa ${faseKelas}. Sertakan pula sub-bagian **Rangkuman Materi (Catatan Papan Tulis)** berupa poin-poin inti agar mudah disalin siswa ke buku tulis.
### C. Glosarium
Buat tabel Markdown 2 kolom (\`| Istilah | Arti Sederhana untuk Siswa SD |\`) berisi 6-10 kosakata/istilah penting dari topik materi.
### D. Daftar Pustaka
Cantumkan referensi utama **Buku Panduan Guru dan Buku Siswa Kurikulum Merdeka SD Edisi Revisi Terbaru (Kemendikbudristek RI)** sesuai mata pelajaran & kelas terkait, serta sumber belajar relevan lainnya.

(Akhiri dokumen tepat setelah Daftar Pustaka.)`;

  return { systemInstruction, userPrompt };
}

export function buildAssistPrompt(body: ModulAssistRequestBody): {
  systemInstruction: string;
  userPrompt: string;
  error?: string;
} {
  const action = body.action;
  const faseKelas = safeStr(body.faseKelas, 'Fase B - Kelas 4');
  const mataPelajaran = safeStr(body.mataPelajaran, 'Pembelajaran SD');
  const bab = safeStr(body.bab, '');
  const topikMateri = safeStr(body.topikMateri, '');
  const text = typeof body.text === 'string' ? body.text.trim() : '';

  if (action === 'improve_text') {
    if (!text) {
      return {
        systemInstruction: '',
        userPrompt: '',
        error: 'Masukkan atau blok terlebih dahulu teks yang ingin diperbaiki.',
      };
    }

    const fieldLabel =
      body.targetField === 'tujuan'
        ? 'Tujuan Pembelajaran / Capaian Pembelajaran Kurikulum Merdeka SD'
        : body.targetField === 'catatan'
        ? 'Catatan Kondisi Kelas / Sarana Modul Ajar SD'
        : 'Bagian Teks Modul Ajar SD';

    return {
      systemInstruction: `Anda adalah Editor Bahasa Indonesia dan Pakar Kurikulum Merdeka Sekolah Dasar.
Perbaiki kalimat input guru agar lebih jelas, efektif, baku namun ramah anak SD, terstruktur, dan tepat secara pedagogis sesuai PUEBI.
ATURAN KETAT:
- Kembalikan HANYA teks hasil perbaikan siap tempel (tanpa kata pengantar, tanpa penjelasan tambahan, tanpa tanda kutip pembungkus, tanpa blok \`\`\`markdown).
- Pertahankan format Markdown (seperti poin atau heading) jika teks asli sudah memakainya, dan jangan mengubah fakta/maksud utama penulis.`,
      userPrompt: `Konteks Modul:
- Bidang: ${fieldLabel}
- Fase/Kelas: ${faseKelas}
- Mata Pelajaran: ${mataPelajaran}
${topikMateri ? `- Topik: ${topikMateri}\n` : ''}
Teks asli yang perlu diperbaiki:
${text}`,
    };
  }

  if (action === 'generate_tujuan') {
    if (!topikMateri && !mataPelajaran) {
      return {
        systemInstruction: '',
        userPrompt: '',
        error: 'Isi Mata Pelajaran dan Topik / Materi Pokok terlebih dahulu agar tujuan dapat dirumuskan.',
      };
    }

    return {
      systemInstruction: `Anda adalah Pakar Kurikulum Merdeka Sekolah Dasar.
Rumuskan 3 kalimat Tujuan Pembelajaran yang terukur, operasional (memuat KKO yang sesuai perkembangan siswa SD), dan jelas.
ATURAN KETAT:
- Kembalikan HANYA daftar bernomor 1. sampai 3. tanpa kata pengantar, tanpa penutup, tanpa blok kode.`,
      userPrompt: `Rumuskan 3 Tujuan Pembelajaran untuk perangkat ajar SD:
- Fase / Kelas: ${faseKelas}
- Mata Pelajaran: ${mataPelajaran}
${bab ? `- Bab: ${bab}\n` : ''}- Topik / Materi Pokok: ${topikMateri || mataPelajaran}
- Model Pembelajaran: ${safeStr(body.modelPembelajaran, 'Problem-Based Learning (PBL)')}`,
    };
  }

  if (action === 'generate_mcq_5') {
    if (!topikMateri && !text) {
      return {
        systemInstruction: '',
        userPrompt: '',
        error: 'Isi Topik Materi atau susun modul terlebih dahulu sebelum membuat 5 soal pilihan ganda.',
      };
    }

    return {
      systemInstruction: `Anda adalah Penyusun Soal Evaluasi Kurikulum Merdeka Jenjang Sekolah Dasar (SD).
Buat tepat 5 soal Pilihan Ganda (opsi A, B, C, D) yang ramah anak SD, kontekstual, tidak ambigu, serta sesuai karakteristik kognitif fase tersebut, lengkap dengan Kunci Jawaban dan Pembahasan Singkat.
ATURAN FORMAT KETAT:
- Kembalikan dalam Markdown bersih tanpa blok \`\`\`markdown dan tanpa kata pengantar/penutup.
- Mulai langsung dari heading: \`### Tambahan: 5 Soal Pilihan Ganda\`
- Nomor soal 1 sampai 5, setiap soal memiliki 4 pilihan A, B, C, D pada baris baru agar rapi dibaca dan dicetak.
- Akhiri dengan sub-bagian \`#### Kunci Jawaban dan Pembahasan Singkat\` bernomor 1 sampai 5.`,
      userPrompt: `Buatlah 5 soal Pilihan Ganda lengkap dengan kunci jawaban dan pembahasan singkat berdasarkan informasi berikut:
- Fase / Kelas: ${faseKelas}
- Mata Pelajaran: ${mataPelajaran}
${bab ? `- Bab: ${bab}\n` : ''}- Topik / Materi Pokok: ${topikMateri || 'Materi Pembelajaran SD'}
${text ? `\nRingkasan isi modul yang sudah ada (sebagai acuan konteks):\n${text.slice(0, 2200)}` : ''}`,
    };
  }

  return {
    systemInstruction: '',
    userPrompt: '',
    error: 'Aksi bantuan penulisan tidak dikenali.',
  };
}

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
};

const SUBSCRIPT_DIGITS: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
};

function toUnicodeSuperscript(raw: string): string {
  const trimmed = raw.trim();
  if (/^[0-9+-]+$/.test(trimmed)) {
    return trimmed
      .split('')
      .map((ch) => SUPERSCRIPT_DIGITS[ch] ?? ch)
      .join('');
  }
  return `^(${trimmed})`;
}

function toUnicodeSubscript(raw: string): string {
  const trimmed = raw.trim();
  if (/^[0-9]+$/.test(trimmed)) {
    return trimmed
      .split('')
      .map((ch) => SUBSCRIPT_DIGITS[ch] ?? ch)
      .join('');
  }
  return `_${trimmed}`;
}

function formatCleanFraction(num: string, den: string): string {
  const n = num.trim();
  const d = den.trim();
  const nComplex = /[+\-×÷*/\s]/.test(n);
  const dComplex = /[+\-×÷*/\s]/.test(d);
  return `${nComplex ? `(${n})` : n}/${dComplex ? `(${d})` : d}`;
}

function cleanLatexMathFragment(expr: string): string {
  let out = expr.trim();

  out = out
    .replace(/\\left\s*([([|{])/g, '$1')
    .replace(/\\right\s*([)\]|}])/g, '$1')
    .replace(/\\left\s*\./g, '')
    .replace(/\\right\s*\./g, '')
    .replace(/\\(?:text|mathrm|mathbf|textbf|textit|mathit)\{([^{}]*)\}/g, '$1');

  // Mixed fractions like 2\frac{1}{4} -> 2 1/4
  out = out.replace(
    /(\d+)\s*\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g,
    (_, whole: string, num: string, den: string) =>
      `${whole} ${formatCleanFraction(num, den)}`
  );

  // Regular / nested fractions (up to 3 passes)
  for (let pass = 0; pass < 3; pass++) {
    const next = out.replace(
      /\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g,
      (_, num: string, den: string) => formatCleanFraction(num, den)
    );
    if (next === out) break;
    out = next;
  }

  // Roots
  out = out
    .replace(/\\sqrt\[([^\]]+)\]\{([^{}]+)\}/g, 'akar pangkat $1 dari $2')
    .replace(/\\sqrt\{([^{}]+)\}/g, (_, inner: string) => {
      const cleaned = inner.trim();
      return /^[a-zA-Z0-9]+$/.test(cleaned) ? `√${cleaned}` : `√(${cleaned})`;
    });

  // Operators & symbols
  out = out
    .replace(/\\times\b/g, ' × ')
    .replace(/\\div\b/g, ' ÷ ')
    .replace(/\\cdot\b/g, ' × ')
    .replace(/\\pm\b/g, ' ± ')
    .replace(/\\(?:leq|le)\b/g, ' ≤ ')
    .replace(/\\(?:geq|ge)\b/g, ' ≥ ')
    .replace(/\\(?:neq|ne)\b/g, ' ≠ ')
    .replace(/\\approx\b/g, ' ≈ ')
    .replace(/\\equiv\b/g, ' ≡ ')
    .replace(/\\degree\b/g, '°')
    .replace(/\^\{\s*\\circ\s*\}/g, '°')
    .replace(/\^\s*\\circ\b/g, '°')
    .replace(/\\circ\b/g, '°')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\theta\b/g, 'θ')
    .replace(/\\Delta\b/g, 'Δ')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\%/g, '%')
    .replace(/\\quad|\\qquad|\\,|\\;|\\:/g, ' ');

  // Exponents and subscripts
  out = out
    .replace(/\^\{([^{}]+)\}/g, (_, exp: string) => toUnicodeSuperscript(exp))
    .replace(/\^([0-9])/g, (_, digit: string) => SUPERSCRIPT_DIGITS[digit] ?? `^${digit}`)
    .replace(/_\{([^{}]+)\}/g, (_, sub: string) => toUnicodeSubscript(sub));

  // Replace ASCII multiplication asterisk inside math expression
  out = out
    .replace(/([0-9a-zA-Z)π])\s*\*\s*([0-9a-zA-Z(π])/g, '$1 × $2')
    .replace(/[{}]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return out;
}

export function sanitizeModulMarkdown(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n');

  if (/^```(?:markdown|md|text)?\s*\n/i.test(text.trimStart())) {
    text = text.trimStart().replace(/^```(?:markdown|md|text)?\s*\n/i, '');
  }
  if (/\n```\s*$/.test(text.trimEnd())) {
    text = text.trimEnd().replace(/\n```\s*$/, '');
  }

  // Block LaTeX $$...$$ and \[...\]
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_, expr: string) => cleanLatexMathFragment(expr));
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_, expr: string) => cleanLatexMathFragment(expr));
  text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_, expr: string) => cleanLatexMathFragment(expr));

  // Inline LaTeX $...$ (skip pure currency like $10 or $12.50)
  text = text.replace(/\$([^$\n]{1,180}?)\$/g, (full, expr: string) => {
    const trimmed = expr.trim();
    if (!trimmed) return full;
    if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) {
      return full;
    }
    if (
      /[\\^_{}=+\-×÷*/<>]|frac|sqrt|times|div|leq|geq|neq|pi|circ/i.test(trimmed) ||
      /^[a-zA-Z]\s*(?:=|[+\-×÷*/<>])/.test(trimmed)
    ) {
      return cleanLatexMathFragment(trimmed);
    }
    return full;
  });

  // Clean stray LaTeX commands outside $...$ delimiters
  text = text
    .replace(
      /(\d+)\s*\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g,
      (_, whole: string, num: string, den: string) =>
        `${whole} ${formatCleanFraction(num, den)}`
    )
    .replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, (_, num: string, den: string) =>
      formatCleanFraction(num, den)
    )
    .replace(/\\sqrt\{([^{}]+)\}/g, (_, inner: string) => {
      const cleaned = inner.trim();
      return /^[a-zA-Z0-9]+$/.test(cleaned) ? `√${cleaned}` : `√(${cleaned})`;
    })
    .replace(/\\times\b/g, '×')
    .replace(/\\div\b/g, '÷')
    .replace(/\\cdot\b/g, '×')
    .replace(/\\pm\b/g, '±')
    .replace(/\\(?:leq|le)\b/g, '≤')
    .replace(/\\(?:geq|ge)\b/g, '≥')
    .replace(/\\(?:neq|ne)\b/g, '≠')
    .replace(/\\approx\b/g, '≈')
    .replace(/\^\{\s*\\circ\s*\}/g, '°')
    .replace(/\^\s*\\circ\b/g, '°')
    .replace(/\\degree\b/g, '°')
    .replace(/\\%/g, '%')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\(?:text|mathrm|mathbf|textbf)\{([^{}]*)\}/g, '$1')
    .replace(/(\w)\^\{([0-9+-]+)\}/g, (_, base: string, exp: string) =>
      `${base}${toUnicodeSuperscript(exp)}`
    );

  // Convert multiplication '*' in numeric or spaced algebraic expressions without breaking markdown **bold** or * bullets
  text = text
    .replace(/(\d|\))\s*(?<!\*)\*(?!\*)\s*(\d|\()/g, '$1 × $2')
    .replace(/(?<=[\w\d)π])\s+(?<!\*)\*(?!\*)\s+(?=[\w\d(π])/g, ' × ');

  return text;
}

export function sanitizeAssistOutput(raw: string): string {
  let cleaned = raw.replace(/\r\n/g, '\n').trim();
  if (/^```(?:markdown|md|text)?\s*\n/i.test(cleaned)) {
    cleaned = cleaned.replace(/^```(?:markdown|md|text)?\s*\n/i, '');
  }
  if (/\n```\s*$/.test(cleaned)) {
    cleaned = cleaned.replace(/\n```\s*$/, '');
  }
  return sanitizeModulMarkdown(cleaned).trim();
}

export interface KokurikulerNarrativeRequestBody {
  studentName?: string;
  className?: string;
  semester?: string;
  academicYear?: string;
  activityName?: string;
  strengthenedDimensions?: string[];
  needsStrengtheningDimensions?: string[];
}

export function buildKokurikulerNarrativePrompt(body: KokurikulerNarrativeRequestBody): {
  systemInstruction: string;
  userPrompt: string;
  error?: string;
} {
  const studentName = typeof body.studentName === 'string' ? body.studentName.trim() : '';
  const activityName = typeof body.activityName === 'string' ? body.activityName.trim() : '';
  const className = safeStr(body.className, 'SD');
  const semester = safeStr(body.semester, 'Ganjil');
  const academicYear = safeStr(body.academicYear, '2026/2027');
  const strengthened = Array.isArray(body.strengthenedDimensions)
    ? body.strengthenedDimensions.map((d) => String(d).trim()).filter(Boolean)
    : [];
  const needsStrengthening = Array.isArray(body.needsStrengtheningDimensions)
    ? body.needsStrengtheningDimensions.map((d) => String(d).trim()).filter(Boolean)
    : [];

  if (!studentName) {
    return {
      systemInstruction: '',
      userPrompt: '',
      error: 'Pilih nama murid terlebih dahulu sebelum membuat narasi otomatis.',
    };
  }
  if (!activityName) {
    return {
      systemInstruction: '',
      userPrompt: '',
      error: 'Pilih Kegiatan Kokurikuler yang aktif terlebih dahulu.',
    };
  }
  if (strengthened.length === 0 && needsStrengthening.length === 0) {
    return {
      systemInstruction: '',
      userPrompt: '',
      error: 'Pilih minimal satu dimensi Profil Lulusan (Sudah Diperkuat atau Perlu Penguatan).',
    };
  }

  const systemInstruction = `Anda adalah Guru Kelas Sekolah Dasar (SD) dan Pakar Kurikulum Merdeka Kemendikbudristek RI yang ahli menyusun deskripsi capaian Kokurikuler berbasis 8 Dimensi Profil Lulusan untuk rapor peserta didik.
TUGAS:
Susun 1 paragraf narasi deskripsi capaian Kokurikuler yang hangat, personal, objektif, motivatif, dan siap dicetak di rapor resmi SD.

ATURAN KETAT:
1. Tulis HANYA 1 paragraf teks polos yang rapi (2–4 kalimat, sekitar 45–95 kata).
2. DILARANG memakai heading, bullet point, nomor daftar, markdown tebal/miring (** / *), tanda kutip pembungkus, atau kata pengantar seperti "Berikut narasinya:".
3. Sebutkan nama lengkap murid secara natural, kegiatan kokurikuler yang diikuti, dimensi Profil Lulusan yang sudah diperkuat secara spesifik, dan (jika ada) dimensi yang masih perlu penguatan dengan nada membimbing yang positif serta membangun.
4. Gunakan bahasa Indonesia baku sesuai EYD/PUEBI yang ramah dibaca orang tua murid SD.`;

  const userPrompt = `Susunlah narasi deskripsi Kokurikuler rapor SD berdasarkan data berikut:
- Nama Murid: ${studentName}
- Kelas: ${className}
- Semester / Tahun Ajaran: ${semester} / ${academicYear}
- Kegiatan Kokurikuler: ${activityName}
- Dimensi Profil Lulusan yang Sudah Diperkuat: ${
    strengthened.length > 0 ? strengthened.join(', ') : '(Tidak ada yang dipilih)'
  }
- Dimensi Profil Lulusan yang Masih Perlu Penguatan: ${
    needsStrengthening.length > 0
      ? needsStrengthening.join(', ')
      : '(Tidak ada — seluruh dimensi teramati baik)'
  }`;

  return { systemInstruction, userPrompt };
}

export function sanitizeKokurikulerNarrativeOutput(raw: string): string {
  let cleaned = raw.replace(/\r\n/g, '\n').trim();
  cleaned = cleaned.replace(/^```(?:markdown|md|text)?\s*\n?/i, '').replace(/\n?```\s*$/g, '').trim();
  cleaned = cleaned.replace(/^(?:Narasi|Deskripsi)\s*:\s*/i, '');
  cleaned = cleaned.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1');
  cleaned = cleaned
    .split('\n')
    .map((line) => line.replace(/^\s*[-*•]\s+/, '').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith('“') && cleaned.endsWith('”'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

export interface KokurikulerBatchStudentInput {
  studentId: string;
  studentName: string;
  strengthenedDimensions?: string[];
  needsStrengtheningDimensions?: string[];
}

export interface KokurikulerBatchNarrativeRequestBody {
  className?: string;
  semester?: string;
  academicYear?: string;
  activityName?: string;
  students?: KokurikulerBatchStudentInput[];
}

export function buildKokurikulerBatchNarrativePrompt(
  body: KokurikulerBatchNarrativeRequestBody
): {
  systemInstruction: string;
  userPrompt: string;
  validStudents: Array<{
    studentId: string;
    studentName: string;
    strengthened: string[];
    needsStrengthening: string[];
  }>;
  error?: string;
} {
  const activityName = typeof body.activityName === 'string' ? body.activityName.trim() : '';
  const className = safeStr(body.className, 'SD');
  const semester = safeStr(body.semester, 'Ganjil');
  const academicYear = safeStr(body.academicYear, '2026/2027');

  if (!activityName) {
    return {
      systemInstruction: '',
      userPrompt: '',
      validStudents: [],
      error: 'Pilih Kegiatan Kokurikuler yang aktif terlebih dahulu.',
    };
  }

  const rawStudents = Array.isArray(body.students) ? body.students : [];
  const validStudents = rawStudents
    .map((stu) => {
      const studentId = typeof stu.studentId === 'string' ? stu.studentId.trim() : '';
      const studentName = typeof stu.studentName === 'string' ? stu.studentName.trim() : '';
      const strengthened = Array.isArray(stu.strengthenedDimensions)
        ? stu.strengthenedDimensions.map((d) => String(d).trim()).filter(Boolean)
        : [];
      const needsStrengthening = Array.isArray(stu.needsStrengtheningDimensions)
        ? stu.needsStrengtheningDimensions.map((d) => String(d).trim()).filter(Boolean)
        : [];
      return { studentId, studentName, strengthened, needsStrengthening };
    })
    .filter(
      (s) =>
        s.studentId.length > 0 &&
        s.studentName.length > 0 &&
        (s.strengthened.length > 0 || s.needsStrengthening.length > 0)
    )
    .slice(0, 25);

  if (validStudents.length === 0) {
    return {
      systemInstruction: '',
      userPrompt: '',
      validStudents: [],
      error: 'Belum ada murid yang dipilih minimal 1 dimensi Profil Lulusan.',
    };
  }

  const systemInstruction = `Anda adalah Guru Kelas Sekolah Dasar (SD) dan Pakar Kurikulum Merdeka Kemendikbudristek RI yang ahli menyusun deskripsi capaian Kokurikuler berbasis 8 Dimensi Profil Lulusan untuk rapor peserta didik.
TUGAS:
Susun narasi deskripsi capaian Kokurikuler untuk setiap murid yang terdaftar, masing-masing 1 paragraf teks polos yang hangat, personal, objektif, motivatif, bervariasi kalimatnya antar murid, dan siap dicetak di rapor resmi SD.

ATURAN KETAT:
1. Kembalikan JSON array valid sesuai schema: [{ "studentId": "...", "narrative": "..." }] dengan urutan dan jumlah item PERSIS sama seperti daftar murid yang diberikan.
2. Setiap "narrative" HANYA 1 paragraf teks polos (2–4 kalimat, sekitar 45–85 kata). DILARANG memakai heading, bullet point, markdown (** / *), atau tanda kutip pembungkus.
3. Sebutkan nama murid secara natural, kegiatan kokurikuler yang diikuti, dimensi Profil Lulusan yang Sudah Diperkuat secara spesifik, dan (jika ada) dimensi yang Masih Perlu Penguatan dengan nada membimbing yang positif serta membangun.
4. Gunakan bahasa Indonesia baku sesuai EYD/PUEBI yang ramah dibaca orang tua murid SD.`;

  const studentsText = validStudents
    .map(
      (s, idx) =>
        `${idx + 1}. studentId="${s.studentId}" | Nama="${s.studentName}" | Sudah Diperkuat: ${
          s.strengthened.length > 0 ? s.strengthened.join(', ') : '(Tidak ada)'
        } | Perlu Penguatan: ${
          s.needsStrengthening.length > 0 ? s.needsStrengthening.join(', ') : '(Tidak ada)'
        }`
    )
    .join('\n');

  const userPrompt = `Susunlah narasi deskripsi Kokurikuler rapor SD untuk murid kelas berikut:
- Kelas: ${className}
- Semester / Tahun Ajaran: ${semester} / ${academicYear}
- Kegiatan Kokurikuler: ${activityName}

Daftar Murid:
${studentsText}`;

  return { systemInstruction, userPrompt, validStudents };
}

export function sanitizeKokurikulerBatchOutput(
  raw: string,
  allowedStudentIds: Set<string>
): Array<{ studentId: string; narrative: string }> {
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/g, '').trim();
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { items?: unknown }).items)
      ? (parsed as { items: unknown[] }).items
      : [];
    const results: Array<{ studentId: string; narrative: string }> = [];
    const seen = new Set<string>();
    for (const item of arr) {
      if (typeof item !== 'object' || item === null) continue;
      const sid = String((item as { studentId?: unknown }).studentId || '').trim();
      const rawNar = String((item as { narrative?: unknown }).narrative || '').trim();
      if (!sid || !rawNar || !allowedStudentIds.has(sid) || seen.has(sid)) continue;
      const nar = sanitizeKokurikulerNarrativeOutput(rawNar);
      if (!nar) continue;
      seen.add(sid);
      results.push({ studentId: sid, narrative: nar });
    }
    return results;
  } catch {
    return [];
  }
}

