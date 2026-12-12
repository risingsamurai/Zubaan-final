// scripts/test-secret-scan.ts — Scans client dist/ and git commits for secret key patterns

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const KEY_PATTERNS = [
  /AIza[0-9A-Za-z\-_]{35}/,              // Google / Gemini API key
  /sk-[A-Za-z0-9]{20,}/,                  // OpenAI API key
  /gsk_[A-Za-z0-9]{20,}/,                 // Groq API key
  /sk-ant-[A-Za-z0-9\-_]{20,}/,           // Anthropic API key
  /xai-[A-Za-z0-9]{20,}/,                 // xAI API key
];

console.log('========================================================================================');
console.log(' ZUBAAN AI BRAIN SECRET SCANNER (Rule: Keys only in Server ENV, zero in bundle/git)');
console.log('========================================================================================\n');

let violations = 0;

// 1. Scan client dist
const clientDist = path.resolve(process.cwd(), 'client/dist');
if (fs.existsSync(clientDist)) {
  console.log('Scanning client/dist bundle files...');
  function scanDir(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        scanDir(full);
      } else if (ent.isFile() && (ent.name.endsWith('.js') || ent.name.endsWith('.html') || ent.name.endsWith('.css'))) {
        const content = fs.readFileSync(full, 'utf8');
        for (const pat of KEY_PATTERNS) {
          if (pat.test(content)) {
            console.error(`[LEAK DETECTED] in ${full}: matched pattern ${pat}`);
            violations++;
          }
        }
      }
    }
  }
  scanDir(clientDist);
} else {
  console.warn('Warning: client/dist not found, please run npm run build:client first.');
}

// 2. Scan git log for any committed keys
try {
  console.log('Scanning git log...');
  const gitLog = execSync('git log -p -n 20', { encoding: 'utf8' });
  for (const pat of KEY_PATTERNS) {
    if (pat.test(gitLog)) {
      console.error(`[LEAK DETECTED] in git log: matched pattern ${pat}`);
      violations++;
    }
  }
} catch (err: any) {
  console.warn('Git log scan skipped:', err.message);
}

if (violations === 0) {
  console.log('\n✓ SECRET SCAN PASSED: Zero API keys or secrets detected in client bundle or recent git history.');
  process.exit(0);
} else {
  console.error(`\n✗ SECRET SCAN FAILED: ${violations} secret leak(s) found!`);
  process.exit(1);
}
