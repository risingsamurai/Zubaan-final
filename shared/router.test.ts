// shared/router.test.ts — Comprehensive router tests including all fixtures
import { describe, it, expect } from 'vitest';
import { route, extractCustomerName, extractLanguageTarget, parsePartial } from './router';
import { parseNumbers } from './numbers';
import { parseDates } from './dates';
import fixtures from './fixtures/utterances.json';

describe('extractCustomerName', () => {
  it('extracts "Sharma ji"', () => {
    expect(extractCustomerName('sharma ji 2000 ka')).toBe('Sharma ji');
  });

  it('extracts "Gupta ji"', () => {
    expect(extractCustomerName('gupta ji ne 1000 diya')).toBe('Gupta ji');
  });

  it('extracts name from "X ne" pattern', () => {
    expect(extractCustomerName('rahul ne 500 diye')).toBe('Rahul');
  });

  it('extracts name from "X ka" pattern', () => {
    expect(extractCustomerName('sharma ji ka delivery')).toBe('Sharma ji');
  });

  it('returns null for no name', () => {
    expect(extractCustomerName('naya order')).toBeNull();
  });

  it('does not extract common words as names', () => {
    expect(extractCustomerName('aaj ka hisaab')).toBeNull();
  });
});

describe('extractLanguageTarget', () => {
  it('extracts Hindi', () => {
    expect(extractLanguageTarget('sab kuch hindi mein karo')).toBe('hi-IN');
  });

  it('extracts Kannada', () => {
    expect(extractLanguageTarget('kannada mein bolo')).toBe('kn-IN');
  });

  it('extracts Marathi', () => {
    expect(extractLanguageTarget('मराठी मध्ये बोला')).toBe('mr-IN');
  });

  it('extracts English', () => {
    expect(extractLanguageTarget('switch to english')).toBe('en-IN');
  });
});

describe('route — intent matching', () => {
  // ── Confirmation ──
  it('routes "haan" to confirm.yes', () => {
    expect(route('haan').intent).toBe('confirm.yes');
  });

  it('routes "nahi" to confirm.no', () => {
    expect(route('nahi').intent).toBe('confirm.no');
  });

  it('routes "theek hai" to confirm.yes', () => {
    expect(route('theek hai').intent).toBe('confirm.yes');
  });

  // ── Session ──
  it('routes "band karo" to session.stop', () => {
    expect(route('band karo').intent).toBe('session.stop');
  });

  it('routes "stop" to session.stop', () => {
    expect(route('stop').intent).toBe('session.stop');
  });

  // ── Navigation ──
  it('routes "Promise Ledger pe jao" to nav.open', () => {
    const result = route('Promise Ledger pe jao');
    expect(result.intent).toBe('nav.open');
    expect(result.module).toBe('promise-ledger');
  });

  it('routes "FutureSight kholiye" to nav.open', () => {
    const result = route('FutureSight kholiye');
    expect(result.intent).toBe('nav.open');
    expect(result.module).toBe('futuresight');
  });

  it('routes "history dikhao" to nav.open', () => {
    const result = route('history dikhao');
    expect(result.intent).toBe('nav.open');
  });

  it('routes "peeche jao" to nav.back', () => {
    expect(route('peeche jao').intent).toBe('nav.back');
  });

  // ── Language ──
  it('routes "sab kuch Hindi mein karo" to lang.switch', () => {
    const result = route('sab kuch Hindi mein karo');
    expect(result.intent).toBe('lang.switch');
    expect(result.entities.language).toBe('hi-IN');
  });

  // ── Help ──
  it('routes "kya kar sakte ho?" to help', () => {
    expect(route('kya kar sakte ho?').intent).toBe('help');
  });

  // ── Order new ──
  it('routes core example to order.new with correct entities', () => {
    const result = route('Sharma ji, 2000 ka, 1000 advance, 4 din ke baad pay karna hai');
    expect(result.intent).toBe('order.new');
    expect(result.entities.customer_name).toBe('Sharma ji');
    expect(result.entities.total_amount).toBe(2000);
    expect(result.entities.advance_paid).toBe(1000);
    expect(result.entities.balance).toBe(1000);
    expect(result.needsConfirmation).toBe(true);
  });

  it('routes Hindi word numbers to order.new', () => {
    const result = route('sharma ji do hazaar ka ek hazaar advance char din baad');
    expect(result.intent).toBe('order.new');
    expect(result.entities.customer_name).toBe('Sharma ji');
    expect(result.entities.total_amount).toBe(2000);
    expect(result.entities.advance_paid).toBe(1000);
    expect(result.entities.balance).toBe(1000);
  });

  // ── Order payment ──
  it('routes payment to order.payment', () => {
    const result = route('Sharma ji ne 500 aur diye');
    expect(result.intent).toBe('order.payment');
    expect(result.entities.customer_name).toBe('Sharma ji');
    expect(result.entities.amount).toBe(500);
    expect(result.needsConfirmation).toBe(true);
  });

  // ── Order date change ──
  it('routes date change to order.date', () => {
    const result = route('Sharma ji ka delivery Friday kar do');
    expect(result.intent).toBe('order.date');
    expect(result.entities.customer_name).toBe('Sharma ji');
  });

  // ── Dependency ──
  it('routes "brake pad nahi aaya" to dep.delay', () => {
    expect(route('brake pad nahi aaya').intent).toBe('dep.delay');
  });

  it('routes "Screen Glass late hai" to dep.delay with the part name', () => {
    const r = route('Screen Glass late hai');
    expect(r.intent).toBe('dep.delay');
    expect(r.needsConfirmation).toBe(true);
    expect(r.entities.dependency_name).toBe('screen glass');
  });

  it('routes "Screen Glass delay ho gaya" to dep.delay', () => {
    const r = route('Screen Glass delay ho gaya');
    expect(r.intent).toBe('dep.delay');
    expect(r.entities.dependency_name).toBe('screen glass');
  });

  it('routes "Karan ji ke order mein Screen Glass part jodo" to dep.link with customer and part', () => {
    const r = route('Karan ji ke order mein Screen Glass part jodo');
    expect(r.intent).toBe('dep.link');
    expect(r.needsConfirmation).toBe(true);
    expect(r.entities.dependency_name).toBe('screen glass');
    expect(String(r.entities.customer_name)).toMatch(/karan/i);
  });

  it('routes "brake pad part jodo" to dep.link without a customer', () => {
    const r = route('brake pad part jodo');
    expect(r.intent).toBe('dep.link');
    expect(r.entities.dependency_name).toBe('brake pad');
  });

  // ── Risk ──
  it('routes "kis order mein risk hai" to risk.query', () => {
    expect(route('kis order mein risk hai').intent).toBe('risk.query');
  });

  // ── Spec ──
  it('routes spec creation', () => {
    const result = route('Kurte ka collar round, sleeve full, colour blue');
    expect(result.intent).toBe('spec.create');
    expect(result.entities.collar).toBe('round');
    expect(result.entities.sleeve).toBe('full');
    expect(result.entities.colour).toBe('blue');
  });

  // ── Dispute ──
  it('routes dispute show', () => {
    expect(route('Gupta ji ka dispute dikhao').intent).toBe('dispute.show');
  });

  // ── Service ──
  it('routes service query', () => {
    const result = route('Rahul ki bike ki history');
    expect(result.intent).toBe('service.query');
  });

  // ── Sending ──
  it('routes "sabko" to send.target with all=true', () => {
    const result = route('sabko');
    expect(result.intent).toBe('send.target');
    expect(result.entities.all).toBe(true);
  });

  // ── Debug ──
  it('routes "debug dikhao" to debug.show', () => {
    expect(route('debug dikhao').intent).toBe('debug.show');
  });

  // ── Unknown ──
  it('returns unknown for gibberish', () => {
    expect(route('asdfghjkl').intent).toBe('unknown');
  });

  it('returns unknown for empty input', () => {
    expect(route('').intent).toBe('unknown');
  });

  // ── Confidence ──
  it('has confidence > 0 for matched intents', () => {
    expect(route('haan').confidence).toBeGreaterThan(0);
  });

  it('has confidence 0 for unknown', () => {
    expect(route('asdfghjkl').confidence).toBe(0);
  });

  // ── needsConfirmation ──
  it('order.new needs confirmation', () => {
    expect(route('naya order Verma ji 3000').needsConfirmation).toBe(true);
  });

  it('nav.open does not need confirmation', () => {
    expect(route('Promise Ledger pe jao').needsConfirmation).toBe(false);
  });

  it('help does not need confirmation', () => {
    expect(route('help').needsConfirmation).toBe(false);
  });
});

describe('route — fixtures from utterances.json', () => {
  const fixtureEntries = fixtures as Array<{
    input: string;
    lang: string;
    expected: Record<string, unknown>;
  }>;

  for (const fixture of fixtureEntries) {
    it(`"${fixture.input}" → ${JSON.stringify(fixture.expected)}`, () => {
      // For number-only and date-only fixtures, test the parsers directly
      if (fixture.expected._numbers) {
        const nums = parseNumbers(fixture.input.toLowerCase());
        const expectedNums = fixture.expected._numbers as number[];
        expect(nums.length).toBeGreaterThanOrEqual(1);
        expect(nums[0].value).toBe(expectedNums[0]);
        return;
      }

      if (fixture.expected._dates_present) {
        const dates = parseDates(fixture.input.toLowerCase());
        expect(dates.length).toBeGreaterThanOrEqual(1);
        return;
      }

      // For intent fixtures
      const result = route(fixture.input);

      if (fixture.expected.intent) {
        expect(result.intent).toBe(fixture.expected.intent);
      }

      if (fixture.expected.module) {
        expect(result.module).toBe(fixture.expected.module);
      }

      if (fixture.expected.entities) {
        const expectedEntities = fixture.expected.entities as Record<string, unknown>;
        for (const [key, value] of Object.entries(expectedEntities)) {
          expect(result.entities[key]).toBe(value);
        }
      }
    });
  }

  describe('parsePartial (Incremental understanding)', () => {
    it('extracts customer and numbers progressively and computes balance', () => {
      const step1 = parsePartial('Sharma ji do hazaar');
      expect(step1.fields.customer?.value).toBe('Sharma ji');
      expect(step1.fields.total?.value).toBe(2000);
      expect(step1.fields.advance).toBeUndefined();

      // Second interim with consecutive match locks fields
      const step2 = parsePartial('Sharma ji do hazaar ka ek hazaar advance', {
        previousFields: step1.fields,
      });
      expect(step2.fields.customer?.value).toBe('Sharma ji');
      expect(step2.fields.customer?.locked).toBe(true);
      expect(step2.fields.total?.value).toBe(2000);
      expect(step2.fields.total?.locked).toBe(true);
      expect(step2.fields.advance?.value).toBe(1000);
      expect(step2.fields.balance?.value).toBe(1000);
      expect(step2.intentGuess).toBe('order.new');
      expect(step2.stable).toBe(true);
    });

    it('detects nav.open on interim module mention', () => {
      const p = parsePartial('ChainMind kholiye');
      expect(p.intentGuess).toBe('nav.open');
    });
  });
});

describe('spec commands carry the customer (VisualPromise <-> order)', () => {
  it('"Sharma ji ka collar blue" names Sharma ji and keeps the spec text', () => {
    const r = route('Sharma ji ka collar blue');
    expect(r.intent).toBe('spec.create');
    expect(String(r.entities.customer_name || '')).toMatch(/sharma/i);
    expect(String(r.entities.specification || '')).toMatch(/collar blue/i);
  });
});

describe('service commands carry the customer and cost (ServiceDNA <-> order)', () => {
  it('"Sharma ji service record jodo oil change 400"', () => {
    const r = route('Sharma ji service record jodo oil change 400');
    expect(r.intent).toBe('service.add');
    expect(String(r.entities.customer_name || '')).toMatch(/sharma/i);
    expect(r.entities.amount).toBe(400);
    expect(String(r.entities.details || '')).toMatch(/oil change/i);
  });
});
