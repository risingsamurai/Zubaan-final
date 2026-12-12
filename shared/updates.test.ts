import { describe, it, expect } from 'vitest';
import { pickUpdates, updatesSpoken, isUpdatesQuestion, updatesLang, ALL_CLEAR, type UpdatesCounts } from './updates.js';

const empty = (): UpdatesCounts => ({ overdue: { count: 0, amount: 0, names: [] }, due: { today: 0, tomorrow: 0, names: [] }, at_risk: { count: 0, names: [] }, confirm: { customers: 0, workers: 0 }, inbox: { voice_notes: 0, bills: 0 } });
const full = (): UpdatesCounts => ({ overdue: { count: 2, amount: 1250.5, names: ['Ravi', 'Meena', 'Ravi', 'Sita'] }, due: { today: 1, tomorrow: 3, names: [] }, at_risk: { count: 1, names: ['Lata'] }, confirm: { customers: 2, workers: 1 }, inbox: { voice_notes: 1, bills: 0 } });

describe('updates briefing', () => {
  it('all clear when nothing is waiting', () => {
    expect(pickUpdates(empty(), 'en')).toEqual([]);
    expect(updatesSpoken([], 'en')).toBe('Everything is okay.');
    for (const l of ['en', 'hi', 'kn', 'ta'] as const) expect(updatesSpoken([], l)).toBe(ALL_CLEAR[l]);
  });
  it('most urgent first, at most 5, numbers made by code', () => {
    const items = pickUpdates(full(), 'en');
    expect(items.map((i) => i.kind)).toEqual(['overdue', 'due_soon', 'at_risk', 'confirm', 'inbox']);
    expect(items.length).toBeLessThanOrEqual(5);
    expect(items[0].text).toBe('2 payments are overdue: ₹1,250.50 (Ravi, Meena).');
    expect(items[1].text).toBe('1 order due today, 3 orders due tomorrow.');
    expect(items[3].text).toBe('2 customers have not confirmed yet; 1 worker has not confirmed the week yet.');
    expect(items[4].text).toBe('1 voice note waiting for you.');
    expect(items[0]).toMatchObject({ module: 'records', filter: { status: 'overdue' } });
    expect(updatesSpoken(items, 'en').startsWith('5 updates. 2 payments')).toBe(true);
  });
  it('skips empty kinds and words each language in its own script', () => {
    const c = empty(); c.due.tomorrow = 2; c.inbox.bills = 1;
    expect(pickUpdates(c, 'en').map((i) => i.text)).toEqual(['2 orders due tomorrow.', '1 bill waiting for you.']);
    expect(pickUpdates(c, 'hi').map((i) => i.text)).toEqual(['Kal 2 order dene hain.', '1 bill aapka intezaar kar raha hai.']);
    expect(pickUpdates(c, 'kn')[0].text).toMatch(/[ಀ-೿]/);
    expect(pickUpdates(c, 'ta')[0].text).toMatch(/[஀-௿]/);
    for (const l of ['en', 'hi'] as const) for (const i of pickUpdates(full(), l)) expect(i.text).not.toMatch(/[ऀ-ॿಀ-೿஀-௿]/);
  });
  it('the briefing never uses banned words', () => {
    for (const l of ['en', 'hi', 'kn', 'ta'] as const) expect(updatesSpoken(pickUpdates(full(), l), l)).not.toMatch(/\b(will|proof|guaranteed|legally binding|verified)\b/i);
  });
  it('recognises the question in Hindi, English, Kannada and Tamil, and nothing else', () => {
    for (const s of ['what are the updates', "what's new today", 'any updates?', 'updates', 'give me the updates', 'kya update hai', 'aaj ka update', 'koi update', 'updates batao', 'kya chal raha hai', 'क्या अपडेट है', 'आज का अपडेट', 'ಏನು ಅಪ್‌ಡೇಟ್', 'ಏನು ಸುದ್ದಿ', 'என்ன அப்டேட்', 'என்ன செய்தி'])
      expect(isUpdatesQuestion(s), s).toBe(true);
    for (const s of ['update the price of kurta', 'Ravi ka order update karo', 'open database', 'haan', 'kitna paisa baaki hai', 'Meena ka payment 500 update karo'])
      expect(isUpdatesQuestion(s), s).toBe(false);
  });
  it('answers in the language asked', () => {
    expect(updatesLang('what are the updates')).toBe('en');
    expect(updatesLang('kya update hai')).toBe('hi');
    expect(updatesLang('क्या अपडेट है')).toBe('hi');
    expect(updatesLang('ಏನು ಸುದ್ದಿ')).toBe('kn');
    expect(updatesLang('என்ன செய்தி')).toBe('ta');
  });
});
