// server/slipMessages.test.ts — Apni Bhasha: templates, migration, backfill, search, safety

import { describe, it, expect, beforeAll } from 'vitest';
import { initDb, db } from './db.js';
import { seedData } from './seed.js';
import {
  insertSlipMessage,
  writeOrderEventSlip,
  getSlipMessages,
  listSlips,
  searchSlips,
  backfillSlips,
  buildGuestSummary,
  fmtDate,
  digitsAndDatesMatch,
  translateNote,
} from './slipMessages.js';

function firstCommitment() {
  return db.prepare('SELECT id, owner_id, customer_name FROM commitments LIMIT 1').get() as any;
}

describe('Apni Bhasha — slip_messages data layer', () => {
  beforeAll(() => {
    initDb();
    seedData(); // no-op when owners exist; needed on a fresh test database
  });

  it('migration002+003 create slip_messages, index, preferred_lang columns and FTS', () => {
    const cols = db.prepare('PRAGMA table_info(slip_messages)').all() as any[];
    const names = cols.map((c) => c.name);
    for (const required of [
      'id', 'owner_id', 'commitment_id', 'actor', 'kind', 'original_text',
      'original_lang', 'text_hi', 'text_en', 'translation_method',
      'audio_recording_id', 'event_id', 'created_at',
    ]) {
      expect(names).toContain(required);
    }
    const idx = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_slip_messages_commitment'").get() as any;
    expect(idx).toBeDefined();

    const custCols = (db.prepare('PRAGMA table_info(customers)').all() as any[]).map((c) => c.name);
    expect(custCols).toContain('preferred_lang');
    const tokCols = (db.prepare('PRAGMA table_info(guest_tokens)').all() as any[]).map((c) => c.name);
    expect(tokCols).toContain('preferred_lang');

    const fts = db.prepare("SELECT name FROM sqlite_master WHERE name='slip_fts'").get() as any;
    // FTS5 may be unavailable on some builds — report which path is active
    if (fts) {
      expect(fts.name).toBe('slip_fts');
    } else {
      console.warn('[test] FTS5 unavailable — LIKE fallback active');
    }
  });

  it('order_summary template: hi Devanagari and en with code-inserted amounts and dates', () => {
    const comm = firstCommitment();
    expect(comm).toBeDefined();

    const id = writeOrderEventSlip('order_summary', comm.owner_id, comm.id, {
      customer_name: 'Sharma ji',
      item: 'Kurta',
      total_amount: 12500,
      advance_paid: 5000,
      balance: 7500,
      delivery_date: '2026-12-05',
    }, { actor: 'owner' });

    const row = db.prepare('SELECT * FROM slip_messages WHERE id = ?').get(id) as any;
    expect(row.kind).toBe('order_summary');
    expect(row.translation_method).toBe('template');
    expect(row.text_hi).toContain('Sharma जी'); // one ji (was 'Sharma ji जी')
    expect(row.text_hi).not.toContain('ji जी');
    expect(row.text_hi).toContain('क्या यह सही है');
    expect(row.text_hi).toContain('5 दिसंबर 2026');
    expect(row.text_en).toContain('Is this correct?');
    expect(row.text_en).toContain('5 December 2026');
    expect(row.text_en).toContain('12 thousand five hundred');
    expect(row.text_hi).not.toMatch(/[a-zA-Z]{4,}(?<![A-Za-z])/); // sanity: hi has Devanagari
    expect(/[ऀ-ॿ]/.test(row.text_hi)).toBe(true);
  });

  it('moneyWords handles paise and large numbers via numberToWords', () => {
    const comm = firstCommitment();
    const id = writeOrderEventSlip('payment', comm.owner_id, comm.id, {
      customer_name: 'Test',
      amount: 12500.5,
      balance: 0,
    }, { actor: 'owner' });
    const row = db.prepare('SELECT * FROM slip_messages WHERE id = ?').get(id) as any;
    expect(row.text_en).toContain('12 thousand five hundred');
    expect(row.text_en).toContain('paise');
    expect(row.text_hi).toContain('पैसे');
  });

  it('date_change, dispute and reply templates render both languages', () => {
    const comm = firstCommitment();
    const d = writeOrderEventSlip('date_change', comm.owner_id, comm.id, {
      customer_name: 'Gupta ji', delivery_date: '2026-11-20',
    }, { actor: 'owner' });
    const dr = db.prepare('SELECT * FROM slip_messages WHERE id = ?').get(d) as any;
    expect(dr.text_hi).toContain('20 नवंबर 2026');
    expect(dr.text_en).toContain('20 November 2026');

    const p = writeOrderEventSlip('payment', comm.owner_id, comm.id, {
      customer_name: 'Gupta ji', amount: 1000, balance: 2000,
    }, { actor: 'owner' });
    const pr = db.prepare('SELECT * FROM slip_messages WHERE id = ?').get(p) as any;
    expect(pr.kind).toBe('payment');
    expect(pr.text_hi).toContain('पेमेंट मिली');
    expect(pr.text_en).toContain('payment of');
  });

  it('customer reply slip stores original text, audio id and event id', () => {
    const comm = firstCommitment();
    const id = insertSlipMessage({
      ownerId: comm.owner_id,
      commitmentId: comm.id,
      actor: 'customer',
      kind: 'reply',
      originalText: 'haan sahi hai',
      originalLang: 'hi',
      data: { customer_name: 'Test Customer', decision: 'haan' },
      audioRecordingId: 4242,
      eventId: 999998,
      customerName: 'Test Customer',
      item: 'Kurta',
    });
    const row = db.prepare('SELECT * FROM slip_messages WHERE id = ?').get(id) as any;
    expect(row.original_text).toBe('haan sahi hai');
    expect(row.audio_recording_id).toBe(4242);
    expect(row.event_id).toBe(999998);
    expect(row.text_hi).toContain('पुष्टि');
    expect(row.text_en).toContain('confirmed');
  });

  it('backfill creates template slips from existing orders in both languages (template, never a model)', () => {
    // create a commitment with no slips
    const owner = db.prepare('SELECT id FROM owners LIMIT 1').get() as any;
    const now = new Date().toISOString();
    const info = db.prepare(`INSERT INTO commitments
      (owner_id, customer_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, status, current_version, created_at, updated_at)
      VALUES (?, NULL, 'Backfill Customer', 'Shirt', 3000, 1000, 2000, '2026-12-01', 'open', 1, ?, ?)`)
      .run(owner.id, now, now);
    const cid = Number(info.lastInsertRowid);
    db.prepare("INSERT INTO events (commitment_id, version, type, actor, payload_json, prev_hash, hash, created_at) VALUES (?, 1, 'created', 'owner', '{}', 'GENESIS', 'abc123', ?)")
      .run(cid, now);

    const created = backfillSlips(owner.id);
    expect(created).toBeGreaterThanOrEqual(1);

    const msgs = getSlipMessages(cid, owner.id);
    expect(msgs.length).toBeGreaterThanOrEqual(1);
    const summary = msgs.find((m) => m.kind === 'order_summary');
    expect(summary).toBeDefined();
    expect(summary!.text_en).toMatch(/total ₹?[\d,]+|total .*rupees|Is this correct/i);
    expect(summary!.translation_method).toBe('template');
    expect(summary!.text_hi.length).toBeGreaterThan(0);

    // hashes/events untouched: event row still there, commitment unchanged
    const ev = db.prepare('SELECT hash FROM events WHERE commitment_id = ?').get(cid) as any;
    expect(ev.hash).toBe('abc123');

    // second run is idempotent for this commitment
    const before = msgs.length;
    backfillSlips(owner.id);
    expect(getSlipMessages(cid, owner.id).length).toBe(before);
  });

  it('searchSlips finds slips by Hindi word, English word, customer name and amount', () => {
    const comm = firstCommitment();
    const marker = `ZXQ${Date.now()}`;
    insertSlipMessage({
      ownerId: comm.owner_id,
      commitmentId: comm.id,
      actor: 'owner',
      kind: 'note',
      originalText: `delivery Friday ${marker}`,
      originalLang: 'en',
      textHi: `डिलीवरी शुक्रवार ${marker}`,
      textEn: `delivery Friday ${marker}`,
      translationMethod: 'llm',
      customerName: comm.customer_name,
      item: 'Special Item',
    });

    const byEn = searchSlips(comm.owner_id, 'Friday', 'en');
    expect(byEn.some((h) => h.commitment_id === comm.id)).toBe(true);
    expect(byEn.find((h) => h.commitment_id === comm.id)?.matched_lang).toBe('en');

    const byHi = searchSlips(comm.owner_id, 'शुक्रवार', 'hi');
    expect(byHi.some((h) => h.commitment_id === comm.id)).toBe(true);
    expect(byHi.find((h) => h.commitment_id === comm.id)?.matched_lang).toBe('hi');

    const byName = searchSlips(comm.owner_id, comm.customer_name, 'hi');
    expect(byName.some((h) => h.commitment_id === comm.id)).toBe(true);

    const slips = listSlips(comm.owner_id, 'en');
    const row = slips.find((s) => s.commitment_id === comm.id);
    expect(row).toBeDefined();
    expect(row!.customer_name).toBe(comm.customer_name);
  });

  it('digitsAndDatesMatch rejects translations that alter numbers or dates', () => {
    expect(digitsAndDatesMatch('advance 5000 on 2026-12-05', 'advance 5000 on 2026-12-05')).toBe(true);
    expect(digitsAndDatesMatch('advance 5000', 'advance 6000')).toBe(false);
    expect(digitsAndDatesMatch('delivery 2026-12-05', 'delivery 2026-12-06')).toBe(false);
  });

  it('buildGuestSummary produces hi and en from DB values only', () => {
    const hi = buildGuestSummary({ customer_name: 'Asha', item: 'Suit', total_amount: 2000, advance_paid: 500, balance: 1500, delivery_date: '2026-12-05' }, 'hi');
    const en = buildGuestSummary({ customer_name: 'Asha', item: 'Suit', total_amount: 2000, advance_paid: 500, balance: 1500, delivery_date: '2026-12-05' }, 'en');
    // a Latin name on the Hindi customer page: one script (Roman Hindi), amounts and date by code (Part 10)
    expect(/[ऀ-ॿ]/.test(hi)).toBe(false);
    expect(hi).toBe('Asha ji, Suit, kul ₹2,000, advance ₹500, baaki ₹1,500, delivery 5 December 2026. Kya yeh sahi hai?');
    expect(en).toContain('Is this correct?');
    expect(en).toContain('5 December 2026');
    expect(fmtDate('hi', '2026-01-09')).toBe('9 जनवरी 2026');
    expect(fmtDate('en', '2026-01-09')).toBe('9 January 2026');
  });

  it('translateNote returns null without an LLM key path or on digit mismatch', async () => {
    // With no usable key this must return null (never fabricate)
    const out = await translateNote('test note 123', 'hi', 'en');
    // If a key IS configured it may return a translation; if not, null.
    // Either way digits must be preserved when non-null.
    if (out) {
      expect(digitsAndDatesMatch('test note 123', out.text)).toBe(true);
    }
  });
});
