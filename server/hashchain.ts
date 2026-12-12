import crypto from 'crypto';

export function canonicalJson(obj: unknown): string {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map(canonicalJson).join(',') + ']';
  }
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalJson((obj as Record<string, unknown>)[k])}`);
  return '{' + entries.join(',') + '}';
}

export function computeHash(
  prevHash: string,
  payload: unknown,
  audioSha256OrEmpty: string,
  createdAtIso: string
): string {
  const content = prevHash + canonicalJson(payload) + (audioSha256OrEmpty || '') + createdAtIso;
  return crypto.createHash('sha256').update(content).digest('hex');
}

export interface StoredEvent {
  id?: number;
  commitment_id: number;
  version: number;
  type: string;
  actor: string;
  payload_json: string;
  audio_id?: number | null;
  prev_hash: string;
  hash: string;
  created_at: string;
  audio_sha256?: string | null;
}

export function verifyChain(
  events: StoredEvent[],
  audioShaMap: Record<number, string> = {}
): { valid: boolean; brokenAtVersion?: number } {
  if (!events || events.length === 0) {
    return { valid: true };
  }

  // Events should be sorted by version asc
  const sorted = [...events].sort((a, b) => a.version - b.version);

  for (let i = 0; i < sorted.length; i++) {
    const ev = sorted[i];
    const expectedPrev = i === 0 ? 'GENESIS' : sorted[i - 1].hash;

    if (ev.prev_hash !== expectedPrev) {
      return { valid: false, brokenAtVersion: ev.version };
    }

    let payload: unknown;
    try {
      payload = JSON.parse(ev.payload_json);
    } catch {
      return { valid: false, brokenAtVersion: ev.version };
    }

    const audioSha = ev.audio_id ? (audioShaMap[ev.audio_id] || '') : (ev.audio_sha256 || '');
    const computed = computeHash(ev.prev_hash, payload, audioSha, ev.created_at);

    if (computed !== ev.hash) {
      return { valid: false, brokenAtVersion: ev.version };
    }
  }

  return { valid: true };
}
