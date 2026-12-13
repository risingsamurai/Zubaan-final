// server/clipCheck.ts — every saved voice clip of an order is read again from disk: its bytes must still give the
// SHA-256 saved with it (the fingerprint the order's hash chain holds for the customer's answer). Read-only; the hash
// chain itself (server/hashchain.ts) is not changed: it checks the saved fingerprints, this checks the files.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface ClipRow { id: number; actor: string; path: string | null; sha256: string }
export interface ClipCheck { recording_id: number; actor: string; sha256: string; in_chain: boolean; found: boolean; matches: boolean }

/** The clip's file: its saved path, else the audio folder by fingerprint (a data folder that was moved). */
export function clipFile(row: Pick<ClipRow, 'path' | 'sha256'>, audioDir: string): string | null {
  if (row.path && fs.existsSync(row.path)) return row.path;
  for (const ext of ['.webm', '.wav', '.ogg']) {
    const p = path.join(audioDir, `${row.sha256}${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function checkClips(rows: ClipRow[], chainAudioIds: Set<number>, audioDir: string): { clips: ClipCheck[]; clips_ok: boolean } {
  const clips = rows.map((r): ClipCheck => {
    const file = clipFile(r, audioDir);
    const matches = !!file && crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') === r.sha256;
    return { recording_id: r.id, actor: r.actor, sha256: r.sha256, in_chain: chainAudioIds.has(r.id), found: !!file, matches };
  });
  return { clips, clips_ok: clips.every((c) => c.matches) };
}
