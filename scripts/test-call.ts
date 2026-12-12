// scripts/test-call.ts — Zubaan Phone Karega end to end in the browser, with MOCKED Twilio and MOCKED Gemini Live.
// Nothing is dialled: TWILIO_API_BASE points at a local HTTP mock that, like Twilio, opens the media-stream
// WebSocket to the app and posts signed status callbacks; GEMINI_LIVE_URL points at a local Live mock.
// A real call needs real credentials and a phone: `npm run call:test -- <number> --haan` (hand test).
import { chromium, type Page } from 'playwright';
import http from 'http';
import crypto from 'crypto';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4310;
const BASE = `http://localhost:${PORT}`;
const PUBLIC = 'https://zubaan-call-test.example';
const SID = 'ACtest0000000000000000000000000000';
const AUTH = 'test-auth-token-not-real';
let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function say(page: Page, text: string, waitMs = 1800) {
  await page.evaluate((t) => (window as any).__zubaanRecognizer?.feedFinal(t, 0.95), text);
  await page.waitForTimeout(waitMs);
}
const api = async (p: string, init?: RequestInit) => (await fetch(BASE + p, init)).json();
const postJson = (p: string, body: unknown) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const sign = (url: string, params: Record<string, string>) => crypto.createHmac('sha1', AUTH).update(Object.keys(params).sort().reduce((a, k) => a + k + params[k], url)).digest('base64');
function mulawTone(n: number) { return Buffer.alloc(n, 0xff).toString('base64'); }
function pcmTone(n: number) { const b = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(6000 * Math.sin(i / 8)), i * 2); return b.toString('base64'); }

// ── mock Gemini Live ──
const live = { setup: null as any, toolReplies: [] as any[] };
const liveServer = new WebSocketServer({ port: 0 });
liveServer.on('connection', (ws, req) => {
  live.setup = { url: req.url };
  let frames = 0;
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.setup) { live.setup.msg = m.setup; ws.send(JSON.stringify({ setupComplete: {} })); return; }
    if (m.clientContent) {
      ws.send(JSON.stringify({ serverContent: { outputTranscription: { text: 'Namaste, main Ramesh Cloth Store ki AI sahayak bol rahi hoon. Kapda kab aayega?' } } }));
      ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcmTone(2400) } }] } } }));
      return;
    }
    if (m.realtimeInput?.audio && ++frames === 3) {
      ws.send(JSON.stringify({ serverContent: { inputTranscription: { text: 'parson aa jayega bhai' } } }));
      ws.send(JSON.stringify({ toolCall: { functionCalls: [{ id: 'a1', name: 'record_answer', args: { answer_text: 'parson aa jayega bhai' } }] } }));
      return;
    }
    if (m.toolResponse) {
      const r = m.toolResponse.functionResponses[0];
      live.toolReplies.push(r);
      if (r.name === 'record_answer') {
        ws.send(JSON.stringify({ serverContent: { outputTranscription: { text: 'Dhanyavaad, namaste.' } } }));
        ws.send(JSON.stringify({ toolCall: { functionCalls: [{ id: 'a2', name: 'end_call', args: {} }] } }));
      }
    }
  });
});

// ── mock Twilio REST: acts like Twilio after a Create Call ──
const twilio = { creates: [] as Array<{ auth: string; params: URLSearchParams }>, hangups: [] as string[], mediaOut: 0, marks: 0 };
const twilioServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const params = new URLSearchParams(body);
    const m = req.url?.match(/\/Accounts\/([^/]+)\/Calls(?:\/([^/.]+))?\.json$/);
    if (!m) { res.writeHead(404); res.end('{}'); return; }
    if (m[2]) { twilio.hangups.push(m[2]); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ sid: m[2], status: 'completed' })); return; }
    twilio.creates.push({ auth: String(req.headers.authorization || ''), params });
    const sid = `CA${String(twilio.creates.length).padStart(32, '0')}`;
    res.writeHead(201, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ sid, status: 'queued' }));
    void actLikeTwilio(sid, params);
  });
});

async function postStatus(callbackUrl: string, sid: string, status: string) {
  const params = { CallSid: sid, CallStatus: status, AccountSid: SID };
  await fetch(callbackUrl.replace(PUBLIC, BASE), {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': sign(callbackUrl, params) }, body: new URLSearchParams(params).toString(),
  });
}

async function actLikeTwilio(sid: string, p: URLSearchParams) {
  const cb = p.get('StatusCallback') || '';
  const twiml = p.get('Twiml') || '';
  await sleep(300);
  await postStatus(cb, sid, 'ringing');
  await sleep(1200);
  await postStatus(cb, sid, 'in-progress');
  const url = (twiml.match(/<Stream url="([^"]+)"/) || [])[1] || '';
  const callId = (twiml.match(/name="call_id" value="(\d+)"/) || [])[1];
  const key = (twiml.match(/name="key" value="([^"]+)"/) || [])[1];
  const ws = new WebSocket(url.replace(`wss://${new URL(PUBLIC).host}`, `ws://localhost:${PORT}`));
  ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.event === 'media') twilio.mediaOut++; });
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ event: 'connected', protocol: 'Call', version: '1.0.0' }));
  ws.send(JSON.stringify({ event: 'start', sequenceNumber: '1', streamSid: 'MZtest', start: { streamSid: 'MZtest', callSid: sid, accountSid: SID, tracks: ['inbound'], customParameters: { call_id: callId, key }, mediaFormat: { encoding: 'audio/x-mulaw', sampleRate: 8000, channels: 1 } } }));
  const timer = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ event: 'media', streamSid: 'MZtest', media: { track: 'inbound', payload: mulawTone(160) } })); }, 300);
  ws.on('close', () => { clearInterval(timer); void postStatus(cb, sid, 'completed'); });
}

async function main() {
  await new Promise<void>((r) => twilioServer.listen(0, '127.0.0.1', () => r()));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-call-'));
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], {
    cwd: path.join(root, 'server'),
    env: {
      ...process.env, ZUBAAN_VOICE_MODE: 'hybrid', PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, PUBLIC_BASE_URL: PUBLIC,
      GEMINI_API_KEY: 'mock-key-not-real', GEMINI_API_BASE: 'http://127.0.0.1:9', GEMINI_LIVE_URL: `ws://127.0.0.1:${(liveServer.address() as any).port}/live`,
      CALL_PROVIDER: 'twilio', TWILIO_ACCOUNT_SID: SID, TWILIO_AUTH_TOKEN: AUTH, TWILIO_FROM_NUMBER: '+15005550006',
      TWILIO_API_BASE: `http://127.0.0.1:${(twilioServer.address() as any).port}`, CALL_ALLOWLIST: '+919876500001',
    },
    stdio: 'ignore',
  });
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    await postJson('/api/config', { brain_mode: 'classic' });
    const setup = await api('/api/calls/setup');
    check('setup reports ready with mocked credentials', setup.ready === true, JSON.stringify(setup.missing));
    await postJson('/api/contacts', { name: 'Gupta Supplier', phone: '98765 00001', role: 'supplier', language: 'hi' });
    await postJson('/api/contacts', { name: 'Anil', phone: '98765 00009', role: 'karigar', language: 'hi' });
    await postJson('/api/dependencies', { name: 'Kapda', expected_date: '2026-01-01', supplier: 'Gupta Supplier' });

    const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
    const ctx = await browser.newContext({ permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
    await page.addInitScript(() => { (window as any).__zubaanSpokenLog = []; });
    await page.goto(BASE);
    await page.evaluate(() => localStorage.setItem('zubaan.lang', 'hi-IN'));
    await page.reload();
    await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
    const card = page.locator('[data-testid="call-card"]');
    const spoken = async () => (await page.evaluate(() => (window as any).__zubaanSpokenLog || [])).map((x: any) => (typeof x === 'string' ? x : x.text || '')).join(' | ');

    console.log('\n[1] Allowlist: a saved contact not on CALL_ALLOWLIST is refused (no dial)');
    await say(page, 'Anil ko phone karke batao kal jaldi aana', 2000);
    check('error card shows CALL_NOT_ALLOWED', (await card.getAttribute('data-status')) === 'error' && (await page.locator('[data-testid="call-error"]').innerText()).includes('CALL_NOT_ALLOWED'));
    check('WhatsApp fallback offered', ((await page.locator('[data-voice="call-fallback-wa"]').getAttribute('href')) || '').startsWith('https://wa.me/919876500009'));
    check('nothing dialled', twilio.creates.length === 0);
    await page.click('[data-voice="call-close"]');

    console.log('\n[2] "Supplier ko phone karke pucho kapda kab aayega" -> read-back, waits for "haan"');
    await say(page, 'Supplier ko phone karke pucho kapda kab aayega', 2500);
    check('card is waiting for "haan"', (await card.getAttribute('data-status')) === 'planned');
    check('read-back spoken with name, masked number, question', /Gupta Supplier \(…0001\).*kapda kab aayega.*Haan boliye/.test(await spoken()));
    check('nothing dialled before "haan"', twilio.creates.length === 0);

    console.log('\n[3] "haan" -> Twilio Create Call (mocked) -> live card from SSE');
    await say(page, 'haan', 2000);
    const c = twilio.creates[0];
    check('Create Call sent once', twilio.creates.length === 1);
    check('Basic auth with account SID + auth token', c?.auth === 'Basic ' + Buffer.from(`${SID}:${AUTH}`).toString('base64'));
    check('To/From/TimeLimit/StatusCallback', c?.params.get('To') === '+919876500001' && c?.params.get('From') === '+15005550006' && Number(c?.params.get('TimeLimit')) <= 95 && c?.params.getAll('StatusCallbackEvent').length === 4);
    check('TwiML is <Connect><Stream> to the public wss URL', (c?.params.get('Twiml') || '').includes(`<Connect><Stream url="wss://${new URL(PUBLIC).host}/api/calls/stream">`));
    await page.waitForFunction(() => document.querySelector('[data-testid="call-card"]')?.getAttribute('data-status') === 'in_progress', null, { timeout: 8000 }).catch(() => {});
    check('card shows the call in progress', (await card.getAttribute('data-status')) === 'in_progress');
    check('"Call band karo" button while live', (await page.locator('[data-voice="call-hangup"]').count()) === 1);
    const timer = await page.locator('[data-testid="call-timer"]').innerText().catch(() => '');
    check('timer shows elapsed time against the 90 s limit', /^\d:\d\d \/ 1:30$/.test(timer), timer);
    check('Gemini Live: setup with only record_answer + end_call, hi-IN', JSON.stringify(live.setup?.msg?.tools?.[0]?.functionDeclarations?.map((f: any) => f.name)) === '["record_answer","end_call"]' && live.setup?.msg?.speechConfig?.languageCode === 'hi-IN');
    check('Gemini Live key passed server-side only (not in page)', /key=mock-key-not-real/.test(live.setup?.url || '') && !(await page.content()).includes('mock-key-not-real'));

    console.log('\n[4] Answer -> code parses the date -> "ChainMind update karoon?"');
    await page.waitForFunction(() => document.querySelector('[data-testid="call-card"]')?.getAttribute('data-status') === 'completed', null, { timeout: 12000 }).catch(() => {});
    check('call completed', (await card.getAttribute('data-status')) === 'completed');
    const transcript = await page.locator('[data-testid="call-transcript"]').innerText().catch(() => '');
    check('transcript starts with the AI disclosure', /^AI: Namaste, main Ramesh Cloth Store ki AI sahayak/.test(transcript), transcript.slice(0, 60));
    check('their words shown', transcript.includes('Gupta Supplier: parson aa jayega bhai'));
    check('phone got audio from Gemini (mu-law frames)', twilio.mediaOut > 0, String(twilio.mediaOut));
    await page.waitForTimeout(1500);
    const expected = new Date(Date.now() + 2 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const calls = await api('/api/calls/latest?lang=hi');
    check('answer date = parson in IST (code)', calls.call.answer_date === expected, `${calls.call.answer_date} vs ${expected}`);
    check('ChainMind question spoken', /ChainMind update karoon\? Haan boliye/.test(await spoken()));
    const depBefore = (await api('/api/dependencies')).find?.((d: any) => d.name === 'Kapda') ?? null;
    check('dependency unchanged before "haan"', !depBefore || (depBefore.status === 'needed' && String(depBefore.expected_date).startsWith('2026-01-01')), JSON.stringify(depBefore && { s: depBefore.status, e: depBefore.expected_date }));
    check('no call audio stored', !fs.existsSync(path.join(dataDir, 'audio')) || fs.readdirSync(path.join(dataDir, 'audio')).length === 0);

    console.log('\n[5] "haan" -> existing confirm path marks the part delayed with the new date');
    await say(page, 'haan', 2500);
    const deps = await api('/api/dependencies');
    const dep = Array.isArray(deps) ? deps.find((d: any) => d.name === 'Kapda') : null;
    check('Kapda delayed, expected date from the call', dep?.status === 'delayed' && dep?.expected_date === expected, JSON.stringify(dep && { s: dep.status, e: dep.expected_date }));
    const after = await api('/api/calls/latest?lang=hi');
    check('call card ripple done', after.call.ripple_status === 'done');
    check('Twilio told to hang up', twilio.hangups.length >= 1);

    console.log('\n[6] "call band karo" with no live call');
    await say(page, 'call band karo', 1500);
    check('says no call is running', /Abhi koi call nahi chal rahi/.test(await spoken()));

    await browser.close();
  } finally {
    server.kill();
    twilioServer.close();
    liveServer.close();
    await sleep(500);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* the OS cleans temp */ }
  }
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll Phone Karega checks passed (Twilio and Gemini Live mocked; no real call)');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
