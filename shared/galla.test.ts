import { describe, it, expect } from 'vitest';
import { parseCashCount, applyCountOps, countsTotal, emptyCounts, detectGallaCommand, type CountOp } from './denominations';
import { expectedCash, explainGap, type Receipt, type CashEntry } from './reconcile';
import { gallaText, allGallaTemplates, explanationLine, rupeesText } from './gallaText';

const add = (denom: number, count: number): CountOp => ({ op: 'add', denom: denom as any, count });

describe('parseCashCount — spoken counts (60+ phrases, 4 languages)', () => {
  const ok: Array<[string, CountOp[]]> = [
    // Hindi / Hinglish
    ['500 ke 5', [add(500, 5)]],
    ['500 ke paanch', [add(500, 5)]],
    ['paanch sau ke das', [add(500, 10)]],
    ['paanch so ke do', [add(500, 2)]],
    ['pansau ke 4', [add(500, 4)]],
    ['do sau ke saat', [add(200, 7)]],
    ['sau ke bees', [add(100, 20)]],
    ['ek sau ke paanch', [add(100, 5)]],
    ['100 ke 12', [add(100, 12)]],
    ['pachaas ke chaar', [add(50, 4)]],
    ['50 ke 4 note', [add(50, 4)]],
    ['bees ke chhe', [add(20, 6)]],
    ['das ke nau', [add(10, 9)]],
    ['do hazaar ke teen', [add(2000, 3)]],
    ['2000 ke 1', [add(2000, 1)]],
    ['500 wale 6', [add(500, 6)]],
    ['500 wale 6 note', [add(500, 6)]],
    ['5 note 500 ke', [add(500, 5)]],
    ['paanch 500', [add(500, 5)]],
    ['char sau ke', null as any], // placeholder replaced below
    ['500 ke 5, 100 ke 12', [add(500, 5), add(100, 12)]],
    ['500 ke 5 aur 200 ke 3', [add(500, 5), add(200, 3)]],
    ['200 ke 3; 50 ke 8; 10 ke 15', [add(200, 3), add(50, 8), add(10, 15)]],
    ['₹500 ke 4', [add(500, 4)]],
    ['500 rupaye ke 3', [add(500, 3)]],
    ['100 ke 20', [add(100, 20)]],
    ['20 ke 100', [add(20, 100)]],
    ['10 ke 50', [add(10, 50)]],
    ['पांच सौ के दस', [add(500, 10)]],
    ['सौ के बीस', [add(100, 20)]],
    ['500 के 7', [add(500, 7)]],
    ['200 वाले 4', [add(200, 4)]],
    // English
    ['five hundred times six', [add(500, 6)]],
    ['500 x 6', [add(500, 6)]],
    ['500x6', [add(500, 6)]],
    ['6 x 500', [add(500, 6)]],
    ['five 500s', [add(500, 5)]],
    ['500s 4', [add(500, 4)]],
    ['three notes of 200', [add(200, 3)]],
    ['100 times 11', [add(100, 11)]],
    // Kannada
    ['500 ರ 5', [add(500, 5)]],
    ['ಐನೂರು ರ ಐದು', [add(500, 5)]],
    ['ಇನ್ನೂರು ರೂಪಾಯಿ ಹತ್ತು ನೋಟು', [add(200, 10)]],
    ['ನೂರರ ಎಂಟು', [add(100, 8)]],
    ['ಐವತ್ತು ರ ನಾಲ್ಕು', [add(50, 4)]],
    ['ಎರಡು ಸಾವಿರ ರ ಮೂರು', [add(2000, 3)]],
    ['100 ರ 9 ಮತ್ತು 50 ರ 2', [add(100, 9), add(50, 2)]],
    // Marathi
    ['पाचशे च्या पाच नोटा', [add(500, 5)]],
    ['दोनशे च्या दहा', [add(200, 10)]],
    ['शंभर च्या बारा', [add(100, 12)]],
    ['पन्नास च्या चार', [add(50, 4)]],
    ['वीस च्या सहा', [add(20, 6)]],
    ['दहा च्या नऊ', [add(10, 9)]],
    ['दोन हजार च्या तीन', [add(2000, 3)]],
    ['500 chya 5', [add(500, 5)]],
    ['500 च्या 3 आणि 100 च्या 4', [add(500, 3), add(100, 4)]],
    // chillar
    ['chillar 85', [{ op: 'chillar', mode: 'add', amount: 85 }]],
    ['85 ka chillar', [{ op: 'chillar', mode: 'add', amount: 85 }]],
    ['tees rupaye chillar', [{ op: 'chillar', mode: 'add', amount: 30 }]],
    ['coins 60', [{ op: 'chillar', mode: 'add', amount: 60 }]],
    ['sikke 40', [{ op: 'chillar', mode: 'add', amount: 40 }]],
    ['ಚಿಲ್ಲರೆ 45', [{ op: 'chillar', mode: 'add', amount: 45 }]],
    ['सुट्टे 70', [{ op: 'chillar', mode: 'add', amount: 70 }]],
    ['chillar pachaasi', [{ op: 'chillar', mode: 'add', amount: 85 }]],
    // corrections
    ['nahi, 500 ke paanch', [{ op: 'set', denom: 500, count: 5 }]],
    ['nahi 100 ke 10', [{ op: 'set', denom: 100, count: 10 }]],
    ['galat, 200 ke 2', [{ op: 'set', denom: 200, count: 2 }]],
    ['no, 50 x 3', [{ op: 'set', denom: 50, count: 3 }]],
    ['नाही, 500 च्या 4', [{ op: 'set', denom: 500, count: 4 }]],
    ['ಇಲ್ಲ, 500 ರ 4', [{ op: 'set', denom: 500, count: 4 }]],
    ['nahi chillar 90', [{ op: 'chillar', mode: 'set', amount: 90 }]],
    ['500 wale hatao', [{ op: 'remove', denom: 500 }]],
    ['500 hatao', [{ op: 'remove', denom: 500 }]],
    ['remove 200', [{ op: 'remove', denom: 200 }]],
    ['chillar hatao', [{ op: 'remove', denom: 'chillar' }]],
    ['500 ತೆಗೆ', [{ op: 'remove', denom: 500 }]],
    ['500 काढा', [{ op: 'remove', denom: 500 }]],
    ['phir se 100', [{ op: 'recount', denom: 100 }]],
    ['100 phir se', [{ op: 'recount', denom: 100 }]],
    ['100 dobara', [{ op: 'recount', denom: 100 }]],
    ['recount 50', [{ op: 'recount', denom: 50 }]],
    ['ಮತ್ತೆ 100', [{ op: 'recount', denom: 100 }]],
    ['पुन्हा 100', [{ op: 'recount', denom: 100 }]],
    ['phir se shuru', [{ op: 'reset' }]],
    ['start again', [{ op: 'reset' }]],
  ].filter(([, v]) => v !== null) as Array<[string, CountOp[]]>;
  for (const [t, ops] of ok) it(t, () => expect(parseCashCount(t)).toEqual({ ok: true, ops }));

  const bad: Array<[string, string]> = [
    ['500 ke 3.5', 'fraction'],
    ['500 ke saadhe teen', 'fraction'],
    ['100 ke dedh', 'fraction'],
    ['300 ke 2', 'not_a_note'],
    ['1000 ke 4', 'not_a_note'],
    ['25 ke 3', 'not_a_note'],
    ['500', 'need_count'],
    ['500 ke', 'need_count'],
    ['20 100', 'unclear'],
    ['500 ke 5000', 'too_many'],
    ['chillar 50000', 'too_many'],
    ['7', 'unclear'],
  ];
  for (const [t, error] of bad) it(`refuses "${t}" (${error})`, () => expect(parseCashCount(t)).toMatchObject({ ok: false, error }));
});

describe('counts arithmetic', () => {
  it('adds batches, sets on correction, removes, recounts', () => {
    let c = emptyCounts();
    const step = (t: string) => { const r = parseCashCount(t); if (!r.ok) throw new Error(t); c = applyCountOps(c, r.ops); return countsTotal(c); };
    expect(step('500 ke 10')).toBe(5000);
    expect(step('500 ke 4')).toBe(7000);
    expect(step('nahi, 500 ke paanch')).toBe(2500);
    expect(step('100 ke 12, chillar 85')).toBe(3785);
    expect(step('phir se 100')).toBe(2585);
    expect(step('100 ke 3')).toBe(2885);
    expect(step('chillar hatao')).toBe(2800);
    expect(step('500 wale hatao')).toBe(300);
    expect(step('phir se shuru')).toBe(0);
  });
});

describe('detectGallaCommand', () => {
  const cases: Array<[string, unknown]> = [
    ['galla gino', { kind: 'start' }], ['galla milao', { kind: 'start' }], ['count the cash', { kind: 'start' }], ['ಗಲ್ಲಾ ಎಣಿಸು', { kind: 'start' }],
    ['गल्ला मोजा', { kind: 'start' }], ['गल्ला गिनो', { kind: 'start' }], ['cash count', { kind: 'start' }],
    ['ho gaya', { kind: 'done' }], ['bas', { kind: 'done' }], ['done', { kind: 'done' }], ['ಆಯ್ತು', { kind: 'done' }], ['झाले', { kind: 'done' }],
    ['expected dikhao', { kind: 'show_expected' }], ['kitna hona chahiye', { kind: 'show_expected' }],
    ['aise hi band karo', { kind: 'close_as_is' }], ['close as is', { kind: 'close_as_is' }], ['असेच बंद करा', { kind: 'close_as_is' }],
    ['ginti cancel', { kind: 'cancel' }],
    ['chai 50 kharcha', { kind: 'expense', amount: 50, note: 'chai' }],
    ['50 ka kharcha auto', { kind: 'expense', amount: 50, note: 'auto' }],
    ['spent 120 on tea', { kind: 'expense', amount: 120, note: 'tea' }],
    ['ಟೀ 40 ಖರ್ಚು', { kind: 'expense', amount: 40, note: 'ಟೀ' }],
    ['maine 2000 nikale', { kind: 'withdrawal', amount: 2000, note: '' }],
    ['2000 nikale ghar ke liye', { kind: 'withdrawal', amount: 2000, note: 'ghar liye' }],
    ['subah galle mein 1000 the', { kind: 'opening', amount: 1000 }],
    ['opening float 1500', { kind: 'opening', amount: 1500 }],
    ['pehla theek karo', { kind: 'fix', index: 0 }], ['doosra wala theek karo', { kind: 'fix', index: 1 }], ['fix the first one', { kind: 'fix', index: 0 }],
    ['500 ke 5', null], ['Ravi ne 500 diye', null], ['kapda theek karo', null],
  ];
  for (const [t, want] of cases) it(`"${t}"`, () => expect(detectGallaCommand(t)).toEqual(want));
});

describe('reconcile — expected and explanations', () => {
  const at = (m: number) => new Date(Date.UTC(2026, 11, 10, 5, m)).toISOString();
  const R = (event_id: number, customer: string, amount: number, mode: Receipt['mode'], m = 0, commitment_id = event_id): Receipt => ({ event_id, commitment_id, customer, amount, mode, at: at(m) });
  const entries: CashEntry[] = [
    { id: 1, kind: 'expense', amount: 50, at: at(1) },
    { id: 2, kind: 'withdrawal', amount: 1000, at: at(2) },
  ];

  it('expected = opening + cash + unknown − expenses − withdrawals', () => {
    const b = expectedCash(2000, [R(1, 'Ravi', 500, 'cash'), R(2, 'Meena', 700, null), R(3, 'Anil', 300, 'upi')], entries);
    expect(b.expected).toBe(2000 + 500 + 700 - 50 - 1000);
    expect(b.receipts_all).toBe(1500);
    expect(b.unknown_count).toBe(1);
    expect(b.receipts_other).toBe(300);
  });
  it('flagged receipts are left out of expected (but still in receipts_all)', () => {
    const r = { ...R(1, 'Ravi', 500, 'cash'), flagged: 'duplicate' as const };
    const b = expectedCash(0, [r], []);
    expect(b.expected).toBe(0);
    expect(b.receipts_all).toBe(500);
    expect(b.excluded).toBe(500);
  });
  it('no gap, no explanations', () => expect(explainGap(0, [R(1, 'Ravi', 500, null)])).toEqual([]));
  it('MODE_MISMATCH (short) ranks an unknown-mode exact match first', () => {
    const ex = explainGap(-700, [R(1, 'Ravi', 500, 'cash'), R(2, 'Meena', 700, null)]);
    expect(ex[0]).toMatchObject({ code: 'MODE_MISMATCH', customers: ['Meena'], fix: { kind: 'mode_set', event_ids: [2], mode: 'upi' } });
  });
  it('NOT_COLLECTED offered for a cash-marked exact match', () => {
    const ex = explainGap(-500, [R(1, 'Ravi', 500, 'cash')]);
    expect(ex.map((e) => e.code)).toEqual(['MODE_MISMATCH', 'NOT_COLLECTED', 'UNRECORDED_EXPENSE']);
    expect(ex[0].score).toBeGreaterThan(ex[1].score);
  });
  it('DUPLICATE: same order, same amount, within 15 minutes', () => {
    const ex = explainGap(-400, [R(1, 'Ravi', 400, null, 0, 9), R(2, 'Ravi', 400, null, 5, 9)]);
    expect(ex[0]).toMatchObject({ code: 'DUPLICATE', event_ids: [2], fix: { kind: 'flag', flag: 'duplicate' } });
    const far = explainGap(-400, [R(1, 'Ravi', 400, null, 0, 9), R(2, 'Ravi', 400, null, 40, 9)]);
    expect(far.some((e) => e.code === 'DUPLICATE')).toBe(false);
  });
  it('PAIRS: two receipts adding up to the gap', () => {
    const ex = explainGap(-800, [R(1, 'Ravi', 500, null), R(2, 'Meena', 300, null), R(3, 'Anil', 900, null)]);
    const p = ex.find((e) => e.code === 'PAIRS')!;
    expect(p.customers).toEqual(['Ravi', 'Meena']);
    expect(p.fix).toEqual({ kind: 'mode_set', event_ids: [1, 2], mode: 'upi' });
  });
  it('UNRECORDED_EXPENSE always offered when short', () => {
    const ex = explainGap(-123, [R(1, 'Ravi', 500, null)]);
    expect(ex).toEqual([expect.objectContaining({ code: 'UNRECORDED_EXPENSE', amount: 123, fix: { kind: 'add_expense', amount: 123 } })]);
  });
  it('extra cash: UPI receipt that was cash, an owed balance, then generic', () => {
    const ex = explainGap(600, [R(1, 'Anil', 600, 'upi')], [{ commitment_id: 7, customer: 'Sharma ji', balance: 600 }]);
    expect(ex.map((e) => e.code)).toEqual(['MODE_MISMATCH', 'UNRECORDED_RECEIPT', 'UNRECORDED_RECEIPT']);
    expect(ex[0].fix).toEqual({ kind: 'mode_set', event_ids: [1], mode: 'cash' });
    expect(ex[1]).toMatchObject({ customers: ['Sharma ji'], fix: { kind: 'record_payment', customer: 'Sharma ji', amount: 600 } });
  });
  it('pair search is capped (no blow-up on 2,000 receipts)', () => {
    const many = Array.from({ length: 2000 }, (_, i) => R(i + 1, `C${i}`, 100 + (i % 7), null, i % 50));
    const t = Date.now();
    explainGap(-999_999, many);
    expect(Date.now() - t).toBeLessThan(2000);
  });
  it('is deterministic', () => {
    const rs = [R(1, 'Ravi', 500, null), R(2, 'Meena', 300, null), R(3, 'Anil', 200, null)];
    expect(explainGap(-500, rs)).toEqual(explainGap(-500, [...rs].reverse()));
  });
});

describe('galla lines', () => {
  it('all keys in all languages; no banned words', () => {
    const all = allGallaTemplates();
    const keys = Object.keys(all.hi).sort();
    for (const L of ['en', 'kn', 'mr'] as const) expect(Object.keys(all[L]).sort()).toEqual(keys);
    for (const L of ['hi', 'en', 'kn', 'mr'] as const) for (const s of Object.values(all[L])) expect(s).not.toMatch(/\b(will|proof|guaranteed|legally binding)\b/i);
  });
  it('money is formatted by code in Indian grouping', () => {
    expect(rupeesText(123456)).toBe('₹1,23,456');
    expect(gallaText('hi', 'short', { gap: rupeesText(700), counted: rupeesText(2150), expected: rupeesText(2850) })).toBe('Galle mein ₹700 kam hain. Gina ₹2,150, hona tha ₹2,850.');
  });
  it('explanation sentences', () => {
    const [e] = explainGap(-700, [{ event_id: 2, commitment_id: 2, customer: 'Meena', amount: 700, mode: null, at: new Date().toISOString() }]);
    expect(explanationLine('hi', e, 'short')).toBe('Meena ka ₹700 shayad UPI se aaya tha, cash nahi.');
    expect(explanationLine('en', e, 'short')).toBe("Meena's ₹700 may have come by UPI, not cash.");
  });
});
