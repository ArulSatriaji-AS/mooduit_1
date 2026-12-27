-- SQL Schema for MOODUIT (SQLite / Turso libSQL)
-- Identity architecture: `email` is the PRIMARY KEY so Google and Password sign-ins
-- always resolve to the exact same account and financial records.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY,
  name TEXT,
  password_hash TEXT NULL,
  auth_providers TEXT NOT NULL DEFAULT 'password',
  avatar_url TEXT NULL,
  updated_at TEXT,
  -- Compatibility & existing feature columns
  id TEXT,
  picture TEXT,
  authProvider TEXT,
  dob TEXT,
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
  last_birthday_year INTEGER,
  pockets_initialized INTEGER DEFAULT 0,
  monthly_reset_enabled INTEGER DEFAULT 0,
  monthly_reset_day INTEGER DEFAULT 1,
  cycle_start_date TEXT,
  cycle_reset_at TEXT,
  last_reset_period TEXT
);

CREATE TABLE IF NOT EXISTS wallets (
  id TEXT PRIMARY KEY,
  user_email TEXT NOT NULL REFERENCES users(email),
  name TEXT NOT NULL,
  icon TEXT DEFAULT '💳',
  color_preset TEXT DEFAULT 'navy',
  initial_balance REAL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  user_email TEXT NOT NULL REFERENCES users(email),
  amount REAL,
  type TEXT,
  category TEXT,
  description TEXT,
  created_at TEXT,
  recorded_at TEXT,
  wallet_id TEXT,
  is_wallet_init INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY,
  user_email TEXT NOT NULL REFERENCES users(email),
  total_income REAL,
  limit_50 REAL,
  limit_30 REAL,
  limit_20 REAL,
  active_mode TEXT DEFAULT 'formula_50_30_20',
  needs_pct REAL DEFAULT 50,
  wants_pct REAL DEFAULT 30,
  savings_pct REAL DEFAULT 20
);

CREATE TABLE IF NOT EXISTS debts (
  id TEXT PRIMARY KEY,
  user_email TEXT NOT NULL REFERENCES users(email),
  name TEXT NOT NULL,
  total_amount REAL NOT NULL DEFAULT 0,
  remaining_amount REAL NOT NULL DEFAULT 0,
  note TEXT DEFAULT '',
  due_date TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS savings_pockets (
  id TEXT PRIMARY KEY,
  user_email TEXT NOT NULL REFERENCES users(email),
  name TEXT NOT NULL,
  icon TEXT DEFAULT '🏦',
  balance REAL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_email TEXT NOT NULL PRIMARY KEY REFERENCES users(email),
  monthly_reset_enabled INTEGER DEFAULT 0,
  monthly_reset_day INTEGER DEFAULT 1,
  cycle_start_date TEXT DEFAULT '',
  cycle_reset_at TEXT DEFAULT '',
  last_reset_period TEXT DEFAULT '',
  updated_at TEXT NOT NULL
);
