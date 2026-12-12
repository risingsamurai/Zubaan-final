// scripts/voice-reachability.ts — Can each on-screen control actually be TRIGGERED by voice?
//
// test:voice-coverage only checks that every control has a registered data-voice id.
// This audit checks the path from speech to the control, per control and per screen:
//   router  : Classic router turns one of its aliases into a known intent
//   press   : Classic press fallback — the alias matches this action and it is safe to press
//   gemini  : Gemini can press it (ui_press enum) or has a tool mapped to it (actionId)
// "before" = the state at commit 8a4bb2f: router only (a registry match was only flashed,
// never pressed, and Gemini had no ui_press tool).
//
// Usage: npx tsx scripts/voice-reachability.ts [--json]

import fs from 'fs';
import path from 'path';
import {
  actionRegistry,
  getAllGlobalActions,
  SCREEN_ACTIONS,
  MODULE_REGISTRY,
  route,
  isPressableAction,
  toolRegistry,
  type VoiceAction,
} from '../shared/index.js';

actionRegistry.registerMany(getAllGlobalActions());
actionRegistry.registerMany(SCREEN_ACTIONS);

const ROOT = process.cwd();
const SCAN_DIRS = ['client/src', 'client/modules', 'client/ui', 'client/voice'];

// 1. Rendered controls: data-voice ids found in the client source
function scanDataVoiceIds(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const dir of SCAN_DIRS) {
    const abs = path.join(ROOT, dir);
    if (!fs.existsSync(abs)) continue;
    for (const f of fs.readdirSync(abs)) {
      if (!/\.tsx$/.test(f)) continue;
      const src = fs.readFileSync(path.join(abs, f), 'utf8');
      for (const m of src.matchAll(/data-voice=\{?["'`]([^"'`]+)["'`]\}?/g)) {
        const id = m[1];
        const list = found.get(id) || [];
        list.push(`${dir}/${f}`);
        found.set(id, list);
      }
    }
  }
  return found;
}

// Voice paths implemented in client code (App.tsx) that static analysis cannot see.
const CLIENT_HANDLED: Record<string, string> = {
  'app.pick-suggestion': 'say "1/2/3" or "pehla/doosra/teesra" while suggestions show',
  'global.clarification-option': 'say the option name or "pehla/doosra" while the question shows',
  'global.voice-pill-confirm': 'say "haan" (the same confirm handler; the owner fast path)',
  'settings.contact-add': 'say "<name> <role> <10-digit number> contact jodo"; read back, saved only after "haan" (shared/contactVoice.ts)',
  'settings.contact-remove': 'say "<name> ka contact hatao"; removed only after "haan"',
  'shop-public.input': 'the visitor says "likho" on the shop page: the text box gets the focus',
};
// Deliberately NOT voice targets, with the reason (reported, not hidden).
const BY_DESIGN: Record<string, string> = {
  'global.typed-input': 'typing fallback for when there is no mic',
  'debug.input': 'typing fallback (debug panel)',
  'debug.send': 'typing fallback (debug panel)',
  'trace.export': 'developer tool (downloads trace JSON)',
  'global.trace-export-golden': 'developer tool (writes eval/golden.json)',
  'guest.retry': 'customer page: the customer answers there by voice (haan/nahi)',
  'guest.voice-start': 'customer page: needs a tap first (browser autoplay rule)',
  'settings.clear-demo': 'destructive write: no "haan" flow exists for it (decision needed)',
  'settings.confirm-clear': 'destructive write: no "haan" flow exists for it (decision needed)',
  'settings.seed-demo': 'write: no "haan" flow exists for it (decision needed)',
  'promise-ledger.regenerate-link': 'invalidates the customer link: needs a "haan" flow (decision needed)',
};

const toolActionIds = new Set(toolRegistry.getAll().map((t) => t.actionId).filter(Boolean) as string[]);
const pressEnum = new Set(
  (toolRegistry.get('ui_press')?.parameters.properties.control.enum || []) as string[]
);

interface Row {
  dataVoiceId: string;
  action: VoiceAction | null;
  screen: string;
  router: boolean;
  press: boolean;
  gemini: boolean;
  before: boolean;
  after: boolean;
  note: string;
}

function routerReaches(a: VoiceAction): boolean {
  return a.aliases.some((alias) => {
    try {
      const r = route(alias);
      return r.intent !== 'unknown';
    } catch {
      return false;
    }
  });
}

function pressReaches(a: VoiceAction): boolean {
  if (!isPressableAction(a)) return false;
  const screen = a.screen || 'home';
  return a.aliases.some((alias) => {
    const m = actionRegistry.match(alias, screen);
    return m.action?.id === a.id && m.confidence >= 0.8;
  });
}

const ids = scanDataVoiceIds();
const rows: Row[] = [];
const markers: string[] = [];
for (const [rawId, files] of ids) {
  // Template ids like nav-${m.id} expand to every module nav id
  const expanded = rawId.includes('${')
    ? MODULE_REGISTRY.filter((m) => m.id !== 'home').map((m) => `nav-${m.id}`)
    : [rawId];
  for (const id of expanded) {
    const action = actionRegistry.getAll().find((a) => a.dataVoiceId === id) || null;
    if (!action) {
      // A data-voice on a container/screen wrapper (test marker), not an interactive control
      markers.push(`${id} (${files[0]})`);
      continue;
    }
    const router = routerReaches(action);
    const press = pressReaches(action) || action.id in CLIENT_HANDLED;
    const gemini = pressEnum.has(action.id) || toolActionIds.has(action.id);
    const guest = action.id.startsWith('guest.') || files.every((f) => f.endsWith('GuestPage.tsx'));
    let note = CLIENT_HANDLED[action.id] || BY_DESIGN[action.id] || '';
    if (note) { /* explicit */ }
    else if (guest) note = 'customer page (customer speaks haan/nahi there)';
    else if (action.consequential && !router && !toolActionIds.has(action.id)) note = 'write with no voice intent';
    else if (/^confirm\./.test(action.id)) note = 'owner fast path only (never AI)';
    rows.push({
      dataVoiceId: id,
      action,
      screen: action.screen || (action.category === 'global' ? 'global' : '?'),
      router,
      press,
      gemini,
      // Suggestion picking by number already existed in App.tsx before this phase
      before: router || action.id === 'app.pick-suggestion',
      after: router || press || gemini,
      note,
    });
  }
}

// De-duplicate ids that appear in several files
const unique = new Map<string, Row>();
for (const r of rows) if (!unique.has(r.dataVoiceId)) unique.set(r.dataVoiceId, r);
const list = [...unique.values()].sort((a, b) => a.screen.localeCompare(b.screen) || a.dataVoiceId.localeCompare(b.dataVoiceId));

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(list.map(({ action, ...r }) => ({ ...r, actionId: action?.id || null })), null, 2));
  process.exit(0);
}

const yn = (b: boolean) => (b ? 'yes' : ' - ');
console.log('\nVOICE REACHABILITY AUDIT (rendered controls -> can speech trigger them?)\n');
console.log(`${'screen'.padEnd(16)} ${'data-voice'.padEnd(22)} ${'action'.padEnd(30)} router press gemini  before after  note`);
console.log('-'.repeat(130));
for (const r of list) {
  console.log(
    `${r.screen.padEnd(16)} ${r.dataVoiceId.padEnd(22)} ${(r.action?.id || '-').padEnd(30)} ${yn(r.router).padEnd(6)} ${yn(r.press).padEnd(5)} ${yn(r.gemini).padEnd(7)} ${yn(r.before).padEnd(6)} ${yn(r.after).padEnd(6)} ${r.note}`
  );
}

// Screens: can each be opened by voice?
const screens = MODULE_REGISTRY.map((m) => m.id);
const screenRows = screens.map((s) => {
  const nav = actionRegistry.getById(s === 'home' ? 'global.home' : `nav.${s}`);
  return { screen: s, router: nav ? routerReaches(nav) : false, gemini: true /* nav_open enum = MODULE_REGISTRY */ };
});

const before = list.filter((r) => r.before).length;
const after = list.filter((r) => r.after).length;
const unreachable = list.filter((r) => !r.after);
console.log('\nSCREENS');
for (const s of screenRows) console.log(`  ${s.screen.padEnd(16)} classic router: ${yn(s.router)}  gemini nav_open: ${yn(s.gemini)}`);
const byDesign = unreachable.filter((r) => r.action && r.action.id in BY_DESIGN);
const gaps = unreachable.filter((r) => !(r.action && r.action.id in BY_DESIGN));
console.log(`\nCONTROLS: ${list.length} distinct interactive data-voice ids (+${markers.length} container markers, not controls)`);
console.log(`  reachable by voice BEFORE (router only)        : ${before}/${list.length}`);
console.log(`  reachable by voice AFTER  (router|press|gemini) : ${after}/${list.length}`);
console.log(`  not voice targets by design: ${byDesign.length}`);
for (const r of byDesign) console.log(`    - ${r.dataVoiceId} (${r.action!.id}): ${BY_DESIGN[r.action!.id]}`);
console.log(`  unexplained gaps: ${gaps.length}`);
for (const r of gaps) console.log(`    - ${r.dataVoiceId} (${r.action?.id || 'unregistered'}) ${r.note}`);
if (gaps.length > 0) process.exitCode = 1;
