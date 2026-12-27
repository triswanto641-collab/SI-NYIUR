import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  formatJournalDateWithDay,
  type ClassName,
  type HomeroomTeacher,
  type SchoolSettings,
  type TeachingJournalEntry,
} from '../types';
import {
  drawImageDataUrlInPdf,
  drawPrincipalSignatureInPdf,
  loadSchoolLogoDataUrl,
} from './schoolMedia';

const A4_LANDSCAPE_WIDTH_MM = 297;
const A4_LANDSCAPE_HEIGHT_MM = 210;

export async function exportJurnalKuPdfA4(params: {
  entries: TeachingJournalEntry[];
  activeClass: ClassName;
  semester: 'Ganjil' | 'Genap';
  subjectFilter: string;
  settings: SchoolSettings;
  teacher?: HomeroomTeacher;
  teacherDisplayName?: string;
  todayDisplay: string;
}): Promise<string> {
  const {
    entries,
    activeClass,
    semester,
    subjectFilter,
    settings,
    teacher,
    teacherDisplayName,
    todayDisplay,
  } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const marginX = 12;
  const centerX = A4_LANDSCAPE_WIDTH_MM / 2;
  const logoDataUrl = await loadSchoolLogoDataUrl(settings);

  drawImageDataUrlInPdf(doc, logoDataUrl, marginX + 6, 8, 16, 16);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text((settings.schoolName || 'SEKOLAH DASAR').toUpperCase(), centerX, 12.5, {
    align: 'center',
  });

  if (settings.schoolAddress) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(settings.schoolAddress, centerX, 17, { align: 'center' });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 41, 74);
  doc.text('JURNAL HARIAN MENGAJAR GURU (JURNALKU)', centerX, 22.5, { align: 'center' });

  const subjectLabel =
    subjectFilter === 'ALL' ? 'Semua Mata Pelajaran' : subjectFilter;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Kelas: ${activeClass}  |  Semester: ${semester}  |  Mata Pelajaran: ${subjectLabel}  |  Tahun Ajaran ${
      settings.academicYear || '2026/2027'
    }`,
    centerX,
    27,
    { align: 'center' }
  );

  doc.setDrawColor(15, 41, 74);
  doc.setLineWidth(0.5);
  doc.line(marginX, 29.5, A4_LANDSCAPE_WIDTH_MM - marginX, 29.5);

  const body = entries.map((entry) => {
    const objectiveText =
      subjectFilter === 'ALL'
        ? `[${entry.subjectName}]\n${entry.learningObjective}`
        : entry.learningObjective;

    return [
      entry.jamKe || '-',
      entry.tpNumber || '-',
      objectiveText,
      entry.activitySummary || '-',
      entry.reflectionFollowUp || '-',
      formatJournalDateWithDay(entry.journalDate),
    ];
  });

  autoTable(doc, {
    startY: 33,
    margin: { left: marginX, right: marginX, bottom: 14 },
    head: [
      [
        'JUMLAH JP',
        'NO TP',
        'TUJUAN PEMBELAJARAN',
        'MATERI POKOK',
        'PENILAIAN',
        'HARI/TANGGAL',
      ],
    ],
    body,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.4,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 41, 74],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 68 },
      3: { cellWidth: 68 },
      4: { cellWidth: 58 },
      5: { cellWidth: 37 },
    },
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 40) + 8;
  let sigY = finalY;
  if (sigY + 38 > A4_LANDSCAPE_HEIGHT_MM - 10) {
    doc.addPage('a4', 'landscape');
    sigY = 20;
  }

  const leftSigX = 30;
  const rightSigX = A4_LANDSCAPE_WIDTH_MM - 85;
  const guruName = teacher?.name || teacherDisplayName || '.........................';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Mengetahui,', leftSigX, sigY);
  doc.text('Kepala Sekolah,', leftSigX, sigY + 4.5);
  drawPrincipalSignatureInPdf(doc, settings, leftSigX - 6, sigY + 6.5, {
    align: 'left',
    widthMm: 34,
    heightMm: 15,
    followOffsets: true,
    fitHorizontalAlign: 'left',
    minXMm: 8,
  });
  doc.setFont('helvetica', 'bold');
  doc.text(settings.principalName || '.........................', leftSigX, sigY + 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -', leftSigX, sigY + 28.5);

  doc.setFontSize(9);
  doc.text(`${settings.city || 'Tempat'}, ${todayDisplay}`, rightSigX, sigY);
  doc.text(`Guru / Wali ${activeClass},`, rightSigX, sigY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.text(guruName, rightSigX, sigY + 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(teacher?.nip ? `NIP. ${teacher.nip}` : 'NIP. -', rightSigX, sigY + 28.5);

  const safeClass = activeClass.replace(/\s+/g, '_');
  const safeSubject =
    subjectFilter === 'ALL'
      ? 'Semua_Mapel'
      : subjectFilter.replace(/[^\w\s-]/g, '').replace(/\s+/g, '_');
  const fileName = `JurnalKu_${safeClass}_${semester}_${safeSubject}.pdf`;
  doc.save(fileName);
  return fileName;
}
