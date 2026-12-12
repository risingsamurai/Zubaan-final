// scripts/test-language.ts — whole-app language switch by voice (en -> hi -> kn -> mr -> en), and
// Anuvaad with a MOCKED translation endpoint (page.route; no Gemini call, no key used).
// Needs the server running (default http://localhost:4000, or BASE_URL=...).
import { chromium, type Page } from 'playwright';
import { voiceAck, tx } from '../shared/index.js';

const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}
async function say(page: Page, text: string, waitMs = 1500) {
  await page.evaluate((t) => (window as any).__zubaanRecognizer?.feedFinal(t, 0.95), text);
  await page.waitForTimeout(waitMs);
}
const spoken = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).__zubaanSpokenLog || []);
const heroText = (page: Page) => page.locator('main').first().innerText();
const HOME_LINE = 'Order, risk, bhugtaan aur customer ka jawab, sab awaaz se.'; // Home subtitle (the old hero line is gone)

async function main() {
  await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'classic' }) });
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
    .catch(() => chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }));
  const ctx = await browser.newContext({ permissions: ['microphone'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
  await page.goto(BASE);
  await page.evaluate(() => localStorage.removeItem('zubaan.lang'));
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  await page.evaluate(() => { (window as any).__zubaanSpokenLog = []; });

  console.log('\n[1] en -> hi -> kn -> mr -> en, each by a phrase in a different language');
  const steps: Array<[string, string, string]> = [
    ['switch to english', 'en-IN', 'en'],
    ['हिंदी में बात करो', 'hi-IN', 'hi'],
    ['ಕನ್ನಡದಲ್ಲಿ ಮಾತಾಡು', 'kn-IN', 'kn'],
    ['मराठीत बोला', 'mr-IN', 'mr'],
    ['english mein karo', 'en-IN', 'en'],
  ];
  for (const [phrase, code, short] of steps) {
    await say(page, phrase);
    const hero = await heroText(page);
    check(`"${phrase}" -> screen text in ${short}`, hero.includes(tx(HOME_LINE, short)), tx(HOME_LINE, short));
    const rec = await page.evaluate(() => (window as any).__zubaanRecognizer?.getLanguage?.());
    check(`  recognizer (STT) is ${code}`, rec === code, rec);
    const saved = await page.evaluate(() => localStorage.getItem('zubaan.lang'));
    check(`  choice saved (${code})`, saved === code, String(saved));
    const lines = await spoken(page);
    check(`  confirmation spoken in ${short}`, lines[lines.length - 1] === voiceAck(short, 'langSwitched'), lines[lines.length - 1]);
  }

  console.log('\n[2] Missing voice: a notice, never Hindi spoken in its place');
  await say(page, 'ಕನ್ನಡದಲ್ಲಿ ಮಾತಾಡು', 2500);
  const voices = await page.evaluate(() => speechSynthesis.getVoices().filter((v) => v.lang.startsWith('kn')).length);
  if (voices === 0) {
    const banner = await page.locator('div.fixed', { hasText: voiceAck('kn', 'langSwitched') }).first().innerText().catch(() => '');
    check('no kn voice on this browser -> on-screen notice with the Kannada line', banner.includes(voiceAck('kn', 'langSwitched')), banner.slice(0, 80));
    const lastVoice = await page.evaluate(() => (window as any).__zubaanLastVoice || '');
    check('nothing was spoken with a Hindi voice instead', !/hi[-_]IN|hindi|हिन्दी/i.test(lastVoice), lastVoice || '(none)');
  } else {
    console.log('  · this browser has a kn voice; the missing-voice notice is not exercised here');
  }

  console.log('\n[3] Reload keeps the language');
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  check('after reload the screen is still Kannada', (await heroText(page)).includes(tx(HOME_LINE, 'kn')));
  check('after reload the recognizer is still kn-IN', (await page.evaluate(() => (window as any).__zubaanRecognizer?.getLanguage?.())) === 'kn-IN');

  console.log('\n[4] Gemini gets the new language (request intercepted, not sent)');
  await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'gemini' }) });
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  let sentLanguage: string | null = null;
  await page.route('**/api/brain/plan', async (r) => {
    sentLanguage = JSON.parse(r.request().postData() || '{}')?.context?.language ?? null;
    await r.fulfill({ json: { mode: 'not_understood', reply: 'x', hint: 'y' } });
  });
  // (Shop questions like "Sharma ji ka balance" are now answered locally by Ask your shop, so use a brain-only phrase)
  await say(page, 'Sharma ji ke order ki photo dikhao', 2000);
  check('brain request carries ui language kn-IN', sentLanguage === 'kn-IN', String(sentLanguage));
  await page.unroute('**/api/brain/plan');
  await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: 'classic' }) });

  console.log('\n[5] Not understood: says so and suggests two commands');
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
  await say(page, 'english mein karo');
  await page.evaluate(() => { (window as any).__zubaanSpokenLog = []; });
  await say(page, 'blorp fizzle wumpus', 2500);
  const nu = (await spoken(page)).join(' | ');
  check('reply says it was not understood, with two example commands', /didn't understand/i.test(nu) && /Try: .+ or .+/.test(nu), nu.slice(0, 120));

  console.log('\n[6] Anuvaad by voice, translation mocked');
  await page.route('**/api/anuvaad', async (r) => {
    const b = JSON.parse(r.request().postData() || '{}');
    const translation = b.to === 'kn' ? 'ಬ್ಲೌಸ್ 1200 ರೂಪಾಯಿ, ಶುಕ್ರವಾರ' : 'Blouse 1200 rupees, Friday';
    await r.fulfill({ json: { translation, from: b.from, to: b.to, check: { numbers: [1200], missingNumbers: [], dates: ['2026-12-11'], ok: true }, model: 'mock' } });
  });
  await say(page, 'Anuvaad kholo', 1500);
  check('Anuvaad screen opened by voice', (await page.locator('[data-testid="anuvaad"]').count()) === 1);
  check('Anuvaad help card shown', (await page.locator('[data-testid="help-card"][data-screen="anuvaad"]').count()) === 1);
  await say(page, 'grahak ki bhasha kannada', 1500);
  check('customer language set to Kannada by voice', (await page.locator('[data-voice="av-theirs-kn"][aria-selected="true"]').count()) === 1);
  check('…without switching the whole app language', (await page.evaluate(() => localStorage.getItem('zubaan.lang'))) === 'en-IN');
  await say(page, 'anuvaad shuru karo', 1500);
  check('Anuvaad started by voice', (await page.locator('[data-testid="av-turn"]').count()) === 1);
  await page.evaluate(() => { (window as any).__zubaanSpokenLog = []; });
  await say(page, 'blouse 1200 ka friday tak', 3000);
  check('owner line shown', (await page.locator('[data-testid="av-said"]').first().innerText()).includes('blouse 1200'));
  check('translation shown side by side', (await page.locator('[data-testid="av-translation"]').first().innerText()).includes('ಬ್ಲೌಸ್'));
  check('amount check shown', (await page.locator('[data-testid="av-check-ok"]').count()) === 1);
  check('translation spoken', (await spoken(page)).some((s) => s.includes('ಬ್ಲೌಸ್')));
  check('turn passed to the customer', (await page.locator('[data-testid="av-turn"]').getAttribute('data-side')) === 'theirs');
  check('recognizer now listens in Kannada', (await page.evaluate(() => (window as any).__zubaanRecognizer?.getLanguage?.())) === 'kn-IN');
  await say(page, 'anuvaad band karo', 1500);
  check('"anuvaad band karo" stops it', (await page.locator('[data-voice="av-start"]').count()) === 1);
  check('recognizer back to the owner language', (await page.evaluate(() => (window as any).__zubaanRecognizer?.getLanguage?.())) === 'en-IN');

  console.log('\n[7] Anuvaad offline: clear message, no fake translation');
  await page.unroute('**/api/anuvaad');
  await page.route('**/api/anuvaad', (r) => r.fulfill({ status: 503, json: { error: 'ANUVAAD_OFFLINE', message: 'x', next_step: 'y' } }));
  await say(page, 'anuvaad shuru karo', 1200);
  await say(page, 'namaste', 2000);
  check('offline message shown', (await page.locator('[data-testid="av-error"]').last().innerText()).includes(tx('Anuvaad ke liye Gemini chahiye; server par Gemini key nahi hai. Kuch anuvaad nahi hua.', 'en')));
  await say(page, 'anuvaad band karo', 800);

  await page.evaluate(() => localStorage.removeItem('zubaan.lang'));
  await browser.close();
  console.log(failures === 0 ? '\n✓ LANGUAGE PASSED' : `\n✗ LANGUAGE: ${failures} failure(s)`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
