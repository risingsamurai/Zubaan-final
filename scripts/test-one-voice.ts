// One voice + access modes that stay off: in gemini_only the browser voice (speechSynthesis) never speaks; the access
// modes are mutually exclusive; Deaf Mode on → off → refresh → 3 features: no big subtitles, no browser voice.
// Own test server only (BASE_URL), never 4000/4100. No key needed.
import { chromium, type Page } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
let failures = 0;
const check = (n: string, ok: boolean, d = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) failures++; };
const spoken = (p: Page) => p.evaluate(() => Number(sessionStorage.getItem('synthSpoke') || 0)) as Promise<number>;

(async () => {
  const b = await chromium.launch();
  const page = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await page.addInitScript(() => {
    const k = 'synthSpoke';
    try { const s = window.speechSynthesis; const orig = s.speak.bind(s); s.speak = (u: SpeechSynthesisUtterance) => { sessionStorage.setItem(k, String(Number(sessionStorage.getItem(k) || 0) + 1)); orig(u); }; } catch { /* */ }
  });
  const typed = async (t: string) => { await page.fill('[data-voice="typed-command-input"]', t); await page.keyboard.press('Enter'); await page.waitForTimeout(1500); };
  // a line Zubaan says: the big captions show it only while Deaf Mode is on
  const cap = () => page.evaluate(() => window.dispatchEvent(new CustomEvent('zubaan:caption', { detail: { who: 'zubaan', text: 'Order saved.' } }))).then(() => page.waitForTimeout(300));
  const access = () => page.evaluate(() => JSON.parse(localStorage.getItem('zubaan.access.v1') || '{}'));
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  console.log('[1] Deaf Mode on, then Blindfold on: only one mode');
  await typed('deaf mode chalu karo'); await cap();
  check('Deaf Mode on shows the big captions', (await page.locator('[data-testid="caption-layer"]').count()) === 1, JSON.stringify(await access()));
  await typed('blindfold mode chalu karo');
  await cap();
  const st = await access();
  check('Blindfold on turns Deaf Mode off', st.blindfold === true && st.deaf !== true, JSON.stringify(st));
  check('no big captions once Deaf Mode is off', (await page.locator('[data-testid="caption-layer"]').count()) === 0);
  await typed('blindfold mode band karo');

  console.log('[2] Deaf on → off → refresh → 3 features');
  await typed('deaf mode chalu karo');
  await typed('deaf mode band karo');
  check('the saved setting is removed', await page.evaluate(() => localStorage.getItem('zubaan.access.v1')) === null, String(await page.evaluate(() => localStorage.getItem('zubaan.access.v1'))));
  await page.reload({ waitUntil: 'networkidle' });
  for (const t of ['smart cut kholo', 'picture bill kholo', 'access kholo']) {
    await typed(t); await cap();
    check(`"${t}": no big subtitles`, (await page.locator('[data-testid="caption-layer"]').count()) === 0);
  }
  check('the browser voice never spoke (gemini_only)', (await spoken(page)) === 0, String(await spoken(page)));
  await b.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll one-voice checks passed');
  process.exit(failures ? 1 : 0);
})();
