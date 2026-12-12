// scripts/shoot-polish.ts — screenshots of every feature page: full page and inside the Command Center's right panel
// (about 35%), at 1920, 1366 and 375, in English and Hindi. Own server (port 4485, temp DB, demo seed, no key);
// never port 4000/4100.
//   OUT=docs/screens/polish (default) — file prefix: <OUT>-<screen>-<full|panel>-<lang>-<WxH>.png
//   ONLY=promise-ledger,daily-hisaab — only these screens; LANGS=en; SIZES=1920x1080,375x812
//   /command states: see scripts/shoot-command.ts
// Usage: npx tsx scripts/shoot-polish.ts
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Page } from 'playwright';

const PORT = 4485;
const BASE = `http://localhost:${PORT}`;
const root = path.resolve('.');
const OUT = process.env.OUT || 'docs/screens/polish';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const post = (p: string, b: unknown) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });

const SCREENS = ['promise-ledger', 'commitment-detail', 'daily-hisaab', 'galla', 'baatchet', 'chainmind', 'futuresight', 'visual-promise', 'service-dna', 'anuvaad', 'shop', 'baat-pakki', 'saakh', 'dispute-twin', 'settings'];
const ONLY = (process.env.ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const LANGS = (process.env.LANGS || 'en,hi').split(',') as Array<'en' | 'hi'>;
const SIZES = (process.env.SIZES || '1920x1080,1366x768,375x812').split(',').map((s) => s.split('x').map(Number) as [number, number]);
const saved: string[] = [];

async function shot(page: Page, name: string) {
  const file = `${OUT}-${name}.png`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file });
  saved.push(file);
}

// each screen is reached the way the owner taps it: from Home (the app keeps the screen in state, not in the URL)
const HOME_ID: Record<string, string> = {
  'promise-ledger': 'nav-promise-ledger', 'daily-hisaab': 'nav-daily-hisaab', baatchet: 'nav-baatchet', chainmind: 'nav-chainmind',
  futuresight: 'nav-futuresight', 'service-dna': 'nav-service-dna', 'visual-promise': 'nav-visual-promise', 'dispute-twin': 'nav-dispute-twin',
  anuvaad: 'home-feature-anuvaad', shop: 'home-feature-shop-window', 'baat-pakki': 'home-feature-baat-pakki', saakh: 'home-feature-saakh',
  settings: 'home-feature-settings', galla: 'nav-daily-hisaab',
};
async function open(page: Page, screen: string) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 20000 }); await sleep(900);
  const id = screen === 'commitment-detail' ? HOME_ID['promise-ledger'] : HOME_ID[screen];
  await page.locator(`[data-voice="${id}"]`).first().click();
  await sleep(1100);
  if (screen === 'commitment-detail') {
    // narrow widths: the table (and its Open button) is hidden; open the row's sheet, then its Open button
    if (!(await page.locator('[data-voice="pl-open-row"]:visible').count())) { await page.locator('[data-voice="pl-row"]:visible').first().click(); await sleep(400); }
    await page.locator('[data-voice="pl-open-row"]:visible').first().click(); await sleep(1000);
  }
  if (screen === 'galla') { await page.locator('[data-voice="dh-galla"]').first().click(); await sleep(1000); } // "in progress" on Home: reached from Daily Hisaab
  const now = await page.evaluate(() => document.documentElement.dataset.screen || '');
  if (now !== screen) console.log(`  ! ${screen}: on "${now}"`);
  await sleep(300);
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-shoot-'));
  const env: Record<string, string | undefined> = { ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dir, AUDIO_DIR: path.join(dir, 'audio'), PUBLIC_BASE_URL: '', GEMINI_API_KEY: '', GROQ_API_KEY: '', ZUBAAN_VOICE_MODE: 'gemini_only', DEMO_SEED_ON_START: 'true' };
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  const browser = await chromium.launch();
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    await post('/api/demo-reset', {}); // the clean demo seed (own temp DB)
    const screens = ONLY.length ? SCREENS.filter((s) => ONLY.includes(s)) : SCREENS;
    for (const lang of LANGS) {
      await post('/api/config', { app_language: lang === 'en' ? 'en-IN' : 'hi-IN' });
      for (const [w, h] of SIZES) {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
        const page = await ctx.newPage();
        // the "?" card stays closed (seen), so the page itself is in the picture
        await page.addInitScript(`window.__zubaanNoPrewarm = true; try { ${JSON.stringify([...SCREENS, 'home', 'command'])}.forEach((s) => localStorage.setItem('zubaan.help.seen.' + s, '1')); localStorage.setItem('zubaan.topbarHidden', '0'); } catch {}`);
        const sz = `${w}x${h}`;
        for (const screen of screens) {
          await open(page, screen);
          await shot(page, `${screen}-full-${lang}-${sz}`);
          if (w >= 1024) {
            await page.locator('[data-voice="nav-command"]').first().click();
            await sleep(1500);
            await shot(page, `${screen}-panel-${lang}-${sz}`);
          }
        }
        // /command states (idle, running, done, waiting for the yes): scripts/shoot-command.ts drives them through a mock Live socket
        await ctx.close();
      }
    }
  } finally { await browser.close(); server.kill(); }
  console.log(saved.join('\n'));
  console.log(`${saved.length} screenshots`);
})().catch((e) => { console.error(e); process.exit(1); });
