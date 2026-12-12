// shared/errands.ts — Kiski Jeb? Domain Types, Arithmetic & Validation
// Deterministic integer paise calculations and state machine

export type ErrandState =
  | 'open'
  | 'report_draft'
  | 'reviewing'
  | 'reconciled'
  | 'left_open'
  | 'cancelled';

export type ErrandEntryKind =
  | 'float_issued'
  | 'shop_expense'
  | 'personal_expense'
  | 'change_returned'
  | 'reimbursement_reported';

export type FundingSource = 'shop' | 'helper' | 'unknown';

export interface Errand {
  id: number;
  owner_id: number;
  optional_job_id?: number | null;
  helper_label: string;
  currency: string;
  state: ErrandState;
  version: number;
  opened_at: string;
  closed_at?: string | null;
}

export interface ErrandEntry {
  id?: number;
  errand_id: number;
  operation_id: string;
  line_index: number;
  kind: ErrandEntryKind;
  amount_paise: number;
  description: string;
  funding_source: FundingSource;
  supersedes_id?: number | null;
  created_at: string;
}

export interface ErrandCalculation {
  float_paise: number;
  shop_expenses_paise: number;
  change_returned_paise: number;
  unexplained_paise: number; // float_issued - shop_expenses - change_returned
  helper_expenses_paise: number;
  reimbursements_paise: number;
  personal_outstanding_paise: number; // helper_expenses - reimbursements
  has_unknown_source: boolean;
  has_negative_unexplained: boolean; // true if unexplained < 0 (requires clarification)
  effective_entries_count: number;
  total_entries_count: number;
}

/**
 * Validates a single entry server-side.
 */
export function validateErrandEntry(entry: Partial<ErrandEntry>): string | null {
  if (!entry.operation_id || typeof entry.operation_id !== 'string') {
    return 'operation_id is required';
  }
  if (entry.line_index == null || !Number.isInteger(entry.line_index) || entry.line_index < 0) {
    return 'line_index must be a non-negative integer';
  }
  if (entry.amount_paise == null || !Number.isInteger(entry.amount_paise) || entry.amount_paise <= 0) {
    return 'amount_paise must be a positive integer in paise (> 0)';
  }
  if (!entry.kind || !['float_issued', 'shop_expense', 'personal_expense', 'change_returned', 'reimbursement_reported'].includes(entry.kind)) {
    return `Invalid kind: ${entry.kind}`;
  }
  if (!entry.funding_source || !['shop', 'helper', 'unknown'].includes(entry.funding_source)) {
    return `Invalid funding_source: ${entry.funding_source}`;
  }
  if (!entry.description || typeof entry.description !== 'string') {
    return 'description is required';
  }
  return null;
}

/**
 * Deterministic integer paise calculation of effective errand entries.
 * Superseded entries are filtered out before computing totals.
 */
export function calculateErrandTotals(entries: ErrandEntry[]): ErrandCalculation {
  // Collect all superseded entry IDs
  const supersededIds = new Set<number>();
  for (const entry of entries) {
    if (entry.supersedes_id != null) {
      supersededIds.add(entry.supersedes_id);
    }
  }

  // Filter to effective entries only
  const effective = entries.filter((e) => e.id == null || !supersededIds.has(e.id));

  let float_paise = 0;
  let shop_expenses_paise = 0;
  let change_returned_paise = 0;
  let helper_expenses_paise = 0;
  let reimbursements_paise = 0;
  let has_unknown_source = false;

  for (const e of effective) {
    const validationError = validateErrandEntry(e);
    if (validationError) {
      throw new Error(`Validation failed for errand entry: ${validationError}`);
    }

    if (e.funding_source === 'unknown') {
      has_unknown_source = true;
    }

    switch (e.kind) {
      case 'float_issued':
        float_paise += e.amount_paise;
        break;
      case 'shop_expense':
        shop_expenses_paise += e.amount_paise;
        break;
      case 'personal_expense':
        helper_expenses_paise += e.amount_paise;
        break;
      case 'change_returned':
        change_returned_paise += e.amount_paise;
        break;
      case 'reimbursement_reported':
        reimbursements_paise += e.amount_paise;
        break;
    }
  }

  const unexplained_paise = float_paise - shop_expenses_paise - change_returned_paise;
  const personal_outstanding_paise = helper_expenses_paise - reimbursements_paise;
  const has_negative_unexplained = unexplained_paise < 0;

  return {
    float_paise,
    shop_expenses_paise,
    change_returned_paise,
    unexplained_paise,
    helper_expenses_paise,
    reimbursements_paise,
    personal_outstanding_paise,
    has_unknown_source,
    has_negative_unexplained,
    effective_entries_count: effective.length,
    total_entries_count: entries.length,
  };
}

/**
 * Evaluates whether state transition is permitted.
 */
export function canTransitionErrand(
  currentState: ErrandState,
  targetState: ErrandState,
  calculation?: ErrandCalculation
): { allowed: boolean; reason?: string } {
  if (currentState === 'reconciled' || currentState === 'cancelled') {
    return { allowed: false, reason: `Errand is already ${currentState} and cannot be modified.` };
  }

  if (targetState === 'cancelled') {
    return { allowed: true };
  }

  if (targetState === 'reconciled') {
    if (calculation) {
      if (calculation.has_unknown_source) {
        return { allowed: false, reason: 'Cannot reconcile: one or more expenses have an unknown funding source.' };
      }
      if (calculation.has_negative_unexplained) {
        return { allowed: false, reason: 'Cannot reconcile: negative unexplained cash requires clarification.' };
      }
      if (calculation.unexplained_paise !== 0) {
        return { allowed: false, reason: 'Unexplained cash is not zero. Confirm to leave open or resolve.' };
      }
    }
    return { allowed: true };
  }

  if (targetState === 'left_open') {
    if (calculation && calculation.has_unknown_source) {
      return { allowed: false, reason: 'Cannot leave open with an unknown funding source.' };
    }
    return { allowed: true };
  }

  if (targetState === 'reviewing' || targetState === 'report_draft' || targetState === 'open') {
    return { allowed: true };
  }

  return { allowed: true };
}

/**
 * Wording formatting helper adhering strictly to spec:
 * Uses "unexplained" and "personally covered".
 * Never uses "missing", "stolen", "owed by", "proof", "guaranteed", or "will".
 */
export function formatErrandSummary(
  calc: ErrandCalculation,
  helperLabel: string,
  currency: string = '₹'
): {
  shopSummary: string;
  personalSummary: string;
  isReconciled: boolean;
} {
  const unexplainedRs = (calc.unexplained_paise / 100).toFixed(calc.unexplained_paise % 100 === 0 ? 0 : 2);
  const personalRs = (calc.personal_outstanding_paise / 100).toFixed(calc.personal_outstanding_paise % 100 === 0 ? 0 : 2);
  const floatRs = (calc.float_paise / 100).toFixed(calc.float_paise % 100 === 0 ? 0 : 2);
  const spentRs = (calc.shop_expenses_paise / 100).toFixed(calc.shop_expenses_paise % 100 === 0 ? 0 : 2);
  const returnedRs = (calc.change_returned_paise / 100).toFixed(calc.change_returned_paise % 100 === 0 ? 0 : 2);

  const shopSummary = `Float ${currency}${floatRs} - Shop spent ${currency}${spentRs} - Returned ${currency}${returnedRs} = ${currency}${unexplainedRs} unexplained`;
  const personalSummary = `Personally covered by ${helperLabel}: ${currency}${personalRs}`;

  return {
    shopSummary,
    personalSummary,
    isReconciled: calc.unexplained_paise === 0 && calc.personal_outstanding_paise === 0 && !calc.has_unknown_source,
  };
}
