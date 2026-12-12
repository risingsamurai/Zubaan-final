import { describe, it, expect } from 'vitest';
import { allVoiceAckTemplates, voiceAck } from './i18n.js';

describe('Voice acknowledgment templates', () => {
  const all = allVoiceAckTemplates();

  it('every template is 5 words or fewer once filled', () => {
    for (const { lang, key, text } of all) {
      const filled = text.replace('{name}', 'Promise Ledger').replace('{n}', '3');
      // "Promise Ledger" counts as the one name slot
      const words = filled.replace('Promise Ledger', 'X').split(/\s+/).filter(Boolean);
      expect(words.length, `${lang}.${key}: "${filled}"`).toBeLessThanOrEqual(5);
    }
  });

  it('never uses banned words', () => {
    for (const { lang, key, text } of all) {
      expect(text, `${lang}.${key}`).not.toMatch(/\b(proof|legally binding|guaranteed|will|verified)\b/i);
    }
  });

  it('every language has every key', () => {
    const keys = new Set(all.filter((a) => a.lang === 'hi').map((a) => a.key));
    for (const lang of ['en', 'kn', 'mr'] as const) {
      const langKeys = new Set(all.filter((a) => a.lang === lang).map((a) => a.key));
      expect([...keys].filter((k) => !langKeys.has(k))).toEqual([]);
    }
  });

  it('fills names and numbers and falls back to Hindi', () => {
    expect(voiceAck('hi-IN', 'open', { name: 'Promise Ledger' })).toBe('Promise Ledger khol raha hoon');
    expect(voiceAck('en-IN', 'back')).toBe('Going back');
    expect(voiceAck('en-IN', 'toCollect', { n: 12000 })).toBe('12,000 rupees to collect');
    expect(voiceAck(undefined, 'back')).toBe('Peeche ja raha hoon');
  });
});
