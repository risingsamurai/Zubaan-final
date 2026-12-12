import { describe, it, expect } from 'vitest';
import { DO_NOT_TRANSLATE, namesKept } from './brandNames.js';
import { COMMAND_FEATURES, commandTextTable } from './commandText.js';

describe('names that are never translated', () => {
  it('the list has Zubaan and every feature name', () => {
    expect(DO_NOT_TRANSLATE).toEqual(expect.arrayContaining(['Zubaan', 'Zubaan Command', 'Anuvaad', 'ChainMind', 'FutureSight', 'Daily Hisaab', 'Promise Ledger']));
    for (const f of COMMAND_FEATURES) expect(DO_NOT_TRANSLATE).toContain(f.label.en);
  });
  it('a translation that turns "Zubaan Command" into "Tongue Command" is rejected', () => {
    const en = commandTextTable('en');
    expect(namesKept(en, { ...en, title: 'Tongue Command' })).toBe(false);
    expect(namesKept(en, { ...en, exit: 'Atrás' })).toBe(true);
  });
  it('the English labels say Back, not Exit or Go out', () => {
    expect(commandTextTable('en').exit).toBe('Back');
  });
});
