// scripts/seed-demo-ravi.ts — npm run seed:demo-ravi
// "Ravi ka din": Ravi runs a tailoring shop. A SEPARATE demo database (server/data-demo-ravi; RAVI_DEMO_DIR
// overrides it for tests), never the real one, marked DEMO_DATA so the app shows the "Demo data" badge.
// Everything goes through the normal paths: orders, payments and parts via createProposal → executeProposal
// (the code "haan" runs); yesterday's galla via the Galla close; Imran's link reply via the real customer-link
// HTTP route with the repo's test clip (fixtures/customer-voice.wav), then his "Nahi" — so Panch has a dispute.
// Only the clock is simulated for past days. Start it with: npm run start:demo-ravi (port 4200).
import path from 'path';
import fs from 'fs';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demoDir = path.resolve(process.env.RAVI_DEMO_DIR || path.join(root, 'server', 'data-demo-ravi'));
const realDirs = [path.join(root, 'server', 'data'), path.join(root, 'data'), path.join(root, 'server', 'data-demo')].map((d) => path.resolve(d));
const marker = path.join(demoDir, 'DEMO_DATA');
const dbFile = path.join(demoDir, 'zubaan.db');
if (realDirs.includes(demoDir)) throw new Error('SEED_RAVI_REFUSED: that folder is the real (or the other demo) data folder.');
if (fs.existsSync(dbFile) && !fs.existsSync(marker)) {
  console.error(`SEED_RAVI_REFUSED: ${dbFile} exists without a DEMO_DATA marker, so it may be real data. Nothing was changed.`);
  process.exit(1);
}
fs.mkdirSync(demoDir, { recursive: true });
for (const f of ['zubaan.db', 'zubaan.db-wal', 'zubaan.db-shm']) { const p = path.join(demoDir, f); if (fs.existsSync(p)) fs.rmSync(p); }
fs.rmSync(path.join(demoDir, 'audio'), { recursive: true, force: true });
fs.writeFileSync(marker, 'Demo data for "Ravi ka din", made by npm run seed:demo-ravi. Not real records.\n');
process.env.ZUBAAN_DATA_DIR = demoDir;
process.env.AUDIO_DIR = path.join(demoDir, 'audio');

const RealDate = Date;
let fakeNow: number | null = null;
class SimDate extends RealDate {
  constructor(...args: any[]) { if (args.length === 0) super(fakeNow ?? RealDate.now()); else super(...(args as [any])); }
  static now() { return fakeNow ?? RealDate.now(); }
}
(globalThis as any).Date = SimDate;
const DAY = 86400000;
/** IST wall-clock time `daysAgo` days back, at hh:mm */
const ist = (daysAgo: number, hh: number, mm = 0) => {
  const nowIst = new RealDate(RealDate.now() + 330 * 60000);
  const base = RealDate.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate()) - daysAgo * DAY;
  return base + (hh * 60 + mm) * 60000 - 330 * 60000;
};
const ymd = (t: number) => new RealDate(t + 330 * 60000).toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { db, initDb } = await import('../server/db.js');
  const { createProposal } = await import('../server/assistant.js');
  const { executeProposal } = await import('../server/routes/api.js');
  const { closeDay } = await import('../server/galla.js');
  initDb();
  const OWNER = 1;
  db.prepare("INSERT OR IGNORE INTO owners (id, name, trade, language, created_at) VALUES (1, 'Ravi Tailors', 'tailor', 'hi-IN', ?)").run(new RealDate().toISOString());
  const at = (t: number, kind: string, payload: Record<string, unknown>) => {
    fakeNow = t;
    const p = createProposal(OWNER, kind, payload as any, 'hi') as any;
    return executeProposal(Number(p.id), OWNER) as any;
  };

  // two weeks of ordinary work (all paid), so Daily Hisaab and Saakh have a history
  const history: Array<[number, string, string, number, number]> = [
    [13, 'Farida', 'salwar suit', 1800, 800], [12, 'Suresh Patil', 'kurta', 1200, 1200], [10, 'Meena Joshi', 'blouse', 850, 400],
    [9, 'Lakshmi', 'saree fall', 250, 250], [8, 'Farida', 'alteration', 300, 300], [6, 'Arjun', 'school uniform', 900, 500],
  ];
  for (const [d, name, item, total, adv] of history) {
    at(ist(d, 11, 30), 'order.new', { customer_name: name, item, total_amount: total, advance_paid: adv, delivery_date: ymd(ist(d - 4, 12)) });
    if (total > adv) at(ist(d - 4, 17, 15), 'order.payment', { customer_name: name, amount: total - adv });
  }

  // open orders that the day is about
  at(ist(5, 12), 'order.new', { customer_name: 'Gopal', item: 'sherwani', total_amount: 7500, advance_paid: 3000, delivery_date: ymd(ist(-3, 12)) });
  const gopal = (db.prepare("SELECT id FROM commitments WHERE customer_name = 'Gopal' ORDER BY id DESC LIMIT 1").get() as { id: number }).id;
  at(ist(5, 12, 5), 'dep.link', { dependency_name: 'Sharma Textiles kapda', commitment_id: gopal });
  at(ist(1, 18), 'dep.delay', { dependency_name: 'Sharma Textiles kapda' });
  at(ist(4, 11), 'order.new', { customer_name: 'Meena Joshi', item: 'blouse', total_amount: 800, advance_paid: 300, delivery_date: ymd(ist(0, 12)) });
  at(ist(3, 16), 'order.new', { customer_name: 'Imran Khan', item: '2 shirt', total_amount: 1600, advance_paid: 500, delivery_date: ymd(ist(-2, 12)) });
  const imran = db.prepare("SELECT c.id, g.token FROM commitments c JOIN guest_tokens g ON g.scope_id = c.id WHERE c.customer_name = 'Imran Khan' ORDER BY c.id DESC LIMIT 1").get() as { id: number; token: string };

  // yesterday evening: the galla was counted and closed with ₹1,000 left in it (opening float for today)
  fakeNow = ist(1, 20, 30);
  closeDay(OWNER, { notes: { 500: 2 }, chillar: 0 }, true);

  // this morning, on the real clock: Meena pays the rest of her blouse; Suresh orders a kurta
  fakeNow = null;
  (globalThis as any).Date = RealDate;
  at(RealDate.now(), 'order.payment', { customer_name: 'Meena Joshi', amount: 500 });
  fakeNow = null;
  at(RealDate.now(), 'order.new', { customer_name: 'Suresh Patil', item: 'kurta', total_amount: 1200, advance_paid: 400, delivery_date: ymd(ist(-4, 12)) });

  const counts = { orders: (db.prepare('SELECT COUNT(*) n FROM commitments').get() as any).n, events: (db.prepare('SELECT COUNT(*) n FROM events').get() as any).n };
  db.close();

  // Imran's replies through the real customer-link route (clip stored and hashed exactly as in real use)
  const PORT = Number(process.env.RAVI_SEED_PORT || 4210);
  const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: demoDir, AUDIO_DIR: path.join(demoDir, 'audio'), PUBLIC_BASE_URL: '' };
  delete env.GEMINI_API_KEY; delete env.GROQ_API_KEY;
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  try {
    const base = `http://localhost:${PORT}`;
    for (let i = 0; i < 60; i++) { try { await fetch(`${base}/api/config`); break; } catch { await sleep(500); } }
    const post = (p: string, body: unknown) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    const wav = fs.readFileSync(path.join(root, 'fixtures', 'customer-voice.wav')).toString('base64');
    const a = await post(`/api/guest/${imran.token}/respond`, { decision: 'haan', audio_base64: wav, audio_mime: 'audio/wav' });
    const b = await post(`/api/guest/${imran.token}/respond`, { decision: 'nahi', note: '1200 hi tay hua tha' });
    if (!a.ok || !b.ok) throw new Error(`customer-link replies failed: ${JSON.stringify({ a, b }).slice(0, 200)}`);
  } finally {
    server.kill();
    await sleep(500);
  }
  console.log(`"Ravi ka din" demo data: ${counts.orders} orders, ${counts.events}+ hash-chained events, Imran's dispute open, Gopal's cloth delayed, yesterday's galla closed at ₹1,000 — in ${dbFile}`);
  console.log('Start it with: npm run start:demo-ravi   (port 4200, "Demo data" badge shown). Story: DEMO_RUNBOOK.md → "Ravi ka din".');
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
