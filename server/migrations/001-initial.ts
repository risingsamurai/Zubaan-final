import type Database from 'better-sqlite3';

export function migration001(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS owners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      trade TEXT,
      language TEXT DEFAULT 'hi-IN',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      phone TEXT,
      language TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES owners(id)
    );

    CREATE TABLE IF NOT EXISTS commitments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      customer_id INTEGER,
      customer_name TEXT NOT NULL,
      item TEXT,
      quantity INTEGER,
      specification TEXT,
      total_amount REAL NOT NULL,
      advance_paid REAL DEFAULT 0,
      balance REAL NOT NULL,
      delivery_date TEXT,
      payment_due_date TEXT,
      status TEXT DEFAULT 'private_note',
      current_version INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES owners(id)
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      commitment_id INTEGER NOT NULL,
      version INTEGER NOT NULL,
      type TEXT NOT NULL,
      actor TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      audio_id INTEGER,
      prev_hash TEXT NOT NULL,
      hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (commitment_id) REFERENCES commitments(id)
    );

    CREATE TABLE IF NOT EXISTS recordings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      commitment_id INTEGER,
      actor TEXT NOT NULL,
      path TEXT NOT NULL,
      mime TEXT NOT NULL,
      duration_ms INTEGER,
      sha256 TEXT NOT NULL,
      transcript TEXT,
      consent_text TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS proposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      kind TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      readback_text TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      context_json TEXT NOT NULL,
      language TEXT DEFAULT 'hi-IN',
      started_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guest_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT UNIQUE NOT NULL,
      scope_type TEXT NOT NULL,
      scope_id INTEGER NOT NULL,
      expires_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      customer_id INTEGER,
      kind TEXT NOT NULL,
      channel TEXT NOT NULL,
      message TEXT NOT NULL,
      link TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dependencies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT DEFAULT 'needed',
      expected_date TEXT,
      supplier TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dependency_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dependency_id INTEGER NOT NULL,
      commitment_id INTEGER NOT NULL,
      FOREIGN KEY (dependency_id) REFERENCES dependencies(id),
      FOREIGN KEY (commitment_id) REFERENCES commitments(id)
    );

    CREATE TABLE IF NOT EXISTS specs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      commitment_id INTEGER,
      customer_id INTEGER,
      title TEXT NOT NULL,
      current_revision INTEGER DEFAULT 1,
      status TEXT DEFAULT 'draft',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS spec_revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      spec_id INTEGER NOT NULL,
      revision INTEGER NOT NULL,
      fields_json TEXT NOT NULL,
      note TEXT,
      audio_id INTEGER,
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (spec_id) REFERENCES specs(id)
    );

    CREATE TABLE IF NOT EXISTS disputes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      commitment_id INTEGER NOT NULL,
      status TEXT DEFAULT 'open',
      owner_version_json TEXT NOT NULL,
      customer_version_json TEXT NOT NULL,
      proposed_resolution_json TEXT,
      resolution_json TEXT,
      resolved_by TEXT,
      created_at TEXT NOT NULL,
      resolved_at TEXT,
      FOREIGN KEY (commitment_id) REFERENCES commitments(id)
    );

    CREATE TABLE IF NOT EXISTS assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      customer_id INTEGER,
      kind TEXT NOT NULL,
      label TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS service_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      work_done TEXT NOT NULL,
      parts TEXT,
      cost REAL,
      notes TEXT,
      next_service_due TEXT,
      job_card_id INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY (asset_id) REFERENCES assets(id)
    );

    CREATE TABLE IF NOT EXISTS job_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      customer_id INTEGER,
      asset_id INTEGER,
      item TEXT NOT NULL,
      work TEXT NOT NULL,
      estimate REAL NOT NULL,
      due_date TEXT,
      status TEXT DEFAULT 'received',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      status TEXT DEFAULT 'ok',
      qty REAL,
      supplier TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      customer_id INTEGER,
      text TEXT NOT NULL,
      due_at TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      customer_id INTEGER,
      items_json TEXT NOT NULL,
      total REAL NOT NULL,
      token TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS broadcasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      message TEXT NOT NULL,
      recipients_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}
