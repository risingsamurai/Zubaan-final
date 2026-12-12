// server/routes/voiceNotes.ts — Awaaz Ka Order HTTP routes. Mounted at /api.
// Errors are always {error, message, next_step} (plus note / existing_id where the contract says so).
// The audio in a request body is never logged or stored.
import express from 'express';
import { jobProgress, cancelJob } from '../extractCache.js';
import { VoiceNoteError, addVoiceNote, listVoiceNotes, answerVoiceNote, proposeVoiceNote, skipVoiceNote, startVoiceNoteListeners } from '../voiceNotes.js';

export const voiceNotesRouter = express.Router();
startVoiceNoteListeners();
const owner = (req: express.Request) => Number(req.body?.owner_id || req.query.owner_id || 1);
async function send(res: express.Response, fn: () => unknown) {
  try { res.json(await fn()); } catch (e) {
    if (e instanceof VoiceNoteError) return res.status(e.status).json({ error: e.code, message: e.message, next_step: e.next_step, ...e.extra });
    return res.status(500).json({ error: 'VOICE_NOTE_INTERNAL', message: 'The voice note could not be read.', next_step: 'Try again.' });
  }
}
const lang = (req: express.Request) => (req.query.lang === 'hi' ? 'hi' : 'en');

voiceNotesRouter.post('/voice-notes', (req, res) => send(res, () => addVoiceNote(owner(req), req.body)));
voiceNotesRouter.get('/voice-notes/progress/:pid', (req, res) => { res.json(jobProgress(req.params.pid)); });
voiceNotesRouter.post('/voice-notes/progress/:pid/cancel', (req, res) => { res.json({ cancelled: cancelJob(req.params.pid) }); });
voiceNotesRouter.get('/voice-notes', (req, res) => send(res, () => listVoiceNotes(owner(req), lang(req))));
voiceNotesRouter.post('/voice-notes/:id/answer', (req, res) => send(res, () => answerVoiceNote(owner(req), Number(req.params.id), req.body)));
// Creates the EXISTING order.new proposal; the order is made only by the owner's yes in the existing gate.
voiceNotesRouter.post('/voice-notes/:id/propose', (req, res) => send(res, () => proposeVoiceNote(owner(req), Number(req.params.id), req.body)));
voiceNotesRouter.post('/voice-notes/:id/skip', (req, res) => send(res, () => skipVoiceNote(owner(req), Number(req.params.id), req.body)));
