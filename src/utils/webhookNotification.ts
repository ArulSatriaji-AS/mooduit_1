import { mapDBToFrontend } from "./api";

export interface WebhookNotificationPayload {
  token: string;
  app_name: string;
  notification_text: string;
}

export interface WebhookParsedTransaction {
  jenis: "pengeluaran" | "pemasukan";
  nominal: number;
  kategori: string;
  catatan: string;
}

export interface WebhookNotificationResponse {
  success: boolean;
  parsed: WebhookParsedTransaction;
  transaction: any;
  currentStreak?: number;
  streakIncreasedToday?: boolean;
  error?: string;
}

const getTokenStorageKey = (email: string) =>
  `mooduit_webhook_token_${email.trim().toLowerCase()}`;

export async function fetchOrCreateWebhookToken(userEmail: string): Promise<string> {
  const cleanEmail = String(userEmail || "").trim().toLowerCase();
  if (!cleanEmail) return "";

  const response = await fetch(
    `/api/webhook/token?email=${encodeURIComponent(cleanEmail)}`,
    { credentials: "include" }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.webhook_token) {
    throw new Error(data.error || "Gagal mengambil token webhook");
  }
  try {
    localStorage.setItem(getTokenStorageKey(cleanEmail), data.webhook_token);
  } catch (_) {}
  return String(data.webhook_token);
}

export async function resetWebhookToken(userEmail: string): Promise<string> {
  const cleanEmail = String(userEmail || "").trim().toLowerCase();
  if (!cleanEmail) throw new Error("Email pengguna wajib tersedia");

  const response = await fetch("/api/webhook/token/reset", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: cleanEmail }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.webhook_token) {
    throw new Error(data.error || "Gagal mereset token webhook");
  }
  try {
    localStorage.setItem(getTokenStorageKey(cleanEmail), data.webhook_token);
  } catch (_) {}
  return String(data.webhook_token);
}

export async function handleNotificationWebhook(
  payload: WebhookNotificationPayload
): Promise<WebhookNotificationResponse> {
  const response = await fetch("/api/webhook/notification", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: payload.token,
      app_name: payload.app_name,
      notification_text: payload.notification_text,
      clientLocalDate: new Date().toLocaleDateString("en-CA"),
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    throw new Error(data.error || "Gagal memproses notifikasi webhook");
  }

  return {
    success: true,
    parsed: data.parsed,
    transaction: mapDBToFrontend(data.transaction),
    currentStreak: data.currentStreak,
    streakIncreasedToday: data.streakIncreasedToday,
  };
}
