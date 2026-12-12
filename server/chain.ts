// server/chain.ts — ChainMind + FutureSight by code: open parts (supplier, expected date, delay) grouped with the open
// orders that need them, and for each order a likely date: the part's expected date + 1 working day when that is
// after the order's due date. A late part counts against an order only when it is LINKED to it. Every date, number
// and name comes from the rows; the words "anumaan" / "may" mark the forecast.
import { db } from './db.js';
import { istDate } from '@zubaan/shared';

export interface ChainOrder { id: number; name: string; item: string; due: string | null; likely: string | null; days_late: number; at_risk: boolean }
export interface ChainPart { id: number; name: string; supplier: string | null; status: string; expected: string | null; late: boolean; orders: ChainOrder[] }
export interface RiskDetail {
  id: number; name: string; item: string; due: string | null; likely: string | null; days_late: number;
  part: string; supplier: string | null; part_expected: string | null;
  reason: { en: string; hi: string }; action: { en: string; hi: string; kind: 'tell_customer' | 'call_supplier' | 'watch' };
}

const DONE = new Set(['received', 'done', 'arrived']);
const OPEN_ORDER = "status NOT IN ('delivered', 'draft', 'cancelled')";
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayLabel = (ymd: string | null | undefined) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || '')); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : ''; };
export function addDays(ymd: string, n: number): string { const d = new Date(`${ymd.slice(0, 10)}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const diffDays = (a: string, b: string) => Math.round((Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / 86400000);

/** The likely date of an order that needs a part: part expected + 1 day, if that is after the due date (code). */
export function likelyDate(due: string | null, partExpected: string | null, partLate: boolean, today: string): { likely: string | null; days_late: number; at_risk: boolean } {
  void today;
  // a late part with no new date: the order may be late, and no date is made up
  if (partLate && !partExpected) return { likely: null, days_late: 0, at_risk: true };
  if (!due) return { likely: null, days_late: 0, at_risk: partLate };
  const ready = partExpected ? addDays(partExpected, 1) : null;
  if (!ready || ready <= due.slice(0, 10)) return { likely: due.slice(0, 10), days_late: 0, at_risk: false };
  return { likely: ready, days_late: diffDays(ready, due), at_risk: true };
}

export function chainParts(ownerId: number, now: Date = new Date()): ChainPart[] {
  const today = istDate(now);
  const deps = db.prepare('SELECT id, name, supplier, status, expected_date FROM dependencies WHERE owner_id = ? ORDER BY id').all(ownerId) as Array<{ id: number; name: string; supplier: string | null; status: string; expected_date: string | null }>;
  const links = db.prepare(`SELECT dl.dependency_id, c.id, c.customer_name, c.item, c.delivery_date FROM dependency_links dl JOIN commitments c ON c.id = dl.commitment_id WHERE c.owner_id = ? AND c.${OPEN_ORDER}`).all(ownerId) as Array<{ dependency_id: number; id: number; customer_name: string; item: string | null; delivery_date: string | null }>;
  const out: ChainPart[] = [];
  for (const d of deps) {
    if (DONE.has(String(d.status))) continue;
    const expected = d.expected_date ? String(d.expected_date).slice(0, 10) : null;
    const late = d.status === 'delayed' || Boolean(expected && expected < today);
    const seen = new Set<number>();
    const orders: ChainOrder[] = [];
    for (const l of links.filter((x) => x.dependency_id === d.id)) {
      if (seen.has(l.id)) continue; seen.add(l.id);
      const due = l.delivery_date ? String(l.delivery_date).slice(0, 10) : null;
      const ld = likelyDate(due, expected, late, today);
      orders.push({ id: l.id, name: l.customer_name, item: String(l.item || ''), due, likely: ld.likely, days_late: ld.days_late, at_risk: ld.at_risk });
    }
    orders.sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9')));
    out.push({ id: d.id, name: d.name, supplier: d.supplier, status: d.status, expected, late, orders });
  }
  return out;
}

/** Orders that may be late, one row each (the latest part decides), with the reason and a suggested action. */
export function riskDetails(ownerId: number, now: Date = new Date()): RiskDetail[] {
  const best = new Map<number, RiskDetail>();
  for (const p of chainParts(ownerId, now)) {
    for (const o of p.orders) {
      if (!o.at_risk) continue;
      const prev = best.get(o.id);
      if (prev && prev.days_late >= o.days_late) continue;
      const from = p.supplier ? ` (${p.supplier})` : '';
      const exp = p.expected ? dayLabel(p.expected) : '';
      const reason = {
        en: `${p.name}${from} ${p.status === 'delayed' ? 'is late' : 'is not here yet'}${exp ? `, expected ${exp}` : ''}; ${o.likely ? `the order may be ready ${dayLabel(o.likely)} instead of ${dayLabel(o.due)}` : 'no new date yet, so the order may be late'}.`,
        hi: `${p.name}${from} ${p.status === 'delayed' ? 'late hai' : 'abhi nahi aaya'}${exp ? `, ${exp} tak aane ka anumaan` : ''}; ${o.likely ? `order ${dayLabel(o.due)} ki jagah ${dayLabel(o.likely)} tak ho sakta hai` : 'nayi tareekh nahi mili, order late ho sakta hai'}.`,
      };
      const action = o.days_late > 0 && o.likely
        ? { kind: 'tell_customer' as const, en: `Tell ${o.name} the new date, ${dayLabel(o.likely)}.`, hi: `${o.name} ko nayi tareekh ${dayLabel(o.likely)} bataiye.` }
        : p.supplier ? { kind: 'call_supplier' as const, en: `Call ${p.supplier} about ${p.name}.`, hi: `${p.name} ke liye ${p.supplier} ko phone kijiye.` }
          : { kind: 'watch' as const, en: `Check ${p.name} tomorrow.`, hi: `Kal ${p.name} dekh lijiye.` };
      best.set(o.id, { id: o.id, name: o.name, item: o.item, due: o.due, likely: o.likely, days_late: o.days_late, part: p.name, supplier: p.supplier, part_expected: p.expected, reason, action });
    }
  }
  return [...best.values()].sort((a, b) => b.days_late - a.days_late || String(a.due).localeCompare(String(b.due)));
}

/** Delayed parts that no order is linked to (shown apart: we cannot tell which order needs them). */
export function unlinkedLateParts(ownerId: number, now: Date = new Date()): string[] {
  return chainParts(ownerId, now).filter((p) => p.late && p.orders.length === 0).map((p) => p.name);
}

/** The open orders a part is linked to (for the "late by N days" read-back), with the likely date after the delay. */
export function affectedByDelay(ownerId: number, dependencyId: number, delayDays: number, now: Date = new Date()): Array<{ name: string; due: string | null; likely: string | null }> {
  const today = istDate(now);
  const dep = db.prepare('SELECT expected_date FROM dependencies WHERE id = ? AND owner_id = ?').get(dependencyId, ownerId) as { expected_date: string | null } | undefined;
  if (!dep) return [];
  const base = dep.expected_date && String(dep.expected_date).slice(0, 10) > today ? String(dep.expected_date).slice(0, 10) : today;
  const newExpected = addDays(base, Math.max(0, delayDays));
  const rows = db.prepare(`SELECT c.customer_name, c.delivery_date FROM dependency_links dl JOIN commitments c ON c.id = dl.commitment_id WHERE dl.dependency_id = ? AND c.owner_id = ? AND c.${OPEN_ORDER} ORDER BY c.delivery_date`).all(dependencyId, ownerId) as Array<{ customer_name: string; delivery_date: string | null }>;
  return rows.map((r) => { const due = r.delivery_date ? String(r.delivery_date).slice(0, 10) : null; return { name: r.customer_name, due, likely: likelyDate(due, newExpected, true, today).likely }; });
}

/** The open part with this name (case and spacing ignored), newest first. */
export function findOpenPart(ownerId: number, name: string): { id: number; name: string; expected_date: string | null; supplier: string | null } | null {
  const n = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!n) return null;
  const rows = db.prepare('SELECT id, name, expected_date, supplier, status FROM dependencies WHERE owner_id = ? ORDER BY id DESC').all(ownerId) as Array<{ id: number; name: string; expected_date: string | null; supplier: string | null; status: string }>;
  const open = rows.filter((r) => !DONE.has(String(r.status)));
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  return open.find((r) => norm(r.name) === n) || open.find((r) => norm(r.name).includes(n) || n.includes(norm(r.name))) || null;
}
