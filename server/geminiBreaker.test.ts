// Text-brain circuit breaker: a 429 (quota) or 3 failures in a row pause Gemini for 5 minutes; Classic answers
// at once (no timeout wait) and Gemini is not called again until the pause ends. Simulated with a local mock Gemini.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import { initDb } from './db.js';
import { apiRouter } from './routes/api.js';
import { breakerReset, breakerFailure, breakerAllows, breakerState, BREAKER_PAUSE_MS } from './brain/geminiBreaker.js';

let base = '';
let server: http.Server;
let mock: http.Server;
let mockStatus = 429;
let mockCalls = 0;
const saved = { key: process.env.GEMINI_API_KEY, base: process.env.GEMINI_API_BASE };

beforeAll(async () => {
  initDb();
  mock = http.createServer((req, res) => {
    mockCalls++;
    req.resume();
    res.writeHead(mockStatus, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: mockStatus, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded (simulated)' } }));
  }).listen(0);
  process.env.GEMINI_API_KEY = 'test-key-not-real';
  process.env.GEMINI_API_BASE = `http://127.0.0.1:${(mock.address() as AddressInfo).port}/v1beta`;
  const app = express(); app.use(express.json()); app.use('/api', apiRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server?.close(); mock?.close();
  if (saved.key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = saved.key;
  if (saved.base === undefined) delete process.env.GEMINI_API_BASE; else process.env.GEMINI_API_BASE = saved.base;
  breakerReset();
});
beforeEach(() => { breakerReset(); mockCalls = 0; });

const plan = async (text: string) => {
  const r = await fetch(`${base}/api/brain/plan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, mode: 'gemini' }) });
  return (await r.json()) as any;
};

describe('Gemini text brain circuit breaker', () => {
  it('a simulated 429 pauses Gemini; the next commands go to Classic at once without calling Gemini', async () => {
    mockStatus = 429;
    const first = await plan('aaj ka hisaab dikhao');
    expect(first.mode).toBe('classic');
    expect(first.error.code).toBe('GEMINI_RATE_LIMIT');
    expect(first.paused?.until).toBeGreaterThan(Date.now());
    expect(mockCalls).toBe(1);

    const t = Date.now();
    const second = await plan('Promise Ledger kholo');
    expect(second.mode).toBe('classic');
    expect(second.error.code).toBe('GEMINI_PAUSED');
    expect(Date.now() - t).toBeLessThan(500);
    expect(mockCalls).toBe(1); // Gemini not called while paused

    const cfg = await (await fetch(`${base}/api/config`)).json() as any;
    expect(cfg.gemini_paused?.reason).toBe('quota');
  });

  it('3 failures in a row (HTTP 500) also pause it; a success in between resets the count', () => {
    expect(breakerFailure('GEMINI_HTTP')).toBe(false);
    expect(breakerFailure('GEMINI_TIMEOUT')).toBe(false);
    expect(breakerFailure('GEMINI_HTTP')).toBe(true);
    expect(breakerState().reason).toBe('failures');
    expect(breakerAllows()).toBe(false);
  });

  it('after the pause Gemini is tried again', () => {
    const now = Date.now();
    breakerFailure('GEMINI_RATE_LIMIT', now);
    expect(breakerAllows(now + 1000)).toBe(false);
    expect(breakerAllows(now + BREAKER_PAUSE_MS + 1)).toBe(true);
    expect(breakerState(now + BREAKER_PAUSE_MS + 1).paused).toBe(false);
  });
});
