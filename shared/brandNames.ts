// Names that are never translated: the brand and every feature name. Screen translation (Gemini) and spoken
// replies keep them exactly as written ("Zubaan Command", never "Tongue Command").
import { COMMAND_FEATURES } from './commandText.js';

// The Hindi feature names stay protected too: Hindi text still uses them (the English UI shows the English names).
const FIXED = ['Zubaan', 'Zubaan Command', 'Gemini', 'haan', 'Hisaab', 'Panch', 'Phone Karega', 'Shop Window', ...COMMAND_FEATURES.map((f) => f.label.hi)];

export const DO_NOT_TRANSLATE: string[] = Array.from(new Set([
  ...FIXED,
  ...COMMAND_FEATURES.map((f) => f.label.en),
])).sort((a, b) => b.length - a.length);

/** Every protected name present in a source string is still present, unchanged, in its translation. */
export function namesKept(src: Record<string, string>, out: Record<string, unknown>): boolean {
  for (const [k, v] of Object.entries(src)) {
    const o = String(out?.[k] ?? '');
    for (const name of DO_NOT_TRANSLATE) if (v.includes(name) && !o.includes(name)) return false;
  }
  return true;
}
