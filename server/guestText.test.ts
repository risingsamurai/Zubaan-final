// Customer link text (Part 10): one "ji", one script per line, amounts and dates from code.
import { describe, it, expect } from 'vitest';
import { buildGuestSummary } from './slipMessages.js';

const order = (customer_name: string, item: string) => ({ customer_name, item, total_amount: 2000, advance_paid: 500, balance: 1500, delivery_date: '2026-12-14' }) as any;
const DEVA = /[ऀ-ॿ]/;
const LATIN = /[A-Za-z]/;

describe('customer link summary', () => {
  it('a Latin name on the Hindi page: Roman Hindi, one "ji", digits and the date by code', () => {
    const t = buildGuestSummary(order('Verma ji', 'Kurta'), 'hi');
    expect(t).toBe('Verma ji, Kurta, kul ₹2,000, advance ₹500, baaki ₹1,500, delivery 14 December 2026. Kya yeh sahi hai?');
    expect(DEVA.test(t)).toBe(false);
  });
  it('a Devanagari name: Devanagari only, one जी', () => {
    const t = buildGuestSummary(order('वर्मा जी', 'कुर्ता'), 'hi');
    expect(t.match(/जी/g)?.length).toBe(1);
    expect(LATIN.test(t)).toBe(false);
  });
  it('a name without ji gets exactly one', () => {
    expect(buildGuestSummary(order('Verma', 'Kurta'), 'hi').startsWith('Verma ji,')).toBe(true);
  });
  it('English page: English only, no ji added, no banned words', () => {
    const t = buildGuestSummary(order('Verma ji', 'Kurta'), 'en');
    expect(t.match(/\bji\b/g)?.length).toBe(1);
    expect(DEVA.test(t)).toBe(false);
    expect(/\b(will|proof|guaranteed)\b/i.test(t)).toBe(false);
  });
});
