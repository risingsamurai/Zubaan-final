import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  resolveDeal, nextQuestion, applyAnswer, parseDealCorrection, dealToOrderPayload, dealReady, dealReadback, dealTraceRecord,
  detectDealCommand, analyseSpan, matchCustomer, DealSpansSchema, questionText, dealText, type DealSpan, type Deal,
} from './deal.js';

const golden = JSON.parse(readFileSync(fileURLToPath(new URL('../eval/deal-golden.json', import.meta.url)), 'utf8'));
const ref = new Date(golden.reference);
const customers = golden.customers as Array<{ id: number; name: string }>;
const O = (text: string): DealSpan => ({ speaker: 'owner', text });
const C = (text: string): DealSpan => ({ speaker: 'customer', text });
const U = (text: string): DealSpan => ({ speaker: 'unknown', text });
const run = (spans: DealSpan[], known = customers) => resolveDeal(spans, { reference: ref, customers: known });
const ctx = { reference: ref, customers };

describe('golden haggles (eval/deal-golden.json)', () => {
  it('has at least 20 haggles', () => expect(golden.cases.length).toBeGreaterThanOrEqual(20));
  for (const c of golden.cases) {
    it(c.id, () => {
      const d = run(c.spans);
      const e = c.expect;
      if (e.question) {
        expect(dealReady(d)).toBe(false);
        expect(nextQuestion(d)?.key).toBe(e.question);
        return;
      }
      expect(nextQuestion(d)).toBeNull();
      expect(d.price.value).toBe(e.price);
      expect(d.unit.value).toBe(e.unit);
      expect(d.quantity.value).toBe(e.quantity);
      expect(d.item.value).toBe(e.item);
      expect(d.total).toBe(e.total);
      expect(d.advance.value).toBe(e.advance);
      expect(d.balance).toBe(e.balance);
      expect(d.date.value ?? null).toBe(e.date);
      expect(d.customer.value?.name).toBe(e.customer);
      expect(d.customer.value?.id ?? null).toBe(e.customer_id);
    });
  }
});

describe('acceptance rules', () => {
  it('the last offer the OTHER side agreed to wins', () => {
    const d = run([C('naam Ajay, ek shirt'), O('1000'), C('800'), O('900'), C('theek hai')]);
    expect(d.price.value).toBe(900);
    expect(d.price.status).toBe('ok');
  });
  it('an agreement word from the same side that offered is not agreement', () => {
    const d = run([C('naam Ajay, ek shirt'), O('900'), O('theek hai')]);
    expect(d.price.status).toBe('ambiguous');
  });
  it('a question is not agreement', () => {
    const d = run([C('naam Ajay, ek shirt'), O('900'), C('theek hai kya?')]);
    expect(d.price.status).toBe('ambiguous');
  });
  it('"theek hai 1800" right after 1800 is agreement, not a new offer', () => {
    const d = run([C('naam Ajay, ek suit'), O('1800'), C('theek hai 1800')]);
    expect(d.price.value).toBe(1800);
    expect(d.price.status).toBe('ok');
  });
  it('"theek hai 1700" after 1800 is a counter-offer', () => {
    const d = run([C('naam Ajay, ek suit'), O('1800'), C('theek hai 1700')]);
    expect(d.price.status).toBe('ambiguous');
    expect(d.price.options).toEqual([1800, 1700]);
  });
  it('a counter after agreement re-opens the price', () => {
    const d = run([C('naam Ajay, ek suit'), O('1800'), C('pakka'), C('nahi 1600')]);
    expect(nextQuestion(d)?.key).toBe('qPriceChoice');
  });
  it('agreement with no price heard asks for the price', () => {
    expect(nextQuestion(run([C('naam Ajay, ek suit'), O('theek hai')]))?.key).toBe('qPrice');
  });
  it('unknown speakers: any agreement word counts, and the trace says so', () => {
    const d = run([U('naam Ajay ek suit'), U('1800'), U('chalo')]);
    expect(d.price.value).toBe(1800);
    expect(d.trace.some((s) => s.rule === 'speakers' && s.status === 'ambiguous')).toBe(true);
  });
  it('Kannada and Marathi agreement words count', () => {
    expect(run([C('naam Ajay, ek shirt'), O('900'), C('ಆಯ್ತು')]).price.status).toBe('ok');
    expect(run([C('naam Ajay, ek shirt'), O('900'), C('चालेल')]).price.status).toBe('ok');
  });
  it('a price out of range is not accepted', () => {
    expect(run([C('naam Ajay, ek shirt'), O('50 lakh'), C('ok')]).price.status).not.toBe('ok');
  });
});

describe('per-unit vs total, quantity', () => {
  it('"ek shirt ka 900" is per piece', () => {
    const d = run([C('naam Ajay, do shirt'), O('ek shirt ka 900'), C('ok')]);
    expect(d.unit.value).toBe('each');
    expect(d.total).toBe(1800);
  });
  it('"ek shirt" alone is a quantity of one, not per piece', () => {
    const f = analyseSpan(C('ek shirt'), 0, ref);
    expect(f.quantity).toBe(1);
    expect(f.unitCue).toBeNull();
  });
  it('the unit carries over from an earlier offer', () => {
    const d = run([C('naam Ajay, do shirt'), O('900 per piece'), C('800'), O('ok')]);
    expect(d.unit.value).toBe('each');
    expect(d.total).toBe(1600);
  });
  it('"sab milake" is a total', () => {
    const d = run([C('naam Ajay, teen shirt'), O('2400 sab milake'), C('ok')]);
    expect(d.unit.value).toBe('total');
    expect(d.total).toBe(2400);
  });
  it('several pieces with no unit asks each-or-total', () => {
    expect(nextQuestion(run([C('naam Ajay, teen shirt'), O('2400'), C('ok')]))?.key).toBe('qUnit');
  });
  it('one piece needs no unit question', () => {
    expect(run([C('naam Ajay, ek shirt'), O('900'), C('ok')]).unit.value).toBe('total');
  });
  it('the last quantity said wins and the trace notes the earlier one', () => {
    const d = run([C('naam Ajay, do shirt'), C('nahi teen shirt'), O('900 per piece'), C('ok')]);
    expect(d.quantity.value).toBe(3);
    expect(d.total).toBe(2700);
    expect(d.trace.find((s) => s.rule === 'quantity')?.detail).toMatch(/earlier 2/);
  });
  it('date numbers are not prices', () => {
    const f = analyseSpan(O('15 tareekh tak 900'), 0, ref);
    expect(f.amounts.map((a) => a.value)).toEqual([900]);
    expect(f.date).toBe('2026-12-15');
  });
  it('"de do" is not the number two', () => {
    expect(analyseSpan(C('1500 mein de do'), 0, ref).amounts.map((a) => a.value)).toEqual([1500]);
  });
  it('the amount next to "advance" is the advance, the other is the price', () => {
    const f = analyseSpan(C('1800 total, 500 advance'), 0, ref);
    expect(f.amounts).toEqual([{ value: 1800, role: 'price', unit: 'total' }, { value: 500, role: 'advance', unit: null }]);
  });
});

describe('money and dates are computed in code', () => {
  it('total = price × quantity; balance = total − advance', () => {
    const d = run([C('naam Ajay, chaar shirt'), O('750 each'), C('ok, 1000 advance')]);
    expect(d.total).toBe(3000);
    expect(d.balance).toBe(2000);
    expect(d.trace.find((s) => s.rule === 'total')?.detail).toBe('750 × 4 = 3000 (computed)');
  });
  it('an advance above the total is asked again', () => {
    expect(nextQuestion(run([C('naam Ajay, ek pant'), O('500'), C('ok, 800 advance')]))?.key).toBe('qAdvanceTooHigh');
  });
  it('no advance said = 0', () => {
    expect(run([C('naam Ajay, ek pant'), O('500'), C('ok')]).advance.value).toBe(0);
  });
  it('relative dates resolve in Asia/Kolkata', () => {
    expect(run([C('naam Ajay, ek pant'), O('500'), C('ok'), O('parso')]).date.value).toBe('2026-12-12');
    // 20:00 UTC on 10 Dec is already 11 Dec in India: "kal" is the 12th
    expect(resolveDeal([C('naam Ajay, ek pant'), O('500'), C('ok'), O('kal')], { reference: new Date('2026-12-10T20:00:00Z') }).date.value).toBe('2026-12-12');
  });
  it('the last date said wins', () => {
    const d = run([C('naam Ajay, ek pant'), O('500'), C('ok'), O('15 tareekh'), C('20 tareekh kar do')]);
    expect(d.date.value).toBe('2026-12-20');
  });
  it('a date offered then refused is asked', () => {
    const d = run([C('naam Ajay, ek pant'), O('500'), C('ok'), O('kal'), O('parso'), C('nahi')]);
    expect(nextQuestion(d)?.key).toBe('qDate');
  });
  it('the order payload uses the computed numbers', () => {
    const d = run([C('naam Ajay, do kurta'), O('ek kurta ka 700'), C('ok, 400 advance'), O('20 december')]);
    expect(dealToOrderPayload(d)).toEqual({ customer_name: 'Ajay', item: '2 kurta', total_amount: 1400, advance_paid: 400, balance: 1000, delivery_date: '2026-12-20' });
  });
  it('no payload until every question is answered', () => {
    expect(dealToOrderPayload(run([C('ek kurta'), O('700'), C('ok')]))).toBeNull();
  });
});

describe('customer resolution', () => {
  it('exact name → existing customer', () => expect(matchCustomer('meena joshi', customers).value).toEqual({ name: 'Meena Joshi', id: 3 }));
  it('unique first name → existing customer', () => expect(matchCustomer('Imran', customers).value?.id).toBe(4));
  it('two customers with the first name → a pick', () => {
    const f = matchCustomer('Ravi', customers);
    expect(f.status).toBe('ambiguous');
    expect(f.options?.map((o) => o.name)).toEqual(['Ravi Kumar', 'Ravi Sharma']);
  });
  it('full name narrows the pick', () => expect(matchCustomer('Ravi Sharma', customers).value?.id).toBe(2));
  it('unknown name → new customer', () => expect(matchCustomer('Zoya', customers).value).toEqual({ name: 'Zoya', id: null }));
  it('"<name> bhai" only counts for names the shop knows', () => {
    expect(run([O('Zoya bhai, ek kurta 500'), C('ok')]).customer.status).toBe('missing');
    expect(run([O('Imran bhai, ek kurta 500'), C('ok')]).customer.value?.id).toBe(4);
  });
});

describe('one question at a time, answers and corrections', () => {
  const base = () => run([C('ek kurta'), O('700'), C('700 nahi, 600')]);
  it('a number or a date ("20 tareekh", "Sunday", "kal") is never taken as the customer name', () => {
    const d = run([O('ek kurta 650'), C('theek hai')]);
    expect(nextQuestion(d)?.key).toBe('qCustomer');
    expect(applyAnswer(d, 'customer', '20 tareekh', ctx)).toBeNull();
    for (const said of ['tareekh bees', 'Sunday', 'sunday ko', 'kal', 'parson', 'ravivar', 'agle somvar', 'कल', 'रविवार']) expect(applyAnswer(d, 'customer', said, ctx), said).toBeNull();
    for (const name of ['Kalpana', 'Sundar', 'Ravi Kumar', 'Mangal Singh', 'Somnath']) expect(applyAnswer(d, 'customer', name, ctx), name).not.toBeNull();
    expect(applyAnswer(d, 'customer', 'Deepak', ctx)?.customer.value).toEqual({ name: 'Deepak', id: null });
  });
  it('price choice → name → ready', () => {
    let d: Deal | null = base();
    expect(nextQuestion(d)?.key).toBe('qPriceChoice');
    d = applyAnswer(d, 'price', '650', ctx)!;
    expect(d.price).toMatchObject({ value: 650, status: 'override' });
    expect(nextQuestion(d)?.key).toBe('qCustomer');
    d = applyAnswer(d, 'customer', 'Ravi', ctx)!;
    expect(nextQuestion(d)?.key).toBe('qCustomerPick');
    d = applyAnswer(d, 'customer', 'doosra', ctx)!;
    expect(d.customer.value).toEqual({ name: 'Ravi Sharma', id: 2 });
    expect(dealReady(d)).toBe(true);
    expect(d.total).toBe(650);
  });
  it('"haan" confirms a single unconfirmed price', () => {
    const d = run([C('naam Ajay, ek coat'), O('4000 lagega')]);
    const d2 = applyAnswer(d, 'price', 'haan', ctx)!;
    expect(d2.price).toMatchObject({ value: 4000, status: 'override' });
  });
  it('an answer that does not fit returns null', () => {
    expect(applyAnswer(base(), 'price', 'pata nahi', ctx)).toBeNull();
    expect(applyAnswer(base(), 'date', 'kabhi bhi', ctx)).toBeNull();
  });
  it('the unit answer works with "ek ka" and "sab milake"', () => {
    const d = run([C('naam Ajay, teen shirt'), O('800'), C('ok')]);
    expect(applyAnswer(d, 'unit', 'ek ka', ctx)!.total).toBe(2400);
    expect(applyAnswer(d, 'unit', 'sab milake', ctx)!.total).toBe(800);
  });
  it('the unit answer accepts the words the English question uses', () => {
    const d = run([C('naam Ajay, teen shirt'), O('800'), C('ok')]);
    for (const a of ['one piece', 'For one piece.', 'each']) {
      const r = applyAnswer(d, 'unit', a, ctx)!;
      expect(r.unit.value).toBe('each'); expect(r.quantity.value).toBe(3); expect(r.total).toBe(2400);
    }
    for (const a of ['for all', 'All.', 'total']) expect(applyAnswer(d, 'unit', a, ctx)!.total).toBe(800);
  });
  it('an item answer with a count re-opens an assumed one-piece total', () => {
    const d = run([C('naam Ajay'), O('1800'), C('ok')]);
    expect(nextQuestion(d)?.key).toBe('qItem');
    const d2 = applyAnswer(d, 'item', 'do shirt', ctx)!;
    expect(d2.quantity.value).toBe(2);
    expect(nextQuestion(d2)?.key).toBe('qUnit');
  });
  it('"advance nahi" = 0', () => {
    const d = run([C('naam Rohit, ek jacket'), O('2500'), C('theek hai, advance baad mein')]);
    expect(applyAnswer(d, 'advance', 'nahi', ctx)!.balance).toBe(2500);
  });
  it('corrections are parsed to one field', () => {
    expect(parseDealCorrection('nahi, 1700 tha')).toEqual({ field: 'price', text: '1700 tha' });
    expect(parseDealCorrection('advance 300')).toEqual({ field: 'advance', text: '300' });
    expect(parseDealCorrection('naam Suresh Patil')?.field).toBe('customer');
    expect(parseDealCorrection('date 20 december')).toEqual({ field: 'date', text: '20 december' });
    expect(parseDealCorrection('teen pant')?.field).toBe('quantity');
    expect(parseDealCorrection('ek ka')?.field).toBe('unit');
    expect(parseDealCorrection('kuch bhi')).toBeNull();
  });
  it('a correction is an amber override step and the totals are recomputed', () => {
    const d = run([C('naam Ajay, do kurta'), O('ek kurta ka 700'), C('ok, 400 advance')]);
    const c = parseDealCorrection('nahi 650 tha')!;
    const d2 = applyAnswer(d, c.field, c.text, ctx)!;
    expect(d2.total).toBe(1300);
    expect(d2.balance).toBe(900);
    expect(d2.trace.some((s) => s.rule === 'override:price' && s.status === 'override')).toBe(true);
    expect(dealTraceRecord(d2).overrides).toContain('override:price');
  });
});

describe('commands, schema and templates', () => {
  it('detects start / end / cancel / reread in 4 languages', () => {
    expect(detectDealCommand('sauda suno')).toEqual({ kind: 'start' });
    expect(detectDealCommand('Baat pakki')).toEqual({ kind: 'start' });
    expect(detectDealCommand('ಡೀಲ್ ಕೇಳು')).toEqual({ kind: 'start' });
    expect(detectDealCommand('सौदा ऐका')).toEqual({ kind: 'start' });
    expect(detectDealCommand('sauda khatam')).toEqual({ kind: 'end' });
    expect(detectDealCommand('deal done')).toEqual({ kind: 'end' });
    expect(detectDealCommand('ruko')).toEqual({ kind: 'cancel' });
    expect(detectDealCommand('cancel')).toEqual({ kind: 'cancel' });
    expect(detectDealCommand('phir se padho')).toEqual({ kind: 'reread' });
    expect(detectDealCommand('ruko 1700 kar do')).toBeNull();
    expect(detectDealCommand('theek hai')).toBeNull();
  });
  it('the span schema accepts only speaker + text', () => {
    expect(DealSpansSchema.safeParse({ spans: [{ speaker: 'owner', text: '900' }] }).success).toBe(true);
    expect(DealSpansSchema.safeParse({ spans: [{ speaker: 'judge', text: '900' }] }).success).toBe(false);
    expect(DealSpansSchema.safeParse({ spans: [{ speaker: 'owner', text: '' }] }).success).toBe(false);
    const extra = DealSpansSchema.parse({ spans: [{ speaker: 'owner', text: '900', total: 99999 }] });
    expect(extra.spans[0]).toEqual({ speaker: 'owner', text: '900' });
  });
  it('the read-back comes from the template with code-formatted money', () => {
    const d = run([C('naam Ajay, do kurta'), O('ek kurta ka 1200'), C('ok, 400 advance'), O('20 december')]);
    expect(dealReadback('hi', d, () => '20 December')).toBe('Ajay, 2 kurta. 1,200 ek ka, 2 piece. Total 2,400 rupaye, advance 400, baaki 2,000. Delivery 20 December. Order banaun?');
    expect(dealReadback('en', d, () => '20 December')).toMatch(/^Ajay, 2 kurta\. 1,200 each, 2 pieces\. Total 2,400 rupees/);
  });
  it('questions exist in all four languages', () => {
    for (const l of ['hi', 'en', 'kn', 'mr']) {
      expect(questionText(l, { field: 'unit', key: 'qUnit', vars: { price: 2400, qty: 3 } })).toMatch(/2,400/);
      expect(dealText(l, 'notice').length).toBeGreaterThan(10);
    }
  });
  it('no banned words in the templates', () => {
    for (const l of ['hi', 'en', 'kn', 'mr']) {
      for (const k of ['started', 'notice', 'ended', 'cancelled', 'noKey', 'aiFailed', 'readback', 'noDeal'] as const) {
        expect(dealText(l, k)).not.toMatch(/\b(proof|legally binding|guaranteed|will)\b/i);
      }
    }
  });
});
