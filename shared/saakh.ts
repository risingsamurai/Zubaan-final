// shared/saakh.ts — "Saakh": a record of the shop's spoken-and-confirmed business, for a loan conversation.
// Pure: voice phrases (en/hi/kn/mr), the period, and the fixed wording. Numbers are computed by the server.
import type { VoiceAckLang } from './i18n.js';

export type SaakhCommand =
  | { kind: 'open'; months?: number }
  | { kind: 'months'; months: number }
  | { kind: 'lang'; lang: 'en' | 'hi' | 'kn' | 'mr' }
  | { kind: 'share' }
  | { kind: 'revoke' }
  | { kind: 'print' }
  | { kind: 'read' };

export const SAAKH_DEFAULT_MONTHS = 6;
export const SAAKH_MAX_MONTHS = 24;
export const SAAKH_SHARE_DAYS = 7;

const norm = (s: string) => s.toLowerCase().replace(/[?.,!।]/g, ' ').replace(/\s+/g, ' ').trim();

const NUM_WORDS: Record<string, number> = {
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, baarah: 12,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'छः': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'बारह': 12,
  'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5, 'ಆರು': 6, 'ಏಳು': 7, 'ಎಂಟು': 8, 'ಒಂಬತ್ತು': 9, 'ಹತ್ತು': 10, 'ಹನ್ನೆರಡು': 12,
  'दोन': 2, 'पाच': 5, 'सहा': 6, 'नऊ': 9, 'बारा': 12,
};
const DEV_DIGITS = '०१२३४५६७८९';
const KN_DIGITS = '೦೧೨೩೪೫೬೭೮೯';
function asciiDigits(s: string): string {
  return s.replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d))).replace(/[೦-೯]/g, (d) => String(KN_DIGITS.indexOf(d)));
}

const MONTH_WORD = '(?:mahine|mahina|mahino|months?|महीने|महीना|महीनों|ತಿಂಗಳು|ತಿಂಗಳ|महिने|महिन्यां|महिन्यांचा|महिन्याचा)';
const LAST_WORD = '(?:pichle|pichhle|last|past|पिछले|ಕಳೆದ|मागील|मागच्या|गेल्या)';

/** "pichle 3 mahine", "last three months", "ಕಳೆದ ಮೂರು ತಿಂಗಳು", "मागील ३ महिने" -> 3 (1..24), else null. */
export function parseSaakhMonths(text: string): number | null {
  const t = asciiDigits(norm(text));
  const m = t.match(new RegExp(`(?:${LAST_WORD} )?(\\S+) ${MONTH_WORD}`));
  if (!m) return null;
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : NUM_WORDS[m[1]];
  if (!n || n < 1 || n > SAAKH_MAX_MONTHS) return null;
  return n;
}

const OPEN = [
  /\bloan ke liye (?:mera |meri |apna )?(?:record|hisaab|report|saakh)\b/,
  /\bsaakh(?: report)?(?: banao| dikhao| kholo)?$/, /\bsaakh\b.*\b(?:banao|dikhao|kholo|report)\b/, /^saakh$/,
  /\bmera (?:record|business record) banao\b/, /\bmeri saakh\b/,
  /मेरा रिकॉर्ड बनाओ/, /लोन के लिए .*रिकॉर्ड/, /साख(?: रिपोर्ट)?/,
  /\b(?:make|build|show) (?:my )?(?:loan|business) record\b/, /\bloan record\b/, /\bsaakh report\b/, /\b(?:open |show )?(?:the |my )?(?:shop )?credit report\b/,
  /ನನ್ನ ದಾಖಲೆ (?:ಮಾಡಿ|ತೋರಿಸಿ)/, /ಸಾಲಕ್ಕಾಗಿ .*ದಾಖಲೆ/, /ಸಾಖ್/,
  /माझा रेकॉर्ड (?:बनवा|दाखवा)/, /कर्जासाठी .*रेकॉर्ड/, /साख अहवाल/,
];

/** Commands about the Saakh report. `onSaakh` = the Saakh screen is open (then short commands apply). */
export function detectSaakhCommand(text: string, onSaakh = false): SaakhCommand | null {
  const t = norm(text);
  if (!t) return null;
  if (OPEN.some((r) => r.test(t))) {
    const months = parseSaakhMonths(t);
    return months ? { kind: 'open', months } : { kind: 'open' };
  }
  if (!onSaakh) return null;
  const months = parseSaakhMonths(t);
  if (months) return { kind: 'months', months };
  if (/^(english mein dikhao|english mein|in english|show in english|english me dikhao|ಇಂಗ್ಲಿಷ್‌?ನಲ್ಲಿ ತೋರಿಸಿ|इंग्रजीत दाखवा|इंग्लिश में दिखाओ)$/.test(t)) return { kind: 'lang', lang: 'en' };
  if (/^(hindi mein dikhao|hindi mein|in hindi|show in hindi|हिंदी में दिखाओ)$/.test(t)) return { kind: 'lang', lang: 'hi' };
  if (/^(kannada mein dikhao|in kannada|ಕನ್ನಡದಲ್ಲಿ ತೋರಿಸಿ)$/.test(t)) return { kind: 'lang', lang: 'kn' };
  if (/^(marathi mein dikhao|in marathi|मराठीत दाखवा)$/.test(t)) return { kind: 'lang', lang: 'mr' };
  if (/^(share karo|share kar do|link banao|share|share link|शेयर करो|ಹಂಚಿಕೊಳ್ಳಿ|शेअर करा)$/.test(t)) return { kind: 'share' };
  if (/^(link band karo|link band|share band karo|stop sharing|close link|revoke link|लिंक बंद करो|ಲಿಂಕ್ ನಿಲ್ಲಿಸಿ|लिंक बंद करा)$/.test(t)) return { kind: 'revoke' };
  if (/^(print karo|print|print kar do|प्रिंट करो|ಮುದ್ರಿಸಿ|प्रिंट करा)$/.test(t)) return { kind: 'print' };
  if (/^(sunao|padh ke sunao|read it|read out|summary sunao|सुनाओ|ಓದಿ|वाचून दाखवा)$/.test(t)) return { kind: 'read' };
  return null;
}

/** IST month keys (YYYY-MM), oldest first: the current month and the (months-1) before it. */
export function saakhMonthKeys(months: number, now: Date): string[] {
  const ist = new Date(now.getTime() + 330 * 60000);
  let y = ist.getUTCFullYear();
  let m = ist.getUTCMonth(); // 0-based
  const keys: string[] = [];
  for (let i = 0; i < months; i++) {
    keys.unshift(`${y}-${String(m + 1).padStart(2, '0')}`);
    m -= 1;
    if (m < 0) { m = 11; y -= 1; }
  }
  return keys;
}

/** The UTC instant of IST midnight on the 1st of a YYYY-MM month. */
export function istMonthStartUtc(key: string): string {
  return new Date(new Date(`${key}-01T00:00:00Z`).getTime() - 330 * 60000).toISOString();
}

/** The IST month key of a UTC ISO time. */
export function istMonthOf(iso: string): string {
  return new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 7);
}

export type SaakhTextKey =
  | 'title' | 'subtitle' | 'fixedNote' | 'notAdvice' | 'demoBadge' | 'period'
  | 'm.income' | 'm.orders' | 'm.customers' | 'm.repeat' | 'm.onTime' | 'm.aov' | 'm.outstanding' | 'm.monthsActive' | 'm.haan' | 'm.customerVoice' | 'm.chain'
  | 'd.income' | 'd.orders' | 'd.customers' | 'd.repeat' | 'd.onTime' | 'd.aov' | 'd.outstanding' | 'd.monthsActive' | 'd.haan' | 'd.customerVoice' | 'd.chain'
  | 'chainOk' | 'chainBroken' | 'noDueDates' | 'summary' | 'askShare' | 'shared' | 'revoked' | 'noneToRevoke' | 'cancelled' | 'printing'
  | 'expired' | 'notFound' | 'sharedFooter' | 'monthsSet' | 'langSet' | 'localWarn' | 'tunnelWarn';

const S: Record<VoiceAckLang, Record<SaakhTextKey, string>> = {
  hi: {
    title: 'Saakh — dukaan ka record', subtitle: 'Pichle {months} mahine ({from} se {to})', period: '{months} mahine',
    fixedNote: 'Yeh record aapke bole aur confirm kiye gaye len-den se bana hai — ek timestamped record jo aapke daave ka saath deta hai.',
    notAdvice: 'Yeh vittiya salah nahi hai. Loan dena ya na dena bank ka apna nirnay hai.',
    demoBadge: 'Demo data',
    'm.income': 'Har mahine ki aay', 'm.orders': 'Order', 'm.customers': 'Grahak', 'm.repeat': 'Dobara aane wale grahak', 'm.onTime': 'Samay par bhugtan',
    'm.aov': 'Ausat order', 'm.outstanding': 'Baaki udhaar', 'm.monthsActive': 'Kaam wale mahine', 'm.haan': '"Haan" se pakke kiye', 'm.customerVoice': 'Grahak ki awaaz se pakke', 'm.chain': 'Record ki jaanch',
    'd.income': 'Order par mila advance + baad ke bhugtan, IST mahine ke hisaab se. Daily Hisaab wala hi source.',
    'd.orders': 'Is samay mein bane order (draft nahi).', 'd.customers': 'In order ke alag-alag grahak.',
    'd.repeat': 'Jin grahakon ke is samay mein 2 ya zyada order hain, kul grahakon mein se.',
    'd.onTime': 'Jin order ki bhugtan tareekh nikal chuki hai, unmein se kitne us tareekh tak poore chuka diye gaye.',
    'd.aov': 'Is samay ke order ki kul rakam ÷ order ki ginti.', 'd.outstanding': 'Sab order ka baaki (Daily Hisaab jaisa).',
    'd.monthsActive': 'Jin mahinon mein kam se kam ek entry hai.', 'd.haan': 'Jo likhne wale kaam maalik ke "haan" ke baad hi hue.',
    'd.customerVoice': 'Jin order par grahak ne link par apni awaaz mein "haan" kaha.', 'd.chain': 'Har order ki entries ki hash chain dobara jaanchi gayi (wahi verify jo order par hai).',
    chainOk: '{n} entries, chain sahi', chainBroken: '{n} entries, {b} jagah chain toot gayi', noDueDates: 'Koi bhugtan tareekh nahi di gayi',
    summary: 'Pichle {months} mahine: kul aay {income} rupaye, {orders} order, {customers} grahak, {repeat} pratishat dobara aaye. Baaki udhaar {outstanding} rupaye. {chain}.',
    askShare: 'Saakh ka link banaun? {days} din chalega, ismein naam ya phone nahi honge. Haan bolein.',
    shared: 'Link ban gaya, {days} din chalega. WhatsApp ke liye button dabaiye.', revoked: 'Link band kar diya.', noneToRevoke: 'Koi khula link nahi hai.',
    cancelled: 'Theek hai, link nahi banaya.', printing: 'Print khol raha hoon.', expired: 'Yeh link ki avadhi khatam ho gayi ya band kar diya gaya.',
    notFound: 'Yeh link nahi mila.', sharedFooter: 'Sirf jod (aggregate) — koi naam ya phone nahi. Link {date} tak.',
    monthsSet: 'Ab pichle {months} mahine dikha raha hoon.', langSet: 'Report ki bhasha badal di.',
    localWarn: 'Dhyan dein: PUBLIC_BASE_URL set nahi hai, link sirf is computer par khulega.', tunnelWarn: 'Dhyan dein: yeh trycloudflare pata hai, server restart par badal jaata hai.',
  },
  en: {
    title: 'Saakh — shop record', subtitle: 'Last {months} months ({from} to {to})', period: '{months} months',
    fixedNote: 'This record is built from transactions you spoke and confirmed — a timestamped record that supports your claim.',
    notAdvice: 'This is not financial advice. Any loan decision is the bank\'s own.',
    demoBadge: 'Demo data',
    'm.income': 'Monthly income', 'm.orders': 'Orders', 'm.customers': 'Customers', 'm.repeat': 'Repeat customers', 'm.onTime': 'Paid on time',
    'm.aov': 'Average order', 'm.outstanding': 'Outstanding udhaar', 'm.monthsActive': 'Months active', 'm.haan': 'Confirmed with "haan"', 'm.customerVoice': 'Confirmed by customer voice', 'm.chain': 'Record check',
    'd.income': 'Advance at order time + later payments, by IST month. Same source as Daily Hisaab.',
    'd.orders': 'Orders created in the period (drafts excluded).', 'd.customers': 'Distinct customers on those orders.',
    'd.repeat': 'Customers with 2 or more orders in the period, out of all customers.',
    'd.onTime': 'Of orders whose payment due date has passed, the share fully paid by that date.',
    'd.aov': 'Total order value in the period ÷ number of orders.', 'd.outstanding': 'Balance due across all orders (as in Daily Hisaab).',
    'd.monthsActive': 'Months with at least one entry.', 'd.haan': 'Writes that happened only after the owner said "haan".',
    'd.customerVoice': 'Orders where the customer said "haan" in their own voice on the link.', 'd.chain': 'Each order\'s hash chain re-checked (the same verify as on the order).',
    chainOk: '{n} entries, chain intact', chainBroken: '{n} entries, chain broken at {b} places', noDueDates: 'No payment due dates set',
    summary: 'Last {months} months: income {income} rupees, {orders} orders, {customers} customers, {repeat} percent came back. Outstanding udhaar {outstanding} rupees. {chain}.',
    askShare: 'Make a Saakh link? It lasts {days} days and has no names or phone numbers. Say haan.',
    shared: 'Link ready, valid {days} days. Tap the WhatsApp button to send it.', revoked: 'Link closed.', noneToRevoke: 'No open link.',
    cancelled: 'OK, no link made.', printing: 'Opening print.', expired: 'This link has expired or was closed.',
    notFound: 'Link not found.', sharedFooter: 'Aggregates only — no names or phone numbers. Link valid until {date}.',
    monthsSet: 'Showing the last {months} months.', langSet: 'Report language changed.',
    localWarn: 'Note: PUBLIC_BASE_URL is not set; the link opens only on this computer.', tunnelWarn: 'Note: this is a trycloudflare address; it changes when the server restarts.',
  },
  kn: {
    title: 'ಸಾಖ್ — ಅಂಗಡಿಯ ದಾಖಲೆ', subtitle: 'ಕಳೆದ {months} ತಿಂಗಳು ({from} ರಿಂದ {to})', period: '{months} ತಿಂಗಳು',
    fixedNote: 'ಈ ದಾಖಲೆ ನೀವು ಹೇಳಿ ದೃಢಪಡಿಸಿದ ವ್ಯವಹಾರಗಳಿಂದ ಮಾಡಲಾಗಿದೆ — ನಿಮ್ಮ ಹೇಳಿಕೆಗೆ ಬೆಂಬಲ ನೀಡುವ ಸಮಯ-ಮುದ್ರಿತ ದಾಖಲೆ.',
    notAdvice: 'ಇದು ಹಣಕಾಸು ಸಲಹೆ ಅಲ್ಲ. ಸಾಲದ ನಿರ್ಧಾರ ಬ್ಯಾಂಕಿನದು.',
    demoBadge: 'ಡೆಮೊ ಡೇಟಾ',
    'm.income': 'ತಿಂಗಳ ಆದಾಯ', 'm.orders': 'ಆರ್ಡರ್', 'm.customers': 'ಗ್ರಾಹಕರು', 'm.repeat': 'ಮತ್ತೆ ಬಂದ ಗ್ರಾಹಕರು', 'm.onTime': 'ಸಮಯಕ್ಕೆ ಪಾವತಿ',
    'm.aov': 'ಸರಾಸರಿ ಆರ್ಡರ್', 'm.outstanding': 'ಬಾಕಿ ಉದ್ರಿ', 'm.monthsActive': 'ಕೆಲಸದ ತಿಂಗಳು', 'm.haan': '"ಹಾಂ" ಮೂಲಕ ದೃಢ', 'm.customerVoice': 'ಗ್ರಾಹಕರ ಧ್ವನಿಯಿಂದ ದೃಢ', 'm.chain': 'ದಾಖಲೆ ಪರಿಶೀಲನೆ',
    'd.income': 'ಆರ್ಡರ್ ಸಮಯದ ಮುಂಗಡ + ನಂತರದ ಪಾವತಿಗಳು, IST ತಿಂಗಳ ಪ್ರಕಾರ. Daily Hisaab ಮೂಲ.',
    'd.orders': 'ಈ ಅವಧಿಯ ಆರ್ಡರ್‌ಗಳು (ಡ್ರಾಫ್ಟ್ ಹೊರತು).', 'd.customers': 'ಆ ಆರ್ಡರ್‌ಗಳ ಬೇರೆ ಬೇರೆ ಗ್ರಾಹಕರು.',
    'd.repeat': 'ಈ ಅವಧಿಯಲ್ಲಿ 2 ಅಥವಾ ಹೆಚ್ಚು ಆರ್ಡರ್ ಇರುವ ಗ್ರಾಹಕರು, ಒಟ್ಟು ಗ್ರಾಹಕರಲ್ಲಿ.',
    'd.onTime': 'ಪಾವತಿ ದಿನಾಂಕ ಕಳೆದ ಆರ್ಡರ್‌ಗಳಲ್ಲಿ, ಆ ದಿನಾಂಕದೊಳಗೆ ಪೂರ್ಣ ಪಾವತಿಯಾದವು.',
    'd.aov': 'ಒಟ್ಟು ಆರ್ಡರ್ ಮೊತ್ತ ÷ ಆರ್ಡರ್ ಸಂಖ್ಯೆ.', 'd.outstanding': 'ಎಲ್ಲಾ ಆರ್ಡರ್‌ಗಳ ಬಾಕಿ (Daily Hisaab ಹಾಗೆ).',
    'd.monthsActive': 'ಕನಿಷ್ಠ ಒಂದು ನಮೂದು ಇರುವ ತಿಂಗಳುಗಳು.', 'd.haan': 'ಮಾಲೀಕರು "ಹಾಂ" ಎಂದ ನಂತರ ಮಾತ್ರ ಆದ ಬರಹಗಳು.',
    'd.customerVoice': 'ಗ್ರಾಹಕರು ಲಿಂಕ್‌ನಲ್ಲಿ ತಮ್ಮ ಧ್ವನಿಯಲ್ಲಿ "ಹಾಂ" ಎಂದ ಆರ್ಡರ್‌ಗಳು.', 'd.chain': 'ಪ್ರತಿ ಆರ್ಡರ್‌ನ ಹ್ಯಾಶ್ ಸರಪಳಿ ಮರುಪರಿಶೀಲನೆ.',
    chainOk: '{n} ನಮೂದುಗಳು, ಸರಪಳಿ ಸರಿ', chainBroken: '{n} ನಮೂದುಗಳು, {b} ಕಡೆ ಸರಪಳಿ ಮುರಿದಿದೆ', noDueDates: 'ಪಾವತಿ ದಿನಾಂಕ ಹಾಕಿಲ್ಲ',
    summary: 'ಕಳೆದ {months} ತಿಂಗಳು: ಆದಾಯ {income} ರೂಪಾಯಿ, {orders} ಆರ್ಡರ್, {customers} ಗ್ರಾಹಕರು, {repeat} ಶೇಕಡಾ ಮತ್ತೆ ಬಂದರು. ಬಾಕಿ ಉದ್ರಿ {outstanding} ರೂಪಾಯಿ. {chain}.',
    askShare: 'ಸಾಖ್ ಲಿಂಕ್ ಮಾಡಲೇ? {days} ದಿನ ಇರುತ್ತದೆ, ಹೆಸರು ಅಥವಾ ಫೋನ್ ಇರುವುದಿಲ್ಲ. ಹಾಂ ಎನ್ನಿ.',
    shared: 'ಲಿಂಕ್ ಸಿದ್ಧ, {days} ದಿನ. WhatsApp ಬಟನ್ ಒತ್ತಿ.', revoked: 'ಲಿಂಕ್ ನಿಲ್ಲಿಸಲಾಗಿದೆ.', noneToRevoke: 'ಯಾವುದೇ ತೆರೆದ ಲಿಂಕ್ ಇಲ್ಲ.',
    cancelled: 'ಸರಿ, ಲಿಂಕ್ ಮಾಡಲಿಲ್ಲ.', printing: 'ಮುದ್ರಣ ತೆರೆಯುತ್ತಿದ್ದೇನೆ.', expired: 'ಈ ಲಿಂಕ್ ಅವಧಿ ಮುಗಿದಿದೆ ಅಥವಾ ನಿಲ್ಲಿಸಲಾಗಿದೆ.',
    notFound: 'ಲಿಂಕ್ ಸಿಗಲಿಲ್ಲ.', sharedFooter: 'ಒಟ್ಟು ಅಂಕಿಗಳು ಮಾತ್ರ — ಹೆಸರು ಅಥವಾ ಫೋನ್ ಇಲ್ಲ. ಲಿಂಕ್ {date} ವರೆಗೆ.',
    monthsSet: 'ಈಗ ಕಳೆದ {months} ತಿಂಗಳು ತೋರಿಸುತ್ತಿದ್ದೇನೆ.', langSet: 'ವರದಿಯ ಭಾಷೆ ಬದಲಾಯಿತು.',
    localWarn: 'ಗಮನಿಸಿ: PUBLIC_BASE_URL ಹಾಕಿಲ್ಲ; ಲಿಂಕ್ ಈ ಕಂಪ್ಯೂಟರ್‌ನಲ್ಲಿ ಮಾತ್ರ ತೆರೆಯುತ್ತದೆ.', tunnelWarn: 'ಗಮನಿಸಿ: ಇದು trycloudflare ವಿಳಾಸ; ಸರ್ವರ್ ಮರುಪ್ರಾರಂಭದಲ್ಲಿ ಬದಲಾಗುತ್ತದೆ.',
  },
  mr: {
    title: 'साख — दुकानाचा रेकॉर्ड', subtitle: 'मागील {months} महिने ({from} ते {to})', period: '{months} महिने',
    fixedNote: 'हा रेकॉर्ड तुम्ही बोललेल्या आणि पक्क्या केलेल्या व्यवहारांतून बनला आहे — तुमच्या दाव्याला आधार देणारा वेळ-नोंद असलेला रेकॉर्ड.',
    notAdvice: 'हा आर्थिक सल्ला नाही. कर्जाचा निर्णय बँकेचा स्वतःचा आहे.',
    demoBadge: 'डेमो डेटा',
    'm.income': 'महिन्याचे उत्पन्न', 'm.orders': 'ऑर्डर', 'm.customers': 'ग्राहक', 'm.repeat': 'पुन्हा आलेले ग्राहक', 'm.onTime': 'वेळेवर पैसे',
    'm.aov': 'सरासरी ऑर्डर', 'm.outstanding': 'बाकी उधारी', 'm.monthsActive': 'कामाचे महिने', 'm.haan': '"हो" ने पक्के', 'm.customerVoice': 'ग्राहकाच्या आवाजाने पक्के', 'm.chain': 'रेकॉर्ड तपासणी',
    'd.income': 'ऑर्डरच्या वेळचा ॲडव्हान्स + नंतरचे पैसे, IST महिन्यानुसार. Daily Hisaab चाच स्रोत.',
    'd.orders': 'या काळात बनलेले ऑर्डर (ड्राफ्ट सोडून).', 'd.customers': 'त्या ऑर्डरचे वेगवेगळे ग्राहक.',
    'd.repeat': 'या काळात 2 किंवा जास्त ऑर्डर असलेले ग्राहक, एकूण ग्राहकांपैकी.',
    'd.onTime': 'पैसे देण्याची तारीख उलटलेल्या ऑर्डरपैकी, त्या तारखेपर्यंत पूर्ण पैसे आलेले.',
    'd.aov': 'एकूण ऑर्डर रक्कम ÷ ऑर्डरची संख्या.', 'd.outstanding': 'सर्व ऑर्डरची बाकी (Daily Hisaab प्रमाणे).',
    'd.monthsActive': 'किमान एक नोंद असलेले महिने.', 'd.haan': 'मालकाने "हो" म्हटल्यानंतरच झालेल्या नोंदी.',
    'd.customerVoice': 'ग्राहकाने लिंकवर स्वतःच्या आवाजात "हो" म्हटलेले ऑर्डर.', 'd.chain': 'प्रत्येक ऑर्डरची हॅश साखळी पुन्हा तपासली.',
    chainOk: '{n} नोंदी, साखळी बरोबर', chainBroken: '{n} नोंदी, {b} ठिकाणी साखळी तुटली', noDueDates: 'पैसे देण्याची तारीख दिलेली नाही',
    summary: 'मागील {months} महिने: उत्पन्न {income} रुपये, {orders} ऑर्डर, {customers} ग्राहक, {repeat} टक्के पुन्हा आले. बाकी उधारी {outstanding} रुपये. {chain}.',
    askShare: 'साख लिंक बनवू? {days} दिवस चालेल, नाव किंवा फोन नसेल. हो म्हणा.',
    shared: 'लिंक तयार, {days} दिवस. WhatsApp बटण दाबा.', revoked: 'लिंक बंद केली.', noneToRevoke: 'कोणतीही उघडी लिंक नाही.',
    cancelled: 'ठीक आहे, लिंक बनवली नाही.', printing: 'प्रिंट उघडत आहे.', expired: 'या लिंकची मुदत संपली किंवा ती बंद केली.',
    notFound: 'लिंक सापडली नाही.', sharedFooter: 'फक्त एकूण आकडे — नाव किंवा फोन नाही. लिंक {date} पर्यंत.',
    monthsSet: 'आता मागील {months} महिने दाखवत आहे.', langSet: 'रिपोर्टची भाषा बदलली.',
    localWarn: 'लक्ष द्या: PUBLIC_BASE_URL सेट नाही; लिंक फक्त या संगणकावर उघडेल.', tunnelWarn: 'लक्ष द्या: हा trycloudflare पत्ता आहे; सर्व्हर पुन्हा सुरू झाल्यावर बदलतो.',
  },
};

export const SAAKH_UNREVIEWED: VoiceAckLang[] = ['kn', 'mr'];

function langOf(lang?: string | null): VoiceAckLang {
  const p = String(lang || 'hi').slice(0, 2).toLowerCase();
  return p === 'en' || p === 'kn' || p === 'mr' ? p : 'hi';
}

export function saakhText(lang: string | null | undefined, key: SaakhTextKey, vars: Record<string, string | number> = {}): string {
  const tpl = S[langOf(lang)][key] ?? S.hi[key];
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

export function allSaakhTemplates(): Array<{ lang: string; key: string; text: string }> {
  const out: Array<{ lang: string; key: string; text: string }> = [];
  for (const [lang, rows] of Object.entries(S)) for (const [key, text] of Object.entries(rows)) out.push({ lang, key, text });
  return out;
}
