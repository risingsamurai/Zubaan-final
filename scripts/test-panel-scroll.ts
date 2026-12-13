// The result panel scrolls inside itself above the pill; voice "scroll down" / "scroll up" / "bottom" / "top" move the
// panel in front at once (fast path); no empty caption box; "go home" from /command with Deaf Mode lands on /.
// Own test server only (BASE_URL), never 4000/4100. No key needed (the fast path is code).
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
let failures = 0;
const check = (n: string, ok: boolean, d = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) failures++; };
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[1366, 768], [1920, 1080]]) {
    console.log(`[${w}×${h}]`);
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    await p.goto(BASE + '/command', { waitUntil: 'networkidle' });
    await p.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
    const say = async (t: string, ms = 900) => { await p.evaluate((x) => (window as any).__zubaanRecognizer.feedFinal(x, 0.95), t); await p.waitForTimeout(ms); };
    await say('deaf mode chalu karo', 2500);
    const panel = p.locator('[data-testid="command-panel"]');
    const m = await panel.evaluate((e) => ({ oy: getComputedStyle(e).overflowY, ch: e.clientHeight, sh: e.scrollHeight, bottom: e.getBoundingClientRect().bottom }));
    const dockTop = await p.locator('[data-testid="voice-pill-dock"]').evaluate((e) => e.getBoundingClientRect().top).catch(() => h);
    check('the panel scrolls inside itself (long content)', m.oy === 'auto' && m.sh > m.ch, JSON.stringify(m));
    check('the panel ends above the pill and caption strip', m.bottom <= dockTop + 1, `${Math.round(m.bottom)} vs ${Math.round(dockTop)}`);
    const top = () => panel.evaluate((e) => e.scrollTop);
    await say('scroll down', 1500); const a = await top();
    check('"scroll down" moves the panel down about 80% of its height (or to the end)', a > m.ch * 0.5 || a >= m.sh - m.ch - 4, `${a} of ${m.ch}`);
    await say('scroll up'); const b2 = await top();
    check('"scroll up" moves it back', b2 < a, `${b2}`);
    await say('bottom'); const c = await top();
    check('"bottom" jumps to the end', c >= m.sh - m.ch - 4, `${c}`);
    await say('upar jao'); check('"upar jao" (top) jumps to the start', (await top()) <= 2);
    const emptyBox = await p.evaluate(() => [...document.querySelectorAll('[data-testid="caption-strip"], [data-testid="caption-layer"]')].some((e) => !(e as HTMLElement).innerText.trim()));
    check('no empty caption box', !emptyBox);
    await say('go home', 900);
    check('"go home" from /command in Deaf Mode lands on /', (await p.evaluate(() => location.pathname)) === '/' && (await p.locator('[data-testid="command-panel"]').count()) === 0);
    await say('deaf mode band karo', 1200);
    await p.context().close();
  }
  await b.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll panel scroll checks passed');
  process.exit(failures ? 1 : 0);
})();
