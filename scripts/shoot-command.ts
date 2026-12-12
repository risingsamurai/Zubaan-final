// scripts/shoot-command.ts — /command screenshots in its real states (idle, running, done, waiting for the yes),
// driven through a mock Gemini Live socket the way test-command-live does: the app runs the real tool calls
// (read_daily_hisaab, order_create → a real proposal), nothing is faked in the page. No network, no key.
// Own server (port 4489, mock port 4488, temp DB, demo seed); never 4000/4100.
//   OUT=docs/screens/polish (default) → <OUT>-command-<state>-<lang>-<WxH>.png ; LANGS=en,hi ; SIZES=...
// Usage: npx tsx scripts/shoot-command.ts
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium, type WebSocketRoute } from 'playwright';

const PORT = 4489;
const MOCK_PORT = 4488;
const BASE = `http://localhost:${PORT}`;
const MOCK_WS = 'wss://live.mock.invalid/ws';
const root = path.resolve('.');
const OUT = process.env.OUT || 'docs/screens/polish';
const LANGS = (process.env.LANGS || 'en,hi').split(',') as Array<'en' | 'hi'>;
const SIZES = (process.env.SIZES || '1920x1080,1366x768,375x812').split(',').map((s) => s.split('x').map(Number) as [number, number]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const post = (p: string, b: unknown) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
const silenceB64 = Buffer.alloc(2400 * 2).toString('base64');
const saved: string[] = [];

(async () => {
  const mock = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url?.includes('auth_tokens')) { res.end(JSON.stringify({ name: 'auth_tokens/mock' })); return; }
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'no tool' }] } }] }));
    });
  }).listen(MOCK_PORT);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-shootcmd-'));
  const env: NodeJS.ProcessEnv = {
    ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dir, AUDIO_DIR: path.join(dir, 'audio'), PUBLIC_BASE_URL: '',
    GEMINI_API_KEY: 'mock-key-not-real', GEMINI_API_BASE: `http://localhost:${MOCK_PORT}/v1beta`,
    GEMINI_LIVE_TOKEN_URL: `http://localhost:${MOCK_PORT}/v1beta/auth_tokens`, GEMINI_BROWSER_LIVE_WS: MOCK_WS,
    BRAIN_MODE: 'classic', ZUBAAN_VOICE_MODE: 'gemini_only', DEMO_SEED_ON_START: 'true',
  };
  delete env.GROQ_API_KEY;
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
  const browser = await chromium.launch({ args });
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    await post('/api/demo-reset', {});
    for (const lang of LANGS) {
      const code = lang === 'en' ? 'en-IN' : 'hi-IN';
      await post('/api/config', { app_language: code });
      for (const [w, h] of SIZES) {
        const ctx = await browser.newContext({ permissions: ['microphone'], viewport: { width: w, height: h }, deviceScaleFactor: 1 });
        const page = await ctx.newPage();
        await page.addInitScript(`try { ['home','command','promise-ledger','commitment-detail','daily-hisaab','chainmind','futuresight','baatchet','settings'].forEach((s) => localStorage.setItem('zubaan.help.seen.' + s, '1')); localStorage.setItem('zubaan.topbarHidden', '0'); localStorage.setItem('zubaan.lang', '${code}'); } catch {}`);
        let socket: WebSocketRoute | null = null;
        await page.routeWebSocket(/live\.mock\.invalid/, (ws: WebSocketRoute) => {
          socket = ws;
          ws.onMessage((raw) => {
            const m = JSON.parse(String(raw));
            if (m.setup) { ws.send(JSON.stringify({ setupComplete: {} })); return; }
            const t = m.clientContent?.turns?.[0]?.parts?.[0]?.text;
            if (typeof t === 'string' && t.startsWith('SAY:')) {
              ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: silenceB64 } }] } } }));
              ws.send(JSON.stringify({ serverContent: { outputTranscription: { text: t.slice(4).trim() } } }));
              ws.send(JSON.stringify({ serverContent: { turnComplete: true } }));
            }
          });
        });
        let n = 0;
        const send = (o: unknown) => (socket as WebSocketRoute | null)?.send(JSON.stringify(o));
        const owner = (text: string) => send({ serverContent: { inputTranscription: { text } } });
        const call = (name: string, a: Record<string, unknown> = {}) => send({ toolCall: { functionCalls: [{ id: `s${++n}`, name, args: a }] } });
        const shot = async (state: string) => { const f = `${OUT}-command-${state}-${lang}-${w}x${h}.png`; await page.screenshot({ path: f }); saved.push(f); };

        await page.goto(`${BASE}/command`, { waitUntil: 'domcontentloaded' });
        for (let i = 0; i < 100 && !socket; i++) await sleep(100);
        await sleep(1500);
        await shot('idle');

        owner(lang === 'en' ? "show me today's money" : 'aaj ka hisaab dikhao');
        call('read_daily_hisaab', {});
        await sleep(450);
        if (w < 500) await page.locator('[data-voice="cmd-view-brain"]').click().catch(() => {});
        await shot('running');

        send({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: silenceB64 } }] } } });
        send({ serverContent: { outputTranscription: { text: lang === 'en' ? 'Here are today’s accounts.' : 'Yeh raha aaj ka hisaab.' } } });
        send({ serverContent: { turnComplete: true } });
        await sleep(1600);
        if (w < 500) await page.locator('[data-voice="cmd-view-result"]').click().catch(() => {});
        await shot('done');

        owner(lang === 'en' ? 'Shoot Test, kurta, 1200, 200 advance' : 'Shoot Test kurta 1200, 200 advance');
        call('order_create', { customer_name: 'Shoot Test', item: 'Kurta', total_amount: '1200', advance_paid: '200' });
        await sleep(1800);
        await shot('waiting');
        await page.locator('[data-voice="voice-pill-cancel"]').click().catch(() => {}); // nothing is saved: the proposal is cancelled
        await sleep(400);
        await ctx.close();
      }
    }
  } finally { await browser.close(); server.kill(); mock.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* temp */ } }
  console.log(saved.join('\n'));
  console.log(`${saved.length} screenshots`);
})().catch((e) => { console.error(e); process.exit(1); });
