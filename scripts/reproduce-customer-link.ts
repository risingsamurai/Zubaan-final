import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const LOCAL_BASE_URL = 'http://localhost:4000';

async function runTest() {
  console.log('========================================================================================');
  console.log(' REPRODUCING CUSTOMER LINK & GUEST RESPONSE ISSUES (Playwright Chrome)');
  console.log('========================================================================================\n');

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  // Owner Context
  const ownerContext = await browser.newContext({ permissions: ['microphone'] });
  const ownerPage = await ownerContext.newPage();

  console.log('[Owner] Opening app at', LOCAL_BASE_URL);
  await ownerPage.goto(LOCAL_BASE_URL, { waitUntil: 'networkidle' });

  // 1. Create an order via voice recognizer simulation
  console.log('[Owner] Feeding command: "Ramesh ji 5000 ka 2000 advance"...');
  await ownerPage.evaluate(() => {
    (window as any).__zubaanRecognizer?.feedFinal('Ramesh ji 5000 ka 2000 advance', 0.95);
  });

  // Wait for confirmation card & click Haan
  const haanBtn = ownerPage.locator('button:has-text("Haan (Confirm)"), [data-voice="confirm-yes"]').last();
  await haanBtn.waitFor({ state: 'visible', timeout: 5000 });
  await haanBtn.click();
  await ownerPage.waitForTimeout(1000);

  // 2. Locate Link Card and extract customer link
  const copyBtn = ownerPage.locator('[data-voice="pl-copy-link"]').first();
  await copyBtn.waitFor({ state: 'visible', timeout: 5000 });
  const linkText = await ownerPage.locator('text=/c/').first().innerText().catch(() => '');
  console.log('[Owner] Link card text found:', linkText);

  // Also query latest commitment from DB or API to get token directly
  const configRes = await ownerPage.request.get(`${LOCAL_BASE_URL}/api/config`);
  const config = await configRes.json();
  const publicBaseUrl = config.public_base_url || LOCAL_BASE_URL;
  console.log('[Owner] Public Base URL:', publicBaseUrl);

  const commsRes = await ownerPage.request.get(`${LOCAL_BASE_URL}/api/commitments`);
  const comms = await commsRes.json();
  const rameshComm = comms.find((c: any) => c.customer_name?.includes('Ramesh')) || comms[0];
  console.log('[Owner] Target commitment ID:', rameshComm.id, 'guest_token:', rameshComm.guest_token);

  const token = rameshComm.guest_token;
  const localCustomerUrl = `${LOCAL_BASE_URL}/c/${token}`;
  const publicCustomerUrl = `${publicBaseUrl}/c/${token}`;

  console.log('[Test URLs]');
  console.log('  Local  :', localCustomerUrl);
  console.log('  Public :', publicCustomerUrl);

  // 3. Open in a second INCOGNITO browser context with microphone permission explicitly DENIED
  console.log('\n----------------------------------------------------------------------------------------');
  console.log(' SCENARIO 1: Incognito context with Microphone DENIED');
  console.log('----------------------------------------------------------------------------------------');
  const incognitoContext = await browser.newContext({
    permissions: [], // no microphone granted (simulates incognito user denying mic)
  });
  const guestPage = await incognitoContext.newPage();

  const pageErrors: string[] = [];
  const consoleLogs: string[] = [];
  const networkFailures: Array<{ url: string; status: number; body?: string }> = [];

  guestPage.on('pageerror', (err) => pageErrors.push(err.toString()));
  guestPage.on('console', (msg) => consoleLogs.push(`[${msg.type()}] ${msg.text()}`));
  guestPage.on('response', async (res) => {
    if (res.status() >= 400) {
      const body = await res.text().catch(() => '<unable to read body>');
      networkFailures.push({ url: res.url(), status: res.status(), body });
    }
  });

  console.log('[Customer] Navigating to local customer URL...');
  await guestPage.goto(localCustomerUrl, { waitUntil: 'networkidle' });

  console.log('[Customer] Page title / headers:');
  const h1 = await guestPage.locator('h1, h2').allInnerTexts();
  console.log('  Headers present:', h1);

  // Click "Haan, Sab Sahi Hai" button
  console.log('[Customer] Clicking "Haan, Sab Sahi Hai" button (with mic denied)...');
  const haanButton = guestPage.locator('button:has-text("Haan"), button:has-text("सूट")').first();
  await haanButton.waitFor({ state: 'visible', timeout: 5000 });
  await haanButton.click();
  await guestPage.waitForTimeout(1500);

  const postClickHeaders = await guestPage.locator('h1, h2').allInnerTexts();
  const postClickBody = await guestPage.innerText('body');
  console.log('[Customer] Post-click headers:', postClickHeaders);
  console.log('[Customer] Page Errors:', pageErrors);
  console.log('[Customer] Failed Requests:', networkFailures);
  console.log('[Customer] Has "Link Invalid"?', postClickBody.includes('Link Invalid'));
  console.log('[Customer] Has "Response save karne mein error aayi"?', postClickBody.includes('Response save karne mein error aayi'));

  // 4. Try responding a second time (Answering twice scenario)
  console.log('\n----------------------------------------------------------------------------------------');
  console.log(' SCENARIO 2: Responding to already acknowledged commitment');
  console.log('----------------------------------------------------------------------------------------');
  const secondRespondRes = await guestPage.request.post(`${LOCAL_BASE_URL}/api/guest/${token}/respond`, {
    data: { decision: 'haan', note: 'Customer repeat answer' },
  });
  console.log('Second response status:', secondRespondRes.status());
  console.log('Second response body:', await secondRespondRes.text());

  // 5. Try unknown / invalid token
  console.log('\n----------------------------------------------------------------------------------------');
  console.log(' SCENARIO 3: Unknown / Invalid token');
  console.log('----------------------------------------------------------------------------------------');
  const invalidTokenPage = await incognitoContext.newPage();
  await invalidTokenPage.goto(`${LOCAL_BASE_URL}/c/non-existent-token-xyz`, { waitUntil: 'networkidle' });
  const invalidHeaders = await invalidTokenPage.locator('h1, h2').allInnerTexts();
  const invalidBody = await invalidTokenPage.innerText('body');
  console.log('Invalid token page headers:', invalidHeaders);
  console.log('Invalid token body snippet:', invalidBody.slice(0, 200).replace(/\n+/g, ' '));

  await browser.close();
  console.log('\n========================================================================================');
  console.log(' DIAGNOSTIC RUN COMPLETE');
  console.log('========================================================================================');
}

runTest().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
