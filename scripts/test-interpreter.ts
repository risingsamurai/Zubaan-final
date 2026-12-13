// scripts/test-interpreter.ts — Feature 1 "Do Zubaan, Ek Sauda" (counter interpreter) end to end in a real browser.
// Written against HANDOFF.md "FEATURE 1 CONTRACT" (data-testids, data-voice ids, window.__zubaanInterp.state()).
//   - own server on port 4495 (never 4000/4100), ZUBAAN_VOICE_MODE=gemini_only
//   - a fresh temp copy of server/data-demo (AUDIO_DIR inside it) under <system temp>/zubaan-test-runs (ZB_RUNS overrides)
//   - a MOCK Gemini REST server on 4496 (GEMINI_API_BASE + live auth tokens): generateContent answers
//     {lang, translation} from a table keyed by the <said> text; a dummy key is set in the child env only
//   - a MOCK Gemini Live socket (Playwright routeWebSocket): a heard turn = inputTranscription + turnComplete;
//     every "SAY:" line the app sends is echoed back as audio + outputTranscription + turnComplete
// Checks a..j print PASS/FAIL lines; exit 1 on any FAIL. No key, no network.
// Usage: npx tsx scripts/test-interpreter.ts      (HEADED=1 to watch; KEEP=1 keeps the temp run folder)
//   Serves client/dist (build the client first). SERVE_ROOT=<folder holding client/dist> serves another build
//   instead (the server then runs with that folder as its working directory, so server/.env is not read).
import { chromium, type Page, type WebSocketRoute } from 'playwright';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');
const PORT = 4495;
const MOCK_PORT = 4496;
const BASE = `http://localhost:${PORT}`;
const MOCK_WS = 'wss://live.mock.invalid/ws';
const RUNS = process.env.ZB_RUNS || path.join(os.tmpdir(), 'zubaan-test-runs');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const silenceB64 = Buffer.alloc(2400 * 2).toString('base64');

let failures = 0;
const results: Array<{ id: string; ok: boolean; name: string; detail: string }> = [];
function check(id: string, name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  results.push({ id, ok, name, detail });
  console.log(`  ${ok ? 'PASS' : 'FAIL'} [${id}] ${name}${detail ? ` — ${detail}` : ''}`);
}
const postJson = async (p: string, body: unknown) => {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => null);
};
const getJson = async (p: string) => (await fetch(BASE + p)).json();

// ── the mock translator: keyed by the exact <said> text; a list plays in order (the last one repeats) ──
type TR = { lang: string; translation: string };
const NAME = 'Kaveri Selvam';
const SAID = {
  start: 'start interpreter, customer speaks Tamil',
  mismatch: 'one shirt is 1500 rupees',
  custWant: 'எனக்கு 2 குர்தா வேண்டும்',
  ownerPrice: '750 rupees each',
  custAdvance: 'சரி, 500 அட்வான்ஸ் தருகிறேன்',
  ownerDate: 'ready by 20 December',
  makeDeal: 'make the deal',
  custName: `என் பெயர் ${NAME}`,
  custYes: 'ஆமாம்',
  ownerYes: 'yes',
  stop: 'stop interpreter',
  hiStart: 'interpreter shuru karo, grahak tamil bolta hai',
  hiSetLang: 'customer speaks Hindi',
  hiSame: 'do kurta 800 rupaye mein',
  hiStop: 'interpreter band karo',
};
const TABLE: Record<string, TR | TR[]> = {
  // a model that changes 1500 → 1600 on both tries
  [SAID.mismatch]: { lang: 'en', translation: 'ஒரு சட்டை 1600 ரூபாய்' },
  [SAID.custWant]: { lang: 'ta', translation: 'I want 2 kurtas' },
  [SAID.ownerPrice]: { lang: 'en', translation: 'ஒவ்வொன்றும் 750 ரூபாய்' },
  [SAID.custAdvance]: { lang: 'ta', translation: 'okay, I will pay 500 advance' },
  [SAID.ownerDate]: { lang: 'en', translation: '20 டிசம்பர் அன்று தயார்' },
  [SAID.custName]: { lang: 'ta', translation: `My name is ${NAME}` },
  [SAID.custYes]: { lang: 'ta', translation: 'Yes' },
  [SAID.ownerYes]: { lang: 'en', translation: 'ஆம்' },
  [SAID.makeDeal]: { lang: 'en', translation: 'ஒப்பந்தம் செய்யுங்கள்' },
};
const BAD_TRANSLATION = 'ஒரு சட்டை 1600 ரூபாய்';
const mockSeen: Record<string, number> = {};
const unmatched: string[] = [];
const modelCalls: string[] = [];
const otherCalls: string[] = []; // non-interpreter model calls (they fail with 500 here)

/** the LAST <said>…</said> (the system prompt itself mentions an empty "<said></said>") */
function saidOf(text: string): string | null {
  const all = [...text.matchAll(/<said>([\s\S]*?)<\/said>/g)].map((m) => m[1].trim()).filter(Boolean);
  return all.length ? all[all.length - 1] : null;
}
const norm = (t: string) => t.normalize('NFC').toLowerCase().replace(/[.,!?।]+$/g, '').replace(/\s+/g, ' ').trim();
function replyFor(said: string): TR | null {
  const key = Object.keys(TABLE).find((k) => norm(k) === norm(said));
  if (!key) return null;
  said = key;
  const v = TABLE[said];
  if (!v) return null;
  const n = mockSeen[said] = (mockSeen[said] || 0) + 1;
  return Array.isArray(v) ? v[Math.min(n, v.length) - 1] : v;
}

function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

async function main() {
  // ── mock Gemini REST (translation + live auth tokens) ──
  const mock = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url?.includes('auth_tokens')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ name: `auth_tokens/mock${Date.now()}` }));
        return;
      }
      // JSON-escaped non-ASCII would hide the keys: match on the decoded prompt text
      let text = body;
      try {
        const j = JSON.parse(body);
        text = [j?.systemInstruction?.parts?.map((p: any) => p.text).join('\n'), ...(j?.contents || []).flatMap((c: any) => (c.parts || []).map((p: any) => p.text || ''))].join('\n');
      } catch { /* raw */ }
      const said = saidOf(text);
      const r = said != null ? replyFor(said) : null;
      if (said != null) modelCalls.push(said);
      if (!r) {
        if (said != null) { unmatched.push(said); console.log(`  (mock: no reply for <said>${JSON.stringify(said)}</said>)`); }
        else if (/generateContent/.test(req.url || '')) otherCalls.push(String(req.url).replace(/\?.*/, ''));
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 500, message: 'no mock reply for this text' } }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(r) }] } }] }));
    });
  }).listen(MOCK_PORT);

  // ── a fresh temp copy of the demo DB; AUDIO_DIR inside it ──
  fs.mkdirSync(RUNS, { recursive: true });
  const dataDir = path.join(RUNS, `f1e2e-${Date.now()}`);
  fs.mkdirSync(dataDir, { recursive: true });
  for (const f of fs.readdirSync(path.join(root, 'server', 'data-demo'))) {
    const src = path.join(root, 'server', 'data-demo', f);
    if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(dataDir, f));
  }
  const audioDir = path.join(dataDir, 'audio');
  fs.mkdirSync(audioDir, { recursive: true });
  const audioBefore = listFiles(audioDir).length;

  const env: NodeJS.ProcessEnv = {
    ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, AUDIO_DIR: audioDir, PUBLIC_BASE_URL: '',
    GEMINI_API_KEY: 'mock-key-not-real', GEMINI_API_BASE: `http://localhost:${MOCK_PORT}/v1beta`,
    GEMINI_LIVE_TOKEN_URL: `http://localhost:${MOCK_PORT}/v1beta/auth_tokens`, GEMINI_BROWSER_LIVE_WS: MOCK_WS,
    ZUBAAN_VOICE_MODE: 'gemini_only', BRAIN_MODE: 'classic',
  };
  delete env.GROQ_API_KEY;
  delete env.GEMINI_LITE_MODEL;
  const serveRoot = process.env.SERVE_ROOT ? path.resolve(process.env.SERVE_ROOT) : null;
  const tsxCli = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const server = serveRoot
    ? spawn(process.execPath, [tsxCli, '--tsconfig', path.join(root, 'server', 'tsconfig.json'), path.join(root, 'server', 'index.ts')], { cwd: serveRoot, env, stdio: ['ignore', 'pipe', 'pipe'] })
    : spawn(process.execPath, [tsxCli, 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  const serverLog: string[] = [];
  server.stdout?.on('data', (d) => serverLog.push(String(d)));
  server.stderr?.on('data', (d) => serverLog.push(String(d)));
  let browser: any;
  const watchdog = setTimeout(() => {
    console.log('  FAIL [watchdog] the suite did not finish in 7 minutes (a step hung); results so far above');
    try { server.kill(); } catch { /* */ }
    process.exit(1);
  }, 7 * 60_000);
  const pageErrors: string[] = [];
  const apiLog: Array<{ url: string; status: number; body: string }> = [];
  try {
    let up = false;
    for (let i = 0; i < 80; i++) { try { await fetch(`${BASE}/api/config`); up = true; break; } catch { await sleep(500); } }
    if (!up) throw new Error('server did not start on 4495');
    await postJson('/api/config', { app_language: 'en-IN', brain_mode: 'classic' });

    const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
    const headless = !process.env.HEADED;
    browser = await chromium.launch({ args, headless }).catch(() => chromium.launch({ channel: 'chrome', args, headless }));
    const context = await browser.newContext({ permissions: ['microphone', 'clipboard-read', 'clipboard-write'], viewport: { width: 1366, height: 768 } });
    const page: Page = await context.newPage();
    page.setDefaultTimeout(2500); // a missing testid fails fast instead of waiting 30 s per lookup
    await page.addInitScript(() => {
      try {
        ['home', 'ek-sauda', 'command', 'promise-ledger', 'commitment-detail'].forEach((s) => localStorage.setItem('zubaan.help.seen.' + s, '1'));
        localStorage.setItem('zubaan.topbarHidden', '0');
        if (!localStorage.getItem('zubaan.lang')) localStorage.setItem('zubaan.lang', 'en-IN');
      } catch { /* */ }
    });
    page.on('pageerror', (e: Error) => { pageErrors.push(e.message); console.log('  page error:', e.message); });
    page.on('response', async (r) => {
      if (!r.url().includes('/api/interpret/')) return;
      let body = ''; try { body = (await r.text()).slice(0, 300); } catch { /* */ }
      apiLog.push({ url: r.url().replace(BASE, ''), status: r.status(), body });
    });

    // ── mock Live socket ──
    let socket: WebSocketRoute | null = null;
    let sockets = 0;
    const setups: any[] = [];
    const sayTurns: string[] = [];
    const toolResponses: Array<{ id: string; name: string; response: any }> = [];
    await page.routeWebSocket(/live\.mock\.invalid/, (ws: WebSocketRoute) => {
      socket = ws; sockets++;
      ws.onMessage((raw) => {
        let m: any; try { m = JSON.parse(String(raw)); } catch { return; }
        if (m.setup) { setups.push(m.setup); ws.send(JSON.stringify({ setupComplete: {} })); return; }
        if (m.toolResponse) for (const f of m.toolResponse.functionResponses || []) toolResponses.push(f);
        const t = m.clientContent?.turns?.[0]?.parts?.[0]?.text;
        if (typeof t === 'string' && t.startsWith('SAY:')) {
          const said = t.slice(4).trim();
          sayTurns.push(said);
          ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: silenceB64 } }] } } }));
          ws.send(JSON.stringify({ serverContent: { outputTranscription: { text: said } } }));
          ws.send(JSON.stringify({ serverContent: { turnComplete: true } }));
        }
      });
    });
    let n = 0;
    const heard = async (text: string) => {
      socket!.send(JSON.stringify({ serverContent: { inputTranscription: { text } } }));
      await sleep(60);
      socket!.send(JSON.stringify({ serverContent: { turnComplete: true } }));
    };
    const call = (name: string, a: Record<string, unknown> = {}) => { const id = `t${++n}`; socket!.send(JSON.stringify({ toolCall: { functionCalls: [{ id, name, args: a }] } })); return id; };
    const until = async (fn: () => boolean | Promise<boolean>, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { try { if (await fn()) return true; } catch { /* */ } await sleep(100); } return false; };
    // page.evaluate has no timeout of its own: a busy page must not hang the suite
    const evalT = <T,>(fn: () => T, ms = 3000): Promise<T | null> => Promise.race([page.evaluate(fn).catch(() => null), sleep(ms).then(() => null)]) as Promise<T | null>;
    const interp = async (): Promise<any> => evalT(() => { try { return (window as any).__zubaanInterp?.state?.() ?? null; } catch { return null; } });
    const pillLabel = async () => ((await page.locator('[data-testid="pill-label"]').first().textContent().catch(() => '')) || '').trim();
    const count = (sel: string) => page.locator(sel).count();
    const visible = (sel: string) => page.locator(sel).first().isVisible().catch(() => false);
    const text = async (sel: string) => ((await page.locator(sel).first().innerText().catch(() => '')) || '').trim();
    const turns = () => page.locator('[data-testid="es-turn"]');
    const numsIn = (s: string) => new Set((s.replace(/(\d),(?=\d)/g, '$1').match(/\d+/g) || []).map(Number));
    const startSession = async () => {
      await page.waitForFunction(() => (window as any).__zubaanVoiceMode === 'gemini_only', null, { timeout: 15000 }).catch(() => {});
      const s0 = setups.length;
      await page.locator('h1, h2').first().click({ force: true }).catch(() => page.mouse.click(683, 300));
      return until(() => setups.length > s0 && !!socket, 10000);
    };
    /** start the interpreter by the heard words; the Live tool is only a fallback (reported) */
    const startByVoice = async (words: string, lang: string) => {
      await heard(words);
      const byHeard = await until(async () => (await interp())?.active === true, 6000);
      if (byHeard) return 'heard';
      const id = call('interpreter_start', { customer_language: lang });
      await until(() => toolResponses.some((r) => r.id === id), 6000);
      socket!.send(JSON.stringify({ serverContent: { turnComplete: true } }));
      return (await until(async () => (await interp())?.active === true, 6000)) ? 'tool' : 'none';
    };

    console.log('\n[setup] English app, gemini_only, one Live session');
    await page.goto(BASE);
    const cfg = await getJson('/api/config');
    console.log(`  app_language ${cfg.app_language}, voice_mode ${cfg.voice_mode}`);
    const live = await startSession();
    console.log(`  Live session ${live ? 'open' : 'NOT open'} (${setups.length} setup)`);
    const normalLabel = await pillLabel();
    const hookThere = await page.evaluate(() => typeof (window as any).__zubaanInterp?.state === 'function');
    console.log(`  window.__zubaanInterp.state ${hookThere ? 'present' : 'MISSING'}; pill label before: "${normalLabel}"`);

    // ── a. start ──
    console.log('\n[a] "start interpreter, customer speaks Tamil" → INTERPRETER · EN ⇄ TA, consent in both languages');
    const path1 = await startByVoice(SAID.start, 'ta');
    check('a1', 'the heard words start the interpreter (client parse, no tool needed)', path1 === 'heard', `path: ${path1}`);
    await until(async () => (await count('[data-testid="es-page"]')) > 0, 5000);
    check('a2', 'the Ek Sauda page is open (es-page)', (await count('[data-testid="es-page"]')) > 0, await page.evaluate(() => location.pathname));
    await until(async () => (await pillLabel()).includes('INTERPRETER'), 4000);
    check('a3', 'pill label shows INTERPRETER · EN ⇄ TA', (await pillLabel()) === 'INTERPRETER · EN ⇄ TA', `"${await pillLabel()}"`);
    const st0 = await interp();
    check('a4', '__zubaanInterp.state(): active, owner en, customer ta', st0?.active === true && st0?.owner === 'en' && st0?.customer === 'ta', JSON.stringify(st0)?.slice(0, 160));
    await until(async () => (await count('[data-testid="es-consent"]')) > 0, 4000);
    const consent = await text('[data-testid="es-consent"]');
    check('a5', 'es-consent shows the consent line in English and in Tamil', /This talk is being translated/.test(consent) && /மொழிபெயர்க்கப்படுகிறது/.test(consent), consent.slice(0, 160) || 'no es-consent');
    await until(() => sayTurns.some((s) => /மொழிபெயர்க்கப்படுகிறது/.test(s)), 5000);
    check('a6', 'the consent line was spoken in Tamil (SAY)', sayTurns.some((s) => /மொழிபெயர்க்கப்படுகிறது/.test(s)), `${sayTurns.length} SAY turns`);

    // ── d. a number changed on both tries (first, so it never feeds the deal) ──
    console.log('\n[d] a translation that changes 1500 → 1600 on both tries');
    const say0 = sayTurns.length;
    await heard(SAID.mismatch);
    await until(async () => (await count('[data-testid="es-number-warning"]')) > 0, 8000);
    check('d1', 'es-number-warning visible', await visible('[data-testid="es-number-warning"]'), (await text('[data-testid="es-number-warning"]')).slice(0, 120) || 'no es-number-warning');
    check('d2', 'the model was asked twice (retry with the numbers)', (mockSeen[SAID.mismatch] || 0) >= 2, `${mockSeen[SAID.mismatch] || 0} calls`);
    await sleep(800);
    const newSays = sayTurns.slice(say0);
    const trTexts = await page.locator('[data-testid="es-translation"]').allInnerTexts().catch(() => [] as string[]);
    check('d3', 'the bad translation is neither spoken nor shown as a translation', !newSays.some((s) => s.includes('1600')) && !trTexts.some((t) => t.includes('1600')), `SAY: ${JSON.stringify(newSays).slice(0, 160)}; es-translation with 1600: ${trTexts.filter((t) => t.includes('1600')).length}`);
    check('d4', 'the owner hears the numberFail line', newSays.some((s) => /changed a number/i.test(s)) || /changed a number/i.test(String(await evalT(() => document.body.innerText))), JSON.stringify(newSays).slice(0, 160));

    // ── c. a Tamil customer turn ──
    console.log('\n[c] a Tamil customer turn → data-speaker=customer');
    let tc0 = await turns().count();
    await heard(SAID.custWant);
    await until(async () => (await turns().count()) > tc0, 8000);
    const cTurn = turns().filter({ hasText: SAID.custWant }).last();
    const cSpeaker = await cTurn.getAttribute('data-speaker').catch(() => null);
    check('c1', 'es-turn with data-speaker=customer (and data-lang ta)', cSpeaker === 'customer' && (await cTurn.getAttribute('data-lang').catch(() => null)) === 'ta', `speaker ${cSpeaker}, lang ${await cTurn.getAttribute('data-lang').catch(() => null)}`);
    check('c2', 'the turn sits in the customer column', (await page.locator('[data-testid="es-col-customer"] [data-testid="es-turn"]').filter({ hasText: SAID.custWant }).count()) > 0);
    check('c3', 'its English translation is shown and spoken', /I want 2 kurtas/.test(await cTurn.locator('[data-testid="es-translation"]').innerText().catch(() => '')) && sayTurns.some((s) => s.includes('I want 2 kurtas')));

    // ── b. an owner turn with numbers ──
    console.log('\n[b] an owner turn with numbers → data-speaker=owner, digits kept');
    tc0 = await turns().count();
    await heard(SAID.ownerPrice);
    await until(async () => (await turns().count()) > tc0, 8000);
    const bTurn = turns().filter({ hasText: SAID.ownerPrice }).last();
    const bTr = await bTurn.locator('[data-testid="es-translation"]').innerText().catch(() => '');
    check('b1', 'es-turn data-speaker=owner', (await bTurn.getAttribute('data-speaker').catch(() => null)) === 'owner', String(await bTurn.getAttribute('data-speaker').catch(() => null)));
    check('b2', 'es-translation keeps the digits (750) in Tamil', bTr.includes('750') && /\p{Script=Tamil}/u.test(bTr), bTr || 'no es-translation');
    check('b3', 'the Tamil translation was spoken (SAY)', sayTurns.some((s) => s.includes('ஒவ்வொன்றும் 750')));

    // the rest of the haggle: advance (customer) and date (owner); no name
    tc0 = await turns().count();
    await heard(SAID.custAdvance);
    await until(async () => (await turns().count()) > tc0, 8000);
    tc0 = await turns().count();
    await heard(SAID.ownerDate);
    await until(async () => (await turns().count()) > tc0, 8000);
    console.log(`  ${await turns().count()} turns on screen`);

    // ── f. make the deal ──
    console.log('\n[f] "make the deal" → name asked of the customer in Tamil; answer → deal card with both read-backs');
    const sayF = sayTurns.length;
    await heard(SAID.makeDeal);
    const asked = await until(async () => String(await evalT(() => document.body.innerText)).includes('உங்கள் பெயர் என்ன?'), 8000);
    check('f1', 'the name question is shown in Tamil (உங்கள் பெயர் என்ன?)', asked);
    check('f2', 'the Tamil question was spoken to the customer (SAY)', sayTurns.slice(sayF).some((s) => s.includes('உங்கள் பெயர் என்ன?')), JSON.stringify(sayTurns.slice(sayF)).slice(0, 200));
    check('f3', '"make the deal" was not sent for translation', !modelCalls.includes(SAID.makeDeal));
    await heard(SAID.custName);
    await until(async () => (await count('[data-testid="es-deal-card"]')) > 0, 10000);
    check('f4', 'es-deal-card shown', (await count('[data-testid="es-deal-card"]')) > 0);
    await until(async () => (await count('[data-testid="es-readback-customer"]')) > 0, 4000);
    const rbO = await text('[data-testid="es-readback-owner"]');
    const rbC = await text('[data-testid="es-readback-customer"]');
    const nO = numsIn(rbO); const nC = numsIn(rbC);
    check('f5', 'owner read-back has total 1500, advance 500, balance 1000', [1500, 500, 1000].every((x) => nO.has(x)), rbO.slice(0, 200) || 'no es-readback-owner');
    check('f6', 'customer read-back (Tamil) has the same digits', [1500, 500, 1000].every((x) => nC.has(x)) && /\p{Script=Tamil}/u.test(rbC), rbC.slice(0, 200) || 'no es-readback-customer');
    check('f7', 'both read-backs name the customer from the answer', rbO.includes(NAME) && rbC.includes(NAME), `owner ${rbO.includes(NAME)}, customer ${rbC.includes(NAME)}`);
    check('f8', 'es-customer-status pending before the reply', (await page.locator('[data-testid="es-customer-status"]').first().getAttribute('data-status').catch(() => null)) === 'pending');
    const spokeBoth = await until(() => sayTurns.some((s) => s.includes(NAME) && /\p{Script=Tamil}/u.test(s) && s.includes('1,500')) && sayTurns.some((s) => s.includes(NAME) && !/\p{Script=Tamil}/u.test(s)), 6000);
    check('f9', 'both read-backs were spoken (owner, then customer)', spokeBoth, JSON.stringify(sayTurns.slice(sayF).map((s) => s.slice(0, 50))));
    const nothingYet = ((await getJson('/api/commitments')) as any[]).filter((c) => c.customer_name === NAME).length === 0;
    check('f10', 'nothing saved before the owner\'s yes', nothingYet);
    const stDeal = await interp();
    console.log(`  state: ${JSON.stringify(stDeal)?.slice(0, 200)}`);

    // ── h. the customer's yes (before the owner's: the server refuses a customer reply once the deal is saved) ──
    console.log('\n[h] the customer says ஆமாம் → es-customer-status confirmed');
    await heard(SAID.custYes);
    let custOk = await until(async () => (await page.locator('[data-testid="es-customer-status"]').first().getAttribute('data-status').catch(() => null)) === 'confirmed', 6000);
    let custPath = 'heard';
    if (!custOk) {
      custPath = 'tap';
      await page.locator('[data-voice="es-customer-yes"]').first().click({ timeout: 2000 }).catch(() => { custPath = 'none (no es-customer-yes)'; });
      custOk = await until(async () => (await page.locator('[data-testid="es-customer-status"]').first().getAttribute('data-status').catch(() => null)) === 'confirmed', 5000);
    }
    check('h1', 'heard ஆமாம் → es-customer-status data-status=confirmed', custOk && custPath === 'heard', `path: ${custPath}, status ${await page.locator('[data-testid="es-customer-status"]').first().getAttribute('data-status').catch(() => null)}`);
    const rec1: any = await getJson('/api/interpret/recent');
    const row1 = rec1?.items?.find((x: any) => x.customer_name === NAME);
    check('h2', 'GET /api/interpret/recent: customer_status confirmed', row1?.customer_status === 'confirmed', JSON.stringify(row1));
    check('h3', '"ஆமாம்" was not translated or treated as a deal turn', !modelCalls.includes(SAID.custYes));

    // ── g. the owner's yes through the normal gate ──
    console.log('\n[g] the owner says "yes" → saved through the existing gate');
    await heard(SAID.ownerYes);
    let order: any = null;
    await until(async () => { order = ((await getJson('/api/commitments')) as any[]).find((c) => c.customer_name === NAME); return !!order; }, 10000);
    check('g1', 'a new order in GET /api/commitments (total 1500, advance 500)', !!order && Number(order.total_amount) === 1500 && Number(order.advance_paid ?? order.advance) === 500, JSON.stringify(order)?.slice(0, 200) || 'no order');
    await until(async () => /saved|save ho/i.test(await text('[data-testid="es-owner-status"]')), 6000);
    const ownSt = await text('[data-testid="es-owner-status"]');
    const ownAttr = await page.locator('[data-testid="es-owner-status"]').first().getAttribute('data-status').catch(() => null);
    check('g2', 'es-owner-status shows saved', /saved|save ho/i.test(ownSt) || ownAttr === 'saved', `text "${ownSt}", data-status ${ownAttr}`);
    let row2: any = null;
    await until(async () => { const r: any = await getJson('/api/interpret/recent'); row2 = r?.items?.find((x: any) => x.customer_name === NAME); return row2?.status === 'saved'; }, 5000);
    check('g3', 'counter_deals row saved and linked to the order', row2?.status === 'saved' && Number(row2?.commitment_id) === Number(order?.id), JSON.stringify(row2));
    check('g4', '"yes" was not sent for translation', !modelCalls.includes(SAID.ownerYes));

    // ── i. stop ──
    console.log('\n[i] "stop interpreter" → inactive, pill label back to normal');
    await heard(SAID.stop);
    const stopped = await until(async () => (await interp())?.active === false, 6000);
    check('i1', '__zubaanInterp.state().active === false', stopped, JSON.stringify(await interp())?.slice(0, 120));
    await until(async () => !(await pillLabel()).includes('INTERPRETER'), 4000);
    check('i2', 'pill label is back to normal', !(await pillLabel()).includes('INTERPRETER'), `"${await pillLabel()}" (before: "${normalLabel}")`);
    check('i3', '"stop interpreter" was not translated', !modelCalls.includes(SAID.stop));

    // ── a (hi) + e. Hindi app; same language on both sides ──
    console.log('\n[a-hi, e] Hindi app: INTERPRETER · HI ⇄ TA; then a Hindi customer → "who said that?" → tap');
    await postJson('/api/config', { app_language: 'hi-IN' });
    await page.evaluate(() => localStorage.setItem('zubaan.lang', 'hi-IN'));
    await page.reload();
    await startSession();
    const path2 = await startByVoice(SAID.hiStart, 'ta');
    await until(async () => (await pillLabel()).includes('INTERPRETER'), 4000);
    check('a7', 'Hindi app: pill label INTERPRETER · HI ⇄ TA', (await pillLabel()) === 'INTERPRETER · HI ⇄ TA', `"${await pillLabel()}" (path ${path2})`);
    const consentHi = await text('[data-testid="es-consent"]');
    check('a8', 'Hindi app: es-consent in Hindi and Tamil', /Yeh baatcheet anuvaad/.test(consentHi) && /மொழிபெயர்க்கப்படுகிறது/.test(consentHi), consentHi.slice(0, 160));
    await heard(SAID.hiSetLang);
    let same = await until(async () => (await interp())?.customer === 'hi', 5000);
    let langPath = 'heard';
    if (!same) {
      langPath = 'es-lang';
      const lang = page.locator('[data-voice="es-lang"]').first();
      const tag = await lang.evaluate((el) => el.tagName).catch(() => '');
      if (tag === 'SELECT') await lang.selectOption('hi').catch(() => {});
      else langPath = `es-lang is ${tag || 'missing'} (not a select)`;
      same = await until(async () => (await interp())?.customer === 'hi', 4000);
    }
    check('e1', 'customer language set to Hindi (same as the owner)', same, `path: ${langPath}; ${JSON.stringify(await interp())?.slice(0, 120)}`);
    const tcE = await turns().count();
    await heard(SAID.hiSame);
    const who = await until(async () => visible('[data-testid="es-who-said"]'), 6000);
    check('e2', 'es-who-said appears for a same-language turn', who);
    check('e3', 'no model call for a same-language turn', !modelCalls.includes(SAID.hiSame));
    await page.locator('[data-voice="es-tap-customer"]').first().click({ timeout: 3000 }).catch(() => {});
    await until(async () => (await turns().count()) > tcE, 5000);
    const eTurn = turns().filter({ hasText: SAID.hiSame }).last();
    check('e4', 'tapping es-tap-customer attributes the turn to the customer', (await eTurn.getAttribute('data-speaker').catch(() => null)) === 'customer', String(await eTurn.getAttribute('data-speaker').catch(() => null)));
    const tapBox = await page.locator('[data-voice="es-tap-customer"]').first().boundingBox().catch(() => null);
    check('e5', 'tap targets ≥ 44 px tall', !tapBox || tapBox.height >= 44, tapBox ? `${Math.round(tapBox.height)} px` : 'hidden after the tap');
    await heard(SAID.hiStop);
    await until(async () => (await interp())?.active === false, 5000);
    check('i4', 'Hindi: "interpreter band karo" stops it', (await interp())?.active === false && !(await pillLabel()).includes('INTERPRETER'), `"${await pillLabel()}"`);

    // ── j. no audio kept ──
    console.log('\n[j] no audio files');
    await sleep(1500);
    const files = listFiles(audioDir);
    check('j1', 'no files in the temp AUDIO_DIR after the run', files.length === audioBefore, files.map((f) => path.relative(audioDir, f)).slice(0, 5).join(', '));

    check('z1', 'no page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
    if (otherCalls.length) console.log(`  (other model calls answered 500: ${[...new Set(otherCalls)].join(', ')})`);
    if (unmatched.length) console.log(`  (mock had no reply for: ${JSON.stringify([...new Set(unmatched)])})`);
    console.log(`  /api/interpret calls: ${apiLog.map((a) => `${a.url.replace('/api/interpret/', '')}:${a.status}`).join(' ')}`);
    if (process.env.VERBOSE) console.log(JSON.stringify({ apiLog, sayTurns }, null, 1));
  } catch (e) {
    failures++;
    console.log('  FAIL fatal:', (e as Error)?.stack || e);
  } finally {
    await browser?.close().catch(() => {});
    server.kill();
    mock.close();
    await sleep(500);
    // back to English in this temp DB only (it is thrown away anyway)
    if (!process.env.KEEP) { try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* temp */ } }
    const errs = serverLog.join('').split(/\r?\n/).filter((l) => /error|exception/i.test(l)).map((l) => l.replace(/AIza[0-9A-Za-z_-]+/g, '***')).slice(0, 8);
    if (errs.length) console.log(`  server log errors:\n    ${errs.join('\n    ')}`);
  }
  clearTimeout(watchdog);
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} checks passed${failures ? ` — ${failures} FAIL` : ''}`);
  process.exit(failures ? 1 : 0);
}

main();
