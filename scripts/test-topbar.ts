// scripts/test-topbar.ts — Part 8: the top bars fold into a 28 px strip on every page (chevron, Ctrl+Shift+H, voice),
// and the choice is remembered across reloads. Fixed layers (Command Center) follow the strip.
// Voice ("hide the top bar" through Gemini's ui_press) is checked in test-gemini-only.ts [4e]; the alias match in
// shared/actionRegistry.test.ts. Own server (port 4483, temp DB, no key). Usage: npx tsx scripts/test-topbar.ts
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Page } from 'playwright';

const PORT = 4483;
const BASE = `http://localhost:${PORT}`;
const root = path.resolve('.');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (name: string, ok: boolean, info = '') => { if (ok) pass++; else fail++; console.log(`  ${ok ? '✓' : '✗'} ${name}${ok || !info ? '' : ` — ${info}`}`); };
const PAGES = ['/', '/promise-ledger', '/baatchet', '/daily-hisaab', '/chainmind', '/dispute-twin', '/settings', '/command'];

const state = async (page: Page) => page.evaluate(() => ({
  strip: (document.querySelector('[data-testid="topbar-strip"]') as HTMLElement | null)?.getBoundingClientRect().height ?? 0,
  nav: !!(document.querySelector('header [data-voice="topbar-hide"]') as HTMLElement | null)?.offsetParent,
  typed: !!(document.querySelector('[data-voice="typed-command-input"]') as HTMLElement | null)?.offsetParent,
  attr: document.documentElement.dataset.topbar,
  cmdTop: (document.querySelector('[data-testid="command"]') as HTMLElement | null)?.getBoundingClientRect().top ?? null,
  sub: !!(document.querySelector('[data-testid="command-subheader"]') as HTMLElement | null)?.getClientRects().length,
  dot: !!document.querySelector('[data-testid="topbar-strip"] [data-testid="topbar-dot"]'),
  lang: (document.querySelector('[data-testid="topbar-lang"]') as HTMLElement | null)?.innerText ?? '',
}));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-topbar-'));
  const env: Record<string, string | undefined> = { ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dir, AUDIO_DIR: path.join(dir, 'audio'), PUBLIC_BASE_URL: '', GEMINI_API_KEY: '', GROQ_API_KEY: '', ZUBAAN_VOICE_MODE: 'gemini_only', DEMO_SEED_ON_START: 'true' };
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  const b = await chromium.launch();
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_language: 'en-IN'}) });
    for (const vp of [{ width: 1366, height: 768 }, { width: 375, height: 760 }]) {
      console.log(`[${vp.width}×${vp.height}]`);
      const ctx = await b.newContext({ viewport: vp });
      const page = await ctx.newPage();
      await page.addInitScript('window.__zubaanNoPrewarm = true;');
      await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.locator('[data-testid="topbar-hide"]').waitFor({ timeout: 15000 });
      let s = await state(page);
      check('starts shown: full bar and typed row, no strip', s.nav && s.typed && s.strip === 0 && s.attr === 'shown', JSON.stringify(s));
      await page.click('[data-testid="topbar-hide"]'); await sleep(200);
      s = await state(page);
      check('chevron → 28 px strip; bar and typed row folded', s.strip === 28 && !s.nav && !s.typed && s.attr === 'hidden', JSON.stringify(s));
      check('strip keeps only the chevron, the brand dot and the language tag', s.dot && s.lang === 'EN' && (await page.locator('[data-testid="topbar-strip"] button').count()) === 1, JSON.stringify(s));
      for (const p of PAGES) {
        await page.goto(BASE + p, { waitUntil: 'domcontentloaded', timeout: 15000 }); await sleep(700);
        s = await state(page);
        const okCmd = p !== '/command' || (s.cmdTop !== null && Math.abs(s.cmdTop - 28) <= 1 && !s.sub);
        check(`${p}: still folded after load (remembered)${p === '/command' ? ', Command Center starts under the strip, its sub-header folded too' : ''}`, s.strip === 28 && !s.nav && okCmd, JSON.stringify(s));
      }
      await page.keyboard.press('Control+Shift+H'); await sleep(200);
      s = await state(page);
      check('Ctrl+Shift+H shows it again (on /command: full bar and its sub-header back)', s.strip === 0 && s.nav && s.sub && s.cmdTop !== null && Math.abs(s.cmdTop - 64) <= 1, JSON.stringify(s));
      await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(700);
      s = await state(page);
      check('shown state remembered across reload', s.strip === 0 && s.nav, JSON.stringify(s));
      await page.keyboard.press('Control+Shift+H'); await sleep(200);
      check('Ctrl+Shift+H hides it', (await state(page)).strip === 28);
      await page.click('[data-testid="topbar-show"]'); await sleep(200);
      check('strip chevron shows it', (await state(page)).nav);
      await ctx.close();
    }
  } catch (e) { fail++; console.log('  ✗ crashed —', (e as Error).message); } finally { await b.close(); server.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
