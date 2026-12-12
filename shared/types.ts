// shared/types.ts — Core data types for Zubaan
import { z } from 'zod';

// ── Language ──
export const LANGUAGES = ['hi-IN', 'kn-IN', 'mr-IN', 'en-IN'] as const;
export type Language = (typeof LANGUAGES)[number];

// ── Voice session states ──
export const SESSION_STATES = ['IDLE', 'LISTENING', 'THINKING', 'SPEAKING'] as const;
export type SessionState = (typeof SESSION_STATES)[number];

// ── Commitment status ladder ──
export const COMMITMENT_STATUSES = [
  'draft',
  'private_note',
  'shared',
  'acknowledged',
  'disputed',
  'not_delivered',
] as const;
export type CommitmentStatus = (typeof COMMITMENT_STATUSES)[number];

// ── Event types ──
export const EVENT_TYPES = [
  'created', 'payment', 'amended', 'acknowledged', 'disputed',
  'counter_version', 'resolved', 'reminder', 'sent', 'cancelled',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

// ── Actor ──
export const ACTORS = ['owner', 'customer', 'system'] as const;
export type Actor = (typeof ACTORS)[number];

// ── Proposal status ──
export const PROPOSAL_STATUSES = ['pending', 'confirmed', 'rejected', 'expired'] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

// ── Dependency ──
export const DEP_KINDS = ['part', 'material', 'task', 'supplier'] as const;
export type DepKind = (typeof DEP_KINDS)[number];
export const DEP_STATUSES = ['needed', 'ordered', 'arrived', 'delayed'] as const;
export type DepStatus = (typeof DEP_STATUSES)[number];

// ── Spec ──
export const SPEC_STATUSES = ['draft', 'shared', 'agreed', 'change_requested'] as const;
export type SpecStatus = (typeof SPEC_STATUSES)[number];

// ── Dispute ──
export const DISPUTE_STATUSES = ['open', 'proposed', 'resolved'] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

// ── Job card ──
export const JOB_STATUSES = [
  'received', 'in_progress', 'waiting_parts', 'ready', 'delivered',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

// ── Stock ──
export const STOCK_STATUSES = ['ok', 'low', 'out'] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

// ── Reminder ──
export const REMINDER_STATUSES = ['pending', 'due', 'sent', 'done'] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

// ── Router output ──
export interface RouterResult {
  intent: string;
  module: string | null;
  entities: Record<string, unknown>;
  missing: string[];
  needsConfirmation: boolean;
  confidence: number;
  raw: string;
  normalized: string;
  clauses?: RouterResult[];
}

// ── Zod schemas for validation ──
export const CommitmentSchema = z.object({
  customer_name: z.string().min(1),
  item: z.string().optional(),
  quantity: z.number().positive().optional(),
  specification: z.string().optional(),
  total_amount: z.number().nonnegative(),
  advance_paid: z.number().nonnegative(),
  balance: z.number().nonnegative(),
  delivery_date: z.string().optional(),
  payment_due_date: z.string().optional(),
});

export const PaymentSchema = z.object({
  customer_name: z.string().min(1),
  amount: z.number().positive(),
});

export const DateChangeSchema = z.object({
  customer_name: z.string().min(1),
  delivery_date: z.string().optional(),
  payment_due_date: z.string().optional(),
});

// ── Confirmation command words ──
export const CONFIRM_YES_WORDS = new Set([
  'haan', 'haan ji', 'हाँ', 'हां', 'sahi hai', 'सही है',
  'theek hai', 'ठीक है', 'yes', 'ok', 'confirm',
]);

export const CONFIRM_NO_WORDS = new Set([
  'nahi', 'नहीं', 'galat hai', 'गलत', 'cancel', 'no',
]);

// Short command words that bypass the 2-word minimum
export const COMMAND_WORDS = new Set([
  'haan', 'nahi', 'ruko', 'stop', 'ok', 'yes', 'no',
  'theek', 'band', 'help', 'back', 'home',
  'हाँ', 'हां', 'नहीं', 'रुको', 'ठीक',
]);
