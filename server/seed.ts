import { db } from './db.js';
import { computeHash } from './hashchain.js';

export function seedData(force = false) {
  const existing = db.prepare('SELECT COUNT(*) as count FROM owners').get() as { count: number };
  if (existing.count > 0 && !force) return;

  const now = new Date().toISOString();
  // Dates are relative to today (IST), so the demo always has orders due this week and nothing looks stale.
  const D = (days: number) => new Date(Date.now() + 330 * 60000 + days * 86400000).toISOString().slice(0, 10);

  // 1. Owner: Ramesh (Tailor) - ensure owner 1 exists or use existing
  let ownerId = 1;
  const existingOwner = db.prepare('SELECT id FROM owners WHERE id = 1').get() as { id: number } | undefined;
  if (!existingOwner) {
    const ownerStmt = db.prepare('INSERT INTO owners (id, name, trade, language, created_at) VALUES (1, ?, ?, ?, ?)');
    ownerStmt.run('Ramesh', 'tailor', 'hi-IN', now);
  }

  // 2. Customers: Sharma ji, Gupta ji, Rahul
  const custStmt = db.prepare('INSERT INTO customers (owner_id, name, phone, language, created_at) VALUES (?, ?, ?, ?, ?)');
  const sharmaId = Number(custStmt.run(ownerId, 'Sharma ji', '9876543210', 'hi-IN', now).lastInsertRowid);
  const guptaId = Number(custStmt.run(ownerId, 'Gupta ji', '9876543211', 'hi-IN', now).lastInsertRowid);
  const rahulId = Number(custStmt.run(ownerId, 'Rahul', '9876543212', 'hi-IN', now).lastInsertRowid);

  // 3. Commitments
  // Acknowledged: Sharma ji (2000 total, 1000 adv, bal 1000)
  const c1Stmt = db.prepare(`
    INSERT INTO commitments (owner_id, customer_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'acknowledged', 2, ?, ?)
  `);
  const c1Id = Number(c1Stmt.run(ownerId, sharmaId, 'Sharma ji', '2 kurtas', 2000, 1000, 1000, D(2), now, now).lastInsertRowid);

  const c1p1 = { customer: 'Sharma ji', total: 2000, advance: 1000, balance: 1000, delivery: D(2) };
  const h1_1 = computeHash('GENESIS', c1p1, '', now);
  const c1p2 = { acknowledged: true, note: 'Both agreed' };
  const h1_2 = computeHash(h1_1, c1p2, '', now);

  const evStmt = db.prepare(`
    INSERT INTO events (commitment_id, version, type, actor, payload_json, prev_hash, hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  evStmt.run(c1Id, 1, 'created', 'owner', JSON.stringify(c1p1), 'GENESIS', h1_1, now);
  evStmt.run(c1Id, 2, 'acknowledged', 'customer', JSON.stringify(c1p2), h1_1, h1_2, now);

  // Shared: Gupta ji (5000 total, 2000 adv, bal 3000)
  const c2Stmt = db.prepare(`
    INSERT INTO commitments (owner_id, customer_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'shared', 1, ?, ?)
  `);
  const c2Id = Number(c2Stmt.run(ownerId, guptaId, 'Gupta ji', 'Sherwani', 5000, 2000, 3000, D(5), now, now).lastInsertRowid);
  const c2p1 = { customer: 'Gupta ji', total: 5000, advance: 2000, balance: 3000, delivery: D(5) };
  const h2_1 = computeHash('GENESIS', c2p1, '', now);
  evStmt.run(c2Id, 1, 'created', 'owner', JSON.stringify(c2p1), 'GENESIS', h2_1, now);

  // Disputed: Sharma ji (3000 total)
  const c3Stmt = db.prepare(`
    INSERT INTO commitments (owner_id, customer_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'disputed', 2, ?, ?)
  `);
  const c3Id = Number(c3Stmt.run(ownerId, sharmaId, 'Sharma ji', 'Coat-pant', 3000, 500, 2500, D(1), now, now).lastInsertRowid);
  const c3p1 = { customer: 'Sharma ji', total: 3000, advance: 500, balance: 2500 };
  const h3_1 = computeHash('GENESIS', c3p1, '', now);
  const c3p2 = { dispute_reason: 'Advance was 1500, not 500' };
  const h3_2 = computeHash(h3_1, c3p2, '', now);
  evStmt.run(c3Id, 1, 'created', 'owner', JSON.stringify(c3p1), 'GENESIS', h3_1, now);
  evStmt.run(c3Id, 2, 'disputed', 'customer', JSON.stringify(c3p2), h3_1, h3_2, now);

  db.prepare(`
    INSERT INTO disputes (commitment_id, status, owner_version_json, customer_version_json, created_at)
    VALUES (?, 'open', ?, ?, ?)
  `).run(c3Id, JSON.stringify(c3p1), JSON.stringify({ ...c3p1, advance: 1500, balance: 1500 }), now);

  // 4. Dependency: Brake pad for Rahul's Splendor
  const depStmt = db.prepare(`
    INSERT INTO dependencies (owner_id, name, kind, status, expected_date, supplier, created_at)
    VALUES (?, ?, 'part', 'needed', ?, 'Super Spares', ?)
  `);
  const depId = Number(depStmt.run(ownerId, 'Brake pad', D(3), now).lastInsertRowid);
  void depId;

  // 5. Asset & ServiceDNA entry for Rahul's Splendor
  const assetStmt = db.prepare(`
    INSERT INTO assets (owner_id, customer_id, kind, label, notes, created_at)
    VALUES (?, ?, 'vehicle', 'Splendor Plus', 'Black & Silver, KA-01-AB-1234', ?)
  `);
  const assetId = Number(assetStmt.run(ownerId, rahulId, now).lastInsertRowid);

  db.prepare(`
    INSERT INTO service_entries (asset_id, date, work_done, parts, cost, notes, next_service_due, created_at)
    VALUES (?, '2026-11-20', 'Chain set badla, engine oil change', 'Rolon Chain, Castrol Oil', 1800, 'All bolts tightened', '2027-02-20', ?)
  `).run(assetId, now);

  // 6. Guest token for c2Id: fixed demo token only when DEMO_MODE=true, otherwise random
  const isDemo = process.env.DEMO_MODE !== 'false';
  const token = isDemo ? 'demo-gupta-token' : crypto.randomUUID().replace(/-/g, '');
  db.prepare(`
    INSERT INTO guest_tokens (token, scope_type, scope_id, created_at)
    VALUES (?, 'commitment', ?, ?)
  `).run(token, c2Id, now);

  // 7. More of a real week: five customers, one supplier part shared by two orders (ChainMind / FutureSight)
  const more: Array<[string, string, string, number, number, number, string]> = [
    // name, phone, item, total, advance, delivery offset (days), status
    ['Meena Joshi', '9876543213', 'Blouse', 1200, 400, 3, 'acknowledged'],
    ['Suresh Iyer', '9876543214', 'Wedding sherwani', 12000, 5000, 6, 'acknowledged'],
    ['Priya Nair', '9876543215', 'Lehenga', 8500, 3000, 8, 'shared'],
    ['Imran Khan', '9876543216', '3 shirts', 2400, 2400, -2, 'delivered'],
    ['Kavita Rao', '9876543217', '2 school uniforms', 1800, 0, 4, 'shared'],
  ].map(([n, p, i, t, a, d, st]) => [n, p, i, t, a, d, st] as any);
  const ids: Record<string, number> = {};
  const insMore = db.prepare(`
    INSERT INTO commitments (owner_id, customer_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, payment_due_date, status, current_version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  for (const [name, phone, item, total, advance, days, status] of more) {
    const cid = Number(custStmt.run(ownerId, name, phone, 'en-IN', now).lastInsertRowid);
    const delivery = D(Number(days));
    const id = Number(insMore.run(ownerId, cid, name, item, total, advance, Number(total) - Number(advance), delivery, delivery, status, now, now).lastInsertRowid);
    const p = { customer: name, total, advance, balance: Number(total) - Number(advance), delivery };
    evStmt.run(id, 1, 'created', 'owner', JSON.stringify(p), 'GENESIS', computeHash('GENESIS', p, '', now), now);
    ids[String(name)] = id;
  }
  const zari = Number(db.prepare(`INSERT INTO dependencies (owner_id, name, kind, status, expected_date, supplier, created_at) VALUES (?, 'Zari fabric', 'material', 'needed', ?, 'Surat Textiles', ?)`).run(ownerId, D(3), now).lastInsertRowid);
  const link = db.prepare('INSERT INTO dependency_links (dependency_id, commitment_id) VALUES (?, ?)');
  link.run(zari, ids['Suresh Iyer']);
  link.run(zari, ids['Priya Nair']);

  console.log('Database seeded with demo data successfully.');
}
