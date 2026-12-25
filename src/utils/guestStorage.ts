import { formatWalletName, type WalletsPayload, type Wallet } from './wallets';

export const GUEST_KEYS = {
  MODE: 'mooduit_guest_mode',
  TRANSACTIONS: 'mooduit_guest_transactions',
  WALLETS: 'mooduit_guest_wallets',
  DEBTS: 'mooduit_guest_debts',
  BUDGET: 'mooduit_guest_budget',
  GOALS: 'mooduit_guest_goals',
} as const;

export function isGuestModeActive(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(GUEST_KEYS.MODE) === 'true';
  } catch {
    return false;
  }
}

export function setGuestModeActive(active: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      localStorage.setItem(GUEST_KEYS.MODE, 'true');
    } else {
      localStorage.removeItem(GUEST_KEYS.MODE);
    }
  } catch {
    // ignore quota errors
  }
}

export function loadGuestTransactions(): any[] {
  try {
    const raw = localStorage.getItem(GUEST_KEYS.TRANSACTIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuestTransactions(list: any[]) {
  try {
    localStorage.setItem(GUEST_KEYS.TRANSACTIONS, JSON.stringify(Array.isArray(list) ? list : []));
  } catch {
    // ignore quota errors
  }
}

export function loadGuestWalletsData(): WalletsPayload {
  const empty: WalletsPayload = { wallets: [], transfers: [], pockets: [], pocketMovements: [] };
  try {
    const raw = localStorage.getItem(GUEST_KEYS.WALLETS);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    return {
      wallets: Array.isArray(parsed?.wallets)
        ? parsed.wallets.map((w: Wallet) => ({ ...w, name: formatWalletName(w?.name) }))
        : [],
      transfers: Array.isArray(parsed?.transfers) ? parsed.transfers : [],
      pockets: Array.isArray(parsed?.pockets) ? parsed.pockets : [],
      pocketMovements: Array.isArray(parsed?.pocketMovements) ? parsed.pocketMovements : [],
    };
  } catch {
    return empty;
  }
}

export function saveGuestWalletsData(payload: WalletsPayload) {
  try {
    localStorage.setItem(GUEST_KEYS.WALLETS, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

export function ensureGuestDefaultCashWalletIfNone(): Wallet | null {
  const data = loadGuestWalletsData();
  if (data.wallets.length > 0) return null;
  const cashWallet: Wallet = {
    id: `guest_wallet_${Date.now()}`,
    user_email: 'guest',
    name: 'Cash',
    icon: '',
    color_preset: 'navy',
    initial_balance: 0,
    current_balance: 0,
    created_at: new Date().toISOString(),
  };
  saveGuestWalletsData({ ...data, wallets: [cashWallet] });
  return cashWallet;
}

export function loadGuestDebts(): any[] {
  try {
    const raw = localStorage.getItem(GUEST_KEYS.DEBTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuestDebts(list: any[]) {
  try {
    localStorage.setItem(GUEST_KEYS.DEBTS, JSON.stringify(Array.isArray(list) ? list : []));
  } catch {
    // ignore quota errors
  }
}

export function loadGuestBudget(): any {
  try {
    const raw = localStorage.getItem(GUEST_KEYS.BUDGET);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveGuestBudget(budget: any) {
  try {
    localStorage.setItem(GUEST_KEYS.BUDGET, JSON.stringify(budget));
  } catch {
    // ignore quota errors
  }
}

export function loadGuestGoals(): any[] {
  try {
    const raw = localStorage.getItem(GUEST_KEYS.GOALS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuestGoals(list: any[]) {
  try {
    localStorage.setItem(GUEST_KEYS.GOALS, JSON.stringify(Array.isArray(list) ? list : []));
  } catch {
    // ignore quota errors
  }
}

export function hasGuestFinanceData(): boolean {
  const txs = loadGuestTransactions();
  const walletsData = loadGuestWalletsData();
  const debts = loadGuestDebts();
  const goals = loadGuestGoals();
  const budget = loadGuestBudget();
  const hasCustomWallets = walletsData.wallets.some(
    (w) => w.name?.toLowerCase() !== 'cash' || Number(w.initial_balance || 0) !== 0
  );
  return (
    txs.length > 0 ||
    hasCustomWallets ||
    walletsData.pockets.length > 0 ||
    debts.length > 0 ||
    goals.length > 0 ||
    Boolean(budget)
  );
}

export function clearGuestFinanceData() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(GUEST_KEYS.TRANSACTIONS);
    localStorage.removeItem(GUEST_KEYS.WALLETS);
    localStorage.removeItem(GUEST_KEYS.DEBTS);
    localStorage.removeItem(GUEST_KEYS.BUDGET);
    localStorage.removeItem(GUEST_KEYS.GOALS);
  } catch {
    // ignore storage errors
  }
}
