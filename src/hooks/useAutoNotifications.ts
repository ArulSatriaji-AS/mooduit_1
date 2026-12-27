import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Bell, X } from 'lucide-react';

export const NOTIF_MASTER_KEY = 'notif_enabled';
export const NOTIF_DAILY_KEY = 'mooduit_notif_daily_enabled';
export const NOTIF_BIRTHDAY_KEY = 'mooduit_notif_birthday_enabled';

export function getAutoNotifPrefs(): { enabled: boolean; dailyEnabled: boolean; birthdayEnabled: boolean } {
  if (typeof window === 'undefined') {
    return { enabled: true, dailyEnabled: true, birthdayEnabled: true };
  }
  const masterRaw = localStorage.getItem(NOTIF_MASTER_KEY);
  const dailyRaw = localStorage.getItem(NOTIF_DAILY_KEY);
  const bdayRaw = localStorage.getItem(NOTIF_BIRTHDAY_KEY);
  const legacyEnabled =
    (dailyRaw === null ? true : dailyRaw === 'true') ||
    (bdayRaw === null ? true : bdayRaw === 'true');
  const enabled = masterRaw === null ? legacyEnabled : masterRaw === 'true';
  return {
    enabled,
    dailyEnabled: masterRaw !== null ? enabled : (dailyRaw === null ? true : dailyRaw === 'true'),
    birthdayEnabled: masterRaw !== null ? enabled : (bdayRaw === null ? true : bdayRaw === 'true'),
  };
}

export function setAutoNotifMaster(enabled: boolean) {
  try {
    const val = enabled ? 'true' : 'false';
    localStorage.setItem(NOTIF_MASTER_KEY, val);
    localStorage.setItem(NOTIF_DAILY_KEY, val);
    localStorage.setItem(NOTIF_BIRTHDAY_KEY, val);
    window.dispatchEvent(new Event('autoNotifPrefsUpdated'));
  } catch {
    // ignore storage errors
  }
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

function showInAppNotificationBanner(title: string, body: string, id: string) {
  toast.custom(
    (tObj) =>
      React.createElement(
        'div',
        {
          className: `max-w-md w-full bg-[#112F58] text-white border border-[#B9AB8C]/60 shadow-2xl rounded-2xl px-4 py-3 flex items-start gap-3 transition-all ${
            tObj.visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'
          }`,
          role: 'alert',
        },
        React.createElement(
          'div',
          {
            className: 'w-9 h-9 rounded-xl bg-[#B9AB8C]/25 text-[#B9AB8C] flex items-center justify-center shrink-0 mt-0.5',
          },
          React.createElement(Bell, { size: 18, strokeWidth: 1.9 }),
        ),
        React.createElement(
          'div',
          { className: 'flex-1 min-w-0' },
          React.createElement('p', { className: 'text-sm font-extrabold text-white m-0 leading-snug' }, title),
          React.createElement('p', { className: 'text-xs font-medium text-slate-200 mt-0.5 mb-0 leading-relaxed' }, body),
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () => toast.dismiss(tObj.id),
            'aria-label': 'Tutup notifikasi',
            className: 'p-1 rounded-full text-slate-300 hover:text-white hover:bg-white/10 border-0 bg-transparent cursor-pointer shrink-0',
          },
          React.createElement(X, { size: 16 }),
        ),
      ),
    {
      id,
      position: 'top-center',
      duration: 9000,
    },
  );
}

async function dispatchNotification(
  title: string,
  body: string,
  tag: string,
  showInAppFallback: boolean = true,
) {
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      let sentSw = false;
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, {
            body,
            tag,
            icon: '/favicon.ico',
          });
          sentSw = true;
        }
      }
      if (!sentSw) {
        new Notification(title, { body, tag });
      }
    } catch {
      // fallback banner below handles blocked iframe / device alerts
    }
  }

  // Always show a top in-app banner so reminders remain visible even if browser/iframe blocks OS popups
  if (showInAppFallback) {
    showInAppNotificationBanner(title, body, tag);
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
    const evaluateSchedules = () => {
      const { enabled, dailyEnabled, birthdayEnabled } = getAutoNotifPrefs();
      const now = new Date();
      const { year, hour, today } = getLocalDateParts(now);
      const isEn = language === 'en';
      const displayName = (userName || (userEmail ? userEmail.split('@')[0] : '') || (isEn ? 'Friend' : 'Sobat')).trim();

      // 1. Local birthday match (00:00 start of day, deduped per year via notif_bday_YYYY)
      const isBdayToday = isDobMatchingLocalToday(userDob || '', now);
      setIsBirthdayTodayLocal(isBdayToday);

      if (enabled && birthdayEnabled && isBdayToday) {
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

      // 2. Daily 14:00 anti-spam transaction reminder (00:00:00 today through current time >= 14:00)
      if (!isTransactionsLoading && enabled && dailyEnabled && hour >= 14) {
        const sentKey = `notif_sent_${today}`;
        const alreadySentToday =
          localStorage.getItem('reminderSentDate') === today ||
          Boolean(localStorage.getItem(sentKey));

        if (!alreadySentToday) {
          const startOfTodayMs = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate(),
            0,
            0,
            0,
            0,
          ).getTime();
          const nowMs = now.getTime();

          const hasTxToday = transactions.some((tx) => {
            const candidates = [tx?.tanggal, tx?.date, tx?.created_at, tx?.recorded_at];
            return candidates.some((raw) => {
              if (!raw) return false;
              const str = String(raw).trim();
              if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
                return str === today;
              }
              const parsedMs = new Date(str).getTime();
              if (Number.isFinite(parsedMs)) {
                return parsedMs >= startOfTodayMs && parsedMs <= nowMs;
              }
              return str.slice(0, 10) === today;
            });
          });

          if (hasTxToday) {
            try {
              localStorage.setItem('reminderSentDate', today);
              localStorage.setItem(sentKey, 'skipped_has_tx');
            } catch {
              // ignore
            }
          } else {
            try {
              localStorage.setItem('reminderSentDate', today);
              localStorage.setItem(sentKey, 'sent');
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

    // Run immediately on open/change, every 30 seconds, and whenever tab returns active
    evaluateSchedules();
    const intervalId = window.setInterval(evaluateSchedules, 30_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        evaluateSchedules();
      }
    };

    // Also schedule exact trigger right at next local midnight (00:00:01) and today's 14:00:00
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());
    const midnightTimer = window.setTimeout(evaluateSchedules, msUntilMidnight);

    const todayReminderTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 14, 0, 0, 0);
    const msUntilReminder = todayReminderTime.getTime() - now.getTime();
    const reminderTimer =
      msUntilReminder > 0 ? window.setTimeout(evaluateSchedules, msUntilReminder) : null;

    const onPrefsOrDob = () => evaluateSchedules();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('autoNotifPrefsUpdated', onPrefsOrDob);
    window.addEventListener('profileUpdated', onPrefsOrDob);

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(midnightTimer);
      if (reminderTimer !== null) window.clearTimeout(reminderTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('autoNotifPrefsUpdated', onPrefsOrDob);
      window.removeEventListener('profileUpdated', onPrefsOrDob);
    };
  }, [userEmail, userName, userDob, transactions, language, isTransactionsLoading]);

  return { isBirthdayTodayLocal };
}
