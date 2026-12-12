// Final screenshots (Part 12 / R7) from an own server (BASE_URL), never port 4000/4100.
// final-<screen>-<lang>-<WxH>.png: home, /command, Promise Ledger, customer page, in en and hi, at 3 sizes.
// redesign-<state>-<WxH>.png (en): home top, home rows, /command idle, /command busy (Live Brain), waiting for "haan".
// The busy state is driven by Command Center events sent from the test (no microphone); the waiting state is a
// real memory.forget proposal from the Memory card (nothing is removed: the run says no "haan").
import { chromium, type Page } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
const SIZES = [[375, 812], [1366, 768], [1920, 1080]] as const;
const post = (p: string, b: unknown) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
const saved: string[] = [];

async function shot(page: Page, name: string) {
  const path = `docs/screens/${name}.png`;
  await page.screenshot({ path });
  saved.push(path);
}

(async () => {
  await post('/api/demo-reset', {});
  const rows: any[] = await (await fetch(`${BASE}/api/commitments`)).json();
  const tokenRow = rows.find((r) => r.token || r.guest_token);
  const token = tokenRow?.token || tokenRow?.guest_token || null;
  const browser = await chromium.launch();
  for (const lang of ['en', 'hi'] as const) {
    await post('/api/config', { app_language: lang === 'en' ? 'en-IN' : 'hi-IN' });
    for (const [w, h] of SIZES) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 });
      const page = await ctx.newPage();
      const sz = `${w}x${h}`;
      await page.addInitScript('window.__zubaanNoPrewarm = true;');
      await page.goto(`${BASE}/`, { waitUntil: 'networkidle' }); await page.waitForTimeout(1200);
      await shot(page, `final-home-${lang}-${sz}`);
      if (lang === 'en') {
        await shot(page, `redesign-home-top-${sz}`);
        await page.locator('[data-testid="home-feature-row"]').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
        await shot(page, `redesign-home-rows-${sz}`);
      }
      await page.goto(`${BASE}/command`, { waitUntil: 'networkidle' }); await page.waitForTimeout(1800);
      await shot(page, `final-command-${lang}-${sz}`);
      if (lang === 'en') {
        await shot(page, `redesign-command-idle-${sz}`);
        // busy: a read in progress, as the Live session would report it (events from the test, no microphone)
        await page.evaluate(`window.dispatchEvent(new CustomEvent('zubaan:command-event', { detail: { type: 'tool-start', name: 'read_daily_hisaab', args: {}, heard: "show me today's money" } }))`);
        await page.waitForTimeout(500);
        if (w < 500) await page.locator('[data-voice="cmd-view-brain"]').click().catch(() => {});
        await page.waitForTimeout(300);
        await shot(page, `redesign-command-busy-${sz}`);
        // waiting for "haan": a real proposal from the Memory card's Forget button
        await page.goto(`${BASE}/command`, { waitUntil: 'networkidle' }); await page.waitForTimeout(1500);
        if (w < 500) await page.locator('[data-voice="cmd-view-brain"]').click().catch(() => {});
        const forget = page.locator('[data-testid="memory-forget"]').first();
        let pid: number | null = null;
        if (await forget.count()) {
          await forget.scrollIntoViewIfNeeded();
          const [resp] = await Promise.all([page.waitForResponse((r) => r.url().includes('/api/memory/forget-proposal'), { timeout: 8000 }).catch(() => null), page.evaluate("document.querySelector('[data-testid=\"memory-forget\"]').click()")]);
          pid = resp ? (await resp.json().catch(() => ({})))?.proposal?.id ?? null : null;
          await page.waitForTimeout(900);
        }
        await page.evaluate('window.scrollTo(0, 0)');
        await shot(page, `redesign-command-waiting-${sz}`);
        if (pid) await post(`/api/proposals/${pid}/reject`, { owner_id: 1 }); // nothing is forgotten
      }
      await page.goto(`${BASE}/promise-ledger`, { waitUntil: 'networkidle' }); await page.waitForTimeout(1200);
      await shot(page, `final-ledger-${lang}-${sz}`);
      if (token) {
        const g = await ctx.newPage();
        await g.goto(`${BASE}/c/${token}`, { waitUntil: 'networkidle' }); await g.waitForTimeout(1200);
        await g.locator(`[data-voice="guest-lang-${lang}"]`).click().catch(() => {});
        await g.waitForTimeout(500);
        await shot(g, `final-customer-${lang}-${sz}`);
      }
      await ctx.close();
    }
  }
  await post('/api/config', { app_language: 'en-IN' });
  await browser.close();
  console.log(saved.join('\n'));
  console.log(`${saved.length} screenshots${token ? '' : ' (no customer token found: customer page skipped)'}`);
})().catch((e) => { console.error(e); process.exit(1); });
