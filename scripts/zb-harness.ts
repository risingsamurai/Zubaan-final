// scripts/zb-harness.ts — start the app on ITS OWN port with a TEMP COPY of server/data-demo (never 4000/4100,
// never a real DB). Used by the new browser suites (records, design, smoke).
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function startApp(port: number, extraEnv: NodeJS.ProcessEnv = {}): Promise<{ base: string; dataDir: string; stop: () => void; log: string[] }> {
  if (port === 4000 || port === 4100) throw new Error('never 4000/4100');
  const src = path.join(root, 'server', 'data-demo');
  if (!fs.existsSync(path.join(src, 'zubaan.db'))) throw new Error('run npm run seed:demo first (server/data-demo)');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `zb-${port}-`));
  for (const n of fs.readdirSync(src)) if (fs.statSync(path.join(src, n)).isFile()) fs.copyFileSync(path.join(src, n), path.join(dataDir, n));
  const env: NodeJS.ProcessEnv = {
    ...process.env, PORT: String(port), ZUBAAN_DATA_DIR: dataDir, AUDIO_DIR: path.join(dataDir, 'audio'), BRAIN_MODE: 'classic',
    GEMINI_API_KEY: process.env.REAL_KEY ? process.env.GEMINI_API_KEY : '', PUBLIC_BASE_URL: 'https://demo-shop.example', ...extraEnv,
  };
  const log: string[] = [];
  const child: ChildProcess = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'index.ts'], { cwd: path.join(root, 'server'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout?.on('data', (d) => log.push(String(d))); child.stderr?.on('data', (d) => log.push(String(d)));
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 80; i++) { try { await fetch(`${base}/api/config`); return { base, dataDir, log, stop: () => child.kill('SIGTERM') }; } catch { await sleep(500); } }
  child.kill('SIGTERM');
  throw new Error(`server did not start on ${port}: ${log.slice(-5).join('')}`);
}

/** Chromium: the repo's Playwright, falling back to the machine's pre-installed browser when its own is missing. */
export async function launchChromium(chromium: { launch: (o?: any) => Promise<any> }) {
  try { return await chromium.launch(); } catch {
    return chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  }
}
