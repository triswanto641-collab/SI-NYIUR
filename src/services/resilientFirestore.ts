import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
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

let supabaseFallbackActive = false;
const fallbackListeners = new Set<(active: boolean) => void>();
const collectionListeners = new Map<string, Set<() => void>>();

export function isSupabaseFallbackActive(): boolean {
  return supabaseFallbackActive;
}

export function activateSupabaseFallback(context?: string): void {
  if (!isSupabaseConfigured()) return;
  if (!supabaseFallbackActive) {
    supabaseFallbackActive = true;
    console.warn(
      `Kuota harian Firestore penuh${context ? ` (${context})` : ''}; beralih otomatis ke Supabase backup_records.`
    );
    fallbackListeners.forEach((cb) => {
      try {
        cb(true);
      } catch {
        // Ignore listener errors
      }
    });
  }
}

export function onSupabaseFallbackChange(cb: (active: boolean) => void): () => void {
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

async function readDocFromSupabaseOrCache(
  ref: DocumentReference<DocumentData>,
  originalError?: unknown
): Promise<ResilientDocSnapshot<Record<string, any>>> {
  const { collectionName, docId } = extractRefLocation(ref);

  if (isSupabaseConfigured()) {
    try {
      const entry = await getBackupDoc({ collectionName, docId });
      if (entry) {
        return makeDocSnapshot(collectionName, docId, entry.data, false);
      }
      // Check IndexedDB cache if Supabase did not yet have this doc backed up
      const cached = await getDocFromCache(ref).catch(() => null);
      if (cached && cached.exists()) {
        const d = cached.data() as Record<string, any>;
        seedDocCache(collectionName, docId, d, false);
        queueAutoBackupSnapshot([{ collectionName, docId, data: d }]);
        return makeDocSnapshot(collectionName, docId, d, true);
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
    return makeDocSnapshot(
      collectionName,
      docId,
      cached.exists() ? (cached.data() as Record<string, any>) : null,
      true
    );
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
      const entries = await listBackupCollection({
        collectionName,
        schoolId: schoolId === null ? null : schoolId,
        limitCount,
      });
      const filtered = filterFn ? entries.filter((e) => filterFn(e.data, e.id)) : entries;

      if (filtered.length > 0) {
        return makeQuerySnapshot(collectionName, filtered, false);
      }

      // If backup_records is currently empty for this collection, preserve any local Firestore IndexedDB cache and backfill Supabase
      const cachedSnap = await getDocsFromCache(q).catch(() => null);
      if (cachedSnap && !cachedSnap.empty) {
        const cachedEntries = cachedSnap.docs.map((d) => {
          const data = d.data() as Record<string, any>;
          seedDocCache(collectionName, d.id, data, false);
          return { id: d.id, data };
        });
        queueAutoBackupSnapshot(
          cachedEntries.map((e) => ({
            collectionName,
            docId: e.id,
            data: e.data,
            schoolId: schoolId === null ? undefined : schoolId,
          }))
        );
        return makeQuerySnapshot(collectionName, cachedEntries, true);
      }

      return makeQuerySnapshot(collectionName, [], false);
    } catch (supErr) {
      const cachedSnap = await getDocsFromCache(q).catch(() => null);
      if (cachedSnap) {
        const cachedEntries = cachedSnap.docs.map((d) => ({
          id: d.id,
          data: d.data() as Record<string, any>,
        }));
        return makeQuerySnapshot(collectionName, cachedEntries, true);
      }
      const memEntries = getCachedCollectionEntries(
        collectionName,
        schoolId === null ? null : schoolId
      );
      const filteredMem = filterFn ? memEntries.filter((e) => filterFn(e.data, e.id)) : memEntries;
      if (filteredMem.length > 0) {
        return makeQuerySnapshot(collectionName, filteredMem, true);
      }
      throw originalError || supErr;
    }
  }

  const cachedSnap = await getDocsFromCache(q).catch(() => null);
  if (cachedSnap) {
    const cachedEntries = cachedSnap.docs.map((d) => ({
      id: d.id,
      data: d.data() as Record<string, any>,
    }));
    return makeQuerySnapshot(collectionName, cachedEntries, true);
  }
  if (originalError) throw originalError;
  return makeQuerySnapshot(collectionName, [], true);
}

export async function resilientGetDoc(
  ref: DocumentReference<DocumentData>
): Promise<ResilientDocSnapshot<Record<string, any>>> {
  const { collectionName, docId } = extractRefLocation(ref);

  if (supabaseFallbackActive && isSupabaseConfigured()) {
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

export async function resilientCheckDocExists(
  ref: DocumentReference<DocumentData>
): Promise<boolean> {
  const { collectionName, docId } = extractRefLocation(ref);

  if (supabaseFallbackActive && isSupabaseConfigured()) {
    const snap = await readDocFromSupabaseOrCache(ref);
    return snap.exists();
  }

  try {
    const snap = await getDocFromServer(ref);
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
      const cached = await getDocFromCache(ref).catch(() => null);
      if (cached) {
        if (cached.exists()) {
          seedDocCache(collectionName, docId, cached.data() as Record<string, any>, false);
        }
        return cached.exists();
      }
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
  if (supabaseFallbackActive && isSupabaseConfigured()) {
    return readQueryFromSupabaseOrCache(q, opts);
  }

  try {
    const snap = await getDocs(q);
    const itemsToMirror: BackupUpsertItem[] = [];
    snap.forEach((d) => {
      const data = d.data() as Record<string, any>;
      seedDocCache(opts.collectionName, d.id, data, false);
      itemsToMirror.push({
        collectionName: opts.collectionName,
        docId: d.id,
        data,
        schoolId: opts.schoolId === null ? undefined : opts.schoolId,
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

  if (supabaseFallbackActive && isSupabaseConfigured()) {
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

  if (supabaseFallbackActive && isSupabaseConfigured()) {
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

  if (supabaseFallbackActive && isSupabaseConfigured()) {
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
  if (ops.length === 0 || !isSupabaseConfigured()) return;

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

      if (supabaseFallbackActive && isSupabaseConfigured()) {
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

  if (supabaseFallbackActive && isSupabaseConfigured()) {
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
  let disposed = false;
  let usingSupabaseStream = false;
  let deliveredNonEmpty = false;
  let unsubFs: (() => void) | null = null;
  let unsubCol: (() => void) | null = null;
  let unsubFallbackFlag: (() => void) | null = null;

  const refreshFromSupabase = async (originalError?: unknown) => {
    if (disposed || !isSupabaseConfigured()) return;
    try {
      const entry = await getBackupDoc({ collectionName, docId });
      if (disposed) return;
      if (entry) {
        deliveredNonEmpty = true;
        onNext(makeDocSnapshot(collectionName, docId, entry.data, false));
        return;
      }
      if (!deliveredNonEmpty) {
        const cached = await getDocFromCache(ref).catch(() => null);
        if (disposed) return;
        if (cached && cached.exists()) {
          const d = cached.data() as Record<string, any>;
          seedDocCache(collectionName, docId, d, false);
          queueAutoBackupSnapshot([{ collectionName, docId, data: d }]);
          deliveredNonEmpty = true;
          onNext(makeDocSnapshot(collectionName, docId, d, true));
          return;
        }
        onNext(makeDocSnapshot(collectionName, docId, null, false));
      } else {
        // Check if doc was explicitly removed in fallback mode (not in cache either)
        const mem = getCachedDocPayload(collectionName, docId);
        if (!mem) {
          onNext(makeDocSnapshot(collectionName, docId, null, false));
        }
      }
    } catch (supErr) {
      if (disposed) return;
      if (!deliveredNonEmpty) {
        const cached = await getDocFromCache(ref).catch(() => null);
        if (disposed) return;
        if (cached && cached.exists()) {
          const d = cached.data() as Record<string, any>;
          seedDocCache(collectionName, docId, d, false);
          deliveredNonEmpty = true;
          onNext(makeDocSnapshot(collectionName, docId, d, true));
          return;
        }
        const mem = getCachedDocPayload(collectionName, docId);
        if (mem) {
          deliveredNonEmpty = true;
          onNext(makeDocSnapshot(collectionName, docId, mem, true));
          return;
        }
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

  const switchToSupabase = (originalError?: unknown) => {
    if (disposed || usingSupabaseStream || !isSupabaseConfigured()) return;
    usingSupabaseStream = true;
    if (unsubFs) {
      unsubFs();
      unsubFs = null;
    }
    unsubCol = subscribeCollectionChange(collectionName, () => {
      void refreshFromSupabase();
    });
    void refreshFromSupabase(originalError);
  };

  unsubFallbackFlag = onSupabaseFallbackChange((active) => {
    if (active) switchToSupabase();
  });

  if (supabaseFallbackActive && isSupabaseConfigured()) {
    switchToSupabase();
  } else {
    unsubFs = onSnapshot(
      ref,
      (snap) => {
        if (disposed || usingSupabaseStream) return;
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
        if (isFirestoreQuotaExceededError(error) && isSupabaseConfigured()) {
          activateSupabaseFallback(`${collectionName}/${docId}`);
          switchToSupabase(error);
          return;
        }
        onError?.(error);
      }
    );
  }

  return () => {
    disposed = true;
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
  let disposed = false;
  let usingSupabaseStream = false;
  let hasDeliveredNonEmptyCache = false;
  let hasCompletedFallbackWrite = false;
  let unsubFs: (() => void) | null = null;
  let unsubCol: (() => void) | null = null;
  let unsubFallbackFlag: (() => void) | null = null;

  const refreshFromSupabase = async (fromLocalMutation: boolean, originalError?: unknown) => {
    if (disposed || !isSupabaseConfigured()) return;
    if (fromLocalMutation) hasCompletedFallbackWrite = true;

    try {
      const entries = await listBackupCollection({
        collectionName,
        schoolId: schoolId === null ? null : schoolId,
        limitCount,
      });
      if (disposed) return;
      const filtered = filterFn ? entries.filter((e) => filterFn(e.data, e.id)) : entries;

      if (filtered.length > 0) {
        hasDeliveredNonEmptyCache = true;
        onNext(makeQuerySnapshot(collectionName, filtered, false));
        return;
      }

      if (!fromLocalMutation) {
        // Supabase backup_records is currently empty for this collection: preserve local IndexedDB/memory cache and backfill Supabase!
        const cachedSnap = await getDocsFromCache(q).catch(() => null);
        if (disposed) return;
        if (cachedSnap && !cachedSnap.empty) {
          const cachedEntries = cachedSnap.docs.map((d) => {
            const data = d.data() as Record<string, any>;
            seedDocCache(collectionName, d.id, data, false);
            return { id: d.id, data };
          });
          queueAutoBackupSnapshot(
            cachedEntries.map((e) => ({
              collectionName,
              docId: e.id,
              data: e.data,
              schoolId: schoolId === null ? undefined : schoolId,
            }))
          );
          hasDeliveredNonEmptyCache = true;
          onNext(makeQuerySnapshot(collectionName, cachedEntries, true));
          return;
        }
        const memEntries = getCachedCollectionEntries(
          collectionName,
          schoolId === null ? null : schoolId
        );
        const filteredMem = filterFn ? memEntries.filter((e) => filterFn(e.data, e.id)) : memEntries;
        if (filteredMem.length > 0) {
          queueAutoBackupSnapshot(
            filteredMem.map((e) => ({
              collectionName,
              docId: e.id,
              data: e.data,
              schoolId: schoolId === null ? undefined : schoolId,
            }))
          );
          hasDeliveredNonEmptyCache = true;
          onNext(makeQuerySnapshot(collectionName, filteredMem, true));
          return;
        }
      }

      if (hasCompletedFallbackWrite || !hasDeliveredNonEmptyCache) {
        onNext(makeQuerySnapshot(collectionName, [], false));
      }
    } catch (supErr) {
      if (disposed) return;
      if (!hasDeliveredNonEmptyCache) {
        const cachedSnap = await getDocsFromCache(q).catch(() => null);
        if (disposed) return;
        if (cachedSnap && !cachedSnap.empty) {
          const cachedEntries = cachedSnap.docs.map((d) => {
            const data = d.data() as Record<string, any>;
            seedDocCache(collectionName, d.id, data, false);
            return { id: d.id, data };
          });
          hasDeliveredNonEmptyCache = true;
          onNext(makeQuerySnapshot(collectionName, cachedEntries, true));
          return;
        }
        const memEntries = getCachedCollectionEntries(
          collectionName,
          schoolId === null ? null : schoolId
        );
        const filteredMem = filterFn ? memEntries.filter((e) => filterFn(e.data, e.id)) : memEntries;
        if (filteredMem.length > 0) {
          hasDeliveredNonEmptyCache = true;
          onNext(makeQuerySnapshot(collectionName, filteredMem, true));
          return;
        }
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

  const switchToSupabase = (originalError?: unknown) => {
    if (disposed || usingSupabaseStream || !isSupabaseConfigured()) return;
    usingSupabaseStream = true;
    if (unsubFs) {
      unsubFs();
      unsubFs = null;
    }
    unsubCol = subscribeCollectionChange(collectionName, () => {
      void refreshFromSupabase(true);
    });
    void refreshFromSupabase(false, originalError);
  };

  unsubFallbackFlag = onSupabaseFallbackChange((active) => {
    if (active) switchToSupabase();
  });

  if (supabaseFallbackActive && isSupabaseConfigured()) {
    switchToSupabase();
  } else {
    unsubFs = onSnapshot(
      q,
      (snap) => {
        if (disposed || usingSupabaseStream) return;
        if (!snap.empty) {
          hasDeliveredNonEmptyCache = true;
        }
        const itemsToMirror: BackupUpsertItem[] = [];
        snap.forEach((d) => {
          const data = d.data() as Record<string, any>;
          seedDocCache(collectionName, d.id, data, false);
          itemsToMirror.push({
            collectionName,
            docId: d.id,
            data,
            schoolId: schoolId === null ? undefined : schoolId,
          });
        });
        if (itemsToMirror.length > 0) {
          queueAutoBackupSnapshot(itemsToMirror);
        }
        onNext(snap as unknown as ResilientQuerySnapshot<Record<string, any>>);
      },
      (error) => {
        if (disposed) return;
        if (isFirestoreQuotaExceededError(error) && isSupabaseConfigured()) {
          activateSupabaseFallback(collectionName);
          switchToSupabase(error);
          return;
        }
        onError?.(error);
      }
    );
  }

  return () => {
    disposed = true;
    if (unsubFs) unsubFs();
    if (unsubCol) unsubCol();
    if (unsubFallbackFlag) unsubFallbackFlag();
  };
}
