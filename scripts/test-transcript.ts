// The conversation transcript (BUG 2): one ordered transcript per session from Gemini Live's input/output transcription,
// one line per turn (no duplicates), the 2-line caption strip and the full drawer with speaker + language tag, history
// kept across page changes, and an unclear reply to a waiting write ("next phone") shows "I heard" + big Haan/Nahi and
// is never taken as yes. Needs the Gemini key (default Gemini-only mode). Own test server only (BASE_URL), never 4000/4100.
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
let failures = 0;
const check = (n: string, ok: boolean, d = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) failures++; };

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const page = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await page.addInitScript(() => { try { localStorage.setItem('zubaan.lang', 'en-IN'); } catch { /* */ } });
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  const tr = async () => (await page.evaluate(() => (window as any).__zubaanTranscript || [])) as Array<{ who: string; text: string; lang: string; final: boolean }>;
  const say = (t: string) => page.evaluate((x) => (window as any).__zubaanRecognizer.feedFinal(x, 0.95), t);

  console.log('[1] a write: the owner line and her read-back, each once');
  await say('Gupta ji 2000 ka, 500 advance');
  await page.locator('[data-voice="confirm-yes"]:visible').first().waitFor({ timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(2500);
  let t = await tr();
  const owner = t.filter((l) => l.who === 'owner' && /gupta/i.test(l.text));
  check('the owner line is in the transcript once', owner.length === 1, JSON.stringify(t.map((l) => `${l.who}:${l.text.slice(0, 30)}`)));
  check('Zubaan has a line after it', t.findIndex((l) => l.who === 'zubaan') > t.findIndex((l) => l.who === 'owner'));
  check('every line has a language tag', t.every((l) => Boolean(l.lang)), t.map((l) => l.lang).join(','));
  check('the caption strip shows at most 2 lines with the speaker', await page.locator('[data-testid="caption-strip"] p').count().then((n) => n >= 1 && n <= 2));

  console.log('[2] an unclear reply: "I heard" + big Haan/Nahi; never taken as yes');
  const pendingBefore = await page.evaluate(() => fetch('/api/proposals/pending').then((r) => r.json()).catch(() => null));
  await say('next phone');
  const shown = await page.locator('[data-testid="unclear-heard"]').waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
  check('"I heard: next phone" is shown', shown && /next phone/i.test(await page.locator('[data-testid="unclear-heard"]').innerText().catch(() => '')));
  check('big Haan and Nahi buttons', (await page.locator('[data-voice="heard-yes"]:visible').count()) === 1 && (await page.locator('[data-voice="heard-no"]:visible').count()) === 1);
  const pendingAfter = await page.evaluate(() => fetch('/api/proposals/pending').then((r) => r.json()).catch(() => null));
  check('the write still waits (not saved)', JSON.stringify(pendingAfter?.proposal?.id ?? pendingAfter?.id ?? 'x') === JSON.stringify(pendingBefore?.proposal?.id ?? pendingBefore?.id ?? 'x') && (await page.locator('[data-voice="confirm-yes"]:visible').count()) > 0);
  await page.locator('[data-voice="heard-no"]').click().catch(() => {});
  await page.waitForTimeout(1200);
  check('Nahi cancels it', (await page.locator('[data-voice="confirm-yes"]:visible').count()) === 0);

  console.log('[3] the history survives a page change and the drawer shows every turn');
  const n = (await tr()).length;
  await page.goto(BASE + '/command', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.locator('[data-voice="transcript-toggle"]').first().click().catch(() => {});
  const items = await page.locator('[data-testid="transcript-drawer"] li[data-who]').count();
  check('after a page change the drawer has every line', items === n && n >= 3, `${items} of ${n}`);
  await b.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll transcript checks passed');
  process.exit(failures ? 1 : 0);
})();
