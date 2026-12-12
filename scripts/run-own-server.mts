// scripts/run-own-server.ts — run a script that needs a server against an OWN test server (temp copy of the demo DB,
// never 4000/4100):  npx tsx scripts/run-own-server.ts <port> <script.ts> [args]
import { spawn } from 'node:child_process';
import path from 'node:path';
import { startApp, root } from './zb-harness.js';

const [portArg, script, ...rest] = process.argv.slice(2);
const port = Number(portArg);
if (!port || !script) { console.error('usage: run-own-server.ts <port> <script.ts>'); process.exit(2); }
const app = await startApp(port, { PUBLIC_BASE_URL: '' });
const child = spawn(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), script, ...rest], { cwd: root, stdio: 'inherit', env: { ...process.env, BASE_URL: app.base } });
child.on('exit', (code) => { app.stop(); process.exit(code ?? 1); });
