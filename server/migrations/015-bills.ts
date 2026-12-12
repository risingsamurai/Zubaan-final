import type Database from 'better-sqlite3';

// migration015: Bill Check (Feature 3). Additive only: two new tables.
// A bill row exists only after the owner's yes; the image file is written only then (the owner's own document).
export function migration015(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      supplier TEXT NOT NULL,
      bill_number TEXT,
      bill_date TEXT,
      total REAL,
      extract_json TEXT NOT NULL,
      findings_json TEXT NOT NULL,
      image_file TEXT,
      image_mime TEXT,
      sha256 TEXT NOT NULL,
      proposal_id INTEGER,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bills_owner ON bills(owner_id, created_at);
    CREATE TABLE IF NOT EXISTS supplier_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      supplier TEXT NOT NULL,
      item TEXT NOT NULL,
      unit TEXT,
      rate REAL NOT NULL,
      bill_id INTEGER,
      bill_date TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_supplier_prices_owner ON supplier_prices(owner_id, supplier);
  `);
}
