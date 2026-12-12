// shared/productSpeech.ts — "Bolo Aur Becho": CODE reads prices, quantities, colours, names and phone
// numbers from spoken words (en/hi/kn/mr). The AI never supplies a price or a quantity.
import { parseNumbers, type ParsedNumber } from './numbers.js';

const DEV = '०१२३४५६७८९';
const KN = '೦೧೨೩೪೫೬೭೮೯';
export function asciiDigits(s: string): string {
  return s.replace(/[०-९]/g, (d) => String(DEV.indexOf(d))).replace(/[೦-೯]/g, (d) => String(KN.indexOf(d)));
}
function prep(text: string): string {
  return asciiDigits(text.toLowerCase())
    .replace(/₹\s*/g, '₹')
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/[?!।]/g, ' ')
    .replace(/,(?!\d)/g, ' , ') // a comma is a boundary: 'paanch sau, paanch' is 500 then 5
    .replace(/(\d)\.(\d)/g, '$1§$2') // keep decimals, drop sentence full stops
    .replace(/\./g, ' ')
    .replace(/§/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
}

// "saadhe teen hazaar" (3500), "dedh hazaar" (1500), "dhai sau" (250), "paune do hazaar" (1750)
const FRACTION_WORDS: Array<[RegExp, (n: number, mult: number) => number]> = [
  [/^(saadhe|sadhe|साढ़े|साडे)$/, (n, m) => (n + 0.5) * m],
  [/^(paune|पौने)$/, (n, m) => (n - 0.25) * m],
  [/^(sava|savva|सवा)$/, (n, m) => (n + 0.25) * m],
];
const SPECIAL: Record<string, number> = { dedh: 1.5, 'डेढ़': 1.5, dhai: 2.5, dhaai: 2.5, 'ढाई': 2.5 };
const MULT: Record<string, number> = { sau: 100, 'सौ': 100, hazaar: 1000, hazar: 1000, hajar: 1000, 'हज़ार': 1000, 'हजार': 1000, thousand: 1000, hundred: 100, lakh: 100000, 'लाख': 100000, 'ಸಾವಿರ': 1000, 'ನೂರು': 100, 'शंभर': 100 };

interface Num { value: number; start: number; end: number }

/** All numbers in the text with their word positions, including saadhe/dedh/dhai forms and kn/mr sums. */
export function spokenNumbers(text: string): { tokens: string[]; nums: Num[] } {
  const t = prep(text);
  const tokens = t.split(' ').filter(Boolean);
  const nums: Num[] = [];
  const used = new Set<number>();
  // fraction prefixes first
  for (let i = 0; i < tokens.length; i++) {
    const fr = FRACTION_WORDS.find(([re]) => re.test(tokens[i]));
    const sp = SPECIAL[tokens[i]];
    if (fr && i + 2 < tokens.length && MULT[tokens[i + 2]]) {
      const base = parseNumbers(tokens[i + 1])[0]?.value;
      if (base != null) { nums.push({ value: fr[1](base, MULT[tokens[i + 2]]), start: i, end: i + 2 }); [i, i + 1, i + 2].forEach((k) => used.add(k)); i += 2; continue; }
    }
    if (sp && i + 1 < tokens.length && MULT[tokens[i + 1]]) {
      nums.push({ value: sp * MULT[tokens[i + 1]], start: i, end: i + 1 }); used.add(i); used.add(i + 1); i += 1;
    }
  }
  const parsed: ParsedNumber[] = parseNumbers(tokens.map((w, i) => (used.has(i) ? '§' : w)).join(' '));
  for (const p of parsed) nums.push({ value: p.value, start: p.startWord, end: p.endWord });
  nums.sort((a, b) => a.start - b.start);
  // decimals like "3.5" survive as tokens; parseNumbers may split them — re-read digit tokens directly
  for (let i = 0; i < tokens.length; i++) {
    if (/^₹?\d+\.\d+$/.test(tokens[i]) && !nums.some((n) => n.start === i && !Number.isInteger(n.value))) {
      const v = Number(tokens[i].replace('₹', ''));
      const at = nums.findIndex((n) => n.start === i);
      if (at >= 0) nums[at] = { value: v, start: i, end: i }; else nums.push({ value: v, start: i, end: i });
    }
  }
  nums.sort((a, b) => a.start - b.start);
  // merge "ಮೂರು ಸಾವಿರ" + "ಐದು ನೂರು" style neighbours (bigger then smaller) into one number
  const merged: Num[] = [];
  for (const n of nums) {
    const prev = merged[merged.length - 1];
    if (prev && n.start === prev.end + 1 && prev.value >= 1000 && n.value < 1000 && prev.value % 1000 === 0) {
      prev.value += n.value; prev.end = n.end;
    } else merged.push({ ...n });
  }
  return { tokens, nums: merged };
}

const PRICE_BEFORE = /^(rs|inr|₹|daam|dam|daamm|price|keemat|kimat|qeemat|rate|mrp|cost|bhav|bhaav|total|kul|कुल|ಒಟ್ಟು|एकूण|दाम|कीमत|रेट|भाव|ಬೆಲೆ|ದರ|किंमत|दर)$/;
const PRICE_AFTER = /^(rupaye|rupay|rupaiya|rupees?|rs|inr|₹|रुपये|रुपए|रूपये|ರೂಪಾಯಿ|ರೂ|रुपये|रु)$/;
const QTY_BEFORE = /^(stock|quantity|qty|maal|मात्रा|स्टॉक|ಸ್ಟಾಕ್|स्टॉक)$/;
const QTY_AFTER = /^(piece|pieces|pees|pcs|pc|nag|naga|item|items|units?|set|sets|jodi|jode|पीस|नग|जोड़ी|ಪೀಸ್|ತುಂಡು|ಸೆಟ್|पीस|नग|जोडी)$/;
const FILLER = /^(ka|ki|ke|hai|hain|h|is|the|of|ಇದೆ|आहे|है|का|की|के|ಗೆ|ಕ್ಕೆ|चा|ची|चे)$/;

/** The first non-filler word next to the number (one step) must be the cue word. */
function near(tokens: string[], idx: number, dir: -1 | 1, re: RegExp): boolean {
  for (let i = idx + dir; i >= 0 && i < tokens.length; i += dir) {
    if (FILLER.test(tokens[i])) continue;
    return re.test(tokens[i]);
  }
  return false;
}

export interface PriceQty {
  price: number | null;
  quantity: number | null;
  unclear: Array<'price' | 'quantity'>;
  numbers: number[];
}

/**
 * Price and quantity from what the owner said. A number counts as a price only next to a price word
 * ("daam 3500", "3500 rupaye", "₹3500"); as a quantity only next to a piece/stock word ("5 piece",
 * "stock 5"). Anything else is left for a question. "500 ke 3.5 piece" is unclear, never rounded.
 */
export function parsePriceQty(text: string): PriceQty {
  const { tokens, nums } = spokenNumbers(text);
  let price: number | null = null;
  let quantity: number | null = null;
  const unclear = new Set<'price' | 'quantity'>();
  for (const n of nums) {
    const rupeeSign = tokens[n.start].startsWith('₹') || /^(rs|inr)$/.test(tokens[n.start]); // 'rs 999' is one span
    const isPrice = rupeeSign || near(tokens, n.start, -1, PRICE_BEFORE) || near(tokens, n.end, 1, PRICE_AFTER);
    const isQty = near(tokens, n.end, 1, QTY_AFTER) || near(tokens, n.start, -1, QTY_BEFORE);
    if (isQty && !rupeeSign && !near(tokens, n.end, 1, PRICE_AFTER)) {
      if (!Number.isInteger(n.value) || n.value < 0 || n.value > 100000) unclear.add('quantity');
      else if (quantity == null) quantity = n.value;
    } else if (isPrice) {
      if (n.value <= 0 || n.value > 10000000) unclear.add('price');
      else if (price == null) price = Math.round(n.value * 100) / 100;
    }
  }
  return { price, quantity, unclear: [...unclear], numbers: nums.map((n) => n.value) };
}

/** An answer to "Daam kitna hai?" / "Kitne piece hain?": a bare number is accepted there. */
export function parseAnswerNumber(text: string, field: 'price' | 'quantity'): number | null {
  const pq = parsePriceQty(text);
  if (field === 'price' && pq.price != null) return pq.price;
  if (field === 'quantity' && pq.quantity != null) return pq.quantity;
  if (pq.unclear.includes(field)) return null;
  const { nums } = spokenNumbers(text);
  if (nums.length !== 1) return null;
  const v = nums[0].value;
  if (field === 'quantity') return Number.isInteger(v) && v >= 0 && v <= 100000 ? v : null;
  return v > 0 && v <= 10000000 ? v : null;
}

// ── Colours (variants) ─────────────────────────────────────
export const COLOURS: Record<string, string[]> = {
  red: ['red', 'laal', 'lal', 'लाल', 'ಕೆಂಪು', 'maroon', 'मैरून'],
  blue: ['blue', 'neela', 'nila', 'neeli', 'नीला', 'नीली', 'ನೀಲಿ', 'निळा', 'निळी'],
  green: ['green', 'hara', 'hari', 'हरा', 'हरी', 'ಹಸಿರು', 'हिरवा', 'हिरवी'],
  yellow: ['yellow', 'peela', 'peeli', 'पीला', 'पीली', 'ಹಳದಿ', 'पिवळा', 'पिवळी'],
  black: ['black', 'kaala', 'kala', 'kaali', 'काला', 'काली', 'ಕಪ್ಪು', 'काळा', 'काळी'],
  white: ['white', 'safed', 'sufaid', 'सफेद', 'ಬಿಳಿ', 'पांढरा', 'पांढरी'],
  pink: ['pink', 'gulabi', 'गुलाबी', 'ಗುಲಾಬಿ'],
  orange: ['orange', 'narangi', 'kesari', 'नारंगी', 'केसरी', 'ಕಿತ್ತಳೆ', 'केशरी'],
  purple: ['purple', 'baingani', 'jamuni', 'बैंगनी', 'जामुनी', 'ನೇರಳೆ', 'जांभळा'],
  brown: ['brown', 'bhura', 'भूरा', 'ಕಂದು', 'तपकिरी'],
  gold: ['gold', 'golden', 'sunehra', 'sunehri', 'सुनहरा', 'सुनहरी', 'ಚಿನ್ನದ', 'सोनेरी'],
  silver: ['silver', 'chandi', 'चांदी', 'ಬೆಳ್ಳಿ', 'चंदेरी'],
  grey: ['grey', 'gray', 'saleti', 'सलेटी', 'ಬೂದು', 'राखाडी'],
  cream: ['cream', 'krim', 'क्रीम', 'ಕ್ರೀಮ್'],
};
const WORD_TO_COLOUR = new Map<string, string>();
for (const [c, words] of Object.entries(COLOURS)) for (const w of words) WORD_TO_COLOUR.set(w, c);

export function normaliseColour(word: string): string | null {
  return WORD_TO_COLOUR.get(word.toLowerCase().trim()) ?? null;
}

/** Colours mentioned in speech (canonical English keys), in order. "laal wali" -> ['red']. */
export function coloursIn(text: string): string[] {
  const out: string[] = [];
  for (const w of prep(text).split(' ')) {
    const c = WORD_TO_COLOUR.get(w.replace(/(wali|wala|wale|vali|vala)$/, '')) ?? WORD_TO_COLOUR.get(w);
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

// ── Customer side: what the visitor said on the product page ─────────
export interface CustomerOrderWords { quantity: number | null; colour: string | null; unclearQuantity: boolean }

/** "Mujhe yeh chahiye, laal wali, do" -> { quantity: 2, colour: 'red' }. A bare small number is a quantity here. */
export function parseCustomerOrder(text: string): CustomerOrderWords {
  const pq = parsePriceQty(text);
  const { nums } = spokenNumbers(text);
  let quantity = pq.quantity;
  let unclear = pq.unclear.includes('quantity');
  const { tokens } = spokenNumbers(text);
  if (quantity == null && !unclear) {
    // numbers next to a price word ("1 rupee", "total 1") are never a quantity
    const small = nums.filter((n) => n.value > 0 && n.value <= 50 && !tokens[n.start].startsWith('₹')
      && !near(tokens, n.start, -1, PRICE_BEFORE) && !near(tokens, n.end, 1, PRICE_AFTER)
      // "the blue one": in English 'one' after a colour or 'the/this/that' is a pronoun, not a count
      && !(/^ones?$/.test(tokens[n.start]) && n.start > 0 && (/^(the|this|that|which)$/.test(tokens[n.start - 1]) || normaliseColour(tokens[n.start - 1]) != null)));
    if (small.length === 1) {
      if (Number.isInteger(small[0].value)) quantity = small[0].value; else unclear = true;
    }
  }
  return { quantity, colour: coloursIn(text)[0] ?? null, unclearQuantity: unclear };
}

/** A 10-digit Indian mobile number from speech ("98765 43210", "nau aath saat…" not attempted). */
export function parsePhone(text: string): string | null {
  let digits = asciiDigits(text).replace(/[^\d]/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** "Mera naam Ravi Kumar hai" / "Ravi Kumar" / "I am Ravi" -> "Ravi Kumar". Letters only, max 40. */
export function parseCustomerName(text: string): string | null {
  let t = text.trim().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ');
  t = t.replace(/^(mera naam|meraa naam|my name is|i am|i'm|naam|मेरा नाम|ನನ್ನ ಹೆಸರು|माझे नाव|माझं नाव)\s+/i, '');
  t = t.replace(/\s+(hai|he|h|है|ಇದೆ|आहे|ಅಂತ)$/i, '').trim();
  if (!t || /\d/.test(t) || t.length > 40) return null;
  if (!/^[\p{L}\p{M}' .-]+$/u.test(t)) return null;
  if (t.split(' ').length > 4) return null;
  return t;
}

// ── Owner voice commands for the shop window ─────────
export type ShopWindowCommand =
  | { kind: 'new_product' } | { kind: 'capture' } | { kind: 'list' } | { kind: 'requests' }
  | { kind: 'share_shop' } | { kind: 'set_price'; name: string; price: number } | { kind: 'out_of_stock'; name: string }
  | { kind: 'open' };

const n = (s: string) => s.toLowerCase().replace(/[?.,!।]/g, ' ').replace(/\s+/g, ' ').trim();

export function detectShopWindowCommand(text: string): ShopWindowCommand | null {
  const t = n(text);
  if (/^(naya product|naya maal|new product|add product|naya product jodo|नया प्रोडक्ट|नया माल|ಹೊಸ ಉತ್ಪನ್ನ|ಹೊಸ ಪ್ರಾಡಕ್ಟ್|नवीन उत्पादन|नवीन प्रॉडक्ट)( (banao|jodo|add karo|ಸೇರಿಸಿ|जोडा))?$/.test(t)) return { kind: 'new_product' };
  if (/^(photo lo|photo khicho|photo khinch lo|click|click karo|take photo|take a photo|फोटो लो|फोटो खींचो|ಫೋಟೋ ತೆಗೆ|ಫೋಟೋ ತೆಗೆಯಿರಿ|फोटो काढा)$/.test(t)) return { kind: 'capture' };
  if (/^(saari products dikhao|sari products dikhao|saare product dikhao|sab products dikhao|show all products|all products|products dikhao|सारे प्रोडक्ट दिखाओ|ಎಲ್ಲಾ ಉತ್ಪನ್ನ ತೋರಿಸಿ|सर्व उत्पादने दाखवा)$/.test(t)) return { kind: 'list' };
  if (/^(kya order aaye|kya orders aaye|naye order|naye order dikhao|koi order aaya|any new orders|new orders|show requests|क्या ऑर्डर आए|नए ऑर्डर|ಹೊಸ ಆರ್ಡರ್ ಬಂತಾ|ಹೊಸ ಆರ್ಡರ್|नवीन ऑर्डर आले का|नवीन ऑर्डर)$/.test(t)) return { kind: 'requests' };
  if (/^(whatsapp pe share karo|whatsapp par share karo|dukaan share karo|shop share karo|share shop on whatsapp|share on whatsapp|व्हाट्सएप पर शेयर करो|ವಾಟ್ಸಾಪ್‌?ನಲ್ಲಿ ಹಂಚಿ|व्हॉट्सॲपवर शेअर करा)$/.test(t)) return { kind: 'share_shop' };
  if (/^(bolo aur becho|dukaan kholo|meri dukaan|shop window|online dukaan|मेरी दुकान|ಅಂಗಡಿ ತೆರೆಯಿರಿ|माझे दुकान)$/.test(t)) return { kind: 'open' };
  let m = t.match(/^(.{2,40}?) (?:ka|ki|ke) (?:daam|dam|price|keemat|rate) (.+?) (?:karo|kar do|rakho)$/) || t.match(/^(?:set )?(.{2,40}?) price (?:to )?(.+)$/);
  if (m) {
    const p = parseAnswerNumber(m[2], 'price');
    if (p != null) return { kind: 'set_price', name: m[1].trim(), price: p };
  }
  m = t.match(/^(.{2,40}?) (?:ka |ki )?(?:stock khatam|khatam ho gaya|khatam ho gayi|out of stock|sold out|स्टॉक खत्म|ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ|स्टॉक संपला)$/);
  if (m) return { kind: 'out_of_stock', name: m[1].trim() };
  return null;
}
