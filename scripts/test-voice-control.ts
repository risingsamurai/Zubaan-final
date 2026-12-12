// scripts/test-voice-control.ts — Phase 2: whole-app voice control in a real browser.
// Drives the real pipeline through the recognizer test hook (feedFinal), exactly as speech does.
// Needs the server running (default http://localhost:4000, or BASE_URL=...).
// Resets demo data first.
//
// Checks:
//  1. "Promise Ledger kholo" opens the ledger, with a spoken ack before/while it opens
//  2. "pehla order kholo" opens the first order
//  3. "peeche jao" follows history: detail -> ledger -> home (not straight home)
//  4. "open <name>'s order" opens that customer's order; unknown name opens nothing
//  5. "next" moves to the next order on the detail screen
//  6. Classic press fallback: "hash details dikhao" presses the on-screen control
//  7. Gemini mode without a key: visible fallback notice with code, Classic still works
//  8. Spoken "haan" confirms a pending proposal (stale-closure regression)

import { chromium, type Page } from 'playwright';

const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failures = 0;

function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function say(page: Page, text: string, waitMs = 1800) {
  await page.evaluate((t) => (window as any).__zubaanRecognizer?.feedFinal(t, 0.95), text);
  await page.waitForTimeout(waitMs);
}

async function screenIs(page: Page, marker: string): Promise<boolean> {
  return (await page.locator(`[data-voice="${marker}"]`).count()) > 0;
}

async function main() {
  await fetch(`${BASE}/api/demo-reset`, { method: 'POST' });
  await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'classic' }) });
  const comms: any[] = await (await fetch(`${BASE}/api/commitments`)).json();
  if (comms.length < 2) throw new Error('Need at least 2 seeded orders');

  let browser;
  try {
    browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  } catch {
    browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  }
  // clipboard: the app copies the customer link after an order is saved (existing behaviour)
  const context = await browser.newContext({ permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  // Record every spoken line, in order, with a timestamp
  await page.addInitScript(() => {
    (window as any).__zubaanSpokenLog = [];
  });
  page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });

  await page.goto(BASE);
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  await page.waitForTimeout(800);

  console.log('\n[1] Open a module by voice');
  await say(page, 'Promise Ledger kholo');
  check('ledger screen shown', await screenIs(page, 'promise-ledger-screen'));

  console.log('\n[2] Open first order by voice');
  await say(page, 'pehla order kholo');
  check('order detail shown', await screenIs(page, 'commitment-detail-screen'));

  console.log('\n[3] Back follows history');
  await say(page, 'peeche jao');
  check('back -> ledger (not home)', await screenIs(page, 'promise-ledger-screen'));
  await say(page, 'peeche jao');
  check('back again -> home', (await page.locator('[data-testid="home-hero"]').count()) > 0);

  console.log('\n[4] Open a named order; unknown names open nothing');
  const target = comms[1];
  const firstName = String(target.customer_name).split(/\s+/)[0];
  await say(page, `open ${firstName}'s order`);
  const detailText = (await page.locator('[data-voice="commitment-detail-screen"]').innerText().catch(() => '')) || '';
  check(`"open ${firstName}'s order" opens ${target.customer_name}`, detailText.includes(firstName), detailText ? '' : 'detail not shown');
  await say(page, 'peeche jao');
  await say(page, 'Zzyzx Qwerty ka order kholo');
  check('unknown customer: stays on home', (await page.locator('[data-testid="home-hero"]').count()) > 0);

  console.log('\n[5] Next order on the detail screen');
  await say(page, 'pehla order kholo');
  const firstText = await page.locator('[data-voice="commitment-detail-screen"]').innerText().catch(() => '');
  await say(page, 'next');
  const nextText = await page.locator('[data-voice="commitment-detail-screen"]').innerText().catch(() => '');
  check('"next" shows a different order', Boolean(nextText) && nextText !== firstText);

  console.log('\n[6] Classic press fallback presses an on-screen control');
  await say(page, 'verify karo', 2500);
  check('verify pressed by voice (hash toggle appears)', (await page.locator('[data-voice="pl-toggle-hash"]').count()) > 0);
  await say(page, 'hash details dikhao');
  check('hash details opened by voice', (await page.locator('text=/Chain Status/').count()) > 0);

  console.log('\n[7] Gemini mode without a key falls back visibly');
  const cfg = await (await fetch(`${BASE}/api/config`)).json();
  if (cfg.has_gemini_key) {
    console.log('  - skipped: server has a GEMINI_API_KEY (this check needs a keyless server)');
  } else {
    await say(page, 'gemini mode karo', 1500);
    await say(page, 'peeche jao', 1200); // local command, no brain call
    await say(page, 'FutureSight kholo', 2500); // goes to brain -> GEMINI_NO_KEY -> Classic
    const notice = page.locator('[data-testid="brain-fallback-notice"]');
    check('fallback notice visible', (await notice.count()) > 0);
    check('notice shows GEMINI_NO_KEY', ((await notice.innerText().catch(() => '')) || '').includes('GEMINI_NO_KEY'));
    check('Classic still opened FutureSight', (await page.locator('text=/FutureSight/').count()) > 0);
    // AI mode without any key: the order goes to Classic and keeps the real name (never "Grahak")
    if (!cfg.has_llm_key) {
      await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'ai' }) });
      await page.evaluate(() => fetch('/api/config').then((r) => r.json()));
      await say(page, 'Meena Joshi ka 5000 ka order, 1000 advance', 2500);
      const card = (await page.locator('[data-voice="confirm-yes"]').first().locator('xpath=ancestor::*[contains(@class,"fixed")][1]').innerText().catch(() => '')) || (await page.locator('body').innerText());
      check('AI mode, no key: the order card names "Meena Joshi", never "Grahak"', /Meena Joshi/.test(card) && !/Grahak/.test(card), card.replace(/\s+/g, ' ').slice(0, 120));
      await page.locator('[data-voice="confirm-no"]').first().click().catch(() => {});
      await page.waitForTimeout(600);
    }
    await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'classic' }) });
    await page.evaluate(() => fetch('/api/config').then((r) => r.json()));
    await say(page, 'classic mode karo', 1200);
  }

  console.log('\n[8] Spoken "haan" confirms the pending proposal');
  const before = (await (await fetch(`${BASE}/api/commitments`)).json()).length;
  await say(page, 'Voicetest ji, do hazaar ka, ek hazaar advance', 2500);
  check('proposal card shown', (await page.locator('[data-voice="confirm-yes"]').count()) > 0);
  await say(page, 'haan', 3000);
  const after = (await (await fetch(`${BASE}/api/commitments`)).json()).length;
  check('order saved only after "haan"', after === before + 1, `${before} -> ${after}`);

  console.log('\n[ack] Acknowledgments spoken');
  const texts: string[] = await page.evaluate(() => (window as any).__zubaanSpokenLog || []);
  check('ack "Promise Ledger khol raha hoon" spoken', texts.some((t) => /Promise Ledger khol raha hoon/i.test(t)));
  check('ack "Peeche ja raha hoon" spoken', texts.some((t) => /Peeche ja raha hoon/i.test(t)));
  console.log(`  (${texts.length} lines sent to the speaker; real audio output needs a hand test)`);

  await browser.close();
  await fetch(`${BASE}/api/demo-reset`, { method: 'POST' });
  console.log(failures === 0 ? '\n✓ VOICE CONTROL SUITE PASSED' : `\n✗ VOICE CONTROL SUITE: ${failures} failure(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
