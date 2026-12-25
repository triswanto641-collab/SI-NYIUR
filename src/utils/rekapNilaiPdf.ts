import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  formatIndonesianDate,
  getLocalDateISO,
  type ClassName,
  type HomeroomTeacher,
  type RaporFase,
  type RaporStudentRankInfo,
  type SchoolSettings,
  type Student,
} from '../types';
import {
  drawImageDataUrlInPdf,
  drawPrincipalSignatureInPdf,
  loadSchoolLogoDataUrl,
} from './schoolMedia';

const A4_LANDSCAPE_WIDTH_MM = 297;
const A4_LANDSCAPE_HEIGHT_MM = 210;

export function getShortSubjectHeader(subj: string): string {
  const lower = subj.trim().toLowerCase();
  if (lower.includes('pendidikan agama')) return 'PABP';
  if (lower.includes('pendidikan pancasila')) return 'Pancasila';
  if (lower.includes('bahasa indonesia')) return 'B. Indo';
  if (lower.includes('matematika')) return 'Matematika';
  if (lower.includes('ipas')) return 'IPAS';
  if (lower.includes('pjok')) return 'PJOK';
  if (lower.includes('bahasa inggris')) return 'B. Inggris';
  if (lower.includes('muatan lokal')) return 'Mulok';
  return subj.length > 14 ? `${subj.slice(0, 12)}..` : subj;
}

export async function exportRekapNilaiPdfA4Landscape(params: {
  settings: SchoolSettings;
  className: ClassName;
  fase: RaporFase;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  teacher?: HomeroomTeacher;
  subjectOptions: string[];
  students: Student[];
  scoresByStudentAndSubject: Record<string, Record<string, number | null>>;
  rankingsByStudent: Record<string, RaporStudentRankInfo>;
}): Promise<string> {
  const {
    settings,
    className,
    fase,
    academicYear,
    semester,
    teacher,
    subjectOptions,
    students,
    scoresByStudentAndSubject,
    rankingsByStudent,
  } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const marginX = 12;
  const contentWidth = A4_LANDSCAPE_WIDTH_MM - marginX * 2;
  const centerX = A4_LANDSCAPE_WIDTH_MM / 2;

  const logoDataUrl = await loadSchoolLogoDataUrl(settings);
  drawImageDataUrlInPdf(doc, logoDataUrl, marginX + 4, 8.5, 14, 14);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 41, 74);
  doc.text('REKAPITULASI NILAI RAPOR PESERTA DIDIK', centerX, 13, { align: 'center' });

  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text((settings.schoolName || 'SEKOLAH DASAR').toUpperCase(), centerX, 18, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Kelas: ${className} (${fase})   |   Semester: ${semester}   |   Tahun Ajaran: ${academicYear}`,
    centerX,
    22.8,
    { align: 'center' }
  );

  doc.setDrawColor(15, 41, 74);
  doc.setLineWidth(0.5);
  doc.line(marginX, 25.5, A4_LANDSCAPE_WIDTH_MM - marginX, 25.5);

  const headRow = [
    'No',
    'Nama Siswa',
    'NISN / NIS',
    ...subjectOptions.map(getShortSubjectHeader),
    'Jumlah',
    'Rata-rata',
    'Peringkat',
  ];

  const bodyRows =
    students.length > 0
      ? students.map((stu, idx) => {
          const scoreMap = scoresByStudentAndSubject[stu.id] || {};
          const rankInfo = rankingsByStudent[stu.id];
          const subjectCells = subjectOptions.map((subj) => {
            const val = scoreMap[subj];
            return typeof val === 'number' && Number.isFinite(val) ? String(val) : '-';
          });
          const hasScores = (rankInfo?.subjectCount || 0) > 0;
          return [
            String(idx + 1),
            stu.name,
            `${stu.nisn || '-'}\n${stu.nis || '-'}`,
            ...subjectCells,
            hasScores ? String(rankInfo.totalScore) : '-',
            hasScores ? String(rankInfo.averageScore) : '-',
            rankInfo?.rank ? String(rankInfo.rank) : '-',
          ];
        })
      : [
          [
            '-',
            'Belum ada data siswa di kelas ini',
            '-',
            ...subjectOptions.map(() => '-'),
            '-',
            '-',
            '-',
          ],
        ];

  const fixedColsWidth = 9 + 44 + 24 + 15 + 16 + 16; // No, Nama, NISN, Jumlah, Rata, Peringkat = 124mm
  const availableSubjWidth = Math.max(80, contentWidth - fixedColsWidth);
  const perSubjWidth =
    subjectOptions.length > 0 ? availableSubjWidth / subjectOptions.length : 15;

  const columnStyles: Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right'; fontStyle?: 'bold' | 'normal' }> = {
    0: { cellWidth: 9, halign: 'center' },
    1: { cellWidth: 44, halign: 'left' },
    2: { cellWidth: 24, halign: 'center' },
  };
  subjectOptions.forEach((_, idx) => {
    columnStyles[3 + idx] = { cellWidth: perSubjWidth, halign: 'center' };
  });
  const baseIdx = 3 + subjectOptions.length;
  columnStyles[baseIdx] = { cellWidth: 15, halign: 'center', fontStyle: 'bold' };
  columnStyles[baseIdx + 1] = { cellWidth: 16, halign: 'center', fontStyle: 'bold' };
  columnStyles[baseIdx + 2] = { cellWidth: 16, halign: 'center', fontStyle: 'bold' };

  autoTable(doc, {
    startY: 29,
    margin: { left: marginX, right: marginX, top: 14, bottom: 14 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 1.6,
      textColor: [15, 23, 42],
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 41, 74],
      fontStyle: 'bold',
      fontSize: 7.4,
      halign: 'center',
      valign: 'middle',
    },
    columnStyles,
    head: [headRow],
    body: bodyRows,
  });

  let y =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 40) + 8;

  if (y + 34 > A4_LANDSCAPE_HEIGHT_MM - 10) {
    doc.addPage('a4', 'landscape');
    y = 18;
  }

  const city = settings.city || 'Jakarta';
  const dateDisplay = formatIndonesianDate(getLocalDateISO());

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Mengetahui,', marginX + 10, y);
  doc.text('Kepala Sekolah,', marginX + 10, y + 4.2);
  drawPrincipalSignatureInPdf(doc, settings, marginX + 10, y + 2.2, {
    align: 'left',
    widthMm: 30,
    heightMm: 13.5,
  });

  doc.text(`${city}, ${dateDisplay}`, A4_LANDSCAPE_WIDTH_MM - marginX - 70, y);
  doc.text(`Wali ${className},`, A4_LANDSCAPE_WIDTH_MM - marginX - 70, y + 4.2);

  doc.setFont('helvetica', 'bold');
  doc.text(settings.principalName || '........................................', marginX + 10, y + 15.8);
  doc.text(teacher?.name || '........................................', A4_LANDSCAPE_WIDTH_MM - marginX - 70, y + 15.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(
    settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -',
    marginX + 10,
    y + 20.2
  );
  doc.text(
    teacher?.nip ? `NIP. ${teacher.nip}` : 'NIP. -',
    A4_LANDSCAPE_WIDTH_MM - marginX - 70,
    y + 20.2
  );

  const safeClass = className.replace(/[^\w-]+/g, '_');
  const filename = `Rekap_Nilai_${safeClass}_${semester}.pdf`;
  doc.save(filename);
  return filename;
}
