// scripts/live-speed-20.ts — real-key speed check: 20 SPOKEN English commands through the real microphone path.
// Each command is a WAV made by Windows speech synthesis (4 s silence, the words, 4 s silence) fed to Chromium as the
// fake microphone, so Gemini Live hears real audio and decides the end of speech itself. Times are taken in the page,
// independent of the app's own instrumentation (so the same harness measures an older build):
//   speech end  = moment the mic opened + 4 s lead + length of the spoken words
//   screen      = first change of <html data-screen> after speech end (the app sets it after the page rendered)
//   first audio = first Live message carrying her audio after speech end
// Own port, ZUBAAN_VOICE_MODE=gemini_only, temp DB copy as ZUBAAN_DATA_DIR. The key stays in server/.env.
// Usage: ZUBAAN_DATA_DIR=<temp copy> [PORT=4476] [LABEL=after] npx tsx scripts/live-speed-20.ts
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const PORT = Number(process.env.PORT || 4476);
const BASE = `http://localhost:${PORT}`;
const root = path.resolve(process.env.APP_ROOT || '.');
const LEAD_MS = 4000;
const TAIL_MS = 4000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const red = (s: string) => s.replace(/AIza[0-9A-Za-z_-]+/g, '***').replace(/access_token=[^&\s"]+/g, 'access_token=***');
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : null; };

const wavDir = path.join(os.tmpdir(), 'zubaan-speed-wav');
const PS1 = `param([string]$out, [string]$text)
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like 'en-*' } | Select-Object -First 1
if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile($out, $fmt)
$s.Speak($text)
$s.Dispose()
`;

/** TTS → trimmed speech padded with silence; returns the file and the speech length in ms */
function makeWav(i: number, text: string): { file: string; speechMs: number } {
  fs.mkdirSync(wavDir, { recursive: true });
  const raw = path.join(wavDir, `raw-${i}.wav`);
  const ps1 = path.join(wavDir, 'tts.ps1');
  fs.writeFileSync(ps1, PS1);
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-out', raw, '-text', text]);
  const buf = fs.readFileSync(raw);
  let off = 12; let dataOff = -1; let dataLen = 0;
  while (off < buf.length - 8) { const id = buf.toString('ascii', off, off + 4); const len = buf.readUInt32LE(off + 4); if (id === 'data') { dataOff = off + 8; dataLen = len; break; } off += 8 + len; }
  const n = Math.floor(Math.min(dataLen, buf.length - dataOff) / 2);
  const s = (k: number) => buf.readInt16LE(dataOff + k * 2);
  let a = 0; while (a < n && Math.abs(s(a)) < 400) a++;
  let b = n - 1; while (b > a && Math.abs(s(b)) < 400) b--;
  const speech = buf.subarray(dataOff + a * 2, dataOff + (b + 1) * 2);
  const lead = Buffer.alloc(16 * LEAD_MS * 2); const tail = Buffer.alloc(16 * TAIL_MS * 2);
  const pcm = Buffer.concat([lead, speech, tail]);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  const file = path.join(wavDir, `cmd-${i}.wav`);
  fs.writeFileSync(file, Buffer.concat([h, pcm]));
  return { file, speechMs: Math.round(((b + 1 - a) / 16000) * 1000) };
}

const INIT = `(() => { const w = window; w.__sp = { gum: 0, audio: [], screens: [], tools: [], setup: 0 };
  const md = navigator.mediaDevices; const g = md.getUserMedia.bind(md);
  md.getUserMedia = async (c) => { const r = await g(c); if (c && c.audio && !w.__sp.gum) w.__sp.gum = performance.now(); return r; };
  const WS = w.WebSocket;
  w.WebSocket = function (...a) { const ws = new WS(...a);
    if (/generativelanguage|BidiGenerateContent/i.test(String(a[0]))) ws.addEventListener('message', (e) => { const t = performance.now();
      const look = (s) => { if (s.includes('setupComplete')) w.__sp.setup = t; if (s.includes('inlineData') && s.includes('audio/pcm')) w.__sp.audio.push(t);
        if (s.includes('toolCall') && !s.includes('toolCallCancellation')) { try { for (const c of JSON.parse(s).toolCall.functionCalls || []) w.__sp.tools.push({ t, name: c.name }); } catch (x) {} } };
      if (typeof e.data === 'string') look(e.data); else if (e.data && e.data.text) e.data.text().then(look); else if (e.data instanceof ArrayBuffer) look(new TextDecoder().decode(e.data)); });
    return ws; };
  w.WebSocket.prototype = WS.prototype; Object.assign(w.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  const mo = new MutationObserver(() => { const s = document.documentElement.dataset.screen || ''; const l = w.__sp.screens; if (!l.length || l[l.length - 1].s !== s) l.push({ t: performance.now(), s }); });
  const watch = () => { if (document.documentElement) mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-screen'] }); else setTimeout(watch, 0); };
  watch();
  // an order's page has no screen of its own: its card appearing counts as the screen opening
  let card = false;
  const mo2 = new MutationObserver(() => { const c = !!document.querySelector('[data-testid="order-card"]'); if (c && !card) w.__sp.screens.push({ t: performance.now(), s: 'order-card' }); card = c; });
  const watch2 = () => { if (document.body) mo2.observe(document.body, { childList: true, subtree: true }); else setTimeout(watch2, 0); };
  watch2();
})()`;

(async () => {
  const dir = process.env.ZUBAAN_DATA_DIR;
  if (!dir) { console.log('set ZUBAAN_DATA_DIR to a temp copy'); process.exit(1); }
  // an older checkout has no server/.env of its own: the key is read from this checkout's server/.env (never copied or printed)
  const keys: Record<string, string> = {};
  try { for (const l of fs.readFileSync(path.resolve('server/.env'), 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m) keys[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); } } catch { /* none */ }
  const env: Record<string, string | undefined> = { ...keys, ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dir, AUDIO_DIR: path.join(dir, 'audio'), PUBLIC_BASE_URL: '', ZUBAAN_VOICE_MODE: 'gemini_only' };
  const server = spawn(process.execPath, [path.join(path.resolve('.'), 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  const serverLog: string[] = [];
  server.stdout.on('data', (d) => serverLog.push(String(d))); server.stderr.on('data', (d) => serverLog.push(String(d)));
  const out: any = { label: process.env.LABEL || '', turns: [] };
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    const rows: any[] = await (await fetch(`${BASE}/api/commitments`)).json();
    const names = [...new Set(rows.filter((r) => r.customer_name && Number(r.balance) > 0).map((r) => String(r.customer_name)))];
    const A = names[0] || 'Ravi'; const B = names[1] || A;
    const CMDS = [
      'open the promise ledger', 'open daily hisaab', 'open FutureSight', 'open ChainMind', `open ${A}'s order`,
      'which orders are due this week', 'which orders are at risk', 'how much money came in today', `open ${B}'s order`, 'open Baatcheet',
      `send ${A} a WhatsApp reminder`, 'show me what is due this week', "show today's hisaab", 'open settings', `how much does ${A} still owe`,
      `is ${A}'s order at risk`, 'open Service DNA', 'open Visual Promise', 'open the ledger', 'open Panch',
    ];
    const only = process.env.ONLY ? Number(process.env.ONLY) : 0;
    for (let i = 0; i < CMDS.length; i++) {
      if (only && i + 1 !== only) continue;
      const text = CMDS[i];
      const { file, speechMs } = makeWav(i, text);
      const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${file}%noloop`, '--autoplay-policy=no-user-gesture-required'];
      const browser = await chromium.launch({ args }).catch(() => chromium.launch({ channel: 'chrome', args }));
      const row: any = { n: i + 1, text, speech_ms: speechMs };
      try {
        const context = await browser.newContext({ permissions: ['microphone'], viewport: { width: 1366, height: 768 } });
        await context.addInitScript(INIT);
        const page = await context.newPage();
        const errs: string[] = [];
        page.on('pageerror', (e: Error) => errs.push(red(e.message).slice(0, 160)));
        await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
        await sleep(1500);
        await page.mouse.click(683, 300); // first click starts the Live session and the mic (pre-warm)
        for (let k = 0; k < 100; k++) { if (await page.evaluate('window.__sp.gum > 0')) break; await sleep(100); }
        const sp0: any = await page.evaluate('window.__sp');
        row.mic_open = sp0.gum > 0;
        await sleep(LEAD_MS + speechMs + 9000);
        const sp: any = await page.evaluate('window.__sp');
        const end = sp.gum + LEAD_MS + speechMs;
        row.ready_before_speech = sp.setup > 0 && sp.setup < sp.gum + LEAD_MS;
        const scr = sp.screens.find((x: any) => x.t > end - 300 && x.s && x.s !== 'home');
        const aud = sp.audio.find((t: number) => t > end - 300);
        const tool = sp.tools.find((x: any) => x.t > end - 300);
        row.screen = scr?.s ?? null;
        row.screen_ms = scr ? Math.round(scr.t - end) : null;
        row.first_audio_ms = aud ? Math.round(aud - end) : null;
        row.tool_ms = tool ? Math.round(tool.t - end) : null;
        row.tools = sp.tools.filter((x: any) => x.t > end - 300).map((x: any) => x.name);
        const st: any[] = await page.evaluate('window.__zubaanStages || []');
        if (st.length) row.app_stages = st[st.length - 1];
        if (errs.length) row.errors = errs.slice(0, 3);
      } catch (e) { row.fatal = red(String((e as Error)?.message || e)).slice(0, 200); }
      finally { await browser.close().catch(() => {}); }
      out.turns.push(row);
      console.error(JSON.stringify(row));
    }
    const col = (k: string) => out.turns.map((t: any) => t[k]).filter((x: any) => typeof x === 'number');
    const scr = col('screen_ms'); const aud = col('first_audio_ms'); const tl = col('tool_ms');
    out.summary = {
      turns: out.turns.length,
      with_tool: out.turns.filter((t: any) => t.tools?.length).length,
      with_screen: scr.length,
      speech_end_to_tool_p50_p90: [pct(tl, 0.5), pct(tl, 0.9)],
      speech_end_to_screen_p50_p90: [pct(scr, 0.5), pct(scr, 0.9)],
      speech_end_to_first_audio_p50_p90: [pct(aud, 0.5), pct(aud, 0.9)],
    };
    out.server_log = serverLog.join('').split(/\r?\n/).filter((l) => /error|429|503/i.test(l)).map(red).slice(0, 10);
  } catch (e) { out.fatal = red(String((e as Error)?.stack || e)); }
  finally { server.kill(); }
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();
