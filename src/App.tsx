/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Toaster, toast } from 'react-hot-toast';
import LandingPage from './components/LandingPage';
import Auth from './components/Auth';
import Dashboard from './components/Dashboard';
import Scanner from './components/Scanner';
import Transactions from './components/Transactions';
import Wishlist from './components/Wishlist';
import Settings from './components/Settings';
import SmartBudget from './components/SmartBudget';
import Layout from './components/Layout';
import {
  fetchAllTransactions,
  fetchAllTransactionsResult,
  loadLocalTransactions,
  insertTransaction,
  syncGoals,
  saveBudgetPlanDB,
} from './utils/api';
import {
  WalletsPayload,
  fetchWalletsData,
  fetchWalletsDataResult,
  loadLocalWalletsData,
  createWalletAPI,
  createPocketAPI,
} from './utils/wallets';
import { createDebtAPI } from './utils/debts';
import {
  MonthlyResetSettings,
  DEFAULT_MONTHLY_RESET_SETTINGS,
  loadLocalMonthlyResetSettings,
  checkMonthlyResetAuto,
} from './utils/monthlyCycle';
import {
  isGuestModeActive,
  setGuestModeActive,
  loadGuestTransactions,
  saveGuestTransactions,
  loadGuestWalletsData,
  loadGuestDebts,
  loadGuestGoals,
  loadGuestBudget,
  hasGuestFinanceData,
  clearGuestFinanceData,
} from './utils/guestStorage';
import ResetPassword from './components/ResetPassword';

import Analysis from './components/Analysis';
import InstallPrompt from './components/InstallPrompt';
import { AuthCallback } from './components/AuthCallback';
import { FloatingAiAdvisor } from './components/FloatingAiAdvisor';
import { useAutoNotifications } from './hooks/useAutoNotifications';
import {
  SAVED_ACCOUNTS_KEY,
  SavedAccount,
  upsertSavedAccount,
} from './utils/savedAccounts';
import {
  authFetch,
  clearInMemorySessionToken,
  setInMemorySessionToken,
  getInMemorySessionToken,
  decodeTokenEmailHint,
  normalizeEmail,
} from './utils/authFetch';

type Page = 'landing' | 'auth' | 'dashboard' | 'scanner' | 'history' | 'wishlist' | 'settings' | 'smart-budget' | 'analisa' | 'callback';

export default function App() {
  const [currentPage, setCurrentPage] = useState<Page>('landing');
  const [user, setUser] = useState<any>(null);
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => isGuestModeActive());
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalReason, setAuthModalReason] = useState<'ai' | 'default'>('default');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isDemoLoading, setIsDemoLoading] = useState(false);
  const [isTransactionsLoading, setIsTransactionsLoading] = useState(true);
  const isLoggedIn = Boolean(user?.email && !isGuestMode);
  
  // Logic Gate Data Simulation
  const [saldoDanaDarurat, setSaldoDanaDarurat] = useState(0);

  const [pendingOcrData, setPendingOcrData] = useState<any>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [walletsData, setWalletsData] = useState<WalletsPayload>({
    wallets: [],
    transfers: [],
    pockets: [],
    pocketMovements: [],
  });
  const [monthlyResetSettings, setMonthlyResetSettings] = useState<MonthlyResetSettings>(() =>
    loadLocalMonthlyResetSettings(localStorage.getItem('userEmail') || undefined)
  );

  const performSilentSessionExpiry = useCallback(() => {
    const savedTheme = localStorage.getItem('theme');
    const savedLanguage = localStorage.getItem('language');
    const savedAccountsRaw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    const savedAvatars: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('avatar_')) {
        const val = localStorage.getItem(key);
        if (val) savedAvatars[key] = val;
      }
    }

    clearInMemorySessionToken();
    fetch('/api/logout', { method: 'POST', credentials: 'include' }).catch(() => {});

    localStorage.removeItem('mooduit_session');
    localStorage.removeItem('mooduit_user');
    localStorage.removeItem('lastActiveAt');
    localStorage.removeItem('lastLoginAt');
    localStorage.clear();

    if (savedTheme) localStorage.setItem('theme', savedTheme);
    if (savedLanguage) localStorage.setItem('language', savedLanguage);
    if (savedAccountsRaw) localStorage.setItem(SAVED_ACCOUNTS_KEY, savedAccountsRaw);
    Object.keys(savedAvatars).forEach((k) => {
      try { localStorage.setItem(k, savedAvatars[k]); } catch {}
    });

    setGuestModeActive(false);
    setIsGuestMode(false);
    setUser(null);
    setCurrentPage('landing');
  }, []);

  useEffect(() => {
    const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
    // 1. Periksa sesi tersimpan menggunakan key 'mooduit_session' dengan Session Expiry 24 Jam (Rolling)
    const savedSessionString = localStorage.getItem('mooduit_session');
    let authenticatedUser = null;
    
    if (savedSessionString) {
      try {
        const savedSession = JSON.parse(savedSessionString);
        const currentTime = Date.now();
        const storedLastActive = Number(localStorage.getItem('lastActiveAt') || savedSession.lastActiveAt || 0);
        const storedLastLogin = Number(localStorage.getItem('lastLoginAt') || savedSession.lastLoginAt || 0);
        const referenceTs = Math.max(storedLastActive, storedLastLogin);
        const isExpired =
          (referenceTs > 0 && currentTime - referenceTs >= TWENTY_FOUR_HOURS) ||
          (typeof savedSession.expiresAt === 'number' && currentTime > savedSession.expiresAt);

        // Cek apakah waktu 24 jam sudah terlewati (tidak aktif >= 24 jam)
        if (isExpired) {
          // Sesi habis: bersihkan secara diam-diam & arahkan langsung ke Landing Page tanpa alert/toast
          performSilentSessionExpiry();
        } else {
          // Sesi masih valid: Masuk otomatis ke Beranda DAN PERPANJANG durasi sesi 24 jam lagi dari sekarang (Rolling Session)
          authenticatedUser = savedSession.user;
          const userEmail = authenticatedUser.email;
          const savedLocalAvatar = userEmail ? localStorage.getItem(`avatar_${userEmail}`) : null;
          const DEFAULT_AVATAR = 'https://api.dicebear.com/7.x/avataaars/svg?seed=Arul';
          const finalAvatar = authenticatedUser.picture || authenticatedUser.avatar || savedLocalAvatar || localStorage.getItem('userAvatar') || DEFAULT_AVATAR;
          
          authenticatedUser.picture = finalAvatar;
          authenticatedUser.avatar = finalAvatar;
          setUser(authenticatedUser);

          savedSession.user = authenticatedUser;
          savedSession.lastActiveAt = currentTime;
          savedSession.lastLoginAt = storedLastLogin || currentTime;
          savedSession.expiresAt = currentTime + TWENTY_FOUR_HOURS;
          const safeSet = (k: string, v: string) => {
            try { localStorage.setItem(k, v); } catch (e) { console.warn(`Storage quota exceeded for ${k}`); }
          };
          safeSet('lastActiveAt', String(currentTime));
          if (!storedLastLogin) {
            safeSet('lastLoginAt', String(currentTime));
          }
          safeSet('mooduit_session', JSON.stringify(savedSession));
          safeSet('mooduit_user', JSON.stringify(authenticatedUser));
          
          // Sinkronisasi data ke key lain untuk kompatibilitas penuh dengan komponen lain
          safeSet('userName', authenticatedUser.name);
          safeSet('userEmail', authenticatedUser.email);
          safeSet('authProvider', authenticatedUser.authProvider || 'local');
          safeSet('userAvatar', finalAvatar);
          if (authenticatedUser.dob) {
            safeSet('userDob', String(authenticatedUser.dob));
          }
          if (userEmail) {
            safeSet(`avatar_${userEmail}`, finalAvatar);
          }
        }
      } catch (e) {
        console.error("Gagal membaca data sesi 'mooduit_session'", e);
      }
    } else {
      // Fallback kompatibilitas jika key 'mooduit_user' yang terisi
      const savedUserStr = localStorage.getItem('mooduit_user');
      if (savedUserStr) {
        try {
          authenticatedUser = JSON.parse(savedUserStr);
          setUser(authenticatedUser);
          
          const sessionData = {
            user: authenticatedUser,
            expiresAt: Date.now() + TWENTY_FOUR_HOURS
          };
          localStorage.setItem('mooduit_session', JSON.stringify(sessionData));

          // Sinkronisasi data ke key lain untuk kompatibilitas penuh dengan komponen lain
          localStorage.setItem('userName', authenticatedUser.name);
          localStorage.setItem('userEmail', authenticatedUser.email);
          localStorage.setItem('authProvider', authenticatedUser.authProvider || 'local');
          if (authenticatedUser.dob) {
            localStorage.setItem('userDob', String(authenticatedUser.dob));
          }
          if (authenticatedUser.picture) {
            localStorage.setItem('userAvatar', authenticatedUser.picture);
          }
        } catch (e) {
          console.error("Gagal membaca data sesi 'mooduit_user'", e);
        }
      } else {
        // Fallback legacy name & email
        const legacyName = localStorage.getItem('userName');
        const legacyEmail = localStorage.getItem('userEmail');
        if (legacyName && legacyEmail) {
          authenticatedUser = {
            name: legacyName,
            email: legacyEmail,
            picture: localStorage.getItem('userAvatar'),
            authProvider: localStorage.getItem('authProvider') || 'local'
          };
          setUser(authenticatedUser);
          const sessionData = {
            user: authenticatedUser,
            expiresAt: Date.now() + TWENTY_FOUR_HOURS
          };
          localStorage.setItem('mooduit_session', JSON.stringify(sessionData));
          localStorage.setItem('mooduit_user', JSON.stringify(authenticatedUser));
        }
      }
    }

    // 2. Tentukan halaman tujuan (OAuth Callback, Halaman Terakhir, Dashboard, atau Landing)
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    const oauthEmail = params.get('oauth_email') || params.get('email');
    const oauthName = params.get('oauth_name');
    const oauthPicture = params.get('oauth_picture');
    const code = params.get('code');

    const isCallbackRoute = window.location.pathname.includes('/api/auth/google/callback') || window.location.pathname.includes('/auth/callback');

    // Tangkap token / code dari OAuth callback
    if (isCallbackRoute || (code && !oauthEmail) || window.location.hash.includes('access_token')) {
      setCurrentPage('callback');
      setIsAuthLoading(false);
      setIsAuthReady(true);
      return;
    }

    if (token && !oauthEmail) {
      setResetToken(token);
    }

    if (oauthEmail) {
      setCurrentPage('dashboard');
      localStorage.setItem('mooduit_current_page', 'dashboard');

      // Sync with backend /api/google-login to retrieve linked unified user profile
      authFetch('/api/google-login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: oauthEmail,
          name: oauthName || oauthEmail.split('@')[0],
          picture: oauthPicture || ''
        })
      })
      .then(res => res.json())
      .then(backendUser => {
        const finalName = backendUser.name || oauthName || oauthEmail.split('@')[0];
        const savedLocalAvatar = oauthEmail ? localStorage.getItem(`avatar_${oauthEmail}`) : null;
        const finalAvatar = backendUser.picture || oauthPicture || savedLocalAvatar || localStorage.getItem('userAvatar') || 'https://api.dicebear.com/7.x/avataaars/svg?seed=Arul';
        const effectiveSessionToken = backendUser.sessionToken || token || null;
        if (effectiveSessionToken) {
          setInMemorySessionToken(effectiveSessionToken);
        }

        const unifiedUser = {
          id: backendUser.id,
          name: finalName,
          email: oauthEmail,
          picture: finalAvatar,
          avatar: finalAvatar,
          dob: backendUser.dob || '',
          token: effectiveSessionToken,
          sessionToken: effectiveSessionToken,
          authProvider: backendUser.authProvider || 'google'
        };

        const safeSet = (k: string, v: string) => {
          try { localStorage.setItem(k, v); } catch (e) { console.warn(`Storage quota exceeded for ${k}`); }
        };

        safeSet('userId', backendUser.id || '');
        safeSet('userName', finalName);
        safeSet('userEmail', oauthEmail);
        safeSet('authProvider', backendUser.authProvider || 'google');
        if (backendUser.dob) safeSet('userDob', String(backendUser.dob));
        if (effectiveSessionToken) safeSet('userToken', effectiveSessionToken);
        if (finalAvatar) {
          safeSet('userAvatar', finalAvatar);
          safeSet(`avatar_${oauthEmail}`, finalAvatar);
        }
        safeSet('mooduit_user', JSON.stringify(unifiedUser));

        const sessionData = {
          user: unifiedUser,
          expiresAt: Date.now() + (24 * 60 * 60 * 1000)
        };
        safeSet('mooduit_session', JSON.stringify(sessionData));
        upsertSavedAccount({
          id: backendUser.id || oauthEmail,
          name: finalName,
          email: oauthEmail,
          avatarUrl: finalAvatar || '',
          dob: backendUser.dob ? String(backendUser.dob) : undefined,
          authProvider: backendUser.authProvider || 'google',
        });

        const wasGuestOAuth = isGuestModeActive();
        setGuestModeActive(false);
        setIsGuestMode(false);
        setIsAuthModalOpen(false);
        setAuthModalReason('default');
        setUser(unifiedUser);
        setCurrentPage('dashboard');
        localStorage.setItem('mooduit_current_page', 'dashboard');
        if (wasGuestOAuth && oauthEmail) {
          void migrateGuestDataIfAccountEmpty(oauthEmail);
        }
      })
      .catch(err => {
        console.error("Error syncing Google OAuth profile with backend:", err);
        const nameToUse = oauthName || oauthEmail.split('@')[0];
        const oauthUser = {
          name: nameToUse,
          email: oauthEmail,
          picture: oauthPicture || null,
          token: token || null,
          authProvider: 'google'
        };
        const wasGuestOAuth = isGuestModeActive();
        setGuestModeActive(false);
        setIsGuestMode(false);
        setIsAuthModalOpen(false);
        setAuthModalReason('default');
        setUser(oauthUser);
        setCurrentPage('dashboard');
        if (wasGuestOAuth && oauthEmail) {
          void migrateGuestDataIfAccountEmpty(oauthEmail);
        }
      })
      .finally(() => {
        setIsAuthLoading(false);
        setIsAuthReady(true);
      });

      // Bersihkan parameter dari URL
      const url = new URL(window.location.href);
      url.searchParams.delete('token');
      url.searchParams.delete('email');
      url.searchParams.delete('oauth_email');
      url.searchParams.delete('oauth_name');
      url.searchParams.delete('oauth_picture');
      window.history.replaceState({}, document.title, url.pathname + url.search);
      return;
    } else if (authenticatedUser) {
      setGuestModeActive(false);
      setIsGuestMode(false);
      const lastPage = localStorage.getItem('mooduit_current_page');
      if (lastPage && ['dashboard', 'scanner', 'history', 'wishlist', 'settings', 'smart-budget', 'analisa'].includes(lastPage)) {
        setCurrentPage(lastPage as Page);
      } else {
        setCurrentPage('dashboard');
        localStorage.setItem('mooduit_current_page', 'dashboard');
      }
    } else if (isGuestModeActive()) {
      setIsGuestMode(true);
      const lastPage = localStorage.getItem('mooduit_current_page');
      if (lastPage && ['dashboard', 'scanner', 'history', 'wishlist', 'settings', 'smart-budget', 'analisa'].includes(lastPage)) {
        setCurrentPage(lastPage as Page);
      } else {
        setCurrentPage('dashboard');
        localStorage.setItem('mooduit_current_page', 'dashboard');
      }
    } else {
      setCurrentPage('landing');
    }
    
    setIsAuthLoading(false);
    setIsAuthReady(true);
  }, []);

  const handleCloseResetPassword = () => {
    setResetToken(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('token');
    window.history.replaceState({}, document.title, url.pathname + url.search);
    handleStart('login');
  };

  const refreshTransactions = useCallback(async () => {
    if (!user?.email) {
      if (isGuestMode) {
        setTransactions(loadGuestTransactions());
      } else {
        setTransactions([]);
      }
      setIsTransactionsLoading(false);
      return;
    }
    try {
      const result = await fetchAllTransactionsResult(user.email);
      if (!result.ok) {
        const isEn = localStorage.getItem('language') === 'en';
        const isAuthErr = result.status === 401 || result.status === 403;
        toast.error(
          isAuthErr
            ? (isEn
                ? 'Session expired or denied while loading Transactions. Please sign in again.'
                : 'Sesi tidak valid atau akses ditolak saat memuat Riwayat Transaksi. Silakan masuk kembali.')
            : (isEn
                ? `Failed to load Transactions: ${result.error}`
                : `Gagal memuat Riwayat Transaksi: ${result.error}`),
          { id: 'tx-fetch-error' }
        );
        if (result.transactions.length > 0) {
          const cleanedCached = result.transactions.filter(t => {
            if (!t || typeof t !== 'object') return false;
            const isDummyId = [1, 2, 3, 4, 5].includes(Number(t.id));
            return !isDummyId;
          });
          setTransactions(prev => (prev.length > 0 ? prev : cleanedCached));
        }
        return;
      }
      const cleaned = result.transactions.filter(t => {
        if (!t || typeof t !== 'object') return false;
        const isDummyId = [1, 2, 3, 4, 5].includes(Number(t.id));
        return !isDummyId;
      });
      setTransactions(cleaned);
      window.dispatchEvent(new Event('budgetsUpdated'));
    } catch (e) {
      console.error("DB refresh error:", e);
    }
  }, [user?.email, isGuestMode]);

  const refreshWallets = useCallback(async () => {
    if (!user?.email) {
      if (isGuestMode) {
        setWalletsData(loadGuestWalletsData());
      } else {
        setWalletsData({ wallets: [], transfers: [], pockets: [], pocketMovements: [] });
      }
      return;
    }
    const result = await fetchWalletsDataResult(user.email);
    if (!result.ok) {
      const isEn = localStorage.getItem('language') === 'en';
      const isAuthErr = result.status === 401 || result.status === 403;
      toast.error(
        isAuthErr
          ? (isEn
              ? 'Session expired or denied while loading Active Wallets. Please sign in again.'
              : 'Sesi tidak valid atau akses ditolak saat memuat Dompet Aktif. Silakan masuk kembali.')
          : (isEn
              ? `Failed to load Active Wallets: ${result.error}`
              : `Gagal memuat Dompet Aktif: ${result.error}`),
        { id: 'wallets-fetch-error' }
      );
      const cachedHasData =
        result.data.wallets.length > 0 ||
        result.data.pockets.length > 0 ||
        result.data.transfers.length > 0 ||
        result.data.pocketMovements.length > 0;
      if (cachedHasData) {
        setWalletsData(prev => {
          const prevHasData =
            prev.wallets.length > 0 ||
            prev.pockets.length > 0 ||
            prev.transfers.length > 0 ||
            prev.pocketMovements.length > 0;
          return prevHasData ? prev : result.data;
        });
      }
      return;
    }
    setWalletsData(result.data);
  }, [user?.email, isGuestMode]);

  useEffect(() => {
    const handleWalletsUpdated = () => {
      refreshWallets();
    };
    window.addEventListener('walletsUpdated', handleWalletsUpdated);
    return () => window.removeEventListener('walletsUpdated', handleWalletsUpdated);
  }, [refreshWallets]);

  // Persist guest transactions automatically when in Guest Mode
  useEffect(() => {
    if (isGuestMode && !user?.email) {
      saveGuestTransactions(transactions);
    }
  }, [isGuestMode, user?.email, transactions]);

  useEffect(() => {
    async function initDB() {
      if (!user?.email) {
        if (isGuestMode) {
          setTransactions(loadGuestTransactions());
          setWalletsData(loadGuestWalletsData());
        } else {
          setTransactions([]);
          setWalletsData({ wallets: [], transfers: [], pockets: [], pocketMovements: [] });
        }
        setMonthlyResetSettings({ ...DEFAULT_MONTHLY_RESET_SETTINGS });
        setIsTransactionsLoading(false);
        return;
      }
      const cachedTx = loadLocalTransactions(user.email);
      if (cachedTx.length > 0) {
        setTransactions(cachedTx);
      }
      const cachedWallets = loadLocalWalletsData(user.email);
      if (cachedWallets.wallets.length > 0 || cachedWallets.pockets.length > 0) {
        setWalletsData(cachedWallets);
      }
      setMonthlyResetSettings(loadLocalMonthlyResetSettings(user.email));
      setIsTransactionsLoading(cachedTx.length === 0);
      try {
        await Promise.all([refreshTransactions(), refreshWallets()]);
        const resetStatus = await checkMonthlyResetAuto(user.email);
        setMonthlyResetSettings({
          monthly_reset_enabled: resetStatus.monthly_reset_enabled,
          monthly_reset_day: resetStatus.monthly_reset_day,
          cycle_start_date: resetStatus.cycle_start_date,
          cycle_reset_at: resetStatus.cycle_reset_at,
          last_reset_period: resetStatus.last_reset_period,
        });
        if (resetStatus.autoResetTriggered) {
          const isEn = localStorage.getItem('language') === 'en';
          toast.success(
            isEn
              ? `Monthly balance cycle reset on day ${resetStatus.monthly_reset_day}! Past transactions remain safe in History & Analysis.`
              : `Siklus saldo bulanan otomatis direset (tanggal ${resetStatus.monthly_reset_day})! Riwayat lama tetap aman di Riwayat & Analisa.`,
            { duration: 5000 }
          );
        }
      } catch (e) {
        console.error("DB Initialization error:", e);
      } finally {
        setIsTransactionsLoading(false);
      }
    }
    initDB();
  }, [user?.email, refreshTransactions, refreshWallets]);

  useEffect(() => {
    const handleMonthlyResetUpdated = (e: Event) => {
      const detail = (e as CustomEvent<MonthlyResetSettings>)?.detail;
      if (detail) {
        setMonthlyResetSettings(detail);
      } else if (user?.email) {
        setMonthlyResetSettings(loadLocalMonthlyResetSettings(user.email));
      }
    };
    window.addEventListener('monthlyResetUpdated', handleMonthlyResetUpdated);
    return () => window.removeEventListener('monthlyResetUpdated', handleMonthlyResetUpdated);
  }, [user?.email]);

  useEffect(() => {
    const handleProfileUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ name?: string; picture?: string; dob?: string }>)?.detail;
      if (!detail) return;
      setUser((prev: any) =>
        prev
          ? {
              ...prev,
              name: detail.name ?? prev.name,
              picture: detail.picture ?? prev.picture,
              dob: detail.dob ?? prev.dob,
            }
          : prev
      );
    };
    window.addEventListener('profileUpdated', handleProfileUpdated);
    return () => window.removeEventListener('profileUpdated', handleProfileUpdated);
  }, []);

  // Ensure the active signed-in account is always recorded in mooduit_saved_accounts
  useEffect(() => {
    if (!user?.email || isGuestMode) return;
    upsertSavedAccount({
      id: user.id || user.email,
      name: user.name || localStorage.getItem('userName') || user.email.split('@')[0],
      email: user.email,
      avatarUrl: user.picture || user.avatar || localStorage.getItem('userAvatar') || '',
      dob: user.dob || localStorage.getItem('userDob') || '',
      authProvider: user.authProvider || localStorage.getItem('authProvider') || 'local',
    });
  }, [user?.email, user?.name, user?.picture, user?.avatar, user?.dob, isGuestMode]);

  useEffect(() => {
    if (!isLoggedIn) return;
    const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
    let lastWriteAt = 0;

    const getLastActivityTs = () => {
      const la = Number(localStorage.getItem('lastActiveAt') || 0);
      const ll = Number(localStorage.getItem('lastLoginAt') || 0);
      return Math.max(la, ll);
    };

    const touchActivity = (force = false) => {
      const now = Date.now();
      const prevTs = getLastActivityTs();
      if (prevTs > 0 && now - prevTs >= TWENTY_FOUR_HOURS) {
        performSilentSessionExpiry();
        return;
      }
      if (!force && now - lastWriteAt < 30_000) return;
      lastWriteAt = now;
      try {
        localStorage.setItem('lastActiveAt', String(now));
        const raw = localStorage.getItem('mooduit_session');
        if (raw) {
          const parsed = JSON.parse(raw);
          parsed.lastActiveAt = now;
          parsed.expiresAt = now + TWENTY_FOUR_HOURS;
          localStorage.setItem('mooduit_session', JSON.stringify(parsed));
        }
      } catch {}
    };

    const checkExpiryOnly = () => {
      const now = Date.now();
      const prevTs = getLastActivityTs();
      if (prevTs > 0 && now - prevTs >= TWENTY_FOUR_HOURS) {
        performSilentSessionExpiry();
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        const prevTs = getLastActivityTs();
        if (prevTs > 0 && Date.now() - prevTs >= TWENTY_FOUR_HOURS) {
          performSilentSessionExpiry();
        } else {
          touchActivity(true);
        }
      }
    };

    const onUserInteraction = () => touchActivity(false);
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, onUserInteraction, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    const expiryInterval = window.setInterval(checkExpiryOnly, 60_000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onUserInteraction));
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(expiryInterval);
    };
  }, [isLoggedIn, performSilentSessionExpiry]);

  useAutoNotifications({
    userEmail: user?.email,
    userName: user?.name,
    userDob: user?.dob || (typeof window !== 'undefined' ? localStorage.getItem('userDob') || '' : ''),
    transactions,
    language: typeof window !== 'undefined' ? localStorage.getItem('language') || 'id' : 'id',
    isTransactionsLoading,
  });

  const openAuthModal = useCallback((mode: 'login' | 'register' = 'login', reason: 'ai' | 'default' = 'default') => {
    setAuthMode(mode);
    setAuthModalReason(reason);
    setIsAuthModalOpen(true);
  }, []);

  const requireAuthForAI = useCallback(() => {
    if (isLoggedIn) return true;
    openAuthModal('login', 'ai');
    return false;
  }, [isLoggedIn, openAuthModal]);

  const handleStart = (mode: 'login' | 'register' = 'login', reason: 'ai' | 'default' = 'default') => {
    if (isGuestMode) {
      openAuthModal(mode, reason);
      return;
    }
    setAuthMode(mode);
    setAuthModalReason(reason);
    setCurrentPage('auth');
  };

  const migrateGuestDataIfAccountEmpty = useCallback(async (userEmail: string) => {
    if (!userEmail || !hasGuestFinanceData()) return;
    try {
      const [existingTx, existingWalletsData] = await Promise.all([
        fetchAllTransactions(userEmail),
        fetchWalletsData(userEmail),
      ]);
      const hasExistingNonEmpty =
        existingTx.length > 0 ||
        existingWalletsData.pockets.length > 0 ||
        existingWalletsData.wallets.some(
          (w) => w.name?.toLowerCase() !== 'cash' || Number(w.initial_balance || 0) !== 0
        );
      if (hasExistingNonEmpty) return;

      const guestTxs = loadGuestTransactions();
      const guestWalletsData = loadGuestWalletsData();
      const guestDebts = loadGuestDebts();
      const guestGoals = loadGuestGoals();
      const guestBudget = loadGuestBudget();

      const walletIdMap: Record<string, string> = {};
      for (const gw of guestWalletsData.wallets) {
        const res = await createWalletAPI({
          user_email: userEmail,
          name: gw.name || 'Cash',
          icon: gw.icon || '',
          color_preset: gw.color_preset || 'navy',
          initial_balance: Number(gw.initial_balance || 0),
        });
        if (res.wallet?.id) {
          walletIdMap[String(gw.id)] = String(res.wallet.id);
        }
      }

      for (const gp of guestWalletsData.pockets) {
        await createPocketAPI({
          user_email: userEmail,
          name: gp.name,
          icon: gp.icon || '🎯',
          balance: Number(gp.balance || 0),
        });
      }

      for (const gt of guestTxs) {
        if (gt?.is_wallet_init) continue;
        const mappedWalletId = gt?.wallet_id ? walletIdMap[String(gt.wallet_id)] || undefined : undefined;
        await insertTransaction(
          { ...gt, id: undefined, wallet_id: mappedWalletId },
          userEmail
        );
      }

      for (const gd of guestDebts) {
        await createDebtAPI({
          user_email: userEmail,
          name: gd.name || 'Utang',
          total_amount: Number(gd.total_amount || 0),
          remaining_amount: Number(gd.remaining_amount ?? gd.total_amount ?? 0),
          note: gd.note || '',
          due_date: gd.due_date || '',
        });
      }

      if (guestGoals.length > 0) {
        await syncGoals(userEmail, guestGoals);
      }
      if (guestBudget && typeof guestBudget === 'object') {
        const guestIncome = Number(guestBudget.total_income ?? guestBudget.pendapatan ?? 0);
        if (guestIncome > 0) {
          await saveBudgetPlanDB(guestIncome, userEmail, {
            needsPct: Number(guestBudget.needs_pct ?? 50),
            wantsPct: Number(guestBudget.wants_pct ?? 30),
            savingsPct: Number(guestBudget.savings_pct ?? 20),
            activeMode:
              guestBudget.active_mode === 'custom_budget'
                ? 'custom_budget'
                : 'formula_50_30_20',
          });
        }
      }

      clearGuestFinanceData();
      window.dispatchEvent(new Event('walletsUpdated'));
      window.dispatchEvent(new Event('budgetsUpdated'));
      const [freshTx, freshWallets] = await Promise.all([
        fetchAllTransactions(userEmail),
        fetchWalletsData(userEmail),
      ]);
      setTransactions(freshTx);
      setWalletsData(freshWallets);
      const isEn = localStorage.getItem('language') === 'en';
      toast.success(
        isEn
          ? 'Your Guest Mode records have been synced to your account!'
          : 'Catatan Mode Tamu berhasil dipindahkan ke akunmu!'
      );
    } catch (err) {
      console.warn('[Guest Migration Warning]:', err);
    }
  }, []);

  const handleAuth = (userData: any) => {
    if (userData?.sessionToken) {
      setInMemorySessionToken(userData.sessionToken);
    }
    const wasGuest = isGuestMode || isGuestModeActive();
    const userEmail = normalizeEmail(userData.email);
    const savedLocalAvatar = userEmail ? localStorage.getItem(`avatar_${userEmail}`) : null;
    const DEFAULT_AVATAR = 'https://api.dicebear.com/7.x/avataaars/svg?seed=Arul';
    const finalAvatar = userData.avatar_url || userData.picture || userData.avatar || savedLocalAvatar || localStorage.getItem('userAvatar') || DEFAULT_AVATAR;

    const normalizedUser = {
      ...userData,
      email: userEmail || userData.email,
      picture: finalAvatar,
      avatar: finalAvatar,
      avatar_url: finalAvatar,
    };

    setIsAuthModalOpen(false);
    setAuthModalReason('default');
    setGuestModeActive(false);
    setIsGuestMode(false);
    setUser(normalizedUser);

    const safeSet = (k: string, v: string) => {
      try { localStorage.setItem(k, v); } catch (e) { console.warn(`Storage quota exceeded for ${k}`); }
    };

    const now = Date.now();
    const sessionData = {
      user: normalizedUser,
      lastLoginAt: now,
      lastActiveAt: now,
      expiresAt: now + (24 * 60 * 60 * 1000) // 24 Jam (Rolling)
    };
    safeSet('lastLoginAt', String(now));
    safeSet('lastActiveAt', String(now));
    safeSet('mooduit_session', JSON.stringify(sessionData));
    safeSet('mooduit_user', JSON.stringify(normalizedUser));
    if (normalizedUser.id) {
      safeSet('userId', String(normalizedUser.id));
    }
    safeSet('authProvider', normalizedUser.authProvider || 'local');
    safeSet('userName', normalizedUser.name);
    safeSet('userEmail', normalizedUser.email);
    safeSet('userAvatar', finalAvatar);
    if (normalizedUser.dob) {
      safeSet('userDob', String(normalizedUser.dob));
    }
    if (userEmail) {
      safeSet(`avatar_${userEmail}`, finalAvatar);
    }
    upsertSavedAccount({
      id: normalizedUser.id || normalizedUser.email,
      name: normalizedUser.name,
      email: normalizedUser.email,
      avatarUrl: finalAvatar,
      dob: normalizedUser.dob ? String(normalizedUser.dob) : '',
      authProvider: normalizedUser.authProvider || 'local',
    });
    if (currentPage === 'auth' || currentPage === 'landing') {
      setCurrentPage('dashboard');
      safeSet('mooduit_current_page', 'dashboard');
    }
    if (wasGuest && userEmail) {
      void migrateGuestDataIfAccountEmpty(userEmail);
    }
  };

  const handleSwitchAccount = (account: SavedAccount) => {
    const targetEmail = normalizeEmail(account.email);
    const activeTokenEmail = decodeTokenEmailHint(getInMemorySessionToken());
    if (activeTokenEmail && targetEmail && activeTokenEmail !== targetEmail) {
      clearInMemorySessionToken();
      openAuthModal('login', 'default');
      const isEn = localStorage.getItem('language') === 'en';
      toast(
        isEn
          ? `Please sign in to switch to ${account.email}.`
          : `Silakan masuk untuk beralih ke akun ${account.email}.`,
        { id: 'switch-account-auth' }
      );
      return;
    }

    const savedAvatar = account.avatarUrl || localStorage.getItem(`avatar_${account.email}`) || 'https://api.dicebear.com/7.x/avataaars/svg?seed=Arul';
    const nextUser = {
      id: account.id,
      name: account.name,
      email: account.email,
      picture: savedAvatar,
      avatar: savedAvatar,
      dob: account.dob || '',
      authProvider: account.authProvider || 'local',
    };

    const safeSet = (k: string, v: string) => {
      try { localStorage.setItem(k, v); } catch {}
    };

    setGuestModeActive(false);
    setIsGuestMode(false);
    setIsTransactionsLoading(true);
    setUser(nextUser);

    safeSet('mooduit_session', JSON.stringify({
      user: nextUser,
      expiresAt: Date.now() + (24 * 60 * 60 * 1000),
    }));
    safeSet('mooduit_user', JSON.stringify(nextUser));
    safeSet('userId', String(account.id || ''));
    safeSet('userName', account.name);
    safeSet('userEmail', account.email);
    safeSet('userAvatar', savedAvatar);
    safeSet(`avatar_${account.email}`, savedAvatar);
    safeSet('authProvider', account.authProvider || 'local');
    if (account.dob) {
      safeSet('userDob', String(account.dob));
    } else {
      try { localStorage.removeItem('userDob'); } catch {}
    }

    upsertSavedAccount({
      id: account.id,
      name: account.name,
      email: account.email,
      avatarUrl: savedAvatar,
      dob: account.dob,
      authProvider: account.authProvider,
    });

    window.dispatchEvent(new Event('avatarChanged'));
    window.dispatchEvent(new CustomEvent('profileUpdated', {
      detail: { name: account.name, picture: savedAvatar, dob: account.dob || '' },
    }));
    window.dispatchEvent(new Event('walletsUpdated'));
    window.dispatchEvent(new Event('budgetsUpdated'));

    setCurrentPage('dashboard');
    safeSet('mooduit_current_page', 'dashboard');

    const isEn = localStorage.getItem('language') === 'en';
    toast.success(
      isEn
        ? `Switched to ${account.name}`
        : `Berhasil beralih ke akun ${account.name}`
    );
  };

  const handleGuestMode = () => {
    setIsAuthModalOpen(false);
    setAuthModalReason('default');
    setGuestModeActive(true);
    setIsGuestMode(true);
    setUser(null);
    setTransactions(loadGuestTransactions());
    setWalletsData(loadGuestWalletsData());
    setCurrentPage('dashboard');
    try {
      localStorage.setItem('mooduit_current_page', 'dashboard');
    } catch {}
    const isEn = localStorage.getItem('language') === 'en';
    toast.success(
      isEn
        ? 'Entered Guest Mode. Data is saved locally on this device.'
        : 'Masuk dalam Mode Tamu. Data tersimpan lokal di perangkat ini.'
    );
  };

  const handleDemoLogin = async () => {
    if (isDemoLoading) return;
    setIsDemoLoading(true);
    try {
      const res = await authFetch('/api/demo-login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Gagal masuk ke akun demo');
      }
      handleAuth(data);
      const isEn = localStorage.getItem('language') === 'en';
      toast.success(
        isEn
          ? 'Signed in as Demo Account with sample data!'
          : 'Berhasil masuk sebagai Akun Demo dengan data contoh!'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Gagal masuk ke akun demo');
    } finally {
      setIsDemoLoading(false);
    }
  };

  const handleLogout = () => {
    // Simpan preferensi tema, bahasa, daftar akun perangkat, serta per-user avatar agar tidak terhapus
    const savedTheme = localStorage.getItem('theme');
    const savedLanguage = localStorage.getItem('language');
    const savedAccountsRaw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    
    // Backup per-user avatars (avatar_${email})
    const savedAvatars: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('avatar_')) {
        const val = localStorage.getItem(key);
        if (val) savedAvatars[key] = val;
      }
    }
    const currentUserEmail = user?.email || localStorage.getItem('userEmail');
    const currentUserAvatar = localStorage.getItem('userAvatar');
    if (currentUserEmail && currentUserAvatar) {
      savedAvatars[`avatar_${currentUserEmail}`] = currentUserAvatar;
    }

    // Hapus sesi di server & memori client
    clearInMemorySessionToken();
    fetch('/api/logout', { method: 'POST', credentials: 'include' }).catch(() => {});

    // Hapus sesi secara eksplisit
    localStorage.removeItem('mooduit_user');
    localStorage.removeItem('mooduit_session');
    
    // Bersihkan seluruh data sesi
    localStorage.clear();
    
    // Kembalikan preferensi tema, bahasa, riwayat akun perangkat, dan avatar per-user
    if (savedTheme) localStorage.setItem('theme', savedTheme);
    if (savedLanguage) localStorage.setItem('language', savedLanguage);
    if (savedAccountsRaw) localStorage.setItem(SAVED_ACCOUNTS_KEY, savedAccountsRaw);
    Object.keys(savedAvatars).forEach(k => {
      localStorage.setItem(k, savedAvatars[k]);
    });

    // Hapus status user & mode tamu di state React
    setGuestModeActive(false);
    setIsGuestMode(false);
    setUser(null);

    // Redirect ke Landing Page
    setCurrentPage('landing');
  };

  // Auth guard effect untuk mengunci halaman dashboard/fitur jika tidak login & bukan Mode Tamu
  useEffect(() => {
    if (isAuthLoading || currentPage === 'callback') return;

    // Anti-Kick: Jika URL mengandung code, access_token, atau path callback, JANGAN redirect ke landing page
    const searchParams = new URLSearchParams(window.location.search);
    const hasOAuthIndicators =
      searchParams.has('code') ||
      searchParams.has('oauth_email') ||
      window.location.hash.includes('access_token') ||
      window.location.pathname.includes('/callback');

    if (hasOAuthIndicators) {
      return;
    }
    
    const isPublicPage = ['landing', 'auth'].includes(currentPage);
    const hasSession = Boolean(
      user ||
      localStorage.getItem('mooduit_session') ||
      localStorage.getItem('mooduit_user') ||
      localStorage.getItem('userName')
    );
    const canAccessApp = hasSession || isGuestMode;

    if (hasSession && isPublicPage) {
      setCurrentPage('dashboard');
      localStorage.setItem('mooduit_current_page', 'dashboard');
      if (window.location.pathname !== '/dashboard') {
        window.history.replaceState({}, document.title, '/dashboard');
      }
      return;
    }

    if (!isPublicPage && !canAccessApp) {
      setCurrentPage('landing');
      localStorage.setItem('mooduit_current_page', 'landing');
      if (window.location.pathname !== '/') {
        window.history.replaceState({}, document.title, '/');
      }
    }
  }, [currentPage, user, isGuestMode, isAuthLoading]);

  const handleNavigate = (page: string, data?: any) => {
    if (page === 'scanner' && !isLoggedIn) {
      openAuthModal('login', 'ai');
      return;
    }
    if (data) {
       setPendingOcrData(data);
    }
    setCurrentPage(page as Page);
    localStorage.setItem('mooduit_current_page', page);
  };

  const renderContent = () => {
    switch (currentPage) {
      case 'landing':
        return <LandingPage onStart={handleStart} onGuestMode={handleGuestMode} />;
      case 'auth':
        return (
          <>
            <LandingPage onStart={handleStart} onGuestMode={handleGuestMode} />
            <Auth
              asModal
              onAuth={handleAuth}
              onGuestMode={handleGuestMode}
              onDemoLogin={handleDemoLogin}
              isDemoLoading={isDemoLoading}
              onClose={() => {
                setAuthModalReason('default');
                setCurrentPage(isGuestMode ? 'dashboard' : 'landing');
              }}
              initialMode={authMode}
              aiBanner={authModalReason === 'ai'}
            />
          </>
        );
      case 'callback':
        return (
          <AuthCallback
            onSuccess={() => {
              const wasGuestCb = isGuestMode || isGuestModeActive();
              let resolvedEmail = '';
              const savedUserStr = localStorage.getItem('mooduit_user');
              if (savedUserStr) {
                try {
                  const parsed = JSON.parse(savedUserStr);
                  resolvedEmail = parsed?.email || '';
                  setUser(parsed);
                } catch (e) {}
              } else {
                const userEmail = localStorage.getItem('userEmail');
                const userName = localStorage.getItem('userName');
                if (userEmail) {
                  resolvedEmail = userEmail;
                  setUser({
                    email: userEmail,
                    name: userName || userEmail.split('@')[0],
                    picture: localStorage.getItem('userAvatar') || undefined,
                    id: localStorage.getItem('userId') || undefined,
                  });
                }
              }
              setGuestModeActive(false);
              setIsGuestMode(false);
              setIsAuthModalOpen(false);
              setAuthModalReason('default');
              setCurrentPage('dashboard');
              localStorage.setItem('mooduit_current_page', 'dashboard');
              window.history.replaceState({}, document.title, '/dashboard');
              if (wasGuestCb && resolvedEmail) {
                void migrateGuestDataIfAccountEmpty(resolvedEmail);
              }
            }}
          />
        );
      case 'dashboard':
        return (
          <Dashboard
            onNavigate={handleNavigate}
            saldoDanaDarurat={saldoDanaDarurat}
            transactions={transactions}
            setTransactions={setTransactions}
            onRefreshTransactions={refreshTransactions}
            monthlyResetSettings={monthlyResetSettings}
            isLoading={isTransactionsLoading}
            wallets={walletsData.wallets}
            transfers={walletsData.transfers}
            pockets={walletsData.pockets}
            pocketMovements={walletsData.pocketMovements}
            onRefreshWallets={refreshWallets}
            isLoggedIn={isLoggedIn}
            onRequestAuth={() => requireAuthForAI()}
          />
        );
      case 'scanner':
        return (
          <Scanner
            onNavigate={handleNavigate}
            setTransactions={setTransactions}
            wallets={walletsData.wallets}
            isLoggedIn={isLoggedIn}
            onRequestAuth={() => requireAuthForAI()}
          />
        );
      case 'history':
        return <Transactions transactions={transactions} setTransactions={setTransactions} wallets={walletsData.wallets} />;
      case 'wishlist':
        return <Wishlist />;
      case 'settings':
        return (
          <Settings
            onLogout={handleLogout}
            isLoggedIn={isLoggedIn}
            onRequestAuth={() => openAuthModal('login', 'default')}
            onSwitchAccount={handleSwitchAccount}
            monthlyResetSettings={monthlyResetSettings}
            onMonthlyResetChange={setMonthlyResetSettings}
          />
        );
      case 'smart-budget':
        return (
          <SmartBudget
            onNavigate={handleNavigate}
            transactions={transactions}
            wallets={walletsData.wallets}
            transfers={walletsData.transfers}
            pocketMovements={walletsData.pocketMovements}
            monthlyResetSettings={monthlyResetSettings}
            isLoggedIn={isLoggedIn}
            onRequestAuth={() => requireAuthForAI()}
          />
        );
      case 'analisa':
        return (
          <Analysis
            transactions={transactions}
            monthlyResetSettings={monthlyResetSettings}
            isLoggedIn={isLoggedIn}
            onRequestAuth={() => requireAuthForAI()}
            onOpenAiChat={(prompt) => {
              if (!requireAuthForAI()) {
                return;
              }
              window.dispatchEvent(
                new CustomEvent('mooduit:openAiChat', {
                  detail: { prompt, autoSend: true },
                })
              );
            }}
          />
        );
      default:
        return (
          <Dashboard
            onNavigate={handleNavigate}
            saldoDanaDarurat={saldoDanaDarurat}
            transactions={transactions}
            setTransactions={setTransactions}
            onRefreshTransactions={refreshTransactions}
            monthlyResetSettings={monthlyResetSettings}
            isLoading={isTransactionsLoading}
            wallets={walletsData.wallets}
            transfers={walletsData.transfers}
            pockets={walletsData.pockets}
            pocketMovements={walletsData.pocketMovements}
            onRefreshWallets={refreshWallets}
            isLoggedIn={isLoggedIn}
            onRequestAuth={() => requireAuthForAI()}
          />
        );
    }
  };

  const needsLayout = !['landing', 'auth', 'scanner', 'callback'].includes(currentPage);

  if (!isAuthReady || isAuthLoading) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900 z-50 fixed inset-0">
        <div className="flex flex-col items-center justify-center text-center px-4">
          <div className="relative flex items-center justify-center mb-3">
            <img
              src="https://raw.githubusercontent.com/arulsatriaji5/mooduit-vibe-coding/main/public/Logo_mooduit.png"
              alt="MOODUIT Logo"
              className="w-20 h-20 sm:w-24 sm:h-24 object-contain animate-bounce"
            />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black flex items-center justify-center tracking-wide m-0">
            <span className="text-[#0A192F] dark:text-white">MOO</span>
            <span className="text-[#B9AB8C]">DUIT</span>
          </h1>
          <p className="animate-pulse text-[#334155] dark:text-[#CBD5E1] font-semibold mt-4 text-sm sm:text-base m-0">
            {localStorage.getItem('language') === 'en' ? 'Preparing your smart wallet...' : 'Menyiapkan dompet cerdasmu...'}
          </p>
        </div>
      </div>
    );
  }

  if (resetToken) {
    return (
      <div className="mooduit-app">
        <Toaster position="top-center" reverseOrder={false} />
        <ResetPassword token={resetToken} onClose={handleCloseResetPassword} />
      </div>
    );
  }

  return (
    <div className="mooduit-app">
      <Toaster position="top-center" reverseOrder={false} />
      <InstallPrompt />
      <AnimatePresence mode="wait">
        {needsLayout ? (
          <Layout 
            key="app-layout" 
            activePage={currentPage} 
            onNavigate={handleNavigate}
            pendingData={pendingOcrData}
            onClearPendingData={() => setPendingOcrData(null)}
            transactions={transactions}
            setTransactions={setTransactions}
            wallets={walletsData.wallets}
            isLoggedIn={isLoggedIn}
            onRequestAuth={(reason = 'default') => openAuthModal('login', reason)}
          >
            <motion.div
              key={currentPage}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.02 }}
              transition={{ duration: 0.25 }}
            >
              {renderContent()}
            </motion.div>
          </Layout>
        ) : (
          <motion.div
            key={currentPage}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            {renderContent()}
          </motion.div>
        )}
      </AnimatePresence>
      {(needsLayout || currentPage === 'scanner') && (
        <FloatingAiAdvisor
          isLoggedIn={isLoggedIn}
          onRequestAuth={() => requireAuthForAI()}
          setTransactions={setTransactions}
          onRefreshTransactions={refreshTransactions}
          onRefreshWallets={refreshWallets}
        />
      )}
      {isAuthModalOpen && (
        <Auth
          asModal
          onAuth={handleAuth}
          onGuestMode={handleGuestMode}
          onDemoLogin={handleDemoLogin}
          isDemoLoading={isDemoLoading}
          onClose={() => {
            setIsAuthModalOpen(false);
            setAuthModalReason('default');
          }}
          initialMode={authMode}
          aiBanner={authModalReason === 'ai'}
        />
      )}
    </div>
  );
}
