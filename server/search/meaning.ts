// server/search/meaning.ts — find orders and customers by meaning ("woh blue kurta wala", "Sharmaji").
// Embeddings from Gemini (GEMINI_EMBED_MODEL, default gemini-embedding-2 → gemini-embedding-001; both probed with
// the real key), stored in the additive `vectors` table, cosine similarity in Node. No key or a failed call → a
// plain keyword search, tagged "basic". Search only FINDS: it returns ids and names; it never fills a write.
// Orders are embedded by a sync step (before a search, at start, every minute), so order creation is not touched.
import { db } from '../db.js';
import { transliterateDevanagari, levenshteinDistance } from '@zubaan/shared';
import { modelChain, reportModel } from '../providers/modelRouter.js';

const DIM = 256;
const TIMEOUT_MS = 8000;

export interface SearchHit { kind: 'order' | 'customer'; ref_id: number; name: string; item: string; score: number; strength: 'strong' | 'possible' }
export interface SearchResult { query: string; mode: 'meaning' | 'basic'; model: string | null; hits: SearchHit[]; ms: number }

const key = () => process.env.GEMINI_API_KEY || '';
const base = () => (process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');

/** One embedding per text, or null (no key / every model in the chain failed). */
export async function embedTexts(texts: string[]): Promise<{ vectors: number[][]; model: string } | null> {
  if (!key() || !texts.length) return null;
  for (const model of modelChain('embed')) {
    const t0 = Date.now();
    try {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
      const r = await fetch(`${base()}/models/${model}:batchEmbedContents`, {
        method: 'POST', signal: ctl.signal,
        headers: { 'x-goog-api-key': key(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests: texts.map((t) => ({ model: `models/${model}`, content: { parts: [{ text: t.slice(0, 2000) }] }, outputDimensionality: DIM })) }),
      });
      clearTimeout(timer);
      if (!r.ok) { reportModel(model, false, r.status, Date.now() - t0); continue; }
      const j: any = await r.json();
      const vectors = (j.embeddings || []).map((e: any) => (Array.isArray(e?.values) ? e.values.map(Number) : []));
      if (vectors.length !== texts.length || vectors.some((v: number[]) => !v.length)) { reportModel(model, false, 0, Date.now() - t0); continue; }
      reportModel(model, true, 200, Date.now() - t0);
      return { vectors, model };
    } catch {
      reportModel(model, false, 0, Date.now() - t0);
    }
  }
  return null;
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0; let na = 0; let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

function orderRows(ownerId: number) {
  return db.prepare("SELECT id, customer_name, item, specification, status FROM commitments WHERE owner_id = ? AND status != 'draft'").all(ownerId) as any[];
}
const orderText = (r: any) => [r.customer_name, r.item, r.specification].filter(Boolean).join(' · ');

let syncing: Promise<number> | null = null;
/** Embed the orders that have no vector yet for the current model (backfill + new orders). Returns how many. */
export function syncVectors(ownerId = 1): Promise<number> {
  if (syncing) return syncing;
  const run = (async () => {
    {
      if (!key()) return 0;
      const have = new Set((db.prepare("SELECT ref_id, text FROM vectors WHERE owner_id = ? AND kind = 'order' AND model = ?").all(ownerId, modelChain('embed')[0]) as any[]).map((r) => `${r.ref_id}|${r.text}`));
      const todo = orderRows(ownerId).filter((r) => !have.has(`${r.id}|${orderText(r)}`)).slice(0, 100);
      if (!todo.length) return 0;
      const out = await embedTexts(todo.map(orderText));
      if (!out) return 0;
      const ins = db.prepare("INSERT INTO vectors (owner_id, kind, ref_id, text, model, dim, vector, created_at) VALUES (?, 'order', ?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id, kind, ref_id, model) DO UPDATE SET text = excluded.text, vector = excluded.vector, dim = excluded.dim, created_at = excluded.created_at");
      const now = new Date().toISOString();
      db.transaction(() => { todo.forEach((r, i) => ins.run(ownerId, r.id, orderText(r), out.model, out.vectors[i].length, JSON.stringify(out.vectors[i]), now)); })();
      return todo.length;
    }
  })();
  // cleared after it settles (a run that ends at once must not leave a settled promise behind)
  syncing = run.finally(() => { if (syncing === guarded) syncing = null; });
  const guarded = syncing;
  return syncing;
}

const norm = (s: string) => transliterateDevanagari(String(s || '').toLowerCase()).replace(/\b(ji|sahab|bhai|ka|ki|ke|wala|wali|order)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Keyword fallback: share of the query's words found in the order text (spelling distance 1 counts). */
export function basicSearch(ownerId: number, query: string): SearchHit[] {
  const q = norm(query).split(' ').filter((w) => w.length > 1);
  if (!q.length) return [];
  return orderRows(ownerId).map((r) => {
    const words = norm(orderText(r)).split(' ');
    const hit = q.filter((w) => words.some((x) => x === w || (w.length > 3 && levenshteinDistance(w, x) <= 1))).length;
    const score = hit / q.length;
    return { kind: 'order' as const, ref_id: r.id, name: String(r.customer_name), item: String(r.item || ''), score, strength: (score >= 0.99 ? 'strong' : 'possible') as SearchHit['strength'] };
  }).filter((h) => h.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, 5);
}

export const STRONG = 0.72;
export const POSSIBLE = 0.6;

export async function searchByMeaning(ownerId: number, query: string): Promise<SearchResult> {
  const t0 = Date.now();
  const q = String(query || '').trim().slice(0, 200);
  if (!q) return { query: q, mode: 'basic', model: null, hits: [], ms: 0 };
  await syncVectors(ownerId).catch(() => 0);
  const qv = await embedTexts([q]);
  if (!qv) return { query: q, mode: 'basic', model: null, hits: basicSearch(ownerId, q), ms: Date.now() - t0 };
  const rows = db.prepare("SELECT v.ref_id, v.vector, c.customer_name, c.item FROM vectors v JOIN commitments c ON c.id = v.ref_id WHERE v.owner_id = ? AND v.kind = 'order' AND v.model = ? AND c.status != 'draft'").all(ownerId, qv.model) as any[];
  // vectors made by another model (the fallback was used): not comparable; keyword search until they are re-made
  if (!rows.length) return { query: q, mode: 'basic', model: null, hits: basicSearch(ownerId, q), ms: Date.now() - t0 };
  const hits = rows.map((r) => {
    const score = cosine(qv.vectors[0], JSON.parse(r.vector));
    return { kind: 'order' as const, ref_id: r.ref_id, name: String(r.customer_name), item: String(r.item || ''), score: Math.round(score * 1000) / 1000, strength: (score >= STRONG ? 'strong' : 'possible') as SearchHit['strength'] };
  }).filter((h) => h.score >= POSSIBLE).sort((a, b) => b.score - a.score).slice(0, 5);
  return { query: q, mode: 'meaning', model: qv.model, hits, ms: Date.now() - t0 };
}

export interface Resolved { input: string; step: 'exact' | 'transliteration' | 'spelling' | 'alias' | 'meaning' | 'none'; match: { name: string; ref_id: number } | null; candidates: Array<{ name: string; ref_id: number }> }

/** A spoken name → one customer. exact → transliteration → spelling distance → owner's aliases → embeddings.
 *  Two or more close candidates → no match: she asks which one. */
export async function resolveReference(ownerId: number, said: string): Promise<Resolved> {
  const input = String(said || '').trim().slice(0, 80);
  const fast = resolveReferenceSync(ownerId, input);
  if (fast.step !== 'none' || !norm(input)) return fast;
  const sem = await searchByMeaning(ownerId, input);
  const strong = sem.hits.filter((h) => h.strength === 'strong');
  if (strong.length) {
    const top = strong[0];
    const close = strong.filter((h) => h.name !== top.name && top.score - h.score < 0.03);
    if (!close.length) return { input, step: 'meaning', match: { name: top.name, ref_id: top.ref_id }, candidates: [] };
    return { input, step: 'meaning', match: null, candidates: [top, ...close].slice(0, 4).map((h) => ({ name: h.name, ref_id: h.ref_id })) };
  }
  return { input, step: 'none', match: null, candidates: sem.hits.slice(0, 3).map((h) => ({ name: h.name, ref_id: h.ref_id })) };
}

/** The code-only steps (no network): exact, transliteration, spelling distance, the owner's aliases. */
export function resolveReferenceSync(ownerId: number, said: string): Resolved {
  const input = String(said || '').trim().slice(0, 80);
  const rows = orderRows(ownerId);
  const names = [...new Map(rows.map((r) => [String(r.customer_name), r.id])).entries()].map(([name, ref_id]) => ({ name, ref_id }));
  const pick = (list: typeof names, step: Resolved['step']): Resolved | null => {
    const uniq = [...new Map(list.map((x) => [x.name, x])).values()];
    if (uniq.length === 1) return { input, step, match: uniq[0], candidates: [] };
    if (uniq.length > 1) return { input, step, match: null, candidates: uniq.slice(0, 4) };
    return null;
  };
  const low = input.toLowerCase();
  const exact = pick(names.filter((n) => n.name.toLowerCase() === low), 'exact'); if (exact) return exact;
  const ni = norm(input);
  if (!ni) return { input, step: 'none', match: null, candidates: [] };
  const tr = pick(names.filter((n) => norm(n.name) === ni), 'transliteration'); if (tr) return tr;
  const sp = pick(names.filter((n) => { const a = norm(n.name); return a.length > 2 && levenshteinDistance(a, ni) <= (ni.length > 6 ? 2 : 1); }), 'spelling'); if (sp) return sp;
  const aliases = db.prepare("SELECT subject, value FROM owner_memory WHERE owner_id = ? AND kind = 'customer_alias'").all(ownerId) as any[];
  const al = aliases.filter((a) => norm(a.value) === ni || norm(a.subject) === ni).map((a) => names.find((n) => norm(n.name) === norm(a.subject)) || names.find((n) => norm(n.name) === norm(a.value))).filter(Boolean) as typeof names;
  const alr = pick(al, 'alias'); if (alr) return alr;
  return { input, step: 'none', match: null, candidates: [] };
}
