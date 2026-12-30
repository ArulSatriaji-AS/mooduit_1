import { safeFetchJson, mapDBToFrontend, loadLocalTransactions, saveLocalTransactions } from './api';

export type WalletPresetKey = 'navy' | 'emerald' | 'slate' | 'indigo' | 'crimson' | 'amber_dark' | (string & {});

export interface WalletGradientPreset {
  key: WalletPresetKey;
  label: string;
  from: string;
  to: string;
  accent: string;
}

export const WALLET_GRADIENT_PRESETS: WalletGradientPreset[] = [
  { key: 'navy', label: 'Navy', from: '#112F58', to: '#1E3A8A', accent: '#60A5FA' },
  { key: 'emerald', label: 'Emerald', from: '#064E3B', to: '#047857', accent: '#34D399' },
  { key: 'slate', label: 'Obsidian', from: '#0F172A', to: '#334155', accent: '#94A3B8' },
  { key: 'indigo', label: 'Indigo', from: '#1E1B4B', to: '#4338CA', accent: '#A5B4FC' },
  { key: 'crimson', label: 'Burgundy', from: '#7F1D1D', to: '#991B1B', accent: '#FCA5A5' },
  { key: 'amber_dark', label: 'Bronze', from: '#451A03', to: '#92400E', accent: '#FCD34D' },
];

export const WALLET_ICON_OPTIONS = ['💳', '🏦', '💵', '📱', '👛', '🪙', '💎', '💼', '🏧', '🛍️'];

export const POCKET_ICON_OPTIONS = ['🚨', '📈', '🏦', '₿', '🪙', '🏠', '🎓', '✈️', '🛡️', '💎', '🚗', '🎯'];

export type GradientDirection = 'to-right' | 'to-bottom' | '135deg' | 'radial';

export interface WalletColorConfig {
  mode: 'preset' | 'solid' | 'gradient';
  solidHex: string;
  colors: string[];
  direction: GradientDirection;
}

export const SOLID_COLOR_PALETTE: string[] = [
  '#112F58', '#1D4ED8', '#0F766E', '#047857',
  '#0284C7', '#4F46E5', '#7C3AED', '#BE123C',
  '#B45309', '#334155', '#E2E8F0', '#FDE68A',
];

export const GRADIENT_STYLE_OPTIONS: { key: GradientDirection; label: string; css: string }[] = [
  { key: 'to-right', label: 'Horizontal', css: 'to right' },
  { key: 'to-bottom', label: 'Vertical', css: 'to bottom' },
  { key: '135deg', label: 'Diagonal', css: '135deg' },
  { key: 'radial', label: 'Radial', css: 'radial' },
];

const RICH_GRADIENT_REGEX = /^grad:(to-right|to-bottom|135deg|radial):#[0-9a-fA-F]{6}(,#[0-9a-fA-F]{6}){1,2}$/;

export function isValidHexColor(value?: string | null): boolean {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function isValidCustomGradient(value?: string | null): boolean {
  if (typeof value !== 'string') return false;
  const t = value.trim();
  return /^#[0-9a-fA-F]{6},#[0-9a-fA-F]{6}$/.test(t) || RICH_GRADIENT_REGEX.test(t);
}

export function isValidRichGradient(value?: string | null): boolean {
  return typeof value === 'string' && RICH_GRADIENT_REGEX.test(value.trim());
}

export function buildGradientColorValue(direction: GradientDirection, colors: string[]): string {
  const safeDir: GradientDirection =
    direction === 'to-right' || direction === 'to-bottom' || direction === 'radial' ? direction : '135deg';
  const valid = colors
    .map((c) => c.trim().toUpperCase())
    .filter((c) => isValidHexColor(c))
    .slice(0, 3);
  if (valid.length < 2) {
    return `grad:${safeDir}:#112F58,#2563EB`;
  }
  return `grad:${safeDir}:${valid.join(',')}`;
}

export function buildGradientCss(direction: GradientDirection, colors: string[]): string {
  const stops = colors.join(', ');
  if (direction === 'radial') {
    return `radial-gradient(circle at center, ${stops})`;
  }
  const angle = direction === 'to-right' ? 'to right' : direction === 'to-bottom' ? 'to bottom' : '135deg';
  return `linear-gradient(${angle}, ${stops})`;
}

export function parseCustomGradient(value?: string | null): [string, string] | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6},#[0-9a-fA-F]{6}$/.test(trimmed)) {
    const [from, to] = trimmed.split(',');
    return [from.toUpperCase(), to.toUpperCase()];
  }
  if (isValidRichGradient(trimmed)) {
    const stops = trimmed.split(':').slice(2).join(':').split(',').map((s) => s.toUpperCase());
    if (stops.length >= 2) return [stops[0], stops[stops.length - 1]];
  }
  return null;
}

export function parseWalletColorConfig(value?: string | null): WalletColorConfig {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (isValidRichGradient(trimmed)) {
    const parts = trimmed.split(':');
    const dir = parts[1] as GradientDirection;
    const stops = parts[2].split(',').map((s) => s.toUpperCase());
    return {
      mode: 'gradient',
      solidHex: stops[0] || '#112F58',
      colors: stops,
      direction: dir,
    };
  }
  if (/^#[0-9a-fA-F]{6},#[0-9a-fA-F]{6}$/.test(trimmed)) {
    const [from, to] = trimmed.split(',').map((s) => s.toUpperCase());
    return {
      mode: 'gradient',
      solidHex: from,
      colors: [from, to],
      direction: '135deg',
    };
  }
  if (isValidHexColor(trimmed)) {
    const hex = trimmed.toUpperCase();
    return {
      mode: 'solid',
      solidHex: hex,
      colors: [hex, '#2563EB'],
      direction: '135deg',
    };
  }
  const preset = getWalletPreset(trimmed);
  return {
    mode: 'preset',
    solidHex: preset.from.toUpperCase(),
    colors: [preset.from.toUpperCase(), preset.to.toUpperCase()],
    direction: '135deg',
  };
}

function getRelativeLuminance(hex: string): number {
  const clean = hex.trim().replace('#', '');
  const rRaw = parseInt(clean.slice(0, 2), 16) / 255;
  const gRaw = parseInt(clean.slice(2, 4), 16) / 255;
  const bRaw = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(rRaw) + 0.7152 * toLinear(gRaw) + 0.0722 * toLinear(bRaw);
}

export function getWalletCardStyle(colorKey?: string): {
  background: string;
  textColor: '#0A192F' | '#FFFFFF';
  subTextColor: string;
  isLight: boolean;
  borderColor: string;
} {
  const trimmed = typeof colorKey === 'string' ? colorKey.trim() : '';
  if (isValidRichGradient(trimmed)) {
    const parts = trimmed.split(':');
    const dir = parts[1] as GradientDirection;
    const stops = parts[2].split(',').map((s) => s.toUpperCase());
    const avgLum = stops.reduce((sum, hex) => sum + getRelativeLuminance(hex), 0) / stops.length;
    const isLight = avgLum > 0.4;
    return {
      background: buildGradientCss(dir, stops),
      textColor: isLight ? '#0A192F' : '#FFFFFF',
      subTextColor: isLight ? '#1E293B' : '#E2E8F0',
      isLight,
      borderColor: isLight ? 'rgba(10, 25, 47, 0.16)' : 'transparent',
    };
  }
  const legacyPair = /^#[0-9a-fA-F]{6},#[0-9a-fA-F]{6}$/.test(trimmed)
    ? (trimmed.split(',').map((s) => s.toUpperCase()) as [string, string])
    : null;
  if (legacyPair) {
    const [from, to] = legacyPair;
    const avgLum = (getRelativeLuminance(from) + getRelativeLuminance(to)) / 2;
    const isLight = avgLum > 0.4;
    return {
      background: `linear-gradient(135deg, ${from}, ${to})`,
      textColor: isLight ? '#0A192F' : '#FFFFFF',
      subTextColor: isLight ? '#1E293B' : '#E2E8F0',
      isLight,
      borderColor: isLight ? 'rgba(10, 25, 47, 0.16)' : 'transparent',
    };
  }
  if (isValidHexColor(trimmed)) {
    const base = trimmed.toUpperCase();
    const lum = getRelativeLuminance(base);
    const isLight = lum > 0.4;
    return {
      background: base,
      textColor: isLight ? '#0A192F' : '#FFFFFF',
      subTextColor: isLight ? '#1E293B' : '#E2E8F0',
      isLight,
      borderColor: isLight ? 'rgba(10, 25, 47, 0.16)' : 'transparent',
    };
  }
  const preset = getWalletPreset(trimmed);
  return {
    background: `linear-gradient(135deg, ${preset.from} 0%, ${preset.to} 100%)`,
    textColor: '#FFFFFF',
    subTextColor: '#E2E8F0',
    isLight: false,
    borderColor: 'transparent',
  };
}

export function getWalletPreset(presetKey?: string): WalletGradientPreset {
  return WALLET_GRADIENT_PRESETS.find((p) => p.key === presetKey) || WALLET_GRADIENT_PRESETS[0];
}

export interface Wallet {
  id: string;
  user_email: string;
  name: string;
  icon: string;
  color_preset: WalletPresetKey;
  initial_balance: number;
  current_balance?: number;
  created_at: string;
}

export interface WalletTransfer {
  id: string;
  user_email: string;
  from_wallet_id: string;
  to_wallet_id: string;
  amount: number;
  note: string;
  created_at: string;
}

export interface FuturePocket {
  id: string;
  user_email: string;
  name: string;
  icon: string;
  balance: number;
  created_at: string;
}

export interface PocketMovement {
  id: string;
  user_email: string;
  pocket_id: string;
  wallet_id: string | null;
  direction: 'in' | 'out';
  amount: number;
  note: string;
  created_at: string;
}

export interface WalletsPayload {
  wallets: Wallet[];
  transfers: WalletTransfer[];
  pockets: FuturePocket[];
  pocketMovements: PocketMovement[];
}

export function isWalletInitTransaction(tx: any): boolean {
  if (!tx) return false;
  if (tx.is_wallet_init === true || Number(tx.is_wallet_init) === 1) return true;
  const cat = String(tx.kategori ?? tx.category ?? '').trim().toLowerCase();
  return cat === 'saldo awal dompet';
}

export function computeWalletBalance(
  wallet: Wallet,
  transactions: any[],
  transfers: WalletTransfer[],
  pocketMovements: PocketMovement[],
  _isDefaultWallet = false
): number {
  let balance = Number(wallet.initial_balance) || 0;
  const walletId = String(wallet.id);

  for (const tx of transactions || []) {
    // Exclude initial wallet balance records so wallet creation is never double-counted
    if (isWalletInitTransaction(tx)) continue;
    const amount = Number(tx?.nominal ?? tx?.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const txWalletId = tx?.wallet_id ? String(tx.wallet_id).trim() : '';
    if (txWalletId !== walletId) continue;

    const jenis = String(tx?.jenis || (tx?.type === 'income' ? 'pemasukan' : 'pengeluaran')).toLowerCase();
    if (jenis === 'pemasukan' || jenis === 'income') {
      balance += amount;
    } else if (jenis === 'pengeluaran' || jenis === 'expense') {
      balance -= amount;
    }
  }

  for (const tr of transfers || []) {
    const amount = Number(tr?.amount) || 0;
    if (!Number.isFinite(amount) || amount <= 0) continue;
    if (String(tr.from_wallet_id) === walletId) balance -= amount;
    if (String(tr.to_wallet_id) === walletId) balance += amount;
  }

  for (const mv of pocketMovements || []) {
    const amount = Number(mv?.amount) || 0;
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const mvWalletId = mv?.wallet_id ? String(mv.wallet_id).trim() : '';
    if (mvWalletId !== walletId) continue;
    if (mv.direction === 'in') {
      // Allocated from wallet INTO pocket -> deduct from wallet
      balance -= amount;
    } else if (mv.direction === 'out') {
      // Withdrawn FROM pocket BACK TO wallet -> add to wallet
      balance += amount;
    }
  }

  return Math.round(balance);
}

export function computeUnassignedNetBalance(
  transactions: any[],
  wallets: Wallet[],
  pockets: FuturePocket[] = [],
  pocketMovements: PocketMovement[] = []
): number {
  const walletIds = new Set((wallets || []).map((w) => String(w.id)));
  const pocketIds = new Set((pockets || []).map((p) => String(p.id)));
  let net = 0;

  for (const tx of transactions || []) {
    // Exclude initial wallet balance records so Total Saldo never double-counts
    if (isWalletInitTransaction(tx)) continue;
    const amount = Number(tx?.nominal ?? tx?.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const txWalletId = tx?.wallet_id ? String(tx.wallet_id).trim() : '';
    // Skip transactions tied to an existing Active Wallet or a Future Pocket (e.g. pocket admin fee marker)
    if (
      txWalletId &&
      (walletIds.has(txWalletId) || pocketIds.has(txWalletId) || txWalletId.startsWith('pocket_'))
    ) {
      continue;
    }
    const jenis = String(tx?.jenis || (tx?.type === 'income' ? 'pemasukan' : 'pengeluaran')).toLowerCase();
    if (jenis === 'pemasukan' || jenis === 'income') {
      net += amount;
    } else if (jenis === 'pengeluaran' || jenis === 'expense') {
      net -= amount;
    }
  }

  for (const mv of pocketMovements || []) {
    const amount = Number(mv?.amount) || 0;
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const mvWalletId = mv?.wallet_id ? String(mv.wallet_id).trim() : '';
    if (mvWalletId && walletIds.has(mvWalletId)) continue;
    if (mv.direction === 'in') {
      net -= amount;
    } else if (mv.direction === 'out') {
      net += amount;
    }
  }

  return Math.round(net);
}

const SOURCE_ALIASES: Record<string, string[]> = {
  bca: ['bca', 'bank central asia', 'mybca', 'm-bca', 'mbca', 'klikbca', 'blu'],
  mandiri: ['mandiri', 'livin', 'bank mandiri'],
  bri: ['bri', 'brimo', 'bank rakyat indonesia'],
  bni: ['bni', 'wondr', 'bni mobile', 'bank negara indonesia'],
  bsi: ['bsi', 'byond', 'bank syariah indonesia'],
  cimb: ['cimb', 'octo', 'niaga'],
  jago: ['jago', 'bank jago'],
  seabank: ['seabank', 'sea bank'],
  jenius: ['jenius', 'btpn', 'smbc'],
  permata: ['permata', 'permatame'],
  gopay: ['gopay', 'go-pay', 'gojek'],
  ovo: ['ovo'],
  dana: ['dana'],
  shopeepay: ['shopeepay', 'shopee pay', 'spay', 'shopee'],
  linkaja: ['linkaja', 'link aja'],
  cash: ['tunai', 'cash', 'uang tunai', 'dompet fisik', 'kas'],
  qris: ['qris'],
};

export function matchWalletBySource(sourceText: string | undefined | null, wallets: Wallet[]): Wallet | null {
  if (!sourceText || !wallets || wallets.length === 0) return null;
  const normalized = String(sourceText).toLowerCase().trim();
  if (!normalized) return null;

  // 1. Direct name inclusion match
  const direct = wallets.find((w) => {
    const wName = w.name.toLowerCase().trim();
    return wName && (normalized.includes(wName) || wName.includes(normalized));
  });
  if (direct) return direct;

  // 2. Alias keyword match
  for (const aliases of Object.values(SOURCE_ALIASES)) {
    const sourceHasAlias = aliases.some((a) => normalized.includes(a));
    if (!sourceHasAlias) continue;
    const match = wallets.find((w) => {
      const wName = w.name.toLowerCase();
      return aliases.some((a) => wName.includes(a));
    });
    if (match) return match;
  }

  return null;
}

export function dispatchWalletsUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('walletsUpdated'));
  }
}

const WALLETS_CACHE_PREFIX = 'mooduit_wallets_cache_';

function getWalletsCacheKey(email?: string): string {
  const clean = String(email || '').trim().toLowerCase();
  return `${WALLETS_CACHE_PREFIX}${clean || 'guest'}`;
}

export function formatWalletName(name?: string | null): string {
  if (!name) return '';
  return String(name).replace(/\S+/g, (word) => word.charAt(0).toUpperCase() + word.slice(1));
}

export function loadLocalWalletsData(user_email?: string): WalletsPayload {
  const empty: WalletsPayload = { wallets: [], transfers: [], pockets: [], pocketMovements: [] };
  if (!user_email) return empty;
  try {
    const raw = localStorage.getItem(getWalletsCacheKey(user_email));
    if (!raw) return empty;
    const data = JSON.parse(raw);
    return {
      wallets: Array.isArray(data?.wallets)
        ? data.wallets.map((w: Wallet) => ({ ...w, name: formatWalletName(w?.name) }))
        : [],
      transfers: Array.isArray(data?.transfers) ? data.transfers : [],
      pockets: Array.isArray(data?.pockets) ? data.pockets : [],
      pocketMovements: Array.isArray(data?.pocketMovements) ? data.pocketMovements : [],
    };
  } catch {
    return empty;
  }
}

export function saveLocalWalletsData(user_email: string | undefined, payload: WalletsPayload) {
  if (!user_email) return;
  try {
    localStorage.setItem(getWalletsCacheKey(user_email), JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export interface WalletsFetchResult {
  ok: boolean;
  status: number;
  error: string | null;
  data: WalletsPayload;
  fromCache: boolean;
}

export async function fetchWalletsDataResult(user_email?: string): Promise<WalletsFetchResult> {
  const cleanEmail = String(user_email || '').trim().toLowerCase();
  if (!cleanEmail) {
    return {
      ok: true,
      status: 200,
      error: null,
      data: { wallets: [], transfers: [], pockets: [], pocketMovements: [] },
      fromCache: false,
    };
  }
  const res = await safeFetchJson<any>(`/api/wallets?user_email=${encodeURIComponent(cleanEmail)}`, {
    credentials: 'include',
    headers: { 'user-email': cleanEmail },
  });
  if (!res.ok || !res.data || !Array.isArray(res.data.wallets)) {
    const errorMsg = res.error || 'Gagal memuat data dompet aktif dari server.';
    console.error('[Wallets] Request ditolak/gagal:', { status: res.status, error: errorMsg });
    return {
      ok: false,
      status: res.status,
      error: errorMsg,
      data: loadLocalWalletsData(cleanEmail),
      fromCache: true,
    };
  }
  const payload: WalletsPayload = {
    wallets: res.data.wallets.map((w: Wallet) => ({ ...w, name: formatWalletName(w?.name) })),
    transfers: Array.isArray(res.data.transfers) ? res.data.transfers : [],
    pockets: Array.isArray(res.data.pockets) ? res.data.pockets : [],
    pocketMovements: Array.isArray(res.data.pocketMovements) ? res.data.pocketMovements : [],
  };
  saveLocalWalletsData(cleanEmail, payload);
  return { ok: true, status: res.status, error: null, data: payload, fromCache: false };
}

export async function fetchWalletsData(user_email?: string): Promise<WalletsPayload> {
  const result = await fetchWalletsDataResult(user_email);
  return result.data;
}

export async function createWalletAPI(payload: {
  user_email: string;
  name: string;
  icon: string;
  color_preset: WalletPresetKey;
  initial_balance: number;
  clientLocalDate?: string;
}): Promise<{ success: boolean; wallet?: Wallet; initTransaction?: any; localOnly?: boolean; error?: string }> {
  const todayLocal = payload.clientLocalDate || new Date().toLocaleDateString('en-CA');
  const formattedName = formatWalletName(payload.name.trim());
  const cleanEmail = String(payload.user_email || '').trim().toLowerCase();
  const normalizedPayload = { ...payload, user_email: cleanEmail, name: formattedName };
  const res = await safeFetchJson<any>('/api/wallets', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'user-email': cleanEmail },
    body: JSON.stringify({ ...normalizedPayload, clientLocalDate: todayLocal }),
  });
  if (!res.ok) {
    console.error('[Wallets] Gagal membuat dompet di server:', { status: res.status, error: res.error });
    if (res.status === 401 || res.status === 403) {
      return { success: false, error: res.error || 'Sesi autentikasi tidak valid atau akses ditolak.' };
    }
    const localWallet: Wallet = {
      id: `wallet_local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      user_email: cleanEmail,
      name: formattedName,
      icon: payload.icon,
      color_preset: payload.color_preset,
      initial_balance: payload.initial_balance,
      current_balance: payload.initial_balance,
      created_at: new Date().toISOString(),
    };
    const cached = loadLocalWalletsData(payload.user_email);
    saveLocalWalletsData(payload.user_email, { ...cached, wallets: [...cached.wallets, localWallet] });

    let initTransaction: any = null;
    if (payload.initial_balance > 0) {
      initTransaction = {
        id: `tx_winit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        nominal: payload.initial_balance,
        jenis: 'pemasukan',
        kategori: 'Saldo Awal Dompet',
        catatan: `Saldo Awal: ${formattedName}`,
        tanggal: todayLocal,
        recorded_at: new Date().toISOString(),
        icon: '💳',
        wallet_id: localWallet.id,
        is_wallet_init: true,
      };
      const prevTx = loadLocalTransactions(payload.user_email);
      saveLocalTransactions(payload.user_email, [initTransaction, ...prevTx]);
    }
    console.warn('Wallet saved locally (Turso API unavailable):', res.error);
    dispatchWalletsUpdated();
    return { success: true, wallet: localWallet, initTransaction, localOnly: true };
  }
  const returnedWallet = res.data?.wallet
    ? { ...res.data.wallet, name: formatWalletName(res.data.wallet.name) }
    : undefined;
  if (returnedWallet) {
    const cached = loadLocalWalletsData(payload.user_email);
    saveLocalWalletsData(payload.user_email, {
      ...cached,
      wallets: [...cached.wallets.filter((w) => String(w.id) !== String(returnedWallet.id)), returnedWallet],
    });
  }
  let initTransaction: any = null;
  if (res.data?.initTransaction) {
    initTransaction = mapDBToFrontend(res.data.initTransaction);
    const prevTx = loadLocalTransactions(payload.user_email).filter((t) => String(t.id) !== String(initTransaction.id));
    saveLocalTransactions(payload.user_email, [initTransaction, ...prevTx]);
  }
  dispatchWalletsUpdated();
  return { success: true, wallet: returnedWallet, initTransaction };
}

export async function updateWalletAPI(
  id: string,
  payload: {
    user_email: string;
    name: string;
    icon: string;
    color_preset: WalletPresetKey;
    initial_balance: number;
  }
): Promise<{ success: boolean; wallet?: Wallet; localOnly?: boolean; error?: string }> {
  const formattedName = formatWalletName(payload.name.trim());
  const cleanEmail = String(payload.user_email || '').trim().toLowerCase();
  const normalizedPayload = { ...payload, user_email: cleanEmail, name: formattedName };
  const res = await safeFetchJson<any>(`/api/wallets/${encodeURIComponent(id)}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'user-email': cleanEmail },
    body: JSON.stringify(normalizedPayload),
  });
  if (!res.ok) {
    console.error('[Wallets] Gagal memperbarui dompet di server:', { status: res.status, error: res.error });
    if (res.status === 401 || res.status === 403) {
      return { success: false, error: res.error || 'Sesi autentikasi tidak valid atau akses ditolak.' };
    }
    const cached = loadLocalWalletsData(cleanEmail);
    const existing = cached.wallets.find((w) => String(w.id) === String(id));
    if (existing) {
      const updatedLocal: Wallet = {
        ...existing,
        name: formattedName,
        icon: payload.icon,
        color_preset: payload.color_preset,
        initial_balance: payload.initial_balance,
      };
      saveLocalWalletsData(payload.user_email, {
        ...cached,
        wallets: cached.wallets.map((w) => (String(w.id) === String(id) ? updatedLocal : w)),
      });
      console.warn('Wallet updated locally (Turso API unavailable):', res.error);
      dispatchWalletsUpdated();
      return { success: true, wallet: updatedLocal, localOnly: true };
    }
    return { success: false, error: res.error || 'Gagal memperbarui dompet' };
  }
  const cached = loadLocalWalletsData(payload.user_email);
  const updatedWalletObj: Wallet = res.data?.wallet
    ? { ...res.data.wallet, name: formatWalletName(res.data.wallet.name) }
    : {
        ...(cached.wallets.find((w) => String(w.id) === String(id)) || {
          id,
          user_email: payload.user_email,
          created_at: new Date().toISOString(),
        }),
        name: formattedName,
        icon: payload.icon,
        color_preset: payload.color_preset,
        initial_balance: payload.initial_balance,
      };
  saveLocalWalletsData(payload.user_email, {
    ...cached,
    wallets: cached.wallets.map((w) => (String(w.id) === String(id) ? { ...w, ...updatedWalletObj } : w)),
  });
  dispatchWalletsUpdated();
  return { success: true, wallet: updatedWalletObj };
}

export async function deleteWalletAPI(id: string, user_email: string): Promise<{ success: boolean; localOnly?: boolean; error?: string }> {
  const cleanEmail = String(user_email || '').trim().toLowerCase();
  const res = await safeFetchJson<any>(`/api/wallets/${encodeURIComponent(id)}?user_email=${encodeURIComponent(cleanEmail)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'user-email': cleanEmail },
  });
  if (!res.ok) {
    console.error('[Wallets] Gagal menghapus dompet di server:', { status: res.status, error: res.error });
    if (res.status === 401 || res.status === 403) {
      return { success: false, error: res.error || 'Sesi autentikasi tidak valid atau akses ditolak.' };
    }
    const cached = loadLocalWalletsData(cleanEmail);
    saveLocalWalletsData(cleanEmail, { ...cached, wallets: cached.wallets.filter((w) => String(w.id) !== String(id)) });
    dispatchWalletsUpdated();
    return { success: true, localOnly: true };
  }
  const cached = loadLocalWalletsData(cleanEmail);
  saveLocalWalletsData(cleanEmail, { ...cached, wallets: cached.wallets.filter((w) => String(w.id) !== String(id)) });
  dispatchWalletsUpdated();
  return { success: true };
}

export async function transferWalletsAPI(payload: {
  user_email: string;
  from_wallet_id?: string;
  to_wallet_id?: string;
  from_type?: 'wallet' | 'pocket';
  from_id?: string;
  to_type?: 'wallet' | 'pocket';
  to_id?: string;
  amount: number;
  admin_fee?: number;
  note?: string;
  clientLocalDate?: string;
}): Promise<{
  success: boolean;
  mode?: 'wallet_to_wallet' | 'wallet_to_pocket' | 'pocket_to_wallet';
  admin_fee?: number;
  feeTransaction?: any;
  transfer?: WalletTransfer;
  pocket?: FuturePocket;
  movement?: PocketMovement;
  error?: string;
}> {
  const res = await safeFetchJson<any>('/api/wallets/transfer', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'user-email': payload.user_email },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return { success: false, error: res.error || 'Gagal melakukan transfer' };
  dispatchWalletsUpdated();
  const data = res.data || {};
  return {
    success: true,
    mode: data.mode,
    admin_fee: data.admin_fee,
    feeTransaction: data.feeTransaction,
    transfer: data.transfer,
    pocket: data.pocket,
    movement: data.movement,
  };
}

export async function deleteWalletTransferAPI(id: string, user_email: string): Promise<{ success: boolean; error?: string }> {
  const res = await safeFetchJson<any>(`/api/wallets/transfer/${encodeURIComponent(id)}?user_email=${encodeURIComponent(user_email)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'user-email': user_email },
  });
  if (!res.ok) return { success: false, error: res.error || 'Gagal membatalkan transfer' };
  dispatchWalletsUpdated();
  return { success: true };
}

export async function createPocketAPI(payload: {
  user_email: string;
  name: string;
  icon: string;
  balance?: number;
}): Promise<{ success: boolean; pocket?: FuturePocket; error?: string }> {
  const res = await safeFetchJson<any>('/api/pockets', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'user-email': payload.user_email },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return { success: false, error: res.error || 'Gagal membuat kantong' };
  if (res.data?.pocket) {
    const cached = loadLocalWalletsData(payload.user_email);
    saveLocalWalletsData(payload.user_email, { ...cached, pockets: [...cached.pockets, res.data.pocket] });
  }
  dispatchWalletsUpdated();
  return { success: true, pocket: res.data?.pocket };
}

export async function updatePocketAPI(
  id: string,
  payload: {
    user_email: string;
    name: string;
    icon: string;
    balance?: number;
  }
): Promise<{ success: boolean; pocket?: FuturePocket; error?: string }> {
  const res = await safeFetchJson<any>(`/api/pockets/${encodeURIComponent(id)}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'user-email': payload.user_email },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return { success: false, error: res.error || 'Gagal memperbarui kantong' };
  if (res.data?.pocket) {
    const cached = loadLocalWalletsData(payload.user_email);
    saveLocalWalletsData(payload.user_email, {
      ...cached,
      pockets: cached.pockets.map((p) => (String(p.id) === String(id) ? { ...p, ...res.data.pocket } : p)),
    });
  }
  dispatchWalletsUpdated();
  return { success: true, pocket: res.data?.pocket };
}

export async function deletePocketAPI(id: string, user_email: string): Promise<{ success: boolean; error?: string }> {
  const res = await safeFetchJson<any>(`/api/pockets/${encodeURIComponent(id)}?user_email=${encodeURIComponent(user_email)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'user-email': user_email },
  });
  if (!res.ok) return { success: false, error: res.error || 'Gagal menghapus kantong' };
  const cached = loadLocalWalletsData(user_email);
  saveLocalWalletsData(user_email, { ...cached, pockets: cached.pockets.filter((p) => String(p.id) !== String(id)) });
  dispatchWalletsUpdated();
  return { success: true };
}

export async function movePocketFundsAPI(
  pocketId: string,
  payload: {
    user_email: string;
    wallet_id?: string | null;
    direction: 'in' | 'out';
    amount: number;
    note?: string;
  }
): Promise<{ success: boolean; pocket?: FuturePocket; movement?: PocketMovement; error?: string }> {
  const res = await safeFetchJson<any>(`/api/pockets/${encodeURIComponent(pocketId)}/move`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'user-email': payload.user_email },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return { success: false, error: res.error || 'Gagal memproses mutasi kantong' };
  dispatchWalletsUpdated();
  return { success: true, pocket: res.data?.pocket, movement: res.data?.movement };
}

export async function deletePocketMovementAPI(id: string, user_email: string): Promise<{ success: boolean; error?: string }> {
  const res = await safeFetchJson<any>(`/api/pockets/movements/${encodeURIComponent(id)}?user_email=${encodeURIComponent(user_email)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'user-email': user_email },
  });
  if (!res.ok) return { success: false, error: res.error || 'Gagal membatalkan mutasi kantong' };
  dispatchWalletsUpdated();
  return { success: true };
}
