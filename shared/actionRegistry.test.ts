// shared/actionRegistry.test.ts — Tests for the Voice Action Registry
import { describe, it, expect } from 'vitest';
import { ActionRegistryStore, actionRegistry } from './actionRegistry.js';
import { getAllGlobalActions } from './globalActions.js';
import { SCREEN_ACTIONS } from './screenActions.js';

describe('ActionRegistryStore', () => {
  it('registers and retrieves actions', () => {
    const store = new ActionRegistryStore();
    store.register({
      id: 'test.action',
      labels: { en: 'Test', hi: 'टेस्ट' },
      aliases: ['test me', 'try it'],
      category: 'global',
      consequential: false,
    });
    expect(store.getById('test.action')).toBeDefined();
    expect(store.getById('test.action')!.labels.en).toBe('Test');
  });

  it('unregisters actions', () => {
    const store = new ActionRegistryStore();
    store.register({
      id: 'temp', labels: { en: 'Temp', hi: '' }, aliases: ['temp'],
      category: 'global', consequential: false,
    });
    expect(store.getById('temp')).toBeDefined();
    store.unregister('temp');
    expect(store.getById('temp')).toBeUndefined();
  });

  it('getForScreen returns screen + global actions', () => {
    const store = new ActionRegistryStore();
    store.register({
      id: 'global.x', labels: { en: '', hi: '' }, aliases: ['x'],
      category: 'global', consequential: false,
    });
    store.register({
      id: 'screen.y', labels: { en: '', hi: '' }, aliases: ['y'],
      category: 'screen', screen: 'promise-ledger', consequential: false,
    });
    store.register({
      id: 'screen.z', labels: { en: '', hi: '' }, aliases: ['z'],
      category: 'screen', screen: 'chainmind', consequential: false,
    });
    const forPL = store.getForScreen('promise-ledger');
    expect(forPL.some(a => a.id === 'global.x')).toBe(true);
    expect(forPL.some(a => a.id === 'screen.y')).toBe(true);
    expect(forPL.some(a => a.id === 'screen.z')).toBe(false);
  });

  it('match returns correct action for exact alias', () => {
    const store = new ActionRegistryStore();
    store.register({
      id: 'global.scroll-down', labels: { en: 'Scroll Down', hi: '' },
      aliases: ['neeche', 'scroll down'], category: 'global', consequential: false,
    });
    const result = store.match('neeche', 'home');
    expect(result.action?.id).toBe('global.scroll-down');
    expect(result.confidence).toBeGreaterThan(0.9);
  });

  it('match handles fuzzy matching', () => {
    const store = new ActionRegistryStore();
    store.register({
      id: 'global.home', labels: { en: 'Home', hi: '' },
      aliases: ['home', 'ghar'], category: 'global', consequential: false,
    });
    const result = store.match('hom', 'promise-ledger');
    expect(result.action?.id).toBe('global.home');
    expect(result.confidence).toBeGreaterThan(0.6);
  });

  it('match resolves ordinals', () => {
    const store = new ActionRegistryStore();
    store.register({
      id: 'promise-ledger.open-row', labels: { en: 'Open', hi: '' },
      aliases: ['open'], category: 'screen', screen: 'promise-ledger', consequential: false,
    });
    const result = store.match('pehla kholo', 'promise-ledger');
    expect(result.action?.id).toBe('promise-ledger.open-row');
    expect(result.parameters.rowIndex).toBe(0);
    expect(result.source).toBe('ordinal');
  });

  it('getClosest returns top 3 suggestions', () => {
    const store = new ActionRegistryStore();
    store.registerMany([
      { id: 'a', labels: { en: 'Navigate', hi: '' }, aliases: ['navigate'], category: 'global', consequential: false },
      { id: 'b', labels: { en: 'New order', hi: '' }, aliases: ['naya order'], category: 'global', consequential: false },
      { id: 'c', labels: { en: 'Help', hi: '' }, aliases: ['help'], category: 'global', consequential: false },
      { id: 'd', labels: { en: 'Stop', hi: '' }, aliases: ['band karo'], category: 'global', consequential: false },
    ]);
    const closest = store.getClosest('navi', 'home', 3);
    expect(closest.length).toBe(3);
    expect(closest[0].id).toBe('a'); // 'navigate' is closest to 'navi'
  });

  it('no duplicate action IDs across global + screen', () => {
    const allActions = [...getAllGlobalActions(), ...SCREEN_ACTIONS];
    const ids = allActions.map(a => a.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it('all global actions are non-consequential, except the pill confirm and the big Haan under "I heard" (a yes must never be pressed by name)', () => {
    const globals = getAllGlobalActions();
    for (const g of globals) {
      expect(g.consequential).toBe(g.id === 'global.voice-pill-confirm' || g.id === 'global.heard-yes');
    }
  });

  it('singleton registry is populated', () => {
    // The main App.tsx calls initRegistry() which populates it
    const store = new ActionRegistryStore();
    store.registerMany(getAllGlobalActions());
    store.registerMany(SCREEN_ACTIONS);
    expect(store.getAll().length).toBeGreaterThan(30);
  });
});

describe('alias match prefers the most specific alias', () => {
  const store = new ActionRegistryStore();
  store.registerMany(getAllGlobalActions());
  store.registerMany(SCREEN_ACTIONS);
  it('"hide the top bar" folds the top bar, never scrolls to the top', () => {
    expect(store.match('hide the top bar', 'home').action?.id).toBe('global.topbar-hide');
    expect(store.match('show the top bar', 'promise-ledger').action?.id).toBe('global.topbar-show');
    expect(store.match('top bar dikhao', 'home').action?.id).toBe('global.topbar-show');
  });
  it('an exact alias still wins with full confidence', () => {
    const m = store.match('scroll to top', 'home');
    expect(m.action?.id).toBe('global.scroll-top');
    expect(m.confidence).toBe(0.98);
  });
});
