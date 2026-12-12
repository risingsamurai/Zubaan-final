// server/routes/bills.ts — Bill Check HTTP routes. Mounted at /api. Errors are {error, message, next_step}.
// Nothing here saves: save / at-risk create proposals; the owner's yes in the existing gate applies them.
import express from 'express';
import { jobProgress, cancelJob } from '../extractCache.js';
import { BillError, checkBillImage, getBillCheck, confirmBillNumber, proposeBillSave, proposeBillRisk, billSupplierMessage, listBills, billImage, checkImage } from '../bills.js';

export const billsRouter = express.Router();
const owner = (req: express.Request) => Number(req.body?.owner_id || req.query.owner_id || 1);
async function send(res: express.Response, fn: () => unknown) {
  try { res.json(await fn()); } catch (e) {
    if (e instanceof BillError) return res.status(e.status).json({ error: e.code, message: e.message, next_step: e.next_step, ...e.extra });
    return res.status(500).json({ error: 'BILL_INTERNAL', message: 'The bill could not be read.', next_step: 'Try again.' });
  }
}
const big = express.json({ limit: '12mb' });
billsRouter.post('/bills/check', big, (req, res) => send(res, () => checkBillImage(owner(req), req.body)));
billsRouter.get('/bills/progress/:pid', (req, res) => { res.json(jobProgress(req.params.pid)); });
billsRouter.post('/bills/progress/:pid/cancel', (req, res) => { res.json({ cancelled: cancelJob(req.params.pid) }); });
billsRouter.get('/bills/check/:cid', (req, res) => send(res, () => getBillCheck(owner(req), req.params.cid, req.query.lang)));
billsRouter.get('/bills/check/:cid/image', (req, res) => {
  const img = checkImage(owner(req), req.params.cid);
  if (!img) return res.status(404).end();
  res.type(img.mime).send(img.buf);
});
billsRouter.post('/bills/check/:cid/confirm', (req, res) => send(res, () => confirmBillNumber(owner(req), req.params.cid, req.body)));
billsRouter.post('/bills/check/:cid/save', (req, res) => send(res, () => proposeBillSave(owner(req), req.params.cid, req.body?.app_lang)));
billsRouter.post('/bills/check/:cid/risk', (req, res) => send(res, () => proposeBillRisk(owner(req), req.params.cid, req.body)));
billsRouter.post('/bills/check/:cid/message', (req, res) => send(res, () => billSupplierMessage(owner(req), req.params.cid, req.body?.app_lang)));
billsRouter.get('/bills', (req, res) => send(res, () => listBills(owner(req))));
billsRouter.get('/bills/:id/image', (req, res) => {
  const img = billImage(owner(req), Number(req.params.id));
  if (!img) return res.status(404).end();
  res.type(img.mime).sendFile(img.file);
});
