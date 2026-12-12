import { describe, it, expect } from 'vitest';
import {
  detectCallCommand, normalisePhone, parseAllowlist, parseCallAnswerDate, callText, allCallTemplates,
  callDateText, isCallTool, CALL_TOOLS, CALL_MAX_SECONDS,
} from './phoneCall';

const REF = new Date('2026-12-10T06:00:00Z'); // Thursday 10 Dec 2026, IST

describe('detectCallCommand — owner phrases', () => {
  const cases: Array<[string, string, 'ask' | 'tell', string]> = [
    ['Supplier ko phone karke pucho kapda kab aayega', 'supplier', 'ask', 'kapda kab aayega'],
    ['Ravi ko phone karke batao order ready hai', 'ravi', 'tell', 'order ready hai'],
    ['ravi ji ko call karke bolo kurta taiyaar hai', 'ravi', 'tell', 'kurta taiyaar hai'],
    ['mere supplier ko phone karke poocho button kab bhejoge', 'supplier', 'ask', 'button kab bhejoge'],
    ['Sharma ko phone kar ke batao ki gaadi ready hai', 'sharma', 'tell', 'gaadi ready hai'],
    ['call the supplier and ask when the cloth comes', 'supplier', 'ask', 'when the cloth comes'],
    ['call Ravi and tell him the order is ready', 'ravi', 'tell', 'the order is ready'],
    ['phone Meena and ask if the blouse fits', 'meena', 'ask', 'the blouse fits'],
    ['Supplier la phone karun vichara kapad kadhi yenar', 'supplier', 'ask', 'kapad kadhi yenar'],
    ['Ravi la phone karun sanga order tayar aahe', 'ravi', 'tell', 'order tayar aahe'],
    ['सप्लायरला फोन करून विचारा कापड कधी येणार', 'सप्लायर', 'ask', 'कापड कधी येणार'],
    ['Supplier ge phone maadi kelu batte yavaga barutte', 'supplier', 'ask', 'batte yavaga barutte'],
    ['Ravi ge phone maadi heli order ready ide', 'ravi', 'tell', 'order ready ide'],
    ['ಸಪ್ಲೈಯರ್‌ಗೆ ಫೋನ್ ಮಾಡಿ ಕೇಳು ಬಟ್ಟೆ ಯಾವಾಗ ಬರುತ್ತೆ', 'ಸಪ್ಲೈಯರ್', 'ask', 'ಬಟ್ಟೆ ಯಾವಾಗ ಬರುತ್ತೆ'],
    ['सप्लायर को फोन करके पूछो कपड़ा कब आएगा', 'सप्लायर', 'ask', 'कपड़ा कब आएगा'],
    ['रवि को फोन करके बताओ ऑर्डर तैयार है', 'रवि', 'tell', 'ऑर्डर तैयार है'],
  ];
  for (const [text, target, intent, topic] of cases) {
    it(text, () => {
      expect(detectCallCommand(text)).toEqual({ kind: 'call', target, intent, topic });
    });
  }
  for (const t of ['call band karo', 'phone kaato', 'phone rakh do', 'hang up', 'end the call', 'ಕಾಲ್ ಕಟ್ ಮಾಡಿ', 'कॉल बंद करा', 'कॉल बंद करो']) {
    it(`hang up: ${t}`, () => expect(detectCallCommand(t)).toEqual({ kind: 'hangup' }));
  }
  for (const t of ['Ravi ka phone number kya hai', 'phone karo', 'kapda kab aayega', 'Ravi ko 500 diye', 'order ready hai', 'call history dikhao', '']) {
    it(`not a call: "${t}"`, () => expect(detectCallCommand(t)).toBeNull());
  }
});

describe('normalisePhone / parseAllowlist', () => {
  it('Indian forms', () => {
    expect(normalisePhone('98765 43210')).toBe('+919876543210');
    expect(normalisePhone('+91 98765-43210')).toBe('+919876543210');
    expect(normalisePhone('09876543210')).toBe('+919876543210');
    expect(normalisePhone('919876543210')).toBe('+919876543210');
  });
  it('rejects non-mobiles and junk', () => {
    expect(normalisePhone('12345')).toBeNull();
    expect(normalisePhone('5876543210')).toBeNull();
    expect(normalisePhone('')).toBeNull();
    expect(normalisePhone(null)).toBeNull();
  });
  it('keeps other country codes given with +', () => expect(normalisePhone('+1 415 555 0100')).toBe('+14155550100'));
  it('allowlist parses, normalises and drops junk', () => {
    const s = parseAllowlist('+919876543210, 98765 43211;abc\n09876543212');
    expect([...s].sort()).toEqual(['+919876543210', '+919876543211', '+919876543212']);
    expect(parseAllowlist('').size).toBe(0);
    expect(parseAllowlist(undefined).size).toBe(0);
  });
});

describe('parseCallAnswerDate — code parses the answer (IST)', () => {
  const cases: Array<[string, string | null]> = [
    ['parson aa jayega', '2026-12-12'],
    ['14 tarikh ko bhej dunga', '2026-12-14'],
    ['14 december tak', '2026-12-14'],
    ['december 20 ko', '2026-12-20'],
    ['20 ko aayega', '2026-12-20'],
    ['5 ko', '2027-01-05'],
    ['agle somvaar', '2026-12-14'],
    ['next monday', '2026-12-14'],
    ['kal tak', '2026-12-11'],
    ['teen din mein', '2026-12-13'],
    ['ಸೋಮವಾರ ಬರುತ್ತೆ', '2026-12-14'],
    ['ನಾಳೆ ಕಳಿಸ್ತೀನಿ', '2026-12-11'],
    ['14 ತಾರೀಖು', '2026-12-14'],
    ['शुक्रवारी येईल', '2026-12-11'],
    ['उद्या पाठवतो', '2026-12-11'],
    ['15 जानेवारी', '2027-01-15'],
    ['3 january', '2027-01-03'],
    ['pata nahi abhi', null],
    ['haan theek hai', null],
  ];
  for (const [t, d] of cases) it(`"${t}" -> ${d}`, () => expect(parseCallAnswerDate(t, REF)).toBe(d));
});

describe('call lines', () => {
  it('opening line discloses AI and names the shop in all 4 languages', () => {
    for (const L of ['hi', 'en', 'kn', 'mr'] as const) {
      const s = callText(L, 'disclosure', { shop: 'Ramesh Cloth Store' });
      expect(s).toContain('AI');
      expect(s).toContain('Ramesh Cloth Store');
    }
  });
  it('every key exists in every language and no banned words', () => {
    const all = allCallTemplates();
    const keys = Object.keys(all.hi);
    for (const L of ['en', 'kn', 'mr'] as const) expect(Object.keys(all[L]).sort()).toEqual([...keys].sort());
    for (const L of ['hi', 'en', 'kn', 'mr'] as const) {
      for (const s of Object.values(all[L])) {
        expect(s).not.toMatch(/\b(will|proof|guaranteed|legally binding)\b/i);
      }
    }
  });
  it('dates come from templates', () => {
    expect(callDateText('2026-12-14', 'en')).toBe('14 December');
    expect(callDateText('2026-12-14', 'kn')).toBe('14 ಡಿಸೆಂಬರ್');
  });
  it('tool allow-list is exactly record_answer and end_call', () => {
    expect([...CALL_TOOLS]).toEqual(['record_answer', 'end_call']);
    expect(isCallTool('record_answer')).toBe(true);
    expect(isCallTool('submit_request')).toBe(false);
    expect(isCallTool('dial')).toBe(false);
    expect(CALL_MAX_SECONDS).toBe(90);
  });
});
