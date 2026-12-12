import { describe, it, expect } from 'vitest';
import { checkBill, billSummary, summaryLine, spokenSummary, supplierMessage, confirmBillField, normalizeBill, billExpectedTotal, billMoney, sameThing, quantityInName, type BillExtract, type BillContext } from './billCheck.js';

const f = <T,>(value: T | null, status: 'clear' | 'check' = 'clear') => ({ value, status });
function bill(over: Partial<BillExtract> = {}): BillExtract {
  return {
    supplier: f('Sharma Textiles'), bill_number: f('ST-104'), date: f('2026-12-10'),
    lines: [
      { description: 'Silk fabric', quantity: 50, unit: 'm', rate: 120, amount: 6000, status: 'clear' },
      { description: 'Buttons', quantity: 200, unit: 'pcs', rate: 2, amount: 400, status: 'clear' },
    ],
    tax: f(320), discount: f(0), total: f(6720), due_date: f(null), delivery_date: f(null), payment_terms: f(null), terms: [],
    ...over,
  };
}
const empty: BillContext = { pastPrices: [], savedBills: [], deps: [] };

describe('bill check (all by code)', () => {
  it('a correct bill has no findings', () => {
    expect(billExpectedTotal(bill())).toBe(6720);
    expect(checkBill(bill(), empty)).toEqual([]);
    expect(summaryLine('en', [])).toMatch(/Nothing to check/);
  });
  it('line math error: shows the ₹ difference', () => {
    const b = bill();
    b.lines[0].amount = 6240; b.total.value = 6960;
    const out = checkBill(b, empty);
    const lm = out.find((x) => x.kind === 'line_math')!;
    expect(lm.impact).toBe(240);
    expect(lm.vars.want).toBe('₹6,000');
    expect(out.some((x) => x.kind === 'total_math')).toBe(false); // the total matches the (wrong) lines
    expect(summaryLine('en', out)).toBe('1 thing to check · ₹240 more than expected');
  });
  it('total mismatch', () => {
    const out = checkBill(bill({ total: f(6820) }), empty);
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe('total_math');
    expect(out[0].impact).toBe(100);
  });
  it('paise do not create false differences', () => {
    const b = bill({ lines: [{ description: 'Thread', quantity: 3, unit: 'pcs', rate: 0.1, amount: 0.3, status: 'clear' }], tax: f(0.2), total: f(0.5) });
    expect(checkBill(b, empty)).toEqual([]);
  });
  it('quantity differs from what was ordered (ChainMind part)', () => {
    const b = bill();
    b.lines[0].quantity = 52; b.lines[0].amount = 6240; b.total.value = 6960;
    const ctx: BillContext = { ...empty, deps: [{ id: 7, name: 'Silk 50 m', supplier: 'Sharma Textiles', expected_date: null, orders: [] }] };
    const q = checkBill(b, ctx).find((x) => x.kind === 'quantity')!;
    expect(q.vars.billed).toBe(52); expect(q.vars.ordered).toBe(50); expect(q.impact).toBe(240);
  });
  it('price rise against the last saved bill', () => {
    const ctx: BillContext = { ...empty, pastPrices: [{ supplier: 'Sharma Textiles', item: 'silk fabric', unit: 'm', rate: 115, bill_date: '2026-11-01' }, { supplier: 'Sharma Textiles', item: 'silk fabric', unit: 'm', rate: 110, bill_date: '2026-10-01' }] };
    const pr = checkBill(bill(), ctx).find((x) => x.kind === 'price_rise')!;
    expect(pr.vars.old).toBe('₹115'); expect(pr.impact).toBe(250);
    expect(billSummary([pr]).extra).toBe(250);
  });
  it('a lower or equal price is not flagged; another supplier is ignored', () => {
    const ctx: BillContext = { ...empty, pastPrices: [{ supplier: 'Gupta Cloth', item: 'silk fabric', unit: 'm', rate: 100, bill_date: '2026-11-01' }, { supplier: 'Sharma Textiles', item: 'buttons', unit: 'pcs', rate: 2, bill_date: '2026-11-01' }] };
    expect(checkBill(bill(), ctx)).toEqual([]);
  });
  it('late delivery puts a linked order at risk', () => {
    const ctx: BillContext = { ...empty, deps: [{ id: 3, name: 'Silk fabric', supplier: null, expected_date: '2026-12-12', orders: [{ commitment_id: 9, customer_name: 'Meena', delivery_date: '2026-12-14' }] }] };
    const out = checkBill(bill({ delivery_date: f('2026-12-17') }), ctx);
    const late = out.find((x) => x.kind === 'late_delivery')!;
    expect(late.vars.days).toBe(3); expect(late.vars.customer).toBe('Meena'); expect(late.vars.dep_id).toBe(3);
  });
  it('duplicate bill number from the same supplier', () => {
    const out = checkBill(bill(), { ...empty, savedBills: [{ id: 4, supplier: 'sharma textiles', bill_number: 'st-104' }] });
    expect(out.map((x) => x.kind)).toEqual(['duplicate']);
  });
  it('blurry numbers are "check this"; the owner confirms or corrects them', () => {
    const b = bill();
    b.lines[1].status = 'check';
    expect(checkBill(b, empty)[0].kind).toBe('check_field');
    const fixed = confirmBillField(b, 'amount', 1, 400);
    expect(checkBill(fixed, empty)).toEqual([]);
  });
  it('normalizeBill parses printed numbers and defaults unknown status to check', () => {
    const x = normalizeBill({ supplier: { value: ' A ', status: 'clear' }, lines: [{ description: 'Lace', quantity: '10', rate: '₹1,250.50', amount: '12,505', status: '??' }], total: { value: '12,505', status: 'clear' } });
    expect(x.lines[0].rate).toBe(1250.5); expect(x.lines[0].status).toBe('check'); expect(x.supplier.value).toBe('A');
  });
  it('texts: Indian grouping, hi Roman, supplier message lists differences, no banned words', () => {
    expect(billMoney(123456.5)).toBe('₹1,23,456.50');
    const b = bill(); b.lines[0].amount = 6240; b.total.value = 6960;
    const out = checkBill(b, empty);
    expect(summaryLine('hi', out)).toMatch(/check karni hain/);
    const msg = supplierMessage('en', b, out);
    expect(msg).toMatch(/ST-104/); expect(msg).toMatch(/₹240/);
    const all = [spokenSummary('en', out), spokenSummary('hi', out), msg].join(' ');
    expect(all).not.toMatch(/\b(proof|guaranteed|legally binding|will|verified)\b/i);
  });
  it('matching helpers', () => {
    expect(sameThing('Silk 50 m', 'Silk fabric')).toBe(true);
    expect(sameThing('Buttons', 'Silk fabric')).toBe(false);
    expect(quantityInName('Silk 50 m')).toBe(50);
  });
});
