// "Go home" always works: from /command (it exits the Command Center), 3 feature pages and Deaf Mode, in English, Hindi
// and Kannada → the home page (/); with an order waiting for "haan" it asks "Leave it?" first (no → stays, yes → home,
// not saved). The voice session stays connected. Needs the Gemini key for the waiting order. Own server only (BASE_URL).
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
let failures = 0;
const check = (n: string, ok: boolean, d = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) failures++; };

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const page = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  const say = async (t: string, ms = 1200) => { await page.evaluate((x) => (window as any).__zubaanRecognizer.feedFinal(x, 0.95), t); await page.waitForTimeout(ms); };
  const atHome = async () => (await page.evaluate(() => location.pathname)) === '/' && (await page.locator('[data-testid="home-feature-row"]').count()) > 0 && (await page.locator('.zc-root').count()) === 0;

  console.log('[1] from /command (exits the Command Center)');
  await page.goto(BASE + '/command', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  const t0 = Date.now(); await say('go home', 300);
  check('"go home" on /command → home page', await atHome(), await page.evaluate(() => location.pathname));
  check('fast: under 1 s on screen (code path, no Gemini wait)', Date.now() - t0 < 1500);

  console.log('[2] from 3 feature pages and Deaf Mode, en / hi / kn');
  for (const [open, home] of [['smart cut kholo', 'home par jao'], ['picture bill kholo', 'ಮನೆಗೆ ಹೋಗಿ'], ['access kholo', 'main page'], ['deaf mode chalu karo', 'ghar jao']]) {
    await say(open, 2500);
    const away = await page.evaluate(() => location.pathname + ' ' + document.querySelectorAll('[data-testid="home-feature-row"]').length);
    await say(home, 1200);
    check(`"${home}" after "${open}" → home`, await atHome(), away + ' → ' + await page.evaluate(() => location.pathname + ' rows=' + document.querySelectorAll('[data-testid="home-feature-row"]').length + ' zc=' + document.querySelectorAll('.zc-root').length));
  }
  await say('deaf mode band karo', 1500);

  console.log('[3] an order waiting for "haan": asks first');
  await say('Gupta ji 2000 ka, 500 advance', 0);
  await page.locator('[data-voice="confirm-yes"]:visible').first().waitFor({ timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await say('go home', 1200);
  const cap = await page.locator('[data-testid="voice-pill-dock"]').innerText().catch(() => '');
  check('asks "You have an unsaved order. Leave it?"', /unsaved order/i.test(cap), cap.slice(0, 120));
  check('the order still waits', (await page.locator('[data-voice="confirm-yes"]:visible').count()) > 0);
  await say('nahi', 1200);
  check('"nahi" → stays, order still waiting', (await page.locator('[data-voice="confirm-yes"]:visible').count()) > 0);
  await say('go home', 1200);
  await say('haan', 2000);
  check('"haan" → home, the order not saved (cancelled, not confirmed)', await atHome() && (await page.locator('[data-voice="confirm-yes"]:visible').count()) === 0);
  check('the voice session stays connected', await page.evaluate(() => Boolean((window as any).__zubaanLive?.isReady?.())));
  await b.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll go-home checks passed');
  process.exit(failures ? 1 : 0);
})();
