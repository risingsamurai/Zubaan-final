// server/phoneCall.ts — "Zubaan Phone Karega".
// Owner: "Supplier ko phone karke pucho kapda kab aayega" -> plan (saved contact AND allowlist) -> read-back ->
// "haan" (client) -> dial with a one-time confirm token -> Twilio <Connect><Stream> <-> Gemini Live bridge.
// The AI on the call has two tools only (record_answer, end_call), opens with the AI disclosure line, and the
// call ends at 90 s. CODE parses the answer date. "ChainMind update karoon?" -> "haan" runs the EXISTING
// dep.delay proposal through the existing confirm path; a listener then records the new expected date.
// Stored: transcript text, parsed answer, status. Never call audio. No credentials: clear error + WhatsApp fallback.
import { shareUpgradeBlocked } from './shareGuard.js';
import crypto from 'crypto';
import type { Server as HttpServer, IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { WebSocketServer, WebSocket } from 'ws';
import { db } from './db.js';
import { createProposal } from './assistant.js';
import { broadcast, onDataChange } from './dataBus.js';
import { telephonyFromEnv, streamTwiml, TelephonyError, type Telephony } from './telephony/twilio.js';
import { openLiveSession, type LiveSession, type LiveCallbacks } from './telephony/geminiLive.js';
import { phoneToGemini, geminiToPhone } from './telephony/audio.js';
import {
  normalisePhone, parseAllowlist, maskPhone, parseCallAnswerDate, callText, callLang, callDateText, isCallTool,
  CALL_MAX_SECONDS, CALL_LANGUAGE, type CallCommand, type CallIntent,
} from '@zubaan/shared';

// ── injectable parts (tests use a fake telephony and a mock Gemini Live socket) ──
let telephony: Telephony = telephonyFromEnv();
type LiveFactory = (opts: { systemText: string; languageCode: string }, cb: LiveCallbacks) => LiveSession;
let liveFactory: LiveFactory = (o, cb) => openLiveSession(o, cb);
let callLimitMs = CALL_MAX_SECONDS * 1000;
export function setTelephony(t: Telephony) { telephony = t; }
export function getTelephony() { return telephony; }
export function setLiveFactory(f: LiveFactory) { liveFactory = f; }
export function setCallLimitMs(ms: number) { callLimitMs = ms; }

const CONFIRM_WINDOW_MS = 2 * 60 * 1000;
const RING_TIMEOUT_SEC = 30;
const LIVE_STATES = ['dialing', 'ringing', 'in_progress'];
const END_STATES = ['completed', 'timeout', 'hung_up', 'no_answer', 'busy', 'failed', 'cancelled', 'expired'];
const nowIso = () => new Date().toISOString();
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export class CallError extends Error {
  constructor(public code: string, public say: string, public next_step: string, public status = 400, public fallback: { whatsapp: string } | null = null) { super(say); }
}

export interface CallRow {
  id: number; owner_id: number; contact_name: string; phone: string; intent: CallIntent; topic: string; lang: string; status: string;
  confirm_hash: string | null; stream_hash: string | null; provider: string | null; provider_sid: string | null; dependency_id: number | null;
  transcript_json: string; answer_text: string | null; answer_date: string | null; ripple_proposal_id: number | null; ripple_status: string | null;
  error_code: string | null; created_at: string; dialed_at: string | null; answered_at: string | null; ended_at: string | null;
}
type Line = { who: 'ai' | 'them'; text: string; at: string };

const getCall = (id: number) => db.prepare('SELECT * FROM calls WHERE id = ?').get(id) as CallRow | undefined;
const shopName = (owner: number) => (db.prepare('SELECT name FROM owners WHERE id = ?').get(owner) as { name: string } | undefined)?.name || 'the shop';

// ── setup checks ──
export function publicBase(env: NodeJS.ProcessEnv = process.env): { url: string | null; warning: 'tunnel' | null; problem: string | null } {
  const raw = (env.PUBLIC_BASE_URL || '').trim().replace(/\/$/, '');
  if (!raw) return { url: null, warning: null, problem: 'PUBLIC_BASE_URL' };
  if (!/^https:\/\//.test(raw) || /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(raw)) return { url: null, warning: null, problem: 'PUBLIC_BASE_URL (https, not localhost)' };
  return { url: raw, warning: /trycloudflare\.com/.test(raw) ? 'tunnel' : null, problem: null };
}

export function callSetup(env: NodeJS.ProcessEnv = process.env) {
  const missing = [...telephony.missing()];
  if (!env.GEMINI_API_KEY) missing.push('GEMINI_API_KEY');
  const pub = publicBase(env);
  const allow = parseAllowlist(env.CALL_ALLOWLIST);
  if (!allow.size) missing.push('CALL_ALLOWLIST');
  return { provider: telephony.name, missing, public_ok: !pub.problem, public_problem: pub.problem, warning: pub.warning, allowlist_count: allow.size, ready: !missing.length && !pub.problem };
}

// ── contacts ──
export interface ContactRow { id: number; owner_id: number; name: string; phone: string; role: string; language: string | null; created_at: string }
export function listContacts(owner: number): ContactRow[] {
  return db.prepare('SELECT * FROM contacts WHERE owner_id = ? ORDER BY name').all(owner) as ContactRow[];
}
export function addContact(owner: number, name: string, phone: string, role: string, language: string | null): ContactRow {
  const n = name.trim().slice(0, 60);
  const p = normalisePhone(phone);
  if (!n) throw new CallError('CONTACT_NAME_MISSING', 'Name is empty.', 'Type the contact name.');
  if (!p) throw new CallError('CONTACT_PHONE_INVALID', 'That is not a valid mobile number.', 'Type a 10-digit mobile number.');
  const r = ['supplier', 'customer', 'karigar', 'other'].includes(role) ? role : 'other';
  const info = db.prepare('INSERT INTO contacts (owner_id, name, phone, role, language, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(owner, n, p, r, language ? callLang(language) : null, nowIso());
  broadcast('contact.changed');
  return db.prepare('SELECT * FROM contacts WHERE id = ?').get(Number(info.lastInsertRowid)) as ContactRow;
}
export function removeContact(owner: number, id: number): boolean {
  const ok = db.prepare('DELETE FROM contacts WHERE id = ? AND owner_id = ?').run(id, owner).changes > 0;
  if (ok) broadcast('contact.changed');
  return ok;
}

const SUPPLIER_WORDS = /^(supplier|suppliers|sapplayar|saplayar|vendor|wholesaler|सप्लायर|सप्लायरला|ಸಪ್ಲೈಯರ್|ಸಪ್ಲೈಯರ್‌|सप्लायर्स)$/;
const KARIGAR_WORDS = /^(karigar|kaarigar|कारीगर|ಕಾರಿಗರ್|कारागीर)$/;

interface Candidate { name: string; phone: string | null; language: string | null; role: string }
/** Saved contacts first, then customers with a saved phone. Exact name, then name-word match; "supplier" means role. */
export function findCallTargets(owner: number, target: string): Candidate[] {
  const t = target.trim().toLowerCase();
  const contacts = listContacts(owner);
  const customers = db.prepare("SELECT name, phone, language FROM customers WHERE owner_id = ? AND phone IS NOT NULL AND phone != ''").all(owner) as Array<{ name: string; phone: string; language: string | null }>;
  const all: Candidate[] = [
    ...contacts.map((c) => ({ name: c.name, phone: c.phone, language: c.language, role: c.role })),
    ...customers.map((c) => ({ name: c.name, phone: c.phone, language: c.language, role: 'customer' })),
  ];
  let found: Candidate[];
  if (SUPPLIER_WORDS.test(t)) found = all.filter((c) => c.role === 'supplier');
  else if (KARIGAR_WORDS.test(t)) found = all.filter((c) => c.role === 'karigar');
  else {
    found = all.filter((c) => c.name.toLowerCase() === t);
    if (!found.length) found = all.filter((c) => c.name.toLowerCase().split(/\s+/).some((w) => w === t || (t.length >= 3 && w.startsWith(t))) || c.name.toLowerCase().startsWith(t + ' '));
  }
  const seen = new Set<string>();
  return found.filter((c) => { const k = `${c.name.toLowerCase()}|${normalisePhone(c.phone) || c.phone}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

function findDependency(owner: number, topic: string, contactName: string): { id: number; name: string; expected_date: string | null } | null {
  const deps = db.prepare("SELECT id, name, supplier, expected_date, status FROM dependencies WHERE owner_id = ? AND status NOT IN ('received','done','arrived') ORDER BY id DESC").all(owner) as Array<{ id: number; name: string; supplier: string | null; expected_date: string | null }>;
  const words = new Set(topic.toLowerCase().split(/[^a-zऀ-ॿಀ-೿]+/).filter((w) => w.length >= 3));
  const byTopic = deps.find((d) => d.name.toLowerCase().split(/\s+/).some((w) => words.has(w) || [...words].some((x) => x.length >= 4 && (w.startsWith(x) || x.startsWith(w)))));
  if (byTopic) return byTopic;
  const bySupplier = deps.filter((d) => d.supplier && d.supplier.toLowerCase() === contactName.toLowerCase());
  return bySupplier.length === 1 ? bySupplier[0] : null;
}

function whatsappFallback(owner: number, cand: { name: string; phone: string | null } | null, intent: CallIntent, topic: string, lang: string) {
  const p = cand ? normalisePhone(cand.phone) : null;
  if (!p) return null;
  const msg = callText(lang, intent === 'ask' ? 'fallbackMsgAsk' : 'fallbackMsgTell', { name: cand!.name, shop: shopName(owner), topic });
  return { whatsapp: `https://wa.me/${p.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}` };
}

// ── plan: nothing is dialled here ──
export function planCall(owner: number, cmd: Extract<CallCommand, { kind: 'call' }>, lang: string, env: NodeJS.ProcessEnv = process.env) {
  expireStalePlans();
  const live = db.prepare(`SELECT id FROM calls WHERE owner_id = ? AND status IN (${LIVE_STATES.map(() => '?').join(',')})`).get(owner, ...LIVE_STATES);
  if (live) throw new CallError('CALL_BUSY', callText(lang, 'busyCall'), 'Say "call band karo" to end it first.', 409);
  const cands = findCallTargets(owner, cmd.target);
  if (!cands.length) throw new CallError('CALL_NOT_A_CONTACT', callText(lang, 'notContact', { name: cmd.target }), 'Settings → Phone contacts: add the name and number.', 404);
  if (cands.length > 1) {
    throw new CallError('CALL_AMBIGUOUS', callText(lang, 'ambiguous', { name: cmd.target, n: cands.length, list: cands.slice(0, 4).map((c) => c.name).join(', ') }), 'Say the full name.', 409);
  }
  const c = cands[0];
  const phone = normalisePhone(c.phone);
  if (!phone) throw new CallError('CALL_NO_PHONE', callText(lang, 'noPhone', { name: c.name }), 'Save a 10-digit mobile number for this contact.', 400);
  const fallback = whatsappFallback(owner, c, cmd.intent, cmd.topic, lang);
  if (!parseAllowlist(env.CALL_ALLOWLIST).has(phone)) {
    throw new CallError('CALL_NOT_ALLOWED', callText(lang, 'notAllowed', { name: c.name }), `Add ${maskPhone(phone)} to CALL_ALLOWLIST in the server .env and restart.`, 403, fallback);
  }
  const setup = callSetup(env);
  if (setup.missing.length) {
    throw new CallError('CALL_NOT_SET_UP', callText(lang, 'notSetUp', { code: 'CALL_NOT_SET_UP', missing: setup.missing.join(', ') }), `Add ${setup.missing.join(', ')} to the server .env (see .env.example), then restart.`, 503, fallback);
  }
  if (setup.public_problem) {
    throw new CallError('CALL_NO_PUBLIC_URL', callText(lang, 'noPublicUrl'), 'Set PUBLIC_BASE_URL to the https tunnel or domain address and restart.', 503, fallback);
  }
  const callLanguage = callLang(c.language || lang);
  const dep = cmd.intent === 'ask' ? findDependency(owner, cmd.topic, c.name) : null;
  const token = crypto.randomBytes(16).toString('hex');
  const info = db.prepare(`INSERT INTO calls (owner_id, contact_name, phone, intent, topic, lang, status, confirm_hash, provider, dependency_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'planned', ?, ?, ?, ?)`).run(owner, c.name, phone, cmd.intent, cmd.topic.slice(0, 200), callLanguage, sha(token), telephony.name, dep?.id ?? null, nowIso());
  const id = Number(info.lastInsertRowid);
  broadcast('call.updated');
  return {
    call: publicCall(getCall(id)!),
    confirm_token: token,
    say: callText(lang, cmd.intent === 'ask' ? 'confirmAsk' : 'confirmTell', { name: c.name, phone: maskPhone(phone), topic: cmd.topic }),
    warning: setup.warning ? callText(lang, 'tunnelWarn') : null,
  };
}

function expireStalePlans() {
  const cutoff = new Date(Date.now() - CONFIRM_WINDOW_MS).toISOString();
  const n = db.prepare("UPDATE calls SET status = 'expired', confirm_hash = NULL, ended_at = ? WHERE status = 'planned' AND created_at < ?").run(nowIso(), cutoff).changes;
  if (n) broadcast('call.updated');
}

export function cancelPlanned(owner: number, id: number): boolean {
  const ok = db.prepare("UPDATE calls SET status = 'cancelled', confirm_hash = NULL, ended_at = ? WHERE id = ? AND owner_id = ? AND status = 'planned'").run(nowIso(), id, owner).changes > 0;
  if (ok) broadcast('call.updated');
  return ok;
}

// ── dial: only with the one-time token the plan handed to the owner's screen, after "haan" ──
const sessions = new Map<number, { live: LiveSession | null; phone: WebSocket | null; streamSid: string | null; timers: NodeJS.Timeout[]; lines: Line[] }>();

export async function dialCall(owner: number, id: number, confirmToken: string, env: NodeJS.ProcessEnv = process.env) {
  expireStalePlans();
  const row = getCall(id);
  const lang = row?.lang || 'hi';
  if (!row || row.owner_id !== owner) throw new CallError('CALL_NOT_FOUND', 'No such call.', 'Say the call command again.', 404);
  if (row.status === 'expired') throw new CallError('CALL_CONFIRM_EXPIRED', callText(lang, 'expired'), 'Say the call command again.', 410);
  if (row.status !== 'planned' || !row.confirm_hash) throw new CallError('CALL_ALREADY_HANDLED', 'This call was already handled.', 'Say the call command again for a new call.', 409);
  if (!confirmToken || sha(confirmToken) !== row.confirm_hash) throw new CallError('CALL_CONFIRM_INVALID', 'The confirmation does not match.', 'Say the call command again.', 403);
  // checks again at dial time (env may have changed)
  if (!parseAllowlist(env.CALL_ALLOWLIST).has(row.phone)) throw new CallError('CALL_NOT_ALLOWED', callText(lang, 'notAllowed', { name: row.contact_name }), 'Add the number to CALL_ALLOWLIST.', 403);
  const setup = callSetup(env);
  const pub = publicBase(env);
  if (setup.missing.length || !pub.url) throw new CallError('CALL_NOT_SET_UP', callText(lang, 'notSetUp', { code: 'CALL_NOT_SET_UP', missing: setup.missing.join(', ') || 'PUBLIC_BASE_URL' }), 'See .env.example.', 503);

  const streamKey = crypto.randomBytes(16).toString('hex');
  const claimed = db.prepare("UPDATE calls SET status = 'dialing', confirm_hash = NULL, stream_hash = ?, dialed_at = ? WHERE id = ? AND status = 'planned'").run(sha(streamKey), nowIso(), id).changes;
  if (!claimed) throw new CallError('CALL_ALREADY_HANDLED', 'This call was already handled.', 'Say the call command again.', 409);
  broadcast('call.updated');
  const wss = pub.url.replace(/^https:/, 'wss:') + '/api/calls/stream';
  try {
    const { sid } = await telephony.dial({
      to: row.phone,
      twiml: streamTwiml(wss, { call_id: String(id), key: streamKey }),
      statusCallback: `${pub.url}/api/calls/status/${id}`,
      timeLimitSec: CALL_MAX_SECONDS + 5,
      ringTimeoutSec: RING_TIMEOUT_SEC,
    });
    db.prepare('UPDATE calls SET provider_sid = ? WHERE id = ?').run(sid, id);
    // If the provider can never reach us (wrong PUBLIC_BASE_URL), do not leave a "dialing" card forever.
    const watchdog = setTimeout(() => {
      const r = getCall(id);
      if (r && (r.status === 'dialing' || r.status === 'ringing')) void endCall(id, 'failed', 'CALL_NO_STATUS');
    }, (RING_TIMEOUT_SEC + 30) * 1000);
    watchdog.unref?.();
    sessions.set(id, { live: null, phone: null, streamSid: null, timers: [watchdog], lines: [] });
    broadcast('call.updated');
    return { call: publicCall(getCall(id)!), say: callText(lang, 'dialing', { name: row.contact_name }) };
  } catch (e) {
    const code = e instanceof TelephonyError ? e.code : 'CALL_PROVIDER_ERROR';
    db.prepare("UPDATE calls SET status = 'failed', error_code = ?, stream_hash = NULL, ended_at = ? WHERE id = ?").run(code, nowIso(), id);
    broadcast('call.updated');
    const fb = whatsappFallback(owner, { name: row.contact_name, phone: row.phone }, row.intent, row.topic, lang);
    throw new CallError(code, callText(lang, 'failed', { code }), 'Check the Twilio credentials, the FROM number and account balance; or ask on WhatsApp.', 502, fb);
  }
}

// ── provider status webhook (signature checked in the route) ──
const STATUS_MAP: Record<string, string> = {
  queued: 'dialing', initiated: 'dialing', ringing: 'ringing', 'in-progress': 'in_progress', answered: 'in_progress',
  completed: 'completed', busy: 'busy', 'no-answer': 'no_answer', failed: 'failed', canceled: 'cancelled',
};
export function applyProviderStatus(id: number, providerSid: string, providerStatus: string): boolean {
  const row = getCall(id);
  if (!row || !row.provider_sid || row.provider_sid !== providerSid) return false;
  const next = STATUS_MAP[providerStatus];
  if (!next || END_STATES.includes(row.status)) return true;
  if (END_STATES.includes(next)) { void endCall(id, next, next === 'failed' ? 'CALL_PROVIDER_FAILED' : null); return true; }
  if (next === 'in_progress' && row.status !== 'in_progress') db.prepare("UPDATE calls SET status = 'in_progress', answered_at = COALESCE(answered_at, ?) WHERE id = ?").run(nowIso(), id);
  else if (next !== row.status && row.status !== 'in_progress') db.prepare('UPDATE calls SET status = ? WHERE id = ?').run(next, id);
  broadcast('call.updated');
  return true;
}

// ── ending ──
function rippleStatusFor(row: CallRow): string | null {
  if (row.intent !== 'ask') return null;
  if (!row.answer_date) return row.answer_text ? 'no_date' : null;
  if (!row.dependency_id) return 'no_dep';
  const dep = db.prepare('SELECT expected_date FROM dependencies WHERE id = ?').get(row.dependency_id) as { expected_date: string | null } | undefined;
  if (!dep) return 'no_dep';
  if (dep.expected_date && row.answer_date <= dep.expected_date.slice(0, 10)) return 'on_time';
  return 'ready';
}

export async function endCall(id: number, status: string, errorCode: string | null = null): Promise<void> {
  const s = sessions.get(id);
  sessions.delete(id);
  if (s) {
    s.timers.forEach(clearTimeout);
    try { s.live?.close(); } catch { /* closed */ }
    try { s.phone?.close(); } catch { /* closed */ }
  }
  const row = getCall(id);
  if (!row) return;
  if (!END_STATES.includes(row.status)) {
    if (row.provider_sid) await telephony.hangup(row.provider_sid).catch(() => {});
    const transcript = s?.lines.length ? JSON.stringify(s.lines) : row.transcript_json;
    db.prepare('UPDATE calls SET status = ?, error_code = COALESCE(?, error_code), stream_hash = NULL, transcript_json = ?, ended_at = ? WHERE id = ?')
      .run(status, errorCode, transcript, nowIso(), id);
    const after = getCall(id)!;
    db.prepare('UPDATE calls SET ripple_status = ? WHERE id = ?').run(rippleStatusFor(after), id);
  }
  broadcast('call.updated');
}

export async function hangupByOwner(owner: number, lang: string) {
  const row = db.prepare(`SELECT * FROM calls WHERE owner_id = ? AND status IN ('planned', ${LIVE_STATES.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 1`).get(owner, ...LIVE_STATES) as CallRow | undefined;
  if (!row) return { say: callText(lang, 'noActiveCall'), call: null };
  if (row.status === 'planned') { cancelPlanned(owner, row.id); return { say: callText(lang, 'cancelled'), call: publicCall(getCall(row.id)!) }; }
  await endCall(row.id, 'hung_up');
  return { say: callText(lang, 'hungUp'), call: publicCall(getCall(row.id)!) };
}

// ── the stream bridge ──
export function systemTextFor(row: CallRow): string {
  const L = callLang(row.lang);
  const shop = shopName(row.owner_id);
  return [
    `You are making a short phone call for the shop "${shop}". You are an AI assistant, not a person. Never claim to be human.`,
    `Speak only ${CALL_LANGUAGE[L].name}. Keep sentences short and polite.`,
    `Your very first sentence must be exactly: "${callText(L, 'disclosure', { shop })}"`,
    row.intent === 'ask' ? `Then ask this question from the shop owner: "${row.topic}"` : `Then give this message from the shop owner: "${row.topic}"`,
    'Do not discuss prices, money, payments, discounts or any other topic, and never agree to anything for the shop. If asked, say the owner can call back.',
    "When the person answers, call record_answer with their exact words (do not change dates or numbers). Then thank them and call end_call.",
    'If they are busy, ask you to stop, or it is a wrong number, apologise briefly and call end_call.',
    `The call is limited to ${CALL_MAX_SECONDS} seconds.`,
  ].join('\n');
}

function addLine(id: number, who: Line['who'], text: string) {
  const s = sessions.get(id);
  if (!s) return;
  const last = s.lines[s.lines.length - 1];
  if (last && last.who === who && Date.now() - Date.parse(last.at) < 4000) last.text = (last.text + text).replace(/\s+/g, ' ');
  else s.lines.push({ who, text: text.trim(), at: nowIso() });
  saveTranscriptSoon(id);
}
const saveTimers = new Map<number, NodeJS.Timeout>();
function saveTranscriptSoon(id: number) {
  if (saveTimers.has(id)) return;
  saveTimers.set(id, setTimeout(() => {
    saveTimers.delete(id);
    const s = sessions.get(id);
    if (!s) return;
    db.prepare('UPDATE calls SET transcript_json = ? WHERE id = ?').run(JSON.stringify(s.lines), id);
    broadcast('call.updated');
  }, 400));
}

function recordAnswer(id: number, answer: string) {
  const text = answer.replace(/\s+/g, ' ').trim().slice(0, 500);
  const s = sessions.get(id);
  // CODE parses the date: from the recorded answer first, then from what the person actually said.
  let date = parseCallAnswerDate(text);
  if (!date && s) for (const l of [...s.lines].reverse()) if (l.who === 'them' && (date = parseCallAnswerDate(l.text))) break;
  db.prepare('UPDATE calls SET answer_text = ?, answer_date = ? WHERE id = ?').run(text, date, id);
  broadcast('call.updated');
}

export function handlePhoneSocket(ws: WebSocket) {
  let callId: number | null = null;
  const startTimer = setTimeout(() => { if (callId === null) ws.close(); }, 10_000);
  ws.on('message', (raw) => {
    let m: any;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (m.event === 'start' && callId === null) {
      clearTimeout(startTimer);
      const id = Number(m.start?.customParameters?.call_id);
      const key = String(m.start?.customParameters?.key || '');
      const row = Number.isFinite(id) ? getCall(id) : undefined;
      if (!row || !row.stream_hash || sha(key) !== row.stream_hash || END_STATES.includes(row.status)) { ws.close(); return; }
      callId = id;
      db.prepare("UPDATE calls SET stream_hash = NULL, status = 'in_progress', answered_at = COALESCE(answered_at, ?) WHERE id = ?").run(nowIso(), id);
      const s = sessions.get(id) || { live: null, phone: null, streamSid: null, timers: [], lines: [] };
      s.phone = ws;
      s.streamSid = String(m.streamSid || m.start?.streamSid || '');
      sessions.set(id, s);
      const limit = setTimeout(() => void endCall(id, 'timeout'), callLimitMs);
      limit.unref?.();
      s.timers.push(limit);
      broadcast('call.updated');
      s.live = liveFactory({ systemText: systemTextFor(row), languageCode: CALL_LANGUAGE[callLang(row.lang)].code }, {
        onReady: () => s.live?.sendText('The call is connected. Say your first sentence now.'),
        onAudio: (b64) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ event: 'media', streamSid: s.streamSid, media: { payload: geminiToPhone(b64) } })); },
        onInterrupted: () => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ event: 'clear', streamSid: s.streamSid })); },
        onTheirWords: (t) => addLine(id, 'them', t),
        onAiWords: (t) => addLine(id, 'ai', t),
        onToolCall: (fid, name, args) => {
          if (!isCallTool(name)) { s.live?.toolResponse(fid, name, { error: 'This tool does not exist on this call.' }); return; }
          if (name === 'record_answer') { recordAnswer(id, String(args.answer_text ?? '')); s.live?.toolResponse(fid, name, { saved: true }); return; }
          s.live?.toolResponse(fid, name, { ending: true });
          const bye = setTimeout(() => void endCall(id, 'completed'), 2500); // let the goodbye play
          bye.unref?.();
          s.timers.push(bye);
        },
        onClose: (why) => { if (sessions.has(id)) void endCall(id, why.startsWith('setup_failed') || why === 'error' ? 'failed' : 'completed', why.startsWith('setup_failed') || why === 'error' ? 'CALL_AI_UNAVAILABLE' : null); },
      });
      return;
    }
    if (callId === null) return;
    const s = sessions.get(callId);
    if (m.event === 'media' && m.media?.payload && s?.live) s.live.sendAudio(phoneToGemini(m.media.payload));
    else if (m.event === 'stop') void endCall(callId, 'completed');
  });
  ws.on('close', () => { clearTimeout(startTimer); if (callId !== null && sessions.has(callId)) void endCall(callId, 'completed'); });
  ws.on('error', () => { /* close follows */ });
}

let wssSingleton: WebSocketServer | null = null;
/** Accept provider media-stream sockets at /api/calls/stream on the same HTTP server. */
export function attachCallStream(server: HttpServer) {
  wssSingleton = wssSingleton || new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = (req.url || '').split('?')[0];
    if (path !== '/api/calls/stream') return;
    if (shareUpgradeBlocked(req)) { socket.destroy(); return; } // never through the share tunnel
    wssSingleton!.handleUpgrade(req, socket, head, (ws) => handlePhoneSocket(ws));
  });
}

// ── owner-facing view, ripple ──
export function publicCall(row: CallRow) {
  let transcript: Line[] = [];
  try { transcript = JSON.parse(row.transcript_json || '[]'); } catch { transcript = []; }
  const s = sessions.get(row.id);
  if (s?.lines.length) transcript = s.lines;
  const dep = row.dependency_id ? (db.prepare('SELECT name, expected_date FROM dependencies WHERE id = ?').get(row.dependency_id) as { name: string; expected_date: string | null } | undefined) : undefined;
  return {
    id: row.id, contact_name: row.contact_name, phone_masked: maskPhone(row.phone), intent: row.intent, topic: row.topic, lang: row.lang,
    status: row.status, live: LIVE_STATES.includes(row.status), ended: END_STATES.includes(row.status), transcript,
    answer_text: row.answer_text, answer_date: row.answer_date, answer_date_text: row.answer_date ? callDateText(row.answer_date, row.lang) : null,
    dependency_name: dep?.name || null, dependency_expected: dep?.expected_date || null,
    ripple_status: row.ripple_status, error_code: row.error_code, created_at: row.created_at, answered_at: row.answered_at, ended_at: row.ended_at,
    limit_seconds: CALL_MAX_SECONDS,
  };
}

export function latestCall(owner: number) {
  expireStalePlans();
  reconcileRipples();
  const row = db.prepare('SELECT * FROM calls WHERE owner_id = ? ORDER BY id DESC LIMIT 1').get(owner) as CallRow | undefined;
  return row ? publicCall(row) : null;
}
export function callById(owner: number, id: number) {
  const row = getCall(id);
  return row && row.owner_id === owner ? publicCall(row) : null;
}

/** What to say about the answer once the call ended (templates, never the LLM). */
export function answerLine(row: CallRow, lang: string): string | null {
  if (!row.answer_text) return null;
  if (row.intent === 'tell') return callText(lang, 'answerTold', { name: row.contact_name, answer: row.answer_text });
  if (!row.answer_date) return callText(lang, 'answerNoDate', { name: row.contact_name, answer: row.answer_text });
  const date = callDateText(row.answer_date, lang);
  if (row.ripple_status === 'on_time') {
    const dep = row.dependency_id ? (db.prepare('SELECT name FROM dependencies WHERE id = ?').get(row.dependency_id) as { name: string } | undefined) : undefined;
    return callText(lang, 'onTime', { dep: dep?.name || row.topic, date });
  }
  return callText(lang, 'answerDate', { name: row.contact_name, answer: row.answer_text, date });
}

/** "ChainMind update karoon?": a normal dep.delay proposal; the owner's "haan" runs the existing confirm path. */
export function proposeRipple(owner: number, id: number, lang: string) {
  reconcileRipples();
  const row = getCall(id);
  if (!row || row.owner_id !== owner) throw new CallError('CALL_NOT_FOUND', 'No such call.', 'Open the latest call card.', 404);
  if (row.ripple_status === 'no_dep') throw new CallError('CALL_RIPPLE_NO_PART', callText(lang, 'rippleNoDep'), 'Add the part in ChainMind first.', 409);
  if (row.ripple_status !== 'ready' || !row.dependency_id || !row.answer_date) throw new CallError('CALL_RIPPLE_NOT_READY', 'There is no new date to apply.', 'Ask the supplier again.', 409);
  const dep = db.prepare('SELECT id, name FROM dependencies WHERE id = ?').get(row.dependency_id) as { id: number; name: string } | undefined;
  if (!dep) throw new CallError('CALL_RIPPLE_NO_PART', callText(lang, 'rippleNoDep'), 'Add the part in ChainMind first.', 409);
  const proposal = createProposal(owner, 'dep.delay', { dependency_name: dep.name }, lang);
  db.prepare("UPDATE calls SET ripple_proposal_id = ?, ripple_status = 'proposed' WHERE id = ?").run(proposal.id, id);
  broadcast('call.updated');
  return { proposal, say: callText(lang, 'answerDateRipple', { name: row.contact_name, date: callDateText(row.answer_date, lang) }) };
}

/** After the owner's "haan" on the dep.delay proposal: record the date the supplier gave. A "nahi" or expiry re-opens the offer. */
export function reconcileRipples(): number {
  const rows = db.prepare(`SELECT c.id, c.dependency_id, c.answer_date, p.status AS pstatus, p.expires_at FROM calls c JOIN proposals p ON p.id = c.ripple_proposal_id
    WHERE c.ripple_status = 'proposed'`).all() as Array<{ id: number; dependency_id: number; answer_date: string; pstatus: string; expires_at: string }>;
  let n = 0;
  for (const r of rows) {
    if (r.pstatus === 'confirmed') {
      db.transaction(() => {
        db.prepare('UPDATE dependencies SET expected_date = ? WHERE id = ?').run(r.answer_date, r.dependency_id);
        db.prepare("UPDATE calls SET ripple_status = 'done' WHERE id = ?").run(r.id);
      })();
      n++;
    } else if (r.pstatus !== 'pending' || r.expires_at < nowIso()) {
      db.prepare("UPDATE calls SET ripple_status = 'ready', ripple_proposal_id = NULL WHERE id = ?").run(r.id);
      n++;
    }
  }
  return n;
}

let listening = false;
export function startCallListeners() {
  if (listening) return;
  listening = true;
  onDataChange((reason) => {
    if (reason === 'call.updated' || reason === 'contact.changed') return;
    if (reconcileRipples()) broadcast('call.updated');
  });
}

/** For tests: forget live sessions. */
export function resetCallSessions() {
  for (const [, s] of sessions) { s.timers.forEach(clearTimeout); try { s.live?.close(); } catch { /* */ } }
  sessions.clear();
}
