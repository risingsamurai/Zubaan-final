import { describe, it, expect } from 'vitest';
import { classifyReplyOffline, decideConfirm, isExactConfirmPhrase, YES_PHRASES, NO_PHRASES, CONFIRM_WINDOW_MS } from './confirmIntent.js';

const YES = [
  'haan', 'haan ji', 'ji haan', 'sahi hai', 'haan sahi hai', 'theek hai', 'bilkul', 'kar do', 'haan kar do', 'bhej do',
  'haan sahi hai bhej do', 'pakka', 'chalega', 'likh do', 'save kar do', 'jama karo', 'zaroor', 'ji bilkul', 'bilkul theek', 'haan haan',
  'yes', 'yeah', 'yep', 'correct', 'right', 'perfect', 'ok', 'okay', 'go ahead', 'sure', 'confirm', 'yes please', 'do it', 'absolutely',
  'fine', 'all good', 'save it', 'send it', 'that is right', 'thats right',
  'हाँ', 'हां', 'जी हाँ', 'सही है', 'ठीक है', 'बिल्कुल', 'कर दो', 'भेज दो', 'पक्का', 'चलेगा',
  'Haan, sahi hai.', 'Theek hai!', 'Yes, go ahead', 'haan bilkul theek hai', 'okay done', 'haan theek hai kar do', 'yes correct', 'ok perfect',
  'haan ji kar dijiye', 'हाँ सही है',
];
const NO = [
  'nahi', 'nahin', 'na', 'nahi ji', 'ji nahi', 'nahi nahi', 'mat karo', 'rehne do', 'chhodo', 'galat hai',
  'ye galat hai', 'sahi nahi hai', 'theek nahi hai', 'nahi chahiye', 'radd karo', 'cancel', 'cancel karo', 'abhi nahi', 'mat bhejo', 'save mat karo',
  'no', 'nope', 'wrong', 'not correct', 'incorrect', 'cancel it', 'dont', 'no thanks', 'not now', 'never mind',
  'नहीं', 'मत करो', 'गलत है', 'रहने दो', 'रद्द करो', 'अभी नहीं', 'मत भेजो', 'नहीं नहीं', 'No, cancel', 'nahi, galat hai',
];
const CHANGE = [
  'nahi, 1800 karo', 'nahi 1800', 'no, 1800', 'nahi advance 300 hai', 'no advance 300', 'nahi total 2500', 'galat, 2500 tha', 'nahi kal tak',
  'nahi parson', 'no, make it 1800', 'nahi naam Ravi Kumar', 'nahi delivery 20 tareekh', 'nahi, baaki 500', 'galat hai 1200 tha', 'mat, 900 karo',
  '1800 karo', 'advance 300 karo', 'total 2000 likho', 'nahi 15 tareekh', 'नहीं, 1800 करो',
];
const UNCLEAR = [
  'haan haan, baad mein dekhenge', 'haan par abhi nahi', 'shayad', 'maybe', 'pata nahi', 'ek minute', 'ruko zara', 'haan lekin baad mein',
  'yes but later', 'not sure', 'soch ke batata hoon', 'dekhte hain', 'hmm', 'kya bola', 'phir se bolo', 'Ravi ka order', 'aaj mausam accha hai',
  'haan nahi', 'शायद', 'बाद में देखेंगे',
];

describe('natural confirmation — offline lexicon', () => {
  it('has 50+ yes and 50+ no phrases', () => {
    expect(YES_PHRASES.length).toBeGreaterThanOrEqual(50);
    expect(NO_PHRASES.length).toBeGreaterThanOrEqual(50);
  });
  it(`${YES.length} yes replies`, () => {
    expect(YES.length).toBeGreaterThanOrEqual(60);
    for (const s of YES) { const r = classifyReplyOffline(s); expect(r.intent, s).toBe('yes'); expect(r.confidence, s).toBeGreaterThanOrEqual(0.85); }
  });
  it(`${NO.length} no replies`, () => {
    expect(NO.length).toBeGreaterThanOrEqual(40);
    for (const s of NO) expect(classifyReplyOffline(s).intent, s).toBe('no');
  });
  it(`${CHANGE.length} change replies carry the change text`, () => {
    expect(CHANGE.length).toBeGreaterThanOrEqual(20);
    for (const s of CHANGE) { const r = classifyReplyOffline(s); expect(r.intent, s).toBe('change'); expect(r.change_text, s).toBeTruthy(); }
  });
  it(`${UNCLEAR.length} unclear replies never count as yes`, () => {
    expect(UNCLEAR.length).toBeGreaterThanOrEqual(20);
    for (const s of UNCLEAR) expect(classifyReplyOffline(s).intent, s).toBe('unclear');
  });
});

describe('the code gates', () => {
  const t0 = 1_000_000;
  it('yes counts only with confidence ≥ 0.85 and within 30 s of the read-back', () => {
    expect(decideConfirm({ intent: 'yes', confidence: 0.9 }, t0, t0 + 5000)).toEqual({ action: 'confirm' });
    expect(decideConfirm({ intent: 'yes', confidence: 0.84 }, t0, t0 + 5000)).toEqual({ action: 'ask_again', reason: 'low_confidence' });
    expect(decideConfirm({ intent: 'yes', confidence: 0.99 }, t0, t0 + CONFIRM_WINDOW_MS + 1)).toEqual({ action: 'ask_again', reason: 'too_late' });
  });
  it('unclear asks again; change goes to the correction flow; no rejects', () => {
    expect(decideConfirm({ intent: 'unclear', confidence: 0.9 }, t0, t0)).toEqual({ action: 'ask_again', reason: 'unclear' });
    expect(decideConfirm({ intent: 'change', confidence: 0.9, change_text: '1800 karo' }, t0, t0)).toEqual({ action: 'change', text: '1800 karo' });
    expect(decideConfirm({ intent: 'change', confidence: 0.9, change_text: '' }, t0, t0)).toEqual({ action: 'ask_again', reason: 'unclear' });
    expect(decideConfirm({ intent: 'no', confidence: 0.95 }, t0, t0)).toEqual({ action: 'reject' });
  });
  it('exact phrases are decided locally (no model call)', () => {
    expect(isExactConfirmPhrase('Haan.')).toBe(true);
    expect(isExactConfirmPhrase('nahi')).toBe(true);
    expect(isExactConfirmPhrase('haan haan, baad mein dekhenge')).toBe(false);
  });
});

describe('natural yes / no in every Command Center language (Phase D)', () => {
  const YES: Record<string, string[]> = {
    hi: ['haan', 'ha', 'sahi hai', 'सही है', 'theek hai', 'kar do'], en: ['correct', 'yes', 'perfect'],
    bn: ['হ্যাঁ', 'ঠিক আছে'], mr: ['होय', 'हो', 'बरोबर'], te: ['అవును', 'సరే'], ta: ['ஆமாம்', 'சரி'], gu: ['હા', 'બરાબર'],
    kn: ['ಹೌದು', 'ಸರಿ'], ml: ['അതെ', 'ശരി'], or: ['ହଁ'], pa: ['ਹਾਂ', 'ਠੀਕ ਹੈ'], es: ['sí', 'vale'], fr: ['oui', "d'accord"],
    ar: ['نعم', 'تمام'], pt: ['sim', 'certo'], ru: ['да', 'верно'], de: ['ja genau', 'richtig'], ja: ['はい', 'はい。'], zh: ['是的', '对'],
  };
  const NO: Record<string, string[]> = {
    hi: ['nahi', 'nahi nahi', 'नहीं'], en: ['no', 'wrong'], bn: ['না'], mr: ['नाही', 'नको'], te: ['కాదు'], ta: ['இல்லை'], gu: ['ના'],
    kn: ['ಇಲ್ಲ', 'ಬೇಡ'], ml: ['ഇല്ല'], or: ['ନା'], pa: ['ਨਹੀਂ'], es: ['no'], fr: ['non'], ar: ['لا'], pt: ['não'], ru: ['нет'], de: ['nein'], ja: ['いいえ'], zh: ['不对'],
  };
  for (const [lang, words] of Object.entries(YES)) {
    it.each(words)(`${lang} yes: %s`, (w) => {
      const l = classifyReplyOffline(w);
      expect(l.intent).toBe('yes');
      expect(decideConfirm(l, 0, 1000)).toEqual({ action: 'confirm' });
    });
  }
  for (const [lang, words] of Object.entries(NO)) {
    it.each(words)(`${lang} no: %s`, (w) => {
      expect(classifyReplyOffline(w).intent).toBe('no');
      expect(decideConfirm(classifyReplyOffline(w), 0, 1000)).toEqual({ action: 'reject' });
    });
  }
  it('tricky: "haan par 500 nahi 600" → change, read back again', () => {
    const l = classifyReplyOffline('haan par 500 nahi 600');
    expect(l.intent).toBe('change');
    expect(decideConfirm(l, 0, 1000)).toEqual({ action: 'change', text: '500 nahi 600' });
  });
  it('tricky: "nahi nahi" → no; silence → nothing', () => {
    expect(classifyReplyOffline('nahi nahi').intent).toBe('no');
    expect(decideConfirm(classifyReplyOffline(''), 0, 1000)).toEqual({ action: 'ask_again', reason: 'unclear' });
  });
  it('a bare "ja" (Hindi: "go") is never a yes', () => {
    expect(classifyReplyOffline('ja').intent).not.toBe('yes');
  });
  it('a yes after 30 s is asked again in every language', () => {
    expect(decideConfirm(classifyReplyOffline('ಹೌದು'), 0, 31_000)).toEqual({ action: 'ask_again', reason: 'too_late' });
  });
});
