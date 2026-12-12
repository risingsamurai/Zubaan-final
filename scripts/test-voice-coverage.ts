// scripts/test-voice-coverage.ts
// Scans all interactive UI elements in client files and verifies
// that every element has a registered voice action in ActionRegistry.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  actionRegistry,
  getAllGlobalActions,
  SCREEN_ACTIONS,
  MODULE_REGISTRY,
  liveToolPath,
  liveToolExclusion,
  commandToolDeclarations,
} from '../shared/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// 1. Initialize registry with all global and screen actions
actionRegistry.registerMany(getAllGlobalActions());
actionRegistry.registerMany(SCREEN_ACTIONS);

const allActions = actionRegistry.getAll();
const registeredVoiceIds = new Map<string, string>();
for (const a of allActions) {
  if (a.dataVoiceId) registeredVoiceIds.set(a.dataVoiceId, a.id);
  registeredVoiceIds.set(a.id, a.id);
}

// 2. Directories to scan
const SCAN_DIRS = [
  path.join(ROOT_DIR, 'client', 'modules'),
  path.join(ROOT_DIR, 'client', 'ui'),
  path.join(ROOT_DIR, 'client', 'src'),
  path.join(ROOT_DIR, 'client', 'voice'),
];

interface ScannedElement {
  file: string;
  line: number;
  tag: string;
  preview: string;
  dataVoiceId: string | null;
  matchedActionId: string | null;
  status: 'COVERED' | 'UNCOVERED' | 'UNREGISTERED';
}

function getFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...getFiles(fullPath));
    } else if (entry.name.endsWith('.tsx')) {
      files.push(fullPath);
    }
  }
  return files;
}

function findInteractiveTags(content: string): Array<{ tag: string; attrs: string; index: number; fullTag: string }> {
  const results: Array<{ tag: string; attrs: string; index: number; fullTag: string }> = [];
  const targetTags = new Set(['button', 'input', 'select', 'textarea', 'a', 'div']);

  let i = 0;
  while (i < content.length) {
    if (content[i] === '<' && i + 1 < content.length) {
      const nextChar = content[i + 1];
      if (nextChar === '/' || nextChar === '!' || nextChar === '?') {
        i++;
        continue;
      }

      const tagMatch = /^<([a-zA-Z0-9_\-]+)/.exec(content.slice(i));
      if (!tagMatch) {
        i++;
        continue;
      }

      const tagName = tagMatch[1];
      if (!targetTags.has(tagName)) {
        i += tagMatch[0].length;
        continue;
      }

      const startIndex = i;
      let pos = i + tagMatch[0].length;
      let braceDepth = 0;
      let inQuote: string | null = null;
      let tagClosed = false;

      while (pos < content.length) {
        const ch = content[pos];

        if (inQuote) {
          if (ch === inQuote && content[pos - 1] !== '\\') {
            inQuote = null;
          }
        } else if (ch === '"' || ch === "'" || ch === '`') {
          inQuote = ch;
        } else if (ch === '{') {
          braceDepth++;
        } else if (ch === '}') {
          if (braceDepth > 0) braceDepth--;
        } else if (ch === '>' && braceDepth === 0) {
          tagClosed = true;
          pos++;
          break;
        }

        pos++;
      }

      if (tagClosed) {
        const fullTag = content.slice(startIndex, pos);
        const attrs = fullTag.slice(
          tagMatch[0].length,
          fullTag.endsWith('/>') ? fullTag.length - 2 : fullTag.length - 1
        );

        if (tagName === 'div') {
          if (/role=["'](?:button|link|tab)["']/i.test(attrs)) {
            results.push({ tag: tagName, attrs, index: startIndex, fullTag });
          }
        } else {
          results.push({ tag: tagName, attrs, index: startIndex, fullTag });
        }
        i = pos;
        continue;
      }
    }
    i++;
  }
  return results;
}

function scanFile(filePath: string): ScannedElement[] {
  const content = fs.readFileSync(filePath, 'utf-8');
  const results: ScannedElement[] = [];
  const relFile = path.relative(ROOT_DIR, filePath).replace(/\\/g, '/');

  const tags = findInteractiveTags(content);

  for (const { tag, attrs, index, fullTag } of tags) {
    const upToMatch = content.slice(0, index);
    const lineNumber = upToMatch.split('\n').length;

    // Check data-voice attribute
    const dvMatch = /data-voice=(?:["']([^"']+)["']|\{`([^`]+)`\}|\{["']([^"']+)["']\})/i.exec(attrs);
    let dataVoiceId: string | null = null;
    if (dvMatch) {
      dataVoiceId = dvMatch[1] || dvMatch[2] || dvMatch[3];
    }

    // Try to extract a clean label preview
    let preview = '';
    const labelMatch = /(?:placeholder|aria-label|value)=["']([^"']+)["']/i.exec(attrs);
    if (labelMatch) {
      preview = labelMatch[1];
    } else {
      const afterTag = content.slice(index + fullTag.length, index + fullTag.length + 60);
      const textMatch = /^([^<>{}\n]+)/.exec(afterTag);
      if (textMatch && textMatch[1].trim()) {
        preview = textMatch[1].trim();
      } else {
        preview = fullTag.slice(0, 30).replace(/\s+/g, ' ');
      }
    }
    if (preview.length > 25) preview = preview.slice(0, 22) + '...';

    // Verify registration
    let status: 'COVERED' | 'UNCOVERED' | 'UNREGISTERED' = 'UNCOVERED';
    let matchedActionId: string | null = null;

    if (!dataVoiceId) {
      status = 'UNCOVERED';
    } else if (dataVoiceId.includes('${') && dataVoiceId.startsWith('nav-')) {
      status = 'COVERED';
      matchedActionId = 'nav.<module_id>';
    } else if (dataVoiceId.includes('${') && dataVoiceId.indexOf('${') >= 4 && [...registeredVoiceIds.keys()].some((k) => k.startsWith(dataVoiceId!.slice(0, dataVoiceId!.indexOf('${'))))) {
      // a generated id (e.g. home-feature-${f.id}): covered when actions with that prefix are registered
      status = 'COVERED';
      matchedActionId = `${dataVoiceId.slice(0, dataVoiceId.indexOf('${'))}*`;
    } else if (registeredVoiceIds.has(dataVoiceId)) {
      status = 'COVERED';
      matchedActionId = registeredVoiceIds.get(dataVoiceId)!;
    } else {
      status = 'UNREGISTERED';
    }

    results.push({
      file: relFile,
      line: lineNumber,
      tag,
      preview,
      dataVoiceId,
      matchedActionId,
      status,
    });
  }

  return results;
}

// 3. Run scan across all files
const allFiles: string[] = [];
for (const dir of SCAN_DIRS) {
  allFiles.push(...getFiles(dir));
}

const elements: ScannedElement[] = [];
for (const file of allFiles) {
  elements.push(...scanFile(file));
}

// 4. Output ASCII table
console.log('='.repeat(105));
console.log(' ZUBAAN VOICE COVERAGE AUDIT TABLE (INTERACTIVE DOM ELEMENTS vs ACTION REGISTRY)');
console.log('='.repeat(105));
console.log(
  '#'.padEnd(4) +
  'File'.padEnd(32) +
  'Line'.padEnd(6) +
  'Tag'.padEnd(10) +
  'data-voice ID'.padEnd(24) +
  'Action ID'.padEnd(20) +
  'Status'
);
console.log('-'.repeat(105));

let coveredCount = 0;
let uncoveredCount = 0;
let unregisteredCount = 0;

elements.forEach((el, idx) => {
  if (el.status === 'COVERED') coveredCount++;
  else if (el.status === 'UNCOVERED') uncoveredCount++;
  else if (el.status === 'UNREGISTERED') unregisteredCount++;

  const statusColor = el.status === 'COVERED' ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m';
  const fileShort = el.file.replace('client/', '');
  console.log(
    String(idx + 1).padEnd(4) +
    fileShort.slice(0, 30).padEnd(32) +
    String(el.line).padEnd(6) +
    el.tag.padEnd(10) +
    (el.dataVoiceId || '(none)').slice(0, 22).padEnd(24) +
    (el.matchedActionId || '(none)').slice(0, 18).padEnd(20) +
    statusColor + ` (${el.status})`
  );
});

console.log('-'.repeat(105));
console.log(`TOTAL INTERACTIVE ELEMENTS: ${elements.length}`);
console.log(`COVERED BY VOICE ACTIONS : ${coveredCount}`);
console.log(`UNCOVERED (MISSING ID)   : ${uncoveredCount}`);
console.log(`UNREGISTERED ACTION IDS  : ${unregisteredCount}`);
console.log('='.repeat(105));

// 5. Gemini Live: every covered control must be reachable by a Live tool (or be on the short, explained exclusion list).
const liveTools = new Set([...commandToolDeclarations().map((d) => d.name), 'owner_speech']);
const noPath: string[] = [];
const excluded = new Map<string, string>();
const pathCount = new Map<string, number>();
for (const el of elements) {
  if (el.status !== 'COVERED' || !el.matchedActionId) continue;
  const a = actionRegistry.getAll().find((x) => x.id === el.matchedActionId);
  if (!a) continue;
  const why = liveToolExclusion(a.id);
  if (why) { excluded.set(a.id, why); continue; }
  const tool = liveToolPath(a);
  if (!tool || !liveTools.has(tool)) noPath.push(`${el.dataVoiceId} (${a.id}) → ${tool || 'no tool'}${tool && !liveTools.has(tool) ? ' (not a Live tool)' : ''}`);
  else pathCount.set(tool, (pathCount.get(tool) || 0) + 1);
}
console.log(`GEMINI LIVE TOOL PATHS    : ${[...pathCount.values()].reduce((a, b) => a + b, 0)} controls via ${[...pathCount.entries()].map(([t, n]) => `${t}×${n}`).join(', ')}`);
console.log(`EXCLUDED (tap only)       : ${excluded.size} — ${[...excluded.entries()].map(([id, w]) => `${id}: ${w}`).join(' | ')}`);
if (noPath.length) {
  console.error(`\x1b[31mLIVE TOOL PATH AUDIT FAILED: ${noPath.length} control(s) have no Gemini Live tool path:\n  ${noPath.join('\n  ')}\x1b[0m`);
  process.exit(1);
}

if (uncoveredCount > 0 || unregisteredCount > 0) {
  console.error('\x1b[31mVOICE COVERAGE AUDIT FAILED: Every interactive element must map to a registered voice action.\x1b[0m');
  process.exit(1);
} else {
  console.log('\x1b[32m✓ 100% VOICE COVERAGE: All interactive DOM elements mapped to registered voice actions.\x1b[0m');
  process.exit(0);
}
