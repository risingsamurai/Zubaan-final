import { describe, it, expect } from 'vitest';
import { priceWork, workFormula, wageBalance, weekOf, workDay, entryAmount, parseWorkItems, rateFor, workerLang, workerReadback, workerPageText, wageMoney, type Rate } from './workerWages.js';

const rates: Rate[] = [
  { id: 1, task: 'blouse stitching', rate: 150, worker_id: null },
  { id: 2, task: 'alteration', rate: 50, worker_id: null },
  { id: 3, task: 'blouse', rate: 160, worker_id: 7 },
];
describe('worker wages (all by code)', () => {
  it('6 blouses and 2 alterations = ₹1,000', () => {
    const items = parseWorkItems('6 blouses and 2 alterations');
    expect(items).toEqual([{ task: 'blouses', quantity: 6 }, { task: 'alterations', quantity: 2 }]);
    const p = priceWork(items, rates, null);
    expect(p.total).toBe(1000);
    expect(workFormula(p.lines)).toBe('6 × ₹150 + 2 × ₹50 = ₹1,000');
  });
  it('per-worker override wins', () => {
    expect(priceWork([{ task: 'blouses', quantity: 6 }], rates, 7).total).toBe(960);
    expect(rateFor(rates, 'blouse', 9)?.rate).toBe(150);
  });
  it('unknown task → missing (ask the rate)', () => {
    expect(priceWork([{ task: 'kurta', quantity: 2 }], rates, null).missing).toEqual(['kurta']);
  });
  it('Hindi words and number words', () => {
    expect(parseWorkItems('6 blouse aur 2 alteration')).toEqual([{ task: 'blouse', quantity: 6 }, { task: 'alteration', quantity: 2 }]);
    expect(parseWorkItems('did five blouses').map((x) => x.quantity)).toEqual([5]);
    // "ne" (Hindi: who did it) is not part of the task
    expect(parseWorkItems('ne aaj 6 blouse aur 2 alteration kiye')).toEqual([{ task: 'blouse', quantity: 6 }, { task: 'alteration', quantity: 2 }]);
  });
  it('balance: work − advances − payments; paise safe', () => {
    expect(wageBalance({ work: [{ amount: 1000, quantity: 8 }, { amount: 0.3, quantity: 3 }], advances: [{ amount: 500 }], payments: [{ amount: 200 }] })).toEqual({ work: 1000.3, pieces: 11, advances: 500, paid: 200, owed: 300.3 });
    expect(entryAmount(3, 0.1)).toBe(0.3);
  });
  it('week is Monday–Sunday; relative days by code', () => {
    expect(weekOf('2026-12-12')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(weekOf('2026-12-07').from).toBe('2026-12-07');
    const now = Date.parse('2026-12-12T06:00:00Z');
    expect(workDay('today', now)).toBe('2026-12-12');
    expect(workDay('yesterday', now)).toBe('2026-12-11');
    expect(workDay('kal', now)).toBe('2026-12-11');
  });
  it('languages, read-backs and the worker page text', () => {
    expect(workerLang('speaks Bengali')).toBe('bn');
    expect(workerLang('')).toBe('hi');
    const rb = workerReadback('worker.work', { worker_name: 'Ramesh', date: '2026-12-12', lines: priceWork(parseWorkItems('6 blouses and 2 alterations'), rates, null).lines });
    expect(rb.readback_en).toMatch(/= ₹1,000\. Save it\?$/);
    expect(rb.readback_hi).toMatch(/Save karoon\?$/);
    expect(workerPageText('bn', 'correct')).toBe('ঠিক আছে');
    expect(workerPageText('bn', 'badge')).toMatch(/unreviewed translation/);
    expect(workerPageText('hi', 'badge')).toBe('');
    expect(wageMoney(-1500)).toBe('-₹1,500');
    const all = Object.values(rb).join(' ');
    expect(all).not.toMatch(/\b(proof|guaranteed|will|verified)\b/i);
  });
});
