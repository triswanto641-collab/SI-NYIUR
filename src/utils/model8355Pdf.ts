import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  calculateAgeDetail,
  SCHOOL_LOGO_URL,
  type ClassName,
  type HomeroomTeacher,
  type Model8355Entry,
  type SchoolSettings,
  type Student,
} from '../types';

// Indonesian F4 / Folio landscape dimensions in millimeters (330mm x 215mm)
const F4_WIDTH_MM = 330;
const F4_HEIGHT_MM = 215;

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const absUrl = new URL(SCHOOL_LOGO_URL, window.location.origin).href;
    const res = await fetch(absUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function drawSchoolHeader(
  doc: jsPDF,
  logoDataUrl: string | null,
  settings: SchoolSettings,
  title: string,
  subtitle: string
): number {
  const marginX = 12;
  const centerX = F4_WIDTH_MM / 2;

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', marginX + 10, 9, 16, 16);
    } catch {
      // Ignore logo render errors if format unsupported
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text((settings.schoolName || 'SEKOLAH DASAR').toUpperCase(), centerX, 13, {
    align: 'center',
  });

  if (settings.schoolAddress) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(settings.schoolAddress, centerX, 17.5, { align: 'center' });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 41, 74);
  doc.text(title, centerX, 23, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(subtitle, centerX, 27.5, { align: 'center' });

  doc.setDrawColor(15, 41, 74);
  doc.setLineWidth(0.5);
  doc.line(marginX, 30, F4_WIDTH_MM - marginX, 30);

  return 34;
}

function formatGenderShort(gender?: '' | 'L' | 'P'): string {
  if (gender === 'L') return 'Laki-laki';
  if (gender === 'P') return 'Perempuan';
  return '-';
}

export async function exportModel8355ClassPdfF4(params: {
  activeClass: ClassName;
  students: Student[];
  model8355ByStudent: Record<string, Model8355Entry>;
  settings: SchoolSettings;
  teacher?: HomeroomTeacher;
  todayIso: string;
  todayDisplay: string;
}): Promise<string> {
  const {
    activeClass,
    students,
    model8355ByStudent,
    settings,
    teacher,
    todayIso,
    todayDisplay,
  } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [F4_WIDTH_MM, F4_HEIGHT_MM],
  });

  const logoDataUrl = await loadLogoDataUrl();
  const subtitle = `Tahun Pelajaran ${settings.academicYear} · Semester ${settings.semester}${
    teacher?.name ? ` · Wali Kelas: ${teacher.name}` : ''
  } · Per Tanggal ${todayDisplay} (Kertas F4)`;

  const startY = drawSchoolHeader(
    doc,
    logoDataUrl,
    settings,
    `DAFTAR IDENTITAS SISWA (MODEL 8355) — ${activeClass.toUpperCase()}`,
    subtitle
  );

  let male = 0;
  let female = 0;

  const bodyRows = students.map((stu, idx) => {
    const ext = model8355ByStudent[stu.id];
    if (ext?.gender === 'L') male++;
    else if (ext?.gender === 'P') female++;
    const age = ext?.birthDate ? calculateAgeDetail(ext.birthDate, todayIso) : null;

    return [
      String(idx + 1),
      stu.name || '-',
      stu.nis || '-',
      formatGenderShort(ext?.gender),
      stu.nisn || '-',
      ext?.birthPlace || '-',
      ext?.birthDate || '-',
      ext?.nik || '-',
      ext?.religion || '-',
      ext?.address || '-',
      ext?.fatherName || '-',
      ext?.motherName || '-',
      age ? age.shortLabel : '-',
    ];
  });

  autoTable(doc, {
    startY,
    margin: { left: 10, right: 10, top: 12, bottom: 12 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.3,
      cellPadding: 1.8,
      textColor: [15, 23, 42],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 41, 74],
      fontStyle: 'bold',
      fontSize: 7.3,
      valign: 'middle',
      halign: 'left',
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 36 },
      2: { cellWidth: 18 },
      3: { cellWidth: 18 },
      4: { cellWidth: 22 },
      5: { cellWidth: 24 },
      6: { cellWidth: 21 },
      7: { cellWidth: 28 },
      8: { cellWidth: 17 },
      9: { cellWidth: 42 },
      10: { cellWidth: 27 },
      11: { cellWidth: 27 },
      12: { cellWidth: 22 },
    },
    head: [
      [
        'No',
        'Nama',
        'NIS',
        'Jenis Kelamin',
        'NISN',
        'Tempat Lahir',
        'Tanggal Lahir\n(Thn-Bln-Tgl)',
        'NIK',
        'Agama',
        'Alamat',
        'Nama Ayah',
        'Nama Ibu',
        'Umur',
      ],
    ],
    body: bodyRows,
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? startY) +
    6;

  let cursorY = finalY;
  if (cursorY + 38 > F4_HEIGHT_MM - 8) {
    doc.addPage([F4_WIDTH_MM, F4_HEIGHT_MM], 'landscape');
    cursorY = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Ringkasan ${activeClass}: Laki-laki = ${male} · Perempuan = ${female} · Total = ${students.length} siswa`,
    10,
    cursorY
  );

  const sigY = cursorY + 7;
  const leftX = 24;
  const rightX = 228;
  const city = settings.city || 'Tempat';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Mengetahui,', leftX, sigY);
  doc.text('Kepala Sekolah', leftX, sigY + 4.5);

  doc.text(`${city}, ${todayDisplay}`, rightX, sigY);
  doc.text(`Wali ${activeClass}`, rightX, sigY + 4.5);

  doc.setFont('helvetica', 'bold');
  doc.text(settings.principalName || '........................................', leftX, sigY + 21);
  doc.text(teacher?.name || '........................................', rightX, sigY + 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -',
    leftX,
    sigY + 25.5
  );
  doc.text(teacher?.nip ? `NIP. ${teacher.nip}` : 'NIP. -', rightX, sigY + 25.5);

  const safeClass = activeClass.replace(/\s+/g, '_');
  const filename = `Model_8355_${safeClass}_F4.pdf`;
  doc.save(filename);
  return filename;
}

export async function exportModel8355SummaryPdfF4(params: {
  schoolSummaryRows: Array<{
    no: number;
    className: ClassName;
    teacherName: string;
    male: number;
    female: number;
    unset: number;
    total: number;
  }>;
  grandTotals: { male: number; female: number; unset: number; total: number };
  settings: SchoolSettings;
  todayDisplay: string;
}): Promise<string> {
  const { schoolSummaryRows, grandTotals, settings, todayDisplay } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [F4_WIDTH_MM, F4_HEIGHT_MM],
  });

  const logoDataUrl = await loadLogoDataUrl();
  const subtitle = `Tahun Pelajaran ${settings.academicYear} · Semester ${settings.semester} · Per Tanggal ${todayDisplay} (Kertas F4)`;

  const startY = drawSchoolHeader(
    doc,
    logoDataUrl,
    settings,
    'REKAPITULASI DAFTAR SISWA MODEL 8355 — SELURUH KELAS',
    subtitle
  );

  autoTable(doc, {
    startY,
    margin: { left: 14, right: 14, top: 12, bottom: 12 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 41, 74],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [248, 250, 252],
      textColor: [15, 41, 74],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center' },
      1: { cellWidth: 42 },
      2: { cellWidth: 112 },
      3: { cellWidth: 32, halign: 'center' },
      4: { cellWidth: 36, halign: 'center' },
      5: { cellWidth: 34, halign: 'center' },
      6: { cellWidth: 32, halign: 'right' },
    },
    head: [
      ['No', 'Kelas', 'Wali Kelas', 'Laki-laki (L)', 'Perempuan (P)', 'Belum Diisi L/P', 'Jumlah Siswa'],
    ],
    body: schoolSummaryRows.map((row) => [
      String(row.no),
      row.className,
      row.teacherName,
      String(row.male),
      String(row.female),
      String(row.unset),
      String(row.total),
    ]),
    foot: [
      [
        '',
        '',
        'TOTAL SELURUH SEKOLAH',
        String(grandTotals.male),
        String(grandTotals.female),
        String(grandTotals.unset),
        String(grandTotals.total),
      ],
    ],
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? startY) +
    8;

  let sigY = finalY;
  if (sigY + 34 > F4_HEIGHT_MM - 8) {
    doc.addPage([F4_WIDTH_MM, F4_HEIGHT_MM], 'landscape');
    sigY = 18;
  }

  const rightX = 232;
  const city = settings.city || 'Tempat';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`${city}, ${todayDisplay}`, rightX, sigY);
  doc.text('Kepala Sekolah,', rightX, sigY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.text(settings.principalName || '........................................', rightX, sigY + 21);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -',
    rightX,
    sigY + 25.5
  );

  const filename = 'Rekap_Model_8355_Sekolah_F4.pdf';
  doc.save(filename);
  return filename;
}
