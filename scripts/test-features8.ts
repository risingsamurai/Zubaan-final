// scripts/test-features8.ts — the 8 new features in Chromium on their own port (4507, temp copy of the demo DB; never
// 4000/4100), with Chromium's fake camera and microphone standing in for the laptop's:
//   Smart Cut, Design Lock (+ the customer's /d/<token> page), Picture Bill (+ the customer link), Blindfold Mode,
//   Deaf Mode, Sign Speak, Head Control, No-Text Mode, the Command Center orbs, and the home rows.
// Each is opened the way the owner would: typed into Zubaan Command, spoken (the test recogniser), or tapped.
// Checks page errors, failed API calls, sideways overflow, and that the orbs do not cover the robot or the feature nodes.
// SHOTS=1 writes docs/screens/f8-*.png.
import { chromium, type Page, type Browser } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { startApp, root } from './zb-harness.js';

const PORT = Number(process.env.PORT || 4507);
let pass = 0; let fail = 0; const problems: string[] = [];
const ok = (c: boolean, m: string) => { if (c) { pass++; console.log(`  ✓ ${m}`); } else { fail++; problems.push(m); console.log(`  ✗ ${m}`); } };
const SHOTS = !!process.env.SHOTS;
const shotDir = path.join(root, 'docs', 'screens');
const shot = async (page: Page, name: string) => { if (SHOTS) { fs.mkdirSync(shotDir, { recursive: true }); await page.screenshot({ path: path.join(shotDir, `f8-${name}.png`) }); } };
// expected "errors": no AI key in the test server (note reading, translation), speech engines missing in headless
const EXPECTED_API = /\/api\/(access\/note|anuvaad|voice|live|command\/token|tts)/;
const SKIP_CONSOLE = [/Failed to load resource/i, /favicon/i, /net::ERR_/i, /Gemini|live token|LIVE_|voice token/i, /WebSocket/i, /speechSynthesis|SpeechRecognition/i, /INFO: Created TensorFlow|XNNPACK|gl_context|OpenGL|WebGL|GPU|Graph successfully|landmark_projection|inference_feedback/i];

async function launch(): Promise<Browser> {
  const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
  try { return await chromium.launch({ args }); } catch {
    return chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: [...args, '--no-sandbox'] });
  }
}

function watch(page: Page, base: string) {
  const errs: string[] = []; const bad: string[] = [];
  page.on('pageerror', (e) => errs.push(`pageerror: ${String(e).slice(0, 160)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !SKIP_CONSOLE.some((re) => re.test(m.text()))) errs.push(`console: ${m.text().slice(0, 160)}`); });
  page.on('response', (r) => { const u = r.url(); if (u.includes('/api/') && r.status() >= 400 && !EXPECTED_API.test(u)) bad.push(`${r.status()} ${u.replace(base, '')}`); });
  return { errs, bad };
}

async function typed(page: Page, text: string, waitFor?: string) {
  const input = page.locator('[data-voice="typed-command-input"]');
  if (!(await input.isVisible().catch(() => false))) await page.keyboard.press('Control+Shift+D').catch(() => undefined);
  await input.fill(text); await input.press('Enter');
  if (waitFor) await page.waitForSelector(waitFor, { timeout: 15000 }).catch(() => undefined);
  await page.waitForTimeout(700);
}
async function spoken(page: Page, text: string, waitMs = 1500) {
  await page.evaluate((t) => (window as any).__zubaanRecognizer?.feedFinal(t, 0.95), text);
  await page.waitForTimeout(waitMs);
}
async function home(page: Page, base: string) {
  await page.goto(base);
  await page.waitForSelector('[data-testid="home-feature-row"]', { timeout: 30000 });
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function main() {
  const app = await startApp(PORT);
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, permissions: ['camera', 'microphone'], deviceScaleFactor: SHOTS ? 2 : 1 });
    await ctx.addInitScript(() => { (window as any).__name = (f: unknown) => f; });
    await ctx.addInitScript(() => {
      try { localStorage.setItem('zubaan.lang', 'en-IN'); for (const k of ['home', 'command', 'smart-cut', 'design-lock', 'picture-bill', 'access', 'blindfold', 'deaf-mode', 'sign-speak']) localStorage.setItem(`zubaan.help.seen.${k}`, '1'); } catch { /* */ }
      (window as any).__printed = [];
      window.print = () => { (window as any).__printed.push(document.querySelectorAll('.sc-print-page').length); };
    });
    const page = await ctx.newPage();
    const { errs, bad } = watch(page, app.base);
    const clean = (label: string) => { ok(errs.length === 0, `${label}: no page/console errors ${errs.slice(0, 2).join(' | ')}`); ok(bad.length === 0, `${label}: no failed API calls ${bad.slice(0, 3).join(' ')}`); errs.length = 0; bad.length = 0; };

    // ── Home rows ──────────────────────────────────────────────────────────────────────────────────────────────────
    console.log('Home');
    await home(page, app.base);
    const rows = await page.locator('[data-testid="home-feature-row"]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-feature'), st: e.getAttribute('data-status') })));
    for (const id of ['smart-cut', 'design-lock', 'picture-bill', 'blindfold', 'deaf-mode', 'sign-speak', 'head-control', 'no-text']) ok(rows.some((r) => r.id === id && r.st === 'working'), `home row ${id} is there and working`);
    clean('home');

    // ── Smart Cut ──────────────────────────────────────────────────────────────────────────────────────────────────
    console.log('Smart Cut');
    await typed(page, 'smart cut blouse bust 36 waist 30 length 15', '[data-testid="smart-cut"]');
    ok(await page.locator('[data-testid="smart-cut"]').isVisible(), 'typed "smart cut blouse bust 36…" opens Smart Cut');
    ok((await page.locator('[data-testid="cut-m-bust"]').inputValue().catch(() => '')) === '36', 'the bust from the command is filled (36)');
    ok((await page.locator('[data-testid="cut-m-waist"]').inputValue().catch(() => '')) === '30', 'the waist from the command is filled (30)');
    const buy = await page.locator('[data-testid="cut-buy"]').innerText().catch(() => '');
    ok(/\d+(\.\d+)?\s*m/.test(buy), `"Buy X m" is shown (${buy.replace(/\s+/g, ' ').slice(0, 40)})`);
    ok(await page.locator('[data-testid="cut-pattern"] svg').count() > 0, 'the pattern is drawn');
    await page.locator('[data-testid="cut-width-36"]').click(); await page.waitForTimeout(250);
    const buy90 = await page.locator('[data-testid="cut-buy"]').innerText().catch(() => '');
    await page.locator('[data-testid="cut-width-58"]').click(); await page.waitForTimeout(250);
    const buy140 = await page.locator('[data-testid="cut-buy"]').innerText().catch(() => '');
    const metres = (s: string) => Number((s.match(/(\d+(?:\.\d+)?)\s*m/) || [])[1] || 0);
    ok(metres(buy90) > metres(buy140) && metres(buy140) > 0 && /36/.test(buy90) && /58/.test(buy140), `36-inch cloth needs more than 58-inch cloth (${metres(buy90)} m vs ${metres(buy140)} m)`);
    await page.locator('[data-testid="cut-width-44"]').click(); await page.waitForTimeout(250);
    await page.locator('[data-testid="cut-view-layout"]').click(); await page.waitForTimeout(250);
    ok(await page.locator('[data-testid="cut-layout"] svg').isVisible().catch(() => false), 'the cloth layout is drawn');
    await page.locator('[data-testid="cut-view-print"]').click(); await page.waitForTimeout(250);
    ok(await page.locator('[data-testid="cut-print-preview"]').isVisible().catch(() => false), 'the A4 tile preview is shown');
    await shot(page, 'smart-cut');
    await page.locator('[data-testid="cut-print"]').click(); await page.waitForTimeout(600);
    const printed = await page.evaluate(() => (window as any).__printed as number[]);
    ok(printed.length === 1 && printed[0] >= 2, `Print sends the full-size A4 sheets to the printer (${printed[0] ?? 0} sheets)`);
    const sheet = await page.evaluate(() => { const s = document.querySelector('.sc-print-page svg'); return s ? { w: s.getAttribute('width'), h: s.getAttribute('height'), sq: !!document.querySelector('[data-testid="cut-test-square"], .sc-test-square') } : null; });
    ok(!!sheet && sheet.w === '190mm' && sheet.h === '277mm', `each sheet is drawn at 190 × 277 mm, i.e. 1:1 on A4 (${sheet?.w} × ${sheet?.h})`);
    await page.waitForTimeout(1600);
    ok(await page.evaluate(() => !document.body.classList.contains('zb-print-cut') && !document.querySelector('.sc-print-page')), 'the print sheets are removed after printing');
    await page.locator('[data-testid="cut-garment-kurta"]').click(); await page.waitForTimeout(300);
    ok(await page.locator('[data-testid="cut-m-hip"]').isVisible().catch(() => false), 'Kurta asks for the hip');
    ok(await sideways(page) <= 1, 'Smart Cut: nothing cut off sideways');
    clean('Smart Cut');

    // ── Design Lock ────────────────────────────────────────────────────────────────────────────────────────────────
    console.log('Design Lock');
    await home(page, app.base);
    await typed(page, 'design lock boat neck puff sleeves', '[data-testid="design-lock"]');
    ok(await page.locator('[data-testid="design-lock"]').isVisible(), 'typed "design lock boat neck puff sleeves" opens Design Lock');
    await page.waitForSelector('[data-testid="dl-sketches"] svg', { timeout: 10000 }).catch(() => undefined);
    ok(await page.locator('[data-testid="dl-sketches"] svg').count() >= 2, 'front and back sketches are drawn');
    const lines = await page.locator('[data-testid="dl-lines"]').innerText().catch(() => '');
    ok(/boat/i.test(lines) && /puff/i.test(lines), `the design reads back "boat neck" and "puff sleeves" (${lines.replace(/\s+/g, ' ').slice(0, 80)})`);
    await shot(page, 'design-lock');
    const cust = page.locator('[data-testid="dl-customer"]');
    if (await cust.isVisible().catch(() => false)) {
      const tag = await cust.evaluate((e) => e.tagName);
      if (tag === 'SELECT') { const v = await cust.locator('option').nth(1).getAttribute('value').catch(() => null); if (v) await cust.selectOption(v); }
      else await cust.fill('Sunita');
    }
    await page.locator('[data-testid="dl-send"]').click();
    const yes = page.locator('button[data-voice="confirm-yes"]').last();
    await yes.waitFor({ state: 'visible', timeout: 10000 }).catch(() => undefined);
    ok(await yes.isVisible().catch(() => false), 'Send asks for the owner\'s yes first (nothing saved yet)');
    const before = (await (await fetch(`${app.base}/api/design-locks`)).json()) as any;
    const n0 = (before.locks || before.items || before || []).length ?? 0;
    await yes.click(); await page.waitForTimeout(1500);
    const after = (await (await fetch(`${app.base}/api/design-locks`)).json()) as any;
    const locks = (after.locks || after.items || after || []) as any[];
    ok(locks.length === n0 + 1, `the yes saves one design lock (${n0} → ${locks.length})`);
    const lock = locks[0];
    ok(!!lock?.spec_hash && /^[0-9a-f]{64}$/.test(lock.spec_hash), 'the design has a SHA-256 fingerprint');
    const link = (await (await fetch(`${app.base}/api/design-locks/${lock?.id}/link`)).json()) as any;
    ok(!!link.link && link.link.startsWith('https://demo-shop.example/d/'), `the customer link uses the public address, not localhost (${String(link.link).slice(0, 34)}…)`);
    ok(await page.locator('[data-testid="dl-row"]').count() >= 1, 'the lock shows in the list');
    // the customer's phone
    const phone = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 });
    const cp = await phone.newPage(); const cw = watch(cp, app.base);
    await cp.goto(`${app.base}/d/${link.token}`);
    await cp.waitForSelector('[data-testid="dlink-page"]', { timeout: 15000 }).catch(() => undefined);
    ok(await cp.locator('[data-testid="dlink-page"] svg').count() >= 2, 'the customer sees both sketches on their phone');
    await cp.locator('[data-voice="dlink-lang-hi"]').click().catch(() => undefined); await cp.waitForTimeout(200);
    ok(/[ऀ-ॿ]|Haan|haan/.test(await cp.locator('[data-testid="dlink-page"]').innerText()), 'the customer page switches to Hindi');
    await shot(cp, 'design-link-375');
    await cp.locator('[data-testid="dlink-approve"]').click();
    await cp.waitForSelector('[data-testid="dlink-done"]', { timeout: 10000 }).catch(() => undefined);
    const seal = await cp.locator('[data-testid="dlink-seal"]').innerText().catch(() => '');
    ok(/[0-9a-f]{16}/.test(seal), `the customer sees the seal after approving (${seal.trim().slice(0, 30)})`);
    ok((await cp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, 'customer page: nothing cut off sideways at 375');
    ok(cw.errs.length === 0 && cw.bad.length === 0, `customer page: no errors ${[...cw.errs, ...cw.bad].slice(0, 2).join(' | ')}`);
    const again = (await (await fetch(`${app.base}/api/design-link/${link.token}/decision`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: 'approve' }) })));
    ok(again.status >= 400, `a second answer on the same link is refused (${again.status})`);
    await phone.close();
    const st = (await (await fetch(`${app.base}/api/design-locks/${lock?.id}/status`)).json()) as any;
    ok(st.status === 'approved' && /^[0-9a-f]{64}$/.test(st.approval_hash || ''), 'the owner side shows the design approved, with the approval seal');
    await page.waitForTimeout(1200);
    ok(/approved/i.test(await page.locator('[data-testid="dl-list"]').innerText().catch(() => '')), 'the owner\'s list turns to Approved by itself');
    // one sentence: draw + send → only the read-back waits; nothing saved until the yes
    await home(page, app.base);
    const nBefore = (((await (await fetch(`${app.base}/api/design-locks`)).json()) as any).items || []).length;
    await typed(page, 'Design lock deep U back, Kavya ke liye, bhej do', 'button[data-voice="confirm-yes"]');
    ok(await page.locator('button[data-voice="confirm-yes"]').last().isVisible().catch(() => false), 'one sentence "…Kavya ke liye, bhej do" draws the design and asks for the yes');
    ok((((await (await fetch(`${app.base}/api/design-locks`)).json()) as any).items || []).length === nBefore, 'nothing is saved before the yes');
    await page.locator('button[data-voice="confirm-no"]').last().click().catch(() => undefined);
    await page.waitForTimeout(600);
    clean('Design Lock');

    // ── Picture Bill ───────────────────────────────────────────────────────────────────────────────────────────────
    console.log('Picture Bill');
    await home(page, app.base);
    await typed(page, 'picture bill dikhao', '[data-testid="picture-bill"]');
    ok(await page.locator('[data-testid="picture-bill"]').isVisible(), 'typed "picture bill dikhao" opens Picture Bill');
    const pick = page.locator('[data-testid="pb-pick"]');
    const opt = await pick.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
    if (opt.length) await pick.selectOption(opt[0]);
    await page.waitForSelector('[data-testid="pb-total"]', { timeout: 10000 }).catch(() => undefined);
    ok(await page.locator('[data-testid="pb-total"]').isVisible().catch(() => false), 'the bill is shown in pictures (total)');
    ok(await page.locator('[data-testid="pb-total"] svg, [data-testid="pb-total"] .mn-note, [data-testid="pb-total"] .mn-coin').count() > 0, 'the total is drawn as notes and coins');
    await page.locator('[data-testid="pb-lang-kn"]').click().catch(() => undefined); await page.waitForTimeout(300);
    ok(await page.locator('[data-testid="pb-lang-kn"][aria-pressed="true"]').count() === 1 && /[\u0C80-\u0CFF]/.test(await page.locator('[data-testid="picture-bill"]').innerText()), 'the customer language can be changed (Kannada labels)');
    await shot(page, 'picture-bill');
    ok(await sideways(page) <= 1, 'Picture Bill: nothing cut off sideways');
    clean('Picture Bill');
    // the customer link shows the picture bill too
    const toks = (await (await fetch(`${app.base}/api/commitments`)).json()) as any;
    const anyLink = ((toks.commitments || toks.items || toks || []) as any[]).find((c) => c.guest_token)?.guest_token || null;
    if (anyLink) {
      const g = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
      const gp = await g.newPage(); const gw = watch(gp, app.base);
      await gp.goto(`${app.base}/c/${anyLink}`); await gp.waitForTimeout(2500);
      ok(await gp.locator('[data-testid="guest-picture-bill"]').isVisible().catch(() => false), 'the customer link page shows the Picture Bill');
      ok(gw.errs.length === 0, `customer link page: no errors ${gw.errs.slice(0, 2).join(' | ')}`);
      await g.close();
    } else console.log('  · (no customer link endpoint found for a quick check; the guest page is covered by the smoke test)');

    // ── Deaf Mode ──────────────────────────────────────────────────────────────────────────────────────────────────
    console.log('Deaf Mode');
    await home(page, app.base);
    await typed(page, 'deaf mode chalu karo', '[data-testid="deaf-mode"]');
    ok(await page.locator('[data-testid="deaf-mode"]').isVisible(), 'typed "deaf mode chalu karo" opens Deaf Mode');
    ok(await page.evaluate(() => (document.documentElement.getAttribute('data-access') || '').includes('deaf')), 'Deaf Mode is switched on for the whole app');
    await page.locator('[data-testid="dm-type"]').fill('Your blouse is ready, please come at 5');
    await page.locator('[data-testid="dm-speak"]').click(); await page.waitForTimeout(1200);
    ok(/blouse is ready/i.test(await page.locator('[data-testid="dm-log"]').innerText().catch(() => '')), 'what the owner types is said aloud and kept in the log');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('zubaan:caption', { detail: { who: 'zubaan', text: 'Order saved for Sunita, 1200 rupees.' } })));
    await page.waitForTimeout(300);
    await home(page, app.base);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('zubaan:caption', { detail: { who: 'zubaan', text: 'Order saved for Sunita, 1200 rupees.' } })));
    await page.waitForTimeout(300);
    ok(await page.locator('[data-testid="caption-layer"]').isVisible().catch(() => false), 'big captions follow the owner to every screen');
    const capSize = await page.locator('[data-testid="caption-line"]').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize)).catch(() => 0);
    ok(capSize >= 22, `the captions are big (${capSize}px)`);
    await shot(page, 'caption-layer');
    await spoken(page, 'deaf mode band karo');
    ok(await page.evaluate(() => !(document.documentElement.getAttribute('data-access') || '').includes('deaf')), 'spoken "deaf mode band karo" switches it off');
    clean('Deaf Mode');

    // ── Blindfold Mode ─────────────────────────────────────────────────────────────────────────────────────────────
    console.log('Blindfold Mode');
    await home(page, app.base);
    await typed(page, 'blindfold mode chalu karo', '[data-testid="blindfold"]');
    ok(await page.locator('[data-testid="blindfold"]').isVisible(), 'typed "blindfold mode chalu karo" opens Blindfold Mode');
    ok(await page.evaluate(() => (document.documentElement.getAttribute('data-access') || '').includes('blindfold')), 'Blindfold Mode is on for the whole app');
    await page.locator('[data-testid="bf-camera"]').click();
    await page.waitForFunction(() => { const v = document.querySelector('[data-testid="bf-video"]') as HTMLVideoElement | null; return !!v && v.readyState >= 2 && v.videoWidth > 0; }, null, { timeout: 10000 }).catch(() => undefined);
    ok(await page.evaluate(() => { const v = document.querySelector('[data-testid="bf-video"]') as HTMLVideoElement | null; return !!v && v.videoWidth > 0; }), 'the laptop camera opens (fake camera in the test)');
    await page.locator('[data-testid="bf-scan"]').click(); await page.waitForTimeout(1500);
    const prob = await page.locator('[data-testid="bf-problem"], [data-testid="bf-result"]').first().innerText().catch(() => '');
    ok(/key|amount|read|say/i.test(prob), `with no AI key, a note photo gives a plain next step (${prob.replace(/\s+/g, ' ').slice(0, 60)})`);
    await shot(page, 'blindfold');
    await home(page, app.base);
    await typed(page, '365 ka bill, 500 diye, kitna wapas', '[data-testid="bf-change-result"]');
    const ch = await page.locator('[data-testid="bf-change-result"]').innerText().catch(() => '');
    ok(/135/.test(ch), `"365 bill, 500 given" → change 135 (${ch.replace(/\s+/g, ' ').slice(0, 60)})`);
    await page.locator('[data-testid="bf-mode"]').click(); await page.waitForTimeout(200);
    ok(await page.evaluate(() => !(document.documentElement.getAttribute('data-access') || '').includes('blindfold')), 'the mode button switches Blindfold Mode off');
    clean('Blindfold');

    // ── Sign Speak ─────────────────────────────────────────────────────────────────────────────────────────────────
    console.log('Sign Speak');
    await home(page, app.base);
    await typed(page, 'sign speak chalu karo', '[data-testid="sign-speak"]');
    ok(await page.locator('[data-testid="sign-speak"]').isVisible(), 'typed "sign speak chalu karo" opens Sign Speak');
    await page.waitForFunction(() => { const v = document.querySelector('[data-testid="ss-video"]') as HTMLVideoElement | null; return !!v && v.videoWidth > 0; }, null, { timeout: 15000 }).catch(() => undefined);
    ok(await page.evaluate(() => { const v = document.querySelector('[data-testid="ss-video"]') as HTMLVideoElement | null; return !!v && v.videoWidth > 0; }), 'the camera starts by itself from the command');
    await page.waitForFunction(() => /watching|looking|show|dikh/i.test(document.querySelector('[data-testid="ss-seen"]')?.textContent || ''), null, { timeout: 25000 }).catch(() => undefined);
    const seen = await page.locator('[data-testid="ss-seen"]').innerText().catch(() => '');
    const sprob = await page.locator('[data-testid="ss-problem"]').innerText().catch(() => '');
    ok(!sprob, `the hand model loads on this computer (${(sprob || seen).replace(/\s+/g, ' ').slice(0, 60)})`);
    await page.locator('[data-testid="ss-yes"]').click(); await page.waitForTimeout(300);
    ok((await page.locator('[data-testid="ss-said"]').innerText().catch(() => '')).trim().length > 0, 'the Yes sign button says "yes" aloud in the customer\'s language');
    await shot(page, 'sign-speak');
    await page.locator('[data-testid="ss-camera"]').click().catch(() => undefined);
    clean('Sign Speak');

    // ── Access hub: Head Control and No-Text Mode ──────────────────────────────────────────────────────────────────
    console.log('Head Control and No-Text Mode');
    await home(page, app.base);
    await typed(page, 'access kholo', '[data-testid="access"]');
    ok(await page.locator('[data-testid="access"]').isVisible(), 'typed "access kholo" opens the access screen');
    await shot(page, 'access');
    await page.locator('[data-testid="ax-mode-headcontrol"]').click();
    await page.waitForSelector('[data-testid="hc-panel"]', { timeout: 10000 }).catch(() => undefined);
    ok(await page.locator('[data-testid="hc-panel"]').isVisible().catch(() => false), 'Head Control shows its panel');
    await page.waitForTimeout(6000);
    const hst = await page.locator('[data-testid="hc-state"]').innerText().catch(() => '');
    ok(!/blocked|not allowed|could not|problem|error/i.test(hst), `the face model loads and the camera runs (${hst.replace(/\s+/g, ' ').slice(0, 60)})`);
    await page.locator('[data-testid="hc-stop"]').click();
    ok(!(await page.locator('[data-testid="hc-panel"]').isVisible().catch(() => false)), 'Stop turns Head Control off');
    await spoken(page, 'no text mode chalu karo');
    ok(await page.locator('[data-testid="nt-layer"]').isVisible().catch(() => false), 'spoken "no text mode chalu karo" shows the picture tiles');
    await shot(page, 'no-text');
    const closeBox = await page.locator('[data-testid="nt-close"]').boundingBox();
    ok(!!closeBox && closeBox.y + closeBox.height <= 768 && closeBox.y >= 0, `the picture menu fits the screen: Close is visible (${closeBox ? Math.round(closeBox.y + closeBox.height) : '?'} ≤ 768)`);
    const tile = page.locator('[data-testid^="nt-tile-"]').nth(1);
    await tile.click(); await page.waitForTimeout(600);
    ok(!(await page.locator('[data-testid="nt-layer"]').isVisible().catch(() => false)), 'a picture tile opens its screen');
    ok(await page.locator('[data-testid="nt-open"]').isVisible().catch(() => false), 'the picture button stays on the screen to come back');
    await page.locator('[data-testid="nt-open"]').click(); await page.waitForTimeout(300);
    await page.locator('[data-testid="nt-mode"]').click(); await page.waitForTimeout(300);
    ok(!(await page.locator('[data-testid="nt-open"]').isVisible().catch(() => false)), 'No-Text Mode turns off');
    clean('Access');

    // ── Command Center orbs ────────────────────────────────────────────────────────────────────────────────────────
    for (const [w, h] of [[1366, 768], [1920, 1080], [375, 812]] as const) {
      console.log(`Command Center ${w}×${h}`);
      const c2 = await browser.newContext({ viewport: { width: w, height: h }, permissions: ['camera', 'microphone'], deviceScaleFactor: SHOTS ? 2 : 1, ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) });
      await c2.addInitScript(() => { (window as any).__name = (f: unknown) => f; });
      await c2.addInitScript(() => { try { localStorage.setItem('zubaan.lang', 'en-IN'); localStorage.setItem('zubaan.help.seen.command', '1'); localStorage.setItem('zubaan.help.seen.home', '1'); } catch { /* */ } });
      const p2 = await c2.newPage(); const w2 = watch(p2, app.base);
      await p2.goto(app.base); await p2.waitForSelector('[data-testid="home-feature-row"]', { timeout: 30000 });
      const navCmd = p2.locator('[data-voice="nav-command"]').first();
      if (await navCmd.isVisible().catch(() => false)) await navCmd.click(); else await typed(p2, 'command kholo');
      await p2.waitForSelector('[data-testid="cmd-orb"]', { timeout: 15000 }).catch(() => undefined);
      await p2.waitForTimeout(900);
      const measure = () => p2.evaluate(() => {
        const r = (e: Element) => e.getBoundingClientRect();
        const orbs = [...document.querySelectorAll('[data-testid="cmd-orb"]')].map((e) => ({ id: (e as HTMLElement).dataset.orb, layout: (e as HTMLElement).dataset.layout, b: r(e.querySelector('.zc-orb-disc') || e), l: e.querySelector('.zc-orb-label') ? r(e.querySelector('.zc-orb-label')!) : null }));
        const feats = [...document.querySelectorAll('[data-testid="cmd-feature"]')].map((e) => r(e));
        const steps = [...document.querySelectorAll('[data-testid="cmd-orbit"]')].map((e) => r(e));
        const robotEl = document.querySelector('[data-testid="command-robot"] svg') || document.querySelector('[data-testid="command-robot"]');
        const robot = robotEl ? r(robotEl) : null;
        const hit = (a: DOMRect, b: DOMRect, pad = 0) => a.left < b.right - pad && b.left < a.right - pad && a.top < b.bottom - pad && b.top < a.bottom - pad;
        let orbOrb = 0, orbFeat = 0, orbRobot = 0, orbStep = 0, labelHit = 0, off = 0;
        for (let i = 0; i < orbs.length; i++) {
          const a = orbs[i].b;
          if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) off++;
          for (let j = 0; j < orbs.length; j++) {
            if (j > i && hit(a, orbs[j].b, 1)) orbOrb++;
            if (j !== i && orbs[i].l && hit(orbs[i].l!, orbs[j].b, 1)) labelHit++;
          }
          for (const f of feats) { if (hit(a, f, 1)) orbFeat++; if (orbs[i].l && hit(orbs[i].l!, f, 1)) orbFeat++; }
          for (const st of steps) if (hit(a, st, 1)) orbStep++;
          if (robot) { const cx = (robot.left + robot.right) / 2, cy = (robot.top + robot.bottom) / 2, rr = Math.min(robot.width, robot.height) / 2; const ox = (a.left + a.right) / 2, oy = (a.top + a.bottom) / 2; if (Math.hypot(ox - cx, oy - cy) < rr * 0.8 + a.width / 2 * 0.5) orbRobot++; }
        }
        return { n: orbs.length, ids: orbs.map((o) => o.id), layout: orbs[0]?.layout, orbOrb, orbFeat, orbRobot, orbStep, labelHit, off, feats: feats.length, steps: steps.length, side: document.documentElement.scrollWidth - innerWidth };
      });
      const geo = await measure();
      ok(geo.n === 8, `${w}: 8 new feature orbs around the robot (${geo.ids.join(', ')})`);
      await shot(p2, `command-${w}`);
      ok(geo.feats >= 16 || w < 500, `${w}: the 16 existing feature nodes are still there (${geo.feats})`);
      ok(geo.orbOrb === 0, `${w}: orbs do not overlap each other (${geo.orbOrb})`);
      ok(geo.orbFeat === 0, `${w}: orbs do not cover the feature nodes (${geo.orbFeat})`);
      ok(geo.orbRobot === 0, `${w}: orbs do not cover the robot (${geo.orbRobot})`);
      ok(geo.off === 0, `${w}: every orb is on the screen (${geo.off} off)`);
      ok(geo.side <= 1, `${w}: nothing cut off sideways`);
      ok(geo.labelHit === 0, `${w}: orb names do not run into other orbs (${geo.labelHit})`);
      // while a command runs: the plan steps circle the robot and the orbs tuck in beside it
      await p2.evaluate(() => {
        const ev = (d: Record<string, unknown>) => window.dispatchEvent(new CustomEvent('zubaan:command-event', { detail: { ...d, at: performance.now() } }));
        ev({ type: 'owner-line', text: 'Sunita ka order kab tak hai' });
        ev({ type: 'plan', text: 'Sunita ka order kab tak hai', data: { mode: 'gemini', plan: { steps: [{ tool: 'order_open', args: { customer: 'Sunita' } }, { tool: 'get_updates', args: {} }] } } });
      });
      await p2.waitForTimeout(900);
      const busy = await measure();
      ok(busy.layout === 'busy' && busy.steps > 0, `${w}: busy layout while steps show (${busy.layout}, ${busy.steps} step circles)`);
      ok(busy.orbOrb === 0 && busy.orbStep === 0 && busy.orbRobot === 0 && busy.off === 0, `${w}: busy orbs clear of each other, the steps and the robot (orbs ${busy.orbOrb}, steps ${busy.orbStep}, robot ${busy.orbRobot}, off ${busy.off})`);
      await shot(p2, `command-${w}-busy`);
      if (w === 1366) {
        await p2.locator('[data-testid="cmd-orb"][data-orb="smart-cut"]').click().catch(() => undefined);
        await p2.waitForTimeout(800);
        ok(await p2.locator('[data-testid="smart-cut"]').isVisible().catch(() => false), `${w}: tapping the Smart Cut orb shows Smart Cut beside the robot`);
        await shot(p2, 'command-orb-open');
      }
      ok(w2.errs.length === 0 && w2.bad.length === 0, `${w}: Command Center: no errors ${[...w2.errs, ...w2.bad].slice(0, 2).join(' | ')}`);
      await c2.close();
    }
    await ctx.close();
  } finally {
    await browser.close(); app.stop();
  }
  console.log(`\nFeatures 8: ${pass} passed, ${fail} failed`);
  if (problems.length) console.log(problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(fail ? 1 : 0);
}
void main();
