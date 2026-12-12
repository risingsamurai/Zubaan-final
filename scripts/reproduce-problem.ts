import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const LOCAL_BASE_URL = 'http://localhost:4000';

async function reproduce() {
  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const context: BrowserContext = await browser.newContext({
    permissions: ['microphone'],
  });
  const page: Page = await context.newPage();

  const consoleLogs: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on('console', msg => consoleLogs.push(`[${msg.type()}] ${msg.text()}`));
  page.on('pageerror', err => pageErrors.push(err.toString()));
  page.on('requestfailed', req => failedRequests.push(`${req.method()} ${req.url()}: ${req.failure()?.errorText}`));

  console.log('Navigating to', LOCAL_BASE_URL);
  await page.goto(LOCAL_BASE_URL, { waitUntil: 'networkidle' });

  // 1. Open Promise Ledger
  console.log('Navigating to Promise Ledger...');
  // Click Promise Ledger from IntelligenceLayer or nav
  const plModule = page.locator('text=Promise Ledger').first();
  await plModule.click();
  await page.waitForTimeout(500);

  const initialRows = await page.$$eval('table tbody tr', trs => trs.map(tr => tr.innerText));
  console.log(`Initial rows in ledger: ${initialRows.length}`);

  // 2. Feed voice command: "Amit ji, teen hazaar ka, ek hazaar advance"
  console.log('Feeding voice command: "Amit ji, teen hazaar ka, ek hazaar advance"...');
  await page.evaluate(() => {
    (window as any).__zubaanRecognizer?.feedFinal('Amit ji, teen hazaar ka, ek hazaar advance', 0.95);
  });

  // Wait for proposal card
  console.log('Waiting for proposal card...');
  const haanBtn = page.locator('button:has-text("Haan (Confirm)")').last();
  await haanBtn.waitFor({ state: 'visible', timeout: 5000 });
  console.log('Proposal card visible! Clicking Haan...');

  // 3. Confirm with "Haan"
  await haanBtn.click();

  // Wait 1.5 seconds to observe immediate post-creation state
  await page.waitForTimeout(1500);

  // Check state after confirm
  console.log('=== POST-CONFIRM STATE ===');
  console.log('Page Errors:', pageErrors);
  console.log('Failed Requests:', failedRequests);
  console.log('Recent Console Logs:', consoleLogs.slice(-15));

  const bodyHtml = await page.innerHTML('body');
  const rootText = await page.innerText('#root');
  console.log('Root text length:', rootText.length);
  console.log('Root text snippet:', rootText.slice(0, 300).replace(/\n+/g, ' '));

  // Check if Amit appears in the table
  const afterRows = await page.$$eval('table tbody tr', trs => trs.map(tr => tr.innerText));
  console.log(`Rows in ledger after 1.5s: ${afterRows.length}`);
  const amitRow = afterRows.find(r => r.includes('Amit'));
  console.log('Is Amit in ledger rows?', Boolean(amitRow));
  if (amitRow) {
    console.log('Amit row content:', amitRow);
  }

  // Check customer link
  const linkReady = await page.locator('text=Customer Link Ready').isVisible().catch(() => false);
  console.log('Is "Customer Link Ready" visible?', linkReady);

  // Try clicking a record row
  const firstRowBtn = page.locator('[data-voice="pl-open-row"]').first();
  if (await firstRowBtn.isVisible()) {
    console.log('Clicking first row "History & Verify"...');
    await firstRowBtn.click();
    await page.waitForTimeout(500);
    const detailVisible = await page.locator('text=History & Tamper-Evident Hash Chain').isVisible().catch(() => false);
    console.log('Is detail visible after clicking row?', detailVisible);
  } else {
    console.log('No [data-voice="pl-open-row"] found!');
  }

  await browser.close();
}

reproduce().catch(err => {
  console.error('Reproduction failed with error:', err);
  process.exit(1);
});
