import 'dotenv/config';
import express from 'express';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
} from './src/utils/modulPromptsCore.mjs';

let genAiModulePromise = null;
function loadGenAiModule() {
  if (!genAiModulePromise) {
    genAiModulePromise = import('@google/genai');
  }
  return genAiModulePromise;
}

function formatGeminiErrorMessage(err) {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (
    lower.includes('location is not supported') ||
    lower.includes('user location')
  ) {
    return {
      message: 'Layanan Gemini API belum didukung dari lokasi server saat ini. Periksa region atau pengaturan API Gemini.',
      statusCode: 403,
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      message: 'Kunci API Gemini tidak valid atau belum memiliki izin. Periksa pengaturan Secrets aplikasi.',
      statusCode: 403,
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      message: 'Kuota layanan Gemini AI sedang penuh sementara. Silakan coba beberapa saat lagi atau gunakan narasi otomatis bawaan.',
      statusCode: 429,
    };
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded') || lower.includes('high demand')) {
    return {
      message: 'Server Gemini AI sedang mengalami permintaan tinggi. Silakan coba beberapa saat lagi.',
      statusCode: 503,
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      message: 'Model AI yang diminta tidak tersedia saat ini. Silakan coba kembali.',
      statusCode: 404,
    };
  }
  if (lower.includes('timeout') || lower.includes('abort') || lower.includes('504')) {
    return {
      message: 'Waktu tunggu respons server Gemini AI habis. Silakan coba kembali.',
      statusCode: 504,
    };
  }
  return {
    message: 'Terjadi kendala saat memproses permintaan Gemini AI. Silakan periksa koneksi dan coba kembali.',
    statusCode: 502,
  };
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

function getThinkingLevelForModel(model, ThinkingLevel) {
  return model === 'gemini-3.5-flash-lite'
    ? ThinkingLevel.MINIMAL
    : ThinkingLevel.LOW;
}

function isQuotaOrMissingModelError(err) {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  return (
    lower.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('not found') ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('primary_first_chunk_timeout')
  );
}

function isTransientRetryableError(err) {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  return (
    lower.includes('503') ||
    lower.includes('502') ||
    lower.includes('500') ||
    lower.includes('504') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('timeout') ||
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('connection')
  );
}

function isFallbackEligibleError(err) {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('api key expired') ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    return false;
  }
  return (
    isQuotaOrMissingModelError(err) ||
    isTransientRetryableError(err) ||
    lower.includes('400') ||
    lower.includes('abort')
  );
}

async function runWithBackoffRetry(taskFn, { maxAttempts = 3, baseDelayMs = 450 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await taskFn(attempt);
    } catch (err) {
      lastErr = err;
      const shouldRetry = attempt < maxAttempts - 1 && isTransientRetryableError(err);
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

async function createApp() {
  const app = express();

  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(
    express.json({
      limit: '1mb',
      type: ['application/json', 'text/plain'],
    })
  );

  app.use((err, req, res, next) => {
    if (
      err instanceof SyntaxError &&
      'status' in err &&
      err.status === 400 &&
      'body' in err
    ) {
      if (req.path.startsWith('/api/')) {
        res.status(400).json({ error: 'Format data JSON tidak valid.' });
        return;
      }
    }
    next(err);
  });

  app.get(['/api/health', '/health', '/_ah/health'], (_req, res) => {
    res.status(200).json({
      ok: true,
      status: 'ready',
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      modulModel: MODUL_PRIMARY_MODEL,
      modulFallbackModel: MODUL_FALLBACK_MODEL,
      assistModel: ASSIST_PRIMARY_MODEL,
      kokurikulerModel: KOKURIKULER_PRIMARY_MODEL,
      catatanModel: CATATAN_PRIMARY_MODEL,
      fallbackModel: FALLBACK_MODEL,
    });
  });

  app.post('/api/modul-assist', async (req, res) => {
    const body = req.body ?? {};
    const promptData = buildAssistPrompt(body);
    if (promptData.error) {
      res.status(400).json({ error: promptData.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({
        error: 'Konfigurasi API Gemini di server belum tersedia. Periksa pengaturan Secrets aplikasi.',
      });
      return;
    }

    const { GoogleGenAI, ThinkingLevel } = await loadGenAiModule();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const runAssist = async (model, timeoutMs = SHORT_TASK_TIMEOUT_MS) => {
      const controller = new AbortController();
      let timedOut = false;
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              timedOut = true;
              controller.abort();
            }, timeoutMs)
          : undefined;
      try {
        const response = await ai.models.generateContent({
          model,
          contents: promptData.userPrompt,
          config: {
            systemInstruction: promptData.systemInstruction,
            abortSignal: controller.signal,
            thinkingConfig: {
              thinkingLevel: getThinkingLevelForModel(model, ThinkingLevel),
            },
          },
        });
        return response.text || '';
      } catch (err) {
        if (timedOut) {
          throw new Error('primary_first_chunk_timeout');
        }
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    try {
      let rawText = '';
      let modelUsed = ASSIST_PRIMARY_MODEL;

      if (Date.now() < assistPrimaryCooldownUntilMs) {
        modelUsed = ASSIST_FALLBACK_MODEL;
        rawText = await runWithBackoffRetry(() => runAssist(ASSIST_FALLBACK_MODEL));
      } else {
        try {
          rawText = await runWithBackoffRetry(() => runAssist(ASSIST_PRIMARY_MODEL), {
            maxAttempts: 2,
          });
        } catch (err) {
          if (!isFallbackEligibleError(err)) {
            throw err;
          }
          if (isQuotaOrMissingModelError(err)) {
            assistPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
          }
          modelUsed = ASSIST_FALLBACK_MODEL;
          rawText = await runWithBackoffRetry(() => runAssist(ASSIST_FALLBACK_MODEL));
        }
      }

      const cleaned = sanitizeAssistOutput(rawText);
      if (!cleaned) {
        res.status(502).json({
          error: 'Asisten penulisan tidak menghasilkan teks. Silakan coba kembali.',
        });
        return;
      }

      res.json({ text: cleaned, modelUsed });
    } catch (err) {
      console.error('[modul-assist] error:', err);
      const { message, statusCode } = formatGeminiErrorMessage(err);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/kokurikuler-narrative', async (req, res) => {
    const body = req.body ?? {};
    const promptData = buildKokurikulerNarrativePrompt(body);
    if (promptData.error) {
      res.status(400).json({ error: promptData.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({
        error: 'Konfigurasi API Gemini di server belum tersedia. Periksa pengaturan Secrets aplikasi.',
      });
      return;
    }

    const { GoogleGenAI, ThinkingLevel } = await loadGenAiModule();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const runWithModel = async (model, timeoutMs = SHORT_TASK_TIMEOUT_MS) => {
      const thinkingConfig = {
        thinkingLevel: getThinkingLevelForModel(model, ThinkingLevel),
      };
      const controller = new AbortController();
      let timedOut = false;
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              timedOut = true;
              controller.abort();
            }, timeoutMs)
          : undefined;
      try {
        const response = await ai.models.generateContent({
          model,
          contents: promptData.userPrompt,
          config: {
            systemInstruction: promptData.systemInstruction,
            abortSignal: controller.signal,
            thinkingConfig,
          },
        });
        return response.text || '';
      } catch (err) {
        if (timedOut) {
          throw new Error('primary_first_chunk_timeout');
        }
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    try {
      let rawText = '';
      let modelUsed = KOKURIKULER_PRIMARY_MODEL;

      if (Date.now() < kokurikulerPrimaryCooldownUntilMs) {
        modelUsed = KOKURIKULER_FALLBACK_MODEL;
        rawText = await runWithBackoffRetry(() =>
          runWithModel(KOKURIKULER_FALLBACK_MODEL, SHORT_TASK_TIMEOUT_MS)
        );
      } else {
        try {
          rawText = await runWithBackoffRetry(
            () => runWithModel(KOKURIKULER_PRIMARY_MODEL, SHORT_TASK_TIMEOUT_MS),
            { maxAttempts: 3 }
          );
        } catch (err) {
          if (!isFallbackEligibleError(err)) {
            throw err;
          }
          if (isQuotaOrMissingModelError(err)) {
            kokurikulerPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
          }
          modelUsed = KOKURIKULER_FALLBACK_MODEL;
          rawText = await runWithBackoffRetry(() =>
            runWithModel(KOKURIKULER_FALLBACK_MODEL, SHORT_TASK_TIMEOUT_MS)
          );
        }
      }

      const narrative = sanitizeKokurikulerNarrativeOutput(rawText);
      if (!narrative) {
        res.status(502).json({
          error: 'Gemini tidak menghasilkan teks narasi kokurikuler. Silakan coba kembali.',
        });
        return;
      }

      res.json({ narrative, modelUsed });
    } catch (err) {
      console.error('[kokurikuler-narrative] error:', err);
      const { message, statusCode } = formatGeminiErrorMessage(err);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/kokurikuler-narrative-batch', async (req, res) => {
    const body = req.body ?? {};
    const promptData = buildKokurikulerBatchNarrativePrompt(body);
    if (promptData.error) {
      res.status(400).json({ error: promptData.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({
        error: 'Konfigurasi API Gemini di server belum tersedia. Periksa pengaturan Secrets aplikasi.',
      });
      return;
    }

    const { GoogleGenAI, ThinkingLevel, Type } = await loadGenAiModule();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const responseSchema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          studentId: { type: Type.STRING },
          narrative: { type: Type.STRING },
        },
        required: ['studentId', 'narrative'],
      },
    };

    const runWithModel = async (model, timeoutMs = BATCH_TASK_TIMEOUT_MS) => {
      const thinkingConfig = {
        thinkingLevel: getThinkingLevelForModel(model, ThinkingLevel),
      };
      const controller = new AbortController();
      let timedOut = false;
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              timedOut = true;
              controller.abort();
            }, timeoutMs)
          : undefined;
      try {
        const response = await ai.models.generateContent({
          model,
          contents: promptData.userPrompt,
          config: {
            systemInstruction: promptData.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
            abortSignal: controller.signal,
            thinkingConfig,
          },
        });
        return response.text || '';
      } catch (err) {
        if (timedOut) {
          throw new Error('primary_first_chunk_timeout');
        }
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    try {
      let rawText = '';
      let modelUsed = KOKURIKULER_PRIMARY_MODEL;

      if (Date.now() < kokurikulerPrimaryCooldownUntilMs) {
        modelUsed = KOKURIKULER_FALLBACK_MODEL;
        rawText = await runWithBackoffRetry(() =>
          runWithModel(KOKURIKULER_FALLBACK_MODEL, BATCH_TASK_TIMEOUT_MS)
        );
      } else {
        try {
          rawText = await runWithBackoffRetry(
            () => runWithModel(KOKURIKULER_PRIMARY_MODEL, BATCH_TASK_TIMEOUT_MS),
            { maxAttempts: 3 }
          );
        } catch (err) {
          if (!isFallbackEligibleError(err)) {
            throw err;
          }
          if (isQuotaOrMissingModelError(err)) {
            kokurikulerPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
          }
          modelUsed = KOKURIKULER_FALLBACK_MODEL;
          rawText = await runWithBackoffRetry(() =>
            runWithModel(KOKURIKULER_FALLBACK_MODEL, BATCH_TASK_TIMEOUT_MS)
          );
        }
      }

      const allowedIds = new Set(promptData.validStudents.map((s) => s.studentId));
      const items = sanitizeKokurikulerBatchOutput(rawText, allowedIds);
      if (items.length === 0) {
        res.status(502).json({
          error: 'Gemini tidak menghasilkan daftar narasi kokurikuler yang valid. Silakan coba kembali.',
        });
        return;
      }

      res.json({ items, modelUsed });
    } catch (err) {
      console.error('[kokurikuler-narrative-batch] error:', err);
      const { message, statusCode } = formatGeminiErrorMessage(err);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/catatan-wali-kelas', async (req, res) => {
    const body = req.body ?? {};
    const promptData = buildCatatanWaliKelasPrompt(body);
    if (promptData.error) {
      res.status(400).json({ error: promptData.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({
        error: 'Konfigurasi API Gemini di server belum tersedia. Periksa pengaturan Secrets aplikasi.',
      });
      return;
    }

    const { GoogleGenAI, ThinkingLevel } = await loadGenAiModule();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const runWithModel = async (model, timeoutMs = SHORT_TASK_TIMEOUT_MS) => {
      const thinkingConfig = {
        thinkingLevel: getThinkingLevelForModel(model, ThinkingLevel),
      };
      const controller = new AbortController();
      let timedOut = false;
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              timedOut = true;
              controller.abort();
            }, timeoutMs)
          : undefined;
      try {
        const response = await ai.models.generateContent({
          model,
          contents: promptData.userPrompt,
          config: {
            systemInstruction: promptData.systemInstruction,
            abortSignal: controller.signal,
            thinkingConfig,
          },
        });
        return response.text || '';
      } catch (err) {
        if (timedOut) {
          throw new Error('primary_first_chunk_timeout');
        }
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    try {
      let rawText = '';
      let modelUsed = CATATAN_PRIMARY_MODEL;

      if (Date.now() < catatanPrimaryCooldownUntilMs) {
        modelUsed = CATATAN_FALLBACK_MODEL;
        rawText = await runWithBackoffRetry(() =>
          runWithModel(CATATAN_FALLBACK_MODEL, SHORT_TASK_TIMEOUT_MS)
        );
      } else {
        try {
          rawText = await runWithBackoffRetry(
            () => runWithModel(CATATAN_PRIMARY_MODEL, SHORT_TASK_TIMEOUT_MS),
            { maxAttempts: 3 }
          );
        } catch (err) {
          if (!isFallbackEligibleError(err)) {
            throw err;
          }
          if (isQuotaOrMissingModelError(err)) {
            catatanPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
          }
          modelUsed = CATATAN_FALLBACK_MODEL;
          rawText = await runWithBackoffRetry(() =>
            runWithModel(CATATAN_FALLBACK_MODEL, SHORT_TASK_TIMEOUT_MS)
          );
        }
      }

      const note = sanitizeCatatanWaliKelasOutput(rawText);
      if (!note) {
        res.status(502).json({
          error: 'Gemini tidak menghasilkan teks Catatan Wali Kelas. Silakan coba kembali.',
        });
        return;
      }

      res.json({ note, modelUsed });
    } catch (err) {
      console.error('[catatan-wali-kelas] error:', err);
      const { message, statusCode } = formatGeminiErrorMessage(err);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/catatan-wali-kelas-batch', async (req, res) => {
    const body = req.body ?? {};
    const promptData = buildCatatanWaliKelasBatchPrompt(body);
    if (promptData.error) {
      res.status(400).json({ error: promptData.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({
        error: 'Konfigurasi API Gemini di server belum tersedia. Periksa pengaturan Secrets aplikasi.',
      });
      return;
    }

    const { GoogleGenAI, ThinkingLevel, Type } = await loadGenAiModule();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const responseSchema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          studentId: { type: Type.STRING },
          note: { type: Type.STRING },
        },
        required: ['studentId', 'note'],
      },
    };

    const runWithModel = async (model, timeoutMs = BATCH_TASK_TIMEOUT_MS) => {
      const thinkingConfig = {
        thinkingLevel: getThinkingLevelForModel(model, ThinkingLevel),
      };
      const controller = new AbortController();
      let timedOut = false;
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              timedOut = true;
              controller.abort();
            }, timeoutMs)
          : undefined;
      try {
        const response = await ai.models.generateContent({
          model,
          contents: promptData.userPrompt,
          config: {
            systemInstruction: promptData.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
            abortSignal: controller.signal,
            thinkingConfig,
          },
        });
        return response.text || '';
      } catch (err) {
        if (timedOut) {
          throw new Error('primary_first_chunk_timeout');
        }
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    try {
      let rawText = '';
      let modelUsed = CATATAN_PRIMARY_MODEL;

      if (Date.now() < catatanPrimaryCooldownUntilMs) {
        modelUsed = CATATAN_FALLBACK_MODEL;
        rawText = await runWithBackoffRetry(() =>
          runWithModel(CATATAN_FALLBACK_MODEL, BATCH_TASK_TIMEOUT_MS)
        );
      } else {
        try {
          rawText = await runWithBackoffRetry(
            () => runWithModel(CATATAN_PRIMARY_MODEL, BATCH_TASK_TIMEOUT_MS),
            { maxAttempts: 3 }
          );
        } catch (err) {
          if (!isFallbackEligibleError(err)) {
            throw err;
          }
          if (isQuotaOrMissingModelError(err)) {
            catatanPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
          }
          modelUsed = CATATAN_FALLBACK_MODEL;
          rawText = await runWithBackoffRetry(() =>
            runWithModel(CATATAN_FALLBACK_MODEL, BATCH_TASK_TIMEOUT_MS)
          );
        }
      }

      const allowedIds = new Set(promptData.validStudents.map((s) => s.studentId));
      const items = sanitizeCatatanWaliKelasBatchOutput(rawText, allowedIds);
      if (items.length === 0) {
        res.status(502).json({
          error: 'Gemini tidak menghasilkan daftar Catatan Wali Kelas yang valid. Silakan coba kembali.',
        });
        return;
      }

      res.json({ items, modelUsed });
    } catch (err) {
      console.error('[catatan-wali-kelas-batch] error:', err);
      const { message, statusCode } = formatGeminiErrorMessage(err);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/kisisoal-generate', async (req, res) => {
    const body = req.body ?? {};
    const promptData = buildKisiSoalPrompt(body);
    if (promptData.error) {
      res.status(400).json({ error: promptData.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({
        error: 'Konfigurasi API Gemini di server belum tersedia. Periksa pengaturan Secrets aplikasi.',
      });
      return;
    }

    const { GoogleGenAI, ThinkingLevel } = await loadGenAiModule();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const runWithModel = async (model, timeoutMs = BATCH_TASK_TIMEOUT_MS) => {
      const thinkingConfig = {
        thinkingLevel: getThinkingLevelForModel(model, ThinkingLevel),
      };
      const controller = new AbortController();
      let timedOut = false;
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              timedOut = true;
              controller.abort();
            }, timeoutMs)
          : undefined;
      try {
        const response = await ai.models.generateContent({
          model,
          contents: promptData.userPrompt,
          config: {
            systemInstruction: promptData.systemInstruction,
            responseMimeType: 'application/json',
            abortSignal: controller.signal,
            thinkingConfig,
          },
        });
        return response.text || '';
      } catch (err) {
        if (timedOut) {
          throw new Error('primary_first_chunk_timeout');
        }
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    try {
      let rawText = '';
      let modelUsed = KISISOAL_PRIMARY_MODEL;

      if (Date.now() < kisisoalPrimaryCooldownUntilMs) {
        modelUsed = KISISOAL_FALLBACK_MODEL;
        rawText = await runWithBackoffRetry(() => runWithModel(KISISOAL_FALLBACK_MODEL));
      } else {
        try {
          rawText = await runWithBackoffRetry(() => runWithModel(KISISOAL_PRIMARY_MODEL), {
            maxAttempts: 2,
          });
        } catch (err) {
          if (!isFallbackEligibleError(err)) {
            throw err;
          }
          if (isQuotaOrMissingModelError(err)) {
            kisisoalPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
          }
          modelUsed = KISISOAL_FALLBACK_MODEL;
          rawText = await runWithBackoffRetry(() => runWithModel(KISISOAL_FALLBACK_MODEL));
        }
      }

      const items = sanitizeKisiSoalOutput(rawText, body);
      if (items.length === 0) {
        res.status(502).json({
          error: 'Gemini tidak menghasilkan butir kisi-kisi & soal yang valid. Silakan coba kembali.',
        });
        return;
      }

      res.json({ items, modelUsed });
    } catch (err) {
      console.error('[kisisoal-generate] error:', err);
      const { message, statusCode } = formatGeminiErrorMessage(err);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/generate-modul', async (req, res) => {
    req.setTimeout?.(0);
    res.socket?.setTimeout?.(0);

    const body = req.body ?? {};
    const useStreaming = body.stream !== false;

    if (
      !body.namaPenyusun?.trim() ||
      !body.namaSekolah?.trim() ||
      !body.mataPelajaran?.trim() ||
      !body.topikMateri?.trim() ||
      !body.alokasiWaktu?.trim()
    ) {
      res.status(400).json({
        error: 'Lengkapi Nama Guru, Nama Sekolah, Mata Pelajaran, Topik Materi, dan Alokasi Waktu terlebih dahulu.',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({
        error: 'Konfigurasi API Gemini di server belum tersedia. Periksa panel Settings > Secrets aplikasi.',
      });
      return;
    }

    const { GoogleGenAI, ThinkingLevel } = await loadGenAiModule();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const { systemInstruction, userPrompt } = buildModulPrompt(body);

    const requestAbortController = new AbortController();
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableFinished) {
        clientDisconnected = true;
        requestAbortController.abort();
      }
    });

    const executeGeneration = async (emitChunk, emitReset) => {
      let accumulatedText = '';
      let lastErr = null;

      const streamWithModel = async (model, thinkingLevel, promptText, firstChunkTimeoutMs) => {
        const modelAbortController = new AbortController();
        const onParentAbort = () => modelAbortController.abort();
        requestAbortController.signal.addEventListener('abort', onParentAbort, { once: true });

        let timedOut = false;
        let receivedFirstChunk = false;
        const firstChunkTimer =
          firstChunkTimeoutMs && firstChunkTimeoutMs > 0
            ? setTimeout(() => {
                if (!receivedFirstChunk) {
                  timedOut = true;
                  modelAbortController.abort();
                }
              }, firstChunkTimeoutMs)
            : undefined;

        try {
          const stream = await ai.models.generateContentStream({
            model,
            contents: promptText,
            config: {
              systemInstruction,
              abortSignal: modelAbortController.signal,
              thinkingConfig: {
                thinkingLevel,
              },
            },
          });

          for await (const chunk of stream) {
            if (clientDisconnected) {
              break;
            }
            const text = chunk.text;
            if (typeof text === 'string' && text.length > 0) {
              if (!receivedFirstChunk) {
                receivedFirstChunk = true;
                if (firstChunkTimer) clearTimeout(firstChunkTimer);
              }
              accumulatedText += text;
              emitChunk?.(text);
            }
          }
        } catch (err) {
          if (timedOut) {
            throw new Error('primary_first_chunk_timeout');
          }
          throw err;
        } finally {
          if (firstChunkTimer) clearTimeout(firstChunkTimer);
          requestAbortController.signal.removeEventListener('abort', onParentAbort);
        }
      };

      const runFallback = async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
          const isContinuation = accumulatedText.length >= 600;
          if (!isContinuation && accumulatedText.length > 0) {
            emitReset?.();
            accumulatedText = '';
          }
          const promptText = isContinuation
            ? `${userPrompt}\n\n---\nSebagian Modul Ajar berikut sudah tertulis. Lanjutkan TEPAT dari kalimat/baris terakhir di bawah ini hingga Daftar Pustaka selesai tanpa mengulang bagian sebelumnya:\n\n${accumulatedText.slice(-1800)}`
            : userPrompt;

          try {
            await streamWithModel(
              MODUL_FALLBACK_MODEL,
              getThinkingLevelForModel(MODUL_FALLBACK_MODEL, ThinkingLevel),
              promptText
            );
            lastErr = null;
            return;
          } catch (fbErr) {
            if (
              attempt === 0 &&
              !clientDisconnected &&
              isFallbackEligibleError(fbErr)
            ) {
              await new Promise((resolve) => setTimeout(resolve, 600));
              continue;
            }
            throw fbErr;
          }
        }
      };

      if (Date.now() < modulPrimaryCooldownUntilMs) {
        await runFallback();
      } else {
        try {
          await streamWithModel(
            MODUL_PRIMARY_MODEL,
            getThinkingLevelForModel(MODUL_PRIMARY_MODEL, ThinkingLevel),
            userPrompt,
            25000
          );
        } catch (err) {
          lastErr = err;
          if (isQuotaOrMissingModelError(err)) {
            const wasCoolingDown = Date.now() < modulPrimaryCooldownUntilMs;
            modulPrimaryCooldownUntilMs = Date.now() + PRIMARY_COOLDOWN_MS;
            if (!wasCoolingDown) {
              console.info(
                `[generate-modul] ${MODUL_PRIMARY_MODEL} unavailable/timed out; routing to ${MODUL_FALLBACK_MODEL} for 15 minutes.`
              );
            }
          }

          if (!clientDisconnected && isFallbackEligibleError(err)) {
            await new Promise((resolve) =>
              setTimeout(resolve, isQuotaOrMissingModelError(err) ? 100 : 400)
            );
            if (!clientDisconnected) {
              await runFallback();
            }
          } else {
            throw err;
          }
        }
      }

      if (lastErr && !accumulatedText && !clientDisconnected) {
        throw lastErr;
      }

      return accumulatedText;
    };

    if (!useStreaming) {
      try {
        const markdownText = await executeGeneration();
        if (clientDisconnected) return;
        if (!markdownText.trim()) {
          res.status(502).json({
            error: 'Model tidak menghasilkan teks modul. Silakan coba kembali.',
          });
          return;
        }
        res.json({ markdown: sanitizeModulMarkdown(markdownText) });
      } catch (err) {
        if (!clientDisconnected) {
          console.error('[generate-modul] error:', err);
          const { message, statusCode } = formatGeminiErrorMessage(err);
          res.status(statusCode).json({ error: message });
        }
      }
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const heartbeat = setInterval(() => {
      if (!clientDisconnected && !res.writableEnded) {
        res.write(': keep-alive\n\n');
      }
    }, 4000);

    const sendEvent = (payload) => {
      if (clientDisconnected || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const generatedText = await executeGeneration(
        (text) => sendEvent({ type: 'chunk', text }),
        () => sendEvent({ type: 'reset' })
      );

      if (!clientDisconnected) {
        if (!generatedText.trim()) {
          sendEvent({
            type: 'error',
            message: 'Model tidak menghasilkan teks modul. Silakan coba kembali.',
          });
        } else {
          sendEvent({ type: 'done' });
        }
      }
    } catch (err) {
      if (!clientDisconnected) {
        console.error('[generate-modul] error:', err);
        const { message } = formatGeminiErrorMessage(err);
        sendEvent({
          type: 'error',
          message,
        });
      }
    } finally {
      clearInterval(heartbeat);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  const isDevScript =
    process.env.npm_lifecycle_event === 'dev' ||
    process.argv.some((arg) => arg.includes('tsx'));
  const isDev = process.env.NODE_ENV !== 'production' && isDevScript;

  let buildInProgress = null;
  const ensureProductionBuild = () => {
    if (fs.existsSync(indexHtmlPath)) {
      return Promise.resolve();
    }
    if (buildInProgress) {
      return buildInProgress;
    }
    buildInProgress = new Promise((resolve) => {
      const viteBin = path.resolve(__dirname, 'node_modules/vite/bin/vite.js');
      if (!fs.existsSync(viteBin)) {
        import('vite')
          .then(({ build }) => build({ root: __dirname }))
          .then(() => {
            console.log('[server] Production build completed via Vite API.');
            resolve();
          })
          .catch((err) => {
            console.error('[server] Production build failed:', err);
            resolve();
          })
          .finally(() => {
            buildInProgress = null;
          });
        return;
      }

      console.log('[server] dist/index.html not found; running one-time production build...');
      const existingNodeOpts = process.env.NODE_OPTIONS || '';
      const child = spawn(process.execPath, [viteBin, 'build'], {
        cwd: __dirname,
        stdio: 'inherit',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          NODE_OPTIONS: existingNodeOpts.includes('--max-old-space-size')
            ? existingNodeOpts
            : `${existingNodeOpts} --max-old-space-size=512`.trim(),
        },
      });
      child.on('error', (err) => {
        console.error('[server] Failed to spawn production build:', err);
        buildInProgress = null;
        resolve();
      });
      child.on('exit', (code) => {
        if (code === 0) {
          console.log('[server] Production build completed successfully.');
        } else {
          console.error(`[server] Production build exited with code ${code}`);
        }
        buildInProgress = null;
        resolve();
      });
    });
    return buildInProgress;
  };

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const noCachePaths = new Set([
      '/index.html',
      '/sw.js',
      '/registerSW.js',
      '/manifest.webmanifest',
      '/version.json',
    ]);
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const relPath = '/' + path.relative(distDir, filePath).replace(/\\/g, '/');
          if (noCachePaths.has(relPath)) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
        return;
      }
      void ensureProductionBuild();
      res
        .status(200)
        .type('html')
        .send(
          '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="3"><title>SI-NYIUR</title></head><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f294a"><p>Menyiapkan aplikasi SI-NYIUR...</p></body></html>'
        );
    });
  }

  let cliPort = 0;
  for (let i = 0; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg === '--port' && i + 1 < process.argv.length) {
      const parsed = Number(process.argv[i + 1]);
      if (Number.isFinite(parsed) && parsed > 0) cliPort = parsed;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isFinite(parsed) && parsed > 0) cliPort = parsed;
    }
  }
  const port = cliPort || Number(process.env.PORT) || 3000;
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`SI-NYIUR server listening on http://0.0.0.0:${port}`);
    if (!isDev && !fs.existsSync(indexHtmlPath)) {
      void ensureProductionBuild();
    }
  });
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  server.on('error', (err) => {
    console.error('[server] HTTP server error:', err);
    process.exit(1);
  });

  const shutdown = (signal) => {
    console.log(`[server] Received ${signal}, closing HTTP server...`);
    server.close(() => {
      process.exit(0);
    });
    server.closeAllConnections?.();
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled rejection:', reason);
});

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
