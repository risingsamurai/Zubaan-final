import { describe, it, expect } from 'vitest';
import { parseProposalCorrection, applyProposalCorrection } from './proposalCorrection';

const order = { customer_name: 'Ravi', total_amount: 500, advance_paid: 100, balance: 400 };
const payment = { customer_name: 'Ravi', amount: 500 };

describe('spoken correction of a pending write', () => {
  it('"500 nahi 600" changes the field that was 500', () => {
    expect(parseProposalCorrection('500 nahi 600', order)).toEqual({ field: 'total_amount', value: 600, old: 500 });
    expect(parseProposalCorrection('haan par 500 nahi 600', order)?.value).toBe(600);
    expect(parseProposalCorrection('not 500, 600', payment)).toEqual({ field: 'amount', value: 600, old: 500 });
    expect(parseProposalCorrection('100 नहीं 200', order)).toEqual({ field: 'advance_paid', value: 200, old: 100 });
  });
  it('field words', () => {
    expect(parseProposalCorrection('advance 300', order)).toEqual({ field: 'advance_paid', value: 300 });
    expect(parseProposalCorrection('total 800 karo', order)).toEqual({ field: 'total_amount', value: 800 });
  });
  it('a bare number only when the write has one amount', () => {
    expect(parseProposalCorrection('600 karo', payment)).toEqual({ field: 'amount', value: 600 });
    expect(parseProposalCorrection('600 karo', order)).toBeNull();
    expect(parseProposalCorrection('theek hai', order)).toBeNull();
  });
  it('balance recomputed by code', () => {
    expect(applyProposalCorrection(order, { field: 'total_amount', value: 600 })).toMatchObject({ total_amount: 600, balance: 500 });
  });
});
