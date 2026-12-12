// server/brain/slipTools.ts — Read tools for Baatcheet slips (Apni Bhasha).
// Code resolves names/refs and returns JSON; the spoken answer is composed
// here in hi/en from database values only — the AI never invents content.

import { db } from '../db.js';
import {
  getSlipMessages,
  listSlips,
  searchSlips,
  buildGuestSummary,
} from '../slipMessages.js';
import { latestClip, playLine, type ClipWho } from '../clips.js';

export interface SlipToolContext {
  ownerId: number;
  ownerLang: 'hi' | 'en';
  selectedCommitmentId?: number | null;
}

export interface SlipToolResult {
  result_data: Record<string, any>;
  spoken_reply: string;
}

const SELECTED_REFS = new Set(['', 'selected', 'us', 'usse', 'uska', 'iski', 'isme', 'is', 'yeh', 'ye', 'this', 'it', 'current', 'uska wala', 'us ticket', 'is ticket']);

function norm(s: string): string {
  return (s || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function resolveCommitment(ownerId: number, ref: string | undefined | null, selectedId?: number | null): any | null {
  if (ref == null || SELECTED_REFS.has(String(ref).trim().toLowerCase())) {
    if (selectedId) {
      const row = db.prepare('SELECT * FROM commitments WHERE id = ? AND owner_id = ?').get(selectedId, ownerId) as any;
      if (row) return row;
    }
    return db.prepare(`SELECT * FROM commitments WHERE owner_id = ? AND status NOT IN ('delivered','cancelled') ORDER BY id DESC LIMIT 1`).get(ownerId) as any || null;
  }
  const refStr = String(ref).trim();
  if (/^\d+$/.test(refStr)) {
    return db.prepare('SELECT * FROM commitments WHERE id = ? AND owner_id = ?').get(Number(refStr), ownerId) as any || null;
  }
  const rows = db.prepare('SELECT * FROM commitments WHERE owner_id = ? ORDER BY id DESC').all(ownerId) as any[];
  const q = norm(refStr);
  const matches = rows.filter((r) => {
    const cn = norm(r.customer_name || '');
    const it = norm(r.item || '');
    return cn.includes(q) || q.includes(cn) || (q.length > 2 && it.includes(q));
  });
  const exact = matches.filter((r) => norm(r.customer_name) === q);
  const pool = exact.length ? exact : matches;
  if (pool.length === 1) return pool[0];
  if (pool.length > 1) {
    const byName = new Map<string, any[]>();
    for (const r of pool) {
      const arr = byName.get(r.customer_name) || [];
      arr.push(r);
      byName.set(r.customer_name, arr);
    }
    if (byName.size === 1) {
      return pool.sort((a, b) => b.id - a.id)[0];
    }
    return { __ambiguous: true, candidates: Array.from(byName.keys()).slice(0, 5) };
  }
  return null;
}

const STR = {
  hi: {
    slipNotFound: ' slip नहीं मिली।',
    whichOne: (names: string) => `इनमें से किसका: ${names}?`,
    slipSummary: (name: string, n: number) => `${name} की slip mein ${n} message hain. `,
    customerSaid: (text: string) => `ग्राहक ने कहा: ${text}`,
    noCustomerReply: 'ग्राहक ने अभी कोई जवाब नहीं दिया.',
    noSlipData: 'इस slip में अभी कुछ record नहीं है.',
    searchResults: (n: number) => `${n} result mile. `,
    noSearchResults: 'इस शब्द से कोई slip नहीं मिली.',
    slipsCount: (n: number) => `${n} slip hain. `,
    noSlips: 'अभी कोई slip नहीं है.',
    openSlipDone: 'Slip khol di.',
  },
  en: {
    slipNotFound: ' slip not found.',
    whichOne: (names: string) => `Which one: ${names}?`,
    slipSummary: (name: string, n: number) => `${name}'s slip has ${n} messages. `,
    customerSaid: (text: string) => `The customer said: ${text}`,
    noCustomerReply: 'The customer has not replied yet.',
    noSlipData: 'Nothing is recorded in this slip yet.',
    searchResults: (n: number) => `${n} results found. `,
    noSearchResults: 'No slip matched that search.',
    slipsCount: (n: number) => `There are ${n} slips. `,
    noSlips: 'No slips yet.',
    openSlipDone: 'Opened the slip.',
  },
};

function msgInLang(m: any, lang: 'hi' | 'en'): string {
  if (lang === 'en') return m.text_en || m.text_hi || m.original_text || '';
  return m.text_hi || m.text_en || m.original_text || '';
}

export function executeSlipTool(name: string, args: Record<string, any>, ctx: SlipToolContext): SlipToolResult | null {
  const lang = ctx.ownerLang;
  const t = STR[lang];

  switch (name) {
    case 'get_slip':
    case 'get_slip_summary': {
      const comm = resolveCommitment(ctx.ownerId, args.order_ref || args.customer_name || args.query, ctx.selectedCommitmentId);
      if (comm && comm.__ambiguous) {
        return { result_data: { ambiguous: true, candidates: comm.candidates }, spoken_reply: t.whichOne(comm.candidates.join(', ')) };
      }
      if (!comm) {
        return { result_data: { found: false }, spoken_reply: t.slipNotFound };
      }
      const msgs = getSlipMessages(comm.id, ctx.ownerId);
      if (!msgs.length) {
        return { result_data: { found: true, commitment_id: comm.id, customer_name: comm.customer_name, messages: [] }, spoken_reply: t.noSlipData };
      }
      // Spoken summary: order summary from DB + count + latest customer reply
      const orderSummary = buildGuestSummary(comm, lang);
      const custMsgs = msgs.filter((m) => m.actor === 'customer');
      const lastCust = custMsgs[custMsgs.length - 1];
      let spoken = orderSummary + ' ' + t.slipSummary(comm.customer_name, msgs.length);
      if (lastCust) spoken += t.customerSaid(msgInLang(lastCust, lang));
      return {
        result_data: {
          found: true,
          commitment_id: comm.id,
          customer_name: comm.customer_name,
          item: comm.item,
          message_count: msgs.length,
          open_slip: { commitment_id: comm.id },
          messages: msgs.map((m) => ({
            id: m.id, actor: m.actor, kind: m.kind,
            text: msgInLang(m, lang), original_text: m.original_text,
            original_lang: m.original_lang, created_at: m.created_at,
            has_audio: Boolean(m.audio_recording_id),
          })),
        },
        spoken_reply: spoken,
      };
    }

    case 'latest_customer_reply': {
      const comm = resolveCommitment(ctx.ownerId, args.order_ref || args.customer_name, ctx.selectedCommitmentId);
      if (comm && comm.__ambiguous) {
        return { result_data: { ambiguous: true, candidates: comm.candidates }, spoken_reply: t.whichOne(comm.candidates.join(', ')) };
      }
      if (!comm) return { result_data: { found: false }, spoken_reply: t.slipNotFound };
      const msgs = getSlipMessages(comm.id, ctx.ownerId).filter((m) => m.actor === 'customer');
      const last = msgs[msgs.length - 1];
      if (!last) {
        return { result_data: { found: true, commitment_id: comm.id, has_reply: false }, spoken_reply: t.noCustomerReply };
      }
      return {
        result_data: { found: true, commitment_id: comm.id, has_reply: true, reply: msgInLang(last, lang), original: last.original_text, kind: last.kind, created_at: last.created_at },
        spoken_reply: t.customerSaid(msgInLang(last, lang)),
      };
    }

    case 'slip_play_clip': {
      // "play Meena's reply" / "play what I said for Meena": the clip is picked by code; the line names its stored time
      const who: ClipWho = String(args.who || '').toLowerCase() === 'owner' ? 'owner' : 'customer';
      const comm = resolveCommitment(ctx.ownerId, args.order_ref || args.customer_name, ctx.selectedCommitmentId);
      if (comm && comm.__ambiguous) {
        return { result_data: { ambiguous: true, candidates: comm.candidates }, spoken_reply: t.whichOne(comm.candidates.join(', ')) };
      }
      if (!comm) return { result_data: { found: false }, spoken_reply: `${String(args.order_ref || args.customer_name || '')}${t.slipNotFound}`.trim() };
      const clip = latestClip(ctx.ownerId, comm.id, who);
      const name = String(comm.customer_name || '');
      if (!clip) return { result_data: { found: true, commitment_id: comm.id, has_clip: false, who }, spoken_reply: playLine(lang, name, who, null) };
      return {
        result_data: { client_action: 'play_clip', found: true, has_clip: true, who, commitment_id: comm.id, recording_id: clip.recording_id, created_at: clip.created_at, duration_ms: clip.duration_ms, customer_name: name },
        spoken_reply: playLine(lang, name, who, clip),
      };
    }

    case 'list_slips': {
      const rows = listSlips(ctx.ownerId, lang);
      if (!rows.length) return { result_data: { count: 0, slips: [] }, spoken_reply: t.noSlips };
      return {
        result_data: { count: rows.length, slips: rows },
        spoken_reply: t.slipsCount(rows.length) + (lang === 'en' ? 'Open Baatcheet to see them.' : 'Baatcheet mein dekhein.'),
      };
    }

    case 'search_slips': {
      const q = String(args.query || args.q || args.text || '');
      const hits = searchSlips(ctx.ownerId, q, lang);
      if (!hits.length) return { result_data: { query: q, hits: [] }, spoken_reply: t.noSearchResults };
      return {
        result_data: { query: q, hits: hits.slice(0, 10) },
        spoken_reply: t.searchResults(hits.length),
      };
    }

    case 'open_slip': {
      const comm = resolveCommitment(ctx.ownerId, args.order_ref || args.customer_name, ctx.selectedCommitmentId);
      if (comm && comm.__ambiguous) {
        return { result_data: { ambiguous: true, candidates: comm.candidates }, spoken_reply: t.whichOne(comm.candidates.join(', ')) };
      }
      if (!comm) return { result_data: { found: false }, spoken_reply: t.slipNotFound };
      return {
        result_data: { found: true, commitment_id: comm.id, navigate_to: 'baatchet', open_slip: { commitment_id: comm.id } },
        spoken_reply: t.openSlipDone,
      };
    }

    default:
      return null;
  }
}

export const SLIP_TOOLS = new Set([
  'get_slip', 'get_slip_summary', 'latest_customer_reply', 'list_slips', 'search_slips', 'open_slip', 'slip_play_clip',
]);
