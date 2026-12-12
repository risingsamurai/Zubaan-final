// server/connections.test.ts — Phase 4: confirmed voice writes land where the linked module reads them.
// Each test: create a proposal (as voice does) -> confirm it (as "haan" does) -> read the table the module uses.
import { describe, it, expect, beforeAll } from 'vitest';
import { db, initDb } from './db.js';
import { seedData } from './seed.js';
import { createProposal } from './assistant.js';
import { executeProposal } from './routes/api.js';

const OWNER = 1;

function confirm(kind: string, payload: Record<string, unknown>) {
  const p = createProposal(OWNER, kind, payload as any, 'hi') as any;
  return executeProposal(Number(p.id), OWNER) as any;
}

describe('Module connections through orders', () => {
  let commId: number;
  let customerId: number | null;

  beforeAll(() => {
    initDb();
    seedData();
    const c = db.prepare("SELECT id, customer_id FROM commitments WHERE owner_id = ? ORDER BY id LIMIT 1").get(OWNER) as any;
    commId = c.id;
    customerId = c.customer_id;
  });

  it('dep.link with an order links the part to that order (ChainMind <-> order)', () => {
    confirm('dep.link', { dependency_name: 'conn test glass', commitment_id: commId });
    const linked = db.prepare(`
      SELECT d.name FROM dependencies d JOIN dependency_links dl ON dl.dependency_id = d.id
      WHERE dl.commitment_id = ? AND d.name = 'conn test glass'
    `).get(commId);
    expect(linked).toBeTruthy();
  });

  it('dep.link without an order still adds the part (old behaviour), unlinked', () => {
    confirm('dep.link', { dependency_name: 'conn test loose part' });
    const dep = db.prepare("SELECT id FROM dependencies WHERE name = 'conn test loose part'").get() as any;
    expect(dep).toBeTruthy();
    expect(db.prepare('SELECT 1 FROM dependency_links WHERE dependency_id = ?').get(dep.id)).toBeUndefined();
  });

  it('dep.delay marks the linked part delayed (ChainMind -> FutureSight input)', () => {
    confirm('dep.delay', { dependency_name: 'conn test glass' });
    const dep = db.prepare("SELECT status FROM dependencies WHERE name = 'conn test glass'").get() as any;
    expect(dep.status).toBe('delayed');
  });

  it('service.add writes a real service entry under the customer asset (ServiceDNA <-> order)', () => {
    const cust = db.prepare('SELECT customer_name FROM commitments WHERE id = ?').get(commId) as any;
    const before = (db.prepare('SELECT COUNT(*) as c FROM service_entries').get() as any).c;
    const res = confirm('service.add', { customer_name: cust.customer_name, details: 'conn test oil change', amount: 450 });
    const after = (db.prepare('SELECT COUNT(*) as c FROM service_entries').get() as any).c;
    expect(after).toBe(before + 1);
    const row = db.prepare(`
      SELECT se.work_done, se.cost, a.customer_id FROM service_entries se JOIN assets a ON a.id = se.asset_id
      WHERE se.work_done = 'conn test oil change'
    `).get() as any;
    expect(row.cost).toBe(450);
    expect(row.customer_id).toBe(customerId);
    expect(res.asset_id).toBeTruthy();
  });

  it('spec.create attaches the spec to the named customer order (VisualPromise <-> order)', () => {
    const cust = db.prepare('SELECT customer_name FROM commitments WHERE id = ?').get(commId) as any;
    confirm('spec.create', { customer_name: cust.customer_name, specification: 'conn test blue collar' });
    const spec = db.prepare("SELECT commitment_id FROM specs WHERE title = 'conn test blue collar'").get() as any;
    // Latest order for that customer name
    const latest = db.prepare('SELECT id FROM commitments WHERE owner_id = ? AND customer_name LIKE ? ORDER BY id DESC LIMIT 1')
      .get(OWNER, `%${String(cust.customer_name).replace(/\s+ji$/i, '')}%`) as any;
    expect(spec.commitment_id).toBe(latest.id);
  });

  it('order.payment by voice adds to advance_paid and lowers balance (Promise Ledger -> Daily Hisaab)', () => {
    const c = db.prepare('SELECT id, customer_name, balance, COALESCE(advance_paid,0) as paid FROM commitments WHERE id = ?').get(commId) as any;
    // Payment resolves to the latest order of that name, so pick the name that resolves to commId
    const latest = db.prepare('SELECT id, balance, COALESCE(advance_paid,0) as paid FROM commitments WHERE owner_id = ? AND customer_name LIKE ? ORDER BY id DESC LIMIT 1')
      .get(OWNER, c.customer_name) as any;
    confirm('order.payment', { customer_name: c.customer_name, amount: 123 });
    const after = db.prepare('SELECT balance, advance_paid FROM commitments WHERE id = ?').get(latest.id) as any;
    expect(after.advance_paid).toBe(latest.paid + 123);
    expect(after.balance).toBe(latest.balance - 123);
  });

  it('dispute.close resolves only the named dispute, not every open dispute', () => {
    const comms = db.prepare('SELECT id FROM commitments WHERE owner_id = ? ORDER BY id LIMIT 2').all(OWNER) as any[];
    const ins = db.prepare("INSERT INTO disputes (commitment_id, status, owner_version_json, customer_version_json, created_at) VALUES (?, 'open', '{}', '{}', ?)");
    const a1 = Number(ins.run(comms[0].id, new Date().toISOString()).lastInsertRowid);
    const a2 = Number(ins.run(comms[1].id, new Date().toISOString()).lastInsertRowid);
    const res = confirm('dispute.close', { dispute_id: a1 });
    expect(res.dispute_resolved).toBe(true);
    const s = (id: number) => (db.prepare('SELECT status FROM disputes WHERE id = ?').get(id) as any).status;
    expect(s(a1)).toBe('resolved');
    expect(s(a2)).toBe('open');
  });

  it('dispute.close with no matching dispute says so instead of resolving others', () => {
    const res = confirm('dispute.close', { dispute_id: 99999999 });
    expect(res.dispute_resolved).toBe(false);
    expect(res.error).toBe('DISPUTE_NOT_FOUND');
  });
});
