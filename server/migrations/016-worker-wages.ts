import type Database from 'better-sqlite3';

// migration016: Worker Wages (Feature 4). Additive only: six new tables. Rows are written only after the owner's yes.
// Corrections are NEW work_entries rows (corrects_id), never edits. No audio column anywhere.
export function migration016(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workers (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT,
      language TEXT NOT NULL DEFAULT 'hi', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS task_rates (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, task TEXT NOT NULL, rate REAL NOT NULL,
      worker_id INTEGER, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS work_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, worker_id INTEGER NOT NULL, date TEXT NOT NULL,
      task TEXT NOT NULL, quantity REAL NOT NULL, rate REAL NOT NULL, amount REAL NOT NULL, corrects_id INTEGER, note TEXT,
      created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_work_entries_worker ON work_entries(owner_id, worker_id, date);
    CREATE TABLE IF NOT EXISTS worker_advances (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, worker_id INTEGER NOT NULL, date TEXT NOT NULL,
      amount REAL NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS worker_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, worker_id INTEGER NOT NULL, date TEXT NOT NULL,
      amount REAL NOT NULL, period_from TEXT, period_to TEXT, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS worker_confirmations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, worker_id INTEGER NOT NULL,
      period_from TEXT NOT NULL, period_to TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','disputed')),
      note TEXT, responded_at TEXT, created_at TEXT NOT NULL);
  `);
}
