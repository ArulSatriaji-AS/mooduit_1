import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
} from 'chart.js';
import { Doughnut } from 'react-chartjs-2';
import { motion } from 'motion/react';
import { toast } from 'react-hot-toast';
import {
  PieChart,
  TrendingDown,
  TrendingUp,
  AlertCircle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  MessageSquare,
  Lightbulb,
  AlertTriangle,
  Info,
  ShieldCheck,
  Compass,
  Landmark,
} from 'lucide-react';
import { useThemeLanguage } from '../context/ThemeLanguageContext';
import { MonthlyResetSettings } from '../utils/monthlyCycle';
import { fetchBudgetPlan, fetchGoals, requestAiAnalysisInsights } from '../utils/api';
import { isGuestModeActive, loadGuestBudget, loadGuestGoals } from '../utils/guestStorage';
import {
  ActiveBudgetConfig,
  AnalysisInsightItem,
  buildLocalAnalysisInsights,
  clampBudgetRatios,
  computeSpendingBuckets,
  getBudgetBarStatus,
  getCurrentCycleTransactions,
  getRemainingDaysInCycle,
  loadLocalActiveBudget,
  parseTxNominal,
  saveLocalActiveBudget,
} from '../utils/budgetHelpers';

ChartJS.register(ArcElement, Tooltip, Legend);

interface AnalysisProps {
  transactions?: any[];
  monthlyResetSettings?: MonthlyResetSettings | null;
  onOpenAiChat?: (contextPrompt: string) => void;
  isLoggedIn?: boolean;
  onRequestAuth?: () => void;
}

export default function Analysis({
  transactions: propsTransactions,
  monthlyResetSettings,
  onOpenAiChat,
  isLoggedIn = true,
  onRequestAuth,
}: AnalysisProps = {}) {
  const { t, language, theme } = useThemeLanguage();
  const darkMode = theme === 'dark';
  const isEn = language === 'en';

  const [localTransactions, setLocalTransactions] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'pengeluaran' | 'pemasukan'>('pengeluaran');
  // Default open (still manually collapsible)
  const [isAiAdviceExpanded, setIsAiAdviceExpanded] = useState(true);

  const [activeBudget, setActiveBudget] = useState<ActiveBudgetConfig | null>(() => loadLocalActiveBudget());
  const [goals, setGoals] = useState<any[]>([]);
  const [aiInsightsOverride, setAiInsightsOverride] = useState<{
    tab: 'pengeluaran' | 'pemasukan';
    items: AnalysisInsightItem[];
    source: 'gemini' | 'local';
    signature: string;
  } | null>(null);
  const [isRefreshingAi, setIsRefreshingAi] = useState(false);

  const transactions = propsTransactions !== undefined ? propsTransactions : localTransactions;

  // Load fallback localStorage transactions if props not provided
  useEffect(() => {
    if (propsTransactions === undefined) {
      const savedTransactions = localStorage.getItem('transactions');
      if (savedTransactions) {
        try {
          const parsed = JSON.parse(savedTransactions);
          if (Array.isArray(parsed)) {
            setLocalTransactions(parsed.filter((tx: any) => tx && typeof tx === 'object'));
          }
        } catch (e) {
          console.warn(e);
        }
      }
    }
  }, [propsTransactions]);

  // Load active budget & goals and stay synced with budgetsUpdated
  const loadBudgetAndGoals = useCallback(() => {
    const localB = loadLocalActiveBudget();
    if (localB) setActiveBudget(localB);

    const userEmail = localStorage.getItem('userEmail') || '';
    if (!isLoggedIn || !userEmail || isGuestModeActive()) {
      const guestBudget = loadGuestBudget();
      if (guestBudget && typeof guestBudget === 'object') {
        const inc = Number(guestBudget.total_income ?? guestBudget.pendapatan ?? 0) || 0;
        const clamped = clampBudgetRatios(
          Number(guestBudget.needs_pct ?? guestBudget.needsPct ?? 50),
          Number(guestBudget.wants_pct ?? guestBudget.wantsPct ?? 30),
          Number(guestBudget.savings_pct ?? guestBudget.savingsPct ?? 20)
        );
        const cfg: ActiveBudgetConfig = {
          pendapatan: inc,
          needsPct: clamped.needsPct,
          wantsPct: clamped.wantsPct,
          savingsPct: clamped.savingsPct,
          limitNeeds: Number(guestBudget.hasilBudget?.kebutuhan) || Math.round((inc * clamped.needsPct) / 100),
          limitWants: Number(guestBudget.hasilBudget?.keinginan) || Math.round((inc * clamped.wantsPct) / 100),
          limitSavings: Number(guestBudget.hasilBudget?.tabungan) || Math.round((inc * clamped.savingsPct) / 100),
          activeMode:
            guestBudget.active_mode === 'custom_budget' || guestBudget.activeMode === 'custom_budget'
              ? 'custom_budget'
              : 'formula_50_30_20',
        };
        setActiveBudget(cfg);
      }
      const guestGoals = loadGuestGoals();
      if (Array.isArray(guestGoals)) {
        setGoals(guestGoals);
      }
      return;
    }

    Promise.all([
      fetchBudgetPlan(userEmail).catch(() => null),
      fetchGoals(userEmail).catch(() => []),
    ]).then(([plan, loadedGoals]) => {
      if (plan) {
        const inc = Number(String(plan.pendapatan || '0').replace(/\D/g, '')) || 0;
        const clamped = clampBudgetRatios(plan.needsPct ?? 50, plan.wantsPct ?? 30, plan.savingsPct ?? 20);
        const cfg: ActiveBudgetConfig = {
          pendapatan: inc,
          needsPct: clamped.needsPct,
          wantsPct: clamped.wantsPct,
          savingsPct: clamped.savingsPct,
          limitNeeds: Number(plan.hasilBudget?.kebutuhan) || Math.round((inc * clamped.needsPct) / 100),
          limitWants: Number(plan.hasilBudget?.keinginan) || Math.round((inc * clamped.wantsPct) / 100),
          limitSavings: Number(plan.hasilBudget?.tabungan) || Math.round((inc * clamped.savingsPct) / 100),
          activeMode: plan.activeMode === 'custom_budget' ? 'custom_budget' : 'formula_50_30_20',
        };
        setActiveBudget(cfg);
        saveLocalActiveBudget(cfg);
      }
      if (Array.isArray(loadedGoals)) {
        setGoals(loadedGoals);
      }
    });
  }, [isLoggedIn]);

  useEffect(() => {
    loadBudgetAndGoals();
    window.addEventListener('budgetsUpdated', loadBudgetAndGoals);
    return () => window.removeEventListener('budgetsUpdated', loadBudgetAndGoals);
  }, [loadBudgetAndGoals]);

  // Filter transactions for current cycle/month (fallback to all if none match cycle? Use current cycle cleanly)
  const scopedTransactions = useMemo(
    () => getCurrentCycleTransactions(transactions || [], monthlyResetSettings),
    [transactions, monthlyResetSettings]
  );

  // Use all transactions if cycle is empty only when user actually has older transactions?
  // Keeping strictly current cycle for accurate monthly analysis, falling back if dates are missing.
  const activeTransactions = useMemo(() => {
    if (scopedTransactions.length > 0) return scopedTransactions;
    return (transactions || []).filter((tx) => tx && !tx.tanggal);
  }, [scopedTransactions, transactions]);

  const pengeluaran = useMemo(
    () => activeTransactions.filter((tx: any) => tx && String(tx.jenis || tx.type || '').toLowerCase() === 'pengeluaran'),
    [activeTransactions]
  );

  const pemasukanTransactions = useMemo(
    () => activeTransactions.filter((tx: any) => tx && String(tx.jenis || tx.type || '').toLowerCase() === 'pemasukan'),
    [activeTransactions]
  );

  const buckets = useMemo(() => computeSpendingBuckets(activeTransactions), [activeTransactions]);
  const remainingDays = useMemo(() => getRemainingDaysInCycle(monthlyResetSettings), [monthlyResetSettings]);

  const categoryStyles: Record<string, { color: string; bg: string }> = {
    Kebutuhan: { color: '#4F76B8', bg: '#EAF0F8' },
    'Kebutuhan Pokok': { color: '#4F76B8', bg: '#EAF0F8' },
    Transportasi: { color: '#886E41', bg: '#886E4115' },
    Hiburan: { color: '#C21C34', bg: '#C21C3415' },
    'Makan & Minum': { color: '#CA8A04', bg: '#CA8A0415' },
    Kesehatan: { color: '#059669', bg: '#05966915' },
    Pendidikan: { color: '#1D4ED8', bg: '#1D4ED815' },
    Tagihan: { color: '#6D28D9', bg: '#6D28D915' },
    Belanja: { color: '#BE185D', bg: '#BE185D15' },
    'Target Impian': { color: '#7563B8', bg: '#F0ECF8' },
    Lainnya: { color: '#4B5563', bg: '#4B556315' },
  };

  const incomeCategoryStyles: Record<string, { color: string; bg: string }> = {
    'Gaji & Upah': { color: '#059669', bg: '#05966915' },
    'Bonus & THR': { color: '#ca8a04', bg: '#ca8a0415' },
    'Hasil Usaha': { color: '#0284c7', bg: '#0284c715' },
    Investasi: { color: '#7c3aed', bg: '#7c3aed15' },
    Pemberian: { color: '#db2777', bg: '#db277715' },
    Lainnya: { color: '#4b5563', bg: '#4b556315' },
  };

  const categoriesList = useMemo(() => {
    const totals: Record<string, number> = {};
    let total = 0;
    pengeluaran.forEach((tx: any) => {
      const val = parseTxNominal(tx);
      if (val > 0 && tx.kategori) {
        totals[tx.kategori] = (totals[tx.kategori] || 0) + val;
        total += val;
      }
    });
    return Object.keys(totals)
      .map((name) => {
        const value = totals[name];
        const percentNum = total > 0 ? (value / total) * 100 : 0;
        const style = categoryStyles[name] || { color: '#0F766E', bg: '#0F766E18' };
        return { name, value, percent: `${percentNum.toFixed(0)}%`, percentNum, color: style.color, bg: style.bg };
      })
      .sort((a, b) => b.value - a.value);
  }, [pengeluaran]);

  const incomeCategoriesList = useMemo(() => {
    const totals: Record<string, number> = {};
    let total = 0;
    pemasukanTransactions.forEach((tx: any) => {
      const val = parseTxNominal(tx);
      if (val > 0 && tx.kategori) {
        totals[tx.kategori] = (totals[tx.kategori] || 0) + val;
        total += val;
      }
    });
    return Object.keys(totals)
      .map((name) => {
        const value = totals[name];
        const percentNum = total > 0 ? (value / total) * 100 : 0;
        const style = incomeCategoryStyles[name] || { color: '#0F766E', bg: '#0F766E18' };
        return { name, value, percent: `${percentNum.toFixed(0)}%`, percentNum, color: style.color, bg: style.bg };
      })
      .sort((a, b) => b.value - a.value);
  }, [pemasukanTransactions]);

  const totalSemua = buckets.totalExpense;
  const totalPemasukanSemua = buckets.totalIncome;

  // Dynamic active budget ratios & income base
  const needsPct = activeBudget?.needsPct ?? 50;
  const wantsPct = activeBudget?.wantsPct ?? 30;
  const savingsPct = activeBudget?.savingsPct ?? 20;
  const ratioLabel = `${needsPct}/${wantsPct}/${savingsPct}`;

  const incomeBase = useMemo(() => {
    if (activeBudget && activeBudget.pendapatan > 0) return activeBudget.pendapatan;
    if (totalPemasukanSemua > 0) return totalPemasukanSemua;
    return 10000000;
  }, [activeBudget, totalPemasukanSemua]);

  const budgetLimitNeeds = Math.round((incomeBase * needsPct) / 100);
  const budgetLimitWants = Math.round((incomeBase * wantsPct) / 100);
  const budgetLimitSavings = Math.round((incomeBase * savingsPct) / 100);

  const percentNeedsUsed = budgetLimitNeeds > 0 ? (buckets.spendingNeeds / budgetLimitNeeds) * 100 : 0;
  const percentWantsUsed = budgetLimitWants > 0 ? (buckets.spendingWants / budgetLimitWants) * 100 : 0;
  const percentSavingsUsed = budgetLimitSavings > 0 ? (buckets.spendingSavings / budgetLimitSavings) * 100 : 0;

  // Primary Dream Target with collected sum
  const primaryGoal = useMemo(() => {
    if (!goals || goals.length === 0) return null;
    const g = goals[0];
    const name = String(g.nama || g.name || '').trim();
    const price = Number(String(g.harga ?? g.price ?? 0).replace(/\D/g, '')) || 0;
    if (!name || price <= 0) return null;
    const collected = (transactions || [])
      .filter((tx: any) => {
        if (!tx) return false;
        const cat = String(tx.kategori || '').toLowerCase();
        const note = String(tx.catatan || tx.description || '').toLowerCase();
        return (cat.includes('target impian') || note.includes('tabungan target impian')) && note.includes(name.toLowerCase());
      })
      .reduce((sum: number, tx: any) => sum + parseTxNominal(tx), 0);
    return { name, price, collected };
  }, [goals, transactions]);

  // Signature to invalidate stale Gemini insights immediately when data changes
  const dataSignature = `${activeTab}|${totalSemua}|${totalPemasukanSemua}|${incomeBase}|${ratioLabel}|${categoriesList[0]?.name || ''}|${primaryGoal?.name || ''}`;

  // Auto-computed 3-point live insights
  const liveLocalInsights = useMemo(
    () =>
      buildLocalAnalysisInsights({
        tab: activeTab,
        totalExpense: totalSemua,
        totalIncome: totalPemasukanSemua,
        incomeBase,
        spendingNeeds: buckets.spendingNeeds,
        spendingWants: buckets.spendingWants,
        spendingSavings: buckets.spendingSavings,
        limitNeeds: budgetLimitNeeds,
        limitWants: budgetLimitWants,
        limitSavings: budgetLimitSavings,
        needsPct,
        wantsPct,
        savingsPct,
        topExpenseCategory: categoriesList[0],
        topIncomeCategory: incomeCategoriesList[0],
        remainingDays,
        primaryGoal,
        language: isEn ? 'en' : 'id',
      }),
    [
      activeTab,
      totalSemua,
      totalPemasukanSemua,
      incomeBase,
      buckets,
      budgetLimitNeeds,
      budgetLimitWants,
      budgetLimitSavings,
      needsPct,
      wantsPct,
      savingsPct,
      categoriesList,
      incomeCategoriesList,
      remainingDays,
      primaryGoal,
      isEn,
    ]
  );

  const displayedInsights =
    aiInsightsOverride &&
    aiInsightsOverride.tab === activeTab &&
    aiInsightsOverride.signature === dataSignature
      ? aiInsightsOverride.items
      : liveLocalInsights;

  const displayedSource =
    aiInsightsOverride &&
    aiInsightsOverride.tab === activeTab &&
    aiInsightsOverride.signature === dataSignature
      ? aiInsightsOverride.source
      : 'local';

  // Manual Refresh AI Insights button handler
  const handleRefreshAiInsights = async () => {
    if (!isLoggedIn) {
      onRequestAuth?.();
      return;
    }
    setIsRefreshingAi(true);
    setIsAiAdviceExpanded(true);
    try {
      const summary = {
        activeRatio: ratioLabel,
        incomeBase,
        totalIncome: totalPemasukanSemua,
        totalExpense: totalSemua,
        needsSpent: buckets.spendingNeeds,
        needsLimit: budgetLimitNeeds,
        wantsSpent: buckets.spendingWants,
        wantsLimit: budgetLimitWants,
        wantsPctUsed: Math.round(percentWantsUsed),
        savingsActual: buckets.spendingSavings,
        savingsTarget: budgetLimitSavings,
        remainingDays,
        topCategories: (activeTab === 'pengeluaran' ? categoriesList : incomeCategoriesList).slice(0, 4).map((c) => ({
          name: c.name,
          value: c.value,
          percent: c.percent,
        })),
        primaryGoal,
      };
      const res = await requestAiAnalysisInsights({
        tab: activeTab,
        summary,
        language: isEn ? 'en' : 'id',
      });
      if (Array.isArray(res?.insights) && res.insights.length > 0) {
        setAiInsightsOverride({
          tab: activeTab,
          items: res.insights.slice(0, 3),
          source: res.source === 'gemini' ? 'gemini' : 'local',
          signature: dataSignature,
        });
        toast.success(
          isEn ? 'AI analysis refreshed!' : 'Analisa AI berhasil diperbarui!'
        );
      } else {
        setAiInsightsOverride({
          tab: activeTab,
          items: liveLocalInsights,
          source: 'local',
          signature: dataSignature,
        });
        toast.success(
          isEn ? 'Live analysis updated from your latest data!' : 'Analisa live diperbarui dari data terbarumu!'
        );
      }
    } catch (err) {
      console.warn('Refresh AI analysis warning:', err);
      setAiInsightsOverride({
        tab: activeTab,
        items: liveLocalInsights,
        source: 'local',
        signature: dataSignature,
      });
      toast.success(
        isEn ? 'Updated using live local calculation.' : 'Diperbarui menggunakan kalkulasi data lokal terbaru.'
      );
    } finally {
      setIsRefreshingAi(false);
    }
  };

  // Discuss in AI Chat handler
  const handleDiscussInChat = () => {
    const topCat = activeTab === 'pengeluaran' ? categoriesList[0] : incomeCategoriesList[0];
    const prompt = isEn
      ? `Let's review my Analysis page (${ratioLabel} active budget): Income Rp ${totalPemasukanSemua.toLocaleString('id-ID')}, Expenses Rp ${totalSemua.toLocaleString('id-ID')}, Needs ${percentNeedsUsed.toFixed(0)}%, Wants ${percentWantsUsed.toFixed(0)}%, Savings ${percentSavingsUsed.toFixed(0)}%. Top category: ${topCat ? `${topCat.name} (Rp ${topCat.value.toLocaleString('id-ID')})` : 'none'}${primaryGoal ? `. Dream Target: ${primaryGoal.name} (Rp ${primaryGoal.price.toLocaleString('id-ID')})` : ''}. What should I optimize this month?`
      : `Bantu evaluasi halaman Analisa ku (rasio aktif ${ratioLabel}): Pemasukan Rp ${totalPemasukanSemua.toLocaleString('id-ID')}, Pengeluaran Rp ${totalSemua.toLocaleString('id-ID')}, Kebutuhan ${percentNeedsUsed.toFixed(0)}%, Keinginan ${percentWantsUsed.toFixed(0)}%, Tabungan ${percentSavingsUsed.toFixed(0)}%. Kategori terbesar: ${topCat ? `${topCat.name} (Rp ${topCat.value.toLocaleString('id-ID')})` : 'belum ada'}${primaryGoal ? `. Target Impian: ${primaryGoal.name} (Rp ${primaryGoal.price.toLocaleString('id-ID')})` : ''}. Apa langkah optimasi terbaik bulan ini?`;

    if (onOpenAiChat) {
      onOpenAiChat(prompt);
    } else {
      try {
        window.dispatchEvent(new CustomEvent('mooduit:openAiChat', { detail: { prompt, autoSend: true } }));
      } catch {}
    }
  };

  const labelTranslations: Record<string, string> = {
    Kebutuhan: t('Kebutuhan', 'Needs'),
    'Kebutuhan Pokok': t('Kebutuhan Pokok', 'Needs'),
    Transportasi: t('Transportasi', 'Transportation'),
    Hiburan: t('Hiburan', 'Entertainment'),
    'Makan & Minum': t('Makan & Minum', 'Food & Dining'),
    Kesehatan: t('Kesehatan', 'Healthcare'),
    Pendidikan: t('Pendidikan', 'Education'),
    Tagihan: t('Tagihan', 'Bills & Utilities'),
    Belanja: t('Belanja', 'Shopping'),
    Lainnya: t('Lainnya', 'Others'),
    'Gaji & Upah': t('Gaji & Upah', 'Salary & Wages'),
    'Bonus & THR': t('Bonus & THR', 'Bonus & Allowance'),
    'Hasil Usaha': t('Hasil Usaha', 'Business Profits'),
    Investasi: t('Investasi', 'Investments'),
    Pemberian: t('Pemberian', 'Gifts & Grants'),
  };

  const donutData = {
    labels: categoriesList.map((c) => labelTranslations[c.name] || c.name),
    datasets: [
      {
        data: categoriesList.map((c) => c.value),
        backgroundColor: categoriesList.map((c) => c.color),
        borderColor: darkMode ? '#1e293b' : '#ffffff',
        borderWidth: 2,
        hoverOffset: 8,
        cutout: '75%',
      },
    ],
  };

  const incomeDonutData = {
    labels: incomeCategoriesList.map((c) => labelTranslations[c.name] || c.name),
    datasets: [
      {
        data: incomeCategoriesList.map((c) => c.value),
        backgroundColor: incomeCategoriesList.map((c) => c.color),
        borderColor: darkMode ? '#1e293b' : '#ffffff',
        borderWidth: 2,
        hoverOffset: 8,
        cutout: '75%',
      },
    ],
  };

  const donutOptions = {
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (context: any) => {
            let label = context.label || '';
            if (label) label += ': ';
            if (context.parsed !== null) {
              label += new Intl.NumberFormat('id-ID', {
                style: 'currency',
                currency: 'IDR',
                maximumFractionDigits: 0,
              }).format(context.parsed);
            }
            return label;
          },
        },
      },
    },
  };

  const isEmpty = activeTab === 'pengeluaran' ? totalSemua === 0 : totalPemasukanSemua === 0;
  const needsStatus = getBudgetBarStatus(percentNeedsUsed, false);
  const wantsStatus = getBudgetBarStatus(percentWantsUsed, false);
  const savingsStatus = getBudgetBarStatus(percentSavingsUsed, true);

  return (
    <div className="analysis-page w-full max-w-7xl mx-auto px-3 sm:px-4 md:px-6 pt-4 md:pt-6 pb-24 overflow-x-hidden flex flex-col gap-4 lg:gap-6">
      <style>
        {`
          .no-scrollbar::-webkit-scrollbar { display: none; }
          .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        `}
      </style>

      {/* 1. Header */}
      <header className="w-full">
        <div className="analysis-header mb-2">
          <div className="analysis-heading-row">
            <div className="analysis-heading-icon bg-[#112F58] text-white rounded-xl shadow-sm">
              <PieChart size={21} />
            </div>
            <h1
              className="analysis-page-title fw-800 font-bold mb-0"
              style={{ color: darkMode ? '#ffffff' : '#0A192F' }}
            >
              {t('Analisa Keuangan Cerdas', 'Smart Financial Analysis')}
            </h1>
          </div>
          <p className="analysis-page-subtitle text-[#334155] dark:text-[#CBD5E1] font-medium text-sm md:text-base leading-relaxed mb-0">
            {isEn
              ? `Real-time tool comparing spending & earnings against your active ${ratioLabel} budget allocation.`
              : `Alat alokasi real-time perbandingan pengeluaran & pemasukan dengan Anggaran Aktif ${ratioLabel}.`}
          </p>
        </div>
      </header>

      {/* 2. Grid Layout */}
      <div className="flex flex-col lg:grid lg:grid-cols-12 gap-5 lg:gap-6 w-full">
        {/* KOLOM KIRI */}
        <div className="lg:col-span-4 flex flex-col gap-4 order-1">
          {/* TAB SWITCHER */}
          <div
            className="p-1.5 rounded-2xl flex shadow-sm w-full"
            style={{
              backgroundColor: darkMode ? '#1e293b' : '#f1f5f9',
              border: darkMode ? '1px solid #334155' : '1px solid #CBD5E1',
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab('pengeluaran')}
              className="flex-1 py-2.5 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center transition-all border-0 cursor-pointer"
              style={{
                backgroundColor: activeTab === 'pengeluaran' ? '#112F58' : 'transparent',
                color: activeTab === 'pengeluaran' ? '#ffffff' : darkMode ? '#CBD5E1' : '#334155',
                boxShadow: activeTab === 'pengeluaran' ? '0 4px 6px -1px rgba(0, 0, 0, 0.1)' : 'none',
              }}
            >
              {isEn ? 'Expenses' : 'Pengeluaran'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pemasukan')}
              className="flex-1 py-2.5 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center transition-all border-0 cursor-pointer"
              style={{
                backgroundColor: activeTab === 'pemasukan' ? '#112F58' : 'transparent',
                color: activeTab === 'pemasukan' ? '#ffffff' : darkMode ? '#CBD5E1' : '#334155',
                boxShadow: activeTab === 'pemasukan' ? '0 4px 6px -1px rgba(0, 0, 0, 0.1)' : 'none',
              }}
            >
              {isEn ? 'Income' : 'Pemasukan'}
            </button>
          </div>

          {/* KARTU SARAN AI ADVISOR [LIVE] — DEFAULT TERBUKA */}
          <motion.div
            className="bg-white dark:bg-slate-800 rounded-[20px] p-4 sm:p-5 border border-[#CBD5E1] dark:border-slate-700 shadow-sm"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div
              className="flex justify-between items-center cursor-pointer select-none gap-2"
              onClick={() => setIsAiAdviceExpanded((prev) => !prev)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsAiAdviceExpanded((prev) => !prev);
                }
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles size={19} className="text-[#112F58] dark:text-[#B9AB8C] shrink-0" />
                <h2 className="text-base sm:text-lg font-bold whitespace-nowrap m-0 leading-tight text-[#0A192F] dark:text-white">
                  AI Advisor
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="whitespace-nowrap text-[10px] font-extrabold tracking-wide uppercase bg-[#B9AB8C] text-[#0A192F] px-2.5 py-0.5 rounded-full">
                  LIVE
                </span>
                <span className="text-[#334155] dark:text-[#CBD5E1]">
                  {isAiAdviceExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
              </div>
            </div>

            {isAiAdviceExpanded && (
              <div className="mt-3.5 pt-3.5 border-t border-[#CBD5E1] dark:border-slate-700 flex flex-col gap-2.5">
                {displayedInsights.map((item, idx) => {
                  const IconComp =
                    item.type === 'warning' ? AlertTriangle : item.type === 'tip' ? Lightbulb : Info;
                  const toneClass =
                    item.type === 'warning'
                      ? 'bg-red-50/80 border-red-200 dark:bg-red-950/30 dark:border-red-900/60'
                      : item.type === 'tip'
                        ? 'bg-emerald-50/75 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-900/60'
                        : 'bg-slate-50 border-[#CBD5E1] dark:bg-[#0F172A] dark:border-slate-700';
                  const iconColorClass =
                    item.type === 'warning'
                      ? 'text-[#B91C1C] dark:text-[#F87171]'
                      : item.type === 'tip'
                        ? 'text-[#047857] dark:text-[#34D399]'
                        : 'text-[#112F58] dark:text-[#B9AB8C]';

                  return (
                    <div key={idx} className={`p-3 rounded-xl border ${toneClass}`}>
                      <div className="flex items-start gap-2">
                        <IconComp size={15} className={`${iconColorClass} shrink-0 mt-0.5`} />
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-[#0A192F] dark:text-white mb-0.5">
                            {item.title}
                          </div>
                          <p className="text-xs text-[#334155] dark:text-[#CBD5E1] leading-relaxed mb-0 font-medium">
                            {item.detail}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}

                <div className="flex items-center justify-between text-[10px] font-bold text-[#64748B] dark:text-[#94A3B8] pt-0.5">
                  <span>
                    {displayedSource === 'gemini'
                      ? 'Powered by Gemini AI'
                      : (isEn ? 'Auto-updated from live data' : 'Diperbarui otomatis dari data nyata')}
                  </span>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row lg:flex-col gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isRefreshingAi || !isLoggedIn}
                    onClick={handleRefreshAiInsights}
                    className="w-full py-2.5 px-3 rounded-xl bg-white dark:bg-slate-800 text-[#112F58] dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 hover:text-[#112F58] dark:hover:bg-slate-700 dark:hover:text-white active:bg-slate-200 font-bold text-xs cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <RefreshCw size={14} className={isRefreshingAi ? 'animate-spin' : ''} />
                    <span>
                      {!isLoggedIn
                        ? (isEn ? 'Registered Accounts Only' : 'Khusus Akun Terdaftar')
                        : isRefreshingAi
                        ? (isEn ? 'Refreshing...' : 'Menganalisa...')
                        : (isEn ? 'Refresh AI Analysis' : 'Refresh Analisa AI')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDiscussInChat}
                    className="w-full py-2.5 px-3 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-xs border-0 cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <MessageSquare size={14} />
                    <span>{isEn ? 'Discuss in AI Chat' : 'Diskusikan di Chat AI'}</span>
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>

        {/* KOLOM KANAN */}
        <div className="lg:col-span-8 flex flex-col gap-4 lg:gap-6 order-2">
          {isEmpty ? (
            <div className="text-center py-10 px-4 w-full h-full flex items-center justify-center">
              <motion.div
                className="bg-white dark:bg-slate-800 rounded-3xl border-2 border-dashed border-[#CBD5E1] dark:border-slate-700 p-8 shadow-sm w-full"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
              >
                <div className="bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 p-4 rounded-full inline-flex items-center justify-center mb-4">
                  <AlertCircle size={48} className="text-amber-700 dark:text-amber-300" />
                </div>
                <h2 className="font-extrabold text-xl md:text-2xl mb-2 text-[#0A192F] dark:text-white">
                  {t('Data Masih Kosong', 'Data is Empty')}
                </h2>
                <p className="text-sm md:text-base max-w-sm mx-auto leading-relaxed font-medium text-[#334155] dark:text-[#CBD5E1]">
                  {t(
                    'Laporan visual ini akan langsung terisi begitu kamu mencatat transaksi pertamamu.',
                    'This visual report will load instantly once you record your first transaction.'
                  )}
                </p>
              </motion.div>
            </div>
          ) : (
            <>
              {/* KARTU GRAFIK RINCIAN */}
              <motion.div
                className="bg-white dark:bg-slate-800 rounded-[20px] p-4 sm:p-6 shadow-sm border border-[#CBD5E1] dark:border-slate-700"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <div className="analysis-card-heading flex justify-between items-start gap-3 mb-4 sm:mb-5 border-b border-[#CBD5E1] dark:border-slate-700 pb-3">
                  <h2 className="font-bold text-lg sm:text-2xl mb-0 leading-tight min-w-0 text-[#0A192F] dark:text-white">
                    {activeTab === 'pengeluaran'
                      ? t('Rincian Pengeluaran', 'Spending Details')
                      : t('Rincian Pemasukan', 'Income Details')}
                  </h2>
                  <div
                    className={`flex items-center gap-1 font-bold whitespace-nowrap shrink-0 text-[10px] sm:text-sm px-2.5 sm:px-3 py-1 rounded-full ${
                      activeTab === 'pengeluaran'
                        ? 'text-[#B91C1C] dark:text-[#F87171] bg-red-100 dark:bg-red-950/60'
                        : 'text-[#047857] dark:text-[#34D399] bg-emerald-100 dark:bg-emerald-950/60'
                    }`}
                  >
                    {activeTab === 'pengeluaran' ? <TrendingDown size={14} /> : <TrendingUp size={14} />}
                    <span>{t('Real-time', 'Real-time')}</span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8 w-full">
                  <div className="relative flex justify-center w-[180px] h-[180px] sm:w-[220px] sm:h-[220px] shrink-0">
                    <Doughnut
                      data={activeTab === 'pengeluaran' ? donutData : incomeDonutData}
                      options={donutOptions}
                    />
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center w-full">
                      <div className="font-black text-base sm:text-lg leading-tight text-[#0A192F] dark:text-white">
                        Rp
                        <br />
                        {(activeTab === 'pengeluaran' ? totalSemua : totalPemasukanSemua).toLocaleString('id-ID')}
                      </div>
                    </div>
                  </div>

                  <div className="w-full flex-1">
                    <div className="flex flex-col gap-3 overflow-y-auto max-h-[180px] sm:max-h-[220px] pr-2 no-scrollbar">
                      {(activeTab === 'pengeluaran' ? categoriesList : incomeCategoriesList).map((item, i) => (
                        <div key={i} className="flex flex-col">
                          <div className="flex items-center justify-between mb-1.5 font-sans">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-2 py-0.5 rounded text-xs font-bold shrink-0 bg-slate-100 dark:bg-slate-700 text-[#0A192F] dark:text-white border border-[#CBD5E1] dark:border-slate-600">
                                {item.percent}
                              </span>
                              <span className="text-xs sm:text-sm font-bold truncate max-w-[130px] sm:max-w-[190px] text-[#0A192F] dark:text-white">
                                {labelTranslations[item.name] || item.name}
                              </span>
                            </div>
                            <span className="text-xs sm:text-sm font-bold shrink-0 text-[#0A192F] dark:text-[#CBD5E1] whitespace-nowrap">
                              Rp {item.value.toLocaleString('id-ID')}
                            </span>
                          </div>
                          <div className="w-full bg-[#CBD5E1] dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: item.percent, backgroundColor: item.color }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>

              {/* KARTU ALOKASI BUDGET (DINAMIS SESUAI RASIO AKTIF) */}
              <motion.div
                className="bg-white dark:bg-slate-800 rounded-[20px] p-4 sm:p-6 shadow-sm border border-[#CBD5E1] dark:border-slate-700"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08 }}
              >
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 border-b border-[#CBD5E1] dark:border-slate-700 pb-3 gap-2">
                  <div>
                    <h2 className="font-bold text-xl sm:text-2xl mb-1 text-[#0A192F] dark:text-white">
                      {activeTab === 'pengeluaran'
                        ? (isEn ? `Budget Allocation ${ratioLabel}` : `Alokasi Budget ${ratioLabel}`)
                        : (isEn ? `Income Target ${ratioLabel}` : `Rencana Target ${ratioLabel}`)}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-medium m-0">
                      {t('Total Pendapatan Terhitung: Rp ', 'Calculated Income Base: Rp ')}
                      {incomeBase.toLocaleString('id-ID')}
                    </p>
                  </div>
                  <div className="text-xs font-bold bg-[#B9AB8C] text-[#0A192F] px-3 py-1 rounded-full shrink-0">
                    {activeBudget?.activeMode === 'custom_budget'
                      ? (isEn ? 'Custom Plan' : 'Rasio Kustom')
                      : t('Target Ideal', 'Ideal Target')}
                  </div>
                </div>

                <div className="flex flex-nowrap md:grid md:grid-cols-3 gap-3 sm:gap-4 overflow-x-auto pb-4 pt-1 snap-x snap-mandatory no-scrollbar -mx-4 px-4 md:mx-0 md:px-0">
                  {/* Kartu 1: Kebutuhan */}
                  <div className="w-[85%] sm:w-auto shrink-0 snap-center p-4 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-700 rounded-2xl flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2.5 mb-1.5">
                        <span className="w-7 h-7 rounded-lg bg-[#112F58]/10 dark:bg-sky-500/20 text-[#112F58] dark:text-sky-300 inline-flex items-center justify-center shrink-0">
                          <ShieldCheck size={15} strokeWidth={1.85} />
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold block text-[#0A192F] dark:text-sky-300">
                          {isEn ? `NEEDS (${needsPct}%)` : `KEBUTUHAN (${needsPct}%)`}
                        </span>
                      </div>
                      <p className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium leading-relaxed mb-3">
                        {t('Pokok, Transport, Kesehatan, Pendidikan, Tagihan', 'Groceries, Transport, Health, Education, Bills')}
                      </p>
                    </div>
                    {activeTab === 'pengeluaran' ? (
                      <div className="mt-auto">
                        <div className="text-end mb-1">
                          <span className="text-sm sm:text-base font-bold block leading-none text-[#0A192F] dark:text-white">
                            Rp {buckets.spendingNeeds.toLocaleString('id-ID')}
                          </span>
                          <span className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium block mt-1">
                            {isEn ? 'Limit' : 'Batas'}: Rp {budgetLimitNeeds.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div className="w-full bg-[#CBD5E1] dark:bg-slate-700 h-2 rounded-full overflow-hidden mb-1.5 mt-2">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(percentNeedsUsed, 100)}%`,
                              backgroundColor: darkMode ? needsStatus.darkColor : needsStatus.color,
                            }}
                          />
                        </div>
                        <div className="flex justify-between text-xs font-bold">
                          <span className="text-[#334155] dark:text-[#CBD5E1]">
                            {isEn ? 'Absorption' : 'Penyerapan'}
                          </span>
                          <span className={needsStatus.textClass}>{percentNeedsUsed.toFixed(0)}%</span>
                        </div>
                      </div>
                    ) : (
                      <div className="p-2 bg-white dark:bg-slate-800 rounded-xl text-center mt-auto border border-[#CBD5E1] dark:border-slate-700">
                        <span className="text-xs text-[#334155] dark:text-[#CBD5E1] font-semibold block">
                          {isEn ? 'Target Allocation' : 'Target Alokasi'}
                        </span>
                        <span className="text-sm sm:text-base font-extrabold text-[#0A192F] dark:text-white">
                          Rp {budgetLimitNeeds.toLocaleString('id-ID')}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Kartu 2: Keinginan */}
                  <div className="w-[85%] sm:w-auto shrink-0 snap-center p-4 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-2xl flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2.5 mb-1.5">
                        <span className="w-7 h-7 rounded-lg bg-amber-200/70 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300 inline-flex items-center justify-center shrink-0">
                          <Compass size={15} strokeWidth={1.85} />
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-amber-900 dark:text-amber-300 block">
                          {isEn ? `WANTS (${wantsPct}%)` : `KEINGINAN (${wantsPct}%)`}
                        </span>
                      </div>
                      <p className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium leading-relaxed mb-3">
                        {t('Makan jajan, Hiburan, Belanja, Gaya hidup', 'Dining out, Entertainment, Shopping, Lifestyle')}
                      </p>
                    </div>
                    {activeTab === 'pengeluaran' ? (
                      <div className="mt-auto">
                        <div className="text-end mb-1">
                          <span className="text-sm sm:text-base font-bold text-amber-900 dark:text-amber-300 block leading-none">
                            Rp {buckets.spendingWants.toLocaleString('id-ID')}
                          </span>
                          <span className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium block mt-1">
                            {isEn ? 'Limit' : 'Batas'}: Rp {budgetLimitWants.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div className="w-full bg-[#CBD5E1] dark:bg-slate-700 h-2 rounded-full overflow-hidden mb-1.5 mt-2">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(percentWantsUsed, 100)}%`,
                              backgroundColor: darkMode ? wantsStatus.darkColor : wantsStatus.color,
                            }}
                          />
                        </div>
                        <div className="flex justify-between text-xs font-bold">
                          <span className="text-[#334155] dark:text-[#CBD5E1]">
                            {isEn ? 'Absorption' : 'Penyerapan'}
                          </span>
                          <span className={wantsStatus.textClass}>{percentWantsUsed.toFixed(0)}%</span>
                        </div>
                      </div>
                    ) : (
                      <div className="p-2 bg-white dark:bg-slate-800 rounded-xl text-center mt-auto border border-[#CBD5E1] dark:border-slate-700">
                        <span className="text-xs text-[#334155] dark:text-[#CBD5E1] font-semibold block">
                          {isEn ? 'Target Allocation' : 'Target Alokasi'}
                        </span>
                        <span className="text-sm sm:text-base font-extrabold text-amber-900 dark:text-amber-300">
                          Rp {budgetLimitWants.toLocaleString('id-ID')}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Kartu 3: Tabungan */}
                  <div className="w-[85%] sm:w-auto shrink-0 snap-center p-4 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 rounded-2xl flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2.5 mb-1.5">
                        <span className="w-7 h-7 rounded-lg bg-emerald-200/70 dark:bg-emerald-900/60 text-[#047857] dark:text-[#34D399] inline-flex items-center justify-center shrink-0">
                          <Landmark size={15} strokeWidth={1.85} />
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-[#047857] dark:text-[#34D399] block">
                          {isEn ? `SAVINGS (${savingsPct}%)` : `TABUNGAN (${savingsPct}%)`}
                        </span>
                      </div>
                      <p className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium leading-relaxed mb-3">
                        {t('Dana Darurat, Investasi, Tabungan Impian', 'Emergency Funds, Investments, Goals')}
                      </p>
                    </div>
                    {activeTab === 'pengeluaran' ? (
                      <div className="mt-auto">
                        <div className="text-end mb-1">
                          <span className="text-sm sm:text-base font-bold text-[#047857] dark:text-[#34D399] block leading-none">
                            Rp {buckets.spendingSavings.toLocaleString('id-ID')}
                          </span>
                          <span className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium block mt-1">
                            {isEn ? 'Min Target' : 'Target Minimum'}: Rp {budgetLimitSavings.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div className="w-full bg-[#CBD5E1] dark:bg-slate-700 h-2 rounded-full overflow-hidden mb-1.5 mt-2">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(percentSavingsUsed, 100)}%`,
                              backgroundColor: darkMode ? savingsStatus.darkColor : savingsStatus.color,
                            }}
                          />
                        </div>
                        <div className="flex justify-between text-xs font-bold">
                          <span className="text-[#334155] dark:text-[#CBD5E1]">
                            {isEn ? 'Reached' : 'Tercapai'}
                          </span>
                          <span className={savingsStatus.textClass}>{percentSavingsUsed.toFixed(0)}%</span>
                        </div>
                      </div>
                    ) : (
                      <div className="p-2 bg-white dark:bg-slate-800 rounded-xl text-center mt-auto border border-[#CBD5E1] dark:border-slate-700">
                        <span className="text-xs text-[#334155] dark:text-[#CBD5E1] font-semibold block">
                          {isEn ? 'Target Allocation' : 'Target Alokasi'}
                        </span>
                        <span className="text-sm sm:text-base font-extrabold text-[#047857] dark:text-[#34D399]">
                          Rp {budgetLimitSavings.toLocaleString('id-ID')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
