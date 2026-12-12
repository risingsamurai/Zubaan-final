// client/voice/hybridEar.ts — one "ear" for the owner's session with the RobustRecognizer's interface.
// Hindi / English: Gemini Live (LiveVoiceEngine) hears the owner, with the language fixed per session.
// Fallback to the browser recognizer when there is no key, the language has no Live voice (kn, mr,
// Anuvaad speakers), the connection fails, or the session drops.
import { liveLanguageCode, transcriptFitsLanguage, liveCmdLang } from '@zubaan/shared';
import { RobustRecognizer, type RecognizerCallbacks } from './robustRecognizer.js';
import { LiveVoiceEngine, type CommandModeHooks } from './liveVoice.js';

export interface CommandEarConfig { input: string; reply: string; hooks: CommandModeHooks }

export type EarMode = 'off' | 'connecting' | 'live' | 'browser' | 'reconnecting';
/** Gemini-only mode: reconnect delays after a drop (then every 5 s), and when the red banner shows. */
export const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000];
export const RECONNECT_EVERY_MS = 5000;
export const DOWN_BANNER_AFTER_MS = 30_000;
/** Gemini Live must be connected within this time, else the browser voice is used (shown as OFFLINE). */
export const LIVE_CONNECT_DEADLINE_MS = 5000;

export interface HybridEarCallbacks extends RecognizerCallbacks {
  onMode?: (mode: EarMode, detail?: string) => void;
  onMicLevel?: (level: number) => void;
  /** A finished utterance that was not run (e.g. transcribed in another language's script). */
  onUnclear?: (heard: string, code: string) => void;
  /** Gemini-only: Gemini has been gone for 30 s (true) or is back (false). */
  onDown?: (down: boolean) => void;
}

export class HybridEar {
  public readonly live: LiveVoiceEngine;
  private robust: RobustRecognizer;
  private cb: HybridEarCallbacks;
  private mode: EarMode = 'off';
  private lang = 'hi-IN';
  private active = false;
  private muted = false;
  private connectSeq = 0;
  /** Command Center: Gemini operates the app through tools (null = the normal ear-and-mouth session). */
  private command: CommandEarConfig | null = null;
  private resumeTries = 0;
  /** gemini_only: never the browser recognizer or voice; a drop reconnects with backoff (server ZUBAAN_VOICE_MODE). */
  private geminiOnly = false;
  private reconnectTry = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private downSince = 0;
  private downTimer: ReturnType<typeof setTimeout> | null = null;
  private isDown = false;
  /** Command config used in gemini_only on every page (the Live session operates the whole site). */
  private appCommand: CommandEarConfig | null = null;

  private levelSubs = new Set<(level: number) => void>();

  constructor(callbacks: HybridEarCallbacks) {
    this.cb = callbacks;
    this.robust = new RobustRecognizer({
      ...callbacks,
      // The browser recognizer ended the session by itself (10 min quiet, mic denied): reset, so the
      // next start tries Gemini again.
      onSessionEnded: (reason) => {
        this.active = false;
        this.connectSeq++;
        this.live.disconnect();
        if (this.mode !== 'off') this.setMode('off');
        callbacks.onSessionEnded?.(reason);
      },
    });
    this.live = new LiveVoiceEngine({
      onInterim: (t) => this.cb.onInterim(t),
      onFinal: (t) => {
        // Speech written in another script was heard as another language: never run it as a command.
        if (this.live.mode === 'voice' && this.live.lang && !transcriptFitsLanguage(t, this.live.lang)) {
          this.cb.onUnclear?.(t, 'LIVE_WRONG_SCRIPT');
          return;
        }
        this.cb.onFinal(t, 0.95);
      },
      onMicLevel: (l) => {
        this.cb.onMicLevel?.(l);
        this.levelSubs.forEach((fn) => fn(l));
      },
      onClosed: (reason) => {
        if (!this.active) return;
        // Command Center: one quick resume with the session handle before giving up on Gemini.
        if (this.geminiOnly) { this.scheduleReconnect(`LIVE_DROPPED (${reason})`); return; }
        if (this.command && this.live.resumeHandle && this.resumeTries < 1) { this.resumeTries++; void this.connectFor(this.lang, true); return; }
        this.fallback(`LIVE_DROPPED (${reason})`);
      },
    });
    // Test hook (like window.__zubaanRecognizer): lets browser tests read the live engine's state.
    if (typeof window !== 'undefined') (window as any).__zubaanLive = this.live;
  }

  public getMode() { return this.mode; }

  /** Set once from the server's voice_mode. In gemini_only the Live session runs in tool mode on every page. */
  public setGeminiOnly(on: boolean, appCommand: CommandEarConfig | null) {
    this.geminiOnly = on;
    this.appCommand = on ? appCommand : null;
    if (on && !this.command && appCommand) this.command = appCommand;
  }
  public isGeminiOnly() { return this.geminiOnly; }
  public getReconnectTry() { return this.reconnectTry; }

  private clearReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.downTimer) clearTimeout(this.downTimer);
    this.reconnectTimer = null;
    this.downTimer = null;
  }

  private setDown(d: boolean) {
    if (this.isDown === d) return;
    this.isDown = d;
    this.cb.onDown?.(d);
  }

  /** Gemini-only: a drop or a failed connect. Backoff 0.5 s, 1 s, 2 s, 4 s, then every 5 s, each with a fresh token,
   *  resuming the session. After 30 s the red banner. Never the browser voice. */
  private scheduleReconnect(why: string) {
    if (!this.active) return;
    this.live.disconnect();
    if (!this.downSince) this.downSince = Date.now();
    if (!this.downTimer && !this.isDown) {
      const left = Math.max(0, DOWN_BANNER_AFTER_MS - (Date.now() - this.downSince));
      this.downTimer = setTimeout(() => { this.downTimer = null; if (this.active && this.mode !== 'live') this.setDown(true); }, left);
    }
    const delay = RECONNECT_DELAYS_MS[this.reconnectTry] ?? RECONNECT_EVERY_MS;
    this.reconnectTry++;
    this.setMode('reconnecting', `try ${this.reconnectTry} · ${why}`);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; if (this.active) void this.connectFor(this.lang, !!this.live.resumeHandle); }, delay);
  }

  /**
   * Enter / leave the Command Center's Live mode. Reconnects the one Live session (the setup, its tools and
   * languages are locked per token). Language switches reuse the resumption handle so the context carries over.
   */
  public setCommand(cfg: CommandEarConfig | null, opts: { resume?: boolean } = {}) {
    const wasCommand = !!this.command;
    // gemini_only: leaving the Command Center keeps the same tool session (it runs on every page)
    if (!cfg && this.geminiOnly && this.appCommand) {
      if (this.command === this.appCommand) return;
      this.command = this.appCommand;
      return; // same session, same tools: no reconnect needed
    }
    if (cfg && this.geminiOnly && wasCommand && !opts.resume && cfg.input === this.command?.input && cfg.reply === this.command?.reply) {
      this.command = cfg;
      return; // already the app-wide tool session: the Command Center is the big view of it
    }
    this.command = cfg;
    if (cfg && this.geminiOnly) this.appCommand = cfg;
    this.resumeTries = 0;
    if (!this.active) return;
    if (!cfg && !wasCommand) return;
    void this.connectFor(this.lang, !!opts.resume && !!cfg);
  }

  public getCommand() { return this.command; }

  /** Extra input-transcription languages (the counter interpreter's customer language), command sessions only. */
  private also: string[] = [];
  public getAlso() { return [...this.also]; }
  /**
   * Ask the server for these extra transcription languages (codes, max 2). The setup is locked per token, so a change
   * reconnects the session, resuming it with the handle so the context carries over.
   */
  public setAlso(codes: string[]) {
    const next = [...new Set(codes.filter(Boolean))].slice(0, 2).sort();
    if (next.join(',') === this.also.join(',')) return;
    this.also = next;
    if (!this.active || !this.command) return;
    if (this.mode !== 'live' && this.mode !== 'connecting') return; // a reconnect in progress picks it up
    void this.connectFor(this.lang, !!this.live.resumeHandle);
  }

  /** Mic level 0..1 for a meter, without re-rendering the whole app. */
  public subscribeMicLevel(fn: (level: number) => void): () => void {
    this.levelSubs.add(fn);
    return () => { this.levelSubs.delete(fn); };
  }

  /** Start a session: Gemini Live first for Hindi/English, else (or on failure) the browser recognizer. */
  public async startSession(lang: string): Promise<EarMode> {
    this.active = true;
    this.lang = lang;
    return this.connectFor(lang);
  }

  private async connectFor(lang: string, resume = false): Promise<EarMode> {
    const seq = ++this.connectSeq;
    const cmd = this.command;
    const liveLang = cmd ? (liveCmdLang(cmd.input) ? (liveLanguageCode(lang) || 'hi-IN') : null) : liveLanguageCode(lang);
    if (!liveLang && this.geminiOnly) { this.scheduleReconnect('LIVE_LANG_UNSUPPORTED'); return this.mode; }
    if (!liveLang) {
      this.live.disconnect();
      this.useBrowser(lang, 'LIVE_LANG_UNSUPPORTED');
      return this.mode;
    }
    if (!this.geminiOnly) this.robust.abort(false);
    if (this.mode !== 'reconnecting') this.setMode('connecting', resume ? 'switching' : undefined);
    // Never stuck on "connecting"/"switching": Gemini connected within 5 s, or the browser voice takes over.
    let timedOut = false;
    const ok = await Promise.race([
      this.live.connect(liveLang, cmd ? { input: cmd.input, reply: cmd.reply, hooks: { ...cmd.hooks, onGoAway: () => { void this.connectFor(this.lang, true); } }, resume, also: this.also } : undefined),
      new Promise<boolean>((r) => setTimeout(() => { timedOut = true; r(false); }, LIVE_CONNECT_DEADLINE_MS)),
    ]);
    if (seq !== this.connectSeq || !this.active) {
      if (seq === this.connectSeq) { this.live.disconnect(); if (!this.active) this.setMode('off'); }
      return this.mode;
    }
    if (timedOut) {
      this.live.disconnect();
      if (this.geminiOnly) { this.scheduleReconnect('LIVE_CONNECT_TIMEOUT'); return this.mode; }
      this.useBrowser(lang, 'LIVE_CONNECT_TIMEOUT');
      return this.mode;
    }
    if (!ok) {
      if (this.geminiOnly) { this.scheduleReconnect(this.live.lastError || 'LIVE_FAILED'); return this.mode; }
      this.useBrowser(lang, this.live.lastError || 'LIVE_FAILED');
      return this.mode;
    }
    this.reconnectTry = 0;
    this.downSince = 0;
    this.clearReconnect();
    this.setDown(false);
    this.live.setMuted(this.muted);
    this.resumeTries = 0;
    this.setMode('live', `${this.live.model} · ${this.live.voice}${cmd ? ` · ${cmd.input.toUpperCase()} → ${cmd.reply.toUpperCase()}` : ''}`);
    this.cb.onStateChange?.('listening');
    return this.mode;
  }

  private useBrowser(lang: string, why: string) {
    if (this.geminiOnly) { this.scheduleReconnect(why); return; } // never the browser voice in gemini_only
    this.setMode('browser', why);
    if (this.active && !this.muted) this.robust.start(lang);
  }

  private fallback(why: string) {
    this.live.disconnect();
    this.useBrowser(this.lang, why);
  }

  private setMode(m: EarMode, detail?: string) {
    this.mode = m;
    this.cb.onMode?.(m, detail);
  }

  // ── RobustRecognizer interface (used all over App) ──

  /** Resume listening after a reply. Live keeps the mic open the whole time (barge-in). */
  public start(lang = this.lang) {
    this.active = true;
    if (lang !== this.lang) { this.setLanguage(lang); return; }
    if (this.mode === 'live' || this.mode === 'connecting' || this.mode === 'reconnecting') {
      this.cb.onStateChange?.('listening');
      return;
    }
    if (this.mode === 'off') { void this.startSession(lang); return; }
    if (!this.muted && !this.geminiOnly) this.robust.start(lang);
  }

  public setLanguage(lang: string) {
    if (lang === this.lang) return;
    this.lang = lang;
    this.robust.setLanguage(lang);
    if (!this.active) return;
    const liveLang = liveLanguageCode(lang);
    if (this.command) return; // Command Center languages are set by setCommand (input / reply), not the app language
    if (this.mode === 'live' || this.mode === 'connecting') {
      if (liveLang === this.live.lang && this.mode === 'live') return;
      void this.connectFor(lang); // the setup (and its language) is fixed per session: reconnect
    } else if (this.mode === 'browser' && liveLang) {
      void this.connectFor(lang);
    }
  }

  public getLanguage() { return this.lang; }

  public stop(reason = 'Session ended') {
    this.active = false;
    this.connectSeq++;
    this.clearReconnect();
    this.reconnectTry = 0;
    this.downSince = 0;
    this.setDown(false);
    this.live.disconnect();
    this.setMode('off');
    this.robust.stop(reason); // fires onSessionEnded
  }

  /** A temporary pause (while a reply is spoken). Live keeps listening so the owner can talk over it. */
  public abort(temporary = false) {
    if (!temporary) {
      this.active = false;
      this.connectSeq++;
      this.clearReconnect();
      this.live.disconnect();
      this.setMode('off');
    }
    if (this.mode !== 'live' && !this.geminiOnly) this.robust.abort(temporary);
  }

  public setMuted(m: boolean) {
    this.muted = m;
    this.live.setMuted(m);
    if (this.mode === 'browser') {
      if (m) this.robust.abort(false); // not temporary: a temporary abort restarts itself
      else if (this.active) this.robust.start(this.lang);
    }
  }

  public isMuted() { return this.muted; }

  public feedInterim(text: string) { this.robust.feedInterim(text); }
  public feedFinal(text: string, confidence = 0.95) { this.robust.feedFinal(text, confidence); }
}
