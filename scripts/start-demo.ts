// scripts/start-demo.ts — npm run start:demo: the server on the demo database (server/data-demo), port 4100.
// Run npm run seed:demo first. The real database is not opened.
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demoDir = path.join(root, 'server', 'data-demo');
if (!fs.existsSync(path.join(demoDir, 'DEMO_DATA'))) {
  console.error('DEMO_DB_MISSING: no demo database yet. Run: npm run seed:demo');
  process.exit(1);
}
process.env.ZUBAAN_DATA_DIR = demoDir;
process.env.PORT = process.env.PORT || '4100';
void import('../server/index.js');
