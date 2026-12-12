// Speech Recognition Adapter with auto-restart and watchdog
export interface RecognizerCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string, confidence: number) => void;
  onError?: (err: unknown) => void;
  onEnd?: () => void;
}

export class RecognizerAdapter {
  private recognition: any = null;
  private isListening = false;
  private lang = 'hi-IN';
  private callbacks: RecognizerCallbacks;
  private watchdogTimer: any = null;

  constructor(callbacks: RecognizerCallbacks) {
    this.callbacks = callbacks;
    this.initRecognition();
  }

  private initRecognition() {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      console.warn('SpeechRecognition API not supported in this browser.');
      return;
    }

    this.recognition = new SpeechRecognition();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.maxAlternatives = 1;

    this.recognition.onresult = (event: any) => {
      this.resetWatchdog();
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const res = event.results[i];
        if (res.isFinal) {
          const text = res[0].transcript.trim();
          const conf = res[0].confidence || 0.85;
          this.callbacks.onFinal(text, conf);
        } else {
          interim += res[0].transcript;
        }
      }
      if (interim) {
        this.callbacks.onInterim(interim);
      }
    };

    this.recognition.onerror = (event: any) => {
      console.warn('Speech recognition error:', event.error);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.isListening = false;
        if (this.callbacks.onError) this.callbacks.onError('mic_denied');
        return;
      }
      if (event.error === 'aborted' || event.error === 'audio-capture') {
        this.isListening = false;
        return;
      }
      this.scheduleRestart(1000);
    };

    this.recognition.onend = () => {
      if (this.isListening) {
        this.scheduleRestart(300);
      } else {
        if (this.callbacks.onEnd) this.callbacks.onEnd();
      }
    };
  }

  public start(lang: string = 'hi-IN') {
    this.lang = lang;
    this.isListening = true;
    if (this.recognition) {
      this.recognition.lang = this.lang;
      try {
        this.recognition.start();
      } catch (e) {
        // already started or busy
      }
      this.resetWatchdog();
    }
  }

  public stop() {
    this.isListening = false;
    this.clearWatchdog();
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch (e) {}
    }
  }

  private scheduleRestart(delayMs: number) {
    if (!this.isListening) return;
    setTimeout(() => {
      if (this.isListening && this.recognition) {
        try {
          this.recognition.start();
          this.resetWatchdog();
        } catch (e) {}
      }
    }, delayMs);
  }

  private resetWatchdog() {
    this.clearWatchdog();
    // 8-second watchdog that restarts if no recognition events arrive while listening
    this.watchdogTimer = setTimeout(() => {
      if (this.isListening && this.recognition) {
        console.log('Watchdog restarting recognition...');
        try {
          this.recognition.abort();
        } catch (e) {}
      }
    }, 8000);
  }

  private clearWatchdog() {
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }
}
