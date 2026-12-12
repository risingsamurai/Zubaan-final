// scripts/count-hardcoded.ts — counts user-visible strings written directly in client JSX
// (text between tags, and placeholder/title/aria-label/alt attributes). Strings that come from
// the i18n file are inside {…} and are not counted. Usage: tsx scripts/count-hardcoded.ts [--list]
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd(), 'client');
const SKIP_DIRS = new Set(['node_modules', 'dist']);
const files: string[] = [];
(function walk(d: string) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (p.endsWith('.tsx')) files.push(p);
  }
})(ROOT);

const LETTER = /[A-Za-zऀ-ॿಀ-೿]{2,}/;
const perFile: Record<string, string[]> = {};
let total = 0;
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  const found: string[] = [];
  for (const m of src.matchAll(/>([^<>{}]+)(?=[<{])/g)) {
    if (src[m.index! - 1] === '=') continue; // arrow function '=>', not a tag
    const s = m[1].replace(/\s+/g, ' ').trim();
    if (/^[|\s]*(Promise|void|string|number|boolean|unknown|any)\b[\w\s|]*$/.test(s)) continue; // TS generics
    if (s && LETTER.test(s) && !/[;=]|=>|\(\)|&&|^[\w.]+\($/.test(s)) found.push(s);
  }
  for (const m of src.matchAll(/\b(placeholder|title|aria-label|alt)="([^"]+)"/g)) {
    if (LETTER.test(m[2])) found.push(`${m[1]}="${m[2]}"`);
  }
  if (found.length) perFile[path.relative(ROOT, f)] = found;
  total += found.length;
}
const list = process.argv.includes('--list');
for (const [f, arr] of Object.entries(perFile).sort((a, b) => b[1].length - a[1].length)) {
  console.log(`${String(arr.length).padStart(4)}  ${f}`);
  if (list) for (const s of arr) console.log(`        ${s.slice(0, 90)}`);
}
console.log(`HARD-CODED STRINGS: ${total}`);
