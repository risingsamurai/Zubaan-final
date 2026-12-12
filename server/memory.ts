// server/memory.ts — what Zubaan remembers about the shop (additive owner_memory table; not hash-chained).
//   learned: by code from confirmed orders — the same real item in 2+ orders of a customer → usual_item (never a generic
//            word like samaan / item / order / maal); 3+ orders → habit.
//   told:    the owner says "yaad rakho ..." → a memory.remember proposal, read back, saved only after the yes
//            through the existing proposal gate; "bhool jao" → memory.forget, also after the yes.
// Memory only SUGGESTS (a line next to a read-back) or FINDS (nicknames for resolve_reference). It never fills a write:
// no amount, date or name in a proposal ever comes from here.
import { db } from './db.js';
import { VISUAL_TITLES, type VisualData } from './brain/visual.js';

export type MemoryKind = 'customer_alias' | 'usual_item' | 'habit' | 'preference' | 'note';
export const MEMORY_KINDS: MemoryKind[] = ['customer_alias', 'usual_item', 'habit', 'preference', 'note'];
export interface MemoryRow { id: number; kind: MemoryKind; subject: string; value: string; source: 'learned' | 'told'; evidence_count: number; created_at: string; updated_at: string }

const clean = (s: unknown, n = 80) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const base = (name: string) => clean(name).replace(/\s+ji$/i, '').toLowerCase();

// Words that name no real item ("samaan", "order", "maal" ...), in hi/en/kn/mr, Roman and native script. An item made
// only of these (plus fillers like "ka", "wala") is never learned as a usual item.
const GENERIC_ITEM = new Set([
  'samaan', 'saman', 'saamaan', 'samān', 'saaman', 'item', 'items', 'order', 'orders', 'cheez', 'cheezein', 'cheeze', 'chiz', 'chij', 'cheej',
  'goods', 'maal', 'mal', 'stuff', 'thing', 'things', 'product', 'products', 'kaam', 'work', 'job', 'misc', 'other', 'others', 'sab', 'kuch', 'something',
  'वस्तु', 'सामान', 'समान', 'चीज़', 'चीज', 'चीजें', 'चीज़ें', 'माल', 'आइटम', 'ऑर्डर', 'आर्डर', 'काम', 'कुछ',
  'ಸಾಮಾನು', 'ಸಾಮಾನ', 'ವಸ್ತು', 'ವಸ್ತುಗಳು', 'ಐಟಂ', 'ಆರ್ಡರ್', 'ಮಾಲು', 'ಕೆಲಸ',
  'वस्तू', 'वस्तूं', 'काही', 'मालाचे',
]);
const FILLER = new Set(['ka', 'ki', 'ke', 'wala', 'wali', 'wale', 'the', 'a', 'an', 'some', 'का', 'की', 'के', 'वाला', 'वाली', 'वाले', 'चा', 'ची', 'चे']);
/** True when an item names nothing real: only generic words and fillers (digits ignored). */
export function isGenericItem(item: unknown): boolean {
  const words = String(item ?? '').toLowerCase().normalize('NFC').replace(/[\d.,;:!?()"'\-/]+/g, ' ').split(/\s+/).filter(Boolean).filter((w) => !FILLER.has(w));
  return words.length === 0 || words.every((w) => GENERIC_ITEM.has(w));
}

/** Remove learned usual-item rows that this rule would never create (generic words, or fewer than 2 orders).
 *  owner_memory rows only; events and hashes are never touched. Returns how many rows were removed. */
export function pruneGenericMemory(ownerId: number): number {
  const rows = db.prepare("SELECT id, value, evidence_count FROM owner_memory WHERE owner_id = ? AND kind = 'usual_item' AND source = 'learned'").all(ownerId) as any[];
  const bad = rows.filter((r) => isGenericItem(r.value) || Number(r.evidence_count) < 2);
  const del = db.prepare('DELETE FROM owner_memory WHERE id = ?');
  for (const r of bad) del.run(r.id);
  return bad.length;
}

export function listMemory(ownerId: number): MemoryRow[] {
  return db.prepare('SELECT id, kind, subject, value, source, evidence_count, created_at, updated_at FROM owner_memory WHERE owner_id = ? ORDER BY source DESC, evidence_count DESC, updated_at DESC LIMIT 200').all(ownerId) as MemoryRow[];
}

function upsertLearned(ownerId: number, kind: MemoryKind, subject: string, value: string, evidence: number, now: string) {
  const told = db.prepare("SELECT id FROM owner_memory WHERE owner_id = ? AND kind = ? AND subject = ? AND value = ? AND source = 'told'").get(ownerId, kind, subject, value);
  if (told) return; // what the owner said stays as said
  db.prepare(`INSERT INTO owner_memory (owner_id, kind, subject, value, source, evidence_count, created_at, updated_at) VALUES (?, ?, ?, ?, 'learned', ?, ?, ?)
    ON CONFLICT(owner_id, kind, subject, value) DO UPDATE SET evidence_count = excluded.evidence_count, updated_at = excluded.updated_at WHERE owner_memory.source = 'learned'`)
    .run(ownerId, kind, subject, value, evidence, now, now);
}

/** Learn from confirmed orders (code only). Returns how many entries were written or refreshed. */
export function learnFromOrders(ownerId: number): number {
  const rows = db.prepare("SELECT customer_name, item, advance_paid FROM commitments WHERE owner_id = ? AND status NOT IN ('draft') AND customer_name IS NOT NULL").all(ownerId) as any[];
  const now = new Date().toISOString();
  const byCustomer = new Map<string, { name: string; items: Map<string, { label: string; n: number }>; n: number; adv: number }>();
  for (const r of rows) {
    const k = base(r.customer_name); if (!k) continue;
    const c = byCustomer.get(k) || { name: clean(r.customer_name), items: new Map(), n: 0, adv: 0 };
    c.n++; if (Number(r.advance_paid) > 0) c.adv++;
    const it = clean(r.item, 60); const ik = it.toLowerCase().replace(/^\d+\s*/, '');
    if (ik && !isGenericItem(ik)) { const e = c.items.get(ik) || { label: it.replace(/^\d+\s*/, ''), n: 0 }; e.n++; c.items.set(ik, e); }
    byCustomer.set(k, c);
  }
  pruneGenericMemory(ownerId);
  let n = 0;
  for (const c of byCustomer.values()) {
    for (const e of c.items.values()) if (e.n >= 2) { upsertLearned(ownerId, 'usual_item', c.name, e.label, e.n, now); n++; }
    if (c.n >= 3) { upsertLearned(ownerId, 'habit', c.name, 'regular customer', c.n, now); n++; }
    if (c.n >= 3 && c.adv / c.n >= 2 / 3) { upsertLearned(ownerId, 'habit', c.name, 'usually pays an advance', c.adv, now); n++; }
  }
  return n;
}

/** Lines to say next to a read-back for this customer (suggestions only; never part of the saved write). */
export function suggestionsFor(ownerId: number, customerName: string, lang: 'hi' | 'en' = 'hi'): string[] {
  const k = base(customerName); if (!k) return [];
  const rows = (db.prepare("SELECT kind, subject, value FROM owner_memory WHERE owner_id = ? AND kind IN ('usual_item', 'preference', 'note')").all(ownerId) as any[])
    .filter((r) => base(r.subject) === k && !/\d/.test(String(r.value))).slice(0, 2); // no digits: numbers never come from memory text
  return rows.map((r) => (r.kind === 'usual_item'
    ? (lang === 'en' ? `Usually: ${r.value}.` : `Aksar: ${r.value}.`)
    : (lang === 'en' ? `Note: ${r.value}.` : `Yaad: ${r.value}.`)));
}

/** Payload for a "remember" proposal (validated; saved only after the owner's yes). */
export function rememberPayload(kind: unknown, subject: unknown, value: unknown) {
  const k = MEMORY_KINDS.includes(kind as MemoryKind) ? (kind as MemoryKind) : 'note';
  const s = clean(subject); const v = clean(value, 160);
  if (!s || !v) return null;
  return { memory_kind: k, memory_subject: s, memory_value: v };
}

/** The entry a "forget" names: by id, or by subject (+ value). */
export function findMemory(ownerId: number, id?: unknown, subject?: unknown, value?: unknown): MemoryRow | null {
  if (id != null && Number.isFinite(Number(id))) return (db.prepare('SELECT * FROM owner_memory WHERE owner_id = ? AND id = ?').get(ownerId, Number(id)) as MemoryRow) || null;
  const s = base(String(subject || '')); if (!s) return null;
  const rows = listMemory(ownerId).filter((r) => base(r.subject) === s || base(r.value) === s);
  const v = clean(value).toLowerCase();
  return (v ? rows.find((r) => r.value.toLowerCase().includes(v)) : rows[0]) || null;
}

/** Applied by executeProposal after the yes. */
export function applyMemoryProposal(ownerId: number, kind: string, payload: any): Record<string, unknown> {
  const now = new Date().toISOString();
  if (kind === 'memory.remember') {
    const p = rememberPayload(payload.memory_kind, payload.memory_subject, payload.memory_value);
    if (!p) return { memory_saved: false };
    db.prepare(`INSERT INTO owner_memory (owner_id, kind, subject, value, source, evidence_count, created_at, updated_at) VALUES (?, ?, ?, ?, 'told', 1, ?, ?)
      ON CONFLICT(owner_id, kind, subject, value) DO UPDATE SET source = 'told', updated_at = excluded.updated_at`).run(ownerId, p.memory_kind, p.memory_subject, p.memory_value, now, now);
    return { memory_saved: true };
  }
  if (kind === 'memory.forget') {
    const r = db.prepare('DELETE FROM owner_memory WHERE owner_id = ? AND id = ?').run(ownerId, Number(payload.memory_id));
    return { memory_forgotten: r.changes > 0 };
  }
  return {};
}

/** Demo seed: a few entries so the panel is not empty on a fresh demo (learned from the seeded orders + two told). */
export function seedDemoMemory(ownerId = 1) {
  learnFromOrders(ownerId);
  const now = new Date().toISOString();
  const ins = db.prepare("INSERT OR IGNORE INTO owner_memory (owner_id, kind, subject, value, source, evidence_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  ins.run(ownerId, 'customer_alias', 'Sharma ji', 'Sharmaji', 'told', 1, now, now);
  ins.run(ownerId, 'preference', 'Sharma ji', 'likes a slim collar', 'told', 1, now, now);
  ins.run(ownerId, 'note', 'Gupta ji', 'calls before coming', 'told', 1, now, now);
  ins.run(ownerId, 'preference', 'shop', 'Sunday closed', 'told', 1, now, now);
}

/** The memory list as a Command Center card (read only). Labels are the stored words; no number is invented. */
export function memoryVisual(ownerId: number, subject?: unknown): VisualData {
  const s = base(String(subject || ''));
  const rows = listMemory(ownerId).filter((r) => !s || base(r.subject) === s || base(r.value) === s).slice(0, 8);
  return {
    kind: 'list', topic: 'memory', title: { ...VISUAL_TITLES.memory }, source: 'database',
    items: rows.map((r) => ({ label: r.subject, sub: `${r.value} · ${r.kind.replace('_', ' ')} · ${r.source}` })),
  };
}

/** Demo reset: drop the old entries, then learn from the seeded orders and add the demo entries. */
export function resetDemoMemory(ownerId = 1) {
  db.prepare('DELETE FROM owner_memory WHERE owner_id = ?').run(ownerId);
  seedDemoMemory(ownerId);
}
