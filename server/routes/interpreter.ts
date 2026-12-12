// server/routes/interpreter.ts — Do Zubaan, Ek Sauda HTTP routes. Mounted at /api.
// Errors are always {error, message, next_step} (plus check/translation or question where the contract says so).
import express from 'express';
import {
  InterpError, interpretTurn, interpretDeal, interpretAnswer, interpretPropose, interpretCustomerReply, interpretRecent,
  startInterpreterListeners,
} from '../interpreter.js';

export const interpreterRouter = express.Router();
startInterpreterListeners();
const owner = (req: express.Request) => Number(req.body?.owner_id || req.query.owner_id || 1);
async function send(res: express.Response, fn: () => unknown) {
  try { res.json(await fn()); } catch (e) {
    if (e instanceof InterpError) return res.status(e.status).json({ error: e.code, message: e.message, next_step: e.next_step, ...e.extra });
    return res.status(500).json({ error: 'INTERPRET_INTERNAL', message: 'The interpreter could not finish this step.', next_step: 'Say it again.' });
  }
}

interpreterRouter.post('/interpret/turn', (req, res) => send(res, () => interpretTurn(req.body || {})));
interpreterRouter.post('/interpret/deal', (req, res) => send(res, () => interpretDeal(owner(req), req.body)));
interpreterRouter.post('/interpret/answer', (req, res) => send(res, () => interpretAnswer(owner(req), req.body)));
// Creates the EXISTING order.new proposal; the order is made only by the owner's yes in the existing gate.
interpreterRouter.post('/interpret/propose', (req, res) => send(res, () => interpretPropose(owner(req), req.body)));
interpreterRouter.post('/interpret/customer-reply', (req, res) => send(res, () => interpretCustomerReply(owner(req), req.body)));
interpreterRouter.get('/interpret/recent', (req, res) => send(res, () => interpretRecent(owner(req))));
