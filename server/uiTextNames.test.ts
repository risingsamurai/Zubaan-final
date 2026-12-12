// Screen translation keeps Zubaan and feature names: a reply that translates them is rejected (English is shown).
import { describe, it, expect } from 'vitest';
import { commandUiText } from './providers/geminiUiText.js';
import { commandTextTable } from '@zubaan/shared';

const reply = (strings: Record<string, string>) => (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(strings) }] } }] }), { status: 200 })) as unknown as typeof fetch;

describe('do-not-translate names in screen translation', () => {
  it('"Tongue Command" is rejected; English is shown', async () => {
    const saved = process.env.GEMINI_API_KEY; process.env.GEMINI_API_KEY = 'test-key-not-real';
    const en = commandTextTable('en');
    const r = await commandUiText('es', reply({ ...en, title: 'Comando Lengua' }));
    expect(r.fallback).toBe(true);
    expect(r.code).toBe('UI_TEXT_REJECTED');
    expect(r.strings.title).toBe('Zubaan Command');
    const ok = await commandUiText('fr', reply({ ...en, exit: 'Retour' }));
    expect(ok.code ?? 'none').toBe('none');
    expect(ok.fallback).toBe(false);
    expect(ok.strings.title).toBe('Zubaan Command');
    process.env.GEMINI_API_KEY = saved;
  });
});
