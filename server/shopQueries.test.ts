// server/shopQueries.test.ts — "Ask your shop": the six read-only tools, computed from the real tables.
// Orders and payments are created through the normal proposal -> "haan" path, never inserted by hand.
import { describe, it, expect, beforeAll } from 'vitest';
import { db, initDb } from './db.js';
import { seedData } from './seed.js';
import { createProposal } from './assistant.js';
import { executeProposal } from './routes/api.js';
import { answerShopQuestion, collectedInRange, entriesInRange, resolveCustomer } from './shopQueries.js';
import { detectShopQuestion, istDate } from '@zubaan/shared';

const OWNER = 1;
const confirm = (kind: string, payload: Record<string, unknown>) =>
  executeProposal(Number((createProposal(OWNER, kind, payload as any, 'hi') as any).id), OWNER) as any;

const ask = (text: string, lang = 'hi', now = new Date()) => {
  const q = detectShopQuestion(text);
  if (!q) throw new Error(`not a shop question: ${text}`);
  return answerShopQuestion(OWNER, q, lang, now);
};

describe('Ask your shop — read-only tools', () => {
  let todayBefore = 0;
  const today = istDate(new Date());

  beforeAll(() => {
    initDb();
    seedData();
    todayBefore = collectedInRange(OWNER, 'today');
    confirm('order.new', { customer_name: 'Askravi Kumar', item: 'kurta', total_amount: 2000, advance_paid: 500, delivery_date: today });
    confirm('order.new', { customer_name: 'Askravi Shetty', item: 'blouse', total_amount: 1200, advance_paid: 200, delivery_date: today });
    confirm('order.new', { customer_name: 'Askmeena', item: 'lehenga', total_amount: 5000, advance_paid: 1000, delivery_date: '2099-01-05' });
    confirm('order.new', { customer_name: 'Askmeena', item: 'dupatta', total_amount: 800, advance_paid: 0, delivery_date: '2099-01-06' });
    confirm('order.payment', { customer_name: 'Askmeena', amount: 300 });
  });

  it("Daily Hisaab entries: today's orders and payments, adding up to the same 'collected today'", () => {
    const rows = entriesInRange(OWNER, 'today');
    const mine = rows.filter((r) => /^Ask/.test(r.name));
    expect(mine.filter((r) => r.kind === 'order').length).toBe(4);
    expect(mine.find((r) => r.kind === 'payment')?.amount).toBe(300);
    expect(rows.reduce((n, r) => n + r.amount, 0)).toBe(collectedInRange(OWNER, 'today'));
    expect(rows.map((r) => r.at)).toEqual([...rows.map((r) => r.at)].sort().reverse());
  });

  it('customer_balance sums all open orders of one customer (two orders, one customer)', () => {
    const a = ask('Askmeena ka kitna baaki hai') as any;
    expect(a.kind).toBe('answer');
    expect(a.data.balance).toBe(4000 + 500); // 5000-1000 + (800-0-300)
    expect(a.spoken).toContain('4,500');
    expect(a.rows.length).toBe(2);
  });

  it('ambiguous names ask "Kaunse …?" and list both options', () => {
    const a = ask('Askravi ka kitna baaki hai') as any;
    expect(a.kind).toBe('ambiguous');
    expect(a.options.sort()).toEqual(['Askravi Kumar', 'Askravi Shetty']);
    expect(a.spoken).toContain('Askravi Kumar');
    expect(resolveCustomer(OWNER, 'Askravi Shetty')).toEqual(['Askravi Shetty']);
  });

  it('an unknown customer is said plainly, nothing invented', () => {
    const a = ask('Nobodyxyz ka kitna baaki hai') as any;
    expect(a.kind).toBe('none');
    expect(a.rows).toEqual([]);
    expect(a.spoken.toLowerCase()).toContain('nobodyxyz');
  });

  it('order_status gives the latest order of the customer', () => {
    const a = ask('Askravi Kumar ka order kahan tak pahuncha', 'en') as any;
    expect(a.kind).toBe('answer');
    expect(a.data.name).toBe('Askravi Kumar');
    expect(a.data.delivery_date).toBe(today);
    expect(typeof a.commitment_id).toBe('number');
  });

  it('orders_due today includes both orders due today (IST) and not the 2099 ones', () => {
    const a = ask('aaj kya deliver karna hai') as any;
    const names = a.rows.map((r: any) => r.label);
    expect(names).toContain('Askravi Kumar');
    expect(names).toContain('Askravi Shetty');
    expect(names).not.toContain('Askmeena');
  });

  it('orders_due uses IST: a 2099-01-05 delivery is "tomorrow" at 23:00 IST on 4 Jan', () => {
    const now = new Date('2099-01-04T17:30:00Z'); // 23:00 IST, 4 Jan
    const a = ask('kal kaunse order dene hain', 'hi', now) as any;
    expect(a.rows.map((r: any) => r.label)).toContain('Askmeena');
    const later = new Date('2099-01-04T18:45:00Z'); // 00:15 IST, 5 Jan -> 5 Jan is today now
    const b = ask('aaj kya deliver karna hai', 'hi', later) as any;
    expect(b.rows.map((r: any) => r.label)).toContain('Askmeena');
  });

  it('zero results are said plainly', () => {
    const a = ask('aaj kya deliver karna hai', 'en', new Date('2098-06-01T06:00:00Z')) as any;
    expect(a.kind).toBe('none');
    expect(a.rows).toEqual([]);
  });

  it("earnings today rises by exactly today's advances + payments", () => {
    expect(collectedInRange(OWNER, 'today') - todayBefore).toBe(500 + 200 + 1000 + 0 + 300);
    const a = ask('aaj kitna kamaya') as any;
    expect(a.data.amount).toBe(collectedInRange(OWNER, 'today'));
  });

  it('earnings "so far" equals the Daily Hisaab collected total (same source)', () => {
    const hisaab = (db.prepare("SELECT COALESCE(SUM(advance_paid),0) s FROM commitments WHERE owner_id = ? AND status != 'draft'").get(OWNER) as any).s;
    expect(collectedInRange(OWNER, 'all')).toBe(hisaab);
  });

  it('the events-based ranges agree with advance_paid for orders made in this test', () => {
    const ids = (db.prepare("SELECT id FROM commitments WHERE customer_name LIKE 'Ask%'").all() as any[]).map((r) => r.id);
    const adv = (db.prepare(`SELECT SUM(advance_paid) s FROM commitments WHERE id IN (${ids.join(',')})`).get() as any).s;
    const evs = db.prepare(`SELECT type, payload_json FROM events WHERE commitment_id IN (${ids.join(',')}) AND type IN ('created','payment')`).all() as any[];
    const fromEvents = evs.reduce((s, e) => { const p = JSON.parse(e.payload_json); return s + Number(e.type === 'created' ? p.advance_paid : p.amount); }, 0);
    expect(fromEvents).toBe(adv);
  });

  it('at_risk_orders and open_disputes answer from their modules (never throw, one row per order)', () => {
    const r = ask('kaunse order risk mein hain') as any;
    expect(['answer', 'none']).toContain(r.kind);
    const ids = r.rows.map((x: any) => x.commitment_id);
    expect(new Set(ids).size).toBe(ids.length);
    const d = ask('kitne jhagde khule hain') as any;
    const open = (db.prepare("SELECT COUNT(*) c FROM disputes d JOIN commitments c ON c.id=d.commitment_id WHERE c.owner_id=? AND d.status='open'").get(OWNER) as any).c;
    expect(d.rows.length).toBe(open);
  });

  it('answers are read-only: no event or proposal is written', () => {
    const ev = (db.prepare('SELECT COUNT(*) c FROM events').get() as any).c;
    const pr = (db.prepare('SELECT COUNT(*) c FROM proposals').get() as any).c;
    for (const t of ['Askmeena ka kitna baaki hai', 'aaj kitna kamaya', 'kaunse order risk mein hain', 'kitne jhagde khule hain', 'aaj kya deliver karna hai']) ask(t, 'kn');
    expect((db.prepare('SELECT COUNT(*) c FROM events').get() as any).c).toBe(ev);
    expect((db.prepare('SELECT COUNT(*) c FROM proposals').get() as any).c).toBe(pr);
  });

  it('spoken answers in all 4 languages carry the number in digits (code-made, not translated)', () => {
    for (const l of ['hi', 'en', 'kn', 'mr']) expect((ask('Askmeena ka kitna baaki hai', l) as any).spoken).toContain('4,500');
  });
});
