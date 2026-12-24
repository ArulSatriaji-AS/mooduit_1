import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'react-hot-toast';
import { 
  User, 
  LogOut,
  ChevronRight,
  ChevronDown,
  Shield,
  ArrowLeft,
  Camera,
  Eye,
  EyeOff,
  BookOpen,
  X,
  Gift,
  Loader2,
  Calendar,
  RotateCcw,
  AlertTriangle,
  Sparkles,
  ExternalLink,
  ArrowLeftRight,
  Trash2,
  Plus
} from 'lucide-react';
import { useThemeLanguage } from '../context/ThemeLanguageContext';
import { BirthdayModal, isUserBirthdayToday } from './BirthdayModal';
import {
  MonthlyResetSettings,
  DEFAULT_MONTHLY_RESET_SETTINGS,
  loadLocalMonthlyResetSettings,
  saveLocalMonthlyResetSettings,
  updateMonthlyResetSettingsAPI,
  triggerManualMonthlyResetAPI,
} from '../utils/monthlyCycle';
import { generateBirthdayPoster } from '../utils/birthdayPoster';
import { fetchAiBirthdayWish, sendBirthdayEmail } from '../utils/birthdayEmail';
import {
  getAutoNotifPrefs,
  setAutoNotifMaster,
} from '../hooks/useAutoNotifications';
import {
  SavedAccount,
  loadSavedAccounts,
  upsertSavedAccount,
  removeSavedAccount,
} from '../utils/savedAccounts';
import './Settings.css';

interface SettingsProps {
  onLogout?: () => void;
  isLoggedIn?: boolean;
  onRequestAuth?: () => void;
  onSwitchAccount?: (account: SavedAccount) => void;
  monthlyResetSettings?: MonthlyResetSettings;
  onMonthlyResetChange?: (settings: MonthlyResetSettings) => void;
}

export default function Settings({ onLogout, isLoggedIn = true, onRequestAuth, onSwitchAccount, monthlyResetSettings, onMonthlyResetChange }: SettingsProps) {
  const { theme, toggleTheme, language, setLanguage, t } = useThemeLanguage();
  const [notifEnabled, setNotifEnabled] = useState(() => getAutoNotifPrefs().enabled);
  const [isLangOpen, setIsLangOpen] = useState(false);
  const langBtnRef = useRef<HTMLButtonElement>(null);
  const [langMenuPos, setLangMenuPos] = useState<{ top: number; right: number } | null>(null);
  const darkMode = theme === 'dark';

  const [currentAvatar, setCurrentAvatar] = useState(() => {
    const email = localStorage.getItem('userEmail');
    const savedLocalAvatar = email ? localStorage.getItem(`avatar_${email}`) : null;
    return localStorage.getItem('userAvatar') || savedLocalAvatar || 'https://api.dicebear.com/7.x/avataaars/svg?seed=Arul';
  });
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState(false);
  const [isEditingPassword, setIsEditingPassword] = useState(false);

  // VIEW NAVIGATION STATE
  const [activeView, setActiveView] = useState<'main' | 'profile' | 'donation' | 'feedback' | 'switch-account'>('main');
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>(() => loadSavedAccounts());

  // USER PROFILE FIELDS
  const [userName, setUserName] = useState(() => {
    if (!isLoggedIn) return 'Mode Tamu';
    return localStorage.getItem('userName') || 'Pengguna MOODUIT';
  });
  const [userEmail] = useState(() => {
    if (!isLoggedIn) return '';
    return localStorage.getItem('userEmail') || '';
  });
  const [userDob, setUserDob] = useState(() => {
    return localStorage.getItem('userDob') || '';
  });
  const [userId] = useState(() => {
    return localStorage.getItem('userId') || '';
  });
  const [authProvider] = useState(() => {
    return localStorage.getItem('authProvider') || 'local';
  });
  const isGoogleUser = authProvider === 'google' || localStorage.getItem('authProvider') === 'google';

  const [cycleSettings, setCycleSettings] = useState<MonthlyResetSettings>(() =>
    monthlyResetSettings || loadLocalMonthlyResetSettings(localStorage.getItem('userEmail') || undefined)
  );
  const [isSavingCycle, setIsSavingCycle] = useState(false);
  const [isResetConfirmModalOpen, setIsResetConfirmModalOpen] = useState(false);
  const [isResetCalendarOpen, setIsResetCalendarOpen] = useState(false);
  const resetCalendarRef = useRef<HTMLDivElement>(null);

  // Donasi Peduli Bencana & Kirim Saran ke Pengembang
  const RUMAH_ZAKAT_DONATION_URL =
    'https://www.rumahzakat.org/donasi/bantu-gempa-ntt?source=1012022001023&utm_campaign=button_list_PeduliGempaNTT&utm_medium=referral&utm_source=later-linkinbio';
  const DEVELOPER_EMAIL = 'arulsatriaji5@gmail.com';

  const [feedbackSubject, setFeedbackSubject] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [isSendingFeedback, setIsSendingFeedback] = useState(false);
  const [feedbackStatus, setFeedbackStatus] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);

  const triggerMailtoFallback = (targetEmail: string, subjectText: string, message: string) => {
    const cleanTarget = targetEmail || DEVELOPER_EMAIL;
    const finalSubject = subjectText.trim() || `[MOODUIT] Masukan dari ${userName || 'Pengguna'}`;
    const body = [
      `Nama: ${userName || 'Pengguna MOODUIT'}`,
      `Email: ${userEmail || '-'}`,
      '',
      message,
    ].join('\n');
    const mailtoHref = `mailto:${encodeURIComponent(cleanTarget)}?subject=${encodeURIComponent(finalSubject)}&body=${encodeURIComponent(body)}`;
    const link = document.createElement('a');
    link.href = mailtoHref;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSendFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubject = feedbackSubject.trim();
    const cleanMsg = feedbackMessage.trim();
    if (!cleanMsg) {
      setFeedbackStatus({
        type: 'error',
        text: t('Tulis pesan terlebih dahulu sebelum mengirim.', 'Please write your message before sending.'),
      });
      return;
    }

    setIsSendingFeedback(true);
    setFeedbackStatus(null);
    let devEmailFound = DEVELOPER_EMAIL;

    try {
      const apiRes = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userName: userName || 'Pengguna MOODUIT',
          userEmail: userEmail || '',
          subject: cleanSubject || `Masukan MOODUIT - ${userName || 'Pengguna'}`,
          topic: cleanSubject || 'Masukan Umum',
          message: cleanMsg,
        }),
      });
      const apiData = await apiRes.json().catch(() => null);
      if (apiData?.developerEmail) devEmailFound = String(apiData.developerEmail);

      if (apiRes.ok && apiData?.success) {
        setFeedbackSubject('');
        setFeedbackMessage('');
        const okText = t(
          `Pesan kamu berhasil terkirim ke ${devEmailFound}. Terima kasih!`,
          `Your message was sent to ${devEmailFound}. Thank you!`
        );
        setFeedbackStatus({ type: 'success', text: okText });
        toast.success(okText);
        return;
      }

      // Automatic mailto fallback
      triggerMailtoFallback(devEmailFound, cleanSubject, cleanMsg);
      const infoText = t(
        `Membuka aplikasi email default ke ${devEmailFound}.`,
        `Opening your default email app addressed to ${devEmailFound}.`
      );
      setFeedbackStatus({ type: 'info', text: infoText });
      toast.success(infoText);
    } catch {
      triggerMailtoFallback(devEmailFound, cleanSubject, cleanMsg);
      setFeedbackStatus({
        type: 'info',
        text: t(
          `Layanan kirim langsung belum tersedia. Aplikasi email default ke ${devEmailFound} dibuka sebagai alternatif.`,
          `Direct sending is unavailable. Opening your default email app to ${devEmailFound}.`
        ),
      });
    } finally {
      setIsSendingFeedback(false);
    }
  };

  React.useEffect(() => {
    if (!isResetCalendarOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsResetCalendarOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (resetCalendarRef.current && !resetCalendarRef.current.contains(e.target as Node)) {
        setIsResetCalendarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isResetCalendarOpen]);

  React.useEffect(() => {
    if (monthlyResetSettings) {
      setCycleSettings(monthlyResetSettings);
    }
  }, [monthlyResetSettings]);

  React.useEffect(() => {
    if (userEmail) {
      fetch(`/api/users/profile?email=${encodeURIComponent(userEmail)}`, { credentials: 'include' })
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (data) {
            if (data.dob) {
              setUserDob(data.dob);
              localStorage.setItem('userDob', data.dob);
            }
            if (data.name && data.name !== userName) {
              setUserName(data.name);
              localStorage.setItem('userName', data.name);
            }
            if (typeof data.monthly_reset_enabled !== 'undefined') {
              const synced: MonthlyResetSettings = {
                monthly_reset_enabled: Boolean(data.monthly_reset_enabled),
                monthly_reset_day: Math.min(28, Math.max(1, Number(data.monthly_reset_day || 1))),
                cycle_start_date: String(data.cycle_start_date || ''),
                cycle_reset_at: String(data.cycle_reset_at || ''),
                last_reset_period: String(data.last_reset_period || ''),
              };
              setCycleSettings(synced);
              saveLocalMonthlyResetSettings(userEmail, synced);
              onMonthlyResetChange?.(synced);
            }
          }
        })
        .catch(err => console.warn("Failed to fetch user profile:", err));
    }
  }, [userEmail]);

  // BIRTHDAY POSTER & EMAIL TEST STATES
  const [isTestingBirthday, setIsTestingBirthday] = useState<boolean>(false);
  const [isBirthdayPreviewOpen, setIsBirthdayPreviewOpen] = useState<boolean>(false);
  const [previewBirthdayWish, setPreviewBirthdayWish] = useState<string>('');
  const [previewPosterUrl, setPreviewPosterUrl] = useState<string>('');

  const handleToggleMonthlyReset = async () => {
    if (!userEmail || isSavingCycle) return;
    setIsSavingCycle(true);
    const nextEnabled = !cycleSettings.monthly_reset_enabled;
    const optimistic: MonthlyResetSettings = {
      ...cycleSettings,
      monthly_reset_enabled: nextEnabled,
    };
    setCycleSettings(optimistic);
    onMonthlyResetChange?.(optimistic);
    try {
      const updated = await updateMonthlyResetSettingsAPI(userEmail, nextEnabled, cycleSettings.monthly_reset_day || 1);
      setCycleSettings(updated);
      onMonthlyResetChange?.(updated);
      toast.success(
        nextEnabled
          ? t(
              `Siklus & Reset Bulanan AKTIF (reset tiap tanggal ${updated.monthly_reset_day}).`,
              `Monthly Balance Cycle ON (resets on day ${updated.monthly_reset_day}).`
            )
          : t(
              'Siklus & Reset Bulanan NONAKTIF. Saldo kembali menghitung seluruh riwayat.',
              'Monthly Balance Cycle OFF. Balance now includes all-time history.'
            )
      );
    } catch (err: any) {
      toast.error(err?.message || t('Gagal menyinkronkan siklus bulanan ke server, tersimpan sementara di perangkat.', 'Failed to sync monthly cycle to server; saved locally.'));
    } finally {
      setIsSavingCycle(false);
    }
  };

  const handleChangeResetDay = async (nextDay: number) => {
    if (!userEmail || isSavingCycle) return;
    setIsSavingCycle(true);
    try {
      const updated = await updateMonthlyResetSettingsAPI(userEmail, cycleSettings.monthly_reset_enabled, nextDay);
      setCycleSettings(updated);
      onMonthlyResetChange?.(updated);
      toast.success(
        t(`Tanggal reset siklus diatur ke tanggal ${updated.monthly_reset_day}.`, `Cycle reset day set to day ${updated.monthly_reset_day}.`)
      );
    } catch (err: any) {
      toast.error(err?.message || t('Gagal menyimpan tanggal reset.', 'Failed to save reset day.'));
    } finally {
      setIsSavingCycle(false);
    }
  };

  const handleConfirmManualReset = async () => {
    if (!userEmail || isSavingCycle) return;
    setIsSavingCycle(true);
    try {
      const updated = await triggerManualMonthlyResetAPI(userEmail, cycleSettings.monthly_reset_day || 1);
      setCycleSettings(updated);
      onMonthlyResetChange?.(updated);
      setIsResetConfirmModalOpen(false);
      toast.success(
        t(
          'Saldo Aktif bulan ini berhasil direset ke Rp 0! Semua riwayat lama tetap aman di Riwayat & Analisa.',
          'Active balance reset to Rp 0! All past transactions remain safe in History & Analysis.'
        )
      );
    } catch (err: any) {
      toast.error(err?.message || t('Gagal mereset saldo.', 'Failed to reset balance.'));
    } finally {
      setIsSavingCycle(false);
    }
  };

  const handleTestBirthdayCelebration = async () => {
    if (isTestingBirthday) return;
    setIsTestingBirthday(true);
    const toastId = toast.loading(
      t('Menyiapkan ucapan AI, poster 1080×1350 & mengirim email...', 'Generating AI wish, 1080×1350 poster & sending email...')
    );
    try {
      const displayName = userName.trim() || 'Sobat Cuan';
      const aiWish = await fetchAiBirthdayWish(displayName, language);
      const posterDataUrl = await generateBirthdayPoster(displayName, aiWish);
      setPreviewBirthdayWish(aiWish);
      setPreviewPosterUrl(posterDataUrl);
      setIsBirthdayPreviewOpen(true);

      const emailResult = await sendBirthdayEmail({
        userEmail,
        userName: displayName,
        customAiMessage: aiWish,
        posterDataUrl,
        isTest: true,
      });

      toast.dismiss(toastId);
      if (emailResult.sent) {
        toast.success(emailResult.message);
      } else {
        toast.success(
          t(
            'Poster 1080×1350 berhasil dibuat! (Email provider belum dikonfigurasi di .env)',
            '1080×1350 poster generated! (Email provider not yet configured in .env)'
          )
        );
      }
    } catch (err: any) {
      toast.dismiss(toastId);
      toast.error(err?.message || t('Gagal menguji poster & email ulang tahun.', 'Failed to test birthday poster & email.'));
    } finally {
      setIsTestingBirthday(false);
    }
  };

  // CHANGE PASSWORD FIELDS
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // AVATAR FILE REF
  const fileInputRef = useRef<HTMLInputElement>(null);

  const safeStorageSet = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      console.warn(`localStorage quota exceeded or failed setting key '${key}':`, e);
    }
  };

  const compressImage = (file: File, maxWidth = 256, maxHeight = 256, quality = 0.85): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > maxWidth) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            }
          } else {
            if (height > maxHeight) {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            resolve(dataUrl);
          } else {
            resolve(e.target?.result as string);
          }
        };
        img.onerror = () => resolve(e.target?.result as string);
        img.src = e.target?.result as string;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  };

  const syncProfileAndSession = async (newAvatar: string, newName: string, newDob?: string) => {
    safeStorageSet('userAvatar', newAvatar);
    if (userEmail) {
      safeStorageSet(`avatar_${userEmail}`, newAvatar);
    }
    safeStorageSet('userName', newName);
    const dobToSave = newDob !== undefined ? newDob : userDob;
    if (dobToSave) {
      safeStorageSet('userDob', dobToSave);
    }

    try {
      const savedUserStr = localStorage.getItem('mooduit_user');
      if (savedUserStr) {
        const u = JSON.parse(savedUserStr);
        u.picture = newAvatar;
        u.avatar = newAvatar;
        u.name = newName;
        u.dob = dobToSave;
        safeStorageSet('mooduit_user', JSON.stringify(u));
      }
      const savedSessionStr = localStorage.getItem('mooduit_session');
      if (savedSessionStr) {
        const s = JSON.parse(savedSessionStr);
        if (s.user) {
          s.user.picture = newAvatar;
          s.user.avatar = newAvatar;
          s.user.name = newName;
          s.user.dob = dobToSave;
          safeStorageSet('mooduit_session', JSON.stringify(s));
        }
      }
    } catch (e) {
      console.error('Error updating local session data:', e);
    }

    window.dispatchEvent(new Event('avatarChanged'));
    window.dispatchEvent(new CustomEvent('profileUpdated', {
      detail: { name: newName, picture: newAvatar, dob: dobToSave }
    }));

    if (userEmail) {
      const updatedAccounts = upsertSavedAccount({
        id: userId || userEmail,
        name: newName,
        email: userEmail,
        avatarUrl: newAvatar,
        dob: dobToSave,
        authProvider,
      });
      setSavedAccounts(updatedAccounts);
    }

    if (userEmail) {
      const response = await fetch('/api/update-profile', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: userEmail, name: newName, picture: newAvatar, dob: dobToSave })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update profile');
      }
      return data;
    }

    return null;
  };

  const handleAvatarClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressedDataUrl = await compressImage(file, 256, 256, 0.85);
        if (compressedDataUrl) {
          setCurrentAvatar(compressedDataUrl);
          await syncProfileAndSession(compressedDataUrl, userName);
        }
      } catch (err) {
        console.error('Error compressing image:', err);
      }
    }
  };

  const handleLogout = () => {
    if (onLogout) {
      onLogout();
    }
  };

  const avatarOptions = [
    'https://api.dicebear.com/7.x/avataaars/svg?seed=Arul',
    'https://api.dicebear.com/7.x/avataaars/svg?seed=Felix',
    'https://api.dicebear.com/7.x/avataaars/svg?seed=Aneka',
    'https://api.dicebear.com/7.x/avataaars/svg?seed=Milo',
    'https://api.dicebear.com/7.x/avataaars/svg?seed=Tinkerbell',
    'https://api.dicebear.com/7.x/avataaars/svg?seed=Snuggles'
  ];

  return (
    <div className="w-full max-w-full px-4 mx-auto box-border min-h-screen overflow-x-hidden flex flex-col items-center pb-32 md:pb-12 !bg-transparent dark:bg-slate-900">
      
      {/* CONTAINER KONTEN - LEBAR SEJAJAR DENGAN HALAMAN LAIN */}
      <div className="max-w-5xl w-full mx-auto flex flex-col gap-5 pt-6 md:pt-10 !bg-transparent box-border">
        
        <AnimatePresence mode="wait">
          {activeView === 'main' ? (
            <motion.div
              key="main-settings"
              initial={{ opacity: 0, x: -15 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 15 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className="w-full flex flex-col gap-5 !bg-transparent"
            >
              {/* Judul Halaman */}
              <h1 className="text-2xl sm:text-3xl font-bold text-[#0A192F] dark:text-white mb-2 md:mb-4 text-left w-full">
                {t("Pengaturan", "Settings")}
              </h1>

              {/* BUNGKUSAN SEMUA KARTU PENGATURAN */}
              <div className="w-full flex flex-col gap-4">
                <div 
                  onClick={() => setActiveView('profile')}
                  className="w-full card-mooduit overflow-hidden mb-4 p-0 cursor-pointer border border-[#CBD5E1] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all duration-200"
                >
                  <div className="p-4 d-flex align-items-center justify-content-between bg-white dark:bg-slate-800 min-w-0 w-full overflow-hidden">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0, flex: 1, overflow: 'hidden' }}>
                      {/* Kunci Bulat Sempurna (Anti-Melar) */}
                      <div style={{ width: '60px', height: '60px', flexShrink: 0, borderRadius: '50%', overflow: 'hidden', border: '2px solid #CBD5E1' }}>
                        <img 
                          src={currentAvatar} 
                          alt="Profile" 
                          style={{ width: '100%', height: '100%', objectFit: 'cover', backgroundColor: '#ffffff' }} 
                        />
                      </div>
                      <div className="min-w-0 flex-1 overflow-hidden" style={{ minWidth: 0, overflow: 'hidden' }}>
                        <h2 
                          className="truncate text-base sm:text-lg font-bold text-[#0A192F] dark:text-white mb-0.5"
                        >
                          {isLoggedIn ? userName : t("Mode Tamu", "Guest Mode")}
                        </h2>
                        <p 
                          className="truncate text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] mb-0 font-semibold"
                        >
                          {isLoggedIn ? userEmail : t("Data tersimpan lokal di perangkat ini", "Data saved locally on this device")}
                        </p>
                      </div>
                    </div>
                    {isLoggedIn ? (
                      <button className="btn btn-light btn-sm rounded-circle p-2 flex-shrink-0 text-[#0A192F] dark:text-white"><ChevronRight size={18} /></button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestAuth?.();
                        }}
                        className="px-3.5 py-2 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-xs border-0 cursor-pointer shrink-0"
                      >
                        {t("Masuk", "Sign In")}
                      </button>
                    )}
                  </div>
                </div>

                <h2 className="font-bold text-[#334155] dark:text-[#CBD5E1] text-xs sm:text-sm uppercase tracking-wider mb-3 px-2">{t("Aplikasi", "Application")}</h2>
                
                {/* Container Mode Gelap Berbentuk Kapsul/Pil Halus Standalone */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '1rem',
                  marginBottom: '1rem',
                  width: '100%',
                  backgroundColor: theme === 'dark' ? '#1e293b' : '#ffffff',
                  borderRadius: '1rem',
                  boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)',
                  border: theme === 'dark' ? '1px solid #334155' : '1px solid #f1f5f9',
                  overflow: 'hidden',
                  boxSizing: 'border-box'
                }}>
                  
                  {/* Bagian Kiri: Teks Ringkas */}
                  <div className="flex-grow-1 min-w-0" style={{ display: 'flex', alignItems: 'center', minWidth: 0, overflow: 'hidden' }}>
                    <span className="truncate text-sm sm:text-base font-bold text-[#112F58] dark:text-white">
                      {t("Mode Gelap", "Dark Mode")}
                    </span>
                  </div>

                  {/* Bagian Kanan: Toggle Kapsul Elegan */}
                  <button 
                    onClick={toggleTheme}
                    className="flex-shrink-0"
                    style={{
                      position: 'relative',
                      width: '3.5rem',
                      height: '1.75rem',
                      display: 'flex',
                      alignItems: 'center',
                      backgroundColor: theme === 'dark' ? '#112F58' : '#e2e8f0',
                      borderRadius: '9999px',
                      padding: '0.25rem',
                      transition: 'background-color 0.3s',
                      border: 'none',
                      cursor: 'pointer',
                      outline: 'none',
                      flexShrink: 0
                    }}
                  >
                    <div style={{
                      width: '1.25rem',
                      height: '1.25rem',
                      backgroundColor: '#ffffff',
                      borderRadius: '9999px',
                      boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
                      transform: theme === 'dark' ? 'translateX(1.75rem)' : 'translateX(0)',
                      transition: 'transform 0.3s',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      {theme === 'dark' ? (
                        <svg style={{ width: '0.75rem', height: '0.75rem', color: '#112F58' }} fill="currentColor" viewBox="0 0 20 20"><path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z"></path></svg>
                      ) : (
                        <svg style={{ width: '0.75rem', height: '0.75rem', color: '#f97316' }} fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4 8a4 4 0 11-8 0 4 4 0 018 0zm-.464 4.95l.707.707a1 1 0 001.414-1.414l-.707-.707a1 1 0 00-1.414 1.414zm2.12-10.607a1 1 0 010 1.414l-.706.707a1 1 0 11-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 11a1 1 0 100-2h-1a1 1 0 100 2h1zm-7 4a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM5.05 6.464A1 1 0 106.465 5.05l-.708-.707a1 1 0 00-1.414 1.414l.707.707zm1.414 8.486l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 1.414zM4 11a1 1 0 100-2H3a1 1 0 000 2h1z" clipRule="evenodd"></path></svg>
                      )}
                    </div>
                  </button>
                </div>

                <div
                  className="w-full card-mooduit mb-4 p-0 box-border relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm"
                  style={{ borderRadius: '16px' }}
                >
                  <div className="list-group list-group-flush border-0 rounded-none">
                    <div className="list-group-item d-flex align-items-center justify-content-between p-3 border-0 border-bottom w-full flex-nowrap relative bg-transparent" style={{ minWidth: 0, borderRadius: 0 }}>
                      <div className="d-flex align-items-center flex-grow-1 min-w-0 overflow-hidden" style={{ minWidth: 0 }}>
                        <span className="font-semibold text-sm sm:text-base truncate text-slate-800 dark:text-slate-100" style={{ minWidth: 0 }}>{t("Bahasa", "Language")}</span>
                      </div>
                      
                      {/* CUSTOM DROPDOWN LANGUAGE */}
                      <div className="relative flex-shrink-0">
                        <button
                          ref={langBtnRef}
                          type="button"
                          onClick={() => {
                            if (!isLangOpen && langBtnRef.current) {
                              const rect = langBtnRef.current.getBoundingClientRect();
                              setLangMenuPos({
                                top: rect.bottom + 8,
                                right: Math.max(12, window.innerWidth - rect.right),
                              });
                            }
                            setIsLangOpen((prev) => !prev);
                          }}
                          className="flex items-center justify-end gap-2 bg-transparent border-0 rounded-none !text-[#112F58] dark:!text-slate-100 font-extrabold cursor-pointer p-0 m-0 outline-none focus:outline-none focus:ring-0 shadow-none text-xs sm:text-sm"
                          style={{ borderRadius: 0 }}
                          id="language_dropdown_button"
                        >
                          <span>{language === 'id' ? t("Bahasa Indonesia", "Indonesian") : t("Bahasa Inggris", "English")}</span>
                          <ChevronDown size={16} className={`transition-transform duration-200 ${isLangOpen ? 'rotate-180 text-[#112F58] dark:text-slate-100' : 'text-slate-400 dark:text-slate-300'}`} />
                        </button>

                        {isLangOpen && langMenuPos && (
                          <>
                            {/* Backdrop to catch clicks outside */}
                            <div 
                              className="fixed inset-0 z-[1990] bg-transparent" 
                              onClick={() => setIsLangOpen(false)}
                            />
                            {/* Curved Pop-up Menu positioned outside overflow-hidden card */}
                            <div
                              className="fixed w-48 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-2xl shadow-xl overflow-hidden z-[2000]"
                              style={{ top: `${langMenuPos.top}px`, right: `${langMenuPos.right}px` }}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setLanguage('id');
                                  setIsLangOpen(false);
                                }}
                                className={`w-full text-left px-4 py-3 text-sm font-bold !text-[#112F58] dark:!text-slate-100 transition-colors cursor-pointer border-0 border-b border-slate-100 dark:border-slate-600 ${
                                  language === 'id' ? 'bg-slate-100 dark:bg-slate-700' : 'bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700'
                                }`}
                              >
                                {t("Bahasa Indonesia", "Indonesian")}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setLanguage('en');
                                  setIsLangOpen(false);
                                }}
                                className={`w-full text-left px-4 py-3 text-sm font-bold !text-[#112F58] dark:!text-slate-100 transition-colors cursor-pointer border-0 ${
                                  language === 'en' ? 'bg-slate-100 dark:bg-slate-700' : 'bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700'
                                }`}
                              >
                                {t("Bahasa Inggris", "English")}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                    <button 
                      onClick={() => setIsGuideModalOpen(true)}
                      className="privacy-btn d-flex align-items-center justify-content-between p-3 border-0 w-full overflow-hidden flex-nowrap"
                      type="button"
                      style={{ minWidth: 0 }}
                    >
                      <div className="privacy-left d-flex align-items-center flex-grow-1 min-w-0 overflow-hidden" style={{ minWidth: 0 }}>
                        <div className="text-left min-w-0 flex-1">
                          <span className="privacy-text truncate font-bold text-slate-800 dark:text-slate-100 block text-sm sm:text-base" style={{ margin: 0 }}>
                            {t("Panduan Aplikasi", "App Guide")}
                          </span>
                          <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 block mt-0.5 truncate">
                            {t("Fitur, cara penggunaan & tips keuangan", "Features, usage guide & money tips")}
                          </span>
                        </div>
                      </div>
                      <ChevronRight size={18} className="privacy-chevron flex-shrink-0" />
                    </button>
                  </div>
                </div>

                {/* SIKLUS & RESET UANG BULANAN */}
                <h2 className="font-bold text-[#334155] dark:text-[#CBD5E1] text-xs sm:text-sm uppercase tracking-wider mb-1 px-2">
                  {t("Siklus & Reset Uang Bulanan", "Monthly Cycle & Balance Reset")}
                </h2>
                <div className="w-full card-mooduit p-4 sm:p-5 mb-4 border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 rounded-2xl flex flex-col gap-4 relative overflow-visible">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-extrabold text-[#0A192F] dark:text-white m-0">
                        {t("Siklus & Reset Uang Bulanan", "Monthly Cycle & Balance Reset")}
                      </h3>
                      <p className="text-xs sm:text-sm font-medium text-[#334155] dark:text-[#CBD5E1] mt-1 mb-0">
                        {t(
                          "Atur tanggal reset saldo aktif setiap bulan (misal tanggal gajian). Riwayat lama tetap aman tersimpan di Riwayat, Analisa, & AI.",
                          "Set a monthly active balance reset day (e.g., payday). Past records stay intact in History, Analysis & AI."
                        )}
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={cycleSettings.monthly_reset_enabled}
                      disabled={isSavingCycle}
                      onClick={handleToggleMonthlyReset}
                      className="flex-shrink-0 border-0 cursor-pointer transition-colors"
                      style={{
                        position: 'relative',
                        width: '3.5rem',
                        height: '1.85rem',
                        display: 'flex',
                        alignItems: 'center',
                        backgroundColor: cycleSettings.monthly_reset_enabled ? '#112F58' : '#CBD5E1',
                        borderRadius: '9999px',
                        padding: '0.25rem',
                      }}
                    >
                      <span
                        style={{
                          width: '1.35rem',
                          height: '1.35rem',
                          backgroundColor: '#FFFFFF',
                          borderRadius: '9999px',
                          boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                          transform: cycleSettings.monthly_reset_enabled ? 'translateX(1.65rem)' : 'translateX(0)',
                          transition: 'transform 0.25s ease',
                        }}
                      />
                    </button>
                  </div>

                  {/* Status Siklus */}
                  <div className="rounded-xl p-3.5 border border-[#CBD5E1] dark:border-slate-600 bg-slate-50 dark:bg-[#0F172A] text-left">
                    <div className="flex items-center justify-between gap-3 mb-1">
                      <span className="text-xs sm:text-sm font-extrabold text-[#0A192F] dark:text-white min-w-0 leading-snug">
                        {cycleSettings.monthly_reset_enabled
                          ? t("Status: Siklus Bulanan AKTIF", "Status: Monthly Cycle ON")
                          : t("Status: Mode Normal (Semua Waktu)", "Status: Normal Mode (All-Time)")}
                      </span>
                      <span
                        className={`whitespace-nowrap shrink-0 px-3 py-1 rounded-full text-xs font-bold leading-none ${
                          cycleSettings.monthly_reset_enabled
                            ? 'bg-[#047857] text-white'
                            : 'bg-[#334155] text-white'
                        }`}
                      >
                        {cycleSettings.monthly_reset_enabled ? 'ON' : 'OFF'}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] m-0 font-medium leading-relaxed">
                      {cycleSettings.monthly_reset_enabled
                        ? t(
                            `Saldo Aktif saat ini menghitung transaksi sejak ${cycleSettings.cycle_start_date || '-'} (reset otomatis tiap tanggal ${cycleSettings.monthly_reset_day}).`,
                            `Active balance counts transactions since ${cycleSettings.cycle_start_date || '-'} (auto-resets on day ${cycleSettings.monthly_reset_day}).`
                          )
                        : t(
                            "Aktifkan toggle di atas jika ingin saldo aktif dimulai ulang Rp 0 setiap tanggal tertentu tiap bulan.",
                            "Enable the toggle above to restart active balance from Rp 0 on a chosen day each month."
                          )}
                    </p>
                  </div>

                  {/* Pilih Tanggal Reset & Tombol Manual */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div className="flex flex-col gap-1.5 text-left relative" ref={resetCalendarRef}>
                      <label
                        id="monthly_reset_day_label"
                        className="text-xs sm:text-sm font-bold text-[#0A192F] dark:text-white"
                      >
                        {t("Tanggal Reset Bulanan (1–28)", "Monthly Reset Day (1–28)")}
                      </label>

                      <button
                        type="button"
                        aria-labelledby="monthly_reset_day_label"
                        aria-haspopup="dialog"
                        aria-expanded={isResetCalendarOpen}
                        disabled={isSavingCycle}
                        onClick={() => setIsResetCalendarOpen((prev) => !prev)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-[#0F172A] text-[#0A192F] dark:text-white font-semibold text-sm flex items-center justify-between gap-2 cursor-pointer transition-all hover:border-[#112F58] dark:hover:border-sky-400 focus:outline-none focus:ring-2 focus:ring-[#112F58]"
                      >
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          <Calendar size={16} className="shrink-0 text-[#0A192F] dark:text-[#B9AB8C]" />
                          <span className="truncate tabular-nums">
                            {t(`Tanggal ${cycleSettings.monthly_reset_day} setiap bulan`, `Day ${cycleSettings.monthly_reset_day} of every month`)}
                          </span>
                        </span>
                        <ChevronDown
                          size={16}
                          className={`shrink-0 text-[#334155] dark:text-[#CBD5E1] transition-transform duration-200 ${
                            isResetCalendarOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      <AnimatePresence>
                        {isResetCalendarOpen && (
                          <motion.div
                            role="dialog"
                            aria-label={t("Pilih Tanggal Reset 1 sampai 28", "Pick Reset Date 1 to 28")}
                            initial={{ opacity: 0, y: 6, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 6, scale: 0.98 }}
                            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                            className="absolute left-0 top-full mt-2 z-50 w-full max-w-[340px] md:w-[356px] md:max-w-none rounded-2xl bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-600 shadow-xl p-3.5 md:p-4"
                          >
                            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#CBD5E1] dark:border-slate-700">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-[#112F58] text-white flex items-center justify-center shrink-0">
                                  <Calendar size={16} />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs md:text-sm font-extrabold text-[#0A192F] dark:text-white leading-tight truncate">
                                    {t("Pilih Tanggal Reset", "Select Reset Date")}
                                  </div>
                                  <div className="text-[11px] md:text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] leading-tight mt-0.5">
                                    {t("Tanggal 1 – 28 tiap bulan", "Days 1 – 28 monthly")}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setIsResetCalendarOpen(false)}
                                aria-label={t("Tutup kalender", "Close calendar")}
                                className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                                style={{ borderRadius: "9999px" }}
                              >
                                <X size={18} strokeWidth={2.2} />
                              </button>
                            </div>

                            <div className="grid grid-cols-7 gap-1.5 md:gap-2">
                              {Array.from({ length: 28 }, (_, i) => i + 1).map((dayNum) => {
                                const isSelected = cycleSettings.monthly_reset_day === dayNum;
                                const isToday = new Date().getDate() === dayNum;
                                return (
                                  <button
                                    key={dayNum}
                                    type="button"
                                    disabled={isSavingCycle}
                                    onClick={() => {
                                      setIsResetCalendarOpen(false);
                                      if (dayNum !== cycleSettings.monthly_reset_day) {
                                        handleChangeResetDay(dayNum);
                                      }
                                    }}
                                    aria-label={t(`Tanggal ${dayNum}`, `Day ${dayNum}`)}
                                    aria-pressed={isSelected}
                                    className={`h-9 md:h-10 w-full rounded-lg text-xs md:text-sm font-semibold tabular-nums flex items-center justify-center cursor-pointer transition-all p-0 ${
                                      isSelected
                                        ? 'bg-[#112F58] text-white border-0 shadow-sm'
                                        : isToday
                                          ? 'bg-[#B9AB8C] text-[#0A192F] border border-[#0A192F]/30 hover:brightness-95'
                                          : 'bg-slate-50 dark:bg-[#0F172A] text-[#0A192F] dark:text-white border border-[#CBD5E1] dark:border-slate-700 hover:bg-[#B9AB8C]/40 dark:hover:bg-slate-700'
                                    }`}
                                  >
                                    {dayNum}
                                  </button>
                                );
                              })}
                            </div>

                            <div className="mt-3 pt-2.5 border-t border-[#CBD5E1] dark:border-slate-700 flex items-center justify-between text-[11px] md:text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                              <span>
                                {t("Dipilih:", "Selected:")}{' '}
                                <strong className="text-[#0A192F] dark:text-white tabular-nums">
                                  {t(`Tgl ${cycleSettings.monthly_reset_day}`, `Day ${cycleSettings.monthly_reset_day}`)}
                                </strong>
                              </span>
                              <span>{t("Aman semua bulan", "Safe every month")}</span>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    <button
                      type="button"
                      disabled={isSavingCycle}
                      onClick={() => setIsResetConfirmModalOpen(true)}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#B9AB8C] hover:bg-[#a99b7b] text-[#0A192F] font-semibold text-sm inline-flex items-center justify-center gap-2 border-0 cursor-pointer transition-colors shadow-sm"
                    >
                      <RotateCcw size={16} className="text-[#0A192F]" />
                      <span>{t("Reset Saldo Bulan Ini", "Reset This Month's Balance")}</span>
                    </button>
                  </div>
                </div>

                {/* NOTIFIKASI OTOMATIS (RINGKAS 1 SAKELAR) */}
                <h2 className="font-bold text-[#334155] dark:text-[#CBD5E1] text-xs sm:text-sm uppercase tracking-wider mb-3 px-2">
                  {t("NOTIFIKASI OTOMATIS", "AUTOMATIC NOTIFICATIONS")}
                </h2>
                <div className="w-full card-mooduit overflow-hidden mb-4 p-0 box-border border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 rounded-2xl">
                  <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4">
                    <div className="text-left min-w-0 flex-1">
                      <span className="font-bold text-[#0A192F] dark:text-white block text-sm sm:text-base">
                        {t("Aktifkan Notifikasi", "Enable Notifications")}
                      </span>
                      <span className="text-xs sm:text-sm font-medium text-[#334155] dark:text-[#CBD5E1] block mt-0.5">
                        {t(
                          "Pengingat harian jam 14:00 & ucapan ulang tahun 00:00.",
                          "Daily 14:00 reminder & 00:00 birthday greeting."
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={notifEnabled}
                      onClick={async () => {
                        const next = !notifEnabled;
                        setNotifEnabled(next);
                        setAutoNotifMaster(next);
                        if (next && typeof window !== 'undefined' && 'Notification' in window) {
                          try {
                            await Notification.requestPermission();
                          } catch {
                            // in-app banner fallback tetap aktif
                          }
                        }
                        toast.success(
                          next
                            ? t("Notifikasi otomatis diaktifkan.", "Automatic notifications enabled.")
                            : t("Notifikasi otomatis dinonaktifkan.", "Automatic notifications disabled.")
                        );
                      }}
                      className="flex-shrink-0 border-0 cursor-pointer transition-colors"
                      style={{
                        position: 'relative',
                        width: '3.25rem',
                        height: '1.75rem',
                        display: 'flex',
                        alignItems: 'center',
                        backgroundColor: notifEnabled ? '#112F58' : '#CBD5E1',
                        borderRadius: '9999px',
                        padding: '0.2rem',
                      }}
                    >
                      <span
                        style={{
                          width: '1.3rem',
                          height: '1.3rem',
                          backgroundColor: '#FFFFFF',
                          borderRadius: '9999px',
                          boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                          transform: notifEnabled ? 'translateX(1.5rem)' : 'translateX(0)',
                          transition: 'transform 0.25s ease',
                        }}
                      />
                    </button>
                  </div>
                </div>

                <h2 className="font-bold text-[#334155] dark:text-[#CBD5E1] text-xs sm:text-sm uppercase tracking-wider mb-3 px-2">{t("Keamanan", "Security")}</h2>
                <div className="w-full card-mooduit overflow-hidden mb-4 p-0 box-border border border-[#CBD5E1] dark:border-slate-700">
                  <div className="list-group list-group-flush border-0">
                    {/* Keamanan Akun */}
                    <button 
                      onClick={() => {
                        setIsSecurityModalOpen(true);
                        setIsEditingPassword(false);
                        setOldPassword('');
                        setNewPassword('');
                        setConfirmPassword('');
                      }}
                      className="privacy-btn d-flex align-items-center justify-content-between p-3 border-0 border-bottom w-full overflow-hidden flex-nowrap"
                      type="button"
                      style={{ minWidth: 0 }}
                    >
                      <div className="privacy-left d-flex align-items-center flex-grow-1 min-w-0 overflow-hidden" style={{ minWidth: 0 }}>
                        <div className="text-left min-w-0 flex-1">
                          <span className="privacy-text truncate font-bold text-[#0A192F] dark:text-white block text-sm sm:text-base" style={{ margin: 0 }}>
                            {t("Keamanan Akun", "Account Security")}
                          </span>
                          <span className="text-xs sm:text-sm font-medium text-[#334155] dark:text-[#CBD5E1] block mt-0.5 truncate">
                            {t("Kata sandi, email, dan proteksi akun", "Password, email, and account protection")}
                          </span>
                        </div>
                      </div>
                      <ChevronRight size={18} className="privacy-chevron flex-shrink-0" />
                    </button>

                    {/* Privasi & Keamanan */}
                    <button 
                      onClick={() => setIsPrivacyModalOpen(true)}
                      className="privacy-btn d-flex align-items-center justify-content-between p-3 border-0 w-full overflow-hidden flex-nowrap"
                      type="button"
                      style={{ minWidth: 0 }}
                    >
                      <div className="privacy-left d-flex align-items-center flex-grow-1 min-w-0 overflow-hidden" style={{ minWidth: 0 }}>
                        <div className="text-left min-w-0 flex-1">
                          <span className="privacy-text truncate font-bold text-[#0A192F] dark:text-white block text-sm sm:text-base" style={{ margin: 0 }}>
                            {t("Privasi & Keamanan", "Privacy & Security")}
                          </span>
                          <span className="text-xs sm:text-sm font-medium text-[#334155] dark:text-[#CBD5E1] block mt-0.5 truncate">
                            {t("Aturan & enkripsi perlindungan data", "Data protection rules & encryption")}
                          </span>
                        </div>
                      </div>
                      <ChevronRight size={18} className="privacy-chevron flex-shrink-0" />
                    </button>
                  </div>
                </div>

                {/* DUKUNG & MASUKAN (NAVIGASI KE SUB-HALAMAN) */}
                <h2 className="font-bold text-[#334155] dark:text-[#CBD5E1] text-xs sm:text-sm uppercase tracking-wider mb-3 px-2">
                  {t("Dukung & Masukan", "Support & Feedback")}
                </h2>
                <div className="w-full card-mooduit overflow-hidden mb-4 p-0 box-border border border-[#CBD5E1] dark:border-slate-700">
                  <div className="list-group list-group-flush border-0">
                    <button
                      type="button"
                      onClick={() => setActiveView('donation')}
                      className="privacy-btn d-flex align-items-center justify-content-between p-3.5 border-0 border-bottom w-full overflow-hidden flex-nowrap"
                      style={{ minWidth: 0 }}
                    >
                      <div className="text-left min-w-0 flex-1">
                        <span className="privacy-text truncate font-bold text-[#0A192F] dark:text-white block text-sm sm:text-base" style={{ margin: 0 }}>
                          {t("Donasi Peduli Bencana", "Disaster Relief Donation")}
                        </span>
                        <span className="text-xs sm:text-sm font-medium text-[#334155] dark:text-[#CBD5E1] block mt-0.5 truncate">
                          {t("Salurkan bantuan kemanusiaan via Rumah Zakat", "Send humanitarian aid via Rumah Zakat")}
                        </span>
                      </div>
                      <ChevronRight size={18} className="privacy-chevron flex-shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setFeedbackStatus(null);
                        setActiveView('feedback');
                      }}
                      className="privacy-btn d-flex align-items-center justify-content-between p-3.5 border-0 w-full overflow-hidden flex-nowrap"
                      style={{ minWidth: 0 }}
                    >
                      <div className="text-left min-w-0 flex-1">
                        <span className="privacy-text truncate font-bold text-[#0A192F] dark:text-white block text-sm sm:text-base" style={{ margin: 0 }}>
                          {t("Kirim Saran ke Pengembang", "Send Feedback to Developer")}
                        </span>
                        <span className="text-xs sm:text-sm font-medium text-[#334155] dark:text-[#CBD5E1] block mt-0.5 truncate">
                          {t("Ide fitur, laporan kendala, atau masukan langsung", "Feature ideas, bug reports, or direct feedback")}
                        </span>
                      </div>
                      <ChevronRight size={18} className="privacy-chevron flex-shrink-0" />
                    </button>
                  </div>
                </div>

                {isLoggedIn ? (
                  <div className="grid grid-cols-2 gap-3 w-full">
                    <button
                      type="button"
                      onClick={() => {
                        setSavedAccounts(loadSavedAccounts());
                        setActiveView('switch-account');
                      }}
                      className="w-full py-3 px-4 rounded-2xl bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-[#112F58] dark:text-slate-100 font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
                    >
                      <ArrowLeftRight size={18} />
                      <span>{t("Beralih Akun", "Switch Account")}</span>
                    </button>
                    <button 
                      onClick={handleLogout}
                      className="w-full mooduit-logout-btn text-sm sm:text-base"
                    >
                      <LogOut size={18} />
                      {t("Keluar Akun", "Logout")}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRequestAuth?.()}
                    className="w-full py-3 rounded-2xl bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-sm sm:text-base border-0 cursor-pointer shadow-sm"
                  >
                    {t("Masuk Akun untuk Sinkronisasi Cloud & AI", "Sign In for Cloud Sync & AI")}
                  </button>
                )}

                <div className="text-center mt-4">
                  <p className="text-muted text-xs sm:text-sm mb-0">MOODUIT v1.0.0 Alpha</p>
                  <p className="text-muted text-xs sm:text-sm">{t("Dibuat dengan cermat untuk Gen Z", "Crafted for Gen Z")}</p>
                </div>
              </div>
            </motion.div>
          ) : activeView === 'donation' ? (
            <motion.div
              key="donation-settings"
              initial={{ opacity: 0, x: 15 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -15 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className="w-full flex flex-col gap-5 !bg-transparent"
            >
              <div className="flex items-center gap-3 mb-2 w-full">
                <button
                  type="button"
                  onClick={() => setActiveView('main')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-sm font-medium text-[#112F58] dark:text-slate-100 transition-colors border-0 cursor-pointer shrink-0"
                  style={{ borderRadius: '9999px' }}
                >
                  <ArrowLeft className="w-4 h-4" />
                  {t("Kembali", "Back")}
                </button>
                <h2 className="mooduit-profile-title m-0">{t("Donasi Peduli Bencana", "Disaster Relief Donation")}</h2>
              </div>

              <div className="w-full card-mooduit border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
                <div className="space-y-3 border-l-4 border-l-[#B9AB8C] pl-4">
                  <h3 className="text-lg sm:text-xl font-extrabold text-[#0A192F] dark:text-white m-0">
                    {t("Ulurkan Tangan untuk Saudara Terdampak Bencana", "Extend a Hand to Disaster-Affected Communities")}
                  </h3>
                  <p className="text-sm sm:text-base text-[#334155] dark:text-[#CBD5E1] leading-relaxed m-0">
                    {t(
                      "MOODUIT tidak mengambil komisi atau membuka donasi pribadi. Jika kamu ingin menyisihkan sebagian rezeki, kamu dapat menyalurkan bantuan kemanusiaan langsung melalui lembaga resmi Rumah Zakat untuk membantu kebutuhan pangan, tempat tinggal sementara, dan pemulihan pascabencana.",
                      "MOODUIT takes no commission and does not collect personal donations. If you wish to share a portion of your blessings, you can donate directly through Rumah Zakat to support food, shelter, and recovery."
                    )}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-700 p-4 text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
                  {t(
                    "Setiap rupiah yang kamu salurkan diproses sepenuhnya oleh halaman resmi Rumah Zakat di tab baru browser kamu.",
                    "Every donation is processed entirely on the official Rumah Zakat page opened in a new tab."
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <a
                    href={RUMAH_ZAKAT_DONATION_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#112F58] hover:bg-[#0c2240] dark:bg-[#B9AB8C] dark:hover:bg-[#a69878] text-white dark:text-[#0A192F] font-bold text-sm inline-flex items-center justify-center gap-2 no-underline transition-colors shadow-sm"
                  >
                    <span>{t("Donasi Sekarang via Rumah Zakat", "Donate Now via Rumah Zakat")}</span>
                    <ExternalLink size={16} />
                  </a>
                </div>
              </div>
            </motion.div>
          ) : activeView === 'feedback' ? (
            <motion.div
              key="feedback-settings"
              initial={{ opacity: 0, x: 15 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -15 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className="w-full flex flex-col gap-5 !bg-transparent"
            >
              <div className="flex items-center gap-3 mb-4 w-full">
                <button
                  type="button"
                  onClick={() => setActiveView('main')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-sm font-medium text-[#112F58] dark:text-slate-100 transition-colors border-0 cursor-pointer shrink-0"
                  style={{ borderRadius: '9999px' }}
                >
                  <ArrowLeft className="w-4 h-4" />
                  {t("Kembali", "Back")}
                </button>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#112F58] dark:text-white m-0 leading-tight break-words min-w-0">
                  {t("Kirim Saran ke Pengembang", "Send Feedback to Developer")}
                </h2>
              </div>

              <form
                onSubmit={handleSendFeedback}
                className="w-full card-mooduit border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 rounded-2xl p-5 sm:p-7 flex flex-col gap-4"
              >
                <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] leading-relaxed mt-0 mb-5">
                  {t(
                    `Tulis ide fitur, laporan kendala, atau saran apa pun secara bebas. Pesan akan diteruskan langsung ke email pengembang (${DEVELOPER_EMAIL}).`,
                    `Share any feature idea, bug report, or feedback freely. Your message will be sent directly to the developer email (${DEVELOPER_EMAIL}).`
                  )}
                </p>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs sm:text-sm font-bold text-[#0A192F] dark:text-white">
                    {t("Subjek Pesan", "Message Subject")}
                  </label>
                  <input
                    type="text"
                    value={feedbackSubject}
                    onChange={(e) => {
                      setFeedbackSubject(e.target.value);
                      if (feedbackStatus) setFeedbackStatus(null);
                    }}
                    placeholder={t("Contoh: Usulan fitur laporan mingguan / Kendala sinkronisasi", "Example: Weekly report suggestion / Sync issue")}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-[#0F172A] text-[#0A192F] dark:text-white text-sm font-medium focus:outline-none focus:border-[#112F58] dark:focus:border-[#B9AB8C]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs sm:text-sm font-bold text-[#0A192F] dark:text-white">
                    {t("Isi Pesan", "Message")}
                  </label>
                  <textarea
                    rows={8}
                    value={feedbackMessage}
                    onChange={(e) => {
                      setFeedbackMessage(e.target.value);
                      if (feedbackStatus) setFeedbackStatus(null);
                    }}
                    placeholder={t(
                      "Tulis pesan lengkapmu di sini tanpa batas karakter...",
                      "Write your full message here with no character limit..."
                    )}
                    className="w-full px-3.5 py-3 rounded-xl border border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-[#0F172A] text-[#0A192F] dark:text-white text-sm font-medium leading-relaxed resize-y focus:outline-none focus:border-[#112F58] dark:focus:border-[#B9AB8C]"
                  />
                </div>

                {feedbackStatus && (
                  <div
                    className={`px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border ${
                      feedbackStatus.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                        : feedbackStatus.type === 'error'
                        ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800'
                        : 'bg-slate-100 text-[#112F58] border-[#CBD5E1] dark:bg-slate-900 dark:text-[#B9AB8C] dark:border-slate-700'
                    }`}
                  >
                    {feedbackStatus.text}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:justify-end gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={isSendingFeedback}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#112F58] hover:bg-[#0c2240] dark:bg-[#B9AB8C] dark:hover:bg-[#a69878] text-white dark:text-[#0A192F] text-sm font-bold border-0 cursor-pointer inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    {isSendingFeedback && <Loader2 size={15} className="animate-spin" />}
                    <span>{isSendingFeedback ? t("Mengirim...", "Sending...") : t("Kirim ke Email Pengembang", "Send to Developer Email")}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          ) : activeView === 'switch-account' ? (
            <motion.div
              key="switch-account-settings"
              initial={{ opacity: 0, x: 15 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -15 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className="w-full flex flex-col gap-5 !bg-transparent"
            >
              <div className="flex items-center gap-3 w-full">
                <button
                  type="button"
                  onClick={() => setActiveView('main')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-sm font-medium text-[#112F58] dark:text-slate-100 transition-colors border-0 cursor-pointer shrink-0"
                  style={{ borderRadius: '9999px' }}
                >
                  <ArrowLeft className="w-4 h-4" />
                  {t("Kembali", "Back")}
                </button>
                <h2 className="mooduit-profile-title m-0">{t("Beralih Akun", "Switch Account")}</h2>
              </div>

              <div className="w-full flex flex-col gap-3">
                {savedAccounts.length === 0 ? (
                  <div className="w-full card-mooduit border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 rounded-2xl p-6 text-center">
                    <p className="text-sm font-medium text-[#334155] dark:text-[#CBD5E1] m-0">
                      {t("Belum ada akun tersimpan di perangkat ini.", "No saved accounts on this device yet.")}
                    </p>
                  </div>
                ) : (
                  savedAccounts.map((acc) => {
                    const isCurrent = Boolean(
                      userEmail && acc.email.toLowerCase() === userEmail.toLowerCase()
                    );
                    const initials = (acc.name || acc.email || 'M')
                      .trim()
                      .split(/\s+/)
                      .map((p) => p[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase();

                    return (
                      <div
                        key={acc.email.toLowerCase()}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (isCurrent) {
                            setActiveView('main');
                            return;
                          }
                          onSwitchAccount?.(acc);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (isCurrent) setActiveView('main');
                            else onSwitchAccount?.(acc);
                          }
                        }}
                        className={`w-full rounded-2xl p-4 border flex items-center gap-3.5 transition-all cursor-pointer ${
                          isCurrent
                            ? 'bg-[#112F58]/5 dark:bg-slate-800 border-[#112F58] dark:border-[#B9AB8C] shadow-sm'
                            : 'bg-white dark:bg-slate-800 border-[#CBD5E1] dark:border-slate-700 hover:border-[#112F58] dark:hover:border-[#B9AB8C] hover:bg-slate-50 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        {acc.avatarUrl ? (
                          <img
                            src={acc.avatarUrl}
                            alt={acc.name}
                            className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-600 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-[#112F58] text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                            {initials}
                          </div>
                        )}

                        <div className="min-w-0 flex-1 text-left">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-[#0A192F] dark:text-white text-sm sm:text-base truncate">
                              {acc.name}
                            </span>
                            {isCurrent && (
                              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#112F58] text-white dark:bg-[#B9AB8C] dark:text-[#0A192F] shrink-0">
                                {t("Sedang Aktif", "Active")}
                              </span>
                            )}
                          </div>
                          <span className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] block truncate mt-0.5">
                            {acc.email}
                          </span>
                        </div>

                        {!isCurrent && (
                          <button
                            type="button"
                            aria-label={t("Hapus akun dari perangkat", "Remove account from device")}
                            title={t("Hapus dari perangkat", "Remove from device")}
                            onClick={(e) => {
                              e.stopPropagation();
                              const updated = removeSavedAccount(acc.email);
                              setSavedAccounts(updated);
                              toast.success(
                                t(
                                  `${acc.name} dihapus dari daftar perangkat.`,
                                  `${acc.name} removed from this device.`
                                )
                              );
                            }}
                            className="p-2 rounded-full text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-950/50 border-0 bg-transparent cursor-pointer transition-colors shrink-0"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}

                <button
                  type="button"
                  onClick={() => onRequestAuth?.()}
                  className="bg-[#112F58] hover:bg-[#0A192F] text-white rounded-xl py-3 w-full font-semibold text-sm sm:text-base border-0 cursor-pointer inline-flex items-center justify-center gap-2 transition-colors shadow-sm mt-1"
                >
                  <Plus size={18} />
                  <span>{t("Tambah Akun", "Add Account")}</span>
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="profile-settings"
              initial={{ opacity: 0, x: 15 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -15 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className="w-full flex flex-col gap-5 !bg-transparent"
            >
              {/* BACK HEADER */}
              <div className="mooduit-profile-header">
                <button 
                  onClick={() => setActiveView('main')}
                  className="mooduit-profile-back-btn"
                  title="Kembali ke Pengaturan"
                >
                  <ArrowLeft size={20} />
                  <span>{t("Kembali", "Back")}</span>
                </button>
                <h2 className="mooduit-profile-title">{t("Profil Akun", "Account Profile")}</h2>
              </div>

              {/* CHANGE AVATAR AREA */}
              <div className="mooduit-profile-avatar-section">
                <div 
                  className="mooduit-profile-avatar-container"
                  onClick={handleAvatarClick}
                >
                  <img 
                    src={currentAvatar} 
                    alt="Current Profile Avatar" 
                    className="mooduit-profile-avatar-img"
                  />
                  <div className="mooduit-profile-avatar-overlay">
                    <Camera size={24} className="text-white" />
                  </div>
                </div>
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleAvatarChange} 
                  accept="image/*" 
                  className="hidden" 
                />
                <p className="mooduit-profile-avatar-tip text-xs sm:text-sm">
                  {t("Klik untuk mengubah foto profil", "Click to change profile picture")}
                </p>
              </div>

              {/* PERSONAL INFO FORM */}
              <div className="w-full card-mooduit p-4 md:p-5 flex flex-col gap-4">
                <h3 className="mooduit-section-subtitle text-lg sm:text-xl font-bold">{t("Data Diri", "Personal Info")}</h3>
                
                <div className="mooduit-form-group">
                  <label className="mooduit-form-label text-sm sm:text-base font-semibold">{t("Nama Lengkap", "Full Name")}</label>
                  <input 
                    type="text" 
                    value={userName} 
                    onChange={(e) => setUserName(e.target.value)}
                    className="mooduit-form-input text-sm sm:text-base"
                    placeholder={t("Masukkan nama lengkap", "Enter full name")}
                  />
                </div>

                <div className="mooduit-form-group">
                  <label className="mooduit-form-label text-sm sm:text-base font-semibold">{t("Email", "Email Address")}</label>
                  <input 
                    type="email" 
                    value={userEmail} 
                    disabled 
                    readOnly
                    className="mooduit-form-input readonly-input text-sm sm:text-base"
                  />
                  <span className="mooduit-form-tip text-xs sm:text-sm">{t("Email tidak dapat diubah", "Email address cannot be changed")}</span>
                </div>

                <div className="mooduit-form-group">
                  <label className="mooduit-form-label text-sm sm:text-base font-semibold">{t("Tanggal Lahir", "Date of Birth")}</label>
                  <input 
                    type="date" 
                    value={userDob} 
                    onChange={(e) => setUserDob(e.target.value)}
                    className="mooduit-form-input text-sm sm:text-base"
                  />
                  <span className="mooduit-form-tip text-xs sm:text-sm">{t("Digunakan untuk ucapan dan kado ulang tahun otomatis pada pukul 00:00.", "Used for your automatic 00:00 birthday greeting and gift.")}</span>
                </div>
              </div>

              {/* SAVE BUTTON */}
              <button 
                onClick={async () => {
                  try {
                    const result = await syncProfileAndSession(currentAvatar, userName, userDob);
                    const birthdayEmail = result?.birthdayEmail;

                    if (birthdayEmail?.sent) {
                      toast.success(language === 'id'
                        ? 'Profil diperbarui dan email ulang tahun sudah dikirim! 🎂'
                        : 'Profile updated and the birthday email was sent! 🎂');
                    } else if (birthdayEmail?.alreadySent) {
                      toast.success(language === 'id'
                        ? 'Profil diperbarui. Email ulang tahun tahun ini sudah pernah dikirim. 🎉'
                        : 'Profile updated. This year\'s birthday email was already sent. 🎉');
                    } else if (isUserBirthdayToday(userDob) && birthdayEmail?.demo) {
                      toast.error(language === 'id'
                        ? 'Profil tersimpan, tetapi email belum terkirim karena SMTP Vercel belum dikonfigurasi.'
                        : 'Profile saved, but the email was not sent because Vercel SMTP is not configured.');
                    } else if (isUserBirthdayToday(userDob) && birthdayEmail?.failed) {
                      toast.error(language === 'id'
                        ? 'Profil tersimpan, tetapi layanan email sedang gagal. Email akan dicoba lagi oleh jadwal otomatis.'
                        : 'Profile saved, but the email service failed. The scheduled job will try again.');
                    } else {
                      toast.success(language === 'id' ? 'Profil berhasil diperbarui! 🎉' : 'Profile successfully updated! 🎉');
                    }
                    setActiveView('main');
                  } catch (error: any) {
                    console.error('Failed to save profile:', error);
                    toast.error(error?.message || (language === 'id' ? 'Profil gagal diperbarui.' : 'Failed to update profile.'));
                  }
                }}
                className="w-full mooduit-save-profile-btn text-sm sm:text-base"
              >
                {t("Simpan Perubahan", "Save Changes")}
              </button>

              {/* TOMBOL TES POSTER & EMAIL ULANG TAHUN */}
              <button
                type="button"
                onClick={handleTestBirthdayCelebration}
                disabled={isTestingBirthday}
                className="w-full py-3.5 px-4 rounded-full font-semibold text-sm sm:text-base inline-flex items-center justify-center gap-2 border-2 border-[#B9AB8C] bg-[#B9AB8C] hover:bg-[#aa9c7d] text-[#0A192F] cursor-pointer transition-all"
              >
                {isTestingBirthday ? (
                  <>
                    <Loader2 size={18} className="animate-spin text-[#0A192F]" />
                    <span>{t("Menyiapkan Poster & Email...", "Preparing Poster & Email...")}</span>
                  </>
                ) : (
                  <>
                    <Gift size={18} className="text-[#0A192F]" />
                    <span>{t("Tes Kirim Email & Lihat Poster Ultah", "Test Send Email & View Birthday Poster")}</span>
                  </>
                )}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

      </div>

      {/* Pop-up Modal Pilih Avatar */}
      <AnimatePresence>
        {isAvatarModalOpen && (
          <div className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center" style={{ zIndex: 2000 }}>
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="position-absolute top-0 start-0 w-100 h-100 bg-black bg-opacity-50 backdrop-blur-sm"
              onClick={() => setIsAvatarModalOpen(false)}
            />
            {/* Modal Box */}
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-2xl position-relative overflow-hidden w-[90%] max-w-[420px]"
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            >
              {/* Header */}
              <div className="d-flex justify-content-between align-items-center mb-4">
                <div>
                  <h3 className="font-bold text-[#112F58] dark:text-white mb-1 text-lg sm:text-xl">
                    {t("Pilih Avatar Kamu", "Choose Your Avatar")}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 m-0 mt-1">
                    {t("Pilih salah satu karakter lucu di bawah ini!", "Select one of the cute characters below!")}
                  </p>
                </div>
                <button 
                  type="button"
                  aria-label={t("Tutup", "Close")}
                  onClick={() => setIsAvatarModalOpen(false)}
                  style={{ borderRadius: '9999px' }}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              {/* Grid Pilihan Avatar */}
              <div className="grid grid-cols-3 gap-4 mb-6">
                {avatarOptions.map((avatar, idx) => {
                  const isSelected = currentAvatar === avatar;
                  return (
                    <button
                      key={idx}
                      onClick={() => {
                        setCurrentAvatar(avatar);
                        syncProfileAndSession(avatar, userName);
                      }}
                      className={`relative flex items-center justify-center p-2 rounded-2xl transition-all duration-200 border-2 bg-slate-50 dark:bg-slate-700/50 hover:scale-105 active:scale-95 ${
                        isSelected 
                          ? 'border-[#112F58] dark:border-white ring-4 ring-slate-200 dark:ring-slate-700' 
                          : 'border-transparent hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                      style={{ outline: 'none' }}
                    >
                      <img 
                        src={avatar} 
                        alt={`Avatar ${idx + 1}`} 
                        className="w-16 h-16 object-cover bg-white rounded-full p-1 shadow-sm"
                      />
                      {isSelected && (
                        <div className="absolute top-1 right-1 bg-[#112F58] text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold">
                          ✓
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <button 
                onClick={() => setIsAvatarModalOpen(false)}
                className="w-full text-white font-bold py-3 rounded-full transition-all text-sm sm:text-base shadow-md"
                style={{ backgroundColor: '#112F58', border: 'none' }}
              >
                {t("Simpan", "Save")}
              </button>
            </motion.div>
          </div>
        )}

        {isPrivacyModalOpen && (
          <div className="security-modal-overlay">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="security-modal-backdrop"
              onClick={() => setIsPrivacyModalOpen(false)}
            />
            {/* Modal Box */}
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              transition={{ type: "spring", duration: 0.4, bounce: 0.2 }}
              className="security-modal-content"
            >
              {/* Header */}
              <div className="security-modal-header">
                <h3 className="security-modal-title text-lg sm:text-xl font-bold">
                  {t("Kebijakan Privasi & Keamanan", "Privacy & Security Policy")}
                </h3>
                <button 
                  onClick={() => setIsPrivacyModalOpen(false)}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: '9999px' }}
                  aria-label={t("Tutup", "Close")}
                  type="button"
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              {/* Body */}
              <div className="security-modal-body">
                <div className="security-badge text-xs sm:text-sm">
                  <Shield size={16} />
                  <span>AES-256 Secured</span>
                </div>

                <div className="security-section">
                  <h4 className="security-section-title text-base sm:text-lg font-bold">
                    🛡️ {t("Enkripsi Standar Militer", "Military-Grade Encryption")}
                  </h4>
                  <p className="security-section-text text-sm sm:text-base leading-relaxed">
                    {t(
                      "MOODUIT melindungi seluruh data sensitif kamu menggunakan teknologi enkripsi AES-256 bit tingkat lanjut. Proses enkripsi dilakukan secara end-to-end, memastikan informasi keuangan, catatan, dan transaksi harian tidak dapat diakses oleh pihak luar.",
                      "MOODUIT secures all your sensitive data using advanced AES-256 bit encryption. The encryption process is executed end-to-end, ensuring that your financial information, journals, and daily transactions remain completely inaccessible to external parties."
                    )}
                  </p>
                </div>

                <div className="security-section">
                  <h4 className="security-section-title text-base sm:text-lg font-bold">
                    ☁️ {t("Penyimpanan Cloud & Firestore Aman", "Secure Cloud & Firestore Storage")}
                  </h4>
                  <p className="security-section-text text-sm sm:text-base leading-relaxed">
                    {t(
                      "Infrastruktur backend kami berbasis Google Cloud Platform & Firebase Firestore dengan aturan keamanan (Security Rules) yang diperketat secara berlapis. Akses data diautentikasi dengan token aman dan didelegasikan secara ketat berdasarkan kepemilikan akun pengguna.",
                      "Our backend infrastructure runs on Google Cloud Platform & Firebase Firestore, fortified by multi-layered Security Rules. Data access is authenticated via secure tokens and strictly delegated based on user account ownership."
                    )}
                  </p>
                </div>

                <div className="security-section">
                  <h4 className="security-section-title text-base sm:text-lg font-bold">
                    🔒 {t("Jaminan Privasi Data 100%", "100% Data Privacy Guarantee")}
                  </h4>
                  <p className="security-section-text text-sm sm:text-base leading-relaxed">
                    {t(
                      "Privasi kamu adalah prioritas mutlak bagi kami. Kami tidak pernah menjual, menyewakan, atau membagikan aktivitas finansial, catatan suasana hati, maupun informasi demografi kamu kepada platform iklan pihak ketiga atau perantara data.",
                      "Your privacy is our absolute priority. We never sell, rent, or share your financial logs, mood tracking records, or demographic information with third-party advertising networks or data brokers."
                    )}
                  </p>
                </div>
              </div>

              {/* Footer */}
              <div className="security-modal-footer">
                <button 
                  onClick={() => setIsPrivacyModalOpen(false)}
                  className="security-modal-btn text-sm sm:text-base font-bold"
                  type="button"
                >
                  {t("Mengerti", "I Understand")}
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {isSecurityModalOpen && (
          <div className="security-modal-overlay">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="security-modal-backdrop"
              onClick={() => {
                if (!isEditingPassword) {
                  setIsSecurityModalOpen(false);
                }
              }}
            />
            {/* Modal Box */}
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              transition={{ type: "spring", duration: 0.4, bounce: 0.2 }}
              className="security-modal-content"
            >
              {/* Header */}
              <div className="security-modal-header">
                <h3 className="security-modal-title text-lg sm:text-xl font-bold">
                  {t("Keamanan Akun", "Account Security")}
                </h3>
                <button 
                  onClick={() => setIsSecurityModalOpen(false)}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: '9999px' }}
                  aria-label={t("Tutup", "Close")}
                  type="button"
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              {/* Body */}
              <div className="security-modal-body">
                {!isEditingPassword ? (
                  /* TAHAP 1 */
                  <div className="flex flex-col gap-4 animate-fade-in text-left">
                    <div>
                      <label className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 text-left">
                        {t("Email Terdaftar", "Registered Email")}
                      </label>
                      <div className="security-email-display p-3.5 border rounded-2xl flex items-center gap-3">
                        <span className="text-xl flex-shrink-0">📧</span>
                        <div className="text-left font-semibold text-sm sm:text-base break-all">
                          {userEmail}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 text-left">
                      <button
                        onClick={() => setIsEditingPassword(true)}
                        className="w-full py-3.5 bg-[#001F3F] hover:bg-[#00172E] text-white font-bold text-sm sm:text-base rounded-xl shadow-md hover:shadow-lg transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer border-0"
                      >
                        🔑 {t("Ubah Kata Sandi", "Change Password")}
                      </button>
                    </div>
                  </div>
                ) : (
                  /* TAHAP 2 */
                  <div className="flex flex-col gap-3 text-left">
                    <h4 className="text-base sm:text-lg font-bold text-[#112F58] dark:text-white mb-1 flex items-center gap-2">
                      🔐 {t("Ubah Kata Sandi Baru", "Set New Password")}
                    </h4>

                    {/* Password Lama */}
                    {!isGoogleUser && (
                      <div className="mooduit-form-group">
                        <label className="mooduit-form-label text-left text-sm sm:text-base font-semibold">{t("Kata Sandi Lama", "Old Password")}</label>
                        <div className="relative w-full">
                          <input 
                            type={showOld ? "text" : "password"} 
                            value={oldPassword}
                            onChange={(e) => setOldPassword(e.target.value)}
                            className="w-full px-4 py-3.5 bg-white dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-xl text-[#0A192F] dark:text-white font-medium placeholder:text-[#334155] dark:placeholder:text-[#CBD5E1] placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#112F58] focus:border-transparent transition-all text-sm sm:text-base"
                            placeholder={t("Masukkan kata sandi lama", "Enter old password")}
                          />
                          <button 
                            type="button"
                            onClick={() => setShowOld(!showOld)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white cursor-pointer flex items-center justify-center border-0 bg-transparent"
                          >
                            {showOld ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Password Baru */}
                    <div className="mooduit-form-group">
                      <label className="mooduit-form-label text-left text-sm sm:text-base font-semibold">{t("Kata Sandi Baru", "New Password")}</label>
                      <div className="relative w-full">
                        <input 
                          type={showNew ? "text" : "password"} 
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="w-full px-4 py-3.5 bg-white dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-xl text-[#0A192F] dark:text-white font-medium placeholder:text-[#334155] dark:placeholder:text-[#CBD5E1] placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#112F58] focus:border-transparent transition-all text-sm sm:text-base"
                          placeholder={t("Masukkan kata sandi baru", "Enter new password")}
                        />
                        <button 
                          type="button"
                          onClick={() => setShowNew(!showNew)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white cursor-pointer flex items-center justify-center border-0 bg-transparent"
                        >
                          {showNew ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>

                    {/* Konfirmasi Password */}
                    <div className="mooduit-form-group">
                      <label className="mooduit-form-label text-left text-sm sm:text-base font-semibold">{t("Konfirmasi Kata Sandi Baru", "Confirm New Password")}</label>
                      <div className="relative w-full">
                        <input 
                          type={showConfirm ? "text" : "password"} 
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full px-4 py-3.5 bg-white dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-xl text-[#0A192F] dark:text-white font-medium placeholder:text-[#334155] dark:placeholder:text-[#CBD5E1] placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#112F58] focus:border-transparent transition-all text-sm sm:text-base"
                          placeholder={t("Ulangi kata sandi baru", "Repeat new password")}
                        />
                        <button 
                          type="button"
                          onClick={() => setShowConfirm(!showConfirm)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white cursor-pointer flex items-center justify-center border-0 bg-transparent"
                        >
                          {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="security-modal-footer">
                {!isEditingPassword ? (
                  <button 
                    onClick={() => setIsSecurityModalOpen(false)}
                    className="px-5 py-2.5 rounded-xl bg-[#001F3F] hover:bg-[#00172E] text-white font-bold text-sm sm:text-base transition-all border-0 cursor-pointer shadow-sm"
                    type="button"
                  >
                    {t("Tutup", "Close")}
                  </button>
                ) : (
                  <div className="flex gap-2.5 w-full justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingPassword(false);
                        setOldPassword('');
                        setNewPassword('');
                        setConfirmPassword('');
                      }}
                      className="px-6 py-3.5 bg-white border-2 border-gray-300 text-gray-800 font-bold rounded-xl hover:bg-gray-100 hover:text-black transition-all cursor-pointer shadow-sm text-center text-sm sm:text-base"
                    >
                      {t("Batal", "Cancel")}
                    </button>
                    <button 
                      onClick={() => {
                        if (!isGoogleUser && !oldPassword) {
                          toast.error(language === 'id' ? 'Kata sandi lama wajib diisi!' : 'Old password is required!');
                          return;
                        }
                        if (!newPassword) {
                          toast.error(language === 'id' ? 'Kata sandi baru wajib diisi!' : 'New password is required!');
                          return;
                        }
                        if (newPassword.length < 6) {
                          toast.error(language === 'id' ? 'Kata sandi baru minimal 6 karakter!' : 'New password must be at least 6 characters!');
                          return;
                        }
                        if (newPassword !== confirmPassword) {
                          toast.error(language === 'id' ? 'Konfirmasi kata sandi baru tidak cocok!' : 'New password confirmation does not match!');
                          return;
                        }

                        const targetEmail = localStorage.getItem('userEmail') || userEmail;
                        const targetUserId = localStorage.getItem('userId') || userId;

                        if (!targetEmail) {
                          toast.error(language === 'id' ? 'Sesi tidak valid atau email tidak terdeteksi. Silakan login ulang.' : 'Invalid session or email not detected. Please login again.');
                          return;
                        }

                        const loadToast = toast.loading(language === 'id' ? 'Menyimpan kata sandi...' : 'Saving password...');
                        fetch('/api/change-password', {
                          method: 'POST',
                          credentials: 'include',
                          headers: {
                            'Content-Type': 'application/json'
                          },
                          body: JSON.stringify({
                            email: targetEmail,
                            userId: targetUserId,
                            oldPassword: isGoogleUser ? '' : oldPassword,
                            newPassword
                          })
                        })
                        .then(async (res) => {
                          const data = await res.json();
                          toast.dismiss(loadToast);
                          if (!res.ok) {
                            toast.error(data.error || (language === 'id' ? 'Gagal mengubah kata sandi' : 'Failed to change password'));
                            return;
                          }
                          toast.success(language === 'id' ? 'Kata sandi berhasil diubah! 🎉' : 'Password successfully updated! 🎉');
                          
                          setOldPassword('');
                          setNewPassword('');
                          setConfirmPassword('');
                          setIsEditingPassword(false);
                          setIsSecurityModalOpen(false);
                        })
                        .catch((err) => {
                          toast.dismiss(loadToast);
                          toast.error(err.message || 'Error occurred');
                        });
                      }}
                      className="px-6 py-3.5 bg-[#001F3F] hover:bg-[#00172E] text-white font-bold text-sm sm:text-base rounded-xl transition-all border-0 cursor-pointer shadow-md flex-1 sm:flex-none text-center"
                      type="button"
                    >
                      {t("Simpan Kata Sandi", "Save Password")}
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}

        {/* Modal Panduan Aplikasi */}
        {isGuideModalOpen && (
          <div className="security-modal-overlay">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="security-modal-backdrop"
              onClick={() => setIsGuideModalOpen(false)}
            />
            {/* Modal Box */}
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              transition={{ type: "spring", duration: 0.4, bounce: 0.2 }}
              className="security-modal-content"
            >
              {/* Header */}
              <div className="security-modal-header">
                <div className="flex items-center gap-2.5">
                  <div className="guide-modal-icon p-2 rounded-xl">
                    <BookOpen size={20} />
                  </div>
                  <div>
                    <h3 className="security-modal-title text-lg sm:text-xl font-bold">
                      {t("Panduan Aplikasi MOODUIT", "MOODUIT App Guide")}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-0 mt-0.5">
                      {t("Kenali & manfaatkan seluruh fitur keuanganmu", "Discover & master your financial features")}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsGuideModalOpen(false)}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: '9999px' }}
                  type="button"
                  aria-label={t("Tutup", "Close")}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              {/* Body */}
              <div className="security-modal-body">
                <div className="security-section">
                  <h4 className="security-section-title text-base sm:text-lg font-bold flex items-center gap-2">
                    <Sparkles size={18} className="text-[#112F58] dark:text-[#B9AB8C] shrink-0" />
                    <span>{t("1. MOODUIT AI Advisor", "1. MOODUIT AI Advisor")}</span>
                  </h4>
                  <p className="security-section-text text-sm sm:text-base leading-relaxed">
                    {t(
                      "Asisten keuangan pribadi Gen Z yang cerdas dan realistis. Kamu bisa berkonsultasi rencana belanja, mendapat teguran/roasting bijak jika pembelian terlalu konsumtif (>10% saldo), serta mencatat transaksi otomatis langsung via chat!",
                      "Your smart & realistic Gen Z financial advisor. Consult shopping plans, get realistic roasting/feedback if a purchase is too impulsive (>10% balance), and auto-record transactions directly via chat!"
                    )}
                  </p>
                </div>

                <div className="security-section">
                  <h4 className="security-section-title text-base sm:text-lg font-bold">
                    📸 {t("2. Scan Transaksi (OCR)", "2. Smart Receipt Scanner")}
                  </h4>
                  <p className="security-section-text text-sm sm:text-base leading-relaxed">
                    {t(
                      "Foto atau unggah foto struk belanjaanmu. AI secara otomatis membaca nama toko, tanggal, total nominal, dan rincian item barang tanpa perlu input manual.",
                      "Snap or upload receipt photos. AI automatically detects merchant name, date, total amount, and itemized list without manual typing."
                    )}
                  </p>
                </div>

                <div className="security-section">
                  <h4 className="security-section-title text-base sm:text-lg font-bold">
                    🧮 {t("3. Smart Budgeting (50/30/20)", "3. Smart Budgeting (50/30/20)")}
                  </h4>
                  <p className="security-section-text text-sm sm:text-base leading-relaxed">
                    {t(
                      "Bagi otomatis pendapatan bulananmu ke dalam 50% Kebutuhan Pokok, 30% Keinginan, dan 20% Tabungan/Investasi untuk menjaga alur keuangan sehat.",
                      "Automatically divide monthly income into 50% Needs, 30% Wants, and 20% Savings/Investments for a balanced financial life."
                    )}
                  </p>
                </div>

                <div className="security-section">
                  <h4 className="security-section-title text-base sm:text-lg font-bold">
                    🛡️ {t("4. Dana Darurat & Wishlist", "4. Emergency Fund & Wishlist")}
                  </h4>
                  <p className="security-section-text text-sm sm:text-base leading-relaxed">
                    {t(
                      "Hitung dan kumpulkan fondasi keamanan finansial 3-6 kali pengeluaran bulanan, serta wujudkan target barang impian secara terencana.",
                      "Calculate and build a 3-6 month safety net, and systematically track savings for your dream items."
                    )}
                  </p>
                </div>

                <div className="security-section">
                  <h4 className="security-section-title text-base sm:text-lg font-bold">
                    📊 {t("5. Analisa & Riwayat", "5. Analysis & History")}
                  </h4>
                  <p className="security-section-text text-sm sm:text-base leading-relaxed">
                    {t(
                      "Pantau grafik pengeluaran berdasarkan kategori dan cek seluruh riwayat catatan keuanganmu kapan saja.",
                      "Monitor expense charts by category and review all your financial logs anytime."
                    )}
                  </p>
                </div>
              </div>

              {/* Footer */}
              <div className="security-modal-footer">
                <button 
                  onClick={() => setIsGuideModalOpen(false)}
                  className="security-modal-btn text-sm sm:text-base font-bold"
                  type="button"
                >
                  {t("Paham, Terima Kasih!", "Got It, Thanks!")}
                </button>
              </div>
            </motion.div>
          </div>
        )}
        {/* Modal Konfirmasi Reset Saldo Bulan Ini */}
        {isResetConfirmModalOpen && (
          <div className="security-modal-overlay">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="security-modal-backdrop"
              onClick={() => !isSavingCycle && setIsResetConfirmModalOpen(false)}
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              transition={{ type: "spring", duration: 0.35, bounce: 0.2 }}
              className="security-modal-content"
            >
              <div className="security-modal-header">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#B9AB8C] text-[#0A192F] flex items-center justify-center shrink-0">
                    <AlertTriangle size={20} />
                  </div>
                  <h3 className="security-modal-title text-lg font-bold m-0">
                    {t("Reset Saldo Bulan Ini?", "Reset This Month's Balance?")}
                  </h3>
                </div>
                <button
                  onClick={() => !isSavingCycle && setIsResetConfirmModalOpen(false)}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: '9999px' }}
                  aria-label={t("Tutup", "Close")}
                  type="button"
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              <div className="security-modal-body text-left">
                <p className="text-sm sm:text-base font-medium text-[#0A192F] dark:text-white leading-relaxed mb-3">
                  {t(
                    "Saldo Aktif di Beranda akan dihitung ulang mulai Rp 0 sejak saat ini (dan mode Siklus Bulanan akan aktif).",
                    "Active Balance on Home will restart from Rp 0 starting now (and Monthly Cycle mode will be enabled)."
                  )}
                </p>
                <div className="rounded-xl p-3.5 border border-[#CBD5E1] dark:border-slate-600 bg-slate-50 dark:bg-[#0F172A]">
                  <p className="text-xs sm:text-sm font-semibold text-[#334155] dark:text-[#CBD5E1] m-0 leading-relaxed">
                    {t(
                      "Tenang! Semua transaksi lama kamu TIDAK dihapus — seluruhnya tetap tersimpan aman di menu Riwayat, Analisa, serta tetap terbaca oleh MOODUIT AI.",
                      "Don't worry! None of your past transactions are deleted — they remain safely available in History, Analysis, and readable by MOODUIT AI."
                    )}
                  </p>
                </div>
              </div>

              <div className="security-modal-footer flex gap-2.5 justify-end">
                <button
                  type="button"
                  disabled={isSavingCycle}
                  onClick={() => setIsResetConfirmModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-slate-800 text-[#0A192F] dark:text-white font-bold text-sm cursor-pointer"
                >
                  {t("Batal", "Cancel")}
                </button>
                <button
                  type="button"
                  disabled={isSavingCycle}
                  onClick={handleConfirmManualReset}
                  className="px-5 py-2.5 rounded-xl border-0 bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-sm cursor-pointer inline-flex items-center gap-2"
                >
                  {isSavingCycle && <Loader2 size={15} className="animate-spin" />}
                  <span>{t("Ya, Reset Saldo", "Yes, Reset Balance")}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <BirthdayModal
        isOpen={isBirthdayPreviewOpen}
        onClose={() => setIsBirthdayPreviewOpen(false)}
        userName={userName}
        userDob={userDob}
        userAvatar={currentAvatar}
        userKey={userEmail || userName}
        customAiMessage={previewBirthdayWish || undefined}
        posterDataUrl={previewPosterUrl || undefined}
      />
    </div>
  );
}
