// server/routes/workers.ts — Worker Wages routes. Mounted at /api. Errors are {error, message, next_step}.
// Every POST here only PROPOSES (worker.*); the owner's yes in the existing gate saves. The worker-link routes are
// the worker's own page: token-protected, no login, no audio.
import express from 'express';
import { WorkerError, proposeWorkerAdd, proposeRate, proposeWork, proposeAdvance, proposeSettle, proposeCorrect, owedLine, listWorkers, weekSheet, workerLink, workerLinkView, workerLinkRespond } from '../workers.js';

export const workersRouter = express.Router();
const owner = (req: express.Request) => Number(req.body?.owner_id || req.query.owner_id || 1);
function send(res: express.Response, fn: () => unknown) {
  try { res.json(fn()); } catch (e) {
    if (e instanceof WorkerError) return res.status(e.status).json({ error: e.code, message: e.message, next_step: e.message, ...e.extra });
    return res.status(500).json({ error: 'WORKER_INTERNAL', message: 'That did not work.', next_step: 'Try again.' });
  }
}
const lang = (req: express.Request) => req.body?.app_lang ?? req.query.lang;
workersRouter.get('/workers', (req, res) => send(res, () => listWorkers(owner(req), req.query.from)));
workersRouter.get('/workers/:id/week', (req, res) => send(res, () => weekSheet(owner(req), Number(req.params.id), req.query.from)));
workersRouter.get('/workers/owed', (req, res) => send(res, () => owedLine(owner(req), { worker: req.query.worker, from: req.query.from }, lang(req))));
workersRouter.post('/workers/propose/add', (req, res) => send(res, () => ({ proposal: proposeWorkerAdd(owner(req), req.body, lang(req)) })));
workersRouter.post('/workers/propose/rate', (req, res) => send(res, () => ({ proposal: proposeRate(owner(req), req.body, lang(req)) })));
workersRouter.post('/workers/propose/work', (req, res) => send(res, () => ({ proposal: proposeWork(owner(req), req.body, lang(req)) })));
workersRouter.post('/workers/propose/advance', (req, res) => send(res, () => ({ proposal: proposeAdvance(owner(req), req.body, lang(req)) })));
workersRouter.post('/workers/propose/settle', (req, res) => send(res, () => ({ proposal: proposeSettle(owner(req), req.body, lang(req)) })));
workersRouter.post('/workers/propose/correct', (req, res) => send(res, () => ({ proposal: proposeCorrect(owner(req), req.body, lang(req)) })));
workersRouter.post('/workers/link', (req, res) => send(res, () => workerLink(owner(req), req.body, lang(req))));
workersRouter.get('/worker-link/:token', (req, res) => send(res, () => workerLinkView(req.params.token)));
workersRouter.post('/worker-link/:token', (req, res) => send(res, () => workerLinkRespond(req.params.token, req.body)));
