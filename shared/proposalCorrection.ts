// shared/proposalCorrection.ts — a spoken correction to a PENDING write ("500 nahi 600", "not 500, 600", "advance 300").
// Code only (no model): the new value comes from the owner's words; the server updates the proposal, recomputes the
// balance and the read-back, and nothing is saved until a new yes. Pure; no browser or server imports.
import { toAsciiDigits, numbersIn } from './anuvaad.js';

export type CorrectionField = 'total_amount' | 'advance_paid' | 'amount';
export interface ProposalCorrection { field: CorrectionField; value: number; old?: number }

const FIELD_WORDS: Array<[RegExp, CorrectionField]> = [
  [/\b(advance|adv|peshgi|एडवांस|अग्रिम|ಮುಂಗಡ)\b/i, 'advance_paid'],
  [/\b(total|kul|poora|पूरा|कुल|टोटल|ಒಟ್ಟು)\b/i, 'total_amount'],
];
const NEG = /(\bnahi\b|\bnahin\b|\bnot\b|\bno\b|नहीं|नही|ಅಲ್ಲ|अल्ल)/i;

function orderedNumbers(text: string): number[] {
  const t = toAsciiDigits(String(text || ''));
  const digits = (t.match(/\d[\d,]*(?:\.\d+)?/g) || []).map((m) => Number(m.replace(/,/g, ''))).filter(Number.isFinite);
  return digits.length ? digits : numbersIn(t);
}

/** Numeric fields of a proposal payload that a correction may change. */
function amountFields(payload: Record<string, unknown>): CorrectionField[] {
  return (['total_amount', 'advance_paid', 'amount'] as CorrectionField[]).filter((f) => typeof payload[f] === 'number');
}

export function parseProposalCorrection(text: string, payload: Record<string, unknown>): ProposalCorrection | null {
  const t = String(text || '').trim();
  if (!t) return null;
  const nums = orderedNumbers(t);
  if (!nums.length) return null;
  const fields = amountFields(payload || {});
  if (!fields.length) return null;
  // "500 nahi 600" / "not 500, 600" / "500 nahi, 600 karo": the old value names the field
  if (NEG.test(t) && nums.length >= 2) {
    const [oldV, newV] = nums;
    const f = fields.find((x) => payload[x] === oldV);
    if (f) return { field: f, value: newV, old: oldV };
  }
  // "advance 300", "total 600 karo"
  for (const [re, f] of FIELD_WORDS) {
    if (re.test(t) && fields.includes(f)) return { field: f, value: nums[nums.length - 1] };
  }
  // a bare "600 karo" when the write has one amount (a payment, or an order with no advance)
  const single = fields.filter((f) => f !== 'advance_paid');
  if (nums.length === 1 && single.length === 1 && !fields.includes('advance_paid')) return { field: single[0], value: nums[0] };
  return null;
}

/** Apply a correction to a payload copy; the balance is recomputed by code. */
export function applyProposalCorrection<T extends Record<string, unknown>>(payload: T, c: ProposalCorrection): T {
  const next: Record<string, unknown> = { ...payload, [c.field]: c.value };
  if (typeof next.total_amount === 'number' && typeof next.advance_paid === 'number') next.balance = (next.total_amount as number) - (next.advance_paid as number);
  return next as T;
}
