// Times the real text-brain request (with tool declarations) against Gemini and checks the tool it picks.
// Key from server/.env (never printed). Usage: npx tsx scripts/probe-brain.ts <model> [n=20]
import fs from 'node:fs';
import path from 'node:path';
import { GeminiProvider, GeminiError } from './../server/providers/gemini.js';
import { initDb } from './../server/db.js';
import { buildContextPack } from './../server/brain/contextPacker.js';
for (const f of [path.resolve('server/.env'), path.resolve('.env')]) {
  for (const line of fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/) : []) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
const key = process.env.GEMINI_API_KEY || '';
const model = process.argv[2] || process.env.GEMINI_BRAIN_MODEL || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const n = Number(process.argv[3] || 20);
// utterance → acceptable first tools
const CASES: Array<[string, string[]]> = [
  ['aaj ka hisaab dikhao', ['read_daily_hisaab', 'nav_open']],
  ['Promise Ledger kholo', ['nav_open']],
  ['Sharma ji ka order kholo', ['order_open', 'read_order_lookup']],
  ['Meena Joshi ka 5000 ka order, 1000 advance', ['order_create']],
  ['Sharma ji ne 500 diye', ['order_record_payment', 'payment_record']],
  ['kaunse order late ho sakte hain', ['read_risk_list']],
  ['Gupta ji ka kitna baaki hai', ['read_balance_summary', 'read_order_lookup']],
  ['ChainMind kholo', ['nav_open']],
  ['open settings', ['nav_open']],
  ['is hafte kitne order dene hain', ['read_due_this_week']],
];
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : null; };
(async () => {
  if (!process.env.ZUBAAN_DATA_DIR) { console.log('set ZUBAAN_DATA_DIR to a temp DB copy'); process.exit(2); }
  initDb();
  const g = new GeminiProvider(key, { model, timeoutMs: 20000 });
  const ms: number[] = []; const errors: string[] = []; let correct = 0;
  for (let i = 0; i < n; i++) {
    const [utterance, ok] = CASES[i % CASES.length];
    const t = Date.now();
    try {
      const r = await g.plan(buildContextPack({ text: utterance, currentScreen: 'home', language: 'hi-IN' }));
      const took = Date.now() - t; ms.push(took);
      const first = r.plan.steps[0]?.tool || '(none)';
      const good = ok.includes(first); if (good) correct++;
      console.log(`${good ? 'ok ' : 'BAD'} ${took} ms  ${utterance} → ${r.plan.steps.map((s: any) => s.tool).join(',') || '(no tool)'}`);
    } catch (e: any) { errors.push(`${e instanceof GeminiError ? e.code : e?.name} status=${e?.status ?? '-'}`); console.log(`ERR ${Date.now() - t} ms  ${utterance}: ${errors[errors.length - 1]}`); }
  }
  console.log(JSON.stringify({ model, requests: n, answered: ms.length, correct_tool: `${correct}/${n}`, p50_ms: pct(ms, 0.5), p90_ms: pct(ms, 0.9), over_3000: ms.filter((x) => x > 3000).length, errors }));
})();
