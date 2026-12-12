// Circuit breaker for the Gemini TEXT brain (generateContent). The Command Center uses Gemini Live, not this.
// On a 429 (quota) or 3 failures in a row, Gemini is paused for 5 minutes and Classic answers straight away,
// so the owner never waits for a timeout on every command. After the pause, the next command tries Gemini again.

export const BREAKER_PAUSE_MS = Number(process.env.GEMINI_BREAKER_PAUSE_MS) > 0 ? Number(process.env.GEMINI_BREAKER_PAUSE_MS) : 5 * 60_000;
export const BREAKER_MAX_FAILURES = 3;

export interface BreakerState {
  paused: boolean;
  until: number | null;
  reason: string | null;
  failures: number;
}

let failures = 0;
let pausedUntil = 0;
let reason: string | null = null;

export function breakerState(now = Date.now()): BreakerState {
  const paused = pausedUntil > now;
  return { paused, until: paused ? pausedUntil : null, reason: paused ? reason : null, failures };
}

/** true when Gemini may be called now (not paused). */
export function breakerAllows(now = Date.now()): boolean {
  if (pausedUntil && pausedUntil <= now) { pausedUntil = 0; reason = null; failures = 0; }
  return pausedUntil <= now;
}

export function breakerSuccess(): void {
  failures = 0;
}

/** code: the GeminiError code. Returns true when this failure opened the breaker. */
export function breakerFailure(code: string, now = Date.now()): boolean {
  if (code === 'GEMINI_NO_KEY') return false;
  failures += 1;
  if (code === 'GEMINI_RATE_LIMIT' || code === 'GEMINI_AUTH' || failures >= BREAKER_MAX_FAILURES) {
    pausedUntil = now + BREAKER_PAUSE_MS;
    reason = code === 'GEMINI_RATE_LIMIT' ? 'quota' : code === 'GEMINI_AUTH' ? 'key' : 'failures';
    return true;
  }
  return false;
}

export function breakerReset(): void {
  failures = 0; pausedUntil = 0; reason = null;
}
