import type Database from 'better-sqlite3';

// migration014: demo cache for slow model extractions (voice notes, bills). Additive only: one new table.
// Keyed by kind + sha256 of the file bytes. Holds the model's earlier structured reply only: no audio, no image.
export function migration014(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS extract_cache (
      kind TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      result_json TEXT NOT NULL,
      model TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (kind, sha256)
    );
  `);
}
