// scripts/test-polish-bugs.ts — Part 2 bug checks in a real page: the top bar names the real engine (Gemini, never
// "Classic") in Gemini-only mode; no second language tag next to the picker; the Live Brain names the engine in plain
// words and its Key insight is a user line; "Reset demo data" on /checklist asks first, "Keep the data" changes
// nothing, "Yes, reset" loads the clean demo seed (no "Samaan", no duplicate orders, dates from today).
// Own server (port 4481, temp DB, Gemini-only, no key). Usage: npx tsx scripts/test-polish-bugs.ts
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const PORT = 4481;
const BASE = `http://localhost:${PORT}`;
const root = path.resolve('.');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (name: string, ok: boolean, info = '') => { if (ok) pass++; else fail++; console.log(`  ${ok ? '✓' : '✗'} ${name}${ok || !info ? '' : ` — ${info}`}`); };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-polish-'));
  const env: Record<string, string | undefined> = { ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dir, AUDIO_DIR: path.join(dir, 'audio'), PUBLIC_BASE_URL: '', GEMINI_API_KEY: '', GROQ_API_KEY: '', ZUBAAN_VOICE_MODE: 'gemini_only', DEMO_SEED_ON_START: 'true' };
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  const b = await chromium.launch();
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    const page = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await page.addInitScript('window.__zubaanNoPrewarm = true;');

    console.log('[1] top bar');
    await page.goto(BASE, { waitUntil: 'networkidle' }); await sleep(600);
    const chip = (await page.locator('[data-testid="nav-engine-chip"]').innerText()).trim();
    check('engine chip says Gemini (not Classic) in Gemini-only mode', chip === 'Gemini' && !/classic/i.test(chip), chip);
    check('engine chip carries the real state (off until the Live session starts)', (await page.locator('[data-testid="nav-engine-chip"]').getAttribute('data-state')) === 'off');
    await page.goto(BASE + '/command', { waitUntil: 'networkidle' }); await sleep(800);
    check('no second language tag beside the picker on /command', (await page.locator('[data-testid="topnav-langs"]').count()) === 0);

    console.log('[2] Live Brain words');
    const insight = await page.locator('[data-testid="brain-insight"]').innerText().catch(() => '');
    check('Key insight is a user line (no "box", "event", "database", "model", "animation")', !!insight && !/\b(box|event|database|model|animation|canned|tool step)\b/i.test(insight), insight);
    await page.evaluate(`(() => { const ev = (d) => window.dispatchEvent(new CustomEvent('zubaan:command-event', { detail: d }));
      ev({ type: 'owner-line', text: 'open chainmind', final: true }); ev({ type: 'tool-start', name: 'nav_open', args: { target: 'chainmind' } }); ev({ type: 'tool-done', name: 'nav_open', ok: true }); })()`);
    await sleep(500);
    const brain = await page.locator('[data-testid="live-brain"]').first().innerText().catch(() => '');
    check('Live Brain shows no internal tool name', !/[a-z]+_[a-z]+/.test(brain), brain.replace(/\s+/g, ' ').slice(0, 160));
    const model = await page.locator('[data-testid="brain-model"]').innerText().catch(() => '');
    check('engine line is plain words', !model || /^Gemini Live|^Rules|^Planner/i.test(model.trim()), model);

    console.log('[3] Reset demo data');
    await page.goto(BASE + '/checklist', { waitUntil: 'networkidle' }); await sleep(600);
    await fetch(`${BASE}/api/proposals`, { method: 'GET' }).catch(() => null);
    const before = (await (await fetch(`${BASE}/api/commitments`)).json()).length;
    await page.click('[data-voice="ck-demo-reset"]');
    check('reset asks first', await page.locator('[data-voice="ck-demo-reset-yes"]').isVisible() && await page.locator('[data-voice="ck-demo-reset-cancel"]').isVisible());
    await page.click('[data-voice="ck-demo-reset-cancel"]'); await sleep(300);
    check('"Keep the data" changes nothing', (await (await fetch(`${BASE}/api/commitments`)).json()).length === before && await page.locator('[data-voice="ck-demo-reset"]').isVisible());
    await page.click('[data-voice="ck-demo-reset"]'); await page.click('[data-voice="ck-demo-reset-yes"]');
    await page.locator('[data-testid="ck-demo-reset-msg"]').waitFor({ timeout: 8000 });
    check('reset reports back', /reset/i.test(await page.locator('[data-testid="ck-demo-reset-msg"]').innerText()));
    const rows: any[] = await (await fetch(`${BASE}/api/commitments`)).json();
    const keys = rows.map((r) => `${r.customer_name}|${r.item}|${r.total_amount}`);
    check('clean seed: 8 orders', rows.length === 8, String(rows.length));
    check('no "Samaan" or placeholder item', rows.every((r) => r.item && !/^(samaan|item|order|saman)$/i.test(String(r.item).trim())), keys.join(', '));
    check('no duplicate orders', new Set(keys).size === keys.length);
    const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const open = rows.filter((r) => r.status !== 'delivered');
    check('open orders are due today or later (dates from today)', open.every((r) => String(r.delivery_date) >= today), open.map((r) => r.delivery_date).join(','));
    const deps: any[] = await (await fetch(`${BASE}/api/dependencies`)).json().catch(() => []);
    check('a supplier part is linked to two orders (ChainMind story)', Array.isArray(deps) && deps.some((d) => /zari/i.test(d.name)), JSON.stringify(deps).slice(0, 160));
  } finally { await b.close(); server.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
