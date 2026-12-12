// shared/interpreter.ts — Do Zubaan, Ek Sauda: the counter interpreter (pure; no browser or server imports).
// Gemini translates each turn; CODE decides everything that matters: who spoke (by the language of the words, or the
// owner's tap), whether every number survived the translation, the deal terms (shared/deal.ts), the totals, the
// customer's read-back (templates below, never a model translation) and whether the customer said yes.
// Lines in languages other than Hindi and English are machine-written and unreviewed (INTERP_REVIEWED).
import { liveCmdLang, langByName, anyDigitsToAscii, groupDigits } from './commandLive.js';
import { numbersIn } from './anuvaad.js';
import type { DealFieldName } from './deal.js';

/** Customer languages the interpreter takes: the Indian languages Gemini Live lists, plus English. */
export const INTERP_LANGS = ['hi', 'en', 'ta', 'te', 'kn', 'mr', 'bn', 'gu', 'ml', 'pa', 'or'] as const;
export type InterpLang = (typeof INTERP_LANGS)[number];
/** Reviewed by a person: only these. Everything else shows the "unreviewed translation" badge. */
export const INTERP_REVIEWED: readonly string[] = ['hi', 'en'];

export function isInterpLang(x: unknown): x is InterpLang {
  return typeof x === 'string' && (INTERP_LANGS as readonly string[]).includes(x);
}
export function interpLangName(code: string): string { return liveCmdLang(code)?.name || code; }
export function interpLangNative(code: string): string { return liveCmdLang(code)?.native || code; }

// ── voice commands ──
export type InterpCommand =
  | { kind: 'start'; lang: InterpLang | null }
  | { kind: 'stop' }
  | { kind: 'set_lang'; lang: InterpLang }
  | { kind: 'make_deal' };

const clean = (s: string) => String(s || '').toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();

/** A language named anywhere in the words ("customer speaks Tamil", "Kannada customer", "grahak tamil bolta hai"). */
export function langNamedIn(text: string): InterpLang | null {
  const t = clean(text);
  for (const w of t.split(' ')) {
    const l = langByName(w);
    if (l && isInterpLang(l.code)) return l.code;
  }
  return null;
}

const START = /\b(start (the )?interpreter|interpreter (mode|shuru|chalu|on|start)|start interpreting|do zubaan|ek sauda|dubhashiya|dubhasiya|translator (mode|shuru)|interpret (for|karo))\b|^interpreter$/;
const STOP = /\b(stop (the )?interpreter|interpreter (band|stop|off|khatam|band karo)|end (the )?interpreter|interpreting band|dubhashiya band|stop interpreting)\b/;
const CUSTOMER_SPEAKS = /\b(customer|grahak|graahak)\b.*\b(speaks|bolta|bolti|bolte|language|bhasha)\b|\b(speaks|bolta|bolti)\b.*\bcustomer\b|\b\w+ customer\b/;
const CORRECT = /^(no|nahi|nahin|not)\b/;
const MAKE_DEAL = /\b(make (the )?deal|write (up )?the deal|draft the deal|sauda likho|sauda banao|deal banao|deal likho|deal bana do|sauda bana do)\b/;

/** active: the interpreter is on (then "no, Telugu" and "customer speaks Telugu" correct the language). */
export function parseInterpreterCommand(text: string, active = false): InterpCommand | null {
  const t = clean(text);
  if (!t) return null;
  if (STOP.test(t)) return { kind: 'stop' };
  if (active && MAKE_DEAL.test(t)) return { kind: 'make_deal' };
  const lang = langNamedIn(t);
  if (START.test(t)) return { kind: 'start', lang };
  if (lang && CUSTOMER_SPEAKS.test(t)) return active ? { kind: 'set_lang', lang } : { kind: 'start', lang };
  if (active && lang && CORRECT.test(t) && t.split(' ').length <= 4) return { kind: 'set_lang', lang };
  return null;
}

/** "okay, done" / "deal" / "pakka": a short turn that closes the haggle (checked on the owner-language text). */
const DEAL_CUE = /\b(deal|done|pakka|pakki|final|sauda pakka|baat pakki|theek hai done|ok done|okay done|chalo done|पक्का|डन|फाइनल)\b/;
export function isDealCue(text: string): boolean {
  const t = clean(text);
  return !!t && t.split(' ').length <= 6 && DEAL_CUE.test(t);
}

// ── who spoke ──
const SCRIPT_LANG: Array<[RegExp, InterpLang]> = [
  [/\p{Script=Tamil}/u, 'ta'], [/\p{Script=Telugu}/u, 'te'], [/\p{Script=Kannada}/u, 'kn'], [/\p{Script=Bengali}/u, 'bn'],
  [/\p{Script=Gujarati}/u, 'gu'], [/\p{Script=Malayalam}/u, 'ml'], [/\p{Script=Gurmukhi}/u, 'pa'], [/\p{Script=Oriya}/u, 'or'],
];
/** The language a text's script names for certain, or null (Latin and Devanagari are shared by several languages). */
export function scriptLang(text: string): InterpLang | null {
  for (const [re, code] of SCRIPT_LANG) if (re.test(text)) return code;
  return null;
}
const DEVA = /\p{Script=Devanagari}/u;
const SCRIPT_OF: Record<InterpLang, RegExp> = {
  hi: /\p{Script=Devanagari}/u, mr: /\p{Script=Devanagari}/u, en: /\p{Script=Latin}/u, ta: /\p{Script=Tamil}/u,
  te: /\p{Script=Telugu}/u, kn: /\p{Script=Kannada}/u, bn: /\p{Script=Bengali}/u, gu: /\p{Script=Gujarati}/u,
  ml: /\p{Script=Malayalam}/u, pa: /\p{Script=Gurmukhi}/u, or: /\p{Script=Oriya}/u,
};
/** True when most letters of a translation are in the target language's own script (wrong-script text is never shown or spoken). */
export function scriptFits(text: string, lang: string): boolean {
  const re = (SCRIPT_OF as Record<string, RegExp | undefined>)[lang];
  if (!re) return true;
  const letters = [...text].filter((ch) => /\p{L}/u.test(ch));
  if (!letters.length) return true; // digits only
  return letters.filter((ch) => re.test(ch)).length / letters.length >= 0.6;
}

export type InterpSpeaker = 'owner' | 'customer' | 'unclear';
/**
 * Who spoke, from the language of the words: the script first (code), then the model's language tag. Same language on
 * both sides, or nothing certain: 'unclear' unless the owner tapped who speaks next.
 */
export function attributeSpeaker(text: string, modelLang: string | null, owner: string, customer: string, tapped: 'owner' | 'customer' | null = null): InterpSpeaker {
  if (owner === customer) return tapped || 'unclear';
  const s = scriptLang(text);
  if (s) return s === owner ? 'owner' : s === customer ? 'customer' : tapped || 'unclear';
  // Devanagari: Hindi or Marathi; only certain when just one side uses that script
  const devaSide = (['hi', 'mr'] as string[]);
  if (DEVA.test(text)) {
    const o = devaSide.includes(owner); const c = devaSide.includes(customer);
    if (o && !c) return 'owner';
    if (c && !o) return 'customer';
  }
  if (tapped) return tapped;
  if (modelLang === owner) return 'owner';
  if (modelLang === customer) return 'customer';
  return 'unclear';
}

// ── number guard for a translation ──
export interface InterpNumberCheck { source: number[]; missing: number[]; extra: number[]; ok: boolean }
const digitNums = (t: string) => {
  const out = new Set<number>();
  for (const m of groupDigits(anyDigitsToAscii(t)).match(/\d[\d,]*(?:\.\d+)?/g) || []) {
    const n = Number(m.replace(/,/g, ''));
    if (Number.isFinite(n)) out.add(n);
  }
  return [...out];
};
/**
 * Every number in what was said (digits in any script, and Hindi/English number words) must be in the translation,
 * and the translation must not bring a digit that was never said. Zero is ignored.
 */
export function checkInterpNumbers(source: string, translation: string): InterpNumberCheck {
  const src = [...new Set([...numbersIn(groupDigits(anyDigitsToAscii(source))), ...digitNums(source)])].filter((n) => n !== 0);
  const tr = new Set([...numbersIn(groupDigits(anyDigitsToAscii(translation))), ...digitNums(translation)]);
  const srcSet = new Set(src);
  // a "1" said only as a word (ek / एक / one) is often an article ("ek shirt"): its absence alone is not a mismatch
  const oneAsWord = !digitNums(source).includes(1);
  const missing = src.filter((n) => !tr.has(n) && !(n === 1 && oneAsWord));
  // numbersIn keeps the money figure over a small count ("Four kurtas for 2800" → 2800): a digit the translation
  // writes for a count that was said as a word ("four" → 4) is not new
  const wordNums = new Set(source.split(/[\s,.;:!?।]+/).filter((w) => w && !/\d/.test(anyDigitsToAscii(w))).flatMap((w) => numbersIn(w.toLowerCase())));
  const extra = digitNums(translation).filter((n) => n !== 0 && !srcSet.has(n) && !wordNums.has(n));
  return { source: src, missing, extra, ok: !missing.length && !extra.length };
}

// ── the customer's yes / no (code lexicon per language; short replies only) ──
const YES_WORDS: Record<InterpLang, string[]> = {
  hi: ['haan', 'han', 'haa', 'haanji', 'haan ji', 'ji haan', 'ji', 'theek hai', 'sahi hai', 'हाँ', 'हां', 'हा', 'जी', 'जी हाँ', 'ठीक है', 'सही है'],
  en: ['yes', 'yeah', 'yep', 'ok', 'okay', 'correct', 'right', 'sure', 'yes it is'],
  ta: ['aamaa', 'aama', 'aamam', 'aamaam', 'sari', 'seri', 'ஆமா', 'ஆமாம்', 'சரி', 'சரிதான்'],
  te: ['avunu', 'avnu', 'sare', 'అవును', 'సరే', 'సరి'],
  kn: ['haudu', 'howdu', 'sari', 'ಹೌದು', 'ಸರಿ', 'ಹೌದು ಸರಿ'],
  mr: ['ho', 'hoy', 'hoye', 'barobar', 'हो', 'होय', 'बरोबर'],
  bn: ['hya', 'hyan', 'ha', 'haan', 'thik ache', 'হ্যাঁ', 'হ্যা', 'হাঁ', 'ঠিক আছে'],
  gu: ['ha', 'haa', 'barabar', 'હા', 'બરાબર'],
  ml: ['athe', 'sheri', 'shari', 'അതെ', 'ശരി'],
  pa: ['haan', 'ha', 'ji', 'theek hai', 'ਹਾਂ', 'ਜੀ', 'ਠੀਕ ਹੈ'],
  or: ['ha', 'haan', 'hau', 'thik achhi', 'ହଁ', 'ହଁ ଠିକ୍', 'ଠିକ୍ ଅଛି'],
};
const NO_WORDS: Record<InterpLang, string[]> = {
  hi: ['nahi', 'nahin', 'na', 'galat', 'नहीं', 'ना', 'गलत'],
  en: ['no', 'nope', 'not', 'wrong'],
  ta: ['illa', 'illai', 'vendam', 'இல்லை', 'இல்ல', 'வேண்டாம்'],
  te: ['ledu', 'kaadu', 'vaddu', 'లేదు', 'కాదు', 'వద్దు'],
  kn: ['illa', 'beda', 'ಇಲ್ಲ', 'ಬೇಡ'],
  mr: ['nahi', 'nako', 'नाही', 'नको'],
  bn: ['na', 'naa', 'না'],
  gu: ['na', 'nahi', 'ના', 'નહીં'],
  ml: ['alla', 'illa', 'വേണ്ട', 'ഇല്ല', 'അല്ല'],
  pa: ['nahi', 'nahin', 'ਨਹੀਂ'],
  or: ['na', 'nahin', 'ନା', 'ନାହିଁ'],
};
const words = (t: string) => clean(t).normalize('NFC').split(' ').filter(Boolean);
function hasPhrase(text: string, list: string[]): boolean {
  const w = ` ${words(text).join(' ')} `;
  return list.some((p) => w.includes(` ${p.normalize('NFC').toLowerCase()} `));
}
/** A clear yes in the customer's own language (or English): at most 4 words, a yes word and no "no" word. */
export function customerReply(text: string, lang: string): 'yes' | 'no' | 'unclear' {
  if (!isInterpLang(lang)) return 'unclear';
  if (!words(text).length || words(text).length > 4) return 'unclear';
  const yes = [...YES_WORDS[lang], ...(lang === 'en' ? [] : YES_WORDS.en)];
  const no = [...NO_WORDS[lang], ...(lang === 'en' ? [] : NO_WORDS.en)];
  const y = hasPhrase(text, yes); const n = hasPhrase(text, no);
  if (y && !n) return 'yes';
  if (n && !y) return 'no';
  return 'unclear';
}
/** The customer's yes counts only within this many ms of the end of the customer read-back. */
export const CUSTOMER_YES_WINDOW_MS = 30_000;
export function customerYesInWindow(readbackEndedAt: number | null, now: number): boolean {
  return readbackEndedAt != null && now >= readbackEndedAt && now - readbackEndedAt <= CUSTOMER_YES_WINDOW_MS;
}

// ── lines for the customer, in the customer's language (templates; money and dates by code) ──
interface CustomerLines { consent: string; total: string; advance: string; balance: string; delivery: string; rupees: string; ask: string; name: string; advanceQ: string; repeat: string; confirmed: string; declined: string; greet: string; link: string; noLink: string; order: string }
export const CUSTOMER_LINES: Record<InterpLang, CustomerLines> = {
  hi: { consent: 'Yeh baatcheet anuvaad ho rahi hai. Sauda hua to dono taraf se pakka kiya jaayega aur dono ke liye save hoga.', total: 'Kul', advance: 'Advance', balance: 'Baaki', delivery: 'Delivery', rupees: 'rupaye', ask: 'Sahi hai? Haan boliye.', name: 'Aapka naam kya hai?', advanceQ: 'Advance kitna denge?', repeat: 'Ek baar phir boliye.', confirmed: 'Dhanyavaad, aapki haan likh li.', declined: 'Theek hai, dukaandar se baat kijiye.', greet: 'Namaste {name} ji, {shop} se.', link: 'Kripya dekhein aur yahan bolkar jawab dein: {link}', noLink: 'Kuch alag ho to yahin jawab dein.', order: 'Aapka order' },
  en: { consent: 'This talk is being translated. If we agree on a deal, we both confirm it and it is saved for both of us.', total: 'Total', advance: 'Advance', balance: 'Balance', delivery: 'Delivery', rupees: 'rupees', ask: 'Is this right? Please say yes.', name: 'What is your name?', advanceQ: 'How much advance are you paying?', repeat: 'Please say that again.', confirmed: 'Thank you, your yes is noted.', declined: 'Okay, please talk to the shop owner.', greet: 'Namaste {name}, this is {shop}.', link: 'Please check it and reply by voice here: {link}', noLink: 'Please reply here if anything is different.', order: 'Your order' },
  ta: { consent: 'இந்த உரையாடல் மொழிபெயர்க்கப்படுகிறது. ஒப்பந்தம் ஆனால், இருவரும் உறுதி செய்வோம், அது இருவருக்கும் சேமிக்கப்படும்.', total: 'மொத்தம்', advance: 'முன்பணம்', balance: 'மீதி', delivery: 'டெலிவரி', rupees: 'ரூபாய்', ask: 'சரியா? ஆமாம் என்று சொல்லுங்கள்.', name: 'உங்கள் பெயர் என்ன?', advanceQ: 'எவ்வளவு முன்பணம் தருவீர்கள்?', repeat: 'மீண்டும் ஒருமுறை சொல்லுங்கள்.', confirmed: 'நன்றி, உங்கள் ஒப்புதல் பதிவாகியது.', declined: 'சரி, கடைக்காரரிடம் பேசுங்கள்.', greet: 'வணக்கம் {name}, {shop} இலிருந்து.', link: 'சரிபார்த்து இங்கே குரலில் பதில் சொல்லுங்கள்: {link}', noLink: 'ஏதாவது வேறுபட்டால் இங்கே பதில் சொல்லுங்கள்.', order: 'உங்கள் ஆர்டர்' },
  te: { consent: 'ఈ సంభాషణ అనువదించబడుతోంది. ఒప్పందం అయితే, ఇద్దరం నిర్ధారిస్తాం, అది ఇద్దరికీ సేవ్ అవుతుంది.', total: 'మొత్తం', advance: 'అడ్వాన్స్', balance: 'బాకీ', delivery: 'డెలివరీ', rupees: 'రూపాయలు', ask: 'సరేనా? అవును అని చెప్పండి.', name: 'మీ పేరు ఏమిటి?', advanceQ: 'ఎంత అడ్వాన్స్ ఇస్తారు?', repeat: 'మళ్ళీ ఒకసారి చెప్పండి.', confirmed: 'ధన్యవాదాలు, మీ అంగీకారం నమోదైంది.', declined: 'సరే, షాప్ యజమానితో మాట్లాడండి.', greet: 'నమస్తే {name}, {shop} నుండి.', link: 'దయచేసి చూసి ఇక్కడ మాటలతో జవాబు ఇవ్వండి: {link}', noLink: 'ఏదైనా తేడా ఉంటే ఇక్కడ జవాబు ఇవ్వండి.', order: 'మీ ఆర్డర్' },
  kn: { consent: 'ಈ ಮಾತುಕತೆ ಅನುವಾದವಾಗುತ್ತಿದೆ. ಒಪ್ಪಂದವಾದರೆ ಇಬ್ಬರೂ ದೃಢಪಡಿಸುತ್ತೇವೆ, ಅದು ಇಬ್ಬರಿಗೂ ಉಳಿಯುತ್ತದೆ.', total: 'ಒಟ್ಟು', advance: 'ಮುಂಗಡ', balance: 'ಬಾಕಿ', delivery: 'ಡೆಲಿವರಿ', rupees: 'ರೂಪಾಯಿ', ask: 'ಸರಿಯೇ? ಹೌದು ಎಂದು ಹೇಳಿ.', name: 'ನಿಮ್ಮ ಹೆಸರು ಏನು?', advanceQ: 'ಎಷ್ಟು ಮುಂಗಡ ಕೊಡುತ್ತೀರಿ?', repeat: 'ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.', confirmed: 'ಧನ್ಯವಾದ, ನಿಮ್ಮ ಒಪ್ಪಿಗೆ ದಾಖಲಾಯಿತು.', declined: 'ಸರಿ, ಅಂಗಡಿಯವರೊಂದಿಗೆ ಮಾತನಾಡಿ.', greet: 'ನಮಸ್ಕಾರ {name}, {shop} ಇಂದ.', link: 'ದಯವಿಟ್ಟು ನೋಡಿ ಇಲ್ಲಿ ಮಾತಿನಲ್ಲಿ ಉತ್ತರಿಸಿ: {link}', noLink: 'ಏನಾದರೂ ಬೇರೆ ಇದ್ದರೆ ಇಲ್ಲೇ ಉತ್ತರಿಸಿ.', order: 'ನಿಮ್ಮ ಆರ್ಡರ್' },
  mr: { consent: 'हे बोलणे भाषांतरित होत आहे. सौदा झाला तर दोघेही पक्का करू आणि तो दोघांसाठी जतन होईल.', total: 'एकूण', advance: 'आगाऊ', balance: 'बाकी', delivery: 'डिलिव्हरी', rupees: 'रुपये', ask: 'बरोबर आहे का? हो म्हणा.', name: 'तुमचं नाव काय?', advanceQ: 'किती आगाऊ देणार?', repeat: 'पुन्हा एकदा सांगा.', confirmed: 'धन्यवाद, तुमचं हो नोंदवलं.', declined: 'ठीक आहे, दुकानदाराशी बोला.', greet: 'नमस्कार {name}, {shop} कडून.', link: 'कृपया पाहा आणि इथे बोलून उत्तर द्या: {link}', noLink: 'काही वेगळं असेल तर इथे उत्तर द्या.', order: 'तुमची ऑर्डर' },
  bn: { consent: 'এই কথাবার্তা অনুবাদ করা হচ্ছে। চুক্তি হলে দুজনেই নিশ্চিত করব, আর তা দুজনের জন্য সংরক্ষিত হবে।', total: 'মোট', advance: 'অগ্রিম', balance: 'বাকি', delivery: 'ডেলিভারি', rupees: 'টাকা', ask: 'ঠিক আছে? হ্যাঁ বলুন।', name: 'আপনার নাম কী?', advanceQ: 'কত অগ্রিম দেবেন?', repeat: 'আরেকবার বলুন।', confirmed: 'ধন্যবাদ, আপনার সম্মতি লেখা হলো।', declined: 'ঠিক আছে, দোকানদারের সাথে কথা বলুন।', greet: 'নমস্কার {name}, {shop} থেকে।', link: 'দয়া করে দেখে এখানে বলে উত্তর দিন: {link}', noLink: 'কিছু আলাদা হলে এখানে উত্তর দিন।', order: 'আপনার অর্ডার' },
  gu: { consent: 'આ વાતચીતનો અનુવાદ થઈ રહ્યો છે. સોદો થાય તો બંને પાકો કરીશું અને તે બંને માટે સાચવાશે.', total: 'કુલ', advance: 'એડવાન્સ', balance: 'બાકી', delivery: 'ડિલિવરી', rupees: 'રૂપિયા', ask: 'બરાબર છે? હા કહો.', name: 'તમારું નામ શું છે?', advanceQ: 'કેટલું એડવાન્સ આપશો?', repeat: 'ફરી એક વાર કહો.', confirmed: 'આભાર, તમારી હા નોંધાઈ.', declined: 'સારું, દુકાનદાર સાથે વાત કરો.', greet: 'નમસ્તે {name}, {shop} તરફથી.', link: 'કૃપા કરી જુઓ અને અહીં બોલીને જવાબ આપો: {link}', noLink: 'કંઈ અલગ હોય તો અહીં જવાબ આપો.', order: 'તમારો ઓર્ડર' },
  ml: { consent: 'ഈ സംഭാഷണം വിവർത്തനം ചെയ്യുന്നു. ഇടപാട് ഉറപ്പായാൽ രണ്ടുപേരും സ്ഥിരീകരിക്കും, അത് രണ്ടുപേർക്കും സൂക്ഷിക്കും.', total: 'ആകെ', advance: 'അഡ്വാൻസ്', balance: 'ബാക്കി', delivery: 'ഡെലിവറി', rupees: 'രൂപ', ask: 'ശരിയാണോ? അതെ എന്ന് പറയൂ.', name: 'നിങ്ങളുടെ പേര് എന്താണ്?', advanceQ: 'എത്ര അഡ്വാൻസ് തരും?', repeat: 'ഒന്നുകൂടി പറയൂ.', confirmed: 'നന്ദി, നിങ്ങളുടെ സമ്മതം രേഖപ്പെടുത്തി.', declined: 'ശരി, കടയുടമയോട് സംസാരിക്കൂ.', greet: 'നമസ്കാരം {name}, {shop} ൽ നിന്ന്.', link: 'ദയവായി നോക്കി ഇവിടെ സംസാരിച്ച് മറുപടി നൽകൂ: {link}', noLink: 'എന്തെങ്കിലും വ്യത്യാസമുണ്ടെങ്കിൽ ഇവിടെ മറുപടി നൽകൂ.', order: 'നിങ്ങളുടെ ഓർഡർ' },
  pa: { consent: 'ਇਹ ਗੱਲਬਾਤ ਅਨੁਵਾਦ ਹੋ ਰਹੀ ਹੈ। ਸੌਦਾ ਹੋਇਆ ਤਾਂ ਦੋਵੇਂ ਪੱਕਾ ਕਰਾਂਗੇ ਅਤੇ ਇਹ ਦੋਵਾਂ ਲਈ ਸੰਭਾਲਿਆ ਜਾਵੇਗਾ।', total: 'ਕੁੱਲ', advance: 'ਐਡਵਾਂਸ', balance: 'ਬਾਕੀ', delivery: 'ਡਿਲੀਵਰੀ', rupees: 'ਰੁਪਏ', ask: 'ਠੀਕ ਹੈ? ਹਾਂ ਕਹੋ।', name: 'ਤੁਹਾਡਾ ਨਾਮ ਕੀ ਹੈ?', advanceQ: 'ਕਿੰਨਾ ਐਡਵਾਂਸ ਦਿਓਗੇ?', repeat: 'ਇੱਕ ਵਾਰ ਫਿਰ ਕਹੋ।', confirmed: 'ਧੰਨਵਾਦ, ਤੁਹਾਡੀ ਹਾਂ ਲਿਖ ਲਈ।', declined: 'ਠੀਕ ਹੈ, ਦੁਕਾਨਦਾਰ ਨਾਲ ਗੱਲ ਕਰੋ।', greet: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ {name}, {shop} ਵੱਲੋਂ।', link: 'ਕਿਰਪਾ ਕਰਕੇ ਵੇਖੋ ਅਤੇ ਇੱਥੇ ਬੋਲ ਕੇ ਜਵਾਬ ਦਿਓ: {link}', noLink: 'ਕੁਝ ਵੱਖਰਾ ਹੋਵੇ ਤਾਂ ਇੱਥੇ ਜਵਾਬ ਦਿਓ।', order: 'ਤੁਹਾਡਾ ਆਰਡਰ' },
  or: { consent: 'ଏହି କଥାବାର୍ତ୍ତା ଅନୁବାଦ ହେଉଛି। ବୁଝାମଣା ହେଲେ ଦୁହେଁ ନିଶ୍ଚିତ କରିବା, ଏବଂ ଏହା ଦୁହିଁଙ୍କ ପାଇଁ ସଂରକ୍ଷିତ ହେବ।', total: 'ମୋଟ', advance: 'ଅଗ୍ରିମ', balance: 'ବାକି', delivery: 'ଡେଲିଭରି', rupees: 'ଟଙ୍କା', ask: 'ଠିକ୍ ଅଛି କି? ହଁ କୁହନ୍ତୁ।', name: 'ଆପଣଙ୍କ ନାମ କଣ?', advanceQ: 'କେତେ ଅଗ୍ରିମ ଦେବେ?', repeat: 'ଆଉ ଥରେ କୁହନ୍ତୁ।', confirmed: 'ଧନ୍ୟବାଦ, ଆପଣଙ୍କ ହଁ ଲେଖାଗଲା।', declined: 'ଠିକ୍ ଅଛି, ଦୋକାନୀଙ୍କ ସହ କଥା ହୁଅନ୍ତୁ।', greet: 'ନମସ୍କାର {name}, {shop} ରୁ।', link: 'ଦୟାକରି ଦେଖନ୍ତୁ ଏବଂ ଏଠାରେ କହି ଉତ୍ତର ଦିଅନ୍ତୁ: {link}', noLink: 'କିଛି ଅଲଗା ଥିଲେ ଏଠାରେ ଉତ୍ତର ଦିଅନ୍ତୁ।', order: 'ଆପଣଙ୍କ ଅର୍ଡର' },
};
export function customerLine(lang: string, key: keyof CustomerLines, vars: Record<string, string> = {}): string {
  const L = CUSTOMER_LINES[isInterpLang(lang) ? lang : 'en'];
  return L[key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

const inr = (n: number) => Math.round(Number(n) || 0).toLocaleString('en-IN');
/** "2026-12-20" → "20/12/2026": digits only, so the number guard can check it in any language. */
export function numericDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${Number(m[3])}/${Number(m[2])}/${m[1]}` : '';
}

export interface CounterTerms { customer_name: string; item: string; total_amount: number; advance_paid: number; balance: number; delivery_date: string | null }
/** The read-back for the customer, in the customer's language, from the code-computed terms. */
export function customerReadback(lang: string, p: CounterTerms): string {
  const L = CUSTOMER_LINES[isInterpLang(lang) ? lang : 'en'];
  const parts = [
    `${p.customer_name}. ${p.item}.`,
    `${L.total} ${inr(p.total_amount)} ${L.rupees}.`,
    `${L.advance} ${inr(p.advance_paid)} ${L.rupees}.`,
    `${L.balance} ${inr(p.balance)} ${L.rupees}.`,
    p.delivery_date ? `${L.delivery} ${numericDate(p.delivery_date)}.` : '',
    L.ask,
  ];
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

/** Which side a missing deal field is asked of: the customer gives the name and the advance; the owner the rest. */
export function questionParty(field: DealFieldName): 'owner' | 'customer' {
  return field === 'customer' || field === 'advance' ? 'customer' : 'owner';
}
/** The question to the customer, in the customer's language (template). */
export function customerQuestion(lang: string, field: DealFieldName): string {
  return customerLine(lang, field === 'customer' ? 'name' : field === 'advance' ? 'advanceQ' : 'repeat');
}
/** "My name is Meena" / "Mera naam Meena hai" → "Meena" (the customer's answer to the name question). */
export function nameFromAnswer(text: string): string {
  return String(text || '').replace(/[.,!?।]/g, ' ')
    .replace(/^\s*(my name is|my name's|i am|i'm|this is|name is|mera naam|meraa naam|mera nam|naam|main)\s+/i, '')
    .replace(/\s+(hai|hoon|hu|he|ji)\s*$/i, '').replace(/\s+/g, ' ').trim();
}

// ── lines for the owner (owner language: Hindi in Roman script, or English) ──
export type InterpOwnerKey = 'started' | 'detected' | 'langSet' | 'stopped' | 'whoSaid' | 'numberFail' | 'translateFail' | 'noModel' | 'drafting' | 'askOwner' | 'readbackOwner' | 'customerConfirmed' | 'customerDeclined' | 'waitCustomer' | 'saved' | 'notSaved' | 'sameLang' | 'notDeal';
const OWNER_LINES: Record<'hi' | 'en', Record<InterpOwnerKey, string>> = {
  hi: {
    started: 'Interpreter shuru. Grahak ki bhasha: {lang}.',
    detected: 'Grahak ki bhasha {lang} lagi. Galat ho to boliye "nahi, Telugu".',
    langSet: 'Theek hai, grahak ki bhasha {lang}.',
    stopped: 'Interpreter band.',
    whoSaid: 'Yeh kisne kaha? Dukaandar ya Grahak dabaiye.',
    numberFail: 'Anuvaad mein ek number badal gaya. Kripya phir se boliye.',
    translateFail: 'Anuvaad nahi mila. Kripya phir se boliye.',
    noModel: 'Abhi anuvaad nahi ho sakta: Gemini nahi mila.',
    drafting: 'Sauda likh rahi hoon.',
    askOwner: '{q}',
    readbackOwner: '{line}',
    customerConfirmed: 'Grahak ne haan kaha.',
    customerDeclined: 'Grahak ne haan nahi kaha.',
    waitCustomer: 'Grahak ki haan ka intezaar hai.',
    saved: 'Sauda save ho gaya.',
    notSaved: 'Kuch save nahi hua.',
    sameLang: 'Dono ki bhasha ek hai: anuvaad nahi chahiye; bolne wale ko dabaiye.',
    notDeal: 'Abhi sauda poora nahi hai.',
  },
  en: {
    started: 'Interpreter on. Customer language: {lang}.',
    detected: 'The customer seems to speak {lang}. If not, say "no, Telugu".',
    langSet: 'Okay, the customer speaks {lang}.',
    stopped: 'Interpreter off.',
    whoSaid: 'Who said that? Tap Owner or Customer.',
    numberFail: 'The translation changed a number. Please say it again.',
    translateFail: 'No translation came back. Please say it again.',
    noModel: 'Cannot interpret right now: Gemini is not reachable.',
    drafting: 'Writing up the deal.',
    askOwner: '{q}',
    readbackOwner: '{line}',
    customerConfirmed: 'The customer said yes.',
    customerDeclined: 'The customer did not say yes.',
    waitCustomer: 'Waiting for the customer\'s yes.',
    saved: 'The deal is saved.',
    notSaved: 'Nothing was saved.',
    sameLang: 'You both speak the same language: no translation needed; tap who is speaking.',
    notDeal: 'The deal is not complete yet.',
  },
};
export function interpOwnerLine(lang: string | null | undefined, key: InterpOwnerKey, vars: Record<string, string> = {}): string {
  const L = OWNER_LINES[String(lang || '').startsWith('en') ? 'en' : 'hi'];
  return L[key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}
/** The pill's state line: "INTERPRETER · HI ⇄ TA". */
export function interpreterPillLabel(owner: string, customer: string): string {
  return `INTERPRETER · ${String(owner).toUpperCase()} ⇄ ${String(customer).toUpperCase()}`;
}
