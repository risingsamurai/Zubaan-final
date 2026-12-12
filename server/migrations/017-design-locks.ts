import type Database from 'better-sqlite3';

// migration017: Design Lock. Additive only: one new table. A row is written only after the owner's yes (design.send);
// the customer's approve / change request is written from their own token link. spec_hash = SHA-256 of the canonical
// spec; approval_hash = SHA-256 of spec_hash + decision + time, so the approved sketch can be matched later.
// No images or audio are stored: the sketch is redrawn by code from the spec.
export function migration017(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS design_locks (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, commitment_id INTEGER, customer_name TEXT,
      spec_json TEXT NOT NULL, spec_hash TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','approved','changes')),
      customer_note TEXT, approval_hash TEXT, decided_at TEXT, created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_design_locks_owner ON design_locks(owner_id, id);
  `);
}
