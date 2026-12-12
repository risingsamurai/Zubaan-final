// shared/phoneCall.ts — "Zubaan Phone Karega": owner phrases, phone numbers, the call's answer date,
// and every spoken / shown line (i18n templates; kn and mr unreviewed).
// The AI on the call only talks and picks record_answer / end_call. CODE finds the contact, checks
// the allowlist, parses the answer date (Asia/Kolkata) and nothing is dialled before the owner's "haan".
import { parseDates, formatDate, addDays, nextWeekday } from './dates.js';

export type CallLang = 'hi' | 'en' | 'kn' | 'mr';
export type CallIntent = 'ask' | 'tell';
export type CallCommand =
  | { kind: 'call'; target: string; intent: CallIntent; topic: string }
  | { kind: 'hangup' };

export const CALL_MAX_SECONDS = 90;
export const CALL_TOOLS = ['record_answer', 'end_call'] as const;
export type CallTool = (typeof CALL_TOOLS)[number];
export const isCallTool = (n: string): n is CallTool => (CALL_TOOLS as readonly string[]).includes(n);

const clean = (s: string) => s.toLowerCase().replace(/[.,!?।]+/g, ' ').replace(/\s+/g, ' ').trim();

const HANGUP = /^(call|phone|kol|fon)\s+(band|kaato|kaat|kat|cut|rakh)\s*(karo|kar do|do|de|dijiye|karein)?$|^(hang up|end (the )?call|stop (the )?call|cut the call)$|^(ಕಾಲ್|ಫೋನ್)\s+(ಕಟ್|ನಿಲ್ಲಿಸು|ಇಡು)\s*(ಮಾಡು|ಮಾಡಿ)?$|^(कॉल|फोन)\s+(बंद|ठेव|कट)\s*(करा|कर)?$|^(कॉल|फोन)\s+(बंद|काटो|रख)\s*(करो|दो)?$/;

/** Hindi/Hinglish, English, Kannada (romanised + script), Marathi (romanised + script). */
const CALL_PATTERNS: Array<{ re: RegExp; intent: (verb: string) => CallIntent }> = [
  // "Supplier ko phone karke pucho kapda kab aayega" / "Ravi ko call karke batao order ready hai"
  { re: /^(.+?)\s+(?:ko|se)\s+(?:phone|call|fon|kol)\s+(?:karke|kar ke|karo aur|kar|lagao aur|lagakar)\s+(pucho|poocho|puchho|puchiye|puchna|batao|bata do|bolo|bol do|keh do|kaho|batana)\s+(?:ki\s+)?(.+)$/, intent: (v) => (/^p/.test(v) ? 'ask' : 'tell') },
  // "call Ravi and tell him the order is ready" / "call the supplier and ask when the cloth comes"
  { re: /^(?:phone|call|ring)\s+(.+?)\s+and\s+(ask|tell)\s+(?:him|her|them)?\s*(?:that\s+|if\s+)?(.+)$/, intent: (v) => (v === 'ask' ? 'ask' : 'tell') },
  // Marathi romanised: "Supplier la phone karun vichara kapad kadhi yenar"
  { re: /^(.+?)\s+la\s+(?:phone|call|fon)\s+(?:karun|karoon)\s+(vichara|vichar|sanga|saang)\s+(.+)$/, intent: (v) => (v.startsWith('v') ? 'ask' : 'tell') },
  // Marathi script: "सप्लायरला फोन करून विचारा कापड कधी येणार"
  { re: /^(.+?)\s*ला\s+(?:फोन|कॉल)\s+करून\s+(विचारा|सांगा)\s+(.+)$/, intent: (v) => (v === 'विचारा' ? 'ask' : 'tell') },
  // Kannada romanised: "Supplier ge phone maadi kelu batte yavaga barutte"
  { re: /^(.+?)\s+(?:ge|ige|ke)\s+(?:phone|call|fon)\s+(?:maadi|madi)\s+(kelu|keli|helu|heli)\s+(.+)$/, intent: (v) => (v.startsWith('k') ? 'ask' : 'tell') },
  // Kannada script: "ಸಪ್ಲೈಯರ್‌ಗೆ ಫೋನ್ ಮಾಡಿ ಕೇಳು ಬಟ್ಟೆ ಯಾವಾಗ ಬರುತ್ತೆ"
  { re: /^(.+?)\s*ಗೆ\s+(?:ಫೋನ್|ಕಾಲ್)\s+ಮಾಡಿ\s+(ಕೇಳು|ಕೇಳಿ|ಹೇಳು|ಹೇಳಿ)\s+(.+)$/, intent: (v) => (v.startsWith('ಕೇ') ? 'ask' : 'tell') },
  // Hindi script: "सप्लायर को फोन करके पूछो कपड़ा कब आएगा"
  { re: /^(.+?)\s+को\s+(?:फोन|कॉल)\s+(?:करके|कर के)\s+(पूछो|पूछिए|बताओ|बता दो|बोलो)\s+(?:कि\s+)?(.+)$/, intent: (v) => (v.startsWith('पू') ? 'ask' : 'tell') },
];

export function detectCallCommand(text: string): CallCommand | null {
  const t = clean(text).replace(/‌/g, '');
  if (!t) return null;
  if (HANGUP.test(t)) return { kind: 'hangup' };
  for (const p of CALL_PATTERNS) {
    const m = t.match(p.re);
    if (!m) continue;
    const target = m[1].replace(/^(mere|mera|meri|my|the|apne|apna)\s+/, '').replace(/\s+(ji|jee|sahab|saab|bhai|bhaiya)$/, '').trim();
    const topic = m[3].trim();
    if (!target || !topic || target.split(' ').length > 4) return null;
    return { kind: 'call', target, intent: p.intent(m[2]), topic };
  }
  return null;
}

/** Indian mobile or +E.164 -> "+91XXXXXXXXXX" (or "+<cc>..." when given with a plus). null if not a number. */
export function normalisePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const digits = s.replace(/\D/g, '');
  if (/^\+/.test(s) && !/^\+91/.test(s)) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  let d = digits;
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : null;
}

/** CALL_ALLOWLIST="+919876543210, 98765 43211" -> set of normalised numbers. Empty means nobody can be called. */
export function parseAllowlist(env: string | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const part of String(env || '').split(/[,;\n]/)) {
    const n = normalisePhone(part);
    if (n) out.add(n);
  }
  return out;
}

export const maskPhone = (e164: string) => (e164.length > 4 ? `…${e164.slice(-4)}` : e164);

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, janvari: 0, feb: 1, february: 1, farvari: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4, mai: 4,
  jun: 5, june: 5, joon: 5, jul: 6, july: 6, julai: 6, aug: 7, august: 7, agast: 7, sep: 8, sept: 8, september: 8, sitambar: 8,
  oct: 9, october: 9, aktubar: 9, nov: 10, november: 10, navambar: 10, dec: 11, december: 11, disambar: 11,
  'जनवरी': 0, 'फरवरी': 1, 'मार्च': 2, 'अप्रैल': 3, 'मई': 4, 'जून': 5, 'जुलाई': 6, 'अगस्त': 7, 'सितंबर': 8, 'अक्टूबर': 9, 'नवंबर': 10, 'दिसंबर': 11,
  'ಜನವರಿ': 0, 'ಫೆಬ್ರವರಿ': 1, 'ಮಾರ್ಚ್': 2, 'ಏಪ್ರಿಲ್': 3, 'ಮೇ': 4, 'ಜೂನ್': 5, 'ಜುಲೈ': 6, 'ಆಗಸ್ಟ್': 7, 'ಸೆಪ್ಟೆಂಬರ್': 8, 'ಅಕ್ಟೋಬರ್': 9, 'ನವೆಂಬರ್': 10, 'ಡಿಸೆಂಬರ್': 11,
  'जानेवारी': 0, 'फेब्रुवारी': 1, 'एप्रिल': 3, 'ऑगस्ट': 7, 'सप्टेंबर': 8, 'ऑक्टोबर': 9, 'नोव्हेंबर': 10, 'डिसेंबर': 11,
};
const WEEKDAYS: Record<string, number> = {
  'ಭಾನುವಾರ': 0, 'ಸೋಮವಾರ': 1, 'ಮಂಗಳವಾರ': 2, 'ಬುಧವಾರ': 3, 'ಗುರುವಾರ': 4, 'ಶುಕ್ರವಾರ': 5, 'ಶನಿವಾರ': 6,
  'रविवारी': 0, 'सोमवारी': 1, 'मंगळवारी': 2, 'बुधवारी': 3, 'गुरुवारी': 4, 'शुक्रवारी': 5, 'शनिवारी': 6, 'मंगळवार': 2,
  bhanuvara: 0, somavara: 1, mangalavara: 2, budhavara: 3, guruvara: 4, shukravara: 5, shanivara: 6,
};
const RELATIVE: Array<[RegExp, number]> = [
  [/(^|\s)(ನಾಳೆ|naale|nale|उद्या|udya)(\s|$)/, 1],
  [/(^|\s)(ನಾಡಿದ್ದು|naadiddu|परवा|parva)(\s|$)/, 2],
  [/(^|\s)(ಇವತ್ತು|ivattu|ಇಂದು|indu|आज|aaj|today)(\s|$)/, 0],
];

function istToday(ref?: Date): Date {
  const r = ref ?? new Date();
  const ist = new Date(r.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return new Date(ist.getFullYear(), ist.getMonth(), ist.getDate());
}

/** Day of month with no month ("20 ko", "20 तारीख", "20 ತಾರೀಖು", "20 तारखेला"): this month, or next month if already past. */
function dayOnly(day: number, today: Date): string | null {
  if (day < 1 || day > 31) return null;
  let d = new Date(today.getFullYear(), today.getMonth(), day);
  if (d.getDate() !== day) return null;
  if (d < today) d = new Date(today.getFullYear(), today.getMonth() + 1, day);
  return formatDate(d);
}

/**
 * The date in what the other person said on the call, in Asia/Kolkata. CODE does this, never the AI.
 * Returns YYYY-MM-DD or null when no date was heard.
 */
export function parseCallAnswerDate(text: string, reference?: Date): string | null {
  const t = clean(text);
  if (!t) return null;
  const today = istToday(reference);
  // "14 december", "december 14", "14 dec ko"
  const dm = t.match(/(?:^|\s)(\d{1,2})(?:st|nd|rd|th)?\s+([a-zऀ-ॿಀ-೿]+)/g) || [];
  for (const chunk of dm) {
    const m = chunk.trim().match(/^(\d{1,2})(?:st|nd|rd|th)?\s+(\S+)$/);
    if (m && MONTHS[m[2]] !== undefined) {
      const day = Number(m[1]);
      let d = new Date(today.getFullYear(), MONTHS[m[2]], day);
      if (d.getDate() !== day) continue;
      if (d < addDays(today, -31)) d = new Date(today.getFullYear() + 1, MONTHS[m[2]], day);
      return formatDate(d);
    }
  }
  const md = t.match(/(?:^|\s)([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s|$)/);
  if (md && MONTHS[md[1]] !== undefined) {
    const day = Number(md[2]);
    let d = new Date(today.getFullYear(), MONTHS[md[1]], day);
    if (d.getDate() === day) {
      if (d < addDays(today, -31)) d = new Date(today.getFullYear() + 1, MONTHS[md[1]], day);
      return formatDate(d);
    }
  }
  for (const w of Object.keys(WEEKDAYS)) if (t.includes(w)) return formatDate(nextWeekday(WEEKDAYS[w], today));
  for (const [re, n] of RELATIVE) if (re.test(t)) return formatDate(addDays(today, n));
  const parsed = parseDates(t, reference);
  if (parsed.length) return parsed[0].date;
  const dayWord = t.match(/(?:^|\s)(\d{1,2})\s*(?:ko|tak|tarikh|tareekh|तारीख|तारीखको|ತಾರೀಖು|ತಾರೀಕು|ರಂದು|तारखेला|तारखेपर्यंत|तारखेला)(?:\s|$)/);
  if (dayWord) return dayOnly(Number(dayWord[1]), today);
  return null;
}

// ── lines (spoken and shown). The AI's opening line on the call also comes from here. ──
export type CallTextKey =
  | 'disclosure' | 'confirmAsk' | 'confirmTell' | 'cancelled' | 'dialing' | 'ringing' | 'connected' | 'completed'
  | 'noAnswer' | 'busy' | 'failed' | 'timeout' | 'hungUp' | 'hangingUp' | 'noActiveCall'
  | 'notContact' | 'ambiguous' | 'notAllowed' | 'noPhone' | 'notSetUp' | 'noPublicUrl' | 'tunnelWarn' | 'busyCall'
  | 'answerDate' | 'answerDateRipple' | 'answerNoDate' | 'answerTold' | 'onTime' | 'rippleNoDep' | 'fallbackWa'
  | 'fallbackMsgAsk' | 'fallbackMsgTell' | 'title' | 'transcript' | 'statusLabel' | 'expired';

const T: Record<CallLang, Record<CallTextKey, string>> = {
  hi: {
    disclosure: 'Namaste, main {shop} ki AI sahayak bol rahi hoon, unki taraf se phone kiya hai.',
    confirmAsk: '{name} ({phone}) ko phone karke poochhoon: "{topic}"? Call AI karegi aur shuru mein batayegi ki woh AI hai. Haan boliye.',
    confirmTell: '{name} ({phone}) ko phone karke bataun: "{topic}"? Call AI karegi aur shuru mein batayegi ki woh AI hai. Haan boliye.',
    cancelled: 'Theek hai, phone nahi kiya.',
    dialing: '{name} ko phone lag raha hai…', ringing: 'Ghanti ja rahi hai…', connected: 'Baat chal rahi hai.',
    completed: 'Call khatam.', noAnswer: '{name} ne phone nahi uthaya.', busy: '{name} ka phone busy hai.',
    failed: 'Call nahi lagi ({code}).', timeout: '90 second poore, call band ki.', hungUp: 'Call band kar di.',
    hangingUp: 'Call band kar raha hoon.', noActiveCall: 'Abhi koi call nahi chal rahi.',
    notContact: '"{name}" saved contacts mein nahi mila. Settings mein Phone contacts mein number jodiye.',
    ambiguous: '"{name}" naam ke {n} contacts hain: {list}. Poora naam boliye.',
    notAllowed: '{name} ka number call allowlist mein nahi hai. Server ki .env mein CALL_ALLOWLIST mein jodiye.',
    noPhone: '{name} ka phone number saved nahi hai.',
    notSetUp: 'Phone call abhi set up nahi hai ({code}). Server ki .env mein {missing} daaliye. Tab tak WhatsApp se pooch sakte hain.',
    noPublicUrl: 'Call ke liye PUBLIC_BASE_URL https wala public address chahiye, localhost nahi.',
    tunnelWarn: 'PUBLIC_BASE_URL trycloudflare ka hai: server restart par badal jaata hai.',
    busyCall: 'Ek call pehle se chal rahi hai.',
    answerDate: '{name} ne kaha: "{answer}". Taareekh: {date}.',
    answerDateRipple: '{name} ne kaha {date}. ChainMind update karoon? Haan boliye.',
    answerNoDate: '{name} ne kaha: "{answer}". Isme taareekh nahi mili.',
    answerTold: '{name} ko bata diya. Unhone kaha: "{answer}".',
    onTime: '{dep} {date} tak, pehle wali taareekh ke andar. ChainMind badalne ki zaroorat nahi.',
    rippleNoDep: 'ChainMind mein iska koi part nahi mila, isliye kuch nahi badla.',
    fallbackWa: 'WhatsApp se poochhiye', fallbackMsgAsk: 'Namaste {name}, {shop} se: {topic}?', fallbackMsgTell: 'Namaste {name}, {shop} se: {topic}.',
    title: 'Phone call', transcript: 'Baatcheet (sirf likha hua, awaaz save nahi hoti)', statusLabel: 'Sthiti',
    expired: 'Confirm karne ka samay nikal gaya. Dobara boliye.',
  },
  en: {
    disclosure: 'Hello, this is an AI assistant calling on behalf of {shop}.',
    confirmAsk: 'Call {name} ({phone}) and ask: "{topic}"? An AI makes the call and says at the start that it is an AI. Say haan.',
    confirmTell: 'Call {name} ({phone}) and tell them: "{topic}"? An AI makes the call and says at the start that it is an AI. Say haan.',
    cancelled: 'OK, no call made.',
    dialing: 'Calling {name}…', ringing: 'Ringing…', connected: 'On the call.',
    completed: 'Call ended.', noAnswer: '{name} did not pick up.', busy: "{name}'s line is busy.",
    failed: 'The call did not go through ({code}).', timeout: '90 seconds reached, call ended.', hungUp: 'Call ended.',
    hangingUp: 'Ending the call.', noActiveCall: 'No call is running.',
    notContact: '"{name}" is not in saved contacts. Add the number under Settings → Phone contacts.',
    ambiguous: 'There are {n} contacts called "{name}": {list}. Say the full name.',
    notAllowed: "{name}'s number is not on the call allowlist. Add it to CALL_ALLOWLIST in the server .env.",
    noPhone: 'No phone number is saved for {name}.',
    notSetUp: 'Phone calls are not set up yet ({code}). Add {missing} to the server .env. Until then you can ask on WhatsApp.',
    noPublicUrl: 'Calls need PUBLIC_BASE_URL to be a public https address, not localhost.',
    tunnelWarn: 'PUBLIC_BASE_URL is a trycloudflare address: it changes when the server restarts.',
    busyCall: 'A call is already running.',
    answerDate: '{name} said: "{answer}". Date: {date}.',
    answerDateRipple: '{name} said {date}. Update ChainMind? Say haan.',
    answerNoDate: '{name} said: "{answer}". No date was heard in it.',
    answerTold: '{name} was told. They said: "{answer}".',
    onTime: '{dep} by {date}, within the earlier date. ChainMind does not need a change.',
    rippleNoDep: 'No matching part in ChainMind, so nothing changed.',
    fallbackWa: 'Ask on WhatsApp', fallbackMsgAsk: 'Hello {name}, from {shop}: {topic}?', fallbackMsgTell: 'Hello {name}, from {shop}: {topic}.',
    title: 'Phone call', transcript: 'Conversation (text only, no audio is saved)', statusLabel: 'Status',
    expired: 'The time to confirm ran out. Please say it again.',
  },
  kn: {
    disclosure: 'ನಮಸ್ಕಾರ, ನಾನು {shop} ಪರವಾಗಿ ಕರೆ ಮಾಡುತ್ತಿರುವ AI ಸಹಾಯಕಿ.',
    confirmAsk: '{name} ({phone}) ಗೆ ಫೋನ್ ಮಾಡಿ ಕೇಳಲೇ: "{topic}"? ಕರೆ AI ಮಾಡುತ್ತದೆ, ಆರಂಭದಲ್ಲೇ ತಾನು AI ಎಂದು ಹೇಳುತ್ತದೆ. ಹೌದು ಎನ್ನಿ.',
    confirmTell: '{name} ({phone}) ಗೆ ಫೋನ್ ಮಾಡಿ ಹೇಳಲೇ: "{topic}"? ಕರೆ AI ಮಾಡುತ್ತದೆ, ಆರಂಭದಲ್ಲೇ ತಾನು AI ಎಂದು ಹೇಳುತ್ತದೆ. ಹೌದು ಎನ್ನಿ.',
    cancelled: 'ಸರಿ, ಕರೆ ಮಾಡಲಿಲ್ಲ.',
    dialing: '{name} ಗೆ ಕರೆ ಹೋಗುತ್ತಿದೆ…', ringing: 'ರಿಂಗ್ ಆಗುತ್ತಿದೆ…', connected: 'ಮಾತು ನಡೆಯುತ್ತಿದೆ.',
    completed: 'ಕರೆ ಮುಗಿಯಿತು.', noAnswer: '{name} ಕರೆ ಸ್ವೀಕರಿಸಲಿಲ್ಲ.', busy: '{name} ಅವರ ಲೈನ್ ಬ್ಯುಸಿ.',
    failed: 'ಕರೆ ಹೋಗಲಿಲ್ಲ ({code}).', timeout: '90 ಸೆಕೆಂಡ್ ಆಯಿತು, ಕರೆ ನಿಲ್ಲಿಸಿದೆ.', hungUp: 'ಕರೆ ನಿಲ್ಲಿಸಿದೆ.',
    hangingUp: 'ಕರೆ ನಿಲ್ಲಿಸುತ್ತಿದ್ದೇನೆ.', noActiveCall: 'ಈಗ ಯಾವ ಕರೆಯೂ ನಡೆಯುತ್ತಿಲ್ಲ.',
    notContact: '"{name}" ಉಳಿಸಿದ ಸಂಪರ್ಕಗಳಲ್ಲಿ ಇಲ್ಲ. Settings → Phone contacts ನಲ್ಲಿ ಸಂಖ್ಯೆ ಸೇರಿಸಿ.',
    ambiguous: '"{name}" ಹೆಸರಿನ {n} ಸಂಪರ್ಕಗಳಿವೆ: {list}. ಪೂರ್ಣ ಹೆಸರು ಹೇಳಿ.',
    notAllowed: '{name} ಅವರ ಸಂಖ್ಯೆ ಕರೆ allowlist ನಲ್ಲಿ ಇಲ್ಲ. ಸರ್ವರ್ .env ನ CALL_ALLOWLIST ಗೆ ಸೇರಿಸಿ.',
    noPhone: '{name} ಅವರ ಫೋನ್ ಸಂಖ್ಯೆ ಉಳಿಸಿಲ್ಲ.',
    notSetUp: 'ಫೋನ್ ಕರೆ ಇನ್ನೂ ಸಿದ್ಧವಾಗಿಲ್ಲ ({code}). ಸರ್ವರ್ .env ಗೆ {missing} ಸೇರಿಸಿ. ಅಲ್ಲಿಯವರೆಗೆ WhatsApp ನಲ್ಲಿ ಕೇಳಬಹುದು.',
    noPublicUrl: 'ಕರೆಗೆ PUBLIC_BASE_URL https ಸಾರ್ವಜನಿಕ ವಿಳಾಸ ಬೇಕು, localhost ಅಲ್ಲ.',
    tunnelWarn: 'PUBLIC_BASE_URL trycloudflare ವಿಳಾಸ: ಸರ್ವರ್ ಮರುಪ್ರಾರಂಭದಲ್ಲಿ ಬದಲಾಗುತ್ತದೆ.',
    busyCall: 'ಈಗಾಗಲೇ ಒಂದು ಕರೆ ನಡೆಯುತ್ತಿದೆ.',
    answerDate: '{name} ಹೇಳಿದರು: "{answer}". ದಿನಾಂಕ: {date}.',
    answerDateRipple: '{name} {date} ಎಂದರು. ChainMind ಅಪ್‌ಡೇಟ್ ಮಾಡಲೇ? ಹೌದು ಎನ್ನಿ.',
    answerNoDate: '{name} ಹೇಳಿದರು: "{answer}". ಇದರಲ್ಲಿ ದಿನಾಂಕ ಸಿಗಲಿಲ್ಲ.',
    answerTold: '{name} ಅವರಿಗೆ ಹೇಳಿದೆ. ಅವರು ಹೇಳಿದರು: "{answer}".',
    onTime: '{dep} {date} ಒಳಗೆ, ಹಿಂದಿನ ದಿನಾಂಕದೊಳಗೇ. ChainMind ಬದಲಿಸುವ ಅಗತ್ಯವಿಲ್ಲ.',
    rippleNoDep: 'ChainMind ನಲ್ಲಿ ಹೊಂದುವ ಭಾಗ ಸಿಗಲಿಲ್ಲ, ಏನೂ ಬದಲಾಗಿಲ್ಲ.',
    fallbackWa: 'WhatsApp ನಲ್ಲಿ ಕೇಳಿ', fallbackMsgAsk: 'ನಮಸ್ಕಾರ {name}, {shop} ಇಂದ: {topic}?', fallbackMsgTell: 'ನಮಸ್ಕಾರ {name}, {shop} ಇಂದ: {topic}.',
    title: 'ಫೋನ್ ಕರೆ', transcript: 'ಮಾತುಕತೆ (ಪಠ್ಯ ಮಾತ್ರ, ಧ್ವನಿ ಉಳಿಸುವುದಿಲ್ಲ)', statusLabel: 'ಸ್ಥಿತಿ',
    expired: 'ದೃಢಪಡಿಸುವ ಸಮಯ ಮುಗಿಯಿತು. ಮತ್ತೆ ಹೇಳಿ.',
  },
  mr: {
    disclosure: 'नमस्कार, मी {shop} च्या वतीने फोन करणारी AI सहाय्यक बोलत आहे.',
    confirmAsk: '{name} ({phone}) ला फोन करून विचारू: "{topic}"? कॉल AI करेल आणि सुरुवातीलाच ती AI आहे असे सांगेल. हो म्हणा.',
    confirmTell: '{name} ({phone}) ला फोन करून सांगू: "{topic}"? कॉल AI करेल आणि सुरुवातीलाच ती AI आहे असे सांगेल. हो म्हणा.',
    cancelled: 'ठीक आहे, फोन केला नाही.',
    dialing: '{name} ला फोन लागत आहे…', ringing: 'रिंग जात आहे…', connected: 'बोलणे चालू आहे.',
    completed: 'कॉल संपला.', noAnswer: '{name} यांनी फोन उचलला नाही.', busy: '{name} यांचा फोन बिझी आहे.',
    failed: 'कॉल लागला नाही ({code}).', timeout: '90 सेकंद पूर्ण, कॉल बंद केला.', hungUp: 'कॉल बंद केला.',
    hangingUp: 'कॉल बंद करत आहे.', noActiveCall: 'आत्ता कोणताही कॉल चालू नाही.',
    notContact: '"{name}" सेव्ह केलेल्या संपर्कांत नाही. Settings → Phone contacts मध्ये नंबर जोडा.',
    ambiguous: '"{name}" नावाचे {n} संपर्क आहेत: {list}. पूर्ण नाव सांगा.',
    notAllowed: '{name} यांचा नंबर कॉल allowlist मध्ये नाही. सर्व्हर .env मधील CALL_ALLOWLIST मध्ये जोडा.',
    noPhone: '{name} यांचा फोन नंबर सेव्ह नाही.',
    notSetUp: 'फोन कॉल अजून सेट अप नाही ({code}). सर्व्हर .env मध्ये {missing} टाका. तोपर्यंत WhatsApp वर विचारू शकता.',
    noPublicUrl: 'कॉलसाठी PUBLIC_BASE_URL https सार्वजनिक पत्ता हवा, localhost नाही.',
    tunnelWarn: 'PUBLIC_BASE_URL trycloudflare पत्ता आहे: सर्व्हर रीस्टार्ट झाल्यावर बदलतो.',
    busyCall: 'एक कॉल आधीच चालू आहे.',
    answerDate: '{name} म्हणाले: "{answer}". तारीख: {date}.',
    answerDateRipple: '{name} म्हणाले {date}. ChainMind अपडेट करू? हो म्हणा.',
    answerNoDate: '{name} म्हणाले: "{answer}". यात तारीख मिळाली नाही.',
    answerTold: '{name} यांना सांगितले. ते म्हणाले: "{answer}".',
    onTime: '{dep} {date} पर्यंत, आधीच्या तारखेच्या आत. ChainMind बदलण्याची गरज नाही.',
    rippleNoDep: 'ChainMind मध्ये जुळणारा भाग मिळाला नाही, काही बदलले नाही.',
    fallbackWa: 'WhatsApp वर विचारा', fallbackMsgAsk: 'नमस्कार {name}, {shop} कडून: {topic}?', fallbackMsgTell: 'नमस्कार {name}, {shop} कडून: {topic}.',
    title: 'फोन कॉल', transcript: 'संभाषण (फक्त मजकूर, आवाज सेव्ह होत नाही)', statusLabel: 'स्थिती',
    expired: 'पुष्टी करण्याची वेळ संपली. पुन्हा सांगा.',
  },
};
export const CALL_TEXT_UNREVIEWED: CallLang[] = ['kn', 'mr'];

export function callLang(lang: string | null | undefined): CallLang {
  const l = String(lang || 'hi').slice(0, 2).toLowerCase();
  return l === 'en' || l === 'kn' || l === 'mr' ? l : 'hi';
}
export function callText(lang: string | null | undefined, key: CallTextKey, vars: Record<string, string | number> = {}): string {
  const L = callLang(lang);
  const s = T[L][key] ?? T.hi[key];
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
}
export const allCallTemplates = () => T;

const MONTH_NAMES: Record<CallLang, string[]> = {
  hi: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  kn: ['ಜನವರಿ', 'ಫೆಬ್ರವರಿ', 'ಮಾರ್ಚ್', 'ಏಪ್ರಿಲ್', 'ಮೇ', 'ಜೂನ್', 'ಜುಲೈ', 'ಆಗಸ್ಟ್', 'ಸೆಪ್ಟೆಂಬರ್', 'ಅಕ್ಟೋಬರ್', 'ನವೆಂಬರ್', 'ಡಿಸೆಂಬರ್'],
  mr: ['जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'],
};
/** "2026-12-14" -> "14 December" (template, never the LLM). */
export function callDateText(iso: string, lang: string | null | undefined): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTH_NAMES[callLang(lang)][Number(m[2]) - 1]}`;
}

/** Language name for the AI's instruction and the speech language code for the Live session. */
export const CALL_LANGUAGE: Record<CallLang, { name: string; code: string }> = {
  hi: { name: 'Hindi (simple spoken Hindi, Hinglish words are fine)', code: 'hi-IN' },
  en: { name: 'Indian English', code: 'en-IN' },
  kn: { name: 'Kannada', code: 'kn-IN' },
  mr: { name: 'Marathi', code: 'mr-IN' },
};
