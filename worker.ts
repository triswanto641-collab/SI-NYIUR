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

interface WorkerAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv extends CfGeminiEnv {
  ASSETS: WorkerAssetsBinding;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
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
