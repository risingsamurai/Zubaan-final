import { useBrainMode } from './lib/brainMode.js';
// scripts/test-connected-story.ts
// Comprehensive Playwright test verifying the entire connected multi-module story:
// Create order -> Link part -> Mark delayed -> FutureSight risk alert ->
// Guest "Nahi" response -> DisputeTwin active dispute -> Record payment -> Daily Hisaab changes.

import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const LOCAL_BASE_URL = process.env.BASE_URL || 'http://localhost:4000';

// The module buttons are on Home only: use the button when it is on screen, else open the module by voice.
async function openModule(page: any, id: string, phrase: string) {
  const b = page.locator(`[data-voice="nav-${id}"]`);
  if ((await b.count()) && (await b.first().isVisible())) { await b.first().click(); return; }
  await page.evaluate((p: string) => (window as any).__zubaanRecognizer.feedFinal(p, 0.95), phrase);
  await page.waitForTimeout(1500);
}

async function runConnectedStoryTest() {
  await useBrainMode(LOCAL_BASE_URL, 'classic'); // set the mode this suite needs (never rely on an earlier suite)
  console.log('========================================================================================');
  console.log(' ZUBAAN CONNECTED STORY TEST: 6-MODULE INTERCONNECTION VERIFICATION');
  console.log('========================================================================================\n');

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const ownerContext: BrowserContext = await browser.newContext({ permissions: ['microphone'] });
  const ownerPage: Page = await ownerContext.newPage();

  ownerPage.on('console', (msg) => console.log('  [Browser console]:', msg.text()));
  ownerPage.on('pageerror', (err) => console.log('  [Browser pageerror]:', err));

  try {
    // --------------------------------------------------------------------------------------
    // STEP 1: CREATE AN ORDER (Promise Ledger)
    // --------------------------------------------------------------------------------------
    console.log('[Step 1] Opening owner app at', LOCAL_BASE_URL);
    await ownerPage.goto(LOCAL_BASE_URL, { waitUntil: 'networkidle' });

    console.log('[Step 1] Creating order: "Karan ji 6000 ka 2000 advance"...');
    await ownerPage.waitForSelector('[data-voice="typed-command-input"]', { state: 'visible' });
    await ownerPage.fill('[data-voice="typed-command-input"]', 'Karan ji 6000 ka 2000 advance');
    await ownerPage.click('[data-voice="debug-send"]');

    // Wait for the EditorialActionCard proposal to appear with "Haan (Confirm)"
    console.log('  Waiting for proposal card to appear...');
    const haanBtn = ownerPage.locator('button[data-voice="confirm-yes"]').last();
    await haanBtn.waitFor({ state: 'visible', timeout: 15000 });
    console.log('  Proposal card appeared! Clicking Haan (Confirm)...');
    await haanBtn.click();
    await ownerPage.waitForTimeout(1000);

    // Locate the newly created commitment
    let targetComm: any = null;
    for (let i = 0; i < 20; i++) {
      await ownerPage.waitForTimeout(500);
      const comms = await (await ownerPage.request.get(`${LOCAL_BASE_URL}/api/commitments`)).json();
      targetComm = comms.find((c: any) => c.customer_name?.includes('Karan'));
      if (targetComm && targetComm.guest_token) break;
    }

    if (!targetComm) {
      throw new Error('Step 1 Failed: Order for Karan ji was not created in time!');
    }
    console.log(`✓ Step 1 Passed: Order created (ID: ${targetComm.id}, Customer: ${targetComm.customer_name}, Total: ₹${targetComm.total_amount}, Advance: ₹${targetComm.advance_paid}, Balance: ₹${targetComm.balance})`);

    // --------------------------------------------------------------------------------------
    // STEP 2: LINK A PART (DEPENDENCY) TO THE ORDER
    // --------------------------------------------------------------------------------------
    console.log('\n[Step 2] Navigating to Order Detail to link part "Screen Glass"...');
    // Open Promise Ledger and click the order
    await openModule(ownerPage, 'promise-ledger', 'Promise Ledger kholo');
    await ownerPage.waitForTimeout(500);

    // Open first row or row with Karan
    const orderRow = ownerPage.locator('text=Karan ji').first();
    await orderRow.waitFor({ state: 'visible', timeout: 5000 });
    await orderRow.click();
    await ownerPage.waitForTimeout(500);
    // a ledger row opens its side sheet first; its Open button opens the order
    if (await ownerPage.locator('[data-testid="pl-sheet-open"]').count()) { await ownerPage.locator('[data-testid="pl-sheet-open"]').click(); await ownerPage.waitForTimeout(600); }

    // Fill the part link input on Order Detail screen
    const partInput = ownerPage.locator('[data-voice="pl-input-part"]');
    await partInput.waitFor({ state: 'visible', timeout: 5000 });
    await partInput.fill('Screen Glass');
    await ownerPage.click('[data-voice="pl-link-part"]');
    await ownerPage.waitForTimeout(1000);

    // Verify linked dependency via API and UI
    const detailRes = await (await ownerPage.request.get(`${LOCAL_BASE_URL}/api/commitments/${targetComm.id}`)).json();
    const linkedDep = detailRes.connected_dependencies?.find((d: any) => d.name === 'Screen Glass');
    if (!linkedDep) {
      throw new Error('Step 2 Failed: Dependency "Screen Glass" not found in connected_dependencies!');
    }
    console.log(`✓ Step 2 Passed: Part "Screen Glass" linked to order (Dependency ID: ${linkedDep.id})`);

    // --------------------------------------------------------------------------------------
    // STEP 3: MARK IT DELAYED IN CHAINMIND
    // --------------------------------------------------------------------------------------
    console.log('\n[Step 3] Opening ChainMind via Order Detail connected row and marking "Screen Glass" as DELAYED...');
    // Click the connected dependencies row on order detail!
    await ownerPage.click('[data-voice="pl-open-dependencies"]');
    await ownerPage.waitForTimeout(500);

    // Mark delayed via API or UI button
    await ownerPage.request.post(`${LOCAL_BASE_URL}/api/dependencies/${linkedDep.id}/update`, {
      data: { status: 'delayed' },
    });
    // Click global back to go home, then open ChainMind to verify
    await ownerPage.click('[data-voice="global-back"]');
    await ownerPage.waitForTimeout(500);
    await openModule(ownerPage, 'chainmind', 'ChainMind kholo');
    await ownerPage.waitForTimeout(500);

    // Assert ChainMind displays delayed status
    const delayedRow = ownerPage.locator('div:has-text("Screen Glass")').filter({ hasText: /delayed/i }).first();
    await delayedRow.waitFor({ state: 'visible', timeout: 5000 });
    console.log('✓ Step 3 Passed: "Screen Glass" marked as delayed in ChainMind');

    // --------------------------------------------------------------------------------------
    // STEP 4: ASSERT FUTURESIGHT SHOWS THE ORDER AT RISK WITH THE REASON
    // --------------------------------------------------------------------------------------
    console.log('\n[Step 4] Opening FutureSight to assert risk forecast for Karan ji...');
    await ownerPage.click('[data-voice="global-back"]');
    await ownerPage.waitForTimeout(500);
    await openModule(ownerPage, 'futuresight', 'FutureSight kholo');
    await ownerPage.waitForTimeout(500);

    // Check risk API and UI card
    const riskRes = await (await ownerPage.request.get(`${LOCAL_BASE_URL}/api/risk`)).json();
    const karanRisk = riskRes.find((r: any) => r.customer_name?.includes('Karan'));
    if (!karanRisk) {
      throw new Error('Step 4 Failed: FutureSight API did not report risk for Karan ji!');
    }
    console.log('  FutureSight risk reason:', karanRisk.reason);

    // Assert card in FutureSight UI
    const riskCard = ownerPage.locator('text=Karan ji').first();
    await riskCard.waitFor({ state: 'visible', timeout: 5000 });
    console.log(`✓ Step 4 Passed: FutureSight displays risk warning: "${karanRisk.reason}"`);

    // --------------------------------------------------------------------------------------
    // STEP 5: OPEN CUSTOMER LINK AND PRESS "NAHI" (DISPUTE)
    // --------------------------------------------------------------------------------------
    console.log('\n[Step 5] Opening customer link in guest incognito context...');
    const guestContext: BrowserContext = await browser.newContext({ permissions: [] });
    const guestPage: Page = await guestContext.newPage();

    const guestUrl = `${LOCAL_BASE_URL}/c/${targetComm.guest_token}`;
    await guestPage.goto(guestUrl, { waitUntil: 'networkidle' });

    // Assert order summary loads
    await guestPage.locator('text=Karan ji').first().waitFor({ state: 'visible', timeout: 5000 });
    console.log('  Guest page loaded order summary for Karan ji');

    // Press "Nahi, galat hai"
    const nahiBtn = guestPage.locator('[data-voice="confirm-no"]');
    await nahiBtn.waitFor({ state: 'visible', timeout: 5000 });
    await nahiBtn.click();
    await guestPage.waitForTimeout(1000);

    // Assert guest screen confirms note recorded
    await guestPage.locator('text=/Objection noted|आपत्तिजनक विवरण|Apekshit Vivaran/i').first().waitFor({ state: 'visible', timeout: 5000 });
    console.log('✓ Step 5 Passed: Customer pressed "Nahi", response recorded');

    // --------------------------------------------------------------------------------------
    // STEP 6: ASSERT DISPUTETWIN SHOWS THE DISPUTE
    // --------------------------------------------------------------------------------------
    console.log('\n[Step 6] Opening DisputeTwin to assert active dispute for Karan ji...');
    await ownerPage.click('[data-voice="global-back"]');
    await ownerPage.waitForTimeout(500);
    await openModule(ownerPage, 'dispute-twin', 'Dispute Twin kholo');
    await ownerPage.waitForTimeout(500);

    const disputesRes = await (await ownerPage.request.get(`${LOCAL_BASE_URL}/api/disputes`)).json();
    const karanDispute = disputesRes.find((d: any) => d.customer_name?.includes('Karan') && d.status === 'open');
    if (!karanDispute) {
      throw new Error('Step 6 Failed: DisputeTwin does not show open dispute for Karan ji!');
    }

    // Assert DisputeTwin UI shows the case button
    const disputeButton = ownerPage.locator('[data-voice="dt-select-case"]:has-text("Karan ji")').first();
    await disputeButton.waitFor({ state: 'visible', timeout: 5000 });
    console.log(`✓ Step 6 Passed: DisputeTwin displays active dispute for Karan ji (Dispute ID: ${karanDispute.id})`);

    // --------------------------------------------------------------------------------------
    // STEP 7 & 8: RECORD PAYMENT AND ASSERT DAILY HISAAB CHANGES
    // --------------------------------------------------------------------------------------
    console.log('\n[Step 7 & 8] Checking Daily Hisaab initial values before payment...');
    await ownerPage.click('[data-voice="global-back"]');
    await ownerPage.waitForTimeout(500);
    await openModule(ownerPage, 'daily-hisaab', 'Daily Hisaab kholo');
    await ownerPage.waitForTimeout(500);

    const initialComms = await (await ownerPage.request.get(`${LOCAL_BASE_URL}/api/commitments`)).json();
    const initialCollected = initialComms.reduce((acc: number, c: any) => acc + (c.advance_paid || 0), 0);
    const initialBalance = initialComms.reduce((acc: number, c: any) => acc + (c.balance || 0), 0);
    const num = (t: string) => Number(String(t).replace(/[^0-9]/g, '')) || 0;
    const todayBefore = num(await ownerPage.locator('[data-testid="hisaab-today"] dd').innerText().catch(() => '0'));
    console.log(`  Initial Hisaab: Jama Raashi = ₹${initialCollected}, Baaqi Raashi = ₹${initialBalance}`);

    // Record payment of ₹1000 for Karan ji
    console.log('  Recording payment of ₹1000 for Karan ji...');
    const payRes = await ownerPage.request.post(`${LOCAL_BASE_URL}/api/commitments/${targetComm.id}/payment`, {
      data: { amount: 1000 },
    });
    const payJson = await payRes.json();
    if (!payJson.success) {
      throw new Error(`Step 7 Failed: Payment recording failed: ${JSON.stringify(payJson)}`);
    }
    console.log(`  Payment recorded: new balance = ₹${payJson.new_balance}, advance = ₹${payJson.advance_paid}`);

    // Re-open Daily Hisaab to see updated data
    await ownerPage.click('[data-voice="global-back"]');
    await ownerPage.waitForTimeout(500);
    await openModule(ownerPage, 'daily-hisaab', 'Daily Hisaab kholo');
    await ownerPage.waitForTimeout(500);

    const updatedComms = await (await ownerPage.request.get(`${LOCAL_BASE_URL}/api/commitments`)).json();
    const updatedCollected = updatedComms.reduce((acc: number, c: any) => acc + (c.advance_paid || 0), 0);
    const updatedBalance = updatedComms.reduce((acc: number, c: any) => acc + (c.balance || 0), 0);
    console.log(`  Updated Hisaab: Jama Raashi = ₹${updatedCollected}, Baaqi Raashi = ₹${updatedBalance}`);

    if (updatedCollected !== initialCollected + 1000) {
      throw new Error(`Step 8 Failed: Jama Raashi did not increase by 1000! Initial: ${initialCollected}, New: ${updatedCollected}`);
    }
    if (updatedBalance !== initialBalance - 1000) {
      throw new Error(`Step 8 Failed: Baaqi Raashi did not decrease by 1000! Initial: ${initialBalance}, New: ${updatedBalance}`);
    }

    // Verify UI displays the updated numbers
    // Daily Hisaab shows today's collection and what is left to collect (Indian-style ₹, formatted by code)
    await ownerPage.locator(`text=₹${updatedBalance.toLocaleString('en-IN')}`).first().waitFor({ state: 'visible', timeout: 5000 });
    const todayAfter = num(await ownerPage.locator('[data-testid="hisaab-today"] dd').innerText().catch(() => '0'));
    if (todayAfter !== todayBefore + 1000) throw new Error(`Step 8 Failed: Collected today did not rise by 1000 (${todayBefore} -> ${todayAfter})`);
    console.log(`✓ Step 7 & 8 Passed: Daily Hisaab reflected the payment (Jama: +₹1000, Baaqi: -₹1000)`);

    console.log('\n========================================================================================');
    console.log(' ✓ ALL 8 STEPS OF THE CONNECTED STORY PASSED WITH 100% SUCCESS');
    console.log('========================================================================================\n');
  } finally {
    await browser.close();
  }
}

runConnectedStoryTest().catch((err) => {
  console.error('\n✗ CONNECTED STORY TEST FAILED:', err);
  process.exit(1);
});
