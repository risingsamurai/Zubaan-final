// scripts/live-voice-notes.ts — REAL key: the synthetic fixtures (scripts/fixtures/voice-notes) through
// POST /api/voice-notes on port 4491 with a temp copy of server/data-demo. The server reads the key from server/.env;
// this script never reads or prints it. Prints latency and the extracted fields per language.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');
const PORT = 4491;
const BASE = `http://localhost:${PORT}`;
const DIR = path.join(root, 'scripts', 'fixtures', 'voice-notes');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zb-vn-live-'));
  for (const n of fs.readdirSync(path.join(root, 'server', 'data-demo'))) {
    const src = path.join(root, 'server', 'data-demo', n);
    if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(dataDir, n));
  }
  const env = { ...process.env, PORT: String(PORT), ZUBAAN_DATA_DIR: dataDir, AUDIO_DIR: path.join(dataDir, 'audio'), PUBLIC_BASE_URL: '', BRAIN_MODE: 'classic' };
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; server.stdout?.on('data', (d) => { log += d; }); server.stderr?.on('data', (d) => { log += d; });
  process.on('exit', () => { if (process.env.SHOW_LOG) console.log(log.slice(-1500)); });
  try {
    for (let i = 0; i < 80; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(500); } }
    const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
    const files = fs.readdirSync(DIR).filter((f) => /\.(wav|ogg)$/.test(f) && (!only || only.some((o) => f.startsWith(o))));
    for (const f of files) { try {
      const bytes = fs.readFileSync(path.join(DIR, f));
      const t0 = Date.now();
      const r = await fetch(`${BASE}/api/voice-notes`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio_b64: bytes.toString('base64'), file_name: f, mime: '', received_at: '2026-12-09T06:00:00Z', app_lang: 'en' }) });
      const ms = Date.now() - t0;
      const j: any = await r.json().catch(() => null);
      if (!r.ok) { console.log(`  ${f}: HTTP ${r.status} ${j?.error} (${ms} ms)`); continue; }
      const n = j.note;
      console.log(`  ${f}: ${ms} ms · model ${n.model} · lang ${n.language} · customer ${n.customer.name ?? '—'} (${n.customer.step}) · items ${n.fields.items.map((i: any) => `${i.quantity ?? '?'}×${i.item}`).join(', ')} · price ${n.fields.price.value ?? '—'}/${n.fields.price.per} · total ${n.total ?? '—'} · when "${n.fields.wanted_by_text.value ?? ''}" → ${n.fields.wanted_by ?? '—'} · status ${n.status} · questions ${n.questions.map((q: any) => q.field).join(',') || 'none'}`);
      console.log(`      translation: ${String(n.translation).slice(0, 140)}`);
      } catch (e: any) { console.log(`  ${f}: request failed (${e?.cause?.code || e?.message})`); }
    }
  } finally { server.kill(); }
}
main();
