// server/whatsapp.ts — WhatsApp by voice: the message is a CODE template (DB values, customer's language) plus the
// order's customer link. Nothing is sent here: the app opens WhatsApp only after the owner's yes, and the owner presses
// send inside WhatsApp. Links never use localhost: with no public address the message goes without the link and says so.
import crypto from 'node:crypto';
import os from 'node:os';
import { db, getOwnerSetting } from './db.js';
import { normalisePhone, customerLine, numericDate, isInterpLang } from '@zubaan/shared';

export interface WhatsAppDraft {
  commitment_id: number;
  customer_name: string;
  /** customer's language for the message: hi (Devanagari), en, or another INTERP_LANGS code (CUSTOMER_LINES templates) */
  lang: string;
  message: string;
  /** the customer link added to the message, or null when this server has no public address */
  link: string | null;
  link_problem: 'no_public_address' | null;
  /** 10-digit number on file, or null */
  phone: string | null;
  /** https://wa.me/… (number when on file, else WhatsApp asks whom to send to) */
  wa_url: string;
  /** whatsapp://send?… for the desktop / phone app */
  app_url: string;
}

const isLocal = (u: string) => /^(https?:\/\/)?(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:|\/|$)/i.test(u.trim());

/** The public base address for customer links (PUBLIC_BASE_URL), or null if unset or local. */
export function publicBaseUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const b = String(env.PUBLIC_BASE_URL || '').trim().replace(/\/$/, '');
  return b && !isLocal(b) ? b : null;
}

/** The laptop's Wi-Fi / hotspot address (a private IPv4), for links a phone on the same network can open. */
export function lanBaseUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.ZUBAAN_LAN_LINKS === '0') return null; // links only through the share address
  const port = Number(env.PORT) || 4000;
  const all = Object.values(os.networkInterfaces()).flat().filter((a): a is os.NetworkInterfaceInfo => Boolean(a && a.family === 'IPv4' && !a.internal));
  const priv = all.filter((a) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address));
  const pick = priv.find((a) => a.address.startsWith('192.168.')) || priv[0];
  return pick ? `http://${pick.address}:${port}` : null;
}

/** The address customer links use, best first: the npm run share tunnel / PUBLIC_BASE_URL, else the laptop's Wi-Fi IP. */
export function phoneBaseUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  return publicBaseUrl(env) || lanBaseUrl(env);
}

const rs = (n: unknown) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
function day(iso: unknown, lang: 'hi' | 'en'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return '';
  return `${Number(m[3])} ${(lang === 'en' ? MONTHS_EN : MONTHS_HI)[Number(m[2]) - 1]}`;
}

/** The message text, from DB values only (no model). Languages other than hi/en: CUSTOMER_LINES templates (unreviewed). */
export function whatsAppMessage(lang: string, o: { name: string; item: string; total: number; advance: number; balance: number; delivery: string | null; shop: string }, link: string | null): string {
  if (lang !== 'hi' && lang !== 'en' && isInterpLang(lang)) {
    const L = (k: Parameters<typeof customerLine>[1], v: Record<string, string> = {}) => customerLine(lang, k, v);
    const d = numericDate(o.delivery);
    return [
      L('greet', { name: o.name, shop: o.shop }),
      `${L('order')}${o.item ? ` (${o.item})` : ''}: ${L('total')} ${rs(o.total)}, ${L('advance')} ${rs(o.advance)}, ${L('balance')} ${rs(o.balance)}${d ? `, ${L('delivery')} ${d}` : ''}.`,
      link ? L('link', { link }) : L('noLink'),
    ].join(' ');
  }
  const d = day(o.delivery, lang === 'en' ? 'en' : 'hi');
  if (lang === 'en') {
    return [
      `Namaste ${o.name}, this is ${o.shop}.`,
      `Your order${o.item ? ` (${o.item})` : ''}: total ${rs(o.total)}, advance ${rs(o.advance)}, balance ${rs(o.balance)}${d ? `, delivery ${d}` : ''}.`,
      link ? `Please check it and reply by voice here: ${link}` : 'Please reply here if anything is different.',
    ].join(' ');
  }
  return [
    `नमस्ते ${o.name} जी, ${o.shop} से।`,
    `आपका ऑर्डर${o.item ? ` (${o.item})` : ''}: कुल ${rs(o.total)}, एडवांस ${rs(o.advance)}, बाकी ${rs(o.balance)}${d ? `, डिलीवरी ${d}` : ''}।`,
    link ? `कृपया देखें और यहाँ बोलकर जवाब दें: ${link}` : 'कुछ अलग हो तो यहीं जवाब दें।',
  ].join(' ');
}

/** Prepare the WhatsApp message for one order (creates the order's customer link token if it has none). */
export function prepareWhatsApp(ownerId: number, commitmentId: number, env: NodeJS.ProcessEnv = process.env): WhatsAppDraft | null {
  const c = db.prepare('SELECT id, customer_id, customer_name, item, total_amount, advance_paid, balance, delivery_date FROM commitments WHERE id = ? AND owner_id = ?')
    .get(commitmentId, ownerId) as any;
  if (!c) return null;
  const cust = c.customer_id
    ? db.prepare('SELECT phone, language, preferred_lang FROM customers WHERE id = ?').get(c.customer_id) as any
    : db.prepare('SELECT phone, language, preferred_lang FROM customers WHERE owner_id = ? AND name = ? ORDER BY id DESC LIMIT 1').get(ownerId, c.customer_name) as any;
  // the customer's language; none set: the app language (English by default)
  const pref = String(cust?.preferred_lang || cust?.language || getOwnerSetting('app_language', ownerId) || 'en-IN');
  // a customer language set by the interpreter (preferred_lang ta, te, ...) gets the CUSTOMER_LINES message; hi/en as before
  const code = pref.toLowerCase().split(/[-_]/)[0];
  const lang: string = pref.toLowerCase().startsWith('en') ? 'en' : (isInterpLang(code) && code !== 'hi' ? code : 'hi');
  const phone = normalisePhone(String(cust?.phone || '')) || null;
  const base = phoneBaseUrl(env);
  let link: string | null = null;
  if (base) {
    let row = db.prepare("SELECT token FROM guest_tokens WHERE scope_type = 'commitment' AND scope_id = ? ORDER BY id DESC LIMIT 1").get(c.id) as { token: string } | undefined;
    if (!row) {
      const token = crypto.randomBytes(16).toString('hex');
      db.prepare("INSERT INTO guest_tokens (token, scope_type, scope_id, created_at) VALUES (?, 'commitment', ?, ?)").run(token, c.id, new Date().toISOString());
      row = { token };
    }
    link = `${base}/c/${row.token}`;
  }
  const latin = lang !== 'hi'; // Hindi keeps its Devanagari fallbacks; every other language uses the English ones
  const shop = (db.prepare('SELECT name FROM owners WHERE id = ?').get(ownerId) as { name?: string } | undefined)?.name || (latin ? 'the shop' : 'दुकान');
  const name = String(c.customer_name || '').replace(/\s+ji$/i, '').trim() || (latin ? 'ji' : 'ग्राहक');
  const message = whatsAppMessage(lang, { name, item: /^samaan$/i.test(String(c.item || '').trim()) ? '' : String(c.item || '') /* the default item name is not shown to the customer */, total: Number(c.total_amount || 0), advance: Number(c.advance_paid || 0), balance: Number(c.balance || 0), delivery: c.delivery_date || null, shop }, link);
  const digits = phone ? `91${phone.replace(/\D/g, '').slice(-10)}` : '';
  const text = encodeURIComponent(message);
  return {
    commitment_id: c.id,
    customer_name: String(c.customer_name || ''),
    lang,
    message,
    link,
    link_problem: link ? null : 'no_public_address',
    phone,
    wa_url: digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`,
    app_url: digits ? `whatsapp://send?phone=${digits}&text=${text}` : `whatsapp://send?text=${text}`,
  };
}

/** Ten digits heard in the owner's own words (code reads them; the model's copy is never used). */
export function phoneFromWords(text: string): string | null {
  const digits = String(text || '').replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d))).replace(/\D/g, '');
  const m = /(?:91)?([6-9]\d{9})$/.exec(digits) || /([6-9]\d{9})/.exec(digits);
  return m ? m[1] : null;
}
