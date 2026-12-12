// scripts/reproduce-problems.ts
// Reproduces the 3 problems identified in the spec:
// 1. Spoken & confirmed orders not appearing in records list
// 2. Replies still in Hindi ("Samjha nahi") when language is set to Kannada / Marathi / English
// 3. Question queries ("is ticket mein kya kya hua", "kuch dispute hai?") not answered from real data

import { chromium, type Browser, type Page } from 'playwright';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const LOCAL_BASE_URL = 'http://localhost:4000';

async function reproduceProblems() {
  console.log('========================================================================================');
  console.log(' REPRODUCING 3 CORE PROBLEMS (Playwright Test)');
  console.log('========================================================================================\n');

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const page: Page = await browser.newPage();
  const errors: string[] = [];

  try {
    await page.goto(LOCAL_BASE_URL, { waitUntil: 'networkidle' });

    // --------------------------------------------------------------------------------------
    // TEST 1: Check if confirmed order appears in Promise Ledger list without manual navigation
    // --------------------------------------------------------------------------------------
    console.log('[Problem 1] Creating order from home screen: "Manish ji 7000 ka 2500 advance"...');
    await page.fill('[data-voice="typed-command-input"]', 'Manish ji 7000 ka 2500 advance');
    await page.click('[data-voice="debug-send"]');

    const haanBtn = page.locator('button:has-text("Haan (Confirm)")');
    await haanBtn.waitFor({ state: 'visible', timeout: 15000 });
    await haanBtn.click();
    await page.waitForTimeout(1000);

    // After haan, does the screen show the Promise Ledger records list with Manish ji?
    const manishRow = page.locator('td:has-text("Manish ji")');
    const isVisible = await manishRow.isVisible().catch(() => false);
    if (!isVisible) {
      errors.push('PROBLEM 1 CONFIRMED: After confirming order, Promise Ledger list is not displayed and order does not appear on screen!');
      console.log('  -> PROBLEM 1 CONFIRMED: Order list does not display the new order upon confirmation.');
    } else {
      console.log('  -> Order appeared in list.');
    }

    // --------------------------------------------------------------------------------------
    // TEST 2: Language test: switch language to English, check if "Samjha nahi" or Hindi appears
    // --------------------------------------------------------------------------------------
    console.log('\n[Problem 2] Switching language to English (en-IN) and sending unknown text...');
    await page.selectOption('[data-voice="global-lang"]', 'en-IN');
    await page.waitForTimeout(500);

    await page.fill('[data-voice="typed-command-input"]', 'xyz random unknown utterance');
    await page.click('[data-voice="debug-send"]');
    await page.waitForTimeout(1500);

    // Check if Hindi text "Samjha nahi" appears on screen
    const hindiText = await page.locator('text=/Samjha nahi/i').count();
    const pillText = await page.locator('.font-mono, [data-voice="voice-caption"]').allInnerTexts();
    console.log('  Pill / overlay texts:', pillText.join(' | '));

    if (hindiText > 0 || pillText.some(t => t.includes('Samjha nahi') || /[\u0900-\u097F]/.test(t))) {
      errors.push('PROBLEM 2 CONFIRMED: English selected, but hardcoded Hindi "Samjha nahi" or Devanagari text appeared in replies/UI!');
      console.log('  -> PROBLEM 2 CONFIRMED: Non-Hindi language receives Hindi "Samjha nahi" replies.');
    } else {
      console.log('  -> English language reply was correct.');
    }

    // --------------------------------------------------------------------------------------
    // TEST 3: Ask question about business data: "kuch dispute hai?" or "is ticket mein kya kya hua"
    // --------------------------------------------------------------------------------------
    console.log('\n[Problem 3] Asking real data query: "kuch dispute hai?"...');
    await page.fill('[data-voice="typed-command-input"]', 'kuch dispute hai?');
    await page.click('[data-voice="debug-send"]');
    await page.waitForTimeout(3000);

    // Query API brain/plan to see what plan is generated for data questions
    const planRes = await fetch(`${LOCAL_BASE_URL}/api/brain/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'kuch dispute hai?', mode: 'ai' }),
    });
    const planJson = await planRes.json();
    console.log('  Plan generated for "kuch dispute hai?":', JSON.stringify(planJson.plan));

    const tools = planJson.plan?.steps?.map((s: any) => s.tool) || [];
    if (!tools.includes('get_dispute') && !tools.includes('read_disputes')) {
      errors.push(`PROBLEM 3 CONFIRMED: AI brain does not have read tools like get_dispute to answer questions from real data (tools called: ${tools.join(', ') || 'none'})`);
      console.log('  -> PROBLEM 3 CONFIRMED: AI does not execute read tools to query real business disputes/history.');
    }

    console.log('\n========================================================================================');
    console.log(' REPRODUCTION SUMMARY:');
    for (const err of errors) {
      console.log(` ✗ ${err}`);
    }
    console.log('========================================================================================\n');

    if (errors.length > 0) {
      console.log(`✓ All ${errors.length} target problems reproduced successfully as failing tests.`);
    }
  } finally {
    await browser.close();
  }
}

reproduceProblems().catch(console.error);
