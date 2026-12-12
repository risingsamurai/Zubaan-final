// scripts/test-part10.ts — Part 10 checks not covered elsewhere:
//   [1] ChainMind late supplier → FutureSight at risk, in the browser: the delay is only a proposal until the yes;
//       after the yes ChainMind marks the part late, FutureSight lists the linked orders with a likely date (code)
//       and a reason, and the Promise Ledger "At risk" filter shows the same orders.
//   [2] No internal tool name (snake_case like order_create) in the visible text of any feature page, both languages.
//   [3] Every feature page has the one-line header and a metric strip (Part 9 layout).
// Own server: port 4487, temp DB, demo seed, no keys. Never port 4000/4100.
// Usage: npx tsx scripts/test-part10.ts
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Page } from 'playwright';

const PORT = 4487;
const BASE = `http://localhost:${PORT}`;
const root = path.resolve('.');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const post = (p: string, b: unknown) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
const get = async (p: string) => (await fetch(BASE + p)).json();
let pass = 0; let fail = 0;
const check = (name: string, ok: boolean, detail = '') => { if (ok) pass++; else fail++; console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? `  (${detail})` : ''}`); };

const HOME_ID: Record<string, string> = {
  'promise-ledger': 'nav-promise-ledger', 'daily-hisaab': 'nav-daily-hisaab', baatchet: 'nav-baatchet', chainmind: 'nav-chainmind',
  futuresight: 'nav-futuresight', 'service-dna': 'nav-service-dna', 'visual-promise': 'nav-visual-promise', 'dispute-twin': 'nav-dispute-twin',
  anuvaad: 'home-feature-anuvaad', shop: 'home-feature-shop-window', 'baat-pakki': 'home-feature-baat-pakki', saakh: 'home-feature-saakh',
};
const PAGES = Object.keys(HOME_ID);

async function open(page: Page, screen: string) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 20000 }); await sleep(800);
  await page.locator(`[data-voice="${HOME_ID[screen]}"]`).first().click();
  await sleep(1100);
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-p10-'));
  const env: Record<string, string | undefined> = { ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dir, AUDIO_DIR: path.join(dir, 'audio'), PUBLIC_BASE_URL: '', GEMINI_API_KEY: '', GROQ_API_KEY: '', DEMO_SEED_ON_START: 'true' };
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  const browser = await chromium.launch();
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    await post('/api/demo-reset', {});
    await post('/api/config', { app_language: 'en-IN', brain_mode: 'classic' });
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await ctx.newPage();
    await page.addInitScript(`window.__zubaanNoPrewarm = true; try { ${JSON.stringify([...PAGES, 'home', 'command', 'galla'])}.forEach((s) => localStorage.setItem('zubaan.help.seen.' + s, '1')); } catch {}`);

    console.log('\n[1] ChainMind late supplier → FutureSight at risk');
    const before = await get('/api/chain');
    const zari = (before.parts || []).find((p: any) => /zari/i.test(p.name));
    check('demo seed: zari is an open part linked to orders', Boolean(zari) && (zari.orders || []).length >= 2, zari ? `${(zari.orders || []).length} orders` : 'no zari');
    const riskBefore = (before.risks || []).length;
    const r = await (await post('/api/command/tool', { name: 'dependency_report_delay', args: { name: 'zari', reason: 'supplier late' }, text: 'zari 6 din late hai', context: { language: 'en-IN', current_screen: 'chainmind' } })).json().catch(() => ({}));
    const proposal = r?.execution?.results?.[0]?.proposal;
    check('"zari is 6 days late" is only a proposal (waits for the yes)', Boolean(proposal?.id), JSON.stringify(r?.execution?.results?.[0] || r).slice(0, 160));
    const mid = await get('/api/chain');
    check('nothing changes before the yes', (mid.risks || []).length === riskBefore && !((mid.parts || []).find((p: any) => /zari/i.test(p.name))?.late), `${(mid.risks || []).length} risks`);
    if (proposal?.id) await post(`/api/proposals/${proposal.id}/confirm`, { owner_id: 1 });
    const after = await get('/api/chain');
    const zariAfter = (after.parts || []).find((p: any) => /zari/i.test(p.name));
    check('after the yes the part is late', Boolean(zariAfter?.late), JSON.stringify(zariAfter || {}).slice(0, 120));
    const risks: any[] = after.risks || [];
    check('FutureSight data: the linked orders are at risk, each with a likely date and a reason', risks.length >= 2 && risks.every((x) => x.likely && x.reason?.en), `${risks.length} at risk`);

    await open(page, 'chainmind');
    check('ChainMind page marks zari late', (await page.locator('[data-testid="cm-part"][data-late="1"]').count()) >= 1);
    check('ChainMind lists the affected orders as at risk', (await page.locator('[data-testid="cm-affected-orders"][data-risk="1"]').count()) >= 2);
    await open(page, 'futuresight');
    const fsRows = await page.locator('[data-testid="fs-row"]').count();
    check('FutureSight page lists the at-risk orders', fsRows === risks.length && fsRows >= 2, `${fsRows} rows`);
    const reason = (await page.locator('[data-testid="fs-reason"]').first().innerText().catch(() => '')).trim();
    check('FutureSight reason names the part (plain words, says "may"/likely, never "will")', /zari/i.test(reason) && !/\bwill\b/i.test(reason), reason);
    await open(page, 'promise-ledger');
    await page.locator('[data-testid="pl-filter-risk"]').click().catch(() => {});
    await sleep(400);
    const riskRows = await page.locator('[data-testid="pl-row"]:visible').count();
    check('Promise Ledger "At risk" filter shows the same orders', riskRows === risks.length, `${riskRows} rows vs ${risks.length}`);

    console.log('\n[2] No internal tool names; [3] header + metric strip on every page');
    for (const lang of ['en', 'hi'] as const) {
      await post('/api/config', { app_language: lang === 'en' ? 'en-IN' : 'hi-IN' });
      const bad: string[] = []; const noHead: string[] = []; const noMetrics: string[] = [];
      for (const s of PAGES) {
        await open(page, s);
        const text = await page.locator('[data-testid="screen-shell"]').innerText().catch(() => '');
        const hits = (text.match(/\b[a-z]+_[a-z_]+\b/g) || []);
        if (hits.length) bad.push(`${s}: ${[...new Set(hits)].slice(0, 3).join(',')}`);
        if (!(await page.locator('[data-testid="screen-shell"] .zb-head').count())) noHead.push(s);
        if (!(await page.locator('[data-testid="screen-shell"] .zb-metrics').count())) noMetrics.push(s);
      }
      check(`${lang}: no internal tool name on any of ${PAGES.length} pages`, bad.length === 0, bad.join(' | '));
      check(`${lang}: one-line header on every page`, noHead.length === 0, noHead.join(','));
      check(`${lang}: metric strip on every page`, noMetrics.length === 0, noMetrics.join(','));
    }
    await post('/api/config', { app_language: 'en-IN', brain_mode: 'classic' });
  } finally {
    await browser.close();
    server.kill();
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* temp */ }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
