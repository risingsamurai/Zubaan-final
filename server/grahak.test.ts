// "Grahak" bug: when AI is unavailable (no key, 429, timeout, breaker open) the command goes to Classic, which keeps
// the real name; a write never carries a placeholder name; with no name at all the owner is asked.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import { route } from '@zubaan/shared';
import { initDb } from './db.js';
import { apiRouter } from './routes/api.js';
import { breakerReset, breakerFailure } from './brain/geminiBreaker.js';
import { executePlan, resolveCustomerName } from './brain/executor.js';

const KEYS = ['GEMINI_API_KEY', 'GROQ_API_KEY', 'LLM_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'XAI_API_KEY', 'LLM_BASE_URL', 'LLM_PROVIDER', 'GEMINI_API_BASE', 'GEMINI_TIMEOUT_MS'];
const saved: Record<string, string | undefined> = {};
let base = '';
let server: http.Server;
let mock: http.Server;
let mockMode: '429' | 'hang' = '429';

beforeAll(async () => {
  initDb();
  for (const k of KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
  mock = http.createServer((req, res) => {
    req.resume();
    if (mockMode === 'hang') return; // never answers: the client times out
    res.writeHead(429, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded (simulated)' } }));
  }).listen(0);
  const app = express(); app.use(express.json()); app.use('/api', apiRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server?.close(); mock?.close();
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  breakerReset();
});
beforeEach(() => { breakerReset(); for (const k of KEYS) delete process.env[k]; });

const plan = async (text: string, mode: string) => {
  const r = await fetch(`${base}/api/brain/plan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, mode }) });
  return (await r.json()) as any;
};
const ORDER = 'Meena Joshi ka 5000 ka order, 1000 advance';
const classicName = () => route(ORDER).entities.customer_name;

describe('AI unavailable → Classic keeps the real name (never "Grahak")', () => {
  it('AI mode with no key: Classic fallback (LLM_NO_KEY), nothing planned or proposed by the server', async () => {
    const j = await plan(ORDER, 'ai');
    expect(j.fallback).toBe(true);
    expect(j.error?.code).toBe('LLM_NO_KEY');
    expect(j.execution).toBeUndefined();
    expect(classicName()).toBe('Meena Joshi');
  });
  it('Gemini with no key: Classic fallback', async () => {
    const j = await plan(ORDER, 'gemini');
    expect(j.fallback).toBe(true);
    expect(j.error?.code).toBe('GEMINI_NO_KEY');
    expect(j.execution).toBeUndefined();
  });
  it('Gemini 429: Classic fallback', async () => {
    mockMode = '429';
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    process.env.GEMINI_API_BASE = `http://127.0.0.1:${(mock.address() as AddressInfo).port}/v1beta`;
    const j = await plan(ORDER, 'gemini');
    expect(j.fallback).toBe(true);
    expect(String(j.error?.code)).toMatch(/^GEMINI_/);
    expect(j.execution).toBeUndefined();
  });
  it('Gemini timeout: Classic fallback', async () => {
    mockMode = 'hang';
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    process.env.GEMINI_API_BASE = `http://127.0.0.1:${(mock.address() as AddressInfo).port}/v1beta`;
    process.env.GEMINI_TIMEOUT_MS = '300';
    const j = await plan(ORDER, 'gemini');
    expect(j.fallback).toBe(true);
    expect(j.error?.code).toBe('GEMINI_TIMEOUT');
    expect(j.execution).toBeUndefined();
  });
  it('breaker open: Classic fallback at once', async () => {
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    breakerFailure('GEMINI_RATE_LIMIT');
    const j = await plan(ORDER, 'gemini');
    expect(j.fallback).toBe(true);
    expect(j.error?.code).toBe('GEMINI_PAUSED');
    expect(j.execution).toBeUndefined();
  });
});

describe('a write never carries a placeholder name', () => {
  const orderPlan = (customer_name?: string) => ({ language: 'hi', steps: [{ tool: 'order_create', args: { ...(customer_name !== undefined ? { customer_name } : {}), total: 5000, advance: 1000 }, confidence: 0.9 }], needs_clarification: null, reply_hint: '' }) as any;
  it('model says "Grahak": the name comes from the owner\'s words', () => {
    const rep = executePlan(orderPlan('Grahak'), ORDER, 1);
    expect(rep.results[0].proposal?.payload.customer_name).toBe('Meena Joshi');
  });
  it('model gives only the last name: the fuller name from the words is kept', () => {
    expect(resolveCustomerName('Joshi', ORDER)).toBe('Meena Joshi');
    expect(resolveCustomerName('Sharma ji', 'sharma ji 2000 ka')).toBe('Sharma ji');
  });
  it('no name anywhere: ask the owner, no proposal', () => {
    const rep = executePlan(orderPlan(''), '5000 ka order, 1000 advance', 1);
    expect(rep.results[0].proposal).toBeUndefined();
    expect(rep.results[0].success).toBe(false);
    expect(rep.has_clarification).toBe(true);
    expect(rep.clarification?.question).toMatch(/naam|name/i);
  });
  it('fake adapter (tests only, LLM_PROVIDER=fake) in AI mode keeps the real name', async () => {
    process.env.LLM_PROVIDER = 'fake';
    const j = await plan(ORDER, 'ai');
    const names = (j.execution?.results || []).map((r: any) => r.proposal?.payload?.customer_name).filter(Boolean);
    expect(names).toEqual(['Meena Joshi']);
  });
});
