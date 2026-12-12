// Zubaan Command — server: the restricted confirmation classifier is reachable ONLY while a proposal is pending,
// never confirms or edits anything itself, applies the 0.85 / 30 s gates, and run-steps reuses the executor.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'net';
import { db, initDb } from './db.js';
import { createProposal } from './assistant.js';
import { commandRouter, commandStats } from './routes/command.js';
import { classifyConfirmReply } from './providers/geminiConfirm.js';

const OWNER = 1;
let base = '';
let server: any;
const post = async (p: string, body: unknown) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() as any }; };
const clearPending = () => db.prepare("UPDATE proposals SET status = 'rejected' WHERE owner_id = ? AND status = 'pending'").run(OWNER);
const proposalStatus = (id: number) => (db.prepare('SELECT status FROM proposals WHERE id = ?').get(id) as any).status;

beforeAll(async () => {
  initDb();
  delete process.env.GEMINI_API_KEY;
  const app = express(); app.use(express.json()); app.use('/api', commandRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server?.close());

describe('Zubaan Command — confirmation classifier', () => {
  it('no pending proposal → 409 and the classifier is never called', async () => {
    clearPending();
    const before = commandStats.classifierCalls;
    const r = await post('/api/command/confirm', { reply: 'haan haan, baad mein dekhenge' });
    expect(r.status).toBe(409);
    expect(r.j.error).toBe('COMMAND_NO_PENDING');
    expect(commandStats.classifierCalls).toBe(before);
  });
  it('a natural yes → decision confirm; the proposal itself is untouched (the client uses the existing "haan")', async () => {
    clearPending();
    const p = createProposal(OWNER, 'order.payment', { customer_name: 'Ravi', amount: 500 } as any, 'hi') as any;
    const r = await post('/api/command/confirm', { reply: 'haan bilkul theek hai' });
    expect(r.j.decision).toEqual({ action: 'confirm' });
    expect(proposalStatus(p.id)).toBe('pending');
  });
  it('unclear → ask again, nothing saved', async () => {
    clearPending();
    const p = createProposal(OWNER, 'order.payment', { customer_name: 'Ravi', amount: 500 } as any, 'hi') as any;
    const r = await post('/api/command/confirm', { reply: 'haan haan, baad mein dekhenge' });
    expect(r.j.decision.action).toBe('ask_again');
    expect(proposalStatus(p.id)).toBe('pending');
  });
  it('change → the change text for the existing correction flow', async () => {
    clearPending();
    createProposal(OWNER, 'order.payment', { customer_name: 'Ravi', amount: 500 } as any, 'hi');
    const r = await post('/api/command/confirm', { reply: 'nahi, 800 karo' });
    expect(r.j.decision).toEqual({ action: 'change', text: '800 karo' });
  });
  it('a yes more than 30 s after the read-back is asked again', async () => {
    clearPending();
    const p = createProposal(OWNER, 'order.payment', { customer_name: 'Ravi', amount: 500 } as any, 'hi') as any;
    const old = new Date(Date.now() - 40_000).toISOString();
    db.prepare('UPDATE proposals SET created_at = ? WHERE id = ?').run(old, p.id);
    const r = await post('/api/command/confirm', { reply: 'yes go ahead' });
    expect(r.j.decision).toEqual({ action: 'ask_again', reason: 'too_late' });
  });
  it('the Gemini classifier sees only the read-back and the reply; a bad or failed reply falls back to the lexicon', async () => {
    process.env.GEMINI_API_KEY = 'mock-key-not-real';
    let body = '';
    const okFetch = (async (_u: any, init: any) => { body = init.body; return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"intent":"yes","confidence":0.93,"change_text":null}' }] } }] }), { status: 200 }); }) as any;
    const r1 = await classifyConfirmReply('Ravi ne 500 rupaye diye. Jama karoon?', 'haan ji kar dijiye bhai', okFetch);
    expect(r1).toMatchObject({ source: 'gemini', label: { intent: 'yes', confidence: 0.93 } });
    const sent = JSON.parse(body);
    expect(sent.tools).toBeUndefined();
    expect(sent.contents[0].parts[0].text).toBe('READ-BACK: Ravi ne 500 rupaye diye. Jama karoon?\nREPLY: haan ji kar dijiye bhai');
    const badFetch = (async () => new Response('{"candidates":[{"content":{"parts":[{"text":"sure!"}]}}]}', { status: 200 })) as any;
    const r2 = await classifyConfirmReply('x', 'haan haan, baad mein dekhenge', badFetch);
    expect(r2).toMatchObject({ source: 'offline', label: { intent: 'unclear' } });
    delete process.env.GEMINI_API_KEY;
  });
});

describe('Zubaan Command — run-steps reuses the executor', () => {
  it('reads run; a write becomes a proposal; steps after it wait', async () => {
    clearPending();
    const r = await post('/api/command/run-steps', { text: 'hisaab dikhao', steps: [{ tool: 'read_daily_hisaab', args: {} }, { tool: 'dependency_report_delay', args: { name: 'Kapda' } }, { tool: 'read_risk_list', args: {} }], context: { language: 'hi-IN' } });
    expect(r.status).toBe(200);
    const res = r.j.execution.results;
    expect(res[0].result_data.client_action).toBe('navigate');
    expect(r.j.execution.proposals_created).toBe(1);
    expect(res[2].skipped).toBe(true);
  });
  it('bad steps are refused with a code and a next step', async () => {
    const r = await post('/api/command/run-steps', { steps: [{ tool: 'drop_tables', args: {} }] });
    expect(r.status).toBe(400);
    expect(r.j.error).toBe('COMMAND_BAD_STEPS');
  });
});
