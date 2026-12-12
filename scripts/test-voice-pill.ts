// scripts/test-voice-pill.ts — the bottom voice pill and the browser-voice fallback, in a real browser.
// Run against a server WITHOUT GEMINI_API_KEY (default http://localhost:4000, or BASE_URL=...):
//   1. Ctrl+Space starts a session: /api/voice/live-token answers 503 LIVE_NO_KEY, the pill shows
//      "listening" on the browser voice, with mic and END buttons; replies still play (browser voice).
//   2. An order command -> proposal -> the pill shows "waiting for haan"; nothing is saved until "haan".
//   3. The mic button mutes and unmutes; the existing confirm/cancel pill is still there.
//   4. END closes the session: the pill shows "ended", then goes away.
// What this cannot check (needs a real key, mic and ears): the Gemini voice itself. See the hand-test list.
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

const pillState = (page: Page) => page.locator('[data-pill-state]').getAttribute('data-pill-state').catch(() => null);
const pillEngine = (page: Page) => page.locator('[data-pill-state]').getAttribute('data-pill-engine').catch(() => null);

async function main() {
  await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'classic' }) });
  const cfg = await (await fetch(`${BASE}/api/config`)).json();
  if (cfg.has_gemini_key) console.log('  (server has a Gemini key: the fallback checks below expect none)');

  let browser;
  try {
    browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  } catch {
    browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  }
  const context = await browser.newContext({ permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  await page.addInitScript(() => { (window as any).__zubaanSpokenLog = []; });
  page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
  const tokenCalls: { status: number; body: any }[] = [];
  page.on('response', async (r) => {
    if (r.url().includes('/api/voice/live-token')) tokenCalls.push({ status: r.status(), body: await r.json().catch(() => null) });
  });

  await page.goto(BASE);
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  await page.waitForTimeout(600);

  console.log('\n[0] No pill before a session');
  check('pill hidden while idle', (await page.locator('[data-pill-state]').count()) === 0);

  console.log('\n[1] Start a session: Gemini has no key, browser voice takes over');
  await page.keyboard.press('Control+Space');
  await page.waitForTimeout(2000);
  check('live token requested', tokenCalls.length > 0);
  check('token refused with LIVE_NO_KEY', tokenCalls[0]?.status === 503 && tokenCalls[0]?.body?.code === 'LIVE_NO_KEY', JSON.stringify(tokenCalls[0] || {}));
  check('token reply holds no key', !JSON.stringify(tokenCalls).match(/AIza/));
  check('pill shows listening', (await pillState(page)) === 'listening', String(await pillState(page)));
  check('pill engine is the browser voice', (await pillEngine(page)) === 'browser', String(await pillEngine(page)));
  check('mic button present', (await page.locator('[data-voice="voice-pill-mic"]').count()) === 1);
  check('END button present', (await page.locator('[data-voice="voice-pill-end"]').count()) === 1);
  check('cancel lives in the pill (the old confirm/cancel bar was merged into it)', (await page.locator('[data-voice="voice-pill-cancel"]').count()) >= 1);

  console.log('\n[2] Replies still speak (browser voice), and a write waits for "haan"');
  await say(page, 'Promise Ledger kholo');
  const spoken: string[] = await page.evaluate(() => (window as any).__zubaanSpokenLog || []);
  check('a reply was spoken', spoken.length > 0, spoken.slice(-1)[0] || '');
  const before = (await (await fetch(`${BASE}/api/commitments`)).json()).length;
  await say(page, 'Pilltest ji, do hazaar ka, ek hazaar advance', 2500);
  let st = await pillState(page);
  for (let i = 0; i < 10 && st !== 'waiting-haan'; i++) { await page.waitForTimeout(400); st = await pillState(page); }
  check('pill shows waiting for haan', st === 'waiting-haan', String(st));
  const mid = (await (await fetch(`${BASE}/api/commitments`)).json()).length;
  check('nothing saved before "haan"', mid === before, `${before} -> ${mid}`);
  await say(page, 'haan', 3000);
  const after = (await (await fetch(`${BASE}/api/commitments`)).json()).length;
  check('saved after "haan"', after === before + 1, `${before} -> ${after}`);
  check('pill back to a session state', ['listening', 'speaking', 'thinking'].includes(String(await pillState(page))), String(await pillState(page)));

  console.log('\n[3] Mic button mutes and unmutes');
  await page.locator('[data-voice="voice-pill-mic"]').click();
  await page.waitForTimeout(300);
  check('muted label', ((await page.locator('[data-pill-state]').innerText()) || '').toLowerCase().match(/mic|माइक|ಮೈಕ್/) !== null, await page.locator('[data-pill-state]').innerText());
  await page.locator('[data-voice="voice-pill-mic"]').click();
  await page.waitForTimeout(300);
  check('unmuted again', !((await page.locator('[data-pill-state]').innerText()) || '').toLowerCase().includes('band hai'));

  console.log('\n[4] END closes the session');
  await page.locator('[data-voice="voice-pill-end"]').click();
  await page.waitForTimeout(400);
  check('pill shows ended', (await pillState(page)) === 'ended', String(await pillState(page)));
  check('no mic/END buttons when ended', (await page.locator('[data-voice="voice-pill-end"]').count()) === 0);
  await page.waitForTimeout(3000);
  check('pill gone after a moment', (await page.locator('[data-pill-state]').count()) === 0);

  console.log('\n[5] Kannada uses the browser voice without asking Gemini');
  await say(page, 'Kannada mein bolo', 1500);
  const callsBefore = tokenCalls.length;
  await page.keyboard.press('Control+Space');
  await page.waitForTimeout(1500);
  const lastToken = tokenCalls.slice(callsBefore)[0];
  check('no token call for Kannada (or refused)', !lastToken || lastToken.status === 400, JSON.stringify(lastToken || {}));
  check('pill engine is the browser voice', (await pillEngine(page)) === 'browser', String(await pillEngine(page)));
  await page.locator('[data-voice="voice-pill-end"]').click().catch(() => {});
  await say(page, 'Hindi mein bolo', 800);

  await browser.close();
  if (failures) {
    console.log(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log('\n✓ VOICE PILL PASSED');
}

main().catch((e) => { console.error(e); process.exit(1); });
