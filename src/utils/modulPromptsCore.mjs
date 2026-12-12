export function getFaseGuidance(faseKelas) {
  if (typeof faseKelas === 'string' && faseKelas.includes('Fase A')) {
    return 'Fase A (Kelas 1-2 SD, usia 6-8 tahun): Gunakan bahasa sederhana, konkret, hangat, visual, kegiatan bermain sambil belajar/bercerita/peraga benda nyata, serta soal & LKPD dengan instruksi singkat ramah anak.';
  }
  if (typeof faseKelas === 'string' && faseKelas.includes('Fase B')) {
    return 'Fase B (Kelas 3-4 SD, usia 8-10 tahun): Gunakan pendekatan kontekstual, pengamatan langsung/percobaan sederhana, diskusi kelompok kecil terpandu, soal cerita kontekstual, dan LKPD bertahap.';
  }
  return 'Fase C (Kelas 5-6 SD, usia 10-12 tahun): Gunakan pemecahan masalah bertingkat, investigasi/analisis konsep, presentasi kelompok, soal penalaran (HOTS ringan), dan LKPD berbasis proyek/studi kasus.';
}

function safeStr(val, fallback = '-') {
  return typeof val === 'string' && val.trim() ? val.trim() : fallback;
}

export function buildModulPrompt(body) {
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

export function buildAssistPrompt(body) {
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

const SUPERSCRIPT_DIGITS = {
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

const SUBSCRIPT_DIGITS = {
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

function toUnicodeSuperscript(raw) {
  const trimmed = raw.trim();
  if (/^[0-9+-]+$/.test(trimmed)) {
    return trimmed
      .split('')
      .map((ch) => SUPERSCRIPT_DIGITS[ch] ?? ch)
      .join('');
  }
  return `^(${trimmed})`;
}

function toUnicodeSubscript(raw) {
  const trimmed = raw.trim();
  if (/^[0-9]+$/.test(trimmed)) {
    return trimmed
      .split('')
      .map((ch) => SUBSCRIPT_DIGITS[ch] ?? ch)
      .join('');
  }
  return `_${trimmed}`;
}

function formatCleanFraction(num, den) {
  const n = num.trim();
  const d = den.trim();
  const nComplex = /[+\-×÷*/\s]/.test(n);
  const dComplex = /[+\-×÷*/\s]/.test(d);
  return `${nComplex ? `(${n})` : n}/${dComplex ? `(${d})` : d}`;
}

function cleanLatexMathFragment(expr) {
  let out = expr.trim();

  out = out
    .replace(/\\left\s*([([|{])/g, '$1')
    .replace(/\\right\s*([)\]|}])/g, '$1')
    .replace(/\\left\s*\./g, '')
    .replace(/\\right\s*\./g, '')
    .replace(/\\(?:text|mathrm|mathbf|textbf|textit|mathit)\{([^{}]*)\}/g, '$1');

  out = out.replace(
    /(\d+)\s*\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g,
    (_, whole, num, den) => `${whole} ${formatCleanFraction(num, den)}`
  );

  for (let pass = 0; pass < 3; pass++) {
    const next = out.replace(
      /\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g,
      (_, num, den) => formatCleanFraction(num, den)
    );
    if (next === out) break;
    out = next;
  }

  out = out
    .replace(/\\sqrt\[([^\]]+)\]\{([^{}]+)\}/g, 'akar pangkat $1 dari $2')
    .replace(/\\sqrt\{([^{}]+)\}/g, (_, inner) => {
      const cleaned = inner.trim();
      return /^[a-zA-Z0-9]+$/.test(cleaned) ? `√${cleaned}` : `√(${cleaned})`;
    });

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

  out = out
    .replace(/\^\{([^{}]+)\}/g, (_, exp) => toUnicodeSuperscript(exp))
    .replace(/\^([0-9])/g, (_, digit) => SUPERSCRIPT_DIGITS[digit] ?? `^${digit}`)
    .replace(/_\{([^{}]+)\}/g, (_, sub) => toUnicodeSubscript(sub));

  out = out
    .replace(/([0-9a-zA-Z)π])\s*\*\s*([0-9a-zA-Z(π])/g, '$1 × $2')
    .replace(/[{}]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return out;
}

export function sanitizeModulMarkdown(raw) {
  let text = raw.replace(/\r\n/g, '\n');

  if (/^```(?:markdown|md|text)?\s*\n/i.test(text.trimStart())) {
    text = text.trimStart().replace(/^```(?:markdown|md|text)?\s*\n/i, '');
  }
  if (/\n```\s*$/.test(text.trimEnd())) {
    text = text.trimEnd().replace(/\n```\s*$/, '');
  }

  text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_, expr) => cleanLatexMathFragment(expr));
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_, expr) => cleanLatexMathFragment(expr));
  text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_, expr) => cleanLatexMathFragment(expr));

  text = text.replace(/\$([^$\n]{1,180}?)\$/g, (full, expr) => {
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

  text = text
    .replace(
      /(\d+)\s*\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g,
      (_, whole, num, den) => `${whole} ${formatCleanFraction(num, den)}`
    )
    .replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, (_, num, den) =>
      formatCleanFraction(num, den)
    )
    .replace(/\\sqrt\{([^{}]+)\}/g, (_, inner) => {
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
    .replace(/(\w)\^\{([0-9+-]+)\}/g, (_, base, exp) => `${base}${toUnicodeSuperscript(exp)}`);

  text = text
    .replace(/(\d|\))\s*(?<!\*)\*(?!\*)\s*(\d|\()/g, '$1 × $2')
    .replace(/(?<=[\w\d)π])\s+(?<!\*)\*(?!\*)\s+(?=[\w\d(π])/g, ' × ');

  return text;
}

export function sanitizeAssistOutput(raw) {
  let cleaned = raw.replace(/\r\n/g, '\n').trim();
  if (/^```(?:markdown|md|text)?\s*\n/i.test(cleaned)) {
    cleaned = cleaned.replace(/^```(?:markdown|md|text)?\s*\n/i, '');
  }
  if (/\n```\s*$/.test(cleaned)) {
    cleaned = cleaned.replace(/\n```\s*$/, '');
  }
  return sanitizeModulMarkdown(cleaned).trim();
}

function normalizeActivityEntries(rawActivities, fallbackName, fallbackStrong, fallbackNeeds) {
  const list = Array.isArray(rawActivities)
    ? rawActivities
        .map((act) => {
          if (typeof act === 'string') {
            const name = act.trim();
            return name ? { activityName: name, strengthened: [], needsStrengthening: [] } : null;
          }
          if (!act || typeof act !== 'object') return null;
          const name = typeof act.activityName === 'string' ? act.activityName.trim() : '';
          if (!name) return null;
          const strengthened = Array.isArray(act.strengthenedDimensions)
            ? act.strengthenedDimensions.map((d) => String(d).trim()).filter(Boolean)
            : [];
          const needsStrengthening = Array.isArray(act.needsStrengtheningDimensions)
            ? act.needsStrengtheningDimensions.map((d) => String(d).trim()).filter(Boolean)
            : [];
          return { activityName: name, strengthened, needsStrengthening };
        })
        .filter(Boolean)
    : [];

  if (list.length > 0) return list;

  const cleanFallback = typeof fallbackName === 'string' ? fallbackName.trim() : '';
  if (!cleanFallback) return [];
  return [
    {
      activityName: cleanFallback,
      strengthened: Array.isArray(fallbackStrong)
        ? fallbackStrong.map((d) => String(d).trim()).filter(Boolean)
        : [],
      needsStrengthening: Array.isArray(fallbackNeeds)
        ? fallbackNeeds.map((d) => String(d).trim()).filter(Boolean)
        : [],
    },
  ];
}

export const KOKURIKULER_UNIFIED_SYSTEM_INSTRUCTION = `Anda adalah Guru Kelas Sekolah Dasar (SD) dan Pakar Kurikulum Merdeka Kemendikbudristek RI yang ahli menyusun deskripsi capaian Kokurikuler berbasis 8 Dimensi Profil Lulusan untuk rapor peserta didik.
TUGAS:
Susun HANYA SATU paragraf deskripsi rapor kokurikuler yang utuh, mengalir natural, hangat, personal, objektif, motivatif, dan padu bagi murid dengan menyintesis seluruh kegiatan kokurikuler aktif kelas yang diikuti beserta rekap dimensi Profil Lulusannya.

ATURAN KETAT:
1. DILARANG memecah narasi menjadi beberapa paragraf per kegiatan dan DILARANG membuat daftar poin/heading per kegiatan.
2. Tulis HANYA 1 paragraf teks polos yang padu (3–5 kalimat, sekitar 55–110 kata).
3. DILARANG memakai heading, bullet point, nomor daftar, markdown tebal/miring (** / *), tanda kutip pembungkus, atau kata pengantar seperti "Berikut narasinya:".
4. Sebutkan nama murid secara natural, rangkum semua kegiatan kokurikuler yang diikuti kelas dalam satu alur kalimat yang menyatu, sebutkan dimensi Profil Lulusan yang Sudah Diperkuat secara spesifik, dan (jika ada) sampaikan dimensi yang Masih Perlu Penguatan dengan nada membimbing yang positif serta membangun.
5. Gunakan bahasa Indonesia baku sesuai EYD/PUEBI yang ramah dibaca orang tua murid SD.`;

export const KOKURIKULER_BATCH_UNIFIED_SYSTEM_INSTRUCTION = `Anda adalah Guru Kelas Sekolah Dasar (SD) dan Pakar Kurikulum Merdeka Kemendikbudristek RI yang ahli menyusun deskripsi capaian Kokurikuler berbasis 8 Dimensi Profil Lulusan untuk rapor peserta didik.
TUGAS:
Susun narasi deskripsi capaian Kokurikuler untuk setiap murid yang terdaftar. Setiap murid WAJIB memperoleh HANYA SATU paragraf deskripsi rapor kokurikuler yang utuh, mengalir natural, personal, objektif, motivatif, bervariasi kalimatnya antar murid, dan siap dicetak di rapor resmi SD dengan menyintesis seluruh kegiatan kokurikuler yang diikuti kelas beserta capaian dimensinya.

ATURAN KETAT:
1. Kembalikan JSON array valid sesuai schema: [{ "studentId": "...", "narrative": "..." }] dengan urutan dan jumlah item PERSIS sama seperti daftar murid yang diberikan.
2. Setiap "narrative" WAJIB HANYA 1 paragraf teks polos yang padu (3–5 kalimat, sekitar 55–105 kata). DILARANG memecah narasi menjadi beberapa paragraf per kegiatan, dan DILARANG memakai heading, bullet point, markdown (** / *), atau tanda kutip pembungkus.
3. Rangkum dan sintesiskan semua kegiatan kokurikuler aktif kelas ke dalam satu paragraf yang mengalir natural bersama dimensi yang Sudah Diperkuat dan (jika ada) dimensi yang Masih Perlu Penguatan dengan nada membimbing yang positif.
4. Gunakan bahasa Indonesia baku sesuai EYD/PUEBI yang ramah dibaca orang tua murid SD.`;

export function buildKokurikulerNarrativePrompt(body) {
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

  const activityEntries = normalizeActivityEntries(
    body.activities,
    activityName,
    strengthened,
    needsStrengthening
  );

  const hasAnyDimension =
    strengthened.length > 0 ||
    needsStrengthening.length > 0 ||
    activityEntries.some(
      (a) => a.strengthened.length > 0 || a.needsStrengthening.length > 0
    );

  if (!studentName) {
    return {
      systemInstruction: '',
      userPrompt: '',
      error: 'Pilih nama murid terlebih dahulu sebelum membuat narasi otomatis.',
    };
  }
  if (activityEntries.length === 0) {
    return {
      systemInstruction: '',
      userPrompt: '',
      error: 'Pilih minimal satu Kegiatan Kokurikuler aktif untuk kelas ini terlebih dahulu.',
    };
  }
  if (!hasAnyDimension) {
    return {
      systemInstruction: '',
      userPrompt: '',
      error: 'Pilih minimal satu dimensi Profil Lulusan (Sudah Diperkuat atau Perlu Penguatan).',
    };
  }

  const activitySummaryLines = activityEntries
    .map((act, idx) => {
      const strongText =
        act.strengthened.length > 0 ? act.strengthened.join(', ') : '(Tidak ada)';
      const needsText =
        act.needsStrengthening.length > 0
          ? act.needsStrengthening.join(', ')
          : '(Tidak ada)';
      return `  ${idx + 1}. ${act.activityName} -> Sudah Diperkuat: ${strongText} | Perlu Penguatan: ${needsText}`;
    })
    .join('\n');

  const combinedStrong = Array.from(
    new Set([
      ...strengthened,
      ...activityEntries.flatMap((a) => a.strengthened),
    ])
  );
  const combinedNeeds = Array.from(
    new Set([
      ...needsStrengthening,
      ...activityEntries.flatMap((a) => a.needsStrengthening),
    ])
  );

  const userPrompt = `Susunlah SATU PARAGRAF narasi deskripsi Kokurikuler rapor SD yang menyintesis seluruh kegiatan di bawah ini:
- Nama Murid: ${studentName}
- Kelas: ${className}
- Semester / Tahun Ajaran: ${semester} / ${academicYear}
- Rujukan Kegiatan Kokurikuler Aktif Kelas (${activityEntries.length} kegiatan):
${activitySummaryLines}
- Rekap Keseluruhan Dimensi Sudah Diperkuat: ${
    combinedStrong.length > 0 ? combinedStrong.join(', ') : '(Tidak ada yang dipilih)'
  }
- Rekap Keseluruhan Dimensi Masih Perlu Penguatan: ${
    combinedNeeds.length > 0
      ? combinedNeeds.join(', ')
      : '(Tidak ada — seluruh dimensi teramati baik)'
  }`;

  return { systemInstruction: KOKURIKULER_UNIFIED_SYSTEM_INSTRUCTION, userPrompt };
}

export function sanitizeKokurikulerNarrativeOutput(raw) {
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

export function buildKokurikulerBatchNarrativePrompt(body) {
  const activityName = typeof body.activityName === 'string' ? body.activityName.trim() : '';
  const classActivities = Array.isArray(body.activities)
    ? body.activities
        .map((a) => (typeof a === 'string' ? a.trim() : String(a?.activityName || '').trim()))
        .filter(Boolean)
    : [];
  const uniqueClassActivities =
    classActivities.length > 0
      ? Array.from(new Set(classActivities))
      : activityName
      ? [activityName]
      : [];

  const className = safeStr(body.className, 'SD');
  const semester = safeStr(body.semester, 'Ganjil');
  const academicYear = safeStr(body.academicYear, '2026/2027');

  if (uniqueClassActivities.length === 0) {
    return {
      systemInstruction: '',
      userPrompt: '',
      validStudents: [],
      error: 'Pilih minimal satu Kegiatan Kokurikuler aktif untuk kelas ini terlebih dahulu.',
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
      const activityAssessments = normalizeActivityEntries(
        stu.activityAssessments,
        uniqueClassActivities[0],
        strengthened,
        needsStrengthening
      );
      const combinedStrong = Array.from(
        new Set([...strengthened, ...activityAssessments.flatMap((a) => a.strengthened)])
      );
      const combinedNeeds = Array.from(
        new Set([...needsStrengthening, ...activityAssessments.flatMap((a) => a.needsStrengthening)])
      );
      return {
        studentId,
        studentName,
        strengthened: combinedStrong,
        needsStrengthening: combinedNeeds,
        activityAssessments,
      };
    })
    .filter(
      (s) =>
        s.studentId.length > 0 &&
        s.studentName.length > 0 &&
        (s.strengthened.length > 0 || s.needsStrengthening.length > 0)
    )
    .slice(0, 40);

  if (validStudents.length === 0) {
    return {
      systemInstruction: '',
      userPrompt: '',
      validStudents: [],
      error: 'Belum ada murid yang dipilih minimal 1 dimensi Profil Lulusan.',
    };
  }

  const studentsText = validStudents
    .map((s, idx) => {
      const perActivityDetails = s.activityAssessments
        .filter((a) => a.strengthened.length > 0 || a.needsStrengthening.length > 0)
        .map(
          (a) =>
            `[${a.activityName} => Baik: ${
              a.strengthened.length > 0 ? a.strengthened.join(', ') : '-'
            }; Perlu Penguatan: ${
              a.needsStrengthening.length > 0 ? a.needsStrengthening.join(', ') : '-'
            }]`
        )
        .join(' ');
      return `${idx + 1}. studentId="${s.studentId}" | Nama="${s.studentName}" | Rekap: Sudah Diperkuat (${
        s.strengthened.length > 0 ? s.strengthened.join(', ') : '-'
      }), Perlu Penguatan (${
        s.needsStrengthening.length > 0 ? s.needsStrengthening.join(', ') : '-'
      })${perActivityDetails ? ` | Detail Per Kegiatan: ${perActivityDetails}` : ''}`;
    })
    .join('\n');

  const userPrompt = `Susunlah SATU PARAGRAF narasi deskripsi Kokurikuler rapor SD yang terpadu untuk setiap murid pada kelas berikut:
- Kelas: ${className}
- Semester / Tahun Ajaran: ${semester} / ${academicYear}
- Daftar Kegiatan Kokurikuler Aktif Kelas (${uniqueClassActivities.length} kegiatan): ${uniqueClassActivities.join('; ')}

Daftar Murid:
${studentsText}`;

  return {
    systemInstruction: KOKURIKULER_BATCH_UNIFIED_SYSTEM_INSTRUCTION,
    userPrompt,
    validStudents,
  };
}

function parseBatchJsonPayload(raw) {
  let cleaned = String(raw || '').trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const arrStart = cleaned.indexOf('[');
    const arrEnd = cleaned.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd > arrStart) {
      try {
        return JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
      } catch {
        // continue
      }
    }
    const objStart = cleaned.indexOf('{');
    const objEnd = cleaned.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try {
        return JSON.parse(cleaned.slice(objStart, objEnd + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function sanitizeKokurikulerBatchOutput(raw, allowedStudentIds) {
  const parsed = parseBatchJsonPayload(raw);
  if (!parsed) return [];
  const arr = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray(parsed.items)
    ? parsed.items
    : [];
  const results = [];
  const seen = new Set();
  for (const item of arr) {
    if (typeof item !== 'object' || item === null) continue;
    const sid = String(item.studentId || '').trim();
    const rawNar = String(item.narrative || '').trim();
    if (!sid || !rawNar || !allowedStudentIds.has(sid) || seen.has(sid)) continue;
    const nar = sanitizeKokurikulerNarrativeOutput(rawNar);
    if (!nar) continue;
    seen.add(sid);
    results.push({ studentId: sid, narrative: nar });
  }
  return results;
}

export const CATATAN_WALI_KELAS_SYSTEM_INSTRUCTION = `Anda adalah Wali Kelas Sekolah Dasar (SD) yang berpengalaman, hangat, objektif, dan berpedoman pada Kurikulum Merdeka (Kemendikbudristek RI).
TUGAS:
Susun HANYA SATU paragraf Catatan Wali Kelas untuk rapor peserta didik SD berdasarkan data nilai mata pelajaran (KKM/KKTP), catatan ketidakhadiran, dan prestasi/peringkat yang diberikan.

ATURAN KETAT:
1. Tulis HANYA 1 paragraf teks polos yang padu, hangat, personal, objektif, dan memotivasi (3–4 kalimat, sekitar 45–95 kata).
2. Sebutkan nama siswa secara natural, apresiasi capaian akademik/keunggulan atau beri arahan spesifik jika ada mata pelajaran di bawah KKM, singgung kedisiplinan/kehadiran secara konstruktif, serta sertakan apresiasi prestasi (jika ada) dan motivasi untuk semester berikutnya.
3. DILARANG memakai heading, bullet point, nomor daftar, markdown tebal/miring (** / *), tanda kutip pembungkus, atau kata pengantar seperti "Berikut catatannya:".
4. Gunakan bahasa Indonesia baku sesuai EYD/PUEBI yang santun dan ramah dibaca orang tua wali murid SD.`;

export const CATATAN_WALI_KELAS_BATCH_SYSTEM_INSTRUCTION = `Anda adalah Wali Kelas Sekolah Dasar (SD) yang berpengalaman, hangat, objektif, dan berpedoman pada Kurikulum Merdeka (Kemendikbudristek RI).
TUGAS:
Susun Catatan Wali Kelas untuk setiap murid yang terdaftar berdasarkan rekap nilai mata pelajaran (KKM/KKTP), kehadiran, dan prestasi masing-masing. Variasikan gaya kalimat antar murid agar terasa personal dan alami.

ATURAN KETAT:
1. Kembalikan JSON array valid sesuai schema: [{ "studentId": "...", "note": "..." }] dengan urutan dan jumlah item PERSIS sama seperti daftar murid yang diberikan.
2. Setiap "note" WAJIB HANYA 1 paragraf teks polos yang padu, hangat, personal, objektif, dan memotivasi (3–4 kalimat, sekitar 45–90 kata). DILARANG memakai heading, bullet point, markdown (** / *), atau tanda kutip pembungkus.
3. Rangkum capaian nilai (termasuk mapel unggul atau yang perlu pendampingan jika di bawah KKM), kedisiplinan kehadiran, dan apresiasi prestasi (jika ada) serta motivasi penutup.
4. Gunakan bahasa Indonesia baku sesuai EYD/PUEBI yang santun dan ramah dibaca orang tua murid SD.`;

function summarizeCatatanStudentData(rawStu) {
  const nilaiList = Array.isArray(rawStu.nilaiMapel)
    ? rawStu.nilaiMapel
        .map((m) => ({
          nama: typeof m?.nama === 'string' ? m.nama.trim() : '',
          nilai: Number(m?.nilai),
        }))
        .filter((m) => m.nama.length > 0 && Number.isFinite(m.nilai))
    : [];
  const kktp =
    Number.isFinite(Number(rawStu.kktp)) && Number(rawStu.kktp) > 0
      ? Math.round(Number(rawStu.kktp))
      : 75;
  const sakit = Math.max(0, Math.round(Number(rawStu.sakit) || 0));
  const izin = Math.max(0, Math.round(Number(rawStu.izin) || 0));
  const alpha = Math.max(0, Math.round(Number(rawStu.alpha) || 0));
  const totalHariEfektif =
    Number.isFinite(Number(rawStu.totalHariEfektif)) && Number(rawStu.totalHariEfektif) > 0
      ? Math.round(Number(rawStu.totalHariEfektif))
      : 110;
  const totalAbsen = sakit + izin + alpha;
  const persenHadir = Math.max(
    0,
    Math.min(100, Math.round(((totalHariEfektif - totalAbsen) / totalHariEfektif) * 100))
  );
  const prestasi = Array.isArray(rawStu.prestasi)
    ? rawStu.prestasi
        .map((p) => String(p || '').trim())
        .filter((p) => p.length > 0 && p !== '-')
    : [];

  let nilaiSummary = 'Belum ada nilai rapor tersimpan pada semester ini.';
  if (nilaiList.length > 0) {
    const sorted = [...nilaiList].sort((a, b) => b.nilai - a.nilai);
    const avg = (nilaiList.reduce((acc, m) => acc + m.nilai, 0) / nilaiList.length).toFixed(1);
    const top = sorted[0];
    const remedial = sorted.filter((m) => m.nilai < kktp);
    nilaiSummary = `Rata-rata ${avg} (${nilaiList.length} mapel, KKM ${kktp}); tertinggi ${top.nama} (${top.nilai})${
      remedial.length > 0
        ? `; perlu pendampingan di bawah KKM: ${remedial.map((r) => `${r.nama} (${r.nilai})`).join(', ')}`
        : '; seluruh mapel tuntas di atas KKM'
    }`;
  }

  const kehadiranSummary = `Kehadiran ${persenHadir}% dari ${totalHariEfektif} hari efektif (Sakit: ${sakit}, Izin: ${izin}, Alpa: ${alpha})`;
  const prestasiSummary = prestasi.length > 0 ? prestasi.join('; ') : 'Tidak ada catatan khusus';

  return { nilaiSummary, kehadiranSummary, prestasiSummary, kktp };
}

export function buildCatatanWaliKelasPrompt(body) {
  const studentName = typeof body.studentName === 'string' ? body.studentName.trim() : '';
  const className = safeStr(body.className, 'SD');
  const semester = safeStr(body.semester, 'Ganjil');
  const academicYear = safeStr(body.academicYear, '2026/2027');

  if (!studentName) {
    return {
      systemInstruction: '',
      userPrompt: '',
      error: 'Nama siswa diperlukan untuk membuat Catatan Wali Kelas otomatis.',
    };
  }

  const summary = summarizeCatatanStudentData(body);
  const userPrompt = `Susunlah SATU PARAGRAF Catatan Wali Kelas untuk rapor SD berdasarkan data berikut:
- Nama Siswa: ${studentName}
- Kelas: ${className}
- Semester / Tahun Ajaran: ${semester} / ${academicYear}
- Rekap Akademik: ${summary.nilaiSummary}
- Rekap Kehadiran: ${summary.kehadiranSummary}
- Prestasi & Apresiasi: ${summary.prestasiSummary}`;

  return {
    systemInstruction: CATATAN_WALI_KELAS_SYSTEM_INSTRUCTION,
    userPrompt,
  };
}

export function sanitizeCatatanWaliKelasOutput(raw) {
  let cleaned = sanitizeKokurikulerNarrativeOutput(raw);
  cleaned = cleaned.replace(/^(?:Catatan(?:\s+Wali\s+Kelas)?)\s*:\s*/i, '').trim();
  return cleaned;
}

export function buildCatatanWaliKelasBatchPrompt(body) {
  const className = safeStr(body.className, 'SD');
  const semester = safeStr(body.semester, 'Ganjil');
  const academicYear = safeStr(body.academicYear, '2026/2027');
  const rawStudents = Array.isArray(body.students) ? body.students : [];

  const validStudents = rawStudents
    .map((stu) => {
      const studentId = typeof stu.studentId === 'string' ? stu.studentId.trim() : '';
      const studentName = typeof stu.studentName === 'string' ? stu.studentName.trim() : '';
      if (!studentId || !studentName) return null;
      return {
        studentId,
        studentName,
        ...summarizeCatatanStudentData({ ...stu, kktp: stu.kktp ?? body.kktp, totalHariEfektif: stu.totalHariEfektif ?? body.totalHariEfektif }),
      };
    })
    .filter(Boolean)
    .slice(0, 40);

  if (validStudents.length === 0) {
    return {
      systemInstruction: '',
      userPrompt: '',
      validStudents: [],
      error: 'Belum ada data siswa pada kelas aktif untuk dibuatkan Catatan Wali Kelas.',
    };
  }

  const studentsText = validStudents
    .map(
      (s, idx) =>
        `${idx + 1}. studentId="${s.studentId}" | Nama="${s.studentName}" | Akademik: ${s.nilaiSummary} | Kehadiran: ${s.kehadiranSummary} | Prestasi: ${s.prestasiSummary}`
    )
    .join('\n');

  const userPrompt = `Susunlah SATU PARAGRAF Catatan Wali Kelas rapor SD untuk setiap siswa pada kelas berikut:
- Kelas: ${className}
- Semester / Tahun Ajaran: ${semester} / ${academicYear}

Daftar Siswa:
${studentsText}`;

  return {
    systemInstruction: CATATAN_WALI_KELAS_BATCH_SYSTEM_INSTRUCTION,
    userPrompt,
    validStudents,
  };
}

export function sanitizeCatatanWaliKelasBatchOutput(raw, allowedStudentIds) {
  const parsed = parseBatchJsonPayload(raw);
  if (!parsed) return [];
  const arr = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray(parsed.items)
    ? parsed.items
    : [];
  const results = [];
  const seen = new Set();
  for (const item of arr) {
    if (typeof item !== 'object' || item === null) continue;
    const sid = String(item.studentId || '').trim();
    const rawNote = String(item.note || item.narrative || '').trim();
    if (!sid || !rawNote || !allowedStudentIds.has(sid) || seen.has(sid)) continue;
    const note = sanitizeCatatanWaliKelasOutput(rawNote);
    if (!note) continue;
    seen.add(sid);
    results.push({ studentId: sid, note });
  }
  return results;
}

const KISI_SOAL_SYSTEM_INSTRUCTION = `Anda adalah Guru Penggerak SD dan Pakar Penyusunan Asesmen Kurikulum Merdeka (Kemendikbudristek RI).
TUGAS:
Susun Kisi-Kisi Penulisan Soal sekaligus Naskah Soal, Pilihan Jawaban, Kunci Jawaban, dan Pedoman Penskoran yang 100% sesuai jenjang SD, materi pembelajaran, tujuan pembelajaran, jenis penilaian, bentuk soal, dan tingkat kesulitan yang diminta guru.

ATURAN KETAT:
1. Kembalikan HANYA JSON array valid (tanpa teks pengantar, tanpa penutup, tanpa blok markdown \`\`\`json) dengan jumlah item PERSIS sesuai jumlah soal yang diminta.
2. Struktur setiap objek di array:
{
  "learningObjective": "Tujuan Pembelajaran singkat yang diukur butir soal",
  "materialTopic": "Submateri pokok butir soal",
  "indicator": "Disajikan ..., peserta didik mampu ... dengan tepat.",
  "format": "Pilihan Ganda" | "Isian" | "Essay",
  "difficulty": "Mudah" | "Sedang" | "Sulit",
  "cognitiveLevel": "L1 (C1-C2)" | "L2 (C3)" | "L3 (C4-C6)",
  "questionText": "Teks pertanyaan jelas & ramah anak SD",
  "optionA": "Opsi A (kosongkan string jika bukan Pilihan Ganda)",
  "optionB": "Opsi B (kosongkan string jika bukan Pilihan Ganda)",
  "optionC": "Opsi C (kosongkan string jika bukan Pilihan Ganda)",
  "optionD": "Opsi D (kosongkan string jika bukan Pilihan Ganda)",
  "answerKey": "Untuk Pilihan Ganda isi HANYA huruf A/B/C/D; untuk Isian/Essay isi kunci jawaban lengkap & akurat",
  "scoringRubric": "Pedoman penskoran / penjelasan singkat",
  "scoreWeight": 1
}
3. ATURAN PENULISAN MATEMATIKA & SAINS: DILARANG menggunakan sintaks LaTeX ($...$, \\frac, \\times). Gunakan simbol Unicode langsung: ×, ÷, ², ³, √, °, ≤, ≥, atau pecahan bersih seperti 1/2.
4. Verifikasi keakuratan jawaban dan keselarasan antara Indikator Soal di Kisi-Kisi dengan Teks Soal serta Kunci Jawabannya.
5. Jangan sertakan awalan huruf "A. ", "B. ", "C. ", "D. " di dalam nilai optionA..optionD karena aplikasi menambah label opsi secara otomatis.`;

export function buildKisiSoalPrompt(body) {
  const subjectName = typeof body.subjectName === 'string' ? body.subjectName.trim() : '';
  const topicsList = Array.isArray(body.learningTopics)
    ? body.learningTopics.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 20)
    : [];
  const rawMaterial =
    typeof body.learningMaterial === 'string' ? body.learningMaterial.trim() : '';
  const learningMaterial = rawMaterial || topicsList.join(' • ');

  if (!subjectName || !learningMaterial) {
    return {
      systemInstruction: '',
      userPrompt: '',
      error: 'Isi Mata Pelajaran dan Materi Pembelajaran terlebih dahulu.',
    };
  }

  const className = safeStr(body.className, 'Kelas 4 A');
  const semester = safeStr(body.semester, 'Ganjil');
  const assessmentType = safeStr(body.assessmentType, 'Ulangan Harian');
  const formatMode = safeStr(body.formatMode, 'Campuran');
  const difficultyMode = safeStr(body.difficultyMode, 'Campuran');
  const rawCount = Number(body.questionCount);
  const questionCount = Number.isFinite(rawCount)
    ? Math.max(1, Math.min(25, Math.round(rawCount)))
    : 5;
  const rawStart = Number(body.startOrderNumber);
  const startOrderNumber =
    Number.isFinite(rawStart) && rawStart >= 1 ? Math.round(rawStart) : 1;
  const rawTotal = Number(body.totalQuestionCount);
  const totalQuestionCount =
    Number.isFinite(rawTotal) && rawTotal >= questionCount
      ? Math.min(50, Math.round(rawTotal))
      : questionCount;
  const endOrderNumber = startOrderNumber + questionCount - 1;

  const learningObjective = safeStr(
    body.learningObjective,
    `Peserta didik mampu memahami dan menerapkan konsep ${learningMaterial} pada mata pelajaran ${subjectName}.`
  );

  const faseHint = /^[Kk]elas\s*[12]\b/.test(className)
    ? 'Fase A (Kelas 1-2 SD): Gunakan kalimat pendek, konkret, dekat dengan keseharian anak.'
    : /^[Kk]elas\s*[34]\b/.test(className)
    ? 'Fase B (Kelas 3-4 SD): Gunakan konteks nyata, soal cerita sederhana, dan penalaran dasar.'
    : 'Fase C (Kelas 5-6 SD): Gunakan studi kasus singkat, analisis konsep, dan penalaran bertahap.';

  const formatInstruction =
    formatMode === 'Campuran'
      ? 'Kombinasikan bentuk soal Pilihan Ganda (~60%), Isian (~20%), dan Essay (~20%).'
      : `Semua butir soal WAJIB berbentuk "${formatMode}".`;

  const difficultyInstruction =
    difficultyMode === 'Campuran'
      ? 'Distribusikan tingkat kesulitan secara proporsional: ~30% Mudah (L1), ~45% Sedang (L2), dan ~25% Sulit (L3).'
      : `Semua butir soal WAJIB memiliki tingkat kesulitan "${difficultyMode}".`;

  const topicsBlock =
    topicsList.length > 1
      ? `- Daftar Topik / Materi yang Diajarkan (${topicsList.length} materi — WAJIB distribusikan butir soal secara merata pada kolom "materialTopic"):\n${topicsList
          .map((t, idx) => `  ${idx + 1}. ${t}`)
          .join('\n')}`
      : `- Topik / Materi Pembelajaran: ${topicsList[0] || learningMaterial}`;

  const rangeNote =
    totalQuestionCount > questionCount
      ? ` (Butir nomor ${startOrderNumber} s.d. ${endOrderNumber} dari total ${totalQuestionCount} soal paket ${assessmentType})`
      : '';

  const userPrompt = `Susunlah TEPAT ${questionCount} butir Kisi-Kisi & Soal Asesmen SD${rangeNote} dengan ketentuan berikut:
- Kelas / Karakteristik: ${className} (${faseHint})
- Semester: ${semester}
- Mata Pelajaran: ${subjectName}
- Jenis Penilaian: ${assessmentType}
${topicsBlock}
- Tujuan Pembelajaran Acuan: ${learningObjective}
- Pengaturan Bentuk Soal: ${formatInstruction}
- Pengaturan Tingkat Kesulitan: ${difficultyInstruction}
- Jumlah Butir Soal yang Harus Dihasilkan Sekarang: ${questionCount} butir

Pastikan setiap soal berbeda, kontekstual, sesuai topik yang diajarkan, dan langsung siap dipakai guru SD.`;

  return {
    systemInstruction: KISI_SOAL_SYSTEM_INSTRUCTION,
    userPrompt,
  };
}

function cleanKisiSoalOptionText(val) {
  return String(val || '')
    .replace(/^[A-Da-d]\s*[.)]\s+/, '')
    .trim()
    .slice(0, 400);
}

export function sanitizeKisiSoalOutput(raw, fallbackMeta = {}) {
  const parsed = parseBatchJsonPayload(raw);
  if (!parsed) return [];
  const arr = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray(parsed.items)
    ? parsed.items
    : [];

  const allowedFormats = new Set(['Pilihan Ganda', 'Isian', 'Essay']);
  const allowedDifficulties = new Set(['Mudah', 'Sedang', 'Sulit']);
  const topicsPool = Array.isArray(fallbackMeta.learningTopics)
    ? fallbackMeta.learningTopics.map((t) => String(t || '').trim()).filter(Boolean)
    : [];
  const defaultTopic =
    topicsPool[0] || String(fallbackMeta.learningMaterial || '').trim().slice(0, 200);
  const defaultTp = String(fallbackMeta.learningObjective || '').trim().slice(0, 400);
  const rawStart = Number(fallbackMeta.startOrderNumber);
  const startOrder = Number.isFinite(rawStart) && rawStart >= 1 ? Math.round(rawStart) : 1;
  const expectedCount = Math.max(
    1,
    Number(fallbackMeta.questionCount) || arr.length || 1
  );

  const items = [];
  for (let i = 0; i < arr.length && items.length < 50; i++) {
    const row = arr[i];
    if (!row || typeof row !== 'object') continue;
    const questionText = String(row.questionText || '').trim().slice(0, 1500);
    if (!questionText) continue;

    let format = String(row.format || '').trim();
    if (!allowedFormats.has(format)) {
      format =
        fallbackMeta.formatMode && allowedFormats.has(fallbackMeta.formatMode)
          ? fallbackMeta.formatMode
          : 'Pilihan Ganda';
    }

    let difficulty = String(row.difficulty || '').trim();
    if (!allowedDifficulties.has(difficulty)) {
      difficulty =
        fallbackMeta.difficultyMode && allowedDifficulties.has(fallbackMeta.difficultyMode)
          ? fallbackMeta.difficultyMode
          : 'Sedang';
    }

    const cognitiveLevel =
      String(row.cognitiveLevel || '').trim().slice(0, 30) ||
      (difficulty === 'Mudah'
        ? 'L1 (C1-C2)'
        : difficulty === 'Sedang'
        ? 'L2 (C3)'
        : 'L3 (C4-C6)');

    const optionA = format === 'Pilihan Ganda' ? cleanKisiSoalOptionText(row.optionA) : '';
    const optionB = format === 'Pilihan Ganda' ? cleanKisiSoalOptionText(row.optionB) : '';
    const optionC = format === 'Pilihan Ganda' ? cleanKisiSoalOptionText(row.optionC) : '';
    const optionD = format === 'Pilihan Ganda' ? cleanKisiSoalOptionText(row.optionD) : '';

    let answerKey = String(row.answerKey || '').trim().slice(0, 1000);
    if (format === 'Pilihan Ganda') {
      const letterMatch = /^([A-Da-d])\b/.exec(answerKey);
      answerKey = letterMatch ? letterMatch[1].toUpperCase() : 'A';
    }

    const rawWeight = Number(row.scoreWeight);
    const defaultWeight = format === 'Pilihan Ganda' ? 1 : format === 'Isian' ? 2 : 5;
    const scoreWeight =
      Number.isFinite(rawWeight) && rawWeight >= 1 && rawWeight <= 100
        ? Math.round(rawWeight)
        : defaultWeight;

    const fallbackItemTopic =
      topicsPool.length > 0
        ? topicsPool[Math.floor((items.length * topicsPool.length) / expectedCount)] || defaultTopic
        : defaultTopic;
    const orderNumber = startOrder + items.length;
    items.push({
      id: `item_${orderNumber}_${Math.random().toString(36).slice(2, 7)}`,
      orderNumber,
      learningObjective: String(row.learningObjective || defaultTp).trim().slice(0, 400),
      materialTopic: String(row.materialTopic || fallbackItemTopic).trim().slice(0, 200),
      indicator: String(row.indicator || '').trim().slice(0, 500),
      format,
      difficulty,
      cognitiveLevel,
      questionText,
      optionA,
      optionB,
      optionC,
      optionD,
      answerKey,
      scoringRubric:
        String(row.scoringRubric || '').trim().slice(0, 600) ||
        (format === 'Pilihan Ganda'
          ? 'Jawaban benar mendapat skor penuh; salah/kosong skor 0.'
          : 'Penilaian berdasarkan ketepatan jawaban dan kelengkapan konsep.'),
      scoreWeight,
    });
  }

  return items;
}


