export interface SendBirthdayEmailParams {
  userEmail: string;
  userName: string;
  customAiMessage: string;
  posterDataUrl: string;
  isTest?: boolean;
}

export interface SendBirthdayEmailResult {
  success: boolean;
  sent: boolean;
  alreadySent?: boolean;
  demo?: boolean;
  provider: "emailjs" | "resend" | "smtp" | "none";
  message: string;
}

const getBirthdayYearStorageKey = (email: string) =>
  `mooduit_last_birthday_year_${email.trim().toLowerCase()}`;

export function getLocalBirthdayYear(userEmail: string): number | null {
  if (!userEmail) return null;
  try {
    const raw = localStorage.getItem(getBirthdayYearStorageKey(userEmail));
    return raw ? Number(raw) || null : null;
  } catch {
    return null;
  }
}

export function setLocalBirthdayYear(userEmail: string, year: number): void {
  if (!userEmail) return;
  try {
    localStorage.setItem(getBirthdayYearStorageKey(userEmail), String(year));
  } catch (_) {}
}

export async function markBirthdayYearInDb(userEmail: string, year: number): Promise<void> {
  if (!userEmail) return;
  setLocalBirthdayYear(userEmail, year);
  try {
    await fetch("/api/birthday/mark-shown", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: userEmail, year }),
    });
  } catch (_) {}
}

export async function fetchAiBirthdayWish(
  userName: string,
  language: "id" | "en" = "id"
): Promise<string> {
  const fallbackWish =
    language === "en"
      ? `Happy birthday, ${userName}! Wishing you great health, blessed abundance, and steady steps toward all your financial dreams.`
      : `Selamat ulang tahun, ${userName}! Semoga selalu sehat, bahagia, rezekimu berkah dan melimpah, serta makin dekat mewujudkan semua impian finansialmu.`;

  try {
    const response = await fetch("/api/birthday/message", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userName, language }),
    });
    if (!response.ok) return fallbackWish;
    const data = await response.json().catch(() => ({}));
    return String(data.message || "").trim() || fallbackWish;
  } catch {
    return fallbackWish;
  }
}

export async function sendBirthdayEmail({
  userEmail,
  userName,
  customAiMessage,
  posterDataUrl,
  isTest = false,
}: SendBirthdayEmailParams): Promise<SendBirthdayEmailResult> {
  const cleanEmail = String(userEmail || "").trim().toLowerCase();
  if (!cleanEmail) {
    return {
      success: false,
      sent: false,
      provider: "none",
      message: "Email pengguna tidak tersedia.",
    };
  }

  // 1. Try EmailJS client-side REST API if Vite EmailJS credentials are configured
  const emailJsServiceId = import.meta.env.VITE_EMAILJS_SERVICE_ID || "";
  const emailJsTemplateId = import.meta.env.VITE_EMAILJS_TEMPLATE_ID || "";
  const emailJsPublicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY || "";

  if (emailJsServiceId && emailJsTemplateId && emailJsPublicKey) {
    try {
      const emailJsRes = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service_id: emailJsServiceId,
          template_id: emailJsTemplateId,
          user_id: emailJsPublicKey,
          template_params: {
            to_email: cleanEmail,
            to_name: userName,
            user_name: userName,
            message: customAiMessage,
            poster_image: posterDataUrl,
            app_name: "MOODUIT",
          },
        }),
      });

      if (emailJsRes.ok) {
        if (!isTest) {
          await markBirthdayYearInDb(cleanEmail, new Date().getFullYear());
        }
        return {
          success: true,
          sent: true,
          provider: "emailjs",
          message: "Email ucapan ulang tahun berhasil dikirim melalui EmailJS!",
        };
      }
    } catch (err) {
      console.warn("EmailJS delivery failed, trying server Resend/SMTP fallback:", err);
    }
  }

  // 2. Call backend endpoint (supports Resend API and Nodemailer SMTP + DB year lock)
  const response = await fetch("/api/birthday/send-email", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: cleanEmail,
      userName,
      customAiMessage,
      posterDataUrl,
      isTest,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Gagal memproses pengiriman email ulang tahun.");
  }

  if (!isTest && data.last_birthday_year) {
    setLocalBirthdayYear(cleanEmail, Number(data.last_birthday_year));
  }

  return {
    success: Boolean(data.success),
    sent: Boolean(data.sent),
    alreadySent: Boolean(data.alreadySent),
    demo: Boolean(data.demo),
    provider: data.provider || "none",
    message: data.message || "Proses ulang tahun selesai.",
  };
}
