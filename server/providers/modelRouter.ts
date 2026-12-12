// server/providers/modelRouter.ts — automatic model choice per task. Names come from server/.env; the defaults and the
// fallbacks are only models that answered a real probe with this project's key (11 Dec 2026, see FINAL_REPORT.md).
//   live   GEMINI_BROWSER_LIVE_MODEL  gemini-3.8-live  (the voice; minted into the ephemeral token)
//   lite   GEMINI_LITE_MODEL          gemini-3.5-flash-lite → gemini-3.1-flash-lite → gemini-flash-lite-latest
//   strong GEMINI_STRONG_MODEL        gemini-3.8-flash → gemini-3.5-flash → gemini-flash-latest
//   embed  GEMINI_EMBED_MODEL         gemini-embedding-2 → gemini-embedding-001
// Circuit breaker per model: a 429, or 3 failures in a row, pauses that model for 5 minutes; the chain skips it.
// Counts and latencies per model feed GET /api/models/stats (shown on /voice-test). Never logs a key or a prompt.
export type ModelTask = 'live' | 'lite' | 'strong' | 'embed';

const DEFAULTS: Record<ModelTask, string[]> = {
  live: ['gemini-3.8-live'],
  // the last entry is a non-lite model, so a busy lite tier still has somewhere to go
  lite: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash'],
  strong: ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-flash-latest'],
  embed: ['gemini-embedding-2', 'gemini-embedding-001'],
};
const ENV: Record<ModelTask, string> = { live: 'GEMINI_BROWSER_LIVE_MODEL', lite: 'GEMINI_LITE_MODEL', strong: 'GEMINI_STRONG_MODEL', embed: 'GEMINI_EMBED_MODEL' };
const PAUSE_MS = 5 * 60 * 1000;

interface Stat { task: ModelTask | '?'; ok: number; fail: number; lat: number[]; fails_in_row: number; paused_until: number; last_status: number }
const stats = new Map<string, Stat>();
const taskOf = new Map<string, ModelTask>();

/** The models to try for a task, in order; models paused by the breaker are skipped (all paused → the full chain). */
export function modelChain(task: ModelTask, now = Date.now()): string[] {
  const first = (process.env[ENV[task]] || '').trim();
  const chain = [...new Set([first, ...DEFAULTS[task]].filter(Boolean))];
  chain.forEach((m) => taskOf.set(m, task));
  const open = chain.filter((m) => (stats.get(m)?.paused_until || 0) <= now);
  return open.length ? open : chain;
}

export function primaryModel(task: ModelTask): string { return modelChain(task)[0]; }

/** Record one call: ok or not, HTTP status (429 pauses at once), latency in ms. */
export function reportModel(model: string, ok: boolean, status: number, ms: number, now = Date.now()) {
  const s = stats.get(model) || { task: taskOf.get(model) || '?', ok: 0, fail: 0, lat: [], fails_in_row: 0, paused_until: 0, last_status: 0 };
  s.last_status = status;
  if (ok) { s.ok++; s.fails_in_row = 0; s.lat.push(ms); if (s.lat.length > 200) s.lat.shift(); }
  else {
    s.fail++; s.fails_in_row++;
    if (status === 429 || s.fails_in_row >= 3) { s.paused_until = now + PAUSE_MS; s.fails_in_row = 0; console.warn(`[models] ${model} paused for 5 min (${status === 429 ? '429' : '3 failures'})`); }
  }
  stats.set(model, s);
}

const pct = (xs: number[], p: number) => { if (!xs.length) return null; const a = [...xs].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))]; };

export function modelStats(now = Date.now()) {
  const chains = Object.fromEntries((Object.keys(DEFAULTS) as ModelTask[]).map((t) => [t, modelChain(t, now)]));
  const models = [...stats.entries()].map(([model, s]) => ({ model, task: s.task, ok: s.ok, fail: s.fail, p50_ms: pct(s.lat, 50), p90_ms: pct(s.lat, 90), paused: s.paused_until > now, paused_until: s.paused_until > now ? new Date(s.paused_until).toISOString() : null, last_status: s.last_status }));
  return { chains, models };
}

/** test helper */
export function resetModelStats() { stats.clear(); }
