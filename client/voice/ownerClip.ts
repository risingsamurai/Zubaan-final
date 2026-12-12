// client/voice/ownerClip.ts — the owner's last spoken command, kept in memory only (16 kHz PCM, at most 25 s).
// Used for the order "statement" clip on the Baatcheet slip: it is uploaded only after the owner's yes saved a new
// order, and dropped otherwise. Never used for anyone else's voice (her own audio is not recorded: chunks that arrive
// while she is speaking do not open or extend the owner's segment). Plain TypeScript; no DOM.

export const CLIP_RATE = 16000;
const RING_SECONDS = 25;
const LEAD_MS = 300;
const TAIL_MS = 400;

export class OwnerClipRing {
  private chunks: Array<{ start: number; pcm: Int16Array }> = [];
  private total = 0;          // samples seen since the mic started
  private segStart = -1;      // first voiced sample of the owner's current segment
  private segEnd = -1;        // last voiced sample
  private open = false;       // a segment is being spoken (a tool call or her reply closes it)
  private segEndAt = 0;       // wall time of the last voiced chunk
  private herEnd = 0;         // end of her last audio chunk (the lead-in never reaches back into it)
  private herFrom = -1;       // first sample of her audio after the segment (the clip stops there: owner audio only)
  private segFloor = 0;       // where her audio last ended when this segment began

  /** One mic chunk. voiced = the owner's voice is in it; herAudio = her reply is playing (not the owner). */
  push(pcm: Int16Array, voiced: boolean, herAudio: boolean, now = Date.now()) {
    const start = this.total;
    this.chunks.push({ start, pcm });
    this.total += pcm.length;
    if (voiced && !herAudio) {
      if (!this.open) { this.open = true; this.segStart = start; this.segFloor = this.herEnd; }
      this.segEnd = this.total;
      this.segEndAt = now;
      this.herFrom = -1;
    } else if (herAudio && this.herFrom < 0 && this.segEnd >= 0) this.herFrom = start;
    if (herAudio) this.herEnd = this.total;
    const keepFrom = this.total - RING_SECONDS * CLIP_RATE - CLIP_RATE; // one spare second for the lead-in
    while (this.chunks.length && this.chunks[0].start + this.chunks[0].pcm.length < keepFrom) this.chunks.shift();
  }

  /** The owner finished a command (a tool call arrived, or she started to answer): the next voice starts a new one. */
  close() { this.open = false; }

  /** The owner's last segment (with a short lead-in and tail), or null when there is none, it is under 0.4 s, or it
   *  ended more than maxAgeMs ago (a typed command never gets an older spoken one). */
  last(maxAgeMs = 10_000, now = Date.now()): { pcm: Int16Array; ms: number } | null {
    if (this.segStart < 0 || this.segEnd <= this.segStart) return null;
    if (now - this.segEndAt > maxAgeMs) return null;
    const lead = Math.round((LEAD_MS / 1000) * CLIP_RATE);
    const tail = Math.round((TAIL_MS / 1000) * CLIP_RATE);
    let from = Math.max(0, this.segFloor, this.segStart - lead);
    const to = Math.min(this.total, this.segEnd + tail, this.herFrom >= 0 ? this.herFrom : Infinity);
    if (to - from > RING_SECONDS * CLIP_RATE) from = to - RING_SECONDS * CLIP_RATE; // keep the end of a long turn
    if (to - from < 0.4 * CLIP_RATE) return null;
    const out = new Int16Array(to - from);
    let filled = false;
    for (const c of this.chunks) {
      const a = Math.max(from, c.start);
      const b = Math.min(to, c.start + c.pcm.length);
      if (b <= a) continue;
      out.set(c.pcm.subarray(a - c.start, b - c.start), a - from);
      filled = true;
    }
    if (!filled) return null;
    return { pcm: out, ms: Math.round(((to - from) / CLIP_RATE) * 1000) };
  }

  /** test diagnostics only: where the last segment is (no audio) */
  debug() { return { total: this.total, segStart: this.segStart, segEnd: this.segEnd, ageMs: this.segEndAt ? Date.now() - this.segEndAt : -1, herFrom: this.herFrom, open: this.open }; }

  reset() { this.chunks = []; this.total = 0; this.segStart = -1; this.segEnd = -1; this.open = false; this.segEndAt = 0; this.herFrom = -1; this.herEnd = 0; this.segFloor = 0; }
}

/** 16-bit mono PCM → a WAV file. */
export function pcm16ToWav(pcm: Int16Array, rate = CLIP_RATE): Uint8Array {
  const bytes = pcm.length * 2;
  const buf = new ArrayBuffer(44 + bytes);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, bytes, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, pcm[i], true);
  return new Uint8Array(buf);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The one ring of this page (the Live engine writes it; the app reads it when an order is proposed). */
export const ownerClipRing = new OwnerClipRing();
