// scripts/test-language-purity.ts — ONE app language: in English mode no screen shows Hindi; in Hindi mode no screen
// shows English outside brand names, people's names, numbers and the allow-list. Crawls home, every screen reachable
// from a nav-* control, an order's detail page, /command, /checklist and /voice-test. Own server (port 4478, temp DB),
// Gemini-only (default), no key. Usage: npx tsx scripts/test-language-purity.ts [--mode en|hi|both] [--list]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Page } from 'playwright';
import { DO_NOT_TRANSLATE } from '../shared/brandNames.js';
import { launchChromium } from './zb-harness.js';

const PORT = 4478;
const BASE = `http://localhost:${PORT}`;
const root = path.resolve('.');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MODE = process.argv.includes('--mode') ? process.argv[process.argv.indexOf('--mode') + 1] : 'en';
const LIST = process.argv.includes('--list');

// Romanised Hindi words that must not appear in English mode (whole words, any case)
const HINDI_WORDS = ['haan', 'nahi', 'nahin', 'kholo', 'kholiye', 'kijiye', 'karein', 'karo', 'kariye', 'hai', 'hain', 'aap', 'aapka', 'abhi', 'taiyaar', 'rupaye', 'rupay', 'boliye', 'bolo', 'kripya', 'sahi', 'theek', 'samajh', 'kaun', 'kya', 'mein', 'ka', 'ki', 'ke', 'ko', 'se', 'par', 'aur', 'wala', 'wali', 'raha', 'rahi', 'rahe', 'dikhao', 'dikhaiye', 'batao', 'baaki', 'jama', 'diye', 'liye', 'sun', 'suno', 'chahiye', 'yahan', 'wahan', 'kuch', 'koi', 'pehle', 'baad', 'din', 'aaj', 'kal', 'hoga', 'hogi', 'gaya', 'gayi', 'chalu', 'band', 'madad', 'wapas', 'naya', 'nayi', 'pura', 'poora', 'bhejo', 'bhejiye', 'likho', 'karoon', 'dobara', 'koshish', 'jod', 'pakka', 'galat', 'natija', 'chhupao', 'baatcheet ki', 'yaad', 'bhoolo', 'aadat', 'aksar', 'seekha', 'baatein', 'sujhaav', 'bataya'];
// English function words: a line made of these in Hindi mode is English text
const ENGLISH_WORDS = ['the', 'and', 'of', 'to', 'your', 'you', 'are', 'was', 'were', 'for', 'with', 'this', 'that', 'from', 'what', 'when', 'how', 'it', 'its', 'on', 'in', 'by', 'be', 'not', 'can', 'has', 'have', 'at', 'an', 'or', 'if', 'then', 'there', 'here', 'would', 'should', 'my', 'we', 'our', 'they', 'them', 'than', 'into', 'about', 'which', 'who', 'yet', 'nothing', 'every', 'each', 'shows', 'opens', 'say', 'tap'];
// Allowed everywhere: brand / feature names, honorific with a name, the language picker's own names
const ALLOW = [...DO_NOT_TRANSLATE, 'ji', 'हिन्दी', 'हिंदी', 'हिं', 'मराठी', 'मरा', 'ಕನ್ನಡ', 'ಕನ್ನ', 'தமிழ்', 'தமி', 'Hindi', 'Kannada', 'Marathi', 'Tamil', 'English', 'Hinglish', 'Kiski Jeb', 'Hisaab', 'Galla', 'Milan', 'Pakki', 'Baat', 'Bolo Aur Becho', 'Apni Bhasha', 'Ask your shop'];

interface Hit { route: string; text: string }

async function collect(page: Page): Promise<string> {
  // the language picker lists every language in its own script: not screen text
  return page.evaluate(`(() => { const hid = [...document.querySelectorAll('select, [data-lang-native]')]; const prev = hid.map((e) => e.style.display); hid.forEach((e) => { e.style.display = 'none'; }); const t = document.body.innerText; hid.forEach((e, i) => { e.style.display = prev[i]; }); return t; })()`) as Promise<string>;
}

function offenders(text: string, names: string[], mode: string): string[] {
  let t = ` ${text} `;
  for (const a of [...ALLOW, ...names].sort((x, y) => y.length - x.length)) if (a) t = t.replace(new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' '); // labels may be shown UPPERCASE
  const out: string[] = [];
  for (const line of t.split(/\n+/)) {
    const l = line.trim(); if (!l) continue;
    if (/^https?:\/\/\S+$/.test(l)) continue; // a bare link is not language
    if (mode === 'en') {
      if (/[ऀ-ॿ]/.test(l)) { out.push(l.slice(0, 90)); continue; }
      const w = l.toLowerCase().match(/[a-z]+/g) || [];
      if (w.some((x) => HINDI_WORDS.includes(x))) out.push(l.slice(0, 90));
    } else {
      // Hindi mode: the Hindi UI is written in Latin letters (Roman Hindi), so Latin letters are not a leak.
      // A leak is an English sentence: 2+ English function words, or 1 with no Hindi word on the line.
      const w = l.toLowerCase().match(/[a-z']+/g) || [];
      const en = w.filter((x) => ENGLISH_WORDS.includes(x)).length;
      const hi = w.some((x) => HINDI_WORDS.includes(x)) || /[ऀ-ॿ]/.test(l);
      if (en >= 2 || (en === 1 && !hi && w.length >= 3)) out.push(l.slice(0, 90));
    }
  }
  return out;
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-purity-'));
  const env: Record<string, string | undefined> = { ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dir, AUDIO_DIR: path.join(dir, 'audio'), PUBLIC_BASE_URL: '', GEMINI_API_KEY: '', GROQ_API_KEY: '', ZUBAAN_VOICE_MODE: 'gemini_only' };
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: 'ignore' });
  let failed = 0;
  const b = await launchChromium(chromium);
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    await fetch(`${BASE}/api/demo-reset`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); // demo orders + memory rows
    const rows: any[] = await (await fetch(`${BASE}/api/commitments`)).json();
    const names = [...new Set(rows.map((r) => String(r.customer_name || '')).filter(Boolean))];
    for (const mode of MODE === 'both' ? ['en', 'hi'] : [MODE]) {
      await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_language: mode === 'en' ? 'en-IN' : 'hi-IN' }) });
      const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
      const page = await ctx.newPage();
      await page.addInitScript('window.__zubaanNoPrewarm = true;');
      const hits: Hit[] = [];
      const visit = async (route: string) => { for (const t of offenders(await collect(page), names, mode)) hits.push({ route, text: t }); };
      await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 }); await sleep(800);
      await visit('/');
      const navs: string[] = await page.evaluate(`[...new Set([...document.querySelectorAll('[data-voice^="nav-"], [data-voice^="home-feature-"]')].map((e) => e.getAttribute('data-voice')))]`) as string[];
      for (const id of navs) {
        if (process.env.PURITY_TRACE) console.log(`    · ${new Date().toISOString().slice(11, 19)} ${id}`);
        await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {}); await sleep(500);
        const el = page.locator(`[data-voice="${id}"]`).first();
        if (!(await el.isVisible().catch(() => false))) continue;
        await el.click().catch(() => {}); await sleep(700);
        await visit(id.replace(/^(nav|home-feature)-/, ''));
      }
      // an order's detail page
      await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
      const pl = page.locator('[data-voice="nav-promise-ledger"]').first();
      if (await pl.isVisible().catch(() => false)) { await pl.click(); await sleep(700); const row = page.locator('[data-voice="pl-open-row"]').first(); if (await row.isVisible().catch(() => false)) { await row.click(); await sleep(800); await visit('commitment-detail'); } }
      // Memory chip on /command, opened (demo memory rows): English words in English mode, Devanagari in Hindi mode,
      // never the Roman Hindi labels (YAAD, BHOOLO, AADAT, AKSAR, seekha, CHHUPAO); the Forget tooltip counted too
      await page.goto(BASE + '/command', { waitUntil: 'domcontentloaded', timeout: 15000 }); await sleep(900);
      const tg = page.locator('[data-testid="memory-toggle"]');
      if ((await tg.getAttribute('aria-expanded').catch(() => null)) !== 'true') await tg.click().catch(() => {});
      await sleep(500);
      const memText: string = await page.evaluate(`(() => { const m = document.querySelector('[data-testid="command-memory"]'); if (!m) return ''; return m.innerText + '\\n' + [...m.querySelectorAll('[title]')].map((e) => e.getAttribute('title')).join('\\n'); })()`) as string;
      const memRows = await page.locator('[data-testid="memory-item"]').count();
      const ROMAN = /\b(yaad|bhoolo|bhool|aadat|aksar|seekha|chhupao|dikhao|baatein|sujhaav|bataya)\b/i;
      const memOk = mode === 'en'
        ? /Memory/.test(memText) && /suggestions only/.test(memText) && /Forget/.test(memText) && !/[ऀ-ॿ]/.test(memText) && !ROMAN.test(memText)
        : /याद/.test(memText) && /भूल जाओ/.test(memText) && !ROMAN.test(memText) && !/\b(Memory|Habit|Usual|learned|Forget|suggestions)\b/.test(memText);
      if (!memOk || memRows === 0) hits.push({ route: '/command memory', text: `${memRows} rows: ${memText.replace(/\s+/g, ' ').slice(0, 120)}` });
      else console.log(`  ✓ memory chip (${memRows} rows) in ${mode === 'en' ? 'English' : 'Devanagari Hindi'}`);
      // Robot step cards: a few real tool events (read, navigate, write proposal); English words only in English mode,
      // Devanagari step labels and status chips in Hindi mode, and never an internal tool name (no "_" names)
      const ev = (d: object) => page.evaluate(`window.dispatchEvent(new CustomEvent('zubaan:command-event', { detail: ${JSON.stringify(d)} }))`);
      await ev({ type: 'owner-line', text: 'x', final: true });
      for (const [name, args, done] of [['read_due_this_week', {}, { ok: true }], ['nav_open', { target: 'chainmind' }, { ok: true }], ['order_record_payment', { customer_name: names[0] || 'x', amount: 500 }, { ok: true, proposal: { id: 1 } }], ['resolve_reference', {}, { ok: true }]] as const) {
        await ev({ type: 'tool-start', name, args }); await sleep(60); await ev({ type: 'tool-done', name, ...done }); await sleep(60);
      }
      await sleep(400);
      const cards: string[] = await page.evaluate(`[...document.querySelectorAll('[data-testid="cmd-node"]')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())`) as string[];
      const stepsText: string = await page.evaluate(`(document.querySelector('[data-testid="command-steps"]') || {}).innerText || ''`) as string;
      const badCards = cards.filter((c) => /[a-z]+_[a-z]+/.test(c) || (mode === 'hi' ? !/[ऀ-ॿ]/.test(c.replace(/\d+(\.\d+)? s/g, '')) : /[ऀ-ॿ]/.test(c)));
      for (const t of offenders(stepsText, names, mode)) hits.push({ route: '/command steps', text: t });
      if (cards.length < 4 || badCards.length) hits.push({ route: '/command steps', text: `${cards.length} cards; bad: ${badCards.join(' | ').slice(0, 160)}` });
      else console.log(`  ✓ ${cards.length} step cards in ${mode === 'en' ? 'English' : 'Devanagari Hindi'}, no tool names`);
      for (const r of ['/command', '/checklist', '/voice-test']) { await page.goto(BASE + r, { waitUntil: 'domcontentloaded', timeout: 15000 }); await sleep(800); await visit(r); }
      await ctx.close();
      const byRoute = new Map<string, string[]>();
      for (const h of hits) byRoute.set(h.route, [...new Set([...(byRoute.get(h.route) || []), h.text])]);
      console.log(`\n[${mode.toUpperCase()} mode] ${navs.length} nav controls crawled; ${hits.length} offending lines on ${byRoute.size} screens`);
      // /checklist and /voice-test are developer pages (test phrases to say, diagnostics): listed, not failed
      const DEV = /^\/?(checklist|voice-test|voice-coverage)$/; // voice-coverage opens the checklist
      for (const [r, ts] of byRoute) { console.log(`  ${DEV.test(r) ? '·' : '✗'} ${r}: ${ts.length}${DEV.test(r) ? ' (developer page, not translated)' : ''}`); if (LIST) for (const t of ts) console.log(`      ${t}`); }
      const real = hits.filter((h) => !DEV.test(h.route));
      if (real.length) failed++;
      else console.log(`  ✓ ${mode === 'en' ? 'no Hindi on any feature screen' : 'no English outside brand names on any feature screen'}`);
    }
  } finally { await b.close(); server.kill(); }
  console.log(failed ? `\n${failed} language-purity mode(s) failed` : '\nLanguage purity passed');
  process.exit(failed ? 1 : 0);
})();
