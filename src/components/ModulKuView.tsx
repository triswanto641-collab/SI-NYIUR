import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc } from 'firebase/firestore';
import {
  Archive,
  ClipboardPen,
  FolderOpen,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { db } from '../firebase';
import {
  createModulArchiveInFirestore,
  deleteModulArchiveInFirestore,
  recordModulKuGenerationInFirestore,
} from '../services/firestoreService';
import { subscribeFirestoreDoc } from '../services/resilientFirestore';
import {
  DEFAULT_SCHOOL_SETTINGS,
  formatIndonesianDate,
  getLocalDateISO,
  type ModulArchiveItem,
  type SchoolSettings,
  type TeacherItem,
} from '../types';
import {
  DEFAULT_FORM_DATA,
  FASE_KELAS_OPTIONS,
  MODEL_PEMBELAJARAN_OPTIONS,
  SEMESTER_OPTIONS,
  type ModulFormData,
} from '../types/modul';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { TeacherFormPanel } from './TeacherFormPanel';
import { ModulPreviewPanel } from './ModulPreviewPanel';
import { useToast } from './Toast';
import { getCandidateApiUrls } from '../utils/modulApi';
import { sanitizeModulMarkdown } from '../utils/modulPrompts';
import { getSchoolLogoSrc } from '../utils/schoolMedia';

const STORAGE_KEY = 'modul_ajar_sd_draft_v1';
const MODUL_DAILY_QUOTA = 5;

function getLocalQuotaKey(uid: string | undefined, date: string): string {
  const safeUid = (uid || 'anon').replace(/[^a-zA-Z0-9_-]/g, '') || 'anon';
  return `modulku_quota_${safeUid}_${date}`;
}

function readLocalQuotaCount(uid: string | undefined, date: string): number {
  try {
    const raw = window.localStorage.getItem(getLocalQuotaKey(uid, date));
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(MODUL_DAILY_QUOTA, Math.round(parsed));
  } catch {
    return 0;
  }
}

function writeLocalQuotaCount(uid: string | undefined, date: string, count: number): void {
  try {
    const safeCount = Math.max(0, Math.min(MODUL_DAILY_QUOTA, Math.round(count)));
    window.localStorage.setItem(getLocalQuotaKey(uid, date), String(safeCount));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

const SAMPLE_FORM_DATA: ModulFormData = {
  namaPenyusun: 'Budi, S.Pd.',
  nipPenyusun: '19850412 201001 1 015',
  namaSekolah: 'SD Negeri 06 Nyiur Melambai',
  namaKepalaSekolah: 'Drs. Ahmad Suryadi, M.Pd.',
  nipKepalaSekolah: '19680915 199403 1 008',
  tahunPenyusunan: '2026/2027',
  semester: 'Ganjil',
  faseKelas: 'Fase B - Kelas 4',
  mataPelajaran: 'IPAS (Ilmu Pengetahuan Alam dan Sosial)',
  bab: 'Bab 4 — Mengenal Siklus Air',
  topikMateri: 'Siklus Air dan Pentingnya Menjaga Kelestarian Air Bersih',
  alokasiWaktu: '2 x 35 Menit (1 Pertemuan)',
  modelPembelajaran: 'Problem-Based Learning (PBL)',
  profilPancasila: ['Bernalar Kritis', 'Bergotong Royong', 'Kreatif'],
  tujuanPembelajaran:
    'Melalui pengamatan model siklus air dan diskusi kelompok, peserta didik mampu menguraikan tahapan siklus air (evaporasi, kondensasi, presipitasi) serta merancang tindakan nyata menghemat air di lingkungan sekolah dan rumah.',
  catatanTambahan:
    'Tersedia LCD proyektor, papan tulis, dan alat peraga sederhana (toples kaca, air hangat, es batu). Jumlah siswa 28 anak dengan gaya belajar beragam.',
};

function buildDefaultsWithSettings(settings?: SchoolSettings): ModulFormData {
  return {
    ...DEFAULT_FORM_DATA,
    namaSekolah: settings?.schoolName?.trim() || DEFAULT_FORM_DATA.namaSekolah,
    namaKepalaSekolah: settings?.principalName?.trim() || DEFAULT_FORM_DATA.namaKepalaSekolah,
    nipKepalaSekolah: settings?.principalNip?.trim() || DEFAULT_FORM_DATA.nipKepalaSekolah,
    tahunPenyusunan: settings?.academicYear?.trim() || DEFAULT_FORM_DATA.tahunPenyusunan,
    semester: settings?.semester || DEFAULT_FORM_DATA.semester,
  };
}

function loadInitialDraft(settings?: SchoolSettings): {
  formData: ModulFormData;
  markdown: string;
} {
  const baseDefaults = buildDefaultsWithSettings(settings);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { formData: baseDefaults, markdown: '' };
    const parsed = JSON.parse(raw) as {
      formData?: Record<string, unknown>;
      markdown?: unknown;
    };
    const fd = parsed.formData && typeof parsed.formData === 'object' ? parsed.formData : {};
    const str = (key: keyof ModulFormData, fallback: string) =>
      typeof fd[key] === 'string' ? (fd[key] as string) : fallback;

    const faseKelas = FASE_KELAS_OPTIONS.includes(fd.faseKelas as ModulFormData['faseKelas'])
      ? (fd.faseKelas as ModulFormData['faseKelas'])
      : baseDefaults.faseKelas;

    const semester = SEMESTER_OPTIONS.includes(fd.semester as ModulFormData['semester'])
      ? (fd.semester as ModulFormData['semester'])
      : baseDefaults.semester;

    const modelPembelajaran = MODEL_PEMBELAJARAN_OPTIONS.includes(
      fd.modelPembelajaran as ModulFormData['modelPembelajaran']
    )
      ? (fd.modelPembelajaran as ModulFormData['modelPembelajaran'])
      : baseDefaults.modelPembelajaran;

    const profilPancasila = Array.isArray(fd.profilPancasila)
      ? fd.profilPancasila.filter((item): item is string => typeof item === 'string')
      : baseDefaults.profilPancasila;

    return {
      formData: {
        namaPenyusun: str('namaPenyusun', baseDefaults.namaPenyusun),
        nipPenyusun: str('nipPenyusun', baseDefaults.nipPenyusun),
        namaSekolah: str('namaSekolah', baseDefaults.namaSekolah) || baseDefaults.namaSekolah,
        namaKepalaSekolah: str('namaKepalaSekolah', baseDefaults.namaKepalaSekolah),
        nipKepalaSekolah: str('nipKepalaSekolah', baseDefaults.nipKepalaSekolah),
        tahunPenyusunan: str('tahunPenyusunan', baseDefaults.tahunPenyusunan) || baseDefaults.tahunPenyusunan,
        semester,
        faseKelas,
        mataPelajaran: str('mataPelajaran', baseDefaults.mataPelajaran),
        bab: str('bab', baseDefaults.bab),
        topikMateri: str('topikMateri', baseDefaults.topikMateri),
        alokasiWaktu: str('alokasiWaktu', baseDefaults.alokasiWaktu) || baseDefaults.alokasiWaktu,
        modelPembelajaran,
        profilPancasila,
        tujuanPembelajaran: str('tujuanPembelajaran', baseDefaults.tujuanPembelajaran),
        catatanTambahan: str('catatanTambahan', baseDefaults.catatanTambahan),
      },
      markdown: typeof parsed.markdown === 'string' ? parsed.markdown : '',
    };
  } catch {
    return { formData: baseDefaults, markdown: '' };
  }
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  );
}

interface ModulKuViewProps {
  settings?: SchoolSettings;
  hasExistingSettings?: boolean;
  teachersList?: TeacherItem[];
  defaultTeacherName?: string;
  modulArchives?: ModulArchiveItem[];
  isAdmin?: boolean;
  uid?: string;
}

export const ModulKuView: React.FC<ModulKuViewProps> = ({
  settings,
  hasExistingSettings = false,
  teachersList = [],
  defaultTeacherName = '',
  modulArchives = [],
  isAdmin = false,
  uid,
}) => {
  const { showToast } = useToast();
  const initialDraft = useRef(loadInitialDraft(settings));
  const [formData, setFormData] = useState<ModulFormData>(initialDraft.current.formData);
  const [markdown, setMarkdown] = useState<string>(initialDraft.current.markdown);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isArchiving, setIsArchiving] = useState<boolean>(false);
  const [archiveModalOpen, setArchiveModalOpen] = useState<boolean>(false);
  const [archiveSearch, setArchiveSearch] = useState<string>('');
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [resetNonce, setResetNonce] = useState<number>(0);
  const [quotaDate, setQuotaDate] = useState<string>(() => getLocalDateISO());
  const [usedCountToday, setUsedCountToday] = useState<number>(() =>
    readLocalQuotaCount(uid, getLocalDateISO())
  );

  const remainingQuota = Math.max(0, MODUL_DAILY_QUOTA - usedCountToday);

  const abortControllerRef = useRef<AbortController | null>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  const filteredArchives = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    if (!q) return modulArchives;
    return modulArchives.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.mataPelajaran.toLowerCase().includes(q) ||
        item.faseKelas.toLowerCase().includes(q) ||
        item.topikMateri.toLowerCase().includes(q) ||
        item.bab.toLowerCase().includes(q) ||
        item.authorName.toLowerCase().includes(q)
    );
  }, [modulArchives, archiveSearch]);

  // Deteksi otomatis pergantian hari agar kuota otomatis reset menjadi 5 saat berganti tanggal
  useEffect(() => {
    const syncDate = () => {
      const today = getLocalDateISO();
      setQuotaDate((prev) => (prev === today ? prev : today));
    };

    const intervalId = window.setInterval(syncDate, 60000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncDate();
      }
    };
    window.addEventListener('focus', syncDate);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncDate);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Sinkronkan kuota harian ModulKu dengan Firestore + fallback localStorage
  useEffect(() => {
    const cached = readLocalQuotaCount(uid, quotaDate);
    setUsedCountToday(cached);

    const safeUid = (uid || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeUid) return;

    const quotaDocId = `${safeUid}_${quotaDate}`;
    const quotaDocRef = doc(db, 'modul_quotas', quotaDocId);
    const unsubscribe = subscribeFirestoreDoc({
      collectionName: 'modul_quotas',
      docId: quotaDocId,
      ref: quotaDocRef,
      onNext: (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const cloudUsed =
            typeof data.usedCount === 'number' && Number.isFinite(data.usedCount)
              ? Math.max(0, Math.min(MODUL_DAILY_QUOTA, Math.round(data.usedCount)))
              : 0;
          setUsedCountToday(cloudUsed);
          writeLocalQuotaCount(safeUid, quotaDate, cloudUsed);
        } else if (!snap.metadata.fromCache) {
          setUsedCountToday(0);
          writeLocalQuotaCount(safeUid, quotaDate, 0);
        }
      },
      onError: (err) => {
        console.warn('Pemantauan kuota ModulKu menggunakan cache lokal:', err);
      },
    });

    return () => {
      unsubscribe();
    };
  }, [uid, quotaDate]);

  // Sinkronkan identitas sekolah saat pengaturan cloud masuk dan nilai saat ini masih kosong atau bawaan default
  useEffect(() => {
    if (!settings) return;
    setFormData((prev) => {
      const next = { ...prev };
      let changed = false;
      const incomingSchool = settings.schoolName?.trim();
      if (
        incomingSchool &&
        (!prev.namaSekolah.trim() ||
          (hasExistingSettings && prev.namaSekolah.trim() === DEFAULT_SCHOOL_SETTINGS.schoolName))
      ) {
        if (prev.namaSekolah !== incomingSchool) {
          next.namaSekolah = incomingSchool;
          changed = true;
        }
      }
      if (!prev.namaKepalaSekolah.trim() && settings.principalName?.trim()) {
        next.namaKepalaSekolah = settings.principalName.trim();
        changed = true;
      }
      if (!prev.nipKepalaSekolah.trim() && settings.principalNip?.trim()) {
        next.nipKepalaSekolah = settings.principalNip.trim();
        changed = true;
      }
      if (
        settings.academicYear?.trim() &&
        (!prev.tahunPenyusunan.trim() ||
          (hasExistingSettings && prev.tahunPenyusunan.trim() === DEFAULT_FORM_DATA.tahunPenyusunan))
      ) {
        if (prev.tahunPenyusunan !== settings.academicYear.trim()) {
          next.tahunPenyusunan = settings.academicYear.trim();
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [settings, hasExistingSettings]);

  // Auto-isi nama & NIP penyusun dari Data PTK bila kolom penyusun masih kosong
  useEffect(() => {
    setFormData((prev) => {
      if (prev.namaPenyusun.trim()) return prev;
      const normalizedName = (defaultTeacherName || '').trim().toLowerCase();
      const matchedPtk = normalizedName
        ? teachersList.find(
            (t) =>
              t.isActive &&
              (t.name || '').trim().toLowerCase() === normalizedName
          )
        : undefined;

      const resolvedName =
        (matchedPtk?.name || '').trim() ||
        ((defaultTeacherName || '').trim() &&
        (defaultTeacherName || '').trim().toLowerCase() !== 'guru / admin'
          ? (defaultTeacherName || '').trim()
          : '');
      const resolvedNip = (matchedPtk?.nip || '').trim();

      if (!resolvedName && !resolvedNip) return prev;
      return {
        ...prev,
        namaPenyusun: resolvedName || prev.namaPenyusun,
        nipPenyusun: prev.nipPenyusun.trim() || resolvedNip,
      };
    });
  }, [teachersList, defaultTeacherName]);

  // Debounced localStorage draft save so high-frequency streaming stays smooth
  useEffect(() => {
    const delay = isGenerating ? 450 : 120;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ formData, markdown })
        );
      } catch {
        // Ignore storage quota or private mode errors
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [formData, markdown, isGenerating]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleUseSampleData = () => {
    setFormData({
      ...SAMPLE_FORM_DATA,
      namaSekolah: settings?.schoolName?.trim() || SAMPLE_FORM_DATA.namaSekolah,
      namaKepalaSekolah: settings?.principalName?.trim() || SAMPLE_FORM_DATA.namaKepalaSekolah,
      nipKepalaSekolah: settings?.principalNip?.trim() || SAMPLE_FORM_DATA.nipKepalaSekolah,
    });
    setValidationError(null);
    setApiError(null);
    setResetNonce((n) => n + 1);
  };

  const handleReset = () => {
    if (isGenerating && abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setFormData(buildDefaultsWithSettings(settings));
    setMarkdown('');
    setValidationError(null);
    setApiError(null);
    setIsGenerating(false);
    setResetNonce((n) => n + 1);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const handleCancelStream = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
  };

  const handleArchiveModul = async () => {
    if (isGenerating || isArchiving) return;
    if (!markdown.trim()) {
      showToast('Susun modul ajar terlebih dahulu sebelum mengarsipkan.', 'info');
      return;
    }
    if (!uid) {
      showToast('Sesi pengguna tidak ditemukan. Muat ulang halaman lalu coba kembali.', 'error');
      return;
    }

    setIsArchiving(true);
    try {
      const mapelLabel = formData.mataPelajaran.trim() || 'Modul Ajar';
      const topicLabel = formData.topikMateri.trim() || formData.bab.trim() || formData.faseKelas;
      const archiveTitle = `${mapelLabel} — ${topicLabel}`.slice(0, 200);
      await createModulArchiveInFirestore({
        title: archiveTitle,
        mataPelajaran: mapelLabel,
        faseKelas: formData.faseKelas,
        semester: formData.semester === 'Genap' ? 'Genap' : 'Ganjil',
        academicYear: formData.tahunPenyusunan || settings?.academicYear || '2026/2027',
        bab: formData.bab.trim(),
        topikMateri: formData.topikMateri.trim() || topicLabel,
        authorName: formData.namaPenyusun.trim() || defaultTeacherName || 'Guru SD',
        formDataJson: JSON.stringify(formData),
        markdown,
        uid,
      });
      showToast('Modul ajar berhasil diarsipkan dan tersimpan di cloud.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal mengarsipkan modul: ${err.message}` : 'Gagal mengarsipkan modul.',
        'error'
      );
    } finally {
      setIsArchiving(false);
    }
  };

  const handleOpenArchiveItem = (item: ModulArchiveItem) => {
    if (isGenerating) {
      showToast('Hentikan proses penyusunan modul yang sedang berjalan sebelum membuka arsip.', 'info');
      return;
    }
    const baseDefaults = buildDefaultsWithSettings(settings);
    let parsedForm: ModulFormData = {
      ...baseDefaults,
      namaPenyusun: item.authorName || baseDefaults.namaPenyusun,
      mataPelajaran: item.mataPelajaran || baseDefaults.mataPelajaran,
      bab: item.bab || '',
      topikMateri: item.topikMateri || '',
      tahunPenyusunan: item.academicYear || baseDefaults.tahunPenyusunan,
      semester: item.semester === 'Genap' ? 'Genap' : 'Ganjil',
      faseKelas: FASE_KELAS_OPTIONS.includes(item.faseKelas as ModulFormData['faseKelas'])
        ? (item.faseKelas as ModulFormData['faseKelas'])
        : baseDefaults.faseKelas,
    };

    if (item.formDataJson) {
      try {
        const raw = JSON.parse(item.formDataJson) as Partial<ModulFormData>;
        parsedForm = {
          ...parsedForm,
          ...raw,
          semester: raw.semester === 'Genap' ? 'Genap' : raw.semester === 'Ganjil' ? 'Ganjil' : parsedForm.semester,
          faseKelas: FASE_KELAS_OPTIONS.includes(raw.faseKelas as ModulFormData['faseKelas'])
            ? (raw.faseKelas as ModulFormData['faseKelas'])
            : parsedForm.faseKelas,
          modelPembelajaran: MODEL_PEMBELAJARAN_OPTIONS.includes(
            raw.modelPembelajaran as ModulFormData['modelPembelajaran']
          )
            ? (raw.modelPembelajaran as ModulFormData['modelPembelajaran'])
            : parsedForm.modelPembelajaran,
          profilPancasila: Array.isArray(raw.profilPancasila)
            ? raw.profilPancasila.filter((p): p is string => typeof p === 'string')
            : parsedForm.profilPancasila,
        };
      } catch {
        // Fallback to metadata fields constructed above
      }
    }

    setFormData(parsedForm);
    setMarkdown(item.markdown || '');
    setValidationError(null);
    setApiError(null);
    setResetNonce((n) => n + 1);
    setArchiveModalOpen(false);
    showToast(`Arsip modul "${item.title}" berhasil dibuka.`, 'success');
  };

  const handleDeleteArchiveItem = (item: ModulArchiveItem) => {
    setConfirmState({
      open: true,
      title: 'Hapus Arsip Modul',
      message: (
        <>
          Hapus arsip modul <strong>{item.title}</strong> ({item.faseKelas}) dari daftar arsip sekolah?
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus',
          variant: 'danger',
          onClick: async () => {
            try {
              await deleteModulArchiveInFirestore(item.id);
              showToast('Arsip modul berhasil dihapus.', 'info');
            } catch (err) {
              showToast(
                err instanceof Error ? `Gagal menghapus arsip: ${err.message}` : 'Gagal menghapus arsip modul.',
                'error'
              );
            }
          },
        },
      ],
    });
  };

  const validateForm = (data: ModulFormData): string | null => {
    if (!data.namaPenyusun.trim()) return 'Nama Guru wajib diisi.';
    if (!data.namaSekolah.trim()) return 'Nama Sekolah (SD) wajib diisi.';
    if (!data.mataPelajaran.trim()) return 'Mata Pelajaran wajib dipilih atau diisi.';
    if (!data.topikMateri.trim()) return 'Topik / Materi Pokok wajib diisi.';
    if (!data.alokasiWaktu.trim()) return 'Alokasi Waktu wajib diisi.';
    return null;
  };

  const requestJsonFallback = async (
    url: string,
    signal: AbortSignal
  ): Promise<{ handled: boolean; error?: string }> => {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ ...formData, stream: false }),
      signal,
    });
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html') || response.status === 404 || response.status === 405) {
      return { handled: false };
    }
    if (!response.ok) {
      if (contentType.includes('application/json')) {
        const errJson = (await response.json()) as { error?: string };
        return {
          handled: true,
          error:
            errJson.error ||
            `Server mengembalikan status ${response.status} saat menyusun modul.`,
        };
      }
      return {
        handled: true,
        error: `Server tidak dapat menyusun modul (HTTP ${response.status}). Silakan coba kembali.`,
      };
    }
    if (!contentType.includes('application/json')) {
      return { handled: false };
    }
    const payload = (await response.json()) as { markdown?: string; error?: string };
    if (payload.error) {
      return { handled: true, error: payload.error };
    }
    if (typeof payload.markdown === 'string' && payload.markdown.trim()) {
      setMarkdown(sanitizeModulMarkdown(payload.markdown));
      return { handled: true };
    }
    return {
      handled: true,
      error: 'Model tidak menghasilkan teks modul. Silakan coba kembali.',
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) return;

    const activeDate = getLocalDateISO();
    if (activeDate !== quotaDate) {
      setQuotaDate(activeDate);
    }
    const currentUsed =
      activeDate === quotaDate ? usedCountToday : readLocalQuotaCount(uid, activeDate);
    if (MODUL_DAILY_QUOTA - currentUsed <= 0) {
      setValidationError(
        `Kuota pembuatan modul ajar hari ini (${MODUL_DAILY_QUOTA} modul per hari) telah habis. Silakan coba kembali besok.`
      );
      return;
    }

    const err = validateForm(formData);
    if (err) {
      setValidationError(err);
      return;
    }

    let quotaConsumedForRun = false;
    const consumeQuotaOnce = () => {
      if (quotaConsumedForRun) return;
      quotaConsumedForRun = true;
      const nextCount = Math.min(MODUL_DAILY_QUOTA, currentUsed + 1);
      setUsedCountToday(nextCount);
      writeLocalQuotaCount(uid, activeDate, nextCount);
      if (uid) {
        void recordModulKuGenerationInFirestore({
          uid,
          date: activeDate,
          fallbackUsedCount: nextCount,
          dailyLimit: MODUL_DAILY_QUOTA,
        });
      }
    };

    setValidationError(null);
    setApiError(null);
    setMarkdown('');
    setIsGenerating(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (window.innerWidth < 1024 && previewContainerRef.current) {
      previewContainerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    const candidateUrls = getCandidateApiUrls('/api/generate-modul');
    let lastErrorMessage = '';

    try {
      for (const apiUrl of candidateUrls) {
        if (controller.signal.aborted) return;

        let response: Response;
        try {
          response = await fetch(apiUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'text/event-stream, application/json',
            },
            body: JSON.stringify({ ...formData, stream: true }),
            signal: controller.signal,
          });
        } catch (fetchErr) {
          if (isAbortError(fetchErr) || controller.signal.aborted) {
            return;
          }
          if (!lastErrorMessage) {
            lastErrorMessage =
              'Gagal terhubung ke server penyusun modul. Jika berjalan di Cloudflare Workers/Pages, pastikan fungsi /api dan secret GEMINI_API_KEY sudah aktif.';
          }
          continue;
        }

        const contentType = (response.headers.get('content-type') || '').toLowerCase();

        if (!response.ok) {
          if (contentType.includes('application/json')) {
            try {
              const errJson = (await response.json()) as { error?: string };
              if (errJson.error) {
                if (response.status === 404 && apiUrl === '/api/generate-modul' && candidateUrls.length > 1) {
                  lastErrorMessage = errJson.error;
                  continue;
                }
                setApiError(errJson.error);
                return;
              }
            } catch {
              // ignore JSON parse failure
            }
          }

          if (
            response.status === 404 ||
            response.status === 405 ||
            contentType.includes('text/html')
          ) {
            lastErrorMessage = `Endpoint penyusunan modul tidak tersedia di alamat ini (HTTP ${response.status}). Pastikan konfigurasi Worker/Pages Functions dan secret GEMINI_API_KEY aktif.`;
            continue;
          }

          // Coba mode JSON non-streaming untuk status proxy/gateway seperti 502/503/504
          try {
            const fallbackResult = await requestJsonFallback(apiUrl, controller.signal);
            if (fallbackResult.handled) {
              if (fallbackResult.error) {
                lastErrorMessage = fallbackResult.error;
                continue;
              }
              consumeQuotaOnce();
              return;
            }
          } catch (fbErr) {
            if (isAbortError(fbErr) || controller.signal.aborted) return;
          }

          lastErrorMessage =
            response.status === 504 || response.status === 502
              ? 'Server membutuhkan waktu terlalu lama untuk merespons. Silakan coba kembali.'
              : `Server mengembalikan status HTTP ${response.status}. Silakan coba kembali.`;
          continue;
        }

        // Jika hosting statis mengembalikan index.html dengan status 200 (SPA rewrite)
        if (contentType.includes('text/html')) {
          lastErrorMessage =
            'Layanan /api/generate-modul tidak aktif pada domain statis ini. Pastikan deploy Cloudflare menggunakan wrangler.jsonc / Pages Functions serta mengisi GEMINI_API_KEY.';
          continue;
        }

        // Jika server langsung mengembalikan JSON
        if (contentType.includes('application/json')) {
          const payload = (await response.json()) as { markdown?: string; error?: string };
          if (payload.error) {
            setApiError(payload.error);
            return;
          }
          if (typeof payload.markdown === 'string' && payload.markdown.trim()) {
            setMarkdown(sanitizeModulMarkdown(payload.markdown));
            consumeQuotaOnce();
            return;
          }
          lastErrorMessage = 'Tidak ada teks modul yang diterima dari server.';
          continue;
        }

        const reader = response.body?.getReader();
        if (!reader) {
          const fallbackResult = await requestJsonFallback(apiUrl, controller.signal);
          if (fallbackResult.handled) {
            if (fallbackResult.error) {
              setApiError(fallbackResult.error);
            } else {
              consumeQuotaOnce();
            }
            return;
          }
          continue;
        }

        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let receivedAnyChunk = false;
        let receivedDone = false;
        let receivedError = false;
        let serverErrorMessage = '';

        const processSseEvent = (rawEvent: string) => {
          const lines = rawEvent.split('\n');
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;

            try {
              const parsed = JSON.parse(jsonStr) as {
                type: 'chunk' | 'done' | 'error' | 'reset';
                text?: string;
                message?: string;
              };

              if (parsed.type === 'reset') {
                receivedAnyChunk = false;
                setMarkdown('');
              } else if (parsed.type === 'chunk' && parsed.text) {
                receivedAnyChunk = true;
                setMarkdown((prev) => prev + parsed.text);
              } else if (parsed.type === 'done') {
                receivedDone = true;
                setMarkdown((prev) => sanitizeModulMarkdown(prev));
              } else if (parsed.type === 'error') {
                receivedError = true;
                serverErrorMessage =
                  parsed.message || 'Terjadi kesalahan saat menyusun Modul Ajar.';
              }
            } catch {
              // ignore malformed SSE fragment
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          buffer = buffer.replace(/\r\n/g, '\n');
          const events = buffer.split('\n\n');
          buffer = events.pop() ?? '';

          for (const rawEvent of events) {
            processSseEvent(rawEvent);
          }
        }

        const trailing = decoder.decode();
        if (trailing) {
          buffer += trailing;
        }
        if (buffer.trim()) {
          processSseEvent(buffer);
        }

        if (controller.signal.aborted) {
          return;
        }

        if (receivedError) {
          setApiError(serverErrorMessage);
          return;
        }

        if (receivedDone) {
          consumeQuotaOnce();
          return;
        }

        if (!receivedAnyChunk) {
          // Proxy mungkin mem-buffer/memotong SSE: coba ulang sekali dengan mode JSON non-streaming
          const fallbackResult = await requestJsonFallback(apiUrl, controller.signal);
          if (fallbackResult.handled) {
            if (fallbackResult.error) {
              setApiError(fallbackResult.error);
            } else {
              consumeQuotaOnce();
            }
            return;
          }
          lastErrorMessage =
            'Tidak ada respons yang diterima dari server. Silakan coba klik "Buat Modul Ajar Sekarang" kembali.';
          continue;
        }

        setApiError(
          'Koneksi terputus sebelum modul selesai ditulis sepenuhnya. Sebagian teks sudah tersimpan; Anda dapat menyalin, menyuntingnya di tab Edit Teks, atau klik "Buat Modul Ajar Sekarang" untuk mengulang.'
        );
        return;
      }

      setApiError(
        lastErrorMessage ||
          'Tidak dapat terhubung ke layanan penyusun modul. Periksa koneksi internet lalu coba kembali.'
      );
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) {
        return;
      }
      setApiError(
        'Koneksi ke server terputus. Pastikan koneksi internet stabil lalu coba kembali.'
      );
    } finally {
      abortControllerRef.current = null;
      setIsGenerating(false);
    }
  };

  return (
    <div className="print-card modulku-shell bg-slate-50 text-slate-900 flex flex-col rounded-2xl overflow-hidden border border-sky-200/80 shadow-xs print:border-0 print:rounded-none print:shadow-none print:overflow-visible print:bg-white">
      {/* Header Aplikasi dengan Logo Sekolah */}
      <header className="no-print bg-[linear-gradient(132deg,#0B2D48_0%,#155E8E_55%,#0D9488_100%)] text-white border-b border-sky-900/20">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-white/95 border border-white/30 p-1 flex items-center justify-center shrink-0 shadow-xs">
              <img
                src={getSchoolLogoSrc(settings)}
                alt="Logo Sekolah"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-white truncate">
                ModulKu
              </h1>
              <p className="text-[11px] text-sky-100/90 truncate">
                {formData.namaSekolah || settings?.schoolName || 'Sekolah Dasar'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setArchiveModalOpen(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-amber-200/90 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            >
              <Archive className="h-3.5 w-3.5 shrink-0" />
              <span>Arsip Modul ({modulArchives.length})</span>
            </button>

            <button
              type="button"
              disabled={isGenerating}
              onClick={handleUseSampleData}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ClipboardPen className="h-3.5 w-3.5 shrink-0" />
              <span>Isi Contoh</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </header>

      {/* Sub-header Konteks Singkat (Desktop & Mobile) */}
      <div className="no-print bg-sky-950 text-sky-100 border-b border-sky-900">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs sm:text-sm">
          <p className="font-medium text-sky-50">
            Kurikulum Merdeka Sekolah Dasar (Fase A, B, dan C)
          </p>
          <div className="flex flex-col sm:items-end gap-1.5">
            <p className="text-sky-200/90 text-xs sm:whitespace-nowrap">
              Informasi Umum · Komponen Inti · LKPD &amp; Lampiran
            </p>
            <p className="inline-block w-fit rounded-md bg-white px-2.5 py-0.5 text-xs font-bold text-rose-700 shadow-xs sm:whitespace-nowrap tabular-nums">
              Limit Modul : {MODUL_DAILY_QUOTA} Modul /hari (Sisa hari ini: {remainingQuota} Modul)
            </p>
          </div>
        </div>
      </div>

      {/* Konten Utama Dua Kolom */}
      <main className="print-container flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 print:p-0">
        <div className="grid grid-cols-1 lg:grid-cols-[430px_1fr] xl:grid-cols-[470px_1fr] gap-6 items-start print:block">
          <TeacherFormPanel
            formData={formData}
            onChange={(updated) => {
              setFormData(updated);
              if (validationError) setValidationError(null);
            }}
            onSubmit={handleSubmit}
            onCancelStream={handleCancelStream}
            isGenerating={isGenerating}
            validationError={validationError}
            resetNonce={resetNonce}
            teachersList={teachersList}
            remainingQuota={remainingQuota}
            dailyQuotaLimit={MODUL_DAILY_QUOTA}
          />

          <div ref={previewContainerRef} className="min-w-0">
            <ModulPreviewPanel
              markdown={markdown}
              onMarkdownChange={setMarkdown}
              isGenerating={isGenerating}
              errorMessage={apiError}
              formData={formData}
              settings={settings}
              onUseSampleData={handleUseSampleData}
              onArchiveModul={handleArchiveModul}
              isArchiving={isArchiving}
            />
          </div>
        </div>
      </main>

      {/* Modal Arsip Modul Ajar */}
      {archiveModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modul-archive-modal-title"
        >
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Archive className="h-5 w-5 text-amber-600" />
                <div>
                  <h3 id="modul-archive-modal-title" className="text-base font-bold text-slate-900">
                    Arsip Modul Ajar ({modulArchives.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Buka kembali, sunting, atau cetak modul ajar yang sudah pernah diarsipkan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setArchiveModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup modal arsip modul"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-slate-100 px-5 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={archiveSearch}
                  onChange={(e) => setArchiveSearch(e.target.value)}
                  placeholder="Cari judul modul, mata pelajaran, fase/kelas, topik, atau nama penyusun..."
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {filteredArchives.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
                  <Archive className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-700">
                    {modulArchives.length === 0
                      ? 'Belum ada modul ajar yang diarsipkan'
                      : 'Tidak ada arsip modul yang cocok dengan pencarian'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {modulArchives.length === 0
                      ? 'Setelah modul selesai dibuat, klik tombol "Arsipkan Modul" pada bilah pratinjau agar tersimpan.'
                      : 'Coba ubah kata kunci pencarian Anda.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredArchives.map((item) => {
                    const canDelete = isAdmin || (Boolean(uid) && item.createdBy === uid);
                    const dateText = item.updatedAtMs
                      ? formatIndonesianDate(
                          new Date(item.updatedAtMs).toISOString().slice(0, 10)
                        )
                      : '-';
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-blue-300 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <h4 className="truncate text-sm font-bold text-slate-900">
                            {item.title}
                          </h4>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                            <span className="font-semibold text-blue-800">{item.faseKelas}</span>
                            <span>{item.mataPelajaran}</span>
                            <span>
                              Sem. {item.semester} · TA {item.academicYear}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500">
                            Penyusun: <strong className="text-slate-700">{item.authorName}</strong> · Diarsipkan: {dateText}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenArchiveItem(item)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-900 px-3 text-xs font-semibold text-white hover:bg-blue-800 transition-colors cursor-pointer"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            <span>Buka Modul</span>
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteArchiveItem(item)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
                              title="Hapus arsip modul"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        buttons={confirmState.buttons}
        onClose={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
};
