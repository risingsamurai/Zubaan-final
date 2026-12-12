// server/providers/gemini.ts — Gemini brain adapter using native function calling.
//
// Safety contract (see README "Gemini brain"):
//  - Gemini only PICKS tools + args. Code validates (zod + registry), resolves
//    names/numbers/dates and executes. Writes become proposals needing "haan".
//  - The API key is sent only in the x-goog-api-key header, never in a URL,
//    log line or error message.
//  - Only the owner's own command and minimal screen context are sent:
//    utterance, current screen, UI language, today's date. No customer names,
//    phones, amounts, clips or customer-link data.

import { getGeminiFunctionDeclarations, type Plan } from '@zubaan/shared';
import type { ContextPack, LlmAdapter, LlmPlanResult } from './llm.js';

export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_DEFAULT_TIMEOUT_MS = 5000; // max(3000, p90 + 500) capped at 5000: probe p90 7587 ms (20 real requests, 10 Dec)
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export type GeminiErrorCode =
  | 'GEMINI_NO_KEY'
  | 'GEMINI_TIMEOUT'
  | 'GEMINI_RATE_LIMIT'
  | 'GEMINI_AUTH'
  | 'GEMINI_HTTP'
  | 'GEMINI_NETWORK'
  | 'GEMINI_BAD_RESPONSE';

const NEXT_STEP: Record<GeminiErrorCode, string> = {
  GEMINI_NO_KEY: 'Add GEMINI_API_KEY to the server .env file and restart, or use Classic mode.',
  GEMINI_TIMEOUT: 'Classic mode handled this command. Check the network; Gemini is retried on the next command.',
  GEMINI_RATE_LIMIT: 'Free-tier quota reached. Classic mode is active; wait a minute or check limits in AI Studio.',
  GEMINI_AUTH: 'The Gemini key was rejected. Replace GEMINI_API_KEY in the server .env file.',
  GEMINI_HTTP: 'Classic mode handled this command. Check the server log for the Gemini status code.',
  GEMINI_NETWORK: 'No connection to Gemini. Classic mode is active and works offline.',
  GEMINI_BAD_RESPONSE: 'Gemini replied in an unexpected format. Classic mode handled this command.',
};

export class GeminiError extends Error {
  code: GeminiErrorCode;
  nextStep: string;
  status?: number;
  constructor(code: GeminiErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.status = status;
    this.nextStep = NEXT_STEP[code];
  }
}

export const GEMINI_SYSTEM_PROMPT = `You are the voice controller of Zubaan, an app for small shop owners in India.
The owner speaks in Hindi, English, Hinglish, Kannada or Marathi (ui_language is the screen language). Turn each command into function calls.

Rules:
- Call one function per action. A command often contains SEVERAL actions joined by "phir", "aur", "uske baad", "then", "and", or a comma.
  You MUST return one function call for EVERY action, in spoken order, all in the same response. Never stop after the first one.
  Examples:
    "Promise Ledger kholo, phir FutureSight dikhao" -> nav_open(promise-ledger), nav_open(futuresight)
    "Promise Ledger kholo, phir pehla order kholo" -> nav_open(promise-ledger), order_open(ordinal "pehla")
    "ChainMind kholo aur uske baad Daily Hisaab dikhao" -> nav_open(chainmind), nav_open(daily-hisaab)
    "Sharma ji ka order kholo aur verify karo" -> order_open(customer_name "Sharma ji"), ui_press(promise-ledger.verify)
- Only call the functions provided. If nothing fits, call no function.
- You can never confirm, reject or save anything. Write functions only create a draft that the owner confirms by saying "haan" themselves.
- Copy names exactly as spoken. Copy amounts as digits exactly as spoken ("do hazaar" -> "2000"); never calculate totals or balances.
- Never convert dates: pass the spoken date words as the *_phrase argument ("4 din baad", "Friday tak").
- Navigation: use nav_open with a module id, nav_back for "peeche/back", order_open for a specific customer's order.
- To press a visible button use ui_press with its control id.`;

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
}>;

export interface GeminiProviderOptions {
  model?: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

/** The only fields of the context pack that leave the server. */
export function buildGeminiUserTurn(contextPack: ContextPack): string {
  return JSON.stringify({
    utterance: contextPack.text,
    current_screen: contextPack.current_screen || 'home',
    ui_language: contextPack.language || 'hi',
    today: contextPack.now ? `${contextPack.now.iso.slice(0, 10)} (${contextPack.now.weekday})` : undefined,
    draft_waiting_for_haan: Boolean(contextPack.pending_proposal),
  });
}

export function buildGeminiRequestBody(contextPack: ContextPack) {
  return {
    systemInstruction: { parts: [{ text: GEMINI_SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: buildGeminiUserTurn(contextPack) }] }],
    tools: [{ functionDeclarations: getGeminiFunctionDeclarations() }],
    toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
    generationConfig: { temperature: 0, maxOutputTokens: 512 },
  };
}

/** Convert a generateContent response into a Plan (steps in call order). */
export function geminiResponseToPlan(json: any, language: string): Plan {
  const candidate = json?.candidates?.[0];
  if (!candidate) {
    const reason = json?.promptFeedback?.blockReason;
    throw new GeminiError('GEMINI_BAD_RESPONSE', reason ? `Gemini blocked the prompt (${reason})` : 'Gemini returned no candidates');
  }
  const parts: any[] = candidate.content?.parts || [];
  const steps = parts
    .filter((p) => p && p.functionCall && typeof p.functionCall.name === 'string')
    .map((p) => ({
      tool: p.functionCall.name as string,
      args: (p.functionCall.args && typeof p.functionCall.args === 'object' ? p.functionCall.args : {}) as Record<string, unknown>,
      confidence: 1,
    }));
  return {
    language,
    steps,
    needs_clarification: null,
    reply_hint: '', // spoken text always comes from i18n templates or DB-backed code, never from the model
  };
}

export class GeminiProvider implements LlmAdapter {
  name = 'gemini';
  model: string;
  private apiKey: string;
  private timeoutMs: number;
  private fetchImpl: FetchLike;

  constructor(apiKey: string, options: GeminiProviderOptions = {}) {
    this.apiKey = apiKey;
    this.model = options.model || GEMINI_DEFAULT_MODEL;
    this.timeoutMs = options.timeoutMs ?? GEMINI_DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl || (globalThis.fetch as unknown as FetchLike);
  }

  async plan(contextPack: ContextPack): Promise<LlmPlanResult> {
    if (!this.apiKey) throw new GeminiError('GEMINI_NO_KEY', 'GEMINI_API_KEY is not set');
    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let resp;
    try {
      resp = await this.fetchImpl(`${process.env.GEMINI_API_BASE || GEMINI_BASE_URL}/models/${encodeURIComponent(this.model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
        body: JSON.stringify(buildGeminiRequestBody(contextPack)),
        signal: controller.signal,
      });
    } catch (err: any) {
      clearTimeout(timer);
      if (controller.signal.aborted || err?.name === 'AbortError') {
        throw new GeminiError('GEMINI_TIMEOUT', `Gemini did not answer within ${this.timeoutMs} ms`);
      }
      throw new GeminiError('GEMINI_NETWORK', 'Could not reach Gemini');
    }

    let json: any;
    try {
      if (!resp.ok) {
        const status = resp.status;
        // Keep only Google's short error message; never echo request data
        let detail = '';
        try {
          detail = String((await resp.json())?.error?.message || '').slice(0, 160);
        } catch { /* ignore */ }
        if (status === 429) throw new GeminiError('GEMINI_RATE_LIMIT', `Gemini quota exceeded (429)${detail ? `: ${detail}` : ''}`, status);
        if (status === 401 || status === 403) throw new GeminiError('GEMINI_AUTH', `Gemini rejected the key (${status})`, status);
        throw new GeminiError('GEMINI_HTTP', `Gemini returned HTTP ${status}${detail ? `: ${detail}` : ''}`, status);
      }
      json = await resp.json();
    } catch (err: any) {
      if (err instanceof GeminiError) throw err;
      if (controller.signal.aborted) throw new GeminiError('GEMINI_TIMEOUT', `Gemini did not answer within ${this.timeoutMs} ms`);
      throw new GeminiError('GEMINI_BAD_RESPONSE', 'Gemini response was not valid JSON');
    } finally {
      clearTimeout(timer);
    }

    const plan = geminiResponseToPlan(json, contextPack.language || 'hi');
    return {
      plan,
      telemetry: {
        provider: this.name,
        model: this.model,
        latency_ms: Date.now() - start,
        input_tokens: json?.usageMetadata?.promptTokenCount,
        output_tokens: json?.usageMetadata?.candidatesTokenCount,
      },
    };
  }
}

/**
 * Opens the connection to Gemini once at startup (model metadata GET, no tokens used),
 * so the owner's first voice command does not pay TLS + cold start and hit the timeout.
 * Logs only the outcome and timing, never the key. Errors are ignored: the first
 * real command falls back to Classic as usual if Gemini is unreachable.
 */
export async function warmGemini(): Promise<void> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return;
  const model = process.env.GEMINI_BRAIN_MODEL || process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL;
  const started = Date.now();
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}`, {
      headers: { 'x-goog-api-key': key },
      signal: AbortSignal.timeout(8000),
    });
    console.log(`[brain] Gemini warm-up: HTTP ${res.status} in ${Date.now() - started} ms (${model})`);
  } catch (err: any) {
    console.warn(`[brain] Gemini warm-up failed (${err?.name || 'error'}); first command may fall back to Classic`);
  }
}

export function createGeminiFromEnv(): GeminiProvider | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const timeout = parseInt(process.env.GEMINI_TIMEOUT_MS || '', 10);
  return new GeminiProvider(key, {
    // GEMINI_BRAIN_MODEL picks the text-brain model (GEMINI_MODEL still works for older .env files)
    model: process.env.GEMINI_BRAIN_MODEL || process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : GEMINI_DEFAULT_TIMEOUT_MS,
  });
}
