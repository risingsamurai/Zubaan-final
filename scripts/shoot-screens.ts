// Screenshots of home and /command at 1920x1080, 1366x768 and 375x812 from an own server (BASE_URL), never 4000/4100.
// Usage: BASE_URL=http://localhost:4397 npx tsx scripts/shoot-screens.ts <before|after>
// /command is shot twice: idle, and after the typed command "Promise Ledger kholo" (classic, no key needed).
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL || '';
const tag = process.argv[2] || 'after';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
const SIZES = [[1920, 1080], [1366, 768], [375, 812]] as const;
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  for (const [w, h] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, permissions: ['microphone'] });
    const page = await ctx.newPage();
    await page.addInitScript(() => { try { localStorage.setItem('zubaan.lang', 'en-IN'); } catch { /* */ } });
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `docs/screens/${tag}-home-${w}x${h}.png` });
    await page.goto(`${BASE}/command`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `docs/screens/${tag}-command-${w}x${h}.png` });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('zubaan:command-say', { detail: { text: 'Promise Ledger kholo' } })));
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `docs/screens/${tag}-command-ledger-${w}x${h}.png` });
    console.log(`saved ${tag} ${w}x${h}`);
    await ctx.close();
  }
  await browser.close();
})();
