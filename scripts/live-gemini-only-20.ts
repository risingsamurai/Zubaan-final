// scripts/live-gemini-only-20.ts — hand-check with the REAL key in Gemini-only mode: 20 typed commands on 5 pages in
// 4 languages (hi, en, kn, ta) plus 2 writes confirmed with "haan", in a real Chromium page on our own server (own
// port, ZUBAAN_VOICE_MODE=gemini_only, temp DB copy given as ZUBAAN_DATA_DIR). Typed text goes to the same Live session
// as speech. Counts: turns that reached a Gemini tool call, browser voice / browser recognizer use (must be 0),
// p50/p90 typed turn → first tool call and → first audio, the two saves (balance change from the server), errors.
// The key is read by the server from server/.env and never printed.
// Usage: ZUBAAN_DATA_DIR=<temp copy> npx tsx scripts/live-gemini-only-20.ts
import { spawn } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright';

const PORT = 4475;
const BASE = `http://localhost:${PORT}`;
const root = path.resolve('.');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const red = (s: string) => s.replace(/AIza[0-9A-Za-z_-]+/g, '***').replace(/access_token=[^&\s"]+/g, 'access_token=***');
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : null; };

(async () => {
  const dir = process.env.ZUBAAN_DATA_DIR;
  if (!dir) { console.log('set ZUBAAN_DATA_DIR to a temp copy'); process.exit(1); }
  const env: Record<string, string | undefined> = { ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dir, AUDIO_DIR: path.join(dir, 'audio'), PUBLIC_BASE_URL: '', ZUBAAN_VOICE_MODE: 'gemini_only' };
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  const serverLog: string[] = [];
  server.stdout.on('data', (d) => serverLog.push(String(d))); server.stderr.on('data', (d) => serverLog.push(String(d)));
  let browser: any;
  const out: any = { turns: [] };
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    const cfg = await (await fetch(`${BASE}/api/config`)).json();
    out.voice_mode = cfg.voice_mode;
    const rows: any[] = await (await fetch(`${BASE}/api/commitments`)).json();
    const open = rows.filter((r) => Number(r.balance) > 400 && r.customer_name);
    const A = open[0]?.customer_name || 'Ravi'; const B = (open.find((r) => r.customer_name !== A) || open[0])?.customer_name || A;
    const idA = open[0]?.id; const idB = (open.find((r) => r.customer_name !== A) || open[0])?.id;
    const READS: Array<[string, string]> = [
      ['hi', 'Promise Ledger kholo'], ['hi', 'aaj ka hisaab batao'], ['hi', `${A} ka order kholo`], ['hi', 'kaun se order late ho sakte hain'], ['hi', 'ChainMind kholo'], ['hi', 'Daily Hisaab kholo'],
      ['en', 'open the promise ledger'], ['en', `how much does ${A} still owe`], ['en', 'open FutureSight'], ['en', "show me today's money"], ['en', 'go to the home page'],
      ['kn', 'ಪ್ರಾಮಿಸ್ ಲೆಡ್ಜರ್ ತೆರೆಯಿರಿ'], ['kn', `${A} ಅವರ ಆರ್ಡರ್ ತೆರೆಯಿರಿ`], ['kn', 'ಇಂದಿನ ಹಿಸಾಬ್ ತೋರಿಸಿ'], ['kn', 'ಚೈನ್‌ಮೈಂಡ್ ತೆರೆಯಿರಿ'], ['kn', 'ಫ್ಯೂಚರ್‌ಸೈಟ್ ತೆರೆಯಿರಿ'],
      ['ta', 'ப்ராமிஸ் லெட்ஜரைத் திற'], ['ta', 'இன்றைய கணக்கைக் காட்டு'], ['ta', `${A} ஆர்டரைத் திற`], ['ta', 'ஃபியூச்சர்சைட் திற'],
    ];
    const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
    browser = await chromium.launch({ args }).catch(() => chromium.launch({ channel: 'chrome', args }));
    const context = await browser.newContext({ permissions: ['microphone'], viewport: { width: 1366, height: 768 } });
    const page = await context.newPage();
    await page.addInitScript(`(() => { const w = window; w.__browserTts = 0; w.__browserStt = 0;
      try { const o = speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak = (u) => { w.__browserTts++; return o(u); }; } catch (e) {}
      for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) { const R = w[k]; if (!R) continue; const s = R.prototype.start; R.prototype.start = function (...a) { w.__browserStt++; return s.apply(this, a); }; } })()`);
    const errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(red(`pageerror ${e.message}`)));
    page.on('console', (m: any) => { if (m.type() === 'error') errors.push(red(`console ${m.text()}`).slice(0, 200)); });
    let sentAt = 0; let firstTool: number | null = null; let firstAudio: number | null = null; let turnDone = false; const toolNames: string[] = []; const responses: string[] = []; let heardBack = ''; let liveSockets = 0; let setupDone = 0;
    page.on('websocket', (ws: any) => {
      if (!/generativelanguage|BidiGenerateContent/i.test(ws.url())) return;
      liveSockets++;
      ws.on('framereceived', (f: any) => {
        const s = typeof f.payload === 'string' ? f.payload : Buffer.from(f.payload).toString();
        if (s.includes('setupComplete')) setupDone++;
        if (!sentAt) return;
        if (s.includes('toolCall') && !s.includes('toolCallCancellation')) {
          try { const m = JSON.parse(s); for (const c of m.toolCall?.functionCalls || []) { toolNames.push(c.name); if (c.name === "report_owner_reply") responses.push("CALL " + JSON.stringify(c.args)); } } catch { /* */ }
          if (firstTool == null) firstTool = Date.now() - sentAt;
        }
        if (firstAudio == null && s.includes('inlineData') && s.includes('audio/pcm')) firstAudio = Date.now() - sentAt;
        if (s.includes('"turnComplete":true') || s.includes('"turnComplete": true')) turnDone = true;
      });
      ws.on('framesent', (f: any) => { const s = typeof f.payload === 'string' ? f.payload : ''; if (s.includes('clientContent') && !sentAt) sentAt = Date.now(); if (s.includes('toolResponse')) { try { for (const r of JSON.parse(s).toolResponse.functionResponses) responses.push(`${r.name}: ${JSON.stringify({ ok: r.response?.ok, say: String(r.response?.say || '').slice(0, 90), data: r.response?.data?.saved != null ? r.response.data : undefined, error: r.response?.error })}`); } catch { /* */ } } });
      ws.on('close', () => errors.push('live socket closed'));
    });
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await sleep(1500); // the app has read /api/config (voice mode) and armed the pre-warm
    const tOpen = Date.now();
    await page.mouse.click(683, 300); // first click pre-warms the Live session
    for (let i = 0; i < 200 && !setupDone; i++) await sleep(50);
    const label = await page.evaluate(`document.querySelector('[data-testid="pill-engine-text"]')?.textContent || ''`);
    out.click_to_connected_ms = setupDone ? Date.now() - tOpen : null; out.pill = label;
    await sleep(800);
    const turn = async (lang: string, text: string, kind: string) => {
      sentAt = 0; firstTool = null; firstAudio = null; turnDone = false; toolNames.length = 0; responses.length = 0;
      await page.evaluate(`window.dispatchEvent(new CustomEvent('zubaan:command-say', { detail: { text: ${JSON.stringify(text)} } }))`);
      for (let i = 0; i < 200 && !turnDone; i++) await sleep(100);
      await sleep(1800); // her audio plays out (the read-back counts as spoken when her turn ends)
      const screen = await page.evaluate(`document.documentElement.dataset.screen || ''`);
      const row = { kind, lang, text, via_gemini: firstTool != null, tools: [...toolNames], tool_ms: firstTool, audio_ms: firstAudio, screen, responses: kind === 'read' ? undefined : [...responses] };
      out.turns.push(row);
      return row;
    };
    if (!process.env.WRITES_ONLY) for (const [lang, text] of READS) await turn(lang, text, 'read');
    // two writes: propose, then the owner's "haan"; the server balance says whether it saved
    const bal = async (id: number) => Number((await (await fetch(`${BASE}/api/commitments/${id}`)).json())?.balance);
    out.writes = [];
    for (const [id, name, amt, yes] of [[idA, A, 200, 'haan'], [idB, B, 150, 'haan sahi hai']] as Array<[number, string, number, string]>) {
      const before = await bal(id);
      const w = await turn('hi', `${name} ne ${amt} rupaye diye`, 'write');
      const y = await turn('hi', yes, 'yes');
      await sleep(1000);
      const after = await bal(id);
      out.writes.push({ name: '(customer)', amount: amt, proposed: w.tools.join(','), yes_tools: y.tools.join(','), balance_change: before - after, saved: before - after === amt });
    }
    const reads = out.turns.filter((t: any) => t.kind === 'read');
    const tms = out.turns.map((t: any) => t.tool_ms).filter((x: any) => x != null);
    const ams = out.turns.map((t: any) => t.audio_ms).filter((x: any) => x != null);
    out.reads_via_gemini = `${reads.filter((t: any) => t.via_gemini).length}/${reads.length}`;
    out.first_tool_p50_ms = pct(tms, 0.5); out.first_tool_p90_ms = pct(tms, 0.9);
    out.first_audio_p50_ms = pct(ams, 0.5); out.first_audio_p90_ms = pct(ams, 0.9);
    out.pages = [...new Set(out.turns.map((t: any) => t.screen))];
    out.browser_voice = await page.evaluate(`({ tts: window.__browserTts, stt: window.__browserStt })`);
    out.live_sockets_opened = liveSockets; out.turn_log = await page.evaluate('window.__zubaanTurnLog || []'); out.rb_reset = await page.evaluate('window.__zubaanRbReset || []'); out.gate_log = await page.evaluate('window.__zubaanGateLog || []'); out.mounts = await page.evaluate('window.__zubaanMounts || []'); out.rb_sets = await page.evaluate('window.__rbSets || []');
    out.errors = [...new Set(errors)];
    out.server_log = serverLog.join('').split(/\r?\n/).filter((l) => /error|429|503/i.test(l)).map(red).slice(0, 10);
  } catch (e) { out.fatal = red(String((e as Error)?.stack || e)); }
  finally { await browser?.close().catch(() => {}); server.kill(); }
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})();
