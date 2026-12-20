import React from 'react';
import { signOut } from 'firebase/auth';
import { auth, firebaseConfig, FIRESTORE_DATABASE_ID } from '../firebase';
import { canTriggerChunkRetry, performHardAutoRefresh } from '../utils/autoRefresh';
import { formatAppErrorMessage } from '../utils/errorFormatter';
import { isDynamicImportError } from '../utils/lazyWithRetry';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
  isChunkError: boolean;
  resetting: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuotaError: false,
      isChunkError: false,
      resetting: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'Terjadi kesalahan pada aplikasi.';
    const isChunkError = isDynamicImportError(error);
    const readable = isChunkError
      ? 'Halaman yang dipilih gagal dimuat karena pembaruan aplikasi atau gangguan koneksi sesaat. Silakan muat ulang halaman.'
      : formatAppErrorMessage(error, 'Terjadi kesalahan pada aplikasi.');
    const lowerRaw = raw.toLowerCase();
    const isQuotaError =
      lowerRaw.includes('quota exceeded') ||
      lowerRaw.includes('quota limit exceeded') ||
      lowerRaw.includes('free daily read units') ||
      lowerRaw.includes('resource-exhausted');
    return {
      hasError: true,
      message: readable,
      isQuotaError,
      isChunkError,
      resetting: false,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary:', error, info);
    if (isDynamicImportError(error) && canTriggerChunkRetry()) {
      void performHardAutoRefresh({ delayMs: 0, unregisterSw: true });
    }
  }

  handleResetAndRecover = async () => {
    this.setState({ resetting: true });
    try {
      await signOut(auth).catch(() => {});
    } finally {
      await performHardAutoRefresh({ delayMs: 0, unregisterSw: true });
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const quotaUpgradeUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;

    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-navy-900">
            {this.state.isChunkError
              ? 'Modul Halaman Perlu Dimuat Ulang'
              : 'Terjadi Kendala Koneksi atau Izin Data'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{this.state.message}</p>
          {this.state.isQuotaError && (
            <p className="mt-3 text-xs leading-relaxed text-amber-800">
              Kuota gratis harian Firestore (Spark plan — Enterprise edition) telah tercapai dan akan direset otomatis besok (00.00 PT). Lihat rincian kuota di{' '}
              <a
                href="https://firebase.google.com/pricing#cloud-firestore"
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline"
              >
                Harga Cloud Firestore
              </a>{' '}
              atau tinjau database di{' '}
              <a
                href={quotaUpgradeUrl}
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline"
              >
                Firebase Console
              </a>
              .
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void performHardAutoRefresh({ delayMs: 0, unregisterSw: true })}
              className="h-10 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800"
            >
              Muat Ulang Aplikasi
            </button>
            <button
              type="button"
              disabled={this.state.resetting}
              onClick={this.handleResetAndRecover}
              className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {this.state.resetting ? 'Membersihkan...' : 'Reset Cache & Keluar Sesi'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
