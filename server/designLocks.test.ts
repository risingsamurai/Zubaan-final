// Design Lock (draft → propose → owner's yes → customer link → approve once), Picture Bill, the note reader and the
// new Command tools (smart_cut, picture_bill, access_mode, change_calc) through the same executor Gemini uses.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import crypto from 'node:crypto';
import { db, initDb } from './db.js';
import { apiRouter, executeProposal } from './routes/api.js';
import { designRouter } from './routes/designLocks.js';
import { shareGuard, shareAllowed } from './shareGuard.js';
import { executePlan } from './brain/executor.js';
import { clearDraft } from './designLocks.js';
import { readNote, noteLines } from './providers/noteVision.js';
import { designCanonical, smartCutPlan, parseCutWords } from '@zubaan/shared';

const O = 1; // the routes default to owner 1 (as the app does)
let server: http.Server; let port = 0; let cid = 0;
const nowIso = new Date().toISOString();
function req(method: string, path: string, body?: object, host = '127.0.0.1'): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const r = http.request({ host: '127.0.0.1', port, path, method, headers: { host, ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let s = ''; res.on('data', (c) => (s += c)); res.on('end', () => { let j: any = s; try { j = JSON.parse(s); } catch { /* text */ } resolve({ status: res.statusCode || 0, body: j }); });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const run = (tool: string, args: object, said = '', lang = 'en', ctx: object = {}) => (executePlan({ steps: [{ tool, args }], language: lang } as any, said, O, { language: lang, ...ctx } as any) as any);

beforeAll(() => {
  initDb();
  db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (1, 'Meena Tailors', ?)").run(nowIso);
  db.prepare("UPDATE owners SET name = 'Meena Tailors' WHERE id = 1").run();
  const cust = Number(db.prepare("INSERT INTO customers (owner_id, name, phone, language, created_at) VALUES (1, 'Kavya Rao', '9876543210', 'kn-IN', ?)").run(nowIso).lastInsertRowid);
  cid = Number(db.prepare(`INSERT INTO commitments (owner_id, customer_id, customer_name, item, quantity, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at)
    VALUES (1, ?, 'Kavya Rao', 'blouse', 2, 2000, 500, 1500, '2099-01-02', 'private_note', 1, ?, ?)`).run(cust, nowIso, nowIso).lastInsertRowid);
  process.env.PUBLIC_BASE_URL = 'https://shop.example.test';
  const app = express();
  app.use(shareGuard); app.use(express.json({ limit: '8mb' })); app.use('/api', designRouter); app.use('/api', apiRouter);
  server = app.listen(0); port = (server.address() as AddressInfo).port;
});
afterAll(() => { server?.close(); delete process.env.PUBLIC_BASE_URL; });

describe('Design Lock', () => {
  it('draws by voice, changes only what is named, and writes nothing before the yes', async () => {
    clearDraft(O);
    const before = (db.prepare('SELECT COUNT(*) n FROM design_locks').get() as any).n;
    const a = run('design_lock', { design: 'boat neck, puff sleeves, back mein deep U, dori', customer: 'Kavya' });
    expect(a.results[0].result_data).toMatchObject({ client_action: 'design_lock_open', customer: 'Kavya Rao', commitment_id: cid, spec: { neckFront: 'boat', neckBack: 'deep_u', sleeveStyle: 'puff', dori: true } });
    expect(a.overall_reply).toMatch(/approve\?$/);
    const b = run('design_lock', { design: 'full sleeves karo' });
    expect(b.results[0].result_data.spec).toMatchObject({ neckFront: 'boat', sleeve: 'full', dori: true });
    expect(b.results[0].result_data.changed).toEqual(['sleeve']);
    const p = run('design_lock_send', {});
    expect(p.results[0].proposal.kind).toBe('design.send');
    expect(p.results[0].proposal.readback_text).toMatch(/^Send Kavya Rao this design to approve: .*Full sleeves.*Send it\?$/);
    expect((db.prepare('SELECT COUNT(*) n FROM design_locks').get() as any).n).toBe(before);
  });
  it('the yes saves the fingerprint and a public link; the customer approves once', async () => {
    clearDraft(O);
    run('design_lock', { design: 'V gala, bina baju, peeche keyhole', customer: 'Kavya' });
    const p = run('design_lock_send', {});
    const out = executeProposal(p.results[0].proposal.id, O) as any;
    const res = out.result || out;
    const row = db.prepare('SELECT * FROM design_locks ORDER BY id DESC LIMIT 1').get() as any;
    expect(row.status).toBe('sent');
    expect(row.spec_hash).toBe(crypto.createHash('sha256').update(designCanonical(JSON.parse(row.spec_json))).digest('hex'));
    expect(JSON.stringify(res)).toContain(`https://shop.example.test/d/${row.token}`);
    expect(JSON.stringify(res)).toContain('wa.me/919876543210');
    // through the tunnel only the customer's page and its two APIs open
    expect(shareAllowed('GET', `/d/${row.token}`)).toBe(true);
    expect(shareAllowed('GET', `/api/design-link/${row.token}`)).toBe(true);
    expect(shareAllowed('POST', `/api/design-link/${row.token}/decision`)).toBe(true);
    expect(shareAllowed('GET', '/api/design-locks')).toBe(false);
    const view = await req('GET', `/api/design-link/${row.token}`, undefined, 'quiet-river-9.trycloudflare.com');
    expect(view.status).toBe(200);
    expect(view.body).toMatchObject({ shop_name: 'Meena Tailors', customer_name: 'Kavya Rao', status: 'sent', lang: 'kn', spec: { neckFront: 'v', sleeve: 'sleeveless', neckBack: 'keyhole' } });
    const ok = await req('POST', `/api/design-link/${row.token}/decision`, { decision: 'approve' }, 'quiet-river-9.trycloudflare.com');
    expect(ok.body).toMatchObject({ status: 'approved' });
    expect(ok.body.approval_hash).toBe(crypto.createHash('sha256').update(`${row.spec_hash}|approved|${ok.body.decided_at}`).digest('hex'));
    const again = await req('POST', `/api/design-link/${row.token}/decision`, { decision: 'change', note: 'x' });
    expect(again.status).toBe(409);
    expect((await req('GET', `/api/design-locks/${row.id}/status`)).body).toMatchObject({ status: 'approved' });
    const list = (await req('GET', '/api/design-locks')).body;
    expect(list.items[0]).toMatchObject({ id: row.id, status: 'approved', customer_name: 'Kavya Rao' });
  });
  it('a change request carries the customer\'s note; unknown tokens 404; no draft means say the design first', async () => {
    clearDraft(O);
    run('design_lock', { design: 'square neck', customer: 'Kavya' });
    executeProposal(run('design_lock_send', {}).results[0].proposal.id, O);
    const row = db.prepare('SELECT * FROM design_locks ORDER BY id DESC LIMIT 1').get() as any;
    const ch = await req('POST', `/api/design-link/${row.token}/decision`, { decision: 'change', note: 'Thoda gehra gala chahiye' });
    expect(ch.body).toMatchObject({ status: 'changes', customer_note: 'Thoda gehra gala chahiye' });
    expect((await req('GET', '/api/design-link/nosuchtoken123')).status).toBe(404);
    clearDraft(O);
    const none = run('design_lock_send', {});
    expect(none.results[0]).toMatchObject({ success: false, error: 'DESIGN_NO_DRAFT' });
    expect(run('design_lock_send', {}, '', 'hi').overall_reply).toMatch(/^Pehle design boliye/);
  });
});

describe('Picture Bill, change and access modes through Command', () => {
  it('picture bill: the open order, with the customer\'s language', async () => {
    const r = run('picture_bill', {}, '', 'en', { selectedCommitmentId: cid });
    expect(r.results[0].result_data).toMatchObject({ client_action: 'picture_bill_show', commitment_id: cid, customer_lang: 'kn' });
    expect(r.overall_reply).toBe('Picture bill for Kavya Rao: total ₹2000, paid ₹500, ₹1500 still to pay. Tap "Listen" to play it in their language.');
    const api = (await req('GET', `/api/picture-bill?commitment_id=${cid}`)).body;
    expect(api.bill).toMatchObject({ total: 2000, paid: 500, balance: 1500, items: [{ picture: 'blouse', count: 2 }], shop: 'Meena Tailors' });
    expect(run('picture_bill', { customer: 'Nobody Here' }).results[0].result_data.problem).toBe('no_customer');
  });
  it('change by code; access modes on and off; Smart Cut figures match the shared plan', () => {
    expect(run('change_calc', { price: 365, paid: 500 }).overall_reply).toBe('Give back ₹135: 1 × ₹100 note, 1 × ₹20 note, 1 × ₹10 note, 1 × ₹5 coin.');
    expect(run('change_calc', {}, 'customer ne 500 diye, bill 365', 'hi').overall_reply).toContain('₹135 wapas dijiye');
    expect(run('access_mode', { mode: 'deaf', on: true }).results[0].result_data).toEqual({ client_action: 'access_mode', mode: 'deaf', on: true });
    expect(run('access_mode', { mode: 'blindfold', on: false }, '', 'hi').overall_reply).toBe('Blindfold Mode band hai.');
    expect(run('access_mode', { mode: 'menu' }).results[0].result_data.mode).toBe('menu');
    const said = 'blouse, chhati 34, kamar 30, kandha 14, lambai 15, baju 6, 44 inch kapda, rate 220';
    const sc = run('smart_cut', { garment: 'blouse', bust: 34 }, said);
    const plan = smartCutPlan({ ...parseCutWords(said), garment: 'blouse', measures: { ...parseCutWords(said).measures, bust: 34 } } as any);
    expect(sc.results[0].result_data).toMatchObject({ client_action: 'smart_cut_open', buy_cm: plan.layout.buyCm, cost: plan.costRupees });
    expect(sc.overall_reply).toContain(`buy ${(plan.layout.buyCm / 100).toFixed(2)} m of 44-inch cloth`);
  });
  it('typed commands by name are answered by code (no model) in every brain mode', async () => {
    // a waiting save would take the confirm gate first; clear the ones earlier tests left
    for (const r of db.prepare("SELECT id FROM proposals WHERE owner_id = 1 AND status = 'pending'").all() as Array<{ id: number }>) await req('POST', `/api/proposals/${r.id}/reject`, {});
    const t = async (text: string) => (await req('POST', '/api/brain/plan', { text, owner_id: 1, context: { language: 'en' } })).body;
    expect((await t('blindfold mode chalu karo')).execution.results[0].result_data).toMatchObject({ client_action: 'access_mode', mode: 'blindfold', on: true });
    expect((await t('smart cut kholo')).execution.results[0].result_data.client_action).toBe('smart_cut_open');
    expect((await t('picture bill dikhao')).execution.results[0].result_data.client_action).toBe('picture_bill_show');
    expect((await t('access kholo')).execution.results[0].result_data).toMatchObject({ mode: 'menu' });
    const nt = await t('yeh kaunsa note hai');
    expect(nt.execution.results[0].result_data.client_action).toBe('note_scan');
    const dl = await t('design lock karo, boat neck, puff sleeves');
    expect(dl.telemetry.provider).toBe('fast_path');
    expect(dl.execution.results[0].result_data.spec).toMatchObject({ neckFront: 'boat', sleeveStyle: 'puff' });
    // one sentence that also says "send it": drawn, then only PROPOSED; nothing is saved before the yes
    const before = (db.prepare('SELECT COUNT(*) AS n FROM design_locks').get() as { n: number }).n;
    const ds = await t('Design lock deep U back, Kavya ke liye, bhej do');
    expect(ds.plan.steps.map((x: any) => x.tool)).toEqual(['design_lock', 'design_lock_send']);
    expect(ds.execution.results[1].proposal?.kind ?? ds.execution.results[1].result_data?.proposal?.kind).toBe('design.send');
    expect((db.prepare('SELECT COUNT(*) AS n FROM design_locks').get() as { n: number }).n).toBe(before);
    const p = db.prepare("SELECT kind, payload_json FROM proposals WHERE owner_id = 1 AND status = 'pending' ORDER BY id DESC LIMIT 1").get() as { kind: string; payload_json: string };
    expect(p.kind).toBe('design.send');
    expect(JSON.parse(p.payload_json)).toMatchObject({ customer_name: 'Kavya Rao', spec: { neckBack: 'deep_u', neckFront: 'boat', sleeveStyle: 'puff' } });
    for (const r of db.prepare("SELECT id FROM proposals WHERE owner_id = 1 AND status = 'pending'").all() as Array<{ id: number }>) await req('POST', `/api/proposals/${r.id}/reject`, {});
  });
});

describe('Blindfold note reader', () => {
  it('only real denominations count; unsure or ₹2000 says so; no key is a clear error', async () => {
    const reply = (d: object) => (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(d) }] } }] }), { status: 200, headers: { 'content-type': 'application/json' } })) as any;
    const prev = process.env.GEMINI_API_KEY; process.env.GEMINI_API_KEY = 'test-key-not-real';
    try {
      expect((await readNote(Buffer.from('x'), 'image/jpeg', reply({ denomination: 500, sure: true }))) ).toMatchObject({ ok: true, data: { denomination: 500, sure: true, line_en: '₹500 note.' } });
      expect((await readNote(Buffer.from('x'), 'image/jpeg', reply({ denomination: 300, sure: true })))).toMatchObject({ ok: true, data: { denomination: null, sure: false } });
      expect((await readNote(Buffer.from('x'), 'image/jpeg', reply({ denomination: 2000, sure: true }))).ok && true).toBe(true);
      expect(noteLines(2000, true).line_en).toMatch(/withdrawn/);
      expect(noteLines(100, false).line_hi).toMatch(/pakka nahi/);
    } finally { if (prev === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prev; }
    delete process.env.GEMINI_API_KEY;
    const r = await req('POST', '/api/access/note', { image_b64: Buffer.from('fake').toString('base64'), mime: 'image/jpeg' });
    expect(r.status).toBe(503);
    expect(r.body.error).toBe('NOTE_NO_KEY');
    expect((await req('POST', '/api/access/note', { image_b64: 'aGk=', mime: 'text/plain' })).status).toBe(415);
  });
});
