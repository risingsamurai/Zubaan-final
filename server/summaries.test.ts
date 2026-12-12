// Data answers made by code (Part 1): due this week (list + total), overdue apart, today's hisaab, risk list;
// cached until a write (broadcastDataChange clears the cache); the read tools speak these lines.
import { describe, it, expect, beforeAll } from 'vitest';
import { db, initDb } from './db.js';
import { dueThisWeek, dailyHisaab, riskList, clearSummaryCache, summaryStats, shortDate } from './summaries.js';
import { broadcastDataChange } from './routes/api.js';
import { executePlan } from './brain/executor.js';
import { istDate } from '@zubaan/shared';

const OWNER = 41;
const NOW = new Date('2026-12-15T06:30:00Z'); // 15 Dec, 12:00 IST
const ymd = (offset: number) => { const d = new Date(`${istDate(NOW)}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };
function order(name: string, item: string, total: number, adv: number, due: string | null, status = 'confirmed') {
  db.prepare("INSERT INTO commitments (owner_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)")
    .run(OWNER, name, item, total, adv, total - adv, due, status, NOW.toISOString(), NOW.toISOString());
}

beforeAll(() => {
  initDb();
  db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Summary test shop', ?)").run(OWNER, NOW.toISOString());
  order('Meena Joshi', '2 kurtas', 5000, 1000, ymd(5));      // due 20 Dec: this week, 4,000
  order('Ravi Kumar', 'sherwani', 12000, 2000, ymd(1));      // due 16 Dec: this week, 10,000
  order('Asha Rao', 'blouse', 3000, 3000, ymd(2));           // paid: not listed
  order('Gopal Das', 'bike service', 2500, 500, ymd(-3));    // overdue, 2,000
  order('Lata Iyer', 'lehenga', 15000, 5000, ymd(20));       // later: not this week
  order('Kiran', 'saree fall', 800, 0, ymd(3), 'delivered'); // delivered: not listed
});

describe('due this week', () => {
  it('lists names, amounts and dates from the rows, sorted by date, total by code; overdue apart', () => {
    clearSummaryCache();
    const d = dueThisWeek(OWNER, 'en', NOW);
    expect(d.items.map((x) => x.name)).toEqual(['Ravi Kumar', 'Meena Joshi']);
    expect(d.total).toBe(14000);
    expect(d.count).toBe(2);
    expect(d.overdue.items.map((x) => x.name)).toEqual(['Gopal Das']);
    expect(d.overdue.total).toBe(2000);
    expect(d.say).toBe('2 orders, ₹14,000 in all: Ravi Kumar ₹10,000 due 16 Dec; Meena Joshi ₹4,000 due 20 Dec. Also 1 overdue, ₹2,000.');
    expect(/\b(will|proof|guaranteed)\b/i.test(d.say)).toBe(false);
  });
  it('Hindi line has the same numbers', () => {
    const d = dueThisWeek(OWNER, 'hi', NOW);
    expect(d.say).toContain('₹14,000');
    expect(d.say).toContain('Meena Joshi ₹4,000, 20 Dec tak');
  });
  it('shortDate is code-made', () => { expect(shortDate('2026-12-20')).toBe('20 Dec'); expect(shortDate(null)).toBe(''); });
});

describe('cache: hit until a write', () => {
  it('second call is a cache hit; broadcastDataChange clears it and the new order shows', () => {
    clearSummaryCache();
    dueThisWeek(OWNER, 'en', NOW);
    const hits = summaryStats.hits;
    dueThisWeek(OWNER, 'en', NOW);
    expect(summaryStats.hits).toBe(hits + 1);
    order('Neha Shah', 'salwar suit', 4000, 1000, ymd(4));
    expect(dueThisWeek(OWNER, 'en', NOW).count).toBe(2); // still cached
    broadcastDataChange('test.write');
    const after = dueThisWeek(OWNER, 'en', NOW);
    expect(after.count).toBe(3);
    expect(after.total).toBe(17000);
  });
});

describe('hisaab and risk', () => {
  it('daily hisaab line: to collect = open balances (code)', () => {
    clearSummaryCache();
    const h = dailyHisaab(OWNER, 'en', NOW);
    expect(h.to_collect).toBe(4000 + 10000 + 2000 + 10000 + 3000);
    expect(h.say).toContain(`₹${h.to_collect.toLocaleString('en-IN')} still to collect`);
  });
  it('risk list with no late parts says so plainly', () => {
    clearSummaryCache();
    const r = riskList(OWNER, 'en', NOW);
    expect(r.count).toBe(0);
    expect(r.say).toBe('No order looks at risk right now.');
  });
});

describe('the read tools speak these lines (data tools, not the screen)', () => {
  it('read_due_this_week → the code-made list line, ids for the UI, no screen text', () => {
    clearSummaryCache();
    const rep = executePlan({ language: 'en', steps: [{ tool: 'read_due_this_week', args: {}, confidence: 0.9 }], needs_clarification: null, reply_hint: '' } as any, 'which orders make up the amount due this week', OWNER, { language: 'en' });
    const r: any = rep.results[0];
    expect(r.success).toBe(true);
    expect(r.spoken_reply).toBe(dueThisWeek(OWNER, 'en').say);
    expect(Array.isArray(r.result_data.ids)).toBe(true);
    expect(r.result_data.screen_text).toBeUndefined();
  });
});
