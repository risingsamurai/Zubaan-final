// server/shareGuard.ts — the tunnel guard for `npm run share`.
// A request that arrives through the share tunnel (a *.trycloudflare.com host, or the host `npm run share` registered)
// may reach ONLY the customer page /c/<token>, the worker page /w/<token>, their token APIs and the page's static files.
// Everything else (the owner app, every other /api, config, demo reset, websockets) gets 403. Local use is unchanged.
import type { Request, Response, NextFunction } from 'express';
import type { IncomingMessage } from 'http';

const shareHosts = new Set<string>();
const hostOf = (h: string | undefined | null) => String(h || '').toLowerCase().replace(/:\d+$/, '').trim();

/** Register the public share address (called by POST /api/config { share_url }). Local addresses are never guarded. */
export function setShareUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const h = hostOf(new URL(url).host);
    if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]') return null;
    shareHosts.add(h);
    return h;
  } catch { return null; }
}
export function clearShareHosts() { shareHosts.clear(); }

export function isShareRequest(req: Pick<IncomingMessage, 'headers'>): boolean {
  const h = hostOf((req.headers['x-forwarded-host'] as string) || req.headers.host);
  return h.endsWith('.trycloudflare.com') || shareHosts.has(h) || hostOf(req.headers.host).endsWith('.trycloudflare.com');
}

const TOKEN = '[A-Za-z0-9_-]{8,64}';
const ALLOW: Array<[RegExp, string[]]> = [
  [new RegExp(`^/c/${TOKEN}/?$`), ['GET', 'HEAD']],
  [new RegExp(`^/w/${TOKEN}/?$`), ['GET', 'HEAD']],
  [new RegExp(`^/api/guest/${TOKEN}$`), ['GET']],
  [new RegExp(`^/api/guest/${TOKEN}/summary$`), ['GET']],
  [new RegExp(`^/api/guest/${TOKEN}/(lang|classify|respond|decision)$`), ['POST']],
  [new RegExp(`^/api/worker-link/${TOKEN}$`), ['GET', 'POST']],
  [new RegExp(`^/d/${TOKEN}/?$`), ['GET', 'HEAD']],
  [new RegExp(`^/api/design-link/${TOKEN}$`), ['GET']],
  [new RegExp(`^/api/design-link/${TOKEN}/decision$`), ['POST']],
  [/^\/assets\/[\w.-]+\.(js|css|woff2?|ttf|png|svg|jpg|jpeg|webp)$/, ['GET', 'HEAD']],
  [/^\/(favicon\.ico|favicon\.svg|robots\.txt)$/, ['GET', 'HEAD']],
];
export function shareAllowed(method: string, path: string): boolean {
  const p = path.split('?')[0];
  return ALLOW.some(([re, ms]) => re.test(p) && ms.includes(method.toUpperCase()));
}

export function shareGuard(req: Request, res: Response, next: NextFunction) {
  if (!isShareRequest(req)) return next();
  if (shareAllowed(req.method, req.path)) {
    res.setHeader('X-Robots-Tag', 'noindex');
    return next();
  }
  res.status(403).json({ error: 'SHARE_BLOCKED', message: 'This address only opens customer and worker links.', next_step: 'Open the link you were sent.' });
}

/** Websocket upgrades through the tunnel are refused (the owner's live streams stay local). */
export function shareUpgradeBlocked(req: IncomingMessage): boolean { return isShareRequest(req); }
