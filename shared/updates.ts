// shared/updates.ts — "What are the updates?": at most 5 items, picked and worded by code (no model).
// The server counts the rows; this file only orders them and writes the sentences, so the spoken answer and the
// Updates panel always say the same thing. It never runs on its own: only when the owner asks.
import { recMoney } from './records.js';

export type UpdateKind = 'overdue' | 'due_soon' | 'at_risk' | 'confirm' | 'inbox';
export const UPDATE_ORDER: UpdateKind[] = ['overdue', 'due_soon', 'at_risk', 'confirm', 'inbox'];
export const UPDATES_MAX = 5;
export type UpdatesLang = 'en' | 'hi' | 'kn' | 'ta';

export interface UpdatesCounts {
  overdue: { count: number; amount: number; names: string[] };
  due: { today: number; tomorrow: number; names: string[] };
  at_risk: { count: number; names: string[] };
  confirm: { customers: number; workers: number };
  inbox: { voice_notes: number; bills: number };
}
export interface UpdateItem {
  kind: UpdateKind; count: number; text: string;
  /** Where a tap (or "open it") goes: a module id + an optional Records filter. */
  module: string; filter?: { tab?: string; status?: string };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const names2 = (ns: string[]) => [...new Set(ns)].slice(0, 2).join(', ');

export function updatesLang(text: string, fallback?: string | null): UpdatesLang {
  if (/[ಀ-೿]/.test(text)) return 'kn';
  if (/[஀-௿]/.test(text)) return 'ta';
  if (/[ऀ-ॿ]/.test(text)) return 'hi';
  if (/\b(kya|hai|hain|aaj|batao|koi|kuch|naya|khabar|chal raha)\b/i.test(text)) return 'hi';
  if (/\b(what|any|updates?|give|new|happening)\b/i.test(text)) return 'en';
  const f = String(fallback || '');
  return f.startsWith('kn') ? 'kn' : f.startsWith('ta') ? 'ta' : f.startsWith('en') ? 'en' : 'hi';
}

/** The sentence for one item, in the owner's language. Money and counts come in as numbers. */
export function updateLine(kind: UpdateKind, c: UpdatesCounts, lang: UpdatesLang): string {
  const m = recMoney;
  switch (kind) {
    case 'overdue': {
      const who = names2(c.overdue.names);
      if (lang === 'en') return `${plural(c.overdue.count, 'payment is', 'payments are')} overdue: ${m(c.overdue.amount)}${who ? ` (${who})` : ''}.`;
      if (lang === 'hi') return `${c.overdue.count} order ka ${m(c.overdue.amount)} der se baaki hai${who ? ` (${who})` : ''}.`;
      if (lang === 'kn') return `${c.overdue.count} ಆರ್ಡರ್‌ನ ${m(c.overdue.amount)} ಪಾವತಿ ತಡವಾಗಿದೆ${who ? ` (${who})` : ''}.`;
      return `${c.overdue.count} ஆர்டரின் ${m(c.overdue.amount)} பணம் தாமதமாக உள்ளது${who ? ` (${who})` : ''}.`;
    }
    case 'due_soon': {
      const { today: a, tomorrow: b } = c.due;
      if (lang === 'en') return [a ? `${plural(a, 'order', 'orders')} due today` : '', b ? `${plural(b, 'order', 'orders')} due tomorrow` : ''].filter(Boolean).join(', ') + '.';
      if (lang === 'hi') return [a ? `aaj ${a} order dene hain` : '', b ? `kal ${b} order dene hain` : ''].filter(Boolean).join(', ').replace(/^./, (x) => x.toUpperCase()) + '.';
      if (lang === 'kn') return [a ? `ಇಂದು ${a} ಆರ್ಡರ್ ಕೊಡಬೇಕು` : '', b ? `ನಾಳೆ ${b} ಆರ್ಡರ್ ಕೊಡಬೇಕು` : ''].filter(Boolean).join(', ') + '.';
      return [a ? `இன்று ${a} ஆர்டர் கொடுக்க வேண்டும்` : '', b ? `நாளை ${b} ஆர்டர் கொடுக்க வேண்டும்` : ''].filter(Boolean).join(', ') + '.';
    }
    case 'at_risk': {
      const n = c.at_risk.count;
      if (lang === 'en') return `${plural(n, 'order may be', 'orders may be')} late because a part is delayed.`;
      if (lang === 'hi') return `${n} order der se ho sakte hain, kyunki ek part late hai.`;
      if (lang === 'kn') return `ಒಂದು ಭಾಗ ತಡವಾಗಿರುವುದರಿಂದ ${n} ಆರ್ಡರ್ ತಡವಾಗಬಹುದು.`;
      return `ஒரு பாகம் தாமதமானதால் ${n} ஆர்டர் தாமதமாகலாம்.`;
    }
    case 'confirm': {
      const { customers: cu, workers: w } = c.confirm;
      if (lang === 'en') return [cu ? `${plural(cu, 'customer has', 'customers have')} not confirmed yet` : '', w ? `${plural(w, 'worker has', 'workers have')} not confirmed the week yet` : ''].filter(Boolean).join('; ') + '.';
      if (lang === 'hi') return [cu ? `${cu} grahak ki pushti baaki hai` : '', w ? `${w} karigar ki pushti baaki hai` : ''].filter(Boolean).join('; ').replace(/^./, (x) => x.toUpperCase()) + '.';
      if (lang === 'kn') return `${cu + w} ದೃಢೀಕರಣ ಇನ್ನೂ ಬಾಕಿ ಇದೆ.`;
      return `${cu + w} உறுதிப்படுத்தல் இன்னும் நிலுவையில் உள்ளது.`;
    }
    case 'inbox': {
      const { voice_notes: v, bills: b } = c.inbox;
      if (lang === 'en') return [v ? plural(v, 'voice note', 'voice notes') : '', b ? plural(b, 'bill', 'bills') : ''].filter(Boolean).join(' and ') + ' waiting for you.';
      if (lang === 'hi') return [v ? `${v} voice note` : '', b ? `${b} bill` : ''].filter(Boolean).join(' aur ') + (v + b === 1 ? ' aapka intezaar kar raha hai.' : ' aapka intezaar kar rahe hain.');
      if (lang === 'kn') return [v ? `${v} ವಾಯ್ಸ್ ನೋಟ್` : '', b ? `${b} ಬಿಲ್` : ''].filter(Boolean).join(' ಮತ್ತು ') + ' ನಿಮಗಾಗಿ ಕಾಯುತ್ತಿವೆ.';
      return [v ? `${v} குரல் செய்தி` : '', b ? `${b} பில்` : ''].filter(Boolean).join(' மற்றும் ') + ' உங்களுக்காக காத்திருக்கின்றன.';
    }
  }
}

const COUNT: Record<UpdateKind, (c: UpdatesCounts) => number> = {
  overdue: (c) => c.overdue.count, due_soon: (c) => c.due.today + c.due.tomorrow, at_risk: (c) => c.at_risk.count,
  confirm: (c) => c.confirm.customers + c.confirm.workers, inbox: (c) => c.inbox.voice_notes + c.inbox.bills,
};
const TARGET: Record<UpdateKind, (c: UpdatesCounts) => Pick<UpdateItem, 'module' | 'filter'>> = {
  overdue: () => ({ module: 'records', filter: { tab: 'orders', status: 'overdue' } }),
  due_soon: () => ({ module: 'records', filter: { tab: 'orders', status: 'due_soon' } }),
  at_risk: () => ({ module: 'futuresight' }),
  confirm: (c) => (c.confirm.customers ? { module: 'promise-ledger' } : { module: 'worker-wages' }),
  inbox: (c) => (c.inbox.voice_notes ? { module: 'awaaz-order' } : { module: 'bill-check' }),
};

/** Items with something in them, most urgent first, at most 5. */
export function pickUpdates(c: UpdatesCounts, lang: UpdatesLang): UpdateItem[] {
  return UPDATE_ORDER.filter((k) => COUNT[k](c) > 0).slice(0, UPDATES_MAX)
    .map((k) => ({ kind: k, count: COUNT[k](c), text: updateLine(k, c, lang), ...TARGET[k](c) }));
}

export const ALL_CLEAR: Record<UpdatesLang, string> = {
  en: 'Everything is okay.', hi: 'Sab theek hai.', kn: 'ಎಲ್ಲವೂ ಸರಿಯಾಗಿದೆ.', ta: 'எல்லாம் சரியாக உள்ளது.',
};
const HEAD: Record<UpdatesLang, (n: number) => string> = {
  en: (n) => `${plural(n, 'update', 'updates')}.`, hi: (n) => `${n} update.`, kn: (n) => `${n} ಅಪ್‌ಡೇಟ್.`, ta: (n) => `${n} அப்டேட்.`,
};
/** What is said: "3 updates. <item>. <item>. <item>." or "Everything is okay." */
export function updatesSpoken(items: UpdateItem[], lang: UpdatesLang): string {
  if (!items.length) return ALL_CLEAR[lang];
  return [HEAD[lang](items.length), ...items.map((i) => i.text)].join(' ');
}

// Phrases that ask for the briefing, per language. Question forms only, so "update the price" is not caught.
const ASK: RegExp[] = [
  /^\s*(the\s+)?updates?\s*[?.!]*\s*$/i,
  /\b(what('?s| are| is)\s+(the\s+)?(latest\s+)?(updates?|new)( today)?|any (new )?updates?|give me (the |today'?s )?updates?|today'?s updates?|what'?s happening( today)?)\b/i,
  /\b(kya (update|updates|naya|khabar|haal chaal) (hai|hain)|aaj (ka|ki|ke) (update|updates|khabar)|koi (naya )?update|kuch naya (hai|kya)|updates? (batao|bataiye|do|dikhao|sunao)|kya chal raha hai)\b/i,
  /(क्या अपडेट|अपडेट (बताओ|बताइए|दो|सुनाओ)|क्या खबर है|कोई अपडेट|क्या नया है|आज का अपडेट|आज की खबर)/,
  /(ಏನು ಅಪ್‌?ಡೇಟ್|ಅಪ್‌?ಡೇಟ್ ಏನು|ಏನು ಸುದ್ದಿ|ಏನು ಹೊಸದು|ಇವತ್ತಿನ ಅಪ್‌?ಡೇಟ್)/,
  /(என்ன அப்டேட்|அப்டேட் என்ன|என்ன செய்தி|என்ன புதுசு|இன்றைய அப்டேட்)/,
];
export function isUpdatesQuestion(text: string): boolean {
  const t = String(text || '').trim();
  if (!t || t.length > 80) return false;
  return ASK.some((r) => r.test(t));
}
