// Order card look check (own server only: BASE_URL, never 4000/4100). For 1920x1080, 1366x768 and 375x812, en and hi:
//  - the card is not clipped (no ancestor between it and the page cuts it; its own content fits);
//  - one quiet status line (dot + text, no border/badge), no old badge box; text in the app language;
//  - the figures grid is one column on a phone and side-by-side columns on desktop; "Due: …" on one line;
//  - on /command with the memory open: >= 16px between the memory chip area and the order screen, no overlap.
// Saves docs/screens/order-card-<lang>-<WxH>.png (the order page) and order-card-command-<lang>-<WxH>.png.
import { chromium, type Page } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
const SIZES = [[1920, 1080], [1366, 768], [375, 812]] as const;
const post = (p: string, b: unknown) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
let pass = 0; let fail = 0;
const check = (name: string, ok: boolean, info = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`); };

async function openOrder(page: Page) {
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' }); await page.waitForTimeout(700);
  await page.locator('[data-voice^="nav-"][data-voice*="ledger"]').first().click(); await page.waitForTimeout(700);
  // a row opens the side sheet; its Open button opens the order
  await page.locator('[data-voice="pl-row"]:visible').first().click(); await page.waitForTimeout(400);
  await page.locator('[data-testid="pl-sheet"] [data-voice="pl-open-row"]').first().click(); await page.waitForTimeout(900);
}

const CARD_JS = `(() => {
  const card = document.querySelector('[data-testid="order-card"]'); if (!card) return null;
  const r = card.getBoundingClientRect();
  // an ancestor that hides overflow and is smaller than the card would cut it
  let cut = '';
  for (let p = card.parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p); const pr = p.getBoundingClientRect();
    if (/(hidden|clip)/.test(cs.overflowY) && (pr.top > r.top + 1 || pr.bottom < r.bottom - 1)) { cut = (p.className || p.tagName).toString().slice(0, 60); break; }
  }
  const status = card.querySelector('[data-testid="order-status-line"]');
  const sc = status ? getComputedStyle(status) : null;
  const figs = [...card.querySelectorAll('[data-testid="order-figures"] > div')].map((d) => Math.round(d.getBoundingClientRect().left));
  const due = card.querySelector('[data-testid="order-dates"] span:nth-child(2)');
  const pad = parseFloat(getComputedStyle(card).paddingTop);
  return {
    cut, ownFits: card.scrollHeight <= card.clientHeight + 1, pad,
    status: status ? status.innerText.trim() : null, statusBorder: sc ? sc.borderTopWidth : null,
    oldBadge: [...card.querySelectorAll('span')].some((s) => /Customer ne abhi jawab nahi|abhi jawab nahi diya/i.test(s.innerText)),
    cols: new Set(figs).size, nfig: figs.length,
    dueOneLine: due ? due.getClientRects().length === 1 && due.getBoundingClientRect().height < 30 : false, dueText: due ? due.innerText : '',
    text: card.innerText,
  };
})()`;

(async () => {
  const browser = await chromium.launch();
  for (const lang of ['en', 'hi'] as const) {
    await post('/api/config', { app_language: lang === 'en' ? 'en-IN' : 'hi-IN' });
    for (const [w, h] of SIZES) {
      const sz = `${w}x${h}`; const phone = w < 640;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 });
      const page = await ctx.newPage();
      await page.addInitScript(`window.__zubaanNoPrewarm = true; try { localStorage.setItem('zubaan.lang', '${lang === 'en' ? 'en-IN' : 'hi-IN'}'); } catch {}`);
      await openOrder(page);
      const c: any = await page.evaluate(CARD_JS);
      check(`${lang} ${sz}: order card shown`, Boolean(c));
      if (c) {
        check(`${lang} ${sz}: not clipped by any container, own content fits`, !c.cut && c.ownFits, c.cut || '');
        check(`${lang} ${sz}: padding ${phone ? 16 : 24}px`, c.pad === (phone ? 16 : 24), `${c.pad}px`);
        check(`${lang} ${sz}: one status line, no border, no old badge`, Boolean(c.status) && c.statusBorder === '0px' && !c.oldBadge, c.status);
        check(`${lang} ${sz}: status text in the app language`, lang === 'en' ? !/[ऀ-ॿ]/.test(c.status) : /[ऀ-ॿ]/.test(c.status), c.status);
        check(`${lang} ${sz}: figures ${phone ? 'one column' : 'in columns'}`, phone ? c.cols === 1 : c.cols >= 2, `${c.cols} columns for ${c.nfig}`);
        check(`${lang} ${sz}: "Due: …" on one line`, c.dueOneLine, c.dueText);
        if (lang === 'en') check(`${lang} ${sz}: no Hindi on the card`, !/[ऀ-ॿ]/.test(c.text) && !/\b(abhi|nahi|karo|bheja|banayein|jawab|mili)\b/i.test(c.text), (c.text.match(/.*(abhi|nahi|karo|bheja|banayein|jawab|mili|[ऀ-ॿ]).*/i) || [''])[0].slice(0, 80));
        // full-page capture clipped to the card (an element shot scrolls it under the fixed top bar)
        const box: any = await page.evaluate(`(() => { const r = document.querySelector('[data-testid="order-card"]').getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; })()`);
        await page.screenshot({ path: `docs/screens/order-card-${lang}-${sz}.png`, fullPage: true, clip: { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: Math.min(w, box.width + 16), height: box.height + 16 } });
      }
      // /command: the same order screen under the Live Brain and the open memory
      await page.locator('[data-voice="nav-command"]').first().click(); await page.waitForTimeout(1400);
      if (w < 1024) { if (!(await page.locator('.zc-aside-open').count())) await page.locator('[data-voice="cmd-sheet"]').click().catch(() => {}); await page.waitForTimeout(300); }
      else {
        const t = page.locator('[data-voice="cmd-memory-toggle"]').first();
        if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click(); await page.waitForTimeout(400);
        const g: any = await page.evaluate(`(() => { const m = document.querySelector('[data-testid="command-memory"]'); const chip = document.querySelector('[data-testid="memory-toggle"]'); const p = document.querySelector('[data-testid="command-panel"]'); if (!m || !p) return null;
          const card = p.querySelector('[data-testid="order-card"]'); const mb = m.getBoundingClientRect(); const cb = chip.getBoundingClientRect(); const pb = p.getBoundingClientRect();
          const lab = card ? [...card.querySelectorAll('span.text-xs')].map((s) => s.getBoundingClientRect()) : [];
          const hit = lab.some((l) => l.bottom > pb.top && l.top < cb.bottom && l.left < cb.right && l.right > cb.left);
          return { gap: Math.round(pb.top - (mb.bottom - 16)), chipToPanel: Math.round(pb.top - cb.bottom), hit, card: Boolean(card) }; })()`);
        check(`${lang} ${sz}: /command — >= 16px between the memory and the order screen; chip never over a label`, Boolean(g) && g.card && g.gap >= 16 && !g.hit, JSON.stringify(g));
      }
      await page.screenshot({ path: `docs/screens/order-card-command-${lang}-${sz}.png` });
      await ctx.close();
    }
  }
  await post('/api/config', { app_language: 'en-IN' });
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
