// scripts/test-apni-bhasha.ts — Apni Bhasha end-to-end (Playwright)
// Order by typed command -> confirm -> guest link hi/en -> reply -> owner Baatcheet slip -> search -> safety.

import { chromium, type Browser, type Page, type BrowserContext } from 'playwright';
import Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// the database of the server under test (ZUBAAN_DATA_DIR of your own test server), never the owner's real one by accident
const DB_PATH = path.join(process.env.ZUBAAN_DATA_DIR || path.resolve(__dirname, '..', 'data'), 'zubaan.db');
const BASE = process.env.BASE_URL || 'http://localhost:4000';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function latestToken(commitmentName: string): { token: string; commitment_id: number } {
  const db = new Database(DB_PATH, { readonly: true });
  const row = db.prepare(`
    SELECT gt.token, gt.scope_id AS commitment_id FROM guest_tokens gt
    JOIN commitments c ON c.id = gt.scope_id
    WHERE c.customer_name LIKE ? ORDER BY gt.id DESC LIMIT 1
  `).get(`%${commitmentName}%`) as any;
  db.close();
  if (!row) throw new Error(`No guest token for ${commitmentName}`);
  return row;
}

async function createConfirmedOrder(page: Page, phrase: string) {
  await page.fill('[data-voice="typed-command-input"]', phrase);
  await page.click('[data-voice="debug-send"]');
  const yes = page.locator('[data-voice="confirm-yes"]').first();
  await yes.waitFor({ state: 'visible', timeout: 8000 });
  await yes.click();
  await page.waitForTimeout(1200);
}

async function run() {
  console.log('--- Apni Bhasha E2E ---');
  const browser: Browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
  const ctx: BrowserContext = await browser.newContext({ locale: 'en-US' });
  const page: Page = await ctx.newPage();

  try {
    // Deterministic classic routing
    await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'classic' }) });
    await page.goto(BASE, { waitUntil: 'networkidle' });

    // 1. Hindi-typed order + confirm
    console.log('1. Creating order "TestBhasha" via typed command...');
    await createConfirmedOrder(page, 'TestBhasha ji ka 4000 ka order, 1000 advance');

    // 2. Guest link in second context
    const { token, commitment_id: cid1 } = latestToken('TestBhasha');
    console.log('2. Guest token:', token.slice(0, 8) + '…');
    const gctx = await browser.newContext({ locale: 'en-US' });
    const gpage = await gctx.newPage();
    await gpage.goto(`${BASE}/c/${token}`, { waitUntil: 'networkidle' });
    await gpage.waitForSelector('[data-voice="guest-summary"]', { timeout: 8000 });

    // Default = browser en -> English summary with same amounts
    let summaryEn = await gpage.locator('[data-voice="guest-summary"]').innerText();
    console.log('EN summary:', summaryEn.slice(0, 120));
    if (!/Is this correct\?/i.test(summaryEn)) throw new Error('Expected English summary');
    if (!/thousand|4,?000/i.test(summaryEn)) throw new Error('Expected amounts in English summary');

    // Switch to Hindi
    await gpage.click('[data-voice="guest-lang-hi"]');
    await gpage.waitForTimeout(300);
    const summaryHi = await gpage.locator('[data-voice="guest-summary"]').innerText();
    console.log('HI summary:', summaryHi.slice(0, 120));
    // one script per line (Part 10): a Latin name gives Roman Hindi with amounts in digits; a Devanagari name gives Devanagari words
    const romanHi = /Kya yeh sahi hai/.test(summaryHi);
    if (!romanHi && !summaryHi.includes('क्या यह सही')) throw new Error('Expected Hindi summary after switch');
    if (romanHi ? /[\u0900-\u097F]/.test(summaryHi) || !/₹4,?000/.test(summaryHi) : !/हज़ार|हजार/.test(summaryHi)) throw new Error('Expected Hindi amounts in one script');

    // Reply yes in English
    await gpage.click('[data-voice="guest-lang-en"]');
    await gpage.waitForTimeout(200);
    await Promise.all([
      gpage.waitForResponse((r) => r.url().includes('/respond') && r.request().method() === 'POST', { timeout: 10000 }),
      gpage.click('[data-voice="confirm-yes"]'),
    ]);
    await gpage.waitForSelector('text=/Confirmation recorded|दर्ज हो गई/', { timeout: 8000 });
    console.log('✓ Customer replied yes (English)');
    await gctx.close();

    // 3. Reverse: second order, customer replies in Hindi
    console.log('3. Creating second order "HindiBhasha"...');
    await createConfirmedOrder(page, 'HindiBhasha ji ka 5000 ka order, 500 advance');
    const t2 = latestToken('HindiBhasha');
    const gctx2 = await browser.newContext({ locale: 'hi-IN' });
    const gpage2 = await gctx2.newPage();
    await gpage2.goto(`${BASE}/c/${t2.token}`, { waitUntil: 'networkidle' });
    await gpage2.waitForSelector('[data-voice="guest-summary"]', { timeout: 8000 });
    await gpage2.click('[data-voice="guest-lang-hi"]');
    await gpage2.waitForTimeout(200);
    const summaryHi2 = await gpage2.locator('[data-voice="guest-summary"]').innerText();
    if (!summaryHi2.includes('क्या यह सही') && !/Kya yeh sahi hai/.test(summaryHi2)) throw new Error('Expected Hindi summary for hi-IN customer');
    await Promise.all([
      gpage2.waitForResponse((r) => r.url().includes('/respond') && r.request().method() === 'POST', { timeout: 10000 }),
      gpage2.click('[data-voice="confirm-yes"]'),
    ]);
    await gpage2.waitForSelector('text=/Confirmation recorded|दर्ज हो गई/', { timeout: 8000 });
    console.log('✓ Customer replied yes (Hindi)');
    await gctx2.close();

    // 4. Owner Baatcheet: slips exist, reply visible in owner language, original toggle
    console.log('4. Opening Baatcheet...');
    await page.click('[data-voice="nav-baatchet"]').catch(async () => {
      await page.fill('[data-voice="typed-command-input"]', 'baatchet kholo');
      await page.click('[data-voice="debug-send"]');
    });
    await page.waitForSelector('[data-voice="bc-slip-list"]', { timeout: 8000 });
    const slipBtn = page.locator('[data-voice="bc-open-slip"]').filter({ hasText: 'TestBhasha' }).first();
    await slipBtn.waitFor({ state: 'visible', timeout: 8000 });
    await slipBtn.click();
    await page.waitForSelector('[data-voice="bc-slip-detail"]', { timeout: 8000 });
    await page.waitForTimeout(600);
    const detailText = await page.locator('[data-voice="bc-slip-detail"]').innerText();
    if (!/हाँ|सही|yes|correct|पुष्टि|confirmed/i.test(detailText)) throw new Error('Expected customer reply in slip detail');
    // Toggle the reply message to its original text
    const db2 = new Database(DB_PATH, { readonly: true });
    const replyMsg = db2.prepare(`SELECT sm.id FROM slip_messages sm WHERE sm.commitment_id = ? AND sm.actor='customer' ORDER BY sm.id DESC LIMIT 1`).get(cid1) as any;
    db2.close();
    await page.locator(`[data-msg-id="${replyMsg.id}"]`).click();
    await page.waitForTimeout(300);
    const detailOrig = await page.locator('[data-voice="bc-slip-detail"]').innerText();
    if (!/yes, correct|हाँ, सही/i.test(detailOrig)) throw new Error('Expected original reply text after toggle');
    console.log('✓ Slip shows reply in owner language + original toggle');

    // 5. Search: Hindi word, English word, customer name
    console.log('5. Search tests...');
    await page.click('[data-voice="bc-back"]');
    await page.waitForSelector('[data-voice="bc-slip-list"]', { timeout: 5000 });
    for (const q of ['डिलीवरी', 'delivery', 'TestBhasha', 'हज़ार']) {
      await page.fill('[data-voice="bc-search"]', q);
      await page.click('[data-voice="bc-search"] >> nth=1').catch(() => page.keyboard.press('Enter'));
      await page.waitForTimeout(800);
      const hits = await page.locator('[data-voice="bc-open-slip"]').count();
      console.log(`  search "${q}" -> ${hits} hit(s)`);
      if (hits === 0) throw new Error(`Search "${q}" returned no hits`);
    }
    console.log('✓ Search works for hi word, en word, name and amount word');

    // 6. Safety: classify guard + cross-owner 404
    console.log('6. Safety checks...');
    const c1 = await fetch(`${BASE}/api/guest/${t2.token}/classify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'haan, 5000 baaki dena hai' }) }).then((r) => r.json());
    if (c1.decision === 'yes') throw new Error('Numeric reply must not classify as yes');
    const c2 = await fetch(`${BASE}/api/guest/${t2.token}/classify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'yes' }) }).then((r) => r.json());
    if (c2.decision !== 'yes') throw new Error('Plain "yes" should classify as yes');
    const c3 = await fetch(`${BASE}/api/guest/${t2.token}/classify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'नहीं, गलत है' }) }).then((r) => r.json());
    if (c3.decision !== 'no') throw new Error('Hindi "नहीं" should classify as no');
    // amount-laden haan must not confirm via respond
    const resp = await fetch(`${BASE}/api/guest/${token}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'haan', note: 'haan 9999', lang: 'en' }),
    });
    const respJson = await resp.json();
    if (respJson.status === 'acknowledged') throw new Error('Amount-laden haan must not confirm');
    // cross-owner access
    const db = new Database(DB_PATH, { readonly: true });
    const anySlip = db.prepare('SELECT commitment_id FROM slip_messages LIMIT 1').get() as any;
    db.close();
    const cross = await fetch(`${BASE}/api/slips/${anySlip.commitment_id}?owner_id=999`).then((r) => r.status);
    if (cross !== 404) throw new Error(`Cross-owner slip access returned ${cross}, expected 404`);
    console.log('✓ Safety: numeric reply not approved, plain yes/no classified, cross-owner 404');

    console.log('\n=========================================');
    console.log('APNI BHASHA E2E PASSED');
    console.log('=========================================');
  } finally {
    await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'classic' }) }).catch(() => {});
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Apni Bhasha Test Failed:', err);
  process.exit(1);
});
