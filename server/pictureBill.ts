// server/pictureBill.ts — Picture Bill: one order's bill as pictures (shared/pictureBill.ts). Read-only; every figure by code.
import { pictureBill, todayIst, billLang } from '@zubaan/shared';
import { db, getOwnerSetting } from './db.js';

/** Picture Bill for the open order, a named customer, or the latest order (read-only; every figure by code). */
export function pictureBillFor(ownerId: number, q: { commitment_id?: unknown; customer?: unknown }) {
  const byId = q.commitment_id ? db.prepare('SELECT * FROM commitments WHERE id = ? AND owner_id = ?').get(Number(q.commitment_id), ownerId) : null;
  const want = String(q.customer || '').trim().toLowerCase().replace(/\b(ji|bhai|didi|ka|ki|ke)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const byName = !byId && want ? (db.prepare('SELECT * FROM commitments WHERE owner_id = ? ORDER BY id DESC LIMIT 400').all(ownerId) as any[])
    .find((r) => String(r.customer_name).toLowerCase().includes(want.split(' ')[0])) : null;
  const row = (byId || byName || (!want ? db.prepare("SELECT * FROM commitments WHERE owner_id = ? AND status NOT IN ('cancelled') ORDER BY id DESC LIMIT 1").get(ownerId) : null)) as any;
  if (!row) return { bill: null, problem: want ? 'no_customer' : 'no_order' };
  const shop = db.prepare('SELECT name FROM owners WHERE id = ?').get(ownerId) as { name: string } | undefined;
  const cust = row.customer_id ? db.prepare('SELECT language, preferred_lang FROM customers WHERE id = ?').get(row.customer_id) as { language: string | null; preferred_lang?: string | null } | undefined : undefined;
  const bill = pictureBill({ shop: shop?.name, customer: row.customer_name, items: [row.quantity && row.quantity > 1 ? `${row.quantity} ${row.item || ''}` : row.item || ''].join(''), total: row.total_amount, paid: Number(row.total_amount) - Number(row.balance ?? (row.total_amount - (row.advance_paid || 0))), due: row.delivery_date }, todayIst());
  return { bill, commitment_id: row.id, customer_lang: billLang(cust?.preferred_lang || cust?.language || getOwnerSetting('app_language', ownerId) || 'en-IN') /* the customer's saved language, else the app language */, problem: null };
}
