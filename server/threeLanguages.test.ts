// Part 10 demo moment, offline: the app in Hindi, the owner speaking Kannada, the customer page in English.
// Each side keeps its own language; amounts and dates come from code on every side.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'net';
import { db, initDb, getOwnerSetting, setOwnerSetting } from './db.js';
import { apiRouter } from './routes/api.js';
import { createProposal } from './assistant.js';
import { parseLanguageSwitch } from '@zubaan/shared';

const OWNER = 1;
const TOKEN = 'three-lang-test-token';
let server: any; let base = '';
let commId = 0;
const DEVA = /[ऀ-ॿ]/;
const KANNADA = /[ಀ-೿]/;

beforeAll(() => {
  initDb();
  const now = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Three language shop', ?)").run(OWNER, now);
  commId = Number(db.prepare("INSERT INTO commitments (owner_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at) VALUES (?, 'Lakshmi ji', 'Saree blouse', 1800, 800, 1000, '2026-12-16', 'confirmed', 1, ?, ?)")
    .run(OWNER, now, now).lastInsertRowid);
  db.prepare('INSERT INTO guest_tokens (token, scope_type, scope_id, created_at) VALUES (?, ?, ?, ?)').run(TOKEN, 'commitment', commId, now);
  setOwnerSetting('app_language', 'hi-IN', OWNER);
  const app = express(); app.use(express.json()); app.use('/api', apiRouter);
  server = app.listen(0); base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server?.close());

describe('Hindi app, Kannada speech, English customer page', () => {
  it('"main kannada mein bolunga" switches only the input language', () => {
    const s = parseLanguageSwitch('main kannada mein bolunga');
    expect(s?.input).toMatch(/^kn/);
    expect(s?.screen).toBeUndefined();
  });

  it('the owner hears the read-back in Hindi (one script, no Kannada letters), numbers from code', () => {
    const p = createProposal(OWNER, 'order.payment', { customer_name: 'Lakshmi ji', amount: 500 }, 'hi');
    expect(KANNADA.test(p.readback_text)).toBe(false);
    expect(/500/.test(p.readback_text)).toBe(true);
    const latin = /[A-Za-z]/.test(p.readback_text); const deva = DEVA.test(p.readback_text);
    expect(latin && deva).toBe(false);
    db.prepare("UPDATE proposals SET status = 'cancelled' WHERE id = ?").run(p.id);
  });

  it('the customer chooses English: the page is English only, the owner app stays Hindi', async () => {
    const r = await fetch(`${base}/api/guest/${TOKEN}/lang`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: 'en' }) });
    expect(r.status).toBe(200);
    const s = await (await fetch(`${base}/api/guest/${TOKEN}/summary?lang=en`)).json() as any;
    expect(s.lang).toBe('en');
    expect(s.text.startsWith('Lakshmi ji, Saree blouse, total ')).toBe(true);
    expect(s.text.endsWith('delivery 16 December 2026. Is this correct?')).toBe(true);
    expect(DEVA.test(s.text) || KANNADA.test(s.text)).toBe(false);
    expect(s.text).toContain('16 December 2026');
    expect(s.text.match(/\bji\b/g)?.length).toBe(1);
    expect(getOwnerSetting('app_language', OWNER)).toBe('hi-IN');
    const tok = db.prepare('SELECT preferred_lang FROM guest_tokens WHERE token = ?').get(TOKEN) as any;
    expect(tok.preferred_lang).toBe('en');
  });

  it('the same order on a Hindi customer page: Roman Hindi, one "ji", the same date from code', async () => {
    const s = await (await fetch(`${base}/api/guest/${TOKEN}/summary?lang=hi`)).json() as any;
    expect(s.text).toBe('Lakshmi ji, Saree blouse, kul ₹1,800, advance ₹800, baaki ₹1,000, delivery 16 December 2026. Kya yeh sahi hai?');
  });
});
