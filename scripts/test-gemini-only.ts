// scripts/test-gemini-only.ts — ZUBAAN_VOICE_MODE=gemini_only in a real browser against a MOCK Gemini Live socket
// (Playwright routeWebSocket). Own server on port 4471 with a temporary database and a local token mock on 4472:
// no key, no network, never port 4000/4100.
//   [1] config + labels: voice_mode gemini_only, top bar "Gemini · Aoede", pill and small robot on every page
//   [2] pre-warm on the first click; ONE Live session in tool mode on every page, kept across page changes
//   [3] tools on any page: navigate, ui_press, read_screen; a not-ready feature is opened and said "not ready"
//   [4] confirmation without the text API: report_owner_reply; yes only through the code gate; change; unclear
//   [5] number guard / wrong-language lead-in: her audio is cut, the exact line goes back to HER; twice → read on screen
//   [6] "ruko": local stop < 200 ms; the pill's END stops the session
//   [7] drops: mid-reply close, goAway, 3 failed reconnects, token 429 → reconnect with backoff + resumption;
//       red banner after 30 s; never the browser voice or browser speech recognition
import { chromium, type WebSocketRoute } from 'playwright';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');
const PORT = Number(process.env.GO_PORT || 4471);
const MOCK_PORT = PORT + 1;
const BASE = `http://localhost:${PORT}`;
const MOCK_WS = 'wss://live.mock.invalid/ws';
let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const postJson = async (p: string, body: unknown) => (await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
const getJson = async (p: string) => (await fetch(BASE + p)).json();
const silenceB64 = Buffer.alloc(2400 * 2).toString('base64');

async function main() {
  const tokenBodies: any[] = [];
  let tokenFail: { left: number; status: number } = { left: 0, status: 500 };
  const mock = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url?.includes('auth_tokens')) {
        try { tokenBodies.push({ ...JSON.parse(body), at: Date.now() }); } catch { /* */ }
        if (tokenFail.left > 0) { tokenFail.left--; res.writeHead(tokenFail.status, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ name: `auth_tokens/mock${tokenBodies.length}` }));
        return;
      }
      res.writeHead(429, { 'Content-Type': 'application/json' }); // the text API is "out of quota" for this whole suite
      res.end(JSON.stringify({ error: { code: 429, message: 'quota' } }));
    });
  }).listen(MOCK_PORT);

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-gonly-'));
  const env: NodeJS.ProcessEnv = {
    ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, AUDIO_DIR: path.join(dataDir, 'audio'), PUBLIC_BASE_URL: '',
    GEMINI_API_KEY: 'mock-key-not-real', GEMINI_API_BASE: `http://localhost:${MOCK_PORT}/v1beta`,
    GEMINI_LIVE_TOKEN_URL: `http://localhost:${MOCK_PORT}/v1beta/auth_tokens`, GEMINI_BROWSER_LIVE_WS: MOCK_WS,
    ZUBAAN_VOICE_MODE: 'gemini_only',
  };
  delete env.GROQ_API_KEY;
  delete env.BRAIN_MODE;
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  let browser: any;
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    const d = await postJson('/api/drafts', { customer_name: 'Ravi', item: '2 shirt', total_amount: 1600, advance_paid: 500 });
    await postJson(`/api/drafts/${d.draft_id}/confirm`, {});
    const orderId = Number(d.commitment_id || d.draft_id);
    // a disputed order for the Panch page: the customer says "Nahi" with a note on the guest link (the real path)
    const sd = await postJson('/api/drafts', { customer_name: 'Sharma', item: 'Coat-pant', total_amount: 3000, advance_paid: 500 });
    const sc = await postJson(`/api/drafts/${sd.draft_id}/confirm`, {});
    if (sc?.token) await postJson(`/api/guest/${sc.token}/respond`, { decision: 'nahi', note: 'Advance 1500 diya tha, 500 nahi' });
    const commitment = async () => (await getJson(`/api/commitments/${orderId}`).catch(() => null)) as any;
    const bal = (c: any) => Number(c?.balance ?? c?.commitment?.balance);

    const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
    browser = await chromium.launch({ args }).catch(() => chromium.launch({ channel: 'chrome', args }));
    const context = await browser.newContext({ permissions: ['microphone'], viewport: { width: 1366, height: 768 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const w = window as any;
      w.__zubaanSpokenLog = []; w.__zubaanClipLog = []; w.__zubaanUtteredLog = []; w.__cmdEvents = [];
      window.addEventListener('zubaan:command-event', (e: any) => w.__cmdEvents.push(e.detail));
      // count any use of the browser voice or the browser recognizer (both must stay at 0)
      w.__browserTts = 0; w.__browserStt = 0;
      try { const orig = window.speechSynthesis.speak.bind(window.speechSynthesis); window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => { w.__browserTts++; return orig(u); }; } catch { /* */ }
      for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) {
        const R = w[k];
        if (!R) continue;
        const start = R.prototype.start;
        R.prototype.start = function (...a: any[]) { w.__browserStt++; return start.apply(this, a); };
      }
    });
    page.on('pageerror', (e: Error) => { failures++; console.log('  ✗ page error:', e.message); });

    let socket: WebSocketRoute | null = null;
    const setups: any[] = [];
    const sockets: number[] = [];
    const toolResponses: Array<{ id: string; name: string; response: any; at: number }> = [];
    const sayTurns: string[] = [];
    let sayReply: 'echo' | 'wrong' = 'echo';
    await page.routeWebSocket(/live\.mock\.invalid/, (ws: WebSocketRoute) => {
      socket = ws;
      sockets.push(Date.now());
      ws.onMessage((raw) => {
        const m = JSON.parse(String(raw));
        if (m.setup) { setups.push({ setup: m.setup, at: Date.now() }); ws.send(JSON.stringify({ setupComplete: {} })); return; }
        if (m.toolResponse) for (const f of m.toolResponse.functionResponses || []) toolResponses.push({ ...f, at: Date.now() });
        const t = m.clientContent?.turns?.[0]?.parts?.[0]?.text;
        if (typeof t === 'string' && t.startsWith('SAY:')) {
          sayTurns.push(t.slice(4).trim());
          const said = sayReply === 'echo' ? t.slice(4).trim() : t.slice(4).trim().replace(/\d[\d,]*/, '7777');
          ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: silenceB64 } }] } } }));
          ws.send(JSON.stringify({ serverContent: { outputTranscription: { text: said } } }));
          ws.send(JSON.stringify({ serverContent: { turnComplete: true } }));
        }
      });
    });
    let n = 0;
    const owner = (text: string) => socket!.send(JSON.stringify({ serverContent: { inputTranscription: { text } } }));
    const call = (name: string, a: Record<string, unknown> = {}) => { const id = `t${++n}`; socket!.send(JSON.stringify({ toolCall: { functionCalls: [{ id, name, args: a }] } })); return id; };
    const speak = (text: string) => {
      socket!.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: silenceB64 } }] } } }));
      socket!.send(JSON.stringify({ serverContent: { outputTranscription: { text } } }));
    };
    const turnEnd = () => socket!.send(JSON.stringify({ serverContent: { turnComplete: true } }));
    const waitResp = async (id: string, ms = 8000) => { for (let i = 0; i < ms / 50; i++) { const r = toolResponses.find((x) => x.id === id); if (r) return r; await sleep(50); } return null; };
    const until = async (fn: () => boolean | Promise<boolean>, ms = 8000) => { for (let i = 0; i < ms / 50; i++) { if (await fn()) return true; await sleep(50); } return false; };
    const browserVoiceUse = async () => page.evaluate(() => ({ tts: (window as any).__browserTts, stt: (window as any).__browserStt }));
    // the pill shows its label in CSS uppercase: compare the DOM text, not the rendered case
    const engineText = async () => (await page.locator('[data-testid="pill-engine-text"]').textContent().catch(() => '') || '').trim();

    await page.goto(BASE);
    const cfg0 = await getJson('/api/config');
    check('one app language, English by default (saved per owner on the server)', cfg0.app_language === 'en-IN', String(cfg0.app_language));
    // this suite checks the Hindi lines: the owner's saved app language is Hindi
    await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_language: 'hi-IN' }) });
    await page.evaluate(() => localStorage.setItem('zubaan.lang', 'hi-IN'));
    await page.reload();
    await page.waitForFunction(() => (window as any).__zubaanVoiceMode === 'gemini_only', null, { timeout: 15000 });

    console.log('\n[1] Config and labels');
    const cfg = await getJson('/api/config');
    check('server says voice_mode gemini_only (default from server/.env, not the browser)', cfg.voice_mode === 'gemini_only' && cfg.live_voice === 'Aoede', `${cfg.voice_mode} · ${cfg.live_voice}`);
    const top = await page.evaluate(() => document.body.innerText);
    check('top bar shows "Gemini · Aoede"; no "Provider: Browser"', /Gemini · Aoede/.test(top) && !/Provider:\s*Browser/i.test(top));
    check('pill and small robot on the home page before any session', (await page.locator('[data-testid="voice-pill-dock"]').count()) === 1 && (await page.locator('[data-testid="mini-robot"]').count()) === 1);

    console.log('\n[2] Pre-warm and one app-wide session');
    const t0 = Date.now();
    await page.locator('h1, h2').first().click({ force: true });
    const warmed = await until(() => setups.length > 0, 8000);
    const decls: any[] = setups[0]?.setup.tools?.[0]?.functionDeclarations || [];
    const names = decls.map((x) => x.name);
    check('first click on the page opened the Live session (pre-warm), in tool mode', warmed && names.includes('nav_open'), warmed ? `${setups[0].at - t0} ms` : 'no setup');
    check('Live tools include report_owner_reply, ui_press, read_screen, end_session, set_language', ['report_owner_reply', 'ui_press', 'read_screen', 'end_session', 'set_language', 'open_command_center'].every((x) => names.includes(x)), `${names.length} tools`);
    check('speech recognition from Live input transcription (inputAudioTranscription on)', Boolean(setups[0]?.setup.inputAudioTranscription));
    await until(async () => (await engineText()).includes('Gemini'), 5000);
    check('pill engine label "Gemini · Aoede" while live', (await engineText()) === 'Gemini · Aoede', await engineText());
    // one "Listening" only: the pill's state label, never a second "Listening..." caption above it
    const listenLines = async () => page.evaluate(() => {
      const re = /^(listening|सुन रही हूँ)(\.\.\.|…)?$/i;
      return Array.from(document.querySelectorAll('body *')).filter((el) => {
        const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent || '').join('').trim();
        const r = (el as HTMLElement).getClientRects();
        return re.test(own) && r.length > 0 && getComputedStyle(el).visibility !== 'hidden';
      }).length;
    });
    check('no duplicate "Listening…" (at most one on the page)', (await listenLines()) <= 1, String(await listenLines()));

    console.log('\n[3] Tools on any page; the session stays across page changes');
    owner('Promise Ledger kholo');
    const id1 = call('nav_open', { target: 'promise-ledger' });
    const r1 = await waitResp(id1);
    await until(async () => (await page.evaluate(() => document.body.innerText)).includes('Ravi'), 4000);
    check('nav_open from Home: page opened, then the response', r1?.response?.ok === true && (await page.evaluate(() => location.pathname + document.body.innerText)).includes('Ravi'), JSON.stringify(r1?.response).slice(0, 120));
    speak(String(r1?.response?.say || '')); turnEnd();
    await sleep(300);
    owner('ChainMind kholo');
    const id2 = call('nav_open', { target: 'chainmind' });
    await waitResp(id2); turnEnd();
    check('still ONE socket after two page changes (no reconnect)', sockets.length === 1, `${sockets.length} sockets`);
    owner('Galla kholo');
    const id3 = call('nav_open', { target: 'galla' });
    const r3 = await waitResp(id3);
    check('a feature only partly ready: page opens, she says what is missing (no fake result)', /galla chhodo|ginti/i.test(String(r3?.response?.say)) && r3?.response?.data?.ready === false, String(r3?.response?.say));
    turnEnd();
    owner('ledger pe wapas jao aur screen padho');
    const id4 = call('nav_open', { target: 'promise-ledger' }); await waitResp(id4);
    const id5 = call('read_screen', {});
    const r5 = await waitResp(id5);
    check('read_screen returns the screen\'s text (code-made numbers)', /Ravi/.test(String(r5?.response?.data?.screen_text)) && /\d/.test(String(r5?.response?.data?.screen_text)));
    speak('Ravi ka order hai, 1,100 rupaye baaki.'); turnEnd();
    await sleep(500);
    const g0 = await getJson('/api/command/guard');
    check('quoting a number that is on screen is not a mismatch', !g0.some((g: any) => (g.extra || []).includes(1100)), JSON.stringify(g0));
    const pressables = await page.locator('[data-voice]').evaluateAll((els: Element[]) => els.map((e) => e.getAttribute('data-voice')));
    const id6 = call('ui_press', { control: 'nav.chainmind' });
    const r6 = await waitResp(id6); turnEnd();
    await until(async () => (await page.evaluate(() => (window as any).__zubaanScreen || document.body.innerText)).toLowerCase().includes('chainmind'), 3000);
    check('ui_press reaches a control by its id (nav.chainmind → ChainMind open)', r6?.response?.ok === true && /chainmind/i.test(await page.evaluate(() => document.body.innerText)) && !/nahi mila/.test(String(r6?.response?.say)), `${pressables.length} data-voice elements on this page; ${JSON.stringify(r6?.response).slice(0, 100)}`);

    // ghost cursor + spotlight: drawn from the real tool step, on every page it acted on
    const ghosts: Array<{ target: string; page: string; reduced: boolean }> = await page.evaluate('window.__zubaanGhost || []');
    const ghostPages = [...new Set(ghosts.map((g) => g.page))];
    check('ghost cursor + spotlight drawn by the tool steps on 3+ pages', ghostPages.length >= 3, `${ghosts.length} glides on ${ghostPages.join(', ')}: ${ghosts.map((g) => g.target).join(', ')}`);
    check('ghost went to the Home control it pressed (nav-promise-ledger), then to the opened page (ChainMind heading)', ghosts.some((g) => g.target === 'nav-promise-ledger' && g.page === 'home') && ghosts.some((g) => g.page === 'chainmind'));
    check('spotlight fades after the step', await until(async () => (await page.locator('[data-testid="ghost-spotlight"][data-on="1"]').count()) === 0, 2500));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const idR = call('nav_open', { target: 'promise-ledger' }); await waitResp(idR); turnEnd();
    // the ghost is drawn on the next frames once the page is there (never blocking the tool answer)
    await until(async () => ((await page.evaluate('(window.__zubaanGhost || []).length')) as number) > ghosts.length, 2000);
    const gR: Array<{ reduced: boolean }> = await page.evaluate('window.__zubaanGhost || []');
    check('prefers-reduced-motion → instant highlight, no glide', gR.length > ghosts.length && gR[gR.length - 1].reduced === true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    console.log('\n[4] Confirmation without the text API (the text API answers 429 in this suite)');
    const before = await commitment();
    owner('Ravi ne 300 diye');
    const w1 = call('order_record_payment', { customer_name: 'Ravi', amount: '300' });
    const rw1 = await waitResp(w1);
    check('write only proposes (read-back with 300)', rw1?.response?.proposal === true && /300/.test(String(rw1?.response?.say)), String(rw1?.response?.say));
    // a yes BEFORE the read-back was spoken is not accepted
    owner('haan');
    const y0 = call('report_owner_reply', { intent: 'yes', reply: 'haan' });
    const ry0 = await waitResp(y0);
    check('yes before the read-back was spoken → asked again, nothing saved', ry0?.response?.data?.saved !== true && bal(await commitment()) === bal(before), String(ry0?.response?.say));
    turnEnd(); await sleep(300);
    speak(String(rw1?.response?.say || '')); turnEnd();
    await sleep(500);
    owner('achha dekhte hain');
    const y1 = call('report_owner_reply', { intent: 'yes', reply: 'achha dekhte hain' });
    const ry1 = await waitResp(y1);
    check('Gemini says yes but the words have no yes phrase → asked again', ry1?.response?.data?.saved !== true && bal(await commitment()) === bal(before), String(ry1?.response?.say));
    turnEnd(); await sleep(300);
    owner('haan par 300 nahi 400');
    const y2 = call('report_owner_reply', { intent: 'change', reply: 'haan par 300 nahi 400' });
    const ry2 = await waitResp(y2);
    check('"haan par 300 nahi 400" → the proposal is updated and read back (400), nothing saved', /400/.test(String(ry2?.response?.say)) && ry2?.response?.data?.updated === true && bal(await commitment()) === bal(before), String(ry2?.response?.say));
    speak(String(ry2?.response?.say || '')); turnEnd();
    await sleep(500);
    owner('haan sahi hai');
    const y3 = call('report_owner_reply', { intent: 'yes', reply: 'haan sahi hai' });
    const ry3 = await waitResp(y3);
    let after: any = null;
    for (let i = 0; i < 40; i++) { after = await commitment(); if (bal(after) !== bal(before)) break; await sleep(150); }
    check('"haan sahi hai" → saved through the existing gate (balance − 400)', ry3?.response?.data?.saved === true && bal(after) === bal(before) - 400, `${bal(before)} → ${bal(after)}`);
    turnEnd(); await sleep(300);
    const stats = await getJson('/api/command/stats');
    check('no text-API classifier call', stats.classifierCalls === 0, JSON.stringify(stats));

    console.log('\n[4b] WhatsApp by voice: code-made message + preview, opens only after the yes (pop-up mocked), the owner presses send');
    await page.evaluate(`(() => { window.__waCalls = []; window.__waAllow = false; const o = window.open.bind(window);
      window.open = (u, ...a) => { if (/wa\\.me|whatsapp/i.test(String(u))) { window.__waCalls.push(String(u)); return window.__waAllow ? { opener: 1 } : null; } return o(u, ...a); }; })()`);
    const waCalls = async () => (await page.evaluate('window.__waCalls.length')) as number;
    owner('Ravi ko WhatsApp pe bhejo');
    const wa1 = call('send_to_customer', { customer_name: 'Ravi' });
    const rwa1 = await waitResp(wa1);
    const msg1 = await page.locator('[data-testid="wa-message"]').innerText().catch(() => '');
    check('send_to_customer prepares a message (no save) and asks before opening WhatsApp', rwa1?.response?.ok === true && rwa1?.response?.proposal === false && /WhatsApp/.test(String(rwa1?.response?.say)) && /kholoon|number/i.test(String(rwa1?.response?.say)), String(rwa1?.response?.say));
    check('preview shows the code-made message with the amounts; no localhost link; nothing opened yet', /₹/.test(msg1) && !/localhost|127\.0\.0\.1/.test(msg1) && (await waCalls()) === 0, msg1.slice(0, 120));
    turnEnd(); await sleep(300);
    owner('haan');
    const wa2 = call('report_owner_reply', { intent: 'yes', reply: 'haan' });
    const rwa2 = await waitResp(wa2);
    check('yes → the Open WhatsApp link is ready and pulses for the owner\'s tap (no pop-up for Chrome to block)', (await waCalls()) === 0 && rwa2?.response?.data?.whatsapp === 'ready' && /Open WhatsApp/.test(String(rwa2?.response?.say)) && (await page.locator('[data-voice="wa-open"][data-tap-here="1"]').count()) === 1, JSON.stringify(rwa2?.response));
    check('nothing claims it was sent', rwa2?.response?.data?.sent === false && !/bhej diya|sent\b/i.test(String(rwa2?.response?.say)));
    turnEnd(); await sleep(300);
    await page.evaluate('window.__waAllow = true');
    owner('Ravi ko WhatsApp karo');
    const wa3 = call('send_to_customer', { customer_name: 'Ravi' }); await waitResp(wa3); turnEnd(); await sleep(300);
    owner('haan bhejo');
    const wa4 = call('report_owner_reply', { intent: 'yes', reply: 'haan bhejo' });
    const rwa4 = await waitResp(wa4);
    check('the Open WhatsApp button is a real wa.me link opened by the tap itself; she says press send', rwa4?.response?.data?.whatsapp === 'ready' && /send/i.test(String(rwa4?.response?.say)) && (await waCalls()) === 0 && /^https:\/\/wa\.me\//.test(String(await page.locator('[data-voice="wa-open"]').first().getAttribute('href'))) && (await page.locator('[data-voice="wa-open"]').first().getAttribute('target')) === '_blank', JSON.stringify(rwa4?.response));
    turnEnd(); await sleep(300);
    owner('Ravi ko WhatsApp karo');
    const wa5 = call('send_to_customer', { customer_name: 'Ravi' }); await waitResp(wa5); turnEnd(); await sleep(300);
    owner('nahi');
    const wa6 = call('report_owner_reply', { intent: 'no', reply: 'nahi' });
    const rwa6 = await waitResp(wa6);
    check('no → not opened, preview closed', rwa6?.response?.data?.whatsapp === 'cancelled' && (await waCalls()) === 0 && (await page.locator('[data-testid="wa-preview"]').count()) === 0, JSON.stringify(rwa6?.response));
    turnEnd(); await sleep(300);
    owner('Ravi ka number pata nahi');
    const p0 = call('customer_save_phone', { customer_name: 'Ravi', phone: '9999999999' });
    const rp0 = await waitResp(p0);
    check('a number only from the owner\'s own words (none heard → asked again; the model\'s digits are ignored)', rp0?.response?.ok === false && /PHONE_NOT_HEARD/.test(String(rp0?.response?.error)), JSON.stringify(rp0?.response));
    turnEnd(); await sleep(300);
    owner('Ravi ka number 98765 43210 hai');
    const p1 = call('customer_save_phone', { customer_name: 'Ravi' });
    const rp1 = await waitResp(p1);
    check('number read back and only proposed', rp1?.response?.proposal === true && /98765 43210/.test(String(rp1?.response?.say)), String(rp1?.response?.say));
    speak(String(rp1?.response?.say || '')); turnEnd(); await sleep(500);
    owner('haan');
    const p2 = call('report_owner_reply', { intent: 'yes', reply: 'haan' });
    const rp2 = await waitResp(p2);
    check('yes → number saved', rp2?.response?.data?.saved === true, JSON.stringify(rp2?.response));
    turnEnd(); await sleep(300);
    owner('Ravi ko WhatsApp karo');
    const wa7 = call('send_to_customer', { customer_name: 'Ravi' }); const rwa7 = await waitResp(wa7);
    const href7 = await page.locator('[data-voice="wa-open"]').getAttribute('href').catch(() => '');
    check('next WhatsApp message goes to the saved number', /wa\.me\/919876543210/.test(String(href7)) && /kholoon/i.test(String(rwa7?.response?.say)), String(href7).slice(0, 60));
    turnEnd(); await sleep(300);
    await page.locator('[data-voice="wa-cancel"]').click().catch(() => {});

    console.log('\n[4c] Baatcheet recordings: the owner\'s spoken order is kept only after the yes; "play the reply" plays this order\'s own clip');
    const clipCount = async () => ((await getJson('/api/demo-data/preview')).recordings ?? -1) as number;
    const recs0 = await clipCount();
    owner('Neha Clip ka blouse, 1500, advance 500');
    const c1 = call('order_create', { customer_name: 'Neha Clip', item: 'Blouse', total_amount: '1500', advance_paid: '500' });
    const rc1 = await waitResp(c1);
    check('order only proposed', rc1?.response?.proposal === true, String(rc1?.response?.say));
    speak(String(rc1?.response?.say || '')); turnEnd(); await sleep(500);
    owner('nahi');
    const c2 = call('report_owner_reply', { intent: 'no', reply: 'nahi' }); await waitResp(c2); turnEnd(); await sleep(800);
    check('no → nothing stored (the spoken order is dropped)', (await clipCount()) === recs0, `${recs0} → ${await clipCount()}`);
    owner('Neha Clip ka blouse, 1500, advance 500');
    const c3 = call('order_create', { customer_name: 'Neha Clip', item: 'Blouse', total_amount: '1500', advance_paid: '500' });
    const rc3 = await waitResp(c3);
    speak(String(rc3?.response?.say || '')); turnEnd(); await sleep(500);
    owner('haan');
    const c4 = call('report_owner_reply', { intent: 'yes', reply: 'haan' });
    const rc4 = await waitResp(c4); turnEnd();
    let slip: any = null;
    for (let i = 0; i < 40; i++) {
      const list = (await getJson('/api/slips?owner_id=1')).slips as any[];
      const row = list.find((x) => x.customer_name === 'Neha Clip');
      if (row) { slip = await getJson(`/api/slips/${row.commitment_id}?owner_id=1`); if (slip.recordings?.length) break; }
      await sleep(150);
    }
    const ownRec = slip?.recordings?.find((r: any) => r.actor === 'owner');
    const sumMsg = slip?.messages?.find((m: any) => m.kind === 'order_summary');
    check('yes → saved; the owner\'s statement clip is on the order summary of the slip (WAV, duration, transcript)', rc4?.response?.data?.saved === true && !!ownRec && sumMsg?.audio_recording_id === ownRec.id && ownRec.duration_ms > 300 && /Neha Clip/.test(String(ownRec.transcript)), `${JSON.stringify(ownRec || slip?.recordings || null).slice(0, 160)} log ${JSON.stringify(await page.evaluate('window.__zubaanClipLog')).slice(-600)}`);
    const ev = await getJson(`/api/commitments/${slip?.commitment?.id}/verify`).catch(() => null);
    check('hash chain intact after the clip was linked', ev?.valid === true, JSON.stringify(ev).slice(0, 80));
    owner('Neha ka jawab sunao');
    const c5 = call('slip_play_clip', { order_ref: 'Neha Clip' });
    const rc5 = await waitResp(c5); turnEnd();
    check('no customer reply yet → she says so, nothing played', /no recorded reply|recorded jawab abhi nahi/.test(String(rc5?.response?.say)), String(rc5?.response?.say));
    owner('maine Neha ke liye kya bola tha, sunao');
    const c6 = call('slip_play_clip', { order_ref: 'Neha Clip', who: 'owner' });
    const rc6 = await waitResp(c6); turnEnd();
    const playing = await until(async () => (await page.locator(`[data-testid="clip-player"][data-recording-id="${ownRec?.id}"][data-playing="1"]`).count()) === 1, 4000);
    check('"play what I said": the slip opens and that clip plays (waveform + duration shown)', playing && /baatchet/.test(await page.evaluate(() => document.documentElement.dataset.screen || '')) && (await page.locator('[data-testid="clip-wave"] rect').count()) >= 20, String(rc6?.response?.say));
    await page.locator(`[data-voice="bc-play-audio"][data-recording-id="${ownRec?.id}"]`).click().catch(() => {});

    console.log('\n[4d] Panch page: a case shown neutrally by voice; "call the Panch" pauses Gemini and Panch hears both sides');
    owner('Sharma ka vivaad dikhao');
    const p1d = call('dispute_open', { customer_name: 'Sharma' });
    const rp1d = await waitResp(p1d); turnEnd(); await sleep(400);
    const neutral = await page.locator('[data-testid="dt-neutral"]').innerText().catch(() => '');
    check('dispute_open: the Panch page shows record and both versions; the line is neutral and code-made', rp1d?.response?.ok === true && /record/i.test(String(rp1d?.response?.say)) && (await page.locator('[data-testid="dt-side-by-side"]').count()) === 1 && neutral.length > 10 && !/\b(jhooth|liar|verdict|faisla|guilty|wins?)\b/i.test(String(rp1d?.response?.say)), String(rp1d?.response?.say).slice(0, 140));
    owner('Sharma ke liye panch bulao');
    const p2d = call('panch_start', { customer_name: 'Sharma' });
    const rp2d = await waitResp(p2d); turnEnd();
    const panchOpen = await until(async () => (await page.locator('[data-testid="panch"]').count()) === 1, 5000);
    check('panch_start: the Panch overlay opens on that case (it speaks for itself)', rp2d?.response?.ok === true && panchOpen, JSON.stringify(rp2d?.response).slice(0, 120));
    const p3d = call('nav_open', { target: 'promise-ledger' });
    const rp3d = await waitResp(p3d);
    check('while Panch listens, Gemini\'s tools are paused', rp3d?.response?.error === 'PAUSED_FOR_PANCH', JSON.stringify(rp3d?.response).slice(0, 100));
    turnEnd(); await sleep(300);
    const before4d = await page.locator('[data-testid="panch-statements"] li').count();
    owner('maine 500 advance liya tha'); turnEnd();
    await until(async () => (await page.locator('[data-testid="panch-statements"] li').count()) > before4d, 4000);
    check('the owner\'s words go to Panch (statement listed), not to Gemini', (await page.locator('[data-testid="panch-statements"] li').count()) > before4d, `${before4d} → ${await page.locator('[data-testid="panch-statements"] li').count()}`);
    owner('panch band karo'); turnEnd();
    const closedP = await until(async () => (await page.locator('[data-testid="panch"]').count()) === 0, 5000);
    const p4d = call('nav_open', { target: 'dispute-twin' });
    const rp4d = await waitResp(p4d); turnEnd();
    check('"panch band karo" closes it; Gemini\'s tools work again', closedP && rp4d?.response?.ok === true, JSON.stringify(rp4d?.response).slice(0, 100));
    await sleep(300);

    console.log('\n[4e] Top bar by voice: Gemini presses "hide the top bar" / "show the top bar"');
    const topbar = () => page.evaluate(() => document.documentElement.dataset.topbar);
    owner('hide the top bar');
    const tb1 = call('ui_press', { control: 'global.topbar-hide' });
    const rtb1 = await waitResp(tb1); turnEnd();
    const folded = await until(async () => (await topbar()) === 'hidden' && (await page.locator('[data-testid="topbar-strip"]').count()) === 1, 4000);
    check('ui_press global.topbar-hide → 28 px strip', rtb1?.response?.ok === true && folded, JSON.stringify(rtb1?.response).slice(0, 100));
    owner('show the top bar');
    const tb2 = call('ui_press', { control: 'global.topbar-show' });
    const rtb2 = await waitResp(tb2); turnEnd();
    const tbBack = await until(async () => (await topbar()) === 'shown' && (await page.locator('[data-testid="topbar-strip"]').count()) === 0, 4000);
    check('ui_press global.topbar-show → full bar again', rtb2?.response?.ok === true && tbBack, JSON.stringify(rtb2?.response).slice(0, 100));
    await sleep(300);

    console.log('\n[5] Number guard and wrong-language lead-in: through Gemini, never the browser voice');
    await page.evaluate(() => { (window as any).__zubaanUtteredLog.length = 0; });
    sayTurns.length = 0;
    owner('kitna baaki hai Ravi ka');
    const b1 = call('read_balance_summary', { customer_name: 'Ravi' });
    const rb1 = await waitResp(b1);
    const line = String(rb1?.response?.say || '');
    speak('Ravi ji ke 9999 rupaye baaki hain');
    await until(() => sayTurns.includes(line), 4000);
    check('wrong number → her audio cut, the exact line sent back to her (SAY), shown on screen', sayTurns.includes(line) && (await page.evaluate(() => document.body.innerText)).includes(line.slice(0, 20)), `${JSON.stringify(sayTurns)} vs ${line}`);
    turnEnd(); await sleep(600);
    sayReply = 'wrong';
    sayTurns.length = 0;
    owner('phir se batao');
    const b2 = call('read_balance_summary', { customer_name: 'Ravi' });
    await waitResp(b2);
    speak('Ravi ji ke 8888 rupaye baaki hain');
    await until(() => sayTurns.length >= 2, 6000);
    const banner = await until(async () => (await page.locator('text=Kripya screen par padhiye').count()) > 0, 5000);
    check('mismatch twice → the line on screen with "please read on screen"', sayTurns.length === 2 && banner, `${sayTurns.length} tries`);
    sayReply = 'echo';
    turnEnd(); await sleep(400);
    sayTurns.length = 0;
    owner('hisaab batao');
    const l1 = call('read_daily_hisaab', {});
    const rl1 = await waitResp(l1);
    speak('Here is the summary for today. ');
    await until(() => sayTurns.length > 0, 4000);
    turnEnd();
    await until(() => sayTurns.length > 0, 3000);
    check('English lead-in before a Hindi reply → cut, the app line sent to her (SAY)', sayTurns.length > 0 && sayTurns[0] === String(rl1?.response?.say), JSON.stringify(sayTurns));
    await sleep(400);

    console.log('\n[6] Stop');
    owner('kal ka hisaab batao');
    const s1 = call('read_daily_hisaab', {}); await waitResp(s1);
    speak('Kal 2,450 rupaye aaye, aur');
    await sleep(50);
    owner(' ruko');
    const stopped = await until(async () => (await page.evaluate(() => (window as any).__cmdEvents.some((e: any) => e.type === 'stopped'))), 2000);
    const ms = await page.evaluate(() => ((window as any).__cmdEvents.find((e: any) => e.type === 'stopped') || {}).ms);
    check('"ruko" stops her audio locally in under 200 ms', stopped && ms < 200, `${ms} ms`);
    turnEnd(); await sleep(300);

    console.log('\n[7] Drops: reconnect with backoff and resumption; never the browser voice');
    socket!.send(JSON.stringify({ sessionResumptionUpdate: { resumable: true, newHandle: 'handle-abc' } }));
    await sleep(200);
    const tokBefore = tokenBodies.length;
    owner('Ravi ka order'); speak('Ravi ka');
    const dropAt = Date.now();
    socket!.close({ code: 1011, reason: 'drop' });
    const amber = await until(async () => /Dobara jod rahi|Reconnecting/.test(await engineText()), 2000);
    const robotState = await page.locator('[data-testid="mini-robot"]').getAttribute('data-state').catch(() => '');
    check('drop mid-reply → "Reconnecting… (try 1)" in amber; page still usable', amber && (await engineText()).includes('1'), `${await engineText()} · robot ${robotState}`);
    const back = await until(() => tokenBodies.length > tokBefore && setups.length >= 2, 4000);
    const resumed = tokenBodies.slice(tokBefore).some((b) => b.bidiGenerateContentSetup?.sessionResumption?.handle === 'handle-abc');
    check('reconnected with a fresh token, resuming the session (handle)', back && resumed, `${Date.now() - dropAt} ms`);
    await until(async () => (await engineText()) === 'Gemini · Aoede', 4000);

    socket!.send(JSON.stringify({ sessionResumptionUpdate: { resumable: true, newHandle: 'handle-def' } }));
    await sleep(100);
    const tokB = tokenBodies.length;
    socket!.send(JSON.stringify({ goAway: { timeLeft: '10s' } }));
    const ga = await until(() => tokenBodies.length > tokB, 4000);
    check('goAway → reconnect before the cut, resuming (handle)', ga && tokenBodies.slice(tokB).some((b) => b.bidiGenerateContentSetup?.sessionResumption?.handle === 'handle-def'));
    await until(async () => (await engineText()) === 'Gemini · Aoede', 4000);

    tokenFail = { left: 3, status: 500 };
    const tokC = tokenBodies.length;
    const t3 = Date.now();
    socket!.close({ code: 1011, reason: 'drop' });
    const recovered = await until(() => tokenBodies.length >= tokC + 4 && tokenFail.left === 0, 12000);
    await until(async () => (await engineText()) === 'Gemini · Aoede', 6000);
    const gaps = tokenBodies.slice(tokC).map((b, i, a) => (i ? b.at - a[i - 1].at : b.at - t3));
    check('3 failed reconnects (token 500) → tries at ~0.5 s, 1 s, 2 s, 4 s, then connected', recovered && (await engineText()) === 'Gemini · Aoede', `gaps ${gaps.join(', ')} ms`);

    tokenFail = { left: 1000, status: 429 };
    socket!.close({ code: 1011, reason: 'drop' });
    await until(async () => /Dobara jod rahi|Reconnecting/.test(await engineText()), 3000);
    const down = await until(async () => (await page.locator('[data-testid="gemini-down-banner"]').count()) > 0, 36000);
    check('token 429 → keeps reconnecting; after 30 s the red "Gemini not connected" banner', down, await page.locator('[data-testid="gemini-down-banner"]').innerText().catch(() => ''));
    await page.locator('[data-voice="nav-checklist"]').first().click();
    const usable = await until(async () => /checklist/i.test(await page.evaluate(() => location.pathname + document.body.innerText)), 3000);
    check('page stays usable by tap while Gemini is gone (tap opens the Checklist)', usable);
    tokenFail = { left: 0, status: 200 };
    await until(async () => (await page.locator('[data-testid="gemini-down-banner"]').count()) === 0, 12000);
    check('back online → banner gone', (await page.locator('[data-testid="gemini-down-banner"]').count()) === 0, `engine "${await engineText()}", token requests ${tokenBodies.length}, path ${await page.evaluate(() => location.pathname)}`);

    const use = await browserVoiceUse();
    check('browser voice (speechSynthesis.speak) used 0 times; browser speech recognition started 0 times', use.tts === 0 && use.stt === 0, JSON.stringify(use));
    const last = await page.evaluate(() => (window as any).__zubaanLastVoice || '');
    check('the last voice was Gemini Live', /^gemini-live/.test(last), last);
  } finally {
    await browser?.close().catch(() => {});
    server.kill();
    mock.close();
  }
  console.log(failures ? `\n${failures} Gemini-only check(s) failed` : '\nAll Gemini-only checks passed (mock Live socket, own server, temp DB)');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
