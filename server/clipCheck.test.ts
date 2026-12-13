// server/clipCheck.test.ts — a saved clip matches its fingerprint; a changed, missing or moved file is told apart.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { checkClips, clipFile } from './clipCheck.js';

const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');
let dir = '';
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clipcheck-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe('clip check', () => {
  it('a clip whose bytes are unchanged matches; the chain link is reported', () => {
    const b = Buffer.from('customer said haan');
    const p = path.join(dir, `${sha(b)}.webm`); fs.writeFileSync(p, b);
    const r = checkClips([{ id: 7, actor: 'customer', path: p, sha256: sha(b) }], new Set([7]), dir);
    expect(r.clips_ok).toBe(true);
    expect(r.clips[0]).toMatchObject({ recording_id: 7, found: true, matches: true, in_chain: true });
  });
  it('a changed file does not match; a missing file is reported as not found', () => {
    const b = Buffer.from('original'); const s = sha(b);
    const p = path.join(dir, `${s}.webm`); fs.writeFileSync(p, Buffer.from('changed'));
    const r = checkClips([{ id: 1, actor: 'customer', path: p, sha256: s }, { id: 2, actor: 'owner', path: path.join(dir, 'gone.webm'), sha256: sha(Buffer.from('x')) }], new Set([1]), dir);
    expect(r.clips_ok).toBe(false);
    expect(r.clips[0]).toMatchObject({ found: true, matches: false });
    expect(r.clips[1]).toMatchObject({ found: false, matches: false, in_chain: false });
  });
  it('a data folder that moved: the clip is found by its fingerprint in the audio folder', () => {
    const b = Buffer.from('moved'); const s = sha(b);
    fs.writeFileSync(path.join(dir, `${s}.webm`), b);
    expect(clipFile({ path: 'D:/old/place/x.webm', sha256: s }, dir)).toBe(path.join(dir, `${s}.webm`));
    expect(checkClips([{ id: 3, actor: 'customer', path: 'D:/old/place/x.webm', sha256: s }], new Set(), dir).clips_ok).toBe(true);
  });
  it('an order with no clips is fine', () => {
    expect(checkClips([], new Set(), dir)).toEqual({ clips: [], clips_ok: true });
  });
});
