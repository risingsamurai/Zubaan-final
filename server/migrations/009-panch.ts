import type Database from 'better-sqlite3';

// migration009 — Panch. Additive only: two new tables.
// settlements: one row per Panch outcome (settled after BOTH "haan", or deferred). The money change itself is a NEW
// 'settlement' event appended to the order's chain (existing events untouched) plus the balance update, the same
// pattern the payment path uses. panch_policy: the owner's limits (max discount % and amount, allow "later").
export function migration009(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settlements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      commitment_id INTEGER NOT NULL,
      dispute_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      option_kind TEXT NOT NULL,
      concession INTEGER NOT NULL DEFAULT 0,
      balance_before REAL NOT NULL,
      balance_after REAL NOT NULL,
      above_limit INTEGER NOT NULL DEFAULT 0,
      owner_haan_at TEXT,
      owner_extra_haan_at TEXT,
      customer_haan_at TEXT,
      customer_recording_id INTEGER,
      event_id INTEGER,
      claims_json TEXT NOT NULL,
      findings_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_settlements_commitment ON settlements(commitment_id);
    CREATE TABLE IF NOT EXISTS panch_policy (
      owner_id INTEGER PRIMARY KEY,
      max_discount_pct INTEGER NOT NULL,
      max_discount_amount INTEGER NOT NULL,
      allow_defer INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}
