// server/summaries.ts — the shop's common read answers, made by code from the database and cached until the next
// write (clearSummaryCache() runs from broadcastDataChange; a 30 s TTL covers writes that do not broadcast).
// Each answer carries a short code-made `say` line (names, ₹ amounts and dates from the rows, never from the model),
// the ids the UI needs, and nothing else, so the Live tool response stays small.
//   dueThisWeek   open orders with a balance, due today … today+6 (due = payment_due_date, else delivery_date);
//                 overdue = due before today (listed apart, never mixed into "this week")
//   dailyHisaab   collected today (advances + payments, from the event log), to collect, new orders, payments today
//   riskList      orders FutureSight lists (late parts), with the reason
import { db } from './db.js';
import { riskDetails, unlinkedLateParts } from './chain.js';
import { collectedInRange } from './shopQueries.js';
import { istDate } from '@zubaan/shared';

export interface DueItem { id: number; name: string; item: string; balance: number; due: string }
export interface DueSummary { total: number; count: number; items: DueItem[]; overdue: { total: number; count: number; items: DueItem[] }; all_due_total: number; open_orders: number; say: string }
export interface HisaabSummary { collected_today: number; to_collect: number; new_orders_today: number; payments_today: number; say: string }
export interface RiskItem { id: number; name: string; due: string | null; reason: string }
export interface RiskSummary { count: number; items: RiskItem[]; say: string }

const TTL_MS = 30_000;
const cache = new Map<string, { at: number; v: unknown }>();
export const summaryStats = { hits: 0, misses: 0, clears: 0 };
export function clearSummaryCache() { cache.clear(); summaryStats.clears++; }
function cached<T>(key: string, make: () => T): T {
  const c = cache.get(key);
  if (c && Date.now() - c.at < TTL_MS) { summaryStats.hits++; return c.v as T; }
  summaryStats.misses++;
  const v = make();
  cache.set(key, { at: Date.now(), v });
  return v;
}

const en = (lang: string) => String(lang || '').toLowerCase().startsWith('en');
export const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-20" → "20 Dec" (code; the same in English and Roman Hindi) */
export function shortDate(ymd: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : '';
}
function addDays(ymd: string, n: number): string { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const MAX_SPOKEN = 3;

function listLine(lang: string, items: DueItem[]): string {
  const head = items.slice(0, MAX_SPOKEN).map((o) => (en(lang) ? `${o.name} ${rupees(o.balance)} due ${shortDate(o.due)}` : `${o.name} ${rupees(o.balance)}, ${shortDate(o.due)} tak`));
  const more = items.length - MAX_SPOKEN;
  const tail = more > 0 ? (en(lang) ? `, and ${more} more` : `, aur ${more} aur`) : '';
  return head.join('; ') + tail;
}

export function dueThisWeek(ownerId: number, lang: string, now: Date = new Date()): DueSummary {
  const today = istDate(now);
  return cached(`due:${ownerId}:${en(lang) ? 'en' : 'hi'}:${today}`, () => {
    const rows = db.prepare(`
      SELECT id, customer_name AS name, COALESCE(item, '') AS item, balance, COALESCE(payment_due_date, delivery_date) AS due
      FROM commitments WHERE owner_id = ? AND status NOT IN ('delivered', 'draft') AND balance > 0
    `).all(ownerId) as Array<{ id: number; name: string; item: string; balance: number; due: string | null }>;
    const end = addDays(today, 7);
    const withDue = rows.filter((r) => r.due).map((r) => ({ ...r, due: String(r.due).slice(0, 10) })) as DueItem[];
    const week = withDue.filter((r) => r.due >= today && r.due < end).sort((a, b) => a.due.localeCompare(b.due) || a.id - b.id);
    const over = withDue.filter((r) => r.due < today).sort((a, b) => a.due.localeCompare(b.due) || a.id - b.id);
    const sum = (xs: DueItem[]) => xs.reduce((s, x) => s + Number(x.balance || 0), 0);
    const total = sum(week);
    const allDue = rows.reduce((s, x) => s + Number(x.balance || 0), 0);
    let say: string;
    if (!week.length) say = en(lang) ? 'Nothing is due this week.' : 'Is hafte kuch baaki nahi aana.';
    else if (week.length === 1) say = en(lang) ? `One order is due this week: ${listLine(lang, week)}.` : `Is hafte ek order: ${listLine(lang, week)}.`;
    else say = en(lang) ? `${week.length} orders, ${rupees(total)} in all: ${listLine(lang, week)}.` : `${week.length} order, kul ${rupees(total)}: ${listLine(lang, week)}.`;
    if (over.length) say += en(lang) ? ` Also ${over.length} overdue, ${rupees(sum(over))}.` : ` ${over.length} order ki tareekh nikal gayi, ${rupees(sum(over))}.`;
    return { total, count: week.length, items: week, overdue: { total: sum(over), count: over.length, items: over }, all_due_total: allDue, open_orders: rows.length, say };
  });
}

export function dailyHisaab(ownerId: number, lang: string, now: Date = new Date()): HisaabSummary {
  const today = istDate(now);
  return cached(`hisaab:${ownerId}:${en(lang) ? 'en' : 'hi'}:${today}`, () => {
    const collected = collectedInRange(ownerId, 'today', now);
    const toCollect = Number((db.prepare("SELECT COALESCE(SUM(balance), 0) AS s FROM commitments WHERE owner_id = ? AND status NOT IN ('draft', 'delivered')").get(ownerId) as any)?.s || 0);
    const from = new Date(new Date(`${today}T00:00:00Z`).getTime() - 330 * 60000).toISOString();
    const newOrders = Number((db.prepare("SELECT COUNT(*) AS n FROM commitments WHERE owner_id = ? AND status != 'draft' AND created_at >= ?").get(ownerId, from) as any)?.n || 0);
    const payments = Number((db.prepare("SELECT COUNT(*) AS n FROM events e JOIN commitments c ON c.id = e.commitment_id WHERE c.owner_id = ? AND e.type = 'payment' AND e.created_at >= ?").get(ownerId, from) as any)?.n || 0);
    const say = en(lang)
      ? `Today: ${rupees(collected)} collected, ${newOrders} new ${newOrders === 1 ? 'order' : 'orders'}, ${payments} ${payments === 1 ? 'payment' : 'payments'}. ${rupees(toCollect)} still to collect.`
      : `Aaj ${rupees(collected)} aaye, ${newOrders} naye order, ${payments} payment. Abhi ${rupees(toCollect)} lena baaki.`;
    return { collected_today: collected, to_collect: toCollect, new_orders_today: newOrders, payments_today: payments, say };
  });
}

export function riskList(ownerId: number, lang: string, now: Date = new Date()): RiskSummary {
  return cached(`risk:${ownerId}:${en(lang) ? 'en' : 'hi'}:${istDate(now)}`, () => {
    // ChainMind's code: a late part counts against the orders LINKED to it; likely dates are computed, never guessed
    const rows = riskDetails(ownerId, now);
    const items: RiskItem[] = rows.map((r) => ({ id: r.id, name: r.name, due: r.due, reason: en(lang) ? r.reason.en : r.reason.hi }));
    const line = items.slice(0, MAX_SPOKEN).map((x) => `${x.name}: ${x.reason}`).join(' ');
    const more = items.length > MAX_SPOKEN ? (en(lang) ? ` And ${items.length - MAX_SPOKEN} more.` : ` Aur ${items.length - MAX_SPOKEN} aur.`) : '';
    const loose = unlinkedLateParts(ownerId, now);
    const looseLine = loose.length ? (en(lang) ? ` Also late, not linked to any order: ${loose.join(', ')}.` : ` Yeh bhi late hai, kisi order se juda nahi: ${loose.join(', ')}.`) : '';
    const say = !items.length
      ? (en(lang) ? `No order looks at risk right now.${looseLine}` : `Abhi koi order risk mein nahi dikhta.${looseLine}`)
      : (en(lang) ? `${items.length} ${items.length === 1 ? 'order may' : 'orders may'} be late. ${line}${more}${looseLine}` : `${items.length} order late ho sakte hain (anumaan). ${line}${more}${looseLine}`);
    return { count: items.length, items, say };
  });
}
