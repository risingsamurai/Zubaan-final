import { useBrainMode } from './lib/brainMode.js';
// The voice pill never covers a control: Haan / Nahi on the order card and every confirm/cancel button stay
// clickable with the pill on screen, at 1366×768, 1280×720 and 375×812, on the main app and on /command.
// Own test server only (BASE_URL), never 4000/4100.
import { chromium, type Page } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
let failures = 0;
const check = (n: string, ok: boolean, d = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) failures++; };
const SIZES = [{ w: 1366, h: 768 }, { w: 1280, h: 720 }, { w: 375, h: 812 }];
const SEL = '[data-voice="confirm-yes"], [data-voice="confirm-no"], [data-voice="voice-pill-cancel"], [data-voice="voice-pill-confirm"]';

async function clickable(page: Page, label: string) {
  const ids = await page.locator(SEL).evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.getAttribute('data-voice')));
  check(`${label}: Haan and Nahi on screen`, ids.includes('confirm-yes') && ids.includes('confirm-no'), ids.join(','));
  const pillShown = await page.locator('[data-pill-state]').isVisible().catch(() => false);
  check(`${label}: the pill is on screen`, pillShown);
  const covered = await page.locator(SEL).evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => {
    const r = e.getBoundingClientRect();
    // inset 3 px, or 30% on round controls (a corner point of a circle is outside it)
    const k = getComputedStyle(e).borderRadius.includes('9999') || parseFloat(getComputedStyle(e).borderRadius) >= Math.min(r.width, r.height) / 2 ? Math.min(r.width, r.height) * 0.3 : 3;
    const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + k, r.top + k], [r.right - k, r.bottom - k]];
    const bad = pts.some(([x, y]) => { const top = document.elementFromPoint(x, y); return !top || !(top === e || e.contains(top)); });
    return bad ? `${e.getAttribute('data-voice')}@${Math.round(r.top)}` : '';
  }).filter(Boolean));
  check(`${label}: no confirm/cancel control is covered`, covered.length === 0, covered.join(' '));
  for (const id of ['confirm-yes', 'confirm-no']) {
    const ok = await page.locator(`[data-voice="${id}"]:visible`).first().click({ trial: true, timeout: 2000 }).then(() => true).catch(() => false);
    check(`${label}: ${id} can be clicked`, ok);
  }
}

(async () => {
  await useBrainMode(BASE, 'classic'); // set the mode this suite needs (never rely on an earlier suite)
  // a fake mic: in the default Gemini-only mode the Live session needs one (headless has none, so Live never connects)
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  for (const { w, h } of SIZES) {
    for (const where of ['/', '/command']) {
      const page = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
      await page.goto(BASE + where, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
      // a session (the pill), then a write that waits for "haan"
      await page.evaluate(() => (window as any).__zubaanRecognizer.feedFinal('Gupta ji 2000 ka, 500 advance', 0.95));
      await page.locator('[data-voice="confirm-yes"]:visible').first().waitFor({ timeout: 25000 }).catch(() => {});
      await page.waitForTimeout(600);
      await clickable(page, `${w}×${h} ${where}`);
      await page.locator('[data-voice="confirm-no"]:visible').first().click().catch(() => {});
      await page.waitForTimeout(1500); // the cancel reaches the server before the next page asks for a write
      await page.context().close();
    }
  }
  await b.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll pill-overlap checks passed');
  process.exit(failures ? 1 : 0);
})();
