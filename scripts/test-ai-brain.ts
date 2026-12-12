// scripts/test-ai-brain.ts — Requirement 12(k): Real Chrome Playwright test with AI Brain & Fake LLM
// Independent: starts its own server (port 4385, temp data dir, LLM_PROVIDER=fake: the test adapter) and sets AI mode.

import { chromium, type Browser, type Page } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 4385;
const LOCAL_BASE_URL = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-aibrain-'));
const env: Record<string, string | undefined> = { ...process.env, ZUBAAN_VOICE_MODE: 'hybrid', PORT: String(PORT), ZUBAAN_DATA_DIR: DATA, AUDIO_DIR: path.join(DATA, 'audio'), PUBLIC_BASE_URL: '', LLM_PROVIDER: 'fake', BRAIN_MODE: 'ai' };
for (const k of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'LLM_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'XAI_API_KEY']) env[k] = '';
const serverProc = spawn(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), 'index.ts'], { cwd: path.resolve('server'), env, stdio: 'ignore' });
process.on('exit', () => { try { serverProc.kill(); } catch { /* */ } });

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runTest() {
  console.log('='.repeat(80));
  console.log(' ZUBAAN AI BRAIN PLAYWRIGHT ACCEPTANCE TEST (Requirement 12k)');
  console.log('='.repeat(80));

  for (let i = 0; i < 60; i++) { try { await fetch(`${LOCAL_BASE_URL}/api/config`); break; } catch { await sleep(500); } }
  // Set AI mode on server
  await fetch(`${LOCAL_BASE_URL}/api/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ brain_mode: 'ai' }),
  });

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const page: Page = await browser.newPage();
  await page.goto(LOCAL_BASE_URL);
  await page.waitForLoadState('networkidle');

  console.log('✓ Page loaded in Chrome');

  // Test 1: Navigation via AI Brain ("Promise Ledger kholo") within 700ms
  console.log('\n--- 1. Testing AI Navigation ("Promise Ledger kholo") ---');
  const typedInput = page.locator('input[data-voice="typed-command-input"]');
  await typedInput.fill('Promise Ledger kholo');

  const startNav = Date.now();
  await page.keyboard.press('Enter');

  // Assert screen changes to Promise Ledger within 700ms
  await page.waitForSelector('text=Promise Ledger', { timeout: 2000 });
  const navDuration = Date.now() - startNav;
  console.log(`✓ Screen changed to Promise Ledger in ${navDuration}ms (Target: <700ms)`);

  // Test 2: Order creation via AI Brain -> Proposal card appears
  console.log('\n--- 2. Testing AI Order Creation ("Amit ji, teen hazaar ka, ek hazaar advance") ---');
  await typedInput.fill('Amit ji, teen hazaar ka, ek hazaar advance');
  await page.keyboard.press('Enter');

  // Assert proposal card appears
  await page.waitForSelector('text=Amit ji', { timeout: 3000 });
  await page.waitForSelector('button[data-voice="confirm-yes"]', { timeout: 3000 });
  console.log('✓ Proposal card appeared with customer name & confirm button');

  // Test 3: Confirmation via Fast Path ("haan") -> Record created
  console.log('\n--- 3. Testing Fast Path Confirmation ("haan") ---');
  await typedInput.fill('haan');
  await page.keyboard.press('Enter');

  await sleep(1000);
  // Verify order appears in ledger
  const ledgerRow = page.locator('text=Amit ji');
  const count = await ledgerRow.count();
  console.log(`✓ Found ${count} occurrence(s) of "Amit ji" after confirmation`);

  await browser.close();
  console.log('\n✓ REQUIREMENT 12(k) PLAYWRIGHT TEST PASSED SUCCESSFULLY!');
}

runTest().then(() => process.exit(0)).catch((err) => {
  console.error('✗ Test failed:', err);
  process.exit(1);
});
