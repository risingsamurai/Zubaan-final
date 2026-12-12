// server/providers/geminiJson.ts — one structured-output call through the model router (fallback chain + breaker).
// Used by the counter interpreter (text), voice notes (audio input) and Bill Jaanch (image input). The model only
// extracts or translates; every number it returns is checked or recomputed by code by the caller.
// Docs (checked Dec 2026): structured output https://ai.google.dev/gemini-api/docs/structured-output (generationConfig
// responseMimeType + responseSchema); audio and image input as inlineData parts on generateContent.
// The API key never leaves the server; prompts, audio and images are never logged.
import { finalReplyText } from '@zubaan/shared';
import { modelChain, reportModel, type ModelTask } from './modelRouter.js';

const base = () => process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com/v1beta';

export type GeminiJsonCode = 'NO_KEY' | 'TIMEOUT' | 'RATE_LIMIT' | 'UPSTREAM' | 'BAD_REPLY' | 'CANCELLED';
export type GeminiJsonResult<T> = { ok: true; data: T; model: string; ms: number; tried: string[] } | { ok: false; code: GeminiJsonCode; status?: number; tried: string[] };

export interface GeminiJsonRequest {
  task: Exclude<ModelTask, 'live' | 'embed'>;
  system: string;
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  schema: Record<string, unknown>;
  maxOutputTokens?: number;
  timeoutMs?: number;
  /** try at most this many models of the chain (default: all) */
  maxModels?: number;
  /** checks the parsed reply; false → BAD_REPLY and the next model is tried */
  validate?: (data: unknown) => boolean;
  /** waits before retrying the SAME model after a 503/429 (default 1 s, 2 s, 4 s; env GEMINI_RETRY_DELAYS_MS="1000,2000,4000", "" = no retry) */
  retryDelaysMs?: number[];
  /** progress for the client: 'trying' a model, 'busy' (retrying after 503/429), 'next' model */
  onProgress?: (p: { state: 'trying' | 'busy' | 'next'; model: string; attempt: number; status?: number }) => void;
  /** the caller's cancel: stops waiting and returns code CANCELLED */
  signal?: AbortSignal;
}

export function retryDelays(req?: { retryDelaysMs?: number[] }): number[] {
  if (req?.retryDelaysMs) return req.retryDelaysMs;
  const env = process.env.GEMINI_RETRY_DELAYS_MS;
  if (env === undefined) return [1000, 2000, 4000];
  return env.split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n >= 0);
}

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((res) => {
  if (signal?.aborted) return res();
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); res(); }, { once: true });
});

/** Try each model of the task's chain in order until one answers with JSON that passes validate(). */
export async function geminiJson<T = unknown>(req: GeminiJsonRequest, fetchImpl: typeof fetch = fetch): Promise<GeminiJsonResult<T>> {
  const key = process.env.GEMINI_API_KEY;
  const tried: string[] = [];
  if (!key) return { ok: false, code: 'NO_KEY', tried };
  let last: { code: GeminiJsonCode; status?: number } = { code: 'UPSTREAM' };
  const delays = retryDelays(req);
  const models = modelChain(req.task).slice(0, req.maxModels || 99);
  for (let mi = 0; mi < models.length; mi++) {
    const model = models[mi];
    tried.push(model);
    for (let attempt = 0; ; attempt++) {
      if (req.signal?.aborted) return { ok: false, code: 'CANCELLED', tried };
      req.onProgress?.({ state: attempt ? 'busy' : mi ? 'next' : 'trying', model, attempt });
      const r = await callOnce<T>(model, key, req, fetchImpl);
      if (r.ok) return { ok: true, data: r.data, model, ms: r.ms, tried };
      if (req.signal?.aborted) return { ok: false, code: 'CANCELLED', tried };
      last = { code: r.code, status: r.status };
      const busy = r.status === 503 || r.status === 429;
      if (busy && attempt < delays.length) {
        req.onProgress?.({ state: 'busy', model, attempt: attempt + 1, status: r.status });
        await wait(delays[attempt], req.signal);
        continue;
      }
      // one breaker report per model (after its retries), so a 429 still pauses it at once
      reportModel(model, false, r.status || 0, r.ms);
      break;
    }
  }
  return { ok: false, ...last, tried };
}

type Once<T> = { ok: true; data: T; ms: number } | { ok: false; code: GeminiJsonCode; status?: number; ms: number };

async function callOnce<T>(model: string, key: string, req: GeminiJsonRequest, fetchImpl: typeof fetch): Promise<Once<T>> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), req.timeoutMs || 20000);
    const onCancel = () => ctrl.abort();
    req.signal?.addEventListener('abort', onCancel, { once: true });
    const t0 = Date.now();
    try {
      const r = await fetchImpl(`${base()}/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: 'user', parts: req.parts }],
          generationConfig: { temperature: 0, maxOutputTokens: req.maxOutputTokens || 2000, responseMimeType: 'application/json', responseSchema: req.schema },
        }),
        signal: ctrl.signal,
      });
      const ms = Date.now() - t0;
      if (!r.ok) return { ok: false, code: r.status === 429 ? 'RATE_LIMIT' : 'UPSTREAM', status: r.status, ms };
      const j = (await r.json()) as any;
      let data: unknown;
      try { data = JSON.parse(finalReplyText(j?.candidates?.[0]?.content?.parts)); } catch { return { ok: false, code: 'BAD_REPLY', ms }; }
      if (req.validate && !req.validate(data)) return { ok: false, code: 'BAD_REPLY', ms };
      reportModel(model, true, 200, ms);
      return { ok: true, data: data as T, ms };
    } catch (e: any) {
      return { ok: false, code: req.signal?.aborted ? 'CANCELLED' : e?.name === 'AbortError' ? 'TIMEOUT' : 'UPSTREAM', ms: Date.now() - t0 };
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener('abort', onCancel);
    }
}
