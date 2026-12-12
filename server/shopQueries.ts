// server/shopQueries.ts — "Ask your shop": six read-only answers computed by code from the database.
// The AI (or the fast path) only picks the tool; names, dates (IST) and totals are resolved here.
// Every spoken line comes from an i18n template (askText) with slots filled by this code.
import { db } from './db.js';
import { computeRisks } from './risk.js';
import { eventMoney } from './saakh.js';
import { askText, istRange, istDate, nameCore, SHOP_TOOL_SCREEN, type ShopQuestion, type ShopRange, type ShopTool } from '@zubaan/shared';

export interface AnswerRow { label: string; value: string; commitment_id?: number }
export type ShopAnswer =
  | { kind: 'answer'; tool: ShopTool; title: string; spoken: string; rows: AnswerRow[]; screen: string; commitment_id?: number; data: Record<string, unknown> }
  | { kind: 'ambiguous'; tool: ShopTool; spoken: string; options: string[]; screen: string }
  | { kind: 'none'; tool: ShopTool; title: string; spoken: string; rows: AnswerRow[]; screen: string };

const MAX_SPOKEN_NAMES = 3;
const rupees = (n: number) => Math.round(n).toLocaleString('en-IN');

function listNames(lang: string, names: string[]): string {
  const uniq = [...new Set(names)];
  const head = uniq.slice(0, MAX_SPOKEN_NAMES).join(', ');
  return uniq.length > MAX_SPOKEN_NAMES ? `${head} ${askText(lang, 'andMore', { n: uniq.length - MAX_SPOKEN_NAMES })}` : head;
}

/**
 * Customers whose name matches what was said. Returns one display name per distinct customer.
 * "Ravi" matching "Ravi Kumar" and "Ravi Sharma" is ambiguous; "Sharma ji" on two orders is one customer.
 */
export function resolveCustomer(ownerId: number, spoken: string): string[] {
  const core = nameCore(spoken);
  if (!core) return [];
  const rows = db.prepare("SELECT DISTINCT customer_name FROM commitments WHERE owner_id = ? AND status != 'draft'").all(ownerId) as Array<{ customer_name: string }>;
  const byCore = new Map<string, string>();
  for (const r of rows) {
    const c = nameCore(r.customer_name || '');
    if (!c) continue;
    const words = c.split(' ');
    const hit = c === core || words.includes(core) || c.startsWith(`${core} `) || core.split(' ').every((w) => words.includes(w));
    if (hit && !byCore.has(c)) byCore.set(c, r.customer_name);
  }
  // An exact full-name match wins over partial matches ("Ravi Kumar" said, "Ravi" also exists)
  if (byCore.has(core) && byCore.size > 1 && core.includes(' ')) return [byCore.get(core)!];
  return [...byCore.values()];
}

function ordersOf(ownerId: number, displayName: string) {
  const core = nameCore(displayName);
  const rows = db.prepare("SELECT * FROM commitments WHERE owner_id = ? AND status != 'draft' ORDER BY id DESC").all(ownerId) as any[];
  return rows.filter((r) => nameCore(r.customer_name || '') === core);
}

/** Money received in a range: advances at order creation + payments, from the hash-chained events. */
export function collectedInRange(ownerId: number, range: ShopRange, now: Date = new Date()): number {
  if (range === 'all') {
    // "So far" is exactly the Daily Hisaab "collected" total.
    const r = db.prepare("SELECT COALESCE(SUM(advance_paid), 0) as s FROM commitments WHERE owner_id = ? AND status != 'draft'").get(ownerId) as { s: number };
    return r.s;
  }
  const { fromUtc, toUtc } = istRange(range, now);
  const evs = db.prepare(`
    SELECT e.type, e.payload_json FROM events e JOIN commitments c ON c.id = e.commitment_id
    WHERE c.owner_id = ? AND e.type IN ('created', 'payment') AND e.created_at >= ? AND e.created_at < ?
  `).all(ownerId, fromUtc, toUtc) as Array<{ type: string; payload_json: string }>;
  let sum = 0;
  for (const e of evs) sum += eventMoney(e.type, e.payload_json);
  return sum;
}

/** The money entries behind collectedInRange (same events, same eventMoney): one row per new order or payment, newest
 *  first. For the Daily Hisaab list; read only. */
export interface MoneyEntry { commitment_id: number; name: string; item: string; kind: 'order' | 'payment'; amount: number; at: string }
export function entriesInRange(ownerId: number, range: Exclude<ShopRange, 'all'>, now: Date = new Date()): MoneyEntry[] {
  const { fromUtc, toUtc } = istRange(range, now);
  const evs = db.prepare(`
    SELECT e.type, e.payload_json, e.created_at, c.id AS cid, c.customer_name, c.item FROM events e JOIN commitments c ON c.id = e.commitment_id
    WHERE c.owner_id = ? AND c.status != 'draft' AND e.type IN ('created', 'payment') AND e.created_at >= ? AND e.created_at < ?
    ORDER BY e.created_at DESC, e.id DESC
  `).all(ownerId, fromUtc, toUtc) as Array<{ type: string; payload_json: string; created_at: string; cid: number; customer_name: string; item: string | null }>;
  return evs.map((e) => ({ commitment_id: e.cid, name: e.customer_name, item: e.item || '', kind: e.type === 'payment' ? 'payment' : 'order', amount: eventMoney(e.type, e.payload_json), at: e.created_at }));
}

function statusLabel(lang: string, status: string): string {
  const key = `status.${status}` as any;
  const s = askText(lang, key);
  return s || status;
}

export function answerShopQuestion(ownerId: number, q: ShopQuestion, lang: string, now: Date = new Date()): ShopAnswer {
  const tool = q.tool;
  const screen = SHOP_TOOL_SCREEN[tool];
  const title = askText(lang, `title.${tool}` as any);

  if (tool === 'customer_balance' || tool === 'order_status') {
    const said = q.name || '';
    const matches = resolveCustomer(ownerId, said);
    if (matches.length === 0) {
      return { kind: 'none', tool, title, spoken: askText(lang, 'noCustomer', { name: said }), rows: [], screen };
    }
    if (matches.length > 1) {
      const options = matches.slice(0, 4);
      const or = ` ${lang.startsWith('en') ? 'or' : lang.startsWith('kn') ? 'ಅಥವಾ' : lang.startsWith('mr') ? 'किंवा' : 'ya'} `;
      return { kind: 'ambiguous', tool, spoken: askText(lang, 'whichCustomer', { name: said, options: options.join(or) }), options, screen };
    }
    const name = matches[0];
    const orders = ordersOf(ownerId, name);
    if (tool === 'customer_balance') {
      const open = orders.filter((o) => o.status !== 'delivered');
      const bal = open.reduce((s, o) => s + (o.balance || 0), 0);
      const rows = open.map((o) => ({ label: `#${o.id} ${o.item || ''}`.trim(), value: `₹${rupees(o.balance || 0)}`, commitment_id: o.id }));
      const spoken = bal > 0 ? askText(lang, 'balanceOne', { name, amount: rupees(bal) }) : askText(lang, 'balanceZero', { name });
      return { kind: 'answer', tool, title, spoken, rows, screen, commitment_id: open[0]?.id, data: { name, balance: bal, orders: open.length } };
    }
    const o = orders[0];
    if (!o) return { kind: 'none', tool, title, spoken: askText(lang, 'noOrder', { name }), rows: [], screen };
    const date = o.delivery_date || askText(lang, 'noDate');
    const spoken = askText(lang, 'statusLine', { name, status: statusLabel(lang, o.status), date, amount: rupees(o.balance || 0) });
    return {
      kind: 'answer', tool, title, spoken, screen, commitment_id: o.id,
      rows: [
        { label: '#', value: String(o.id), commitment_id: o.id },
        { label: askText(lang, 'title.order_status'), value: statusLabel(lang, o.status) },
        { label: 'Delivery', value: String(date) },
        { label: '₹', value: rupees(o.balance || 0) },
      ],
      data: { name, id: o.id, status: o.status, delivery_date: o.delivery_date, balance: o.balance },
    };
  }

  if (tool === 'orders_due') {
    const range = q.range && q.range !== 'all' && q.range !== 'this_month' ? q.range : 'today';
    const { fromDate, toDate } = istRange(range, now);
    const due = db.prepare(`
      SELECT id, customer_name, item, delivery_date, balance FROM commitments
      WHERE owner_id = ? AND status NOT IN ('delivered', 'draft') AND delivery_date >= ? AND delivery_date < ?
      ORDER BY delivery_date, id
    `).all(ownerId, fromDate, toDate) as any[];
    const rangeWord = askText(lang, `range.${range}` as any);
    const rows = due.map((o) => ({ label: o.customer_name, value: `${o.delivery_date} · ₹${rupees(o.balance || 0)}`, commitment_id: o.id }));
    if (!due.length) return { kind: 'none', tool, title, spoken: askText(lang, 'dueNone', { range: rangeWord }), rows, screen };
    return { kind: 'answer', tool, title, rows, screen, commitment_id: due[0].id, spoken: askText(lang, 'dueSome', { range: rangeWord, n: due.length, names: listNames(lang, due.map((o) => o.customer_name)) }), data: { range, count: due.length, ids: due.map((o) => o.id) } };
  }

  if (tool === 'earnings') {
    const range = q.range && q.range !== 'tomorrow' ? q.range : 'today';
    const amount = collectedInRange(ownerId, range, now);
    const rangeWord = askText(lang, `range.${range}` as any);
    return { kind: 'answer', tool, title, screen, rows: [{ label: rangeWord, value: `₹${rupees(amount)}` }], spoken: askText(lang, 'earnings', { range: rangeWord, amount: rupees(amount) }), data: { range, amount, today: istDate(now) } };
  }

  if (tool === 'at_risk_orders') {
    const risks = computeRisks(ownerId);
    const byOrder = new Map<number, (typeof risks)[number]>();
    for (const r of risks) if (!byOrder.has(r.commitment_id)) byOrder.set(r.commitment_id, r);
    const list = [...byOrder.values()];
    const rows = list.map((r) => ({ label: r.customer_name, value: r.data_used, commitment_id: r.commitment_id }));
    if (!list.length) return { kind: 'none', tool, title, spoken: askText(lang, 'riskNone'), rows, screen };
    return { kind: 'answer', tool, title, rows, screen, spoken: askText(lang, 'riskSome', { n: list.length, names: listNames(lang, list.map((r) => r.customer_name)) }), data: { count: list.length, ids: list.map((r) => r.commitment_id) } };
  }

  // open_disputes
  const disputes = db.prepare(`
    SELECT d.id, d.commitment_id, c.customer_name FROM disputes d JOIN commitments c ON c.id = d.commitment_id
    WHERE c.owner_id = ? AND d.status = 'open' ORDER BY d.id DESC
  `).all(ownerId) as Array<{ id: number; commitment_id: number; customer_name: string }>;
  const rows = disputes.map((d) => ({ label: d.customer_name, value: `#${d.commitment_id}`, commitment_id: d.commitment_id }));
  if (!disputes.length) return { kind: 'none', tool, title, spoken: askText(lang, 'disputesNone'), rows, screen };
  return { kind: 'answer', tool, title, rows, screen, spoken: askText(lang, 'disputesSome', { n: disputes.length, names: listNames(lang, disputes.map((d) => d.customer_name)) }), data: { count: disputes.length } };
}
