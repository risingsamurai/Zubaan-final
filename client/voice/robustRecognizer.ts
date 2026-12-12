import { voiceBus } from './bus.js';

export interface RecognizerCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string, confidence: number) => void;
  onError?: (code: string, message: string, nextStep: string) => void;
  onStateChange?: (state: 'idle' | 'listening' | 'error') => void;
  onSessionEnded?: (reason: string) => void;
}

export class RobustRecognizer {
  private recognition: any = null;
  private isRunning = false;
  private shouldBeListening = false;
  private currentLang = 'hi-IN';
  private callbacks: RecognizerCallbacks;
  private inactivityTimer: any = null;
  private consecutiveErrors = 0;
  private restartTimeout: any = null;
  private lastAcceptedFinal = '';
  private lastFinalTimestamp = 0;
  private static readonly TEN_MINUTES_MS = 10 * 60 * 1000;

  constructor(callbacks: RecognizerCallbacks) {
    this.callbacks = callbacks;
    this.initRecognition();
    if (typeof window !== 'undefined') {
      (window as any).__zubaanRecognizer = this;
    }
  }

  /** Test helper to feed interim speech event in automated browser tests */
  public feedInterim(text: string) {
    if (this.callbacks.onInterim) {
      this.callbacks.onInterim(text);
    }
  }

  /** Test helper to feed final speech event in automated browser tests */
  public feedFinal(text: string, confidence = 0.95) {
    if (this.callbacks.onFinal) {
      this.callbacks.onFinal(text, confidence);
    }
  }

  private initRecognition() {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      voiceBus.emit('recognizer.unsupported', { ua: navigator.userAgent });
      return;
    }

    this.recognition = new SpeechRecognition();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.maxAlternatives = 1;

    this.recognition.onstart = () => {
      this.isRunning = true;
      this.consecutiveErrors = 0;
      voiceBus.emit('recognizer.start', { lang: this.currentLang });
      this.resetInactivityTimer();
      if (this.callbacks.onStateChange) this.callbacks.onStateChange('listening');
    };

    this.recognition.onaudiostart = () => {
      this.resetInactivityTimer();
      voiceBus.emit('recognizer.audiostart');
    };
    this.recognition.onsoundstart = () => {
      this.resetInactivityTimer();
      voiceBus.emit('recognizer.soundstart');
    };
    this.recognition.onspeechstart = () => {
      this.resetInactivityTimer();
      voiceBus.emit('recognizer.speechstart');
    };

    this.recognition.onresult = (event: any) => {
      this.resetInactivityTimer();
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const res = event.results[i];
        if (res.isFinal) {
          const text = res[0].transcript.trim();
          const conf = res[0].confidence || 0.85;
          const now = Date.now();

          // Android duplicate final guard: drop if identical text within 1.5 seconds
          if (text === this.lastAcceptedFinal && now - this.lastFinalTimestamp < 1500) {
            voiceBus.emit('recognizer.duplicate_final_dropped', { text });
            continue;
          }

          this.lastAcceptedFinal = text;
          this.lastFinalTimestamp = now;
          voiceBus.emit('recognizer.result.final', { text, conf });
          this.callbacks.onFinal(text, conf);
        } else {
          interim += res[0].transcript;
        }
      }

      if (interim) {
        voiceBus.emit('recognizer.result.interim', { text: interim });
        this.callbacks.onInterim(interim);
      }
    };

    this.recognition.onspeechend = () => voiceBus.emit('recognizer.speechend');
    this.recognition.onsoundend = () => voiceBus.emit('recognizer.soundend');
    this.recognition.onaudioend = () => voiceBus.emit('recognizer.audioend');

    this.recognition.onerror = (event: any) => {
      const err = event.error;
      voiceBus.emit('recognizer.error', { code: err, message: event.message });
      this.consecutiveErrors++;

      // Non-recoverable errors
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        this.shouldBeListening = false;
        this.isRunning = false;
        this.clearTimers();
        if (this.callbacks.onError) {
          this.callbacks.onError(
            'MIC_DENIED',
            'Microphone access denied.',
            'Click the lock icon in the browser address bar, set Microphone to Allow, then refresh.'
          );
        }
        return;
      }

      if (err === 'language-not-supported') {
        if (this.currentLang !== 'en-IN') {
          voiceBus.emit('recognizer.fallback_lang', { from: this.currentLang, to: 'en-IN' });
          this.currentLang = 'en-IN';
          this.safeStart();
          return;
        }
      }

      if (err === 'network') {
        voiceBus.emit('recognizer.network_error');
        if (this.consecutiveErrors >= 5) {
          this.shouldBeListening = false;
          if (this.callbacks.onError) {
            this.callbacks.onError(
              'NETWORK_SPEECH',
              'Browser speech recognition requires internet and Chrome/Edge.',
              'Check your connection or type commands in the debug console.'
            );
          }
          return;
        }
      }

      // Exponential backoff auto-restart on no-speech, aborted, or network
      if (['no-speech', 'aborted', 'network'].includes(err)) {
        if (this.shouldBeListening) {
          const backoff = Math.min(300 * Math.pow(2, Math.max(0, this.consecutiveErrors - 1)), 5000);
          this.scheduleRestart(backoff);
        }
      }
    };

    this.recognition.onend = () => {
      this.isRunning = false;
      voiceBus.emit('recognizer.end');
      if (this.shouldBeListening) {
        // Continuous live session: auto-restart immediately with single-flight guard
        this.scheduleRestart(250);
      } else {
        this.clearTimers();
        if (this.callbacks.onStateChange) this.callbacks.onStateChange('idle');
      }
    };
  }

  public start(lang = 'hi-IN') {
    this.currentLang = lang;
    this.shouldBeListening = true;
    this.consecutiveErrors = 0;
    this.resetInactivityTimer();
    this.safeStart();
  }

  /** Switch the recognition language. A running session restarts in the new language. */
  public setLanguage(lang: string) {
    if (lang === this.currentLang) return;
    this.currentLang = lang;
    if (this.isRunning) this.abort(true); // onend/onerror restart it with currentLang
  }

  public getLanguage() {
    return this.currentLang;
  }

  public stop(reason = 'Session ended') {
    this.shouldBeListening = false;
    this.clearTimers();
    if (this.recognition && this.isRunning) {
      try {
        this.recognition.stop();
      } catch (e) {}
    }
    this.isRunning = false;
    if (this.callbacks.onSessionEnded) {
      this.callbacks.onSessionEnded(reason);
    }
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('idle');
    }
  }

  public abort(temporary = false) {
    if (!temporary) {
      this.shouldBeListening = false;
      this.clearTimers();
    }
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch (e) {}
    }
    this.isRunning = false;
  }

  private safeStart() {
    if (!this.recognition) return;
    // Single-flight guard: never start if already running
    if (this.isRunning) return;

    try {
      this.recognition.lang = this.currentLang;
      this.recognition.start();
    } catch (e: any) {
      if (e.name !== 'InvalidStateError') {
        console.warn('Recognition start failed:', e);
      }
    }
  }

  private scheduleRestart(delayMs: number) {
    if (this.restartTimeout) clearTimeout(this.restartTimeout);
    this.restartTimeout = setTimeout(() => {
      if (this.shouldBeListening && !this.isRunning) {
        this.safeStart();
      }
    }, delayMs);
  }

  private resetInactivityTimer() {
    if (this.inactivityTimer) clearTimeout(this.inactivityTimer);
    // 10 minutes inactivity timeout per Problem 2 spec
    this.inactivityTimer = setTimeout(() => {
      if (this.shouldBeListening) {
        this.stop('Session ended: 10 minutes without speech');
      }
    }, RobustRecognizer.TEN_MINUTES_MS);
  }

  private clearTimers() {
    if (this.inactivityTimer) clearTimeout(this.inactivityTimer);
    if (this.restartTimeout) clearTimeout(this.restartTimeout);
    this.inactivityTimer = null;
    this.restartTimeout = null;
  }
}
