// scripts/live-probe.ts — Phase A check: which Live model and voice accept a session with the server key.
// Mints a real ephemeral token (key never printed) and opens the constrained socket; prints only model, voice, result.
import fs from 'node:fs';
import path from 'node:path';
import { mintLiveToken } from '../server/providers/liveToken.js';

const envFile = path.resolve('server/.env');
for (const line of fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8').split(/\r?\n/) : []) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

async function tryOne(model: string, voice: string, lang = 'hi-IN', mode: 'voice' | 'command' = 'voice', reply?: string): Promise<string> {
  const env = { ...process.env, GEMINI_BROWSER_LIVE_MODEL: model, GEMINI_BROWSER_LIVE_VOICE: voice };
  const t = await mintLiveToken(lang, { env, mode, reply });
  if (!t.ok) return `token refused: ${t.code}`;
  return await new Promise<string>((resolve) => {
    const ws = new WebSocket(`${t.wsUrl}?access_token=${encodeURIComponent(t.token)}`);
    const timer = setTimeout(() => { resolve('timeout (no setupComplete in 8 s)'); try { ws.close(); } catch { /* */ } }, 8000);
    ws.onopen = () => ws.send(JSON.stringify({ setup: t.setup }));
    ws.onmessage = async (ev: any) => {
      const txt = typeof ev.data === 'string' ? ev.data : Buffer.from(await ev.data.arrayBuffer?.() ?? ev.data).toString();
      if (txt.includes('setupComplete')) { clearTimeout(timer); resolve('CONNECTED (setupComplete)'); ws.close(); }
    };
    ws.onclose = (ev: any) => { clearTimeout(timer); resolve(`closed ${ev.code} ${String(ev.reason || '').replace(/AIza[0-9A-Za-z_-]+/g, '***').slice(0, 160)}`); };
    ws.onerror = () => { /* close follows */ };
  });
}

// usage: probe:live [model:voice[:lang[:mode[:reply]]],...]
const pairs = (process.argv[2] || 'gemini-3.8-live:Aoede,gemini-4-live:Aoede').split(',').map((p) => p.split(':'));
(async () => { for (const [m, v, l, mo, r] of pairs) console.log(`${m} / ${v} / ${l || 'hi-IN'} / ${mo || 'voice'}${r ? ` -> ${r}` : ''}: ${await tryOne(m, v, l || 'hi-IN', (mo as any) || 'voice', r)}`); })();
