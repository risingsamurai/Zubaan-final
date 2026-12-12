// Demo cache + progress for slow model calls (voice notes, bills).
// - Cache: the earlier structured reply for the same file bytes (sha256), so the same file returns at once.
//   It is the real earlier result; nothing is made up. No audio or image is stored here.
// - Progress: a client-chosen id → the latest state of the model call, polled by the page; cancel aborts it.
import { db } from './db.js';

export function cacheGet<T = unknown>(kind: string, sha: string): { data: T; model: string | null } | null {
  const r = db.prepare('SELECT result_json, model FROM extract_cache WHERE kind = ? AND sha256 = ?').get(kind, sha) as { result_json: string; model: string | null } | undefined;
  if (!r) return null;
  try { return { data: JSON.parse(r.result_json) as T, model: r.model }; } catch { return null; }
}

export function cachePut(kind: string, sha: string, data: unknown, model: string | null) {
  db.prepare('INSERT OR REPLACE INTO extract_cache (kind, sha256, result_json, model, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(kind, sha, JSON.stringify(data), model, new Date().toISOString());
}

export type ProgressState = 'processing' | 'busy' | 'next' | 'done' | 'failed' | 'cancelled' | 'cached';
interface Job { state: ProgressState; model: string | null; attempt: number; started: number; updated: number; ctrl: AbortController }
const jobs = new Map<string, Job>();
const cleanId = (id: unknown) => (typeof id === 'string' && /^[\w-]{4,64}$/.test(id) ? id : null);

/** Start tracking a slow call; returns the AbortSignal to pass to geminiJson and a setter for its progress. */
export function startJob(rawId: unknown) {
  const id = cleanId(rawId);
  const ctrl = new AbortController();
  const now = Date.now();
  if (id) jobs.set(id, { state: 'processing', model: null, attempt: 0, started: now, updated: now, ctrl });
  for (const [k, j] of jobs) if (now - j.updated > 10 * 60 * 1000) jobs.delete(k);
  const set = (state: ProgressState, model: string | null = null, attempt = 0) => {
    const j = id ? jobs.get(id) : null;
    if (j) { j.state = state; j.model = model ?? j.model; j.attempt = attempt; j.updated = Date.now(); }
  };
  return { signal: ctrl.signal, set };
}

export function jobProgress(rawId: unknown) {
  const id = cleanId(rawId);
  const j = id ? jobs.get(id) : null;
  if (!j) return { state: 'unknown' as const };
  return { state: j.state, model: j.model, attempt: j.attempt, seconds: Math.round((Date.now() - j.started) / 1000) };
}

export function cancelJob(rawId: unknown): boolean {
  const id = cleanId(rawId);
  const j = id ? jobs.get(id) : null;
  if (!j) return false;
  j.ctrl.abort();
  j.state = 'cancelled';
  j.updated = Date.now();
  return true;
}
