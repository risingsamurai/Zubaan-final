// scripts/test-live-voice-mock.ts — the Gemini Live path in a real browser against a MOCK Gemini socket
// (Playwright routeWebSocket). No key and no network: the token route and the Live WebSocket are faked.
// Checks Zubaan's rules on the Live path:
//   1. The browser sends the locked setup (gemini-3.8-live, Aoede, hi-IN for speech and transcription).
//   2. The owner's words (inputTranscription) go to Zubaan's pipeline when Gemini calls owner_turn,
//      and the reply goes back as the toolResponse "say" (the template line), which Gemini then speaks.
//   3. Audio Gemini sends without being asked is dropped; thought parts are never shown.
//   4. A transcript in another script (Urdu) is never run; the fixed "didn't get that" line is said.
//   5. A write still needs "haan": proposal -> waiting for haan -> nothing saved -> "haan" -> saved.
//   6. If Gemini says a different number than the line, the line is said again in the device voice.
//   7. When the socket drops, the session carries on with the browser voice.
// Needs the server running (default http://localhost:4000, or BASE_URL=...).
import { chromium, type Page, type WebSocketRoute } from 'playwright';
import { buildBrowserLiveSetup } from '../shared/liveVoice.js';

const BASE = process.env.BASE_URL || 'http://localhost:4000';
const MOCK_WS = 'wss://live.mock.invalid/ws';
let failures = 0;

function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const silenceB64 = Buffer.alloc(2400 * 2).toString('base64'); // 0.1 s of 24 kHz silence

async function main() {
  await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'classic' }) });

  let browser;
  try {
    browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  } catch {
    browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  }
  const context = await browser.newContext({ permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  await page.addInitScript(() => { (window as any).__zubaanSpokenLog = []; });
  page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
  const warnings: string[] = [];
  page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });

  // Fake token: same shape as /api/voice/live-token, pointing at the mock socket.
  await page.route('**/api/voice/live-token', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({ json: { token: 'auth_tokens/mock', model: 'gemini-3.8-live', voice: 'Aoede', lang: body.lang, wsUrl: MOCK_WS, setup: buildBrowserLiveSetup({ lang: body.lang }), expiresAt: '' } });
  });

  // Mock Gemini Live.
  let socket: WebSocketRoute | null = null;
  let setupFrame: any = null;
  let tokenInUrl = '';
  let audioFrames = 0;
  const says: string[] = [];
  let mutateNumbers = false;
  const speakBack = (text: string) => {
    if (!socket || !text) return;
    socket.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: silenceB64 } }] } } }));
    socket.send(JSON.stringify({ serverContent: { outputTranscription: { text: mutateNumbers ? `${text} 7777` : text } } }));
    socket.send(JSON.stringify({ serverContent: { turnComplete: true } }));
  };
  await page.routeWebSocket(/live\.mock\.invalid/, (ws) => {
    socket = ws;
    tokenInUrl = ws.url();
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw));
      if (m.setup) { setupFrame = m.setup; ws.send(JSON.stringify({ setupComplete: {} })); return; }
      if (m.realtimeInput?.audio) { audioFrames++; return; }
      if (m.toolResponse) {
        const say = String(m.toolResponse.functionResponses?.[0]?.response?.say ?? '');
        says.push(say);
        speakBack(say);
        return;
      }
      const t = m.clientContent?.turns?.[0]?.parts?.[0]?.text;
      if (typeof t === 'string' && t.startsWith('SAY:')) {
        const say = t.slice(4).trim();
        says.push(say);
        speakBack(say);
      }
    });
  });

  let turn = 0;
  const ownerSays = async (text: string, waitMs = 2500) => {
    socket!.send(JSON.stringify({ serverContent: { inputTranscription: { text } } }));
    socket!.send(JSON.stringify({ toolCall: { functionCalls: [{ id: `c${++turn}`, name: 'owner_turn', args: {} }] } }));
    await page.waitForTimeout(waitMs);
  };
  const pillState = () => page.locator('[data-pill-state]').getAttribute('data-pill-state').catch(() => null);
  const pillEngine = () => page.locator('[data-pill-state]').getAttribute('data-pill-engine').catch(() => null);

  await page.goto(BASE);
  await page.waitForFunction(() => Boolean((window as any).__zubaanLive), null, { timeout: 15000 });
  await page.waitForTimeout(500);

  console.log('\n[1] Session opens on Gemini Live with the locked setup');
  await page.keyboard.press('Control+Space');
  for (let i = 0; i < 20 && (await pillEngine()) !== 'live'; i++) await page.waitForTimeout(250);
  check('pill engine is Gemini', (await pillEngine()) === 'live', String(await pillEngine()));
  check('token passed as access_token', tokenInUrl.includes('access_token=auth_tokens%2Fmock'), tokenInUrl);
  check('model gemini-3.8-live', setupFrame?.model === 'models/gemini-3.8-live', setupFrame?.model);
  check('voice Aoede', setupFrame?.generationConfig?.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName === 'Aoede');
  check('speech language hi-IN', setupFrame?.generationConfig?.speechConfig?.languageCode === 'hi-IN');
  check('transcription language hi-IN', JSON.stringify(setupFrame?.inputAudioTranscription?.languageCodes) === '["hi-IN"]');
  await page.waitForTimeout(800);
  check('mic audio streamed as 16 kHz PCM', audioFrames > 0, `${audioFrames} frames`);

  console.log('\n[2] Owner speaks -> Zubaan decides -> Gemini says the template line');
  await ownerSays('Promise Ledger kholo');
  check('Zubaan opened the ledger', (await page.locator('[data-voice="promise-ledger-screen"]').count()) > 0);
  check('reply went back as the owner_turn "say"', says.some((s) => /Promise Ledger/i.test(s)), JSON.stringify(says));
  const lastVoice = await page.evaluate(() => (window as any).__zubaanLastVoice);
  check('spoken by the Gemini voice', lastVoice === 'gemini-live:Aoede', String(lastVoice));

  console.log('\n[3] Unrequested audio is dropped; thoughts never shown');
  const dropped0 = await page.evaluate(() => (window as any).__zubaanLive.droppedChunks);
  socket!.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ thought: true, text: 'SECRET-REASONING the owner wants' }, { inlineData: { mimeType: 'audio/pcm;rate=24000', data: silenceB64 } }] } } }));
  socket!.send(JSON.stringify({ serverContent: { turnComplete: true } }));
  await page.waitForTimeout(500);
  const dropped1 = await page.evaluate(() => (window as any).__zubaanLive.droppedChunks);
  check('unrequested audio dropped', dropped1 === dropped0 + 1, `${dropped0} -> ${dropped1}`);
  check('thought text not on screen', !(await page.content()).includes('SECRET-REASONING'));

  console.log('\n[4] Another script is never run as a command');
  const saysBefore = says.length;
  await ownerSays('پرومس لیجر بند کرو');
  check('Urdu transcript answered with "didn\'t get that"', says.slice(saysBefore).some((s) => /samajh nahi/i.test(s)), JSON.stringify(says.slice(saysBefore)));
  check('still on the ledger', (await page.locator('[data-voice="promise-ledger-screen"]').count()) > 0);

  console.log('\n[5] A write still needs "haan"');
  const before = (await (await fetch(`${BASE}/api/commitments`)).json()).length;
  await ownerSays('Livetest ji, do hazaar ka, ek hazaar advance', 3500);
  let st = await pillState();
  for (let i = 0; i < 10 && st !== 'waiting-haan'; i++) { await page.waitForTimeout(300); st = await pillState(); }
  check('pill shows waiting for haan', st === 'waiting-haan', String(st));
  check('nothing saved yet', (await (await fetch(`${BASE}/api/commitments`)).json()).length === before);
  await ownerSays('haan', 3500);
  check('saved after "haan"', (await (await fetch(`${BASE}/api/commitments`)).json()).length === before + 1);

  console.log('\n[6] A changed number is said again in the device voice');
  mutateNumbers = true;
  warnings.length = 0;
  await ownerSays('Promise Ledger kholo', 3000);
  check('mismatch caught and line re-said', warnings.some((w) => /changed a number/.test(w)), warnings.join(' | '));
  mutateNumbers = false;

  console.log('\n[7] Socket drops -> browser voice carries on');
  await socket!.close({ code: 1011, reason: 'mock drop' });
  for (let i = 0; i < 12 && (await pillEngine()) !== 'browser'; i++) await page.waitForTimeout(250);
  check('pill engine fell back to the browser voice', (await pillEngine()) === 'browser', String(await pillEngine()));
  await page.evaluate(() => (window as any).__zubaanRecognizer?.feedFinal('peeche jao', 0.95));
  await page.waitForTimeout(1500);
  check('commands still work', (await page.locator('[data-voice="promise-ledger-screen"]').count()) === 0);

  await page.locator('[data-voice="voice-pill-end"]').click().catch(() => {});
  await browser.close();
  if (failures) {
    console.log(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log('\n✓ LIVE VOICE (MOCK) PASSED');
}

main().catch((e) => { console.error(e); process.exit(1); });
