// server/voice/tokenGuard.ts — who may ask for a Gemini Live token.
// 1. Same origin only: the browser's Origin header must be this server's own host, the configured
//    PUBLIC_BASE_URL (the tunnel), or a dev origin listed in LIVE_TOKEN_ALLOWED_ORIGINS. Chrome sends
//    Origin on every POST, so a missing Origin means "not our page" and is refused.
// 2. Rate limit: at most LIVE_TOKEN_PER_MINUTE (default 10) tokens per client IP per rolling minute.
// The token itself stays single-use with a locked setup (providers/liveToken.ts).

export interface GuardError { status: number; code: string; message: string; next_step: string }

function hostOf(url: string | undefined | null): string | null {
  if (!url) return null;
  try { return new URL(url).host.toLowerCase(); } catch { return null; }
}

export function allowedOrigin(origin: string | undefined, requestHost: string | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  const o = hostOf(origin);
  if (!o) return false;
  const allowed = new Set<string>();
  if (requestHost) allowed.add(requestHost.toLowerCase());
  const pub = hostOf(env.PUBLIC_BASE_URL);
  if (pub) allowed.add(pub);
  for (const extra of String(env.LIVE_TOKEN_ALLOWED_ORIGINS || 'http://localhost:5173').split(',')) {
    const h = hostOf(extra.trim());
    if (h) allowed.add(h);
  }
  return allowed.has(o);
}

export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private limit: number, private windowMs = 60_000) {}
  /** true when this call is allowed (and counted). */
  take(client: string, now = Date.now()): boolean {
    const list = (this.hits.get(client) || []).filter((t) => now - t < this.windowMs);
    if (list.length >= this.limit) { this.hits.set(client, list); return false; }
    list.push(now);
    this.hits.set(client, list);
    if (this.hits.size > 5000) { for (const k of this.hits.keys()) { this.hits.delete(k); if (this.hits.size <= 4000) break; } }
    return true;
  }
}

export function tokenLimitPerMinute(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.LIVE_TOKEN_PER_MINUTE);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10;
}

export function checkTokenRequest(
  input: { origin?: string; host?: string; client: string },
  limiter: RateLimiter,
  env: NodeJS.ProcessEnv = process.env,
  now = Date.now(),
): GuardError | null {
  if (!allowedOrigin(input.origin, input.host, env)) {
    return { status: 403, code: 'LIVE_TOKEN_ORIGIN', message: 'A voice token is given only to the Zubaan page itself.', next_step: 'Open Zubaan from its own address (or the PUBLIC_BASE_URL link) and try again.' };
  }
  if (!limiter.take(input.client, now)) {
    return { status: 429, code: 'LIVE_TOKEN_TOO_MANY', message: 'Too many voice tokens asked for in one minute.', next_step: 'Wait a minute; the browser voice is used meanwhile.' };
  }
  return null;
}
