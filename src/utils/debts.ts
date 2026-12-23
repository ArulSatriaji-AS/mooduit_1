export interface DebtItem {
  id: string;
  user_email: string;
  name: string;
  total_amount: number;
  remaining_amount: number;
  note?: string;
  due_date?: string;
  created_at: string;
}

const DEBTS_STORAGE_KEY = 'mooduit_debts_cache';

export function loadLocalDebts(email: string): DebtItem[] {
  try {
    const raw = localStorage.getItem(`${DEBTS_STORAGE_KEY}_${email.toLowerCase()}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalDebts(email: string, debts: DebtItem[]) {
  try {
    localStorage.setItem(`${DEBTS_STORAGE_KEY}_${email.toLowerCase()}`, JSON.stringify(debts));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchDebtsAPI(userEmail: string): Promise<DebtItem[]> {
  if (!userEmail) return [];
  const res = await fetch(`/api/debts?user_email=${encodeURIComponent(userEmail)}`, {
    headers: { 'user-email': userEmail },
  });
  if (!res.ok) throw new Error('Gagal memuat catatan utang');
  const data = await res.json();
  const list: DebtItem[] = Array.isArray(data?.debts) ? data.debts : [];
  saveLocalDebts(userEmail, list);
  return list;
}

export async function createDebtAPI(payload: {
  user_email: string;
  name: string;
  total_amount: number;
  remaining_amount?: number;
  note?: string;
  due_date?: string;
}): Promise<{ success: boolean; debt?: DebtItem; error?: string }> {
  const res = await fetch('/api/debts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'user-email': payload.user_email },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { success: false, error: data?.error || 'Gagal menambah utang.' };
  return { success: true, debt: data?.debt };
}

export async function updateDebtAPI(
  id: string,
  payload: {
    user_email: string;
    name: string;
    total_amount: number;
    remaining_amount: number;
    note?: string;
    due_date?: string;
  },
): Promise<{ success: boolean; debt?: DebtItem; error?: string }> {
  const res = await fetch(`/api/debts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'user-email': payload.user_email },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { success: false, error: data?.error || 'Gagal memperbarui utang.' };
  return { success: true, debt: data?.debt };
}

export async function deleteDebtAPI(
  id: string,
  userEmail: string,
): Promise<{ success: boolean; error?: string }> {
  const res = await fetch(`/api/debts/${encodeURIComponent(id)}?user_email=${encodeURIComponent(userEmail)}`, {
    method: 'DELETE',
    headers: { 'user-email': userEmail },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { success: false, error: data?.error || 'Gagal menghapus utang.' };
  return { success: true };
}

export async function payDebtAPI(
  id: string,
  payload: {
    user_email: string;
    amount: number;
    wallet_id?: string | null;
    note?: string;
    clientLocalDate?: string;
  },
): Promise<{ success: boolean; debt?: DebtItem; transaction?: any; error?: string }> {
  const res = await fetch(`/api/debts/${encodeURIComponent(id)}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'user-email': payload.user_email },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { success: false, error: data?.error || 'Gagal mencicil utang.' };
  return { success: true, debt: data?.debt, transaction: data?.transaction };
}
