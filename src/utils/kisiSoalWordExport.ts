import {
  formatIndonesianDate,
  getLocalDateISO,
  type KisiSoalAssessmentType,
  type KisiSoalQuestionItem,
  type SchoolSettings,
} from '../types';
import {
  buildWordColGroupHtml,
  buildWordDocumentShell,
  computeWordTableColumnSizes,
  escapeWordHtml,
  fitImageDimensions,
  getWordPrintableWidthPt,
  type WordImageAsset,
} from './wordDocExport';

export type KisiSoalWordSheetMode = 'kisi' | 'soal' | 'kunci';

export interface BuildKisiSoalWordParams {
  mode: KisiSoalWordSheetMode;
  settings: SchoolSettings;
  assessmentType: KisiSoalAssessmentType;
  printableTitle: string;
  subjectName: string;
  className: string;
  semester: 'Ganjil' | 'Genap';
  academicYear: string;
  durationMinutes: number;
  learningTopics: string[];
  learningMaterial: string;
  defaultLearningObjective: string;
  teacherName: string;
  teacherNip: string;
  items: KisiSoalQuestionItem[];
  totalScore: number;
  logoAsset: WordImageAsset | null;
  ttdAsset: WordImageAsset | null;
  measuredTableRatios?: number[];
}

function escapeMultiline(raw: string): string {
  return escapeWordHtml(raw).replace(/\r?\n/g, '<br />');
}

function ptToPx(pt: number): number {
  return Math.max(1, Math.round((pt * 96) / 72));
}

function buildForcedColSizes(
  ratios: number[],
  totalWidthPt: number
): Array<{ percent: number; pt: number; px: number }> {
  const sum = ratios.reduce((acc, r) => acc + r, 0) || 1;
  const normalized = ratios.map((r) => (r / sum) * 100);
  return normalized.map((pct, idx) => {
    const percent =
      idx === normalized.length - 1
        ? Number((100 - normalized.slice(0, -1).reduce((a, b) => a + Number(b.toFixed(2)), 0)).toFixed(2))
        : Number(pct.toFixed(2));
    const pt = Number(((totalWidthPt * percent) / 100).toFixed(1));
    return { percent, pt, px: Math.max(20, Math.round((pt * 96) / 72)) };
  });
}

export function buildKisiSoalWordDocHtml(params: BuildKisiSoalWordParams): string {
  const {
    mode,
    settings,
    assessmentType,
    printableTitle,
    subjectName,
    className,
    semester,
    academicYear,
    durationMinutes,
    learningTopics,
    learningMaterial,
    defaultLearningObjective,
    teacherName,
    teacherNip,
    items,
    totalScore,
    logoAsset,
    ttdAsset,
    measuredTableRatios,
  } = params;

  const isLandscape = mode === 'kisi';
  const marginMm = isLandscape
    ? { top: 12, right: 12, bottom: 12, left: 12 }
    : { top: 14, right: 15, bottom: 14, left: 15 };

  const totalWidthPt = getWordPrintableWidthPt({
    paperSize: 'A4',
    orientation: isLandscape ? 'landscape' : 'portrait',
    marginLeftMm: marginMm.left,
    marginRightMm: marginMm.right,
  });

  // 1. Kop Sekolah (mirroring KisiSoalView preview)
  const logoBox = logoAsset
    ? fitImageDimensions(logoAsset.naturalWidth, logoAsset.naturalHeight, 56, 56)
    : null;
  const sideColPt = 52;
  const centerColPt = Number((totalWidthPt - sideColPt * 2).toFixed(1));

  const kopHtml = `
    <table border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;table-layout:fixed;border-bottom:1.5pt solid #1e293b;margin:0 0 12pt 0;mso-table-lspace:0pt;mso-table-rspace:0pt;">
      <colgroup>
        <col width="${ptToPx(sideColPt)}" style="width:${sideColPt}pt;" />
        <col width="${ptToPx(centerColPt)}" style="width:${centerColPt}pt;" />
        <col width="${ptToPx(sideColPt)}" style="width:${sideColPt}pt;" />
      </colgroup>
      <tr>
        <td width="${ptToPx(sideColPt)}" valign="middle" style="width:${sideColPt}pt;vertical-align:middle;padding:0 6pt 9pt 0;border-bottom:1.5pt solid #1e293b;">
          ${
            logoAsset && logoBox
              ? `<img src="${logoAsset.dataUrl}" width="${logoBox.width}" height="${logoBox.height}" alt="Logo ${escapeWordHtml(settings.schoolName)}" style="width:${(logoBox.width * 0.75).toFixed(1)}pt;height:${(logoBox.height * 0.75).toFixed(1)}pt;display:block;" />`
              : '&nbsp;'
          }
        </td>
        <td width="${ptToPx(centerColPt)}" align="center" valign="middle" style="width:${centerColPt}pt;text-align:center;vertical-align:middle;padding:0 6pt 9pt 6pt;border-bottom:1.5pt solid #1e293b;">
          <p style="margin:0;font-size:8.5pt;font-weight:bold;text-transform:uppercase;letter-spacing:0.4pt;color:#475569;line-height:1.25;">PEMERINTAH KABUPATEN / KOTA &middot; DINAS PENDIDIKAN</p>
          <p style="margin:1pt 0 0 0;font-size:13.5pt;font-weight:bold;text-transform:uppercase;color:#0f172a;line-height:1.22;">${escapeWordHtml(settings.schoolName || 'SEKOLAH DASAR')}</p>
          ${
            settings.schoolAddress
              ? `<p style="margin:1.5pt 0 0 0;font-size:8.5pt;color:#475569;line-height:1.3;">${escapeWordHtml(settings.schoolAddress)}</p>`
              : ''
          }
        </td>
        <td width="${ptToPx(sideColPt)}" valign="middle" style="width:${sideColPt}pt;border-bottom:1.5pt solid #1e293b;">&nbsp;</td>
      </tr>
    </table>`;

  // 2. Judul Dokumen
  const mainTitle =
    mode === 'kisi'
      ? `KISI-KISI PENULISAN SOAL ${assessmentType.toUpperCase()}`
      : mode === 'soal'
      ? `NASKAH SOAL ${assessmentType.toUpperCase()}`
      : `KUNCI JAWABAN & PEDOMAN PENSKORAN (${assessmentType.toUpperCase()})`;

  const titleHtml = `
    <div style="text-align:center;margin:0 0 11pt 0;">
      <p style="margin:0;font-size:12pt;font-weight:bold;text-transform:uppercase;color:#0f172a;line-height:1.3;">${escapeWordHtml(mainTitle)}</p>
      <p style="margin:2pt 0 0 0;font-size:9pt;font-weight:bold;color:#334155;line-height:1.35;">${escapeWordHtml(printableTitle)}</p>
    </div>`;

  // 3. Kotak Identitas Dokumen (2-column grid matching preview)
  const idLabelW = Number(Math.min(100, totalWidthPt * 0.165).toFixed(1));
  const idValW = Number(((totalWidthPt - idLabelW * 2) / 2).toFixed(1));
  const idColSpanValW = Number((totalWidthPt - idLabelW).toFixed(1));

  const topicHtml =
    learningTopics.length > 1
      ? `<ol style="margin:0 0 0 16pt;padding:0;list-style-type:decimal;">${learningTopics
          .map(
            (tp) =>
              `<li style="margin:1pt 0;font-size:8.75pt;color:#0f172a;line-height:1.35;">${escapeWordHtml(tp)}</li>`
          )
          .join('')}</ol>`
      : `<span>: ${escapeWordHtml(learningMaterial || '-')}</span>`;

  const identityHtml = `
    <table border="1" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;table-layout:fixed;background-color:#f8fafc;border:0.75pt solid #cbd5e1;margin:0 0 12pt 0;mso-table-lspace:0pt;mso-table-rspace:0pt;">
      <colgroup>
        <col width="${ptToPx(idLabelW)}" style="width:${idLabelW}pt;" />
        <col width="${ptToPx(idValW)}" style="width:${idValW}pt;" />
        <col width="${ptToPx(idLabelW)}" style="width:${idLabelW}pt;" />
        <col width="${ptToPx(idValW)}" style="width:${idValW}pt;" />
      </colgroup>
      <tr>
        <td valign="top" style="border:none;border-top:0.75pt solid #cbd5e1;border-left:0.75pt solid #cbd5e1;background-color:#f8fafc;padding:5pt 4pt 2pt 8pt;font-size:8.75pt;font-weight:bold;color:#334155;">Mata Pelajaran</td>
        <td valign="top" style="border:none;border-top:0.75pt solid #cbd5e1;background-color:#f8fafc;padding:5pt 8pt 2pt 2pt;font-size:8.75pt;color:#0f172a;">: ${escapeWordHtml(subjectName || '-')}</td>
        <td valign="top" style="border:none;border-top:0.75pt solid #cbd5e1;background-color:#f8fafc;padding:5pt 4pt 2pt 8pt;font-size:8.75pt;font-weight:bold;color:#334155;">Kelas / Semester</td>
        <td valign="top" style="border:none;border-top:0.75pt solid #cbd5e1;border-right:0.75pt solid #cbd5e1;background-color:#f8fafc;padding:5pt 8pt 2pt 2pt;font-size:8.75pt;color:#0f172a;">: ${escapeWordHtml(className)} / ${escapeWordHtml(semester)} (${escapeWordHtml(academicYear)})</td>
      </tr>
      <tr>
        <td valign="top" style="border:none;border-left:0.75pt solid #cbd5e1;background-color:#f8fafc;padding:2pt 4pt 2pt 8pt;font-size:8.75pt;font-weight:bold;color:#334155;">Jenis Penilaian</td>
        <td valign="top" style="border:none;background-color:#f8fafc;padding:2pt 8pt 2pt 2pt;font-size:8.75pt;color:#0f172a;">: ${escapeWordHtml(assessmentType)}</td>
        <td valign="top" style="border:none;background-color:#f8fafc;padding:2pt 4pt 2pt 8pt;font-size:8.75pt;font-weight:bold;color:#334155;">Alokasi Waktu</td>
        <td valign="top" style="border:none;border-right:0.75pt solid #cbd5e1;background-color:#f8fafc;padding:2pt 8pt 2pt 2pt;font-size:8.75pt;color:#0f172a;">: ${durationMinutes} Menit</td>
      </tr>
      <tr>
        <td valign="top" style="border:none;border-bottom:0.75pt solid #cbd5e1;border-left:0.75pt solid #cbd5e1;background-color:#f8fafc;padding:2pt 4pt 5pt 8pt;font-size:8.75pt;font-weight:bold;color:#334155;">Materi Pokok</td>
        <td colspan="3" valign="top" style="width:${idColSpanValW}pt;border:none;border-bottom:0.75pt solid #cbd5e1;border-right:0.75pt solid #cbd5e1;background-color:#f8fafc;padding:2pt 8pt 5pt 2pt;font-size:8.75pt;color:#0f172a;">${topicHtml}</td>
      </tr>
    </table>`;

  // 4. Body content per sheet mode
  let bodyContentHtml = '';

  if (mode === 'kisi') {
    const headers = [
      'No',
      'Tujuan Pembelajaran',
      'Materi Pokok',
      'Indikator Soal',
      'Level',
      'Kesulitan',
      'Bentuk',
      'Skor',
    ];
    const fallbackRatios = [0.045, 0.22, 0.165, 0.275, 0.085, 0.075, 0.085, 0.05];
    const colSizes =
      measuredTableRatios && measuredTableRatios.length === headers.length
        ? computeWordTableColumnSizes(headers, [], totalWidthPt, measuredTableRatios)
        : buildForcedColSizes(fallbackRatios, totalWidthPt);

    const colAligns = ['center', 'left', 'left', 'left', 'center', 'center', 'center', 'center'] as const;

    const thead = `<thead style="display:table-header-group;"><tr style="mso-yfti-irow:0;mso-yfti-firstrow:yes;page-break-inside:avoid;">${headers
      .map((h, idx) => {
        const col = colSizes[idx];
        return `<th width="${col.percent}%" align="${colAligns[idx]}" valign="middle" style="width:${col.pt}pt;border:0.75pt solid #94a3b8;mso-border-alt:solid #94a3b8 .75pt;background-color:#f1f5f9;color:#0f172a;font-weight:bold;font-size:8.5pt;padding:4.5pt 5pt;text-align:${colAligns[idx]};vertical-align:middle;line-height:1.3;word-wrap:break-word;overflow-wrap:break-word;">${escapeWordHtml(h)}</th>`;
      })
      .join('')}</tr></thead>`;

    const tbody = `<tbody>${items
      .map((it, i) => {
        const cells = [
          String(i + 1),
          it.learningObjective || defaultLearningObjective || '-',
          it.materialTopic || learningTopics[0] || '-',
          it.indicator || '-',
          it.cognitiveLevel,
          it.difficulty,
          it.format,
          String(it.scoreWeight),
        ];
        return `<tr style="mso-yfti-irow:${i + 1};${
          i === items.length - 1 ? 'mso-yfti-lastrow:yes;' : ''
        }page-break-inside:avoid;break-inside:avoid;">${cells
          .map((val, cIdx) => {
            const col = colSizes[cIdx];
            const isBold = cIdx === 0 || cIdx === 7;
            return `<td width="${col.percent}%" align="${colAligns[cIdx]}" valign="top" style="width:${col.pt}pt;border:0.75pt solid #94a3b8;mso-border-alt:solid #94a3b8 .75pt;background-color:#ffffff;color:#0f172a;${
              isBold ? 'font-weight:bold;' : ''
            }font-size:8.5pt;padding:4.5pt 5pt;text-align:${colAligns[cIdx]};vertical-align:top;line-height:1.38;word-wrap:break-word;overflow-wrap:break-word;">${escapeMultiline(val)}</td>`;
          })
          .join('')}</tr>`;
      })
      .join('')}</tbody>`;

    bodyContentHtml = `
      <table border="1" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;table-layout:fixed;font-size:8.5pt;mso-table-lspace:0pt;mso-table-rspace:0pt;">
        ${buildWordColGroupHtml(colSizes)}
        ${thead}
        ${tbody}
      </table>`;
  } else if (mode === 'soal') {
    const studentColSizes = buildForcedColSizes([0.44, 0.31, 0.25], totalWidthPt);
    const studentBarHtml = `
      <table border="1" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;table-layout:fixed;border:0.75pt solid #cbd5e1;margin:0 0 9pt 0;mso-table-lspace:0pt;mso-table-rspace:0pt;">
        ${buildWordColGroupHtml(studentColSizes)}
        <tr>
          <td width="${studentColSizes[0].percent}%" style="width:${studentColSizes[0].pt}pt;border:none;border-top:0.75pt solid #cbd5e1;border-bottom:0.75pt solid #cbd5e1;border-left:0.75pt solid #cbd5e1;padding:5.5pt 6pt 5.5pt 8pt;font-size:8.75pt;color:#0f172a;">Nama Siswa: ...................................</td>
          <td width="${studentColSizes[1].percent}%" style="width:${studentColSizes[1].pt}pt;border:none;border-top:0.75pt solid #cbd5e1;border-bottom:0.75pt solid #cbd5e1;padding:5.5pt 6pt;font-size:8.75pt;color:#0f172a;">Kelas / No. Absen: ..................</td>
          <td width="${studentColSizes[2].percent}%" style="width:${studentColSizes[2].pt}pt;border:none;border-top:0.75pt solid #cbd5e1;border-bottom:0.75pt solid #cbd5e1;border-right:0.75pt solid #cbd5e1;padding:5.5pt 8pt 5.5pt 6pt;font-size:8.75pt;color:#0f172a;">Tanggal: .........................</td>
        </tr>
      </table>`;

    const instructionHtml = `
      <table border="1" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;border:0.75pt solid #e2e8f0;background-color:#f8fafc;margin:0 0 12pt 0;mso-table-lspace:0pt;mso-table-rspace:0pt;">
        <tr>
          <td style="border:0.75pt solid #e2e8f0;background-color:#f8fafc;padding:5.5pt 9pt;font-size:8.75pt;color:#334155;line-height:1.4;">
            <strong style="font-weight:bold;color:#0f172a;">Petunjuk Pengerjaan:</strong> Berdoalah sebelum mengerjakan. Bacalah setiap soal dengan cermat dan kerjakan sesuai bentuk soal dengan jujur serta teliti.
          </td>
        </tr>
      </table>`;

    const numColPt = 20;
    const bodyColPt = Number((totalWidthPt - numColPt).toFixed(1));
    const optColPt = Number((bodyColPt / 2).toFixed(1));

    const questionsHtml = items
      .map((it, i) => {
        let answerAreaHtml = '';
        if (it.format === 'Pilihan Ganda') {
          answerAreaHtml = `
            <table border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;border-collapse:collapse;table-layout:fixed;margin-top:3pt;">
              <colgroup>
                <col width="${ptToPx(optColPt)}" style="width:${optColPt}pt;" />
                <col width="${ptToPx(optColPt)}" style="width:${optColPt}pt;" />
              </colgroup>
              <tr>
                <td valign="top" style="width:${optColPt}pt;padding:1.5pt 8pt 1.5pt 2pt;font-size:10pt;color:#0f172a;line-height:1.38;vertical-align:top;">A. ${escapeMultiline(it.optionA || '-')}</td>
                <td valign="top" style="width:${optColPt}pt;padding:1.5pt 2pt 1.5pt 4pt;font-size:10pt;color:#0f172a;line-height:1.38;vertical-align:top;">B. ${escapeMultiline(it.optionB || '-')}</td>
              </tr>
              <tr>
                <td valign="top" style="width:${optColPt}pt;padding:1.5pt 8pt 1.5pt 2pt;font-size:10pt;color:#0f172a;line-height:1.38;vertical-align:top;">C. ${escapeMultiline(it.optionC || '-')}</td>
                <td valign="top" style="width:${optColPt}pt;padding:1.5pt 2pt 1.5pt 4pt;font-size:10pt;color:#0f172a;line-height:1.38;vertical-align:top;">D. ${escapeMultiline(it.optionD || '-')}</td>
              </tr>
            </table>`;
        } else if (it.format === 'Isian') {
          answerAreaHtml = `<p style="margin:5pt 0 0 0;font-size:8.75pt;color:#64748b;line-height:1.4;">Jawaban: ........................................................................</p>`;
        } else {
          answerAreaHtml = `
            <table border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;border-collapse:collapse;margin-top:4pt;">
              <tr><td style="border-bottom:0.75pt dotted #94a3b8;height:18pt;font-size:1pt;">&nbsp;</td></tr>
              <tr><td style="border-bottom:0.75pt dotted #94a3b8;height:18pt;font-size:1pt;">&nbsp;</td></tr>
            </table>`;
        }

        return `
          <table border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;table-layout:fixed;margin:0 0 10pt 0;page-break-inside:avoid;break-inside:avoid;mso-table-lspace:0pt;mso-table-rspace:0pt;">
            <colgroup>
              <col width="${ptToPx(numColPt)}" style="width:${numColPt}pt;" />
              <col width="${ptToPx(bodyColPt)}" style="width:${bodyColPt}pt;" />
            </colgroup>
            <tr style="page-break-inside:avoid;break-inside:avoid;">
              <td valign="top" style="width:${numColPt}pt;vertical-align:top;padding:0 3pt 0 0;font-size:10pt;font-weight:bold;color:#0f172a;line-height:1.48;">${i + 1}.</td>
              <td valign="top" style="width:${bodyColPt}pt;vertical-align:top;padding:0;">
                <p style="margin:0;font-size:10pt;color:#0f172a;line-height:1.48;">${escapeMultiline(it.questionText || '(Pertanyaan belum diisi)')}</p>
                ${answerAreaHtml}
              </td>
            </tr>
          </table>`;
      })
      .join('\n');

    bodyContentHtml = `${studentBarHtml}\n${instructionHtml}\n${questionsHtml}`;
  } else {
    // mode === 'kunci'
    const headers = [
      'No',
      'Bentuk',
      'Kesulitan',
      'Kunci Jawaban',
      'Pedoman Penskoran',
      'Skor',
    ];
    const fallbackRatios = [0.06, 0.14, 0.11, 0.28, 0.33, 0.08];
    const colSizes =
      measuredTableRatios && measuredTableRatios.length === headers.length
        ? computeWordTableColumnSizes(headers, [], totalWidthPt, measuredTableRatios)
        : buildForcedColSizes(fallbackRatios, totalWidthPt);

    const colAligns = ['center', 'center', 'center', 'left', 'left', 'center'] as const;

    const thead = `<thead style="display:table-header-group;"><tr style="mso-yfti-irow:0;mso-yfti-firstrow:yes;page-break-inside:avoid;">${headers
      .map((h, idx) => {
        const col = colSizes[idx];
        return `<th width="${col.percent}%" align="${colAligns[idx]}" valign="middle" style="width:${col.pt}pt;border:0.75pt solid #94a3b8;mso-border-alt:solid #94a3b8 .75pt;background-color:#f1f5f9;color:#0f172a;font-weight:bold;font-size:8.75pt;padding:4.5pt 5.5pt;text-align:${colAligns[idx]};vertical-align:middle;line-height:1.3;word-wrap:break-word;overflow-wrap:break-word;">${escapeWordHtml(h)}</th>`;
      })
      .join('')}</tr></thead>`;

    const rowsHtml = items
      .map((it, i) => {
        const cells = [
          String(i + 1),
          it.format,
          it.difficulty,
          it.answerKey || '-',
          it.scoringRubric || '-',
          String(it.scoreWeight),
        ];
        return `<tr style="mso-yfti-irow:${i + 1};page-break-inside:avoid;break-inside:avoid;">${cells
          .map((val, cIdx) => {
            const col = colSizes[cIdx];
            const isBold = cIdx === 0 || cIdx === 3 || cIdx === 5;
            return `<td width="${col.percent}%" align="${colAligns[cIdx]}" valign="top" style="width:${col.pt}pt;border:0.75pt solid #94a3b8;mso-border-alt:solid #94a3b8 .75pt;background-color:#ffffff;color:#0f172a;${
              isBold ? 'font-weight:bold;' : ''
            }font-size:8.75pt;padding:4.5pt 5.5pt;text-align:${colAligns[cIdx]};vertical-align:top;line-height:1.4;word-wrap:break-word;overflow-wrap:break-word;">${escapeMultiline(val)}</td>`;
          })
          .join('')}</tr>`;
      })
      .join('');

    const totalRowHtml = `
      <tr style="mso-yfti-lastrow:yes;page-break-inside:avoid;break-inside:avoid;">
        <td colspan="5" align="right" style="border:0.75pt solid #94a3b8;mso-border-alt:solid #94a3b8 .75pt;background-color:#f8fafc;color:#0f172a;font-weight:bold;font-size:8.75pt;padding:5pt 6pt;text-align:right;">Total Skor Maksimal</td>
        <td width="${colSizes[5].percent}%" align="center" style="width:${colSizes[5].pt}pt;border:0.75pt solid #94a3b8;mso-border-alt:solid #94a3b8 .75pt;background-color:#f8fafc;color:#0f172a;font-weight:bold;font-size:8.75pt;padding:5pt 5.5pt;text-align:center;">${totalScore}</td>
      </tr>`;

    const formulaBoxHtml = `
      <table border="1" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;border:0.75pt solid #cbd5e1;background-color:#f8fafc;margin-top:10pt;mso-table-lspace:0pt;mso-table-rspace:0pt;">
        <tr>
          <td style="border:0.75pt solid #cbd5e1;background-color:#f8fafc;padding:6.5pt 9pt;font-size:8.75pt;color:#334155;">
            <strong style="font-weight:bold;color:#0f172a;">Rumus Nilai Akhir:</strong> Nilai = (Skor Perolehan &divide; ${totalScore}) &times; 100
          </td>
        </tr>
      </table>`;

    bodyContentHtml = `
      <table border="1" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;table-layout:fixed;font-size:8.75pt;mso-table-lspace:0pt;mso-table-rspace:0pt;">
        ${buildWordColGroupHtml(colSizes)}
        ${thead}
        <tbody>${rowsHtml}${totalRowHtml}</tbody>
      </table>
      ${formulaBoxHtml}`;
  }

  // 5. Blok Tanda Tangan Pengesahan (centered 2-column grid matching preview)
  const scaleRaw = Number(settings.ttdKepsekScale ?? 1);
  const sigScale = Number.isFinite(scaleRaw) ? Math.min(1.6, Math.max(0.6, scaleRaw)) : 1;
  const offsetYRaw = Number(settings.ttdKepsekOffsetY ?? 0);
  const sigOffsetYPt = Number.isFinite(offsetYRaw)
    ? Math.max(-10, Math.min(14, offsetYRaw * 0.75))
    : 0;

  const sigBox = ttdAsset
    ? fitImageDimensions(
        ttdAsset.naturalWidth,
        ttdAsset.naturalHeight,
        Math.min(220, Math.round(145 * sigScale)),
        Math.min(82, Math.round(52 * sigScale))
      )
    : null;
  const sigSlotHeightPt = sigBox ? Math.max(38, Math.round(sigBox.height * 0.75) + 4) : 38;
  const sigPadTopPt = Math.max(2, Math.round(2 + sigOffsetYPt));
  const halfColPt = Number((totalWidthPt / 2).toFixed(1));

  const signatureHtml = `
    <table border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;table-layout:fixed;margin-top:20pt;page-break-inside:avoid;break-inside:avoid;mso-table-lspace:0pt;mso-table-rspace:0pt;">
      <colgroup>
        <col width="${ptToPx(halfColPt)}" style="width:${halfColPt}pt;" />
        <col width="${ptToPx(halfColPt)}" style="width:${halfColPt}pt;" />
      </colgroup>
      <tr>
        <td width="50%" align="center" valign="top" style="width:${halfColPt}pt;text-align:center;vertical-align:top;padding:4pt 14pt;">
          <p style="margin:0;font-size:8.75pt;color:#1e293b;line-height:1.38;">Mengetahui,</p>
          <p style="margin:0;font-size:8.75pt;font-weight:bold;color:#0f172a;line-height:1.38;">Kepala Sekolah</p>
          <div style="height:${sigSlotHeightPt}pt;padding-top:${sigPadTopPt}pt;padding-bottom:2pt;text-align:center;">
            ${
              ttdAsset && sigBox
                ? `<img src="${ttdAsset.dataUrl}" width="${sigBox.width}" height="${sigBox.height}" alt="TTD Kepala Sekolah" style="width:${(sigBox.width * 0.75).toFixed(1)}pt;height:${(sigBox.height * 0.75).toFixed(1)}pt;margin:0 auto;display:block;" />`
                : '&nbsp;'
            }
          </div>
          <p style="margin:0;font-size:8.75pt;font-weight:bold;text-decoration:underline;color:#0f172a;line-height:1.38;">${escapeWordHtml(settings.principalName || '.........................')}</p>
          <p style="margin:1pt 0 0 0;font-size:8.5pt;color:#1e293b;line-height:1.35;">NIP. ${escapeWordHtml(settings.principalNip || '-')}</p>
        </td>
        <td width="50%" align="center" valign="top" style="width:${halfColPt}pt;text-align:center;vertical-align:top;padding:4pt 14pt;">
          <p style="margin:0;font-size:8.75pt;color:#1e293b;line-height:1.38;">${escapeWordHtml(settings.city || 'Sambas')}, ${escapeWordHtml(formatIndonesianDate(getLocalDateISO()))}</p>
          <p style="margin:0;font-size:8.75pt;font-weight:bold;color:#0f172a;line-height:1.38;">Guru Penyusun</p>
          <div style="height:${sigSlotHeightPt}pt;padding-top:${sigPadTopPt}pt;padding-bottom:2pt;">&nbsp;</div>
          <p style="margin:0;font-size:8.75pt;font-weight:bold;text-decoration:underline;color:#0f172a;line-height:1.38;">${escapeWordHtml(teacherName.trim() || '.........................')}</p>
          <p style="margin:1pt 0 0 0;font-size:8.5pt;color:#1e293b;line-height:1.35;">NIP. ${escapeWordHtml(teacherNip.trim() || '-')}</p>
        </td>
      </tr>
    </table>`;

  return buildWordDocumentShell({
    title: `${mainTitle} - ${subjectName || 'KisiSoal'} (${className})`,
    bodyHtml: `${kopHtml}\n${titleHtml}\n${identityHtml}\n${bodyContentHtml}\n${signatureHtml}`,
    paperSize: 'A4',
    orientation: isLandscape ? 'landscape' : 'portrait',
    marginMm,
    fontFamily: "'Segoe UI', Calibri, Arial, sans-serif",
    baseFontSizePt: 9.5,
  });
}
