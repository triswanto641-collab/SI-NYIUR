import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarOff,
  CloudUpload,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Layers,
  Link2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  createCustomMenuInFirestore,
  createHolidayInFirestore,
  createTeacherAccountInFirestore,
  deleteCustomMenuInFirestore,
  deleteHolidayInFirestore,
  deleteSignedInUserInFirestore,
  deleteStaffRoleInFirestore,
  deleteTeacherAccountInFirestore,
  migrateLegacyLocalStorageToFirestore,
  saveSchoolSettingsOnly,
  syncStaffRoleInFirestore,
  updateCustomMenuInFirestore,
  updateSignedInUserRoleInFirestore,
  updateTeacherAccountInFirestore,
} from '../services/firestoreService';
import {
  isValidCloudflareWebhookUrl,
  syncMenuChangeToNetlify,
} from '../services/netlifySyncService';
import {
  isSupabaseConfigured,
  syncLocalCacheToSupabaseNow,
} from '../services/supabaseBackup';
import {
  CLASS_LIST,
  CLOUDFLARE_DASHBOARD_URL,
  detectSpecialRoleFromText,
  getLocalDateISO,
  isBootstrappedAdminEmail,
  normalizeClassLabel,
  resolveAccountSpecialRole,
  SI_NYIUR_WEB_URL,
  type AppConfig,
  type AttendanceRecord,
  type ClassName,
  type CustomMenuItem,
  type HolidayItem,
  type HomeroomTeacher,
  type SchoolSettings,
  type StaffRoleEntry,
  type StaffSpecialRole,
  type Student,
  type TeacherAccountItem,
  type TeacherItem,
  type UserProfile,
} from '../types';
import { formatAppErrorMessage } from '../utils/errorFormatter';
import { formatIndonesianDateWithDay, getHolidaysForYear } from '../utils/holidays';
import { compressSchoolMediaImage, getSchoolLogoSrc } from '../utils/schoolMedia';
import { ConfirmModal, type ConfirmModalButton } from './ConfirmModal';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { useToast } from './Toast';

type SettingsSectionTab = 'all' | 'school' | 'accounts' | 'holidays' | 'menus';

interface SettingsViewProps {
  settings: SchoolSettings;
  hasExistingSettings: boolean;
  appConfig: AppConfig;
  hasExistingAppConfig: boolean;
  customMenus: CustomMenuItem[];
  isAdmin: boolean;
  isPrincipal?: boolean;
  isBootstrappedAdmin: boolean;
  teachersByClass: Partial<Record<ClassName, HomeroomTeacher>>;
  availableClasses?: ClassName[];
  teachersList: TeacherItem[];
  teacherAccounts: TeacherAccountItem[];
  staffRoles?: StaffRoleEntry[];
  registeredUsers: UserProfile[];
  allStudents: Student[];
  attendanceRecords: AttendanceRecord[];
  customHolidays: HolidayItem[];
  uid: string;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  hasExistingSettings,
  appConfig,
  hasExistingAppConfig,
  customMenus,
  isAdmin,
  isPrincipal = false,
  isBootstrappedAdmin,
  teachersByClass,
  availableClasses,
  teachersList,
  teacherAccounts,
  staffRoles = [],
  registeredUsers,
  allStudents,
  attendanceRecords,
  customHolidays,
  uid,
}) => {
  const { showToast } = useToast();
  const canManageSettings = isAdmin || isPrincipal;
  const [activeSection, setActiveSection] = useState<SettingsSectionTab>(
    canManageSettings ? 'all' : 'holidays'
  );
  const [saving, setSaving] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [syncingSupabaseBackup, setSyncingSupabaseBackup] = useState(false);
  const [hasLegacyData, setHasLegacyData] = useState(false);

  const classList = useMemo(
    () => (availableClasses && availableClasses.length > 0 ? availableClasses : [...CLASS_LIST]),
    [availableClasses]
  );

  // Akun Guru State
  const [accountSearch, setAccountSearch] = useState('');
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [accountTeacherNameInput, setAccountTeacherNameInput] = useState('');
  const [accountEmailInput, setAccountEmailInput] = useState('');
  const [accountRoleInput, setAccountRoleInput] = useState<'admin' | 'user'>('user');
  const [accountSpecialRoleInput, setAccountSpecialRoleInput] = useState<StaffSpecialRole>('none');
  const [accountAssignedClassInput, setAccountAssignedClassInput] = useState<ClassName | ''>('');
  const [accountActiveInput, setAccountActiveInput] = useState(true);
  const [accountNotesInput, setAccountNotesInput] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);
  const [togglingUserUid, setTogglingUserUid] = useState<string | null>(null);
  const [deletingUserUid, setDeletingUserUid] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: React.ReactNode;
    buttons: ConfirmModalButton[];
  }>({ open: false, title: '', message: null, buttons: [] });

  const [menuConfigForm, setMenuConfigForm] = useState<AppConfig>(appConfig);
  const [savingAppConfig, setSavingAppConfig] = useState(false);
  const [broadcastingReload, setBroadcastingReload] = useState(false);
  const [syncingNetlify, setSyncingNetlify] = useState(false);

  const [editingMenuId, setEditingMenuId] = useState<string | null>(null);
  const [customMenuTitle, setCustomMenuTitle] = useState('');
  const [customMenuType, setCustomMenuType] = useState<'page' | 'link'>('page');
  const [customMenuContent, setCustomMenuContent] = useState('');
  const [customMenuUrl, setCustomMenuUrl] = useState('');
  const [customMenuOrder, setCustomMenuOrder] = useState<number>(10);
  const [customMenuVisible, setCustomMenuVisible] = useState(true);
  const [savingCustomMenu, setSavingCustomMenu] = useState(false);
  const [deletingMenuId, setDeletingMenuId] = useState<string | null>(null);

  const currentYear = new Date().getFullYear();
  const [holidayYear, setHolidayYear] = useState<number>(currentYear);
  const [newHolidayDate, setNewHolidayDate] = useState<string>(getLocalDateISO());
  const [newHolidayName, setNewHolidayName] = useState<string>('');
  const [savingHoliday, setSavingHoliday] = useState(false);
  const [deletingHolidayId, setDeletingHolidayId] = useState<string | null>(null);

  const [formSettings, setFormSettings] = useState<SchoolSettings>(settings);

  useEffect(() => {
    setFormSettings(settings);
  }, [settings]);

  useEffect(() => {
    setMenuConfigForm(appConfig);
  }, [appConfig]);

  useEffect(() => {
    if (!canManageSettings && activeSection !== 'holidays') {
      setActiveSection('holidays');
    }
  }, [canManageSettings, activeSection]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('sd_absensi_app_v1');
      setHasLegacyData(Boolean(raw));
    } catch {
      setHasLegacyData(false);
    }
  }, []);

  const holidayYearOptions = useMemo(() => {
    const years = new Set<number>([2025, 2026, 2027, 2028, currentYear]);
    customHolidays.forEach((h) => {
      const y = Number(h.date.slice(0, 4));
      if (!Number.isNaN(y)) years.add(y);
    });
    return Array.from(years).sort((a, b) => a - b);
  }, [currentYear, customHolidays]);

  const holidaysInYear = useMemo(
    () => getHolidaysForYear(holidayYear, customHolidays),
    [holidayYear, customHolidays]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) {
      showToast('Identitas Sekolah hanya dapat diatur atau diubah oleh Admin / Kepala Sekolah.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveSchoolSettingsOnly({
        settings: formSettings,
        hasExistingSettings,
        uid,
      });
      showToast('Pengaturan Sekolah dan Kepala Sekolah tersimpan ke Cloud Firestore.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menyimpan pengaturan: ${err.message}` : 'Gagal menyimpan pengaturan sekolah.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newHolidayDate) || !newHolidayName.trim()) {
      showToast('Tanggal dan keterangan hari libur wajib diisi.', 'error');
      return;
    }
    setSavingHoliday(true);
    try {
      await createHolidayInFirestore({
        date: newHolidayDate,
        name: newHolidayName.trim(),
        uid,
      });
      const addedYear = Number(newHolidayDate.slice(0, 4));
      if (!Number.isNaN(addedYear)) setHolidayYear(addedYear);
      setNewHolidayName('');
      showToast('Hari libur tambahan berhasil disimpan ke Cloud Firestore.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menyimpan hari libur: ${err.message}` : 'Gagal menyimpan hari libur tambahan.',
        'error'
      );
    } finally {
      setSavingHoliday(false);
    }
  };

  const handleDeleteCustomHoliday = async (id: string) => {
    if (!canManageSettings) return;
    setDeletingHolidayId(id);
    try {
      await deleteHolidayInFirestore(id);
      showToast('Hari libur tambahan telah dihapus.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menghapus hari libur: ${err.message}` : 'Gagal menghapus hari libur tambahan.',
        'error'
      );
    } finally {
      setDeletingHolidayId(null);
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings: formSettings,
      homeroomTeachers: teachersByClass,
      students: allStudents,
      attendance: attendanceRecords,
      customHolidays,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup_Absensi_SD_${getLocalDateISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('File backup JSON berhasil diunduh.', 'success');
  };

  const handleSyncSupabaseBackup = async () => {
    if (!isSupabaseConfigured()) {
      showToast('Konfigurasi Supabase belum aktif.', 'error');
      return;
    }
    setSyncingSupabaseBackup(true);
    try {
      const res = await syncLocalCacheToSupabaseNow();
      showToast(
        res.syncedCount > 0
          ? `${res.syncedCount} dokumen data sekolah berhasil disinkronkan ke cadangan Supabase.`
          : 'Semua data yang termuat saat ini sudah tersinkron di cadangan Supabase.',
        'success'
      );
    } catch (err) {
      showToast(
        formatAppErrorMessage(err, 'Gagal menyinkronkan cadangan ke Supabase.'),
        'error'
      );
    } finally {
      setSyncingSupabaseBackup(false);
    }
  };

  const handleMigrateLegacy = async () => {
    const raw = localStorage.getItem('sd_absensi_app_v1');
    if (!raw) {
      showToast('Tidak ditemukan data lokal lama.', 'info');
      return;
    }
    setMigrating(true);
    try {
      const res = await migrateLegacyLocalStorageToFirestore({
        rawJson: raw,
        uid,
        hasExistingSettings,
        existingTeacherClasses: new Set(
          Object.keys(teachersByClass) as ClassName[]
        ),
      });
      showToast(
        `Berhasil mengunggah ${res.studentCount} siswa dan ${res.attendanceCount} catatan absensi ke Cloud Firestore.`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal memigrasikan data lama: ${err.message}` : 'Gagal memigrasikan data lokal lama.',
        'error'
      );
    } finally {
      setMigrating(false);
    }
  };

  const resetCustomMenuForm = () => {
    setEditingMenuId(null);
    setCustomMenuTitle('');
    setCustomMenuType('page');
    setCustomMenuContent('');
    setCustomMenuUrl('');
    setCustomMenuOrder((customMenus.length + 1) * 10);
    setCustomMenuVisible(true);
  };

  const handleSaveAppConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) return;
    if (
      menuConfigForm.netlifyBuildHookUrl.trim() &&
      !isValidCloudflareWebhookUrl(menuConfigForm.netlifyBuildHookUrl)
    ) {
      showToast(
        'Format Webhook / Deploy Hook URL tidak valid. Gunakan format https://...',
        'error'
      );
      return;
    }
    setSavingAppConfig(true);
    try {
      const res = await syncMenuChangeToNetlify({
        config: menuConfigForm,
        hasExistingAppConfig,
        eventSummary: 'Perubahan konfigurasi & label menu',
        uid,
      });
      if (!res.syncedToFirestore) {
        showToast(
          res.errorMessage || 'Sinkronisasi konfigurasi ke Cloud Firestore tertunda. Periksa koneksi atau izin admin.',
          'error'
        );
        return;
      }
      showToast(
        res.webhookTriggered
          ? 'Perubahan menu tersimpan, tersinkron real-time, dan memicu deploy Cloudflare & Web SI-NYIUR.'
          : 'Pembaruan menu & konfigurasi tersimpan dan disinkronkan ke Cloudflare & Web SI-NYIUR.',
        'success'
      );
    } catch (err) {
      showToast(
        formatAppErrorMessage(err, 'Gagal menyimpan konfigurasi menu.'),
        'error'
      );
    } finally {
      setSavingAppConfig(false);
    }
  };

  const handleBroadcastGlobalReload = async () => {
    if (!canManageSettings) return;
    setBroadcastingReload(true);
    try {
      const res = await syncMenuChangeToNetlify({
        config: menuConfigForm,
        hasExistingAppConfig,
        eventSummary: 'Siaran pembaruan & muat ulang versi aplikasi ke Cloudflare & Web SI-NYIUR',
        uid,
        bumpReloadToken: true,
      });
      if (!res.syncedToFirestore) {
        showToast(
          res.errorMessage || 'Gagal mengirim sinyal muat ulang ke Cloud Firestore.',
          'error'
        );
        return;
      }
      showToast(
        res.webhookTriggered
          ? 'Sinyal muat ulang dikirim ke semua perangkat & deploy webhook Cloudflare / Web SI-NYIUR dipicu.'
          : 'Sinyal muat ulang versi terbaru dikirim ke seluruh aplikasi Cloudflare, Web SI-NYIUR, Firebase, dan PWA yang aktif.',
        'success'
      );
    } catch (err) {
      showToast(
        formatAppErrorMessage(err, 'Gagal mengirim sinyal muat ulang global.'),
        'error'
      );
    } finally {
      setBroadcastingReload(false);
    }
  };

  const handleManualSyncNetlify = async () => {
    if (!canManageSettings) return;
    if (
      menuConfigForm.netlifyBuildHookUrl.trim() &&
      !isValidCloudflareWebhookUrl(menuConfigForm.netlifyBuildHookUrl)
    ) {
      showToast(
        'Format Webhook / Deploy Hook URL tidak valid. Gunakan format https://...',
        'error'
      );
      return;
    }
    setSyncingNetlify(true);
    try {
      const res = await syncMenuChangeToNetlify({
        config: menuConfigForm,
        hasExistingAppConfig,
        eventSummary: 'Sinkronisasi manual ke Cloudflare & Web SI-NYIUR',
        uid,
      });
      if (!res.syncedToFirestore) {
        showToast(
          res.errorMessage || 'Gagal menyinkronkan konfigurasi ke Cloud Firestore.',
          'error'
        );
        return;
      }
      showToast(
        res.webhookTriggered
          ? 'Koneksi & webhook Cloudflare / Web SI-NYIUR berhasil dipicu!'
          : 'Konfigurasi koneksi Cloudflare & Web SI-NYIUR tersimpan & tersinkron real-time via Cloud Firestore.',
        'success'
      );
    } catch (err) {
      showToast(
        formatAppErrorMessage(err, 'Gagal menyinkronkan konfigurasi ke Cloudflare.'),
        'error'
      );
    } finally {
      setSyncingNetlify(false);
    }
  };

  const handleSaveCustomMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) return;
    if (!customMenuTitle.trim()) {
      showToast('Judul menu tambahan wajib diisi.', 'error');
      return;
    }
    if (customMenuType === 'link' && !/^https:\/\/[^\s]+$/.test(customMenuUrl.trim())) {
      showToast('URL tautan eksternal harus diawali dengan https:// dan tanpa spasi.', 'error');
      return;
    }
    setSavingCustomMenu(true);
    try {
      const cleanTitle = customMenuTitle.trim();
      if (editingMenuId) {
        await updateCustomMenuInFirestore({
          menuId: editingMenuId,
          title: cleanTitle,
          menuType: customMenuType,
          content: customMenuContent,
          url: customMenuUrl.trim(),
          orderIndex: Number.isFinite(customMenuOrder) ? customMenuOrder : 10,
          isVisible: customMenuVisible,
          uid,
        });
        const res = await syncMenuChangeToNetlify({
          config: menuConfigForm,
          hasExistingAppConfig,
          eventSummary: `Pembaruan menu tambahan: ${cleanTitle}`,
          uid,
        });
        showToast(
          res.webhookTriggered
            ? `Menu "${cleanTitle}" diperbarui & disinkronkan ke Cloudflare & Web SI-NYIUR.`
            : `Menu "${cleanTitle}" diperbarui ke seluruh aplikasi tertaut.`,
          'success'
        );
      } else {
        await createCustomMenuInFirestore({
          title: cleanTitle,
          menuType: customMenuType,
          content: customMenuContent,
          url: customMenuUrl.trim(),
          orderIndex: Number.isFinite(customMenuOrder) ? customMenuOrder : 10,
          isVisible: customMenuVisible,
          uid,
        });
        const res = await syncMenuChangeToNetlify({
          config: menuConfigForm,
          hasExistingAppConfig,
          eventSummary: `Penambahan menu baru: ${cleanTitle}`,
          uid,
        });
        showToast(
          res.webhookTriggered
            ? `Menu baru "${cleanTitle}" ditambahkan & disinkronkan ke Cloudflare & Web SI-NYIUR.`
            : `Menu tambahan baru "${cleanTitle}" ditambahkan ke bilah Menu Tambahan & aplikasi tertaut.`,
          'success'
        );
      }
      resetCustomMenuForm();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan menu tambahan.', 'error');
    } finally {
      setSavingCustomMenu(false);
    }
  };

  const handleStartEditMenu = (item: CustomMenuItem) => {
    setEditingMenuId(item.id);
    setCustomMenuTitle(item.title);
    setCustomMenuType(item.menuType);
    setCustomMenuContent(item.content);
    setCustomMenuUrl(item.url);
    setCustomMenuOrder(item.orderIndex);
    setCustomMenuVisible(item.isVisible);
  };

  const handleToggleMenuVisibility = async (item: CustomMenuItem) => {
    if (!canManageSettings) return;
    try {
      await updateCustomMenuInFirestore({
        menuId: item.id,
        title: item.title,
        menuType: item.menuType,
        content: item.content,
        url: item.url,
        orderIndex: item.orderIndex,
        isVisible: !item.isVisible,
        uid,
      });
      await syncMenuChangeToNetlify({
        config: menuConfigForm,
        hasExistingAppConfig,
        eventSummary: `${!item.isVisible ? 'Tampilkan' : 'Sembunyikan'} menu: ${item.title}`,
        uid,
      });
      showToast(
        `Menu "${item.title}" ${!item.isVisible ? 'ditampilkan' : 'disembunyikan'} di semua aplikasi tertaut.`,
        'info'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal mengubah visibilitas menu: ${err.message}` : 'Gagal mengubah status tampil menu.',
        'error'
      );
    }
  };

  const handleDeleteCustomMenu = async (menuId: string) => {
    if (!canManageSettings) return;
    setDeletingMenuId(menuId);
    try {
      const target = customMenus.find((m) => m.id === menuId);
      await deleteCustomMenuInFirestore(menuId);
      await syncMenuChangeToNetlify({
        config: menuConfigForm,
        hasExistingAppConfig,
        eventSummary: `Hapus menu tambahan: ${target?.title || menuId}`,
        uid,
      });
      if (editingMenuId === menuId) resetCustomMenuForm();
      showToast('Menu tambahan berhasil dihapus dari semua aplikasi tertaut.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal menghapus menu tambahan: ${err.message}` : 'Gagal menghapus menu tambahan.',
        'error'
      );
    } finally {
      setDeletingMenuId(null);
    }
  };

  const filteredTeacherAccounts = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    if (!q) return teacherAccounts;
    return teacherAccounts.filter(
      (a) =>
        a.teacherName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        (a.assignedClass || '').toLowerCase().includes(q) ||
        a.notes.toLowerCase().includes(q)
    );
  }, [teacherAccounts, accountSearch]);

  const getAccountSpecialRole = (acc: TeacherAccountItem): StaffSpecialRole =>
    resolveAccountSpecialRole({
      email: acc.email,
      teacherName: acc.teacherName,
      notes: acc.notes,
      accountRole: acc.role,
      assignedClass: acc.assignedClass,
      teachersList,
      settings,
      staffRoles,
    });

  const resetAccountForm = () => {
    setEditingAccountId(null);
    setAccountTeacherNameInput('');
    setAccountEmailInput('');
    setAccountRoleInput('user');
    setAccountSpecialRoleInput('none');
    setAccountAssignedClassInput('');
    setAccountActiveInput(true);
    setAccountNotesInput('');
  };

  const handleSaveTeacherAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) return;
    const cleanName = accountTeacherNameInput.trim();
    const cleanEmail = accountEmailInput.trim().toLowerCase();
    if (!cleanName) {
      showToast('Nama guru wajib diisi.', 'error');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      showToast('Format email Google / Belajar.id tidak valid.', 'error');
      return;
    }

    setSavingAccount(true);
    try {
      const cleanAssignedClass = normalizeClassLabel(accountAssignedClassInput);
      const effectiveSpecialRole: StaffSpecialRole =
        accountSpecialRoleInput !== 'none'
          ? accountSpecialRoleInput
          : resolveAccountSpecialRole({
              teacherName: cleanName,
              notes: accountNotesInput,
              accountRole: accountRoleInput,
              assignedClass: cleanAssignedClass,
              teachersList,
              settings,
            });
      if (editingAccountId) {
        const previousAccount = teacherAccounts.find((a) => a.id === editingAccountId);
        await updateTeacherAccountInFirestore({
          accountId: editingAccountId,
          teacherName: cleanName,
          email: cleanEmail,
          role: accountRoleInput,
          isActive: accountActiveInput,
          assignedClass: cleanAssignedClass,
          notes: accountNotesInput.trim(),
          uid,
        });
        await syncStaffRoleInFirestore({
          email: cleanEmail,
          roleType: effectiveSpecialRole,
          teacherName: cleanName,
          isActive: accountActiveInput,
          uid,
        });
        const oldEmailLower = previousAccount?.email.trim().toLowerCase() || '';
        if (
          oldEmailLower &&
          oldEmailLower !== cleanEmail &&
          !teacherAccounts.some(
            (a) => a.id !== editingAccountId && a.email.trim().toLowerCase() === oldEmailLower
          )
        ) {
          await deleteStaffRoleInFirestore(oldEmailLower).catch(() => {});
        }
        showToast(`Akun guru "${cleanName}" diperbarui.`, 'success');
      } else {
        await createTeacherAccountInFirestore({
          teacherName: cleanName,
          email: cleanEmail,
          role: accountRoleInput,
          isActive: accountActiveInput,
          assignedClass: cleanAssignedClass,
          notes: accountNotesInput.trim(),
          uid,
        });
        await syncStaffRoleInFirestore({
          email: cleanEmail,
          roleType: effectiveSpecialRole,
          teacherName: cleanName,
          isActive: accountActiveInput,
          uid,
        });
        showToast(`Akun guru "${cleanName}" berhasil didaftarkan.`, 'success');
      }
      resetAccountForm();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan akun guru.', 'error');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleStartEditAccount = (item: TeacherAccountItem) => {
    setEditingAccountId(item.id);
    setAccountTeacherNameInput(item.teacherName);
    setAccountEmailInput(item.email);
    setAccountRoleInput(item.role);
    setAccountSpecialRoleInput(getAccountSpecialRole(item));
    setAccountAssignedClassInput(normalizeClassLabel(item.assignedClass || ''));
    setAccountActiveInput(item.isActive);
    setAccountNotesInput(item.notes);
  };

  const handleToggleAccountActive = async (item: TeacherAccountItem) => {
    if (!canManageSettings) return;
    try {
      const nextActive = !item.isActive;
      await updateTeacherAccountInFirestore({
        accountId: item.id,
        teacherName: item.teacherName,
        email: item.email,
        role: item.role,
        isActive: nextActive,
        assignedClass: normalizeClassLabel(item.assignedClass || ''),
        notes: item.notes,
        uid,
      });
      await syncStaffRoleInFirestore({
        email: item.email,
        roleType: getAccountSpecialRole(item),
        teacherName: item.teacherName.trim(),
        isActive: nextActive,
        uid,
      });
      showToast(
        `Status akun "${item.teacherName}" diubah menjadi ${nextActive ? 'Aktif' : 'Nonaktif'}.`,
        'info'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? `Gagal mengubah status akun: ${err.message}` : 'Gagal mengubah status akun guru.',
        'error'
      );
    }
  };

  const handleDeleteTeacherAccount = (item: TeacherAccountItem) => {
    if (!canManageSettings) return;
    setConfirmState({
      open: true,
      title: 'Hapus Akun Guru',
      message: (
        <>
          Hapus akun <strong>{item.teacherName}</strong> ({item.email}) dari daftar akun guru?
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus',
          variant: 'danger',
          onClick: async () => {
            try {
              await deleteTeacherAccountInFirestore(item.id);
              const deletedEmailLower = item.email.trim().toLowerCase();
              if (
                deletedEmailLower &&
                !teacherAccounts.some(
                  (a) => a.id !== item.id && a.email.trim().toLowerCase() === deletedEmailLower
                )
              ) {
                await deleteStaffRoleInFirestore(deletedEmailLower).catch(() => {});
              }
              if (editingAccountId === item.id) resetAccountForm();
              showToast(`Akun guru "${item.teacherName}" dihapus.`, 'info');
            } catch (err) {
              showToast(
                err instanceof Error ? `Gagal menghapus akun guru: ${err.message}` : 'Gagal menghapus akun guru.',
                'error'
              );
            }
          },
        },
      ],
    });
  };

  const handleToggleSignedInUserRole = async (target: UserProfile) => {
    if (!isBootstrappedAdmin) return;
    if (target.uid === uid || isBootstrappedAdminEmail(target.email)) {
      showToast('Akun Admin Utama tidak dapat diturunkan perannya sendiri.', 'info');
      return;
    }
    const nextRole: 'admin' | 'user' = target.role === 'admin' ? 'user' : 'admin';
    setTogglingUserUid(target.uid);
    try {
      await updateSignedInUserRoleInFirestore({
        targetUid: target.uid,
        targetEmail: target.email,
        targetDisplayName: target.displayName,
        nextRole,
        adminUid: uid,
      });
      showToast(
        `Peran "${target.displayName}" diubah menjadi ${nextRole === 'admin' ? 'Admin' : 'Guru / User'}.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui peran akun.', 'error');
    } finally {
      setTogglingUserUid(null);
    }
  };

  const handleDeleteSignedInUser = (target: UserProfile) => {
    if (!isAdmin) return;
    if (target.uid === uid || isBootstrappedAdminEmail(target.email)) {
      showToast('Akun Anda sendiri atau Admin Utama tidak dapat dihapus.', 'info');
      return;
    }

    setConfirmState({
      open: true,
      title: 'Hapus Akun Google yang Sudah Login',
      message: (
        <>
          Hapus akun <strong>{target.displayName}</strong> ({target.email}) dari daftar akun Google yang tercatat masuk ke aplikasi?
          <br />
          <span className="mt-1 block text-xs text-slate-600">
            Menghapus akun ini membantu mencegah penumpukan akun di daftar pengguna. Jika orang tersebut login ulang dengan Google di kemudian hari, profil baru akan dibuat otomatis dengan peran Guru/User.
          </span>
        </>
      ),
      buttons: [
        { label: 'Batal', variant: 'secondary' },
        {
          label: 'Ya, Hapus Akun',
          variant: 'danger',
          onClick: async () => {
            setDeletingUserUid(target.uid);
            try {
              await deleteSignedInUserInFirestore({
                targetUid: target.uid,
                targetRole: target.role,
                targetEmail: target.email,
              });
              showToast(`Akun Google "${target.displayName}" berhasil dihapus.`, 'info');
            } catch (err) {
              showToast(
                err instanceof Error
                  ? `Gagal menghapus akun Google: ${err.message}`
                  : 'Gagal menghapus akun Google.',
                'error'
              );
            } finally {
              setDeletingUserUid(null);
            }
          },
        },
      ],
    });
  };

  return (
    <section className="space-y-6">
      {/* Sub-Menu Navigasi Pengaturan Sekolah */}
      <div className="rounded-2xl border border-cyan-200/80 bg-[linear-gradient(180deg,#F0F9FB_0%,#FFFFFF_70%)] p-3 shadow-xs sm:p-4">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Menu Pengaturan Sekolah">
          {(
            canManageSettings
              ? ([
                  { id: 'all', label: 'Semua Pengaturan', Icon: Layers },
                  { id: 'school', label: 'Identitas Sekolah', Icon: ShieldCheck },
                  { id: 'accounts', label: 'Akun Guru', Icon: KeyRound },
                  { id: 'holidays', label: 'Kalender Libur', Icon: CalendarOff },
                  { id: 'menus', label: 'Menu & Cloudflare', Icon: Link2 },
                ] as const)
              : ([{ id: 'holidays', label: 'Kalender Libur', Icon: CalendarOff }] as const)
          ).map(({ id, label, Icon }) => {
            const isTabActive = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={isTabActive}
                onClick={() => setActiveSection(id)}
                className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                  isTabActive
                    ? 'border-cyan-800 bg-cyan-800 text-white shadow-sm'
                    : 'border-cyan-200/70 bg-white text-slate-700 hover:bg-cyan-50 hover:text-cyan-950'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {canManageSettings && (activeSection === 'all' || activeSection === 'school') && (
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Identitas Sekolah & Kepala Sekolah */}
        <div className="overflow-hidden rounded-2xl border border-cyan-200/80 bg-[linear-gradient(180deg,#F4FAFC_0%,#FFFFFF_22%)] p-5 shadow-xs sm:p-6">
          <div className="-mx-5 -mt-5 mb-5 flex flex-wrap items-center justify-between gap-3 bg-[linear-gradient(132deg,#0F172A_0%,#1E293B_52%,#0E7490_100%)] px-5 py-4 text-white sm:-mx-6 sm:-mt-6 sm:px-6 sm:py-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/95 p-1 shadow-xs">
                <img
                  src={getSchoolLogoSrc(formSettings)}
                  alt="Logo Resmi Sekolah"
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-white">Identitas Sekolah &amp; Kepala Sekolah</h2>
                <p className="mt-0.5 text-xs text-cyan-100/90">
                  Logo resmi dan data identitas ini tampil pada portal login, kop laporan, serta dokumen cetak seluruh akun.
                </p>
              </div>
            </div>
            {canManageSettings && (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-white px-4 text-sm font-semibold text-cyan-950 shadow-xs transition-colors hover:bg-cyan-50 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
              </button>
            )}
          </div>

          {!canManageSettings && (
            <div className="mb-4 flex items-center gap-2.5 rounded-lg border border-cyan-200 bg-cyan-50/70 px-3.5 py-2.5 text-xs text-slate-700">
              <Lock className="h-4 w-4 shrink-0 text-cyan-800" />
              <span>
                <strong>Mode Lihat Saja:</strong> Identitas Sekolah &amp; Kepala Sekolah hanya dapat diatur atau diperbarui oleh <strong>Admin Sekolah</strong>.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="set-school-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nama Sekolah
              </label>
              <input
                type="text"
                id="set-school-name"
                required
                disabled={!canManageSettings}
                maxLength={150}
                value={formSettings.schoolName}
                onChange={(e) => setFormSettings((p) => ({ ...p, schoolName: e.target.value }))}
                placeholder="Contoh: SD Negeri 06 Nyiur Melambai"
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600"
              />
            </div>
            <div>
              <label htmlFor="set-city" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Kota / Kabupaten (Tempat Cetak)
              </label>
              <input
                type="text"
                id="set-city"
                required
                disabled={!canManageSettings}
                maxLength={100}
                value={formSettings.city}
                onChange={(e) => setFormSettings((p) => ({ ...p, city: e.target.value }))}
                placeholder="Contoh: Jakarta"
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="set-school-address" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Alamat Sekolah
              </label>
              <input
                type="text"
                id="set-school-address"
                disabled={!canManageSettings}
                maxLength={250}
                value={formSettings.schoolAddress}
                onChange={(e) => setFormSettings((p) => ({ ...p, schoolAddress: e.target.value }))}
                placeholder="Contoh: Jl. Pendidikan No. 12, Kec. Merdeka"
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="set-academic-year" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tahun Ajaran
                </label>
                <input
                  type="text"
                  id="set-academic-year"
                  required
                  disabled={!canManageSettings}
                  maxLength={30}
                  value={formSettings.academicYear}
                  onChange={(e) => setFormSettings((p) => ({ ...p, academicYear: e.target.value }))}
                  placeholder="2026/2027"
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>
              <div>
                <label htmlFor="set-semester" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Semester
                </label>
                <select
                  id="set-semester"
                  disabled={!canManageSettings}
                  value={formSettings.semester}
                  onChange={(e) =>
                    setFormSettings((p) => ({
                      ...p,
                      semester: e.target.value === 'Genap' ? 'Genap' : 'Ganjil',
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="set-principal-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nama Kepala Sekolah (Beserta Gelar)
              </label>
              <input
                type="text"
                id="set-principal-name"
                disabled={!canManageSettings}
                maxLength={120}
                value={formSettings.principalName}
                onChange={(e) => setFormSettings((p) => ({ ...p, principalName: e.target.value }))}
                placeholder="Contoh: Drs. H. Ahmad Fauzi, M.Pd."
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600"
              />
            </div>
            <div>
              <label htmlFor="set-principal-nip" className="mb-1.5 block text-xs font-semibold text-slate-700">
                NIP Kepala Sekolah
              </label>
              <input
                type="text"
                id="set-principal-nip"
                disabled={!canManageSettings}
                maxLength={40}
                value={formSettings.principalNip}
                onChange={(e) => setFormSettings((p) => ({ ...p, principalNip: e.target.value }))}
                placeholder="Contoh: 196805121994031004"
                className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600"
              />
            </div>
          </div>

          {/* Upload Logo Sekolah & TTD Kepala Sekolah Bercap */}
          <div className="mt-6 border-t border-slate-200 pt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-navy-900">
                  Media Resmi Sekolah: Logo &amp; Tanda Tangan Kepala Sekolah Bercap
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Unggah gambar PNG transparan (atau JPG/WebP). Logo &amp; TTD bercap akan tampil otomatis pada seluruh kop dokumen, pratinjau cetak, Word, dan PDF Rapor/Rekap/Surat.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Upload Logo Sekolah */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-slate-800">Upload Logo Sekolah</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Menggantikan logo kop surat &amp; laporan seluruh akun (halaman login tetap menggunakan logo bawaan).
                    </p>
                  </div>
                  {formSettings.logoSekolah && canManageSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormSettings((p) => ({ ...p, logoSekolah: '' }));
                        showToast('Logo sekolah direset ke bawaan. Klik "Simpan Pengaturan" untuk menerapkan.', 'info');
                      }}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset Default</span>
                    </button>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-2 shadow-xs">
                    <img
                      src={getSchoolLogoSrc(formSettings)}
                      alt="Pratinjau Logo Sekolah"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <label
                      htmlFor="upload-school-logo"
                      className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                        canManageSettings
                          ? 'border-navy-700 bg-navy-900 text-white hover:bg-navy-800'
                          : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{formSettings.logoSekolah ? 'Ganti Logo Sekolah' : 'Pilih File Logo'}</span>
                    </label>
                    <input
                      id="upload-school-logo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={!canManageSettings}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file || !canManageSettings) return;
                        try {
                          const { dataUrl } = await compressSchoolMediaImage(file, {
                            maxWidth: 420,
                            maxHeight: 420,
                            maxDataUrlLength: 220_000,
                            preserveTransparency: true,
                          });
                          setFormSettings((p) => ({ ...p, logoSekolah: dataUrl }));
                          showToast('Logo sekolah siap. Klik "Simpan Pengaturan" untuk menyimpan permanen.', 'success');
                        } catch (err) {
                          showToast(
                            err instanceof Error ? err.message : 'Gagal memproses gambar logo sekolah.',
                            'error'
                          );
                        }
                      }}
                    />
                    <p className="text-[11px] text-slate-500">
                      Status: <strong className="text-slate-700">{formSettings.logoSekolah ? 'Logo Kustom Aktif' : 'Logo Bawaan Sistem'}</strong> · Format PNG/JPG/WebP.
                    </p>
                  </div>
                </div>
              </div>

              {/* Upload TTD Kepala Sekolah Bercap */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-slate-800">Upload TTD Kepala Sekolah Bercap</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Otomatis menggunakan efek menyatu kertas (<code className="font-mono">multiply</code>) pada cetak dokumen &amp; PDF.
                    </p>
                  </div>
                  {formSettings.ttdKepsek && canManageSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormSettings((p) => ({
                          ...p,
                          ttdKepsek: '',
                          ttdKepsekScale: 1,
                          ttdKepsekOffsetX: 0,
                          ttdKepsekOffsetY: 0,
                        }));
                        showToast('TTD Kepala Sekolah dihapus. Klik "Simpan Pengaturan" untuk menerapkan.', 'info');
                      }}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Hapus TTD</span>
                    </button>
                  )}
                </div>

                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex min-h-[96px] w-full sm:w-52 shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-center shadow-xs">
                    <p className="text-[10px] font-medium text-slate-500">Mengetahui, Kepala Sekolah</p>
                    <PrincipalSignatureImage settings={formSettings} align="center" heightClass="h-10" />
                    <p className="w-full truncate text-[10px] font-bold underline decoration-slate-400 underline-offset-2 text-slate-800">
                      {formSettings.principalName || 'Nama Kepala Sekolah'}
                    </p>
                  </div>

                  <div className="min-w-0 flex-1 space-y-2.5">
                    <label
                      htmlFor="upload-ttd-kepsek"
                      className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                        canManageSettings
                          ? 'border-navy-700 bg-navy-900 text-white hover:bg-navy-800'
                          : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                      }`}
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>{formSettings.ttdKepsek ? 'Ganti Gambar TTD & Cap' : 'Pilih Gambar TTD & Cap'}</span>
                    </label>
                    <input
                      id="upload-ttd-kepsek"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={!canManageSettings}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file || !canManageSettings) return;
                        try {
                          const { dataUrl } = await compressSchoolMediaImage(file, {
                            maxWidth: 560,
                            maxHeight: 320,
                            maxDataUrlLength: 220_000,
                            preserveTransparency: true,
                            forcePng: true,
                            removeWhiteBackground: true,
                          });
                          setFormSettings((p) => ({ ...p, ttdKepsek: dataUrl }));
                          showToast('TTD Kepala Sekolah otomatis dikonversi ke PNG transparan. Atur ukuran/posisi bila perlu lalu klik "Simpan Pengaturan".', 'success');
                        } catch (err) {
                          showToast(
                            err instanceof Error ? err.message : 'Gagal memproses gambar TTD Kepala Sekolah.',
                            'error'
                          );
                        }
                      }}
                    />

                    {formSettings.ttdKepsek && (
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <label className="block text-[11px] font-medium text-slate-700">
                            Skala ({(formSettings.ttdKepsekScale ?? 1).toFixed(2)}x)
                            <input
                              type="range"
                              min={0.6}
                              max={1.6}
                              step={0.05}
                              disabled={!canManageSettings}
                              value={formSettings.ttdKepsekScale ?? 1}
                              onChange={(e) =>
                                setFormSettings((p) => ({
                                  ...p,
                                  ttdKepsekScale: Number(e.target.value),
                                }))
                              }
                              className="mt-1 block w-full accent-navy-900"
                            />
                          </label>
                          <label className="block text-[11px] font-medium text-slate-700">
                            Geser Kiri / Kanan ({(formSettings.ttdKepsekOffsetX ?? 0) > 0 ? `+${formSettings.ttdKepsekOffsetX}` : formSettings.ttdKepsekOffsetX ?? 0}px)
                            <input
                              type="range"
                              min={-60}
                              max={60}
                              step={1}
                              disabled={!canManageSettings}
                              value={formSettings.ttdKepsekOffsetX ?? 0}
                              onChange={(e) =>
                                setFormSettings((p) => ({
                                  ...p,
                                  ttdKepsekOffsetX: Number(e.target.value),
                                }))
                              }
                              className="mt-1 block w-full accent-navy-900"
                            />
                          </label>
                          <label className="block text-[11px] font-medium text-slate-700">
                            Posisi Vertikal ({(formSettings.ttdKepsekOffsetY ?? 0) > 0 ? `+${formSettings.ttdKepsekOffsetY}` : formSettings.ttdKepsekOffsetY ?? 0}px)
                            <input
                              type="range"
                              min={-20}
                              max={20}
                              step={1}
                              disabled={!canManageSettings}
                              value={formSettings.ttdKepsekOffsetY ?? 0}
                              onChange={(e) =>
                                setFormSettings((p) => ({
                                  ...p,
                                  ttdKepsekOffsetY: Number(e.target.value),
                                }))
                              }
                              className="mt-1 block w-full accent-navy-900"
                            />
                          </label>
                        </div>
                        {canManageSettings &&
                          ((formSettings.ttdKepsekScale ?? 1) !== 1 ||
                            (formSettings.ttdKepsekOffsetX ?? 0) !== 0 ||
                            (formSettings.ttdKepsekOffsetY ?? 0) !== 0) && (
                            <button
                              type="button"
                              onClick={() =>
                                setFormSettings((p) => ({
                                  ...p,
                                  ttdKepsekScale: 1,
                                  ttdKepsekOffsetX: 0,
                                  ttdKepsekOffsetY: 0,
                                }))
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <span>Reset Ukuran &amp; Posisi</span>
                            </button>
                          )}
                        <p className="text-[11px] text-slate-500">
                          Catatan: Pengaturan <span className="font-semibold text-slate-700">Skala</span> berlaku pada pratinjau layar dan seluruh ekspor <span className="font-semibold text-slate-700">Simpan PDF</span>. Pengaturan geser kiri/kanan dan vertikal berlaku pada pratinjau layar dan PDF <span className="font-semibold text-slate-700">JurnalKu</span>, sedangkan ekspor PDF lainnya tetap terkunci pada posisi standarnya.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
      )}

      {/* Menu Akun Guru (Pendaftaran Email Google Guru & Kelola Peran Akses) */}
      {canManageSettings && (activeSection === 'all' || activeSection === 'accounts') && (
        <div className="overflow-hidden rounded-2xl border border-cyan-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="-mx-5 -mt-5 mb-5 flex flex-wrap items-start justify-between gap-3 bg-[linear-gradient(132deg,#0F172A_0%,#1E293B_52%,#0E7490_100%)] px-5 py-4 text-white sm:-mx-6 sm:-mt-6 sm:px-6 sm:py-5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/15 text-cyan-200">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-white">Akun Guru</h2>
                <p className="mt-0.5 text-xs text-cyan-100/90">
                  Daftarkan email akun Google / Belajar.id guru dan pilih <strong>Kelas / Rombel</strong> tugasnya. Hanya akun aktif yang terdaftar di sini (atau Admin Sekolah) yang dapat login, dan menu Absensi otomatis menampilkan kelas yang ditetapkan.
                </p>
              </div>
            </div>
            {editingAccountId && (
              <button
                type="button"
                onClick={resetAccountForm}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-3 text-xs font-semibold text-white hover:bg-white/25"
              >
                <X className="h-3.5 w-3.5" />
                <span>Batal Edit</span>
              </button>
            )}
          </div>

          {!canManageSettings ? (
            <div className="flex items-start gap-3 rounded-lg border border-cyan-200 bg-cyan-50/70 p-4 text-xs text-slate-700">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-800" />
              <p>
                Pengelolaan pendaftaran Akun Guru dan hak akses Admin dikelola oleh <strong>Admin / Kepala Sekolah</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <form
                onSubmit={handleSaveTeacherAccount}
                className="grid grid-cols-1 gap-3 rounded-xl border border-cyan-200/80 bg-cyan-50/40 p-4 sm:grid-cols-12"
              >
                {teachersList.length > 0 && (
                  <div className="sm:col-span-4">
                    <label htmlFor="acc-pick-teacher" className="mb-1 block text-xs font-semibold text-slate-700">
                      Ambil dari Data Master PTK (Opsional)
                    </label>
                    <select
                      id="acc-pick-teacher"
                      value=""
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) return;
                        setAccountTeacherNameInput(val);
                        const picked = teachersList.find((t) => t.name === val);
                        if (picked) {
                          setAccountAssignedClassInput(
                            picked.assignedClass ? normalizeClassLabel(picked.assignedClass) : ''
                          );
                          const detected = detectSpecialRoleFromText(picked.position);
                          if (detected !== 'none') {
                            setAccountSpecialRoleInput(detected);
                          } else if (
                            settings.principalName &&
                            picked.name.trim().toLowerCase() === settings.principalName.trim().toLowerCase()
                          ) {
                            setAccountSpecialRoleInput('kepala_sekolah');
                          }
                        }
                      }}
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                    >
                      <option value="">-- Pilih Guru --</option>
                      {teachersList.map((t) => (
                        <option key={t.id} value={t.name}>
                          {t.name}{t.assignedClass ? ` (${t.assignedClass})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className={teachersList.length > 0 ? 'sm:col-span-4' : 'sm:col-span-6'}>
                  <label htmlFor="acc-name" className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Guru
                  </label>
                  <input
                    id="acc-name"
                    type="text"
                    required
                    maxLength={120}
                    value={accountTeacherNameInput}
                    onChange={(e) => setAccountTeacherNameInput(e.target.value)}
                    placeholder="Contoh: Siti Aminah, S.Pd."
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700"
                  />
                </div>

                <div className={teachersList.length > 0 ? 'sm:col-span-4' : 'sm:col-span-6'}>
                  <label htmlFor="acc-email" className="mb-1 block text-xs font-semibold text-slate-700">
                    Email Google / Belajar.id Guru
                  </label>
                  <input
                    id="acc-email"
                    type="email"
                    required
                    maxLength={200}
                    value={accountEmailInput}
                    onChange={(e) => setAccountEmailInput(e.target.value)}
                    placeholder="nama@guru.sd.belajar.id"
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="acc-role" className="mb-1 block text-xs font-semibold text-slate-700">
                    Peran Akses
                  </label>
                  <select
                    id="acc-role"
                    value={accountRoleInput}
                    onChange={(e) => {
                      const next = e.target.value === 'admin' ? 'admin' : 'user';
                      setAccountRoleInput(next);
                    }}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                  >
                    <option value="user">Guru / User</option>
                    <option value="admin">Admin Sekolah</option>
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="acc-special-role" className="mb-1 block text-xs font-semibold text-slate-700">
                    Jabatan Khusus (Supervisi / Perpustakaan)
                  </label>
                  <select
                    id="acc-special-role"
                    value={accountSpecialRoleInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAccountSpecialRoleInput(
                        val === 'kepala_sekolah' ||
                          val === 'operator_sekolah' ||
                          val === 'admin_utama' ||
                          val === 'pustakawan'
                          ? val
                          : 'none'
                      );
                    }}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                  >
                    <option value="none">Guru / Staf Biasa</option>
                    <option value="kepala_sekolah">Kepala Sekolah (Supervisi &amp; Sirkulasi)</option>
                    <option value="operator_sekolah">Operator Sekolah (Supervisi Akademik)</option>
                    <option value="admin_utama">Admin Utama / Inisiator (Supervisi Akademik)</option>
                    <option value="pustakawan">Pustakawan (Kelola Perpustakaan)</option>
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="acc-assigned-class" className="mb-1 block text-xs font-semibold text-slate-700">
                    Kelas / Rombel (Absensi Guru)
                  </label>
                  <select
                    id="acc-assigned-class"
                    value={accountAssignedClassInput}
                    onChange={(e) => setAccountAssignedClassInput(normalizeClassLabel(e.target.value))}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                  >
                    <option value="">Semua / Non-Wali Kelas</option>
                    {Array.from(
                      new Set([
                        ...classList,
                        ...(accountAssignedClassInput ? [accountAssignedClassInput] : []),
                      ])
                    ).map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="acc-notes" className="mb-1 block text-xs font-semibold text-slate-700">
                    Keterangan / Rombel (Opsional)
                  </label>
                  <input
                    id="acc-notes"
                    type="text"
                    maxLength={150}
                    value={accountNotesInput}
                    onChange={(e) => setAccountNotesInput(e.target.value)}
                    placeholder="Contoh: Wali Kelas / Pustakawan"
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                  />
                </div>

                <div className="flex items-center sm:col-span-3">
                  <label className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={accountActiveInput}
                      onChange={(e) => setAccountActiveInput(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-navy-900"
                    />
                    <span>Status Akun Aktif</span>
                  </label>
                </div>

                <div className="flex items-center text-[11px] leading-snug text-slate-500 sm:col-span-6">
                  <span>
                    Pilih Kelas / Rombel untuk absensi guru. Akun dengan Jabatan/Keterangan <strong>Kepala Sekolah</strong>, <strong>Operator Sekolah</strong>, atau <strong>Admin Utama</strong> otomatis mendapat akses penuh Supervisi Akademik.
                  </span>
                </div>

                <div className="flex items-end sm:col-span-3">
                  <button
                    type="submit"
                    disabled={savingAccount}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-navy-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    <span>
                      {savingAccount
                        ? 'Menyimpan...'
                        : editingAccountId
                        ? 'Perbarui Akun'
                        : 'Tambah Akun Guru'}
                    </span>
                  </button>
                </div>
              </form>

              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="relative w-full sm:w-80">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={accountSearch}
                      onChange={(e) => setAccountSearch(e.target.value)}
                      placeholder="Cari nama, email, atau kelas akun guru..."
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none"
                    />
                  </div>
                </div>

                {filteredTeacherAccounts.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center text-xs text-slate-500">
                    {teacherAccounts.length === 0
                      ? 'Belum ada akun guru yang didaftarkan.'
                      : 'Tidak ada akun guru yang cocok dengan pencarian.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                        <tr>
                          <th className="w-10 px-3 py-2.5 text-center">No</th>
                          <th className="px-3 py-2.5">Nama Guru</th>
                          <th className="px-3 py-2.5">Email Google / Belajar.id</th>
                          <th className="w-36 px-3 py-2.5">Peran</th>
                          <th className="w-32 px-3 py-2.5">Kelas / Rombel</th>
                          <th className="w-24 px-3 py-2.5">Status</th>
                          <th className="w-40 px-3 py-2.5">Keterangan</th>
                          <th className="w-24 px-3 py-2.5 text-center">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredTeacherAccounts.map((acc, idx) => {
                          const specialRole = getAccountSpecialRole(acc);
                          return (
                          <tr key={acc.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2.5 font-semibold text-slate-900">
                              {acc.teacherName}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-700">{acc.email}</td>
                            <td className="px-3 py-2.5 text-slate-700">
                              <div>{acc.role === 'admin' ? 'Admin Sekolah' : 'Guru / User'}</div>
                              {specialRole === 'kepala_sekolah' && (
                                <span className="mt-0.5 inline-block rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                  Kepala Sekolah
                                </span>
                              )}
                              {specialRole === 'operator_sekolah' && (
                                <span className="mt-0.5 inline-block rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                                  Operator Sekolah
                                </span>
                              )}
                              {specialRole === 'admin_utama' && (
                                <span className="mt-0.5 inline-block rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                                  Admin Utama / Inisiator
                                </span>
                              )}
                              {specialRole === 'pustakawan' && (
                                <span className="mt-0.5 inline-block rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                  Pustakawan
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-medium text-navy-900">
                              {acc.assignedClass || (
                                <span className="font-normal text-slate-400">Semua Kelas</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              <button
                                type="button"
                                onClick={() => handleToggleAccountActive(acc)}
                                className="font-semibold text-navy-800 underline-offset-2 hover:underline"
                              >
                                {acc.isActive ? 'Aktif' : 'Nonaktif'}
                              </button>
                            </td>
                            <td className="px-3 py-2.5 text-slate-600">{acc.notes || '-'}</td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditAccount(acc)}
                                  title="Edit akun guru"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-navy-700 hover:bg-slate-100"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTeacherAccount(acc)}
                                  title="Hapus akun guru"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Kelola Akun Google yang Sudah Login (Khusus Admin) */}
              {isAdmin && (
                <div className="border-t border-slate-200 pt-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-navy-900" />
                      <h3 className="text-sm font-bold text-navy-900">
                        Akun Google yang Sudah Masuk ke Aplikasi
                      </h3>
                    </div>
                    <span className="text-xs text-slate-500">
                      Total tercatat: <strong className="text-slate-800">{registeredUsers.length}</strong> akun
                    </span>
                  </div>
                  {registeredUsers.length === 0 ? (
                    <p className="text-xs text-slate-500">Belum ada akun pengguna lain yang tercatat login.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full min-w-[660px] border-collapse text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                          <tr>
                            <th className="w-10 px-3 py-2.5 text-center">No</th>
                            <th className="px-3 py-2.5">Nama Akun Google</th>
                            <th className="px-3 py-2.5">Email</th>
                            <th className="w-32 px-3 py-2.5">Peran Saat Ini</th>
                            <th className="w-56 px-3 py-2.5 text-center">Kelola Akun</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {registeredUsers.map((u, idx) => {
                            const isSelf = u.uid === uid;
                            const isPrimaryAdmin = isBootstrappedAdminEmail(u.email);
                            const isProtected = isSelf || isPrimaryAdmin;
                            return (
                              <tr key={u.uid} className="hover:bg-slate-50/70">
                                <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-500">
                                  {idx + 1}
                                </td>
                                <td className="px-3 py-2.5 font-semibold text-slate-900">
                                  {u.displayName}
                                </td>
                                <td className="px-3 py-2.5 font-mono text-slate-700">{u.email}</td>
                                <td className="px-3 py-2.5 font-medium text-slate-800">
                                  {u.role === 'admin' ? 'Admin' : 'Guru / User'}
                                </td>
                                <td className="px-3 py-2.5 text-center">
                                  {isProtected ? (
                                    <span className="text-slate-400">
                                      {isPrimaryAdmin ? 'Admin Utama' : 'Akun Anda'}
                                    </span>
                                  ) : (
                                    <div className="inline-flex items-center justify-center gap-1.5">
                                      {isBootstrappedAdmin && (
                                        <button
                                          type="button"
                                          disabled={togglingUserUid === u.uid || deletingUserUid === u.uid}
                                          onClick={() => handleToggleSignedInUserRole(u)}
                                          className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-50"
                                        >
                                          {togglingUserUid === u.uid
                                            ? 'Memproses...'
                                            : u.role === 'admin'
                                            ? 'Ubah ke Guru'
                                            : 'Jadikan Admin'}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={deletingUserUid === u.uid || togglingUserUid === u.uid}
                                        onClick={() => handleDeleteSignedInUser(u)}
                                        title="Hapus akun Google yang sudah masuk"
                                        className="inline-flex h-8 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                        <span>{deletingUserUid === u.uid ? 'Menghapus...' : 'Hapus'}</span>
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Kalender Hari Libur Nasional, Akhir Pekan & Cuti Bersama */}
      {(activeSection === 'all' || activeSection === 'holidays') && (
      <div className="overflow-hidden rounded-2xl border border-rose-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="-mx-5 -mt-5 mb-5 flex flex-wrap items-center justify-between gap-3 bg-[linear-gradient(132deg,#1E293B_0%,#6D1D3A_55%,#B45309_100%)] px-5 py-4 text-white sm:-mx-6 sm:-mt-6 sm:px-6 sm:py-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/15 text-rose-100">
              <CalendarOff className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Kalender Hari Libur Nasional, Akhir Pekan &amp; Cuti Bersama
              </h2>
              <p className="mt-0.5 text-xs text-rose-100/90">
                Hari <strong>Sabtu &amp; Minggu</strong> serta Hari Libur Nasional Indonesia otomatis ditandai libur pada Absensi Harian dan Rekap Kehadiran. Tambahkan Cuti Bersama atau Libur Sekolah di bawah ini jika diperlukan.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="holiday-year-filter" className="text-xs font-medium text-rose-100">
              Tahun:
            </label>
            <select
              id="holiday-year-filter"
              value={holidayYear}
              onChange={(e) => setHolidayYear(Number(e.target.value))}
              className="h-9 rounded-lg border border-white/25 bg-white/95 px-3 font-mono text-sm font-semibold text-slate-900 focus:border-amber-300 focus:outline-none"
            >
              {holidayYearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Mode Lihat Saja Banner (Guru) */}
        {!canManageSettings && (
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50/75 px-4 py-3 text-xs text-rose-950">
            <Lock className="h-4 w-4 shrink-0 text-rose-700" />
            <span>
              <strong>Mode Lihat Saja:</strong> Kalender hari libur nasional, akhir pekan, dan cuti bersama hanya dapat ditambahkan atau dihapus oleh <strong>Admin / Kepala Sekolah</strong>.
            </span>
          </div>
        )}

        {/* Form Tambah Cuti Bersama / Libur Sekolah */}
        {canManageSettings && (
          <form
            onSubmit={handleAddHoliday}
            className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-rose-200/80 bg-rose-50/45 p-4 sm:grid-cols-12 sm:items-end"
          >
            <div className="sm:col-span-3">
              <label htmlFor="custom-holiday-date" className="mb-1 block text-xs font-semibold text-slate-700">
                Tanggal Libur Tambahan
              </label>
              <input
                id="custom-holiday-date"
                type="date"
                required
                value={newHolidayDate}
                onChange={(e) => setNewHolidayDate(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700"
              />
            </div>
            <div className="sm:col-span-6">
              <label htmlFor="custom-holiday-name" className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Hari Libur / Cuti Bersama
              </label>
              <input
                id="custom-holiday-name"
                type="text"
                required
                maxLength={150}
                value={newHolidayName}
                onChange={(e) => setNewHolidayName(e.target.value)}
                placeholder="Contoh: Cuti Bersama Idulfitri / Libur Awal Puasa"
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700"
              />
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={savingHoliday}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-navy-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                <span>{savingHoliday ? 'Menambah...' : 'Tambah Libur'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Daftar Hari Libur Tahun Terpilih */}
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[560px] border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
              <tr>
                <th className="w-10 px-3 py-2.5 text-center">No</th>
                <th className="w-56 px-3 py-2.5">Hari &amp; Tanggal</th>
                <th className="px-3 py-2.5">Keterangan Hari Libur</th>
                <th className="w-36 px-3 py-2.5">Sumber</th>
                {canManageSettings && (
                  <th className="w-20 px-3 py-2.5 text-center">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {holidaysInYear.map((item, idx) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500">{idx + 1}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-800">
                    {formatIndonesianDateWithDay(item.date)}
                  </td>
                  <td className="px-3 py-2 font-medium text-slate-900">{item.name}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {item.isBuiltIn ? 'Libur Nasional' : 'Tambahan Sekolah'}
                  </td>
                  {canManageSettings && (
                    <td className="px-3 py-2 text-center">
                      {item.isBuiltIn ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <button
                          type="button"
                          disabled={deletingHolidayId === item.id}
                          onClick={() => handleDeleteCustomHoliday(item.id)}
                          title="Hapus hari libur tambahan"
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Manajemen Menu & Pembaruan Aplikasi Real-Time (Khusus Admin / Kepala Sekolah) */}
      {canManageSettings && (activeSection === 'all' || activeSection === 'menus') && (
      <div className="overflow-hidden rounded-2xl border border-cyan-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="-mx-5 -mt-5 mb-5 flex flex-wrap items-start justify-between gap-3 bg-[linear-gradient(132deg,#0F172A_0%,#1E293B_52%,#0E7490_100%)] px-5 py-4 text-white sm:-mx-6 sm:-mt-6 sm:px-6 sm:py-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/15 text-cyan-200">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Manajemen Menu &amp; Sinkronisasi Otomatis Aplikasi Tertaut
              </h2>
              <p className="mt-0.5 text-xs text-cyan-100/90">
                Setiap perubahan menu, label, pengumuman, atau penambahan menu baru di sini langsung tersinkronisasi otomatis secara real-time ke seluruh perangkat dan domain tertaut (Cloudflare Dashboard, Web Khusus SI-NYIUR, Firebase Hosting, &amp; PWA).
              </p>
            </div>
          </div>
          <div className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 font-mono text-xs text-cyan-100">
            Versi Konfigurasi: <span className="font-bold text-white tabular-nums">v{appConfig.configVersion}</span>
          </div>
        </div>

        {!canManageSettings ? (
          <div className="flex items-start gap-3 rounded-lg border border-cyan-200 bg-cyan-50/70 p-4 text-xs text-slate-700">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-800" />
            <p>
              Pengaturan struktur menu, penambahan menu dinamis, dan siaran pembaruan otomatis hanya dapat diubah oleh akun <strong>Admin / Kepala Sekolah</strong>. Perubahan dari Admin akan otomatis muncul di layar Anda secara langsung.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Form Label Menu Utama & Pengumuman */}
            <form onSubmit={handleSaveAppConfig} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label htmlFor="cfg-app-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Nama Aplikasi di Header &amp; Sidebar
                  </label>
                  <input
                    id="cfg-app-name"
                    type="text"
                    required
                    maxLength={80}
                    value={menuConfigForm.appName}
                    onChange={(e) => setMenuConfigForm((p) => ({ ...p, appName: e.target.value }))}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-home-label" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Label Menu Beranda
                  </label>
                  <input
                    id="cfg-home-label"
                    type="text"
                    required
                    maxLength={50}
                    value={menuConfigForm.homeLabel}
                    onChange={(e) => setMenuConfigForm((p) => ({ ...p, homeLabel: e.target.value }))}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-rombel-label" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Label Menu Pilih Kelas
                  </label>
                  <input
                    id="cfg-rombel-label"
                    type="text"
                    required
                    maxLength={50}
                    value={menuConfigForm.rombelLabel}
                    onChange={(e) => setMenuConfigForm((p) => ({ ...p, rombelLabel: e.target.value }))}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-settings-label" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Label Menu Pengaturan Sekolah
                  </label>
                  <input
                    id="cfg-settings-label"
                    type="text"
                    required
                    maxLength={60}
                    value={menuConfigForm.settingsLabel}
                    onChange={(e) => setMenuConfigForm((p) => ({ ...p, settingsLabel: e.target.value }))}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-daily-label" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Label Tab Absensi Harian
                  </label>
                  <input
                    id="cfg-daily-label"
                    type="text"
                    required
                    maxLength={50}
                    value={menuConfigForm.dailyLabel}
                    onChange={(e) => setMenuConfigForm((p) => ({ ...p, dailyLabel: e.target.value }))}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-recap-label" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Label Tab Rekap Kehadiran
                  </label>
                  <input
                    id="cfg-recap-label"
                    type="text"
                    required
                    maxLength={50}
                    value={menuConfigForm.recapLabel}
                    onChange={(e) => setMenuConfigForm((p) => ({ ...p, recapLabel: e.target.value }))}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-students-label" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Label Tab Rekap Semester
                  </label>
                  <input
                    id="cfg-students-label"
                    type="text"
                    required
                    maxLength={50}
                    value={menuConfigForm.studentsLabel}
                    onChange={(e) => setMenuConfigForm((p) => ({ ...p, studentsLabel: e.target.value }))}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={menuConfigForm.showDeveloperBanner}
                    onChange={(e) =>
                      setMenuConfigForm((p) => ({ ...p, showDeveloperBanner: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-navy-700"
                  />
                  <span>Tampilkan Sambutan Inisiator (Beranda)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={menuConfigForm.showVisiMisi}
                    onChange={(e) =>
                      setMenuConfigForm((p) => ({ ...p, showVisiMisi: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-navy-700"
                  />
                  <span>Tampilkan Visi, Misi &amp; Tujuan (Beranda)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={menuConfigForm.showLiveClock}
                    onChange={(e) =>
                      setMenuConfigForm((p) => ({ ...p, showLiveClock: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-navy-700"
                  />
                  <span>Tampilkan Jam Digital Real-Time</span>
                </label>
              </div>

              <div>
                <label htmlFor="cfg-announcement" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Pengumuman Sekolah di Beranda Awal (Opsional, Maks. 300 Karakter)
                </label>
                <textarea
                  id="cfg-announcement"
                  rows={2}
                  maxLength={300}
                  value={menuConfigForm.announcementText}
                  onChange={(e) =>
                    setMenuConfigForm((p) => ({ ...p, announcementText: e.target.value }))
                  }
                  placeholder="Kosongkan jika tidak ada pengumuman. Jika diisi, langsung muncul di Beranda seluruh perangkat."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={broadcastingReload}
                  onClick={handleBroadcastGlobalReload}
                  className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${broadcastingReload ? 'animate-spin' : ''}`} />
                  <span>
                    {broadcastingReload
                      ? 'Mengirim Sinyal...'
                      : 'Siarkan Muat Ulang Versi Terbaru ke Semua Perangkat'}
                  </span>
                </button>

                <button
                  type="submit"
                  disabled={savingAppConfig}
                  className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {savingAppConfig
                      ? 'Menyinkronkan...'
                      : 'Terapkan & Sinkronkan ke Semua Aplikasi Tertaut'}
                  </span>
                </button>
              </div>
            </form>

            {/* Koneksi Otomatis Cloudflare & Web Khusus SI-NYIUR */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
              <div className="flex flex-col gap-3 border-b border-slate-200/80 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-navy-800" />
                  <div>
                    <h3 className="text-sm font-bold text-navy-900">
                      Koneksi Cloudflare &amp; Web Khusus SI-NYIUR
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Dashboard Cloudflare dan Web Khusus SI-NYIUR berbagi database Cloud Firestore yang sama dan otomatis menyinkronkan setiap pembaruan maupun siaran muat ulang versi terbaru.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={menuConfigForm.netlifyProjectUrl || CLOUDFLARE_DASHBOARD_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-navy-200 bg-white px-3 text-xs font-semibold text-navy-900 transition-colors hover:bg-navy-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Buka Cloudflare Dashboard</span>
                  </a>
                  <a
                    href={menuConfigForm.siNyiurWebUrl || SI_NYIUR_WEB_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Buka Web SI-NYIUR</span>
                  </a>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label htmlFor="cfg-cloudflare-dashboard" className="mb-1 block text-xs font-semibold text-slate-700">
                    URL Dashboard Cloudflare
                  </label>
                  <input
                    id="cfg-cloudflare-dashboard"
                    type="url"
                    maxLength={300}
                    value={menuConfigForm.netlifyProjectUrl}
                    onChange={(e) =>
                      setMenuConfigForm((p) => ({ ...p, netlifyProjectUrl: e.target.value }))
                    }
                    placeholder={CLOUDFLARE_DASHBOARD_URL}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label htmlFor="cfg-sinyiur-web" className="mb-1 block text-xs font-semibold text-slate-700">
                    URL Web Khusus SI-NYIUR
                  </label>
                  <input
                    id="cfg-sinyiur-web"
                    type="url"
                    maxLength={300}
                    value={menuConfigForm.siNyiurWebUrl}
                    onChange={(e) =>
                      setMenuConfigForm((p) => ({ ...p, siNyiurWebUrl: e.target.value }))
                    }
                    placeholder={SI_NYIUR_WEB_URL}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label htmlFor="cfg-cloudflare-hook" className="mb-1 block text-xs font-semibold text-slate-700">
                    Cloudflare Deploy Hook / Webhook URL (Opsional)
                  </label>
                  <input
                    id="cfg-cloudflare-hook"
                    type="url"
                    maxLength={300}
                    value={menuConfigForm.netlifyBuildHookUrl}
                    onChange={(e) =>
                      setMenuConfigForm((p) => ({ ...p, netlifyBuildHookUrl: e.target.value }))
                    }
                    placeholder="https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/..."
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700"
                  />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={menuConfigForm.autoSyncNetlify}
                    onChange={(e) =>
                      setMenuConfigForm((p) => ({ ...p, autoSyncNetlify: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-navy-700"
                  />
                  <span>Otomatis sinkronkan ke Cloudflare &amp; Web SI-NYIUR setiap kali menu berubah atau bertambah</span>
                </label>

                <button
                  type="button"
                  disabled={syncingNetlify}
                  onClick={handleManualSyncNetlify}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingNetlify ? 'animate-spin' : ''}`} />
                  <span>{syncingNetlify ? 'Menyinkronkan...' : 'Sinkronkan ke Cloudflare & SI-NYIUR Sekarang'}</span>
                </button>
              </div>

              {(appConfig.lastNetlifySyncAt || appConfig.lastNetlifySyncEvent) && (
                <p className="mt-2.5 border-t border-slate-200/80 pt-2 font-mono text-[11px] text-slate-600">
                  Sinkronisasi terakhir:{' '}
                  <span className="font-semibold text-slate-800">
                    {appConfig.lastNetlifySyncEvent || 'Perubahan konfigurasi'}
                  </span>
                  {appConfig.lastNetlifySyncAt
                    ? ` (${new Date(appConfig.lastNetlifySyncAt).toLocaleString('id-ID')})`
                    : ''}
                </p>
              )}
            </div>

            {/* Penambahan & Pengelolaan Menu Tambahan Dinamis */}
            <div className="border-t border-slate-200 pt-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-navy-900">
                    Tambah / Kelola Menu Sidebar Tambahan ({customMenus.length})
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Menu tambahan muncul otomatis di sidebar sebelah kiri pada seluruh aplikasi tertaut.
                  </p>
                </div>
                {editingMenuId && (
                  <button
                    type="button"
                    onClick={resetCustomMenuForm}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Batal Edit</span>
                  </button>
                )}
              </div>

              <form
                onSubmit={handleSaveCustomMenu}
                className="mb-5 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-12"
              >
                <div className="sm:col-span-5">
                  <label htmlFor="cm-title" className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Menu Baru
                  </label>
                  <input
                    id="cm-title"
                    type="text"
                    required
                    maxLength={60}
                    value={customMenuTitle}
                    onChange={(e) => setCustomMenuTitle(e.target.value)}
                    placeholder="Contoh: Jadwal Ujian / Info Sekolah / Dapodik"
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label htmlFor="cm-type" className="mb-1 block text-xs font-semibold text-slate-700">
                    Jenis Menu
                  </label>
                  <select
                    id="cm-type"
                    value={customMenuType}
                    onChange={(e) =>
                      setCustomMenuType(e.target.value === 'link' ? 'link' : 'page')
                    }
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                  >
                    <option value="page">Halaman Informasi</option>
                    <option value="link">Tautan Eksternal (HTTPS)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="cm-order" className="mb-1 block text-xs font-semibold text-slate-700">
                    Urutan
                  </label>
                  <input
                    id="cm-order"
                    type="number"
                    min={0}
                    max={1000}
                    value={customMenuOrder}
                    onChange={(e) => setCustomMenuOrder(Number(e.target.value))}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 focus:border-navy-700 focus:outline-none"
                  />
                </div>
                <div className="flex items-end sm:col-span-2">
                  <label className="flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={customMenuVisible}
                      onChange={(e) => setCustomMenuVisible(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-navy-900"
                    />
                    <span>Tampilkan</span>
                  </label>
                </div>

                {customMenuType === 'link' ? (
                  <div className="sm:col-span-10">
                    <label htmlFor="cm-url" className="mb-1 block text-xs font-semibold text-slate-700">
                      URL Tujuan (Wajib diawali https://)
                    </label>
                    <input
                      id="cm-url"
                      type="url"
                      required
                      maxLength={300}
                      value={customMenuUrl}
                      onChange={(e) => setCustomMenuUrl(e.target.value)}
                      placeholder="https://contoh-situs-sekolah.sch.id"
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700"
                    />
                  </div>
                ) : (
                  <div className="sm:col-span-10">
                    <label htmlFor="cm-content" className="mb-1 block text-xs font-semibold text-slate-700">
                      Isi Konten Halaman Informasi
                    </label>
                    <textarea
                      id="cm-content"
                      rows={3}
                      maxLength={2000}
                      value={customMenuContent}
                      onChange={(e) => setCustomMenuContent(e.target.value)}
                      placeholder="Tuliskan informasi, pengumuman, tata tertib, atau jadwal kegiatan yang tampil saat menu diklik..."
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-1 focus:ring-navy-700"
                    />
                  </div>
                )}

                <div className="flex items-end sm:col-span-2">
                  <button
                    type="submit"
                    disabled={savingCustomMenu}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-navy-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    <span>
                      {savingCustomMenu
                        ? 'Menyimpan...'
                        : editingMenuId
                        ? 'Perbarui Menu'
                        : 'Tambah Menu'}
                    </span>
                  </button>
                </div>
              </form>

              {customMenus.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[560px] border-collapse text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                      <tr>
                        <th className="w-16 px-3 py-2.5 text-center">Urutan</th>
                        <th className="px-3 py-2.5">Nama Menu</th>
                        <th className="w-36 px-3 py-2.5">Jenis</th>
                        <th className="w-28 px-3 py-2.5">Status</th>
                        <th className="w-32 px-3 py-2.5 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {customMenus.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500">
                            {item.orderIndex}
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-900">{item.title}</td>
                          <td className="px-3 py-2 text-slate-600">
                            {item.menuType === 'link' ? 'Tautan HTTPS' : 'Halaman Info'}
                          </td>
                          <td className="px-3 py-2 text-slate-700">
                            {item.isVisible ? 'Tampil' : 'Disembunyikan'}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleToggleMenuVisibility(item)}
                                title={item.isVisible ? 'Sembunyikan menu' : 'Tampilkan menu'}
                                className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                              >
                                {item.isVisible ? (
                                  <Eye className="h-3.5 w-3.5" />
                                ) : (
                                  <EyeOff className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartEditMenu(item)}
                                title="Edit menu"
                                className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-navy-700 hover:bg-slate-100"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingMenuId === item.id}
                                onClick={() => handleDeleteCustomMenu(item.id)}
                                title="Hapus menu"
                                className="inline-flex h-7 w-7 items-center justify-center rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      )}

      {/* Export Backup & Optional Legacy Migration */}
      {canManageSettings && activeSection === 'all' && (
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-navy-900">Cadangan Data &amp; Migrasi</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Ekspor salinan data Cloud saat ini ke file JSON atau unggah data lokal lama ke Cloud Firestore.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {hasLegacyData && (
              <button
                type="button"
                disabled={migrating}
                onClick={handleMigrateLegacy}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-cyan-200 bg-cyan-50 px-3.5 text-xs font-semibold text-cyan-900 hover:bg-cyan-100 disabled:opacity-60"
              >
                <CloudUpload className="h-4 w-4" />
                <span>{migrating ? 'Mengunggah...' : 'Migrasikan Data Lokal ke Cloud'}</span>
              </button>
            )}
            {isSupabaseConfigured() && (
              <button
                type="button"
                disabled={syncingSupabaseBackup}
                onClick={handleSyncSupabaseBackup}
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${syncingSupabaseBackup ? 'animate-spin' : ''}`} />
                <span>{syncingSupabaseBackup ? 'Menyinkronkan...' : 'Sinkronkan Cadangan Supabase'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              <span>Unduh Backup (.json)</span>
            </button>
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
    </section>
  );
};
