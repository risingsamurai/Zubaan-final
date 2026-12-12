// shared/helpCards.test.ts — every help card example command must lead somewhere real.
// A command passes if the Classic router gives it an intent, the Action Registry matches it
// with the confidence App needs to press it (>= 0.8), or it is one of the few phrases App.tsx
// handles locally before routing (listed below with where they live).
import { describe, it, expect } from 'vitest';
import { route } from './router.js';
import { ActionRegistryStore } from './actionRegistry.js';
import { getAllGlobalActions } from './globalActions.js';
import { SCREEN_ACTIONS } from './screenActions.js';
import { detectShopQuestion } from './shopAsk.js';
import { detectShopWindowCommand } from './productSpeech.js';
import { detectCallCommand } from './phoneCall.js';
import { detectGallaCommand, parseCashCount } from './denominations.js';
import { detectDealCommand, parseDealCorrection } from './deal.js';
import { detectPanchCommand } from './panch.js';
import { HELP_COMMANDS, HELP_SCREENS, helpContent, helpSpoken, helpLabel } from './i18n.js';

// Local handlers in client/src/App.tsx handleVoiceCommand (checked before /api/route).
const LOCAL_HANDLERS: RegExp[] = [
  /^(next|agla|agla order|next order|aage|अगला)$/i, // isNext: next order / scroll
  /\b(gemini mode karo|gemini mode on karo|gemini mode|gemini chalu karo)\b/i, // brain mode
];

const store = new ActionRegistryStore();
store.registerMany(getAllGlobalActions());
store.registerMany(SCREEN_ACTIONS);

const BANNED = /\b(proof|legally binding|guaranteed|will)\b/i;

describe('help cards', () => {
  for (const screen of HELP_SCREENS) {
    for (const cmd of HELP_COMMANDS[screen]) {
      it(`${screen}: "${cmd}" leads to a real action`, () => {
        const regScreen = screen === 'commitment-detail' ? 'promise-ledger' : screen;
        const r = route(cmd);
        const m = store.match(cmd, regScreen);
        const routed = r.intent !== 'unknown';
        const registry = !!m.action && m.confidence >= 0.8;
        const local = LOCAL_HANDLERS.some((re) => re.test(cmd)) || !!detectShopQuestion(cmd) || !!detectShopWindowCommand(cmd) || !!detectCallCommand(cmd) || !!detectGallaCommand(cmd) || !!detectDealCommand(cmd) || !!detectPanchCommand(cmd) || !!parseDealCorrection(cmd) || (() => { const r = parseCashCount(cmd); return r.ok && r.ops.length > 0; })(); // local fast paths
        expect(routed || registry || local, `route=${r.intent} reg=${m.action?.id}@${m.confidence}`).toBe(true);
      });
    }
  }

  it('every screen has 3-5 commands (guest: yes/no only)', () => {
    for (const screen of HELP_SCREENS) {
      const n = HELP_COMMANDS[screen].length;
      if (screen === 'guest') expect(n).toBe(2);
      else expect(n, screen).toBeGreaterThanOrEqual(3), expect(n, screen).toBeLessThanOrEqual(5);
    }
  });

  for (const lang of ['hi', 'en', 'kn', 'mr']) {
    it(`${lang}: every screen has 2-3 "what" points and no banned words`, () => {
      for (const screen of HELP_SCREENS) {
        const c = helpContent(lang, screen);
        expect(c.what.length, `${lang}/${screen}`).toBeGreaterThanOrEqual(2);
        expect(c.what.length, `${lang}/${screen}`).toBeLessThanOrEqual(3);
        for (const line of [...c.what, c.link || '']) expect(BANNED.test(line), line).toBe(false);
        expect(helpSpoken(lang, screen).length).toBeGreaterThan(0);
      }
      for (const k of ['whatTitle', 'sayTitle', 'chip', 'close'] as const) expect(helpLabel(lang, k)).toBeTruthy();
    });
  }
});
