// server/records.ts — Records: ONE read-only view of the whole shop. Nothing here writes: every query is a SELECT,
// and the chain check re-uses saakh.chainCheck (the existing verifyChain; hashing code untouched).
// Every total is computed by code from the stored rows (paise-safe sums).
import {
  orderState, periodRange, inRange, istDay, istToday, sumMoney, matchesQuery, dueOf, toCsv, recMoney, STATE_LABEL, RECORDS_PAGE_SIZE,
  type OrderState, type RecordsTab, type RecordsPeriod,
} from '@zubaan/shared';
import { db } from './db.js';
import { chainCheck } from './saakh.js';

const hasTable = (t: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
const all = <T = any>(sql: string, ...a: unknown[]) => db.prepare(sql).all(...a) as T[];

export interface Range { from: string; to: string; period: string }
export function rangeOf(q: { period?: unknown; from?: unknown; to?: unknown }, now = Date.now()): Range {
  const period = String(q.period || (q.from ? 'custom' : 'all')) as RecordsPeriod;
  return { ...periodRange(period, now, { from: q.from ? String(q.from) : null, to: q.to ? String(q.to) : null }), period };
}

interface OrderRow { id: number; customer_id: number | null; customer_name: string; item: string | null; quantity: number | null; total_amount: number; advance_paid: number; balance: number; delivery_date: string | null; payment_due_date: string | null; status: string | null; created_at: string; phone: string | null }
function orders(owner: number): Array<OrderRow & { state: OrderState; due: string | null }> {
  const today = istToday();
  return all<OrderRow>(`SELECT c.id, c.customer_id, c.customer_name, c.item, c.quantity, c.total_amount, COALESCE(c.advance_paid,0) advance_paid, c.balance,
      c.delivery_date, c.payment_due_date, c.status, c.created_at, cu.phone
    FROM commitments c LEFT JOIN customers cu ON cu.id = c.customer_id
    WHERE c.owner_id = ? AND COALESCE(c.status,'') != 'draft' ORDER BY c.id DESC`, owner)
    .map((o) => ({ ...o, state: orderState(o, today), due: dueOf(o) }));
}
/** Money received: payment events (hash-chained) + the advance taken when the order was made. */
function payments(owner: number) {
  const ev = all<{ id: number; commitment_id: number; created_at: string; payload_json: string; customer_name: string; item: string | null }>(
    `SELECT e.id, e.commitment_id, e.created_at, e.payload_json, c.customer_name, c.item FROM events e JOIN commitments c ON c.id = e.commitment_id
     WHERE c.owner_id = ? AND e.type = 'payment' ORDER BY e.created_at DESC`, owner);
  const rows = ev.map((e) => { let a = 0; try { a = Number(JSON.parse(e.payload_json).amount) || 0; } catch { /* */ } return { id: `p${e.id}`, kind: 'payment' as const, date: e.created_at, amount: a, customer_name: e.customer_name, item: e.item, commitment_id: e.commitment_id }; });
  const paidAfter = new Map<number, number>();
  for (const r of rows) paidAfter.set(r.commitment_id, sumMoney([paidAfter.get(r.commitment_id) || 0, r.amount]));
  for (const o of orders(owner)) {
    const adv = sumMoney([o.advance_paid, -(paidAfter.get(o.id) || 0)]);
    if (adv > 0) rows.push({ id: `a${o.id}`, kind: 'advance' as any, date: o.created_at, amount: adv, customer_name: o.customer_name, item: o.item, commitment_id: o.id });
  }
  return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
function spentRows(owner: number) {
  const rows: Array<{ id: string; kind: 'bill' | 'worker_payment' | 'worker_advance' | 'expense'; date: string; amount: number; who: string; note: string | null }> = [];
  if (hasTable('bills')) for (const b of all<any>('SELECT id, supplier, bill_number, bill_date, created_at, total FROM bills WHERE owner_id = ?', owner)) rows.push({ id: `b${b.id}`, kind: 'bill', date: b.bill_date || b.created_at, amount: Number(b.total || 0), who: b.supplier, note: b.bill_number });
  if (hasTable('worker_payments')) for (const p of all<any>('SELECT p.id, p.date, p.amount, w.name FROM worker_payments p JOIN workers w ON w.id = p.worker_id WHERE p.owner_id = ?', owner)) rows.push({ id: `wp${p.id}`, kind: 'worker_payment', date: p.date, amount: p.amount, who: p.name, note: null });
  if (hasTable('worker_advances')) for (const p of all<any>('SELECT a.id, a.date, a.amount, w.name FROM worker_advances a JOIN workers w ON w.id = a.worker_id WHERE a.owner_id = ?', owner)) rows.push({ id: `wa${p.id}`, kind: 'worker_advance', date: p.date, amount: p.amount, who: p.name, note: null });
  if (hasTable('cash_entries')) for (const c of all<any>("SELECT id, day, amount, note FROM cash_entries WHERE owner_id = ? AND kind = 'expense'", owner)) rows.push({ id: `e${c.id}`, kind: 'expense', date: c.day, amount: c.amount, who: '', note: c.note });
  return rows;
}

export function recordsSummary(owner: number, q: { period?: unknown; from?: unknown; to?: unknown }, now = Date.now()) {
  const r = rangeOf(q, now);
  const os = orders(owner);
  const pays = payments(owner).filter((p) => inRange(p.date, r));
  const open = os.filter((o) => o.state !== 'cancelled' && Number(o.balance) > 0);
  const overdue = open.filter((o) => o.state === 'overdue');
  const sp = spentRows(owner).filter((x) => inRange(x.date, r));
  const part = (k: string) => sumMoney(sp.filter((x) => x.kind === k).map((x) => x.amount));
  const spent = {
    bills: hasTable('bills') ? part('bill') : null,
    workers: hasTable('worker_payments') ? sumMoney([part('worker_payment'), part('worker_advance')]) : null,
    expenses: hasTable('cash_entries') ? part('expense') : null,
    supplier_payments: null as number | null, // no supplier-payment table yet: "not tracked yet"
    total: sumMoney(sp.map((x) => x.amount)),
  };
  const ranged = os.filter((o) => inRange(o.created_at, r));
  const by_state: Record<string, number> = {};
  for (const o of ranged) by_state[o.state] = (by_state[o.state] || 0) + 1;
  const debt = new Map<string, number>();
  for (const o of open) debt.set(o.customer_name, sumMoney([debt.get(o.customer_name) || 0, o.balance]));
  const top = [...debt.entries()].sort((a, b) => b[1] - a[1])[0];
  // earned vs spent by month (the months inside the range, at most the last 12 that have data)
  const months = new Map<string, { earned: number; spent: number }>();
  for (const p of pays) { const k = istDay(p.date).slice(0, 7); const m = months.get(k) || { earned: 0, spent: 0 }; m.earned = sumMoney([m.earned, p.amount]); months.set(k, m); }
  for (const x of sp) { const k = istDay(x.date).slice(0, 7); const m = months.get(k) || { earned: 0, spent: 0 }; m.spent = sumMoney([m.spent, x.amount]); months.set(k, m); }
  const monthly = [...months.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-12).map(([month, v]) => ({ month, ...v }));
  const earned = sumMoney(pays.map((p) => p.amount));
  const chain = chainCheck(db, owner);
  return {
    range: r, earned, to_collect: sumMoney(open.map((o) => o.balance)), to_collect_count: open.length,
    overdue: sumMoney(overdue.map((o) => o.balance)), overdue_count: overdue.length,
    spent, net: sumMoney([earned, -spent.total]),
    orders: { total: ranged.length, by_state }, top_debtor: top ? { name: top[0], balance: top[1] } : null,
    monthly, tabs: { suppliers: hasTable('bills'), workers: hasTable('workers') },
    chain: { ok: chain.ok, entries: chain.entries, orders: chain.orders, breaks: chain.breaks, checked_at: new Date(now).toISOString() },
  };
}

type Row = Record<string, string | number | null>;
interface ListQuery { type?: unknown; status?: unknown; q?: unknown; period?: unknown; from?: unknown; to?: unknown; sort?: unknown; dir?: unknown; page?: unknown; lang?: unknown }
function rowsFor(owner: number, type: RecordsTab, r: Range, lang: 'en' | 'hi'): Row[] {
  switch (type) {
    case 'orders': return orders(owner).filter((o) => r.period === 'all' || inRange(o.created_at, r)).map((o) => ({
      id: o.id, customer: o.customer_name, phone: o.phone, item: o.item, total: o.total_amount, paid: o.advance_paid, balance: o.balance,
      due: o.due, created: istDay(o.created_at), status: o.state, status_label: STATE_LABEL[o.state][lang], commitment_id: o.id,
    }));
    case 'payments': return payments(owner).filter((p) => inRange(p.date, r)).map((p) => ({
      id: p.id, date: istDay(p.date), customer: p.customer_name, item: p.item, kind: p.kind, amount: p.amount, commitment_id: p.commitment_id, status: p.kind,
    }));
    case 'customers': {
      const map = new Map<string, Row>();
      for (const o of orders(owner)) {
        if (o.state === 'cancelled') continue;
        const k = o.customer_id ? `id${o.customer_id}` : o.customer_name.toLowerCase().trim();
        const c = map.get(k) || { id: k, customer: o.customer_name, phone: o.phone, orders: 0, billed: 0, paid: 0, balance: 0, last_order: null, customer_id: o.customer_id, commitment_id: o.id, status: 'clear' };
        c.orders = Number(c.orders) + 1; c.billed = sumMoney([Number(c.billed), o.total_amount]); c.paid = sumMoney([Number(c.paid), o.advance_paid]); c.balance = sumMoney([Number(c.balance), o.balance]);
        const d = istDay(o.created_at); if (!c.last_order || d > String(c.last_order)) { c.last_order = d; c.commitment_id = o.id; }
        if (!c.phone && o.phone) c.phone = o.phone;
        if (o.state === 'overdue') c.status = 'overdue'; else if (Number(c.balance) > 0 && c.status !== 'overdue') c.status = 'pending';
        map.set(k, c);
      }
      return [...map.values()];
    }
    case 'suppliers': {
      if (!hasTable('bills')) return [];
      const bills = all<any>('SELECT id, supplier, bill_number, bill_date, created_at, total, findings_json FROM bills WHERE owner_id = ? ORDER BY id DESC', owner).filter((b) => r.period === 'all' || inRange(b.bill_date || b.created_at, r));
      const prices = all<any>('SELECT supplier, item, rate, bill_date, id FROM supplier_prices WHERE owner_id = ? ORDER BY id', owner);
      const map = new Map<string, Row>();
      for (const b of bills) {
        const k = String(b.supplier).toLowerCase();
        const s = map.get(k) || { id: k, supplier: b.supplier, bills: 0, total: 0, last_bill: null, flagged: 0, rate_changes: '', status: 'clear' };
        s.bills = Number(s.bills) + 1; s.total = sumMoney([Number(s.total), Number(b.total || 0)]);
        const d = istDay(b.bill_date || b.created_at); if (!s.last_bill || d > String(s.last_bill)) s.last_bill = d;
        try { if (JSON.parse(b.findings_json || '[]').some((f: any) => f.kind !== 'check_field')) { s.flagged = Number(s.flagged) + 1; s.status = 'disputed'; } } catch { /* */ }
        map.set(k, s);
      }
      for (const s of map.values()) {
        const mine = prices.filter((p) => String(p.supplier).toLowerCase() === s.id);
        const byItem = new Map<string, number[]>();
        for (const p of mine) byItem.set(p.item, [...(byItem.get(p.item) || []), Number(p.rate)]);
        s.rate_changes = [...byItem.entries()].filter(([, rs]) => rs.length > 1 && rs[rs.length - 1] !== rs[rs.length - 2])
          .map(([item, rs]) => `${item}: ${recMoney(rs[rs.length - 2])} → ${recMoney(rs[rs.length - 1])}`).join('; ');
      }
      return [...map.values()];
    }
    case 'workers': {
      if (!hasTable('workers')) return [];
      const ws = all<any>('SELECT id, name, phone, language FROM workers WHERE owner_id = ? AND active = 1', owner);
      const span = r.period === 'all' ? { from: '0000-01-01', to: '9999-12-31' } : r;
      return ws.map((w) => {
        const q = (sql: string) => all<any>(sql, owner, w.id, span.from, span.to);
        const work = q('SELECT quantity, amount FROM work_entries WHERE owner_id = ? AND worker_id = ? AND date BETWEEN ? AND ?');
        const adv = sumMoney(q('SELECT amount FROM worker_advances WHERE owner_id = ? AND worker_id = ? AND date BETWEEN ? AND ?').map((x) => x.amount));
        const paid = sumMoney(q('SELECT amount FROM worker_payments WHERE owner_id = ? AND worker_id = ? AND date BETWEEN ? AND ?').map((x) => x.amount));
        const earned = sumMoney(work.map((x) => x.amount));
        const c = db.prepare('SELECT status FROM worker_confirmations WHERE owner_id = ? AND worker_id = ? ORDER BY id DESC LIMIT 1').get(owner, w.id) as { status: string } | undefined;
        return { id: w.id, worker: w.name, phone: w.phone, language: w.language, pieces: work.reduce((s, x) => s + Number(x.quantity), 0), earned, advances: adv, paid, owed: sumMoney([earned, -adv, -paid]), status: c?.status || 'not_sent' };
      });
    }
    case 'activity': {
      const out: Row[] = all<any>(`SELECT e.id, e.created_at, e.type, e.actor, e.payload_json, c.customer_name, c.id cid FROM events e JOIN commitments c ON c.id = e.commitment_id WHERE c.owner_id = ? ORDER BY e.created_at DESC LIMIT 2000`, owner)
        .map((e) => { let amount: number | null = null; try { const p = JSON.parse(e.payload_json); amount = Number(p.amount ?? p.total_amount ?? NaN); if (!Number.isFinite(amount)) amount = null; } catch { /* */ } return { id: `ev${e.id}`, time: e.created_at, date: istDay(e.created_at), what: e.type, who: e.customer_name, actor: e.actor, amount, commitment_id: e.cid, status: 'chain' }; });
      for (const x of spentRows(owner)) out.push({ id: x.id, time: x.date, date: istDay(x.date), what: x.kind, who: x.who, actor: 'owner', amount: x.amount, commitment_id: null, status: 'record' });
      return out.filter((x) => inRange(String(x.time), r));
    }
  }
}
const SEARCH: Record<RecordsTab, string[]> = {
  orders: ['customer', 'phone', 'item', 'id'], payments: ['customer', 'item', 'commitment_id'], customers: ['customer', 'phone'],
  suppliers: ['supplier', 'rate_changes'], workers: ['worker', 'phone'], activity: ['who', 'what'],
};
const DEFAULT_SORT: Record<RecordsTab, string> = { orders: 'created', payments: 'date', customers: 'balance', suppliers: 'total', workers: 'owed', activity: 'time' };

export function recordsRows(owner: number, q: ListQuery): { type: RecordsTab; rows: Row[]; range: Range } {
  const type = (['orders', 'payments', 'customers', 'suppliers', 'workers', 'activity'].includes(String(q.type)) ? q.type : 'orders') as RecordsTab;
  const lang = String(q.lang || '').startsWith('en') ? 'en' : 'hi';
  const r = rangeOf(q);
  let rows = rowsFor(owner, type, r, lang);
  const statuses = String(q.status || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (statuses.length) rows = rows.filter((x) => statuses.includes(String(x.status)) || (statuses.includes('open') && ['pending', 'due_soon', 'overdue'].includes(String(x.status))));
  if (q.q) rows = rows.filter((x) => matchesQuery(String(q.q), SEARCH[type].map((k) => x[k] as any)));
  const sort = String(q.sort || DEFAULT_SORT[type]);
  const dir = q.dir === 'asc' ? 1 : -1;
  rows.sort((a, b) => {
    const x = a[sort]; const y = b[sort];
    if (typeof x === 'number' || typeof y === 'number') return (Number(x ?? -Infinity) - Number(y ?? -Infinity)) * dir;
    return String(x ?? '').localeCompare(String(y ?? '')) * dir;
  });
  return { type, rows, range: r };
}
export function recordsList(owner: number, q: ListQuery) {
  const { type, rows, range } = recordsRows(owner, q);
  const page = Math.max(1, Number(q.page) || 1);
  const pages = Math.max(1, Math.ceil(rows.length / RECORDS_PAGE_SIZE));
  return { type, range, total: rows.length, page: Math.min(page, pages), pages, page_size: RECORDS_PAGE_SIZE, rows: rows.slice((Math.min(page, pages) - 1) * RECORDS_PAGE_SIZE, Math.min(page, pages) * RECORDS_PAGE_SIZE) };
}
const CSV_COLS: Record<RecordsTab, string[]> = {
  orders: ['id', 'customer', 'phone', 'item', 'total', 'paid', 'balance', 'due', 'created', 'status_label'],
  payments: ['date', 'customer', 'item', 'kind', 'amount', 'commitment_id'],
  customers: ['customer', 'phone', 'orders', 'billed', 'paid', 'balance', 'last_order'],
  suppliers: ['supplier', 'bills', 'total', 'last_bill', 'flagged', 'rate_changes'],
  workers: ['worker', 'phone', 'language', 'pieces', 'earned', 'advances', 'paid', 'owed', 'status'],
  activity: ['time', 'what', 'who', 'actor', 'amount', 'commitment_id'],
};
export function recordsCsv(owner: number, q: ListQuery): { name: string; csv: string } {
  const { type, rows, range } = recordsRows(owner, q);
  const cols = CSV_COLS[type];
  return { name: `zubaan-${type}-${range.period === 'all' ? 'all' : `${range.from}_${range.to}`}.csv`, csv: '﻿' + toCsv(cols, rows.map((r) => cols.map((c) => r[c] as any))) };
}
export function recordsDetail(owner: number, type: string, id: string) {
  if (type === 'orders' || type === 'payments' || type === 'activity') {
    const cid = Number(String(id).replace(/\D/g, '')) || 0;
    const o = db.prepare('SELECT * FROM commitments WHERE id = ? AND owner_id = ?').get(cid, owner) as any;
    if (!o) return null;
    const ev = all<any>('SELECT version, type, actor, payload_json, created_at FROM events WHERE commitment_id = ? ORDER BY version', cid);
    return { kind: 'order', order: { ...o, state: orderState(o, istToday()) }, events: ev.map((e) => ({ ...e, payload: (() => { try { return JSON.parse(e.payload_json); } catch { return {}; } })(), payload_json: undefined })) };
  }
  return null;
}
