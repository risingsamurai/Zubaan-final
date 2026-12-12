// scripts/test-deal.ts — Baat Pakki in the browser. A fake microphone device feeds the real MediaRecorder; Gemini is a
// local MOCK endpoint (GEMINI_API_BASE) that returns speaker-labelled spans, so no key and no network are used.
// Checks: listening banner/timer/notice, silence while listening, audio sent inline once and never stored,
// one question at a time, template read-back, a voice correction (new proposal), "haan" through the EXISTING
// confirm path, deal_trace_json attached, chain verifies, and "ruko" discards.
import { chromium, type Page } from 'playwright';
import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4340;
const MOCK_PORT = 4341;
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

const HAGGLE = [
  { speaker: 'owner', text: 'Ravi bhai, do shirt silwane hain na' },
  { speaker: 'owner', text: 'ek shirt ka 900 lagega' },
  { speaker: 'customer', text: '700 kar do' },
  { speaker: 'owner', text: '800 final' },
  { speaker: 'customer', text: 'theek hai, 500 advance deta hoon' },
  { speaker: 'owner', text: '15 tareekh ko le jana' },
];

// a NEW customer whose name is never said: Baat Pakki has to ask for it (the bug: a date answer became the name)
const HAGGLE_NEW = [
  { speaker: 'owner', text: 'do kurta silwane hain na' },
  { speaker: 'owner', text: 'ek kurta ka 700 lagega' },
  { speaker: 'customer', text: '650 kar do' },
  { speaker: 'owner', text: 'theek hai 650' },
  { speaker: 'customer', text: 'theek hai, 300 advance deta hoon' },
];

async function main() {
  // mock Gemini: answers only the deal request; anything else (the brain) gets a 500 and falls back to rules
  const dealCalls: Array<{ mime: string; bytes: number; hint: string }> = [];
  const mock = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let j: any = {};
      try { j = JSON.parse(body); } catch { /* */ }
      const sys = j?.systemInstruction?.parts?.[0]?.text || '';
      if (/You transcribe a short conversation/.test(sys)) {
        const inline = j.contents?.[0]?.parts?.[0]?.inlineData || {};
        dealCalls.push({ mime: inline.mimeType, bytes: Buffer.from(inline.data || '', 'base64').length, hint: j.contents?.[0]?.parts?.[1]?.text || '' });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ spans: dealCalls.length > 1 ? HAGGLE_NEW : HAGGLE }) }] } }] }));
        return;
      }
      res.writeHead(500); res.end('{}');
    });
  }).listen(MOCK_PORT);

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-deal-'));
  const env: NodeJS.ProcessEnv = { ...process.env, ZUBAAN_VOICE_MODE: 'hybrid', PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, PUBLIC_BASE_URL: '', GEMINI_API_KEY: 'mock-key-not-real', GEMINI_API_BASE: `http://localhost:${MOCK_PORT}/v1beta` };
  delete env.GROQ_API_KEY;
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    for (const [name, total, adv] of [['Ravi Kumar', 1500, 500], ['Ravi Sharma', 900, 0]] as const) {
      const d = await postJson('/api/drafts', { customer_name: name, total_amount: total, advance_paid: adv });
      await postJson(`/api/drafts/${d.draft_id}/confirm`, {});
    }
    const ordersBefore = (await api('/api/commitments')).length;
    const audioDir = path.join(dataDir, 'audio');
    const audioCount = () => (fs.existsSync(audioDir) ? fs.readdirSync(audioDir).length : 0);
    const audioBefore = audioCount();

    const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
      .catch(() => chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }));
    const ctx = await browser.newContext({ permissions: ['microphone'] });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { failures++; console.log('  ✗ page error:', e.message); });
    await page.addInitScript(() => { (window as any).__zubaanSpokenLog = []; });
    await page.goto(BASE);
    await page.evaluate(() => localStorage.setItem('zubaan.lang', 'hi-IN'));
    await page.reload();
    await page.waitForFunction(() => Boolean((window as any).__zubaanRecognizer), null, { timeout: 15000 });
    const spoken = async () => (await page.evaluate(() => (window as any).__zubaanSpokenLog || [])) as string[];
    const spokenLast = async () => (await spoken()).slice(-3).join(' | ');
    const stage = () => page.locator('[data-testid="deal"]').getAttribute('data-stage');

    console.log('\n[1] "sauda suno" from Home: banner, timer, customer notice');
    await say(page, 'sauda suno', 2500);
    check('Baat Pakki screen listening', (await stage()) === 'listening');
    check('banner + notice shown', (await page.locator('[data-testid="deal-banner"]').count()) === 1 && /awaaz save nahi hoti/i.test(await page.locator('[data-testid="deal-notice"]').innerText()));
    check('notice spoken aloud', /Grahak ko bataiye/.test(await spokenLast()), await spokenLast());
    await page.waitForTimeout(1200);
    check('timer runs against 3:00', /^0:0[1-9] \/ 3:00$/.test(await page.locator('[data-testid="deal-timer"]').innerText()), await page.locator('[data-testid="deal-timer"]').innerText());
    check('recorder on (fake mic)', !/sirf shabd|words only/.test(await page.locator('[data-testid="deal-banner"]').innerText()));

    console.log('\n[2] While listening nothing is spoken; the words are only collected');
    const nBefore = (await spoken()).length;
    for (const s of HAGGLE) await say(page, s.text, 500);
    check('no speech during the haggle', (await spoken()).length === nBefore);
    check('6 lines collected', (await page.locator('[data-testid="deal-transcript"] li').count()) === 6);
    check('"theek hai" was not taken as a command', (await stage()) === 'listening');

    console.log('\n[3] "sauda khatam": audio sent once (inline), spans from the mock, code works out the terms');
    await say(page, 'sauda khatam', 3500);
    check('one extract call to Gemini', dealCalls.length === 1);
    check('audio inline, webm, non-empty', dealCalls[0]?.mime === 'audio/webm' && dealCalls[0].bytes > 100, JSON.stringify({ mime: dealCalls[0]?.mime, bytes: dealCalls[0]?.bytes }));
    check('browser words sent as a hint', /15 tareekh/.test(dealCalls[0]?.hint || ''));
    check('asks ONE question: which Ravi', (await stage()) === 'asking' && (await page.locator('[data-testid="deal-question"]').getAttribute('data-field')) === 'customer');
    check('question spoken with both names', /Kaun se grahak: 1\. Ravi Kumar, 2\. Ravi Sharma/.test(await spokenLast()), await spokenLast());
    check('speakers shown', /Dukaandaar/.test(await page.locator('[data-testid="deal-spans"]').innerText()));

    console.log('\n[4] Answer by voice → template read-back with code-computed money');
    await say(page, 'doosra', 3000);
    check('card stage', (await stage()) === 'card');
    const rb = await spokenLast();
    check('read-back', /Ravi Sharma, 2 shirt\. 800 ek ka, 2 piece\. Total 1,600 rupaye, advance 500, baaki 1,100\. Delivery 15 .*Order banaun\?/.test(rb), rb);
    check('amber override shown for the customer pick', (await page.locator('[data-testid="deal-step"][data-rule="override:customer"][data-status="override"]').count()) === 1);
    check('total computed shown', /1,600/.test(await page.locator('[data-testid="deal-total"]').innerText()));
    check('no order before "haan"', (await api('/api/commitments')).length === ordersBefore);

    console.log('\n[5] Correction on the card: "advance 600" → new read-back');
    await say(page, 'advance 600', 3000);
    check('new read-back with 600 / 1,000', /advance 600, baaki 1,000/.test(await spokenLast()), await spokenLast());
    check('advance field amber', (await page.locator('[data-testid="deal-field-advance"]').getAttribute('data-status')) === 'override');

    console.log('\n[6] "haan" → the EXISTING confirm path makes the order; trace attached; chain verifies');
    await say(page, 'haan', 3500);
    const orders = await api('/api/commitments');
    const o = orders.find((c: any) => c.customer_name === 'Ravi Sharma' && c.item === '2 shirt');
    check('order created', orders.length === ordersBefore + 1 && Boolean(o));
    check('order money', o?.total_amount === 1600 && o?.advance_paid === 600 && o?.balance === 1000, JSON.stringify({ t: o?.total_amount, a: o?.advance_paid, b: o?.balance }));
    const tr = o ? await api(`/api/deal/trace/${o.id}`) : {};
    check('deal_trace_json attached (gemini, overrides)', tr.trace?.source === 'gemini' && tr.trace.overrides.includes('override:customer') && tr.trace.overrides.includes('override:advance'), JSON.stringify(tr.trace?.overrides));
    const v = o ? await api(`/api/commitments/${o.id}/verify`) : {};
    check('chain verifies', v.valid === true || v.chain_valid === true || v.ok === true, JSON.stringify(v).slice(0, 80));
    check('no audio stored anywhere', audioCount() === audioBefore);

    console.log('\n[7] "ruko" discards a listen; nothing sent');
    await say(page, 'sauda suno', 2500);
    await say(page, '1200 lagega', 500);
    await say(page, 'ruko', 1500);
    check('back to idle', (await stage()) === 'idle');
    check('spoken: discarded', /Sauda radd/.test(await spokenLast()), await spokenLast());
    check('no second Gemini call', dealCalls.length === 1);

    console.log('\n[8] New customer: a date answer is never taken as the name ("20 tareekh", "Sunday", "kal")');
    await say(page, 'sauda suno', 2500);
    for (const l of HAGGLE_NEW) await say(page, l.text, 400);
    await say(page, 'sauda khatam', 3500);
    const field = async () => { const q = page.locator('[data-testid="deal-question"]'); return (await q.count()) ? q.getAttribute('data-field') : null; };
    check('asks the customer name first', (await stage()) === 'asking' && (await field()) === 'customer', `${await stage()} / ${await field()}`);
    for (const wrong of ['20 tareekh', 'Sunday', 'kal']) {
      await say(page, wrong, 1500);
      check(`"${wrong}" is not a name: same question again`, (await stage()) === 'asking' && (await field()) === 'customer' && /Grahak ka naam/.test(await spokenLast()), await spokenLast());
    }
    await say(page, 'Deepak', 2000);
    check('"Deepak" accepted (next: the date question or the card)', (await field()) === 'date' || (await stage()) === 'card', `${await field()} / ${await spokenLast()}`);
    if ((await stage()) === 'asking') await say(page, '20 tareekh', 3000);
    const rb2 = await spokenLast();
    check('read-back names Deepak (not "Tareekh")', (await stage()) === 'card' && /Deepak/.test(rb2) && !/Tareekh,/.test(rb2), rb2);
    await say(page, 'ruko', 1500);

    await browser.close();
  } finally {
    server.kill();
    mock.close();
    await sleep(500);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* temp */ }
  }
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll Baat Pakki checks passed (mock Gemini, fake mic, no network)');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
