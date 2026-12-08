import jsPDF from 'jspdf';
import {
  formatIndonesianDate,
  SCHOOL_LOGO_URL,
  type LetterType,
  type SchoolSettings,
} from '../types';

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

export async function buildLetterArchivePdfBlob(params: {
  settings: SchoolSettings;
  letterType: LetterType;
  agendaNumber: string;
  letterNumber: string;
  letterDate: string;
  archiveDate: string;
  senderOrRecipient: string;
  subject: string;
  description: string;
  archivedByName: string;
}): Promise<Blob> {
  const {
    settings,
    letterType,
    agendaNumber,
    letterNumber,
    letterDate,
    archiveDate,
    senderOrRecipient,
    subject,
    description,
    archivedByName,
  } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [215, 330], // F4 portrait
  });

  const pageW = 215;
  const marginX = 20;
  const contentW = pageW - marginX * 2;
  const logoDataUrl = await loadLogoDataUrl();

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', marginX, 14, 18, 18);
    } catch {
      // Ignore logo load error
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 41, 74);
  doc.text((settings.schoolName || 'SEKOLAH DASAR').toUpperCase(), pageW / 2, 19, {
    align: 'center',
  });

  if (settings.schoolAddress) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(settings.schoolAddress, pageW / 2, 24.5, { align: 'center' });
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Tahun Pelajaran ${settings.academicYear} · Semester ${settings.semester}`,
    pageW / 2,
    29.5,
    { align: 'center' }
  );

  doc.setDrawColor(15, 41, 74);
  doc.setLineWidth(0.7);
  doc.line(marginX, 34, pageW - marginX, 34);
  doc.setLineWidth(0.25);
  doc.line(marginX, 35.2, pageW - marginX, 35.2);

  let y = 45;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`LEMBAR ARSIP ${letterType.toUpperCase()}`, pageW / 2, y, { align: 'center' });
  y += 10;

  const partyLabel =
    letterType === 'Surat Masuk'
      ? 'Pengirim / Asal Surat'
      : letterType === 'Surat Keluar'
      ? 'Tujuan / Penerima Surat'
      : 'Pihak Terkait / Asal';

  const rows: Array<[string, string]> = [
    ['Jenis Surat', letterType],
    ['Nomor Agenda', agendaNumber || '-'],
    ['Nomor Surat', letterNumber || '-'],
    ['Tanggal Surat', formatIndonesianDate(letterDate)],
    ['Tanggal Diarsipkan', formatIndonesianDate(archiveDate)],
    [partyLabel, senderOrRecipient || '-'],
    ['Perihal', subject || '-'],
    ['Petugas Pengarsip', archivedByName || '-'],
  ];

  doc.setFontSize(9.5);
  rows.forEach(([label, val]) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85);
    doc.text(label, marginX, y);
    doc.text(':', marginX + 44, y);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(val, contentW - 48);
    doc.text(wrapped, marginX + 48, y);
    y += Math.max(6.5, wrapped.length * 5.2 + 1.5);
  });

  y += 4;
  doc.setDrawColor(203, 213, 225);
  doc.line(marginX, y, pageW - marginX, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 41, 74);
  doc.text('Ringkasan / Isi Surat:', marginX, y);
  y += 6.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  const bodyLines = doc.splitTextToSize(
    description.trim() || 'Tidak ada catatan tambahan.',
    contentW
  );
  doc.text(bodyLines, marginX, y);
  y += bodyLines.length * 5.2 + 16;

  if (y > 265) {
    doc.addPage();
    y = 28;
  }

  const sigX = pageW - marginX - 65;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`${settings.city || 'Tempat'}, ${formatIndonesianDate(archiveDate)}`, sigX, y);
  y += 5;
  doc.setFont('helvetica', 'bold');
  doc.text('Kepala Sekolah,', sigX, y);
  y += 20;
  doc.text(settings.principalName || '_________________________', sigX, y);
  y += 4.8;
  doc.setFont('helvetica', 'normal');
  doc.text(settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -', sigX, y);

  return doc.output('blob');
}
