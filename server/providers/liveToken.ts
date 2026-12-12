// server/providers/liveToken.ts — ephemeral tokens for the browser's Gemini Live voice.
// The GEMINI_API_KEY never leaves the server: the browser gets a single-use token (1 minute to open
// the session, 30 minutes to use it) whose setup is locked here (model, voice, language, the one
// owner_turn tool, the "only say what Zubaan hands you" instruction). Docs (checked Dec 2026):
// https://ai.google.dev/gemini-api/docs/live-api/ephemeral-tokens — POST v1beta/auth_tokens with
// x-goog-api-key; the token is the response "name"; the browser passes it as access_token to
// BidiGenerateContentConstrained.
import { buildBrowserLiveSetup, buildCommandLiveSetup, liveCmdLang, liveVadFromEnv, APP_UNDERSTOOD_LANGS, liveLanguageCode, LIVE_BROWSER_MODEL_DEFAULT, LIVE_BROWSER_VOICE_DEFAULT, LIVE_CONSTRAINED_WS } from '@zubaan/shared';
import { reportModel } from './modelRouter.js';
import { commandLiveSystemText } from './brain-prompt.js';
import { voiceMode } from '../voiceMode.js';

export const LIVE_TOKEN_URL_DEFAULT = 'https://generativelanguage.googleapis.com/v1beta/auth_tokens';
const TIMEOUT_MS = Math.max(3000, Math.min(20000, Number(process.env.GEMINI_LIVE_TOKEN_TIMEOUT_MS) || 12000)); // auth_tokens took 4.2 s for an empty request on 11 Dec 2026

export type LiveTokenResult =
  | { ok: true; token: string; model: string; voice: string; lang: string; wsUrl: string; setup: ReturnType<typeof buildBrowserLiveSetup> | ReturnType<typeof buildCommandLiveSetup>; expiresAt: string; mode: 'voice' | 'command'; reply?: string }
  | { ok: false; status: number; code: string; message: string; next_step: string };

export function browserLiveModel(env: NodeJS.ProcessEnv = process.env): string {
  return env.GEMINI_BROWSER_LIVE_MODEL || LIVE_BROWSER_MODEL_DEFAULT;
}
export function browserLiveVoice(env: NodeJS.ProcessEnv = process.env): string {
  return env.GEMINI_BROWSER_LIVE_VOICE || LIVE_BROWSER_VOICE_DEFAULT;
}

/** live-token `also`: codes from the Command Center language list only (liveCmdLang), at most 2. */
export function alsoLangs(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const out: string[] = [];
  for (const c of x) {
    const l = typeof c === 'string' ? liveCmdLang(c) : null;
    if (l && !out.includes(l.code)) out.push(l.code);
    if (out.length >= 2) break;
  }
  return out;
}

export async function mintLiveToken(
  langIn: unknown,
  opts: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; now?: Date; mode?: 'voice' | 'command'; reply?: unknown; resumeHandle?: unknown; also?: unknown } = {},
): Promise<LiveTokenResult> {
  const env = opts.env || process.env;
  const doFetch = opts.fetchImpl || fetch;
  const mode = opts.mode === 'command' ? 'command' : 'voice';
  // Command Center: any language the Live docs list (shared/commandLive.ts); the owner's voice session: hi/en.
  const cmdIn = mode === 'command' ? liveCmdLang(typeof langIn === 'string' ? langIn : '') : null;
  const cmdReply = mode === 'command' ? (liveCmdLang(typeof opts.reply === 'string' ? opts.reply : '') || cmdIn) : null;
  const lang = mode === 'command' ? (cmdIn ? cmdIn.code : null) : liveLanguageCode(typeof langIn === 'string' ? langIn : '');
  if (!lang) {
    return { ok: false, status: 400, code: 'LIVE_LANG_UNSUPPORTED', message: mode === 'command' ? 'This language is not in the Command Center list (shared/commandLive.ts).' : 'The Gemini voice is set up for Hindi and English only.', next_step: 'The browser voice is used for this language.' };
  }
  const key = env.GEMINI_API_KEY;
  if (!key) {
    return { ok: false, status: 503, code: 'LIVE_NO_KEY', message: 'No GEMINI_API_KEY on the server.', next_step: 'The browser voice is used. Add GEMINI_API_KEY to the server .env for the Gemini voice.' };
  }
  const model = browserLiveModel(env);
  const voice = browserLiveVoice(env);
  const handle = typeof opts.resumeHandle === 'string' && /^[\w\-./=+]{1,512}$/.test(opts.resumeHandle) ? opts.resumeHandle : null;
  // the interpreter's customer language(s): input transcription only, command mode only, Gemini-only mode only
  const also = mode === 'command' ? alsoLangs(opts.also) : [];
  const understand = voiceMode(env) === 'gemini_only' ? [...new Set([...APP_UNDERSTOOD_LANGS, ...also])] : undefined;
  const setup = mode === 'command'
    ? buildCommandLiveSetup({ model, voice, input: cmdIn!.code, reply: cmdReply!.code, systemText: commandLiveSystemText(cmdReply!.name), resumeHandle: handle, vad: liveVadFromEnv(env), asyncReads: env.LIVE_ASYNC_READS !== '0', understand })
    : buildBrowserLiveSetup({ lang: lang as 'hi-IN' | 'en-IN', model, voice });
  const now = opts.now || new Date();
  const expiresAt = new Date(now.getTime() + 30 * 60_000).toISOString();
  const body = {
    uses: 1,
    expireTime: expiresAt,
    newSessionExpireTime: new Date(now.getTime() + 60_000).toISOString(),
    bidiGenerateContentSetup: setup,
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const t0 = Date.now();
  try {
    const r = await doFetch(env.GEMINI_LIVE_TOKEN_URL || LIVE_TOKEN_URL_DEFAULT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    reportModel(model, r.ok, r.status, Date.now() - t0); // token mint per Live model (counts for /voice-test)
    if (!r.ok) {
      return { ok: false, status: 502, code: r.status === 429 ? 'LIVE_RATE_LIMIT' : 'LIVE_TOKEN_FAILED', message: `Gemini did not issue a voice token (HTTP ${r.status}).`, next_step: 'The browser voice is used for now. Check the key and quota.' };
    }
    const j = (await r.json()) as any;
    const token = typeof j?.name === 'string' ? j.name : '';
    if (!token) {
      return { ok: false, status: 502, code: 'LIVE_TOKEN_EMPTY', message: 'Gemini answered without a token.', next_step: 'The browser voice is used for now.' };
    }
    return { ok: true, token, model, voice, lang, wsUrl: env.GEMINI_BROWSER_LIVE_WS || LIVE_CONSTRAINED_WS, setup, expiresAt, mode, ...(cmdReply ? { reply: cmdReply.code } : {}) };
  } catch (e: any) {
    reportModel(model, false, 0, Date.now() - t0);
    console.warn('[live-token] fetch failed:', e?.name, e?.cause?.code || '', String(e?.cause?.message || e?.message || '').slice(0, 120));
    return { ok: false, status: 502, code: e?.name === 'AbortError' ? 'LIVE_TOKEN_TIMEOUT' : 'LIVE_TOKEN_NETWORK', message: 'Could not reach Gemini for a voice token.', next_step: 'The browser voice is used for now. Check the internet connection.' };
  } finally {
    clearTimeout(timer);
  }
}
