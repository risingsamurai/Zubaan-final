// scripts/live-leadin.ts — real Gemini Live, Command setup with reply language Hindi: 10 typed turns on one socket.
// Counts turns whose spoken reply OPENS in English (languageLeadIn on the output transcript). Key from server/.env,
// never printed. Tool calls get code-made Hindi lines, as in the app. Usage: npx tsx scripts/live-leadin.ts [turns=10]
import fs from 'node:fs';
import path from 'node:path';
import { languageLeadIn } from '@zubaan/shared';
import { mintLiveToken } from '../server/providers/liveToken.js';

for (const line of fs.existsSync('server/.env') ? fs.readFileSync('server/.env', 'utf8').split(/\r?\n/) : []) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const N = Number(process.argv[2] || 10);
const TURNS = ['Promise Ledger kholo', 'aaj ka hisaab batao', 'Gupta ji ka order kholo', 'risk list dikhao', 'ChainMind kholo',
  'open the promise ledger', 'Settings kholo', 'Ravi ji ke kitne baaki hain', 'show today\'s collection', 'Daily Hisaab kholo'];
const SAY: Record<string, string> = { read_daily_hisaab: 'Aaj 2,450 rupaye aaye.', read_risk_list: '2 order late ho sakte hain.', nav_open: 'Screen khol di.', order_open: 'Order khol diya.', read_balance_summary: 'Ravi ji ke 1,100 rupaye baaki hain.' };

(async () => {
  const tok = await mintLiveToken('hi', { mode: 'command', reply: 'hi' });
  if (!tok.ok) { console.log('token refused:', tok.code); process.exit(1); }
  const ws = new WebSocket(`${tok.wsUrl}?access_token=${encodeURIComponent(tok.token)}`);
  const out: Array<{ turn: string; spoken: string; lead_in: string }> = [];
  let i = -1; let spoken = ''; let timer: any = null;
  const next = () => {
    if (timer) clearTimeout(timer);
    if (i >= 0) out.push({ turn: TURNS[i % TURNS.length], spoken: spoken.trim().slice(0, 120), lead_in: languageLeadIn(spoken, 'hi') });
    i++; spoken = '';
    if (i >= N) {
      const wrong = out.filter((o) => o.lead_in === 'wrong').length;
      console.log(JSON.stringify({ model: tok.model, reply: 'hi', turns: out.length, english_lead_in: wrong, results: out }, null, 1));
      try { ws.close(); } catch { /* */ }
      process.exit(0);
    }
    ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: TURNS[i % TURNS.length] }] }], turnComplete: true } }));
    timer = setTimeout(next, 15000);
  };
  ws.onopen = () => ws.send(JSON.stringify({ setup: tok.setup }));
  ws.onmessage = async (ev: any) => {
    const raw = typeof ev.data === 'string' ? ev.data : Buffer.from(await ev.data.arrayBuffer()).toString();
    const m = JSON.parse(raw);
    if (m.setupComplete) { setTimeout(next, 300); return; }
    if (m.toolCall?.functionCalls) ws.send(JSON.stringify({ toolResponse: { functionResponses: m.toolCall.functionCalls.map((f: any) => ({ id: f.id, name: f.name, response: { ok: true, say: SAY[f.name] || 'Ho gaya.' } })) } }));
    if (m.serverContent?.outputTranscription?.text) spoken += m.serverContent.outputTranscription.text;
    if (m.serverContent?.turnComplete && spoken.trim()) setTimeout(next, 300);
  };
  ws.onclose = (ev: any) => { console.log('closed', ev.code); process.exit(1); };
})();
