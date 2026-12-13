// server/workers.ts — Worker Wages (Feature 4). Every wage, balance and settlement is computed by code
// (shared/workerWages.ts). Every write is a worker.* proposal; the owner's yes in the existing gate applies it here
// (applyWorkerProposal, called from executeProposal). Corrections are new rows. No audio is stored for workers.
import crypto from 'node:crypto';
import {
  priceWork, parseWorkItems, wageBalance, weekOf, todayIst, workDay, workerLang, wageText, workerReadback, normTask, rateFor, entryAmount, wageMoney,
  transliterateDevanagari, type Rate, type WorkLine,
} from '@zubaan/shared';
import { db } from './db.js';
import { createProposal } from './assistant.js';
import { phoneBaseUrl } from './whatsapp.js';

export class WorkerError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) { super(message); }
}
const L = (l: unknown) => (String(l || '').startsWith('en') ? 'en' : 'hi') as 'en' | 'hi';
const now = () => new Date().toISOString();
interface WorkerRow { id: number; name: string; phone: string | null; language: string; active: number }

const clean = (s: string) => transliterateDevanagari(String(s || '')).toLowerCase().replace(/\b(ji|bhai|bhaiya|ka|ki|ke|ko)\b/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
export function findWorker(owner: number, name: unknown): WorkerRow | null {
  const want = clean(String(name || ''));
  if (!want) return null;
  const all = db.prepare('SELECT id, name, phone, language, active FROM workers WHERE owner_id = ? AND active = 1 ORDER BY id').all(owner) as WorkerRow[];
  return all.find((w) => clean(w.name) === want)
    || all.find((w) => clean(w.name).split(' ')[0] === want.split(' ')[0])
    || all.find((w) => clean(w.name).includes(want) || want.includes(clean(w.name)))
    || null;
}
function needWorker(owner: number, name: unknown, l: 'en' | 'hi'): WorkerRow {
  const w = findWorker(owner, name);
  if (!w) throw new WorkerError(404, 'WORKER_NOT_FOUND', wageText(l, 'noWorker', { name: String(name || '') }));
  return w;
}
const rates = (owner: number) => db.prepare('SELECT id, task, rate, worker_id FROM task_rates WHERE owner_id = ?').all(owner) as Rate[];
const propose = (owner: number, kind: string, v: Record<string, unknown>, l: 'en' | 'hi') => createProposal(owner, kind, { ...v, ...workerReadback(kind, v) } as any, l);

export function proposeWorkerAdd(owner: number, a: any, appLang: unknown) {
  const l = L(appLang);
  const name = String(a?.name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!name) throw new WorkerError(422, 'WORKER_NAME', l === 'en' ? 'What is the worker\'s name?' : 'Karigar ka naam kya hai?');
  const digits = String(a?.phone || '').replace(/\D/g, '').slice(-10);
  return propose(owner, 'worker.add', { name, phone: digits.length === 10 ? digits : null, language: workerLang(a?.language) }, l);
}
export function proposeRate(owner: number, a: any, appLang: unknown) {
  const l = L(appLang);
  const rate = Number(String(a?.rate ?? '').replace(/[₹,\s]/g, ''));
  const task = String(a?.task || '').trim().slice(0, 60);
  if (!task || !Number.isFinite(rate) || rate <= 0) throw new WorkerError(422, 'WORKER_RATE', l === 'en' ? 'Say the task and the rate, for example "alteration is 50".' : 'Kaam aur rate boliye, jaise "alteration 50".');
  const w = a?.worker ? needWorker(owner, a.worker, l) : null;
  return propose(owner, 'worker.rate', { task, rate, worker_id: w?.id ?? null, worker_name: w?.name ?? null }, l);
}
export function proposeWork(owner: number, a: any, appLang: unknown) {
  const l = L(appLang);
  const w = needWorker(owner, a?.worker, l);
  // counts are read by code from the words (the owner's own words when the caller passes them)
  const nameWords = new Set(clean(w.name).split(' '));
  const items = parseWorkItems(String(a?.work || a?.said || ''))
    .map((x) => ({ ...x, task: x.task.split(' ').filter((t) => !nameWords.has(clean(t)) && !/^(ne|has|have)$/i.test(t)).join(' ').trim() }))
    .filter((x) => x.task);
  if (!items.length) {
    const usual = usualTask(owner, w.id);
    throw new WorkerError(422, 'WORKER_NO_ITEMS', `${usual ? `${wageText(l, 'usual', { name: w.name, task: usual })} ` : ''}${l === 'en' ? 'How many pieces of what?' : 'Kitne piece, kya kaam?'}`, { usual });
  }
  const priced = priceWork(items, rates(owner), w.id);
  if (priced.missing.length) throw new WorkerError(409, 'WORKER_RATE_MISSING', wageText(l, 'askRate', { task: priced.missing[0] }), { task: priced.missing[0] });
  if (!priced.lines.length) throw new WorkerError(422, 'WORKER_NO_ITEMS', l === 'en' ? 'How many pieces of what?' : 'Kitne piece, kya kaam?');
  return propose(owner, 'worker.work', { worker_id: w.id, worker_name: w.name, date: workDay(a?.date), lines: priced.lines, total: priced.total }, l);
}
export function proposeAdvance(owner: number, a: any, appLang: unknown) {
  const l = L(appLang);
  const w = needWorker(owner, a?.worker, l);
  const amount = Number(String(a?.amount ?? '').replace(/[₹,\s]/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) throw new WorkerError(422, 'WORKER_AMOUNT', l === 'en' ? 'How much advance?' : 'Kitna advance?');
  return propose(owner, 'worker.advance', { worker_id: w.id, worker_name: w.name, amount, date: workDay(a?.date) }, l);
}
export function proposeSettle(owner: number, a: any, appLang: unknown) {
  const l = L(appLang);
  const w = needWorker(owner, a?.worker, l);
  const wk = weekOf(a?.from ? String(a.from) : todayIst());
  const b = balance(owner, w.id, wk.from, wk.to);
  if (b.owed <= 0) throw new WorkerError(409, 'WORKER_NOTHING_OWED', b.owed < 0 ? wageText(l, 'owedNeg', { name: w.name, work: wageMoney(b.work), adv: wageMoney(b.advances), paid: wageMoney(b.paid), owed: wageMoney(-b.owed) }) : wageText(l, 'nothingOwed', { name: w.name }));
  return propose(owner, 'worker.settle', { worker_id: w.id, worker_name: w.name, amount: b.owed, work: b.work, advances: b.advances, paid: b.paid, from: wk.from, to: wk.to, date: todayIst() }, l);
}
/** A disputed count is corrected as a NEW entry for the difference (history is never edited). */
export function proposeCorrect(owner: number, a: any, appLang: unknown) {
  const l = L(appLang);
  const w = needWorker(owner, a?.worker, l);
  const date = workDay(a?.date);
  const after = Number(a?.quantity);
  if (!Number.isFinite(after) || after < 0) throw new WorkerError(422, 'WORKER_QTY', l === 'en' ? 'How many pieces is right?' : 'Sahi kitne piece hain?');
  const rows = (db.prepare('SELECT task, quantity, rate FROM work_entries WHERE owner_id = ? AND worker_id = ? AND date = ?').all(owner, w.id, date) as Array<{ task: string; quantity: number; rate: number }>)
    .filter((x) => normTask(x.task) === normTask(a?.task) || normTask(x.task).includes(normTask(a?.task)));
  const rt = rows[0]?.rate ?? rateFor(rates(owner), String(a?.task || ''), w.id)?.rate;
  if (rt == null) throw new WorkerError(409, 'WORKER_RATE_MISSING', wageText(l, 'askRate', { task: String(a?.task || '') }), { task: String(a?.task || '') });
  const before = rows.reduce((s, x) => s + Number(x.quantity), 0);
  const delta = after - before;
  if (delta === 0) throw new WorkerError(409, 'WORKER_SAME', l === 'en' ? `${w.name} already has ${after} for that day.` : `${w.name} ke us din ${after} hi hain.`);
  const task = rows[0]?.task || String(a?.task || '');
  return propose(owner, 'worker.correct', { worker_id: w.id, worker_name: w.name, date, task, before, after, delta, rate: rt, amount: entryAmount(delta, rt) }, l);
}

/** Applied ONLY from executeProposal after the owner's yes. */
export function applyWorkerProposal(owner: number, kind: string, v: any): Record<string, unknown> {
  const t = now();
  switch (kind) {
    case 'worker.add': {
      const id = Number(db.prepare('INSERT INTO workers (owner_id, name, phone, language, active, created_at) VALUES (?,?,?,?,1,?)').run(owner, v.name, v.phone, v.language, t).lastInsertRowid);
      return { worker_added: true, worker_id: id };
    }
    case 'worker.rate':
      db.prepare('INSERT INTO task_rates (owner_id, task, rate, worker_id, created_at) VALUES (?,?,?,?,?)').run(owner, v.task, Number(v.rate), v.worker_id ?? null, t);
      return { rate_saved: true };
    case 'worker.work': {
      const ins = db.prepare('INSERT INTO work_entries (owner_id, worker_id, date, task, quantity, rate, amount, created_at) VALUES (?,?,?,?,?,?,?,?)');
      // amounts recomputed by code from quantity × rate (never taken from the payload text)
      for (const ln of v.lines as WorkLine[]) ins.run(owner, v.worker_id, v.date, ln.task, ln.quantity, ln.rate, entryAmount(ln.quantity, ln.rate), t);
      return { work_saved: true, entries: (v.lines as WorkLine[]).length };
    }
    case 'worker.correct':
      db.prepare('INSERT INTO work_entries (owner_id, worker_id, date, task, quantity, rate, amount, note, corrects_id, created_at) VALUES (?,?,?,?,?,?,?,?,NULL,?)')
        .run(owner, v.worker_id, v.date, v.task, v.delta, v.rate, entryAmount(v.delta, v.rate), `correction: ${v.before} → ${v.after}`, t);
      return { correction_saved: true };
    case 'worker.advance':
      db.prepare('INSERT INTO worker_advances (owner_id, worker_id, date, amount, created_at) VALUES (?,?,?,?,?)').run(owner, v.worker_id, v.date, Number(v.amount), t);
      return { advance_saved: true };
    case 'worker.settle': {
      // the amount is recomputed at the yes, so a change in between can never pay a stale figure
      const b = balance(owner, v.worker_id, v.from, v.to);
      if (b.owed <= 0) return { payment_saved: false, reason: 'nothing owed' };
      db.prepare('INSERT INTO worker_payments (owner_id, worker_id, date, amount, period_from, period_to, created_at) VALUES (?,?,?,?,?,?,?)').run(owner, v.worker_id, v.date, b.owed, v.from, v.to, t);
      return { payment_saved: true, amount: b.owed };
    }
    default: return { status: 'confirmed' };
  }
}

export function balance(owner: number, workerId: number, from: string, to: string) {
  const q = (sql: string) => db.prepare(sql).all(owner, workerId, from, to) as any[];
  return wageBalance({
    work: q('SELECT quantity, amount FROM work_entries WHERE owner_id = ? AND worker_id = ? AND date BETWEEN ? AND ?'),
    advances: q('SELECT amount FROM worker_advances WHERE owner_id = ? AND worker_id = ? AND date BETWEEN ? AND ?'),
    payments: q('SELECT amount FROM worker_payments WHERE owner_id = ? AND worker_id = ? AND date BETWEEN ? AND ?'),
  });
}
export function usualTask(owner: number, workerId: number): string | null {
  const r = db.prepare('SELECT task, SUM(quantity) q FROM work_entries WHERE owner_id = ? AND worker_id = ? GROUP BY task ORDER BY q DESC LIMIT 1').get(owner, workerId) as { task: string } | undefined;
  return r?.task ?? null;
}
export function owedLine(owner: number, a: any, appLang: unknown) {
  const l = L(appLang);
  const w = needWorker(owner, a?.worker, l);
  const wk = weekOf(a?.from ? String(a.from) : todayIst());
  const b = balance(owner, w.id, wk.from, wk.to);
  const vars = { name: w.name, work: wageMoney(b.work), adv: wageMoney(b.advances), paid: wageMoney(b.paid), owed: wageMoney(Math.abs(b.owed)) };
  const line = b.work === 0 && b.advances === 0 && b.paid === 0 ? wageText(l, 'nothingOwed', vars) : wageText(l, b.owed < 0 ? 'owedNeg' : 'owed', vars);
  return { worker_id: w.id, ...wk, ...b, line };
}

const latestConf = (owner: number, workerId: number, from: string) => db.prepare('SELECT status, note, responded_at, token FROM worker_confirmations WHERE owner_id = ? AND worker_id = ? AND period_from = ? ORDER BY id DESC LIMIT 1').get(owner, workerId, from) as { status: string; note: string | null; responded_at: string | null; token: string } | undefined;

export function listWorkers(owner: number, fromRaw?: unknown) {
  const wk = weekOf(fromRaw ? String(fromRaw) : todayIst());
  const ws = db.prepare('SELECT id, name, phone, language, active FROM workers WHERE owner_id = ? AND active = 1 ORDER BY name').all(owner) as WorkerRow[];
  const items = ws.map((w) => {
    const b = balance(owner, w.id, wk.from, wk.to);
    const all = balance(owner, w.id, '0000-01-01', '9999-12-31');
    const c = latestConf(owner, w.id, wk.from);
    return { id: w.id, name: w.name, phone: w.phone, language: w.language, ...b, advance_outstanding: all.owed < 0 ? -all.owed : 0, usual: usualTask(owner, w.id), confirmation: c ? { status: c.status, note: c.note, at: c.responded_at } : null };
  });
  const sum = (k: 'owed' | 'paid' | 'advance_outstanding') => Math.round(items.reduce((s, x) => s + Math.max(0, Number(x[k])) * 100, 0)) / 100;
  return { ...wk, items, metrics: { owed: sum('owed'), paid: sum('paid'), advances: sum('advance_outstanding'), pending: items.filter((x) => x.confirmation?.status === 'pending').length } };
}
function sheetFor(owner: number, workerId: number, from: string, to: string) {
  const q = (sql: string) => db.prepare(sql).all(owner, workerId, from, to) as any[];
  return {
    entries: q('SELECT id, date, task, quantity, rate, amount, note FROM work_entries WHERE owner_id = ? AND worker_id = ? AND date BETWEEN ? AND ? ORDER BY date, id'),
    advances: q('SELECT id, date, amount FROM worker_advances WHERE owner_id = ? AND worker_id = ? AND date BETWEEN ? AND ? ORDER BY date'),
    payments: q('SELECT id, date, amount FROM worker_payments WHERE owner_id = ? AND worker_id = ? AND date BETWEEN ? AND ? ORDER BY date'),
    totals: balance(owner, workerId, from, to),
  };
}
export function weekSheet(owner: number, workerId: number, fromRaw?: unknown) {
  const wk = weekOf(fromRaw ? String(fromRaw) : todayIst());
  const w = db.prepare('SELECT id, name, phone, language FROM workers WHERE id = ? AND owner_id = ?').get(workerId, owner) as WorkerRow | undefined;
  if (!w) throw new WorkerError(404, 'WORKER_NOT_FOUND', 'Worker not found.');
  const c = latestConf(owner, w.id, wk.from);
  return { worker: w, ...wk, ...sheetFor(owner, w.id, wk.from, wk.to), confirmation: c ? { status: c.status, note: c.note, at: c.responded_at } : null };
}

/** "send Ramesh his week": a token link (PUBLIC_BASE_URL, never localhost) + a message; WhatsApp opens only after yes. */
export function workerLink(owner: number, a: any, appLang: unknown) {
  const l = L(appLang);
  const w = a?.worker_id ? (db.prepare('SELECT id, name, phone, language, active FROM workers WHERE id = ? AND owner_id = ?').get(Number(a.worker_id), owner) as WorkerRow | undefined) ?? null : needWorker(owner, a?.worker, l);
  if (!w) throw new WorkerError(404, 'WORKER_NOT_FOUND', 'Worker not found.');
  const wk = weekOf(a?.from ? String(a.from) : todayIst());
  const base = phoneBaseUrl(); // worker links too: the share tunnel, else the Wi-Fi IP
  if (!base) throw new WorkerError(409, 'WORKER_NO_PUBLIC_URL', wageText(l, 'noLink'));
  const token = crypto.randomBytes(12).toString('base64url');
  db.prepare("INSERT INTO worker_confirmations (owner_id, worker_id, period_from, period_to, token, status, created_at) VALUES (?,?,?,?,?,'pending',?)").run(owner, w.id, wk.from, wk.to, token, now());
  const url = `${base}/w/${token}`;
  const message = wageText(l, 'link', { name: w.name, from: wk.from, to: wk.to, url });
  const digits = String(w.phone || '').replace(/\D/g, '');
  return { worker_name: w.name, url, message, phone: w.phone, wa_url: `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(message)}` };
}

// ── the worker's own page (no login; the token is the key) ──
const byToken = (token: string) => db.prepare('SELECT * FROM worker_confirmations WHERE token = ?').get(String(token || '')) as any;
export function workerLinkView(token: string) {
  const c = byToken(token);
  if (!c) throw new WorkerError(404, 'WORKER_LINK_GONE', 'This link is not valid.');
  const w = db.prepare('SELECT name, language FROM workers WHERE id = ?').get(c.worker_id) as { name: string; language: string };
  const shop = (db.prepare('SELECT name FROM owners WHERE id = ?').get(c.owner_id) as { name: string } | undefined)?.name || '';
  return { name: w.name, language: w.language, shop, from: c.period_from, to: c.period_to, status: c.status, note: c.note, ...sheetFor(c.owner_id, c.worker_id, c.period_from, c.period_to) };
}
export function workerLinkRespond(token: string, body: any) {
  const c = byToken(token);
  if (!c) throw new WorkerError(404, 'WORKER_LINK_GONE', 'This link is not valid.');
  const status = body?.status === 'confirmed' ? 'confirmed' : body?.status === 'disputed' ? 'disputed' : null;
  if (!status) throw new WorkerError(422, 'WORKER_LINK_STATUS', 'Choose Correct or Not correct.');
  db.prepare('UPDATE worker_confirmations SET status = ?, note = ?, responded_at = ? WHERE id = ?').run(status, String(body?.note || '').slice(0, 300) || null, now(), c.id);
  return { status };
}
