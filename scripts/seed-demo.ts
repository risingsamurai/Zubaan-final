// scripts/seed-demo.ts — npm run seed:demo
// Six months of shop history in a SEPARATE demo database (server/data-demo), never the real one.
// Every order and payment goes through the normal path: createProposal -> executeProposal (the same
// code "haan" runs), so events are hash-chained exactly as in real use. Only the clock is simulated.
// No customer voice clips are made (no fake audio). The folder gets a DEMO_DATA marker: the app
// shows a "Demo data" badge everywhere when it runs on it (npm run start:demo).
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demoDir = path.join(root, 'server', 'data-demo');
const realDirs = [path.join(root, 'server', 'data'), path.join(root, 'data')].map((d) => path.resolve(d));
const marker = path.join(demoDir, 'DEMO_DATA');
const dbFile = path.join(demoDir, 'zubaan.db');

if (realDirs.includes(path.resolve(demoDir))) throw new Error('SEED_DEMO_REFUSED: demo folder equals the real data folder.');
if (fs.existsSync(dbFile) && !fs.existsSync(marker)) {
  console.error(`SEED_DEMO_REFUSED: ${dbFile} exists without a DEMO_DATA marker, so it may be real data. Nothing was changed.`);
  process.exit(1);
}
fs.mkdirSync(demoDir, { recursive: true });
for (const f of ['zubaan.db', 'zubaan.db-wal', 'zubaan.db-shm']) {
  const p = path.join(demoDir, f);
  if (fs.existsSync(p)) fs.rmSync(p); // only files inside the marked demo folder
}
fs.writeFileSync(marker, 'This folder holds demo data made by npm run seed:demo. Not real records.\n');
process.env.ZUBAAN_DATA_DIR = demoDir;

// Simulated clock: the normal code reads new Date(); we move it through six months.
const RealDate = Date;
let fakeNow = RealDate.now();
class SimDate extends RealDate {
  constructor(...args: any[]) { if (args.length === 0) super(fakeNow); else super(...(args as [any])); }
  static now() { return fakeNow; }
}
(globalThis as any).Date = SimDate;

// Deterministic randomness, so every run makes the same story
let seed = 20261210;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

async function main() {
  const { db, initDb } = await import('../server/db.js');
  const { createProposal } = await import('../server/assistant.js');
  const { executeProposal } = await import('../server/routes/api.js');
  initDb();
  const OWNER = 1;
  db.prepare("INSERT OR IGNORE INTO owners (id, name, trade, language, created_at) VALUES (1, 'Demo Tailors', 'tailor', 'hi-IN', ?)").run(new RealDate().toISOString());

  const confirm = (kind: string, payload: Record<string, unknown>) => {
    const p = createProposal(OWNER, kind, payload as any, 'hi') as any;
    return executeProposal(Number(p.id), OWNER) as any;
  };
  const ymd = (t: number) => new RealDate(t + 330 * 60000).toISOString().slice(0, 10);

  const customers = ['Meena', 'Ravi', 'Sunita', 'Imran', 'Kavya', 'Joseph', 'Lata', 'Arjun', 'Farida', 'Gopal', 'Neha', 'Prakash', 'Rekha', 'Salim'];
  const regulars = customers.slice(0, 5);
  const items: Array<[string, number]> = [['blouse', 800], ['kurta', 1200], ['salwar suit', 1800], ['lehenga', 6500], ['sherwani', 7500], ['alteration', 300], ['school uniform', 900], ['saree fall', 250]];

  const end = RealDate.now() - 2 * 86400000;
  const start = end - 182 * 86400000;
  let orders = 0, payments = 0;
  const open: Array<{ name: string; balance: number; due: number }> = [];
  for (let t = start; t < end; t += 86400000) {
    const day = new RealDate(t + 330 * 60000).getUTCDay();
    if (day === 0) continue; // closed on Sunday
    const growth = 1 + (t - start) / (end - start); // business grows a little over six months
    const n = rnd() < 0.35 * growth ? (rnd() < 0.25 ? 2 : 1) : 0;
    for (let k = 0; k < n; k++) {
      fakeNow = t + (10 + Math.floor(rnd() * 9)) * 3600000 - 330 * 60000; // 10:00–19:00 IST
      // A customer who still owes money is not given a second open order: a voice payment applies to
      // the customer's latest order (existing behaviour), so older balances would never be cleared.
      let name = rnd() < 0.55 ? pick(regulars) : pick(customers);
      for (let tries = 0; tries < 8 && open.some((x) => x.name === name); tries++) name = pick(customers);
      if (open.some((x) => x.name === name)) continue;
      const [item, base] = pick(items);
      const total = Math.round((base * (0.8 + rnd() * 0.5)) / 50) * 50;
      const advance = rnd() < 0.2 ? total : Math.round((total * pick([0, 0.3, 0.5])) / 50) * 50;
      const due = fakeNow + (5 + Math.floor(rnd() * 10)) * 86400000;
      confirm('order.new', { customer_name: name, item, total_amount: total, advance_paid: advance, delivery_date: ymd(due - 2 * 86400000), payment_due_date: ymd(due) });
      orders++;
      if (total > advance) open.push({ name, balance: total - advance, due });
    }
    // Pay off balances: most on time, some late, a few still open
    for (const o of [...open]) {
      const late = rnd() < 0.15;
      const payDay = late ? o.due + 4 * 86400000 : o.due - Math.floor(rnd() * 3) * 86400000;
      if (t >= payDay && t < end - 5 * 86400000 && rnd() < 0.9) {
        fakeNow = t + 17 * 3600000 - 330 * 60000;
        // order.payment applies to the customer's latest order (existing behaviour); pay only the latest one
        const latest = open.filter((x) => x.name === o.name).pop();
        if (latest !== o) continue;
        confirm('order.payment', { customer_name: o.name, amount: o.balance });
        payments++;
        open.splice(open.indexOf(o), 1);
      }
    }
  }
  (globalThis as any).Date = RealDate;
  const ev = (db.prepare('SELECT COUNT(*) n FROM events').get() as any).n;
  console.log(`Demo data: ${orders} orders, ${payments} payments, ${ev} hash-chained events in ${dbFile}`);
  console.log('Start the app on it with: npm run start:demo   (port 4100, "Demo data" badge shown)');
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
