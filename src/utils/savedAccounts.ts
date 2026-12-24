export const SAVED_ACCOUNTS_KEY = 'mooduit_saved_accounts';

export interface SavedAccount {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  dob?: string;
  authProvider?: string;
  lastLoginAt: string;
}

export function loadSavedAccounts(): SavedAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.email === 'string' && item.email.trim().length > 0)
      .sort((a, b) => new Date(b.lastLoginAt || 0).getTime() - new Date(a.lastLoginAt || 0).getTime());
  } catch {
    return [];
  }
}

function writeSavedAccounts(list: SavedAccount[]) {
  try {
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(list));
    window.dispatchEvent(new Event('savedAccountsUpdated'));
  } catch {
    // ignore storage quota errors
  }
}

export function upsertSavedAccount(input: {
  id?: string | number;
  name?: string;
  email?: string;
  avatarUrl?: string;
  picture?: string;
  avatar?: string;
  dob?: string;
  authProvider?: string;
}): SavedAccount[] {
  const cleanEmail = String(input.email || '').trim().toLowerCase();
  if (!cleanEmail) return loadSavedAccounts();

  const current = loadSavedAccounts();
  const existing = current.find((a) => a.email.toLowerCase() === cleanEmail);
  const avatarUrl =
    input.avatarUrl ||
    input.picture ||
    input.avatar ||
    existing?.avatarUrl ||
    (typeof window !== 'undefined' ? localStorage.getItem(`avatar_${input.email || cleanEmail}`) || '' : '') ||
    '';

  const updatedEntry: SavedAccount = {
    id: String(input.id || existing?.id || cleanEmail),
    name: String(input.name || existing?.name || cleanEmail.split('@')[0] || 'Pengguna MOODUIT').trim(),
    email: String(input.email || existing?.email || cleanEmail).trim(),
    avatarUrl,
    dob: input.dob !== undefined ? String(input.dob) : existing?.dob,
    authProvider: input.authProvider || existing?.authProvider || 'local',
    lastLoginAt: new Date().toISOString(),
  };

  const next = [
    updatedEntry,
    ...current.filter((a) => a.email.toLowerCase() !== cleanEmail),
  ];
  writeSavedAccounts(next);
  return next;
}

export function removeSavedAccount(email: string): SavedAccount[] {
  const target = String(email || '').trim().toLowerCase();
  if (!target) return loadSavedAccounts();
  const next = loadSavedAccounts().filter((a) => a.email.toLowerCase() !== target);
  writeSavedAccounts(next);
  return next;
}
