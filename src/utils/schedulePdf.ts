import jsPDF from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import {
  CLASS_LIST,
  SCHEDULE_DAYS,
  SCHOOL_LOGO_URL,
  type ClassName,
  type HomeroomTeacher,
  type LessonScheduleItem,
  type SchoolSettings,
} from '../types';
import { buildMatrixTimelineRows } from './scheduleTimeline';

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
      // Ignore logo render errors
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

export async function exportClassSchedulePdfF4(params: {
  activeClass: ClassName;
  items: LessonScheduleItem[];
  settings: SchoolSettings;
  teacher?: HomeroomTeacher;
  todayDisplay: string;
  semester?: 'Ganjil' | 'Genap';
}): Promise<string> {
  const { activeClass, items, settings, teacher, todayDisplay, semester } = params;
  const activeSemester = semester || settings.semester;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [F4_WIDTH_MM, F4_HEIGHT_MM],
  });

  const logoDataUrl = await loadLogoDataUrl();
  const subtitle = `Tahun Pelajaran ${settings.academicYear} · Semester ${activeSemester}${
    teacher?.name ? ` · Wali Kelas: ${teacher.name}` : ''
  } (Kertas F4)`;

  const startY = drawSchoolHeader(
    doc,
    logoDataUrl,
    settings,
    `JADWAL PELAJARAN — ${activeClass.toUpperCase()}`,
    subtitle
  );

  const timelineRows = buildMatrixTimelineRows({
    items,
    selectedDayFilter: 'ALL',
  });

  const body: RowInput[] = timelineRows.map((row) => {
    if (row.kind === 'break') {
      return [
        {
          content: 'Istirahat',
          styles: {
            fillColor: [254, 243, 199],
            textColor: [146, 64, 14],
            fontStyle: 'bold',
            halign: 'center',
          },
        },
        {
          content: `${row.breakSlot.startTime} - ${row.breakSlot.endTime}`,
          styles: {
            fillColor: [254, 243, 199],
            textColor: [146, 64, 14],
            fontStyle: 'bold',
            halign: 'center',
          },
        },
        {
          content: `${row.breakSlot.label.toUpperCase()} (${row.breakSlot.startTime} – ${row.breakSlot.endTime}) · ${row.breakSlot.notes}`,
          colSpan: SCHEDULE_DAYS.length,
          styles: {
            fillColor: [254, 243, 199],
            textColor: [146, 64, 14],
            fontStyle: 'bold',
            halign: 'center',
          },
        },
      ];
    }

    const dayCells = SCHEDULE_DAYS.map((day) => {
      const dayItems = row.byDay[day] || [];
      if (dayItems.length === 0) return '-';
      return dayItems
        .map((entry) => {
          const parts = [entry.isFixed ? `${entry.subject} (Jadwal Baku)` : entry.subject];
          if (entry.teacherName) parts.push(`(${entry.teacherName})`);
          if (entry.notes) parts.push(`[${entry.notes}]`);
          return parts.join('\n');
        })
        .join('\n---\n');
    });

    return [
      String(row.periodNumber),
      `${row.startTime} - ${row.endTime}`,
      ...dayCells,
    ];
  });

  autoTable(doc, {
    startY,
    margin: { left: 12, right: 12, bottom: 14 },
    head: [['Nomor', 'Waktu', ...SCHEDULE_DAYS]],
    body,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 41, 74],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      halign: 'center',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 30, halign: 'center' },
      2: { cellWidth: 51.6 },
      3: { cellWidth: 51.6 },
      4: { cellWidth: 51.6 },
      5: { cellWidth: 51.6 },
      6: { cellWidth: 51.6 },
    },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || startY) + 8;
  let sigY = finalY;
  if (sigY + 34 > F4_HEIGHT_MM - 10) {
    doc.addPage([F4_WIDTH_MM, F4_HEIGHT_MM], 'landscape');
    sigY = 20;
  }

  const leftSigX = 36;
  const rightSigX = F4_WIDTH_MM - 92;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Mengetahui,', leftSigX, sigY);
  doc.text('Kepala Sekolah,', leftSigX, sigY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.text(settings.principalName || '.........................', leftSigX, sigY + 23);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -', leftSigX, sigY + 27.5);

  doc.setFontSize(9);
  doc.text(`${settings.city || 'Tempat'}, ${todayDisplay}`, rightSigX, sigY);
  doc.text(`Wali ${activeClass},`, rightSigX, sigY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.text(teacher?.name || '.........................', rightSigX, sigY + 23);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(teacher?.nip ? `NIP. ${teacher.nip}` : 'NIP. -', rightSigX, sigY + 27.5);

  const safeClassName = activeClass.replace(/\s+/g, '_');
  const fileName = `Jadwal_Pelajaran_${safeClassName}_F4.pdf`;
  doc.save(fileName);
  return fileName;
}

export async function exportAllSchedulesSummaryPdfF4(params: {
  schedules: LessonScheduleItem[];
  teachersByClass: Partial<Record<ClassName, HomeroomTeacher>>;
  availableClasses?: ClassName[];
  settings: SchoolSettings;
  todayDisplay: string;
  semester?: 'Ganjil' | 'Genap';
}): Promise<string> {
  const { schedules, teachersByClass, availableClasses, settings, todayDisplay, semester } = params;
  const classList =
    availableClasses && availableClasses.length > 0 ? availableClasses : [...CLASS_LIST];
  const activeSemester = semester || settings.semester;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [F4_WIDTH_MM, F4_HEIGHT_MM],
  });

  const logoDataUrl = await loadLogoDataUrl();
  const startY = drawSchoolHeader(
    doc,
    logoDataUrl,
    settings,
    'REKAP JADWAL PELAJARAN SEMUA ROMBEL',
    `Tahun Pelajaran ${settings.academicYear} · Semester ${activeSemester} · Dicetak ${todayDisplay} (Kertas F4)`
  );

  const body = classList.map((cls, idx) => {
    const classItems = schedules.filter((s) => s.className === cls);
    const dayCounts = SCHEDULE_DAYS.map(
      (day) => `${classItems.filter((s) => s.day === day).length} JP`
    );
    return [
      String(idx + 1),
      cls,
      teachersByClass[cls]?.name || '-',
      ...dayCounts,
      `${classItems.length} JP`,
    ];
  });

  autoTable(doc, {
    startY,
    margin: { left: 12, right: 12, bottom: 14 },
    head: [['No', 'Rombel / Kelas', 'Wali Kelas', ...SCHEDULE_DAYS, 'Total']],
    body,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.5,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 41, 74],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 34, fontStyle: 'bold' },
      2: { cellWidth: 76 },
      3: { cellWidth: 30, halign: 'center' },
      4: { cellWidth: 30, halign: 'center' },
      5: { cellWidth: 30, halign: 'center' },
      6: { cellWidth: 30, halign: 'center' },
      7: { cellWidth: 30, halign: 'center' },
      8: { cellWidth: 34, halign: 'center', fontStyle: 'bold' },
    },
  });

  const fileName = 'Rekap_Jadwal_Pelajaran_Semua_Rombel_F4.pdf';
  doc.save(fileName);
  return fileName;
}
