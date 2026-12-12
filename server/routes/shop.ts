// server/routes/shop.ts — Bolo Aur Becho HTTP routes (owner + public). Mounted at /api.
import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { db } from '../db.js';
import { ImageError } from '../images.js';
import { VISION_ERRORS } from '../providers/geminiVision.js';
import {
  createDraft, answerDraft, saveProduct, listProducts, findProducts, setProductPrice, setOutOfStock, shopTokenFor, publicProduct,
  agentTurn, rateLimited, listRequests, proposeRequest, declineRequest, requestWhatsApp, productsDir, startShopWindowListeners,
  type ProductRow,
} from '../shopWindow.js';

export const shopRouter = express.Router();
startShopWindowListeners();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4_000_000, files: 2 } });
const owner = (req: express.Request) => Number(req.body?.owner_id || req.query.owner_id || 1);
const baseUrl = (req: express.Request) => (process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const linkWarning = (base: string) => (!process.env.PUBLIC_BASE_URL || /localhost|127\.0\.0\.1/.test(base) ? 'local' : /trycloudflare\.com/.test(base) ? 'tunnel' : null);
const err = (res: express.Response, status: number, code: string, message: string, next_step: string) => res.status(status).json({ error: code, message, next_step });
const clientIp = (req: express.Request) => String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || 'unknown');

// Owner: photo + spoken description -> draft (price/quantity parsed by code; AI suggests the rest)
shopRouter.post('/products/draft', upload.single('photo'), async (req, res) => {
  if (!req.file) return err(res, 400, 'PHOTO_MISSING', 'No photo was received.', 'Say "photo lo" again.');
  try {
    const d = await createDraft(owner(req), req.file.buffer, String(req.body?.transcript || ''), String(req.body?.lang || 'hi'));
    res.json({ draft: d, ai_notice: d.ai_status === 'ok' ? null : { code: d.ai_status, ...(VISION_ERRORS[d.ai_status] || {}) } });
  } catch (e: any) {
    if (e instanceof ImageError) return err(res, 400, e.code, e.message, 'Take the photo again.');
    return err(res, 500, 'PRODUCT_DRAFT_FAILED', 'The product draft could not be made.', 'Say "naya product" to start again.');
  }
});

shopRouter.post('/products/draft/:id/answer', (req, res) => {
  const r = answerDraft(String(req.params.id), owner(req), String(req.body?.text || ''));
  if (!r) return err(res, 404, 'PRODUCT_DRAFT_EXPIRED', 'This product draft has expired.', 'Say "naya product" to start again.');
  res.json(r);
});

// After the owner's "haan" (asked by the client). Optional file "voice": the owner's own clip.
shopRouter.post('/products', upload.single('voice'), (req, res) => {
  try {
    res.json({ product: saveProduct(String(req.body?.draft_id || ''), owner(req), req.file?.buffer || null) });
  } catch (e: any) {
    err(res, 400, e.code || 'PRODUCT_SAVE_FAILED', e.message || 'Not saved.', 'Say "naya product" to start again.');
  }
});

shopRouter.get('/products', (req, res) => res.json({ products: listProducts(owner(req)) }));
shopRouter.get('/products/find', (req, res) => res.json({ products: findProducts(owner(req), String(req.query.name || '')) }));
// Both after "haan"
shopRouter.post('/products/:id/price', (req, res) => {
  const p = setProductPrice(owner(req), Number(req.params.id), Number(req.body?.price));
  if (!p) return err(res, 400, 'PRODUCT_PRICE_INVALID', 'The price was not changed.', 'Say the new price again, like "saree ka daam 4000 karo".');
  res.json({ product: p });
});
shopRouter.post('/products/:id/out', (req, res) => {
  const p = setOutOfStock(owner(req), Number(req.params.id));
  if (!p) return err(res, 404, 'PRODUCT_NOT_FOUND', 'Product not found.', 'Say "saari products dikhao" to hear the names.');
  res.json({ product: p });
});

shopRouter.get('/shop/link', (req, res) => {
  const token = shopTokenFor(owner(req));
  const base = baseUrl(req);
  const url = `${base}/shop/${token}`;
  res.json({ token, url, warning: linkWarning(base), whatsapp: `https://wa.me/?text=${encodeURIComponent(`Hamari dukaan ka saamaan dekhiye aur bolkar order kijiye: ${url}`)}` });
});

// ── Public ──
const sendFileOr404 = (res: express.Response, file: string, type: string) => {
  if (!fs.existsSync(file)) return err(res, 404, 'FILE_NOT_FOUND', 'Not found.', 'Reload the page.');
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(file).pipe(res);
};
const productById = (id: number) => db.prepare('SELECT * FROM products WHERE id = ?').get(id) as ProductRow | undefined;

shopRouter.get('/public/shop/:token', (req, res) => {
  const link = db.prepare('SELECT owner_id FROM shop_links WHERE token = ?').get(String(req.params.token)) as { owner_id: number } | undefined;
  if (!link) return err(res, 404, 'SHOP_NOT_FOUND', 'This shop link was not found.', 'Ask the shop for a new link.');
  const shop = db.prepare('SELECT name FROM owners WHERE id = ?').get(link.owner_id) as { name: string } | undefined;
  res.json({ shop: { name: shop?.name || 'Dukaan' }, products: listProducts(link.owner_id).map(publicProduct) });
});
shopRouter.get('/public/p/:id', (req, res) => {
  const p = productById(Number(req.params.id));
  if (!p) return err(res, 404, 'SHOP_PRODUCT_NOT_FOUND', 'This product was not found.', 'Go back to the shop page.');
  const shop = db.prepare('SELECT name FROM owners WHERE id = ?').get(p.owner_id) as { name: string } | undefined;
  const link = db.prepare('SELECT token FROM shop_links WHERE owner_id = ?').get(p.owner_id) as { token: string } | undefined;
  res.json({ product: publicProduct(p), shop: { name: shop?.name || 'Dukaan', token: link?.token || null } });
});
shopRouter.get('/public/p/:id/photo', (req, res) => {
  const p = productById(Number(req.params.id));
  if (!p?.photo_sha256) return err(res, 404, 'FILE_NOT_FOUND', 'No photo.', 'Reload the page.');
  sendFileOr404(res, path.join(productsDir, `${p.photo_sha256}.jpg`), 'image/jpeg');
});
shopRouter.get('/public/p/:id/voice', (req, res) => {
  const p = productById(Number(req.params.id));
  if (!p?.voice_sha256) return err(res, 404, 'FILE_NOT_FOUND', 'No voice clip.', 'Reload the page.');
  sendFileOr404(res, path.join(productsDir, `${p.voice_sha256}.webm`), 'audio/webm');
});

// The visitor's order-by-voice helper: text in (from the visitor's own browser speech recognition), next line out.
shopRouter.post('/public/p/:id/agent', (req, res) => {
  const ip = clientIp(req);
  if (rateLimited('agent', ip)) return err(res, 429, 'SHOP_RATE_LIMIT', 'Too many tries from this connection.', 'Wait a few minutes and try again.');
  try {
    const out = agentTurn(Number(req.params.id), req.body?.state || null, String(req.body?.text || ''), String(req.body?.lang || 'hi'), ip);
    if ('error' in out) {
      return out.error === 'SHOP_RATE_LIMIT'
        ? err(res, 429, 'SHOP_RATE_LIMIT', 'Too many requests from this connection.', 'Wait an hour, or call the shop.')
        : err(res, 404, out.error, 'This product was not found.', 'Go back to the shop page.');
    }
    res.json(out);
  } catch (e: any) {
    err(res, 400, e.code || 'SHOP_AGENT_FAILED', e.message || 'The request was not sent.', 'Start again from the product page.');
  }
});

// ── Owner: visitor requests ──
shopRouter.get('/requests', (req, res) => res.json({ requests: listRequests(owner(req)) }));
const REQ_ERRORS: Record<string, [string, string]> = {
  REQUEST_NOT_FOUND: ['Request not found.', 'Say "kya order aaye" again.'],
  REQUEST_NOT_PENDING: ['This request is already handled.', 'Say "kya order aaye" for the next one.'],
  REQUEST_STOCK_SHORT: ['Not enough stock for this request.', 'Update the stock, or call the customer.'],
};
shopRouter.post('/requests/:id/propose', (req, res) => {
  const r = proposeRequest(owner(req), Number(req.params.id), String(req.body?.language || 'hi'));
  if ('error' in r) return err(res, 409, r.error, REQ_ERRORS[r.error][0], REQ_ERRORS[r.error][1]);
  res.json(r);
});
shopRouter.post('/requests/:id/decline', (req, res) => res.json({ declined: declineRequest(owner(req), Number(req.params.id)) }));
shopRouter.get('/requests/:id/whatsapp', (req, res) => {
  const base = baseUrl(req);
  const w = requestWhatsApp(owner(req), Number(req.params.id), base);
  if (!w) return err(res, 404, 'REQUEST_NOT_ACCEPTED', 'This request has no order yet.', 'Say "haan" to the order first.');
  res.json({ ...w, warning: linkWarning(base) });
});
