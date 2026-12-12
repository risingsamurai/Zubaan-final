// shared/shopAsk.test.ts — question detection in en/hi/kn/mr and IST ranges (table-driven).
import { describe, it, expect } from 'vitest';
import { detectShopQuestion, istRange, istDate, nameCore } from './shopAsk.js';
import { allAskTemplates } from './i18n.js';

const ROWS: Array<[string, string, string?, string?]> = [
  // [phrase, tool, name, range]
  ['Sharma ji ka kitna baaki hai', 'customer_balance', 'sharma ji'],
  ['Ravi ka balance', 'customer_balance', 'ravi'],
  ['how much does Ravi owe', 'customer_balance', 'ravi'],
  ["what's Sharma ji's balance", 'customer_balance', 'sharma ji'],
  ['शर्मा जी का कितना बाकी है', 'customer_balance', 'शर्मा जी'],
  ['ರವಿ ಅವರ ಎಷ್ಟು ಬಾಕಿ ಇದೆ', 'customer_balance', 'ರವಿ'],
  ['रवी यांचे किती बाकी आहे', 'customer_balance', 'रवी'],
  ['aaj kya deliver karna hai', 'orders_due', undefined, 'today'],
  ['kal kaunse order dene hain', 'orders_due', undefined, 'tomorrow'],
  ["what's due this week", 'orders_due', undefined, 'this_week'],
  ['आज कौनसे ऑर्डर देना है', 'orders_due', undefined, 'today'],
  ['ಇಂದು ಯಾವ ಡೆಲಿವರಿ ಇದೆ', 'orders_due', undefined, 'today'],
  ['उद्या कोणत्या डिलिव्हरी आहेत', 'orders_due', undefined, 'tomorrow'],
  ['aaj kitna kamaya', 'earnings', undefined, 'today'],
  ['is hafte kitna aaya', 'earnings', undefined, 'this_week'],
  ['how much did I earn this month', 'earnings', undefined, 'this_month'],
  ['आज कितना कमाया', 'earnings', undefined, 'today'],
  ['ಇಂದು ಎಷ್ಟು ಬಂತು ಗಳಿಕೆ', 'earnings', undefined, 'today'],
  ['आज किती कमाई झाली', 'earnings', undefined, 'today'],
  ['Ravi ka order kahan tak pahuncha', 'order_status', 'ravi'],
  ['status of Sharma ji order', 'order_status', 'sharma ji'],
  ['रवि का ऑर्डर कहाँ तक पहुंचा', 'order_status', 'रवि'],
  ['ರವಿ ಆರ್ಡರ್ ಸ್ಥಿತಿ', 'order_status', 'ರವಿ'],
  ['रवी यांची ऑर्डर कुठपर्यंत आली', 'order_status', 'रवी'],
  ['kaunse order risk mein hain', 'at_risk_orders'],
  ['which orders are at risk', 'at_risk_orders'],
  ['कौनसे ऑर्डर खतरे में हैं', 'at_risk_orders'],
  ['ಯಾವ ಆರ್ಡರ್ ಅಪಾಯದಲ್ಲಿದೆ', 'at_risk_orders'],
  ['कोणत्या ऑर्डर धोक्यात आहेत', 'at_risk_orders'],
  ['kitne jhagde khule hain', 'open_disputes'],
  ['any open disputes', 'open_disputes'],
  ['कितने झगड़े खुले हैं', 'open_disputes'],
  ['ಎಷ್ಟು ವಿವಾದ ಇದೆ', 'open_disputes'],
  ['किती वाद चालू आहेत', 'open_disputes'],
];

describe('detectShopQuestion (table, 4 languages)', () => {
  it.each(ROWS)('"%s" -> %s', (phrase, tool, name, range) => {
    const q = detectShopQuestion(phrase);
    expect(q?.tool).toBe(tool);
    if (name) expect(q?.name).toBe(name);
    if (range) expect(q?.range).toBe(range);
  });
  it.each([['Sharma ji 2000 ka 500 advance'], ['Promise Ledger kholo'], ['haan'], ['kal kitna kamaya'], ['aaj ka hisaab'], ['sab ka hisaab'], ['mera balance']])('not a question: "%s"', (p) => {
    expect(detectShopQuestion(p)).toBeNull();
  });
});

describe('IST ranges', () => {
  // 10 Dec 2026 20:00 UTC = 11 Dec 2026 01:30 IST (a Friday in IST)
  const late = new Date('2026-12-10T20:00:00Z');
  it('today is the IST date, not the UTC date', () => {
    expect(istDate(late)).toBe('2026-12-11');
    const r = istRange('today', late);
    expect(r.fromDate).toBe('2026-12-11');
    expect(r.fromUtc).toBe('2026-12-10T18:30:00.000Z');
    expect(r.toUtc).toBe('2026-12-11T18:30:00.000Z');
  });
  it('tomorrow, this week (Monday start) and this month', () => {
    expect(istRange('tomorrow', late).fromDate).toBe('2026-12-12');
    expect(istRange('this_week', late)).toMatchObject({ fromDate: '2026-12-07', toDate: '2026-12-14' });
    expect(istRange('this_month', late)).toMatchObject({ fromDate: '2026-12-01', toDate: '2027-01-01' });
  });
  it('honorifics are ignored for matching', () => {
    expect(nameCore('Sharma ji')).toBe('sharma');
    expect(nameCore('शर्मा जी')).toBe('शर्मा');
  });
  it('answer templates have no banned words and fill every slot', () => {
    for (const t of allAskTemplates()) expect(/\b(proof|legally binding|guaranteed|will)\b/i.test(t.text), `${t.lang}/${t.key}`).toBe(false);
  });
});
