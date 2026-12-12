// server/saakh.ts — Saakh report: every number computed by code from the event log and the same
// tables Daily Hisaab and Promise Ledger read. Takes a database handle so the chain check can be
// run on a copy (tests tamper with a COPY, never the real database).
import type Database from 'better-sqlite3';
import { verifyChain, type StoredEvent } from './hashchain.js';
import { saakhMonthKeys, istMonthStartUtc, istMonthOf, istDate, nameCore, SAAKH_DEFAULT_MONTHS, SAAKH_MAX_MONTHS } from '@zubaan/shared';

export interface SaakhChain { entries: number; orders: number; ok: boolean; breaks: Array<{ commitment_id: number; version: number | null }> }
export interface SaakhReport {
  months: number;
  from: string; // IST date
  to: string;   // IST date
  generated_at: string;
  demo: boolean;
  monthly: Array<{ month: string; income: number }>;
  income_total: number;
  orders: number;
  customers: number;
  repeat_customers: number;
  repeat_pct: number | null;
  on_time: { due: number; paid_on_time: number; pct: number | null };
  avg_order_value: number | null;
  outstanding: number;
  months_active: number;
  haan_confirmed: number;
  customer_voice_confirmed: number;
  chain: SaakhChain;
  hisaab_all: number;      // Daily Hisaab "collected" (all time)
  events_income_all: number; // the same money summed from the event log (all time)
}

/** Money in an event: advance on 'created' (older seed rows used the key "advance"), amount on 'payment'. */
export function eventMoney(type: string, payloadJson: string): number {
  try {
    const p = JSON.parse(payloadJson);
    if (type === 'created') return Number(p.advance_paid ?? p.advance ?? 0) || 0;
    if (type === 'payment') return Number(p.amount ?? 0) || 0;
  } catch { /* unreadable payload: 0 */ }
  return 0;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

export function clampMonths(m: unknown): number {
  const n = Math.round(Number(m));
  if (!Number.isFinite(n) || n < 1) return SAAKH_DEFAULT_MONTHS;
  return Math.min(n, SAAKH_MAX_MONTHS);
}

/** Re-check every order's hash chain with the existing verifyChain (nothing is changed). */
export function chainCheck(dbh: Database.Database, ownerId: number): SaakhChain {
  const comms = dbh.prepare("SELECT id FROM commitments WHERE owner_id = ? AND status != 'draft' ORDER BY id").all(ownerId) as Array<{ id: number }>;
  const evStmt = dbh.prepare('SELECT * FROM events WHERE commitment_id = ? ORDER BY version ASC');
  const recStmt = dbh.prepare('SELECT id, sha256 FROM recordings WHERE commitment_id = ?');
  let entries = 0;
  const breaks: SaakhChain['breaks'] = [];
  for (const c of comms) {
    const events = evStmt.all(c.id) as StoredEvent[];
    entries += events.length;
    const shaMap: Record<number, string> = {};
    for (const r of recStmt.all(c.id) as Array<{ id: number; sha256: string }>) shaMap[r.id] = r.sha256;
    const v = verifyChain(events, shaMap);
    if (!v.valid) breaks.push({ commitment_id: c.id, version: v.brokenAtVersion ?? null });
  }
  return { entries, orders: comms.length, ok: breaks.length === 0, breaks };
}

export function computeSaakh(dbh: Database.Database, ownerId: number, monthsIn: unknown, now: Date = new Date(), demo = false): SaakhReport {
  const months = clampMonths(monthsIn);
  const keys = saakhMonthKeys(months, now);
  const fromUtc = istMonthStartUtc(keys[0]);
  const toUtc = now.toISOString();

  // Income by IST month, from the hash-chained events
  const evs = dbh.prepare(`
    SELECT e.type, e.payload_json, e.created_at FROM events e JOIN commitments c ON c.id = e.commitment_id
    WHERE c.owner_id = ? AND c.status != 'draft' AND e.created_at >= ? AND e.created_at <= ?
  `).all(ownerId, fromUtc, toUtc) as Array<{ type: string; payload_json: string; created_at: string }>;
  const byMonth = new Map(keys.map((k) => [k, 0]));
  const activeMonths = new Set<string>();
  for (const e of evs) {
    const k = istMonthOf(e.created_at);
    if (!byMonth.has(k)) continue;
    activeMonths.add(k);
    byMonth.set(k, (byMonth.get(k) || 0) + eventMoney(e.type, e.payload_json));
  }
  const monthly = keys.map((k) => ({ month: k, income: byMonth.get(k) || 0 }));
  const income_total = monthly.reduce((s, m) => s + m.income, 0);

  // Orders and customers created in the period
  const orders = dbh.prepare(`
    SELECT id, customer_id, customer_name, total_amount, balance, payment_due_date, created_at FROM commitments
    WHERE owner_id = ? AND status != 'draft' AND created_at >= ? AND created_at <= ?
  `).all(ownerId, fromUtc, toUtc) as Array<{ id: number; customer_id: number | null; customer_name: string; total_amount: number; balance: number; payment_due_date: string | null; created_at: string }>;
  const perCustomer = new Map<string, number>();
  for (const o of orders) {
    const key = o.customer_id != null ? `id:${o.customer_id}` : `name:${nameCore(o.customer_name || '')}`;
    perCustomer.set(key, (perCustomer.get(key) || 0) + 1);
  }
  const customers = perCustomer.size;
  const repeat_customers = [...perCustomer.values()].filter((n) => n >= 2).length;
  const avg_order_value = orders.length ? Math.round(orders.reduce((s, o) => s + (o.total_amount || 0), 0) / orders.length) : null;

  // On-time payment: orders whose due date has passed (IST), fully paid by that date
  const today = istDate(now);
  const payStmt = dbh.prepare("SELECT type, payload_json, created_at FROM events WHERE commitment_id = ? AND type IN ('created', 'payment') ORDER BY version ASC");
  let due = 0;
  let paidOnTime = 0;
  for (const o of orders) {
    if (!o.payment_due_date || o.payment_due_date >= today) continue;
    due += 1;
    let paidAt: string | null = null;
    for (const e of payStmt.all(o.id) as Array<{ type: string; payload_json: string; created_at: string }>) {
      try {
        const p = JSON.parse(e.payload_json);
        const bal = e.type === 'created' ? Number(p.balance) : Number(p.new_balance);
        if (Number.isFinite(bal) && bal <= 0) { paidAt = e.created_at; break; }
      } catch { /* skip */ }
    }
    if (paidAt && istDate(new Date(paidAt)) <= o.payment_due_date) paidOnTime += 1;
  }

  // Outstanding: the same sum Daily Hisaab shows
  const outstanding = (dbh.prepare("SELECT COALESCE(SUM(balance), 0) s FROM commitments WHERE owner_id = ? AND status != 'draft'").get(ownerId) as { s: number }).s;
  const hisaab_all = (dbh.prepare("SELECT COALESCE(SUM(advance_paid), 0) s FROM commitments WHERE owner_id = ? AND status != 'draft'").get(ownerId) as { s: number }).s;
  const allEvs = dbh.prepare(`
    SELECT e.type, e.payload_json FROM events e JOIN commitments c ON c.id = e.commitment_id
    WHERE c.owner_id = ? AND c.status != 'draft' AND e.type IN ('created', 'payment')
  `).all(ownerId) as Array<{ type: string; payload_json: string }>;
  const events_income_all = allEvs.reduce((s, e) => s + eventMoney(e.type, e.payload_json), 0);

  const haan_confirmed = (dbh.prepare("SELECT COUNT(*) n FROM proposals WHERE owner_id = ? AND status = 'confirmed' AND COALESCE(resolved_at, created_at) >= ? AND COALESCE(resolved_at, created_at) <= ?").get(ownerId, fromUtc, toUtc) as { n: number }).n;
  const customer_voice_confirmed = (dbh.prepare(`
    SELECT COUNT(DISTINCT e.commitment_id) n FROM events e JOIN commitments c ON c.id = e.commitment_id
    WHERE c.owner_id = ? AND e.type = 'acknowledged' AND e.actor = 'customer' AND e.audio_id IS NOT NULL AND e.created_at >= ? AND e.created_at <= ?
  `).get(ownerId, fromUtc, toUtc) as { n: number }).n;

  return {
    months, from: istDate(new Date(fromUtc)), to: today, generated_at: now.toISOString(), demo,
    monthly, income_total, orders: orders.length, customers, repeat_customers, repeat_pct: pct(repeat_customers, customers),
    on_time: { due, paid_on_time: paidOnTime, pct: pct(paidOnTime, due) },
    avg_order_value, outstanding, months_active: activeMonths.size,
    haan_confirmed, customer_voice_confirmed,
    chain: chainCheck(dbh, ownerId),
    hisaab_all, events_income_all,
  };
}

/** What a share link may contain: aggregates only. Order ids in chain breaks are dropped too. */
export function shareSnapshot(r: SaakhReport): Omit<SaakhReport, 'chain'> & { chain: { entries: number; orders: number; ok: boolean; breaks: number } } {
  return {
    months: r.months, from: r.from, to: r.to, generated_at: r.generated_at, demo: r.demo,
    monthly: r.monthly.map((m) => ({ month: m.month, income: m.income })),
    income_total: r.income_total, orders: r.orders, customers: r.customers, repeat_customers: r.repeat_customers, repeat_pct: r.repeat_pct,
    on_time: { ...r.on_time }, avg_order_value: r.avg_order_value, outstanding: r.outstanding, months_active: r.months_active,
    haan_confirmed: r.haan_confirmed, customer_voice_confirmed: r.customer_voice_confirmed,
    chain: { entries: r.chain.entries, orders: r.chain.orders, ok: r.chain.ok, breaks: r.chain.breaks.length },
    hisaab_all: r.hisaab_all, events_income_all: r.events_income_all,
  };
}
