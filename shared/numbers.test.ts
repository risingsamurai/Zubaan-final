// shared/numbers.test.ts
import { describe, it, expect } from 'vitest';
import { parseNumbers, extractNumber, numberToHindiWords, parseDigitToken } from './numbers';

describe('parseDigitToken', () => {
  it('parses plain digits', () => {
    expect(parseDigitToken('2000')).toBe(2000);
    expect(parseDigitToken('500')).toBe(500);
  });

  it('parses with ₹ prefix', () => {
    expect(parseDigitToken('₹2000')).toBe(2000);
  });

  it('parses with commas', () => {
    expect(parseDigitToken('2,000')).toBe(2000);
    expect(parseDigitToken('1,00,000')).toBe(100000);
  });

  it('parses k suffix', () => {
    expect(parseDigitToken('2k')).toBe(2000);
    expect(parseDigitToken('5K')).toBe(5000);
    expect(parseDigitToken('1.5k')).toBe(1500);
  });

  it('returns null for non-numbers', () => {
    expect(parseDigitToken('abc')).toBeNull();
    expect(parseDigitToken('')).toBeNull();
  });
});

describe('parseNumbers', () => {
  // ── Digit forms ──
  it('parses plain digits', () => {
    const nums = parseNumbers('2000');
    expect(nums).toHaveLength(1);
    expect(nums[0].value).toBe(2000);
  });

  it('parses ₹ prefixed', () => {
    expect(parseNumbers('₹2000')[0].value).toBe(2000);
  });

  it('parses comma-separated', () => {
    expect(parseNumbers('2,000')[0].value).toBe(2000);
  });

  it('parses k suffix', () => {
    expect(parseNumbers('2k')[0].value).toBe(2000);
  });

  // ── Hindi word forms ──
  it('parses "do hazaar"', () => {
    expect(parseNumbers('do hazaar')[0].value).toBe(2000);
  });

  it('parses "do hazaar paanch sau"', () => {
    expect(parseNumbers('do hazaar paanch sau')[0].value).toBe(2500);
  });

  it('parses "paanch sau"', () => {
    expect(parseNumbers('paanch sau')[0].value).toBe(500);
  });

  it('parses "ek hazaar"', () => {
    expect(parseNumbers('ek hazaar')[0].value).toBe(1000);
  });

  it('parses "ek lakh"', () => {
    expect(parseNumbers('ek lakh')[0].value).toBe(100000);
  });

  // ── Special forms ──
  it('parses "dedh hazaar" = 1500', () => {
    expect(parseNumbers('dedh hazaar')[0].value).toBe(1500);
  });

  it('parses "dhai hazaar" = 2500', () => {
    expect(parseNumbers('dhai hazaar')[0].value).toBe(2500);
  });

  it('parses "sava do sau" = 225', () => {
    expect(parseNumbers('sava do sau')[0].value).toBe(225);
  });

  it('parses "paune teen sau" = 275', () => {
    expect(parseNumbers('paune teen sau')[0].value).toBe(275);
  });

  // ── Devanagari ──
  it('parses "दो हज़ार पाँच सौ"', () => {
    const nums = parseNumbers('दो हज़ार पाँच सौ');
    expect(nums).toHaveLength(1);
    expect(nums[0].value).toBe(2500);
  });

  it('parses "एक लाख"', () => {
    expect(parseNumbers('एक लाख')[0].value).toBe(100000);
  });

  // ── Multiple numbers ──
  it('parses two numbers from "2000 ka 1000 advance"', () => {
    const nums = parseNumbers('2000 ka 1000 advance');
    expect(nums).toHaveLength(2);
    expect(nums[0].value).toBe(2000);
    expect(nums[1].value).toBe(1000);
  });

  it('parses two numbers from "do hazaar ka ek hazaar advance"', () => {
    const nums = parseNumbers('do hazaar ka ek hazaar advance');
    expect(nums).toHaveLength(2);
    expect(nums[0].value).toBe(2000);
    expect(nums[1].value).toBe(1000);
  });

  // ── Edge cases ──
  it('returns empty for no numbers', () => {
    expect(parseNumbers('sharma ji ka order')).toHaveLength(0);
  });

  it('handles mixed digit and word', () => {
    const nums = parseNumbers('500 aur do hazaar');
    expect(nums.length).toBeGreaterThanOrEqual(2);
    expect(nums[0].value).toBe(500);
    expect(nums[1].value).toBe(2000);
  });
});

describe('numberToHindiWords', () => {
  it('converts 2500', () => {
    const result = numberToHindiWords(2500);
    expect(result).toContain('दो');
    expect(result).toContain('हज़ार');
    expect(result).toContain('पाँच');
    expect(result).toContain('सौ');
    expect(result).toContain('रुपये');
  });

  it('converts 1000', () => {
    const result = numberToHindiWords(1000);
    expect(result).toContain('एक');
    expect(result).toContain('हज़ार');
  });

  it('converts 0', () => {
    expect(numberToHindiWords(0)).toBe('शून्य रुपये');
  });
});
