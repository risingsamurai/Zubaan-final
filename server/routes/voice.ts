// server/routes/voice.ts — POST /api/voice/live-token: an ephemeral Gemini Live token for the owner's browser.
// Only the app's own page may ask (Origin check), at most LIVE_TOKEN_PER_MINUTE per client, and the token
// is single-use with model, voice, tools and system instruction locked in (providers/liveToken.ts).
// The response never contains the API key; errors carry a code, a message and a next step.
import { Router } from 'express';
import { mintLiveToken } from '../providers/liveToken.js';
import { checkTokenRequest, RateLimiter, tokenLimitPerMinute } from '../voice/tokenGuard.js';

export const voiceRouter = Router();
const limiter = new RateLimiter(tokenLimitPerMinute());

voiceRouter.post('/voice/live-token', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const refused = checkTokenRequest({ origin: req.get('origin'), host: req.get('host'), client: req.ip || req.socket.remoteAddress || 'unknown' }, limiter);
  if (refused) {
    const { status, ...rest } = refused;
    console.warn(`[live-token] refused ${status} ${(rest as any).code || ''}`);
    return res.status(status).json(rest);
  }
  const result = await mintLiveToken(req.body?.lang, { mode: req.body?.mode === 'command' ? 'command' : 'voice', reply: req.body?.reply, resumeHandle: req.body?.resume_handle, also: req.body?.also });
  if (!result.ok) {
    const { status, ...rest } = result;
    console.warn(`[live-token] failed ${status} ${(rest as any).code || ''}`); // code only, never the key
    return res.status(status).json(rest);
  }
  const { ok: _ok, ...rest } = result;
  res.json(rest);
});
