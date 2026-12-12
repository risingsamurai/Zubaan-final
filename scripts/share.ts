// scripts/share.ts — `npm run share`: give the RUNNING Zubaan server an address a customer's phone can open.
// 1. Tries a Cloudflare quick tunnel (`cloudflared tunnel --url http://localhost:<port>`), free, no account.
// 2. If cloudflared is not installed, falls back to this computer's LAN address (phones on the same Wi-Fi only).
// It then tells the server the address (POST /api/config { share_url }): links and QR codes use it, and the
// server's tunnel guard lets that address open ONLY /c/ and /w/ links and their token APIs (403 for the rest).
// It never restarts the server and never prints a key. Ctrl+C closes the tunnel.
//   PORT=4000 npm run share        (default port 4000; the server must already be running)
//   SHARE_URL=https://my.domain npm run share   (use an address you already have instead)
import { spawn } from 'node:child_process';
import os from 'node:os';
import QRCode from 'qrcode';

const PORT = Number(process.env.PORT || 4000);
const LOCAL = `http://localhost:${PORT}`;

function lanAddress(): string | null {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) return a.address;
  }
  return null;
}

async function tellServer(url: string): Promise<boolean> {
  try {
    const r = await fetch(`${LOCAL}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ share_url: url }) });
    return r.ok;
  } catch { return false; }
}

async function announce(url: string, how: string) {
  const ok = await tellServer(url);
  console.log(`\n  Zubaan share (${how})\n  ${url}\n`);
  console.log(await QRCode.toString(url, { type: 'terminal', small: true }));
  console.log(ok
    ? '  The server now makes customer and worker links with this address.\n  Through it, only /c/ and /w/ links open; the owner app stays on this computer.'
    : `  Could not reach the server at ${LOCAL}. Start it first (npm run dev or npm run start:demo), then run this again.`);
  console.log('  Press Ctrl+C to stop sharing.\n');
}

function tryCloudflared(): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const cf = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', LOCAL], { stdio: ['ignore', 'pipe', 'pipe'] });
    const onData = (b: Buffer) => {
      const m = b.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m && !done) { done = true; void announce(m[0], 'Cloudflare quick tunnel'); resolve(true); }
    };
    cf.stdout.on('data', onData); cf.stderr.on('data', onData);
    cf.on('error', () => { if (!done) { done = true; resolve(false); } });
    cf.on('exit', (code) => { if (!done) { done = true; resolve(false); } else { console.log(`  Tunnel closed (${code ?? 0}).`); process.exit(0); } });
    setTimeout(() => { if (!done) { done = true; cf.kill(); resolve(false); } }, 30000);
    process.on('SIGINT', () => { cf.kill(); process.exit(0); });
  });
}

async function main() {
  if (process.env.SHARE_URL) { await announce(process.env.SHARE_URL.replace(/\/$/, ''), 'address from SHARE_URL'); setInterval(() => undefined, 1 << 30); return; }
  if (await tryCloudflared()) return;
  const ip = lanAddress();
  if (!ip) {
    console.log('\n  cloudflared is not installed and no Wi-Fi address was found.\n  Install cloudflared (https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) and run npm run share again.\n');
    process.exit(1);
  }
  console.log('  cloudflared is not installed: using this computer\'s Wi-Fi address (phones on the same Wi-Fi only).');
  await announce(`http://${ip}:${PORT}`, 'same Wi-Fi');
  setInterval(() => undefined, 1 << 30);
}
void main();
