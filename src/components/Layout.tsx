import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Home, Clock, Shield, Calculator, PieChart, Settings as SettingsIcon, LogOut, Plus, Camera, Keyboard, X, Scan, ScanLine, SquarePen, Loader2, PanelLeftClose, LogIn, User, ChevronDown, Check } from 'lucide-react';
import { toast } from 'react-hot-toast';
import Logo from './Logo';
import { useThemeLanguage } from '../context/ThemeLanguageContext';
import { insertTransaction } from '../utils/api';
import { getDeviceLocalDate } from '../utils/monthlyCycle';
import { Wallet, fetchWalletsDataResult, dispatchWalletsUpdated, formatWalletName } from '../utils/wallets';
import { ensureGuestDefaultCashWalletIfNone, loadGuestWalletsData } from '../utils/guestStorage';
import { CategoryIcon, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './CategoryIcon';

interface LayoutProps {
  children: React.ReactNode;
  activePage: string;
  onNavigate: (page: string, data?: any) => void;
  pendingData?: any;
  onClearPendingData?: () => void;
  key?: string;
  transactions?: any[];
  setTransactions?: React.Dispatch<React.SetStateAction<any[]>>;
  wallets?: Wallet[];
  isLoggedIn?: boolean;
  onRequestAuth?: (reason?: 'ai' | 'default') => void;
}

export default function Layout({ children, activePage, onNavigate, pendingData, onClearPendingData, transactions, setTransactions, wallets: propWallets, isLoggedIn = true, onRequestAuth }: LayoutProps) {
  const { t } = useThemeLanguage();
  const [showActionModal, setShowActionModal] = useState(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualJenis, setManualJenis] = useState<'pemasukan' | 'pengeluaran'>('pengeluaran');
  const [manualTanggal, setManualTanggal] = useState(() => getDeviceLocalDate());
  const [manualNominal, setManualNominal] = useState("");
  const [manualKategori, setManualKategori] = useState("Kebutuhan");
  const [manualCatatan, setManualCatatan] = useState("");
  const [manualWalletId, setManualWalletId] = useState<string>("");
  const [isWalletDropdownOpen, setIsWalletDropdownOpen] = useState(false);
  const walletDropdownRef = React.useRef<HTMLDivElement>(null);
  const [localWallets, setLocalWallets] = useState<Wallet[]>([]);
  const [isSavingTransaction, setIsSavingTransaction] = useState(false);

  const availableWallets = propWallets && propWallets.length > 0 ? propWallets : localWallets;

  React.useEffect(() => {
    if (!isWalletDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (walletDropdownRef.current && !walletDropdownRef.current.contains(e.target as Node)) {
        setIsWalletDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isWalletDropdownOpen]);

  React.useEffect(() => {
    if (!isManualModalOpen) {
      setIsWalletDropdownOpen(false);
    }
  }, [isManualModalOpen]);

  React.useEffect(() => {
    const loadWallets = async () => {
      if (!isLoggedIn) {
        setLocalWallets(loadGuestWalletsData().wallets);
        return;
      }
      const email = localStorage.getItem('userEmail') || '';
      if (!email) {
        setLocalWallets([]);
        return;
      }
      const result = await fetchWalletsDataResult(email);
      if (!result.ok) {
        if (result.data.wallets.length > 0) {
          setLocalWallets((prev) => (prev.length > 0 ? prev : result.data.wallets));
        }
        return;
      }
      setLocalWallets(result.data.wallets);
    };
    if (!propWallets) {
      loadWallets();
    }
    window.addEventListener('walletsUpdated', loadWallets);
    return () => window.removeEventListener('walletsUpdated', loadWallets);
  }, [propWallets, isManualModalOpen, isLoggedIn]);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mooduit_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const toggleSidebarCollapse = (next?: boolean) => {
    setIsSidebarCollapsed(prev => {
      const value = typeof next === 'boolean' ? next : !prev;
      try {
        localStorage.setItem('mooduit_sidebar_collapsed', String(value));
      } catch {
        // ignore storage failure
      }
      return value;
    });
  };

  const kategoriPengeluaran = EXPENSE_CATEGORIES;
  const kategoriPemasukan = INCOME_CATEGORIES;

  const kategoriAktif = manualJenis === "pengeluaran" ? kategoriPengeluaran : kategoriPemasukan;

  React.useEffect(() => {
    if (pendingData && pendingData.openManual) {
      setManualNominal(Number(pendingData.nominal).toLocaleString('id-ID'));
      setManualCatatan(pendingData.catatan || "");
      setManualKategori(pendingData.kategori || "Lainnya");
      setIsManualModalOpen(true);
      if (onClearPendingData) onClearPendingData();
    }
  }, [pendingData, onClearPendingData]);

  const handleNominalChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value.replace(/\D/g, "");
    setManualNominal(rawValue ? Number(rawValue).toLocaleString('id-ID') : "");
  };

  const handleSaveManualTransaction = async () => {
    if (isSavingTransaction) return;

    const nominal = Number(manualNominal.replace(/\D/g, ""));
    if (!nominal || nominal <= 0) {
      toast.error(t('Masukkan nominal transaksi yang valid.', 'Enter a valid transaction amount.'));
      return;
    }

    const tempId = Date.now();
    const transactionType = manualJenis;
    const transactionCategory = manualKategori;
    let resolvedWalletId: string | null = manualWalletId || null;
    if (!isLoggedIn && !resolvedWalletId) {
      const autoGuestCash = ensureGuestDefaultCashWalletIfNone();
      if (autoGuestCash) {
        resolvedWalletId = autoGuestCash.id;
      }
    }

    const newTransaction = {
      id: tempId,
      nominal,
      catatan: manualCatatan || transactionCategory,
      kategori: transactionCategory,
      tanggal: manualTanggal,
      jenis: transactionType,
      wallet_id: resolvedWalletId,
      icon: transactionCategory
    };
    const userEmail = isLoggedIn ? (localStorage.getItem("userEmail") || "") : "";

    setIsSavingTransaction(true);
    if (setTransactions) {
      setTransactions(prev => [newTransaction, ...prev]);
    }

    try {
      if (!isLoggedIn) {
        setIsManualModalOpen(false);
        setManualNominal("");
        setManualCatatan("");
        dispatchWalletsUpdated();
        toast.success(t('Transaksi tersimpan di Mode Tamu!', 'Transaction saved in Guest Mode!'));
        onNavigate('dashboard');
        return;
      }
      const inserted = await insertTransaction(newTransaction, userEmail);
      if (setTransactions) {
        setTransactions(prev => {
          const index = prev.findIndex(transaction => String(transaction.id) === String(tempId));
          if (index === -1) return prev;
          const next = [...prev];
          next[index] = inserted;
          return next;
        });
      }

      if (typeof window !== "undefined" && (window as any).triggerTransactionSuccess) {
        (window as any).triggerTransactionSuccess(inserted.currentStreak, inserted.streakIncreasedToday, {
          type: inserted.type || transactionType,
          amount: inserted.amount || nominal,
          category: inserted.category || transactionCategory
        });
      }

      setIsManualModalOpen(false);
      setManualNominal("");
      setManualCatatan("");
      dispatchWalletsUpdated();
      onNavigate('dashboard');
    } catch (error) {
      console.error("Failed to insert manual transaction:", error);
      if (setTransactions) {
        setTransactions(prev => prev.filter(transaction => String(transaction.id) !== String(tempId)));
      }
      toast.error(t('Transaksi gagal disimpan. Silakan coba lagi.', 'The transaction could not be saved. Please try again.'));
    } finally {
      setIsSavingTransaction(false);
    }
  };

  const navItems = [
    { id: 'dashboard', icon: <Home size={20} className="shrink-0" />, label: t('Beranda', 'Home'), mobileLabel: t('Beranda', 'Home') },
    { id: 'smart-budget', icon: <Calculator size={20} className="shrink-0" />, label: t('Smart Budget', 'Smart Budget'), mobileLabel: t('Budget', 'Budget') },
    { id: 'scanner', icon: <Camera size={20} strokeWidth={2.2} className="shrink-0 text-[#0A192F]" />, label: t('Scan', 'Scan'), mobileLabel: t('Scan', 'Scan'), isAction: true },
    { id: 'analisa', icon: <PieChart size={20} className="shrink-0" />, label: t('Analisa', 'Analysis'), mobileLabel: t('Analisa', 'Analysis') },
    { id: 'history', icon: <Clock size={20} className="shrink-0" />, label: t('Riwayat', 'History'), mobileLabel: t('Riwayat', 'History') },
    { id: 'settings', icon: <SettingsIcon size={20} className="shrink-0" />, label: t('Pengaturan', 'Settings'), mobileLabel: t('Pengaturan', 'Settings') },
  ];

  const [userName, setUserName] = useState(() => {
    return localStorage.getItem('userName') || 'Arul Satriaji';
  });

  const [userAvatar, setUserAvatar] = useState(() => {
    const email = localStorage.getItem('userEmail');
    const savedLocalAvatar = email ? localStorage.getItem(`avatar_${email}`) : null;
    return localStorage.getItem('userAvatar') || savedLocalAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=Arul`;
  });

  React.useEffect(() => {
    const handleProfileChange = () => {
      const updatedName = localStorage.getItem('userName') || 'Arul Satriaji';
      const email = localStorage.getItem('userEmail');
      const savedLocalAvatar = email ? localStorage.getItem(`avatar_${email}`) : null;
      setUserName(updatedName);
      setUserAvatar(localStorage.getItem('userAvatar') || savedLocalAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=Arul`);
    };
    window.addEventListener('avatarChanged', handleProfileChange);
    window.addEventListener('profileUpdated', handleProfileChange);
    return () => {
      window.removeEventListener('avatarChanged', handleProfileChange);
      window.removeEventListener('profileUpdated', handleProfileChange);
    };
  }, []);

  return (
    <div className={`app-shell min-h-screen bg-bg-light overflow-x-clip w-full max-w-full box-border ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <div className="d-flex min-h-screen overflow-x-clip w-full max-w-full box-border">
        {/* Desktop Collapsible Mini Sidebar */}
        <aside
          aria-label={t('Navigasi Sidebar', 'Sidebar Navigation')}
          className="app-sidebar sidebar-mooduit d-none d-lg-flex flex-column position-fixed h-100 overflow-hidden border-0"
          style={{ zIndex: 1100, backgroundColor: '#112F58' }}
        >
          {isSidebarCollapsed ? (
            <div className="app-sidebar-header min-h-[72px] px-2 flex items-center justify-center shrink-0">
              <button
                type="button"
                onClick={() => toggleSidebarCollapse(false)}
                title={t('Buka Sidebar', 'Expand Sidebar')}
                aria-label={t('Buka Sidebar', 'Expand Sidebar')}
                className="bg-transparent border-0 p-1.5 flex items-center justify-center cursor-pointer transition-transform duration-200 hover:scale-110 active:scale-95 focus:outline-none"
              >
                <Logo size={34} showText={false} variant="light" />
              </button>
            </div>
          ) : (
            <div className="app-sidebar-header min-h-[72px] px-4 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="bg-transparent border-0 p-0 cursor-pointer flex items-center text-left focus:outline-none"
              >
                <Logo size={34} showText={true} variant="light" />
              </button>
              <button
                type="button"
                onClick={() => toggleSidebarCollapse(true)}
                title={t('Tutup Sidebar', 'Collapse Sidebar')}
                aria-label={t('Tutup Sidebar', 'Collapse Sidebar')}
                className="app-sidebar-collapse-btn w-8 h-8 rounded-lg bg-white/10 hover:bg-white/15 border-0 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0 p-0 focus:outline-none"
              >
                <PanelLeftClose size={17} />
              </button>
            </div>
          )}

          <nav className={`flex-grow-1 py-4 flex flex-col gap-2 ${isSidebarCollapsed ? 'px-2 items-center' : 'px-3'}`}>
            {navItems.map((item) => {
              if (item.id === 'scanner') {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setShowActionModal(true)}
                    title={item.label}
                    aria-label={item.label}
                    className={`app-sidebar-item app-sidebar-scan flex items-center border-0 bg-[#B9AB8C] text-[#0A192F] font-semibold transition-all duration-200 cursor-pointer hover:brightness-105 active:scale-[0.98] focus:outline-none ${
                      isSidebarCollapsed
                        ? 'justify-center w-11 h-11 mx-auto p-0 rounded-xl'
                        : 'gap-3 w-full px-4 py-2.5 rounded-full'
                    }`}
                  >
                    <span className="flex items-center justify-center shrink-0 text-[#0A192F]">
                      {item.icon}
                    </span>
                    {!isSidebarCollapsed && (
                      <span className="font-semibold whitespace-nowrap overflow-hidden text-ellipsis text-sm text-[#0A192F]">
                        {item.label}
                      </span>
                    )}
                  </button>
                );
              }
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`app-sidebar-item border-0 transition-all duration-200 flex items-center cursor-pointer focus:outline-none ${
                    isSidebarCollapsed
                      ? 'justify-center w-11 h-11 mx-auto p-0 rounded-xl'
                      : 'w-full text-start px-4 py-2.5 gap-3 rounded-full'
                  } ${
                    isActive
                      ? 'bg-white/15 text-white font-semibold'
                      : 'bg-transparent text-slate-300 hover:bg-white/[0.06] hover:text-white font-medium'
                  }`}
                >
                  <span className="flex items-center justify-center shrink-0">
                    {item.icon}
                  </span>
                  {!isSidebarCollapsed && (
                    <span className="text-sm whitespace-nowrap overflow-hidden text-ellipsis">
                      {item.label}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {isLoggedIn ? (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              title={`${userName} · ${t('Pengaturan', 'Settings')}`}
              aria-label={`${userName} · ${t('Pengaturan', 'Settings')}`}
              className={`app-sidebar-footer nav-footer mt-auto bg-transparent hover:bg-white/[0.06] transition-colors flex items-center cursor-pointer text-left w-full focus:outline-none ${
                isSidebarCollapsed ? 'justify-center py-3 px-2' : 'px-4 py-3.5 gap-3'
              }`}
            >
              <div className="rounded-full overflow-hidden shrink-0 w-10 h-10 bg-white/10">
                <img src={userAvatar} alt="Avatar" className="w-full h-full object-cover" />
              </div>
              {!isSidebarCollapsed && (
                <div className="flex-grow-1 overflow-hidden min-w-0">
                  <div className="text-white text-sm font-semibold text-truncate">{userName}</div>
                  <div className="text-slate-300 font-medium text-xs">{t('Pengguna Aktif', 'Active User')}</div>
                </div>
              )}
            </button>
          ) : (
            <div className={`app-sidebar-footer nav-footer mt-auto bg-white/[0.04] w-full ${
              isSidebarCollapsed ? 'flex items-center justify-center py-3 px-2' : 'flex flex-col gap-2.5 px-4 py-3.5'
            }`}>
              {isSidebarCollapsed ? (
                <button
                  type="button"
                  onClick={() => onRequestAuth?.()}
                  title={t('Masuk', 'Sign In')}
                  className="w-10 h-10 rounded-full bg-[#B9AB8C] text-[#0A192F] border-0 flex items-center justify-center cursor-pointer"
                  style={{ borderRadius: '9999px' }}
                >
                  <LogIn size={17} strokeWidth={2} />
                </button>
              ) : (
                <>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-full bg-white/10 text-[#B9AB8C] flex items-center justify-center shrink-0"
                      style={{ borderRadius: '9999px' }}
                    >
                      <User size={16} strokeWidth={1.75} />
                    </div>
                    <span className="text-slate-200 text-xs font-medium leading-snug">
                      {t('Penyimpanan Lokal', 'Local Storage')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequestAuth?.('default')}
                    className="w-full py-2.5 px-3 rounded-xl bg-[#B9AB8C] hover:bg-[#A69776] text-[#0A192F] font-bold text-xs border-0 cursor-pointer transition-colors whitespace-nowrap"
                    style={{ borderRadius: '12px' }}
                  >
                    {t('Masuk / Daftar', 'Sign In / Sign Up')}
                  </button>
                </>
              )}
            </div>
          )}
        </aside>

        {/* Main Content Area */}
        <div className="app-content flex-grow-1 w-full overflow-x-clip max-w-full box-border">
          {/* Mobile Header */}
          <div className="app-mobile-header d-lg-none bg-primary-mooduit position-sticky top-0 w-100 d-flex justify-content-between align-items-center shadow-sm" style={{ zIndex: 1000 }}>
            <Logo size={32} showText={true} variant="light" />
            {isLoggedIn ? (
              <div 
                onClick={() => onNavigate('settings')}
                className="p-1 cursor-pointer transition-transform active:scale-95 flex items-center justify-center rounded-full"
                title="Buka Pengaturan"
                id="header_profile_btn"
              >
                {userAvatar ? (
                  <img 
                    src={userAvatar} 
                    alt="Profile" 
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover border-2 border-transparent hover:border-blue-200 shadow-sm transition-all" 
                  />
                ) : (
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-blue-100 text-[#001F3F] font-bold flex items-center justify-center shadow-sm border border-blue-200 text-sm">
                    {userName ? userName.charAt(0).toUpperCase() : 'U'}
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onRequestAuth?.()}
                className="px-4 py-1.5 rounded-full text-xs font-bold bg-[#B9AB8C] hover:bg-[#a89979] text-[#0A192F] border-0 cursor-pointer transition-colors"
                style={{ borderRadius: '9999px' }}
              >
                {t('Masuk', 'Sign In')}
              </button>
            )}
          </div>
          
          <main className="app-main w-full max-w-full overflow-x-clip box-border">
            <div className="app-content-container mx-auto">
              {children}
            </div>
          </main>
        </div>
      </div>

      {/* Glassmorphic Floating Pill Navigation (Mobile Only) */}
      <div
        className="app-bottom-nav-wrapper fixed bottom-0 left-0 right-0 d-lg-none pointer-events-none flex justify-center px-3"
        style={{
          zIndex: 1050,
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
        }}
      >
        <nav
          aria-label={t('Navigasi Utama', 'Main Navigation')}
          className="app-bottom-pill pointer-events-auto w-full max-w-[420px] rounded-full p-1.5 backdrop-blur-xl shadow-lg bg-white/55 dark:bg-[#0A192F]/55 border border-white/70 dark:border-white/15 flex items-center justify-between gap-1 transition-all duration-200"
        >
          {navItems.filter(item => item.id !== 'settings').map((item) => {
            const isScanner = item.id === 'scanner';
            if (isScanner) {
              const isScannerActive = activePage === 'scanner';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setShowActionModal(true)}
                  aria-current={isScannerActive ? 'page' : undefined}
                  className={`app-bottom-pill-scan flex flex-col items-center justify-center rounded-full bg-[#B9AB8C] text-[#0A192F] font-semibold shadow-md border-0 cursor-pointer transition-all duration-200 active:scale-95 shrink-0 px-3.5 min-h-[46px] ${
                    isScannerActive ? 'is-active ring-2 ring-[#112F58]' : ''
                  }`}
                  aria-label="Scan"
                >
                  <Camera size={19} strokeWidth={2.3} className="text-[#0A192F]" />
                  <span className="text-[10px] font-bold leading-none whitespace-nowrap mt-0.5 text-[#0A192F]">
                    {item.mobileLabel}
                  </span>
                </button>
              );
            }

            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`app-bottom-pill-item relative flex-1 min-w-0 min-h-[46px] flex flex-col items-center justify-center py-1 px-1.5 rounded-full bg-transparent border-0 shadow-none cursor-pointer transition-colors duration-200 outline-none ${
                  isActive
                    ? 'is-active text-[#112F58] dark:text-white font-semibold'
                    : 'text-slate-500 dark:text-slate-400 active:text-[#112F58] dark:active:text-white font-medium'
                }`}
              >
                <div className="flex items-center justify-center">
                  {React.cloneElement(item.icon as React.ReactElement<{ size?: number; className?: string }>, {
                    size: 18,
                    className: 'shrink-0',
                  })}
                </div>
                <span className="app-bottom-nav-label text-[10px] whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
      
      {/* Action Modal (Catat Transaksi) */}
      <AnimatePresence>
        {showActionModal && (
          <div className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center" style={{ zIndex: 2000 }}>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="position-absolute top-0 start-0 w-100 h-100 bg-black bg-opacity-50"
              onClick={() => setShowActionModal(false)}
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-3xl p-4 shadow-2xl position-relative overflow-hidden"
              style={{ width: '90%', maxWidth: '360px' }}
            >
              <div className="d-flex justify-content-between align-items-center mb-4">
                <h2 className="fw-800 text-[#0A192F] dark:text-white text-xl md:text-2xl mb-0">{t('Catat Transaksi', 'Record Transaction')}</h2>
                <button
                  type="button"
                  aria-label={t('Tutup', 'Close')}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: '9999px' }}
                  onClick={() => setShowActionModal(false)}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              <div className="d-flex flex-column">
                <button 
                  type="button"
                  className="group w-full min-w-0 flex items-center gap-3 sm:gap-4 p-3 sm:p-4 rounded-2xl border border-white/10 bg-[#112F58] hover:bg-[#0c2240] active:bg-[#08172b] active:scale-95 transition-all duration-200 mb-3 focus:outline-none shadow-sm cursor-pointer overflow-hidden"
                  style={{ borderRadius: '16px' }}
                  onClick={() => {
                    setShowActionModal(false);
                    if (!isLoggedIn) {
                      onRequestAuth?.('ai');
                      return;
                    }
                    onNavigate('scanner');
                  }}
                >
                  <div
                    className="w-12 h-12 rounded-full flex shrink-0 items-center justify-center bg-white text-[#112F58] shadow-sm"
                    style={{ borderRadius: '9999px' }}
                  >
                    <ScanLine size={24} strokeWidth={2} />
                  </div>
                  <div className="text-start min-w-0 flex-1 overflow-hidden">
                    <h3 className="font-bold text-white mb-0 text-base md:text-lg leading-tight">{t('Scan', 'Scan')}</h3>
                    <p
                      className="w-full max-w-full text-[11px] sm:text-sm text-[#CBD5E1] font-medium mb-0 leading-snug"
                      style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}
                    >
                      {t('Foto nota atau screenshot mutasi', 'Photograph receipt or transaction screenshot')}
                    </p>
                  </div>
                </button>

                <button 
                  type="button"
                  className="group w-full min-w-0 flex items-center gap-3 sm:gap-4 p-3 sm:p-4 rounded-2xl border border-white/10 bg-[#112F58] hover:bg-[#0c2240] active:bg-[#08172b] active:scale-95 transition-all duration-200 mb-2 focus:outline-none shadow-sm cursor-pointer overflow-hidden"
                  style={{ borderRadius: '16px' }}
                  onClick={() => {
                    setShowActionModal(false);
                    setIsManualModalOpen(true);
                  }}
                >
                  <div
                    className="w-12 h-12 rounded-full flex shrink-0 items-center justify-center bg-white text-[#112F58] shadow-sm"
                    style={{ borderRadius: '9999px' }}
                  >
                    <SquarePen size={22} strokeWidth={2} />
                  </div>
                  <div className="text-start min-w-0 flex-1 overflow-hidden">
                    <h3 className="font-bold text-white mb-0 text-base md:text-lg leading-tight">{t('Manual', 'Manual')}</h3>
                    <p
                      className="w-full max-w-full text-[11px] sm:text-sm text-[#CBD5E1] font-medium mb-0 leading-snug"
                      style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}
                    >
                      {t('Masukkan data secara detail', 'Enter detailed data')}
                    </p>
                  </div>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Manual Input Modal (Tambah Transaksi) */}
      <AnimatePresence>
        {isManualModalOpen && (
          <div className="fixed inset-0 z-[2100] flex items-end sm:items-center justify-center bg-[#112F58]/50 backdrop-blur-sm p-0 sm:p-4 transition-all duration-300">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-[#112F58]/20"
              onClick={() => {
                if (!isSavingTransaction) setIsManualModalOpen(false);
              }}
            />
            
            <motion.div 
              initial={{ y: "100%", opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 w-full max-w-md sm:rounded-[2.5rem] rounded-t-[2.5rem] shadow-2xl overflow-hidden flex flex-col relative z-10 max-h-[90vh]"
            >
              {/* HEADER */}
              <div className="p-4 sm:p-6 pb-3 flex justify-between items-center border-b border-[#CBD5E1] dark:border-slate-700">
                <h2 className="text-[#0A192F] dark:text-white text-xl sm:text-2xl font-extrabold tracking-wide m-0">{t('Tambah Transaksi', 'Add Transaction')}</h2>
                <button 
                  type="button"
                  aria-label={t('Tutup', 'Close')}
                  onClick={() => {
                    if (!isSavingTransaction) setIsManualModalOpen(false);
                  }}
                  disabled={isSavingTransaction}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0 disabled:cursor-not-allowed"
                  style={{ borderRadius: '9999px' }}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              {/* KONTEN (Scrollable) */}
              <div className="p-4 sm:p-6 space-y-4 sm:space-y-6 overflow-y-auto" style={{ scrollbarWidth: 'none' }}>
                
                {/* TOGGLE PENGELUARAN / PEMASUKAN */}
                <div>
                  <label className="text-[#334155] dark:text-[#CBD5E1] text-xs sm:text-sm font-bold uppercase tracking-wider block mb-1.5 px-1 font-sans">
                    {t('Jenis Transaksi', 'Transaction Type')}
                  </label>
                  <div className="flex w-full bg-white dark:bg-slate-800 rounded-xl overflow-hidden border border-[#CBD5E1] dark:border-slate-700 shadow-sm">
                    <button 
                      type="button"
                      onClick={() => {
                        setManualJenis("pengeluaran");
                        setManualKategori("Kebutuhan");
                      }}
                      className={`flex-1 py-3 sm:py-3.5 text-xs sm:text-sm font-bold transition-all duration-200 border-0 cursor-pointer rounded-l-xl rounded-r-none border-r border-[#CBD5E1] dark:border-slate-700 ${
                        manualJenis === "pengeluaran" 
                          ? "bg-[#112F58] text-white" 
                          : "bg-white text-[#334155] hover:bg-[#112F58]/5 hover:text-[#112F58] dark:bg-slate-800 dark:text-[#CBD5E1] dark:hover:bg-slate-700 dark:hover:text-white"
                      }`}
                    >
                      {t('Pengeluaran', 'Expenses')}
                    </button>
                    <button 
                      type="button"
                      onClick={() => {
                        setManualJenis("pemasukan");
                        setManualKategori("Gaji");
                      }}
                      className={`flex-1 py-3 sm:py-3.5 text-xs sm:text-sm font-bold transition-all duration-200 border-0 cursor-pointer rounded-r-xl rounded-l-none ${
                        manualJenis === "pemasukan" 
                          ? "bg-[#112F58] text-white" 
                          : "bg-white text-[#334155] hover:bg-[#112F58]/5 hover:text-[#112F58] dark:bg-slate-800 dark:text-[#CBD5E1] dark:hover:bg-slate-700 dark:hover:text-white"
                      }`}
                    >
                      {t('Pemasukan', 'Income')}
                    </button>
                  </div>
                </div>

                {/* INPUT NOMINAL BESAR */}
                <div>
                  <label className="text-[#334155] dark:text-[#CBD5E1] text-xs sm:text-sm font-bold uppercase tracking-wider mb-1 sm:mb-2 block px-1">{t('Jumlah Nominal', 'Total Nominal')}</label>
                  <div className="relative flex items-center bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-xl sm:rounded-2xl overflow-hidden focus-within:border-[#112F58] dark:focus-within:border-sky-400 transition-all duration-300">
                    <span
                      style={{ fontSize: '26px', lineHeight: 1 }}
                      className={`pl-4 sm:pl-5 whitespace-nowrap shrink-0 font-extrabold ${manualJenis === "pengeluaran" ? "text-[#B91C1C] dark:text-[#F87171]" : "text-[#047857] dark:text-[#34D399]"}`}
                    >
                      Rp
                    </span>
                    <input 
                      type="text" 
                      inputMode="numeric"
                      value={manualNominal} 
                      onChange={handleNominalChange} 
                      placeholder="0" 
                      style={{ fontSize: '26px', lineHeight: 1 }}
                      className={`w-full bg-transparent py-3 sm:py-4 pl-2 sm:pl-3 pr-4 sm:pr-5 font-extrabold focus:outline-none placeholder-[#334155]/40 dark:placeholder-[#CBD5E1]/40 ${manualJenis === "pengeluaran" ? "text-[#B91C1C] dark:text-[#F87171]" : "text-[#047857] dark:text-[#34D399]"}`} 
                    />
                  </div>
                </div>

                {/* GRID KATEGORI */}
                <div>
                  <label className="text-[#334155] dark:text-[#CBD5E1] text-xs sm:text-sm font-bold uppercase tracking-wider mb-2 sm:mb-3 block px-1">{t('Pilih Kategori', 'Select Category')}</label>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-3 group-kategori">
                    {kategoriAktif.map((kat) => (
                      <button 
                        key={kat.id}
                        type="button"
                        aria-pressed={manualKategori === kat.id}
                        onClick={() => setManualKategori(kat.id)}
                        className={`min-w-0 min-h-[76px] overflow-hidden flex flex-col items-center justify-center gap-1 px-1.5 py-2 sm:p-3.5 rounded-xl sm:rounded-2xl border-2 transition-all duration-200 cursor-pointer group ${
                          manualKategori === kat.id 
                            ? "bg-[#112f58] border-[#112f58] text-white shadow-md scale-[1.02]" 
                            : "bg-white dark:bg-slate-800 border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white hover:border-[#112F58] hover:bg-[#112F58]/5 hover:text-[#112F58] dark:hover:border-[#B9AB8C] dark:hover:bg-[#B9AB8C]/10 dark:hover:text-white"
                        }`}
                      >
                        <CategoryIcon
                          category={kat.id}
                          type={manualJenis}
                          strokeWidth={1.75}
                          className={`w-5 h-5 shrink-0 transition-colors ${
                            manualKategori === kat.id
                              ? 'text-white'
                              : 'text-[#112F58] dark:text-slate-200'
                          }`}
                        />
                        <span
                          className={`w-full min-w-0 px-0.5 text-[10px] sm:text-xs text-center font-bold leading-[1.2] whitespace-nowrap transition-colors ${
                          manualKategori === kat.id ? 'text-white' : 'text-[#334155] dark:text-[#CBD5E1] group-hover:text-[#112F58] dark:group-hover:text-white'
                          }`}
                        >
                          {kat.id}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* DOMPET */}
                <div ref={walletDropdownRef} className="relative">
                  <label className="text-[#334155] dark:text-[#CBD5E1] text-xs sm:text-sm font-bold uppercase tracking-wider mb-1 sm:mb-2 block px-1">
                    {t('DOMPET', 'WALLET')}
                  </label>
                  {(() => {
                    const selectedWallet = availableWallets.find((w) => String(w.id) === String(manualWalletId));
                    const selectedLabel = selectedWallet
                      ? formatWalletName(selectedWallet.name)
                      : t('Kas Umum (Saldo Utama)', 'General Cash (Main Balance)');
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => setIsWalletDropdownOpen((prev) => !prev)}
                          aria-haspopup="listbox"
                          aria-expanded={isWalletDropdownOpen}
                          style={{ borderRadius: '16px' }}
                          className={`w-full bg-slate-50 dark:bg-[#0F172A] text-[#0A192F] dark:text-white border rounded-2xl p-3 sm:p-3.5 text-xs sm:text-sm font-semibold transition-all cursor-pointer flex items-center justify-between gap-2 text-left ${
                            isWalletDropdownOpen
                              ? 'border-[#112F58] dark:border-[#B9AB8C] ring-2 ring-[#112F58]/15 dark:ring-[#B9AB8C]/20'
                              : 'border-[#CBD5E1] dark:border-slate-600 hover:border-[#112F58]/60 dark:hover:border-slate-500'
                          }`}
                        >
                          <span className="truncate">{selectedLabel}</span>
                          <ChevronDown
                            size={17}
                            className={`shrink-0 text-[#334155] dark:text-[#CBD5E1] transition-transform duration-200 ${
                              isWalletDropdownOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        <AnimatePresence>
                          {isWalletDropdownOpen && (
                            <motion.div
                              role="listbox"
                              initial={{ opacity: 0, y: -6, scale: 0.98 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -6, scale: 0.98 }}
                              transition={{ duration: 0.15 }}
                              style={{ borderRadius: '16px' }}
                              className="absolute left-0 right-0 mt-1.5 z-30 bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-600 rounded-2xl shadow-xl p-1.5 max-h-56 overflow-y-auto space-y-1"
                            >
                              <button
                                type="button"
                                role="option"
                                aria-selected={!manualWalletId}
                                onClick={() => {
                                  setManualWalletId('');
                                  setIsWalletDropdownOpen(false);
                                }}
                                style={{ borderRadius: '12px' }}
                                className={`w-full px-3.5 py-2.5 text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 border-0 cursor-pointer transition-colors text-left ${
                                  !manualWalletId
                                    ? 'bg-[#112F58] text-white'
                                    : 'bg-transparent text-[#0A192F] dark:text-slate-100 hover:bg-[#112F58]/8 hover:text-[#112F58] dark:hover:bg-slate-700'
                                }`}
                              >
                                <span className="truncate">{t('Kas Umum (Saldo Utama)', 'General Cash (Main Balance)')}</span>
                                {!manualWalletId && <Check size={16} className="shrink-0 text-white" />}
                              </button>
                              {availableWallets.map((w) => {
                                const isSelected = String(manualWalletId) === String(w.id);
                                return (
                                  <button
                                    key={w.id}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    onClick={() => {
                                      setManualWalletId(String(w.id));
                                      setIsWalletDropdownOpen(false);
                                    }}
                                    style={{ borderRadius: '12px' }}
                                    className={`w-full px-3.5 py-2.5 text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 border-0 cursor-pointer transition-colors text-left ${
                                      isSelected
                                        ? 'bg-[#112F58] text-white'
                                        : 'bg-transparent text-[#0A192F] dark:text-slate-100 hover:bg-[#112F58]/8 hover:text-[#112F58] dark:hover:bg-slate-700'
                                    }`}
                                  >
                                    <span className="truncate">{formatWalletName(w.name)}</span>
                                    {isSelected && <Check size={16} className="shrink-0 text-white" />}
                                  </button>
                                );
                              })}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </>
                    );
                  })()}
                </div>

                {/* TANGGAL & CATATAN */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="text-[#334155] dark:text-[#CBD5E1] text-xs sm:text-sm font-bold uppercase tracking-wider mb-1 sm:mb-2 block px-1">{t('Tanggal', 'Date')}</label>
                    <input 
                      type="date" 
                      value={manualTanggal} 
                      onChange={(e) => setManualTanggal(e.target.value)} 
                      className="w-full bg-slate-50 dark:bg-[#0F172A] text-[#0A192F] dark:text-white border border-[#CBD5E1] dark:border-slate-600 rounded-lg sm:rounded-xl p-2.5 sm:p-3.5 text-xs sm:text-sm font-semibold focus:border-[#112F58] dark:focus:border-sky-400 focus:outline-none transition-all cursor-pointer" 
                    />
                  </div>
                  <div>
                    <label className="text-[#334155] dark:text-[#CBD5E1] text-xs sm:text-sm font-bold uppercase tracking-wider mb-1 sm:mb-2 block px-1">{t('Catatan', 'Notes')}</label>
                    <input 
                      type="text" 
                      value={manualCatatan} 
                      onChange={(e) => setManualCatatan(e.target.value)} 
                      placeholder={manualJenis === 'pemasukan'
                        ? t('Misal: Gaji bulan ini...', 'E.g., Monthly salary...')
                        : t('Misal: Makan siang...', 'E.g., Lunch...')} 
                      className="w-full bg-slate-50 dark:bg-[#0F172A] text-[#0A192F] dark:text-white border border-[#CBD5E1] dark:border-slate-600 rounded-lg sm:rounded-xl p-2.5 sm:p-3.5 text-xs sm:text-sm font-semibold focus:border-[#112F58] dark:focus:border-sky-400 focus:outline-none transition-all placeholder-[#334155] dark:placeholder-[#CBD5E1]" 
                    />
                  </div>
                </div>
              </div>

              {/* TOMBOL SIMPAN */}
              <div className="p-4 sm:p-6 pt-1 sm:pt-2 bg-white dark:bg-slate-900 border-t border-[#CBD5E1] dark:border-slate-700">
                <button 
                  className="w-full py-3 sm:py-4 rounded-xl sm:rounded-2xl bg-[#112F58] text-white font-bold text-base sm:text-lg shadow-lg hover:bg-[#0c2240] active:scale-95 transition-all flex items-center justify-center gap-2 border-0 cursor-pointer disabled:bg-slate-400 dark:disabled:bg-slate-700 disabled:text-white"
                  onClick={handleSaveManualTransaction}
                  disabled={isSavingTransaction || !manualNominal}
                  aria-busy={isSavingTransaction}
                >
                  {isSavingTransaction ? (
                    <Loader2 size={22} className="animate-spin" />
                  ) : (
                    <Plus size={24} strokeWidth={3} />
                  )}
                  <span>{isSavingTransaction ? t('Menyimpan transaksi...', 'Saving transaction...') : t('Simpan Transaksi', 'Save Transaction')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
