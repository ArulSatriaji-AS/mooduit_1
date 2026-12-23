import { safeFetchJson } from "./api";

export interface MonthlyResetSettings {
  monthly_reset_enabled: boolean;
  monthly_reset_day: number;
  cycle_start_date: string;
  cycle_reset_at: string;
  last_reset_period: string;
}

export const DEFAULT_MONTHLY_RESET_SETTINGS: MonthlyResetSettings = {
  monthly_reset_enabled: false,
  monthly_reset_day: 1,
  cycle_start_date: "",
  cycle_reset_at: "",
  last_reset_period: "",
};

export function getDeviceLocalDate(): string {
  return new Date().toLocaleDateString("en-CA");
}

function getStorageKey(email?: string): string {
  const clean = String(email || "").trim().toLowerCase();
  return clean ? `mooduit_monthly_reset_${clean}` : "mooduit_monthly_reset_guest";
}

export function loadLocalMonthlyResetSettings(email?: string): MonthlyResetSettings {
  try {
    const raw = localStorage.getItem(getStorageKey(email));
    if (!raw) return { ...DEFAULT_MONTHLY_RESET_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      monthly_reset_enabled: Boolean(parsed.monthly_reset_enabled),
      monthly_reset_day: Math.min(28, Math.max(1, Number(parsed.monthly_reset_day || 1))),
      cycle_start_date: String(parsed.cycle_start_date || ""),
      cycle_reset_at: String(parsed.cycle_reset_at || ""),
      last_reset_period: String(parsed.last_reset_period || ""),
    };
  } catch {
    return { ...DEFAULT_MONTHLY_RESET_SETTINGS };
  }
}

export function saveLocalMonthlyResetSettings(email: string | undefined, settings: MonthlyResetSettings) {
  try {
    localStorage.setItem(getStorageKey(email), JSON.stringify(settings));
    window.dispatchEvent(new CustomEvent("monthlyResetUpdated", { detail: settings }));
  } catch {
    // Ignore storage errors
  }
}

export function filterTransactionsByCycle<T extends { tanggal?: string; recorded_at?: string }>(
  transactions: T[],
  settings?: MonthlyResetSettings | null
): T[] {
  if (!settings || !settings.monthly_reset_enabled || !settings.cycle_start_date) {
    return transactions;
  }
  const startDate = settings.cycle_start_date;
  const resetAt = settings.cycle_reset_at || "";

  return transactions.filter((tx) => {
    const txDate = String(tx.tanggal || "").split("T")[0];
    if (!txDate) return false;
    if (txDate > startDate) return true;
    if (txDate < startDate) return false;
    if (!resetAt) return true;
    const recAt = String(tx.recorded_at || "");
    if (!recAt) return false;
    return recAt >= resetAt;
  });
}

export async function checkMonthlyResetAuto(email: string): Promise<MonthlyResetSettings & { autoResetTriggered: boolean }> {
  const local = loadLocalMonthlyResetSettings(email);
  if (!email) {
    return { ...local, autoResetTriggered: false };
  }
  const res = await safeFetchJson<any>("/api/users/monthly-reset/check", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "user-email": email },
    body: JSON.stringify({ email, clientLocalDate: getDeviceLocalDate() }),
  });
  if (!res.ok || !res.data) {
    return { ...local, autoResetTriggered: false };
  }
  const data = res.data;
  const nextSettings: MonthlyResetSettings = {
    monthly_reset_enabled: Boolean(data.monthly_reset_enabled),
    monthly_reset_day: Math.min(28, Math.max(1, Number(data.monthly_reset_day || 1))),
    cycle_start_date: String(data.cycle_start_date || ""),
    cycle_reset_at: String(data.cycle_reset_at || ""),
    last_reset_period: String(data.last_reset_period || ""),
  };
  saveLocalMonthlyResetSettings(email, nextSettings);
  return { ...nextSettings, autoResetTriggered: Boolean(data.autoResetTriggered) };
}

export async function updateMonthlyResetSettingsAPI(
  email: string,
  enabled: boolean,
  resetDay: number
): Promise<MonthlyResetSettings> {
  const current = loadLocalMonthlyResetSettings(email);
  const safeDay = Math.min(28, Math.max(1, Number(resetDay || 1)));
  const optimistic: MonthlyResetSettings = {
    ...current,
    monthly_reset_enabled: enabled,
    monthly_reset_day: safeDay,
  };
  saveLocalMonthlyResetSettings(email, optimistic);

  const res = await safeFetchJson<any>("/api/users/monthly-reset/settings", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "user-email": email },
    body: JSON.stringify({
      email,
      enabled,
      resetDay: safeDay,
      clientLocalDate: getDeviceLocalDate(),
    }),
  });
  if (!res.ok || !res.data?.settings) {
    console.warn("Monthly reset settings saved locally (Turso API unavailable):", res.error);
    return optimistic;
  }
  const s = res.data.settings;
  const nextSettings: MonthlyResetSettings = {
    monthly_reset_enabled: Boolean(s.monthly_reset_enabled),
    monthly_reset_day: Math.min(28, Math.max(1, Number(s.monthly_reset_day || 1))),
    cycle_start_date: String(s.cycle_start_date || ""),
    cycle_reset_at: String(s.cycle_reset_at || ""),
    last_reset_period: String(s.last_reset_period || ""),
  };
  saveLocalMonthlyResetSettings(email, nextSettings);
  return nextSettings;
}

export async function triggerManualMonthlyResetAPI(
  email: string,
  resetDay: number
): Promise<MonthlyResetSettings> {
  const safeDay = Math.min(28, Math.max(1, Number(resetDay || 1)));
  const res = await safeFetchJson<any>("/api/users/monthly-reset/manual", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "user-email": email },
    body: JSON.stringify({
      email,
      resetDay: safeDay,
      clientLocalDate: getDeviceLocalDate(),
    }),
  });
  if (!res.ok || !res.data?.settings) {
    throw new Error(res.error || "Gagal mereset saldo bulan ini");
  }
  const s = res.data.settings;
  const nextSettings: MonthlyResetSettings = {
    monthly_reset_enabled: Boolean(s.monthly_reset_enabled),
    monthly_reset_day: Math.min(28, Math.max(1, Number(s.monthly_reset_day || 1))),
    cycle_start_date: String(s.cycle_start_date || ""),
    cycle_reset_at: String(s.cycle_reset_at || ""),
    last_reset_period: String(s.last_reset_period || ""),
  };
  saveLocalMonthlyResetSettings(email, nextSettings);
  return nextSettings;
}
