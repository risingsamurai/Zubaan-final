import type Database from 'better-sqlite3';

// migration002 — Apni Bhasha Part 1: slip_messages table (additive only)
export function migration002(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS slip_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      commitment_id INTEGER,
      actor TEXT NOT NULL,
      kind TEXT NOT NULL,
      original_text TEXT,
      original_lang TEXT,
      text_hi TEXT NOT NULL,
      text_en TEXT NOT NULL,
      translation_method TEXT NOT NULL DEFAULT 'template-hi-en',
      audio_recording_id INTEGER,
      event_id INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_slip_messages_commitment
      ON slip_messages(commitment_id, created_at);
  `);
}
