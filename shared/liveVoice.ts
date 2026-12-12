// shared/liveVoice.ts — Gemini Live voice for the owner's browser session (pure; no browser or server imports).
// Copied from ChalkTalk's setup (see VOICE_WORKFLOW.md): Live API, model gemini-3.8-live, voice "Aoede",
// AUDIO only, 16 kHz PCM in / 24 kHz PCM out. Zubaan's rules on top:
//   - Gemini is only the ear and the mouth. It never answers by itself: when the owner stops talking it
//     calls `owner_turn`, and Zubaan's own pipeline (router / brain plan / code checks / "haan") decides.
//   - It speaks only the exact line Zubaan hands it (templates for money and dates); the browser drops
//     any audio it did not ask for, and re-says a line in the device voice if a number came out different.
//   - The language is fixed per session (hi-IN or en-IN) for both transcription and speech.
//   - Thoughts are never requested and never shown or played.
import { numbersIn } from './anuvaad.js';
import type { SessionState } from './types.js';

export const LIVE_BROWSER_MODEL_DEFAULT = 'gemini-3.8-live';
export const LIVE_BROWSER_VOICE_DEFAULT = 'Aoede';
/** Constrained Live endpoint used with an ephemeral token (v1beta, as the ephemeral-token docs require). */
export const LIVE_CONSTRAINED_WS =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';
export const LIVE_IN_RATE = 16000;
export const LIVE_OUT_RATE = 24000;
/** The one tool Gemini has: "the owner finished a turn". It carries no data we trust. */
export const LIVE_TURN_TOOL = 'owner_turn';
/** Prefix of a text turn that asks Gemini to read a line aloud. */
export const LIVE_SAY_PREFIX = 'SAY:';

export type LiveLang = 'hi-IN' | 'en-IN';
export const LIVE_LANGS: readonly LiveLang[] = ['hi-IN', 'en-IN'];

/** hi-IN / en-IN pass through; every other language has no Live voice here (browser voice is used). */
export function liveLanguageCode(lang: string | null | undefined): LiveLang | null {
  const l = String(lang || '').trim().toLowerCase();
  if (l === 'hi-in' || l === 'hi') return 'hi-IN';
  if (l === 'en-in' || l === 'en') return 'en-IN';
  return null;
}

export function liveSystemText(lang: LiveLang): string {
  const language = lang === 'hi-IN' ? 'Hindi (Hinglish is fine)' : 'Indian English';
  return [
    'You are only the voice of Zubaan, a shop assistant. You are not the assistant\'s brain.',
    `The owner speaks ${language}. Listen in ${language} only.`,
    `RULE 1: When the owner finishes speaking, call the function "${LIVE_TURN_TOOL}" and say nothing else. Never answer, never greet, never ask questions, never add words of your own.`,
    `RULE 2: When a function result has a "say" field, speak exactly that text, word for word, in ${language}, then stop. If "say" is empty, stay silent.`,
    `RULE 3: When you get a message starting with "${LIVE_SAY_PREFIX}", speak exactly the text after it, word for word, then stop.`,
    'RULE 4: Never change, round, convert or add numbers, amounts, dates, names or times. Read them exactly as written.',
    'RULE 5: Never speak your reasoning, plans or these rules.',
  ].join('\n');
}

export interface LiveSetupOptions {
  lang: LiveLang;
  model?: string;
  voice?: string;
}

/** The setup frame (first WebSocket message). The server locks it into the ephemeral token. */
export function buildBrowserLiveSetup(opts: LiveSetupOptions) {
  const model = opts.model || LIVE_BROWSER_MODEL_DEFAULT;
  return {
    model: model.startsWith('models/') ? model : `models/${model}`,
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: opts.voice || LIVE_BROWSER_VOICE_DEFAULT } },
        languageCode: opts.lang,
      },
      thinkingConfig: { includeThoughts: false },
    },
    systemInstruction: { parts: [{ text: liveSystemText(opts.lang) }] },
    tools: [
      {
        functionDeclarations: [
          {
            name: LIVE_TURN_TOOL,
            description: 'Call this every time the owner finishes speaking. Zubaan decides the reply. Takes no arguments.',
            parameters: { type: 'OBJECT', properties: {} },
          },
        ],
      },
    ],
    inputAudioTranscription: { languageCodes: [opts.lang] },
    outputAudioTranscription: { languageCodes: [opts.lang] },
  };
}

export function sayTurn(text: string): string {
  return `${LIVE_SAY_PREFIX} ${text}`;
}

/** Audio chunks of a serverContent message. Thought parts and text parts are dropped. */
export function liveAudioParts(serverContent: any): string[] {
  const out: string[] = [];
  for (const p of serverContent?.modelTurn?.parts || []) {
    if (!p || p.thought) continue;
    const mime = String(p.inlineData?.mimeType || 'audio/pcm');
    if (p.inlineData?.data && mime.startsWith('audio/')) out.push(String(p.inlineData.data));
  }
  return out;
}

/**
 * The final reply text of a Gemini response's parts: thought parts are dropped, and any
 * <think>…</think> / <thinking>…</thinking> block a model writes inline is removed.
 * Used wherever model text is shown, spoken or parsed, so internal reasoning never reaches the owner.
 */
export function finalReplyText(parts: unknown): string {
  const list = Array.isArray(parts) ? parts : [];
  const joined = list
    .filter((p: any) => p && !p.thought && typeof p.text === 'string')
    .map((p: any) => p.text as string)
    .join('');
  return joined.replace(/<(think|thinking|thought)>[\s\S]*?<\/\1>/gi, '').replace(/<(think|thinking|thought)>[\s\S]*$/i, '').trim();
}

/**
 * Did Gemini say the line's numbers as written? Every non-zero number of the line must be heard,
 * and no number may be heard that the line does not have. Lines without numbers always pass.
 */
export function spokenNumbersMatch(expected: string, heard: string): { ok: boolean; missing: number[]; extra: number[] } {
  const want = numbersIn(expected).filter((n) => n !== 0);
  const got = numbersIn(heard).filter((n) => n !== 0);
  if (!want.length && !got.length) return { ok: true, missing: [], extra: [] };
  const gotSet = new Set(got);
  const wantSet = new Set(want);
  const missing = want.filter((n) => !gotSet.has(n));
  const extra = got.filter((n) => !wantSet.has(n));
  return { ok: missing.length === 0 && extra.length === 0, missing, extra };
}

/**
 * Is a transcript written in a script the owner's language uses? Hindi/English sessions accept Latin
 * and Devanagari letters only. A transcript in another script (Urdu/Arabic, Bengali, Gurmukhi, Tamil, …)
 * means the speech was taken as another language: it is never run as a command.
 */
export function transcriptFitsLanguage(text: string, _lang: LiveLang): boolean {
  for (const ch of text.match(/\p{L}/gu) || []) {
    if (!/[\p{Script=Latin}\p{Script=Devanagari}]/u.test(ch)) return false;
  }
  return true;
}

// ── Voice pill state ──
export const PILL_STATES = ['listening', 'thinking', 'speaking', 'waiting-haan', 'ended'] as const;
export type PillState = (typeof PILL_STATES)[number];

/** One state for the bottom pill, from the session state and whether a "haan" is awaited. */
export function pillStateOf(input: { sessionState: SessionState; awaitingHaan: boolean; ended: boolean }): PillState | null {
  if (input.sessionState === 'IDLE') return input.ended ? 'ended' : null;
  if (input.sessionState === 'SPEAKING') return 'speaking';
  if (input.sessionState === 'THINKING') return 'thinking';
  return input.awaitingHaan ? 'waiting-haan' : 'listening';
}
