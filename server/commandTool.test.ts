// Command Center — POST /api/command/tool: the Gemini Live tool path. Only tools of Working features run,
// through validatePlan + executePlan; a write only becomes a proposal (nothing saved); while a proposal waits,
// further writes are refused; values the model must not decide (balance, hisaab date) are dropped.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'net';
import { db, initDb } from './db.js';
import { commandRouter, guardLog } from './routes/command.js';
import { commandToolDeclarations, COMMAND_LIVE_TOOLS, COMMAND_HIDDEN_TOOLS, buildCommandLiveSetup } from '@zubaan/shared';
import { commandLiveSystemText, COMMAND_LIVE_PERSONA } from './providers/brain-prompt.js';
import { mintLiveToken } from './providers/liveToken.js';

const OWNER = 1;
let base = '';
let server: any;
const post = async (p: string, body: unknown) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() as any }; };
const clearPending = () => db.prepare("UPDATE proposals SET status = 'rejected' WHERE owner_id = ? AND status = 'pending'").run(OWNER);
const pendingCount = () => (db.prepare("SELECT COUNT(*) AS n FROM proposals WHERE owner_id = ? AND status = 'pending'").get(OWNER) as any).n as number;
const commitmentCount = () => (db.prepare('SELECT COUNT(*) AS n FROM commitments').get() as any).n as number;

beforeAll(async () => {
  initDb();
  const app = express(); app.use(express.json()); app.use('/api', commandRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server?.close());

describe('Command Center tools (Phase B)', () => {
  it('declarations come from the Tool Registry, all BLOCKING, without hidden tools', () => {
    const decls = commandToolDeclarations();
    const names = decls.map((d) => d.name);
    for (const t of COMMAND_LIVE_TOOLS) expect(names).toContain(t);
    for (const hidden of Object.keys(COMMAND_HIDDEN_TOOLS)) expect(names).not.toContain(hidden);
    expect(decls.every((d) => d.behavior === 'BLOCKING')).toBe(true);
    expect(names).toEqual(expect.arrayContaining(['set_language', 'stop', 'exit_command_center', 'open_command_center']));
  });

  it('the setup carries the persona, resumption, compression, and input/reply languages', () => {
    const s = buildCommandLiveSetup({ model: 'gemini-3.8-live', voice: 'Aoede', input: 'hi', reply: 'ta', systemText: commandLiveSystemText(), resumeHandle: 'h1' });
    expect(s.systemInstruction.parts[0].text).toContain(COMMAND_LIVE_PERSONA);
    expect(s.generationConfig.speechConfig.languageCode).toBe('ta');
    expect(s.inputAudioTranscription.languageCodes).toEqual(['hi-IN']);
    expect(s.sessionResumption).toEqual({ handle: 'h1' });
    expect(s.contextWindowCompression).toEqual({ slidingWindow: {} });
    expect(s.generationConfig.thinkingConfig.includeThoughts).toBe(false);
    expect(COMMAND_LIVE_PERSONA).not.toMatch(/\bwill\b|proof|guaranteed|legally binding/i);
  });

  it('command-mode token: any listed language, resume handle validated, persona locked', async () => {
    const seen: any[] = [];
    const fetchImpl = (async (_u: any, init: any) => { seen.push(JSON.parse(init.body)); return new Response(JSON.stringify({ name: 'auth_tokens/t' }), { status: 200 }); }) as typeof fetch;
    const r = await mintLiveToken('ta', { env: { GEMINI_API_KEY: 'k' }, fetchImpl, mode: 'command', reply: 'en', resumeHandle: 'abc-123' });
    expect(r.ok).toBe(true);
    expect(seen[0].bidiGenerateContentSetup.generationConfig.speechConfig.languageCode).toBe('en-IN');
    expect(seen[0].bidiGenerateContentSetup.sessionResumption).toEqual({ handle: 'abc-123' });
    const bad = await mintLiveToken('ta', { env: { GEMINI_API_KEY: 'k' }, fetchImpl, mode: 'command', resumeHandle: 'x"; drop' });
    expect(bad.ok && seen[1].bidiGenerateContentSetup.sessionResumption).toEqual({});
    const none = await mintLiveToken('xx', { env: { GEMINI_API_KEY: 'k' }, fetchImpl, mode: 'command' });
    expect(none.ok).toBe(false);
  });

  it('a tool that is not exposed is refused with a reason and nothing runs', async () => {
    const r = await post('/api/command/tool', { name: 'ui_open_whatsapp', args: { customer_name: 'Ravi' } });
    expect(r.status).toBe(400);
    expect(r.j.tool_result).toMatchObject({ ok: false, error: 'COMMAND_TOOL_NOT_READY' });
    expect(r.j.tool_result.reason).toMatch(/owner's yes/);
  });

  it('show_visual: chart data from the database only (a number the model sends is ignored); read only', async () => {
    const before = commitmentCount();
    const r = await post('/api/command/tool', { name: 'show_visual', args: { kind: 'bar', topic: 'balances', value: 999999 }, context: { language: 'en-IN' } });
    expect(r.status).toBe(200);
    expect(r.j.tool_result.ok).toBe(true);
    const v = r.j.execution.results[0].result_data.visual;
    expect(v.source).toBe('database');
    expect(v.kind).toBe('bar');
    const rows = db.prepare("SELECT customer_name, balance FROM commitments WHERE owner_id = ? AND status != 'draft' AND balance > 0 ORDER BY balance DESC LIMIT 6").all(OWNER) as any[];
    expect(v.items.map((i: any) => i.value)).toEqual(rows.map((x) => Number(x.balance)));
    expect(JSON.stringify(v)).not.toContain('999999');
    expect(r.j.tool_result.say).toMatch(/Balance per order/);
    expect(commitmentCount()).toBe(before);
    const t = await post('/api/command/tool', { name: 'show_visual', args: { kind: 'bar', topic: 'due_dates' }, context: { language: 'hi-IN' } });
    expect(t.j.execution.results[0].result_data.visual.kind).toBe('timeline');
    const bad = await post('/api/command/tool', { name: 'show_visual', args: { kind: 'pie', topic: 'nonsense' }, context: { language: 'en-IN' } });
    expect(['bar', 'timeline', 'list', 'card', 'compare']).toContain(bad.j.execution?.results?.[0]?.result_data?.visual?.kind ?? 'bar');
  });

  it('a read runs through the executor and returns a code-made say line', async () => {
    const r = await post('/api/command/tool', { name: 'read_daily_hisaab', args: { date: '1999-01-01' }, context: { language: 'hi-IN' } });
    expect(r.status).toBe(200);
    expect(r.j.tool_result.ok).toBe(true);
    expect(r.j.tool_result.say).toMatch(/₹[\d,]+ aaye/); // code-made line from server/summaries.ts
    expect(r.j.timing.check_ms).toBeGreaterThanOrEqual(0);
    expect(r.j.timing.exec_ms).toBeGreaterThanOrEqual(r.j.timing.check_ms); // real server stages, in order
    expect(r.j.plan.steps[0].args.date).toBeUndefined(); // the model's date is dropped
  });

  it('a write only proposes (nothing saved); a second write waits; the model\'s balance is dropped', async () => {
    clearPending();
    const before = commitmentCount();
    const r = await post('/api/command/tool', { name: 'order_create', args: { customer_name: 'Tool Test', item: '1 kurta', total_amount: '1200', advance_paid: '200', balance: '999' }, text: 'Tool Test 1 kurta 1200 200 advance', context: { language: 'hi-IN' } });
    expect(r.j.tool_result.proposal).toBe(true);
    expect(r.j.plan.steps[0].args.balance).toBeUndefined();
    expect(r.j.tool_result.say).toMatch(/1,200/);
    expect(r.j.tool_result.say).not.toMatch(/999/);
    expect(pendingCount()).toBe(1);
    expect(commitmentCount()).toBe(before); // a proposal only
    const again = await post('/api/command/tool', { name: 'order_record_payment', args: { customer_name: 'Tool Test', amount: '100' } });
    expect(again.status).toBe(409);
    expect(again.j.tool_result.error).toBe('WAITING_FOR_OWNER');
    expect(pendingCount()).toBe(1);
    clearPending();
  });

  it('a reply language without templates gets say_in so Gemini says the code-made line in it', async () => {
    const r = await post('/api/command/tool', { name: 'read_daily_hisaab', args: {}, context: { language: 'hi-IN', reply: 'ta' } });
    expect(r.j.tool_result.say_in).toBe('Tamil');
  });

  it('number-guard log keeps numbers only', async () => {
    await post('/api/command/guard', { extra: [9999, 'x'], lines: 2, text: 'Ravi ji secret' });
    expect(guardLog[guardLog.length - 1]).toMatchObject({ extra: [9999], lines: 2 });
    expect(JSON.stringify(guardLog)).not.toContain('Ravi');
  });
});
