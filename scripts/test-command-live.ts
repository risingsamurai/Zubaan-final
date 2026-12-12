// scripts/test-command-live.ts — the Command Center's Gemini Live TOOL mode in a real browser, against a MOCK
// Live socket (Playwright routeWebSocket). Runs its own server (port 4393, temporary database); the server mints
// the real locked setup through a local token mock, so no key and no network are used. Never touches port 4000.
// Checks:
//   [1] the locked setup: tools of Working features only, BLOCKING, persona, resumption, languages
//   [2] a tool response goes back only AFTER the app finished the step, with the real result
//   [3] reads run and show their screen; the say line is code-made (numbers from the records)
//   [4] a write only proposes: nothing saved; tool calls wait; "haan sahi hai" → the existing gate saves
//   [5] number guard: Gemini says a number that is not in the line → audio cut, line re-said by the device voice, logged
//   [6] features not ready are refused; speech in another script is never run
//   [7] "ruko" cuts Gemini's audio locally (< 100 ms); Gemini never speaks first
//   [8] language switch: set_language → new token with the reply language and the resumption handle (< 1.5 s);
//       "reply in English" works locally too
//   [9] exit_command_center returns to the screen before; [10] no token → OFFLINE · browser voice
import { chromium, type WebSocketRoute } from 'playwright';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');
const PORT = 4393;
const MOCK_PORT = 4394;
const BASE = `http://localhost:${PORT}`;
const MOCK_WS = 'wss://live.mock.invalid/ws';
let failures = 0;
const results: Array<{ name: string; ok: boolean }> = [];
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  results.push({ name, ok });
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const postJson = async (p: string, body: unknown) => (await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
const getJson = async (p: string) => (await fetch(BASE + p)).json();
const silenceB64 = Buffer.alloc(2400 * 2).toString('base64');

async function main() {
  // Token mock (stands in for generativelanguage auth_tokens) and a dead planner base (no real Gemini calls).
  const tokenBodies: any[] = [];
  const mock = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url?.includes('auth_tokens')) { try { tokenBodies.push(JSON.parse(body)); } catch { /* */ } res.end(JSON.stringify({ name: `auth_tokens/mock${tokenBodies.length}` })); return; }
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'no tool' }] } }] }));
    });
  }).listen(MOCK_PORT);

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-cmdlive-'));
  const env: NodeJS.ProcessEnv = {
    ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, AUDIO_DIR: path.join(dataDir, 'audio'), PUBLIC_BASE_URL: '',
    GEMINI_API_KEY: 'mock-key-not-real', GEMINI_API_BASE: `http://localhost:${MOCK_PORT}/v1beta`,
    GEMINI_LIVE_TOKEN_URL: `http://localhost:${MOCK_PORT}/v1beta/auth_tokens`, GEMINI_BROWSER_LIVE_WS: MOCK_WS, BRAIN_MODE: 'classic', ZUBAAN_VOICE_MODE: 'hybrid',
  };
  delete env.GROQ_API_KEY;
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  let browser: any;
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    const d = await postJson('/api/drafts', { customer_name: 'Ravi', item: '2 shirt', total_amount: 1600, advance_paid: 500 });
    await postJson(`/api/drafts/${d.draft_id}/confirm`, {});
    const orderId = Number(d.commitment_id || d.draft_id);

    const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
    browser = await chromium.launch({ args }).catch(() => chromium.launch({ channel: 'chrome', args }));
    const context = await browser.newContext({ permissions: ['microphone'], viewport: { width: 1366, height: 768 } });
    const page = await context.newPage();
    await page.addInitScript(() => { (window as any).__zubaanSpokenLog = []; (window as any).__zubaanUtteredLog = []; (window as any).__cmdEvents = []; (window as any).__waOpened = 0; const o = window.open.bind(window); window.open = ((u?: any, ...a: any[]) => { if (/wa\.me|whatsapp/i.test(String(u))) { (window as any).__waOpened++; return null; } return o(u, ...a); }) as any; window.addEventListener('zubaan:command-event', (e: any) => (window as any).__cmdEvents.push(e.detail)); });
    page.on('pageerror', (e: Error) => { failures++; console.log('  ✗ page error:', e.message); });

    // Mock Gemini Live socket
    let socket: WebSocketRoute | null = null;
    const setups: any[] = [];
    const sockets: number[] = [];
    const toolResponses: Array<{ id: string; name: string; response: any; at: number }> = [];
    const toolCallAt: Record<string, number> = {};
    const ownerTexts: string[] = [];
    await page.routeWebSocket(/live\.mock\.invalid/, (ws: WebSocketRoute) => {
      socket = ws;
      sockets.push(Date.now());
      ws.onMessage((raw) => {
        const m = JSON.parse(String(raw));
        if (m.setup) { setups.push({ setup: m.setup, at: Date.now() }); ws.send(JSON.stringify({ setupComplete: {} })); return; }
        if (m.toolResponse) for (const f of m.toolResponse.functionResponses || []) toolResponses.push({ ...f, at: Date.now() });
        // A line the app asks Gemini to say (SAY: …): spoken back as written, then the turn ends.
        const t = m.clientContent?.turns?.[0]?.parts?.[0]?.text;
        if (typeof t === 'string' && !t.startsWith('SAY:')) ownerTexts.push(t);
        if (typeof t === 'string' && t.startsWith('SAY:')) {
          ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: silenceB64 } }] } } }));
          ws.send(JSON.stringify({ serverContent: { outputTranscription: { text: t.slice(4).trim() } } }));
          ws.send(JSON.stringify({ serverContent: { turnComplete: true } }));
        }
      });
    });
    let n = 0;
    const owner = (text: string) => socket!.send(JSON.stringify({ serverContent: { inputTranscription: { text } } }));
    const call = (name: string, a: Record<string, unknown> = {}) => { const id = `t${++n}`; toolCallAt[id] = Date.now(); socket!.send(JSON.stringify({ toolCall: { functionCalls: [{ id, name, args: a }] } })); return id; };
    const speak = (text: string) => {
      socket!.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: silenceB64 } }] } } }));
      socket!.send(JSON.stringify({ serverContent: { outputTranscription: { text } } }));
    };
    const turnEnd = () => socket!.send(JSON.stringify({ serverContent: { turnComplete: true } }));
    const waitResp = async (id: string, ms = 8000) => { for (let i = 0; i < ms / 50; i++) { const r = toolResponses.find((x) => x.id === id); if (r) return r; await sleep(50); } return null; };
    const nodes = async () => page.locator('[data-testid="cmd-node"]').evaluateAll((els: Element[]) => els.map((e) => `${e.getAttribute('data-kind')}:${e.getAttribute('data-status')}`));
    const commitment = async () => (await getJson(`/api/commitments/${orderId}`).catch(() => null)) as any;
    const bal = (c: any) => Number(c?.balance ?? c?.commitment?.balance);

    await page.goto(BASE);
    await page.evaluate(() => localStorage.setItem('zubaan.lang', 'hi-IN'));
    await page.reload();
    await page.waitForFunction(() => Boolean((window as any).__zubaanLive), null, { timeout: 15000 });
    await page.evaluate(() => (window as any).__zubaanRecognizer.feedFinal('Promise Ledger kholo', 0.95));
    await page.waitForTimeout(500);

    console.log('\n[1] Opening the Command Center pre-warms a Gemini Live session in TOOL mode, with the locked setup');
    const t0 = Date.now();
    await page.locator('[data-voice="nav-command"]').click();
    for (let i = 0; i < 60 && !setups.some((s) => s.setup.tools?.[0]?.functionDeclarations?.length > 1); i++) await sleep(100);
    const cmdSetup = setups.find((s) => s.setup.tools?.[0]?.functionDeclarations?.length > 1);
    check('socket opened when the Command Center opened (pre-warm), before the owner spoke', Boolean(cmdSetup), cmdSetup ? `${cmdSetup.at - t0} ms` : 'no command setup');
    const decls: any[] = cmdSetup?.setup.tools[0].functionDeclarations || [];
    const names = decls.map((x) => x.name);
    check('the token request locked this same setup on the server (mode command)', tokenBodies.some((b) => JSON.stringify(b.bidiGenerateContentSetup?.tools) === JSON.stringify(cmdSetup?.setup.tools)));
    check('tools of Working features: reads, navigation and propose-only writes', ['nav_open', 'order_open', 'read_daily_hisaab', 'read_risk_list', 'order_create', 'order_record_payment', 'dependency_report_delay', 'set_language', 'stop', 'exit_command_center'].every((x) => names.includes(x)), `${names.length} tools`);
    check('customer link tools exposed (send_to_customer, ui_copy_link); not exposed: ui_open_whatsapp, brain mode (ui_press is exposed: every control by its id)', names.includes('ui_press') && names.includes('send_to_customer') && names.includes('ui_copy_link') && !['ui_open_whatsapp', 'settings_change_brain_mode'].some((x) => names.includes(x)));
    check('writes, ui_press and report_owner_reply are BLOCKING (Gemini waits for the real result); reads and page moves NON_BLOCKING (talk while acting)', decls.filter((x) => ['order_create', 'order_record_payment', 'order_change_date', 'dependency_add', 'ui_press', 'report_owner_reply', 'set_language'].includes(x.name)).every((x) => x.behavior === 'BLOCKING') && decls.find((x) => x.name === 'nav_open')?.behavior === 'NON_BLOCKING');
    check('persona system instruction locked in', /You are Zubaan, a multilingual voice assistant/.test(cmdSetup?.setup.systemInstruction?.parts?.[0]?.text || ''));
    check('session resumption + context compression on; thoughts off', Boolean(cmdSetup?.setup.sessionResumption) && Boolean(cmdSetup?.setup.contextWindowCompression) && cmdSetup?.setup.generationConfig?.thinkingConfig?.includeThoughts === false);
    check('speech language = reply language (hi-IN), transcription = input language', cmdSetup?.setup.generationConfig?.speechConfig?.languageCode === 'hi-IN' && JSON.stringify(cmdSetup?.setup.inputAudioTranscription?.languageCodes) === '["hi-IN"]');
    check('pill shows the language tag HI → HI', (await page.locator('[data-testid="pill-lang"]').innerText().catch(() => '')).includes('HI → HI'));

    console.log('\n[2] A tool response goes back only after the app has finished the step');
    await page.route('**/api/command/tool', async (route: any) => { await sleep(700); await route.continue(); });
    owner('Ravi ka order dikhao');
    const id1 = call('order_open', { customer_name: 'Ravi' });
    await sleep(300);
    const early = toolResponses.find((x) => x.id === id1);
    const activeDuring = (await nodes()).some((x) => x === 'step:active');
    check('no response while the step is still running (no fake "ok")', !early && activeDuring, JSON.stringify(await nodes()));
    const r1 = await waitResp(id1);
    check('response after the step (> 700 ms server delay)', Boolean(r1) && r1!.at - toolCallAt[id1] >= 700, r1 ? `${r1.at - toolCallAt[id1]} ms` : 'none');
    check('response carries the real result and a code-made say line', r1?.response?.ok === true && /Ravi/.test(String(r1?.response?.say)), JSON.stringify(r1?.response));
    check('the order screen is open', (await page.evaluate(() => document.body.innerText)).includes('Ravi'));
    await page.unroute('**/api/command/tool');
    speak(String(r1?.response?.say || '')); turnEnd();
    await page.waitForTimeout(400);
    const brain = async () => page.locator('[data-testid="brain-node"]').evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute('data-node'), e.getAttribute('data-state')])));
    const b1 = await brain();
    const toolBox = (await page.locator('[data-node="tool"]').textContent()) || '';
    check('Live Brain: You, Gemini Live, Plan check and Tool lit from the real tool events; the tool box says the step in words (no internal tool name)', b1.you === 'ok' && b1.model === 'ok' && b1.check === 'ok' && b1.tool === 'ok' && /Order opened|Screen opened|ऑर्डर खोला|स्क्रीन खोली/.test(toolBox) && !/[a-z]+_[a-z]+/.test(toolBox), `${JSON.stringify(b1)} ${toolBox}`);
    check('Live Brain names the engine in plain words (Gemini Live, no internal detail); 5 step chips', /^Gemini Live/.test(await page.locator('[data-testid="brain-model"]').innerText().catch(() => '')) && (await page.locator('[data-testid="brain-chips"] li').count()) === 5);
    check('circles: Suna ✓ → Samjha ✓ → step ✓ (from real events)', JSON.stringify(await nodes()).includes('step:ok') && (await nodes())[0] === 'heard:ok', JSON.stringify(await nodes()));

    // real per-stage times (not one shared number): transcript → tool call → plan check → tool → server done → UI rendered
    await page.waitForTimeout(200);
    const stg: any = await page.evaluate('(() => { const s = window.__zubaanStages || []; return s.length ? s[s.length - 1].ms : null; })()');
    const seq = stg ? [stg.toolCall, stg.check, stg.exec, stg.serverDone, stg.uiRendered] : [];
    check('Live Brain stages are real and in order: tool call ≤ plan check ≤ tool ≤ server done ≤ screen rendered', seq.length === 5 && seq.every((x: any) => typeof x === 'number') && seq.every((x: number, i: number) => i === 0 || x >= seq[i - 1]), JSON.stringify(stg));
    const boxTimes = await page.locator('[data-testid="brain-node"]').evaluateAll((els) => els.map((e) => (e.textContent || '').match(/\d+(\.\d+)?\s*(ms|s)\b/)?.[0] || ''));
    const timed = boxTimes.filter(Boolean);
    check('each stage is its own clock: plan check is stamped by the server before the 700 ms network wait ends (not at the response)', stg && stg.serverDone - stg.check >= 600, stg ? `check ${stg.check} ms, server done ${stg.serverDone} ms` : 'none');
    check('Live Brain boxes show their own times (not the same number in You, Gemini Live and Plan check)', timed.length >= 4 && new Set(boxTimes.slice(0, 3).filter(Boolean)).size >= 2, JSON.stringify(boxTimes));
    check('server done → screen rendered under 300 ms (ghost cursor never holds the step)', stg && stg.uiRendered - stg.serverDone < 300, stg ? `${stg.uiRendered - stg.serverDone} ms` : 'none');

    console.log('\n[2b] A data question uses a DATA tool: names, amounts and dates from the records');
    const sum: any = await getJson('/api/summary?lang=hi').catch(() => null);
    owner('is hafte ke 29000 kin ordero ke hain');
    const idd = call('read_due_this_week', {});
    const rd = await waitResp(idd);
    const dueSay = String(rd?.response?.say || '');
    const first = sum?.due?.items?.[0];
    check('read_due_this_week answers with the code-made list (customer, ₹ amount, date) or says nothing is due', rd?.response?.ok === true && (sum?.due?.count ? dueSay.includes(first.name) && /₹/.test(dueSay) && /\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/.test(dueSay) : /kuch baaki nahi|Nothing is due/.test(dueSay)), dueSay);
    check('the spoken total equals the screen summary total (same code)', !sum?.due?.count || sum.due.count < 2 || dueSay.includes(`₹${Math.round(sum.due.total).toLocaleString('en-IN')}`), `${sum?.due?.total}`);
    speak(dueSay); turnEnd();
    await page.waitForTimeout(300);

    console.log('\n[3] A read: Daily Hisaab opens, the line has the records\' numbers');
    owner('aaj ka hisaab batao');
    const id2 = call('read_daily_hisaab', { date: '2026-01-01' });
    const r2 = await waitResp(id2);
    check('read ran: ok + say line from code', r2?.response?.ok === true && /\d/.test(String(r2?.response?.say)), String(r2?.response?.say));
    check('Daily Hisaab screen shown', (await page.locator('[data-voice="daily-hisaab-screen"], [data-testid="daily-hisaab"]').count()) > 0 || /Hisaab/i.test(await page.evaluate(() => document.body.innerText)));
    speak(String(r2?.response?.say || '')); turnEnd();
    await page.waitForTimeout(300);

    console.log('\n[3b] show_visual: a chart built from the database');
    owner('baaki paisa chart mein dikhao');
    const idv = call('show_visual', { kind: 'bar', topic: 'balances' });
    const rv = await waitResp(idv);
    await page.waitForTimeout(300);
    const vItems = await page.locator('[data-testid="command-visual"] [data-testid="visual-item"]').count();
    const apiBal = ((await getJson('/api/commitments').catch(() => [])) as any[]).filter((c) => Number(c.balance) > 0).length;
    check('show_visual answered ok and a bar chart is drawn with one bar per order with a balance (from the DB)', rv?.response?.ok === true && (await page.locator('[data-testid="command-visual"][data-kind="bar"]').count()) === 1 && vItems === Math.min(6, apiBal), `${vItems} bars, ${apiBal} orders with a balance`);
    await page.click('[data-testid="command-visual-close"]');
    check('the chart closes (cmd-visual-close)', (await page.locator('[data-testid="command-visual"]').count()) === 0);
    turnEnd();
    await page.waitForTimeout(300);
    owner('woh Ravi wala order dhoondo');
    const ids = call('search_by_meaning', { query: 'Ravi shirt' });
    const rs = await waitResp(ids);
    await page.waitForTimeout(300);
    const sTags = await page.locator('[data-testid="command-visual"][data-topic="search"] [data-testid="visual-tag"]').allInnerTexts();
    check('search_by_meaning finds Ravi\'s order and marks it (mock key: basic search, tagged)', rs?.response?.ok === true && sTags.length > 0 && sTags.every((t) => /basic|saadhi/i.test(t)), JSON.stringify(sTags));
    await page.click('[data-testid="command-visual-close"]').catch(() => {});
    turnEnd(); await page.waitForTimeout(300);
    owner('Ravi ka order kholo, nahi nahi, hisaab wala');
    const idc1 = call('nav_open', { target: 'promise-ledger' }); await waitResp(idc1);
    const idc2 = call('nav_open', { target: 'daily-hisaab' }); await waitResp(idc2);
    await page.waitForTimeout(300);
    check('mid-sentence correction: the earlier step stays on screen, struck through', (await page.locator('[data-testid="cmd-node"][data-superseded="1"]').count()) === 1);
    turnEnd();
    await page.waitForTimeout(300);

    console.log('\n[4] A write only proposes; the existing gate saves after the owner\'s yes');
    const before = await commitment();
    owner('Ravi ne 300 diye');
    const id3 = call('order_record_payment', { customer_name: 'Ravi', amount: '300' });
    const r3 = await waitResp(id3);
    check('proposal, not saved: the say line is the code-made read-back with 300', r3?.response?.proposal === true && /300/.test(String(r3?.response?.say)), String(r3?.response?.say));
    speak(String(r3?.response?.say || '')); turnEnd();
    await page.waitForTimeout(500);
    const mid = await commitment();
    check('nothing saved before the yes (balance unchanged)', bal(mid) === bal(before) && Number.isFinite(bal(before)), `${bal(before)} → ${bal(mid)}`);
    const b4 = await brain();
    check('Live Brain: a proposed write lights Plan check and Database amber (nothing saved), insight says the AI only proposes', b4.check === 'wait' && b4.db === 'wait' && (await page.locator('[data-testid="brain-insight"]').getAttribute('data-insight')) === 'insightWait', JSON.stringify(b4));
    check('robot amber + "say haan" tag', (await page.locator('[data-testid="command"]').getAttribute('data-robot')) === 'waiting' && (await page.locator('[data-testid="command-say-haan"]').count()) === 1);
    owner('aur ek order banao');
    const id4 = call('order_create', { customer_name: 'Mohan', total_amount: '900' });
    const r4 = await waitResp(id4);
    check('while waiting, Gemini\'s tool calls are refused (WAITING_FOR_OWNER)', r4?.response?.ok === false && r4?.response?.error === 'WAITING_FOR_OWNER', JSON.stringify(r4?.response));
    turnEnd();
    await page.waitForTimeout(600);
    owner('haan sahi hai'); turnEnd();
    let after: any = null;
    for (let i = 0; i < 40; i++) { after = await commitment(); if (bal(after) !== bal(before)) break; await sleep(150); }
    check('"haan sahi hai" → saved through the existing confirm (balance - 300)', bal(after) === bal(before) - 300, `${bal(before)} → ${bal(after)}`);
    const all = await getJson('/api/commitments').catch(() => []);
    check('no Mohan order was created', !JSON.stringify(all).includes('Mohan'));
    await page.waitForTimeout(300);
    const b5 = await brain();
    check('Live Brain after the yes: Database lit (saved), chip 05 says Saved', b5.db === 'ok' && (await page.locator('[data-testid="brain-chips"] li').last().getAttribute('data-key')) === 'saved', JSON.stringify(b5));
    await page.click('[data-testid="brain-pause"]');
    const frozenB = JSON.stringify(await brain());
    owner('aur kya');
    await page.waitForTimeout(300);
    check('PAUSE freezes the card (a new owner line does not change it)', JSON.stringify(await brain()) === frozenB && (await page.locator('[data-testid="brain-pause"]').getAttribute('aria-pressed')) === 'true');
    await page.click('[data-testid="brain-pause"]'); turnEnd();
    await page.click('[data-testid="brain-replay"]');
    await page.waitForTimeout(500);
    check('Replay plays the last real run back (data-replay on, You lit first)', (await page.locator('[data-testid="live-brain"]').getAttribute('data-replay')) === '1' && (await brain()).you !== 'idle');
    await page.click('[data-testid="brain-toggle"]');
    check('collapsed to one line', (await page.locator('[data-testid="live-brain"]').getAttribute('data-open')) === '0' && (await page.locator('[data-testid="brain-node"]').count()) === 0);
    await page.click('[data-testid="brain-toggle"]');
    await page.waitForTimeout(3500);

    console.log('\n[4b] Memory: told only through the yes; forget only after the yes');
    const mem = async () => ((await getJson('/api/memory').catch(() => ({ items: [] }))) as any).items as any[];
    const m0 = await mem();
    const memOpen = async () => { const t = page.locator('[data-testid="memory-toggle"]'); if ((await t.getAttribute('aria-expanded')) !== 'true') { await t.click(); await page.waitForTimeout(300); } };
    check('Memory is one chip by default (no rows, no header row), the count on it', (await page.locator('[data-testid="command-memory"] [data-testid="memory-item"]').count()) === 0 && (await page.locator('[data-testid="command-memory"] .zc-brain-head').count()) === 0 && new RegExp(`· ${m0.length}\\b`).test(await page.locator('[data-testid="memory-toggle"]').innerText()), `${m0.length} entries`);
    await memOpen();
    check('Chip opens it inline: at most 3 one-line rows', (await page.locator('[data-testid="command-memory"] [data-testid="memory-item"]').count()) === Math.min(3, m0.length));
    owner('aaj ka hisaab'); turnEnd(); await page.waitForTimeout(300);
    check('a new command closes it', (await page.locator('[data-testid="memory-toggle"]').getAttribute('aria-expanded')) === 'false');
    owner('yaad rakho Ravi ko pocket wali shirt pasand hai');
    const idm = call('memory_remember', { kind: 'preference', subject: 'Ravi', value: 'likes a shirt with a pocket' });
    const rm = await waitResp(idm);
    check('memory_remember only proposes (read-back names Ravi), nothing saved yet', rm?.response?.proposal === true && /Ravi/.test(String(rm?.response?.say)) && (await mem()).length === m0.length, String(rm?.response?.say));
    check('Live Brain shows the MEMORY tag', (await page.locator('[data-testid="brain-memory-tag"]').count()) === 1, String(await page.locator('[data-testid="live-brain"]').getAttribute('data-replay')) + ' ' + (await page.locator('[data-testid="brain-node"][data-node="tool"]').innerText().catch(() => '?')));
    speak(String(rm?.response?.say || '')); turnEnd();
    await page.waitForTimeout(600);
    owner('haan'); turnEnd();
    let m1: any[] = [];
    for (let i = 0; i < 40; i++) { m1 = await mem(); if (m1.length > m0.length) break; await sleep(150); }
    const told = m1.find((x) => x.subject === 'Ravi' && /pocket/.test(x.value));
    check('"haan" → the memory is saved as told', Boolean(told) && told.source === 'told', JSON.stringify(told || null));
    await page.waitForTimeout(500);
    await memOpen();
    const row = page.locator('[data-testid="memory-item"]', { hasText: 'pocket' });
    check('the new entry appears on the Memory card (live update)', (await row.count()) === 1);
    if (told && (await row.count()) === 1) {
      await row.locator('[data-testid="memory-forget"]').click();
      await page.waitForTimeout(500);
      check('Forget only asks: still there, robot waits for "haan"', (await mem()).some((x) => x.id === told.id) && (await page.locator('[data-testid="command"]').getAttribute('data-robot')) === 'waiting');
      owner('haan'); turnEnd();
      let gone = false;
      for (let i = 0; i < 40; i++) { if (!(await mem()).some((x) => x.id === told.id)) { gone = true; break; } await sleep(150); }
      check('"haan" → forgotten', gone);
    }
    await page.waitForTimeout(800);

    console.log('\n[5] Number guard');
    await page.waitForTimeout(800);
    await page.evaluate(() => { (window as any).__zubaanUtteredLog.length = 0; });
    owner('kitna baaki hai Ravi ka');
    const id5 = call('read_balance_summary', { customer_name: 'Ravi' });
    const r5 = await waitResp(id5);
    const line5 = String(r5?.response?.say || '');
    speak('Ravi ji ke 9999 rupaye baaki hain');
    await page.waitForTimeout(800);
    const uttered = await page.evaluate(() => (window as any).__zubaanUtteredLog.slice());
    check('wrong number → the code-made line is said again by the device voice', uttered.some((u: string) => u === line5), `${JSON.stringify(uttered)} vs ${line5}`);
    const glog = await getJson('/api/command/guard');
    check('mismatch logged (numbers only, no audio, no text)', Array.isArray(glog) && glog.some((g: any) => g.extra.includes(9999)) && !JSON.stringify(glog).includes('Ravi'), JSON.stringify(glog));
    turnEnd();
    await page.waitForTimeout(300);

    console.log('\n[5b] Language guard: reply language Hindi, Gemini opens in English → audio cut, the app line said instead');
    await page.evaluate(() => { (window as any).__zubaanUtteredLog.length = 0; (window as any).__cmdEvents.length = 0; });
    owner('Promise Ledger kholo');
    const id5b = call('nav_open', { target: 'promise-ledger' });
    const r5b = await waitResp(id5b);
    const line5b = String(r5b?.response?.say || '');
    speak('Opening the Promise Ledger for you.');
    turnEnd();
    await page.waitForTimeout(900);
    const ev5b = await page.evaluate(() => (window as any).__cmdEvents.map((e: any) => e.type));
    const utt5b = await page.evaluate(() => (window as any).__zubaanUtteredLog.slice());
    check('English opening under a Hindi reply is caught (language-guard event)', ev5b.includes('language-guard'), JSON.stringify(ev5b.slice(-6)));
    check('the app line (reply language) is said by the device voice instead', Boolean(line5b) && utt5b.some((u: string) => u === line5b), `${JSON.stringify(utt5b)} vs ${line5b}`);
    const glog5b = await getJson('/api/command/guard');
    check('logged as a language guard (no text)', Array.isArray(glog5b) && glog5b.some((g: any) => g.kind === 'language') && !JSON.stringify(glog5b).includes('Opening'), JSON.stringify(glog5b.slice(-2)));
    check('only that one turn flagged (the app\'s own Hindi lines in earlier turns are never flagged)', glog5b.filter((g: any) => g.kind === 'language').length === 1, String(glog5b.filter((g: any) => g.kind === 'language').length));
    await page.evaluate(() => { (window as any).__cmdEvents.length = 0; });
    owner('ChainMind kholo');
    const id5c = call('nav_open', { target: 'chainmind' });
    await waitResp(id5c);
    speak('ChainMind khol rahi hoon.');
    turnEnd();
    await page.waitForTimeout(700);
    check('a Hindi opening is not flagged', !(await page.evaluate(() => (window as any).__cmdEvents.map((e: any) => e.type))).includes('language-guard'));

    console.log('\n[6] WhatsApp: a code-made message and a preview; she asks first; not ready / other script');
    owner('Ravi ko link bhejo');
    const id6 = call('send_to_customer', { customer_name: 'Ravi' });
    const r6 = await waitResp(id6);
    check('send_to_customer prepares the message and asks before opening WhatsApp (nothing sent, nothing saved)', r6?.response?.ok === true && r6?.response?.proposal === false && /WhatsApp/.test(String(r6?.response?.say)), JSON.stringify(r6?.response));
    let prev = 0;
    for (let i = 0; i < 30 && !prev; i++) { prev = await page.locator('[data-testid="wa-preview"]').count(); if (!prev) await page.waitForTimeout(150); }
    check('the preview is shown; WhatsApp is not opened by code before a yes', prev === 1 && (await page.evaluate(() => (window as any).__waOpened || 0)) === 0);
    await page.locator('[data-voice="wa-cancel"]').click().catch(() => {});
    turnEnd(); await page.waitForTimeout(300);
    owner('dispute kholo');
    const id6b = call('ui_open_whatsapp', { customer_name: 'Ravi' });
    const r6b = await waitResp(id6b);
    check('a tool that is not exposed is refused with a reason', r6b?.response?.ok === false && r6b?.response?.error === 'COMMAND_TOOL_NOT_READY', JSON.stringify(r6b?.response));
    turnEnd(); await page.waitForTimeout(300);
    const screenBefore = await page.evaluate(() => document.body.innerText.length);
    owner('روی کا آرڈر کھولو');
    const id7 = call('nav_open', { target: 'settings' });
    const r7 = await waitResp(id7);
    check('speech in another script is never run', r7?.response?.error === 'NOT_UNDERSTOOD' && !(await page.evaluate(() => /Brain mode|Dimaag/i.test(document.body.innerText))), JSON.stringify(r7?.response));
    void screenBefore;
    turnEnd(); await page.waitForTimeout(300);

    console.log('\n[7] "ruko" stops Gemini\'s audio locally; Gemini never speaks first');
    owner('Ravi ka order dikhao');
    const id8 = call('order_open', { customer_name: 'Ravi' });
    await waitResp(id8);
    for (let i = 0; i < 6; i++) speak('Ravi ji ka order khol diya.');
    owner(' ruko');
    await page.waitForTimeout(200);
    const stopped = await page.evaluate(() => (window as any).__cmdEvents.filter((e: any) => e.type === 'stopped').slice(-1)[0]);
    check('"ruko" heard → audio cut locally (< 100 ms)', Boolean(stopped) && stopped.ms < 100, JSON.stringify(stopped));
    check('Gemini audio queue empty after ruko', !(await page.evaluate(() => (window as any).__zubaanLive.isPlaying())));
    turnEnd(); await page.waitForTimeout(400);
    owner('Ravi ka hisaab');
    for (let i = 0; i < 6; i++) speak('Ravi ji ka hisaab yeh hai.');
    await page.waitForTimeout(150);
    const playingBefore = await page.evaluate(() => (window as any).__zubaanLive.isPlaying());
    socket!.send(JSON.stringify({ serverContent: { interrupted: true } }));
    await page.waitForTimeout(150);
    const barge = await page.evaluate(() => (window as any).__zubaanLive.bargeStops.slice(-1)[0]);
    check('barge-in (server interrupted while she speaks): playback stops < 150 ms', playingBefore && typeof barge === 'number' && barge < 150 && !(await page.evaluate(() => (window as any).__zubaanLive.isPlaying())), `${barge} ms`);
    turnEnd(); await page.waitForTimeout(400);
    const dropped0 = await page.evaluate(() => (window as any).__zubaanLive.droppedChunks);
    speak('Namaste! Main Zubaan hoon.'); // no owner speech in this turn
    turnEnd();
    await page.waitForTimeout(300);
    check('audio without the owner speaking first is dropped', (await page.evaluate(() => (window as any).__zubaanLive.droppedChunks)) > dropped0);

    console.log('\n[8] Language: Hindi in → Tamil out, with the session resumed');
    socket!.send(JSON.stringify({ sessionResumptionUpdate: { resumable: true, newHandle: 'resume-h1' } }));
    const tokensBefore = tokenBodies.length;
    owner('ab Tamil mein bolo');
    const id9 = call('set_language', { reply: 'ta' });
    const r9 = await waitResp(id9);
    const tSwitch = Date.now();
    check('set_language answered with a code-made line', r9?.response?.ok === true && /Tamil/.test(String(r9?.response?.say)), String(r9?.response?.say));
    turnEnd();
    for (let i = 0; i < 60 && setups.filter((s) => s.at > tSwitch).length === 0; i++) await sleep(50);
    const newSetup = setups.find((s) => s.at > tSwitch);
    const lastToken = tokenBodies[tokenBodies.length - 1]?.bidiGenerateContentSetup;
    check('a new token locks reply ta, input hi', tokenBodies.length > tokensBefore && lastToken?.generationConfig?.speechConfig?.languageCode === 'ta' && JSON.stringify(lastToken?.inputAudioTranscription?.languageCodes) === '["hi-IN"]');
    check('the new session resumes with the handle (context carried over)', lastToken?.sessionResumption?.handle === 'resume-h1', JSON.stringify(lastToken?.sessionResumption));
    check('switch done < 1.5 s after the tool answer (mock socket)', Boolean(newSetup) && newSetup!.at - tSwitch < 1500, newSetup ? `${newSetup.at - tSwitch} ms` : 'no new setup');
    await page.waitForTimeout(500);
    check('pill tag HI → TA', (await page.locator('[data-testid="pill-lang"]').innerText().catch(() => '')).includes('HI → TA'));
    // local: "reply in English" (Gemini did not act on it)
    const tokensB = tokenBodies.length;
    owner('reply in English'); turnEnd();
    for (let i = 0; i < 60 && tokenBodies.length === tokensB; i++) await sleep(50);
    check('"reply in English" switches locally (no tool needed)', tokenBodies.length > tokensB && tokenBodies[tokenBodies.length - 1]?.bidiGenerateContentSetup?.generationConfig?.speechConfig?.languageCode === 'en-IN');
    await page.waitForTimeout(600);
    // one source of truth: header, pill and top bar show the same tag
    const tags = await page.evaluate(() => ['command-langs', 'pill-lang', 'topnav-langs'].map((id) => (document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim().toUpperCase().match(/[A-Z]{2,3} → [A-Z]{2,3} · [A-Z]{2,3}/)?.[0] || ''));
    check('header, pill and top bar show the same input → reply · screen', tags[0] !== '' && tags.every((t) => t === tags[0]), JSON.stringify(tags));
    // the transcript tag comes from what was said: an English line under a Hindi input is tagged EN
    owner('thank you very much'); turnEnd();
    await page.waitForTimeout(500);
    const tagLine = await page.evaluate(() => [...document.querySelectorAll('[data-testid="command-caption"] p.zc-cap, [data-testid="command-lines"] li')].map((l) => (l as HTMLElement).innerText).find((t) => t.includes('thank you very much')) || '');
    check('English line tagged EN (not HI)', /(^|· )en/i.test(tagLine.trim()) && !/(^|· )hi/i.test(tagLine.trim()), tagLine);

    console.log('\n[9] exit_command_center returns to the screen before');
    console.log('\n[9b] Typed text / suggestion chips go to Gemini Live (not the text brain); the top bar names Gemini');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('zubaan:command-say', { detail: { text: 'Ravi ka hisaab batao' } })));
    for (let i = 0; i < 30 && !ownerTexts.includes('Ravi ka hisaab batao'); i++) await sleep(100);
    check("typed line sent to the Live session as the owner's turn", ownerTexts.includes('Ravi ka hisaab batao'), JSON.stringify(ownerTexts.slice(-3)));
    const prov = await page.evaluate(() => document.body.innerText.match(/Provider:\s*([^\n]+)/)?.[1] || '');
    check('top bar shows "Provider: Gemini · <voice>" while live', /^Gemini · \w+/.test(prov.trim()), prov);
    // close the typed turn so the next steps start clean
    socket?.send(JSON.stringify({ serverContent: { turnComplete: true } }));
    await page.waitForTimeout(300);

    owner('back');
    const id10 = call('exit_command_center');
    await waitResp(id10);
    await page.waitForTimeout(500);
    check('Command Center closed, URL back', (await page.locator('[data-testid="command"]').count()) === 0 && new URL(page.url()).pathname !== '/command');
    check('back on Promise Ledger', /Promise Ledger|Order, advance/i.test(await page.evaluate(() => document.body.innerText)));
    await page.waitForTimeout(500);
    const lastSetup = setups[setups.length - 1]?.setup;
    check('leaving switches the session back to the normal ear-and-mouth setup', lastSetup?.tools?.[0]?.functionDeclarations?.length === 1 && lastSetup.tools[0].functionDeclarations[0].name === 'owner_turn');
    await page.screenshot({ path: path.join(root, 'docs', 'screens', 'command-live-after-exit.png') }).catch(() => {});

    console.log('\n[10] No token → OFFLINE · browser voice');
    const p2 = await context.newPage();
    await p2.route('**/api/voice/live-token', (route: any) => route.fulfill({ status: 503, json: { code: 'LIVE_NO_KEY', message: 'No key', next_step: 'browser voice' } }));
    await p2.goto(`${BASE}/command`);
    await p2.waitForFunction(() => Boolean((window as any).__zubaanLive), null, { timeout: 15000 });
    await p2.locator('[data-testid="command"]').waitFor({ timeout: 5000 });
    let eng = '';
    for (let i = 0; i < 40; i++) { eng = await p2.locator('[data-testid="command-engine"]').innerText().catch(() => ''); if (/offline/i.test(eng)) break; await sleep(150); }
    check('Command Center falls back to the browser voice + existing brain', /offline · browser voice/i.test(eng), eng);
    await p2.close();

    console.log('\n[11] Token endpoint hangs → OFFLINE · browser voice within 5 s (never stuck on connecting/switching)');
    const p3 = await context.newPage();
    await p3.route('**/api/voice/live-token', () => { /* never answers */ });
    await p3.goto(`${BASE}/command`);
    await p3.locator('[data-testid="command"]').waitFor({ timeout: 8000 });
    const t11 = Date.now();
    let eng3 = '';
    for (let i = 0; i < 70; i++) { eng3 = await p3.locator('[data-testid="command-engine"]').innerText().catch(() => ''); if (/offline/i.test(eng3)) break; await sleep(100); }
    const waited = Date.now() - t11;
    check('offline shown within 5 s of opening', /offline · browser voice/i.test(eng3) && waited <= 5500, `${eng3} after ${waited} ms`);
    await p3.close();
  } finally {
    await browser?.close().catch(() => {});
    server.kill();
    mock.close();
  }
  console.log(failures ? `\n${failures} check(s) failed (${results.length} checks)` : `\nAll ${results.length} Command Live checks passed (mock Live socket, own server, temp DB)`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
