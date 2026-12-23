import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

export const NOTIF_DAILY_KEY = 'mooduit_notif_daily_enabled';
export const NOTIF_BIRTHDAY_KEY = 'mooduit_notif_birthday_enabled';

export function getAutoNotifPrefs(): { dailyEnabled: boolean; birthdayEnabled: boolean } {
  if (typeof window === 'undefined') {
    return { dailyEnabled: true, birthdayEnabled: true };
  }
  const dailyRaw = localStorage.getItem(NOTIF_DAILY_KEY);
  const bdayRaw = localStorage.getItem(NOTIF_BIRTHDAY_KEY);
  return {
    dailyEnabled: dailyRaw === null ? true : dailyRaw === 'true',
    birthdayEnabled: bdayRaw === null ? true : bdayRaw === 'true',
  };
}

export function setAutoNotifPref(key: typeof NOTIF_DAILY_KEY | typeof NOTIF_BIRTHDAY_KEY, value: boolean) {
  try {
    localStorage.setItem(key, value ? 'true' : 'false');
    window.dispatchEvent(new Event('autoNotifPrefsUpdated'));
  } catch {
    // ignore storage errors
  }
}

export function getLocalDateParts(date: Date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = date.getHours();
  return {
    year: String(year),
    month,
    day,
    hour,
    mmdd: `${month}-${day}`,
    today: `${year}-${month}-${day}`,
  };
}

export function isDobMatchingLocalToday(dob: string, date: Date = new Date()): boolean {
  if (!dob) return false;
  const match = String(dob).match(/^\d{4}-(\d{2})-(\d{2})/);
  if (!match) return false;
  const { mmdd } = getLocalDateParts(date);
  return `${match[1]}-${match[2]}` === mmdd;
}

async function dispatchNotification(
  title: string,
  body: string,
  tag: string,
  toastFallback: boolean = true,
) {
  let shownViaBrowser = false;

  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, {
            body,
            tag,
            icon: '/favicon.ico',
          });
          shownViaBrowser = true;
        }
      }
      if (!shownViaBrowser) {
        new Notification(title, { body, tag });
        shownViaBrowser = true;
      }
    } catch {
      shownViaBrowser = false;
    }
  }

  if (!shownViaBrowser && toastFallback) {
    toast(`${title} — ${body}`, { duration: 6000 });
  }
}

interface UseAutoNotificationsParams {
  userEmail?: string;
  userName?: string;
  userDob?: string;
  transactions?: any[];
  language?: string;
  isTransactionsLoading?: boolean;
}

export function useAutoNotifications({
  userEmail,
  userName,
  userDob,
  transactions = [],
  language = 'id',
  isTransactionsLoading = false,
}: UseAutoNotificationsParams) {
  const [isBirthdayTodayLocal, setIsBirthdayTodayLocal] = useState<boolean>(() =>
    isDobMatchingLocalToday(userDob || ''),
  );

  useEffect(() => {
    setIsBirthdayTodayLocal(isDobMatchingLocalToday(userDob || ''));
  }, [userDob]);

  useEffect(() => {
    if (!userEmail) return;

    const evaluateSchedules = () => {
      const { dailyEnabled, birthdayEnabled } = getAutoNotifPrefs();
      const now = new Date();
      const { year, hour, today } = getLocalDateParts(now);
      const isEn = language === 'en';
      const displayName = (userName || userEmail.split('@')[0] || (isEn ? 'Friend' : 'Sobat')).trim();

      // 1. Check local birthday match (00:00 start of day, deduped per year via notif_bday_YYYY)
      const isBdayToday = isDobMatchingLocalToday(userDob || '', now);
      setIsBirthdayTodayLocal(isBdayToday);

      if (birthdayEnabled && isBdayToday) {
        const bdayKey = `notif_bday_${year}`;
        if (!localStorage.getItem(bdayKey)) {
          try {
            localStorage.setItem(bdayKey, 'sent');
          } catch {
            // ignore
          }
          const title = isEn ? `Happy Birthday, ${displayName}!` : `Selamat Ulang Tahun, ${displayName}!`;
          const body = isEn
            ? 'Wishing you health, joy, and financial goals achieved this year!'
            : 'Semoga panjang umur, sehat selalu, rezeki lancar, dan seluruh target finansialmu tercapai.';
          void dispatchNotification(title, body, `mooduit-bday-${year}`, true);
        }
      }

      // 2. Daily 14:00 anti-spam transaction reminder (window: 14:00 - 20:59, deduped via notif_daily_YYYY-MM-DD)
      if (!isTransactionsLoading && dailyEnabled && hour >= 14 && hour < 21) {
        const dailyKey = `notif_daily_${today}`;
        if (!localStorage.getItem(dailyKey)) {
          const hasTxToday = transactions.some((tx) => {
            const rawDate = String(tx?.tanggal || tx?.date || tx?.created_at || '');
            return rawDate.slice(0, 10) === today;
          });

          if (hasTxToday) {
            try {
              localStorage.setItem(dailyKey, 'skipped_has_tx');
            } catch {
              // ignore
            }
          } else {
            try {
              localStorage.setItem(dailyKey, 'sent');
            } catch {
              // ignore
            }
            const title = isEn ? 'Time to Log Your Finances' : 'Waktunya Catat Keuangan';
            const body = isEn
              ? 'No transactions recorded today yet. Log your spending now!'
              : 'Belum ada transaksi tercatat hari ini. Yuk catat pengeluaranmu sekarang!';
            void dispatchNotification(title, body, `mooduit-daily-${today}`, true);
          }
        }
      }
    };

    // Run immediately on open/change and every 30 seconds
    evaluateSchedules();
    const intervalId = window.setInterval(evaluateSchedules, 30_000);

    // Also schedule exact trigger right at next local midnight (00:00:01)
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());
    const midnightTimer = window.setTimeout(evaluateSchedules, msUntilMidnight);

    const onPrefsOrDob = () => evaluateSchedules();
    window.addEventListener('autoNotifPrefsUpdated', onPrefsOrDob);
    window.addEventListener('profileUpdated', onPrefsOrDob);

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(midnightTimer);
      window.removeEventListener('autoNotifPrefsUpdated', onPrefsOrDob);
      window.removeEventListener('profileUpdated', onPrefsOrDob);
    };
  }, [userEmail, userName, userDob, transactions, language, isTransactionsLoading]);

  return { isBirthdayTodayLocal };
}
