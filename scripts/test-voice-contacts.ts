import { useBrainMode } from './lib/brainMode.js';
// Phone contacts by voice (Settings): add with a read-back + "haan", remove with "haan". Own server only (BASE_URL).
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
let failures = 0;
const check = (n: string, ok: boolean, d = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) failures++; };
const contacts = async () => ((await (await fetch(`${BASE}/api/contacts`)).json()).contacts || []) as any[];
(async () => {
  await useBrainMode(BASE, 'classic'); // set the mode this suite needs (never rely on an earlier suite)
  // a fake mic: in the default Gemini-only mode the Live session needs one (headless has none, so Live never connects)
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }); const page = await (await b.newContext()).newPage();
  await page.addInitScript(() => { (window as any).__zubaanSpokenLog = []; });
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  // each line waits for her next spoken line (Gemini answers in about 1-3 s), then a moment for the save to land
  const spoken = async () => (await page.evaluate(() => ((window as any).__zubaanSpokenLog || []).length)) as number;
  const say = async (t: string) => {
    const n = await spoken();
    await page.evaluate((x) => (window as any).__zubaanRecognizer.feedFinal(x, 0.95), t);
    for (let i = 0; i < 100 && (await spoken()) <= n; i++) await page.waitForTimeout(200);
    await page.waitForTimeout(1200);
  };
  const last = async () => (await page.evaluate(() => ((window as any).__zubaanSpokenLog || []).slice(-1)[0] || '')) as string;
  for (const c of (await contacts()).filter((c) => c.name === 'Testraju')) await fetch(`${BASE}/api/contacts/${c.id}/remove`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const before = (await contacts()).length;

  console.log('[1] add: read back first, nothing saved before "haan"');
  await say('Testraju supplier 98765 43210 contact jodo');
  check('read-back has the name, role and number from code', /Testraju, supplier, 98765 43210/.test(await last()), await last());
  check('form filled on Settings', (await page.locator('[data-voice="contact-name"]').inputValue().catch(() => '')) === 'Testraju');
  check('nothing saved yet', (await contacts()).length === before);
  await say('haan');
  check('saved after "haan"', (await contacts()).some((c) => c.name === 'Testraju'));

  console.log('[2] remove: asks first, removed after "haan"; "nahi" cancels');
  await say('Testraju ka contact hatao');
  await say('nahi');
  check('"nahi" keeps it', (await contacts()).some((c) => c.name === 'Testraju'));
  await say('Testraju ka contact hatao');
  await say('haan');
  check('removed after "haan"', !(await contacts()).some((c) => c.name === 'Testraju'));
  await b.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll contact voice checks passed');
  process.exit(failures ? 1 : 0);
})();
