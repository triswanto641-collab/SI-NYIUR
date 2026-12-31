import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { SplashScreen } from './components/SplashScreen.tsx';
import { ToastProvider } from './components/Toast.tsx';
import {
  canTriggerBuildRefresh,
  canTriggerChunkRetry,
  isAutoRefreshInProgress,
  performHardAutoRefresh,
  stripAutoRefreshQueryParam,
} from './utils/autoRefresh.ts';
import './index.css';

const MIN_VERSION_CHECK_INTERVAL_MS = 60_000;
const VERSION_POLL_INTERVAL_MS = 5 * 60_000;

stripAutoRefreshQueryParam();

let swRegistration: ServiceWorkerRegistration | undefined;
let checkingVersion = false;
let lastVersionCheckAt = 0;
let hadController =
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    ? Boolean(navigator.serviceWorker.controller)
    : false;

function waitForSwControllerChange(reg: ServiceWorkerRegistration, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (isAutoRefreshInProgress()) {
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

    const timer = window.setTimeout(() => finish(isAutoRefreshInProgress()), timeoutMs);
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

async function checkLatestBuildVersion(force = false, delayMs = 1200): Promise<void> {
  if (
    typeof window === 'undefined' ||
    !navigator.onLine ||
    isAutoRefreshInProgress() ||
    checkingVersion
  ) {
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

    if (!canTriggerBuildRefresh(serverBuildId)) {
      return;
    }

    if (swRegistration && !import.meta.env.DEV) {
      await swRegistration.update().catch(() => {});
      const handledBySw = await waitForSwControllerChange(swRegistration, 2500);
      if (handledBySw || isAutoRefreshInProgress()) return;
    }

    await performHardAutoRefresh({
      buildId: serverBuildId,
      message: 'Pembaruan aplikasi terdeteksi. Menyegarkan halaman otomatis...',
      delayMs,
      unregisterSw: true,
    });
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
              void performHardAutoRefresh({
                buildId: serverBuildId,
                message: 'Pembaruan aplikasi terdeteksi. Menyegarkan halaman otomatis...',
                delayMs: 800,
                unregisterSw: true,
              });
            }
          });
          return;
        }
        void performHardAutoRefresh({
          message: 'Versi terbaru diterapkan. Menyegarkan halaman otomatis...',
          delayMs: 1000,
          unregisterSw: false,
        });
      });

      try {
        const updateSW = registerSW({
          immediate: true,
          onNeedRefresh() {
            void updateSW(true).catch(() =>
              performHardAutoRefresh({
                message: 'Pembaruan aplikasi terdeteksi. Menyegarkan halaman otomatis...',
                delayMs: 1000,
                unregisterSw: true,
              })
            );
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

  const runUpdateSweep = (force = false, delayMs = 1200) => {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    if (swRegistration && !import.meta.env.DEV) {
      swRegistration.update().catch(() => {});
    }
    void checkLatestBuildVersion(force, delayMs);
  };

  window.setTimeout(() => runUpdateSweep(true, 0), 1200);
  window.setInterval(() => runUpdateSweep(false, 1200), VERSION_POLL_INTERVAL_MS);
  window.addEventListener('online', () => runUpdateSweep(true, 0));
  window.addEventListener('focus', () => runUpdateSweep(false, 800));
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      runUpdateSweep(true, 0);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      runUpdateSweep(false, 800);
    }
  });

  // Recover cleanly if a stale cached JS/CSS chunk fails to load after deployment
  window.addEventListener('vite:preloadError', () => {
    if (canTriggerChunkRetry()) {
      void performHardAutoRefresh({ delayMs: 0, unregisterSw: true });
    }
  });

  window.addEventListener(
    'error',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLScriptElement || target instanceof HTMLLinkElement)) return;
      const assetUrl =
        target instanceof HTMLScriptElement ? target.src : target.rel === 'stylesheet' ? target.href : '';
      if (!assetUrl) return;
      try {
        const parsed = new URL(assetUrl, window.location.origin);
        if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/assets/')) {
          if (canTriggerChunkRetry()) {
            void performHardAutoRefresh({ delayMs: 0, unregisterSw: true });
          }
        }
      } catch {
        // Ignore malformed URLs
      }
    },
    true
  );
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ToastProvider>
      <SplashScreen />
      <App />
    </ToastProvider>
  </ErrorBoundary>
);
