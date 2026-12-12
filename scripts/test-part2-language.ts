import { chromium, type Browser, type Page } from 'playwright';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const LOCAL_BASE_URL = process.env.BASE_URL || 'http://localhost:4000';
const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

async function run() {
  console.log('--- Testing Part 2: Language End-to-End & Zero Hindi Leakage ---');

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });
  const page: Page = await browser.newPage();

  try {
    // Deterministic classic routing for proposal-card checks
    await fetch(`${LOCAL_BASE_URL}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brain_mode: 'classic' }),
    });
    await page.goto(LOCAL_BASE_URL, { waitUntil: 'networkidle' });

    // ----------------------------------------------------
    // TEST 1: KANNADA (kn-IN) - Zero Devanagari Leakage
    // ----------------------------------------------------
    console.log('\n1. Testing Kannada (kn-IN)...');
    await page.selectOption('[data-voice="global-lang"]', 'kn-IN');
    await page.waitForTimeout(300);

    // Trigger unknown command -> "Samjha nahi" in Kannada
    await page.fill('[data-voice="typed-command-input"]', 'xyzgibberish123');
    await page.click('[data-voice="debug-send"]');
    
    // Wait for resolution
    const pillKn = page.locator('div[aria-live="polite"]').filter({ hasText: 'ಅರ್ಥವಾಗಲಿಲ್ಲ' });
    await pillKn.waitFor({ state: 'visible', timeout: 5000 });
    const pillTextKn = await pillKn.innerText();
    console.log('Kannada unknown response:', pillTextKn);
    if (!pillTextKn.includes('ಅರ್ಥವಾಗಲಿಲ್ಲ')) {
      throw new Error(`Expected Kannada text "ಅರ್ಥವಾಗಲಿಲ್ಲ", but got: ${pillTextKn}`);
    }
    if (DEVANAGARI_REGEX.test(pillTextKn)) {
      throw new Error(`Devanagari leakage detected in Kannada mode: ${pillTextKn}`);
    }
    console.log('✓ Kannada "not understood" contains ZERO Devanagari and matches Kannada script!');

    // Trigger order proposal in Kannada
    await page.fill('[data-voice="typed-command-input"]', 'naya order Suresh 4000');
    await page.click('[data-voice="debug-send"]');
    const confirmCardKn = page.locator('.max-w-\\[560px\\] [data-voice="confirm-yes"]').first();
    await confirmCardKn.waitFor({ state: 'visible', timeout: 6000 });

    const yesBtnTextKn = await confirmCardKn.innerText();
    const noBtnTextKn = await page.locator('.max-w-\\[560px\\] [data-voice="confirm-no"]').first().innerText();
    console.log(`Kannada confirm buttons: "${yesBtnTextKn}" / "${noBtnTextKn}"`);
    if (DEVANAGARI_REGEX.test(yesBtnTextKn) || DEVANAGARI_REGEX.test(noBtnTextKn)) {
      throw new Error(`Devanagari leakage in Kannada confirm buttons: ${yesBtnTextKn} / ${noBtnTextKn}`);
    }
    console.log('✓ Kannada proposal confirmation buttons contain ZERO Devanagari!');

    // Cancel proposal
    await page.locator('.max-w-\\[560px\\] [data-voice="confirm-no"]').first().click();
    await page.waitForTimeout(400);

    // ----------------------------------------------------
    // TEST 2: ENGLISH (en-IN) - Zero Devanagari Leakage
    // ----------------------------------------------------
    console.log('\n2. Testing English (en-IN)...');
    await page.selectOption('[data-voice="global-lang"]', 'en-IN');
    await page.waitForTimeout(300);

    // Trigger unknown command
    await page.fill('[data-voice="typed-command-input"]', 'xyzunknownrandomquery');
    await page.click('[data-voice="debug-send"]');
    
    const pillEn = page.locator('div[aria-live="polite"]').filter({ hasText: 'understand' });
    await pillEn.waitFor({ state: 'visible', timeout: 5000 });
    const pillTextEn = await pillEn.innerText();
    console.log('English unknown response:', pillTextEn);
    if (!pillTextEn.toLowerCase().includes('understand')) {
      throw new Error(`Expected English "understand", but got: ${pillTextEn}`);
    }
    if (DEVANAGARI_REGEX.test(pillTextEn)) {
      throw new Error(`Devanagari leakage detected in English mode: ${pillTextEn}`);
    }
    console.log('✓ English "not understood" contains ZERO Devanagari!');

    // Trigger order proposal in English
    await page.fill('[data-voice="typed-command-input"]', 'naya order Peter 2000');
    await page.click('[data-voice="debug-send"]');
    const confirmCardEn = page.locator('.max-w-\\[560px\\] [data-voice="confirm-yes"]').first();
    await confirmCardEn.waitFor({ state: 'visible', timeout: 6000 });

    const yesBtnTextEn = await confirmCardEn.innerText();
    const noBtnTextEn = await page.locator('.max-w-\\[560px\\] [data-voice="confirm-no"]').first().innerText();
    console.log(`English confirm buttons: "${yesBtnTextEn}" / "${noBtnTextEn}"`);
    if (DEVANAGARI_REGEX.test(yesBtnTextEn) || DEVANAGARI_REGEX.test(noBtnTextEn)) {
      throw new Error(`Devanagari leakage in English confirm buttons: ${yesBtnTextEn} / ${noBtnTextEn}`);
    }
    console.log('✓ English proposal confirmation buttons contain ZERO Devanagari!');

    // Cancel proposal
    await page.locator('.max-w-\\[560px\\] [data-voice="confirm-no"]').first().click();
    await page.waitForTimeout(400);

    // ----------------------------------------------------
    // TEST 3: MARATHI (mr-IN) - Authentic Marathi, No Hindi Leakage
    // ----------------------------------------------------
    console.log('\n3. Testing Marathi (mr-IN)...');
    await page.selectOption('[data-voice="global-lang"]', 'mr-IN');
    await page.waitForTimeout(300);

    // Trigger unknown command
    await page.fill('[data-voice="typed-command-input"]', 'xyzmarathiquery');
    await page.click('[data-voice="debug-send"]');
    
    const pillMr = page.locator('div[aria-live="polite"]').filter({ hasText: 'समजले नाही' });
    await pillMr.waitFor({ state: 'visible', timeout: 5000 });
    const pillTextMr = await pillMr.innerText();
    console.log('Marathi unknown response:', pillTextMr);
    if (!pillTextMr.includes('समजले नाही')) {
      throw new Error(`Expected Marathi "समजले नाही", but got: ${pillTextMr}`);
    }
    if (pillTextMr.includes('समझ नहीं आया') || pillTextMr.includes('समझा नहीं')) {
      throw new Error(`Hindi leakage detected in Marathi mode: ${pillTextMr}`);
    }
    console.log('✓ Marathi "समजले नाही" verified with ZERO Hindi leakage!');

    // Trigger order proposal in Marathi
    await page.fill('[data-voice="typed-command-input"]', 'naya order Deshmukh 3500');
    await page.click('[data-voice="debug-send"]');
    const confirmCardMr = page.locator('.max-w-\\[560px\\] [data-voice="confirm-yes"]').first();
    await confirmCardMr.waitFor({ state: 'visible', timeout: 6000 });

    const yesBtnTextMr = await confirmCardMr.innerText();
    const noBtnTextMr = await page.locator('.max-w-\\[560px\\] [data-voice="confirm-no"]').first().innerText();
    console.log(`Marathi confirm buttons: "${yesBtnTextMr}" / "${noBtnTextMr}"`);
    if (yesBtnTextMr.includes('हाँ') || noBtnTextMr.includes('नहीं')) {
      throw new Error(`Hindi buttons found in Marathi mode: ${yesBtnTextMr} / ${noBtnTextMr}`);
    }
    if (!yesBtnTextMr.includes('होय') && !yesBtnTextMr.includes('निश्चित')) {
      throw new Error(`Expected Marathi confirmation button "होय (निश्चित करा)", got: ${yesBtnTextMr}`);
    }
    console.log('✓ Marathi confirmation buttons use genuine Marathi ("होय")!');

    // Cancel proposal
    await page.locator('[data-voice="confirm-no"]').first().click();
    await page.waitForTimeout(400);

    // ----------------------------------------------------
    // TEST 4: Settings Screen Voice Check
    // ----------------------------------------------------
    console.log('\n4. Testing Settings Screen Voice Check Section...');
    await page.click('[data-voice="nav-brain-chip"]');
    await page.waitForSelector('[data-voice="st-test-voice-hi"]', { timeout: 4000 }); // by id: the label is translated by then

    // Verify all 4 language cards are rendered
    const voiceCards = page.locator('[data-voice^="st-test-voice-"]');
    const count = await voiceCards.count();
    console.log(`Found ${count} "Test voice" buttons on Settings screen.`);
    if (count < 4) {
      throw new Error(`Expected at least 4 voice check buttons, found ${count}`);
    }

    // Click Hindi test voice
    await page.click('[data-voice="st-test-voice-hi"]');
    await page.waitForTimeout(500);
    const feedback = await page.locator('text=Testing hi-IN').first().innerText();
    console.log('Voice test feedback:', feedback);
    if (!feedback.includes('hi-IN')) {
      throw new Error('Test voice feedback not displayed');
    }
    console.log('✓ Voice Check section and test buttons verified!');

    console.log('\n=========================================');
    console.log('PART 2 VERIFICATION PASSED SUCCESSFULLY');
    console.log('=========================================');
  } finally {
    await fetch(`${LOCAL_BASE_URL}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brain_mode: 'classic' }),
    }).catch(() => {});
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Part 2 Test Failed:', err);
  process.exit(1);
});
