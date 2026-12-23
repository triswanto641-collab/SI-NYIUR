import {
  DEFAULT_LETTER_FORMAT,
  DEFAULT_LETTERHEAD_CONFIG,
  type LetterDraftSnapshot,
  type LetterFormatSettings,
  type LetterheadConfig,
  type LetterTemplateId,
} from '../data/letterTemplates';

const ACTIVE_DRAFT_KEY = 'sinyiur_letter_gen_active_v1';
const HISTORY_KEY = 'sinyiur_letter_gen_history_v1';
const LETTERHEAD_KEY = 'sinyiur_letter_gen_kop_v1';
const MAX_HISTORY_ITEMS = 40;

export interface ActiveLetterWorkspace {
  templateId: LetterTemplateId;
  valuesByTemplate: Record<LetterTemplateId, Record<string, string>>;
  manualBodyEnabled: boolean;
  manualBody: string;
  format: LetterFormatSettings;
  updatedAtMs: number;
}

function safeReadJson<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveLetterWorkspace(): ActiveLetterWorkspace | null {
  const parsed = safeReadJson<Partial<ActiveLetterWorkspace>>(ACTIVE_DRAFT_KEY);
  if (!parsed || typeof parsed !== 'object') return null;
  const validTemplates: LetterTemplateId[] = [
    'keterangan',
    'keterangan-kolektif',
    'pindah',
    'rekomendasi',
    'tugas',
    'undangan',
    'lainnya',
  ];
  const templateId: LetterTemplateId = validTemplates.includes(parsed.templateId as LetterTemplateId)
    ? (parsed.templateId as LetterTemplateId)
    : 'keterangan';

  return {
    templateId,
    valuesByTemplate: (parsed.valuesByTemplate || {}) as Record<
      LetterTemplateId,
      Record<string, string>
    >,
    manualBodyEnabled: Boolean(parsed.manualBodyEnabled),
    manualBody: typeof parsed.manualBody === 'string' ? parsed.manualBody : '',
    format: {
      ...DEFAULT_LETTER_FORMAT,
      ...(parsed.format || {}),
    },
    updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now(),
  };
}

export function saveActiveLetterWorkspace(workspace: ActiveLetterWorkspace): boolean {
  return safeWriteJson(ACTIVE_DRAFT_KEY, workspace);
}

export function loadLetterHistory(): LetterDraftSnapshot[] {
  const parsed = safeReadJson<LetterDraftSnapshot[]>(HISTORY_KEY);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((item) => item && typeof item.id === 'string' && typeof item.templateId === 'string')
    .sort((a, b) => (b.savedAtMs || 0) - (a.savedAtMs || 0));
}

export function saveLetterHistorySnapshot(snapshot: LetterDraftSnapshot): {
  ok: boolean;
  items: LetterDraftSnapshot[];
} {
  const current = loadLetterHistory();
  const next = [snapshot, ...current.filter((item) => item.id !== snapshot.id)].slice(
    0,
    MAX_HISTORY_ITEMS
  );
  const ok = safeWriteJson(HISTORY_KEY, next);
  return { ok, items: next };
}

export function deleteLetterHistorySnapshot(id: string): {
  ok: boolean;
  items: LetterDraftSnapshot[];
} {
  const current = loadLetterHistory();
  const next = current.filter((item) => item.id !== id);
  const ok = safeWriteJson(HISTORY_KEY, next);
  return { ok, items: next };
}

export function loadLetterheadConfig(fallback?: Partial<LetterheadConfig>): LetterheadConfig {
  const stored = safeReadJson<Partial<LetterheadConfig>>(LETTERHEAD_KEY);
  return {
    ...DEFAULT_LETTERHEAD_CONFIG,
    ...(fallback || {}),
    ...(stored || {}),
  };
}

export function saveLetterheadConfig(config: LetterheadConfig): boolean {
  return safeWriteJson(LETTERHEAD_KEY, config);
}

export function clearCustomLetterheadConfig(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LETTERHEAD_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}
