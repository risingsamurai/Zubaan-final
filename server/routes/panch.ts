// server/routes/panch.ts — Panch HTTP routes. Mounted at /api.
import express from 'express';
import {
  PanchError, openPanch, hearPanch, nextPanch, choosePanch, answerPanch, timeoutHaan, closePanch, currentPanch, getPolicy, setPolicy, settlementsFor,
} from '../brain/panch.js';

export const panchRouter = express.Router();
const owner = (req: express.Request) => Number(req.body?.owner_id || req.query.owner_id || 1);
async function send(res: express.Response, fn: () => unknown) {
  try { res.json(await fn()); } catch (e) {
    if (e instanceof PanchError) return res.status(e.status).json({ error: e.code, message: e.message, next_step: e.next_step });
    return res.status(500).json({ error: 'PANCH_INTERNAL', message: 'Panch could not continue.', next_step: 'Say "panch band karo" and start again.' });
  }
}

panchRouter.get('/panch', (req, res) => send(res, () => ({ session: currentPanch(owner(req)), policy: getPolicy(owner(req)) })));
panchRouter.post('/panch/open', (req, res) => send(res, () => openPanch(owner(req), req.body?.name ?? null, String(req.body?.lang || 'hi'))));
panchRouter.post('/panch/hear', (req, res) => send(res, () => hearPanch(owner(req), String(req.body?.text || ''))));
panchRouter.post('/panch/next', (req, res) => send(res, () => nextPanch(owner(req), fetch, Boolean(req.body?.timed_out))));
panchRouter.post('/panch/choose', (req, res) => send(res, () => choosePanch(owner(req), Number(req.body?.index))));
// owner's / customer's "haan" or "nahi"; the customer's "haan" carries the clip recorded while they answered
panchRouter.post('/panch/answer', (req, res) => send(res, () => answerPanch(owner(req), Boolean(req.body?.yes), { b64: req.body?.clip_b64, mime: req.body?.clip_mime })));
panchRouter.post('/panch/timeout', (req, res) => send(res, () => (req.body?.kind === 'haan' ? timeoutHaan(owner(req)) : nextPanch(owner(req), fetch, true))));
panchRouter.post('/panch/close', (req, res) => send(res, () => closePanch(owner(req))));
panchRouter.get('/panch/policy', (req, res) => send(res, () => getPolicy(owner(req))));
// after the owner's "haan" on the read-back of the new rule
panchRouter.post('/panch/policy', (req, res) => send(res, () => setPolicy(owner(req), req.body?.policy)));
panchRouter.get('/panch/settlements/:commitmentId', (req, res) => send(res, () => settlementsFor(owner(req), Number(req.params.commitmentId))));
