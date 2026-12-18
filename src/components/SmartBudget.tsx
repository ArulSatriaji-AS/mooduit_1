import React, { useState } from 'react';
import { motion } from 'motion/react';
import { toast } from 'react-hot-toast';
import { Calculator, Plus, Trash2, Sparkles, Loader2, Coins, TrendingUp, PiggyBank, Smile, BookOpen } from 'lucide-react';
import { fetchBudgetPlan, saveBudgetPlanDB } from '../utils/api';
import { useThemeLanguage } from '../context/ThemeLanguageContext';

interface WishlistItem {
  id: string;
  name: string;
  price: string;
}

interface SmartBudgetProps {
  onNavigate?: (page: string) => void;
}

export default function SmartBudget({ onNavigate }: SmartBudgetProps) {
  const { language, theme } = useThemeLanguage();
  const darkMode = theme === 'dark';

  const t = {
    id: {
      title: "Rencana Keuanganmu Udah Siap!",
      titleSetup: "Setup Smart Budget AI",
      subtitle: "Ini strategi jitu biar dompetmu tetap tebal dan keinginan tercapai.",
      subtitleSetup: "Biar AI yang ngitungin jatah jajan dan nabungmu bulan ini.",
      jajanTitle: "JATAH JAJAN & HIBURAN BULAN INI",
      jajanDesc: "Dari total pendapatanmu, ini jatah bebas buat kamu pakai beli kopi, nonton, atau checkout keranjang tanpa merasa bersalah! ✨",
      rekomendasi: "Rekomendasi Pembagian",
      
      aturan503020: "Aturan 50/30/20",
      simulasiAICustom: "Simulasi AI Custom",
      aturanFinansial503020: "Aturan Finansial 50/30/20",
      desc503020: "Rumus penganggaran populer yang membagi penghasilan bulanan bersihmu menjadi tiga kategori utama untuk menjamin masa depan finansialmu seimbang dan makmur.",
      inputPendapatan: "Masukkan Pendapatan / Gaji Bulanan (Rp)",
      placeholderPendapatan: "Contoh: 10.000.000",
      allocNote: "*Alokasi di bawah akan langsung terupdate setelah kamu menekan tombol Hitung.",
      hitungBtn: "Kalkulasi Alokasi Finansial",
      hasilKalkulasi: "Hasil Kalkulasi Anggaran",
      targetIdeal: "Target Alokasi Ideal",
      kebutuhanPokok: "Kebutuhan Pokok (50%)",
      kebutuhanDesc: "Sewa kos, tagihan, bahan makanan, transportasi wajib",
      keinginanLifestyle: "Keinginan & Lifestyle (30%)",
      keinginanDesc: "Jajan kopi, langganan streaming, liburan, belanja hobi",
      tabunganMasaDepan: "Tabungan & Masa Depan (20%)",
      tabunganDesc: "Tabungan dana darurat, investasi reksadana, saham",
      gunakanSimulasi: "Gunakan Pada Simulasi AI",
      simpanAnggaran: "Simpan Anggaran",
      saved1: "Alokasi Finansial 50/30/20 berhasil disimpan! ✨",
      belumAdaAnggaran: "Belum Ada Anggaran yang Dihitung",
      belumAdaDesc: "Masukkan total pendapatan bersih bulananmu di kolom kiri, lalu klik tombol Kalkulasi Alokasi Finansial untuk melihat pembagian dana idealmu.",
      
      dataKeuanganDasar: "Data Keuangan Dasar",
      pendapatanRutin: "Pendapatan Rutin per Bulan (Rp)",
      pendapatanRutinDesc: "*Boleh dikosongkan. AI MOODUIT akan otomatis menghitung rata-rata ini dari riwayat transaksimu setelah 1 bulan pemakaian.",
      pengeluaranPasti: "Pengeluaran Pasti per Bulan (Kos, Cicilan, dll) (Rp)",
      pengeluaranPastiDesc: "*Boleh dikosongkan. AI MOODUIT akan otomatis menghitung rata-rata ini dari riwayat transaksimu setelah 1 bulan pemakaian.",
      placeholderPengeluaran: "Contoh: 3.000.000",
      targetDanaDarurat: "Target Dana Darurat (Berdasarkan Pengeluaran)",
      pilihDanaDarurat: "Pilih target dana darurat...",
      tigaBulan: "3 Bulan (Ideal untuk single)",
      enamBulan: "6 Bulan (Ideal untuk berkeluarga)",
      duaBelasBulan: "1 Tahun (Sangat Aman)",
      
      targetImpian: "Target Impian",
      tambahItem: "Tambah Item",
      belumAdaTarget: "Belum ada target.",
      klikTambahItem: "Klik + Tambah Item di atas.",
      namaBarang: "Nama Barang...",
      harga: "Harga...",
      aiMenganalisa: "AI Sedang Menganalisa... ✨",
      generatePlan: "Generate Budget Plan",
      
      aiMengumpulkan: "✨ AI Sedang Mengumpulkan Data...",
      aiMengumpulkanDesc: "Karena kamu melewati form pendapatan, AI MOODUIT akan menganalisa riwayat transaksimu bulan depan untuk nominal pastinya. Sementara itu, ikuti persentase di bawah ini ya!",
      kebutuhanPokokSesuai: "Kebutuhan Pokok (Sesuai Pengeluaran)",
      autoDihitung: "Dihitung otomatis",
      keinginanJajanJatah: "Keinginan & Jajan (Jatah Bebas)",
      masaDepanCicilan: "Masa Depan (Cicilan Dana Darurat 10%)",
      analisaAIAdvisor: "Analisa AI Advisor",
      
      aiEmptyTip: "Gunakan fitur \"Scan Transaksi\" setiap habis belanja agar pengeluaranmu otomatis tercatat. Dengan begitu, AI bisa segera menghitung strategi tabungan yang pas buat kamu!",
      aiFilledTip: "Kurangi jajan di luar weekend biar progres impian-mu makin ngebut! Kamu bisa hemat sampai Rp tambahan per bulan.",
      
      saveRencana: "Simpan Rencana",
      hitungUlang: "Hitung Ulang",
      saved2: "Rencana berhasil disimpan! ✨"
    },
    en: {
      title: "Your Financial Plan is Ready!",
      titleSetup: "Setup Smart Budget AI",
      subtitle: "Here is the foolproof strategy to keep your wallet thick and desires fulfilled.",
      subtitleSetup: "Let the AI calculate your spending and savings allowance for this month.",
      jajanTitle: "FUN & ENTERTAINMENT BUDGET THIS MONTH",
      jajanDesc: "From your total income, this is your guilt-free allowance for coffee, movies, or checking out your shopping cart! ✨",
      rekomendasi: "Allocation Recommendation",
      
      aturan503020: "50/30/20 Rule",
      simulasiAICustom: "Custom AI Simulation",
      aturanFinansial503020: "50/30/20 Financial Rule",
      desc503020: "A popular budgeting rule that divides your net monthly income into three main categories to ensure a balanced and prosperous financial future.",
      inputPendapatan: "Enter Monthly Income / Salary (Rp)",
      placeholderPendapatan: "Example: 10,000,000",
      allocNote: "*The allocation below will be updated immediately once you click Calculate.",
      hitungBtn: "Calculate Financial Allocation",
      hasilKalkulasi: "Budget Calculation Results",
      targetIdeal: "Ideal Allocation Target",
      kebutuhanPokok: "Needs / Essentials (50%)",
      kebutuhanDesc: "Rent, bills, groceries, required transportation",
      keinginanLifestyle: "Wants & Lifestyle (30%)",
      keinginanDesc: "Coffee, streaming subscriptions, vacation, hobby purchases",
      tabunganMasaDepan: "Savings & Investments (20%)",
      tabunganDesc: "Emergency fund savings, mutual funds, stocks",
      gunakanSimulasi: "Use on AI Simulation",
      simpanAnggaran: "Save Budget",
      saved1: "50/30/20 Financial Allocation successfully saved! ✨",
      belumAdaAnggaran: "No Budget Calculated Yet",
      belumAdaDesc: "Enter your net monthly income on the left column, then click the Calculate Financial Allocation button to view your ideal allocation.",
      
      dataKeuanganDasar: "Basic Financial Data",
      pendapatanRutin: "Regular Monthly Income (Rp)",
      pendapatanRutinDesc: "*Can be left empty. MOODUIT AI will automatically calculate this average from your transaction history after 1 month of usage.",
      pengeluaranPasti: "Fixed Monthly Expenses (Rent, Installments, etc.) (Rp)",
      pengeluaranPastiDesc: "*Can be left empty. MOODUIT AI will automatically calculate this average from your transaction history after 1 month of usage.",
      placeholderPengeluaran: "Example: 3,000,000",
      targetDanaDarurat: "Emergency Fund Target (Based on Expenses)",
      pilihDanaDarurat: "Choose emergency fund target...",
      tigaBulan: "3 Months (Ideal for single)",
      enamBulan: "6 Months (Ideal for family)",
      duaBelasBulan: "1 Year (Very Safe)",
      
      targetImpian: "Wishlist Goals",
      tambahItem: "Add Item",
      belumAdaTarget: "No goals set yet.",
      klikTambahItem: "Click + Add Item above.",
      namaBarang: "Item Name...",
      harga: "Price...",
      aiMenganalisa: "AI is Analyzing... ✨",
      generatePlan: "Generate Budget Plan",
      
      aiMengumpulkan: "✨ AI is Gathering Data...",
      aiMengumpulkanDesc: "Since you skipped the income fields, MOODUIT AI will analyze your transaction history next month for precise amounts. Meanwhile, follow the percentages below!",
      kebutuhanPokokSesuai: "Needs / Essentials (Based on Expenses)",
      autoDihitung: "Automatically calculated",
      keinginanJajanJatah: "Wants & Fun (Guilt-Free Allowance)",
      masaDepanCicilan: "Future (10% Emergency Fund Installment)",
      analisaAIAdvisor: "AI Advisor Analysis",
      
      aiEmptyTip: "Use the \"Scan Transaction\" feature after every purchase so your expenses are automatically logged. This allows AI to calculate the perfect savings strategy for you!",
      aiFilledTip: "Reduce dining out on weekdays to accelerate your dream goal! You can save an extra Rp amount per month.",
      
      saveRencana: "Save Plan",
      hitungUlang: "Recalculate",
      saved2: "Plan saved successfully! ✨"
    }
  };

  const activeLang = language === 'en' ? t.en : t.id;

  const [income, setIncome] = useState('');
  const [expenses, setExpenses] = useState('');
  const [emergencyTarget, setEmergencyTarget] = useState('');
  const [savingsTarget, setSavingsTarget] = useState('20');
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [targetImpian, setTargetImpian] = useState<any[]>([]);
  const [isEditTargetModalOpen, setIsEditTargetModalOpen] = useState(false);
  const [isPlanSaved, setIsPlanSaved] = useState(false);

  const handleHapusTarget = (idTarget: string) => {
    setTargetImpian(prev => prev.filter(target => target.id !== idTarget));
    setWishlist(prev => prev.filter(target => target.id !== idTarget));
    setIsEditTargetModalOpen(false); // Tutup modal setelah dihapus
  };
  const [isGenerating, setIsGenerating] = useState(false);
  const [showResult, setShowResult] = useState(false);

  const [activeTab, setActiveTab] = useState<'formula_50_30_20' | 'custom_budget'>('formula_50_30_20');
  const [pendapatan, setPendapatan] = useState("");
  const [hasilBudget, setHasilBudget] = useState<{
    kebutuhan: number;
    keinginan: number;
    tabungan: number;
  } | null>(null);

  const hitungBudget = () => {
    const nilaiPendapatan = Number(pendapatan.replace(/\D/g, ""));
    if (nilaiPendapatan > 0) {
      setHasilBudget({
        kebutuhan: nilaiPendapatan * 0.50, // 50% Living
        keinginan: nilaiPendapatan * 0.30, // 30% Playing
        tabungan: nilaiPendapatan * 0.20   // 20% Saving
      });
    } else {
      setHasilBudget(null);
    }
  };

  React.useEffect(() => {
    const user_email = localStorage.getItem("userEmail") || "";
    if (!user_email) return;

    // Load both budget types first, then open only the mode that was saved last.
    // This prevents an older custom plan from overriding a newly saved 50/30/20 plan.
    import('../utils/api').then(async ({ fetchBudgetPlanCustom, fetchGoals, fetchBudgetPlan }) => {
      try {
        const [customPlan, loadedWishlist, formulaPlan] = await Promise.all([
          fetchBudgetPlanCustom(user_email),
          fetchGoals(user_email),
          fetchBudgetPlan(user_email),
        ]);

        setWishlist(loadedWishlist || []);
        setTargetImpian(loadedWishlist || []);

        if (customPlan) {
          setIncome(customPlan.income || '');
          setExpenses(customPlan.expenses || '');
          setEmergencyTarget(customPlan.emergencyTarget || '');
          setSavingsTarget(customPlan.savingsTarget || '20');
        }

        if (formulaPlan) {
          setPendapatan(formatInput(formulaPlan.pendapatan || ''));
          setHasilBudget(formulaPlan.hasilBudget || null);
        }

        const savedMode = formulaPlan?.activeMode === 'custom_budget'
          ? 'custom_budget'
          : 'formula_50_30_20';
        const hasFormulaPlan = Number(String(formulaPlan?.pendapatan || '0').replace(/\D/g, '')) > 0;
        const hasSavedPlan = savedMode === 'custom_budget' ? Boolean(customPlan) : hasFormulaPlan;

        setActiveTab(savedMode);
        setShowResult(hasSavedPlan);
        setIsPlanSaved(hasSavedPlan);
      } catch (error) {
        console.error('Failed to load Smart Budget data:', error);
      }
    });
  }, []);

  // Helper to format string with dots
  const formatInput = (val: string) => {
    const rawValue = val.replace(/\D/g, "");
    if (!rawValue) return "";
    return Number(rawValue).toLocaleString('id-ID');
  };

  const addWishlistItem = () => {
    setWishlist([...wishlist, { id: Date.now().toString(), name: '', price: '' }]);
  };

  const removeWishlistItem = (id: string) => {
    setWishlist(wishlist.filter(item => item.id !== id));
  };

  const handleWishlistChange = (id: string, field: 'name' | 'price', value: string) => {
    let processedValue = value;
    if (field === 'name') {
      processedValue = value.charAt(0).toUpperCase() + value.slice(1);
    } else if (field === 'price') {
      processedValue = formatInput(value);
    }
    setWishlist(wishlist.map(item => item.id === id ? { ...item, [field]: processedValue } : item));
  };

  const handleGenerate = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsGenerating(true);
    // Loading simulation for 2 seconds
    setTimeout(() => {
      setIsGenerating(false);
      setShowResult(true);
    }, 2000);
  };

  const formatIDR = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const incomeVal = Number(income.replace(/\D/g, '')) || 0;
  const expensesVal = Number(expenses.replace(/\D/g, '')) || 0;
  const cicilanDarurat = incomeVal * 0.10; 
  const jajanVal = incomeVal - expensesVal - cicilanDarurat;
  const formulaResultItems = hasilBudget ? [
    {
      key: 'needs',
      label: activeLang.kebutuhanPokok,
      description: activeLang.kebutuhanDesc,
      amount: hasilBudget.kebutuhan,
      percentage: 50,
      background: darkMode ? '#0F172A' : '#f4f7fb',
      border: darkMode ? '#334155' : '#CBD5E1',
      color: darkMode ? '#FFFFFF' : '#0A192F',
    },
    {
      key: 'wants',
      label: activeLang.keinginanLifestyle,
      description: activeLang.keinginanDesc,
      amount: hasilBudget.keinginan,
      percentage: 30,
      background: darkMode ? '#291c09' : '#fffbeb',
      border: darkMode ? '#92400e' : '#fcd34d',
      color: darkMode ? '#FBBF24' : '#92400e',
    },
    {
      key: 'savings',
      label: activeLang.tabunganMasaDepan,
      description: activeLang.tabunganDesc,
      amount: hasilBudget.tabungan,
      percentage: 20,
      background: darkMode ? '#062c22' : '#ecfdf5',
      border: darkMode ? '#047857' : '#6ee7b7',
      color: darkMode ? '#34D399' : '#047857',
    },
  ] : [];

  return (
    <div className="w-full max-w-7xl mx-auto px-2 sm:px-4 py-4 pb-32 app-container">
      <style>
        {`
          /* Base Layout (Mobile First) */
          .app-container { width: 100%; overflow-x: hidden; }
          
          /* Grid System - Otomatis pindah ke vertikal di HP */
          .grid-layout {
            display: grid;
            grid-template-columns: 1fr;
            gap: 16px;
            padding: 16px;
          }

          /* Desktop Override */
          @media (min-width: 768px) {
            .grid-layout { grid-template-columns: repeat(2, 1fr); }
          }

          /* Fix for overlapping text in Analisa Page */
          .text-fix {
            word-break: break-word;
            overflow-wrap: break-word;
            max-width: 100%;
          }
        `}
      </style>
      <header className="mb-5">
        <div className="d-flex align-items-center gap-3 mb-2">
          <div className="bg-primary-mooduit text-white p-2 rounded-lg">
            <Calculator size={24} />
          </div>
          <h1 className="fw-800 text-[#0A192F] dark:text-white text-2xl md:text-3xl mb-1">
            {showResult ? activeLang.title : activeLang.titleSetup}
          </h1>
        </div>
        <p className="text-[#334155] dark:text-[#CBD5E1] font-medium text-sm md:text-base leading-relaxed">
          {showResult 
            ? activeLang.subtitle 
            : activeLang.subtitleSetup}
        </p>
      </header>

      {/* TABS SELECTOR */}
      {!showResult && (
        <div className="d-flex p-1.5 bg-white dark:bg-slate-800 rounded-2xl mb-4 max-w-sm border border-[#CBD5E1] dark:border-slate-700 shadow-sm">
          <button
            onClick={() => setActiveTab('formula_50_30_20')}
            className={`flex-grow-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all d-flex align-items-center justify-content-center gap-2 border-0 cursor-pointer ${
              activeTab === 'formula_50_30_20'
                ? 'bg-[#112F58] text-white shadow-sm'
                : 'bg-transparent text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white'
            }`}
          >
            <Coins size={16} />
            <span>{activeLang.aturan503020}</span>
          </button>
          <button
            onClick={() => setActiveTab('custom_budget')}
            className={`flex-grow-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all d-flex align-items-center justify-content-center gap-2 border-0 cursor-pointer ${
              activeTab === 'custom_budget'
                ? 'bg-[#112F58] text-white shadow-sm'
                : 'bg-transparent text-[#334155] dark:text-[#CBD5E1] hover:text-[#0A192F] dark:hover:text-white'
            }`}
          >
            <Sparkles size={16} />
            <span>{activeLang.simulasiAICustom}</span>
          </button>
        </div>
      )}

      {!showResult ? (
        activeTab === 'formula_50_30_20' ? (
          <div className="row g-4">
            <div className="col-12 col-lg-5">
              <div className="card-mooduit p-3 p-sm-4 shadow-sm">
                <div>
                  <div className="d-flex align-items-center gap-2.5 mb-3">
                    <div className="bg-slate-100 dark:bg-slate-700 text-[#0A192F] dark:text-white p-2.5 rounded-xl border border-[#CBD5E1] dark:border-slate-600">
                      <Calculator size={20} />
                    </div>
                    <h2 className="fw-800 text-[#0A192F] dark:text-white text-xl md:text-2xl mb-0">{activeLang.aturanFinansial503020}</h2>
                  </div>
                  <p className="text-[#334155] dark:text-[#CBD5E1] font-medium text-sm md:text-base leading-relaxed mb-3">
                    {activeLang.desc503020}
                  </p>

                  <div className="mb-2">
                    <label className="form-label text-xs sm:text-sm fw-bold text-[#0A192F] dark:text-white">{activeLang.inputPendapatan}</label>
                    <div className="flex items-center border border-[#CBD5E1] dark:border-slate-600 rounded-xl overflow-hidden bg-slate-50 dark:bg-[#0F172A]">
                      <span className="px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800 border-r border-[#CBD5E1] dark:border-slate-600 fw-bold text-[#0A192F] dark:text-white whitespace-nowrap shrink-0">Rp</span>
                      <input 
                        type="text" 
                        className="w-full py-2.5 px-3 bg-transparent text-[#0A192F] dark:text-white font-bold text-base md:text-lg focus:outline-none border-0 placeholder-[#334155] dark:placeholder-[#CBD5E1]" 
                        placeholder={activeLang.placeholderPendapatan}
                        value={pendapatan}
                        onChange={(e) => {
                          const formatted = formatInput(e.target.value);
                          setPendapatan(formatted);
                        }}
                      />
                    </div>
                    <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-medium mt-2 italic">
                      {activeLang.allocNote}
                    </p>
                  </div>
                </div>

                <div className="mt-2">
                  <button
                    className="btn w-100 py-2.5 rounded-xl text-white fw-bold d-flex align-items-center justify-content-center gap-2 transition-all hover:scale-[0.99] active:scale-95 shadow-md border-0 text-sm md:text-base cursor-pointer"
                    style={{ backgroundColor: '#112F58' }}
                    onClick={hitungBudget}
                  >
                    <TrendingUp size={18} />
                    <span>{activeLang.hitungBtn}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="col-12 col-lg-7">
              <div className="card-mooduit p-3 shadow-sm mb-3">
                <div className="d-flex justify-content-between align-items-center gap-3 mb-2">
                  <div>
                    <h2 className="fw-800 text-[#0A192F] dark:text-white text-xl md:text-2xl mb-1">🎯 {activeLang.targetImpian}</h2>
                    <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-medium mb-0">
                      {language === 'en'
                        ? 'Your 20% future allocation can be directed toward these goals.'
                        : 'Alokasi 20% masa depan dapat diarahkan untuk mencapai impian ini.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-mooduit-outline d-flex align-items-center gap-1 py-1.5 px-3 text-xs sm:text-sm whitespace-nowrap cursor-pointer"
                    onClick={addWishlistItem}
                  >
                    <Plus size={16} />
                    <span className="fw-bold">{activeLang.tambahItem}</span>
                  </button>
                </div>

                <div className="d-flex flex-column gap-2 max-h-[135px] overflow-y-auto pr-1 custom-scrollbar">
                  {wishlist.length === 0 ? (
                    <div className="text-center py-3 bg-slate-50 dark:bg-[#0F172A] rounded-xl border border-dashed border-[#CBD5E1] dark:border-slate-600">
                      <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-medium leading-relaxed mb-0">
                        {activeLang.belumAdaTarget}<br />{activeLang.klikTambahItem}
                      </p>
                    </div>
                  ) : wishlist.map((item) => (
                    <div key={item.id} className="p-2.5 bg-slate-50 dark:bg-[#0F172A] rounded-xl border border-[#CBD5E1] dark:border-slate-600 position-relative">
                      <button
                        type="button"
                        aria-label={language === 'en' ? 'Delete goal' : 'Hapus target'}
                        className="position-absolute top-0 end-0 m-2 btn btn-link text-[#B91C1C] dark:text-[#F87171] p-0 cursor-pointer"
                        onClick={() => removeWishlistItem(item.id)}
                      >
                        <Trash2 size={16} />
                      </button>
                      <input
                        type="text"
                        className="w-full border-0 bg-transparent text-[#0A192F] dark:text-white fw-bold text-sm md:text-base pr-6 focus:outline-none placeholder-[#334155] dark:placeholder-[#CBD5E1]"
                        placeholder={activeLang.namaBarang}
                        value={item.name}
                        onChange={(e) => handleWishlistChange(item.id, 'name', e.target.value)}
                      />
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="text-xs sm:text-sm font-bold text-[#334155] dark:text-[#CBD5E1]">Rp</span>
                        <input
                          type="text"
                          className="w-full border-0 bg-transparent text-[#0A192F] dark:text-white font-semibold text-sm md:text-base focus:outline-none placeholder-[#334155] dark:placeholder-[#CBD5E1]"
                          placeholder={activeLang.harga}
                          value={item.price}
                          onChange={(e) => handleWishlistChange(item.id, 'price', e.target.value)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {hasilBudget ? (
                <motion.div 
                  className="card-mooduit p-3 shadow-sm"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <div className="smart-budget-result-header d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-2 mb-3">
                    <h2 className="smart-budget-result-title fw-800 text-[#0A192F] dark:text-white mb-0">{activeLang.hasilKalkulasi}</h2>
                    <div className="bg-[#B9AB8C] text-[#0A192F] px-3 py-1.5 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap">
                      {activeLang.targetIdeal}
                    </div>
                  </div>

                  <div className="space-y-2 mb-3">
                    {/* KEBUTUHAN POKOK - 50% */}
                    <div className="p-2.5 sm:p-3 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-700 rounded-2xl">
                      <div className="smart-budget-allocation-row d-flex flex-column flex-sm-row justify-content-between align-items-stretch align-items-sm-start gap-2 mb-1.5">
                        <div className="d-flex align-items-start gap-2.5 min-w-0">
                          <div className="bg-slate-200 dark:bg-slate-800 text-[#0A192F] dark:text-white p-1.5 rounded-lg">
                            <Plus size={16} />
                          </div>
                          <div>
                            <span className="text-sm sm:text-base fw-800 text-[#0A192F] dark:text-white block">{activeLang.kebutuhanPokok}</span>
                            <span className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium leading-relaxed block">{activeLang.kebutuhanDesc}</span>
                          </div>
                        </div>
                        <span className="smart-budget-allocation-amount fw-800 text-[#0A192F] dark:text-white align-self-end align-self-sm-start">
                          {formatIDR(hasilBudget.kebutuhan)}
                        </span>
                      </div>
                      <div className="progress" style={{ height: '6px', borderRadius: '10px' }}>
                        <div 
                          className="progress-bar" 
                          style={{ width: '50%', backgroundColor: darkMode ? '#38bdf8' : '#112F58', borderRadius: '10px' }}
                        ></div>
                      </div>
                    </div>

                    {/* KEINGINAN & LIFESTYLE - 30% */}
                    <div className="p-2.5 sm:p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-2xl">
                      <div className="smart-budget-allocation-row d-flex flex-column flex-sm-row justify-content-between align-items-stretch align-items-sm-start gap-2 mb-1.5">
                        <div className="d-flex align-items-start gap-2.5 min-w-0">
                          <div className="bg-amber-200 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300 p-1.5 rounded-lg">
                            <Smile size={16} />
                          </div>
                          <div>
                            <span className="text-sm sm:text-base fw-800 text-amber-900 dark:text-amber-300 block">{activeLang.keinginanLifestyle}</span>
                            <span className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium leading-relaxed block">{activeLang.keinginanDesc}</span>
                          </div>
                        </div>
                        <span className="smart-budget-allocation-amount fw-800 text-amber-900 dark:text-amber-300 font-sans align-self-end align-self-sm-start">
                          {formatIDR(hasilBudget.keinginan)}
                        </span>
                      </div>
                      <div className="progress" style={{ height: '6px', borderRadius: '10px' }}>
                        <div 
                          className="progress-bar" 
                          style={{ width: '30%', backgroundColor: '#d97706', borderRadius: '10px' }}
                        ></div>
                      </div>
                    </div>

                    {/* TABUNGAN & INVESTASI - 20% */}
                    <div className="p-2.5 sm:p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 rounded-2xl">
                      <div className="smart-budget-allocation-row d-flex flex-column flex-sm-row justify-content-between align-items-stretch align-items-sm-start gap-2 mb-1.5">
                        <div className="d-flex align-items-start gap-2.5 min-w-0">
                          <div className="bg-emerald-200 dark:bg-emerald-900/60 text-[#047857] dark:text-[#34D399] p-1.5 rounded-lg">
                            <PiggyBank size={16} />
                          </div>
                          <div>
                            <span className="text-sm sm:text-base fw-800 text-[#047857] dark:text-[#34D399] block">{activeLang.tabunganMasaDepan}</span>
                            <span className="text-xs text-[#334155] dark:text-[#CBD5E1] font-medium leading-relaxed block">{activeLang.tabunganDesc}</span>
                          </div>
                        </div>
                        <span className="smart-budget-allocation-amount fw-800 text-[#047857] dark:text-[#34D399] align-self-end align-self-sm-start">
                          {formatIDR(hasilBudget.tabungan)}
                        </span>
                      </div>
                      <div className="progress" style={{ height: '6px', borderRadius: '10px' }}>
                        <div 
                          className="progress-bar" 
                          style={{ width: '20%', backgroundColor: darkMode ? '#34D399' : '#047857', borderRadius: '10px' }}
                        ></div>
                      </div>
                    </div>
                  </div>

                  <div className="d-flex flex-column flex-sm-row gap-3">
                    <button
                      className="btn flex-grow-1 py-2.5 text-sm sm:text-base fw-bold border-2 border-dashed border-[#112F58] dark:border-sky-400 hover:bg-[#112F58]/5 text-[#0A192F] dark:text-white rounded-xl transition-all cursor-pointer"
                      onClick={() => {
                        setIncome(pendapatan);
                        setExpenses(formatInput(String(hasilBudget.kebutuhan)));
                        setActiveTab('custom_budget');
                      }}
                    >
                      {activeLang.gunakanSimulasi}
                    </button>
                    <button
                      className="btn py-2.5 px-4 text-sm sm:text-base fw-bold text-white rounded-xl shadow-sm transition-all border-0 cursor-pointer"
                      style={{ backgroundColor: '#112F58' }}
                      onClick={async () => {
                        const user_email = localStorage.getItem("userEmail") || "";
                        if (!user_email) {
                          toast.error("Harap login terlebih dahulu.");
                          return;
                        }
                        
                        // Persist to budgets table in database
                        try {
                          const cleanIncomeNum = Number(pendapatan.replace(/\D/g, "")) || 0;
                          const savedBudget = await saveBudgetPlanDB(cleanIncomeNum, user_email);
                          if (!savedBudget) throw new Error('Budget 50/30/20 gagal disimpan');

                          const { syncGoals } = await import('../utils/api');
                          await syncGoals(user_email, wishlist);
                          setPendapatan(formatInput(String(savedBudget.pendapatan)));
                          setHasilBudget(savedBudget.hasilBudget);
                          setActiveTab('formula_50_30_20');
                          setIsPlanSaved(true);
                          setShowResult(true);
                          localStorage.setItem('mooduitBudgetMode', 'formula_50_30_20');
                        } catch (err) {
                          console.error("Failed to persist budget calculation to DB:", err);
                          toast.error(language === 'en' ? 'Budget could not be saved. Please try again.' : 'Anggaran gagal disimpan. Silakan coba lagi.');
                          return;
                        }
                         
                        toast.success(activeLang.saved1);
                      }}
                    >
                      {activeLang.simpanAnggaran}
                    </button>
                  </div>
                </motion.div>
              ) : (
                <div className="card-mooduit p-4 shadow-sm d-flex flex-column align-items-center justify-content-center text-center py-5">
                  <div className="bg-slate-100 dark:bg-slate-700 p-4 rounded-full text-[#0A192F] dark:text-white mb-3.5 border border-[#CBD5E1] dark:border-slate-600">
                    <BookOpen size={40} />
                  </div>
                  <h3 className="fw-bold text-[#0A192F] dark:text-white text-lg md:text-xl">{activeLang.belumAdaAnggaran}</h3>
                  <p className="text-[#334155] dark:text-[#CBD5E1] font-medium text-sm md:text-base max-w-sm mt-1 leading-relaxed">
                    {activeLang.belumAdaDesc}
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="row g-4">
            <div className="col-12 col-lg-7">
              <div className="card-mooduit p-4 shadow-sm h-100 bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700">
                <h2 className="fw-bold text-xl md:text-2xl mb-4 text-[#0A192F] dark:text-white">{activeLang.dataKeuanganDasar}</h2>
                
                <div className="mb-4">
                  <label className="form-label text-xs sm:text-sm fw-bold text-[#0A192F] dark:text-white">{activeLang.pendapatanRutin}</label>
                  <input 
                    type="text" 
                    className="form-control py-2.5 text-sm md:text-base rounded-xl bg-white dark:bg-[#0F172A] text-[#0A192F] dark:text-white border-[#CBD5E1] dark:border-slate-600 font-semibold" 
                    placeholder={activeLang.placeholderPendapatan}
                    value={income}
                    onChange={(e) => setIncome(formatInput(e.target.value))}
                  />
                  <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] mt-1 font-medium">{activeLang.pendapatanRutinDesc}</p>
                </div>

                <div className="mb-4">
                  <label className="form-label text-xs sm:text-sm fw-bold text-[#0A192F] dark:text-white">{activeLang.pengeluaranPasti}</label>
                  <input 
                    type="text" 
                    className="form-control py-2.5 text-sm md:text-base rounded-xl bg-white dark:bg-[#0F172A] text-[#0A192F] dark:text-white border-[#CBD5E1] dark:border-slate-600 font-semibold" 
                    placeholder={language === 'en' ? 'Example: 3,000,000' : 'Contoh: 3.000.000'}
                    value={expenses}
                    onChange={(e) => setExpenses(formatInput(e.target.value))}
                  />
                  <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] mt-1 font-medium">{activeLang.pengeluaranPastiDesc}</p>
                </div>

                <div className="mb-4">
                  <label className="form-label text-xs sm:text-sm fw-bold text-[#0A192F] dark:text-white">{activeLang.targetDanaDarurat}</label>
                  <select 
                    className="form-select py-2.5 text-sm md:text-base rounded-xl bg-white dark:bg-[#0F172A] text-[#0A192F] dark:text-white border-[#CBD5E1] dark:border-slate-600 font-semibold" 
                    value={emergencyTarget}
                    onChange={(e) => setEmergencyTarget(e.target.value)}
                  >
                    <option value="" disabled>{activeLang.pilihDanaDarurat}</option>
                    <option value="3">{activeLang.tigaBulan}</option>
                    <option value="6">{activeLang.enamBulan}</option>
                    <option value="12">{activeLang.duaBelasBulan}</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="col-12 col-lg-5">
              <div className="card-mooduit p-4 shadow-sm h-100 bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700">
                <div className="d-flex justify-content-between align-items-center mb-4">
                  <h2 className="fw-bold text-xl md:text-2xl mb-0 text-[#0A192F] dark:text-white">{activeLang.targetImpian}</h2>
                  <button 
                    className="btn btn-sm btn-mooduit-outline d-flex align-items-center gap-1 py-1.5 px-3 text-xs sm:text-sm"
                    onClick={addWishlistItem}
                  >
                    <Plus size={16} />
                    <span className="fw-bold">{activeLang.tambahItem}</span>
                  </button>
                </div>

                <div className="d-flex flex-column gap-3 mb-4 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                  {wishlist.length === 0 ? (
                    <div className="text-center py-5 bg-slate-50 dark:bg-[#0F172A] rounded-xl border border-dashed border-[#CBD5E1] dark:border-slate-600">
                      <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-medium leading-relaxed mb-0">{activeLang.belumAdaTarget}<br/>{activeLang.klikTambahItem}</p>
                    </div>
                  ) : wishlist.map((item) => (
                    <div key={item.id} className="p-3 bg-slate-50 dark:bg-[#0F172A] rounded-xl border border-[#CBD5E1] dark:border-slate-600 position-relative">
                      <button 
                        className="position-absolute top-0 end-0 m-2 btn btn-link text-[#B91C1C] dark:text-[#F87171] p-0"
                        onClick={() => removeWishlistItem(item.id)}
                      >
                        <Trash2 size={16} />
                      </button>
                      <div className="row g-2">
                        <div className="col-12">
                          <input 
                            type="text" 
                            className="form-control form-control-sm border-0 bg-transparent fw-bold text-sm md:text-base text-[#0A192F] dark:text-white" 
                            placeholder={activeLang.namaBarang}
                            value={item.name}
                            onChange={(e) => handleWishlistChange(item.id, 'name', e.target.value)}
                          />
                        </div>
                        <div className="col-12">
                          <div className="input-group input-group-sm flex items-center">
                            <span className="input-group-text bg-transparent border-0 text-xs sm:text-sm font-bold text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap shrink-0">Rp</span>
                            <input 
                              type="text" 
                              className="form-control border-0 bg-transparent text-sm md:text-base text-[#0A192F] dark:text-white font-semibold" 
                              placeholder={activeLang.harga} 
                              value={item.price}
                              onChange={(e) => handleWishlistChange(item.id, 'price', e.target.value)}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button 
                  className={`btn w-100 py-3 rounded-lg fw-bold d-flex align-items-center justify-content-center gap-2 mt-auto transition-all text-white text-sm md:text-base border-0 ${isGenerating ? 'bg-slate-500 cursor-not-allowed' : 'bg-[#112F58] cursor-pointer hover:shadow-lg'}`}
                  onClick={handleGenerate}
                  disabled={isGenerating}
                >
                  {isGenerating ? (
                    <>
                      <Loader2 size={20} className="animate-spin" />
                      <span>{activeLang.aiMenganalisa}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={20} />
                      <span>{activeLang.generatePlan}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )
      ) : activeTab === 'formula_50_30_20' && hasilBudget ? (
        <motion.div
          className="card-mooduit p-3 sm:p-5 shadow-xl border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800"
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3 mb-4">
            <div>
              <div className="d-flex align-items-center gap-2 mb-1">
                <Calculator size={22} className="text-[#0A192F] dark:text-white" />
                <h2 className="fw-800 text-[#0A192F] dark:text-white text-xl md:text-2xl mb-0">
                  {language === 'en' ? 'Your 50/30/20 Budget Plan' : 'Rencana Anggaran 50/30/20 Kamu'}
                </h2>
              </div>
              <p className="text-sm md:text-base text-[#334155] dark:text-[#CBD5E1] mb-0">
                {language === 'en'
                  ? `A fixed percentage plan based on a monthly income of ${formatIDR(Number(pendapatan.replace(/\D/g, '')) || 0)}.`
                  : `Pembagian persentase tetap dari pendapatan bulanan ${formatIDR(Number(pendapatan.replace(/\D/g, '')) || 0)}.`}
              </p>
            </div>
            <span className="px-3 py-2 rounded-full text-xs sm:text-sm fw-bold whitespace-nowrap bg-[#B9AB8C] text-[#0A192F]">
              {language === 'en' ? '50/30/20 Method' : 'Metode 50/30/20'}
            </span>
          </div>

          <div className="row g-4">
            <div className="col-12 col-lg-7">
              <h3 className="fw-bold text-[#0A192F] dark:text-white text-lg mb-3">{activeLang.hasilKalkulasi}</h3>
              <div className="d-flex flex-column gap-3">
                {formulaResultItems.map((item) => (
                  <div
                    key={item.key}
                    className="p-3 sm:p-4 rounded-2xl"
                    style={{ backgroundColor: item.background, border: `1px solid ${item.border}` }}
                  >
                    <div className="d-flex flex-column flex-sm-row justify-content-between align-items-start gap-2 mb-2">
                      <div className="min-w-0">
                        <div className="fw-800 text-sm sm:text-base" style={{ color: item.color }}>{item.label}</div>
                        <div className="text-xs sm:text-sm leading-relaxed font-medium" style={{ color: item.color }}>{item.description}</div>
                      </div>
                      <div className="fw-800 text-base sm:text-lg whitespace-nowrap align-self-end align-self-sm-start" style={{ color: item.color }}>
                        {formatIDR(item.amount)}
                      </div>
                    </div>
                    <div className="progress" style={{ height: '7px', borderRadius: '10px' }}>
                      <div className="progress-bar" style={{ width: `${item.percentage}%`, backgroundColor: item.color, borderRadius: '10px' }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="col-12 col-lg-5">
              <div className="h-100 p-4 rounded-2xl border border-[#CBD5E1] dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] d-flex flex-column">
                <div className="d-flex align-items-center gap-2 mb-2">
                  <h3 className="fw-800 text-[#0A192F] dark:text-white text-lg mb-0">🎯 {activeLang.targetImpian}</h3>
                </div>
                <p className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] leading-relaxed mb-3">
                  {language === 'en'
                    ? `Your 20% savings allocation is ${formatIDR(hasilBudget.tabungan)} per month.`
                    : `Alokasi 20% untuk tabunganmu adalah ${formatIDR(hasilBudget.tabungan)} per bulan.`}
                </p>

                <div className="d-flex flex-column gap-2 mb-4">
                  {wishlist.filter((item) => item.name && item.price).length === 0 ? (
                    <div className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-dashed border-[#CBD5E1] dark:border-slate-600 text-center text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1]">
                      {language === 'en' ? 'No dream target has been added.' : 'Belum ada Target Impian yang ditambahkan.'}
                    </div>
                  ) : wishlist.filter((item) => item.name && item.price).map((item) => {
                    const targetPrice = Number(item.price.replace(/\D/g, '')) || 0;
                    const estimate = hasilBudget.tabungan > 0 ? Math.ceil(targetPrice / hasilBudget.tabungan) : 0;
                    return (
                      <div key={item.id} className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-[#CBD5E1] dark:border-slate-700">
                        <div className="d-flex justify-content-between align-items-start gap-2">
                          <span className="fw-bold text-[#0A192F] dark:text-white capitalize text-sm sm:text-base">{item.name}</span>
                          <span className="fw-bold text-[#0A192F] dark:text-white whitespace-nowrap text-xs sm:text-sm">{formatIDR(targetPrice)}</span>
                        </div>
                        <p className="text-xs text-[#334155] dark:text-[#CBD5E1] mb-0 mt-1">
                          {estimate > 0
                            ? (language === 'en' ? `Estimated ${estimate} month(s) from the 20% allocation.` : `Estimasi ${estimate} bulan dari alokasi 20%.`)
                            : (language === 'en' ? 'Savings allocation is not available yet.' : 'Alokasi tabungan belum tersedia.')}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="w-100 mt-auto min-h-12 py-3 border-0 text-white font-bold rounded-xl shadow-sm cursor-pointer text-sm md:text-base bg-[#112F58]"
                  onClick={() => {
                    setIsPlanSaved(false);
                    setShowResult(false);
                    setActiveTab('formula_50_30_20');
                  }}
                >
                  {language === 'en' ? 'Change 50/30/20 Budget' : 'Ubah Anggaran 50/30/20'}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      ) : (() => {
        const isDataKosong = !incomeVal || incomeVal === 0;
        
        // Asumsi target pertama untuk disimulasikan
        const targetPertama = wishlist[0];
        const hargaTarget = Number(targetPertama?.price.replace(/\D/g, '')) || 200000; 
        const jatahTabung = cicilanDarurat; 
        const estimasiBulan = jatahTabung > 0 ? Math.ceil(hargaTarget / jatahTabung) : 0;

        return (
          <motion.div 
            className="card-mooduit p-3 sm:p-5 shadow-xl border border-[#CBD5E1] dark:border-slate-700 overflow-hidden position-relative bg-white dark:bg-slate-800"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
          >
            <div className="grid-layout w-full">
              {/* KOLOM KIRI: HASIL & REKOMENDASI */}
              <div className="w-full">
                <h3 className="text-xs sm:text-sm text-[#334155] dark:text-[#CBD5E1] font-bold mb-2 uppercase tracking-wider">{activeLang.jajanTitle}</h3>
                
                {isDataKosong ? (
                  <div className="mb-8">
                    <p className="text-xl md:text-2xl text-[#0A192F] dark:text-white font-bold mb-2">{activeLang.aiMengumpulkan}</p>
                    <p className="text-sm md:text-base text-[#334155] dark:text-[#CBD5E1] leading-relaxed">{activeLang.aiMengumpulkanDesc}</p>
                  </div>
                ) : (
                  <div className="mb-8">
                     {/* HERO NUMBER: JATAH JAJAN & HIBURAN */}
                     <h2 className="whitespace-nowrap font-black text-[#047857] dark:text-[#34D399]" style={{ 
                       fontSize: 'clamp(28px, 7vw, 54px)',
                       margin: '8px 0 16px 0',
                       lineHeight: '1.1',
                       letterSpacing: '-1px'
                     }}>
                       {formatIDR(jajanVal < 0 ? 0 : jajanVal)}
                     </h2>
                     <p className="text-sm md:text-base text-[#334155] dark:text-[#CBD5E1] leading-relaxed">{activeLang.jajanDesc}</p>
                  </div>
                )}
 
                {/* KARTU REKOMENDASI */}
                <h3 className="font-bold text-lg md:text-xl text-[#0A192F] dark:text-white mb-4">{activeLang.rekomendasi}</h3>
                <div className="space-y-4">
                   <div className="flex flex-col sm:flex-row justify-between sm:items-center p-4 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-700 rounded-xl gap-2 sm:gap-0">
                      <span className="text-[#0A192F] dark:text-white font-semibold text-sm md:text-base">{activeLang.kebutuhanPokokSesuai}</span>
                      <span className="font-bold text-[#0A192F] dark:text-white text-sm md:text-base whitespace-nowrap">{isDataKosong ? activeLang.autoDihitung : formatIDR(expensesVal)}</span>
                   </div>
                   <div className="flex flex-col sm:flex-row justify-between sm:items-center p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 rounded-xl gap-2 sm:gap-0">
                      <span className="text-[#047857] dark:text-[#34D399] font-semibold text-sm md:text-base">{activeLang.keinginanJajanJatah}</span>
                      <span className="font-bold text-[#047857] dark:text-[#34D399] text-sm md:text-base whitespace-nowrap">{isDataKosong ? activeLang.autoDihitung : formatIDR(jajanVal < 0 ? 0 : jajanVal)}</span>
                   </div>
                   <div className="flex flex-col sm:flex-row justify-between sm:items-center p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-xl gap-2 sm:gap-0">
                      <span className="text-amber-900 dark:text-amber-300 font-semibold text-sm md:text-base">{activeLang.masaDepanCicilan}</span>
                      <span className="font-bold text-amber-900 dark:text-amber-300 text-sm md:text-base whitespace-nowrap">{isDataKosong ? activeLang.autoDihitung : formatIDR(cicilanDarurat)}</span>
                   </div>
                </div>
              </div>
 
              {/* KOLOM KANAN: AI ADVISOR CARD */}
              <div className="w-full">
                <div className="p-4 bg-slate-50 dark:bg-[#0F172A] rounded-2xl border border-[#CBD5E1] dark:border-slate-700 h-100 d-flex flex-column shadow-sm w-full">
                  <h3 className="fw-bold mb-3 text-lg md:text-xl text-[#0A192F] dark:text-white">{activeLang.analisaAIAdvisor}</h3>
                  <div className="flex-grow-1">
                    <p className="text-sm md:text-base text-[#334155] dark:text-[#CBD5E1] leading-relaxed mb-4">
                      {isDataKosong ? (
                        language === 'en' ? (
                          <>Oh, AI cannot give a time estimate for <span className="fw-bold text-[#0A192F] dark:text-white capitalize">{targetPertama?.name || 'your dream goal'}</span> yet because your data is incomplete. Please enter your income first!</>
                        ) : (
                          <>Wah, AI belum bisa ngasih estimasi waktu buat <span className="fw-bold text-[#0A192F] dark:text-white capitalize">{targetPertama?.name || 'Impianmu'}</span> karena datamu belum lengkap. Isi pendapatannya dulu yuk!</>
                        )
                      ) : estimasiBulan > 0 ? (
                        language === 'en' ? (
                          <>Based on your dream goal, you need to save consistently for <span className="fw-bold text-[#0A192F] dark:text-white">{estimasiBulan} month(s)</span> to purchase <span className="capitalize">{targetPertama?.name || 'your goal'}</span>.</>
                        ) : (
                          <>Berdasarkan target impian-mu, kamu butuh menabung disiplin selama <span className="fw-bold text-[#0A192F] dark:text-white">{estimasiBulan} bulan</span> untuk membeli <span className="capitalize">{targetPertama?.name || 'Impianmu'}</span>.</>
                        )
                      ) : (
                        language === 'en' ? (
                          <>The goal <span className="fw-bold text-[#0A192F] dark:text-white capitalize">{targetPertama?.name || 'your goal'}</span> will be difficult to achieve without a savings allocation. Let's adjust your budget!</>
                        ) : (
                          <>Target <span className="fw-bold text-[#0A192F] dark:text-white capitalize">{targetPertama?.name || 'Impianmu'}</span> bakal sulit tercapai kalau nggak ada alokasi tabungan. Yuk coba sesuaikan budgetmu!</>
                        )
                      )}
                    </p>
                      <div className="w-full px-3 py-3 bg-white dark:bg-slate-800 rounded-xl mb-4 shadow-sm border border-[#CBD5E1] dark:border-slate-700">
                        <div className="d-flex align-items-center gap-2 text-[#0A192F] dark:text-white mb-1">
                          <Sparkles size={16} />
                          <span className="text-xs fw-800 text-uppercase tracking-wider">AI TIP</span>
                        </div>
                        {isDataKosong ? (
                          <p className="mb-0 text-xs sm:text-sm leading-relaxed fw-medium text-[#334155] dark:text-[#CBD5E1]">
                            {activeLang.aiEmptyTip}
                          </p>
                        ) : (
                          <p className="mb-0 text-xs sm:text-sm leading-relaxed fw-medium text-[#334155] dark:text-[#CBD5E1]">
                            {language === 'en' 
                              ? `Reduce dining out on weekdays to accelerate your dream goal! You can save an extra Rp ${(jajanVal * 0.2).toLocaleString('id-ID')} per month.`
                              : `Kurangi jajan di luar weekend biar progres impian-mu makin ngebut! Kamu bisa hemat sampai Rp ${(jajanVal * 0.2).toLocaleString('id-ID')} tambahan per bulan.`}
                          </p>
                        )}
                      </div>
                  </div>
                  
                  <div className="d-flex flex-column gap-2 mt-auto">
                    {!isPlanSaved ? (
                      <>
                        <button 
                         className="btn w-100 py-3 rounded-lg fw-800 shadow-sm transition-all hover:scale-[1.02] text-white cursor-pointer border-0 text-sm md:text-base"
                         style={{ backgroundColor: '#112F58' }}
                         onClick={async () => {
                           const user_email = localStorage.getItem("userEmail") || "";
                           if (!user_email) {
                             toast.error("Harap login terlebih dahulu.");
                             return;
                           }
                           try {
                             const { saveBudgetPlanCustom, syncGoals } = await import('../utils/api');
                              await saveBudgetPlanCustom(user_email, { income, expenses, emergencyTarget, savingsTarget });
                              await syncGoals(user_email, wishlist);
                              localStorage.setItem('mooduitBudgetMode', 'custom_budget');
                              setIsPlanSaved(true);
                           } catch (err) {
                             console.error("Failed to save custom budget plan to DB:", err);
                           }
                           toast.success(activeLang.saved2);
                           if (onNavigate) onNavigate('dashboard');
                         }}
                        >
                          {activeLang.saveRencana}
                        </button>
                        <button 
                         className="btn btn-mooduit-outline w-100 py-3 rounded-lg fw-800 transition-all cursor-pointer text-sm md:text-base"
                         onClick={() => setShowResult(false)}
                        >
                          {activeLang.hitungUlang}
                        </button>
                      </>
                    ) : (
                      <button 
                        className="w-full min-h-12 py-3.5 border-0 bg-[#112F58] text-white font-bold rounded-xl hover:bg-[#1a427a] shadow-sm hover:shadow-md transition-all cursor-pointer text-center text-sm md:text-base"
                        onClick={() => {
                          setIsPlanSaved(false);
                          setShowResult(false);
                        }}
                      >
                        {language === 'en' ? 'Change Plan' : 'Ubah Rencana'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        );
      })()}
    </div>
  );
}
