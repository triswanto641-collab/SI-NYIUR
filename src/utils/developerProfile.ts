import { DEFAULT_DEVELOPER_PROFILE, SCHOOL_ID, type DeveloperProfile } from '../types';

const DEVELOPER_PROFILE_CACHE_KEY = 'sinyiur_developer_profile_cache';

function replacePengembangTerm(text: string): string {
  return text.replace(/\bpengembang\b/gi, (match) =>
    match === match.toUpperCase()
      ? 'INISIATOR'
      : match[0] === match[0].toUpperCase()
      ? 'Inisiator'
      : 'inisiator'
  );
}

export function normalizeDeveloperProfile(
  data: Record<string, unknown> | null | undefined
): DeveloperProfile {
  if (!data || typeof data !== 'object') {
    return DEFAULT_DEVELOPER_PROFILE;
  }

  const rawEducations = Array.isArray(data.educations)
    ? data.educations
        .map((item: unknown) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
        .slice(0, 10)
    : DEFAULT_DEVELOPER_PROFILE.educations;

  const updatedAtRaw = data.updatedAt as { toMillis?: () => number } | undefined;
  const updatedAtMs =
    typeof updatedAtRaw?.toMillis === 'function'
      ? updatedAtRaw.toMillis()
      : typeof data.updatedAtMs === 'number' && Number.isFinite(data.updatedAtMs)
      ? data.updatedAtMs
      : undefined;

  return {
    schoolId: typeof data.schoolId === 'string' && data.schoolId ? data.schoolId : SCHOOL_ID,
    greeting: replacePengembangTerm(
      typeof data.greeting === 'string' ? data.greeting : DEFAULT_DEVELOPER_PROFILE.greeting
    ),
    fullName:
      typeof data.fullName === 'string' && data.fullName.trim()
        ? data.fullName.trim()
        : DEFAULT_DEVELOPER_PROFILE.fullName,
    educations: rawEducations,
    roleTitle: replacePengembangTerm(
      typeof data.roleTitle === 'string' ? data.roleTitle : DEFAULT_DEVELOPER_PROFILE.roleTitle
    ),
    institution:
      typeof data.institution === 'string'
        ? data.institution
        : DEFAULT_DEVELOPER_PROFILE.institution,
    domicile:
      typeof data.domicile === 'string' ? data.domicile : DEFAULT_DEVELOPER_PROFILE.domicile,
    visionNote: replacePengembangTerm(
      typeof data.visionNote === 'string'
        ? data.visionNote
        : DEFAULT_DEVELOPER_PROFILE.visionNote
    ),
    phone: typeof data.phone === 'string' ? data.phone : DEFAULT_DEVELOPER_PROFILE.phone,
    email: typeof data.email === 'string' ? data.email : DEFAULT_DEVELOPER_PROFILE.email,
    appCreatedDate:
      typeof data.appCreatedDate === 'string'
        ? data.appCreatedDate
        : DEFAULT_DEVELOPER_PROFILE.appCreatedDate,
    updatedAtMs,
  };
}

export function loadCachedDeveloperProfile(): DeveloperProfile | null {
  try {
    const raw = localStorage.getItem(DEVELOPER_PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return normalizeDeveloperProfile(parsed as Record<string, unknown>);
  } catch {
    return null;
  }
}

export function saveCachedDeveloperProfile(profile: DeveloperProfile): void {
  try {
    localStorage.setItem(DEVELOPER_PROFILE_CACHE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
