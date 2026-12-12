import type Database from 'better-sqlite3';

// migration004 — Saakh share links. Additive only: a new table, nothing existing is changed.
// snapshot_json holds aggregates only (no names, no phone numbers), frozen at share time.
export function migration004(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS saakh_shares (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT NOT NULL UNIQUE,
      owner_id INTEGER NOT NULL,
      months INTEGER NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_saakh_shares_owner ON saakh_shares(owner_id);
  `);
}
