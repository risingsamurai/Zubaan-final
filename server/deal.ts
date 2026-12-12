// server/deal.ts — Baat Pakki on the server: spans from the listened haggle, final terms by CODE (shared/deal.ts),
// and an order proposal through the EXISTING path (createProposal → owner's "haan" → executeProposal).
// Audio is only ever in memory for the one extract request; nothing here stores or logs it.
// After "haan", the order row gets deal_trace_json (nullable, not hashed); events and hashes are untouched.
import {
  resolveDeal, computeTotals, dealToOrderPayload, dealReadback, dealTraceRecord, nextQuestion, questionText, dealText, callDateText,
  type Deal, type DealSpan, type KnownCustomer,
} from '@zubaan/shared';
import { db } from './db.js';
import { createProposal } from './assistant.js';
import { onDataChange } from './dataBus.js';
import { extractDealSpans, transcriptSpans, DEAL_ERRORS, type DealExtractCode } from './brain/dealExtractor.js';

export class DealError extends Error {
  constructor(public code: string, message: string, public next_step: string, public status = 400) { super(message); }
}

export function knownCustomers(owner: number): KnownCustomer[] {
  return db.prepare('SELECT id, name FROM customers WHERE owner_id = ? ORDER BY name COLLATE NOCASE, id LIMIT 500').all(owner) as KnownCustomer[];
}

export interface ExtractInput { audio_b64?: string; mime?: string; transcript?: unknown; lang?: string }

/** Spans (Gemini when set up, else the browser transcript) → the deal, with the first question if any. */
export async function extractDeal(owner: number, input: ExtractInput, fetchImpl: typeof fetch = fetch, reference = new Date()) {
  const lang = input.lang || 'hi';
  const fallback = transcriptSpans(input.transcript);
  let audio: Buffer | null = null;
  if (typeof input.audio_b64 === 'string' && input.audio_b64.length) {
    try { audio = Buffer.from(input.audio_b64, 'base64'); } catch { audio = null; }
  }
  const hint = fallback.map((s) => s.text).join(' | ');
  const r = await extractDealSpans(audio, String(input.mime || ''), hint, fetchImpl);
  audio = null; // drop the only reference; never written anywhere
  let spans: DealSpan[];
  let source: 'gemini' | 'transcript';
  let notice: { code: DealExtractCode; message: string; next_step: string; say: string } | null = null;
  if (r.ok) { spans = r.spans; source = 'gemini'; }
  else {
    spans = fallback; source = 'transcript';
    notice = { code: r.code, ...DEAL_ERRORS[r.code], say: dealText(lang, r.code === 'DEAL_NO_KEY' ? 'noKey' : 'aiFailed') };
  }
  if (!spans.length) throw new DealError('DEAL_NOTHING_HEARD', dealText(lang, 'nothingHeard'), 'Say "sauda suno" and talk near the phone.', 422);
  const customers = knownCustomers(owner);
  const deal = resolveDeal(spans, { reference, customers, source });
  const q = nextQuestion(deal);
  return { deal, source, model: r.ok ? r.model : null, notice, customers, question: q ? { ...q, text: questionText(lang, q) } : null };
}

function checkDeal(raw: unknown): Deal {
  const d = raw as Deal;
  if (!d || typeof d !== 'object' || !d.price || !d.customer || !d.item || !d.advance || !d.unit || !d.quantity || !d.date || !Array.isArray(d.trace) || !Array.isArray(d.spans)) {
    throw new DealError('DEAL_BAD_INPUT', 'The deal could not be read.', 'Say "sauda suno" to listen again.');
  }
  const nums = [d.price.value, d.quantity.value, d.advance.value].filter((v) => v != null);
  if (nums.some((v) => typeof v !== 'number' || !Number.isFinite(v) || v < 0)) throw new DealError('DEAL_BAD_INPUT', 'A number in the deal is not valid.', 'Correct it by voice, for example "advance 500".');
  return d;
}

/** Totals are recomputed here from price × quantity and advance; nothing the client sent as a total is used. */
export function proposeDeal(owner: number, raw: unknown, lang = 'hi') {
  const deal = computeTotals(checkDeal(raw));
  const q = nextQuestion(deal);
  if (q) throw new DealError('DEAL_NOT_READY', questionText(lang, q), 'Answer the question first.', 409);
  const payload = dealToOrderPayload(deal);
  if (!payload) throw new DealError('DEAL_NOT_READY', dealText(lang, 'noDeal'), 'Say "sauda suno" to listen again.', 409);
  const readback = dealReadback(lang, deal, (iso) => callDateText(iso, lang))!;
  const proposal = createProposal(owner, 'order.new', payload as any, lang) as any;
  // our template read-back replaces the generic one; the proposal kind, payload and "haan" path are unchanged
  db.prepare('UPDATE proposals SET readback_text = ? WHERE id = ?').run(readback, proposal.id);
  db.prepare('INSERT INTO deal_sessions (owner_id, proposal_id, source, trace_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(owner, proposal.id, deal.source === 'gemini' ? 'gemini' : 'transcript', JSON.stringify(dealTraceRecord(deal)), 'proposed', new Date().toISOString());
  return { proposal: { ...proposal, readback_text: readback }, payload, readback };
}

/** After "haan": attach the trace to the order the existing path created. "nahi" or expiry drops it. */
export function reconcileDeals(): number {
  const rows = db.prepare(`SELECT d.id, d.owner_id, d.trace_json, p.status AS pstatus, p.resolved_at, p.expires_at, p.payload_json
    FROM deal_sessions d JOIN proposals p ON p.id = d.proposal_id WHERE d.status = 'proposed'`).all() as Array<{ id: number; owner_id: number; trace_json: string; pstatus: string; resolved_at: string | null; expires_at: string; payload_json: string }>;
  let n = 0;
  for (const r of rows) {
    if (r.pstatus === 'confirmed') {
      const p = JSON.parse(r.payload_json);
      const c = db.prepare('SELECT id FROM commitments WHERE owner_id = ? AND customer_name = ? AND created_at = ? ORDER BY id DESC LIMIT 1')
        .get(r.owner_id, p.customer_name || 'Customer', r.resolved_at) as { id: number } | undefined;
      db.transaction(() => {
        if (c) db.prepare('UPDATE commitments SET deal_trace_json = ? WHERE id = ? AND deal_trace_json IS NULL').run(r.trace_json, c.id);
        db.prepare("UPDATE deal_sessions SET status = ?, commitment_id = ? WHERE id = ?").run(c ? 'done' : 'unlinked', c?.id ?? null, r.id);
      })();
      n++;
    } else if (r.pstatus !== 'pending' || r.expires_at < new Date().toISOString()) {
      db.prepare("UPDATE deal_sessions SET status = 'dropped' WHERE id = ?").run(r.id);
    }
  }
  return n;
}

export function dealTraceFor(owner: number, commitmentId: number) {
  const row = db.prepare('SELECT deal_trace_json FROM commitments WHERE id = ? AND owner_id = ?').get(commitmentId, owner) as { deal_trace_json: string | null } | undefined;
  if (!row) throw new DealError('DEAL_ORDER_NOT_FOUND', 'No such order.', 'Open the order list.', 404);
  return row.deal_trace_json ? JSON.parse(row.deal_trace_json) : null;
}

let listening = false;
export function startDealListeners() {
  if (listening) return;
  listening = true;
  onDataChange(() => { reconcileDeals(); });
}
