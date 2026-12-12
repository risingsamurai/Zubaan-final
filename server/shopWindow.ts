// server/shopWindow.ts — Bolo Aur Becho: products, the public shop window, visitor order requests.
// Rules: prices/quantities come from code-parsed speech; AI only suggests name/category/colours/description;
// every owner write happens after "haan" (client asks, server stores); a visitor request becomes an order
// only through the existing proposal -> "haan" path, and stock drops only after that order exists.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db, dataDir } from './db.js';
import { cleanProductPhoto } from './images.js';
import { suggestProduct, type ProductSuggestion, type VisionResult } from './providers/geminiVision.js';
import { geminiTranslate } from './providers/geminiTranslate.js';
import { createProposal } from './assistant.js';
import { broadcast, onDataChange } from './dataBus.js';
import {
  parsePriceQty, parseAnswerNumber, coloursIn, normaliseColour, agentStep, isAgentTool, nameCore,
  type AgentState, type AgentAction, type AgentProduct,
} from '@zubaan/shared';

export const productsDir = path.join(dataDir, 'products');
const ensureDir = () => { if (!fs.existsSync(productsDir)) fs.mkdirSync(productsDir, { recursive: true }); };
const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');
const nowIso = () => new Date().toISOString();

// ── Drafts (between "photo lo" and "haan"): memory only, 30 minutes ──
export interface ProductDraft {
  id: string; owner_id: number; photo_sha256: string; transcript: string; lang: string;
  suggestion: ProductSuggestion | null; ai_status: string; ai_model?: string;
  name: string; colours: string[]; description: string; price: number | null; quantity: number | null;
  missing: Array<'price' | 'quantity'>; created_at: number;
}
const drafts = new Map<string, ProductDraft>();
const DRAFT_TTL = 30 * 60 * 1000;
function sweepDrafts() { const t = Date.now(); for (const [k, d] of drafts) if (t - d.created_at > DRAFT_TTL) drafts.delete(k); }
const missingOf = (d: { price: number | null; quantity: number | null }) =>
  [...(d.price == null ? ['price' as const] : []), ...(d.quantity == null ? ['quantity' as const] : [])];

/** Without AI the owner's own words are the description; the name is the words before the first number. */
function dictationName(transcript: string): string {
  const head = transcript.split(/[,.।]|\d|₹|\b(?:daam|price|keemat|rupaye|piece)\b/i)[0].trim();
  return (head || transcript).split(/\s+/).slice(0, 5).join(' ').slice(0, 60) || 'Product';
}

export async function createDraft(ownerId: number, photo: Buffer, transcript: string, lang: string,
  vision: (p: Buffer, s: string, l: string) => Promise<VisionResult> = suggestProduct): Promise<ProductDraft> {
  sweepDrafts();
  const clean = cleanProductPhoto(photo);
  ensureDir();
  const photoSha = sha(clean);
  fs.writeFileSync(path.join(productsDir, `${photoSha}.jpg`), clean);
  const pq = parsePriceQty(transcript); // CODE reads price and quantity; the AI result has none
  const ai = await vision(clean, transcript, lang);
  const spokenColours = coloursIn(transcript);
  const aiColours = ai.ok ? ai.suggestion.colours.map((c) => normaliseColour(c) || c).filter(Boolean) : [];
  const colours = [...new Set([...spokenColours, ...aiColours])].slice(0, 6);
  const d: ProductDraft = {
    id: crypto.randomBytes(8).toString('hex'), owner_id: ownerId, photo_sha256: photoSha, transcript, lang,
    suggestion: ai.ok ? ai.suggestion : null, ai_status: ai.ok ? 'ok' : ai.code, ai_model: ai.ok ? ai.model : undefined,
    name: ai.ok ? ai.suggestion.name : dictationName(transcript),
    colours, description: ai.ok && ai.suggestion.description ? ai.suggestion.description : transcript,
    price: pq.price, quantity: pq.quantity, missing: [], created_at: Date.now(),
  };
  d.missing = missingOf(d);
  drafts.set(d.id, d);
  return d;
}

export function getDraft(id: string, ownerId: number): ProductDraft | null {
  const d = drafts.get(id);
  return d && d.owner_id === ownerId ? d : null;
}

/** The owner's answer to "Daam kitna hai?" / "Kitne piece?" — parsed by code; still missing = ask again. */
export function answerDraft(id: string, ownerId: number, text: string): { draft: ProductDraft; field: 'price' | 'quantity' | null; accepted: boolean } | null {
  const d = getDraft(id, ownerId);
  if (!d) return null;
  const field = d.missing[0] ?? null;
  if (!field) return { draft: d, field: null, accepted: false };
  const pq = parsePriceQty(text); // a full sentence may carry both ("3500 rupaye, 4 piece")
  if (pq.price != null && d.price == null) d.price = pq.price;
  if (pq.quantity != null && d.quantity == null) d.quantity = pq.quantity;
  if (field === 'price' && d.price == null) { const v = parseAnswerNumber(text, 'price'); if (v != null) d.price = v; }
  if (field === 'quantity' && d.quantity == null) { const v = parseAnswerNumber(text, 'quantity'); if (v != null) d.quantity = v; }
  d.missing = missingOf(d);
  return { draft: d, field, accepted: !d.missing.includes(field) };
}

export interface ProductRow {
  id: number; owner_id: number; name: string; category: string | null; colours_json: string; description: string | null; description_lang: string | null;
  translations_json: string; price: number; quantity: number; photo_sha256: string | null; voice_sha256: string | null; status: string; created_at: string; updated_at: string;
}

const fail = (code: string, message: string) => Object.assign(new Error(message), { code });

/** After the owner's "haan": the draft becomes a product. The owner's own voice clip is kept. */
export function saveProduct(draftId: string, ownerId: number, voice?: Buffer | null): ProductRow {
  const d = getDraft(draftId, ownerId);
  if (!d) throw fail('PRODUCT_DRAFT_EXPIRED', 'Draft not found or expired.');
  if (d.price == null || d.quantity == null) throw fail('PRODUCT_INCOMPLETE', 'Price and quantity are needed first.');
  let voiceSha: string | null = null;
  if (voice && voice.length > 0) {
    if (voice.length > 2_000_000) throw fail('PRODUCT_VOICE_TOO_BIG', 'The voice clip is too long.');
    ensureDir();
    voiceSha = sha(voice);
    fs.writeFileSync(path.join(productsDir, `${voiceSha}.webm`), voice);
  }
  const t = nowIso();
  const info = db.prepare(`
    INSERT INTO products (owner_id, name, category, colours_json, description, description_lang, price, quantity, photo_sha256, voice_sha256, source_text, ai_json, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(ownerId, d.name, d.suggestion?.category || null, JSON.stringify(d.colours), d.description, d.lang.slice(0, 2), d.price, d.quantity,
    d.photo_sha256, voiceSha, d.transcript, d.suggestion ? JSON.stringify({ ...d.suggestion, model: d.ai_model }) : null,
    d.quantity > 0 ? 'active' : 'out_of_stock', t, t);
  drafts.delete(draftId);
  broadcast('product.saved');
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(info.lastInsertRowid)) as ProductRow;
  void translateProduct(row.id);
  return row;
}

/** Descriptions in the other languages, machine-translated and marked "anuvaad". Prices are never in this path. */
export async function translateProduct(id: number): Promise<void> {
  const p = db.prepare('SELECT id, description, description_lang FROM products WHERE id = ?').get(id) as { id: number; description: string | null; description_lang: string | null } | undefined;
  if (!p?.description || !process.env.GEMINI_API_KEY) return;
  const from = (['hi', 'en', 'kn', 'mr'].includes(p.description_lang || '') ? p.description_lang : 'hi') as 'hi' | 'en' | 'kn' | 'mr';
  const out: Record<string, { text: string; anuvaad: true; model: string }> = {};
  for (const to of (['hi', 'en', 'kn', 'mr'] as const).filter((l) => l !== from)) {
    const r = await geminiTranslate(p.description, from, to);
    if (r.ok) out[to] = { text: r.translation, anuvaad: true, model: r.model };
  }
  if (Object.keys(out).length) {
    db.prepare('UPDATE products SET translations_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(out), nowIso(), id);
    broadcast('product.translated');
  }
}

export function listProducts(ownerId: number): ProductRow[] {
  return db.prepare('SELECT * FROM products WHERE owner_id = ? ORDER BY id DESC').all(ownerId) as ProductRow[];
}

/** Products whose name matches what was said ("saree" -> "Laal Banarasi Saree"). */
export function findProducts(ownerId: number, said: string): ProductRow[] {
  const core = nameCore(said);
  if (!core) return [];
  const words = core.split(' ');
  return listProducts(ownerId).filter((p) => {
    const n = nameCore(p.name);
    return n === core || words.every((w) => n.split(' ').some((x) => x === w || x.startsWith(w)));
  });
}

export function setProductPrice(ownerId: number, id: number, price: number): ProductRow | null {
  if (!(price > 0 && price <= 10000000)) return null;
  const r = db.prepare('UPDATE products SET price = ?, updated_at = ? WHERE id = ? AND owner_id = ?').run(price, nowIso(), id, ownerId);
  if (!r.changes) return null;
  broadcast('product.updated');
  return db.prepare('SELECT * FROM products WHERE id = ?').get(id) as ProductRow;
}

export function setOutOfStock(ownerId: number, id: number): ProductRow | null {
  const r = db.prepare("UPDATE products SET quantity = 0, status = 'out_of_stock', updated_at = ? WHERE id = ? AND owner_id = ?").run(nowIso(), id, ownerId);
  if (!r.changes) return null;
  broadcast('product.updated');
  return db.prepare('SELECT * FROM products WHERE id = ?').get(id) as ProductRow;
}

export function shopTokenFor(ownerId: number): string {
  const row = db.prepare('SELECT token FROM shop_links WHERE owner_id = ?').get(ownerId) as { token: string } | undefined;
  if (row) return row.token;
  const token = crypto.randomBytes(12).toString('hex');
  db.prepare('INSERT INTO shop_links (token, owner_id, created_at) VALUES (?, ?, ?)').run(token, ownerId, nowIso());
  return token;
}

// ── Public views: no owner phone, no source text, no raw AI output ──
export function publicProduct(p: ProductRow) {
  return {
    id: p.id, name: p.name, category: p.category, colours: JSON.parse(p.colours_json || '[]') as string[],
    description: p.description, description_lang: p.description_lang, translations: JSON.parse(p.translations_json || '{}'),
    price: p.price, available: p.quantity > 0 && p.status !== 'out_of_stock', left: p.quantity,
    photo_url: p.photo_sha256 ? `/api/public/p/${p.id}/photo` : null, voice_url: p.voice_sha256 ? `/api/public/p/${p.id}/voice` : null,
  };
}

// ── Rate limits (per hashed IP, memory only) ──
const SALT = crypto.randomBytes(16).toString('hex');
export function ipHash(ip: string) { return crypto.createHash('sha256').update(SALT + ip).digest('hex').slice(0, 16); }
const buckets = new Map<string, number[]>();
export const RATE_LIMITS = { agent: [40, 10 * 60 * 1000], submit: [3, 60 * 60 * 1000] } as const;
export function rateLimited(kind: 'agent' | 'submit', ip: string, now = Date.now()): boolean {
  const [limit, windowMs] = RATE_LIMITS[kind];
  const key = `${kind}:${ipHash(ip)}`;
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) { buckets.set(key, hits); return true; }
  hits.push(now);
  buckets.set(key, hits);
  return false;
}
export function resetRateLimits() { buckets.clear(); }

/** Run the agent's action. Only the two allowed tools exist; anything else is refused. */
export function runAgentAction(ownerId: number, action: AgentAction | { tool: string }, ctx: { ip: string; lang: string }): { request_id?: number } {
  if (!isAgentTool(action.tool)) throw fail('AGENT_TOOL_NOT_ALLOWED', `Tool not allowed: ${action.tool}`);
  if (action.tool === 'ask') return {};
  const a = action as Extract<AgentAction, { tool: 'submit_request' }>;
  const p = db.prepare('SELECT * FROM products WHERE id = ? AND owner_id = ?').get(a.args.product_id, ownerId) as ProductRow | undefined;
  if (!p) throw fail('SHOP_PRODUCT_NOT_FOUND', 'Product not found.');
  const qty = Number(a.args.quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > p.quantity) throw fail('SHOP_QTY_INVALID', 'Quantity not available.');
  if (!/^[6-9]\d{9}$/.test(a.args.customer_phone || '')) throw fail('SHOP_PHONE_INVALID', 'Phone number invalid.');
  const colours: string[] = JSON.parse(p.colours_json || '[]');
  const variant = a.args.variant && colours.includes(a.args.variant) ? a.args.variant : null;
  const total = Math.round(p.price * qty * 100) / 100; // price from the product row, total by code
  const info = db.prepare(`
    INSERT INTO requests (owner_id, source, product_id, quantity, variant, unit_price, total, customer_name, customer_phone, lang, status, ip_hash, created_at)
    VALUES (?, 'shop', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
  `).run(ownerId, p.id, qty, variant, p.price, total, String(a.args.customer_name).slice(0, 40), a.args.customer_phone, ctx.lang.slice(0, 2), ipHash(ctx.ip), nowIso());
  broadcast('request.new');
  return { request_id: Number(info.lastInsertRowid) };
}

export function agentProduct(p: ProductRow): AgentProduct {
  return { id: p.id, name: p.name, price: p.price, quantity: p.status === 'out_of_stock' ? 0 : p.quantity, colours: JSON.parse(p.colours_json || '[]') };
}

export function agentTurn(productId: number, state: AgentState | null, text: string, lang: string, ip: string):
  { error: 'SHOP_PRODUCT_NOT_FOUND' | 'SHOP_RATE_LIMIT' } | { say: string; state: AgentState; tool: string; request_id?: number } {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as ProductRow | undefined;
  if (!p) return { error: 'SHOP_PRODUCT_NOT_FOUND' };
  const action = agentStep(agentProduct(p), state, String(text || '').slice(0, 300), lang);
  if (action.tool === 'submit_request' && rateLimited('submit', ip)) return { error: 'SHOP_RATE_LIMIT' };
  const r = runAgentAction(p.owner_id, action, { ip, lang });
  return { say: action.say, state: action.state, tool: action.tool, request_id: r.request_id };
}

// ── Owner side: requests ──
export interface RequestRow {
  id: number; owner_id: number; product_id: number; quantity: number; variant: string | null; unit_price: number; total: number;
  customer_name: string; customer_phone: string; lang: string; status: string; proposal_id: number | null; commitment_id: number | null; created_at: string;
  product_name?: string; product_left?: number;
}

export function listRequests(ownerId: number): RequestRow[] {
  reconcileRequests();
  return db.prepare(`
    SELECT r.*, p.name as product_name, p.quantity as product_left FROM requests r LEFT JOIN products p ON p.id = r.product_id
    WHERE r.owner_id = ? AND r.status IN ('pending', 'proposed', 'accepted') ORDER BY r.status = 'accepted', r.id ASC LIMIT 50
  `).all(ownerId) as RequestRow[];
}

/** Make an ordinary order proposal from a request. Nothing is created until the owner says "haan". */
export function proposeRequest(ownerId: number, id: number, lang: string):
  { error: 'REQUEST_NOT_FOUND' | 'REQUEST_NOT_PENDING' | 'REQUEST_STOCK_SHORT' } | { pending_proposal: any; request: RequestRow } {
  reconcileRequests();
  const r = db.prepare(`SELECT r.*, p.name as product_name, p.quantity as product_left FROM requests r JOIN products p ON p.id = r.product_id WHERE r.id = ? AND r.owner_id = ?`).get(id, ownerId) as RequestRow | undefined;
  if (!r) return { error: 'REQUEST_NOT_FOUND' };
  if (r.status !== 'pending') return { error: 'REQUEST_NOT_PENDING' };
  if ((r.product_left ?? 0) < r.quantity) return { error: 'REQUEST_STOCK_SHORT' };
  const item = `${r.product_name}${r.variant ? ` (${r.variant})` : ''} x ${r.quantity}`;
  const proposal = createProposal(ownerId, 'order.new', { customer_name: r.customer_name, item, total_amount: r.total, advance_paid: 0 } as any, lang) as any;
  db.prepare("UPDATE requests SET status = 'proposed', proposal_id = ? WHERE id = ?").run(proposal.id, r.id);
  return { pending_proposal: proposal, request: { ...r, status: 'proposed', proposal_id: proposal.id } };
}

export function declineRequest(ownerId: number, id: number): boolean {
  const r = db.prepare("UPDATE requests SET status = 'declined', resolved_at = ? WHERE id = ? AND owner_id = ? AND status IN ('pending', 'proposed')").run(nowIso(), id, ownerId);
  if (r.changes) broadcast('request.declined');
  return r.changes > 0;
}

/**
 * Settle requests whose proposal was answered. A confirmed proposal created its order through the
 * existing path; we find that order (same owner, name and creation instant) and only then reduce stock.
 * A rejected or expired proposal puts the request back to pending.
 */
export function reconcileRequests(): number {
  const rows = db.prepare(`
    SELECT r.id, r.owner_id, r.product_id, r.quantity, r.customer_name, p.status as pstatus, p.resolved_at, p.expires_at
    FROM requests r JOIN proposals p ON p.id = r.proposal_id WHERE r.status = 'proposed'
  `).all() as Array<{ id: number; owner_id: number; product_id: number; quantity: number; customer_name: string; pstatus: string; resolved_at: string | null; expires_at: string }>;
  let settled = 0;
  for (const r of rows) {
    if (r.pstatus === 'confirmed' && r.resolved_at) {
      const c = db.prepare('SELECT id FROM commitments WHERE owner_id = ? AND customer_name = ? AND created_at = ? ORDER BY id DESC LIMIT 1')
        .get(r.owner_id, r.customer_name, r.resolved_at) as { id: number } | undefined;
      if (!c) continue;
      db.transaction(() => {
        const u = db.prepare("UPDATE requests SET status = 'accepted', commitment_id = ?, resolved_at = ? WHERE id = ? AND status = 'proposed'").run(c.id, nowIso(), r.id);
        if (u.changes) {
          db.prepare("UPDATE products SET quantity = MAX(0, quantity - ?), status = CASE WHEN quantity - ? <= 0 THEN 'out_of_stock' ELSE status END, updated_at = ? WHERE id = ?")
            .run(r.quantity, r.quantity, nowIso(), r.product_id);
        }
      })();
      settled++;
    } else if (r.pstatus !== 'pending' || r.expires_at < nowIso()) {
      db.prepare("UPDATE requests SET status = 'pending', proposal_id = NULL WHERE id = ? AND status = 'proposed'").run(r.id);
      settled++;
    }
  }
  return settled;
}

let listening = false;
export function startShopWindowListeners() {
  if (listening) return;
  listening = true;
  onDataChange((reason) => {
    if (reason.startsWith('request.') || reason.startsWith('product.')) return;
    if (reconcileRequests() > 0) broadcast('request.settled');
  });
}

/** wa.me message to the customer with the normal customer link of the order (one tap; never automatic). */
export function requestWhatsApp(ownerId: number, id: number, base: string): { url: string; link: string } | null {
  const r = db.prepare("SELECT * FROM requests WHERE id = ? AND owner_id = ? AND status = 'accepted'").get(id, ownerId) as RequestRow | undefined;
  if (!r?.commitment_id) return null;
  const tok = db.prepare("SELECT token FROM guest_tokens WHERE scope_type = 'commitment' AND scope_id = ? ORDER BY id DESC LIMIT 1").get(r.commitment_id) as { token: string } | undefined;
  if (!tok) return null;
  const link = `${base.replace(/\/$/, '')}/c/${tok.token}`;
  const text = `Namaste ${r.customer_name}, aapka order mil gaya. Vivaran aur pushti: ${link}`;
  return { url: `https://wa.me/91${r.customer_phone}?text=${encodeURIComponent(text)}`, link };
}
