import type {
  CatatanWaliKelasBatchRequestBody,
  CatatanWaliKelasRequestBody,
  KokurikulerBatchNarrativeRequestBody,
  KokurikulerNarrativeRequestBody,
  ModulAssistRequestBody,
} from './modulPrompts';

const FALLBACK_MODUL_API_BASE =
  'https://ais-pre-ersnajt2ztt6ashzetoksw-947314518107.asia-northeast1.run.app';

export function getCandidateApiUrls(
  endpointPath:
    | '/api/generate-modul'
    | '/api/modul-assist'
    | '/api/kokurikuler-narrative'
    | '/api/kokurikuler-narrative-batch'
    | '/api/catatan-wali-kelas'
    | '/api/catatan-wali-kelas-batch'
): string[] {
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

  if (
    typeof window !== 'undefined' &&
    window.location.origin !== FALLBACK_MODUL_API_BASE
  ) {
    const fallbackUrl = `${FALLBACK_MODUL_API_BASE}${endpointPath}`;
    if (!urls.includes(fallbackUrl)) {
      urls.push(fallbackUrl);
    }
  }

  return urls;
}

export async function callModulAssist(
  payload: ModulAssistRequestBody,
  signal?: AbortSignal
): Promise<{ text: string; modelUsed?: string }> {
  const candidateUrls = getCandidateApiUrls('/api/modul-assist');
  let lastErrorMessage =
    'Layanan bantuan penulisan AI tidak tersedia saat ini. Periksa koneksi atau konfigurasi GEMINI_API_KEY pada Cloudflare.';

  for (const url of candidateUrls) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      lastErrorMessage =
        'Tidak dapat terhubung ke server AI. Pastikan koneksi internet stabil.';
      continue;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();

    if (
      contentType.includes('text/html') ||
      response.status === 404 ||
      response.status === 405
    ) {
      lastErrorMessage =
        'Endpoint AI ModulKu belum aktif pada domain ini. Jika memakai Cloudflare, pastikan GEMINI_API_KEY sudah ditambahkan pada menu Variables and Secrets.';
      continue;
    }

    if (!response.ok) {
      if (contentType.includes('application/json')) {
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) {
            throw new Error(errJson.error);
          }
        } catch (parsedErr) {
          if (parsedErr instanceof Error && parsedErr.message) {
            throw parsedErr;
          }
        }
      }
      lastErrorMessage = `Server mengembalikan status HTTP ${response.status}.`;
      continue;
    }

    if (!contentType.includes('application/json')) {
      lastErrorMessage = 'Respons server bukan format JSON yang valid.';
      continue;
    }

    const data = (await response.json()) as {
      text?: string;
      modelUsed?: string;
      error?: string;
    };
    if (data.error) {
      throw new Error(data.error);
    }
    if (typeof data.text === 'string' && data.text.trim()) {
      return {
        text: data.text.trim(),
        modelUsed: data.modelUsed,
      };
    }

    lastErrorMessage = 'Server tidak mengembalikan teks hasil perbaikan.';
  }

  throw new Error(lastErrorMessage);
}

export async function callKokurikulerNarrativeApi(
  payload: KokurikulerNarrativeRequestBody,
  signal?: AbortSignal
): Promise<{ narrative: string; modelUsed?: string }> {
  const candidateUrls = getCandidateApiUrls('/api/kokurikuler-narrative');
  let lastErrorMessage =
    'Layanan penyusunan narasi Gemini AI belum tersedia saat ini. Periksa koneksi atau konfigurasi GEMINI_API_KEY pada server.';

  for (const url of candidateUrls) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      lastErrorMessage =
        'Tidak dapat terhubung ke server AI. Pastikan koneksi internet stabil.';
      continue;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();

    if (
      contentType.includes('text/html') ||
      response.status === 404 ||
      response.status === 405
    ) {
      lastErrorMessage =
        'Endpoint AI Narasi Kokurikuler belum aktif pada domain ini. Pastikan GEMINI_API_KEY sudah dikonfigurasi di server.';
      continue;
    }

    if (!response.ok) {
      if (contentType.includes('application/json')) {
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) {
            throw new Error(errJson.error);
          }
        } catch (parsedErr) {
          if (parsedErr instanceof Error && parsedErr.message) {
            throw parsedErr;
          }
        }
      }
      lastErrorMessage = `Server mengembalikan status HTTP ${response.status}.`;
      continue;
    }

    if (!contentType.includes('application/json')) {
      lastErrorMessage = 'Respons server bukan format JSON yang valid.';
      continue;
    }

    const data = (await response.json()) as {
      narrative?: string;
      modelUsed?: string;
      error?: string;
    };
    if (data.error) {
      throw new Error(data.error);
    }
    if (typeof data.narrative === 'string' && data.narrative.trim()) {
      return {
        narrative: data.narrative.trim(),
        modelUsed: data.modelUsed,
      };
    }

    lastErrorMessage = 'Server tidak mengembalikan teks narasi kokurikuler.';
  }

  throw new Error(lastErrorMessage);
}

async function callSingleBatchChunk(
  payload: KokurikulerBatchNarrativeRequestBody,
  signal?: AbortSignal
): Promise<{ items: Array<{ studentId: string; narrative: string }>; modelUsed?: string }> {
  const candidateUrls = getCandidateApiUrls('/api/kokurikuler-narrative-batch');
  let lastErrorMessage =
    'Layanan penyusunan narasi massal Gemini AI belum tersedia saat ini. Periksa koneksi atau konfigurasi GEMINI_API_KEY pada server.';

  for (const url of candidateUrls) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      lastErrorMessage =
        'Tidak dapat terhubung ke server AI. Pastikan koneksi internet stabil.';
      continue;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();

    if (
      contentType.includes('text/html') ||
      response.status === 404 ||
      response.status === 405
    ) {
      lastErrorMessage =
        'Endpoint AI Narasi Massal Kokurikuler belum aktif pada domain ini. Pastikan GEMINI_API_KEY sudah dikonfigurasi di server.';
      continue;
    }

    if (!response.ok) {
      if (contentType.includes('application/json')) {
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) {
            throw new Error(errJson.error);
          }
        } catch (parsedErr) {
          if (parsedErr instanceof Error && parsedErr.message) {
            throw parsedErr;
          }
        }
      }
      lastErrorMessage = `Server mengembalikan status HTTP ${response.status}.`;
      continue;
    }

    if (!contentType.includes('application/json')) {
      lastErrorMessage = 'Respons server bukan format JSON yang valid.';
      continue;
    }

    const data = (await response.json()) as {
      items?: Array<{ studentId: string; narrative: string }>;
      modelUsed?: string;
      error?: string;
    };
    if (data.error) {
      throw new Error(data.error);
    }
    if (Array.isArray(data.items) && data.items.length > 0) {
      return {
        items: data.items,
        modelUsed: data.modelUsed,
      };
    }

    lastErrorMessage = 'Server tidak mengembalikan daftar narasi kokurikuler.';
  }

  throw new Error(lastErrorMessage);
}

export async function callKokurikulerBatchNarrativeApi(
  payload: KokurikulerBatchNarrativeRequestBody,
  signal?: AbortSignal
): Promise<{ items: Array<{ studentId: string; narrative: string }>; modelUsed?: string }> {
  const students = Array.isArray(payload.students) ? payload.students : [];
  if (students.length === 0) {
    return { items: [] };
  }

  const chunkSize = 40;
  const allItems: Array<{ studentId: string; narrative: string }> = [];
  let modelUsed: string | undefined;

  for (let i = 0; i < students.length; i += chunkSize) {
    if (i > 0) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    const chunk = students.slice(i, i + chunkSize);
    const res = await callSingleBatchChunk(
      {
        ...payload,
        students: chunk,
      },
      signal
    );
    allItems.push(...res.items);
    if (res.modelUsed) modelUsed = res.modelUsed;
  }

  return { items: allItems, modelUsed };
}

export async function callCatatanWaliKelasApi(
  payload: CatatanWaliKelasRequestBody,
  signal?: AbortSignal
): Promise<{ note: string; modelUsed?: string }> {
  const candidateUrls = getCandidateApiUrls('/api/catatan-wali-kelas');
  let lastErrorMessage =
    'Layanan penyusunan Catatan Wali Kelas Gemini AI belum tersedia saat ini.';

  for (const url of candidateUrls) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      lastErrorMessage =
        'Tidak dapat terhubung ke server AI. Pastikan koneksi internet stabil.';
      continue;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();

    if (
      contentType.includes('text/html') ||
      response.status === 404 ||
      response.status === 405
    ) {
      lastErrorMessage =
        'Endpoint AI Catatan Wali Kelas belum aktif pada domain ini.';
      continue;
    }

    if (!response.ok) {
      if (contentType.includes('application/json')) {
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) {
            throw new Error(errJson.error);
          }
        } catch (parsedErr) {
          if (parsedErr instanceof Error && parsedErr.message) {
            throw parsedErr;
          }
        }
      }
      lastErrorMessage = `Server mengembalikan status HTTP ${response.status}.`;
      continue;
    }

    if (!contentType.includes('application/json')) {
      lastErrorMessage = 'Respons server bukan format JSON yang valid.';
      continue;
    }

    const data = (await response.json()) as {
      note?: string;
      modelUsed?: string;
      error?: string;
    };
    if (data.error) {
      throw new Error(data.error);
    }
    if (typeof data.note === 'string' && data.note.trim()) {
      return {
        note: data.note.trim(),
        modelUsed: data.modelUsed,
      };
    }

    lastErrorMessage = 'Server tidak mengembalikan teks Catatan Wali Kelas.';
  }

  throw new Error(lastErrorMessage);
}

async function callSingleCatatanBatchChunk(
  payload: CatatanWaliKelasBatchRequestBody,
  signal?: AbortSignal
): Promise<{ items: Array<{ studentId: string; note: string }>; modelUsed?: string }> {
  const candidateUrls = getCandidateApiUrls('/api/catatan-wali-kelas-batch');
  let lastErrorMessage =
    'Layanan penyusunan Catatan Wali Kelas massal Gemini AI belum tersedia saat ini.';

  for (const url of candidateUrls) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      lastErrorMessage =
        'Tidak dapat terhubung ke server AI. Pastikan koneksi internet stabil.';
      continue;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();

    if (
      contentType.includes('text/html') ||
      response.status === 404 ||
      response.status === 405
    ) {
      lastErrorMessage =
        'Endpoint AI Catatan Wali Kelas massal belum aktif pada domain ini.';
      continue;
    }

    if (!response.ok) {
      if (contentType.includes('application/json')) {
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) {
            throw new Error(errJson.error);
          }
        } catch (parsedErr) {
          if (parsedErr instanceof Error && parsedErr.message) {
            throw parsedErr;
          }
        }
      }
      lastErrorMessage = `Server mengembalikan status HTTP ${response.status}.`;
      continue;
    }

    if (!contentType.includes('application/json')) {
      lastErrorMessage = 'Respons server bukan format JSON yang valid.';
      continue;
    }

    const data = (await response.json()) as {
      items?: Array<{ studentId: string; note: string }>;
      modelUsed?: string;
      error?: string;
    };
    if (data.error) {
      throw new Error(data.error);
    }
    if (Array.isArray(data.items) && data.items.length > 0) {
      return {
        items: data.items,
        modelUsed: data.modelUsed,
      };
    }

    lastErrorMessage = 'Server tidak mengembalikan daftar Catatan Wali Kelas.';
  }

  throw new Error(lastErrorMessage);
}

export async function callCatatanWaliKelasBatchApi(
  payload: CatatanWaliKelasBatchRequestBody,
  signal?: AbortSignal
): Promise<{ items: Array<{ studentId: string; note: string }>; modelUsed?: string }> {
  const students = Array.isArray(payload.students) ? payload.students : [];
  if (students.length === 0) {
    return { items: [] };
  }

  const chunkSize = 40;
  const allItems: Array<{ studentId: string; note: string }> = [];
  let modelUsed: string | undefined;

  for (let i = 0; i < students.length; i += chunkSize) {
    if (i > 0) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    const chunk = students.slice(i, i + chunkSize);
    const res = await callSingleCatatanBatchChunk(
      {
        ...payload,
        students: chunk,
      },
      signal
    );
    allItems.push(...res.items);
    if (res.modelUsed) modelUsed = res.modelUsed;
  }

  return { items: allItems, modelUsed };
}


