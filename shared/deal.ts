// shared/deal.ts — Baat Pakki: turn a listened haggle into final order terms.
// The AI (or the browser transcript) only gives raw spans: who spoke and what they said, verbatim.
// CODE decides everything else: which offer was accepted, per-unit vs total, quantity, advance,
// delivery date (Asia/Kolkata), the customer, and every total. Anything unclear is marked
// AMBIGUOUS and asked back one question at a time. Nothing here writes; "haan" on the existing
// order proposal creates the order.
import { z } from 'zod';
import { spokenNumbers } from './productSpeech.js';
import { parseCallAnswerDate } from './phoneCall.js';

// ── raw spans (the only thing an extractor may return) ──
export const DEAL_SPEAKERS = ['owner', 'customer', 'unknown'] as const;
export type DealSpeaker = (typeof DEAL_SPEAKERS)[number];
export const DealSpanSchema = z.object({
  speaker: z.enum(DEAL_SPEAKERS),
  text: z.string().trim().min(1).max(500),
});
export const DealSpansSchema = z.object({ spans: z.array(DealSpanSchema).max(200) });
export type DealSpan = z.infer<typeof DealSpanSchema>;

export const DEAL_MAX_SECONDS = 180;
export const DEAL_MAX_PRICE = 1_000_000;
export const DEAL_MAX_QTY = 500;

// ── lexicons (hi / Hinglish / en / kn / mr) ──
const ACCEPT = /(^|[\s,.!])(theek hai|thik hai|thik he|theek he|tik hai|chalo|chaliye|done|deal|pakka|pakki|ok|okay|okk|manzoor|manjoor|chalega|chal jayega|chal jaega|fine|agreed|sahi hai|haan ji|ha ji|thik|theek|de dijiye|kar dijiye|bana dijiye|ठीक है|ठीक|चलेगा|पक्का|मंजूर|डन|ओके|ಸರಿ|ಆಯ್ತು|ಓಕೆ|ಡನ್|ಒಪ್ಪಿಗೆ|ठीक आहे|चालेल|बरं|पक्कं|मान्य)(?=$|[\s,.!?])/i;
const REJECT = /(^|[\s,.!])(nahi|nahin|nai|no|bahut zyada|bahut jyada|zyada hai|jyada hai|mehenga|mahanga|kam karo|kam kijiye|kam kar do|itna nahi|nako|नहीं|ज़्यादा|ज्यादा|महंगा|कम करो|ಬೇಡ|ಜಾಸ್ತಿ|ಕಡಿಮೆ ಮಾಡಿ|नको|जास्त|कमी करा)(?=$|[\s,.!?])/i;
const QUESTION = /\?\s*$|(^|\s)(kya|kyaa|kitna|kitne|kitni|kab|how much|when|क्या|कितना|कितने|ಎಷ್ಟು|ಯಾವಾಗ|किती|कधी)(?=$|\s)/i;
const ADVANCE = /^(advance|adwans|advans|edvans|bayana|bayaana|abhi|jama|token|pehle|एडवांस|अग्रिम|बयाना|अभी|ಮುಂಗಡ|ಅಡ್ವಾನ್ಸ್|ಈಗ|आगाऊ|अ‍ॅडव्हान्स|आत्ता)$/i;
const PIECE = /^(piece|pieces|pees|pis|peice|nag|jode|joda|jodi|set|sets|pc|pcs|नग|पीस|जोड़ी|ಪೀಸ್|ಜೊತೆ|नग|जोडी)$/i;
const DATE_NEXT = /^(tareekh|tarikh|tarik|tariq|date|din|days?|tak|ko|th|st|nd|rd|तारीख|तारीख़|दिन|को|ತಾರೀಖು|ತಾರೀಖಿನಂದು|ದಿನ|तारखेला|तारीख|दिवस|jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december|janvari|farvari|disambar|दिसंबर|जनवरी|ಡಿಸೆಂಬರ್|ಜನವರಿ|डिसेंबर|जानेवारी)$/i;
const MONTH_PREV = /^(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)$/i;
const EACH_PHRASES: RegExp[] = [
  /\b(ek|1)\s+(ka|ki|ke)\b/g, /\bhar\s+ek\b/g, /\bper\s+(piece|pees|pis|peice|nag)\b/g, /\bper\b/g, /\beach\b/g, /\bprati\b/g,
  /\b(piece|pees|pis|nag)\s+(ka|ki|ke)\b/g, /एक का|एक की|एक के|हर एक|प्रति|प्रत्येकी|एकाला|ಒಂದಕ್ಕೆ|ಒಂದು ಪೀಸ್‌ಗೆ|ಒಂದು ಪೀಸಿಗೆ|ಪ್ರತಿ/g,
];
const TOTAL_PHRASES: RegExp[] = [
  /\bsab\s+mila\s*(ke|kar)\b/g, /\btotal\b/g, /\bkul\b/g, /\b(dono|donon|teeno|teenon|chaaron|saare|sabhi|sab)\s+(ka|ke|ki)\b/g, /\bpura\b/g, /\baltogether\b/g,
  /सब मिलाकर|कुल|दोनों का|तीनों का|ಒಟ್ಟು|ಎಲ್ಲಾ ಸೇರಿ|एकूण|मिळून|सगळे मिळून/g,
];
const VERB_DO = /\b(de|kar|le|bana|rakh|bhej|dikha|likh|bata|chhod|laga|ghata|kam\s+kar)\s+do\b/g;

/** canonical item words; first entry of a group is the display name */
const ITEM_GROUPS: string[][] = [
  ['shirt', 'shirts', 'kameez', 'शर्ट', 'ಶರ್ಟ್', 'शर्ट्स'], ['kurta', 'kurte', 'kurtas', 'कुर्ता', 'ಕುರ್ತಾ'], ['kurti', 'kurtis', 'कुर्ती'],
  ['pant', 'pants', 'trouser', 'trousers', 'patloon', 'पैंट', 'ಪ್ಯಾಂಟ್', 'पँट'], ['blouse', 'blouses', 'ब्लाउज', 'ಬ್ಲೌಸ್', 'ब्लाउज़'],
  ['suit', 'suits', 'सूट', 'ಸೂಟ್'], ['salwar', 'सलवार'], ['lehenga', 'lehnga', 'लहंगा'], ['sherwani', 'शेरवानी'], ['coat', 'blazer', 'कोट'],
  ['jacket', 'jackets'], ['dress', 'frock'], ['uniform', 'uniforms', 'यूनिफॉर्म'], ['saree fall', 'fall'],
  ['service', 'servicing', 'सर्विस', 'ಸರ್ವಿಸ್', 'सर्व्हिस'], ['brake', 'brakes', 'ब्रेक'], ['clutch', 'क्लच'], ['tyre', 'tyres', 'tire', 'टायर'],
  ['battery', 'बैटरी'], ['oil change'], ['denting', 'painting'],
  ['table', 'tables', 'टेबल', 'ಟೇಬಲ್'], ['chair', 'chairs', 'kursi', 'कुर्सी', 'ಕುರ್ಚಿ'], ['almirah', 'almari', 'almaari', 'अलमारी'],
  ['bed', 'palang', 'पलंग'], ['door', 'darwaza', 'darwaja', 'दरवाज़ा', 'दरवाजा', 'ಬಾಗಿಲು'], ['window', 'khidki', 'खिड़की'], ['shelf', 'rack'], ['sofa', 'सोफा'],
  ['visiting card', 'visiting cards'], ['wedding card', 'shaadi card', 'shadi card'], ['card', 'cards', 'कार्ड', 'ಕಾರ್ಡ್'],
  ['banner', 'banners', 'flex', 'बैनर', 'ಬ್ಯಾನರ್'], ['pamphlet', 'pamphlets', 'parcha', 'पर्चा'], ['poster', 'posters', 'पोस्टर'], ['sticker', 'stickers', 'स्टिकर'],
];
const ITEM_INDEX = new Map<string, string>();
for (const g of ITEM_GROUPS) for (const w of g) ITEM_INDEX.set(w, g[0]);
const MULTI_WORD_ITEMS = [...ITEM_INDEX.keys()].filter((k) => k.includes(' ')).sort((a, b) => b.length - a.length);

const NAME_STOP = new Set(['main', 'mai', 'mera', 'naam', 'hai', 'hoon', 'hu', 'ji', 'bhai', 'bhaiya', 'sahab', 'saab', 'customer', 'grahak', 'ek', 'do', 'teen', 'chaar', 'char', 'paanch', 'aur', 'likhiye', 'ka', 'ki', 'ke', 'the', 'is', 'a', 'shirt', 'order', 'likho', 'likh', 'lo', 'yeh', 'ye', 'wo', 'woh', 'aap', 'aapka', 'mere', 'apna', 'naya', 'new', 'theek', 'ok', 'haan', 'nahi', 'kal', 'aaj', 'abhi', 'advance', 'total', 'paise', 'rupaye']);

// ── per-span facts ──
export type Unit = 'each' | 'total';
export interface SpanAmount { value: number; role: 'price' | 'advance'; unit: Unit | null }
export interface SpanFacts {
  index: number;
  speaker: DealSpeaker;
  text: string;
  amounts: SpanAmount[];
  quantity: number | null;
  item: string | null;
  accept: boolean;
  reject: boolean;
  question: boolean;
  advanceCue: boolean;
  date: string | null;
  name: { value: string; strong: boolean } | null;
  unitCue: Unit | null;
}

const ITEM_ALT = () => [...ITEM_INDEX.keys()].sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`)).join('|');
let EACH_ITEM: RegExp | null = null;

function prep(text: string): string {
  let t = ` ${text.toLowerCase().replace(/[“”"]/g, ' ').replace(/(\d),(\d)/g, '$1$2')} `;
  t = t.replace(VERB_DO, (_m, v) => `${v} dena`);
  // "ek shirt ka 900", "har kurta", "per blouse" = a per-piece price (and that "ek" is not a quantity)
  EACH_ITEM ??= new RegExp(`(?:^|\\s)(?:(?:ek|1|एक)\\s+(${ITEM_ALT()})\\s+(?:ka|ki|ke|का|की|के)|(?:har|per|हर)\\s+(${ITEM_ALT()})(?:\\s+(?:ka|ki|ke|का|की|के))?)(?=\\s|$)`, 'g');
  t = t.replace(EACH_ITEM, (_m, a, b) => ` __each__ ${a || b} `);
  for (const re of EACH_PHRASES) t = t.replace(re, ' __each__ ');
  for (const re of TOTAL_PHRASES) t = t.replace(re, ' __total__ ');
  return t.replace(/[,.!?।|]/g, ' ').replace(/\s+/g, ' ').trim();
}

function findItem(tokens: string[]): { item: string; at: number } | null {
  const joined = tokens.join(' ');
  for (const mw of MULTI_WORD_ITEMS) {
    const at = joined.indexOf(mw);
    if (at >= 0 && (at === 0 || joined[at - 1] === ' ')) return { item: ITEM_INDEX.get(mw)!, at: joined.slice(0, at).split(' ').filter(Boolean).length };
  }
  for (let i = 0; i < tokens.length; i++) { const it = ITEM_INDEX.get(tokens[i]); if (it) return { item: it, at: i }; }
  return null;
}

const titleCase = (s: string) => s.split(/\s+/).filter(Boolean).map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
const NAME_WORD = /^[a-zऀ-ॿಀ-೿]{2,20}$/i;

const DATE_ANSWER_WORDS = /^(tareekh|tarikh|tarik|tariq|date|aaj|kal|parso|parson|narson|tarson|हफ्ते|hafte|agle|agla|tomorrow|today|(?:som|mangal|budh|guru|shukra|shani|ravi|itwar|it)(?:var|vaar|war|waar)|(?:mon|tues|wednes|thurs|fri|satur|sun)day|तारीख|तारीख़|आज|कल|परसों|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|ತಾರೀಖು|ನಾಳೆ|तारखेला|उद्या)$/;
export function looksLikeDateAnswer(said: string, reference?: Date): boolean {
  const t = said.toLowerCase().trim();
  if (/\d/.test(t)) return true;
  if (t.split(/[\s,.]+/).some((w) => DATE_ANSWER_WORDS.test(w))) return true;
  return parseCallAnswerDate(t, reference) !== null;
}

function findName(text: string, known: string[]): { value: string; strong: boolean } | null {
  // commas end a name: "naam Gopal, chaar kursi" is Gopal
  const t = text.toLowerCase().replace(/[.!?।]/g, ' ').replace(/,/g, ' , ').replace(/\s+/g, ' ').trim();
  const W = '([^\\s,]+)(?:\\s+([^\\s,]+))?';
  const strong: RegExp[] = [
    new RegExp(`(?:mera|meraa|hamara|humara)\\s+naam\\s+${W}`), new RegExp(`naam\\s+${W}\\s+(?:hai|he|likho|likh|likhiye|likh lo)(?=$|\\s)`),
    new RegExp(`(?:^|,\\s*)(?:naam|name)\\s+${W}`), new RegExp(`my name is\\s+${W}`), new RegExp(`(?:name|naam)\\s*[:=-]\\s*${W}`),
    new RegExp(`मेरा नाम\\s+${W}`), /नाम\s+([^\s,]+)\s+(?:है|लिखो)/, new RegExp(`ನನ್ನ ಹೆಸರು\\s+${W}`), new RegExp(`(?:माझं|माझे|माझा)\\s+नाव\\s+${W}`),
  ];
  for (const re of strong) {
    const m = t.match(re);
    if (!m) continue;
    const script = (w: string) => (/[\u0900-\u097F]/.test(w) ? 'deva' : /[\u0C80-\u0CFF]/.test(w) ? 'knda' : 'latn');
    const good = (w: string | undefined): w is string => Boolean(w) && NAME_WORD.test(w!) && !NAME_STOP.has(w!) && !ITEM_INDEX.has(w!) && !/^(hai|he|hoon|hu|है|हूँ|ಇದೆ|आहे)$/.test(w!);
    const parts = good(m[1]) ? [m[1], ...(good(m[2]) && script(m[2]) === script(m[1]) ? [m[2]] : [])] : [];
    if (parts.length) return { value: titleCase(parts.join(' ')), strong: true };
  }
  // weak: "<known name> ji / bhai / sahab" — only names the shop already knows
  const weak = t.match(/([^\s,]+)\s+(?:ji|bhai|bhaiya|sahab|saab|जी|भाई|ಅವರೇ|ಸರ್|भाऊ|साहेब)(?=$|\s)/);
  if (weak && known.some((k) => k.toLowerCase().split(/\s+/)[0] === weak[1])) return { value: titleCase(weak[1]), strong: false };
  return null;
}

export function analyseSpan(span: DealSpan, index: number, reference: Date, known: string[] = []): SpanFacts {
  const p = prep(span.text);
  const { tokens, nums } = spokenNumbers(p);
  const eachAt: number[] = [];
  const totalAt: number[] = [];
  const advAt: number[] = [];
  tokens.forEach((tk, i) => { if (tk === '__each__') eachAt.push(i); if (tk === '__total__') totalAt.push(i); if (ADVANCE.test(tk)) advAt.push(i); });
  const itemHit = findItem(tokens);
  let quantity: number | null = null;
  const money: Array<{ value: number; start: number; end: number }> = [];
  for (const n of nums) {
    const next = tokens[n.end + 1] || '';
    const prev = tokens[n.start - 1] || '';
    const isInt = Number.isInteger(n.value);
    if (DATE_NEXT.test(next) || MONTH_PREV.test(prev)) continue;
    const nextItem = ITEM_INDEX.has(next) || MULTI_WORD_ITEMS.some((mw) => tokens.slice(n.end + 1, n.end + 1 + mw.split(' ').length).join(' ') === mw);
    if (isInt && n.value >= 1 && n.value <= DEAL_MAX_QTY && (PIECE.test(next) || nextItem)) { quantity = n.value; continue; }
    if (n.value >= 10) money.push(n);
  }
  const near = (arr: number[], n: { start: number; end: number }, d: number) => arr.some((a) => (a > n.end ? a - n.end : n.start - a) <= d);
  const advanceCue = advAt.length > 0;
  const amounts: SpanAmount[] = money.map((n) => ({ value: n.value, role: 'price' as const, unit: near(eachAt, n, 3) ? 'each' as const : near(totalAt, n, 3) ? 'total' as const : null }));
  if (advanceCue && money.length) {
    // the amount closest to the advance word is the advance; others stay prices
    let best = 0; let bestD = Infinity;
    money.forEach((n, k) => { const d = Math.min(...advAt.map((a) => (a > n.end ? a - n.end : n.start - a >= 0 ? n.start - a : 0))); if (d < bestD) { bestD = d; best = k; } });
    if (bestD <= 4 || money.length === 1) amounts[best] = { ...amounts[best], role: 'advance', unit: null };
  }
  const unitCue: Unit | null = eachAt.length ? 'each' : totalAt.length ? 'total' : null;
  const raw = span.text;
  return {
    index, speaker: span.speaker, text: raw, amounts, quantity,
    item: itemHit?.item ?? null,
    accept: ACCEPT.test(` ${raw.toLowerCase()} `),
    reject: REJECT.test(` ${raw.toLowerCase()} `),
    question: QUESTION.test(raw.toLowerCase().trim()),
    advanceCue,
    date: parseCallAnswerDate(raw, reference),
    name: findName(raw, known),
    unitCue,
  };
}

// ── the deal ──
export type FieldStatus = 'ok' | 'missing' | 'ambiguous' | 'override';
export interface Field<T> { value: T | null; status: FieldStatus; spans: number[]; options?: T[]; note?: string }
export interface KnownCustomer { id: number; name: string }
export interface CustomerPick { name: string; id: number | null }
export interface TraceStep { rule: string; detail: string; spans: number[]; status: 'ok' | 'ambiguous' | 'override' | 'missing' }
export interface Deal {
  price: Field<number>;
  unit: Field<Unit>;
  quantity: Field<number>;
  item: Field<string>;
  advance: Field<number>;
  date: Field<string>;
  customer: Field<CustomerPick>;
  total: number | null;
  balance: number | null;
  trace: TraceStep[];
  spans: DealSpan[];
  source: 'gemini' | 'transcript';
}
export type DealFieldName = 'price' | 'unit' | 'quantity' | 'item' | 'customer' | 'advance' | 'date';
export interface DealContext { reference?: Date; customers?: KnownCustomer[]; source?: 'gemini' | 'transcript' }

const ok = <T>(value: T, spans: number[], note?: string): Field<T> => ({ value, status: 'ok', spans, ...(note ? { note } : {}) });
const missing = <T>(note?: string): Field<T> => ({ value: null, status: 'missing', spans: [], ...(note ? { note } : {}) });
const ambiguous = <T = never>(value: NoInfer<T> | null, spans: number[], note: string, options?: T[]): Field<T> => ({ value, status: 'ambiguous', spans, note, ...(options ? { options } : {}) });
const inRange = (v: number, max: number) => Number.isFinite(v) && v > 0 && v <= max;
const sameSide = (a: DealSpeaker, b: DealSpeaker) => a !== 'unknown' && b !== 'unknown' && a === b;

interface Offer { value: number; speaker: DealSpeaker; span: number; unit: Unit | null }

function resolvePrice(facts: SpanFacts[]): { price: Field<number>; accepted: Offer | null; offers: Offer[]; step: TraceStep[] } {
  const offers: Offer[] = [];
  const steps: TraceStep[] = [];
  let accepted: { offer: Offer; by: number } | null = null;
  for (const f of facts) {
    const prices = f.amounts.filter((a) => a.role === 'price');
    const latest = offers[offers.length - 1];
    if (prices.length) {
      const last = prices[prices.length - 1];
      // "theek hai 1800" right after the other side said 1800 = acceptance, not a new offer
      if (latest && f.accept && !f.question && last.value === latest.value && !sameSide(latest.speaker, f.speaker)) {
        if (last.unit && !latest.unit) latest.unit = last.unit;
        accepted = { offer: latest, by: f.index };
        continue;
      }
      offers.push({ value: last.value, speaker: f.speaker, span: f.index, unit: last.unit ?? f.unitCue });
      continue;
    }
    if (f.accept && !f.question && !f.reject && latest) {
      if (sameSide(latest.speaker, f.speaker)) {
        steps.push({ rule: 'acceptance', detail: `"${f.text}" is from the same side that offered ${latest.value}; not counted as agreement`, spans: [f.index], status: 'ok' });
        continue;
      }
      if (f.unitCue && !latest.unit) latest.unit = f.unitCue;
      accepted = { offer: latest, by: f.index };
    }
  }
  if (offers.length) steps.unshift({ rule: 'offers', detail: offers.map((o) => `${o.speaker}: ${o.value}${o.unit === 'each' ? ' each' : o.unit === 'total' ? ' total' : ''}`).join(' → '), spans: offers.map((o) => o.span), status: 'ok' });
  if (!offers.length) return { price: missing('no price was heard'), accepted: null, offers, step: [...steps, { rule: 'acceptance', detail: 'no price was heard', spans: [], status: 'missing' }] };
  if (!accepted) {
    const distinct = [...new Set(offers.map((o) => o.value))];
    const last = offers[offers.length - 1];
    const note = distinct.length === 1 ? `only ${last.value} was said; nobody clearly agreed` : `offers ${distinct.join(', ')}; no clear agreement`;
    return { price: ambiguous(last.value, [last.span], note, distinct.slice(-3)), accepted: null, offers, step: [...steps, { rule: 'acceptance', detail: note, spans: [last.span], status: 'ambiguous' }] };
  }
  const after = offers.filter((o) => o.span > accepted!.by && o.value !== accepted!.offer.value);
  if (after.length) {
    const note = `${accepted.offer.value} was agreed, then ${after[after.length - 1].value} was said`;
    return { price: ambiguous(after[after.length - 1].value, [accepted.by, after[after.length - 1].span], note, [accepted.offer.value, after[after.length - 1].value]), accepted: null, offers, step: [...steps, { rule: 'acceptance', detail: note, spans: [accepted.by], status: 'ambiguous' }] };
  }
  const o = accepted.offer;
  if (!inRange(o.value, DEAL_MAX_PRICE)) return { price: ambiguous(null, [o.span], `price ${o.value} is out of range`), accepted: null, offers, step: [...steps, { rule: 'acceptance', detail: `price ${o.value} is out of range`, spans: [o.span], status: 'ambiguous' }] };
  steps.push({ rule: 'acceptance', detail: `${o.speaker} offered ${o.value}; the other side agreed in span ${accepted.by + 1}`, spans: [o.span, accepted.by], status: 'ok' });
  return { price: ok(o.value, [o.span, accepted.by]), accepted: o, offers, step: steps };
}

function resolveCustomer(facts: SpanFacts[], known: KnownCustomer[]): Field<CustomerPick> {
  const named = facts.filter((f) => f.name);
  const strong = named.filter((f) => f.name!.strong);
  const pick = (strong.length ? strong : named).slice(-1)[0];
  if (!pick) return missing('no name was heard');
  return matchCustomer(pick.name!.value, known, [pick.index]);
}

/** exact name → that customer; first-name match → that one, or a question when several share it; else a new customer */
export function matchCustomer(name: string, known: KnownCustomer[], spans: number[] = []): Field<CustomerPick> {
  const n = name.trim().replace(/\s+/g, ' ');
  if (!n) return missing('no name was heard');
  const lower = n.toLowerCase();
  const exact = known.filter((k) => k.name.toLowerCase() === lower);
  if (exact.length === 1) return ok({ name: exact[0].name, id: exact[0].id }, spans, 'existing customer');
  const first = lower.split(' ')[0];
  const byFirst = known.filter((k) => k.name.toLowerCase().split(/\s+/)[0] === first && (lower.split(' ').length === 1 || k.name.toLowerCase().startsWith(lower)));
  if (byFirst.length === 1) return ok({ name: byFirst[0].name, id: byFirst[0].id }, spans, `matched "${n}" to ${byFirst[0].name}`);
  if (byFirst.length > 1) return ambiguous<CustomerPick>({ name: n, id: null }, spans, `${byFirst.length} customers named ${n}`, byFirst.slice(0, 3).map((k) => ({ name: k.name, id: k.id })));
  return ok({ name: titleCase(n), id: null }, spans, 'new customer');
}

export function computeTotals(d: Deal): Deal {
  const price = d.price.value;
  const qty = d.quantity.value ?? 1;
  const unit = d.unit.value;
  let total: number | null = null;
  if (price != null && (d.price.status === 'ok' || d.price.status === 'override')) {
    if (unit === 'each') total = (d.quantity.value != null) ? price * qty : null;
    else if (unit === 'total') total = price;
  }
  let advance = d.advance;
  if (total != null && advance.value != null && advance.value > total && advance.status !== 'ambiguous') {
    advance = ambiguous(advance.value, advance.spans, `advance ${advance.value} is more than the total ${total}`);
  }
  const balance = total != null && advance.value != null && advance.status !== 'ambiguous' && advance.status !== 'missing' ? total - advance.value : null;
  return { ...d, advance, total, balance };
}

export function resolveDeal(spans: DealSpan[], ctx: DealContext = {}): Deal {
  const reference = ctx.reference ?? new Date();
  const known = ctx.customers ?? [];
  const knownNames = known.map((k) => k.name);
  const facts = spans.map((s, i) => analyseSpan(s, i, reference, knownNames));
  const trace: TraceStep[] = [];
  const speakersKnown = spans.some((s) => s.speaker !== 'unknown');
  if (!speakersKnown && spans.length) trace.push({ rule: 'speakers', detail: 'speakers not known (browser transcript); any agreement word counts', spans: [], status: 'ambiguous' });

  const pr = resolvePrice(facts);
  trace.push(...pr.step);

  // quantity + item
  const qtyFacts = facts.filter((f) => f.quantity != null);
  const distinctQty = [...new Set(qtyFacts.map((f) => f.quantity))];
  let quantity: Field<number> = qtyFacts.length ? ok(qtyFacts[qtyFacts.length - 1].quantity!, [qtyFacts[qtyFacts.length - 1].index], distinctQty.length > 1 ? `last said ${qtyFacts[qtyFacts.length - 1].quantity} (earlier ${distinctQty.slice(0, -1).join(', ')})` : undefined) : missing<number>();
  if (quantity.value != null && !inRange(quantity.value, DEAL_MAX_QTY)) quantity = ambiguous(null, quantity.spans, 'quantity out of range');
  const itemFacts = facts.filter((f) => f.item);
  const item: Field<string> = itemFacts.length ? ok(itemFacts[itemFacts.length - 1].item!, [itemFacts[itemFacts.length - 1].index]) : missing('no item was heard');
  if (quantity.status === 'missing' && item.status === 'ok') quantity = ok(1, item.spans, 'no count said: 1');
  trace.push({ rule: 'quantity', detail: quantity.value != null ? `${quantity.value}${quantity.note ? ` (${quantity.note})` : ''}` : 'not heard', spans: quantity.spans, status: quantity.status === 'ok' ? 'ok' : quantity.status === 'missing' ? 'missing' : 'ambiguous' });
  trace.push({ rule: 'item', detail: item.value ?? 'not heard', spans: item.spans, status: item.status === 'ok' ? 'ok' : 'missing' });

  // per-unit vs total
  let unit: Field<Unit>;
  const acc = pr.accepted;
  if (pr.price.status !== 'ok') unit = missing();
  else if (acc?.unit) unit = ok(acc.unit, [acc.span]);
  else {
    const inherited = [...pr.offers].reverse().find((o) => o.unit && o.span <= (acc?.span ?? Infinity));
    if (inherited) unit = ok(inherited.unit!, [inherited.span], `taken from the earlier offer "${spans[inherited.span].text}"`);
    else if ((quantity.value ?? 1) <= 1) unit = ok('total', [], 'one piece: price is the total');
    else unit = ambiguous(null, acc ? [acc.span] : [], `${pr.price.value} for ${quantity.value} pieces: each or total was not said`);
  }
  if (pr.price.status === 'ok') trace.push({ rule: 'unit', detail: unit.value ? `${unit.value}${unit.note ? ` (${unit.note})` : ''}` : unit.note || 'unclear', spans: unit.spans, status: unit.status === 'ok' ? 'ok' : 'ambiguous' });

  // advance
  const advFacts = facts.filter((f) => f.advanceCue);
  const advWithAmount = advFacts.filter((f) => f.amounts.some((a) => a.role === 'advance'));
  let advance: Field<number>;
  if (advWithAmount.length) {
    const f = advWithAmount[advWithAmount.length - 1];
    const a = f.amounts.filter((x) => x.role === 'advance').slice(-1)[0];
    advance = inRange(a.value, DEAL_MAX_PRICE) ? ok(a.value, [f.index]) : ambiguous(null, [f.index], `advance ${a.value} is out of range`);
  } else if (advFacts.some((f) => /advance|adwans|advans|bayana|एडवांस|अग्रिम|ಮುಂಗಡ|ಅಡ್ವಾನ್ಸ್|आगाऊ/i.test(f.text))) {
    advance = ambiguous(null, advFacts.map((f) => f.index), 'advance was mentioned without an amount');
  } else advance = ok(0, [], 'no advance mentioned');

  // date: the last date said; a date that was asked and then rejected is unclear
  const dateFacts = facts.filter((f) => f.date);
  let date: Field<string>;
  if (!dateFacts.length) date = ok<string>(null as unknown as string, [], 'no date mentioned');
  else {
    const last = dateFacts[dateFacts.length - 1];
    const next = facts[last.index + 1];
    const todayIso = isoToday(reference);
    if (last.date! < todayIso) date = ambiguous(last.date, [last.index], `${last.date} is in the past`);
    else if (next && next.reject && !next.date && !next.amounts.length && dateFacts.length > 1) date = ambiguous(last.date, [last.index, next.index], `${last.date} was said and then refused`, [...new Set(dateFacts.map((f) => f.date!))].slice(-3));
    else date = ok(last.date!, [last.index], dateFacts.length > 1 && new Set(dateFacts.map((f) => f.date)).size > 1 ? `last date said (earlier ${[...new Set(dateFacts.slice(0, -1).map((f) => f.date))].join(', ')})` : undefined);
  }
  trace.push({ rule: 'date', detail: date.value ? `${date.value}${date.note ? ` (${date.note})` : ''}` : date.note || 'none', spans: date.spans, status: date.status === 'ok' ? 'ok' : 'ambiguous' });

  const customer = resolveCustomer(facts, known);
  trace.push({ rule: 'customer', detail: customer.value ? `${customer.value.name}${customer.note ? ` (${customer.note})` : ''}` : customer.note || 'not heard', spans: customer.spans, status: customer.status === 'ok' ? 'ok' : customer.status === 'missing' ? 'missing' : 'ambiguous' });

  const deal = computeTotals({ price: pr.price, unit, quantity, item, advance, date, customer, total: null, balance: null, trace, spans, source: ctx.source ?? 'transcript' });
  return withMoneyTrace(deal);
}

function withMoneyTrace(d: Deal): Deal {
  const trace = d.trace.filter((s) => s.rule !== 'total' && s.rule !== 'advance' && s.rule !== 'balance');
  if (d.total != null) trace.push({ rule: 'total', detail: d.unit.value === 'each' ? `${d.price.value} × ${d.quantity.value ?? 1} = ${d.total} (computed)` : `${d.total}`, spans: d.price.spans, status: d.price.status === 'override' || d.unit.status === 'override' || d.quantity.status === 'override' ? 'override' : 'ok' });
  trace.push({ rule: 'advance', detail: d.advance.value != null ? `${d.advance.value}${d.advance.note ? ` (${d.advance.note})` : ''}` : d.advance.note || 'unclear', spans: d.advance.spans, status: d.advance.status === 'ok' ? 'ok' : d.advance.status === 'override' ? 'override' : 'ambiguous' });
  if (d.balance != null) trace.push({ rule: 'balance', detail: `${d.total} − ${d.advance.value} = ${d.balance} (computed)`, spans: [], status: d.advance.status === 'override' ? 'override' : 'ok' });
  return { ...d, trace };
}

function isoToday(ref: Date): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ref);
  return p;
}

// ── one question at a time ──
export interface DealQuestion { field: DealFieldName; key: DealTextKey; vars: Record<string, string | number> }

export function nextQuestion(d: Deal): DealQuestion | null {
  const bad = (f: Field<unknown>) => f.status === 'missing' || f.status === 'ambiguous';
  if (bad(d.price)) {
    if (d.price.status === 'ambiguous' && d.price.options && d.price.options.length > 1) return { field: 'price', key: 'qPriceChoice', vars: { options: d.price.options.join(' / ') } };
    if (d.price.status === 'ambiguous' && d.price.value != null) return { field: 'price', key: 'qPriceConfirm', vars: { price: d.price.value } };
    return { field: 'price', key: 'qPrice', vars: {} };
  }
  if (bad(d.item)) return { field: 'item', key: 'qItem', vars: {} };
  if (bad(d.quantity)) return { field: 'quantity', key: 'qQuantity', vars: {} };
  if (bad(d.unit)) return { field: 'unit', key: 'qUnit', vars: { price: d.price.value ?? '', qty: d.quantity.value ?? '' } };
  if (bad(d.customer)) {
    if (d.customer.status === 'ambiguous' && d.customer.options?.length) return { field: 'customer', key: 'qCustomerPick', vars: { options: d.customer.options.map((o, i) => `${i + 1}. ${o.name}`).join(', ') } };
    return { field: 'customer', key: 'qCustomer', vars: {} };
  }
  if (bad(d.advance)) return { field: 'advance', key: d.total != null && d.advance.value != null && d.advance.value > d.total ? 'qAdvanceTooHigh' : 'qAdvance', vars: { total: d.total ?? '' } };
  if (bad(d.date)) return { field: 'date', key: 'qDate', vars: {} };
  return null;
}

export const dealReady = (d: Deal) => nextQuestion(d) === null && d.total != null && d.balance != null && d.customer.value != null && d.item.value != null;

const YES = /^(haan|han|haa|ha|ji|ji haan|yes|sahi|sahi hai|theek hai|ok|okay|हाँ|हां|जी|ಹೌದು|ಹಾ|ಸರಿ|हो|होय)$/i;
const NO_ADVANCE = /^(nahi|nahin|no|koi nahi|kuch nahi|zero|shunya|0|none|नहीं|कुछ नहीं|ಇಲ್ಲ|ಬೇಡ|नाही|काही नाही)$/i;
const NO_DATE = /^(nahi|nahin|no|baad mein|pata nahi|abhi nahi|नहीं|बाद में|ಇಲ್ಲ|नाही|नंतर)$/i;
const ORDINAL: Record<string, number> = { pehla: 1, pehle: 1, first: 1, ek: 1, '1': 1, 'ಮೊದಲ': 1, 'पहिला': 1, 'पहला': 1, doosra: 2, dusra: 2, second: 2, do: 2, '2': 2, 'ದುಸರಾ': 2, 'ಎರಡನೇ': 2, 'दुसरा': 2, 'दूसरा': 2, teesra: 3, tisra: 3, third: 3, teen: 3, '3': 3, 'ಮೂರನೇ': 3, 'तिसरा': 3, 'तीसरा': 3 };

const overrideField = <T>(value: T, note: string): Field<T> => ({ value, status: 'override', spans: [], note });
const cleanAnswer = (s: string) => s.toLowerCase().replace(/[,.!?।]/g, ' ').replace(/\s+/g, ' ').trim();

function firstAmount(text: string): number | null {
  const f = analyseSpan({ speaker: 'owner', text }, 0, new Date());
  const a = f.amounts[f.amounts.length - 1];
  if (a) return a.value;
  const { nums } = spokenNumbers(prep(text));
  return nums.length ? nums[nums.length - 1].value : null;
}

/** Apply the owner's answer (or correction) to one field. Returns null when the answer did not fit. */
export function applyAnswer(d: Deal, field: DealFieldName, text: string, ctx: DealContext = {}): Deal | null {
  const said = cleanAnswer(text);
  const reference = ctx.reference ?? new Date();
  let next: Deal = { ...d };
  const stepNote = (detail: string) => ({ rule: `override:${field}`, detail, spans: [], status: 'override' as const });
  switch (field) {
    case 'price': {
      if (YES.test(said) && d.price.value != null) { next.price = overrideField(d.price.value, `owner confirmed ${d.price.value}`); break; }
      const v = firstAmount(text);
      if (v == null || !inRange(v, DEAL_MAX_PRICE)) return null;
      const f = analyseSpan({ speaker: 'owner', text }, 0, reference);
      next.price = overrideField(v, `owner said ${v}`);
      const u = f.amounts.find((a) => a.value === v)?.unit ?? f.unitCue;
      if (u) next.unit = overrideField(u, `said with the price`);
      else if (d.unit.status !== 'ok' && d.unit.status !== 'override') next.unit = (d.quantity.value ?? 1) <= 1 ? ok<Unit>('total', [], 'one piece: price is the total') : ambiguous<Unit>(null, [], 'each or total was not said');
      break;
    }
    case 'unit': {
      const f = analyseSpan({ speaker: 'owner', text }, 0, reference);
      // accept the words the question itself uses ("for one piece or for all?")
      const eachWords = /^(for\s+)?(each|ek|single|alag alag|one|one piece|1 piece|a piece|per piece|each piece)$/.test(said);
      const totalWords = /^(for\s+)?(total|sab|poora|pura|saath|all|all of them|all together|everything|the total|in total)$/.test(said);
      const u = f.unitCue ?? (eachWords ? 'each' : totalWords ? 'total' : null);
      if (!u) return null;
      next.unit = overrideField(u, `owner said ${u}`);
      // "one piece" names the unit, not a count
      if (f.quantity != null && !eachWords && !totalWords) next.quantity = overrideField(f.quantity, `owner said ${f.quantity}`);
      break;
    }
    case 'quantity': {
      const f = analyseSpan({ speaker: 'owner', text }, 0, reference);
      const q = f.quantity ?? (() => { const { nums } = spokenNumbers(prep(text)); return nums.length === 1 && Number.isInteger(nums[0].value) ? nums[0].value : null; })();
      if (q == null || !inRange(q, DEAL_MAX_QTY)) return null;
      next.quantity = overrideField(q, `owner said ${q}`);
      if (f.item) next.item = overrideField(f.item, `owner said ${f.item}`);
      if ((d.unit.status === 'ambiguous' || d.unit.status === 'missing') && q <= 1 && d.price.value != null) next.unit = ok<Unit>('total', [], 'one piece: price is the total');
      break;
    }
    case 'item': {
      const f = analyseSpan({ speaker: 'owner', text }, 0, reference);
      const it = f.item ?? (said.replace(/^(item|cheez|saman|order)\s+/, '').slice(0, 40).trim() || null);
      if (!it || /^\d+$/.test(it)) return null;
      next.item = overrideField(it, `owner said ${it}`);
      if (f.quantity != null) next.quantity = overrideField(f.quantity, `owner said ${f.quantity}`);
      break;
    }
    case 'customer': {
      const known = ctx.customers ?? [];
      if (d.customer.status === 'ambiguous' && d.customer.options?.length) {
        const ordinal = ORDINAL[said.split(' ')[0]];
        const byOrd = ordinal ? d.customer.options[ordinal - 1] : undefined;
        const byName = d.customer.options.find((o) => o.name.toLowerCase() === said || o.name.toLowerCase().includes(said) && said.length > 3);
        const chosen = byOrd || byName;
        if (chosen) { next.customer = overrideField(chosen, `owner chose ${chosen.name}`); break; }
        if (/^(naya|new|nayi|ನವ|नवीन|नया)\b/.test(said)) { const nm = d.customer.value?.name || ''; if (nm) { next.customer = overrideField({ name: nm, id: null }, 'owner said new customer'); break; } }
      }
      const f = findName(text, []);
      // a name never has digits or a date: '20 tareekh', 'Sunday', 'kal' re-ask (same date parser as the date field)
      if (!f && looksLikeDateAnswer(said, ctx.reference)) return null;
      const raw = f?.value || said.replace(/^(naam|name|customer|grahak|mera naam|uska naam|unka naam)\s+/, '').replace(/\s+(hai|he|likho|ji)$/, '').trim();
      const words = raw.split(/\s+/).filter((w) => NAME_WORD.test(w) && !NAME_STOP.has(w.toLowerCase())).slice(0, 3);
      if (!words.length) return null;
      const m = matchCustomer(words.join(' '), known);
      next.customer = m.status === 'ok' ? { ...m, status: 'override', note: `owner said ${words.join(' ')}${m.note ? `; ${m.note}` : ''}` } : m;
      break;
    }
    case 'advance': {
      if (NO_ADVANCE.test(said)) { next.advance = overrideField(0, 'owner said no advance'); break; }
      const v = firstAmount(text);
      if (v == null || v < 0 || v > DEAL_MAX_PRICE) return null;
      next.advance = overrideField(v, `owner said ${v}`);
      break;
    }
    case 'date': {
      if (NO_DATE.test(said)) { next.date = overrideField<string>(null as unknown as string, 'owner said no date'); break; }
      const iso = parseCallAnswerDate(text, reference);
      if (!iso || iso < isoToday(reference)) return null;
      next.date = overrideField(iso, `owner said ${iso}`);
      break;
    }
  }
  if (next.item.value != null && next.quantity.value == null) next.quantity = ok(1, [], 'no count said: 1');
  if ((next.quantity.value ?? 1) > 1 && next.unit.status === 'ok' && next.unit.note?.startsWith('one piece') && next.price.value != null) next.unit = ambiguous<Unit>(null, [], `${next.price.value} for ${next.quantity.value} pieces: each or total was not said`);
  next.trace = [...d.trace, stepNote(`${field} → ${describeField(next, field)}`)];
  return withMoneyTrace(computeTotals(next));
}

function describeField(d: Deal, field: DealFieldName): string {
  const v = (d as any)[field]?.value;
  if (v == null) return 'none';
  if (field === 'customer') return `${v.name}${v.id ? '' : ' (new)'}`;
  return String(v);
}

/** "nahi, 1700 tha", "advance 500", "date 20 december", "naam Ravi Kumar", "teen shirt", "ek ka" on the card. */
export function parseDealCorrection(text: string): { field: DealFieldName; text: string } | null {
  const t = cleanAnswer(text);
  if (!t) return null;
  const body = t.replace(/^(nahi|nahin|nai|no|galat|sorry|actually|nahi nahi|ಇಲ್ಲ|नहीं|नाही)\s+/, '');
  if (/^(naam|name|customer|grahak|नाम|ಹೆಸರು|नाव)\s+\S/.test(body)) return { field: 'customer', text: body.replace(/^(naam|name|customer|grahak|नाम|ಹೆಸರು|नाव)\s+/, '') };
  if (/(^|\s)(advance|adwans|bayana|एडवांस|अग्रिम|ಮುಂಗಡ|ಅಡ್ವಾನ್ಸ್|आगाऊ)(\s|$)/.test(body)) return { field: 'advance', text: body.replace(/(advance|adwans|bayana|एडवांस|अग्रिम|ಮುಂಗಡ|ಅಡ್ವಾನ್ಸ್|आगाऊ)/, ' ').trim() };
  if (/^(date|tareekh|tarikh|delivery|तारीख|ತಾರೀಖು|तारीख|डिलीवरी)\s+\S/.test(body)) return { field: 'date', text: body.replace(/^(date|tareekh|tarikh|delivery|तारीख|ತಾರೀಖು|डिलीवरी)\s+/, '') };
  const f = analyseSpan({ speaker: 'owner', text: body }, 0, new Date());
  if (f.quantity != null && !f.amounts.some((a) => a.role === 'price')) return { field: 'quantity', text: body };
  if (/^(daam|dam|price|rate|bhav|bhaav|keemat|kimat|दाम|कीमत|ಬೆಲೆ|किंमत)\s+\S/.test(body) || (f.amounts.length && !f.date)) return { field: 'price', text: body.replace(/^(daam|dam|price|rate|bhav|bhaav|keemat|kimat|दाम|कीमत|ಬೆಲೆ|किंमत)\s+/, '') };
  if (f.date) return { field: 'date', text: body };
  if (f.unitCue) return { field: 'unit', text: body };
  return null;
}

/** The order payload for the EXISTING order.new proposal (all money computed above, in code). */
export function dealToOrderPayload(d: Deal): { customer_name: string; item: string; total_amount: number; advance_paid: number; balance: number; delivery_date: string | null } | null {
  if (!dealReady(d)) return null;
  const qty = d.quantity.value ?? 1;
  const item = qty > 1 ? `${qty} ${d.item.value}` : d.item.value!;
  return { customer_name: d.customer.value!.name, item, total_amount: d.total!, advance_paid: d.advance.value ?? 0, balance: d.balance!, delivery_date: d.date.value ?? null };
}

/** What is stored with the order (deal_trace_json, not hashed): the spans, rules and overrides. */
export function dealTraceRecord(d: Deal) {
  return { version: 1, source: d.source, spans: d.spans, trace: d.trace, overrides: d.trace.filter((s) => s.rule.startsWith('override:')).map((s) => s.rule) };
}

// ── voice commands ──
export type DealCommand = { kind: 'start' } | { kind: 'end' } | { kind: 'cancel' } | { kind: 'reread' };
export function detectDealCommand(text: string): DealCommand | null {
  const t = cleanAnswer(text);
  if (/^(sauda suno|sauda sunlo|sauda sun lo|baat pakki|baat pakki karo|deal suno|listen to the deal|listen to deal|haggle suno|सौदा सुनो|बात पक्की|ಡೀಲ್ ಕೇಳು|ವ್ಯವಹಾರ ಕೇಳು|सौदा ऐका|व्यवहार ऐका)$/.test(t)) return { kind: 'start' };
  if (/^(sauda khatam|sauda ho gaya|sauda hogaya|sauda pakka hua|baat pakki ho gayi|deal ho gayi|deal done|stop listening|sunna band karo|सौदा खत्म|सौदा हो गया|ಡೀಲ್ ಮುಗಿಯಿತು|ಕೇಳುವುದು ನಿಲ್ಲಿಸು|सौदा झाला|व्यवहार संपला)$/.test(t)) return { kind: 'end' };
  if (/^(ruko|ruk jao|cancel|sauda radd|sauda radd karo|sauda cancel|discard|रुको|सौदा रद्द|ರದ್ದು|ನಿಲ್ಲಿಸು|थांबा|रद्द करा)$/.test(t)) return { kind: 'cancel' };
  if (/^(phir se padho|dobara padho|read again|फिर से पढ़ो|ಮತ್ತೆ ಓದು|पुन्हा वाचा)$/.test(t)) return { kind: 'reread' };
  return null;
}

// ── spoken lines (templates; kn/mr unreviewed by a native speaker) ──
export type DealTextKey =
  | 'started' | 'notice' | 'ended' | 'cancelled' | 'nothingHeard' | 'timeUp' | 'extracting' | 'noKey' | 'aiFailed'
  | 'qPrice' | 'qPriceConfirm' | 'qPriceChoice' | 'qUnit' | 'qQuantity' | 'qItem' | 'qCustomer' | 'qCustomerPick' | 'qAdvance' | 'qAdvanceTooHigh' | 'qDate'
  | 'readback' | 'readbackDate' | 'didNotFit' | 'noDeal';
const DT: Record<'hi' | 'en' | 'kn' | 'mr', Record<DealTextKey, string>> = {
  hi: {
    started: 'Sauda sun raha hoon. Teen minute tak. Khatam hone par "sauda khatam" boliye, radd karne ke liye "ruko".',
    notice: 'Grahak ko bataiye: yeh baat order likhne ke liye suni ja rahi hai. Awaaz save nahi hoti.',
    ended: 'Sauda suna. Samajh raha hoon.',
    cancelled: 'Sauda radd. Kuch save nahi hua.',
    nothingHeard: 'Kuch sunai nahi diya. "sauda suno" se phir shuru kariye.',
    timeUp: 'Teen minute pure hue, ab samajh raha hoon.',
    extracting: 'Samajh raha hoon…',
    noKey: 'AI set nahi hai, isliye browser ke shabdon se samjha. Bolne wale ka pata nahi chalta.',
    aiFailed: 'AI se jawab nahi aaya, browser ke shabdon se samjha.',
    qPrice: 'Final daam kitna tay hua?',
    qPriceConfirm: 'Final daam {price} rupaye tay hua? Haan ya sahi daam boliye.',
    qPriceChoice: 'Kaun sa daam final hua: {options}?',
    qUnit: '{price} rupaye ek piece ka ya sab milakar?',
    qQuantity: 'Kitne piece?',
    qItem: 'Kya banana hai?',
    qCustomer: 'Grahak ka naam?',
    qCustomerPick: 'Kaun se grahak: {options}? Number ya naam boliye, ya "naya".',
    qAdvance: 'Advance kitna mila?',
    qAdvanceTooHigh: 'Advance total {total} se zyada hai. Advance kitna mila?',
    qDate: 'Delivery kab?',
    readback: '{name}, {item}. {unitLine} Total {total} rupaye, advance {advance}, baaki {balance}. Order banaun?',
    readbackDate: '{name}, {item}. {unitLine} Total {total} rupaye, advance {advance}, baaki {balance}. Delivery {date}. Order banaun?',
    didNotFit: 'Samajh nahi aaya. {question}',
    noDeal: 'Is baat mein koi sauda nahi mila.',
  },
  en: {
    started: 'Listening to the deal, up to three minutes. Say "sauda khatam" when done, or "ruko" to discard.',
    notice: 'Tell the customer: this talk is heard to write the order. The audio is not saved.',
    ended: 'Heard the deal. Working it out.',
    cancelled: 'Deal discarded. Nothing was saved.',
    nothingHeard: 'Nothing was heard. Say "listen to the deal" to start again.',
    timeUp: 'Three minutes are up; working it out now.',
    extracting: 'Working it out…',
    noKey: 'AI is not set up, so the browser words were used. Speakers are not known.',
    aiFailed: 'AI did not answer, so the browser words were used.',
    qPrice: 'What was the final price?',
    qPriceConfirm: 'Was the final price {price} rupees? Say yes or the right price.',
    qPriceChoice: 'Which price was final: {options}?',
    qUnit: 'Is {price} rupees for one piece or for all?',
    qQuantity: 'How many pieces?',
    qItem: 'What is the order for?',
    qCustomer: 'What is the customer\'s name?',
    qCustomerPick: 'Which customer: {options}? Say the number or name, or "new".',
    qAdvance: 'How much advance was paid?',
    qAdvanceTooHigh: 'The advance is more than the total {total}. How much advance was paid?',
    qDate: 'When is delivery?',
    readback: '{name}, {item}. {unitLine} Total {total} rupees, advance {advance}, balance {balance}. Create the order?',
    readbackDate: '{name}, {item}. {unitLine} Total {total} rupees, advance {advance}, balance {balance}. Delivery {date}. Create the order?',
    didNotFit: 'I did not get that. {question}',
    noDeal: 'No deal was found in this talk.',
  },
  kn: {
    started: 'ಡೀಲ್ ಕೇಳುತ್ತಿದ್ದೇನೆ, ಮೂರು ನಿಮಿಷದವರೆಗೆ. ಮುಗಿದಾಗ "ಡೀಲ್ ಮುಗಿಯಿತು", ರದ್ದುಗೊಳಿಸಲು "ರದ್ದು" ಹೇಳಿ.',
    notice: 'ಗ್ರಾಹಕರಿಗೆ ತಿಳಿಸಿ: ಆರ್ಡರ್ ಬರೆಯಲು ಈ ಮಾತು ಕೇಳಲಾಗುತ್ತಿದೆ. ಧ್ವನಿ ಉಳಿಸುವುದಿಲ್ಲ.',
    ended: 'ಡೀಲ್ ಕೇಳಿದೆ. ಅರ್ಥ ಮಾಡಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ.',
    cancelled: 'ಡೀಲ್ ರದ್ದು. ಏನೂ ಉಳಿಸಿಲ್ಲ.',
    nothingHeard: 'ಏನೂ ಕೇಳಿಸಲಿಲ್ಲ. ಮತ್ತೆ "ಡೀಲ್ ಕೇಳು" ಹೇಳಿ.',
    timeUp: 'ಮೂರು ನಿಮಿಷ ಆಯಿತು, ಈಗ ಅರ್ಥ ಮಾಡಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ.',
    extracting: 'ಅರ್ಥ ಮಾಡಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ…',
    noKey: 'AI ಸೆಟ್ ಆಗಿಲ್ಲ, ಬ್ರೌಸರ್ ಪದಗಳನ್ನು ಬಳಸಲಾಗಿದೆ. ಯಾರು ಮಾತಾಡಿದರು ಗೊತ್ತಿಲ್ಲ.',
    aiFailed: 'AI ಉತ್ತರಿಸಲಿಲ್ಲ, ಬ್ರೌಸರ್ ಪದಗಳನ್ನು ಬಳಸಲಾಗಿದೆ.',
    qPrice: 'ಅಂತಿಮ ಬೆಲೆ ಎಷ್ಟು?',
    qPriceConfirm: 'ಅಂತಿಮ ಬೆಲೆ {price} ರೂಪಾಯಿಯೇ? ಹೌದು ಅಥವಾ ಸರಿಯಾದ ಬೆಲೆ ಹೇಳಿ.',
    qPriceChoice: 'ಯಾವ ಬೆಲೆ ಅಂತಿಮ: {options}?',
    qUnit: '{price} ರೂಪಾಯಿ ಒಂದಕ್ಕೆಯೇ ಅಥವಾ ಒಟ್ಟು?',
    qQuantity: 'ಎಷ್ಟು ಪೀಸ್?',
    qItem: 'ಏನು ಮಾಡಬೇಕು?',
    qCustomer: 'ಗ್ರಾಹಕರ ಹೆಸರು?',
    qCustomerPick: 'ಯಾವ ಗ್ರಾಹಕರು: {options}? ಸಂಖ್ಯೆ ಅಥವಾ ಹೆಸರು ಹೇಳಿ.',
    qAdvance: 'ಮುಂಗಡ ಎಷ್ಟು ಬಂತು?',
    qAdvanceTooHigh: 'ಮುಂಗಡ ಒಟ್ಟು {total} ಗಿಂತ ಹೆಚ್ಚು. ಮುಂಗಡ ಎಷ್ಟು?',
    qDate: 'ಡೆಲಿವರಿ ಯಾವಾಗ?',
    readback: '{name}, {item}. {unitLine} ಒಟ್ಟು {total} ರೂಪಾಯಿ, ಮುಂಗಡ {advance}, ಬಾಕಿ {balance}. ಆರ್ಡರ್ ಮಾಡಲೇ?',
    readbackDate: '{name}, {item}. {unitLine} ಒಟ್ಟು {total} ರೂಪಾಯಿ, ಮುಂಗಡ {advance}, ಬಾಕಿ {balance}. ಡೆಲಿವರಿ {date}. ಆರ್ಡರ್ ಮಾಡಲೇ?',
    didNotFit: 'ಅರ್ಥವಾಗಲಿಲ್ಲ. {question}',
    noDeal: 'ಈ ಮಾತಿನಲ್ಲಿ ಡೀಲ್ ಸಿಗಲಿಲ್ಲ.',
  },
  mr: {
    started: 'सौदा ऐकतो आहे, तीन मिनिटांपर्यंत. झाल्यावर "सौदा झाला", रद्द करायला "थांबा" म्हणा.',
    notice: 'ग्राहकाला सांगा: ऑर्डर लिहिण्यासाठी हे बोलणे ऐकले जात आहे. आवाज साठवला जात नाही.',
    ended: 'सौदा ऐकला. समजून घेतो आहे.',
    cancelled: 'सौदा रद्द. काहीही साठवले नाही.',
    nothingHeard: 'काही ऐकू आले नाही. पुन्हा "सौदा ऐका" म्हणा.',
    timeUp: 'तीन मिनिटे झाली, आता समजून घेतो आहे.',
    extracting: 'समजून घेतो आहे…',
    noKey: 'AI सेट नाही, म्हणून ब्राउझरचे शब्द वापरले. कोण बोलले ते कळत नाही.',
    aiFailed: 'AI कडून उत्तर आले नाही, ब्राउझरचे शब्द वापरले.',
    qPrice: 'अंतिम किंमत किती ठरली?',
    qPriceConfirm: 'अंतिम किंमत {price} रुपये ठरली का? हो किंवा योग्य किंमत सांगा.',
    qPriceChoice: 'कोणती किंमत अंतिम: {options}?',
    qUnit: '{price} रुपये एका नगाचे की सगळे मिळून?',
    qQuantity: 'किती नग?',
    qItem: 'काय बनवायचे?',
    qCustomer: 'ग्राहकाचे नाव?',
    qCustomerPick: 'कोणता ग्राहक: {options}? नंबर किंवा नाव सांगा.',
    qAdvance: 'आगाऊ किती मिळाले?',
    qAdvanceTooHigh: 'आगाऊ एकूण {total} पेक्षा जास्त आहे. आगाऊ किती?',
    qDate: 'डिलिव्हरी कधी?',
    readback: '{name}, {item}. {unitLine} एकूण {total} रुपये, आगाऊ {advance}, बाकी {balance}. ऑर्डर बनवू?',
    readbackDate: '{name}, {item}. {unitLine} एकूण {total} रुपये, आगाऊ {advance}, बाकी {balance}. डिलिव्हरी {date}. ऑर्डर बनवू?',
    didNotFit: 'समजले नाही. {question}',
    noDeal: 'या बोलण्यात सौदा सापडला नाही.',
  },
};
const UNIT_LINE: Record<'hi' | 'en' | 'kn' | 'mr', string> = {
  hi: '{price} ek ka, {qty} piece.', en: '{price} each, {qty} pieces.', kn: 'ಒಂದಕ್ಕೆ {price}, {qty} ಪೀಸ್.', mr: 'एकाचे {price}, {qty} नग.',
};
const dl = (lang: string | null | undefined): 'hi' | 'en' | 'kn' | 'mr' => { const l = String(lang || 'hi').slice(0, 2); return l === 'en' || l === 'kn' || l === 'mr' ? l : 'hi'; };
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_m, k) => (v[k] != null ? String(v[k]) : ''));
const inr = (n: number) => n.toLocaleString('en-IN');

export function dealText(lang: string | null | undefined, key: DealTextKey, vars: Record<string, string | number> = {}): string {
  return fill(DT[dl(lang)][key], vars).replace(/\s+/g, ' ').trim();
}
export function questionText(lang: string | null | undefined, q: DealQuestion): string {
  const v = { ...q.vars };
  if (typeof v.price === 'number') v.price = inr(v.price);
  if (typeof v.total === 'number') v.total = inr(v.total);
  return dealText(lang, q.key, v);
}

/** Template read-back of the final terms; money and dates are formatted in code, never by the LLM. */
export function dealReadback(lang: string | null | undefined, d: Deal, dateText: (iso: string) => string): string | null {
  const p = dealToOrderPayload(d);
  if (!p) return null;
  const unitLine = d.unit.value === 'each' && (d.quantity.value ?? 1) > 1 ? fill(UNIT_LINE[dl(lang)], { price: inr(d.price.value!), qty: d.quantity.value! }) : '';
  const vars = { name: p.customer_name, item: p.item, unitLine, total: inr(p.total_amount), advance: inr(p.advance_paid), balance: inr(p.balance), date: p.delivery_date ? dateText(p.delivery_date) : '' };
  return dealText(lang, p.delivery_date ? 'readbackDate' : 'readback', vars);
}
