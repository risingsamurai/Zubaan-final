// Do Zubaan, Ek Sauda (counter interpreter): the /api/interpret/* routes against a MOCK Gemini REST server
// (GEMINI_API_BASE on a local port; a dummy key set inside this file only). Written against HANDOFF.md
// "FEATURE 1 CONTRACT". Code decides who spoke, the number check, the deal terms, the totals, the customer's
// read-back (templates) and the customer's yes. Nothing reaches commitments before the owner's yes; no audio is kept.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import fs from 'fs';
import path from 'path';
import http from 'http';
import type { AddressInfo } from 'net';
import { db, initDb } from './db.js';
import { executeProposal } from './routes/api.js';
import { seedData } from './seed.js';
import { resetModelStats } from './providers/modelRouter.js';
import { CUSTOMER_LINES, customerReadback, interpOwnerLine, checkInterpNumbers } from '@zubaan/shared';

const OWNER = 1; // the routes take owner_id from the body/query (default 1, like routes/deal.ts)

// ── mock Gemini: replies keyed by the <said> text; a list is played in order (the last one repeats) ──
type TR = { lang: string; translation: string };
const TABLE: Record<string, TR | TR[]> = {
  // hi → ta, numbers kept
  'दो कुर्ता 1500 रुपये में बनेगा': { lang: 'hi', translation: '2 குர்தா 1500 ரூபாய்க்கு செய்யப்படும்' },
  // a model that changes 1500 → 1600 every time
  'एक शर्ट 1500 रुपये की है': { lang: 'hi', translation: 'ஒரு சட்டை 1600 ரூபாய்' },
  // a model that writes Tamil in Latin letters every time (real-key run, 12 Dec)
  'दो कुर्ते 1500 रुपये, 18 तारीख तक तैयार': { lang: 'hi', translation: '2 Kurthakkal 1500 Rupakkal, 18 thethi kku thayar' },
  // wrong on the first try, right on the retry
  'ब्लाउज़ 900 रुपये में': [{ lang: 'hi', translation: 'பிளவுஸ் 990 ரூபாய்' }, { lang: 'hi', translation: 'பிளவுஸ் 900 ரூபாய்' }],
  // the customer, in Tamil (and language detection when customer_lang is null)
  'எனக்கு 2 குர்தா வேண்டும், 500 அட்வான்ஸ் தருகிறேன்': { lang: 'ta', translation: 'मुझे 2 कुर्ते चाहिए, 500 एडवांस दूंगा' },
};
let mock: http.Server;
let mockCalls = 0;
const seen: Record<string, number> = {};
function replyFor(body: string): TR | null {
  const keys = Object.keys(TABLE).filter((k) => body.includes(k)).sort((a, b) => b.length - a.length);
  if (!keys.length) return null;
  const k = keys[0];
  const v = TABLE[k];
  const n = seen[k] = (seen[k] || 0) + 1;
  return Array.isArray(v) ? v[Math.min(n, v.length) - 1] : v;
}

let base = '';
let server: http.Server;
let mod: Record<string, any> = {};
const saved = { key: process.env.GEMINI_API_KEY, base: process.env.GEMINI_API_BASE, lite: process.env.GEMINI_LITE_MODEL };

const post = async (p: string, body: unknown) => {
  const r = await fetch(`${base}/api${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let j: any = null; try { j = await r.json(); } catch { /* */ }
  return { status: r.status, body: j };
};
const get = async (p: string) => { const r = await fetch(`${base}/api${p}`); return { status: r.status, body: await r.json().catch(() => null) }; };
const count = (sql: string, ...a: unknown[]) => Number((db.prepare(sql).get(...a) as any)?.n ?? 0);
const audioDir = () => process.env.AUDIO_DIR || path.join(process.env.ZUBAAN_DATA_DIR || '', 'audio');
const listFiles = (dir: string): string[] => {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]));
};

// the haggle, in the OWNER language (the owner's own words, or the translation of the customer's)
const TURNS = [
  { speaker: 'customer', text: 'mujhe do kurta silwana hai' },
  { speaker: 'owner', text: 'ek kurta ka 750 rupaye lagega' },
  { speaker: 'customer', text: 'theek hai, 500 advance deta hoon' },
  { speaker: 'owner', text: '20 tareekh ko de dunga' },
  { speaker: 'owner', text: 'pakka' },
];
const NAME = 'Kaveri Ekasauda'; // unique in the shared test DB

/** a ready deal (name filled through /answer) */
async function readyDeal() {
  const d = await post('/interpret/deal', { turns: TURNS, owner_lang: 'hi', customer_lang: 'ta', owner_id: OWNER });
  const a = await post('/interpret/answer', { deal: d.body?.deal, field: 'customer', text: `Mera naam ${NAME} hai`, owner_lang: 'hi', customer_lang: 'ta', owner_id: OWNER });
  return a.body?.deal;
}
async function propose() {
  const deal = await readyDeal();
  return post('/interpret/propose', { deal, owner_lang: 'hi', customer_lang: 'ta', owner_id: OWNER });
}

beforeAll(async () => {
  initDb();
  seedData(); // the shared test DB gets the normal seed (owner 1 included), like integration.test.ts
  mock = http.createServer((rq, rs) => {
    let body = '';
    rq.on('data', (c) => { body += c; });
    rq.on('end', () => {
      mockCalls++;
      // JSON-escaped non-ASCII would hide the keys: match on the decoded prompt text
      let text = body;
      try { const j = JSON.parse(body); text = [j?.systemInstruction?.parts?.map((p: any) => p.text).join('\n'), ...(j?.contents || []).flatMap((c: any) => (c.parts || []).map((p: any) => p.text || ''))].join('\n'); } catch { /* raw */ }
      const r = replyFor(text);
      if (!r) { rs.writeHead(500, { 'Content-Type': 'application/json' }); rs.end(JSON.stringify({ error: { code: 500, message: 'no mock reply for this text' } })); return; }
      rs.writeHead(200, { 'Content-Type': 'application/json' });
      rs.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(r) }] } }] }));
    });
  });
  await new Promise<void>((ok) => mock.listen(0, '127.0.0.1', ok));
  process.env.GEMINI_API_BASE = `http://127.0.0.1:${(mock.address() as AddressInfo).port}/v1beta`;
  delete process.env.GEMINI_LITE_MODEL;

  mod = await import('./routes/interpreter.js');
  const router = mod.interpreterRouter || mod.default || Object.values(mod).find((v: any) => typeof v === 'function' && Array.isArray(v.stack));
  if (!router) throw new Error('server/routes/interpreter.ts exports no express Router');
  const app = express(); app.use(express.json({ limit: '2mb' })); app.use('/api', router);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server?.close(); mock?.close();
  for (const [k, v] of [['GEMINI_API_KEY', saved.key], ['GEMINI_API_BASE', saved.base], ['GEMINI_LITE_MODEL', saved.lite]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  resetModelStats();
});
beforeEach(() => {
  resetModelStats();
  mockCalls = 0;
  for (const k of Object.keys(seen)) delete seen[k];
  process.env.GEMINI_API_KEY = 'test-key-not-real';
});

describe('POST /api/interpret/turn', () => {
  it('hi → ta with the numbers kept → 200, speaker owner, check.ok', async () => {
    const said = 'दो कुर्ता 1500 रुपये में बनेगा';
    const r = await post('/interpret/turn', { text: said, owner_lang: 'hi', customer_lang: 'ta', tapped: null });
    expect(r.status).toBe(200);
    expect(r.body.speaker).toBe('owner');
    expect(r.body.from).toBe('hi');
    expect(r.body.to).toBe('ta');
    expect(r.body.translation).toBe(TABLE[said] && (TABLE[said] as TR).translation);
    expect(r.body.check).toMatchObject({ ok: true, missing: [], extra: [] });
    expect(r.body.check.source).toEqual(expect.arrayContaining([1500]));
    expect(typeof r.body.model).toBe('string');
    expect(typeof r.body.ms).toBe('number');
    expect(r.body.detected_customer_lang).toBeUndefined();
    expect(mockCalls).toBe(1);
  });

  it('a Tamil customer turn → speaker customer, translated into Hindi with the numbers', async () => {
    const r = await post('/interpret/turn', { text: 'எனக்கு 2 குர்தா வேண்டும், 500 அட்வான்ஸ் தருகிறேன்', owner_lang: 'hi', customer_lang: 'ta' });
    expect(r.status).toBe(200);
    expect(r.body.speaker).toBe('customer');
    expect(r.body).toMatchObject({ from: 'ta', to: 'hi' });
    expect(r.body.translation).toMatch(/500/);
    expect(r.body.check.ok).toBe(true);
  });

  it('customer language not known yet → the model detects it; code returns detected_customer_lang', async () => {
    const r = await post('/interpret/turn', { text: 'எனக்கு 2 குர்தா வேண்டும், 500 அட்வான்ஸ் தருகிறேன்', owner_lang: 'hi', customer_lang: null });
    expect(r.status).toBe(200);
    expect(r.body.speaker).toBe('customer');
    expect(r.body.detected_customer_lang).toBe('ta');
  });

  it('a translation in the wrong script (Tamil in Latin letters) is never shown: 422 INTERPRET_WRONG_SCRIPT', async () => {
    const r = await post('/interpret/turn', { text: 'दो कुर्ते 1500 रुपये, 18 तारीख तक तैयार', owner_lang: 'hi', customer_lang: 'ta' });
    expect(r.status).toBe(422);
    expect(r.body.error).toBe('INTERPRET_WRONG_SCRIPT');
    expect(r.body.translation).toBeUndefined();
    expect(typeof r.body.message).toBe('string');
  });
  it('a translation that changes 1500 to 1600 on both tries → 422 INTERPRET_NUMBER_MISMATCH, with the check', async () => {
    const r = await post('/interpret/turn', { text: 'एक शर्ट 1500 रुपये की है', owner_lang: 'hi', customer_lang: 'ta' });
    expect(r.status).toBe(422);
    expect(r.body.error).toBe('INTERPRET_NUMBER_MISMATCH');
    expect(typeof r.body.message).toBe('string');
    expect(typeof r.body.next_step).toBe('string');
    expect(r.body.check.ok).toBe(false);
    expect(r.body.check.missing).toContain(1500);
    expect(r.body.check.extra).toContain(1600);
    expect(mockCalls).toBeGreaterThanOrEqual(2); // it was retried once
  });

  it('wrong on the first try, right on the retry → 200 with the right number', async () => {
    const r = await post('/interpret/turn', { text: 'ब्लाउज़ 900 रुपये में', owner_lang: 'hi', customer_lang: 'ta' });
    expect(r.status).toBe(200);
    expect(r.body.translation).toContain('900');
    expect(r.body.translation).not.toContain('990');
    expect(r.body.check.ok).toBe(true);
    expect(mockCalls).toBe(2);
  });

  it('same language on both sides, no tap → speaker unclear, no model call', async () => {
    const r = await post('/interpret/turn', { text: 'two shirts for 800', owner_lang: 'en', customer_lang: 'en', tapped: null });
    expect(r.status).toBe(200);
    expect(r.body.speaker).toBe('unclear');
    expect(mockCalls).toBe(0);
  });

  it('same language with a tap → that speaker, the words unchanged, no model call', async () => {
    const r = await post('/interpret/turn', { text: 'two shirts for 800', owner_lang: 'en', customer_lang: 'en', tapped: 'customer' });
    expect(r.status).toBe(200);
    expect(r.body.speaker).toBe('customer');
    expect(r.body.translation).toBe('two shirts for 800');
    expect(mockCalls).toBe(0);
  });

  it('no key → 503 INTERPRET_NO_MODEL; never a made-up translation', async () => {
    delete process.env.GEMINI_API_KEY;
    const r = await post('/interpret/turn', { text: 'दो कुर्ता 1500 रुपये में बनेगा', owner_lang: 'hi', customer_lang: 'ta' });
    expect(r.status).toBe(503);
    expect(r.body.error).toBe('INTERPRET_NO_MODEL');
    expect(r.body.translation ?? '').toBe('');
    expect(typeof r.body.next_step).toBe('string');
    expect(mockCalls).toBe(0);
  });

  it('every model fails upstream → 503 INTERPRET_NO_MODEL', async () => {
    const r = await post('/interpret/turn', { text: 'kuch aisa jo mock nahi jaanta 42', owner_lang: 'hi', customer_lang: 'ta' });
    expect(r.status).toBe(503);
    expect(r.body.error).toBe('INTERPRET_NO_MODEL');
  });
});

describe('POST /api/interpret/deal and /answer', () => {
  it('the haggle without a name → a question to the CUSTOMER, in Tamil; the owner gets the Hindi line', async () => {
    const r = await post('/interpret/deal', { turns: TURNS, owner_lang: 'hi', customer_lang: 'ta', owner_id: OWNER });
    expect(r.status).toBe(200);
    expect(r.body.ready).toBe(false);
    expect(r.body.question).toMatchObject({ field: 'customer', party: 'customer' });
    expect(r.body.question.text_customer).toBe(CUSTOMER_LINES.ta.name);
    expect(r.body.question.text_owner).toMatch(/naam/i);
    // the terms are code-computed: 2 × 750, advance 500
    expect(r.body.deal.total).toBe(1500);
    expect(r.body.deal.balance).toBe(1000);
  });

  it('a question for the owner has text_customer null', async () => {
    const r = await post('/interpret/deal', { turns: [{ speaker: 'customer', text: 'mera naam Ramya hai, do blouse' }, { speaker: 'owner', text: 'pakka' }], owner_lang: 'hi', customer_lang: 'ta', owner_id: OWNER });
    expect(r.status).toBe(200);
    expect(r.body.ready).toBe(false);
    expect(r.body.question.party).toBe('owner');
    expect(r.body.question.text_customer).toBeNull();
  });

  it('/answer fills the name → ready, no question', async () => {
    const d = await post('/interpret/deal', { turns: TURNS, owner_lang: 'hi', customer_lang: 'ta', owner_id: OWNER });
    const a = await post('/interpret/answer', { deal: d.body.deal, field: 'customer', text: `Mera naam ${NAME} hai`, owner_lang: 'hi', customer_lang: 'ta', owner_id: OWNER });
    expect(a.status).toBe(200);
    expect(a.body.ready).toBe(true);
    expect(a.body.question).toBeNull();
    expect(a.body.deal.customer.value.name).toBe(NAME);
  });

  it('/answer that does not fit → 422 INTERPRET_ANSWER_NOT_FIT with the question', async () => {
    const d = await post('/interpret/deal', { turns: TURNS, owner_lang: 'hi', customer_lang: 'ta', owner_id: OWNER });
    const a = await post('/interpret/answer', { deal: d.body.deal, field: 'price', text: 'pata nahi', owner_lang: 'hi', customer_lang: 'ta', owner_id: OWNER });
    expect(a.status).toBe(422);
    expect(a.body.error).toBe('INTERPRET_ANSWER_NOT_FIT');
    expect(a.body.question).toBeTruthy();
  });
});

describe('POST /api/interpret/propose and /customer-reply', () => {
  it('/propose → a pending order.new proposal + a counter_deals row; the customer read-back has the code-computed total', async () => {
    const commitmentsBefore = count('SELECT COUNT(*) AS n FROM commitments');
    const r = await propose();
    expect(r.status).toBe(200);
    const { id, proposal, owner_readback, customer_readback, payload } = r.body;
    expect(payload).toMatchObject({ customer_name: NAME, item: '2 kurta', total_amount: 1500, advance_paid: 500, balance: 1000 });
    expect(payload.delivery_date).toMatch(/^\d{4}-\d{2}-20$/);
    expect(proposal.kind).toBe('order.new');
    const prow = db.prepare('SELECT status, kind FROM proposals WHERE id = ?').get(proposal.id) as any;
    expect(prow).toEqual({ status: 'pending', kind: 'order.new' });
    const row = db.prepare('SELECT * FROM counter_deals WHERE id = ?').get(id) as any;
    expect(row).toMatchObject({ owner_id: OWNER, proposal_id: Number(proposal.id), owner_lang: 'hi', customer_lang: 'ta', customer_name: NAME, total_amount: 1500, status: 'proposed', customer_status: 'pending', commitment_id: null });
    expect(row.customer_readback).toBe(customer_readback);
    expect(row.owner_readback).toBe(owner_readback);
    // the customer's read-back is the code template, with the digits of the code total
    expect(customer_readback).toBe(customerReadback('ta', payload));
    expect(customer_readback.replace(/,/g, '')).toContain('1500');
    expect(customer_readback.replace(/,/g, '')).toContain('1000');
    expect(customer_readback).toContain(CUSTOMER_LINES.ta.total);
    expect(owner_readback.replace(/,/g, '')).toMatch(/1500/);
    // the same numbers on both sides
    expect(checkInterpNumbers(owner_readback, customer_readback).missing.filter((n: number) => [1500, 500, 1000].includes(n))).toEqual([]);
    // nothing in commitments before the owner's yes
    expect(count('SELECT COUNT(*) AS n FROM commitments')).toBe(commitmentsBefore);
  });

  it('/propose refuses a deal that is not ready', async () => {
    const d = await post('/interpret/deal', { turns: TURNS, owner_lang: 'hi', customer_lang: 'ta', owner_id: OWNER });
    const r = await post('/interpret/propose', { deal: d.body.deal, owner_lang: 'hi', customer_lang: 'ta', owner_id: OWNER });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(typeof r.body.error).toBe('string');
    expect(typeof r.body.next_step).toBe('string');
  });

  it('customer "aamaa" within the window → confirmed (text + time + language stored, no order yet)', async () => {
    const p = await propose();
    const commitmentsBefore = count('SELECT COUNT(*) AS n FROM commitments');
    const r = await post('/interpret/customer-reply', { id: p.body.id, text: 'aamaa', lang: 'ta', readback_ended_at: Date.now() - 2000 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ result: 'yes', customer_status: 'confirmed' });
    expect(r.body.line_customer).toBe(CUSTOMER_LINES.ta.confirmed);
    expect(r.body.line_owner).toBe(interpOwnerLine('hi', 'customerConfirmed'));
    const row = db.prepare('SELECT customer_status, customer_text, customer_at, status FROM counter_deals WHERE id = ?').get(p.body.id) as any;
    expect(row.customer_status).toBe('confirmed');
    expect(row.customer_text).toBe('aamaa');
    expect(row.customer_at).toBeTruthy();
    expect(row.status).toBe('proposed');
    // the customer's yes is NOT the owner's yes: still no order, the proposal still pending
    expect(count('SELECT COUNT(*) AS n FROM commitments')).toBe(commitmentsBefore);
    expect((db.prepare('SELECT status FROM proposals WHERE id = ?').get(p.body.proposal.id) as any).status).toBe('pending');
  });

  it('customer "aamaa" outside the 30 s window → late, still pending', async () => {
    const p = await propose();
    const r = await post('/interpret/customer-reply', { id: p.body.id, text: 'aamaa', lang: 'ta', readback_ended_at: Date.now() - 31_000 });
    expect(r.status).toBe(200);
    expect(r.body.result).toBe('late');
    expect(r.body.customer_status).toBe('pending');
    expect((db.prepare('SELECT customer_status FROM counter_deals WHERE id = ?').get(p.body.id) as any).customer_status).toBe('pending');
  });

  it('customer "illai" → declined', async () => {
    const p = await propose();
    const r = await post('/interpret/customer-reply', { id: p.body.id, text: 'illai', lang: 'ta', readback_ended_at: Date.now() - 1000 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ result: 'no', customer_status: 'declined' });
    expect(r.body.line_customer).toBe(CUSTOMER_LINES.ta.declined);
    expect(r.body.line_owner).toBe(interpOwnerLine('hi', 'customerDeclined'));
    expect((db.prepare('SELECT customer_status FROM counter_deals WHERE id = ?').get(p.body.id) as any).customer_status).toBe('declined');
  });

  it('an unclear reply → unclear, the customer is asked to repeat', async () => {
    const p = await propose();
    const r = await post('/interpret/customer-reply', { id: p.body.id, text: 'enna solreenga anna theriyala konjam', lang: 'ta', readback_ended_at: Date.now() - 1000 });
    expect(r.status).toBe(200);
    expect(r.body.result).toBe('unclear');
    expect(r.body.customer_status).toBe('pending');
    expect(r.body.line_customer).toBe(CUSTOMER_LINES.ta.repeat);
    expect(r.body.line_owner).toBe(interpOwnerLine('hi', 'waitCustomer'));
  });

  it('the owner\'s yes (the EXISTING confirm path) makes the order; the counter deal is then saved and linked', async () => {
    db.prepare("UPDATE customers SET preferred_lang = NULL WHERE owner_id = ? AND name = ?").run(OWNER, NAME);
    const p = await propose();
    await post('/interpret/customer-reply', { id: p.body.id, text: 'aamaa', lang: 'ta', readback_ended_at: Date.now() - 1000 });
    const before = count('SELECT COUNT(*) AS n FROM commitments');
    const res = executeProposal(Number(p.body.proposal.id), OWNER) as any; // emits the data change → reconcile
    expect(res?.commitment_id).toBeTruthy();
    expect(count('SELECT COUNT(*) AS n FROM commitments')).toBe(before + 1);
    for (const k of Object.keys(mod)) if (/^reconcile/i.test(k) && typeof mod[k] === 'function') mod[k]();
    let row: any = null;
    for (let i = 0; i < 20; i++) { row = db.prepare('SELECT status, commitment_id FROM counter_deals WHERE id = ?').get(p.body.id); if (row?.status === 'saved') break; await new Promise((r) => setTimeout(r, 50)); }
    expect(row).toEqual({ status: 'saved', commitment_id: res.commitment_id });
    const c = db.prepare('SELECT customer_name, total_amount, advance_paid, balance FROM commitments WHERE id = ?').get(res.commitment_id) as any;
    expect(c).toEqual({ customer_name: NAME, total_amount: 1500, advance_paid: 500, balance: 1000 });
    const cust = db.prepare('SELECT preferred_lang FROM customers WHERE owner_id = ? AND name = ? ORDER BY id DESC LIMIT 1').get(OWNER, NAME) as any;
    if (cust) expect(cust.preferred_lang).toBe('ta');
  });

  it('a rejected proposal → the counter deal is dropped, no order', async () => {
    const p = await propose();
    const before = count('SELECT COUNT(*) AS n FROM commitments');
    db.prepare("UPDATE proposals SET status = 'rejected', resolved_at = ? WHERE id = ?").run(new Date().toISOString(), p.body.proposal.id);
    for (const k of Object.keys(mod)) if (/^reconcile/i.test(k) && typeof mod[k] === 'function') mod[k]();
    await get('/interpret/recent'); // a read may also reconcile
    expect((db.prepare('SELECT status FROM counter_deals WHERE id = ?').get(p.body.id) as any).status).toBe('dropped');
    expect(count('SELECT COUNT(*) AS n FROM commitments')).toBe(before);
  });

  it('GET /api/interpret/recent lists the counter deals with counts', async () => {
    const r = await get(`/interpret/recent?owner_id=${OWNER}`);
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body.items)).toBe(true);
    expect(r.body.items.length).toBeGreaterThan(0);
    expect(Object.keys(r.body.items[0])).toEqual(expect.arrayContaining(['id', 'customer_name', 'customer_lang', 'status', 'customer_status', 'total_amount', 'commitment_id', 'created_at']));
    expect(r.body.counts).toMatchObject({ today: expect.any(Number), saved: expect.any(Number), customer_confirmed: expect.any(Number) });
    expect(r.body.counts.saved).toBeGreaterThanOrEqual(1);
  });
});

describe('privacy and the chain', () => {
  it('no audio files anywhere in the temp audio dir; counter_deals has no audio column', () => {
    const files = listFiles(audioDir()).filter((f) => /\.(webm|wav|ogg|mp3|m4a|pcm|opus)$/i.test(f));
    expect(files).toEqual([]);
    const cols = (db.prepare('PRAGMA table_info(counter_deals)').all() as any[]).map((c) => c.name);
    expect(cols.length).toBeGreaterThan(0);
    expect(cols.some((c) => /audio|clip|sha|hash/.test(c))).toBe(false);
  });

  it('the customer\'s in-person yes is not written to the hash chain (events only from the owner\'s yes)', async () => {
    const p = await propose();
    const ev = count('SELECT COUNT(*) AS n FROM events');
    await post('/interpret/customer-reply', { id: p.body.id, text: 'aamaa', lang: 'ta', readback_ended_at: Date.now() - 1000 });
    expect(count('SELECT COUNT(*) AS n FROM events')).toBe(ev);
  });
});

describe('known issue (shared/interpreter.ts checkInterpNumbers)', () => {
  // The prompt asks the model to write every number in digits. A Tamil number WORD (ஒரு = one) is not seen as a
  // source number, so the digit "1" in a faithful Hindi translation counts as "extra" → a false mismatch (422).
  // Hindi/English number words ARE counted on the source side, so the check is one-sided. Flip to it() once fixed.
  it.fails('a Tamil number word written as a digit in the translation is not a mismatch', () => {
    expect(checkInterpNumbers('ஒரு குர்தாவுக்கு 700 ரூபாய் தருகிறேன்', '1 कुर्ते के 700 रुपये दूंगा').ok).toBe(true);
  });
});
