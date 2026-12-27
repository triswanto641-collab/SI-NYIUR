import {
  deleteDoc,
  doc,
  enableNetwork,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Query,
  type SetOptions,
} from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaExceededError,
  isTransientFirestoreOfflineError,
} from '../firebase';
import { SCHOOL_ID } from '../types';
import {
  deleteBackupBatch,
  deleteBackupRecord,
  getBackupDoc,
  getCachedCollectionEntries,
  getCachedDocPayload,
  hasCachedDoc,
  isDocDeletedInSession,
  isSupabaseConfigured,
  isSupabasePermissionError,
  listBackupCollection,
  queueAutoBackupSnapshot,
  queueBackgroundBackupSync,
  removeDocFromCache,
  seedDocCache,
  upsertBackupBatch,
  upsertBackupRecord,
  type BackupDeleteItem,
  type BackupDocumentEntry,
  type BackupUpsertItem,
} from './supabaseBackup';

export interface ResilientDocSnapshot<T = DocumentData> {
  id: string;
  ref: DocumentReference<DocumentData>;
  exists: () => boolean;
  data: () => T;
  metadata: {
    fromCache: boolean;
    hasPendingWrites: boolean;
  };
}

export interface ResilientQuerySnapshot<T = DocumentData> {
  docs: Array<ResilientDocSnapshot<T>>;
  empty: boolean;
  size: number;
  forEach: (callback: (docSnap: ResilientDocSnapshot<T>) => void) => void;
  metadata: {
    fromCache: boolean;
    hasPendingWrites: boolean;
  };
}

const SUPABASE_FALLBACK_COOLDOWN_MS = 15 * 60 * 1000;
const WAKE_REFRESH_THROTTLE_MS = 15 * 1000;
const NETWORK_ENABLE_THROTTLE_MS = 5 * 1000;
const RECONNECT_BACKOFF_MS = [5_000, 15_000, 30_000, 60_000] as const;
const QUOTA_RETRY_WITHOUT_SUPABASE_MS = 15 * 60 * 1000;

let supabaseFallbackActive = false;
let supabaseFallbackActivatedAtMs = 0;
let supabaseFallbackPacificDay = '';
const fallbackListeners = new Set<(active: boolean) => void>();
const collectionListeners = new Map<string, Set<() => void>>();
const reconnectListeners = new Set<() => void>();
const supabaseWakeListeners = new Set<() => void>();
let syncLifecycleAttached = false;
let lastWakeRefreshAtMs = 0;
let lastNetworkEnableAtMs = 0;

function getPacificDateKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function isPermanentPermissionError(error: unknown): boolean {
  const code = String((error as { code?: unknown } | null)?.code || '').toLowerCase();
  const msg = String((error as { message?: unknown } | null)?.message || error || '').toLowerCase();
  return (
    code === 'permission-denied' ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

function isDeviceOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

function isPageCurrentlyVisible(): boolean {
  return typeof document === 'undefined' ? true : document.visibilityState !== 'hidden';
}

function ensureNetworkEnabledThrottled(): void {
  if (!isDeviceOnline()) return;
  const now = Date.now();
  if (now - lastNetworkEnableAtMs < NETWORK_ENABLE_THROTTLE_MS) return;
  lastNetworkEnableAtMs = now;
  void enableNetwork(db).catch(() => {
    // Ignore transient network re-enable errors
  });
}

function notifyFallbackListeners(active: boolean): void {
  fallbackListeners.forEach((cb) => {
    try {
      cb(active);
    } catch {
      // Ignore listener errors
    }
  });
}

function maybeResetSupabaseFallback(): boolean {
  if (!supabaseFallbackActive) return false;
  if (!isDeviceOnline()) return false;
  const now = Date.now();
  const currentDay = getPacificDateKey();
  const dayChanged = Boolean(supabaseFallbackPacificDay && currentDay !== supabaseFallbackPacificDay);
  const cooldownElapsed =
    supabaseFallbackActivatedAtMs > 0 &&
    now - supabaseFallbackActivatedAtMs >= SUPABASE_FALLBACK_COOLDOWN_MS;
  if (!dayChanged && !cooldownElapsed) return false;
  supabaseFallbackActive = false;
  supabaseFallbackActivatedAtMs = 0;
  supabaseFallbackPacificDay = '';
  console.info('Mencoba kembali sinkronisasi real-time Firestore otomatis.');
  notifyFallbackListeners(false);
  return true;
}

function isFallbackActiveForCall(): boolean {
  if (!supabaseFallbackActive) return false;
  if (maybeResetSupabaseFallback()) return false;
  return isSupabaseConfigured();
}

function triggerWakeSync(reason: 'online' | 'visible' | 'focus'): void {
  if (!isDeviceOnline()) return;
  if (reason !== 'online' && !isPageCurrentlyVisible()) return;

  if (reason === 'online' || reconnectListeners.size > 0) {
    ensureNetworkEnabledThrottled();
  }

  maybeResetSupabaseFallback();

  if (reconnectListeners.size > 0) {
    const callbacks = Array.from(reconnectListeners);
    callbacks.forEach((cb) => {
      try {
        cb();
      } catch {
        // Ignore reconnect callback errors
      }
    });
  }

  if (supabaseWakeListeners.size > 0) {
    const now = Date.now();
    if (reason === 'online' || now - lastWakeRefreshAtMs >= WAKE_REFRESH_THROTTLE_MS) {
      lastWakeRefreshAtMs = now;
      const callbacks = Array.from(supabaseWakeListeners);
      callbacks.forEach((cb) => {
        try {
          cb();
        } catch {
          // Ignore wake refresh callback errors
        }
      });
    }
  }
}

function ensureSyncLifecycleListeners(): void {
  if (syncLifecycleAttached || typeof window === 'undefined') return;
  syncLifecycleAttached = true;

  window.addEventListener('online', () => {
    triggerWakeSync('online');
  });
  window.addEventListener('focus', () => {
    if (reconnectListeners.size > 0 || supabaseWakeListeners.size > 0 || supabaseFallbackActive) {
      triggerWakeSync('focus');
    }
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        triggerWakeSync('visible');
      }
    });
  }
}

export function isSupabaseFallbackActive(): boolean {
  return supabaseFallbackActive;
}

export function resetSupabaseFallback(): void {
  if (!supabaseFallbackActive) return;
  supabaseFallbackActive = false;
  supabaseFallbackActivatedAtMs = 0;
  supabaseFallbackPacificDay = '';
  notifyFallbackListeners(false);
}

export function activateSupabaseFallback(context?: string): void {
  if (!isSupabaseConfigured()) return;
  ensureSyncLifecycleListeners();
  supabaseFallbackActivatedAtMs = Date.now();
  supabaseFallbackPacificDay = getPacificDateKey();
  if (!supabaseFallbackActive) {
    supabaseFallbackActive = true;
    console.warn(
      `Kuota harian Firestore penuh${context ? ` (${context})` : ''}; beralih sementara ke Supabase backup_records.`
    );
    notifyFallbackListeners(true);
  }
}

export function onSupabaseFallbackChange(cb: (active: boolean) => void): () => void {
  ensureSyncLifecycleListeners();
  fallbackListeners.add(cb);
  return () => {
    fallbackListeners.delete(cb);
  };
}

function subscribeCollectionChange(collectionName: string, cb: () => void): () => void {
  let set = collectionListeners.get(collectionName);
  if (!set) {
    set = new Set();
    collectionListeners.set(collectionName, set);
  }
  set.add(cb);
  return () => {
    const current = collectionListeners.get(collectionName);
    if (current) {
      current.delete(cb);
      if (current.size === 0) {
        collectionListeners.delete(collectionName);
      }
    }
  };
}

function notifyCollectionsChanged(collections: Iterable<string>): void {
  const unique = new Set(collections);
  if (unique.size === 0) return;
  queueMicrotask(() => {
    unique.forEach((col) => {
      const set = collectionListeners.get(col);
      if (!set) return;
      set.forEach((cb) => {
        try {
          cb();
        } catch {
          // Ignore callback error
        }
      });
    });
  });
}

function extractRefLocation(ref: DocumentReference<DocumentData>): {
  collectionName: string;
  docId: string;
} {
  const pathParts = String(ref.path || '').split('/').filter(Boolean);
  const collectionName =
    ref.parent?.id || (pathParts.length >= 2 ? pathParts[pathParts.length - 2] : 'records');
  const docId = ref.id || (pathParts.length >= 1 ? pathParts[pathParts.length - 1] : '');
  return { collectionName, docId };
}

function makeDocSnapshot(
  collectionName: string,
  docId: string,
  data: Record<string, unknown> | null | undefined,
  fromCache: boolean = false
): ResilientDocSnapshot<Record<string, unknown>> {
  const safeData = data ?? undefined;
  return {
    id: docId,
    ref: doc(db, collectionName, docId),
    exists: () => Boolean(safeData),
    data: () => safeData as Record<string, unknown>,
    metadata: {
      fromCache,
      hasPendingWrites: false,
    },
  };
}

function makeQuerySnapshot(
  collectionName: string,
  entries: Array<{ id: string; data: Record<string, unknown> }>,
  fromCache: boolean = false
): ResilientQuerySnapshot<Record<string, unknown>> {
  const docs = entries.map((entry) => makeDocSnapshot(collectionName, entry.id, entry.data, fromCache));
  return {
    docs,
    empty: docs.length === 0,
    size: docs.length,
    forEach: (cb) => docs.forEach(cb),
    metadata: {
      fromCache,
      hasPendingWrites: false,
    },
  };
}

function createNotFoundUpdateError(): Error {
  return Object.assign(new Error('not-found: No document to update.'), {
    code: 'not-found',
  });
}

function extractEntryTimestampMs(data: Record<string, unknown> | null | undefined): number {
  if (!data || typeof data !== 'object') return 0;
  const tsVal = data.updatedAt as { toMillis?: () => number; __tsMs?: number } | undefined;
  if (tsVal && typeof tsVal.toMillis === 'function') {
    try {
      const ms = tsVal.toMillis();
      if (Number.isFinite(ms) && ms > 0) return ms;
    } catch {
      // Ignore
    }
  }
  if (tsVal && typeof tsVal.__tsMs === 'number' && Number.isFinite(tsVal.__tsMs)) {
    return tsVal.__tsMs;
  }
  if (typeof data.updatedAtMs === 'number' && Number.isFinite(data.updatedAtMs)) {
    return data.updatedAtMs;
  }
  const crVal = data.createdAt as { toMillis?: () => number; __tsMs?: number } | undefined;
  if (crVal && typeof crVal.toMillis === 'function') {
    try {
      const ms = crVal.toMillis();
      if (Number.isFinite(ms) && ms > 0) return ms;
    } catch {
      // Ignore
    }
  }
  if (crVal && typeof crVal.__tsMs === 'number' && Number.isFinite(crVal.__tsMs)) {
    return crVal.__tsMs;
  }
  if (typeof data.createdAtMs === 'number' && Number.isFinite(data.createdAtMs)) {
    return data.createdAtMs;
  }
  return 0;
}

function mergeCollectionEntries(params: {
  collectionName: string;
  primary: BackupDocumentEntry[];
  secondary: BackupDocumentEntry[];
  filterFn?: (data: Record<string, any>, id: string) => boolean;
}): {
  merged: BackupDocumentEntry[];
  secondaryOnly: BackupDocumentEntry[];
} {
  const { collectionName, primary, secondary, filterFn } = params;
  const byId = new Map<string, { entry: BackupDocumentEntry; fromSecondary: boolean }>();

  primary.forEach((entry) => {
    if (!entry.id || isDocDeletedInSession(collectionName, entry.id)) return;
    if (filterFn && !filterFn(entry.data, entry.id)) return;
    byId.set(entry.id, { entry, fromSecondary: false });
  });

  const secondaryOnly: BackupDocumentEntry[] = [];

  secondary.forEach((entry) => {
    if (!entry.id || isDocDeletedInSession(collectionName, entry.id)) return;
    if (filterFn && !filterFn(entry.data, entry.id)) return;
    const existing = byId.get(entry.id);
    if (!existing) {
      byId.set(entry.id, { entry, fromSecondary: true });
      secondaryOnly.push(entry);
      return;
    }
    const existingMs = extractEntryTimestampMs(existing.entry.data);
    const incomingMs = extractEntryTimestampMs(entry.data);
    if (incomingMs > existingMs) {
      byId.set(entry.id, { entry, fromSecondary: true });
      secondaryOnly.push(entry);
    }
  });

  return {
    merged: Array.from(byId.values()).map((item) => item.entry),
    secondaryOnly,
  };
}

async function readLocalCachedEntries(params: {
  q: Query<DocumentData>;
  collectionName: string;
  schoolId?: string | null;
  filterFn?: (data: Record<string, any>, id: string) => boolean;
}): Promise<{
  entries: BackupDocumentEntry[];
  indexedDbAvailable: boolean;
}> {
  const { q, collectionName, schoolId = SCHOOL_ID, filterFn } = params;
  const cachedSnap = await getDocsFromCache(q).catch(() => null);
  const indexedDbEntries: BackupDocumentEntry[] = [];
  if (cachedSnap) {
    cachedSnap.forEach((d) => {
      if (isDocDeletedInSession(collectionName, d.id)) return;
      const data = d.data() as Record<string, any>;
      if (filterFn && !filterFn(data, d.id)) return;
      seedDocCache(collectionName, d.id, data, false);
      indexedDbEntries.push({ id: d.id, data });
    });
  }

  const memEntries = getCachedCollectionEntries(
    collectionName,
    schoolId === null ? null : schoolId
  ).filter((e) => !isDocDeletedInSession(collectionName, e.id) && (!filterFn || filterFn(e.data, e.id)));

  const { merged } = mergeCollectionEntries({
    collectionName,
    primary: memEntries,
    secondary: indexedDbEntries,
    filterFn,
  });

  return {
    entries: merged,
    indexedDbAvailable: Boolean(cachedSnap),
  };
}

async function readDocFromSupabaseOrCache(
  ref: DocumentReference<DocumentData>,
  originalError?: unknown
): Promise<ResilientDocSnapshot<Record<string, any>>> {
  const { collectionName, docId } = extractRefLocation(ref);

  if (isDocDeletedInSession(collectionName, docId)) {
    return makeDocSnapshot(collectionName, docId, null, true);
  }

  if (isSupabaseConfigured()) {
    try {
      const entry = await getBackupDoc({ collectionName, docId });
      const cached = await getDocFromCache(ref).catch(() => null);
      const mem = getCachedDocPayload(collectionName, docId);
      const localData = cached && cached.exists() ? (cached.data() as Record<string, any>) : mem;

      if (entry && localData) {
        const entryMs = extractEntryTimestampMs(entry.data);
        const localMs = extractEntryTimestampMs(localData);
        if (localMs > entryMs) {
          seedDocCache(collectionName, docId, localData, false);
          queueAutoBackupSnapshot([{ collectionName, docId, data: localData }]);
          return makeDocSnapshot(collectionName, docId, localData, true);
        }
        return makeDocSnapshot(collectionName, docId, entry.data, false);
      }

      if (entry) {
        return makeDocSnapshot(collectionName, docId, entry.data, false);
      }
      if (localData) {
        seedDocCache(collectionName, docId, localData, false);
        queueAutoBackupSnapshot([{ collectionName, docId, data: localData }]);
        return makeDocSnapshot(collectionName, docId, localData, true);
      }
      return makeDocSnapshot(collectionName, docId, null, false);
    } catch (supErr) {
      const cached = await getDocFromCache(ref).catch(() => null);
      if (cached) {
        if (cached.exists()) {
          const d = cached.data() as Record<string, any>;
          seedDocCache(collectionName, docId, d, false);
          return makeDocSnapshot(collectionName, docId, d, true);
        }
        return makeDocSnapshot(collectionName, docId, null, true);
      }
      const mem = getCachedDocPayload(collectionName, docId);
      if (mem) {
        return makeDocSnapshot(collectionName, docId, mem, true);
      }
      throw originalError || supErr;
    }
  }

  const cached = await getDocFromCache(ref).catch(() => null);
  if (cached) {
    if (cached.exists()) {
      const d = cached.data() as Record<string, any>;
      seedDocCache(collectionName, docId, d, false);
      return makeDocSnapshot(collectionName, docId, d, true);
    }
    const mem = getCachedDocPayload(collectionName, docId);
    return makeDocSnapshot(collectionName, docId, mem, true);
  }
  const mem = getCachedDocPayload(collectionName, docId);
  if (mem) {
    return makeDocSnapshot(collectionName, docId, mem, true);
  }
  if (originalError) throw originalError;
  return makeDocSnapshot(collectionName, docId, null, true);
}

export interface ResilientGetDocsOptions {
  collectionName: string;
  schoolId?: string | null;
  limitCount?: number;
  filterFn?: (data: Record<string, any>, id: string) => boolean;
}

async function readQueryFromSupabaseOrCache(
  q: Query<DocumentData>,
  opts: ResilientGetDocsOptions,
  originalError?: unknown
): Promise<ResilientQuerySnapshot<Record<string, any>>> {
  const { collectionName, schoolId = SCHOOL_ID, limitCount, filterFn } = opts;

  if (isSupabaseConfigured()) {
    try {
      const [supEntries, localResult] = await Promise.all([
        listBackupCollection({
          collectionName,
          schoolId: schoolId === null ? null : schoolId,
          limitCount,
        }),
        readLocalCachedEntries({ q, collectionName, schoolId, filterFn }),
      ]);

      const filteredSup = filterFn
        ? supEntries.filter((e) => filterFn(e.data, e.id))
        : supEntries;

      const { merged, secondaryOnly } = mergeCollectionEntries({
        collectionName,
        primary: filteredSup,
        secondary: localResult.entries,
        filterFn,
      });

      if (secondaryOnly.length > 0) {
        queueAutoBackupSnapshot(
          secondaryOnly.map((e) => ({
            collectionName,
            docId: e.id,
            data: e.data,
            schoolId: schoolId === null ? undefined : schoolId,
          }))
        );
      }

      return makeQuerySnapshot(collectionName, merged, false);
    } catch (supErr) {
      const localResult = await readLocalCachedEntries({ q, collectionName, schoolId, filterFn });
      if (localResult.entries.length > 0 || localResult.indexedDbAvailable) {
        return makeQuerySnapshot(collectionName, localResult.entries, true);
      }
      throw originalError || supErr;
    }
  }

  const localResult = await readLocalCachedEntries({ q, collectionName, schoolId, filterFn });
  if (localResult.entries.length > 0 || localResult.indexedDbAvailable) {
    return makeQuerySnapshot(collectionName, localResult.entries, true);
  }
  if (originalError) throw originalError;
  return makeQuerySnapshot(collectionName, [], true);
}

export async function resilientGetDoc(
  ref: DocumentReference<DocumentData>
): Promise<ResilientDocSnapshot<Record<string, any>>> {
  const { collectionName, docId } = extractRefLocation(ref);

  if (isFallbackActiveForCall()) {
    return readDocFromSupabaseOrCache(ref);
  }

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data() as Record<string, any>;
      seedDocCache(collectionName, docId, d, false);
      queueAutoBackupSnapshot([{ collectionName, docId, data: d }]);
    }
    return snap as unknown as ResilientDocSnapshot<Record<string, any>>;
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      activateSupabaseFallback(`${collectionName}/${docId}`);
      return readDocFromSupabaseOrCache(ref, err);
    }
    if (isTransientFirestoreOfflineError(err)) {
      return readDocFromSupabaseOrCache(ref, err);
    }
    throw err;
  }
}

export async function resilientCheckDocExistsLocalOnly(
  ref: DocumentReference<DocumentData>
): Promise<boolean> {
  const { collectionName, docId } = extractRefLocation(ref);
  if (isDocDeletedInSession(collectionName, docId)) {
    return false;
  }
  if (hasCachedDoc(collectionName, docId)) {
    return true;
  }
  const cached = await getDocFromCache(ref).catch(() => null);
  if (cached?.exists()) {
    seedDocCache(collectionName, docId, cached.data() as Record<string, any>, false);
    return true;
  }
  if (isFallbackActiveForCall()) {
    const fallbackSnap = await readDocFromSupabaseOrCache(ref);
    return fallbackSnap.exists();
  }
  return false;
}

export async function resilientCheckDocExists(
  ref: DocumentReference<DocumentData>
): Promise<boolean> {
  const { collectionName, docId } = extractRefLocation(ref);
  if (isDocDeletedInSession(collectionName, docId)) {
    return false;
  }
  if (hasCachedDoc(collectionName, docId)) {
    return true;
  }

  const localCached = await getDocFromCache(ref).catch(() => null);
  if (localCached?.exists()) {
    seedDocCache(collectionName, docId, localCached.data() as Record<string, any>, false);
    return true;
  }

  if (isFallbackActiveForCall()) {
    const snap = await readDocFromSupabaseOrCache(ref);
    return snap.exists();
  }

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      seedDocCache(collectionName, docId, snap.data() as Record<string, any>, false);
    }
    return snap.exists();
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      activateSupabaseFallback(`${collectionName}/${docId}`);
      const fallbackSnap = await readDocFromSupabaseOrCache(ref, err);
      return fallbackSnap.exists();
    }
    if (isTransientFirestoreOfflineError(err)) {
      if (isSupabaseConfigured()) {
        const entry = await getBackupDoc({ collectionName, docId }).catch(() => null);
        return Boolean(entry);
      }
      return false;
    }
    throw err;
  }
}

export async function resilientGetDocs(
  q: Query<DocumentData>,
  opts: ResilientGetDocsOptions
): Promise<ResilientQuerySnapshot<Record<string, any>>> {
  if (isFallbackActiveForCall()) {
    return readQueryFromSupabaseOrCache(q, opts);
  }

  try {
    const snap = await getDocs(q);
    const itemsToMirror: BackupUpsertItem[] = [];
    snap.forEach((d) => {
      const data = d.data() as Record<string, any>;
      const serialized = seedDocCache(opts.collectionName, d.id, data, false);
      itemsToMirror.push({
        collectionName: opts.collectionName,
        docId: d.id,
        data: serialized,
        schoolId: opts.schoolId === null ? undefined : opts.schoolId,
        preSerialized: true,
      });
    });
    if (itemsToMirror.length > 0) {
      queueAutoBackupSnapshot(itemsToMirror);
    }
    return snap as unknown as ResilientQuerySnapshot<Record<string, any>>;
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      activateSupabaseFallback(opts.collectionName);
      return readQueryFromSupabaseOrCache(q, opts, err);
    }
    if (isTransientFirestoreOfflineError(err)) {
      return readQueryFromSupabaseOrCache(q, opts, err);
    }
    throw err;
  }
}

export async function resilientSetDoc(
  ref: DocumentReference<DocumentData>,
  data: Record<string, any>,
  options?: SetOptions
): Promise<void> {
  const { collectionName, docId } = extractRefLocation(ref);
  const merge = Boolean(options && 'merge' in options && options.merge);

  if (isFallbackActiveForCall()) {
    await upsertBackupRecord({ collectionName, docId, data, merge });
    notifyCollectionsChanged([collectionName]);
    return;
  }

  try {
    if (options) {
      await setDoc(ref, data, options);
    } else {
      await setDoc(ref, data);
    }
    seedDocCache(collectionName, docId, data, merge);
    queueBackgroundBackupSync(`upsert ${collectionName}/${docId}`, () =>
      upsertBackupRecord({ collectionName, docId, data, merge })
    );
  } catch (err) {
    if (isFirestoreQuotaExceededError(err) && isSupabaseConfigured()) {
      activateSupabaseFallback(`${collectionName}/${docId}`);
      await upsertBackupRecord({ collectionName, docId, data, merge });
      notifyCollectionsChanged([collectionName]);
      return;
    }
    throw err;
  }
}

async function performSupabaseUpdate(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  ref: DocumentReference<DocumentData>
): Promise<void> {
  let exists = hasCachedDoc(collectionName, docId);
  if (!exists) {
    const existing = await getBackupDoc({ collectionName, docId }).catch(() => null);
    if (existing) {
      exists = true;
    } else {
      const cached = await getDocFromCache(ref).catch(() => null);
      if (cached && cached.exists()) {
        seedDocCache(collectionName, docId, cached.data() as Record<string, unknown>, false);
        exists = true;
      }
    }
  }
  if (!exists) {
    throw createNotFoundUpdateError();
  }
  await upsertBackupRecord({ collectionName, docId, data, merge: true });
  notifyCollectionsChanged([collectionName]);
}

export async function resilientUpdateDoc(
  ref: DocumentReference<DocumentData>,
  data: Record<string, unknown>
): Promise<void> {
  const { collectionName, docId } = extractRefLocation(ref);

  if (isFallbackActiveForCall()) {
    await performSupabaseUpdate(collectionName, docId, data, ref);
    return;
  }

  try {
    await updateDoc(ref, data);
    seedDocCache(collectionName, docId, data, true);
    queueBackgroundBackupSync(`update ${collectionName}/${docId}`, () =>
      upsertBackupRecord({ collectionName, docId, data, merge: true })
    );
  } catch (err) {
    if (isFirestoreQuotaExceededError(err) && isSupabaseConfigured()) {
      activateSupabaseFallback(`${collectionName}/${docId}`);
      await performSupabaseUpdate(collectionName, docId, data, ref);
      return;
    }
    throw err;
  }
}

export async function resilientDeleteDoc(ref: DocumentReference<DocumentData>): Promise<void> {
  const { collectionName, docId } = extractRefLocation(ref);

  if (isFallbackActiveForCall()) {
    await deleteBackupRecord({ collectionName, docId });
    notifyCollectionsChanged([collectionName]);
    return;
  }

  try {
    await deleteDoc(ref);
    removeDocFromCache(collectionName, docId);
    queueBackgroundBackupSync(`delete ${collectionName}/${docId}`, () =>
      deleteBackupRecord({ collectionName, docId })
    );
  } catch (err) {
    if (isFirestoreQuotaExceededError(err) && isSupabaseConfigured()) {
      activateSupabaseFallback(`${collectionName}/${docId}`);
      await deleteBackupRecord({ collectionName, docId });
      notifyCollectionsChanged([collectionName]);
      return;
    }
    throw err;
  }
}

interface QueuedBatchOp {
  type: 'set' | 'update' | 'delete';
  ref: DocumentReference<DocumentData>;
  collectionName: string;
  docId: string;
  data?: Record<string, unknown>;
  merge?: boolean;
}

export interface ResilientWriteBatch {
  set: (
    ref: DocumentReference<DocumentData>,
    data: Record<string, unknown>,
    options?: SetOptions
  ) => ResilientWriteBatch;
  update: (ref: DocumentReference<DocumentData>, data: Record<string, unknown>) => ResilientWriteBatch;
  delete: (ref: DocumentReference<DocumentData>) => ResilientWriteBatch;
  commit: () => Promise<void>;
}

async function commitQueuedOpsToSupabase(ops: QueuedBatchOp[]): Promise<void> {
  if (ops.length === 0) return;

  const upserts: BackupUpsertItem[] = [];
  const deletes: BackupDeleteItem[] = [];
  const touchedCollections = new Set<string>();

  for (const op of ops) {
    touchedCollections.add(op.collectionName);
    if (op.type === 'delete') {
      deletes.push({ collectionName: op.collectionName, docId: op.docId });
    } else if (op.data) {
      if (op.type === 'update' && !hasCachedDoc(op.collectionName, op.docId)) {
        const cached = await getDocFromCache(op.ref).catch(() => null);
        if (cached && cached.exists()) {
          seedDocCache(op.collectionName, op.docId, cached.data() as Record<string, unknown>, false);
        }
      }
      upserts.push({
        collectionName: op.collectionName,
        docId: op.docId,
        data: op.data,
        merge: op.type === 'update' || Boolean(op.merge),
      });
    }
  }

  if (upserts.length > 0) {
    await upsertBackupBatch(upserts);
  }
  if (deletes.length > 0) {
    await deleteBackupBatch(deletes);
  }
  notifyCollectionsChanged(touchedCollections);
}

function syncQueuedOpsInBackground(ops: QueuedBatchOp[]): void {
  if (ops.length === 0) return;

  const upserts: BackupUpsertItem[] = [];
  const deletes: BackupDeleteItem[] = [];

  for (const op of ops) {
    if (op.type === 'delete') {
      removeDocFromCache(op.collectionName, op.docId);
      deletes.push({ collectionName: op.collectionName, docId: op.docId });
    } else if (op.data) {
      const merge = op.type === 'update' || Boolean(op.merge);
      seedDocCache(op.collectionName, op.docId, op.data, merge);
      upserts.push({
        collectionName: op.collectionName,
        docId: op.docId,
        data: op.data,
        merge,
      });
    }
  }

  if (!isSupabaseConfigured()) return;

  queueBackgroundBackupSync('batch', async () => {
    if (upserts.length > 0) {
      await upsertBackupBatch(upserts);
    }
    if (deletes.length > 0) {
      await deleteBackupBatch(deletes);
    }
  });
}

export function resilientWriteBatch(): ResilientWriteBatch {
  const ops: QueuedBatchOp[] = [];

  const batchApi: ResilientWriteBatch = {
    set(ref, data, options) {
      const { collectionName, docId } = extractRefLocation(ref);
      ops.push({
        type: 'set',
        ref,
        collectionName,
        docId,
        data,
        merge: Boolean(options && 'merge' in options && options.merge),
      });
      return batchApi;
    },
    update(ref, data) {
      const { collectionName, docId } = extractRefLocation(ref);
      ops.push({
        type: 'update',
        ref,
        collectionName,
        docId,
        data,
        merge: true,
      });
      return batchApi;
    },
    delete(ref) {
      const { collectionName, docId } = extractRefLocation(ref);
      ops.push({
        type: 'delete',
        ref,
        collectionName,
        docId,
      });
      return batchApi;
    },
    async commit() {
      if (ops.length === 0) return;

      if (isFallbackActiveForCall()) {
        await commitQueuedOpsToSupabase(ops);
        return;
      }

      const fsBatch = writeBatch(db);
      ops.forEach((op) => {
        if (op.type === 'delete') {
          fsBatch.delete(op.ref);
        } else if (op.type === 'update' && op.data) {
          fsBatch.update(op.ref, op.data);
        } else if (op.data) {
          if (op.merge) {
            fsBatch.set(op.ref, op.data, { merge: true });
          } else {
            fsBatch.set(op.ref, op.data);
          }
        }
      });

      try {
        await fsBatch.commit();
        syncQueuedOpsInBackground(ops);
      } catch (err) {
        if (isFirestoreQuotaExceededError(err) && isSupabaseConfigured()) {
          activateSupabaseFallback('batch');
          await commitQueuedOpsToSupabase(ops);
          return;
        }
        throw err;
      }
    },
  };

  return batchApi;
}

export interface ResilientTransaction {
  get: (ref: DocumentReference<DocumentData>) => Promise<ResilientDocSnapshot<Record<string, any>>>;
  set: (
    ref: DocumentReference<DocumentData>,
    data: Record<string, any>,
    options?: SetOptions
  ) => ResilientTransaction;
  update: (ref: DocumentReference<DocumentData>, data: Record<string, any>) => ResilientTransaction;
  delete: (ref: DocumentReference<DocumentData>) => ResilientTransaction;
}

export async function resilientRunTransaction<T>(
  updateFn: (tx: ResilientTransaction) => Promise<T>
): Promise<T> {
  const executeSupabaseTransaction = async (): Promise<T> => {
    const queuedOps: QueuedBatchOp[] = [];
    const supTx: ResilientTransaction = {
      async get(ref) {
        return readDocFromSupabaseOrCache(ref);
      },
      set(ref, data, options) {
        const { collectionName, docId } = extractRefLocation(ref);
        queuedOps.push({
          type: 'set',
          ref,
          collectionName,
          docId,
          data,
          merge: Boolean(options && 'merge' in options && options.merge),
        });
        return supTx;
      },
      update(ref, data) {
        const { collectionName, docId } = extractRefLocation(ref);
        queuedOps.push({
          type: 'update',
          ref,
          collectionName,
          docId,
          data,
          merge: true,
        });
        return supTx;
      },
      delete(ref) {
        const { collectionName, docId } = extractRefLocation(ref);
        queuedOps.push({
          type: 'delete',
          ref,
          collectionName,
          docId,
        });
        return supTx;
      },
    };
    const result = await updateFn(supTx);
    await commitQueuedOpsToSupabase(queuedOps);
    return result;
  };

  if (isFallbackActiveForCall()) {
    return executeSupabaseTransaction();
  }

  let committedOps: QueuedBatchOp[] = [];

  try {
    const result = await runTransaction(db, async (fsTx) => {
      const attemptOps: QueuedBatchOp[] = [];
      const wrappedTx: ResilientTransaction = {
        async get(ref) {
          const snap = await fsTx.get(ref);
          const { collectionName, docId } = extractRefLocation(ref);
          if (snap.exists()) {
            seedDocCache(collectionName, docId, snap.data() as Record<string, any>, false);
          }
          return snap as unknown as ResilientDocSnapshot<Record<string, any>>;
        },
        set(ref, data, options) {
          const { collectionName, docId } = extractRefLocation(ref);
          const merge = Boolean(options && 'merge' in options && options.merge);
          if (options) {
            fsTx.set(ref, data, options);
          } else {
            fsTx.set(ref, data);
          }
          attemptOps.push({ type: 'set', ref, collectionName, docId, data, merge });
          return wrappedTx;
        },
        update(ref, data) {
          const { collectionName, docId } = extractRefLocation(ref);
          fsTx.update(ref, data);
          attemptOps.push({ type: 'update', ref, collectionName, docId, data, merge: true });
          return wrappedTx;
        },
        delete(ref) {
          const { collectionName, docId } = extractRefLocation(ref);
          fsTx.delete(ref);
          attemptOps.push({ type: 'delete', ref, collectionName, docId });
          return wrappedTx;
        },
      };
      const out = await updateFn(wrappedTx);
      committedOps = attemptOps;
      return out;
    });

    syncQueuedOpsInBackground(committedOps);
    return result;
  } catch (err) {
    if (isFirestoreQuotaExceededError(err) && isSupabaseConfigured()) {
      activateSupabaseFallback('transaction');
      return executeSupabaseTransaction();
    }
    throw err;
  }
}

export function subscribeFirestoreDoc(params: {
  collectionName: string;
  docId: string;
  ref: DocumentReference<DocumentData>;
  onNext: (snap: ResilientDocSnapshot<Record<string, any>>) => void;
  onError?: (error: unknown) => void;
}): () => void {
  const { collectionName, docId, ref, onNext, onError } = params;
  ensureSyncLifecycleListeners();
  let disposed = false;
  let usingSupabaseStream = false;
  let deliveredNonEmpty = false;
  let needsReconnect = false;
  let reconnectAttempts = 0;
  let reconnectTimer: number | null = null;
  let nextAllowedReconnectAtMs = 0;
  let unsubFs: (() => void) | null = null;
  let unsubCol: (() => void) | null = null;
  let unsubFallbackFlag: (() => void) | null = null;

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const deliverLocalDocFallback = async (): Promise<boolean> => {
    if (disposed || isDocDeletedInSession(collectionName, docId)) return false;
    const cached = await getDocFromCache(ref).catch(() => null);
    if (disposed) return false;
    if (cached && cached.exists()) {
      const d = cached.data() as Record<string, any>;
      seedDocCache(collectionName, docId, d, false);
      deliveredNonEmpty = true;
      onNext(makeDocSnapshot(collectionName, docId, d, true));
      return true;
    }
    const mem = getCachedDocPayload(collectionName, docId);
    if (mem) {
      deliveredNonEmpty = true;
      onNext(makeDocSnapshot(collectionName, docId, mem, true));
      return true;
    }
    return false;
  };

  const refreshFromSupabase = async (originalError?: unknown) => {
    if (disposed || !isSupabaseConfigured()) return;
    try {
      const entry = await getBackupDoc({ collectionName, docId });
      if (disposed) return;
      if (entry && !isDocDeletedInSession(collectionName, docId)) {
        const localMem = getCachedDocPayload(collectionName, docId);
        if (localMem && extractEntryTimestampMs(localMem) > extractEntryTimestampMs(entry.data)) {
          deliveredNonEmpty = true;
          queueAutoBackupSnapshot([{ collectionName, docId, data: localMem }]);
          onNext(makeDocSnapshot(collectionName, docId, localMem, true));
          return;
        }
        deliveredNonEmpty = true;
        onNext(makeDocSnapshot(collectionName, docId, entry.data, false));
        return;
      }
      if (!deliveredNonEmpty) {
        const cached = await getDocFromCache(ref).catch(() => null);
        if (disposed) return;
        if (cached && cached.exists()) {
          const d = cached.data() as Record<string, any>;
          const serialized = seedDocCache(collectionName, docId, d, false);
          queueAutoBackupSnapshot([{ collectionName, docId, data: serialized, preSerialized: true }]);
          deliveredNonEmpty = true;
          onNext(makeDocSnapshot(collectionName, docId, d, true));
          return;
        }
        onNext(makeDocSnapshot(collectionName, docId, null, false));
      } else {
        const mem = getCachedDocPayload(collectionName, docId);
        if (!mem) {
          onNext(makeDocSnapshot(collectionName, docId, null, false));
        }
      }
    } catch (supErr) {
      if (disposed) return;
      if (!deliveredNonEmpty) {
        if (await deliverLocalDocFallback()) return;
        if (
          supabaseFallbackActive ||
          isFirestoreQuotaExceededError(originalError) ||
          isSupabasePermissionError(supErr) ||
          isTransientFirestoreOfflineError(supErr)
        ) {
          onNext(makeDocSnapshot(collectionName, docId, null, true));
          return;
        }
        onError?.(originalError || supErr);
      }
    }
  };

  const handleSupabaseWake = () => {
    if (!disposed && usingSupabaseStream) {
      void refreshFromSupabase();
    }
  };

  const attemptReconnect = () => {
    if (disposed || usingSupabaseStream || !needsReconnect || !isDeviceOnline()) return;
    if (nextAllowedReconnectAtMs > 0 && Date.now() < nextAllowedReconnectAtMs) {
      return;
    }
    clearReconnectTimer();
    attachFirestoreListener();
  };

  const scheduleReconnect = (isQuotaError: boolean) => {
    if (disposed || usingSupabaseStream) return;
    needsReconnect = true;
    reconnectListeners.add(attemptReconnect);
    clearReconnectTimer();
    if (isQuotaError) {
      nextAllowedReconnectAtMs = Date.now() + QUOTA_RETRY_WITHOUT_SUPABASE_MS;
    } else {
      nextAllowedReconnectAtMs = 0;
    }
    if (typeof window === 'undefined' || !isDeviceOnline() || !isPageCurrentlyVisible()) {
      return;
    }
    const delayMs = isQuotaError
      ? QUOTA_RETRY_WITHOUT_SUPABASE_MS
      : RECONNECT_BACKOFF_MS[Math.min(reconnectAttempts, RECONNECT_BACKOFF_MS.length - 1)];
    reconnectAttempts += 1;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      attemptReconnect();
    }, delayMs);
  };

  const attachFirestoreListener = () => {
    if (disposed || usingSupabaseStream) return;
    clearReconnectTimer();
    if (unsubFs) {
      unsubFs();
      unsubFs = null;
    }
    needsReconnect = false;
    nextAllowedReconnectAtMs = 0;
    reconnectListeners.delete(attemptReconnect);

    unsubFs = onSnapshot(
      ref,
      (snap) => {
        if (disposed || usingSupabaseStream) return;
        needsReconnect = false;
        nextAllowedReconnectAtMs = 0;
        reconnectAttempts = 0;
        clearReconnectTimer();
        reconnectListeners.delete(attemptReconnect);
        if (snap.exists()) {
          const d = snap.data() as Record<string, any>;
          deliveredNonEmpty = true;
          seedDocCache(collectionName, docId, d, false);
          queueAutoBackupSnapshot([{ collectionName, docId, data: d }]);
        }
        onNext(snap as unknown as ResilientDocSnapshot<Record<string, any>>);
      },
      (error) => {
        if (disposed) return;
        if (unsubFs) {
          unsubFs();
          unsubFs = null;
        }
        const isQuota = isFirestoreQuotaExceededError(error);
        if (isQuota && isSupabaseConfigured()) {
          activateSupabaseFallback(`${collectionName}/${docId}`);
          switchToSupabase(error);
          return;
        }
        const isOffline = isTransientFirestoreOfflineError(error);
        if (isQuota || isOffline) {
          scheduleReconnect(isQuota);
          void deliverLocalDocFallback().finally(() => {
            if (!disposed) {
              onError?.(error);
            }
          });
          return;
        }
        if (!isPermanentPermissionError(error)) {
          scheduleReconnect(false);
        }
        onError?.(error);
      }
    );
  };

  const switchToSupabase = (originalError?: unknown) => {
    if (disposed || usingSupabaseStream || !isSupabaseConfigured()) return;
    usingSupabaseStream = true;
    needsReconnect = false;
    clearReconnectTimer();
    reconnectListeners.delete(attemptReconnect);
    if (unsubFs) {
      unsubFs();
      unsubFs = null;
    }
    unsubCol = subscribeCollectionChange(collectionName, () => {
      void refreshFromSupabase();
    });
    supabaseWakeListeners.add(handleSupabaseWake);
    void refreshFromSupabase(originalError);
  };

  const switchToFirestore = () => {
    if (disposed || !usingSupabaseStream) return;
    usingSupabaseStream = false;
    if (unsubCol) {
      unsubCol();
      unsubCol = null;
    }
    supabaseWakeListeners.delete(handleSupabaseWake);
    reconnectAttempts = 0;
    attachFirestoreListener();
  };

  unsubFallbackFlag = onSupabaseFallbackChange((active) => {
    if (active) {
      switchToSupabase();
    } else {
      switchToFirestore();
    }
  });

  if (isFallbackActiveForCall()) {
    switchToSupabase();
  } else {
    attachFirestoreListener();
  }

  return () => {
    disposed = true;
    needsReconnect = false;
    clearReconnectTimer();
    reconnectListeners.delete(attemptReconnect);
    supabaseWakeListeners.delete(handleSupabaseWake);
    if (unsubFs) unsubFs();
    if (unsubCol) unsubCol();
    if (unsubFallbackFlag) unsubFallbackFlag();
  };
}

export function subscribeFirestoreQuery(params: {
  collectionName: string;
  q: Query<DocumentData>;
  schoolId?: string | null;
  limitCount?: number;
  filterFn?: (data: Record<string, any>, id: string) => boolean;
  onNext: (snap: ResilientQuerySnapshot<Record<string, any>>) => void;
  onError?: (error: unknown) => void;
}): () => void {
  const {
    collectionName,
    q,
    schoolId = SCHOOL_ID,
    limitCount,
    filterFn,
    onNext,
    onError,
  } = params;
  ensureSyncLifecycleListeners();
  let disposed = false;
  let usingSupabaseStream = false;
  let hasDeliveredFirestoreSnapshot = false;
  let hasDeliveredNonEmptyCache = false;
  let hasCompletedFallbackWrite = false;
  let needsReconnect = false;
  let reconnectAttempts = 0;
  let reconnectTimer: number | null = null;
  let nextAllowedReconnectAtMs = 0;
  let unsubFs: (() => void) | null = null;
  let unsubCol: (() => void) | null = null;
  let unsubFallbackFlag: (() => void) | null = null;
  let localHydrateTimer: number | null = null;

  const clearLocalHydrateTimer = () => {
    if (localHydrateTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(localHydrateTimer);
      localHydrateTimer = null;
    }
  };

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const deliverLocalQueryFallback = async (onlyIfNoLiveSnapshot: boolean): Promise<boolean> => {
    if (disposed) return false;
    if (onlyIfNoLiveSnapshot && hasDeliveredFirestoreSnapshot) return false;
    const localResult = await readLocalCachedEntries({ q, collectionName, schoolId, filterFn });
    if (disposed) return false;
    if (onlyIfNoLiveSnapshot && hasDeliveredFirestoreSnapshot) return false;
    if (localResult.entries.length > 0) {
      hasDeliveredNonEmptyCache = true;
      onNext(makeQuerySnapshot(collectionName, localResult.entries, true));
      return true;
    }
    return false;
  };

  const refreshFromSupabase = async (fromLocalMutation: boolean, originalError?: unknown) => {
    if (disposed || !isSupabaseConfigured()) return;
    if (fromLocalMutation) hasCompletedFallbackWrite = true;

    try {
      const [supEntries, localResult] = await Promise.all([
        listBackupCollection({
          collectionName,
          schoolId: schoolId === null ? null : schoolId,
          limitCount,
        }),
        readLocalCachedEntries({ q, collectionName, schoolId, filterFn }),
      ]);
      if (disposed) return;

      const filteredSup = filterFn
        ? supEntries.filter((e) => filterFn(e.data, e.id))
        : supEntries;

      const { merged, secondaryOnly } = mergeCollectionEntries({
        collectionName,
        primary: filteredSup,
        secondary: localResult.entries,
        filterFn,
      });

      if (!fromLocalMutation && secondaryOnly.length > 0) {
        queueAutoBackupSnapshot(
          secondaryOnly.map((e) => ({
            collectionName,
            docId: e.id,
            data: e.data,
            schoolId: schoolId === null ? undefined : schoolId,
          }))
        );
      }

      if (merged.length > 0) {
        hasDeliveredNonEmptyCache = true;
        onNext(makeQuerySnapshot(collectionName, merged, false));
        return;
      }

      if (hasCompletedFallbackWrite || !hasDeliveredNonEmptyCache) {
        onNext(makeQuerySnapshot(collectionName, [], false));
      }
    } catch (supErr) {
      if (disposed) return;
      if (!hasDeliveredNonEmptyCache) {
        if (await deliverLocalQueryFallback(false)) return;
        if (
          supabaseFallbackActive ||
          isFirestoreQuotaExceededError(originalError) ||
          isSupabasePermissionError(supErr) ||
          isTransientFirestoreOfflineError(supErr)
        ) {
          onNext(makeQuerySnapshot(collectionName, [], true));
          return;
        }
        onError?.(originalError || supErr);
      }
    }
  };

  const handleSupabaseWake = () => {
    if (!disposed && usingSupabaseStream) {
      void refreshFromSupabase(false);
    }
  };

  const attemptReconnect = () => {
    if (disposed || usingSupabaseStream || !needsReconnect || !isDeviceOnline()) return;
    if (nextAllowedReconnectAtMs > 0 && Date.now() < nextAllowedReconnectAtMs) {
      return;
    }
    clearReconnectTimer();
    attachFirestoreListener();
  };

  const scheduleReconnect = (isQuotaError: boolean) => {
    if (disposed || usingSupabaseStream) return;
    needsReconnect = true;
    reconnectListeners.add(attemptReconnect);
    clearReconnectTimer();
    if (isQuotaError) {
      nextAllowedReconnectAtMs = Date.now() + QUOTA_RETRY_WITHOUT_SUPABASE_MS;
    } else {
      nextAllowedReconnectAtMs = 0;
    }
    if (typeof window === 'undefined' || !isDeviceOnline() || !isPageCurrentlyVisible()) {
      return;
    }
    const delayMs = isQuotaError
      ? QUOTA_RETRY_WITHOUT_SUPABASE_MS
      : RECONNECT_BACKOFF_MS[Math.min(reconnectAttempts, RECONNECT_BACKOFF_MS.length - 1)];
    reconnectAttempts += 1;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      attemptReconnect();
    }, delayMs);
  };

  const attachFirestoreListener = () => {
    if (disposed || usingSupabaseStream) return;
    clearReconnectTimer();
    clearLocalHydrateTimer();
    if (unsubFs) {
      unsubFs();
      unsubFs = null;
    }
    needsReconnect = false;
    nextAllowedReconnectAtMs = 0;
    reconnectListeners.delete(attemptReconnect);

    // Only hydrate from IndexedDB/memory cache if onSnapshot does not deliver promptly
    if (!hasDeliveredFirestoreSnapshot && typeof window !== 'undefined') {
      localHydrateTimer = window.setTimeout(() => {
        localHydrateTimer = null;
        void deliverLocalQueryFallback(true);
      }, 1000);
    }

    unsubFs = onSnapshot(
      q,
      (snap) => {
        if (disposed || usingSupabaseStream) return;
        clearLocalHydrateTimer();
        clearReconnectTimer();
        needsReconnect = false;
        nextAllowedReconnectAtMs = 0;
        reconnectAttempts = 0;
        reconnectListeners.delete(attemptReconnect);

        const isFirstSnapshot = !hasDeliveredFirestoreSnapshot;
        hasDeliveredFirestoreSnapshot = true;

        if (snap.empty && snap.metadata?.fromCache) {
          const memEntries = getCachedCollectionEntries(
            collectionName,
            schoolId === null ? null : schoolId
          ).filter((e) => !isDocDeletedInSession(collectionName, e.id) && (!filterFn || filterFn(e.data, e.id)));
          if (memEntries.length > 0) {
            hasDeliveredNonEmptyCache = true;
            onNext(makeQuerySnapshot(collectionName, memEntries, true));
            return;
          }
        }

        if (!snap.empty) {
          hasDeliveredNonEmptyCache = true;
        }

        const supabaseEnabled = isSupabaseConfigured();
        const itemsToMirror: BackupUpsertItem[] = [];
        const docChangesFn = (
          snap as unknown as {
            docChanges?: () => Array<{
              type: 'added' | 'modified' | 'removed';
              doc: { id: string; data: () => DocumentData };
            }>;
          }
        ).docChanges;

        if (typeof docChangesFn === 'function' && !isFirstSnapshot) {
          const changes = docChangesFn.call(snap);
          changes.forEach((change) => {
            if (change.type === 'removed') {
              removeDocFromCache(collectionName, change.doc.id);
              return;
            }
            const data = change.doc.data() as Record<string, any>;
            const serialized = seedDocCache(collectionName, change.doc.id, data, false);
            if (supabaseEnabled) {
              itemsToMirror.push({
                collectionName,
                docId: change.doc.id,
                data: serialized,
                preSerialized: true,
                schoolId: schoolId === null ? undefined : schoolId,
              });
            }
          });
        } else {
          snap.forEach((d) => {
            const data = d.data() as Record<string, any>;
            const serialized = seedDocCache(collectionName, d.id, data, false);
            if (supabaseEnabled) {
              itemsToMirror.push({
                collectionName,
                docId: d.id,
                data: serialized,
                preSerialized: true,
                schoolId: schoolId === null ? undefined : schoolId,
              });
            }
          });
        }

        if (supabaseEnabled && itemsToMirror.length > 0) {
          queueAutoBackupSnapshot(itemsToMirror);
        }
        onNext(snap as unknown as ResilientQuerySnapshot<Record<string, any>>);
      },
      (error) => {
        if (disposed) return;
        clearLocalHydrateTimer();
        if (unsubFs) {
          unsubFs();
          unsubFs = null;
        }
        const isQuota = isFirestoreQuotaExceededError(error);
        if (isQuota && isSupabaseConfigured()) {
          activateSupabaseFallback(collectionName);
          switchToSupabase(error);
          return;
        }
        const isOffline = isTransientFirestoreOfflineError(error);
        if (isQuota || isOffline) {
          scheduleReconnect(isQuota);
          void deliverLocalQueryFallback(false).finally(() => {
            if (!disposed) {
              onError?.(error);
            }
          });
          return;
        }
        if (!isPermanentPermissionError(error)) {
          scheduleReconnect(false);
        }
        onError?.(error);
      }
    );
  };

  const switchToSupabase = (originalError?: unknown) => {
    if (disposed || usingSupabaseStream || !isSupabaseConfigured()) return;
    usingSupabaseStream = true;
    needsReconnect = false;
    clearLocalHydrateTimer();
    clearReconnectTimer();
    reconnectListeners.delete(attemptReconnect);
    if (unsubFs) {
      unsubFs();
      unsubFs = null;
    }
    unsubCol = subscribeCollectionChange(collectionName, () => {
      void refreshFromSupabase(true);
    });
    supabaseWakeListeners.add(handleSupabaseWake);
    void refreshFromSupabase(false, originalError);
  };

  const switchToFirestore = () => {
    if (disposed || !usingSupabaseStream) return;
    usingSupabaseStream = false;
    if (unsubCol) {
      unsubCol();
      unsubCol = null;
    }
    supabaseWakeListeners.delete(handleSupabaseWake);
    reconnectAttempts = 0;
    attachFirestoreListener();
  };

  unsubFallbackFlag = onSupabaseFallbackChange((active) => {
    if (active) {
      switchToSupabase();
    } else {
      switchToFirestore();
    }
  });

  if (isFallbackActiveForCall()) {
    switchToSupabase();
  } else {
    attachFirestoreListener();
  }

  return () => {
    disposed = true;
    needsReconnect = false;
    clearLocalHydrateTimer();
    clearReconnectTimer();
    reconnectListeners.delete(attemptReconnect);
    supabaseWakeListeners.delete(handleSupabaseWake);
    if (unsubFs) unsubFs();
    if (unsubCol) unsubCol();
    if (unsubFallbackFlag) unsubFallbackFlag();
  };
}
