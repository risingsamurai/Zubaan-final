// server/designLocks.ts — Design Lock. The sketch is drawn by code from a fixed spec (shared/designLock.ts); the owner
// shapes it by voice (a draft held in memory, never saved), then "send it" PROPOSES design.send. Only the owner's yes in
// the existing gate creates the row and the token link (PUBLIC_BASE_URL, never localhost); WhatsApp opens only on the
// owner's tap. The customer approves or asks for a change on their own phone. No image or audio is stored.
import crypto from 'node:crypto';
import { parseDesignWords, cleanDesign, designCanonical, designLines, designLine, type DesignSpec, type DesignLang } from '@zubaan/shared';
import { db } from './db.js';
import { createProposal } from './assistant.js';
import { publicBaseUrl, phoneBaseUrl } from './whatsapp.js';

export class DesignError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
const L = (l: unknown) => (String(l || '').startsWith('en') ? 'en' : 'hi') as 'en' | 'hi';
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
interface Draft { spec: DesignSpec; customer: string | null; commitment_id: number | null; at: number }
const drafts = new Map<number, Draft>();

interface OrderRow { id: number; customer_name: string; customer_id: number | null }
function findOrder(owner: number, name: string | null | undefined, commitmentId?: number | null): OrderRow | null {
  if (commitmentId) {
    const r = db.prepare('SELECT id, customer_name, customer_id FROM commitments WHERE id = ? AND owner_id = ?').get(Number(commitmentId), owner) as OrderRow | undefined;
    if (r) return r;
  }
  const want = String(name || '').trim().toLowerCase().replace(/\b(ji|bhai|didi|ka|ki|ke)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!want) return null;
  const rows = db.prepare('SELECT id, customer_name, customer_id FROM commitments WHERE owner_id = ? ORDER BY id DESC LIMIT 400').all(owner) as OrderRow[];
  const norm = (s: string) => s.toLowerCase().replace(/\b(ji|bhai|didi)\b/g, ' ').replace(/\s+/g, ' ').trim();
  return rows.find((r) => norm(r.customer_name) === want) || rows.find((r) => norm(r.customer_name).split(' ')[0] === want.split(' ')[0]) || null;
}

/** "boat neck, puff sleeves…" → the draft on screen (a later sentence changes only what it names). Never saved. */
export function drawDesign(owner: number, a: { design?: unknown; customer?: unknown; fresh?: unknown; spec?: unknown; commitment_id?: unknown }, appLang: unknown) {
  const l = L(appLang);
  const prev = a?.fresh ? null : drafts.get(owner)?.spec ?? null;
  let spec: DesignSpec; let changed: string[];
  if (a?.spec && typeof a.spec === 'object') { spec = cleanDesign(a.spec); changed = []; }
  else { const p = parseDesignWords(String(a?.design || ''), prev); spec = p.spec; changed = p.changed; }
  const order = findOrder(owner, a?.customer as string, a?.commitment_id ? Number(a.commitment_id) : (drafts.get(owner)?.commitment_id ?? null));
  const d: Draft = { spec, customer: order?.customer_name ?? (a?.customer ? String(a.customer).slice(0, 60) : drafts.get(owner)?.customer ?? null), commitment_id: order?.id ?? drafts.get(owner)?.commitment_id ?? null, at: Date.now() };
  drafts.set(owner, d);
  return { spec, changed, customer: d.customer, commitment_id: d.commitment_id, lines: designLines(spec, l), line: designLine(spec, l) };
}
export function currentDraft(owner: number): Draft | null { return drafts.get(owner) ?? null; }
export function clearDraft(owner: number) { drafts.delete(owner); }

/** "send the design": proposes design.send with the exact spec on screen. Nothing is written before the yes. */
export function proposeDesignSend(owner: number, a: { customer?: unknown; spec?: unknown; commitment_id?: unknown }, appLang: unknown) {
  const l = L(appLang);
  if (a?.spec && typeof a.spec === 'object') drawDesign(owner, { spec: a.spec, customer: a.customer, commitment_id: a.commitment_id }, l);
  const d = drafts.get(owner);
  if (!d) throw new DesignError(409, 'DESIGN_NO_DRAFT', l === 'en' ? 'Say the design first, for example "boat neck, puff sleeves".' : 'Pehle design boliye, jaise "boat neck, puff sleeves".');
  const order = findOrder(owner, (a?.customer as string) || d.customer, d.commitment_id);
  const name = order?.customer_name || (a?.customer ? String(a.customer).slice(0, 60) : d.customer);
  if (!name) throw new DesignError(422, 'DESIGN_NO_CUSTOMER', l === 'en' ? 'Which customer is this design for?' : 'Yeh design kis grahak ka hai?');
  const spec = cleanDesign(d.spec);
  const parts = designLines(spec, l).join(', ');
  return createProposal(owner, 'design.send', {
    spec, customer_name: name, commitment_id: order?.id ?? null,
    readback_en: `Send ${name} this design to approve: ${parts}. Send it?`,
    readback_hi: `${name} ko yeh design pakka karne bhejoon: ${parts}. Bhejoon?`,
  } as any, l);
}

/** Applied ONLY from executeProposal after the owner's yes: the row, the fingerprint and the token link. */
export function applyDesignProposal(owner: number, kind: string, v: any): Record<string, unknown> {
  if (kind !== 'design.send') return { status: 'confirmed' };
  const spec = cleanDesign(v.spec);
  const canon = designCanonical(spec);
  const token = crypto.randomBytes(12).toString('base64url');
  const t = new Date().toISOString();
  const order = v.commitment_id ? findOrder(owner, null, Number(v.commitment_id)) : null;
  const id = Number(db.prepare("INSERT INTO design_locks (owner_id, commitment_id, customer_name, spec_json, spec_hash, token, status, created_at) VALUES (?,?,?,?,?,?,'sent',?)")
    .run(owner, order?.id ?? null, String(v.customer_name || '').slice(0, 60) || null, canon, sha(canon), token, t).lastInsertRowid);
  drafts.delete(owner);
  // the link's token is named design_token: a bare `token` in an executed proposal means an ORDER's /c/ link to the app
  const { token: design_token, ...link } = linkFor(owner, id);
  return { design_lock_id: id, design_token, ...link };
}

function phoneOf(customerId: number | null): string | null {
  if (!customerId) return null;
  const r = db.prepare('SELECT phone FROM customers WHERE id = ?').get(customerId) as { phone: string | null } | undefined;
  const digits = String(r?.phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
}
/** The link and a WhatsApp message for one design (null link when there is no public address yet). */
export function linkFor(owner: number, id: number, appLang: unknown = 'hi') {
  const row = db.prepare('SELECT * FROM design_locks WHERE id = ? AND owner_id = ?').get(id, owner) as any;
  if (!row) throw new DesignError(404, 'DESIGN_NOT_FOUND', 'Design not found.');
  const base = phoneBaseUrl(); // the share tunnel, else the laptop's Wi-Fi IP; never localhost
  const link = base ? `${base}/d/${row.token}` : null;
  const order = row.commitment_id ? findOrder(owner, null, row.commitment_id) : null;
  const phone = phoneOf(order?.customer_id ?? null);
  const l = L(appLang);
  const message = link ? (l === 'en' ? `Namaste ${row.customer_name || ''}, please look at your design and approve it: ${link}` : `Namaste ${row.customer_name || ''}, apna design dekhiye aur pakka kijiye: ${link}`) : '';
  return { token: row.token, link, customer_name: row.customer_name, phone, message, wa_url: link ? `https://wa.me/${phone ? `91${phone}` : ''}?text=${encodeURIComponent(message)}` : null, problem: link ? null : 'no_public_url' };
}

export function listDesignLocks(owner: number) {
  const rows = db.prepare('SELECT * FROM design_locks WHERE owner_id = ? ORDER BY id DESC LIMIT 50').all(owner) as any[];
  const base = phoneBaseUrl();
  return {
    items: rows.map((r) => ({ id: r.id, customer_name: r.customer_name, commitment_id: r.commitment_id, status: r.status, spec: cleanDesign(JSON.parse(r.spec_json)), spec_hash: r.spec_hash, approval_hash: r.approval_hash, customer_note: r.customer_note, created_at: r.created_at, decided_at: r.decided_at, link: base ? `${base}/d/${r.token}` : null })),
    draft: drafts.get(owner) ?? null,
  };
}

const byToken = (token: string) => db.prepare('SELECT * FROM design_locks WHERE token = ?').get(String(token || '')) as any;
/** The customer's page (token only; no login). Shows the spec; the sketch is redrawn by the page from it. */
export function designLinkView(token: string) {
  const r = byToken(token);
  if (!r) throw new DesignError(404, 'DESIGN_LINK_NOT_FOUND', 'Link nahi mila. Dukaan se naya link maangiye.');
  const shop = db.prepare('SELECT name FROM owners WHERE id = ?').get(r.owner_id) as { name: string } | undefined;
  const cust = r.commitment_id ? db.prepare('SELECT c.customer_id, cu.language FROM commitments c LEFT JOIN customers cu ON cu.id = c.customer_id WHERE c.id = ?').get(r.commitment_id) as { language: string | null } | undefined : undefined;
  const lang = String(cust?.language || '').slice(0, 2);
  return { shop_name: shop?.name || '', customer_name: r.customer_name, spec: cleanDesign(JSON.parse(r.spec_json)), spec_hash: r.spec_hash, status: r.status, customer_note: r.customer_note, approval_hash: r.approval_hash, decided_at: r.decided_at, created_at: r.created_at, lang: (['en', 'hi', 'kn', 'mr'] as string[]).includes(lang) ? lang as DesignLang : null };
}
/** Approve or ask for a change, once. An approved design cannot be changed from the link. */
export function designLinkDecide(token: string, body: { decision?: unknown; note?: unknown }) {
  const r = byToken(token);
  if (!r) throw new DesignError(404, 'DESIGN_LINK_NOT_FOUND', 'Link nahi mila.');
  const decision = body?.decision === 'approve' ? 'approved' : body?.decision === 'change' ? 'changes' : null;
  if (!decision) throw new DesignError(400, 'DESIGN_BAD_DECISION', 'Approve or change?');
  if (r.status !== 'sent') throw new DesignError(409, 'DESIGN_ALREADY_DECIDED', r.status === 'approved' ? 'Yeh design pehle hi pakka ho chuka hai.' : 'Badlaav ki baat dukaan tak pahunch gayi hai.');
  const t = new Date().toISOString();
  const note = decision === 'changes' ? String(body?.note || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 300) || null : null;
  const approval = sha(`${r.spec_hash}|${decision}|${t}`);
  db.prepare('UPDATE design_locks SET status = ?, customer_note = ?, approval_hash = ?, decided_at = ? WHERE id = ? AND status = \'sent\'').run(decision, note, approval, t, r.id);
  return designLinkView(token);
}
/** Owner side: the status of one link (polled by the screen). */
export function designStatus(owner: number, id: number) {
  const r = db.prepare('SELECT id, status, customer_note, decided_at, approval_hash FROM design_locks WHERE id = ? AND owner_id = ?').get(id, owner);
  if (!r) throw new DesignError(404, 'DESIGN_NOT_FOUND', 'Design not found.');
  return r;
}
