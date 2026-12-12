// scripts/make-voice-note-fixtures.ts — SYNTHETIC voice-note fixtures (Gemini TTS; never a real person's voice).
// The key is read from server/.env inside this process and never printed. Writes scripts/fixtures/voice-notes/*.wav,
// then tries an .ogg (Opus) copy of the Hindi note through Chromium's MediaRecorder; if Chromium cannot record
// audio/ogg it says so (a webm file is never renamed to .ogg).
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');
dotenv.config({ path: path.join(root, 'server', '.env') });
const OUT = path.join(root, 'scripts', 'fixtures', 'voice-notes');
export const FIXTURES: Record<string, string> = {
  'hi-meena': 'नमस्ते भैया, मैं मीना जोशी बोल रही हूँ। मुझे दो ब्लाउज़ सिलवाने हैं, नीले रंग के, साइज़ अड़तीस। एक का छह सौ रुपये ठीक है। शुक्रवार तक चाहिए।',
  'en-kavita': 'Hi, this is Kavita Rao. I need two school uniforms for my kids, eighteen hundred rupees for both. Please have them ready by next Monday.',
  'kn-priya': 'ನಮಸ್ಕಾರ, ನಾನು ಪ್ರಿಯಾ ನಾಯರ್. ನನಗೆ ಒಂದು ಲೆಹೆಂಗಾ ಬೇಕು, ಒಂಬತ್ತು ಸಾವಿರ ರೂಪಾಯಿ. ನಾಳೆ ಬೇಕು.',
  'ta-suresh': 'வணக்கம், நான் சுரேஷ் ஐயர். எனக்கு இரண்டு சட்டைகள் வேண்டும், ஒவ்வொன்றும் எண்ணூறு ரூபாய்.',
};

async function main() {
  const { geminiSpeak } = await import('../server/providers/geminiTts.js');
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, text] of Object.entries(FIXTURES)) {
    const r = await geminiSpeak(text);
    if (r.ok) { fs.writeFileSync(path.join(OUT, `${name}.wav`), r.wav); console.log(`  ${name}.wav ${r.wav.length} bytes`); }
    else console.log(`  ${name}: TTS failed (${r.code})`);
  }
  const src = path.join(OUT, 'hi-meena.wav');
  if (!fs.existsSync(src)) return;
  const args = ['--autoplay-policy=no-user-gesture-required'];
  const browser = await chromium.launch({ channel: 'chrome', args }).catch(() => chromium.launch({ args }));
  const page = await browser.newPage();
  await page.goto('about:blank');
  const b64 = fs.readFileSync(src).toString('base64');
  const out = await page.evaluate(async (wavB64: string) => {
    if (!(window as any).MediaRecorder?.isTypeSupported('audio/ogg;codecs=opus')) return { ok: false, why: 'MediaRecorder cannot record audio/ogg;codecs=opus here' };
    const ctx = new AudioContext();
    const buf = await ctx.decodeAudioData(Uint8Array.from(atob(wavB64), (c) => c.charCodeAt(0)).buffer);
    const dest = ctx.createMediaStreamDestination();
    const node = ctx.createBufferSource(); node.buffer = buf; node.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/ogg;codecs=opus' });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const done = new Promise<void>((ok) => { rec.onstop = () => ok(); });
    rec.start(); node.start(); node.onended = () => rec.stop();
    await done;
    const ab = await new Blob(parts, { type: 'audio/ogg' }).arrayBuffer();
    let s = ''; new Uint8Array(ab).forEach((x) => { s += String.fromCharCode(x); });
    return { ok: true, b64: btoa(s) };
  }, b64);
  await browser.close();
  if (out.ok && (out as any).b64) { const bytes = Buffer.from((out as any).b64, 'base64'); fs.writeFileSync(path.join(OUT, 'hi-meena-whatsapp.ogg'), bytes); console.log(`  hi-meena-whatsapp.ogg ${bytes.length} bytes (OggS: ${bytes.subarray(0, 4).toString() === 'OggS'})`); }
  else console.log(`  .ogg not made: ${(out as any).why}`);
}
main();
