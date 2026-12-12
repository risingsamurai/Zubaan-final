// shared/plan.test.ts — Unit tests for tools, plan schema, validation & local fast path

import { describe, it, expect } from 'vitest';
import {
  toolRegistry,
  CORE_TOOLS,
  validatePlan,
  PlanSchema,
  checkFastPath,
} from './index.js';

describe('Tool Registry & Generation', () => {
  it('initializes with all core tools', () => {
    const all = toolRegistry.getAll();
    expect(all.length).toBeGreaterThanOrEqual(CORE_TOOLS.length);

    // Verify key categories exist
    expect(toolRegistry.get('nav_open')).toBeDefined();
    expect(toolRegistry.get('order_create')).toBeDefined();
    expect(toolRegistry.get('read_balance_summary')).toBeDefined();
    expect(toolRegistry.get('ui_scroll')).toBeDefined();
    expect(toolRegistry.get('session_stop')).toBeDefined();
  });

  it('filters relevant tools for context packing', () => {
    const filtered = toolRegistry.getFiltered('promise-ledger', ['order', 'banao']);
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.some((t) => t.name === 'order_create')).toBe(true);
    expect(filtered.some((t) => t.name === 'nav_open')).toBe(true);
  });
});

describe('Plan Schema & Validator', () => {
  it('accepts a valid single-step plan', () => {
    const raw = {
      language: 'hi',
      steps: [
        {
          tool: 'nav_open',
          args: { target: 'promise-ledger' },
          confidence: 0.95,
        },
      ],
      needs_clarification: null,
      reply_hint: 'Promise Ledger khol raha hoon',
    };

    const res = validatePlan(raw);
    expect(res.valid).toBe(true);
    expect(res.plan?.steps.length).toBe(1);
    expect(res.plan?.steps[0].tool).toBe('nav_open');
  });

  it('accepts a multi-step plan mixing navigation and proposal', () => {
    const raw = {
      language: 'hi',
      steps: [
        { tool: 'nav_open', args: { target: 'chainmind' }, confidence: 0.9 },
        { tool: 'dependency_report_delay', args: { name: 'brake pad' }, confidence: 0.85 },
      ],
      needs_clarification: null,
      reply_hint: 'ChainMind khola aur brake pad delay report kiya',
    };

    const res = validatePlan(raw);
    expect(res.valid).toBe(true);
    expect(res.plan?.steps.length).toBe(2);
  });

  it('rejects plans with unknown tool names', () => {
    const raw = {
      language: 'hi',
      steps: [{ tool: 'magic_wand_tool', args: {} }],
      needs_clarification: null,
      reply_hint: 'Done',
    };

    const res = validatePlan(raw);
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Unknown tool "magic_wand_tool"');
  });

  it('rejects plans exceeding maximum 4 steps', () => {
    const raw = {
      language: 'hi',
      steps: [
        { tool: 'nav_open', args: { target: 'home' } },
        { tool: 'nav_open', args: { target: 'promise-ledger' } },
        { tool: 'ui_scroll', args: { direction: 'down' } },
        { tool: 'ui_scroll', args: { direction: 'up' } },
        { tool: 'nav_back', args: {} },
      ],
      needs_clarification: null,
      reply_hint: 'Too many steps',
    };

    const res = validatePlan(raw);
    expect(res.valid).toBe(false);
    expect(res.error).toContain('exceeds maximum allowed steps of 4');
  });

  it('SECURITY: strictly rejects any attempt by the LLM to confirm or reject proposals', () => {
    const forbiddenAttempts = [
      { tool: 'confirm', args: {} },
      { tool: 'confirm_proposal', args: { id: 1 } },
      { tool: 'proposal_confirm', args: {} },
      { tool: 'reject', args: {} },
      { tool: 'haan', args: {} },
    ];

    for (const step of forbiddenAttempts) {
      const raw = {
        language: 'hi',
        steps: [step],
        needs_clarification: null,
        reply_hint: 'Confirmed',
      };
      const res = validatePlan(raw);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('Security violation');
    }
  });

  it('accepts clarification questions when entities are ambiguous', () => {
    const raw = {
      language: 'hi',
      steps: [],
      needs_clarification: {
        question: 'Kaunse Sharma ji? Tailor ya Kirana?',
        options: ['Sharma ji (Tailor)', 'Sharma ji (Kirana)'],
      },
      reply_hint: 'Kaunse Sharma ji?',
    };

    const res = validatePlan(raw);
    expect(res.valid).toBe(true);
    expect(res.plan?.needs_clarification?.options.length).toBe(2);
  });
});

describe('Local Control Fast Path (Zero Network, Zero LLM)', () => {
  it('handles confirm words when proposal is pending', () => {
    const pending = { id: 1, kind: 'order.new' };
    expect(checkFastPath('haan', pending).handled).toBe(true);
    expect(checkFastPath('haan', pending).type).toBe('confirm');
    expect(checkFastPath('theek hai', pending).handled).toBe(true);
    expect(checkFastPath('sahi hai', pending).handled).toBe(true);
    expect(checkFastPath('हाँ', pending).handled).toBe(true);
  });

  it('handles confirm and send words', () => {
    const pending = { id: 1, kind: 'order.new' };
    expect(checkFastPath('haan bhejo', pending).handled).toBe(true);
    expect(checkFastPath('haan bhejo', pending).type).toBe('confirm_and_send');
    expect(checkFastPath('confirm aur bhejo', pending).handled).toBe(true);
  });

  it('handles reject words when proposal is pending', () => {
    const pending = { id: 1, kind: 'order.new' };
    expect(checkFastPath('nahi', pending).handled).toBe(true);
    expect(checkFastPath('nahi', pending).type).toBe('reject');
    expect(checkFastPath('radd karo', pending).handled).toBe(true);
    expect(checkFastPath('mat karo', pending).handled).toBe(true);
  });

  it('handles session stop, pause, and undo anywhere', () => {
    expect(checkFastPath('band karo').handled).toBe(true);
    expect(checkFastPath('band karo').type).toBe('stop');
    expect(checkFastPath('ruko').type).toBe('stop');
    expect(checkFastPath('undo').type).toBe('undo');
    expect(checkFastPath('wapas karo').type).toBe('undo');
  });

  it('handles scroll commands instantly', () => {
    const down = checkFastPath('neeche scroll karo');
    expect(down.handled).toBe(true);
    expect(down.type).toBe('scroll');
    expect(down.scrollDirection).toBe('down');

    const up = checkFastPath('upar');
    expect(up.handled).toBe(true);
    expect(up.scrollDirection).toBe('up');

    const top = checkFastPath('top par jao');
    expect(top.handled).toBe(true);
    expect(top.scrollDirection).toBe('top');
  });

  it('returns handled: false for normal speech requiring planning', () => {
    expect(checkFastPath('Amit ji 3000 ka 1000 advance').handled).toBe(false);
    expect(checkFastPath('Promise Ledger kholo').handled).toBe(false);
    expect(checkFastPath('aaj ka hisaab dikhao').handled).toBe(false);
  });
});
