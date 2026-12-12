import { describe, it, expect, beforeAll } from 'vitest';
import { db, initDb } from './db.js';
import { seedData } from './seed.js';
import { route } from '@zubaan/shared';
import { verifyChain, computeHash, type StoredEvent } from './hashchain.js';

// HTTP checks run only against a server you name (own port, temp DB): never the owner's real server on 4000.
const LIVE_BASE = process.env.ZUBAAN_TEST_BASE || '';
const itLive = LIVE_BASE ? it : it.skip;

describe('Zubaan End-to-End Acceptance Tests', () => {
  beforeAll(() => {
    initDb();
    seedData();
  });

  it('1. Recognizes and routes core order utterance: "Sharma ji, 2000 ka, 1000 advance, 4 din ke baad pay karna hai"', () => {
    const res = route('Sharma ji, 2000 ka, 1000 advance, 4 din ke baad pay karna hai');
    expect(res.intent).toBe('order.new');
    expect(res.entities.customer_name).toBe('Sharma ji');
    expect(res.entities.total_amount).toBe(2000);
    expect(res.entities.advance_paid).toBe(1000);
    expect(res.entities.balance).toBe(1000);
    expect(res.needsConfirmation).toBe(true);
  });

  it('2. Seed database contains seeded commitments, events, and tamper-evident hashes', () => {
    const commitments = db.prepare('SELECT * FROM commitments').all();
    expect(commitments.length).toBeGreaterThanOrEqual(3);

    const sharmaAck = commitments.find((c: any) => c.status === 'acknowledged');
    expect(sharmaAck).toBeDefined();

    const events = db.prepare('SELECT * FROM events WHERE commitment_id = ? ORDER BY version ASC').all(sharmaAck.id) as StoredEvent[];
    expect(events.length).toBe(2);

    // Verify hash chain
    const verify = verifyChain(events);
    expect(verify.valid).toBe(true);
  });

  it('3. Dispute detection: flags dispute status when customer rejects', () => {
    const disputed = db.prepare("SELECT * FROM commitments WHERE status = 'disputed'").get() as any;
    expect(disputed).toBeDefined();

    const disputeRecord = db.prepare('SELECT * FROM disputes WHERE commitment_id = ?').get(disputed.id) as any;
    expect(disputeRecord).toBeDefined();
    expect(disputeRecord.status).toBe('open');
  });

  it('4. FutureSight risk query accurately spots delayed parts', () => {
    const delayedDep = db.prepare("SELECT * FROM dependencies WHERE status = 'needed' OR status = 'delayed'").all();
    expect(delayedDep.length).toBeGreaterThan(0);
  });

  itLive('5. POST /api/brain/plan generates structured plan via Fake adapter', async () => {
    const res = await fetch(`${LIVE_BASE}/api/brain/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Promise Ledger kholo', mode: 'ai' }),
    });
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.mode).toBe('ai');
    expect(['nav_screen', 'nav_open', 'nav_home']).toContain(data.plan.steps[0].tool);
  });

  itLive('6. POST /api/brain/plan handles fast-path stop immediately', async () => {
    const res = await fetch(`${LIVE_BASE}/api/brain/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'ruko', mode: 'ai' }),
    });
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.mode).toBe('fast_path');
    expect(data.fast_path.handled).toBe(true);
  });

  itLive('7. POST /api/brain/plan falls back cleanly in classic mode', async () => {
    const res = await fetch(`${LIVE_BASE}/api/brain/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Promise Ledger kholo', mode: 'classic' }),
    });
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.mode).toBe('classic');
    expect(data.fallback).toBe(true);
  });
});
