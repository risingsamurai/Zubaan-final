import type Database from 'better-sqlite3';

// migration011 — meaning search and owner memory. Additive only: two new tables, nothing existing is changed.
// Neither table is hash-chained: vectors are a search index, memory is a suggestion list (it never fills a write).
export function migration011(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS vectors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      kind TEXT NOT NULL,
      ref_id INTEGER NOT NULL,
      text TEXT NOT NULL,
      model TEXT NOT NULL,
      dim INTEGER NOT NULL,
      vector TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (owner_id, kind, ref_id, model)
    );
    CREATE TABLE IF NOT EXISTS owner_memory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('customer_alias', 'usual_item', 'habit', 'preference', 'note')),
      subject TEXT NOT NULL,
      value TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('learned', 'told')),
      evidence_count INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (owner_id, kind, subject, value)
    );
  `);
}
