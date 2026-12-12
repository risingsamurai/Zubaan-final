import { describe, it, expect } from 'vitest';
import { moneyPieces, piecesTotal, changeFor, changeLine, parseChangeWords, itemPictures, dayPicture, pictureBill, pictureBillSpeech, billLang } from './pictureBill.js';

describe('Picture Bill and money helpers', () => {
  it('fewest notes and coins, never a ₹2000 note', () => {
    expect(moneyPieces(1865)).toEqual([
      { value: 500, count: 3, coin: false }, { value: 200, count: 1, coin: false }, { value: 100, count: 1, coin: false },
      { value: 50, count: 1, coin: false }, { value: 10, count: 1, coin: false }, { value: 5, count: 1, coin: true },
    ]);
    for (const n of [0, 1, 7, 99, 2000, 4321]) expect(piecesTotal(moneyPieces(n))).toBe(n);
    expect(moneyPieces(4000).every((p) => p.value !== (2000 as any))).toBe(true);
  });
  it('change by code, and short payments say how much more', () => {
    const r = changeFor(365, 500);
    expect(r).toMatchObject({ ok: true, change: 135 });
    expect(changeLine(r, 'en')).toBe('Give back ₹135: 1 × ₹100 note, 1 × ₹20 note, 1 × ₹10 note, 1 × ₹5 coin.');
    expect(changeLine(r, 'hi')).toContain('₹135 wapas dijiye');
    expect(changeLine(changeFor(500, 300), 'en')).toBe('₹200 more is needed.');
    expect(changeLine(changeFor(500, 500), 'en')).toMatch(/No change/);
  });
  it('reads "500 diye, bill 365" either way round', () => {
    expect(parseChangeWords('customer ne 500 diye, bill 365')).toEqual({ price: 365, paid: 500 });
    expect(parseChangeWords('bill 365 hai aur 500 diye')).toEqual({ price: 365, paid: 500 });
    expect(parseChangeWords('365 500')).toEqual({ price: 365, paid: 500 });
    expect(parseChangeWords('365 ka bill, 500 diye, kitna wapas')).toEqual({ price: 365, paid: 500 });
    expect(parseChangeWords('bill 365, paid 500')).toEqual({ price: 365, paid: 500 });
    expect(parseChangeWords('paid 500 bill 365')).toEqual({ price: 365, paid: 500 });
    expect(parseChangeWords('500 diye 365 ka bill')).toEqual({ price: 365, paid: 500 });
    expect(parseChangeWords('bill 500 hai, 500 diye')).toEqual({ price: 500, paid: 500 });
    expect(parseChangeWords('1,250 ka saaman, 2000 diye')).toEqual({ price: 1250, paid: 2000 });
    expect(parseChangeWords('500')).toBeNull();
  });
  it('items and dates become pictures', () => {
    expect(itemPictures('2 blouse, 1 kurta alteration')).toEqual([{ picture: 'blouse', count: 2 }, { picture: 'kurta', count: 1 }]);
    expect(dayPicture('2026-12-15', '2026-12-12')).toMatchObject({ nights: 3, when: 'soon', day: 15, month: 12 });
    expect(dayPicture('2026-12-13', '2026-12-12')!.when).toBe('tomorrow');
    expect(dayPicture('2026-12-10', '2026-12-12')).toMatchObject({ nights: -2, when: 'past' });
    expect(dayPicture(null, '2026-12-12')).toBeNull();
  });
  it('the bill: balance by code, spoken in the customer\'s language', () => {
    const b = pictureBill({ shop: 'Meena Tailors', customer: 'Sharma ji', items: '2 blouse', total: 2000, paid: 500, due: '2026-12-13' }, '2026-12-12');
    expect(b).toMatchObject({ balance: 1500, settled: false });
    expect(piecesTotal(b.balancePieces)).toBe(1500);
    expect(pictureBillSpeech(b, 'en')).toBe('Meena Tailors. Total ₹2000. Paid ₹500. Still to pay ₹1500. Ready tomorrow.');
    expect(pictureBillSpeech(b, 'hi')).toContain('बाकी ₹1500');
    expect(pictureBillSpeech(b, 'kn')).toContain('ಬಾಕಿ ₹1500');
    expect(pictureBill({ total: 100, paid: 900 }, '2026-12-12')).toMatchObject({ paid: 100, balance: 0, settled: true });
    expect(billLang('kn-IN')).toBe('kn'); expect(billLang('ta')).toBe('hi');
  });
});
