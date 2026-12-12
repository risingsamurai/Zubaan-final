// scripts/test-voice-story.ts — Phase 4: the connected story, driven by the owner's voice.
// Every owner step is a spoken command fed to the real recognizer pipeline (feedFinal), and
// every write waits for a spoken "haan". The customer step is a tap on the customer's own page.
//
// create order -> link part -> mark delayed -> FutureSight shows risk with reason ->
// customer says "Nahi" -> DisputeTwin shows the dispute -> record payment -> Daily Hisaab changes
//
// Needs the server running (default http://localhost:4000, or BASE_URL=...). Resets demo data.

import { chromium, type Page } from 'playwright';

const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failures = 0;

function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function say(page: Page, text: string, waitMs = 2000) {
  console.log(`  🎙  "${text}"`);
  await page.evaluate((t) => (window as any).__zubaanRecognizer?.feedFinal(t, 0.95), text);
  await page.waitForTimeout(waitMs);
}

async function api(path: string) {
  return (await fetch(`${BASE}${path}`)).json();
}

async function sayAndConfirm(page: Page, text: string): Promise<boolean> {
  await say(page, text, 2500);
  const card = (await page.locator('[data-voice="confirm-yes"]').count()) > 0;
  check(`proposal waits for "haan" (${text})`, card);
  await say(page, 'haan', 2500);
  return card;
}

async function main() {
  await fetch(`${BASE}/api/demo-reset`, { method: 'POST' });
  await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'classic' }) });

  let browser;
  try {
    browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  } catch {
    browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  }
  const owner = await (await browser.newContext({ permissions: ['microphone', 'clipboard-read', 'clipboard-write'] })).newPage();
  owner.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
  await owner.goto(BASE);
  await owner.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  await owner.waitForTimeout(800);

  console.log('\n[1] Create an order by voice');
  await sayAndConfirm(owner, 'Karan ji 6000 ka 2000 advance');
  const comms: any[] = await api('/api/commitments');
  const karan = comms.find((c) => /karan/i.test(c.customer_name));
  check('order saved after "haan"', Boolean(karan), karan ? `#${karan.id} balance ₹${karan.balance}` : 'not found');
  if (!karan) throw new Error('cannot continue without the order');

  console.log('\n[2] Link a part to the order by voice');
  await sayAndConfirm(owner, 'Karan ji ke order mein Screen Glass part jodo');
  let detail = await api(`/api/commitments/${karan.id}`);
  const dep = (detail.connected_dependencies || []).find((d: any) => /screen glass/i.test(d.name));
  check('part linked to Karan ji order (dependency_links)', Boolean(dep));

  console.log('\n[3] Mark the part delayed by voice');
  await sayAndConfirm(owner, 'Screen Glass late hai');
  detail = await api(`/api/commitments/${karan.id}`);
  const depNow = (detail.connected_dependencies || []).find((d: any) => /screen glass/i.test(d.name));
  check('part status is delayed', depNow?.status === 'delayed', depNow?.status);

  console.log('\n[4] FutureSight shows the risk with the reason');
  const risks: any[] = await api('/api/risk');
  const risk = risks.find((r) => r.commitment_id === karan.id);
  check('risk for Karan ji names the delayed part', Boolean(risk && /screen glass/i.test(risk.reason)), risk?.reason);
  const others = risks.filter((r) => r.commitment_id !== karan.id && /screen glass/i.test(r.reason));
  check('linked part does not flag other orders', others.length === 0, `${others.length} other orders`);
  await say(owner, 'FutureSight kholo');
  check('FutureSight screen lists Karan ji', (await owner.locator('text=/Karan/').count()) > 0);
  check('FutureSight screen shows the reason', (await owner.locator('text=/Screen Glass|screen glass/').count()) > 0);
  check('FutureSight risk card has an "open order" button', (await owner.locator('[data-voice="fs-open-row"]').count()) > 0);
  check('FutureSight help card is on the screen', (await owner.locator('[data-testid="help-card"][data-screen="futuresight"]').count()) === 1);

  console.log('\n[5] Customer opens the link and says "Nahi"');
  // The customer is on their own phone: a separate browser (one Chrome shares its per-host
  // connection pool across contexts, and the owner page's live streams would starve it).
  const guestBrowser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
  const guest = await (await guestBrowser.newContext()).newPage();
  await guest.goto(`${BASE}/c/${detail.guest_token || karan.guest_token}`, { waitUntil: 'domcontentloaded' });
  await guest.locator('[data-voice="confirm-no"]').waitFor({ state: 'visible', timeout: 10000 });
  await guest.click('[data-voice="confirm-no"]');
  await guest.waitForTimeout(1500);
  const disputes: any[] = await api('/api/disputes');
  const dispute = disputes.find((d) => d.commitment_id === karan.id && d.status === 'open');
  check('open dispute recorded for Karan ji', Boolean(dispute));
  await guestBrowser.close();

  console.log('\n[6] DisputeTwin shows the dispute (opened by voice)');
  await say(owner, 'Dispute Twin kholo');
  check('DisputeTwin lists Karan ji', (await owner.locator('[data-voice="dt-select-case"]', { hasText: /Karan/ }).count()) > 0);
  detail = await api(`/api/commitments/${karan.id}`);
  check('order detail carries the dispute row data', Boolean(detail.connected_dispute));
  await owner.locator('[data-voice="dt-select-case"]', { hasText: /Karan/ }).first().click();
  await owner.waitForTimeout(300);
  check('DisputeTwin shows the owner version (order fields)', (await owner.locator('[data-testid^="dt-owner-"]').count()) > 0);
  check('DisputeTwin shows the customer version (their note)', (await owner.locator('[data-testid="dt-customer-said"], [data-testid^="dt-customer-"]').count()) > 0);
  const dRow: any = (await api('/api/disputes')).find((d: any) => d.commitment_id === karan.id);
  check('DisputeTwin customer link uses the guest token, not the order id', Boolean(dRow?.guest_token) &&
    (await owner.locator(`[data-voice="dt-guest-link"][href="/c/${dRow.guest_token}"]`).count()) === 1);
  await owner.locator('[data-voice="dt-open-order"]').click();
  await owner.waitForTimeout(800);
  check('DisputeTwin "open order" opens Karan ji order', (await owner.locator('[data-voice="pl-verify"]').count()) > 0 &&
    (await owner.locator('text=/Karan/').count()) > 0);

  console.log('\n[7] Record a payment by voice; Daily Hisaab changes');
  await say(owner, 'Daily Hisaab kholo');
  const before: any[] = await api('/api/commitments');
  const collectedBefore = before.reduce((s, c) => s + (c.advance_paid || 0), 0);
  const dueBefore = before.reduce((s, c) => s + (c.balance || 0), 0);
  await sayAndConfirm(owner, 'Karan ji ne 1000 diye');
  const after: any[] = await api('/api/commitments');
  const collectedAfter = after.reduce((s, c) => s + (c.advance_paid || 0), 0);
  const dueAfter = after.reduce((s, c) => s + (c.balance || 0), 0);
  check('balance due -1000', dueAfter === dueBefore - 1000, `₹${dueBefore} -> ₹${dueAfter}`);
  await owner.waitForTimeout(1000);
  check('Daily Hisaab screen shows the new balance due', (await owner.locator(`text=₹${dueAfter.toLocaleString('en-IN')}`).count()) > 0, `₹${dueAfter}`);
  check('collected +1000', collectedAfter === collectedBefore + 1000, `₹${collectedBefore} -> ₹${collectedAfter}`);

  console.log('\n[8] Order detail rows open their module');
  await say(owner, 'Karan ji ka order kholo');
  check('dependencies row shown', (await owner.locator('[data-voice="pl-open-dependencies"]').count()) > 0);
  check('dispute row shown', (await owner.locator('[data-voice="pl-open-dispute"]').count()) > 0);
  check('empty spec row hidden', (await owner.locator('[data-voice="pl-open-spec"]').count()) === 0);
  await say(owner, 'ChainMind kholo');
  check('"ChainMind kholo" from the order opens ChainMind', (await owner.locator('text=/Screen Glass|screen glass/').count()) > 0);
  const chip = owner.locator('[data-testid="cm-affected-orders"] [data-voice="cm-open-row"]', { hasText: /Karan/ });
  check('ChainMind shows which order the part affects', (await chip.count()) > 0);
  if (await chip.count()) {
    await chip.first().click();
    await owner.waitForTimeout(800);
    check('tapping the affected order opens it', (await owner.locator('[data-voice="pl-verify"]').count()) > 0);
  }

  console.log('\n[9] Help card: "madad" opens it on this screen');
  await say(owner, 'ChainMind kholo');
  await say(owner, 'madad', 1500);
  check('help card open on ChainMind after "madad"', (await owner.locator('[data-testid="help-card"][data-screen="chainmind"][data-open="true"]').count()) === 1);

  await browser.close();
  await fetch(`${BASE}/api/demo-reset`, { method: 'POST' });
  console.log(failures === 0 ? '\n✓ VOICE STORY PASSED' : `\n✗ VOICE STORY: ${failures} failure(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
