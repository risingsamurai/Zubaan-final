// scripts/test-share.ts — `npm run share` end to end on its own port (4503, temp DB copy; never 4000/4100):
// the script sets the share address on the running server and prints a QR; through that address only /c/ and /w/
// open (403 for the owner app and APIs); "QR dikhao" shows the scan-to-confirm card; when the customer says yes
// through the share address, the owner's card flips to "Customer confirmed".
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { startApp, root, launchChromium } from './zb-harness.js';

const PORT = 4503;
const SHARE = `http://192.168.1.77:${PORT}`;
let pass = 0; let fail = 0;
const ok = (c: boolean, m: string) => { if (c) { pass++; console.log(`  ✓ ${m}`); } else { fail++; console.log(`  ✗ ${m}`); } };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const viaShare = (base: string, p: string, init: RequestInit = {}) => fetch(`${base}${p}`, { ...init, headers: { ...(init.headers || {}), 'x-forwarded-host': '192.168.1.77:4503' } });

async function main() {
  const app = await startApp(PORT, { PUBLIC_BASE_URL: '' });
  const browser = await launchChromium(chromium);
  try {
    // 1. npm run share (SHARE_URL path: same announce code as the tunnel / Wi-Fi paths)
    const out: string[] = [];
    const sh = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'scripts/share.ts'], { cwd: root, env: { ...process.env, PORT: String(PORT), SHARE_URL: SHARE } });
    sh.stdout.on('data', (d) => out.push(String(d)));
    for (let i = 0; i < 40 && !out.join('').includes('Ctrl+C'); i++) await sleep(250);
    sh.kill();
    const text = out.join('');
    ok(text.includes(SHARE) && /[▀▄█]/.test(text), 'npm run share prints the address and a terminal QR');
    const cfg = await (await fetch(`${app.base}/api/config`)).json() as any;
    ok(cfg.public_base_url === SHARE, `the running server now uses the share address (${cfg.public_base_url})`);

    // 2. the guard on the real server
    const blocked = await Promise.all(['/', '/api/commitments', '/api/records/summary', '/api/updates'].map((p) => viaShare(app.base, p).then((r) => r.status)));
    ok(blocked.every((s) => s === 403), `through the share address the owner app and APIs are 403 (${blocked.join(',')})`);
    const cfgPost = await viaShare(app.base, '/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ public_base_url: 'https://evil.example' }) });
    ok(cfgPost.status === 403, 'the config cannot be changed through the share address');

    // 3. the QR card in the owner app
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const page = await ctx.newPage();
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(app.base);
    await page.waitForSelector('[data-voice="typed-command-input"]', { timeout: 20000, state: 'attached' });
    const input = page.locator('[data-voice="typed-command-input"]');
    if (!(await input.isVisible())) await page.keyboard.press('Control+Shift+D').catch(() => undefined);
    await input.fill('QR dikhao'); await input.press('Enter');
    await page.waitForSelector('[data-testid="qr-card"]', { timeout: 15000 }).catch(() => undefined);
    const card = page.locator('[data-testid="qr-card"]');
    ok(await card.isVisible().catch(() => false), '"QR dikhao" opens the scan-to-confirm card');
    const img = await page.locator('[data-testid="qr-code"]').getAttribute('src').catch(() => null);
    ok(!!img && img.startsWith('data:image/png'), 'the QR is drawn on this computer (data URL, no web service)');
    const link = await page.locator('text=/\\/c\\/[A-Za-z0-9_-]{8,}/').first().textContent().catch(() => '');
    ok(!!link && link.startsWith(SHARE), `the link uses the share address, not localhost (${(link || '').slice(0, 40)}…)`);
    const token = (link || '').match(/\/c\/([A-Za-z0-9_-]+)/)?.[1] || '';
    ok((await viaShare(app.base, `/c/${token}`)).status === 200, 'the customer page opens through the share address');
    ok((await card.getAttribute('data-status')) === 'waiting', 'the card waits for the customer');

    // 4. the customer says yes on their phone (through the share address) → the owner card flips
    const yes = await viaShare(app.base, `/api/guest/${token}/respond`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: 'haan' }) });
    ok(yes.status === 200, `the customer's yes goes through the share address (${yes.status})`);
    await page.waitForSelector('[data-testid="qr-card"][data-status="confirmed"]', { timeout: 10000 }).catch(() => undefined);
    ok((await card.getAttribute('data-status')) === 'confirmed', 'the owner card flips to "Customer confirmed" by itself');
    if (process.env.SHOTS) await page.screenshot({ path: path.join(root, 'docs', 'screens', 'feat-qr-confirm.png') });
    ok(errors.length === 0, `no page errors ${errors.slice(0, 2).join(' | ')}`);
    await ctx.close();
  } finally {
    await browser.close(); app.stop();
  }
  console.log(`\nShare e2e: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
void main();
