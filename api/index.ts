// @ts-nocheck
import express from "express";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import geminiHandler from "./gemini.js";
import dotenv from "dotenv";
import fs from "fs/promises";
import { writeFileSync } from "fs";
import nodemailer from "nodemailer";
import crypto from "crypto";
import { createClient as createWebClient } from "@libsql/client/web";

dotenv.config({ override: true });

const resolvedFilename = typeof __filename !== "undefined" ? __filename : "";

const resolvedDirname = typeof __dirname !== "undefined"
  ? __dirname
  : (resolvedFilename ? path.dirname(resolvedFilename) : process.cwd());

function getTursoConfig() {
  const rawUrl = (process.env.TURSO_DATABASE_URL || process.env.VITE_TURSO_DATABASE_URL || "").trim();
  const url = rawUrl ? rawUrl.replace(/^libsql:\/\//i, "https://") : "";
  const authToken = (process.env.TURSO_AUTH_TOKEN || process.env.VITE_TURSO_AUTH_TOKEN || "").trim();
  return { url, authToken };
}

// Turso Connection Singleton using @libsql/client/web on Vercel (no native binary crashes)
let dbInstance: any = null;

async function ensureDbClient() {
  if (dbInstance) return dbInstance;
  const { url, authToken } = getTursoConfig();
  if (url) {
    dbInstance = createWebClient({
      url,
      authToken: authToken || undefined,
    });
    return dbInstance;
  }
  if (process.env.VERCEL !== "1") {
    const { createClient: createLocalClient } = await import("@libsql/client");
    dbInstance = createLocalClient({
      url: "file:local.db",
    });
    return dbInstance;
  }
  throw new Error("TURSO_DATABASE_URL belum dikonfigurasi pada environment Vercel.");
}

function getDb() {
  if (dbInstance) return dbInstance;
  const { url, authToken } = getTursoConfig();
  if (url) {
    dbInstance = createWebClient({
      url,
      authToken: authToken || undefined,
    });
    return dbInstance;
  }
  throw new Error("Database Turso belum terhubung. Pastikan TURSO_DATABASE_URL dan TURSO_AUTH_TOKEN aktif.");
}

async function initDB() {
  const db = await ensureDbClient();
  try {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT,
        email TEXT UNIQUE,
        password TEXT,
        picture TEXT,
        authProvider TEXT,
        resetToken TEXT,
        resetTokenExpiry INTEGER
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        user_email TEXT,
        amount REAL,
        type TEXT,
        category TEXT,
        description TEXT,
        created_at TEXT
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS budgets (
        id TEXT PRIMARY KEY,
        user_email TEXT,
        total_income REAL,
        limit_50 REAL,
        limit_30 REAL,
        limit_20 REAL,
        active_mode TEXT DEFAULT 'formula_50_30_20',
        needs_pct REAL DEFAULT 50,
        wants_pct REAL DEFAULT 30,
        savings_pct REAL DEFAULT 20
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS goals (
        id TEXT PRIMARY KEY,
        user_email TEXT,
        name TEXT,
        price REAL,
        nama TEXT,
        harga REAL,
        created_at TEXT
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS birthday_email_log (
        user_email TEXT NOT NULL,
        birthday_year INTEGER NOT NULL,
        sent_at TEXT NOT NULL,
        PRIMARY KEY (user_email, birthday_year)
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS monthly_email_log (
        user_email TEXT NOT NULL,
        report_period TEXT NOT NULL,
        sent_at TEXT NOT NULL,
        PRIMARY KEY (user_email, report_period)
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS budget_plans (
        user_email TEXT PRIMARY KEY,
        income TEXT,
        expenses TEXT,
        emergency_target TEXT,
        savings_target TEXT
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS streak_activity_log (
        user_email TEXT NOT NULL,
        activity_date TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_email, activity_date)
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS wallets (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        name TEXT NOT NULL,
        icon TEXT DEFAULT '💳',
        color_preset TEXT DEFAULT 'navy',
        initial_balance REAL DEFAULT 0,
        created_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS wallet_transfers (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        from_wallet_id TEXT NOT NULL,
        to_wallet_id TEXT NOT NULL,
        amount REAL NOT NULL,
        note TEXT DEFAULT '',
        created_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS future_pockets (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        name TEXT NOT NULL,
        icon TEXT DEFAULT '🏦',
        balance REAL DEFAULT 0,
        created_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS pocket_movements (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        pocket_id TEXT NOT NULL,
        wallet_id TEXT,
        direction TEXT NOT NULL,
        amount REAL NOT NULL,
        note TEXT DEFAULT '',
        created_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS ai_undo_snapshots (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS user_pocket_flags (
        user_email TEXT PRIMARY KEY,
        pockets_initialized INTEGER DEFAULT 1,
        updated_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS debts (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        name TEXT NOT NULL,
        total_amount REAL NOT NULL DEFAULT 0,
        remaining_amount REAL NOT NULL DEFAULT 0,
        note TEXT DEFAULT '',
        due_date TEXT DEFAULT '',
        created_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS user_settings (
        user_email TEXT PRIMARY KEY,
        monthly_reset_enabled INTEGER DEFAULT 0,
        monthly_reset_day INTEGER DEFAULT 1,
        cycle_start_date TEXT DEFAULT '',
        cycle_reset_at TEXT DEFAULT '',
        last_reset_period TEXT DEFAULT '',
        updated_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS pockets (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        name TEXT NOT NULL,
        icon TEXT DEFAULT '🏦',
        balance REAL DEFAULT 0,
        created_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS targets (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        name TEXT NOT NULL,
        price REAL DEFAULT 0,
        created_at TEXT NOT NULL
      )
    `);

    // Gracefully add user_email column if tables already exist from previous sessions
    const tablesToAlter = ["transactions", "budgets"];
    for (const table of tablesToAlter) {
      try {
        await db.execute(`ALTER TABLE ${table} ADD COLUMN user_email TEXT`);
        console.log(`Successfully added user_email column to ${table} table.`);
      } catch (err) {
        // Column probably already exists or table doesn't exist yet, safe to ignore
      }
    }

    try {
      await db.execute("ALTER TABLE budgets ADD COLUMN active_mode TEXT DEFAULT 'formula_50_30_20'");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE budgets ADD COLUMN needs_pct REAL DEFAULT 50");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE budgets ADD COLUMN wants_pct REAL DEFAULT 30");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE budgets ADD COLUMN savings_pct REAL DEFAULT 20");
    } catch (err) {}

    // Gracefully add streak & dob columns to users table for database cross-device streak & birthday persistence
    try {
      await db.execute("ALTER TABLE users ADD COLUMN streakCount INTEGER DEFAULT 0");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN current_streak INTEGER DEFAULT 0");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN last_active_date TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN lastActiveDate TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN lost_streak INTEGER DEFAULT 0");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN restore_count INTEGER DEFAULT 0");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN last_restore_month TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN streak_started_date TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN streak_last_evaluated_date TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN streak_missed_dates TEXT DEFAULT '[]'");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN dob TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN pockets_initialized INTEGER DEFAULT 0");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN last_birthday_year INTEGER");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN monthly_reset_enabled INTEGER DEFAULT 0");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN monthly_reset_day INTEGER DEFAULT 1");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN cycle_start_date TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN cycle_reset_at TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN last_reset_period TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE transactions ADD COLUMN recorded_at TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE transactions ADD COLUMN wallet_id TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE transactions ADD COLUMN is_wallet_init INTEGER DEFAULT 0");
    } catch (err) {}

    // Try migrating existing db.json to Turso/SQLite if tables are empty
    try {
      const dbJsonPath = path.join(process.cwd(), "db.json");
      const exists = await fs.access(dbJsonPath).then(() => true).catch(() => false);
      if (exists) {
        console.log("Found db.json, starting migration to Turso/libSQL...");
        const raw = await fs.readFile(dbJsonPath, "utf-8");
        const data = JSON.parse(raw);
        
        // Migrate users
        if (data.users && Array.isArray(data.users)) {
          for (const user of data.users) {
            try {
              await db.execute({
                sql: `INSERT OR IGNORE INTO users (id, name, email, password, picture, authProvider, resetToken, resetTokenExpiry)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                args: [
                  user.id,
                  user.name,
                  user.email,
                  user.password || null,
                  user.picture || null,
                  user.authProvider,
                  user.resetToken || null,
                  user.resetTokenExpiry || null
                ]
              });
            } catch (err) {
              console.error(`Migration error for user ${user.email}:`, err);
            }
          }
        }

        // Migrate transactions
        if (data.transactions && Array.isArray(data.transactions)) {
          for (const t of data.transactions) {
            try {
              await db.execute({
                sql: `INSERT OR IGNORE INTO transactions (id, amount, type, category, description, created_at)
                      VALUES (?, ?, ?, ?, ?, ?)`,
                args: [
                  t.id,
                  t.amount,
                  t.type,
                  t.category,
                  t.description,
                  t.created_at
                ]
              });
            } catch (err) {
              console.error(`Migration error for transaction ${t.id}:`, err);
            }
          }
        }

        // Migrate budgets
        if (data.budgets && Array.isArray(data.budgets)) {
          for (const b of data.budgets) {
            try {
              await db.execute({
                sql: `INSERT OR IGNORE INTO budgets (id, total_income, limit_50, limit_30, limit_20)
                      VALUES (?, ?, ?, ?, ?)`,
                args: [
                  b.id,
                  b.total_income,
                  b.limit_50,
                  b.limit_30,
                  b.limit_20
                ]
              });
            } catch (err) {
              console.error(`Migration error for budget ${b.id}:`, err);
            }
          }
        }

        // Securely delete db.json from the project after successful migration
        await fs.unlink(dbJsonPath);
        console.log("Migration complete. db.json has been safely deleted.");
      }
    } catch (migErr) {
      console.error("Migration from db.json failed:", migErr);
    }

    // Ensure 'global' budget row exists
    const res = await db.execute("SELECT * FROM budgets WHERE id = 'global'");
    if (res.rows.length === 0) {
      await db.execute({
        sql: "INSERT INTO budgets (id, total_income, limit_50, limit_30, limit_20) VALUES ('global', 0, 0, 0, 0)",
        args: []
      });
    }
  } catch (error: any) {
    console.error("Critical error during database initialization:", error.message || error);
  }
}

let dbInitPromise: Promise<void> | null = null;
let dbSchemaReady = false;

async function ensureDB() {
  if (dbSchemaReady && dbInstance) return;
  if (!dbInitPromise) {
    dbInitPromise = (async () => {
      await ensureDbClient();
      await initDB();
      dbSchemaReady = true;
    })().catch(err => {
      dbInitPromise = null;
      dbSchemaReady = false;
      throw err;
    });
  }
  await dbInitPromise;
}

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '12mb' }));

const SESSION_SECRET =
  (process.env.SESSION_SECRET || "").trim() || crypto.randomBytes(32).toString("hex");
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function createSessionToken(user: { id: any; email: string }): string {
  const now = Date.now();
  const payload = {
    sub: String(user.id || ""),
    email: String(user.email || "").trim().toLowerCase(),
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token: string | null | undefined): { id: string; email: string } | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.trim().split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (!payload || typeof payload.email !== "string" || !payload.email.trim()) return null;
    if (typeof payload.exp !== "number" || Date.now() > payload.exp) return null;
    return { id: String(payload.sub || ""), email: payload.email.trim().toLowerCase() };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function extractSessionToken(req: any): string | null {
  const authHeader = String(req?.headers?.authorization || "").trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req?.headers?.cookie);
  if (cookies.sessionToken) return cookies.sessionToken;
  return null;
}

function isSecureRequest(req: any): boolean {
  const proto = String(req?.headers?.["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  return Boolean(req?.secure || proto === "https" || process.env.VERCEL === "1");
}

function setSessionCookie(req: any, res: any, token: string): void {
  const attrs = isSecureRequest(req)
    ? "Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=86400"
    : "Path=/; HttpOnly; SameSite=Lax; Max-Age=86400";
  res.setHeader("Set-Cookie", `sessionToken=${encodeURIComponent(token)}; ${attrs}`);
}

function clearSessionCookie(req: any, res: any): void {
  const attrs = isSecureRequest(req)
    ? "Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0"
    : "Path=/; HttpOnly; SameSite=Lax; Max-Age=0";
  res.setHeader("Set-Cookie", `sessionToken=; ${attrs}`);
}

function getClientIp(req: any): string {
  const forwarded = req?.headers?.["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof raw === "string" && raw.trim()) {
    return raw.split(",")[0].trim().slice(0, 80);
  }
  return String(req?.socket?.remoteAddress || req?.ip || "unknown").slice(0, 80);
}

const rateLimitBuckets = new Map<string, number[]>();

function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateLimitBuckets.get(key) || []).filter((ts) => ts > cutoff);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateLimitBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSeconds };
  }

  timestamps.push(now);
  rateLimitBuckets.set(key, timestamps);

  if (rateLimitBuckets.size > 1000) {
    for (const [entryKey, list] of rateLimitBuckets.entries()) {
      const active = list.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        rateLimitBuckets.delete(entryKey);
      } else {
        rateLimitBuckets.set(entryKey, active);
      }
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

function isAllowedCorsOrigin(req: any, origin: string): boolean {
  if (!origin) return false;
  try {
    const parsedOrigin = new URL(origin);
    const reqHost = String(req?.headers?.["x-forwarded-host"] || req?.headers?.host || "")
      .split(",")[0]
      .trim()
      .toLowerCase();
    if (reqHost && parsedOrigin.host.toLowerCase() === reqHost) {
      return true;
    }
    const configuredAppUrl = String(process.env.APP_URL || process.env.VITE_APP_URL || "").trim();
    if (configuredAppUrl) {
      const parsedAppUrl = new URL(configuredAppUrl);
      if (parsedOrigin.origin === parsedAppUrl.origin) return true;
    }
  } catch {
    return false;
  }
  return false;
}

const PUBLIC_API_PATHS = new Set([
  "/api/ping",
  "/api/register",
  "/api/login",
  "/api/logout",
  "/api/demo-login",
  "/api/google-login",
  "/api/auth/google/callback",
  "/api/forgot-password",
  "/api/reset-password",
  "/api/feedback",
  "/api/cron/monthly-report",
  "/api/cron/birthday-email",
  "/api/send-report",
  "/api/send-birthday-email",
]);

const AUTH_RATE_LIMITED_PATHS = new Set([
  "/api/register",
  "/api/login",
  "/api/demo-login",
  "/api/google-login",
  "/api/forgot-password",
  "/api/reset-password",
]);

const AI_PROTECTED_PATHS = new Set([
  "/api/gemini",
  "/api/chat",
  "/api/scan-receipt",
  "/api/ai/budget-simulation",
  "/api/ai/analysis-insights",
  "/api/ai/execute-bulk-action",
  "/api/ai/execute-approved-action",
  "/api/ai/restore-snapshot",
  "/api/streak/motivation",
  "/api/ambient/advice",
  "/api/birthday/message",
]);

function isMutationMethod(method: string): boolean {
  const m = String(method || "").toUpperCase();
  return m === "POST" || m === "PUT" || m === "PATCH" || m === "DELETE";
}

function escapeHtmlServer(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

app.use((req: any, res: any, next: any) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  const origin = typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
  if (origin && isAllowedCorsOrigin(req, origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, user-email");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

app.use((req: any, res: any, next: any) => {
  if (!req.path.startsWith("/api/") || req.path === "/api/ping") {
    return next();
  }

  const clientIp = getClientIp(req);

  if (AUTH_RATE_LIMITED_PATHS.has(req.path)) {
    const rl = checkRateLimit(`auth:${clientIp}`, 15, 60_000);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.retryAfterSeconds));
      return res.status(429).json({
        error: "Terlalu banyak percobaan autentikasi. Silakan tunggu sebentar sebelum mencoba lagi.",
        retryAfterSeconds: rl.retryAfterSeconds,
      });
    }
    return next();
  }

  if (req.path === "/api/feedback") {
    const rl = checkRateLimit(`feedback:${clientIp}`, 10, 60_000);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.retryAfterSeconds));
      return res.status(429).json({
        error: "Terlalu banyak permintaan. Silakan coba lagi sebentar lagi.",
        retryAfterSeconds: rl.retryAfterSeconds,
      });
    }
    return next();
  }

  if (PUBLIC_API_PATHS.has(req.path)) {
    return next();
  }

  // Enforce server-side session token verification on all protected AI & DB routes
  const token = extractSessionToken(req);
  const authUser = verifySessionToken(token);
  if (!authUser) {
    return res.status(401).json({
      error: "Sesi autentikasi tidak valid atau telah berakhir. Silakan login kembali.",
    });
  }
  req.authUser = authUser;

  // Enforce account ownership when client specifies email/user_email
  const requestedEmails = [
    req.query?.user_email,
    req.query?.email,
    req.body?.user_email,
    req.body?.email,
    req.headers?.["user-email"],
  ]
    .filter((v) => typeof v === "string" && v.trim() !== "")
    .map((v) => String(v).trim().toLowerCase());

  if (requestedEmails.some((em) => em !== authUser.email)) {
    return res.status(403).json({
      error: "Akses ditolak: identitas akun tidak sesuai dengan sesi aktif.",
    });
  }

  const rateKeyId = `${authUser.email}|${clientIp}`;
  if (AI_PROTECTED_PATHS.has(req.path)) {
    const rl = checkRateLimit(`ai:${rateKeyId}`, 20, 60_000);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.retryAfterSeconds));
      return res.status(429).json({
        error: "Terlalu banyak permintaan ke layanan AI. Silakan coba lagi sebentar lagi.",
        retryAfterSeconds: rl.retryAfterSeconds,
      });
    }
  } else if (isMutationMethod(req.method)) {
    const rl = checkRateLimit(`db_write:${rateKeyId}`, 60, 60_000);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.retryAfterSeconds));
      return res.status(429).json({
        error: "Terlalu banyak permintaan perubahan data. Silakan tunggu sebentar.",
        retryAfterSeconds: rl.retryAfterSeconds,
      });
    }
  }

  return next();
});

app.use(async (req: any, res: any, next: any) => {
  if (req.path === "/api/ping" || req.path === "/api/gemini" || req.path === "/api/logout") {
    return next();
  }
  if (!req.path.startsWith("/api/")) {
    return next();
  }
  try {
    await ensureDB();
    return next();
  } catch (e: any) {
    console.error("ensureDB middleware error:", e?.message || e);
    return res.status(500).json({
      error: e?.message || "Gagal menginisialisasi koneksi database Turso.",
    });
  }
});

app.get('/api/ping', (req, res) => { res.status(200).send('PONG! Backend MOODUIT Menyala!'); });

app.post('/api/logout', (req, res) => {
  clearSessionCookie(req, res);
  return res.status(200).json({ success: true });
});

// Synchronous Routes Definition - Crucial for Vercel Serverless Function Mapping

app.get("/api/transactions", async (req, res) => {
  try {
    const db = getDb();
    const user_email = req.query.user_email || req.headers["user-email"];
    if (!user_email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const result = await db.execute({
      sql: "SELECT * FROM transactions WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at DESC, recorded_at DESC, id DESC",
      args: [String(user_email)]
    });
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Synchronize the streak across devices.
// Rule: the flame is active only after a transaction today. One missed day keeps
// the number, while the second missed day inside a rolling 7-day window resets it.
async function syncUserStreakInDB(db: any, userEmail: string, isTransactionWrite: boolean = false, clientLocalDate?: string) {
  const emptyStreak = {
    current_streak: 0,
    streakCount: 0,
    last_active_date: "",
    lost_streak: 0,
    restore_count: 0,
    last_restore_month: "",
    streakActive: false,
    streakIncreasedToday: false,
    missedDaysThisWeek: 0
  };

  if (!userEmail) {
    return emptyStreak;
  }

  await ensureDB();
  const cleanEmail = String(userEmail).trim().toLowerCase();
  
  // Use the user's local YYYY-MM-DD; WITA is the server-side fallback.
  let todayStr = (clientLocalDate && /^\d{4}-\d{2}-\d{2}$/.test(String(clientLocalDate).trim()))
    ? String(clientLocalDate).trim()
    : "";
  if (!todayStr) {
    try {
      todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (e) {
      todayStr = new Date().toLocaleDateString('en-CA');
    }
  }

  const currentMonthStr = todayStr.substring(0, 7);

  // Fetch user row from DB
  const userRes = await db.execute({
    sql: "SELECT * FROM users WHERE LOWER(email) = ?",
    args: [cleanEmail]
  });

  if (userRes.rows.length === 0) {
    return emptyStreak;
  }

  const user = userRes.rows[0];
  let current_streak = Number(user.current_streak ?? user.streakCount ?? 0);
  let last_active_date = String(user.last_active_date || user.lastActiveDate || "").split('T')[0];
  let lost_streak = Number(user.lost_streak || 0);
  let restore_count = Number(user.restore_count || 0);
  let last_restore_month = String(user.last_restore_month || "");
  let streak_started_date = String(user.streak_started_date || "").split('T')[0];
  let streak_last_evaluated_date = String(user.streak_last_evaluated_date || "").split('T')[0];
  let streak_missed_dates: string[] = [];

  try {
    const parsedMissedDates = JSON.parse(String(user.streak_missed_dates || "[]"));
    if (Array.isArray(parsedMissedDates)) {
      streak_missed_dates = parsedMissedDates
        .map((dateValue: any) => String(dateValue).split('T')[0])
        .filter((dateValue: string) => /^\d{4}-\d{2}-\d{2}$/.test(dateValue));
    }
  } catch (err) {
    streak_missed_dates = [];
  }

  // Record the day the user actually logged a transaction. This is deliberately
  // separate from a transaction's editable/backdated accounting date.
  if (isTransactionWrite) {
    await db.execute({
      sql: `INSERT OR IGNORE INTO streak_activity_log (user_email, activity_date)
            VALUES (?, ?)`,
      args: [cleanEmail, todayStr]
    });
  }

  // Reset restore_count if month changed
  if (last_restore_month !== currentMonthStr) {
    restore_count = 0;
    last_restore_month = currentMonthStr;
  }

  const parseLocalDate = (dateValue: string) => {
    const [year, month, day] = dateValue.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day));
  };
  const formatLocalDate = (dateValue: Date) => dateValue.toISOString().slice(0, 10);
  const addDays = (dateValue: Date, amount: number) => {
    const nextDate = new Date(dateValue.getTime());
    nextDate.setUTCDate(nextDate.getUTCDate() + amount);
    return nextDate;
  };
  const differenceInDays = (newerDate: Date, olderDate: Date) =>
    Math.round((newerDate.getTime() - olderDate.getTime()) / 86400000);

  const todayDate = parseLocalDate(todayStr);
  const evaluationEndDate = addDays(todayDate, -1);

  // Existing users start the new weekly-grace rule from their latest known activity,
  // so migration never removes an old streak unfairly.
  if (current_streak > 0 && !streak_started_date) {
    streak_started_date = last_active_date || todayStr;
  }
  if (!streak_last_evaluated_date) {
    streak_last_evaluated_date = last_active_date || formatLocalDate(evaluationEndDate);
  }

  // Evaluate only completed days. Today is not considered missed until it has ended.
  const firstDateToEvaluate = addDays(parseLocalDate(streak_last_evaluated_date), 1);
  if (firstDateToEvaluate.getTime() <= evaluationEndDate.getTime()) {
    const evaluationStartStr = formatLocalDate(firstDateToEvaluate);
    const evaluationEndStr = formatLocalDate(evaluationEndDate);
    const activityResult = await db.execute({
      sql: `SELECT activity_date
            FROM streak_activity_log
            WHERE LOWER(user_email) = ?
              AND activity_date >= ?
              AND activity_date <= ?`,
      args: [cleanEmail, evaluationStartStr, evaluationEndStr]
    });
    const activityDates = new Set(
      activityResult.rows
        .map((row: any) => String(row.activity_date || ""))
        .filter((dateValue: string) => /^\d{4}-\d{2}-\d{2}$/.test(dateValue))
    );

    for (
      let cursor = firstDateToEvaluate;
      cursor.getTime() <= evaluationEndDate.getTime();
      cursor = addDays(cursor, 1)
    ) {
      const cursorStr = formatLocalDate(cursor);
      const isInsideCurrentStreak = !streak_started_date || cursor.getTime() >= parseLocalDate(streak_started_date).getTime();

      if (current_streak > 0 && isInsideCurrentStreak && !activityDates.has(cursorStr)) {
        // Keep only missed days that share a rolling 7-day window with this date.
        streak_missed_dates = streak_missed_dates.filter((missedDate) => {
          const age = differenceInDays(cursor, parseLocalDate(missedDate));
          return age >= 0 && age <= 6;
        });
        if (!streak_missed_dates.includes(cursorStr)) {
          streak_missed_dates.push(cursorStr);
        }

        if (streak_missed_dates.length >= 2) {
          lost_streak = current_streak;
          current_streak = 0;
          streak_started_date = "";
          streak_missed_dates = [];
        }
      }
    }

    streak_last_evaluated_date = evaluationEndStr;
  }

  let streakActive = false;
  let streakIncreasedToday = false;

  if (isTransactionWrite) {
    const alreadyActiveToday = last_active_date === todayStr;

    if (current_streak <= 0) {
      current_streak = 1;
      streak_started_date = todayStr;
      streak_missed_dates = [];
    } else if (!alreadyActiveToday) {
      current_streak += 1;
    }

    last_active_date = todayStr;
    streak_last_evaluated_date = todayStr;
    streakActive = true;
    streakIncreasedToday = !alreadyActiveToday;
  } else {
    // No transaction today: flame off, number retained unless two weekly misses reset it.
    streakActive = current_streak > 0 && last_active_date === todayStr;
    streakIncreasedToday = false;
  }

  const missedDaysThisWeek = streak_missed_dates.filter((missedDate) => {
    const age = differenceInDays(todayDate, parseLocalDate(missedDate));
    return age >= 1 && age <= 7;
  }).length;

  // PERSIST updated values to DB
  await db.execute({
    sql: `UPDATE users SET 
            current_streak = ?, 
            streakCount = ?, 
            last_active_date = ?, 
            lastActiveDate = ?, 
            lost_streak = ?, 
            restore_count = ?, 
            last_restore_month = ?,
            streak_started_date = ?,
            streak_last_evaluated_date = ?,
            streak_missed_dates = ?
          WHERE LOWER(email) = ?`,
    args: [
      current_streak,
      current_streak,
      last_active_date,
      last_active_date,
      lost_streak,
      restore_count,
      last_restore_month,
      streak_started_date,
      streak_last_evaluated_date,
      JSON.stringify(streak_missed_dates),
      cleanEmail
    ]
  });

  return {
    current_streak,
    streakCount: current_streak,
    last_active_date,
    lost_streak,
    restore_count,
    last_restore_month,
    streakActive,
    streakIncreasedToday,
    missedDaysThisWeek
  };
}

// Endpoint to fetch/sync daily streak from database (READ ONLY)
app.get(["/api/users/streak", "/api/streak"], async (req: any, res: any) => {
  try {
    const db = getDb();
    const email = req.query.email || req.query.user_email || req.headers["user-email"];
    const clientLocalDate = req.query.clientLocalDate || req.query.today;
    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }
    const streakInfo = await syncUserStreakInDB(db, String(email), false, String(clientLocalDate || ""));
    res.json(streakInfo);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post(["/api/users/streak", "/api/streak"], async (req: any, res: any) => {
  try {
    const db = getDb();
    const email = req.body.email || req.body.user_email || req.query.email || req.headers["user-email"];
    const clientLocalDate = req.body.clientLocalDate || req.query.clientLocalDate;
    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }
    const streakInfo = await syncUserStreakInDB(db, String(email), false, String(clientLocalDate || ""));
    res.json(streakInfo);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Endpoint untuk memulihkan streak yang hangus (/api/streak/restore)
app.post(["/api/streak/restore", "/api/users/streak/restore"], async (req: any, res: any) => {
  try {
    const db = getDb();
    const email = req.body.email || req.body.user_email || req.query.email || req.headers["user-email"];
    const clientLocalDate = req.body.clientLocalDate || req.query.clientLocalDate;

    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const result = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(email) = ?",
      args: [cleanEmail]
    });

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    const user = result.rows[0];
    let todayStr = (clientLocalDate && /^\d{4}-\d{2}-\d{2}$/.test(String(clientLocalDate).trim()))
      ? String(clientLocalDate).trim()
      : "";
    if (!todayStr) {
      try {
        todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      } catch (e) {
        todayStr = new Date().toLocaleDateString('en-CA');
      }
    }
    const currentMonth = todayStr.substring(0, 7);

    let lost_streak = Number(user.lost_streak || 0);
    let current_streak = Number(user.current_streak ?? user.streakCount ?? 0);
    let restore_count = Number(user.restore_count || 0);
    let last_restore_month = String(user.last_restore_month || "");

    // Cek last_restore_month. Jika berbeda dengan bulan saat ini, reset restore_count ke 0.
    if (last_restore_month !== currentMonth) {
      restore_count = 0;
      last_restore_month = currentMonth;
    }

    // Validasi: Jika restore_count >= 2, return error (400) "Batas pemulihan (2 kali) bulan ini sudah habis!"
    if (restore_count >= 2) {
      return res.status(400).json({ error: "Batas pemulihan (2 kali) bulan ini sudah habis!" });
    }

    // Jika valid:
    // a. Kembalikan nilai current_streak = lost_streak + 1.
    if (lost_streak > 0) {
      current_streak = lost_streak + 1;
    } else {
      current_streak = current_streak + 1;
    }
    // b. Set lost_streak = 0.
    lost_streak = 0;
    // c. Tambahkan restore_count + 1.
    restore_count = restore_count + 1;
    // d. Update last_restore_month ke bulan ini.
    last_restore_month = currentMonth;
    const last_active_date = todayStr;

    await db.execute({
      sql: `UPDATE users SET 
              current_streak = ?, 
              streakCount = ?, 
              last_active_date = ?, 
              lastActiveDate = ?, 
              lost_streak = ?, 
              restore_count = ?, 
              last_restore_month = ?,
              streak_started_date = ?,
              streak_last_evaluated_date = ?,
              streak_missed_dates = ?
            WHERE LOWER(email) = ?`,
      args: [
        current_streak,
        current_streak,
        last_active_date,
        last_active_date,
        lost_streak,
        restore_count,
        last_restore_month,
        todayStr,
        todayStr,
        "[]",
        cleanEmail
      ]
    });

    return res.json({
      message: "Streak berhasil dipulihkan!",
      current_streak,
      streakCount: current_streak,
      lost_streak: 0,
      restore_count,
      last_restore_month,
      last_active_date,
      streakActive: true
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.post("/api/transactions", async (req, res) => {
  try {
    const db = getDb();
    const { amount, type, category, description, created_at, id, user_email, wallet_id } = req.body;
    const email = user_email || req.headers["user-email"];
    if (!email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const serverTodayParts = getDatePartsInTimeZone(new Date(), process.env.BIRTHDAY_TIMEZONE || "Asia/Makassar");
    const serverTodayStr = `${serverTodayParts.year}-${serverTodayParts.month}-${serverTodayParts.day}`;
    const clientLocalDate = req.body.clientLocalDate && /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.clientLocalDate))
      ? String(req.body.clientLocalDate)
      : serverTodayStr;
    const recordedAt = new Date().toISOString();
    let cleanWalletId = wallet_id ? String(wallet_id).trim() : null;

    const isWalletInit = req.body?.is_wallet_init === true || Number(req.body?.is_wallet_init) === 1 || String(category || "").trim() === "Saldo Awal Dompet" ? 1 : 0;

    let createdWallet: any = null;
    if (!cleanWalletId && !isWalletInit) {
      createdWallet = await ensureDefaultCashWalletIfNone(db, String(email));
      if (createdWallet) {
        cleanWalletId = createdWallet.id;
      }
    }

    const newTx = {
      id: id ? String(id) : String(Date.now()),
      user_email: String(email),
      amount: Number(amount) || 0,
      type: type === 'income' ? 'income' : 'expense',
      category: category || 'Lainnya',
      description: description || '',
      created_at: created_at ? String(created_at).split('T')[0] : clientLocalDate,
      recorded_at: recordedAt,
      wallet_id: cleanWalletId,
      is_wallet_init: isWalletInit
    };
    
    await db.execute({
      sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id, is_wallet_init) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      args: [newTx.id, newTx.user_email, newTx.amount, newTx.type, newTx.category, newTx.description, newTx.created_at, newTx.recorded_at, newTx.wallet_id, newTx.is_wallet_init]
    });

    // Synchronize and persist streak ONLY on transaction write
    const streakInfo = await syncUserStreakInDB(db, newTx.user_email, true, clientLocalDate);

    const responsePayload = {
      ...newTx,
      success: true,
      currentStreak: streakInfo.streakCount,
      streakIncreasedToday: streakInfo.streakIncreasedToday,
      ...(createdWallet ? { createdWallet } : {}),
    };

    res.status(201).json(responsePayload);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/transactions/:id", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const { amount, type, category, description, created_at, user_email, wallet_id } = req.body;
    const email = user_email || req.headers["user-email"];
    if (!email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    
    const result = await db.execute({
      sql: "SELECT * FROM transactions WHERE id = ? AND user_email = ?",
      args: [id, String(email)]
    });
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Transaction not found or unauthorized" });
    }
    
    const existing = result.rows[0];
    const nextWalletId = wallet_id !== undefined ? (wallet_id ? String(wallet_id).trim() : null) : (existing.wallet_id ? String(existing.wallet_id) : null);
    const updated = {
      id,
      user_email: String(email),
      amount: amount !== undefined ? Number(amount) : Number(existing.amount),
      type: type !== undefined ? (type === 'income' ? 'income' : 'expense') : String(existing.type),
      category: category !== undefined ? category : String(existing.category),
      description: description !== undefined ? description : String(existing.description),
      created_at: created_at !== undefined ? created_at : String(existing.created_at),
      wallet_id: nextWalletId
    };
    
    await db.execute({
      sql: "UPDATE transactions SET amount = ?, type = ?, category = ?, description = ?, created_at = ?, wallet_id = ? WHERE id = ? AND user_email = ?",
      args: [updated.amount, updated.type, updated.category, updated.description, updated.created_at, updated.wallet_id, id, String(email)]
    });

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/transactions/:id", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const user_email = req.query.user_email || req.headers["user-email"];
    if (!user_email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    
    await db.execute({
      sql: "DELETE FROM transactions WHERE id = ? AND user_email = ?",
      args: [id, String(user_email)]
    });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// DOMPET AKTIF & KANTONG MASA DEPAN HELPERS & ROUTES
// ==========================================
const VALID_WALLET_PRESETS = new Set(["navy", "emerald", "slate", "indigo", "crimson", "amber_dark"]);
const normalizeWalletColor = (raw: any, fallback = "navy"): string => {
  const val = String(raw || "").trim();
  if (VALID_WALLET_PRESETS.has(val)) return val;
  if (/^grad:(to-right|to-bottom|135deg|radial):#[0-9a-fA-F]{6}(,#[0-9a-fA-F]{6}){1,2}$/.test(val)) {
    const [prefix, dir, stops] = val.split(":");
    return `${prefix}:${dir}:${stops.toUpperCase()}`;
  }
  if (/^#[0-9a-fA-F]{6},#[0-9a-fA-F]{6}$/.test(val)) return val.toUpperCase();
  if (/^#[0-9a-fA-F]{6}$/.test(val)) return val.toUpperCase();
  return fallback;
};
const WALLET_SOURCE_ALIASES: Record<string, string[]> = {
  bca: ["bca", "bank central asia", "mybca", "m-bca", "mbca", "klikbca", "blu"],
  mandiri: ["mandiri", "livin", "bank mandiri"],
  bri: ["bri", "brimo", "bank rakyat indonesia"],
  bni: ["bni", "wondr", "bni mobile", "bank negara indonesia"],
  bsi: ["bsi", "byond", "bank syariah indonesia"],
  cimb: ["cimb", "octo", "niaga"],
  jago: ["jago", "bank jago"],
  seabank: ["seabank", "sea bank"],
  jenius: ["jenius", "btpn", "smbc"],
  permata: ["permata", "permatame"],
  gopay: ["gopay", "go-pay", "gojek"],
  ovo: ["ovo"],
  dana: ["dana"],
  shopeepay: ["shopeepay", "shopee pay", "spay", "shopee"],
  linkaja: ["linkaja", "link aja"],
  cash: ["tunai", "cash", "uang tunai", "dompet fisik", "kas"],
  qris: ["qris"],
};

function matchWalletServerSide(sourceText: string | undefined | null, wallets: any[]): any | null {
  if (!sourceText || !wallets || wallets.length === 0) return null;
  const norm = String(sourceText).toLowerCase().trim();
  if (!norm) return null;

  const byId = wallets.find((w) => String(w.id) === String(sourceText).trim());
  if (byId) return byId;

  const direct = wallets.find((w) => {
    const wn = String(w.name || "").toLowerCase().trim();
    return wn && (norm.includes(wn) || wn.includes(norm));
  });
  if (direct) return direct;

  for (const aliases of Object.values(WALLET_SOURCE_ALIASES)) {
    if (!aliases.some((a) => norm.includes(a))) continue;
    const match = wallets.find((w) => {
      const wn = String(w.name || "").toLowerCase();
      return aliases.some((a) => wn.includes(a));
    });
    if (match) return match;
  }
  return null;
}

async function ensureDefaultCashWalletIfNone(db: any, rawEmail: string) {
  const email = String(rawEmail || "").trim().toLowerCase();
  if (!email) return null;
  const existingRes = await db.execute({
    sql: "SELECT id FROM wallets WHERE LOWER(user_email) = LOWER(?) LIMIT 1",
    args: [email],
  });
  if (existingRes.rows.length > 0) return null;
  const id = `wallet_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const createdAt = new Date().toISOString();
  await db.execute({
    sql: "INSERT INTO wallets (id, user_email, name, icon, color_preset, initial_balance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    args: [id, email, "Cash", "", "navy", 0, createdAt],
  });
  return {
    id,
    user_email: email,
    name: "Cash",
    icon: "",
    color_preset: "navy",
    initial_balance: 0,
    current_balance: 0,
    created_at: createdAt,
  };
}

async function getUserWalletsAndPockets(db: any, rawEmail: string) {
  const email = String(rawEmail || "").trim();
  if (!email) return { wallets: [], transfers: [], pockets: [], pocketMovements: [] };

  const [wRes, tRes, pRes, mRes, txRes] = await Promise.all([
    db.execute({
      sql: "SELECT * FROM wallets WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at ASC, id ASC",
      args: [email],
    }),
    db.execute({
      sql: "SELECT * FROM wallet_transfers WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at DESC, id DESC",
      args: [email],
    }),
    db.execute({
      sql: "SELECT * FROM future_pockets WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at ASC, id ASC",
      args: [email],
    }),
    db.execute({
      sql: "SELECT * FROM pocket_movements WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at DESC, id DESC",
      args: [email],
    }),
    db.execute({
      sql: "SELECT * FROM transactions WHERE LOWER(user_email) = LOWER(?)",
      args: [email],
    }),
  ]);

  const checkPocketsInitialized = async (targetEmail: string): Promise<boolean> => {
    try {
      const [flagRes, userRes] = await Promise.all([
        db.execute({
          sql: "SELECT pockets_initialized FROM user_pocket_flags WHERE LOWER(user_email) = LOWER(?)",
          args: [targetEmail],
        }),
        db.execute({
          sql: "SELECT pockets_initialized FROM users WHERE LOWER(email) = LOWER(?)",
          args: [targetEmail],
        }),
      ]);
      if (Number((flagRes.rows?.[0] as any)?.pockets_initialized) === 1) return true;
      if (Number((userRes.rows?.[0] as any)?.pockets_initialized) === 1) return true;
    } catch {}
    return false;
  };

  const markPocketsInitialized = async (targetEmail: string) => {
    const clean = targetEmail.trim().toLowerCase();
    if (!clean) return;
    try {
      await db.execute({
        sql: "INSERT OR REPLACE INTO user_pocket_flags (user_email, pockets_initialized, updated_at) VALUES (?, 1, ?)",
        args: [clean, new Date().toISOString()],
      });
    } catch {}
    try {
      await db.execute({
        sql: "UPDATE users SET pockets_initialized = 1 WHERE LOWER(email) = LOWER(?)",
        args: [clean],
      });
    } catch {}
  };

  let pocketRows: any[] = pRes.rows || [];
  const txRows: any[] = txRes.rows || [];
  const alreadyInitialized = await checkPocketsInitialized(email);

  // Only migrate legacy allocation transactions into pockets ONCE before pockets_initialized = true
  if (pocketRows.length === 0 && !alreadyInitialized && (mRes.rows || []).length === 0) {
    const legacySums = { darurat: 0, investasi: 0, tabungan: 0 };
    for (const tx of txRows) {
      if (tx.type !== "expense") continue;
      const desc = String(tx.description || "").toLowerCase();
      const amt = Number(tx.amount) || 0;
      if (desc.includes("alokasi dana darurat")) legacySums.darurat += amt;
      else if (desc.includes("alokasi investasi")) legacySums.investasi += amt;
      else if (desc.includes("alokasi tabungan")) legacySums.tabungan += amt;
    }
    const candidates = [
      { id: `pocket_darurat_${crypto.randomBytes(4).toString("hex")}`, name: "Dana Darurat", icon: "🚨", balance: legacySums.darurat },
      { id: `pocket_investasi_${crypto.randomBytes(4).toString("hex")}`, name: "Investasi", icon: "📈", balance: legacySums.investasi },
      { id: `pocket_tabungan_${crypto.randomBytes(4).toString("hex")}`, name: "Tabungan", icon: "🏦", balance: legacySums.tabungan },
    ].filter((dp) => dp.balance > 0);
    if (candidates.length > 0) {
      const nowIso = new Date().toISOString();
      for (const dp of candidates) {
        await db.execute({
          sql: "INSERT INTO future_pockets (id, user_email, name, icon, balance, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          args: [dp.id, email, dp.name, dp.icon, dp.balance, nowIso],
        });
      }
      const seeded = await db.execute({
        sql: "SELECT * FROM future_pockets WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at ASC, id ASC",
        args: [email],
      });
      pocketRows = seeded.rows || [];
    }
    await markPocketsInitialized(email);
  } else if (!alreadyInitialized && (pocketRows.length > 0 || (mRes.rows || []).length > 0)) {
    await markPocketsInitialized(email);
  }

  const transfers = (tRes.rows || []).map((r: any) => ({
    id: String(r.id),
    user_email: String(r.user_email),
    from_wallet_id: String(r.from_wallet_id),
    to_wallet_id: String(r.to_wallet_id),
    amount: Number(r.amount) || 0,
    note: String(r.note || ""),
    created_at: String(r.created_at || ""),
  }));

  const pocketMovements = (mRes.rows || []).map((r: any) => ({
    id: String(r.id),
    user_email: String(r.user_email),
    pocket_id: String(r.pocket_id),
    wallet_id: r.wallet_id ? String(r.wallet_id) : null,
    direction: r.direction === "out" ? "out" : "in",
    amount: Number(r.amount) || 0,
    note: String(r.note || ""),
    created_at: String(r.created_at || ""),
  }));

  const walletRows: any[] = wRes.rows || [];
  const wallets = walletRows.map((w: any) => {
    let bal = Number(w.initial_balance) || 0;
    const wid = String(w.id);

    for (const tx of txRows) {
      if (Number(tx.is_wallet_init) === 1 || String(tx.category || "").trim() === "Saldo Awal Dompet") continue;
      const amt = Number(tx.amount) || 0;
      const tw = tx.wallet_id ? String(tx.wallet_id).trim() : "";
      if (tw !== wid) continue;
      if (tx.type === "income") bal += amt;
      else if (tx.type === "expense") bal -= amt;
    }
    for (const tr of transfers) {
      if (tr.from_wallet_id === wid) bal -= tr.amount;
      if (tr.to_wallet_id === wid) bal += tr.amount;
    }
    for (const mv of pocketMovements) {
      const mw = mv.wallet_id ? String(mv.wallet_id).trim() : "";
      if (mw !== wid) continue;
      if (mv.direction === "in") bal -= mv.amount;
      else bal += mv.amount;
    }

    return {
      id: wid,
      user_email: String(w.user_email),
      name: String(w.name || "Dompet"),
      icon: String(w.icon || "💳"),
      color_preset: normalizeWalletColor(w.color_preset, "navy"),
      initial_balance: Number(w.initial_balance) || 0,
      current_balance: Math.round(bal),
      created_at: String(w.created_at || ""),
    };
  });

  const pockets = pocketRows.map((p: any) => ({
    id: String(p.id),
    user_email: String(p.user_email),
    name: String(p.name || "Kantong"),
    icon: String(p.icon || "🏦"),
    balance: Number(p.balance) || 0,
    created_at: String(p.created_at || ""),
  }));

  return { wallets, transfers, pockets, pocketMovements };
}

app.get("/api/wallets", async (req, res) => {
  try {
    const db = getDb();
    const email = String(req.query.user_email || req.headers["user-email"] || "").trim();
    if (!email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const data = await getUserWalletsAndPockets(db, email);
    return res.json(data);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.post("/api/wallets", async (req, res) => {
  try {
    const db = getDb();
    const { user_email, name, icon, color_preset, initial_balance } = req.body || {};
    const email = String(user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    const cleanName = String(name || "")
      .trim()
      .slice(0, 40)
      .replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1));
    if (!cleanName) return res.status(400).json({ error: "Nama dompet wajib diisi" });
    const cleanIcon = icon !== undefined ? String(icon).trim().slice(0, 8) : "";
    const cleanPreset = normalizeWalletColor(color_preset, "navy");
    const initBal = Number(initial_balance);
    const safeBal = Number.isFinite(initBal) ? Math.round(initBal) : 0;
    const id = `wallet_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const createdAt = new Date().toISOString();

    await db.execute({
      sql: "INSERT INTO wallets (id, user_email, name, icon, color_preset, initial_balance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      args: [id, email, cleanName, cleanIcon, cleanPreset, safeBal, createdAt],
    });

    let initTransaction: any = null;
    if (safeBal > 0) {
      const txDate = getSafeClientLocalDate(req.body?.clientLocalDate);
      const txId = `tx_winit_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
      initTransaction = {
        id: txId,
        user_email: email,
        amount: safeBal,
        type: "income",
        category: "Saldo Awal Dompet",
        description: `Saldo Awal: ${cleanName}`,
        created_at: txDate,
        recorded_at: createdAt,
        wallet_id: id,
        is_wallet_init: 1,
      };
      await db.execute({
        sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id, is_wallet_init) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        args: [txId, email, safeBal, "income", "Saldo Awal Dompet", initTransaction.description, txDate, createdAt, id, 1],
      });
    }

    return res.status(201).json({
      success: true,
      wallet: { id, user_email: email, name: cleanName, icon: cleanIcon, color_preset: cleanPreset, initial_balance: safeBal, current_balance: safeBal, created_at: createdAt },
      initTransaction,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.put("/api/wallets/:id", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const { user_email, name, icon, color_preset, initial_balance } = req.body || {};
    const email = String(user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });

    const existing = await db.execute({
      sql: "SELECT * FROM wallets WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    if (existing.rows.length === 0) return res.status(404).json({ error: "Dompet tidak ditemukan" });
    const row: any = existing.rows[0];
    const cleanName = (name !== undefined ? String(name).trim().slice(0, 40) : String(row.name))
      .replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1));
    if (!cleanName) return res.status(400).json({ error: "Nama dompet wajib diisi" });
    const cleanIcon = icon !== undefined ? String(icon).trim().slice(0, 8) : String(row.icon || "");
    const cleanPreset = color_preset !== undefined
      ? normalizeWalletColor(color_preset, normalizeWalletColor(row.color_preset, "navy"))
      : normalizeWalletColor(row.color_preset, "navy");
    const parsedBal = initial_balance !== undefined ? Number(initial_balance) : Number(row.initial_balance || 0);
    const safeBal = Number.isFinite(parsedBal) ? Math.round(parsedBal) : 0;

    await db.execute({
      sql: "UPDATE wallets SET name = ?, icon = ?, color_preset = ?, initial_balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [cleanName, cleanIcon, cleanPreset, safeBal, id, email],
    });
    return res.json({
      success: true,
      wallet: { id, user_email: email, name: cleanName, icon: cleanIcon, color_preset: cleanPreset, initial_balance: safeBal, created_at: String(row.created_at) },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.delete("/api/wallets/:id", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const email = String(req.query.user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });

    await db.execute({
      sql: "UPDATE transactions SET wallet_id = NULL WHERE wallet_id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    await db.execute({
      sql: "DELETE FROM wallet_transfers WHERE (from_wallet_id = ? OR to_wallet_id = ?) AND LOWER(user_email) = LOWER(?)",
      args: [id, id, email],
    });
    await db.execute({
      sql: "UPDATE pocket_movements SET wallet_id = NULL WHERE wallet_id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    await db.execute({
      sql: "DELETE FROM wallets WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.post("/api/wallets/transfer", async (req, res) => {
  try {
    const db = getDb();
    const {
      user_email,
      from_wallet_id,
      to_wallet_id,
      from_type,
      from_id,
      to_type,
      to_id,
      amount,
      admin_fee,
      note,
      clientLocalDate,
    } = req.body || {};
    const email = String(user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });

    const srcType: "wallet" | "pocket" = from_type === "pocket" ? "pocket" : "wallet";
    const dstType: "wallet" | "pocket" = to_type === "pocket" ? "pocket" : "wallet";
    const srcId = String(from_id || from_wallet_id || "").trim();
    const dstId = String(to_id || to_wallet_id || "").trim();
    const numAmount = Math.round(Number(amount));
    const parsedFee = admin_fee !== undefined && admin_fee !== null && admin_fee !== "" ? Math.round(Number(admin_fee)) : 0;
    const safeAdminFee = Number.isFinite(parsedFee) && parsedFee > 0 ? parsedFee : 0;
    const totalDeducted = numAmount + safeAdminFee;

    if (!srcId || !dstId) return res.status(400).json({ error: "Pilih akun asal dan tujuan" });
    if (srcType === dstType && srcId === dstId) {
      return res.status(400).json({ error: "Akun asal dan tujuan tidak boleh sama" });
    }
    if (srcType === "pocket" && dstType === "pocket") {
      return res.status(400).json({ error: "Transfer langsung antar Kantong belum didukung. Pilih minimal satu Dompet Aktif." });
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ error: "Nominal transfer harus lebih dari 0" });
    }

    const { wallets, pockets } = await getUserWalletsAndPockets(db, email);
    const createdAt = new Date().toISOString();
    const feeDate = getSafeClientLocalDate(clientLocalDate);

    const recordAdminFeeTx = async (sourceWalletIdForFee: string) => {
      if (safeAdminFee <= 0) return null;
      const feeTxId = `tx_fee_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
      const feeDesc = "Biaya admin/pajak transfer";
      await db.execute({
        sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        args: [feeTxId, email, safeAdminFee, "expense", "Lainnya", feeDesc, feeDate, createdAt, sourceWalletIdForFee],
      });
      return {
        id: feeTxId,
        user_email: email,
        nominal: safeAdminFee,
        amount: safeAdminFee,
        jenis: "pengeluaran",
        type: "expense",
        kategori: "Lainnya",
        category: "Lainnya",
        catatan: feeDesc,
        description: feeDesc,
        tanggal: feeDate,
        created_at: feeDate,
        recorded_at: createdAt,
        wallet_id: sourceWalletIdForFee,
      };
    };

    if (srcType === "wallet" && dstType === "wallet") {
      const fromW = wallets.find((w: any) => w.id === srcId);
      const toW = wallets.find((w: any) => w.id === dstId);
      if (!fromW || !toW) return res.status(404).json({ error: "Dompet tidak ditemukan" });
      const available = Number(fromW.current_balance || 0);
      if (totalDeducted > available) {
        return res.status(400).json({
          error: `Saldo ${fromW.name} tidak mencukupi untuk total Rp ${totalDeducted.toLocaleString("id-ID")} (tersedia Rp ${available.toLocaleString("id-ID")})`,
        });
      }

      const id = `tr_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
      const cleanNote = String(note || `Transfer ${fromW.name} → ${toW.name}`).trim().slice(0, 140);

      await db.execute({
        sql: "INSERT INTO wallet_transfers (id, user_email, from_wallet_id, to_wallet_id, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        args: [id, email, srcId, dstId, numAmount, cleanNote, createdAt],
      });
      const feeTransaction = await recordAdminFeeTx(srcId);

      return res.status(201).json({
        success: true,
        mode: "wallet_to_wallet",
        admin_fee: safeAdminFee,
        feeTransaction,
        transfer: { id, user_email: email, from_wallet_id: srcId, to_wallet_id: dstId, amount: numAmount, note: cleanNote, created_at: createdAt },
      });
    }

    if (srcType === "wallet" && dstType === "pocket") {
      const fromW = wallets.find((w: any) => w.id === srcId);
      const toP = pockets.find((p: any) => p.id === dstId);
      if (!fromW) return res.status(404).json({ error: "Dompet asal tidak ditemukan" });
      if (!toP) return res.status(404).json({ error: "Kantong tujuan tidak ditemukan" });
      const available = Number(fromW.current_balance || 0);
      if (totalDeducted > available) {
        return res.status(400).json({
          error: `Saldo ${fromW.name} tidak mencukupi untuk total Rp ${totalDeducted.toLocaleString("id-ID")} (tersedia Rp ${available.toLocaleString("id-ID")})`,
        });
      }

      const nextPocketBalance = (Number(toP.balance) || 0) + numAmount;
      const mvId = `pmv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
      const cleanNote = String(note || `Transfer ${fromW.name} → ${toP.name}`).trim().slice(0, 140);

      await db.execute({
        sql: "UPDATE future_pockets SET balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
        args: [nextPocketBalance, toP.id, email],
      });
      await db.execute({
        sql: "INSERT INTO pocket_movements (id, user_email, pocket_id, wallet_id, direction, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        args: [mvId, email, toP.id, fromW.id, "in", numAmount, cleanNote, createdAt],
      });
      const feeTransaction = await recordAdminFeeTx(fromW.id);

      return res.status(201).json({
        success: true,
        mode: "wallet_to_pocket",
        admin_fee: safeAdminFee,
        feeTransaction,
        pocket: { ...toP, balance: nextPocketBalance },
        movement: { id: mvId, user_email: email, pocket_id: toP.id, wallet_id: fromW.id, direction: "in", amount: numAmount, note: cleanNote, created_at: createdAt },
      });
    }

    // pocket -> wallet
    const fromP = pockets.find((p: any) => p.id === srcId);
    const toW = wallets.find((w: any) => w.id === dstId);
    if (!fromP) return res.status(404).json({ error: "Kantong asal tidak ditemukan" });
    if (!toW) return res.status(404).json({ error: "Dompet tujuan tidak ditemukan" });
    const available = Number(fromP.balance || 0);
    if (totalDeducted > available) {
      return res.status(400).json({
        error: `Saldo kantong ${fromP.name} tidak mencukupi untuk total Rp ${totalDeducted.toLocaleString("id-ID")} (tersedia Rp ${available.toLocaleString("id-ID")})`,
      });
    }

    const nextPocketBalance = available - totalDeducted;
    const mvId = `pmv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const cleanNote = String(note || `Tarik ${fromP.name} → ${toW.name}`).trim().slice(0, 140);

    await db.execute({
      sql: "UPDATE future_pockets SET balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [nextPocketBalance, fromP.id, email],
    });
    await db.execute({
      sql: "INSERT INTO pocket_movements (id, user_email, pocket_id, wallet_id, direction, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      args: [mvId, email, fromP.id, toW.id, "out", numAmount, cleanNote, createdAt],
    });
    // Use pocket ID as wallet_id marker so fee expense doesn't double-deduct any Active Wallet
    const feeTransaction = await recordAdminFeeTx(fromP.id);

    return res.status(201).json({
      success: true,
      mode: "pocket_to_wallet",
      admin_fee: safeAdminFee,
      feeTransaction,
      pocket: { ...fromP, balance: nextPocketBalance },
      movement: { id: mvId, user_email: email, pocket_id: fromP.id, wallet_id: toW.id, direction: "out", amount: numAmount, note: cleanNote, created_at: createdAt },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.delete("/api/wallets/transfer/:id", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const email = String(req.query.user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    await db.execute({
      sql: "DELETE FROM wallet_transfers WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.post("/api/pockets", async (req, res) => {
  try {
    const db = getDb();
    const { user_email, name, icon, balance } = req.body || {};
    const email = String(user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    const cleanName = String(name || "").trim().slice(0, 40);
    if (!cleanName) return res.status(400).json({ error: "Nama kantong wajib diisi" });
    const cleanIcon = String(icon || "🏦").trim().slice(0, 8) || "🏦";
    const parsedBal = Number(balance);
    const safeBal = Number.isFinite(parsedBal) && parsedBal >= 0 ? Math.round(parsedBal) : 0;
    const id = `pocket_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const createdAt = new Date().toISOString();

    await db.execute({
      sql: "INSERT INTO future_pockets (id, user_email, name, icon, balance, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      args: [id, email, cleanName, cleanIcon, safeBal, createdAt],
    });
    await db.execute({
      sql: "INSERT OR REPLACE INTO user_pocket_flags (user_email, pockets_initialized, updated_at) VALUES (?, 1, ?)",
      args: [email.toLowerCase(), createdAt],
    }).catch(() => {});
    await db.execute({
      sql: "UPDATE users SET pockets_initialized = 1 WHERE LOWER(email) = LOWER(?)",
      args: [email],
    }).catch(() => {});
    return res.status(201).json({
      success: true,
      pocket: { id, user_email: email, name: cleanName, icon: cleanIcon, balance: safeBal, created_at: createdAt },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.put("/api/pockets/:id", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const { user_email, name, icon, balance } = req.body || {};
    const email = String(user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });

    const existing = await db.execute({
      sql: "SELECT * FROM future_pockets WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    if (existing.rows.length === 0) return res.status(404).json({ error: "Kantong tidak ditemukan" });
    const row: any = existing.rows[0];
    const cleanName = name !== undefined ? String(name).trim().slice(0, 40) : String(row.name);
    if (!cleanName) return res.status(400).json({ error: "Nama kantong wajib diisi" });
    const cleanIcon = icon !== undefined ? (String(icon).trim().slice(0, 8) || "🏦") : String(row.icon || "🏦");
    const parsedBalance = balance !== undefined ? Number(balance) : Number(row.balance) || 0;
    const cleanBalance = Number.isFinite(parsedBalance) && parsedBalance >= 0 ? Math.round(parsedBalance) : Number(row.balance) || 0;

    await db.execute({
      sql: "UPDATE future_pockets SET name = ?, icon = ?, balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [cleanName, cleanIcon, cleanBalance, id, email],
    });
    return res.json({
      success: true,
      pocket: { id, user_email: email, name: cleanName, icon: cleanIcon, balance: cleanBalance, created_at: String(row.created_at) },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.delete("/api/pockets/:id", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const email = String(req.query.user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    await db.execute({
      sql: "DELETE FROM pocket_movements WHERE pocket_id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    await db.execute({
      sql: "DELETE FROM future_pockets WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    await db.execute({
      sql: "INSERT OR REPLACE INTO user_pocket_flags (user_email, pockets_initialized, updated_at) VALUES (?, 1, ?)",
      args: [email.toLowerCase(), new Date().toISOString()],
    }).catch(() => {});
    await db.execute({
      sql: "UPDATE users SET pockets_initialized = 1 WHERE LOWER(email) = LOWER(?)",
      args: [email],
    }).catch(() => {});
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.post("/api/pockets/:id/move", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const { user_email, wallet_id, direction, amount, note } = req.body || {};
    const email = String(user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });

    const dir = direction === "out" ? "out" : "in";
    const numAmount = Math.round(Number(amount));
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ error: "Nominal harus lebih dari 0" });
    }

    const existing = await db.execute({
      sql: "SELECT * FROM future_pockets WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    if (existing.rows.length === 0) return res.status(404).json({ error: "Kantong tidak ditemukan" });
    const row: any = existing.rows[0];
    const currentBalance = Number(row.balance) || 0;
    if (dir === "out" && numAmount > currentBalance) {
      return res.status(400).json({ error: `Saldo kantong ${row.name} tidak mencukupi (tersedia Rp ${currentBalance.toLocaleString("id-ID")})` });
    }

    const nextBalance = dir === "in" ? currentBalance + numAmount : currentBalance - numAmount;
    const cleanWalletId = wallet_id ? String(wallet_id).trim() : null;
    if (dir === "in" && cleanWalletId) {
      const { wallets } = await getUserWalletsAndPockets(db, email);
      const srcWallet = wallets.find((w: any) => w.id === cleanWalletId);
      if (srcWallet && numAmount > Number(srcWallet.current_balance || 0)) {
        return res.status(400).json({
          error: `Saldo ${srcWallet.name} tidak mencukupi (tersedia Rp ${Number(srcWallet.current_balance || 0).toLocaleString("id-ID")})`,
        });
      }
    }
    const mvId = `pmv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const cleanNote = String(note || (dir === "in" ? `Alokasi ke ${row.name}` : `Tarik dari ${row.name}`)).trim().slice(0, 140);
    const createdAt = new Date().toISOString();

    await db.execute({
      sql: "UPDATE future_pockets SET balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [nextBalance, id, email],
    });
    await db.execute({
      sql: "INSERT INTO pocket_movements (id, user_email, pocket_id, wallet_id, direction, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      args: [mvId, email, id, cleanWalletId, dir, numAmount, cleanNote, createdAt],
    });

    return res.status(201).json({
      success: true,
      pocket: { id, user_email: email, name: String(row.name), icon: String(row.icon || "🏦"), balance: nextBalance, created_at: String(row.created_at) },
      movement: { id: mvId, user_email: email, pocket_id: id, wallet_id: cleanWalletId, direction: dir, amount: numAmount, note: cleanNote, created_at: createdAt },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.delete("/api/pockets/movements/:id", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const email = String(req.query.user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });

    const mvRes = await db.execute({
      sql: "SELECT * FROM pocket_movements WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    if (mvRes.rows.length === 0) return res.status(404).json({ error: "Mutasi kantong tidak ditemukan" });
    const mv: any = mvRes.rows[0];
    const pRes = await db.execute({
      sql: "SELECT * FROM future_pockets WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [String(mv.pocket_id), email],
    });
    if (pRes.rows.length > 0) {
      const curBal = Number(pRes.rows[0].balance) || 0;
      const amt = Number(mv.amount) || 0;
      const reverted = mv.direction === "in" ? Math.max(0, curBal - amt) : curBal + amt;
      await db.execute({
        sql: "UPDATE future_pockets SET balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
        args: [reverted, String(mv.pocket_id), email],
      });
    }
    await db.execute({
      sql: "DELETE FROM pocket_movements WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ========================
// DEBTS / CATATAN UTANG API
// ========================
app.get("/api/debts", async (req, res) => {
  try {
    const db = getDb();
    const email = String(req.query.user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    const dRes = await db.execute({
      sql: "SELECT * FROM debts WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at DESC",
      args: [email],
    });
    const debts = (dRes.rows || []).map((r: any) => ({
      id: String(r.id),
      user_email: String(r.user_email),
      name: String(r.name || "Utang"),
      total_amount: Math.max(0, Number(r.total_amount) || 0),
      remaining_amount: Math.max(0, Number(r.remaining_amount) || 0),
      note: String(r.note || ""),
      due_date: String(r.due_date || ""),
      created_at: String(r.created_at || ""),
    }));
    return res.json({ debts });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.post("/api/debts", async (req, res) => {
  try {
    const db = getDb();
    const { user_email, name, total_amount, remaining_amount, note, due_date } = req.body || {};
    const email = String(user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    const cleanName = String(name || "").trim().slice(0, 80);
    if (!cleanName) return res.status(400).json({ error: "Nama pemberi/keperluan utang wajib diisi" });
    const totalAmt = Math.max(0, Math.round(Number(total_amount) || 0));
    if (totalAmt <= 0) return res.status(400).json({ error: "Nominal utang harus lebih dari 0" });
    const remAmt = remaining_amount !== undefined ? Math.max(0, Math.round(Number(remaining_amount) || 0)) : totalAmt;
    const cleanNote = String(note || "").trim().slice(0, 200);
    const cleanDue = String(due_date || "").trim().slice(0, 40);
    const id = `debt_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const createdAt = new Date().toISOString();

    await db.execute({
      sql: "INSERT INTO debts (id, user_email, name, total_amount, remaining_amount, note, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      args: [id, email, cleanName, totalAmt, remAmt, cleanNote, cleanDue, createdAt],
    });
    return res.status(201).json({
      success: true,
      debt: { id, user_email: email, name: cleanName, total_amount: totalAmt, remaining_amount: remAmt, note: cleanNote, due_date: cleanDue, created_at: createdAt },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.put("/api/debts/:id", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const { user_email, name, total_amount, remaining_amount, note, due_date } = req.body || {};
    const email = String(user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    const existingRes = await db.execute({
      sql: "SELECT * FROM debts WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    if (existingRes.rows.length === 0) return res.status(404).json({ error: "Catatan utang tidak ditemukan" });
    const ex: any = existingRes.rows[0];
    const cleanName = name !== undefined ? String(name).trim().slice(0, 80) : String(ex.name);
    const totalAmt = total_amount !== undefined ? Math.max(0, Math.round(Number(total_amount) || 0)) : Math.max(0, Number(ex.total_amount) || 0);
    const remAmt = remaining_amount !== undefined ? Math.max(0, Math.round(Number(remaining_amount) || 0)) : Math.max(0, Number(ex.remaining_amount) || 0);
    const cleanNote = note !== undefined ? String(note).trim().slice(0, 200) : String(ex.note || "");
    const cleanDue = due_date !== undefined ? String(due_date).trim().slice(0, 40) : String(ex.due_date || "");

    await db.execute({
      sql: "UPDATE debts SET name = ?, total_amount = ?, remaining_amount = ?, note = ?, due_date = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [cleanName || String(ex.name), totalAmt, remAmt, cleanNote, cleanDue, id, email],
    });
    return res.json({
      success: true,
      debt: { id, user_email: email, name: cleanName || String(ex.name), total_amount: totalAmt, remaining_amount: remAmt, note: cleanNote, due_date: cleanDue, created_at: String(ex.created_at || "") },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.delete("/api/debts/:id", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const email = String(req.query.user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    await db.execute({
      sql: "DELETE FROM debts WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.post("/api/debts/:id/pay", async (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const { user_email, amount, wallet_id, note, clientLocalDate } = req.body || {};
    const email = String(user_email || req.headers["user-email"] || "").trim();
    if (!email) return res.status(400).json({ error: "Email pengguna wajib disertakan" });

    const dRes = await db.execute({
      sql: "SELECT * FROM debts WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [id, email],
    });
    if (dRes.rows.length === 0) return res.status(404).json({ error: "Catatan utang tidak ditemukan" });
    const debt: any = dRes.rows[0];
    const currentRem = Math.max(0, Number(debt.remaining_amount) || 0);
    const payAmt = Math.max(0, Math.round(Number(amount) || 0));
    if (payAmt <= 0) return res.status(400).json({ error: "Nominal cicilan harus lebih dari 0" });
    const effectivePay = currentRem > 0 ? Math.min(payAmt, currentRem) : payAmt;
    const nextRem = Math.max(0, currentRem - effectivePay);

    await db.execute({
      sql: "UPDATE debts SET remaining_amount = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [nextRem, id, email],
    });

    const serverTodayParts = getDatePartsInTimeZone(new Date(), process.env.BIRTHDAY_TIMEZONE || "Asia/Makassar");
    const serverTodayStr = `${serverTodayParts.year}-${serverTodayParts.month}-${serverTodayParts.day}`;
    const txDate = clientLocalDate && /^\d{4}-\d{2}-\d{2}$/.test(String(clientLocalDate)) ? String(clientLocalDate) : serverTodayStr;
    const cleanWalletId = wallet_id ? String(wallet_id).trim() : null;
    const txId = `tx_debt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
    const txDesc = String(note || `Cicil utang: ${debt.name}`).trim().slice(0, 140);
    const recordedAt = new Date().toISOString();

    await db.execute({
      sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      args: [txId, email, effectivePay, "expense", "Tagihan", txDesc, txDate, recordedAt, cleanWalletId],
    });

    return res.json({
      success: true,
      debt: {
        id: String(debt.id),
        user_email: String(debt.user_email),
        name: String(debt.name),
        total_amount: Math.max(0, Number(debt.total_amount) || 0),
        remaining_amount: nextRem,
        note: String(debt.note || ""),
        due_date: String(debt.due_date || ""),
        created_at: String(debt.created_at || ""),
      },
      transaction: {
        id: txId,
        user_email: email,
        amount: effectivePay,
        type: "expense",
        category: "Tagihan",
        description: txDesc,
        created_at: txDate,
        recorded_at: recordedAt,
        wallet_id: cleanWalletId,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.get("/api/budgets", async (req, res) => {
  try {
    const db = getDb();
    const user_email = req.query.user_email || req.headers["user-email"];
    if (!user_email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const result = await db.execute({
      sql: "SELECT * FROM budgets WHERE LOWER(user_email) = LOWER(?)",
      args: [String(user_email)]
    });
    const row = result.rows[0] as any;
    if (!row) return res.json(null);
    const totalIncome = Number(row.total_income) || 0;
    const inferredNeedsPct =
      row.needs_pct !== undefined && row.needs_pct !== null && Number(row.needs_pct) > 0
        ? Number(row.needs_pct)
        : totalIncome > 0 && Number(row.limit_50) > 0
          ? Math.round((Number(row.limit_50) / totalIncome) * 100)
          : 50;
    const inferredWantsPct =
      row.wants_pct !== undefined && row.wants_pct !== null && Number(row.wants_pct) > 0
        ? Number(row.wants_pct)
        : totalIncome > 0 && Number(row.limit_30) > 0
          ? Math.round((Number(row.limit_30) / totalIncome) * 100)
          : 30;
    const inferredSavingsPct =
      row.savings_pct !== undefined && row.savings_pct !== null && Number(row.savings_pct) > 0
        ? Number(row.savings_pct)
        : Math.max(0, 100 - inferredNeedsPct - inferredWantsPct);
    res.json({
      ...row,
      needs_pct: inferredNeedsPct,
      wants_pct: inferredWantsPct,
      savings_pct: inferredSavingsPct,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/budgets", async (req, res) => {
  try {
    const db = getDb();
    const {
      total_income,
      limit_50,
      limit_30,
      limit_20,
      active_mode,
      needs_pct,
      wants_pct,
      savings_pct,
      user_email
    } = req.body;
    const email = user_email || req.headers["user-email"];
    if (!email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }

    const totalInc = Number(total_income) || 0;
    const nPct = Number(needs_pct);
    const wPct = Number(wants_pct);
    const sPct = Number(savings_pct);
    const hasCustomRatios =
      Number.isFinite(nPct) && Number.isFinite(wPct) && Number.isFinite(sPct) &&
      nPct >= 0 && wPct >= 0 && sPct >= 0 && Math.round(nPct + wPct + sPct) === 100;

    const finalNeedsPct = hasCustomRatios ? Math.round(nPct) : 50;
    const finalWantsPct = hasCustomRatios ? Math.round(wPct) : 30;
    const finalSavingsPct = hasCustomRatios ? Math.round(sPct) : 20;

    const newBudget = {
      id: String(email),
      user_email: String(email),
      total_income: totalInc,
      limit_50: Number(limit_50) || Math.round((totalInc * finalNeedsPct) / 100),
      limit_30: Number(limit_30) || Math.round((totalInc * finalWantsPct) / 100),
      limit_20: Number(limit_20) || Math.round((totalInc * finalSavingsPct) / 100),
      active_mode: active_mode === "custom_budget" ? "custom_budget" : "formula_50_30_20",
      needs_pct: finalNeedsPct,
      wants_pct: finalWantsPct,
      savings_pct: finalSavingsPct,
    };
    
    await db.execute({
      sql: `INSERT INTO budgets (id, user_email, total_income, limit_50, limit_30, limit_20, active_mode, needs_pct, wants_pct, savings_pct) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) 
            ON CONFLICT(id) DO UPDATE SET 
              total_income = excluded.total_income, 
              limit_50 = excluded.limit_50, 
              limit_30 = excluded.limit_30, 
              limit_20 = excluded.limit_20, 
              active_mode = excluded.active_mode,
              needs_pct = excluded.needs_pct,
              wants_pct = excluded.wants_pct,
              savings_pct = excluded.savings_pct`,
      args: [
        newBudget.id,
        newBudget.user_email,
        newBudget.total_income,
        newBudget.limit_50,
        newBudget.limit_30,
        newBudget.limit_20,
        newBudget.active_mode,
        newBudget.needs_pct,
        newBudget.wants_pct,
        newBudget.savings_pct,
      ]
    });

    res.status(200).json(newBudget);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Goals (Wishlist) APIs
app.get("/api/goals", async (req, res) => {
  try {
    const db = getDb();
    const user_email = req.query.user_email || req.headers["user-email"];
    if (!user_email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const result = await db.execute({
      sql: "SELECT * FROM goals WHERE user_email = ?",
      args: [String(user_email)]
    });
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/goals/:id", async (req, res) => {
  try {
    const db = getDb();
    const email = req.body.user_email || req.headers["user-email"];
    const goalId = String(req.params.id || "").trim();
    const goalName = String(req.body.name || "").trim();
    const goalPrice = Number(req.body.price);

    if (!email || !goalId || !goalName || !Number.isFinite(goalPrice) || goalPrice <= 0) {
      return res.status(400).json({ error: "Data target impian tidak lengkap" });
    }

    const existing = await db.execute({
      sql: "SELECT id FROM goals WHERE id = ? AND user_email = ?",
      args: [goalId, String(email)],
    });
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: "Target impian tidak ditemukan" });
    }

    await db.execute({
      sql: "UPDATE goals SET name = ?, nama = ?, price = ?, harga = ? WHERE id = ? AND user_email = ?",
      args: [goalName, goalName, goalPrice, goalPrice, goalId, String(email)],
    });

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/goals/:id", async (req, res) => {
  try {
    const db = getDb();
    const email = req.body?.user_email || req.query?.user_email || req.headers["user-email"];
    const goalId = String(req.params.id || "").trim();

    if (!email || !goalId) {
      return res.status(400).json({ error: "Email dan ID target wajib disertakan" });
    }

    await db.execute({
      sql: "DELETE FROM goals WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [goalId, String(email)],
    });

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/goals/sync", async (req, res) => {
  try {
    const db = getDb();
    const { user_email, wishlist } = req.body;
    const email = user_email || req.headers["user-email"];
    if (!email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }

    // Delete existing goals for user
    await db.execute({
      sql: "DELETE FROM goals WHERE user_email = ?",
      args: [String(email)]
    });

    // Bulk insert new goals
    if (Array.isArray(wishlist)) {
      for (const item of wishlist) {
        const itemId = item.id || String(Date.now() + Math.random());
        const itemName = item.name || item.nama || "";
        const rawPrice = String(item.price !== undefined ? item.price : (item.harga !== undefined ? item.harga : "0"));
        const cleanPriceStr = rawPrice.replace(/\D/g, "");
        const itemPrice = Number(cleanPriceStr) || 0;
        await db.execute({
          sql: "INSERT INTO goals (id, user_email, name, price, nama, harga) VALUES (?, ?, ?, ?, ?, ?)",
          args: [itemId, String(email), itemName, itemPrice, itemName, itemPrice]
        });
      }
    }

    res.json({ success: true, message: "Wishlist synchronized successfully." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Budget Plans APIs
app.get("/api/budget-plans", async (req, res) => {
  try {
    const db = getDb();
    const user_email = req.query.user_email || req.headers["user-email"];
    if (!user_email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const result = await db.execute({
      sql: "SELECT * FROM budget_plans WHERE user_email = ?",
      args: [String(user_email)]
    });
    if (result.rows.length === 0) {
      return res.json(null);
    }
    const row = result.rows[0];
    res.json({
      income: row.income,
      expenses: row.expenses,
      emergencyTarget: row.emergency_target,
      savingsTarget: row.savings_target
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/budget-plans", async (req, res) => {
  try {
    const db = getDb();
    const { user_email, income, expenses, emergencyTarget, savingsTarget } = req.body;
    const email = user_email || req.headers["user-email"];
    if (!email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }

    await db.execute({
      sql: `INSERT INTO budget_plans (user_email, income, expenses, emergency_target, savings_target)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_email) DO UPDATE SET 
              income = excluded.income, 
              expenses = excluded.expenses, 
              emergency_target = excluded.emergency_target, 
              savings_target = excluded.savings_target`,
      args: [
        String(email), 
        income ? String(income) : "", 
        expenses ? String(expenses) : "", 
        emergencyTarget ? String(emergencyTarget) : "", 
        savingsTarget ? String(savingsTarget) : "20"
      ]
    });

    await db.execute({
      sql: `INSERT INTO budgets (id, user_email, total_income, limit_50, limit_30, limit_20, active_mode)
            VALUES (?, ?, 0, 0, 0, 0, 'custom_budget')
            ON CONFLICT(id) DO UPDATE SET active_mode = 'custom_budget', user_email = excluded.user_email`,
      args: [String(email), String(email)]
    });

    res.json({ success: true, message: "Budget plan saved successfully." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Authentication APIs
app.post("/api/register", async (req, res) => {
  try {
    const db = getDb();
    const { name, email, password, dob } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: "Kolom wajib diisi" });
    }

    const cleanEmail = String(email).trim();
    const existingUserRes = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
      args: [cleanEmail]
    });

    if (existingUserRes.rows.length > 0) {
      const existingUser = existingUserRes.rows[0];
      // Account Linking: If user exists without a password (e.g. Google OAuth user setting password)
      if (!existingUser.password || String(existingUser.password).trim() === '') {
        const updatedName = (existingUser.name && existingUser.name !== "Sobat Cuan") ? existingUser.name : name;
        const updatedDob = dob || existingUser.dob || "";
        await db.execute({
          sql: "UPDATE users SET password = ?, name = ?, dob = ?, authProvider = 'hybrid' WHERE LOWER(email) = LOWER(?)",
          args: [password, updatedName, updatedDob, cleanEmail]
        });
        const linkedToken = createSessionToken({ id: existingUser.id, email: String(existingUser.email || cleanEmail) });
        setSessionCookie(req, res, linkedToken);
        return res.status(200).json({
          id: existingUser.id,
          name: updatedName,
          email: existingUser.email,
          picture: existingUser.picture,
          dob: updatedDob,
          authProvider: 'hybrid',
          sessionToken: linkedToken,
          message: "Akun Google Anda berhasil dihubungkan dengan kata sandi!"
        });
      }
      return res.status(400).json({ error: "Email sudah terdaftar!" });
    }

    const id = String(Date.now());
    const userDob = String(dob || req.body?.birth_date || "").trim();
    await db.execute({
      sql: "INSERT INTO users (id, name, email, password, dob, authProvider) VALUES (?, ?, ?, ?, ?, 'local')",
      args: [id, name, cleanEmail, password, userDob]
    });

    const sessionToken = createSessionToken({ id, email: cleanEmail });
    setSessionCookie(req, res, sessionToken);

    res.status(201).json({
      id,
      name,
      email: cleanEmail,
      dob: userDob,
      birth_date: userDob,
      last_birthday_year: null,
      authProvider: 'local',
      sessionToken
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const db = getDb();
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "Email dan kata sandi wajib diisi" });
    }

    const cleanEmail = String(email).trim();
    const result = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
      args: [cleanEmail]
    });

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Email tidak terdaftar!" });
    }

    const user = result.rows[0];

    if (!user.password || String(user.password).trim() === '') {
      return res.status(400).json({ error: "Akun ini terdaftar via Google. Silakan masuk menggunakan tombol Google!" });
    }

    if (String(user.password).trim() !== String(password).trim()) {
      return res.status(401).json({ error: "Kata sandi salah!" });
    }

    const sessionToken = createSessionToken({ id: user.id, email: String(user.email || cleanEmail) });
    setSessionCookie(req, res, sessionToken);

    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      picture: user.picture,
      dob: user.dob || "",
      birth_date: user.dob || "",
      last_birthday_year: user.last_birthday_year ? Number(user.last_birthday_year) : null,
      monthly_reset_enabled: Boolean(Number(user.monthly_reset_enabled || 0)),
      monthly_reset_day: Number(user.monthly_reset_day || 1),
      cycle_start_date: user.cycle_start_date || "",
      cycle_reset_at: user.cycle_reset_at || "",
      last_reset_period: user.last_reset_period || "",
      authProvider: user.authProvider || 'local',
      sessionToken
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Demo Account Login (isolated sandbox account with realistic pre-seeded data for testing)
app.post("/api/demo-login", async (req, res) => {
  try {
    const db = getDb();
    await ensureDB();

    const demoId = "demo_user_mooduit";
    const demoEmail = "demo@mooduit.app";
    const demoName = "Akun Demo";
    const demoPicture = "https://api.dicebear.com/7.x/avataaars/svg?seed=MooduitDemo";

    const existingUserRes = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
      args: [demoEmail],
    });

    if (existingUserRes.rows.length === 0) {
      await db.execute({
        sql: "INSERT INTO users (id, name, email, password, picture, authProvider, streakCount, current_streak) VALUES (?, ?, ?, '', ?, 'demo', 5, 5)",
        args: [demoId, demoName, demoEmail, demoPicture],
      });
    }

    // Seed sample wallets, transfers, pockets, transactions, budget, and dream targets only if empty
    const [wCheck, txCheck, pCheck] = await Promise.all([
      db.execute({ sql: "SELECT COUNT(*) as cnt FROM wallets WHERE LOWER(user_email) = LOWER(?)", args: [demoEmail] }),
      db.execute({ sql: "SELECT COUNT(*) as cnt FROM transactions WHERE LOWER(user_email) = LOWER(?)", args: [demoEmail] }),
      db.execute({ sql: "SELECT COUNT(*) as cnt FROM future_pockets WHERE LOWER(user_email) = LOWER(?)", args: [demoEmail] }),
    ]);

    const walletCount = Number(wCheck.rows[0]?.cnt || 0);
    const txCount = Number(txCheck.rows[0]?.cnt || 0);
    const pocketCount = Number(pCheck.rows[0]?.cnt || 0);
    const nowIso = new Date().toISOString();

    const serverTodayParts = getDatePartsInTimeZone(new Date(), process.env.BIRTHDAY_TIMEZONE || "Asia/Makassar");
    const todayDate = new Date(Date.UTC(Number(serverTodayParts.year), Number(serverTodayParts.month) - 1, Number(serverTodayParts.day)));
    const daysAgo = (n: number) => {
      const d = new Date(todayDate.getTime() - n * 86400000);
      return d.toISOString().slice(0, 10);
    };

    const demoWallets = [
      { id: "demo_wallet_bca", name: "BCA", icon: "🏦", preset: "navy", initial_balance: 3500000 },
      { id: "demo_wallet_gopay", name: "GoPay", icon: "📱", preset: "emerald", initial_balance: 450000 },
      { id: "demo_wallet_mandiri", name: "Mandiri", icon: "💳", preset: "indigo", initial_balance: 1800000 },
      { id: "demo_wallet_tunai", name: "Tunai", icon: "💵", preset: "amber_dark", initial_balance: 350000 },
    ];

    if (walletCount === 0) {
      for (const w of demoWallets) {
        await db.execute({
          sql: "INSERT OR IGNORE INTO wallets (id, user_email, name, icon, color_preset, initial_balance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          args: [w.id, demoEmail, w.name, w.icon, w.preset, w.initial_balance, nowIso],
        });
      }
      await db.execute({
        sql: "INSERT OR IGNORE INTO wallet_transfers (id, user_email, from_wallet_id, to_wallet_id, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        args: ["demo_tr_1", demoEmail, "demo_wallet_bca", "demo_wallet_gopay", 200000, "Top up GoPay bulanan", nowIso],
      });
    }

    let shouldSeedDemoPockets = pocketCount === 0;
    if (!shouldSeedDemoPockets) {
      const [pRowsRes, pmCheck] = await Promise.all([
        db.execute({ sql: "SELECT id, balance FROM future_pockets WHERE LOWER(user_email) = LOWER(?)", args: [demoEmail] }),
        db.execute({ sql: "SELECT COUNT(*) as cnt FROM pocket_movements WHERE LOWER(user_email) = LOWER(?)", args: [demoEmail] }),
      ]);
      const movementCount = Number(pmCheck.rows[0]?.cnt || 0);
      const hasOnlyZeroDefaultPockets =
        movementCount === 0 &&
        pRowsRes.rows.length > 0 &&
        pRowsRes.rows.every((r: any) => String(r.id || "").startsWith("pocket_") && Number(r.balance || 0) === 0);
      if (hasOnlyZeroDefaultPockets) {
        await db.execute({ sql: "DELETE FROM future_pockets WHERE LOWER(user_email) = LOWER(?)", args: [demoEmail] });
        shouldSeedDemoPockets = true;
      }
    }

    if (shouldSeedDemoPockets) {
      const demoPockets = [
        { id: "demo_pocket_darurat", name: "Dana Darurat", icon: "🚨", balance: 2500000 },
        { id: "demo_pocket_investasi", name: "Investasi", icon: "📈", balance: 1200000 },
        { id: "demo_pocket_saham", name: "Saham", icon: "📊", balance: 850000 },
        { id: "demo_pocket_tabungan", name: "Tabungan", icon: "🏦", balance: 600000 },
      ];
      for (const p of demoPockets) {
        await db.execute({
          sql: "INSERT OR IGNORE INTO future_pockets (id, user_email, name, icon, balance, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          args: [p.id, demoEmail, p.name, p.icon, p.balance, nowIso],
        });
      }
    }

    if (txCount === 0) {
      const demoTransactions = [
        { id: "demo_tx_1", amount: 6500000, type: "income", category: "Gaji & Upah", desc: "Gaji Bulanan", date: daysAgo(12), wallet: "demo_wallet_bca" },
        { id: "demo_tx_2", amount: 1000000, type: "income", category: "Bonus & THR", desc: "Bonus Project Freelance", date: daysAgo(6), wallet: "demo_wallet_mandiri" },
        { id: "demo_tx_3", amount: 45000, type: "expense", category: "Makan & Minum", desc: "Kopi & Roti Pagi", date: daysAgo(0), wallet: "demo_wallet_gopay" },
        { id: "demo_tx_4", amount: 35000, type: "expense", category: "Transportasi", desc: "Isi Bensin Motor", date: daysAgo(1), wallet: "demo_wallet_tunai" },
        { id: "demo_tx_5", amount: 285000, type: "expense", category: "Kebutuhan Pokok", desc: "Belanja Mingguan Minimarket", date: daysAgo(2), wallet: "demo_wallet_bca" },
        { id: "demo_tx_6", amount: 350000, type: "expense", category: "Tagihan", desc: "Listrik & Internet WiFi", date: daysAgo(4), wallet: "demo_wallet_bca" },
        { id: "demo_tx_7", amount: 120000, type: "expense", category: "Hiburan", desc: "Nonton Bioskop Weekend", date: daysAgo(5), wallet: "demo_wallet_gopay" },
        { id: "demo_tx_8", amount: 240000, type: "expense", category: "Belanja", desc: "Baju Kasual", date: daysAgo(7), wallet: "demo_wallet_mandiri" },
        { id: "demo_tx_9", amount: 68000, type: "expense", category: "Makan & Minum", desc: "Makan Siang Bareng Tim", date: daysAgo(3), wallet: "demo_wallet_gopay" },
        { id: "demo_tx_10", amount: 500000, type: "expense", category: "Target Impian", desc: "Tabungan Target Impian Liburan Bali", date: daysAgo(8), wallet: "demo_wallet_mandiri" },
      ];
      for (const t of demoTransactions) {
        await db.execute({
          sql: "INSERT OR IGNORE INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          args: [t.id, demoEmail, t.amount, t.type, t.category, t.desc, t.date, nowIso, t.wallet],
        });
      }

      // Smart Budget 50/30/20
      await db.execute({
        sql: "INSERT OR REPLACE INTO budgets (id, user_email, total_income, limit_50, limit_30, limit_20, active_mode) VALUES (?, ?, ?, ?, ?, ?, ?)",
        args: ["demo_budget_1", demoEmail, 7500000, 3750000, 2250000, 1500000, "formula_50_30_20"],
      });

      // Dream targets
      await db.execute({
        sql: "INSERT OR IGNORE INTO goals (id, user_email, name, price, nama, harga, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        args: ["demo_goal_1", demoEmail, "Liburan Bali", 4500000, "Liburan Bali", 4500000, nowIso],
      });
      await db.execute({
        sql: "INSERT OR IGNORE INTO goals (id, user_email, name, price, nama, harga, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        args: ["demo_goal_2", demoEmail, "Laptop Baru", 12000000, "Laptop Baru", 12000000, nowIso],
      });
    }

    const userRow: any = (
      await db.execute({
        sql: "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
        args: [demoEmail],
      })
    ).rows[0];

    const sessionToken = createSessionToken({ id: String(userRow?.id || demoId), email: demoEmail });
    setSessionCookie(req, res, sessionToken);

    return res.json({
      id: String(userRow?.id || demoId),
      name: String(userRow?.name || demoName),
      email: demoEmail,
      picture: String(userRow?.picture || demoPicture),
      dob: String(userRow?.dob || ""),
      birth_date: String(userRow?.dob || ""),
      last_birthday_year: userRow?.last_birthday_year ? Number(userRow.last_birthday_year) : null,
      monthly_reset_enabled: Boolean(Number(userRow?.monthly_reset_enabled || 0)),
      monthly_reset_day: Number(userRow?.monthly_reset_day || 1),
      cycle_start_date: String(userRow?.cycle_start_date || ""),
      cycle_reset_at: String(userRow?.cycle_reset_at || ""),
      last_reset_period: String(userRow?.last_reset_period || ""),
      authProvider: "demo",
      isDemo: true,
      sessionToken,
    });
  } catch (err: any) {
    console.error("Demo login error:", err);
    return res.status(500).json({ error: err?.message || "Gagal masuk ke akun demo" });
  }
});

app.get('/api/auth/google/callback', async (req, res) => {
  try {
    const db = getDb();
    const { code, access_token, error } = req.query;

    if (error) {
      throw new Error(`Google OAuth Callback returned error parameter: ${error}`);
    }

    let email = "";
    let name = "";
    let picture = "";

    // Jika ada code, lakukan pertukaran ke Google Token API
    if (code) {
      const clientId = process.env.VITE_GOOGLE_CLIENT_ID || "";
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.VITE_GOOGLE_CLIENT_SECRET || "";

      if (!clientId || !clientSecret) {
        throw new Error(`Environment Variable Google OAuth Client ID or Client Secret is missing! Client ID present: ${Boolean(clientId)}, Client Secret present: ${Boolean(clientSecret)}`);
      }

      const host = req.get('host') || req.headers.host;
      const protocol = req.headers['x-forwarded-proto'] || (req.protocol === 'https' ? 'https' : 'https');
      const redirectUri = `${protocol}://${host}/api/auth/google/callback`;

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: String(code),
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code'
        })
      });

      if (!tokenRes.ok) {
        const errText = await tokenRes.text();
        throw new Error(`Google Token Exchange Failed (Status ${tokenRes.status}): ${errText}`);
      }

      const tokenData = await tokenRes.json();
      const tokenToUse = tokenData.access_token;

      if (!tokenToUse) {
        throw new Error(`Google Token Exchange succeeded but no access_token found in response: ${JSON.stringify(tokenData)}`);
      }

      const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { 'Authorization': `Bearer ${tokenToUse}` }
      });

      if (!profileRes.ok) {
        const profileErrText = await profileRes.text();
        throw new Error(`Google UserInfo Request Failed (Status ${profileRes.status}): ${profileErrText}`);
      }

      const profileData = await profileRes.json();
      email = profileData.email || "";
      name = profileData.name || "Sobat Cuan";
      picture = profileData.picture || "";
    } else if (access_token) {
      const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { 'Authorization': `Bearer ${access_token}` }
      });

      if (!profileRes.ok) {
        const profileErrText = await profileRes.text();
        throw new Error(`Google UserInfo Request (access_token) Failed (Status ${profileRes.status}): ${profileErrText}`);
      }

      const profileData = await profileRes.json();
      email = profileData.email || "";
      name = profileData.name || "Sobat Cuan";
      picture = profileData.picture || "";
    }

    // Jika email berhasil diperoleh, gabungkan / tautkan akun di database
    if (email) {
      const cleanEmail = String(email).trim();
      const result = await db.execute({
        sql: "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
        args: [cleanEmail]
      });

      let dbUser: any = null;

      if (result.rows.length === 0) {
        const id = String(Date.now());
        const userPicture = picture || "";
        const userName = name || "Sobat Cuan";
        await db.execute({
          sql: "INSERT INTO users (id, name, email, picture, authProvider) VALUES (?, ?, ?, ?, 'google')",
          args: [id, userName, cleanEmail, userPicture]
        });
        dbUser = { id, name: userName, email: cleanEmail, picture: userPicture, authProvider: 'google' };
      } else {
        // MERGE / LINK ACCOUNT: Email already exists in users table!
        dbUser = result.rows[0];
        let needsUpdate = false;
        let newProvider = dbUser.authProvider || 'google';
        if (dbUser.authProvider === 'local') {
          newProvider = 'hybrid';
          needsUpdate = true;
        }

        let updatedName = dbUser.name;
        if (!updatedName || updatedName === "Sobat Cuan") {
          if (name && name !== "Sobat Cuan") {
            updatedName = name;
            needsUpdate = true;
          }
        }

        let updatedPic = dbUser.picture;
        if (!updatedPic || updatedPic.trim() === "") {
          if (picture && picture.trim() !== "") {
            updatedPic = picture;
            needsUpdate = true;
          }
        }

        if (needsUpdate) {
          await db.execute({
            sql: "UPDATE users SET name = ?, picture = ?, authProvider = ? WHERE LOWER(email) = LOWER(?)",
            args: [updatedName || "Sobat Cuan", updatedPic || "", newProvider, cleanEmail]
          });
          dbUser.name = updatedName || name || "Sobat Cuan";
          dbUser.picture = updatedPic || picture || "";
          dbUser.authProvider = newProvider;
        }
      }

      // Generate a signed session token
      const sessionToken = createSessionToken({ id: dbUser.id, email: cleanEmail });
      setSessionCookie(req, res, sessionToken);

      // Redirect to dashboard carrying the unified linked profile info
      const redirectUrl = `/dashboard?token=${encodeURIComponent(sessionToken)}&email=${encodeURIComponent(cleanEmail)}&oauth_email=${encodeURIComponent(cleanEmail)}&oauth_name=${encodeURIComponent(dbUser.name || name)}&oauth_picture=${encodeURIComponent(dbUser.picture || picture)}&id=${encodeURIComponent(dbUser.id)}`;
      return res.redirect(302, redirectUrl);
    }

    throw new Error("No authorization code or access token found in Google callback request parameters.");
  } catch (error: any) {
    console.error("CRITICAL AUTH ERROR:", error);
    return res.status(500).send(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Auth Error</title>
        </head>
        <body style="background-color: #0f172a; color: #f8fafc; font-family: monospace; padding: 40px; line-height: 1.6;">
          <div style="max-width: 800px; margin: 0 auto; background: #1e293b; padding: 30px; border-radius: 12px; border: 1px solid #ef4444; box-shadow: 0 10px 25px rgba(0,0,0,0.5);">
            <h1 style="color: #ef4444; margin-top: 0;">TERJADI KESALAHAN AUTENTIKASI</h1>
            <p>Backend gagal memproses login Google Anda. Detail:</p>
            <pre style="color: #f87171; background: #0f172a; padding: 16px; border-radius: 8px; white-space: pre-wrap; word-break: break-all;">${escapeHtmlServer(error?.message || "Kesalahan server")}</pre>
          </div>
        </body>
      </html>
    `);
  }
});

app.post("/api/google-login", async (req, res) => {
  try {
    const db = getDb();
    const { email, name, picture } = req.body;

    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }

    const cleanEmail = String(email).trim();
    const result = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
      args: [cleanEmail]
    });

    let user;
    if (result.rows.length === 0) {
      const id = String(Date.now());
      const userPicture = picture || "";
      const userName = name || "Sobat Cuan";
      await db.execute({
        sql: "INSERT INTO users (id, name, email, picture, authProvider) VALUES (?, ?, ?, ?, 'google')",
        args: [id, userName, cleanEmail, userPicture]
      });
      user = { id, name: userName, email: cleanEmail, picture: userPicture, authProvider: 'google' };
    } else {
      // MERGE / LINK ACCOUNT: Existing account found by email!
      user = result.rows[0];
      let needsUpdate = false;
      let newProvider = user.authProvider || 'google';
      if (user.authProvider === 'local') {
        newProvider = 'hybrid';
        needsUpdate = true;
      }

      // Preserve existing custom name unless empty
      let updatedName = user.name;
      if (!updatedName || updatedName === "Sobat Cuan") {
        if (name && name !== "Sobat Cuan") {
          updatedName = name;
          needsUpdate = true;
        }
      }

      // Preserve existing custom picture unless empty
      let updatedPic = user.picture;
      if (!updatedPic || updatedPic.trim() === "") {
        if (picture && picture.trim() !== "") {
          updatedPic = picture;
          needsUpdate = true;
        }
      }

      if (needsUpdate) {
        await db.execute({
          sql: "UPDATE users SET name = ?, picture = ?, authProvider = ? WHERE LOWER(email) = LOWER(?)",
          args: [updatedName || "Sobat Cuan", updatedPic || "", newProvider, cleanEmail]
        });
        user.name = updatedName || name || "Sobat Cuan";
        user.picture = updatedPic || picture || "";
        user.authProvider = newProvider;
      }
    }

    const sessionToken = createSessionToken({ id: user.id, email: String(user.email || cleanEmail) });
    setSessionCookie(req, res, sessionToken);

    res.json({ id: user.id, name: user.name, email: user.email, picture: user.picture, authProvider: user.authProvider, sessionToken });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET Profile API (Fetch profile by email or auth session)
app.get(["/api/users/profile", "/api/user-profile", "/api/me", "/api/auth/me"], async (req: any, res: any) => {
  try {
    const db = getDb();
    const email = req.query.email || req.query.user_email || req.headers["user-email"];

    if (!email) {
      return res.status(400).json({ error: "Email parameter is required" });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const clientLocalDate = req.query.clientLocalDate || req.query.today;
    
    // Automatically check and sync daily streak when user hits auth/me or profile on load
    const streakInfo = await syncUserStreakInDB(db, cleanEmail, false, String(clientLocalDate || ""));

    const result = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
      args: [cleanEmail]
    });

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    const user = result.rows[0];

    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      picture: user.picture,
      dob: user.dob || "",
      birth_date: user.dob || "",
      last_birthday_year: user.last_birthday_year ? Number(user.last_birthday_year) : null,
      monthly_reset_enabled: Boolean(Number(user.monthly_reset_enabled || 0)),
      monthly_reset_day: Number(user.monthly_reset_day || 1),
      cycle_start_date: user.cycle_start_date || "",
      cycle_reset_at: user.cycle_reset_at || "",
      last_reset_period: user.last_reset_period || "",
      authProvider: user.authProvider,
      current_streak: streakInfo.current_streak,
      streakCount: streakInfo.streakCount,
      last_active_date: streakInfo.last_active_date,
      lost_streak: streakInfo.lost_streak,
      restore_count: streakInfo.restore_count,
      last_restore_month: streakInfo.last_restore_month,
      streakActive: streakInfo.streakActive
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Update Profile API (Name, Avatar Picture, and DOB Persistence with UPSERT)
app.post(["/api/update-profile", "/api/users/profile"], async (req, res) => {
  try {
    const db = getDb();
    const { email, name, picture, avatarUrl, profile_picture, dob, birth_date } = req.body;
    const effectiveDob = dob !== undefined ? dob : birth_date;
    const profilePic = picture || avatarUrl || profile_picture || "";

    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }

    const cleanEmail = String(email).trim();
    const result = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
      args: [cleanEmail]
    });

    if (result.rows.length === 0) {
      // Upsert: Create user if not present yet
      const id = String(Date.now());
      const userName = (name !== undefined && name !== null && String(name).trim() !== "") ? String(name).trim() : (cleanEmail.split('@')[0] || "Sobat Cuan");
      const userPic = profilePic || "";
      const userDob = effectiveDob || "";
      await db.execute({
        sql: "INSERT INTO users (id, name, email, picture, dob, authProvider) VALUES (?, ?, ?, ?, ?, 'local')",
        args: [id, userName, cleanEmail, userPic, userDob]
      });
      const savedUser = { id, name: userName, email: cleanEmail, picture: userPic, dob: userDob, birth_date: userDob, authProvider: 'local' };
      const birthdayEmail = await sendBirthdayEmailOnce(savedUser, req);
      return res.json({
        success: true,
        user: savedUser,
        birthdayEmail,
      });
    }

    const existing = result.rows[0];
    const updatedName = (name !== undefined && name !== null && String(name).trim() !== "") ? String(name).trim() : existing.name;
    const updatedPic = (profilePic !== undefined && profilePic !== null && String(profilePic).trim() !== "") ? String(profilePic).trim() : existing.picture;
    const updatedDob = (effectiveDob !== undefined && effectiveDob !== null) ? String(effectiveDob).trim() : (existing.dob || "");

    await db.execute({
      sql: "UPDATE users SET name = ?, picture = ?, dob = ? WHERE LOWER(email) = LOWER(?)",
      args: [updatedName, updatedPic, updatedDob, cleanEmail]
    });

    const savedUser = {
      id: existing.id,
      name: updatedName,
      email: existing.email,
      picture: updatedPic,
      dob: updatedDob,
      birth_date: updatedDob,
      last_birthday_year: existing.last_birthday_year ? Number(existing.last_birthday_year) : null,
      authProvider: existing.authProvider
    };
    const birthdayEmail = await sendBirthdayEmailOnce(savedUser, req);

    res.json({
      success: true,
      user: savedUser,
      birthdayEmail,
    });
  } catch (err: any) {
    console.error("Error updating profile:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/change-password", async (req, res) => {
  try {
    const db = getDb();
    const { email, userId, oldPassword, newPassword } = req.body;

    // Email or userId, along with newPassword are required
    if ((!email && !userId) || !newPassword) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    let user = null;
    
    // Cari user berdasarkan email terlebih dahulu (atau LOWER(email))
    if (email) {
      const result = await db.execute({
        sql: "SELECT * FROM users WHERE email = ? OR LOWER(email) = LOWER(?)",
        args: [String(email).trim(), String(email).trim()]
      });
      if (result.rows.length > 0) {
        user = result.rows[0];
      }
    }

    // Fallback ke userId jika belum ditemukan
    if (!user && userId) {
      const result = await db.execute({
        sql: "SELECT * FROM users WHERE id = ?",
        args: [userId]
      });
      if (result.rows.length > 0) {
        user = result.rows[0];
      }
    }

    if (!user) {
      // Jika user TIDAK DITEMUKAN (kasus OAuth yang belum masuk DB):
      // Lakukan query INSERT INTO users untuk langsung mendaftarkan user tersebut
      if (email) {
        const id = userId || String(Date.now());
        const userName = email.split('@')[0] || "Sobat Cuan";
        await db.execute({
          sql: "INSERT INTO users (id, name, email, password, authProvider) VALUES (?, ?, ?, ?, 'google')",
          args: [id, userName, String(email).trim(), newPassword]
        });
        return res.status(200).json({ success: true, message: "Sandi berhasil disimpan" });
      } else {
        return res.status(404).json({ error: "User tidak ditemukan dan email tidak valid" });
      }
    }

    const isOldPasswordEmpty = !oldPassword || String(oldPassword).trim() === "";
    const isOAuthUser = !user.password || String(user.password).trim() === "" || user.authProvider === 'google';

    // Bypass Validasi Password Lama jika oldPassword kosong dan user adalah OAuth user
    if (isOldPasswordEmpty && isOAuthUser) {
      console.log(`Bypassing old password validation for OAuth user: ${user.email}`);
    } else {
      // Jika pengguna memiliki kata sandi lama di database, validasi tetap berjalan
      if (user.password && String(user.password).trim() !== "") {
        if (!oldPassword) {
          return res.status(400).json({ error: "Kata sandi lama wajib diisi!" });
        }
        if (user.password !== oldPassword) {
          return res.status(401).json({ error: "Kata sandi lama salah!" });
        }
      }
    }

    // Jalankan perintah UPDATE ke database Turso berdasarkan email
    await db.execute({
      sql: "UPDATE users SET password = ? WHERE email = ?",
      args: [newPassword, user.email]
    });

    res.status(200).json({ success: true, message: "Sandi berhasil disimpan" });
  } catch (err: any) {
    console.error("DEBUG: Error in change-password route:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/forgot-password", async (req, res) => {
  try {
    const db = getDb();
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: "Email wajib diisi" });
    }

    const result = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
      args: [email]
    });
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Email tidak ditemukan!" });
    }

    const user = result.rows[0];
    if (user.authProvider === 'google') {
      return res.status(400).json({ error: "Akun ini menggunakan Google Login. Anda tidak dapat mengatur ulang kata sandi." });
    }

    // Generate a secure random resetToken
    const resetToken = crypto.randomBytes(24).toString("hex");
    const resetTokenExpiry = Date.now() + 3600000; // 1 hour from now

    await db.execute({
      sql: "UPDATE users SET resetToken = ?, resetTokenExpiry = ? WHERE id = ?",
      args: [resetToken, resetTokenExpiry, user.id]
    });

    const reqOrigin = req.get('origin') || (req.headers.origin as string) || (req.get('referer') ? new URL(req.get('referer')!).origin : '');
    const reqProtocol = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const reqHost = (req.headers['x-forwarded-host'] as string) || req.get('host');
    const dynamicOrigin = reqOrigin || (reqHost ? `${reqProtocol}://${reqHost}` : '');
    const baseUrl = (dynamicOrigin || process.env.VITE_APP_URL || process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, "");
    const recoveryLink = `${baseUrl}/reset-password?token=${resetToken}`;

    console.log("=========================================");
    console.log(`PASSWORD RESET REQUESTED FOR: ${email}`);
    console.log(`Recovery link (Dynamic): ${recoveryLink}`);
    console.log("=========================================");

    const smtpEmail = process.env.VITE_SMTP_EMAIL || process.env.SMTP_EMAIL;
    const smtpPassword = process.env.VITE_SMTP_PASSWORD || process.env.SMTP_PASSWORD;

    if (!smtpEmail || !smtpPassword) {
      console.warn("SMTP email/password not configured in .env. Falling back to Console-only reset link.");
      return res.json({ 
        success: true, 
        message: "Instruksi pemulihan dikirim ke email Anda! (Mode Uji: Silakan periksa konsol server untuk tautan reset)",
        debugResetUrl: recoveryLink 
      });
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: smtpEmail,
        pass: smtpPassword,
      },
    });

    const mailOptions = {
      from: `"MOODUIT Support" <${smtpEmail}>`,
      to: email,
      subject: "Atur Ulang Kata Sandi MOODUIT Anda",
      html: `
        <div style="font-family: sans-serif; padding: 20px; color: #333;">
          <h2>Halo, ${user.name}!</h2>
          <p>Kami menerima permintaan untuk mengatur ulang kata sandi akun MOODUIT Anda.</p>
          <p>Silakan klik tombol di bawah ini untuk mengatur ulang kata sandi Anda. Tautan ini berlaku selama 1 jam.</p>
          <div style="margin: 24px 0;">
            <a href="${recoveryLink}" style="background-color: #0d9488; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Atur Ulang Kata Sandi</a>
          </div>
          <p>Atau salin dan tempel tautan berikut ke browser Anda:</p>
          <p style="word-break: break-all; color: #0d9488;">${recoveryLink}</p>
          <p>Jika Anda tidak merasa meminta pengaturan ulang kata sandi, abaikan email ini.</p>
          <br/>
          <hr style="border: none; border-top: 1px solid #eee;"/>
          <p style="font-size: 12px; color: #777;">Tim Layanan Keamanan MOODUIT AI Advisor</p>
        </div>
      `
    };

    try {
      await transporter.sendMail(mailOptions);
      res.json({ success: true, message: "Email instruksi pemulihan telah dikirim!" });
    } catch (mailErr: any) {
      console.error("Nodemailer failed to send email:", mailErr);
      res.json({ 
        success: true, 
        message: "Tautan reset berhasil dibuat di konsol server, tetapi pengiriman email gagal. (Periksa log server)",
        debugResetUrl: recoveryLink
      });
    }

  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/reset-password", async (req, res) => {
  try {
    const db = getDb();
    const { token, newPassword } = req.body;

    if (!token || !newPassword) {
      return res.status(400).json({ error: "Token dan kata sandi baru wajib diisi!" });
    }

    const result = await db.execute({
      sql: "SELECT * FROM users WHERE resetToken = ? AND resetTokenExpiry > ?",
      args: [token, Date.now()]
    });

    if (result.rows.length === 0) {
      return res.status(400).json({ error: "Token tidak valid atau sudah kedaluwarsa!" });
    }

    const user = result.rows[0];

    await db.execute({
      sql: "UPDATE users SET password = ?, resetToken = NULL, resetTokenExpiry = NULL WHERE id = ?",
      args: [newPassword, user.id]
    });

    res.json({ success: true, message: "Kata sandi Anda berhasil diperbarui! Silakan masuk kembali." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Helper to validate & fetch server-side GEMINI_API_KEY (supports both AI Studio runtime secrets and Vercel AIza keys)
function isValidGeminiApiKey(key?: string | null): boolean {
  if (!key || typeof key !== "string") return false;
  const trimmed = key.trim();
  if (trimmed.length < 10) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes("your_api_key") ||
    lower.includes("your_gemini") ||
    lower.includes("replace_me") ||
    lower.includes("placeholder") ||
    lower === "changeme" ||
    lower === "example"
  ) {
    return false;
  }
  return true;
}

function getGeminiApiKey(): string {
  if (typeof process !== "undefined" && process.env) {
    const candidates = [
      process.env.GEMINI_API_KEY,
      process.env.GOOGLE_API_KEY,
      process.env.VITE_GEMINI_API_KEY,
    ];
    for (const envKey of candidates) {
      if (isValidGeminiApiKey(envKey)) {
        return String(envKey).trim();
      }
    }
  }
  return "";
}

function isGeminiAuthError(err: any): boolean {
  const status = Number(err?.status || err?.statusCode || 0);
  const body = typeof err?.body === "string" ? err.body : "";
  const combined = `${err?.name || ""} ${err?.message || ""} ${body}`.toLowerCase();
  return (
    status === 401 ||
    status === 403 ||
    combined.includes("authenticationerror") ||
    combined.includes("unauthenticated") ||
    combined.includes("access_token_type_unsupported") ||
    combined.includes("api_key_invalid") ||
    combined.includes("api key not valid") ||
    combined.includes("permission_denied")
  );
}

function getGeminiAuthErrorMessage(language: "id" | "en"): string {
  return language === "en"
    ? "Gemini API key is invalid or not configured. Please check or update GEMINI_API_KEY in Settings > Secrets."
    : "API key Gemini tidak valid atau belum dikonfigurasi dengan benar. Silakan periksa atau perbarui GEMINI_API_KEY di panel Settings > Secrets.";
}

let aiInstance: GoogleGenAI | null = null;
let cachedApiKey: string = "";

function getAiClient(_customKey?: string): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY belum dikonfigurasi");
  }
  if (aiInstance && cachedApiKey === apiKey) {
    return aiInstance;
  }
  cachedApiKey = apiKey;
  aiInstance = new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
  return aiInstance;
}

// API Scan Receipt
app.post("/api/scan-receipt", async (req, res) => {
  try {
    const { image, mimeType, user_email } = req.body;

    if (!image || !mimeType) {
      return res.status(400).json({ error: "Missing image or mimeType" });
    }

    const apiKey = getGeminiApiKey();

    if (!apiKey) {
      return res.status(400).json({ error: 'GEMINI_API_KEY (berawalan AIza...) belum dikonfigurasi di Settings > Secrets.' });
    }

    // Sanitize Base64 image data
    const cleanBase64 = image.replace(/^data:image\/[a-zA-Z]+;base64,/, "");

    const prompt = `Anda adalah asisten AI akuntan global profesional. Tugas Anda adalah mengekstrak data dari gambar struk belanja atau screenshot mutasi/transfer bank/e-wallet dari negara mana pun, dalam bahasa dan mata uang apa pun.
Berikan HANYA output berupa JSON valid tanpa tambahan teks apa pun, tanpa markdown.

Format JSON yang diwajibkan:
{
  "merchantName": "Nama toko/restoran yang tertera",
  "totalAmount": Angka total akhir yang harus dibayar (tipe data number. Konversi format koma/titik menjadi angka standar, contoh: 50000 atau 15.5),
  "date": "Tanggal transaksi dalam format YYYY-MM-DD",
  "category": "Pilih salah satu yang paling relevan: Kebutuhan Pokok / Makan & Minum / Transportasi / Hiburan / Kesehatan / Pendidikan / Tagihan / Belanja / Lainnya",
  "cashPaid": Angka uang yang dibayarkan pelanggan (jika tidak ada, samakan dengan totalAmount),
  "paymentSource": "Nama bank/e-wallet/metode pembayaran jika tertera pada struk atau screenshot (contoh: BCA, Mandiri, BRI, BNI, BSI, GoPay, OVO, DANA, ShopeePay, QRIS, Tunai, atau string kosong jika tidak terlihat)",
  "items": [
    { "namaItem": "Nama barang/pesanan sesuai bahasa aslinya", "harga": Angka harga barang tersebut (tipe data number) }
  ]
}

ATURAN KETAT:
1. Abaikan informasi non-barang seperti "No. order", "Kasir", "Dine in", "Kembali", "Change", "Tax", "VAT", "Tip", atau "Terima Kasih".
2. Jangan masukkan pajak (Tax/VAT) atau Tip sebagai item barang tersendiri.
3. Pastikan 'totalAmount' adalah angka final (Total) yang ditagihkan/harus dibayar.
4. Deteksi metode pembayaran atau nama bank/e-wallet pengirim di 'paymentSource' jika terlihat jelas.
5. Jika struk berbahasa asing, JANGAN terjemahkan nama barang atau nama toko, tetapi WAJIB pilih 'category' ke dalam salah satu kategori bahasa Indonesia di atas.`;

    const ai = getAiClient();
    const scanParams = {
      input: [
        {
          type: "image" as const,
          mime_type: mimeType,
          data: cleanBase64,
        },
        {
          type: "text" as const,
          text: prompt,
        },
      ],
      response_format: {
        type: "text" as const,
        mime_type: "application/json",
      },
      store: false,
    };
    let interaction: any;
    try {
      interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        ...scanParams,
      });
    } catch (primaryErr: any) {
      const msg = String(primaryErr?.message || "").toLowerCase();
      if (msg.includes("503") || msg.includes("overloaded") || msg.includes("unavailable") || msg.includes("429") || msg.includes("high demand")) {
        interaction = await ai.interactions.create({
          model: "gemini-2.5-flash",
          ...scanParams,
        });
      } else {
        throw primaryErr;
      }
    }

    const rawResponse = interaction?.output_text || "";
    if (!rawResponse) {
      throw new Error("Gagal mendapatkan respons dari model AI");
    }

    const cleanJson = rawResponse.replace(/```json/g, '').replace(/```/g, '').trim();
    const jsonMatch = cleanJson.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("Format respons AI tidak valid");
    }
    const result = JSON.parse(jsonMatch[0]);

    if (!result.category) result.category = "Lainnya";
    if (typeof result.totalAmount !== "number") result.totalAmount = Number(result.totalAmount) || 0;
    if (!result.cashPaid) result.cashPaid = result.totalAmount;
    if (!result.date) {
      const localParts = getDatePartsInTimeZone(new Date(), process.env.BIRTHDAY_TIMEZONE || "Asia/Makassar");
      result.date = `${localParts.year}-${localParts.month}-${localParts.day}`;
    }
    if (!result.icon) {
      const categoryIcons: Record<string, string> = {
        "Kebutuhan Pokok": "🛒", "Transportasi": "🚗", "Hiburan": "🎬", 
        "Makan & Minum": "🍜", "Kesehatan": "💊", "Pendidikan": "📚", 
        "Tagihan": "📄", "Belanja": "👕", "Lainnya": "📦"
      };
      result.icon = categoryIcons[result.category] || "🧾";
    }
    if (!Array.isArray(result.items)) {
      result.items = [];
    }

    let matchedWalletId: string | null = null;
    let matchedWalletName: string | null = null;
    const scanEmail = String(user_email || req.headers["user-email"] || "").trim();
    if (scanEmail && result.paymentSource) {
      try {
        const db = getDb();
        const { wallets } = await getUserWalletsAndPockets(db, scanEmail);
        const matched = matchWalletServerSide(result.paymentSource, wallets);
        if (matched) {
          matchedWalletId = matched.id;
          matchedWalletName = matched.name;
        }
      } catch (e) {
        // Ignore non-fatal wallet lookup errors
      }
    }

    return res.status(200).json({
      isFallback: false,
      ...result,
      paymentSource: String(result.paymentSource || "").trim(),
      matchedWalletId,
      matchedWalletName
    });
  } catch (error: any) {
    if (isGeminiAuthError(error)) {
      const statusCode = Number(error?.status) === 403 ? 403 : 401;
      console.warn(`[Scanner /api/scan-receipt Auth Warning]: HTTP ${statusCode} — invalid or unsupported GEMINI_API_KEY.`);
      return res.status(statusCode).json({
        error: getGeminiAuthErrorMessage("id"),
      });
    }
    console.warn("Warning processing receipt with Gemini:", error?.message || error);
    return res.status(500).json({ 
      error: 'Gagal menganalisis struk', 
      details: error.message 
    });
  }
});

// Shared Mooduit AI Helpers & Monthly Cycle Helpers
const MOODUIT_EXPENSE_CATEGORIES = [
  "Kebutuhan Pokok",
  "Transportasi",
  "Hiburan",
  "Makan & Minum",
  "Kesehatan",
  "Pendidikan",
  "Tagihan",
  "Belanja",
  "Lainnya",
] as const;

const MOODUIT_INCOME_CATEGORIES = [
  "Gaji & Upah",
  "Bonus & THR",
  "Hasil Usaha",
  "Investasi",
  "Pemberian",
  "Lainnya",
] as const;

const MOODUIT_CATEGORY_ICONS: Record<string, string> = {
  "Kebutuhan Pokok": "🛒",
  "Transportasi": "🚗",
  "Hiburan": "🎬",
  "Makan & Minum": "☕",
  "Kesehatan": "🏥",
  "Pendidikan": "🎓",
  "Tagihan": "💡",
  "Belanja": "🛍️",
  "Lainnya": "🧾",
  "Gaji & Upah": "💼",
  "Bonus & THR": "🎁",
  "Hasil Usaha": "📈",
  "Investasi": "🪙",
  "Pemberian": "🤝",
};

function getServerLocalDateString(): string {
  const p = getDatePartsInTimeZone(new Date(), process.env.BIRTHDAY_TIMEZONE || "Asia/Makassar");
  return `${p.year}-${p.month}-${p.day}`;
}

function getSafeClientLocalDate(raw?: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(String(raw).trim())) {
    return String(raw).trim();
  }
  return getServerLocalDateString();
}

function parseFlexibleNominal(rawVal: unknown): number {
  if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
    return Math.max(0, Math.round(rawVal));
  }
  const str = String(rawVal || "").trim().toLowerCase();
  if (!str) return 0;
  const jtMatch = str.match(/(\d+(?:[.,]\d+)?)\s*(?:jt|juta)/i);
  if (jtMatch) {
    return Math.max(0, Math.round(parseFloat(jtMatch[1].replace(",", ".")) * 1_000_000));
  }
  const rbMatch = str.match(/(\d+(?:[.,]\d+)?)\s*(?:rb|k|ribu)/i);
  if (rbMatch) {
    return Math.max(0, Math.round(parseFloat(rbMatch[1].replace(",", ".")) * 1_000));
  }
  const digits = str.replace(/[^\d]/g, "");
  return digits ? Math.max(0, parseInt(digits, 10) || 0) : 0;
}

function normalizeMooduitCategory(rawCategory: unknown, jenis: "pengeluaran" | "pemasukan", catatan = ""): string {
  const candidate = String(rawCategory || "").trim();
  const combined = `${candidate} ${catatan}`.toLowerCase();
  const allowed = jenis === "pemasukan" ? [...MOODUIT_INCOME_CATEGORIES] : [...MOODUIT_EXPENSE_CATEGORIES];

  const exact = allowed.find((c) => c.toLowerCase() === candidate.toLowerCase());
  if (exact) return exact;

  if (jenis === "pemasukan") {
    if (combined.includes("gaji") || combined.includes("upah") || combined.includes("salary")) return "Gaji & Upah";
    if (combined.includes("bonus") || combined.includes("thr") || combined.includes("insentif")) return "Bonus & THR";
    if (combined.includes("usaha") || combined.includes("jualan") || combined.includes("bisnis") || combined.includes("omzet") || combined.includes("freelance")) return "Hasil Usaha";
    if (combined.includes("invest") || combined.includes("saham") || combined.includes("dividen") || combined.includes("reksa") || combined.includes("bunga")) return "Investasi";
    if (combined.includes("beri") || combined.includes("hadiah") || combined.includes("kiriman") || combined.includes("uang saku") || combined.includes("orang tua")) return "Pemberian";
    return "Lainnya";
  }

  if (combined.includes("pokok") || combined.includes("sembako") || combined.includes("beras") || combined.includes("sayur") || combined.includes("pasar") || combined.includes("indomaret") || combined.includes("alfamart")) return "Kebutuhan Pokok";
  if (combined.includes("transport") || combined.includes("bensin") || combined.includes("pertalite") || combined.includes("pertamax") || combined.includes("gojek") || combined.includes("grab") || combined.includes("ojek") || combined.includes("parkir") || combined.includes("tol") || combined.includes("kereta") || combined.includes("tiket")) return "Transportasi";
  if (combined.includes("hibur") || combined.includes("nonton") || combined.includes("bioskop") || combined.includes("film") || combined.includes("game") || combined.includes("konser") || combined.includes("netflix") || combined.includes("spotify")) return "Hiburan";
  if (combined.includes("makan") || combined.includes("minum") || combined.includes("kopi") || combined.includes("kafe") || combined.includes("cafe") || combined.includes("jajan") || combined.includes("resto") || combined.includes("warung") || combined.includes("bakso") || combined.includes("mie") || combined.includes("nasi") || combined.includes("snack")) return "Makan & Minum";
  if (combined.includes("sehat") || combined.includes("obat") || combined.includes("dokter") || combined.includes("apotek") || combined.includes("klinik") || combined.includes("rumah sakit") || combined.includes("vitamin")) return "Kesehatan";
  if (combined.includes("didik") || combined.includes("buku") || combined.includes("kursus") || combined.includes("kuliah") || combined.includes("sekolah") || combined.includes("spp") || combined.includes("seminar")) return "Pendidikan";
  if (combined.includes("tagih") || combined.includes("listrik") || combined.includes("pln") || combined.includes("pdam") || combined.includes("air") || combined.includes("internet") || combined.includes("wifi") || combined.includes("pulsa") || combined.includes("paket data") || combined.includes("kos") || combined.includes("sewa") || combined.includes("cicil")) return "Tagihan";
  if (combined.includes("belanja") || combined.includes("baju") || combined.includes("sepatu") || combined.includes("shopee") || combined.includes("tokopedia") || combined.includes("lazada") || combined.includes("skincare") || combined.includes("fashion") || combined.includes("gadget")) return "Belanja";
  return "Lainnya";
}

function mapDbRowToFrontendTx(row: any) {
  const jenis = row.type === "income" ? "pemasukan" : "pengeluaran";
  const kategori = String(row.category || "Lainnya");
  return {
    id: String(row.id),
    nominal: Number(row.amount) || 0,
    jenis,
    kategori,
    catatan: String(row.description || ""),
    tanggal: row.created_at ? String(row.created_at).split("T")[0] : getServerLocalDateString(),
    recorded_at: row.recorded_at ? String(row.recorded_at) : "",
    icon: MOODUIT_CATEGORY_ICONS[kategori] || "🧾",
    wallet_id: row.wallet_id ? String(row.wallet_id) : null,
  };
}

function computeCycleWindow(localDateStr: string, resetDayInput: number) {
  const safeDate = getSafeClientLocalDate(localDateStr);
  const resetDay = Math.min(28, Math.max(1, Math.round(Number(resetDayInput) || 1)));
  const [y, m, d] = safeDate.split("-").map(Number);
  const pad2 = (n: number) => String(n).padStart(2, "0");

  if (d >= resetDay) {
    return {
      resetDay,
      cycleStartDate: `${y}-${pad2(m)}-${pad2(resetDay)}`,
      cyclePeriod: `${y}-${pad2(m)}`,
    };
  }
  const prevMonth = m === 1 ? 12 : m - 1;
  const prevYear = m === 1 ? y - 1 : y;
  return {
    resetDay,
    cycleStartDate: `${prevYear}-${pad2(prevMonth)}-${pad2(resetDay)}`,
    cyclePeriod: `${prevYear}-${pad2(prevMonth)}`,
  };
}

function filterDbTransactionsByActiveCycle(rows: any[], settings: { monthly_reset_enabled: boolean; cycle_start_date: string; cycle_reset_at: string }) {
  if (!settings.monthly_reset_enabled || !settings.cycle_start_date) {
    return rows;
  }
  const startDate = settings.cycle_start_date;
  const resetAt = settings.cycle_reset_at || "";
  return rows.filter((row: any) => {
    const txDate = String(row.created_at || "").split("T")[0];
    if (!txDate) return false;
    if (txDate > startDate) return true;
    if (txDate < startDate) return false;
    if (!resetAt) return true;
    const recAt = String(row.recorded_at || "");
    if (!recAt) return false;
    return recAt >= resetAt;
  });
}

async function evaluateUserMonthlyReset(db: any, email: string, clientLocalDate?: string) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const todayStr = getSafeClientLocalDate(clientLocalDate);
  if (!cleanEmail) {
    return {
      monthly_reset_enabled: false,
      monthly_reset_day: 1,
      cycle_start_date: "",
      cycle_reset_at: "",
      last_reset_period: "",
      autoResetTriggered: false,
    };
  }

  const userRes = await db.execute({
    sql: "SELECT monthly_reset_enabled, monthly_reset_day, cycle_start_date, cycle_reset_at, last_reset_period FROM users WHERE LOWER(email) = ?",
    args: [cleanEmail],
  });

  if (userRes.rows.length === 0) {
    return {
      monthly_reset_enabled: false,
      monthly_reset_day: 1,
      cycle_start_date: "",
      cycle_reset_at: "",
      last_reset_period: "",
      autoResetTriggered: false,
    };
  }

  const row = userRes.rows[0];
  const enabled = Boolean(Number(row.monthly_reset_enabled || 0));
  const resetDay = Math.min(28, Math.max(1, Number(row.monthly_reset_day || 1)));
  let cycleStartDate = String(row.cycle_start_date || "");
  let cycleResetAt = String(row.cycle_reset_at || "");
  let lastResetPeriod = String(row.last_reset_period || "");
  let autoResetTriggered = false;

  if (enabled) {
    const win = computeCycleWindow(todayStr, resetDay);
    if (!lastResetPeriod || !cycleStartDate) {
      cycleStartDate = win.cycleStartDate;
      cycleResetAt = "";
      lastResetPeriod = win.cyclePeriod;
      await db.execute({
        sql: "UPDATE users SET cycle_start_date = ?, cycle_reset_at = ?, last_reset_period = ? WHERE LOWER(email) = ?",
        args: [cycleStartDate, cycleResetAt, lastResetPeriod, cleanEmail],
      });
    } else if (lastResetPeriod < win.cyclePeriod && todayStr >= win.cycleStartDate) {
      cycleStartDate = win.cycleStartDate;
      cycleResetAt = "";
      lastResetPeriod = win.cyclePeriod;
      autoResetTriggered = true;
      await db.execute({
        sql: "UPDATE users SET cycle_start_date = ?, cycle_reset_at = ?, last_reset_period = ? WHERE LOWER(email) = ?",
        args: [cycleStartDate, cycleResetAt, lastResetPeriod, cleanEmail],
      });
    }
  }

  return {
    monthly_reset_enabled: enabled,
    monthly_reset_day: resetDay,
    cycle_start_date: cycleStartDate,
    cycle_reset_at: cycleResetAt,
    last_reset_period: lastResetPeriod,
    autoResetTriggered,
  };
}

// Hybrid Vercel & Express endpoint: POST /api/gemini
app.post("/api/gemini", (req, res) => geminiHandler(req, res));

// Shared helper: determine if an AI tool call mutates user data (requires explicit Approval Gate)
function isAiMutationToolCall(callName: string, rawArgs: any): boolean {
  let args: any = {};
  try {
    args = typeof rawArgs === "string" ? JSON.parse(rawArgs) : (rawArgs || {});
  } catch {
    args = {};
  }
  const act = String(args.action || "").toLowerCase();
  if (callName === "manage_transactions") {
    return ["add", "edit", "delete", "delete_all"].includes(act);
  }
  if (callName === "manage_wallets") {
    return ["create", "edit", "delete", "reset_balance", "delete_all"].includes(act);
  }
  if (callName === "manage_pockets") {
    return ["create", "edit", "delete", "reset_balance", "allocate", "withdraw", "delete_all"].includes(act);
  }
  if (callName === "manage_debts") {
    return ["tambah_utang", "cicil_utang", "hapus_utang"].includes(act);
  }
  if (callName === "manage_targets_budget") {
    return [
      "add_target",
      "edit_target",
      "installment_target",
      "delete_target",
      "delete_all_targets",
      "update_budget",
      "reset_budget",
    ].includes(act);
  }
  if (callName === "transfer_funds") return true;
  if (callName === "reset_all_finances") return true;
  return false;
}

function fmtRpServer(amount: any): string {
  const n = Math.round(Number(amount) || 0);
  return `Rp ${n.toLocaleString("id-ID")}`;
}

// Shared helper: build human-readable Approval Gate card metadata for any mutation tool call
function describeAiMutationToolCall(
  callName: string,
  rawArgs: any,
  language: "id" | "en",
): {
  title: string;
  description: string;
  details: Array<{ label: string; value: string }>;
  isDestructive: boolean;
} {
  let args: any = {};
  try {
    args = typeof rawArgs === "string" ? JSON.parse(rawArgs) : (rawArgs || {});
  } catch {
    args = {};
  }
  const isEn = language === "en";
  const act = String(args.action || "").toLowerCase();
  const details: Array<{ label: string; value: string }> = [];

  if (callName === "manage_transactions") {
    if (act === "add") {
      const jenis = args.jenis === "pemasukan" ? (isEn ? "Income" : "Pemasukan") : (isEn ? "Expense" : "Pengeluaran");
      const nom = parseFlexibleNominal(args.nominal);
      if (args.catatan) details.push({ label: isEn ? "Note" : "Catatan", value: String(args.catatan) });
      details.push({ label: isEn ? "Type" : "Jenis", value: jenis });
      details.push({ label: isEn ? "Amount" : "Nominal", value: fmtRpServer(nom) });
      if (args.kategori) details.push({ label: isEn ? "Category" : "Kategori", value: String(args.kategori) });
      if (args.wallet) details.push({ label: isEn ? "Wallet" : "Dompet", value: String(args.wallet) });
      if (args.tanggal) details.push({ label: isEn ? "Date" : "Tanggal", value: String(args.tanggal) });
      return {
        title: isEn ? "Record New Transaction" : "Catat Transaksi Baru",
        description: isEn
          ? `${jenis} of ${fmtRpServer(nom)}${args.catatan ? ` for "${args.catatan}"` : ""}.`
          : `${jenis} sebesar ${fmtRpServer(nom)}${args.catatan ? ` untuk "${args.catatan}"` : ""}.`,
        details,
        isDestructive: false,
      };
    }
    if (act === "edit") {
      if (args.id) details.push({ label: "ID", value: String(args.id) });
      if (args.nominal !== undefined) details.push({ label: isEn ? "New Amount" : "Nominal Baru", value: fmtRpServer(parseFlexibleNominal(args.nominal)) });
      if (args.catatan) details.push({ label: isEn ? "Note" : "Catatan", value: String(args.catatan) });
      if (args.kategori) details.push({ label: isEn ? "Category" : "Kategori", value: String(args.kategori) });
      if (args.wallet) details.push({ label: isEn ? "Wallet" : "Dompet", value: String(args.wallet) });
      return {
        title: isEn ? "Edit Transaction" : "Ubah Transaksi",
        description: isEn ? "Update the selected transaction details." : "Memperbarui rincian transaksi terpilih.",
        details,
        isDestructive: false,
      };
    }
    if (act === "delete") {
      if (args.id) details.push({ label: "ID", value: String(args.id) });
      if (args.catatan) details.push({ label: isEn ? "Note" : "Catatan", value: String(args.catatan) });
      return {
        title: isEn ? "Delete Transaction" : "Hapus Transaksi",
        description: isEn ? "This transaction will be permanently deleted (Undo available)." : "Transaksi ini akan dihapus permanen (tersedia Undo 1 klik).",
        details,
        isDestructive: true,
      };
    }
    if (act === "delete_all") {
      return {
        title: isEn ? "Delete All Transactions" : "Hapus Semua Transaksi",
        description: isEn ? "All transaction records will be removed (1-step Undo snapshot saved)." : "Seluruh riwayat transaksi akan dihapus (snapshot Undo 1 klik disiapkan).",
        details: [{ label: isEn ? "Scope" : "Cakupan", value: isEn ? "All transactions" : "Semua transaksi" }],
        isDestructive: true,
      };
    }
  }

  if (callName === "manage_wallets") {
    if (act === "create") {
      const bal = parseFlexibleNominal(args.initial_balance ?? 0);
      details.push({ label: isEn ? "Wallet Name" : "Nama Dompet", value: String(args.name || "-") });
      details.push({ label: isEn ? "Initial Balance" : "Saldo Awal", value: fmtRpServer(bal) });
      return {
        title: isEn ? "Create Active Wallet" : "Buat Dompet Aktif",
        description: isEn ? `Create wallet "${args.name}" with balance ${fmtRpServer(bal)}.` : `Membuat dompet "${args.name}" dengan saldo awal ${fmtRpServer(bal)}.`,
        details,
        isDestructive: false,
      };
    }
    if (act === "edit") {
      details.push({ label: isEn ? "Wallet" : "Dompet", value: String(args.id || args.name || "-") });
      if (args.name) details.push({ label: isEn ? "New Name" : "Nama Baru", value: String(args.name) });
      if (args.initial_balance !== undefined) details.push({ label: isEn ? "Initial Balance" : "Saldo Awal", value: fmtRpServer(parseFlexibleNominal(args.initial_balance)) });
      return {
        title: isEn ? "Update Active Wallet" : "Ubah Dompet Aktif",
        description: isEn ? "Modify active wallet details." : "Memperbarui rincian Dompet Aktif.",
        details,
        isDestructive: false,
      };
    }
    if (act === "reset_balance") {
      details.push({ label: isEn ? "Target" : "Target", value: args.reset_all ? (isEn ? "All Wallets" : "Semua Dompet") : String(args.name || args.id || "-") });
      details.push({ label: isEn ? "New Balance" : "Saldo Baru", value: "Rp 0" });
      return {
        title: isEn ? "Reset Wallet Balance" : "Reset Saldo Dompet",
        description: isEn ? "Set wallet balance back to Rp 0." : "Mengatur saldo dompet kembali menjadi Rp 0.",
        details,
        isDestructive: true,
      };
    }
    if (act === "delete") {
      details.push({ label: isEn ? "Wallet" : "Dompet", value: String(args.name || args.id || "-") });
      return {
        title: isEn ? "Delete Active Wallet" : "Hapus Dompet Aktif",
        description: isEn ? "Remove the selected Active Wallet." : "Menghapus Dompet Aktif terpilih.",
        details,
        isDestructive: true,
      };
    }
    if (act === "delete_all") {
      return {
        title: isEn ? "Delete All Active Wallets" : "Hapus Semua Dompet Aktif",
        description: isEn ? "Remove all Active Wallets and transfer history (Undo saved)." : "Menghapus seluruh Dompet Aktif dan riwayat transfer (tersedia Undo).",
        details: [{ label: isEn ? "Scope" : "Cakupan", value: isEn ? "All wallets" : "Semua dompet aktif" }],
        isDestructive: true,
      };
    }
  }

  if (callName === "manage_pockets") {
    if (act === "create") {
      details.push({ label: isEn ? "Pocket Name" : "Nama Kantong", value: String(args.pocket_name || "-") });
      return {
        title: isEn ? "Create Future Pocket" : "Buat Kantong Masa Depan",
        description: isEn ? `Create pocket "${args.pocket_name}".` : `Membuat kantong "${args.pocket_name}".`,
        details,
        isDestructive: false,
      };
    }
    if (act === "edit") {
      details.push({ label: isEn ? "Pocket" : "Kantong", value: String(args.pocket_name || args.id || "-") });
      if (args.new_name) details.push({ label: isEn ? "New Name" : "Nama Baru", value: String(args.new_name) });
      return {
        title: isEn ? "Update Future Pocket" : "Ubah Kantong Masa Depan",
        description: isEn ? "Update selected Future Pocket details." : "Memperbarui rincian Kantong Masa Depan.",
        details,
        isDestructive: false,
      };
    }
    if (act === "allocate" || act === "withdraw") {
      const nom = parseFlexibleNominal(args.nominal);
      details.push({ label: isEn ? "Pocket" : "Kantong", value: String(args.pocket_name || args.id || "-") });
      if (args.wallet) details.push({ label: isEn ? "Wallet" : "Dompet", value: String(args.wallet) });
      details.push({ label: isEn ? "Amount" : "Nominal", value: fmtRpServer(nom) });
      return {
        title: act === "allocate" ? (isEn ? "Top Up Pocket" : "Isi Kantong Masa Depan") : (isEn ? "Withdraw Pocket" : "Tarik dari Kantong"),
        description: `${act === "allocate" ? (isEn ? "Allocate" : "Alokasi") : (isEn ? "Withdraw" : "Tarik")} ${fmtRpServer(nom)} (${args.pocket_name || "-"}).`,
        details,
        isDestructive: false,
      };
    }
    if (act === "reset_balance") {
      details.push({ label: isEn ? "Target" : "Target", value: args.reset_all ? (isEn ? "All Pockets" : "Semua Kantong") : String(args.pocket_name || args.id || "-") });
      details.push({ label: isEn ? "New Balance" : "Saldo Baru", value: "Rp 0" });
      return {
        title: isEn ? "Reset Pocket Balance" : "Reset Saldo Kantong",
        description: isEn ? "Set pocket balance back to Rp 0." : "Mengatur saldo kantong kembali menjadi Rp 0.",
        details,
        isDestructive: true,
      };
    }
    if (act === "delete") {
      details.push({ label: isEn ? "Pocket" : "Kantong", value: String(args.pocket_name || args.id || "-") });
      return {
        title: isEn ? "Delete Future Pocket" : "Hapus Kantong Masa Depan",
        description: isEn ? "Remove the selected Future Pocket." : "Menghapus Kantong Masa Depan terpilih.",
        details,
        isDestructive: true,
      };
    }
    if (act === "delete_all") {
      return {
        title: isEn ? "Delete All Future Pockets" : "Hapus Semua Kantong Masa Depan",
        description: isEn ? "Remove all Future Pockets (Undo saved)." : "Menghapus seluruh Kantong Masa Depan (tersedia Undo).",
        details: [{ label: isEn ? "Scope" : "Cakupan", value: isEn ? "All pockets" : "Semua kantong masa depan" }],
        isDestructive: true,
      };
    }
  }

  if (callName === "manage_debts") {
    const nom = parseFlexibleNominal(args.nominal);
    if (act === "tambah_utang") {
      details.push({ label: isEn ? "Name" : "Nama", value: String(args.name || "-") });
      details.push({ label: isEn ? "Amount" : "Nominal", value: fmtRpServer(nom) });
      if (args.due_date) details.push({ label: isEn ? "Due Date" : "Jatuh Tempo", value: String(args.due_date) });
      return {
        title: isEn ? "Add Debt Record" : "Catat Utang Baru",
        description: isEn ? `Record debt "${args.name}" of ${fmtRpServer(nom)}.` : `Mencatat utang "${args.name}" sebesar ${fmtRpServer(nom)}.`,
        details,
        isDestructive: false,
      };
    }
    if (act === "cicil_utang") {
      details.push({ label: isEn ? "Debt" : "Utang", value: String(args.name || args.id || "-") });
      details.push({ label: isEn ? "Payment" : "Cicilan", value: fmtRpServer(nom) });
      if (args.wallet) details.push({ label: isEn ? "Wallet" : "Dompet", value: String(args.wallet) });
      return {
        title: isEn ? "Pay Debt Installment" : "Cicil Utang",
        description: isEn ? `Pay ${fmtRpServer(nom)} towards "${args.name || args.id}".` : `Membayar cicilan ${fmtRpServer(nom)} untuk "${args.name || args.id}".`,
        details,
        isDestructive: false,
      };
    }
    if (act === "hapus_utang") {
      details.push({ label: isEn ? "Debt" : "Utang", value: String(args.name || args.id || "-") });
      return {
        title: isEn ? "Delete Debt Record" : "Hapus Catatan Utang",
        description: isEn ? "Remove the selected debt record." : "Menghapus catatan utang terpilih.",
        details,
        isDestructive: true,
      };
    }
  }

  if (callName === "manage_targets_budget") {
    if (act === "add_target" || act === "edit_target") {
      details.push({ label: isEn ? "Target" : "Target", value: String(args.new_name || args.target_name || "-") });
      if (args.price !== undefined) details.push({ label: isEn ? "Price" : "Harga", value: fmtRpServer(parseFlexibleNominal(args.price)) });
      return {
        title: act === "add_target" ? (isEn ? "Add Dream Target" : "Tambah Target Impian") : (isEn ? "Edit Dream Target" : "Ubah Target Impian"),
        description: isEn ? "Save Dream Target change." : "Menyimpan perubahan Target Impian.",
        details,
        isDestructive: false,
      };
    }
    if (act === "installment_target") {
      const nom = parseFlexibleNominal(args.nominal);
      details.push({ label: isEn ? "Target" : "Target", value: String(args.target_name || "-") });
      details.push({ label: isEn ? "Amount" : "Nominal", value: fmtRpServer(nom) });
      if (args.wallet) details.push({ label: isEn ? "Wallet" : "Dompet", value: String(args.wallet) });
      return {
        title: isEn ? "Dream Target Installment" : "Cicil Target Impian",
        description: isEn ? `Save ${fmtRpServer(nom)} towards "${args.target_name}".` : `Mencatat cicilan ${fmtRpServer(nom)} untuk "${args.target_name}".`,
        details,
        isDestructive: false,
      };
    }
    if (act === "delete_target" || act === "delete_all_targets") {
      return {
        title: act === "delete_all_targets" ? (isEn ? "Delete All Dream Targets" : "Hapus Semua Target Impian") : (isEn ? "Delete Dream Target" : "Hapus Target Impian"),
        description: isEn ? "Remove selected Dream Target(s)." : "Menghapus Target Impian terpilih.",
        details: act === "delete_all_targets"
          ? [{ label: isEn ? "Scope" : "Cakupan", value: isEn ? "All targets" : "Semua target impian" }]
          : [{ label: isEn ? "Target" : "Target", value: String(args.target_name || args.id || "-") }],
        isDestructive: true,
      };
    }
    if (act === "update_budget") {
      const inc = parseFlexibleNominal(args.total_income ?? 0);
      details.push({ label: isEn ? "Income Base" : "Acuan Pemasukan", value: fmtRpServer(inc) });
      return {
        title: isEn ? "Update Smart Budget" : "Perbarui Smart Budget",
        description: isEn ? `Set Smart Budget base income to ${fmtRpServer(inc)}.` : `Mengatur acuan Smart Budget menjadi ${fmtRpServer(inc)}.`,
        details,
        isDestructive: false,
      };
    }
    if (act === "reset_budget") {
      return {
        title: isEn ? "Reset Smart Budget" : "Reset Smart Budget",
        description: isEn ? "Reset Smart Budget and Custom Plan to 0." : "Mereset pengaturan Smart Budget & Custom Plan ke Rp 0.",
        details: [{ label: isEn ? "Scope" : "Cakupan", value: "Smart Budget & Custom Plan" }],
        isDestructive: true,
      };
    }
  }

  if (callName === "transfer_funds") {
    const nom = parseFlexibleNominal(args.nominal);
    const fee = Math.max(0, parseFlexibleNominal(args.admin_fee || 0));
    details.push({ label: isEn ? "From" : "Dari", value: String(args.from_account || "-") });
    details.push({ label: isEn ? "To" : "Ke", value: String(args.to_account || "-") });
    details.push({ label: isEn ? "Amount" : "Nominal", value: fmtRpServer(nom) });
    if (fee > 0) details.push({ label: isEn ? "Admin Fee" : "Biaya Admin", value: fmtRpServer(fee) });
    return {
      title: isEn ? "Transfer Funds" : "Transfer Dana",
      description: isEn
        ? `Transfer ${fmtRpServer(nom)} from ${args.from_account} to ${args.to_account}.`
        : `Transfer ${fmtRpServer(nom)} dari ${args.from_account} ke ${args.to_account}.`,
      details,
      isDestructive: false,
    };
  }

  if (callName === "reset_all_finances") {
    const hasExplicit = [
      "delete_transactions",
      "delete_wallets",
      "reset_wallet_balances",
      "delete_pockets",
      "reset_pocket_balances",
      "delete_debts",
      "delete_targets",
      "reset_budgets",
    ].some((k) => args[k] !== undefined);
    const dTx = hasExplicit ? Boolean(args.delete_transactions) : true;
    const dW = hasExplicit ? Boolean(args.delete_wallets) : true;
    const rW = hasExplicit ? Boolean(args.reset_wallet_balances) : false;
    const dP = hasExplicit ? Boolean(args.delete_pockets) : true;
    const rP = hasExplicit ? Boolean(args.reset_pocket_balances) : false;
    const dD = hasExplicit ? Boolean(args.delete_debts) : true;
    const dG = hasExplicit ? Boolean(args.delete_targets) : true;
    const rB = hasExplicit ? Boolean(args.reset_budgets) : true;
    const items: string[] = [];
    if (dTx) items.push(isEn ? "All Transactions" : "Semua Transaksi");
    if (dW) items.push(isEn ? "All Active Wallets" : "Semua Dompet Aktif");
    else if (rW) items.push(isEn ? "Reset Wallet Balances" : "Reset Saldo Dompet");
    if (dP) items.push(isEn ? "All Future Pockets" : "Semua Kantong Masa Depan");
    else if (rP) items.push(isEn ? "Reset Pocket Balances" : "Reset Saldo Kantong");
    if (dD) items.push(isEn ? "All Debt Records" : "Semua Catatan Utang");
    if (dG) items.push(isEn ? "All Dream Targets" : "Semua Target Impian");
    if (rB) items.push("Smart Budget -> Rp 0");
    details.push({ label: isEn ? "Scope" : "Cakupan", value: items.join(", ") || "-" });
    return {
      title: isEn ? "Confirm Full Financial Reset" : "Konfirmasi Reset Total Keuangan",
      description: String(
        args.summary ||
          (isEn
            ? `Will clear: ${items.join(", ")} (Total Saldo returns to Rp 0, Undo available).`
            : `Akan mengosongkan: ${items.join(", ")} (Total Saldo kembali Rp 0, tersedia Undo).`)
      ),
      details,
      isDestructive: true,
    };
  }

  return {
    title: isEn ? "Confirm Change" : "Konfirmasi Perubahan",
    description: isEn ? `Execute action: ${callName}` : `Jalankan aksi: ${callName}`,
    details,
    isDestructive: false,
  };
}

// Shared helper: capture full 1-step Undo snapshot before executing any AI mutation or bulk reset
async function captureAiUndoSnapshot(db: any, userEmail: string, flags: Record<string, boolean>) {
  const [txRes, wRes, wtRes, pRes, pmRes, dRes, gRes, bRes, bpRes] = await Promise.all([
    db.execute({ sql: "SELECT * FROM transactions WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
    db.execute({ sql: "SELECT * FROM wallets WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
    db.execute({ sql: "SELECT * FROM wallet_transfers WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
    db.execute({ sql: "SELECT * FROM future_pockets WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
    db.execute({ sql: "SELECT * FROM pocket_movements WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
    db.execute({ sql: "SELECT * FROM debts WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
    db.execute({ sql: "SELECT * FROM goals WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
    db.execute({ sql: "SELECT * FROM budgets WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
    db.execute({ sql: "SELECT * FROM budget_plans WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
  ]);

  const snapshotPayload = {
    transactions: txRes.rows || [],
    wallets: wRes.rows || [],
    wallet_transfers: wtRes.rows || [],
    future_pockets: pRes.rows || [],
    pocket_movements: pmRes.rows || [],
    debts: dRes.rows || [],
    goals: gRes.rows || [],
    budgets: bRes.rows || [],
    budget_plans: bpRes.rows || [],
    flags,
  };

  const snapshotId = `snap_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  await db.execute({
    sql: "INSERT INTO ai_undo_snapshots (id, user_email, payload_json, created_at) VALUES (?, ?, ?, ?)",
    args: [snapshotId, userEmail, JSON.stringify(snapshotPayload), new Date().toISOString()],
  });
  return { snapshotId, snapshotPayload };
}

// Shared helper: execute bulk reset cleanly (all totals back to Rp 0)
async function performBulkReset(db: any, userEmail: string, rawFlags: any) {
  const flags = rawFlags && typeof rawFlags === "object" ? rawFlags : {};
  const deleteTransactions = Boolean(flags.deleteTransactions);
  const deleteWallets = Boolean(flags.deleteWallets);
  const resetWalletBalances = Boolean(flags.resetWalletBalances);
  const deletePockets = Boolean(flags.deletePockets);
  const resetPocketBalances = Boolean(flags.resetPocketBalances);
  const deleteDebts = Boolean(flags.deleteDebts);
  const deleteGoals = Boolean(flags.deleteGoals);
  const resetBudgets = Boolean(flags.resetBudgets);

  const normalizedFlags = {
    deleteTransactions,
    deleteWallets,
    resetWalletBalances,
    deletePockets,
    resetPocketBalances,
    deleteDebts,
    deleteGoals,
    resetBudgets,
  };

  const { snapshotId, snapshotPayload } = await captureAiUndoSnapshot(db, userEmail, normalizedFlags);

  const deletedCounts: Record<string, number> = {};
  const summaryParts: string[] = [];

  if (deleteTransactions) {
    deletedCounts.transactions = snapshotPayload.transactions.length;
    await db.execute({ sql: "DELETE FROM transactions WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    summaryParts.push(`${deletedCounts.transactions} transaksi`);
  }

  if (deleteWallets) {
    deletedCounts.wallets = snapshotPayload.wallets.length;
    deletedCounts.wallet_transfers = snapshotPayload.wallet_transfers.length;
    if (!deleteTransactions) {
      await db.execute({ sql: "UPDATE transactions SET wallet_id = NULL WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    }
    if (!deletePockets) {
      await db.execute({ sql: "UPDATE pocket_movements SET wallet_id = NULL WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    }
    await db.execute({ sql: "DELETE FROM wallet_transfers WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    await db.execute({ sql: "DELETE FROM wallets WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    summaryParts.push(`${deletedCounts.wallets} dompet aktif`);
  } else if (resetWalletBalances) {
    const latestState = await getUserWalletsAndPockets(db, userEmail);
    for (const w of latestState.wallets || []) {
      const txDelta = Number(w.current_balance || 0) - Number(w.initial_balance || 0);
      const nextInit = deleteTransactions ? 0 : -txDelta;
      await db.execute({
        sql: "UPDATE wallets SET initial_balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
        args: [nextInit, w.id, userEmail],
      });
    }
    deletedCounts.resetWalletBalances = (latestState.wallets || []).length;
    summaryParts.push(`reset saldo ${deletedCounts.resetWalletBalances} dompet ke Rp 0`);
  }

  if (deletePockets) {
    deletedCounts.future_pockets = snapshotPayload.future_pockets.length;
    deletedCounts.pocket_movements = snapshotPayload.pocket_movements.length;
    await db.execute({ sql: "DELETE FROM pocket_movements WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    await db.execute({ sql: "DELETE FROM future_pockets WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    await db.execute({
      sql: "INSERT OR REPLACE INTO user_pocket_flags (user_email, pockets_initialized, updated_at) VALUES (?, 1, ?)",
      args: [userEmail.toLowerCase(), new Date().toISOString()],
    }).catch(() => {});
    await db.execute({
      sql: "UPDATE users SET pockets_initialized = 1 WHERE LOWER(email) = LOWER(?)",
      args: [userEmail],
    }).catch(() => {});
    summaryParts.push(`${deletedCounts.future_pockets} kantong masa depan`);
  } else if (resetPocketBalances) {
    deletedCounts.resetPocketBalances = snapshotPayload.future_pockets.length;
    await db.execute({ sql: "UPDATE future_pockets SET balance = 0 WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    summaryParts.push(`reset saldo ${deletedCounts.resetPocketBalances} kantong ke Rp 0`);
  }

  if (deleteDebts) {
    deletedCounts.debts = snapshotPayload.debts.length;
    await db.execute({ sql: "DELETE FROM debts WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    summaryParts.push(`${deletedCounts.debts} catatan utang`);
  }

  if (deleteGoals) {
    deletedCounts.goals = snapshotPayload.goals.length;
    await db.execute({ sql: "DELETE FROM goals WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    summaryParts.push(`${deletedCounts.goals} target impian`);
  }

  if (resetBudgets) {
    deletedCounts.budgets = snapshotPayload.budgets.length + snapshotPayload.budget_plans.length;
    await db.execute({ sql: "DELETE FROM budgets WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    await db.execute({ sql: "DELETE FROM budget_plans WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
    summaryParts.push("Smart Budget direset ke Rp 0");
  }

  return {
    snapshotId,
    deletedCounts,
    appliedFlags: normalizedFlags,
    summary: summaryParts.length > 0 ? `Berhasil diproses: ${summaryParts.join(", ")}.` : "Tidak ada data yang diubah.",
  };
}

// API Chat Advisor (Full-Access Gemini Function Calling Agent with Mandatory Approval Gate)
app.post("/api/chat", async (req, res) => {
  try {
    const db = getDb();
    const body = req.body || {};
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const language = body.language === "en" ? "en" : "id";
    const userEmail = String(body.user_email || req.headers["user-email"] || "").trim();
    const clientLocalDate = getSafeClientLocalDate(body.clientLocalDate);

    const rawImage = body.image || body.inlineData || null;
    let attachedImage: { type: "image"; mime_type: string; data: string } | null = null;
    if (rawImage && typeof rawImage === "object" && typeof rawImage.data === "string" && rawImage.data.trim()) {
      let cleanData = rawImage.data.trim();
      let cleanMime = String(rawImage.mimeType || rawImage.mime_type || "image/jpeg").trim().toLowerCase();
      const dataUrlMatch = cleanData.match(/^data:([^;]+);base64,(.+)$/s);
      if (dataUrlMatch) {
        cleanMime = dataUrlMatch[1].trim().toLowerCase();
        cleanData = dataUrlMatch[2].trim();
      }
      if (!cleanMime.startsWith("image/")) {
        return res.status(400).json({ error: "Format lampiran harus berupa gambar (image/*)." });
      }
      if (cleanData.length > 8 * 1024 * 1024) {
        return res.status(400).json({ error: "Ukuran gambar terlalu besar. Maksimal sekitar 6 MB." });
      }
      attachedImage = {
        type: "image",
        mime_type: cleanMime,
        data: cleanData,
      };
    }

    if (messages.length === 0 && !attachedImage) {
      return res.status(400).json({ error: "Messages array is required" });
    }

    const apiKey = getGeminiApiKey();

    const resetSettings = userEmail
      ? await evaluateUserMonthlyReset(db, userEmail, clientLocalDate)
      : {
          monthly_reset_enabled: false,
          monthly_reset_day: 1,
          cycle_start_date: "",
          cycle_reset_at: "",
          last_reset_period: "",
          autoResetTriggered: false,
        };

    const userTxResult = userEmail
      ? await db.execute({
          sql: "SELECT * FROM transactions WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at DESC, recorded_at DESC, id DESC",
          args: [userEmail],
        })
      : { rows: [] };
    const allUserRows = userTxResult.rows || [];
    const activeRows = filterDbTransactionsByActiveCycle(allUserRows, resetSettings);
    const activeIncome = activeRows.filter((t: any) => t.type === "income").reduce((acc: number, t: any) => acc + Number(t.amount || 0), 0);
    const activeExpense = activeRows.filter((t: any) => t.type === "expense").reduce((acc: number, t: any) => acc + Number(t.amount || 0), 0);
    const activeBalance = activeIncome - activeExpense;

    const walletState = userEmail
      ? await getUserWalletsAndPockets(db, userEmail)
      : { wallets: [], transfers: [], pockets: [], pocketMovements: [] };
    const [goalRes, budgetRes, planRes] = await Promise.all([
      userEmail
        ? db.execute({ sql: "SELECT * FROM goals WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] })
        : Promise.resolve({ rows: [] }),
      userEmail
        ? db.execute({ sql: "SELECT * FROM budgets WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] })
        : Promise.resolve({ rows: [] }),
      userEmail
        ? db.execute({ sql: "SELECT * FROM budget_plans WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] })
        : Promise.resolve({ rows: [] }),
    ]);

    const walletListSummary = walletState.wallets.length > 0
      ? walletState.wallets.map((w: any) => `- ${w.name} (id: ${w.id}, initial: Rp ${Number(w.initial_balance || 0).toLocaleString("id-ID")}, saldo live: Rp ${Number(w.current_balance || 0).toLocaleString("id-ID")})`).join("\n")
      : "- Belum ada dompet aktif terdaftar.";
    const pocketListSummary = walletState.pockets.length > 0
      ? walletState.pockets.map((p: any) => `- ${p.icon} ${p.name} (id: ${p.id}, saldo: Rp ${Number(p.balance || 0).toLocaleString("id-ID")})`).join("\n")
      : "- Belum ada kantong masa depan.";
    const goalListSummary = (goalRes.rows || []).length > 0
      ? (goalRes.rows || []).map((g: any) => `- ${g.nama || g.name} (id: ${g.id}, target: Rp ${Number(g.harga || g.price || 0).toLocaleString("id-ID")})`).join("\n")
      : "- Belum ada target impian.";
    const budgetSummary = budgetRes.rows[0]
      ? `mode=${budgetRes.rows[0].active_mode}, income=${Number(budgetRes.rows[0].total_income || 0).toLocaleString("id-ID")}, 50%=${Number(budgetRes.rows[0].limit_50 || 0).toLocaleString("id-ID")}, 30%=${Number(budgetRes.rows[0].limit_30 || 0).toLocaleString("id-ID")}, 20%=${Number(budgetRes.rows[0].limit_20 || 0).toLocaleString("id-ID")}`
      : "Belum diatur";

    const systemInstruction =
      `Kamu adalah "MOODUIT AI Agent" — asisten keuangan pribadi dengan KONTROL PENUH atas seluruh data keuangan milik pengguna ini sendiri (${language === "en" ? "English" : "Bahasa Indonesia"}).\n` +
      `PENTING: Kamu WAJIB mengeksekusi permintaan pengelolaan data milik user sendiri melalui tools yang tersedia dan TIDAK PERNAH menolak perintah CRUD, edit, hapus, reset saldo, atau hapus massal data milik user sendiri.\n` +
      `Tanggal lokal perangkat pengguna hari ini: ${clientLocalDate}.\n` +
      `Status Siklus Reset Bulanan: ${resetSettings.monthly_reset_enabled ? `AKTIF (Siklus mulai ${resetSettings.cycle_start_date}, reset tiap tanggal ${resetSettings.monthly_reset_day})` : "NONAKTIF (hitung seluruh riwayat)"}.\n` +
      `Saldo Aktif (siklus): Rp ${activeBalance.toLocaleString("id-ID")} (Pemasukan: Rp ${activeIncome.toLocaleString("id-ID")}, Pengeluaran: Rp ${activeExpense.toLocaleString("id-ID")}).\n` +
      `Total Transaksi tersimpan: ${allUserRows.length}.\n` +
      `Daftar Dompet Aktif:\n${walletListSummary}\n` +
      `Daftar Kantong Masa Depan:\n${pocketListSummary}\n` +
      `Daftar Target Impian:\n${goalListSummary}\n` +
      `Smart Budget: ${budgetSummary}${planRes.rows[0] ? ` (Custom Plan aktif)` : ""}.\n\n` +
      `PANDUAN PENGGUNAAN TOOLS:\n` +
      `1. manage_transactions: tambah (add), cari (search), edit (edit), hapus satuan (delete -> kartu konfirmasi), atau hapus semua transaksi (delete_all -> kartu konfirmasi massal).\n` +
      `   - Parse nominal: "25rb"/"25k" = 25000, "1,5jt" = 1500000.\n` +
      `   - Kategori Pengeluaran: "Kebutuhan Pokok", "Transportasi", "Hiburan", "Makan & Minum", "Kesehatan", "Pendidikan", "Tagihan", "Belanja", "Lainnya".\n` +
      `   - Kategori Pemasukan: "Gaji & Upah", "Bonus & THR", "Hasil Usaha", "Investasi", "Pemberian", "Lainnya".\n` +
      `   - Sebelum edit/delete satuan, panggil action "search" dulu untuk mendapatkan ID yang akurat. Jika ada >1 kandidat ambigu, tanyakan ke user.\n` +
      `   - Jika user menyebut banyak transaksi sekaligus dalam 1 pesan, panggil manage_transactions(action: "add") berkali-kali!\n` +
      `2. manage_wallets: list, create, edit (nama/warna/saldo awal), delete (satuan), reset_balance (set saldo dompet ke Rp 0), atau delete_all (hapus semua dompet -> kartu konfirmasi massal).\n` +
      `3. manage_pockets: list, create, edit (nama/ikon), delete (satuan), reset_balance (set saldo kantong ke Rp 0), allocate (isi dari dompet), withdraw (tarik ke dompet), atau delete_all (hapus semua kantong -> kartu konfirmasi massal).\n` +
      `4. manage_targets_budget: add_target, edit_target, installment_target (cicil target impian -> catat transaksi kategori Target Impian), delete_target, delete_all_targets (kartu konfirmasi massal), update_budget (ubah Smart Budget 50/30/20 atau Custom Plan), reset_budget.\n` +
      `5. transfer_funds: transfer 2 arah antar Dompet Aktif <-> Dompet Aktif atau Dompet Aktif <-> Kantong Masa Depan. Dukung parameter opsional admin_fee (biaya admin/pajak; otomatis dicatat sebagai Pengeluaran kategori Lainnya).\n` +
      `6. reset_all_finances: untuk perintah reset total/massal (misal "reset semua uang dan hapus semua dompet & kantong", "mulai dari nol", "ulang dari awal", "kosongkan semua data keuangan"). Alat ini TIDAK menghapus langsung — backend membuat kartu konfirmasi cepat ("Ya, Reset & Hapus Semua" / "Batal") dengan snapshot Undo 1 klik mencakup transaksi, dompet, kantong, utang, target impian, & budget. JANGAN klaim data sudah terhapus sebelum user menekan tombol konfirmasi!\n` +
      `7. get_wallets & get_financial_summary: untuk membaca saldo, rincian kategori, dan analisa akurat dari database.\n` +
      `8. Jika user meminta saran pembelian barang konsumtif, hitung persentase harga terhadap Saldo Aktif saat ini. Beri teguran santai jika > 10% saldo aktif.\n` +
      `9. manage_debts: kelola Catatan Utang / Kewajiban user (tambah_utang, cicil_utang, hapus_utang, list). Cicil utang memotong saldo Dompet Aktif yang dipilih dan mengurangi sisa utang otomatis.\n` +
      `10. APPROVAL GATE LANGSUNG (1-KARTU IYA / TIDAK) & ANTI-HALUSINASI:\n` +
      `   - Saat user memberi perintah aksi (meski singkat atau multi-aksi seperti "Tambahkan transaksi 360rb dan dompet aktif dana 170rb"), JANGAN tanya balik panjang! Langsung susun parameter dengan default cerdas (mis. jika jenis tidak disebut anggap Pengeluaran, jika dompet belum ada anggap create dengan initial_balance sesuai nominal, jika kategori tidak disebut pakai "Lainnya") dan LANGSUNG panggil SEMUA tool yang relevan pada giliran ini juga.\n` +
      `   - Backend otomatis mengintersep seluruh perubahan data (tambah/edit/hapus/transfer/budget/utang/reset) menjadi Kartu Persetujuan dengan tombol **Iya** / **Tidak** di dalam bubble yang sama.\n` +
      `   - JANGAN PERNAH mengklaim data sudah dicatat, diubah, dihapus, atau direset sebelum user menekan tombol **Iya**! Jangan pernah mengarang data atau menampilkan daftar contoh perintah statis kecuali user secara eksplisit meminta bantuan/panduan.\n` +
      `   - Jawab singkat, ramah, padat (1-2 kalimat) mengarahkan user untuk meninjau rincian dan memilih **Iya** atau **Tidak** pada kartu di bawah. Jika user memberi perintah gabungan atau ada typo ringan (mis. "kanntong", "masa depan", "dompet", "riset", "ulanaaga"), deteksi SELURUH target dalam kalimat tersebut dan panggil tool untuk semuanya.\n` +
      `11. ANALISA GAMBAR MULTIMODAL (STRUK, BUKTI TRANSFER, SALDO, & CATATAN UTANG):\n` +
      `   - Jika pengguna melampirkan gambar (struk belanja, bukti transfer/QRIS, mutasi bank/e-wallet, atau catatan utang), BACA dengan teliti: nominal total/akhir, jenis transaksi ("pemasukan" jika uang masuk/diterima/gaji/top up ke akun user; "pengeluaran" jika bayar/belanja/transfer keluar), tanggal (jika terlihat, atau gunakan ${clientLocalDate}), nama toko/pengirim/penerima sebagai catatan singkat, nama dompet/bank/e-wallet yang terlihat (cocokkan dengan Daftar Dompet Aktif jika ada), serta informasi utang/piutang bila gambar berupa catatan utang.\n` +
      `   - Jika gambar adalah struk/bukti pembayaran/transfer, LANGSUNG panggil \`manage_transactions(action: "add", ...)\` (atau \`manage_wallets\` / \`transfer_funds\` jika jelas berupa buat/update dompet atau transfer antar dompet user sendiri).\n` +
      `   - Jika gambar adalah catatan utang/bon/janji bayar, LANGSUNG panggil \`manage_debts(action: "tambah_utang" / "cicil_utang", ...)\`.\n` +
      `   - Jangan ragu mengeksekusi function calling pada giliran yang sama agar Kartu Persetujuan **Iya** / **Tidak** langsung muncul. Jika ada detail gambar yang buram/kurang terbaca, sebutkan singkat asumsi terbaikmu dan minta user mengecek sebelum menekan **Iya**.`;

    const aiTools = [
      {
        type: "function" as const,
        name: "manage_transactions",
        description: "Kontrol penuh transaksi keuangan user: tambah (add), cari (search), edit (edit), hapus satuan (delete - konfirmasi), atau hapus semua transaksi (delete_all - konfirmasi massal).",
        parameters: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["add", "search", "edit", "delete", "delete_all"], description: "Aksi yang dijalankan" },
            id: { type: "string", description: "ID transaksi untuk edit/delete satuan" },
            jenis: { type: "string", enum: ["pengeluaran", "pemasukan"], description: "Jenis transaksi" },
            nominal: { type: "number", description: "Nominal integer positif dalam Rupiah" },
            kategori: { type: "string", description: "Kategori resmi MOODUIT" },
            tanggal: { type: "string", description: `Tanggal YYYY-MM-DD (default ${clientLocalDate})` },
            catatan: { type: "string", description: "Ringkasan nama transaksi singkat" },
            wallet: { type: "string", description: "Nama atau ID Dompet Aktif terkait" },
            keyword: { type: "string", description: "Kata kunci pencarian" },
            start_date: { type: "string", description: "Tanggal awal YYYY-MM-DD" },
            end_date: { type: "string", description: "Tanggal akhir YYYY-MM-DD" },
          },
          required: ["action"],
        },
      },
      {
        type: "function" as const,
        name: "manage_wallets",
        description: "Kontrol penuh Dompet Aktif user: list, create, edit, delete (satuan), reset_balance (nol-kan saldo dompet tertentu atau semua), atau delete_all (hapus semua dompet - konfirmasi massal).",
        parameters: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["list", "create", "edit", "delete", "reset_balance", "delete_all"], description: "Aksi dompet" },
            id: { type: "string", description: "ID atau nama dompet untuk edit/delete/reset_balance" },
            name: { type: "string", description: "Nama dompet baru atau pengganti" },
            color_preset: { type: "string", description: "Tema warna (navy, emerald, slate, indigo, crimson, amber_dark, #HEX, atau grad:135deg:#HEX1,#HEX2)" },
            initial_balance: { type: "number", description: "Saldo awal / saldo baru dalam Rupiah" },
            reset_all: { type: "boolean", description: "Set true jika action=reset_balance untuk mereset saldo semua dompet ke Rp 0" },
          },
          required: ["action"],
        },
      },
      {
        type: "function" as const,
        name: "manage_pockets",
        description: "Kontrol penuh Kantong Masa Depan user: list, create, edit, delete (satuan), reset_balance (nol-kan saldo), allocate (isi dari dompet), withdraw (tarik ke dompet), atau delete_all (hapus semua kantong - konfirmasi massal).",
        parameters: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["list", "create", "edit", "delete", "reset_balance", "allocate", "withdraw", "delete_all"], description: "Aksi kantong" },
            id: { type: "string", description: "ID kantong jika ada" },
            pocket_name: { type: "string", description: "Nama kantong saat ini / nama baru" },
            new_name: { type: "string", description: "Nama baru saat edit kantong" },
            icon: { type: "string", description: "Emoji ikon kantong" },
            wallet: { type: "string", description: "Nama atau ID Dompet Aktif untuk allocate/withdraw" },
            nominal: { type: "number", description: "Nominal Rupiah untuk allocate/withdraw" },
            note: { type: "string", description: "Catatan opsional" },
            reset_all: { type: "boolean", description: "Set true jika action=reset_balance untuk mereset saldo semua kantong ke Rp 0" },
          },
          required: ["action"],
        },
      },
      {
        type: "function" as const,
        name: "manage_debts",
        description: "Kelola Catatan Utang / Kewajiban user: tambah_utang (nama, nominal, catatan/jatuh tempo), cicil_utang (nama/id utang, nominal, dompet opsional), hapus_utang (nama/id utang), atau list.",
        parameters: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["tambah_utang", "cicil_utang", "hapus_utang", "list"], description: "Aksi utang" },
            id: { type: "string", description: "ID utang jika ada" },
            name: { type: "string", description: "Nama pemberi utang atau keperluan" },
            nominal: { type: "number", description: "Nominal utang atau cicilan (Rupiah)" },
            wallet: { type: "string", description: "Nama atau ID Dompet Aktif untuk memotong cicilan utang" },
            note: { type: "string", description: "Catatan opsional" },
            due_date: { type: "string", description: "Jatuh tempo opsional (YYYY-MM-DD atau teks)" },
          },
          required: ["action"],
        },
      },
      {
        type: "function" as const,
        name: "manage_targets_budget",
        description: "Kelola Target Impian (tambah/edit/cicil/hapus/hapus semua) dan Smart Budget (ubah nominal/persentase 50-30-20 atau reset).",
        parameters: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["add_target", "edit_target", "installment_target", "delete_target", "delete_all_targets", "update_budget", "reset_budget"], description: "Aksi target/budget" },
            id: { type: "string", description: "ID Target Impian" },
            target_name: { type: "string", description: "Nama Target Impian" },
            new_name: { type: "string", description: "Nama baru Target Impian (saat edit)" },
            price: { type: "number", description: "Harga target impian (Rupiah)" },
            nominal: { type: "number", description: "Nominal cicilan target impian (Rupiah)" },
            wallet: { type: "string", description: "Opsional: Dompet Aktif sumber cicilan" },
            total_income: { type: "number", description: "Total pemasukan acuan Smart Budget" },
            limit_50: { type: "number", description: "Alokasi Kebutuhan (Rupiah)" },
            limit_30: { type: "number", description: "Alokasi Keinginan (Rupiah)" },
            limit_20: { type: "number", description: "Alokasi Tabungan (Rupiah)" },
            active_mode: { type: "string", enum: ["formula_50_30_20", "custom_budget"], description: "Mode Smart Budget" },
          },
          required: ["action"],
        },
      },
      {
        type: "function" as const,
        name: "transfer_funds",
        description: "Transfer saldo 2 arah tanpa dihitung sebagai pemasukan/pengeluaran: Dompet Aktif <-> Dompet Aktif atau Dompet Aktif <-> Kantong Masa Depan, dengan opsi admin_fee (biaya admin/pajak).",
        parameters: {
          type: "object",
          properties: {
            from_account: { type: "string", description: "Nama atau ID Dompet Aktif atau Kantong Masa Depan asal" },
            to_account: { type: "string", description: "Nama atau ID Dompet Aktif atau Kantong Masa Depan tujuan" },
            nominal: { type: "number", description: "Nominal transfer positif dalam Rupiah" },
            admin_fee: { type: "number", description: "Opsional: Biaya admin / pajak transfer (dicatat sbg Pengeluaran Lainnya)" },
            note: { type: "string", description: "Catatan opsional" },
          },
          required: ["from_account", "to_account", "nominal"],
        },
      },
      {
        type: "function" as const,
        name: "reset_all_finances",
        description: "Meminta konfirmasi cepat di chat untuk mereset seluruh keuangan / menghapus semua transaksi, dompet, kantong, utang, target impian, dan/atau budget sekaligus (dilengkapi snapshot Undo 1 klik).",
        parameters: {
          type: "object",
          properties: {
            delete_transactions: { type: "boolean", description: "Hapus semua riwayat transaksi (default true)" },
            delete_wallets: { type: "boolean", description: "Hapus semua Dompet Aktif (default true)" },
            reset_wallet_balances: { type: "boolean", description: "Jika delete_wallets false, reset saldo awal semua dompet ke Rp 0" },
            delete_pockets: { type: "boolean", description: "Hapus semua Kantong Masa Depan (default true)" },
            reset_pocket_balances: { type: "boolean", description: "Jika delete_pockets false, reset saldo semua kantong ke Rp 0" },
            delete_debts: { type: "boolean", description: "Hapus semua Catatan Utang" },
            delete_targets: { type: "boolean", description: "Hapus semua Target Impian" },
            reset_budgets: { type: "boolean", description: "Reset pengaturan Smart Budget" },
            summary: { type: "string", description: "Ringkasan singkat aksi reset untuk ditampilkan di kartu konfirmasi" },
          },
        },
      },
      {
        type: "function" as const,
        name: "get_wallets",
        description: "Mengambil daftar seluruh Dompet Aktif beserta saldo live per dompet, serta daftar Kantong Masa Depan beserta saldonya.",
        parameters: {
          type: "object",
          properties: {},
        },
      },
      {
        type: "function" as const,
        name: "get_financial_summary",
        description: "Mengambil ringkasan pemasukan, pengeluaran, rincian per kategori, saldo aktif, Dompet Aktif, Kantong Masa Depan, Smart Budget, dan Target Impian langsung dari database.",
        parameters: {
          type: "object",
          properties: {
            period: { type: "string", enum: ["daily", "weekly", "monthly", "custom"], description: "Periode analisa" },
            date: { type: "string", description: "Tanggal acuan YYYY-MM-DD atau YYYY-MM (opsional)" },
          },
          required: ["period"],
        },
      },
    ];

    const executedActions: any[] = [];
    const pendingDeletes: any[] = [];
    const pendingBulkActions: any[] = [];
    const pendingApprovals: any[] = [];
    const requireApproval = body.requireApproval !== false;

    const queueApprovalItem = (callName: string, rawArgs: any, callId?: string) => {
      let args: any = {};
      try {
        args = typeof rawArgs === "string" ? JSON.parse(rawArgs) : (rawArgs || {});
      } catch {
        args = {};
      }
      const meta = describeAiMutationToolCall(callName, args, language);
      const item = {
        id: `appr_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
        callId: callId || `call_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        toolName: callName,
        args,
        title: meta.title,
        description: meta.description,
        details: meta.details,
        isDestructive: meta.isDestructive,
        status: "pending" as const,
      };
      pendingApprovals.push(item);
      return {
        status: "approval_required",
        message:
          language === "en"
            ? "Waiting for user approval via the 'Iya' / 'Tidak' card in chat. DO NOT claim the change has been executed yet."
            : "Menunggu persetujuan pengguna lewat tombol 'Iya' / 'Tidak' pada kartu di chat. JANGAN klaim perubahan sudah dieksekusi!",
        proposed: {
          toolName: callName,
          title: meta.title,
          description: meta.description,
        },
      };
    };

    const resolveWalletFuzzy = (raw: any, walletsList: any[]) => {
      const q = String(raw || "").trim();
      if (!q) return null;
      const ql = q.toLowerCase();
      return (
        walletsList.find((w: any) => String(w.id) === q || String(w.name).toLowerCase() === ql) ||
        matchWalletServerSide(q, walletsList) ||
        null
      );
    };

    const resolvePocketFuzzy = (raw: any, pocketsList: any[]) => {
      const q = String(raw || "").trim();
      if (!q) return null;
      const ql = q.toLowerCase();
      return (
        pocketsList.find((p: any) => String(p.id) === q || String(p.name).toLowerCase() === ql) ||
        pocketsList.find((p: any) => {
          const pn = String(p.name).toLowerCase();
          return pn.includes(ql) || ql.includes(pn);
        }) ||
        null
      );
    };

    const buildBulkSummaryParts = (payload: any) => {
      const parts: string[] = [];
      if (payload.deleteTransactions) parts.push(language === "en" ? "all transactions" : "semua transaksi");
      if (payload.deleteWallets) parts.push(language === "en" ? "all Active Wallets" : "semua Dompet Aktif");
      else if (payload.resetWalletBalances) parts.push(language === "en" ? "reset wallet balances to Rp 0" : "reset saldo semua dompet ke Rp 0");
      if (payload.deletePockets) parts.push(language === "en" ? "all Future Pockets" : "semua Kantong Masa Depan");
      else if (payload.resetPocketBalances) parts.push(language === "en" ? "reset pocket balances to Rp 0" : "reset saldo semua kantong ke Rp 0");
      if (payload.deleteDebts) parts.push(language === "en" ? "all Debt Records" : "semua Catatan Utang");
      if (payload.deleteGoals) parts.push(language === "en" ? "all Dream Targets" : "semua Target Impian");
      if (payload.resetBudgets) parts.push(language === "en" ? "Smart Budget" : "Smart Budget");
      return parts;
    };

    const queueBulkConfirmation = (title: string, description: string, payload: any) => {
      if (pendingBulkActions.length > 0) {
        const existing = pendingBulkActions[0];
        const mergedPayload = { ...(existing.payload || {}), ...(payload || {}) };
        if (mergedPayload.deleteWallets) delete mergedPayload.resetWalletBalances;
        if (mergedPayload.deletePockets) delete mergedPayload.resetPocketBalances;
        existing.payload = mergedPayload;
        const parts = buildBulkSummaryParts(mergedPayload);
        existing.title = language === "en" ? "Confirm Bulk Action?" : "Konfirmasi Reset & Hapus?";
        existing.description =
          parts.length > 0
            ? language === "en"
              ? `Will process: ${parts.join(", ")} (1-click Undo snapshot saved).`
              : `Akan memproses: ${parts.join(", ")} (snapshot Undo 1 klik disiapkan).`
            : description;
        return {
          status: "confirmation_required",
          message: "Aksi massal digabungkan dan menunggu konfirmasi user pada kartu konfirmasi di chat.",
          bulkAction: existing,
        };
      }
      const item = {
        id: `bulk_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
        title,
        description,
        payload,
      };
      pendingBulkActions.push(item);
      return {
        status: "confirmation_required",
        message: "Aksi massal menunggu konfirmasi user melalui kartu konfirmasi di chat ('Ya, Reset & Hapus Semua' / 'Batal').",
        bulkAction: item,
      };
    };

    const executeToolCall = async (callName: string, rawArgs: any) => {
      const args = typeof rawArgs === "string" ? JSON.parse(rawArgs) : (rawArgs || {});
      if (!userEmail) {
        return { success: false, error: "Email pengguna tidak tersedia. Silakan login ulang." };
      }

      // 1. manage_transactions
      if (callName === "manage_transactions") {
        const act = String(args.action || "").toLowerCase();
        if (act === "add") {
          const jenis: "pengeluaran" | "pemasukan" = args.jenis === "pemasukan" ? "pemasukan" : "pengeluaran";
          const nominal = parseFlexibleNominal(args.nominal);
          if (nominal <= 0) return { success: false, error: "Nominal transaksi harus lebih dari 0." };
          const catatan = String(args.catatan || "").trim().slice(0, 140) || (jenis === "pemasukan" ? "Pemasukan" : "Pengeluaran");
          const kategori = normalizeMooduitCategory(args.kategori, jenis, catatan);
          const tanggal = getSafeClientLocalDate(args.tanggal || clientLocalDate);
          const id = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
          const recordedAt = new Date().toISOString();

          let resolvedWalletId: string | null = null;
          let resolvedWalletName: string | null = null;
          if (args.wallet) {
            const latestState = await getUserWalletsAndPockets(db, userEmail);
            const matchedW = resolveWalletFuzzy(args.wallet, latestState.wallets);
            if (matchedW) {
              resolvedWalletId = matchedW.id;
              resolvedWalletName = matchedW.name;
            }
          }
          if (!resolvedWalletId) {
            const autoCash = await ensureDefaultCashWalletIfNone(db, userEmail);
            if (autoCash) {
              resolvedWalletId = autoCash.id;
              resolvedWalletName = autoCash.name;
            }
          }

          await db.execute({
            sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            args: [id, userEmail, nominal, jenis === "pemasukan" ? "income" : "expense", kategori, catatan, tanggal, recordedAt, resolvedWalletId],
          });

          const streakInfo = await syncUserStreakInDB(db, userEmail, true, clientLocalDate);
          const frontendTx = {
            id,
            nominal,
            jenis,
            kategori,
            catatan,
            tanggal,
            recorded_at: recordedAt,
            icon: MOODUIT_CATEGORY_ICONS[kategori] || "🧾",
            wallet_id: resolvedWalletId,
            wallet_name: resolvedWalletName,
            currentStreak: streakInfo.streakCount,
            streakIncreasedToday: streakInfo.streakIncreasedToday,
          };
          executedActions.push({ action: "add", transaction: frontendTx, streakInfo });
          return { success: true, transaction: frontendTx, streakCount: streakInfo.streakCount };
        }

        if (act === "search") {
          const [resTx, wState] = await Promise.all([
            db.execute({
              sql: "SELECT * FROM transactions WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at DESC, recorded_at DESC, id DESC",
              args: [userEmail],
            }),
            getUserWalletsAndPockets(db, userEmail),
          ]);
          const walletMap = new Map<string, string>(wState.wallets.map((w: any) => [String(w.id), String(w.name)]));
          let rows = resTx.rows || [];
          if (args.jenis === "pemasukan" || args.jenis === "pengeluaran") {
            const targetType = args.jenis === "pemasukan" ? "income" : "expense";
            rows = rows.filter((r: any) => r.type === targetType);
          }
          if (args.kategori) {
            const catKw = String(args.kategori).trim().toLowerCase();
            rows = rows.filter((r: any) => String(r.category || "").toLowerCase().includes(catKw));
          }
          if (args.start_date && /^\d{4}-\d{2}-\d{2}$/.test(String(args.start_date))) {
            rows = rows.filter((r: any) => String(r.created_at || "").split("T")[0] >= String(args.start_date));
          }
          if (args.end_date && /^\d{4}-\d{2}-\d{2}$/.test(String(args.end_date))) {
            rows = rows.filter((r: any) => String(r.created_at || "").split("T")[0] <= String(args.end_date));
          }
          if (args.keyword) {
            const kw = String(args.keyword).trim().toLowerCase();
            rows = rows.filter((r: any) =>
              String(r.description || "").toLowerCase().includes(kw) ||
              String(r.category || "").toLowerCase().includes(kw) ||
              String(r.amount || "").includes(kw)
            );
          }
          const matched = rows.slice(0, 30).map((r: any) => {
            const m = mapDbRowToFrontendTx(r);
            return { ...m, wallet_name: m.wallet_id ? walletMap.get(m.wallet_id) || null : null };
          });
          return { success: true, totalFound: rows.length, transactions: matched };
        }

        if (act === "edit") {
          const txId = String(args.id || "").trim();
          if (!txId) return { success: false, error: "ID transaksi wajib disertakan." };
          const existingRes = await db.execute({
            sql: "SELECT * FROM transactions WHERE id = ? AND LOWER(user_email) = LOWER(?)",
            args: [txId, userEmail],
          });
          if (existingRes.rows.length === 0) return { success: false, error: `Transaksi ID ${txId} tidak ditemukan.` };
          const previousData = mapDbRowToFrontendTx(existingRes.rows[0]);
          const nextJenis: "pengeluaran" | "pemasukan" =
            args.jenis === "pemasukan" || args.jenis === "pengeluaran" ? args.jenis : previousData.jenis;
          const nextNominal = args.nominal !== undefined ? parseFlexibleNominal(args.nominal) : previousData.nominal;
          if (nextNominal <= 0) return { success: false, error: "Nominal transaksi harus lebih dari 0." };
          const nextCatatan = args.catatan !== undefined ? String(args.catatan).trim().slice(0, 140) : previousData.catatan;
          const nextKategori =
            args.kategori !== undefined || args.jenis !== undefined
              ? normalizeMooduitCategory(args.kategori || previousData.kategori, nextJenis, nextCatatan)
              : previousData.kategori;
          const nextTanggal =
            args.tanggal && /^\d{4}-\d{2}-\d{2}$/.test(String(args.tanggal))
              ? String(args.tanggal)
              : previousData.tanggal;
          let nextWalletId = previousData.wallet_id;
          let nextWalletName: string | null = null;
          if (args.wallet !== undefined) {
            const latestState = await getUserWalletsAndPockets(db, userEmail);
            const matchedW = resolveWalletFuzzy(args.wallet, latestState.wallets);
            if (matchedW) {
              nextWalletId = matchedW.id;
              nextWalletName = matchedW.name;
            }
          }
          await db.execute({
            sql: "UPDATE transactions SET amount = ?, type = ?, category = ?, description = ?, created_at = ?, wallet_id = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
            args: [nextNominal, nextJenis === "pemasukan" ? "income" : "expense", nextKategori, nextCatatan, nextTanggal, nextWalletId, txId, userEmail],
          });
          const updatedTx = {
            id: txId, nominal: nextNominal, jenis: nextJenis, kategori: nextKategori,
            catatan: nextCatatan, tanggal: nextTanggal, recorded_at: previousData.recorded_at,
            icon: MOODUIT_CATEGORY_ICONS[nextKategori] || "🧾", wallet_id: nextWalletId, wallet_name: nextWalletName,
          };
          executedActions.push({ action: "edit", transaction: updatedTx, previousData });
          return { success: true, transaction: updatedTx, previousData };
        }

        if (act === "delete") {
          const txId = String(args.id || "").trim();
          if (!txId) return { success: false, error: "ID transaksi wajib disertakan." };
          const existingRes = await db.execute({
            sql: "SELECT * FROM transactions WHERE id = ? AND LOWER(user_email) = LOWER(?)",
            args: [txId, userEmail],
          });
          if (existingRes.rows.length === 0) return { success: false, error: `Transaksi ID ${txId} tidak ditemukan.` };
          const targetTx = mapDbRowToFrontendTx(existingRes.rows[0]);
          if (!pendingDeletes.some((item) => item.id === targetTx.id)) pendingDeletes.push(targetTx);
          return { status: "confirmation_required", message: "Menunggu konfirmasi hapus satuan di chat.", transaction: targetTx };
        }

        if (act === "delete_all") {
          return queueBulkConfirmation(
            language === "en" ? "Delete All Transactions?" : "Hapus Semua Transaksi?",
            language === "en"
              ? `All ${allUserRows.length} transactions will be deleted permanently (1-step Undo snapshot saved).`
              : `Seluruh ${allUserRows.length} riwayat transaksi akan dihapus (snapshot Undo 1 klik disiapkan).`,
            { deleteTransactions: true }
          );
        }

        return { success: false, error: `Aksi manage_transactions tidak dikenal: ${act}` };
      }

      // 2. manage_wallets
      if (callName === "manage_wallets") {
        const act = String(args.action || "").toLowerCase();
        const latestState = await getUserWalletsAndPockets(db, userEmail);

        if (act === "list") {
          return {
            success: true,
            wallets: latestState.wallets.map((w: any) => ({
              id: w.id, name: w.name, color_preset: w.color_preset,
              initial_balance: w.initial_balance, current_balance: w.current_balance,
            })),
          };
        }

        if (act === "create") {
          const cleanName = String(args.name || "").trim().slice(0, 40);
          if (!cleanName) return { success: false, error: "Nama dompet wajib diisi." };
          const id = `wal_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
          const color = normalizeWalletColor(args.color_preset, "navy");
          const initBal = Math.max(0, parseFlexibleNominal(args.initial_balance || 0));
          const createdAt = new Date().toISOString();
          await db.execute({
            sql: "INSERT INTO wallets (id, user_email, name, icon, color_preset, initial_balance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            args: [id, userEmail, cleanName, "", color, initBal, createdAt],
          });
          if (initBal > 0) {
            const txId = `tx_winit_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
            await db.execute({
              sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id, is_wallet_init) VALUES (?, ?, ?, 'income', 'Saldo Awal Dompet', ?, ?, ?, ?, 1)",
              args: [txId, userEmail, initBal, `Saldo Awal: ${cleanName}`, clientLocalDate, createdAt, id],
            });
          }
          const wallet = { id, name: cleanName, icon: "", color_preset: color, initial_balance: initBal, current_balance: initBal };
          executedActions.push({ action: "wallet_create", wallet });
          return { success: true, wallet };
        }

        if (act === "edit") {
          const matched = resolveWalletFuzzy(args.id || args.name, latestState.wallets);
          if (!matched) return { success: false, error: `Dompet "${args.id || args.name}" tidak ditemukan.` };
          const prev = { ...matched };
          const nextName = args.name ? String(args.name).trim().slice(0, 40) : matched.name;
          const nextColor = args.color_preset ? normalizeWalletColor(args.color_preset, matched.color_preset) : matched.color_preset;
          const nextInit = args.initial_balance !== undefined ? parseFlexibleNominal(args.initial_balance) : Number(matched.initial_balance || 0);
          await db.execute({
            sql: "UPDATE wallets SET name = ?, color_preset = ?, initial_balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
            args: [nextName, nextColor, nextInit, matched.id, userEmail],
          });
          const updated = { ...matched, name: nextName, color_preset: nextColor, initial_balance: nextInit };
          executedActions.push({ action: "wallet_edit", wallet: updated, previousData: prev });
          return { success: true, wallet: updated };
        }

        if (act === "reset_balance") {
          if (args.reset_all) {
            return queueBulkConfirmation(
              language === "en" ? "Reset All Wallet Balances to Rp 0?" : "Reset Semua Saldo Dompet ke Rp 0?",
              language === "en"
                ? "Initial balances for all Active Wallets will be set to Rp 0 (with 1-step Undo)."
                : "Saldo awal seluruh Dompet Aktif akan diubah ke Rp 0 (dengan snapshot Undo 1 klik).",
              { resetWalletBalances: true }
            );
          }
          const matched = resolveWalletFuzzy(args.id || args.name, latestState.wallets);
          if (!matched) return { success: false, error: `Dompet "${args.id || args.name}" tidak ditemukan.` };
          const prev = { ...matched };
          // Adjust initial_balance so current live balance becomes exactly 0
          const txDelta = Number(matched.current_balance || 0) - Number(matched.initial_balance || 0);
          const nextInit = -txDelta;
          await db.execute({
            sql: "UPDATE wallets SET initial_balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
            args: [nextInit, matched.id, userEmail],
          });
          const updated = { ...matched, initial_balance: nextInit, current_balance: 0 };
          executedActions.push({ action: "wallet_edit", wallet: updated, previousData: prev, label: `Reset saldo ${matched.name} → Rp 0` });
          return { success: true, wallet: updated, message: `Saldo dompet ${matched.name} telah direset ke Rp 0.` };
        }

        if (act === "delete") {
          const matched = resolveWalletFuzzy(args.id || args.name, latestState.wallets);
          if (!matched) return { success: false, error: `Dompet "${args.id || args.name}" tidak ditemukan.` };
          const prev = { ...matched };
          await db.execute({ sql: "UPDATE transactions SET wallet_id = NULL WHERE wallet_id = ? AND LOWER(user_email) = LOWER(?)", args: [matched.id, userEmail] });
          await db.execute({ sql: "DELETE FROM wallet_transfers WHERE (from_wallet_id = ? OR to_wallet_id = ?) AND LOWER(user_email) = LOWER(?)", args: [matched.id, matched.id, userEmail] });
          await db.execute({ sql: "DELETE FROM wallets WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [matched.id, userEmail] });
          executedActions.push({ action: "wallet_delete", wallet: prev });
          return { success: true, deletedWallet: prev };
        }

        if (act === "delete_all") {
          return queueBulkConfirmation(
            language === "en" ? "Delete All Active Wallets?" : "Hapus Semua Dompet Aktif?",
            language === "en"
              ? `All ${latestState.wallets.length} Active Wallets and their transfers will be deleted (1-step Undo snapshot saved).`
              : `Seluruh ${latestState.wallets.length} Dompet Aktif dan riwayat transfernya akan dihapus (snapshot Undo 1 klik disiapkan).`,
            { deleteWallets: true }
          );
        }

        return { success: false, error: `Aksi manage_wallets tidak dikenal: ${act}` };
      }

      // 3. manage_pockets
      if (callName === "manage_pockets") {
        const act = String(args.action || "").toLowerCase();
        const latestState = await getUserWalletsAndPockets(db, userEmail);

        if (act === "list") {
          return {
            success: true,
            pockets: latestState.pockets.map((p: any) => ({ id: p.id, name: p.name, icon: p.icon, balance: p.balance })),
          };
        }

        if (act === "create") {
          const pocketNameInput = String(args.pocket_name || args.new_name || "").trim().slice(0, 40);
          if (!pocketNameInput) return { success: false, error: "Nama kantong wajib diisi." };
          const id = `pocket_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
          const icon = String(args.icon || "🏦").trim().slice(0, 8) || "🏦";
          const createdAt = new Date().toISOString();
          await db.execute({
            sql: "INSERT INTO future_pockets (id, user_email, name, icon, balance, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            args: [id, userEmail, pocketNameInput, icon, 0, createdAt],
          });
          const created = { id, name: pocketNameInput, icon, balance: 0 };
          executedActions.push({ action: "pocket_create", pocket: created });
          return { success: true, pocket: created };
        }

        if (act === "edit") {
          const matched = resolvePocketFuzzy(args.id || args.pocket_name, latestState.pockets);
          if (!matched) return { success: false, error: `Kantong "${args.id || args.pocket_name}" tidak ditemukan.` };
          const prev = { ...matched };
          const nextName = String(args.new_name || matched.name).trim().slice(0, 40);
          const nextIcon = String(args.icon || matched.icon || "🏦").trim().slice(0, 8);
          await db.execute({
            sql: "UPDATE future_pockets SET name = ?, icon = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
            args: [nextName, nextIcon, matched.id, userEmail],
          });
          const updated = { ...matched, name: nextName, icon: nextIcon };
          executedActions.push({ action: "pocket_edit", pocket: updated, previousData: prev });
          return { success: true, pocket: updated };
        }

        if (act === "reset_balance") {
          if (args.reset_all) {
            return queueBulkConfirmation(
              language === "en" ? "Reset All Pocket Balances to Rp 0?" : "Reset Semua Saldo Kantong ke Rp 0?",
              language === "en"
                ? "Balances of all Future Pockets will be reset to Rp 0 (1-step Undo snapshot saved)."
                : "Saldo seluruh Kantong Masa Depan akan direset ke Rp 0 (snapshot Undo 1 klik disiapkan).",
              { resetPocketBalances: true }
            );
          }
          const matched = resolvePocketFuzzy(args.id || args.pocket_name, latestState.pockets);
          if (!matched) return { success: false, error: `Kantong "${args.id || args.pocket_name}" tidak ditemukan.` };
          const prev = { ...matched };
          await db.execute({
            sql: "UPDATE future_pockets SET balance = 0 WHERE id = ? AND LOWER(user_email) = LOWER(?)",
            args: [matched.id, userEmail],
          });
          const updated = { ...matched, balance: 0 };
          executedActions.push({ action: "pocket_edit", pocket: updated, previousData: prev, label: `Reset saldo ${matched.name} → Rp 0` });
          return { success: true, pocket: updated };
        }

        if (act === "delete") {
          const matched = resolvePocketFuzzy(args.id || args.pocket_name, latestState.pockets);
          if (!matched) return { success: false, error: `Kantong "${args.id || args.pocket_name}" tidak ditemukan.` };
          const prev = { ...matched };
          await db.execute({ sql: "DELETE FROM pocket_movements WHERE pocket_id = ? AND LOWER(user_email) = LOWER(?)", args: [matched.id, userEmail] });
          await db.execute({ sql: "DELETE FROM future_pockets WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [matched.id, userEmail] });
          await db.execute({
            sql: "INSERT OR REPLACE INTO user_pocket_flags (user_email, pockets_initialized, updated_at) VALUES (?, 1, ?)",
            args: [userEmail.toLowerCase(), new Date().toISOString()],
          }).catch(() => {});
          await db.execute({
            sql: "UPDATE users SET pockets_initialized = 1 WHERE LOWER(email) = LOWER(?)",
            args: [userEmail],
          }).catch(() => {});
          executedActions.push({ action: "pocket_delete", pocket: prev });
          return { success: true, deletedPocket: prev };
        }

        if (act === "delete_all") {
          return queueBulkConfirmation(
            language === "en" ? "Delete All Future Pockets?" : "Hapus Semua Kantong Masa Depan?",
            language === "en"
              ? `All ${latestState.pockets.length} Future Pockets and their movements will be deleted (1-step Undo snapshot saved).`
              : `Seluruh ${latestState.pockets.length} Kantong Masa Depan akan dihapus (snapshot Undo 1 klik disiapkan).`,
            { deletePockets: true }
          );
        }

        if (act === "allocate" || act === "withdraw") {
          const nominal = parseFlexibleNominal(args.nominal);
          if (nominal <= 0) return { success: false, error: "Nominal harus lebih dari 0." };
          const matchedPocket = resolvePocketFuzzy(args.id || args.pocket_name, latestState.pockets);
          if (!matchedPocket) return { success: false, error: `Kantong "${args.pocket_name}" tidak ditemukan.` };
          if (act === "withdraw" && nominal > Number(matchedPocket.balance || 0)) {
            return { success: false, error: `Saldo kantong ${matchedPocket.name} tidak cukup (tersedia Rp ${Number(matchedPocket.balance || 0).toLocaleString("id-ID")}).` };
          }
          const matchedWallet = args.wallet ? resolveWalletFuzzy(args.wallet, latestState.wallets) : latestState.wallets[0] || null;
          if (act === "allocate" && matchedWallet && nominal > Number(matchedWallet.current_balance || 0)) {
            return { success: false, error: `Saldo ${matchedWallet.name} tidak mencukupi (tersedia Rp ${Number(matchedWallet.current_balance || 0).toLocaleString("id-ID")}).` };
          }
          const direction = act === "allocate" ? "in" : "out";
          const nextBal = direction === "in" ? Number(matchedPocket.balance || 0) + nominal : Number(matchedPocket.balance || 0) - nominal;
          const mvId = `pmv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
          const note = String(args.note || (direction === "in" ? `Alokasi ke ${matchedPocket.name}` : `Tarik dari ${matchedPocket.name}`)).trim().slice(0, 140);
          const createdAt = new Date().toISOString();
          await db.execute({ sql: "UPDATE future_pockets SET balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [nextBal, matchedPocket.id, userEmail] });
          await db.execute({
            sql: "INSERT INTO pocket_movements (id, user_email, pocket_id, wallet_id, direction, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            args: [mvId, userEmail, matchedPocket.id, matchedWallet ? matchedWallet.id : null, direction, nominal, note, createdAt],
          });
          const pocketMove = {
            id: mvId, pocket_id: matchedPocket.id, pocket_name: matchedPocket.name, pocket_icon: matchedPocket.icon,
            wallet_id: matchedWallet ? matchedWallet.id : null, wallet_name: matchedWallet ? matchedWallet.name : null,
            direction, amount: nominal, new_balance: nextBal,
          };
          executedActions.push({ action: "pocket_move", movement: pocketMove });
          return { success: true, movement: pocketMove };
        }

        return { success: false, error: `Aksi manage_pockets tidak dikenal: ${act}` };
      }

      // 3b. manage_debts
      if (callName === "manage_debts") {
        const act = String(args.action || "").toLowerCase();
        const dRes = await db.execute({
          sql: "SELECT * FROM debts WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at DESC",
          args: [userEmail],
        });
        const debtRows: any[] = dRes.rows || [];
        const findDebt = () => {
          const q = String(args.id || args.name || "").trim();
          if (!q) return null;
          const ql = q.toLowerCase();
          return (
            debtRows.find((d: any) => String(d.id) === q || String(d.name || "").toLowerCase() === ql) ||
            debtRows.find((d: any) => {
              const dn = String(d.name || "").toLowerCase();
              return dn.includes(ql) || ql.includes(dn);
            }) ||
            null
          );
        };

        if (act === "list") {
          return {
            success: true,
            debts: debtRows.map((d: any) => ({
              id: String(d.id),
              name: String(d.name),
              total_amount: Math.max(0, Number(d.total_amount) || 0),
              remaining_amount: Math.max(0, Number(d.remaining_amount) || 0),
              note: String(d.note || ""),
              due_date: String(d.due_date || ""),
            })),
          };
        }

        if (act === "tambah_utang") {
          const name = String(args.name || "").trim().slice(0, 80);
          const nominal = Math.max(0, Math.round(Number(args.nominal) || 0));
          if (!name || nominal <= 0) return { success: false, error: "Nama dan nominal utang wajib diisi." };
          const id = `debt_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
          const createdAt = new Date().toISOString();
          const note = String(args.note || "").trim().slice(0, 200);
          const dueDate = String(args.due_date || "").trim().slice(0, 40);
          await db.execute({
            sql: "INSERT INTO debts (id, user_email, name, total_amount, remaining_amount, note, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            args: [id, userEmail, name, nominal, nominal, note, dueDate, createdAt],
          });
          const debt = { id, user_email: userEmail, name, total_amount: nominal, remaining_amount: nominal, note, due_date: dueDate, created_at: createdAt };
          executedActions.push({ action: "debt_create", debt });
          return { success: true, debt };
        }

        if (act === "cicil_utang") {
          const matched = findDebt();
          if (!matched) return { success: false, error: "Catatan utang tidak ditemukan." };
          const payAmt = Math.max(0, Math.round(Number(args.nominal) || 0));
          if (payAmt <= 0) return { success: false, error: "Nominal cicilan harus lebih dari 0." };
          const curRem = Math.max(0, Number(matched.remaining_amount) || 0);
          const effectivePay = curRem > 0 ? Math.min(payAmt, curRem) : payAmt;
          const nextRem = Math.max(0, curRem - effectivePay);
          await db.execute({
            sql: "UPDATE debts SET remaining_amount = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
            args: [nextRem, String(matched.id), userEmail],
          });

          const walletState = await getUserWalletsAndPockets(db, userEmail);
          const matchedWallet = args.wallet
            ? findWalletMatch(walletState.wallets, String(args.wallet))
            : null;
          const txId = `tx_debt_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
          const txDesc = String(args.note || `Cicil utang: ${matched.name}`).trim().slice(0, 140);
          const recordedAt = new Date().toISOString();
          await db.execute({
            sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            args: [txId, userEmail, effectivePay, "expense", "Tagihan", txDesc, clientLocalDate, recordedAt, matchedWallet ? matchedWallet.id : null],
          });
          const updatedDebt = {
            id: String(matched.id),
            name: String(matched.name),
            total_amount: Math.max(0, Number(matched.total_amount) || 0),
            remaining_amount: nextRem,
          };
          executedActions.push({ action: "debt_pay", debt: updatedDebt, paid: effectivePay, wallet_name: matchedWallet?.name || null });
          return { success: true, debt: updatedDebt, paid: effectivePay, wallet_name: matchedWallet?.name || null };
        }

        if (act === "hapus_utang") {
          const matched = findDebt();
          if (!matched) return { success: false, error: "Catatan utang tidak ditemukan." };
          await db.execute({
            sql: "DELETE FROM debts WHERE id = ? AND LOWER(user_email) = LOWER(?)",
            args: [String(matched.id), userEmail],
          });
          const deletedDebt = { id: String(matched.id), name: String(matched.name) };
          executedActions.push({ action: "debt_delete", debt: deletedDebt });
          return { success: true, deletedDebt };
        }

        return { success: false, error: `Aksi manage_debts tidak dikenal: ${act}` };
      }

      // 4. manage_targets_budget
      if (callName === "manage_targets_budget") {
        const act = String(args.action || "").toLowerCase();
        const goalsRows = (await db.execute({ sql: "SELECT * FROM goals WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] })).rows || [];
        const findGoal = () => {
          const q = String(args.id || args.target_name || "").trim();
          if (!q) return null;
          const ql = q.toLowerCase();
          return (
            goalsRows.find((g: any) => String(g.id) === q || String(g.nama || g.name || "").toLowerCase() === ql) ||
            goalsRows.find((g: any) => {
              const gn = String(g.nama || g.name || "").toLowerCase();
              return gn.includes(ql) || ql.includes(gn);
            }) ||
            null
          );
        };

        if (act === "add_target") {
          const name = String(args.target_name || args.new_name || "").trim().slice(0, 60);
          const price = parseFlexibleNominal(args.price || args.nominal);
          if (!name || price <= 0) return { success: false, error: "Nama dan harga target impian wajib diisi (> 0)." };
          const id = `goal_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
          await db.execute({
            sql: "INSERT INTO goals (id, user_email, name, price, nama, harga, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            args: [id, userEmail, name, price, name, price, new Date().toISOString()],
          });
          executedActions.push({ action: "target_update", target: { id, name, price }, label: `Target Impian ditambah: ${name}` });
          return { success: true, target: { id, nama: name, harga: price } };
        }

        if (act === "edit_target") {
          const matched = findGoal();
          if (!matched) return { success: false, error: `Target Impian "${args.id || args.target_name}" tidak ditemukan.` };
          const nextName = String(args.new_name || matched.nama || matched.name || "").trim().slice(0, 60);
          const nextPrice = args.price !== undefined || args.nominal !== undefined
            ? parseFlexibleNominal(args.price ?? args.nominal)
            : Number(matched.harga || matched.price || 0);
          if (!nextName || nextPrice <= 0) return { success: false, error: "Nama dan harga target tidak valid." };
          await db.execute({
            sql: "UPDATE goals SET name = ?, nama = ?, price = ?, harga = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
            args: [nextName, nextName, nextPrice, nextPrice, matched.id, userEmail],
          });
          executedActions.push({ action: "target_update", target: { id: matched.id, name: nextName, price: nextPrice }, label: `Target Impian diperbarui: ${nextName}` });
          return { success: true, target: { id: matched.id, nama: nextName, harga: nextPrice } };
        }

        if (act === "installment_target") {
          const matched = findGoal();
          const targetName = matched ? String(matched.nama || matched.name) : String(args.target_name || "").trim();
          const nominal = parseFlexibleNominal(args.nominal || args.price);
          if (!targetName || nominal <= 0) return { success: false, error: "Nama target dan nominal cicilan wajib valid." };
          let resolvedWalletId: string | null = null;
          let resolvedWalletName: string | null = null;
          if (args.wallet) {
            const latestState = await getUserWalletsAndPockets(db, userEmail);
            const matchedW = resolveWalletFuzzy(args.wallet, latestState.wallets);
            if (matchedW) {
              resolvedWalletId = matchedW.id;
              resolvedWalletName = matchedW.name;
            }
          }
          const txId = `nyicil_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
          const recordedAt = new Date().toISOString();
          const desc = `Cicilan Impian: ${targetName}`;
          await db.execute({
            sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id) VALUES (?, ?, ?, 'expense', 'Target Impian', ?, ?, ?, ?)",
            args: [txId, userEmail, nominal, desc, clientLocalDate, recordedAt, resolvedWalletId],
          });
          const streakInfo = await syncUserStreakInDB(db, userEmail, true, clientLocalDate);
          const txObj = {
            id: txId, nominal, jenis: "pengeluaran", kategori: "Target Impian",
            catatan: desc, tanggal: clientLocalDate, recorded_at: recordedAt, icon: "🎯",
            wallet_id: resolvedWalletId, wallet_name: resolvedWalletName,
          };
          executedActions.push({ action: "add", transaction: txObj, streakInfo });
          return { success: true, transaction: txObj };
        }

        if (act === "delete_target") {
          const matched = findGoal();
          if (!matched) return { success: false, error: `Target Impian "${args.id || args.target_name}" tidak ditemukan.` };
          await db.execute({ sql: "DELETE FROM goals WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [matched.id, userEmail] });
          executedActions.push({ action: "target_update", target: { id: matched.id, name: matched.nama || matched.name }, label: `Target Impian dihapus: ${matched.nama || matched.name}` });
          return { success: true, deletedTargetId: matched.id };
        }

        if (act === "delete_all_targets") {
          return queueBulkConfirmation(
            language === "en" ? "Delete All Dream Targets?" : "Hapus Semua Target Impian?",
            language === "en"
              ? `All ${goalsRows.length} Dream Targets will be deleted (1-step Undo snapshot saved).`
              : `Seluruh ${goalsRows.length} Target Impian akan dihapus (snapshot Undo 1 klik disiapkan).`,
            { deleteGoals: true }
          );
        }

        if (act === "update_budget") {
          const income = parseFlexibleNominal(args.total_income ?? 0);
          const l50 = args.limit_50 !== undefined ? parseFlexibleNominal(args.limit_50) : Math.round(income * 0.5);
          const l30 = args.limit_30 !== undefined ? parseFlexibleNominal(args.limit_30) : Math.round(income * 0.3);
          const l20 = args.limit_20 !== undefined ? parseFlexibleNominal(args.limit_20) : Math.round(income * 0.2);
          const mode = args.active_mode === "custom_budget" ? "custom_budget" : "formula_50_30_20";
          await db.execute({
            sql: `INSERT INTO budgets (id, user_email, total_income, limit_50, limit_30, limit_20, active_mode)
                  VALUES (?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT(id) DO UPDATE SET total_income = excluded.total_income, limit_50 = excluded.limit_50, limit_30 = excluded.limit_30, limit_20 = excluded.limit_20, active_mode = excluded.active_mode`,
            args: [userEmail, userEmail, income, l50, l30, l20, mode],
          });
          executedActions.push({ action: "budget_update", budget: { total_income: income, limit_50: l50, limit_30: l30, limit_20: l20, active_mode: mode }, label: "Smart Budget diperbarui" });
          return { success: true, budget: { total_income: income, limit_50: l50, limit_30: l30, limit_20: l20, active_mode: mode } };
        }

        if (act === "reset_budget") {
          return queueBulkConfirmation(
            language === "en" ? "Reset Smart Budget?" : "Reset Smart Budget?",
            language === "en"
              ? "Your Smart Budget and custom budget plan will be cleared (1-step Undo snapshot saved)."
              : "Pengaturan Smart Budget & Custom Plan akan direset (snapshot Undo 1 klik disiapkan).",
            { resetBudgets: true }
          );
        }

        return { success: false, error: `Aksi manage_targets_budget tidak dikenal: ${act}` };
      }

      // 5. transfer_funds (2-way + optional admin_fee)
      if (callName === "transfer_funds") {
        const nominal = parseFlexibleNominal(args.nominal);
        const adminFee = Math.max(0, parseFlexibleNominal(args.admin_fee || 0));
        if (nominal <= 0) return { success: false, error: "Nominal transfer harus lebih dari 0." };
        const latestState = await getUserWalletsAndPockets(db, userEmail);
        const resolveAccount = (raw: any): { type: "wallet" | "pocket"; item: any } | null => {
          const w = resolveWalletFuzzy(raw, latestState.wallets);
          const p = resolvePocketFuzzy(raw, latestState.pockets);
          const text = String(raw || "").trim().toLowerCase();
          if (w && String(w.name).toLowerCase() === text) return { type: "wallet", item: w };
          if (p && String(p.name).toLowerCase() === text) return { type: "pocket", item: p };
          if (w) return { type: "wallet", item: w };
          if (p) return { type: "pocket", item: p };
          return null;
        };

        const src = resolveAccount(args.from_account);
        const dst = resolveAccount(args.to_account);
        if (!src) return { success: false, error: `Akun asal "${args.from_account}" tidak ditemukan.` };
        if (!dst) return { success: false, error: `Akun tujuan "${args.to_account}" tidak ditemukan.` };
        if (src.type === dst.type && src.item.id === dst.item.id) return { success: false, error: "Akun asal dan tujuan tidak boleh sama." };
        if (src.type === "pocket" && dst.type === "pocket") return { success: false, error: "Transfer langsung antar Kantong Masa Depan belum didukung. Gunakan Dompet Aktif sebagai perantara." };

        const available = src.type === "wallet" ? Number(src.item.current_balance || 0) : Number(src.item.balance || 0);
        const totalNeeded = nominal + adminFee;
        if (totalNeeded > available) {
          return {
            success: false,
            error: `Saldo ${src.item.name} tidak cukup (butuh Rp ${totalNeeded.toLocaleString("id-ID")}, tersedia Rp ${available.toLocaleString("id-ID")}).`,
          };
        }

        const createdAt = new Date().toISOString();
        let feeTx: any = null;
        const recordAdminFee = async (walletIdForFee: string | null) => {
          if (adminFee <= 0) return;
          const feeId = `fee_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
          const feeDesc = "Biaya admin/pajak transfer";
          await db.execute({
            sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id) VALUES (?, ?, ?, 'expense', 'Lainnya', ?, ?, ?, ?)",
            args: [feeId, userEmail, adminFee, feeDesc, clientLocalDate, createdAt, walletIdForFee],
          });
          feeTx = {
            id: feeId, nominal: adminFee, jenis: "pengeluaran", kategori: "Lainnya",
            catatan: feeDesc, tanggal: clientLocalDate, recorded_at: createdAt, icon: "📦", wallet_id: walletIdForFee,
          };
        };

        if (src.type === "wallet" && dst.type === "wallet") {
          const id = `tr_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
          const note = String(args.note || `Transfer ${src.item.name} → ${dst.item.name}`).trim().slice(0, 140);
          await db.execute({
            sql: "INSERT INTO wallet_transfers (id, user_email, from_wallet_id, to_wallet_id, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            args: [id, userEmail, src.item.id, dst.item.id, nominal, note, createdAt],
          });
          await recordAdminFee(src.item.id);
          const transferRecord = {
            id, from_wallet_id: src.item.id, from_wallet_name: src.item.name,
            to_wallet_id: dst.item.id, to_wallet_name: dst.item.name,
            amount: nominal, admin_fee: adminFee, note, created_at: createdAt,
          };
          executedActions.push({ action: "transfer", transfer: transferRecord });
          if (feeTx) executedActions.push({ action: "add", transaction: feeTx });
          return { success: true, mode: "wallet_to_wallet", transfer: transferRecord, feeTransaction: feeTx };
        }

        const isToPocket = src.type === "wallet" && dst.type === "pocket";
        const walletItem = isToPocket ? src.item : dst.item;
        const pocketItem = isToPocket ? dst.item : src.item;
        const direction = isToPocket ? "in" : "out";
        const pocketDelta = isToPocket ? nominal : -(nominal + adminFee);
        const nextBal = Number(pocketItem.balance || 0) + pocketDelta;
        const mvId = `pmv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
        const note = String(
          args.note || (isToPocket ? `Transfer ${walletItem.name} → ${pocketItem.name}` : `Tarik ${pocketItem.name} → ${walletItem.name}`)
        ).trim().slice(0, 140);
        await db.execute({ sql: "UPDATE future_pockets SET balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [nextBal, pocketItem.id, userEmail] });
        await db.execute({
          sql: "INSERT INTO pocket_movements (id, user_email, pocket_id, wallet_id, direction, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          args: [mvId, userEmail, pocketItem.id, walletItem.id, direction, nominal, note, createdAt],
        });
        await recordAdminFee(isToPocket ? walletItem.id : null);
        const pocketMove = {
          id: mvId, pocket_id: pocketItem.id, pocket_name: pocketItem.name, pocket_icon: pocketItem.icon,
          wallet_id: walletItem.id, wallet_name: walletItem.name, direction, amount: nominal, admin_fee: adminFee, new_balance: nextBal,
        };
        executedActions.push({ action: "pocket_move", movement: pocketMove });
        if (feeTx) executedActions.push({ action: "add", transaction: feeTx });
        return { success: true, mode: isToPocket ? "wallet_to_pocket" : "pocket_to_wallet", movement: pocketMove, feeTransaction: feeTx };
      }

      // 6. reset_all_finances (always routes to fast confirmation card with 1-step Undo snapshot)
      if (callName === "reset_all_finances") {
        const hasAnyExplicitFlag = [
          "delete_transactions",
          "delete_wallets",
          "reset_wallet_balances",
          "delete_pockets",
          "reset_pocket_balances",
          "delete_debts",
          "delete_targets",
          "reset_budgets",
        ].some((k) => args[k] !== undefined);

        const payload = hasAnyExplicitFlag
          ? {
              deleteTransactions: Boolean(args.delete_transactions),
              deleteWallets: Boolean(args.delete_wallets),
              resetWalletBalances: Boolean(args.reset_wallet_balances),
              deletePockets: Boolean(args.delete_pockets),
              resetPocketBalances: Boolean(args.reset_pocket_balances),
              deleteDebts: Boolean(args.delete_debts),
              deleteGoals: Boolean(args.delete_targets),
              resetBudgets: Boolean(args.reset_budgets),
            }
          : {
              deleteTransactions: true,
              deleteWallets: true,
              resetWalletBalances: false,
              deletePockets: true,
              resetPocketBalances: false,
              deleteDebts: true,
              deleteGoals: true,
              resetBudgets: true,
            };

        const items = buildBulkSummaryParts(payload);

        return queueBulkConfirmation(
          language === "en" ? "Confirm Full Financial Reset?" : "Konfirmasi Reset & Hapus?",
          String(args.summary || (items.length > 0
            ? (language === "en" ? `Will reset/delete: ${items.join(", ")}.` : `Akan memproses: ${items.join(", ")}.`)
            : (language === "en" ? "Selected financial data will be reset." : "Data keuangan terpilih akan direset."))),
          payload
        );
      }

      // 7. get_wallets
      if (callName === "get_wallets") {
        const latestState = await getUserWalletsAndPockets(db, userEmail);
        return {
          success: true,
          wallets: latestState.wallets.map((w: any) => ({
            id: w.id, name: w.name, color_preset: w.color_preset,
            initial_balance: w.initial_balance, current_balance: w.current_balance,
          })),
          totalWalletsBalance: latestState.wallets.reduce((sum: number, w: any) => sum + Number(w.current_balance || 0), 0),
          futurePockets: latestState.pockets.map((p: any) => ({
            id: p.id, name: p.name, icon: p.icon, balance: p.balance,
          })),
        };
      }

      // 8. get_financial_summary
      if (callName === "get_financial_summary") {
        const period = ["daily", "weekly", "monthly", "custom"].includes(args.period) ? args.period : "monthly";
        const refRaw = String(args.date || clientLocalDate).trim();
        const refDate = /^\d{4}-\d{2}-\d{2}$/.test(refRaw) ? refRaw : clientLocalDate;
        const refMonth = /^\d{4}-\d{2}/.test(refRaw) ? refRaw.slice(0, 7) : clientLocalDate.slice(0, 7);

        const resTx = await db.execute({
          sql: "SELECT * FROM transactions WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at DESC",
          args: [userEmail],
        });
        const rows = resTx.rows || [];
        let filtered = rows;
        if (period === "daily") {
          filtered = rows.filter((r: any) => String(r.created_at || "").split("T")[0] === refDate);
        } else if (period === "weekly") {
          const [ry, rm, rd] = refDate.split("-").map(Number);
          const endDt = new Date(Date.UTC(ry, rm - 1, rd));
          const startDt = new Date(endDt.getTime() - 6 * 86400000);
          const startStr = startDt.toISOString().slice(0, 10);
          filtered = rows.filter((r: any) => {
            const d = String(r.created_at || "").split("T")[0];
            return d >= startStr && d <= refDate;
          });
        } else if (period === "monthly") {
          filtered = rows.filter((r: any) => String(r.created_at || "").startsWith(refMonth));
        } else if (period === "custom" && args.date) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(refRaw)) {
            filtered = rows.filter((r: any) => String(r.created_at || "").split("T")[0] === refRaw);
          } else if (/^\d{4}-\d{2}$/.test(refRaw)) {
            filtered = rows.filter((r: any) => String(r.created_at || "").startsWith(refRaw));
          }
        }

        let periodIncome = 0;
        let periodExpense = 0;
        const expenseByCategory: Record<string, number> = {};
        const incomeByCategory: Record<string, number> = {};
        for (const r of filtered) {
          const amt = Number(r.amount) || 0;
          const cat = String(r.category || "Lainnya");
          if (r.type === "income") {
            periodIncome += amt;
            incomeByCategory[cat] = (incomeByCategory[cat] || 0) + amt;
          } else {
            periodExpense += amt;
            expenseByCategory[cat] = (expenseByCategory[cat] || 0) + amt;
          }
        }

        const latestActiveRows = filterDbTransactionsByActiveCycle(rows, resetSettings);
        const curIncome = latestActiveRows.filter((r: any) => r.type === "income").reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0);
        const curExpense = latestActiveRows.filter((r: any) => r.type === "expense").reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0);

        const [bRes, pRes, gRes, wLatest] = await Promise.all([
          db.execute({ sql: "SELECT * FROM budgets WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
          db.execute({ sql: "SELECT * FROM budget_plans WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
          db.execute({ sql: "SELECT * FROM goals WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
          getUserWalletsAndPockets(db, userEmail),
        ]);

        return {
          success: true,
          period,
          referenceDate: period === "monthly" ? refMonth : refDate,
          totalPemasukan: periodIncome,
          totalPengeluaran: periodExpense,
          selisih: periodIncome - periodExpense,
          transactionCount: filtered.length,
          expenseByCategory,
          incomeByCategory,
          saldoAktifSiklusSaatIni: curIncome - curExpense,
          wallets: wLatest.wallets.map((w: any) => ({ id: w.id, name: w.name, balance: w.current_balance })),
          futurePockets: wLatest.pockets.map((p: any) => ({ id: p.id, name: p.name, icon: p.icon, balance: p.balance })),
          monthlyResetCycle: resetSettings,
          smartBudget: bRes.rows[0] || null,
          customBudgetPlan: pRes.rows[0] || null,
          dreamTargets: (gRes.rows || []).map((g: any) => ({
            id: g.id,
            nama: g.nama || g.name,
            harga: Number(g.harga || g.price) || 0,
          })),
        };
      }

      return { error: `Tool tidak dikenal: ${callName}` };
    };

    // Typo-tolerant combined bulk intent parser
    const damerauLevenshtein = (a: string, b: string): number => {
      if (a === b) return 0;
      const al = a.length;
      const bl = b.length;
      if (Math.abs(al - bl) > 2) return 99;
      const dp: number[][] = Array.from({ length: al + 1 }, () => Array(bl + 1).fill(0));
      for (let i = 0; i <= al; i++) dp[i][0] = i;
      for (let j = 0; j <= bl; j++) dp[0][j] = j;
      for (let i = 1; i <= al; i++) {
        for (let j = 1; j <= bl; j++) {
          const cost = a[i - 1] === b[j - 1] ? 0 : 1;
          dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
          if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
            dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
          }
        }
      }
      return dp[al][bl];
    };

    const normalizeTypoWord = (w: string) => w.replace(/([a-z])\1+/g, "$1");

    const hasFuzzyToken = (tokens: string[], candidates: string[]) => {
      for (const rawTok of tokens) {
        if (!rawTok) continue;
        const collapsed = normalizeTypoWord(rawTok);
        for (const cand of candidates) {
          if (rawTok === cand || collapsed === cand) return true;
          if (cand.length >= 4 && rawTok.length >= 3) {
            if (damerauLevenshtein(rawTok, cand) <= 1 || damerauLevenshtein(collapsed, cand) <= 1) {
              return true;
            }
          }
        }
      }
      return false;
    };

    const extractCombinedBulkFlags = (rawMessage: string): { isFullReset: boolean; bulkFlags: Record<string, boolean> } => {
      const cleaned = String(rawMessage || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s,&+]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!cleaned) return { isFullReset: false, bulkFlags: {} };

      const rawLower = String(rawMessage || "").toLowerCase();
      const flexibleFullResetRegex = /(riset|reset|hapus|nolkan|ulang\w*).*(semua\w*|semjanya|awal|keuangan|data|0)/i;
      const reverseFullResetRegex = /(semua\w*|semjanya|keuangan|data).*(riset|reset|hapus|nolkan|ulang\w*|kosongkan|bersihkan)/i;
      if (flexibleFullResetRegex.test(rawLower) || reverseFullResetRegex.test(rawLower) || /\b(mulai\s+dari\s+(awal|nol|0)|reset\s+(total|all)|ulanaaga)\b/i.test(rawLower)) {
        // Check if user specified ONLY narrow targets without mentioning general reset keywords
        const mentionsGeneral = /\b(keuangan|finansial|finance|data|awal|nol|0|akun|semuanya|semjanya|ulanaaga)\b/i.test(rawLower) ||
          /^(?:riset|reset|hapus|nolkan|ulang\w*)\s+(?:semua\w*|semjanya|total|all)$/i.test(cleaned);
        const mentionsNarrowOnly =
          !mentionsGeneral &&
          /\b(dompet|wallet|rekening|kantong|pocket|utang|hutang|transaksi|riwayat|target|impian|budget|anggaran)\b/i.test(rawLower);

        if (!mentionsNarrowOnly) {
          return {
            isFullReset: true,
            bulkFlags: {
              deleteTransactions: true,
              deleteWallets: true,
              deletePockets: true,
              deleteDebts: true,
              deleteGoals: true,
              resetBudgets: true,
            },
          };
        }
      }

      const allTokens = cleaned.split(/[\s,&+]+/).filter(Boolean);
      const hasBulkQuantifier = hasFuzzyToken(allTokens, ["semua", "semuanya", "seluruh", "all", "total", "habis", "awal"]);
      const hasGlobalDelete = hasFuzzyToken(allTokens, ["hapus", "delete", "buang", "bersihkan", "kosongkan", "musnahkan"]);
      const hasGlobalReset = hasFuzzyToken(allTokens, ["reset", "riset", "nolkan", "set0", "ulang", "ulanaaga"]);

      if (!hasBulkQuantifier && !(/^reset\s+(total|semua|all)$/i.test(cleaned))) {
        return { isFullReset: false, bulkFlags: {} };
      }
      if (!hasGlobalDelete && !hasGlobalReset) {
        return { isFullReset: false, bulkFlags: {} };
      }

      const isFullFinances =
        hasFuzzyToken(allTokens, ["keuangan", "finansial", "finance", "akun"]) ||
        (/^reset\s+(total|semua|all)$/i.test(cleaned)) ||
        ((hasGlobalDelete || hasGlobalReset) && hasFuzzyToken(allTokens, ["data", "awal"]) && hasBulkQuantifier);

      if (isFullFinances) {
        return {
          isFullReset: true,
          bulkFlags: {
            deleteTransactions: true,
            deleteWallets: true,
            deletePockets: true,
            deleteDebts: true,
            deleteGoals: true,
            resetBudgets: true,
          },
        };
      }

      const clauses = cleaned.split(/(?:\s+(?:dan|serta|sama|plus|&|\+)\s+|,)/).map((c) => c.trim()).filter(Boolean);
      let activeVerb: "delete" | "reset" = hasGlobalDelete ? "delete" : "reset";
      const bulkFlags: Record<string, boolean> = {};

      for (const clause of clauses) {
        const cTokens = clause.split(/\s+/).filter(Boolean);
        const clauseDelete = hasFuzzyToken(cTokens, ["hapus", "delete", "buang", "bersihkan", "kosongkan", "musnahkan"]);
        const clauseReset = hasFuzzyToken(cTokens, ["reset", "riset", "nolkan"]);
        if (clauseDelete) activeVerb = "delete";
        else if (clauseReset) activeVerb = "reset";

        const hasSaldo = hasFuzzyToken(cTokens, ["saldo", "balance", "uang", "duit"]);
        const hasWalletTarget = hasFuzzyToken(cTokens, ["dompet", "wallet", "rekening"]);
        const hasPocketTarget =
          hasFuzzyToken(cTokens, ["kantong", "pocket", "masadepan"]) ||
          (/\bmasa\s*depan\b/i.test(clause) || /\bmssa?\s*dpan\b/i.test(clause));
        const hasTxTarget = hasFuzzyToken(cTokens, ["transaksi", "transaction", "riwayat", "pengeluaran", "pemasukan", "mutasi"]);
        const hasDebtTarget = hasFuzzyToken(cTokens, ["utang", "hutang", "kewajiban", "cicilan"]);
        const hasTargetImpian = hasFuzzyToken(cTokens, ["target", "impian", "wishlist", "goal"]);
        const hasBudgetTarget = hasFuzzyToken(cTokens, ["budget", "anggaran"]);

        if (hasWalletTarget) {
          if (activeVerb === "reset" || (hasSaldo && !clauseDelete)) {
            if (!bulkFlags.deleteWallets) bulkFlags.resetWalletBalances = true;
          } else {
            bulkFlags.deleteWallets = true;
            delete bulkFlags.resetWalletBalances;
          }
        }
        if (hasPocketTarget) {
          if (activeVerb === "reset" || (hasSaldo && !clauseDelete)) {
            if (!bulkFlags.deletePockets) bulkFlags.resetPocketBalances = true;
          } else {
            bulkFlags.deletePockets = true;
            delete bulkFlags.resetPocketBalances;
          }
        }
        if (hasTxTarget) bulkFlags.deleteTransactions = true;
        if (hasDebtTarget) bulkFlags.deleteDebts = true;
        if (hasTargetImpian) bulkFlags.deleteGoals = true;
        if (hasBudgetTarget) bulkFlags.resetBudgets = true;
      }

      return { isFullReset: false, bulkFlags };
    };

    // Local deterministic command parser for CRUD, transfers, and bulk resets
    const tryExecuteLocalCommand = async (rawMessage: string): Promise<{ handled: boolean; reply: string }> => {
      const msg = String(rawMessage || "").trim();
      const lower = msg.toLowerCase();
      if (!msg) return { handled: false, reply: "" };

      const { isFullReset, bulkFlags } = extractCombinedBulkFlags(msg);

      if (isFullReset) {
        await executeToolCall("reset_all_finances", {
          delete_transactions: true,
          delete_wallets: true,
          delete_pockets: true,
          delete_debts: true,
          delete_targets: true,
          reset_budgets: true,
        });
        return {
          handled: true,
          reply: language === "en"
            ? "Ready! Confirm the full reset on the card below (includes 1-click Undo)."
            : "Siap! Silakan konfirmasi reset penuh pada kartu di bawah (tersedia Undo 1 klik).",
        };
      }

      const bulkLabels = buildBulkSummaryParts(bulkFlags);
      if (bulkLabels.length > 0) {
        queueBulkConfirmation(
          language === "en" ? "Confirm Reset / Delete?" : "Konfirmasi Reset & Hapus?",
          language === "en"
            ? `Will process: ${bulkLabels.join(", ")} (1-click Undo snapshot saved).`
            : `Akan memproses: ${bulkLabels.join(", ")} (snapshot Undo 1 klik disiapkan).`,
          bulkFlags
        );
        return {
          handled: true,
          reply: language === "en"
            ? `Ready! Confirm below to process:\n${bulkLabels.map((l) => `- **${l}**`).join("\n")}`
            : `Siap! Konfirmasi pada kartu di bawah untuk memproses:\n${bulkLabels.map((l) => `- **${l}**`).join("\n")}`,
        };
      }

      // 2. 2-way Transfer command: transfer/pindah/kirim 100rb dari BCA ke GoPay [admin 2500]
      const transferMatch = msg.match(/(?:transfer|pindah(?:kan)?|kirim|alokasi(?:kan)?|tarik)\s+(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|m|rb|ribu|k)?)\s+dari\s+(.+?)\s+ke\s+(.+?)(?:\s+(?:admin|biaya|pajak|fee)\s+(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|m|rb|ribu|k)?))?$/i);
      if (transferMatch) {
        const nominal = parseFlexibleNominal(transferMatch[1]);
        const fromAcc = transferMatch[2].trim();
        const toAcc = transferMatch[3].trim();
        const adminFee = transferMatch[4] ? parseFlexibleNominal(transferMatch[4]) : 0;
        const toolArgs = { from_account: fromAcc, to_account: toAcc, nominal, admin_fee: adminFee };
        if (requireApproval) {
          queueApprovalItem("transfer_funds", toolArgs);
          return {
            handled: true,
            reply: language === "en"
              ? `Please review and tap **Iya** to transfer Rp ${nominal.toLocaleString("id-ID")} from ${fromAcc} to ${toAcc}.`
              : `Silakan periksa dan tekan **Iya** untuk mentransfer Rp ${nominal.toLocaleString("id-ID")} dari ${fromAcc} ke ${toAcc}.`,
          };
        }
        const result: any = await executeToolCall("transfer_funds", toolArgs);
        if (!result?.success) {
          return { handled: true, reply: `⚠️ ${result?.error || "Gagal melakukan transfer."}` };
        }
        return {
          handled: true,
          reply: language === "en"
            ? `Transfer of Rp ${nominal.toLocaleString("id-ID")} from ${fromAcc} to ${toAcc} completed!`
            : `Berhasil! Transfer Rp ${nominal.toLocaleString("id-ID")} dari ${fromAcc} ke ${toAcc}${adminFee > 0 ? ` (biaya admin Rp ${adminFee.toLocaleString("id-ID")})` : ""} sudah diproses.`,
        };
      }

      // 3. Create / Delete / Reset Single Wallet
      const createWalletMatch = msg.match(/(?:buat|tambah|bikin|create|add)\s+(?:dompet|wallet)\s+(.+?)(?:\s+(?:saldo|balance|awal)\s+(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|m|rb|ribu|k)?))?$/i);
      if (createWalletMatch) {
        const name = createWalletMatch[1].replace(/\b(baru|aktif|new)\b/gi, "").trim();
        const initBal = createWalletMatch[2] ? parseFlexibleNominal(createWalletMatch[2]) : 0;
        const toolArgs = { action: "create", name, initial_balance: initBal };
        if (requireApproval) {
          queueApprovalItem("manage_wallets", toolArgs);
          return {
            handled: true,
            reply: language === "en"
              ? `Tap **Iya** below to create wallet **${name}**.`
              : `Silakan tekan **Iya** di bawah untuk membuat dompet **${name}**.`,
          };
        }
        const result: any = await executeToolCall("manage_wallets", toolArgs);
        return {
          handled: true,
          reply: result?.success
            ? `Dompet **${result.wallet.name}** berhasil dibuat dengan saldo awal Rp ${Number(result.wallet.initial_balance || 0).toLocaleString("id-ID")}.`
            : `⚠️ ${result?.error || "Gagal membuat dompet."}`,
        };
      }
      const resetWalletMatch = msg.match(/(?:reset|nolkan)\s+(?:saldo\s+)?(?:dompet|wallet)\s+(.+)$/i);
      if (resetWalletMatch) {
        const wName = resetWalletMatch[1].trim();
        const toolArgs = { action: "reset_balance", name: wName };
        if (requireApproval) {
          queueApprovalItem("manage_wallets", toolArgs);
          return {
            handled: true,
            reply: language === "en"
              ? `Tap **Iya** below to reset wallet **${wName}** balance to Rp 0.`
              : `Silakan tekan **Iya** di bawah untuk mereset saldo dompet **${wName}** ke Rp 0.`,
          };
        }
        const result: any = await executeToolCall("manage_wallets", toolArgs);
        return {
          handled: true,
          reply: result?.success
            ? `Saldo dompet **${result.wallet.name}** berhasil direset ke Rp 0.`
            : `⚠️ ${result?.error || "Dompet tidak ditemukan."}`,
        };
      }
      const deleteWalletMatch = msg.match(/(?:hapus|delete)\s+(?:dompet|wallet)\s+(.+)$/i);
      if (deleteWalletMatch) {
        const wName = deleteWalletMatch[1].trim();
        const toolArgs = { action: "delete", name: wName };
        if (requireApproval) {
          queueApprovalItem("manage_wallets", toolArgs);
          return {
            handled: true,
            reply: language === "en"
              ? `Tap **Iya** below to delete wallet **${wName}**.`
              : `Silakan tekan **Iya** di bawah untuk menghapus dompet **${wName}**.`,
          };
        }
        const result: any = await executeToolCall("manage_wallets", toolArgs);
        return {
          handled: true,
          reply: result?.success
            ? `Dompet **${result.deletedWallet.name}** berhasil dihapus.`
            : `⚠️ ${result?.error || "Dompet tidak ditemukan."}`,
        };
      }

      // 4. Create / Delete / Reset Single Pocket
      const createPocketMatch = msg.match(/(?:buat|tambah|bikin|create|add)\s+(?:kantong|pocket)\s+(.+)$/i);
      if (createPocketMatch) {
        const pocketName = createPocketMatch[1].replace(/\b(baru|masa depan|new)\b/gi, "").trim();
        const toolArgs = { action: "create", pocket_name: pocketName };
        if (requireApproval) {
          queueApprovalItem("manage_pockets", toolArgs);
          return {
            handled: true,
            reply: language === "en"
              ? `Tap **Iya** below to create pocket **${pocketName}**.`
              : `Silakan tekan **Iya** di bawah untuk membuat kantong **${pocketName}**.`,
          };
        }
        const result: any = await executeToolCall("manage_pockets", toolArgs);
        return {
          handled: true,
          reply: result?.success
            ? `Kantong **${result.pocket.name}** berhasil dibuat.`
            : `⚠️ ${result?.error || "Gagal membuat kantong."}`,
        };
      }
      const resetPocketMatch = msg.match(/(?:reset|nolkan)\s+(?:saldo\s+)?(?:kantong|pocket)\s+(.+)$/i);
      if (resetPocketMatch) {
        const pName = resetPocketMatch[1].trim();
        const toolArgs = { action: "reset_balance", pocket_name: pName };
        if (requireApproval) {
          queueApprovalItem("manage_pockets", toolArgs);
          return {
            handled: true,
            reply: language === "en"
              ? `Tap **Iya** below to reset pocket **${pName}** balance to Rp 0.`
              : `Silakan tekan **Iya** di bawah untuk mereset saldo kantong **${pName}** ke Rp 0.`,
          };
        }
        const result: any = await executeToolCall("manage_pockets", toolArgs);
        return {
          handled: true,
          reply: result?.success
            ? `Saldo kantong **${result.pocket.name}** berhasil direset ke Rp 0.`
            : `⚠️ ${result?.error || "Kantong tidak ditemukan."}`,
        };
      }
      const deletePocketMatch = msg.match(/(?:hapus|delete)\s+(?:kantong|pocket)\s+(.+)$/i);
      if (deletePocketMatch) {
        const pName = deletePocketMatch[1].trim();
        const toolArgs = { action: "delete", pocket_name: pName };
        if (requireApproval) {
          queueApprovalItem("manage_pockets", toolArgs);
          return {
            handled: true,
            reply: language === "en"
              ? `Tap **Iya** below to delete pocket **${pName}**.`
              : `Silakan tekan **Iya** di bawah untuk menghapus kantong **${pName}**.`,
          };
        }
        const result: any = await executeToolCall("manage_pockets", toolArgs);
        return {
          handled: true,
          reply: result?.success
            ? `Kantong **${result.deletedPocket.name}** berhasil dihapus.`
            : `⚠️ ${result?.error || "Kantong tidak ditemukan."}`,
        };
      }

      // 5. List Wallets & Pockets
      if (/(lihat|daftar|cek|list|tampilkan|show)\s+(semua\s+)?(dompet|wallet|kantong|pocket|saldo)/i.test(lower)) {
        const result: any = await executeToolCall("get_wallets", {});
        const wText = (result.wallets || []).map((w: any) => `- ${w.name}: Rp ${Number(w.current_balance || 0).toLocaleString("id-ID")}`).join("\n");
        const pText = (result.futurePockets || []).map((p: any) => `- ${p.icon} ${p.name}: Rp ${Number(p.balance || 0).toLocaleString("id-ID")}`).join("\n");
        return {
          handled: true,
          reply: `**Dompet Aktif:**\n${wText || "- Belum ada dompet"}\n\n**Kantong Masa Depan:**\n${pText || "- Belum ada kantong"}`,
        };
      }

      // 5b. Debt commands (utang ke Budi 50rb / cicil utang Budi 20rb / hapus utang Budi)
      const payDebtMatch = msg.match(/^(?:cicil|bayar|lunasi)\s+(?:utang|hutang)\s+(.+?)\s+(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|m|rb|ribu|k)?)(?:\s+(?:pakai|dari|via|di)\s+(.+))?$/i);
      if (payDebtMatch) {
        const debtName = payDebtMatch[1].trim();
        const nominal = parseFlexibleNominal(payDebtMatch[2]);
        const walletRef = payDebtMatch[3]?.trim();
        if (nominal > 0) {
          const toolArgs = { action: "cicil_utang", name: debtName, nominal, wallet: walletRef || undefined };
          if (requireApproval) {
            queueApprovalItem("manage_debts", toolArgs);
            return {
              handled: true,
              reply: language === "en"
                ? `Tap **Iya** below to pay Rp ${nominal.toLocaleString("id-ID")} towards debt **${debtName}**.`
                : `Silakan tekan **Iya** di bawah untuk mencicil utang **${debtName}** sebesar Rp ${nominal.toLocaleString("id-ID")}.`,
            };
          }
          const result: any = await executeToolCall("manage_debts", toolArgs);
          return {
            handled: true,
            reply: result?.success
              ? `Cicilan utang **${result.debt.name}** sebesar **Rp ${Number(result.paid).toLocaleString("id-ID")}** tercatat${result.wallet_name ? ` (dari ${result.wallet_name})` : ""}. Sisa utang: **Rp ${Number(result.debt.remaining_amount).toLocaleString("id-ID")}**.`
              : `⚠️ ${result?.error || "Catatan utang tidak ditemukan."}`,
          };
        }
      }

      const deleteDebtMatch = msg.match(/^(?:hapus|delete)\s+(?:utang|hutang)\s+(.+)$/i);
      if (deleteDebtMatch) {
        const dName = deleteDebtMatch[1].trim();
        const toolArgs = { action: "hapus_utang", name: dName };
        if (requireApproval) {
          queueApprovalItem("manage_debts", toolArgs);
          return {
            handled: true,
            reply: language === "en"
              ? `Tap **Iya** below to delete debt **${dName}**.`
              : `Silakan tekan **Iya** di bawah untuk menghapus catatan utang **${dName}**.`,
          };
        }
        const result: any = await executeToolCall("manage_debts", toolArgs);
        return {
          handled: true,
          reply: result?.success
            ? `Catatan utang **${result.deletedDebt.name}** berhasil dihapus.`
            : `⚠️ ${result?.error || "Catatan utang tidak ditemukan."}`,
        };
      }

      const addDebtMatch = msg.match(/^(?:catat|tambah|ada)?\s*(?:utang|hutang)\s+(?:ke|sama|di|untuk)?\s*(.+?)\s+(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|m|rb|ribu|k)?)$/i);
      if (addDebtMatch) {
        const debtName = addDebtMatch[1].trim();
        const nominal = parseFlexibleNominal(addDebtMatch[2]);
        if (debtName && nominal > 0) {
          const toolArgs = { action: "tambah_utang", name: debtName, nominal };
          if (requireApproval) {
            queueApprovalItem("manage_debts", toolArgs);
            return {
              handled: true,
              reply: language === "en"
                ? `Tap **Iya** below to add debt **${debtName}** (Rp ${nominal.toLocaleString("id-ID")}).`
                : `Silakan tekan **Iya** di bawah untuk mencatat utang **${debtName}** sebesar Rp ${nominal.toLocaleString("id-ID")}.`,
            };
          }
          const result: any = await executeToolCall("manage_debts", toolArgs);
          if (result?.success) {
            return {
              handled: true,
              reply: `Utang **${result.debt.name}** sebesar **Rp ${nominal.toLocaleString("id-ID")}** berhasil dicatat.`,
            };
          }
        }
      }

      // 6. Quick Add Transaction: catat/tambah pemasukan/pengeluaran <desc> <nominal> [dari/pakai/di <wallet>]
      const txMatch = msg.match(/^(?:catat|tambah|input|add)?\s*(pemasukan|pengeluaran|gaji|bonus|beli|bayar|jajan|makan|minum|income|expense)\s+(.+?)\s+(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|m|rb|ribu|k)?)(?:\s+(?:pakai|dari|di|via|ke)\s+(.+))?$/i);
      if (txMatch) {
        const kw = txMatch[1].toLowerCase();
        const isIncome = kw === "pemasukan" || kw === "gaji" || kw === "bonus" || kw === "income";
        const desc = txMatch[2].trim();
        const nominal = parseFlexibleNominal(txMatch[3]);
        const walletRef = txMatch[4]?.trim();
        if (nominal > 0) {
          const catatan = `${kw === "pemasukan" || kw === "pengeluaran" || kw === "income" || kw === "expense" ? "" : `${txMatch[1]} `}${desc}`.trim();
          const toolArgs = {
            action: "add",
            jenis: isIncome ? "pemasukan" : "pengeluaran",
            nominal,
            catatan,
            kategori: isIncome ? (kw === "gaji" ? "Gaji" : "Lainnya") : "Lainnya",
            wallet: walletRef || undefined,
          };
          if (requireApproval) {
            queueApprovalItem("manage_transactions", toolArgs);
            return {
              handled: true,
              reply: language === "en"
                ? `Tap **Iya** below to record **${catatan}** (Rp ${nominal.toLocaleString("id-ID")}).`
                : `Silakan tekan **Iya** di bawah untuk mencatat **${catatan}** sebesar Rp ${nominal.toLocaleString("id-ID")}.`,
            };
          }
          const result: any = await executeToolCall("manage_transactions", toolArgs);
          if (result?.success) {
            return {
              handled: true,
              reply: `Tercatat! **${result.transaction.catatan}** sebesar Rp ${nominal.toLocaleString("id-ID")}${result.transaction.wallet_name ? ` (${result.transaction.wallet_name})` : ""}.`,
            };
          }
        }
      }

      // 6b. Bare Quick Entry (e.g., "kopi 15rb", "bensin 25000 pakai BCA")
      const bareTxMatch = msg.match(/^([a-zA-Z\s]{2,40}?)\s+(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|m|rb|ribu|k)?)(?:\s+(?:pakai|dari|di|via)\s+(.+))?$/i);
      if (bareTxMatch && !/^(hapus|reset|riset|lihat|cek|daftar|tampilkan|buat|tambah|edit)/i.test(bareTxMatch[1].trim())) {
        const desc = bareTxMatch[1].trim();
        const nominal = parseFlexibleNominal(bareTxMatch[2]);
        const walletRef = bareTxMatch[3]?.trim();
        if (desc && nominal > 0) {
          const isIncomeBare = /(gaji|bonus|thr|transfer masuk|pemasukan)/i.test(desc);
          const toolArgs = {
            action: "add",
            jenis: isIncomeBare ? "pemasukan" : "pengeluaran",
            nominal,
            catatan: desc,
            kategori: isIncomeBare ? "Gaji" : "Lainnya",
            wallet: walletRef || undefined,
          };
          if (requireApproval) {
            queueApprovalItem("manage_transactions", toolArgs);
            return {
              handled: true,
              reply: language === "en"
                ? `Tap **Iya** below to record **${desc}** (Rp ${nominal.toLocaleString("id-ID")}).`
                : `Silakan tekan **Iya** di bawah untuk mencatat **${desc}** sebesar Rp ${nominal.toLocaleString("id-ID")}.`,
            };
          }
          const result: any = await executeToolCall("manage_transactions", toolArgs);
          if (result?.success) {
            return {
              handled: true,
              reply: `Tercatat! **${result.transaction.catatan}** sebesar Rp ${nominal.toLocaleString("id-ID")}${result.transaction.wallet_name ? ` (${result.transaction.wallet_name})` : ""}.`,
            };
          }
        }
      }

      // 7. Quick Financial Summary
      if (/(ringkasan|rekap|laporan|summary|total\s+saldo)/i.test(lower)) {
        const sum: any = await executeToolCall("get_financial_summary", { period: "monthly" });
        return {
          handled: true,
          reply: `**Ringkasan Bulan Ini (${sum.referenceDate}):**\n- Pemasukan: Rp ${Number(sum.totalPemasukan || 0).toLocaleString("id-ID")}\n- Pengeluaran: Rp ${Number(sum.totalPengeluaran || 0).toLocaleString("id-ID")}\n- Selisih: Rp ${Number(sum.selisih || 0).toLocaleString("id-ID")}\n- Jumlah Transaksi: ${sum.transactionCount}`,
        };
      }

      return { handled: false, reply: "" };
    };

    const lastUserMessage = [...messages].reverse().find((m: any) => !m?.isAi && typeof m?.text === "string")?.text || "";

    // If no valid GEMINI_API_KEY (AIza...), run deterministic local command parser seamlessly
    if (!apiKey) {
      const localResult = await tryExecuteLocalCommand(lastUserMessage);
      if (localResult.handled) {
        return res.json({
          reply: localResult.reply,
          text: localResult.reply,
          executedActions,
          pendingDeletes,
          pendingBulkActions,
          pendingApprovals,
        });
      }
      const asksForHelp = /\b(bantuan|help|panduan|contoh perintah|bisa apa|cara pakai|daftar perintah)\b/i.test(lastUserMessage);
      const fallbackReply = asksForHelp
        ? (language === "en"
            ? "Available direct actions:\n- Record transactions (e.g. `coffee 15k`)\n- Record/pay/delete debts (e.g. `utang ke Budi 50rb`, `cicil utang Budi 20rb`)\n- Manage wallets/pockets & transfers\n- Full reset (`reset all finances` with confirmation & Undo)"
            : "Aksi yang dapat dijalankan langsung:\n- Catat transaksi (mis. `kopi 15rb`)\n- Catat, cicil, atau hapus utang (mis. `utang ke Budi 50rb`)\n- Kelola dompet, kantong, & transfer\n- Reset total (`reset semua keuangan` dengan kartu konfirmasi & Undo)")
        : (language === "en"
            ? "I couldn't process that free-form request because `GEMINI_API_KEY` is not active on the server yet. Direct actions like logging transactions, managing debts, wallets, transfers, and full reset still work immediately."
            : "Permintaan percakapan bebas belum bisa diproses karena `GEMINI_API_KEY` belum aktif di server. Kamu tetap bisa menjalankan perintah langsung seperti catat transaksi, utang, dompet, transfer, atau reset semua keuangan.");
      return res.json({
        reply: fallbackReply,
        text: fallbackReply,
        executedActions: [],
        pendingDeletes: [],
        pendingBulkActions: [],
        pendingApprovals: [],
      });
    }

    const conversationSteps: any[] = messages
      .filter((m: any) => typeof m?.text === "string" && m.text.trim().length > 0)
      .map((m: any) => ({
        type: m.isAi ? "model_output" : "user_input",
        content: [{ type: "text", text: String(m.text) }],
      }));

    if (attachedImage) {
      const promptFallback =
        language === "en"
          ? "Analyze this attached image (receipt, transfer proof, wallet balance, or debt note) and prepare the matching record action for my approval."
          : "Analisa gambar terlampir ini (struk, bukti transfer, saldo dompet, atau catatan utang) dan siapkan pencatatan yang sesuai agar saya bisa menyetujuinya.";
      const lastStep = conversationSteps[conversationSteps.length - 1];
      if (lastStep && lastStep.type === "user_input" && Array.isArray(lastStep.content)) {
        lastStep.content = [attachedImage, ...lastStep.content];
      } else {
        conversationSteps.push({
          type: "user_input",
          content: [attachedImage, { type: "text", text: promptFallback }],
        });
      }
    }

    const ai = getAiClient();
    let runningInput: any[] = conversationSteps;
    let finalReply = "";

    for (let turn = 0; turn < 6; turn++) {
      let interaction: any = null;
      let lastErr: any = null;
      const candidateModels = attachedImage
        ? ["gemini-2.5-flash", "gemini-4-hydrogen"]
        : ["gemini-4-hydrogen", "gemini-2.5-flash"];
      for (let attempt = 0; attempt < candidateModels.length; attempt++) {
        const currentModel = candidateModels[attempt];
        try {
          interaction = await ai.interactions.create({
            model: currentModel,
            input: runningInput,
            system_instruction: systemInstruction,
            tools: aiTools,
            store: false,
          });
          break;
        } catch (err: any) {
          lastErr = err;
          const msg = String(err?.message || "").toLowerCase();
          const retryable = msg.includes("503") || msg.includes("overloaded") || msg.includes("rate limit") || msg.includes("unavailable") || msg.includes("429") || msg.includes("high demand");
          if (retryable && attempt + 1 < candidateModels.length) {
            console.warn(`[AI Agent /api/chat] ${currentModel} unavailable (${msg.slice(0, 60)}), falling back to ${candidateModels[attempt + 1]}`);
          } else {
            throw err;
          }
        }
      }
      if (!interaction) {
        throw lastErr || new Error("AI tidak merespons.");
      }

      const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
      const functionCalls = steps.filter((s: any) => s.type === "function_call");

      if (functionCalls.length === 0) {
        finalReply = String(interaction.output_text || "").trim();
        break;
      }

      const resultSteps: any[] = [];
      for (const call of functionCalls) {
        const output =
          requireApproval && isAiMutationToolCall(call.name, call.arguments)
            ? queueApprovalItem(call.name, call.arguments, call.id)
            : await executeToolCall(call.name, call.arguments);
        resultSteps.push({
          type: "function_result",
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(output),
        });
      }

      runningInput = [...runningInput, ...steps, ...resultSteps];
    }

    // Ensure combined bulk commands with mild typos always include all mentioned targets even if Gemini missed one
    const detectedCombined = extractCombinedBulkFlags(lastUserMessage);
    if (Object.keys(detectedCombined.bulkFlags).length > 0 && pendingBulkActions.length > 0) {
      queueBulkConfirmation(
        pendingBulkActions[0].title,
        pendingBulkActions[0].description,
        detectedCombined.bulkFlags
      );
    }

    if (!finalReply) {
      if (pendingApprovals.length > 0) {
        finalReply = language === "en"
          ? "Ready to apply. Please review and tap **Iya** to save or **Tidak** to cancel."
          : "Siap diterapkan. Silakan periksa rincian di bawah, lalu pilih **Iya** untuk menyimpan atau **Tidak** untuk membatalkan.";
      } else if (pendingBulkActions.length > 0) {
        finalReply = language === "en"
          ? "Please confirm the bulk reset action on the card below."
          : "Silakan konfirmasi aksi reset/hapus massal pada kartu di bawah ini.";
      } else if (pendingDeletes.length > 0) {
        finalReply = "Silakan konfirmasi penghapusan transaksi pada kartu di bawah ini.";
      } else if (executedActions.length > 0) {
        finalReply = `Sip! **${executedActions.length} aksi** sudah diproses ke database kamu.`;
      } else {
        finalReply = "Ada yang bisa saya bantu lagi seputar keuanganmu?";
      }
    }

    return res.json({
      reply: finalReply,
      text: finalReply,
      executedActions,
      pendingDeletes,
      pendingBulkActions,
      pendingApprovals,
    });
  } catch (error: any) {
    const language = req.body?.language === "en" ? "en" : "id";
    if (isGeminiAuthError(error)) {
      const statusCode = Number(error?.status) === 403 ? 403 : 401;
      console.warn(`[AI Agent /api/chat Auth Warning]: HTTP ${statusCode} — invalid or unsupported GEMINI_API_KEY.`);
      return res.status(statusCode).json({
        error: getGeminiAuthErrorMessage(language),
      });
    }
    console.warn("[AI Agent /api/chat Warning]:", error?.message || error);
    const statusCode = Number(error?.status) >= 400 && Number(error?.status) < 600 ? Number(error.status) : 500;
    return res.status(statusCode).json({
      error: error?.message || "Gagal memproses permintaan AI Agent",
    });
  }
});

// Helper: safely restore snapshot rows using strict table/column allowlists
const restoreTableRows = async (
  db: any,
  table: string,
  allowedCols: string[],
  rows: any[]
) => {
  if (!Array.isArray(rows) || rows.length === 0) return 0;
  let restored = 0;
  for (const rawRow of rows) {
    if (!rawRow || typeof rawRow !== "object") continue;
    const cols = allowedCols.filter((c) => Object.prototype.hasOwnProperty.call(rawRow, c));
    if (cols.length === 0) continue;
    const placeholders = cols.map(() => "?").join(", ");
    const args = cols.map((c) => (rawRow[c] === undefined ? null : rawRow[c]));
    await db.execute({
      sql: `INSERT OR REPLACE INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`,
      args,
    });
    restored++;
  }
  return restored;
};

// AI Bulk Action Execution with 1-step Undo Snapshot (reuses performBulkReset)
app.post("/api/ai/execute-bulk-action", async (req, res) => {
  try {
    const db = await getDb();
    const { user_email, payload } = req.body || {};
    const userEmail = String(user_email || "").trim();
    if (!userEmail) {
      return res.status(400).json({ error: "user_email wajib diisi." });
    }
    const result = await performBulkReset(db, userEmail, payload);
    return res.json({
      success: true,
      snapshotId: result.snapshotId,
      deletedCounts: result.deletedCounts,
      appliedFlags: result.appliedFlags,
      summary: result.summary,
    });
  } catch (error: any) {
    console.error("[AI Execute Bulk Action Error]:", error);
    return res.status(500).json({ error: error?.message || "Gagal mengeksekusi aksi massal." });
  }
});

// AI Approval Gate Execution Endpoint: captures 1-step Undo snapshot, executes approved tool call, and sends functionResponse to Gemini
app.post("/api/ai/execute-approved-action", async (req, res) => {
  try {
    const db = await getDb();
    const body = req.body || {};
    const userEmail = String(body.user_email || req.headers["user-email"] || "").trim();
    const toolName = String(body.toolName || "").trim();
    const rawArgs = body.args || {};
    const args = typeof rawArgs === "string" ? JSON.parse(rawArgs) : (rawArgs || {});
    const callId = String(body.callId || `call_${Date.now()}`);
    const language = body.language === "en" ? "en" : "id";
    const clientLocalDate = getSafeClientLocalDate(body.clientLocalDate);

    if (!userEmail || !toolName) {
      return res.status(400).json({ error: "user_email dan toolName wajib diisi." });
    }

    // 1. Always capture a 1-step Undo snapshot BEFORE mutating any user table
    const { snapshotId } = await captureAiUndoSnapshot(db, userEmail, {
      approvedTool: true,
      toolName,
    } as any);

    const resolveWalletFuzzyLocal = (raw: any, walletsList: any[]) => {
      const q = String(raw || "").trim();
      if (!q) return null;
      const ql = q.toLowerCase();
      return (
        walletsList.find((w: any) => String(w.id) === q || String(w.name).toLowerCase() === ql) ||
        matchWalletServerSide(q, walletsList) ||
        null
      );
    };
    const resolvePocketFuzzyLocal = (raw: any, pocketsList: any[]) => {
      const q = String(raw || "").trim();
      if (!q) return null;
      const ql = q.toLowerCase();
      return (
        pocketsList.find((p: any) => String(p.id) === q || String(p.name).toLowerCase() === ql) ||
        pocketsList.find((p: any) => {
          const pn = String(p.name).toLowerCase();
          return pn.includes(ql) || ql.includes(pn);
        }) ||
        null
      );
    };

    const executedActions: any[] = [];
    let appliedFlags: Record<string, boolean> | null = null;
    let toolResult: any = { success: false, error: `Tool tidak dikenal: ${toolName}` };
    let summary = "";

    const act = String(args.action || "").toLowerCase();

    if (toolName === "reset_all_finances") {
      const hasAnyExplicitFlag = [
        "delete_transactions",
        "delete_wallets",
        "reset_wallet_balances",
        "delete_pockets",
        "reset_pocket_balances",
        "delete_debts",
        "delete_targets",
        "reset_budgets",
      ].some((k) => args[k] !== undefined);
      const flags = hasAnyExplicitFlag
        ? {
            deleteTransactions: Boolean(args.delete_transactions),
            deleteWallets: Boolean(args.delete_wallets),
            resetWalletBalances: Boolean(args.reset_wallet_balances),
            deletePockets: Boolean(args.delete_pockets),
            resetPocketBalances: Boolean(args.reset_pocket_balances),
            deleteDebts: Boolean(args.delete_debts),
            deleteGoals: Boolean(args.delete_targets),
            resetBudgets: Boolean(args.reset_budgets),
          }
        : {
            deleteTransactions: true,
            deleteWallets: true,
            resetWalletBalances: false,
            deletePockets: true,
            resetPocketBalances: false,
            deleteDebts: true,
            deleteGoals: true,
            resetBudgets: true,
          };
      const bulk = await performBulkReset(db, userEmail, flags);
      appliedFlags = bulk.appliedFlags;
      summary = bulk.summary;
      toolResult = { success: true, ...bulk };
      return res.json({
        success: true,
        snapshotId: bulk.snapshotId,
        appliedFlags,
        executedActions,
        toolResult,
        functionResponse: { name: toolName, response: toolResult },
        summary,
      });
    } else if (toolName === "manage_transactions") {
      if (act === "add") {
        const jenis: "pengeluaran" | "pemasukan" = args.jenis === "pemasukan" ? "pemasukan" : "pengeluaran";
        const nominal = parseFlexibleNominal(args.nominal);
        if (nominal <= 0) return res.status(400).json({ error: "Nominal transaksi harus lebih dari 0." });
        const catatan = String(args.catatan || "").trim().slice(0, 140) || (jenis === "pemasukan" ? "Pemasukan" : "Pengeluaran");
        const kategori = normalizeMooduitCategory(args.kategori, jenis, catatan);
        const tanggal = getSafeClientLocalDate(args.tanggal || clientLocalDate);
        const id = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
        const recordedAt = new Date().toISOString();
        let resolvedWalletId: string | null = null;
        let resolvedWalletName: string | null = null;
        if (args.wallet) {
          const latestState = await getUserWalletsAndPockets(db, userEmail);
          const matchedW = resolveWalletFuzzyLocal(args.wallet, latestState.wallets);
          if (matchedW) {
            resolvedWalletId = matchedW.id;
            resolvedWalletName = matchedW.name;
          }
        }
        if (!resolvedWalletId) {
          const autoCash = await ensureDefaultCashWalletIfNone(db, userEmail);
          if (autoCash) {
            resolvedWalletId = autoCash.id;
            resolvedWalletName = autoCash.name;
          }
        }
        await db.execute({
          sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          args: [id, userEmail, nominal, jenis === "pemasukan" ? "income" : "expense", kategori, catatan, tanggal, recordedAt, resolvedWalletId],
        });
        const streakInfo = await syncUserStreakInDB(db, userEmail, true, clientLocalDate);
        const frontendTx = {
          id, nominal, jenis, kategori, catatan, tanggal, recorded_at: recordedAt,
          icon: MOODUIT_CATEGORY_ICONS[kategori] || "🧾", wallet_id: resolvedWalletId, wallet_name: resolvedWalletName,
        };
        executedActions.push({ action: "add", transaction: frontendTx, streakInfo });
        toolResult = { success: true, transaction: frontendTx, streakInfo };
        summary = `${catatan} (${fmtRpServer(nominal)}) berhasil dicatat.`;
      } else if (act === "edit") {
        const txId = String(args.id || "").trim();
        const existingRes = await db.execute({
          sql: "SELECT * FROM transactions WHERE id = ? AND LOWER(user_email) = LOWER(?)",
          args: [txId, userEmail],
        });
        if (existingRes.rows.length === 0) return res.status(404).json({ error: `Transaksi ID ${txId} tidak ditemukan.` });
        const row = existingRes.rows[0] as any;
        const previousData = mapDbRowToFrontendTx(row);
        const nextJenis = args.jenis ? (args.jenis === "pemasukan" ? "pemasukan" : "pengeluaran") : previousData.jenis;
        const nextNominal = args.nominal !== undefined ? parseFlexibleNominal(args.nominal) : previousData.nominal;
        const nextCatatan = args.catatan !== undefined ? String(args.catatan).trim().slice(0, 140) : previousData.catatan;
        const nextKategori = args.kategori ? normalizeMooduitCategory(args.kategori, nextJenis, nextCatatan) : previousData.kategori;
        const nextTanggal = args.tanggal ? getSafeClientLocalDate(args.tanggal) : previousData.tanggal;
        let nextWalletId = previousData.wallet_id || null;
        let nextWalletName = previousData.wallet_name || null;
        if (args.wallet !== undefined) {
          if (!args.wallet) {
            nextWalletId = null;
            nextWalletName = null;
          } else {
            const latestState = await getUserWalletsAndPockets(db, userEmail);
            const matchedW = resolveWalletFuzzyLocal(args.wallet, latestState.wallets);
            if (matchedW) {
              nextWalletId = matchedW.id;
              nextWalletName = matchedW.name;
            }
          }
        }
        await db.execute({
          sql: "UPDATE transactions SET amount = ?, type = ?, category = ?, description = ?, created_at = ?, wallet_id = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
          args: [nextNominal, nextJenis === "pemasukan" ? "income" : "expense", nextKategori, nextCatatan, nextTanggal, nextWalletId, txId, userEmail],
        });
        const updatedTx = { ...previousData, nominal: nextNominal, jenis: nextJenis, kategori: nextKategori, catatan: nextCatatan, tanggal: nextTanggal, wallet_id: nextWalletId, wallet_name: nextWalletName };
        executedActions.push({ action: "edit", transaction: updatedTx, previousData });
        toolResult = { success: true, transaction: updatedTx };
        summary = `Transaksi "${nextCatatan}" berhasil diperbarui.`;
      } else if (act === "delete") {
        const txId = String(args.id || "").trim();
        await db.execute({ sql: "DELETE FROM transactions WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [txId, userEmail] });
        toolResult = { success: true, deletedId: txId };
        summary = "Transaksi berhasil dihapus.";
      } else if (act === "delete_all") {
        const bulk = await performBulkReset(db, userEmail, { deleteTransactions: true });
        appliedFlags = bulk.appliedFlags;
        return res.json({ success: true, snapshotId: bulk.snapshotId, appliedFlags, executedActions, toolResult: { success: true, ...bulk }, functionResponse: { name: toolName, response: bulk }, summary: bulk.summary });
      }
    } else if (toolName === "manage_wallets") {
      const latestState = await getUserWalletsAndPockets(db, userEmail);
      if (act === "create") {
        const name = String(args.name || "").trim().slice(0, 60);
        if (!name) return res.status(400).json({ error: "Nama dompet wajib diisi." });
        const initBal = parseFlexibleNominal(args.initial_balance ?? 0);
        const id = `wal_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
        const colorPreset = String(args.color_preset || "navy").trim() || "navy";
        const createdAt = new Date().toISOString();
        await db.execute({
          sql: "INSERT INTO wallets (id, user_email, name, icon, color_preset, initial_balance, created_at) VALUES (?, ?, ?, '💳', ?, ?, ?)",
          args: [id, userEmail, name, colorPreset, initBal, createdAt],
        });
        if (initBal > 0) {
          const txId = `tx_winit_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
          await db.execute({
            sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id, is_wallet_init) VALUES (?, ?, ?, 'income', 'Saldo Awal Dompet', ?, ?, ?, ?, 1)",
            args: [txId, userEmail, initBal, `Saldo Awal: ${name}`, clientLocalDate, createdAt, id],
          });
        }
        const wallet = { id, user_email: userEmail, name, icon: "💳", color_preset: colorPreset, initial_balance: initBal, current_balance: initBal, created_at: createdAt };
        executedActions.push({ action: "wallet_create", wallet });
        toolResult = { success: true, wallet };
        summary = `Dompet "${name}" (${fmtRpServer(initBal)}) berhasil dibuat.`;
      } else if (act === "edit") {
        const w = resolveWalletFuzzyLocal(args.id || args.name, latestState.wallets);
        if (!w) return res.status(404).json({ error: "Dompet tidak ditemukan." });
        const nextName = args.name ? String(args.name).trim().slice(0, 60) : w.name;
        const nextColor = args.color_preset ? String(args.color_preset).trim() : w.color_preset;
        const nextInit = args.initial_balance !== undefined ? parseFlexibleNominal(args.initial_balance) : Number(w.initial_balance || 0);
        await db.execute({
          sql: "UPDATE wallets SET name = ?, color_preset = ?, initial_balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
          args: [nextName, nextColor, nextInit, w.id, userEmail],
        });
        const updated = { ...w, name: nextName, color_preset: nextColor, initial_balance: nextInit };
        executedActions.push({ action: "wallet_edit", wallet: updated });
        toolResult = { success: true, wallet: updated };
        summary = `Dompet "${nextName}" berhasil diperbarui.`;
      } else if (act === "reset_balance") {
        if (args.reset_all) {
          const bulk = await performBulkReset(db, userEmail, { resetWalletBalances: true });
          appliedFlags = bulk.appliedFlags;
          return res.json({ success: true, snapshotId: bulk.snapshotId, appliedFlags, executedActions, toolResult: { success: true, ...bulk }, functionResponse: { name: toolName, response: bulk }, summary: bulk.summary });
        }
        const w = resolveWalletFuzzyLocal(args.id || args.name, latestState.wallets);
        if (!w) return res.status(404).json({ error: "Dompet tidak ditemukan." });
        const txDelta = Number(w.current_balance || 0) - Number(w.initial_balance || 0);
        const nextInit = -txDelta;
        await db.execute({
          sql: "UPDATE wallets SET initial_balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
          args: [nextInit, w.id, userEmail],
        });
        executedActions.push({ action: "wallet_edit", wallet: { ...w, initial_balance: nextInit, current_balance: 0 } });
        toolResult = { success: true, wallet: { ...w, current_balance: 0 } };
        summary = `Saldo dompet "${w.name}" direset ke Rp 0.`;
      } else if (act === "delete") {
        const w = resolveWalletFuzzyLocal(args.id || args.name, latestState.wallets);
        if (!w) return res.status(404).json({ error: "Dompet tidak ditemukan." });
        await db.execute({ sql: "UPDATE transactions SET wallet_id = NULL WHERE wallet_id = ? AND LOWER(user_email) = LOWER(?)", args: [w.id, userEmail] });
        await db.execute({ sql: "DELETE FROM wallet_transfers WHERE (from_wallet_id = ? OR to_wallet_id = ?) AND LOWER(user_email) = LOWER(?)", args: [w.id, w.id, userEmail] });
        await db.execute({ sql: "DELETE FROM wallets WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [w.id, userEmail] });
        executedActions.push({ action: "wallet_delete", wallet: w });
        toolResult = { success: true, deletedWallet: w };
        summary = `Dompet "${w.name}" berhasil dihapus.`;
      } else if (act === "delete_all") {
        const bulk = await performBulkReset(db, userEmail, { deleteWallets: true });
        appliedFlags = bulk.appliedFlags;
        return res.json({ success: true, snapshotId: bulk.snapshotId, appliedFlags, executedActions, toolResult: { success: true, ...bulk }, functionResponse: { name: toolName, response: bulk }, summary: bulk.summary });
      }
    } else if (toolName === "manage_pockets") {
      const latestState = await getUserWalletsAndPockets(db, userEmail);
      if (act === "create") {
        const pName = String(args.pocket_name || "").trim().slice(0, 60);
        if (!pName) return res.status(400).json({ error: "Nama kantong wajib diisi." });
        const id = `pkt_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
        const icon = String(args.icon || "🎯").trim() || "🎯";
        const createdAt = new Date().toISOString();
        await db.execute({
          sql: "INSERT INTO future_pockets (id, user_email, name, icon, balance, created_at) VALUES (?, ?, ?, ?, 0, ?)",
          args: [id, userEmail, pName, icon, createdAt],
        });
        const pocket = { id, user_email: userEmail, name: pName, icon, balance: 0, created_at: createdAt };
        executedActions.push({ action: "pocket_create", pocket });
        toolResult = { success: true, pocket };
        summary = `Kantong "${pName}" berhasil dibuat.`;
      } else if (act === "edit") {
        const p = resolvePocketFuzzyLocal(args.id || args.pocket_name, latestState.pockets);
        if (!p) return res.status(404).json({ error: "Kantong tidak ditemukan." });
        const nextName = args.new_name ? String(args.new_name).trim().slice(0, 60) : p.name;
        const nextIcon = args.icon ? String(args.icon).trim() : p.icon;
        await db.execute({
          sql: "UPDATE future_pockets SET name = ?, icon = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
          args: [nextName, nextIcon, p.id, userEmail],
        });
        executedActions.push({ action: "pocket_edit", pocket: { ...p, name: nextName, icon: nextIcon } });
        toolResult = { success: true, pocket: { ...p, name: nextName, icon: nextIcon } };
        summary = `Kantong "${nextName}" berhasil diperbarui.`;
      } else if (act === "reset_balance") {
        if (args.reset_all) {
          const bulk = await performBulkReset(db, userEmail, { resetPocketBalances: true });
          appliedFlags = bulk.appliedFlags;
          return res.json({ success: true, snapshotId: bulk.snapshotId, appliedFlags, executedActions, toolResult: { success: true, ...bulk }, functionResponse: { name: toolName, response: bulk }, summary: bulk.summary });
        }
        const p = resolvePocketFuzzyLocal(args.id || args.pocket_name, latestState.pockets);
        if (!p) return res.status(404).json({ error: "Kantong tidak ditemukan." });
        await db.execute({ sql: "UPDATE future_pockets SET balance = 0 WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [p.id, userEmail] });
        executedActions.push({ action: "pocket_edit", pocket: { ...p, balance: 0 } });
        toolResult = { success: true, pocket: { ...p, balance: 0 } };
        summary = `Saldo kantong "${p.name}" direset ke Rp 0.`;
      } else if (act === "delete") {
        const p = resolvePocketFuzzyLocal(args.id || args.pocket_name, latestState.pockets);
        if (!p) return res.status(404).json({ error: "Kantong tidak ditemukan." });
        await db.execute({ sql: "DELETE FROM pocket_movements WHERE pocket_id = ? AND LOWER(user_email) = LOWER(?)", args: [p.id, userEmail] });
        await db.execute({ sql: "DELETE FROM future_pockets WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [p.id, userEmail] });
        await db.execute({ sql: "INSERT OR REPLACE INTO user_pocket_flags (user_email, pockets_initialized, updated_at) VALUES (?, 1, ?)", args: [userEmail.toLowerCase(), new Date().toISOString()] }).catch(() => {});
        await db.execute({ sql: "UPDATE users SET pockets_initialized = 1 WHERE LOWER(email) = LOWER(?)", args: [userEmail] }).catch(() => {});
        executedActions.push({ action: "pocket_delete", pocket: p });
        toolResult = { success: true, deletedPocket: p };
        summary = `Kantong "${p.name}" berhasil dihapus.`;
      } else if (act === "allocate" || act === "withdraw") {
        const p = resolvePocketFuzzyLocal(args.id || args.pocket_name, latestState.pockets);
        const w = resolveWalletFuzzyLocal(args.wallet, latestState.wallets);
        const nom = parseFlexibleNominal(args.nominal);
        if (!p || !w || nom <= 0) return res.status(400).json({ error: "Kantong, dompet, atau nominal tidak valid." });
        const direction = act === "allocate" ? "in" : "out";
        const delta = act === "allocate" ? nom : -nom;
        const nextBal = Number(p.balance || 0) + delta;
        const mvId = `pmv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
        const createdAt = new Date().toISOString();
        await db.execute({ sql: "UPDATE future_pockets SET balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [nextBal, p.id, userEmail] });
        await db.execute({
          sql: "INSERT INTO pocket_movements (id, user_email, pocket_id, wallet_id, direction, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          args: [mvId, userEmail, p.id, w.id, direction, nom, String(args.note || `${act === "allocate" ? "Alokasi ke" : "Tarik dari"} ${p.name}`).slice(0, 140), createdAt],
        });
        const movement = { id: mvId, pocket_id: p.id, pocket_name: p.name, wallet_id: w.id, wallet_name: w.name, direction, amount: nom, new_balance: nextBal };
        executedActions.push({ action: "pocket_move", movement });
        toolResult = { success: true, movement };
        summary = `${act === "allocate" ? "Alokasi" : "Penarikan"} ${fmtRpServer(nom)} (${p.name}) berhasil.`;
      } else if (act === "delete_all") {
        const bulk = await performBulkReset(db, userEmail, { deletePockets: true });
        appliedFlags = bulk.appliedFlags;
        return res.json({ success: true, snapshotId: bulk.snapshotId, appliedFlags, executedActions, toolResult: { success: true, ...bulk }, functionResponse: { name: toolName, response: bulk }, summary: bulk.summary });
      }
    } else if (toolName === "manage_debts") {
      if (act === "tambah_utang") {
        const dName = String(args.name || "").trim().slice(0, 80);
        const nom = parseFlexibleNominal(args.nominal);
        if (!dName || nom <= 0) return res.status(400).json({ error: "Nama dan nominal utang wajib diisi." });
        const id = `debt_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
        const createdAt = new Date().toISOString();
        await db.execute({
          sql: "INSERT INTO debts (id, user_email, name, total_amount, remaining_amount, note, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          args: [id, userEmail, dName, nom, nom, String(args.note || "").slice(0, 160), String(args.due_date || "").slice(0, 40), createdAt],
        });
        const debt = { id, user_email: userEmail, name: dName, total_amount: nom, remaining_amount: nom, note: args.note || "", due_date: args.due_date || "", created_at: createdAt };
        executedActions.push({ action: "debt_create", debt });
        toolResult = { success: true, debt };
        summary = `Utang "${dName}" (${fmtRpServer(nom)}) berhasil dicatat.`;
      } else if (act === "cicil_utang") {
        const dRes = await db.execute({ sql: "SELECT * FROM debts WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
        const rows = (dRes.rows || []) as any[];
        const q = String(args.id || args.name || "").trim().toLowerCase();
        const target = rows.find((r) => String(r.id) === String(args.id) || String(r.name).toLowerCase() === q || String(r.name).toLowerCase().includes(q));
        if (!target) return res.status(404).json({ error: "Catatan utang tidak ditemukan." });
        const nom = parseFlexibleNominal(args.nominal);
        if (nom <= 0) return res.status(400).json({ error: "Nominal cicilan harus > 0." });
        const paid = Math.min(nom, Number(target.remaining_amount || 0));
        const nextRemaining = Math.max(0, Number(target.remaining_amount || 0) - paid);
        let walletId: string | null = null;
        let walletName: string | null = null;
        if (args.wallet) {
          const latestState = await getUserWalletsAndPockets(db, userEmail);
          const matchedW = resolveWalletFuzzyLocal(args.wallet, latestState.wallets);
          if (matchedW) {
            walletId = matchedW.id;
            walletName = matchedW.name;
          }
        }
        await db.execute({ sql: "UPDATE debts SET remaining_amount = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [nextRemaining, target.id, userEmail] });
        const txId = `dpay_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
        const createdAt = new Date().toISOString();
        await db.execute({
          sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id) VALUES (?, ?, ?, 'expense', 'Lainnya', ?, ?, ?, ?)",
          args: [txId, userEmail, paid, `Cicil utang ${target.name}`, clientLocalDate, createdAt, walletId],
        });
        const updatedDebt = { ...target, remaining_amount: nextRemaining };
        executedActions.push({ action: "debt_pay", debt: updatedDebt, paid, wallet_name: walletName });
        toolResult = { success: true, debt: updatedDebt, paid, wallet_name: walletName };
        summary = `Cicilan utang "${target.name}" (${fmtRpServer(paid)}) tercatat. Sisa: ${fmtRpServer(nextRemaining)}.`;
      } else if (act === "hapus_utang") {
        const dRes = await db.execute({ sql: "SELECT * FROM debts WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
        const rows = (dRes.rows || []) as any[];
        const q = String(args.id || args.name || "").trim().toLowerCase();
        const target = rows.find((r) => String(r.id) === String(args.id) || String(r.name).toLowerCase() === q || String(r.name).toLowerCase().includes(q));
        if (!target) return res.status(404).json({ error: "Catatan utang tidak ditemukan." });
        await db.execute({ sql: "DELETE FROM debts WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [target.id, userEmail] });
        executedActions.push({ action: "debt_delete", debt: target });
        toolResult = { success: true, deletedDebt: target };
        summary = `Catatan utang "${target.name}" berhasil dihapus.`;
      }
    } else if (toolName === "manage_targets_budget") {
      if (act === "add_target") {
        const name = String(args.target_name || "").trim().slice(0, 80);
        const price = parseFlexibleNominal(args.price);
        if (!name || price <= 0) return res.status(400).json({ error: "Nama & harga target wajib valid." });
        const id = `goal_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
        await db.execute({
          sql: "INSERT INTO goals (id, user_email, name, price, nama, harga, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          args: [id, userEmail, name, price, name, price, new Date().toISOString()],
        });
        executedActions.push({ action: "target_update", target: { id, name, price, nama: name, harga: price }, label: `Target "${name}" ditambahkan` });
        toolResult = { success: true, target: { id, name, price } };
        summary = `Target Impian "${name}" (${fmtRpServer(price)}) berhasil ditambahkan.`;
      } else if (act === "edit_target") {
        const gRes = await db.execute({ sql: "SELECT * FROM goals WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
        const q = String(args.id || args.target_name || "").trim().toLowerCase();
        const target = ((gRes.rows || []) as any[]).find((r) => String(r.id) === String(args.id) || String(r.nama || r.name).toLowerCase().includes(q));
        if (!target) return res.status(404).json({ error: "Target Impian tidak ditemukan." });
        const nextName = args.new_name ? String(args.new_name).trim().slice(0, 80) : (target.nama || target.name);
        const nextPrice = args.price !== undefined ? parseFlexibleNominal(args.price) : Number(target.harga || target.price);
        await db.execute({
          sql: "UPDATE goals SET name = ?, price = ?, nama = ?, harga = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)",
          args: [nextName, nextPrice, nextName, nextPrice, target.id, userEmail],
        });
        executedActions.push({ action: "target_update", target: { ...target, name: nextName, nama: nextName, price: nextPrice, harga: nextPrice }, label: `Target "${nextName}" diperbarui` });
        toolResult = { success: true, target: { id: target.id, name: nextName, price: nextPrice } };
        summary = `Target Impian "${nextName}" berhasil diperbarui.`;
      } else if (act === "installment_target") {
        const nom = parseFlexibleNominal(args.nominal);
        const tName = String(args.target_name || "Target Impian").trim();
        let walletId: string | null = null;
        if (args.wallet) {
          const latestState = await getUserWalletsAndPockets(db, userEmail);
          const matchedW = resolveWalletFuzzyLocal(args.wallet, latestState.wallets);
          if (matchedW) walletId = matchedW.id;
        }
        const id = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
        const recordedAt = new Date().toISOString();
        await db.execute({
          sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id) VALUES (?, ?, ?, 'expense', 'Target Impian', ?, ?, ?, ?)",
          args: [id, userEmail, nom, `Cicilan ${tName}`, clientLocalDate, recordedAt, walletId],
        });
        const frontendTx = { id, nominal: nom, jenis: "pengeluaran", kategori: "Target Impian", catatan: `Cicilan ${tName}`, tanggal: clientLocalDate, recorded_at: recordedAt, icon: "🎯", wallet_id: walletId };
        executedActions.push({ action: "add", transaction: frontendTx });
        toolResult = { success: true, transaction: frontendTx };
        summary = `Cicilan "${tName}" (${fmtRpServer(nom)}) berhasil dicatat.`;
      } else if (act === "delete_target") {
        const gRes = await db.execute({ sql: "SELECT * FROM goals WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] });
        const q = String(args.id || args.target_name || "").trim().toLowerCase();
        const target = ((gRes.rows || []) as any[]).find((r) => String(r.id) === String(args.id) || String(r.nama || r.name).toLowerCase().includes(q));
        if (!target) return res.status(404).json({ error: "Target Impian tidak ditemukan." });
        await db.execute({ sql: "DELETE FROM goals WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [target.id, userEmail] });
        executedActions.push({ action: "target_update", target, label: `Target "${target.nama || target.name}" dihapus` });
        toolResult = { success: true, deletedTarget: target };
        summary = `Target Impian "${target.nama || target.name}" berhasil dihapus.`;
      } else if (act === "delete_all_targets") {
        const bulk = await performBulkReset(db, userEmail, { deleteGoals: true });
        appliedFlags = bulk.appliedFlags;
        return res.json({ success: true, snapshotId: bulk.snapshotId, appliedFlags, executedActions, toolResult: { success: true, ...bulk }, functionResponse: { name: toolName, response: bulk }, summary: bulk.summary });
      } else if (act === "update_budget") {
        const income = parseFlexibleNominal(args.total_income ?? 0);
        const l50 = args.limit_50 !== undefined ? parseFlexibleNominal(args.limit_50) : Math.round(income * 0.5);
        const l30 = args.limit_30 !== undefined ? parseFlexibleNominal(args.limit_30) : Math.round(income * 0.3);
        const l20 = args.limit_20 !== undefined ? parseFlexibleNominal(args.limit_20) : Math.round(income * 0.2);
        const mode = args.active_mode === "custom_budget" ? "custom_budget" : "formula_50_30_20";
        await db.execute({
          sql: `INSERT INTO budgets (id, user_email, total_income, limit_50, limit_30, limit_20, active_mode)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET total_income = excluded.total_income, limit_50 = excluded.limit_50, limit_30 = excluded.limit_30, limit_20 = excluded.limit_20, active_mode = excluded.active_mode`,
          args: [userEmail, userEmail, income, l50, l30, l20, mode],
        });
        executedActions.push({ action: "budget_update", budget: { total_income: income, limit_50: l50, limit_30: l30, limit_20: l20, active_mode: mode }, label: "Smart Budget diperbarui" });
        toolResult = { success: true, budget: { total_income: income, limit_50: l50, limit_30: l30, limit_20: l20, active_mode: mode } };
        summary = `Smart Budget diperbarui (${fmtRpServer(income)}).`;
      } else if (act === "reset_budget") {
        const bulk = await performBulkReset(db, userEmail, { resetBudgets: true });
        appliedFlags = bulk.appliedFlags;
        return res.json({ success: true, snapshotId: bulk.snapshotId, appliedFlags, executedActions, toolResult: { success: true, ...bulk }, functionResponse: { name: toolName, response: bulk }, summary: bulk.summary });
      }
    } else if (toolName === "transfer_funds") {
      const nominal = parseFlexibleNominal(args.nominal);
      const adminFee = Math.max(0, parseFlexibleNominal(args.admin_fee || 0));
      const latestState = await getUserWalletsAndPockets(db, userEmail);
      const resolveAccount = (raw: any): { type: "wallet" | "pocket"; item: any } | null => {
        const w = resolveWalletFuzzyLocal(raw, latestState.wallets);
        const p = resolvePocketFuzzyLocal(raw, latestState.pockets);
        const text = String(raw || "").trim().toLowerCase();
        if (w && String(w.name).toLowerCase() === text) return { type: "wallet", item: w };
        if (p && String(p.name).toLowerCase() === text) return { type: "pocket", item: p };
        if (w) return { type: "wallet", item: w };
        if (p) return { type: "pocket", item: p };
        return null;
      };
      const src = resolveAccount(args.from_account);
      const dst = resolveAccount(args.to_account);
      if (!src || !dst) return res.status(400).json({ error: "Akun asal atau tujuan tidak ditemukan." });
      if (src.type === dst.type && src.item.id === dst.item.id) return res.status(400).json({ error: "Akun asal dan tujuan tidak boleh sama." });
      if (src.type === "pocket" && dst.type === "pocket") return res.status(400).json({ error: "Transfer langsung antar Kantong Masa Depan belum didukung." });
      const createdAt = new Date().toISOString();
      if (src.type === "wallet" && dst.type === "wallet") {
        const id = `tr_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
        const note = String(args.note || `Transfer ${src.item.name} → ${dst.item.name}`).slice(0, 140);
        await db.execute({
          sql: "INSERT INTO wallet_transfers (id, user_email, from_wallet_id, to_wallet_id, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          args: [id, userEmail, src.item.id, dst.item.id, nominal, note, createdAt],
        });
        if (adminFee > 0) {
          await db.execute({
            sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at, recorded_at, wallet_id) VALUES (?, ?, ?, 'expense', 'Lainnya', 'Biaya admin/pajak transfer', ?, ?, ?)",
            args: [`fee_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`, userEmail, adminFee, clientLocalDate, createdAt, src.item.id],
          });
        }
        const tr = { id, from_wallet_id: src.item.id, from_wallet_name: src.item.name, to_wallet_id: dst.item.id, to_wallet_name: dst.item.name, amount: nominal, admin_fee: adminFee, note, created_at: createdAt };
        executedActions.push({ action: "transfer", transfer: tr });
        toolResult = { success: true, transfer: tr };
        summary = `Transfer ${fmtRpServer(nominal)} dari ${src.item.name} ke ${dst.item.name} selesai.`;
      } else {
        const isToPocket = src.type === "wallet" && dst.type === "pocket";
        const w = isToPocket ? src.item : dst.item;
        const p = isToPocket ? dst.item : src.item;
        const nextBal = Number(p.balance || 0) + (isToPocket ? nominal : -(nominal + adminFee));
        const mvId = `pmv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
        await db.execute({ sql: "UPDATE future_pockets SET balance = ? WHERE id = ? AND LOWER(user_email) = LOWER(?)", args: [nextBal, p.id, userEmail] });
        await db.execute({
          sql: "INSERT INTO pocket_movements (id, user_email, pocket_id, wallet_id, direction, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          args: [mvId, userEmail, p.id, w.id, isToPocket ? "in" : "out", nominal, String(args.note || `Transfer ${src.item.name} → ${dst.item.name}`).slice(0, 140), createdAt],
        });
        const mv = { id: mvId, pocket_id: p.id, pocket_name: p.name, wallet_id: w.id, wallet_name: w.name, direction: isToPocket ? "in" : "out", amount: nominal, new_balance: nextBal };
        executedActions.push({ action: "pocket_move", movement: mv });
        toolResult = { success: true, movement: mv };
        summary = `Transfer ${fmtRpServer(nominal)} dari ${src.item.name} ke ${dst.item.name} selesai.`;
      }
    }

    return res.json({
      success: true,
      snapshotId,
      appliedFlags,
      executedActions,
      toolResult,
      functionResponse: { name: toolName, response: toolResult },
      summary: summary || "Perubahan berhasil diterapkan.",
      followUpReply: summary || "Perubahan berhasil diterapkan.",
    });
  } catch (error: any) {
    console.error("[AI Execute Approved Action Error]:", error);
    return res.status(500).json({ error: error?.message || "Gagal menjalankan aksi yang disetujui." });
  }
});

// AI 1-Step Snapshot Restore Endpoint
app.post("/api/ai/restore-snapshot", async (req, res) => {
  try {
    const db = await getDb();
    const { user_email, snapshotId } = req.body || {};
    const userEmail = String(user_email || "").trim();
    const snapId = String(snapshotId || "").trim();
    if (!userEmail || !snapId) {
      return res.status(400).json({ error: "user_email dan snapshotId wajib diisi." });
    }

    const snapRes = await db.execute({
      sql: "SELECT payload_json FROM ai_undo_snapshots WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [snapId, userEmail],
    });
    if (!snapRes.rows || snapRes.rows.length === 0) {
      return res.status(404).json({ error: "Snapshot Undo tidak ditemukan atau sudah digunakan." });
    }

    const data = JSON.parse(String(snapRes.rows[0].payload_json || "{}"));

    // Clear current rows for the user across snapshotted tables to prevent duplicates/orphans
    await Promise.all([
      db.execute({ sql: "DELETE FROM transactions WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
      db.execute({ sql: "DELETE FROM wallet_transfers WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
      db.execute({ sql: "DELETE FROM wallets WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
      db.execute({ sql: "DELETE FROM pocket_movements WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
      db.execute({ sql: "DELETE FROM future_pockets WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
      db.execute({ sql: "DELETE FROM debts WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
      db.execute({ sql: "DELETE FROM goals WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
      db.execute({ sql: "DELETE FROM budgets WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
      db.execute({ sql: "DELETE FROM budget_plans WHERE LOWER(user_email) = LOWER(?)", args: [userEmail] }),
    ]);

    const restoredCounts = {
      wallets: await restoreTableRows(
        db,
        "wallets",
        ["id", "user_email", "name", "icon", "color_preset", "initial_balance", "created_at"],
        data.wallets
      ),
      transactions: await restoreTableRows(
        db,
        "transactions",
        ["id", "user_email", "amount", "type", "category", "description", "created_at", "recorded_at", "wallet_id"],
        data.transactions
      ),
      wallet_transfers: await restoreTableRows(
        db,
        "wallet_transfers",
        ["id", "user_email", "from_wallet_id", "to_wallet_id", "amount", "note", "created_at"],
        data.wallet_transfers
      ),
      future_pockets: await restoreTableRows(
        db,
        "future_pockets",
        ["id", "user_email", "name", "icon", "balance", "created_at"],
        data.future_pockets
      ),
      pocket_movements: await restoreTableRows(
        db,
        "pocket_movements",
        ["id", "user_email", "pocket_id", "wallet_id", "direction", "amount", "note", "created_at"],
        data.pocket_movements
      ),
      debts: await restoreTableRows(
        db,
        "debts",
        ["id", "user_email", "name", "total_amount", "remaining_amount", "note", "due_date", "created_at"],
        data.debts
      ),
      goals: await restoreTableRows(
        db,
        "goals",
        ["id", "user_email", "name", "price", "nama", "harga", "created_at"],
        data.goals
      ),
      budgets: await restoreTableRows(
        db,
        "budgets",
        ["id", "user_email", "total_income", "limit_50", "limit_30", "limit_20", "active_mode"],
        data.budgets
      ),
      budget_plans: await restoreTableRows(
        db,
        "budget_plans",
        ["user_email", "income", "expenses", "emergency_target", "savings_target"],
        data.budget_plans
      ),
    };

    await db.execute({
      sql: "DELETE FROM ai_undo_snapshots WHERE id = ? AND LOWER(user_email) = LOWER(?)",
      args: [snapId, userEmail],
    });

    return res.json({ success: true, restoredCounts });
  } catch (error: any) {
    console.error("[AI Restore Snapshot Error]:", error);
    return res.status(500).json({ error: error?.message || "Gagal memulihkan data dari snapshot." });
  }
});

// AI Real-Time Motivation Generator Endpoint for Daily Streak Popup
app.post("/api/streak/motivation", async (req, res) => {
  try {
    const { type, amount, category, language, tempGeminiKey } = req.body || {};
    const lang = language === "en" ? "en" : "id";

    const formattedAmount = amount ? Number(amount).toLocaleString("id-ID") : "";
    const typeLabel = type === "income"
      ? (lang === "en" ? "Income" : "Pemasukan")
      : (lang === "en" ? "Expense" : "Pengeluaran");
    const categoryLabel = category || (lang === "en" ? "General" : "Umum");

    const systemInstruction = lang === "en"
      ? `You are MOODUIT AI, a supportive and fun Gen-Z financial advisor. The user just logged a transaction: ${typeLabel} ${formattedAmount ? `of Rp ${formattedAmount}` : ''} for category "${categoryLabel}". Give 1 very short motivational sentence (max 15 words), emotionally touching, and encouraging them to keep their daily logging 'Streak' alive. Use a light, modern youth slang tone with 1-2 emojis. Do not wrap the text in quotes.`
      : `Kamu adalah MOODUIT AI, asisten keuangan Gen-Z yang asik dan suportif. User baru saja mencatat transaksi berupa ${typeLabel} ${formattedAmount ? `sejumlah Rp ${formattedAmount}` : ''} untuk kategori "${categoryLabel}". Berikan 1 kalimat motivasi yang sangat singkat (maksimal 15 kata), menyentuh secara emosional, dan menyemangati mereka untuk terus menjaga 'Streak' pencatatan keuangannya. Gunakan gaya bahasa anak muda (slang ringan) dan sertakan 1-2 emoji. Jangan gunakan tanda kutip pembungkus.`;

    const prompt = lang === "en"
      ? `Generate 1 short motivational sentence for logging this transaction.`
      : `Buatkan 1 kalimat motivasi singkat untuk transaksi yang baru saja dicatat.`;

    const apiKey = getGeminiApiKey();
    let motivationText = "";

    if (apiKey) {
      try {
        const ai = getAiClient();
        const interaction = await ai.interactions.create({
          model: "gemini-4-hydrogen",
          input: prompt,
          system_instruction: systemInstruction,
          store: false,
        });
        if (interaction && interaction.output_text) {
          motivationText = interaction.output_text.trim().replace(/^["'“«]+|["'”»]+$/g, '');
        }
      } catch (err: any) {
        console.log("[Streak Motivation] Using fallback motivation quote.");
      }
    }

    if (!motivationText) {
      const motivationQuotesID = [
        "Keren banget! Setiap koin yang kamu catat hari ini mendekatkanmu ke kebebasan finansial. Streak kamu menyala! 🔥",
        "Satu langkah kecil untuk dompetmu, satu lompatan besar menuju bebas finansial! Pertahankan apimu! 🚀",
        "Konsistensi adalah kunci! Catat terus pengeluaranmu dan jadilah tuan atas uangmu sendiri. 💪",
        "Mantap! Kebiasaan baik sudah mulai terbentuk. Jangan biarkan apinya padam besok ya! ✨",
        "Disiplin hari ini, foya-foya terencana besok! Keren, kamu berhasil menjaga streak-mu hari ini. 🎯"
      ];
      const motivationQuotesEN = [
        "Super cool! Every coin you log today brings you closer to financial freedom. Your streak is glowing! 🔥",
        "One small step for your wallet, one giant leap towards financial freedom! Keep your fire burning! 🚀",
        "Consistency is key! Keep logging your expenses and master your own money. 💪",
        "Awesome! Good habits are forming. Don't let the fire go out tomorrow! ✨",
        "Disciplined today, planned fun tomorrow! Great job keeping your streak alive today. 🎯"
      ];
      const pool = lang === "en" ? motivationQuotesEN : motivationQuotesID;
      motivationText = pool[Math.floor(Math.random() * pool.length)];
    }

    return res.json({ motivation: motivationText });
  } catch (err: any) {
    const lang = req.body?.language === "en" ? "en" : "id";
    const fallback = lang === "en"
      ? "Super cool! Every coin you log today brings you closer to financial freedom. Your streak is glowing! 🔥"
      : "Keren banget! Setiap koin yang kamu catat hari ini mendekatkanmu ke kebebasan finansial. Streak kamu menyala! 🔥";
    return res.json({ motivation: fallback });
  }
});

// AI Ambient Advisor Endpoint
app.post("/api/ambient/advice", async (req, res) => {
  try {
    const { totalSaldo, language, tempGeminiKey } = req.body || {};
    const lang = language === "en" ? "en" : "id";
    const saldoNum = Number(totalSaldo) || 0;
    const formattedSaldo = saldoNum.toLocaleString("id-ID");

    const systemInstruction = lang === "en"
      ? `You are MOODUIT Ambient AI. The user's current remaining balance is Rp ${formattedSaldo}. JAWAB MAKSIMAL 1 KALIMAT PENDEK. JANGAN LEBIH DARI 15 KATA. Give 1 short financial advice or motivational sentence in a light, modern Gen-Z tone relevant to their balance. If the balance is high, tell them to save/invest. If the balance is low, tell them to slow down spending. Include 1 emoji. Do not wrap text in quotes.`
      : `Kamu adalah MOODUIT Ambient AI. Sisa saldo pengguna saat ini adalah Rp ${formattedSaldo}. JAWAB MAKSIMAL 1 KALIMAT PENDEK. JANGAN LEBIH DARI 15 KATA. Berikan 1 kalimat nasihat keuangan atau motivasi singkat ala Gen-Z yang relevan dengan kondisi dompetnya. Jika saldo banyak, suruh menabung/investasi. Jika saldo sedikit, suruh ngerem pengeluaran. Sertakan 1 emoji. Jangan gunakan tanda kutip pembungkus.`;

    const prompt = lang === "en"
      ? `Give 1 sentence financial advice for user with balance Rp ${formattedSaldo}.`
      : `Berikan 1 kalimat nasihat keuangan untuk pengguna dengan sisa saldo Rp ${formattedSaldo}.`;

    const apiKey = getGeminiApiKey();
    let adviceText = "";

    if (apiKey) {
      try {
        const ai = getAiClient();
        const interaction = await ai.interactions.create({
          model: "gemini-4-hydrogen",
          input: prompt,
          system_instruction: systemInstruction,
          store: false,
        });
        if (interaction && interaction.output_text) {
          adviceText = interaction.output_text.trim().replace(/^["'“«]+|["'”»]+$/g, '');
        }
      } catch (err: any) {
        console.log("[Ambient AI Advice] Using fallback advice.");
      }
    }

    if (!adviceText) {
      if (saldoNum <= 50000) {
        adviceText = lang === "en"
          ? "Low balance alert! Time to slow down on non-essential spending today! 🛑"
          : "Dompet menipis nih! Waktunya ngerem jajan yang nggak penting dulu ya! 🛑";
      } else {
        adviceText = lang === "en"
          ? "Nice balance! Keep saving and put some into smart investments! 🚀"
          : "Saldo aman jaya! Jangan lupa tabung sebagian dan investasikan ya! 🚀";
      }
    }

    return res.json({ advice: adviceText });
  } catch (err: any) {
    const lang = req.body?.language === "en" ? "en" : "id";
    const saldoNum = Number(req.body?.totalSaldo) || 0;
    const fallbackAdvice = saldoNum <= 50000
      ? (lang === "en" ? "Low balance alert! Time to slow down on non-essential spending today! 🛑" : "Dompet menipis nih! Waktunya ngerem jajan yang nggak penting dulu ya! 🛑")
      : (lang === "en" ? "Nice balance! Keep saving and put some into smart investments! 🚀" : "Saldo aman jaya! Jangan lupa tabung sebagian dan investasikan ya! 🚀");
    return res.json({ advice: fallbackAdvice });
  }
});

// Shared Monthly Financial Email Report Processing Handler
async function processMonthlyFinancialReport(
  targetEmail?: string,
  options: { previousMonth?: boolean; preventDuplicates?: boolean } = {},
) {
  const db = getDb();
  const now = new Date();
  const reportDate = options.previousMonth
    ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
    : now;
  const year = reportDate.getUTCFullYear();
  const month = String(reportDate.getUTCMonth() + 1).padStart(2, "0");
  const currentMonthStr = `${year}-${month}`; // e.g. "2026-08" or "2026-07"

  let userList: any[] = [];

  if (targetEmail) {
    const userRes = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
      args: [String(targetEmail).trim()]
    });
    if (userRes.rows && userRes.rows.length > 0) {
      userList = userRes.rows;
    } else {
      userList = [{ email: String(targetEmail).trim(), name: String(targetEmail).split('@')[0] }];
    }
  } else {
    const usersRes = await db.execute("SELECT * FROM users");
    const existingUsers = usersRes.rows || [];
    
    // Also find distinct user_email from transactions to ensure no user is missed
    const txUsersRes = await db.execute("SELECT DISTINCT user_email FROM transactions WHERE user_email IS NOT NULL AND user_email != ''");
    const txEmails = (txUsersRes.rows || []).map((r: any) => String(r.user_email).trim());
    
    const userMap = new Map<string, any>();
    for (const u of existingUsers) {
      if (u.email) {
        userMap.set(String(u.email).toLowerCase(), u);
      }
    }
    for (const e of txEmails) {
      if (e && !userMap.has(e.toLowerCase())) {
        userMap.set(e.toLowerCase(), { email: e, name: e.split('@')[0] });
      }
    }
    userList = Array.from(userMap.values());
  }

  const smtpEmail = process.env.VITE_SMTP_EMAIL || process.env.SMTP_EMAIL;
  const smtpPassword = process.env.VITE_SMTP_PASSWORD || process.env.SMTP_PASSWORD;

  const results: any[] = [];
  let emailsSent = 0;

  for (const user of userList) {
    const userEmail = user.email || user.user_email;
    if (!userEmail) continue;
    const cleanUserEmail = String(userEmail).trim().toLowerCase();

    if (options.preventDuplicates) {
      const existingLog = await db.execute({
        sql: "SELECT user_email FROM monthly_email_log WHERE LOWER(user_email) = ? AND report_period = ?",
        args: [cleanUserEmail, currentMonthStr],
      });
      if (existingLog.rows.length > 0) {
        results.push({ email: userEmail, reportPeriod: currentMonthStr, emailSent: false, skipped: "already_sent" });
        continue;
      }
    }

    // 1. Fetch ALL transactions for this specific user
    const userTxResult = await db.execute({
      sql: "SELECT * FROM transactions WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at DESC",
      args: [String(userEmail).trim()]
    });

    const userTransactions = userTxResult.rows || [];

    // 2. Filter transactions for the current month
    let monthTransactions = userTransactions.filter((t: any) => {
      const createdAt = String(t.created_at || "").trim();
      if (!createdAt) return true;
      if (createdAt.startsWith(currentMonthStr)) return true;
      if (createdAt.includes(`/${month}/${year}`) || createdAt.includes(`-${month}-${year}`) || createdAt.includes(`${year}/${month}`)) return true;
      const d = new Date(createdAt);
      if (!isNaN(d.getTime())) {
        return d.getFullYear() === year && (d.getMonth() + 1) === Number(month);
      }
      return false;
    });

    // 3. Aggregate Total Income, Total Expense, Net Balance
    let totalIncome = 0;
    let totalExpense = 0;

    monthTransactions.forEach((t: any) => {
      const typeStr = String(t.type || t.jenis || "").toLowerCase();
      const isIncome = typeStr === "income" || typeStr === "pemasukan";
      const isExpense = typeStr === "expense" || typeStr === "pengeluaran";
      const amt = Number(t.amount !== undefined && t.amount !== null && t.amount !== "" ? t.amount : (t.nominal || 0));

      if (isIncome) {
        totalIncome += amt;
      } else if (isExpense) {
        totalExpense += amt;
      }
    });

    const netBalance = totalIncome - totalExpense;

    // 4. Format numbers as IDR
    const formattedIncome = `Rp ${totalIncome.toLocaleString('id-ID')}`;
    const formattedExpense = `Rp ${totalExpense.toLocaleString('id-ID')}`;
    const formattedBalance = `Rp ${netBalance.toLocaleString('id-ID')}`;

    const userName = user.name || String(userEmail).split('@')[0] || "Sobat Cuan";

    let sentStatus = false;

    if (smtpEmail && smtpPassword) {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: smtpEmail,
          pass: smtpPassword,
        },
      });

      const mailOptions = {
        from: `"MOODUIT Financial Report" <${smtpEmail}>`,
        to: userEmail,
        subject: `Laporan Keuangan Bulanan MOODUIT - Bulan ${month}/${year}`,
        html: `
          <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #f1f5f9; border-radius: 16px; background-color: #ffffff; color: #1e293b;">
            <div style="text-align: center; margin-bottom: 30px;">
              <span style="font-size: 28px; font-weight: 800; color: #112F58; letter-spacing: -0.5px;">MOODUIT</span>
              <div style="font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; margin-top: 4px; letter-spacing: 1px;">Smart Financial Advisor</div>
            </div>
            
            <div style="background-color: #f8fafc; border-radius: 12px; padding: 20px; margin-bottom: 24px; border-left: 4px solid #112F58;">
              <h3 style="margin: 0 0 8px 0; color: #112F58; font-size: 16px; font-weight: 700;">Halo, ${userName}! 👋</h3>
              <p style="margin: 0; color: #475569; font-size: 14px; line-height: 1.5;">Berikut adalah rekapitulasi performa keuangan bulanan Anda untuk periode <strong>${month}/${year}</strong> yang dianalisis secara otomatis oleh sistem kami.</p>
            </div>
            
            <div style="display: grid; grid-template-columns: 1fr; gap: 12px; margin-bottom: 24px;">
              <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px; padding: 16px; text-align: left;">
                <span style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #15803d; display: block; margin-bottom: 4px;">📈 TOTAL PEMASUKAN</span>
                <strong style="font-size: 20px; color: #16a34a; font-family: monospace;">${formattedIncome}</strong>
              </div>
              
              <div style="background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 12px; padding: 16px; text-align: left;">
                <span style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #b91c1c; display: block; margin-bottom: 4px;">📉 TOTAL PENGELUARAN</span>
                <strong style="font-size: 20px; color: #dc2626; font-family: monospace;">${formattedExpense}</strong>
              </div>
              
              <div style="background-color: #f0f9ff; border: 1px solid #bae6fd; border-radius: 12px; padding: 16px; text-align: left;">
                <span style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #0369a1; display: block; margin-bottom: 4px;">💼 SELISIH / SALDO NETTO</span>
                <strong style="font-size: 20px; color: ${netBalance >= 0 ? '#0284c7' : '#dc2626'}; font-family: monospace;">${formattedBalance}</strong>
              </div>
            </div>
            
            <div style="border-top: 1px solid #f1f5f9; padding-top: 20px; font-size: 13px; color: #64748b; line-height: 1.5; text-align: center;">
              <p style="margin: 0 0 8px 0;">Terus pantau pengeluaranmu menggunakan metode <strong>50/30/20</strong> agar kondisi dompetmu selalu sehat walafiat! 🚀</p>
              <p style="margin: 0; font-size: 11px; color: #94a3b8;">Email ini dikirimkan secara otomatis oleh sistem penjadwalan MOODUIT Bulanan.</p>
            </div>
          </div>
        `
      };

      try {
        await transporter.sendMail(mailOptions);
        sentStatus = true;
        emailsSent++;
        if (options.preventDuplicates) {
          await db.execute({
            sql: "INSERT OR IGNORE INTO monthly_email_log (user_email, report_period, sent_at) VALUES (?, ?, ?)",
            args: [cleanUserEmail, currentMonthStr, new Date().toISOString()],
          });
        }
      } catch (err: any) {
        console.error(`Failed to send email to ${userEmail}:`, err);
      }
    } else {
      console.warn(`SMTP credentials not set. Simulated report for ${userEmail}: Income=${formattedIncome}, Expense=${formattedExpense}, Net=${formattedBalance}`);
    }

    results.push({
      email: userEmail,
      userName,
      totalIncome,
      totalExpense,
      netBalance,
      formattedIncome,
      formattedExpense,
      formattedBalance,
      emailSent: sentStatus
    });
  }

  return {
    success: true,
    currentMonth: currentMonthStr,
    processedUsers: userList.length,
    emailsSent,
    results
  };
}

// Endpoint handlers supporting both GET/POST and /api/cron/monthly-report / /api/send-report
const monthlyReportHandler = async (req: any, res: any) => {
  try {
    const reqEmail = req.query?.email || req.body?.email || req.query?.user_email || req.body?.user_email;
    const reportSummary = await processMonthlyFinancialReport(reqEmail ? String(reqEmail).trim() : undefined);
    res.status(200).json({
      message: "Laporan bulanan sukses diproses",
      ...reportSummary
    });
  } catch (err: any) {
    console.error("Monthly report processing error:", err);
    res.status(500).json({ error: err.message });
  }
};

const monthlyReportCronHandler = async (req: any, res: any) => {
  const cronSecret = process.env.CRON_SECRET;
  const authorization = String(req.headers.authorization || "");
  if (!cronSecret || authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const reportSummary = await processMonthlyFinancialReport(undefined, {
      previousMonth: true,
      preventDuplicates: true,
    });
    return res.status(200).json({
      message: "Laporan bulan sebelumnya sukses diproses",
      ...reportSummary,
    });
  } catch (err: any) {
    console.error("Monthly report cron error:", err);
    return res.status(500).json({ error: err.message });
  }
};

app.get("/api/cron/monthly-report", monthlyReportCronHandler);
app.get("/api/send-report", monthlyReportHandler);
app.post("/api/send-report", monthlyReportHandler);

// Birthday Email with a direct link to the in-app birthday popup.
const escapeEmailHtml = (value: unknown) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#039;");

const getBirthdayAppUrl = (req?: any) => {
  const configuredUrl = process.env.APP_URL || process.env.VITE_APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  const forwardedHost = req?.headers?.["x-forwarded-host"] || req?.get?.("host");
  const forwardedProtocol = req?.headers?.["x-forwarded-proto"] || req?.protocol || "https";
  const baseUrl = configuredUrl
    || (vercelHost ? `https://${vercelHost}` : "")
    || (forwardedHost ? `${forwardedProtocol}://${forwardedHost}` : "")
    || "https://mooduit.arulsatriaji.dev";

  return `${String(baseUrl).replace(/\/$/, "")}/?birthday=true`;
};

const sendBirthdayEmail = async (user: any, req?: any) => {
  const cleanEmail = String(user.email || "").trim().toLowerCase();
  const rawName = String(user.name || cleanEmail.split("@")[0] || "Sobat Cuan").trim();
  const headerSafeName = rawName.replace(/[\r\n]+/g, " ");
  const safeName = escapeEmailHtml(rawName);
  const deepLinkUrl = getBirthdayAppUrl(req);
  const safeDeepLinkUrl = escapeEmailHtml(deepLinkUrl);
  const smtpEmail = process.env.VITE_SMTP_EMAIL || process.env.SMTP_EMAIL || process.env.GMAIL_USER;
  const smtpPassword = process.env.VITE_SMTP_PASSWORD || process.env.SMTP_PASSWORD || process.env.GMAIL_PASS || process.env.GMAIL_APP_PASSWORD;

  if (!smtpEmail || !smtpPassword) {
    return { sent: false, demo: true, deepLinkUrl };
  }

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: smtpEmail, pass: smtpPassword }
  });

  await transporter.sendMail({
    from: `"MOODUIT" <${smtpEmail}>`,
    to: cleanEmail,
    subject: `🎂 Selamat Ulang Tahun, ${headerSafeName}! Ada Kejutan dari MOODUIT 🎁`,
    text: [
      `Selamat ulang tahun, ${headerSafeName}!`,
      "Semoga selalu diberi kesehatan, kebahagiaan, umur yang penuh manfaat, rezeki yang halal dan berkah, serta kemudahan dalam setiap langkah.",
      "Semoga semua doa baik, target keuangan, dan impianmu satu per satu dapat terwujud.",
      `Buka kejutan ulang tahun MOODUIT di: ${deepLinkUrl}`,
    ].join("\n\n"),
    html: `
      <div style="background:#f4f7fb;padding:28px 14px;font-family:'Segoe UI',Arial,sans-serif;color:#112F58;">
        <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 14px 40px rgba(17,47,88,.14);">
          <div style="background:#112F58;padding:32px 24px;text-align:center;color:#ffffff;">
            <div style="font-size:44px;line-height:1;margin-bottom:12px;">🎂🎉</div>
            <div style="font-size:14px;font-weight:800;letter-spacing:1.5px;color:#D8C9A7;">MOODUIT</div>
            <h1 style="margin:10px 0 0;font-size:28px;line-height:1.3;color:#ffffff;">Selamat Ulang Tahun, ${safeName}!</h1>
          </div>
          <div style="padding:30px 26px;">
            <p style="margin:0 0 16px;font-size:16px;line-height:1.75;color:#334155;">Hari ini adalah hari yang spesial. Terima kasih sudah menjadi bagian dari perjalanan MOODUIT.</p>
            <div style="background:#f8fafc;border-left:4px solid #112F58;border-radius:12px;padding:18px;margin:0 0 22px;">
              <p style="margin:0;font-size:15px;line-height:1.75;color:#334155;">Semoga kamu selalu diberi <strong>kesehatan, kebahagiaan, umur yang penuh manfaat, rezeki yang halal dan berkah</strong>, serta kemudahan dalam setiap langkah. Semoga semua doa baik, target keuangan, dan impianmu satu per satu dapat terwujud. Aamiin. 🤲✨</p>
            </div>
            <p style="margin:0 0 22px;font-size:15px;line-height:1.7;color:#475569;">Kami sudah menyiapkan kejutan kecil untukmu. Tekan tombol berikut untuk membuka MOODUIT langsung ke popup ulang tahun.</p>
            <div style="text-align:center;margin:26px 0;">
              <a href="${safeDeepLinkUrl}" style="display:inline-block;background:#112F58;color:#ffffff;text-decoration:none;padding:14px 26px;border-radius:12px;font-size:15px;font-weight:800;">🎁 Buka Kejutan Ulang Tahun</a>
            </div>
            <p style="margin:0;font-size:12px;line-height:1.6;text-align:center;color:#94a3b8;word-break:break-all;">Jika tombol tidak terbuka, salin link ini:<br><a href="${safeDeepLinkUrl}" style="color:#112F58;">${safeDeepLinkUrl}</a></p>
          </div>
        </div>
      </div>
    `
  });

  return { sent: true, demo: false, deepLinkUrl };
};

const birthdayEmailHandler = async (req: any, res: any) => {
  try {
    const userEmail = req.body?.email || req.query?.email || req.headers["user-email"];
    if (!userEmail) {
      return res.status(400).json({ error: "Email is required" });
    }

    const db = getDb();
    const cleanEmail = String(userEmail).trim().toLowerCase();
    const userRes = await db.execute({
      sql: "SELECT id, name, email, dob FROM users WHERE LOWER(email) = ?",
      args: [cleanEmail]
    });

    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    const result = await sendBirthdayEmailOnce(userRes.rows[0], req);
    return res.json({
      success: true,
      emailSent: result.sent,
      alreadySent: result.alreadySent,
      eligible: result.eligible,
      message: !result.eligible
        ? "Tanggal lahir pengguna bukan hari ini."
        : result.alreadySent
          ? "Email ulang tahun tahun ini sudah pernah dikirim."
          : result.demo
            ? "Mode uji: SMTP belum dikonfigurasi, jadi email belum dikirim."
            : result.failed
              ? "Email ulang tahun belum berhasil dikirim."
              : "Email ulang tahun berhasil dikirim!",
      deepLinkUrl: result.deepLinkUrl,
    });
  } catch (err: any) {
    console.error("Birthday email error:", err);
    return res.status(500).json({ error: err.message });
  }
};

const getDatePartsInTimeZone = (date: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const getPart = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return { year: getPart("year"), month: getPart("month"), day: getPart("day") };
};

async function sendBirthdayEmailOnce(user: any, req?: any, now = new Date()) {
  const cleanEmail = String(user?.email || "").trim().toLowerCase();
  const dobMatch = String(user?.dob || "").match(/^\d{4}-(\d{2})-(\d{2})/);
  const timeZone = process.env.BIRTHDAY_TIMEZONE || "Asia/Makassar";
  const { year, month, day } = getDatePartsInTimeZone(now, timeZone);

  if (!cleanEmail || !dobMatch || dobMatch[1] !== month || dobMatch[2] !== day) {
    return {
      eligible: false,
      sent: false,
      alreadySent: false,
      demo: false,
      date: `${year}-${month}-${day}`,
      timeZone,
    };
  }

  const db = getDb();
  const reservation = await db.execute({
    sql: "INSERT OR IGNORE INTO birthday_email_log (user_email, birthday_year, sent_at) VALUES (?, ?, ?)",
    args: [cleanEmail, Number(year), new Date().toISOString()],
  });

  if (Number(reservation.rowsAffected || 0) === 0) {
    return {
      eligible: true,
      sent: false,
      alreadySent: true,
      demo: false,
      date: `${year}-${month}-${day}`,
      timeZone,
    };
  }

  try {
    const result = await sendBirthdayEmail(user, req);
    if (!result.sent) {
      await db.execute({
        sql: "DELETE FROM birthday_email_log WHERE LOWER(user_email) = ? AND birthday_year = ?",
        args: [cleanEmail, Number(year)],
      });
    }

    return {
      eligible: true,
      sent: result.sent,
      alreadySent: false,
      demo: result.demo,
      deepLinkUrl: result.deepLinkUrl,
      date: `${year}-${month}-${day}`,
      timeZone,
    };
  } catch (error: any) {
    console.error(`Birthday email failed for ${cleanEmail}:`, error);
    await db.execute({
      sql: "DELETE FROM birthday_email_log WHERE LOWER(user_email) = ? AND birthday_year = ?",
      args: [cleanEmail, Number(year)],
    }).catch(() => undefined);
    return {
      eligible: true,
      sent: false,
      alreadySent: false,
      demo: false,
      failed: true,
      error: error?.message || "Birthday email failed",
      date: `${year}-${month}-${day}`,
      timeZone,
    };
  }
}

const birthdayCronHandler = async (req: any, res: any) => {
  const cronSecret = process.env.CRON_SECRET;
  const authorization = String(req.headers.authorization || "");
  if (!cronSecret || authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const db = getDb();
    const timeZone = process.env.BIRTHDAY_TIMEZONE || "Asia/Makassar";
    const { year, month, day } = getDatePartsInTimeZone(new Date(), timeZone);
    const monthDay = `${month}-${day}`;
    const usersResult = await db.execute({
      sql: "SELECT id, name, email, dob FROM users WHERE email IS NOT NULL AND TRIM(email) != '' AND dob IS NOT NULL AND SUBSTR(dob, 6, 5) = ?",
      args: [monthDay],
    });

    let emailsSent = 0;
    let alreadySent = 0;
    let failed = 0;
    let smtpNotConfigured = false;

    for (const user of usersResult.rows || []) {
      const result = await sendBirthdayEmailOnce(user, req);
      if (result.sent) emailsSent += 1;
      if (result.alreadySent) alreadySent += 1;
      if (result.demo) smtpNotConfigured = true;
      if (result.failed) failed += 1;
    }

    return res.json({
      success: true,
      date: `${year}-${month}-${day}`,
      timeZone,
      birthdayUsers: usersResult.rows.length,
      emailsSent,
      alreadySent,
      failed,
      smtpNotConfigured,
    });
  } catch (err: any) {
    console.error("Birthday cron error:", err);
    return res.status(500).json({ error: err.message });
  }
};

app.get("/api/send-birthday-email", birthdayEmailHandler);
app.post("/api/send-birthday-email", birthdayEmailHandler);
app.get("/api/cron/birthday-email", birthdayCronHandler);

// ====================================================================
// FITUR SIKLUS & RESET UANG BULANAN (SAFE ARCHIVE CYCLE)
// ====================================================================
app.post("/api/users/monthly-reset/check", async (req: any, res: any) => {
  try {
    const db = getDb();
    const email = String(req.body?.email || req.query?.email || req.headers["user-email"] || "").trim();
    if (!email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const clientLocalDate = getSafeClientLocalDate(req.body?.clientLocalDate);
    const result = await evaluateUserMonthlyReset(db, email, clientLocalDate);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Gagal memeriksa siklus reset bulanan" });
  }
});

app.post("/api/users/monthly-reset/settings", async (req: any, res: any) => {
  try {
    const db = getDb();
    const email = String(req.body?.email || req.headers["user-email"] || "").trim();
    if (!email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const cleanEmail = email.toLowerCase();
    const enabled = Boolean(req.body?.enabled);
    const resetDay = Math.min(28, Math.max(1, Math.round(Number(req.body?.resetDay) || 1)));
    const todayStr = getSafeClientLocalDate(req.body?.clientLocalDate);
    const win = computeCycleWindow(todayStr, resetDay);

    const existingRes = await db.execute({
      sql: "SELECT id, cycle_start_date, cycle_reset_at, last_reset_period FROM users WHERE LOWER(email) = ?",
      args: [cleanEmail],
    });

    if (existingRes.rows.length === 0) {
      await db.execute({
        sql: "INSERT INTO users (id, name, email, authProvider, monthly_reset_enabled, monthly_reset_day, cycle_start_date, cycle_reset_at, last_reset_period) VALUES (?, ?, ?, 'local', ?, ?, ?, ?, ?)",
        args: [
          String(Date.now()),
          cleanEmail.split("@")[0] || "Sobat Cuan",
          cleanEmail,
          enabled ? 1 : 0,
          resetDay,
          enabled ? win.cycleStartDate : "",
          "",
          enabled ? win.cyclePeriod : "",
        ],
      });
      return res.json({
        success: true,
        settings: {
          monthly_reset_enabled: enabled,
          monthly_reset_day: resetDay,
          cycle_start_date: enabled ? win.cycleStartDate : "",
          cycle_reset_at: "",
          last_reset_period: enabled ? win.cyclePeriod : "",
        },
      });
    }

    const row = existingRes.rows[0];
    let cycleStartDate = String(row.cycle_start_date || "");
    let cycleResetAt = String(row.cycle_reset_at || "");
    let lastResetPeriod = String(row.last_reset_period || "");

    if (enabled) {
      const samePeriodManual =
        lastResetPeriod === win.cyclePeriod &&
        cycleStartDate >= win.cycleStartDate &&
        Boolean(cycleResetAt);
      if (!samePeriodManual) {
        cycleStartDate = win.cycleStartDate;
        cycleResetAt = "";
        lastResetPeriod = win.cyclePeriod;
      }
    }

    await db.execute({
      sql: "UPDATE users SET monthly_reset_enabled = ?, monthly_reset_day = ?, cycle_start_date = ?, cycle_reset_at = ?, last_reset_period = ? WHERE LOWER(email) = ?",
      args: [enabled ? 1 : 0, resetDay, cycleStartDate, cycleResetAt, lastResetPeriod, cleanEmail],
    });

    await db.execute({
      sql: `INSERT INTO user_settings (user_email, monthly_reset_enabled, monthly_reset_day, cycle_start_date, cycle_reset_at, last_reset_period, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_email) DO UPDATE SET
              monthly_reset_enabled = excluded.monthly_reset_enabled,
              monthly_reset_day = excluded.monthly_reset_day,
              cycle_start_date = excluded.cycle_start_date,
              cycle_reset_at = excluded.cycle_reset_at,
              last_reset_period = excluded.last_reset_period,
              updated_at = excluded.updated_at`,
      args: [cleanEmail, enabled ? 1 : 0, resetDay, cycleStartDate, cycleResetAt, lastResetPeriod, new Date().toISOString()],
    }).catch(() => {});

    return res.json({
      success: true,
      settings: {
        monthly_reset_enabled: enabled,
        monthly_reset_day: resetDay,
        cycle_start_date: cycleStartDate,
        cycle_reset_at: cycleResetAt,
        last_reset_period: lastResetPeriod,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Gagal menyimpan pengaturan siklus reset" });
  }
});

app.post("/api/users/monthly-reset/manual", async (req: any, res: any) => {
  try {
    const db = getDb();
    const email = String(req.body?.email || req.headers["user-email"] || "").trim();
    if (!email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const cleanEmail = email.toLowerCase();
    const todayStr = getSafeClientLocalDate(req.body?.clientLocalDate);
    const nowIso = new Date().toISOString();

    const existingRes = await db.execute({
      sql: "SELECT id, monthly_reset_day FROM users WHERE LOWER(email) = ?",
      args: [cleanEmail],
    });

    const resetDay = existingRes.rows.length > 0
      ? Math.min(28, Math.max(1, Number(existingRes.rows[0].monthly_reset_day || 1)))
      : Math.min(28, Math.max(1, Math.round(Number(req.body?.resetDay) || 1)));
    const win = computeCycleWindow(todayStr, resetDay);

    if (existingRes.rows.length === 0) {
      await db.execute({
        sql: "INSERT INTO users (id, name, email, authProvider, monthly_reset_enabled, monthly_reset_day, cycle_start_date, cycle_reset_at, last_reset_period) VALUES (?, ?, ?, 'local', 1, ?, ?, ?, ?)",
        args: [String(Date.now()), cleanEmail.split("@")[0] || "Sobat Cuan", cleanEmail, resetDay, todayStr, nowIso, win.cyclePeriod],
      });
    } else {
      await db.execute({
        sql: "UPDATE users SET monthly_reset_enabled = 1, cycle_start_date = ?, cycle_reset_at = ?, last_reset_period = ? WHERE LOWER(email) = ?",
        args: [todayStr, nowIso, win.cyclePeriod, cleanEmail],
      });
    }

    return res.json({
      success: true,
      settings: {
        monthly_reset_enabled: true,
        monthly_reset_day: resetDay,
        cycle_start_date: todayStr,
        cycle_reset_at: nowIso,
        last_reset_period: win.cyclePeriod,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Gagal mereset saldo siklus bulan ini" });
  }
});

// ====================================================================
// FITUR 2: AI BIRTHDAY WISH + RESEND/SMTP EMAIL + ANTI-SPAM YEAR LOCK
// ====================================================================
app.post("/api/birthday/message", async (req: any, res: any) => {
  try {
    const userName = String(req.body?.userName || "Sobat Cuan").trim().slice(0, 80);
    const language = req.body?.language === "en" ? "en" : "id";
    const apiKey = getGeminiApiKey();

    if (!apiKey) {
      return res.status(503).json({
        error: "GEMINI_API_KEY belum dikonfigurasi di server.",
      });
    }

    const ai = getAiClient(apiKey);
    const prompt = language === "en"
      ? `Write a warm, uplifting, and modern Gen-Z friendly birthday financial wish for "${userName}" from MOODUIT AI Advisor. Maximum 2 short sentences (under 40 words total). Mention good health, abundant blessings, and achieving their financial dreams. Do not wrap in quotes.`
      : `Tuliskan ucapan selamat ulang tahun dan doa keuangan personal yang hangat, tulus, dan modern (cocok untuk Gen Z) untuk "${userName}" dari MOODUIT AI Advisor. Maksimal 2 kalimat singkat (di bawah 40 kata total). Doakan kesehatan, rezeki berkah, dan tercapainya target finansialnya. Jangan gunakan tanda kutip.`;

    const interaction = await ai.interactions.create({
      model: "gemini-4-hydrogen",
      input: prompt,
      store: false,
    });

    const message = String(interaction?.output_text || "").trim().replace(/^["'“«]+|["'”»]+$/g, "");
    if (!message) {
      return res.status(502).json({ error: "AI gagal membuat ucapan ulang tahun." });
    }
    return res.json({ message });
  } catch (err: any) {
    const language = req.body?.language === "en" ? "en" : "id";
    if (isGeminiAuthError(err)) {
      const statusCode = Number(err?.status) === 403 ? 403 : 401;
      console.warn(`[Birthday /api/birthday/message Auth Warning]: HTTP ${statusCode} — invalid or unsupported GEMINI_API_KEY.`);
      return res.status(statusCode).json({
        error: getGeminiAuthErrorMessage(language),
      });
    }
    console.warn("Birthday AI message warning:", err?.message || err);
    return res.status(500).json({ error: err?.message || "Gagal membuat ucapan ulang tahun AI" });
  }
});

app.post("/api/birthday/mark-shown", async (req: any, res: any) => {
  try {
    const db = getDb();
    const email = String(req.body?.email || req.headers["user-email"] || "").trim().toLowerCase();
    const year = Number(req.body?.year) || new Date().getFullYear();
    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }
    await db.execute({
      sql: "UPDATE users SET last_birthday_year = ? WHERE LOWER(email) = ?",
      args: [year, email],
    });
    return res.json({ success: true, last_birthday_year: year });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to mark birthday year" });
  }
});

app.post("/api/birthday/send-email", async (req: any, res: any) => {
  try {
    const db = getDb();
    const cleanEmail = String(req.body?.email || req.headers["user-email"] || "").trim().toLowerCase();
    const rawName = String(req.body?.userName || cleanEmail.split("@")[0] || "Sobat Cuan").trim();
    const customAiMessage = String(
      req.body?.customAiMessage ||
      "Semoga selalu diberi kesehatan, kebahagiaan, rezeki yang berkah, dan kemudahan mewujudkan semua target finansialmu!"
    ).trim();
    const posterDataUrl = typeof req.body?.posterDataUrl === "string" ? req.body.posterDataUrl : "";
    const isTest = Boolean(req.body?.isTest);

    if (!cleanEmail) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan." });
    }

    const timeZone = process.env.BIRTHDAY_TIMEZONE || "Asia/Makassar";
    const { year } = getDatePartsInTimeZone(new Date(), timeZone);
    const currentYear = Number(year);

    const userRes = await db.execute({
      sql: "SELECT id, name, email, dob, last_birthday_year FROM users WHERE LOWER(email) = ?",
      args: [cleanEmail],
    });

    if (!isTest && userRes.rows.length > 0 && Number(userRes.rows[0].last_birthday_year) === currentYear) {
      return res.json({
        success: true,
        sent: false,
        alreadySent: true,
        last_birthday_year: currentYear,
        message: "Ucapan ulang tahun tahun ini sudah pernah dikirim.",
      });
    }

    const safeName = escapeEmailHtml(rawName);
    const safeWish = escapeEmailHtml(customAiMessage);
    const deepLinkUrl = getBirthdayAppUrl(req);
    const safeDeepLinkUrl = escapeEmailHtml(deepLinkUrl);
    const base64Match = posterDataUrl.match(/^data:image\/png;base64,(.+)$/);
    const posterBase64 = base64Match ? base64Match[1] : "";

    const htmlBody = `
      <div style="background:#f4f7fb;padding:28px 14px;font-family:'Segoe UI',Arial,sans-serif;color:#112F58;">
        <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:24px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 14px 40px rgba(17,47,88,.14);">
          <div style="background:linear-gradient(135deg,#0A192F 0%,#112F58 100%);padding:32px 24px;text-align:center;color:#ffffff;border-bottom:4px solid #B9AB8C;">
            <div style="font-size:14px;font-weight:800;letter-spacing:2px;color:#B9AB8C;">MOODUIT • SMART FINANCIAL ADVISOR</div>
            <h1 style="margin:12px 0 0;font-size:28px;line-height:1.3;color:#ffffff;">Selamat Ulang Tahun, ${safeName}! 🎂</h1>
          </div>
          <div style="padding:28px 26px;">
            <div style="background:#f8fafc;border-left:4px solid #B9AB8C;border-radius:12px;padding:18px;margin:0 0 22px;">
              <p style="margin:0;font-size:15px;line-height:1.75;color:#112F58;font-weight:600;">"${safeWish}"</p>
            </div>
            <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:#475569;">Poster ulang tahun spesialmu terlampir pada email ini dan juga siap diunduh langsung di dashboard MOODUIT.</p>
            <div style="text-align:center;margin:24px 0;">
              <a href="${safeDeepLinkUrl}" style="display:inline-block;background:#112F58;color:#ffffff;text-decoration:none;padding:14px 26px;border-radius:12px;font-size:15px;font-weight:800;border:2px solid #B9AB8C;">🎁 Buka Poster Ulang Tahun</a>
            </div>
          </div>
        </div>
      </div>
    `;

    const resendApiKey = process.env.RESEND_API_KEY || process.env.VITE_RESEND_API_KEY || "";
    const smtpEmail = process.env.VITE_SMTP_EMAIL || process.env.SMTP_EMAIL || process.env.GMAIL_USER;
    const smtpPassword = process.env.VITE_SMTP_PASSWORD || process.env.SMTP_PASSWORD || process.env.GMAIL_PASS || process.env.GMAIL_APP_PASSWORD;

    let sent = false;
    let provider = "none";
    let errorMessage = "";

    if (resendApiKey) {
      try {
        const resendPayload: any = {
          from: process.env.RESEND_FROM_EMAIL || "MOODUIT <onboarding@resend.dev>",
          to: [cleanEmail],
          subject: `🎂 Selamat Ulang Tahun, ${rawName.replace(/[\r\n]+/g, " ")}! Kado Spesial dari MOODUIT`,
          html: htmlBody,
        };
        if (posterBase64) {
          resendPayload.attachments = [
            {
              filename: `mooduit-birthday-${rawName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "user"}.png`,
              content: posterBase64,
            },
          ];
        }
        const resendRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(resendPayload),
        });
        if (resendRes.ok) {
          sent = true;
          provider = "resend";
        } else {
          errorMessage = await resendRes.text();
        }
      } catch (err: any) {
        errorMessage = err?.message || "Resend error";
      }
    }

    if (!sent && smtpEmail && smtpPassword) {
      try {
        const transporter = nodemailer.createTransport({
          service: "gmail",
          auth: { user: smtpEmail, pass: smtpPassword },
        });
        const mailOptions: any = {
          from: `"MOODUIT" <${smtpEmail}>`,
          to: cleanEmail,
          subject: `🎂 Selamat Ulang Tahun, ${rawName.replace(/[\r\n]+/g, " ")}! Ada Kejutan dari MOODUIT 🎁`,
          html: htmlBody,
        };
        if (posterBase64) {
          mailOptions.attachments = [
            {
              filename: `mooduit-birthday-${rawName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "user"}.png`,
              content: Buffer.from(posterBase64, "base64"),
              contentType: "image/png",
            },
          ];
        }
        await transporter.sendMail(mailOptions);
        sent = true;
        provider = "smtp";
      } catch (err: any) {
        errorMessage = err?.message || "SMTP error";
      }
    }

    if (!isTest) {
      await db.execute({
        sql: "UPDATE users SET last_birthday_year = ? WHERE LOWER(email) = ?",
        args: [currentYear, cleanEmail],
      });
    }

    return res.json({
      success: true,
      sent,
      provider,
      demo: !sent && provider === "none" && !errorMessage,
      error: errorMessage || undefined,
      last_birthday_year: !isTest ? currentYear : undefined,
      message: sent
        ? `Email ucapan & poster berhasil dikirim via ${provider.toUpperCase()}!`
        : errorMessage
          ? `Pengiriman email gagal: ${errorMessage}`
          : "Konfigurasi Resend/EmailJS/SMTP belum diisi di environment (.env).",
    });
  } catch (err: any) {
    console.error("Birthday send-email endpoint error:", err);
    return res.status(500).json({ error: err?.message || "Gagal memproses email ulang tahun" });
  }
});

// AI Budget Simulation Endpoint (uses Gemini API with smart local fallback)
app.post("/api/ai/budget-simulation", async (req, res) => {
  try {
    const {
      income = 0,
      scenario = "custom",
      customNote = "",
      spendingNeeds = 0,
      spendingWants = 0,
      spendingSavings = 0,
      topCategories = [],
      targetName = "",
      targetPrice = 0,
      language = "id",
    } = req.body || {};

    const numIncome = Math.max(0, Number(income) || 0);
    const numNeeds = Math.max(0, Number(spendingNeeds) || 0);
    const numWants = Math.max(0, Number(spendingWants) || 0);
    const numTargetPrice = Math.max(0, Number(targetPrice) || 0);
    const isEn = language === "en";

    const buildFallback = () => {
      let n = 50, w = 30, s = 20;
      let rationale = isEn
        ? "Balanced 50/30/20 keeps essentials safe while reserving steady savings."
        : "Rasio seimbang 50/30/20 menjaga kebutuhan harian tetap aman sambil menabung rutin.";
      const noteLow = String(customNote || "").toLowerCase();

      if (scenario === "hemat") {
        n = 40; w = 15; s = 45;
        rationale = isEn
          ? "Extreme Saving Mode trims Wants to 15% and directs 45% straight to savings."
          : "Mode Hemat Ekstrem menekan Keinginan menjadi 15% dan mengamankan 45% ke tabungan.";
      } else if (scenario === "target") {
        n = 45; w = 15; s = 40;
        rationale = isEn
          ? "Goal Chase Mode puts 40% into savings to hit your Dream Target faster."
          : "Mode Kejar Target memfokuskan 40% tabungan untuk mempercepat pencapaian Target Impian.";
      } else if (scenario === "custom") {
        if (noteLow.includes("hemat") || noteLow.includes("nabung") || noteLow.includes("target") || noteLow.includes("cepat") || noteLow.includes("save")) {
          n = 45; w = 15; s = 40;
          rationale = isEn
            ? `Based on "${customNote || "saving goal"}", savings jump to 40% by trimming Wants to 15%.`
            : `Sesuai kondisi "${customNote || "fokus menabung"}", tabungan ditingkatkan ke 40% dengan menekan Keinginan ke 15%.`;
        } else if (noteLow.includes("sewa") || noteLow.includes("kos") || noteLow.includes("keluarga") || noteLow.includes("tagihan") || noteLow.includes("rent") || noteLow.includes("family")) {
          n = 60; w = 15; s = 25;
          rationale = isEn
            ? `Needs are lifted to 60% to cover fixed costs while keeping 25% disciplined savings.`
            : `Kebutuhan dinaikkan ke 60% untuk menutup biaya tetap sambil mempertahankan 25% tabungan.`;
        } else if (numIncome > 0 && numWants / numIncome > 0.3) {
          n = 48; w = 20; s = 32;
          rationale = isEn
            ? "Your Wants spending is above 30%. Trimming Wants to 20% raises savings to 32%."
            : "Pengeluaran Keinginanmu melewati 30%. Menekan Keinginan ke 20% meningkatkan tabungan ke 32%.";
        } else {
          n = 45; w = 25; s = 30;
          rationale = isEn
            ? "A 45/25/30 plan adapts smoothly to your actual cashflow while boosting savings."
            : "Rasio 45/25/30 menyesuaikan pola kas aktualmu sambil menaikkan porsi tabungan ke 30%.";
        }
      }

      const monthlySave = Math.round((numIncome * s) / 100);
      return {
        needsPct: n,
        wantsPct: w,
        savingsPct: s,
        rationale,
        estimatedMonths: monthlySave > 0 && numTargetPrice > 0 ? Math.ceil(numTargetPrice / monthlySave) : null,
        targetName,
        source: "local",
      };
    };

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return res.json(buildFallback());
    }

    try {
      const ai = getAiClient();
      const prompt = isEn
        ? `Analyze this user's monthly budget and recommend an optimal Needs/Wants/Savings percentage split totaling exactly 100.
Income: Rp ${numIncome.toLocaleString("id-ID")}
Actual Needs spent: Rp ${numNeeds.toLocaleString("id-ID")}
Actual Wants spent: Rp ${numWants.toLocaleString("id-ID")}
Actual Savings: Rp ${Number(spendingSavings || 0).toLocaleString("id-ID")}
Top categories: ${JSON.stringify(topCategories)}
Scenario preset: ${scenario}
Custom condition: ${customNote || "none"}
Dream Target: ${targetName || "none"} (Rp ${numTargetPrice.toLocaleString("id-ID")})
Respond concisely in English JSON.`
        : `Analisa kondisi anggaran bulanan pengguna ini dan rekomendasikan rasio persentase Kebutuhan/Keinginan/Tabungan yang totalnya TEPAT 100.
Pemasukan: Rp ${numIncome.toLocaleString("id-ID")}
Pengeluaran Kebutuhan aktual: Rp ${numNeeds.toLocaleString("id-ID")}
Pengeluaran Keinginan aktual: Rp ${numWants.toLocaleString("id-ID")}
Tabungan aktual: Rp ${Number(spendingSavings || 0).toLocaleString("id-ID")}
Kategori terbesar: ${JSON.stringify(topCategories)}
Preset skenario: ${scenario}
Kondisi kustom: ${customNote || "tidak ada"}
Target Impian: ${targetName || "belum ada"} (Rp ${numTargetPrice.toLocaleString("id-ID")})
Jawab ringkas dalam Bahasa Indonesia berbentuk JSON.`;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: prompt,
        system_instruction: "You are MOODUIT Smart Budget Advisor. Return realistic integer percentages summing to 100 and a concise 1-2 sentence rationale.",
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              needsPct: { type: "integer" },
              wantsPct: { type: "integer" },
              savingsPct: { type: "integer" },
              rationale: { type: "string" },
            },
            required: ["needsPct", "wantsPct", "savingsPct", "rationale"],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
      let n = Math.max(10, Math.min(80, Math.round(Number(parsed.needsPct) || 50)));
      let w = Math.max(5, Math.min(70, Math.round(Number(parsed.wantsPct) || 30)));
      let s = 100 - n - w;
      if (s < 5) {
        const diff = 5 - s;
        s = 5;
        if (w - diff >= 5) w -= diff;
        else n = Math.max(10, n - diff);
      }
      const monthlySave = Math.round((numIncome * s) / 100);
      return res.json({
        needsPct: n,
        wantsPct: w,
        savingsPct: s,
        rationale: String(parsed.rationale || buildFallback().rationale),
        estimatedMonths: monthlySave > 0 && numTargetPrice > 0 ? Math.ceil(numTargetPrice / monthlySave) : null,
        targetName,
        source: "gemini",
      });
    } catch (err: any) {
      console.warn("[Budget Simulation Gemini Warning]:", err?.message || err);
      return res.json(buildFallback());
    }
  } catch (err: any) {
    console.warn("[Budget Simulation Endpoint Warning]:", err?.message || err);
    return res.status(500).json({ error: err?.message || "Gagal menjalankan simulasi budget" });
  }
});

// AI Analysis Insights Endpoint (uses Gemini API with smart local fallback)
app.post("/api/ai/analysis-insights", async (req, res) => {
  try {
    const { tab = "pengeluaran", summary = {}, language = "id" } = req.body || {};
    const isEn = language === "en";
    const apiKey = getGeminiApiKey();

    if (!apiKey) {
      return res.json({ insights: null, source: "local" });
    }

    try {
      const ai = getAiClient();
      const prompt = isEn
        ? `Based on this user's live financial analysis (${tab} tab), provide exactly 3 short, specific, actionable suggestions in English citing real Rupiah numbers:
${JSON.stringify(summary)}`
        : `Berdasarkan data analisa keuangan live pengguna berikut (tab ${tab}), berikan TEPAT 3 saran singkat, spesifik, dan actionable dalam Bahasa Indonesia dengan menyebutkan angka Rupiah nyata:
${JSON.stringify(summary)}`;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: prompt,
        system_instruction: "You are MOODUIT Live Financial Analyst. Always produce exactly 3 concise insight items: (1) top category observation, (2) budget absorption/warning or savings ratio, (3) concrete Dream Target acceleration tip. Never invent fake numbers.",
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              insights: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    detail: { type: "string" },
                    type: { type: "string", enum: ["warning", "tip", "info"] },
                  },
                  required: ["title", "detail", "type"],
                },
              },
            },
            required: ["insights"],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
      const items = Array.isArray(parsed.insights) ? parsed.insights.slice(0, 3) : [];
      if (items.length === 0) {
        return res.json({ insights: null, source: "local" });
      }
      return res.json({ insights: items, source: "gemini" });
    } catch (err: any) {
      console.warn("[Analysis Insights Gemini Warning]:", err?.message || err);
      return res.json({ insights: null, source: "local" });
    }
  } catch (err: any) {
    console.warn("[Analysis Insights Endpoint Warning]:", err?.message || err);
    return res.status(500).json({ error: err?.message || "Gagal memuat analisa AI" });
  }
});

// Endpoint Kirim Saran / Masukan ke Email Pengembang
app.post("/api/feedback", async (req: any, res: any) => {
  try {
    const rawName = String(req.body?.userName || "Pengguna MOODUIT").trim().slice(0, 100);
    const rawEmail = String(req.body?.userEmail || "").trim().slice(0, 160);
    const rawSubject = String(req.body?.subject || req.body?.topic || "Saran untuk MOODUIT").trim().replace(/[\r\n]+/g, " ");
    const rawMessage = String(req.body?.message || "").trim();

    if (!rawMessage) {
      return res.status(400).json({ success: false, error: "Pesan saran tidak boleh kosong." });
    }

    const developerEmail = String(
      process.env.DEVELOPER_EMAIL ||
        process.env.VITE_DEVELOPER_EMAIL ||
        "arulsatriaji5@gmail.com",
    ).trim();

    const safeHtml = (str: string) =>
      str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

    const subject = rawSubject;
    const htmlBody = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;border:1px solid #cbd5e1;border-radius:16px;overflow:hidden;">
        <div style="background:#112F58;padding:18px 22px;color:#fff;">
          <h2 style="margin:0;font-size:18px;">${safeHtml(rawSubject)}</h2>
        </div>
        <div style="padding:20px 22px;background:#ffffff;color:#0f172a;">
          <p style="margin:0 0 6px;font-size:14px;"><strong>Nama:</strong> ${safeHtml(rawName)}</p>
          <p style="margin:0 0 14px;font-size:14px;"><strong>Email:</strong> ${safeHtml(rawEmail || "-")}</p>
          <div style="background:#f8fafc;border-left:4px solid #B9AB8C;padding:14px 16px;border-radius:8px;white-space:pre-wrap;font-size:14px;line-height:1.6;">${safeHtml(rawMessage)}</div>
        </div>
      </div>
    `;

    const resendApiKey = process.env.RESEND_API_KEY || process.env.VITE_RESEND_API_KEY || "";
    const smtpEmail = process.env.VITE_SMTP_EMAIL || process.env.SMTP_EMAIL || process.env.GMAIL_USER;
    const smtpPassword = process.env.VITE_SMTP_PASSWORD || process.env.SMTP_PASSWORD || process.env.GMAIL_PASS || process.env.GMAIL_APP_PASSWORD;

    let sent = false;
    let provider = "none";
    let errorMessage = "";

    if (resendApiKey) {
      try {
        const resendRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL || "MOODUIT <onboarding@resend.dev>",
            to: [developerEmail],
            reply_to: rawEmail || undefined,
            subject,
            html: htmlBody,
          }),
        });
        if (resendRes.ok) {
          sent = true;
          provider = "resend";
        } else {
          errorMessage = await resendRes.text();
        }
      } catch (err: any) {
        errorMessage = err?.message || "Resend error";
      }
    }

    if (!sent && smtpEmail && smtpPassword) {
      try {
        const transporter = nodemailer.createTransport({
          service: "gmail",
          auth: { user: smtpEmail, pass: smtpPassword },
        });
        await transporter.sendMail({
          from: `"MOODUIT Feedback" <${smtpEmail}>`,
          to: developerEmail,
          replyTo: rawEmail || undefined,
          subject,
          html: htmlBody,
        });
        sent = true;
        provider = "smtp";
      } catch (err: any) {
        errorMessage = err?.message || "SMTP error";
      }
    }

    if (sent) {
      return res.json({ success: true, provider, developerEmail });
    }

    return res.json({
      success: false,
      fallbackMailto: true,
      developerEmail,
      error: errorMessage || "Layanan email server belum dikonfigurasi.",
    });
  } catch (err: any) {
    console.warn("[Feedback Endpoint Warning]:", err?.message || err);
    return res.status(500).json({
      success: false,
      fallbackMailto: true,
      error: err?.message || "Gagal mengirim saran.",
    });
  }
});

// Global JSON error handler for all /api/* routes so plain text errors never break JSON parsing
app.use('/api', (err: any, _req: any, res: any, _next: any) => {
  console.error('[API Error Handler]:', err?.message || err);
  if (res.headersSent) return;
  return res.status(Number(err?.status) >= 400 && Number(err?.status) < 600 ? Number(err.status) : 500).json({
    error: err?.message || 'Terjadi kesalahan pada server.',
  });
});

// Run background DB init only outside Vercel serverless to prevent top-level cold-start crashes
if (process.env.VERCEL !== "1") {
  ensureDB().catch(err => {
    console.error("Async DB initialization failed on startup:", err.message || err);
  });
}

// Start dev server / serving middleware only if NOT inside Vercel Serverless environment
if (process.env.VERCEL !== "1") {
  (async () => {
    if (process.env.NODE_ENV !== "production") {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.join(process.cwd(), 'dist');
      app.use(express.static(distPath));
      app.get('*', (req: any, res: any) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  })();
}

export default app;
