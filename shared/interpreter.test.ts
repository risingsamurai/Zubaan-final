import { describe, it, expect } from 'vitest';
import {
  parseInterpreterCommand, isDealCue, attributeSpeaker, scriptLang, scriptFits, checkInterpNumbers, customerReply, customerYesInWindow,
  customerReadback, questionParty, customerQuestion, nameFromAnswer, interpOwnerLine, interpreterPillLabel, CUSTOMER_LINES,
  INTERP_LANGS, numericDate, CUSTOMER_YES_WINDOW_MS,
} from './interpreter.js';

describe('interpreter commands', () => {
  it('starts with or without a customer language', () => {
    expect(parseInterpreterCommand('start interpreter')).toEqual({ kind: 'start', lang: null });
    expect(parseInterpreterCommand('interpreter mode, Kannada customer')).toEqual({ kind: 'start', lang: 'kn' });
    expect(parseInterpreterCommand('customer speaks Tamil')).toEqual({ kind: 'start', lang: 'ta' });
    expect(parseInterpreterCommand('Do Zubaan, Ek Sauda')).toEqual({ kind: 'start', lang: null });
  });
  it('corrects the language and stops while active', () => {
    expect(parseInterpreterCommand('no, Telugu', true)).toEqual({ kind: 'set_lang', lang: 'te' });
    expect(parseInterpreterCommand('customer speaks Bengali', true)).toEqual({ kind: 'set_lang', lang: 'bn' });
    expect(parseInterpreterCommand('stop interpreter', true)).toEqual({ kind: 'stop' });
    expect(parseInterpreterCommand('make the deal', true)).toEqual({ kind: 'make_deal' });
    expect(parseInterpreterCommand('make the deal', false)).toBeNull();
    expect(parseInterpreterCommand('no, Telugu', false)).toBeNull();
  });
  it('ordinary speech is not a command', () => {
    expect(parseInterpreterCommand('teen blouse chahiye, kitne ka padega?', true)).toBeNull();
    expect(parseInterpreterCommand('Ravi ka order kholo')).toBeNull();
  });
  it('deal cues are short closing turns only', () => {
    expect(isDealCue('okay, done')).toBe(true);
    expect(isDealCue('pakka')).toBe(true);
    expect(isDealCue('Deal')).toBe(true);
    expect(isDealCue('I wanted to ask whether you can deal with silk sarees and also do the blouse work')).toBe(false);
  });
});

describe('who spoke', () => {
  it('uses the script first', () => {
    expect(scriptLang('மூன்று பிளவுஸ்')).toBe('ta');
    expect(attributeSpeaker('மூன்று பிளவுஸ் வேண்டும்', 'hi', 'hi', 'ta')).toBe('customer');
    expect(attributeSpeaker('तीन ब्लाउज़ बनेंगे', null, 'hi', 'ta')).toBe('owner');
    expect(attributeSpeaker('ಮೂರು ಬ್ಲೌಸ್', null, 'en', 'kn')).toBe('customer');
  });
  it('Latin text falls back to the model tag', () => {
    expect(attributeSpeaker('teen blouse 1500 mein', 'hi', 'hi', 'ta')).toBe('owner');
    expect(attributeSpeaker('three blouses please', 'en', 'en', 'kn')).toBe('owner');
    expect(attributeSpeaker('moonu blouse', 'ta', 'hi', 'ta')).toBe('customer');
    expect(attributeSpeaker('hmm', null, 'hi', 'ta')).toBe('unclear');
  });
  it('same language on both sides needs the tap', () => {
    expect(attributeSpeaker('teen blouse', 'hi', 'hi', 'hi')).toBe('unclear');
    expect(attributeSpeaker('teen blouse', 'hi', 'hi', 'hi', 'customer')).toBe('customer');
  });
});

describe('translation number guard', () => {
  it('passes when every number survives, in any script', () => {
    expect(checkInterpNumbers('teen blouse 1500 ke, 500 advance', '3 பிளவுஸ் 1500 ரூபாய், முன்பணம் 500').ok).toBe(true);
    expect(checkInterpNumbers('मூ 2,000', '2000 rupaye').ok).toBe(true);
    expect(checkInterpNumbers('௨௦௦௦ ரூபாய்', '2000 rupaye').ok).toBe(true); // Tamil digits
    expect(checkInterpNumbers('do hazaar ka', '2,000 ரூபாய்').ok).toBe(true); // Hindi number words
  });
  it('"ek" / "one" said as an article may be dropped; a digit 1 or a changed number still fails', () => {
    // real-key run 12 Dec: "एक शर्ट 600 रुपये से कम नहीं होगी" → Tamil "ஒரு சட்டை 600 …" was blocked
    expect(checkInterpNumbers('एक शर्ट 600 रुपये से कम नहीं होगी', 'ஒரு சட்டை 600 ரூபாய்க்கு குறைவாக இருக்காது').ok).toBe(true);
    expect(checkInterpNumbers('one shirt for 600', 'ಒಂದು ಶರ್ಟ್ 600').ok).toBe(true);
    expect(checkInterpNumbers('1 shirt for 600', 'ಶರ್ಟ್ 600').ok).toBe(false);
    expect(checkInterpNumbers('एक शर्ट 600', 'ஒரு சட்டை 700').ok).toBe(false);
    expect(checkInterpNumbers('ek shirt 600', '2 சட்டை 600').ok).toBe(false);
  });
  it('a count said as a word next to an amount may come back as a digit', () => {
    // real-key run 12 Dec: "Four kurtas for 2800 rupees" → "2800 ರೂಪಾಯಿಗೆ 4 ಕುರ್ತಾಗಳು" was blocked
    expect(checkInterpNumbers('Four kurtas for 2800 rupees, ready by the 22nd', '2800 ರೂಪಾಯಿಗೆ 4 ಕುರ್ತಾಗಳು, 22 ನೇ ತಾರೀಖಿಗೆ ಸಿದ್ಧ').ok).toBe(true);
    expect(checkInterpNumbers('teen blouse 1500 ke', '3 பிளவுஸ் 1500').ok).toBe(true);
    expect(checkInterpNumbers('Four kurtas for 2800 rupees', '5 ಕುರ್ತಾಗಳು 2800').ok).toBe(false);
  });
  it('scriptFits: a translation must be in the target language\'s own script', () => {
    expect(scriptFits('2 Kurthakkal 1500 Rupakkal, 18 thethi kku thayar', 'ta')).toBe(false); // real-key run 12 Dec
    expect(scriptFits('3 சட்டைகள் 1800 ரூபாய்க்கு தயாராகிவிடும்', 'ta')).toBe(true);
    expect(scriptFits('मुझे 3 शर्ट चाहिए', 'hi')).toBe(true);
    expect(scriptFits('mujhe 3 shirt chahiye', 'hi')).toBe(false);
    expect(scriptFits('I want 2 shirts', 'en')).toBe(true);
    expect(scriptFits('ಸರಿ, 400 ಮುಂಗಡ, ಬಾಕಿ 700', 'kn')).toBe(true);
    expect(scriptFits('1500', 'ta')).toBe(true);
  });
  it('a dropped or changed number fails', () => {
    const c = checkInterpNumbers('teen blouse 1500 ke', '3 பிளவுஸ் 1600 ரூபாய்');
    expect(c.ok).toBe(false);
    expect(c.missing).toEqual([1500]);
    expect(c.extra).toEqual([1600]);
  });
  it('a number the translation added fails', () => {
    expect(checkInterpNumbers('kal tak de doge?', '20 தேதிக்குள் தருவீர்களா?').extra).toEqual([20]);
  });
});

describe("the customer's yes", () => {
  it('per language, short replies only', () => {
    expect(customerReply('aamaa', 'ta')).toBe('yes');
    expect(customerReply('ஆமாம்', 'ta')).toBe('yes');
    expect(customerReply('சரி', 'ta')).toBe('yes');
    expect(customerReply('avunu', 'te')).toBe('yes');
    expect(customerReply('ಹೌದು', 'kn')).toBe('yes');
    expect(customerReply('हो', 'mr')).toBe('yes');
    expect(customerReply('হ্যাঁ', 'bn')).toBe('yes');
    expect(customerReply('yes', 'ta')).toBe('yes');
    expect(customerReply('இல்லை', 'ta')).toBe('no');
    expect(customerReply('aamaa illai', 'ta')).toBe('unclear');
    expect(customerReply('aamaa but the price should be less than that', 'ta')).toBe('unclear');
    expect(customerReply('haan', 'xx')).toBe('unclear');
  });
  it('counts only within 30 s of the read-back', () => {
    expect(customerYesInWindow(1000, 1000 + CUSTOMER_YES_WINDOW_MS)).toBe(true);
    expect(customerYesInWindow(1000, 1001 + CUSTOMER_YES_WINDOW_MS)).toBe(false);
    expect(customerYesInWindow(null, 5)).toBe(false);
    expect(customerYesInWindow(1000, 900)).toBe(false);
  });
});

describe('customer lines', () => {
  const terms = { customer_name: 'Meena', item: '3 blouse', total_amount: 4500, advance_paid: 1000, balance: 3500, delivery_date: '2026-12-20' };
  it('read-back keeps every code number, in every language', () => {
    for (const l of INTERP_LANGS) {
      const line = customerReadback(l, terms);
      const c = checkInterpNumbers(`3 4500 1000 3500 20 12 2026`, line);
      expect(c.missing, `${l}: ${line}`).toEqual([]);
    }
    expect(customerReadback('ta', terms)).toContain('4,500');
    expect(numericDate('2026-12-20')).toBe('20/12/2026');
  });
  it('has every line for every language and no banned words', () => {
    for (const l of INTERP_LANGS) for (const [k, v] of Object.entries(CUSTOMER_LINES[l])) {
      expect(v, `${l}.${k}`).toBeTruthy();
      expect(v, `${l}.${k}`).not.toMatch(/\b(proof|guaranteed|legally binding|will|verified)\b/i);
    }
  });
  it('asks the right party', () => {
    expect(questionParty('customer')).toBe('customer');
    expect(questionParty('advance')).toBe('customer');
    expect(questionParty('price')).toBe('owner');
    expect(questionParty('date')).toBe('owner');
    expect(customerQuestion('ta', 'customer')).toBe(CUSTOMER_LINES.ta.name);
  });
  it('reads a name out of an answer', () => {
    expect(nameFromAnswer('My name is Meena.')).toBe('Meena');
    expect(nameFromAnswer('Mera naam Meena hai')).toBe('Meena');
    expect(nameFromAnswer('Meena')).toBe('Meena');
  });
  it('owner lines and the pill label', () => {
    expect(interpOwnerLine('en', 'started', { lang: 'Tamil' })).toBe('Interpreter on. Customer language: Tamil.');
    expect(interpOwnerLine('hi', 'whoSaid')).toContain('Grahak');
    expect(interpreterPillLabel('hi', 'ta')).toBe('INTERPRETER · HI ⇄ TA');
  });
});
