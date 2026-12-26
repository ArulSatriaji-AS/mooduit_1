function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getHeaderValue(header: unknown, fallback: string, maxLength = 256): string {
  const raw = Array.isArray(header) ? header[0] : header;
  const text = typeof raw === 'string' ? raw.trim() : '';
  return (text || fallback).slice(0, maxLength);
}

function getWitaTimestamp(): string {
  try {
    return (
      new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Makassar',
        dateStyle: 'full',
        timeStyle: 'medium',
      }).format(new Date()) + ' WITA'
    );
  } catch {
    return new Date().toISOString();
  }
}

export default async function handler(req: any, res: any) {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();

  if (!token || !chatId) {
    return res.status(500).json({
      ok: false,
      error: 'TELEGRAM_BOT_TOKEN atau TELEGRAM_CHAT_ID belum dikonfigurasi di environment server.',
    });
  }

  if (!/^[A-Za-z0-9:_-]+$/.test(token)) {
    return res.status(500).json({
      ok: false,
      error: 'Format TELEGRAM_BOT_TOKEN tidak valid.',
    });
  }

  try {
    const headers = req?.headers || {};
    const forwardedFor = getHeaderValue(headers['x-forwarded-for'], 'Tidak diketahui', 120);
    const ip = forwardedFor.split(',')[0].trim() || 'Tidak diketahui';
    const userAgent = getHeaderValue(headers['user-agent'], 'Tidak diketahui', 300);
    const host = getHeaderValue(headers['host'], 'Tidak diketahui', 150);
    const rawPath = typeof req?.url === 'string' && req.url.trim() ? req.url.trim() : '/api/test-alert';
    const path = rawPath.slice(0, 200);
    const waktu = getWitaTimestamp();

    const message = [
      '🚨 <b>ALERT KEAMANAN SERVER</b>',
      '',
      `<b>Host:</b> <code>${escapeHtml(host)}</code>`,
      `<b>Path:</b> <code>${escapeHtml(path)}</code>`,
      `<b>IP (x-forwarded-for):</b> <code>${escapeHtml(ip)}</code>`,
      `<b>User-Agent:</b> <code>${escapeHtml(userAgent)}</code>`,
      `<b>Waktu:</b> ${escapeHtml(waktu)}`,
    ].join('\n');

    const telegramUrl = `https://api.telegram.org/bot${token}/sendMessage`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    let telegramRes: Response;
    try {
      telegramRes = await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    const data: any = await telegramRes.json().catch(() => null);

    if (!telegramRes.ok || !data?.ok) {
      return res.status(500).json({
        ok: false,
        error: data?.description || `Gagal mengirim notifikasi ke Telegram (HTTP ${telegramRes.status}).`,
      });
    }

    return res.status(200).json({
      ok: true,
      message: 'Notifikasi berhasil dikirim ke Telegram!',
    });
  } catch (err: any) {
    const safeError = err?.name === 'AbortError'
      ? 'Permintaan ke API Telegram melebihi batas waktu.'
      : String(err?.message || 'Terjadi kesalahan saat mengirim notifikasi ke Telegram.').replaceAll(token, '[REDACTED]');

    return res.status(500).json({
      ok: false,
      error: safeError,
    });
  }
}
