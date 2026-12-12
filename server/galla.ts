// server/galla.ts — Galla Milan (offline cash count). No AI and no network: every number here is code.
// Receipts come from the same events as Daily Hisaab (eventMoney over 'created' + 'payment', IST day).
// Fixes never touch an existing event: they append a NEW 'correction' event to that order's chain that
// names the original (id + hash). Expenses, withdrawals and the opening float are insert-only rows.
import { db } from './db.js';
import { eventMoney } from './saakh.js';
import { computeHash } from './hashchain.js';
import { broadcast } from './dataBus.js';
import {
  istRange, expectedCash, explainGap, countsTotal, isNote, NOTES, SHOW_MAX, MAX_NOTES_PER_MENTION, MAX_CHILLAR,
  type Receipt, type CashEntry, type OpenBalance, type CashCounts, type Fix, type PayMode, type Explanation,
} from '@zubaan/shared';

const nowIso = () => new Date().toISOString();
export class GallaError extends Error {
  constructor(public code: string, message: string, public next_step: string, public status = 400) { super(message); }
}

type Correction = { field: 'mode' | 'flag'; corrects_event_id: number; value: string };
function correctionsFor(commitmentIds: number[]): Map<number, Correction[]> {
  const out = new Map<number, Correction[]>();
  if (!commitmentIds.length) return out;
  const rows = db.prepare(`SELECT payload_json FROM events WHERE type = 'correction' AND commitment_id IN (${commitmentIds.map(() => '?').join(',')}) ORDER BY id`).all(...commitmentIds) as Array<{ payload_json: string }>;
  for (const r of rows) {
    try {
      const p = JSON.parse(r.payload_json);
      if (p?.action !== 'correction' || !p.corrects_event_id) continue;
      const list = out.get(p.corrects_event_id) || [];
      list.push({ field: p.field, corrects_event_id: p.corrects_event_id, value: String(p.value) });
      out.set(p.corrects_event_id, list);
    } catch { /* unreadable payload: ignored */ }
  }
  return out;
}

/** Today's receipts (IST), with mode and flags resolved from correction events (latest wins). */
export function receiptsToday(owner: number, now: Date = new Date()): Receipt[] {
  const { fromUtc, toUtc } = istRange('today', now);
  const evs = db.prepare(`
    SELECT e.id, e.commitment_id, e.type, e.payload_json, e.mode, e.created_at, c.customer_name
    FROM events e JOIN commitments c ON c.id = e.commitment_id
    WHERE c.owner_id = ? AND e.type IN ('created', 'payment') AND e.created_at >= ? AND e.created_at < ?
    ORDER BY e.created_at, e.id
  `).all(owner, fromUtc, toUtc) as Array<{ id: number; commitment_id: number; type: string; payload_json: string; mode: string | null; created_at: string; customer_name: string }>;
  const corr = correctionsFor([...new Set(evs.map((e) => e.commitment_id))]);
  const out: Receipt[] = [];
  for (const e of evs) {
    const amount = eventMoney(e.type, e.payload_json);
    if (!amount) continue;
    let mode = (['cash', 'upi', 'card', 'bank'].includes(String(e.mode)) ? e.mode : null) as PayMode;
    let flagged: Receipt['flagged'] = null;
    for (const c of corr.get(e.id) || []) {
      if (c.field === 'mode' && ['cash', 'upi', 'card', 'bank'].includes(c.value)) mode = c.value as PayMode;
      if (c.field === 'flag') flagged = c.value === 'duplicate' || c.value === 'not_collected' ? c.value : null;
    }
    out.push({ event_id: e.id, commitment_id: e.commitment_id, customer: e.customer_name, amount, mode, at: e.created_at, flagged });
  }
  return out;
}

export function entriesToday(owner: number, now: Date = new Date()): Array<CashEntry & { note: string | null }> {
  const day = istRange('today', now).fromDate;
  return (db.prepare('SELECT id, kind, amount, note, created_at FROM cash_entries WHERE owner_id = ? AND day = ? ORDER BY id').all(owner, day) as any[])
    .map((r) => ({ id: r.id, kind: r.kind, amount: r.amount, note: r.note, at: r.created_at }));
}

interface ClosingRow { id: number; day: string; counted: number; expected: number; gap: number; status: string; counts_json: string; explanations_json: string; created_at: string }

export function openingFor(owner: number, now: Date = new Date()): { amount: number; source: 'entry' | 'last_closing' | 'none' } {
  const day = istRange('today', now).fromDate;
  const entry = db.prepare("SELECT amount FROM cash_entries WHERE owner_id = ? AND day = ? AND kind = 'opening' ORDER BY id DESC LIMIT 1").get(owner, day) as { amount: number } | undefined;
  if (entry) return { amount: entry.amount, source: 'entry' };
  const last = db.prepare('SELECT counted FROM cash_closings WHERE owner_id = ? AND day < ? ORDER BY day DESC, id DESC LIMIT 1').get(owner, day) as { counted: number } | undefined;
  if (last) return { amount: last.counted, source: 'last_closing' };
  return { amount: 0, source: 'none' };
}

function openBalances(owner: number): OpenBalance[] {
  return (db.prepare("SELECT id, customer_name, balance FROM commitments WHERE owner_id = ? AND status != 'draft' AND balance > 0 ORDER BY id DESC LIMIT 200").all(owner) as any[])
    .map((r) => ({ commitment_id: r.id, customer: r.customer_name, balance: r.balance }));
}

export function gallaToday(owner: number, now: Date = new Date()) {
  const day = istRange('today', now).fromDate;
  const receipts = receiptsToday(owner, now);
  const entries = entriesToday(owner, now);
  const opening = openingFor(owner, now);
  const breakdown = expectedCash(opening.amount, receipts, entries.filter((e) => e.kind !== 'opening'));
  const closing = db.prepare('SELECT * FROM cash_closings WHERE owner_id = ? AND day = ? ORDER BY id DESC LIMIT 1').get(owner, day) as ClosingRow | undefined;
  return {
    day, opening, receipts, entries, breakdown,
    closing: closing ? { id: closing.id, counted: closing.counted, expected: closing.expected, gap: closing.gap, status: closing.status, created_at: closing.created_at, counts: JSON.parse(closing.counts_json) } : null,
  };
}

export function validateCounts(raw: unknown): CashCounts {
  const r = (raw || {}) as { notes?: Record<string, unknown>; chillar?: unknown };
  const notes: CashCounts['notes'] = {};
  for (const [k, v] of Object.entries(r.notes || {})) {
    const d = Number(k);
    const n = Number(v);
    if (!isNote(d)) throw new GallaError('GALLA_BAD_NOTE', `There is no ${k} note.`, 'Count 2000, 500, 200, 100, 50, 20 and 10 notes.');
    if (!Number.isInteger(n) || n < 0 || n > MAX_NOTES_PER_MENTION * 20) throw new GallaError('GALLA_BAD_COUNT', `${k} count must be a whole number.`, 'Say the count again.');
    if (n) notes[d] = n;
  }
  const chillar = Number(r.chillar || 0);
  if (!Number.isInteger(chillar) || chillar < 0 || chillar > MAX_CHILLAR) throw new GallaError('GALLA_BAD_CHILLAR', 'Coins must be whole rupees.', 'Say the coins again.');
  return { notes, chillar };
}

export function checkCount(owner: number, rawCounts: unknown, now: Date = new Date()) {
  const counts = validateCounts(rawCounts);
  const today = gallaToday(owner, now);
  const counted = countsTotal(counts);
  const gap = counted - today.breakdown.expected;
  const explanations = explainGap(gap, today.receipts, openBalances(owner)).slice(0, SHOW_MAX);
  return { counts, counted, gap, expected: today.breakdown.expected, breakdown: today.breakdown, explanations };
}

export function closeDay(owner: number, rawCounts: unknown, asIs: boolean, now: Date = new Date()) {
  const c = checkCount(owner, rawCounts, now);
  if (c.gap !== 0 && !asIs) throw new GallaError('GALLA_GAP_OPEN', 'The count does not match yet.', 'Fix a suggestion, or say "aise hi band karo".', 409);
  const b = c.breakdown;
  const day = istRange('today', now).fromDate;
  const info = db.prepare(`INSERT INTO cash_closings (owner_id, day, opening, receipts_cash, receipts_unknown, receipts_other, expenses, withdrawals, expected, counted, gap, counts_json, explanations_json, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(owner, day, b.opening, b.receipts_cash, b.receipts_unknown, b.receipts_other, b.expenses, b.withdrawals, b.expected, c.counted, c.gap,
    JSON.stringify(c.counts), JSON.stringify(c.explanations), c.gap === 0 ? 'matched' : 'closed_with_gap', nowIso());
  broadcast('galla.closed');
  return { id: Number(info.lastInsertRowid), ...c, status: c.gap === 0 ? 'matched' : 'closed_with_gap' };
}

export function addEntry(owner: number, kind: string, amount: unknown, note: unknown, now: Date = new Date()) {
  if (!['opening', 'expense', 'withdrawal'].includes(kind)) throw new GallaError('GALLA_BAD_KIND', 'Unknown entry.', 'Say an expense, a withdrawal or the morning float.');
  const a = Number(amount);
  if (!Number.isInteger(a) || a <= 0 || a > 10_000_000) throw new GallaError('GALLA_BAD_AMOUNT', 'The amount must be whole rupees.', 'Say the amount again.');
  const day = istRange('today', now).fromDate;
  const info = db.prepare('INSERT INTO cash_entries (owner_id, day, kind, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(owner, day, kind, a, note ? String(note).slice(0, 60) : null, nowIso());
  broadcast('galla.entry');
  return { id: Number(info.lastInsertRowid), kind, amount: a };
}

/** Append one correction event to an order's chain (same steps as every other append; the old event is untouched). */
function appendCorrection(commitmentId: number, payload: Record<string, unknown>): { id: number; hash: string } {
  return db.transaction(() => {
    const comm = db.prepare('SELECT current_version FROM commitments WHERE id = ?').get(commitmentId) as { current_version: number } | undefined;
    if (!comm) throw new GallaError('GALLA_NO_ORDER', 'That order was not found.', 'Refresh and try again.', 404);
    const last = db.prepare('SELECT hash, version FROM events WHERE commitment_id = ? ORDER BY version DESC LIMIT 1').get(commitmentId) as { hash: string; version: number } | undefined;
    const version = Math.max(comm.current_version || 0, last?.version || 0) + 1;
    const prev = last ? last.hash : 'GENESIS';
    const at = nowIso();
    const hash = computeHash(prev, payload, '', at);
    const info = db.prepare(`INSERT INTO events (commitment_id, version, type, actor, payload_json, prev_hash, hash, created_at) VALUES (?, ?, 'correction', 'owner', ?, ?, ?, ?)`)
      .run(commitmentId, version, JSON.stringify(payload), prev, hash, at);
    db.prepare('UPDATE commitments SET current_version = ? WHERE id = ?').run(version, commitmentId);
    return { id: Number(info.lastInsertRowid), hash };
  })();
}

/** Apply a suggestion after the owner's "haan". Only fixes that are corrections are written here. */
export function applyFix(owner: number, fix: Fix) {
  if (fix.kind !== 'mode_set' && fix.kind !== 'flag') throw new GallaError('GALLA_FIX_BY_VOICE', 'This one is fixed by saying it.', fix.kind === 'add_expense' ? 'Say the expense, like "chai 50 kharcha".' : 'Say the payment, like "Ravi ne 500 diye".');
  const ids = Array.isArray(fix.event_ids) ? fix.event_ids.map(Number).filter(Number.isInteger) : [];
  if (!ids.length || ids.length > 2) throw new GallaError('GALLA_BAD_FIX', 'Nothing to fix.', 'Pick a suggestion again.');
  const written: Array<{ id: number; corrects: number }> = [];
  for (const id of ids) {
    const ev = db.prepare(`SELECT e.id, e.hash, e.type, e.commitment_id FROM events e JOIN commitments c ON c.id = e.commitment_id WHERE e.id = ? AND c.owner_id = ?`).get(id, owner) as { id: number; hash: string; type: string; commitment_id: number } | undefined;
    if (!ev || (ev.type !== 'created' && ev.type !== 'payment')) throw new GallaError('GALLA_BAD_FIX', 'That payment was not found.', 'Refresh and try again.', 404);
    const payload = fix.kind === 'mode_set'
      ? { action: 'correction', field: 'mode', value: fix.mode === 'cash' ? 'cash' : 'upi', corrects_event_id: ev.id, corrects_hash: ev.hash, source: 'galla' }
      : { action: 'correction', field: 'flag', value: fix.flag === 'duplicate' ? 'duplicate' : 'not_collected', corrects_event_id: ev.id, corrects_hash: ev.hash, source: 'galla' };
    written.push({ id: appendCorrection(ev.commitment_id, payload).id, corrects: ev.id });
  }
  broadcast('galla.fixed');
  return { written };
}

export function explanationFor(owner: number, rawCounts: unknown, index: number): Explanation | null {
  return checkCount(owner, rawCounts).explanations[index] || null;
}

export const GALLA_NOTES = NOTES;
