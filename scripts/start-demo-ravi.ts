// scripts/start-demo-ravi.ts — npm run start:demo-ravi: the server on the "Ravi ka din" demo database
// (server/data-demo-ravi), port 4200. Run npm run seed:demo-ravi first. The real database is not opened.
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demoDir = path.resolve(process.env.RAVI_DEMO_DIR || path.join(root, 'server', 'data-demo-ravi'));
if (!fs.existsSync(path.join(demoDir, 'DEMO_DATA'))) {
  console.error('DEMO_DB_MISSING: no "Ravi ka din" demo database yet. Run: npm run seed:demo-ravi');
  process.exit(1);
}
process.env.ZUBAAN_DATA_DIR = demoDir;
process.env.AUDIO_DIR = path.join(demoDir, 'audio');
process.env.PORT = process.env.PORT || '4200';
void import('../server/index.js');
