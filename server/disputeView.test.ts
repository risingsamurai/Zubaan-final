// Panch page (Part 6): the record and both versions side by side, neutral lines only, at most 3 suggestions from code,
// a broken record suggests only "later"; voice: show a case, close it after a yes (record unchanged), call the Panch.
import { describe, it, expect, beforeAll } from 'vitest';
import { db, initDb } from './db.js';
import { computeHash } from './hashchain.js';
import { PANCH_BANNED } from '@zubaan/shared';
import { disputeViews, sideOf } from './disputeView.js';
import { executePlan } from './brain/executor.js';
import { executeProposal } from './routes/api.js';

const OWNER = 59;
let sharma = 0; let gupta = 0;

function order(name: string, total: number, adv: number, ownerV: object, customerV: object): number {
  const now = new Date().toISOString();
  const id = Number(db.prepare("INSERT INTO commitments (owner_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at) VALUES (?, ?, 'Coat-pant', ?, ?, ?, '2026-12-14', 'disputed', 2, ?, ?)")
    .run(OWNER, name, total, adv, total - adv, now, now).lastInsertRowid);
  const p1 = { customer: name, total, advance: adv, balance: total - adv };
  const h1 = computeHash('GENESIS', p1, '', now);
  const p2 = { dispute_reason: 'Advance was 1500, not 500' };
  const h2 = computeHash(h1, p2, '', now);
  const ev = db.prepare('INSERT INTO events (commitment_id, version, type, actor, payload_json, prev_hash, hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  ev.run(id, 1, 'created', 'owner', JSON.stringify(p1), 'GENESIS', h1, now);
  ev.run(id, 2, 'disputed', 'customer', JSON.stringify(p2), h1, h2, now);
  db.prepare("INSERT INTO disputes (commitment_id, status, owner_version_json, customer_version_json, created_at) VALUES (?, 'open', ?, ?, ?)").run(id, JSON.stringify(ownerV), JSON.stringify(customerV), now);
  return id;
}
const plan = (tool: string, args: Record<string, unknown>) => ({ language: 'en', steps: [{ tool, args, confidence: 1 }], needs_clarification: null, reply_hint: '' }) as any;
const view = (id: number) => disputeViews(OWNER).find((v) => v.commitment_id === id)!;

beforeAll(() => {
  initDb();
  db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Panch Tailors', ?)").run(OWNER, new Date().toISOString());
  sharma = order('Sharma Panch', 3000, 500, { customer: 'Sharma Panch', total: 3000, advance: 500, balance: 2500 }, { total: 3000, advance: 1500, balance: 1500 });
  gupta = order('Gupta Panch', 2000, 1000, { total_amount: 2000, advance_paid: 1000, balance: 1000 }, { dispute_note: 'Kapda kharab nikla', timestamp: new Date().toISOString() });
});

describe('Panch page data', () => {
  it('both stored shapes are read the same way', () => {
    expect(sideOf('{"total":3000,"advance":500,"balance":2500}')).toMatchObject({ total: 3000, paid: 500, balance: 2500 });
    expect(sideOf('{"total_amount":2000,"advance_paid":1000,"balance":1000,"delivery_date":"2026-12-14"}')).toMatchObject({ total: 2000, paid: 1000, date: '2026-12-14' });
    expect(sideOf('{"dispute_note":"Kapda kharab nikla"}').note).toBe('Kapda kharab nikla');
  });
  it('record, both versions, findings and at most 3 suggestions; neutral lines only', () => {
    const v = view(sharma);
    expect(v.record).toMatchObject({ total: 3000, paid: 500, balance: 2500, chain_ok: true });
    expect(v.customer).toMatchObject({ paid: 1500, balance: 1500 });
    expect(v.findings.find((f) => f.topic === 'paid')?.code).toBe('RECORD_SUPPORTS_OWNER');
    expect(v.options.length).toBeGreaterThan(0);
    expect(v.options.length).toBeLessThanOrEqual(3);
    expect(v.options[0].kind).toBe('AS_AGREED');
    for (const line of [...v.findings.map((f) => f.line), ...v.options.map((o) => o.line)]) expect(PANCH_BANNED.test(line)).toBe(false);
  });
  it('a record that fails its check suggests only "later"', () => {
    const ev = db.prepare('SELECT id, payload_json FROM events WHERE commitment_id = ? AND version = 1').get(gupta) as any;
    const bad = order('Broken Panch', 1000, 100, { total: 1000, advance: 100, balance: 900 }, { dispute_note: 'x' });
    db.prepare('UPDATE events SET payload_json = ? WHERE commitment_id = ? AND version = 1').run('{"customer":"Broken Panch","total":9999}', bad);
    const v = view(bad);
    expect(v.record.chain_ok).toBe(false);
    expect(v.options.map((o) => o.kind)).toEqual(['DEFER']);
    expect(ev).toBeTruthy();
    db.prepare("UPDATE disputes SET status = 'resolved' WHERE commitment_id = ?").run(bad);
  });
});

describe('Panch by voice', () => {
  it('"show Sharma\'s dispute": the case opens and the line is code-made and neutral', () => {
    const r = executePlan(plan('dispute_open', { customer_name: 'Sharma Panch' }), "show Sharma's dispute", OWNER, { language: 'en' });
    const res = r.results[0];
    expect(res.result_data).toMatchObject({ client_action: 'dispute_focus', commitment_id: sharma });
    expect(res.spoken_reply).toContain('the record says total ₹3,000, paid ₹500, balance ₹2,500');
    expect(res.spoken_reply).toContain('The customer says total ₹3,000, advance ₹1,500, balance ₹1,500');
    expect(res.spoken_reply).toContain('The record check is intact.');
    expect(PANCH_BANNED.test(res.spoken_reply!)).toBe(false);
  });
  it('the customer\'s own words are quoted when there are no numbers', () => {
    const r = executePlan(plan('dispute_open', { customer_name: 'Gupta Panch' }), 'show Gupta dispute', OWNER, { language: 'en' });
    expect(r.results[0].spoken_reply).toContain('The customer says "Kapda kharab nikla".');
  });
  it('close: only proposed (read-back says the record does not change); the yes closes it; events untouched', () => {
    const before = JSON.stringify(db.prepare('SELECT * FROM events WHERE commitment_id = ? ORDER BY version').all(gupta));
    const r = executePlan(plan('dispute_close', { customer_name: 'Gupta Panch' }), 'Gupta ka vivaad band karo', OWNER, { language: 'en' });
    expect(r.proposals_created).toBe(1);
    expect(r.results[0].spoken_reply).toBe('Close the dispute case for Gupta Panch? The order record does not change.');
    expect((db.prepare('SELECT status FROM disputes WHERE commitment_id = ?').get(gupta) as any).status).toBe('open');
    executeProposal(Number(r.results[0].proposal.id), OWNER);
    expect((db.prepare('SELECT status FROM disputes WHERE commitment_id = ?').get(gupta) as any).status).toBe('resolved');
    expect(JSON.stringify(db.prepare('SELECT * FROM events WHERE commitment_id = ? ORDER BY version').all(gupta))).toBe(before);
  });
  it('call the Panch: a client step only (Panch speaks for itself); a closed or unknown case is said plainly', () => {
    const r = executePlan(plan('panch_start', { customer_name: 'Sharma Panch' }), 'Sharma ke liye panch bulao', OWNER, { language: 'en' });
    expect(r.results[0].result_data).toMatchObject({ client_action: 'panch_open', customer_name: 'Sharma Panch' });
    expect(r.proposals_created).toBe(0);
    const closed = executePlan(plan('panch_start', { customer_name: 'Gupta Panch' }), 'Gupta ke liye panch bulao', OWNER, { language: 'en' });
    expect(closed.results[0].error).toBe('DISPUTE_NOT_FOUND');
    const none = executePlan(plan('dispute_open', { customer_name: 'Nobody Here' }), 'show Nobody dispute', OWNER, { language: 'hi' });
    expect(none.results[0].spoken_reply).toBe('Nobody Here ka koi vivaad nahi mila.');
  });
});
