import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { toast } from 'react-hot-toast';
import {
  Calculator,
  Plus,
  Trash2,
  Sparkles,
  Loader2,
  Coins,
  PiggyBank,
  Smile,
  ShieldCheck,
  CalendarClock,
  CheckCircle2,
  Wand2,
  ArrowRight,
  Home,
} from 'lucide-react';
import {
  fetchBudgetPlan,
  fetchBudgetPlanCustom,
  fetchGoals,
  saveBudgetPlanDB,
  saveBudgetPlanCustom,
  syncGoals,
  requestAiBudgetSimulation,
} from '../utils/api';
import { useThemeLanguage } from '../context/ThemeLanguageContext';
import { MonthlyResetSettings } from '../utils/monthlyCycle';
import {
  buildLocalSimulation,
  clampBudgetRatios,
  computeSpendingBuckets,
  getBudgetBarStatus,
  getCurrentCycleTransactions,
  getRemainingDaysInCycle,
  loadLocalActiveBudget,
  saveLocalActiveBudget,
} from '../utils/budgetHelpers';

interface WishlistItem {
  id: string;
  name: string;
  price: string;
}

interface SmartBudgetProps {
  onNavigate?: (page: string) => void;
  transactions?: any[];
  monthlyResetSettings?: MonthlyResetSettings | null;
}

interface SimulationResult {
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  rationale: string;
  estimatedMonths: number | null;
  targetName?: string;
  source: 'gemini' | 'local';
}

const formatInput = (val: string) => {
  const raw = String(val || '').replace(/\D/g, '');
  if (!raw) return '';
  return Number(raw).toLocaleString('id-ID');
};

const formatIDR = (amount: number) =>
  `Rp ${Math.max(0, Math.round(amount || 0)).toLocaleString('id-ID')}`;

const formatSignedIDR = (amount: number) => {
  const rounded = Math.round(amount || 0);
  if (rounded < 0) return `-Rp ${Math.abs(rounded).toLocaleString('id-ID')}`;
  return `Rp ${rounded.toLocaleString('id-ID')}`;
};

export default function SmartBudget({
  onNavigate,
  transactions = [],
  monthlyResetSettings,
}: SmartBudgetProps) {
  const { language, theme } = useThemeLanguage();
  const darkMode = theme === 'dark';
  const isEn = language === 'en';

  const [activeTab, setActiveTab] = useState<'formula_50_30_20' | 'custom_budget'>('formula_50_30_20');
  const [pendapatan, setPendapatan] = useState('');
  const [activeRatios, setActiveRatios] = useState({ needsPct: 50, wantsPct: 30, savingsPct: 20 });
  const [activeMode, setActiveMode] = useState<'formula_50_30_20' | 'custom_budget'>('formula_50_30_20');
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);

  // Custom AI Simulation states
  const [simNeedsPct, setSimNeedsPct] = useState(50);
  const [simWantsPct, setSimWantsPct] = useState(30);
  const [simSavingsPct, setSimSavingsPct] = useState(20);
  const [selectedPreset, setSelectedPreset] = useState<'hemat' | 'target' | 'seimbang' | 'custom'>('seimbang');
  const [customCondition, setCustomCondition] = useState('');
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationResult, setSimulationResult] = useState<SimulationResult | null>(null);

  const [isSavingActive, setIsSavingActive] = useState(false);
  const [isApplyingCustom, setIsApplyingCustom] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  // Current month/cycle transactions & buckets
  const cycleTransactions = useMemo(
    () => getCurrentCycleTransactions(transactions, monthlyResetSettings),
    [transactions, monthlyResetSettings]
  );

  const buckets = useMemo(
    () => computeSpendingBuckets(cycleTransactions),
    [cycleTransactions]
  );

  const remainingDays = useMemo(
    () => getRemainingDaysInCycle(monthlyResetSettings),
    [monthlyResetSettings]
  );

  // Top spending categories for AI simulation context
  const topCategories = useMemo(() => {
    const map: Record<string, number> = {};
    cycleTransactions.forEach((tx: any) => {
      if (!tx) return;
      const jenis = String(tx.jenis || tx.type || '').toLowerCase();
      if (jenis !== 'pengeluaran' && jenis !== 'expense') return;
      const cat = String(tx.kategori || tx.category || 'Lainnya');
      const val = typeof tx.nominal === 'number' ? tx.nominal : Number(String(tx.nominal || '').replace(/\D/g, '')) || 0;
      if (val > 0) map[cat] = (map[cat] || 0) + val;
    });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
  }, [cycleTransactions]);

  // Load saved budget + goals on mount
  useEffect(() => {
    const localBudget = loadLocalActiveBudget();
    if (localBudget) {
      if (localBudget.pendapatan > 0) {
        setPendapatan(localBudget.pendapatan.toLocaleString('id-ID'));
      }
      setActiveRatios({
        needsPct: localBudget.needsPct,
        wantsPct: localBudget.wantsPct,
        savingsPct: localBudget.savingsPct,
      });
      setSimNeedsPct(localBudget.needsPct);
      setSimWantsPct(localBudget.wantsPct);
      setSimSavingsPct(localBudget.savingsPct);
      setActiveMode(localBudget.activeMode);
    }

    const userEmail = localStorage.getItem('userEmail') || '';
    if (!userEmail) {
      setIsLoaded(true);
      return;
    }

    Promise.all([
      fetchBudgetPlan(userEmail),
      fetchBudgetPlanCustom(userEmail),
      fetchGoals(userEmail),
    ])
      .then(([formulaPlan, customPlan, loadedGoals]) => {
        if (Array.isArray(loadedGoals)) {
          setWishlist(
            loadedGoals.map((g: any) => ({
              id: String(g.id || Date.now() + Math.random()),
              name: String(g.nama || g.name || ''),
              price: formatInput(String(g.harga ?? g.price ?? '')),
            }))
          );
        }

        const loadedIncome =
          Number(String(formulaPlan?.pendapatan || '0').replace(/\D/g, '')) ||
          Number(String(customPlan?.income || '0').replace(/\D/g, '')) ||
          0;

        if (loadedIncome > 0) {
          setPendapatan(loadedIncome.toLocaleString('id-ID'));
        }

        const nPct = Number(formulaPlan?.needsPct) || 50;
        const wPct = Number(formulaPlan?.wantsPct) || 30;
        const sPct = Number(formulaPlan?.savingsPct) || Math.max(0, 100 - nPct - wPct);
        const clamped = clampBudgetRatios(nPct, wPct, sPct);

        if (formulaPlan) {
          setActiveRatios(clamped);
          setSimNeedsPct(clamped.needsPct);
          setSimWantsPct(clamped.wantsPct);
          setSimSavingsPct(clamped.savingsPct);
          const mode = formulaPlan.activeMode === 'custom_budget' ? 'custom_budget' : 'formula_50_30_20';
          setActiveMode(mode);
          saveLocalActiveBudget({
            pendapatan: loadedIncome,
            needsPct: clamped.needsPct,
            wantsPct: clamped.wantsPct,
            savingsPct: clamped.savingsPct,
            limitNeeds: Math.round((loadedIncome * clamped.needsPct) / 100),
            limitWants: Math.round((loadedIncome * clamped.wantsPct) / 100),
            limitSavings: Math.round((loadedIncome * clamped.savingsPct) / 100),
            activeMode: mode,
          });
        }
      })
      .catch((err) => console.warn('Failed to load Smart Budget data:', err))
      .finally(() => setIsLoaded(true));
  }, []);

  const incomeInputNum = Number(String(pendapatan || '').replace(/\D/g, '')) || 0;
  const effectiveIncome = incomeInputNum > 0 ? incomeInputNum : buckets.totalIncome;

  // Live limits using active ratio (default 50/30/20 on Tab 1 when no custom is active, or current active ratio)
  const displayNeedsPct = activeMode === 'custom_budget' ? activeRatios.needsPct : 50;
  const displayWantsPct = activeMode === 'custom_budget' ? activeRatios.wantsPct : 30;
  const displaySavingsPct = activeMode === 'custom_budget' ? activeRatios.savingsPct : 20;

  const limitNeeds = Math.round((effectiveIncome * displayNeedsPct) / 100);
  const limitWants = Math.round((effectiveIncome * displayWantsPct) / 100);
  const limitSavings = Math.round((effectiveIncome * displaySavingsPct) / 100);

  const remainingWants = limitWants - buckets.spendingWants;
  const safeDailyWants = Math.max(0, Math.floor(Math.max(0, remainingWants) / remainingDays));

  const primaryWishlistItem = useMemo(
    () => wishlist.find((i) => i.name.trim() && Number(i.price.replace(/\D/g, '')) > 0) || null,
    [wishlist]
  );

  // Use actual monthly income button
  const handleUseCurrentIncome = () => {
    if (buckets.totalIncome <= 0) {
      toast.error(
        isEn
          ? 'No income recorded this month/cycle yet.'
          : 'Belum ada pemasukan tercatat pada bulan/siklus ini.'
      );
      return;
    }
    setPendapatan(buckets.totalIncome.toLocaleString('id-ID'));
    toast.success(
      isEn
        ? `Filled with actual income: ${formatIDR(buckets.totalIncome)}`
        : `Terisi otomatis dari pemasukan aktual: ${formatIDR(buckets.totalIncome)}`
    );
  };

  // Wishlist handlers
  const addWishlistItem = () => {
    setWishlist((prev) => [...prev, { id: Date.now().toString(), name: '', price: '' }]);
  };

  const removeWishlistItem = (id: string) => {
    setWishlist((prev) => prev.filter((item) => item.id !== id));
  };

  const handleWishlistChange = (id: string, field: 'name' | 'price', value: string) => {
    const processed =
      field === 'name'
        ? value.length > 0
          ? value.charAt(0).toUpperCase() + value.slice(1)
          : ''
        : formatInput(value);
    setWishlist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: processed } : item))
    );
  };

  // Save Tab 1 (50/30/20 or reset back to 50/30/20)
  const handleSaveFormulaBudget = async (resetTo503020 = false) => {
    if (effectiveIncome <= 0) {
      toast.error(isEn ? 'Please enter your monthly income first.' : 'Masukkan nominal pendapatan bulanan terlebih dahulu.');
      return;
    }
    const targetRatios = resetTo503020
      ? { needsPct: 50, wantsPct: 30, savingsPct: 20 }
      : { needsPct: displayNeedsPct, wantsPct: displayWantsPct, savingsPct: displaySavingsPct };
    const targetMode = resetTo503020 ? 'formula_50_30_20' : activeMode;

    setIsSavingActive(true);
    try {
      const userEmail = localStorage.getItem('userEmail') || '';
      if (userEmail) {
        const saved = await saveBudgetPlanDB(effectiveIncome, userEmail, {
          ...targetRatios,
          activeMode: targetMode,
        });
        if (!saved) throw new Error('Gagal menyimpan anggaran');
        await syncGoals(
          userEmail,
          wishlist
            .filter((i) => i.name.trim() && Number(i.price.replace(/\D/g, '')) > 0)
            .map((i) => ({
              id: i.id,
              name: i.name.trim(),
              nama: i.name.trim(),
              price: Number(i.price.replace(/\D/g, '')),
              harga: Number(i.price.replace(/\D/g, '')),
            }))
        );
      } else {
        saveLocalActiveBudget({
          pendapatan: effectiveIncome,
          ...targetRatios,
          limitNeeds: Math.round((effectiveIncome * targetRatios.needsPct) / 100),
          limitWants: Math.round((effectiveIncome * targetRatios.wantsPct) / 100),
          limitSavings: Math.round((effectiveIncome * targetRatios.savingsPct) / 100),
          activeMode: targetMode,
        });
        window.dispatchEvent(new Event('budgetsUpdated'));
      }

      setPendapatan(effectiveIncome.toLocaleString('id-ID'));
      setActiveRatios(targetRatios);
      setActiveMode(targetMode);
      toast.success(
        resetTo503020
          ? (isEn ? 'Reset to 50/30/20 rule and synced with Analysis!' : 'Kembali ke aturan 50/30/20 & disinkronkan ke Analisa!')
          : (isEn ? 'Active budget saved & synced with Analysis!' : 'Anggaran aktif berhasil disimpan & disinkronkan ke Analisa!')
      );
    } catch (err) {
      console.warn('Save budget error:', err);
      toast.error(isEn ? 'Failed to save budget.' : 'Anggaran gagal disimpan. Coba lagi.');
    } finally {
      setIsSavingActive(false);
    }
  };

  // Interactive sliders keeping total = 100%
  const handleSliderChange = (field: 'needs' | 'wants' | 'savings', rawVal: number) => {
    const val = Math.round(rawVal);
    setSelectedPreset('custom');

    if (field === 'needs') {
      const nextNeeds = Math.max(10, Math.min(85, val));
      const rem = 100 - nextNeeds;
      const prevSum = simWantsPct + simSavingsPct || 1;
      let nextWants = Math.max(5, Math.min(rem - 5, Math.round((simWantsPct / prevSum) * rem)));
      let nextSavings = rem - nextWants;
      if (nextSavings < 5) {
        nextSavings = 5;
        nextWants = rem - 5;
      }
      setSimNeedsPct(nextNeeds);
      setSimWantsPct(nextWants);
      setSimSavingsPct(nextSavings);
    } else if (field === 'wants') {
      const nextWants = Math.max(5, Math.min(75, val));
      const maxWants = 100 - simNeedsPct - 5;
      if (nextWants <= maxWants) {
        setSimWantsPct(nextWants);
        setSimSavingsPct(100 - simNeedsPct - nextWants);
      } else {
        const overflow = nextWants - maxWants;
        const nextNeeds = Math.max(10, simNeedsPct - overflow);
        setSimNeedsPct(nextNeeds);
        setSimWantsPct(nextWants);
        setSimSavingsPct(100 - nextNeeds - nextWants);
      }
    } else {
      const nextSavings = Math.max(5, Math.min(80, val));
      const maxSavings = 100 - simNeedsPct - 5;
      if (nextSavings <= maxSavings) {
        setSimSavingsPct(nextSavings);
        setSimWantsPct(100 - simNeedsPct - nextSavings);
      } else {
        const overflow = nextSavings - maxSavings;
        const nextNeeds = Math.max(10, simNeedsPct - overflow);
        setSimNeedsPct(nextNeeds);
        setSimSavingsPct(nextSavings);
        setSimWantsPct(100 - nextNeeds - nextSavings);
      }
    }
  };

  const applyPreset = (preset: 'hemat' | 'target' | 'seimbang') => {
    setSelectedPreset(preset);
    if (preset === 'hemat') {
      setSimNeedsPct(40);
      setSimWantsPct(15);
      setSimSavingsPct(45);
    } else if (preset === 'target') {
      setSimNeedsPct(45);
      setSimWantsPct(15);
      setSimSavingsPct(40);
    } else {
      setSimNeedsPct(50);
      setSimWantsPct(30);
      setSimSavingsPct(20);
    }
    const targetPrice = primaryWishlistItem ? Number(primaryWishlistItem.price.replace(/\D/g, '')) : 0;
    const localSim = buildLocalSimulation({
      income: effectiveIncome,
      scenario: preset,
      customNote: customCondition,
      spendingNeeds: buckets.spendingNeeds,
      spendingWants: buckets.spendingWants,
      targetName: primaryWishlistItem?.name,
      targetPrice,
      language: isEn ? 'en' : 'id',
    });
    setSimulationResult(localSim);
  };

  // Run AI Simulation (Gemini with smart local fallback)
  const handleRunAiSimulation = async () => {
    if (effectiveIncome <= 0) {
      toast.error(
        isEn
          ? 'Enter your income first (or record income transactions).'
          : 'Masukkan nominal pendapatan dulu (atau catat transaksi pemasukan).'
      );
      return;
    }

    const targetPrice = primaryWishlistItem ? Number(primaryWishlistItem.price.replace(/\D/g, '')) : 0;
    setIsSimulating(true);
    try {
      const result = await requestAiBudgetSimulation({
        income: effectiveIncome,
        scenario: selectedPreset,
        customNote: customCondition.trim(),
        spendingNeeds: buckets.spendingNeeds,
        spendingWants: buckets.spendingWants,
        spendingSavings: buckets.spendingSavings,
        topCategories,
        targetName: primaryWishlistItem?.name || '',
        targetPrice,
        language: isEn ? 'en' : 'id',
      });
      const clamped = clampBudgetRatios(result.needsPct, result.wantsPct, result.savingsPct);
      setSimNeedsPct(clamped.needsPct);
      setSimWantsPct(clamped.wantsPct);
      setSimSavingsPct(clamped.savingsPct);
      setSimulationResult({
        ...clamped,
        rationale: result.rationale,
        estimatedMonths: result.estimatedMonths ?? null,
        targetName: result.targetName || primaryWishlistItem?.name || '',
        source: result.source === 'gemini' ? 'gemini' : 'local',
      });
      toast.success(
        isEn ? 'AI scenario simulation ready!' : 'Simulasi skenario AI berhasil dihitung!'
      );
    } catch (err) {
      console.warn('Simulation API fallback:', err);
      const fallback = buildLocalSimulation({
        income: effectiveIncome,
        scenario: selectedPreset,
        customNote: customCondition.trim(),
        spendingNeeds: buckets.spendingNeeds,
        spendingWants: buckets.spendingWants,
        targetName: primaryWishlistItem?.name,
        targetPrice,
        language: isEn ? 'en' : 'id',
      });
      setSimNeedsPct(fallback.needsPct);
      setSimWantsPct(fallback.wantsPct);
      setSimSavingsPct(fallback.savingsPct);
      setSimulationResult(fallback);
      toast.success(isEn ? 'Smart local simulation ready!' : 'Simulasi cerdas lokal siap diterapkan!');
    } finally {
      setIsSimulating(false);
    }
  };

  // Apply custom ratios to active global budget so Analysis page reflects them immediately
  const handleApplyCustomBudget = async () => {
    if (effectiveIncome <= 0) {
      toast.error(isEn ? 'Enter monthly income first.' : 'Masukkan nominal pendapatan terlebih dahulu.');
      return;
    }
    const clamped = clampBudgetRatios(simNeedsPct, simWantsPct, simSavingsPct);
    const limitNeedsCustom = Math.round((effectiveIncome * clamped.needsPct) / 100);
    const limitWantsCustom = Math.round((effectiveIncome * clamped.wantsPct) / 100);
    const limitSavingsCustom = Math.round((effectiveIncome * clamped.savingsPct) / 100);

    setIsApplyingCustom(true);
    try {
      const userEmail = localStorage.getItem('userEmail') || '';
      if (userEmail) {
        await saveBudgetPlanDB(effectiveIncome, userEmail, {
          ...clamped,
          activeMode: 'custom_budget',
        });
        await saveBudgetPlanCustom(userEmail, {
          income: String(effectiveIncome),
          expenses: String(limitNeedsCustom),
          emergencyTarget: '6',
          savingsTarget: String(clamped.savingsPct),
        });
      } else {
        saveLocalActiveBudget({
          pendapatan: effectiveIncome,
          ...clamped,
          limitNeeds: limitNeedsCustom,
          limitWants: limitWantsCustom,
          limitSavings: limitSavingsCustom,
          activeMode: 'custom_budget',
        });
        window.dispatchEvent(new Event('budgetsUpdated'));
      }

      setPendapatan(effectiveIncome.toLocaleString('id-ID'));
      setActiveRatios(clamped);
      setActiveMode('custom_budget');
      toast.success(
        isEn
          ? `Applied ${clamped.needsPct}/${clamped.wantsPct}/${clamped.savingsPct} to active budget & Analysis!`
          : `Rasio ${clamped.needsPct}/${clamped.wantsPct}/${clamped.savingsPct} diterapkan ke Anggaran Aktif & Analisa!`
      );
    } catch (err) {
      console.warn('Apply custom budget error:', err);
      toast.error(isEn ? 'Failed to apply custom budget.' : 'Gagal menerapkan anggaran kustom.');
    } finally {
      setIsApplyingCustom(false);
    }
  };

  const trackerItems = [
    {
      key: 'needs',
      title: isEn ? `Needs (${displayNeedsPct}%)` : `Kebutuhan Pokok (${displayNeedsPct}%)`,
      desc: isEn ? 'Rent, bills, groceries, essential transport' : 'Kos, tagihan, sembako, transportasi wajib',
      spent: buckets.spendingNeeds,
      limit: limitNeeds,
      icon: Home,
      isSavings: false,
      cardClass: 'bg-slate-50 dark:bg-[#0F172A] border-[#CBD5E1] dark:border-slate-700',
      iconClass: 'bg-[#112F58]/10 dark:bg-sky-500/20 text-[#112F58] dark:text-sky-300',
    },
    {
      key: 'wants',
      title: isEn ? `Wants (${displayWantsPct}%)` : `Keinginan & Lifestyle (${displayWantsPct}%)`,
      desc: isEn ? 'Coffee, entertainment, shopping, hobbies' : 'Jajan kopi, hiburan, belanja, gaya hidup',
      spent: buckets.spendingWants,
      limit: limitWants,
      icon: Smile,
      isSavings: false,
      cardClass: 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-300/80 dark:border-amber-800/80',
      iconClass: 'bg-amber-200/70 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300',
    },
    {
      key: 'savings',
      title: isEn ? `Savings (${displaySavingsPct}%)` : `Tabungan & Masa Depan (${displaySavingsPct}%)`,
      desc: isEn ? 'Emergency fund, investments, dream targets' : 'Dana darurat, investasi, target impian',
      spent: buckets.spendingSavings,
      limit: limitSavings,
      icon: PiggyBank,
      isSavings: true,
      cardClass: 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-300/80 dark:border-emerald-800/80',
      iconClass: 'bg-emerald-200/70 dark:bg-emerald-900/60 text-[#047857] dark:text-[#34D399]',
    },
  ];

  const simNeedsNominal = Math.round((effectiveIncome * simNeedsPct) / 100);
  const simWantsNominal = Math.round((effectiveIncome * simWantsPct) / 100);
  const simSavingsNominal = Math.round((effectiveIncome * simSavingsPct) / 100);

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 py-4 pb-28 overflow-x-hidden">
      {/* Header */}
      <header className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-3 mb-1.5">
            <div className="bg-[#112F58] text-white p-2.5 rounded-xl shadow-sm shrink-0">
              <Calculator size={22} />
            </div>
            <div>
              <h1 className="font-extrabold text-[#0A192F] dark:text-white text-2xl md:text-3xl leading-tight mb-0">
                {isEn ? 'Smart Budget' : 'Smart Budget'}
              </h1>
              <p className="text-[#334155] dark:text-[#CBD5E1] font-medium text-xs sm:text-sm mb-0">
                {isEn
                  ? 'Live cycle budget tracking, safe daily allowance, and AI custom simulation.'
                  : 'Pelacakan budget real-time, jatah aman harian, dan simulasi AI kustom.'}
              </p>
            </div>
          </div>
        </div>

        {/* Active Ratio Badge */}
        <div className="inline-flex items-center gap-2 self-start sm:self-center px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 shadow-sm">
          <ShieldCheck size={16} className="text-[#112F58] dark:text-[#B9AB8C] shrink-0" />
          <span className="text-xs font-bold text-[#334155] dark:text-[#CBD5E1]">
            {isEn ? 'Active:' : 'Rasio Aktif:'}
          </span>
          <span className="text-xs font-extrabold px-2 py-0.5 rounded-md bg-[#B9AB8C]/35 text-[#0A192F] dark:bg-[#B9AB8C]/25 dark:text-[#F5EEDB]">
            {displayNeedsPct}/{displayWantsPct}/{displaySavingsPct}
          </span>
        </div>
      </header>

      {/* Tabs Selector (always visible) */}
      <div className="inline-flex p-1.5 bg-white dark:bg-slate-800 rounded-2xl mb-5 w-full sm:w-auto sm:min-w-[360px] border border-[#CBD5E1] dark:border-slate-700 shadow-sm gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('formula_50_30_20')}
          className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 border-0 cursor-pointer whitespace-nowrap ${
            activeTab === 'formula_50_30_20'
              ? 'bg-[#112F58] text-white shadow-sm'
              : 'bg-transparent text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white'
          }`}
        >
          <Coins size={16} />
          <span>{isEn ? '50/30/20 Rule' : 'Aturan 50/30/20'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('custom_budget')}
          className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 border-0 cursor-pointer whitespace-nowrap ${
            activeTab === 'custom_budget'
              ? 'bg-[#112F58] text-white shadow-sm'
              : 'bg-transparent text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white'
          }`}
        >
          <Sparkles size={16} />
          <span>{isEn ? 'Custom AI Simulation' : 'Simulasi AI Custom'}</span>
        </button>
      </div>

      {!isLoaded && (
        <div className="text-xs text-[#334155] dark:text-[#CBD5E1] mb-3 font-medium">
          {isEn ? 'Syncing active budget...' : 'Menyelaraskan anggaran aktif...'}
        </div>
      )}

      {activeTab === 'formula_50_30_20' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Income Input + Safe Daily Allowance + Target Impian */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* Income Card */}
            <div className="bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-2xl p-4 sm:p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <h2 className="font-extrabold text-[#0A192F] dark:text-white text-lg mb-0.5">
                    {isEn ? 'Monthly Income Base' : 'Pendapatan Bulanan'}
                  </h2>
                  <p className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium mb-0">
                    {isEn
                      ? 'Basis for your live spending limits and daily allowance.'
                      : 'Dasar hitung batas anggaran & jatah aman harianmu.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-bold text-[#0A192F] dark:text-white mb-0">
                  {isEn ? 'Income / Salary (Rp)' : 'Pendapatan / Gaji Bulanan (Rp)'}
                </label>
                <button
                  type="button"
                  onClick={handleUseCurrentIncome}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#112F58]/10 hover:bg-[#112F58]/20 text-[#112F58] dark:bg-[#B9AB8C]/20 dark:hover:bg-[#B9AB8C]/30 dark:text-[#F5EEDB] border border-[#112F58]/20 dark:border-[#B9AB8C]/40 cursor-pointer transition-colors whitespace-nowrap"
                >
                  {isEn ? 'Use This Month Income' : 'Gunakan Pemasukan Bulan Ini'}
                </button>
              </div>

              <div className="flex items-center border border-[#CBD5E1] dark:border-slate-600 rounded-xl overflow-hidden bg-slate-50 dark:bg-[#0F172A] focus-within:border-[#112F58] dark:focus-within:border-[#B9AB8C]">
                <span className="px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800 border-r border-[#CBD5E1] dark:border-slate-600 font-bold text-[#0A192F] dark:text-white whitespace-nowrap shrink-0 text-sm">
                  Rp
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  className="w-full py-2.5 px-3 bg-transparent text-[#0A192F] dark:text-white font-bold text-base focus:outline-none border-0 placeholder-[#64748B]"
                  placeholder={isEn ? 'e.g. 10,000,000' : 'Contoh: 10.000.000'}
                  value={pendapatan}
                  onChange={(e) => setPendapatan(formatInput(e.target.value))}
                />
              </div>

              {buckets.totalIncome > 0 && (
                <p className="text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1] mt-2 mb-0">
                  {isEn ? 'Actual income this cycle:' : 'Pemasukan aktual siklus ini:'}{' '}
                  <span className="font-bold text-[#047857] dark:text-[#34D399]">
                    {formatIDR(buckets.totalIncome)}
                  </span>
                </p>
              )}

              <div className="flex flex-wrap gap-2 mt-4">
                <button
                  type="button"
                  disabled={isSavingActive}
                  onClick={() => handleSaveFormulaBudget(false)}
                  className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-xs sm:text-sm border-0 cursor-pointer shadow-sm transition-colors disabled:opacity-60"
                >
                  {isSavingActive
                    ? (isEn ? 'Saving...' : 'Menyimpan...')
                    : (isEn ? 'Save Active Budget' : 'Simpan Anggaran Aktif')}
                </button>
                {activeMode === 'custom_budget' && (
                  <button
                    type="button"
                    disabled={isSavingActive}
                    onClick={() => handleSaveFormulaBudget(true)}
                    className="py-2.5 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700 font-bold text-xs cursor-pointer transition-colors"
                  >
                    {isEn ? 'Reset 50/30/20' : 'Reset 50/30/20'}
                  </button>
                )}
              </div>
            </div>

            {/* Safe Daily Allowance Card */}
            <div className="rounded-2xl p-4 sm:p-5 bg-[#112F58] text-white shadow-md border border-[#112F58] relative overflow-hidden">
              <div
                className="pointer-events-none absolute -top-10 -right-10 w-32 h-32 rounded-full opacity-20"
                style={{ background: 'radial-gradient(circle, #B9AB8C 0%, transparent 70%)' }}
              />
              <div className="flex items-center justify-between gap-2 mb-2 relative">
                <div className="flex items-center gap-2">
                  <CalendarClock size={18} className="text-[#B9AB8C] shrink-0" />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#E2E8F0]">
                    {isEn ? 'Safe Allowance Today' : 'Jatah Aman Hari Ini'}
                  </span>
                </div>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/15 text-[#F5EEDB] whitespace-nowrap">
                  {remainingDays} {isEn ? 'days left' : 'hari tersisa'}
                </span>
              </div>

              <div className="text-3xl font-black tracking-tight text-white mb-1 relative">
                {effectiveIncome > 0 ? formatIDR(safeDailyWants) : 'Rp 0'}
                <span className="text-sm font-semibold text-[#CBD5E1] ml-1.5">
                  /{isEn ? 'day' : 'hari'}
                </span>
              </div>

              <p className="text-xs text-[#CBD5E1] mb-0 leading-relaxed relative">
                {effectiveIncome <= 0
                  ? (isEn
                      ? 'Set your monthly income to see your daily safe Wants budget.'
                      : 'Isi pendapatan bulanan untuk melihat jatah aman jajan harianmu.')
                  : remainingWants < 0
                    ? (isEn
                        ? `Wants budget exceeded by ${formatIDR(Math.abs(remainingWants))}. Pause discretionary spending.`
                        : `Budget Keinginan terlampaui ${formatIDR(Math.abs(remainingWants))}. Tahan pengeluaran hiburan sementara.`)
                    : (isEn
                        ? `Remaining Wants budget ${formatIDR(remainingWants)} ÷ ${remainingDays} day(s).`
                        : `Sisa Budget Keinginan ${formatIDR(remainingWants)} ÷ ${remainingDays} hari di siklus ini.`)}
              </p>
            </div>

            {/* Target Impian Card */}
            <div className="bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="font-extrabold text-[#0A192F] dark:text-white text-base sm:text-lg mb-0.5">
                    {isEn ? 'Dream Targets' : 'Target Impian'}
                  </h2>
                  <p className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium mb-0">
                    {isEn
                      ? `Estimate based on ${displaySavingsPct}% savings (${formatIDR(limitSavings)}/mo).`
                      : `Estimasi dari alokasi tabungan ${displaySavingsPct}% (${formatIDR(limitSavings)}/bln).`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addWishlistItem}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#112F58] dark:border-[#B9AB8C] text-[#112F58] dark:text-[#B9AB8C] font-bold text-xs inline-flex items-center gap-1 hover:bg-[#112F58] hover:text-white dark:hover:bg-[#B9AB8C] dark:hover:text-[#0A192F] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus size={14} />
                  <span>{isEn ? 'Add' : 'Tambah'}</span>
                </button>
              </div>

              <div className="flex flex-col gap-2.5 max-h-[240px] overflow-y-auto pr-1">
                {wishlist.length === 0 ? (
                  <div className="text-center py-4 px-3 bg-slate-50 dark:bg-[#0F172A] rounded-xl border border-dashed border-[#CBD5E1] dark:border-slate-600">
                    <p className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium mb-0">
                      {isEn
                        ? 'No dream targets yet. Click + Add above.'
                        : 'Belum ada target impian. Klik + Tambah di atas.'}
                    </p>
                  </div>
                ) : (
                  wishlist.map((item) => {
                    const priceNum = Number(String(item.price || '').replace(/\D/g, '')) || 0;
                    const estMonths = limitSavings > 0 && priceNum > 0 ? Math.ceil(priceNum / limitSavings) : 0;
                    return (
                      <div
                        key={item.id}
                        className="p-3 bg-slate-50 dark:bg-[#0F172A] rounded-xl border border-[#CBD5E1] dark:border-slate-600 flex flex-col gap-2"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            className="flex-1 min-w-0 border-0 bg-transparent text-[#0A192F] dark:text-white font-bold text-sm focus:outline-none placeholder-[#64748B]"
                            placeholder={isEn ? 'Target name...' : 'Nama target (misal: Laptop Baru)...'}
                            value={item.name}
                            onChange={(e) => handleWishlistChange(item.id, 'name', e.target.value)}
                          />
                          <button
                            type="button"
                            aria-label={isEn ? 'Delete target' : 'Hapus target'}
                            onClick={() => removeWishlistItem(item.id)}
                            className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 border-0 bg-transparent cursor-pointer shrink-0 transition-colors"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200 dark:border-slate-700/70">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className="text-xs font-bold text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap shrink-0">
                              Rp
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              className="w-full min-w-0 border-0 bg-transparent text-[#0A192F] dark:text-white font-extrabold text-sm focus:outline-none placeholder-[#64748B]"
                              placeholder="12.000.000"
                              value={item.price}
                              onChange={(e) => handleWishlistChange(item.id, 'price', e.target.value)}
                            />
                          </div>
                          {estMonths > 0 && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#112F58]/10 dark:bg-[#B9AB8C]/20 text-[#112F58] dark:text-[#F5EEDB] whitespace-nowrap shrink-0">
                              ~{estMonths} {isEn ? 'mo' : 'bln'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Live Budget Tracker (3 Allocation Cards) */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <div className="bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-2xl p-4 sm:p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-[#CBD5E1] dark:border-slate-700">
                <div>
                  <h2 className="font-extrabold text-[#0A192F] dark:text-white text-lg sm:text-xl mb-0.5">
                    {isEn ? 'Live Budget Tracker' : 'Pelacak Anggaran Real-Time'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-medium mb-0">
                    {isEn
                      ? `Cycle income base: ${formatIDR(effectiveIncome)} • Ratio ${displayNeedsPct}/${displayWantsPct}/${displaySavingsPct}`
                      : `Basis pendapatan: ${formatIDR(effectiveIncome)} • Rasio ${displayNeedsPct}/${displayWantsPct}/${displaySavingsPct}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('custom_budget')}
                  className="text-xs font-bold px-3 py-1.5 rounded-xl bg-[#B9AB8C]/30 hover:bg-[#B9AB8C]/45 text-[#0A192F] dark:bg-[#B9AB8C]/20 dark:text-[#F5EEDB] border-0 cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Sparkles size={14} />
                  <span>{isEn ? 'Customize Ratio' : 'Simulasi Kustom'}</span>
                </button>
              </div>

              <div className="flex flex-col gap-3.5">
                {trackerItems.map((item) => {
                  const IconComp = item.icon;
                  const pct = item.limit > 0 ? (item.spent / item.limit) * 100 : 0;
                  const barPct = Math.min(100, Math.max(0, pct));
                  const status = getBudgetBarStatus(pct, item.isSavings);
                  const remaining = item.limit - item.spent;

                  return (
                    <motion.div
                      key={item.key}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`p-4 rounded-2xl border ${item.cardClass}`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className={`p-2 rounded-xl shrink-0 ${item.iconClass}`}>
                            <IconComp size={18} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-extrabold text-[#0A192F] dark:text-white text-sm sm:text-base">
                                {item.title}
                              </span>
                              <span className={`text-[10px] font-extrabold uppercase tracking-wide ${status.textClass}`}>
                                • {isEn ? status.labelEn : status.labelId}
                              </span>
                            </div>
                            <p className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium mb-0 mt-0.5">
                              {item.desc}
                            </p>
                          </div>
                        </div>

                        <div className="sm:text-right shrink-0">
                          <div className="text-sm sm:text-base font-extrabold text-[#0A192F] dark:text-white whitespace-nowrap">
                            {formatIDR(item.spent)}{' '}
                            <span className="text-xs font-semibold text-[#64748B] dark:text-[#CBD5E1]">
                              / {formatIDR(item.limit)}
                            </span>
                          </div>
                          <div className={`text-xs font-bold mt-0.5 whitespace-nowrap ${
                            !item.isSavings && remaining < 0
                              ? 'text-[#B91C1C] dark:text-[#F87171]'
                              : 'text-[#334155] dark:text-[#CBD5E1]'
                          }`}>
                            {item.isSavings
                              ? remaining > 0
                                ? `${isEn ? 'Remaining target:' : 'Kurang target:'} ${formatIDR(remaining)}`
                                : (isEn ? 'Target achieved!' : 'Target tercapai!')
                              : remaining >= 0
                                ? `${isEn ? 'Remaining:' : 'Sisa dana:'} ${formatIDR(remaining)}`
                                : `${isEn ? 'Over by:' : 'Melebihi:'} ${formatIDR(Math.abs(remaining))}`}
                          </div>
                        </div>
                      </div>

                      <div className="w-full h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${barPct}%`,
                            backgroundColor: darkMode ? status.darkColor : status.color,
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-bold mt-1.5">
                        <span className="text-[#334155] dark:text-[#CBD5E1]">
                          {item.isSavings
                            ? (isEn ? 'Target Progress' : 'Progres Tabungan')
                            : (isEn ? 'Budget Absorption' : 'Penyerapan Anggaran')}
                        </span>
                        <span className={status.textClass}>
                          {pct.toFixed(0)}%
                        </span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>

              {/* Quick legend for bar status */}
              <div className="flex flex-wrap items-center gap-4 mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-[#334155] dark:text-[#CBD5E1]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                  {isEn ? 'Safe (< 70%)' : 'Aman (< 70%)'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-600 dark:bg-amber-400" />
                  {isEn ? 'Caution (70–99%)' : 'Waspada (70–99%)'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-600 dark:bg-red-400" />
                  {isEn ? 'Over Limit (≥ 100%)' : 'Melebihi Batas (≥ 100%)'}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: SIMULASI AI CUSTOM */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Interactive Ratio Sliders & Presets */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <div className="bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-2xl p-4 sm:p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-extrabold text-[#0A192F] dark:text-white text-lg sm:text-xl mb-0.5">
                    {isEn ? 'Interactive Ratio Sliders' : 'Slider Rasio Anggaran Interaktif'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-medium mb-0">
                    {isEn
                      ? 'Automatically stays balanced at 100% total.'
                      : 'Otomatis menjaga total persentase tetap tepat 100%.'}
                  </p>
                </div>
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-emerald-100 text-[#047857] dark:bg-emerald-950/60 dark:text-[#34D399] whitespace-nowrap">
                  Total: {simNeedsPct + simWantsPct + simSavingsPct}%
                </span>
              </div>

              {/* Scenario Presets */}
              <div className="mb-5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#334155] dark:text-[#CBD5E1] block mb-2">
                  {isEn ? 'Quick Presets' : 'Preset Skenario Cepat'}
                </span>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'hemat' as const, label: isEn ? 'Extreme Saving' : 'Mode Hemat Ekstrem', sub: '40/15/45' },
                    { id: 'target' as const, label: isEn ? 'Chase Dream Goal' : 'Kejar Target Impian', sub: '45/15/40' },
                    { id: 'seimbang' as const, label: isEn ? 'Balanced' : 'Seimbang', sub: '50/30/20' },
                  ].map((p) => {
                    const active = selectedPreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPreset(p.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                          active
                            ? 'bg-[#112F58] border-[#112F58] text-white shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-900 border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white hover:border-[#112F58] dark:hover:border-[#B9AB8C]'
                        }`}
                      >
                        <span>{p.label}</span>
                        <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                          active ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-[#334155] dark:text-[#CBD5E1]'
                        }`}>
                          {p.sub}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3 Sliders */}
              <div className="flex flex-col gap-5 mb-5">
                {/* Needs */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-700">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-sm font-extrabold text-[#0A192F] dark:text-white">
                      {isEn ? 'Needs' : 'Kebutuhan'} ({simNeedsPct}%)
                    </span>
                    <span className="text-sm font-extrabold text-[#112F58] dark:text-sky-300 whitespace-nowrap">
                      {formatIDR(simNeedsNominal)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={85}
                    value={simNeedsPct}
                    onChange={(e) => handleSliderChange('needs', Number(e.target.value))}
                    className="w-full accent-[#112F58] cursor-pointer"
                  />
                </div>

                {/* Wants */}
                <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-300/80 dark:border-amber-800/80">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-sm font-extrabold text-amber-900 dark:text-amber-300">
                      {isEn ? 'Wants' : 'Keinginan'} ({simWantsPct}%)
                    </span>
                    <span className="text-sm font-extrabold text-amber-900 dark:text-amber-300 whitespace-nowrap">
                      {formatIDR(simWantsNominal)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={75}
                    value={simWantsPct}
                    onChange={(e) => handleSliderChange('wants', Number(e.target.value))}
                    className="w-full accent-amber-600 cursor-pointer"
                  />
                </div>

                {/* Savings */}
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-300/80 dark:border-emerald-800/80">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-sm font-extrabold text-[#047857] dark:text-[#34D399]">
                      {isEn ? 'Savings' : 'Tabungan'} ({simSavingsPct}%)
                    </span>
                    <span className="text-sm font-extrabold text-[#047857] dark:text-[#34D399] whitespace-nowrap">
                      {formatIDR(simSavingsNominal)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={80}
                    value={simSavingsPct}
                    onChange={(e) => handleSliderChange('savings', Number(e.target.value))}
                    className="w-full accent-emerald-600 cursor-pointer"
                  />
                </div>
              </div>

              {/* Income Base quick editor if empty */}
              <div className="mb-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-bold text-[#0A192F] dark:text-white mb-0">
                    {isEn ? 'Simulation Income Base (Rp)' : 'Basis Pendapatan Simulasi (Rp)'}
                  </label>
                  <button
                    type="button"
                    onClick={handleUseCurrentIncome}
                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#112F58]/10 hover:bg-[#112F58]/20 text-[#112F58] dark:bg-[#B9AB8C]/20 dark:text-[#F5EEDB] border border-[#112F58]/20 dark:border-[#B9AB8C]/40 cursor-pointer"
                  >
                    {isEn ? 'Use This Month Income' : 'Gunakan Pemasukan Bulan Ini'}
                  </button>
                </div>
                <div className="flex items-center border border-[#CBD5E1] dark:border-slate-600 rounded-xl overflow-hidden bg-slate-50 dark:bg-[#0F172A]">
                  <span className="px-3 py-2 bg-slate-100 dark:bg-slate-800 border-r border-[#CBD5E1] dark:border-slate-600 font-bold text-xs text-[#0A192F] dark:text-white whitespace-nowrap shrink-0">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="w-full py-2 px-3 bg-transparent text-[#0A192F] dark:text-white font-bold text-sm focus:outline-none border-0"
                    placeholder="10.000.000"
                    value={pendapatan}
                    onChange={(e) => setPendapatan(formatInput(e.target.value))}
                  />
                </div>
              </div>

              {/* Custom Condition Prompt */}
              <div className="mb-4">
                <label className="text-xs font-bold text-[#0A192F] dark:text-white block mb-1.5">
                  {isEn ? 'Custom Condition (Optional)' : 'Kondisi Kustom (Opsional)'}
                </label>
                <input
                  type="text"
                  className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white text-sm font-medium focus:outline-none focus:border-[#112F58] dark:focus:border-[#B9AB8C]"
                  placeholder={
                    isEn
                      ? 'e.g. Saving fast for a laptop in 6 months, rent increased...'
                      : 'Misal: Mau nabung cepat beli laptop, biaya kos naik...'
                  }
                  value={customCondition}
                  onChange={(e) => {
                    setCustomCondition(e.target.value);
                    setSelectedPreset('custom');
                  }}
                />
              </div>

              <button
                type="button"
                disabled={isSimulating}
                onClick={handleRunAiSimulation}
                className="w-full py-3 rounded-xl bg-[#112F58] hover:bg-[#0c2240] text-white font-bold text-sm border-0 cursor-pointer shadow-md inline-flex items-center justify-center gap-2 transition-all disabled:opacity-60"
              >
                {isSimulating ? (
                  <>
                    <Loader2 size={17} className="animate-spin" />
                    <span>{isEn ? 'Simulating with AI...' : 'AI Sedang Mensimulasikan...'}</span>
                  </>
                ) : (
                  <>
                    <Wand2 size={17} />
                    <span>{isEn ? 'Simulate with AI' : 'Simulasikan dengan AI'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right: AI Recommendation Result & Apply Button */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col h-full">
              <div className="flex items-center justify-between gap-2 mb-3 pb-3 border-b border-[#CBD5E1] dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <Sparkles size={19} className="text-[#112F58] dark:text-[#B9AB8C]" />
                  <h3 className="font-extrabold text-[#0A192F] dark:text-white text-base sm:text-lg mb-0">
                    {isEn ? 'Simulation Preview' : 'Hasil Simulasi AI'}
                  </h3>
                </div>
                {simulationResult && (
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#B9AB8C]/35 text-[#0A192F] dark:bg-[#B9AB8C]/20 dark:text-[#F5EEDB]">
                    {simulationResult.source === 'gemini' ? 'Gemini AI' : (isEn ? 'Smart Calc' : 'Kalkulasi Cerdas')}
                  </span>
                )}
              </div>

              {/* Visual Stacked Bar */}
              <div className="mb-4">
                <div className="flex w-full h-3.5 rounded-full overflow-hidden gap-0.5 mb-2">
                  <div
                    className="h-full transition-all duration-300"
                    style={{ width: `${simNeedsPct}%`, backgroundColor: '#112F58' }}
                  />
                  <div
                    className="h-full transition-all duration-300"
                    style={{ width: `${simWantsPct}%`, backgroundColor: '#d97706' }}
                  />
                  <div
                    className="h-full transition-all duration-300"
                    style={{ width: `${simSavingsPct}%`, backgroundColor: '#059669' }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] font-bold uppercase text-[#334155] dark:text-[#CBD5E1]">
                      {isEn ? 'Needs' : 'Kebutuhan'}
                    </div>
                    <div className="text-sm font-black text-[#0A192F] dark:text-white">{simNeedsPct}%</div>
                    <div className="text-[10px] font-semibold text-[#334155] dark:text-[#CBD5E1] truncate">
                      {formatSignedIDR(simNeedsNominal)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/80">
                    <div className="text-[10px] font-bold uppercase text-amber-900 dark:text-amber-300">
                      {isEn ? 'Wants' : 'Keinginan'}
                    </div>
                    <div className="text-sm font-black text-amber-900 dark:text-amber-300">{simWantsPct}%</div>
                    <div className="text-[10px] font-semibold text-amber-900/80 dark:text-amber-300/80 truncate">
                      {formatSignedIDR(simWantsNominal)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/80">
                    <div className="text-[10px] font-bold uppercase text-[#047857] dark:text-[#34D399]">
                      {isEn ? 'Savings' : 'Tabungan'}
                    </div>
                    <div className="text-sm font-black text-[#047857] dark:text-[#34D399]">{simSavingsPct}%</div>
                    <div className="text-[10px] font-semibold text-[#047857]/80 dark:text-[#34D399]/80 truncate">
                      {formatSignedIDR(simSavingsNominal)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Rationale Box */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-700 mb-4">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#112F58] dark:text-[#B9AB8C] mb-1">
                  {isEn ? 'AI Rationale' : 'Alasan Rekomendasi'}
                </div>
                <p className="text-xs sm:text-sm text-[#0A192F] dark:text-slate-100 leading-relaxed mb-0 font-medium">
                  {simulationResult
                    ? simulationResult.rationale
                    : (isEn
                        ? 'Adjust the sliders or choose a quick preset, then click "Simulate with AI" to analyze your real transaction history.'
                        : 'Geser slider atau pilih preset cepat, lalu klik "Simulasikan dengan AI" untuk menganalisa riwayat transaksimu secara nyata.')}
                </p>
              </div>

              {/* Dream Target Estimation */}
              <div className="p-3.5 rounded-xl bg-[#B9AB8C]/15 dark:bg-[#B9AB8C]/10 border border-[#B9AB8C]/40 mb-5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0A192F] dark:text-[#F5EEDB] mb-1">
                  {isEn ? 'Dream Target Estimate' : 'Estimasi Target Impian'}
                </div>
                {primaryWishlistItem ? (() => {
                  const targetPrice = Number(primaryWishlistItem.price.replace(/\D/g, '')) || 0;
                  const est = simSavingsNominal > 0 && targetPrice > 0 ? Math.ceil(targetPrice / simSavingsNominal) : 0;
                  return (
                    <p className="text-xs sm:text-sm text-[#0A192F] dark:text-slate-100 font-medium mb-0 leading-relaxed">
                      <span className="font-extrabold">{primaryWishlistItem.name}</span> ({formatIDR(targetPrice)}):{' '}
                      {est > 0 ? (
                        <span className="font-extrabold text-[#047857] dark:text-[#34D399]">
                          ~{est} {isEn ? 'month(s)' : 'bulan'}
                        </span>
                      ) : (
                        <span>{isEn ? 'set income to calculate' : 'isi pendapatan untuk menghitung'}</span>
                      )}
                    </p>
                  );
                })() : (
                  <p className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium mb-0">
                    {isEn
                      ? 'Add a Dream Target in the 50/30/20 tab to see estimated months to achieve it.'
                      : 'Tambahkan Target Impian di tab Aturan 50/30/20 untuk melihat estimasi bulan tercapai.'}
                  </p>
                )}
              </div>

              {/* Apply to Active Budget CTA */}
              <div className="mt-auto flex flex-col gap-2">
                <button
                  type="button"
                  disabled={isApplyingCustom}
                  onClick={handleApplyCustomBudget}
                  className="w-full py-3 rounded-xl bg-[#047857] hover:bg-[#065f46] text-white font-bold text-sm border-0 cursor-pointer shadow-md inline-flex items-center justify-center gap-2 transition-all disabled:opacity-60"
                >
                  <CheckCircle2 size={17} />
                  <span>
                    {isApplyingCustom
                      ? (isEn ? 'Applying...' : 'Menerapkan...')
                      : (isEn ? 'Apply to Active Budget' : 'Terapkan ke Anggaran Aktif')}
                  </span>
                </button>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('analisa')}
                    className="w-full py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-600 text-[#112F58] dark:text-[#B9AB8C] hover:bg-slate-50 dark:hover:bg-slate-700 font-bold text-xs cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>{isEn ? 'View on Analysis Page' : 'Lihat Hasilnya di Halaman Analisa'}</span>
                    <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
