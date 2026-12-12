// scripts/test-galla.ts — Galla Milan in the browser (no keys at all: the feature is offline and uses no AI).
// Orders and payments are made through the existing draft/confirm path; the owner counts by voice (test hook).
import { chromium, type Page } from 'playwright';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4330;
const BASE = `http://localhost:${PORT}`;
let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function say(page: Page, text: string, waitMs = 1200) {
  await page.evaluate((t) => (window as any).__zubaanRecognizer?.feedFinal(t, 0.95), text);
  await page.waitForTimeout(waitMs);
}
const api = async (p: string, init?: RequestInit) => (await fetch(BASE + p, init)).json();
const postJson = (p: string, body: unknown) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-galla-'));
  const env: NodeJS.ProcessEnv = { ...process.env, ZUBAAN_VOICE_MODE: 'hybrid', PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, PUBLIC_BASE_URL: '' };
  delete env.GEMINI_API_KEY; delete env.GROQ_API_KEY;
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    for (const [name, total, adv] of [['Ravi Kumar', 1500, 500], ['Meena', 900, 700]] as const) {
      const d = await postJson('/api/drafts', { customer_name: name, total_amount: total, advance_paid: adv });
      await postJson(`/api/drafts/${d.draft_id}/confirm`, {});
    }
    const hisaab = await api('/api/hisaab');
    const today = await api('/api/galla/today');
    check('Galla receipts == Daily Hisaab today', today.breakdown.receipts_all === hisaab.today && hisaab.today === 1200, `${today.breakdown.receipts_all} / ${hisaab.today}`);
    const meenaId = (await api('/api/commitments')).find((c: any) => c.customer_name === 'Meena').id;
    const eventsBefore = await api(`/api/commitments/${meenaId}/events`);

    const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
    const ctx = await browser.newContext({ permissions: ['microphone'] });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
    await page.addInitScript(() => { (window as any).__zubaanSpokenLog = []; });
    await page.goto(BASE);
    await page.evaluate(() => localStorage.setItem('zubaan.lang', 'hi-IN'));
    await page.reload();
    await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
    const spokenLast = async () => (await page.evaluate(() => (window as any).__zubaanSpokenLog || [])).slice(-3).join(' | ');
    const total = () => page.locator('[data-testid="galla-total"]').innerText();

    console.log('\n[1] "galla gino" from Home opens the count; expected stays hidden');
    await say(page, 'galla gino', 2000);
    check('Galla screen counting', (await page.locator('[data-testid="galla"]').getAttribute('data-stage')) === 'counting');
    check('expected hidden while counting', (await page.locator('[data-testid="galla-expected-value"]').count()) === 0);

    console.log('\n[2] Counting by voice (code adds, refuses bad notes)');
    await say(page, '500 ke 2');
    check('"500 ke 2" -> ₹1,000', (await total()) === '₹1,000');
    await say(page, 'sau ke teen');
    check('"sau ke teen" -> ₹1,300', (await total()) === '₹1,300');
    await say(page, '500 ke 3.5');
    check('"500 ke 3.5" refused, total unchanged', (await total()) === '₹1,300' && /Note poore hote hain/.test(await spokenLast()));
    await say(page, '300 ke 2');
    check('"300 ke 2" refused', (await total()) === '₹1,300' && /300 ka note nahi hota/.test(await spokenLast()));
    await say(page, 'nahi, 500 ke 1');
    check('"nahi, 500 ke 1" sets -> ₹800', (await total()) === '₹800');
    await say(page, 'phir se 100');
    check('"phir se 100" clears the 100s -> ₹500', (await total()) === '₹500');
    check('running total spoken', /Kul ₹500/.test(await spokenLast()), await spokenLast());

    console.log('\n[3] "ho gaya": compare, explain (deterministic, no AI)');
    await say(page, 'ho gaya', 2000);
    check('gap shown -₹700', (await page.locator('[data-testid="galla-gap"]').innerText()).includes('-₹700'));
    const first = page.locator('[data-testid="galla-explanation"]').first();
    check('first reason: Meena’s ₹700 may have come by UPI', (await first.getAttribute('data-code')) === 'MODE_MISMATCH' && (await first.innerText()).includes('Meena'));
    check('spoken: short line + at most 2 reasons', /₹700 kam hain/.test(await spokenLast()) && /1\. Meena ka ₹700/.test(await spokenLast()) && !/3\./.test(await spokenLast()));
    check('shown: at most 5 reasons', (await page.locator('[data-testid="galla-explanation"]').count()) <= 5);

    console.log('\n[4] Fix by voice -> read-back -> "haan" -> new correction event, original unchanged');
    await say(page, 'pehla theek karo', 1500);
    check('read-back asks for haan', /Theek karoon\? Haan boliye/.test(await spokenLast()));
    check('nothing written before haan', (await api(`/api/commitments/${meenaId}/events`)).length === eventsBefore.length);
    await say(page, 'haan', 2500);
    const eventsAfter = await api(`/api/commitments/${meenaId}/events`);
    check('one new correction event', eventsAfter.length === eventsBefore.length + 1 && eventsAfter.some((e: any) => e.type === 'correction'));
    const orig = eventsBefore.find((e: any) => e.type === 'created');
    const origAfter = eventsAfter.find((e: any) => e.id === orig.id);
    check('original event unchanged', JSON.stringify(orig) === JSON.stringify(origAfter));
    const v = await api(`/api/commitments/${meenaId}/verify`);
    check('chain still verifies', v.valid === true || v.chain_valid === true || v.ok === true, JSON.stringify(v).slice(0, 80));
    check('count now matches and the day is closed', (await page.locator('[data-testid="galla"]').getAttribute('data-stage')) === 'closed' && /Galla mil gaya/.test(await spokenLast()));
    check('Daily Hisaab unchanged', (await api('/api/hisaab')).today === 1200);

    console.log('\n[5] Expense needs "haan"; "nahi" writes nothing');
    await say(page, 'chai 50 kharcha', 1500);
    check('expense read-back', /chai ₹50 ka kharcha likhoon\? Haan boliye/.test(await spokenLast()), await spokenLast());
    await say(page, 'nahi', 1500);
    check('no expense written', (await api('/api/galla/today')).entries.length === 0);

    console.log('\n[6] Daily Hisaab shows the Galla row');
    await page.click('[data-voice="nav-daily-hisaab"]').catch(async () => { await say(page, 'daily hisaab kholo', 2000); });
    await page.waitForSelector('[data-testid="hisaab-galla"]', { timeout: 5000 }).catch(() => {});
    check('Galla row: matched', (await page.locator('[data-testid="hisaab-galla"]').getAttribute('data-status')) === 'matched');
    check('Galla row text', /Galla: gina ₹500, hona tha ₹500, farak ₹0/.test(await page.locator('[data-testid="hisaab-galla"]').innerText()));

    await browser.close();
  } finally {
    server.kill();
    await sleep(500);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* temp */ }
  }
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll Galla Milan checks passed (offline, no AI)');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
