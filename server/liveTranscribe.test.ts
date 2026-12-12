import { describe, it, expect } from 'vitest';
import { wavToPcm16k, liveTranscribe } from './liveTranscribe.js';

function wav(rate: number, ch: number, frames: number, value = 1000): Buffer {
  const data = Buffer.alloc(frames * ch * 2);
  for (let i = 0; i < frames * ch; i++) data.writeInt16LE(value, i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'ascii'); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8, 'ascii');
  h.write('fmt ', 12, 'ascii'); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(ch, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * ch * 2, 28); h.writeUInt16LE(ch * 2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36, 'ascii'); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

describe('wavToPcm16k (speed fix 4: WAV → 16 kHz mono PCM16, in memory)', () => {
  it('24 kHz mono, 1 s → 16,000 samples, values kept', () => {
    const out = wavToPcm16k(wav(24000, 1, 24000, 1234))!;
    expect(out.length).toBe(32000);
    expect(out.readInt16LE(200)).toBe(1234);
  });
  it('48 kHz stereo, 0.5 s → 8,000 mono samples', () => {
    expect(wavToPcm16k(wav(48000, 2, 24000))!.length).toBe(16000);
  });
  it('not a WAV, or not 16-bit PCM → null (the audio path is used)', () => {
    expect(wavToPcm16k(Buffer.from('OggS not a wav file at all, just bytes........'))).toBeNull();
    const w = wav(16000, 1, 100); w.writeUInt16LE(8, 34);
    expect(wavToPcm16k(w)).toBeNull();
  });
  it('no key → NO_KEY at once, no socket', async () => {
    const r = await liveTranscribe(Buffer.alloc(32000), { env: {} as NodeJS.ProcessEnv });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('NO_KEY');
  });
});
