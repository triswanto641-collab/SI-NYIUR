import type {
  CatatanWaliKelasBatchRequestBody,
  CatatanWaliKelasRequestBody,
  KokurikulerBatchNarrativeRequestBody,
  KokurikulerNarrativeRequestBody,
  KisiSoalGenerateRequestBody,
  ModulAssistRequestBody,
} from './modulPrompts';
import type { KisiSoalQuestionItem } from '../types';

export type AiEndpointPath =
  | '/api/generate-modul'
  | '/api/modul-assist'
  | '/api/kokurikuler-narrative'
  | '/api/kokurikuler-narrative-batch'
  | '/api/catatan-wali-kelas'
  | '/api/catatan-wali-kelas-batch'
  | '/api/kisisoal-generate';

export function getCandidateApiUrls(endpointPath: AiEndpointPath): string[] {
  const urls: string[] = [endpointPath];

  const envUrl =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_MODUL_API_URL === 'string'
      ? import.meta.env.VITE_MODUL_API_URL.trim()
      : '';

  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      const customEndpoint = `${parsed.origin}${endpointPath}`;
      if (!urls.includes(customEndpoint)) {
        urls.push(customEndpoint);
      }
    } catch {
      if (endpointPath === '/api/generate-modul' && !urls.includes(envUrl)) {
        urls.push(envUrl);
      }
    }
  }

  return urls;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  callerSignal?: AbortSignal,
  timeoutMs = 35000
): Promise<Response> {
  if (callerSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => controller.abort();
  callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

  const timer =
    timeoutMs > 0
      ? window.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : undefined;

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut && !callerSignal?.aborted) {
      throw new Error('TIMEOUT');
    }
    throw err;
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}

async function postJsonAiEndpoint<TResponse extends { error?: string }>(
  endpointPath: AiEndpointPath,
  payload: unknown,
  options: {
    defaultUnavailableMessage: string;
    notActiveMessage: string;
    signal?: AbortSignal;
    timeoutMs?: number;
  }
): Promise<TResponse> {
  const candidateUrls = getCandidateApiUrls(endpointPath);
  let lastErrorMessage = options.defaultUnavailableMessage;

  for (const url of candidateUrls) {
    if (options.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let response: Response;
    try {
      response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
        },
        options.signal,
        options.timeoutMs ?? 35000
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof Error && err.message === 'TIMEOUT') {
        lastErrorMessage =
          'Waktu tunggu koneksi ke server AI habis. Silakan coba kembali.';
      } else {
        lastErrorMessage =
          'Gagal menghubungi server AI pada domain ini. Periksa koneksi internet Anda lalu coba kembali.';
      }
      continue;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();

    if (
      contentType.includes('text/html') ||
      response.status === 404 ||
      response.status === 405
    ) {
      lastErrorMessage = options.notActiveMessage;
      continue;
    }

    if (!response.ok) {
      if (contentType.includes('application/json')) {
        let serverError = '';
        try {
          const errJson = (await response.json()) as { error?: string };
          if (typeof errJson.error === 'string' && errJson.error.trim()) {
            serverError = errJson.error.trim();
          }
        } catch {
          // ignore parse failure
        }
        if (serverError) {
          throw new Error(serverError);
        }
      }
      lastErrorMessage =
        response.status === 502 || response.status === 503 || response.status === 504
          ? 'Server AI sedang sibuk atau belum merespons. Silakan coba beberapa saat lagi.'
          : `Server mengembalikan status HTTP ${response.status}.`;
      continue;
    }

    if (!contentType.includes('application/json')) {
      lastErrorMessage = 'Respons server bukan format JSON yang valid.';
      continue;
    }

    const data = (await response.json()) as TResponse;
    if (data.error) {
      throw new Error(data.error);
    }

    return data;
  }

  throw new Error(lastErrorMessage);
}

export async function callModulAssist(
  payload: ModulAssistRequestBody,
  signal?: AbortSignal
): Promise<{ text: string; modelUsed?: string }> {
  const data = await postJsonAiEndpoint<{
    text?: string;
    modelUsed?: string;
    error?: string;
  }>('/api/modul-assist', payload, {
    defaultUnavailableMessage:
      'Layanan bantuan penulisan AI tidak tersedia saat ini. Periksa koneksi atau konfigurasi GEMINI_API_KEY pada server.',
    notActiveMessage:
      'Endpoint AI ModulKu belum aktif pada domain ini. Pastikan server atau Worker Cloudflare & secret GEMINI_API_KEY sudah aktif.',
    signal,
    timeoutMs: 30000,
  });

  if (typeof data.text === 'string' && data.text.trim()) {
    return {
      text: data.text.trim(),
      modelUsed: data.modelUsed,
    };
  }

  throw new Error('Server tidak mengembalikan teks hasil perbaikan.');
}

function isRetryableChunkClientError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return false;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  return (
    msg.includes('waktu tunggu') ||
    msg.includes('sedang sibuk') ||
    msg.includes('belum merespons') ||
    msg.includes('gagal menghubungi server') ||
    msg.includes('kendala saat menyusun konten') ||
    msg.includes('timeout') ||
    msg.includes('http 502') ||
    msg.includes('http 503') ||
    msg.includes('http 504') ||
    msg.includes('terlalu banyak permintaan')
  );
}

async function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function callKokurikulerNarrativeApi(
  payload: KokurikulerNarrativeRequestBody,
  signal?: AbortSignal
): Promise<{ narrative: string; modelUsed?: string }> {
  const data = await postJsonAiEndpoint<{
    narrative?: string;
    modelUsed?: string;
    error?: string;
  }>('/api/kokurikuler-narrative', payload, {
    defaultUnavailableMessage:
      'Layanan penyusunan narasi Gemini AI belum tersedia saat ini. Periksa koneksi atau konfigurasi GEMINI_API_KEY pada server.',
    notActiveMessage:
      'Endpoint AI Narasi Kokurikuler belum aktif pada domain ini. Pastikan server atau Worker Cloudflare & GEMINI_API_KEY sudah dikonfigurasi.',
    signal,
    timeoutMs: 40000,
  });

  if (typeof data.narrative === 'string' && data.narrative.trim()) {
    return {
      narrative: data.narrative.trim(),
      modelUsed: data.modelUsed,
    };
  }

  throw new Error('Server tidak mengembalikan teks narasi kokurikuler.');
}

async function callSingleBatchChunk(
  payload: KokurikulerBatchNarrativeRequestBody,
  signal?: AbortSignal
): Promise<{ items: Array<{ studentId: string; narrative: string }>; modelUsed?: string }> {
  const attemptRequest = async () => {
    const data = await postJsonAiEndpoint<{
      items?: Array<{ studentId: string; narrative: string }>;
      modelUsed?: string;
      error?: string;
    }>('/api/kokurikuler-narrative-batch', payload, {
      defaultUnavailableMessage:
        'Layanan penyusunan narasi massal Gemini AI belum tersedia saat ini. Periksa koneksi atau konfigurasi GEMINI_API_KEY pada server.',
      notActiveMessage:
        'Endpoint AI Narasi Massal Kokurikuler belum aktif pada domain ini. Pastikan server atau Worker Cloudflare & GEMINI_API_KEY sudah dikonfigurasi.',
      signal,
      timeoutMs: 50000,
    });

    if (Array.isArray(data.items) && data.items.length > 0) {
      return {
        items: data.items,
        modelUsed: data.modelUsed,
      };
    }

    throw new Error('Server tidak mengembalikan daftar narasi kokurikuler.');
  };

  try {
    return await attemptRequest();
  } catch (err) {
    if (!isRetryableChunkClientError(err) || signal?.aborted) {
      throw err;
    }
    await waitWithAbort(1200, signal);
    return await attemptRequest();
  }
}

export async function callKokurikulerBatchNarrativeApi(
  payload: KokurikulerBatchNarrativeRequestBody,
  signal?: AbortSignal
): Promise<{
  items: Array<{ studentId: string; narrative: string }>;
  modelUsed?: string;
  partialError?: string;
}> {
  const students = Array.isArray(payload.students) ? payload.students : [];
  if (students.length === 0) {
    return { items: [] };
  }

  const chunkSize = 12;
  const allItems: Array<{ studentId: string; narrative: string }> = [];
  let modelUsed: string | undefined;
  let partialError: string | undefined;

  for (let i = 0; i < students.length; i += chunkSize) {
    if (i > 0) {
      await waitWithAbort(600, signal);
    }
    const chunk = students.slice(i, i + chunkSize);
    try {
      const res = await callSingleBatchChunk(
        {
          ...payload,
          students: chunk,
        },
        signal
      );
      allItems.push(...res.items);
      if (res.modelUsed) modelUsed = res.modelUsed;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (allItems.length === 0) {
        throw err;
      }
      partialError =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Sebagian kloter gagal tersambung ke server AI.';
      break;
    }
  }

  return { items: allItems, modelUsed, partialError };
}

export async function callCatatanWaliKelasApi(
  payload: CatatanWaliKelasRequestBody,
  signal?: AbortSignal
): Promise<{ note: string; modelUsed?: string }> {
  const data = await postJsonAiEndpoint<{
    note?: string;
    modelUsed?: string;
    error?: string;
  }>('/api/catatan-wali-kelas', payload, {
    defaultUnavailableMessage:
      'Layanan penyusunan Catatan Wali Kelas Gemini AI belum tersedia saat ini.',
    notActiveMessage:
      'Endpoint AI Catatan Wali Kelas belum aktif pada domain ini. Pastikan server atau Worker Cloudflare & GEMINI_API_KEY sudah dikonfigurasi.',
    signal,
    timeoutMs: 40000,
  });

  if (typeof data.note === 'string' && data.note.trim()) {
    return {
      note: data.note.trim(),
      modelUsed: data.modelUsed,
    };
  }

  throw new Error('Server tidak mengembalikan teks Catatan Wali Kelas.');
}

async function callSingleCatatanBatchChunk(
  payload: CatatanWaliKelasBatchRequestBody,
  signal?: AbortSignal
): Promise<{ items: Array<{ studentId: string; note: string }>; modelUsed?: string }> {
  const attemptRequest = async () => {
    const data = await postJsonAiEndpoint<{
      items?: Array<{ studentId: string; note: string }>;
      modelUsed?: string;
      error?: string;
    }>('/api/catatan-wali-kelas-batch', payload, {
      defaultUnavailableMessage:
        'Layanan penyusunan Catatan Wali Kelas massal Gemini AI belum tersedia saat ini.',
      notActiveMessage:
        'Endpoint AI Catatan Wali Kelas massal belum aktif pada domain ini. Pastikan server atau Worker Cloudflare & GEMINI_API_KEY sudah dikonfigurasi.',
      signal,
      timeoutMs: 50000,
    });

    if (Array.isArray(data.items) && data.items.length > 0) {
      return {
        items: data.items,
        modelUsed: data.modelUsed,
      };
    }

    throw new Error('Server tidak mengembalikan daftar Catatan Wali Kelas.');
  };

  try {
    return await attemptRequest();
  } catch (err) {
    if (!isRetryableChunkClientError(err) || signal?.aborted) {
      throw err;
    }
    await waitWithAbort(1200, signal);
    return await attemptRequest();
  }
}

export async function callCatatanWaliKelasBatchApi(
  payload: CatatanWaliKelasBatchRequestBody,
  signal?: AbortSignal
): Promise<{
  items: Array<{ studentId: string; note: string }>;
  modelUsed?: string;
  partialError?: string;
}> {
  const students = Array.isArray(payload.students) ? payload.students : [];
  if (students.length === 0) {
    return { items: [] };
  }

  const chunkSize = 12;
  const allItems: Array<{ studentId: string; note: string }> = [];
  let modelUsed: string | undefined;
  let partialError: string | undefined;

  for (let i = 0; i < students.length; i += chunkSize) {
    if (i > 0) {
      await waitWithAbort(600, signal);
    }
    const chunk = students.slice(i, i + chunkSize);
    try {
      const res = await callSingleCatatanBatchChunk(
        {
          ...payload,
          students: chunk,
        },
        signal
      );
      allItems.push(...res.items);
      if (res.modelUsed) modelUsed = res.modelUsed;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (allItems.length === 0) {
        throw err;
      }
      partialError =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Sebagian kloter gagal tersambung ke server AI.';
      break;
    }
  }

  return { items: allItems, modelUsed, partialError };
}

async function callSingleKisiSoalChunk(
  payload: KisiSoalGenerateRequestBody,
  signal?: AbortSignal
): Promise<{ items: KisiSoalQuestionItem[]; modelUsed?: string }> {
  const attemptRequest = async () => {
    const data = await postJsonAiEndpoint<{
      items?: KisiSoalQuestionItem[];
      modelUsed?: string;
      error?: string;
    }>('/api/kisisoal-generate', payload, {
      defaultUnavailableMessage:
        'Layanan penyusunan KisiSoal Gemini AI belum tersedia saat ini.',
      notActiveMessage:
        'Endpoint AI KisiSoal belum aktif pada domain ini. Anda tetap dapat menyusun butir soal secara manual atau lewat kerangka template.',
      signal,
      timeoutMs: 48000,
    });

    if (Array.isArray(data.items) && data.items.length > 0) {
      return {
        items: data.items,
        modelUsed: data.modelUsed,
      };
    }

    throw new Error('Server tidak mengembalikan draf kisi-kisi & soal yang valid.');
  };

  try {
    return await attemptRequest();
  } catch (err) {
    if (!isRetryableChunkClientError(err) || signal?.aborted) {
      throw err;
    }
    await waitWithAbort(1000, signal);
    return await attemptRequest();
  }
}

export async function callKisiSoalGenerateApi(
  payload: KisiSoalGenerateRequestBody,
  signal?: AbortSignal,
  onProgress?: (generatedCount: number, totalCount: number) => void
): Promise<{ items: KisiSoalQuestionItem[]; modelUsed?: string; partialError?: string }> {
  const totalCount = Math.max(1, Math.min(50, Math.round(Number(payload.questionCount) || 5)));
  const cleanTopics = Array.isArray(payload.learningTopics)
    ? payload.learningTopics.map((t) => String(t || '').trim()).filter(Boolean)
    : [];

  if (totalCount <= 15) {
    onProgress?.(0, totalCount);
    const single = await callSingleKisiSoalChunk(
      {
        ...payload,
        questionCount: totalCount,
        startOrderNumber: 1,
        totalQuestionCount: totalCount,
        learningTopics: cleanTopics.length > 0 ? cleanTopics : undefined,
      },
      signal
    );
    const normalized = single.items.slice(0, totalCount).map((it, idx) => ({
      ...it,
      orderNumber: idx + 1,
      id: it.id || `item_${idx + 1}_${Math.random().toString(36).slice(2, 7)}`,
    }));
    onProgress?.(normalized.length, totalCount);
    return {
      items: normalized,
      modelUsed: single.modelUsed,
    };
  }

  // Bagi permintaan 16..50 butir soal ke beberapa kloter seimbang maks 15 butir agar JSON stabil
  const numBatches = Math.ceil(totalCount / 15);
  const baseBatchSize = Math.floor(totalCount / numBatches);
  const remainder = totalCount % numBatches;
  const batchSizes: number[] = Array.from(
    { length: numBatches },
    (_, i) => baseBatchSize + (i < remainder ? 1 : 0)
  );

  const allItems: KisiSoalQuestionItem[] = [];
  let modelUsed: string | undefined;
  let partialError: string | undefined;
  let cursor = 1;

  for (let bIdx = 0; bIdx < batchSizes.length; bIdx++) {
    const batchCount = batchSizes[bIdx];
    if (bIdx > 0) {
      await waitWithAbort(450, signal);
    }

    onProgress?.(allItems.length, totalCount);

    let batchTopics: string[] | undefined = cleanTopics.length > 0 ? cleanTopics : undefined;
    if (cleanTopics.length >= batchSizes.length) {
      const startT = Math.floor((bIdx * cleanTopics.length) / batchSizes.length);
      const endT = Math.max(
        startT + 1,
        Math.floor(((bIdx + 1) * cleanTopics.length) / batchSizes.length)
      );
      batchTopics = cleanTopics.slice(startT, endT);
    }

    try {
      const res = await callSingleKisiSoalChunk(
        {
          ...payload,
          questionCount: batchCount,
          startOrderNumber: cursor,
          totalQuestionCount: totalCount,
          learningTopics: batchTopics,
          learningMaterial:
            batchTopics && batchTopics.length > 0
              ? batchTopics.join(' • ')
              : payload.learningMaterial,
        },
        signal
      );

      res.items.slice(0, batchCount).forEach((it) => {
        const nextOrder = allItems.length + 1;
        allItems.push({
          ...it,
          orderNumber: nextOrder,
          id: `item_${nextOrder}_${Math.random().toString(36).slice(2, 7)}`,
        });
      });
      if (res.modelUsed) modelUsed = res.modelUsed;
      onProgress?.(allItems.length, totalCount);
      cursor += batchCount;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (allItems.length === 0) {
        throw err;
      }
      partialError =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Sebagian kloter gagal tersambung ke server AI.';
      break;
    }
  }

  return { items: allItems, modelUsed, partialError };
}


