// server/brain/visual.ts — data for show_visual, built ONLY from the database (the model picks a kind and a topic;
// every number, date and name below comes from SQL). Read only. The client draws it in the Command Center.
import { db } from '../db.js';

export type VisualKind = 'bar' | 'timeline' | 'list' | 'card' | 'compare';
export type VisualTopic = 'balances' | 'due_dates' | 'risk' | 'parts' | 'customer' | 'memory';
export interface VisualItem { label: string; value?: number; money?: boolean; date?: string | null; sub?: string }
export interface VisualData { kind: VisualKind; topic: VisualTopic; title: { en: string; hi: string }; items: VisualItem[]; source: 'database' }

export const VISUAL_KINDS: VisualKind[] = ['bar', 'timeline', 'list', 'card', 'compare'];
export const VISUAL_TOPICS: VisualTopic[] = ['balances', 'due_dates', 'risk', 'parts', 'customer'];

const TITLES: Record<VisualTopic, { en: string; hi: string }> = {
  balances: { en: 'Balance per order', hi: 'Har order ka baaki' },
  due_dates: { en: 'Due dates', hi: 'Dene ki tareekh' },
  risk: { en: 'Delayed parts (anumaan)', hi: 'Deri wale parts (anumaan)' },
  parts: { en: 'Parts and their status', hi: 'Parts aur unki sthiti' },
  customer: { en: 'Customer', hi: 'Grahak' },
  memory: { en: 'What Zubaan remembers', hi: 'Zubaan ko kya yaad hai' },
};
export const VISUAL_TITLES = TITLES;

function ordersOf(ownerId: number, name?: string) {
  const rows = db.prepare("SELECT id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status FROM commitments WHERE owner_id = ? AND status != 'draft' ORDER BY id DESC LIMIT 200").all(ownerId) as any[];
  if (!name) return rows;
  const n = name.toLowerCase().replace(/\s+ji$/, '').trim();
  return rows.filter((r) => String(r.customer_name || '').toLowerCase().replace(/\s+ji$/, '').trim() === n || String(r.customer_name || '').toLowerCase().includes(n));
}

export function buildVisual(ownerId: number, kindIn: unknown, topicIn: unknown, nameIn?: unknown, otherIn?: unknown): VisualData {
  const topic: VisualTopic = VISUAL_TOPICS.includes(topicIn as VisualTopic) ? (topicIn as VisualTopic) : 'balances';
  let kind: VisualKind = VISUAL_KINDS.includes(kindIn as VisualKind) ? (kindIn as VisualKind) : topic === 'due_dates' ? 'timeline' : topic === 'balances' ? 'bar' : 'list';
  const name = typeof nameIn === 'string' && nameIn.trim() ? nameIn.trim().slice(0, 60) : undefined;
  const other = typeof otherIn === 'string' && otherIn.trim() ? otherIn.trim().slice(0, 60) : undefined;
  let items: VisualItem[] = [];
  const title = { ...TITLES[topic] };

  if (topic === 'balances') {
    items = ordersOf(ownerId).filter((r) => Number(r.balance) > 0).sort((a, b) => Number(b.balance) - Number(a.balance)).slice(0, 6)
      .map((r) => ({ label: String(r.customer_name), value: Number(r.balance), money: true, sub: String(r.item || '') }));
  } else if (topic === 'due_dates') {
    items = ordersOf(ownerId).filter((r) => r.delivery_date && r.status !== 'delivered').sort((a, b) => String(a.delivery_date).localeCompare(String(b.delivery_date))).slice(0, 8)
      .map((r) => ({ label: String(r.customer_name), date: String(r.delivery_date).slice(0, 10), sub: String(r.item || '') }));
    if (kind === 'bar') kind = 'timeline';
  } else if (topic === 'risk' || topic === 'parts') {
    const rows = db.prepare(`SELECT d.name, d.status, d.supplier, d.expected_date, (SELECT COUNT(*) FROM dependency_links l WHERE l.dependency_id = d.id) AS linked
      FROM dependencies d WHERE d.owner_id = ? ${topic === 'risk' ? "AND d.status = 'delayed'" : ''} ORDER BY d.id DESC LIMIT 8`).all(ownerId) as any[];
    items = rows.map((r) => ({ label: String(r.name), value: Number(r.linked) || 0, date: r.expected_date ? String(r.expected_date).slice(0, 10) : null, sub: [r.status, r.supplier].filter(Boolean).join(' · ') }));
    if (kind === 'bar' || kind === 'card' || kind === 'compare') kind = 'list';
  } else {
    const one = (n: string) => {
      const rows = ordersOf(ownerId, n);
      const total = rows.reduce((s, r) => s + Number(r.total_amount || 0), 0);
      const adv = rows.reduce((s, r) => s + Number(r.advance_paid || 0), 0);
      const bal = rows.reduce((s, r) => s + Number(r.balance || 0), 0);
      return { name: rows[0]?.customer_name ? String(rows[0].customer_name) : n, n: rows.length, total, adv, bal, next: rows.map((r) => r.delivery_date).filter(Boolean).sort()[0] || null };
    };
    if (kind === 'compare' && name && other) {
      const a = one(name); const b = one(other);
      title.en = `${a.name} and ${b.name}`; title.hi = `${a.name} aur ${b.name}`;
      items = [a, b].filter((x) => x.n > 0).map((x) => ({ label: x.name, value: x.bal, money: true, sub: `${x.n} · ${x.total.toLocaleString('en-IN')}` }));
    } else if (name) {
      kind = 'card';
      const a = one(name);
      title.en = a.name; title.hi = a.name;
      items = a.n ? [
        { label: 'total', value: a.total, money: true },
        { label: 'advance', value: a.adv, money: true },
        { label: 'balance', value: a.bal, money: true },
        { label: 'orders', value: a.n },
        ...(a.next ? [{ label: 'due', date: String(a.next).slice(0, 10) }] : []),
      ] : [];
    }
  }
  return { kind, topic, title, items, source: 'database' };
}
