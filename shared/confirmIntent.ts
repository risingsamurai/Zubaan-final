// shared/confirmIntent.ts — natural confirmation for a PENDING write (Zubaan Command). Hindi (Roman, Devanagari,
// Hinglish) and English, plus short yes/no words in every Command Center language (MULTI_YES / MULTI_NO; the
// Gemini classifier handles longer replies in any language). The classifier only labels the owner's reply to the read-back:
//   yes | no | change | unclear
// It can never create or edit a proposal. Code applies the gates: a yes counts only with confidence ≥ 0.85
// AND within 30 s of the read-back; anything else is asked again. "change" text is parsed by the existing
// correction flow and read back again. This file is the offline lexicon + the gates; the Gemini classifier
// (server/providers/geminiConfirm.ts) sees ONLY the proposal summary and the reply.
import { z } from 'zod';

export const CONFIRM_MIN_CONFIDENCE = 0.85;
export const CONFIRM_WINDOW_MS = 30_000;

export const ConfirmLabelSchema = z.object({
  intent: z.enum(['yes', 'no', 'change', 'unclear']),
  confidence: z.number().min(0).max(1),
  change_text: z.string().max(200).nullable().optional(),
});
export type ConfirmLabel = z.infer<typeof ConfirmLabelSchema>;

// Whole-reply phrases (after normalising). 50+ each.
export const YES_PHRASES = [
  'haan', 'han', 'haa', 'ha', 'haanji', 'haan ji', 'ha ji', 'ji haan', 'ji', 'haan haan', 'haan sahi hai', 'sahi hai', 'sahi', 'bilkul sahi',
  'theek hai', 'thik hai', 'theek', 'thik', 'bilkul', 'bilkul theek', 'kar do', 'kardo', 'kar dijiye', 'kar dena', 'haan kar do',
  'ho jaye', 'chalega', 'chalo theek hai', 'done', 'pakka', 'pakka hai', 'save karo', 'save kar do', 'likh do', 'likh lo', 'jama karo',
  'bhej do', 'haan bhej do', 'haan sahi hai bhej do', 'sahi hai bhej do', 'theek hai bhej do', 'haan karo', 'zaroor', 'ji bilkul',
  'yes', 'yeah', 'yep', 'yup', 'correct', 'right', 'perfect', 'ok', 'okay', 'okay done', 'go ahead', 'sure', 'confirm', 'confirmed',
  'yes please', 'do it', 'that is right', 'thats right', 'absolutely', 'fine', 'all good', 'save it', 'send it', 'yes send it',
  'हाँ', 'हां', 'हा', 'जी', 'जी हाँ', 'हाँ जी', 'सही है', 'हाँ सही है', 'ठीक है', 'बिल्कुल', 'कर दो', 'हाँ कर दो', 'भेज दो', 'पक्का', 'चलेगा',
];
export const NO_PHRASES = [
  'nahi', 'nahin', 'nai', 'na', 'naa', 'nahi ji', 'ji nahi', 'nahi nahi', 'mat karo', 'mat', 'mat kar', 'rehne do', 'rehne dijiye', 'chhodo',
  'chhod do', 'galat', 'galat hai', 'ye galat hai', 'sahi nahi hai', 'theek nahi hai', 'nahi chahiye', 'band karo', 'radd karo', 'radd',
  'cancel', 'cancel karo', 'cancel kar do', 'abhi nahi', 'mat bhejo', 'save mat karo', 'nahi karna', 'ruk jao', 'hatao', 'bilkul nahi',
  'no', 'nope', 'nah', 'wrong', 'not correct', 'incorrect', 'cancel it', 'dont', 'do not', 'stop', 'no thanks', 'not now', 'dont save',
  'dont send', 'never mind', 'nevermind', 'thats wrong', 'that is wrong', 'no no',
  'नहीं', 'नही', 'ना', 'मत करो', 'गलत है', 'गलत', 'रहने दो', 'रद्द करो', 'कैंसल', 'अभी नहीं', 'मत भेजो', 'नहीं नहीं',
];
/** Short yes / no words in the other Command Center languages (shared/commandLive.ts). Not reviewed by native speakers. */
export const MULTI_YES: Record<string, string[]> = {
  bn: ['হ্যাঁ', 'হ্যা', 'হাঁ', 'ঠিক আছে', 'ঠিক', 'আচ্ছা', 'হ্যাঁ ঠিক আছে', 'করে দাও'],
  mr: ['हो', 'होय', 'बरोबर', 'ठीक आहे', 'हो बरोबर', 'चालेल', 'कर', 'हो कर'],
  te: ['అవును', 'హా', 'సరే', 'ఔను', 'అవును సరే', 'సరిగ్గా ఉంది', 'చేయండి'],
  ta: ['ஆமா', 'ஆம்', 'ஆமாம்', 'சரி', 'ஆமாம் சரி', 'சரியா இருக்கு', 'செய்யுங்க'],
  gu: ['હા', 'હાં', 'બરાબર', 'ઠીક છે', 'હા બરાબર', 'કરી દો'],
  kn: ['ಹೌದು', 'ಹೂಂ', 'ಸರಿ', 'ಆಯ್ತು', 'ಹೌದು ಸರಿ', 'ಮಾಡಿ', 'ಓಕೆ'],
  ml: ['അതെ', 'ശരി', 'ഉവ്വ്', 'അതെ ശരി', 'ചെയ്യൂ'],
  or: ['ହଁ', 'ହଁ ଠିକ ଅଛି', 'ଠିକ ଅଛି', 'ଠିକ୍', 'କରିଦିଅ'],
  pa: ['ਹਾਂ', 'ਹਾਂਜੀ', 'ਠੀਕ ਹੈ', 'ਹਾਂ ਠੀਕ ਹੈ', 'ਕਰ ਦਿਓ', 'ਸਹੀ ਹੈ'],
  es: ['sí', 'si', 'vale', 'correcto', 'claro', 'de acuerdo', 'sí correcto'],
  fr: ['oui', 'd accord', 'c est bon', 'exact', 'oui c est ça', 'parfait'],
  ar: ['نعم', 'أيوه', 'ايوه', 'أجل', 'صح', 'تمام', 'موافق'],
  pt: ['sim', 'certo', 'isso', 'pode', 'correto', 'tá bom', 'ta bom'],
  ru: ['да', 'верно', 'правильно', 'хорошо', 'да верно', 'ладно'],
  de: ['richtig', 'genau', 'stimmt', 'ja genau', 'ja richtig', 'in ordnung'], // bare "ja" left out: in Hindi it means "go"
  ja: ['はい', 'そうです', 'ええ', 'はいそうです', 'お願いします', 'オーケー'],
  zh: ['是', '是的', '对', '对的', '好的', '好', '可以'],
};
export const MULTI_NO: Record<string, string[]> = {
  bn: ['না', 'না না', 'ভুল', 'বাতিল', 'করো না'],
  mr: ['नाही', 'नको', 'चूक', 'नाही नाही', 'रद्द कर'],
  te: ['కాదు', 'వద్దు', 'తప్పు', 'కాదు కాదు'],
  ta: ['இல்லை', 'வேண்டாம்', 'தப்பு', 'இல்ல'],
  gu: ['ના', 'નહીં', 'ખોટું', 'ના ના'],
  kn: ['ಇಲ್ಲ', 'ಬೇಡ', 'ತಪ್ಪು', 'ಇಲ್ಲ ಇಲ್ಲ'],
  ml: ['ഇല്ല', 'വേണ്ട', 'തെറ്റ്'],
  or: ['ନା', 'ନାହିଁ', 'ଭୁଲ'],
  pa: ['ਨਹੀਂ', 'ਨਾ', 'ਗਲਤ', 'ਨਹੀਂ ਨਹੀਂ'],
  es: ['no', 'no no', 'incorrecto', 'cancela', 'mal'],
  fr: ['non', 'non non', 'pas correct', 'annule', 'faux'],
  ar: ['لا', 'لأ', 'غلط', 'إلغاء'],
  pt: ['não', 'nao', 'errado', 'cancela'],
  ru: ['нет', 'неверно', 'отмена', 'нет нет'],
  de: ['nein', 'falsch', 'abbrechen', 'nein nein'],
  ja: ['いいえ', 'いや', '違います', 'ちがう'],
  zh: ['不', '不是', '不对', '错了', '取消'],
};
const YES_SET = new Set([...YES_PHRASES, ...Object.values(MULTI_YES).flat()]);
const NO_SET = new Set([...NO_PHRASES, ...Object.values(MULTI_NO).flat()]);
const MULTI_YES_LEAD = Object.values(MULTI_YES).flat().filter((w) => !/^[a-z ]+$/.test(w));
const MULTI_NO_LEAD = Object.values(MULTI_NO).flat().filter((w) => !/^[a-z ]+$/.test(w));
const leadOf = (t: string, words: string[]) => words.filter((w) => t === w || t.startsWith(`${w} `)).sort((a, b) => b.length - a.length)[0] || '';
const YES_LEAD = /^(haan|han|haa|haanji|ji haan|yes|yeah|ok|okay|theek hai|sahi hai|bilkul|हाँ|हां|जी हाँ|ठीक है|सही है)\b/;
const NO_LEAD = /^(nahi|nahin|nai|no|nope|galat|mat|cancel|नहीं|नही|गलत|मत)\b/;
// a number, a date or a field after "no" → a change ("nahi, 1800 karo", "no, advance 300", "nahi kal tak")
const CHANGE_HINT = /\d|\b(advance|total|baaki|balance|tareekh|date|kal|parson|parso|naam|name|delivery|karo|kar do|likho|sunday|monday|ravivar|somvar|hazaar|sau|सौ|हज़ार|कल)\b/;
// hedges and delays make a yes unclear ("haan haan, baad mein dekhenge", "haan par abhi nahi", "shayad")
const HEDGE = /\b(baad mein|baad me|dekhenge|dekhte hain|shayad|maybe|lekin|par abhi|but|later|sochna|soch ke|pata nahi|ruko zara|ek minute|abhi nahi|not sure|हो सकता|बाद में|शायद|देखेंगे)\b/;

export function normaliseReply(text: string): string {
  return String(text || '').toLowerCase().replace(/[.,!?।"'’。、，！？،¿¡]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Offline classifier: exact phrases, then leading yes/no with hedges and change hints. */
export function classifyReplyOffline(text: string): ConfirmLabel {
  const t = normaliseReply(text);
  if (!t) return { intent: 'unclear', confidence: 0 };
  const hedged = HEDGE.test(t);
  if (YES_SET.has(t) && !hedged) return { intent: 'yes', confidence: 0.97 };
  if (NO_SET.has(t)) return { intent: 'no', confidence: 0.97 };
  const multiNo = leadOf(t, MULTI_NO_LEAD);
  const multiYes = leadOf(t, MULTI_YES_LEAD);
  const yesLead = YES_LEAD.test(t) || Boolean(multiYes);
  const noLead = NO_LEAD.test(t) || Boolean(multiNo);
  if (noLead) {
    const rest = (NO_LEAD.test(t) ? t.replace(NO_LEAD, '') : t.slice(multiNo.length)).trim();
    if (rest && CHANGE_HINT.test(rest)) return { intent: 'change', confidence: 0.9, change_text: rest };
    if (hedged || yesLead) return { intent: 'unclear', confidence: 0.4 };
    return { intent: 'no', confidence: rest ? 0.86 : 0.95 };
  }
  if (yesLead) {
    if (hedged) return { intent: 'unclear', confidence: 0.4 };
    const rest = (YES_LEAD.test(t) ? t.replace(YES_LEAD, '') : t.slice(multiYes.length)).trim();
    if (!rest || YES_SET.has(rest)) return { intent: 'yes', confidence: 0.92 };
    // "haan par 500 nahi 600": a yes with a corrected number is a change, read back again
    if (/\d+\s*(nahi|नहीं|not|no)\s*,?\s*\d+/.test(rest) || (/^(par|lekin|but|पर|लेकिन)\b/.test(rest) && /\d/.test(rest))) return { intent: 'change', confidence: 0.88, change_text: rest.replace(/^(par|lekin|but|पर|लेकिन)\s*/, '') };
    if (/\b(nahi|no|mat|galat|नहीं)\b/.test(rest)) return { intent: 'unclear', confidence: 0.3 };
    if (CHANGE_HINT.test(rest) && /\d/.test(rest)) return { intent: 'change', confidence: 0.86, change_text: rest };
    return { intent: 'yes', confidence: 0.86 };
  }
  // no leading yes/no: a bare correction ("1800 karo", "advance 300") is a change; anything else is unclear
  if (/\d/.test(t) && CHANGE_HINT.test(t)) return { intent: 'change', confidence: 0.86, change_text: t };
  return { intent: 'unclear', confidence: 0.2 };
}

export type ConfirmDecision =
  | { action: 'confirm' }
  | { action: 'reject' }
  | { action: 'change'; text: string }
  | { action: 'ask_again'; reason: 'unclear' | 'low_confidence' | 'too_late' };

/** The code gates. readbackAt = when the read-back was produced (the proposal's created_at). */
export function decideConfirm(label: ConfirmLabel, readbackAt: number, now: number = Date.now()): ConfirmDecision {
  if (label.intent === 'no') return label.confidence >= 0.6 ? { action: 'reject' } : { action: 'ask_again', reason: 'low_confidence' };
  if (label.intent === 'change') return label.change_text ? { action: 'change', text: label.change_text } : { action: 'ask_again', reason: 'unclear' };
  if (label.intent === 'yes') {
    if (label.confidence < CONFIRM_MIN_CONFIDENCE) return { action: 'ask_again', reason: 'low_confidence' };
    if (now - readbackAt > CONFIRM_WINDOW_MS) return { action: 'ask_again', reason: 'too_late' };
    return { action: 'confirm' };
  }
  return { action: 'ask_again', reason: 'unclear' };
}

/** Exact whole-reply matches are decided locally without a model call (same as today's fast path). */
export function isExactConfirmPhrase(text: string): boolean {
  const t = normaliseReply(text);
  return YES_SET.has(t) || NO_SET.has(t);
}

// ── Gemini-only confirmation (Live tool report_owner_reply; no text-API call) ──
/** Extra short yes words heard in Live transcripts (romanised or native), added to every language's list. */
const LIVE_EXTRA_YES: string[] = [];
const ALL_YES = [...new Set([...YES_PHRASES, ...Object.values(MULTI_YES).flat(), ...LIVE_EXTRA_YES])].map((w) => normaliseReply(w)).filter(Boolean);

/** Does the reply contain a yes phrase from the code-side list (every enabled language), as whole words? */
export function containsYesPhrase(text: string): boolean {
  const t = ` ${normaliseReply(text)} `;
  if (!t.trim()) return false;
  return ALL_YES.some((w) => t.includes(` ${w} `));
}

export interface LiveOwnerReplyInput {
  /** What Gemini reported (report_owner_reply intent). Advisory only: code decides. */
  intent: string;
  /** A write proposal is waiting. */
  pending: boolean;
  /** When the read-back of that proposal finished being spoken (ms), or null if it was never spoken. */
  readbackSpokenAt: number | null;
  /** The reply text Gemini passed (or the latest transcript when it passed none). */
  reply: string;
  /** The latest owner input transcription from Live for this turn. */
  latestTranscript: string;
  now?: number;
}
export type LiveOwnerDecision = ConfirmDecision | { action: 'ignore'; reason: 'no_pending' | 'silence' };

/**
 * Gemini-only confirmation gate. A yes is accepted ONLY when: a proposal is pending, its read-back was spoken, the
 * reply is the latest owner transcription, it came within 30 s of the read-back, Gemini reported yes, AND the
 * transcription has a yes phrase from the code list. Everything else that is not a clear no/change is asked again.
 */
export function decideLiveOwnerReply(o: LiveOwnerReplyInput): LiveOwnerDecision {
  const now = o.now ?? Date.now();
  if (!o.pending) return { action: 'ignore', reason: 'no_pending' };
  const heard = normaliseReply(o.latestTranscript);
  if (!heard) return { action: 'ignore', reason: 'silence' };
  const reply = normaliseReply(o.reply || o.latestTranscript);
  // the reply must be the owner's latest words, not something Gemini made up or an older turn
  if (reply !== heard && !heard.includes(reply)) return { action: 'ask_again', reason: 'unclear' };
  const label = classifyReplyOffline(o.latestTranscript);
  if (label.intent === 'change' && label.change_text) return { action: 'change', text: label.change_text };
  if (label.intent === 'no') return { action: 'reject' };
  if (o.intent === 'yes' && label.intent === 'yes' && containsYesPhrase(o.latestTranscript)) {
    if (o.readbackSpokenAt == null) return { action: 'ask_again', reason: 'unclear' };
    if (now - o.readbackSpokenAt > CONFIRM_WINDOW_MS) return { action: 'ask_again', reason: 'too_late' };
    return { action: 'confirm' };
  }
  return { action: 'ask_again', reason: label.intent === 'yes' ? 'low_confidence' : 'unclear' };
}
