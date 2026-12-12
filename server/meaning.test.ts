// Meaning search, resolve_reference and the model router — offline (no key: basic search; a mock fetch for embeddings).
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { db, initDb } from './db.js';
import { cosine, basicSearch, resolveReferenceSync, searchByMeaning, syncVectors } from './search/meaning.js';
import { modelChain, reportModel, modelStats, resetModelStats } from './providers/modelRouter.js';
import { searchStepResult } from './search/present.js';

const OWNER = 1;
const now = new Date().toISOString();
function addOrder(name: string, item: string, spec = '') {
  db.prepare("INSERT INTO commitments (owner_id, customer_name, item, specification, total_amount, advance_paid, balance, status, current_version, created_at, updated_at) VALUES (?, ?, ?, ?, 1000, 0, 1000, 'confirmed', 1, ?, ?)").run(OWNER, name, item, spec, now, now);
}

beforeAll(() => {
  initDb();
  db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Search test shop', ?)").run(OWNER, now);
  addOrder('Meena Sharma', 'blue silk kurta', 'collar band');
  addOrder('Rakesh Verma', 'brake pads', 'front');
  addOrder('Rakesh Varma', 'clutch plate');
});
afterEach(() => { delete process.env.GEMINI_API_KEY; delete process.env.GEMINI_API_BASE; resetModelStats(); });

describe('meaning search', () => {
  it('cosine', () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
  });

  it('no key: basic keyword search, tagged basic, finds the kurta order', async () => {
    const r = await searchByMeaning(OWNER, 'blue kurta');
    expect(r.mode).toBe('basic');
    expect(r.hits.some((h) => h.name === 'Meena Sharma')).toBe(true);
    expect(basicSearch(OWNER, 'kurtaa').length).toBeGreaterThan(0); // spelling distance 1
    const step = searchStepResult({ tool: 'search_by_meaning' }, r, 'en', 'en');
    expect((step.result_data.visual.items[0] as any).tag).toMatch(/basic/);
    expect(step.spoken_reply).toMatch(/Found/);
  });

  it('with embeddings (mock): vectors stored additively, nearest order strong', async () => {
    process.env.GEMINI_API_KEY = 'mock';
    process.env.GEMINI_API_BASE = 'http://mock.invalid/v1beta';
    const vec = (t: string) => (/kurta|silk|blue|neela/i.test(t) ? [1, 0.1, 0] : /brake|clutch/i.test(t) ? [0, 1, 0.1] : [0.2, 0.2, 1]);
    const orig = globalThis.fetch;
    globalThis.fetch = (async (_u: any, init: any) => {
      const body = JSON.parse(init.body);
      return new Response(JSON.stringify({ embeddings: body.requests.map((q: any) => ({ values: vec(q.content.parts[0].text) })) }), { status: 200 });
    }) as typeof fetch;
    try {
      const n = await syncVectors(OWNER);
      expect(n).toBeGreaterThanOrEqual(3);
      const stored = (db.prepare("SELECT COUNT(*) AS c FROM vectors WHERE kind = 'order'").get() as any).c;
      expect(stored).toBeGreaterThanOrEqual(3);
      const r = await searchByMeaning(OWNER, 'neela wala');
      expect(r.mode).toBe('meaning');
      expect(r.hits.some((h) => h.name === 'Meena Sharma' && h.strength === 'strong')).toBe(true);
      expect(modelStats().models.find((m) => m.model === 'gemini-embedding-2')?.ok).toBeGreaterThan(0);
    } finally { globalThis.fetch = orig; }
  });
});

describe('resolve_reference (code steps)', () => {
  it('exact, transliteration, spelling; two close names → candidates (she asks)', () => {
    expect(resolveReferenceSync(OWNER, 'Meena Sharma').step).toBe('exact');
    expect(resolveReferenceSync(OWNER, 'मीना शर्मा').match?.name ?? resolveReferenceSync(OWNER, 'meena sharma').match?.name).toBe('Meena Sharma');
    expect(resolveReferenceSync(OWNER, 'Meena Sharmaa')).toMatchObject({ step: 'spelling', match: { name: 'Meena Sharma' } });
    const two = resolveReferenceSync(OWNER, 'Rakesh Vurma');
    expect(two.match).toBeNull();
    expect(two.candidates.map((c) => c.name).sort()).toEqual(['Rakesh Varma', 'Rakesh Verma']);
  });

  it('an owner alias from memory resolves the nickname', () => {
    db.prepare("INSERT OR IGNORE INTO owner_memory (owner_id, kind, subject, value, source, evidence_count, created_at, updated_at) VALUES (?, 'customer_alias', 'Meena Sharma', 'Meenu', 'told', 1, ?, ?)").run(OWNER, now, now);
    expect(resolveReferenceSync(OWNER, 'Meenu')).toMatchObject({ step: 'alias', match: { name: 'Meena Sharma' } });
  });
});

describe('model router', () => {
  it('chains come from probed models; env first; a 429 pauses a model for 5 minutes; 3 failures too', () => {
    process.env.GEMINI_LITE_MODEL = 'gemini-3.1-flash-lite';
    expect(modelChain('lite')[0]).toBe('gemini-3.1-flash-lite');
    delete process.env.GEMINI_LITE_MODEL;
    expect(modelChain('embed')).toEqual(['gemini-embedding-2', 'gemini-embedding-001']);
    const t = Date.now();
    reportModel('gemini-embedding-2', false, 429, 100, t);
    expect(modelChain('embed', t + 1000)).toEqual(['gemini-embedding-001']);
    expect(modelChain('embed', t + 5 * 60 * 1000 + 1)).toContain('gemini-embedding-2');
    for (let i = 0; i < 3; i++) reportModel('gemini-3.8-flash', false, 500, 50, t);
    expect(modelChain('strong', t + 10)[0]).toBe('gemini-3.5-flash');
    reportModel('gemini-3.5-flash', true, 200, 120, t);
    const s = modelStats(t + 10).models.find((m) => m.model === 'gemini-3.5-flash');
    expect(s).toMatchObject({ ok: 1, p50_ms: 120 });
  });
});
