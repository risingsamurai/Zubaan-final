// scripts/live-warm-latency.ts — real Gemini Live, ONE warm socket: end of a typed owner turn → first tool call.
// Key from server/.env (never printed). No database: tool calls get scripted answers with a code-made "say".
// Usage: npx tsx scripts/live-warm-latency.ts [turns=20]
import fs from 'node:fs';
import path from 'node:path';
import { mintLiveToken } from '../server/providers/liveToken.js';

const envFile = path.resolve('server/.env');
for (const line of fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8').split(/\r?\n/) : []) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const red = (s: string) => s.replace(/AIza[0-9A-Za-z_-]+/g, '***');
const N = Number(process.argv[2] || 20);
const TURNS = [
  'Ravi ka hisaab dikhao', 'aaj ka hisaab batao', 'Promise Ledger kholo', 'Gupta ji ka order kholo', 'risk list dikhao',
  'Daily Hisaab kholo', 'Ravi ji ke kitne baaki hain', 'ChainMind kholo', 'Future Sight kholo', 'Settings kholo',
  'show today\'s collection', 'open the promise ledger', 'Gupta ji ka order dikhao', 'kaun se order late ho sakte hain', 'Baatcheet kholo',
  'Ravi ka order kholo', 'aaj kitne payment aaye', 'open settings', 'risk list kholo', 'Promise Ledger dikhao',
];
const SAY: Record<string, string> = { read_daily_hisaab: 'Aaj 2,450 rupaye aaye.', read_risk_list: '2 order late ho sakte hain.', nav_open: 'Khol diya.', order_open: 'Order khol diya.' };
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : null; };

(async () => {
  const tok = await mintLiveToken('hi', { mode: 'command', reply: 'hi' });
  if (!tok.ok) { console.log('token refused:', tok.code); process.exit(1); }
  const ws = new WebSocket(`${tok.wsUrl}?access_token=${encodeURIComponent(tok.token)}`);
  const results: Array<{ turn: string; tool_ms: number | null; calls: string[]; error?: string }> = [];
  let i = -1; let sentAt = 0; let cur: { turn: string; tool_ms: number | null; calls: string[]; error?: string } | null = null;
  let turnTimer: ReturnType<typeof setTimeout> | null = null;
  const finish = (why: string) => {
    const ms = results.map((r) => r.tool_ms).filter((x): x is number => x != null);
    console.log(JSON.stringify({ model: tok.model, socket: 'one warm socket', turns: results.length, with_tool: ms.length, p50_ms: pct(ms, 0.5), p90_ms: pct(ms, 0.9), min_ms: Math.min(...ms), max_ms: Math.max(...ms), errors: results.filter((r) => r.error).map((r) => `${r.turn}: ${r.error}`), end: why, results }, null, 1));
    try { ws.close(); } catch { /* */ }
    process.exit(0);
  };
  const next = () => {
    if (turnTimer) clearTimeout(turnTimer);
    if (cur) results.push(cur);
    i++;
    if (i >= N) return finish('done');
    cur = { turn: TURNS[i % TURNS.length], tool_ms: null, calls: [] };
    sentAt = performance.now();
    ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: cur.turn }] }], turnComplete: true } }));
    turnTimer = setTimeout(() => { if (cur) cur.error = cur.calls.length ? 'no turnComplete in 15 s' : 'no tool call in 15 s'; next(); }, 15000);
  };
  ws.onopen = () => ws.send(JSON.stringify({ setup: tok.setup }));
  ws.onmessage = async (ev: any) => {
    const raw = typeof ev.data === 'string' ? ev.data : Buffer.from(await ev.data.arrayBuffer()).toString();
    const m = JSON.parse(raw);
    if (m.setupComplete) { setTimeout(next, 300); return; }
    if (m.toolCall?.functionCalls && cur) {
      if (cur.tool_ms == null) cur.tool_ms = Math.round(performance.now() - sentAt);
      const responses = m.toolCall.functionCalls.map((f: any) => { cur!.calls.push(f.name); return { id: f.id, name: f.name, response: { ok: true, say: SAY[f.name] || 'Ho gaya.' } }; });
      ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
    }
    if (m.serverContent?.turnComplete && cur && (cur.calls.length || performance.now() - sentAt > 1500)) setTimeout(next, 200);
  };
  ws.onclose = (ev: any) => { if (cur && !results.includes(cur)) { cur.error = `socket closed ${ev.code} ${red(String(ev.reason || ''))}`; results.push(cur); cur = null; } finish(`closed ${ev.code}`); };
})();
