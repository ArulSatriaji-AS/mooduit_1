import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'react-hot-toast';
import { 
  Search,
  Trash2,
  Edit2,
  X,
  AlertCircle,
  Download,
  Calendar,
  Filter
} from 'lucide-react';
import { useThemeLanguage } from '../context/ThemeLanguageContext';
import { updateTransactionDB, deleteTransactionDB, fetchAllTransactions } from '../utils/api';
import { getDeviceLocalDate } from '../utils/monthlyCycle';
import { Wallet, fetchWalletsDataResult, dispatchWalletsUpdated, formatWalletName, isWalletInitTransaction } from '../utils/wallets';
import { DebtItem, fetchDebtsAPI, loadLocalDebts } from '../utils/debts';
import { isGuestModeActive, loadGuestDebts } from '../utils/guestStorage';
import { CategoryIcon, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './CategoryIcon';

interface TransactionsProps {
  transactions?: any[];
  setTransactions?: React.Dispatch<React.SetStateAction<any[]>>;
  wallets?: Wallet[];
}

const getCurrentMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

export default function Transactions({ transactions: propsTransactions, setTransactions: propsSetTransactions, wallets: propWallets }: TransactionsProps = {}) {
  const { t, language } = useThemeLanguage();
  const [localTransactions, setLocalTransactions] = useState<any[]>([]);
  
  const transactions = propsTransactions !== undefined ? propsTransactions : localTransactions;
  const setTransactions = propsSetTransactions !== undefined ? propsSetTransactions : setLocalTransactions;
  
  const [searchTerm, setSearchTerm] = useState('');
  const [filterJenis, setFilterJenis] = useState('semua');
  const [filterBulan, setFilterBulan] = useState(getCurrentMonthKey); 
  
  const [isMonthDropdownOpen, setIsMonthDropdownOpen] = useState(false);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [tempFilter, setTempFilter] = useState('semua');
  const [filterTab, setFilterTab] = useState<'pengeluaran' | 'pemasukan'>('pengeluaran');
  
  const [menuTerbuka, setMenuTerbuka] = useState<any>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [transaksiDiedit, setTransaksiDiedit] = useState<any>(null);
  const [transactionToDelete, setTransactionToDelete] = useState<any>(null);
  const [isDeletingTransaction, setIsDeletingTransaction] = useState(false);

  const [editNominal, setEditNominal] = useState('');
  const [editCatatan, setEditCatatan] = useState('');
  const [editKategori, setEditKategori] = useState('');
  const [editTanggal, setEditTanggal] = useState('');
  const [editJenis, setEditJenis] = useState<'pengeluaran' | 'pemasukan'>('pengeluaran');
  const [editWalletId, setEditWalletId] = useState('');
  const [localWallets, setLocalWallets] = useState<Wallet[]>([]);

  const availableWallets = propWallets && propWallets.length > 0 ? propWallets : localWallets;

  useEffect(() => {
    const loadW = async () => {
      const email = localStorage.getItem('userEmail') || '';
      if (!email) return;
      const result = await fetchWalletsDataResult(email);
      if (!result.ok) {
        if (result.data.wallets.length > 0) {
          setLocalWallets((prev) => (prev.length > 0 ? prev : result.data.wallets));
        }
        return;
      }
      setLocalWallets(result.data.wallets);
    };
    if (!propWallets) loadW();
    window.addEventListener('walletsUpdated', loadW);
    return () => window.removeEventListener('walletsUpdated', loadW);
  }, [propWallets]);

  const kategoriPengeluaran = EXPENSE_CATEGORIES;
  const kategoriPemasukan = INCOME_CATEGORIES;

  const kategoriAktif = editJenis === "pengeluaran" ? kategoriPengeluaran : kategoriPemasukan;

  useEffect(() => {
    if (propsTransactions === undefined) {
      const saved = localStorage.getItem('transactions');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const cleaned = parsed.filter(t => {
              if (!t || typeof t !== 'object') return false;
              const isDummyId = [1, 2, 3, 4, 5].includes(Number(t.id));
              return !isDummyId;
            });
            setLocalTransactions(cleaned);
          }
        } catch (e) {
          console.error(e);
        }
      }
    }
  }, [propsTransactions]);

  useEffect(() => {
    if (isEditModalOpen || isMonthDropdownOpen || isFilterModalOpen || transactionToDelete) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => { document.body.style.overflow = 'unset'; };
  }, [isEditModalOpen, isMonthDropdownOpen, isFilterModalOpen, transactionToDelete]);

  useEffect(() => {
    if (!transactionToDelete) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isDeletingTransaction) {
        setTransactionToDelete(null);
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [transactionToDelete, isDeletingTransaction]);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    transactions.forEach(t => {
      if(t && t.tanggal) {
        const parts = t.tanggal.split('-');
        if (parts.length >= 2) {
          months.add(`${parts[0]}-${parts[1]}`);
        }
      }
    });
    return Array.from(months).sort().reverse(); 
  }, [transactions]);

  const normalizeIncomeCategory = (cat?: string): string => {
    const raw = String(cat || '').trim().toLowerCase();
    if (!raw || raw === 'gaji' || raw.includes('gaji') || raw.includes('upah') || raw.includes('salary')) {
      return 'Gaji';
    }
    if (raw === 'usaha' || raw.includes('usaha') || raw.includes('investasi') || raw.includes('invest') || raw.includes('business')) {
      return 'Usaha';
    }
    if (raw === 'bonus' || raw.includes('bonus') || raw.includes('thr') || raw.includes('pemberian') || raw.includes('hadiah') || raw.includes('lainnya') || raw.includes('other')) {
      return 'Bonus';
    }
    return 'Bonus';
  };

  const handleOpenEdit = (t: any) => {
    setTransaksiDiedit(t);
    setEditNominal(Number(t.nominal).toLocaleString('id-ID'));
    setEditCatatan(t.catatan || '');
    const jenis = t.jenis || 'pengeluaran';
    setEditJenis(jenis);
    setEditKategori(jenis === 'pemasukan' ? normalizeIncomeCategory(t.kategori) : (t.kategori || 'Kebutuhan'));
    setEditTanggal(t.tanggal || getDeviceLocalDate());
    setEditWalletId(t.wallet_id || '');
    setIsEditModalOpen(true);
    setMenuTerbuka(null);
  };

  const handleSimpanEdit = () => {
    if (!transaksiDiedit) return;
    const cleanNominal = Number(editNominal.replace(/\D/g, ""));
    if (isNaN(cleanNominal) || cleanNominal <= 0) {
      toast.error(t("Masukkan nominal yang valid!", "Please enter a valid amount!"));
      return;
    }

    const targetItem = transactions.find(t => t.id === transaksiDiedit.id);
    const updatedPayload = {
      ...targetItem,
      nominal: cleanNominal,
      catatan: editCatatan || editKategori,
      kategori: editKategori,
      tanggal: editTanggal,
      jenis: editJenis,
      wallet_id: editWalletId || null,
      icon: editKategori
    };

    const updated = transactions.map(t => t.id === transaksiDiedit.id ? updatedPayload : t);
    setTransactions(updated);
    setIsEditModalOpen(false);
    setTransaksiDiedit(null);

    const user_email = localStorage.getItem("userEmail") || "";
    if (!user_email || isGuestModeActive()) {
      dispatchWalletsUpdated();
      return;
    }
    updateTransactionDB(transaksiDiedit.id, updatedPayload, user_email)
      .then(() => dispatchWalletsUpdated())
      .catch(err => console.error(err));
  };

  const executeHardDelete = async (transaction: any) => {
    try {
      const targetId = transaction?.id || transaction?._id || transaction?.uuid;
      if (!targetId) return;
      setMenuTerbuka(null);

      try {
        const user_email = localStorage.getItem("userEmail") || "";
        if (user_email && !isGuestModeActive() && typeof deleteTransactionDB === 'function') {
          await deleteTransactionDB(targetId, user_email);
        }
      } catch (err) { console.error("Gagal hapus DB:", err); }

      if (typeof setTransactions === 'function') {
        setTransactions((prev: any[]) => prev.filter(item => item && String(item.id || item._id) !== String(targetId)));
      }
    } catch (error) { console.error(error); }
  };

  const platformNativeEditFunction = (transaction: any) => {
    if (!transaction) return;
    handleOpenEdit(transaction);
  };

  const platformNativeDeleteFunction = (id: any, e?: React.MouseEvent) => {
    if (!id) return;
    if (e) {
      e.stopPropagation(); 
    }
    const matchedTx = transactions.find(t => t && String(t.id || t._id) === String(id));
    setMenuTerbuka(null);
    setTransactionToDelete(matchedTx || { id });
  };

  const closeDeleteConfirmation = () => {
    if (!isDeletingTransaction) {
      setTransactionToDelete(null);
    }
  };

  const confirmDeleteTransaction = async () => {
    if (!transactionToDelete || isDeletingTransaction) return;

    setIsDeletingTransaction(true);
    try {
      await executeHardDelete(transactionToDelete);
      setTransactionToDelete(null);
      toast.success(t('Transaksi berhasil dihapus.', 'Transaction deleted successfully.'));
    } finally {
      setIsDeletingTransaction(false);
    }
  };

  const formatTanggalIndo = (tglStr: string) => {
    if (!tglStr) return '-';
    try {
      const dateParts = tglStr.split('-');
      if (dateParts.length === 3) {
        const blnNameIndo = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"];
        const blnNameEng = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const blnName = language === 'id' ? blnNameIndo : blnNameEng;
        const monthIndex = parseInt(dateParts[1], 10) - 1;
        if (monthIndex >= 0 && monthIndex < 12) return `${parseInt(dateParts[2], 10)} ${blnName[monthIndex]} ${dateParts[0]}`;
      }
      return tglStr;
    } catch { return tglStr; }
  };

  const getMonthName = (monthString: string) => {
    if (monthString === 'semua') return t('Semua Waktu', 'All Time');
    if (monthString === getCurrentMonthKey()) return t('Bulan Ini', 'This Month');
    const [y, m] = monthString.split('-');
    const blnName = language === 'id' 
      ? ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"]
      : ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return `${blnName[parseInt(m)-1]} ${y}`;
  };

  const filteredTransactions = (transactions || []).filter(t => {
    if (!t) return false;
    const searchLower = (searchTerm || '').toLowerCase().trim();
    const notesLower = String(t.catatan || t.description || '').toLowerCase();
    const catLower = String(t.kategori || t.category || '').toLowerCase();

    if (searchLower && !notesLower.includes(searchLower) && !catLower.includes(searchLower)) return false;

    if (filterBulan !== 'semua' && t.tanggal) {
      const [year, month] = t.tanggal.split('-');
      if (`${year}-${month}` !== filterBulan) return false;
    }

    if (filterJenis === 'semua' || filterJenis === 'all') return true;

    const txJenis = String(t.jenis || t.type || '').toLowerCase();
    if (filterJenis === 'pengeluaran' || filterJenis === 'expense') return txJenis === 'pengeluaran' || txJenis === 'expense';
    if (filterJenis === 'pemasukan' || filterJenis === 'income') return txJenis === 'pemasukan' || txJenis === 'income';

    let reqJenis = null;
    let targetCategory = filterJenis;

    if (filterJenis.startsWith('exp:')) { reqJenis = 'pengeluaran'; targetCategory = filterJenis.slice(4); } 
    else if (filterJenis.startsWith('inc:')) { reqJenis = 'pemasukan'; targetCategory = filterJenis.slice(4); }

    if (reqJenis) {
      const matchesJenis = (reqJenis === 'pengeluaran' && (txJenis === 'pengeluaran' || txJenis === 'expense')) ||
                           (reqJenis === 'pemasukan' && (txJenis === 'pemasukan' || txJenis === 'income'));
      if (!matchesJenis) return false;
    }

    if (reqJenis === 'pemasukan') {
      const normalizedTxCat = normalizeIncomeCategory(catLower).toLowerCase();
      const targetNorm = targetCategory.toLowerCase().trim();
      return normalizedTxCat === targetNorm || catLower === targetNorm || catLower.includes(targetNorm);
    }

    return catLower === targetCategory.toLowerCase().trim() || catLower.includes(targetCategory.toLowerCase().trim());
  });

  const getFilterLabel = (val: string) => {
    if (val === 'semua' || val === 'all') return t('Semua Kategori', 'All Categories');
    if (val === 'pengeluaran') return t('Pengeluaran', 'Expenses');
    if (val === 'pemasukan') return t('Pemasukan', 'Income');
    if (val.startsWith('exp:')) return t(val.slice(4), val.slice(4));
    if (val.startsWith('inc:')) return t(val.slice(4), val.slice(4));
    return val;
  };

  const totalPengeluaran = filteredTransactions.filter(t => t && t.jenis === 'pengeluaran').reduce((sum, t) => sum + (Number(String(t.nominal).replace(/\D/g, "")) || 0), 0);
  const totalPemasukan = filteredTransactions.filter(t => t && t.jenis === 'pemasukan' && !isWalletInitTransaction(t)).reduce((sum, t) => sum + (Number(String(t.nominal).replace(/\D/g, "")) || 0), 0);
  const totalFormat = (val: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);

  const csvEscape = (val: unknown) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    return `"${str.replace(/"/g, '""')}"`;
  };

  const escapeHtml = (val: unknown) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const getDebtsForExport = async (): Promise<DebtItem[]> => {
    const email = localStorage.getItem('userEmail') || '';
    if (!email || isGuestModeActive()) {
      return loadGuestDebts();
    }
    try {
      return await fetchDebtsAPI(email);
    } catch {
      return loadLocalDebts(email);
    }
  };

  const handleDownloadExcel = async () => {
    const debtsList = await getDebtsForExport();
    if (filteredTransactions.length === 0 && debtsList.length === 0) {
      toast.error(t("Tidak ada data untuk diunduh.", "No data available to download."));
      return;
    }
    const isId = language === 'id';
    const userName = localStorage.getItem('userName') || (isId ? 'Pengguna MOODUIT' : 'MOODUIT User');
    const periodLabel = filterBulan === 'semua' ? (isId ? 'Semua Waktu' : 'All Time') : getMonthName(filterBulan);
    const exportedAt = new Date().toLocaleString(isId ? 'id-ID' : 'en-US');
    const netCash = totalPemasukan - totalPengeluaran;

    const txRowsHtml = filteredTransactions.length > 0
      ? filteredTransactions.map((tx, idx) => {
          const isInc = tx.jenis === 'pemasukan';
          const nom = Number(String(tx.nominal).replace(/\D/g, "")) || 0;
          const walletObj = tx.wallet_id ? availableWallets.find(aw => String(aw.id) === String(tx.wallet_id)) : null;
          const walletName = walletObj?.name ? formatWalletName(walletObj.name) : (isId ? 'Kas Umum' : 'General Cash');
          const rowBg = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
          const typeColor = isInc ? '#047857' : '#B91C1C';
          return `
            <tr style="background:${rowBg};">
              <td style="border:1px solid #CBD5E1;padding:7px 8px;text-align:center;">${idx + 1}</td>
              <td style="border:1px solid #CBD5E1;padding:7px 10px;white-space:nowrap;">${escapeHtml(formatTanggalIndo(tx.tanggal))}</td>
              <td style="border:1px solid #CBD5E1;padding:7px 10px;">${escapeHtml(tx.catatan || tx.kategori || 'Transaksi')}</td>
              <td style="border:1px solid #CBD5E1;padding:7px 10px;">${escapeHtml(tx.kategori || '-')}</td>
              <td style="border:1px solid #CBD5E1;padding:7px 10px;">${escapeHtml(walletName)}</td>
              <td style="border:1px solid #CBD5E1;padding:7px 10px;text-align:center;font-weight:700;color:${typeColor};">${isInc ? (isId ? 'Pemasukan' : 'Income') : (isId ? 'Pengeluaran' : 'Expense')}</td>
              <td style="border:1px solid #CBD5E1;padding:7px 10px;text-align:right;font-weight:700;color:${typeColor};mso-number-format:'&quot;Rp &quot;#,##0';">${nom}</td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="7" style="border:1px solid #CBD5E1;padding:14px;text-align:center;color:#64748B;">${isId ? 'Tidak ada transaksi pada periode ini.' : 'No transactions in this period.'}</td></tr>`;

    const debtRowsHtml = debtsList.length > 0
      ? `
        <tr><td colspan="7" style="height:18px;border:none;"></td></tr>
        <tr>
          <td colspan="7" style="font-size:12pt;font-weight:800;color:#112F58;padding:6px 0;border:none;">
            ${isId ? 'CATATAN UTANG / KEWAJIBAN' : 'DEBT / LIABILITY RECORDS'}
          </td>
        </tr>
        <tr style="background:#112F58;color:#FFFFFF;font-weight:700;">
          <th style="border:1px solid #112F58;padding:8px;color:#FFFFFF;">No</th>
          <th colspan="2" style="border:1px solid #112F58;padding:8px;color:#FFFFFF;">${isId ? 'Nama / Pihak' : 'Name / Party'}</th>
          <th style="border:1px solid #112F58;padding:8px;color:#FFFFFF;">${isId ? 'Total Awal' : 'Initial Total'}</th>
          <th style="border:1px solid #112F58;padding:8px;color:#FFFFFF;">${isId ? 'Sisa Utang' : 'Remaining'}</th>
          <th style="border:1px solid #112F58;padding:8px;color:#FFFFFF;">${isId ? 'Jatuh Tempo' : 'Due Date'}</th>
          <th style="border:1px solid #112F58;padding:8px;color:#FFFFFF;">${isId ? 'Catatan' : 'Note'}</th>
        </tr>
        ${debtsList.map((d, idx) => `
          <tr style="background:${idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF'};">
            <td style="border:1px solid #CBD5E1;padding:7px 8px;text-align:center;">${idx + 1}</td>
            <td colspan="2" style="border:1px solid #CBD5E1;padding:7px 10px;">${escapeHtml(d.name)}</td>
            <td style="border:1px solid #CBD5E1;padding:7px 10px;text-align:right;mso-number-format:'&quot;Rp &quot;#,##0';">${Number(d.total_amount) || 0}</td>
            <td style="border:1px solid #CBD5E1;padding:7px 10px;text-align:right;color:#B91C1C;font-weight:700;mso-number-format:'&quot;Rp &quot;#,##0';">${Number(d.remaining_amount) || 0}</td>
            <td style="border:1px solid #CBD5E1;padding:7px 10px;text-align:center;">${escapeHtml(d.due_date || '-')}</td>
            <td style="border:1px solid #CBD5E1;padding:7px 10px;">${escapeHtml(d.note || '-')}</td>
          </tr>
        `).join('')}
      `
      : '';

    const htmlExcel = `<!doctype html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Laporan MOODUIT</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
  <style>
    body { font-family: Calibri, Arial, sans-serif; color: #0A192F; }
    table { border-collapse: collapse; width: 100%; }
  </style>
</head>
<body>
  <table>
    <colgroup>
      <col style="width:48px;" />
      <col style="width:120px;" />
      <col style="width:240px;" />
      <col style="width:130px;" />
      <col style="width:140px;" />
      <col style="width:110px;" />
      <col style="width:140px;" />
    </colgroup>
    <tr>
      <td colspan="7" style="background:#112F58;color:#FFFFFF;font-size:15pt;font-weight:800;padding:12px 14px;border:1px solid #112F58;">
        MOODUIT — ${escapeHtml(isId ? 'LAPORAN KEUANGAN & TRANSAKSI' : 'FINANCIAL & TRANSACTION REPORT')}
      </td>
    </tr>
    <tr>
      <td colspan="7" style="background:#F1F5F9;color:#334155;font-size:10pt;padding:8px 14px;border:1px solid #CBD5E1;">
        <strong>${escapeHtml(isId ? 'Pengguna' : 'User')}:</strong> ${escapeHtml(userName)} &nbsp;|&nbsp;
        <strong>${escapeHtml(isId ? 'Periode' : 'Period')}:</strong> ${escapeHtml(periodLabel)} &nbsp;|&nbsp;
        <strong>${escapeHtml(isId ? 'Diekspor' : 'Exported')}:</strong> ${escapeHtml(exportedAt)}
      </td>
    </tr>
    <tr><td colspan="7" style="height:10px;border:none;"></td></tr>
    <tr style="background:#112F58;color:#FFFFFF;font-weight:700;">
      <th style="border:1px solid #112F58;padding:9px 8px;color:#FFFFFF;text-align:center;">No</th>
      <th style="border:1px solid #112F58;padding:9px 10px;color:#FFFFFF;text-align:left;">${isId ? 'Tanggal' : 'Date'}</th>
      <th style="border:1px solid #112F58;padding:9px 10px;color:#FFFFFF;text-align:left;">${isId ? 'Keterangan' : 'Description'}</th>
      <th style="border:1px solid #112F58;padding:9px 10px;color:#FFFFFF;text-align:left;">${isId ? 'Kategori' : 'Category'}</th>
      <th style="border:1px solid #112F58;padding:9px 10px;color:#FFFFFF;text-align:left;">${isId ? 'Sumber/Tujuan' : 'Source/Destination'}</th>
      <th style="border:1px solid #112F58;padding:9px 10px;color:#FFFFFF;text-align:center;">${isId ? 'Jenis' : 'Type'}</th>
      <th style="border:1px solid #112F58;padding:9px 10px;color:#FFFFFF;text-align:right;">${isId ? 'Nominal' : 'Amount'}</th>
    </tr>
    ${txRowsHtml}
    <tr><td colspan="7" style="height:10px;border:none;"></td></tr>
    <tr style="background:#ECFDF5;">
      <td colspan="6" style="border:1px solid #CBD5E1;padding:8px 10px;text-align:right;font-weight:700;color:#047857;">${isId ? 'Total Pemasukan' : 'Total Income'}</td>
      <td style="border:1px solid #CBD5E1;padding:8px 10px;text-align:right;font-weight:800;color:#047857;mso-number-format:'&quot;Rp &quot;#,##0';">${totalPemasukan}</td>
    </tr>
    <tr style="background:#FEF2F2;">
      <td colspan="6" style="border:1px solid #CBD5E1;padding:8px 10px;text-align:right;font-weight:700;color:#B91C1C;">${isId ? 'Total Pengeluaran' : 'Total Expense'}</td>
      <td style="border:1px solid #CBD5E1;padding:8px 10px;text-align:right;font-weight:800;color:#B91C1C;mso-number-format:'&quot;Rp &quot;#,##0';">${totalPengeluaran}</td>
    </tr>
    <tr style="background:#112F58;color:#FFFFFF;">
      <td colspan="6" style="border:1px solid #112F58;padding:9px 10px;text-align:right;font-weight:800;color:#FFFFFF;">${isId ? 'Selisih Kas' : 'Net Cash Flow'}</td>
      <td style="border:1px solid #112F58;padding:9px 10px;text-align:right;font-weight:800;color:#FFFFFF;mso-number-format:'&quot;Rp &quot;#,##0';">${netCash}</td>
    </tr>
    ${debtRowsHtml}
  </table>
</body>
</html>`;

    const blob = new Blob(["\uFEFF" + htmlExcel], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `mooduit-laporan-${filterBulan}.xls`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(t("Laporan Excel berhasil diunduh.", "Excel report downloaded."));
  };

  return (
    <div className="w-full max-w-full px-4 pt-5 sm:pt-6 md:pt-8 mx-auto box-border overflow-x-hidden flex flex-col gap-4 pb-28 md:pb-8 relative riwayat-kunci-mati">
      <style>
        {`
          .riwayat-kunci-mati { width: 100% !important; max-width: 100vw !important; overflow-x: hidden !important; box-sizing: border-box !important; }
          @media (max-width: 768px) {
            .riwayat-teks-wrap { white-space: normal !important; word-wrap: break-word !important; width: 100% !important; display: block !important; }
          }
        `}
      </style>

      <div className="d-flex justify-content-between align-items-center mb-2">
        <div>
          <h4 className="fw-800 text-[#0A192F] dark:text-white font-bold text-2xl mb-1">{t('Riwayat Transaksi', 'Transaction History')}</h4>
          <p className="text-[#334155] dark:text-[#CBD5E1] text-xs font-medium mt-0 riwayat-teks-wrap">{t('Seluruh alur debit & kredit yang tersimpan pada aplikasi MOODUIT Anda.', 'All debit & credit flows stored in your MOODUIT application.')}</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full mb-2">
        <div className="relative w-full sm:flex-1 min-w-0">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#334155] dark:text-[#CBD5E1] flex items-center">
            <Search size={18} />
          </span>
          <input 
            type="text" 
            placeholder={t('Cari transaksi...', 'Search transactions...')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-11 bg-white dark:bg-slate-800 text-[#0A192F] dark:text-white border border-slate-200 dark:border-slate-700 rounded-2xl pl-11 pr-4 focus:border-[#112F58] dark:focus:border-[#B9AB8C] focus:outline-none transition-all placeholder-[#64748B] dark:placeholder-slate-400 text-sm font-semibold shadow-sm"
            style={{ borderRadius: '16px' }}
          />
        </div>
        
        <div className="grid grid-cols-2 sm:flex gap-2.5 shrink-0 w-full sm:w-auto relative">
          <div className="relative min-w-0">
            <button
              type="button"
              onClick={() => setIsMonthDropdownOpen(!isMonthDropdownOpen)}
              className="w-full sm:w-auto h-11 px-4 rounded-2xl shrink-0 inline-flex items-center justify-center gap-2 text-sm font-semibold whitespace-nowrap bg-white dark:bg-slate-800 text-[#112F58] dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-sm cursor-pointer outline-none transition-colors hover:border-[#112F58] hover:bg-slate-50 dark:hover:bg-slate-700"
              style={{ borderRadius: '16px' }}
            >
              <Calendar size={16} className="shrink-0 text-[#112F58] dark:text-slate-200" />
              <span className="truncate">{getMonthName(filterBulan)}</span>
            </button>

            <AnimatePresence>
              {isMonthDropdownOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsMonthDropdownOpen(false)} />
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="absolute top-full left-0 sm:left-auto sm:right-0 mt-2 w-full min-w-[160px] sm:min-w-[180px] bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-[#CBD5E1] dark:border-slate-700 z-[99999] overflow-hidden py-2"
                  >
                    <div
                      onClick={() => { setFilterBulan('semua'); setIsMonthDropdownOpen(false); }}
                      className={`px-4 py-3 text-sm font-bold cursor-pointer transition-colors ${filterBulan === 'semua' ? 'bg-[#112F58] text-white' : 'text-[#0A192F] dark:text-white hover:bg-[#112F58] hover:text-white'}`}
                    >
                      {t('Semua Waktu', 'All Time')}
                    </div>
                    {availableMonths.map(m => (
                      <div
                        key={m}
                        onClick={() => { setFilterBulan(m); setIsMonthDropdownOpen(false); }}
                        className={`px-4 py-3 text-sm font-bold cursor-pointer transition-colors ${filterBulan === m ? 'bg-[#112F58] text-white' : 'text-[#0A192F] dark:text-white hover:bg-[#112F58] hover:text-white'}`}
                      >
                        {getMonthName(m)}
                      </div>
                    ))}
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          <button
            type="button"
            onClick={() => { 
              setTempFilter(filterJenis); 
              if (filterJenis === 'pemasukan' || filterJenis.startsWith('inc:')) {
                setFilterTab('pemasukan');
              } else {
                setFilterTab('pengeluaran');
              }
              setIsFilterModalOpen(true); 
            }}
            className="w-full sm:w-auto h-11 px-4 rounded-2xl shrink-0 inline-flex items-center justify-center gap-2 text-sm font-semibold whitespace-nowrap bg-white dark:bg-slate-800 text-[#112F58] dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-sm cursor-pointer transition-colors hover:border-[#112F58] hover:bg-slate-50 dark:hover:bg-slate-700"
            style={{ borderRadius: '16px' }}
          >
            <Filter size={16} className="shrink-0 text-[#112F58] dark:text-slate-200" />
            <span>{t('Filter', 'Filter')}</span>
            {filterJenis !== 'semua' && <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse ml-0.5 shrink-0"></span>}
          </button>
        </div>
      </div>

      {filterJenis !== 'semua' && (
        <div className="d-flex align-items-center gap-2 mb-3 bg-[#112F58] border border-[#112F58] rounded-xl px-3.5 py-2 w-fit shadow-md">
          <span className="text-xs text-[#CBD5E1] font-semibold">{t('Filter:', 'Filter:')}</span>
          <span className="text-xs font-extrabold text-white">{getFilterLabel(filterJenis)}</span>
          <button 
            onClick={() => setFilterJenis('semua')} 
            className="p-1 hover:bg-white/20 rounded-full text-white border-0 bg-transparent cursor-pointer transition-all flex items-center justify-center"
          >
            <X size={14} strokeWidth={2.5} />
          </button>
        </div>
      )}

      <div className="w-full flex flex-col gap-2.5 mb-6">
        {filteredTransactions.length === 0 ? (
          <div className="w-full text-center py-8 px-4 rounded-2xl border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm">
            <div className="text-amber-700 dark:text-amber-300 mb-3 inline-flex align-items-center justify-center p-4 bg-amber-50 dark:bg-amber-950/50 rounded-full"><AlertCircle size={36} /></div>
            <h5 className="text-[#0A192F] dark:text-white font-bold text-base mb-1">{t('Data Kosong', 'No Data')}</h5>
            <p className="text-[#334155] dark:text-[#CBD5E1] text-xs font-medium max-w-sm mx-auto">{t('Tidak ada transaksi di bulan atau filter yang kamu pilih.', 'No transactions found for the selected month or filter.')}</p>
          </div>
        ) : (
          filteredTransactions.map((tx, i) => {
            const isPemasukan = tx.jenis === 'pemasukan';
            return (
              <motion.div
                key={tx.id}
                onClick={() => platformNativeEditFunction(tx)}
                className="w-full flex items-center gap-3 p-3.5 rounded-2xl overflow-hidden bg-white dark:bg-slate-800 shadow-sm border border-[#CBD5E1] dark:border-slate-700 box-border hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-all duration-200 cursor-pointer group"
                initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.05, 0.2) }}
              >
                <div className="w-10 h-10 rounded-xl shrink-0 flex items-center justify-center bg-slate-100 dark:bg-slate-700/80 pointer-events-none">
                  <CategoryIcon
                    category={tx.kategori}
                    type={tx.jenis}
                    strokeWidth={1.75}
                    className="w-5 h-5 text-[#112F58] dark:text-slate-200"
                  />
                </div>
                <div className="flex-1 min-w-0 pointer-events-none">
                  <p
                    className="text-xs sm:text-sm font-semibold truncate text-[#0A192F] dark:text-white m-0 leading-tight transition-colors"
                    style={{ fontSize: '13px' }}
                  >
                    {(() => {
                      const rawTitle = String(tx.catatan || tx.kategori || '').trim();
                      const walletInitMatch = rawTitle.match(/^(?:Saldo Awal|Tambah Dompet Aktif)\s*:\s*(.+)$/i);
                      if (walletInitMatch) {
                        return `${t('Saldo', 'Balance')} ${formatWalletName(walletInitMatch[1].trim())}`;
                      }
                      return rawTitle;
                    })()}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-[#CBD5E1] truncate mt-0.5 mb-0 block font-medium leading-tight">
                    {formatTanggalIndo(tx.tanggal)} • {tx.kategori}
                    {(() => {
                      const w = tx.wallet_id ? availableWallets.find(aw => String(aw.id) === String(tx.wallet_id)) : null;
                      return w ? ` • ${formatWalletName(w.name)}` : '';
                    })()}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex flex-col items-end whitespace-nowrap pointer-events-none">
                    <span className={`text-sm font-bold tabular-nums whitespace-nowrap ${isPemasukan ? 'text-[#047857] dark:text-[#34D399]' : 'text-[#B91C1C] dark:text-[#F87171]'}`}>
                      {isPemasukan ? '+' : '-'}Rp{Number(tx.nominal || 0).toLocaleString('id-ID')}
                    </span>
                    <span className={`text-[9px] font-bold px-2 py-0.5 mt-0.5 rounded-full whitespace-nowrap leading-tight ${isPemasukan ? 'bg-emerald-100 dark:bg-emerald-950/60 text-[#047857] dark:text-[#34D399]' : 'bg-red-100 dark:bg-red-950/60 text-[#B91C1C] dark:text-[#F87171]'}`}>
                      {isPemasukan ? t('PEMASUKAN', 'INCOME') : t('PENGELUARAN', 'EXPENSE')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      platformNativeDeleteFunction(tx.id, e);
                    }}
                    className="p-2 rounded-full shrink-0 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 transition-colors border-0 bg-transparent flex items-center justify-center cursor-pointer pointer-events-auto"
                    title={t('Hapus Transaksi', 'Delete Transaction')}
                    aria-label={t('Hapus Transaksi', 'Delete Transaction')}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </motion.div>
            );
          })
        )}
      </div>

      <div className="bg-[#112F58] text-white rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 shadow-lg border-0 mb-4">
        <div className="min-w-0">
          <h6 className="mb-2 text-[#CBD5E1] text-[11px] font-bold tracking-wider uppercase">
            {filterBulan === 'semua' ? t('TOTAL KAS SEMUA WAKTU', 'TOTAL CASH ALL TIME') : `${t('TOTAL KAS', 'TOTAL CASH')} ${getMonthName(filterBulan).toUpperCase()}`}
          </h6>
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <span className="text-[10px] text-[#CBD5E1] font-semibold uppercase tracking-wider block leading-none">{t('PENGELUARAN', 'EXPENSES')}</span>
              <span className="text-base font-bold tabular-nums text-white block mt-1">{totalFormat(totalPengeluaran)}</span>
            </div>
            <div>
              <span className="text-[10px] text-[#CBD5E1] font-semibold uppercase tracking-wider block leading-none">{t('PEMASUKAN', 'INCOME')}</span>
              <span className="text-base font-bold tabular-nums text-white block mt-1">{totalFormat(totalPemasukan)}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDownloadExcel}
          className="bg-[#B9AB8C] hover:bg-[#a89979] text-[#0A192F] font-semibold text-sm px-5 py-3 rounded-xl inline-flex items-center justify-center gap-2 shrink-0 transition-colors border-0 cursor-pointer shadow-sm"
        >
          <Download size={16} /> {t('Download Laporan', 'Download Report')}
        </button>
      </div>

      {/* EDIT MODAL DIALOG CONTAINER */}
      <AnimatePresence>
        {isEditModalOpen && (
          <div className="fixed inset-0 z-[99999] flex items-end sm:items-center justify-center bg-[#112F58]/40 backdrop-blur-sm p-0 sm:p-4 transition-all duration-300">
            <motion.div 
              className="absolute inset-0 bg-[#112F58]/20" 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} 
              onClick={() => setIsEditModalOpen(false)} 
            />
            
            <motion.div 
              className="bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 w-full max-w-md sm:rounded-[2.5rem] rounded-t-[2.5rem] shadow-2xl overflow-hidden flex flex-col relative z-10 max-h-[90vh]"
              initial={{ y: "100%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "100%", opacity: 0 }} transition={{ type: "spring", damping: 25, stiffness: 300 }}
            >
              <div className="shrink-0 p-4 sm:p-6 pb-3 flex justify-between items-center border-b border-[#CBD5E1] dark:border-slate-700">
                <h2 className="text-[#0A192F] dark:text-white text-lg sm:text-xl font-extrabold tracking-wide m-0">{t('Edit Transaksi', 'Edit Transaction')}</h2>
                <button 
                  type="button"
                  aria-label={t('Tutup', 'Close')}
                  onClick={() => setIsEditModalOpen(false)} 
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: '9999px' }}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              <div className="flex-1 p-4 sm:p-6 space-y-4 sm:space-y-6 overflow-y-auto no-scrollbar" style={{ scrollbarWidth: 'none' }}>
                
                {/* TOGGLE PENGELUARAN / PEMASUKAN PERSIS GAMBAR 1 */}
                <div>
                  <label className="text-[#334155] dark:text-[#CBD5E1] text-[10px] font-bold uppercase tracking-widest block mb-1.5 px-1 font-sans">
                    {t('Jenis Transaksi', 'Transaction Type')}
                  </label>
                  <div className="flex w-full bg-white dark:bg-slate-800 rounded-xl overflow-hidden border border-[#CBD5E1] dark:border-slate-700 shadow-sm">
                    <button 
                      type="button"
                      onClick={() => {
                        setEditJenis("pengeluaran");
                        setEditKategori("Kebutuhan");
                      }}
                      className={`flex-1 py-3 sm:py-3.5 text-xs sm:text-sm font-bold transition-all duration-200 border-0 cursor-pointer rounded-l-xl rounded-r-none border-r border-[#CBD5E1] dark:border-slate-700 ${
                        editJenis === "pengeluaran" 
                          ? "bg-[#112F58] text-white" 
                          : "bg-white text-[#334155] hover:bg-slate-50 dark:bg-slate-800 dark:text-[#CBD5E1]"
                      }`}
                    >
                      {t('Pengeluaran', 'Expenses')}
                    </button>
                    <button 
                      type="button"
                      onClick={() => {
                        setEditJenis("pemasukan");
                        setEditKategori("Gaji");
                      }}
                      className={`flex-1 py-3 sm:py-3.5 text-xs sm:text-sm font-bold transition-all duration-200 border-0 cursor-pointer rounded-r-xl rounded-l-none ${
                        editJenis === "pemasukan" 
                          ? "bg-[#112F58] text-white" 
                          : "bg-white text-[#334155] hover:bg-slate-50 dark:bg-slate-800 dark:text-[#CBD5E1]"
                      }`}
                    >
                      {t('Pemasukan', 'Income')}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-[#334155] dark:text-[#CBD5E1] text-[10px] sm:text-[11px] font-bold uppercase tracking-widest mb-1 sm:mb-2 block px-1">{t('Jumlah Nominal', 'Total Nominal')}</label>
                  <div
                    className="relative flex items-center gap-2 sm:gap-3 px-4 sm:px-5 bg-slate-50 dark:bg-[#0F172A] border border-[#CBD5E1] dark:border-slate-600 rounded-xl sm:rounded-2xl overflow-hidden focus-within:border-[#112F58] dark:focus-within:border-sky-400 transition-all duration-300"
                    style={{ overflowWrap: 'normal', wordBreak: 'normal' }}
                  >
                    <span
                      className={`whitespace-nowrap shrink-0 inline-flex items-center leading-none text-xl sm:text-2xl font-bold select-none ${editJenis === "pengeluaran" ? "text-[#B91C1C] dark:text-[#F87171]" : "text-[#047857] dark:text-[#34D399]"}`}
                      style={{ overflowWrap: 'normal', wordBreak: 'normal' }}
                    >
                      Rp
                    </span>
                    <input 
                      type="text" 
                      inputMode="numeric"
                      value={editNominal}
                      onChange={(e) => {
                        const cleanValue = e.target.value.replace(/\D/g, "");
                        setEditNominal(cleanValue ? Number(cleanValue).toLocaleString('id-ID') : "");
                      }}
                      placeholder="0"
                      className={`min-w-0 flex-1 w-full bg-transparent py-3 sm:py-5 px-0 text-2xl sm:text-4xl font-extrabold leading-none focus:outline-none placeholder-[#334155] dark:placeholder-[#CBD5E1] border-0 ${editJenis === "pengeluaran" ? "text-[#B91C1C] dark:text-[#F87171]" : "text-[#047857] dark:text-[#34D399]"}`} 
                    />
                  </div>
                </div>

                {/* GRID KATEGORI EDIT MODAL */}
                <div>
                  <label className="text-[#334155] dark:text-[#CBD5E1] text-[10px] sm:text-[11px] font-bold uppercase tracking-widest mb-2 sm:mb-3 block px-1">{t('Pilih Kategori', 'Select Category')}</label>
                  <div className="grid grid-cols-3 gap-2 sm:gap-3 group-kategori">
                    {kategoriAktif.map((kat) => (
                      <button 
                        key={kat.id}
                        type="button"
                        onClick={() => setEditKategori(kat.id)}
                        className={`flex flex-col items-center justify-center gap-1 sm:gap-2 p-2.5 sm:p-3.5 rounded-xl border-2 transition-all duration-150 cursor-pointer group ${
                          editKategori === kat.id 
                            ? "bg-[#112F58] border-[#112F58] text-white shadow-md" 
                            : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-[#0A192F] dark:text-white hover:!border-[#112F58] hover:bg-[#112F58]/5 dark:hover:!border-[#B9AB8C] dark:hover:bg-[#B9AB8C]/10"
                        }`}
                      >
                        <CategoryIcon
                          category={kat.id}
                          type={editJenis}
                          strokeWidth={1.75}
                          className={`w-5 h-5 shrink-0 transition-colors ${
                            editKategori === kat.id
                              ? 'text-white'
                              : 'text-[#112F58] dark:text-slate-200 group-hover:text-[#112F58] dark:group-hover:text-[#B9AB8C]'
                          }`}
                        />
                        <span className={`text-[9px] sm:text-[10px] text-center font-extrabold leading-tight break-words uppercase transition-colors ${
                          editKategori === kat.id ? 'text-white' : 'text-[#334155] dark:text-[#CBD5E1] group-hover:text-[#112F58] dark:group-hover:text-white'
                        }`}>
                          {kat.id}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="text-[#334155] dark:text-[#CBD5E1] text-[10px] sm:text-[11px] font-bold uppercase tracking-widest mb-1 sm:mb-2 block px-1">{t('Tanggal', 'Date')}</label>
                    <input 
                      type="date" 
                      value={editTanggal} 
                      onChange={(e) => setEditTanggal(e.target.value)} 
                      className="w-full bg-slate-50 dark:bg-[#0F172A] text-[#0A192F] dark:text-white border border-[#CBD5E1] dark:border-slate-600 rounded-lg sm:rounded-xl p-2.5 sm:p-3.5 text-xs sm:text-sm font-semibold focus:border-[#112F58] dark:focus:border-sky-400 focus:outline-none transition-all cursor-pointer" 
                    />
                  </div>
                  <div>
                    <label className="text-[#334155] dark:text-[#CBD5E1] text-[10px] sm:text-[11px] font-bold uppercase tracking-widest mb-1 sm:mb-2 block px-1">{t('Catatan', 'Notes')}</label>
                    <input 
                      type="text" 
                      value={editCatatan} 
                      onChange={(e) => setEditCatatan(e.target.value)} 
                      placeholder={editJenis === 'pemasukan'
                        ? t('Misal: Gaji bulan ini...', 'E.g., Monthly salary...')
                        : t('Misal: Makan siang...', 'E.g., Lunch...')} 
                      className="w-full bg-slate-50 dark:bg-[#0F172A] text-[#0A192F] dark:text-white border border-[#CBD5E1] dark:border-slate-600 rounded-lg sm:rounded-xl p-2.5 sm:p-3.5 text-xs sm:text-sm font-semibold focus:border-[#112F58] dark:focus:border-sky-400 focus:outline-none transition-all placeholder-[#334155] dark:placeholder-[#CBD5E1]" 
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[#334155] dark:text-[#CBD5E1] text-[10px] sm:text-[11px] font-bold uppercase tracking-widest mb-1 sm:mb-2 block px-1">
                    {t('SUMBER / TUJUAN DANA', 'SOURCE / DESTINATION')}
                  </label>
                  <select
                    value={editWalletId}
                    onChange={(e) => setEditWalletId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#0F172A] text-[#0A192F] dark:text-white border border-[#CBD5E1] dark:border-slate-600 rounded-lg sm:rounded-xl p-2.5 sm:p-3.5 text-xs sm:text-sm font-semibold focus:border-[#112F58] dark:focus:border-sky-400 focus:outline-none transition-all cursor-pointer"
                  >
                    <option value="">{t('Kas Umum (Saldo Utama)', 'General Cash (Main Balance)')}</option>
                    {availableWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {`${formatWalletName(w.name)} — Rp ${Number(w.current_balance ?? w.initial_balance ?? 0).toLocaleString('id-ID')}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="shrink-0 p-4 sm:p-6 pt-3 sm:pt-4 bg-white dark:bg-slate-900 border-t border-[#CBD5E1] dark:border-slate-700 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (!transaksiDiedit?.id) return;
                    const targetId = transaksiDiedit.id;
                    setIsEditModalOpen(false);
                    setTransaksiDiedit(null);
                    platformNativeDeleteFunction(targetId);
                  }}
                  className="px-4 py-3 sm:py-4 rounded-xl sm:rounded-2xl bg-red-50 dark:bg-red-950/40 text-[#B91C1C] dark:text-[#F87171] border border-red-200 dark:border-red-900/50 hover:bg-red-100 dark:hover:bg-red-900/60 font-bold text-sm sm:text-base transition-all inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                >
                  <Trash2 size={18} />
                  <span>{t('Hapus', 'Delete')}</span>
                </button>
                <button 
                  type="button"
                  className="flex-1 py-3 sm:py-4 rounded-xl sm:rounded-2xl bg-[#112F58] text-white font-bold text-sm sm:text-lg shadow-lg hover:bg-[#0c2240] active:scale-95 transition-all flex items-center justify-center gap-2 border-0 cursor-pointer"
                  onClick={handleSimpanEdit}
                >
                  <Edit2 size={18} strokeWidth={2.5} />
                  <span>{t('Simpan Perubahan', 'Save Changes')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DELETE TRANSACTION CONFIRMATION */}
      <AnimatePresence>
        {transactionToDelete && (
          <motion.div
            className="fixed inset-0 z-[100000] flex items-center justify-center bg-[#112F58]/55 backdrop-blur-sm p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="presentation"
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) closeDeleteConfirmation();
            }}
          >
            <motion.div
              className="relative w-full max-w-[430px] overflow-hidden rounded-[28px] bg-white border border-[#CBD5E1] dark:border-slate-700 shadow-2xl dark:bg-slate-900"
              initial={{ opacity: 0, scale: 0.92, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: 'spring', damping: 25, stiffness: 320 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-transaction-title"
              aria-describedby="delete-transaction-description"
              onPointerDown={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                onClick={closeDeleteConfirmation}
                disabled={isDeletingTransaction}
                className="absolute right-4 top-4 z-10 w-9 h-9 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0 disabled:cursor-not-allowed"
                style={{ borderRadius: '9999px' }}
                aria-label={t('Tutup konfirmasi hapus', 'Close delete confirmation')}
              >
                <X size={20} strokeWidth={2.3} />
              </button>

              <div className="px-5 pb-5 pt-7 text-center sm:px-7 sm:pb-7 sm:pt-8">
                <motion.div
                  className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-[#B91C1C] dark:text-[#F87171] ring-1 ring-red-200 dark:bg-red-950/40 dark:ring-red-900/50"
                  initial={{ rotate: -8, scale: 0.8 }}
                  animate={{ rotate: 0, scale: 1 }}
                  transition={{ delay: 0.08, type: 'spring', stiffness: 350 }}
                >
                  <Trash2 size={30} strokeWidth={2.2} />
                </motion.div>

                <h2 id="delete-transaction-title" className="mb-2 text-xl font-extrabold text-[#0A192F] dark:text-white sm:text-2xl">
                  {t('Hapus Transaksi?', 'Delete Transaction?')}
                </h2>
                <p id="delete-transaction-description" className="mx-auto mb-5 max-w-sm text-sm leading-relaxed text-[#334155] dark:text-[#CBD5E1]">
                  {t(
                    'Pastikan transaksi ini memang ingin dihapus. Data yang sudah dihapus tidak dapat dikembalikan.',
                    'Make sure you want to delete this transaction. Deleted data cannot be restored.'
                  )}
                </p>

                <div className="mb-5 rounded-2xl border border-[#CBD5E1] dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] p-4 text-left shadow-sm">
                  <div className="flex min-w-0 items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="mb-1 truncate text-sm font-extrabold text-[#0A192F] dark:text-white">
                        {transactionToDelete.catatan || transactionToDelete.kategori || t('Transaksi', 'Transaction')}
                      </p>
                      <p className="mb-0 text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">
                        {[transactionToDelete.kategori, formatTanggalIndo(transactionToDelete.tanggal)].filter(Boolean).join(' • ')}
                      </p>
                    </div>
                    <span className={`shrink-0 text-sm font-extrabold ${transactionToDelete.jenis === 'pemasukan' ? 'text-[#047857] dark:text-[#34D399]' : 'text-[#B91C1C] dark:text-[#F87171]'}`}>
                      {transactionToDelete.jenis === 'pemasukan' ? '+' : '-'}Rp {Number(transactionToDelete.nominal || 0).toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={closeDeleteConfirmation}
                    disabled={isDeletingTransaction}
                    className="min-h-12 rounded-xl border border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-slate-800 px-4 py-3 text-sm font-extrabold text-[#0A192F] dark:text-white cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed"
                  >
                    {t('Batal', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={confirmDeleteTransaction}
                    disabled={isDeletingTransaction}
                    className="flex min-h-12 items-center justify-center gap-2 rounded-xl border-0 bg-red-600 px-4 py-3 text-sm font-extrabold text-white shadow-lg shadow-red-600/20 transition-all hover:bg-red-700 active:scale-[0.98] disabled:cursor-wait cursor-pointer"
                  >
                    <Trash2 size={17} />
                    {isDeletingTransaction ? t('Menghapus...', 'Deleting...') : t('Hapus', 'Delete')}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isFilterModalOpen && (
          <div className="fixed inset-0 z-[99999] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4 transition-all duration-300">
            <motion.div
              initial={{ opacity: 0, y: 100 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 100 }}
              className="bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 rounded-t-3xl sm:rounded-3xl w-full max-w-md flex flex-col shadow-2xl overflow-hidden relative z-10 max-h-[90vh]"
            >
              <div className="shrink-0 p-4 sm:p-6 pb-3 flex justify-between items-center border-b border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-900">
                <h2 className="text-[#0A192F] dark:text-white text-lg sm:text-xl font-extrabold tracking-wide m-0">{t('Filter', 'Filter')}</h2>
                <button
                  type="button"
                  aria-label={t('Tutup', 'Close')}
                  onClick={() => setIsFilterModalOpen(false)}
                  className="w-8 h-8 p-0 bg-transparent border-0 text-slate-500 dark:text-slate-300 rounded-full transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-red-50 hover:text-red-600 active:bg-red-100 active:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer flex items-center justify-center shrink-0"
                  style={{ borderRadius: '9999px' }}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>
              
              <div className="flex-1 p-4 sm:p-6 space-y-4 sm:space-y-6 overflow-y-auto no-scrollbar" style={{ scrollbarWidth: 'none' }}>
                
                {/* TOGGLE PENGELUARAN / PEMASUKAN FILTER */}
                <div>
                  <label className="text-[11px] font-extrabold text-[#334155] dark:text-[#CBD5E1] block mb-3">{t('Tipe Transaksi', 'Transaction Type')}</label>
                  <div className="flex w-full bg-white dark:bg-slate-800 rounded-xl overflow-hidden border border-[#CBD5E1] dark:border-slate-700 shadow-sm">
                    <button 
                      onClick={() => { setFilterTab('pengeluaran'); setTempFilter('pengeluaran'); }}
                      className={`flex-1 py-3 sm:py-3.5 text-xs sm:text-sm font-bold transition-all duration-200 border-0 cursor-pointer rounded-l-xl rounded-r-none border-r border-[#CBD5E1] dark:border-slate-700 ${
                        filterTab === 'pengeluaran' 
                          ? "bg-[#112F58] text-white" 
                          : "bg-white text-[#334155] hover:bg-slate-50 dark:bg-slate-800 dark:text-[#CBD5E1]"
                      }`}
                    >
                      {t('Pengeluaran', 'Expenses')}
                    </button>
                    <button 
                      onClick={() => { setFilterTab('pemasukan'); setTempFilter('pemasukan'); }}
                      className={`flex-1 py-3 sm:py-3.5 text-xs sm:text-sm font-bold transition-all duration-200 border-0 cursor-pointer rounded-r-xl rounded-l-none ${
                        filterTab === 'pemasukan' 
                          ? "bg-[#112F58] text-white" 
                          : "bg-white text-[#334155] hover:bg-slate-50 dark:bg-slate-800 dark:text-[#CBD5E1]"
                      }`}
                    >
                      {t('Pemasukan', 'Income')}
                    </button>
                  </div>
                </div>

                {/* GRID KATEGORI FILTER MODAL */}
                <div>
                  <label className="text-[11px] font-extrabold text-[#334155] dark:text-[#CBD5E1] block mb-3">
                    {filterTab === 'pengeluaran' ? t('Kategori Pengeluaran', 'Expense Categories') : t('Kategori Pemasukan', 'Income Categories')}
                  </label>
                  <div className="grid grid-cols-3 gap-2 sm:gap-3 group-kategori">
                    {(filterTab === 'pengeluaran' ? kategoriPengeluaran : kategoriPemasukan).map((cat) => {
                      const isActive = tempFilter === (filterTab === 'pengeluaran' ? `exp:${cat.id}` : `inc:${cat.id}`);
                      return (
                        <button 
                          key={cat.id} 
                          onClick={() => setTempFilter(filterTab === 'pengeluaran' ? `exp:${cat.id}` : `inc:${cat.id}`)} 
                          className={`flex flex-col items-center justify-center gap-1 sm:gap-2 p-2.5 sm:p-3.5 rounded-xl border transition-all duration-150 cursor-pointer group ${
                            isActive 
                              ? 'bg-[#112F58] border-[#112F58] text-white shadow-md scale-[1.02]' 
                              : 'bg-white dark:bg-slate-800 border-[#CBD5E1] dark:border-slate-600 text-[#0A192F] dark:text-white hover:border-[#112F58] hover:bg-[#112F58]/5 dark:hover:border-[#B9AB8C] dark:hover:bg-[#B9AB8C]/10'
                          }`}
                        >
                          <CategoryIcon
                            category={cat.id}
                            type={filterTab}
                            strokeWidth={1.75}
                            className={`w-5 h-5 shrink-0 transition-colors ${
                              isActive
                                ? 'text-white'
                                : 'text-[#112F58] dark:text-slate-200 group-hover:text-[#112F58] dark:group-hover:text-[#B9AB8C]'
                            }`}
                          />
                          <span className={`text-[9px] sm:text-[10px] text-center font-extrabold leading-tight break-words uppercase transition-colors ${
                            isActive ? 'text-white' : 'text-[#334155] dark:text-[#CBD5E1] group-hover:text-[#112F58] dark:group-hover:text-white'
                          }`}>
                            {cat.id}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              
              {/* FOOTER */}
              <div className="shrink-0 p-4 sm:p-6 pt-3 sm:pt-4 bg-white dark:bg-slate-900 flex gap-3 border-t border-[#CBD5E1] dark:border-slate-700">
                <button onClick={() => setTempFilter('semua')} className="flex-1 py-3 sm:py-4 bg-slate-100 dark:bg-slate-800 text-[#0A192F] dark:text-white border border-[#CBD5E1] dark:border-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl sm:rounded-2xl font-bold text-base sm:text-lg cursor-pointer transition-colors">{t('Reset', 'Reset')}</button>
                <button onClick={() => { setFilterJenis(tempFilter); setIsFilterModalOpen(false); }} className="flex-1 py-3 sm:py-4 bg-[#112F58] hover:bg-[#0c2240] text-white rounded-xl sm:rounded-2xl font-bold text-base sm:text-lg border-0 cursor-pointer transition-colors shadow-lg">{t('Terapkan', 'Apply')}</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
