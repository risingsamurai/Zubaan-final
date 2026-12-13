// The big caption overlay is Deaf Mode only: Deaf Mode turns on only when the owner names it.
import { describe, it, expect } from 'vitest';
import { parseAccessCommand, asksDeafOn } from './access';

describe('Deaf Mode words (big captions only by name)', () => {
  it('turns Deaf Mode on by name', () => {
    for (const t of ['deaf mode on', 'deaf mode chalu karo', 'डेफ मोड चालू करो', 'caption mode on karo', 'big captions mode on', 'bahra mode chalu karo']) expect(asksDeafOn(t), t).toBe(true);
  });
  it('a bare "caption" / "behra" in other speech does nothing', () => {
    for (const t of ['caption on karo', 'photo ka caption open karo', 'behra customer aaya hai, order karo', 'bade akshar mein likh do', 'subtitle on', 'कैप्शन दिखाओ']) {
      expect(asksDeafOn(t), t).toBe(false);
      expect(parseAccessCommand(t)?.mode === 'deaf', t).toBe(false);
    }
  });
  it('turning off still works', () => {
    expect(parseAccessCommand('deaf mode band karo')).toEqual({ mode: 'deaf', on: false });
    expect(asksDeafOn('deaf mode band karo')).toBe(false);
  });
});
