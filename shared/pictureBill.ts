// shared/pictureBill.ts — Picture Bill and the money helpers used by Blindfold Mode and No-Text Mode.
// Amounts become pictures of notes and coins, due dates become nights to wait, items become pictures; every number by
// code. Spoken lines are short templates in en / hi / kn / mr (kn and mr written plainly; unreviewed).
export type BillLang = 'en' | 'hi' | 'kn' | 'mr';
export const billLang = (l?: string | null): BillLang => { const x = String(l || '').slice(0, 2).toLowerCase(); return x === 'en' || x === 'kn' || x === 'mr' ? x : 'hi'; };

/** Indian notes and coins in circulation (₹2000 notes were withdrawn from circulation in 2023, so change never uses them). */
export const DENOMINATIONS = [500, 200, 100, 50, 20, 10, 5, 2, 1] as const;
export type Denomination = typeof DENOMINATIONS[number];
export const IS_COIN = (v: number) => v <= 5;
export interface MoneyPiece { value: Denomination; count: number; coin: boolean }
/** Fewest notes and coins for a whole-rupee amount (greedy is exact for this set). Paise are dropped, never rounded up. */
export function moneyPieces(amount: number): MoneyPiece[] {
  let left = Math.max(0, Math.floor(Number(amount) || 0)); const out: MoneyPiece[] = [];
  for (const v of DENOMINATIONS) { const c = Math.floor(left / v); if (c) { out.push({ value: v, count: c, coin: IS_COIN(v) }); left -= c * v; } }
  return out;
}
export const piecesTotal = (p: MoneyPiece[]) => p.reduce((s, x) => s + x.value * x.count, 0);

export interface ChangeResult { ok: boolean; price: number; paid: number; change: number; short: number; pieces: MoneyPiece[] }
/** Change to give back: paid − price, as notes and coins. Short payment: how much more is needed. */
export function changeFor(price: number, paid: number): ChangeResult {
  const p = Math.round(Number(price) || 0), g = Math.round(Number(paid) || 0);
  if (g >= p) return { ok: true, price: p, paid: g, change: g - p, short: 0, pieces: moneyPieces(g - p) };
  return { ok: false, price: p, paid: g, change: 0, short: p - g, pieces: [] };
}
const PIECE_WORD: Record<BillLang, (v: number, c: number, coin: boolean) => string> = {
  en: (v, c, coin) => `${c} × ₹${v} ${coin ? (c > 1 ? 'coins' : 'coin') : (c > 1 ? 'notes' : 'note')}`,
  hi: (v, c, coin) => `₹${v} ke ${c} ${coin ? 'sikke' : 'note'}`,
  kn: (v, c, coin) => `₹${v} ರ ${c} ${coin ? 'ನಾಣ್ಯ' : 'ನೋಟು'}`,
  mr: (v, c, coin) => `₹${v} च्या ${c} ${coin ? 'नाणी' : 'नोटा'}`,
};
export function piecesWords(p: MoneyPiece[], lang: BillLang): string { return p.map((x) => PIECE_WORD[lang](x.value, x.count, x.coin)).join(', '); }
/** "Give back ₹135: 1 × ₹100 note, …" — the Blindfold Mode line. */
export function changeLine(r: ChangeResult, lang: BillLang): string {
  if (!r.ok) return { en: `₹${r.short} more is needed.`, hi: `Abhi ₹${r.short} aur chahiye.`, kn: `ಇನ್ನೂ ₹${r.short} ಬೇಕು.`, mr: `अजून ₹${r.short} हवे.` }[lang];
  if (!r.change) return { en: 'Exact money. No change to give.', hi: 'Poore paise. Kuch wapas nahi dena.', kn: 'ಸರಿಯಾದ ಹಣ. ಚಿಲ್ಲರೆ ಬೇಡ.', mr: 'बरोबर पैसे. सुटे द्यायचे नाहीत.' }[lang];
  const w = piecesWords(r.pieces, lang);
  return { en: `Give back ₹${r.change}: ${w}.`, hi: `₹${r.change} wapas dijiye: ${w}.`, kn: `₹${r.change} ವಾಪಸ್ ಕೊಡಿ: ${w}.`, mr: `₹${r.change} परत द्या: ${w}.` }[lang];
}
/** "500 diye, bill 365" / "customer gave 500 for 365" → price and paid. The larger number is what was handed over. */
export function parseChangeWords(text: string): { price: number; paid: number } | null {
  const t = String(text || '').replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d))).replace(/(\d),(\d)/g, '$1$2');
  const nums = (t.match(/\d+(?:\.\d+)?/g) || []).map(Number).filter((n) => n > 0);
  if (nums.length < 2) return null;
  const paidM = t.match(/(\d+)\s*(?:diye|diya|de\s*diye|paid|gave|given|mile|मिले|दिए|दिया)/i) || t.match(/(?:paid|gave|diye|दिए)\D{0,12}(\d+)/i);
  let paid = paidM ? Number(paidM[1]) : NaN;
  // the bill: "365 ka bill" (number first) or "bill 365" (word first); never the number that was paid
  const before = t.match(/(\d+)\s*(?:rupaye|rupees|rs\.?|₹)?\s*(?:ka|ki|ke|का|की|के)?\s*(?:bill|saaman|order|total|बिल|सामान)/i);
  const after = t.match(/(?:bill|price|daam|keemat|total|बिल|दाम)\D{0,8}(\d+)/i);
  const priceCands = [before, after].filter(Boolean).map((m) => Number(m![1])).filter((n) => !(Number.isFinite(paid) && n === paid && nums.filter((x) => x === n).length < 2));
  let price = priceCands.length ? priceCands[0] : NaN;
  if (!Number.isFinite(paid) && Number.isFinite(price)) paid = nums.find((n) => n !== price) ?? NaN;
  if (!Number.isFinite(price) && Number.isFinite(paid)) price = nums.find((n) => n !== paid) ?? NaN;
  if (!Number.isFinite(paid) || !Number.isFinite(price)) { paid = Math.max(nums[0], nums[1]); price = Math.min(nums[0], nums[1]); }
  return { price, paid };
}

// ── items as pictures (shared names; the client draws them) ─────────────────────────────────────────────────────────
export type ItemPicture = 'blouse' | 'kurta' | 'saree' | 'lehenga' | 'shirt' | 'pant' | 'dress' | 'scissors' | 'needle' | 'bag' | 'phone' | 'bike' | 'box';
const ITEM_RULES: Array<[RegExp, ItemPicture]> = [
  [/blouse|choli|ब्लाउज/i, 'blouse'], [/kurta|kurti|kameez|salwar|suit|कुर्ता/i, 'kurta'], [/saree|sari|साड़ी|fall|pico/i, 'saree'],
  [/lehenga|lehnga|ghagra|लहंगा/i, 'lehenga'], [/shirt|कमीज़|शर्ट/i, 'shirt'], [/pant|trouser|jeans|पैंट/i, 'pant'], [/dress|frock|gown|फ्रॉक/i, 'dress'],
  [/alter|alteration|repair|fitting|silai|सिलाई|ऑल्टर/i, 'scissors'], [/embroider|kadhai|zari|work|कढ़ाई/i, 'needle'], [/bag|purse|बैग/i, 'bag'],
  [/phone|mobile|screen|फ़ोन/i, 'phone'], [/bike|scooter|gaadi|गाड़ी|service/i, 'bike'],
];
export function itemPicture(name: string): ItemPicture { const n = String(name || ''); return ITEM_RULES.find(([rx]) => rx.test(n))?.[1] ?? 'box'; }
/** "2 blouse, 1 kurta alteration" → pictures with counts (the item text itself is never needed to read the bill). */
export function itemPictures(text: string): Array<{ picture: ItemPicture; count: number }> {
  const parts = String(text || '').split(/[,+&]|\band\b|\baur\b|और/i).map((s) => s.trim()).filter(Boolean);
  const out: Array<{ picture: ItemPicture; count: number }> = [];
  for (const p of parts) {
    const c = Number(p.match(/(\d+)\s*(?:x|×|pc|pcs|piece)?/i)?.[1] || 1);
    const pic = itemPicture(p); const ex = out.find((o) => o.picture === pic);
    if (ex) ex.count += c; else out.push({ picture: pic, count: Math.min(20, Math.max(1, c)) });
  }
  return out.length ? out : [{ picture: 'box', count: 1 }];
}

// ── dates as pictures: nights to wait (moons), or a calendar page past two weeks ────────────────────────────────────
export interface DayPicture { ymd: string; nights: number; weekday: number; day: number; month: number; when: 'past' | 'today' | 'tomorrow' | 'soon' | 'later' }
export function dayPicture(dueYmd: string | null | undefined, todayYmd: string): DayPicture | null {
  if (!dueYmd || !/^\d{4}-\d{2}-\d{2}/.test(dueYmd)) return null;
  const d = new Date(`${dueYmd.slice(0, 10)}T00:00:00Z`), t = new Date(`${todayYmd.slice(0, 10)}T00:00:00Z`);
  const nights = Math.round((d.getTime() - t.getTime()) / 86400000);
  return { ymd: dueYmd.slice(0, 10), nights, weekday: d.getUTCDay(), day: d.getUTCDate(), month: d.getUTCMonth() + 1, when: nights < 0 ? 'past' : nights === 0 ? 'today' : nights === 1 ? 'tomorrow' : nights <= 14 ? 'soon' : 'later' };
}

export interface PictureBill {
  shop: string; customer: string; items: Array<{ picture: ItemPicture; count: number }>;
  total: number; paid: number; balance: number; totalPieces: MoneyPiece[]; paidPieces: MoneyPiece[]; balancePieces: MoneyPiece[];
  due: DayPicture | null; settled: boolean;
}
export function pictureBill(o: { shop?: string | null; customer?: string | null; items?: string | null; total?: number | null; paid?: number | null; due?: string | null }, todayYmd: string): PictureBill {
  const total = Math.max(0, Math.round(Number(o.total) || 0)); const paid = Math.min(total, Math.max(0, Math.round(Number(o.paid) || 0)));
  const balance = total - paid;
  return {
    shop: String(o.shop || ''), customer: String(o.customer || ''), items: itemPictures(String(o.items || '')),
    total, paid, balance, totalPieces: moneyPieces(total), paidPieces: moneyPieces(paid), balancePieces: moneyPieces(balance),
    due: dayPicture(o.due, todayYmd), settled: balance === 0 && total > 0,
  };
}
const WHEN: Record<BillLang, (d: DayPicture) => string> = {
  en: (d) => d.when === 'today' ? 'Ready today.' : d.when === 'tomorrow' ? 'Ready tomorrow.' : d.when === 'past' ? `It was due ${-d.nights} days ago.` : `Ready in ${d.nights} days.`,
  hi: (d) => d.when === 'today' ? 'आज तैयार।' : d.when === 'tomorrow' ? 'कल तैयार।' : d.when === 'past' ? `${-d.nights} दिन पहले देना था।` : `${d.nights} दिन में तैयार।`,
  kn: (d) => d.when === 'today' ? 'ಇಂದು ಸಿದ್ಧ.' : d.when === 'tomorrow' ? 'ನಾಳೆ ಸಿದ್ಧ.' : d.when === 'past' ? `${-d.nights} ದಿನ ಹಿಂದೆ ಕೊಡಬೇಕಿತ್ತು.` : `${d.nights} ದಿನದಲ್ಲಿ ಸಿದ್ಧ.`,
  mr: (d) => d.when === 'today' ? 'आज तयार.' : d.when === 'tomorrow' ? 'उद्या तयार.' : d.when === 'past' ? `${-d.nights} दिवसांपूर्वी द्यायचे होते.` : `${d.nights} दिवसांत तयार.`,
};
/** What the "listen" button says, in the customer's language (Hindi in Devanagari so a Hindi voice reads it well). */
export function pictureBillSpeech(b: PictureBill, lang: BillLang): string {
  const due = b.due ? ` ${WHEN[lang](b.due)}` : '';
  switch (lang) {
    case 'en': return `${b.shop ? `${b.shop}. ` : ''}Total ₹${b.total}. Paid ₹${b.paid}. ${b.balance ? `Still to pay ₹${b.balance}.` : 'Fully paid.'}${due}`;
    case 'kn': return `${b.shop ? `${b.shop}. ` : ''}ಒಟ್ಟು ₹${b.total}. ಕೊಟ್ಟದ್ದು ₹${b.paid}. ${b.balance ? `ಬಾಕಿ ₹${b.balance}.` : 'ಪೂರ್ತಿ ಕೊಟ್ಟಿದ್ದೀರಿ.'}${due}`;
    case 'mr': return `${b.shop ? `${b.shop}. ` : ''}एकूण ₹${b.total}. दिले ₹${b.paid}. ${b.balance ? `बाकी ₹${b.balance}.` : 'पूर्ण पैसे दिले.'}${due}`;
    default: return `${b.shop ? `${b.shop}. ` : ''}कुल ₹${b.total}. दिए ₹${b.paid}. ${b.balance ? `बाकी ₹${b.balance}.` : 'पूरे पैसे मिल गए।'}${due}`;
  }
}
/** BCP-47 voice language for the browser's speech synthesis. */
export const SPEECH_LANG: Record<BillLang, string> = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN', mr: 'mr-IN' };
