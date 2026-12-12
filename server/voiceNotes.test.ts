// Awaaz Ka Order: /api/voice-notes/* against a MOCK Gemini REST server (GEMINI_API_BASE on a local port; a dummy
// key set inside this file only). The fake "audio" is a short marker string; the mock replies by that marker.
// Checks: hi/en/kn/ta drafts, duplicate, limits, model down (no row), ambiguous customer → question → answer,
// "wahi wala" from that customer's history, relative date by code, propose → nothing saved before the yes,
// and no audio anywhere afterwards (disk + DB).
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

const RECEIVED = '2026-12-09T06:00:00Z'; // Wednesday
const f = (value: any, status = 'heard') => ({ value, status });
const none = { value: null, status: 'missing' };
const REPLIES: Record<string, any> = {
  'VN-HI-MEENA': { transcript: 'Namaste, main Meena Joshi. Do blouse chahiye, neela, size 38, 600 rupaye ek, Friday tak.', language: 'hi', translation: 'Hello, I am Meena Joshi. I need 2 blouses, blue, size 38, 600 each, by Friday.',
    customer_name: f('Meena Joshi'), phone: none, items: [{ item: 'blouse', quantity: 2, size: '38', spec: 'blue', status: 'heard' }], price: { value: 600, per: 'each', status: 'heard' }, wanted_by_text: f('Friday tak'), unclear: [] },
  'VN-EN-PHONE': { transcript: 'Hi, this is 98765 43217. Two school uniforms, 1800 total, by tomorrow.', language: 'en', translation: 'Hi, this is 98765 43217. Two school uniforms, 1800 total, by tomorrow.',
    customer_name: none, phone: f('9876543217'), items: [{ item: 'school uniform', quantity: 2, size: null, spec: null, status: 'heard' }], price: { value: 1800, per: 'total', status: 'heard' }, wanted_by_text: f('tomorrow'), unclear: [] },
  'VN-KN-HINT': { transcript: 'ಒಂದು ಲೆಹೆಂಗಾ ಬೇಕು, 9000 ರೂಪಾಯಿ', language: 'kn', translation: 'I need one lehenga, 9000 rupees.',
    customer_name: none, phone: none, items: [{ item: 'lehenga', quantity: 1, size: null, spec: null, status: 'heard' }], price: { value: 9000, per: 'unknown', status: 'heard' }, wanted_by_text: none, unclear: [] },
  'VN-TA-SURESH': { transcript: 'நான் சுரேஷ் ஐயர். 2 சட்டை வேண்டும், ஒவ்வொன்றும் 800', language: 'ta', translation: 'I am Suresh Iyer. I need 2 shirts, 800 each.',
    customer_name: f('Suresh Iyer'), phone: none, items: [{ item: 'shirt', quantity: 2, size: null, spec: null, status: 'heard' }], price: { value: 800, per: 'each', status: 'heard' }, wanted_by_text: none, unclear: ['the colour'] },
  'VN-AMBIG': { transcript: 'Rekha Virma bol rahi hoon, ek kurta, 900.', language: 'hi', translation: 'This is Rekha Virma, one kurta, 900.',
    customer_name: f('Rekha Virma'), phone: none, items: [{ item: 'kurta', quantity: 1, size: null, spec: null, status: 'heard' }], price: { value: 900, per: 'unknown', status: 'heard' }, wanted_by_text: none, unclear: [] },
  'VN-WAHI': { transcript: 'Meena Joshi, wahi wala phir se bana do, 1200 total.', language: 'hi', translation: 'Meena Joshi, make the same one again, 1200 total.',
    customer_name: f('Meena Joshi'), phone: none, items: [{ item: 'wahi wala', quantity: 1, size: null, spec: null, status: 'guessed' }], price: { value: 1200, per: 'total', status: 'heard' }, wanted_by_text: none, unclear: [] },
  'VN-UNIT': { transcript: 'Meena here, 2 kurta, 700.', language: 'en', translation: 'Meena here, 2 kurta, 700.',
    customer_name: f('Meena Joshi'), phone: none, items: [{ item: 'kurta', quantity: 2, size: null, spec: null, status: 'heard' }], price: { value: 700, per: 'unknown', status: 'heard' }, wanted_by_text: none, unclear: [] },
};
let mock: http.Server;
let base = '';
let server: http.Server;
const saved = { key: process.env.GEMINI_API_KEY, base: process.env.GEMINI_API_BASE, strong: process.env.GEMINI_STRONG_MODEL };

const audio = (marker: string) => Buffer.from(`${marker}::synthetic-not-real-audio`).toString('base64');
const post = async (p: string, body: unknown) => {
  const r = await fetch(`${base}/api${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};
const upload = (marker: string, extra: Record<string, unknown> = {}) =>
  post('/voice-notes', { audio_b64: audio(marker), mime: 'audio/ogg', file_name: `${marker}.ogg`, duration_s: 12, received_at: RECEIVED, app_lang: 'en', ...extra });
const count = (sql: string, ...a: unknown[]) => Number((db.prepare(sql).get(...a) as any)?.n ?? 0);
const listFiles = (dir: string): string[] => (!fs.existsSync(dir) ? [] : fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listFiles(path.join(dir, e.name)) : [path.join(dir, e.name)])));

beforeAll(async () => {
  initDb();
  seedData();
  db.prepare('DELETE FROM voice_notes').run();
  const now = new Date().toISOString();
  const ins = db.prepare(`INSERT INTO commitments (owner_id, customer_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, payment_due_date, status, current_version, created_at, updated_at)
    VALUES (1, NULL, ?, ?, ?, 0, ?, '2026-12-20', '2026-12-20', 'acknowledged', 1, ?, ?)`);
  for (const n of ['Rekha Verma', 'Rekha Varma']) if (!count('SELECT COUNT(*) n FROM commitments WHERE customer_name = ?', n)) ins.run(n, 'Sherwani', 900, 900, now, now);
  mock = http.createServer((rq, rs) => {
    let body = '';
    rq.on('data', (c) => { body += c; });
    rq.on('end', () => {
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
  delete process.env.GEMINI_STRONG_MODEL;
  const { voiceNotesRouter } = await import('./routes/voiceNotes.js');
  const app = express(); app.use('/api/voice-notes', express.json({ limit: '15mb' })); app.use(express.json({ limit: '2mb' })); app.use('/api', voiceNotesRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server?.close(); mock?.close();
  for (const [k, v] of [['GEMINI_API_KEY', saved.key], ['GEMINI_API_BASE', saved.base], ['GEMINI_STRONG_MODEL', saved.strong]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  resetModelStats();
});
beforeEach(() => { resetModelStats(); process.env.GEMINI_API_KEY = 'test-key-not-real'; });

describe('POST /api/voice-notes', () => {
  it('hi: Meena, 2 × ₹600 by code, "Friday tak" → 2026-12-11 from the received date → ready', async () => {
    const r = await upload('VN-HI-MEENA');
    expect(r.status).toBe(200);
    const n = r.body.note;
    expect(n.language).toBe('hi');
    expect(n.customer.name).toBe('Meena Joshi');
    expect(n.total).toBe(1200);
    expect(n.fields.wanted_by).toBe('2026-12-11');
    expect(n.status).toBe('ready');
    expect(n.questions).toEqual([]);
  });
  it('en: the phone number said in the note finds Kavita Rao; "tomorrow" → 2026-12-10', async () => {
    const n = (await upload('VN-EN-PHONE')).body.note;
    expect(n.customer.name).toBe('Kavita Rao');
    expect(n.customer.step).toBe('phone');
    expect(n.fields.wanted_by).toBe('2026-12-10');
    expect(n.total).toBe(1800);
  });
  it('kn: the owner\'s hint "this is from Priya Nair" names the customer', async () => {
    const n = (await upload('VN-KN-HINT', { hint: 'this is from Priya Nair' })).body.note;
    expect(n.language).toBe('kn');
    expect(n.customer.name).toBe('Priya Nair');
    expect(n.total).toBe(9000);
    expect(n.status).toBe('ready');
  });
  it('ta: Suresh, unclear parts kept', async () => {
    const n = (await upload('VN-TA-SURESH')).body.note;
    expect(n.customer.name).toBe('Suresh Iyer');
    expect(n.total).toBe(1600);
    expect(n.fields.unclear).toEqual(['the colour']);
  });
  it('the same file again → 409 duplicate with the existing id', async () => {
    const r = await upload('VN-HI-MEENA');
    expect(r.status).toBe(409);
    expect(r.body.error).toBe('VOICE_NOTE_DUPLICATE');
    expect(r.body.message).toBe('You already added this voice note.');
    expect(r.body.existing_id).toBeGreaterThan(0);
  });
  it('demo cache: the same bytes after the row is gone (a reset) → the earlier real reply at once, no model call; no audio in the cache', async () => {
    const before = count("SELECT COUNT(*) n FROM extract_cache WHERE kind = 'voice_note:en'");
    expect(before).toBeGreaterThan(0);
    db.prepare("DELETE FROM voice_notes WHERE file_name = 'VN-HI-MEENA.ogg'").run();
    const saveKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY; // a model call would now fail with 503: only the cache can answer
    const r = await upload('VN-HI-MEENA', { progress_id: 'test-cache-1' });
    process.env.GEMINI_API_KEY = saveKey;
    expect(r.status).toBe(200);
    expect(r.body.note.total).toBe(1200);
    const p = await fetch(`${base}/api/voice-notes/progress/test-cache-1`).then((x) => x.json()) as any;
    expect(p.state).toBe('cached');
    const cols = (db.prepare('PRAGMA table_info(extract_cache)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(cols.some((c) => /audio|image|blob/i.test(c))).toBe(false);
    const row = db.prepare("SELECT result_json FROM extract_cache WHERE kind = 'voice_note:en' LIMIT 1").get() as { result_json: string };
    expect(row.result_json).not.toContain('synthetic-not-real-audio');
  });
  it('progress for an unknown id → unknown; cancel of an unknown id → false', async () => {
    expect((await fetch(`${base}/api/voice-notes/progress/nope-123`).then((x) => x.json()) as any).state).toBe('unknown');
    expect((await post('/voice-notes/progress/nope-123/cancel', {})).body.cancelled).toBe(false);
  });
  it('limits: bad type 415, too big 413, too long 422', async () => {
    expect((await upload('VN-X', { file_name: 'notes.txt', mime: 'text/plain' })).status).toBe(415);
    expect((await post('/voice-notes', { audio_b64: Buffer.alloc(10 * 1024 * 1024 + 10).toString('base64'), file_name: 'big.ogg', app_lang: 'en' })).status).toBe(413);
    expect((await upload('VN-LONG', { duration_s: 400 })).status).toBe(422);
  });
  it('model down → 503 "Can\'t process voice notes right now", and no row, so a retry is not a duplicate', async () => {
    const before = count('SELECT COUNT(*) n FROM voice_notes');
    const r = await upload('VN-DOWN');
    expect(r.status).toBe(503);
    expect(r.body.message).toBe("Can't process voice notes right now.");
    expect(count('SELECT COUNT(*) n FROM voice_notes')).toBe(before);
    expect((await upload('VN-DOWN')).status).toBe(503);
  });
  it('no key → 503, never a made-up draft', async () => {
    delete process.env.GEMINI_API_KEY;
    expect((await upload('VN-TA-SURESH', { file_name: 'other.ogg', audio_b64: audio('VN-TA-SURESH-2') })).status).toBe(503);
  });
});

describe('questions and answers', () => {
  it('two close customers → she asks which one; "the second one" picks it', async () => {
    const n = (await upload('VN-AMBIG')).body.note;
    expect(n.status).toBe('needs_you');
    expect(n.customer.name).toBeNull();
    expect(n.customer.candidates.map((c: any) => c.name).sort()).toEqual(['Rekha Varma', 'Rekha Verma']);
    expect(n.questions[0].field).toBe('customer');
    expect(n.questions[0].text).toMatch(/Which customer is it: Rekha V.rma or Rekha V.rma\?/);
    const second = n.customer.candidates[1].name;
    const a = await post(`/voice-notes/${n.id}/answer`, { field: 'customer', text: 'the second one', app_lang: 'en' });
    expect(a.status).toBe(200);
    expect(a.body.note.customer.name).toBe(second);
    expect(a.body.note.status).toBe('ready');
  });
  it('"wahi wala" → the item comes from THAT customer\'s past order, marked guessed', async () => {
    const n = (await upload('VN-WAHI')).body.note;
    const meenaOrder = db.prepare("SELECT id, item FROM commitments WHERE customer_name = 'Meena Joshi' ORDER BY id DESC LIMIT 1").get() as any;
    expect(n.past?.commitment_id).toBe(meenaOrder.id);
    expect(n.fields.items[0].item).toBe(meenaOrder.item);
    expect(n.fields.items[0].status).toBe('guessed');
  });
  it('a price with no unit for 2 pieces → asks each or total; a non-answer is 422; "each" → ₹1,400 by code', async () => {
    const n = (await upload('VN-UNIT')).body.note;
    expect(n.questions.map((q: any) => q.field)).toEqual(['unit']);
    expect(n.total).toBeNull();
    expect((await post(`/voice-notes/${n.id}/answer`, { field: 'unit', text: 'hmm', app_lang: 'en' })).status).toBe(422);
    const a = await post(`/voice-notes/${n.id}/answer`, { field: 'unit', text: 'each piece', app_lang: 'en' });
    expect(a.body.note.total).toBe(1400);
    const d = await post(`/voice-notes/${n.id}/answer`, { field: 'date', text: 'kal', app_lang: 'en' });
    expect(d.body.note.fields.wanted_by).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('propose → the owner\'s yes', () => {
  it('a note with questions → 409; a ready note → pending order.new, no commitment until the yes; then saved', async () => {
    const amb = db.prepare("SELECT id FROM voice_notes WHERE status = 'needs_you' LIMIT 1").get() as any;
    if (amb) expect((await post(`/voice-notes/${amb.id}/propose`, { app_lang: 'en' })).status).toBe(409);
    const note = db.prepare("SELECT id FROM voice_notes WHERE file_name = 'VN-TA-SURESH.ogg'").get() as any;
    const before = count('SELECT COUNT(*) n FROM commitments');
    const p = await post(`/voice-notes/${note.id}/propose`, { app_lang: 'en' });
    expect(p.status).toBe(200);
    expect(p.body.note.status).toBe('proposed');
    expect(p.body.proposal.kind).toBe('order.new');
    expect(JSON.parse((db.prepare('SELECT payload_json FROM proposals WHERE id = ?').get(p.body.proposal.id) as any).payload_json).total_amount).toBe(1600);
    expect(count('SELECT COUNT(*) n FROM commitments')).toBe(before);
    executeProposal(Number(p.body.proposal.id), 1);
    expect(count('SELECT COUNT(*) n FROM commitments')).toBe(before + 1);
    const list = (await fetch(`${base}/api/voice-notes`).then((r) => r.json())) as any;
    const row = list.items.find((x: any) => x.id === note.id);
    expect(row.status).toBe('saved');
    expect(row.commitment_id).toBeGreaterThan(0);
    expect(list.counts.saved).toBeGreaterThanOrEqual(1);
  });
  it('skip → skipped', async () => {
    const n = db.prepare("SELECT id FROM voice_notes WHERE status = 'needs_you' OR status = 'ready' ORDER BY id DESC LIMIT 1").get() as any;
    expect((await post(`/voice-notes/${n.id}/skip`, { app_lang: 'en' })).body.note.status).toBe('skipped');
  });
});

describe('privacy: no audio kept', () => {
  it('no audio column, no audio bytes in the DB, no audio file in the data dir', () => {
    const cols = (db.prepare('PRAGMA table_info(voice_notes)').all() as any[]).map((c) => c.name);
    expect(cols.some((c) => /audio|blob|clip/i.test(c))).toBe(false);
    const rows = db.prepare('SELECT * FROM voice_notes').all() as any[];
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(JSON.stringify(r)).not.toMatch(/synthetic-not-real-audio|c3ludGhldGljLW5vdC1yZWFsLWF1ZGlv/);
    const dir = process.env.ZUBAAN_DATA_DIR || '';
    expect(listFiles(dir).filter((p) => /VN-|\.(ogg|opus|m4a|mp3|webm|aac)$/i.test(p))).toEqual([]);
  });
});
