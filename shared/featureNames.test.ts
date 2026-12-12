// English display names (Features 1-4) and the old Hindi names as voice aliases: both open the same feature.
import { describe, it, expect } from 'vitest';
import { resolveModule } from './resolver.js';
import { MODULE_REGISTRY as MODULES } from './modules.js';
import { tx, setUiLang } from './uiText.js';
import { HOME_FEATURES } from './homeFeatures.js';

const PAIRS: Array<[string, string[]]> = [
  ['ek-sauda', ['counter interpreter', 'do zubaan ek sauda', 'दो ज़ुबान']],
  ['awaaz-order', ['voice note orders', 'awaaz ka order', 'आवाज़ का ऑर्डर']],
  ['bill-check', ['bill check', 'bill jaanch', 'बिल जाँच']],
  ['worker-wages', ['worker wages', 'karigar hisaab', 'कारीगर हिसाब']],
];
describe('feature names', () => {
  for (const [id, names] of PAIRS) for (const n of names) {
    it(`"${n} kholo" opens ${id}`, () => { expect(resolveModule(`${n} kholo`).matched?.id).toBe(id); });
  }
  it('English UI shows the English names; no old display name left', () => {
    setUiLang('en');
    const shown = HOME_FEATURES.filter((f) => PAIRS.some(([id]) => id === f.id)).map((f) => tx(f.name));
    expect(shown.sort()).toEqual(['Bill Check', 'Counter Interpreter', 'Voice Note Orders', 'Worker Wages']);
    for (const [id] of PAIRS) expect(MODULES.find((m) => m.id === id)?.labels.en).not.toMatch(/Zubaan, Ek|Awaaz|Jaanch|Karigar/);
  });
});
