// shared/panch.ts — Panch: neutral voice mediation over an open dispute.
// Panch SUGGESTS; the owner and the customer agree or not. Pure code here: the state machine, the owner's
// policy, claim parsing (numbers and dates are read by CODE from each claim's words), what the record
// supports, the options (at most 3) and every spoken line (templates, 4 languages, neutral wording).
// Nothing here writes; the server appends a NEW settlement event only after the owner's AND customer's "haan".
import { z } from 'zod';
import { analyseSpan } from './deal.js';
import { parseCallAnswerDate, callDateText } from './phoneCall.js';

// ── state machine ──
export const PANCH_STATES = ['OPEN', 'SIDE_A', 'SIDE_B', 'EVIDENCE', 'OPTIONS', 'SETTLE', 'DEFER', 'CLOSED'] as const;
export type PanchState = (typeof PANCH_STATES)[number];
const MOVES: Record<PanchState, PanchState[]> = {
  OPEN: ['SIDE_A', 'CLOSED'],
  SIDE_A: ['SIDE_B', 'CLOSED'],
  SIDE_B: ['EVIDENCE', 'CLOSED'],
  EVIDENCE: ['OPTIONS', 'CLOSED'],
  OPTIONS: ['SETTLE', 'DEFER', 'CLOSED'],
  SETTLE: ['OPTIONS', 'CLOSED'],
  DEFER: ['OPTIONS', 'CLOSED'],
  CLOSED: [],
};
export const canMove = (from: PanchState, to: PanchState) => MOVES[from].includes(to);
export const PANCH_SIDE_SECONDS = 120;
export const PANCH_HAAN_SECONDS = 60;
export const PANCH_SESSION_MINUTES = 20;

// ── owner policy ──
export interface PanchPolicy { max_discount_pct: number; max_discount_amount: number; allow_defer: boolean }
export const DEFAULT_PANCH_POLICY: PanchPolicy = { max_discount_pct: 10, max_discount_amount: 500, allow_defer: true };
export const PanchPolicySchema = z.object({
  max_discount_pct: z.number().int().min(0).max(50),
  max_discount_amount: z.number().int().min(0).max(100000),
  allow_defer: z.boolean(),
});
/** The most Panch may suggest without an extra "haan": the smaller of the % of the balance and the amount cap. */
export function concessionLimit(policy: PanchPolicy, balance: number): number {
  return Math.max(0, Math.min(policy.max_discount_amount, Math.floor((Math.max(0, balance) * policy.max_discount_pct) / 100)));
}

// ── claims (an extractor returns side + topic + the words; CODE reads the numbers) ──
export const PANCH_TOPICS = ['total', 'paid', 'balance', 'date', 'item', 'quality', 'other'] as const;
export type PanchTopic = (typeof PANCH_TOPICS)[number];
export type PanchSide = 'owner' | 'customer';
export const PanchClaimSchema = z.object({
  side: z.enum(['owner', 'customer']),
  topic: z.enum(PANCH_TOPICS),
  text: z.string().trim().min(1).max(400),
});
export const PanchClaimsSchema = z.object({ claims: z.array(PanchClaimSchema).max(40) });
export type PanchClaim = z.infer<typeof PanchClaimSchema>;
export interface ParsedClaim extends PanchClaim { amount: number | null; date: string | null }

const T_PAID = /(diya|diye|de diya|de diye|de chuka|de chuki|chuka diya|jama|advance|paid|pay kiya|payment|bhej diya|upi|ಕೊಟ್ಟ|ಪಾವತಿ|ಮುಂಗಡ|दिया|दिए|जमा|दिले|भरले|आगाऊ)/i;
const T_BALANCE = /(baaki|baki|bacha|udhaar|udhar|balance|remaining|ಬಾಕಿ|बाकी|बकाया|उधार|उरले)/i;
const T_TOTAL = /(total|kul|tay hua|tay tha|daam|dam|rate|price|lagega|lagenge|keemat|kimat|ಒಟ್ಟು|ಬೆಲೆ|कुल|दाम|तय|एकूण|किंमत|ठरले)/i;
const T_DATE = /(tareekh|tarikh|date|delivery|kal|parso|din|ready|taiyaar|ತಾರೀಖು|ದಿನ|ಡೆಲಿವರಿ|तारीख|डिलीवरी|दिवस|तारखेला)/i;
const T_QUALITY = /(kharab|kharaab|fit nahi|tight|loose|dheela|size|rang|colour|color|silai|ganda|toota|tuta|damage|ಕೆಟ್ಟ|ಸರಿ ಇಲ್ಲ|खराब|टूटा|ढीला|तंग|रंग|खराब आहे|फाटले)/i;

/** No-key fallback: each statement split into clauses; topic by keywords. */
export function claimsFromStatements(statements: Array<{ side: PanchSide; text: string }>): PanchClaim[] {
  const out: PanchClaim[] = [];
  for (const st of statements) {
    for (const part of st.text.split(/[.!?।,;]|\s+(?:aur|lekin|par|but|and|magar)\s+/i)) {
      const text = part.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const topic = topicOf(text);
      if (topic === 'other' && text.split(' ').length <= 2) continue; // 'nahi', 'dekhiye' … carry no claim
      out.push({ side: st.side, topic, text: text.slice(0, 400) });
    }
  }
  return out.slice(0, 40);
}

export function topicOf(text: string): PanchTopic {
  const f = analyseSpan({ speaker: 'unknown', text }, 0, new Date());
  const hasAmount = f.amounts.length > 0;
  if (hasAmount && T_BALANCE.test(text)) return 'balance';
  if (hasAmount && T_PAID.test(text)) return 'paid';
  if (hasAmount) return 'total';
  if (f.date || T_DATE.test(text)) return 'date';
  if (T_QUALITY.test(text)) return 'quality';
  if (f.item) return 'item';
  if (T_TOTAL.test(text)) return 'total';
  return 'other';
}

export function parseClaims(claims: PanchClaim[], reference: Date = new Date()): ParsedClaim[] {
  return claims.map((c) => {
    const f = analyseSpan({ speaker: 'unknown', text: c.text }, 0, reference);
    const amounts = f.amounts.map((a) => a.value);
    const amount = ['total', 'paid', 'balance'].includes(c.topic) && amounts.length ? amounts[amounts.length - 1] : null;
    const date = c.topic === 'date' ? parseCallAnswerDate(c.text, reference) : null;
    return { ...c, amount, date };
  });
}

// ── what the record supports ──
export interface PanchRecord {
  total: number; paid: number; balance: number; delivery_date: string | null; item: string | null;
  chain_ok: boolean;
  customer_reply: { kind: 'acknowledged' | 'disputed'; at: string; sha256: string | null } | null;
}
export type IntegrityCode = 'RECORD_SUPPORTS_OWNER' | 'RECORD_SUPPORTS_CUSTOMER' | 'BOTH_MATCH' | 'NEITHER_MATCH' | 'NO_RECORD' | 'VERIFY_FAIL';
export interface Finding { topic: PanchTopic | 'record'; code: IntegrityCode; record: number | string | null; owner: number | string | null; customer: number | string | null }
export interface Assessment { chain_ok: boolean; findings: Finding[]; gap: number }

const lastValue = (claims: ParsedClaim[], side: PanchSide, topic: PanchTopic) => {
  const hits = claims.filter((c) => c.side === side && c.topic === topic && (topic === 'date' ? c.date != null : c.amount != null));
  const h = hits[hits.length - 1];
  return h ? (topic === 'date' ? h.date : h.amount) : null;
};

export function assess(record: PanchRecord, claims: ParsedClaim[]): Assessment {
  if (!record.chain_ok) return { chain_ok: false, findings: [{ topic: 'record', code: 'VERIFY_FAIL', record: null, owner: null, customer: null }], gap: 0 };
  const findings: Finding[] = [];
  let gap = 0;
  const recValue: Record<'total' | 'paid' | 'balance' | 'date', number | string | null> = { total: record.total, paid: record.paid, balance: record.balance, date: record.delivery_date };
  for (const topic of ['total', 'paid', 'balance', 'date'] as const) {
    const o = lastValue(claims, 'owner', topic);
    const c = lastValue(claims, 'customer', topic);
    if (o == null && c == null) continue;
    const rec = recValue[topic];
    if (rec == null) { findings.push({ topic, code: 'NO_RECORD', record: null, owner: o, customer: c }); continue; }
    const om = o != null && o === rec;
    const cm = c != null && c === rec;
    // one side silent: a match supports that side; a difference is only "differs from what was said"
    const code: IntegrityCode = om && cm ? 'BOTH_MATCH' : om ? 'RECORD_SUPPORTS_OWNER' : cm ? 'RECORD_SUPPORTS_CUSTOMER' : 'NEITHER_MATCH';
    findings.push({ topic, code, record: rec, owner: o, customer: c });
    if (topic !== 'date') {
      const a = typeof o === 'number' ? o : null; const b = typeof c === 'number' ? c : null;
      const d = a != null && b != null ? Math.abs(a - b) : a != null ? Math.abs(a - (rec as number)) : b != null ? Math.abs(b - (rec as number)) : 0;
      gap = Math.max(gap, d);
    }
  }
  for (const topic of ['quality', 'item', 'other'] as const) {
    if (claims.some((c) => c.topic === topic)) findings.push({ topic, code: 'NO_RECORD', record: null, owner: null, customer: null });
  }
  return { chain_ok: true, findings, gap };
}

// ── options (at most 3) ──
export type OptionKind = 'AS_AGREED' | 'CONCESSION' | 'DEFER';
export interface PanchOption { kind: OptionKind; amount: number; new_balance: number; above_limit: boolean; limit: number }
const round10 = (n: number) => Math.max(10, Math.round(n / 10) * 10);

export function buildOptions(record: PanchRecord, a: Assessment, policy: PanchPolicy): PanchOption[] {
  const balance = Math.max(0, record.balance);
  const limit = concessionLimit(policy, balance);
  const deferOpt: PanchOption = { kind: 'DEFER', amount: 0, new_balance: balance, above_limit: false, limit };
  // a record that fails its check is not a base for any money change: only "later" is suggested
  if (!a.chain_ok) return [deferOpt];
  const out: PanchOption[] = [{ kind: 'AS_AGREED', amount: 0, new_balance: balance, above_limit: false, limit }];
  const base = a.gap > 0 ? round10(a.gap / 2) : limit;
  const amount = Math.min(base, balance);
  if (amount > 0) out.push({ kind: 'CONCESSION', amount, new_balance: balance - amount, above_limit: amount > limit, limit });
  if (policy.allow_defer) out.push(deferOpt);
  return out.slice(0, 3);
}

// ── voice commands ──
export type PanchCommand =
  | { kind: 'open'; name: string | null } | { kind: 'close' } | { kind: 'done' } | { kind: 'choose'; index: number } | { kind: 'play' }
  | { kind: 'yes' } | { kind: 'no' }
  | { kind: 'policy_show' } | { kind: 'policy_pct'; value: number } | { kind: 'policy_amount'; value: number } | { kind: 'policy_defer'; value: boolean };
const clean = (s: string) => s.toLowerCase().replace(/[,.!?।]/g, ' ').replace(/\s+/g, ' ').trim();
const ORD: Record<string, number> = { pehla: 0, pahla: 0, first: 0, ek: 0, '1': 0, 'ಮೊದಲನೆಯದು': 0, 'ಒಂದು': 0, 'पहला': 0, 'पहिला': 0, doosra: 1, dusra: 1, second: 1, do: 1, '2': 1, 'ಎರಡನೆಯದು': 1, 'ಎರಡು': 1, 'दूसरा': 1, 'दुसरा': 1, teesra: 2, tisra: 2, third: 2, teen: 2, '3': 2, 'ಮೂರನೆಯದು': 2, 'ಮೂರು': 2, 'तीसरा': 2, 'तिसरा': 2 };

export function detectPanchCommand(text: string): PanchCommand | null {
  const t = clean(text);
  if (!t) return null;
  const open = t.match(/^(?:(.+?)\s+(?:ke|ka|ki)\s+(?:liye\s+|order\s+(?:pe|par)\s+|maamle\s+(?:mein|me)\s+|jhagde\s+(?:mein|me)\s+)?)?(?:panch\s+(?:ko\s+)?bulao|panch\s+bulaiye|panchayat\s+karo)$/)
    || t.match(/^(?:call the panch|panch please|mediate|call the mediator|open mediator|mediator please)(?:\s+for\s+(.+))?$/) || t.match(/^(?:(.+?)\s+)?(?:पंच बुलाओ|पंच को बुलाओ|ಪಂಚ್ ಕರೆಯಿರಿ|ಪಂಚ ಕರೆಯಿರಿ|पंच बोलवा)$/);
  if (open) return { kind: 'open', name: open[1] ? open[1].replace(/^(?:the|order)\s+/, '').trim() || null : null };
  if (/^(panch band karo|panch band|panch khatam|panch khatam karo|close panch|stop panch|पंच बंद करो|ಪಂಚ್ ನಿಲ್ಲಿಸಿ|पंच बंद करा)$/.test(t)) return { kind: 'close' };
  if (/^(clip sunao|record sunao|awaaz sunao|recording sunao|play clip|play the clip|क्लिप सुनाओ|ಕ್ಲಿಪ್ ಕೇಳಿಸಿ|क्लिप ऐकवा)$/.test(t)) return { kind: 'play' };
  if (/^(panch niyam dikhao|panch policy|panch niyam|panch policy dikhao|show panch policy|पंच नियम|ಪಂಚ್ ನಿಯಮ|पंच नियम दाखवा)$/.test(t)) return { kind: 'policy_show' };
  const pol = t.match(/^panch\s+(?:chhoot\s+|chhut\s+|discount\s+)?(?:seema|limit)\s+(\d{1,6})\s*(percent|pratishat|%|rupaye|rupay|rupees|rs)$/);
  if (pol) return /^(percent|pratishat|%)$/.test(pol[2]) ? { kind: 'policy_pct', value: Number(pol[1]) } : { kind: 'policy_amount', value: Number(pol[1]) };
  if (/^panch\s+baad\s+mein\s+(allow\s+karo|chalega|theek|ha|haan)$/.test(t) || t === 'panch allow defer') return { kind: 'policy_defer', value: true };
  if (/^panch\s+baad\s+mein\s+(mat\s+karo|nahi|band\s+karo|na)$/.test(t) || t === 'panch no defer') return { kind: 'policy_defer', value: false };
  if (/^(bas|bas itna|bas itna hi|meri baat khatam|meri baat ho gayi|ho gaya|that's all|thats all|done|ಅಷ್ಟೇ|ಮುಗಿಯಿತು|बस|बस इतना|झाले|इतकेच)$/.test(t)) return { kind: 'done' };
  if (/^(haan|haa|han|haan ji|ji haan|yes|ha|ಹೌದು|हाँ|हां|हो|होय)$/.test(t)) return { kind: 'yes' };
  if (/^(nahi|nahin|no|na|ನಹಿ|ಇಲ್ಲ|नहीं|नाही)$/.test(t)) return { kind: 'no' };
  const ch = t.match(/^(?:option\s+|rasta\s+|number\s+)?(\S+)(?:\s+(?:wala|waala|rasta|option|vala))?$/);
  if (ch && ORD[ch[1]] !== undefined) return { kind: 'choose', index: ORD[ch[1]] };
  return null;
}

// ── spoken lines (kn/mr unreviewed). Neutral: Panch suggests; it never says who is right. ──
export type PanchLang = 'hi' | 'en' | 'kn' | 'mr';
export type PanchKey =
  | 'intro' | 'noDispute' | 'sideA' | 'sideB' | 'heardA' | 'evidence' | 'clip' | 'noClip' | 'optionsIntro' | 'chooseWhich'
  | 'optAsAgreed' | 'optConcession' | 'optDefer' | 'readSettle' | 'readDefer' | 'aboveLimit' | 'askOwner' | 'askCustomer'
  | 'settled' | 'deferred' | 'closed' | 'timeoutSide' | 'timeoutHaan' | 'expired' | 'ownerNo' | 'customerNo' | 'unclear'
  | 'policyRead' | 'policyConfirm' | 'policySaved' | 'policyNotSaved' | 'notUnderstoodSide' | 'claimsByCode'
  | 'f_RECORD_SUPPORTS_OWNER' | 'f_RECORD_SUPPORTS_CUSTOMER' | 'f_BOTH_MATCH' | 'f_NEITHER_MATCH' | 'f_NO_RECORD' | 'f_VERIFY_FAIL' | 'replyAck' | 'replyDisputed';
const P: Record<PanchLang, Record<PanchKey, string>> = {
  hi: {
    intro: 'Main Panch hoon. Main dono ki baat sunta hoon, record dikhata hoon aur raaste sujhata hoon. Tay aap dono karenge. {name} ka maamla: {item}.',
    noDispute: 'Koi khula vivaad nahi mila. Pehle grahak ka "Nahi" aana chahiye, ya Dispute Twin dekhiye.',
    sideA: 'Dukaandaar ji, apni baat boliye. Khatam ho to "bas" kahiye.',
    sideB: 'Ab grahak ji, aap apni baat boliye. Khatam ho to "bas" kahiye.',
    heardA: 'Sun liya.',
    evidence: 'Record yeh kehta hai:',
    clip: 'Grahak ki {when} ki clip hai; sunne ke liye "clip sunao".',
    noClip: 'Is order par grahak ki koi clip nahi hai.',
    optionsIntro: 'Raaste:',
    chooseWhich: 'Kaunsa raasta? "pehla", "doosra" ya "teesra" boliye.',
    optAsAgreed: 'Jaisa record mein hai: baaki {balance}.',
    optConcession: '{amount} ki chhoot: naya baaki {newBalance}.',
    optDefer: 'Abhi kuch tay na karein, baad mein baat karein. Vivaad khula rahega.',
    readSettle: 'Sujhav: {line}',
    readDefer: 'Sujhav: baad mein baat karein. Kuch nahi badlega.',
    aboveLimit: 'Yeh chhoot aapki seema {limit} se zyada hai. Phir bhi sujhav rakhein? Dukaandaar ji, haan ya nahi.',
    askOwner: 'Dukaandaar ji, aap maante hain? Haan ya nahi.',
    askCustomer: 'Grahak ji, aap maante hain? Haan boliye; aapki awaaz record mein judegi.',
    settled: 'Dono ne haan kaha. Samjhauta record mein jud gaya. Panch band.',
    deferred: 'Baad mein baat hogi. Vivaad khula hai. Panch band.',
    closed: 'Panch band. Kuch nahi likha gaya.',
    timeoutSide: 'Samay pura hua, aage badhte hain.',
    timeoutHaan: 'Jawab nahi mila. Raaste phir se:',
    expired: 'Panch ka samay khatam. Kuch nahi likha gaya.',
    ownerNo: 'Theek hai. Raaste phir se:',
    customerNo: 'Grahak ne nahi kaha. Kuch nahi likha gaya. Raaste phir se:',
    unclear: 'Samajh nahi aaya.',
    policyRead: 'Panch niyam: chhoot {pct} pratishat ya {amount} tak, jo kam ho. Baad mein baat: {defer}.',
    policyConfirm: 'Panch niyam badlun: {what}? Haan ya nahi.',
    policySaved: 'Panch niyam save hua.',
    policyNotSaved: 'Niyam nahi badla.',
    notUnderstoodSide: 'Kuch sunai nahi diya. Apni baat boliye ya "bas" kahiye.',
    claimsByCode: 'AI set nahi hai; baatein code ne padhi.',
    f_RECORD_SUPPORTS_OWNER: '{topic}: record mein {record} hai; yeh dukaandaar ki baat se mel khata hai.',
    f_RECORD_SUPPORTS_CUSTOMER: '{topic}: record mein {record} hai; yeh grahak ki baat se mel khata hai.',
    f_BOTH_MATCH: '{topic}: record mein {record} hai; dono ki baat isse mel khati hai.',
    f_NEITHER_MATCH: '{topic}: record mein {record} hai; yeh kahi gayi baat se alag hai.',
    f_NO_RECORD: '{topic}: iska record nahi hai.',
    f_VERIFY_FAIL: 'Record ki jaanch poori nahi hui; hash mel nahi khaya. Is record ke bharose kuch tay na karein.',
    replyAck: 'Grahak ne {when} ko link par haan kaha tha.',
    replyDisputed: 'Grahak ne {when} ko link par nahi kaha tha.',
  },
  en: {
    intro: 'I am Panch. I listen to both of you, show the record and suggest ways forward. You two agree on what to do. {name}\'s matter: {item}.',
    noDispute: 'No open dispute was found. The customer\'s "No" comes first, or open Dispute Twin.',
    sideA: 'Owner, please tell your side. Say "bas" when done.',
    sideB: 'Now the customer, please tell your side. Say "bas" when done.',
    heardA: 'Heard.',
    evidence: 'The record says:',
    clip: 'There is a customer clip from {when}; say "clip sunao" to hear it.',
    noClip: 'There is no customer clip on this order.',
    optionsIntro: 'Ways forward:',
    chooseWhich: 'Which one? Say "pehla", "doosra" or "teesra".',
    optAsAgreed: 'As in the record: balance {balance}.',
    optConcession: '{amount} off: new balance {newBalance}.',
    optDefer: 'Agree nothing now and talk later. The dispute stays open.',
    readSettle: 'Suggestion: {line}',
    readDefer: 'Suggestion: talk later. Nothing changes.',
    aboveLimit: 'This is more than your limit of {limit}. Keep it as a suggestion anyway? Owner, yes or no.',
    askOwner: 'Owner, do you agree? Yes or no.',
    askCustomer: 'Customer, do you agree? Say haan; your voice is added to the record.',
    settled: 'Both said yes. The settlement is added to the record. Panch closed.',
    deferred: 'You can talk later. The dispute is open. Panch closed.',
    closed: 'Panch closed. Nothing was written.',
    timeoutSide: 'Time is up; moving on.',
    timeoutHaan: 'No answer. The ways forward again:',
    expired: 'Panch timed out. Nothing was written.',
    ownerNo: 'Okay. The ways forward again:',
    customerNo: 'The customer said no. Nothing was written. The ways forward again:',
    unclear: 'I did not get that.',
    policyRead: 'Panch rules: up to {pct} percent or {amount} off, whichever is less. Talk later allowed: {defer}.',
    policyConfirm: 'Change the Panch rule: {what}? Yes or no.',
    policySaved: 'Panch rules saved.',
    policyNotSaved: 'Rules not changed.',
    notUnderstoodSide: 'Nothing was heard. Speak, or say "bas".',
    claimsByCode: 'AI is not set up; the words were read by code.',
    f_RECORD_SUPPORTS_OWNER: '{topic}: the record shows {record}; this matches the owner\'s words.',
    f_RECORD_SUPPORTS_CUSTOMER: '{topic}: the record shows {record}; this matches the customer\'s words.',
    f_BOTH_MATCH: '{topic}: the record shows {record}; both of you said the same.',
    f_NEITHER_MATCH: '{topic}: the record shows {record}; this differs from what was said.',
    f_NO_RECORD: '{topic}: there is no record of this.',
    f_VERIFY_FAIL: 'The record check did not pass; a hash does not match. Do not settle on this record.',
    replyAck: 'The customer said yes on the link on {when}.',
    replyDisputed: 'The customer said no on the link on {when}.',
  },
  kn: {
    intro: 'ನಾನು ಪಂಚ್. ಇಬ್ಬರ ಮಾತು ಕೇಳಿ, ದಾಖಲೆ ತೋರಿಸಿ, ದಾರಿಗಳನ್ನು ಸೂಚಿಸುತ್ತೇನೆ. ನೀವಿಬ್ಬರೂ ಒಪ್ಪಬೇಕು. {name}: {item}.',
    noDispute: 'ತೆರೆದ ವಿವಾದ ಇಲ್ಲ.',
    sideA: 'ಅಂಗಡಿಯವರೇ, ನಿಮ್ಮ ಮಾತು ಹೇಳಿ. ಮುಗಿದಾಗ "ಅಷ್ಟೇ" ಹೇಳಿ.',
    sideB: 'ಈಗ ಗ್ರಾಹಕರೇ, ನಿಮ್ಮ ಮಾತು ಹೇಳಿ. ಮುಗಿದಾಗ "ಅಷ್ಟೇ" ಹೇಳಿ.',
    heardA: 'ಕೇಳಿದೆ.',
    evidence: 'ದಾಖಲೆ ಹೇಳುವುದು:',
    clip: '{when} ರ ಗ್ರಾಹಕರ ಕ್ಲಿಪ್ ಇದೆ.',
    noClip: 'ಗ್ರಾಹಕರ ಕ್ಲಿಪ್ ಇಲ್ಲ.',
    optionsIntro: 'ದಾರಿಗಳು:',
    chooseWhich: 'ಯಾವುದು? ಮೊದಲನೆಯದು, ಎರಡನೆಯದು ಅಥವಾ ಮೂರನೆಯದು.',
    optAsAgreed: 'ದಾಖಲೆಯಂತೆ: ಬಾಕಿ {balance}.',
    optConcession: '{amount} ರಿಯಾಯಿತಿ: ಹೊಸ ಬಾಕಿ {newBalance}.',
    optDefer: 'ಈಗ ಏನೂ ಒಪ್ಪಬೇಡಿ, ನಂತರ ಮಾತಾಡಿ.',
    readSettle: 'ಸೂಚನೆ: {line}',
    readDefer: 'ಸೂಚನೆ: ನಂತರ ಮಾತಾಡಿ.',
    aboveLimit: 'ಇದು ನಿಮ್ಮ ಮಿತಿ {limit} ಗಿಂತ ಹೆಚ್ಚು. ಆದರೂ? ಹೌದು ಅಥವಾ ಇಲ್ಲ.',
    askOwner: 'ಅಂಗಡಿಯವರೇ, ಒಪ್ಪುತ್ತೀರಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ.',
    askCustomer: 'ಗ್ರಾಹಕರೇ, ಒಪ್ಪುತ್ತೀರಾ? ಹೌದು ಹೇಳಿ; ನಿಮ್ಮ ಧ್ವನಿ ದಾಖಲೆಗೆ ಸೇರುತ್ತದೆ.',
    settled: 'ಇಬ್ಬರೂ ಹೌದು ಎಂದರು. ದಾಖಲೆಗೆ ಸೇರಿದೆ.',
    deferred: 'ನಂತರ ಮಾತಾಡಿ. ವಿವಾದ ತೆರೆದಿದೆ.',
    closed: 'ಪಂಚ್ ಮುಗಿದಿದೆ. ಏನೂ ಬರೆದಿಲ್ಲ.',
    timeoutSide: 'ಸಮಯ ಮುಗಿಯಿತು.',
    timeoutHaan: 'ಉತ್ತರ ಸಿಗಲಿಲ್ಲ. ದಾರಿಗಳು:',
    expired: 'ಸಮಯ ಮುಗಿಯಿತು. ಏನೂ ಬರೆದಿಲ್ಲ.',
    ownerNo: 'ಸರಿ. ದಾರಿಗಳು:',
    customerNo: 'ಗ್ರಾಹಕರು ಇಲ್ಲ ಎಂದರು. ದಾರಿಗಳು:',
    unclear: 'ಅರ್ಥವಾಗಲಿಲ್ಲ.',
    policyRead: 'ಪಂಚ್ ನಿಯಮ: {pct}% ಅಥವಾ {amount} ವರೆಗೆ. ನಂತರ: {defer}.',
    policyConfirm: 'ನಿಯಮ ಬದಲಿಸಲೇ: {what}?',
    policySaved: 'ನಿಯಮ ಉಳಿಸಲಾಗಿದೆ.',
    policyNotSaved: 'ನಿಯಮ ಬದಲಾಗಿಲ್ಲ.',
    notUnderstoodSide: 'ಏನೂ ಕೇಳಿಸಲಿಲ್ಲ.',
    claimsByCode: 'AI ಇಲ್ಲ; ಕೋಡ್ ಓದಿದೆ.',
    f_RECORD_SUPPORTS_OWNER: '{topic}: ದಾಖಲೆಯಲ್ಲಿ {record}; ಅಂಗಡಿಯವರ ಮಾತಿಗೆ ಹೊಂದುತ್ತದೆ.',
    f_RECORD_SUPPORTS_CUSTOMER: '{topic}: ದಾಖಲೆಯಲ್ಲಿ {record}; ಗ್ರಾಹಕರ ಮಾತಿಗೆ ಹೊಂದುತ್ತದೆ.',
    f_BOTH_MATCH: '{topic}: ದಾಖಲೆಯಲ್ಲಿ {record}; ಇಬ್ಬರ ಮಾತಿಗೂ ಹೊಂದುತ್ತದೆ.',
    f_NEITHER_MATCH: '{topic}: ದಾಖಲೆಯಲ್ಲಿ {record}; ಹೇಳಿದ ಮಾತಿಗಿಂತ ಬೇರೆ.',
    f_NO_RECORD: '{topic}: ದಾಖಲೆ ಇಲ್ಲ.',
    f_VERIFY_FAIL: 'ದಾಖಲೆ ಪರಿಶೀಲನೆ ಆಗಲಿಲ್ಲ. ಇದರ ಮೇಲೆ ಏನೂ ಒಪ್ಪಬೇಡಿ.',
    replyAck: 'ಗ್ರಾಹಕರು {when} ರಂದು ಲಿಂಕ್‌ನಲ್ಲಿ ಹೌದು ಎಂದಿದ್ದರು.',
    replyDisputed: 'ಗ್ರಾಹಕರು {when} ರಂದು ಲಿಂಕ್‌ನಲ್ಲಿ ಇಲ್ಲ ಎಂದಿದ್ದರು.',
  },
  mr: {
    intro: 'मी पंच. दोघांचे ऐकतो, नोंद दाखवतो आणि मार्ग सुचवतो. ठरवायचे तुम्ही दोघांनी. {name}: {item}.',
    noDispute: 'उघडा वाद सापडला नाही.',
    sideA: 'दुकानदार, तुमची बाजू सांगा. झाल्यावर "बस" म्हणा.',
    sideB: 'आता ग्राहक, तुमची बाजू सांगा. झाल्यावर "बस" म्हणा.',
    heardA: 'ऐकले.',
    evidence: 'नोंद सांगते:',
    clip: '{when} ची ग्राहकाची क्लिप आहे.',
    noClip: 'ग्राहकाची क्लिप नाही.',
    optionsIntro: 'मार्ग:',
    chooseWhich: 'कोणता? पहिला, दुसरा किंवा तिसरा.',
    optAsAgreed: 'नोंदीप्रमाणे: बाकी {balance}.',
    optConcession: '{amount} सूट: नवीन बाकी {newBalance}.',
    optDefer: 'आता काही ठरवू नका, नंतर बोला.',
    readSettle: 'सूचना: {line}',
    readDefer: 'सूचना: नंतर बोला.',
    aboveLimit: 'ही सूट तुमच्या मर्यादेपेक्षा ({limit}) जास्त आहे. तरीही? हो किंवा नाही.',
    askOwner: 'दुकानदार, मान्य आहे? हो किंवा नाही.',
    askCustomer: 'ग्राहक, मान्य आहे? हो म्हणा; तुमचा आवाज नोंदीत जोडला जातो.',
    settled: 'दोघांनी हो म्हटले. नोंदीत जोडले.',
    deferred: 'नंतर बोला. वाद उघडा आहे.',
    closed: 'पंच बंद. काहीही लिहिले नाही.',
    timeoutSide: 'वेळ संपली.',
    timeoutHaan: 'उत्तर आले नाही. मार्ग:',
    expired: 'वेळ संपली. काहीही लिहिले नाही.',
    ownerNo: 'ठीक. मार्ग:',
    customerNo: 'ग्राहकाने नाही म्हटले. मार्ग:',
    unclear: 'समजले नाही.',
    policyRead: 'पंच नियम: {pct}% किंवा {amount} पर्यंत. नंतर: {defer}.',
    policyConfirm: 'नियम बदलू: {what}?',
    policySaved: 'नियम जतन केला.',
    policyNotSaved: 'नियम बदलला नाही.',
    notUnderstoodSide: 'काही ऐकू आले नाही.',
    claimsByCode: 'AI नाही; कोडने वाचले.',
    f_RECORD_SUPPORTS_OWNER: '{topic}: नोंदीत {record}; हे दुकानदाराच्या बोलण्याशी जुळते.',
    f_RECORD_SUPPORTS_CUSTOMER: '{topic}: नोंदीत {record}; हे ग्राहकाच्या बोलण्याशी जुळते.',
    f_BOTH_MATCH: '{topic}: नोंदीत {record}; दोघांच्या बोलण्याशी जुळते.',
    f_NEITHER_MATCH: '{topic}: नोंदीत {record}; सांगितलेल्यापेक्षा वेगळे.',
    f_NO_RECORD: '{topic}: याची नोंद नाही.',
    f_VERIFY_FAIL: 'नोंदीची तपासणी झाली नाही. यावर काही ठरवू नका.',
    replyAck: 'ग्राहकाने {when} ला लिंकवर हो म्हटले होते.',
    replyDisputed: 'ग्राहकाने {when} ला लिंकवर नाही म्हटले होते.',
  },
};
const TOPIC: Record<PanchLang, Record<PanchTopic | 'record', string>> = {
  hi: { total: 'Kul daam', paid: 'Diya hua paisa', balance: 'Baaki', date: 'Delivery ki tareekh', item: 'Cheez', quality: 'Kaam ki quality', other: 'Baaki baatein', record: 'Record' },
  en: { total: 'Total', paid: 'Paid so far', balance: 'Balance', date: 'Delivery date', item: 'Item', quality: 'Quality of work', other: 'Other points', record: 'Record' },
  kn: { total: 'ಒಟ್ಟು', paid: 'ಕೊಟ್ಟದ್ದು', balance: 'ಬಾಕಿ', date: 'ಡೆಲಿವರಿ ದಿನಾಂಕ', item: 'ವಸ್ತು', quality: 'ಕೆಲಸದ ಗುಣಮಟ್ಟ', other: 'ಇತರೆ', record: 'ದಾಖಲೆ' },
  mr: { total: 'एकूण', paid: 'दिलेले', balance: 'बाकी', date: 'डिलिव्हरी तारीख', item: 'वस्तू', quality: 'कामाचा दर्जा', other: 'इतर', record: 'नोंद' },
};
export const PANCH_UNREVIEWED: PanchLang[] = ['kn', 'mr'];
export const panchLang = (l: string | null | undefined): PanchLang => { const x = String(l || 'hi').slice(0, 2); return x === 'en' || x === 'kn' || x === 'mr' ? x : 'hi'; };
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_m, k) => (v[k] != null ? String(v[k]) : ''));
export const inrText = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
export function panchText(lang: string | null | undefined, key: PanchKey, vars: Record<string, string | number> = {}): string {
  return fill(P[panchLang(lang)][key], vars).replace(/\s+/g, ' ').trim();
}
export function allPanchTemplates(): string[] { return Object.values(P).flatMap((m) => Object.values(m)).concat(Object.values(TOPIC).flatMap((m) => Object.values(m))); }

const valueText = (v: number | string | null, topic: string, lang: string) => (v == null ? '' : topic === 'date' ? callDateText(String(v), lang) : inrText(Number(v)));
export function findingLine(lang: string, f: Finding): string {
  return panchText(lang, `f_${f.code}` as PanchKey, { topic: TOPIC[panchLang(lang)][f.topic], record: valueText(f.record, f.topic, lang) });
}
export function optionLine(lang: string, o: PanchOption, balance: number): string {
  if (o.kind === 'AS_AGREED') return panchText(lang, 'optAsAgreed', { balance: inrText(balance) });
  if (o.kind === 'CONCESSION') return panchText(lang, 'optConcession', { amount: inrText(o.amount), newBalance: inrText(o.new_balance) });
  return panchText(lang, 'optDefer');
}
export function optionsSpeech(lang: string, opts: PanchOption[], balance: number): string {
  return `${panchText(lang, 'optionsIntro')} ${opts.map((o, i) => `${i + 1}. ${optionLine(lang, o, balance)}`).join(' ')} ${panchText(lang, 'chooseWhich')}`;
}

/** Words Panch never says (it suggests; it does not judge). Checked in tests over every template. */
export const PANCH_BANNED = /(\b(jhooth|jhoot|jhootha|jhuth|liar|lying|lie|jeet|jeeta|jeete|haar|haara|haare|faisla|faisle|decision|decided|verdict|guilty|proof|legally binding|guaranteed|will)\b|झूठ|जीत|हार|फैसला|फ़ैसला|निर्णय|ಸುಳ್ಳು|ಗೆಲುವು|ಸೋಲು|ತೀರ್ಪು|खोटे|खोटं|जिंक)/i;
