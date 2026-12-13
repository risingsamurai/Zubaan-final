// scripts/test-big-captions.ts — the big caption overlay (Deaf Mode's "YOU …" lines) shows ONLY while Deaf Mode is on.
// Deaf Mode off: the interpreter, /command and 3 feature pages get fake Live transcripts (incl. "caption on karo",
// "behra customer") and even a stray Gemini access_mode{deaf,on} call → no big overlay, only the small caption strip.
// Deaf Mode asked for by name → overlay; off → gone; refresh → still gone. Own server + temp DB + mocked Live; never 4000.
import { chromium, type WebSocketRoute } from 'playwright';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');
const PORT = Number(process.env.PORT || 4531);
const MOCK_PORT = PORT + 1;
if ([4000, 4100].includes(PORT)) { console.error('Never on 4000/4100.'); process.exit(2); }
const BASE = `http://localhost:${PORT}`;
const MOCK_WS = 'wss://live.mock.invalid/ws';
let pass = 0, fail = 0;
const ok = (c: boolean, m: string, d = '') => { if (c) pass++; else fail++; console.log(`  ${c ? '✓' : '✗'} ${m}${d ? ` — ${d}` : ''}`); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const mock = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(req.url?.includes('auth_tokens') ? { name: 'auth_tokens/mock' } : { candidates: [{ content: { parts: [{ text: 'no tool' }] } }] })); });
  }).listen(MOCK_PORT);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-bigcap-'));
  const env: NodeJS.ProcessEnv = {
    ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, AUDIO_DIR: path.join(dataDir, 'audio'), PUBLIC_BASE_URL: '',
    GEMINI_API_KEY: 'mock-key-not-real', GEMINI_API_BASE: `http://localhost:${MOCK_PORT}/v1beta`,
    GEMINI_LIVE_TOKEN_URL: `http://localhost:${MOCK_PORT}/v1beta/auth_tokens`, GEMINI_BROWSER_LIVE_WS: MOCK_WS, BRAIN_MODE: 'classic', ZUBAAN_VOICE_MODE: 'gemini_only',
  };
  delete env.GROQ_API_KEY;
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  let browser: any;
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_language: 'en' }) });
    const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
    browser = await chromium.launch({ args });
    const ctx = await browser.newContext({ permissions: ['microphone', 'camera'], viewport: { width: 1366, height: 768 } });
    const page = await ctx.newPage();
    if (process.env.DBG) { page.on('request', (r: any) => { if (/api\/(command|access|voice)/.test(r.url())) console.log('   req', r.url(), (r.postData() || '').slice(0, 160)); }); page.on('console', (m: any) => { if (/tool|access|deaf/i.test(m.text())) console.log('   con', m.text().slice(0, 160)); }); }
    let socket: WebSocketRoute | null = null;
    await page.routeWebSocket(/live\.mock\.invalid/, (ws: WebSocketRoute) => {
      socket = ws;
      ws.onMessage((raw) => { const m = JSON.parse(String(raw)); if (m.setup) ws.send(JSON.stringify({ setupComplete: {} })); });
    });
    let n = 0;
    const owner = (text: string) => { socket?.send(JSON.stringify({ serverContent: { inputTranscription: { text } } })); };
    const call = (name: string, a: Record<string, unknown>) => socket?.send(JSON.stringify({ toolCall: { functionCalls: [{ id: `t${++n}`, name, args: a }] } }));
    const turnEnd = () => socket?.send(JSON.stringify({ serverContent: { turnComplete: true } }));
    const big = () => page.locator('[data-testid="caption-layer"]').count();
    const strip = () => page.locator('[data-testid="transcript-strip"]').count();
    const ready = async () => { for (let i = 0; i < 80 && !socket; i++) await sleep(100); await page.waitForFunction(() => Boolean((window as any).__zubaanLive?.isReady?.()), null, { timeout: 10000 }).catch(() => {}); };

    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    for (let i = 0; i < 20 && !socket; i++) { await page.mouse.click(5, 5); await sleep(500); }
    await ready();
    if (process.env.DBG) console.log('   sock', Boolean(socket), await page.evaluate(() => (window as any).__zubaanLive?.isReady?.()));
    turnEnd(); await sleep(400);

    console.log('Deaf Mode OFF: speech on 5 pages');
    for (const route of ['/ek-sauda', '/command', '/galla', '/promise-ledger', '/futuresight']) {
      await page.evaluate((r) => { history.pushState({}, '', r); window.dispatchEvent(new PopStateEvent('popstate')); }, route);
      await sleep(700);
      owner(' caption on karo, behra customer aaya hai'); turnEnd(); await sleep(250);
      call('access_mode', { mode: 'deaf', on: true }); await sleep(900);
      if (process.env.DBG) console.log('   tr', route, JSON.stringify(await page.evaluate(() => ((window as any).__zubaanTranscript || []).slice(-2).map((l: any) => [l.who, l.text, l.final]))), await page.evaluate(() => (window as any).__zubaanLive?.isReady?.()));
      ok(await big() === 0, `${route}: no big caption overlay`);
      ok(await strip() >= 1, `${route}: the small caption strip is there`);
      ok(!(await page.evaluate(() => document.documentElement.dataset.access || '')).includes('deaf'), `${route}: Deaf Mode still off`);
    }

    console.log('Deaf Mode ON by name → overlay; OFF → gone; refresh → gone');
    owner(' deaf mode on karo'); turnEnd(); await sleep(250);
    if (process.env.DBG) console.log('   tr', JSON.stringify(await page.evaluate(() => ((window as any).__zubaanTranscript || []).slice(-3).map((l: any) => [l.who, l.text, l.final]))));
    call('access_mode', { mode: 'deaf', on: true }); await sleep(1500);
    owner(' aaj ka hisaab dikhao');
    await page.waitForSelector('[data-testid="caption-layer"]', { timeout: 6000 }).catch(() => {});
    ok(await big() === 1, 'Deaf Mode on → big overlay shows');
    owner(' deaf mode band karo'); turnEnd(); await sleep(250);
    call('access_mode', { mode: 'deaf', on: false }); await sleep(1200);
    owner(' aaj ka hisaab'); await sleep(600);
    ok(await big() === 0, 'Deaf Mode off → overlay gone at once');
    await page.reload({ waitUntil: 'networkidle' }); await sleep(800);
    ok(await big() === 0, 'refresh → still gone');
    ok(await page.evaluate(() => localStorage.getItem('zubaan.access.v1')) === null, 'no saved Deaf flag left');
    for (const route of ['/ek-sauda', '/command']) { await page.goto(BASE + route, { waitUntil: 'networkidle' }); await sleep(500); ok(await big() === 0, `${route} after refresh: no overlay`); }
  } finally {
    await browser?.close().catch(() => {});
    server.kill(); mock.close();
  }
  console.log(`\nBig captions: ${pass}/${pass + fail}`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
