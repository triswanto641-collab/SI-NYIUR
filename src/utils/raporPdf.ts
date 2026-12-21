import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  composeKokurikulerNarrative,
  isGradeSixClassName,
  type ClassName,
  type HomeroomTeacher,
  type KokurikulerStudentRecord,
  type RaporEkskulItem,
  type RaporFase,
  type RaporGradeRecord,
  type RaporPromotionDecision,
  type SchoolSettings,
  type Student,
} from '../types';
import {
  drawImageDataUrlInPdf,
  drawPrincipalSignatureInPdf,
  loadSchoolLogoDataUrl,
} from './schoolMedia';

// Standard A4 Portrait dimensions in mm
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;

export interface RaporStudentPdfParams {
  student: Student;
  className: ClassName;
  fase: RaporFase;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  grades: RaporGradeRecord[];
  kokurikulerRecord?: KokurikulerStudentRecord;
  extracurriculars: RaporEkskulItem[];
  sick: number;
  permission: number;
  absent: number;
  homeroomNote: string;
  heightCm?: string;
  weightKg?: string;
  healthHearing?: string;
  healthVision?: string;
  healthDental?: string;
  achievementAcademic?: string;
  achievementSports?: string;
  achievementArts?: string;
  promotionDecision?: RaporPromotionDecision;
  promotionTargetClass?: string;
  settings: SchoolSettings;
  teacher?: HomeroomTeacher;
  issueCity: string;
  issueDateDisplay: string;
}

function appendRaporStudentToPdf(
  doc: jsPDF,
  params: RaporStudentPdfParams,
  logoDataUrl: string | null
): void {
  const {
    student,
    className,
    fase,
    academicYear,
    semester,
    grades,
    kokurikulerRecord,
    extracurriculars,
    sick,
    permission,
    absent,
    homeroomNote,
    heightCm = '',
    weightKg = '',
    healthHearing = '',
    healthVision = '',
    healthDental = '',
    achievementAcademic = '',
    achievementSports = '',
    achievementArts = '',
    promotionDecision = '',
    promotionTargetClass = '',
    settings,
    teacher,
    issueCity,
    issueDateDisplay,
  } = params;

  const marginX = 14;
  const contentWidth = A4_WIDTH_MM - marginX * 2;
  const centerX = A4_WIDTH_MM / 2;

  drawImageDataUrlInPdf(doc, logoDataUrl, marginX + 2, 10, 15, 15);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('LAPORAN HASIL BELAJAR PESERTA DIDIK', centerX, 13.5, { align: 'center' });

  doc.setFontSize(10.5);
  doc.setTextColor(15, 41, 74);
  doc.text((settings.schoolName || 'SEKOLAH DASAR').toUpperCase(), centerX, 18.5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const addressLines = doc.splitTextToSize(settings.schoolAddress || '-', contentWidth - 40) as string[];
  doc.text(addressLines.slice(0, 2), centerX, 22.8, { align: 'center' });

  const headerBottomY = addressLines.length > 1 ? 28.5 : 26.5;
  doc.setDrawColor(15, 41, 74);
  doc.setLineWidth(0.6);
  doc.line(marginX, headerBottomY, A4_WIDTH_MM - marginX, headerBottomY);
  doc.setLineWidth(0.2);
  doc.line(marginX, headerBottomY + 1, A4_WIDTH_MM - marginX, headerBottomY + 1);

  // Identitas Peserta Didik
  let y = headerBottomY + 6.5;
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);

  const leftColLabelX = marginX;
  const leftColColonX = marginX + 34;
  const leftColValX = marginX + 37;
  const rightColLabelX = marginX + 118;
  const rightColColonX = marginX + 141;
  const rightColValX = marginX + 144;

  const infoRows: Array<[string, string, string, string]> = [
    ['Nama Peserta Didik', student.name || '-', 'Kelas', className],
    [
      'NISN / NIS',
      `${student.nisn || '-'} / ${student.nis || '-'}`,
      'Fase',
      fase,
    ],
    [
      'Nama Sekolah',
      settings.schoolName || '-',
      'Semester',
      `${semester} (${semester === 'Ganjil' ? '1 / Satu' : '2 / Dua'})`,
    ],
    ['Alamat Sekolah', settings.schoolAddress || '-', 'Tahun Ajaran', academicYear],
  ];

  infoRows.forEach(([lLabel, lVal, rLabel, rVal]) => {
    doc.setFont('helvetica', 'normal');
    doc.text(lLabel, leftColLabelX, y);
    doc.text(':', leftColColonX, y);
    doc.setFont('helvetica', 'bold');
    const leftLines = doc.splitTextToSize(lVal || '-', 62) as string[];
    doc.text(leftLines, leftColValX, y);

    doc.setFont('helvetica', 'normal');
    doc.text(rLabel, rightColLabelX, y);
    doc.text(':', rightColColonX, y);
    doc.setFont('helvetica', 'bold');
    const rightLines = doc.splitTextToSize(rVal || '-', 38) as string[];
    doc.text(rightLines, rightColValX, y);

    const lineCount = Math.max(leftLines.length, rightLines.length, 1);
    y += lineCount * 4.2 + 1.2;
  });

  y += 2.5;

  // A. Nilai Akademik
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 41, 74);
  doc.text('A. NILAI AKADEMIK DAN CAPAIAN KOMPETENSI', marginX, y);
  y += 2;

  const gradeRows =
    grades.length > 0
      ? grades.map((g, idx) => [
          String(idx + 1),
          g.subjectName,
          String(g.score),
          g.description || '-',
        ])
      : [['-', 'Belum ada nilai mata pelajaran yang diinput', '-', '-']];

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, top: 14, bottom: 14 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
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
      fontSize: 8,
      valign: 'middle',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 46, halign: 'left' },
      2: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: contentWidth - 76, halign: 'left' },
    },
    head: [['No', 'Mata Pelajaran', 'Nilai Akhir', 'Capaian Kompetensi']],
    body: gradeRows,
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 6;

  // KOKURIKULER
  if (y + 30 > A4_HEIGHT_MM - 16) {
    doc.addPage('a4', 'portrait');
    y = 16;
  }

  const kokurikulerNarrative = kokurikulerRecord
    ? kokurikulerRecord.deskripsiRaporKokurikuler?.trim() ||
      kokurikulerRecord.narrative?.trim() ||
      composeKokurikulerNarrative({
        studentName: student.name,
        activityName: kokurikulerRecord.activityName,
        activities: kokurikulerRecord.activityAssessments,
        strengthenedDimensions: kokurikulerRecord.strengthenedDimensions,
        needsStrengtheningDimensions: kokurikulerRecord.needsStrengtheningDimensions,
      })
    : 'Belum ada catatan kegiatan kokurikuler pada semester ini.';

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, top: 14, bottom: 14 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: 2.6,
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
      fontSize: 8.5,
      halign: 'left',
    },
    columnStyles: {
      0: { cellWidth: contentWidth, halign: 'left' },
    },
    head: [['KOKURIKULER']],
    body: [[kokurikulerNarrative]],
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 6;

  // B. Ekstrakurikuler
  if (y + 34 > A4_HEIGHT_MM - 16) {
    doc.addPage('a4', 'portrait');
    y = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 41, 74);
  doc.text('B. EKSTRAKURIKULER', marginX, y);
  y += 2;

  const validEkskul = extracurriculars.filter((e) => e.name.trim()).slice(0, 5);
  const ekskulRows =
    validEkskul.length > 0
      ? validEkskul.map((item, idx) => {
          const ketText = [
            item.grade ? `Predikat: ${item.grade}` : '',
            item.description ? item.description : '',
          ]
            .filter(Boolean)
            .join(' — ');
          return [String(idx + 1), item.name, ketText || '-'];
        })
      : [['1', '-', 'Tidak ada data kegiatan ekstrakurikuler']];

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, top: 14, bottom: 14 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2,
      textColor: [15, 23, 42],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
      valign: 'top',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 41, 74],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 56, halign: 'left' },
      2: { cellWidth: contentWidth - 66, halign: 'left' },
    },
    head: [['No', 'Kegiatan Ekstrakurikuler', 'Keterangan']],
    body: ekskulRows,
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 6;

  // C. Ketidakhadiran (Left) & D. Tinggi dan Berat Badan (Right) Side-by-Side
  if (y + 38 > A4_HEIGHT_MM - 16) {
    doc.addPage('a4', 'portrait');
    y = 16;
  }

  const colGap = 6;
  const halfWidth = (contentWidth - colGap) / 2; // 88mm each
  const rightColX = marginX + halfWidth + colGap;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 41, 74);
  doc.text('C. KETIDAKHADIRAN', marginX, y);
  doc.text('D. TINGGI DAN BERAT BADAN', rightColX, y);
  y += 2;

  const cdStartY = y;

  autoTable(doc, {
    startY: cdStartY,
    margin: { left: marginX, right: marginX + halfWidth + colGap, top: 14, bottom: 14 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2,
      textColor: [15, 23, 42],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { cellWidth: 56, fontStyle: 'normal' },
      1: { cellWidth: halfWidth - 56, halign: 'center', fontStyle: 'bold' },
    },
    body: [
      ['Sakit', `${sick} hari`],
      ['Izin', `${permission} hari`],
      ['Tanpa Keterangan', `${absent} hari`],
    ],
  });

  const cFinalY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cdStartY;

  autoTable(doc, {
    startY: cdStartY,
    margin: { left: rightColX, right: marginX, top: 14, bottom: 14 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 1.9,
      textColor: [15, 23, 42],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 41, 74],
      fontStyle: 'bold',
      fontSize: 7.8,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 45, halign: 'left' },
      2: { cellWidth: halfWidth - 54, halign: 'center', fontStyle: 'bold' },
    },
    head: [['No', 'Aspek yang Dinilai', 'Hasil']],
    body: [
      ['1', 'Tinggi Badan', heightCm.trim() ? `${heightCm.trim()} cm` : '-'],
      ['2', 'Berat Badan', weightKg.trim() ? `${weightKg.trim()} kg` : '-'],
    ],
  });

  const dFinalY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cdStartY;

  y = Math.max(cFinalY, dFinalY) + 6;

  // E. Kondisi Kesehatan
  if (y + 34 > A4_HEIGHT_MM - 16) {
    doc.addPage('a4', 'portrait');
    y = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 41, 74);
  doc.text('E. KONDISI KESEHATAN', marginX, y);
  y += 2;

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, top: 14, bottom: 14 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2,
      textColor: [15, 23, 42],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 41, 74],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 56, halign: 'left' },
      2: { cellWidth: contentWidth - 66, halign: 'left' },
    },
    head: [['No', 'Aspek Kesehatan', 'Keterangan']],
    body: [
      ['1', 'Pendengaran', healthHearing.trim() || '-'],
      ['2', 'Penglihatan', healthVision.trim() || '-'],
      ['3', 'Gigi', healthDental.trim() || '-'],
    ],
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 6;

  // F. Prestasi
  if (y + 34 > A4_HEIGHT_MM - 16) {
    doc.addPage('a4', 'portrait');
    y = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 41, 74);
  doc.text('F. PRESTASI', marginX, y);
  y += 2;

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, top: 14, bottom: 14 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2,
      textColor: [15, 23, 42],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 41, 74],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 56, halign: 'left' },
      2: { cellWidth: contentWidth - 66, halign: 'left' },
    },
    head: [['No', 'Jenis Prestasi', 'Keterangan']],
    body: [
      ['1', 'Akademis', achievementAcademic.trim() || '-'],
      ['2', 'Olahraga', achievementSports.trim() || '-'],
      ['3', 'Kesenian', achievementArts.trim() || '-'],
    ],
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 6;

  // G. Catatan Wali Kelas
  if (y + 32 > A4_HEIGHT_MM - 16) {
    doc.addPage('a4', 'portrait');
    y = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 41, 74);
  doc.text('G. CATATAN WALI KELAS', marginX, y);
  y += 2;

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, top: 14, bottom: 14 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: 3,
      textColor: [15, 23, 42],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
      minCellHeight: 14,
    },
    columnStyles: {
      0: { cellWidth: contentWidth },
    },
    body: [[homeroomNote.trim() || '-']],
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 6;

  // H. Catatan Orang Tua / Wali (Ruled Box for handwriting)
  if (y + 30 > A4_HEIGHT_MM - 16) {
    doc.addPage('a4', 'portrait');
    y = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 41, 74);
  doc.text('H. CATATAN ORANG TUA / WALI', marginX, y);
  y += 2;

  const parentBoxH = 20;
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.2);
  doc.rect(marginX, y, contentWidth, parentBoxH);

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.2);
  doc.setLineDashPattern([1.2, 1.2], 0);
  doc.line(marginX + 3, y + 6.5, marginX + contentWidth - 3, y + 6.5);
  doc.line(marginX + 3, y + 13, marginX + contentWidth - 3, y + 13);
  doc.setLineDashPattern([], 0);
  y += parentBoxH + 6;

  // Keputusan Kenaikan Kelas / Kelulusan (Khusus Semester 2 / Genap)
  if (semester === 'Genap') {
    const isKelasEnam = isGradeSixClassName(className);
    const resolvedNextClass = promotionTargetClass.trim() || '..................';
    const boxHeight = 23;

    if (y + boxHeight + 4 > A4_HEIGHT_MM - 16) {
      doc.addPage('a4', 'portrait');
      y = 16;
    }

    // Outer navy frame
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(15, 41, 74);
    doc.setLineWidth(0.45);
    doc.rect(marginX, y, contentWidth, boxHeight, 'FD');

    // Header band
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX + 0.22, y + 0.22, contentWidth - 0.44, 6.2, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(marginX, y + 6.4, marginX + contentWidth, y + 6.4);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 41, 74);
    doc.text(
      isKelasEnam ? 'KEPUTUSAN KELULUSAN :' : 'KEPUTUSAN :',
      marginX + 3,
      y + 4.5
    );

    // Lead-in sentence
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text(
      isKelasEnam
        ? 'Berdasarkan pencapaian seluruh kompetensi peserta didik pada akhir jenjang Sekolah Dasar, maka peserta didik dinyatakan:'
        : 'Berdasarkan pencapaian seluruh kompetensi pada semester 1 dan 2, peserta didik ditetapkan:',
      marginX + 3,
      y + 11.4
    );

    // Decision statement
    const decY = y + 18.2;
    if (isKelasEnam) {
      if (promotionDecision === 'lulus') {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.2);
        doc.setTextColor(6, 95, 70);
        doc.text('LULUS', marginX + 3, decY);
        const w = doc.getTextWidth('LULUS');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.4);
        doc.setTextColor(15, 23, 42);
        doc.text(
          ` dari satuan pendidikan ${settings.schoolName || 'Sekolah Dasar'}.`,
          marginX + 3 + w,
          decY
        );
      } else if (promotionDecision === 'tidak_lulus') {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.2);
        doc.setTextColor(159, 18, 57);
        doc.text('TIDAK LULUS', marginX + 3, decY);
        const w = doc.getTextWidth('TIDAK LULUS');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.4);
        doc.setTextColor(15, 23, 42);
        doc.text(
          ` dari satuan pendidikan ${settings.schoolName || 'Sekolah Dasar'}.`,
          marginX + 3 + w,
          decY
        );
      } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(15, 41, 74);
        doc.text('LULUS / TIDAK LULUS', marginX + 3, decY);
        const w = doc.getTextWidth('LULUS / TIDAK LULUS');
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.4);
        doc.setTextColor(100, 116, 139);
        doc.text('   (* Coret yang tidak perlu)', marginX + 3 + w, decY);
      }
    } else if (promotionDecision === 'naik') {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      const prefix = 'Naik ke ';
      doc.text(prefix, marginX + 3, decY);
      const pw = doc.getTextWidth(prefix);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(15, 41, 74);
      doc.text(resolvedNextClass, marginX + 3 + pw, decY);
      const tw = doc.getTextWidth(resolvedNextClass);
      doc.setDrawColor(15, 41, 74);
      doc.setLineWidth(0.35);
      doc.line(marginX + 3 + pw, decY + 1, marginX + 3 + pw + tw, decY + 1);
    } else if (promotionDecision === 'tidak_naik') {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      const prefix = 'Tinggal di ';
      doc.text(prefix, marginX + 3, decY);
      const pw = doc.getTextWidth(prefix);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(159, 18, 57);
      doc.text(className, marginX + 3 + pw, decY);
      const cw = doc.getTextWidth(className);
      doc.setDrawColor(159, 18, 57);
      doc.setLineWidth(0.35);
      doc.line(marginX + 3 + pw, decY + 1, marginX + 3 + pw + cw, decY + 1);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      doc.text('  (Tidak Naik Kelas)', marginX + 3 + pw + cw, decY);
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 41, 74);
      const textStart = 'Naik / Tinggal di kelas : ................................';
      doc.text(textStart, marginX + 3, decY);
      const tw = doc.getTextWidth(textStart);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.4);
      doc.setTextColor(100, 116, 139);
      doc.text('   (* Coret yang tidak perlu)', marginX + 3 + tw, decY);
    }

    y += boxHeight + 7;
  } else {
    y += 2;
  }

  // Signature block (Orang Tua/Wali, Wali Kelas, dan Kepala Sekolah)
  if (y + 62 > A4_HEIGHT_MM - 14) {
    doc.addPage('a4', 'portrait');
    y = 18;
  }

  const leftSigX = marginX + 6;
  const rightSigX = A4_WIDTH_MM - marginX - 68;
  const city = issueCity.trim() || settings.city || 'Tempat';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);

  doc.text('Mengetahui,', leftSigX, y);
  doc.text('Orang Tua / Wali,', leftSigX, y + 4.5);

  const cityDateLines = doc.splitTextToSize(`${city}, ${issueDateDisplay}`, 66) as string[];
  doc.text(cityDateLines[0] || '', rightSigX, y);
  doc.text(`Wali ${className},`, rightSigX, y + 4.5);

  doc.setFont('helvetica', 'bold');
  doc.text('( ........................................ )', leftSigX, y + 21);
  const teacherNameLines = doc.splitTextToSize(
    teacher?.name || '........................................',
    66
  ) as string[];
  doc.text(teacherNameLines, rightSigX, y + 21);

  const teacherNipOffset = Math.max(0, teacherNameLines.length - 1) * 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(
    teacher?.nip ? `NIP. ${teacher.nip}` : 'NIP. -',
    rightSigX,
    y + 25.5 + teacherNipOffset
  );

  const headY = y + 32 + teacherNipOffset;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Mengetahui,', centerX, headY, { align: 'center' });
  doc.text('Kepala Sekolah,', centerX, headY + 4.5, { align: 'center' });
  drawPrincipalSignatureInPdf(doc, settings, centerX, headY + 5.5, {
    align: 'center',
    widthMm: 32,
    heightMm: 14,
  });

  doc.setFont('helvetica', 'bold');
  const principalNameLines = doc.splitTextToSize(
    settings.principalName || '........................................',
    110
  ) as string[];
  doc.text(principalNameLines, centerX, headY + 21, {
    align: 'center',
  });
  const principalNipOffset = Math.max(0, principalNameLines.length - 1) * 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(
    settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -',
    centerX,
    headY + 25.5 + principalNipOffset,
    { align: 'center' }
  );
}

export async function exportRaporStudentPdfA4(
  params: RaporStudentPdfParams
): Promise<string> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const logoDataUrl = await loadSchoolLogoDataUrl(params.settings);
  appendRaporStudentToPdf(doc, params, logoDataUrl);

  const safeStudent = (params.student.name || 'Siswa').replace(/[^\w-]+/g, '_').slice(0, 36);
  const safeClass = params.className.replace(/[^\w-]+/g, '_');
  const filename = `Rapor_${safeStudent}_${safeClass}_${params.semester}.pdf`;
  doc.save(filename);
  return filename;
}

export async function exportRaporBatchPdfA4(params: {
  items: RaporStudentPdfParams[];
  className: ClassName;
  semester: 'Ganjil' | 'Genap';
  settings: SchoolSettings;
}): Promise<{ filename: string; count: number }> {
  const { items, className, semester, settings } = params;
  if (items.length === 0) {
    throw new Error('Tidak ada rapor siswa yang siap disimpan ke PDF.');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const logoDataUrl = await loadSchoolLogoDataUrl(settings);

  items.forEach((item, index) => {
    if (index > 0) {
      doc.addPage('a4', 'portrait');
    }
    appendRaporStudentToPdf(doc, item, logoDataUrl);
  });

  const safeClass = className.replace(/[^\w-]+/g, '_');
  const filename = `Rapor_Semua_${safeClass}_${semester}_${items.length}Siswa.pdf`;
  doc.save(filename);
  return { filename, count: items.length };
}
