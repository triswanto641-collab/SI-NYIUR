import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SCHOOL_ID } from '../types';

export const SUPABASE_BACKUP_TABLE = 'backup_records';

export interface BackupRecordRow {
  id: string;
  collection_name: string;
  school_id: string;
  payload: Record<string, unknown>;
  updated_at: string;
}

export interface BackupDocumentEntry {
  id: string;
  data: Record<string, unknown>;
}

const SUPABASE_URL = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_PUBLISHABLE_KEY = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();

let cachedClient: SupabaseClient | null = null;
let conflictTarget: 'id' | 'collection_name,id' = 'id';
let conflictFallbackRequired = false;
let warnedBackgroundSyncError = false;
let supabasePermissionDeniedReason: string | null = null;
const permissionListeners = new Set<(reason: string | null) => void>();

const docCache = new Map<string, Record<string, unknown>>();
const deletedDocKeys = new Set<string>();
const syncedDocSignatures = new Map<string, string>();
const pendingAutoBackup = new Map<string, BackupUpsertItem>();
let autoBackupFlushTimer: number | null = null;
let activeAutoBackupPromise: Promise<void> | null = null;

function computePayloadSignature(payload: Record<string, unknown>): string {
  const json = JSON.stringify(payload);
  let hash = 2166136261;
  for (let i = 0; i < json.length; i += 1) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${json.length}:${hash >>> 0}`;
}

function markPayloadSynced(cacheKey: string, payload: Record<string, unknown>): void {
  try {
    syncedDocSignatures.set(cacheKey, computePayloadSignature(payload));
  } catch {
    // Ignore serialization signature issues
  }
}

export function isSupabasePermissionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    const str = String(err ?? '').toLowerCase();
    return (
      str.includes('42501') ||
      str.includes('permission denied for table') ||
      str.includes('row-level security policy') ||
      str.includes('insufficient privilege')
    );
  }
  const obj = err as { code?: unknown; message?: unknown; hint?: unknown; details?: unknown };
  const code = String(obj.code || '').trim();
  const combined = `${String(obj.message || '')} ${String(obj.hint || '')} ${String(obj.details || '')}`.toLowerCase();
  return (
    code === '42501' ||
    combined.includes('permission denied for table') ||
    combined.includes('row-level security policy') ||
    combined.includes('insufficient privilege')
  );
}

export function toSupabaseError(err: unknown): Error & { code?: string; details?: string; hint?: string } {
  if (err instanceof Error) {
    return err as Error & { code?: string; details?: string; hint?: string };
  }
  if (err && typeof err === 'object') {
    const obj = err as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
    const code = typeof obj.code === 'string' && obj.code.trim() ? obj.code.trim() : undefined;
    const details = typeof obj.details === 'string' && obj.details.trim() ? obj.details.trim() : undefined;
    const hint = typeof obj.hint === 'string' && obj.hint.trim() ? obj.hint.trim() : undefined;
    const msg =
      typeof obj.message === 'string' && obj.message.trim()
        ? obj.message.trim()
        : 'Gagal mengakses cadangan Supabase.';
    const fullMsg = [code ? `[${code}] ${msg}` : msg, hint ? `(${hint})` : ''].filter(Boolean).join(' ');
    const wrapped = new Error(fullMsg) as Error & { code?: string; details?: string; hint?: string };
    if (code) wrapped.code = code;
    if (details) wrapped.details = details;
    if (hint) wrapped.hint = hint;
    return wrapped;
  }
  return new Error(String(err || 'Gagal mengakses cadangan Supabase.'));
}

export function getSupabasePermissionDeniedReason(): string | null {
  return supabasePermissionDeniedReason;
}

export function onSupabasePermissionDenied(cb: (reason: string | null) => void): () => void {
  permissionListeners.add(cb);
  return () => {
    permissionListeners.delete(cb);
  };
}

function recordSupabaseError(err: unknown): Error {
  const wrapped = toSupabaseError(err);
  if (isSupabasePermissionError(err) || isSupabasePermissionError(wrapped)) {
    if (!supabasePermissionDeniedReason) {
      supabasePermissionDeniedReason = wrapped.message;
      console.warn(
        'Cadangan Supabase (backup_records) belum memiliki izin akses untuk role anon (42501). Aplikasi tetap menggunakan cache lokal.'
      );
      permissionListeners.forEach((cb) => {
        try {
          cb(supabasePermissionDeniedReason);
        } catch {
          // Ignore callback error
        }
      });
    }
  }
  return wrapped;
}

function createPermissionDeniedError(): Error {
  return Object.assign(
    new Error(
      supabasePermissionDeniedReason ||
        '[42501] permission denied for table backup_records'
    ),
    { code: '42501' }
  );
}

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return cachedClient;
}

export function makeBackupRowId(collectionName: string, docId: string): string {
  const cleanCol = String(collectionName || '').trim();
  const cleanId = String(docId || '').trim();
  const prefix = `${cleanCol}::`;
  return cleanId.startsWith(prefix) ? cleanId : `${prefix}${cleanId}`;
}

export function extractDocIdFromBackupRowId(collectionName: string, rowId: string): string {
  const cleanCol = String(collectionName || '').trim();
  const cleanRowId = String(rowId || '').trim();
  const prefix = `${cleanCol}::`;
  return cleanRowId.startsWith(prefix) ? cleanRowId.slice(prefix.length) : cleanRowId;
}

function isFirestoreTimestampLike(val: unknown): val is { toMillis: () => number } {
  return (
    Boolean(val) &&
    typeof val === 'object' &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  );
}

function isFirestoreFieldValueSentinel(val: unknown): boolean {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  if (typeof obj._methodName === 'string') return true;
  const ctorName = (val as { constructor?: { name?: string } }).constructor?.name || '';
  if (ctorName.includes('FieldValue') || ctorName.includes('ServerTimestamp')) return true;
  if (typeof obj.isEqual === 'function' && !isFirestoreTimestampLike(val) && !(val instanceof Date)) {
    // FieldValue instances from modular SDK expose isEqual() without toMillis()
    const keys = Object.keys(obj);
    if (keys.some((k) => k.startsWith('_'))) return true;
  }
  return false;
}

export function serializeValueForSupabase(value: unknown, nowMs: number = Date.now()): unknown {
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
    return undefined;
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Date) {
    return { __tsMs: Number.isFinite(value.getTime()) ? value.getTime() : nowMs };
  }
  if (isFirestoreTimestampLike(value)) {
    try {
      return { __tsMs: value.toMillis() };
    } catch {
      return { __tsMs: nowMs };
    }
  }
  if (isFirestoreFieldValueSentinel(value)) {
    return { __tsMs: nowMs };
  }
  if (Array.isArray(value)) {
    return value.map((item) => {
      const serialized = serializeValueForSupabase(item, nowMs);
      return serialized === undefined ? null : serialized;
    });
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      const serialized = serializeValueForSupabase(nested, nowMs);
      if (serialized !== undefined) {
        out[key] = serialized;
      }
    }
    return out;
  }
  return undefined;
}

export function serializeDocPayloadForSupabase(
  data: Record<string, unknown>,
  nowMs: number = Date.now()
): Record<string, unknown> {
  const serialized = serializeValueForSupabase(data, nowMs);
  return serialized && typeof serialized === 'object' && !Array.isArray(serialized)
    ? (serialized as Record<string, unknown>)
    : {};
}

function createTimestampWrapper(ms: number) {
  const safeMs = Number.isFinite(ms) ? ms : Date.now();
  return {
    __tsMs: safeMs,
    seconds: Math.floor(safeMs / 1000),
    nanoseconds: Math.max(0, Math.round((safeMs % 1000) * 1_000_000)),
    toMillis: () => safeMs,
    toDate: () => new Date(safeMs),
  };
}

export function rehydrateValueFromSupabase(value: unknown): unknown {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rehydrateValueFromSupabase(item));
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length === 1 && typeof obj.__tsMs === 'number') {
    return createTimestampWrapper(obj.__tsMs);
  }
  if (
    typeof obj.__tsMs === 'number' &&
    typeof obj.toMillis === 'function'
  ) {
    return obj;
  }
  if (
    keys.length === 2 &&
    typeof obj.seconds === 'number' &&
    typeof obj.nanoseconds === 'number'
  ) {
    return createTimestampWrapper(obj.seconds * 1000 + Math.floor(obj.nanoseconds / 1_000_000));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = rehydrateValueFromSupabase(v);
  }
  return out;
}

export function rehydratePayloadFromSupabase(
  payload: Record<string, unknown> | null | undefined,
  fallbackUpdatedAtIso?: string
): Record<string, unknown> {
  const raw = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const rehydrated = rehydrateValueFromSupabase(raw) as Record<string, unknown>;
  if (!rehydrated.updatedAt && fallbackUpdatedAtIso) {
    const parsedMs = Date.parse(fallbackUpdatedAtIso);
    if (Number.isFinite(parsedMs)) {
      rehydrated.updatedAt = createTimestampWrapper(parsedMs);
    }
  }
  return rehydrated;
}

export function seedDocCache(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  merge: boolean = false
): Record<string, unknown> {
  const key = makeBackupRowId(collectionName, docId);
  deletedDocKeys.delete(key);
  const serialized = serializeDocPayloadForSupabase(data);
  if (merge) {
    const prev = docCache.get(key) || {};
    const merged = { ...prev, ...serialized };
    docCache.set(key, merged);
    return merged;
  }
  docCache.set(key, serialized);
  return serialized;
}

export function removeDocFromCache(collectionName: string, docId: string): void {
  const key = makeBackupRowId(collectionName, docId);
  docCache.delete(key);
  deletedDocKeys.add(key);
}

export function isDocDeletedInSession(collectionName: string, docId: string): boolean {
  return deletedDocKeys.has(makeBackupRowId(collectionName, docId));
}

export function getCachedDocPayload(
  collectionName: string,
  docId: string
): Record<string, unknown> | null {
  const cached = docCache.get(makeBackupRowId(collectionName, docId));
  return cached ? rehydratePayloadFromSupabase(cached) : null;
}

export function hasCachedDoc(collectionName: string, docId: string): boolean {
  return docCache.has(makeBackupRowId(collectionName, docId));
}

export function getCachedCollectionEntries(
  collectionName: string,
  schoolId?: string | null
): BackupDocumentEntry[] {
  const prefix = `${collectionName}::`;
  const results: BackupDocumentEntry[] = [];
  docCache.forEach((payload, key) => {
    if (!key.startsWith(prefix)) return;
    if (schoolId && payload.schoolId !== undefined && payload.schoolId !== schoolId) return;
    results.push({
      id: key.slice(prefix.length),
      data: rehydratePayloadFromSupabase(payload),
    });
  });
  return results;
}

function isOnConflictConstraintError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P10' ||
    msg.includes('on conflict') ||
    msg.includes('no unique or exclusion constraint')
  );
}

async function performRowsUpsert(client: SupabaseClient, rows: BackupRecordRow[]): Promise<void> {
  if (rows.length === 0) return;

  if (!conflictFallbackRequired) {
    const { error } = await client
      .from(SUPABASE_BACKUP_TABLE)
      .upsert(rows, { onConflict: conflictTarget });

    if (!error) return;

    if (isOnConflictConstraintError(error)) {
      const nextTarget = conflictTarget === 'id' ? 'collection_name,id' : 'id';
      const retry = await client
        .from(SUPABASE_BACKUP_TABLE)
        .upsert(rows, { onConflict: nextTarget });

      if (!retry.error) {
        conflictTarget = nextTarget;
        return;
      }

      if (isOnConflictConstraintError(retry.error)) {
        conflictFallbackRequired = true;
      } else {
        throw recordSupabaseError(retry.error);
      }
    } else {
      throw recordSupabaseError(error);
    }
  }

  // Fallback when table has no matching unique constraint for ON CONFLICT
  for (const row of rows) {
    const existingRes = await client
      .from(SUPABASE_BACKUP_TABLE)
      .select('id')
      .eq('collection_name', row.collection_name)
      .eq('id', row.id)
      .limit(1);

    if (existingRes.error) throw recordSupabaseError(existingRes.error);

    if (existingRes.data && existingRes.data.length > 0) {
      const updateRes = await client
        .from(SUPABASE_BACKUP_TABLE)
        .update({
          school_id: row.school_id,
          payload: row.payload,
          updated_at: row.updated_at,
        })
        .eq('collection_name', row.collection_name)
        .eq('id', row.id);
      if (updateRes.error) throw recordSupabaseError(updateRes.error);
    } else {
      const insertRes = await client.from(SUPABASE_BACKUP_TABLE).insert(row);
      if (insertRes.error) throw recordSupabaseError(insertRes.error);
    }
  }
}

export async function getBackupDoc(params: {
  collectionName: string;
  docId: string;
}): Promise<BackupDocumentEntry | null> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Konfigurasi Supabase belum tersedia.');
  }
  if (supabasePermissionDeniedReason) {
    throw createPermissionDeniedError();
  }

  const compositeId = makeBackupRowId(params.collectionName, params.docId);
  const candidateIds =
    compositeId === params.docId ? [compositeId] : [compositeId, params.docId];

  const { data, error } = await client
    .from(SUPABASE_BACKUP_TABLE)
    .select('id, collection_name, school_id, payload, updated_at')
    .eq('collection_name', params.collectionName)
    .in('id', candidateIds)
    .limit(2);

  if (error) {
    throw recordSupabaseError(error);
  }

  if (!data || data.length === 0) {
    return null;
  }

  const preferred =
    data.find((row) => row.id === compositeId) ||
    data[0];

  const rawPayload =
    preferred.payload && typeof preferred.payload === 'object' && !Array.isArray(preferred.payload)
      ? (preferred.payload as Record<string, unknown>)
      : {};

  seedDocCache(params.collectionName, params.docId, rawPayload, false);
  markPayloadSynced(makeBackupRowId(params.collectionName, params.docId), rawPayload);

  return {
    id: params.docId,
    data: rehydratePayloadFromSupabase(rawPayload, String(preferred.updated_at || '')),
  };
}

export async function listBackupCollection(params: {
  collectionName: string;
  schoolId?: string | null;
  limitCount?: number;
}): Promise<BackupDocumentEntry[]> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Konfigurasi Supabase belum tersedia.');
  }
  if (supabasePermissionDeniedReason) {
    throw createPermissionDeniedError();
  }

  const maxTotal =
    typeof params.limitCount === 'number' && params.limitCount > 0 ? params.limitCount : 5000;
  const PAGE_SIZE = 1000;
  const allRows: Array<{
    id: unknown;
    collection_name?: unknown;
    school_id?: unknown;
    payload?: unknown;
    updated_at?: unknown;
  }> = [];

  for (let offset = 0; offset < maxTotal; offset += PAGE_SIZE) {
    const end = Math.min(maxTotal - 1, offset + PAGE_SIZE - 1);
    let q = client
      .from(SUPABASE_BACKUP_TABLE)
      .select('id, collection_name, school_id, payload, updated_at')
      .eq('collection_name', params.collectionName);

    if (params.schoolId) {
      q = q.eq('school_id', params.schoolId);
    }

    q = q.order('updated_at', { ascending: false }).range(offset, end);

    const { data, error } = await q;
    if (error) {
      throw recordSupabaseError(error);
    }

    const batchRows = data || [];
    allRows.push(...batchRows);
    if (batchRows.length < PAGE_SIZE) {
      break;
    }
  }

  const byDocId = new Map<string, { isComposite: boolean; entry: BackupDocumentEntry }>();

  allRows.forEach((row) => {
    const rawRowId = String(row.id || '');
    if (!rawRowId) return;
    const isComposite = rawRowId.startsWith(`${params.collectionName}::`);
    const docId = extractDocIdFromBackupRowId(params.collectionName, rawRowId);
    const rawPayload =
      row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
        ? (row.payload as Record<string, unknown>)
        : {};

    const prev = byDocId.get(docId);
    if (prev && prev.isComposite && !isComposite) {
      return;
    }

    seedDocCache(params.collectionName, docId, rawPayload, false);
    markPayloadSynced(makeBackupRowId(params.collectionName, docId), rawPayload);
    byDocId.set(docId, {
      isComposite,
      entry: {
        id: docId,
        data: rehydratePayloadFromSupabase(rawPayload, String(row.updated_at || '')),
      },
    });
  });

  return Array.from(byDocId.values()).map((item) => item.entry);
}

export async function upsertBackupRecord(params: {
  collectionName: string;
  docId: string;
  data: Record<string, unknown>;
  merge?: boolean;
  schoolId?: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Konfigurasi Supabase belum tersedia.');
  }

  const nowMs = Date.now();
  const serializedInput = serializeDocPayloadForSupabase(params.data, nowMs);
  const cacheKey = makeBackupRowId(params.collectionName, params.docId);

  let finalPayload: Record<string, unknown>;
  if (params.merge) {
    let existing = docCache.get(cacheKey);
    if (!existing) {
      try {
        const fetched = await getBackupDoc({
          collectionName: params.collectionName,
          docId: params.docId,
        });
        if (fetched) {
          existing = serializeDocPayloadForSupabase(fetched.data, nowMs);
        }
      } catch {
        // Proceed with partial patch if pre-read fails
      }
    }
    finalPayload = { ...(existing || {}), ...serializedInput };
  } else {
    finalPayload = serializedInput;
  }

  deletedDocKeys.delete(cacheKey);
  docCache.set(cacheKey, finalPayload);

  if (supabasePermissionDeniedReason) {
    throw createPermissionDeniedError();
  }

  const resolvedSchoolId =
    typeof finalPayload.schoolId === 'string' && finalPayload.schoolId.trim()
      ? finalPayload.schoolId.trim()
      : params.schoolId || SCHOOL_ID;

  const row: BackupRecordRow = {
    id: cacheKey,
    collection_name: params.collectionName,
    school_id: resolvedSchoolId,
    payload: finalPayload,
    updated_at: new Date(nowMs).toISOString(),
  };

  await performRowsUpsert(client, [row]);
  markPayloadSynced(cacheKey, finalPayload);
}

export interface BackupUpsertItem {
  collectionName: string;
  docId: string;
  data: Record<string, unknown>;
  merge?: boolean;
  preSerialized?: boolean;
  schoolId?: string;
}

export interface BackupDeleteItem {
  collectionName: string;
  docId: string;
}

export async function upsertBackupBatch(items: BackupUpsertItem[]): Promise<void> {
  if (items.length === 0) return;
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Konfigurasi Supabase belum tersedia.');
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const deduped = new Map<string, BackupRecordRow>();

  for (const item of items) {
    const cacheKey = makeBackupRowId(item.collectionName, item.docId);
    const serializedInput = item.preSerialized
      ? item.data
      : serializeDocPayloadForSupabase(item.data, nowMs);

    let finalPayload: Record<string, unknown>;
    if (item.merge) {
      let existing = docCache.get(cacheKey);
      if (!existing) {
        try {
          const fetched = await getBackupDoc({
            collectionName: item.collectionName,
            docId: item.docId,
          });
          if (fetched) {
            existing = serializeDocPayloadForSupabase(fetched.data, nowMs);
          }
        } catch {
          // Proceed with partial payload
        }
      }
      finalPayload = { ...(existing || {}), ...serializedInput };
    } else {
      finalPayload = serializedInput;
    }

    deletedDocKeys.delete(cacheKey);
    docCache.set(cacheKey, finalPayload);

    const resolvedSchoolId =
      typeof finalPayload.schoolId === 'string' && finalPayload.schoolId.trim()
        ? finalPayload.schoolId.trim()
        : item.schoolId || SCHOOL_ID;

    deduped.set(cacheKey, {
      id: cacheKey,
      collection_name: item.collectionName,
      school_id: resolvedSchoolId,
      payload: finalPayload,
      updated_at: nowIso,
    });
  }

  const rows = Array.from(deduped.values());
  if (supabasePermissionDeniedReason) {
    throw createPermissionDeniedError();
  }

  const MAX_ROWS_PER_CHUNK = 12;
  const MAX_BYTES_PER_CHUNK = 750_000;
  let currentChunk: BackupRecordRow[] = [];
  let currentBytes = 0;

  const flushChunk = async () => {
    if (currentChunk.length === 0) return;
    const chunkToSend = currentChunk;
    currentChunk = [];
    currentBytes = 0;
    await performRowsUpsert(client, chunkToSend);
    chunkToSend.forEach((r) => {
      markPayloadSynced(r.id, r.payload);
    });
  };

  for (const row of rows) {
    const rowBytes = JSON.stringify(row).length;
    if (
      currentChunk.length > 0 &&
      (currentChunk.length >= MAX_ROWS_PER_CHUNK ||
        currentBytes + rowBytes > MAX_BYTES_PER_CHUNK)
    ) {
      await flushChunk();
    }
    currentChunk.push(row);
    currentBytes += rowBytes;
  }
  await flushChunk();
}

export async function deleteBackupRecord(params: {
  collectionName: string;
  docId: string;
}): Promise<void> {
  removeDocFromCache(params.collectionName, params.docId);
  const cacheKey = makeBackupRowId(params.collectionName, params.docId);
  syncedDocSignatures.delete(cacheKey);
  pendingAutoBackup.delete(cacheKey);
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Konfigurasi Supabase belum tersedia.');
  }
  if (supabasePermissionDeniedReason) {
    throw createPermissionDeniedError();
  }

  const compositeId = makeBackupRowId(params.collectionName, params.docId);
  const candidateIds =
    compositeId === params.docId ? [compositeId] : [compositeId, params.docId];

  const { error } = await client
    .from(SUPABASE_BACKUP_TABLE)
    .delete()
    .eq('collection_name', params.collectionName)
    .in('id', candidateIds);

  if (error) {
    throw recordSupabaseError(error);
  }
}

export async function deleteBackupBatch(items: BackupDeleteItem[]): Promise<void> {
  if (items.length === 0) return;
  const byCollection = new Map<string, Set<string>>();

  items.forEach((item) => {
    removeDocFromCache(item.collectionName, item.docId);
    const cacheKey = makeBackupRowId(item.collectionName, item.docId);
    syncedDocSignatures.delete(cacheKey);
    pendingAutoBackup.delete(cacheKey);
    const set = byCollection.get(item.collectionName) || new Set<string>();
    set.add(cacheKey);
    set.add(item.docId);
    byCollection.set(item.collectionName, set);
  });

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Konfigurasi Supabase belum tersedia.');
  }
  if (supabasePermissionDeniedReason) {
    throw createPermissionDeniedError();
  }

  for (const [collectionName, idSet] of byCollection.entries()) {
    const ids = Array.from(idSet);
    const CHUNK_SIZE = 50;
    for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
      const chunk = ids.slice(i, i + CHUNK_SIZE);
      const { error } = await client
        .from(SUPABASE_BACKUP_TABLE)
        .delete()
        .eq('collection_name', collectionName)
        .in('id', chunk);
      if (error) throw recordSupabaseError(error);
    }
  }
}

async function drainAutoBackupQueue(): Promise<void> {
  if (activeAutoBackupPromise) {
    return activeAutoBackupPromise;
  }
  activeAutoBackupPromise = (async () => {
    try {
      while (pendingAutoBackup.size > 0) {
        if (!isSupabaseConfigured() || supabasePermissionDeniedReason) {
          pendingAutoBackup.clear();
          return;
        }
        const batch = Array.from(pendingAutoBackup.values());
        pendingAutoBackup.clear();
        await upsertBackupBatch(batch);
      }
    } catch (err) {
      if (!warnedBackgroundSyncError) {
        warnedBackgroundSyncError = true;
        console.warn('Auto-backup cadangan Supabase tertunda:', toSupabaseError(err).message);
      }
    } finally {
      activeAutoBackupPromise = null;
      if (pendingAutoBackup.size > 0 && !supabasePermissionDeniedReason) {
        scheduleAutoBackupFlush();
      }
    }
  })();
  return activeAutoBackupPromise;
}

function scheduleAutoBackupFlush(): void {
  if (autoBackupFlushTimer !== null) return;
  if (typeof window === 'undefined') {
    void drainAutoBackupQueue();
    return;
  }
  autoBackupFlushTimer = window.setTimeout(() => {
    autoBackupFlushTimer = null;
    void drainAutoBackupQueue();
  }, 450);
}

export function queueAutoBackupSnapshot(items: BackupUpsertItem[]): void {
  if (!isSupabaseConfigured() || supabasePermissionDeniedReason || items.length === 0) return;

  let queuedAny = false;
  const nowMs = Date.now();
  for (const item of items) {
    if (!item.collectionName || !item.docId) continue;
    const cacheKey = makeBackupRowId(item.collectionName, item.docId);
    const serialized = item.preSerialized
      ? item.data
      : serializeDocPayloadForSupabase(item.data, nowMs);
    let sig = '';
    try {
      sig = computePayloadSignature(serialized);
    } catch {
      sig = String(nowMs);
    }
    if (syncedDocSignatures.get(cacheKey) === sig) {
      continue;
    }
    pendingAutoBackup.set(cacheKey, {
      collectionName: item.collectionName,
      docId: item.docId,
      data: serialized,
      merge: false,
      preSerialized: true,
      schoolId: item.schoolId,
    });
    queuedAny = true;
  }

  if (queuedAny) {
    scheduleAutoBackupFlush();
  }
}

export async function syncLocalCacheToSupabaseNow(): Promise<{
  syncedCount: number;
  totalCached: number;
}> {
  if (!isSupabaseConfigured()) {
    throw new Error('Konfigurasi Supabase belum tersedia.');
  }
  if (supabasePermissionDeniedReason) {
    throw createPermissionDeniedError();
  }
  if (autoBackupFlushTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(autoBackupFlushTimer);
    autoBackupFlushTimer = null;
  }

  const allItems: BackupUpsertItem[] = [];
  docCache.forEach((payload, key) => {
    const sepIdx = key.indexOf('::');
    if (sepIdx <= 0) return;
    const collectionName = key.slice(0, sepIdx);
    const docId = key.slice(sepIdx + 2);
    allItems.push({
      collectionName,
      docId,
      data: payload,
      merge: false,
      schoolId:
        typeof payload.schoolId === 'string' && payload.schoolId.trim()
          ? payload.schoolId.trim()
          : SCHOOL_ID,
    });
  });

  if (activeAutoBackupPromise) {
    await activeAutoBackupPromise;
  }
  pendingAutoBackup.clear();

  if (allItems.length > 0) {
    await upsertBackupBatch(allItems);
  }

  return {
    syncedCount: allItems.length,
    totalCached: docCache.size,
  };
}

export function queueBackgroundBackupSync(taskName: string, task: () => Promise<void>): void {
  if (!isSupabaseConfigured() || supabasePermissionDeniedReason) return;
  void Promise.resolve()
    .then(() => task())
    .catch((err) => {
      if (!warnedBackgroundSyncError) {
        warnedBackgroundSyncError = true;
        console.warn(`Sinkronisasi cadangan Supabase (${taskName}) tertunda:`, toSupabaseError(err).message);
      }
    });
}
