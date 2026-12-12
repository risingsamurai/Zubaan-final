// The owner's spoken order is kept in memory only, and only the owner's own segment (not her audio, not an older turn).
import { describe, it, expect } from 'vitest';
import { OwnerClipRing, pcm16ToWav, CLIP_RATE } from '../client/voice/ownerClip.js';

const chunk = (ms: number, v = 1000) => new Int16Array(Math.round((ms / 1000) * CLIP_RATE)).fill(v);

describe('OwnerClipRing', () => {
  it('the last owner segment with a short lead-in and tail; her audio is never in it', () => {
    const r = new OwnerClipRing();
    const t = 1_000_000;
    r.push(chunk(1000, 0), false, false, t);            // silence
    r.push(chunk(2000, 500), true, false, t + 2000);    // the owner speaks 2 s
    r.close();                                          // tool call
    r.push(chunk(1000, 900), true, true, t + 3000);     // her reply plays (echo): not the owner
    const c = r.last(10_000, t + 3000)!;
    expect(c.ms).toBe(2000 + 300);                      // the lead-in; the tail stops where her audio starts
    expect(c.pcm[Math.round(0.3 * CLIP_RATE) + 10]).toBe(500);
    expect(c.pcm.some((x) => x === 900)).toBe(false);   // none of her audio
  });
  it('silence after the owner gives a 400 ms tail', () => {
    const r = new OwnerClipRing();
    r.push(chunk(1000, 7), true, false, 0);
    r.push(chunk(1000, 0), false, false, 1000);
    expect(r.last(10_000, 1000)!.ms).toBe(1000 + 400);
  });
  it('the lead-in never reaches back into her audio', () => {
    const r = new OwnerClipRing();
    r.push(chunk(1000, 9), false, true, 0);             // she speaks
    r.push(chunk(1000, 3), true, false, 1000);          // the owner starts right after
    const c = r.last(10_000, 1000)!;
    expect(c.pcm.some((x) => x === 9)).toBe(false);
    expect(c.ms).toBe(1000);
  });
  it('a typed command never gets an older spoken one (max age); nothing before any speech', () => {
    const r = new OwnerClipRing();
    expect(r.last()).toBeNull();
    r.push(chunk(1000), true, false, 0);
    expect(r.last(10_000, 20_000)).toBeNull();
  });
  it('a new segment after close() replaces the old one; at most 25 s', () => {
    const r = new OwnerClipRing();
    r.push(chunk(1000, 1), true, false, 0); r.close();
    r.push(chunk(500, 0), false, false, 1000);
    r.push(chunk(30_000, 2), true, false, 31_000);
    const c = r.last(10_000, 31_000)!;
    expect(c.ms).toBe(25_000);
    expect(c.pcm[c.pcm.length - 1]).toBe(2);
  });
  it('WAV header for 16 kHz mono 16-bit', () => {
    const w = pcm16ToWav(new Int16Array(16000));
    const s = (a: number, b: number) => String.fromCharCode(...w.subarray(a, b));
    expect(s(0, 4)).toBe('RIFF'); expect(s(8, 12)).toBe('WAVE'); expect(w.length).toBe(44 + 32000);
    expect(new DataView(w.buffer).getUint32(24, true)).toBe(16000);
  });
});
