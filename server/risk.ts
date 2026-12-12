// server/risk.ts — the FutureSight risk list. One function, used by GET /api/risk and by
// "Ask your shop" (at_risk_orders), so the spoken answer and the screen always agree.
import { db } from './db.js';

export interface RiskRow { commitment_id: number; customer_name: string; delivery_date: string; reason: string; data_used: string }

export function computeRisks(ownerId: number): RiskRow[] {
  const delayedDeps = db.prepare("SELECT * FROM dependencies WHERE owner_id = ? AND status = 'delayed'").all(ownerId) as Array<{ id: number; name: string }>;
  const commitments = db.prepare("SELECT * FROM commitments WHERE owner_id = ? AND status != 'delivered'").all(ownerId) as Array<{ id: number; customer_name: string; delivery_date: string }>;
  const risks: RiskRow[] = [];
  const handled = new Set<number>();
  if (delayedDeps.length === 0) return risks;

  // 1. Delayed parts linked to an order put that order at risk
  const linked = db.prepare(`
    SELECT dl.commitment_id, c.customer_name, c.delivery_date, d.name as dep_name
    FROM dependency_links dl
    JOIN dependencies d ON dl.dependency_id = d.id
    JOIN commitments c ON dl.commitment_id = c.id
    WHERE d.status = 'delayed' AND c.status != 'delivered' AND c.owner_id = ?
  `).all(ownerId) as Array<{ commitment_id: number; customer_name: string; delivery_date: string; dep_name: string }>;
  for (const l of linked) {
    handled.add(l.commitment_id);
    risks.push({
      commitment_id: l.commitment_id,
      customer_name: l.customer_name,
      delivery_date: l.delivery_date,
      reason: `Anumaan: ${l.customer_name} ka order risk mein ho sakta hai kyunki part "${l.dep_name}" delayed hai.`,
      data_used: `Delayed part: ${l.dep_name}`,
    });
  }

  // 2. Delayed parts not linked to any order: we cannot tell which order needs them,
  //    so every other open order may be affected.
  const orphan = delayedDeps.filter((d) => !db.prepare('SELECT 1 FROM dependency_links WHERE dependency_id = ? LIMIT 1').get(d.id));
  if (orphan.length > 0) {
    const names = orphan.map((d) => d.name).join(', ');
    for (const c of commitments) {
      if (!handled.has(c.id)) {
        risks.push({
          commitment_id: c.id,
          customer_name: c.customer_name,
          delivery_date: c.delivery_date,
          reason: `Anumaan: ${c.customer_name} ka order risk mein ho sakta hai kyunki ${names} delayed hai.`,
          data_used: `Delayed part (not linked to an order): ${names}`,
        });
      }
    }
  }
  return risks;
}
