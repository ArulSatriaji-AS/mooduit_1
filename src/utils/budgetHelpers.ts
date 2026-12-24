import { MonthlyResetSettings, filterTransactionsByCycle } from './monthlyCycle';

export const NEEDS_CATEGORIES = [
  'Kebutuhan',
  'Kebutuhan Pokok',
  'Transportasi',
  'Makan & Minum',
  'Kesehatan',
  'Pendidikan',
  'Tagihan',
];

export interface ActiveBudgetConfig {
  pendapatan: number;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  limitNeeds: number;
  limitWants: number;
  limitSavings: number;
  activeMode: 'formula_50_30_20' | 'custom_budget';
}

export interface AnalysisInsightItem {
  title: string;
  detail: string;
  type: 'warning' | 'tip' | 'info';
}

export const ACTIVE_BUDGET_STORAGE_KEY = 'mooduit_active_budget_plan';

export function parseTxNominal(tx: any): number {
  if (!tx) return 0;
  if (typeof tx.nominal === 'number') return Number.isFinite(tx.nominal) ? tx.nominal : 0;
  if (typeof tx.nominal === 'string') {
    const num = Number(tx.nominal.replace(/\D/g, ''));
    return Number.isFinite(num) ? num : 0;
  }
  const fallback = Number(tx.amount ?? tx.nominal ?? 0);
  return Number.isFinite(fallback) ? fallback : 0;
}

export function isSavingsTransaction(tx: any): boolean {
  const note = String(tx?.catatan || tx?.description || '').toLowerCase();
  const cat = String(tx?.kategori || tx?.category || '').toUpperCase();
  return (
    cat === 'KANTONG' ||
    cat === 'TABUNGAN' ||
    cat === 'INVESTASI' ||
    cat === 'TARGET IMPIAN' ||
    note.includes('alokasi') ||
    note.includes('allocation') ||
    note.includes('tabungan target impian')
  );
}

export function getCurrentCycleTransactions<T extends { tanggal?: string; recorded_at?: string }>(
  transactions: T[],
  settings?: MonthlyResetSettings | null
): T[] {
  const list = Array.isArray(transactions) ? transactions : [];
  if (settings && settings.monthly_reset_enabled && settings.cycle_start_date) {
    return filterTransactionsByCycle(list, settings);
  }
  const now = new Date();
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return list.filter((tx) => {
    const rawDate = String(tx?.tanggal || '').split('T')[0];
    if (!rawDate) return false;
    return rawDate.startsWith(monthKey);
  });
}

export function getRemainingDaysInCycle(settings?: MonthlyResetSettings | null): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (settings && settings.monthly_reset_enabled && settings.monthly_reset_day) {
    const resetDay = Math.min(28, Math.max(1, Number(settings.monthly_reset_day || 1)));
    let nextReset = new Date(today.getFullYear(), today.getMonth(), resetDay);
    if (nextReset <= today) {
      nextReset = new Date(today.getFullYear(), today.getMonth() + 1, resetDay);
    }
    const diffMs = nextReset.getTime() - today.getTime();
    return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  }

  const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  return Math.max(1, lastDayOfMonth - today.getDate() + 1);
}

export function clampBudgetRatios(needs: number, wants: number, savings: number) {
  let n = Math.max(10, Math.min(85, Math.round(Number(needs) || 0)));
  let w = Math.max(5, Math.min(75, Math.round(Number(wants) || 0)));
  let s = Math.max(5, Math.min(80, Math.round(Number(savings) || 0)));
  const total = n + w + s;
  if (total !== 100) {
    s = 100 - n - w;
    if (s < 5) {
      const deficit = 5 - s;
      s = 5;
      if (w - deficit >= 5) {
        w -= deficit;
      } else {
        n = Math.max(10, n - deficit);
      }
    }
  }
  const finalTotal = n + w + s;
  if (finalTotal !== 100) {
    s += 100 - finalTotal;
  }
  return { needsPct: n, wantsPct: w, savingsPct: s };
}

export function loadLocalActiveBudget(): ActiveBudgetConfig | null {
  try {
    const raw = localStorage.getItem(ACTIVE_BUDGET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const pendapatan = Number(parsed?.pendapatan || 0);
    if (!Number.isFinite(pendapatan) || pendapatan < 0) return null;
    const { needsPct, wantsPct, savingsPct } = clampBudgetRatios(
      parsed?.needsPct ?? 50,
      parsed?.wantsPct ?? 30,
      parsed?.savingsPct ?? 20
    );
    return {
      pendapatan,
      needsPct,
      wantsPct,
      savingsPct,
      limitNeeds: Number(parsed?.limitNeeds ?? Math.round((pendapatan * needsPct) / 100)),
      limitWants: Number(parsed?.limitWants ?? Math.round((pendapatan * wantsPct) / 100)),
      limitSavings: Number(parsed?.limitSavings ?? Math.round((pendapatan * savingsPct) / 100)),
      activeMode: parsed?.activeMode === 'custom_budget' ? 'custom_budget' : 'formula_50_30_20',
    };
  } catch {
    return null;
  }
}

export function saveLocalActiveBudget(config: ActiveBudgetConfig) {
  try {
    localStorage.setItem(ACTIVE_BUDGET_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

export function computeSpendingBuckets(transactions: any[]) {
  let spendingNeeds = 0;
  let spendingWants = 0;
  let spendingSavings = 0;
  let totalExpense = 0;
  let totalIncome = 0;

  (transactions || []).forEach((tx) => {
    if (!tx) return;
    const nominal = parseTxNominal(tx);
    if (nominal <= 0) return;

    const jenis = String(tx.jenis || tx.type || '').toLowerCase();
    if (jenis === 'pemasukan' || jenis === 'income') {
      totalIncome += nominal;
      return;
    }

    if (jenis === 'pengeluaran' || jenis === 'expense') {
      totalExpense += nominal;
      if (isSavingsTransaction(tx)) {
        spendingSavings += nominal;
      } else if (NEEDS_CATEGORIES.includes(String(tx.kategori || tx.category || ''))) {
        spendingNeeds += nominal;
      } else {
        spendingWants += nominal;
      }
    }
  });

  return {
    spendingNeeds,
    spendingWants,
    spendingSavings,
    totalExpense,
    totalIncome,
  };
}

export function getBudgetBarStatus(percent: number, isSavings = false) {
  if (isSavings) {
    if (percent >= 100) return { color: '#047857', darkColor: '#34D399', textClass: 'text-[#047857] dark:text-[#34D399]', labelId: 'Tercapai', labelEn: 'Reached' };
    if (percent >= 70) return { color: '#059669', darkColor: '#34D399', textClass: 'text-[#047857] dark:text-[#34D399]', labelId: 'Hampir Tercapai', labelEn: 'Almost There' };
    return { color: '#d97706', darkColor: '#fbbf24', textClass: 'text-amber-700 dark:text-amber-300', labelId: 'Perlu Ditingkatkan', labelEn: 'Needs Boost' };
  }
  if (percent >= 100) {
    return { color: '#dc2626', darkColor: '#f87171', textClass: 'text-[#B91C1C] dark:text-[#F87171]', labelId: 'Over Budget', labelEn: 'Over Budget' };
  }
  if (percent >= 70) {
    return { color: '#d97706', darkColor: '#fbbf24', textClass: 'text-amber-700 dark:text-amber-300', labelId: 'Waspada', labelEn: 'Caution' };
  }
  return { color: '#059669', darkColor: '#34D399', textClass: 'text-[#047857] dark:text-[#34D399]', labelId: 'Aman', labelEn: 'Safe' };
}

export function buildLocalSimulation(params: {
  income: number;
  scenario: 'hemat' | 'target' | 'seimbang' | 'custom';
  customNote?: string;
  spendingNeeds: number;
  spendingWants: number;
  targetName?: string;
  targetPrice?: number;
  language: 'id' | 'en';
}) {
  const { income, scenario, customNote = '', spendingNeeds, spendingWants, targetName, targetPrice, language } = params;
  const noteLower = customNote.toLowerCase();

  let needsPct = 50;
  let wantsPct = 30;
  let savingsPct = 20;
  let rationaleId = 'Pembagian seimbang 50/30/20 menjaga stabilitas kebutuhan harian sekaligus ruang fleksibel untuk hiburan dan tabungan.';
  let rationaleEn = 'A balanced 50/30/20 split maintains daily stability while leaving room for lifestyle and consistent savings.';

  if (scenario === 'hemat') {
    needsPct = 40;
    wantsPct = 15;
    savingsPct = 45;
    rationaleId = 'Mode Hemat Ekstrem memangkas porsi Keinginan menjadi 15% agar hampir separuh pendapatan langsung diamankan ke tabungan/dana darurat.';
    rationaleEn = 'Extreme Saving Mode cuts Wants to 15% so nearly half of your income goes straight into savings and emergency funds.';
  } else if (scenario === 'target') {
    needsPct = 45;
    wantsPct = 15;
    savingsPct = 40;
    rationaleId = 'Mode Kejar Target memprioritaskan 40% tabungan bulanan untuk mempercepat pencapaian Target Impian tanpa mengorbankan kebutuhan pokok.';
    rationaleEn = 'Goal Chase Mode prioritizes 40% monthly savings to accelerate your Dream Target without sacrificing essentials.';
  } else if (scenario === 'custom') {
    const wantsHeavy = income > 0 && spendingWants / income > 0.3;
    const needsHeavy = income > 0 && spendingNeeds / income > 0.52;
    const wantsAggressiveSave =
      noteLower.includes('hemat') ||
      noteLower.includes('nabung') ||
      noteLower.includes('cepat') ||
      noteLower.includes('target') ||
      noteLower.includes('cicil') ||
      noteLower.includes('darurat') ||
      noteLower.includes('invest') ||
      noteLower.includes('save') ||
      noteLower.includes('fast');
    const needsFixedHeavy =
      noteLower.includes('kos') ||
      noteLower.includes('sewa') ||
      noteLower.includes('keluarga') ||
      noteLower.includes('anak') ||
      noteLower.includes('tagihan') ||
      noteLower.includes('rent') ||
      noteLower.includes('family') ||
      noteLower.includes('bills');

    if (wantsAggressiveSave && !needsFixedHeavy) {
      needsPct = needsHeavy ? 50 : 42;
      wantsPct = 13;
      savingsPct = 100 - needsPct - wantsPct;
      rationaleId = `Berdasarkan kondisi "${customNote || 'prioritas menabung'}", rasio diarahkan ke ${savingsPct}% tabungan dengan menekan pos Keinginan ke ${wantsPct}%${wantsHeavy ? ' karena pengeluaran gaya hidup terdeteksi cukup tinggi' : ''}.`;
      rationaleEn = `Based on "${customNote || 'saving priority'}", ratios shift to ${savingsPct}% savings by trimming Wants to ${wantsPct}%${wantsHeavy ? ' since lifestyle spending is relatively high' : ''}.`;
    } else if (needsFixedHeavy || needsHeavy) {
      const estimatedNeedPct = income > 0 ? Math.round((spendingNeeds / income) * 100) : 60;
      needsPct = Math.max(55, Math.min(65, estimatedNeedPct || 60));
      wantsPct = 15;
      savingsPct = 100 - needsPct - wantsPct;
      rationaleId = `Porsi Kebutuhan disesuaikan ke ${needsPct}% untuk menampung beban rutin${customNote ? ` (${customNote})` : ''}, sambil mempertahankan tabungan disiplin ${savingsPct}%.`;
      rationaleEn = `Needs are adjusted to ${needsPct}% to safely cover fixed obligations${customNote ? ` (${customNote})` : ''}, while keeping disciplined savings at ${savingsPct}%.`;
    } else if (wantsHeavy) {
      needsPct = 48;
      wantsPct = 20;
      savingsPct = 32;
      rationaleId = `Riwayat transaksimu menunjukkan pos Keinginan cukup tinggi (${income > 0 ? Math.round((spendingWants / income) * 100) : 0}% dari pemasukan). Menekan Keinginan ke 20% dapat menambah laju tabunganmu hingga 32%.`;
      rationaleEn = `Your transaction history shows elevated Wants spending (${income > 0 ? Math.round((spendingWants / income) * 100) : 0}% of income). Trimming Wants to 20% lifts savings to 32%.`;
    } else {
      needsPct = 45;
      wantsPct = 25;
      savingsPct = 30;
      rationaleId = `Alokasi 45/25/30 memberi keseimbangan realistis dari pola transaksimu saat ini sambil menaikkan rasio tabungan menjadi 30%.`;
      rationaleEn = `A 45/25/30 split balances your current spending pattern realistically while lifting your savings rate to 30%.`;
    }
  }

  const clamped = clampBudgetRatios(needsPct, wantsPct, savingsPct);
  const monthlySavings = income > 0 ? Math.round((income * clamped.savingsPct) / 100) : 0;
  const estimatedMonths =
    monthlySavings > 0 && targetPrice && targetPrice > 0
      ? Math.ceil(targetPrice / monthlySavings)
      : null;

  return {
    needsPct: clamped.needsPct,
    wantsPct: clamped.wantsPct,
    savingsPct: clamped.savingsPct,
    rationale: language === 'en' ? rationaleEn : rationaleId,
    estimatedMonths,
    targetName: targetName || '',
    source: 'local' as const,
  };
}

export function buildLocalAnalysisInsights(params: {
  tab: 'pengeluaran' | 'pemasukan';
  totalExpense: number;
  totalIncome: number;
  incomeBase: number;
  spendingNeeds: number;
  spendingWants: number;
  spendingSavings: number;
  limitNeeds: number;
  limitWants: number;
  limitSavings: number;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  topExpenseCategory?: { name: string; value: number; percent: string };
  topIncomeCategory?: { name: string; value: number; percent: string };
  remainingDays: number;
  primaryGoal?: { name: string; price: number; collected: number } | null;
  language: 'id' | 'en';
}): AnalysisInsightItem[] {
  const {
    tab,
    totalExpense,
    totalIncome,
    incomeBase,
    spendingNeeds,
    spendingWants,
    spendingSavings,
    limitNeeds,
    limitWants,
    limitSavings,
    wantsPct,
    savingsPct,
    topExpenseCategory,
    topIncomeCategory,
    remainingDays,
    primaryGoal,
    language,
  } = params;

  const isEn = language === 'en';
  const fmt = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
  const items: AnalysisInsightItem[] = [];

  if (tab === 'pemasukan') {
    if (totalIncome <= 0) {
      return [
        {
          type: 'info',
          title: isEn ? 'Record Your Income' : 'Catat Pemasukan Pertamamu',
          detail: isEn
            ? 'No income is logged yet for this cycle. Record salary or business income to unlock cashflow health insights.'
            : 'Belum ada pemasukan tercatat di siklus ini. Catat gaji atau hasil usaha agar analisa arus kas aktif otomatis.',
        },
      ];
    }

    const surplus = totalIncome - totalExpense;
    const surplusRatio = totalIncome > 0 ? Math.round((surplus / totalIncome) * 100) : 0;

    if (topIncomeCategory) {
      items.push({
        type: 'info',
        title: isEn ? 'Top Income Source' : 'Sumber Pemasukan Terbesar',
        detail: isEn
          ? `${topIncomeCategory.name} contributes ${fmt(topIncomeCategory.value)} (${topIncomeCategory.percent}) of total income.`
          : `${topIncomeCategory.name} menyumbang ${fmt(topIncomeCategory.value)} (${topIncomeCategory.percent}) dari total pemasukanmu.`,
      });
    }

    items.push({
      type: surplusRatio < 0 ? 'warning' : surplusRatio < savingsPct ? 'tip' : 'info',
      title: surplusRatio < 0
        ? (isEn ? 'Cashflow Deficit Alert' : 'Peringatan Defisit Arus Kas')
        : (isEn ? 'Current Savings Ratio' : 'Rasio Sisa Pemasukan'),
      detail: surplusRatio < 0
        ? (isEn
            ? `Spending exceeds income by ${fmt(Math.abs(surplus))}. Pause non-essential spending immediately.`
            : `Pengeluaran melampaui pemasukan sebesar ${fmt(Math.abs(surplus))}. Rem pengeluaran non-prioritas minggu ini.`)
        : (isEn
            ? `Net remaining cash is ${fmt(surplus)} (${surplusRatio}% vs your ${savingsPct}% savings target).`
            : `Sisa dana bersih saat ini ${fmt(surplus)} (${surplusRatio}% dibandingkan target tabungan ${savingsPct}%).`),
    });

    if (primaryGoal && primaryGoal.price > primaryGoal.collected) {
      const remaining = primaryGoal.price - primaryGoal.collected;
      const monthlyCap = Math.max(limitSavings, Math.max(0, surplus));
      const estMonths = monthlyCap > 0 ? Math.ceil(remaining / monthlyCap) : 0;
      items.push({
        type: 'tip',
        title: isEn ? 'Accelerate Dream Target' : 'Percepatan Target Impian',
        detail: estMonths > 0
          ? (isEn
              ? `Allocating ${fmt(monthlyCap)}/month puts "${primaryGoal.name}" within reach in ~${estMonths} month(s).`
              : `Dengan menyisihkan ${fmt(monthlyCap)}/bulan, target "${primaryGoal.name}" bisa tercapai sekitar ${estMonths} bulan lagi.`)
          : (isEn
              ? `Set aside part of your surplus toward "${primaryGoal.name}" (remaining ${fmt(remaining)}).`
              : `Sisihkan sebagian pemasukan untuk "${primaryGoal.name}" (sisa kebutuhan ${fmt(remaining)}).`),
      });
    } else {
      items.push({
        type: 'tip',
        title: isEn ? 'Allocate Payday Automatically' : 'Amankan Tabungan di Awal',
        detail: isEn
          ? `Try moving ${fmt(limitSavings)} (${savingsPct}%) into a Future Pocket right after receiving income.`
          : `Pindahkan ${fmt(limitSavings)} (${savingsPct}%) ke Kantong Masa Depan segera setelah pemasukan masuk.`,
      });
    }

    return items.slice(0, 3);
  }

  // Pengeluaran tab
  if (totalExpense <= 0) {
    return [
      {
        type: 'info',
        title: isEn ? 'Ready for Live Analysis' : 'Siap Menganalisa Pengeluaran',
        detail: isEn
          ? 'Log your first expense this month so AI Advisor can detect your biggest spending leak and safe daily budget.'
          : 'Catat transaksi pengeluaran pertamamu bulan ini agar AI Advisor dapat mendeteksi pos terbesar dan jatah harian aman.',
      },
    ];
  }

  // 1. Largest expense category
  if (topExpenseCategory) {
    items.push({
      type: topExpenseCategory.value > incomeBase * 0.35 ? 'warning' : 'info',
      title: isEn ? 'Largest Spending Category' : 'Pengeluaran Terbesar Bulan Ini',
      detail: isEn
        ? `"${topExpenseCategory.name}" absorbed ${fmt(topExpenseCategory.value)} (${topExpenseCategory.percent} of total expenses).`
        : `"${topExpenseCategory.name}" menyerap ${fmt(topExpenseCategory.value)} (${topExpenseCategory.percent} dari total pengeluaran).`,
    });
  }

  // 2. Wants absorption warning > 80% (or Needs alert / healthy daily allowance)
  const wantsPctUsed = limitWants > 0 ? Math.round((spendingWants / limitWants) * 100) : 0;
  const needsPctUsed = limitNeeds > 0 ? Math.round((spendingNeeds / limitNeeds) * 100) : 0;
  const remainingWants = Math.max(0, limitWants - spendingWants);
  const safeDaily = Math.floor(remainingWants / Math.max(1, remainingDays));

  if (wantsPctUsed >= 80) {
    const over = spendingWants - limitWants;
    items.push({
      type: 'warning',
      title: wantsPctUsed >= 100
        ? (isEn ? 'Wants Budget Exceeded' : 'Pos Keinginan Melebihi Batas')
        : (isEn ? 'Wants Absorption Above 80%' : 'Penyerapan Keinginan > 80%'),
      detail: over > 0
        ? (isEn
            ? `Wants hit ${wantsPctUsed}% (over by ${fmt(over)} against your ${wantsPct}% limit). Pause impulse purchases for ${remainingDays} day(s).`
            : `Pos Keinginan sudah ${wantsPctUsed}% (lewat ${fmt(over)} dari batas ${wantsPct}%). Tahan belanja hiburan hingga ${remainingDays} hari ke depan.`)
        : (isEn
            ? `Wants reached ${wantsPctUsed}%! Only ${fmt(remainingWants)} left (${fmt(safeDaily)}/day for ${remainingDays} days).`
            : `Pos Keinginan sudah ${wantsPctUsed}%! Sisa tinggal ${fmt(remainingWants)} (jatah aman ${fmt(safeDaily)}/hari untuk ${remainingDays} hari).`),
    });
  } else if (needsPctUsed >= 90) {
    items.push({
      type: 'warning',
      title: isEn ? 'Essential Spending Tight' : 'Pos Kebutuhan Mulai Ketat',
      detail: isEn
        ? `Needs used ${needsPctUsed}% (${fmt(spendingNeeds)} of ${fmt(limitNeeds)}). Audit recurring bills to avoid overrun.`
        : `Pos Kebutuhan menyerap ${needsPctUsed}% (${fmt(spendingNeeds)} dari ${fmt(limitNeeds)}). Cek ulang tagihan rutinmu bulan ini.`,
    });
  } else {
    items.push({
      type: 'info',
      title: isEn ? 'Safe Daily Allowance' : 'Jatah Aman Harian',
      detail: isEn
        ? `Wants usage is healthy (${wantsPctUsed}%). You can safely spend ${fmt(safeDaily)}/day for the next ${remainingDays} day(s).`
        : `Pos Keinginan masih terkendali (${wantsPctUsed}%). Jatah aman harianmu saat ini ${fmt(safeDaily)}/hari selama ${remainingDays} hari ke depan.`,
    });
  }

  // 3. Dream Target acceleration tip
  if (primaryGoal && primaryGoal.price > primaryGoal.collected) {
    const remaining = primaryGoal.price - primaryGoal.collected;
    const extraCut = Math.round(Math.max(0, spendingWants) * 0.2);
    const boostedMonthly = Math.max(limitSavings, spendingSavings) + extraCut;
    const estMonthsBase = limitSavings > 0 ? Math.ceil(remaining / limitSavings) : 0;
    const estMonthsBoosted = boostedMonthly > 0 ? Math.ceil(remaining / boostedMonthly) : 0;

    items.push({
      type: 'tip',
      title: isEn ? 'Speed Up Dream Target' : 'Saran Percepatan Target Impian',
      detail: extraCut > 0 && estMonthsBase > estMonthsBoosted
        ? (isEn
            ? `Trim 20% of Wants (~${fmt(extraCut)}/mo) to reach "${primaryGoal.name}" in ~${estMonthsBoosted} mo instead of ${estMonthsBase} mo.`
            : `Pangkas 20% pos Keinginan (~${fmt(extraCut)}/bln) agar "${primaryGoal.name}" tercapai ~${estMonthsBoosted} bulan (lebih cepat dari ${estMonthsBase} bulan).`)
        : (isEn
            ? `Direct ${fmt(limitSavings)}/mo toward "${primaryGoal.name}" (remaining ${fmt(remaining)}) to finish in ~${estMonthsBoosted || 1} month(s).`
            : `Fokuskan alokasi tabungan ${fmt(limitSavings)}/bln ke "${primaryGoal.name}" (sisa ${fmt(remaining)}, estimasi ~${estMonthsBoosted || 1} bulan).`),
    });
  } else {
    const gap = Math.max(0, limitSavings - spendingSavings);
    items.push({
      type: 'tip',
      title: isEn ? 'Boost Savings Progress' : 'Optimalkan Alokasi Tabungan',
      detail: gap > 0
        ? (isEn
            ? `You still need ${fmt(gap)} to hit this cycle's ${savingsPct}% savings target (${fmt(limitSavings)}).`
            : `Masih ada selisih ${fmt(gap)} untuk memenuhi target tabungan ${savingsPct}% bulan ini (${fmt(limitSavings)}).`)
        : (isEn
            ? `Great job! Your savings allocation of ${fmt(spendingSavings)} has met this month's target.`
            : `Mantap! Tabunganmu bulan ini (${fmt(spendingSavings)}) sudah memenuhi target ${savingsPct}%.`),
    });
  }

  return items.slice(0, 3);
}
