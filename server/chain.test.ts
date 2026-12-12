// ChainMind + FutureSight by code (Part 4): parts grouped with the orders linked to them, likely dates computed from
// the part's expected date, "late by N days" read back with the affected orders, links by voice to an existing part,
// "is X's order at risk" answered for that order. Every date comes from the rows.
import { describe, it, expect, beforeAll } from 'vitest';
import { db, initDb } from './db.js';
import { chainParts, riskDetails, likelyDate, affectedByDelay, findOpenPart, unlinkedLateParts, addDays } from './chain.js';
import { executePlan } from './brain/executor.js';
import { executeProposal } from './routes/api.js';
import { istDate } from '@zubaan/shared';

const OWNER = 61;
const today = istDate(new Date());
const D = (n: number) => addDays(today, n);
let ravi = 0; let priya = 0; let meena = 0; let zari = 0;

beforeAll(() => {
  initDb();
  const now = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Chain test shop', ?)").run(OWNER, now);
  const order = (name: string, item: string, due: string) => Number(db.prepare("INSERT INTO commitments (owner_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at) VALUES (?, ?, ?, 1000, 0, 1000, ?, 'shared', 1, ?, ?)").run(OWNER, name, item, due, now, now).lastInsertRowid);
  ravi = order('Ravi Chain', 'Sherwani', D(6));
  priya = order('Priya Chain', 'Lehenga', D(8));
  meena = order('Meena Chain', 'Blouse', D(3));
  zari = Number(db.prepare("INSERT INTO dependencies (owner_id, name, kind, status, expected_date, supplier, created_at) VALUES (?, 'Zari fabric', 'material', 'needed', ?, 'Surat Textiles', ?)").run(OWNER, D(3), now).lastInsertRowid);
  db.prepare('INSERT INTO dependency_links (dependency_id, commitment_id) VALUES (?, ?)').run(zari, ravi);
  db.prepare('INSERT INTO dependency_links (dependency_id, commitment_id) VALUES (?, ?)').run(zari, priya);
  db.prepare("INSERT INTO dependencies (owner_id, name, kind, status, created_at) VALUES (?, 'Loose buttons', 'part', 'delayed', ?)").run(OWNER, now);
});

const plan = (tool: string, args: Record<string, unknown>) => ({ language: 'en', steps: [{ tool, args, confidence: 1 }], needs_clarification: null, reply_hint: '' }) as any;

describe('likely date (code)', () => {
  it('part arrives in time → due date, no risk; after the due date → part + 1 day, days late counted', () => {
    expect(likelyDate('2026-12-20', '2026-12-15', false, '2026-12-11')).toEqual({ likely: '2026-12-20', days_late: 0, at_risk: false });
    expect(likelyDate('2026-12-20', '2026-12-22', true, '2026-12-11')).toEqual({ likely: '2026-12-23', days_late: 3, at_risk: true });
    expect(likelyDate('2026-12-20', null, true, '2026-12-11')).toEqual({ likely: null, days_late: 0, at_risk: true });
  });
});

describe('ChainMind list', () => {
  it('groups orders under the part they need; nothing at risk while zari is on time', () => {
    const p = chainParts(OWNER).find((x) => x.id === zari)!;
    expect(p.supplier).toBe('Surat Textiles');
    expect(p.orders.map((o) => o.name)).toEqual(['Ravi Chain', 'Priya Chain']);
    expect(p.orders.every((o) => !o.at_risk)).toBe(true);
    expect(riskDetails(OWNER).length).toBe(0);
    expect(unlinkedLateParts(OWNER)).toEqual(['Loose buttons']);
  });
});

describe('"zari is late by 6 days" → affected orders read back, then saved after yes', () => {
  it('read-back names each linked order with its likely date; nothing changes before yes', () => {
    const aff = affectedByDelay(OWNER, zari, 6);
    expect(aff).toEqual([{ name: 'Ravi Chain', due: D(6), likely: D(10) }, { name: 'Priya Chain', due: D(8), likely: D(10) }]);
    const r = executePlan(plan('dependency_report_delay', { name: 'zari fabric' }), 'zari fabric 6 din late hai', OWNER, { language: 'en' });
    expect(r.proposals_created).toBe(1);
    const say = String(r.results[0].spoken_reply);
    expect(say).toContain('Zari fabric is late by 6 days.');
    expect(say).toContain('Ravi Chain may move from');
    expect(say).toContain('Priya Chain may move from');
    expect(say.endsWith('Mark it late?')).toBe(true);
    expect((db.prepare('SELECT status FROM dependencies WHERE id = ?').get(zari) as any).status).toBe('needed');
    executeProposal(Number(r.results[0].proposal.id), OWNER);
    const dep = db.prepare('SELECT status, expected_date FROM dependencies WHERE id = ?').get(zari) as any;
    expect(dep.status).toBe('delayed');
    expect(dep.expected_date).toBe(D(9));
  });
  it('FutureSight: each order with due, likely date (code), reason and a suggested action', () => {
    const rs = riskDetails(OWNER);
    const r = rs.find((x) => x.id === ravi)!;
    expect(r.likely).toBe(D(10));
    expect(r.days_late).toBe(4);
    expect(r.reason.en).toMatch(/^Zari fabric \(Surat Textiles\) is late, expected \d+ \w{3}; the order may be ready \d+ \w{3} instead of \d+ \w{3}\.$/);
    expect(r.action.kind).toBe('tell_customer');
    expect(rs.some((x) => x.id === meena)).toBe(false);
    for (const x of rs) expect(/\b(will|guaranteed|proof)\b/i.test(x.reason.en + x.action.en)).toBe(false);
  });
  it('"is Ravi\'s order at risk?" and "is Meena\'s?" answer for that order', () => {
    const yes = executePlan(plan('read_risk_list', { customer_name: 'Ravi Chain' }), "is Ravi's order at risk", OWNER, { language: 'en' });
    expect(String(yes.results[0].spoken_reply)).toMatch(/^Yes, Ravi Chain's order may be late: Zari fabric/);
    const no = executePlan(plan('read_risk_list', { customer_name: 'Meena Chain' }), "is Meena's order at risk", OWNER, { language: 'en' });
    expect(String(no.results[0].spoken_reply)).toBe("No, Meena Chain's order does not look at risk: no part it needs is late.");
  });
});

describe('link a part to an order by voice', () => {
  it('an existing part is linked (not added twice), after the yes', () => {
    const before = (db.prepare('SELECT COUNT(*) n FROM dependencies WHERE owner_id = ?').get(OWNER) as any).n;
    const r = executePlan(plan('dependency_add', { name: 'zari fabric', customer_name: 'Meena Chain' }), "Meena's order needs zari fabric", OWNER, { language: 'en' });
    expect(r.proposals_created).toBe(1);
    expect(String(r.results[0].spoken_reply)).toBe("Add Zari fabric to Meena Chain's order?");
    expect(db.prepare('SELECT 1 FROM dependency_links WHERE dependency_id = ? AND commitment_id = ?').get(zari, meena)).toBeUndefined();
    executeProposal(Number(r.results[0].proposal.id), OWNER);
    expect(db.prepare('SELECT 1 FROM dependency_links WHERE dependency_id = ? AND commitment_id = ?').get(zari, meena)).toBeTruthy();
    expect((db.prepare('SELECT COUNT(*) n FROM dependencies WHERE owner_id = ?').get(OWNER) as any).n).toBe(before);
    expect(findOpenPart(OWNER, 'ZARI   fabric')?.id).toBe(zari);
  });
});
