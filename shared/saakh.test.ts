// shared/saakh.test.ts — Saakh voice phrases in en/hi/kn/mr, the period parser, and wording rules.
import { describe, it, expect } from 'vitest';
import { detectSaakhCommand, parseSaakhMonths, saakhMonthKeys, istMonthOf, allSaakhTemplates, saakhText } from './saakh.js';
import { detectShopQuestion } from './shopAsk.js';

const OPEN: Array<[string, number | undefined]> = [
  ['Loan ke liye mera record banao', undefined],
  ['loan ke liye record banao', undefined],
  ['Saakh report', undefined],
  ['saakh report dikhao', undefined],
  ['मेरा रिकॉर्ड बनाओ', undefined],
  ['लोन के लिए मेरा रिकॉर्ड बनाओ', undefined],
  ['make my loan record', undefined],
  ['show my business record', undefined],
  ['ನನ್ನ ದಾಖಲೆ ಮಾಡಿ', undefined],
  ['ಸಾಲಕ್ಕಾಗಿ ನನ್ನ ದಾಖಲೆ ತೋರಿಸಿ', undefined],
  ['माझा रेकॉर्ड बनवा', undefined],
  ['कर्जासाठी माझा रेकॉर्ड दाखवा', undefined],
  ['saakh report pichle 3 mahine', 3],
  ['loan ke liye mera record banao pichle 12 mahine ka', 12],
];

describe('Saakh: opening phrases (4 languages)', () => {
  it.each(OPEN)('"%s" opens Saakh', (p, months) => {
    const c = detectSaakhCommand(p);
    expect(c?.kind).toBe('open');
    if (months) expect((c as any).months).toBe(months);
  });
  it.each([['Sharma ji ka kitna baaki hai'], ['aaj kitna kamaya'], ['Promise Ledger kholo'], ['share karo'], ['print karo']])('"%s" does not open Saakh from elsewhere', (p) => {
    expect(detectSaakhCommand(p)).toBeNull();
  });
  it('opening phrases are not taken as shop questions', () => {
    for (const [p] of OPEN) expect(detectShopQuestion(p), p).toBeNull();
  });
});

describe('Saakh: on-screen commands', () => {
  const T: Array<[string, string, unknown?]> = [
    ['pichle 3 mahine', 'months', 3], ['last three months', 'months', 3], ['ಕಳೆದ ಮೂರು ತಿಂಗಳು', 'months', 3], ['मागील ३ महिने', 'months', 3],
    ['पिछले छह महीने', 'months', 6], ['pichle teen mahine', 'months', 3],
    ['English mein dikhao', 'lang', 'en'], ['show in english', 'lang', 'en'], ['इंग्रजीत दाखवा', 'lang', 'en'], ['hindi mein dikhao', 'lang', 'hi'],
    ['share karo', 'share'], ['ಹಂಚಿಕೊಳ್ಳಿ', 'share'], ['शेअर करा', 'share'], ['शेयर करो', 'share'],
    ['link band karo', 'revoke'], ['लिंक बंद करा', 'revoke'], ['ಲಿಂಕ್ ನಿಲ್ಲಿಸಿ', 'revoke'], ['stop sharing', 'revoke'],
    ['print karo', 'print'], ['ಮುದ್ರಿಸಿ', 'print'], ['प्रिंट करा', 'print'],
    ['sunao', 'read'], ['read it', 'read'],
  ];
  it.each(T)('"%s" -> %s', (p, kind, v) => {
    const c = detectSaakhCommand(p, true) as any;
    expect(c?.kind).toBe(kind);
    if (kind === 'months') expect(c.months).toBe(v);
    if (kind === 'lang') expect(c.lang).toBe(v);
  });
  it('"English mein dikhao" on Saakh is a report toggle, but elsewhere it is not a Saakh command', () => {
    expect(detectSaakhCommand('English mein dikhao', false)).toBeNull();
  });
});

describe('Saakh: period', () => {
  it('parses 1..24 months, rejects others', () => {
    expect(parseSaakhMonths('pichle 0 mahine')).toBeNull();
    expect(parseSaakhMonths('pichle 30 mahine')).toBeNull();
    expect(parseSaakhMonths('last 24 months')).toBe(24);
    expect(parseSaakhMonths('aaj kitna kamaya')).toBeNull();
  });
  it('month keys are IST months, oldest first', () => {
    expect(saakhMonthKeys(3, new Date('2026-12-10T06:00:00Z'))).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(saakhMonthKeys(2, new Date('2026-01-31T19:00:00Z'))).toEqual(['2026-01', '2026-02']); // 00:30 IST 1 Feb
    expect(istMonthOf('2026-10-31T19:00:00Z')).toBe('2026-11');
  });
});

describe('Saakh: wording', () => {
  const BANNED = /\b(proof|legally binding|guaranteed|will|credit score|bank[- ]approved)\b/i;
  it('no banned words in any template', () => {
    for (const t of allSaakhTemplates()) expect(BANNED.test(t.text), `${t.lang}/${t.key}: ${t.text}`).toBe(false);
  });
  it('the fixed Hindi line is exactly as specified', () => {
    expect(saakhText('hi', 'fixedNote')).toBe('Yeh record aapke bole aur confirm kiye gaye len-den se bana hai — ek timestamped record jo aapke daave ka saath deta hai.');
  });
  it('every language has every key', () => {
    const t = allSaakhTemplates();
    const keys = new Set(t.filter((x) => x.lang === 'hi').map((x) => x.key));
    for (const l of ['en', 'kn', 'mr']) expect(t.filter((x) => x.lang === l).length).toBe(keys.size);
  });
});
