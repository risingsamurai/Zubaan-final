// i18n completeness (Part 12): every language has every key, nothing is empty, and each line keeps the same
// {placeholders} as English (a missing {n} would drop a code-made number). No banned words in English lines.
import { describe, it, expect } from 'vitest';
import { t, guestT, allVoiceAckTemplates, allAskTemplates, helpContent, HELP_SCREENS, allMemoryUi, allOrderStatusUi } from './i18n.js';
import { commandTextTable, COMMAND_FEATURES } from './commandText.js';
import { LANGUAGES } from './types.js';

const holes = (s: string) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const BANNED = /\b(proof|legally binding|guaranteed|will)\b/i;

describe('i18n completeness', () => {
  it('UI strings: every language has every English key, none empty', () => {
    const en = t('en-IN') as unknown as Record<string, unknown>;
    for (const l of LANGUAGES) {
      const tab = t(l) as unknown as Record<string, unknown>;
      for (const k of Object.keys(en)) {
        expect(tab[k], `${l}.${k}`).toBeDefined();
        if (typeof en[k] === 'string') expect(String(tab[k]).trim().length, `${l}.${k}`).toBeGreaterThan(0);
      }
    }
  });

  it('customer page strings: hi and en have the same keys, none empty, English has no banned words', () => {
    const hi = guestT('hi') as unknown as Record<string, string>;
    const en = guestT('en') as unknown as Record<string, string>;
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort());
    for (const k of Object.keys(en)) {
      expect(String(hi[k]).trim().length, `hi.${k}`).toBeGreaterThan(0);
      expect(String(en[k]).trim().length, `en.${k}`).toBeGreaterThan(0);
      expect(BANNED.test(String(en[k])), `en.${k}: ${en[k]}`).toBe(false);
      expect(holes(hi[k]), `placeholders ${k}`).toBe(holes(en[k]));
    }
  });

  it('spoken acks and questions: same placeholders as English in every language', () => {
    for (const all of [allVoiceAckTemplates(), allAskTemplates()]) {
      const en = new Map(all.filter((x) => x.lang === 'en').map((x) => [x.key, x.text]));
      for (const x of all) {
        expect(x.text.trim().length, `${x.lang}.${x.key}`).toBeGreaterThan(0);
        expect(holes(x.text), `${x.lang}.${x.key}`).toBe(holes(en.get(x.key) || ''));
        if (x.lang === 'en') expect(BANNED.test(x.text), `en.${x.key}: ${x.text}`).toBe(false);
      }
    }
  });

  it('help cards: every screen in every language has text', () => {
    for (const l of ['hi', 'en', 'kn', 'mr']) for (const s of HELP_SCREENS) {
      const c = helpContent(l, s) as any;
      expect(JSON.stringify(c).length, `${l}.${s}`).toBeGreaterThan(20);
    }
  });

  it('Command Center text: hi and en have the same keys and placeholders; features have both labels', () => {
    const hi = commandTextTable('hi'); const en = commandTextTable('en');
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort());
    for (const k of Object.keys(en)) {
      // a line left empty on purpose (e.g. stopped: silent) is empty in both languages
      expect(String(hi[k]).trim().length > 0, `hi.${k}`).toBe(String(en[k]).trim().length > 0);
      expect(holes(hi[k]), k).toBe(holes(en[k]));
      expect(BANNED.test(en[k]), `en.${k}: ${en[k]}`).toBe(false);
    }
    for (const f of COMMAND_FEATURES) { expect(f.label.hi && f.label.en, f.id).toBeTruthy(); expect(f.line.hi && f.line.en, f.id).toBeTruthy(); }
  });
  it('memory chip strings: every language has every key with the same {n}; Hindi is Devanagari (no Roman Hindi); English has no Hindi', () => {
    const all = allMemoryUi();
    const keys = [...new Set(all.map((x) => x.key))];
    for (const lang of ['hi', 'en', 'kn', 'mr'] as const) for (const k of keys) {
      const row = all.find((x) => x.lang === lang && x.key === k);
      expect(row?.text.trim().length, `${lang}.${k}`).toBeGreaterThan(0);
      expect(holes(row!.text), `${lang}.${k}`).toBe(holes(all.find((x) => x.lang === 'en' && x.key === k)!.text));
      expect(BANNED.test(row!.text), `${lang}.${k}`).toBe(false);
    }
    for (const x of all.filter((r) => r.lang === 'hi')) { expect(/[ऀ-ॿ]/.test(x.text), x.key).toBe(true); expect(/\b(yaad|bhoolo|aadat|aksar|seekha|chhupao)\b/i.test(x.text), x.key).toBe(false); }
    for (const x of all.filter((r) => r.lang === 'en')) expect(/[ऀ-ॿ]/.test(x.text), x.key).toBe(false);
  });
  it('order status line: every language has every key; Hindi in Devanagari; English without Hindi; no banned words', () => {
    const all = allOrderStatusUi();
    for (const k of ['waiting', 'confirmed', 'disputed', 'notSent']) for (const lang of ['hi', 'en', 'kn', 'mr']) {
      const row = all.find((x) => x.lang === lang && x.key === k);
      expect(row?.text.trim().length, `${lang}.${k}`).toBeGreaterThan(0);
      expect(BANNED.test(row!.text), `${lang}.${k}`).toBe(false);
    }
    for (const x of all.filter((r) => r.lang === 'hi')) expect(/[ऀ-ॿ]/.test(x.text), x.key).toBe(true);
    for (const x of all.filter((r) => r.lang === 'en')) expect(/[ऀ-ॿ]/.test(x.text), x.key).toBe(false);
  });
});
