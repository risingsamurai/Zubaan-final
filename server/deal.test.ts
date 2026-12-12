// Baat Pakki — server: Gemini spans (mocked endpoint) vs transcript fallback, audio never stored,
// totals recomputed in code, the order made only by the EXISTING "haan" path, deal_trace_json attached
// afterwards (not hashed: the chain still verifies), and "nahi" leaves no order.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { db, initDb } from './db.js';
import { executeProposal } from './routes/api.js';
import { verifyChain, type StoredEvent } from './hashchain.js';
import { extractDeal, proposeDeal, reconcileDeals, dealTraceFor, DealError } from './deal.js';
import { extractDealSpans, sanitiseSpans, transcriptSpans, DEAL_PROMPT } from './brain/dealExtractor.js';
import { applyAnswer, nextQuestion } from '@zubaan/shared';

const OWNER = 21;
const REF = new Date('2026-12-10T06:00:00Z');
const AUDIO = Buffer.from('fake-webm-bytes').toString('base64');
const geminiReply = (spans: unknown) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ spans }) }] } }] }) });

describe('Baat Pakki — server', () => {
  const saved = { key: process.env.GEMINI_API_KEY, base: process.env.GEMINI_API_BASE };
  beforeAll(() => {
    initDb();
    db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Deal test shop', ?)").run(OWNER, REF.toISOString());
    for (const n of ['Ravi Kumar', 'Ravi Sharma']) db.prepare('INSERT INTO customers (owner_id, name, created_at) VALUES (?, ?, ?)').run(OWNER, n, REF.toISOString());
  });
  afterAll(() => {
    if (saved.key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = saved.key;
    if (saved.base === undefined) delete process.env.GEMINI_API_BASE; else process.env.GEMINI_API_BASE = saved.base;
  });

  it('no key: uses the browser transcript, says so, and makes no network call', async () => {
    delete process.env.GEMINI_API_KEY;
    const f = vi.fn();
    const r = await extractDeal(OWNER, { audio_b64: AUDIO, mime: 'audio/webm', transcript: ['naam Vikas likho do pant', '1200 sab milake', 'thik hai'], lang: 'hi' }, f as any, REF);
    expect(f).not.toHaveBeenCalled();
    expect(r.source).toBe('transcript');
    expect(r.notice?.code).toBe('DEAL_NO_KEY');
    expect(r.deal.spans.every((s) => s.speaker === 'unknown')).toBe(true);
    expect(r.deal.total).toBe(1200);
    expect(r.question).toBeNull();
  });

  it('with a key: audio goes inline to generateContent with the span schema; code decides the terms', async () => {
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    process.env.GEMINI_API_BASE = 'http://gemini.mock/v1beta';
    const f = vi.fn().mockResolvedValue(geminiReply([
      { speaker: 'customer', text: 'mera naam Suresh hai, do shirt silwani hain' },
      { speaker: 'owner', text: 'ek shirt ka 900 lagega' },
      { speaker: 'customer', text: '700 kar do' },
      { speaker: 'owner', text: '800 final' },
      // a model that tries to add numbers or a verdict: dropped by the schema
      { speaker: 'customer', text: 'theek hai, 500 advance deta hoon', total: 5000, decision: 'final' },
    ]));
    const r = await extractDeal(OWNER, { audio_b64: AUDIO, mime: 'audio/webm;codecs=opus', transcript: ['rough words'], lang: 'hi' }, f as any, REF);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0];
    expect(url).toMatch(/^http:\/\/gemini\.mock\/v1beta\/models\/[^/]+:generateContent$/);
    const body = JSON.parse(init.body);
    expect(body.contents[0].parts[0].inlineData).toEqual({ mimeType: 'audio/webm', data: AUDIO });
    expect(body.contents[0].parts[1].text).toBe('<hint>rough words</hint>');
    expect(body.generationConfig.responseSchema.properties.spans.items.required).toEqual(['speaker', 'text']);
    expect(body.systemInstruction.parts[0].text).toBe(DEAL_PROMPT);
    expect(init.headers['x-goog-api-key']).toBe('test-key-not-real');
    expect(r.source).toBe('gemini');
    expect(r.deal).toMatchObject({ total: 1600, balance: 1100 });
    expect(r.deal.price.value).toBe(800);
    expect(r.deal.unit.value).toBe('each');
    expect((r.deal.spans[4] as any).total).toBeUndefined();
  });

  it('Gemini errors fall back to the transcript with a coded notice', async () => {
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    for (const [resp, code] of [[{ ok: false, status: 429 }, 'DEAL_RATE_LIMIT'], [{ ok: false, status: 500 }, 'DEAL_UPSTREAM'], [{ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] }) }, 'DEAL_BAD_REPLY']] as const) {
      const r = await extractDeal(OWNER, { audio_b64: AUDIO, mime: 'audio/webm', transcript: ['ek kurta', '700', 'ok'] }, vi.fn().mockResolvedValue(resp) as any, REF);
      expect(r.source).toBe('transcript');
      expect(r.notice?.code).toBe(code);
    }
    const timeout = vi.fn().mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    expect((await extractDealSpans(Buffer.from('x'), 'audio/webm', '', timeout as any))).toEqual({ ok: false, code: 'DEAL_TIMEOUT' });
    expect((await extractDealSpans(Buffer.from('x'), 'video/mp4', '', vi.fn() as any))).toEqual({ ok: false, code: 'DEAL_AUDIO_TYPE' });
    expect((await extractDealSpans(null, 'audio/webm', '', vi.fn() as any))).toEqual({ ok: false, code: 'DEAL_NO_AUDIO' });
  });

  it('nothing heard is a coded error, not an empty deal', async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(extractDeal(OWNER, { transcript: [] }, vi.fn() as any, REF)).rejects.toMatchObject({ code: 'DEAL_NOTHING_HEARD' });
  });

  it('span sanitising keeps speaker + text only', () => {
    expect(sanitiseSpans({ spans: [{ speaker: 'boss', text: ' 900 ', price: 1 }] })).toEqual([{ speaker: 'unknown', text: '900' }]);
    expect(sanitiseSpans('nope')).toBeNull();
    expect(transcriptSpans([' a ', { text: 'b' }, '', 7])).toEqual([{ speaker: 'unknown', text: 'a' }, { speaker: 'unknown', text: 'b' }]);
  });

  it('two customers named Ravi: asked, then picked by voice', async () => {
    delete process.env.GEMINI_API_KEY;
    const r = await extractDeal(OWNER, { transcript: ['Ravi bhai ek blouse 600 ka', 'ok'] }, vi.fn() as any, REF);
    expect(r.question?.key).toBe('qCustomerPick');
    expect(r.question?.text).toMatch(/Ravi Kumar.*Ravi Sharma/);
    const d = applyAnswer(r.deal, 'customer', 'doosra', { reference: REF, customers: r.customers })!;
    expect(nextQuestion(d)).toBeNull();
    expect(d.customer.value).toMatchObject({ name: 'Ravi Sharma' });
  });

  it('propose refuses an unfinished deal and recomputes totals it was sent', async () => {
    delete process.env.GEMINI_API_KEY;
    const r = await extractDeal(OWNER, { transcript: ['ek kurta', '700', 'ok'] }, vi.fn() as any, REF);
    expect(() => proposeDeal(OWNER, r.deal, 'hi')).toThrow(DealError);
    const d = applyAnswer(r.deal, 'customer', 'Neha', { reference: REF, customers: r.customers })!;
    const tampered = { ...d, total: 1, balance: 1 };
    const out = proposeDeal(OWNER, tampered, 'hi');
    expect(out.payload).toEqual({ customer_name: 'Neha', item: 'kurta', total_amount: 700, advance_paid: 0, balance: 700, delivery_date: null });
    expect(out.proposal.kind).toBe('order.new');
    expect(out.readback).toBe('Neha, kurta. Total 700 rupaye, advance 0, baaki 700. Order banaun?');
    const row = db.prepare('SELECT readback_text, status FROM proposals WHERE id = ?').get(out.proposal.id) as any;
    expect(row).toEqual({ readback_text: out.readback, status: 'pending' });
    expect(() => proposeDeal(OWNER, { nope: 1 }, 'hi')).toThrow(/could not be read/);
  });

  it('"haan" through the existing path creates the order; the trace is attached and not hashed', async () => {
    delete process.env.GEMINI_API_KEY;
    const before = (db.prepare('SELECT COUNT(*) AS n FROM commitments').get() as any).n;
    const r = await extractDeal(OWNER, { transcript: ['naam Imran likho, do shirt', 'ek shirt ka 900', 'ok, 500 advance', '15 tareekh'] }, vi.fn() as any, REF);
    const corrected = applyAnswer(r.deal, 'price', '850', { reference: REF, customers: r.customers })!;
    const { proposal } = proposeDeal(OWNER, corrected, 'hi');
    expect((db.prepare('SELECT COUNT(*) AS n FROM commitments').get() as any).n).toBe(before); // nothing before "haan"
    const res = executeProposal(Number(proposal.id), OWNER) as any; // the existing confirm path
    reconcileDeals();
    const c = db.prepare('SELECT * FROM commitments WHERE id = ?').get(res.commitment_id) as any;
    expect(c).toMatchObject({ customer_name: 'Imran', item: '2 shirt', total_amount: 1700, advance_paid: 500, balance: 1200, delivery_date: '2026-12-15' });
    const trace = dealTraceFor(OWNER, res.commitment_id);
    expect(trace.source).toBe('transcript');
    expect(trace.overrides).toEqual(['override:price']);
    expect(trace.spans.length).toBe(4);
    const events = db.prepare('SELECT * FROM events WHERE commitment_id = ? ORDER BY version').all(res.commitment_id) as StoredEvent[];
    expect(events.length).toBe(1);
    expect(events[0].payload_json).not.toMatch(/trace|spans|override/);
    expect(verifyChain(events).valid).toBe(true);
    expect((db.prepare('SELECT status FROM deal_sessions WHERE proposal_id = ?').get(proposal.id) as any).status).toBe('done');
  });

  it('"nahi" leaves no order and the deal session is dropped', async () => {
    delete process.env.GEMINI_API_KEY;
    const r = await extractDeal(OWNER, { transcript: ['naam Zoya, ek kurta', '700', 'ok'] }, vi.fn() as any, REF);
    const { proposal } = proposeDeal(OWNER, r.deal, 'hi');
    db.prepare("UPDATE proposals SET status = 'rejected', resolved_at = ? WHERE id = ?").run(new Date().toISOString(), proposal.id);
    reconcileDeals();
    expect((db.prepare('SELECT status FROM deal_sessions WHERE proposal_id = ?').get(proposal.id) as any).status).toBe('dropped');
    expect(db.prepare("SELECT id FROM commitments WHERE owner_id = ? AND customer_name = 'Zoya'").get(OWNER)).toBeUndefined();
  });

  it('no audio is written to disk by a deal', async () => {
    const dir = path.join(process.env.ZUBAAN_DATA_DIR || '', 'audio');
    const count = () => (fs.existsSync(dir) ? fs.readdirSync(dir).length : 0);
    const n = count();
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    await extractDeal(OWNER, { audio_b64: AUDIO, mime: 'audio/webm', transcript: ['ek kurta', '700', 'ok'] }, vi.fn().mockResolvedValue(geminiReply([{ speaker: 'owner', text: '700' }])) as any, REF);
    expect(count()).toBe(n);
    const cols = (db.prepare('PRAGMA table_info(deal_sessions)').all() as any[]).map((c) => c.name);
    expect(cols.some((c) => /audio|clip|sha/.test(c))).toBe(false);
  });
});
