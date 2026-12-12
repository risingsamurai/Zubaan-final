// server/brain/executor.multistep.test.ts — multi-step safety + code-side resolution
import { describe, it, expect, beforeAll } from 'vitest';
import { initDb, db } from '../db.js';
import { seedData } from '../seed.js';
import { executePlan, resolveOrder } from './executor.js';
import type { Plan } from '@zubaan/shared';

function plan(steps: Plan['steps']): Plan {
  return { language: 'hi', steps, needs_clarification: null, reply_hint: '' };
}

describe('Executor: multi-step plans', () => {
  beforeAll(() => {
    initDb();
    seedData();
  });

  it('runs navigation before a write, creates one proposal, and skips everything after it', () => {
    const before = (db.prepare('SELECT COUNT(*) as c FROM commitments').get() as any).c;
    const report = executePlan(
      plan([
        { tool: 'nav_open', args: { target: 'promise-ledger' }, confidence: 1 },
        { tool: 'order_record_payment', args: { customer_name: 'Sharma ji', amount: '500' }, confidence: 1 },
        { tool: 'order_create', args: { customer_name: 'Second Write', total_amount: '900' }, confidence: 1 },
        { tool: 'nav_open', args: { target: 'futuresight' }, confidence: 1 },
      ]),
      'ledger kholo, Sharma ji ne 500 diye, aur naya order 900 ka, phir futuresight'
    );
    expect(report.proposals_created).toBe(1);
    expect(report.results[0].success).toBe(true);
    expect(report.results[0].executed_immediately).toBe(true);
    expect(report.results[1].proposal).toBeDefined();
    expect(report.results[2].skipped).toBe(true);
    expect(report.results[3].skipped).toBe(true);
    // Nothing was written to commitments: writes are proposals only
    const after = (db.prepare('SELECT COUNT(*) as c FROM commitments').get() as any).c;
    expect(after).toBe(before);
  });

  it('payment amount comes from the deterministic parser, not the model', () => {
    const report = executePlan(
      plan([{ tool: 'order_record_payment', args: { customer_name: 'Sharma ji', amount: '5000' }, confidence: 1 }]),
      'Sharma ji ne paanch sau diye'
    );
    expect(report.results[0].proposal.payload.amount).toBe(500);
    expect(report.results[0].number_mismatch).toBeDefined();
  });

  it('ui_press and scroll are returned for the browser to run immediately', () => {
    const report = executePlan(
      plan([
        { tool: 'ui_press', args: { control: 'promise-ledger.history' }, confidence: 1 },
        { tool: 'ui_scroll', args: { direction: 'down' }, confidence: 1 },
      ]),
      'history dikhao aur neeche karo'
    );
    expect(report.results.map((r) => r.result_data?.client_action)).toEqual(['ui_press', 'ui_scroll']);
    expect(report.proposals_created).toBe(0);
  });
});

describe('Executor: resolveOrder (names resolved by code)', () => {
  beforeAll(() => {
    initDb();
    seedData();
  });

  it('finds an order by customer name, ignoring "ji"', () => {
    const any = db.prepare("SELECT customer_name FROM commitments WHERE owner_id = 1 AND status != 'draft' ORDER BY id DESC LIMIT 1").get() as any;
    const firstWord = String(any.customer_name).split(/\s+/)[0];
    const r = resolveOrder(1, { customer_name: `${firstWord} ji` });
    expect(r.kind === 'one' || r.kind === 'many').toBe(true);
  });

  it('returns none for a name that does not exist', () => {
    expect(resolveOrder(1, { customer_name: 'Zzyzx Qwerty' }).kind).toBe('none');
  });

  it('resolves ordinals and the selected order', () => {
    const first = resolveOrder(1, { ordinal: 'pehla' });
    expect(first.kind).toBe('one');
    if (first.kind === 'one') {
      const sel = resolveOrder(1, { customer_name: 'iska' }, { selectedCommitmentId: first.row.id });
      expect(sel.kind === 'one' && sel.row.id === first.row.id).toBe(true);
    }
  });
});
