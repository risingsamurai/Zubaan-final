// Every UI string and spoken template the app exports (all languages): none of the banned words.
// proof, legally binding, guaranteed, will, verified (the record check says "checked").
import { describe, it, expect } from 'vitest';
import * as i18n from './i18n.js';
import * as commandText from './commandText.js';
import * as commandLive from './commandLive.js';
import * as access from './access.js';
import * as smartCut from './smartCut.js';
import * as designLock from './designLock.js';
import * as pictureBill from './pictureBill.js';

const BANNED = /\b(proof|legally binding|guaranteed|will|verified)\b/i;
// Hindi/Marathi/Kannada lines are checked for the same English words (mixed-script lines carry them)

function strings(v: unknown, path: string, out: Array<[string, string]>, seen = new Set<unknown>()) {
  if (typeof v === 'string') { out.push([path, v]); return; }
  if (!v || typeof v !== 'object' || seen.has(v)) return;
  seen.add(v);
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) strings(x, `${path}.${k}`, out, seen);
}

describe('banned words in UI text and spoken templates', () => {
  it('i18n tables, Command text, Command features and spoken acks (every language)', () => {
    const all: Array<[string, string]> = [];
    for (const [name, mod] of Object.entries({ i18n, commandText, access, smartCut, designLock, pictureBill })) {
      for (const [k, v] of Object.entries(mod)) if (typeof v !== 'function') strings(v, `${name}.${k}`, all);
    }
    // Command features (ring lines and not-ready reasons) and the step labels
    strings((commandText as any).COMMAND_FEATURES, 'COMMAND_FEATURES', all);
    for (const lang of ['en', 'hi']) strings((commandText as any).commandTextTable(lang), `commandTextTable.${lang}`, all);
    strings((commandLive as any).COMMAND_HIDDEN_TOOLS, 'COMMAND_HIDDEN_TOOLS', all);
    expect(all.length).toBeGreaterThan(300);
    const hits = all.filter(([, s]) => BANNED.test(s)).map(([p, s]) => `${p}: ${s}`);
    expect(hits).toEqual([]);
  });
});
