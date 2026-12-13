import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const FIRESTORE_DATABASE_ID =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-sistemabsensisis-99c199b3-a929-49e8-ab34-13e8dd1acb40';

const LONG_POLLING_SETTINGS = {
  experimentalForceLongPolling: true,
  experimentalLongPollingOptions: { timeoutSeconds: 20 },
} as const;

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        ...LONG_POLLING_SETTINGS,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      FIRESTORE_DATABASE_ID
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          ...LONG_POLLING_SETTINGS,
          localCache: persistentLocalCache({
            tabManager: persistentSingleTabManager({ forceOwnership: true }),
          }),
        },
        FIRESTORE_DATABASE_ID
      );
    } catch {
      try {
        return initializeFirestore(
          app,
          {
            ...LONG_POLLING_SETTINGS,
          },
          FIRESTORE_DATABASE_ID
        );
      } catch {
        return getFirestore(app, FIRESTORE_DATABASE_ID);
      }
    }
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function extractErrorText(error: unknown): string {
  if (error instanceof Error) {
    const extra = error as { code?: unknown; details?: unknown; hint?: unknown };
    const parts = [
      error.message,
      typeof extra.code === 'string' ? extra.code : '',
      typeof extra.details === 'string' ? extra.details : '',
      typeof extra.hint === 'string' ? extra.hint : '',
    ].filter(Boolean);
    return parts.join(' ').trim() || error.name || 'Error';
  }
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof obj.code === 'string' && obj.code.trim()) parts.push(obj.code.trim());
    if (typeof obj.message === 'string' && obj.message.trim()) parts.push(obj.message.trim());
    if (typeof obj.error === 'string' && obj.error.trim()) {
      parts.push(obj.error.trim());
    } else if (obj.error && typeof obj.error === 'object') {
      const nested = extractErrorText(obj.error);
      if (nested) parts.push(nested);
    }
    if (typeof obj.details === 'string' && obj.details.trim()) parts.push(obj.details.trim());
    if (typeof obj.hint === 'string' && obj.hint.trim()) parts.push(obj.hint.trim());
    if (typeof obj.statusText === 'string' && obj.statusText.trim()) parts.push(obj.statusText.trim());
    if (parts.length > 0) return parts.join(' ');
    try {
      return JSON.stringify(error);
    } catch {
      return 'Unknown object error';
    }
  }
  return String(error ?? '');
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: extractErrorText(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isTransientFirestoreOfflineError(error: unknown): boolean {
  const code = String((error as { code?: unknown } | null)?.code || '').toLowerCase();
  const msg = extractErrorText(error).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'aborted' ||
    code === 'deadline-exceeded' ||
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes("backend didn't respond") ||
    msg.includes('failed to fetch') ||
    msg.includes('fetch failed') ||
    msg.includes('networkerror') ||
    msg.includes('network-request-failed') ||
    msg.includes('network request failed') ||
    msg.includes('load failed')
  );
}

export function isFirestoreQuotaExceededError(error: unknown): boolean {
  const code = String((error as { code?: unknown } | null)?.code || '').toLowerCase();
  const msg = extractErrorText(error).toLowerCase();
  return (
    code === 'resource-exhausted' ||
    code === 'resource_exhausted' ||
    msg.includes('quota limit exceeded') ||
    msg.includes('quota exceeded') ||
    msg.includes('free daily read units') ||
    msg.includes('resource-exhausted') ||
    msg.includes('resource_exhausted')
  );
}

export async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  const hasValidConfig = Boolean(
    firebaseConfig?.projectId &&
      firebaseConfig?.apiKey &&
      FIRESTORE_DATABASE_ID
  );

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isFirestoreQuotaExceededError(error)) {
      console.warn('Kuota harian Firestore penuh; aplikasi berjalan menggunakan cache lokal.');
      return;
    }
    const msg = extractErrorText(error).toLowerCase();
    if (msg.includes('the client is offline') || msg.includes('unavailable')) {
      if (!hasValidConfig) {
        console.error('Please check your Firebase configuration.');
      } else {
        console.warn('Koneksi ke server Firestore tertunda; aplikasi berjalan menggunakan cache lokal.');
      }
    }
  }
}

export { firebaseConfig };
