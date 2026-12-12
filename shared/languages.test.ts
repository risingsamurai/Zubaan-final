import { describe, it, expect } from 'vitest';
import {
  getAllLanguages,
  getLanguage,
  isRTL,
  INDIAN_LANGUAGES,
} from './languages.js';

describe('22 Indian Languages Registry', () => {
  it('registers all 22 official scheduled languages plus English', () => {
    const langs = getAllLanguages();
    expect(langs.length).toBe(23); // 22 scheduled + English (India)
  });

  it('contains all 22 Eighth Schedule language codes', () => {
    const expectedCodes = [
      'as', 'bn', 'brx', 'doi', 'gu', 'hi', 'kn', 'ks', 'kok',
      'mai', 'ml', 'mni', 'mr', 'ne', 'or', 'pa', 'sa', 'sat',
      'sd', 'ta', 'te', 'ur',
    ];
    for (const code of expectedCodes) {
      const l = getLanguage(code);
      expect(l).toBeDefined();
      expect(l?.code).toBe(code);
    }
  });

  it('correctly flags RTL languages (Urdu, Kashmiri, Sindhi in Perso-Arabic)', () => {
    expect(isRTL('ur')).toBe(true);
    expect(isRTL('ur-IN')).toBe(true);
    expect(isRTL('ks')).toBe(true);
    expect(isRTL('sd')).toBe(true);
    expect(isRTL('hi')).toBe(false);
    expect(isRTL('kn')).toBe(false);
    expect(isRTL('en')).toBe(false);
  });

  it('resolves languages by code, locale, native name and English name', () => {
    expect(getLanguage('hi')?.name).toBe('Hindi');
    expect(getLanguage('hi-IN')?.name).toBe('Hindi');
    expect(getLanguage('हिन्दी')?.code).toBe('hi');
    expect(getLanguage('kannada')?.code).toBe('kn');
    expect(getLanguage('বাংলা')?.code).toBe('bn');
    expect(getLanguage('தமிழ்')?.code).toBe('ta');
  });

  it('reports honest capability flags without unverified assumptions', () => {
    const hi = getLanguage('hi');
    expect(hi?.capabilities.verified).toBe(true);
    expect(hi?.capabilities.numberWords).toBe(true);

    const as = getLanguage('as');
    expect(as?.capabilities.verified).toBe(false);
    expect(as?.capabilities.numberWords).toBe(false);
  });
});
