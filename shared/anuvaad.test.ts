// shared/anuvaad.test.ts — numbers and dates survive translation, or a warning is raised.
import { describe, it, expect } from 'vitest';
import { checkTranslation, numbersIn, toAsciiDigits } from './anuvaad.js';

const REF = new Date('2026-12-10T06:00:00Z'); // Thursday 10 Dec 2026, IST

describe('Anuvaad preservation checks', () => {
  it('finds digit and word numbers in what was said', () => {
    expect(numbersIn('Sharma ji 2000 ka, 500 advance').sort()).toEqual([2000, 500].sort());
    expect(numbersIn('do hazaar ka order')).toContain(2000);
  });

  it('passes when every number is in the translation', () => {
    const c = checkTranslation('blouse 1200 ka, 300 advance', 'ಬ್ಲೌಸ್ 1200 ರೂಪಾಯಿ, 300 ಮುಂಗಡ', REF);
    expect(c.ok).toBe(true);
    expect(c.missingNumbers).toEqual([]);
  });

  it('warns when a number is dropped or changed', () => {
    const c = checkTranslation('blouse 1200 ka, 300 advance', 'Blouse for 1200, advance 200', REF);
    expect(c.ok).toBe(false);
    expect(c.missingNumbers).toEqual([300]);
  });

  it('accepts Kannada and Marathi digits as the same numbers', () => {
    expect(toAsciiDigits('೧೨೦೦ ಮತ್ತು १५००')).toBe('1200 ಮತ್ತು 1500');
    const c = checkTranslation('1200 aur 1500', 'ರೂ ೧೨೦೦ ಮತ್ತು ೧೫೦೦', REF);
    expect(c.ok).toBe(true);
  });

  it('spoken number words in the source must appear as numbers in the translation', () => {
    const c = checkTranslation('do hazaar ka order', 'an order of two thousand', REF);
    expect(c.numbers).toContain(2000);
    // "two thousand" is parsed by code too, so this passes
    expect(c.ok).toBe(true);
    const bad = checkTranslation('do hazaar ka order', 'an order', REF);
    expect(bad.missingNumbers).toEqual([2000]);
  });

  it('resolves relative dates by code in IST', () => {
    const c = checkTranslation('kal tak de dena', 'please give it by tomorrow', REF);
    expect(c.dates).toEqual(['2026-12-11']);
  });

  it('no numbers, no warning', () => {
    expect(checkTranslation('namaste', 'hello', REF).ok).toBe(true);
  });
});
