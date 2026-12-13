import { useBrainMode } from './lib/brainMode.js';
// Design checks on an own test server (BASE_URL, never 4000/4100):
//   [1] home shows one card per feature row of FEATURES_CHECK.md (greyed when not ready, never hidden)
//   [2] /command at 1920×1080, 1366×768 and 375×812: nothing overlaps (circles, robot, caption, pill, panel, header)
//   [3] no text over 40px on home or /command
//   [4] after "Promise Ledger kholo" the step circles do not overlap and the ledger table scrolls inside itself
import fs from 'node:fs';
import { chromium, type Page } from 'playwright';
const BASE = process.env.BASE_URL || '';
if (!BASE || /:4000\b|:4100\b/.test(BASE)) { console.error('Set BASE_URL to your own test server (not 4000/4100).'); process.exit(2); }
let failures = 0;
const check = (n: string, ok: boolean, d = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) failures++; };
const SIZES = [{ w: 1920, h: 1080 }, { w: 1366, h: 768 }, { w: 375, h: 812 }];

// feature rows: table lines after the header whose first cell is a number or "–"
const md = fs.readFileSync('FEATURES_CHECK.md', 'utf8').split(/\r?\n/);
const featureRows = md.filter((l) => /^\|\s*(\d+|–)\s*\|/.test(l)).length;

async function biggestText(page: Page) {
  return page.evaluate(() => {
    let max = 0; let who = '';
    for (const el of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
      if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
      const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim());
      if (!hasText) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs > max) { max = fs; who = (el.textContent || '').trim().slice(0, 30); }
    }
    return { max, who };
  });
}

// visible text with an emoji (Extended_Pictographic); line icons are SVG, never emoji
async function emojis(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []; const re = /\p{Extended_Pictographic}/u;
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = n.textContent || ''; const el = n.parentElement;
      if (!el || !re.test(t)) continue;
      if (el.closest('select, option, [data-testid="debug-panel"]')) continue;
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
      out.push(t.trim().slice(0, 30));
    }
    return out;
  });
}

// a word that the browser split over two lines (labels may wrap only between words)
async function brokenWords(page: Page, sel: string) {
  return page.evaluate((sel) => {
    const bad: string[] = [];
    document.querySelectorAll(sel).forEach((el) => {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const t = n.textContent || ''; const re = /\S+/g; let m: RegExpExecArray | null;
        while ((m = re.exec(t))) {
          const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
          const tops = new Set(Array.from(r.getClientRects()).filter((q) => q.width > 0).map((q) => Math.round(q.top)));
          if (tops.size > 1) bad.push(m[0]);
        }
      }
    });
    return bad;
  }, sel);
}

async function overlaps(page: Page, sels: string[]) {
  return page.evaluate((sels) => {
    const boxes: Array<{ n: string; r: DOMRect }> = [];
    for (const s of sels) {
      document.querySelectorAll(s).forEach((e, i) => {
        const el = e as HTMLElement;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return;
        boxes.push({ n: `${s}#${i}`, r });
      });
    }
    const bad: string[] = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].r; const b = boxes[j].r;
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 2 && oy > 2) bad.push(`${boxes[i].n} × ${boxes[j].n}`);
    }
    // nothing sticks out of the window sideways
    for (const b of boxes) if (b.r.left < -1 || b.r.right > window.innerWidth + 1) bad.push(`${b.n} outside the window`);
    return bad;
  }, sels);
}

(async () => {
  await useBrainMode(BASE, 'classic'); // set the mode this suite needs (never rely on an earlier suite)
  // the ledger table needs at least one order (an earlier suite may have reset the demo data)
  const postJson = async (p: string, body: unknown) => (await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const d = await postJson('/api/drafts', { customer_name: 'Design Test', item: '2 shirt', total_amount: 1600, advance_paid: 500 });
  if (d?.draft_id) await postJson(`/api/drafts/${d.draft_id}/confirm`, {});
  // a fake mic: in the default Gemini-only mode the Live session needs one (headless has none, so Live never connects)
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  for (const { w, h } of SIZES) {
    const label = `${w}×${h}`;
    const page = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    await page.addInitScript(() => { try { localStorage.setItem('zubaan.lang', 'en-IN'); } catch { /* */ } });
    console.log(`\n[${label}]`);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    const rows = await page.locator('[data-testid="home-feature-row"]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-feature'), st: e.getAttribute('data-status'), v: e.getAttribute('data-voice') || '' })));
    check('home: long rows, no card grid', rows.length > 0 && (await page.locator('[data-testid="home-feature-card"]').count()) === 0);
    check('home: one row per FEATURES_CHECK feature, plus Live Brain and Memory', rows.length === featureRows + 2 && ['live-brain', 'memory'].every((x) => rows.some((r) => r.id === x)), `${rows.length} rows, ${featureRows} check rows`);
    check('home: every row opens by voice (nav-<screen> or home-feature-<id>)', rows.every((r) => /^(nav-|home-feature-)/.test(r.v)));
    const firstProgress = rows.findIndex((r) => r.st === 'progress');
    // Records is first on purpose (the timestamped record), then the other working rows (Promise Ledger, Daily Hisaab,
    // Baatcheet in that order), then the in-progress rows
    const at = (id: string) => rows.findIndex((r) => r.id === id);
    check('home: Records first, working rows next (Promise Ledger, Daily Hisaab, Baatcheet ...), then in progress', rows[0]?.id === 'records' && at('ledger') > 0 && at('ledger') < at('daily-hisaab') && at('daily-hisaab') < at('baatcheet') && rows.slice(0, firstProgress < 0 ? rows.length : firstProgress).every((r) => r.st === 'working') && firstProgress > 0 && rows.slice(firstProgress).every((r) => r.st === 'progress'), rows.slice(0, 4).map((r) => r.id).join(','));
    check('home: in-progress rows say IN PROGRESS', (await page.locator('[data-testid="home-feature-row"][data-status="progress"] .zr-wip').count()) === rows.length - firstProgress);
    check('home: architecture section below the rows', (await page.locator('[data-testid="home-architecture"]').count()) === 1);
    const tHome = await biggestText(page);
    check('home: no text over 40px', tHome.max <= 40, `${tHome.max}px "${tHome.who}"`);
    const eHome = await emojis(page);
    check('home: no emoji (line icons only)', eHome.length === 0, eHome.slice(0, 5).join(' | '));

    await page.goto(`${BASE}/command`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    const idle = await overlaps(page, ['[data-testid="cmd-feature"]', '[data-testid="command-robot"]', '[data-testid="command-caption"]', '[data-testid="voice-pill-dock"]', '[data-testid="command-panel"]', '.zc-root header']);
    check('/command idle: nothing overlaps', idle.length === 0, idle.slice(0, 4).join('; '));
    const tCmd = await biggestText(page);
    check('/command: no text over 40px', tCmd.max <= 40, `${tCmd.max}px "${tCmd.who}"`);
    const eCmd = await emojis(page);
    check('/command: no emoji (line icons only)', eCmd.length === 0, eCmd.slice(0, 5).join(' | '));
    const broken = await brokenWords(page, '.zc-dlabel, .zc-ghost, [data-testid="pill-label"], .zc-wip');
    check('/command: labels never break mid-word', broken.length === 0, broken.slice(0, 5).join(', '));

    await page.evaluate(() => window.dispatchEvent(new CustomEvent('zubaan:command-say', { detail: { text: 'Promise Ledger kholo' } })));
    // the circles come from the real step events (Gemini connects, calls the tool, the steps run)
    await page.locator('[data-testid="cmd-orbit"]').first().waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(800);
    const orbit = await page.locator('[data-testid="cmd-orbit"]').count();
    check('/command: at most 4 step circles', orbit > 0 && orbit <= 4, String(orbit));
    const sheet = w < 1024 ? ['[data-testid="command-panel"]'] : [];
    const busy = await overlaps(page, ['[data-testid="cmd-orbit"]', '[data-testid="command-robot"]', '[data-testid="command-caption"]', '[data-testid="voice-pill-dock"]', ...(w >= 1024 ? ['[data-testid="command-panel"]'] : [])]);
    check('/command after a command: circles, robot, caption, pill and panel do not overlap', busy.length === 0, busy.slice(0, 4).join('; '));
    if (sheet.length) {
      const pillFree = await overlaps(page, ['[data-testid="command-panel"]', '[data-testid="voice-pill-dock"]']);
      check('/command phone: the bottom sheet stops above the pill', pillFree.length === 0, pillFree.join('; '));
    }
    const table = await page.evaluate(() => {
      const t = document.querySelector('[data-testid="command-panel"] table') as HTMLElement | null;
      if (!t) return null;
      const wrap = t.parentElement as HTMLElement;
      const ox = getComputedStyle(wrap).overflowX;
      const cols = t.querySelectorAll('thead th').length;
      return { ox, cols, fits: wrap.scrollWidth >= t.scrollWidth - 1 };
    });
    check('Promise Ledger in the panel: every column reachable, scrolling inside the table', Boolean(table) && ['auto', 'scroll'].includes(table!.ox) && table!.cols >= 6 && table!.fits, JSON.stringify(table));
    await page.context().close();
  }
  await b.close();
  console.log(failures ? `\n${failures} design check(s) failed` : '\nAll design checks passed');
  process.exit(failures ? 1 : 0);
})();
