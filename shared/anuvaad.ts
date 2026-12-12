// shared/anuvaad.ts — Anuvaad (live translator): what code checks in every translation.
// Gemini translates; CODE pulls the numbers and dates out of what was said and checks that the
// numbers are still in the translation. A missing number is shown as a warning, never fixed silently.
// Relative dates ("kal", "Friday") are resolved by code (Asia/Kolkata) and shown to both people.
import { parseNumbers } from './numbers.js';
import { parseDates } from './dates.js';

export type AnuvaadLang = 'hi' | 'en' | 'kn' | 'mr';
export const ANUVAAD_LANGS: AnuvaadLang[] = ['hi', 'en', 'kn', 'mr'];
export const ANUVAAD_LOCALE: Record<AnuvaadLang, string> = { hi: 'hi-IN', en: 'en-IN', kn: 'kn-IN', mr: 'mr-IN' };

export interface AnuvaadCheck {
  /** Numbers code found in what was said (spoken words like "do hazaar" included for hi/en). */
  numbers: number[];
  /** Of those, the ones the translation does not contain. Non-empty means: show a warning. */
  missingNumbers: number[];
  /** Dates code resolved from what was said, ISO YYYY-MM-DD (IST). */
  dates: string[];
  ok: boolean;
}

// Kannada and Marathi digits written in their own scripts count as the same number.
const NATIVE_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4', '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9',
};

export function toAsciiDigits(s: string): string {
  return s.replace(/[०-९೦-೯]/g, (d) => NATIVE_DIGITS[d] || d);
}

/** Every number in a text: digit groups ("2,000", "38.5") plus hi/en number words. */
export function numbersIn(text: string): number[] {
  const t = toAsciiDigits(text);
  const out = new Set<number>();
  for (const m of t.match(/\d[\d,]*(?:\.\d+)?/g) || []) {
    const n = Number(m.replace(/,/g, ''));
    if (Number.isFinite(n)) out.add(n);
  }
  for (const n of parseNumbers(t)) if (Number.isFinite(n.value)) out.add(n.value);
  return [...out];
}

export function checkTranslation(source: string, translation: string, reference?: Date): AnuvaadCheck {
  const numbers = numbersIn(source).filter((n) => n !== 0);
  const inTranslation = new Set(numbersIn(translation));
  const missingNumbers = numbers.filter((n) => !inTranslation.has(n));
  const dates = [...new Set(parseDates(toAsciiDigits(source), reference).map((d) => d.date))];
  return { numbers, missingNumbers, dates, ok: missingNumbers.length === 0 };
}

export function isAnuvaadLang(x: unknown): x is AnuvaadLang {
  return typeof x === 'string' && (ANUVAAD_LANGS as string[]).includes(x);
}
