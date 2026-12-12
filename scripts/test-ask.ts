// scripts/test-ask.ts — "Ask your shop" in the browser: a real order spoken + "haan", then questions by voice.
// Answers come from the running server (real database). Only section [3] mocks /api/ask, to drive the
// "Kaunse …?" pick UI; the real ambiguity logic is covered by server/shopQueries.test.ts.
// Needs the server running (default http://localhost:4000, or BASE_URL=...).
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
const lastSpoken = async (page: Page) => ((await page.evaluate(() => (window as any).__zubaanSpokenLog || [])) as string[]).slice(-1)[0] || '';
const screenOf = (page: Page) => page.evaluate(() => (document.querySelector('[data-testid="help-card"]') as HTMLElement | null)?.dataset.screen || 'unknown');
const letters = () => Array.from({ length: 5 }, () => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]).join('');

async function main() {
  await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'classic' }) });
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
    .catch(() => chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }));
  const ctx = await browser.newContext({ permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
  await page.goto(BASE);
  await page.evaluate(() => localStorage.setItem('zubaan.lang', 'hi-IN'));
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  await page.evaluate(() => { (window as any).__zubaanSpokenLog = []; });

  const name = `Pawan${letters()}`;
  const Name = name[0].toUpperCase() + name.slice(1);
  console.log(`\n[1] A real order by voice for "${Name} ji", confirmed with "haan"`);
  const before = await (await fetch(`${BASE}/api/hisaab`)).json();
  await say(page, `${Name} ji 2000 ka, 500 advance, aaj delivery`, 2500);
  await say(page, 'haan', 3000);
  const after = await (await fetch(`${BASE}/api/hisaab`)).json();
  check('Hisaab "today" rose by the 500 advance', after.today - before.today === 500, `${before.today} -> ${after.today}`);

  console.log('\n[2] Questions by voice, answered from the database');
  await say(page, `${Name} ji ka kitna baaki hai`);
  const card = page.locator('[data-testid="ask-answer"]');
  check('answer card shown (customer_balance)', (await card.getAttribute('data-tool').catch(() => null)) === 'customer_balance');
  const s1 = await lastSpoken(page);
  check('spoken: 1,500 rupees due', s1.includes('1,500'), s1);
  await say(page, 'kholo');
  check('"kholo" opens Promise Ledger', (await screenOf(page)) === 'promise-ledger', await screenOf(page));
  check('card closed after opening', (await card.count()) === 0);

  await say(page, 'aaj kitna kamaya');
  const s2 = await lastSpoken(page);
  const want = Math.round(after.today).toLocaleString('en-IN');
  check(`"aaj kitna kamaya" speaks ₹${want}`, s2.includes(want), s2);
  await page.locator('[data-voice="ask-open"]').click();
  await page.waitForTimeout(800);
  check('tap "Kholo" opens Daily Hisaab', (await screenOf(page)) === 'daily-hisaab', await screenOf(page));
  const shown = await page.locator('[data-testid="hisaab-today"]').innerText().catch(() => '');
  check('Daily Hisaab "Aaj" card shows the same amount', shown.includes(want), shown.replace(/\s+/g, ' '));

  await say(page, 'nobodyqq ka kitna baaki hai');
  check('unknown customer: said plainly', (await page.locator('[data-testid="ask-answer"]').getAttribute('data-kind').catch(() => '')) === 'none', await lastSpoken(page));

  console.log('\n[3] "Kaunse …?" pick (UI wiring; /api/ask mocked for the first call only)');
  let mocked = false;
  await page.route('**/api/ask', async (route) => {
    if (mocked) return route.continue();
    mocked = true;
    await route.fulfill({ json: { kind: 'ambiguous', tool: 'customer_balance', spoken: `Kaunse ${Name}? ${Name} Kumar ya ${Name} Shetty`, options: [`${Name} Kumar`, `${Name} Shetty`], screen: 'promise-ledger' } });
  });
  await say(page, `${Name} ka kitna baaki hai`);
  check('ambiguous card lists 2 options', (await page.locator('[data-voice="ask-pick"]').count()) === 2);
  let sentBody: any = null;
  page.on('request', (r) => { if (r.url().endsWith('/api/ask')) sentBody = r.postDataJSON(); });
  await say(page, 'Shetty wala');
  check('"Shetty wala" asks again for the picked customer', sentBody?.name === `${Name} Shetty` && sentBody?.tool === 'customer_balance', JSON.stringify(sentBody));

  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll ask-your-shop checks passed');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
