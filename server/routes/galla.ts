// server/routes/galla.ts — Galla Milan HTTP routes (no AI, no network). Mounted at /api.
import express from 'express';
import { GallaError, gallaToday, checkCount, closeDay, addEntry, applyFix } from '../galla.js';

export const gallaRouter = express.Router();
const owner = (req: express.Request) => Number(req.body?.owner_id || req.query.owner_id || 1);
function send(res: express.Response, fn: () => unknown) {
  try { res.json(fn()); } catch (e) {
    if (e instanceof GallaError) return res.status(e.status).json({ error: e.code, message: e.message, next_step: e.next_step });
    return res.status(500).json({ error: 'GALLA_INTERNAL', message: 'The cash count could not be handled.', next_step: 'Try again.' });
  }
}

gallaRouter.get('/galla/today', (req, res) => send(res, () => gallaToday(owner(req))));
// Compare a count with the expected cash (no write).
gallaRouter.post('/galla/check', (req, res) => send(res, () => checkCount(owner(req), req.body?.counts)));
// Save the day's count. A count with a difference is saved only when the owner said "aise hi band karo".
gallaRouter.post('/galla/close', (req, res) => send(res, () => closeDay(owner(req), req.body?.counts, Boolean(req.body?.as_is))));
// After the owner's "haan" only.
gallaRouter.post('/galla/entry', (req, res) => send(res, () => addEntry(owner(req), String(req.body?.kind || ''), req.body?.amount, req.body?.note)));
gallaRouter.post('/galla/fix', (req, res) => send(res, () => applyFix(owner(req), req.body?.fix)));
