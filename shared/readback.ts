// shared/readback.ts — the owner's read-back before "haan", for Hindi and English, from fixed templates.
// One script per line: Hindi in Roman (the Hindi UI's script, default) or fully in Devanagari ('hi-Deva');
// English fully in English. Money and dates are formatted by code, never by an LLM. The read-back names
// exactly what will be saved (customer + spec details / service work + amount), never a bare "Sahi hai?".
// Kannada/Marathi read-backs stay in server/assistant.ts (unreviewed); this file returns null for them.
import { numberToHindiWords } from './numbers.js';

export type ReadbackScript = 'hi' | 'hi-Deva' | 'en';
export interface ReadbackPayload {
  customer_name?: string; total_amount?: number; advance_paid?: number; balance?: number; amount?: number; overpayment?: number;
  delivery_date?: string; payment_due_date?: string; expected_date?: string; dependency_name?: string;
  specification?: string; colour?: string; collar?: string; sleeve?: string; details?: string; asset?: string;
  [key: string]: unknown;
}

/** 'en*' → English; 'hi-Deva' → Devanagari Hindi; 'kn*'/'mr*' → null; anything else ('hi', 'hi-IN', unknown) → Roman Hindi */
export function readbackScript(lang?: string | null): ReadbackScript | null {
  const l = String(lang || 'hi').trim();
  if (/^en/i.test(l)) return 'en';
  if (/^(kn|mr)/i.test(l)) return null; // Kannada/Marathi keep their own (unreviewed) templates
  return /deva/i.test(l) ? 'hi-Deva' : 'hi'; // Hindi, and any other code, in Roman Hindi
}

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_DEVA = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const inr = (n: number) => Math.round(n).toLocaleString('en-IN');

/** "2026-12-20" → "20 December" (Roman Hindi and English) / "20 दिसंबर" (Devanagari); other text passes through */
export function readbackDate(iso: string | undefined, s: ReadbackScript): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso || '');
  const d = Number(m[3]); const mo = Number(m[2]) - 1;
  return s === 'hi-Deva' ? `${d} ${MONTHS_DEVA[mo]}` : `${d} ${MONTHS_EN[mo]}`;
}

/** money in the line's own script: "2,000 rupaye" / "दो हज़ार रुपये" / "2,000 rupees" */
export function readbackMoney(n: number | undefined, s: ReadbackScript): string {
  const v = Number(n || 0);
  if (s === 'hi-Deva') return `${numberToHindiWords(v)}`; // numberToHindiWords already ends in "रुपये"
  return s === 'en' ? `${inr(v)} rupees` : `${inr(v)} rupaye`;
}

const MEASURE_WORDS = /\b(chest|seena|chhati|waist|kamar|hip|shoulder|kandha|length|lambai|sleeve|baanh|bazu|neck|gala|inseam)\s+(\d+(?:\.\d+)?)/gi;
const SPEC_FILLER = /\b(ka|ki|ke|ko|ji|chahiye|chaahiye|karo|kar|do|dena|banao|bana|rakho|rakhna|save|likho|hai|hain|wala|wali|please|the|for|of|is|a|order|spec)\b/gi;
const SERVICE_FILLER = /\b(service|record|jodo|add|karo|kar|do|likho|entry|ka|ki|ke|ji|hai|the|for|rupaye|rupees|rs)\b/gi;

function stripName(text: string, name: string): string {
  let t = ` ${text} `;
  for (const w of name.split(/\s+/).filter((x) => x.length > 1)) t = t.replace(new RegExp(`\\s${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s`, 'gi'), ' ');
  return t;
}

/** What the spec says, in the speaker's words: measurements first ("chest 38, kamar 32"), then collar/sleeve/colour, else the cleaned sentence. */
const DEVA_WORD: Record<string, string> = { chest: 'सीना', seena: 'सीना', chhati: 'छाती', waist: 'कमर', kamar: 'कमर', hip: 'हिप', shoulder: 'कंधा', kandha: 'कंधा', length: 'लंबाई', lambai: 'लंबाई', sleeve: 'बाजू', baanh: 'बाँह', bazu: 'बाजू', neck: 'गला', gala: 'गला', inseam: 'इनसीम' };
export function specDetails(p: ReadbackPayload, s: ReadbackScript = 'hi'): string {
  const text = String(p.specification || '');
  const parts: string[] = [];
  for (const m of text.matchAll(MEASURE_WORDS)) { const k = m[1].toLowerCase(); parts.push(`${s === 'hi-Deva' ? DEVA_WORD[k] || k : k} ${m[2]}`); }
  for (const k of ['collar', 'sleeve', 'colour'] as const) if (p[k] && !parts.some((x) => x.startsWith(k))) parts.push(`${k} ${String(p[k])}`);
  if (parts.length) return parts.join(', ');
  const cleaned = stripName(text, String(p.customer_name || '').replace(/\s+ji$/i, '')).replace(SPEC_FILLER, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || '';
}

export function serviceDetails(p: ReadbackPayload): string {
  const text = String(p.details || '');
  const cleaned = stripName(text, String(p.customer_name || '').replace(/\s+ji$/i, ''))
    .replace(/\d[\d,]*(?:\.\d+)?/g, ' ').replace(SERVICE_FILLER, ' ').replace(/\s+/g, ' ').trim();
  return cleaned;
}

const who = (name: string | undefined, s: ReadbackScript) => {
  const n = String(name || '').trim();
  if (!n) return '';
  return s === 'en' || /\b(ji|bhai|sahab|जी)$/i.test(n) ? n : s === 'hi-Deva' ? `${n} जी` : `${n} ji`;
};

/** The read-back for a proposal, or null when this file has no template for the language. */
/** A phone number read back in groups the owner can check by ear: "98765 43210". */
export function phoneWords(v: unknown): string {
  const d = String(v || '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `${d.slice(0, 5)} ${d.slice(5)}` : d;
}

export function readbackFor(kind: string, p: ReadbackPayload, lang?: string | null): string | null {
  const s = readbackScript(lang);
  if (!s) return null;
  // new feature writes (bill.*, worker.*) carry their own code-made read-back in both app languages
  if ((p as any).readback_en && /^(bill|worker|design)\./.test(kind)) return String(s === 'en' ? (p as any).readback_en : (p as any).readback_hi || (p as any).readback_en);
  const name = String(p.customer_name || '').trim();
  const W = who(name, s);
  const money = (n: number | undefined) => readbackMoney(n, s);
  const date = (d?: string) => readbackDate(d, s);
  const dep = String(p.dependency_name || (s === 'hi-Deva' ? 'पार्ट' : 'Part'));
  // the orders a late part touches, with the likely date after the delay (computed by code before the read-back)
  const affected = (l: 'hi' | 'en' | 'deva'): string => {
    const a = Array.isArray(p.affected_orders) ? (p.affected_orders as Array<{ name: string; due: string; likely: string }>) : [];
    if (!a.length) return '';
    const one = (o: { name: string; due: string; likely: string }) => (o.likely && o.likely !== o.due
      ? (l === 'en' ? `${o.name} may move from ${o.due} to ${o.likely}` : `${o.name}: ${o.due} se ${o.likely}`)
      : (l === 'en' ? `${o.name} stays ${o.due || 'as is'}` : `${o.name}: ${o.due || (l === 'deva' ? 'वैसा ही' : 'waisa hi')}`));
    if (l === 'deva') return ` असर (अनुमान): ${a.map((o) => one(o).replace(' se ', ' से ')).join('; ')}।`;
    return l === 'en' ? ` ${a.map(one).join('; ')}.` : ` Asar (anumaan): ${a.map(one).join('; ')}.`;
  };
  const L = {
    hi: {
      'order.new': () => `${name || 'Grahak'}. Total ${money(p.total_amount)}. Advance ${money(p.advance_paid)}. Baaki ${money(p.balance)}.${p.delivery_date ? ` Delivery ${date(p.delivery_date)}.` : p.payment_due_date ? ` Paisa dene ki tareekh ${date(p.payment_due_date)}.` : ''} Sahi hai?`,
      'order.payment': () => (p.overpayment && p.overpayment > 0
        ? `Dhyan dein: yeh baaki se ${money(p.overpayment)} zyada hai. ${name || 'Grahak'} ne kul ${money(p.amount)} diye. Phir bhi jama karoon?`
        : `${name || 'Grahak'} ne ${money(p.amount)} diye. Jama karoon?`),
      'order.date': () => `${W ? `${W} ki` : 'Order ki'} delivery ${date(p.delivery_date)} kar doon?`,
      'dep.delay': () => `${dep} ${p.delay_days ? `${p.delay_days} din late` : 'nahi aaya'}.${affected('hi')} Late mark karoon?`,
      'dep.link': () => (W ? `${W} ke order mein ${dep} jodoon?` : `${dep} jodoon?`),
      'dep.update': () => `${dep} ki nayi tareekh ${date(p.expected_date)}. Badal doon?`,
      'spec.create': () => `${W ? `${W} ke liye` : 'Spec'}: ${specDetails(p, s) || 'naya spec'} save karoon?`,
      'spec.revise': () => `${W ? `${W} ke liye` : 'Spec'} badlaav: ${specDetails(p, s) || 'naya spec'} save karoon?`,
      'service.add': () => `${W ? `${W} ki` : 'Nayi'} service: ${serviceDetails(p) || 'service entry'}${p.amount ? `, ${money(p.amount)}` : ''}. Save karoon?`,
      'dispute.propose': () => `${W ? `${W} ke` : 'Is'} vivaad ka samjhauta record karoon?`,
      'dispute.close': () => `${W ? `${W} ka` : 'Yeh'} vivaad ka case band karoon? Order ka record nahi badalta.`,
      'customer.phone': () => `${name || 'Grahak'} ka number ${phoneWords(p.phone)} save karoon?`,
      'memory.remember': () => `Yaad rakhoon: ${String(p.memory_subject || '')}, ${String(p.memory_value || '')}?`,
      'memory.forget': () => `Yeh yaad hata doon: ${String(p.memory_subject || '')}, ${String(p.memory_value || '')}?`,
      fallback: () => `${W ? `${W}: ` : ''}yeh badlaav save karoon?`,
    },
    'hi-Deva': {
      'order.new': () => `${name || 'ग्राहक'}। कुल ${money(p.total_amount)}। एडवांस ${money(p.advance_paid)}। बाकी ${money(p.balance)}।${p.delivery_date ? ` डिलीवरी ${date(p.delivery_date)}।` : p.payment_due_date ? ` पैसे देने की तारीख ${date(p.payment_due_date)}।` : ''} सही है?`,
      'order.payment': () => (p.overpayment && p.overpayment > 0
        ? `ध्यान दें: यह बाकी से ${money(p.overpayment)} ज़्यादा है। ${name || 'ग्राहक'} ने कुल ${money(p.amount)} दिए। फिर भी जमा करूँ?`
        : `${name || 'ग्राहक'} ने ${money(p.amount)} दिए। जमा करूँ?`),
      'order.date': () => `${W ? `${W} की` : 'ऑर्डर की'} डिलीवरी ${date(p.delivery_date)} कर दूँ?`,
      'dep.delay': () => `${dep} ${p.delay_days ? `${p.delay_days} दिन देर से` : 'नहीं आया'}।${affected('deva')} देर से मार्क करूँ?`,
      'dep.link': () => (W ? `${W} के ऑर्डर में ${dep} जोड़ूँ?` : `${dep} जोड़ूँ?`),
      'dep.update': () => `${dep} की नई तारीख ${date(p.expected_date)}। बदल दूँ?`,
      'spec.create': () => `${W ? `${W} के लिए` : 'स्पेक'}: ${specDetails(p, s) || 'नया स्पेक'} सेव करूँ?`,
      'spec.revise': () => `${W ? `${W} के लिए` : 'स्पेक'} बदलाव: ${specDetails(p, s) || 'नया स्पेक'} सेव करूँ?`,
      'service.add': () => `${W ? `${W} की` : 'नई'} सर्विस: ${serviceDetails(p) || 'सर्विस एंट्री'}${p.amount ? `, ${money(p.amount)}` : ''}। सेव करूँ?`,
      'dispute.propose': () => `${W ? `${W} के` : 'इस'} विवाद का समझौता रिकॉर्ड करूँ?`,
      'dispute.close': () => `${W ? `${W} का` : 'यह'} विवाद का केस बंद करूँ? ऑर्डर का रिकॉर्ड नहीं बदलता।`,
      'customer.phone': () => `${name || 'ग्राहक'} का नंबर ${phoneWords(p.phone)} सेव करूँ?`,
      'memory.remember': () => `याद रखूँ: ${String(p.memory_subject || '')}, ${String(p.memory_value || '')}?`,
      'memory.forget': () => `यह याद हटा दूँ: ${String(p.memory_subject || '')}, ${String(p.memory_value || '')}?`,
      fallback: () => `${W ? `${W}: ` : ''}यह बदलाव सेव करूँ?`,
    },
    en: {
      'order.new': () => `${name || 'Customer'}. Total ${money(p.total_amount)}. Advance ${money(p.advance_paid)}. Balance ${money(p.balance)}.${p.delivery_date ? ` Delivery ${date(p.delivery_date)}.` : p.payment_due_date ? ` Payment due ${date(p.payment_due_date)}.` : ''} Correct?`,
      'order.payment': () => (p.overpayment && p.overpayment > 0
        ? `Note: this is ${money(p.overpayment)} more than the balance. ${name || 'Customer'} paid ${money(p.amount)} in total. Record it anyway?`
        : `${name || 'Customer'} paid ${money(p.amount)}. Record it?`),
      'order.date': () => `Set ${name ? `${name}'s` : 'the'} delivery date to ${date(p.delivery_date)}?`,
      'dep.delay': () => `${dep} ${p.delay_days ? `is late by ${p.delay_days} ${p.delay_days === 1 ? 'day' : 'days'}` : 'has not arrived'}.${affected('en')} Mark it late?`,
      'dep.link': () => (name ? `Add ${dep} to ${name}'s order?` : `Add ${dep}?`),
      'dep.update': () => `New expected date for ${dep}: ${date(p.expected_date)}. Update it?`,
      'spec.create': () => `For ${name || 'this order'}: ${specDetails(p, s) || 'new spec'}. Save it?`,
      'spec.revise': () => `Change for ${name || 'this order'}: ${specDetails(p, s) || 'new spec'}. Save it?`,
      'service.add': () => `Service for ${name || 'this customer'}: ${serviceDetails(p) || 'service entry'}${p.amount ? `, ${money(p.amount)}` : ''}. Save it?`,
      'dispute.propose': () => `Record the settlement for ${name || 'this'} dispute?`,
      'dispute.close': () => `Close the dispute case for ${name || 'this order'}? The order record does not change.`,
      'customer.phone': () => `Save ${phoneWords(p.phone)} as ${name ? `${name}'s` : 'the customer\'s'} number?`,
      'memory.remember': () => `Remember this: ${String(p.memory_subject || '')}, ${String(p.memory_value || '')}?`,
      'memory.forget': () => `Forget this: ${String(p.memory_subject || '')}, ${String(p.memory_value || '')}?`,
      fallback: () => `${name ? `${name}: ` : ''}save this change?`,
    },
  } as const;
  const T = L[s] as Record<string, () => string>;
  return (T[kind] || T.fallback)().replace(/\s+/g, ' ').trim();
}
