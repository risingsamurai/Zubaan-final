// Zubaan Phone Karega — fake telephony + mocked Gemini Live (a local WebSocket server). Nothing real is dialled.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import fs from 'fs';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { db, initDb, dataDir } from './db.js';
import { seedData } from './seed.js';
import { apiRouter, executeProposal } from './routes/api.js';
import { callsRouter } from './routes/calls.js';
import {
  attachCallStream, setTelephony, setCallLimitMs, resetCallSessions, addContact, reconcileRipples,
} from './phoneCall.js';
import { twilioSignature, streamTwiml, type Telephony, type DialRequest } from './telephony/twilio.js';
import { mulawToLinear, linearToMulaw, mulawEncode, mulawDecode, resample, phoneToGemini, geminiToPhone, pcm16ToBuffer, pcm16FromBuffer } from './telephony/audio.js';

const AUTH = 'test-auth-token';
class FakeTelephony implements Telephony {
  readonly name = 'twilio';
  dials: DialRequest[] = [];
  hangups: string[] = [];
  fail = false;
  missing() { return []; }
  async dial(req: DialRequest) { if (this.fail) throw Object.assign(new Error('x'), { code: 'CALL_PROVIDER_REJECTED' }); this.dials.push(req); return { sid: `CA${this.dials.length}` }; }
  async hangup(sid: string) { this.hangups.push(sid); }
  validateWebhook(url: string, params: Record<string, string>, sig?: string) { return !!sig && twilioSignature(AUTH, url, params) === sig; }
}

const sine = (n: number, rate: number, hz = 440, amp = 8000) => Int16Array.from({ length: n }, (_, i) => Math.round(amp * Math.sin((2 * Math.PI * hz * i) / rate)));
const rms = (a: Int16Array) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / Math.max(1, a.length));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(fn: () => boolean, ms = 4000) { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timeout waiting'); await sleep(20); } }

describe('phone audio conversion', () => {
  it('mu-law round trip stays within G.711 quantisation error', () => {
    for (const v of [0, 1, -1, 100, -100, 1000, -1000, 8000, -8000, 32000, -32000]) {
      const back = mulawToLinear(linearToMulaw(v));
      expect(Math.abs(back - v)).toBeLessThanOrEqual(Math.max(8, Math.abs(v) * 0.07));
    }
    for (let b = 0; b < 256; b++) expect(linearToMulaw(mulawToLinear(b))).toBe(b === 0x7f ? 0xff : b); // +0 and -0 share a value
  });
  it('8 kHz -> 16 kHz doubles length and keeps level', () => {
    const x = sine(800, 8000);
    const y = resample(x, 8000, 16000);
    expect(y.length).toBe(1600);
    expect(Math.abs(rms(y) - rms(x)) / rms(x)).toBeLessThan(0.05);
  });
  it('24 kHz -> 8 kHz thirds length, keeps a 440 Hz tone, damps a 7 kHz tone', () => {
    const lo = resample(sine(2400, 24000, 440), 24000, 8000);
    const hi = resample(sine(2400, 24000, 7000), 24000, 8000);
    expect(lo.length).toBe(800);
    expect(rms(lo)).toBeGreaterThan(5000);
    expect(rms(hi)).toBeLessThan(rms(lo) / 2);
  });
  it('phone <-> Gemini payload helpers', () => {
    const phone = mulawEncode(sine(160, 8000)).toString('base64'); // one 20 ms Twilio frame
    const toGem = Buffer.from(phoneToGemini(phone), 'base64');
    expect(toGem.length).toBe(320 * 2); // 320 samples of PCM16 at 16 kHz
    const fromGem = Buffer.from(geminiToPhone(pcm16ToBuffer(sine(480, 24000)).toString('base64')), 'base64');
    expect(fromGem.length).toBe(160); // 20 ms of mu-law at 8 kHz
    expect(pcm16FromBuffer(pcm16ToBuffer(Int16Array.from([1, -2, 300]))).join()).toBe('1,-2,300');
    expect(mulawDecode(Buffer.from([0xff])).length).toBe(1);
  });
});

describe('Twilio signature', () => {
  it("matches Twilio's documented example", () => {
    const sig = twilioSignature('12345', 'https://mycompany.com/myapp.php?foo=1&bar=2', {
      CallSid: 'CA1234567890ABCDE', Caller: '+14158675310', Digits: '1234', From: '+14158675310', To: '+18005551212',
    });
    expect(sig).toBe('GvWf1cFY/Q7PnoempGyD5oXAezc=');
  });
  it('stream TwiML is bidirectional <Connect><Stream> with parameters, escaped', () => {
    const x = streamTwiml('wss://shop.example/api/calls/stream', { call_id: '7', key: 'a"b' });
    expect(x).toContain('<Connect><Stream url="wss://shop.example/api/calls/stream">');
    expect(x).toContain('<Parameter name="key" value="a&quot;b"/>');
  });
});

describe('Phone Karega — server flow', () => {
  let server: http.Server;
  let base: string;
  let gemini: WebSocketServer;
  let geminiPort: number;
  const tel = new FakeTelephony();
  const env = { ...process.env };
  // what the mock Gemini Live server saw
  let setupMsg: any = null;
  let audioIn = 0;
  let shop = '';
  let script: 'answer' | 'silent' | 'bad_tool' = 'answer';
  const toolReplies: any[] = [];

  const post = async (p: string, body: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { status: r.status, j: await r.json().catch(() => ({})) as any };
  };

  beforeAll(async () => {
    initDb();
    db.exec("DELETE FROM contacts; DELETE FROM calls;");
    seedData(); // same shared test database as the other suites; seeds only when empty
    shop = (db.prepare('SELECT name FROM owners WHERE id = 1').get() as any).name;
    // mock Gemini Live
    gemini = new WebSocketServer({ port: 0 });
    geminiPort = (gemini.address() as AddressInfo).port;
    gemini.on('connection', (ws) => {
      ws.on('message', (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.setup) { setupMsg = m.setup; ws.send(JSON.stringify({ setupComplete: {} })); return; }
        if (m.clientContent) {
          if (script === 'silent') return;
          ws.send(JSON.stringify({ serverContent: { outputTranscription: { text: 'Namaste, main Ramesh Cloth Store ki AI sahayak bol rahi hoon.' } } }));
          ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm16ToBuffer(sine(480, 24000)).toString('base64') } }] } } }));
          return;
        }
        if (m.realtimeInput?.audio) {
          audioIn++;
          if (audioIn === 2) {
            ws.send(JSON.stringify({ serverContent: { inputTranscription: { text: 'kapda parson aa jayega, 14 tarikh ko' } } }));
            if (script === 'bad_tool') ws.send(JSON.stringify({ toolCall: { functionCalls: [{ id: 'x1', name: 'dial_number', args: { number: '+911111111111' } }] } }));
            ws.send(JSON.stringify({ toolCall: { functionCalls: [{ id: 't1', name: 'record_answer', args: { answer_text: 'parson aa jayega, 14 tarikh ko', date: '2099-01-01' } }] } }));
          }
          return;
        }
        if (m.toolResponse) {
          const r = m.toolResponse.functionResponses[0];
          toolReplies.push(r);
          if (r.name === 'record_answer') ws.send(JSON.stringify({ toolCall: { functionCalls: [{ id: 't2', name: 'end_call', args: { reason: 'answered' } }] } }));
        }
      });
    });
    process.env.GEMINI_LIVE_URL = `ws://127.0.0.1:${geminiPort}/live`;
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    process.env.PUBLIC_BASE_URL = 'https://shop.example';
    process.env.CALL_ALLOWLIST = '+919876500001, 98765 00002';
    setTelephony(tel);
    const app = express();
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));
    app.use('/api', apiRouter);
    app.use('/api', callsRouter);
    server = app.listen(0);
    attachCallStream(server);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    addContact(1, 'Gupta Supplier', '98765 00001', 'supplier', 'hi');
    addContact(1, 'Ravi Kumar', '98765 00002', 'customer', 'en');
    addContact(1, 'Anil Not Allowed', '98765 00009', 'karigar', 'hi');
    db.prepare("INSERT INTO dependencies (owner_id, name, kind, status, expected_date, supplier, created_at) VALUES (1, 'Kapda', 'material', 'needed', '2026-01-01', 'Gupta Supplier', ?)").run(new Date().toISOString());
  });

  afterAll(async () => {
    resetCallSessions();
    server.close();
    gemini.close();
    Object.assign(process.env, env);
    for (const k of ['GEMINI_LIVE_URL', 'CALL_ALLOWLIST']) if (!(k in env)) delete process.env[k];
    if (!('GEMINI_API_KEY' in env)) delete process.env.GEMINI_API_KEY;
    if (!('PUBLIC_BASE_URL' in env)) delete process.env.PUBLIC_BASE_URL;
  });

  beforeEach(() => { setCallLimitMs(90_000); script = 'answer'; audioIn = 0; setupMsg = null; });

  it('refuses a saved contact that is not on the allowlist (and never dials)', async () => {
    const before = tel.dials.length;
    const r = await post('/api/calls/plan', { text: 'Anil ko phone karke batao kal aana', lang: 'hi' });
    expect(r.status).toBe(403);
    expect(r.j.error).toBe('CALL_NOT_ALLOWED');
    expect(r.j.next_step).toMatch(/CALL_ALLOWLIST/);
    expect(r.j.fallback.whatsapp).toMatch(/^https:\/\/wa\.me\/919876500009/);
    expect(tel.dials.length).toBe(before);
  });

  it('refuses a name that is not a saved contact', async () => {
    const r = await post('/api/calls/plan', { text: 'Mohan ko phone karke batao order ready hai', lang: 'hi' });
    expect(r.status).toBe(404);
    expect(r.j.error).toBe('CALL_NOT_A_CONTACT');
  });

  it('no credentials: clear error + WhatsApp fallback, nothing simulated', async () => {
    const key = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const r = await post('/api/calls/plan', { text: 'Ravi ko phone karke batao order ready hai', lang: 'en' });
    process.env.GEMINI_API_KEY = key;
    expect(r.status).toBe(503);
    expect(r.j.error).toBe('CALL_NOT_SET_UP');
    expect(r.j.message).toContain('GEMINI_API_KEY');
    expect(r.j.fallback.whatsapp).toContain('wa.me/919876500002');
    expect(db.prepare("SELECT COUNT(*) AS n FROM calls WHERE status NOT IN ('cancelled','expired','failed')").get()).toEqual({ n: 0 });
  });

  it('plans without dialling; dial needs the one-time token from the plan', async () => {
    const before = tel.dials.length;
    const plan = await post('/api/calls/plan', { text: 'Ravi ko phone karke batao order ready hai', lang: 'hi' });
    expect(plan.status).toBe(200);
    expect(plan.j.say).toMatch(/Ravi Kumar .*…0002.*Haan boliye/);
    expect(plan.j.call.status).toBe('planned');
    expect(tel.dials.length).toBe(before);
    const bad = await post(`/api/calls/${plan.j.call.id}/dial`, { confirm_token: 'wrong' });
    expect(bad.status).toBe(403);
    expect(tel.dials.length).toBe(before);
    const cancel = await post(`/api/calls/${plan.j.call.id}/cancel`, {});
    expect(cancel.j.cancelled).toBe(true);
    const late = await post(`/api/calls/${plan.j.call.id}/dial`, { confirm_token: plan.j.confirm_token });
    expect(late.status).toBe(409);
    expect(tel.dials.length).toBe(before);
  });

  it('rejects a status webhook with a bad signature; accepts a good one', async () => {
    const plan = await post('/api/calls/plan', { text: 'Ravi ko phone karke batao order ready hai', lang: 'hi' });
    const d = await post(`/api/calls/${plan.j.call.id}/dial`, { confirm_token: plan.j.confirm_token });
    expect(d.status).toBe(200);
    const sid = `CA${tel.dials.length}`;
    const params = { CallSid: sid, CallStatus: 'ringing' };
    const url = `https://shop.example/api/calls/status/${plan.j.call.id}`;
    const form = new URLSearchParams(params).toString();
    const badR = await fetch(`${base}/api/calls/status/${plan.j.call.id}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': 'AAAA' }, body: form });
    expect(badR.status).toBe(403);
    const noneR = await fetch(`${base}/api/calls/status/${plan.j.call.id}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
    expect(noneR.status).toBe(403);
    expect((db.prepare('SELECT status FROM calls WHERE id = ?').get(plan.j.call.id) as any).status).toBe('dialing');
    const goodR = await fetch(`${base}/api/calls/status/${plan.j.call.id}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': twilioSignature(AUTH, url, params) }, body: form });
    expect(goodR.status).toBe(200);
    expect((db.prepare('SELECT status FROM calls WHERE id = ?').get(plan.j.call.id) as any).status).toBe('ringing');
    // provider says no-answer -> ended
    const p2 = { CallSid: sid, CallStatus: 'no-answer' };
    await fetch(`${base}/api/calls/status/${plan.j.call.id}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': twilioSignature(AUTH, url, p2) }, body: new URLSearchParams(p2).toString() });
    await until(() => (db.prepare('SELECT status FROM calls WHERE id = ?').get(plan.j.call.id) as any).status === 'no_answer');
  });

  async function connectPhone(dial: DialRequest) {
    const callId = dial.twiml.match(/name="call_id" value="(\d+)"/)![1];
    const key = dial.twiml.match(/name="key" value="([0-9a-f]+)"/)![1];
    const ws = new WebSocket(base.replace('http', 'ws') + '/api/calls/stream');
    const got: any[] = [];
    ws.on('message', (m) => got.push(JSON.parse(m.toString())));
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ event: 'connected', protocol: 'Call', version: '1.0.0' }));
    ws.send(JSON.stringify({ event: 'start', sequenceNumber: '1', streamSid: 'MZ1', start: { streamSid: 'MZ1', callSid: 'CAx', tracks: ['inbound'], customParameters: { call_id: callId, key }, mediaFormat: { encoding: 'audio/x-mulaw', sampleRate: 8000, channels: 1 } } }));
    const frame = () => ws.send(JSON.stringify({ event: 'media', streamSid: 'MZ1', media: { track: 'inbound', payload: mulawEncode(sine(160, 8000)).toString('base64') } }));
    return { ws, got, frame, callId: Number(callId), key };
  }

  it('full call: AI disclosure first, audio both ways, answer parsed by code, ChainMind ripple via the existing haan path, no audio stored', async () => {
    const audioDir = path.join(dataDir, 'audio');
    const audioBefore = fs.existsSync(audioDir) ? fs.readdirSync(audioDir).length : 0;
    const plan = await post('/api/calls/plan', { text: 'Supplier ko phone karke pucho kapda kab aayega', lang: 'hi' });
    expect(plan.status).toBe(200);
    expect(plan.j.call.contact_name).toBe('Gupta Supplier');
    expect(plan.j.call.dependency_name).toBe('Kapda');
    const d = await post(`/api/calls/${plan.j.call.id}/dial`, { confirm_token: plan.j.confirm_token });
    expect(d.status).toBe(200);
    const dial = tel.dials[tel.dials.length - 1];
    expect(dial.to).toBe('+919876500001');
    expect(dial.timeLimitSec).toBeLessThanOrEqual(95);
    expect(dial.statusCallback).toBe(`https://shop.example/api/calls/status/${plan.j.call.id}`);
    expect(dial.twiml).toContain('wss://shop.example/api/calls/stream');

    const phone = await connectPhone(dial);
    await until(() => setupMsg !== null);
    expect(setupMsg.tools[0].functionDeclarations.map((f: any) => f.name)).toEqual(['record_answer', 'end_call']);
    expect(setupMsg.speechConfig.languageCode).toBe('hi-IN');
    expect(setupMsg.systemInstruction.parts[0].text).toContain(`Namaste, main ${shop} ki AI sahayak bol rahi hoon`);
    expect(setupMsg.systemInstruction.parts[0].text).toContain('kapda kab aayega');
    await until(() => phone.got.some((m) => m.event === 'media'));
    const out = phone.got.find((m) => m.event === 'media');
    expect(out.streamSid).toBe('MZ1');
    expect(Buffer.from(out.media.payload, 'base64').length).toBe(160); // 24k PCM -> 8k mu-law
    phone.frame(); phone.frame(); phone.frame();
    await until(() => (db.prepare('SELECT status FROM calls WHERE id = ?').get(plan.j.call.id) as any).status === 'completed', 6000);
    const row = db.prepare('SELECT * FROM calls WHERE id = ?').get(plan.j.call.id) as any;
    expect(row.answer_text).toBe('parson aa jayega, 14 tarikh ko');
    // code parsed "parson" relative to today in IST; the AI's extra "date" argument was ignored
    expect(row.answer_date).not.toBe('2099-01-01');
    expect(row.answer_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const lines = JSON.parse(row.transcript_json);
    expect(lines[0]).toMatchObject({ who: 'ai' });
    expect(lines[0].text).toMatch(/AI sahayak/);
    expect(lines.some((l: any) => l.who === 'them')).toBe(true);
    expect(tel.hangups).toContain(`CA${tel.dials.length}`);
    expect(row.ripple_status).toBe('ready');
    // nothing written to the audio folder by the call
    expect(fs.existsSync(audioDir) ? fs.readdirSync(audioDir).length : 0).toBe(audioBefore);
    expect(Object.keys(row).some((k) => /audio|recording/.test(k))).toBe(false);

    // ripple: a normal dep.delay proposal; dependency untouched until "haan"
    const latest = await (await fetch(`${base}/api/calls/latest?lang=hi`)).json() as any;
    expect(latest.answer_line).toMatch(/Gupta Supplier ne kaha/);
    const rp = await post(`/api/calls/${plan.j.call.id}/ripple`, { lang: 'hi' });
    expect(rp.status).toBe(200);
    expect(rp.j.proposal.kind).toBe('dep.delay');
    expect(rp.j.say).toMatch(/ChainMind update karoon\? Haan boliye/);
    expect((db.prepare("SELECT status, expected_date FROM dependencies WHERE name = 'Kapda'").get() as any)).toEqual({ status: 'needed', expected_date: '2026-01-01' });
    executeProposal(rp.j.proposal.id, 1); // the existing "haan" path
    reconcileRipples();
    const dep = db.prepare("SELECT status, expected_date FROM dependencies WHERE name = 'Kapda'").get() as any;
    expect(dep.status).toBe('delayed');
    expect(dep.expected_date).toBe(row.answer_date);
    expect((db.prepare('SELECT ripple_status FROM calls WHERE id = ?').get(plan.j.call.id) as any).ripple_status).toBe('done');
    phone.ws.close();
  });

  it('a tool outside the allow-list is refused on the call', async () => {
    script = 'bad_tool';
    const plan = await post('/api/calls/plan', { text: 'Ravi ko phone karke batao order ready hai', lang: 'en' });
    await post(`/api/calls/${plan.j.call.id}/dial`, { confirm_token: plan.j.confirm_token });
    const before = tel.dials.length;
    const phone = await connectPhone(tel.dials[tel.dials.length - 1]);
    await until(() => setupMsg !== null);
    expect(setupMsg.speechConfig.languageCode).toBe('en-IN'); // the contact's language
    phone.frame(); phone.frame();
    await until(() => (db.prepare('SELECT status FROM calls WHERE id = ?').get(plan.j.call.id) as any).status === 'completed', 6000);
    expect(tel.dials.length).toBe(before); // "dial_number" did nothing
    expect(toolReplies.find((r) => r.id === 'x1')?.response).toEqual({ error: 'This tool does not exist on this call.' });
    phone.ws.close();
  });

  it('a stream with the wrong key is dropped', async () => {
    const plan = await post('/api/calls/plan', { text: 'Ravi ko phone karke batao order ready hai', lang: 'en' });
    await post(`/api/calls/${plan.j.call.id}/dial`, { confirm_token: plan.j.confirm_token });
    const dial = tel.dials[tel.dials.length - 1];
    const ws = new WebSocket(base.replace('http', 'ws') + '/api/calls/stream');
    await new Promise((r) => ws.on('open', r));
    const closed = new Promise((r) => ws.on('close', r));
    ws.send(JSON.stringify({ event: 'start', streamSid: 'MZ9', start: { customParameters: { call_id: dial.twiml.match(/call_id" value="(\d+)/)![1], key: 'deadbeef' } } }));
    await closed;
    expect((db.prepare('SELECT status FROM calls WHERE id = ?').get(plan.j.call.id) as any).status).toBe('dialing');
    await post('/api/calls/hangup', { lang: 'en' });
    expect((db.prepare('SELECT status FROM calls WHERE id = ?').get(plan.j.call.id) as any).status).toBe('hung_up');
  });

  it('ends the call at the time limit (90 s in production; shortened here)', async () => {
    script = 'silent';
    setCallLimitMs(300);
    const plan = await post('/api/calls/plan', { text: 'Ravi ko phone karke batao order ready hai', lang: 'en' });
    await post(`/api/calls/${plan.j.call.id}/dial`, { confirm_token: plan.j.confirm_token });
    const phone = await connectPhone(tel.dials[tel.dials.length - 1]);
    await until(() => (db.prepare('SELECT status FROM calls WHERE id = ?').get(plan.j.call.id) as any).status === 'timeout', 3000);
    expect(tel.hangups).toContain(`CA${tel.dials.length}`);
    await until(() => phone.ws.readyState === WebSocket.CLOSED, 2000);
  });

  it('"call band karo" hangs up a live call', async () => {
    script = 'silent';
    const plan = await post('/api/calls/plan', { text: 'Ravi ko phone karke batao order ready hai', lang: 'hi' });
    await post(`/api/calls/${plan.j.call.id}/dial`, { confirm_token: plan.j.confirm_token });
    await connectPhone(tel.dials[tel.dials.length - 1]);
    await until(() => (db.prepare('SELECT status FROM calls WHERE id = ?').get(plan.j.call.id) as any).status === 'in_progress');
    const busy = await post('/api/calls/plan', { text: 'Supplier ko phone karke pucho kapda kab aayega', lang: 'hi' });
    expect(busy.j.error).toBe('CALL_BUSY');
    const h = await post('/api/calls/hangup', { lang: 'hi' });
    expect(h.j.say).toBe('Call band kar di.');
    expect((db.prepare('SELECT status FROM calls WHERE id = ?').get(plan.j.call.id) as any).status).toBe('hung_up');
  });

  it('provider failure: error code + fallback, no fake call', async () => {
    tel.fail = true;
    const plan = await post('/api/calls/plan', { text: 'Ravi ko phone karke batao order ready hai', lang: 'en' });
    const d = await post(`/api/calls/${plan.j.call.id}/dial`, { confirm_token: plan.j.confirm_token });
    tel.fail = false;
    expect(d.status).toBe(502);
    expect(d.j.fallback.whatsapp).toContain('wa.me/919876500002');
    const row = db.prepare('SELECT status, transcript_json FROM calls WHERE id = ?').get(plan.j.call.id) as any;
    expect(row.status).toBe('failed');
    expect(row.transcript_json).toBe('[]');
  });
});
