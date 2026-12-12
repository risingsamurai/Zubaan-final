import { describe, it, expect } from 'vitest';
import { canonicalJson, computeHash, verifyChain, type StoredEvent } from './hashchain.js';

describe('canonicalJson', () => {
  it('sorts object keys recursively', () => {
    const obj1 = { b: 2, a: 1, c: { y: 'bar', x: 'foo' } };
    const obj2 = { a: 1, c: { x: 'foo', y: 'bar' }, b: 2 };
    expect(canonicalJson(obj1)).toBe(canonicalJson(obj2));
    expect(canonicalJson(obj1)).toBe('{"a":1,"b":2,"c":{"x":"foo","y":"bar"}}');
  });

  it('handles arrays preserving order', () => {
    expect(canonicalJson([3, 1, 2])).toBe('[3,1,2]');
  });
});

describe('computeHash and verifyChain', () => {
  const t0 = '2026-11-29T00:00:00.000Z';
  const t1 = '2026-11-29T00:01:00.000Z';
  const payload0 = { total: 2000, advance: 1000, balance: 1000 };
  const payload1 = { payment: 500, new_balance: 500 };

  it('computes expected hash from GENESIS and verifies chain', () => {
    const hash0 = computeHash('GENESIS', payload0, '', t0);
    const hash1 = computeHash(hash0, payload1, 'audio-sha-123', t1);

    const events: StoredEvent[] = [
      {
        commitment_id: 1,
        version: 1,
        type: 'created',
        actor: 'owner',
        payload_json: JSON.stringify(payload0),
        audio_id: null,
        prev_hash: 'GENESIS',
        hash: hash0,
        created_at: t0,
      },
      {
        commitment_id: 1,
        version: 2,
        type: 'payment',
        actor: 'owner',
        payload_json: JSON.stringify(payload1),
        audio_id: 10,
        prev_hash: hash0,
        hash: hash1,
        created_at: t1,
      },
    ];

    const res = verifyChain(events, { 10: 'audio-sha-123' });
    expect(res.valid).toBe(true);
    expect(res.brokenAtVersion).toBeUndefined();
  });

  it('detects tampering in payload', () => {
    const hash0 = computeHash('GENESIS', payload0, '', t0);
    const hash1 = computeHash(hash0, payload1, '', t1);

    const events: StoredEvent[] = [
      {
        commitment_id: 1,
        version: 1,
        type: 'created',
        actor: 'owner',
        payload_json: JSON.stringify({ ...payload0, balance: 500 }), // tampered!
        audio_id: null,
        prev_hash: 'GENESIS',
        hash: hash0,
        created_at: t0,
      },
      {
        commitment_id: 1,
        version: 2,
        type: 'payment',
        actor: 'owner',
        payload_json: JSON.stringify(payload1),
        audio_id: null,
        prev_hash: hash0,
        hash: hash1,
        created_at: t1,
      },
    ];

    const res = verifyChain(events);
    expect(res.valid).toBe(false);
    expect(res.brokenAtVersion).toBe(1);
  });

  it('detects tampering in prev_hash linkage', () => {
    const hash0 = computeHash('GENESIS', payload0, '', t0);
    const hash1 = computeHash('BROKEN', payload1, '', t1);

    const events: StoredEvent[] = [
      {
        commitment_id: 1,
        version: 1,
        type: 'created',
        actor: 'owner',
        payload_json: JSON.stringify(payload0),
        audio_id: null,
        prev_hash: 'GENESIS',
        hash: hash0,
        created_at: t0,
      },
      {
        commitment_id: 1,
        version: 2,
        type: 'payment',
        actor: 'owner',
        payload_json: JSON.stringify(payload1),
        audio_id: null,
        prev_hash: 'BROKEN',
        hash: hash1,
        created_at: t1,
      },
    ];

    const res = verifyChain(events);
    expect(res.valid).toBe(false);
    expect(res.brokenAtVersion).toBe(2);
  });
});
