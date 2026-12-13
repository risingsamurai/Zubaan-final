// BUG 1: the customer-link card after an order is saved. Owner-side text follows the app language (English, or Hindi in
// Devanagari, never Roman Hindi); the link is one a phone can open (share tunnel, else the laptop Wi-Fi IP with the
// "same Wi-Fi" note; localhost only with "run npm run share"); the QR carries the same link.
// Needs the Gemini key (default Gemini-only mode). Own test server only (BASE_URL), never 4000/4100.
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
let failures = 0;
const check = (n: string, ok: boolean, d = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) failures++; };

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  for (const [lang, name] of [['en-IN', 'Testlink Gupta ji'], ['hi-IN', 'Testlink Sharma ji']] as const) {
    console.log(`[${lang}]`);
    await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_language: lang }) });
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    await page.addInitScript((l) => { try { localStorage.setItem('zubaan.lang', l); } catch { /* */ } }, lang);
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
    await page.evaluate((x) => (window as any).__zubaanRecognizer.feedFinal(x, 0.95), `${name} 2000 ka, 500 advance`);
    await page.locator('[data-voice="confirm-yes"]:visible').first().waitFor({ timeout: 25000 }).catch(() => {});
    await page.locator('[data-voice="confirm-yes"]:visible').first().click().catch(() => {});
    const note = page.locator('[data-testid="link-base-note"]').first();
    const shown = await note.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
    check('the link card is shown after the order is saved', shown);
    if (shown) {
      const card = await note.locator('xpath=..').innerText();
      const kind = await note.getAttribute('data-kind');
      if (lang === 'en-IN') check('English: "Not sent to the customer yet"', /Not sent to the customer yet/.test(card), card.slice(0, 120));
      else check('Hindi: Devanagari, no Roman Hindi on the card', /ग्राहक को अभी नहीं भेजा/.test(card) && !/bheja|nahi|Customer ko/i.test(card), card.slice(0, 120));
      const link = (await page.locator('p.select-all').first().innerText().catch(() => '')).trim();
      check('the link is one a phone can open (not localhost unless nothing else)', kind !== 'local' || /npm run share/.test(card), `${kind} ${link}`);
      if (kind === 'lan') check('Wi-Fi link: "same Wi-Fi or hotspot" note', /Wi-Fi/.test(card));
      if (kind !== 'local') check('a QR is drawn for the same link', (await page.locator('[data-testid="qr-code"]').count()) > 0);
      // the WhatsApp message on the card: the customer's language (else the app language), amounts by code, no Roman Hindi
      const href = await page.locator('[data-voice="pl-whatsapp"]').first().getAttribute('href').catch(() => '');
      const msg = decodeURIComponent(String(href || '').replace(/^.*?text=/, ''));
      const roman = /\b(aapka|samaan|ho gaya|kripya|vivaran|dekhiye)\b/i.test(msg);
      if (lang === 'en-IN') check('WhatsApp message in plain English with the amount and the link', /your order/i.test(msg) && /₹\s?2,?000/.test(msg) && msg.includes(link) && !roman && !/[\u0900-\u097F]/.test(msg), msg.slice(0, 140));
      else check('WhatsApp message for a Hindi customer in Devanagari, no Roman Hindi', /[\u0900-\u097F]/.test(msg) && !roman && msg.includes(link), msg.slice(0, 140));
    }
    await ctx.close();
  }
  await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_language: 'en-IN' }) });
  await b.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll link card checks passed');
  process.exit(failures ? 1 : 0);
})();
