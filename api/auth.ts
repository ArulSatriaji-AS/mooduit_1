import crypto from 'crypto';
import { createClient as createWebClient } from '@libsql/client/web';

export const GOOGLE_NO_PASSWORD_MESSAGE =
  'Akun ini terhubung dengan Google dan belum memiliki kata sandi. Silakan masuk dengan Google atau atur kata sandi di Pengaturan.';

const SCRYPT_KEY_LENGTH = 64;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
let cachedFallbackSecret: string | null = null;

export function getSessionSecret(): string {
  const explicit = (process.env.SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  if (cachedFallbackSecret) return cachedFallbackSecret;

  // Derive a stable server-only HMAC secret from configured backend secrets so
  // restarts and serverless cold starts do not invalidate active user sessions.
  const seedMaterial = [
    process.env.TURSO_AUTH_TOKEN || '',
    process.env.GOOGLE_CLIENT_SECRET || '',
    process.env.GEMINI_API_KEY || '',
    process.env.RESEND_API_KEY || '',
    process.env.SMTP_PASSWORD || '',
    process.env.TURSO_DATABASE_URL || '',
  ]
    .map((v) => v.trim())
    .filter(Boolean)
    .join('|');

  if (seedMaterial) {
    cachedFallbackSecret = crypto
      .createHmac('sha256', 'mooduit-stable-session-key-v1')
      .update(seedMaterial)
      .digest('hex');
  } else {
    cachedFallbackSecret = crypto.randomBytes(32).toString('hex');
  }
  return cachedFallbackSecret;
}

export function normalizeEmail(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(
  plain: string,
  storedHash?: string | null,
  legacyPlain?: string | null,
): { ok: boolean; needsUpgrade: boolean } {
  const input = String(plain ?? '');
  const hashVal = String(storedHash ?? '').trim();

  if (hashVal.startsWith('scrypt:')) {
    const parts = hashVal.split(':');
    if (parts.length !== 3) return { ok: false, needsUpgrade: false };
    const [, salt, hexKey] = parts;
    try {
      const derived = crypto.scryptSync(input, salt, SCRYPT_KEY_LENGTH);
      const expected = Buffer.from(hexKey, 'hex');
      if (derived.length !== expected.length) return { ok: false, needsUpgrade: false };
      return { ok: crypto.timingSafeEqual(derived, expected), needsUpgrade: false };
    } catch {
      return { ok: false, needsUpgrade: false };
    }
  }

  const candidatePlain = (hashVal || String(legacyPlain ?? '')).trim();
  if (!candidatePlain) return { ok: false, needsUpgrade: false };

  const a = Buffer.from(input.trim(), 'utf8');
  const b = Buffer.from(candidatePlain, 'utf8');
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  return { ok, needsUpgrade: ok };
}

export function parseAuthProviders(raw: unknown, hasPassword = false): string[] {
  const tokens = String(raw || '')
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);

  const set = new Set<string>();
  for (const t of tokens) {
    if (t === 'local' || t === 'password') set.add('password');
    else if (t === 'hybrid') {
      set.add('google');
      set.add('password');
    } else if (t === 'google' || t === 'demo') {
      set.add(t);
    }
  }
  if (hasPassword && !set.has('demo')) set.add('password');
  return Array.from(set).sort();
}

export function mergeAuthProviders(
  current: unknown,
  add: 'google' | 'password' | 'demo',
  hasPassword = false,
): string {
  const list = new Set(parseAuthProviders(current, hasPassword));
  list.add(add);
  return Array.from(list).sort().join(',');
}

export function legacyAuthProviderFromProviders(providers: string): string {
  const list = new Set(parseAuthProviders(providers));
  if (list.has('google') && list.has('password')) return 'hybrid';
  if (list.has('google')) return 'google';
  if (list.has('demo')) return 'demo';
  return 'local';
}

export function hasUserPassword(user: any): boolean {
  const h = String(user?.password_hash ?? '').trim();
  const legacy = String(user?.password ?? '').trim();
  return Boolean(h || legacy);
}

export function serializeUser(user: any, extra: Record<string, any> = {}) {
  const email = normalizeEmail(user?.email);
  const pwdSet = hasUserPassword(user);
  const authProviders =
    parseAuthProviders(user?.auth_providers || user?.authProvider, pwdSet).join(',') ||
    (pwdSet ? 'password' : 'google');
  const avatar = user?.avatar_url || user?.picture || '';
  const dob = user?.dob || '';

  return {
    id: user?.id ? String(user.id) : email,
    email,
    name: user?.name || (email ? email.split('@')[0] : 'Sobat Cuan'),
    picture: avatar,
    avatar_url: avatar,
    dob,
    birth_date: dob,
    last_birthday_year: user?.last_birthday_year ? Number(user.last_birthday_year) : null,
    monthly_reset_enabled: Boolean(Number(user?.monthly_reset_enabled || 0)),
    monthly_reset_day: Number(user?.monthly_reset_day || 1),
    cycle_start_date: user?.cycle_start_date || '',
    cycle_reset_at: user?.cycle_reset_at || '',
    last_reset_period: user?.last_reset_period || '',
    auth_providers: authProviders,
    authProvider: legacyAuthProviderFromProviders(authProviders),
    has_password: pwdSet,
    updated_at: user?.updated_at || new Date().toISOString(),
    ...extra,
  };
}

export async function migrateUsersTableToEmailPK(db: any): Promise<void> {
  const infoRes = await db.execute('PRAGMA table_info(users)');
  const cols: any[] = infoRes.rows || [];
  if (cols.length === 0) {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS users (
        email TEXT PRIMARY KEY,
        name TEXT,
        password_hash TEXT NULL,
        auth_providers TEXT NOT NULL DEFAULT 'password',
        avatar_url TEXT NULL,
        updated_at TEXT,
        id TEXT,
        password TEXT,
        picture TEXT,
        authProvider TEXT,
        resetToken TEXT,
        resetTokenExpiry INTEGER
      )
    `);
    return;
  }

  const emailCol = cols.find((c) => String(c.name).toLowerCase() === 'email');
  const colNames = new Set(cols.map((c) => String(c.name)));

  // Already migrated to email PRIMARY KEY — ensure required columns exist
  if (emailCol && Number(emailCol.pk) === 1) {
    const requiredCols: Array<[string, string]> = [
      ['password_hash', 'TEXT NULL'],
      ['auth_providers', "TEXT NOT NULL DEFAULT 'password'"],
      ['avatar_url', 'TEXT NULL'],
      ['updated_at', 'TEXT'],
      ['id', 'TEXT'],
      ['password', 'TEXT'],
      ['picture', 'TEXT'],
      ['authProvider', 'TEXT'],
    ];
    for (const [col, def] of requiredCols) {
      if (!colNames.has(col)) {
        try {
          await db.execute(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
        } catch {}
      }
    }
    return;
  }

  // Migrate legacy id-PK users table to email TEXT PRIMARY KEY without losing rows
  const existingRowsRes = await db.execute('SELECT * FROM users');
  const existingRows: any[] = existingRowsRes.rows || [];
  const nowIso = new Date().toISOString();

  await db.execute('PRAGMA foreign_keys = OFF');
  try {
    await db.execute('DROP TABLE IF EXISTS users_new_email_pk');
    await db.execute(`
      CREATE TABLE users_new_email_pk (
        email TEXT PRIMARY KEY,
        name TEXT,
        password_hash TEXT NULL,
        auth_providers TEXT NOT NULL DEFAULT 'password',
        avatar_url TEXT NULL,
        updated_at TEXT,
        id TEXT,
        password TEXT,
        picture TEXT,
        authProvider TEXT,
        resetToken TEXT,
        resetTokenExpiry INTEGER,
        streakCount INTEGER DEFAULT 0,
        current_streak INTEGER DEFAULT 0,
        last_active_date TEXT,
        lastActiveDate TEXT,
        lost_streak INTEGER DEFAULT 0,
        restore_count INTEGER DEFAULT 0,
        last_restore_month TEXT,
        streak_started_date TEXT,
        streak_last_evaluated_date TEXT,
        streak_missed_dates TEXT DEFAULT '[]',
        dob TEXT,
        webhook_token TEXT,
        last_birthday_year INTEGER,
        pockets_initialized INTEGER DEFAULT 0,
        monthly_reset_enabled INTEGER DEFAULT 0,
        monthly_reset_day INTEGER DEFAULT 1,
        cycle_start_date TEXT,
        cycle_reset_at TEXT,
        last_reset_period TEXT
      )
    `);

    for (const row of existingRows) {
      const normalizedEmail = normalizeEmail(row.email);
      if (!normalizedEmail) continue;

      const rawHash = String(row.password_hash ?? '').trim();
      const rawLegacyPwd = String(row.password ?? '').trim();
      let finalHash: string | null = null;
      if (rawHash.startsWith('scrypt:')) {
        finalHash = rawHash;
      } else if (rawHash) {
        finalHash = hashPassword(rawHash);
      } else if (rawLegacyPwd) {
        finalHash = hashPassword(rawLegacyPwd);
      }

      const providers =
        parseAuthProviders(row.auth_providers || row.authProvider, Boolean(finalHash)).join(',') ||
        (finalHash ? 'password' : 'google');
      const legacyProvider = legacyAuthProviderFromProviders(providers);
      const avatar = row.avatar_url || row.picture || null;

      await db.execute({
        sql: `INSERT OR REPLACE INTO users_new_email_pk (
          email, name, password_hash, auth_providers, avatar_url, updated_at,
          id, password, picture, authProvider, resetToken, resetTokenExpiry,
          streakCount, current_streak, last_active_date, lastActiveDate,
          lost_streak, restore_count, last_restore_month,
          streak_started_date, streak_last_evaluated_date, streak_missed_dates,
          dob, webhook_token, last_birthday_year, pockets_initialized,
          monthly_reset_enabled, monthly_reset_day, cycle_start_date,
          cycle_reset_at, last_reset_period
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          normalizedEmail,
          row.name || normalizedEmail.split('@')[0],
          finalHash,
          providers,
          avatar,
          row.updated_at || nowIso,
          row.id ? String(row.id) : String(Date.now()),
          avatar,
          legacyProvider,
          row.resetToken || null,
          row.resetTokenExpiry ?? null,
          Number(row.streakCount ?? row.current_streak ?? 0),
          Number(row.current_streak ?? row.streakCount ?? 0),
          row.last_active_date || null,
          row.lastActiveDate || null,
          Number(row.lost_streak || 0),
          Number(row.restore_count || 0),
          row.last_restore_month || null,
          row.streak_started_date || null,
          row.streak_last_evaluated_date || null,
          row.streak_missed_dates || '[]',
          row.dob || null,
          row.webhook_token || null,
          row.last_birthday_year ?? null,
          Number(row.pockets_initialized || 0),
          Number(row.monthly_reset_enabled || 0),
          Number(row.monthly_reset_day || 1),
          row.cycle_start_date || null,
          row.cycle_reset_at || null,
          row.last_reset_period || null,
        ],
      });
    }

    await db.execute('DROP TABLE users');
    await db.execute('ALTER TABLE users_new_email_pk RENAME TO users');
  } finally {
    await db.execute('PRAGMA foreign_keys = ON');
  }
}

export async function findUserByEmail(db: any, email: string): Promise<any | null> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) return null;
  const res = await db.execute({
    sql: 'SELECT * FROM users WHERE email = ? OR LOWER(email) = ? LIMIT 1',
    args: [cleanEmail, cleanEmail],
  });
  return res.rows?.[0] || null;
}

export async function upsertGoogleUser(
  db: any,
  input: { email: string; name?: string; picture?: string },
): Promise<any> {
  const cleanEmail = normalizeEmail(input.email);
  const nowIso = new Date().toISOString();
  const existing = await findUserByEmail(db, cleanEmail);

  if (!existing) {
    const id = String(Date.now());
    const userName = String(input.name || '').trim() || cleanEmail.split('@')[0] || 'Sobat Cuan';
    const userAvatar = String(input.picture || '').trim() || null;

    await db.execute({
      sql: `INSERT INTO users (
        email, name, password_hash, auth_providers, avatar_url, updated_at,
        id, password, picture, authProvider
      ) VALUES (?, ?, NULL, 'google', ?, ?, ?, NULL, ?, 'google')`,
      args: [cleanEmail, userName, userAvatar, nowIso, id, userAvatar || ''],
    });

    return {
      email: cleanEmail,
      id,
      name: userName,
      password_hash: null,
      auth_providers: 'google',
      avatar_url: userAvatar,
      picture: userAvatar || '',
      authProvider: 'google',
      updated_at: nowIso,
    };
  }

  const pwdExists = hasUserPassword(existing);
  const nextProviders = mergeAuthProviders(existing.auth_providers || existing.authProvider, 'google', pwdExists);
  const nextLegacyProvider = legacyAuthProviderFromProviders(nextProviders);
  const nextName =
    existing.name && existing.name !== 'Sobat Cuan'
      ? String(existing.name)
      : String(input.name || existing.name || 'Sobat Cuan').trim();
  const existingAvatar = String(existing.avatar_url || existing.picture || '').trim();
  const nextAvatar = existingAvatar || String(input.picture || '').trim() || null;

  await db.execute({
    sql: `UPDATE users
          SET name = ?, auth_providers = ?, authProvider = ?, avatar_url = ?, picture = ?, updated_at = ?
          WHERE LOWER(email) = ?`,
    args: [nextName, nextProviders, nextLegacyProvider, nextAvatar, nextAvatar || '', nowIso, cleanEmail],
  });

  return {
    ...existing,
    email: cleanEmail,
    name: nextName,
    auth_providers: nextProviders,
    authProvider: nextLegacyProvider,
    avatar_url: nextAvatar,
    picture: nextAvatar || '',
    updated_at: nowIso,
  };
}

export async function loginWithEmailPassword(
  db: any,
  input: { email: string; password: string },
): Promise<{ status: number; body: any; user?: any }> {
  const cleanEmail = normalizeEmail(input.email);
  const rawPassword = String(input.password ?? '');

  if (!cleanEmail || !rawPassword) {
    return { status: 400, body: { error: 'Email dan kata sandi wajib diisi' } };
  }

  const user = await findUserByEmail(db, cleanEmail);
  if (!user) {
    return { status: 404, body: { error: 'Email tidak terdaftar!' } };
  }

  if (!hasUserPassword(user)) {
    return { status: 400, body: { error: GOOGLE_NO_PASSWORD_MESSAGE } };
  }

  const check = verifyPassword(rawPassword, user.password_hash, user.password);
  if (!check.ok) {
    return { status: 401, body: { error: 'Kata sandi salah!' } };
  }

  let updatedUser = { ...user, email: cleanEmail };
  if (check.needsUpgrade) {
    const upgradedHash = hashPassword(rawPassword);
    const nextProviders = mergeAuthProviders(user.auth_providers || user.authProvider, 'password', true);
    const nowIso = new Date().toISOString();
    await db.execute({
      sql: `UPDATE users
            SET password_hash = ?, password = NULL, auth_providers = ?, authProvider = ?, updated_at = ?
            WHERE LOWER(email) = ?`,
      args: [upgradedHash, nextProviders, legacyAuthProviderFromProviders(nextProviders), nowIso, cleanEmail],
    });
    updatedUser = {
      ...updatedUser,
      password_hash: upgradedHash,
      password: null,
      auth_providers: nextProviders,
      authProvider: legacyAuthProviderFromProviders(nextProviders),
      updated_at: nowIso,
    };
  }

  return { status: 200, body: null, user: updatedUser };
}

export async function registerOrLinkWithPassword(
  db: any,
  input: { email: string; password: string; name?: string; dob?: string },
): Promise<{ status: number; body: any; user?: any; message?: string }> {
  const cleanEmail = normalizeEmail(input.email);
  const rawPassword = String(input.password ?? '');
  const cleanName = String(input.name ?? '').trim();
  const cleanDob = String(input.dob ?? '').trim();

  if (!cleanEmail || !rawPassword || !cleanName) {
    return { status: 400, body: { error: 'Kolom wajib diisi' } };
  }

  const existing = await findUserByEmail(db, cleanEmail);
  const passwordHash = hashPassword(rawPassword);
  const nowIso = new Date().toISOString();

  if (existing) {
    if (!hasUserPassword(existing)) {
      const nextName =
        existing.name && existing.name !== 'Sobat Cuan' ? String(existing.name) : cleanName;
      const nextDob = cleanDob || String(existing.dob || '');
      const nextProviders = mergeAuthProviders(
        existing.auth_providers || existing.authProvider,
        'password',
        true,
      );
      const nextLegacyProvider = legacyAuthProviderFromProviders(nextProviders);

      await db.execute({
        sql: `UPDATE users
              SET password_hash = ?, password = NULL, name = ?, dob = ?, auth_providers = ?, authProvider = ?, updated_at = ?
              WHERE LOWER(email) = ?`,
        args: [passwordHash, nextName, nextDob, nextProviders, nextLegacyProvider, nowIso, cleanEmail],
      });

      const linkedUser = {
        ...existing,
        email: cleanEmail,
        name: nextName,
        dob: nextDob,
        password_hash: passwordHash,
        password: null,
        auth_providers: nextProviders,
        authProvider: nextLegacyProvider,
        updated_at: nowIso,
      };
      return {
        status: 200,
        body: null,
        user: linkedUser,
        message: 'Akun Google Anda berhasil dihubungkan dengan kata sandi!',
      };
    }
    return { status: 400, body: { error: 'Email sudah terdaftar!' } };
  }

  const id = String(Date.now());
  await db.execute({
    sql: `INSERT INTO users (
      email, name, password_hash, auth_providers, avatar_url, updated_at,
      id, password, picture, dob, authProvider
    ) VALUES (?, ?, ?, 'password', NULL, ?, ?, NULL, '', ?, 'local')`,
    args: [cleanEmail, cleanName, passwordHash, nowIso, id, cleanDob],
  });

  const newUser = {
    email: cleanEmail,
    id,
    name: cleanName,
    password_hash: passwordHash,
    auth_providers: 'password',
    avatar_url: null,
    picture: '',
    dob: cleanDob,
    authProvider: 'local',
    updated_at: nowIso,
  };
  return { status: 201, body: null, user: newUser };
}

export async function setPasswordForUser(
  db: any,
  input: { email: string; oldPassword?: string; newPassword: string; userId?: string },
): Promise<{ status: number; body: any }> {
  const cleanEmail = normalizeEmail(input.email);
  const newPassword = String(input.newPassword ?? '');
  const oldPassword = String(input.oldPassword ?? '');

  if (!cleanEmail || !newPassword) {
    return { status: 400, body: { error: 'Email dan kata sandi baru wajib diisi.' } };
  }

  const nowIso = new Date().toISOString();
  const user = await findUserByEmail(db, cleanEmail);
  const newHash = hashPassword(newPassword);

  if (!user) {
    const id = input.userId || String(Date.now());
    const userName = cleanEmail.split('@')[0] || 'Sobat Cuan';
    await db.execute({
      sql: `INSERT INTO users (
        email, name, password_hash, auth_providers, avatar_url, updated_at,
        id, password, picture, authProvider
      ) VALUES (?, ?, ?, 'google,password', NULL, ?, ?, NULL, '', 'hybrid')`,
      args: [cleanEmail, userName, newHash, nowIso, id],
    });
    return {
      status: 200,
      body: { success: true, message: 'Sandi berhasil disimpan', auth_providers: 'google,password', has_password: true },
    };
  }

  const pwdExists = hasUserPassword(user);
  const providers = parseAuthProviders(user.auth_providers || user.authProvider, pwdExists);
  const isGoogleWithoutPassword = !pwdExists && providers.includes('google');

  if (pwdExists && !isGoogleWithoutPassword) {
    if (!oldPassword.trim()) {
      return { status: 400, body: { error: 'Kata sandi lama wajib diisi!' } };
    }
    const check = verifyPassword(oldPassword, user.password_hash, user.password);
    if (!check.ok) {
      return { status: 401, body: { error: 'Kata sandi lama salah!' } };
    }
  }

  const nextProviders = mergeAuthProviders(user.auth_providers || user.authProvider, 'password', true);
  const nextLegacyProvider = legacyAuthProviderFromProviders(nextProviders);

  await db.execute({
    sql: `UPDATE users
          SET password_hash = ?, password = NULL, auth_providers = ?, authProvider = ?, updated_at = ?
          WHERE LOWER(email) = ?`,
    args: [newHash, nextProviders, nextLegacyProvider, nowIso, cleanEmail],
  });

  return {
    status: 200,
    body: {
      success: true,
      message: 'Sandi berhasil disimpan',
      auth_providers: nextProviders,
      authProvider: nextLegacyProvider,
      has_password: true,
    },
  };
}

export interface AuthRuntimeContext {
  getDb: () => Promise<any> | any;
  createSessionToken: (user: { id: any; email: string }) => string;
  verifySessionToken: (token: string | null | undefined) => { id: string; email: string } | null;
  extractSessionToken: (req: any) => string | null;
  setSessionCookie: (req: any, res: any, token: string) => void;
  clearSessionCookie: (req: any, res: any) => void;
}

let standaloneDb: any = null;

async function getStandaloneDb() {
  if (standaloneDb) return standaloneDb;
  const rawUrl = (process.env.TURSO_DATABASE_URL || process.env.VITE_TURSO_DATABASE_URL || '').trim();
  const url = rawUrl ? rawUrl.replace(/^libsql:\/\//i, 'https://') : '';
  const authToken = (process.env.TURSO_AUTH_TOKEN || process.env.VITE_TURSO_AUTH_TOKEN || '').trim();

  if (url) {
    standaloneDb = createWebClient({ url, authToken: authToken || undefined });
  } else if (process.env.VERCEL !== '1') {
    const { createClient: createLocalClient } = await import('@libsql/client');
    standaloneDb = createLocalClient({ url: 'file:local.db' });
  } else {
    throw new Error('TURSO_DATABASE_URL belum dikonfigurasi pada environment Vercel.');
  }

  await migrateUsersTableToEmailPK(standaloneDb);
  return standaloneDb;
}

function createStandaloneToken(user: { id: any; email: string }): string {
  const now = Date.now();
  const payload = {
    sub: String(user.id || user.email),
    email: normalizeEmail(user.email),
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyStandaloneToken(token: string | null | undefined): { id: string; email: string } | null {
  if (!token) return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload?.email || typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
    return { id: String(payload.sub || payload.email), email: normalizeEmail(payload.email) };
  } catch {
    return null;
  }
}

function extractStandaloneToken(req: any): string | null {
  const authHeader = String(req?.headers?.authorization || '').trim();
  if (/^Bearer\s+/i.test(authHeader)) return authHeader.replace(/^Bearer\s+/i, '').trim() || null;
  const cookieHeader = String(req?.headers?.cookie || '');
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    if (part.slice(0, idx).trim() === 'sessionToken') {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function defaultSetCookie(req: any, res: any, token: string): void {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const isSecure = Boolean(req?.secure || proto === 'https' || process.env.VERCEL === '1');
  const attrs = isSecure
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=86400'
    : 'Path=/; HttpOnly; SameSite=Lax; Max-Age=86400';
  res.setHeader('Set-Cookie', `sessionToken=${encodeURIComponent(token)}; ${attrs}`);
}

function defaultClearCookie(req: any, res: any): void {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const isSecure = Boolean(req?.secure || proto === 'https' || process.env.VERCEL === '1');
  const attrs = isSecure
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0'
    : 'Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
  res.setHeader('Set-Cookie', `sessionToken=; ${attrs}`);
}

export async function handleAuthRequest(req: any, res: any, ctx?: AuthRuntimeContext) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const runtime: AuthRuntimeContext = ctx || {
    getDb: getStandaloneDb,
    createSessionToken: createStandaloneToken,
    verifySessionToken: verifyStandaloneToken,
    extractSessionToken: extractStandaloneToken,
    setSessionCookie: defaultSetCookie,
    clearSessionCookie: defaultClearCookie,
  };

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const action = String(body.action || req.query?.action || '').trim().toLowerCase();

    if (action === 'logout') {
      runtime.clearSessionCookie(req, res);
      return res.status(200).json({ success: true });
    }

    const db = await runtime.getDb();

    if (action === 'google') {
      const cleanEmail = normalizeEmail(body.email);
      if (!cleanEmail) {
        return res.status(400).json({ error: 'Email wajib disertakan' });
      }
      const user = await upsertGoogleUser(db, {
        email: cleanEmail,
        name: body.name,
        picture: body.picture || body.avatar_url,
      });
      const sessionToken = runtime.createSessionToken({ id: user.id, email: user.email });
      runtime.setSessionCookie(req, res, sessionToken);
      return res.status(200).json(serializeUser(user, { sessionToken }));
    }

    if (action === 'login') {
      const result = await loginWithEmailPassword(db, {
        email: body.email,
        password: body.password,
      });
      if (!result.user) {
        return res.status(result.status).json(result.body);
      }
      const sessionToken = runtime.createSessionToken({
        id: result.user.id,
        email: result.user.email,
      });
      runtime.setSessionCookie(req, res, sessionToken);
      return res.status(200).json(serializeUser(result.user, { sessionToken }));
    }

    if (action === 'register') {
      const result = await registerOrLinkWithPassword(db, {
        email: body.email,
        password: body.password,
        name: body.name,
        dob: body.dob || body.birth_date,
      });
      if (!result.user) {
        return res.status(result.status).json(result.body);
      }
      const sessionToken = runtime.createSessionToken({
        id: result.user.id,
        email: result.user.email,
      });
      runtime.setSessionCookie(req, res, sessionToken);
      return res.status(result.status).json(
        serializeUser(result.user, {
          sessionToken,
          ...(result.message ? { message: result.message } : {}),
        }),
      );
    }

    if (action === 'set-password') {
      const token = runtime.extractSessionToken(req);
      const authUser = runtime.verifySessionToken(token);
      if (!authUser) {
        return res.status(401).json({
          error: 'Sesi autentikasi tidak valid atau telah berakhir. Silakan login kembali.',
        });
      }
      const targetEmail = normalizeEmail(body.email || authUser.email);
      if (targetEmail !== authUser.email) {
        return res.status(403).json({
          error: 'Akses ditolak: identitas akun tidak sesuai dengan sesi aktif.',
        });
      }
      const result = await setPasswordForUser(db, {
        email: targetEmail,
        oldPassword: body.oldPassword,
        newPassword: body.newPassword,
        userId: body.userId || authUser.id,
      });
      return res.status(result.status).json(result.body);
    }

    return res.status(400).json({
      error: "Parameter action tidak valid. Gunakan: 'google', 'login', 'register', 'set-password', atau 'logout'.",
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Terjadi kesalahan pada autentikasi.' });
  }
}

export default async function handler(req: any, res: any) {
  return handleAuthRequest(req, res);
}
