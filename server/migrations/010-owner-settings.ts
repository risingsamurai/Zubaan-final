import type Database from 'better-sqlite3';

// migration010 — owner settings. Additive only: one new key/value table per owner. First key: app_language (the ONE
// language for screen text and the voice; default en-IN). Not hash-chained (settings, not records).
export function migration010(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS owner_settings (
      owner_id INTEGER NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (owner_id, key)
    );
  `);
}
