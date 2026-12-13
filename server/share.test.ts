// `npm run share`: the tunnel guard (only /c/ and /w/ links and their token APIs through the tunnel), the share address
// set at runtime, the "show the QR" command (read-only, public address only) and the owner-side confirm status.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import { db, initDb } from './db.js';
import { apiRouter } from './routes/api.js';
import { workersRouter } from './routes/workers.js';
import { shareGuard, clearShareHosts, shareAllowed } from './shareGuard.js';
import { executePlan } from './brain/executor.js';

const O = 81;
let server: http.Server; let port = 0; let token = ''; let cid = 0;
const nowIso = new Date().toISOString();
function req(method: string, path: string, host: string, body?: object): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const r = http.request({ host: '127.0.0.1', port, path, method, headers: { host, ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let s = ''; res.on('data', (c) => (s += c)); res.on('end', () => { let j: any = s; try { j = JSON.parse(s); } catch { /* html or text */ } resolve({ status: res.statusCode || 0, body: j }); });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const TUNNEL = 'quiet-river-1234.trycloudflare.com';

beforeAll(() => {
  initDb();
  db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Share Test Shop', ?)").run(O, nowIso);
  cid = Number(db.prepare(`INSERT INTO commitments (owner_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at)
    VALUES (?, 'Asha', 'Blouse', 900, 100, 800, '2026-12-20', 'private_note', 1, ?, ?)`).run(O, nowIso, nowIso).lastInsertRowid);
  token = `sharetest${Date.now().toString(16)}`;
  db.prepare("INSERT INTO guest_tokens (token, scope_type, scope_id, created_at) VALUES (?, 'commitment', ?, ?)").run(token, cid, nowIso);
  const app = express();
  app.use(shareGuard); app.use(express.json()); app.use('/api', apiRouter); app.use('/api', workersRouter);
  app.get('/c/:token', (_q, s) => s.send('<html>customer page</html>'));
  app.get('/w/:token', (_q, s) => s.send('<html>worker page</html>'));
  app.get('/assets/:f', (_q, s) => s.send('asset'));
  app.get('*', (_q, s) => s.send('<html>owner app</html>'));
  server = app.listen(0); port = (server.address() as AddressInfo).port;
});
afterAll(() => { server?.close(); clearShareHosts(); delete process.env.PUBLIC_BASE_URL; });

describe('share tunnel guard', () => {
  it('through the tunnel: only the /c/ and /w/ pages, their token APIs and static files', async () => {
    for (const [m, p] of [['GET', '/'], ['GET', '/records'], ['GET', '/api/commitments'], ['POST', '/api/config'], ['GET', '/api/records/summary'], ['POST', '/api/demo-reset'], ['GET', '/api/updates'], ['GET', `/api/link-status/${token}`], ['GET', '/api/workers'], ['DELETE', `/api/guest/${token}`], ['GET', '/c/'], ['GET', '/c/short'], ['GET', '/index.html']] as const) {
      const r = await req(m, p, TUNNEL, m === 'POST' ? {} : undefined);
      expect(r.status, `${m} ${p}`).toBe(403);
      expect(r.body.error).toBe('SHARE_BLOCKED');
    }
    expect((await req('GET', `/c/${token}`, TUNNEL)).body).toContain('customer page');
    expect((await req('GET', '/w/abcdefgh12345678', TUNNEL)).body).toContain('worker page');
    expect((await req('GET', '/assets/index-abc.js', TUNNEL)).status).toBe(200);
    expect((await req('GET', `/api/guest/${token}`, TUNNEL)).status).not.toBe(403);
    expect((await req('GET', `/api/guest/${token}/summary`, TUNNEL)).status).not.toBe(403);
    expect((await req('GET', '/api/worker-link/abcdefgh12345678', TUNNEL)).status).not.toBe(403);
  });
  it('the config cannot be changed through the tunnel; local use is unchanged', async () => {
    expect((await req('POST', '/api/config', TUNNEL, { public_base_url: 'https://evil.example' })).status).toBe(403);
    expect(process.env.PUBLIC_BASE_URL || '').not.toContain('evil');
    expect((await req('GET', '/api/commitments?owner_id=81', `127.0.0.1:${port}`)).status).toBe(200);
    expect((await req('GET', '/', 'localhost:4501')).body).toContain('owner app');
  });
  it('npm run share registers the address at runtime: links use it, and it is guarded too (Wi-Fi fallback)', async () => {
    const r = await req('POST', '/api/config', 'localhost', { share_url: 'http://192.168.1.50:4000' });
    expect(r.status).toBe(200); expect(r.body.public_base_url).toBe('http://192.168.1.50:4000');
    expect((await req('GET', '/api/commitments', '192.168.1.50:4000')).status).toBe(403);
    expect((await req('GET', `/c/${token}`, '192.168.1.50:4000')).status).toBe(200);
    expect((await req('GET', '/api/commitments?owner_id=81', 'localhost')).status).toBe(200);
  });
  it('allow-list rules', () => {
    expect(shareAllowed('POST', `/api/guest/${token}/respond`)).toBe(true);
    expect(shareAllowed('GET', `/api/guest/${token}/respond`)).toBe(false);
    expect(shareAllowed('GET', '/api/guest/../commitments')).toBe(false);
    expect(shareAllowed('GET', '/assets/../../server/.env')).toBe(false);
  });
});

describe('scan-to-confirm QR', () => {
  const qr = (said: string, ctx: object = {}) => (executePlan({ steps: [{ tool: 'show_qr', args: {} }], language: 'en' } as any, said, O, ctx as any) as any).results[0];
  it('needs a public address; never shows a localhost link', () => {
    process.env.PUBLIC_BASE_URL = 'http://localhost:4000';
    process.env.ZUBAAN_LAN_LINKS = '0'; // no Wi-Fi address either
    const r = qr('show the QR');
    delete process.env.ZUBAAN_LAN_LINKS;
    expect(r.result_data).toMatchObject({ client_action: 'qr_show', link: null, problem: 'no_public_url' });
    expect(r.spoken_reply).toContain('npm run share');
  });
  it('shows the latest customer link with the public address, and makes no new token', () => {
    process.env.PUBLIC_BASE_URL = 'https://quiet-river-1234.trycloudflare.com';
    const before = (db.prepare('SELECT COUNT(*) n FROM guest_tokens').get() as { n: number }).n;
    const r = qr('show the QR', { selectedCommitmentId: cid });
    expect(r.result_data.link).toBe(`https://quiet-river-1234.trycloudflare.com/c/${token}`);
    expect(r.spoken_reply).toBe('Here is the QR. Ask the customer to scan it and say yes on their phone.');
    expect((db.prepare('SELECT COUNT(*) n FROM guest_tokens').get() as { n: number }).n).toBe(before);
  });
  it('"QR dikhao" is answered at once by code (no model), in the app language (Hindi here)', async () => {
    const r = await req('POST', '/api/brain/plan', 'localhost', { text: 'QR dikhao', owner_id: O, mode: 'classic', context: { selected_commitment_id: cid, language: 'hi-IN' } });
    expect(r.body.telemetry.provider).toBe('fast_path');
    expect(r.body.execution.results[0].result_data.client_action).toBe('qr_show');
    expect(r.body.execution.results[0].spoken_reply).toMatch(/^Yeh raha QR/);
  });
  it('the owner card flips when the customer confirms on their phone', async () => {
    expect((await req('GET', `/api/link-status/${token}?owner_id=${O}`, 'localhost')).body).toMatchObject({ confirmed: false, status: 'private_note' });
    db.prepare("UPDATE commitments SET status = 'acknowledged' WHERE id = ?").run(cid); // what the customer's "haan" does in the existing guest flow
    expect((await req('GET', `/api/link-status/${token}?owner_id=${O}`, 'localhost')).body).toMatchObject({ confirmed: true, customer_name: 'Asha' });
    expect((await req('GET', `/api/link-status/${token}?owner_id=1`, 'localhost')).status).toBe(404); // another owner's link
  });
});
