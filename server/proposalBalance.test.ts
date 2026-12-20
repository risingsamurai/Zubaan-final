import { describe, it, expect, beforeAll } from 'vitest';
import { initDb } from './db.js';
import { createProposal } from './assistant.js';

beforeAll(() => { initDb(); });

describe('order.new proposal balance', () => {
  it('fills the balance from total minus advance when only a total was said', () => {
    const p = createProposal(1, 'order.new', { customer_name: 'Sunita', total_amount: 1200 } as any, 'en') as any;
    expect(p.payload.balance).toBe(1200);
    expect(p.readback_text).toContain('Balance');
    expect(p.readback_text).toMatch(/1,?200/);
  });
  it('keeps a balance that was already worked out', () => {
    const p = createProposal(1, 'order.new', { customer_name: 'Ravi', total_amount: 2000, advance_paid: 500, balance: 1500 } as any, 'en') as any;
    expect(p.payload.balance).toBe(1500);
  });
});
