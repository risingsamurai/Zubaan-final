import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { migration001 } from './migrations/001-initial.js';
import { migration002 } from './migrations/002-slip-messages.js';
import { migration003 } from './migrations/003-apni-bhasha.js';
import { migration004 } from './migrations/004-saakh.js';
import { migration005 } from './migrations/005-shop-window.js';
import { migration006 } from './migrations/006-phone-calls.js';
import { migration007 } from './migrations/007-galla.js';
import { migration008 } from './migrations/008-baat-pakki.js';
import { migration009 } from './migrations/009-panch.js';
import { migration010 } from './migrations/010-owner-settings.js';
import { migration011 } from './migrations/011-vectors-memory.js';
import { migration012 } from './migrations/012-counter-deals.js';
import { migration013 } from './migrations/013-voice-notes.js';
import { migration014 } from './migrations/014-extract-cache.js';
import { migration015 } from './migrations/015-bills.js';
import { migration016 } from './migrations/016-worker-wages.js';
import { migration017 } from './migrations/017-design-locks.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbDir = process.env.ZUBAAN_DATA_DIR || path.resolve(__dirname, '../data');
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const dbPath = path.join(dbDir, 'zubaan.db');
/** A demo database (made by npm run seed:demo) carries a DEMO_DATA marker file; the UI shows a badge. */
export const isDemoDb = fs.existsSync(path.join(dbDir, 'DEMO_DATA'));
export const dataDir = dbDir;
export const db: Database.Database = new Database(dbPath);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

// Statement cache to prevent Node v24 garbage collection destructor assertions
const stmtCache = new Map<string, Database.Statement>();
const originalPrepare = db.prepare.bind(db);
(db as any).prepare = function (sql: string) {
  let stmt = stmtCache.get(sql);
  if (!stmt) {
    stmt = originalPrepare(sql);
    stmtCache.set(sql, stmt);
  }
  return stmt;
};

export function initDb() {
  migration001(db);
  migration002(db);
  migration003(db);
  migration004(db);
  migration005(db);
  migration006(db);
  migration007(db);
  migration008(db);
  migration009(db);
  migration010(db);
  migration011(db);
  migration012(db);
  migration013(db);
migration014(db);
  migration015(db);
  migration016(db);
  migration017(db);
}

/** One owner setting (owner_settings); null when never set. */
export function getOwnerSetting(key: string, ownerId = 1): string | null {
  try { const r = db.prepare('SELECT value FROM owner_settings WHERE owner_id = ? AND key = ?').get(ownerId, key) as any; return r ? String(r.value) : null; } catch { return null; }
}
export function setOwnerSetting(key: string, value: string, ownerId = 1): void {
  db.prepare('INSERT INTO owner_settings (owner_id, key, value, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(owner_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(ownerId, key, value, new Date().toISOString());
}
