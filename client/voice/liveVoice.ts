// client/voice/liveVoice.ts — the owner's Gemini Live voice in the browser (see VOICE_WORKFLOW.md).
// Same pipeline as ChalkTalk: mic -> 16 kHz Int16 PCM chunks -> realtimeInput.audio; model audio
// (24 kHz Int16 PCM) -> gapless AudioBufferSource queue; server "interrupted" -> stop the queue (barge-in);
// echo is handled by the browser's echoCancellation. Zubaan's rules on top:
//   - Connects with a single-use ephemeral token from /api/voice/live-token. No key in the browser.
//   - Gemini is the ear and the mouth only. Its transcript of the owner goes to Zubaan's own pipeline;
//     audio is played only while Zubaan has asked it to say a line. Anything else it says is dropped.
//   - If a number in what it said differs from the line, speak() reports numbersOk=false and the
//     Speaker re-says the line in the device voice.
//   - Thought parts are dropped (liveAudioParts) and model text is never shown.
import { liveAudioParts, spokenNumbersMatch, sayTurn, LIVE_TURN_TOOL, LIVE_IN_RATE, LIVE_OUT_RATE, numberGuard, isSelfEcho, transcriptFitsInput, transcriptFitsAny, liveCmdLangByLive, languageLeadIn, TOOLS_ALLOWED_WHILE_HOLDING, liveLanguageCode, type LiveLang, type CommandToolResult } from '@zubaan/shared';

import { ownerClipRing } from './ownerClip.js';

// Blindfold Mode: her voice plays about 1.5x louder; a soft limiter keeps every sample inside -1…1 (no clipping)
const outGain = () => (typeof document !== 'undefined' && (document.documentElement.dataset.access || '').split(' ').includes('blindfold') ? 1.5 : 1);
export const softLimit = (v: number) => (Math.abs(v) <= 0.8 ? v : Math.sign(v) * (0.8 + 0.2 * Math.tanh((Math.abs(v) - 0.8) / 0.2)));

/** Command Center mode: Gemini operates the app through tools (shared/commandLive.ts). */
export interface CommandModeHooks {
  /** Run one tool call in the app; resolve only when the step has really finished. */
  onToolCall: (call: { id: string; name: string; args: Record<string, unknown> }, heard: string) => Promise<CommandToolResult>;
  /** A write is waiting for the owner's yes: the owner's words go to the app's confirm path, not to Gemini's tools. */
  isHolding: () => boolean;
  /** Another listener has the floor (Panch hears both sides): her own replies are dropped and her tool calls refused;
   *  each owner turn goes to the app (onFinal); lines the app asks her to say still play. */
  isPaused?: () => boolean;
  /** The owner's words (interim and final) for the transcript; final=true at the end of a turn. */
  onOwnerLine?: (text: string, final: boolean) => void;
  /** Gemini's own transcript of what it is saying (shown as Zubaan's line; never its reasoning). */
  onModelLine?: (text: string, final: boolean) => void;
  /** Gemini said a number that is not in the code-made lines: audio was cut; say the lines in the device voice. */
  onNumberMismatch?: (lines: string[], spoken: string, extra: number[]) => void;
  /** Gemini opened its reply in the wrong language (an English lead-in before a Hindi reply): its audio was cut. */
  onWrongLanguage?: (lines: string[], spoken: string) => void;
  /** "ruko" heard while Gemini talks: audio already stopped (local, no round trip). */
  onStopHeard?: (ms: number) => void;
  /** The owner's speech was in a script the input language does not use: nothing was run. */
  onWrongScript?: (heard: string) => void;
  /** The server will close this connection soon (goAway): reconnect with the resumption handle. */
  onGoAway?: () => void;
  /** A Live turn ended: what she said, whether a guard cut it, and the code-made lines of the turn. */
  /** played = audio chunks of hers that played this turn (her output transcript can arrive after turnComplete) */
  onTurnDone?: (t: { spoken: string; flagged: boolean; lines: string[]; played?: number }) => void;
  /** Real stage times (performance.now()) of a command turn: the owner's speech ended (mic level), the last piece of
   *  her transcript of it, the tool call arriving, and her first audio chunk of the turn. */
  onStage?: (stage: 'speech-end' | 'transcript' | 'tool-call' | 'first-audio', at: number) => void;
}

export interface LiveEngineEvents {
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
  onMicLevel?: (level: number) => void;
  /** The session closed by itself after it was ready (network, time limit, server). */
  onClosed?: (reason: string) => void;
}

export interface LiveSpeakResult {
  ok: boolean;          // false: nothing was played; the caller should use the device voice
  interrupted: boolean; // the owner talked over it
  numbersOk: boolean;   // every number in the line was said as written
  heard: string;        // Gemini's own transcript of what it said (for the trace only; never shown)
}

interface PendingSay {
  text: string;
  spoken: string;
  started: boolean;
  modelDone: boolean;
  onStart?: () => void;
  resolve: (r: LiveSpeakResult) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

function base64FromBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function int16FromBase64(b64: string): Int16Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
}

/** Box-average downsample to 16 kHz, clamped to Int16 (as in ChalkTalk). */
export function downsampleTo16k(input: Float32Array, inRate: number): Int16Array {
  const ratio = inRate / LIVE_IN_RATE;
  const len = ratio <= 1 ? input.length : Math.floor(input.length / ratio);
  const out = new Int16Array(len);
  for (let i = 0; i < len; i++) {
    let v: number;
    if (ratio <= 1) v = input[i];
    else {
      const a = Math.floor(i * ratio);
      const b = Math.min(input.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = a; j < b; j++) sum += input[j];
      v = sum / Math.max(1, b - a);
    }
    const s = Math.max(-1, Math.min(1, v));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

/** "ruko", "ruko ruko", "stop", "bas": a short turn made only of stop words. */
export function isStopWords(text: string): boolean {
  const words = text.toLowerCase().replace(/[.,!?।]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 3) return false;
  return words.every((w) => /^(ruko|ruk|jao|stop|bas|karo|chup|रुको|रुक|जाओ|बस|करो|चुप)$/.test(w)) && words.some((w) => /^(ruko|ruk|stop|bas|chup|रुको|रुक|बस|चुप)$/.test(w));
}

const CONNECT_TIMEOUT_MS = 4500;
const NO_AUDIO_TIMEOUT_MS = 5000;
const TURN_REPLY_TIMEOUT_MS = 12000;

export class LiveVoiceEngine {
  public lang: LiveLang | null = null;
  /** 'voice': Gemini is the ear and the mouth only (owner_turn). 'command': Gemini calls the app's tools. */
  public mode: 'voice' | 'command' = 'voice';
  public input = '';
  public reply = '';
  /** Latest session-resumption handle (valid 2 h after the session ends, per the Live docs). */
  public resumeHandle: string | null = null;
  /** The owner's words in the current Live turn (input transcription), for the confirmation gate. */
  /** the owner's latest words (typed or transcribed): kept 30 s, not cleared when Gemini ends a turn, so a reply
   *  reported a moment after her turnComplete is still checked against what the owner really said */
  private lastOwner = { text: '', at: 0 };
  public currentHeard() { return this.turn.heard.trim() || (Date.now() - this.lastOwner.at < 30_000 ? this.lastOwner.text : ''); }
  private cmd: CommandModeHooks | null = null;
  private turn = { heard: '', spoken: '', barge: '', lines: [] as string[], tools: 0, suppressed: false, ownerSpoke: false, flagged: false, langChecked: false, langWrong: false, replyReported: false, extraAllowed: [] as string[], holdingAtStart: null as boolean | null, pausedAtStart: null as boolean | null, played: 0 };
  private toolChain: Promise<void> = Promise.resolve();
  /** stage clocks (performance.now): last mic chunk with voice, last transcript piece; her first audio of the turn sent once */
  private voiceAt = 0;
  private transcriptAt = 0;
  private stageTurnSent = false;
  private firstAudioSent = false;
  /** tools declared NON_BLOCKING in this session's setup (their response gets scheduling WHEN_IDLE) */
  private nonBlocking = new Set<string>();
  /** transcriptions dropped as her own voice coming back (self-echo) */
  public echoIgnored = 0;
  /** languages this session transcribes (Gemini-only: every enabled language); speech in another script is never run */
  private understood: string[] = [];
  private fitsUnderstood(text: string): boolean { return transcriptFitsInput(text, this.input) || transcriptFitsAny(text, this.understood); }
  public voice = '';
  public model = '';
  public lastError: string | null = null;
  /** Audio chunks Gemini sent without being asked to say anything (dropped, never played). */
  public droppedChunks = 0;
  private ws: WebSocket | null = null;
  private ready = false;
  private closing = false;
  private muted = false;
  private micStream: MediaStream | null = null;
  private inCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  private outCtx: AudioContext | null = null;
  private nextPlayTime = 0;
  private sources: AudioBufferSourceNode[] = [];
  private speechActive = false;
  private lastSpeechAt = 0;
  private heard = '';
  private pendingToolId: string | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private say: PendingSay | null = null;
  private events: LiveEngineEvents;

  constructor(events: LiveEngineEvents = {}) {
    this.events = events;
  }

  public isReady() {
    return this.ready && !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  public isSpeaking() {
    return !!this.say;
  }

  /** Open a session in this language. Resolves true once Gemini accepted the setup and the mic runs. */
  public async connect(lang: LiveLang, command?: { input: string; reply: string; hooks: CommandModeHooks; resume?: boolean; also?: string[] }): Promise<boolean> {
    this.disconnect();
    this.closing = false;
    this.lastError = null;
    this.lang = lang;
    this.mode = command ? 'command' : 'voice';
    this.cmd = command ? command.hooks : null;
    this.input = command ? command.input : '';
    this.reply = command ? command.reply : '';
    if (!command?.resume) this.resumeHandle = null;
    this.resetTurn();
    // Output context first, while the click's user activation is still fresh.
    try {
      this.outCtx = new AudioContext({ sampleRate: LIVE_OUT_RATE });
    } catch {
      try { this.outCtx = new AudioContext(); } catch { this.outCtx = null; }
    }
    try { await this.outCtx?.resume(); } catch { /* resumed on first chunk */ }

    let tok: any;
    try {
      const r = await fetch('/api/voice/live-token', { method: 'POST', signal: AbortSignal.timeout(4000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command ? { lang: command.input, mode: 'command', reply: command.reply, resume_handle: command.resume ? this.resumeHandle : undefined, ...(command.also?.length ? { also: command.also } : {}) } : { lang }) });
      tok = await r.json().catch(() => ({}));
      if (!r.ok || !tok?.token) {
        this.lastError = tok?.code || `LIVE_TOKEN_HTTP_${r.status}`;
        this.teardown();
        return false;
      }
    } catch {
      this.lastError = 'LIVE_TOKEN_NETWORK';
      this.teardown();
      return false;
    }
    if (this.closing) return false;
    this.voice = String(tok.voice || '');
    this.model = String(tok.model || '');

    const ok = await new Promise<boolean>((resolve) => {
      let settled = false;
      const settle = (v: boolean, err?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!v && err) this.lastError = err;
        resolve(v);
      };
      const timer = setTimeout(() => settle(false, 'LIVE_SETUP_TIMEOUT'), CONNECT_TIMEOUT_MS);
      let ws: WebSocket;
      try {
        ws = new WebSocket(`${tok.wsUrl}?access_token=${encodeURIComponent(tok.token)}`);
      } catch {
        settle(false, 'LIVE_WS_OPEN_FAILED');
        return;
      }
      this.ws = ws;
      // the setup's transcription languages, plus the interpreter's customer language(s) asked for with also
      this.understood = [...new Set([...((tok.setup?.inputAudioTranscription?.languageCodes || []) as string[]).map((c) => liveCmdLangByLive(c)?.code || '').filter(Boolean), ...(command?.also || [])])];
      this.nonBlocking = new Set(((tok.setup?.tools?.[0]?.functionDeclarations || []) as Array<{ name: string; behavior?: string }>).filter((d) => d.behavior === 'NON_BLOCKING').map((d) => d.name));
      ws.onopen = () => ws.send(JSON.stringify({ setup: tok.setup }));
      ws.onmessage = async (ev) => {
        let m: any;
        try {
          m = JSON.parse(typeof ev.data === 'string' ? ev.data : await (ev.data as Blob).text());
        } catch {
          return;
        }
        if (m.setupComplete) {
          this.ready = true;
          settle(true);
          return;
        }
        this.onServerMessage(m);
      };
      ws.onerror = () => settle(false, 'LIVE_WS_ERROR');
      ws.onclose = (ev) => {
        const wasReady = this.ready;
        this.ready = false;
        settle(false, `LIVE_WS_CLOSED_${ev.code}`);
        if (this.ws === ws) this.ws = null;
        this.finishSay({ ok: false });
        this.stopMic();
        if (wasReady && !this.closing) this.events.onClosed?.(`closed:${ev.code}`);
      };
    });
    if (!ok) {
      this.teardown();
      return false;
    }
    const micOk = await this.startMic();
    if (!micOk) {
      this.lastError = 'LIVE_MIC_DENIED';
      this.disconnect();
      return false;
    }
    return true;
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (m && this.speechActive) {
      this.speechActive = false;
      this.send({ realtimeInput: { audioStreamEnd: true } });
    }
    if (m) this.events.onMicLevel?.(0);
  }

  /** Ask Gemini to say exactly this line. Resolves when the audio finished, was interrupted, or failed. */
  public speak(text: string, opts: { onStart?: () => void } = {}): Promise<LiveSpeakResult> {
    if (!this.isReady() || !text.trim()) return Promise.resolve({ ok: false, interrupted: false, numbersOk: true, heard: '' });
    this.finishSay({ interrupted: true }); // a newer line replaces the current one
    this.stopPlayback();
    void this.outCtx?.resume().catch(() => {});
    return new Promise<LiveSpeakResult>((resolve) => {
      const say: PendingSay = { text, spoken: '', started: false, modelDone: false, onStart: opts.onStart, resolve, timer: null };
      this.say = say;
      // No audio at all within the limit: give up on this line (device voice says it instead).
      say.timer = setTimeout(() => { if (this.say === say && !say.started) this.finishSay({ ok: false }); }, NO_AUDIO_TIMEOUT_MS);
      if (this.pendingToolId) this.answerTurn(text);
      else this.send({ clientContent: { turns: [{ role: 'user', parts: [{ text: sayTurn(text) }] }], turnComplete: true } });
    });
  }

  /** Command mode: a typed line (or a suggestion chip) goes to Gemini as the owner's turn, like speech. */
  public sendOwnerText(text: string): boolean {
    const t = text.trim();
    if (!t || !this.isReady() || this.mode !== 'command' || !this.cmd) return false;
    if (this.say && !this.say.started) this.finishSay({ interrupted: true });
    this.stopPlayback();
    this.resetTurn();
    this.turn.heard = t;
    this.turn.holdingAtStart = this.cmd?.isHolding() ?? false;
    this.lastOwner = { text: t, at: Date.now() };
    this.turn.ownerSpoke = true;
    this.cmd.onOwnerLine?.(t, false);
    this.send({ clientContent: { turns: [{ role: 'user', parts: [{ text: t }] }], turnComplete: true } });
    return true;
  }

  /** Can the Gemini voice say a line written for this app language? */
  public acceptsSpeech(appLang: string): boolean {
    if (this.mode === 'command') return true; // Gemini speaks the reply language; lines arrive in hi/en with numbers by code
    return liveLanguageCode(appLang) === this.lang;
  }

  public stopSpeaking() {
    this.stopPlayback();
    this.finishSay({ interrupted: true });
  }

  public disconnect() {
    this.closing = true;
    this.teardown();
  }

  // ── internals ──

  private teardown() {
    this.ready = false;
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.pendingToolId = null;
    this.heard = '';
    this.finishSay({ ok: false });
    this.stopMic();
    this.stopPlayback();
    if (this.outCtx) { this.outCtx.close().catch(() => {}); this.outCtx = null; }
    if (this.ws) { try { this.ws.close(); } catch { /* closed */ } this.ws = null; }
  }

  private send(obj: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }

  private answerTurn(say: string) {
    const id = this.pendingToolId;
    if (!id) return;
    this.pendingToolId = null;
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.send({ toolResponse: { functionResponses: [{ id, name: LIVE_TURN_TOOL, response: { say } }] } });
  }

  private emitFinal() {
    const text = this.heard.trim();
    this.heard = '';
    if (text) this.events.onFinal?.(text);
    return text;
  }

  private resetTurn() {
    this.stageTurnSent = false;
    this.firstAudioSent = false;
    this.turn = { heard: '', spoken: '', barge: '', lines: [], tools: 0, suppressed: false, ownerSpoke: false, flagged: false, langChecked: false, langWrong: false, replyReported: false, extraAllowed: [] as string[], holdingAtStart: null as boolean | null, pausedAtStart: null as boolean | null, played: 0 };
  }

  private onCommandMessage(m: any) {
    const hooks = this.cmd!;
    if (m.sessionResumptionUpdate?.resumable && m.sessionResumptionUpdate?.newHandle) this.resumeHandle = String(m.sessionResumptionUpdate.newHandle);
    if (m.goAway) hooks.onGoAway?.();
    if (m.toolCall?.functionCalls) {
      ownerClipRing.close(); // the owner's command ended; the next voice is a new one
      if (!this.stageTurnSent) {
        // the first tool call of this turn: the real stage times before it (speech end from the mic, transcript, call)
        this.stageTurnSent = true;
        const now = performance.now();
        if (this.voiceAt && now - this.voiceAt < 15000) hooks.onStage?.('speech-end', this.voiceAt);
        if (this.transcriptAt && now - this.transcriptAt < 15000) hooks.onStage?.('transcript', this.transcriptAt);
        hooks.onStage?.('tool-call', now);
      }
      for (const f of m.toolCall.functionCalls) {
        const call = { id: String(f.id || ''), name: String(f.name || ''), args: (f.args && typeof f.args === 'object' ? f.args : {}) as Record<string, unknown> };
        // One call at a time, in order; the response goes out only after the app finished the step.
        this.toolChain = this.toolChain.then(async () => {
          const heard = this.turn.heard.trim();
          this.turn.tools++;
          if (call.name === 'report_owner_reply') this.turn.replyReported = true;
          let result: CommandToolResult;
          if (hooks.isPaused?.()) {
            this.turn.suppressed = true;
            this.stopPlayback();
            result = { ok: false, say: '', error: 'PAUSED_FOR_PANCH' };
          } else if (hooks.isHolding() && !(TOOLS_ALLOWED_WHILE_HOLDING as readonly string[]).includes(call.name)) {
            this.turn.suppressed = true;
            this.stopPlayback();
            result = { ok: false, say: '', error: 'WAITING_FOR_OWNER' };
          } else if (heard && this.input && !this.fitsUnderstood(heard)) {
            this.turn.suppressed = true;
            this.stopPlayback();
            hooks.onWrongScript?.(heard);
            result = { ok: false, say: '', error: 'NOT_UNDERSTOOD' };
          } else {
            try { result = await hooks.onToolCall(call, heard); } catch (e: any) { result = { ok: false, say: '', error: `APP_ERROR: ${String(e?.message || e).slice(0, 80)}` }; }
          }
          if (result.say) this.turn.lines.push(result.say);
          // read_screen: the screen's own (code-made) text may be quoted; its numbers are allowed, but never required
          const screenText = (result.data as any)?.screen_text;
          if (typeof screenText === 'string' && screenText) this.turn.extraAllowed.push(screenText);
          // a NON_BLOCKING tool (talk while acting): she says the result when her current sentence is done
          const response = this.nonBlocking.has(call.name) ? { ...result, scheduling: 'WHEN_IDLE' } : result;
          this.send({ toolResponse: { functionResponses: [{ id: call.id, name: call.name, response }] } });
        });
      }
    }
    const sc = m.serverContent;
    if (!sc) return;
    if (sc.interrupted) {
      // barge-in: the owner talked over her. Time from the server message to an empty audio queue (target < 150 ms).
      const t0 = performance.now();
      const wasPlaying = this.sources.length > 0;
      this.stopPlayback();
      this.finishSay({ interrupted: true });
      if (wasPlaying) { this.bargeStops.push(Math.round((performance.now() - t0) * 10) / 10); if (this.bargeStops.length > 50) this.bargeStops.shift(); }
    }
    // her own voice heard back through the speakers is not the owner (echo cancellation is on too)
    const echo = !!sc.inputTranscription?.text && (this.sources.length > 0 || !!this.turn.spoken) && isSelfEcho(this.turn.barge + String(sc.inputTranscription.text), this.turn.spoken.slice(-240));
    if (echo) this.echoIgnored++;
    if (sc.inputTranscription?.text && !echo) {
      const piece = String(sc.inputTranscription.text);
      // The owner talks over Zubaan: what they say from here on is checked on its own (barge-in / "ruko").
      const overSpeech = this.sources.length > 0 || !!this.turn.spoken || !!this.say?.started;
      if (overSpeech) this.turn.barge += piece;
      // A line the app asked for that has not started yet is dropped: the owner has moved on.
      if (this.say && !this.say.started) this.finishSay({ interrupted: true });
      if (this.turn.holdingAtStart == null) this.turn.holdingAtStart = hooks.isHolding();
      if (this.turn.pausedAtStart == null) this.turn.pausedAtStart = Boolean(hooks.isPaused?.());
      this.turn.heard += piece;
      this.turn.ownerSpoke = true;
      this.transcriptAt = performance.now();
      const heard = this.turn.heard.trim();
      this.lastOwner = { text: heard, at: Date.now() };
      hooks.onOwnerLine?.(heard, false);
      // "ruko" / "stop": cut the audio here, without waiting for Gemini (target < 100 ms).
      if (isStopWords(heard) || (this.turn.barge && isStopWords(this.turn.barge))) {
        const t0 = performance.now();
        this.stopPlayback();
        this.finishSay({ interrupted: true });
        this.turn.suppressed = true;
        hooks.onStopHeard?.(performance.now() - t0);
      }
    }
    const audio = liveAudioParts(sc);
    if (audio.length) {
      // Never speak first: model audio plays only in a turn the owner started (or a line the app asked for).
      if (this.say || (!this.turn.suppressed && this.turn.ownerSpoke && !hooks.isPaused?.())) {
        if (!this.say && !this.firstAudioSent) { this.firstAudioSent = true; hooks.onStage?.('first-audio', performance.now()); }
        for (const b64 of audio) this.playCommand(b64);
        if (!this.say) this.turn.played += audio.length;
      }
      else this.droppedChunks += audio.length;
    }
    if (sc.outputTranscription?.text) {
      const piece = String(sc.outputTranscription.text);
      if (this.say) this.say.spoken += piece;
      else if (!this.turn.suppressed) {
        this.turn.spoken += piece;
        hooks.onModelLine?.(this.turn.spoken.trim(), false);
        // Language guard: a non-English reply must not open in English. Cut Gemini's audio at once; the app's own
        // code-made line (already in the reply language) is said instead.
        if (!this.turn.langChecked && !this.turn.flagged) {
          const v = languageLeadIn(this.turn.spoken, this.reply, this.turn.lines);
          if (v !== 'wait') {
            this.turn.langChecked = true;
            if (v === 'wrong') {
              this.turn.flagged = true;
              this.turn.suppressed = true;
              this.stopPlayback();
              this.turn.langWrong = true; // the app's line is said when the turn completes (the tool may still be running)
            }
          }
        }
        const g = numberGuard([...this.turn.lines, ...this.turn.extraAllowed], this.turn.spoken, false, !['hi', 'en'].includes(this.reply));
        if (!g.ok && !this.turn.flagged) {
          this.turn.flagged = true;
          this.turn.suppressed = true;
          this.stopPlayback();
          hooks.onNumberMismatch?.([...this.turn.lines], this.turn.spoken, g.extra);
        }
      }
    }
    if (sc.turnComplete) {
      if (this.say && this.say.started) {
        this.say.modelDone = true;
        this.maybeFinishSay();
      }
      const t = this.turn;
      void this.toolChain.then(() => {
        if (this.turn !== t) return;
        if (!t.flagged && !t.suppressed && t.spoken.trim()) {
          const g = numberGuard([...t.lines, ...t.extraAllowed], t.spoken, !t.extraAllowed.length, !['hi', 'en'].includes(this.reply));
          if (!g.ok) { t.flagged = true; this.stopPlayback(); hooks.onNumberMismatch?.([...t.lines], t.spoken, g.extra); }
        }
        if (t.langWrong) { hooks.onWrongLanguage?.([...t.lines], t.spoken); if (t.lines.length) hooks.onModelLine?.(t.lines.join(' '), true); }
        else if (t.spoken.trim()) hooks.onModelLine?.(t.spoken.trim(), true);
        hooks.onTurnDone?.({ spoken: t.spoken, flagged: t.flagged || t.suppressed, lines: [...t.lines], played: t.played });
        const heard = t.heard.trim();
        if (heard) {
          hooks.onOwnerLine?.(heard, true);
          // The app's own paths: a reply to a pending write, a turn Gemini did not act on, or speech in another script.
          // a reply to a waiting write only if the write was already waiting when the owner began (the command that
          // CREATED the proposal is never read as its own reply)
          if ((t.pausedAtStart && hooks.isPaused?.()) || (t.holdingAtStart && hooks.isHolding() && !t.replyReported) || !t.tools) {
            if (this.input && !this.fitsUnderstood(heard)) hooks.onWrongScript?.(heard);
            else this.events.onFinal?.(heard);
          }
        }
        this.resetTurn();
      });
    }
  }

  private playCommand(b64: string) {
    if (this.say) { this.play(b64); return; }
    // Gemini's own turn (after tools): same gapless queue, no PendingSay.
    const ctx = this.outCtx;
    if (!ctx) return;
    const pcm = int16FromBase64(b64);
    if (!pcm.length) return;
    const buf = ctx.createBuffer(1, pcm.length, LIVE_OUT_RATE);
    const ch = buf.getChannelData(0);
    { const g = outGain(); for (let i = 0; i < pcm.length; i++) ch[i] = g === 1 ? pcm[i] / 32768 : softLimit((pcm[i] / 32768) * g); }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime + 0.02, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + buf.duration;
    this.sources.push(src);
    (window as any).__zubaanLivePlayed = ((window as any).__zubaanLivePlayed || 0) + 1;
    src.onended = () => { this.sources = this.sources.filter((x) => x !== src); };
  }

  /** Is Gemini's audio playing right now (its own turn or an app line)? */
  public isPlaying() {
    return this.sources.length > 0 || !!this.say?.started;
  }

  private onServerMessage(m: any) {
    if (this.mode === 'command' && this.cmd) { this.onCommandMessage(m); return; }
    if (m.toolCall?.functionCalls) {
      for (const f of m.toolCall.functionCalls) {
        const id = String(f.id || '');
        if (f.name !== LIVE_TURN_TOOL) {
          this.send({ toolResponse: { functionResponses: [{ id, name: f.name, response: { error: 'unknown tool' } }] } });
          continue;
        }
        this.pendingToolId = id;
        // Called while a line is waiting to be said: answer with that line.
        if (this.say && !this.say.started) { this.answerTurn(this.say.text); continue; }
        const text = this.emitFinal();
        if (!text) { this.answerTurn(''); continue; }
        // Zubaan's pipeline answers through speak(); if it says nothing, release the model.
        this.turnTimer = setTimeout(() => this.answerTurn(''), TURN_REPLY_TIMEOUT_MS);
      }
    }
    if (m.toolCallCancellation?.ids?.includes?.(this.pendingToolId)) this.pendingToolId = null;

    const sc = m.serverContent;
    if (!sc) return;
    if (sc.interrupted) {
      this.stopPlayback();
      this.finishSay({ interrupted: true });
    }
    if (sc.inputTranscription?.text) {
      this.heard += String(sc.inputTranscription.text);
      this.events.onInterim?.(this.heard.trim());
    }
    const audio = liveAudioParts(sc);
    if (audio.length) {
      if (this.say) for (const b64 of audio) this.play(b64);
      else this.droppedChunks += audio.length; // Gemini spoke without being asked: dropped
    }
    if (sc.outputTranscription?.text && this.say) this.say.spoken += String(sc.outputTranscription.text);
    if (sc.turnComplete) {
      // The model ended a turn without calling owner_turn: still hand the owner's words to Zubaan.
      if (!this.say && !this.pendingToolId && this.heard.trim()) this.emitFinal();
      if (this.say && this.say.started) {
        this.say.modelDone = true;
        this.maybeFinishSay();
      }
    }
  }

  private play(b64: string) {
    const ctx = this.outCtx;
    if (!ctx) return;
    const pcm = int16FromBase64(b64);
    if (!pcm.length) return;
    const buf = ctx.createBuffer(1, pcm.length, LIVE_OUT_RATE);
    const ch = buf.getChannelData(0);
    { const g = outGain(); for (let i = 0; i < pcm.length; i++) ch[i] = g === 1 ? pcm[i] / 32768 : softLimit((pcm[i] / 32768) * g); }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime + 0.02, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + buf.duration;
    this.sources.push(src);
    const say = this.say;
    if (say && !say.started) {
      say.started = true;
      if (say.timer) clearTimeout(say.timer);
      // Long lines: never hang more than ~150 ms per character plus slack.
      say.timer = setTimeout(() => { if (this.say === say) { this.stopPlayback(); this.finishSay({}); } }, 6000 + say.text.length * 150);
      say.onStart?.();
    }
    src.onended = () => {
      this.sources = this.sources.filter((s) => s !== src);
      this.maybeFinishSay();
    };
  }

  private maybeFinishSay() {
    if (this.say && this.say.modelDone && this.sources.length === 0) this.finishSay({});
  }

  private finishSay(p: { ok?: boolean; interrupted?: boolean }) {
    const say = this.say;
    if (!say) return;
    this.say = null;
    if (say.timer) clearTimeout(say.timer);
    const ok = p.ok ?? say.started;
    const check = spokenNumbersMatch(say.text, say.spoken);
    // An interrupted line is judged only on what it got to say: no false alarm for the unsaid part.
    const numbersOk = p.interrupted ? check.extra.length === 0 : check.ok || !say.spoken.trim();
    say.resolve({ ok, interrupted: !!p.interrupted, numbersOk, heard: say.spoken });
  }

  /** barge-in stop times (ms from the server's interrupted message to an empty audio queue) */
  bargeStops: number[] = [];

  private stopPlayback() {
    for (const s of this.sources) { try { s.stop(); } catch { /* ended */ } }
    this.sources = [];
    this.nextPlayTime = 0;
  }

  private async startMic(): Promise<boolean> {
    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      this.inCtx = new AudioContext();
      if (this.inCtx.state === 'suspended') await this.inCtx.resume();
      const source = this.inCtx.createMediaStreamSource(this.micStream);
      this.processor = this.inCtx.createScriptProcessor(4096, 1, 1);
      this.sink = this.inCtx.createGain();
      this.sink.gain.value = 0;
      this.processor.onaudioprocess = (e) => {
        if (!this.isReady()) return;
        const data = e.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < data.length; i += 4) sumSq += data[i] * data[i];
        const rms = Math.sqrt(sumSq / Math.max(1, data.length / 4));
        this.events.onMicLevel?.(this.muted ? 0 : Math.min(1, rms * 8));
        if (this.muted) return;
        const now = Date.now();
        if (rms > 0.004) {
          this.speechActive = true;
          this.lastSpeechAt = now;
          if (!this.sources.length) this.voiceAt = performance.now(); // not while her own voice plays (echo)
        } else if (this.speechActive && now - this.lastSpeechAt > 900) {
          this.speechActive = false;
          this.send({ realtimeInput: { audioStreamEnd: true } });
        }
        const pcm = downsampleTo16k(data, this.inCtx!.sampleRate);
        // the owner's last command, in memory only (for the order statement clip; uploaded only after a yes)
        if (this.cmd) ownerClipRing.push(pcm, rms > 0.004, this.sources.length > 0);
        this.send({ realtimeInput: { audio: { mimeType: `audio/pcm;rate=${LIVE_IN_RATE}`, data: base64FromBytes(new Uint8Array(pcm.buffer)) } } });
      };
      source.connect(this.processor);
      this.processor.connect(this.sink);
      this.sink.connect(this.inCtx.destination);
      return true;
    } catch {
      return false;
    }
  }

  private stopMic() {
    this.events.onMicLevel?.(0);
    if (this.processor) { this.processor.onaudioprocess = null; this.processor.disconnect(); this.processor = null; }
    if (this.sink) { this.sink.disconnect(); this.sink = null; }
    if (this.inCtx) { this.inCtx.close().catch(() => {}); this.inCtx = null; }
    if (this.micStream) { this.micStream.getTracks().forEach((t) => t.stop()); this.micStream = null; }
  }
}
