// shared/dates.test.ts
import { describe, it, expect } from 'vitest';
import { parseDates, extractDate, formatDate, addDays, getToday } from './dates';

// Use a fixed reference date for reproducible tests
const REF = new Date(2026, 10, 29); // Nov 29, 2026 (month is 0-indexed)
const REF_STR = '2026-11-29';

describe('parseDates', () => {
  it('parses "aaj"', () => {
    const dates = parseDates('aaj delivery hai', REF);
    expect(dates).toHaveLength(1);
    expect(dates[0].date).toBe(REF_STR);
  });

  it('parses "kal"', () => {
    const dates = parseDates('kal pay karna hai', REF);
    expect(dates).toHaveLength(1);
    expect(dates[0].date).toBe('2026-11-30');
  });

  it('parses "parso"', () => {
    const dates = parseDates('parso delivery hai', REF);
    expect(dates).toHaveLength(1);
    expect(dates[0].date).toBe('2026-12-01');
  });

  it('parses "4 din baad"', () => {
    const dates = parseDates('4 din baad', REF);
    expect(dates).toHaveLength(1);
    expect(dates[0].date).toBe('2026-12-03');
  });

  it('parses "4 दिन के बाद"', () => {
    const dates = parseDates('4 दिन के बाद', REF);
    expect(dates).toHaveLength(1);
    expect(dates[0].date).toBe('2026-12-03');
  });

  it('parses "next Friday"', () => {
    const dates = parseDates('next Friday', REF);
    expect(dates).toHaveLength(1);
    // Nov 29 2026 is a Sunday, so next Friday = Dec 4
    const d = new Date(dates[0].date);
    expect(d.getDay()).toBe(5); // Friday
  });

  it('parses "Friday tak"', () => {
    const dates = parseDates('Friday tak', REF);
    expect(dates).toHaveLength(1);
    const d = new Date(dates[0].date);
    expect(d.getDay()).toBe(5);
  });

  it('parses "agle hafte"', () => {
    const dates = parseDates('agle hafte', REF);
    expect(dates).toHaveLength(1);
    const d = new Date(dates[0].date);
    expect(d.getDay()).toBe(1); // Monday
  });

  it('parses "15 tareekh"', () => {
    const dates = parseDates('15 tareekh', REF);
    expect(dates).toHaveLength(1);
    // 15th has passed this month (Nov), so should be Dec 15
    expect(dates[0].date).toBe('2026-12-15');
  });

  it('parses "mahine ke end tak"', () => {
    const dates = parseDates('mahine ke end tak', REF);
    expect(dates).toHaveLength(1);
    expect(dates[0].date).toBe('2026-11-30');
  });

  it('detects payment context', () => {
    const dates = parseDates('kal pay karna hai', REF);
    expect(dates[0].type).toBe('payment');
  });

  it('detects delivery context', () => {
    const dates = parseDates('delivery kal hai', REF);
    expect(dates[0].type).toBe('delivery');
  });

  it('returns empty for no date', () => {
    expect(parseDates('sharma ji ka order', REF)).toHaveLength(0);
  });
});

describe('extractDate', () => {
  it('returns first date', () => {
    const d = extractDate('kal delivery hai', REF);
    expect(d).not.toBeNull();
    expect(d!.date).toBe('2026-11-30');
  });

  it('returns null for no date', () => {
    expect(extractDate('sharma ji', REF)).toBeNull();
  });
});

describe('formatDate', () => {
  it('formats correctly', () => {
    expect(formatDate(new Date(2026, 11, 15))).toBe('2026-12-15');
  });
});

describe('addDays', () => {
  it('adds days correctly', () => {
    const d = addDays(new Date(2026, 10, 29), 4);
    expect(formatDate(d)).toBe('2026-12-03');
  });
});
