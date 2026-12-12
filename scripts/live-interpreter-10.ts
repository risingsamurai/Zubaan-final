// scripts/live-interpreter-10.ts — REAL-KEY latency and number-check run for Feature 1 (Do Zubaan, Ek Sauda).
// Sends 10 hi⇄ta turns (5 owner Hindi, 5 customer Tamil) and 10 en⇄kn turns (5 owner English, 5 customer Kannada),
// all with amounts, quantities and dates, to POST /api/interpret/turn on its OWN server (port 4494, never 4000/4100)
// with a temp copy of server/data-demo. The key is read only from server/.env into the child env (never printed).
// Prints JSON: per turn ms (round trip), server ms, model, check.ok, status, speaker; p50/p90 per pair; mismatches.
// Usage: npx tsx scripts/live-interpreter-10.ts          ([PORT=4494])
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.PORT || 4494);
if (PORT === 4000 || PORT === 4100) { console.log('never on 4000/4100'); process.exit(1); }
const BASE = `http://localhost:${PORT}`;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const red = (s: string) => s.replace(/AIza[0-9A-Za-z_-]+/g, '***').replace(/key=[^&\s"]+/g, 'key=***').replace(/access_token=[^&\s"]+/g, 'access_token=***');
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : null; };

type Side = 'owner' | 'customer';
interface Turn { side: Side; text: string }
const PAIRS: Array<{ pair: string; owner_lang: 'hi' | 'en'; customer_lang: string; turns: Turn[] }> = [
  {
    pair: 'hi-ta', owner_lang: 'hi', customer_lang: 'ta', turns: [
      { side: 'customer', text: 'எனக்கு 3 சட்டைகள் வேண்டும்' },
      { side: 'owner', text: 'तीन शर्ट 1800 रुपये में बन जाएंगी' },
      { side: 'customer', text: 'ஒரு சட்டைக்கு 550 ரூபாய் தருகிறேன்' },
      { side: 'owner', text: 'एक शर्ट 600 रुपये से कम नहीं होगी' },
      { side: 'customer', text: 'சரி, நான் 1000 ரூபாய் முன்பணம் தருகிறேன்' },
      { side: 'owner', text: 'ठीक है, 1000 एडवांस, बाकी 800 डिलीवरी पर' },
      { side: 'customer', text: '15 ஆம் தேதிக்குள் வேண்டும்' },
      { side: 'owner', text: '20 दिसंबर को डिलीवरी हो जाएगी' },
      { side: 'customer', text: 'மொத்தம் 1800 ரூபாய், 2 நாள் முன்னால் கொடுங்கள்' },
      { side: 'owner', text: 'दो कुर्ते 1500 रुपये, 18 तारीख तक तैयार' },
    ],
  },
  {
    pair: 'en-kn', owner_lang: 'en', customer_lang: 'kn', turns: [
      { side: 'customer', text: 'ನನಗೆ 2 ಶರ್ಟ್ ಬೇಕು' },
      { side: 'owner', text: 'Two shirts will cost 1200 rupees' },
      { side: 'customer', text: 'ಒಂದು ಶರ್ಟ್‌ಗೆ 500 ರೂಪಾಯಿ ಆಗುತ್ತಾ?' },
      { side: 'owner', text: 'Each shirt is 550 rupees, so 1100 for both' },
      { side: 'customer', text: 'ಸರಿ, ನಾನು 400 ರೂಪಾಯಿ ಮುಂಗಡ ಕೊಡುತ್ತೇನೆ' },
      { side: 'owner', text: 'Okay, 400 advance, the balance is 700' },
      { side: 'customer', text: '16 ನೇ ತಾರೀಖಿನೊಳಗೆ ಬೇಕು' },
      { side: 'owner', text: 'Delivery on 18 December' },
      { side: 'customer', text: 'ಒಟ್ಟು 1100 ರೂಪಾಯಿ, 3 ದಿನ ಮುಂಚೆ ಕೊಡಿ' },
      { side: 'owner', text: 'Four kurtas for 2800 rupees, ready by the 22nd' },
    ],
  },
];

(async () => {
  // the key: only from server/.env into the child env; never printed or copied
  const keys: Record<string, string> = {};
  try {
    for (const l of fs.readFileSync(path.join(root, 'server', '.env'), 'utf8').split(/\r?\n/)) {
      const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) keys[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  } catch { /* none */ }
  if (!keys.GEMINI_API_KEY && !process.env.GEMINI_API_KEY) { console.log(JSON.stringify({ fatal: 'no GEMINI_API_KEY in server/.env' })); process.exit(1); }

  // a temp copy of the demo DB (never server/data)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-interp10-'));
  for (const f of fs.readdirSync(path.join(root, 'server', 'data-demo'))) {
    const src = path.join(root, 'server', 'data-demo', f);
    if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(dir, f));
  }
  const env: Record<string, string | undefined> = { ...keys, ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dir, AUDIO_DIR: path.join(dir, 'audio'), PUBLIC_BASE_URL: '', ZUBAAN_VOICE_MODE: 'gemini_only' };
  delete env.GEMINI_API_BASE; // the real API, not a mock left in the shell
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  const serverLog: string[] = [];
  server.stdout.on('data', (d) => serverLog.push(String(d)));
  server.stderr.on('data', (d) => serverLog.push(String(d)));
  const out: any = { port: PORT, started_at: new Date().toISOString(), turns: [], summary: {} };
  try {
    let up = false;
    for (let i = 0; i < 80; i++) { try { await fetch(`${BASE}/api/config`); up = true; break; } catch { await sleep(500); } }
    if (!up) throw new Error(`server did not start on ${PORT}`);
    for (const p of PAIRS) {
      const limit = Math.min(p.turns.length, Number(process.env.TURNS_PER_PAIR || p.turns.length));
      for (let i = 0; i < limit; i++) {
        const t = p.turns[i];
        const row: any = { pair: p.pair, n: i + 1, side: t.side, text: t.text };
        const t0 = Date.now();
        try {
          const r = await fetch(`${BASE}/api/interpret/turn`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: t.text, owner_lang: p.owner_lang, customer_lang: p.customer_lang, tapped: null }),
          });
          row.ms = Date.now() - t0;
          row.status = r.status;
          const b: any = await r.json().catch(() => null);
          row.server_ms = b?.ms ?? null;
          row.model = b?.model ?? null;
          row.speaker = b?.speaker ?? null;
          row.speaker_ok = b?.speaker === t.side;
          row.from = b?.from ?? null;
          row.to = b?.to ?? null;
          row.check_ok = b?.check?.ok ?? null;
          if (b?.check && !b.check.ok) row.check = b.check;
          row.translation = b?.translation ?? '';
          if (r.status !== 200) row.error = b?.error ?? null;
        } catch (e) { row.ms = Date.now() - t0; row.status = 0; row.error = red(String((e as Error)?.message || e)).slice(0, 160); }
        out.turns.push(row);
        console.error(JSON.stringify({ pair: row.pair, n: row.n, status: row.status, ms: row.ms, model: row.model, check_ok: row.check_ok, speaker_ok: row.speaker_ok }));
      }
    }
    for (const p of PAIRS) {
      const rows = out.turns.filter((r: any) => r.pair === p.pair);
      const okMs = rows.filter((r: any) => r.status === 200).map((r: any) => r.ms as number);
      out.summary[p.pair] = {
        turns: rows.length,
        ok_200: okMs.length,
        p50_ms: pct(okMs, 0.5),
        p90_ms: pct(okMs, 0.9),
        mismatches: rows.filter((r: any) => r.status === 422 || r.check_ok === false).length,
        speaker_wrong: rows.filter((r: any) => r.status === 200 && !r.speaker_ok).length,
        errors: rows.filter((r: any) => r.status !== 200 && r.status !== 422).map((r: any) => `${r.n}:${r.status}:${r.error}`),
        models: [...new Set(rows.map((r: any) => r.model).filter(Boolean))],
      };
    }
    const all = out.turns.filter((r: any) => r.status === 200).map((r: any) => r.ms as number);
    out.summary.all = { turns: out.turns.length, p50_ms: pct(all, 0.5), p90_ms: pct(all, 0.9), mismatches: out.turns.filter((r: any) => r.status === 422 || r.check_ok === false).length };
    const stats = await fetch(`${BASE}/api/models/stats`).then((r) => r.json()).catch(() => null);
    if (stats) out.model_stats = JSON.parse(red(JSON.stringify(stats)));
    out.server_log = serverLog.join('').split(/\r?\n/).filter((l) => /error|429|503/i.test(l)).map(red).slice(0, 10);
  } catch (e) { out.fatal = red(String((e as Error)?.stack || e)); }
  finally {
    server.kill();
    await sleep(500);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* temp */ }
  }
  console.log(JSON.stringify(out, null, 1));
if (process.env.OUT_FILE) fs.writeFileSync(process.env.OUT_FILE, JSON.stringify(out, null, 1));
  process.exit(out.fatal ? 1 : 0);
})();
