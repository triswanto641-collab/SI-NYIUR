import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ToastProvider } from './components/Toast.tsx';
import './index.css';

const RELOAD_GUARD_KEY = 'absensi_last_reloaded_build';
const PRELOAD_RETRY_KEY = 'sinyiur_preload_retry_at';
const MIN_VERSION_CHECK_INTERVAL_MS = 10_000;
const VERSION_POLL_INTERVAL_MS = 60_000;

interface ReloadGuardRecord {
  buildId: string;
  at: number;
  count: number;
}

let swRegistration: ServiceWorkerRegistration | undefined;
let reloadingForSw = false;
let checkingVersion = false;
let lastVersionCheckAt = 0;
let hadController =
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    ? Boolean(navigator.serviceWorker.controller)
    : false;

function safeSessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore restricted iframe / private browsing storage errors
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

async function clearStaticAssetCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(keys.map((key) => window.caches.delete(key)));
  } catch {
    // Ignore cache cleanup errors
  }
}

function waitForSwControllerChange(reg: ServiceWorkerRegistration, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (reloadingForSw) {
      resolve(true);
      return;
    }
    const pendingWorker = reg.installing || reg.waiting;
    if (!pendingWorker) {
      resolve(false);
      return;
    }

    let settled = false;
    const finish = (changed: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      resolve(changed);
    };

    const onControllerChange = () => finish(true);
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange, { once: true });

    if (reg.waiting) {
      try {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        // Ignore postMessage errors
      }
    }

    const timer = window.setTimeout(() => finish(reloadingForSw), timeoutMs);
  });
}

async function fetchServerBuildId(): Promise<string | null> {
  if (typeof window === 'undefined' || !navigator.onLine) return null;
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { buildId?: string };
    return typeof data?.buildId === 'string' && data.buildId.trim() ? data.buildId.trim() : null;
  } catch {
    return null;
  }
}

function triggerCleanReload(): void {
  if (reloadingForSw) return;
  reloadingForSw = true;
  window.location.reload();
}

async function checkLatestBuildVersion(force = false): Promise<void> {
  if (typeof window === 'undefined' || !navigator.onLine || reloadingForSw || checkingVersion) {
    return;
  }
  const now = Date.now();
  if (!force && now - lastVersionCheckAt < MIN_VERSION_CHECK_INTERVAL_MS) {
    return;
  }
  lastVersionCheckAt = now;
  checkingVersion = true;

  try {
    const serverBuildId = await fetchServerBuildId();
    if (
      !serverBuildId ||
      typeof __APP_BUILD_ID__ === 'undefined' ||
      serverBuildId === __APP_BUILD_ID__
    ) {
      return;
    }

    const guard = readReloadGuard();
    const withinCooldown = Boolean(guard && guard.buildId === serverBuildId && now - guard.at < 60_000);
    if (withinCooldown && guard && guard.count >= 2) {
      return;
    }

    if (swRegistration) {
      await swRegistration.update().catch(() => {});
      const handledBySw = await waitForSwControllerChange(swRegistration, 3500);
      if (handledBySw || reloadingForSw) return;
    }

    const nextCount = withinCooldown && guard ? guard.count + 1 : 1;
    safeSessionSet(
      RELOAD_GUARD_KEY,
      JSON.stringify({ buildId: serverBuildId, at: Date.now(), count: nextCount })
    );

    if (nextCount >= 2) {
      await clearStaticAssetCaches();
    }

    triggerCleanReload();
  } finally {
    checkingVersion = false;
  }
}

if (typeof window !== 'undefined') {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    if (import.meta.env.DEV) {
      // Unregister any stale dev service worker so dev preview always loads cleanly
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          registrations.forEach((reg) => {
            const scriptUrl =
              reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
            if (scriptUrl.includes('dev-sw.js') || scriptUrl.includes('sw.js')) {
              void reg.unregister().catch(() => {});
            }
          });
        })
        .catch(() => {});
    } else {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController) {
          hadController = true;
          void fetchServerBuildId().then((serverBuildId) => {
            if (
              serverBuildId &&
              typeof __APP_BUILD_ID__ !== 'undefined' &&
              serverBuildId !== __APP_BUILD_ID__
            ) {
              triggerCleanReload();
            }
          });
          return;
        }
        triggerCleanReload();
      });

      try {
        const updateSW = registerSW({
          immediate: true,
          onNeedRefresh() {
            void updateSW(true).catch(() => triggerCleanReload());
          },
          onRegisteredSW(_swUrl, registration) {
            swRegistration = registration;
            if (!registration) return;
            registration.update().catch(() => {});
          },
          onRegisterError(err) {
            console.warn('Service worker registration skipped:', err);
          },
        });
      } catch (err) {
        console.warn('Service worker setup skipped:', err);
      }
    }
  }

  const runUpdateSweep = (force = false) => {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    if (swRegistration && !import.meta.env.DEV) {
      swRegistration.update().catch(() => {});
    }
    void checkLatestBuildVersion(force);
  };

  window.setTimeout(() => runUpdateSweep(true), 4000);
  window.setInterval(() => runUpdateSweep(false), VERSION_POLL_INTERVAL_MS);
  window.addEventListener('online', () => runUpdateSweep(true));
  window.addEventListener('focus', () => runUpdateSweep(false));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      runUpdateSweep(false);
    }
  });

  // Recover cleanly if a stale cached chunk fails to load after deployment
  window.addEventListener('vite:preloadError', () => {
    const lastRetry = Number(safeSessionGet(PRELOAD_RETRY_KEY) || '0');
    const now = Date.now();
    if (!Number.isFinite(lastRetry) || now - lastRetry > 30_000) {
      safeSessionSet(PRELOAD_RETRY_KEY, String(now));
      void clearStaticAssetCaches().finally(() => {
        triggerCleanReload();
      });
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ToastProvider>
      <App />
    </ToastProvider>
  </ErrorBoundary>
);
