import type Database from 'better-sqlite3';

// migration005 — Bolo Aur Becho (voice shop window). Additive only: three new tables.
// requests is shared with the after-hours receptionist (source column).
export function migration005(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      category TEXT,
      colours_json TEXT NOT NULL DEFAULT '[]',
      description TEXT,
      description_lang TEXT,
      translations_json TEXT NOT NULL DEFAULT '{}',
      price REAL NOT NULL,
      quantity INTEGER NOT NULL,
      photo_sha256 TEXT,
      voice_sha256 TEXT,
      source_text TEXT,
      ai_json TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_products_owner ON products(owner_id);
    CREATE TABLE IF NOT EXISTS shop_links (
      token TEXT PRIMARY KEY,
      owner_id INTEGER NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      source TEXT NOT NULL DEFAULT 'shop',
      product_id INTEGER,
      quantity INTEGER,
      variant TEXT,
      unit_price REAL,
      total REAL,
      customer_name TEXT,
      customer_phone TEXT,
      lang TEXT,
      note TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      proposal_id INTEGER,
      commitment_id INTEGER,
      ip_hash TEXT,
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_requests_owner_status ON requests(owner_id, status);
  `);
}
