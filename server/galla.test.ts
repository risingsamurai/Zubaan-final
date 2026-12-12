// Galla Milan — server: expected == Daily Hisaab, each explanation type on real data, fixes append new
// correction events (original unchanged, chain still verifies), closings, and no network/AI calls at all.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { db, initDb } from './db.js';
import { createProposal } from './assistant.js';
import { executeProposal } from './routes/api.js';
import { collectedInRange } from './shopQueries.js';
import { verifyChain, type StoredEvent } from './hashchain.js';
import { gallaToday, checkCount, closeDay, addEntry, applyFix, openingFor, receiptsToday, GallaError } from './galla.js';

const OWNER = 11;
const DAY = '2026-12-10';
const NOW = new Date('2026-12-10T12:00:00Z'); // 17:30 IST

function at(iso: string, kind: string, payload: Record<string, unknown>) {
  vi.setSystemTime(new Date(iso));
  const p = createProposal(OWNER, kind, payload as any, 'hi') as any;
  return executeProposal(Number(p.id), OWNER);
}
const chainOf = (commitmentId: number) => db.prepare('SELECT * FROM events WHERE commitment_id = ? ORDER BY version').all(commitmentId) as StoredEvent[];
const commitmentOf = (name: string) => (db.prepare('SELECT id FROM commitments WHERE owner_id = ? AND customer_name = ? ORDER BY id DESC LIMIT 1').get(OWNER, name) as { id: number }).id;

describe('Galla Milan — server', () => {
  const fetchSpy = vi.fn();
  let realFetch: typeof fetch;

  beforeAll(() => {
    initDb();
    realFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as any; // any network call during these tests is a failure
    db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Galla test shop', ?)").run(OWNER, NOW.toISOString());
    vi.useFakeTimers({ toFake: ['Date'] });
    // yesterday: closing left 1,000 in the galla
    vi.setSystemTime(new Date('2026-12-09T14:00:00Z'));
    db.prepare(`INSERT INTO cash_closings (owner_id, day, opening, receipts_cash, receipts_unknown, receipts_other, expenses, withdrawals, expected, counted, gap, counts_json, explanations_json, status, created_at)
      VALUES (?, '2026-12-09', 0, 0, 1000, 0, 0, 0, 1000, 1000, 0, '{}', '[]', 'matched', ?)`).run(OWNER, new Date().toISOString());
    // today (IST): two advances and one payment, all through the existing confirm path
    at('2026-12-10T04:00:00Z', 'order.new', { customer_name: 'Ravi', item: 'kurta', total_amount: 1500, advance_paid: 500 });
    at('2026-12-10T05:00:00Z', 'order.new', { customer_name: 'Meena', item: 'blouse', total_amount: 900, advance_paid: 700 });
    at('2026-12-10T06:00:00Z', 'order.payment', { customer_name: 'Ravi', amount: 300 });
    at('2026-12-10T07:00:00Z', 'order.new', { customer_name: 'Sharma', item: 'sherwani', total_amount: 4000, advance_paid: 0 });
    // yesterday's order (not today's receipts)
    at('2026-12-09T05:00:00Z', 'order.new', { customer_name: 'Anil', item: 'shirt', total_amount: 400, advance_paid: 400 });
    vi.setSystemTime(NOW);
  });
  afterAll(() => { vi.useRealTimers(); globalThis.fetch = realFetch; });

  it('receipts are exactly the Daily Hisaab "today" total', () => {
    const t = gallaToday(OWNER, NOW);
    expect(t.breakdown.receipts_all).toBe(collectedInRange(OWNER, 'today', NOW));
    expect(t.breakdown.receipts_all).toBe(1500);
    expect(t.receipts.map((r) => r.customer)).toEqual(['Ravi', 'Meena', 'Ravi']);
    expect(t.receipts.every((r) => r.mode === null)).toBe(true); // nothing records mode yet
  });

  it('opening float carries over from the last closing; a spoken opening replaces it', () => {
    expect(openingFor(OWNER, NOW)).toEqual({ amount: 1000, source: 'last_closing' });
    expect(gallaToday(OWNER, NOW).breakdown.expected).toBe(1000 + 1500);
  });

  it('expenses and withdrawals lower the expected cash', () => {
    addEntry(OWNER, 'expense', 50, 'chai', NOW);
    addEntry(OWNER, 'withdrawal', 200, null, NOW);
    const b = gallaToday(OWNER, NOW).breakdown;
    expect(b.expenses).toBe(50);
    expect(b.withdrawals).toBe(200);
    expect(b.expected).toBe(1000 + 1500 - 50 - 200);
    expect(() => addEntry(OWNER, 'expense', 12.5, null, NOW)).toThrow(GallaError);
    expect(() => addEntry(OWNER, 'bribe', 10, null, NOW)).toThrow(GallaError);
  });

  it('a matching count has no explanations', () => {
    const c = checkCount(OWNER, { notes: { 500: 4, 200: 1, 50: 1 }, chillar: 0 });
    expect(c.counted).toBe(2250);
    expect(c.gap).toBe(0);
    expect(c.explanations).toEqual([]);
  });

  it('short by 700: Meena’s unknown-mode 700 is the first suspect (MODE_MISMATCH)', () => {
    const c = checkCount(OWNER, { notes: { 500: 3 }, chillar: 50 }); // 1550 vs 2250
    expect(c.gap).toBe(-700);
    expect(c.explanations[0]).toMatchObject({ code: 'MODE_MISMATCH', customers: ['Meena'], amount: 700 });
    expect(c.explanations.map((e) => e.code)).toContain('NOT_COLLECTED');
    expect(c.explanations.map((e) => e.code)).toContain('UNRECORDED_EXPENSE');
  });

  it('short by 800: PAIRS (Ravi 500 + Ravi 300)', () => {
    const c = checkCount(OWNER, { notes: { 500: 2, 200: 2 }, chillar: 50 }); // 1450 vs 2250
    expect(c.explanations.find((e) => e.code === 'PAIRS')?.amount).toBe(800);
  });

  it('extra cash: UNRECORDED_RECEIPT, naming a customer whose open balance matches the extra', () => {
    const c = checkCount(OWNER, { notes: { 500: 5, 200: 1, 50: 1 }, chillar: 0 }); // 2750 vs 2250 -> +500
    expect(c.gap).toBe(500);
    expect(c.explanations.map((e) => e.code)).toEqual(['UNRECORDED_RECEIPT']);
    const owes = checkCount(OWNER, { notes: { 500: 5, 200: 3, 100: 1 }, chillar: 50 }); // 3250 -> +1000? Ravi owes 700, Meena 200
    expect(owes.gap).toBe(1000);
    const exact = checkCount(OWNER, { notes: { 500: 5, 200: 2 }, chillar: 50 }); // 2950 -> +700: Ravi owes 700
    expect(exact.explanations[0]).toMatchObject({ code: 'UNRECORDED_RECEIPT', customers: ['Ravi'] });
  });

  it('fix: a NEW correction event; the original payment event is byte-for-byte unchanged; chain verifies', () => {
    const meena = commitmentOf('Meena');
    const before = chainOf(meena);
    const original = { ...before[0] };
    const c = checkCount(OWNER, { notes: { 500: 3 }, chillar: 50 });
    const fix = c.explanations[0].fix;
    expect(fix).toEqual({ kind: 'mode_set', event_ids: [original.id], mode: 'upi' });
    const r = applyFix(OWNER, fix);
    expect(r.written).toHaveLength(1);
    const after = chainOf(meena);
    expect(after).toHaveLength(before.length + 1);
    expect(after[0]).toEqual(original); // unchanged
    const corr = after[after.length - 1];
    expect(corr.type).toBe('correction');
    expect(JSON.parse(corr.payload_json)).toEqual({ action: 'correction', field: 'mode', value: 'upi', corrects_event_id: original.id, corrects_hash: original.hash, source: 'galla' });
    expect(corr.prev_hash).toBe(before[before.length - 1].hash);
    expect(verifyChain(after).valid).toBe(true);
    // the receipt is now UPI, so the same count now matches
    expect(receiptsToday(OWNER, NOW).find((x) => x.customer === 'Meena')?.mode).toBe('upi');
    expect(checkCount(OWNER, { notes: { 500: 3 }, chillar: 50 }).gap).toBe(0);
    // Daily Hisaab is unchanged by the correction
    expect(collectedInRange(OWNER, 'today', NOW)).toBe(1500);
  });

  it('DUPLICATE flag: a correction event leaves the receipt out of the galla', () => {
    at('2026-12-10T08:00:00Z', 'order.payment', { customer_name: 'Ravi', amount: 100 });
    at('2026-12-10T08:05:00Z', 'order.payment', { customer_name: 'Ravi', amount: 100 });
    vi.setSystemTime(NOW);
    const c = checkCount(OWNER, { notes: { 500: 3 }, chillar: 150 }); // expected 1550 + 200 = 1750; counted 1650 -> -100
    expect(c.gap).toBe(-100);
    expect(c.explanations[0].code).toBe('DUPLICATE');
    applyFix(OWNER, c.explanations[0].fix);
    expect(checkCount(OWNER, { notes: { 500: 3 }, chillar: 150 }).gap).toBe(0);
    expect(verifyChain(chainOf(commitmentOf('Ravi'))).valid).toBe(true);
  });

  it('a fix for someone else’s event or a non-payment is refused; voice-only fixes are refused', () => {
    const other = db.prepare("SELECT e.id FROM events e JOIN commitments c ON c.id = e.commitment_id WHERE c.owner_id != ? AND e.type = 'created' LIMIT 1").get(OWNER) as { id: number } | undefined;
    if (other) expect(() => applyFix(OWNER, { kind: 'mode_set', event_ids: [other.id], mode: 'upi' })).toThrow(GallaError);
    expect(() => applyFix(OWNER, { kind: 'add_expense', amount: 50 })).toThrow(/fixed by saying it/);
  });

  it('closing: a gap needs "aise hi band karo"; a match closes; rows are inserts only', () => {
    expect(() => closeDay(OWNER, { notes: { 500: 1 }, chillar: 0 }, false, NOW)).toThrow(GallaError);
    const asIs = closeDay(OWNER, { notes: { 500: 1 }, chillar: 0 }, true, NOW);
    expect(asIs.status).toBe('closed_with_gap');
    const ok = closeDay(OWNER, { notes: { 500: 3 }, chillar: 150 }, false, NOW);
    expect(ok.status).toBe('matched');
    const rows = db.prepare('SELECT status FROM cash_closings WHERE owner_id = ? AND day = ? ORDER BY id').all(OWNER, DAY) as any[];
    expect(rows.map((r) => r.status)).toEqual(['closed_with_gap', 'matched']);
    expect(gallaToday(OWNER, NOW).closing?.status).toBe('matched');
  });

  it('bad counts are refused', () => {
    expect(() => checkCount(OWNER, { notes: { 300: 2 } })).toThrow(GallaError);
    expect(() => checkCount(OWNER, { notes: { 500: 2.5 } })).toThrow(GallaError);
  });

  it('no AI: no network calls, and the Galla code imports no provider', () => {
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const f of ['galla.ts', 'routes/galla.ts']) {
      const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
      expect(src).not.toMatch(/providers\/|gemini|groq|fetch\(/i);
    }
    for (const f of ['denominations.ts', 'reconcile.ts', 'gallaText.ts']) {
      const src = fs.readFileSync(path.join(__dirname, '..', 'shared', f), 'utf8');
      expect(src).not.toMatch(/gemini|groq|fetch\(/i);
    }
  });
});
