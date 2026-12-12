// Records: totals vs a hand-computed dataset (owner 77, so other suites cannot change it); filters, search,
// sort, pagination; the endpoints never write.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import { db, initDb } from './db.js';
import { computeHash } from './hashchain.js';
import { istToday } from '@zubaan/shared';
import { executePlan } from './brain/executor.js';
const tool = async (name: string, args: Record<string, unknown>, said: string) => ((await executePlan({ steps: [{ tool: name, args }], language: 'en' } as any, said, O)) as any).results[0];

const O = 77;
let server: http.Server; let base = '';
const get = async (p: string) => { const r = await fetch(`${base}/api${p}${p.includes('?') ? '&' : '?'}owner_id=${O}`); return { status: r.status, text: await r.clone().text(), body: await r.json().catch(() => null) as any }; };
const day = (n: number) => new Date(Date.parse(`${istToday()}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const nowIso = new Date().toISOString();

function order(name: string, total: number, advance: number, delivery: string, status: string, payments: number[] = []) {
  const paid = advance + payments.reduce((s, x) => s + x, 0);
  const id = Number(db.prepare(`INSERT INTO commitments (owner_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at)
    VALUES (?, ?, 'Kurta', ?, ?, ?, ?, ?, 1, ?, ?)`).run(O, name, total, paid, total - paid, delivery, status, nowIso, nowIso).lastInsertRowid);
  let prev = 'GENESIS'; let v = 1;
  const add = (type: string, payload: object) => {
    const hash = computeHash(prev, payload, '', nowIso);
    db.prepare('INSERT INTO events (commitment_id, version, type, actor, payload_json, prev_hash, hash, created_at) VALUES (?,?,?,?,?,?,?,?)').run(id, v++, type, 'owner', JSON.stringify(payload), prev, hash, nowIso);
    prev = hash;
  };
  add('created', { total_amount: total, advance_paid: advance });
  for (const p of payments) add('payment', { action: 'payment.received', amount: p });
  return id;
}
const snapshot = () => JSON.stringify(['commitments', 'events', 'bills', 'workers', 'worker_payments', 'worker_advances', 'cash_entries', 'proposals']
  .map((t) => db.prepare(`SELECT COUNT(*) n, COALESCE(MAX(id),0) m FROM ${t}`).get()));

beforeAll(async () => {
  initDb();
  db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Records Test Shop', ?)").run(O, nowIso);
  for (const t of ['bills', 'cash_entries', 'worker_payments', 'worker_advances', 'workers']) db.prepare(`DELETE FROM ${t} WHERE owner_id = ?`).run(O);
  db.prepare('DELETE FROM events WHERE commitment_id IN (SELECT id FROM commitments WHERE owner_id = ?)').run(O);
  db.prepare('DELETE FROM commitments WHERE owner_id = ?').run(O);
  order('Ravi Kumar', 1000, 200, day(-1), 'acknowledged', [300]);       // overdue, balance 500
  order('Meena Joshi', 2000, 0, day(-3), 'delivered', [2000]);         // completed, balance 0
  order('Ravi Kumar', 800, 100, day(10), 'acknowledged');               // pending, balance 700
  order('Sita Devi', 500, 0, day(5), 'cancelled');                      // cancelled: not counted
  db.prepare(`INSERT INTO bills (owner_id, supplier, bill_number, bill_date, total, extract_json, findings_json, sha256, created_at) VALUES (?, 'Sharma Textiles', 'ST-1', ?, 1500, '{}', '[]', 'x', ?)`).run(O, istToday(), nowIso);
  const w = Number(db.prepare(`INSERT INTO workers (owner_id, name, language, created_at) VALUES (?, 'Ramesh', 'bn', ?)`).run(O, nowIso).lastInsertRowid);
  db.prepare('INSERT INTO worker_payments (owner_id, worker_id, date, amount, created_at) VALUES (?,?,?,300,?)').run(O, w, istToday(), nowIso);
  db.prepare('INSERT INTO worker_advances (owner_id, worker_id, date, amount, created_at) VALUES (?,?,?,200,?)').run(O, w, istToday(), nowIso);
  db.prepare("INSERT INTO cash_entries (owner_id, day, kind, amount, note, created_at) VALUES (?, ?, 'expense', 250, 'tea', ?)").run(O, istToday(), nowIso);
  const { recordsRouter } = await import('./routes/records.js');
  const app = express(); app.use('/api', recordsRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server?.close(); });

describe('Records', () => {
  it('summary totals match the hand-computed dataset', async () => {
    const s = (await get('/records/summary?period=all')).body;
    expect(s.earned).toBe(2600);       // 200 + 300 + 2000 + 100
    expect(s.to_collect).toBe(1200);   // 500 + 700 (cancelled not counted)
    expect(s.overdue).toBe(500); expect(s.overdue_count).toBe(1);
    expect(s.spent).toEqual({ bills: 1500, workers: 500, expenses: 250, supplier_payments: null, total: 2250 });
    expect(s.net).toBe(350);
    expect(s.orders.total).toBe(4);
    expect(s.orders.by_state).toEqual({ overdue: 1, completed: 1, pending: 1, cancelled: 1 });
    expect(s.top_debtor).toEqual({ name: 'Ravi Kumar', balance: 1200 });
    expect(s.chain.ok).toBe(true);
    expect(s.monthly.at(-1)).toMatchObject({ earned: 2600, spent: 2250 });
  });
  it('filters, search (Roman + Devanagari), sort, pagination', async () => {
    const over = (await get('/records/list?type=orders&status=overdue')).body;
    expect(over.rows.map((r: any) => r.customer)).toEqual(['Ravi Kumar']);
    const open = (await get('/records/list?type=orders&status=open')).body;
    expect(open.total).toBe(2);
    expect((await get('/records/list?type=orders&q=ravi')).body.total).toBe(2);
    expect((await get(`/records/list?type=orders&q=${encodeURIComponent('रवि')}`)).body.total).toBe(2);
    const sorted = (await get('/records/list?type=orders&sort=total&dir=asc')).body.rows.map((r: any) => r.total);
    expect(sorted).toEqual([500, 800, 1000, 2000]);
    const cust = (await get('/records/list?type=customers&sort=balance')).body.rows[0];
    expect(cust).toMatchObject({ customer: 'Ravi Kumar', orders: 2, billed: 1800, paid: 600, balance: 1200 });
    const pays = (await get('/records/list?type=payments')).body;
    expect(pays.total).toBe(4);
    expect((await get('/records/list?type=workers')).body.rows[0]).toMatchObject({ worker: 'Ramesh', advances: 200, paid: 300, owed: -500 });
    expect((await get('/records/list?type=suppliers')).body.rows[0]).toMatchObject({ supplier: 'Sharma Textiles', bills: 1, total: 1500 });
    for (let i = 0; i < 30; i++) db.prepare("INSERT INTO cash_entries (owner_id, day, kind, amount, created_at) VALUES (?, ?, 'expense', 1, ?)").run(O, istToday(), nowIso);
    const act = (await get('/records/list?type=activity&page=2')).body;
    expect(act.page_size).toBe(25); expect(act.page).toBe(2); expect(act.total).toBeGreaterThan(25);
    db.prepare("DELETE FROM cash_entries WHERE owner_id = ? AND amount = 1").run(O);
  });
  it('CSV is the whole filtered view, not one page', async () => {
    const r = await get('/records/export.csv?type=orders&status=open');
    const lines = r.text.replace(/^﻿/, '').trim().split('\n');
    expect(lines[0]).toBe('id,customer,phone,item,total,paid,balance,due,created,status_label');
    expect(lines).toHaveLength(3);
  });
  it('the endpoints never write', async () => {
    const before = snapshot();
    for (const p of ['/records/summary?period=month', '/records/list?type=orders', '/records/list?type=activity', '/records/export.csv?type=payments', '/records/list?type=workers'])
      expect((await get(p)).status).toBe(200);
    expect(snapshot()).toBe(before);
  });
  it('Live tools: open database, filters, questions (code-made answers), export', async () => {
    const open = await tool('records_open', {}, 'open database');
    expect(open.result_data.client_action).toBe('records_open');
    expect((await tool('records_open', { status: 'overdue' }, 'overdue orders')).result_data).toMatchObject({ tab: 'orders', status: 'overdue' });
    expect((await tool('records_open', { status: 'pending' }, 'show pending orders')).result_data.status).toBe('pending');
    expect((await tool('records_open', { tab: 'payments', period: 'month' }, "this month's payments")).result_data).toMatchObject({ tab: 'payments', period: 'month' });
    expect((await tool('records_open', { q: 'Ravi' }, 'Ravi ke saare orders')).result_data.q).toBe('Ravi');
    expect((await tool('records_open', { status: 'completed', period: 'week' }, 'show completed orders this week')).result_data).toMatchObject({ status: 'completed', period: 'week' });
    expect((await tool('records_open', { sort: 'amount' }, 'sort by amount')).result_data.sort).toBe('total');
    expect((await tool('records_ask', { question: 'earned', period: 'all' }, 'how much did I earn')).spoken_reply).toBe('You received ₹2,600 in all.');
    expect((await tool('records_ask', { question: 'to_collect' }, 'kitna paisa baaki hai')).spoken_reply).toBe('₹1,200 is still to collect.');
    expect((await tool('records_ask', { question: 'spent', period: 'all' }, 'how much did I spend')).spoken_reply).toBe('You spent ₹2,250 in all.');
    expect((await tool('records_ask', { question: 'top_debtor' }, 'who owes the most')).spoken_reply).toBe('Ravi Kumar owes the most: ₹1,200.');
    expect((await tool('records_ask', { question: 'pending_orders' }, 'how many orders are pending')).spoken_reply).toBe('2 orders are pending.');
    expect((await tool('records_ask', { question: 'overdue' }, 'overdue')).result_data).toMatchObject({ highlight: 'overdue', status: 'overdue' });
    expect((await tool('records_export', {}, 'export this')).result_data).toMatchObject({ client_action: 'records_export', format: 'csv' });
  });
  it('supplier payments are "not tracked yet" (null, never 0)', async () => {
    expect((await get('/records/summary')).body.spent.supplier_payments).toBeNull();
  });
  it('Word export: every tab with all rows, summary totals, saved bill photo, read back from the .docx', async () => {
    const { unzipSync, strFromU8 } = await import('fflate');
    const fs = await import('node:fs'); const path = await import('node:path');
    const { dataDir } = await import('./db.js');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    fs.mkdirSync(path.join(dataDir, 'bills'), { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'bills', 'rec-test.png'), png);
    db.prepare(`INSERT INTO bills (owner_id, supplier, bill_number, bill_date, total, extract_json, findings_json, image_file, image_mime, sha256, created_at) VALUES (?, 'Sharma Textiles', 'ST-2', ?, 0, '{}', '[]', 'rec-test.png', 'image/png', 'y', ?)`).run(O, istToday(), nowIso);
    const before = snapshot();
    const r = await fetch(`${base}/api/records/export.docx?period=all&lang=en&owner_id=${O}`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('wordprocessingml');
    const files = unzipSync(new Uint8Array(await r.arrayBuffer()));
    const xml = strFromU8(files['word/document.xml']);
    const tables = xml.split('<w:tbl>').slice(1).map((t) => (t.match(/<w:tr[ >]/g) || []).length - 1); // minus the header row
    // summary (10 lines), orders 4, payments 4 (2 payment events + 2 advances), customers 2 (cancelled-only Sita left out),
    // suppliers 1, workers 1, activity 11 (6 chain events + 5 spending records)
    expect(tables).toEqual([10, 4, 4, 2, 1, 1, 11]);
    expect(xml).toContain('₹2,600'); expect(xml).toContain('₹1,200'); expect(xml).toContain('₹2,250'); expect(xml).toContain('₹350');
    expect(xml).toContain('not tracked yet');
    expect(xml).toContain('Records Test Shop');
    expect(Object.keys(files).filter((f) => f.startsWith('word/media/'))).toHaveLength(1);
    expect(xml).toContain('w:orient="landscape"'); // orders + workers tables are wide
    const footer = Object.keys(files).filter((f) => /word\/footer\d*\.xml/.test(f)).map((f) => strFromU8(files[f])).join('');
    expect(footer).toContain('PAGE'); expect(footer).toContain('NUMPAGES');
    const hi = unzipSync(new Uint8Array(await (await fetch(`${base}/api/records/export.docx?period=all&lang=hi&owner_id=${O}`)).arrayBuffer()));
    const hx = strFromU8(hi['word/document.xml']);
    expect(hx).toContain('कुल कमाई'); expect(hx).toContain('Noto Sans Devanagari');
    expect(snapshot()).toBe(before); // export never writes
  });
});
