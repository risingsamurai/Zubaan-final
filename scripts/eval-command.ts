// scripts/eval-command.ts — Command Center multilingual eval (eval/command-multilingual.json).
//   mock (default): checks every case offline — language enabled, text in the input language's script, expected
//                   tools exposed, language switches parsed locally. No model is called; this is NOT model accuracy.
//   --live [--limit N]: each case is one typed turn to a real Gemini Live session (key from server/.env, never
//                   printed) in the case's input/reply languages. Scores: the tool Gemini called, the reply's script,
//                   and the number guard on what it said. The result is a measured sample, not a claim.
import fs from 'node:fs';
import path from 'node:path';
import {
  COMMAND_LIVE_TOOLS, COMMAND_CLIENT_TOOLS, liveCmdLang, transcriptFitsInput, parseLanguageSwitch, numberGuard,
} from '@zubaan/shared';
import { mintLiveToken } from '../server/providers/liveToken.js';

interface Case { id: string; input: string; reply: string; text: string; expect_tools: string[]; expect_switch?: Record<string, string> }
const { cases } = JSON.parse(fs.readFileSync(path.resolve('eval/command-multilingual.json'), 'utf8')) as { cases: Case[] };
const live = process.argv.includes('--live');
const limitArg = process.argv.indexOf('--limit');
const limit = limitArg > 0 ? Number(process.argv[limitArg + 1]) : cases.length;
const exposed = new Set<string>([...COMMAND_LIVE_TOOLS, ...COMMAND_CLIENT_TOOLS]);

function mockCheck(c: Case): string[] {
  const errs: string[] = [];
  if (!liveCmdLang(c.input)) errs.push(`input ${c.input} not enabled`);
  if (!liveCmdLang(c.reply)) errs.push(`reply ${c.reply} not enabled`);
  if (!transcriptFitsInput(c.text, c.input)) errs.push('text not in the input language script');
  for (const t of c.expect_tools) if (!exposed.has(t)) errs.push(`tool ${t} not exposed`);
  if (c.expect_switch) {
    const sw = parseLanguageSwitch(c.text);
    if (JSON.stringify(sw) !== JSON.stringify(c.expect_switch)) errs.push(`local switch ${JSON.stringify(sw)} ≠ ${JSON.stringify(c.expect_switch)}`);
  }
  return errs;
}

const SAY: Record<string, string> = {
  read_daily_hisaab: 'Aaj 2,450 rupaye aaye.', nav_open: 'Khol diya.', order_open: 'Ravi ji ka order khol diya.',
  read_order_lookup: 'Ravi ji: 2 shirt, 1,100 rupaye baaki.', read_balance_summary: 'Ravi ji ke 1,100 rupaye baaki hain.',
  order_record_payment: 'Ravi ji se 500 rupaye mile. Jama karoon?', set_language: 'Theek hai.',
};

function scriptOk(text: string, reply: string): boolean {
  const lang = liveCmdLang(reply)!;
  if (!text.trim()) return false;
  if (!lang.scripts.length) return !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}\s]/u.test(text); // Latin-script languages
  if (reply === 'hi') return true; // Roman Hindi or Devanagari
  return lang.scripts.some((s) => new RegExp(`\\p{Script=${s}}`, 'u').test(text));
}

async function liveCase(c: Case): Promise<{ tools: string[]; spoken: string; guard: boolean; ms: number | null; err?: string }> {
  const tok = await mintLiveToken(c.input, { mode: 'command', reply: c.reply });
  if (!tok.ok) return { tools: [], spoken: '', guard: true, ms: null, err: tok.code };
  const t0 = Date.now();
  return await new Promise((resolve) => {
    const ws = new WebSocket(`${tok.wsUrl}?access_token=${encodeURIComponent(tok.token)}`);
    const tools: string[] = []; const lines: string[] = []; let spoken = ''; let first: number | null = null; let doneFlag = false;
    const done = (err?: string) => { if (doneFlag) return; doneFlag = true; try { ws.close(); } catch { /* */ } resolve({ tools, spoken: spoken.trim(), guard: numberGuard(lines, spoken, true, !['hi', 'en'].includes(c.reply)).ok, ms: first, err }); };
    const timer = setTimeout(() => done('timeout'), 20000);
    ws.onopen = () => ws.send(JSON.stringify({ setup: tok.setup }));
    ws.onmessage = async (ev: any) => {
      const m = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(await ev.data.arrayBuffer()).toString());
      if (m.setupComplete) { ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: c.text }] }], turnComplete: true } })); return; }
      if (m.toolCall?.functionCalls) {
        if (first === null) first = Date.now() - t0;
        const replyLang = liveCmdLang(c.reply)!;
        ws.send(JSON.stringify({ toolResponse: { functionResponses: m.toolCall.functionCalls.map((f: any) => {
          tools.push(f.name);
          const say = SAY[f.name] || 'Ho gaya.';
          lines.push(say);
          return { id: f.id, name: f.name, response: { ok: true, say, ...(['hi', 'en'].includes(replyLang.code) ? {} : { say_in: replyLang.name }) } };
        }) } }));
      }
      const sc = m.serverContent;
      if (sc?.outputTranscription?.text) spoken += sc.outputTranscription.text;
      if (sc?.turnComplete && tools.length) { clearTimeout(timer); setTimeout(() => done(), 200); }
      if (sc?.turnComplete && !tools.length && spoken) { clearTimeout(timer); setTimeout(() => done('no tool'), 200); }
    };
    ws.onclose = () => { clearTimeout(timer); done(doneFlag ? undefined : 'closed'); };
  });
}

(async () => {
  if (live) {
    const envFile = path.resolve('server/.env');
    for (const line of fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8').split(/\r?\n/) : []) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  }
  let pass = 0; let toolOk = 0; let scriptPass = 0; let guardPass = 0; const lat: number[] = [];
  const onlyArg = process.argv.indexOf('--only');
  const only = onlyArg > 0 ? new Set(String(process.argv[onlyArg + 1]).split(',')) : null;
  const run = cases.filter((c) => !only || only.has(c.id)).slice(0, limit);
  for (const c of run) {
    const errs = mockCheck(c);
    if (!live) {
      if (!errs.length) pass++;
      console.log(`${errs.length ? '✗' : '✓'} ${c.id}${errs.length ? ` — ${errs.join('; ')}` : ''}`);
      continue;
    }
    const r = await liveCase(c);
    const tOk = r.tools.some((t) => c.expect_tools.includes(t));
    const sOk = c.expect_switch ? true : scriptOk(r.spoken, c.reply);
    if (tOk) toolOk++; if (sOk) scriptPass++; if (r.guard) guardPass++; if (r.ms !== null) lat.push(r.ms);
    if (tOk && sOk && r.guard) pass++;
    console.log(`${tOk && sOk && r.guard ? '✓' : '✗'} ${c.id} [${c.input}→${c.reply}] tools=${r.tools.join(',') || '-'} script=${sOk ? 'ok' : 'NO'} guard=${r.guard ? 'ok' : 'NO'}${r.err ? ` err=${r.err}` : ''} | ${r.spoken.slice(0, 80)}`);
    await new Promise((res) => setTimeout(res, 400));
  }
  if (!live) { console.log(`\nMOCK (offline structure, no model): ${pass}/${run.length} cases valid`); process.exit(pass === run.length ? 0 : 1); }
  lat.sort((a, b) => a - b);
  const p = (q: number) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor(q * lat.length))] : null);
  console.log(`\nLIVE sample (gemini Live, typed turns): all-ok ${pass}/${run.length}; tool ${toolOk}/${run.length}; reply script ${scriptPass}/${run.length}; number guard ${guardPass}/${run.length}; first tool call p50 ${p(0.5)} ms p90 ${p(0.9)} ms (from socket open)`);
})();
