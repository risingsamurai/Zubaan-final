// Text-to-speech speaker using window.speechSynthesis with voice detection and fallback banner
import type { LiveVoiceEngine } from './liveVoice.js';
import { detectLineLang } from '@zubaan/shared';
import { transcriptLine } from './transcript';

export interface VoiceCheckResult {
  code: string;
  name: string;
  hasVoice: boolean;
  voiceName?: string;
}

export function getDeviceVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices();
}

// Known female and male device voices for hi/en-IN/kn/mr (Windows, Android, Chrome, macOS names).
const FEMALE_VOICE = /(female|swara|kalpana|heera|neerja|aarohi|sapna|lekha|veena|google हिन्दी|google hindi|google ಕನ್ನಡ|google मराठी|google english \(india\)|zira|aditi|raveena|kajal)/i;
const MALE_VOICE = /(male|madhur|hemant|prabhat|ravi|gagan|manohar|rishi|aarav)/i;

/** "browser" (default) or "gemini" (Leda, through the server). Saved in localStorage. */
export type VoicePref = 'browser' | 'gemini';
export const VOICE_PREF_KEY = 'zubaan.voice';
export function getVoicePref(): VoicePref {
  try { return localStorage.getItem(VOICE_PREF_KEY) === 'gemini' ? 'gemini' : 'browser'; } catch { return 'browser'; }
}
export function setVoicePref(pref: VoicePref) {
  try { localStorage.setItem(VOICE_PREF_KEY, pref); } catch { /* private mode */ }
}

/** A device voice for this language, preferring a female one. Never a voice of another language. */
export function findVoiceForLanguage(lang: string): SpeechSynthesisVoice | undefined {
  const voices = getDeviceVoices();
  const prefix = lang.slice(0, 2).toLowerCase();
  const full = lang.toLowerCase();
  const exact = voices.filter((v) => v.lang.toLowerCase() === full || v.lang.toLowerCase().replace('_', '-') === full);
  const sameLang = exact.length ? exact : voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  if (!sameLang.length) return undefined;
  return (
    sameLang.find((v) => FEMALE_VOICE.test(v.name) && !/\bmale\b/i.test(v.name)) ||
    sameLang.find((v) => !MALE_VOICE.test(v.name)) ||
    sameLang[0]
  );
}

export function checkSupportedVoices(): VoiceCheckResult[] {
  const targets = [
    { code: 'hi-IN', name: 'Hindi (हिन्दी)' },
    { code: 'kn-IN', name: 'Kannada (ಕನ್ನಡ)' },
    { code: 'mr-IN', name: 'Marathi (मराठी)' },
    { code: 'en-IN', name: 'English (Indian)' },
  ];
  return targets.map((t) => {
    const v = findVoiceForLanguage(t.code);
    return {
      code: t.code,
      name: t.name,
      hasVoice: Boolean(v),
      voiceName: v ? `${v.name} (${v.lang})` : undefined,
    };
  });
}

export class Speaker {
  private lang = 'hi-IN';
  private isSpeaking = false;
  private onStartCallback?: () => void;
  private onEndCallback?: () => void;
  private onNoVoiceCallback?: (lang: string, text: string) => void;
  private audioEl: HTMLAudioElement | null = null;
  private lastVoice = '';
  private currentText = '';
  private live: LiveVoiceEngine | null = null;
  /** gemini_only (server ZUBAAN_VOICE_MODE): every line is said by Gemini Live; never speechSynthesis or server TTS. */
  private geminiOnly = false;
  /** Gemini-only: a line Gemini could not say right (twice) or could not say at all is shown as text with this note. */
  private onReadOnScreen?: (text: string, reason: 'NUMBER_MISMATCH' | 'NOT_CONNECTED') => void;

  constructor(lang = 'hi-IN') {
    this.lang = lang;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = () => {
        // Trigger voice list update
      };
    }
  }

  /** Text only (no voice) for this language name: the reply language has no voice here; never say Hindi in its place. */
  private textOnly: string | null = null;
  public setTextOnly(langName: string | null) {
    this.textOnly = langName;
  }

  public setGeminiOnly(on: boolean, onReadOnScreen?: (text: string, reason: 'NUMBER_MISMATCH' | 'NOT_CONNECTED') => void) {
    this.geminiOnly = on;
    this.onReadOnScreen = onReadOnScreen;
  }
  public isGeminiOnly() { return this.geminiOnly; }

  /**
   * Gemini-only: say the exact app line through Gemini Live. A number that comes out different: her audio is cut and
   * she is sent the same line again ("say exactly"); a second mismatch, or no connection: the line is shown on screen.
   */
  private async speakGeminiOnly(text: string): Promise<void> {
    const live = this.live;
    if (!live || !live.isReady()) {
      this.lastVoice = 'none:not-connected';
      (window as any).__zubaanLastVoice = this.lastVoice;
      this.onReadOnScreen?.(text, 'NOT_CONNECTED');
      if (this.onEndCallback) setTimeout(() => this.onEndCallback!(), 250);
      return;
    }
    for (let attempt = 1; attempt <= 2; attempt++) {
      const r = await live.speak(text, {
        onStart: () => {
          this.isSpeaking = true;
          this.lastVoice = `gemini-live:${live.voice}`;
          (window as any).__zubaanLastVoice = this.lastVoice;
          this.onStartCallback?.();
        },
      });
      this.isSpeaking = false;
      if (r.interrupted || (r.ok && r.numbersOk)) {
        if (!r.interrupted && this.onEndCallback) setTimeout(() => this.onEndCallback!(), 250);
        return;
      }
      (window as any).__zubaanSpeakRetries = ((window as any).__zubaanSpeakRetries || 0) + 1;
      if (!r.ok && !live.isReady()) break;
    }
    this.onReadOnScreen?.(text, live.isReady() ? 'NUMBER_MISMATCH' : 'NOT_CONNECTED');
    if (this.onEndCallback) setTimeout(() => this.onEndCallback!(), 250);
  }

  public setLang(lang: string) {
    this.lang = lang;
  }

  /** The owner's Gemini Live session, if any. Other speakers (guest page, Anuvaad, Settings) never get one. */
  public setLive(engine: LiveVoiceEngine | null) {
    this.live = engine;
  }

  public getLang() {
    return this.lang;
  }

  public setCallbacks(
    onStart?: () => void,
    onEnd?: () => void,
    onNoVoice?: (lang: string, text: string) => void
  ) {
    this.onStartCallback = onStart;
    this.onEndCallback = onEnd;
    this.onNoVoiceCallback = onNoVoice;
  }

  /** deviceOnly: skip the Gemini voice (number-guard replay, offline). */
  public async speak(text: string, opts: { deviceOnly?: boolean } = {}): Promise<void> {
    // Test hook: tests set window.__zubaanSpokenLog = [] to capture every spoken line.
    if (typeof window !== 'undefined') (window as any).__zubaanSpokenLog?.push(text);
    // the session transcript: every line Zubaan says (code-made read-backs too), with its language
    if (text) transcriptLine('zubaan', text, true, detectLineLang(text, (this.lang || 'en').slice(0, 2)));
    // captions (Deaf Mode and the caption bar): every line Zubaan says is also shown, whichever voice plays it
    if (typeof window !== 'undefined' && text) window.dispatchEvent(new CustomEvent('zubaan:caption', { detail: { who: 'zubaan', text } }));
    if (this.geminiOnly) {
      this.stopAudio();
      this.currentText = text;
      if (typeof window !== 'undefined') (window as any).__zubaanUtteredLog?.push(text);
      return this.speakGeminiOnly(text);
    }
    return new Promise(async (resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        console.warn('speechSynthesis not supported.');
        resolve();
        return;
      }

      // Barge-in: cancel any current speech
      window.speechSynthesis.cancel();
      this.stopAudio();
      this.currentText = text;

      // Lines arrive already written by templates in ONE script with Indian-style digits ("2,000 rupaye").
      // Hindi and English voices read those digits correctly, so they are spoken as written. (Converting each
      // digit run to words broke grouped money — "2,000" became "दो रुपये,शून्य रुपये" — and mixed scripts.)
      const processed = text;
      // Test hook: the exact text handed to the voice (tests set window.__zubaanUtteredLog = []).
      (window as any).__zubaanUtteredLog?.push(processed);
      if (this.textOnly) {
        this.onNoVoiceCallback?.(this.textOnly, processed);
        if (this.onEndCallback) setTimeout(() => this.onEndCallback!(), 250);
        resolve();
        return;
      }

      // Gemini Live voice (owner session, Hindi/English): the exact line goes to Gemini. Nothing played,
      // or a number came out different: the line is said again below in the device voice.
      const live = this.live;
      if (live && live.isReady() && !opts.deviceOnly && live.acceptsSpeech(this.lang)) {
        const r = await live.speak(processed, {
          onStart: () => {
            this.isSpeaking = true;
            this.lastVoice = `gemini-live:${live.voice}`;
            (window as any).__zubaanLastVoice = this.lastVoice;
            this.onStartCallback?.();
          },
        });
        if (r.interrupted || (r.ok && r.numbersOk)) {
          this.isSpeaking = false;
          if (!r.interrupted && this.onEndCallback) setTimeout(() => this.onEndCallback!(), 250);
          resolve();
          return;
        }
        if (r.ok && !r.numbersOk) console.warn('Gemini voice changed a number; saying the line again in the device voice.');
        this.isSpeaking = false;
      }

      // Gemini voice (Leda) if the owner picked it; any failure falls through to the device voice.
      if (getVoicePref() === 'gemini' && (await this.playServerTts(processed, 'gemini', resolve))) return;

      // Try finding voice matching current language
      const matched = findVoiceForLanguage(this.lang);

      if (!matched) {
        // Check whether a server TTS endpoint exists
        let serverTtsPlayed = false;
        try {
          const ttsRes = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: processed, lang: this.lang }),
          });
          if (ttsRes.ok) {
            const blob = await ttsRes.blob();
            const audioUrl = URL.createObjectURL(blob);
            const audio = new Audio(audioUrl);
            this.isSpeaking = true;
            if (this.onStartCallback) this.onStartCallback();
            audio.onended = () => {
              this.isSpeaking = false;
              if (this.onEndCallback) setTimeout(() => this.onEndCallback!(), 250);
              resolve();
            };
            audio.onerror = () => {
              this.isSpeaking = false;
              if (this.onEndCallback) this.onEndCallback();
              resolve();
            };
            await audio.play();
            serverTtsPlayed = true;
            return;
          }
        } catch {
          // No server TTS available
        }

        if (!serverTtsPlayed) {
          // DO NOT fall back to Hindi silently.
          // Display the reply clearly as a large on-screen text banner and speak nothing.
          console.warn(`No voice on device for ${this.lang}, displaying text banner.`);
          if (this.onNoVoiceCallback) {
            this.onNoVoiceCallback(this.lang, processed);
          }
          if (this.onEndCallback) {
            setTimeout(() => this.onEndCallback!(), 250);
          }
          resolve();
          return;
        }
      }

      const utterance = new SpeechSynthesisUtterance(processed);
      utterance.lang = this.lang;
      utterance.rate = 1.0;
      utterance.pitch = 1.15; // a little higher: younger-sounding
      utterance.voice = matched || null;
      this.lastVoice = matched ? `browser:${matched.name}` : '';
      if (typeof window !== 'undefined') (window as any).__zubaanLastVoice = this.lastVoice;

      const timer = setTimeout(() => {
        this.isSpeaking = false;
        resolve();
      }, 4000);

      utterance.onstart = () => {
        this.isSpeaking = true;
        if (this.onStartCallback) this.onStartCallback();
      };

      utterance.onend = () => {
        clearTimeout(timer);
        this.isSpeaking = false;
        if (this.onEndCallback) {
          setTimeout(() => {
            this.onEndCallback!();
          }, 250);
        }
        resolve();
      };

      utterance.onerror = () => {
        clearTimeout(timer);
        this.isSpeaking = false;
        if (this.onEndCallback) this.onEndCallback();
        resolve();
      };

      window.speechSynthesis.speak(utterance);
    });
  }

  /** Plays server TTS. Resolves true when audio started (and calls resolve when it ends). */
  private async playServerTts(text: string, provider: string, resolve: () => void): Promise<boolean> {
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang: this.lang, provider }),
      });
      if (!res.ok) return false;
      const url = URL.createObjectURL(await res.blob());
      const audio = new Audio(url);
      this.audioEl = audio;
      this.lastVoice = res.headers.get('X-Zubaan-Voice') || provider;
      (window as any).__zubaanLastVoice = this.lastVoice;
      this.isSpeaking = true;
      this.onStartCallback?.();
      const done = () => {
        if (this.audioEl === audio) this.audioEl = null;
        this.isSpeaking = false;
        URL.revokeObjectURL(url);
        if (this.onEndCallback) setTimeout(() => this.onEndCallback!(), 250);
        resolve();
      };
      audio.onended = done;
      audio.onerror = done;
      audio.onpause = () => { if (audio.currentTime < (audio.duration || Infinity)) done(); };
      await audio.play();
      return true;
    } catch {
      return false;
    }
  }

  private stopAudio() {
    if (this.audioEl) {
      try { this.audioEl.pause(); } catch { /* ignore */ }
      this.audioEl = null;
    }
  }

  /**
   * True when heard speech is the owner talking over the reply, not the reply's own echo:
   * at least two words, and fewer than half of them appear in the line being spoken.
   */
  public isBargeIn(heard: string): boolean {
    if (!this.isSpeaking) return false;
    const words = heard.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    if (words.length < 2) return false;
    const said = this.currentText.toLowerCase();
    const echoed = words.filter((w) => said.includes(w)).length;
    return echoed / words.length < 0.5;
  }

  public getLastVoice() {
    return this.lastVoice;
  }

  public stop() {
    this.stopAudio();
    this.live?.stopSpeaking();
    if (this.geminiOnly) { this.isSpeaking = false; this.onEndCallback?.(); return; }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      this.isSpeaking = false;
      if (this.onEndCallback) this.onEndCallback();
    }
  }

  public isBusy() {
    return this.isSpeaking;
  }
}
