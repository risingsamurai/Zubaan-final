// scripts/live-command-10.ts — hand-check with the REAL key: 10 typed commands in a row on /command, in a real
// Chromium page on our own server (own port, temp DB copy given as ZUBAAN_DATA_DIR). Counts how many went through
// Gemini Live (a toolCall frame on the browser's Live socket), p50/p90 of typed turn → first tool call, and errors.
// The key is read by the server from server/.env and never printed. Usage: ZUBAAN_DATA_DIR=<temp dir> npx tsx scripts/live-command-10.ts
import { spawn } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright';

const PORT = 4398;
const BASE = `http://localhost:${PORT}`;
const root = path.resolve('.');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const red = (s: string) => s.replace(/AIza[0-9A-Za-z_-]+/g, '***').replace(/access_token=[^&\s"]+/g, 'access_token=***');
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : null; };
const COMMANDS = ['Promise Ledger kholo', 'aaj ka hisaab batao', 'Gupta ji ka order kholo', 'risk list dikhao', 'Daily Hisaab kholo',
  'open the promise ledger', 'kaun se order late ho sakte hain', 'ChainMind kholo', 'Gupta ji ke kitne baaki hain', 'Settings kholo'];

(async () => {
  const dir = process.env.ZUBAAN_DATA_DIR;
  if (!dir) { console.log('set ZUBAAN_DATA_DIR to a temp copy'); process.exit(1); }
  const env: Record<string, string | undefined> = { ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dir, AUDIO_DIR: path.join(dir, 'audio'), PUBLIC_BASE_URL: '' };
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  const serverLog: string[] = [];
  server.stdout.on('data', (d) => serverLog.push(String(d))); server.stderr.on('data', (d) => serverLog.push(String(d)));
  let browser: any;
  const out: any = { commands: [] };
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
    browser = await chromium.launch({ args }).catch(() => chromium.launch({ channel: 'chrome', args }));
    const context = await browser.newContext({ permissions: ['microphone'], viewport: { width: 1366, height: 768 } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(red(`pageerror ${e.message}`)));
    page.on('console', (m: any) => { if (m.type() === 'error') errors.push(red(`console ${m.text()}`).slice(0, 200)); });
    let sentAt = 0; let firstTool: number | null = null; const toolNames: string[] = []; let liveSockets = 0;
    page.on('websocket', (ws: any) => {
      if (!/generativelanguage|BidiGenerateContent/i.test(ws.url())) return;
      liveSockets++;
      ws.on('framereceived', (f: any) => {
        const s = typeof f.payload === 'string' ? f.payload : Buffer.from(f.payload).toString();
        if (!s.includes('toolCall')) return;
        try { const m = JSON.parse(s); for (const c of m.toolCall?.functionCalls || []) toolNames.push(c.name); } catch { /* */ }
        if (firstTool == null && sentAt) firstTool = Math.round(Date.now() - sentAt);
      });
      ws.on('framesent', (f: any) => { const s = typeof f.payload === 'string' ? f.payload : ''; if (s.includes('clientContent') && !sentAt) sentAt = Date.now(); });
      ws.on('close', () => errors.push('live socket closed'));
    });
    await page.goto(`${BASE}/command`);
    let prov = '';
    const tOpen = Date.now();
    for (let i = 0; i < 100; i++) { prov = await page.evaluate(() => document.body.innerText.match(/Provider:\s*([^\n]+)/)?.[1] || ''); if (/Gemini/.test(prov)) break; await sleep(100); }
    out.open_to_connected_ms = Date.now() - tOpen;
    out.provider = prov.trim();
    await sleep(800);
    for (const text of COMMANDS) {
      sentAt = 0; firstTool = null; toolNames.length = 0;
      await page.evaluate((t) => window.dispatchEvent(new CustomEvent('zubaan:command-say', { detail: { text: t } })), text);
      for (let i = 0; i < 150 && firstTool == null; i++) await sleep(100);
      await sleep(3500); // let the tool run, the panel update and Gemini speak
      out.commands.push({ text, via_live: firstTool != null, tool_ms: firstTool, tools: [...toolNames] });
    }
    const ms = out.commands.map((c: any) => c.tool_ms).filter((x: any) => x != null);
    out.via_live = `${ms.length}/${COMMANDS.length}`;
    out.p50_ms = pct(ms, 0.5); out.p90_ms = pct(ms, 0.9);
    out.live_sockets_opened = liveSockets;
    out.errors = [...new Set(errors)];
    out.server_log_live = serverLog.join('').split(/\r?\n/).filter((l) => /live-token|GEMINI|error/i.test(l)).map(red).slice(0, 10);
    await page.screenshot({ path: path.join(root, 'docs/screens/command-real-key-10.png') });
  } catch (e) { out.fatal = red(String((e as Error)?.stack || e)); }
  finally { await browser?.close().catch(() => {}); server.kill(); }
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();
