// shared/voiceNote.ts — Awaaz Ka Order: a customer's voice note becomes a draft order. Pure code.
// The model only extracts what was said; dates, totals and the order payload are computed here, by code.
import { parseDates } from './dates.js';

export const VOICE_NOTE_MAX_BYTES = 10 * 1024 * 1024;
export const VOICE_NOTE_MAX_SECONDS = 300;
export const VOICE_NOTE_MAX_FILES = 10;
export const VOICE_NOTE_ACCEPT = '.ogg,.opus,.m4a,.mp3,.wav,.webm,.aac,audio/*';

const MIME: Record<string, string> = {
  ogg: 'audio/ogg', opus: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', mp4: 'audio/mp4', mp3: 'audio/mpeg',
  wav: 'audio/wav', webm: 'audio/webm', aac: 'audio/aac',
};

/** The mime sent to Gemini for a file, or null when the type is not supported. The extension decides first. */
export function voiceNoteMime(fileName: string, browserMime?: string | null): string | null {
  const ext = String(fileName || '').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '';
  if (MIME[ext]) return MIME[ext];
  const m = String(browserMime || '').toLowerCase().split(';')[0].trim();
  const hit = Object.values(MIME).find((v) => v === m) || (m === 'audio/x-wav' || m === 'audio/wave' ? 'audio/wav' : m === 'audio/x-m4a' ? 'audio/mp4' : null);
  return hit || null;
}

export type NoteStatus = 'heard' | 'guessed' | 'missing';
export interface NoteField<T> { value: T | null; status: NoteStatus }
export interface NoteItem { item: string; quantity: number | null; size: string | null; spec: string | null; status: 'heard' | 'guessed' }
export interface NoteFields {
  customer_name: NoteField<string>;
  phone: NoteField<string>;
  items: NoteItem[];
  price: NoteField<number> & { per: 'each' | 'total' | 'unknown' };
  wanted_by_text: NoteField<string>;
  wanted_by: string | null; // ISO date, by CODE
  unclear: string[];
}
export interface NoteState {
  fields: NoteFields;
  customer: { name: string | null; candidates: Array<{ name: string; ref_id: number }> };
}
export type NoteQuestionField = 'customer' | 'item' | 'price' | 'unit' | 'date';
export interface NoteQuestion { field: NoteQuestionField; key: NoteTextKey }

const str = (v: unknown, max = 120): string | null => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return s ? s : null;
};
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/[^\d.]/g, '')) : NaN;
  return Number.isFinite(n) && n > 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : null;
};
const status = (v: unknown, has: boolean): NoteStatus => (!has ? 'missing' : v === 'guessed' ? 'guessed' : 'heard');

/** The model's reply → clean fields. Anything malformed becomes "missing"; numbers must be digits. */
export function cleanNoteFields(raw: any): NoteFields {
  const r = raw && typeof raw === 'object' ? raw : {};
  const name = str(r.customer_name?.value, 60);
  const phoneDigits = String(r.phone?.value ?? '').replace(/\D/g, '').slice(-10);
  const phone = phoneDigits.length === 10 ? phoneDigits : null;
  const items: NoteItem[] = (Array.isArray(r.items) ? r.items : []).slice(0, 8).map((i: any) => ({
    item: str(i?.item, 60) || '',
    quantity: (() => { const q = num(i?.quantity); return q != null && q <= 1000 ? Math.round(q) : null; })(),
    size: str(i?.size, 30), spec: str(i?.spec, 60),
    status: i?.status === 'guessed' ? 'guessed' as const : 'heard' as const,
  })).filter((i: NoteItem) => i.item);
  const price = num(r.price?.value);
  const per = r.price?.per === 'each' || r.price?.per === 'total' ? r.price.per : 'unknown';
  const when = str(r.wanted_by_text?.value, 60);
  return {
    customer_name: { value: name, status: status(r.customer_name?.status, !!name) },
    phone: { value: phone, status: status(r.phone?.status, !!phone) },
    items,
    price: { value: price, status: status(r.price?.status, price != null), per },
    wanted_by_text: { value: when, status: status(r.wanted_by_text?.status, !!when) },
    wanted_by: null,
    unclear: (Array.isArray(r.unclear) ? r.unclear : []).map((u: unknown) => str(u, 80)).filter(Boolean).slice(0, 6) as string[],
  };
}

/** A relative date ("Friday tak", "next week", "kal") → ISO date, from the note's received date (IST). Code only. */
export function resolveWantedBy(text: string | null | undefined, receivedAtIso?: string | null): string | null {
  const t = String(text || '').trim();
  if (!t) return null;
  const ref = receivedAtIso && !Number.isNaN(Date.parse(receivedAtIso)) ? new Date(receivedAtIso) : new Date();
  const hits = parseDates(t, ref);
  return hits.length ? hits[0].date : null;
}

const totalQty = (f: NoteFields) => f.items.reduce((s, i) => s + (i.quantity ?? 1), 0);

/** The order total, by code. null when the unit is not clear (then a question is asked). */
export function noteTotals(fields: NoteFields): number | null {
  const v = fields.price.value;
  if (v == null || !fields.items.length) return null;
  if (fields.price.per === 'each') return Math.round(v * totalQty(fields) * 100) / 100;
  if (fields.price.per === 'total') return v;
  return totalQty(fields) === 1 ? v : null;
}

/** What she still has to ask, in order. */
export function noteQuestions(note: NoteState): NoteQuestion[] {
  const f = note.fields;
  const q: NoteQuestion[] = [];
  if (!note.customer.name) q.push(note.customer.candidates.length > 1 ? { field: 'customer', key: 'qCustomerPick' } : { field: 'customer', key: 'qCustomer' });
  if (!f.items.length) q.push({ field: 'item', key: 'qItem' });
  if (f.price.value == null) q.push({ field: 'price', key: 'qPrice' });
  else if (f.items.length && noteTotals(f) == null) q.push({ field: 'unit', key: 'qUnit' });
  if (f.wanted_by_text.value && !f.wanted_by) q.push({ field: 'date', key: 'qDate' });
  return q;
}

/** "2 blouse (blue, size 38)" — built by code from the fields. */
export function noteItemText(fields: NoteFields): string {
  return fields.items.map((i) => {
    const extra = [i.spec, i.size ? `size ${i.size.replace(/^size\s*/i, '')}` : null].filter(Boolean).join(', ');
    return `${i.quantity ?? 1} ${i.item}${extra ? ` (${extra})` : ''}`;
  }).join(', ').slice(0, 160);
}

/** The existing order.new payload, or null while questions remain. */
export function noteToOrderPayload(note: NoteState) {
  if (noteQuestions(note).length) return null;
  const total = noteTotals(note.fields);
  if (total == null || !note.customer.name) return null;
  return {
    customer_name: note.customer.name,
    item: noteItemText(note.fields),
    total_amount: total,
    advance_paid: 0,
    balance: total,
    delivery_date: note.fields.wanted_by,
  };
}

/** Each/total words in the owner's answer. */
export function unitFromWords(text: string): 'each' | 'total' | null {
  const t = String(text || '').toLowerCase();
  if (/\b(each|per piece|per|ek ka|har ek|pratyek|ek piece|piece)\b|प्रति|हर एक|एक का/.test(t)) return 'each';
  if (/\b(total|sab|saare|sabka|all|milake|kul)\b|कुल|सब/.test(t)) return 'total';
  return null;
}

/** "wahi", "same as last time", "pichli baar", "blue wala": the item refers to a past order. */
export function isVagueItem(text: string | null | undefined): boolean {
  const t = String(text || '').toLowerCase();
  return !t.trim() || /\b(wahi|vahi|wohi|same|last time|pichli|pichhli|pichle|previous|again|phir se|usual|hamesha)\b|वही|पिछली|पिछले|जैसा|wala\b|wali\b/.test(t);
}

export type NoteTextKey = 'qCustomer' | 'qCustomerPick' | 'qItem' | 'qPrice' | 'qUnit' | 'qDate' | 'duplicate' | 'tooBig' | 'tooLong'
  | 'badType' | 'noModel' | 'processing' | 'ready' | 'saved' | 'skipped' | 'pickFile' | 'tooMany' | 'notFit' | 'notReady' | 'notFound' | 'cancelled' | 'busy' | 'cached';

const TEXT: Record<'hi' | 'en', Record<NoteTextKey, string>> = {
  en: {
    qCustomer: 'Who sent this voice note? Say the name or phone number.',
    qCustomerPick: 'Which customer is it: {names}?',
    qItem: 'What item does the customer want?',
    qPrice: 'What is the price?',
    qUnit: 'Is ₹{price} for each piece or the total?',
    qDate: 'I could not work out the date "{when}". When is it wanted?',
    duplicate: 'You already added this voice note.',
    tooBig: 'This file is too big. The limit is 10 MB.',
    tooLong: 'This voice note is too long. The limit is 5 minutes.',
    badType: 'This file type is not supported. Use .ogg, .opus, .m4a, .mp3, .wav or .webm.',
    noModel: "Can't process voice notes right now.",
    processing: 'Listening to the voice note…',
    ready: 'Ready to confirm.',
    saved: 'Order saved.',
    skipped: 'Skipped.',
    pickFile: 'Choose the voice note; I am pointing at the button.',
    tooMany: 'Up to 10 voice notes at a time.',
    notFit: 'That answer did not fit. Please say it again.',
    notReady: 'Some details are still missing.',
    notFound: 'No such voice note.',
    cancelled: 'Stopped. Nothing was saved.',
    busy: 'Gemini is busy, trying again…',
    cached: 'Read before; showing the earlier result.',
  },
  hi: {
    qCustomer: 'Yeh voice note kisne bheja? Naam ya phone number boliye.',
    qCustomerPick: 'Kaun se customer: {names}?',
    qItem: 'Customer ko kya chahiye?',
    qPrice: 'Daam kitna hai?',
    qUnit: '₹{price} ek piece ka hai ya kul?',
    qDate: '"{when}" ki tareekh samajh nahi aayi. Kab chahiye?',
    duplicate: 'Yeh voice note aap pehle hi daal chuke hain.',
    tooBig: 'File bahut badi hai. Had 10 MB hai.',
    tooLong: 'Voice note bahut lamba hai. Had 5 minute hai.',
    badType: 'Yeh file nahi chalegi. .ogg, .opus, .m4a, .mp3, .wav ya .webm daaliye.',
    noModel: 'Abhi voice note nahi sun pa rahi.',
    processing: 'Voice note sun rahi hoon…',
    ready: 'Pakka karne ke liye taiyaar.',
    saved: 'Order save ho gaya.',
    skipped: 'Chhod diya.',
    pickFile: 'Voice note chuniye; button dikha rahi hoon.',
    tooMany: 'Ek baar mein 10 voice note tak.',
    notFit: 'Jawab samajh nahi aaya. Phir se boliye.',
    notReady: 'Kuch baatein abhi baaki hain.',
    notFound: 'Aisa voice note nahi mila.',
    cancelled: 'Rok diya. Kuch save nahi hua.',
    busy: 'Gemini abhi vyast hai, phir koshish kar rahi hoon…',
    cached: 'Pehle suna tha; wahi nateeja dikha rahi hoon.',
  },
};

export function noteText(lang: string | null | undefined, key: NoteTextKey, vars: Record<string, string | number> = {}): string {
  const l = lang === 'hi' ? 'hi' : 'en';
  return TEXT[l][key].replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ''));
}
