// "What are the updates?": counts by code from the rows (owner 78), at most 5 items, all-clear, the instant answer in
// hi/en/kn/ta through /api/brain/plan (no model), and the briefing never writes.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import { db, initDb } from './db.js';
import { apiRouter } from './routes/api.js';
import { getUpdates } from './updates.js';
import { istToday } from '@zubaan/shared';

const O = 78; const EMPTY = 79;
let server: http.Server; let base = '';
const nowIso = new Date().toISOString();
const day = (n: number) => new Date(Date.parse(`${istToday()}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const order = (name: string, total: number, paid: number, delivery: string, status = 'private_note') =>
  Number(db.prepare(`INSERT INTO commitments (owner_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at)
    VALUES (?, ?, 'Kurta', ?, ?, ?, ?, ?, 1, ?, ?)`).run(O, name, total, paid, total - paid, delivery, status, nowIso, nowIso).lastInsertRowid);
const snapshot = () => JSON.stringify(['commitments', 'events', 'proposals', 'guest_tokens', 'worker_confirmations', 'voice_notes', 'dependencies']
  .map((t) => db.prepare(`SELECT COUNT(*) n, COALESCE(MAX(id),0) m FROM ${t}`).get()));
const plan = async (text: string, owner = O) => (await (await fetch(`${base}/api/brain/plan`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, owner_id: owner, mode: 'classic' }) })).json()) as any;

beforeAll(() => {
  initDb();
  for (const id of [O, EMPTY]) db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Updates Test Shop', ?)").run(id, nowIso);
  order('Ravi', 1000, 200, day(-2));                 // overdue ₹800
  order('Meena', 600, 100, day(-1));                 // overdue ₹500
  order('Old Done', 500, 500, day(-5), 'delivered'); // nothing
  order('Sita', 900, 0, day(0));                     // due today
  const lata = order('Lata', 700, 0, day(1));        // due tomorrow + at risk + link sent
  order('Kavya', 400, 0, day(1), 'acknowledged');    // due tomorrow, customer already said yes
  const dep = Number(db.prepare("INSERT INTO dependencies (owner_id, name, kind, status, created_at) VALUES (?, 'Silk 2m', 'material', 'delayed', ?)").run(O, nowIso).lastInsertRowid);
  db.prepare('INSERT INTO dependency_links (dependency_id, commitment_id) VALUES (?, ?)').run(dep, lata);
  db.prepare("INSERT INTO guest_tokens (token, scope_type, scope_id, created_at) VALUES (?, 'commitment', ?, ?)").run(`upd-${Date.now()}`, lata, nowIso);
  const w = Number(db.prepare("INSERT INTO workers (owner_id, name, language, created_at) VALUES (?, 'Ramesh', 'hi', ?)").run(O, nowIso).lastInsertRowid);
  db.prepare("INSERT INTO worker_confirmations (owner_id, worker_id, period_from, period_to, token, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)").run(O, w, day(-6), day(0), `wupd-${Date.now()}`, nowIso);
  db.prepare("INSERT INTO voice_notes (owner_id, sha256, file_name, mime, bytes, received_at, status, fields_json, created_at, updated_at) VALUES (?, 'u1', 'a.ogg', 'audio/ogg', 10, ?, 'needs_you', '{}', ?, ?)").run(O, nowIso, nowIso, nowIso);
  const app = express(); app.use(express.json()); app.use('/api', apiRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server?.close(); });

describe('updates briefing', () => {
  it('counts every kind by code, most urgent first, at most 5', () => {
    const u = getUpdates(O, 'en');
    expect(u.counts.overdue).toMatchObject({ count: 2, amount: 1300 });
    expect(u.counts.due).toMatchObject({ today: 1, tomorrow: 2 });
    expect(u.counts.at_risk.count).toBe(1);
    expect(u.counts.confirm).toEqual({ customers: 1, workers: 1 });
    expect(u.counts.inbox).toEqual({ voice_notes: 1, bills: 0 });
    expect(u.items.map((i) => i.kind)).toEqual(['overdue', 'due_soon', 'at_risk', 'confirm', 'inbox']);
    expect(u.spoken).toBe('5 updates. 2 payments are overdue: ₹1,300 (Ravi, Meena). 1 order due today, 2 orders due tomorrow. 1 order may be late because a part is delayed. 1 customer has not confirmed yet; 1 worker has not confirmed the week yet. 1 voice note waiting for you.');
  });
  it('all clear for a shop with nothing waiting', () => {
    const u = getUpdates(EMPTY, 'en');
    expect(u).toMatchObject({ all_clear: true, items: [], spoken: 'Everything is okay.' });
    expect(getUpdates(EMPTY, 'hi').spoken).toBe('Sab theek hai.');
  });
  it('the question is answered at once by code in every brain mode, in the language asked', async () => {
    const en = await plan('what are the updates?');
    expect(en.mode).toBe('ai'); expect(en.telemetry.provider).toBe('fast_path');
    const r = en.execution.results[0];
    expect(r.result_data.client_action).toBe('updates_show');
    expect(r.result_data.items).toHaveLength(5);
    expect(r.spoken_reply.startsWith('5 updates.')).toBe(true);
    expect((await plan('kya update hai')).execution.results[0].spoken_reply).toMatch(/^5 update\. 2 order ka ₹1,300 der se baaki hai/);
    expect((await plan('ಏನು ಅಪ್‌ಡೇಟ್')).execution.results[0].spoken_reply).toMatch(/[ಀ-೿]/);
    expect((await plan('என்ன அப்டேட்')).execution.results[0].spoken_reply).toMatch(/[஀-௿]/);
    expect((await plan('any updates', EMPTY)).execution.results[0]).toMatchObject({ spoken_reply: 'Everything is okay.', result_data: { all_clear: true } });
    expect((await plan('Ravi ka order update karo')).telemetry?.provider).not.toBe('fast_path');
  });
  it('GET /api/updates gives the panel the same items', async () => {
    const u = await (await fetch(`${base}/api/updates?owner_id=${O}&lang=en`)).json() as any;
    expect(u.items.map((i: any) => i.text)).toEqual(getUpdates(O, 'en').items.map((i) => i.text));
  });
  it('asking for updates never writes', async () => {
    const before = snapshot();
    await plan('what are the updates'); await plan('kya update hai'); await fetch(`${base}/api/updates?owner_id=${O}`);
    getUpdates(O, 'ta');
    expect(snapshot()).toBe(before);
  });
});
