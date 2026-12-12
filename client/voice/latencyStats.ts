// Voice speed numbers measured in this browser tab, for p50/p90 on /voice-test.
// Only real events are recorded: an action finished, the first Command circle lit, "ruko" stopped the voice.
// Kept in sessionStorage so the numbers survive moving to /voice-test in the same tab. Nothing leaves the browser.

export type LatencyKind = 'action' | 'first-step' | 'stop' | 'screen-open' | 'first-audio';

export const LATENCY_LABELS: Record<LatencyKind, string> = {
  action: 'End of speech → action done',
  'first-step': 'Command: end of speech → first circle lit',
  stop: '"ruko" heard → voice stopped (barge-in)',
  'screen-open': 'Command: end of speech → screen rendered',
  'first-audio': 'Command: end of speech → her first audio',
};

const KEY = 'zubaan.latency.v1';
const MAX = 200;

function load(): Record<string, number[]> {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || '{}') || {};
  } catch {
    return {};
  }
}

export function recordLatency(kind: LatencyKind, ms: number): void {
  if (!Number.isFinite(ms) || ms < 0) return;
  try {
    const all = load();
    all[kind] = [...(all[kind] || []), Math.round(ms)].slice(-MAX);
    sessionStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* storage full or blocked: the numbers are optional */ }
}

/** Nearest-rank percentile over a copy of the samples. */
export function percentile(samples: number[], p: number): number | null {
  if (!samples.length) return null;
  const s = [...samples].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * s.length));
  return s[rank - 1];
}

export function latencySummary(): Array<{ kind: LatencyKind; label: string; n: number; p50: number | null; p90: number | null }> {
  const all = load();
  return (Object.keys(LATENCY_LABELS) as LatencyKind[]).map((kind) => {
    const xs = all[kind] || [];
    return { kind, label: LATENCY_LABELS[kind], n: xs.length, p50: percentile(xs, 50), p90: percentile(xs, 90) };
  });
}

export function clearLatency(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
}
