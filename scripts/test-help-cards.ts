// scripts/test-help-cards.ts — every screen shows its help card, and VisualPromise / ServiceDNA open their order.
// Owner steps are spoken commands fed to the real recognizer pipeline (feedFinal). Writes wait for "haan".
// Needs the server running (default http://localhost:4000, or BASE_URL=...). Resets demo data.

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

const card = (page: Page, screen: string) => page.locator(`[data-testid="help-card"][data-screen="${screen}"]`);

async function main() {
  await fetch(`${BASE}/api/demo-reset`, { method: 'POST' });
  await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'classic' }) });

  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
    .catch(() => chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }));
  const page = await (await browser.newContext({ permissions: ['microphone'] })).newPage();
  page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
  await page.goto(BASE);
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  await page.waitForTimeout(600);

  console.log('\n[1] Each screen shows its help card, open on the first visit');
  check('home card open on first visit', (await card(page, 'home').getAttribute('data-open')) === 'true');
  const screens: Array<[string, string]> = [
    ['Promise Ledger kholo', 'promise-ledger'],
    ['pehla order kholo', 'commitment-detail'],
    ['ChainMind kholo', 'chainmind'],
    ['FutureSight kholo', 'futuresight'],
    ['Visual Promise kholo', 'visual-promise'],
    ['Dispute Twin kholo', 'dispute-twin'],
    ['Service DNA kholo', 'service-dna'],
    ['Daily Hisaab kholo', 'daily-hisaab'],
    ['Settings kholo', 'settings'],
  ];
  for (const [cmd, screen] of screens) {
    if (screen === 'commitment-detail') await say(page, 'Promise Ledger kholo');
    await say(page, cmd);
    const c = card(page, screen);
    const n = await c.count();
    check(`${screen}: help card shown ("${cmd}")`, n === 1);
    if (n === 1) {
      check(`${screen}: open on first visit`, (await c.getAttribute('data-open')) === 'true');
      check(`${screen}: lists example commands`, (await c.locator('text=/./').count()) > 2);
    }
  }

  console.log('\n[2] Second visit: a "?" chip; tap opens, "madad" opens, close hides');
  await say(page, 'Promise Ledger kholo');
  check('second visit shows the chip, not the card', (await card(page, 'promise-ledger').getAttribute('data-open')) === 'false');
  await card(page, 'promise-ledger').locator('[data-voice="global-help"]').click();
  check('tap on chip opens the card', (await card(page, 'promise-ledger').getAttribute('data-open')) === 'true');
  await card(page, 'promise-ledger').locator('[data-voice="global-help"]').click();
  check('tap on × closes the card', (await card(page, 'promise-ledger').getAttribute('data-open')) === 'false');
  await page.evaluate(() => { (window as any).__zubaanSpokenLog = []; });
  await say(page, 'yeh kya hai', 2500);
  check('"yeh kya hai" opens the card', (await card(page, 'promise-ledger').getAttribute('data-open')) === 'true');
  const spoken: string[] = await page.evaluate(() => ((window as any).__zubaanSpokenLog || []).map((x: any) => (typeof x === 'string' ? x : x.text || '')));
  check('"yeh kya hai" reads the points aloud', spoken.some((s) => s.length > 20), spoken.slice(-1)[0]?.slice(0, 60));
  await say(page, 'help band karo');
  check('"help band karo" closes the card', (await card(page, 'promise-ledger').getAttribute('data-open')) === 'false');

  console.log('\n[3] VisualPromise -> order: a spec made by voice opens its order');
  await say(page, 'Sharma ji ka collar blue', 2500);
  const specCard = (await page.locator('[data-voice="confirm-yes"]').count()) > 0;
  check('spec proposal waits for "haan"', specCard);
  await say(page, 'haan', 2500);
  const specs: any[] = await (await fetch(`${BASE}/api/specs`)).json();
  const spec = specs.find((s) => s.commitment_id);
  check('spec is tied to an order', Boolean(spec), spec ? `${spec.title} -> #${spec.commitment_id}` : `${specs.length} specs`);
  await say(page, 'Visual Promise kholo');
  const vpBtn = page.locator('[data-voice="vp-open-order"]');
  check('VisualPromise shows "open order"', (await vpBtn.count()) > 0);
  if (await vpBtn.count()) {
    await vpBtn.first().click();
    await page.waitForTimeout(800);
    check('VisualPromise "open order" opens the order', (await page.locator('[data-voice="pl-verify"]').count()) > 0);
  }

  console.log('\n[4] ServiceDNA -> order');
  await say(page, 'Sharma ji service record jodo oil change 400', 2500);
  check('service proposal waits for "haan"', (await page.locator('[data-voice="confirm-yes"]').count()) > 0);
  await say(page, 'haan', 2500);
  await say(page, 'Service DNA kholo');
  const sdBtn = page.locator('[data-voice="sd-open-order"]');
  const entries: any[] = await (await fetch(`${BASE}/api/service-entries`)).json();
  const linked = entries.filter((e) => e.commitment_id);
  check('a voice service entry for Sharma ji is tied to an order', linked.some((e) => /sharma/i.test(e.customer_name)));
  check('ServiceDNA open-order buttons match entries with an order', (await sdBtn.count()) === linked.length, `${linked.length} linked of ${entries.length}`);
  if (linked.length && (await sdBtn.count())) {
    await sdBtn.first().click();
    await page.waitForTimeout(800);
    check('ServiceDNA "open order" opens the order', (await page.locator('[data-voice="pl-verify"]').count()) > 0);
  } else {
    console.log('  · no seeded service entry belongs to a customer with an order; button correctly hidden');
  }

  console.log('\n[5] Customer link page has its help card');
  const comms: any[] = await (await fetch(`${BASE}/api/commitments`)).json();
  const withToken = comms.find((c) => c.guest_token);
  if (withToken) {
    const guestBrowser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
    const guest = await (await guestBrowser.newContext()).newPage();
    await guest.goto(`${BASE}/c/${withToken.guest_token}`, { waitUntil: 'domcontentloaded' });
    await guest.locator('[data-voice="confirm-no"]').waitFor({ state: 'visible', timeout: 10000 });
    check('guest page shows its help card', (await card(guest, 'guest').count()) === 1);
    await guestBrowser.close();
  } else {
    check('an order with a customer link exists', false);
  }

  await browser.close();
  await fetch(`${BASE}/api/demo-reset`, { method: 'POST' });
  console.log(failures === 0 ? '\n✓ HELP CARDS PASSED' : `\n✗ HELP CARDS: ${failures} failure(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
