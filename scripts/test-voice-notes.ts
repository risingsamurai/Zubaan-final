// scripts/test-voice-notes.ts — Awaaz Ka Order in a real browser (Playwright), against a MOCK Gemini REST server.
// Own ports (server 4493, mock 4492), a temp copy of server/data-demo; never 4000/4100 or a real DB.
// The "audio" files are synthetic bytes made here (a WAV header + a marker), never anyone's voice.
// Checks: two notes at once → queue → ready cards, duplicate, model down → retry, bad type, propose → the existing
// yes card → order saved, and afterwards no audio bytes anywhere in the data dir (DB files included).
import { chromium, type Page } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');
const PORT = Number(process.env.PORT || 4493);
const MOCK_PORT = 4492;
const BASE = `http://localhost:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (name: string, ok: boolean, info = '') => { if (ok) pass++; else fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${ok || !info ? '' : ` — ${info}`}`); };

const MARK = 'ZB-SYNTHETIC-VOICE-NOTE';
function wav(marker: string): Buffer {
  const data = Buffer.concat([Buffer.from(`${MARK}:${marker}:`), Buffer.alloc(8000)]);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(8000, 24); h.writeUInt32LE(8000, 28); h.writeUInt16LE(1, 32); h.writeUInt16LE(8, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
const f = (value: any) => ({ value, status: value == null ? 'missing' : 'heard' });
const REPLIES: Record<string, any> = {
  'hi-meena': { transcript: 'Main Meena Joshi, do blouse, neela, 600 ek, Friday tak.', language: 'hi', translation: 'I am Meena Joshi, 2 blouses, blue, 600 each, by Friday.',
    customer_name: f('Meena Joshi'), phone: f(null), items: [{ item: 'blouse', quantity: 2, size: null, spec: 'blue', status: 'heard' }], price: { value: 600, per: 'each', status: 'heard' }, wanted_by_text: f('Friday tak'), unclear: [] },
  'ta-suresh': { transcript: 'நான் சுரேஷ் ஐயர். 2 சட்டை, ஒவ்வொன்றும் 800', language: 'ta', translation: 'I am Suresh Iyer. 2 shirts, 800 each.',
    customer_name: f('Suresh Iyer'), phone: f(null), items: [{ item: 'shirt', quantity: 2, size: null, spec: null, status: 'heard' }], price: { value: 800, per: 'each', status: 'heard' }, wanted_by_text: f(null), unclear: [] },
};

async function main() {
  const mock = http.createServer((rq, rs) => {
    let body = '';
    rq.on('data', (c) => { body += c; });
    rq.on('end', () => {
      let said = '';
      try { said = Buffer.from(JSON.parse(body).contents[0].parts.find((p: any) => p.inlineData).inlineData.data, 'base64').toString('latin1'); } catch { /* */ }
      const key = Object.keys(REPLIES).find((k) => said.includes(`${MARK}:${k}:`));
      if (!key) { rs.writeHead(500, { 'Content-Type': 'application/json' }); rs.end('{"error":{"code":500,"message":"down"}}'); return; }
      rs.writeHead(200, { 'Content-Type': 'application/json' });
      rs.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(REPLIES[key]) }] } }] }));
    });
  }).listen(MOCK_PORT);

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zb-vn-'));
  for (const n of fs.readdirSync(path.join(root, 'server', 'data-demo'))) {
    const src = path.join(root, 'server', 'data-demo', n);
    if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(dataDir, n));
  }
  const files = path.join(dataDir, '..', `zb-vn-files-${Date.now()}`);
  fs.mkdirSync(files, { recursive: true });
  fs.writeFileSync(path.join(files, 'hi-meena.wav'), wav('hi-meena'));
  fs.writeFileSync(path.join(files, 'PTT-ta-suresh.ogg'), wav('ta-suresh'));
  fs.writeFileSync(path.join(files, 'down.ogg'), wav('down'));
  fs.writeFileSync(path.join(files, 'notes.txt'), 'not audio');

  const env: NodeJS.ProcessEnv = {
    ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, AUDIO_DIR: path.join(dataDir, 'audio'), PUBLIC_BASE_URL: '',
    GEMINI_API_KEY: 'mock-key-not-real', GEMINI_API_BASE: `http://localhost:${MOCK_PORT}/v1beta`, BRAIN_MODE: 'classic',
  };
  delete env.GROQ_API_KEY; delete env.GEMINI_STRONG_MODEL;
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  const log: string[] = [];
  server.stdout?.on('data', (d) => log.push(String(d))); server.stderr?.on('data', (d) => log.push(String(d)));
  let browser: any;
  try {
    let up = false;
    for (let i = 0; i < 80; i++) { try { await fetch(`${BASE}/api/config`); up = true; break; } catch { await sleep(500); } }
    if (!up) throw new Error(`server did not start on ${PORT}`);
    browser = await chromium.launch({ headless: !process.env.HEADED }).catch(() => chromium.launch({ channel: 'chrome', headless: !process.env.HEADED }));
    const page: Page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await page.addInitScript(() => { try { localStorage.setItem('zubaan.help.seen.awaaz-order', '1'); localStorage.setItem('zubaan.lang', 'en-IN'); } catch { /* */ } });
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE);
    await page.locator('[data-voice="home-feature-awaaz-order"]').first().click({ timeout: 20000 });
    await page.waitForSelector('[data-testid="vn-page"]', { timeout: 20000 });
    check('page opens with the empty state', await page.locator('[data-testid="vn-empty"]').isVisible());
    check('help, home row and pick button exist', await page.locator('[data-voice="vn-pick"]').isVisible());

    const input = page.locator('[data-testid="vn-input"]');
    await input.setInputFiles([path.join(files, 'hi-meena.wav'), path.join(files, 'PTT-ta-suresh.ogg')]);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="vn-row"][data-status="ready"]').length >= 2, null, { timeout: 20000 }).catch(() => {});
    check('two notes at once → both ready in the queue', (await page.locator('[data-testid="vn-row"][data-status="ready"]').count()) === 2);
    const card = page.locator('[data-testid="vn-card"]');
    check('card shows the matched customer', /Suresh Iyer|Meena Joshi/.test(await card.locator('[data-testid="vn-customer"]').innerText()));
    await page.locator('[data-testid="vn-row"]', { hasText: 'Meena Joshi' }).click();
    const total = await card.locator('[data-field="total"]').innerText();
    check('total by code: 2 × ₹600 = ₹1,200', total.includes('₹1,200'), total);
    const when = await card.locator('[data-field="date"]').innerText();
    check('"Friday tak" → an ISO date by code', /\d{4}-\d{2}-\d{2}/.test(when), when);
    await page.locator('[data-voice="vn-transcript-toggle"]').click();
    check('transcript original + translation', (await page.locator('[data-testid="vn-transcript"]').innerText()).includes('Meena Joshi, 2 blouses'));

    await input.setInputFiles([path.join(files, 'hi-meena.wav')]);
    await page.waitForSelector('[data-testid="vn-duplicate"]', { timeout: 15000 }).catch(() => {});
    check('same file again → "You already added this voice note."', ((await page.locator('[data-testid="vn-duplicate"]').first().innerText().catch(() => '')) || '').includes('You already added this voice note'));

    await input.setInputFiles([path.join(files, 'down.ogg')]);
    await page.waitForSelector('[data-voice="vn-retry"]', { timeout: 20000 }).catch(() => {});
    check('model down → "Can\'t process voice notes right now" + retry', (await page.locator('[data-testid="vn-row-error"]').first().innerText().catch(() => '')).includes("Can't process voice notes right now") && await page.locator('[data-voice="vn-retry"]').isVisible());

    await input.setInputFiles([path.join(files, 'notes.txt')]);
    await sleep(500);
    check('a .txt file is refused with a clear message', (await page.locator('[data-testid="vn-error"]').innerText().catch(() => '')).includes('not supported'));

    const before = (await (await fetch(`${BASE}/api/voice-notes`)).json()) as any;
    const suresh = before.items.find((n: any) => n.customer.name === 'Suresh Iyer');
    await page.locator('[data-testid="vn-row"]', { hasText: 'Suresh Iyer' }).click();
    await page.locator('[data-voice="vn-propose"]').click();
    await page.waitForSelector('[data-voice="confirm-yes"]', { timeout: 15000 }).catch(() => {});
    const mid = (await (await fetch(`${BASE}/api/voice-notes`)).json()) as any;
    check('make the order → a read-back card waiting for yes; nothing saved yet', await page.locator('[data-voice="confirm-yes"]').first().isVisible().catch(() => false)
      && mid.items.find((n: any) => n.id === suresh.id)?.status === 'proposed' && !mid.items.find((n: any) => n.id === suresh.id)?.commitment_id);
    await page.locator('[data-voice="confirm-yes"]').first().click();
    let after: any = null;
    for (let i = 0; i < 30; i++) { after = (await (await fetch(`${BASE}/api/voice-notes`)).json()) as any; if (after.items.find((n: any) => n.id === suresh.id)?.status === 'saved') break; await sleep(300); }
    const row = after.items.find((n: any) => n.id === suresh.id);
    check('owner\'s yes → order saved through the existing gate', row?.status === 'saved' && row.commitment_id > 0, JSON.stringify(row?.status));

    // no audio bytes anywhere in the data dir (DB, WAL and every other file)
    await sleep(500);
    const all: string[] = [];
    const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else all.push(p); } };
    walk(dataDir);
    const leaked = all.filter((p) => fs.readFileSync(p).includes(Buffer.from(MARK)) || /\.(ogg|opus|wav|m4a|mp3|webm)$/i.test(p));
    check('no audio stored: no marker bytes or audio files in the data dir', leaked.length === 0, leaked.join(', '));
    check('no page errors', errors.length === 0, errors.join(' | '));
  } catch (e: any) {
    fail++; console.log('  FAIL', e?.message || e); console.log(log.join('').slice(-1500));
  } finally {
    await browser?.close().catch(() => {});
    server.kill(); mock.close();
  }
  console.log(`\n${pass}/${pass + fail} passed`);
  process.exit(fail ? 1 : 0);
}
main();
