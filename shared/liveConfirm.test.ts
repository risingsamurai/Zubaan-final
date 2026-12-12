import { describe, it, expect } from 'vitest';
import { decideLiveOwnerReply, containsYesPhrase } from './confirmIntent';

const T0 = 1_000_000;
const base = { intent: 'yes', pending: true, readbackSpokenAt: T0, now: T0 + 3000 };
const say = (text: string, extra: Partial<typeof base> = {}) => decideLiveOwnerReply({ ...base, ...extra, reply: text, latestTranscript: text });

describe('Gemini-only confirmation (report_owner_reply)', () => {
  it('natural yes in every enabled language → confirm', () => {
    for (const y of ['haan', 'sahi hai', 'kar do', 'correct', 'ಹೌದು', 'होय', 'ஆமா', 'హా', 'হ্যাঁ', 'हाँ जी', 'yes please', 'theek hai', 'ਹਾਂ', 'હા', 'അതെ', 'ହଁ']) {
      expect(say(y), y).toEqual({ action: 'confirm' });
      expect(containsYesPhrase(y), y).toBe(true);
    }
  });
  it('"haan par 500 nahi 600" → change', () => {
    const d = say('haan par 500 nahi 600');
    expect(d.action).toBe('change');
  });
  it('no → reject', () => {
    expect(say('nahi').action).toBe('reject');
    expect(say('ಇಲ್ಲ').action).toBe('reject');
  });
  it('silence → nothing', () => {
    expect(say('')).toEqual({ action: 'ignore', reason: 'silence' });
  });
  it('a reply after 30 s → asks again', () => {
    expect(say('haan', { now: T0 + 31_000 })).toEqual({ action: 'ask_again', reason: 'too_late' });
  });
  it('never a yes without a pending proposal, a spoken read-back, a yes phrase, or the latest transcript', () => {
    expect(say('haan', { pending: false }).action).toBe('ignore');
    expect(say('haan', { readbackSpokenAt: null as any }).action).toBe('ask_again');
    // Gemini says yes, but the owner's words have no yes phrase
    expect(decideLiveOwnerReply({ ...base, reply: 'achha dekhte hain', latestTranscript: 'achha dekhte hain' }).action).toBe('ask_again');
    // Gemini passes a reply that is not what the owner just said
    expect(decideLiveOwnerReply({ ...base, reply: 'haan', latestTranscript: 'ek minute ruko' }).action).toBe('ask_again');
    // Gemini reports "unclear" for a yes phrase: code does not upgrade it
    expect(decideLiveOwnerReply({ ...base, intent: 'unclear', reply: 'haan', latestTranscript: 'haan' }).action).toBe('ask_again');
  });
  it('hedged yes is not a yes', () => {
    expect(say('haan haan baad mein dekhenge').action).toBe('ask_again');
  });
});
