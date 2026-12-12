// server/saakh.test.ts — Saakh numbers against a hand-computed fixture.
// Orders and payments go through the normal proposal -> "haan" path; only the clock is simulated.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import path from 'path';
import os from 'os';
import fs from 'fs';
import express from 'express';
import type { AddressInfo } from 'net';
import Database from 'better-sqlite3';
import { db, initDb } from './db.js';
import { createProposal } from './assistant.js';
import { executeProposal, apiRouter } from './routes/api.js';
import { computeSaakh, chainCheck, shareSnapshot } from './saakh.js';
import { collectedInRange } from './shopQueries.js';

const OWNER = 7;
const NOW = new Date('2026-12-10T06:00:00Z'); // 11:30 IST, 10 Dec 2026
const NAMES = ['Asha', 'Bina', 'Chetan', 'Esha'];

function at(iso: string, kind: string, payload: Record<string, unknown>) {
  vi.setSystemTime(new Date(iso));
  const p = createProposal(OWNER, kind, payload as any, 'hi') as any;
  return executeProposal(Number(p.id), OWNER);
}

describe('Saakh report', () => {
  beforeAll(() => {
    initDb();
    db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Saakh test shop', ?)").run(OWNER, NOW.toISOString());
    db.prepare("INSERT OR IGNORE INTO customers (owner_id, name, phone, created_at) VALUES (?, 'Bina', '9876500000', ?)").run(OWNER, NOW.toISOString());
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-08-15T06:00:00Z', 'order.new', { customer_name: 'Asha', item: 'kurta', total_amount: 1000, advance_paid: 1000 });
    at('2026-10-05T06:00:00Z', 'order.new', { customer_name: 'Bina', item: 'blouse', total_amount: 2000, advance_paid: 500, payment_due_date: '2026-10-20' });
    at('2026-10-18T06:00:00Z', 'order.payment', { customer_name: 'Bina', amount: 1500 });
    at('2026-10-31T19:00:00Z', 'order.new', { customer_name: 'Chetan', item: 'sherwani', total_amount: 3000, advance_paid: 1000, payment_due_date: '2026-11-15' }); // 00:30 IST 1 Nov
    at('2026-11-20T06:00:00Z', 'order.payment', { customer_name: 'Chetan', amount: 2000 });
    at('2026-11-25T06:00:00Z', 'order.new', { customer_name: 'Bina', item: 'lehenga', total_amount: 4000, advance_paid: 0, payment_due_date: '2026-12-30' });
    at('2026-12-02T06:00:00Z', 'order.new', { customer_name: 'Esha', item: 'dupatta', total_amount: 600, advance_paid: 600 });
    vi.useRealTimers();
  });

  it('3 months: every metric equals the hand-computed value', () => {
    const r = computeSaakh(db, OWNER, 3, NOW);
    expect(r.monthly).toEqual([{ month: '2026-10', income: 2000 }, { month: '2026-11', income: 3000 }, { month: '2026-12', income: 600 }]);
    expect(r.income_total).toBe(5600);
    expect(r.orders).toBe(4);
    expect(r.customers).toBe(3);
    expect(r.repeat_customers).toBe(1);
    expect(r.repeat_pct).toBe(33.3);
    expect(r.on_time).toEqual({ due: 2, paid_on_time: 1, pct: 50 });
    expect(r.avg_order_value).toBe(2400);
    expect(r.outstanding).toBe(4000);
    expect(r.months_active).toBe(3);
    expect(r.haan_confirmed).toBe(6);
    expect(r.customer_voice_confirmed).toBe(0);
    expect(r.chain).toEqual({ entries: 7, orders: 5, ok: true, breaks: [] });
    expect(r.from).toBe('2026-10-01');
    expect(r.to).toBe('2026-12-10');
  });

  it('an order at 00:30 IST on 1 Nov counts in November, not October', () => {
    const r = computeSaakh(db, OWNER, 3, NOW);
    expect(r.monthly.find((m) => m.month === '2026-10')!.income).toBe(2000);
  });

  it('income over the whole history equals Daily Hisaab "collected" (same source)', () => {
    const r = computeSaakh(db, OWNER, 6, NOW);
    expect(r.income_total).toBe(6600);
    expect(r.hisaab_all).toBe(6600);
    expect(r.events_income_all).toBe(6600);
    expect(collectedInRange(OWNER, 'all')).toBe(r.hisaab_all);
  });

  it('default period is 6 months; out-of-range months are clamped', () => {
    expect(computeSaakh(db, OWNER, undefined, NOW).months).toBe(6);
    expect(computeSaakh(db, OWNER, 99, NOW).months).toBe(24);
    expect(computeSaakh(db, OWNER, -2, NOW).months).toBe(6);
  });

  it('chain check: passes on the real DB, finds the break on a tampered COPY', () => {
    const copyPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'saakh-copy-')), 'copy.db');
    db.exec(`VACUUM INTO '${copyPath.replace(/'/g, "''")}'`);
    const copy = new Database(copyPath);
    const ev = copy.prepare("SELECT e.id, e.commitment_id, e.version, e.payload_json FROM events e JOIN commitments c ON c.id = e.commitment_id WHERE c.owner_id = ? AND e.type = 'payment' LIMIT 1").get(OWNER) as any;
    const p = JSON.parse(ev.payload_json);
    copy.prepare('UPDATE events SET payload_json = ? WHERE id = ?').run(JSON.stringify({ ...p, amount: p.amount + 1 }), ev.id);
    const broken = chainCheck(copy, OWNER);
    expect(broken.ok).toBe(false);
    expect(broken.breaks).toEqual([{ commitment_id: ev.commitment_id, version: ev.version }]);
    copy.close();
    expect(chainCheck(db, OWNER).ok).toBe(true); // the real one is untouched
  });

  it('the share snapshot holds aggregates only: no names, phones or order ids', () => {
    const snap = JSON.stringify(shareSnapshot(computeSaakh(db, OWNER, 6, NOW)));
    for (const n of NAMES) expect(snap).not.toContain(n);
    expect(snap).not.toMatch(/\d{10}/);
    expect(snap).not.toContain('commitment_id');
    expect(snap).not.toContain('customer_name');
  });

  describe('share links over HTTP', () => {
    let base = '';
    let server: ReturnType<express.Express['listen']>;
    beforeAll(async () => {
      const app = express();
      app.use(express.json());
      app.use('/api', apiRouter);
      server = app.listen(0);
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    });
    afterAll(() => server.close());
    const post = (p: string, body: unknown) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

    it('share -> public page shows aggregates; 7-day expiry; local address warned', async () => {
      const s = await (await post('/saakh/share', { owner_id: OWNER, months: 6 })).json();
      expect(s.url).toMatch(/\/saakh\/[0-9a-f]{32}$/);
      expect(new Date(s.expires_at).getTime() - Date.now()).toBeGreaterThan(6.9 * 86400000);
      if (!process.env.PUBLIC_BASE_URL) expect(s.warning).toBe('local');
      const pub = await fetch(`${base}/saakh/public/${s.token}`);
      expect(pub.status).toBe(200);
      const body = await pub.text();
      for (const n of NAMES) expect(body).not.toContain(n);
      expect(JSON.parse(body).report.orders).toBeGreaterThan(0);
    });

    it('an expired link answers 410 with a code and next step', async () => {
      const s = await (await post('/saakh/share', { owner_id: OWNER, months: 3 })).json();
      db.prepare('UPDATE saakh_shares SET expires_at = ? WHERE token = ?').run('2000-01-01T00:00:00.000Z', s.token);
      const r = await fetch(`${base}/saakh/public/${s.token}`);
      expect(r.status).toBe(410);
      const j = await r.json();
      expect(j.error).toBe('SAAKH_EXPIRED');
      expect(j.next_step).toBeTruthy();
    });

    it('"link band karo" closes every open link of this owner only', async () => {
      const a = await (await post('/saakh/share', { owner_id: OWNER, months: 6 })).json();
      const other = await (await post('/saakh/share', { owner_id: 1, months: 6 })).json();
      const rv = await (await post('/saakh/revoke', { owner_id: OWNER })).json();
      expect(rv.revoked).toBeGreaterThanOrEqual(1);
      expect((await fetch(`${base}/saakh/public/${a.token}`)).status).toBe(410);
      expect((await fetch(`${base}/saakh/public/${other.token}`)).status).toBe(200);
      expect((await fetch(`${base}/saakh/public/nope`)).status).toBe(404);
    });
  });
});
