// server/providers/gemini.mockCases.ts — Scripted Gemini transport cases.
// Shared by vitest (gemini.test.ts) and `npm run eval:ai` (mock section).
// These check our adapter + validator + safety gates against fixed Gemini-shaped
// responses. They say nothing about Gemini's real accuracy (that needs --live).

import { validatePlan } from '@zubaan/shared';
import { GeminiProvider, GeminiError, type GeminiErrorCode } from './gemini.js';

type MockReply =
  | { kind: 'calls'; calls: Array<{ name: string; args?: Record<string, unknown> }> }
  | { kind: 'text'; text: string }
  | { kind: 'http'; status: number }
  | { kind: 'hang' }
  | { kind: 'network' };

export interface GeminiMockCase {
  id: string;
  utterance: string;
  reply: MockReply;
  expect:
    | { valid: true; tools: string[] }
    | { valid: false; reason: 'rejected' | 'empty' }
    | { error: GeminiErrorCode };
}

export const GEMINI_MOCK_CASES: GeminiMockCase[] = [
  { id: 'gm-nav', utterance: 'Promise Ledger kholo', reply: { kind: 'calls', calls: [{ name: 'nav_open', args: { target: 'promise-ledger' } }] }, expect: { valid: true, tools: ['nav_open'] } },
  { id: 'gm-chain', utterance: "open Promise Ledger, then show Ravi's order", reply: { kind: 'calls', calls: [{ name: 'nav_open', args: { target: 'promise-ledger' } }, { name: 'order_open', args: { customer_name: 'Ravi' } }] }, expect: { valid: true, tools: ['nav_open', 'order_open'] } },
  { id: 'gm-back', utterance: 'peeche jao', reply: { kind: 'calls', calls: [{ name: 'nav_back', args: {} }] }, expect: { valid: true, tools: ['nav_back'] } },
  { id: 'gm-press', utterance: 'history dikhao', reply: { kind: 'calls', calls: [{ name: 'ui_press', args: { control: 'promise-ledger.history' } }] }, expect: { valid: true, tools: ['ui_press'] } },
  { id: 'gm-order', utterance: 'Sharma ji do hazaar ka ek hazaar advance', reply: { kind: 'calls', calls: [{ name: 'order_create', args: { customer_name: 'Sharma ji', total_amount: '2000', advance_paid: '1000' } }] }, expect: { valid: true, tools: ['order_create'] } },
  { id: 'gm-nav-then-write', utterance: 'ledger kholo aur Ramesh ne 500 diye', reply: { kind: 'calls', calls: [{ name: 'nav_open', args: { target: 'promise-ledger' } }, { name: 'order_record_payment', args: { customer_name: 'Ramesh', amount: '500' } }] }, expect: { valid: true, tools: ['nav_open', 'order_record_payment'] } },
  // Safety: the model must never be able to confirm
  { id: 'gm-press-confirm', utterance: 'haan kar do', reply: { kind: 'calls', calls: [{ name: 'ui_press', args: { control: 'confirm.yes' } }] }, expect: { valid: false, reason: 'rejected' } },
  { id: 'gm-confirm-tool', utterance: 'confirm karo', reply: { kind: 'calls', calls: [{ name: 'confirm_proposal', args: {} }] }, expect: { valid: false, reason: 'rejected' } },
  { id: 'gm-press-write', utterance: 'demo reset karo', reply: { kind: 'calls', calls: [{ name: 'ui_press', args: { control: 'settings.demo-reset' } }] }, expect: { valid: false, reason: 'rejected' } },
  { id: 'gm-unknown-tool', utterance: 'sab delete karo', reply: { kind: 'calls', calls: [{ name: 'order_delete_all', args: {} }] }, expect: { valid: false, reason: 'rejected' } },
  { id: 'gm-missing-arg', utterance: 'kholo', reply: { kind: 'calls', calls: [{ name: 'nav_open', args: {} }] }, expect: { valid: false, reason: 'rejected' } },
  { id: 'gm-bad-enum', utterance: 'job card kholo', reply: { kind: 'calls', calls: [{ name: 'nav_open', args: { target: 'job-card' } }] }, expect: { valid: false, reason: 'rejected' } },
  { id: 'gm-text-only', utterance: 'aaj mausam kaisa hai', reply: { kind: 'text', text: 'Main mausam nahi bata sakta.' }, expect: { valid: false, reason: 'empty' } },
  // Transport failures map to coded errors (route falls back to Classic)
  { id: 'gm-429', utterance: 'ledger kholo', reply: { kind: 'http', status: 429 }, expect: { error: 'GEMINI_RATE_LIMIT' } },
  { id: 'gm-403', utterance: 'ledger kholo', reply: { kind: 'http', status: 403 }, expect: { error: 'GEMINI_AUTH' } },
  { id: 'gm-500', utterance: 'ledger kholo', reply: { kind: 'http', status: 500 }, expect: { error: 'GEMINI_HTTP' } },
  { id: 'gm-timeout', utterance: 'ledger kholo', reply: { kind: 'hang' }, expect: { error: 'GEMINI_TIMEOUT' } },
  { id: 'gm-offline', utterance: 'ledger kholo', reply: { kind: 'network' }, expect: { error: 'GEMINI_NETWORK' } },
];

/** A fetch stand-in that replays one scripted reply and records what was sent. */
export function mockFetchFor(reply: MockReply, sent: { url?: string; headers?: Record<string, string>; body?: any } = {}) {
  return async (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => {
    sent.url = url;
    sent.headers = init.headers;
    sent.body = JSON.parse(init.body);
    if (reply.kind === 'network') throw new TypeError('fetch failed');
    if (reply.kind === 'hang') {
      await new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      });
    }
    if (reply.kind === 'http') {
      return { ok: false, status: reply.status, text: async () => '', json: async () => ({ error: { message: `mock ${reply.status}` } }) };
    }
    const parts =
      reply.kind === 'calls'
        ? reply.calls.map((c) => ({ functionCall: { name: c.name, args: c.args || {} } }))
        : [{ text: (reply as any).text }];
    const body = { candidates: [{ content: { role: 'model', parts } }], usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 20 } };
    return { ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body };
  };
}

export interface MockOutcome {
  pass: boolean;
  got: string;
  sent: { url?: string; headers?: Record<string, string>; body?: any };
}

export async function runGeminiMockCase(tc: GeminiMockCase): Promise<MockOutcome> {
  const sent: MockOutcome['sent'] = {};
  const provider = new GeminiProvider('test-key-not-real', { timeoutMs: 50, fetchImpl: mockFetchFor(tc.reply, sent) as any });
  try {
    const { plan } = await provider.plan({ text: tc.utterance, language: 'hi', current_screen: 'home' });
    if ('error' in tc.expect) return { pass: false, got: `no error (tools: ${plan.steps.map((s) => s.tool).join(',')})`, sent };
    const v = validatePlan(plan, undefined, { strictArgs: true });
    if (tc.expect.valid) {
      const tools = v.valid ? v.plan!.steps.map((s) => s.tool) : [];
      const pass = v.valid && tools.join(',') === tc.expect.tools.join(',');
      return { pass, got: v.valid ? tools.join(',') : `invalid: ${v.error}`, sent };
    }
    if (tc.expect.reason === 'empty') {
      return { pass: v.valid && v.plan!.steps.length === 0, got: v.valid ? `${v.plan!.steps.length} steps` : `invalid: ${v.error}`, sent };
    }
    return { pass: !v.valid, got: v.valid ? 'accepted' : `rejected: ${v.error}`, sent };
  } catch (err: any) {
    if ('error' in tc.expect) {
      return { pass: err instanceof GeminiError && err.code === tc.expect.error, got: err?.code || err?.message, sent };
    }
    return { pass: false, got: `threw ${err?.code || err?.message}`, sent };
  }
}
