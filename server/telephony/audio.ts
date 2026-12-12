// server/telephony/audio.ts — phone audio <-> Gemini Live audio. Nothing here is stored.
// Twilio Media Streams: 8 kHz, 8-bit mu-law, mono, base64.  Gemini Live: in 16 kHz PCM16 LE, out 24 kHz PCM16 LE.

const BIAS = 0x84;
const CLIP = 32635;

/** G.711 mu-law byte -> 16-bit linear sample. */
export function mulawToLinear(u: number): number {
  u = ~u & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = ((mantissa << 3) + BIAS) << exponent;
  sample -= BIAS;
  return sign ? -sample : sample;
}

/** 16-bit linear sample -> G.711 mu-law byte. */
export function linearToMulaw(sample: number): number {
  let s = Math.max(-32768, Math.min(32767, Math.round(sample)));
  const sign = s < 0 ? 0x80 : 0;
  if (sign) s = -s;
  if (s > CLIP) s = CLIP;
  s += BIAS;
  let exponent = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exponent > 0; mask >>= 1) exponent--;
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

export function mulawDecode(buf: Buffer): Int16Array {
  const out = new Int16Array(buf.length);
  for (let i = 0; i < buf.length; i++) out[i] = mulawToLinear(buf[i]);
  return out;
}

export function mulawEncode(pcm: Int16Array): Buffer {
  const out = Buffer.alloc(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = linearToMulaw(pcm[i]);
  return out;
}

/**
 * Resample mono PCM16. Upsampling: linear interpolation. Downsampling: average over each output
 * sample's window first (a simple low-pass so 24 kHz speech does not alias into the 8 kHz phone band).
 */
export function resample(input: Int16Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate === toRate || input.length === 0) return input.slice();
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLen);
  if (ratio > 1) {
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = start; j < end; j++) sum += input[j];
      out[i] = Math.round(sum / Math.max(1, end - start));
    }
  } else {
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const j = Math.floor(pos);
      const frac = pos - j;
      const a = input[j];
      const b = j + 1 < input.length ? input[j + 1] : a;
      out[i] = Math.round(a + (b - a) * frac);
    }
  }
  return out;
}

export function pcm16FromBuffer(buf: Buffer): Int16Array {
  const n = Math.floor(buf.length / 2);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = buf.readInt16LE(i * 2);
  return out;
}

export function pcm16ToBuffer(pcm: Int16Array): Buffer {
  const buf = Buffer.alloc(pcm.length * 2);
  for (let i = 0; i < pcm.length; i++) buf.writeInt16LE(pcm[i], i * 2);
  return buf;
}

/** Twilio media payload (base64 mu-law 8k) -> base64 PCM16 16k for Gemini Live. */
export function phoneToGemini(payloadB64: string): string {
  return pcm16ToBuffer(resample(mulawDecode(Buffer.from(payloadB64, 'base64')), 8000, 16000)).toString('base64');
}

/** Gemini Live audio (base64 PCM16 24k) -> base64 mu-law 8k for Twilio. */
export function geminiToPhone(pcmB64: string): string {
  return mulawEncode(resample(pcm16FromBuffer(Buffer.from(pcmB64, 'base64')), 24000, 8000)).toString('base64');
}
