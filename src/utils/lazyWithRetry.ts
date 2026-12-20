import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { canTriggerChunkRetry, performHardAutoRefresh } from './autoRefresh';

export function isDynamicImportError(error: unknown): boolean {
  const raw =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
      ? error
      : '';
  const lower = raw.toLowerCase();
  return (
    lower.includes('failed to fetch dynamically imported module') ||
    lower.includes('error loading dynamically imported module') ||
    lower.includes('importing a module script failed') ||
    lower.includes('chunkloaderror') ||
    lower.includes('loading chunk')
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function importWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  retriesLeft: number,
  waitMs: number
): Promise<{ default: T }> {
  try {
    return await importer();
  } catch (error) {
    if (!isDynamicImportError(error)) {
      throw error;
    }

    if (retriesLeft > 0) {
      await delay(waitMs);
      return importWithRetry(importer, retriesLeft - 1, Math.round(waitMs * 2));
    }

    if (typeof window !== 'undefined' && canTriggerChunkRetry()) {
      void performHardAutoRefresh({ delayMs: 0, unregisterSw: true });
      return new Promise<{ default: T }>(() => {
        // Keep Suspense fallback visible while the page refreshes to load the latest module.
      });
    }

    throw error;
  }
}

export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(() => importWithRetry(importer, 2, 400));
}
