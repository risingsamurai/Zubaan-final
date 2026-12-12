// shared/records.ts — Records (the shop's main database view). Pure helpers: order states, date ranges, money
// formatting, search matching and the spoken answers. Every number comes from code over the stored records.
import { transliterateDevanagari } from './resolver.js';

export type OrderState = 'pending' | 'due_soon' | 'overdue' | 'completed' | 'cancelled' | 'disputed';
export const ORDER_STATES: OrderState[] = ['pending', 'due_soon', 'overdue', 'completed', 'cancelled', 'disputed'];
export type RecordsTab = 'orders' | 'payments' | 'customers' | 'suppliers' | 'workers' | 'activity';
export const RECORDS_TABS: RecordsTab[] = ['orders', 'payments', 'customers', 'suppliers', 'workers', 'activity'];
export type RecordsPeriod = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom';
export const RECORDS_PAGE_SIZE = 25;

const DONE = new Set(['delivered', 'completed', 'done', 'closed']);
/** An order's state by code: cancelled / disputed / completed from its status; otherwise by its due date vs today. */
export function orderState(o: { status: string | null; delivery_date: string | null; payment_due_date?: string | null; balance: number }, today: string): OrderState {
  const s = String(o.status || '').toLowerCase();
  if (s === 'cancelled') return 'cancelled';
  if (s === 'disputed') return 'disputed';
  const due = dueOf(o);
  const owes = Number(o.balance) > 0;
  // overdue = money still owed after its date; completed = marked done, or fully paid and its date has passed
  if (due && due < today && owes) return 'overdue';
  if (DONE.has(s) || (due && due < today)) return 'completed';
  if (due && daysBetween(today, due) <= 2) return 'due_soon';
  return 'pending';
}
export const dueOf = (o: { delivery_date: string | null; payment_due_date?: string | null; status?: string | null }) => {
  const done = DONE.has(String(o.status || '').toLowerCase());
  const d = done ? (o.payment_due_date || o.delivery_date) : (o.delivery_date || o.payment_due_date);
  return d ? String(d).slice(0, 10) : null;
};
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / 86400000);
}
export const istToday = (now = Date.now()) => new Date(now + 330 * 60000).toISOString().slice(0, 10);

/** from/to (inclusive, YYYY-MM-DD, IST) for a period chip */
export function periodRange(p: RecordsPeriod | string, now = Date.now(), custom?: { from?: string | null; to?: string | null }): { from: string; to: string } {
  const t = istToday(now);
  const d = new Date(`${t}T00:00:00Z`);
  if (p === 'today') return { from: t, to: t };
  if (p === 'week') { const dow = (d.getUTCDay() + 6) % 7; return { from: new Date(d.getTime() - dow * 86400000).toISOString().slice(0, 10), to: t }; }
  if (p === 'month') return { from: `${t.slice(0, 7)}-01`, to: t };
  if (p === 'year') return { from: `${t.slice(0, 4)}-01-01`, to: t };
  if (p === 'custom' && custom?.from) return { from: custom.from.slice(0, 10), to: (custom.to || t).slice(0, 10) };
  return { from: '0000-01-01', to: '9999-12-31' };
}
export const inRange = (iso: string | null | undefined, r: { from: string; to: string }) => {
  if (!iso) return false;
  const d = istDay(iso);
  return d >= r.from && d <= r.to;
};
/** A stored time (UTC ISO or a plain date) as its IST day */
export function istDay(iso: string): string {
  const s = String(iso);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t + 330 * 60000).toISOString().slice(0, 10) : s.slice(0, 10);
}

/** ₹ with Indian grouping (code) */
export function recMoney(n: number | null | undefined): string {
  const v = Number(n || 0);
  return `${v < 0 ? '-' : ''}₹${Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(Math.abs(v)) ? 0 : 2, maximumFractionDigits: 2 })}`;
}
/** paise-safe sum */
export const sumMoney = (xs: number[]) => Math.round(xs.reduce((s, x) => s + Math.round(Number(x || 0) * 100), 0)) / 100;

/** Search in Roman or Devanagari: both sides are transliterated and compared in lower case. */
export function searchKey(s: string | null | undefined): string {
  return transliterateDevanagari(String(s || '')).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
const skel = (s: string) => s.replace(/[aeiouy ]+/g, '').replace(/(.)\1+/g, '$1');
export function matchesQuery(q: string, fields: Array<string | number | null | undefined>): boolean {
  const k = searchKey(q);
  if (!k) return true;
  const raw = String(q).trim().toLowerCase();
  const deva = /[\u0900-\u097f]/.test(q);
  return fields.some((f) => {
    const s = String(f ?? '');
    if (!s) return false;
    if (s.toLowerCase().includes(raw)) return true;
    const fk = searchKey(s);
    if (fk.includes(k) || (k.replace(/ /g, '').length >= 3 && fk.replace(/ /g, '').includes(k.replace(/ /g, '')))) return true;
    // Devanagari drops the written 'a' when transliterated (रवि → rvi): compare the consonant skeletons
    return deva && skel(fk).includes(skel(k)) && skel(k).length >= 2;
  });
}

export const STATE_LABEL: Record<OrderState, { en: string; hi: string }> = {
  pending: { en: 'Pending', hi: 'Baaki' }, due_soon: { en: 'Due soon', hi: 'Jaldi dena' }, overdue: { en: 'Overdue', hi: 'Der ho gayi' },
  completed: { en: 'Completed', hi: 'Poora hua' }, cancelled: { en: 'Cancelled', hi: 'Radd' }, disputed: { en: 'Disputed', hi: 'Vivaad' },
};

export type RecordsQuestion = 'earned' | 'to_collect' | 'overdue' | 'spent' | 'net' | 'pending_orders' | 'top_debtor' | 'orders';
export interface RecordsSummaryLite {
  earned: number; to_collect: number; overdue: number; overdue_count: number; spent: { total: number }; net: number;
  orders: { total: number; by_state: Record<string, number> }; top_debtor: { name: string; balance: number } | null;
}
const PERIOD_WORD: Record<string, { en: string; hi: string }> = {
  today: { en: 'today', hi: 'aaj' }, week: { en: 'this week', hi: 'is hafte' }, month: { en: 'this month', hi: 'is mahine' },
  year: { en: 'this year', hi: 'is saal' }, all: { en: 'in all', hi: 'ab tak' }, custom: { en: 'in this period', hi: 'is samay mein' },
};
/** The code-made spoken answer for a Records question. */
export function recordsAnswer(q: RecordsQuestion, s: RecordsSummaryLite, period: string, lang: string | null | undefined): string {
  const en = String(lang || '').startsWith('en');
  const pw = (PERIOD_WORD[period] || PERIOD_WORD.all)[en ? 'en' : 'hi'];
  const m = recMoney;
  switch (q) {
    case 'earned': return en ? `You received ${m(s.earned)} ${pw}.` : `${pw[0].toUpperCase()}${pw.slice(1)} ${m(s.earned)} aaye.`;
    case 'to_collect': return en ? `${m(s.to_collect)} is still to collect.` : `${m(s.to_collect)} abhi lena baaki hai.`;
    case 'overdue': return en ? `${m(s.overdue)} is overdue on ${s.overdue_count} ${s.overdue_count === 1 ? 'order' : 'orders'}.` : `${s.overdue_count} order par ${m(s.overdue)} ki der ho gayi hai.`;
    case 'spent': return en ? `You spent ${m(s.spent.total)} ${pw}.` : `${pw[0].toUpperCase()}${pw.slice(1)} ${m(s.spent.total)} kharch hue.`;
    case 'net': return en ? `Net ${pw}: ${m(s.net)} (received ${m(s.earned)} minus spent ${m(s.spent.total)}).` : `${pw[0].toUpperCase()}${pw.slice(1)} bacha: ${m(s.net)} (aaye ${m(s.earned)} minus kharch ${m(s.spent.total)}).`;
    case 'pending_orders': {
      const n = (s.orders.by_state.pending || 0) + (s.orders.by_state.due_soon || 0) + (s.orders.by_state.overdue || 0);
      return en ? `${n} ${n === 1 ? 'order is' : 'orders are'} pending.` : `${n} order baaki hain.`;
    }
    case 'orders': return en ? `${s.orders.total} orders ${pw}.` : `${pw[0].toUpperCase()}${pw.slice(1)} ${s.orders.total} order.`;
    case 'top_debtor': return s.top_debtor
      ? (en ? `${s.top_debtor.name} owes the most: ${m(s.top_debtor.balance)}.` : `Sabse zyada ${s.top_debtor.name} ka baaki hai: ${m(s.top_debtor.balance)}.`)
      : (en ? 'Nobody owes anything.' : 'Kisi ka kuch baaki nahi.');
  }
}

/** CSV with quoted cells (Excel-safe: formulas are prefixed) */
export function toCsv(head: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\n');
}
