// server/providers/geminiTts.ts — Gemini text-to-speech for the owner's spoken replies.
// Voice: "Leda" (Gemini's prebuilt voice described as "Youthful"), a young female voice.
// The key stays on the server; the browser only receives WAV bytes. Only Zubaan's own reply lines
// are sent (never customer audio or customer-link data). Any failure returns null and the
// browser falls back to its own female voice.

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_TTS_MODEL = process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts';
export const GEMINI_TTS_VOICE = process.env.GEMINI_TTS_VOICE || 'Leda';
const TIMEOUT_MS = 8000;

/** Wrap headerless 16-bit mono PCM in a WAV header. */
export function pcmToWav(pcm: Buffer, sampleRate = 24000): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Request bodies to try, documented form first (voiceConfig.voice), then the older prebuilt form. */
export function ttsBodies(text: string) {
  const contents = [{ role: 'user', parts: [{ text }] }];
  return [
    { contents, generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice: GEMINI_TTS_VOICE } } } },
    { contents, generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: GEMINI_TTS_VOICE } } } } },
  ];
}

export type TtsResult = { ok: true; wav: Buffer } | { ok: false; code: string; status?: number };

export async function geminiSpeak(text: string): Promise<TtsResult> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { ok: false, code: 'TTS_NO_KEY' };
  const clean = String(text || '').slice(0, 600);
  if (!clean.trim()) return { ok: false, code: 'TTS_EMPTY' };
  let last: TtsResult = { ok: false, code: 'TTS_FAILED' };
  for (const body of ttsBodies(clean)) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const r = await fetch(`${BASE}/models/${GEMINI_TTS_MODEL}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (!r.ok) {
        last = { ok: false, code: r.status === 429 ? 'TTS_RATE_LIMIT' : 'TTS_UPSTREAM', status: r.status };
        if (r.status === 400) continue; // try the other body shape
        return last;
      }
      const j = (await r.json()) as any;
      const part = (j?.candidates?.[0]?.content?.parts || []).find((p: any) => p?.inlineData?.data);
      if (!part) return { ok: false, code: 'TTS_EMPTY_AUDIO' };
      const bytes = Buffer.from(part.inlineData.data, 'base64');
      const isWav = bytes.subarray(0, 4).toString('ascii') === 'RIFF';
      const rate = Number(String(part.inlineData.mimeType || '').match(/rate=(\d+)/)?.[1]) || 24000;
      return { ok: true, wav: isWav ? bytes : pcmToWav(bytes, rate) };
    } catch (e: any) {
      last = { ok: false, code: e?.name === 'AbortError' ? 'TTS_TIMEOUT' : 'TTS_NETWORK' };
      return last;
    } finally {
      clearTimeout(timer);
    }
  }
  return last;
}
