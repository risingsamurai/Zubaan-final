import { describe, it, expect } from 'vitest';
import { readbackFor, readbackScript, specDetails } from './readback.js';

const DEVA = /[ऀ-ॿ]/;
const LATIN = /[A-Za-z]/;
const KINDS = ['order.new', 'order.payment', 'order.date', 'dep.delay', 'dep.link', 'dep.update', 'spec.create', 'spec.revise', 'service.add', 'dispute.propose', 'dispute.close', 'something.else'];

const roman = {
  customer_name: 'Ravi', total_amount: 2000, advance_paid: 500, balance: 1500, amount: 700, overpayment: 0,
  delivery_date: '2026-12-20', expected_date: '2026-12-15', dependency_name: 'Screen Glass',
  specification: 'ravi ka chest 38 kamar 32', details: 'ravi ki bike oil change 450', asset: 'bike',
};
const deva = { ...roman, customer_name: 'रवि', dependency_name: 'कपड़ा', details: 'रवि की बाइक तेल बदला' };

describe('read-backs: one script per language', () => {
  it('picks the script from the language code', () => {
    expect(readbackScript('hi-IN')).toBe('hi');
    expect(readbackScript('hi-Deva')).toBe('hi-Deva');
    expect(readbackScript('en-IN')).toBe('en');
    expect(readbackScript('kn-IN')).toBeNull();
    expect(readbackScript('mr')).toBeNull();
  });
  for (const kind of KINDS) {
    it(`${kind}: Roman Hindi has no Devanagari`, () => {
      for (const over of [0, 300]) {
        const line = readbackFor(kind, { ...roman, overpayment: over }, 'hi-IN')!;
        expect(line, line).not.toMatch(DEVA);
        expect(line).not.toMatch(/Kripya pushti karein|^Sahi hai\?$/);
      }
    });
    it(`${kind}: Devanagari Hindi has no Latin letters`, () => {
      const p = kind === 'spec.create' || kind === 'spec.revise' ? { ...deva, specification: 'chest 38 kamar 32' } : deva;
      const line = readbackFor(kind, p, 'hi-Deva')!;
      expect(line, line).not.toMatch(LATIN);
    });
    it(`${kind}: English has no Devanagari and no Hindi words`, () => {
      const line = readbackFor(kind, { ...roman, overpayment: 300 }, 'en-IN')!;
      expect(line, line).not.toMatch(DEVA);
      expect(line, line).not.toMatch(/\b(rupaye|baaki|karoon|ji|sahi|jama)\b/i);
      expect(line, line).not.toMatch(/\b(will|guaranteed|proof)\b/i);
    });
  }
  it('money is Indian-style digits in Roman Hindi and English, words in Devanagari', () => {
    expect(readbackFor('order.new', roman, 'hi')).toBe('Ravi. Total 2,000 rupaye. Advance 500 rupaye. Baaki 1,500 rupaye. Delivery 20 December. Sahi hai?');
    expect(readbackFor('order.new', { ...roman, total_amount: 150000 }, 'en')).toMatch(/Total 1,50,000 rupees/);
    expect(readbackFor('order.payment', deva, 'hi-Deva')).toBe('रवि ने सात सौ रुपये दिए। जमा करूँ?');
  });
});

describe('Visual Promise and Service DNA read back exactly what is saved', () => {
  it('spec: customer + measurements', () => {
    expect(readbackFor('spec.create', { customer_name: 'Ravi', specification: 'ravi ka chest 38 kamar 32' }, 'hi-IN'))
      .toBe('Ravi ji ke liye: chest 38, kamar 32 save karoon?');
    expect(readbackFor('spec.create', { customer_name: 'Ravi', specification: 'ravi ka chest 38 kamar 32' }, 'en'))
      .toBe('For Ravi: chest 38, kamar 32. Save it?');
    expect(readbackFor('spec.create', { customer_name: 'रवि', specification: 'chest 38 kamar 32' }, 'hi-Deva'))
      .toBe('रवि जी के लिए: सीना 38, कमर 32 सेव करूँ?');
  });
  it('spec: collar / sleeve / colour fields, or the spoken words without filler', () => {
    expect(readbackFor('spec.create', { customer_name: 'Rahul', specification: 'rahul ka collar round chahiye', collar: 'round' }, 'hi'))
      .toBe('Rahul ji ke liye: collar round save karoon?');
    expect(specDetails({ customer_name: 'Meena ji', specification: 'meena ji ka blouse boat neck design' })).toBe('blouse boat neck design');
  });
  it('service: customer + work + amount', () => {
    expect(readbackFor('service.add', { customer_name: 'Rahul', details: 'rahul ki bike oil change 450', amount: 450 }, 'hi'))
      .toBe('Rahul ji ki service: bike oil change, 450 rupaye. Save karoon?');
    expect(readbackFor('service.add', { customer_name: 'Rahul', details: 'rahul ki bike oil change 450', amount: 450 }, 'en'))
      .toBe('Service for Rahul: bike oil change, 450 rupees. Save it?');
  });
  it('a name that already has "ji" is not doubled', () => {
    expect(readbackFor('spec.create', { customer_name: 'Sharma ji', specification: 'sleeve 24' }, 'hi')).toBe('Sharma ji ke liye: sleeve 24 save karoon?');
  });
});
