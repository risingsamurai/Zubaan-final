import { describe, it, expect } from 'vitest';
import { getGeminiFunctionDeclarations, toolRegistry, getPressableActions } from '@zubaan/shared';
import { GEMINI_MOCK_CASES, runGeminiMockCase } from './gemini.mockCases.js';
import { buildGeminiUserTurn } from './gemini.js';

describe('Gemini function declarations (generated from the registries)', () => {
  const decls = getGeminiFunctionDeclarations();

  it('declares every registry tool except hidden legacy aliases', () => {
    const names = new Set(decls.map((d) => d.name));
    for (const t of toolRegistry.getAll()) {
      if (['nav_screen', 'nav_home', 'payment_record', 'read_business_query'].includes(t.name)) continue;
      expect(names.has(t.name)).toBe(true);
    }
  });

  it('uses Gemini schema types and omits empty parameter objects', () => {
    for (const d of decls) {
      if (d.parameters) {
        expect(d.parameters.type).toBe('OBJECT');
        expect(Object.keys(d.parameters.properties || {}).length).toBeGreaterThan(0);
      }
    }
  });

  it('ui_press enum comes from the Action Registry and excludes confirm/guest/consequential controls', () => {
    const uiPress = decls.find((d) => d.name === 'ui_press')!;
    const ids = uiPress.parameters!.properties!.control.enum!;
    expect(ids.length).toBe(getPressableActions().length);
    expect(ids).toContain('promise-ledger.history');
    expect(ids.some((id) => id.startsWith('confirm.'))).toBe(false);
    expect(ids.some((id) => id.startsWith('guest.'))).toBe(false);
    expect(ids).not.toContain('settings.demo-reset');
    expect(ids).not.toContain('promise-ledger.regenerate-link');
  });
});

describe('Gemini adapter (scripted transport — not a model accuracy test)', () => {
  for (const tc of GEMINI_MOCK_CASES) {
    it(`${tc.id}: "${tc.utterance}"`, async () => {
      const out = await runGeminiMockCase(tc);
      expect(out.got && out.pass ? 'pass' : `fail: ${out.got}`).toBe('pass');
    });
  }

  it('sends the key only in a header, never in the URL', async () => {
    const out = await runGeminiMockCase(GEMINI_MOCK_CASES[0]);
    expect(out.sent.url).not.toContain('key=');
    expect(out.sent.url).not.toContain('test-key-not-real');
    expect(out.sent.headers?.['x-goog-api-key']).toBe('test-key-not-real');
  });

  it('sends no customer data: only utterance, screen, language, date, draft flag', () => {
    const turn = JSON.parse(
      buildGeminiUserTurn({
        text: 'Sharma ji ka order kholo',
        current_screen: 'promise-ledger',
        language: 'hi-IN',
        candidate_entities: [{ id: 1, name: 'Sharma ji', phone: '9999999999' }],
        visible_rows: [{ id: 1, label: 'Sharma ji: ₹2000' }],
        pending_proposal: { id: 3, summary: 'order.new for Sharma ji (₹2000)', created_at: '' },
      })
    );
    expect(Object.keys(turn).sort()).toEqual(['current_screen', 'draft_waiting_for_haan', 'ui_language', 'utterance']);
    expect(JSON.stringify(turn)).not.toContain('9999999999');
    expect(JSON.stringify(turn)).not.toContain('₹2000');
  });
});
