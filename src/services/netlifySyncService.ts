import { doc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { resilientSetDoc, resilientUpdateDoc } from './resilientFirestore';
import {
  CLOUDFLARE_DASHBOARD_URL,
  DEFAULT_APP_CONFIG,
  SCHOOL_ID,
  SI_NYIUR_WEB_URL,
  type AppConfig,
} from '../types';

import { formatAppErrorMessage } from '../utils/errorFormatter';

export interface NetlifySyncResult {
  syncedToFirestore: boolean;
  webhookTriggered: boolean;
  projectUrl: string;
  siNyiurWebUrl: string;
  syncedAtIso: string;
  errorMessage?: string;
}

export function isValidHttpsUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^https:\/\/[^\s]{1,292}$/.test(trimmed);
}

export function isValidCloudflareWebhookUrl(url: string): boolean {
  return isValidHttpsUrl(url);
}

export const isValidNetlifyBuildHookUrl = isValidCloudflareWebhookUrl;
export const isValidNetlifyProjectUrl = isValidHttpsUrl;

/**
 * Triggers a Cloudflare Deploy Hook / Worker Webhook if configured by the Admin.
 * Falls back to no-cors when browser blocks preflight response headers so the POST still executes.
 */
export async function triggerNetlifyWebhook(params: {
  buildHookUrl: string;
  eventSummary: string;
  projectUrl: string;
  siNyiurWebUrl?: string;
}): Promise<boolean> {
  const hook = params.buildHookUrl.trim();
  if (!isValidCloudflareWebhookUrl(hook)) return false;

  const payload = JSON.stringify({
    trigger_title: `SI-NYIUR: ${params.eventSummary.slice(0, 100)}`,
    cloudflare_dashboard_url: params.projectUrl || CLOUDFLARE_DASHBOARD_URL,
    si_nyiur_web_url: params.siNyiurWebUrl || SI_NYIUR_WEB_URL,
  });

  try {
    const res = await fetch(hook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });
    return res.ok || res.type === 'opaque';
  } catch {
    try {
      await fetch(hook, {
        method: 'POST',
        mode: 'no-cors',
        body: payload,
      });
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Keeps Cloudflare & the dedicated SI-NYIUR web deployment connected by:
 * 1) Recording the menu/config update version + event in shared Cloud Firestore (`app_config/main`)
 *    so the connected SI-NYIUR app updates live via real-time `onSnapshot`.
 * 2) Triggering the configured Cloudflare Deploy Hook / Worker webhook when enabled.
 */
export async function syncMenuChangeToNetlify(params: {
  config: AppConfig;
  hasExistingAppConfig: boolean;
  eventSummary: string;
  uid: string;
  bumpReloadToken?: boolean;
}): Promise<NetlifySyncResult> {
  const { config, hasExistingAppConfig, eventSummary, uid, bumpReloadToken = false } = params;
  const rawProjectUrl = (config.netlifyProjectUrl || '').trim();
  const projectUrl =
    isValidHttpsUrl(rawProjectUrl) && !rawProjectUrl.includes('netlify.com')
      ? rawProjectUrl
      : CLOUDFLARE_DASHBOARD_URL;
  const rawSiNyiurUrl = (config.siNyiurWebUrl || '').trim();
  const siNyiurWebUrl = isValidHttpsUrl(rawSiNyiurUrl) ? rawSiNyiurUrl : SI_NYIUR_WEB_URL;
  const buildHookUrl = isValidCloudflareWebhookUrl(config.netlifyBuildHookUrl)
    ? config.netlifyBuildHookUrl.trim()
    : '';
  const syncedAtIso = new Date().toISOString();
  const safeEvent = eventSummary.trim().slice(0, 120) || 'Perubahan menu aplikasi';

  let webhookTriggered = false;
  if (config.autoSyncNetlify && buildHookUrl) {
    webhookTriggered = await triggerNetlifyWebhook({
      buildHookUrl,
      eventSummary: safeEvent,
      projectUrl,
      siNyiurWebUrl,
    });
  }

  const nextVersion = Math.min(1000000, Math.max(1, Math.floor((config.configVersion || 0) + 1)));
  const nextReloadToken = bumpReloadToken
    ? Math.min(10000000000000, Date.now())
    : Math.max(0, Math.min(10000000000000, Math.floor(config.forceReloadToken || 0)));

  const ref = doc(db, 'app_config', 'main');
  const payload = {
    schoolId: SCHOOL_ID,
    appName: (config.appName || DEFAULT_APP_CONFIG.appName).trim().slice(0, 80),
    homeLabel: (config.homeLabel || DEFAULT_APP_CONFIG.homeLabel).trim().slice(0, 50),
    settingsLabel: (config.settingsLabel || DEFAULT_APP_CONFIG.settingsLabel).trim().slice(0, 60),
    rombelLabel: (config.rombelLabel || DEFAULT_APP_CONFIG.rombelLabel).trim().slice(0, 50),
    dailyLabel: (config.dailyLabel || DEFAULT_APP_CONFIG.dailyLabel).trim().slice(0, 50),
    recapLabel: (config.recapLabel || DEFAULT_APP_CONFIG.recapLabel).trim().slice(0, 50),
    studentsLabel: (config.studentsLabel || DEFAULT_APP_CONFIG.studentsLabel).trim().slice(0, 50),
    showVisiMisi: Boolean(config.showVisiMisi),
    showDeveloperBanner: Boolean(config.showDeveloperBanner),
    showLiveClock: Boolean(config.showLiveClock),
    announcementText: (config.announcementText || '').trim().slice(0, 300),
    configVersion: nextVersion,
    forceReloadToken: nextReloadToken,
    netlifyProjectUrl: projectUrl.slice(0, 300),
    siNyiurWebUrl: siNyiurWebUrl.slice(0, 300),
    netlifyBuildHookUrl: buildHookUrl.slice(0, 300),
    autoSyncNetlify: Boolean(config.autoSyncNetlify),
    lastNetlifySyncAt: syncedAtIso.slice(0, 40),
    lastNetlifySyncEvent: safeEvent,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (hasExistingAppConfig) {
      try {
        await resilientUpdateDoc(ref, payload);
      } catch (updateErr) {
        const msg = updateErr instanceof Error ? updateErr.message.toLowerCase() : String(updateErr).toLowerCase();
        if (msg.includes('not-found') || msg.includes('no document to update')) {
          await resilientSetDoc(ref, payload);
        } else {
          throw updateErr;
        }
      }
    } else {
      await resilientSetDoc(ref, payload);
    }
    return {
      syncedToFirestore: true,
      webhookTriggered,
      projectUrl,
      siNyiurWebUrl,
      syncedAtIso,
    };
  } catch (err) {
    console.warn('Sinkronisasi app_config Cloudflare & SI-NYIUR tertunda:', err);
    return {
      syncedToFirestore: false,
      webhookTriggered,
      projectUrl,
      siNyiurWebUrl,
      syncedAtIso,
      errorMessage: formatAppErrorMessage(err, 'Gagal menyinkronkan konfigurasi ke Cloud Firestore.'),
    };
  }
}
