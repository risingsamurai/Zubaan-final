// server/routes/designLocks.ts — Design Lock, Picture Bill and Blindfold note routes. Mounted at /api.
// Design: the owner's POSTs only draw a draft or PROPOSE design.send; the owner's yes in the existing gate saves.
// /design-link/:token is the customer's own page (token only, no login). Picture Bill is read-only. The note photo is
// read by the model and dropped at once: never stored or logged.
import express from 'express';
import { DesignError, drawDesign, proposeDesignSend, listDesignLocks, designLinkView, designLinkDecide, designStatus, linkFor } from '../designLocks.js';
import { readNote } from '../providers/noteVision.js';
import { pictureBillFor } from '../pictureBill.js';
import { broadcastDataChange } from './api.js';

export const designRouter = express.Router();
const owner = (req: express.Request) => Number(req.body?.owner_id || req.query.owner_id || 1);
const lang = (req: express.Request) => req.body?.app_lang ?? req.query.lang;
function send(res: express.Response, fn: () => unknown) {
  try { res.json(fn()); } catch (e) {
    if (e instanceof DesignError) return res.status(e.status).json({ error: e.code, message: e.message, next_step: e.message });
    return res.status(500).json({ error: 'DESIGN_INTERNAL', message: 'That did not work.', next_step: 'Try again.' });
  }
}
designRouter.get('/design-locks', (req, res) => send(res, () => listDesignLocks(owner(req))));
designRouter.post('/design-locks/draw', (req, res) => send(res, () => drawDesign(owner(req), req.body || {}, lang(req))));
designRouter.post('/design-locks/propose', (req, res) => send(res, () => ({ proposal: proposeDesignSend(owner(req), req.body || {}, lang(req)) })));
designRouter.get('/design-locks/:id/status', (req, res) => send(res, () => designStatus(owner(req), Number(req.params.id))));
designRouter.get('/design-locks/:id/link', (req, res) => send(res, () => linkFor(owner(req), Number(req.params.id), lang(req))));
designRouter.get('/design-link/:token', (req, res) => send(res, () => designLinkView(req.params.token)));
designRouter.post('/design-link/:token/decision', (req, res) => send(res, () => { const v = designLinkDecide(req.params.token, req.body || {}); broadcastDataChange('design.decided'); return v; }));

designRouter.get('/picture-bill', (req, res) => { try { res.json(pictureBillFor(owner(req), req.query)); } catch { res.status(500).json({ error: 'PICTURE_BILL_INTERNAL', message: 'That did not work.', next_step: 'Try again.' }); } });

const NOTE_MAX_BYTES = 4 * 1024 * 1024;
designRouter.post('/access/note', express.json({ limit: '7mb' }), async (req, res) => {
  const mime = String(req.body?.mime || '').toLowerCase();
  const buf = Buffer.from(String(req.body?.image_b64 || ''), 'base64');
  if (!/^image\/(jpeg|png|webp)$/.test(mime) || !buf.length) return res.status(415).json({ error: 'NOTE_TYPE', message: 'Send a JPEG, PNG or WebP photo.', next_step: 'Hold the note in front of the camera and try again.' });
  if (buf.length > NOTE_MAX_BYTES) return res.status(413).json({ error: 'NOTE_TOO_BIG', message: 'The photo is too big.', next_step: 'Try again.' });
  const r = await readNote(buf, mime);
  if (!r.ok) return res.status(r.code === 'NO_KEY' ? 503 : 502).json({ error: r.code === 'NO_KEY' ? 'NOTE_NO_KEY' : 'NOTE_NO_MODEL', message: r.code === 'NO_KEY' ? 'Note reading needs the AI key on the server.' : 'The note could not be read right now.', next_step: 'Ask the customer to say the amount.' });
  res.json(r.data);
});
