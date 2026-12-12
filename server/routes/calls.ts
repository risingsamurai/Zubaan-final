// server/routes/calls.ts — Zubaan Phone Karega HTTP routes. Mounted at /api.
import express from 'express';
import { detectCallCommand, normalisePhone } from '@zubaan/shared';
import {
  CallError, planCall, dialCall, cancelPlanned, hangupByOwner, latestCall, callById, proposeRipple, applyProviderStatus,
  callSetup, listContacts, addContact, removeContact, answerLine, publicBase, getTelephony, startCallListeners,
} from '../phoneCall.js';
import { db } from '../db.js';

export const callsRouter = express.Router();
startCallListeners();
const owner = (req: express.Request) => Number(req.body?.owner_id || req.query.owner_id || 1);
const lang = (req: express.Request) => String(req.body?.lang || req.query.lang || 'hi');

function sendError(res: express.Response, e: unknown) {
  if (e instanceof CallError) return res.status(e.status).json({ error: e.code, message: e.say, next_step: e.next_step, fallback: e.fallback });
  return res.status(500).json({ error: 'CALL_INTERNAL', message: 'The call could not be handled.', next_step: 'Try again; if it repeats, check the server log.' });
}

callsRouter.get('/calls/setup', (_req, res) => res.json(callSetup()));

// Contacts (Settings → Phone contacts)
callsRouter.get('/contacts', (req, res) => res.json({ contacts: listContacts(owner(req)).map((c) => ({ ...c, phone_masked: `…${c.phone.slice(-4)}` })) }));
callsRouter.post('/contacts', (req, res) => {
  try { res.json({ contact: addContact(owner(req), String(req.body?.name || ''), String(req.body?.phone || ''), String(req.body?.role || 'other'), req.body?.language ? String(req.body.language) : null) }); }
  catch (e) { sendError(res, e); }
});
callsRouter.post('/contacts/:id/remove', (req, res) => res.json({ removed: removeContact(owner(req), Number(req.params.id)) }));

// Owner speech -> plan (no dialling). Returns the read-back and a one-time confirm token.
callsRouter.post('/calls/plan', (req, res) => {
  const cmd = detectCallCommand(String(req.body?.text || ''));
  if (!cmd || cmd.kind !== 'call') return res.status(400).json({ error: 'CALL_NOT_UNDERSTOOD', message: 'That was not a call request.', next_step: 'Say: "Supplier ko phone karke pucho kapda kab aayega".' });
  try { res.json(planCall(owner(req), cmd, lang(req))); } catch (e) { sendError(res, e); }
});

// For `npm run call:test -- <number>`: a saved contact on the allowlist, a fixed short message.
callsRouter.post('/calls/test-plan', (req, res) => {
  const phone = normalisePhone(String(req.body?.phone || ''));
  if (!phone) return res.status(400).json({ error: 'CALL_PHONE_INVALID', message: 'Not a valid mobile number.', next_step: 'Pass a 10-digit or +91 number.' });
  const c = db.prepare('SELECT name FROM contacts WHERE owner_id = ? AND phone = ?').get(owner(req), phone) as { name: string } | undefined;
  if (!c) return res.status(404).json({ error: 'CALL_NOT_A_CONTACT', message: 'This number is not a saved contact.', next_step: 'Add it in Settings → Phone contacts first.' });
  try { res.json(planCall(owner(req), { kind: 'call', target: c.name, intent: 'tell', topic: 'This is a short test call from Zubaan. No reply is needed.' }, lang(req))); }
  catch (e) { sendError(res, e); }
});

// After the owner's "haan" only.
callsRouter.post('/calls/:id/dial', async (req, res) => {
  try { res.json(await dialCall(owner(req), Number(req.params.id), String(req.body?.confirm_token || ''))); } catch (e) { sendError(res, e); }
});
callsRouter.post('/calls/:id/cancel', (req, res) => res.json({ cancelled: cancelPlanned(owner(req), Number(req.params.id)) }));
callsRouter.post('/calls/hangup', async (req, res) => {
  try { res.json(await hangupByOwner(owner(req), lang(req))); } catch (e) { sendError(res, e); }
});
callsRouter.get('/calls/latest', (req, res) => {
  const call = latestCall(owner(req));
  const row = call ? (db.prepare('SELECT * FROM calls WHERE id = ?').get(call.id) as any) : null;
  res.json({ call, answer_line: row && call?.ended ? answerLine(row, lang(req)) : null });
});
callsRouter.get('/calls/:id', (req, res) => {
  const call = callById(owner(req), Number(req.params.id));
  if (!call) return res.status(404).json({ error: 'CALL_NOT_FOUND', message: 'No such call.', next_step: 'Open the latest call card.' });
  res.json({ call });
});
callsRouter.post('/calls/:id/ripple', (req, res) => {
  try { res.json(proposeRipple(owner(req), Number(req.params.id), lang(req))); } catch (e) { sendError(res, e); }
});

// Provider status callback. Rejected unless the X-Twilio-Signature matches the public URL + params.
callsRouter.post('/calls/status/:id', (req, res) => {
  const pub = publicBase();
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.body || {})) params[k] = String(v);
  const fullUrl = `${pub.url || ''}${req.originalUrl}`;
  if (!pub.url || !getTelephony().validateWebhook(fullUrl, params, req.get('X-Twilio-Signature') || undefined)) {
    return res.status(403).json({ error: 'CALL_SIGNATURE_INVALID', message: 'Webhook signature did not match.', next_step: 'Check TWILIO_AUTH_TOKEN and PUBLIC_BASE_URL.' });
  }
  applyProviderStatus(Number(req.params.id), params.CallSid || '', params.CallStatus || '');
  res.type('text/xml').send('<Response/>');
});
