// Panch — server: dispute → both sides → evidence via the EXISTING verify → ≤3 options → owner "haan" (+ extra
// "haan" above the limit) → customer "haan" with a stored clip → NEW settlement event; balance via the payment-style
// append; dispute settled. Also: customer "nahi", defer, Gemini claims (misattributed lines dropped), a broken chain,
// policy, bad steps, expiry, and neutral wording in every line spoken.
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { db, initDb } from './db.js';
import { createProposal } from './assistant.js';
import { executeProposal } from './routes/api.js';
import { verifyChain, type StoredEvent } from './hashchain.js';
import {
  openPanch, hearPanch, nextPanch, choosePanch, answerPanch, closePanch, timeoutHaan, getPolicy, setPolicy, resetPanch, extractClaims, claimFromSide, PanchError,
} from './brain/panch.js';
import { PANCH_BANNED } from '@zubaan/shared';

const OWNER = 31;
const CLIP = Buffer.from('customer-says-haan-webm').toString('base64');
const spoken: string[] = [];
const said = <T extends { say?: string }>(r: T) => { if (r.say) spoken.push(r.say); return r; };

function orderWithDispute(name: string, total = 1600, advance = 500) {
  const p = createProposal(OWNER, 'order.new', { customer_name: name, item: '2 shirt', total_amount: total, advance_paid: advance, delivery_date: '2026-12-15' } as any, 'hi') as any;
  const r = executeProposal(Number(p.id), OWNER) as any;
  const now = new Date().toISOString();
  db.prepare("INSERT INTO disputes (commitment_id, status, owner_version_json, customer_version_json, created_at) VALUES (?, 'open', '{}', ?, ?)").run(r.commitment_id, JSON.stringify({ dispute_note: 'Nahi' }), now);
  return r.commitment_id as number;
}
const events = (cid: number) => db.prepare('SELECT * FROM events WHERE commitment_id = ? ORDER BY version').all(cid) as StoredEvent[];
const shaMap = (cid: number) => Object.fromEntries((db.prepare('SELECT id, sha256 FROM recordings WHERE commitment_id = ?').all(cid) as any[]).map((r) => [r.id, r.sha256]));
const noFetch = vi.fn();

async function toOptions(name: string, owner: string[], customer: string[]) {
  said(openPanch(OWNER, name, 'hi'));
  for (const t of owner) hearPanch(OWNER, t);
  said(await nextPanch(OWNER, noFetch as any));
  for (const t of customer) hearPanch(OWNER, t);
  return said(await nextPanch(OWNER, noFetch as any));
}

describe('Panch — server', () => {
  const saved = process.env.GEMINI_API_KEY;
  beforeAll(() => {
    initDb();
    db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Panch test shop', ?)").run(OWNER, new Date().toISOString());
  });
  beforeEach(() => { resetPanch(); delete process.env.GEMINI_API_KEY; noFetch.mockReset(); });
  afterAll(() => { if (saved !== undefined) process.env.GEMINI_API_KEY = saved; vi.useRealTimers(); });

  it('no open dispute: a coded error with a next step', () => {
    expect(() => openPanch(OWNER, 'Nobody', 'hi')).toThrow(PanchError);
    try { openPanch(OWNER, 'Nobody', 'hi'); } catch (e: any) { expect(e.code).toBe('PANCH_NO_DISPUTE'); expect(e.next_step).toMatch(/Dispute Twin/); }
  });

  it('full flow: evidence, options, extra haan above the limit, both haan, clip stored, NEW event, balance, dispute settled', async () => {
    const cid = orderWithDispute('Ravi Sharma');
    const before = events(cid);
    const r = await toOptions('Ravi', ['Total 1600 tay hua tha, 500 advance mila'], ['Nahi, 1200 hi tay hua tha', 'silai bhi kharab hai']);
    expect(noFetch).not.toHaveBeenCalled(); // no key: claims read by code
    expect(r.session.state).toBe('OPTIONS');
    expect(r.session.claims_source).toBe('code');
    expect(r.session.findings.map((f: any) => `${f.topic}:${f.code}`)).toEqual(['total:RECORD_SUPPORTS_OWNER', 'paid:RECORD_SUPPORTS_OWNER', 'quality:NO_RECORD']);
    expect(r.say).toMatch(/Kul daam: record mein ₹1,600 hai; yeh dukaandaar ki baat se mel khata hai\./);
    expect(r.session.options.map((o: any) => o.kind)).toEqual(['AS_AGREED', 'CONCESSION', 'DEFER']);
    expect(r.session.options[1]).toMatchObject({ amount: 200, new_balance: 900, above_limit: true, limit: 110 });

    const c = said(choosePanch(OWNER, 1));
    expect(c.session.awaiting).toBe('owner_extra');
    expect(c.say).toMatch(/seema ₹110 se zyada/);
    expect(events(cid).length).toBe(before.length); // nothing written yet
    expect(said(answerPanch(OWNER, true)).session.awaiting).toBe('owner');
    const a2 = said(answerPanch(OWNER, true)) as any;
    expect(a2.session.awaiting).toBe('customer');
    expect(a2.record_customer).toBe(true);
    expect(events(cid).length).toBe(before.length); // owner alone writes nothing
    const done = said(answerPanch(OWNER, true, { b64: CLIP, mime: 'audio/webm;codecs=opus' })) as any;
    expect(done.closed).toBe(true);

    const after = events(cid);
    expect(after.length).toBe(before.length + 1);
    expect(after.slice(0, before.length)).toEqual(before); // existing events untouched
    const ev = after[after.length - 1] as any;
    expect(ev.type).toBe('settlement');
    expect(JSON.parse(ev.payload_json)).toMatchObject({ action: 'settlement', option: 'CONCESSION', concession: 200, balance_before: 1100, new_balance: 900, above_limit: true, has_audio: true });
    expect(verifyChain(after, shaMap(cid)).valid).toBe(true);
    const rec = db.prepare('SELECT * FROM recordings WHERE id = ?').get(ev.audio_id) as any;
    expect(rec.actor).toBe('customer');
    expect(fs.existsSync(rec.path)).toBe(true);
    expect(path.dirname(rec.path)).toBe(process.env.AUDIO_DIR);
    expect((db.prepare('SELECT balance FROM commitments WHERE id = ?').get(cid) as any).balance).toBe(900);
    expect((db.prepare('SELECT status, resolved_by FROM disputes WHERE commitment_id = ?').get(cid) as any)).toEqual({ status: 'resolved', resolved_by: 'owner+customer' });
    const st = db.prepare('SELECT * FROM settlements WHERE commitment_id = ?').get(cid) as any;
    expect(st).toMatchObject({ status: 'settled', option_kind: 'CONCESSION', concession: 200, balance_after: 900, above_limit: 1, event_id: ev.id, customer_recording_id: rec.id });
    expect(st.owner_extra_haan_at).toBeTruthy();
  });

  it('customer "nahi": back to the options, nothing written', async () => {
    const cid = orderWithDispute('Meena Joshi', 1000, 200);
    const before = events(cid).length;
    await toOptions('Meena', ['1000 tha'], ['900 tha']);
    said(choosePanch(OWNER, 0)); // as agreed
    said(answerPanch(OWNER, true));
    const r = said(answerPanch(OWNER, false));
    expect(r.session.state).toBe('OPTIONS');
    expect(r.say).toMatch(/Grahak ne nahi kaha\. Kuch nahi likha gaya/);
    expect(events(cid).length).toBe(before);
    expect((db.prepare("SELECT COUNT(*) AS n FROM settlements WHERE commitment_id = ?").get(cid) as any).n).toBe(0);
  });

  it('"as agreed" settles with no balance change; defer leaves the dispute open', async () => {
    const cid = orderWithDispute('Imran Khan', 800, 300);
    await toOptions('Imran', ['800'], ['800']);
    said(choosePanch(OWNER, 0)); said(answerPanch(OWNER, true)); said(answerPanch(OWNER, true, { b64: CLIP, mime: 'audio/webm' }));
    expect((db.prepare('SELECT balance FROM commitments WHERE id = ?').get(cid) as any).balance).toBe(500);
    expect(JSON.parse((events(cid).pop() as any).payload_json).concession).toBe(0);

    const cid2 = orderWithDispute('Zoya', 700, 0);
    const n = events(cid2).length;
    const r = await toOptions('Zoya', ['700'], ['600']);
    const deferIdx = r.session.options.findIndex((o: any) => o.kind === 'DEFER');
    said(choosePanch(OWNER, deferIdx));
    const d = said(answerPanch(OWNER, true)) as any;
    expect(d.closed).toBe(true);
    expect(events(cid2).length).toBe(n);
    expect((db.prepare('SELECT status FROM disputes WHERE commitment_id = ?').get(cid2) as any).status).toBe('open');
    expect((db.prepare('SELECT status FROM settlements WHERE commitment_id = ?').get(cid2) as any).status).toBe('deferred');
  });

  it('a broken chain: VERIFY_FAIL and only "later" is offered', async () => {
    const cid = orderWithDispute('Tampered Case', 1000, 0);
    const ev = events(cid)[0] as any;
    db.prepare('UPDATE events SET payload_json = ? WHERE id = ?').run(ev.payload_json.replace('1000', '100'), ev.id); // test DB only
    setPolicy(OWNER, { allow_defer: false });
    const r = await toOptions('Tampered', ['1000'], ['100']);
    expect(r.session.findings).toEqual([{ topic: 'record', code: 'VERIFY_FAIL', record: null, owner: null, customer: null }]);
    expect(r.session.options.map((o: any) => o.kind)).toEqual(['DEFER']);
    expect(r.say).toMatch(/jaanch poori nahi hui/);
    setPolicy(OWNER, { allow_defer: true });
  });

  it('Gemini claims (mocked): words moved to the wrong side are dropped; extra fields ignored', async () => {
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    const reply = { claims: [
      { side: 'owner', topic: 'total', text: 'Total 1600 tay hua tha' },
      { side: 'customer', topic: 'total', text: '1200 hi tay hua tha', verdict: 'customer right' },
      { side: 'owner', topic: 'paid', text: 'customer is lying about everything' },
    ] };
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }) });
    const st = [{ side: 'owner' as const, text: 'Total 1600 tay hua tha' }, { side: 'customer' as const, text: 'Nahi, 1200 hi tay hua tha' }];
    const r = await extractClaims(st, f as any);
    expect(f).toHaveBeenCalledTimes(1);
    const body = JSON.parse(f.mock.calls[0][1].body);
    expect(body.contents[0].parts[0].text).toBe('<owner>Total 1600 tay hua tha</owner>\n<customer>Nahi, 1200 hi tay hua tha</customer>');
    expect(body.contents[0].parts.some((p: any) => p.inlineData)).toBe(false); // text only, never audio
    expect(r.source).toBe('gemini');
    expect(r.claims).toEqual([{ side: 'owner', topic: 'total', text: 'Total 1600 tay hua tha' }, { side: 'customer', topic: 'total', text: '1200 hi tay hua tha' }]);
    expect(claimFromSide({ side: 'customer', topic: 'total', text: 'Total 1600 tay hua tha' }, st)).toBe(false);
    const bad = await extractClaims(st, vi.fn().mockResolvedValue({ ok: false, status: 503 }) as any);
    expect(bad).toMatchObject({ source: 'code', code: 'PANCH_UPSTREAM' });
  });

  it('policy: read, change, validate; "later" can be switched off', async () => {
    expect(getPolicy(999)).toEqual({ max_discount_pct: 10, max_discount_amount: 500, allow_defer: true });
    expect(setPolicy(OWNER, { max_discount_pct: 25 })).toMatchObject({ max_discount_pct: 25 });
    expect(() => setPolicy(OWNER, { max_discount_pct: 80 })).toThrow(/out of range/);
    setPolicy(OWNER, { max_discount_pct: 10, allow_defer: false });
    orderWithDispute('Policy Case', 500, 0);
    const r = await toOptions('Policy', ['500'], ['450']);
    expect(r.session.options.map((o: any) => o.kind)).toEqual(['AS_AGREED', 'CONCESSION']);
    closePanch(OWNER);
    setPolicy(OWNER, { allow_defer: true });
  });

  it('steps cannot be skipped; timeouts; "panch band karo" writes nothing', async () => {
    const cid = orderWithDispute('Step Case', 900, 0);
    said(openPanch(OWNER, 'Step', 'hi'));
    expect(() => choosePanch(OWNER, 0)).toThrow(/no ways forward/);
    expect(() => answerPanch(OWNER, true)).toThrow(/not asked anything/);
    hearPanch(OWNER, '900');
    const t = said(await nextPanch(OWNER, noFetch as any, true));
    expect(t.say).toMatch(/^Samay pura hua/);
    hearPanch(OWNER, '800');
    await nextPanch(OWNER, noFetch as any);
    said(choosePanch(OWNER, 0));
    expect(said(timeoutHaan(OWNER)).session.state).toBe('OPTIONS');
    const n = events(cid).length;
    expect(said(closePanch(OWNER)).say).toBe('Panch band. Kuch nahi likha gaya.');
    expect(events(cid).length).toBe(n);
    expect(() => hearPanch(OWNER, 'x')).toThrow(/not open/);
  });

  it('a session expires after 20 minutes of silence', () => {
    orderWithDispute('Expiry Case', 300, 0);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));
    openPanch(OWNER, 'Expiry', 'hi');
    vi.setSystemTime(new Date('2026-12-10T10:21:00Z'));
    try { hearPanch(OWNER, 'x'); expect.unreachable(); } catch (e: any) { expect(e.code).toBe('PANCH_EXPIRED'); }
    vi.useRealTimers();
  });

  it('nothing Panch said contains a banned word', () => {
    expect(spoken.length).toBeGreaterThan(15);
    for (const s of spoken) expect(s, s).not.toMatch(PANCH_BANNED);
  });
});
