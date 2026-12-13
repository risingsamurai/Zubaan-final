// scripts/test-customer-voice.ts — the customer's spoken answer on their link (/c/<token>) is kept with the order:
// the clip is saved with its SHA-256, the answer goes into the order's hash chain with that SHA, a Baatcheet slip and
// (for "no") a dispute point at the clip, and the owner can play it. Own port (4509, temp copy of the demo DB; never
// 4000/4100), Chromium's fake microphone stands in for the customer's phone (it plays a steady tone).
//   A. "Yes" by voice: recording sign, clip saved, mic released, duration sent, chain + clip check, owner playback
//   B. a clip changed on disk after saving is caught by the clip check (the chain itself is untouched)
//   C. "No" on a phone with no speech recognition: the page says "say it, then tap"; the clip reaches the dispute
//   D. a clip is capped (test cap 2 s): the mic turns off by itself and the capped clip is still saved
//   E. the same answer again is not saved twice
import { chromium, type Page, type Browser, type BrowserContext } from 'playwright';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { startApp } from './zb-harness.js';

const PORT = Number(process.env.PORT || 4509);
let pass = 0; let fail = 0; const problems: string[] = [];
const ok = (c: boolean, m: string) => { if (c) { pass++; console.log(`  ✓ ${m}`); } else { fail++; problems.push(m); console.log(`  ✗ ${m}`); } };
const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');
const SHOTS = !!process.env.SHOTS; // SHOTS=1 writes docs/screens/cv-*.png
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: path.join(process.cwd(), 'docs', 'screens', `cv-${name}.png`) }); };
const SKIP_CONSOLE = [/Failed to load resource/i, /favicon/i, /net::ERR_/i, /speechSynthesis|SpeechRecognition|Speech recognition/i, /WebSocket/i];

async function launch(): Promise<Browser> {
  const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
  try { return await chromium.launch({ args }); } catch {
    return chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: [...args, '--no-sandbox'] });
  }
}

/** A phone-sized page that records every microphone stream it opens (to check the mic is released). */
async function phone(browser: Browser, opts: { noRecognition?: boolean; maxClipMs?: number } = {}): Promise<{ ctx: BrowserContext; page: Page; errs: string[] }> {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, permissions: ['microphone'] });
  await ctx.addInitScript(({ noRecognition, maxClipMs }) => {
    (window as any).__name = (f: unknown) => f;
    const md = navigator.mediaDevices;
    const orig = md.getUserMedia.bind(md);
    (window as any).__streams = [] as MediaStream[];
    md.getUserMedia = async (c?: MediaStreamConstraints) => { const s = await orig(c); (window as any).__streams.push(s); return s; };
    if (noRecognition) { delete (window as any).SpeechRecognition; delete (window as any).webkitSpeechRecognition; }
    if (maxClipMs) (window as any).__zubaanMaxClipMs = maxClipMs;
  }, { noRecognition: !!opts.noRecognition, maxClipMs: opts.maxClipMs || 0 });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(`pageerror: ${String(e).slice(0, 160)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !SKIP_CONSOLE.some((re) => re.test(m.text()))) errs.push(`console: ${m.text().slice(0, 160)}`); });
  return { ctx, page, errs };
}
const micLive = (page: Page) => page.evaluate(() => ((window as any).__streams as MediaStream[]).some((s) => s.getTracks().some((t) => t.readyState === 'live')));
const micOpened = (page: Page) => page.evaluate(() => ((window as any).__streams as MediaStream[]).length);

/** Answer on the customer link: start by voice, let the fake mic record, then tap the answer. Returns the server reply. */
async function answer(page: Page, base: string, token: string, decision: 'yes' | 'no', recordMs: number, check?: () => Promise<void>) {
  await page.goto(`${base}/c/${token}`);
  await page.waitForSelector('[data-voice="guest-voice-start"]', { timeout: 20000 });
  await page.click('[data-voice="guest-voice-start"]');
  await page.waitForSelector('[data-testid="guest-recording"]', { timeout: 8000 }).catch(() => undefined);
  ok(await page.locator('[data-testid="guest-recording"]').isVisible().catch(() => false), `${decision}: the page shows that the voice is being recorded`);
  await page.waitForTimeout(recordMs);
  if (check) await check();
  const resP = page.waitForResponse((r) => r.url().includes(`/api/guest/${token}/respond`), { timeout: 15000 });
  await page.click(`[data-voice="confirm-${decision}"]`);
  const res = await resP; const body = await res.json().catch(() => ({}));
  await page.waitForSelector('[data-testid="guest-done"]', { timeout: 10000 }).catch(() => undefined);
  return { status: res.status(), body };
}

async function main() {
  const app = await startApp(PORT);
  const browser = await launch();
  const get = async (p: string) => (await fetch(`${app.base}${p}`)).json() as Promise<any>;
  try {
    // two orders nobody has answered yet, each with its customer link
    const all = await get('/api/commitments');
    const list = ((all.commitments || all.items || all) as any[]).filter((c) => !['acknowledged', 'disputed', 'cancelled'].includes(String(c.status)));
    ok(list.length >= 3, `the demo has 3+ unanswered orders (${list.length})`);
    const [A, C, D] = list;
    const tok = async (id: number) => (await (await fetch(`${app.base}/api/commitments/${id}/token`, { method: 'POST' })).json()).token as string;
    const tA = await tok(A.id); const tC = await tok(C.id); const tD = await tok(D.id);
    ok(/^[a-f0-9]{32}$/.test(tA), 'customer link token made');

    // ── A. "Yes" by voice ──────────────────────────────────────────────────────────────────────────────────────────
    console.log(`\nA. ${A.customer_name}: "yes" by voice`);
    const pa = await phone(browser);
    const ra = await answer(pa.page, app.base, tA, 'yes', 3500, async () => {
      ok(await micLive(pa.page), 'yes: the microphone is on while the customer speaks');
      await shot(pa.page, 'recording-375');
    });
    ok(ra.status === 200 && ra.body.ok && ra.body.status === 'acknowledged', `yes: the answer is saved (${ra.status} ${ra.body.status})`);
    ok(ra.body.has_audio === true && /^[a-f0-9]{64}$/.test(String(ra.body.audio_sha256)), 'yes: the voice clip is saved with its SHA-256');
    ok(await pa.page.locator('[data-testid="guest-done"]').isVisible().catch(() => false), 'yes: the customer sees the answer was recorded');
    await pa.page.locator('[data-testid="guest-done"]').scrollIntoViewIfNeeded().catch(() => undefined);
    await shot(pa.page, 'done-375');
    ok(await pa.page.locator('[data-testid="guest-voice-saved"]').isVisible().catch(() => false), 'yes: the customer is told their voice was saved with the answer');
    ok((await micOpened(pa.page)) >= 1 && !(await micLive(pa.page)), 'yes: the microphone is turned off right after the answer');
    const sA = String(ra.body.audio_sha256);
    const fileA = path.join(app.dataDir, 'audio', `${sA}.webm`);
    const bytesA = fs.existsSync(fileA) ? fs.readFileSync(fileA) : Buffer.alloc(0);
    ok(bytesA.length > 4000, `yes: the clip file is on disk (${bytesA.length} bytes)`);
    ok(bytesA.length > 0 && sha(bytesA) === sA, 'yes: the file\'s SHA-256 equals the saved fingerprint');
    const evA = (await get(`/api/commitments/${A.id}/events`)) as any[];
    const lastA = evA[evA.length - 1];
    ok(lastA?.type === 'acknowledged' && lastA?.actor === 'customer' && lastA?.audio_sha256 === sA, 'yes: the chain\'s newest entry is the customer\'s yes, tied to this clip');
    const slipsA = await get(`/api/slips/${A.id}?owner_id=1`);
    const recA = ((slipsA.recordings || []) as any[]).find((r) => r.sha256 === sA);
    ok(!!recA && recA.actor === 'customer', 'yes: Baatcheet has the clip for this order');
    ok(!!recA && Number(recA.duration_ms) >= 2500 && Number(recA.duration_ms) <= 30000, `yes: the clip length is saved (${recA?.duration_ms} ms)`);
    const msgA = ((slipsA.messages || []) as any[]).find((m) => m.audio_recording_id === recA?.id);
    ok(!!msgA, 'yes: the Baatcheet slip line points at the clip');
    const au = await fetch(`${app.base}/api/audio/${sA}`);
    const auBytes = Buffer.from(await au.arrayBuffer());
    ok(au.status === 200 && /audio\/webm/.test(au.headers.get('content-type') || '') && sha(auBytes) === sA, 'yes: the owner can play it back (same bytes, audio/webm)');
    const vA = await get(`/api/commitments/${A.id}/verify`);
    ok(vA.valid === true, 'yes: the order\'s chain check passes');
    ok(vA.clips_ok === true && Array.isArray(vA.clips) && vA.clips.some((c: any) => c.sha256 === sA && c.matches === true), 'yes: the clip check re-reads the file and it matches its fingerprint');
    ok(pa.errs.length === 0, `yes: no page errors${pa.errs.length ? ` (${pa.errs.join(' | ')})` : ''}`);

    // ── B. a clip changed after saving is caught ───────────────────────────────────────────────────────────────────
    console.log('\nB. a clip changed on disk after it was saved');
    fs.writeFileSync(fileA, Buffer.concat([bytesA, Buffer.from([0])]));
    const vB = await get(`/api/commitments/${A.id}/verify`);
    ok(vB.clips_ok === false && vB.clips.some((c: any) => c.sha256 === sA && c.matches === false), 'a changed clip file is reported as not matching');
    ok(vB.valid === true, 'the chain itself is untouched (it still checks the saved fingerprints)');
    fs.writeFileSync(fileA, bytesA);
    ok((await get(`/api/commitments/${A.id}/verify`)).clips_ok === true, 'with the original file back, the clip matches again');
    fs.renameSync(fileA, `${fileA}.moved`);
    const vMissing = await get(`/api/commitments/${A.id}/verify`);
    ok(vMissing.clips_ok === false && vMissing.clips.some((c: any) => c.sha256 === sA && c.found === false), 'a missing clip file is reported as missing');
    fs.renameSync(`${fileA}.moved`, fileA);

    // owner screens: Baatcheet plays it; the order's record check shows one clear result
    const owner = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await owner.addInitScript(() => { (window as any).__name = (f: unknown) => f; (window as any).__zubaanNoPrewarm = true; });
    const op = await owner.newPage();
    await op.goto(app.base);
    await op.waitForSelector('[data-testid="home-feature-row"]', { timeout: 30000 });
    await op.click('[data-voice="home-feature-baatcheet"]');
    await op.waitForSelector('[data-testid="baatcheet-page"]', { timeout: 10000 }).catch(() => undefined);
    await op.locator('[data-voice="bc-open-slip"]', { hasText: String(A.customer_name) }).first().click().catch(() => undefined);
    await op.waitForSelector(`[data-testid="clip-player"] audio[src*="${sA}"]`, { timeout: 10000, state: 'attached' }).catch(() => undefined);
    ok(await op.locator(`[data-testid="clip-player"] audio[src*="${sA}"]`).count() > 0, 'owner: Baatcheet shows a player for the customer\'s clip');
    await op.goto(app.base);
    await op.waitForSelector('[data-voice="nav-promise-ledger"]', { timeout: 20000 });
    await op.click('[data-voice="nav-promise-ledger"]');
    // this order's row (data-id), then its Open button
    await op.waitForSelector(`[data-testid="pl-row"][data-id="${A.id}"]`, { timeout: 10000 }).catch(() => undefined);
    await op.locator(`[data-testid="pl-row"][data-id="${A.id}"] [data-voice="pl-open-row"]`).click().catch(() => undefined);
    await op.waitForSelector('[data-voice="pl-verify"]', { timeout: 10000 }).catch(() => undefined);
    const playBtn = op.locator('[data-voice="pl-play-voice"]').first();
    ok(await playBtn.isVisible().catch(() => false), 'owner: the order\'s timeline has "play the customer\'s voice"');
    await playBtn.click().catch(() => undefined);
    await op.waitForTimeout(600);
    ok(await op.locator(`audio[src*="${sA}"]`).count() > 0, 'owner: pressing it loads this customer\'s clip');
    await op.click('[data-voice="pl-verify"]').catch(() => undefined);
    await op.waitForSelector('[data-testid="verify-result"]', { timeout: 8000 }).catch(() => undefined);
    const vr = (await op.locator('[data-testid="verify-result"]').innerText().catch(() => '')).replace(/\s+/g, ' ');
    ok(/^✓/.test(vr.trim()) && !/✗/.test(vr), `owner: a passing record check shows ✓ only ("${vr.slice(0, 120)}")`);
    ok(/clip/i.test(vr), 'owner: the record check also says the voice clip matches');
    await op.locator('[data-testid="verify-result"]').scrollIntoViewIfNeeded().catch(() => undefined);
    await shot(op, 'order-check-1366');
    await owner.close();
    await pa.ctx.close();

    // ── C. "No" on a phone with no speech recognition ──────────────────────────────────────────────────────────────
    console.log(`\nC. ${C.customer_name}: "no", phone without speech recognition`);
    const pc = await phone(browser, { noRecognition: true });
    const rc = await answer(pc.page, app.base, tC, 'no', 2500, async () => {
      await pc.page.waitForSelector('[data-testid="guest-tap-hint"]', { timeout: 8000 }).catch(() => undefined);
      ok(await pc.page.locator('[data-testid="guest-tap-hint"]').isVisible().catch(() => false), 'no: with no speech recognition the page says to say it aloud, then tap');
      await pc.page.locator('[data-testid="guest-tap-hint"]').scrollIntoViewIfNeeded().catch(() => undefined);
      await shot(pc.page, 'say-then-tap-375');
    });
    ok(rc.status === 200 && rc.body.status === 'disputed' && rc.body.has_audio === true, `no: the objection and the clip are saved (${rc.body.status}, audio ${rc.body.has_audio})`);
    ok(!(await micLive(pc.page)), 'no: the microphone is turned off right after the answer');
    const views = await get('/api/disputes/view?owner_id=1');
    const dv = ((views.disputes || views.items || views) as any[]).find((d) => d.commitment_id === C.id);
    ok(!!dv && dv.customer_clip?.sha256 === rc.body.audio_sha256, 'no: the dispute (Panch, Dispute Twin) points at the customer\'s clip');
    const vC = await get(`/api/commitments/${C.id}/verify`);
    ok(vC.valid === true && vC.clips_ok === true, 'no: chain check and clip check pass');
    ok(pc.errs.length === 0, `no: no page errors${pc.errs.length ? ` (${pc.errs.join(' | ')})` : ''}`);
    await pc.ctx.close();

    // ── D. the clip is capped ──────────────────────────────────────────────────────────────────────────────────────
    console.log(`\nD. ${D.customer_name}: a long wait, clip capped (test cap 2 s)`);
    const pd = await phone(browser, { maxClipMs: 2000 });
    const rd = await answer(pd.page, app.base, tD, 'yes', 4000, async () => {
      ok(!(await micLive(pd.page)), 'cap: after the cap the microphone turns off by itself');
    });
    ok(rd.body.has_audio === true, 'cap: the capped clip is still saved with the answer');
    const recD = (((await get(`/api/slips/${D.id}?owner_id=1`)).recordings || []) as any[]).find((r) => r.sha256 === rd.body.audio_sha256);
    ok(!!recD && Number(recD.duration_ms) >= 1500 && Number(recD.duration_ms) <= 3000, `cap: the saved length is about the cap (${recD?.duration_ms} ms)`);
    await pd.ctx.close();

    // ── E. the same answer again ───────────────────────────────────────────────────────────────────────────────────
    console.log('\nE. the same answer sent again');
    const before = ((await get(`/api/slips/${A.id}?owner_id=1`)).recordings || []).length;
    const again = await (await fetch(`${app.base}/api/guest/${tA}/respond`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: 'haan' }) })).json();
    const after = ((await get(`/api/slips/${A.id}?owner_id=1`)).recordings || []).length;
    ok(again.already_recorded === true && before === after, 'the same answer again is not saved a second time');
  } finally {
    await browser.close();
    app.stop();
    setTimeout(() => { try { fs.rmSync(app.dataDir, { recursive: true, force: true }); } catch { /* */ } }, 500);
  }
  console.log(`\nCustomer voice: ${pass} passed, ${fail} failed`);
  if (fail) { console.log(problems.map((p) => `  - ${p}`).join('\n')); process.exitCode = 1; }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
