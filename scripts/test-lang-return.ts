// Language always returns cleanly to English: en → kn → en (the dropdown) → refresh → 5 features: no Kannada, no
// Devanagari and no common Roman Hindi on screen, and the saved app language is English.
// Own test server only (BASE_URL), never 4000/4100. No key needed.
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
let failures = 0;
const check = (n: string, ok: boolean, d = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) failures++; };
const ROMAN_HI = /\b(samaan|bheja nahi|kholo|karo|aapka|grahak|hisaab|rakam|baaqi|tareekh|chalu|dikhao|nahi mila|ho gaya)\b/i;

(async () => {
  const b = await chromium.launch();
  const page = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  const pickLang = async (v: string) => { await page.locator('[data-voice="global-lang"]:visible').first().selectOption(v).catch(() => {}); await page.waitForTimeout(1500); };
  await pickLang('kn-IN');
  check('Kannada is on after picking it', /[ಀ-೿]/.test(await page.locator('body').innerText()));
  await pickLang('en-IN');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  const cfg = await page.evaluate(() => fetch('/api/config').then((r) => r.json()));
  check('the saved app language is English', cfg.app_language === 'en-IN', cfg.app_language);
  const typed = async (t: string) => { await page.fill('[data-voice="typed-command-input"]', t); await page.keyboard.press('Enter'); await page.waitForTimeout(1500); };
  for (const [name, how] of [['home', ''], ['Smart Cut', 'smart cut kholo'], ['Picture Bill', 'picture bill kholo'], ['Access', 'access kholo'], ['Settings', '']] as const) {
    if (name === 'Settings') await page.locator('[data-voice="nav-settings"]:visible').first().click().catch(() => {});
    else if (how) await typed(how);
    await page.waitForTimeout(600);
    // the language picker lists each language in its own script on purpose: left out
    const text = (await page.evaluate(() => { const c = document.body.cloneNode(true) as HTMLElement; c.querySelectorAll('select, [data-lang-native]').forEach((s) => s.remove()); /* customer-facing previews are in the customer's language */ document.body.appendChild(c); c.style.position = 'absolute'; const t = c.innerText; c.remove(); return t; })).replace(/\s+/g, ' ');
    const bad = (text.match(/[ಀ-೿ऀ-ॿ]+/g) || []).slice(0, 4);
    const roman = text.match(ROMAN_HI);
    check(`${name}: English only`, bad.length === 0 && !roman, [...bad, roman?.[0] || ''].filter(Boolean).join(' | '));
  }
  await b.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll language-return checks passed');
  process.exit(failures ? 1 : 0);
})();
