// Smart Cut "Print pages": the tab shows the pattern pieces (Front, Back, Sleeve) on the A4 sheets at real scale, each
// sheet numbered, the 5 cm test square, the cut/stitch/fold/grain legend, and a Print button that prints those sheets.
// Own test server only (BASE_URL), never 4000/4100. No key needed.
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
let failures = 0;
const check = (n: string, ok: boolean, d = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) failures++; };

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await p.addInitScript(() => { (window as any).__printed = 0; (window as any).print = () => { (window as any).__printed++; (window as any).__printPages = document.querySelectorAll('.sc-print-page').length; }; });
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  await p.fill('[data-voice="typed-command-input"]', 'smart cut kholo'); await p.keyboard.press('Enter'); await p.waitForTimeout(2000);
  await p.locator('[data-voice="cut-view-print"]').click(); await p.waitForTimeout(600);
  const prev = p.locator('[data-testid="cut-print-preview"]');
  const text = await prev.innerText();
  const svgText = await prev.locator('svg').first().evaluate((s) => s.textContent || '');
  const pages = await prev.locator('[data-testid="cut-print-page"]').count();
  check('A4 sheets drawn, each numbered', pages > 1 && new RegExp(`1/${pages}`).test(svgText) && new RegExp(`${pages}/${pages}`).test(svgText), `${pages} sheets`);
  check('the pieces are on the sheets with their names (Front, Back, Sleeve)', /front/i.test(svgText) && /back/i.test(svgText) && /sleeve/i.test(svgText), svgText.slice(0, 120));
  check('cut and stitch lines drawn', (await prev.locator('svg path').count()) >= 6);
  check('the 5 cm test square', /5 cm × 5 cm/.test(svgText));
  check('legend: cut, stitch, fold, grain, test square', (await p.locator('[data-testid="cut-print-legend"] li').count()) === 5 && /cut line/.test(text) && /stitch line/.test(text) && /fold/.test(text) && /grain/.test(text));
  await p.locator('[data-voice="cut-print-tab"]').click(); await p.waitForTimeout(400);
  check('Print prints the same sheets (window.print with the print pages)', await p.evaluate(() => (window as any).__printed === 1 && (window as any).__printPages > 1), String(await p.evaluate(() => (window as any).__printPages)));
  await b.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll Smart Cut print checks passed');
  process.exit(failures ? 1 : 0);
})();
