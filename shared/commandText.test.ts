import { describe, it, expect } from 'vitest';
import { humanStepLabel as _hsl } from './commandText';
describe('humanStepLabel', () => {
  it('names the screen: "Opening Promise Ledger" while running, "opened" when done', () => {
    expect(_hsl('nav_open', { target: 'promise-ledger' }, false, 'en').label).toBe('Opening Promise Ledger');
    expect(_hsl('nav_open', { target: 'promise-ledger' }, true, 'en').label).toBe('Promise Ledger opened');
    expect(_hsl('nav_open', { target: 'chainmind' }, false, 'hi').label).toBe('ChainMind खोल रही हूँ');
    expect(_hsl('read_daily_hisaab', {}, true, 'en').label).toBe('Accounts shown');
  });
  it('Hindi labels are Devanagari, and no label ever shows an internal tool name', async () => {
    const { commandToolDeclarations } = await import('./commandLive');
    for (const d of commandToolDeclarations(false)) {
      const hi = _hsl(d.name, {}, true, 'hi').label; const en = _hsl(d.name, {}, true, 'en').label;
      expect(hi, d.name).not.toMatch(/_/); expect(en, d.name).not.toMatch(/_/);
      expect(hi, d.name).not.toContain(d.name.replace(/_/g, ' '));
      expect(hi.replace(/[A-Za-z]+ ?(Ledger|Mind|Sight|DNA|Promise)?/g, '').trim(), d.name).toMatch(/[\u0900-\u097F]/);
    }
    expect(_hsl('some_new_tool', {}, true, 'en').label).toBe('Step done');
  });
});
