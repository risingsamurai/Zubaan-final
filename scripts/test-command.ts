// scripts/test-command.ts — npm run test:command. Zubaan Command in a browser, by voice, with a LOCAL mock Gemini
// (planner = function calls; confirmation classifier = JSON label). No real key, no network.
// Checks: open by voice → /command; idle feature ring (greyed Partly ones say their reason);
// "Ravi ka order late hai, usko batao aur hisaab dikhao" → circles in order → stops at the write (nothing saved)
// → "haan sahi hai bhej do" (classifier, not the planner) → existing confirm → waiting steps run → done;
// no two voices at once; "ruko" stops speech; "bahar jao" returns to the previous screen; latencies (mock) p50/p90.
import { chromium, type Page } from 'playwright';
import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4390;
const MOCK_PORT = 4391;
const BASE = `http://localhost:${PORT}`;
let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const api = async (p: string) => (await fetch(BASE + p)).json();
const postJson = async (p: string, body: unknown) => (await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };

const calls = { planner: 0, classifier: 0, plannerTexts: [] as string[] };
function plannerReply(userText: string) {
  const fc = (name: string, args: Record<string, unknown> = {}) => ({ functionCall: { name, args } });
  let parts: any[];
  if (/late hai/.test(userText)) parts = [fc('dependency_report_delay', { name: 'Kapda' }), fc('send_to_customer', { customer_name: 'Ravi' }), fc('read_daily_hisaab', {})];
  else if (/hisaab/.test(userText)) parts = [fc('read_daily_hisaab', {})];
  else if (/Promise Ledger/i.test(userText)) parts = [fc('nav_open', { target: 'promise-ledger' })];
  else parts = [{ text: 'no tool' }];
  return { candidates: [{ content: { role: 'model', parts } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } };
}

async function main() {
  const mock = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let j: any = {};
      try { j = JSON.parse(body); } catch { /* */ }
      const sys = j?.systemInstruction?.parts?.[0]?.text || '';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (/You label one reply/.test(sys)) {
        calls.classifier++;
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"intent":"yes","confidence":0.95,"change_text":null}' }] } }] }));
        return;
      }
      const userText = JSON.stringify(j.contents || '');
      if (j.tools) { calls.planner++; calls.plannerTexts.push(userText.slice(-200)); res.end(JSON.stringify(plannerReply(userText))); return; }
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }));
    });
  }).listen(MOCK_PORT);

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-cmd-'));
  const env: NodeJS.ProcessEnv = { ...process.env, ZUBAAN_VOICE_MODE: 'hybrid', PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, AUDIO_DIR: path.join(dataDir, 'audio'), PUBLIC_BASE_URL: '', GEMINI_API_KEY: 'mock-key-not-real', GEMINI_API_BASE: `http://localhost:${MOCK_PORT}/v1beta` };
  delete env.GROQ_API_KEY;
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  const shots = path.join(root, 'screenshots');
  fs.mkdirSync(shots, { recursive: true });
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    const d = await postJson('/api/drafts', { customer_name: 'Ravi', item: '2 shirt', total_amount: 1600, advance_paid: 500 });
    await postJson(`/api/drafts/${d.draft_id}/confirm`, {});
    await postJson('/api/dependencies', { name: 'Kapda', supplier: 'Sharma Textiles' });

    const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
    const page = await (await browser.newContext({ permissions: ['microphone'], viewport: { width: 1440, height: 900 } })).newPage();
    page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
    page.on('popup', (p) => { void p.close(); });
    await page.addInitScript(() => {
      const w = window as any;
      w.__zubaanSpokenLog = []; w.__zubaanUtteredLog = [];
      w.__utterTimes = [] as number[];
      const ul = w.__zubaanUtteredLog; const push = ul.push.bind(ul);
      ul.push = (...a: any[]) => { w.__utterTimes.push(performance.now()); return push(...a); };
      w.__speech = { active: 0, overlaps: 0, speaks: 0, cancels: [] as number[], starts: [] as number[] };
      const ss = window.speechSynthesis;
      if (ss) {
        const speak = ss.speak.bind(ss); const cancel = ss.cancel.bind(ss);
        ss.speak = (u: SpeechSynthesisUtterance) => {
          if (w.__speech.active > 0) w.__speech.overlaps++;
          w.__speech.active = 1; w.__speech.speaks++; w.__speech.starts.push(performance.now());
          const end = () => { w.__speech.active = 0; };
          u.addEventListener('end', end); u.addEventListener('error', end);
          speak(u);
        };
        ss.cancel = () => { w.__speech.active = 0; w.__speech.cancels.push(performance.now()); cancel(); };
      }
    });
    await page.goto(BASE);
    await page.evaluate(() => localStorage.setItem('zubaan.lang', 'hi-IN'));
    await page.reload();
    await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
    const feed = (t: string) => page.evaluate((x) => { (window as any).__t0 = performance.now(); (window as any).__zubaanRecognizer.feedFinal(x, 0.95); }, t);
    const say = async (t: string, ms = 1500) => { await feed(t); await page.waitForTimeout(ms); };
    const spokenLast = async () => (await page.evaluate(() => ((window as any).__zubaanSpokenLog || []).slice(-1)[0] || '')) as string;
    const nodes = async () => page.locator('[data-testid="cmd-node"]').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-kind')}:${e.getAttribute('data-status')}`));

    console.log('\n[1] The main UI gets ONE new top button; "command kholo" opens /command');
    await say('Promise Ledger kholo', 1500);
    await page.screenshot({ path: path.join(shots, 'main-before-command.png') });
    check('one "Zubaan Command" button (data-voice nav-command)', (await page.locator('[data-voice="nav-command"]').count()) === 1);
    await say('command kholo', 1500);
    check('Command open on /command', (await page.locator('[data-testid="command"]').count()) === 1 && new URL(page.url()).pathname === '/command');
    check('welcome spoken', /Zubaan Command khula/.test(await spokenLast()), await spokenLast());
    await page.screenshot({ path: path.join(shots, 'command-idle.png') });

    console.log('\n[2] Idle: every feature is a circle; greyed ones say why');
    const feats = await page.locator('[data-testid="cmd-feature"]').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-feature')}:${e.getAttribute('data-verdict')}`));
    check('feature ring shown (working + partly)', feats.length >= 15 && feats.includes('galla:partly') && feats.includes('hisaab:working'), feats.join(','));
    await say('galla', 1500);
    check('"galla" (Partly) → the reason, nothing opened', /galla chhodo/.test(await spokenLast()), await spokenLast());
    await say('kya kya kar sakte ho', 1500);
    check('"kya kya kar sakte ho" explains features in short lines', /Main yeh kar sakti hoon\. .*Daily Hisaab: Aaj kitna aaya/.test(await spokenLast()));

    console.log('\n[3] One natural command, several steps; it stops at the write');
    const plannerBefore = calls.planner;
    await feed('Ravi ka order late hai, usko batao aur hisaab dikhao');
    const tHeard = await page.evaluate(async () => {
      const t0 = (window as any).__t0;
      for (let i = 0; i < 200; i++) { if (document.querySelector('[data-testid="cmd-node"][data-kind="heard"][data-status="ok"]')) return performance.now() - t0; await new Promise((r) => setTimeout(r, 5)); }
      return -1;
    });
    check('first circle ("Suna") < 300 ms after the end of speech', tHeard >= 0 && tHeard < 300, `${Math.round(tHeard)} ms`);
    await page.waitForTimeout(3500);
    const n1 = await nodes();
    check('circles in order: Suna ✓ → Samjha ✓ → write ⏸ → 2 waiting → Pushti ⏸', JSON.stringify(n1) === JSON.stringify(['heard:ok', 'understood:ok', 'step:wait', 'step:skipped', 'step:skipped', 'confirm:wait']), JSON.stringify(n1));
    check('Gemini planner called once', calls.planner === plannerBefore + 1);
    const rs = await page.locator('[data-testid="command-robot"]').getAttribute('data-state');
    check('robot waits (amber)', rs === 'waiting', String(rs));
    const depBefore = (await api('/api/dependencies')).find((x: any) => x.name === 'Kapda');
    check('nothing saved before the yes', depBefore && depBefore.status !== 'delayed', depBefore?.status);
    await page.screenshot({ path: path.join(shots, 'command-waiting.png') });

    console.log('\n[4] "haan sahi hai bhej do" → restricted classifier → the existing confirm → waiting steps run → done');
    const clsBefore = calls.classifier;
    await say('haan sahi hai bhej do', 5000);
    check('the yes never reaches the planner (exact phrase decided locally, else the restricted classifier)', calls.classifier <= clsBefore + 1 && calls.planner === plannerBefore + 1, `classifier ${calls.classifier - clsBefore}, planner ${calls.planner - plannerBefore}`);
    const depAfter = (await api('/api/dependencies')).find((x: any) => x.name === 'Kapda');
    check('saved by the existing confirm: Kapda delayed', depAfter?.status === 'delayed', depAfter?.status);
    const n2 = await nodes();
    check('all steps ✓ and a "Ho gaya" circle', n2.filter((x) => x.startsWith('step:')).every((x) => x === 'step:ok') && n2.includes('confirm:ok') && n2.includes('done:ok'), JSON.stringify(n2));
    check('robot done (green)', (await page.locator('[data-testid="command-robot"]').getAttribute('data-state')) === 'done');
    await page.screenshot({ path: path.join(shots, 'command-done.png') });

    console.log('\n[5] Voice: never two at once; "ruko" stops speech at once');
    const sp = await page.evaluate(() => (window as any).__speech);
    if (sp.speaks === 0) console.log('  · note: this headless browser has no speech voices, so speechSynthesis never ran; overlap needs the hand test on speakers');
    else check('no overlapping speech', sp.overlaps === 0, `speaks ${sp.speaks}, overlaps ${sp.overlaps}`);
    const ruko: number[] = [];
    for (let i = 0; i < 20; i++) {
      await say('kya kya kar sakte ho', 400);
      const before = (await page.evaluate(() => (window as any).__speech.cancels.length)) as number;
      await feed('ruko');
      const ms = await page.evaluate(async (b) => {
        const w = window as any;
        for (let k = 0; k < 100; k++) { if (w.__speech.cancels.length > b) return w.__speech.cancels[w.__speech.cancels.length - 1] - w.__t0; await new Promise((r) => setTimeout(r, 2)); }
        return -1;
      }, before);
      ruko.push(ms);
      await page.waitForTimeout(150);
    }
    check('"ruko" stops speech < 100 ms (p90)', ruko.every((x) => x >= 0) && pct(ruko, 90) < 100, `p50 ${Math.round(pct(ruko, 50))} ms, p90 ${Math.round(pct(ruko, 90))} ms`);

    console.log('\n[6] Latency over 20 runs (MOCK Gemini): end of speech → first circle, and → the reply handed to the voice');
    const first: number[] = []; const speakStart: number[] = [];
    for (let i = 0; i < 20; i++) {
      await page.evaluate(() => { (window as any).__utterTimes = []; });
      await feed('aaj ka hisaab dikhao');
      const r = await page.evaluate(async () => {
        const w = window as any; const t0 = w.__t0; let f = -1;
        for (let k = 0; k < 600; k++) {
          if (f < 0 && document.querySelector('[data-testid="cmd-node"][data-kind="heard"]')) f = performance.now() - t0;
          if (w.__utterTimes.length) return { f, s: w.__utterTimes[0] - t0 };
          await new Promise((res) => setTimeout(res, 5));
        }
        return { f, s: -1 };
      });
      first.push(r.f); speakStart.push(r.s);
      await page.waitForTimeout(600);
    }
    console.log(`  · first circle: p50 ${Math.round(pct(first, 50))} ms, p90 ${Math.round(pct(first, 90))} ms (mock)`);
    console.log(`  · reply starts speaking: p50 ${Math.round(pct(speakStart, 50))} ms, p90 ${Math.round(pct(speakStart, 90))} ms (mock)`);
    check('first circle p90 < 300 ms (mock)', pct(first, 90) >= 0 && pct(first, 90) < 300);
    check('reply starts speaking p90 < 1.5 s (mock)', pct(speakStart, 90) >= 0 && pct(speakStart, 90) < 1500);
    fs.writeFileSync(path.join(root, 'screenshots', 'command-latency.json'), JSON.stringify({ label: 'mock Gemini (local)', runs: 20, first_circle_ms: first, speak_start_ms: speakStart, ruko_ms: ruko }, null, 1));

    console.log('\n[7] "bahar jao" returns to exactly where the owner was');
    await say('bahar jao', 1500);
    check('Command closed; URL back', (await page.locator('[data-testid="command"]').count()) === 0 && new URL(page.url()).pathname !== '/command');
    const backText = await page.evaluate(() => document.body.innerText);
    check('back on Promise Ledger (the screen before Command)', /Order, advance, balance aur grahak/.test(backText), backText.replace(/\s+/g, ' ').slice(300, 500));
    await page.screenshot({ path: path.join(shots, 'main-after-command.png') });
    await say('zubaan command', 1200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    check('Esc also exits', (await page.locator('[data-testid="command"]').count()) === 0);
    await browser.close();
  } finally {
    server.kill();
    mock.close();
    await sleep(500);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* temp */ }
  }
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll Zubaan Command checks passed (mock Gemini, no network)');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
