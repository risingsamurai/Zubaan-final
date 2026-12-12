import type Database from 'better-sqlite3';

// migration008 — Baat Pakki. Additive only.
// deal_sessions: one row per listened haggle that reached an order proposal (text only: spans, rules, overrides; never audio).
// commitments.deal_trace_json: nullable, filled once after the owner's "haan" created the order. It is NOT part of any
// event hash; the order's 'created' event is written by the existing order path, unchanged.
export function migration008(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS deal_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      proposal_id INTEGER,
      commitment_id INTEGER,
      source TEXT NOT NULL,
      trace_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'proposed',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_deal_sessions_proposal ON deal_sessions(proposal_id);
  `);
  const cols = db.prepare('PRAGMA table_info(commitments)').all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'deal_trace_json')) db.exec('ALTER TABLE commitments ADD COLUMN deal_trace_json TEXT');
}
