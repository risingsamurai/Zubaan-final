// shared/languagePhrases.test.ts — table-driven: core commands and language switching in en/hi/kn/mr.
import { describe, it, expect } from 'vitest';
import { route } from './router.js';
import { CORE_PHRASES, canonicalCommand, OPEN_VERBS, type CoreCommand } from './voicePhrases.js';
import { detectLanguageSwitch, LANGUAGE_NAMES } from './langSwitch.js';
import { UI_TEXT } from './uiText.js';
import { voiceAck, HELP_SCREENS, helpContent } from './i18n.js';

// Where each canonical command is handled. Router intents are checked here; the rest are
// handled by local patterns in client/src/App.tsx handleVoiceCommand (copied below).
const ROUTER_INTENT: Partial<Record<CoreCommand, string>> = {
  haan: 'confirm.yes',
  nahi: 'confirm.no',
  'peeche jao': 'nav.back',
  'band karo': 'session.stop',
};
const APP_LOCAL: Partial<Record<CoreCommand, RegExp>> = {
  home: /^(home|home pe jao|home par jao|home kholo|go home|ghar|होम)$/i,
  neeche: /\b(neeche|scroll down|नीचे|niche)\b/i,
  upar: /\b(upar|scroll up|ऊपर)\b/i,
  'sabse upar': /\b(top par jao|sabse upar|scroll to top|top pe jao)\b/i,
  agla: /^(next|agla|agla order|next order|aage|अगला)$/i,
  pichla: /^(previous|pichla|pichhla|pichla order|previous order|पिछला)$/i,
  madad: /^(help|madad|madad karo|ye(h)? kya hai|what is this|मदद|यह क्या है|ಸಹಾಯ|ಇದು ಏನು|मदत|हे काय आहे)$/i,
  'madad band karo': /^(help|madad) (band karo|band|chupao|close)$|^close help$/i,
};

const ROWS: Array<[CoreCommand, string, string]> = [];
for (const [cmd, byLang] of Object.entries(CORE_PHRASES) as [CoreCommand, Record<string, string[]>][]) {
  for (const [lang, phrases] of Object.entries(byLang)) for (const p of phrases) ROWS.push([cmd, lang, p]);
}

describe('core phrases (table)', () => {
  it('every core command has phrases in en, hi, kn and mr', () => {
    for (const [cmd, byLang] of Object.entries(CORE_PHRASES)) {
      for (const l of ['en', 'hi', 'kn', 'mr']) expect((byLang as any)[l].length, `${cmd}/${l}`).toBeGreaterThan(0);
    }
  });

  it.each(ROWS)('%s ← [%s] "%s"', (cmd, _lang, phrase) => {
    expect(canonicalCommand(phrase)).toBe(cmd);
  });

  it.each(Object.keys(CORE_PHRASES) as CoreCommand[])('canonical "%s" is handled by the router or an App pattern', (cmd) => {
    if (ROUTER_INTENT[cmd]) expect(route(cmd).intent).toBe(ROUTER_INTENT[cmd]);
    else expect(APP_LOCAL[cmd]!.test(cmd)).toBe(true);
  });

  it('only whole utterances match ("haan" inside a sentence is not a yes)', () => {
    expect(canonicalCommand('haan Sharma ji ka order')).toBeNull();
    expect(canonicalCommand('ಹೌದು ಆದರೆ ನಾಳೆ')).toBeNull();
  });
});

describe('open a module in each language (table)', () => {
  const MODULES: Array<[string, string]> = [['Promise Ledger', 'promise-ledger'], ['FutureSight', 'futuresight'], ['ChainMind', 'chainmind'], ['Daily Hisaab', 'daily-hisaab']];
  const rows: Array<[string, string, string]> = [];
  for (const [name, id] of MODULES) {
    rows.push([`${name} kholo`, id, 'hi']);
    rows.push([`open ${name}`, id, 'en']);
    for (const v of OPEN_VERBS.kn) rows.push([`${name} ${v}`, id, 'kn']);
    for (const v of OPEN_VERBS.mr) rows.push([`${name} ${v}`, id, 'mr']);
  }
  it.each(rows)('"%s" opens %s (%s)', (phrase, id) => {
    const r = route(phrase);
    expect(r.intent).toBe('nav.open');
    expect(r.entities.target ?? r.entities.module ?? r.module).toBe(id);
  });
});

describe('language switch (table)', () => {
  const ROWS_SW: Array<[string, string]> = [
    ['hindi mein karo', 'hi-IN'], ['switch to hindi', 'hi-IN'], ['हिंदी में बात करो', 'hi-IN'], ['ಹಿಂದಿಯಲ್ಲಿ ಮಾತಾಡು', 'hi-IN'], ['हिंदीत बोला', 'hi-IN'], ['Hindi', 'hi-IN'],
    ['english mein karo', 'en-IN'], ['switch to english', 'en-IN'], ['speak english', 'en-IN'], ['अंग्रेजी में बोलो', 'en-IN'], ['ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಮಾತಾಡು', 'en-IN'], ['इंग्रजीत बोला', 'en-IN'],
    ['kannada mein karo', 'kn-IN'], ['switch to kannada', 'kn-IN'], ['कन्नड़ में बोलो', 'kn-IN'], ['ಕನ್ನಡದಲ್ಲಿ ಮಾತಾಡು', 'kn-IN'], ['ಕನ್ನಡ', 'kn-IN'], ['कन्नडमध्ये बोला', 'kn-IN'],
    ['marathi mein karo', 'mr-IN'], ['switch to marathi', 'mr-IN'], ['मराठी में बोलो', 'mr-IN'], ['ಮರಾಠಿಯಲ್ಲಿ ಮಾತಾಡು', 'mr-IN'], ['मराठीत बोला', 'mr-IN'], ['Marathi', 'mr-IN'],
  ];
  it.each(ROWS_SW)('"%s" → %s', (phrase, lang) => {
    expect(detectLanguageSwitch(phrase)).toBe(lang);
  });
  it.each([
    ['Sharma ji hindi teacher 2000 ka order'],
    ['Promise Ledger kholo'],
    ['hindi aur english dono'],
    ['haan'],
  ])('not a switch: "%s"', (phrase) => {
    expect(detectLanguageSwitch(phrase)).toBeNull();
  });
  it('the router agrees on the target language', () => {
    for (const [phrase, lang] of ROWS_SW) {
      const r = route(phrase);
      if (r.intent === 'lang.switch') expect(r.entities.language).toBe(lang);
    }
  });
  it('every language has names in all four scripts it is spoken about in', () => {
    for (const names of Object.values(LANGUAGE_NAMES)) expect(names.length).toBeGreaterThanOrEqual(4);
  });
});

describe('i18n: every key in all four languages', () => {
  const BANNED = /\b(proof|legally binding|guaranteed|will)\b/i;
  it('UI_TEXT: en, kn, mr present and non-empty for every key (hi is the key itself)', () => {
    for (const [key, row] of Object.entries(UI_TEXT)) {
      expect(row.length, key).toBe(3);
      for (const v of row) expect(v.trim().length, key).toBeGreaterThan(0);
    }
  });
  it('UI_TEXT has no banned words', () => {
    for (const [key, row] of Object.entries(UI_TEXT)) for (const v of [key, ...row]) expect(BANNED.test(v), v).toBe(false);
  });
  it('spoken templates exist in all four languages', () => {
    for (const l of ['hi', 'en', 'kn', 'mr']) {
      for (const k of ['langSwitched', 'trySay', 'orWord', 'notUnderstood', 'open', 'back'] as const) {
        expect(voiceAck(l, k, { name: 'X' }).length, `${l}/${k}`).toBeGreaterThan(0);
      }
      for (const s of HELP_SCREENS) expect(helpContent(l, s).what.length).toBeGreaterThan(0);
    }
  });
  it('the switch confirmation is in the new language, not Hindi', () => {
    expect(voiceAck('kn', 'langSwitched')).toMatch(/[ಀ-೿]/);
    expect(voiceAck('mr', 'langSwitched')).toMatch(/[ऀ-ॿ]/);
    expect(voiceAck('en', 'langSwitched')).toMatch(/English/);
  });
});
