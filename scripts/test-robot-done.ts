// scripts/test-robot-done.ts — Part 7: the robot's done state on /command. Happy-arc eyes for about a second, one teal
// ring ripple, a light travelling back along each finished step's line; with reduced motion only the happy eyes show
// (no ripple, no lights). At 1366×768 no two circles overlap: idle feature nodes, step nodes and the robot.
// Own server (port 4482, temp DB, Gemini-only, no key). Usage: npx tsx scripts/test-robot-done.ts
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Page } from 'playwright';

const PORT = 4482;
const BASE = `http://localhost:${PORT}`;
const root = path.resolve('.');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (name: string, ok: boolean, info = '') => { if (ok) pass++; else fail++; console.log(`  ${ok ? '✓' : '✗'} ${name}${ok || !info ? '' : ` — ${info}`}`); };

type Box = { x: number; y: number; width: number; height: number; name: string };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
const pairs = (bs: Box[]) => { const out: string[] = []; for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if (overlaps(bs[i], bs[j])) out.push(`${bs[i].name} × ${bs[j].name}`); return out; };
async function boxes(page: Page, sel: string, name: string): Promise<Box[]> {
  const loc = page.locator(sel); const n = await loc.count(); const out: Box[] = [];
  for (let i = 0; i < n; i++) { const b = await loc.nth(i).boundingBox(); if (b) out.push({ ...b, name: `${name}${i}` }); }
  return out;
}
const runCommand = (page: Page) => page.evaluate(`(() => { const ev = (d) => window.dispatchEvent(new CustomEvent('zubaan:command-event', { detail: d }));
  ev({ type: 'owner-line', text: 'open chainmind and the ledger', final: true });
  ev({ type: 'tool-start', name: 'nav_open', args: { target: 'chainmind' } }); ev({ type: 'tool-done', name: 'nav_open', ok: true });
  ev({ type: 'tool-start', name: 'nav_open', args: { target: 'ledger' } }); ev({ type: 'tool-done', name: 'nav_open', ok: true });
  ev({ type: 'steps-done' }); })()`);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-robot-'));
  const env: Record<string, string | undefined> = { ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dir, AUDIO_DIR: path.join(dir, 'audio'), PUBLIC_BASE_URL: '', GEMINI_API_KEY: '', GROQ_API_KEY: '', ZUBAAN_VOICE_MODE: 'gemini_only', DEMO_SEED_ON_START: 'true' };
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  const b = await chromium.launch();
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    for (const [label, motion] of [['full motion', 'no-preference'], ['reduced motion', 'reduce']] as const) {
      console.log(`[${label}]`);
      const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: motion });
      const page = await ctx.newPage();
      await page.addInitScript('window.__zubaanNoPrewarm = true;');
      await page.goto(BASE + '/command', { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.locator('[data-testid="command-robot"]').waitFor({ timeout: 15000 }); await sleep(800);
      if (motion === 'no-preference') {
        const idle = [...await boxes(page, '[data-testid="cmd-feature"]', 'feature'), ...await boxes(page, '[data-testid="command-robot"] svg', 'robot')];
        const hit = pairs(idle);
        check(`idle: ${idle.length - 1} feature nodes and the robot, none overlap at 1366×768`, idle.length > 3 && hit.length === 0, hit.join(', '));
        const stage = await page.locator('[data-testid="command-stage"]').boundingBox();
        const out = idle.filter((x) => stage && (x.x < stage.x - 1 || x.y < stage.y - 1 || x.x + x.width > stage.x + stage.width + 1 || x.y + x.height > stage.y + stage.height + 1));
        check('idle: every node inside the stage', out.length === 0, out.map((o) => o.name).join(', '));
      }
      await runCommand(page);
      await page.waitForFunction(() => document.querySelector('[data-testid="command"]')?.getAttribute('data-robot') === 'done', null, { timeout: 5000 }).catch(() => null);
      check('robot reaches done', (await page.locator('[data-testid="command"]').getAttribute('data-robot')) === 'done');
      const happy = page.locator('[data-testid="robot-happy"]');
      await sleep(150);
      check('happy-arc eyes show', await happy.evaluate((el) => getComputedStyle(el).display !== 'none' && Number(getComputedStyle(el).opacity) > 0.5));
      const okSteps = await page.locator('[data-testid="cmd-orbit"][data-status="ok"]').count();
      const lights = page.locator('[data-testid="robot-back-light"]');
      const ripple = page.locator('[data-testid="robot-ripple"]');
      const active = await page.locator('[data-testid="cmd-orbit"]').count();
      const run = [...await boxes(page, '[data-testid="cmd-orbit"]', 'step'), ...await boxes(page, '[data-testid="command-robot"] svg', 'robot')];
      const hit = pairs(run);
      check(`done: ${active} step nodes and the robot, none overlap`, active >= 2 && hit.length === 0, hit.join(', '));
      if (motion === 'no-preference') {
        check('teal ring ripple shows', await ripple.evaluate((el) => getComputedStyle(el).display !== 'none' && getComputedStyle(el).animationName === 'zc-ripple'));
        check(`one light per finished step (${okSteps})`, okSteps >= 2 && (await lights.count()) === okSteps, String(await lights.count()));
        const moving = await lights.first().evaluate((el) => getComputedStyle(el).animationName);
        check('lights travel back to the robot', moving === 'zc-back', moving);
        await sleep(1500);
        check('after ~1 s the happy eyes give way to the normal eyes', await happy.evaluate((el) => Number(getComputedStyle(el).opacity) < 0.1) && await page.locator('[data-testid="command-robot"] .zc-eyes').first().evaluate((el) => Number(getComputedStyle(el).opacity) > 0.9));
        check('lights end hidden at the robot', await lights.first().evaluate((el) => Number(getComputedStyle(el).opacity) < 0.1));
      } else {
        check('reduced motion: no ripple', await ripple.evaluate((el) => getComputedStyle(el).display === 'none'));
        check('reduced motion: no travelling lights', (await lights.count()) === 0 || await lights.first().evaluate((el) => getComputedStyle(el).display === 'none'));
        await sleep(1500);
        check('reduced motion: happy eyes stay (no animation)', await happy.evaluate((el) => Number(getComputedStyle(el).opacity) > 0.9));
      }
      await ctx.close();
    }
  } catch (e) { fail++; console.log('  ✗ crashed —', (e as Error).message); } finally { await b.close(); server.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
