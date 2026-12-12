// shared/reconcile.ts — Galla Milan: expected cash and deterministic gap explanations. Pure code, no AI.
// expected = opening float + cash receipts − cash expenses − owner withdrawals.
// Receipts come from the same events as Daily Hisaab. A receipt whose mode is unknown counts as cash
// (and is the first suspect when cash is short).

export type PayMode = 'cash' | 'upi' | 'card' | 'bank' | null;
export interface Receipt {
  event_id: number; commitment_id: number; customer: string; amount: number; mode: PayMode; at: string;
  flagged?: 'duplicate' | 'not_collected' | null;
}
export interface CashEntry { id: number; kind: 'opening' | 'expense' | 'withdrawal'; amount: number; note?: string | null; at: string }
export interface OpenBalance { commitment_id: number; customer: string; balance: number }

export interface ExpectedBreakdown {
  opening: number; receipts_cash: number; receipts_unknown: number; receipts_other: number; receipts_all: number;
  expenses: number; withdrawals: number; expected: number; unknown_count: number; excluded: number;
}

/** Cash expected in the galla. Flagged receipts (a correction said "duplicate" / "not collected") are left out. */
export function expectedCash(opening: number, receipts: Receipt[], entries: CashEntry[]): ExpectedBreakdown {
  let cash = 0, unknown = 0, other = 0, all = 0, unknownCount = 0, excluded = 0;
  for (const r of receipts) {
    all += r.amount;
    if (r.flagged) { excluded += r.amount; continue; }
    if (r.mode === 'cash') cash += r.amount;
    else if (r.mode === null) { unknown += r.amount; unknownCount++; }
    else other += r.amount;
  }
  const expenses = entries.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0);
  const withdrawals = entries.filter((e) => e.kind === 'withdrawal').reduce((s, e) => s + e.amount, 0);
  return {
    opening, receipts_cash: cash, receipts_unknown: unknown, receipts_other: other, receipts_all: all, expenses, withdrawals,
    expected: opening + cash + unknown - expenses - withdrawals, unknown_count: unknownCount, excluded,
  };
}

export type ExplanationCode = 'MODE_MISMATCH' | 'NOT_COLLECTED' | 'DUPLICATE' | 'UNRECORDED_EXPENSE' | 'UNRECORDED_RECEIPT' | 'PAIRS';
export type Fix =
  | { kind: 'mode_set'; event_ids: number[]; mode: 'upi' | 'cash' }
  | { kind: 'flag'; event_ids: number[]; flag: 'duplicate' | 'not_collected' }
  | { kind: 'add_expense'; amount: number }
  | { kind: 'record_payment'; customer: string | null; amount: number };
export interface Explanation {
  code: ExplanationCode; amount: number; score: number;
  customers: string[]; event_ids: number[]; commitment_id: number | null; fix: Fix;
}

export const PAIR_LIMIT = 500;

/**
 * Explanations for gap = counted − expected, best first. Exact single matches outrank pairs, pairs outrank
 * the generic "something was not written down". Deterministic: same input, same order.
 */
export function explainGap(gap: number, receipts: Receipt[], open: OpenBalance[] = []): Explanation[] {
  if (!gap) return [];
  const out: Explanation[] = [];
  const live = receipts.filter((r) => !r.flagged);
  const recency = (r: Receipt) => Date.parse(r.at) || 0;
  const one = (code: ExplanationCode, r: Receipt, score: number, fix: Fix): Explanation =>
    ({ code, amount: r.amount, score: score + recency(r) / 1e16, customers: [r.customer], event_ids: [r.event_id], commitment_id: r.commitment_id, fix });

  if (gap < 0) {
    const short = -gap;
    const cashLike = live.filter((r) => r.mode === null || r.mode === 'cash');
    // DUPLICATE: the same customer, same amount, twice within 15 minutes
    for (let i = 0; i < cashLike.length; i++) {
      for (let j = i + 1; j < cashLike.length; j++) {
        const a = cashLike[i], b = cashLike[j];
        if (a.amount === short && b.amount === short && a.commitment_id === b.commitment_id && Math.abs(recency(a) - recency(b)) <= 15 * 60_000) {
          const later = recency(a) >= recency(b) ? a : b;
          out.push(one('DUPLICATE', later, 0.95, { kind: 'flag', event_ids: [later.event_id], flag: 'duplicate' }));
        }
      }
    }
    for (const r of cashLike) {
      if (r.amount !== short) continue;
      out.push(one('MODE_MISMATCH', r, r.mode === null ? 0.9 : 0.6, { kind: 'mode_set', event_ids: [r.event_id], mode: 'upi' }));
      out.push(one('NOT_COLLECTED', r, r.mode === null ? 0.5 : 0.55, { kind: 'flag', event_ids: [r.event_id], flag: 'not_collected' }));
    }
    const pool = cashLike.slice(-PAIR_LIMIT).sort((x, y) => x.event_id - y.event_id);
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        if (pool[i].amount + pool[j].amount === short && pool[i].amount !== short) {
          out.push({ code: 'PAIRS', amount: short, score: 0.4 + Math.max(recency(pool[i]), recency(pool[j])) / 1e16, customers: [pool[i].customer, pool[j].customer], event_ids: [pool[i].event_id, pool[j].event_id], commitment_id: null, fix: { kind: 'mode_set', event_ids: [pool[i].event_id, pool[j].event_id], mode: 'upi' } });
        }
      }
    }
    out.push({ code: 'UNRECORDED_EXPENSE', amount: short, score: 0.2, customers: [], event_ids: [], commitment_id: null, fix: { kind: 'add_expense', amount: short } });
  } else {
    const extra = gap;
    const digital = live.filter((r) => r.mode === 'upi' || r.mode === 'card' || r.mode === 'bank');
    for (const r of digital) if (r.amount === extra) out.push(one('MODE_MISMATCH', r, 0.8, { kind: 'mode_set', event_ids: [r.event_id], mode: 'cash' }));
    for (const b of open) {
      if (b.balance === extra) out.push({ code: 'UNRECORDED_RECEIPT', amount: extra, score: 0.7, customers: [b.customer], event_ids: [], commitment_id: b.commitment_id, fix: { kind: 'record_payment', customer: b.customer, amount: extra } });
    }
    const pool = digital.slice(-PAIR_LIMIT).sort((x, y) => x.event_id - y.event_id);
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        if (pool[i].amount + pool[j].amount === extra) {
          out.push({ code: 'PAIRS', amount: extra, score: 0.35, customers: [pool[i].customer, pool[j].customer], event_ids: [pool[i].event_id, pool[j].event_id], commitment_id: null, fix: { kind: 'mode_set', event_ids: [pool[i].event_id, pool[j].event_id], mode: 'cash' } });
        }
      }
    }
    out.push({ code: 'UNRECORDED_RECEIPT', amount: extra, score: 0.3, customers: [], event_ids: [], commitment_id: null, fix: { kind: 'record_payment', customer: null, amount: extra } });
  }
  return out.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code) || a.event_ids.join().localeCompare(b.event_ids.join()) || a.customers.join().localeCompare(b.customers.join()));
}

export const SPEAK_MAX = 2;
export const SHOW_MAX = 5;
