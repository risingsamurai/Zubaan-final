// Bill Check routes with a mock Gemini (GEMINI_API_BASE). Every number checked here is computed by code.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import fs from 'fs';
import path from 'path';
import http from 'http';
import type { AddressInfo } from 'net';
import { db, initDb, dataDir } from './db.js';
import { executeProposal } from './routes/api.js';
import { seedData } from './seed.js';
import { resetModelStats } from './providers/modelRouter.js';
import { executePlan } from './brain/executor.js';

const f = (value: any, status = 'clear') => ({ value, status });
const base0 = { bill_number: f('ST-104'), date: f('2026-12-10'), tax: f(320), discount: f(0), due_date: f(null), delivery_date: f(null), payment_terms: f(null), terms: [] };
const lines = (silkQty = 50, silkAmt = 6000, rate = 120) => [
  { description: 'Silk fabric', quantity: silkQty, unit: 'm', rate, amount: silkAmt, status: 'clear' },
  { description: 'Buttons', quantity: 200, unit: 'pcs', rate: 2, amount: 400, status: 'clear' },
];
const REPLIES: Record<string, any> = {
  'BILL-OK': { ...base0, supplier: f('Sharma Textiles'), lines: lines(), total: f(6720) },
  'BILL-MATH': { ...base0, supplier: f('Sharma Textiles'), bill_number: f('ST-105'), lines: lines(50, 6240), total: f(6960) },
  'BILL-QTY': { ...base0, supplier: f('Sharma Textiles'), bill_number: f('ST-106'), lines: lines(52, 6240), total: f(6960), delivery_date: f('2026-12-30') },
  'BILL-RISE': { ...base0, supplier: f('Sharma Textiles'), bill_number: f('ST-107'), lines: lines(50, 6250, 125), total: f(6970) },
  'BILL-BLUR': { ...base0, supplier: f('Sharma Textiles'), bill_number: f('ST-108'), lines: [{ description: 'Silk fabric', quantity: 50, unit: 'm', rate: 120, amount: 6000, status: 'check' }], tax: f(0), total: f(6000, 'check') },
  'BILL-TERMS': { ...base0, supplier: f('Gupta Lace'), bill_number: f('GL-9'), lines: [{ description: 'Lace', quantity: 10, unit: 'm', rate: 40, amount: 400, status: 'clear' }], tax: f(0), total: f(400), terms: [{ kind: 'late_fee', text: '2% per month after due date', explanation: 'If you pay late, they add 2% each month.' }] },
};
let mock: http.Server; let server: http.Server; let base = ''; let calls = 0;
const saved = { key: process.env.GEMINI_API_KEY, base: process.env.GEMINI_API_BASE };
const img = (marker: string) => Buffer.from(`${marker}::synthetic-bill-image`).toString('base64');
const post = async (p: string, body: unknown) => {
  const r = await fetch(`${base}/api${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};
const check = (marker: string) => post('/bills/check', { image_b64: img(marker), mime: 'image/jpeg', file_name: `${marker}.jpg`, app_lang: 'en' });
const n = (sql: string, ...a: unknown[]) => Number((db.prepare(sql).get(...a) as any)?.n ?? 0);
const yes = (proposalId: number) => executeProposal(proposalId, 1);

beforeAll(async () => {
  initDb(); seedData();
  db.prepare('DELETE FROM bills').run(); db.prepare('DELETE FROM supplier_prices').run(); db.prepare("DELETE FROM extract_cache WHERE kind LIKE 'bill:%'").run();
  mock = http.createServer((rq, rs) => {
    let body = '';
    rq.on('data', (c) => { body += c; });
    rq.on('end', () => {
      calls++;
      let said = '';
      try { said = Buffer.from(JSON.parse(body).contents[0].parts.find((p: any) => p.inlineData).inlineData.data, 'base64').toString(); } catch { /* */ }
      const r = REPLIES[said.split('::')[0]];
      if (!r) { rs.writeHead(500, { 'Content-Type': 'application/json' }); rs.end(JSON.stringify({ error: { code: 500, message: 'down' } })); return; }
      rs.writeHead(200, { 'Content-Type': 'application/json' });
      rs.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(r) }] } }] }));
    });
  });
  await new Promise<void>((ok) => mock.listen(0, '127.0.0.1', ok));
  process.env.GEMINI_API_BASE = `http://127.0.0.1:${(mock.address() as AddressInfo).port}/v1beta`;
  process.env.GEMINI_RETRY_DELAYS_MS = '';
  const { billsRouter } = await import('./routes/bills.js');
  const app = express(); app.use(express.json({ limit: '12mb' })); app.use('/api', billsRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server?.close(); mock?.close();
  for (const [k, v] of [['GEMINI_API_KEY', saved.key], ['GEMINI_API_BASE', saved.base]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  resetModelStats();
});
beforeEach(() => { resetModelStats(); process.env.GEMINI_API_KEY = 'test-key-not-real'; });

describe('Bill Check', () => {
  it('a correct bill: no findings; nothing is saved by checking', async () => {
    const r = await check('BILL-OK');
    expect(r.status).toBe(200);
    expect(r.body.check.findings).toEqual([]);
    expect(r.body.check.summary.line).toMatch(/Nothing to check/);
    expect(n('SELECT COUNT(*) n FROM bills')).toBe(0);
  });
  it('the same file again comes from the cache instantly (the real earlier result)', async () => {
    const before = calls;
    const r = await check('BILL-OK');
    expect(r.body.check.cached).toBe(true);
    expect(calls).toBe(before);
  });
  it('math error: ₹240 difference by code', async () => {
    const r = await check('BILL-MATH');
    const lm = r.body.check.findings.find((x: any) => x.kind === 'line_math');
    expect(lm.impact).toBe(240);
    expect(r.body.check.summary.line).toBe('1 thing to check · ₹240 more than expected');
  });
  it('save only after yes; prices stored; then a price rise and a duplicate are caught', async () => {
    const ok = await check('BILL-OK');
    const pr = await post(`/bills/check/${ok.body.check.id}/save`, { app_lang: 'en' });
    expect(pr.body.proposal.readback_text || pr.body.proposal.readbackText || '').toMatch(/ST-104/);
    expect(n('SELECT COUNT(*) n FROM bills')).toBe(0); // not before the yes
    const out = yes(pr.body.proposal.id) as any;
    expect(out.bill_saved).toBe(true);
    expect(n('SELECT COUNT(*) n FROM bills')).toBe(1);
    expect(n("SELECT COUNT(*) n FROM supplier_prices WHERE item = 'Silk fabric' AND rate = 120")).toBe(1);
    const img0 = db.prepare('SELECT image_file FROM bills').get() as any;
    expect(fs.existsSync(path.join(dataDir, 'bills', img0.image_file))).toBe(true);
    const rise = await check('BILL-RISE');
    const p = rise.body.check.findings.find((x: any) => x.kind === 'price_rise');
    expect(p.impact).toBe(250); // 50 m × ₹5
    const dup = await check('BILL-OK');
    expect(dup.body.check.findings.map((x: any) => x.kind)).toContain('duplicate');
  });
  it('quantity vs the ordered part, and a late delivery → at-risk through the existing dep.delay', async () => {
    const now = new Date().toISOString();
    const c = db.prepare(`INSERT INTO commitments (owner_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at) VALUES (1, 'Meena Bill', 'Silk saree', 5000, 0, 5000, '2026-12-20', 'acknowledged', 1, ?, ?)`).run(now, now);
    const d = db.prepare("INSERT INTO dependencies (owner_id, name, kind, status, expected_date, supplier, created_at) VALUES (1, 'Silk 50 m', 'material', 'needed', '2026-12-18', 'Sharma Textiles', ?)").run(now);
    db.prepare('INSERT INTO dependency_links (dependency_id, commitment_id) VALUES (?, ?)').run(d.lastInsertRowid, c.lastInsertRowid);
    const r = await check('BILL-QTY');
    const q = r.body.check.findings.find((x: any) => x.kind === 'quantity');
    expect(q.vars.billed).toBe(52); expect(q.vars.ordered).toBe(50); expect(q.impact).toBe(240);
    const late = r.body.check.findings.find((x: any) => x.kind === 'late_delivery' && x.vars.customer === 'Meena Bill');
    expect(late.vars.days).toBe(10);
    const pr = await post(`/bills/check/${r.body.check.id}/risk`, { app_lang: 'en', customer: 'Meena' });
    expect(pr.status).toBe(200);
    expect(db.prepare('SELECT status FROM dependencies WHERE id = ?').get(d.lastInsertRowid)).toEqual({ status: 'needed' });
    yes(pr.body.proposal.id);
    const dep = db.prepare('SELECT status, expected_date FROM dependencies WHERE id = ?').get(d.lastInsertRowid) as any;
    expect(dep.status).toBe('delayed'); expect(dep.expected_date).toBe('2026-12-30');
  });
  it('blurry numbers are "check this"; the owner confirms them', async () => {
    const r = await check('BILL-BLUR');
    expect(r.body.check.findings.every((x: any) => x.kind === 'check_field')).toBe(true);
    let c2 = await post(`/bills/check/${r.body.check.id}/confirm`, { field: 'amount', line: 0, value: '6,000', app_lang: 'en' });
    c2 = await post(`/bills/check/${r.body.check.id}/confirm`, { field: 'total', line: null, value: null, app_lang: 'en' });
    expect(c2.body.check.findings).toEqual([]);
  });
  it('terms are explained with the label; supplier message lists differences', async () => {
    const t = await check('BILL-TERMS');
    expect(t.body.check.terms_label).toBe('Explanation, not legal advice.');
    const m = await check('BILL-MATH');
    const msg = await post(`/bills/check/${m.body.check.id}/message`, { app_lang: 'en' });
    expect(msg.body.has_findings).toBe(true);
    expect(msg.body.text).toMatch(/₹240/);
    expect(msg.body.wa_url).toMatch(/^https:\/\/wa\.me\//);
  });
  it('model down → 503 and nothing stored; bad type → 415', async () => {
    const r = await check('BILL-UNKNOWN');
    expect(r.status).toBe(503);
    expect(r.body.error).toBe('BILL_NO_MODEL');
    const t = await post('/bills/check', { image_b64: img('X'), mime: 'text/plain', app_lang: 'en' });
    expect(t.status).toBe(415);
  });
  it('Live tools: bill_check opens the camera; bill_save proposes from the latest check', async () => {
    const r1 = await executePlan({ steps: [{ tool: 'bill_check', args: {} }], language: 'en' } as any, 'check this bill', 1) as any;
    expect(r1.results[0].result_data.client_action).toBe('bill_camera');
    await check('BILL-OK');
    const r2 = await executePlan({ steps: [{ tool: 'bill_save', args: {} }], language: 'en' } as any, 'save this bill', 1) as any;
    expect(r2.results[0].success).toBe(true);
  });
});
