import { useBrainMode } from './lib/brainMode.js';
// /voice-test shows p50/p90 from real events in the same tab. Needs BASE_URL of an own test server (never 4000/4100).
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
(async () => {
  await useBrainMode(BASE, 'classic'); // set the mode this suite needs (never rely on an earlier suite)
  // a fake mic: in the default Gemini-only mode the Live session needs one (headless has none, so Live never connects)
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }); const p = await (await b.newContext()).newPage();
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  for (const t of ['Promise Ledger kholo', 'home kholo', 'Daily Hisaab kholo']) {
    await p.fill('[data-voice="typed-command-input"]', t); await p.keyboard.press('Enter'); await p.waitForTimeout(5000); // Gemini connects, calls the tool
  }
  await p.click('[data-voice="nav-voice-test"]'); // in-app screen, same tab
  const action = await p.locator('[data-testid="vt-latency"] tr[data-latency="action"]').innerText();
  console.log(action.replace(/\s+/g, ' '));
  const n = Number((action.match(/n=(\d+)/) || [])[1] || 0);
  await b.close();
  if (n < 1) { console.error('✗ no action samples recorded'); process.exit(1); }
  console.log(`✓ /voice-test shows p50/p90 for ${n} real actions`);
})();
