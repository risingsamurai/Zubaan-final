// scripts/test-panch.ts — Panch in the browser, no keys (claims read by code). The dispute is made the real way:
// order → customer link "haan" with a clip → later the customer's "Nahi". A fake microphone device feeds the
// customer's settlement clip. Checks the state machine on screen, neutral spoken lines, the existing verify,
// the extra "haan" above the policy limit, both "haan", the NEW settlement event, balance, dispute, policy by voice.
import { chromium, type Page } from 'playwright';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { PANCH_BANNED } from '../shared/panch.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4350;
const BASE = `http://localhost:${PORT}`;
let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function say(page: Page, text: string, waitMs = 1200) {
  await page.evaluate((t) => (window as any).__zubaanRecognizer?.feedFinal(t, 0.95), text);
  await page.waitForTimeout(waitMs);
}
const api = async (p: string, init?: RequestInit) => (await fetch(BASE + p, init)).json();
const postJson = (p: string, body: unknown) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-panch-'));
  const audioDir = path.join(dataDir, 'audio');
  const env: NodeJS.ProcessEnv = { ...process.env, ZUBAAN_VOICE_MODE: 'hybrid', PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, AUDIO_DIR: audioDir, PUBLIC_BASE_URL: '' };
  delete env.GEMINI_API_KEY; delete env.GROQ_API_KEY;
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    const d = await postJson('/api/drafts', { customer_name: 'Ravi Sharma', item: '2 shirt', total_amount: 1600, advance_paid: 500 });
    await postJson(`/api/drafts/${d.draft_id}/confirm`, {});
    const order = (await api('/api/commitments')).find((c: any) => c.customer_name === 'Ravi Sharma');
    const wav = fs.readFileSync(path.join(root, 'fixtures', 'customer-voice.wav')).toString('base64');
    await postJson(`/api/guest/${order.guest_token}/respond`, { decision: 'haan', audio_base64: wav, audio_mime: 'audio/wav' });
    await postJson(`/api/guest/${order.guest_token}/respond`, { decision: 'nahi', note: '1200 hi tay hua tha' });
    const disputes = await api('/api/disputes');
    check('setup: an open dispute from the customer\'s "Nahi"', disputes.some((x: any) => x.commitment_id === order.id && x.status === 'open'));
    const eventsBefore = await api(`/api/commitments/${order.id}/events`);

    const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
    const browser = await chromium.launch({ args }).catch(() => chromium.launch({ channel: 'chrome', args }));
    const ctx = await browser.newContext({ permissions: ['microphone'] });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
    await page.addInitScript(() => { (window as any).__zubaanSpokenLog = []; });
    await page.goto(BASE);
    await postJson('/api/config', { app_language: 'hi-IN' }); // one app language (server setting): this suite checks the Hindi lines
    await page.evaluate(() => localStorage.setItem('zubaan.lang', 'hi-IN'));
    await page.reload();
    await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
    const spoken = async () => (await page.evaluate(() => (window as any).__zubaanSpokenLog || [])) as string[];
    const spokenLast = async () => (await spoken()).slice(-2).join(' | ');
    const panch = page.locator('[data-testid="panch"]');
    const state = () => panch.getAttribute('data-state');

    console.log('\n[1] "Ravi ke liye panch bulao": neutral intro, owner speaks first');
    await say(page, 'Ravi ke liye panch bulao', 2500);
    check('overlay open at SIDE_A', (await state()) === 'SIDE_A');
    check('intro: Panch suggests, you two agree', /Tay aap dono karenge/.test(await spokenLast()) && /Dukaandaar ji, apni baat boliye/.test(await spokenLast()), await spokenLast());
    check('side timer shown (2:00 a side)', /^[12]:\d\d$/.test(await page.locator('[data-testid="panch-timer"]').innerText()));

    console.log('\n[2] Each side speaks without interruption; "bas" moves on');
    const n0 = (await spoken()).length;
    await say(page, 'Total 1600 tay hua tha', 600);
    await say(page, 'advance 500 mila tha', 600);
    check('silent while the owner speaks', (await spoken()).length === n0);
    await say(page, 'bas', 1800);
    check('SIDE_B, customer asked', (await state()) === 'SIDE_B' && /grahak ji, aap apni baat boliye/i.test(await spokenLast()));
    await say(page, 'Nahi, 1200 hi tay hua tha', 600);
    await say(page, 'aur silai bhi kharab hai', 600);
    check('statements shown', (await page.locator('[data-testid="panch-statements"] li').count()) === 4);

    console.log('\n[3] "bas": evidence via the existing verify, then at most 3 ways forward');
    await say(page, 'bas', 1000);
    // the evidence step runs the existing verify: wait for it (up to 12 s) instead of a fixed pause
    await page.waitForFunction(() => document.querySelector('[data-testid="panch"]')?.getAttribute('data-state') === 'OPTIONS', null, { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(800);
    check('OPTIONS', (await state()) === 'OPTIONS');
    const codes = await page.locator('[data-testid="panch-findings"] li').evaluateAll((els) => els.map((e) => e.getAttribute('data-code')));
    check('findings: total supports owner, paid supports owner, quality no record', JSON.stringify(codes) === JSON.stringify(['RECORD_SUPPORTS_OWNER', 'RECORD_SUPPORTS_OWNER', 'NO_RECORD']), JSON.stringify(codes));
    const ev = await spokenLast();
    check('evidence spoken neutrally', /Kul daam: record mein ₹1,600 hai; yeh dukaandaar ki baat se mel khata hai\./.test(ev) && /link par nahi kaha tha/.test(ev), ev.slice(0, 200));
    check('the customer clip can be played', (await page.locator('[data-voice="panch-play"]').count()) === 1);
    check('3 option tiles', (await page.locator('[data-testid="panch-options"] button').count()) === 3);
    check('options spoken', /1\. Jaisa record mein hai: baaki ₹1,100\. 2\. ₹200 ki chhoot: naya baaki ₹900\. 3\. Abhi kuch tay na karein/.test(ev));
    await say(page, 'clip sunao', 1500);

    console.log('\n[4] "doosra": above the limit → extra owner "haan", then owner "haan", then customer "haan" with a clip');
    await say(page, 'doosra', 2000);
    check('SETTLE asks for the extra haan', (await panch.getAttribute('data-awaiting')) === 'owner_extra' && /seema ₹110 se zyada/.test(await spokenLast()), await spokenLast());
    await say(page, 'haan', 1500);
    check('owner asked', (await panch.getAttribute('data-awaiting')) === 'owner');
    check('nothing written yet', (await api(`/api/commitments/${order.id}/events`)).length === eventsBefore.length);
    await say(page, 'haan', 2000);
    check('customer asked; recorder on', (await panch.getAttribute('data-awaiting')) === 'customer' && /Grahak ji, aap maante hain/.test(await spokenLast()) && /●/.test(await page.locator('[data-testid="panch-awaiting"]').innerText()));
    check('owner "haan" alone writes nothing', (await api(`/api/commitments/${order.id}/events`)).length === eventsBefore.length);
    await page.waitForTimeout(1500);
    await say(page, 'haan', 3000);
    check('overlay closed', (await panch.count()) === 0);
    check('settled line spoken', /Dono ne haan kaha\. Samjhauta record mein jud gaya/.test(await spokenLast()));

    console.log('\n[5] The record');
    const after = await api(`/api/commitments/${order.id}/events`);
    const last = after[after.length - 1];
    check('one NEW settlement event; earlier events unchanged', after.length === eventsBefore.length + 1 && last.type === 'settlement' && JSON.stringify(after.slice(0, eventsBefore.length)) === JSON.stringify(eventsBefore));
    check('settlement carries the customer clip', Boolean(last.audio_id));
    check('chain verifies', (await api(`/api/commitments/${order.id}/verify`)).valid === true);
    const o2 = (await api('/api/commitments')).find((c: any) => c.id === order.id);
    check('balance 1,100 → 900', o2.balance === 900, String(o2.balance));
    const st = await api(`/api/panch/settlements/${order.id}`);
    check('settlement row: both haan + extra haan', st[0]?.status === 'settled' && st[0].concession === 200 && st[0].above_limit === 1 && Boolean(st[0].owner_haan_at && st[0].owner_extra_haan_at && st[0].customer_haan_at));
    check('dispute settled', (await api('/api/disputes')).find((x: any) => x.commitment_id === order.id)?.status === 'resolved');
    check('clip file stored like customer-link clips', fs.readdirSync(audioDir).length === 2);

    console.log('\n[6] Policy by voice, and no dispute left');
    await say(page, 'panch chhoot seema 20 percent', 1500);
    check('policy read-back asks haan', /Panch niyam badlun: 20%\? Haan ya nahi/.test(await spokenLast()));
    await say(page, 'haan', 1500);
    check('policy saved', (await api('/api/panch/policy')).max_discount_pct === 20 && /Panch niyam save hua/.test(await spokenLast()));
    await say(page, 'panch bulao', 1500);
    check('no open dispute → clear line, overlay stays closed', /Koi khula vivaad nahi mila/.test(await spokenLast()) && (await panch.count()) === 0);

    const all = await spoken();
    const bad = all.filter((s) => PANCH_BANNED.test(s));
    check('nothing spoken has a banned word (jhooth/jeet/haar/faisla/decision/proof/will …)', bad.length === 0, bad.join(' | ').slice(0, 120));
    await browser.close();
  } finally {
    server.kill();
    await sleep(500);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* temp */ }
  }
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll Panch checks passed (no keys, fake mic)');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
