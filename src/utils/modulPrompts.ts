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

export interface KokurikulerNarrativeRequestBody {
  studentName?: string;
  className?: string;
  semester?: string;
  academicYear?: string;
  activityName?: string;
  strengthenedDimensions?: string[];
  needsStrengtheningDimensions?: string[];
}

export interface KokurikulerBatchStudentInput {
  studentId: string;
  studentName: string;
  strengthenedDimensions?: string[];
  needsStrengtheningDimensions?: string[];
}

export interface KokurikulerBatchNarrativeRequestBody {
  className?: string;
  semester?: string;
  academicYear?: string;
  activityName?: string;
  students?: KokurikulerBatchStudentInput[];
}

import {
  buildAssistPrompt as _buildAssistPrompt,
  buildKokurikulerBatchNarrativePrompt as _buildKokurikulerBatchNarrativePrompt,
  buildKokurikulerNarrativePrompt as _buildKokurikulerNarrativePrompt,
  buildModulPrompt as _buildModulPrompt,
  getFaseGuidance as _getFaseGuidance,
  sanitizeAssistOutput as _sanitizeAssistOutput,
  sanitizeKokurikulerBatchOutput as _sanitizeKokurikulerBatchOutput,
  sanitizeKokurikulerNarrativeOutput as _sanitizeKokurikulerNarrativeOutput,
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
