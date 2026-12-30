import { authFetch } from './authFetch';

export async function fetchUserStreak(user_email?: string): Promise<{
  current_streak: number;
  streakCount: number;
  last_active_date: string;
  lost_streak: number;
  restore_count: number;
  last_restore_month: string;
  streakActive: boolean;
  streakIncreasedToday: boolean;
}> {
  try {
    if (!user_email) return { current_streak: 0, streakCount: 0, last_active_date: '', lost_streak: 0, restore_count: 0, last_restore_month: '', streakActive: false, streakIncreasedToday: false };
    const todayLocal = new Date().toLocaleDateString('en-CA');
    const response = await authFetch(`/api/users/streak?email=${encodeURIComponent(user_email)}&clientLocalDate=${todayLocal}`, { credentials: 'include' });
    if (!response.ok) {
      return { current_streak: 0, streakCount: 0, last_active_date: '', lost_streak: 0, restore_count: 0, last_restore_month: '', streakActive: false, streakIncreasedToday: false };
    }
    const data = await response.json();
    return {
      current_streak: Number(data.current_streak ?? data.streakCount) || 0,
      streakCount: Number(data.streakCount ?? data.current_streak) || 0,
      last_active_date: String(data.last_active_date || ''),
      lost_streak: Number(data.lost_streak) || 0,
      restore_count: Number(data.restore_count) || 0,
      last_restore_month: String(data.last_restore_month || ''),
      streakActive: Boolean(data.streakActive),
      streakIncreasedToday: Boolean(data.streakIncreasedToday)
    };
  } catch (err) {
    return { current_streak: 0, streakCount: 0, last_active_date: '', lost_streak: 0, restore_count: 0, last_restore_month: '', streakActive: false, streakIncreasedToday: false };
  }
}

export async function restoreStreak(user_email: string): Promise<{ success: boolean; message?: string; data?: any; error?: string }> {
  try {
    if (!user_email) return { success: false, error: "Email is required" };
    const todayLocal = new Date().toLocaleDateString('en-CA');
    const response = await authFetch('/api/streak/restore', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: user_email, clientLocalDate: todayLocal })
    });
    const data = await response.json();
    if (!response.ok) {
      return { success: false, error: data.error || data.message || "Gagal memulihkan streak" };
    }
    return { success: true, message: data.message, data };
  } catch (err: any) {
    return { success: false, error: err.message || "Network error" };
  }
}

export function mapDBToFrontend(dt: any): any {
  const categoryIcons: { [key: string]: string } = {
    "Kebutuhan Pokok": "🛒",
    "Transportasi": "🚗",
    "Hiburan": "🎬",
    "Makan & Minum": "☕",
    "Kesehatan": "🏥",
    "Pendidikan": "🎓",
    "Tagihan": "💡",
    "Belanja": "🛍️",
    "Lainnya": "🧾",
    "Gaji & Upah": "💼",
    "Bonus & THR": "🎁",
    "Hasil Usaha": "📈",
    "Investasi": "🪙",
    "Pemberian": "🤝",
    "Saldo Awal Dompet": "💳"
  };

  const cat = dt.category || "Lainnya";
  const icon = categoryIcons[cat] || "🧾";
  const isWalletInit = Boolean(Number(dt.is_wallet_init) === 1 || dt.is_wallet_init === true || cat === "Saldo Awal Dompet");

  return {
    id: dt.id,
    nominal: Number(dt.amount) || 0,
    jenis: dt.type === 'income' ? 'pemasukan' : 'pengeluaran',
    kategori: cat,
    catatan: dt.description || '',
    tanggal: dt.created_at ? dt.created_at.split('T')[0] : new Date().toLocaleDateString('en-CA'),
    recorded_at: dt.recorded_at || '',
    icon: icon,
    wallet_id: dt.wallet_id || null,
    is_wallet_init: isWalletInit,
    currentStreak: dt.currentStreak,
    streakIncreasedToday: dt.streakIncreasedToday
  };
}

export function mapFrontendToDB(ft: any): any {
  const isWalletInit = Boolean(ft.is_wallet_init || ft.kategori === "Saldo Awal Dompet");
  return {
    id: ft.id ? String(ft.id) : undefined,
    amount: Number(ft.nominal) || 0,
    type: ft.jenis === 'pemasukan' ? 'income' : 'expense',
    category: ft.kategori || 'Lainnya',
    description: ft.catatan || '',
    created_at: ft.tanggal || new Date().toLocaleDateString('en-CA'),
    wallet_id: ft.wallet_id || null,
    is_wallet_init: isWalletInit ? 1 : 0
  };
}

export interface SafeFetchResult<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  rawText: string;
}

export async function safeFetchJson<T = any>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeFetchResult<T>> {
  try {
    const res = await authFetch(input, init);
    const rawText = await res.text();
    let parsed: any = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    }
    if (!res.ok) {
      const serverErr =
        parsed?.error ||
        parsed?.message ||
        (rawText && rawText.trim().length < 220 ? rawText.trim() : `Server error (${res.status})`);
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: String(serverErr),
        rawText,
      };
    }
    if (rawText && parsed === null) {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: 'Respons server bukan JSON valid. Silakan coba lagi.',
        rawText,
      };
    }
    return { ok: true, status: res.status, data: parsed, error: null, rawText };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err?.message || 'Koneksi ke server gagal.',
      rawText: '',
    };
  }
}

function getTxCacheKey(email?: string): string {
  const clean = String(email || '').trim().toLowerCase();
  return clean ? `mooduit_tx_cache_${clean}` : 'mooduit_tx_cache_guest';
}

export function loadLocalTransactions(user_email?: string): any[] {
  if (!user_email) return [];
  try {
    const raw = localStorage.getItem(getTxCacheKey(user_email));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalTransactions(user_email: string | undefined, list: any[]) {
  if (!user_email) return;
  try {
    localStorage.setItem(getTxCacheKey(user_email), JSON.stringify(Array.isArray(list) ? list : []));
  } catch {
    // Ignore storage quota errors
  }
}

export interface TransactionsFetchResult {
  ok: boolean;
  status: number;
  error: string | null;
  transactions: any[];
  fromCache: boolean;
}

export async function fetchAllTransactionsResult(user_email?: string): Promise<TransactionsFetchResult> {
  const cleanEmail = String(user_email || '').trim().toLowerCase();
  if (!cleanEmail) {
    return { ok: true, status: 200, error: null, transactions: [], fromCache: false };
  }
  const res = await safeFetchJson<any[]>(`/api/transactions?user_email=${encodeURIComponent(cleanEmail)}`, {
    credentials: 'include',
    headers: { 'user-email': cleanEmail },
  });
  if (!res.ok || !Array.isArray(res.data)) {
    const errorMsg = res.error || 'Gagal memuat riwayat transaksi dari server.';
    console.error('[Transactions] Request ditolak/gagal:', { status: res.status, error: errorMsg });
    return {
      ok: false,
      status: res.status,
      error: errorMsg,
      transactions: loadLocalTransactions(cleanEmail),
      fromCache: true,
    };
  }
  const mapped = res.data.map(mapDBToFrontend);
  saveLocalTransactions(cleanEmail, mapped);
  return { ok: true, status: res.status, error: null, transactions: mapped, fromCache: false };
}

export async function fetchAllTransactions(user_email?: string): Promise<any[]> {
  const result = await fetchAllTransactionsResult(user_email);
  return result.transactions;
}

export async function insertTransaction(tx: any, user_email?: string): Promise<any> {
  const cleanEmail = String(user_email || '').trim().toLowerCase();
  if (!cleanEmail) return tx;
  const dbPayload = {
    ...mapFrontendToDB(tx),
    user_email: cleanEmail,
    clientLocalDate: new Date().toLocaleDateString('en-CA')
  };
  const res = await safeFetchJson<any>('/api/transactions', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'user-email': cleanEmail },
    body: JSON.stringify(dbPayload)
  });
  const savedTx = res.ok && res.data ? mapDBToFrontend(res.data) : { ...tx, id: tx.id || `local_${Date.now()}` };
  if (!res.ok) {
    console.error('[Transactions] Gagal menyimpan transaksi ke DB:', { status: res.status, error: res.error });
    if (res.status === 401 || res.status === 403) {
      return savedTx;
    }
  }
  const current = loadLocalTransactions(cleanEmail).filter((item) => String(item.id) !== String(savedTx.id));
  saveLocalTransactions(cleanEmail, [savedTx, ...current]);
  if (res.ok && res.data?.createdWallet && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('walletsUpdated'));
  }
  return savedTx;
}

export async function updateTransactionDB(id: string | number, tx: any, user_email?: string): Promise<any> {
  const cleanEmail = String(user_email || '').trim().toLowerCase();
  if (!cleanEmail) return tx;
  const dbPayload = { ...mapFrontendToDB(tx), user_email: cleanEmail };
  const res = await safeFetchJson<any>(`/api/transactions/${encodeURIComponent(String(id))}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'user-email': cleanEmail },
    body: JSON.stringify(dbPayload)
  });
  const updatedTx = res.ok && res.data ? mapDBToFrontend(res.data) : { ...tx, id };
  if (!res.ok) {
    console.error('[Transactions] Gagal memperbarui transaksi di DB:', { status: res.status, error: res.error });
    if (res.status === 401 || res.status === 403) {
      return updatedTx;
    }
  }
  const current = loadLocalTransactions(cleanEmail).map((item) =>
    String(item.id) === String(id) ? updatedTx : item
  );
  saveLocalTransactions(cleanEmail, current);
  return updatedTx;
}

export async function deleteTransactionDB(id: string | number, user_email?: string): Promise<boolean> {
  const cleanEmail = String(user_email || '').trim().toLowerCase();
  if (!cleanEmail) return false;
  const res = await safeFetchJson<any>(`/api/transactions/${encodeURIComponent(String(id))}?user_email=${encodeURIComponent(cleanEmail)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'user-email': cleanEmail },
  });
  if (!res.ok) {
    console.error('[Transactions] Gagal menghapus transaksi di DB:', { status: res.status, error: res.error });
    return false;
  }
  const current = loadLocalTransactions(cleanEmail).filter((item) => String(item.id) !== String(id));
  saveLocalTransactions(cleanEmail, current);
  return !!res.data?.success;
}

export async function fetchBudgetPlan(user_email?: string): Promise<any | null> {
  try {
    if (!user_email) return null;
    const response = await authFetch(`/api/budgets?user_email=${encodeURIComponent(user_email)}`, { credentials: 'include' });
    if (!response.ok) throw new Error('Failed to fetch budget');
    const budget = await response.json();
    if (!budget) return null;
    const totalIncome = Number(budget.total_income) || 0;
    const needsPct = Number(budget.needs_pct) > 0 ? Number(budget.needs_pct) : 50;
    const wantsPct = Number(budget.wants_pct) > 0 ? Number(budget.wants_pct) : 30;
    const savingsPct = Number(budget.savings_pct) > 0 ? Number(budget.savings_pct) : Math.max(0, 100 - needsPct - wantsPct);
    return {
      pendapatan: String(totalIncome),
      hasilBudget: {
        kebutuhan: Number(budget.limit_50) || Math.round((totalIncome * needsPct) / 100),
        keinginan: Number(budget.limit_30) || Math.round((totalIncome * wantsPct) / 100),
        tabungan: Number(budget.limit_20) || Math.round((totalIncome * savingsPct) / 100),
      },
      needsPct,
      wantsPct,
      savingsPct,
      activeMode: budget.active_mode || 'formula_50_30_20'
    };
  } catch (err) {
    console.error("Error fetching budget plan from DB:", err);
    return null;
  }
}

export async function saveBudgetPlanDB(
  pendapatan: number,
  user_email?: string,
  options?: { needsPct?: number; wantsPct?: number; savingsPct?: number; activeMode?: 'formula_50_30_20' | 'custom_budget' }
): Promise<any> {
  try {
    if (!user_email) throw new Error('user_email is required');
    const needsPct = options?.needsPct ?? 50;
    const wantsPct = options?.wantsPct ?? 30;
    const savingsPct = options?.savingsPct ?? 20;
    const activeMode = options?.activeMode ?? 'formula_50_30_20';
    const limitNeeds = Math.round((pendapatan * needsPct) / 100);
    const limitWants = Math.round((pendapatan * wantsPct) / 100);
    const limitSavings = Math.round((pendapatan * savingsPct) / 100);

    const payload = {
      user_email,
      total_income: pendapatan,
      limit_50: limitNeeds,
      limit_30: limitWants,
      limit_20: limitSavings,
      needs_pct: needsPct,
      wants_pct: wantsPct,
      savings_pct: savingsPct,
      active_mode: activeMode,
    };
    const response = await authFetch('/api/budgets', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error('Failed to save budget plan');
    const budget = await response.json();
    const saved = {
      pendapatan: String(budget.total_income),
      hasilBudget: {
        kebutuhan: Number(budget.limit_50) || limitNeeds,
        keinginan: Number(budget.limit_30) || limitWants,
        tabungan: Number(budget.limit_20) || limitSavings,
      },
      needsPct: Number(budget.needs_pct) || needsPct,
      wantsPct: Number(budget.wants_pct) || wantsPct,
      savingsPct: Number(budget.savings_pct) || savingsPct,
      activeMode: (budget.active_mode || activeMode) as 'formula_50_30_20' | 'custom_budget',
    };
    try {
      localStorage.setItem('mooduit_active_budget_plan', JSON.stringify({
        pendapatan: Number(saved.pendapatan) || 0,
        needsPct: saved.needsPct,
        wantsPct: saved.wantsPct,
        savingsPct: saved.savingsPct,
        limitNeeds: saved.hasilBudget.kebutuhan,
        limitWants: saved.hasilBudget.keinginan,
        limitSavings: saved.hasilBudget.tabungan,
        activeMode: saved.activeMode,
      }));
      localStorage.setItem('mooduitBudgetMode', saved.activeMode);
      window.dispatchEvent(new Event('budgetsUpdated'));
    } catch {}
    return saved;
  } catch (err) {
    console.error("Error saving budget plan to DB:", err);
    return null;
  }
}

// Fetch all wishlist goals from the DB
export async function fetchGoals(user_email: string): Promise<any[]> {
  try {
    if (!user_email) return [];
    const response = await authFetch(`/api/goals?user_email=${encodeURIComponent(user_email)}`, { credentials: 'include' });
    if (!response.ok) throw new Error('Failed to fetch goals');
    const goals = await response.json();
    return goals.map((item: any) => ({
      id: item.id,
      name: item.name || item.nama,
      nama: item.nama || item.name,
      price: String(item.price || item.harga),
      harga: String(item.harga || item.price)
    }));
  } catch (err) {
    console.error("Error fetching goals from DB:", err);
    return [];
  }
}

// Bulk sync all wishlist goals to the DB
export async function syncGoals(user_email: string, wishlist: any[]): Promise<boolean> {
  try {
    if (!user_email) return false;
    const response = await authFetch('/api/goals/sync', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_email, wishlist })
    });
    if (!response.ok) throw new Error('Failed to sync goals');
    const result = await response.json();
    return !!result.success;
  } catch (err) {
    console.error("Error syncing goals to DB:", err);
    return false;
  }
}

// Update one goal without replacing the user's complete goal list.
export async function updateGoal(user_email: string, goal: any): Promise<boolean> {
  try {
    if (!user_email || !goal?.id) return false;
    const name = String(goal.name || goal.nama || "").trim();
    const price = Number(String(goal.price ?? goal.harga ?? "0").replace(/\D/g, ""));
    const response = await authFetch(`/api/goals/${encodeURIComponent(String(goal.id))}`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_email, name, price }),
    });
    if (!response.ok) throw new Error("Failed to update goal");
    const result = await response.json();
    return !!result.success;
  } catch (err) {
    console.error("Error updating goal:", err);
    return false;
  }
}

// Delete one goal by its stable ID so stale list data cannot recreate it.
export async function deleteGoal(user_email: string, goalId: string): Promise<boolean> {
  try {
    if (!user_email || !goalId) return false;
    const response = await authFetch(`/api/goals/${encodeURIComponent(goalId)}`, {
      method: "DELETE",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_email }),
    });
    if (!response.ok) throw new Error("Failed to delete goal");
    const result = await response.json();
    return !!result.success;
  } catch (err) {
    console.error("Error deleting goal:", err);
    return false;
  }
}

// Fetch custom budget plan from DB
export async function fetchBudgetPlanCustom(user_email: string): Promise<any | null> {
  try {
    if (!user_email) return null;
    const response = await authFetch(`/api/budget-plans?user_email=${encodeURIComponent(user_email)}`, { credentials: 'include' });
    if (!response.ok) throw new Error('Failed to fetch custom budget plan');
    return await response.json();
  } catch (err) {
    console.error("Error fetching custom budget plan:", err);
    return null;
  }
}

// Save custom budget plan to DB
export async function saveBudgetPlanCustom(user_email: string, data: any): Promise<boolean> {
  try {
    if (!user_email) return false;
    const cleanIncome = data.income ? String(data.income).replace(/\D/g, "") : "";
    const cleanExpenses = data.expenses ? String(data.expenses).replace(/\D/g, "") : "";
    const response = await authFetch('/api/budget-plans', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_email,
        income: cleanIncome,
        expenses: cleanExpenses,
        emergencyTarget: data.emergencyTarget,
        savingsTarget: data.savingsTarget
      })
    });
    if (!response.ok) throw new Error('Failed to save custom budget plan');
    const result = await response.json();
    return !!result.success;
  } catch (err) {
    console.error("Error saving custom budget plan:", err);
    return false;
  }
}

export async function requestAiBudgetSimulation(payload: {
  income: number;
  scenario: 'hemat' | 'target' | 'seimbang' | 'custom';
  customNote?: string;
  spendingNeeds: number;
  spendingWants: number;
  spendingSavings: number;
  topCategories?: Array<{ name: string; value: number }>;
  targetName?: string;
  targetPrice?: number;
  language: 'id' | 'en';
}) {
  const response = await authFetch('/api/ai/budget-simulation', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error('Failed to run AI budget simulation');
  return response.json();
}

export async function requestAiAnalysisInsights(payload: {
  tab: 'pengeluaran' | 'pemasukan';
  summary: Record<string, any>;
  language: 'id' | 'en';
}) {
  const response = await authFetch('/api/ai/analysis-insights', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error('Failed to refresh AI analysis insights');
  return response.json();
}

// Fetch real-time AI streak motivation quote
export async function fetchAiStreakMotivation(details?: { type?: string; amount?: number; category?: string; language?: string }): Promise<string> {
  try {
    const tempGeminiKey = localStorage.getItem("tempGeminiApiKey") || "";
    const response = await authFetch('/api/streak/motivation', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: details?.type,
        amount: details?.amount,
        category: details?.category,
        language: details?.language || 'id',
        tempGeminiKey
      })
    });
    if (!response.ok) throw new Error('Failed to fetch AI motivation');
    const result = await response.json();
    return result.motivation || "Keren banget! Streak kamu menyala hari ini! 🔥";
  } catch (err) {
    console.error("Error fetching AI motivation:", err);
    return "Keren banget! Setiap koin yang kamu catat hari ini mendekatkanmu ke kebebasan finansial. Streak kamu menyala! 🔥";
  }
}

// Fetch real-time Ambient AI Advisor advice based on total balance
export async function fetchAmbientAiAdvice(totalSaldo: number, language: string = 'id'): Promise<string> {
  try {
    const tempGeminiKey = localStorage.getItem("tempGeminiApiKey") || "";
    const response = await authFetch('/api/ambient/advice', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        totalSaldo,
        language,
        tempGeminiKey
      })
    });
    if (!response.ok) throw new Error('Failed to fetch Ambient AI advice');
    const result = await response.json();
    const rawAdvice = result.advice || "";
    return rawAdvice.replace(/^["'“«]+|["'”»]+$/g, '').trim();
  } catch (err) {
    console.error("Error fetching Ambient AI advice:", err);
    return "";
  }
}
