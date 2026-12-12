// shared/types.test.ts
import { describe, it, expect } from 'vitest';
import {
  CONFIRM_YES_WORDS, CONFIRM_NO_WORDS, COMMAND_WORDS,
  LANGUAGES, SESSION_STATES, COMMITMENT_STATUSES, EVENT_TYPES,
  CommitmentSchema, PaymentSchema,
} from './types';

describe('constants', () => {
  it('CONFIRM_YES_WORDS contains expected words', () => {
    expect(CONFIRM_YES_WORDS.has('haan')).toBe(true);
    expect(CONFIRM_YES_WORDS.has('हाँ')).toBe(true);
    expect(CONFIRM_YES_WORDS.has('yes')).toBe(true);
    expect(CONFIRM_YES_WORDS.has('theek hai')).toBe(true);
  });

  it('CONFIRM_NO_WORDS contains expected words', () => {
    expect(CONFIRM_NO_WORDS.has('nahi')).toBe(true);
    expect(CONFIRM_NO_WORDS.has('नहीं')).toBe(true);
    expect(CONFIRM_NO_WORDS.has('no')).toBe(true);
  });

  it('COMMAND_WORDS are single-word commands', () => {
    expect(COMMAND_WORDS.has('haan')).toBe(true);
    expect(COMMAND_WORDS.has('stop')).toBe(true);
    expect(COMMAND_WORDS.has('ruko')).toBe(true);
  });

  it('LANGUAGES has 4 entries', () => {
    expect(LANGUAGES).toHaveLength(4);
  });

  it('SESSION_STATES has 4 states', () => {
    expect(SESSION_STATES).toHaveLength(4);
  });
});

describe('Zod schemas', () => {
  it('CommitmentSchema validates valid data', () => {
    const result = CommitmentSchema.safeParse({
      customer_name: 'Sharma ji',
      total_amount: 2000,
      advance_paid: 1000,
      balance: 1000,
    });
    expect(result.success).toBe(true);
  });

  it('CommitmentSchema rejects empty customer_name', () => {
    const result = CommitmentSchema.safeParse({
      customer_name: '',
      total_amount: 2000,
      advance_paid: 1000,
      balance: 1000,
    });
    expect(result.success).toBe(false);
  });

  it('CommitmentSchema rejects negative amounts', () => {
    const result = CommitmentSchema.safeParse({
      customer_name: 'Sharma ji',
      total_amount: -100,
      advance_paid: 0,
      balance: 0,
    });
    expect(result.success).toBe(false);
  });

  it('PaymentSchema validates valid data', () => {
    const result = PaymentSchema.safeParse({
      customer_name: 'Sharma ji',
      amount: 500,
    });
    expect(result.success).toBe(true);
  });

  it('PaymentSchema rejects zero amount', () => {
    const result = PaymentSchema.safeParse({
      customer_name: 'Sharma ji',
      amount: 0,
    });
    expect(result.success).toBe(false);
  });
});
