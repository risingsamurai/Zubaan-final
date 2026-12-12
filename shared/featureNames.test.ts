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
  ['daily-hisaab', ['daily accounts', 'daily hisaab']],
  ['baatchet', ['customer chats', 'baatcheet']],
  ['anuvaad', ['live translator', 'anuvaad']],
  ['shop', ['sell by voice', 'bolo aur becho']],
  ['galla', ['cash count', 'galla milan']],
  ['baat-pakki', ['deal confirm', 'baat pakki']],
];
// English display name per feature (ids unchanged); the Hindi UI keeps its own names.
const EN_NAMES: Record<string, string> = {
  'ek-sauda': 'Counter Interpreter', 'awaaz-order': 'Voice Note Orders', 'bill-check': 'Bill Check', 'worker-wages': 'Worker Wages',
  'daily-hisaab': 'Daily Accounts', baatchet: 'Customer Chats', anuvaad: 'Live Translator', shop: 'Sell by Voice', galla: 'Cash Count', 'baat-pakki': 'Deal Confirm',
};
const HOME_EN: Record<string, string> = {
  'daily-hisaab': 'Daily Accounts', baatcheet: 'Customer Chats', anuvaad: 'Live Translator', 'shop-window': 'Sell by Voice', galla: 'Cash Count',
  'baat-pakki': 'Deal Confirm', panch: 'Mediator', saakh: 'Shop Credit Report', phone: 'Phone Calls + Contacts', 'saakh-share': 'Credit report share link',
};
// Hindi words that must not be left in an English display name
const HINDI_WORDS = /\b(Hisaab|Baatcheet|Anuvaad|Bolo|Becho|Galla|Milan|Baat|Pakki|Saakh|Karega|Panch|Dubhashiya|Jaanch|Karigar|Mazdoori|Awaaz)\b/;
describe('feature names', () => {
  for (const [id, names] of PAIRS) for (const n of names) {
    it(`"${n} kholo" opens ${id}`, () => { expect(resolveModule(`${n} kholo`).matched?.id).toBe(id); });
  }
  it('English UI shows the English names; no old display name left', () => {
    setUiLang('en');
    const shown = HOME_FEATURES.filter((f) => ['ek-sauda', 'awaaz-order', 'bill-check', 'worker-wages'].includes(f.id)).map((f) => tx(f.name));
    expect(shown.sort()).toEqual(['Bill Check', 'Counter Interpreter', 'Voice Note Orders', 'Worker Wages']);
    for (const [id] of PAIRS) expect(MODULES.find((m) => m.id === id)?.labels.en).not.toMatch(/Zubaan, Ek|Awaaz|Jaanch|Karigar/);
  });
  it('every feature has an English display name, ids unchanged', () => {
    for (const [id, en] of Object.entries(EN_NAMES)) expect(MODULES.find((m) => m.id === id)?.labels.en, id).toBe(en);
    for (const m of MODULES) expect(m.labels.en, m.id).not.toMatch(HINDI_WORDS);
    setUiLang('en');
    for (const [id, en] of Object.entries(HOME_EN)) expect(tx(HOME_FEATURES.find((f) => f.id === id)!.name), id).toBe(en);
    for (const f of HOME_FEATURES) if (f.id !== 'errands') expect(tx(f.name), f.id).not.toMatch(HINDI_WORDS);
  });
  it('the Command map shows the English names too', async () => {
    const { COMMAND_FEATURES } = await import('./commandText.js');
    for (const f of COMMAND_FEATURES) expect(f.label.en, f.id).not.toMatch(HINDI_WORDS);
  });
  it('the new English names work by voice for screens outside the module list', async () => {
    const { detectSaakhCommand } = await import('./saakh.js');
    const { detectPanchCommand } = await import('./panch.js');
    expect(detectSaakhCommand('open credit report')).not.toBeNull();
    expect(detectSaakhCommand('show shop credit report')).not.toBeNull();
    expect(detectSaakhCommand('Saakh dikhao')).not.toBeNull();
    expect(detectPanchCommand('call the mediator')).toEqual({ kind: 'open', name: null });
    expect(detectPanchCommand('panch bulao')).toEqual({ kind: 'open', name: null });
    // the English examples shown on the home rows work as said
    expect(resolveModule('open customer chats').matched?.id).toBe('baatchet');
    expect(detectPanchCommand('call the mediator for Imran')).toEqual({ kind: 'open', name: 'imran' }); // names are matched lower-case, as for "call the panch for"
    expect(detectSaakhCommand('show the shop credit report')).not.toBeNull();
  });
});
