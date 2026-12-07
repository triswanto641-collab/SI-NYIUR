import {
  createCorsPreflightResponse,
  handleGenerateModulRequest,
  handleHealthRequest,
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
      return jsonResponse({ error: 'Endpoint API tidak ditemukan.' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
