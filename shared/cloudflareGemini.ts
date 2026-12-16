import {
  buildAssistPrompt,
  buildCatatanWaliKelasBatchPrompt,
  buildCatatanWaliKelasPrompt,
  buildKokurikulerBatchNarrativePrompt,
  buildKokurikulerNarrativePrompt,
  buildKisiSoalPrompt,
  buildModulPrompt,
  sanitizeAssistOutput,
  sanitizeCatatanWaliKelasBatchOutput,
  sanitizeCatatanWaliKelasOutput,
  sanitizeKokurikulerBatchOutput,
  sanitizeKokurikulerNarrativeOutput,
  sanitizeKisiSoalOutput,
  sanitizeModulMarkdown,
  type CatatanWaliKelasBatchRequestBody,
  type CatatanWaliKelasRequestBody,
  type KisiSoalGenerateRequestBody,
  type KokurikulerBatchNarrativeRequestBody,
  type KokurikulerNarrativeRequestBody,
  type ModulAssistRequestBody,
  type ModulRequestBody,
} from '../src/utils/modulPrompts';

export interface CfGeminiEnv {
  GEMINI_API_KEY?: string;
  GEMINI_API_BASE_URL?: string;
}

const DEFAULT_GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com';

function resolveGeminiBaseUrl(env: CfGeminiEnv): string {
  const raw = env.GEMINI_API_BASE_URL?.trim();
  if (!raw) return DEFAULT_GEMINI_API_BASE_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
    }
  } catch {
    // Fallback to official Gemini endpoint
  }
  return DEFAULT_GEMINI_API_BASE_URL;
}

const MODUL_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const MODUL_FALLBACK_MODEL = 'gemini-4-hydrogen';
const ASSIST_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const ASSIST_FALLBACK_MODEL = 'gemini-4-hydrogen';
const KOKURIKULER_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const KOKURIKULER_FALLBACK_MODEL = 'gemini-4-hydrogen';
const CATATAN_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const CATATAN_FALLBACK_MODEL = 'gemini-4-hydrogen';
const KISISOAL_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const KISISOAL_FALLBACK_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const PRIMARY_COOLDOWN_MS = 15 * 60 * 1000;
const SHORT_TASK_TIMEOUT_MS = 22000;
const BATCH_TASK_TIMEOUT_MS = 34000;

let modulPrimaryCooldownUntilMs = 0;
let assistPrimaryCooldownUntilMs = 0;
let kokurikulerPrimaryCooldownUntilMs = 0;
let catatanPrimaryCooldownUntilMs = 0;
let kisisoalPrimaryCooldownUntilMs = 0;

function getThinkingLevelForModel(model: string): 'MINIMAL' | 'LOW' {
  return model === 'gemini-3.5-flash-lite' ? 'MINIMAL' : 'LOW';
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
};

export function createCorsPreflightResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export function jsonResponse(
  payload: Record<string, unknown>,
  status = 200
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

class GeminiUpstreamError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

function isInvalidApiKeyError(err: unknown): boolean {
  const status = err instanceof GeminiUpstreamError ? err.statusCode : 0;
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  return (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('api key expired') ||
    lower.includes('permission_denied')
  );
}

function isTransientRetryableCfError(err: unknown): boolean {
  const status = err instanceof GeminiUpstreamError ? err.statusCode : 0;
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  return (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand') ||
    lower.includes('timeout') ||
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('connection') ||
    lower.includes('socket') ||
    lower.includes('reset') ||
    lower.includes('upstream_invalid_json') ||
    lower.includes('internal error')
  );
}

function isUnsupportedLocationError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  return (
    lower.includes('location is not supported') ||
    lower.includes('user location') ||
    (lower.includes('failed_precondition') && lower.includes('location'))
  );
}

function shouldFallbackToLite(err: unknown): boolean {
  if (isInvalidApiKeyError(err) || isUnsupportedLocationError(err)) {
    return false;
  }
  const status = err instanceof GeminiUpstreamError ? err.statusCode : 0;
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  return (
    status === 400 ||
    status === 404 ||
    status === 429 ||
    isTransientRetryableCfError(err) ||
    lower.includes('not_found') ||
    lower.includes('404') ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('abort')
  );
}

async function runCfWithBackoffRetry<T>(
  taskFn: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 450
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await taskFn();
    } catch (err) {
      lastErr = err;
      const shouldRetry =
        attempt < maxAttempts - 1 && isTransientRetryableCfError(err);
      if (!shouldRetry) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 180);
      const delay = baseDelayMs * Math.pow(2, attempt) + jitter;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastErr;
}

function formatCfGeminiError(err: unknown): {
  message: string;
  statusCode: number;
  errorCode?: string;
} {
  const status = err instanceof GeminiUpstreamError ? err.statusCode : 0;
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (isInvalidApiKeyError(err)) {
    return {
      message:
        'Kunci API Gemini tidak valid, kedaluwarsa, atau belum memiliki izin. Periksa GEMINI_API_KEY pada menu Variables & Secrets Cloudflare.',
      statusCode: 403,
      errorCode: 'GEMINI_API_KEY_INVALID',
    };
  }
  if (isUnsupportedLocationError(err)) {
    return {
      message:
        'Layanan Gemini API belum didukung dari lokasi server saat ini. Periksa region atau pengaturan API Gemini.',
      statusCode: 403,
      errorCode: 'GEMINI_LOCATION_UNSUPPORTED',
    };
  }
  if (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  ) {
    return {
      message:
        'Kuota layanan AI sedang penuh sementara. Silakan tunggu beberapa saat lalu coba kembali.',
      statusCode: 429,
    };
  }
  if (
    status === 503 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand')
  ) {
    return {
      message:
        'Server Gemini AI sedang mengalami permintaan tinggi. Silakan coba beberapa saat lagi.',
      statusCode: 503,
    };
  }
  if (status === 404 || lower.includes('404') || lower.includes('not_found')) {
    return {
      message: 'Model AI yang diminta sedang tidak tersedia. Silakan coba kembali.',
      statusCode: 404,
    };
  }
  if (
    status === 504 ||
    lower.includes('timeout') ||
    lower.includes('abort')
  ) {
    return {
      message:
        'Waktu tunggu respons server Gemini AI habis. Silakan coba kembali.',
      statusCode: 504,
    };
  }
  return {
    message:
      'Terjadi kendala saat menyusun konten dengan Gemini AI. Silakan periksa koneksi dan coba kembali.',
    statusCode: 502,
  };
}

function extractTextFromCandidatePayload(jsonStr: string): string {
  try {
    const parsed = JSON.parse(jsonStr) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };
    const parts = parsed.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) return '';
    return parts
      .map((p) => (typeof p.text === 'string' ? p.text : ''))
      .join('');
  } catch {
    return '';
  }
}

async function generateSingleText(
  apiKey: string,
  model: string,
  systemInstruction: string,
  userPrompt: string,
  thinkingLevel: 'MINIMAL' | 'LOW',
  timeoutMs?: number,
  jsonSchema?: Record<string, unknown>,
  apiBaseUrl = DEFAULT_GEMINI_API_BASE_URL
): Promise<string> {
  const endpoint = `${apiBaseUrl}/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const controller = new AbortController();
  let timedOut = false;
  const timer =
    timeoutMs && timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : undefined;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
      },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          ...(jsonSchema
            ? {
                responseMimeType: 'application/json',
                responseSchema: jsonSchema,
              }
            : {}),
          thinkingConfig: {
            thinkingLevel,
          },
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new GeminiUpstreamError(res.status, errText || `HTTP ${res.status}`);
    }

    const rawBody = await res.text().catch(() => '');
    let data: {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    try {
      data = JSON.parse(rawBody) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
    } catch {
      throw new GeminiUpstreamError(502, 'upstream_invalid_json');
    }
    const parts = data.candidates?.[0]?.content?.parts;
    return Array.isArray(parts)
      ? parts.map((p) => (typeof p.text === 'string' ? p.text : '')).join('')
      : '';
  } catch (err) {
    if (timedOut) {
      throw new GeminiUpstreamError(504, 'primary_first_chunk_timeout');
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function streamModelSse(
  apiKey: string,
  model: string,
  systemInstruction: string,
  userPrompt: string,
  thinkingLevel: 'MINIMAL' | 'LOW',
  onChunk: (text: string) => void,
  firstChunkTimeoutMs?: number,
  apiBaseUrl = DEFAULT_GEMINI_API_BASE_URL
): Promise<string> {
  const endpoint = `${apiBaseUrl}/v1beta/models/${encodeURIComponent(
    model
  )}:streamGenerateContent?alt=sse`;

  const controller = new AbortController();
  let timedOut = false;
  let receivedFirstChunk = false;
  const timer =
    firstChunkTimeoutMs && firstChunkTimeoutMs > 0
      ? setTimeout(() => {
          if (!receivedFirstChunk) {
            timedOut = true;
            controller.abort();
          }
        }, firstChunkTimeoutMs)
      : undefined;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
      },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          thinkingConfig: {
            thinkingLevel,
          },
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new GeminiUpstreamError(res.status, errText || `HTTP ${res.status}`);
    }

    if (!res.body) {
      const single = await generateSingleText(
        apiKey,
        model,
        systemInstruction,
        userPrompt,
        thinkingLevel,
        undefined,
        undefined,
        apiBaseUrl
      );
      if (single) {
        receivedFirstChunk = true;
        if (timer) clearTimeout(timer);
        onChunk(single);
      }
      return single;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let total = '';

    const consumeBlock = (block: string) => {
      const lines = block.split('\n');
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        const chunkText = extractTextFromCandidatePayload(payload);
        if (chunkText) {
          if (!receivedFirstChunk) {
            receivedFirstChunk = true;
            if (timer) clearTimeout(timer);
          }
          total += chunkText;
          onChunk(chunkText);
        }
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        consumeBlock(block);
      }
    }

    const rest = decoder.decode();
    if (rest) buffer += rest;
    if (buffer.trim()) consumeBlock(buffer);

    return total;
  } catch (err) {
    if (timedOut) {
      throw new GeminiUpstreamError(504, 'primary_first_chunk_timeout');
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function handleHealthRequest(env: CfGeminiEnv): Response {
  return jsonResponse({
    ok: true,
    status: 'ready',
    runtime: 'cloudflare',
    hasGeminiKey: Boolean(env.GEMINI_API_KEY?.trim()),
    hasCustomBaseUrl: Boolean(env.GEMINI_API_BASE_URL?.trim()),
    modulModel: MODUL_PRIMARY_MODEL,
    modulFallbackModel: MODUL_FALLBACK_MODEL,
    assistModel: ASSIST_PRIMARY_MODEL,
    kokurikulerModel: KOKURIKULER_PRIMARY_MODEL,
    catatanModel: CATATAN_PRIMARY_MODEL,
    fallbackModel: FALLBACK_MODEL,
  });
}

export async function handleGenerateModulRequest(
  request: Request,
  env: CfGeminiEnv
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return createCorsPreflightResponse();
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Metode harus POST.' }, 405);
  }

  let body: ModulRequestBody;
  try {
    body = (await request.json()) as ModulRequestBody;
  } catch {
    return jsonResponse({ error: 'Format data JSON tidak valid.' }, 400);
  }

  if (
    !body.namaPenyusun?.trim() ||
    !body.namaSekolah?.trim() ||
    !body.mataPelajaran?.trim() ||
    !body.topikMateri?.trim() ||
    !body.alokasiWaktu?.trim()
  ) {
    return jsonResponse(
      {
        error:
          'Lengkapi Nama Guru, Nama Sekolah, Mata Pelajaran, Topik Materi, dan Alokasi Waktu terlebih dahulu.',
      },
      400
    );
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'Konfigurasi GEMINI_API_KEY di Cloudflare belum tersedia. Tambahkan secret GEMINI_API_KEY di Cloudflare Dashboard > Settings > Variables and Secrets.',
      },
      500
    );
  }

  const apiBaseUrl = resolveGeminiBaseUrl(env);
  const { systemInstruction, userPrompt } = buildModulPrompt(body);
  const useStreaming = body.stream !== false;

  if (!useStreaming) {
    try {
      let markdown = '';
      if (Date.now() < modulPrimaryCooldownUntilMs) {
        markdown = await generateSingleText(
          apiKey,
          MODUL_FALLBACK_MODEL,
          systemInstruction,
          userPrompt,
          getThinkingLevelForModel(MODUL_FALLBACK_MODEL),
          undefined,
          undefined,
          apiBaseUrl
        );
      } else {
        try {
          markdown = await generateSingleText(
            apiKey,
            MODUL_PRIMARY_MODEL,
            systemInstruction,
            userPrompt,
            getThinkingLevelForModel(MODUL_PRIMARY_MODEL),
            25000,
            undefined,
            apiBaseUrl
          );
        } catch (primaryErr) {
          if (!shouldFallbackToLite(primaryErr)) {
            throw primaryErr;
          }
          modulPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
          markdown = await generateSingleText(
            apiKey,
            MODUL_FALLBACK_MODEL,
            systemInstruction,
            userPrompt,
            getThinkingLevelForModel(MODUL_FALLBACK_MODEL),
            undefined,
            undefined,
            apiBaseUrl
          );
        }
      }

      if (!markdown.trim()) {
        return jsonResponse(
          { error: 'Model tidak menghasilkan teks modul. Silakan coba kembali.' },
          502
        );
      }
      return jsonResponse({ markdown: sanitizeModulMarkdown(markdown) });
    } catch (err) {
      const { message, statusCode, errorCode } = formatCfGeminiError(err);
      return jsonResponse(
        { error: message, ...(errorCode ? { errorCode } : {}) },
        statusCode
      );
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
        );
      };

      let accumulated = '';
      const appendChunk = (text: string) => {
        accumulated += text;
        sendEvent({ type: 'chunk', text });
      };

      try {
        if (Date.now() < modulPrimaryCooldownUntilMs) {
          await streamModelSse(
            apiKey,
            MODUL_FALLBACK_MODEL,
            systemInstruction,
            userPrompt,
            getThinkingLevelForModel(MODUL_FALLBACK_MODEL),
            appendChunk,
            undefined,
            apiBaseUrl
          );
        } else {
          try {
            await streamModelSse(
              apiKey,
              MODUL_PRIMARY_MODEL,
              systemInstruction,
              userPrompt,
              getThinkingLevelForModel(MODUL_PRIMARY_MODEL),
              appendChunk,
              25000,
              apiBaseUrl
            );
          } catch (primaryErr) {
            if (!shouldFallbackToLite(primaryErr)) {
              throw primaryErr;
            }
            modulPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
            const isContinuation = accumulated.length >= 600;
            if (!isContinuation && accumulated.length > 0) {
              accumulated = '';
              sendEvent({ type: 'reset' });
            }
            const promptForFallback = isContinuation
              ? `${userPrompt}\n\n---\nSebagian Modul Ajar berikut sudah tertulis. Lanjutkan TEPAT dari kalimat/baris terakhir di bawah ini hingga Daftar Pustaka selesai tanpa mengulang bagian sebelumnya:\n\n${accumulated.slice(-1800)}`
              : userPrompt;

            await streamModelSse(
              apiKey,
              MODUL_FALLBACK_MODEL,
              systemInstruction,
              promptForFallback,
              getThinkingLevelForModel(MODUL_FALLBACK_MODEL),
              appendChunk,
              undefined,
              apiBaseUrl
            );
          }
        }

        if (!accumulated.trim()) {
          sendEvent({
            type: 'error',
            message: 'Model tidak menghasilkan teks modul. Silakan coba kembali.',
          });
        } else {
          sendEvent({ type: 'done' });
        }
      } catch (err) {
        const { message } = formatCfGeminiError(err);
        sendEvent({ type: 'error', message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}

export async function handleModulAssistRequest(
  request: Request,
  env: CfGeminiEnv
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return createCorsPreflightResponse();
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Metode harus POST.' }, 405);
  }

  let body: ModulAssistRequestBody;
  try {
    body = (await request.json()) as ModulAssistRequestBody;
  } catch {
    return jsonResponse({ error: 'Format data JSON tidak valid.' }, 400);
  }

  const promptData = buildAssistPrompt(body);
  if (promptData.error) {
    return jsonResponse({ error: promptData.error }, 400);
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'Konfigurasi GEMINI_API_KEY di Cloudflare belum tersedia. Tambahkan secret GEMINI_API_KEY di Cloudflare Dashboard > Settings > Variables and Secrets.',
      },
      500
    );
  }

  const apiBaseUrl = resolveGeminiBaseUrl(env);

  try {
    let rawText = '';
    let modelUsed = ASSIST_PRIMARY_MODEL;

    if (Date.now() < assistPrimaryCooldownUntilMs) {
      modelUsed = ASSIST_FALLBACK_MODEL;
      rawText = await runCfWithBackoffRetry(() =>
        generateSingleText(
          apiKey,
          ASSIST_FALLBACK_MODEL,
          promptData.systemInstruction,
          promptData.userPrompt,
          getThinkingLevelForModel(ASSIST_FALLBACK_MODEL),
          SHORT_TASK_TIMEOUT_MS,
          undefined,
          apiBaseUrl
        )
      );
    } else {
      try {
        rawText = await runCfWithBackoffRetry(
          () =>
            generateSingleText(
              apiKey,
              ASSIST_PRIMARY_MODEL,
              promptData.systemInstruction,
              promptData.userPrompt,
              getThinkingLevelForModel(ASSIST_PRIMARY_MODEL),
              SHORT_TASK_TIMEOUT_MS,
              undefined,
              apiBaseUrl
            ),
          2
        );
      } catch (primaryErr) {
        if (!shouldFallbackToLite(primaryErr)) {
          throw primaryErr;
        }
        assistPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
        modelUsed = ASSIST_FALLBACK_MODEL;
        rawText = await runCfWithBackoffRetry(() =>
          generateSingleText(
            apiKey,
            ASSIST_FALLBACK_MODEL,
            promptData.systemInstruction,
            promptData.userPrompt,
            getThinkingLevelForModel(ASSIST_FALLBACK_MODEL),
            SHORT_TASK_TIMEOUT_MS,
            undefined,
            apiBaseUrl
          )
        );
      }
    }

    const cleaned = sanitizeAssistOutput(rawText);
    if (!cleaned) {
      return jsonResponse(
        { error: 'Asisten penulisan tidak menghasilkan teks. Silakan coba lagi.' },
        502
      );
    }

    return jsonResponse({ text: cleaned, modelUsed });
  } catch (err) {
    const { message, statusCode, errorCode } = formatCfGeminiError(err);
    return jsonResponse(
      { error: message, ...(errorCode ? { errorCode } : {}) },
      statusCode
    );
  }
}

export async function handleKokurikulerNarrativeRequest(
  request: Request,
  env: CfGeminiEnv
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return createCorsPreflightResponse();
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Metode harus POST.' }, 405);
  }

  let body: KokurikulerNarrativeRequestBody;
  try {
    body = (await request.json()) as KokurikulerNarrativeRequestBody;
  } catch {
    return jsonResponse({ error: 'Format data JSON tidak valid.' }, 400);
  }

  const promptData = buildKokurikulerNarrativePrompt(body);
  if (promptData.error) {
    return jsonResponse({ error: promptData.error }, 400);
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'Konfigurasi GEMINI_API_KEY di Cloudflare belum tersedia. Tambahkan secret GEMINI_API_KEY di Cloudflare Dashboard > Settings > Variables and Secrets.',
      },
      500
    );
  }

  const apiBaseUrl = resolveGeminiBaseUrl(env);

  try {
    let rawText = '';
    let modelUsed = KOKURIKULER_PRIMARY_MODEL;

    if (Date.now() < kokurikulerPrimaryCooldownUntilMs) {
      modelUsed = KOKURIKULER_FALLBACK_MODEL;
      rawText = await runCfWithBackoffRetry(() =>
        generateSingleText(
          apiKey,
          KOKURIKULER_FALLBACK_MODEL,
          promptData.systemInstruction,
          promptData.userPrompt,
          getThinkingLevelForModel(KOKURIKULER_FALLBACK_MODEL),
          SHORT_TASK_TIMEOUT_MS,
          undefined,
          apiBaseUrl
        )
      );
    } else {
      try {
        rawText = await runCfWithBackoffRetry(
          () =>
            generateSingleText(
              apiKey,
              KOKURIKULER_PRIMARY_MODEL,
              promptData.systemInstruction,
              promptData.userPrompt,
              getThinkingLevelForModel(KOKURIKULER_PRIMARY_MODEL),
              SHORT_TASK_TIMEOUT_MS,
              undefined,
              apiBaseUrl
            ),
          3
        );
      } catch (primaryErr) {
        if (!shouldFallbackToLite(primaryErr)) {
          throw primaryErr;
        }
        kokurikulerPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
        modelUsed = KOKURIKULER_FALLBACK_MODEL;
        rawText = await runCfWithBackoffRetry(() =>
          generateSingleText(
            apiKey,
            KOKURIKULER_FALLBACK_MODEL,
            promptData.systemInstruction,
            promptData.userPrompt,
            getThinkingLevelForModel(KOKURIKULER_FALLBACK_MODEL),
            SHORT_TASK_TIMEOUT_MS,
            undefined,
            apiBaseUrl
          )
        );
      }
    }

    const narrative = sanitizeKokurikulerNarrativeOutput(rawText);
    if (!narrative) {
      return jsonResponse(
        { error: 'Gemini tidak menghasilkan teks narasi kokurikuler. Silakan coba lagi.' },
        502
      );
    }

    return jsonResponse({ narrative, modelUsed });
  } catch (err) {
    const { message, statusCode, errorCode } = formatCfGeminiError(err);
    return jsonResponse(
      { error: message, ...(errorCode ? { errorCode } : {}) },
      statusCode
    );
  }
}

export async function handleKokurikulerBatchNarrativeRequest(
  request: Request,
  env: CfGeminiEnv
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return createCorsPreflightResponse();
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Metode harus POST.' }, 405);
  }

  let body: KokurikulerBatchNarrativeRequestBody;
  try {
    body = (await request.json()) as KokurikulerBatchNarrativeRequestBody;
  } catch {
    return jsonResponse({ error: 'Format data JSON tidak valid.' }, 400);
  }

  const promptData = buildKokurikulerBatchNarrativePrompt(body);
  if (promptData.error) {
    return jsonResponse({ error: promptData.error }, 400);
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'Konfigurasi GEMINI_API_KEY di Cloudflare belum tersedia. Tambahkan secret GEMINI_API_KEY di Cloudflare Dashboard > Settings > Variables and Secrets.',
      },
      500
    );
  }

  const jsonSchema = {
    type: 'ARRAY',
    items: {
      type: 'OBJECT',
      properties: {
        studentId: { type: 'STRING' },
        narrative: { type: 'STRING' },
      },
      required: ['studentId', 'narrative'],
    },
  };

  const apiBaseUrl = resolveGeminiBaseUrl(env);

  try {
    let rawText = '';
    let modelUsed = KOKURIKULER_PRIMARY_MODEL;

    if (Date.now() < kokurikulerPrimaryCooldownUntilMs) {
      modelUsed = KOKURIKULER_FALLBACK_MODEL;
      rawText = await runCfWithBackoffRetry(() =>
        generateSingleText(
          apiKey,
          KOKURIKULER_FALLBACK_MODEL,
          promptData.systemInstruction,
          promptData.userPrompt,
          getThinkingLevelForModel(KOKURIKULER_FALLBACK_MODEL),
          BATCH_TASK_TIMEOUT_MS,
          jsonSchema,
          apiBaseUrl
        )
      );
    } else {
      try {
        rawText = await runCfWithBackoffRetry(
          () =>
            generateSingleText(
              apiKey,
              KOKURIKULER_PRIMARY_MODEL,
              promptData.systemInstruction,
              promptData.userPrompt,
              getThinkingLevelForModel(KOKURIKULER_PRIMARY_MODEL),
              BATCH_TASK_TIMEOUT_MS,
              jsonSchema,
              apiBaseUrl
            ),
          3
        );
      } catch (primaryErr) {
        if (!shouldFallbackToLite(primaryErr)) {
          throw primaryErr;
        }
        kokurikulerPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
        modelUsed = KOKURIKULER_FALLBACK_MODEL;
        rawText = await runCfWithBackoffRetry(() =>
          generateSingleText(
            apiKey,
            KOKURIKULER_FALLBACK_MODEL,
            promptData.systemInstruction,
            promptData.userPrompt,
            getThinkingLevelForModel(KOKURIKULER_FALLBACK_MODEL),
            BATCH_TASK_TIMEOUT_MS,
            jsonSchema,
            apiBaseUrl
          )
        );
      }
    }

    const allowedIds = new Set(promptData.validStudents.map((s) => s.studentId));
    const items = sanitizeKokurikulerBatchOutput(rawText, allowedIds);
    if (items.length === 0) {
      return jsonResponse(
        { error: 'Gemini tidak menghasilkan daftar narasi kokurikuler yang valid. Silakan coba lagi.' },
        502
      );
    }

    return jsonResponse({ items, modelUsed });
  } catch (err) {
    const { message, statusCode, errorCode } = formatCfGeminiError(err);
    return jsonResponse(
      { error: message, ...(errorCode ? { errorCode } : {}) },
      statusCode
    );
  }
}

export async function handleCatatanWaliKelasRequest(
  request: Request,
  env: CfGeminiEnv
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return createCorsPreflightResponse();
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Metode harus POST.' }, 405);
  }

  let body: CatatanWaliKelasRequestBody;
  try {
    body = (await request.json()) as CatatanWaliKelasRequestBody;
  } catch {
    return jsonResponse({ error: 'Format data JSON tidak valid.' }, 400);
  }

  const promptData = buildCatatanWaliKelasPrompt(body);
  if (promptData.error) {
    return jsonResponse({ error: promptData.error }, 400);
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'Konfigurasi GEMINI_API_KEY di Cloudflare belum tersedia. Tambahkan secret GEMINI_API_KEY di Cloudflare Dashboard > Settings > Variables and Secrets.',
      },
      500
    );
  }

  const apiBaseUrl = resolveGeminiBaseUrl(env);

  try {
    let rawText = '';
    let modelUsed = CATATAN_PRIMARY_MODEL;

    if (Date.now() < catatanPrimaryCooldownUntilMs) {
      modelUsed = CATATAN_FALLBACK_MODEL;
      rawText = await runCfWithBackoffRetry(() =>
        generateSingleText(
          apiKey,
          CATATAN_FALLBACK_MODEL,
          promptData.systemInstruction,
          promptData.userPrompt,
          getThinkingLevelForModel(CATATAN_FALLBACK_MODEL),
          SHORT_TASK_TIMEOUT_MS,
          undefined,
          apiBaseUrl
        )
      );
    } else {
      try {
        rawText = await runCfWithBackoffRetry(
          () =>
            generateSingleText(
              apiKey,
              CATATAN_PRIMARY_MODEL,
              promptData.systemInstruction,
              promptData.userPrompt,
              getThinkingLevelForModel(CATATAN_PRIMARY_MODEL),
              SHORT_TASK_TIMEOUT_MS,
              undefined,
              apiBaseUrl
            ),
          3
        );
      } catch (primaryErr) {
        if (!shouldFallbackToLite(primaryErr)) {
          throw primaryErr;
        }
        catatanPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
        modelUsed = CATATAN_FALLBACK_MODEL;
        rawText = await runCfWithBackoffRetry(() =>
          generateSingleText(
            apiKey,
            CATATAN_FALLBACK_MODEL,
            promptData.systemInstruction,
            promptData.userPrompt,
            getThinkingLevelForModel(CATATAN_FALLBACK_MODEL),
            SHORT_TASK_TIMEOUT_MS,
            undefined,
            apiBaseUrl
          )
        );
      }
    }

    const note = sanitizeCatatanWaliKelasOutput(rawText);
    if (!note) {
      return jsonResponse(
        { error: 'Gemini tidak menghasilkan teks Catatan Wali Kelas. Silakan coba kembali.' },
        502
      );
    }

    return jsonResponse({ note, modelUsed });
  } catch (err) {
    const { message, statusCode, errorCode } = formatCfGeminiError(err);
    return jsonResponse(
      { error: message, ...(errorCode ? { errorCode } : {}) },
      statusCode
    );
  }
}

export async function handleCatatanWaliKelasBatchRequest(
  request: Request,
  env: CfGeminiEnv
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return createCorsPreflightResponse();
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Metode harus POST.' }, 405);
  }

  let body: CatatanWaliKelasBatchRequestBody;
  try {
    body = (await request.json()) as CatatanWaliKelasBatchRequestBody;
  } catch {
    return jsonResponse({ error: 'Format data JSON tidak valid.' }, 400);
  }

  const promptData = buildCatatanWaliKelasBatchPrompt(body);
  if (promptData.error) {
    return jsonResponse({ error: promptData.error }, 400);
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'Konfigurasi GEMINI_API_KEY di Cloudflare belum tersedia. Tambahkan secret GEMINI_API_KEY di Cloudflare Dashboard > Settings > Variables and Secrets.',
      },
      500
    );
  }

  const jsonSchema = {
    type: 'ARRAY',
    items: {
      type: 'OBJECT',
      properties: {
        studentId: { type: 'STRING' },
        note: { type: 'STRING' },
      },
      required: ['studentId', 'note'],
    },
  };

  const apiBaseUrl = resolveGeminiBaseUrl(env);

  try {
    let rawText = '';
    let modelUsed = CATATAN_PRIMARY_MODEL;

    if (Date.now() < catatanPrimaryCooldownUntilMs) {
      modelUsed = CATATAN_FALLBACK_MODEL;
      rawText = await runCfWithBackoffRetry(() =>
        generateSingleText(
          apiKey,
          CATATAN_FALLBACK_MODEL,
          promptData.systemInstruction,
          promptData.userPrompt,
          getThinkingLevelForModel(CATATAN_FALLBACK_MODEL),
          BATCH_TASK_TIMEOUT_MS,
          jsonSchema,
          apiBaseUrl
        )
      );
    } else {
      try {
        rawText = await runCfWithBackoffRetry(
          () =>
            generateSingleText(
              apiKey,
              CATATAN_PRIMARY_MODEL,
              promptData.systemInstruction,
              promptData.userPrompt,
              getThinkingLevelForModel(CATATAN_PRIMARY_MODEL),
              BATCH_TASK_TIMEOUT_MS,
              jsonSchema,
              apiBaseUrl
            ),
          3
        );
      } catch (primaryErr) {
        if (!shouldFallbackToLite(primaryErr)) {
          throw primaryErr;
        }
        catatanPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
        modelUsed = CATATAN_FALLBACK_MODEL;
        rawText = await runCfWithBackoffRetry(() =>
          generateSingleText(
            apiKey,
            CATATAN_FALLBACK_MODEL,
            promptData.systemInstruction,
            promptData.userPrompt,
            getThinkingLevelForModel(CATATAN_FALLBACK_MODEL),
            BATCH_TASK_TIMEOUT_MS,
            jsonSchema,
            apiBaseUrl
          )
        );
      }
    }

    const allowedIds = new Set(promptData.validStudents.map((s) => s.studentId));
    const items = sanitizeCatatanWaliKelasBatchOutput(rawText, allowedIds);
    if (items.length === 0) {
      return jsonResponse(
        { error: 'Gemini tidak menghasilkan daftar Catatan Wali Kelas yang valid. Silakan coba kembali.' },
        502
      );
    }

    return jsonResponse({ items, modelUsed });
  } catch (err) {
    const { message, statusCode, errorCode } = formatCfGeminiError(err);
    return jsonResponse(
      { error: message, ...(errorCode ? { errorCode } : {}) },
      statusCode
    );
  }
}

export async function handleKisiSoalGenerateRequest(
  request: Request,
  env: CfGeminiEnv
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return createCorsPreflightResponse();
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Metode harus POST.' }, 405);
  }

  let body: KisiSoalGenerateRequestBody;
  try {
    body = (await request.json()) as KisiSoalGenerateRequestBody;
  } catch {
    return jsonResponse({ error: 'Format data JSON tidak valid.' }, 400);
  }

  const promptData = buildKisiSoalPrompt(body);
  if (promptData.error) {
    return jsonResponse({ error: promptData.error }, 400);
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'Konfigurasi GEMINI_API_KEY di Cloudflare belum tersedia. Tambahkan secret GEMINI_API_KEY di Cloudflare Dashboard > Settings > Variables and Secrets.',
      },
      500
    );
  }

  const jsonSchema = {
    type: 'ARRAY',
    items: {
      type: 'OBJECT',
      properties: {
        learningObjective: { type: 'STRING' },
        materialTopic: { type: 'STRING' },
        indicator: { type: 'STRING' },
        format: { type: 'STRING' },
        difficulty: { type: 'STRING' },
        cognitiveLevel: { type: 'STRING' },
        questionText: { type: 'STRING' },
        optionA: { type: 'STRING' },
        optionB: { type: 'STRING' },
        optionC: { type: 'STRING' },
        optionD: { type: 'STRING' },
        answerKey: { type: 'STRING' },
        scoringRubric: { type: 'STRING' },
        scoreWeight: { type: 'NUMBER' },
      },
      required: ['questionText', 'format', 'difficulty', 'answerKey'],
    },
  };

  const apiBaseUrl = resolveGeminiBaseUrl(env);

  try {
    let rawText = '';
    let modelUsed = KISISOAL_PRIMARY_MODEL;

    if (Date.now() < kisisoalPrimaryCooldownUntilMs) {
      modelUsed = KISISOAL_FALLBACK_MODEL;
      rawText = await runCfWithBackoffRetry(() =>
        generateSingleText(
          apiKey,
          KISISOAL_FALLBACK_MODEL,
          promptData.systemInstruction,
          promptData.userPrompt,
          getThinkingLevelForModel(KISISOAL_FALLBACK_MODEL),
          BATCH_TASK_TIMEOUT_MS,
          jsonSchema,
          apiBaseUrl
        )
      );
    } else {
      try {
        rawText = await runCfWithBackoffRetry(
          () =>
            generateSingleText(
              apiKey,
              KISISOAL_PRIMARY_MODEL,
              promptData.systemInstruction,
              promptData.userPrompt,
              getThinkingLevelForModel(KISISOAL_PRIMARY_MODEL),
              BATCH_TASK_TIMEOUT_MS,
              jsonSchema,
              apiBaseUrl
            ),
          2
        );
      } catch (primaryErr) {
        if (!shouldFallbackToLite(primaryErr)) {
          throw primaryErr;
        }
        kisisoalPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
        modelUsed = KISISOAL_FALLBACK_MODEL;
        rawText = await runCfWithBackoffRetry(() =>
          generateSingleText(
            apiKey,
            KISISOAL_FALLBACK_MODEL,
            promptData.systemInstruction,
            promptData.userPrompt,
            getThinkingLevelForModel(KISISOAL_FALLBACK_MODEL),
            BATCH_TASK_TIMEOUT_MS,
            jsonSchema,
            apiBaseUrl
          )
        );
      }
    }

    const items = sanitizeKisiSoalOutput(rawText, body);
    if (items.length === 0) {
      return jsonResponse(
        { error: 'Gemini tidak menghasilkan butir kisi-kisi & soal yang valid. Silakan coba kembali.' },
        502
      );
    }

    return jsonResponse({ items, modelUsed });
  } catch (err) {
    const { message, statusCode, errorCode } = formatCfGeminiError(err);
    return jsonResponse(
      { error: message, ...(errorCode ? { errorCode } : {}) },
      statusCode
    );
  }
}


