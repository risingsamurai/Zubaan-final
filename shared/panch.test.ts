import { describe, it, expect } from 'vitest';
import {
  canMove, PANCH_STATES, concessionLimit, DEFAULT_PANCH_POLICY, PanchPolicySchema, claimsFromStatements, topicOf, parseClaims, assess, buildOptions,
  detectPanchCommand, panchText, findingLine, optionLine, optionsSpeech, allPanchTemplates, PANCH_BANNED, PanchClaimsSchema,
  type PanchRecord, type PanchClaim,
} from './panch.js';

const REF = new Date('2026-12-10T06:00:00Z');
const rec = (over: Partial<PanchRecord> = {}): PanchRecord => ({ total: 1600, paid: 500, balance: 1100, delivery_date: '2026-12-15', item: '2 shirt', chain_ok: true, customer_reply: null, ...over });
const C = (side: 'owner' | 'customer', topic: PanchClaim['topic'], text: string): PanchClaim => ({ side, topic, text });

describe('state machine', () => {
  it('follows OPEN→SIDE_A→SIDE_B→EVIDENCE→OPTIONS→SETTLE|DEFER→CLOSED', () => {
    const path = ['OPEN', 'SIDE_A', 'SIDE_B', 'EVIDENCE', 'OPTIONS', 'SETTLE', 'CLOSED'] as const;
    for (let i = 0; i < path.length - 1; i++) expect(canMove(path[i], path[i + 1])).toBe(true);
    expect(canMove('OPTIONS', 'DEFER')).toBe(true);
    expect(canMove('DEFER', 'CLOSED')).toBe(true);
  });
  it('cannot skip a side or settle without options', () => {
    expect(canMove('OPEN', 'SIDE_B')).toBe(false);
    expect(canMove('SIDE_A', 'EVIDENCE')).toBe(false);
    expect(canMove('SIDE_B', 'SETTLE')).toBe(false);
    expect(canMove('EVIDENCE', 'SETTLE')).toBe(false);
  });
  it('every state can close except CLOSED; a "nahi" goes back to options', () => {
    for (const s of PANCH_STATES) if (s !== 'CLOSED') expect(canMove(s, 'CLOSED')).toBe(true);
    expect(canMove('CLOSED', 'OPEN')).toBe(false);
    expect(canMove('SETTLE', 'OPTIONS')).toBe(true);
  });
});

describe('policy', () => {
  it('limit = smaller of % of balance and the amount cap', () => {
    expect(concessionLimit(DEFAULT_PANCH_POLICY, 1100)).toBe(110);
    expect(concessionLimit({ max_discount_pct: 50, max_discount_amount: 200, allow_defer: true }, 1100)).toBe(200);
    expect(concessionLimit(DEFAULT_PANCH_POLICY, 0)).toBe(0);
  });
  it('schema bounds', () => {
    expect(PanchPolicySchema.safeParse({ max_discount_pct: 60, max_discount_amount: 10, allow_defer: true }).success).toBe(false);
    expect(PanchPolicySchema.safeParse({ max_discount_pct: 5, max_discount_amount: -1, allow_defer: true }).success).toBe(false);
    expect(PanchPolicySchema.safeParse({ max_discount_pct: 5, max_discount_amount: 300, allow_defer: false }).success).toBe(true);
  });
});

describe('claims: topic by code, numbers and dates by code', () => {
  it('fallback splits statements and labels topics', () => {
    const cl = claimsFromStatements([
      { side: 'owner', text: 'Total 1600 tay hua tha. Advance 500 diya tha' },
      { side: 'customer', text: 'Nahi, 1200 hi tay hua tha, aur silai kharab hai' },
    ]);
    expect(cl.map((c) => `${c.side}:${c.topic}`)).toEqual(['owner:total', 'owner:paid', 'customer:total', 'customer:quality']);
  });
  it('topics', () => {
    expect(topicOf('baaki 600 bacha hai')).toBe('balance');
    expect(topicOf('maine 800 de diye the')).toBe('paid');
    expect(topicOf('15 tareekh ko dena tha')).toBe('date');
    expect(topicOf('shirt tight hai')).toBe('quality');
    expect(topicOf('kuch bhi')).toBe('other');
  });
  it('amounts and dates are parsed in code', () => {
    const p = parseClaims([C('customer', 'total', 'barah sau hi tay hua tha'), C('owner', 'date', '15 tareekh bola tha'), C('owner', 'quality', 'silai 1000 baar dekhi')], REF);
    expect(p[0].amount).toBe(1200);
    expect(p[1].date).toBe('2026-12-15');
    expect(p[2].amount).toBeNull();
  });
  it('claims schema keeps side + topic + text only', () => {
    const r = PanchClaimsSchema.parse({ claims: [{ side: 'owner', topic: 'total', text: '1600', verdict: 'owner right' }] });
    expect(r.claims[0]).toEqual({ side: 'owner', topic: 'total', text: '1600' });
    expect(PanchClaimsSchema.safeParse({ claims: [{ side: 'judge', topic: 'total', text: 'x' }] }).success).toBe(false);
  });
});

describe('integrity rules', () => {
  const claims = (o: string, c: string) => parseClaims([C('owner', 'total', o), C('customer', 'total', c)], REF);
  it('record supports the owner', () => {
    const a = assess(rec(), claims('1600 tay hua', '1200 tay hua'));
    expect(a.findings[0]).toMatchObject({ topic: 'total', code: 'RECORD_SUPPORTS_OWNER', record: 1600, owner: 1600, customer: 1200 });
    expect(a.gap).toBe(400);
  });
  it('record supports the customer', () => {
    expect(assess(rec(), claims('1800 tha', '1600 tha')).findings[0].code).toBe('RECORD_SUPPORTS_CUSTOMER');
  });
  it('both match / neither match', () => {
    expect(assess(rec(), claims('1600', '1600')).findings[0].code).toBe('BOTH_MATCH');
    expect(assess(rec(), claims('1800', '1200')).findings[0].code).toBe('NEITHER_MATCH');
  });
  it('no record: quality and missing delivery date', () => {
    const a = assess(rec({ delivery_date: null }), parseClaims([C('customer', 'date', 'kal dena tha'), C('customer', 'quality', 'silai kharab')], REF));
    expect(a.findings.map((f) => `${f.topic}:${f.code}`)).toEqual(['date:NO_RECORD', 'quality:NO_RECORD']);
  });
  it('verify fail trumps everything', () => {
    const a = assess(rec({ chain_ok: false }), claims('1600', '1200'));
    expect(a.findings).toEqual([{ topic: 'record', code: 'VERIFY_FAIL', record: null, owner: null, customer: null }]);
  });
  it('paid claim gap', () => {
    const a = assess(rec(), parseClaims([C('customer', 'paid', 'maine 800 diye the'), C('owner', 'paid', '500 hi mile')], REF));
    expect(a.findings[0].code).toBe('RECORD_SUPPORTS_OWNER');
    expect(a.gap).toBe(300);
  });
});

describe('options (≤3)', () => {
  const pol = DEFAULT_PANCH_POLICY;
  it('as agreed, half-gap concession, defer', () => {
    const a = assess(rec(), parseClaims([C('owner', 'total', '1600'), C('customer', 'total', '1400')], REF));
    const o = buildOptions(rec(), a, pol);
    expect(o.map((x) => x.kind)).toEqual(['AS_AGREED', 'CONCESSION', 'DEFER']);
    expect(o[1]).toMatchObject({ amount: 100, new_balance: 1000, above_limit: false, limit: 110 });
  });
  it('a concession above the limit is flagged (needs an extra haan)', () => {
    const a = assess(rec(), parseClaims([C('owner', 'total', '1600'), C('customer', 'total', '1200')], REF));
    expect(buildOptions(rec(), a, pol)[1]).toMatchObject({ amount: 200, above_limit: true, limit: 110 });
  });
  it('no gap → goodwill concession at the limit', () => {
    expect(buildOptions(rec(), assess(rec(), []), pol)[1]).toMatchObject({ kind: 'CONCESSION', amount: 110 });
  });
  it('defer only when allowed', () => {
    expect(buildOptions(rec(), assess(rec(), []), { ...pol, allow_defer: false }).map((x) => x.kind)).toEqual(['AS_AGREED', 'CONCESSION']);
  });
  it('a failed record check offers only "later"', () => {
    const o = buildOptions(rec({ chain_ok: false }), assess(rec({ chain_ok: false }), []), { ...pol, allow_defer: false });
    expect(o.map((x) => x.kind)).toEqual(['DEFER']);
  });
  it('a concession never exceeds the balance; zero balance has no concession', () => {
    const r = rec({ balance: 50 });
    expect(buildOptions(r, assess(r, parseClaims([C('owner', 'total', '1600'), C('customer', 'total', '1000')], REF)), pol)[1].amount).toBe(50);
    expect(buildOptions(rec({ balance: 0 }), assess(rec({ balance: 0 }), []), pol).map((x) => x.kind)).toEqual(['AS_AGREED', 'DEFER']);
  });
});

describe('commands', () => {
  it('open with and without a name, 4 languages', () => {
    expect(detectPanchCommand('panch bulao')).toEqual({ kind: 'open', name: null });
    expect(detectPanchCommand('Ravi ke liye panch bulao')).toEqual({ kind: 'open', name: 'ravi' });
    expect(detectPanchCommand('Meena ke order pe panch bulao')).toEqual({ kind: 'open', name: 'meena' });
    expect(detectPanchCommand('पंच बुलाओ')).toEqual({ kind: 'open', name: null });
    expect(detectPanchCommand('ಪಂಚ್ ಕರೆಯಿರಿ')).toEqual({ kind: 'open', name: null });
    expect(detectPanchCommand('पंच बोलवा')).toEqual({ kind: 'open', name: null });
  });
  it('close, done, play, choose, yes/no', () => {
    expect(detectPanchCommand('panch band karo')).toEqual({ kind: 'close' });
    expect(detectPanchCommand('bas')).toEqual({ kind: 'done' });
    expect(detectPanchCommand('meri baat khatam')).toEqual({ kind: 'done' });
    expect(detectPanchCommand('clip sunao')).toEqual({ kind: 'play' });
    expect(detectPanchCommand('doosra')).toEqual({ kind: 'choose', index: 1 });
    expect(detectPanchCommand('option 3')).toEqual({ kind: 'choose', index: 2 });
    expect(detectPanchCommand('pehla wala')).toEqual({ kind: 'choose', index: 0 });
    expect(detectPanchCommand('haan')).toEqual({ kind: 'yes' });
    expect(detectPanchCommand('ಇಲ್ಲ')).toEqual({ kind: 'no' });
  });
  it('policy by voice', () => {
    expect(detectPanchCommand('panch chhoot seema 15 percent')).toEqual({ kind: 'policy_pct', value: 15 });
    expect(detectPanchCommand('panch seema 300 rupaye')).toEqual({ kind: 'policy_amount', value: 300 });
    expect(detectPanchCommand('panch baad mein mat karo')).toEqual({ kind: 'policy_defer', value: false });
    expect(detectPanchCommand('panch niyam dikhao')).toEqual({ kind: 'policy_show' });
  });
  it('ordinary talk is not a command', () => {
    expect(detectPanchCommand('maine 1200 hi bola tha')).toBeNull();
    expect(detectPanchCommand('panch')).toBeNull();
  });
});

describe('neutral wording', () => {
  it('no banned word in any template (jhooth/liar, jeet/haar, faisla/decision, proof, will …)', () => {
    for (const s of allPanchTemplates()) expect(s, s).not.toMatch(PANCH_BANNED);
  });
  it('the banned-word check itself catches them', () => {
    for (const w of ['jhooth', 'liar', 'jeet', 'haar', 'faisla', 'decision', 'फैसला', 'will']) expect(w).toMatch(PANCH_BANNED);
  });
  it('finding lines name the record, not a winner', () => {
    expect(findingLine('hi', { topic: 'total', code: 'RECORD_SUPPORTS_OWNER', record: 1600, owner: 1600, customer: 1200 })).toBe('Kul daam: record mein ₹1,600 hai; yeh dukaandaar ki baat se mel khata hai.');
    expect(findingLine('en', { topic: 'date', code: 'RECORD_SUPPORTS_CUSTOMER', record: '2026-12-15', owner: null, customer: '2026-12-15' })).toMatch(/^Delivery date: the record shows 15 /);
    expect(findingLine('hi', { topic: 'record', code: 'VERIFY_FAIL', record: null, owner: null, customer: null })).toMatch(/jaanch poori nahi hui/);
  });
  it('options are numbered and spoken from templates', () => {
    const o = buildOptions(rec(), assess(rec(), []), DEFAULT_PANCH_POLICY);
    expect(optionsSpeech('hi', o, 1100)).toBe('Raaste: 1. Jaisa record mein hai: baaki ₹1,100. 2. ₹110 ki chhoot: naya baaki ₹990. 3. Abhi kuch tay na karein, baad mein baat karein. Vivaad khula rahega. Kaunsa raasta? "pehla", "doosra" ya "teesra" boliye.');
    expect(optionLine('en', o[1], 1100)).toBe('₹110 off: new balance ₹990.');
    for (const l of ['hi', 'en', 'kn', 'mr']) expect(panchText(l, 'askCustomer').length).toBeGreaterThan(5);
  });
});
