// server/telephony/twilio.ts — Twilio Programmable Voice over plain HTTPS (no SDK).
// Docs (checked Dec 2026):
//   Calls API      https://www.twilio.com/docs/voice/api/call-resource
//   <Stream> TwiML https://www.twilio.com/docs/voice/twiml/stream
//   Stream msgs    https://www.twilio.com/docs/voice/media-streams/websocket-messages
//   Signatures     https://www.twilio.com/docs/usage/webhooks/webhooks-security
// Credentials live only in the server .env and are never logged or sent to the browser.
import crypto from 'crypto';

export interface DialRequest { to: string; twiml: string; statusCallback: string; timeLimitSec: number; ringTimeoutSec: number }
export interface Telephony {
  readonly name: string;
  /** Missing env names; empty when ready. */
  missing(): string[];
  dial(req: DialRequest): Promise<{ sid: string }>;
  hangup(sid: string): Promise<void>;
  /** true when a webhook really came from the provider. */
  validateWebhook(fullUrl: string, params: Record<string, string>, signature: string | undefined): boolean;
}

export class TelephonyError extends Error {
  constructor(public code: string, message: string, public status = 502) { super(message); }
}

/** Twilio's documented scheme: URL + each POST param (sorted by name) as name+value, HMAC-SHA1 with the auth token, base64. */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params).sort().reduce((acc, k) => acc + k + (params[k] ?? ''), url);
  return crypto.createHmac('sha1', authToken).update(Buffer.from(data, 'utf-8')).digest('base64');
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const xmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Bidirectional stream: <Connect><Stream>. Parameters arrive in the "start" message (the URL takes no query string). */
export function streamTwiml(wssUrl: string, params: Record<string, string>): string {
  const p = Object.entries(params).map(([k, v]) => `<Parameter name="${xmlEscape(k)}" value="${xmlEscape(v)}"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="${xmlEscape(wssUrl)}">${p}</Stream></Connect></Response>`;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

export class TwilioTelephony implements Telephony {
  readonly name = 'twilio';
  constructor(private env: NodeJS.ProcessEnv = process.env, private fetchImpl: FetchLike = fetch as unknown as FetchLike) {}

  missing(): string[] {
    const m: string[] = [];
    if (!this.env.TWILIO_ACCOUNT_SID) m.push('TWILIO_ACCOUNT_SID');
    if (!this.env.TWILIO_AUTH_TOKEN) m.push('TWILIO_AUTH_TOKEN');
    if (!this.env.TWILIO_FROM_NUMBER) m.push('TWILIO_FROM_NUMBER');
    return m;
  }

  private auth(): string {
    const user = this.env.TWILIO_API_KEY || this.env.TWILIO_ACCOUNT_SID || '';
    const pass = this.env.TWILIO_API_KEY ? this.env.TWILIO_API_SECRET || '' : this.env.TWILIO_AUTH_TOKEN || '';
    return 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
  }

  private base(): string {
    return `${this.env.TWILIO_API_BASE || 'https://api.twilio.com'}/2010-04-01/Accounts/${encodeURIComponent(this.env.TWILIO_ACCOUNT_SID || '')}`;
  }

  async dial(req: DialRequest): Promise<{ sid: string }> {
    const body = new URLSearchParams();
    body.set('To', req.to);
    body.set('From', this.env.TWILIO_FROM_NUMBER || '');
    body.set('Twiml', req.twiml);
    body.set('StatusCallback', req.statusCallback);
    body.set('StatusCallbackMethod', 'POST');
    for (const ev of ['initiated', 'ringing', 'answered', 'completed']) body.append('StatusCallbackEvent', ev);
    body.set('TimeLimit', String(req.timeLimitSec));
    body.set('Timeout', String(req.ringTimeoutSec));
    let res;
    try {
      res = await this.fetchImpl(`${this.base()}/Calls.json`, {
        method: 'POST',
        headers: { Authorization: this.auth(), 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
    } catch {
      throw new TelephonyError('CALL_PROVIDER_UNREACHABLE', 'Could not reach Twilio.');
    }
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j?.sid) {
      // Twilio error codes are safe to show (no secrets); the message may include the number, keep it short.
      throw new TelephonyError(res.status === 401 ? 'CALL_PROVIDER_AUTH' : 'CALL_PROVIDER_REJECTED', `Twilio refused the call (HTTP ${res.status}${j?.code ? `, code ${j.code}` : ''}).`);
    }
    return { sid: String(j.sid) };
  }

  async hangup(sid: string): Promise<void> {
    try {
      await this.fetchImpl(`${this.base()}/Calls/${encodeURIComponent(sid)}.json`, {
        method: 'POST',
        headers: { Authorization: this.auth(), 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'Status=completed',
      });
    } catch { /* the call also ends when the stream closes and at TimeLimit */ }
  }

  validateWebhook(fullUrl: string, params: Record<string, string>, signature: string | undefined): boolean {
    const token = this.env.TWILIO_AUTH_TOKEN;
    if (!token || !signature) return false;
    return safeEqual(twilioSignature(token, fullUrl, params), signature);
  }
}

/** Exotel is named in the brief as an alternative; it is not built. Choosing it gives a clear error. */
export class NotBuiltTelephony implements Telephony {
  constructor(readonly name: string) {}
  missing() { return [`CALL_PROVIDER=${this.name} (not built; use twilio)`]; }
  async dial(): Promise<{ sid: string }> { throw new TelephonyError('CALL_PROVIDER_NOT_BUILT', `${this.name} is not built.`); }
  async hangup() {}
  validateWebhook() { return false; }
}

export function telephonyFromEnv(env: NodeJS.ProcessEnv = process.env): Telephony {
  const p = (env.CALL_PROVIDER || 'twilio').toLowerCase();
  return p === 'twilio' ? new TwilioTelephony(env) : new NotBuiltTelephony(p);
}
