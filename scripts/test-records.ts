// scripts/test-records.ts — Records in Chromium at 1920×1080, 1366×768 and 375×812 (own port 4501, temp DB copy).
// Checks: the page loads, 6 metric cards, a card click filters the table, the drawer opens, CSV downloads (whole
// view), nothing overflows sideways, no text over 40px, cards do not overlap, no page errors.
// SHOTS=1 also writes docs/screens/records-1920.png and records-375.png.
import { chromium, type Page } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { startApp, root, launchChromium } from './zb-harness.js';

const PORT = Number(process.env.PORT || 4501);
let pass = 0; let fail = 0;
const ok = (c: boolean, m: string) => { if (c) { pass++; console.log(`  ✓ ${m}`); } else { fail++; console.log(`  ✗ ${m}`); } };

async function openRecords(page: Page, base: string) {
  await page.goto(base);
  await page.waitForSelector('[data-testid="nav-records"], [data-voice="home-feature-records"]', { timeout: 20000 });
  const nav = page.locator('[data-testid="nav-records"]');
  if (await nav.isVisible().catch(() => false)) await nav.click();
  else await page.locator('[data-voice="home-feature-records"]').first().click();
  await page.waitForSelector('[data-testid="rc-card-earned"]', { timeout: 20000 });
}
async function layoutChecks(page: Page, label: string) {
  const r = await page.evaluate(() => {
    const big = [...document.querySelectorAll('body *')].filter((e) => (e as HTMLElement).offsetParent && parseFloat(getComputedStyle(e).fontSize) > 40).map((e) => e.tagName + '.' + (e as HTMLElement).className);
    const cards = [...document.querySelectorAll('[data-testid^="rc-card-"]')].map((e) => e.getBoundingClientRect());
    let overlap = 0;
    for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i]; const b = cards[j];
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap++;
    }
    const page = document.querySelector('[data-testid="rc-page"]') as HTMLElement;
    return { big, overlap, sideways: document.documentElement.scrollWidth - window.innerWidth, pageOver: page ? page.scrollWidth - page.clientWidth : 0 };
  });
  ok(r.big.length === 0, `${label}: no text over 40px ${r.big.slice(0, 3).join(' ')}`);
  ok(r.overlap === 0, `${label}: metric cards do not overlap`);
  ok(r.sideways <= 1 && r.pageOver <= 1, `${label}: nothing cut off sideways (page ${r.sideways}px, records ${r.pageOver}px)`);
}

async function main() {
  const app = await startApp(PORT);
  const browser = await launchChromium(chromium);
  try {
    for (const [w, h] of [[1920, 1080], [1366, 768], [375, 812]] as const) {
      const label = `${w}×${h}`;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, acceptDownloads: true, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
      const page = await ctx.newPage();
      await page.addInitScript(() => { try { localStorage.setItem('zubaan.lang', 'en-IN'); for (const k of ['records', 'home', 'command']) localStorage.setItem(`zubaan.help.seen.${k}`, '1'); } catch { /* */ } });
      const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
      const failed: string[] = []; page.on('response', (r) => { if (r.url().includes('/api/records') && r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
      await openRecords(page, app.base);
      ok(await page.locator('[data-testid^="rc-card-"]').count() === 6, `${label}: 6 metric cards`);
      await page.waitForSelector('[data-testid="rc-row"]', { timeout: 15000 });
      ok(await page.locator('[data-testid="rc-chain"]').innerText().then((t) => /Record chain checked · intact/.test(t)), `${label}: chain strip "checked · intact"`);
      await page.locator('[data-testid="rc-period-all"]').click();
      await page.waitForTimeout(600);
      await Promise.all([page.waitForResponse((r) => r.url().includes('/api/records/list') && r.url().includes('status=overdue')), page.locator('[data-testid="rc-card-overdue"]').click()]);
      await page.waitForTimeout(400);
      const states = await page.locator('[data-testid="rc-row"]').evaluateAll((rs) => rs.map((r) => r.getAttribute('data-status')));
      ok(states.length > 0 && states.every((s) => s === 'overdue'), `${label}: the Overdue card filters the table (${states.length} rows, all overdue)`);
      await layoutChecks(page, label);
      if (process.env.SHOTS && (w === 1920 || w === 375)) {
        await page.locator('[data-testid="rc-period-all"]').click(); await page.locator('[data-testid="rc-tab-orders"]').click();
        await page.waitForTimeout(800);
        fs.mkdirSync(path.join(root, 'docs', 'screens'), { recursive: true });
        await page.screenshot({ path: path.join(root, 'docs', 'screens', `records-${w}.png`), fullPage: w === 375 });
      }
      await page.locator('[data-testid="rc-row"]').first().click();
      ok(await page.locator('[data-testid="rc-drawer"]').isVisible({ timeout: 5000 }).catch(() => false), `${label}: the drawer opens on a row`);
      await page.keyboard.press('Escape');
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.locator('[data-testid="rc-page"] [data-voice="rc-export"]').click()]);
      const csv = fs.readFileSync(await dl.path(), 'utf8');
      ok(/^﻿?id,customer/.test(csv) && csv.trim().split('\n').length > 1, `${label}: CSV downloads (${csv.trim().split('\n').length - 1} rows)`);
      const [wd] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator('[data-testid="rc-page"] [data-voice="rc-export-word"]').click()]);
      const docx = fs.readFileSync(await wd.path());
      ok(docx.subarray(0, 2).toString() === 'PK' && docx.length > 5000 && wd.suggestedFilename().endsWith('.docx'), `${label}: Word file downloads (${wd.suggestedFilename()}, ${docx.length} bytes)`);
      ok(errors.length === 0, `${label}: no page errors ${errors.slice(0, 2).join(' | ')}`);
      ok(failed.length === 0, `${label}: no failed Records calls ${failed.slice(0, 2).join(' ')}`);
      await ctx.close();
    }
  } finally {
    await browser.close(); app.stop();
  }
  console.log(`\nRecords e2e: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
