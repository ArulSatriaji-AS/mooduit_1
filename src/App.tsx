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
import { fetchAllTransactions, loadLocalTransactions } from './utils/api';
import { WalletsPayload, fetchWalletsData, loadLocalWalletsData } from './utils/wallets';
import {
  MonthlyResetSettings,
  DEFAULT_MONTHLY_RESET_SETTINGS,
  loadLocalMonthlyResetSettings,
  checkMonthlyResetAuto,
} from './utils/monthlyCycle';
import ResetPassword from './components/ResetPassword';

import Analysis from './components/Analysis';
import InstallPrompt from './components/InstallPrompt';
import { AuthCallback } from './components/AuthCallback';
import { useAutoNotifications } from './hooks/useAutoNotifications';

type Page = 'landing' | 'auth' | 'dashboard' | 'scanner' | 'history' | 'wishlist' | 'settings' | 'smart-budget' | 'analisa' | 'callback';

export default function App() {
  const [currentPage, setCurrentPage] = useState<Page>('landing');
  const [user, setUser] = useState<any>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isDemoLoading, setIsDemoLoading] = useState(false);
  const [isTransactionsLoading, setIsTransactionsLoading] = useState(true);
  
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

  useEffect(() => {
    const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
    // 1. Periksa sesi tersimpan menggunakan key 'mooduit_session' dengan Session Expiry 24 Jam (Rolling)
    const savedSessionString = localStorage.getItem('mooduit_session');
    let authenticatedUser = null;
    
    if (savedSessionString) {
      try {
        const savedSession = JSON.parse(savedSessionString);
        const currentTime = Date.now();

        // Cek apakah waktu 24 jam sudah terlewati (tidak aktif > 24 jam)
        if (currentTime > savedSession.expiresAt) {
          // Sesi habis: Hapus memori dan paksa ke halaman Login
          localStorage.removeItem('mooduit_session');
          localStorage.removeItem('mooduit_user');
          const savedTheme = localStorage.getItem('theme');
          const savedLanguage = localStorage.getItem('language');
          localStorage.clear();
          if (savedTheme) localStorage.setItem('theme', savedTheme);
          if (savedLanguage) localStorage.setItem('language', savedLanguage);
          setUser(null);
          setCurrentPage('landing');
          toast.error("Sesi keamanan 24 jam Anda telah berakhir. Silakan login kembali.");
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
          savedSession.expiresAt = Date.now() + TWENTY_FOUR_HOURS;
          const safeSet = (k: string, v: string) => {
            try { localStorage.setItem(k, v); } catch (e) { console.warn(`Storage quota exceeded for ${k}`); }
          };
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
      fetch('/api/google-login', {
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

        const unifiedUser = {
          id: backendUser.id,
          name: finalName,
          email: oauthEmail,
          picture: finalAvatar,
          avatar: finalAvatar,
          dob: backendUser.dob || '',
          token: token || null,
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
        if (token) safeSet('userToken', token);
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

        setUser(unifiedUser);
        setCurrentPage('dashboard');
        localStorage.setItem('mooduit_current_page', 'dashboard');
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
        setUser(oauthUser);
        setCurrentPage('dashboard');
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
      setTransactions([]);
      setIsTransactionsLoading(false);
      return;
    }
    try {
      const data = await fetchAllTransactions(user.email);
      const cleaned = data.filter(t => {
        if (!t || typeof t !== 'object') return false;
        const isDummyId = [1, 2, 3, 4, 5].includes(Number(t.id));
        return !isDummyId;
      });
      setTransactions(cleaned);
      window.dispatchEvent(new Event('budgetsUpdated'));
    } catch (e) {
      console.error("DB refresh error:", e);
    }
  }, [user?.email]);

  const refreshWallets = useCallback(async () => {
    if (!user?.email) {
      setWalletsData({ wallets: [], transfers: [], pockets: [], pocketMovements: [] });
      return;
    }
    const data = await fetchWalletsData(user.email);
    setWalletsData(data);
  }, [user?.email]);

  useEffect(() => {
    const handleWalletsUpdated = () => {
      refreshWallets();
    };
    window.addEventListener('walletsUpdated', handleWalletsUpdated);
    return () => window.removeEventListener('walletsUpdated', handleWalletsUpdated);
  }, [refreshWallets]);

  useEffect(() => {
    async function initDB() {
      if (!user?.email) {
        setTransactions([]);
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

  useAutoNotifications({
    userEmail: user?.email,
    userName: user?.name,
    userDob: user?.dob || (typeof window !== 'undefined' ? localStorage.getItem('userDob') || '' : ''),
    transactions,
    language: typeof window !== 'undefined' ? localStorage.getItem('language') || 'id' : 'id',
    isTransactionsLoading,
  });

  const handleStart = (mode: 'login' | 'register' = 'login') => {
    setAuthMode(mode);
    setCurrentPage('auth');
  };

  const handleAuth = (userData: any) => {
    const userEmail = userData.email;
    const savedLocalAvatar = userEmail ? localStorage.getItem(`avatar_${userEmail}`) : null;
    const DEFAULT_AVATAR = 'https://api.dicebear.com/7.x/avataaars/svg?seed=Arul';
    const finalAvatar = userData.picture || userData.avatar || savedLocalAvatar || localStorage.getItem('userAvatar') || DEFAULT_AVATAR;

    const normalizedUser = {
      ...userData,
      picture: finalAvatar,
      avatar: finalAvatar
    };

    setUser(normalizedUser);

    const safeSet = (k: string, v: string) => {
      try { localStorage.setItem(k, v); } catch (e) { console.warn(`Storage quota exceeded for ${k}`); }
    };

    const sessionData = {
      user: normalizedUser,
      expiresAt: Date.now() + (24 * 60 * 60 * 1000) // 24 Jam (Rolling)
    };
    safeSet('mooduit_session', JSON.stringify(sessionData));
    safeSet('mooduit_user', JSON.stringify(normalizedUser));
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
    setCurrentPage('dashboard');
    safeSet('mooduit_current_page', 'dashboard');
  };

  const handleDemoLogin = async () => {
    if (isDemoLoading) return;
    setIsDemoLoading(true);
    try {
      const res = await fetch('/api/demo-login', {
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
    // Simpan preferensi tema, bahasa, serta per-user avatar agar tidak terhapus
    const savedTheme = localStorage.getItem('theme');
    const savedLanguage = localStorage.getItem('language');
    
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

    // Hapus sesi secara eksplisit
    localStorage.removeItem('mooduit_user');
    localStorage.removeItem('mooduit_session');
    
    // Bersihkan seluruh data sesi
    localStorage.clear();
    
    // Kembalikan preferensi tema, bahasa, dan avatar per-user
    if (savedTheme) localStorage.setItem('theme', savedTheme);
    if (savedLanguage) localStorage.setItem('language', savedLanguage);
    Object.keys(savedAvatars).forEach(k => {
      localStorage.setItem(k, savedAvatars[k]);
    });

    // Hapus status user di state React
    setUser(null);

    // Redirect ke Landing Page
    setCurrentPage('landing');
  };

  // Auth guard effect untuk mengunci halaman dashboard/fitur jika tidak login & alihkan user terautentikasi ke dashboard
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

    if (hasSession && isPublicPage) {
      setCurrentPage('dashboard');
      localStorage.setItem('mooduit_current_page', 'dashboard');
      if (window.location.pathname !== '/dashboard') {
        window.history.replaceState({}, document.title, '/dashboard');
      }
      return;
    }

    if (!isPublicPage && !hasSession) {
      setCurrentPage('landing');
      localStorage.setItem('mooduit_current_page', 'landing');
      if (window.location.pathname !== '/') {
        window.history.replaceState({}, document.title, '/');
      }
    }
  }, [currentPage, user, isAuthLoading]);

  const handleNavigate = (page: string, data?: any) => {
    if (data) {
       setPendingOcrData(data);
    }
    setCurrentPage(page as Page);
    localStorage.setItem('mooduit_current_page', page);
  };

  const renderContent = () => {
    switch (currentPage) {
      case 'landing':
        return <LandingPage onStart={handleStart} />;
      case 'auth':
        return (
          <>
            <LandingPage onStart={handleStart} />
            <Auth
              asModal
              onAuth={handleAuth}
              onClose={() => setCurrentPage('landing')}
              initialMode={authMode}
            />
          </>
        );
      case 'callback':
        return (
          <AuthCallback
            onSuccess={() => {
              const savedUserStr = localStorage.getItem('mooduit_user');
              if (savedUserStr) {
                try {
                  setUser(JSON.parse(savedUserStr));
                } catch (e) {}
              } else {
                const userEmail = localStorage.getItem('userEmail');
                const userName = localStorage.getItem('userName');
                if (userEmail) {
                  setUser({
                    email: userEmail,
                    name: userName || userEmail.split('@')[0],
                    picture: localStorage.getItem('userAvatar') || undefined,
                    id: localStorage.getItem('userId') || undefined,
                  });
                }
              }
              setCurrentPage('dashboard');
              localStorage.setItem('mooduit_current_page', 'dashboard');
              window.history.replaceState({}, document.title, '/dashboard');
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
          />
        );
      case 'scanner':
        return <Scanner onNavigate={handleNavigate} setTransactions={setTransactions} wallets={walletsData.wallets} />;
      case 'history':
        return <Transactions transactions={transactions} setTransactions={setTransactions} wallets={walletsData.wallets} />;
      case 'wishlist':
        return <Wishlist />;
      case 'settings':
        return (
          <Settings
            onLogout={handleLogout}
            monthlyResetSettings={monthlyResetSettings}
            onMonthlyResetChange={setMonthlyResetSettings}
          />
        );
      case 'smart-budget':
        return (
          <SmartBudget
            onNavigate={handleNavigate}
            transactions={transactions}
            monthlyResetSettings={monthlyResetSettings}
          />
        );
      case 'analisa':
        return (
          <Analysis
            transactions={transactions}
            monthlyResetSettings={monthlyResetSettings}
            onOpenAiChat={(prompt) => {
              try {
                sessionStorage.setItem('mooduit_pending_chat_prompt', prompt);
              } catch {}
              handleNavigate('dashboard');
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
    </div>
  );
}
