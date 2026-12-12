// Memory panel never covers the order card (/command, right column). Own server only (BASE_URL), never 4000/4100.
// For 1920x1080, 1366x768 and 375x812: open an order, open the Command Center, expand the memory, then check
//  - the memory box and the order screen (.zc-panel) do not overlap;
//  - every sampled point of the order card's figures (amounts, due date) has the order screen on top (elementFromPoint);
//  - collapsed, the memory is one chip (no header row, at most 3 rows when open).
// SHOT=<tag> saves docs/screens/memory-<tag>-<WxH>.png (expanded state).
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
const TAG = process.env.SHOT || '';
const SIZES = [[1920, 1080], [1366, 768], [375, 812]] as const;
const post = (p: string, b: unknown) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
let pass = 0; let fail = 0;
const check = (name: string, ok: boolean, info = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`); };

(async () => {
  await post('/api/config', { app_language: process.env.LANG_UI === 'hi' ? 'hi-IN' : 'en-IN' });
  const mem: any = await (await fetch(`${BASE}/api/memory?owner_id=1`)).json();
  console.log(`memory rows on server: ${mem.items?.length ?? 0}`);
  const browser = await chromium.launch();
  for (const [w, h] of SIZES) {
    const sz = `${w}x${h}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 });
    const page = await ctx.newPage();
    await page.addInitScript('window.__zubaanNoPrewarm = true;');
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' }); await page.waitForTimeout(800);
    await page.locator('[data-voice^="nav-"][data-voice*="ledger"]').first().click(); await page.waitForTimeout(800);
    // a ledger row opens its side sheet; the sheet's (or the table's) Open button opens the order
    if (await page.locator('[data-voice="pl-open-row"]:visible').count()) await page.locator('[data-voice="pl-open-row"]:visible').first().click();
    else { await page.locator('[data-voice="pl-row"]:visible').first().click(); await page.waitForTimeout(400); await page.locator('[data-testid="pl-sheet-open"]').click(); }
    await page.waitForTimeout(800);
    await page.locator('[data-voice="nav-command"]').first().click();
    await page.waitForTimeout(1500);
    // the order card has to be the screen in the panel: open it again from the ledger inside the panel when needed
    if (!(await page.locator('[data-testid="command-panel"] [data-testid="order-figures"], [data-testid="command-panel"] .grid').count())) {
      const open = page.locator('[data-testid="command-panel"] [data-voice="pl-open-row"]:visible').first();
      const row = page.locator('[data-testid="command-panel"] [data-voice="pl-row"]:visible').first();
      if (await open.count()) { await open.click().catch(() => {}); await page.waitForTimeout(900); }
      else if (await row.count()) { await row.click().catch(() => {}); await page.waitForTimeout(400); await page.locator('[data-testid="pl-sheet-open"]').click().catch(() => {}); await page.waitForTimeout(900); }
    }
    const phone = w < 1024;
    const toggle = page.locator('[data-voice="cmd-memory-toggle"]').first();
    if (phone) {
      const sh = page.locator('[data-voice="cmd-sheet"]');
      if (!(await page.locator('.zc-aside-open').count())) { await sh.click().catch(() => {}); await page.waitForTimeout(400); }
      await page.locator('[data-voice="cmd-view-brain"]').click().catch(() => {}); await page.waitForTimeout(300);
    }
    const collapsedRows = await page.locator('[data-testid="memory-item"]').count();
    const header = await page.locator('[data-testid="command-memory"] .zc-brain-head').count();
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') { await toggle.click(); await page.waitForTimeout(400); }
    const openRows = await page.locator('[data-testid="memory-item"]').count();
    check(`${sz}: collapsed by default (one chip, no rows, no header row)`, collapsedRows === 0 && header === 0, `rows ${collapsedRows}, header ${header}`);
    check(`${sz}: expanded shows 1–3 rows`, openRows >= 1 && openRows <= 3, `${openRows} rows`);
    const r = await page.evaluate(`(() => {
      const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return (b.width && b.height && cs.display !== 'none' && cs.visibility !== 'hidden') ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null; };
      const memEl = document.querySelector('[data-testid="command-memory"]');
      const panel = document.querySelector('[data-testid="command-panel"]');
      const mem = box(memEl); const pan = box(panel);
      const overlap = mem && pan ? Math.max(0, Math.min(mem.r, pan.r) - Math.max(mem.l, pan.l)) * Math.max(0, Math.min(mem.b, pan.b) - Math.max(mem.t, pan.t)) : 0;
      const fig = panel && panel.querySelector('[data-testid="order-figures"]');
      let covered = 0, sampled = 0;
      if (fig && pan) { fig.scrollIntoView({ block: 'nearest' }); const f = fig.getBoundingClientRect();
        for (let i = 1; i < 10; i++) for (let j = 1; j < 4; j++) { const x = f.left + (f.width * i) / 10, y = f.top + (f.height * j) / 4;
          if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue; sampled++;
          const top = document.elementFromPoint(x, y); if (!top || !panel.contains(top)) covered++; } }
      return { mem, pan, overlap: Math.round(overlap), fig: Boolean(fig), sampled, covered };
    })()`) as any;
    check(`${sz}: memory and order screen do not overlap`, r.overlap === 0, `overlap ${r.overlap}px², mem ${JSON.stringify(r.mem)}, panel ${JSON.stringify(r.pan)}`);
    if (phone) {
      // phone: brain view (memory) and result view (order) are one sheet, one at a time; check the result view too
      await page.locator('[data-voice="cmd-view-result"]').click().catch(() => {}); await page.waitForTimeout(400);
    }
    const r2 = phone ? await page.evaluate(`(() => { const panel = document.querySelector('[data-testid="command-panel"]'); const fig = panel && panel.querySelector('[data-testid="order-figures"]'); if (!fig) return { fig: false, sampled: 0, covered: 0 };
      fig.scrollIntoView({ block: 'nearest' }); const f = fig.getBoundingClientRect(); let s = 0, c = 0;
      for (let i = 1; i < 10; i++) for (let j = 1; j < 4; j++) { const x = f.left + (f.width * i) / 10, y = f.top + (f.height * j) / 4; if (y < 0 || y > innerHeight) continue; s++; const t = document.elementFromPoint(x, y); if (!t || !panel.contains(t)) c++; }
      return { fig: true, sampled: s, covered: c }; })()`) as any : r;
    check(`${sz}: order card figures (amounts, due date) fully visible: 0 covered points`, r2.fig && r2.sampled > 0 && r2.covered === 0, `fig ${r2.fig}, ${r2.covered}/${r2.sampled} covered`);
    if (TAG) {
      if (phone) { await page.locator('[data-voice="cmd-view-brain"]').click().catch(() => {}); await page.waitForTimeout(300); }
      await page.screenshot({ path: `docs/screens/memory-${TAG}-${sz}.png` }); console.log(`saved docs/screens/memory-${TAG}-${sz}.png`);
    }
    await ctx.close();
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
