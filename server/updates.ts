// server/updates.ts — counts for "What are the updates?". Read-only (SELECTs only); the risk list re-uses
// computeRisks, overdue re-uses the Records order state, so every screen agrees. The sentences are made by shared/updates.
import { orderState, istToday, sumMoney, pickUpdates, updatesSpoken, type UpdatesCounts, type UpdatesLang, type UpdateItem } from '@zubaan/shared';
import { db } from './db.js';
import { computeRisks } from './risk.js';

const hasTable = (t: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const DONE = new Set(['completed', 'cancelled']);

export function updatesCounts(owner: number, now = Date.now()): UpdatesCounts {
  const today = istToday(now); const tomorrow = addDays(today, 1);
  const os = (db.prepare("SELECT id, customer_name, balance, delivery_date, payment_due_date, status FROM commitments WHERE owner_id = ? AND COALESCE(status,'') != 'draft'").all(owner) as any[])
    .map((o) => ({ ...o, state: orderState(o, today) }));
  const overdue = os.filter((o) => o.state === 'overdue').sort((a, b) => Number(b.balance) - Number(a.balance));
  const open = os.filter((o) => !DONE.has(o.state) && !['delivered', 'cancelled'].includes(String(o.status)));
  const dueToday = open.filter((o) => String(o.delivery_date || '').slice(0, 10) === today);
  const dueTomorrow = open.filter((o) => String(o.delivery_date || '').slice(0, 10) === tomorrow);
  const risks = computeRisks(owner);
  const riskIds = new Set(risks.map((r) => r.commitment_id));
  // A customer confirmation is waiting when the order's link was made but the customer has not answered yet.
  const customers = (db.prepare(`SELECT COUNT(DISTINCT c.id) n FROM commitments c JOIN guest_tokens g ON g.scope_type = 'commitment' AND g.scope_id = c.id
      WHERE c.owner_id = ? AND COALESCE(c.status,'') NOT IN ('draft','acknowledged','disputed','delivered','cancelled')`).get(owner) as { n: number }).n;
  const workers = hasTable('worker_confirmations') ? (db.prepare("SELECT COUNT(DISTINCT worker_id) n FROM worker_confirmations WHERE owner_id = ? AND status = 'pending'").get(owner) as { n: number }).n : 0;
  const voice = hasTable('voice_notes') ? (db.prepare("SELECT COUNT(*) n FROM voice_notes WHERE owner_id = ? AND status IN ('needs_you','ready')").get(owner) as { n: number }).n : 0;
  const bills = (db.prepare("SELECT COUNT(*) n FROM proposals WHERE owner_id = ? AND status = 'pending' AND kind = 'bill.save'").get(owner) as { n: number }).n;
  return {
    overdue: { count: overdue.length, amount: sumMoney(overdue.map((o) => Number(o.balance))), names: overdue.map((o) => o.customer_name) },
    due: { today: dueToday.length, tomorrow: dueTomorrow.length, names: [...dueToday, ...dueTomorrow].map((o) => o.customer_name) },
    at_risk: { count: riskIds.size, names: [...new Set(risks.map((r) => r.customer_name))] },
    confirm: { customers, workers },
    inbox: { voice_notes: voice, bills },
  };
}

export function getUpdates(owner: number, lang: UpdatesLang, now = Date.now()): { items: UpdateItem[]; spoken: string; all_clear: boolean; counts: UpdatesCounts; checked_at: string } {
  const counts = updatesCounts(owner, now);
  const items = pickUpdates(counts, lang);
  return { items, spoken: updatesSpoken(items, lang), all_clear: items.length === 0, counts, checked_at: new Date(now).toISOString() };
}
