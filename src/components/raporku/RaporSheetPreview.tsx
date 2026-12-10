import React, { useEffect, useState } from 'react';
import { ArrowLeft, FileDown, Printer } from 'lucide-react';
import {
  composeKokurikulerNarrative,
  formatIndonesianDate,
  type ClassName,
  type HomeroomTeacher,
  type KokurikulerStudentRecord,
  type RaporEkskulItem,
  type RaporFase,
  type RaporGradeRecord,
  type SchoolSettings,
  type Student,
} from '../../types';
import {
  exportRaporBatchPdfA4,
  exportRaporStudentPdfA4,
  type RaporStudentPdfParams,
} from '../../utils/raporPdf';
import { getSchoolLogoSrc } from '../../utils/schoolMedia';
import { formatAppErrorMessage } from '../../utils/errorFormatter';
import { PrincipalSignatureImage } from '../PrincipalSignatureImage';
import { usePrint } from '../PrintProvider';
import { useToast } from '../Toast';

export type RaporBatchScope = 'completed' | 'with-grades' | 'all';

export interface RaporBatchItemData {
  student: Student;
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
  academicRankLabel?: string;
}

interface RaporSheetDocumentProps extends RaporBatchItemData {
  className: ClassName;
  fase: RaporFase;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  settings: SchoolSettings;
  teacher?: HomeroomTeacher;
  issueCity: string;
  issueDateDisplay: string;
}

interface RaporSheetPreviewProps extends RaporBatchItemData {
  className: ClassName;
  fase: RaporFase;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  settings: SchoolSettings;
  teacher?: HomeroomTeacher;
  issueCity: string;
  issueDateIso: string;
  onBack: () => void;
}

interface RaporBatchPreviewProps {
  items: RaporBatchItemData[];
  className: ClassName;
  fase: RaporFase;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  settings: SchoolSettings;
  teacher?: HomeroomTeacher;
  issueCity: string;
  issueDateIso: string;
  batchScope: RaporBatchScope;
  onBatchScopeChange: (scope: RaporBatchScope) => void;
  counts: {
    completed: number;
    withGrades: number;
    all: number;
  };
  autoPrint?: boolean;
  onAutoPrintConsumed?: () => void;
  onBack: () => void;
}

function toPdfParams(
  item: RaporBatchItemData,
  shared: {
    className: ClassName;
    fase: RaporFase;
    academicYear: string;
    semester: 'Ganjil' | 'Genap';
    settings: SchoolSettings;
    teacher?: HomeroomTeacher;
    issueCity: string;
    issueDateDisplay: string;
  }
): RaporStudentPdfParams {
  const validEkskul = item.extracurriculars.filter((e) => e.name.trim()).slice(0, 5);
  const resolvedAcademicAchievement =
    (item.achievementAcademic || '').trim() || (item.academicRankLabel || '').trim();
  return {
    student: item.student,
    className: shared.className,
    fase: shared.fase,
    academicYear: shared.academicYear,
    semester: shared.semester,
    grades: item.grades,
    kokurikulerRecord: item.kokurikulerRecord,
    extracurriculars: validEkskul,
    sick: item.sick,
    permission: item.permission,
    absent: item.absent,
    homeroomNote: item.homeroomNote,
    heightCm: item.heightCm || '',
    weightKg: item.weightKg || '',
    healthHearing: item.healthHearing || '',
    healthVision: item.healthVision || '',
    healthDental: item.healthDental || '',
    achievementAcademic: resolvedAcademicAchievement,
    achievementSports: item.achievementSports || '',
    achievementArts: item.achievementArts || '',
    settings: shared.settings,
    teacher: shared.teacher,
    issueCity: shared.issueCity,
    issueDateDisplay: shared.issueDateDisplay,
  };
}

export const RaporSheetDocument: React.FC<RaporSheetDocumentProps> = ({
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
  academicRankLabel = '',
  settings,
  teacher,
  issueCity,
  issueDateDisplay,
}) => {
  const validEkskul = extracurriculars.filter((e) => e.name.trim()).slice(0, 5);
  const resolvedAcademicAchievement =
    achievementAcademic.trim() || academicRankLabel.trim() || '-';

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
    : '';

  return (
    <div className="print-card rapor-sheet mx-auto w-full max-w-[210mm] rounded-xl border border-slate-200 bg-white px-5 py-6 sm:px-[14mm] sm:py-[12mm] print:w-full print:max-w-none print:p-0">
        {/* Kop Sekolah */}
        <div className="flex items-center gap-4 border-b-2 border-navy-900 pb-3">
          <img
            src={getSchoolLogoSrc(settings)}
            alt="Logo Sekolah"
            className="h-14 w-14 shrink-0 object-contain"
          />
          <div className="min-w-0 flex-1 text-center">
            <p className="text-sm font-bold uppercase tracking-wide text-slate-900">
              Laporan Hasil Belajar Peserta Didik
            </p>
            <h2 className="text-base font-extrabold uppercase tracking-tight text-navy-900">
              {settings.schoolName || 'Sekolah Dasar'}
            </h2>
            <p className="break-words text-xs text-slate-600">{settings.schoolAddress || '-'}</p>
          </div>
          <div className="hidden w-14 shrink-0 sm:block print:block" aria-hidden="true" />
        </div>

        {/* Identitas Peserta Didik */}
        <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-1.5 text-xs text-slate-800 sm:grid-cols-2 print:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <div className="grid grid-cols-[116px_10px_minmax(0,1fr)]">
              <span className="text-slate-600">Nama Peserta Didik</span>
              <span>:</span>
              <span className="min-w-0 break-words font-bold text-slate-900">{student.name}</span>
            </div>
            <div className="grid grid-cols-[116px_10px_minmax(0,1fr)]">
              <span className="text-slate-600">NISN / NIS</span>
              <span>:</span>
              <span className="min-w-0 break-words font-mono font-semibold tabular-nums text-slate-900">
                {student.nisn || '-'} / {student.nis || '-'}
              </span>
            </div>
            <div className="grid grid-cols-[116px_10px_minmax(0,1fr)]">
              <span className="text-slate-600">Nama Sekolah</span>
              <span>:</span>
              <span className="min-w-0 break-words font-medium text-slate-900">{settings.schoolName}</span>
            </div>
            <div className="grid grid-cols-[116px_10px_minmax(0,1fr)]">
              <span className="text-slate-600">Alamat Sekolah</span>
              <span>:</span>
              <span className="min-w-0 break-words text-slate-800">{settings.schoolAddress || '-'}</span>
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <div className="grid grid-cols-[100px_10px_minmax(0,1fr)]">
              <span className="text-slate-600">Kelas</span>
              <span>:</span>
              <span className="min-w-0 break-words font-bold text-slate-900">{className}</span>
            </div>
            <div className="grid grid-cols-[100px_10px_minmax(0,1fr)]">
              <span className="text-slate-600">Fase</span>
              <span>:</span>
              <span className="min-w-0 break-words font-bold text-slate-900">{fase}</span>
            </div>
            <div className="grid grid-cols-[100px_10px_minmax(0,1fr)]">
              <span className="text-slate-600">Semester</span>
              <span>:</span>
              <span className="min-w-0 break-words font-semibold text-slate-900">
                {semester} ({semester === 'Ganjil' ? '1 / Satu' : '2 / Dua'})
              </span>
            </div>
            <div className="grid grid-cols-[100px_10px_minmax(0,1fr)]">
              <span className="text-slate-600">Tahun Pelajaran</span>
              <span>:</span>
              <span className="min-w-0 break-words font-semibold text-slate-900">{academicYear}</span>
            </div>
          </div>
        </div>

        {/* A. Nilai Akademik */}
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-navy-900">
            A. Nilai Akademik dan Capaian Kompetensi
          </h3>
          <div className="print-table-wrap overflow-x-auto rounded-lg border border-slate-300 print:overflow-visible">
            <table className="print-table w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-navy-900">
                  <th className="w-[36px] border border-slate-300 px-2 py-2 text-center font-bold">
                    No
                  </th>
                  <th className="w-[28%] border border-slate-300 px-2.5 py-2 text-left font-bold">
                    Mata Pelajaran
                  </th>
                  <th className="w-[74px] border border-slate-300 px-2 py-2 text-center font-bold">
                    Nilai Akhir
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-left font-bold">
                    Capaian Kompetensi
                  </th>
                </tr>
              </thead>
              <tbody>
                {grades.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="border border-slate-300 px-3 py-4 text-center text-slate-500"
                    >
                      Belum ada nilai mata pelajaran yang tersimpan untuk semester ini.
                    </td>
                  </tr>
                ) : (
                  grades.map((g, idx) => (
                    <tr key={g.id} className="align-top">
                      <td className="border border-slate-300 px-2.5 py-2 text-center font-mono tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 font-semibold text-slate-900">
                        {g.subjectName}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-center font-mono text-sm font-bold tabular-nums text-navy-900">
                        {g.score}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 leading-relaxed text-slate-800">
                        {g.description || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Kotak Khusus Kokurikuler */}
        <div className="mt-5">
          <div className="print-table-wrap overflow-x-auto rounded-lg border border-slate-300 print:overflow-visible">
            <table className="print-table w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-navy-900">
                  <th className="border border-slate-300 px-3 py-2 text-left font-bold uppercase tracking-wide">
                    KOKURIKULER
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-300 px-3 py-2.5 leading-relaxed text-slate-800">
                    {kokurikulerNarrative ? (
                      <p className="whitespace-pre-line">{kokurikulerNarrative}</p>
                    ) : (
                      <span className="text-slate-500">
                        Belum ada catatan kegiatan kokurikuler pada semester ini.
                      </span>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* B. Ekstrakurikuler */}
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-navy-900">
            B. Ekstrakurikuler
          </h3>
          <div className="print-table-wrap overflow-x-auto rounded-lg border border-slate-300 print:overflow-visible">
            <table className="print-table w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-navy-900">
                  <th className="w-[36px] border border-slate-300 px-2 py-2 text-center font-bold">
                    No
                  </th>
                  <th className="w-[34%] border border-slate-300 px-2.5 py-2 text-left font-bold">
                    Kegiatan Ekstrakurikuler
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-left font-bold">
                    Keterangan
                  </th>
                </tr>
              </thead>
              <tbody>
                {validEkskul.length === 0 ? (
                  <tr>
                    <td className="border border-slate-300 px-2.5 py-2 text-center">1</td>
                    <td className="border border-slate-300 px-3 py-2 text-slate-500">-</td>
                    <td className="border border-slate-300 px-3 py-2 text-slate-500">
                      Tidak ada data kegiatan ekstrakurikuler
                    </td>
                  </tr>
                ) : (
                  validEkskul.map((item, idx) => {
                    const ketText = [
                      item.grade ? `Predikat: ${item.grade}` : '',
                      item.description || '',
                    ]
                      .filter(Boolean)
                      .join(' — ');
                    return (
                      <tr key={`${item.name}-${idx}`} className="align-top">
                        <td className="border border-slate-300 px-2.5 py-2 text-center font-mono tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 font-semibold text-slate-900">
                          {item.name}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-slate-800">
                          {ketText || '-'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* C. Ketidakhadiran & D. Tinggi dan Berat Badan (Sejajar 2 Kolom 1 Baris) */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2">
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-navy-900">
              C. Ketidakhadiran
            </h3>
            <div className="print-table-wrap overflow-hidden rounded-lg border border-slate-300">
              <table className="print-table w-full border-collapse text-xs">
                <tbody>
                  <tr>
                    <td className="border border-slate-300 px-3 py-1.5 text-slate-800">Sakit</td>
                    <td className="w-24 border border-slate-300 px-3 py-1.5 text-center font-mono font-semibold tabular-nums text-slate-900">
                      {sick} hari
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-1.5 text-slate-800">Izin</td>
                    <td className="border border-slate-300 px-3 py-1.5 text-center font-mono font-semibold tabular-nums text-slate-900">
                      {permission} hari
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-1.5 text-slate-800">
                      Tanpa Keterangan
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-center font-mono font-semibold tabular-nums text-slate-900">
                      {absent} hari
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-navy-900">
              D. Tinggi dan Berat Badan
            </h3>
            <div className="print-table-wrap overflow-hidden rounded-lg border border-slate-300">
              <table className="print-table w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-navy-900">
                    <th className="w-9 border border-slate-300 px-2 py-1.5 text-center font-bold">
                      No
                    </th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-left font-bold">
                      Aspek yang Dinilai
                    </th>
                    <th className="w-28 border border-slate-300 px-2.5 py-1.5 text-center font-bold">
                      Hasil
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">1</td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-800">
                      Tinggi Badan
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono font-semibold text-slate-900">
                      {heightCm.trim() ? `${heightCm.trim()} cm` : '-'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">2</td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-800">
                      Berat Badan
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono font-semibold text-slate-900">
                      {weightKg.trim() ? `${weightKg.trim()} kg` : '-'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* E. Kondisi Kesehatan */}
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-navy-900">
            E. Kondisi Kesehatan
          </h3>
          <div className="print-table-wrap overflow-hidden rounded-lg border border-slate-300">
            <table className="print-table w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-navy-900">
                  <th className="w-[36px] border border-slate-300 px-2 py-1.5 text-center font-bold">
                    No
                  </th>
                  <th className="w-[34%] border border-slate-300 px-2.5 py-1.5 text-left font-bold">
                    Aspek Kesehatan
                  </th>
                  <th className="border border-slate-300 px-2.5 py-1.5 text-left font-bold">
                    Keterangan
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono">1</td>
                  <td className="border border-slate-300 px-3 py-1.5 font-medium text-slate-900">
                    Pendengaran
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 text-slate-800">
                    {healthHearing.trim() || '-'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono">2</td>
                  <td className="border border-slate-300 px-3 py-1.5 font-medium text-slate-900">
                    Penglihatan
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 text-slate-800">
                    {healthVision.trim() || '-'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono">3</td>
                  <td className="border border-slate-300 px-3 py-1.5 font-medium text-slate-900">
                    Gigi
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 text-slate-800">
                    {healthDental.trim() || '-'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* F. Prestasi */}
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-navy-900">
            F. Prestasi
          </h3>
          <div className="print-table-wrap overflow-hidden rounded-lg border border-slate-300">
            <table className="print-table w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-navy-900">
                  <th className="w-[36px] border border-slate-300 px-2 py-1.5 text-center font-bold">
                    No
                  </th>
                  <th className="w-[34%] border border-slate-300 px-2.5 py-1.5 text-left font-bold">
                    Jenis Prestasi
                  </th>
                  <th className="border border-slate-300 px-2.5 py-1.5 text-left font-bold">
                    Keterangan
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono">1</td>
                  <td className="border border-slate-300 px-3 py-1.5 font-medium text-slate-900">
                    Akademis
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 text-slate-800">
                    {resolvedAcademicAchievement}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono">2</td>
                  <td className="border border-slate-300 px-3 py-1.5 font-medium text-slate-900">
                    Olahraga
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 text-slate-800">
                    {achievementSports.trim() || '-'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono">3</td>
                  <td className="border border-slate-300 px-3 py-1.5 font-medium text-slate-900">
                    Kesenian
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 text-slate-800">
                    {achievementArts.trim() || '-'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* G. Catatan Wali Kelas */}
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-navy-900">
            G. Catatan Wali Kelas
          </h3>
          <div className="min-h-[54px] rounded-lg border border-slate-300 px-3.5 py-2.5 text-xs leading-relaxed text-slate-800">
            {homeroomNote.trim() || '-'}
          </div>
        </div>

        {/* Tanda Tangan */}
        <div className="signature-block mt-8 text-xs text-slate-900">
          <div className="signature-grid grid grid-cols-1 gap-8 sm:grid-cols-2 print:grid-cols-2">
            <div className="min-w-0 px-2">
              <p>Mengetahui,</p>
              <p>Orang Tua / Wali,</p>
              <div className="h-16" />
              <p className="font-bold">( ........................................ )</p>
            </div>

            <div className="min-w-0 px-2 sm:pl-10 print:pl-10">
              <p className="break-words">
                {issueCity.trim() || settings.city || 'Tempat'}, {issueDateDisplay}
              </p>
              <p>Wali {className},</p>
              <div className="h-16" />
              <p className="break-words font-bold">
                {teacher?.name || '........................................'}
              </p>
              <p className="text-[11px] text-slate-600">
                {teacher?.nip ? `NIP. ${teacher.nip}` : 'NIP. -'}
              </p>
            </div>
          </div>

          <div className="mt-6 text-center">
            <p>Mengetahui,</p>
            <p>Kepala Sekolah,</p>
            <PrincipalSignatureImage settings={settings} align="center" />
            <p className="font-bold">
              {settings.principalName || '........................................'}
            </p>
            <p className="text-[11px] text-slate-600">
              {settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -'}
            </p>
          </div>
        </div>
      </div>
  );
};

export const RaporSheetPreview: React.FC<RaporSheetPreviewProps> = ({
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
  academicRankLabel = '',
  settings,
  teacher,
  issueCity,
  issueDateIso,
  onBack,
}) => {
  const { printDocument } = usePrint();
  const { showToast } = useToast();
  const [exportingPdf, setExportingPdf] = useState(false);

  const issueDateDisplay = formatIndonesianDate(issueDateIso);

  const itemData: RaporBatchItemData = {
    student,
    grades,
    kokurikulerRecord,
    extracurriculars,
    sick,
    permission,
    absent,
    homeroomNote,
    heightCm,
    weightKg,
    healthHearing,
    healthVision,
    healthDental,
    achievementAcademic,
    achievementSports,
    achievementArts,
    academicRankLabel,
  };

  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    try {
      const filename = await exportRaporStudentPdfA4(
        toPdfParams(itemData, {
          className,
          fase,
          academicYear,
          semester,
          settings,
          teacher,
          issueCity,
          issueDateDisplay,
        })
      );
      showToast(`PDF Rapor berhasil diunduh: ${filename}`, 'success');
    } catch (err) {
      console.error('Export PDF Rapor error:', err);
      showToast(
        formatAppErrorMessage(err, 'Gagal membuat PDF Rapor. Silakan coba lagi.'),
        'error'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintRapor = () => {
    printDocument({
      title: `Rapor_${student.name}_${className}_${semester}`,
      orientation: 'portrait',
      paperSize: 'A4',
    });
  };

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Daftar Siswa</span>
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-navy-900">{student.name}</p>
            <p className="text-xs text-slate-500">
              {className} · {fase} · Semester {semester} ({academicYear})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleDownloadPdf}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
          >
            <FileDown className="h-4 w-4" />
            <span>{exportingPdf ? 'Membuat PDF...' : 'Simpan PDF (A4)'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrintRapor}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-navy-800"
          >
            <Printer className="h-4 w-4" />
            <span>Cetak Rapor</span>
          </button>
        </div>
      </div>

      {/* Lembar Pratinjau & Cetak A4 Portrait Standar e-Rapor Kurikulum Merdeka */}
      <RaporSheetDocument
        {...itemData}
        className={className}
        fase={fase}
        academicYear={academicYear}
        semester={semester}
        settings={settings}
        teacher={teacher}
        issueCity={issueCity}
        issueDateDisplay={issueDateDisplay}
      />
    </div>
  );
};

export const RaporBatchPreview: React.FC<RaporBatchPreviewProps> = ({
  items,
  className,
  fase,
  academicYear,
  semester,
  settings,
  teacher,
  issueCity,
  issueDateIso,
  batchScope,
  onBatchScopeChange,
  counts,
  autoPrint = false,
  onAutoPrintConsumed,
  onBack,
}) => {
  const { printDocument } = usePrint();
  const { showToast } = useToast();
  const [exportingPdf, setExportingPdf] = useState(false);

  const issueDateDisplay = formatIndonesianDate(issueDateIso);

  useEffect(() => {
    if (!autoPrint) return;
    if (items.length === 0) {
      onAutoPrintConsumed?.();
      return;
    }
    const timer = window.setTimeout(() => {
      onAutoPrintConsumed?.();
      printDocument({
        title: `Rapor_Semua_${className}_${semester}_${items.length}Siswa`,
        orientation: 'portrait',
        paperSize: 'A4',
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [autoPrint, items.length, className, semester, onAutoPrintConsumed, printDocument]);

  const handleDownloadBatchPdf = async () => {
    if (items.length === 0) {
      showToast('Tidak ada rapor siswa pada cakupan yang dipilih.', 'info');
      return;
    }
    setExportingPdf(true);
    try {
      const pdfItems = items.map((item) =>
        toPdfParams(item, {
          className,
          fase,
          academicYear,
          semester,
          settings,
          teacher,
          issueCity,
          issueDateDisplay,
        })
      );
      const { filename, count } = await exportRaporBatchPdfA4({
        items: pdfItems,
        className,
        semester,
        settings,
      });
      showToast(`PDF gabungan ${count} rapor berhasil diunduh: ${filename}`, 'success');
    } catch (err) {
      console.error('Batch export PDF Rapor error:', err);
      showToast(
        formatAppErrorMessage(err, 'Gagal membuat PDF gabungan Rapor. Silakan coba lagi.'),
        'error'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintAll = () => {
    if (items.length === 0) {
      showToast('Tidak ada rapor siswa pada cakupan yang dipilih.', 'info');
      return;
    }
    printDocument({
      title: `Rapor_Semua_${className}_${semester}_${items.length}Siswa`,
      orientation: 'portrait',
      paperSize: 'A4',
    });
  };

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Daftar Siswa</span>
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-navy-900">
              Pratinjau Semua Rapor — {className}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {items.length} siswa ditampilkan · {fase} · Semester {semester} ({academicYear})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Pilih cakupan rapor yang dicetak"
            value={batchScope}
            onChange={(e) => onBatchScopeChange(e.target.value as RaporBatchScope)}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-navy-900 focus:outline-none"
          >
            <option value="completed">
              Rapor Selesai / Lengkap ({counts.completed} siswa)
            </option>
            <option value="with-grades">
              Sudah Ada Nilai ({counts.withGrades} siswa)
            </option>
            <option value="all">Semua Siswa di Kelas ({counts.all} siswa)</option>
          </select>
          <button
            type="button"
            disabled={exportingPdf || items.length === 0}
            onClick={handleDownloadBatchPdf}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <FileDown className="h-4 w-4 shrink-0" />
            <span>
              {exportingPdf
                ? `Membuat PDF (${items.length})...`
                : `Simpan Semua PDF (${items.length})`}
            </span>
          </button>
          <button
            type="button"
            disabled={items.length === 0}
            onClick={handlePrintAll}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Printer className="h-4 w-4 shrink-0" />
            <span>Cetak Semua ({items.length})</span>
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Belum ada rapor siswa yang memenuhi cakupan ini. Ubah pilihan cakupan di atas ke{' '}
          <strong>Sudah Ada Nilai</strong> atau lengkapi nilai serta kelengkapan rapor siswa
          terlebih dahulu.
        </div>
      ) : (
        <div className="space-y-6 print:space-y-0">
          {items.map((item, idx) => (
            <div key={item.student.id} className="rapor-sheet-batch-item space-y-2 print:space-y-0">
              <div className="no-print mx-auto flex w-full max-w-[210mm] items-center justify-between px-1 text-xs font-semibold text-slate-500">
                <span>
                  Rapor {idx + 1} dari {items.length} · {item.student.name}
                </span>
                <span className="font-mono tabular-nums">
                  {item.grades.length} Mapel
                </span>
              </div>
              <RaporSheetDocument
                {...item}
                className={className}
                fase={fase}
                academicYear={academicYear}
                semester={semester}
                settings={settings}
                teacher={teacher}
                issueCity={issueCity}
                issueDateDisplay={issueDateDisplay}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
