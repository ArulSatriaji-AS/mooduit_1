// @ts-nocheck
import express from "express";
import path from "path";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import fs from "fs/promises";
import { writeFileSync } from "fs";
import nodemailer from "nodemailer";
import crypto from "crypto";
import { createClient } from "@libsql/client";

dotenv.config({ override: true });

const resolvedFilename = typeof __filename !== "undefined" ? __filename : "";

const resolvedDirname = typeof __dirname !== "undefined"
  ? __dirname
  : (resolvedFilename ? path.dirname(resolvedFilename) : process.cwd());

// Turso Connection Singleton with SQLite local file fallback for maximum resilience
let dbInstance: any = null;

function getDb() {
  if (!dbInstance) {
    const dbUrl = process.env.TURSO_DATABASE_URL || process.env.VITE_TURSO_DATABASE_URL || "file:local.db";
    const dbAuthToken = process.env.TURSO_AUTH_TOKEN || process.env.VITE_TURSO_AUTH_TOKEN;

    if (!process.env.TURSO_DATABASE_URL && !process.env.VITE_TURSO_DATABASE_URL) {
      console.warn("TURSO WARNING: Neither TURSO_DATABASE_URL nor VITE_TURSO_DATABASE_URL is defined. Falling back to local.db");
    }

    dbInstance = createClient({
      url: dbUrl,
      authToken: dbAuthToken,
    });
  }
  return dbInstance;
}

async function initDB() {
  try {
    const db = getDb();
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
        active_mode TEXT DEFAULT 'formula_50_30_20'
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
      await db.execute("ALTER TABLE users ADD COLUMN webhook_token TEXT");
    } catch (err) {}
    try {
      await db.execute("ALTER TABLE users ADD COLUMN last_birthday_year INTEGER");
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

async function ensureDB() {
  if (!dbInitPromise) {
    dbInitPromise = initDB().catch(err => {
      console.error("Async DB initialization failed:", err.message || err);
      dbInitPromise = null;
    });
  }
  await dbInitPromise;
}

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '10mb' }));

app.use((req: any, res: any, next: any) => {
  const origin = req.headers.origin || "*";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, user-email");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

app.use(async (req: any, res: any, next: any) => {
  try {
    await ensureDB();
  } catch (e) {
    console.error("ensureDB middleware error:", e);
  }
  next();
});

app.get('/api/ping', (req, res) => { res.status(200).send('PONG! Backend MOODUIT Menyala!'); });

// Synchronous Routes Definition - Crucial for Vercel Serverless Function Mapping

app.get("/api/transactions", async (req, res) => {
  try {
    const db = getDb();
    const user_email = req.query.user_email || req.headers["user-email"];
    if (!user_email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const result = await db.execute({
      sql: "SELECT * FROM transactions WHERE user_email = ? ORDER BY created_at DESC, id DESC",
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
    const { amount, type, category, description, created_at, id, user_email } = req.body;
    const email = user_email || req.headers["user-email"];
    if (!email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const newTx = {
      id: id ? String(id) : String(Date.now()),
      user_email: String(email),
      amount: Number(amount) || 0,
      type: type === 'income' ? 'income' : 'expense',
      category: category || 'Lainnya',
      description: description || '',
      created_at: created_at || new Date().toISOString().split('T')[0]
    };
    
    await db.execute({
      sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      args: [newTx.id, newTx.user_email, newTx.amount, newTx.type, newTx.category, newTx.description, newTx.created_at]
    });

    // Synchronize and persist streak ONLY on transaction write
    const clientLocalDate = req.body.clientLocalDate || String(newTx.created_at).split('T')[0];
    const streakInfo = await syncUserStreakInDB(db, newTx.user_email, true, clientLocalDate);

    const responsePayload = {
      ...newTx,
      success: true,
      currentStreak: streakInfo.streakCount,
      streakIncreasedToday: streakInfo.streakIncreasedToday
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
    const { amount, type, category, description, created_at, user_email } = req.body;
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
    const updated = {
      id,
      user_email: String(email),
      amount: amount !== undefined ? Number(amount) : Number(existing.amount),
      type: type !== undefined ? (type === 'income' ? 'income' : 'expense') : String(existing.type),
      category: category !== undefined ? category : String(existing.category),
      description: description !== undefined ? description : String(existing.description),
      created_at: created_at !== undefined ? created_at : String(existing.created_at)
    };
    
    await db.execute({
      sql: "UPDATE transactions SET amount = ?, type = ?, category = ?, description = ?, created_at = ? WHERE id = ? AND user_email = ?",
      args: [updated.amount, updated.type, updated.category, updated.description, updated.created_at, id, String(email)]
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

app.get("/api/budgets", async (req, res) => {
  try {
    const db = getDb();
    const user_email = req.query.user_email || req.headers["user-email"];
    if (!user_email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const result = await db.execute({
      sql: "SELECT * FROM budgets WHERE user_email = ?",
      args: [String(user_email)]
    });
    res.json(result.rows[0] || null);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/budgets", async (req, res) => {
  try {
    const db = getDb();
    const { total_income, limit_50, limit_30, limit_20, active_mode, user_email } = req.body;
    const email = user_email || req.headers["user-email"];
    if (!email) {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }

    const newBudget = {
      id: String(email),
      user_email: String(email),
      total_income: Number(total_income) || 0,
      limit_50: Number(limit_50) || 0,
      limit_30: Number(limit_30) || 0,
      limit_20: Number(limit_20) || 0,
      active_mode: active_mode === "custom_budget" ? "custom_budget" : "formula_50_30_20"
    };
    
    await db.execute({
      sql: `INSERT INTO budgets (id, user_email, total_income, limit_50, limit_30, limit_20, active_mode) 
            VALUES (?, ?, ?, ?, ?, ?, ?) 
            ON CONFLICT(id) DO UPDATE SET total_income = excluded.total_income, limit_50 = excluded.limit_50, limit_30 = excluded.limit_30, limit_20 = excluded.limit_20, active_mode = excluded.active_mode`,
      args: [newBudget.id, newBudget.user_email, newBudget.total_income, newBudget.limit_50, newBudget.limit_30, newBudget.limit_20, newBudget.active_mode]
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
    const email = req.body.user_email || req.headers["user-email"];
    const goalId = String(req.params.id || "").trim();

    if (!email || !goalId) {
      return res.status(400).json({ error: "Email dan ID target wajib disertakan" });
    }

    await db.execute({
      sql: "DELETE FROM goals WHERE id = ? AND user_email = ?",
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
        return res.status(200).json({
          id: existingUser.id,
          name: updatedName,
          email: existingUser.email,
          picture: existingUser.picture,
          dob: updatedDob,
          authProvider: 'hybrid',
          message: "Akun Google Anda berhasil dihubungkan dengan kata sandi!"
        });
      }
      return res.status(400).json({ error: "Email sudah terdaftar!" });
    }

    const id = String(Date.now());
    const userDob = String(dob || req.body?.birth_date || "").trim();
    const webhookToken = `mdw_${crypto.randomBytes(24).toString("hex")}`;
    await db.execute({
      sql: "INSERT INTO users (id, name, email, password, dob, webhook_token, authProvider) VALUES (?, ?, ?, ?, ?, ?, 'local')",
      args: [id, name, cleanEmail, password, userDob, webhookToken]
    });

    const sessionToken = `session_${id}_${Date.now()}`;
    res.setHeader('Set-Cookie', `sessionToken=${sessionToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`);

    res.status(201).json({
      id,
      name,
      email: cleanEmail,
      dob: userDob,
      birth_date: userDob,
      webhook_token: webhookToken,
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

    const sessionToken = `session_${user.id}_${Date.now()}`;
    res.setHeader('Set-Cookie', `sessionToken=${sessionToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`);

    let webhookToken = String(user.webhook_token || "").trim();
    if (!webhookToken) {
      webhookToken = `mdw_${crypto.randomBytes(24).toString("hex")}`;
      await db.execute({
        sql: "UPDATE users SET webhook_token = ? WHERE LOWER(email) = LOWER(?)",
        args: [webhookToken, cleanEmail]
      });
    }

    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      picture: user.picture,
      dob: user.dob || "",
      birth_date: user.dob || "",
      webhook_token: webhookToken,
      last_birthday_year: user.last_birthday_year ? Number(user.last_birthday_year) : null,
      authProvider: user.authProvider || 'local',
      sessionToken
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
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

      // Generate a session token
      const sessionToken = crypto.randomBytes(32).toString("hex");
      res.setHeader('Set-Cookie', `sessionToken=${sessionToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`);

      // Redirect to dashboard carrying the unified linked profile info
      const redirectUrl = `/dashboard?token=${sessionToken}&email=${encodeURIComponent(cleanEmail)}&oauth_email=${encodeURIComponent(cleanEmail)}&oauth_name=${encodeURIComponent(dbUser.name || name)}&oauth_picture=${encodeURIComponent(dbUser.picture || picture)}&id=${encodeURIComponent(dbUser.id)}`;
      return res.redirect(302, redirectUrl);
    }

    throw new Error("No authorization code or access token found in Google callback request parameters.");
  } catch (error: any) {
    console.error("CRITICAL AUTH ERROR:", error);
    return res.status(500).send(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Auth Error (X-Ray)</title>
        </head>
        <body style="background-color: #0f172a; color: #f8fafc; font-family: monospace; padding: 40px; line-height: 1.6;">
          <div style="max-width: 800px; margin: 0 auto; background: #1e293b; padding: 30px; border-radius: 12px; border: 1px solid #ef4444; box-shadow: 0 10px 25px rgba(0,0,0,0.5);">
            <h1 style="color: #ef4444; margin-top: 0;">TERJADI KESALAHAN BACKEND (X-RAY)</h1>
            <p>Backend gagal memproses login Google Anda. Detail Error:</p>
            <pre style="color: #f87171; background: #0f172a; padding: 16px; border-radius: 8px; white-space: pre-wrap; word-break: break-all;">${error?.message || String(error)}</pre>
            <pre style="color: #94a3b8; background: #0f172a; padding: 16px; border-radius: 8px; font-size: 12px; white-space: pre-wrap; word-break: break-all;">${error?.stack || 'No stack trace available'}</pre>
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

    const sessionToken = `session_${user.id}_${Date.now()}`;
    res.setHeader('Set-Cookie', `sessionToken=${sessionToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`);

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
    let webhookToken = String(user.webhook_token || "").trim();
    if (!webhookToken) {
      webhookToken = `mdw_${crypto.randomBytes(24).toString("hex")}`;
      await db.execute({
        sql: "UPDATE users SET webhook_token = ? WHERE LOWER(email) = ?",
        args: [webhookToken, cleanEmail]
      });
    }

    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      picture: user.picture,
      dob: user.dob || "",
      birth_date: user.dob || "",
      webhook_token: webhookToken,
      last_birthday_year: user.last_birthday_year ? Number(user.last_birthday_year) : null,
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
      const webhookToken = `mdw_${crypto.randomBytes(24).toString("hex")}`;
      await db.execute({
        sql: "INSERT INTO users (id, name, email, picture, dob, webhook_token, authProvider) VALUES (?, ?, ?, ?, ?, ?, 'local')",
        args: [id, userName, cleanEmail, userPic, userDob, webhookToken]
      });
      const savedUser = { id, name: userName, email: cleanEmail, picture: userPic, dob: userDob, birth_date: userDob, webhook_token: webhookToken, authProvider: 'local' };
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
      webhook_token: existing.webhook_token || "",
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

// Helper to fetch the Gemini API key dynamically, supporting multiple environment formats securely
function getGeminiApiKey(customKey?: string): string {
  // 1. Prioritize custom key explicitly passed from frontend/user settings if provided
  if (customKey && typeof customKey === "string" && customKey.trim().length > 0) {
    return customKey.trim();
  }
  // 2. Read from backend environment variables
  if (typeof process !== "undefined" && process.env) {
    const scannerKey = process.env.SCANNER_GEMINI_KEY;
    if (scannerKey && typeof scannerKey === "string" && scannerKey.trim().length > 0) {
      return scannerKey.trim();
    }
    const envKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (envKey && typeof envKey === "string" && envKey.trim().length > 0 && envKey !== "MY_GEMINI_API_KEY") {
      return envKey.trim();
    }
    const viteKey = process.env.VITE_GEMINI_API_KEY;
    if (viteKey && typeof viteKey === "string" && viteKey.trim().length > 0 && !viteKey.startsWith("gen-lang-client-")) {
      return viteKey.trim();
    }
  }
  return "";
}

let aiInstance: GoogleGenAI | null = null;
let cachedApiKey: string = "";

function getAiClient(customKey?: string): GoogleGenAI {
  const apiKey = getGeminiApiKey(customKey);
  if (!apiKey) {
    throw new Error("API Key Gemini tidak ditemukan atau belum dikonfigurasi");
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
    const { image, mimeType, tempGeminiKey } = req.body;

    if (!image || !mimeType) {
      return res.status(400).json({ error: "Missing image or mimeType" });
    }

    const apiKey = (tempGeminiKey && tempGeminiKey.trim()) || process.env.SCANNER_GEMINI_KEY || process.env.GEMINI_API_KEY || getGeminiApiKey(tempGeminiKey);

    if (!apiKey) {
      return res.status(400).json({ error: 'API Key Scanner tidak ditemukan. Masukkan di pengaturan atau .env' });
    }

    // Sanitize Base64 image data
    const cleanBase64 = image.replace(/^data:image\/[a-zA-Z]+;base64,/, "");

    const prompt = `Anda adalah asisten AI akuntan global profesional. Tugas Anda adalah mengekstrak data dari gambar struk belanja dari negara mana pun, dalam bahasa dan mata uang apa pun.
Berikan HANYA output berupa JSON valid tanpa tambahan teks apa pun, tanpa markdown.

Format JSON yang diwajibkan:
{
  "merchantName": "Nama toko/restoran yang tertera",
  "totalAmount": Angka total akhir yang harus dibayar (tipe data number. Konversi format koma/titik menjadi angka standar, contoh: 50000 atau 15.5),
  "date": "Tanggal transaksi dalam format YYYY-MM-DD",
  "category": "Pilih salah satu yang paling relevan: Kebutuhan Pokok / Makan & Minum / Transportasi / Hiburan / Kesehatan / Pendidikan / Tagihan / Belanja / Lainnya",
  "cashPaid": Angka uang yang dibayarkan pelanggan (jika tidak ada, samakan dengan totalAmount),
  "items": [
    { "namaItem": "Nama barang/pesanan sesuai bahasa aslinya", "harga": Angka harga barang tersebut (tipe data number) }
  ]
}

ATURAN KETAT:
1. Abaikan informasi non-barang seperti "No. order", "Kasir", "Dine in", "Kembali", "Change", "Tax", "VAT", "Tip", atau "Terima Kasih".
2. Jangan masukkan pajak (Tax/VAT) atau Tip sebagai item barang tersendiri.
3. Pastikan 'totalAmount' adalah angka final (Total) yang ditagihkan/harus dibayar.
4. Jika struk berbahasa asing, JANGAN terjemahkan nama barang atau nama toko, tetapi WAJIB pilih 'category' ke dalam salah satu kategori bahasa Indonesia di atas.`;

    const ai = getAiClient(apiKey);
    const candidateModels = ["gemini-2.5-flash", "gemini-1.5-flash", "gemini-2.0-flash"];
    let response: any = null;
    let lastError: any = null;

    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: {
            parts: [
              {
                inlineData: {
                  data: cleanBase64,
                  mimeType: mimeType
                }
              },
              {
                text: prompt
              }
            ]
          },
          config: {
            responseMimeType: "application/json"
          }
        });
        if (response && response.text) {
          break;
        }
      } catch (err: any) {
        lastError = err;
        console.warn(`Model ${modelName} returned error (${err?.message || err}), trying next candidate...`);
      }
    }

    if (!response || !response.text) {
      throw lastError || new Error("Gagal mendapatkan respons dari model AI");
    }

    const rawResponse = response.text || "";
    const cleanJson = rawResponse.replace(/```json/g, '').replace(/```/g, '').trim();
    const jsonMatch = cleanJson.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("Format respons AI tidak valid");
    }
    const result = JSON.parse(jsonMatch[0]);

    if (!result.category) result.category = "Lainnya";
    if (typeof result.totalAmount !== "number") result.totalAmount = Number(result.totalAmount) || 0;
    if (!result.cashPaid) result.cashPaid = result.totalAmount;
    if (!result.date) result.date = new Date().toISOString().split('T')[0];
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

    return res.status(200).json({
      isFallback: false,
      ...result
    });
  } catch (error: any) {
    console.error("Error processing receipt with Gemini:", error);
    return res.status(500).json({ 
      error: 'Gagal menganalisis struk', 
      details: error.message 
    });
  }
});

// API Chat Advisor
function parseSmartTransactionFallback(userMessage: string) {
  if (!userMessage) return null;
  const text = userMessage.toLowerCase();
  
  // If message looks like a question or consultation rather than an explicit command to record a transaction, do not auto-record
  const isQuestionOrConsultation = 
    text.includes("?") || 
    text.includes("gimana") || 
    text.includes("bagaimana") || 
    text.includes("boleh") || 
    text.includes("haruskah") || 
    text.includes("apakah") || 
    text.includes("saran") || 
    text.includes("konsultasi") || 
    text.includes("menurut") || 
    text.includes("kenapa") ||
    text.includes("saranmu");

  const isExplicitRecordCommand = 
    text.includes("catat") || 
    text.includes("rekam") || 
    text.includes("masukkan") || 
    text.includes("tambah") || 
    text.includes("input");

  if (isQuestionOrConsultation && !isExplicitRecordCommand) {
    return null;
  }

  let amount = 0;
  const rbMatch = text.match(/(\d+(?:[\.,]\d+)?)\s*(?:rb|k|ribu)/i);
  const jtMatch = text.match(/(\d+(?:[\.,]\d+)?)\s*(?:jt|juta)/i);
  const plainNumMatch = text.match(/(?:rp\.?|sebesar)?\s*(\d{1,3}(?:\.\d{3})+|\d+)/i);

  if (rbMatch) {
    amount = Math.round(parseFloat(rbMatch[1].replace(',', '.')) * 1000);
  } else if (jtMatch) {
    amount = Math.round(parseFloat(jtMatch[1].replace(',', '.')) * 1000000);
  } else if (plainNumMatch) {
    const rawDigits = plainNumMatch[1].replace(/\./g, '');
    amount = parseInt(rawDigits, 10);
  }

  let type: "expense" | "income" = "expense";
  if (text.includes("pemasukan") || text.includes("gaji") || text.includes("dapat") || text.includes("terima") || text.includes("bonus") || text.includes("income")) {
    type = "income";
  }

  let category = "Lainnya";
  if (type === "income") {
    if (text.includes("gaji")) category = "Gaji";
    else if (text.includes("investasi") || text.includes("saham") || text.includes("crypto")) category = "Investasi";
    else category = "Lainnya";
  } else {
    if (text.includes("kopi") || text.includes("makan") || text.includes("minum") || text.includes("kuliner") || text.includes("jajan") || text.includes("resto")) category = "Makan & Minum";
    else if (text.includes("bensin") || text.includes("ojek") || text.includes("grab") || text.includes("gojek") || text.includes("angkot") || text.includes("tiket") || text.includes("bus")) category = "Transportasi";
    else if (text.includes("listrik") || text.includes("air") || text.includes("internet") || text.includes("kos") || text.includes("tagihan") || text.includes("pulsa")) category = "Tagihan";
    else if (text.includes("film") || text.includes("game") || text.includes("nonton") || text.includes("hiburan")) category = "Hiburan";
    else if (text.includes("obat") || text.includes("dokter") || text.includes("kesehatan") || text.includes("apotek")) category = "Kesehatan";
    else if (text.includes("baju") || text.includes("sepatu") || text.includes("belanja")) category = "Belanja";
    else if (text.includes("beras") || text.includes("sembako") || text.includes("pokok") || text.includes("pasar")) category = "Kebutuhan Pokok";
  }

  let cleaned = userMessage
    .replace(/\b(?:catat|tolong|masukkan|rekam|tambah|input|pengeluaran|pemasukan|saya|hari|ini|ada|tadi|sebesar|rp|ribu|rb|jt|juta|k|\d+)\b/gi, '')
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim();

  // Keep max 2-3 words
  const words = cleaned.split(/\s+/).filter(Boolean);
  let notes = "";
  if (words.length > 0) {
    notes = words.slice(0, 3).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
  }

  if (!notes || notes.length < 2) {
    notes = type === "income" ? "Pemasukan" : (category !== "Lainnya" ? category : "Pengeluaran");
  }

  if (amount > 0 && (isExplicitRecordCommand || text.includes("pengeluaran") || text.includes("pemasukan"))) {
    return {
      action: "ADD_TRANSACTION",
      type,
      amount,
      category,
      notes
    };
  }
  return null;
}

function generateSmartConsultationFallback(userMessage: string, financialContext: any): string {
  if (!userMessage) {
    return "Ada yang ingin kamu diskusikan tentang keuanganmu hari ini? Kamu bisa bertanya saran alokasi budget, target impian, atau tips penghematan! 😊";
  }
  const text = userMessage.toLowerCase();

  let amount = 0;
  const rbMatch = text.match(/(\d+(?:[\.,]\d+)?)\s*(?:rb|k|ribu)/i);
  const jtMatch = text.match(/(\d+(?:[\.,]\d+)?)\s*(?:jt|juta)/i);
  const plainNumMatch = text.match(/(?:rp\.?|sebesar)?\s*(\d{1,3}(?:\.\d{3})+|\d+)/i);
  if (rbMatch) {
    amount = Math.round(parseFloat(rbMatch[1].replace(',', '.')) * 1000);
  } else if (jtMatch) {
    amount = Math.round(parseFloat(jtMatch[1].replace(',', '.')) * 1000000);
  } else if (plainNumMatch) {
    amount = parseInt(plainNumMatch[1].replace(/\./g, ''), 10) || 0;
  }

  const balance = financialContext?.totalBalance ?? financialContext?.summary?.balance ?? 0;
  const income = financialContext?.totalIncome ?? financialContext?.summary?.totalIncome ?? 0;
  const expense = financialContext?.totalExpense ?? financialContext?.summary?.totalExpense ?? 0;

  let itemName = "barang tersebut";
  const itemMatch = userMessage.match(/(?:beli|bayar|jajan|nonton|tiket|pesan|order|sewa)\s+([a-zA-Z0-9\s]+?)(?:\s+harga|\s+sebesar|\s+rp|\s+\d|$)/i);
  if (itemMatch && itemMatch[1] && itemMatch[1].trim().length > 1) {
    itemName = itemMatch[1].trim();
  }

  const formattedAmount = amount > 0 ? `Rp ${amount.toLocaleString("id-ID")}` : itemName;

  // Inquiry about buying something or expenses
  if (amount > 0 || text.includes("beli") || text.includes("jam") || text.includes("barang") || text.includes("sepatu") || text.includes("baju") || text.includes("hp") || text.includes("kopi") || text.includes("gadget")) {
    let balanceAnalysis = "";
    if (amount > 0) {
      const remaining = balance - amount;
      if (balance <= 0) {
        balanceAnalysis = `Waduh, saldomu saat ini Rp 0! Membeli ${itemName} seharga ${formattedAmount} mending ditunda dulu deh, jujurly ini red flag keuangan! 😭`;
      } else if (remaining < 0) {
        balanceAnalysis = `Waduh, saldomu cuma Rp ${balance.toLocaleString("id-ID")} kok mau beli ${itemName} seharga ${formattedAmount}? 😭 Ini minus Rp ${Math.abs(remaining).toLocaleString("id-ID")} dari total hartamu, fix red flag keuangan nih! Mending tunda dulu!`;
      } else {
        const percentage = Math.round((amount / balance) * 100);
        if (percentage > 10) {
          balanceAnalysis = `Waduh, saldomu tinggal Rp ${balance.toLocaleString("id-ID")} kok mau beli ${itemName} seharga ${formattedAmount} (${percentage}% dari total hartamu)? 😭 Red flag keuangan nih! Mending pikir-pikir lagi deh, sisa saldomu nanti tinggal Rp ${remaining.toLocaleString("id-ID")}.`;
        } else {
          balanceAnalysis = `Harga ${itemName} ini (${formattedAmount}) berkisar ${percentage}% dari total saldomu (Rp ${balance.toLocaleString("id-ID")}). Sisa saldomu nanti Rp ${remaining.toLocaleString("id-ID")}. Masih di bawah 10% jadi tergolong aman, tapi pastikan kebutuhan pokokmu bulan ini sudah aman ya! 👍`;
        }
      }
    } else {
      balanceAnalysis = `Mengenai rencana pembelian ${itemName}, yuk cek dulu total saldomu (Rp ${balance.toLocaleString("id-ID")}). Pastikan pengeluaran ini tidak mengganggu pos kebutuhan utama!`;
    }

    return `${balanceAnalysis}\n\n` +
           `💡 **Tips Bijak MOODUIT**:\n` +
           `1. **Aturan 50/30/20**: Pastikan pengeluaran ini masuk alokasi 30% Keinginan.\n` +
           `2. **Jeda 24 Jam**: Coba beri jeda 24 jam sebelum checkout untuk menghindari impulse buying.\n\n` +
           `Kalau kamu tetap mau beli, ketik: "catat pengeluaran beli ${itemName} ${amount > 0 ? formattedAmount : ''}".`;
  }

  // Financial condition or health check
  if (text.includes("kondisi") || text.includes("sehat") || text.includes("keuangan saya") || text.includes("analisa") || text.includes("ringkasan") || text.includes("bagaimana")) {
    return `Berikut ringkasan analisa kondisi keuanganmu saat ini berdasarkan data real-time:\n\n` +
           `- 💵 Total Pemasukan Bulan Ini: Rp ${income.toLocaleString("id-ID")}\n` +
           `- 💸 Total Pengeluaran Bulan Ini: Rp ${expense.toLocaleString("id-ID")}\n` +
           `- 🏦 Total Saldo Aktif: Rp ${balance.toLocaleString("id-ID")}\n\n` +
           `Saran dari MOODUIT AI: Jaga pengeluaran rutin agar tetap berada di bawah 50% dari total pemasukan, dan alokasikan minimal 20% untuk tabungan/dana darurat! 👍`;
  }

  // Savings / Investment / Goals
  if (text.includes("nabung") || text.includes("tabungan") || text.includes("investasi") || text.includes("impian") || text.includes("wishlist") || text.includes("cepat")) {
    return `Berikut tips menabung efektif dari MOODUIT AI:\n\n` +
           `1. 🎯 **Prinsip Pay Yourself First**: Sisihkan minimal 20% dari total pemasukanmu (Rp ${income > 0 ? income.toLocaleString("id-ID") : 'pemasukanmu'}) begitu cair.\n` +
           `2. 📌 **Gunakan Target Impian**: Buat target spesifik di menu Wishlist MOODUIT untuk memantau progres secara berkala.\n` +
           `3. 📉 **Evaluasi Kebocoran Halus**: Cek transaksi rutin seperti jajan kopi harian atau langganan yang jarang dipakai.\n\n` +
           `Total saldomu saat ini Rp ${balance.toLocaleString("id-ID")}. Konsistensi kecil setiap hari akan membawa hasil besar! 🚀`;
  }

  return `Sebagai MOODUIT AI, saya siap membantumu mengelola keuangan secara bijak! Kamu bisa berkonsultasi mengenai alokasi budget 50/30/20, evaluasi rencana belanja, tips menabung, atau meminta saya mencatat transaksi baru secara langsung. Ada yang ingin kamu diskusikan lagi? 😊`;
}

app.post("/api/chat", async (req, res) => {
  let messages: any[] = [];
  let language = "id";
  let targetImpian: any[] = [];
  let userMessage = "";
  let financialContext: any = null;

  try {
    const db = getDb();
    const body = req.body || {};
    messages = body.messages || [];
    language = body.language || "id";
    targetImpian = body.targetImpian || [];
    const tempGeminiKey = body.tempGeminiKey || "";
    userMessage = messages[messages.length - 1]?.text || "";

    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: "Messages array is required" });
    }

    financialContext = body.financialContext;
    if (!financialContext) {
      // Build server-side fallback
      const user_email = body.user_email || req.headers["user-email"] || "";
      let dbTransactions = [];
      if (user_email) {
        const txResult = await db.execute({
          sql: "SELECT * FROM transactions WHERE user_email = ? ORDER BY created_at DESC",
          args: [String(user_email)]
        });
        dbTransactions = txResult.rows;
      } else {
        const txResult = await db.execute("SELECT * FROM transactions");
        dbTransactions = txResult.rows;
      }
      
      const totalIncome = dbTransactions.filter((t: any) => t.type === 'income').reduce((acc: number, t: any) => acc + Number(t.amount || 0), 0);
      const totalExpense = dbTransactions.filter((t: any) => t.type === 'expense').reduce((acc: number, t: any) => acc + Number(t.amount || 0), 0);
      const totalSaldo = totalIncome - totalExpense;

      // Get budget
      let budgets: any[] = [];
      if (user_email) {
        const budgetResult = await db.execute({
          sql: "SELECT * FROM budgets WHERE user_email = ?",
          args: [String(user_email)]
        });
        const rawBudget = budgetResult.rows[0];
        if (rawBudget) {
          budgets = [
            { kategori: "Kebutuhan Pokok (50%)", limit: rawBudget.limit_50, deskripsi: "Untuk makanan, tagihan, transportasi, dan kebutuhan esensial lainnya." },
            { kategori: "Jajan / Keinginan (30%)", limit: rawBudget.limit_30, deskripsi: "Untuk hiburan, belanja non-primer, kopi, dan rekreasi." },
            { kategori: "Tabungan / Investasi (20%)", limit: rawBudget.limit_20, deskripsi: "Untuk kantong dana darurat, investasi masa depan, dan impian." }
          ];
        }
      }

      // Get goals
      let goals: any[] = [];
      if (user_email) {
        const goalsResult = await db.execute({
          sql: "SELECT * FROM goals WHERE user_email = ?",
          args: [String(user_email)]
        });
        goals = goalsResult.rows.map((item: any) => ({
          id: item.id,
          name: item.nama || item.name || "Impian",
          price: Number(item.harga || item.price) || 0
        }));
      }

      financialContext = {
        summary: { balance: totalSaldo, totalIncome, totalExpense },
        smartBudget: budgets,
        recentTransactions: dbTransactions.slice(0, 10).map((t: any) => ({
          id: t.id,
          amount: Number(t.amount) || 0,
          type: t.type === 'income' ? 'pemasukan' : 'pengeluaran',
          category: t.category,
          description: t.description,
          date: t.created_at
        })),
        savingsGoals: goals
      };
    }

    const totalBalance = financialContext?.totalBalance ?? financialContext?.summary?.balance ?? 0;
    const totalIncome = financialContext?.totalIncome ?? financialContext?.summary?.totalIncome ?? 0;
    const totalExpense = financialContext?.totalExpense ?? financialContext?.summary?.totalExpense ?? 0;

    const userStats = `
[DATA KEUANGAN AKTUAL PENGGUNA SAAT INI]:
- Total Saldo Aktif: Rp ${totalBalance.toLocaleString('id-ID')}
- Total Pemasukan Bulan Ini: Rp ${totalIncome.toLocaleString('id-ID')}
- Total Pengeluaran Bulan Ini: Rp ${totalExpense.toLocaleString('id-ID')}
`;

    const systemInstruction = 
      `Kamu adalah "MOODUIT AI", asisten keuangan cerdas, asyik, dan realistis untuk Gen Z.\n` +
      `Gunakan bahasa Indonesia yang kasual, friendly, kadang menggunakan istilah gaul secukupnya (seperti 'waduh', 'jujurly', 'red flag', 'mending'), tapi jangan berlebihan. Tetap terlihat pintar dan profesional.\n\n` +
      `${userStats}\n\n` +
      `ATURAN WAJIB SAAT MENGANALISIS RENCANA PEMBELIAN:\n` +
      `1. Hitung Persentase Akurat: Bandingkan harga barang/jasa dengan total saldo aktif pengguna saat ini. Sebutkan persentasenya secara jelas.\n` +
      `2. Roasting Edukatif (PENTING!): JIKA barang yang ingin dibeli bersifat konsumtif/keinginan semata (seperti kopi, jajan, game, tiket konser, baju, hobi) DAN harganya MELEBIHI 10% dari total saldo, kamu WAJIB menegur pengguna. Gunakan gaya bahasa yang agak sarkas/lucu tapi menyadarkan. Contoh: "Waduh, saldomu tinggal segitu kok mau beli kopi seharga 30% dari total hartamu? 😭 Red flag keuangan nih!".\n` +
      `3. Mode Aman: Jika persentase di bawah 10% atau untuk kebutuhan pokok, berikan lampu hijau dan saran bijak (ingatkan aturan 50/30/20 atau jeda 24 jam).\n` +
      `4. Call to Action (CTA) Dinamis: Di akhir jawaban, WAJIB berikan template perintah pencatatan yang MENYEBUTKAN SPESIFIK NAMA BARANGNYA. Jangan gunakan nama generik. Contoh jika user ingin beli kopi Rp 60.000: "Kalau kamu tetap mau beli, ketik: 'catat pengeluaran beli kopi Rp 60.000'".\n\n` +
      `ATURAN KERJA UTAMA:\n` +
      `- KASUS 1 (Konsultasi / Tanya Jawab / Diskusi): Jika user bertanya opini, tips, atau diskusi (misal: "boleh gak beli jam 200rb?", "gimana cara nabung cepat?", "bagaimana kondisi keuangan saya?"), berikan analisa finansial yang logis, santai, dan langsung menjawab pertanyaannya berdasarkan data keuangan aktual dan aturan roasting di atas. JANGAN keluarkan format JSON sama sekali!\n` +
      `- KASUS 2 (Perintah Catat Transaksi): HANYA JIKA user menyuruh mencatat pemasukan/pengeluaran, balas dengan konfirmasi ramah DAN sertakan blok JSON di akhir teks berformat persis seperti ini:\n\n` +
      `\`\`\`json\n` +
      `{\n` +
      `  "action": "ADD_TRANSACTION",\n` +
      `  "type": "expense" atau "income",\n` +
      `  "amount": <angka integer nominal tanpa tanda titik/koma/simbol>,\n` +
      `  "category": "<Kategori standar paling sesuai>",\n` +
      `  "notes": "<deskripsi/nama transaksi yang sangat singkat>"\n` +
      `}\n` +
      `\`\`\`\n\n` +
      `ATURAN KHUSUS MENGURANGI/MERANGKUM NAMA TRANSAKSI ("notes"): \n` +
      `Kamu harus merangkum 'title' atau 'nama transaksi' ("notes") menjadi SANGAT SINGKAT (Maksimal 2-3 kata). JANGAN PERNAH menggunakan kata-kata percakapan user (seperti 'catat pengeluaran', 'saya hari ini ada', 'tadi saya beli') sebagai judul. Contoh: Jika user berkata 'catat pengeluaran saya hari ini beli nasi goreng 15 ribu', maka 'title'/'notes' harus diisi 'Beli Nasi Goreng'. Jika user bilang 'catat pemasukan saya hari ini 500.000', maka 'title'/'notes' diisi 'Pendapatan' atau 'Pemasukan'.\n\n` +
      `ATURAN KHUSUS BALASAN TEKS (RESPONSE MESSAGE):\n` +
      `Saat membuat kalimat balasan, buatlah natural dan singkat. JANGAN membaca ulang 'title' yang mentah. Cukup katakan: 'Sip! Pemasukan Rp500.000 sudah dicatat ya! 👍'\n\n` +
      `Aturan Kategori Standar MOODUIT:\n` +
      `- "Kebutuhan Pokok" (untuk sembako, belanja harian primer)\n` +
      `- "Transportasi" (untuk ojek online, bensin, tiket kendaraan)\n` +
      `- "Hiburan" (untuk film, game, rekreasi)\n` +
      `- "Makan & Minum" (untuk kopi, makan di luar, jajan kuliner)\n` +
      `- "Kesehatan" (untuk obat, konsultasi dokter, vitamin)\n` +
      `- "Pendidikan" (untuk buku, kursus, spp)\n` +
      `- "Tagihan" (untuk listrik, air, internet, sewa kos)\n` +
      `- "Belanja" (untuk baju, gadget, belanja harian non-primer)\n` +
      `- "Gaji" (untuk pemasukan utama bulanan)\n` +
      `- "Investasi" (untuk saham, emas, reksa dana)\n` +
      `- "Lainnya" (jika tidak masuk ke kategori mana pun)\n\n` +
      `Sangat penting: Jangan sertakan blok JSON ini jika pengguna hanya berkonsultasi, bertanya saran, atau mengobrol biasa tanpa meminta pencatatan transaksi baru.`;

    const prompt = "Kamu adalah MOODUIT AI Advisor, penasihat keuangan pribadi yang empatik, cerdas, dan jujur. " +
"BERIKUT ADALAH DATA KEUANGAN ASLI USER SAAT INI (Gunakan HANYA data ini untuk menjawab, JANGAN halusinasi/mengarang angka lain): \n" +
JSON.stringify(financialContext, null, 2) + "\n\n" +
"Pertanyaan User: " + userMessage;

    // Convert front-end messages { text: string, isAi: boolean } to Gemini { role: 'user'|'model', parts: [{ text: string }] }
    const contents = messages.map((m, idx) => {
      const isLast = idx === messages.length - 1;
      return {
        role: m.isAi ? "model" : "user",
        parts: [{ text: (isLast && !m.isAi) ? prompt : m.text }]
      };
    });

    const apiKey = getGeminiApiKey(tempGeminiKey);
    let responseText = "";

    if (apiKey) {
      try {
        const ai = getAiClient(tempGeminiKey);
        let attempts = 0;
        const maxAttempts = 3;

        while (attempts < maxAttempts) {
          try {
            const response = await ai.models.generateContent({
              model: "gemini-1.5-flash",
              contents: contents,
              config: {
                systemInstruction: systemInstruction,
                temperature: 0.7,
              }
            });
            if (response && response.text) {
              responseText = response.text;
              break;
            } else {
              throw new Error("No response text received from model");
            }
          } catch (err: any) {
            attempts++;
            const rawErrStr = err?.message || String(err);
            const errMsg = rawErrStr.toLowerCase();

            const isKeyError = errMsg.includes("api_key") || 
                               errMsg.includes("api key") || 
                               errMsg.includes("invalid") || 
                               errMsg.includes("unauthorized") || 
                               errMsg.includes("400") || 
                               errMsg.includes("401") || 
                               errMsg.includes("403");

            if (isKeyError) {
              throw err;
            }

            const isRetryable = errMsg.includes("503") || 
                                errMsg.includes("high demand") || 
                                errMsg.includes("overloaded") || 
                                errMsg.includes("resource exhausted") ||
                                errMsg.includes("rate limit") ||
                                errMsg.includes("unavailable") ||
                                errMsg.includes("temp") ||
                                errMsg.includes("limit exceeded");

            if (isRetryable && attempts < maxAttempts) {
              await new Promise((resolve) => setTimeout(resolve, 1500));
            } else {
              throw err;
            }
          }
        }
      } catch (err) {
        console.warn("[AI Chat Backend] Gemini API unavailable or key invalid. Falling back to local smart advisor.");
      }
    }

    // Safe JSON extraction: parse Gemini response on server side safely
    let rawResponse = responseText || "";
    let cleanReply = rawResponse;
    let actionPayload: any = null;

    if (rawResponse) {
      try {
        const jsonRegex = /\{[\s\S]*?"action"\s*:\s*"ADD_TRANSACTION"[\s\S]*?\}/i;
        const match = rawResponse.match(jsonRegex) || 
                      rawResponse.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);

        if (match && match[0]) {
          let jsonCandidate = match[1] ? match[1].trim() : match[0].trim();
          if (jsonCandidate.startsWith("```")) {
            jsonCandidate = jsonCandidate.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
          }
          const parsed = JSON.parse(jsonCandidate);
          if (parsed && (parsed.action === "ADD_TRANSACTION" || parsed.amount || parsed.type)) {
            actionPayload = parsed;
            cleanReply = rawResponse.replace(match[0], "").trim();
          }
        }
      } catch (parseError) {
        console.warn("[Safe Parse Info]: Non-transaction message or parse skipped.");
      }

      cleanReply = cleanReply.replace(/```json\s*/gi, "").replace(/```\s*/gi, "").trim();
    }

    // Smart Local Fallback ONLY if Gemini didn't return text
    if (!cleanReply && !actionPayload) {
      const fallbackPayload = parseSmartTransactionFallback(userMessage);
      if (fallbackPayload) {
        actionPayload = fallbackPayload;
        const typeLabel = fallbackPayload.type === "income" ? "Pemasukan" : "Pengeluaran";
        cleanReply = `Sip! ${typeLabel} Rp ${fallbackPayload.amount.toLocaleString("id-ID")} sudah dicatat ya! 👍`;
      } else {
        cleanReply = generateSmartConsultationFallback(userMessage, financialContext);
      }
    }

    if (!cleanReply && actionPayload) {
      const nom = Number(actionPayload.amount) || 0;
      const typeLabel = actionPayload.type === "income" ? "Pemasukan" : "Pengeluaran";
      cleanReply = `Sip! ${typeLabel} Rp ${nom.toLocaleString("id-ID")} sudah dicatat ya! 👍`;
    }

    return res.json({ 
      reply: cleanReply, 
      text: cleanReply,
      actionPayload: actionPayload 
    });
  } catch (error: any) {
    console.log("[AI Chat] Using smart consultation fallback.");
    const consultationFallback = generateSmartConsultationFallback(userMessage, financialContext);
    return res.json({ 
      reply: consultationFallback, 
      text: consultationFallback, 
      actionPayload: null 
    });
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

    const apiKey = getGeminiApiKey(tempGeminiKey);
    let motivationText = "";

    if (apiKey) {
      try {
        const ai = getAiClient(tempGeminiKey);
        const response = await ai.models.generateContent({
          model: "gemini-1.5-flash",
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }]
            }
          ],
          config: {
            systemInstruction: systemInstruction,
            temperature: 0.8,
          }
        });
        if (response && response.text) {
          motivationText = response.text.trim().replace(/^["'“«]+|["'”»]+$/g, '');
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

    const apiKey = getGeminiApiKey(tempGeminiKey);
    let adviceText = "";

    if (apiKey) {
      try {
        const ai = getAiClient(tempGeminiKey);
        const response = await ai.models.generateContent({
          model: "gemini-1.5-flash",
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }]
            }
          ],
          config: {
            systemInstruction: systemInstruction,
            temperature: 0.8,
            maxOutputTokens: 30,
          }
        });
        if (response && response.text) {
          adviceText = response.text.trim().replace(/^["'“«]+|["'”»]+$/g, '');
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
// FITUR 1: WEBHOOK AUTO-TRACKING NOTIFIKASI HP (AI PARSER)
// ====================================================================
const WEBHOOK_MOODUIT_CATEGORIES = [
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

function createWebhookToken(): string {
  return `mdw_${crypto.randomBytes(24).toString("hex")}`;
}

async function ensureWebhookTokenForUser(db: any, email: string) {
  const cleanEmail = String(email).trim().toLowerCase();
  const userRes = await db.execute({
    sql: "SELECT id, email, webhook_token FROM users WHERE LOWER(email) = ?",
    args: [cleanEmail],
  });

  if (userRes.rows.length === 0) {
    const newId = String(Date.now());
    const newToken = createWebhookToken();
    const fallbackName = cleanEmail.split("@")[0] || "Sobat Cuan";
    await db.execute({
      sql: "INSERT INTO users (id, name, email, webhook_token, authProvider) VALUES (?, ?, ?, ?, 'local')",
      args: [newId, fallbackName, cleanEmail, newToken],
    });
    return newToken;
  }

  const existingToken = String(userRes.rows[0].webhook_token || "").trim();
  if (existingToken) {
    return existingToken;
  }

  const generated = createWebhookToken();
  await db.execute({
    sql: "UPDATE users SET webhook_token = ? WHERE LOWER(email) = ?",
    args: [generated, cleanEmail],
  });
  return generated;
}

app.get("/api/webhook/token", async (req: any, res: any) => {
  try {
    const db = getDb();
    const email = req.query.email || req.query.user_email || req.headers["user-email"];
    if (!email || typeof email !== "string") {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const webhook_token = await ensureWebhookTokenForUser(db, email);
    return res.json({ webhook_token });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Gagal mengambil webhook token" });
  }
});

app.post("/api/webhook/token/reset", async (req: any, res: any) => {
  try {
    const db = getDb();
    const email = req.body?.email || req.body?.user_email || req.headers["user-email"];
    if (!email || typeof email !== "string") {
      return res.status(400).json({ error: "Email pengguna wajib disertakan" });
    }
    const cleanEmail = email.trim().toLowerCase();
    const newToken = createWebhookToken();
    const existing = await db.execute({
      sql: "SELECT id FROM users WHERE LOWER(email) = ?",
      args: [cleanEmail],
    });
    if (existing.rows.length === 0) {
      await db.execute({
        sql: "INSERT INTO users (id, name, email, webhook_token, authProvider) VALUES (?, ?, ?, ?, 'local')",
        args: [String(Date.now()), cleanEmail.split("@")[0] || "Sobat Cuan", cleanEmail, newToken],
      });
    } else {
      await db.execute({
        sql: "UPDATE users SET webhook_token = ? WHERE LOWER(email) = ?",
        args: [newToken, cleanEmail],
      });
    }
    return res.json({ success: true, webhook_token: newToken });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Gagal mereset webhook token" });
  }
});

app.post("/api/webhook/notification", async (req: any, res: any) => {
  try {
    const db = getDb();
    const body = req.body || {};
    const token = typeof body.token === "string" ? body.token.trim() : "";
    const appName = typeof body.app_name === "string" ? body.app_name.trim().slice(0, 80) : "Notifikasi HP";
    const notificationText = typeof body.notification_text === "string" ? body.notification_text.trim() : "";
    const clientLocalDate = typeof body.clientLocalDate === "string" ? body.clientLocalDate.trim() : "";

    if (!token) {
      return res.status(401).json({ error: "Token webhook wajib disertakan." });
    }
    if (!notificationText || notificationText.length > 2000) {
      return res.status(400).json({ error: "Teks notifikasi wajib diisi (maksimal 2000 karakter)." });
    }

    const userRes = await db.execute({
      sql: "SELECT id, name, email, webhook_token FROM users WHERE webhook_token = ?",
      args: [token],
    });
    if (userRes.rows.length === 0) {
      return res.status(401).json({ error: "Token webhook tidak valid atau telah direset." });
    }
    const targetUser = userRes.rows[0];
    const userEmail = String(targetUser.email || "").trim();

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return res.status(503).json({
        error: "GEMINI_API_KEY belum dikonfigurasi di server. Tambahkan GEMINI_API_KEY di environment agar AI Parser dapat bekerja.",
      });
    }

    const ai = getAiClient(apiKey);
    const extractionPrompt = `Analisis notifikasi aplikasi HP berikut menjadi data transaksi keuangan terstruktur.

Sumber Aplikasi (app_name): ${appName || "Tidak diketahui"}
Isi Notifikasi (notification_text): ${notificationText}

Aturan ekstraksi:
1. jenis: wajib "pengeluaran" atau "pemasukan".
   - Kata kunci pengeluaran: "berhasil transfer ke", "pembayaran", "debit", "bayar", "transaksi", "pembelian", "keluar", "terpotong".
   - Kata kunci pemasukan: "transfer masuk", "top up", "menerima", "dana masuk", "gaji", "cashback", "refund".
2. nominal: angka integer bersih tanpa titik, koma, atau simbol mata uang (contoh: Rp 35.000 -> 35000).
3. kategori: pilih SATU yang paling sesuai dari daftar resmi MOODUIT berikut:
   "Kebutuhan Pokok", "Transportasi", "Hiburan", "Makan & Minum", "Kesehatan", "Pendidikan", "Tagihan", "Belanja", "Lainnya".
4. catatan: ringkasan singkat nama merchant/pengirim + sumber aplikasi dalam kurung, contoh: "Ayam Geprek Bensu (GoPay)" atau "Kopi Kenangan (GoPay)".`;

    const aiResponse = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: extractionPrompt,
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            jenis: {
              type: Type.STRING,
              enum: ["pengeluaran", "pemasukan"],
              description: "Jenis transaksi: pengeluaran atau pemasukan",
            },
            nominal: {
              type: Type.INTEGER,
              description: "Nominal transaksi dalam bilangan bulat positif tanpa simbol Rp atau pemisah ribuan",
            },
            kategori: {
              type: Type.STRING,
              enum: [...WEBHOOK_MOODUIT_CATEGORIES],
              description: "Kategori resmi MOODUIT yang paling sesuai",
            },
            catatan: {
              type: Type.STRING,
              description: "Ringkasan merchant atau pengirim disertai sumber aplikasi, misal: Kopi Kenangan (GoPay)",
            },
          },
          required: ["jenis", "nominal", "kategori", "catatan"],
        },
      },
    });

    if (!aiResponse?.text) {
      return res.status(502).json({ error: "AI gagal mengembalikan hasil ekstraksi notifikasi." });
    }

    let parsed: any = null;
    try {
      parsed = JSON.parse(aiResponse.text);
    } catch {
      const jsonMatch = String(aiResponse.text).match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
      }
    }

    if (!parsed) {
      return res.status(502).json({ error: "Format respons AI tidak valid." });
    }

    const jenis = parsed.jenis === "pemasukan" ? "pemasukan" : "pengeluaran";
    const nominal = Math.max(0, Math.round(Number(String(parsed.nominal).replace(/[^\d]/g, "")) || 0));
    const kategori = WEBHOOK_MOODUIT_CATEGORIES.includes(parsed.kategori)
      ? parsed.kategori
      : "Lainnya";
    const catatan = String(parsed.catatan || `${appName || "Webhook"}`).trim().slice(0, 160);

    if (nominal <= 0) {
      return res.status(422).json({
        error: "Nominal transaksi tidak ditemukan di teks notifikasi. Pastikan notifikasi memuat jumlah uang.",
      });
    }

    const localDate = /^\d{4}-\d{2}-\d{2}$/.test(clientLocalDate)
      ? clientLocalDate
      : getDatePartsInTimeZone(new Date(), process.env.BIRTHDAY_TIMEZONE || "Asia/Makassar");
    const createdAt =
      typeof localDate === "string"
        ? localDate
        : `${localDate.year}-${localDate.month}-${localDate.day}`;

    const newTx = {
      id: `${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      user_email: userEmail,
      amount: nominal,
      type: jenis === "pemasukan" ? "income" : "expense",
      category: kategori,
      description: catatan,
      created_at: createdAt,
    };

    await db.execute({
      sql: "INSERT INTO transactions (id, user_email, amount, type, category, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      args: [newTx.id, newTx.user_email, newTx.amount, newTx.type, newTx.category, newTx.description, newTx.created_at],
    });

    const streakInfo = await syncUserStreakInDB(db, userEmail, true, createdAt);

    return res.status(201).json({
      success: true,
      parsed: {
        jenis,
        nominal,
        kategori,
        catatan,
      },
      transaction: {
        ...newTx,
        currentStreak: streakInfo.streakCount,
        streakIncreasedToday: streakInfo.streakIncreasedToday,
      },
      currentStreak: streakInfo.streakCount,
      streakIncreasedToday: streakInfo.streakIncreasedToday,
    });
  } catch (err: any) {
    console.error("Webhook notification parser error:", err);
    return res.status(500).json({ error: err?.message || "Gagal memproses notifikasi webhook" });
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

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        temperature: 0.85,
      },
    });

    const message = String(response?.text || "").trim().replace(/^["'“«]+|["'”»]+$/g, "");
    if (!message) {
      return res.status(502).json({ error: "AI gagal membuat ucapan ulang tahun." });
    }
    return res.json({ message });
  } catch (err: any) {
    console.error("Birthday AI message error:", err);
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

// Asynchronous background database initialization so it never blocks startup or serverless container boot
initDB().catch(err => {
  console.error("Async DB initialization failed on startup:", err.message || err);
});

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
