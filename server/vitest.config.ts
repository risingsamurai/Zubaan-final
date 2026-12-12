import { defineConfig } from 'vitest/config';
import os from 'os';
import path from 'path';
import fs from 'fs';

// Server tests write orders, payments and events. Point them at a fresh throwaway data folder
// so a test run never adds rows to the demo database in data/zubaan.db.
const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zubaan-test-'));

export default defineConfig({
  test: {
    include: ['**/*.test.ts'],
    globals: true,
    env: { ZUBAAN_DATA_DIR: testDataDir, AUDIO_DIR: path.join(testDataDir, 'audio') },
    fileParallelism: false,
  },
});
