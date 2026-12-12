import fs from 'fs';
import { resolveModule } from '../shared/resolver.js';

const tests = JSON.parse(fs.readFileSync('shared/fixtures/nav.json', 'utf8'));

let pass = 0;
let fail = 0;

for (const t of tests) {
  const res = resolveModule(t.input);
  const matched = res.matched ? res.matched.id : null;
  if (matched === t.module) {
    pass++;
  } else {
    fail++;
    console.log(`FAIL: "${t.input}" -> expected: ${t.module}, got: ${matched} (score: ${res.confidence})`);
  }
}

console.log(`\nRESOLVER RESULTS: PASS: ${pass} | FAIL: ${fail} | TOTAL: ${tests.length}`);
