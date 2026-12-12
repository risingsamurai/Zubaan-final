// scripts/test-readbacks.ts — npm run test:readbacks. Read-backs in the browser, by voice, no keys (Classic):
// Visual Promise and Service DNA say exactly what will be saved; Hindi read-backs are one script (Roman, like the
// Hindi UI); English read-backs are fully English. Nothing is saved before "haan". Temp data folder, port 4380.
import { chromium, type Page } from 'playwright';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4380;
const BASE = `http://localhost:${PORT}`;
let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const api = async (p: string, init?: RequestInit) => (await fetch(BASE + p, init)).json();
const postJson = (p: string, body: unknown) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
async function say(page: Page, text: string, waitMs = 2200) {
  await page.evaluate((t) => (window as any).__zubaanRecognizer?.feedFinal(t, 0.95), text);
  await page.waitForTimeout(waitMs);
}
const DEVA = /[ऀ-ॿ]/;

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-rb-'));
  const env: NodeJS.ProcessEnv = { ...process.env, ZUBAAN_VOICE_MODE: 'hybrid', PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, AUDIO_DIR: path.join(dataDir, 'audio'), PUBLIC_BASE_URL: '' };
  delete env.GEMINI_API_KEY; delete env.GROQ_API_KEY;
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    const d = await postJson('/api/drafts', { customer_name: 'Ravi', total_amount: 1500, advance_paid: 500 });
    await postJson(`/api/drafts/${d.draft_id}/confirm`, {});

    const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
    const page = await (await browser.newContext({ permissions: ['microphone'] })).newPage();
    page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
    await page.addInitScript(() => { (window as any).__zubaanSpokenLog = []; (window as any).__zubaanUtteredLog = []; });
    await page.goto(BASE);
    await page.evaluate(() => localStorage.setItem('zubaan.lang', 'hi-IN'));
    await page.reload();
    await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
    const last = async () => (await page.evaluate(() => ((window as any).__zubaanSpokenLog || []).slice(-1)[0] || '')) as string;
    // the read-back is the newest spoken question; a late "saved" line from the previous "haan" can land after it
    const readback = async () => {
      for (let i = 0; i < 30; i++) {
        const q = (await page.evaluate(() => [...((window as any).__zubaanSpokenLog || [])].reverse().find((x: string) => /\?\s*$/.test(x)) || '')) as string;
        if (q) return q;
        await page.waitForTimeout(200);
      }
      return last();
    };

    console.log('\n[1] Visual Promise: the read-back names the customer and the measurements');
    const specsBefore = (await api('/api/specs')).length;
    await page.waitForTimeout(1500); // let the first screen settle
    await say(page, 'Ravi ka chest 38 kamar 32 measurement', 3000);
    const rb1 = await readback();
    check('read-back: "Ravi ji ke liye: chest 38, kamar 32 save karoon?"', rb1 === 'Ravi ji ke liye: chest 38, kamar 32 save karoon?', rb1);
    check('nothing saved before "haan"', (await api('/api/specs')).length === specsBefore);
    await say(page, 'haan');
    check('saved after "haan"', (await api('/api/specs')).length === specsBefore + 1);

    console.log('\n[2] Service DNA: the read-back names the customer, the work and the amount');
    const svcBefore = (await api('/api/service-entries')).length;
    await say(page, 'Ravi ki bike service record jodo oil change 450');
    const rb2 = await readback();
    check('read-back names Ravi, the work and the amount, as saved', rb2 === 'Ravi ji ki service: oil change, 450 rupaye. Save karoon?', rb2);
    check('no generic "Sahi hai?" / "Kripya pushti karein"', !/Kripya pushti karein/.test(rb2));
    await say(page, 'haan');
    check('saved after "haan"', (await api('/api/service-entries')).length === svcBefore + 1);

    console.log('\n[3] Order read-back in Hindi: one script (Roman), Indian-style money');
    await say(page, 'Sharma ji 2000 ka, 500 advance');
    const rb3 = await readback();
    check('order read-back has no Devanagari', !DEVA.test(rb3) && /Total 2,000 rupaye\. Advance 500 rupaye\. Baaki 1,500 rupaye/.test(rb3), rb3);
    const uttered = (await page.evaluate(() => ((window as any).__zubaanUtteredLog || []).slice(-1)[0] || '')) as string;
    check('the voice gets the same text: digits kept, no "रुपये" inserted', uttered === rb3, uttered);
    await say(page, 'nahi', 1500);

    console.log('\n[4] English read-backs are fully English');
    await page.evaluate(() => localStorage.setItem('zubaan.lang', 'en-IN'));
    await page.reload();
    await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
    await say(page, 'Sharma ji 2000 ka, 500 advance');
    const rb4 = await readback();
    check('English order read-back', !DEVA.test(rb4) && /Total 2,000 rupees\. Advance 500 rupees\. Balance 1,500 rupees/.test(rb4), rb4);
    await say(page, 'no', 1500);
    await browser.close();
  } finally {
    server.kill();
    await sleep(500);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* temp */ }
  }
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll read-back checks passed (Classic, no keys)');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
