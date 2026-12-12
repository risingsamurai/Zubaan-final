import type Database from 'better-sqlite3';

// migration013 — Awaaz Ka Order (customer voice notes → draft orders). Additive only: one new table.
// No audio column: the audio is used in memory for one model call and dropped. Kept: transcript, fields, sha256.
export function migration013(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS voice_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      duration_s REAL,
      received_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('needs_you','ready','proposed','saved','skipped')),
      language TEXT,
      transcript TEXT,
      translation TEXT,
      fields_json TEXT NOT NULL,
      customer_id INTEGER,
      customer_name TEXT,
      match_json TEXT,
      hint TEXT,
      proposal_id INTEGER,
      commitment_id INTEGER,
      model TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (owner_id, sha256)
    );
  `);
}
