function extractPlainObjectErrorText(err: unknown): string {
  if (!err || typeof err !== 'object') return '';
  const obj = err as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof obj.code === 'string' && obj.code.trim()) parts.push(obj.code.trim());
  if (typeof obj.message === 'string' && obj.message.trim()) parts.push(obj.message.trim());
  if (typeof obj.error === 'string' && obj.error.trim()) parts.push(obj.error.trim());
  else if (obj.error && typeof obj.error === 'object') {
    const nested = extractPlainObjectErrorText(obj.error);
    if (nested) parts.push(nested);
  }
  if (typeof obj.details === 'string' && obj.details.trim()) parts.push(obj.details.trim());
  if (typeof obj.hint === 'string' && obj.hint.trim()) parts.push(obj.hint.trim());
  return parts.join(' ').trim();
}

export function formatAppErrorMessage(err: unknown, fallback: string): string {
  const objMsg = extractPlainObjectErrorText(err);
  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : objMsg;
  const trimmed = rawMsg.trim();
  if (!trimmed) return fallback;

  let innerError = trimmed;
  let pathHint = '';

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: unknown;
        path?: unknown;
        operationType?: unknown;
      };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        innerError = parsed.error.trim();
      }
      if (typeof parsed.path === 'string' && parsed.path.trim()) {
        pathHint = parsed.path.trim();
      }
    } catch {
      // Keep raw string if not valid JSON
    }
  }

  const lower = innerError.toLowerCase();

  if (
    lower.includes('42501') ||
    lower.includes('permission denied for table') ||
    lower.includes('backup_records')
  ) {
    return 'Izin akses tabel cadangan Supabase (backup_records) belum aktif. Jalankan GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.backup_records TO anon, authenticated di Supabase SQL Editor.';
  }

  if (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('insufficient permissions')
  ) {
    if (pathHint.includes('kokurikuler')) {
      return 'Izin penyimpanan Kokurikuler ditolak oleh server. Pastikan Anda login dengan akun Google terverifikasi dan coba muat ulang halaman.';
    }
    if (pathHint.includes('academic_supervisions')) {
      return 'Izin akses Supervisi Akademik ditolak oleh server. Pastikan akun Anda terdaftar aktif sebagai Kepala Sekolah / Operator / Admin Utama untuk kelola instrumen, atau akun Guru aktif untuk melihat rekapitulasi milik sendiri.';
    }
    if (pathHint.includes('meeting_minutes')) {
      return 'Izin akses Notulen Rapat ditolak oleh server. Pastikan akun Anda aktif di Pengaturan Sekolah > Akun Guru (dan hanya pembuat notulen atau Admin/Kepala Sekolah/Operator yang dapat mengubah atau menghapus notulen orang lain).';
    }
    if (pathHint.includes('school_letter')) {
      return 'Izin akses berkas Administrasi Surat ditolak oleh server. Penambahan, pengeditan, dan penghapusan surat hanya dapat dilakukan oleh Admin Sekolah.';
    }
    return 'Izin akses data ditolak oleh server. Pastikan Anda sudah masuk dengan akun terdaftar yang memiliki hak akses.';
  }

  if (
    lower.includes('not-found') ||
    lower.includes('no document to update') ||
    lower.includes('not_found')
  ) {
    return 'Dokumen data belum ditemukan di server (cache lokal tidak sinkron). Silakan coba simpan ulang atau muat ulang halaman.';
  }

  if (lower.includes('unauthenticated') || lower.includes('auth/user-token-expired')) {
    return 'Sesi masuk Anda telah berakhir. Silakan keluar lalu masuk kembali dengan akun Google.';
  }

  if (
    lower.includes('client is offline') ||
    lower.includes('unavailable') ||
    lower.includes('network-request-failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('fetch failed')
  ) {
    return 'Koneksi ke server terganggu atau perangkat sedang offline. Periksa koneksi internet Anda lalu coba kembali.';
  }

  if (
    lower.includes('resource-exhausted') ||
    lower.includes('quota limit exceeded') ||
    lower.includes('quota exceeded') ||
    lower.includes('free daily read units') ||
    lower.includes('too many requests') ||
    lower.includes('429')
  ) {
    return 'Kuota baca/tulis harian Firestore telah tercapai (direset besok pukul 00.00 waktu Pacific / ~15.00 WIB). Data tersimpan lokal (cache) tetap dapat diakses.';
  }

  if (
    lower.includes('deadline-exceeded') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('504')
  ) {
    return 'Waktu koneksi ke server habis. Silakan periksa kestabilan internet Anda dan coba kembali.';
  }

  if (lower.includes('invalid-argument') || lower.includes('invalid data')) {
    return 'Format atau panjang data melebihi batas yang diizinkan sistem. Periksa kembali isian Anda.';
  }

  // Strip noisy Firebase/SDK prefixes if any remain
  const withoutPrefix = innerError
    .replace(/^FirebaseError:\s*/i, '')
    .replace(/\s*\([a-z0-9-]+\/[a-z0-9-]+\)\.?$/i, '')
    .trim();

  if (
    !withoutPrefix ||
    withoutPrefix.startsWith('{') ||
    /^[a-z-]+\/[a-z-]+$/i.test(withoutPrefix)
  ) {
    return fallback;
  }

  return withoutPrefix.length > 220
    ? `${withoutPrefix.slice(0, 217)}...`
    : withoutPrefix;
}

export function sanitizeToastMessage(rawMessage: string): string {
  const trimmed = String(rawMessage ?? '').trim();
  if (!trimmed) return 'Terjadi kendala saat memproses permintaan.';

  const jsonMatch = trimmed.match(/\{\s*"(?:error|operationType|path|authInfo)"/);
  const jsonStart = jsonMatch?.index ?? -1;
  if (jsonStart >= 0) {
    const prefix = trimmed.slice(0, jsonStart).replace(/:\s*$/, '').trim();
    const jsonPart = trimmed.slice(jsonStart);
    const translated = formatAppErrorMessage(
      jsonPart,
      prefix || 'Terjadi kendala koneksi atau izin akses data.'
    );
    return prefix && !translated.toLowerCase().startsWith(prefix.toLowerCase())
      ? `${prefix}. ${translated}`
      : translated;
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.includes('firebaseerror:') ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied') ||
    lower.includes('client is offline') ||
    lower.includes('no document to update') ||
    lower.includes('resource-exhausted') ||
    lower.includes('quota exceeded') ||
    lower.includes('deadline-exceeded') ||
    lower.includes('unauthenticated') ||
    lower.includes('failed to fetch') ||
    lower.includes('network-request-failed')
  ) {
    return formatAppErrorMessage(trimmed, 'Terjadi kendala koneksi atau izin akses data.');
  }

  return trimmed;
}

