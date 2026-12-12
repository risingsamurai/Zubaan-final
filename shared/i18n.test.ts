// shared/i18n.test.ts
import { describe, it, expect } from 'vitest';
import { t, tKey, strings } from './i18n';
import type { Language } from './types';

describe('i18n', () => {
  it('returns Hindi strings', () => {
    const s = t('hi-IN');
    expect(s.confirmPrompt).toBe('Sahi hai?');
    expect(s.listening).toBe('सुन रहे हैं');
  });

  it('returns English strings', () => {
    const s = t('en-IN');
    expect(s.confirmPrompt).toBe('Is this correct?');
    expect(s.listening).toBe('Listening');
  });

  it('returns Kannada strings', () => {
    const s = t('kn-IN');
    expect(s.confirmPrompt).toBe('ಸರಿ ಇದೆಯೇ?');
  });

  it('returns Marathi strings', () => {
    const s = t('mr-IN');
    expect(s.confirmPrompt).toBe('बरोबर आहे का?');
  });

  it('tKey replaces variables', () => {
    const result = tKey('hi-IN', 'whichCustomer', { name: 'Sharma' });
    expect(result).toBe('Kaun Sharma?');
  });

  it('tKey works without variables', () => {
    const result = tKey('en-IN', 'confirmPrompt');
    expect(result).toBe('Is this correct?');
  });

  it('all languages have all keys', () => {
    const langs: Language[] = ['hi-IN', 'en-IN', 'kn-IN', 'mr-IN'];
    const hiKeys = Object.keys(strings['hi-IN']);
    for (const lang of langs) {
      for (const key of hiKeys) {
        expect(strings[lang]).toHaveProperty(key);
      }
    }
  });

  it('no empty string values in hi-IN', () => {
    for (const [key, value] of Object.entries(strings['hi-IN'])) {
      expect(value, `hi-IN.${key} should not be empty`).not.toBe('');
    }
  });

  it('no empty string values in en-IN', () => {
    for (const [key, value] of Object.entries(strings['en-IN'])) {
      expect(value, `en-IN.${key} should not be empty`).not.toBe('');
    }
  });
});
