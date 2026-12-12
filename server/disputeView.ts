// server/disputeView.ts — Panch page data: one open (or closed) dispute shown neutrally side by side. The record
// (hash-chained order, checked with the existing verifyChain), what the owner's version says, what the customer said,
// code-made findings, and at most 3 suggestions from the same Panch code. Nothing here decides who is right and
// nothing is written: a suggestion becomes a settlement only through Panch (both sides' "haan").
import { db, getOwnerSetting } from './db.js';
import { panchAssess as assess, panchOptions as buildOptions, findingLine, optionLine, panchLang, DEFAULT_PANCH_POLICY, type ParsedClaim, type PanchSide, type PanchPolicy } from '@zubaan/shared';
import { verifyChain, type StoredEvent } from './hashchain.js';
import { orderClips } from './clips.js';

// The same reads as server/brain/panch.ts (recordFor, getPolicy, settlementsFor), without importing it: that module
// imports the API router, and the executor (which imports this file) is imported by the router.
function chainOk(commitmentId: number): boolean {
  const events = db.prepare('SELECT * FROM events WHERE commitment_id = ? ORDER BY version ASC').all(commitmentId) as StoredEvent[];
  const shaMap: Record<number, string> = {};
  for (const r of db.prepare('SELECT id, sha256 FROM recordings WHERE commitment_id = ?').all(commitmentId) as Array<{ id: number; sha256: string }>) shaMap[r.id] = r.sha256;
  return Boolean((verifyChain(events, shaMap) as any)?.valid);
}
function policyOf(owner: number): PanchPolicy {
  try {
    const r = db.prepare('SELECT max_discount_pct, max_discount_amount, allow_defer FROM panch_policy WHERE owner_id = ?').get(owner) as any;
    return r ? { max_discount_pct: r.max_discount_pct, max_discount_amount: r.max_discount_amount, allow_defer: Boolean(r.allow_defer) } : { ...DEFAULT_PANCH_POLICY };
  } catch { return { ...DEFAULT_PANCH_POLICY }; }
}
function settlementsOf(owner: number, commitmentId: number): any[] {
  try { return db.prepare('SELECT * FROM settlements WHERE owner_id = ? AND commitment_id = ? ORDER BY id').all(owner, commitmentId); } catch { return []; }
}

interface Side { total: number | null; paid: number | null; balance: number | null; date: string | null; note: string | null }

const num = (v: unknown): number | null => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

/** Both stored shapes: the seed's {total, advance, balance} and the guest's {total_amount, advance_paid, ...}. */
export function sideOf(json: string | null | undefined): Side {
  let v: Record<string, unknown> = {};
  try { v = JSON.parse(json || '{}') || {}; } catch { v = {}; }
  const note = v.dispute_note ?? v.dispute_reason ?? v.note ?? null;
  return {
    total: num(v.total ?? v.total_amount),
    paid: num(v.advance ?? v.advance_paid ?? v.paid),
    balance: num(v.balance),
    date: typeof v.delivery_date === 'string' ? v.delivery_date : null,
    note: note ? String(note) : null,
  };
}

function claimsOf(side: PanchSide, s: Side): ParsedClaim[] {
  const out: ParsedClaim[] = [];
  const add = (topic: 'total' | 'paid' | 'balance', amount: number | null) => { if (amount != null) out.push({ side, topic, text: String(amount), amount, date: null }); };
  add('total', s.total); add('paid', s.paid); add('balance', s.balance);
  if (s.date) out.push({ side, topic: 'date', text: s.date, amount: null, date: s.date });
  return out;
}

export function disputeViews(ownerId: number) {
  const lang = panchLang(getOwnerSetting('app_language') || 'en');
  const policy = policyOf(ownerId);
  const rows = db.prepare(`
    SELECT d.id, d.commitment_id, d.status, d.owner_version_json, d.customer_version_json, d.created_at, d.resolved_at,
      c.customer_name, c.item, c.total_amount, c.advance_paid, c.balance, c.delivery_date,
      (SELECT token FROM guest_tokens gt WHERE gt.scope_type = 'commitment' AND gt.scope_id = c.id ORDER BY gt.id DESC LIMIT 1) AS guest_token
    FROM disputes d JOIN commitments c ON c.id = d.commitment_id
    WHERE c.owner_id = ? ORDER BY (d.status = 'open') DESC, d.id DESC
  `).all(ownerId) as any[];
  return rows.map((d) => {
    const record = {
      total: Number(d.total_amount), paid: Number(d.advance_paid || 0), balance: Number(d.balance), delivery_date: d.delivery_date || null, item: d.item || null,
      chain_ok: chainOk(d.commitment_id), customer_reply: null,
    };
    const owner = sideOf(d.owner_version_json);
    const customer = sideOf(d.customer_version_json);
    // a customer version that only repeats the record numbers is not a claim (the guest "Nahi" stores just a note)
    const a = assess(record, [...claimsOf('owner', owner), ...claimsOf('customer', customer)]);
    const options = buildOptions(record, a, policy);
    const clip = [...orderClips(ownerId, d.commitment_id)].reverse().find((c) => c.actor === 'customer') || null;
    return {
      id: d.id, commitment_id: d.commitment_id, status: d.status, created_at: d.created_at, resolved_at: d.resolved_at,
      customer_name: d.customer_name, item: d.item, guest_token: d.guest_token || null,
      record: { total: record.total, paid: record.paid, balance: record.balance, delivery_date: record.delivery_date, chain_ok: record.chain_ok },
      owner, customer,
      customer_clip: clip ? { id: clip.recording_id, sha256: clip.sha256, created_at: clip.created_at, transcript: clip.transcript, duration_ms: clip.duration_ms } : null,
      findings: a.findings.map((f) => ({ ...f, line: findingLine(lang, f) })),
      options: options.map((o) => ({ ...o, line: optionLine(lang, o, record.balance) })),
      settlements: settlementsOf(ownerId, d.commitment_id),
    };
  });
}

/** The spoken summary for "show Sharma's dispute": numbers from the record and the stored versions only. */
export function disputeLine(lang: 'hi' | 'en', v: ReturnType<typeof disputeViews>[number]): string {
  const inr = (n: number | null) => (n == null ? '' : `₹${Math.round(n).toLocaleString('en-IN')}`);
  const said = (s: Side) => [s.total != null ? (lang === 'en' ? `total ${inr(s.total)}` : `total ${inr(s.total)}`) : '', s.paid != null ? `advance ${inr(s.paid)}` : '', s.balance != null ? (lang === 'en' ? `balance ${inr(s.balance)}` : `baaki ${inr(s.balance)}`) : ''].filter(Boolean).join(', ');
  const cust = said(v.customer);
  const note = v.customer.note ? `"${v.customer.note}"` : '';
  if (lang === 'en') {
    return [
      `${v.customer_name}: the record says total ${inr(v.record.total)}, paid ${inr(v.record.paid)}, balance ${inr(v.record.balance)}.`,
      cust || note ? `The customer says ${[cust, note].filter(Boolean).join('; ')}.` : 'The customer has not said what differs.',
      v.record.chain_ok ? 'The record check is intact.' : 'The record check failed, so only "later" is suggested.',
      'Both versions are on screen. Say "call the panch" to hear both sides.',
    ].join(' ');
  }
  return [
    `${v.customer_name}: record mein total ${inr(v.record.total)}, diya ${inr(v.record.paid)}, baaki ${inr(v.record.balance)}.`,
    cust || note ? `Grahak kehte hain ${[cust, note].filter(Boolean).join('; ')}.` : 'Grahak ne nahi bataya kya alag hai.',
    v.record.chain_ok ? 'Record ki jaanch theek hai.' : 'Record ki jaanch fail hui, isliye sirf "baad mein" sujhaav hai.',
    'Dono baatein screen par hain. Dono paksh sunne ke liye "panch bulao" boliye.',
  ].join(' ');
}
