// server/routes/deal.ts — Baat Pakki HTTP routes. Mounted at /api.
import express from 'express';
import { DealError, extractDeal, proposeDeal, reconcileDeals, dealTraceFor, startDealListeners } from '../deal.js';

export const dealRouter = express.Router();
startDealListeners();
const owner = (req: express.Request) => Number(req.body?.owner_id || req.query.owner_id || 1);
async function send(res: express.Response, fn: () => unknown) {
  try { res.json(await fn()); } catch (e) {
    if (e instanceof DealError) return res.status(e.status).json({ error: e.code, message: e.message, next_step: e.next_step });
    return res.status(500).json({ error: 'DEAL_INTERNAL', message: 'The deal could not be worked out.', next_step: 'Say "sauda suno" to listen again.' });
  }
}

// Audio arrives in the JSON body, is used for this one request and is never stored.
dealRouter.post('/deal/extract', (req, res) => send(res, () => extractDeal(owner(req), { audio_b64: req.body?.audio_b64, mime: req.body?.mime, transcript: req.body?.transcript, lang: req.body?.lang })));
// Creates the EXISTING order.new proposal; the order is made only by the owner's "haan".
dealRouter.post('/deal/propose', (req, res) => send(res, () => proposeDeal(owner(req), req.body?.deal, String(req.body?.lang || 'hi'))));
dealRouter.get('/deal/trace/:commitmentId', (req, res) => send(res, () => { reconcileDeals(); return { trace: dealTraceFor(owner(req), Number(req.params.commitmentId)) }; }));
