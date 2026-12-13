// Worker Wages: proposals → the owner's yes → rows; wages by code; the worker link; corrections as new rows.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import type { AddressInfo } from 'net';
import { db, initDb, dataDir } from './db.js';
import { executeProposal } from './routes/api.js';
import { seedData } from './seed.js';
import { executePlan } from './brain/executor.js';
import { todayIst, weekOf } from '@zubaan/shared';

let server: http.Server; let base = '';
const savedBase = process.env.PUBLIC_BASE_URL;
const post = async (p: string, body: unknown) => {
  const r = await fetch(`${base}/api${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};
const get = async (p: string) => { const r = await fetch(`${base}/api${p}`); return { status: r.status, body: await r.json() as any }; };
const yes = async (p: { status: number; body: any }) => { expect(p.status).toBe(200); return executeProposal(p.body.proposal.id, 1) as any; };
const n = (sql: string, ...a: unknown[]) => Number((db.prepare(sql).get(...a) as any)?.n ?? 0);

beforeAll(async () => {
  initDb(); seedData();
  for (const t of ['workers', 'task_rates', 'work_entries', 'worker_advances', 'worker_payments', 'worker_confirmations']) db.prepare(`DELETE FROM ${t}`).run();
  process.env.PUBLIC_BASE_URL = 'https://shop.example';
  const { workersRouter } = await import('./routes/workers.js');
  const app = express(); app.use(express.json()); app.use('/api', workersRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server?.close(); if (savedBase === undefined) delete process.env.PUBLIC_BASE_URL; else process.env.PUBLIC_BASE_URL = savedBase; });

describe('Worker Wages', () => {
  it('add a worker and rates only after yes', async () => {
    const p = await post('/workers/propose/add', { name: 'Ramesh', phone: '98765 43210', language: 'speaks Bengali', app_lang: 'en' });
    expect(p.body.proposal.readback_text || '').toMatch(/Ramesh.*Bengali/);
    expect(n('SELECT COUNT(*) n FROM workers')).toBe(0);
    await yes(p);
    expect(db.prepare('SELECT name, phone, language FROM workers').get()).toEqual({ name: 'Ramesh', phone: '9876543210', language: 'bn' });
    await yes(await post('/workers/propose/rate', { task: 'blouse stitching', rate: 150, app_lang: 'en' }));
    await yes(await post('/workers/propose/rate', { task: 'alteration', rate: '50', app_lang: 'en' }));
    expect(n('SELECT COUNT(*) n FROM task_rates')).toBe(2);
  });
  it('unknown task asks for the rate first', async () => {
    const r = await post('/workers/propose/work', { worker: 'Ramesh', work: '2 kurtas', app_lang: 'en' });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe('WORKER_RATE_MISSING');
    expect(r.body.message).toMatch(/rate for kurtas/);
  });
  it('6 blouses and 2 alterations → ₹1,000 by code; advance; owed; settle', async () => {
    const p = await post('/workers/propose/work', { worker: 'ramesh ji', work: 'Ramesh did 6 blouses and 2 alterations today', app_lang: 'en' });
    expect(p.body.proposal.readback_text).toMatch(/6 × ₹150 \+ 2 × ₹50 = ₹1,000/);
    await yes(p);
    expect(n('SELECT SUM(amount) n FROM work_entries')).toBe(1000);
    await yes(await post('/workers/propose/advance', { worker: 'Ramesh', amount: 500, app_lang: 'en' }));
    const o = await get('/workers/owed?worker=Ramesh&lang=en');
    expect(o.body.owed).toBe(500);
    expect(o.body.line).toBe('Ramesh this week: work ₹1,000, advance ₹500, paid ₹0. You owe ₹500.');
    await yes(await post('/workers/propose/settle', { worker: 'Ramesh', app_lang: 'en' }));
    expect(n('SELECT SUM(amount) n FROM worker_payments')).toBe(500);
    const again = await post('/workers/propose/settle', { worker: 'Ramesh', app_lang: 'en' });
    expect(again.status).toBe(409);
  });
  it('the list and week sheet: metrics and usual task', async () => {
    const l = await get('/workers');
    expect(l.body.items[0]).toMatchObject({ name: 'Ramesh', pieces: 8, work: 1000, owed: 0 });
    expect(l.body.items[0].usual).toBe('blouse stitching');
    const s = await get(`/workers/${l.body.items[0].id}/week`);
    expect(s.body.entries).toHaveLength(2);
    expect(s.body.from).toBe(weekOf(todayIst()).from);
  });
  it('worker link: public URL (never localhost), Bengali page, dispute, correction as a new entry', async () => {
    const k = await post('/workers/link', { worker: 'Ramesh', app_lang: 'en' });
    expect(k.body.url).toMatch(/^https:\/\/shop\.example\/w\//);
    expect(k.body.url).not.toMatch(/localhost/);
    expect(k.body.wa_url).toMatch(/^https:\/\/wa\.me\/919876543210/);
    const token = k.body.url.split('/w/')[1];
    const v = await get(`/worker-link/${token}`);
    expect(v.body.language).toBe('bn');
    expect(v.body.totals.work).toBe(1000);
    expect((await get('/workers')).body.metrics.pending).toBe(1);
    const d = await post(`/worker-link/${token}`, { status: 'disputed', note: 'Only 5 blouses' });
    expect(d.body.status).toBe('disputed');
    expect((await get('/workers')).body.items[0].confirmation).toMatchObject({ status: 'disputed', note: 'Only 5 blouses' });
    const before = n('SELECT COUNT(*) n FROM work_entries');
    const c = await post('/workers/propose/correct', { worker: 'Ramesh', task: 'blouse', quantity: 5, app_lang: 'en' });
    expect(c.body.proposal.readback_text).toMatch(/from 6 to 5 pieces \(-1 × ₹150 = -₹150\)/);
    await yes(c);
    expect(n('SELECT COUNT(*) n FROM work_entries')).toBe(before + 1); // nothing edited, one new row
    expect(n('SELECT SUM(amount) n FROM work_entries')).toBe(850);
  });
  it('no share address and no Wi-Fi address → no link (never a localhost link)', async () => {
    process.env.PUBLIC_BASE_URL = 'http://localhost:4000'; process.env.ZUBAAN_LAN_LINKS = '0';
    const k = await post('/workers/link', { worker: 'Ramesh', app_lang: 'en' });
    expect(k.status).toBe(409);
    process.env.PUBLIC_BASE_URL = 'https://shop.example'; delete process.env.ZUBAAN_LAN_LINKS;
  });
  it('Live tools: owed is read by code; log_work proposes; no audio anywhere', async () => {
    const r = await executePlan({ steps: [{ tool: 'worker_owed', args: { worker: 'Ramesh' } }], language: 'en' } as any, 'what do I owe Ramesh this week', 1) as any;
    expect(r.results[0].spoken_reply).toMatch(/^Ramesh this week: work ₹850/);
    const w = await executePlan({ steps: [{ tool: 'worker_log_work', args: { worker: 'Ramesh', work: '1 alteration' } }], language: 'en' } as any, 'Ramesh did 1 alteration today', 1) as any;
    expect(w.results[0].success).toBe(true);
    for (const t of ['workers', 'work_entries', 'worker_confirmations']) {
      const cols = (db.prepare(`PRAGMA table_info(${t})`).all() as any[]).map((c) => c.name).join(',');
      expect(cols).not.toMatch(/audio/);
    }
    const files = fs.existsSync(path.join(dataDir, 'audio')) ? fs.readdirSync(path.join(dataDir, 'audio')).filter((f) => /worker/i.test(f)) : [];
    expect(files).toEqual([]);
  });
});
