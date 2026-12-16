const RELOAD_GUARD_KEY = 'absensi_last_reloaded_build';
const CHUNK_RETRY_KEY = 'sinyiur_preload_retry_at';
export const AUTO_REFRESH_EVENT = 'sinyiur:auto-refresh';

interface ReloadGuardRecord {
  buildId: string;
  at: number;
  count: number;
}

let refreshingInProgress = false;

function safeSessionGet(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore restricted iframe / private storage errors
  }
}

function readReloadGuard(): ReloadGuardRecord | null {
  const raw = safeSessionGet(RELOAD_GUARD_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ReloadGuardRecord>;
    if (
      typeof parsed?.buildId === 'string' &&
      typeof parsed?.at === 'number' &&
      typeof parsed?.count === 'number'
    ) {
      return { buildId: parsed.buildId, at: parsed.at, count: parsed.count };
    }
  } catch {
    return { buildId: raw, at: 0, count: 1 };
  }
  return null;
}

export function stripAutoRefreshQueryParam(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('_r')) {
      url.searchParams.delete('_r');
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, '', nextUrl || '/');
    }
  } catch {
    // Ignore URL manipulation failures
  }
}

export async function clearAllStaticCachesAndSw(unregisterSw = true): Promise<void> {
  if (typeof window === 'undefined') return;

  if ('caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key).catch(() => false)));
    } catch {
      // Ignore cache cleanup errors
    }
  }

  if (unregisterSw && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.unregister().catch(() => false)));
    } catch {
      // Ignore SW unregistration errors
    }
  }
}

async function revalidateEntryDocument(): Promise<void> {
  if (typeof window === 'undefined' || !navigator.onLine) return;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), 1800) : null;
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('_r');
    await fetch(`${url.pathname}${url.search}`, {
      cache: 'reload',
      signal: controller?.signal,
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
  } catch {
    // Ignore network timeout / abort during reload prep
  } finally {
    if (timer !== null) {
      window.clearTimeout(timer);
    }
  }
}

function navigateHardBypassCache(): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_r', String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

export function canTriggerBuildRefresh(buildId: string): boolean {
  const now = Date.now();
  const guard = readReloadGuard();
  const withinCooldown = Boolean(guard && guard.buildId === buildId && now - guard.at < 90_000);
  return !(withinCooldown && guard && guard.count >= 2);
}

export function recordBuildRefreshAttempt(buildId: string): number {
  const now = Date.now();
  const guard = readReloadGuard();
  const withinCooldown = Boolean(guard && guard.buildId === buildId && now - guard.at < 90_000);
  const nextCount = withinCooldown && guard ? guard.count + 1 : 1;
  safeSessionSet(
    RELOAD_GUARD_KEY,
    JSON.stringify({ buildId, at: now, count: nextCount })
  );
  return nextCount;
}

export function canTriggerChunkRetry(): boolean {
  const lastRetry = Number(safeSessionGet(CHUNK_RETRY_KEY) || '0');
  const now = Date.now();
  if (!Number.isFinite(lastRetry) || now - lastRetry > 30_000) {
    safeSessionSet(CHUNK_RETRY_KEY, String(now));
    return true;
  }
  return false;
}

export function isAutoRefreshInProgress(): boolean {
  return refreshingInProgress;
}

export async function performHardAutoRefresh(options?: {
  buildId?: string;
  message?: string;
  delayMs?: number;
  unregisterSw?: boolean;
}): Promise<void> {
  if (typeof window === 'undefined' || refreshingInProgress) return;

  if (options?.buildId) {
    if (!canTriggerBuildRefresh(options.buildId)) {
      return;
    }
    recordBuildRefreshAttempt(options.buildId);
  }

  refreshingInProgress = true;

  const delayMs = Math.max(0, options?.delayMs ?? 0);
  if (delayMs > 0 && options?.message) {
    try {
      window.dispatchEvent(
        new CustomEvent(AUTO_REFRESH_EVENT, {
          detail: { message: options.message },
        })
      );
    } catch {
      // Ignore event dispatch failure
    }
    await new Promise((resolve) => window.setTimeout(resolve, delayMs));
  }

  await clearAllStaticCachesAndSw(options?.unregisterSw ?? true);
  await revalidateEntryDocument();
  navigateHardBypassCache();
}
