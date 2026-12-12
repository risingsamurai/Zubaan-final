// scripts/test-smoke.ts — whole-app smoke test in Chromium at 1366×768 on its own port (4505, temp copy of the demo
// DB; never 4000/4100). Opens every module screen (left rail) and every home row, and checks each for page errors,
// console errors, failed API calls (4xx/5xx), the error screen, sideways overflow, and the page title area being
// covered by another fixed element. SHOTS=1 writes docs/screens/feat-<id>.png for every module screen.
import { chromium, type Page } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { startApp, root, launchChromium } from './zb-harness.js';
import { MODULE_REGISTRY } from '../shared/modules.js';
import { HOME_FEATURES } from '../shared/homeFeatures.js';
// screens that are opened from another screen (their home row is marked in progress)
const VIA: Record<string, string[]> = { galla: ['[data-feature="daily-hisaab"]', '[data-voice="dh-galla"]'] };

const PORT = 4505;
let pass = 0; let fail = 0; const problems: string[] = [];
const ok = (c: boolean, m: string) => { if (c) { pass++; } else { fail++; problems.push(m); console.log(`  ✗ ${m}`); } };
const SKIP_CONSOLE = [/Failed to load resource/i, /favicon/i, /fonts\.googleapis|fonts\.gstatic/i, /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|net::ERR_/i, /Gemini|live token|LIVE_|voice token/i, /WebSocket/i, /speechSynthesis|SpeechRecognition/i];

async function check(page: Page, label: string, errs: string[], bad: string[]) {
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => {
    const txt = document.body.innerText || '';
    const crash = /Something went wrong|Kuch gadbad ho gayi|Unexpected Application Error/i.test(txt) && !!document.querySelector('[data-testid="error-boundary"], .zb-error-boundary');
    const h = (document.querySelector('.zb-title') || document.querySelector('main h1, main h2, h1')) as HTMLElement | null;
    let covered = false;
    if (h) {
      const b = h.getBoundingClientRect();
      if (b.width && b.height && b.top >= 0 && b.top < window.innerHeight) {
        const top = document.elementFromPoint(b.left + Math.min(20, b.width / 2), b.top + b.height / 2);
        let el: Element | null = top; let fixed: Element | null = null;
        while (el && el !== document.body) { if (getComputedStyle(el).position === 'fixed') { fixed = el; break; } el = el.parentElement; }
        covered = !!top && !h.contains(top) && !top.contains(h) && !!fixed && !fixed.contains(h);
        if (covered) (window as any).__zbCover = `${fixed!.tagName}.${String((fixed as HTMLElement).className).slice(0, 80)} [${(fixed as HTMLElement).innerText.slice(0, 60)}]`;
      }
    }
    return { cover: (window as any).__zbCover || '', crash, covered, side: document.documentElement.scrollWidth - window.innerWidth, title: h?.innerText?.slice(0, 40) || '' };
  });
  ok(!r.crash, `${label}: no error screen`);
  ok(r.side <= 1, `${label}: no sideways overflow (${r.side}px)`);
  ok(!r.covered, `${label}: the title "${r.title}" is not covered by a fixed element ${r.cover}`);
  ok(errs.length === 0, `${label}: no page/console errors ${errs.slice(0, 2).join(' | ')}`);
  ok(bad.length === 0, `${label}: no failed API calls ${bad.slice(0, 3).join(' ')}`);
  errs.length = 0; bad.length = 0;
  return r;
}

async function main() {
  const app = await startApp(PORT);
  const browser = await launchChromium(chromium);
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  const errs: string[] = []; const bad: string[] = [];
  page.on('pageerror', (e) => errs.push(`pageerror: ${String(e).slice(0, 120)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !SKIP_CONSOLE.some((re) => re.test(m.text()))) errs.push(`console: ${m.text().slice(0, 120)}`); });
  page.on('response', (r) => { const u = r.url(); if (u.includes('/api/') && r.status() >= 400 && !/\/api\/(voice|live|command\/token|tts)/.test(u)) bad.push(`${r.status()} ${u.replace(app.base, '')}`); });
  try {
    await page.goto(app.base);
    await page.waitForSelector('[data-testid="home-feature-row"]', { timeout: 30000 });
    await check(page, 'home', errs, bad);
    const mods = MODULE_REGISTRY.filter((m) => m.id !== 'home');
    for (const m of mods) {
      await page.goto(app.base); await page.waitForSelector('[data-testid="home-feature-row"]', { timeout: 30000 });
      errs.length = 0; bad.length = 0;
      const hf = HOME_FEATURES.find((f) => f.screen === m.id && f.status === 'working');
      const tries = [...(VIA[m.id] ? [] : [`[data-voice="nav-${m.id}"]`, `[data-feature="${hf?.id ?? m.id}"]:not([aria-disabled="true"])`, `[data-feature="${m.id}"]:not([aria-disabled="true"])`])];
      let opened = false;
      if (VIA[m.id]) { for (const sel of VIA[m.id]) { await page.locator(sel).first().click({ timeout: 8000 }); await page.waitForTimeout(500); } opened = true; }
      for (const sel of tries) { if (opened) break; const b = page.locator(sel).first(); if (await b.isVisible().catch(() => false)) { await b.click(); opened = true; } }
      if (!opened) { ok(false, `${m.id}: no visible way to open it`); continue; }
      const r = await check(page, `screen ${m.id}`, errs, bad);
      console.log(`  · ${m.id.padEnd(15)} "${r.title}"`);
      if (process.env.SHOTS) { fs.mkdirSync(path.join(root, 'docs', 'screens'), { recursive: true }); await page.screenshot({ path: path.join(root, 'docs', 'screens', `feat-${m.id}.png`) }); }
    }
    // every home row
    await page.goto(app.base); await page.waitForSelector('[data-testid="home-feature-row"]', { timeout: 30000 });
    const ids = await page.locator('[data-testid="home-feature-row"]:not([aria-disabled="true"])').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.feature || ''));
    for (const id of ids) {
      await page.goto(app.base); await page.waitForSelector('[data-testid="home-feature-row"]', { timeout: 30000 });
      errs.length = 0; bad.length = 0;
      await page.locator(`[data-feature="${id}"]`).first().click();
      await check(page, `home row ${id}`, errs, bad);
      await page.keyboard.press('Escape').catch(() => undefined);
    }
    console.log(`  · ${ids.length} home rows opened`);
  } finally {
    await browser.close(); app.stop();
  }
  console.log(`\nSmoke 1366: ${pass} passed, ${fail} failed`);
  if (problems.length) fs.writeFileSync('/tmp/zb-smoke-problems.txt', problems.join('\n'));
  process.exit(fail ? 1 : 0);
}
void main();
