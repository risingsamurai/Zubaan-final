import { describe, it, expect } from 'vitest';
import { linkCardText, linkBaseKind, linkBaseNote } from './linkCard.js';

describe('customer link card (owner side)', () => {
  it('follows the app language: English, or Hindi in Devanagari (never Roman Hindi)', () => {
    expect(linkCardText('notSent', 'en-IN')).toBe('Not sent to the customer yet');
    expect(linkCardText('notSent', 'hi-IN')).toMatch(/^[ऀ-ॿ\s]+$/);
    for (const k of ['ready', 'sent', 'notSent', 'copy', 'scan', 'waiting', 'lanNote', 'localNote'] as const) {
      expect(linkCardText(k, 'hi')).toMatch(/[ऀ-ॿ]/);
      expect(linkCardText(k, 'en')).not.toMatch(/[ऀ-ॿ]/);
    }
  });
  it('says where a phone can open the link', () => {
    expect(linkBaseKind('https://abc.trycloudflare.com/c/x')).toBe('share');
    expect(linkBaseKind('http://192.168.1.5:4000/c/x')).toBe('lan');
    expect(linkBaseKind('http://localhost:4000/c/x')).toBe('local');
    expect(linkBaseNote('http://192.168.1.5:4000/c/x', 'en')).toMatch(/same Wi-Fi or hotspot/);
    expect(linkBaseNote('http://localhost:4000/c/x', 'en')).toMatch(/npm run share/);
  });
});
