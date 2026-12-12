// server/clips.ts — Baatcheet recordings: the owner's statement clip and the customer's reply clips of one order.
// Only owner and customer audio (never a helper or a third party). A clip is a file plus a `recordings` row, linked
// to the order's slip message; it is not part of the hash chain (no event is written or changed here).
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db } from './db.js';
import { dayLabel } from './chain.js';

export type ClipWho = 'owner' | 'customer';
export interface Clip {
  recording_id: number;
  sha256: string;
  actor: ClipWho;
  created_at: string;
  transcript: string | null;
  duration_ms: number | null;
  slip_message_id: number | null;
}

/** Owner statement clips: at most 25 s of 16 kHz mono WAV (≈ 800 KB); a little room for the header. */
export const OWNER_CLIP_MAX_BYTES = 1_000_000;

export class ClipError extends Error {
  constructor(public code: string, message: string, public next_step: string, public status = 400) { super(message); }
}

/** The order's clips that may be played: owner and customer only, oldest first. */
export function orderClips(ownerId: number, commitmentId: number): Clip[] {
  return db.prepare(`
    SELECT r.id AS recording_id, r.sha256, r.actor, r.created_at, r.transcript, r.duration_ms,
      (SELECT s.id FROM slip_messages s WHERE s.audio_recording_id = r.id AND s.owner_id = ? LIMIT 1) AS slip_message_id
    FROM recordings r JOIN commitments c ON c.id = r.commitment_id
    WHERE r.commitment_id = ? AND c.owner_id = ? AND r.actor IN ('owner', 'customer')
    ORDER BY r.created_at ASC, r.id ASC
  `).all(ownerId, commitmentId, ownerId) as Clip[];
}

/** The latest clip of one side for an order (the customer's reply, or the owner's statement). */
export function latestClip(ownerId: number, commitmentId: number, who: ClipWho): Clip | null {
  const all = orderClips(ownerId, commitmentId).filter((c) => c.actor === who);
  return all[all.length - 1] || null;
}

/** Store the owner's statement for a saved order and link it to the order's summary slip. One per order. */
export function saveOwnerClip(ownerId: number, commitmentId: number, audio: Buffer, audioDir: string, opts: { transcript?: string | null; duration_ms?: number | null; now?: string } = {}) {
  const comm = db.prepare('SELECT id FROM commitments WHERE id = ? AND owner_id = ?').get(commitmentId, ownerId);
  if (!comm) throw new ClipError('CLIP_ORDER_NOT_FOUND', 'That order was not found.', 'Open the order and try again.', 404);
  if (!audio.length || audio.length > OWNER_CLIP_MAX_BYTES) throw new ClipError('CLIP_SIZE', 'The recording is empty or too long.', 'Say the order again in under 25 seconds.');
  if (audio.subarray(0, 4).toString('ascii') !== 'RIFF' || audio.subarray(8, 12).toString('ascii') !== 'WAVE') {
    throw new ClipError('CLIP_FORMAT', 'The recording is not a WAV file.', 'Record it again from the app.');
  }
  const existing = db.prepare("SELECT id FROM recordings WHERE commitment_id = ? AND actor = 'owner' LIMIT 1").get(commitmentId) as { id: number } | undefined;
  if (existing) throw new ClipError('CLIP_EXISTS', 'This order already has your statement.', 'Play it on the order\'s Baatcheet slip.', 409);
  const sha256 = crypto.createHash('sha256').update(audio).digest('hex');
  const filePath = path.join(audioDir, `${sha256}.wav`);
  fs.writeFileSync(filePath, audio);
  const now = opts.now || new Date().toISOString();
  const transcript = opts.transcript ? String(opts.transcript).slice(0, 500) : null;
  const ms = Number(opts.duration_ms) > 0 ? Math.round(Number(opts.duration_ms)) : Math.round(((audio.length - 44) / 32000) * 1000);
  const id = Number(db.prepare(`
    INSERT INTO recordings (commitment_id, actor, path, mime, duration_ms, sha256, transcript, consent_text, created_at)
    VALUES (?, 'owner', ?, 'audio/wav', ?, ?, ?, NULL, ?)
  `).run(commitmentId, filePath, ms, sha256, transcript, now).lastInsertRowid);
  const slip = db.prepare(`
    SELECT id FROM slip_messages WHERE owner_id = ? AND commitment_id = ? AND kind = 'order_summary' AND audio_recording_id IS NULL
    ORDER BY id ASC LIMIT 1
  `).get(ownerId, commitmentId) as { id: number } | undefined;
  if (slip) db.prepare('UPDATE slip_messages SET audio_recording_id = ? WHERE id = ?').run(id, slip.id);
  return { recording_id: id, sha256, slip_message_id: slip?.id ?? null, duration_ms: ms };
}

/** IST calendar day and time of a stored UTC time, for spoken lines ("10 Dec, 4:12 PM"). */
export function clipWhen(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  const ist = new Date(t.getTime() + 330 * 60_000);
  const h = ist.getUTCHours();
  const m = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${dayLabel(ist.toISOString().slice(0, 10))}, ${((h + 11) % 12) + 1}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

/** The spoken line for a play request: code-made, from the stored times only. */
export function playLine(lang: 'hi' | 'en', name: string, who: ClipWho, clip: Clip | null): string {
  if (!clip) {
    if (who === 'customer') return lang === 'en' ? `${name} has no recorded reply yet.` : `${name} ka koi recorded jawab abhi nahi hai.`;
    return lang === 'en' ? `There is no recording of your statement for ${name}'s order.` : `${name} ke order par aapki recording nahi hai.`;
  }
  const when = clipWhen(clip.created_at);
  if (who === 'customer') return lang === 'en' ? `Playing ${name}'s reply from ${when}.` : `${name} ka jawab chala rahi hoon, ${when} ka.`;
  return lang === 'en' ? `Playing your statement for ${name}'s order, from ${when}.` : `${name} ke order par aapki baat chala rahi hoon, ${when} ki.`;
}
