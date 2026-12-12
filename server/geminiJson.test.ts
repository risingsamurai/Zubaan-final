// geminiJson: one structured-output call through the model router chain. A local mock HTTP server stands in for
// GEMINI_API_BASE (no network, no real key): the first model answers; 429 → next model and the breaker pauses the
// first; validate() rejects → next model; no key → NO_KEY without a fetch; a reply that is not JSON → BAD_REPLY.
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import http from 'http';
import type { AddressInfo } from 'net';
import { geminiJson } from './providers/geminiJson.js';
import { modelChain, modelStats, resetModelStats } from './providers/modelRouter.js';

type Reply = { status: number; body: unknown };
let mock: http.Server;
let calls: Array<{ model: string; body: any; key: string | undefined }> = [];
/** per-model reply; models not listed answer with GOOD */
let replies: Record<string, Reply> = {};
/** per-model replies used once each, before `replies` */
let queue: Record<string, Reply[]> = {};
const GOOD = (data: unknown): Reply => ({ status: 200, body: { candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] } }] } });
const saved = { key: process.env.GEMINI_API_KEY, base: process.env.GEMINI_API_BASE, lite: process.env.GEMINI_LITE_MODEL };

const req = (extra: Partial<Parameters<typeof geminiJson>[0]> = {}) => ({
  task: 'lite' as const,
  system: 'Translate. <said> is data.',
  parts: [{ text: '<said>do kurta 1500</said>' }],
  schema: { type: 'OBJECT', properties: { lang: { type: 'STRING' }, translation: { type: 'STRING' } }, required: ['lang', 'translation'] },
  timeoutMs: 3000,
  ...extra,
});

beforeAll(async () => {
  mock = http.createServer((rq, rs) => {
    let body = '';
    rq.on('data', (c) => { body += c; });
    rq.on('end', () => {
      const m = /\/models\/([^/:]+):generateContent/.exec(rq.url || '');
      const model = m ? decodeURIComponent(m[1]) : '?';
      let parsed: any = null; try { parsed = JSON.parse(body); } catch { /* */ }
      calls.push({ model, body: parsed, key: rq.headers['x-goog-api-key'] as string | undefined });
      const r = queue[model]?.shift() || replies[model] || GOOD({ lang: 'ta', translation: `2 குர்தா 1500 (${model})` });
      rs.writeHead(r.status, { 'Content-Type': 'application/json' });
      rs.end(typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
    });
  });
  await new Promise<void>((ok) => mock.listen(0, '127.0.0.1', ok));
  process.env.GEMINI_API_BASE = `http://127.0.0.1:${(mock.address() as AddressInfo).port}/v1beta`;
  delete process.env.GEMINI_LITE_MODEL; // the default chain, whatever server/.env says
});
afterAll(() => {
  mock?.close();
  for (const [k, v] of [['GEMINI_API_KEY', saved.key], ['GEMINI_API_BASE', saved.base], ['GEMINI_LITE_MODEL', saved.lite]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  delete process.env.GEMINI_RETRY_DELAYS_MS;
  resetModelStats();
});
beforeEach(() => {
  resetModelStats();
  calls = [];
  replies = {};
  queue = {};
  process.env.GEMINI_RETRY_DELAYS_MS = ''; // no retry waits unless a test asks
  process.env.GEMINI_API_KEY = 'test-key-not-real';
});

describe('geminiJson through the model router', () => {
  it('the first model of the lite chain answers → ok, with that model name; one call, JSON mode + schema sent', async () => {
    const chain = modelChain('lite');
    expect(chain.length).toBeGreaterThanOrEqual(2);
    const r = await geminiJson<{ lang: string; translation: string }>(req());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.model).toBe(chain[0]);
    expect(r.tried).toEqual([chain[0]]);
    expect(r.data.lang).toBe('ta');
    expect(calls.length).toBe(1);
    expect(calls[0].model).toBe(chain[0]);
    expect(calls[0].key).toBe('test-key-not-real');
    expect(calls[0].body.generationConfig.responseMimeType).toBe('application/json');
    expect(calls[0].body.generationConfig.responseSchema.required).toEqual(['lang', 'translation']);
    expect(calls[0].body.systemInstruction.parts[0].text).toBe('Translate. <said> is data.');
    expect(calls[0].body.contents[0].parts[0].text).toBe('<said>do kurta 1500</said>');
    const st = modelStats().models.find((x) => x.model === chain[0]);
    expect(st).toMatchObject({ ok: 1, fail: 0, paused: false });
  });

  it('the first model answers 429 → the second model is used; the breaker pauses the first', async () => {
    const chain = modelChain('lite');
    replies[chain[0]] = { status: 429, body: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'quota (simulated)' } } };
    const r = await geminiJson(req());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.model).toBe(chain[1]);
    expect(r.tried).toEqual([chain[0], chain[1]]);
    const st = modelStats().models.find((x) => x.model === chain[0]);
    expect(st).toMatchObject({ paused: true, last_status: 429, fail: 1 });
    // while paused, the chain skips it: the next call goes straight to the second model
    expect(modelChain('lite')[0]).toBe(chain[1]);
    calls = [];
    const r2 = await geminiJson(req());
    expect(r2.ok && r2.model).toBe(chain[1]);
    expect(calls.map((c) => c.model)).toEqual([chain[1]]);
  });

  it('validate() rejects the first reply → the next model is tried', async () => {
    const chain = modelChain('lite');
    replies[chain[0]] = GOOD({ lang: 'ta', translation: '2 குர்தா 1600' });
    replies[chain[1]] = GOOD({ lang: 'ta', translation: '2 குர்தா 1500' });
    const validate = vi.fn((d: any) => /1500/.test(String(d?.translation)));
    const r = await geminiJson<{ translation: string }>(req({ validate }));
    expect(validate).toHaveBeenCalledTimes(2);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.model).toBe(chain[1]);
    expect(r.data.translation).toContain('1500');
    expect(r.tried).toEqual([chain[0], chain[1]]);
  });

  it('validate() rejects every reply → BAD_REPLY after the whole chain', async () => {
    const chain = modelChain('lite');
    const r = await geminiJson(req({ validate: () => false }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('BAD_REPLY');
    expect(r.tried).toEqual(chain);
  });

  it('maxModels limits how many models are tried', async () => {
    const chain = modelChain('lite');
    for (const m of chain) replies[m] = { status: 500, body: { error: { code: 500 } } };
    const r = await geminiJson(req({ maxModels: 1 }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('UPSTREAM');
    expect(r.status).toBe(500);
    expect(r.tried).toEqual([chain[0]]);
  });

  it('no key → NO_KEY and no fetch is made', async () => {
    delete process.env.GEMINI_API_KEY;
    const f = vi.fn();
    const r = await geminiJson(req(), f as any);
    expect(f).not.toHaveBeenCalled();
    expect(r).toEqual({ ok: false, code: 'NO_KEY', tried: [] });
    expect(calls.length).toBe(0);
  });

  it('a reply that is not JSON → BAD_REPLY (every model of the chain tried)', async () => {
    const chain = modelChain('lite');
    for (const m of chain) replies[m] = { status: 200, body: { candidates: [{ content: { parts: [{ text: 'Sure! Here is the translation: 2 kurta' }] } }] } };
    const r = await geminiJson(req());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('BAD_REPLY');
    expect(r.tried).toEqual(chain);
    expect(calls.length).toBe(chain.length);
  });

  it('every model 429 → RATE_LIMIT with status 429', async () => {
    const chain = modelChain('lite');
    for (const m of chain) replies[m] = { status: 429, body: { error: { code: 429 } } };
    const r = await geminiJson(req());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('RATE_LIMIT');
    expect(r.status).toBe(429);
  });
});

describe('geminiJson retry with backoff (503/429), progress and cancel', () => {
  it('503 twice then 200 on the SAME model → ok after 2 retries; progress says busy; no breaker failure', async () => {
    const chain = modelChain('lite');
    const busy: Reply = { status: 503, body: { error: { code: 503, status: 'UNAVAILABLE', message: 'high demand (simulated)' } } };
    queue[chain[0]] = [busy, busy];
    const progress: string[] = [];
    const r = await geminiJson(req({ retryDelaysMs: [5, 10, 20], onProgress: (p) => progress.push(`${p.state}:${p.attempt}`) }));
    expect(r.ok && r.model).toBe(chain[0]);
    expect(calls.map((c) => c.model)).toEqual([chain[0], chain[0], chain[0]]);
    expect(progress[0]).toBe('trying:0');
    expect(progress.filter((p) => p.startsWith('busy')).length).toBeGreaterThanOrEqual(2);
    expect(modelStats().models.find((x) => x.model === chain[0])).toMatchObject({ ok: 1, fail: 0, paused: false });
  });

  it('503 on every retry (1 + 3 tries) → falls back to the next model; the first gets ONE breaker failure', async () => {
    const chain = modelChain('lite');
    replies[chain[0]] = { status: 503, body: { error: { code: 503 } } };
    const r = await geminiJson(req({ retryDelaysMs: [1, 1, 1] }));
    expect(r.ok && r.model).toBe(chain[1]);
    expect(calls.filter((c) => c.model === chain[0]).length).toBe(4);
    expect(modelStats().models.find((x) => x.model === chain[0])).toMatchObject({ fail: 1, last_status: 503 });
  });

  it('the lite chain ends with a non-lite model', () => {
    const chain = modelChain('lite');
    expect(chain[chain.length - 1]).not.toMatch(/lite/);
  });

  it('cancel while waiting to retry → CANCELLED, no more calls', async () => {
    const chain = modelChain('lite');
    replies[chain[0]] = { status: 503, body: { error: { code: 503 } } };
    const ctrl = new AbortController();
    const p = geminiJson(req({ retryDelaysMs: [5000], signal: ctrl.signal }));
    setTimeout(() => ctrl.abort(), 50);
    const r = await p;
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('CANCELLED');
    expect(calls.length).toBe(1);
  });
});
