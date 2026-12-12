// Baatcheet search: Hindi in either script finds the same slips ("delivery" / "डिलीवरी", "hazaar" / "हज़ार"),
// and search-index rows left behind by cleared orders never hide the owner's live slips.
import { describe, it, expect, beforeAll } from 'vitest';
import { initDb, db } from './db.js';
import { insertSlipMessage, searchSlips, soundKey } from './slipMessages.js';

const OWNER = 1;
let liveId = 0;
let romanId = 0;

function order(name: string): number {
  const now = new Date().toISOString();
  return Number(db.prepare(`INSERT INTO commitments
    (owner_id, customer_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at)
    VALUES (?, NULL, ?, 'Kurta', 4000, 1000, 3000, NULL, 'open', 1, ?, ?)`).run(OWNER, name, now, now).lastInsertRowid);
}

beforeAll(() => {
  initDb();
  // 60 stale order summaries whose orders were then cleared (the index keeps them)
  for (let i = 0; i < 60; i++) {
    const c = order(`Stale ${i}`);
    insertSlipMessage({ ownerId: OWNER, commitmentId: c, actor: 'owner', kind: 'order_summary', originalText: '', data: { customer_name: `Stale ${i}`, total_amount: 4000, advance_paid: 1000, balance: 3000 } });
    db.prepare('DELETE FROM slip_messages WHERE commitment_id = ?').run(c);
    db.prepare('DELETE FROM commitments WHERE id = ?').run(c);
  }
  liveId = order('Searchable ji');
  insertSlipMessage({ ownerId: OWNER, commitmentId: liveId, actor: 'owner', kind: 'order_summary', originalText: '', data: { customer_name: 'Searchable ji', total_amount: 4000, advance_paid: 1000, balance: 3000 } });
  romanId = order('Roman ji');
  insertSlipMessage({ ownerId: OWNER, commitmentId: romanId, actor: 'customer', kind: 'note', originalText: 'delivery kab hogi, 4 hazaar ready hai', originalLang: 'hi' });
});

describe('Baatcheet search across scripts', () => {
  it('the sound key is the same in both scripts', () => {
    expect(soundKey('डिलीवरी')).toBe(soundKey('delivery'));
    expect(soundKey('हज़ार')).toBe(soundKey('hazaar'));
  });

  it('"डिलीवरी" and "delivery" find the live order even with 60 stale index rows', () => {
    for (const q of ['डिलीवरी', 'delivery']) {
      const hits = searchSlips(OWNER, q, 'hi');
      expect(hits.map((h) => h.commitment_id)).toContain(liveId);
      expect(hits.every((h) => !/^Stale/.test(h.customer_name))).toBe(true);
    }
  });

  it('a Roman-only Hindi note is found by the Devanagari word', () => {
    expect(searchSlips(OWNER, 'डिलीवरी', 'hi').map((h) => h.commitment_id)).toContain(romanId);
    expect(searchSlips(OWNER, 'हज़ार', 'hi').map((h) => h.commitment_id)).toContain(romanId);
  });
});
