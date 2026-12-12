import type Database from 'better-sqlite3';

// migration012 — Do Zubaan, Ek Sauda (counter interpreter). Additive only: one new table, nothing existing is changed.
// A row links an interpreted deal to its EXISTING order.new proposal (and, after the owner's yes, the commitment).
// The customer's in-person yes is kept as text + time + language: no audio column, not hash-chained.
export function migration012(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS counter_deals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      proposal_id INTEGER NOT NULL,
      commitment_id INTEGER,
      owner_lang TEXT NOT NULL,
      customer_lang TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      total_amount REAL NOT NULL,
      owner_readback TEXT NOT NULL,
      customer_readback TEXT NOT NULL,
      customer_status TEXT NOT NULL DEFAULT 'pending' CHECK (customer_status IN ('pending','confirmed','declined')),
      customer_text TEXT,
      customer_at TEXT,
      status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','saved','dropped')),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_counter_deals_owner ON counter_deals (owner_id, created_at);
  `);
}
