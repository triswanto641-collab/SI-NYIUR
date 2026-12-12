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

export interface KokurikulerPromptActivityInput {
  activityName: string;
  strengthenedDimensions?: string[];
  needsStrengtheningDimensions?: string[];
}

export interface KokurikulerNarrativeRequestBody {
  studentName?: string;
  className?: string;
  semester?: string;
  academicYear?: string;
  activityName?: string;
  activities?: Array<KokurikulerPromptActivityInput | string>;
  strengthenedDimensions?: string[];
  needsStrengtheningDimensions?: string[];
}

export interface KokurikulerBatchStudentInput {
  studentId: string;
  studentName: string;
  strengthenedDimensions?: string[];
  needsStrengtheningDimensions?: string[];
  activityAssessments?: KokurikulerPromptActivityInput[];
}

export interface KokurikulerBatchNarrativeRequestBody {
  className?: string;
  semester?: string;
  academicYear?: string;
  activityName?: string;
  activities?: Array<KokurikulerPromptActivityInput | string>;
  students?: KokurikulerBatchStudentInput[];
}

export interface CatatanNilaiMapelInput {
  nama: string;
  nilai: number;
}

export interface CatatanWaliKelasRequestBody {
  studentName?: string;
  className?: string;
  semester?: string;
  academicYear?: string;
  nilaiMapel?: CatatanNilaiMapelInput[];
  kktp?: number;
  sakit?: number;
  izin?: number;
  alpha?: number;
  totalHariEfektif?: number;
  prestasi?: string[];
}

export interface CatatanBatchStudentInput {
  studentId: string;
  studentName: string;
  nilaiMapel?: CatatanNilaiMapelInput[];
  kktp?: number;
  sakit?: number;
  izin?: number;
  alpha?: number;
  totalHariEfektif?: number;
  prestasi?: string[];
}

export interface CatatanWaliKelasBatchRequestBody {
  className?: string;
  semester?: string;
  academicYear?: string;
  kktp?: number;
  totalHariEfektif?: number;
  students?: CatatanBatchStudentInput[];
}

export interface KisiSoalGenerateRequestBody {
  assessmentType?: string;
  formatMode?: string;
  difficultyMode?: string;
  className?: string;
  semester?: string;
  subjectName?: string;
  learningMaterial?: string;
  learningTopics?: string[];
  learningObjective?: string;
  questionCount?: number;
  startOrderNumber?: number;
  totalQuestionCount?: number;
}

import {
  buildAssistPrompt as _buildAssistPrompt,
  buildCatatanWaliKelasBatchPrompt as _buildCatatanWaliKelasBatchPrompt,
  buildCatatanWaliKelasPrompt as _buildCatatanWaliKelasPrompt,
  buildKokurikulerBatchNarrativePrompt as _buildKokurikulerBatchNarrativePrompt,
  buildKokurikulerNarrativePrompt as _buildKokurikulerNarrativePrompt,
  buildKisiSoalPrompt as _buildKisiSoalPrompt,
  buildModulPrompt as _buildModulPrompt,
  getFaseGuidance as _getFaseGuidance,
  sanitizeAssistOutput as _sanitizeAssistOutput,
  sanitizeCatatanWaliKelasBatchOutput as _sanitizeCatatanWaliKelasBatchOutput,
  sanitizeCatatanWaliKelasOutput as _sanitizeCatatanWaliKelasOutput,
  sanitizeKokurikulerBatchOutput as _sanitizeKokurikulerBatchOutput,
  sanitizeKokurikulerNarrativeOutput as _sanitizeKokurikulerNarrativeOutput,
  sanitizeKisiSoalOutput as _sanitizeKisiSoalOutput,
  sanitizeModulMarkdown as _sanitizeModulMarkdown,
} from './modulPromptsCore.mjs';

export function getFaseGuidance(faseKelas: string): string {
  return _getFaseGuidance(faseKelas);
}

export function buildModulPrompt(body: ModulRequestBody): {
  systemInstruction: string;
  userPrompt: string;
} {
  return _buildModulPrompt(body);
}

export function buildAssistPrompt(body: ModulAssistRequestBody): {
  systemInstruction: string;
  userPrompt: string;
  error?: string;
} {
  return _buildAssistPrompt(body);
}

export function sanitizeModulMarkdown(raw: string): string {
  return _sanitizeModulMarkdown(raw);
}

export function sanitizeAssistOutput(raw: string): string {
  return _sanitizeAssistOutput(raw);
}

export function buildKokurikulerNarrativePrompt(body: KokurikulerNarrativeRequestBody): {
  systemInstruction: string;
  userPrompt: string;
  error?: string;
} {
  return _buildKokurikulerNarrativePrompt(body);
}

export function sanitizeKokurikulerNarrativeOutput(raw: string): string {
  return _sanitizeKokurikulerNarrativeOutput(raw);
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
  return _buildKokurikulerBatchNarrativePrompt(body);
}

export function sanitizeKokurikulerBatchOutput(
  raw: string,
  allowedStudentIds: Set<string>
): Array<{ studentId: string; narrative: string }> {
  return _sanitizeKokurikulerBatchOutput(raw, allowedStudentIds);
}

export function buildCatatanWaliKelasPrompt(body: CatatanWaliKelasRequestBody): {
  systemInstruction: string;
  userPrompt: string;
  error?: string;
} {
  return _buildCatatanWaliKelasPrompt(body);
}

export function sanitizeCatatanWaliKelasOutput(raw: string): string {
  return _sanitizeCatatanWaliKelasOutput(raw);
}

export function buildCatatanWaliKelasBatchPrompt(body: CatatanWaliKelasBatchRequestBody): {
  systemInstruction: string;
  userPrompt: string;
  validStudents: Array<{
    studentId: string;
    studentName: string;
    nilaiSummary: string;
    kehadiranSummary: string;
    prestasiSummary: string;
  }>;
  error?: string;
} {
  return _buildCatatanWaliKelasBatchPrompt(body);
}

export function sanitizeCatatanWaliKelasBatchOutput(
  raw: string,
  allowedStudentIds: Set<string>
): Array<{ studentId: string; note: string }> {
  return _sanitizeCatatanWaliKelasBatchOutput(raw, allowedStudentIds);
}

export function buildKisiSoalPrompt(body: KisiSoalGenerateRequestBody): {
  systemInstruction: string;
  userPrompt: string;
  error?: string;
} {
  return _buildKisiSoalPrompt(body);
}

export function sanitizeKisiSoalOutput(
  raw: string,
  fallbackMeta?: Partial<KisiSoalGenerateRequestBody>
) {
  return _sanitizeKisiSoalOutput(raw, fallbackMeta);
}

