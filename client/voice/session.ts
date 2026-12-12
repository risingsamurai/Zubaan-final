// Voice Session State Machine: IDLE -> LISTENING -> THINKING -> SPEAKING -> LISTENING
import type { SessionState } from '@zubaan/shared';
import { RecognizerAdapter } from './recognizer.js';
import { Speaker } from './speaker.js';

export class VoiceSession {
  private state: SessionState = 'IDLE';
  private recognizer: RecognizerAdapter;
  private speaker: Speaker;
  private silenceTimer: any = null;
  private promptTimer: any = null;
  private onStateChange: (state: SessionState) => void;
  private onTranscript: (interim: string, isFinal: boolean) => void;
  private onCommand: (text: string) => void;
  private lang = 'hi-IN';

  constructor(
    onStateChange: (state: SessionState) => void,
    onTranscript: (interim: string, isFinal: boolean) => void,
    onCommand: (text: string) => void
  ) {
    this.onStateChange = onStateChange;
    this.onTranscript = onTranscript;
    this.onCommand = onCommand;

    this.speaker = new Speaker(this.lang);
    this.recognizer = new RecognizerAdapter({
      onInterim: (text) => {
        this.resetSilenceTimers();
        this.onTranscript(text, false);
      },
      onFinal: (text, conf) => {
        this.resetSilenceTimers();
        this.onTranscript(text, true);
        this.handleUtterance(text);
      },
    });

    this.speaker.setCallbacks(
      () => {
        this.setState('SPEAKING');
      },
      () => {
        if (this.state === 'SPEAKING') {
          this.setState('LISTENING');
          this.recognizer.start(this.lang);
        }
      }
    );
  }

  public setLanguage(lang: string) {
    this.lang = lang;
    this.speaker.setLang(lang);
  }

  public getState(): SessionState {
    return this.state;
  }

  public start() {
    this.speaker.stop();
    this.setState('LISTENING');
    this.recognizer.start(this.lang);
    this.resetSilenceTimers();
  }

  public stop() {
    this.clearTimers();
    this.recognizer.stop();
    this.speaker.stop();
    this.setState('IDLE');
  }

  public async speakReply(text: string) {
    this.recognizer.stop();
    this.setState('SPEAKING');
    await this.speaker.speak(text);
  }

  public setState(s: SessionState) {
    this.state = s;
    this.onStateChange(s);
  }

  private handleUtterance(text: string) {
    const trimmed = text.trim().toLowerCase();
    // Barge-in: "ruko" or "stop"
    if (trimmed === 'ruko' || trimmed === 'stop') {
      this.speaker.stop();
      this.setState('LISTENING');
      return;
    }

    // Stop session commands
    if (trimmed === 'band karo' || trimmed === 'बंद करो') {
      this.stop();
      return;
    }

    this.setState('THINKING');
    this.onCommand(text);
  }

  private resetSilenceTimers() {
    this.clearTimers();

    // 20-second silence: say "Main sun rahi hoon"
    this.promptTimer = setTimeout(() => {
      if (this.state === 'LISTENING') {
        this.speakReply('Main sun rahi hoon');
      }
    }, 20000);

    // 2-minute silence: auto-stop session
    this.silenceTimer = setTimeout(() => {
      if (this.state === 'LISTENING') {
        this.stop();
      }
    }, 120000);
  }

  private clearTimers() {
    if (this.promptTimer) clearTimeout(this.promptTimer);
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    this.promptTimer = null;
    this.silenceTimer = null;
  }
}
