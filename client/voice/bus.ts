// Client voice event ring buffer (holds up to 200 events)
export interface VoiceEventLog {
  id: number;
  timestamp: string;
  type: string;
  data: any;
  error?: string;
}

class VoiceEventBus {
  private listeners: Record<string, Array<(data: any) => void>> = {};
  private ringBuffer: VoiceEventLog[] = [];
  private maxEvents = 200;
  private seq = 0;

  public emit(type: string, data?: any, error?: string) {
    const event: VoiceEventLog = {
      id: ++this.seq,
      timestamp: new Date().toISOString(),
      type,
      data,
      error,
    };

    this.ringBuffer.push(event);
    if (this.ringBuffer.length > this.maxEvents) {
      this.ringBuffer.shift();
    }

    const callbacks = this.listeners[type] || [];
    callbacks.forEach((cb) => {
      try {
        cb(data);
      } catch (e) {
        console.error(`Error in voiceBus listener for ${type}:`, e);
      }
    });

    // Also notify wildcard listeners
    const anyCallbacks = this.listeners['*'] || [];
    anyCallbacks.forEach((cb) => {
      try {
        cb(event);
      } catch (e) {}
    });
  }

  public on(type: string, callback: (data: any) => void): () => void {
    if (!this.listeners[type]) {
      this.listeners[type] = [];
    }
    this.listeners[type].push(callback);

    return () => {
      this.listeners[type] = (this.listeners[type] || []).filter((cb) => cb !== callback);
    };
  }

  public getLogs(): VoiceEventLog[] {
    return [...this.ringBuffer];
  }

  public clear() {
    this.ringBuffer = [];
  }
}

export const voiceBus = new VoiceEventBus();
