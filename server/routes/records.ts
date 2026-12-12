// server/routes/records.ts — Records: read-only endpoints (GET only). Mounted at /api.
import express from 'express';
import { recordsSummary, recordsList, recordsCsv, recordsDetail } from '../records.js';
import { recordsDocx } from '../recordsDocx.js';

export const recordsRouter = express.Router();
const owner = (req: express.Request) => Number(req.query.owner_id || 1);
const safe = (res: express.Response, fn: () => unknown) => {
  try { res.json(fn()); } catch { res.status(500).json({ error: 'RECORDS_INTERNAL', message: 'Records could not be read.', next_step: 'Try again.' }); }
};
recordsRouter.get('/records/summary', (req, res) => safe(res, () => recordsSummary(owner(req), req.query)));
recordsRouter.get('/records/list', (req, res) => safe(res, () => recordsList(owner(req), req.query)));
recordsRouter.get('/records/detail/:type/:id', (req, res) => safe(res, () => recordsDetail(owner(req), req.params.type, req.params.id) || { kind: 'none' }));
recordsRouter.get('/records/export.csv', (req, res) => {
  try {
    const { name, csv } = recordsCsv(owner(req), req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.send(csv);
  } catch { res.status(500).json({ error: 'RECORDS_INTERNAL', message: 'Export failed.', next_step: 'Try again.' }); }
});
recordsRouter.get('/records/export.docx', async (req, res) => {
  try {
    const { name, buffer } = await recordsDocx(owner(req), req.query as any);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.send(buffer);
  } catch { res.status(500).json({ error: 'RECORDS_INTERNAL', message: 'Word export failed.', next_step: 'Try again, or use the CSV export.' }); }
});
