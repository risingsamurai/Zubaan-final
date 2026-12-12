import { useBrainMode } from './lib/brainMode.js';
// Automated colour-contrast check (axe-core through Playwright) on an own test server (BASE_URL, never 4000/4100).
// Pages: home and /command at 1366×768. Fails on any WCAG 2 AA colour-contrast violation (rule "color-contrast").
// Run: BASE_URL=http://localhost:<own port> npx tsx scripts/test-contrast.ts
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }

(async () => {
  await useBrainMode(BASE, 'classic');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  let failures = 0;
  for (const path of ['/', '/command']) {
    await page.goto(BASE + path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(path === '/command' ? 5500 : 1200); // let /command settle (offline fallback shows within 5 s)
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).withRules(['color-contrast']).analyze();
    const nodes = res.violations.flatMap((v) => v.nodes);
    console.log(`\n[${path}] 1366×768 — colour-contrast AA: ${nodes.length ? `${nodes.length} failing element(s)` : 'no failures'} (${res.passes.flatMap((p) => p.nodes).length} elements pass)`);
    for (const n of nodes) {
      const d: any = (n.any[0] && n.any[0].data) || {};
      console.log(`  ✗ ${n.target.join(' ')} — ${d.contrastRatio}:1 (needs ${d.expectedContrastRatio}) fg ${d.fgColor} on ${d.bgColor} — "${String(n.html).replace(/\s+/g, ' ').slice(0, 90)}"`);
    }
    failures += nodes.length;
  }
  await browser.close();
  console.log(failures ? `\n${failures} contrast failure(s)` : '\nNo AA colour-contrast failures on home and /command at 1366×768');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
