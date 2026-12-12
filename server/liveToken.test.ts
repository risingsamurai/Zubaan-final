// server/liveToken.test.ts — the browser's Gemini voice: the key stays on the server, the token is
// single-use with a locked setup, and every failure is a coded error (the browser then uses its own voice).
import { describe, it, expect } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'net';
import { mintLiveToken } from './providers/liveToken.js';
import { voiceRouter } from './routes/voice.js';
import { allowedOrigin, checkTokenRequest, RateLimiter, tokenLimitPerMinute } from './voice/tokenGuard.js';

const KEY = 'AIza-test-secret-key-123';

function fakeFetch(reply: { status: number; json?: unknown }, seen: any[] = []): typeof fetch {
  return (async (url: any, init: any) => {
    seen.push({ url: String(url), init });
    return new Response(JSON.stringify(reply.json ?? {}), { status: reply.status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
}

describe('mintLiveToken', () => {
  it('mints a single-use token with the setup locked', async () => {
    const seen: any[] = [];
    const now = new Date('2026-12-10T10:00:00Z');
    const r = await mintLiveToken('hi-IN', { env: { GEMINI_API_KEY: KEY }, fetchImpl: fakeFetch({ status: 200, json: { name: 'auth_tokens/abc' } }, seen), now });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.token).toBe('auth_tokens/abc');
    expect(r.model).toBe('gemini-3.8-live');
    expect(r.voice).toBe('Aoede');
    expect(r.lang).toBe('hi-IN');
    expect(r.wsUrl).toMatch(/BidiGenerateContentConstrained$/);

    expect(seen[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/auth_tokens');
    expect(seen[0].init.headers['x-goog-api-key']).toBe(KEY);
    const body = JSON.parse(seen[0].init.body);
    expect(body.uses).toBe(1);
    expect(body.newSessionExpireTime).toBe('2026-12-10T10:01:00.000Z');
    expect(body.expireTime).toBe('2026-12-10T10:30:00.000Z');
    expect(body.bidiGenerateContentSetup.generationConfig.speechConfig.languageCode).toBe('hi-IN');
    expect(body.bidiGenerateContentSetup.inputAudioTranscription.languageCodes).toEqual(['hi-IN']);
    // The key is only in the header, never in the URL or body.
    expect(seen[0].url).not.toContain(KEY);
    expect(seen[0].init.body).not.toContain(KEY);
  });

  it('never returns the key', async () => {
    const r = await mintLiveToken('en-IN', { env: { GEMINI_API_KEY: KEY }, fetchImpl: fakeFetch({ status: 200, json: { name: 't' } }) });
    expect(JSON.stringify(r)).not.toContain(KEY);
  });

  it('uses env overrides for model and voice', async () => {
    const r = await mintLiveToken('en-IN', { env: { GEMINI_API_KEY: KEY, GEMINI_BROWSER_LIVE_MODEL: 'gemini-4-live', GEMINI_BROWSER_LIVE_VOICE: 'Leda' }, fetchImpl: fakeFetch({ status: 200, json: { name: 't' } }) });
    expect(r.ok && r.model).toBe('gemini-4-live');
    expect(r.ok && r.setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Leda');
  });

  it('no key: 503 LIVE_NO_KEY and no network call', async () => {
    const seen: any[] = [];
    const r = await mintLiveToken('hi-IN', { env: {}, fetchImpl: fakeFetch({ status: 200 }, seen) });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe(503);
    expect(r.code).toBe('LIVE_NO_KEY');
    expect(r.next_step).toMatch(/browser voice/);
    expect(seen.length).toBe(0);
  });

  it('Kannada / Marathi: 400 LIVE_LANG_UNSUPPORTED', async () => {
    for (const lang of ['kn-IN', 'mr-IN', undefined]) {
      const r = await mintLiveToken(lang, { env: { GEMINI_API_KEY: KEY }, fetchImpl: fakeFetch({ status: 200 }) });
      expect(r.ok === false && r.code).toBe('LIVE_LANG_UNSUPPORTED');
    }
  });

  it('upstream errors are coded', async () => {
    const r1 = await mintLiveToken('hi-IN', { env: { GEMINI_API_KEY: KEY }, fetchImpl: fakeFetch({ status: 429 }) });
    expect(r1.ok === false && r1.code).toBe('LIVE_RATE_LIMIT');
    const r2 = await mintLiveToken('hi-IN', { env: { GEMINI_API_KEY: KEY }, fetchImpl: fakeFetch({ status: 401 }) });
    expect(r2.ok === false && r2.code).toBe('LIVE_TOKEN_FAILED');
    const r3 = await mintLiveToken('hi-IN', { env: { GEMINI_API_KEY: KEY }, fetchImpl: fakeFetch({ status: 200, json: {} }) });
    expect(r3.ok === false && r3.code).toBe('LIVE_TOKEN_EMPTY');
    const r4 = await mintLiveToken('hi-IN', { env: { GEMINI_API_KEY: KEY }, fetchImpl: (async () => { throw new TypeError('offline'); }) as any });
    expect(r4.ok === false && r4.code).toBe('LIVE_TOKEN_NETWORK');
  });
});

describe('POST /api/voice/live-token', () => {
  it('answers 503 with a code when the server has no key, and 400 for other languages', async () => {
    const saved = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const app = express();
    app.use(express.json());
    app.use('/api', voiceRouter);
    const server = app.listen(0);
    try {
      const port = (server.address() as AddressInfo).port;
      const r = await fetch(`http://127.0.0.1:${port}/api/voice/live-token`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${port}` }, body: JSON.stringify({ lang: 'hi-IN' }) });
      expect(r.status).toBe(503);
      const j = await r.json();
      expect(j.code).toBe('LIVE_NO_KEY');
      expect(j.message).toBeTruthy();
      expect(j.next_step).toBeTruthy();
      expect(r.headers.get('cache-control')).toBe('no-store');
      const r2 = await fetch(`http://127.0.0.1:${port}/api/voice/live-token`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${port}` }, body: JSON.stringify({ lang: 'kn-IN' }) });
      expect(r2.status).toBe(400);
    } finally {
      server.close();
      if (saved !== undefined) process.env.GEMINI_API_KEY = saved;
    }
  });
});

describe('live-token guard (Phase A)', () => {
  it('same origin only: own host, PUBLIC_BASE_URL, listed dev origin; no Origin is refused', () => {
    const env = { PUBLIC_BASE_URL: 'https://shop-abc.trycloudflare.com' } as NodeJS.ProcessEnv;
    expect(allowedOrigin('http://localhost:4000', 'localhost:4000', env)).toBe(true);
    expect(allowedOrigin('https://shop-abc.trycloudflare.com', 'localhost:4000', env)).toBe(true);
    expect(allowedOrigin('http://localhost:5173', 'localhost:4000', env)).toBe(true);
    expect(allowedOrigin('https://evil.example', 'localhost:4000', env)).toBe(false);
    expect(allowedOrigin(undefined, 'localhost:4000', env)).toBe(false);
    expect(allowedOrigin('null', 'localhost:4000', env)).toBe(false);
  });

  it('at most 10 tokens per client per minute; other clients are not affected; the window rolls', () => {
    const lim = new RateLimiter(tokenLimitPerMinute({} as NodeJS.ProcessEnv));
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++) expect(lim.take('a', t0 + i)).toBe(true);
    expect(lim.take('a', t0 + 20)).toBe(false);
    expect(lim.take('b', t0 + 20)).toBe(true);
    expect(lim.take('a', t0 + 60_001)).toBe(true);
  });

  it('errors are coded with a next step', () => {
    const lim = new RateLimiter(1);
    const bad = checkTokenRequest({ origin: 'https://evil.example', host: 'localhost:4000', client: 'x' }, lim, {} as NodeJS.ProcessEnv);
    expect(bad?.status).toBe(403);
    expect(bad?.code).toBe('LIVE_TOKEN_ORIGIN');
    expect(bad?.next_step).toBeTruthy();
    expect(checkTokenRequest({ origin: 'http://localhost:4000', host: 'localhost:4000', client: 'x' }, lim, {} as NodeJS.ProcessEnv)).toBeNull();
    expect(checkTokenRequest({ origin: 'http://localhost:4000', host: 'localhost:4000', client: 'x' }, lim, {} as NodeJS.ProcessEnv)?.code).toBe('LIVE_TOKEN_TOO_MANY');
  });

  it('the route refuses another origin (403) and a missing Origin, before any Gemini call', async () => {
    const saved = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = KEY;
    const app = express();
    app.use(express.json());
    app.use('/api', voiceRouter);
    const server = app.listen(0);
    try {
      const port = (server.address() as AddressInfo).port;
      const url = `http://127.0.0.1:${port}/api/voice/live-token`;
      const r1 = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify({ lang: 'hi-IN' }) });
      expect(r1.status).toBe(403);
      const j1 = await r1.json();
      expect(j1.code).toBe('LIVE_TOKEN_ORIGIN');
      expect(JSON.stringify(j1)).not.toContain(KEY);
      const r2 = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: 'hi-IN' }) });
      expect(r2.status).toBe(403);
    } finally {
      server.close();
      if (saved !== undefined) process.env.GEMINI_API_KEY = saved; else delete process.env.GEMINI_API_KEY;
    }
  });

  it('the token stays single-use, opens a session within 1 minute, and locks model, voice, tools and system instruction', async () => {
    const seen: any[] = [];
    const r = await mintLiveToken('en-IN', { env: { GEMINI_API_KEY: KEY }, fetchImpl: fakeFetch({ status: 200, json: { name: 'auth_tokens/x' } }, seen), now: new Date('2026-12-10T10:00:00Z') });
    expect(r.ok).toBe(true);
    const body = JSON.parse(seen[0].init.body);
    expect(body.uses).toBe(1);
    expect(body.newSessionExpireTime).toBe('2026-12-10T10:01:00.000Z');
    const setup = body.bidiGenerateContentSetup;
    expect(setup.model).toBe('models/gemini-3.8-live');
    expect(setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Aoede');
    expect(setup.systemInstruction.parts[0].text.length).toBeGreaterThan(50);
    expect(setup.tools[0].functionDeclarations.length).toBeGreaterThan(0);
  });
});
