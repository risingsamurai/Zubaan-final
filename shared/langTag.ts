// One source of truth for the Command Center language tag, and the language of one transcript line.
// Pure: no browser or server imports.

export interface CommandLangs { input: string; reply: string; screen: string }

/** "HI → EN · HI": input → reply · screen. The header, the pill and the top bar all show this string. */
export function formatLangTag(l: CommandLangs): string {
  return `${l.input.toUpperCase()} → ${l.reply.toUpperCase()} · ${l.screen.toUpperCase()}`;
}

const SCRIPTS: Array<[RegExp, string]> = [
  [/[ಀ-೿]/g, 'kn'],
  [/[஀-௿]/g, 'ta'],
  [/[ఀ-౿]/g, 'te'],
  [/[ঀ-৿]/g, 'bn'],
  [/[઀-૿]/g, 'gu'],
  [/[਀-੿]/g, 'pa'],
  [/[ഀ-ൿ]/g, 'ml'],
  [/[଀-୿]/g, 'or'],
  [/[؀-ۿ]/g, 'ur'],
];
const DEVANAGARI_LANGS = new Set(['hi', 'mr', 'ne', 'sa', 'kok', 'mai', 'doi', 'brx']);
// Common Hindi words written in Latin letters (Hinglish). Two or more → the line is Hindi, not English.
const HINGLISH = new Set(['ka', 'ki', 'ke', 'ko', 'se', 'aur', 'wala', 'wali', 'abhi', 'kal', 'aaj', 'ji', 'bhai', 'paisa', 'rupaye', 'tha', 'thi', 'hua', 'gaya', 'diya']);
// One of these alone (a Hindi verb or question word) is enough: "ChainMind kholo" is Hindi.
const HINDI_STRONG = new Set(['hai', 'hain', 'hoon', 'hun', 'raha', 'rahi', 'rahe', 'mein', 'kya', 'kaun', 'kaunse', 'kitna', 'kitne', 'kitni', 'karo', 'kar', 'kholo', 'khol', 'dikhao', 'dikha', 'batao', 'bata', 'likho', 'bolo', 'suno', 'chahiye', 'haan', 'nahi', 'nahin', 'dijiye', 'kijiye', 'karoon', 'karun', 'diya', 'liya', 'baaki', 'hisaab']);


/**
 * The language a line is written in, from its script (and for Latin text, from Hinglish words).
 * `fallback` is used for an empty line, or to pick between languages that share a script (hi / mr).
 */
export function detectLineLang(text: string, fallback: string): string {
  const s = String(text || '');
  const deva = (s.match(/[ऀ-ॿ]/g) || []).length;
  let best = ''; let bestN = 0;
  for (const [re, code] of SCRIPTS) { const n = (s.match(re) || []).length; if (n > bestN) { best = code; bestN = n; } }
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  if (deva >= bestN && deva > 0 && deva >= latin / 3) return DEVANAGARI_LANGS.has(fallback) ? fallback : 'hi';
  if (bestN > 0 && bestN >= latin / 3) return best;
  if (latin === 0) return fallback;
  const words = s.toLowerCase().match(/[a-z]+/g) || [];
  const hits = words.filter((w) => HINGLISH.has(w)).length;
  const strong = words.filter((w) => HINDI_STRONG.has(w)).length;
  if (strong >= 1 || hits >= 2) return fallback === 'mr' ? 'mr' : 'hi';
  return 'en';
}

/**
 * Did Gemini open its reply in the wrong language? Looks at the first words of the spoken transcript.
 * 'wait' until there are 3 words (or a sentence end); 'wrong' when the reply language is not English but the
 * opening is English ("Opening the Promise Ledger…" before the Hindi line); otherwise 'ok'.
 */
export function languageLeadIn(spoken: string, reply: string, known: string[] = []): 'ok' | 'wrong' | 'wait' {
  if (!reply || reply === 'en') return 'ok';
  const s = String(spoken || '').trim();
  // The app's own code-made lines are already in the reply language ("Ravi ka order"): never flag them.
  const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const ns = norm(s);
  if (ns && known.some((l) => { const nl = norm(l); return !!nl && (ns.startsWith(nl.slice(0, 24)) || nl.startsWith(ns)); })) return 'ok';
  const firstSentence = s.split(/[.!?।…]/)[0] || '';
  const words = firstSentence.split(/\s+/).filter(Boolean);
  const ended = /[.!?।…]/.test(s);
  if (words.length < 3 && !ended) return 'wait';
  const head = words.slice(0, 6).join(' ');
  return detectLineLang(head, reply) === 'en' ? 'wrong' : 'ok';
}

/** Gemini-only: ONE tag for the one app language, in its own script ("EN", "हिं", "ಕನ್ನ", "मरा", "தமி"). */
export function appLangTag(code: string): string {
  const c = String(code || 'en').slice(0, 2).toLowerCase();
  return ({ en: 'EN', hi: 'हिं', kn: 'ಕನ್ನ', mr: 'मरा', ta: 'தமி' } as Record<string, string>)[c] || c.toUpperCase();
}
