import type Database from 'better-sqlite3';

// migration003 — Apni Bhasha: customer language preference, link-level lang,
// FTS5 search over slips, and kind vocabulary normalization. Additive only.
export function migration003(db: Database.Database) {
  // Customer language preference (hi | en | null)
  const custCols = db.prepare('PRAGMA table_info(customers)').all() as any[];
  if (!custCols.some((c) => c.name === 'preferred_lang')) {
    db.exec(`ALTER TABLE customers ADD COLUMN preferred_lang TEXT`);
  }

  // Per-link language choice for the current guest link
  const gtCols = db.prepare('PRAGMA table_info(guest_tokens)').all() as any[];
  if (!gtCols.some((c) => c.name === 'preferred_lang')) {
    db.exec(`ALTER TABLE guest_tokens ADD COLUMN preferred_lang TEXT`);
  }

  // Normalize slip kind vocabulary to the Apni Bhasha spec
  const kindMap: Record<string, string> = {
    'order.confirmed': 'order_summary',
    'order.new': 'order_summary',
    'payment.received': 'payment',
    'customer.reply': 'reply',
    'customer.acknowledged': 'reply',
    'customer.disputed': 'dispute',
  };
  for (const [from, to] of Object.entries(kindMap)) {
    db.prepare('UPDATE slip_messages SET kind = ? WHERE kind = ?').run(to, from);
  }
  // Old rows used translation_method 'template-hi-en'; normalize to spec values
  db.prepare("UPDATE slip_messages SET translation_method = 'template' WHERE translation_method = 'template-hi-en'").run();
  db.prepare("UPDATE slip_messages SET translation_method = 'none' WHERE translation_method IS NULL OR translation_method = ''").run();

  // FTS5 virtual table for slip search (original + both languages + customer/item)
  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS slip_fts USING fts5(
        slip_message_id UNINDEXED,
        commitment_id UNINDEXED,
        original_text,
        text_hi,
        text_en,
        customer_name,
        item
      );
    `);
  } catch (e) {
    // FTS5 unavailable — LIKE search fallback is used instead (reported)
    console.warn('[migration003] FTS5 unavailable, falling back to LIKE search:', (e as Error).message);
  }
}
