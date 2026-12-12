import type Database from 'better-sqlite3';

// migration007 — Galla Milan. Additive only: two insert-only tables and one nullable column.
// events.mode: payment mode when known (null = unknown). Nothing rewrites existing events; a mode the owner
// confirms later is a NEW correction event that references the original (see server/galla.ts).
export function migration007(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS cash_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      day TEXT NOT NULL,
      kind TEXT NOT NULL,
      amount INTEGER NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cash_entries_owner_day ON cash_entries(owner_id, day);
    CREATE TABLE IF NOT EXISTS cash_closings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      day TEXT NOT NULL,
      opening INTEGER NOT NULL,
      receipts_cash INTEGER NOT NULL,
      receipts_unknown INTEGER NOT NULL,
      receipts_other INTEGER NOT NULL,
      expenses INTEGER NOT NULL,
      withdrawals INTEGER NOT NULL,
      expected INTEGER NOT NULL,
      counted INTEGER NOT NULL,
      gap INTEGER NOT NULL,
      counts_json TEXT NOT NULL,
      explanations_json TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cash_closings_owner_day ON cash_closings(owner_id, day);
  `);
  const cols = db.prepare('PRAGMA table_info(events)').all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'mode')) db.exec('ALTER TABLE events ADD COLUMN mode TEXT');
}
