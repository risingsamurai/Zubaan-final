// Head Control: the panel has the sensitivity slider (default low, saved), and Head Control off removes it.
// The nod / shake / calm-cursor logic is unit-tested in shared/headNod.test.ts (a real face is needed for the camera).
// Own test server only (BASE_URL), never 4000/4100. No key needed.
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
let failures = 0;
const check = (n: string, ok: boolean, d = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) failures++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  const typed = async (t: string) => { await p.fill('[data-voice="typed-command-input"]', t); await p.keyboard.press('Enter'); await p.waitForTimeout(1500); };
  await typed('head control chalu karo');
  const slider = p.locator('[data-voice="hc-sensitivity"]');
  check('the sensitivity slider is in the Head Control panel', (await slider.count()) === 1);
  check('default is low (0.6)', Number(await slider.inputValue().catch(() => '0')) === 0.6, await slider.inputValue().catch(() => ''));
  await slider.fill('1');
  await p.reload({ waitUntil: 'networkidle' });
  check('the setting is kept', Number(await p.locator('[data-voice="hc-sensitivity"]').inputValue().catch(() => '0')) === 1);
  await p.locator('[data-voice="hc-stop"]').click(); await p.waitForTimeout(500);
  check('Head Control off removes the panel', (await p.locator('[data-testid="hc-panel"]').count()) === 0);
  await b.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll Head Control checks passed');
  process.exit(failures ? 1 : 0);
})();
