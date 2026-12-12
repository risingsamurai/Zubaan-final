// Baatcheet recordings (Part 5): the owner's statement clip is stored only for a saved order and linked to its summary
// slip; owner and customer clips only; "play Meena's reply" picks this order's own clip (never another order's); the
// hash chain is not touched.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { db, initDb } from './db.js';
import { computeHash } from './hashchain.js';
import { writeOrderEventSlip } from './slipMessages.js';
import { saveOwnerClip, orderClips, latestClip, clipWhen, playLine, ClipError } from './clips.js';
import { executePlan } from './brain/executor.js';

const OWNER = 57;
let meena = 0; let asha = 0; let dir = '';

function wav(seconds: number): Buffer {
  const n = Math.round(seconds * 16000);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii'); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 8000 * Math.random()), 44 + i * 2);
  return b;
}

function order(name: string, item: string): number {
  const now = new Date().toISOString();
  const id = Number(db.prepare("INSERT INTO commitments (owner_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at) VALUES (?, ?, ?, 1200, 400, 800, '2026-12-20', 'shared', 1, ?, ?)")
    .run(OWNER, name, item, now, now).lastInsertRowid);
  const payload = { customer_name: name, item, total_amount: 1200, advance_paid: 400, balance: 800, delivery_date: '2026-12-20' };
  const hash = computeHash('GENESIS', payload, '', now);
  const ev = db.prepare("INSERT INTO events (commitment_id, version, type, actor, payload_json, prev_hash, hash, created_at) VALUES (?, 1, 'created', 'owner', ?, 'GENESIS', ?, ?)").run(id, JSON.stringify(payload), hash, now);
  writeOrderEventSlip('order_summary', OWNER, id, payload, { actor: 'owner', eventId: Number(ev.lastInsertRowid) });
  return id;
}

const plan = (tool: string, args: Record<string, unknown>) => ({ language: 'en', steps: [{ tool, args, confidence: 1 }], needs_clarification: null, reply_hint: '' }) as any;
const events = (id: number) => db.prepare('SELECT version, hash, prev_hash, payload_json, audio_id FROM events WHERE commitment_id = ? ORDER BY version').all(id);

beforeAll(() => {
  initDb();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-clips-'));
  db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Clip Tailors', ?)").run(OWNER, new Date().toISOString());
  meena = order('Meena Clip', 'Blouse');
  asha = order('Asha Clip', 'Kurta');
  // a customer reply clip on Asha's order only, and a recording of someone else (never playable)
  const t = '2026-12-10T10:42:00.000Z';
  const rec = Number(db.prepare("INSERT INTO recordings (commitment_id, actor, path, mime, duration_ms, sha256, transcript, consent_text, created_at) VALUES (?, 'customer', 'x', 'audio/webm', 3200, 'aaaa', 'haan theek hai', 'Grahak pushti clip', ?)").run(asha, t).lastInsertRowid);
  writeOrderEventSlip('reply', OWNER, asha, { customer_name: 'Asha Clip', decision: 'haan' }, { actor: 'customer', audioRecordingId: rec });
  db.prepare("INSERT INTO recordings (commitment_id, actor, path, mime, duration_ms, sha256, transcript, consent_text, created_at) VALUES (?, 'helper', 'y', 'audio/webm', 1000, 'bbbb', 'helper words', NULL, ?)").run(asha, t);
});

describe('owner statement clip', () => {
  it('stored for a saved order, linked to its summary slip; the hash chain is unchanged', () => {
    const before = JSON.stringify(events(meena));
    const r = saveOwnerClip(OWNER, meena, wav(2), dir, { transcript: 'Meena ka blouse, 1200, 400 advance', duration_ms: 2000 });
    expect(r.slip_message_id).toBeTruthy();
    expect(fs.existsSync(path.join(dir, `${r.sha256}.wav`))).toBe(true);
    const slip = db.prepare('SELECT kind, actor, audio_recording_id FROM slip_messages WHERE id = ?').get(r.slip_message_id) as any;
    expect(slip).toMatchObject({ kind: 'order_summary', actor: 'owner', audio_recording_id: r.recording_id });
    expect(JSON.stringify(events(meena))).toBe(before);
    const c = latestClip(OWNER, meena, 'owner')!;
    expect(c).toMatchObject({ actor: 'owner', duration_ms: 2000, transcript: 'Meena ka blouse, 1200, 400 advance' });
  });
  it('one per order; WAV only; an unknown order is refused', () => {
    expect(() => saveOwnerClip(OWNER, meena, wav(1), dir)).toThrow(ClipError);
    try { saveOwnerClip(OWNER, meena, wav(1), dir); } catch (e: any) { expect(e.code).toBe('CLIP_EXISTS'); expect(e.status).toBe(409); }
    try { saveOwnerClip(OWNER, asha, Buffer.from('not a wav file at all, just text'), dir); } catch (e: any) { expect(e.code).toBe('CLIP_FORMAT'); }
    try { saveOwnerClip(OWNER, 999999, wav(1), dir); } catch (e: any) { expect(e.code).toBe('CLIP_ORDER_NOT_FOUND'); }
    try { saveOwnerClip(OWNER, asha, Buffer.alloc(0), dir); } catch (e: any) { expect(e.code).toBe('CLIP_SIZE'); }
  });
  it('owner and customer clips only (a helper recording is never listed)', () => {
    const all = orderClips(OWNER, asha);
    expect(all.map((c) => c.actor)).toEqual(['customer']);
  });
});

describe('play by voice', () => {
  it('"play Asha\'s reply": this order\'s customer clip, with its stored time', () => {
    const r = executePlan(plan('slip_play_clip', { order_ref: 'Asha Clip' }), "play Asha's reply", OWNER, { language: 'en' });
    const d = r.results[0].result_data;
    expect(d.client_action).toBe('play_clip');
    expect(d.commitment_id).toBe(asha);
    expect(r.results[0].spoken_reply).toBe("Playing Asha Clip's reply from 10 Dec, 4:12 PM.");
  });
  it('no reply clip: says so, nothing played, and never another order\'s recording', () => {
    const r = executePlan(plan('slip_play_clip', { order_ref: 'Meena Clip' }), "play Meena's reply", OWNER, { language: 'en' });
    expect(r.results[0].result_data.client_action).toBeUndefined();
    expect(r.results[0].spoken_reply).toBe('Meena Clip has no recorded reply yet.');
    const old = executePlan(plan('read_latest_customer_clip', { customer_name: 'Meena Clip' }), 'Meena ne kya bola tha', OWNER, { language: 'en' });
    expect(old.results[0].result_data.client_action).toBeUndefined();
    expect(old.results[0].spoken_reply).toBe('Meena Clip has no recorded reply yet.');
  });
  it('the owner\'s own statement: who = owner', () => {
    const r = executePlan(plan('slip_play_clip', { order_ref: 'Meena Clip', who: 'owner' }), 'play what I said for Meena', OWNER, { language: 'en' });
    expect(r.results[0].result_data).toMatchObject({ client_action: 'play_clip', who: 'owner', commitment_id: meena });
    expect(r.results[0].spoken_reply).toMatch(/^Playing your statement for Meena Clip's order, from \d+ \w{3}, \d+:\d\d (AM|PM)\.$/);
  });
  it('time in IST; Hindi line in Roman Hindi', () => {
    expect(clipWhen('2026-12-10T18:35:00.000Z')).toBe('11 Dec, 12:05 AM');
    expect(playLine('hi', 'Asha', 'customer', null)).toBe('Asha ka koi recorded jawab abhi nahi hai.');
  });
});
