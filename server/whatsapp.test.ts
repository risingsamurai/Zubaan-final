// WhatsApp by voice (Part 3): the message is a code template from DB values in the customer's language, the link is
// never localhost, the number comes from the owner's own words, and nothing is saved or sent by send_to_customer.
import { describe, it, expect, beforeAll } from 'vitest';
import { db, initDb } from './db.js';
import { prepareWhatsApp, phoneFromWords, publicBaseUrl, whatsAppMessage, lanBaseUrl, phoneBaseUrl } from './whatsapp.js';
import { executePlan } from './brain/executor.js';

const OWNER = 53;
let meena = 0; let ravi = 0;

beforeAll(() => {
  initDb();
  const now = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Joshi Tailors', ?)").run(OWNER, now);
  const cust = (name: string, phone: string | null, lang: string) => Number(db.prepare('INSERT INTO customers (owner_id, name, phone, language, created_at) VALUES (?, ?, ?, ?, ?)').run(OWNER, name, phone, lang, now).lastInsertRowid);
  const order = (cid: number, name: string, item: string, total: number, adv: number) => Number(db.prepare("INSERT INTO commitments (owner_id, customer_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, '2026-12-20', 'shared', 1, ?, ?)")
    .run(OWNER, cid, name, item, total, adv, total - adv, now, now).lastInsertRowid);
  meena = order(cust('Meena Wa', '9876543210', 'en-IN'), 'Meena Wa', 'Blouse', 1200, 400);
  ravi = order(cust('Ravi Wa', null, 'hi-IN'), 'Ravi Wa', 'Sherwani', 12000, 5000);
});

describe('message', () => {
  it('English customer: amounts and date from the row, the public link, the number in wa.me', () => {
    const d = prepareWhatsApp(OWNER, meena, { PUBLIC_BASE_URL: 'https://shop.example.org' } as any)!;
    expect(d.lang).toBe('en');
    expect(d.message).toContain('total ₹1,200, advance ₹400, balance ₹800, delivery 20 Dec');
    expect(d.message).toMatch(/https:\/\/shop\.example\.org\/c\/[0-9a-f]{32}/);
    expect(d.wa_url.startsWith('https://wa.me/919876543210?text=')).toBe(true);
    expect(d.app_url.startsWith('whatsapp://send?phone=919876543210')).toBe(true);
    expect(/\b(will|proof|guaranteed|legally binding)\b/i.test(d.message)).toBe(false);
  });
  it('Hindi customer: Devanagari message; no number on file → wa.me without a number', () => {
    const d = prepareWhatsApp(OWNER, ravi, { PUBLIC_BASE_URL: 'https://shop.example.org' } as any)!;
    expect(d.lang).toBe('hi');
    expect(d.message).toMatch(/[ऀ-ॿ]/);
    expect(d.message).toContain('कुल ₹12,000');
    expect(d.phone).toBeNull();
    expect(d.wa_url.startsWith('https://wa.me/?text=')).toBe(true);
  });
  it('never a localhost link: no public address → message without the link, flagged', () => {
    expect(publicBaseUrl({ PUBLIC_BASE_URL: 'http://localhost:4000' } as any)).toBeNull();
    const d = prepareWhatsApp(OWNER, meena, { PUBLIC_BASE_URL: 'http://127.0.0.1:4000', ZUBAAN_LAN_LINKS: '0' } as any)!;
    expect(d.link).toBeNull();
    expect(d.link_problem).toBe('no_public_address');
    expect(d.message).not.toMatch(/localhost|127\.0\.0\.1|\/c\//);
    expect(whatsAppMessage('en', { name: 'A', item: '', total: 1, advance: 0, balance: 1, delivery: null, shop: 'S' }, null)).not.toMatch(/http/);
  });
  it('no share address: the laptop Wi-Fi IP (a private address, never localhost) when there is one', () => {
    const lan = lanBaseUrl({ PORT: '4567' } as any);
    if (lan) expect(lan).toMatch(/^http:\/\/(192\.168|10|172\.(1[6-9]|2\d|3[01]))\.[\d.]+:4567$/);
    expect(phoneBaseUrl({ PUBLIC_BASE_URL: 'https://x.trycloudflare.com' } as any)).toBe('https://x.trycloudflare.com');
    expect(phoneBaseUrl({ ZUBAAN_LAN_LINKS: '0' } as any)).toBeNull();
  });
});

describe('phone number from the owner\'s words', () => {
  it('reads ten digits (spaces, +91, Devanagari digits); else null', () => {
    expect(phoneFromWords('Ravi ka number 98765 43210 hai')).toBe('9876543210');
    expect(phoneFromWords('+91 98765-43210')).toBe('9876543210');
    expect(phoneFromWords('९८७६५४३२१०')).toBe('9876543210');
    expect(phoneFromWords('number pata nahi')).toBeNull();
    expect(phoneFromWords('12345')).toBeNull();
  });
});

describe('executor', () => {
  const plan = (tool: string, args: Record<string, unknown>) => ({ language: 'en', steps: [{ tool, args, confidence: 1 }], needs_clarification: null, reply_hint: '' }) as any;
  it('send_to_customer: an offer with a preview, no proposal, nothing saved', () => {
    const before = (db.prepare('SELECT COUNT(*) n FROM proposals').get() as any).n;
    const r = executePlan(plan('send_to_customer', { customer_name: 'Meena Wa' }), 'send it to Meena on WhatsApp', OWNER, { language: 'en' });
    const res = r.results[0];
    expect(res.result_data.client_action).toBe('wa_offer');
    expect(res.spoken_reply).toBe('Shall I open WhatsApp with this message for Meena Wa?');
    expect(r.proposals_created).toBe(0);
    expect((db.prepare('SELECT COUNT(*) n FROM proposals').get() as any).n).toBe(before);
  });
  it('no number on file: she asks for it (or yes to choose inside WhatsApp)', () => {
    const r = executePlan(plan('send_to_customer', { customer_name: 'Ravi Wa' }), 'Ravi ko whatsapp', OWNER, { language: 'en' });
    expect(r.results[0].spoken_reply).toMatch(/don't have Ravi Wa's number/);
  });
  it('customer_save_phone: digits from the words, read back, only proposed', () => {
    const r = executePlan(plan('customer_save_phone', { customer_name: 'Ravi Wa', phone: '9000000000' }), 'Ravi ka number 98765 11111', OWNER, { language: 'en' });
    expect(r.proposals_created).toBe(1);
    expect(r.results[0].proposal.payload.phone).toBe('9876511111');
    expect(r.results[0].spoken_reply).toBe("Save 98765 11111 as Ravi Wa's number?");
    const none = executePlan(plan('customer_save_phone', { customer_name: 'Ravi Wa', phone: '9000000000' }), 'number yaad nahi', OWNER, { language: 'en' });
    expect(none.proposals_created).toBe(0);
    expect(none.results[0].error).toBe('PHONE_NOT_HEARD');
  });
});
