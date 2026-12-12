import { DurableObject } from 'cloudflare:workers';
import {
  createCorsPreflightResponse,
  handleCatatanWaliKelasBatchRequest,
  handleCatatanWaliKelasRequest,
  handleGenerateModulRequest,
  handleHealthRequest,
  handleKisiSoalGenerateRequest,
  handleKokurikulerBatchNarrativeRequest,
  handleKokurikulerNarrativeRequest,
  handleModulAssistRequest,
  jsonResponse,
  type CfGeminiEnv,
} from './shared/cloudflareGemini';

type ExitRegionHint = 'wnam' | 'enam' | 'oc';

interface WorkerAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface GeminiExitProxyStub {
  fetch(request: Request): Promise<Response>;
}

interface GeminiExitProxyNamespace {
  idFromName(name: string): unknown;
  get(
    id: unknown,
    options?: { locationHint?: ExitRegionHint }
  ): GeminiExitProxyStub;
}

interface WorkerEnv extends CfGeminiEnv {
  ASSETS: WorkerAssetsBinding;
  GEMINI_EXIT_PROXY?: GeminiExitProxyNamespace;
}

const EXIT_REGION_HINTS: readonly ExitRegionHint[] = ['wnam', 'enam', 'oc'];
const EXIT_SHARD_COUNT = 4;

const AI_PROXY_PATHS = new Set<string>([
  '/api/generate-modul',
  '/api/modul-assist',
  '/api/kokurikuler-narrative',
  '/api/kokurikuler-narrative-batch',
  '/api/catatan-wali-kelas',
  '/api/catatan-wali-kelas-batch',
  '/api/kisisoal-generate',
]);

async function routeApiRequest(
  pathname: string,
  request: Request,
  env: WorkerEnv
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return createCorsPreflightResponse();
  }
  if (pathname === '/api/health') {
    return handleHealthRequest(env);
  }
  if (pathname === '/api/generate-modul') {
    return handleGenerateModulRequest(request, env);
  }
  if (pathname === '/api/modul-assist') {
    return handleModulAssistRequest(request, env);
  }
  if (pathname === '/api/kokurikuler-narrative') {
    return handleKokurikulerNarrativeRequest(request, env);
  }
  if (pathname === '/api/kokurikuler-narrative-batch') {
    return handleKokurikulerBatchNarrativeRequest(request, env);
  }
  if (pathname === '/api/catatan-wali-kelas') {
    return handleCatatanWaliKelasRequest(request, env);
  }
  if (pathname === '/api/catatan-wali-kelas-batch') {
    return handleCatatanWaliKelasBatchRequest(request, env);
  }
  if (pathname === '/api/kisisoal-generate') {
    return handleKisiSoalGenerateRequest(request, env);
  }
  return jsonResponse({ error: 'Endpoint API tidak ditemukan.' }, 404);
}

async function isLocationUnsupportedResponse(response: Response): Promise<boolean> {
  if (response.status !== 403) return false;
  try {
    const data = (await response.clone().json()) as {
      errorCode?: string;
      error?: string;
    };
    if (data.errorCode === 'GEMINI_LOCATION_UNSUPPORTED') return true;
    const msg = typeof data.error === 'string' ? data.error.toLowerCase() : '';
    return msg.includes('lokasi server') || msg.includes('location is not supported');
  } catch {
    return false;
  }
}

async function forwardThroughRegionalExitProxy(
  pathname: string,
  request: Request,
  env: WorkerEnv
): Promise<Response> {
  const proxyNs = env.GEMINI_EXIT_PROXY;
  if (!proxyNs) {
    return routeApiRequest(pathname, request, env);
  }

  const rawBody =
    request.method === 'GET' || request.method === 'HEAD'
      ? undefined
      : await request.arrayBuffer();

  const shardIndex = Math.floor(Math.random() * EXIT_SHARD_COUNT);
  let lastResponse: Response | null = null;

  for (const regionHint of EXIT_REGION_HINTS) {
    try {
      const objectId = proxyNs.idFromName(
        `gemini-exit-${regionHint}-s${shardIndex}-v1`
      );
      const stub = proxyNs.get(objectId, { locationHint: regionHint });
      const forwardedRequest = new Request(request.url, {
        method: request.method,
        headers: request.headers,
        body: rawBody ? rawBody.slice(0) : undefined,
      });

      const response = await stub.fetch(forwardedRequest);
      if (await isLocationUnsupportedResponse(response)) {
        lastResponse = response;
        continue;
      }
      return response;
    } catch {
      // Try next regional exit shard
    }
  }

  if (lastResponse) {
    return lastResponse;
  }

  // Final fallback: direct execution if Durable Object invocation failed
  const directRequest = new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: rawBody ? rawBody.slice(0) : undefined,
  });
  return routeApiRequest(pathname, directRequest, env);
}

export class GeminiExitProxy extends DurableObject<WorkerEnv> {
  constructor(ctx: unknown, env: WorkerEnv) {
    super(ctx as never, env);
  }

  async fetch(request: Request): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    return routeApiRequest(pathname, request, this.env);
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS') {
        return createCorsPreflightResponse();
      }
      if (AI_PROXY_PATHS.has(pathname) && request.method === 'POST') {
        return forwardThroughRegionalExitProxy(pathname, request, env);
      }
      return routeApiRequest(pathname, request, env);
    }

    if (pathname === '/version.json') {
      const assetResponse = await env.ASSETS.fetch(request);
      if (assetResponse.ok) {
        const headers = new Headers(assetResponse.headers);
        headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        headers.set('Pragma', 'no-cache');
        headers.set('Expires', '0');
        return new Response(assetResponse.body, {
          status: assetResponse.status,
          statusText: assetResponse.statusText,
          headers,
        });
      }
      return assetResponse;
    }

    return env.ASSETS.fetch(request);
  },
};
