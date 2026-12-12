import { useBrainMode } from './lib/brainMode.js';
// scripts/test-saakh.ts — Saakh in the browser, by voice, on the DEMO server (npm run seed:demo; npm run start:demo).
// Checks: open phrase, numbers match the API, period change, report-only English toggle, share needs "haan",
// the public link shows no names, "link band karo" closes it, print is called, and the demo badge.
import { chromium, type Page } from 'playwright';

const BASE = process.env.BASE_URL || 'http://localhost:4100';
const REAL = process.env.REAL_URL || 'http://localhost:4000';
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

async function main() {
  await useBrainMode(BASE, 'classic'); // set the mode this suite needs (never rely on an earlier suite)
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
    .catch(() => chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }));
  const ctx = await browser.newContext({ permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
  await page.addInitScript(() => { (window as any).__printCalls = 0; window.print = () => { (window as any).__printCalls++; }; });
  await page.goto(BASE);
  await page.evaluate(() => localStorage.setItem('zubaan.lang', 'hi-IN'));
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  await page.evaluate(() => { (window as any).__zubaanSpokenLog = []; });

  console.log('\n[1] Demo database is marked');
  check('"Demo data" badge on the owner app', await page.locator('[data-testid="demo-badge"]').isVisible());

  console.log('\n[2] "Loan ke liye mera record banao" opens Saakh with server numbers');
  await say(page, 'Loan ke liye mera record banao', 2500);
  check('Saakh screen open', (await page.locator('[data-testid="saakh-report"]').count()) === 1);
  const api = await (await fetch(`${BASE}/api/saakh?months=6`)).json();
  const total = `₹${Math.round(api.income_total).toLocaleString('en-IN')}`;
  const table = await page.locator('[data-testid="saakh-table"]').innerText();
  check(`income total on screen = API (${total})`, table.includes(total));
  check('6 monthly rows', (await page.locator('[data-testid="saakh-table"] tr').count()) === 7);
  check('income (event log) = Daily Hisaab total', api.events_income_all === api.hisaab_all, `${api.events_income_all} vs ${api.hisaab_all}`);
  const s1 = await lastSpoken(page);
  check('spoken summary carries the income', s1.includes(Math.round(api.income_total).toLocaleString('en-IN')), s1.slice(0, 120));
  check('chain check shown as intact', (await page.locator('[data-testid="saakh-chain"]').getAttribute('data-ok')) === 'true');
  const fixed = await page.locator('[data-testid="saakh-fixed-note"]').innerText();
  check('fixed wording shown', fixed.startsWith('Yeh record aapke bole aur confirm kiye gaye len-den se bana hai'));
  check('demo badge on the report', await page.locator('[data-testid="saakh-demo-badge"]').isVisible());

  console.log('\n[3] Period and language');
  await say(page, 'pichle 3 mahine', 2500);
  check('"pichle 3 mahine" -> 3 months', (await page.locator('[data-testid="saakh-table"] tr').count()) === 4);
  await say(page, 'English mein dikhao');
  check('report now in English', (await page.locator('[data-testid="saakh-report"]').getAttribute('data-lang')) === 'en');
  const rec = await page.evaluate(() => (window as any).__zubaanRecognizer?.getLanguage?.());
  check('the app language did not change (only the report)', rec === 'hi-IN', rec);

  console.log('\n[4] Share needs "haan"; the public page has no names');
  await say(page, 'share karo');
  check('share question shown', await page.locator('[data-testid="saakh-ask-share"]').isVisible());
  check('no link before "haan"', (await page.locator('[data-testid="saakh-share-url"]').count()) === 0);
  await say(page, 'haan', 2500);
  const url = (await page.locator('[data-testid="saakh-share-url"]').innerText().catch(() => '')).trim();
  check('link made after "haan"', /\/saakh\/[0-9a-f]{32}$/.test(url), url);
  check('WhatsApp is a wa.me link (one tap, not automatic)', ((await page.locator('[data-voice="saakh-whatsapp"]').getAttribute('href')) || '').startsWith('https://wa.me/'));
  const token = url.split('/').pop();
  const pub = await ctx.newPage();
  await pub.goto(`${BASE}/saakh/${token}`);
  await pub.waitForSelector('[data-testid="saakh-report"]', { timeout: 10000 });
  const pubText = await pub.locator('body').innerText();
  const names: string[] = [...new Set(((await (await fetch(`${BASE}/api/commitments`)).json()) as any[]).map((c) => c.customer_name))];
  const leaked = names.filter((n) => n && pubText.includes(n));
  check('public page shows no customer names', leaked.length === 0, leaked.join(', '));
  check('public page carries the demo badge', await pub.locator('[data-testid="saakh-demo-badge"]').isVisible());
  await pub.locator('[data-voice="saakh-pub-mr"]').click();
  check('visitor language switch works (mr)', (await pub.locator('[data-testid="saakh-report"]').getAttribute('data-lang')) === 'mr');

  console.log('\n[5] "link band karo" closes it; "print karo" prints');
  await say(page, 'link band karo');
  await pub.reload();
  await pub.waitForSelector('[data-testid="saakh-public-error"]', { timeout: 10000 });
  check('closed link shows SAAKH_EXPIRED', (await pub.locator('[data-testid="saakh-public-error"]').getAttribute('data-code')) === 'SAAKH_EXPIRED');
  await say(page, 'print karo', 1500);
  check('print view opened', (await page.evaluate(() => (window as any).__printCalls)) === 1);

  console.log('\n[6] The real server has no demo badge');
  const real = await ctx.newPage();
  await real.goto(REAL).catch(() => {});
  await real.waitForTimeout(1500);
  check('no demo badge on the real database', (await real.locator('[data-testid="demo-badge"]').count()) === 0);

  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll Saakh checks passed');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
