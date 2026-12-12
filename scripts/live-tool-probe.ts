// scripts/live-tool-probe.ts — real Gemini Live check of the Command Center setup (key from server/.env, never printed).
// Sends one typed owner turn, prints the tool calls Gemini makes, answers each with a scripted result that
// carries a code-made "say" line, and prints Gemini's output transcript plus the number-guard verdict.
// Usage: npx tsx scripts/live-tool-probe.ts "<owner text>" [input] [reply]
import fs from 'node:fs';
import path from 'node:path';
import { numberGuard } from '@zubaan/shared';
import { mintLiveToken } from '../server/providers/liveToken.js';

const envFile = path.resolve('server/.env');
for (const line of fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8').split(/\r?\n/) : []) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const red = (s: string) => s.replace(/AIza[0-9A-Za-z_-]+/g, '***');

const text = process.argv[2] || 'Ravi ka hisaab dikhao';
const input = process.argv[3] || 'hi';
const reply = process.argv[4] || input;
const SAY: Record<string, string> = {
  read_daily_hisaab: 'Aaj 2,450 rupaye aaye, 3 payment.',
  read_order_lookup: 'Ravi ji ka order: 2 shirt, 1,100 rupaye baaki, 20 December tak.',
  read_balance_summary: 'Ravi ji ke 1,100 rupaye baaki hain.',
  nav_open: 'Khol diya.',
  order_open: 'Ravi ji ka order khol diya.',
  order_create: 'Ravi ji ke liye 2 shirt, 1,600 rupaye, 500 advance. Save karoon?',
  order_record_payment: 'Ravi ji se 500 rupaye mile. Save karoon?',
  set_language: 'Theek hai.',
};

(async () => {
  const t0 = Date.now();
  const tok = await mintLiveToken(input, { mode: 'command', reply });
  if (!tok.ok) { console.log('token refused:', tok.code); process.exit(1); }
  const ws = new WebSocket(`${tok.wsUrl}?access_token=${encodeURIComponent(tok.token)}`);
  const lines: string[] = [];
  let spoken = '';
  let firstAudioAt = 0;
  const calls: string[] = [];
  const done = (why: string) => {
    const g = numberGuard(lines, spoken, true);
    console.log(JSON.stringify({ model: tok.model, voice: tok.voice, input, reply, text, calls, say_lines: lines, spoken: spoken.trim(), number_guard: g, first_audio_ms: firstAudioAt ? firstAudioAt - t0 : null, end: why }, null, 1));
    try { ws.close(); } catch { /* */ }
    process.exit(0);
  };
  const timer = setTimeout(() => done('timeout 25 s'), 25000);
  ws.onopen = () => ws.send(JSON.stringify({ setup: tok.setup }));
  ws.onmessage = async (ev: any) => {
    const raw = typeof ev.data === 'string' ? ev.data : Buffer.from(await ev.data.arrayBuffer()).toString();
    const m = JSON.parse(raw);
    if (m.setupComplete) {
      ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } }));
      return;
    }
    if (m.toolCall?.functionCalls) {
      const responses = m.toolCall.functionCalls.map((f: any) => {
        calls.push(`${f.name}(${JSON.stringify(f.args || {})})`);
        const say = SAY[f.name] || 'Ho gaya.';
        lines.push(say);
        return { id: f.id, name: f.name, response: { ok: true, say } };
      });
      ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
    }
    const sc = m.serverContent;
    if (sc?.outputTranscription?.text) spoken += sc.outputTranscription.text;
    if (sc?.modelTurn?.parts?.some((p: any) => p.inlineData) && !firstAudioAt) firstAudioAt = Date.now();
    if (sc?.turnComplete && calls.length) { clearTimeout(timer); setTimeout(() => done('turnComplete'), 300); }
  };
  ws.onclose = (ev: any) => { clearTimeout(timer); if (ev.code !== 1000) console.log('closed', ev.code, red(String(ev.reason || ''))); done(`closed ${ev.code}`); };
})();
