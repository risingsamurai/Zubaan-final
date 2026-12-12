import type Database from 'better-sqlite3';

// migration006 — Zubaan Phone Karega. Additive only: two new tables.
// calls keeps text only (transcript, parsed answer, status). No call audio is ever stored.
export function migration006(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'other',
      language TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS calls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      contact_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      intent TEXT NOT NULL,
      topic TEXT NOT NULL,
      lang TEXT NOT NULL,
      status TEXT NOT NULL,
      confirm_hash TEXT,
      stream_hash TEXT,
      provider TEXT,
      provider_sid TEXT,
      dependency_id INTEGER,
      transcript_json TEXT NOT NULL DEFAULT '[]',
      answer_text TEXT,
      answer_date TEXT,
      ripple_proposal_id INTEGER,
      ripple_status TEXT,
      error_code TEXT,
      created_at TEXT NOT NULL,
      dialed_at TEXT,
      answered_at TEXT,
      ended_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_calls_owner ON calls(owner_id, id);
  `);
}
