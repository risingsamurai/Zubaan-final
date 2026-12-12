import { describe, it, expect } from 'vitest';
import {
  calculateErrandTotals,
  canTransitionErrand,
  formatErrandSummary,
  validateErrandEntry,
  type ErrandEntry,
} from './errands.js';

describe('Kiski Jeb? Shared Domain & Arithmetic Unit Tests', () => {
  it('1. Calculates Test 1 acceptance criteria: Float 500, Shop 380+40, Return 50, Tape 30 personal -> 30 unexplained, 30 personal', () => {
    const entries: ErrandEntry[] = [
      {
        id: 1,
        errand_id: 101,
        operation_id: 'op_open',
        line_index: 0,
        kind: 'float_issued',
        amount_paise: 50000, // ₹500
        description: 'Bazaar float issued',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
      {
        id: 2,
        errand_id: 101,
        operation_id: 'op_report_1',
        line_index: 0,
        kind: 'shop_expense',
        amount_paise: 38000, // ₹380
        description: 'Paper',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
      {
        id: 3,
        errand_id: 101,
        operation_id: 'op_report_1',
        line_index: 1,
        kind: 'shop_expense',
        amount_paise: 4000, // ₹40
        description: 'Auto',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
      {
        id: 4,
        errand_id: 101,
        operation_id: 'op_report_1',
        line_index: 2,
        kind: 'change_returned',
        amount_paise: 5000, // ₹50
        description: 'Change returned',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
      {
        id: 5,
        errand_id: 101,
        operation_id: 'op_report_1',
        line_index: 3,
        kind: 'personal_expense',
        amount_paise: 3000, // ₹30
        description: 'Tape',
        funding_source: 'helper',
        created_at: new Date().toISOString(),
      },
    ];

    const calc = calculateErrandTotals(entries);

    // Unexplained shop cash = 500 - (380 + 40) - 50 = 30
    expect(calc.float_paise).toBe(50000);
    expect(calc.shop_expenses_paise).toBe(42000);
    expect(calc.change_returned_paise).toBe(5000);
    expect(calc.unexplained_paise).toBe(3000);

    // Personally covered, still outstanding = 30
    expect(calc.helper_expenses_paise).toBe(3000);
    expect(calc.reimbursements_paise).toBe(0);
    expect(calc.personal_outstanding_paise).toBe(3000);
    expect(calc.has_unknown_source).toBe(false);
    expect(calc.has_negative_unexplained).toBe(false);
    expect(calc.effective_entries_count).toBe(5);

    // Formatted summary
    const summary = formatErrandSummary(calc, 'Rani');
    expect(summary.shopSummary).toBe('Float ₹500 - Shop spent ₹420 - Returned ₹50 = ₹30 unexplained');
    expect(summary.personalSummary).toBe('Personally covered by Rani: ₹30');
    expect(summary.isReconciled).toBe(false);
  });

  it('2. Calculates Test 2 acceptance criteria: Change tape source to shop funds via supersedes_id -> 0 unexplained, 0 personal', () => {
    const entries: ErrandEntry[] = [
      {
        id: 1,
        errand_id: 101,
        operation_id: 'op_open',
        line_index: 0,
        kind: 'float_issued',
        amount_paise: 50000,
        description: 'Bazaar float issued',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
      {
        id: 2,
        errand_id: 101,
        operation_id: 'op_report_1',
        line_index: 0,
        kind: 'shop_expense',
        amount_paise: 38000,
        description: 'Paper',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
      {
        id: 3,
        errand_id: 101,
        operation_id: 'op_report_1',
        line_index: 1,
        kind: 'shop_expense',
        amount_paise: 4000,
        description: 'Auto',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
      {
        id: 4,
        errand_id: 101,
        operation_id: 'op_report_1',
        line_index: 2,
        kind: 'change_returned',
        amount_paise: 5000,
        description: 'Change returned',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
      {
        id: 5,
        errand_id: 101,
        operation_id: 'op_report_1',
        line_index: 3,
        kind: 'personal_expense',
        amount_paise: 3000,
        description: 'Tape',
        funding_source: 'helper',
        created_at: new Date().toISOString(),
      },
      // Correction entry: supersedes id: 5, changes source to 'shop'
      {
        id: 6,
        errand_id: 101,
        operation_id: 'op_correct_tape',
        line_index: 0,
        kind: 'shop_expense',
        amount_paise: 3000,
        description: 'Tape',
        funding_source: 'shop',
        supersedes_id: 5,
        created_at: new Date().toISOString(),
      },
    ];

    const calc = calculateErrandTotals(entries);

    // Now shop expenses = 380 + 40 + 30 = 450
    expect(calc.shop_expenses_paise).toBe(45000);
    // Unexplained = 500 - 450 - 50 = 0
    expect(calc.unexplained_paise).toBe(0);
    // Helper expenses = 0 (since id: 5 was superseded)
    expect(calc.helper_expenses_paise).toBe(0);
    expect(calc.personal_outstanding_paise).toBe(0);
    expect(calc.effective_entries_count).toBe(5);
    expect(calc.total_entries_count).toBe(6);

    const summary = formatErrandSummary(calc, 'Rani');
    expect(summary.shopSummary).toBe('Float ₹500 - Shop spent ₹450 - Returned ₹50 = ₹0 unexplained');
    expect(summary.personalSummary).toBe('Personally covered by Rani: ₹0');
    expect(summary.isReconciled).toBe(true);

    const transition = canTransitionErrand('reviewing', 'reconciled', calc);
    expect(transition.allowed).toBe(true);
  });

  it('3. Detects unknown funding source and blocks reconciliation', () => {
    const entries: ErrandEntry[] = [
      {
        id: 1,
        errand_id: 102,
        operation_id: 'op1',
        line_index: 0,
        kind: 'float_issued',
        amount_paise: 20000,
        description: 'Float',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
      {
        id: 2,
        errand_id: 102,
        operation_id: 'op2',
        line_index: 0,
        kind: 'shop_expense',
        amount_paise: 15000,
        description: 'Hardware',
        funding_source: 'unknown',
        created_at: new Date().toISOString(),
      },
    ];

    const calc = calculateErrandTotals(entries);
    expect(calc.has_unknown_source).toBe(true);

    const transition = canTransitionErrand('reviewing', 'reconciled', calc);
    expect(transition.allowed).toBe(false);
    expect(transition.reason).toContain('unknown funding source');
  });

  it('4. Detects negative unexplained amount (more returned/spent than issued)', () => {
    const entries: ErrandEntry[] = [
      {
        id: 1,
        errand_id: 103,
        operation_id: 'op1',
        line_index: 0,
        kind: 'float_issued',
        amount_paise: 20000, // ₹200
        description: 'Float',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
      {
        id: 2,
        errand_id: 103,
        operation_id: 'op2',
        line_index: 0,
        kind: 'shop_expense',
        amount_paise: 15000, // ₹150
        description: 'Items',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
      {
        id: 3,
        errand_id: 103,
        operation_id: 'op2',
        line_index: 1,
        kind: 'change_returned',
        amount_paise: 10000, // ₹100 (150 + 100 = 250 > 200)
        description: 'Change',
        funding_source: 'shop',
        created_at: new Date().toISOString(),
      },
    ];

    const calc = calculateErrandTotals(entries);
    expect(calc.unexplained_paise).toBe(-5000); // -₹50
    expect(calc.has_negative_unexplained).toBe(true);

    const transition = canTransitionErrand('reviewing', 'reconciled', calc);
    expect(transition.allowed).toBe(false);
    expect(transition.reason).toContain('negative unexplained cash');
  });

  it('5. Allows "leave_open" transition when unexplained cash remains', () => {
    const calc = {
      float_paise: 50000,
      shop_expenses_paise: 42000,
      change_returned_paise: 5000,
      unexplained_paise: 3000,
      helper_expenses_paise: 3000,
      reimbursements_paise: 0,
      personal_outstanding_paise: 3000,
      has_unknown_source: false,
      has_negative_unexplained: false,
      effective_entries_count: 5,
      total_entries_count: 5,
    };

    const leaveOpenTransition = canTransitionErrand('reviewing', 'left_open', calc);
    expect(leaveOpenTransition.allowed).toBe(true);
  });

  it('6. Strict validation: rejects non-positive paise and invalid values', () => {
    expect(validateErrandEntry({ amount_paise: 0, operation_id: 'o', line_index: 0, kind: 'shop_expense', funding_source: 'shop', description: 'x' }))
      .toContain('amount_paise must be a positive integer in paise');

    expect(validateErrandEntry({ amount_paise: -100, operation_id: 'o', line_index: 0, kind: 'shop_expense', funding_source: 'shop', description: 'x' }))
      .toContain('amount_paise must be a positive integer in paise');

    expect(validateErrandEntry({ amount_paise: 50.5 as any, operation_id: 'o', line_index: 0, kind: 'shop_expense', funding_source: 'shop', description: 'x' }))
      .toContain('amount_paise must be a positive integer in paise');
  });

  it('7. Wording compliance: Never uses forbidden terms (missing, stolen, owed by, proof, guaranteed, will)', () => {
    const calc = {
      float_paise: 50000,
      shop_expenses_paise: 42000,
      change_returned_paise: 5000,
      unexplained_paise: 3000,
      helper_expenses_paise: 3000,
      reimbursements_paise: 0,
      personal_outstanding_paise: 3000,
      has_unknown_source: false,
      has_negative_unexplained: false,
      effective_entries_count: 5,
      total_entries_count: 5,
    };

    const summary = formatErrandSummary(calc, 'Rani');
    const combined = `${summary.shopSummary} ${summary.personalSummary}`.toLowerCase();

    const bannedWords = ['missing', 'stolen', 'owed by', 'proof', 'guaranteed', 'will'];
    for (const banned of bannedWords) {
      expect(combined).not.toContain(banned);
    }

    expect(combined).toContain('unexplained');
    expect(combined).toContain('personally covered');
  });
});
