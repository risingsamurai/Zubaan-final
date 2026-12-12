// Gemini text API quota exhausted (simulated 429): every text-API feature falls back, and the natural-yes
// classifier never accepts a write on its own. Only the fixed yes words ("haan", "ha ji" …) or the buttons save.
import { describe, it, expect } from 'vitest';
import { classifyConfirmReply } from './providers/geminiConfirm.js';
import { decideConfirm } from '@zubaan/shared';

const quota429 = (async () => new Response(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }), { status: 429 })) as unknown as typeof fetch;

describe('quota exhausted: natural yes', () => {
  const saved = process.env.GEMINI_API_KEY;
  it('a loose yes sentence is NOT accepted when Gemini answers 429', async () => {
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    for (const reply of ['haan theek hai bhej do yaar', 'yes go ahead and save it', 'ಹೌದು ಸರಿ ಉಳಿಸಿ', 'sí, guárdalo']) {
      const r = await classifyConfirmReply('Ravi ji se 500 rupaye. Save karoon?', reply, quota429);
      expect(r.source).toBe('offline');
      expect(r.error).toBe('CONFIRM_UPSTREAM_429');
      expect(r.label.intent).not.toBe('yes');
      expect(decideConfirm(r.label, Date.now(), Date.now()).action).not.toBe('confirm');
    }
    process.env.GEMINI_API_KEY = saved;
  });
  it('the fixed yes words still work, and "nahi" still cancels', async () => {
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    expect((await classifyConfirmReply('x', 'haan', quota429)).label.intent).toBe('yes');
    expect((await classifyConfirmReply('x', 'nahi', quota429)).label.intent).toBe('no');
    process.env.GEMINI_API_KEY = saved;
  });
});

describe('quota exhausted: every other Gemini text-API feature falls back (simulated 429)', () => {
  const saved = process.env.GEMINI_API_KEY;
  it('Anuvaad, Baat Pakki extractor, Panch, Shop photo, Command screen text', async () => {
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    const { geminiTranslate } = await import('./providers/geminiTranslate.js');
    const { extractDealSpans } = await import('./brain/dealExtractor.js');
    const { extractClaims } = await import('./brain/panch.js');
    const { suggestProduct } = await import('./providers/geminiVision.js');
    const { commandUiText } = await import('./providers/geminiUiText.js');
    const tr = await geminiTranslate('500 rupaye', 'hi' as any, 'kn' as any, quota429);
    expect(tr).toMatchObject({ ok: false, code: 'ANUVAAD_RATE_LIMIT' }); // owner sees "Gemini is busy", nothing translated by guess
    const deal = await extractDealSpans(Buffer.from('x'), 'audio/webm', '', quota429);
    expect(deal.ok).toBe(false); // browser transcript is used instead
    const panch = await extractClaims([{ side: 'owner' as any, text: '500 diye' }], quota429);
    expect(panch.source).toBe('code'); // claims come from code rules
    const vis = await suggestProduct(Buffer.from('x'), 'kurta 500', 'hi', quota429);
    expect(vis).toMatchObject({ ok: false, code: 'VISION_RATE_LIMIT' }); // the owner's own words are used
    const ui = await commandUiText('ta', quota429);
    expect(ui.fallback).toBe(true); // English shown with the "translation not available" note
    process.env.GEMINI_API_KEY = saved;
  });
});
