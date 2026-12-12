// server/brain/executor.test.ts — Unit tests for Context Packer, Grounding & Plan Executor

import { describe, it, expect, beforeAll } from 'vitest';
import { initDb } from '../db.js';
import { seedData } from '../seed.js';
import { buildContextPack } from './contextPacker.js';
import { executePlan } from './executor.js';
import type { Plan } from '@zubaan/shared';

describe('Context Packer & Plan Executor', () => {
  beforeAll(() => {
    initDb();
    seedData();
  });

  it('buildContextPack generates compact context with candidate entities and tools', () => {
    const pack = buildContextPack({
      text: 'Sharma ji ka order',
      currentScreen: 'promises',
    });

    expect(pack.text).toBe('Sharma ji ka order');
    expect(pack.now?.timezone).toBe('Asia/Kolkata');
    expect(pack.visible_rows?.length).toBeGreaterThan(0);
    expect(pack.available_tools?.length).toBeGreaterThan(0);
    expect(pack.candidate_entities).toBeDefined();
  });

  it('executePlan creates proposal for write tools without direct DB commit', () => {
    const plan: Plan = {
      language: 'hi',
      steps: [
        {
          tool: 'order_create',
          args: { customer_name: 'Aditya Ji', total: 4000, advance: 1000 },
          confidence: 1,
        },
      ],
      needs_clarification: null,
      reply_hint: 'Order banaya',
    };

    const report = executePlan(plan, 'Aditya Ji, 4000 ka, 1000 advance');
    expect(report.proposals_created).toBe(1);
    expect(report.results[0].action_type).toBe('write');
    expect(report.results[0].proposal).toBeDefined();
    expect(report.results[0].spoken_reply).toContain('Aditya Ji');
  });

  it('detects number mismatch and prioritizes deterministic code numbers', () => {
    const plan: Plan = {
      language: 'hi',
      steps: [
        {
          tool: 'order_create',
          args: { customer_name: 'Test Customer', total: 9999, advance: 0 }, // Model hallucination
          confidence: 0.9,
        },
      ],
      needs_clarification: null,
      reply_hint: 'Order banaya',
    };

    const rawUtterance = 'Test Customer, teen hazaar ka order'; // deterministic: 3000
    const report = executePlan(plan, rawUtterance);

    expect(report.results[0].number_mismatch).toBeDefined();
    expect(report.results[0].number_mismatch?.code_numbers).toContain(3000);
    expect(report.results[0].proposal.payload.total_amount).toBe(3000);
  });

  it('executes read tools with real SQLite data', () => {
    const plan: Plan = {
      language: 'hi',
      steps: [
        {
          tool: 'read_business_query',
          args: { query_type: 'total_receivable' },
          confidence: 1,
        },
      ],
      needs_clarification: null,
      reply_hint: 'Kul baaki',
    };

    const report = executePlan(plan, 'kitna paisa aana baaki hai');
    expect(report.results[0].action_type).toBe('read');
    expect(report.results[0].executed_immediately).toBe(true);
    expect(report.results[0].spoken_reply).toContain('rupaye');
  });

  it('handles clarification questions without executing any step', () => {
    const plan: Plan = {
      language: 'hi',
      steps: [
        {
          tool: 'nav_row',
          args: { target: 'first' },
          confidence: 0.5,
        },
      ],
      needs_clarification: {
        question: 'Kaun se Sharma ji?',
        options: ['Sharma Ji Textiles', 'Sharma Ji Hardware'],
      },
      reply_hint: '',
    };

    const report = executePlan(plan, 'Sharma ji');
    expect(report.has_clarification).toBe(true);
    expect(report.clarification?.question).toBe('Kaun se Sharma ji?');
    expect(report.results.length).toBe(0);
  });
});
