// server/slipMessages.ts — Baatcheet Slip: one searchable record per order.
// Fixed hi/en templates only for money/dates — never LLM. Free-text notes may
// use the LLM for translation when a key exists, with a digits/dates post-check.

import { db } from './db.js';
import { numberToWords } from '@zubaan/shared';

export type SlipActor = 'owner' | 'customer' | 'system';
export type SlipKind =
  | 'order_summary'
  | 'reply'
  | 'note'
  | 'payment'
  | 'date_change'
  | 'dispute'
  | 'system';export type SlipLang = 'hi' | 'en';
export type TranslationMethod = 'template' | 'llm' | 'none';

export interface SlipMessage {
  id: number;
  owner_id: number;
  commitment_id: number;
  actor: SlipActor;
  kind: SlipKind;
  original_text: string;
  original_lang: string;
  text_hi: string;
  text_en: string;
  translation_method: TranslationMethod;
  audio_recording_id: number | null;
  event_id: number | null;
  created_at: string;
}

// ── Amount / date formatting (code only, never LLM) ──────────────────────────

function moneyWords(amount: number, lang: SlipLang): string {
  const rupees = Math.floor(Math.abs(amount));
  const paise = Math.round((Math.abs(amount) - rupees) * 100);
  const loc = lang === 'hi' ? 'hi-IN' : 'en-IN';
  let words = numberToWords(rupees, loc);
  if (paise > 0) {
    const paiseWords = numberToWords(paise, loc)
      .replace(/रुपये|रुपये\.?|rupees?\.?/i, '')
      .trim();
    words += lang === 'hi' ? ` और ${paiseWords} पैसे` : ` and ${paiseWords} paise`;
  }
  return words;
}

const HI_MONTHS = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function fmtDate(lang: SlipLang, iso?: string | null): string {
  if (!iso) return lang === 'hi' ? 'तय नहीं' : 'not set';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = Number(m[3]);
  const mo = Number(m[2]) - 1;
  const y = m[1];
  const months = lang === 'hi' ? HI_MONTHS : EN_MONTHS;
  return lang === 'hi' ? `${d} ${months[mo]} ${y}` : `${d} ${months[mo]} ${y}`;
}

// ── Fixed templates (hi Devanagari + en) ─────────────────────────────────────

interface OrderLike {
  customer_name?: string;
  item?: string | null;
  total_amount?: number;
  advance_paid?: number;
  balance?: number;
  delivery_date?: string | null;
}

function tmpl(kind: SlipKind, lang: SlipLang, data: Record<string, any>, oneScript = false): string {
  const custRaw = String(data.customer_name || '').replace(/\s+/g, ' ').trim();
  // one "ji" only: a stored "Sharma ji" / "शर्मा जी" is not given a second one
  const custBase = custRaw.replace(/\s+(ji|jee|जी)$/i, '').trim();
  const cust = custRaw || (lang === 'hi' ? 'ग्राहक' : 'Customer');
  // one script per line: a name or item typed in Latin letters makes the Hindi line Roman Hindi (amounts in digits,
  // date by code), never Devanagari words with Latin names in the middle
  // (the customer link page only: stored slips keep their earlier form)
  const roman = oneScript && lang === 'hi' && /[A-Za-z]/.test(custRaw + ' ' + String(data.item || ''));
  const rs = (n: unknown) => { const v = Number(n || 0); return `₹${v.toLocaleString('en-IN', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`; };
  const rdate = (() => {
    const iso = data.delivery_date || data.date || data.new_date;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${Number(m[3])} ${EN_MONTHS[Number(m[2]) - 1]} ${m[1]}` : iso ? String(iso) : 'tay nahi';
  })();
  // one ji: on the customer page always; stored slips keep the earlier name + जी unless the name already has it
  const hiName = custBase ? (roman ? `${custBase} ji` : oneScript || custBase !== custRaw ? `${custBase} जी` : `${cust} जी`) : (roman ? 'Grahak ji' : 'ग्राहक जी');
  const item = data.item || '';
  const total = data.total_amount != null ? moneyWords(Number(data.total_amount), lang) : '';
  const advance = data.advance_paid != null ? moneyWords(Number(data.advance_paid), lang) : '';
  const balance = data.balance != null ? moneyWords(Number(data.balance), lang) : '';
  const amount = data.amount != null ? moneyWords(Number(data.amount), lang) : total;
  const date = fmtDate(lang, data.delivery_date || data.date || data.new_date);
  const note = data.note || '';
  const decision = data.decision || '';

  switch (kind) {
    case 'order_summary':
      if (roman) return `${hiName}, ${item ? `${item}, ` : ''}kul ${rs(data.total_amount)}, advance ${rs(data.advance_paid)}, baaki ${rs(data.balance)}, delivery ${rdate}. Kya yeh sahi hai?`;
      if (lang === 'hi') {
        return `${hiName}, ${item ? `${item}, ` : ''}कुल ${total}, एडवांस ${advance}, बाकी ${balance}, डिलीवरी ${date}. क्या यह सही है?`;
      }
      return `${cust}, ${item ? `${item}, ` : ''}total ${total}, advance ${advance}, balance ${balance}, delivery ${date}. Is this correct?`;
    case 'payment':
      if (roman) return `${hiName}, ${rs(data.amount ?? data.total_amount)} ki payment mili. Baaki ${rs(data.balance)}.`;
      if (lang === 'hi') return `${hiName}, ${amount} की पेमेंट मिली. बाकी ${balance}.`;
      return `${cust}, payment of ${amount} received. Balance ${balance} remaining.`;
    case 'date_change':
      if (roman) return `${hiName}, delivery ki tareekh ${rdate} kar di gayi.`;
      if (lang === 'hi') return `${hiName}, डिलीवरी तारीख ${date} कर दी गई.`;
      return `${cust}, delivery date changed to ${date}.`;
    case 'dispute':
      if (roman) return `${hiName}, aapke order par aapatti darj hui${note ? `: ${note}` : ''}.`;
      if (lang === 'hi') return `${hiName}, आपके ऑर्डर पर आपत्ति दर्ज हुई${note ? `: ${note}` : ''}.`;
      return `${cust}, a dispute was recorded on your order${note ? `: ${note}` : ''}.`;
    case 'reply':
      if (decision === 'haan' || decision === 'yes') {
        if (roman) return `${cust} ne pushti ki: haan, sahi hai.`;
        return lang === 'hi' ? `${cust} ने पुष्टि की: हाँ, सही है.` : `${cust} confirmed: yes, that is correct.`;
      }
      if (roman) return `${cust} ne aapatti jatayi${note ? `: ${note}` : ''}.`;
      if (lang === 'hi') return `${cust} ने आपत्ति जताई${note ? `: ${note}` : ''}.`;
      return `${cust} raised an objection${note ? `: ${note}` : ''}.`;
    case 'note':
    case 'system':
    default:
      return note || (lang === 'hi' ? 'रिकॉर्ड अपडेट हुआ.' : 'Record updated.');
  }
}

// ── Optional LLM translation for free-text notes (digits/dates post-check) ────

function extractCheckTokens(s: string): string[] {
  const tokens: string[] = [];
  const digits = s.match(/\d[\d,]*(?:\.\d+)?/g) || [];
  tokens.push(...digits.map((d) => d.replace(/,/g, '')));
  const dates = s.match(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g) || [];
  tokens.push(...dates);
  return tokens.sort();
}

async function llmTranslate(text: string, from: SlipLang, to: SlipLang): Promise<string | null> {
  const provider = (process.env.LLM_PROVIDER || '').toLowerCase();
  const key = process.env.GROQ_API_KEY || process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || '';
  if (!key) return null;
  let baseUrl = 'https://api.openai.com/v1';
  let model = process.env.LLM_MODEL || 'gpt-4o-mini';
  if (provider === 'groq') {
    baseUrl = 'https://api.groq.com/openai/v1';
    model = process.env.LLM_MODEL || 'llama-3.3-70b-versatile';
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 300,
        messages: [
          { role: 'system', content: `Translate the user's message from ${from === 'hi' ? 'Hindi' : 'English'} to ${to === 'hi' ? 'Hindi (Devanagari)' : 'English'}. Output ONLY the translation. Never change or add numbers, dates or names.` },
          { role: 'user', content: text },
        ],
      }),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!resp.ok) return null;
    const json = (await resp.json()) as any;
    const out = (json.choices?.[0]?.message?.content || '').trim();
    if (!out) return null;
    // Post-check: digits and dates must match the original exactly
    const a = extractCheckTokens(text);
    const b = extractCheckTokens(out);
    if (JSON.stringify(a) !== JSON.stringify(b)) return null;
    return out;
  } catch {
    return null;
  }
}

// ── Write path ────────────────────────────────────────────────────────────────

function ftsAvailable(): boolean {
  try {
    db.prepare('SELECT slip_message_id FROM slip_fts LIMIT 1').get();
    return true;
  } catch {
    return false;
  }
}

export function insertSlipMessage(input: {
  ownerId: number;
  commitmentId: number;
  actor: SlipActor;
  kind: SlipKind;
  originalText: string;
  originalLang?: string | null;
  textHi?: string;
  textEn?: string;
  translationMethod?: TranslationMethod;
  data?: Record<string, any>;
  audioRecordingId?: number | null;
  eventId?: number | null;
  customerName?: string;
  item?: string;
  /** Backfill mode: render only originalLang, leave the other language blank, method 'none'. */
  backfillOriginalOnly?: boolean;
}): number {
  const kind = input.kind;
  const data = input.data || {};
  const origLang: SlipLang = (input.originalLang || 'hi').toLowerCase().startsWith('en') ? 'en' : 'hi';

  let textHi = input.textHi ?? '';
  let textEn = input.textEn ?? '';
  let method: TranslationMethod = input.translationMethod || 'template';

  // Template kinds always render both languages from DB values
  const TEMPLATE_KINDS: SlipKind[] = ['order_summary', 'payment', 'date_change', 'dispute', 'reply'];
  if (input.backfillOriginalOnly && TEMPLATE_KINDS.includes(kind)) {
    // a backfilled money/date slip: both languages come from the same template and DB values (never a model)
    textHi = tmpl(kind, 'hi', data);
    textEn = tmpl(kind, 'en', data);
    method = 'template';
  } else if (input.backfillOriginalOnly) {
    const rendered = tmpl(kind === 'system' ? 'note' : kind, origLang, data);
    if (origLang === 'hi') textHi = rendered; else textEn = rendered;
    method = 'none';
  } else if (TEMPLATE_KINDS.includes(kind)) {
    textHi = tmpl(kind, 'hi', { ...data, note: input.originalText && kind !== 'reply' ? input.originalText : data.note });
    textEn = tmpl(kind, 'en', { ...data, note: input.originalText && kind !== 'reply' ? input.originalText : data.note });
    method = 'template';
  } else {
    // note/system: original only; other language filled by caller (LLM or blank)
    if (!textHi && !textEn) {
      textHi = origLang === 'hi' ? input.originalText : '';
      textEn = origLang === 'en' ? input.originalText : '';
      method = 'none';
    }
  }

  const now = new Date().toISOString();
  const info = db
    .prepare(`INSERT INTO slip_messages
      (owner_id, commitment_id, actor, kind, original_text, original_lang, text_hi, text_en, translation_method, audio_recording_id, event_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(
      input.ownerId,
      input.commitmentId,
      input.actor,
      kind,
      input.originalText,
      origLang,
      textHi,
      textEn,
      method,
      input.audioRecordingId ?? null,
      input.eventId ?? null,
      now
    );
  const id = Number(info.lastInsertRowid);

  if (ftsAvailable()) {
    try {
      db.prepare(`INSERT INTO slip_fts (slip_message_id, commitment_id, original_text, text_hi, text_en, customer_name, item)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(id, input.commitmentId, input.originalText, textHi, textEn, input.customerName || '', input.item || '');
    } catch { /* FTS is best-effort */ }
  }
  return id;
}

/** Convenience: write a slip for a confirmed order / payment / date change. */
export function writeOrderEventSlip(
  kind: 'order_summary' | 'payment' | 'date_change' | 'dispute' | 'reply',
  ownerId: number,
  commitmentId: number,
  data: Record<string, any>,
  opts?: { actor?: SlipActor; originalText?: string; originalLang?: string; eventId?: number | null; audioRecordingId?: number | null }
): number {
  const cust = (data.customer_name as string) || '';
  const item = (data.item as string) || '';
  return insertSlipMessage({
    ownerId,
    commitmentId,
    actor: opts?.actor || 'system',
    kind,
    originalText: opts?.originalText || tmpl(kind, 'hi', data),
    originalLang: opts?.originalLang || 'hi',
    data,
    eventId: opts?.eventId ?? null,
    audioRecordingId: opts?.audioRecordingId ?? null,
    customerName: cust,
    item,
  });
}

// ── Read path ────────────────────────────────────────────────────────────────

export function getSlipMessages(commitmentId: number, ownerId?: number): SlipMessage[] {
  const sql = ownerId != null
    ? 'SELECT * FROM slip_messages WHERE commitment_id = ? AND owner_id = ? ORDER BY created_at ASC, id ASC'
    : 'SELECT * FROM slip_messages WHERE commitment_id = ? ORDER BY created_at ASC, id ASC';
  const stmt = ownerId != null
    ? db.prepare(sql)
    : db.prepare('SELECT * FROM slip_messages WHERE commitment_id = ? ORDER BY created_at ASC, id ASC');
  return (ownerId != null ? stmt.all(commitmentId, ownerId) : stmt.all(commitmentId)) as SlipMessage[];
}

export interface SlipListRow {
  commitment_id: number;
  customer_name: string;
  item: string | null;
  status: string;
  balance: number;
  total_amount: number;
  last_kind: string;
  last_text: string;
  last_actor: string;
  last_at: string;
  message_count: number;
}

export function listSlips(ownerId: number, ownerLang: SlipLang = 'hi'): SlipListRow[] {
  const comms = db
    .prepare(`SELECT c.id, c.customer_name, c.item, c.status, c.balance, c.total_amount
              FROM commitments c WHERE c.owner_id = ? ORDER BY c.id DESC`)
    .all(ownerId) as any[];
  const rows: SlipListRow[] = [];
  for (const c of comms) {
    const msgs = getSlipMessages(c.id, ownerId);
    if (!msgs.length) continue;
    const last = msgs[msgs.length - 1];
    rows.push({
      commitment_id: c.id,
      customer_name: c.customer_name,
      item: c.item || null,
      status: c.status,
      balance: c.balance,
      total_amount: c.total_amount,
      last_kind: last.kind,
      last_text: ownerLang === 'en' ? last.text_en || last.text_hi : last.text_hi || last.text_en,
      last_actor: last.actor,
      last_at: last.created_at,
      message_count: msgs.length,
    });
  }
  return rows;
}

export interface SlipSearchHit {
  slip_message_id: number;
  commitment_id: number;
  customer_name: string;
  item: string | null;
  actor: string;
  kind: string;
  matched_text: string;
  matched_lang: 'original' | 'hi' | 'en';
  snippet: string;
  created_at: string;
}

// ── cross-script match: Devanagari is transliterated, then both sides are reduced to a consonant skeleton ──
const DEVA: Record<string, string> = {
  'क': 'k', 'ख': 'k', 'ग': 'g', 'घ': 'g', 'ङ': 'n', 'च': 'c', 'छ': 'c', 'ज': 'j', 'झ': 'j', 'ञ': 'n', 'ट': 't', 'ठ': 't', 'ड': 'd', 'ढ': 'd', 'ण': 'n',
  'त': 't', 'थ': 't', 'द': 'd', 'ध': 'd', 'न': 'n', 'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'b', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 's', 'ष': 's', 'स': 's', 'ह': 'h',
  'ज़': 'z', 'फ़': 'f', 'ड़': 'r', 'ढ़': 'r', 'क़': 'k', 'ख़': 'k', 'ग़': 'g', '़': '',
};
/** consonant skeleton of one word in either script: "delivery"/"डिलीवरी" → "dlvr", "hazaar"/"हज़ार" → "hzr" */
export function soundKey(word: string): string {
  let w = word.toLowerCase().normalize('NFC');
  w = w.replace(/([\u0915-\u0939])\u093C/g, (_m, c) => DEVA[c + '\u093C'] ?? DEVA[c] ?? ''); // nukta pairs: ज़ → z, फ़ → f
  w = w.replace(/[\u0900-\u097F]/g, (ch) => (ch in DEVA ? DEVA[ch] : ''));
  w = w.replace(/ph/g, 'f').replace(/[wv]/g, 'v').replace(/ch/g, 'c').replace(/(.)h/g, (m, a) => (/[kgtdbcjp]/.test(a) ? a : m)).replace(/q/g, 'k').replace(/x/g, 'ks');
  w = w.replace(/[^a-z]/g, '').replace(/[aeiouy]/g, '');
  return w.replace(/(.)\1+/g, '$1');
}
function soundMatches(ownerId: number, q: string): any[] {
  const keys = q.split(/[\s,.;:!?]+/).map(soundKey).filter((k) => k.length >= 3);
  if (!keys.length) return [];
  const rows = db.prepare(`SELECT sm.*, c.customer_name, c.item FROM slip_messages sm
              JOIN commitments c ON c.id = sm.commitment_id
              WHERE sm.owner_id = ? ORDER BY sm.created_at DESC LIMIT 2000`).all(ownerId) as any[];
  return rows.filter((m) => {
    const words = new Set(`${m.original_text || ''} ${m.text_hi || ''} ${m.text_en || ''} ${m.customer_name || ''} ${m.item || ''}`.split(/[\s,.;:!?()]+/).map(soundKey).filter(Boolean));
    return keys.every((k) => words.has(k));
  }).slice(0, 50);
}

function likeEscape(s: string): string {
  return s.replace(/[%_\\]/g, (m) => `\\${m}`);
}

export function searchSlips(ownerId: number, query: string, ownerLang: SlipLang = 'hi'): SlipSearchHit[] {
  const direct = searchSlipsDirect(ownerId, query, ownerLang);
  // Hindi across scripts by sound ("डिलीवरी" ↔ "delivery", "हज़ार" ↔ "hazaar"): either script finds the same slips
  const seen = new Set(direct.map((h) => h.slip_message_id));
  const q = (query || '').trim();
  const extra = q ? soundMatches(ownerId, q).filter((m) => !seen.has(m.id)).map((m) => toHit(m, q)) : [];
  return [...direct, ...extra].slice(0, 50);
}

function toHit(m: any, q: string): SlipSearchHit {
  const matched = pickMatched(m, q);
  return { slip_message_id: m.id, commitment_id: m.commitment_id, customer_name: m.customer_name, item: m.item || null, actor: m.actor, kind: m.kind, matched_text: matched.text, matched_lang: matched.lang, snippet: snippet(matched.text, q), created_at: m.created_at };
}

function searchSlipsDirect(ownerId: number, query: string, ownerLang: SlipLang = 'hi'): SlipSearchHit[] {
  const q = (query || '').trim();
  if (!q) return [];
  const comms = db
    .prepare('SELECT id, customer_name, item FROM commitments WHERE owner_id = ?')
    .all(ownerId) as any[];
  const commMap = new Map(comms.map((c) => [c.id, c]));

  // FTS5 path
  if (ftsAvailable()) {
    try {
      const ftsQuery = q.split(/\s+/).map((w) => `"${w.replace(/"/g, '')}"`).join(' ');
      const hits = db
        // only this owner's live orders, filtered BEFORE the limit (rows of cleared/reset orders stay in the index)
        .prepare(`SELECT f.slip_message_id, f.commitment_id, f.original_text, f.text_hi, f.text_en
                  FROM slip_fts f JOIN commitments c ON c.id = f.commitment_id AND c.owner_id = ?
                  WHERE slip_fts MATCH ?
                  ORDER BY rank LIMIT 50`)
        .all(ownerId, ftsQuery) as any[];
      const out: SlipSearchHit[] = [];
      for (const h of hits) {
        const comm = commMap.get(h.commitment_id);
        if (!comm) continue;
        const msg = db.prepare('SELECT * FROM slip_messages WHERE id = ? AND owner_id = ?').get(h.slip_message_id, ownerId) as any;
        if (!msg) continue;
        const matched = pickMatched(h, q);
        out.push({
          slip_message_id: h.slip_message_id,
          commitment_id: h.commitment_id,
          customer_name: comm.customer_name,
          item: comm.item || null,
          actor: msg.actor,
          kind: msg.kind,
          matched_text: matched.text,
          matched_lang: matched.lang,
          snippet: snippet(matched.text, q),
          created_at: msg.created_at,
        });
      }
      if (out.length) return out;
    } catch { /* fall through to LIKE */ }
  }

  // LIKE fallback across original + both languages + customer/item
  const like = `%${likeEscape(q)}%`;
  const msgs = db
    .prepare(`SELECT sm.*, c.customer_name, c.item FROM slip_messages sm
              JOIN commitments c ON c.id = sm.commitment_id
              WHERE sm.owner_id = ? AND (
                sm.original_text LIKE ? ESCAPE '\\' OR sm.text_hi LIKE ? ESCAPE '\\' OR sm.text_en LIKE ? ESCAPE '\\'
                OR c.customer_name LIKE ? ESCAPE '\\' OR c.item LIKE ? ESCAPE '\\'
              )
              ORDER BY sm.created_at DESC LIMIT 50`)
    .all(ownerId, like, like, like, like, like) as any[];
  const out: SlipSearchHit[] = [];
  for (const m of msgs) {
    const matched = pickMatched(m, q);
    out.push({
      slip_message_id: m.id,
      commitment_id: m.commitment_id,
      customer_name: m.customer_name,
      item: m.item || null,
      actor: m.actor,
      kind: m.kind,
      matched_text: matched.text,
      matched_lang: matched.lang,
      snippet: snippet(matched.text, q),
      created_at: m.created_at,
    });
  }
  return out;
}

function pickMatched(row: any, q: string): { text: string; lang: SlipSearchHit['matched_lang'] } {
  const lower = q.toLowerCase();
  const fields: Array<[string, SlipSearchHit['matched_lang']]> = [
    [row.text_hi || '', 'hi'],
    [row.text_en || '', 'en'],
    [row.original_text || '', 'original'],
  ];
  for (const [text, lang] of fields) {
    if (text.toLowerCase().includes(lower)) return { text, lang };
  }
  return { text: row.original_text || '', lang: 'original' };
}

function snippet(text: string, q: string, radius = 40): string {
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text.slice(0, radius * 2);
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + q.length + radius);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

// ── Backfill: build slips from existing events for existing orders ────────────

export function backfillSlips(ownerId: number): number {
  const comms = db.prepare('SELECT * FROM commitments WHERE owner_id = ?').all(ownerId) as any[];
  let created = 0;
  for (const c of comms) {
    const existing = db.prepare('SELECT COUNT(*) as n FROM slip_messages WHERE commitment_id = ?').get(c.id) as any;
    if (existing.n > 0) continue;
    const events = db
      .prepare('SELECT * FROM events WHERE commitment_id = ? ORDER BY version ASC')
      .all(c.id) as any[];
    for (const e of events) {
      let kind: SlipKind = 'system';
      if (e.type === 'created' || e.type === 'order.created') kind = 'order_summary';
      else if (e.type === 'payment' || e.type === 'payment.recorded') kind = 'payment';
      else if (e.type === 'date' || e.type === 'delivery.date_changed') kind = 'date_change';
      else if (e.type === 'disputed' || e.type === 'dispute.opened' || e.type === 'dispute.resolved') kind = 'dispute';
      else if (e.type === 'acknowledged' || e.type === 'customer.response' || e.type === 'customer.reply') kind = 'reply';
      let payload: any = {};
      try { payload = JSON.parse(e.payload_json || '{}'); } catch { }
      const data = {
        customer_name: c.customer_name,
        item: c.item || payload.item || '',
        total_amount: payload.total_amount ?? c.total_amount,
        advance_paid: payload.advance_paid ?? c.advance_paid,
        balance: payload.balance ?? c.balance,
        delivery_date: payload.delivery_date ?? c.delivery_date,
        amount: payload.amount,
        date: payload.new_date || payload.delivery_date,
        note: payload.note || payload.transcript || '',
        // an "acknowledged" event is the customer's yes (it carries no decision field)
        decision: payload.decision || (e.type === 'acknowledged' ? 'haan' : ''),
      };
      const originalText = tmpl(kind === 'system' ? 'note' : kind, 'hi', data);
      insertSlipMessage({
        ownerId,
        commitmentId: c.id,
        actor: e.actor === 'customer' ? 'customer' : e.actor === 'system' ? 'system' : 'owner',
        kind,
        originalText,
        originalLang: 'hi',
        data,
        eventId: e.id,
        customerName: c.customer_name,
        item: c.item || '',
        backfillOriginalOnly: true,
      });
      created++;
    }
    if (!events.length) {
      // order with no events: still create a summary slip from commitment data
      const data = {
        customer_name: c.customer_name, item: c.item, total_amount: c.total_amount,
        advance_paid: c.advance_paid, balance: c.balance, delivery_date: c.delivery_date,
      };
      insertSlipMessage({
        ownerId, commitmentId: c.id, actor: 'system', kind: 'order_summary',
        originalText: tmpl('order_summary', 'hi', data), originalLang: 'hi', data,
        customerName: c.customer_name, item: c.item || '', backfillOriginalOnly: true,
      });
      created++;
    }
  }
  return created;
}

// ── Customer language preference ─────────────────────────────────────────────

export function getCustomerPreferredLang(customerId: number | null | undefined): SlipLang | null {
  if (!customerId) return null;
  const row = db.prepare('SELECT preferred_lang FROM customers WHERE id = ?').get(customerId) as any;
  const l = row?.preferred_lang;
  return l === 'hi' || l === 'en' ? l : null;
}

export function setCustomerPreferredLang(customerId: number | null | undefined, lang: string | null): void {
  if (!customerId || (lang !== 'hi' && lang !== 'en' && lang !== null)) return;
  db.prepare('UPDATE customers SET preferred_lang = ? WHERE id = ?').run(lang, customerId);
}

export function setTokenPreferredLang(token: string, lang: string | null): void {
  if (lang !== 'hi' && lang !== 'en' && lang !== null) return;
  db.prepare('UPDATE guest_tokens SET preferred_lang = ? WHERE token = ?').run(lang, token);
}

export function getTokenPreferredLang(token: string): SlipLang | null {
  const row = db.prepare('SELECT preferred_lang FROM guest_tokens WHERE token = ?').get(token) as any;
  const l = row?.preferred_lang;
  return l === 'hi' || l === 'en' ? l : null;
}

/** Guest-page spoken/written summary for an order in one language, from DB values only. */
export function buildGuestSummary(comm: OrderLike, lang: SlipLang): string {
  return tmpl('order_summary', lang, {
    customer_name: comm.customer_name,
    item: comm.item || '',
    total_amount: comm.total_amount,
    advance_paid: comm.advance_paid,
    balance: comm.balance,
    delivery_date: comm.delivery_date,
  }, true); // the customer page: one script, one ji
}

// ── Async note translation helper (used by routes for free-text replies) ─────

export async function translateNote(text: string, from: SlipLang, to: SlipLang): Promise<{ text: string; method: TranslationMethod } | null> {
  if (!text || from === to) return null;
  const out = await llmTranslate(text, from, to);
  if (!out) return null;
  return { text: out, method: 'llm' };
}

export function digitsAndDatesMatch(a: string, b: string): boolean {
  return JSON.stringify(extractCheckTokens(a)) === JSON.stringify(extractCheckTokens(b));
}
