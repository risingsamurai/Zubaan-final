import { describe, it, expect } from 'vitest';
import { parseLanguageSwitch, transcriptFitsInput, numberGuard, liveCmdLang, langByName, COMMAND_LANGS, langSwitchLine } from './commandLive.js';

describe('Command Center languages', () => {
  it('19 languages, all with a Live code; pt and zh use the codes the docs list', () => {
    expect(COMMAND_LANGS.map((l) => l.code)).toEqual(['hi', 'en', 'bn', 'mr', 'te', 'ta', 'gu', 'kn', 'ml', 'or', 'pa', 'es', 'fr', 'ar', 'pt', 'ru', 'de', 'ja', 'zh']);
    expect(liveCmdLang('pt')?.live).toBe('pt-BR');
    expect(liveCmdLang('zh')?.live).toBe('zh-Hans');
    expect(liveCmdLang('hi-IN')?.code).toBe('hi');
    expect(liveCmdLang('xx')).toBeNull();
    expect(langByName('तमिल')?.code).toBe('ta');
  });

  it.each([
    ['ab Tamil mein bolo', { reply: 'ta' }],
    ['Tamil mein boliye', { reply: 'ta' }],
    ['reply in English', { reply: 'en' }],
    ['speak in Bengali', { reply: 'bn' }],
    ['jawab Hindi mein do', { reply: 'hi' }],
    ['screen Hindi mein karo', { screen: 'hi' }],
    ['screen in english', { screen: 'en' }],
    ['main Tamil mein bolunga', { input: 'ta' }],
    ['I will speak Marathi', { input: 'mr' }],
    ['तमिल में बोलो', { reply: 'ta' }],
  ])('"%s" → %j', (text, want) => {
    expect(parseLanguageSwitch(text)).toEqual(want);
  });

  it.each(['Ravi ka order dikhao', 'aaj ka hisaab', 'Tamil Nadu wale grahak ka order', 'english medium school ki uniform', ''])('"%s" is not a language switch', (text) => {
    expect(parseLanguageSwitch(text)).toBeNull();
  });

  it('script check: input language scripts + Latin only', () => {
    expect(transcriptFitsInput('Ravi ka order dikhao', 'hi')).toBe(true);
    expect(transcriptFitsInput('रवि का ऑर्डर दिखाओ', 'hi')).toBe(true);
    expect(transcriptFitsInput('روی کا آرڈر کھولو', 'hi')).toBe(false); // Urdu script heard for Hindi
    expect(transcriptFitsInput('ரவி ஆர்டர் காட்டு', 'ta')).toBe(true);
    expect(transcriptFitsInput('ரவி ஆர்டர்', 'hi')).toBe(false);
    expect(transcriptFitsInput('রবির অর্ডার', 'bn')).toBe(true);
    expect(transcriptFitsInput('Привет', 'en')).toBe(false);
    expect(transcriptFitsInput('2,000 rupaye', 'en')).toBe(true);
    expect(transcriptFitsInput('anything', 'xx')).toBe(false);
  });

  it('number guard: an added or changed number is caught at once; a missing one at the end of the turn', () => {
    const lines = ['Ravi ji ke liye 2 shirt, 1,600 rupaye, 500 advance. Save karoon?'];
    expect(numberGuard(lines, 'Ravi ji ke liye 2 shirt, 1,600 rupaye', false).ok).toBe(true);
    expect(numberGuard(lines, 'Ravi ji ke liye 2 shirt, 1,700 rupaye', false)).toMatchObject({ ok: false, extra: [1700] });
    expect(numberGuard(lines, 'Ravi ji ke liye 2 shirt, 1,600 rupaye, 500 advance', true).ok).toBe(true);
    expect(numberGuard(lines, 'Ravi ji ke liye 2 shirt, 1,600 rupaye', true)).toMatchObject({ ok: false, missing: [500] });
    expect(numberGuard(lines, 'ரவி ஜிக்கு சேமிக்கவா?', true).ok).toBe(true); // no digits in the transcript: not judged as missing
    expect(numberGuard([], 'Theek hai', true).ok).toBe(true);
    expect(numberGuard([], 'Aapke 3000 rupaye', false).ok).toBe(false); // a number with no line at all
    // European digit grouping is the same number (live eval: fr "2 450", de/pt "2.450")
    expect(numberGuard(['Aaj 2,450 rupaye aaye.'], "Aujourd'hui, 2 450 roupies", true).ok).toBe(true);
    expect(numberGuard(['Aaj 2,450 rupaye aaye.'], 'Heute sind 2.450 Rupien', true).ok).toBe(true);
    expect(numberGuard(['Aaj 2,450 rupaye aaye.'], 'Heute sind 2.540 Rupien', true).ok).toBe(false);
    // other languages: digits only ("pedido do Ravi" is not 2; Bengali digits count)
    expect(numberGuard(['Ravi ji ka order khol diya.'], 'Abri o pedido do Ravi.', true, true).ok).toBe(true);
    expect(numberGuard(['Aaj 2,450 rupaye aaye.'], 'আজ ২,৪৫০ টাকা এসেছে।', true, true).ok).toBe(true);
    expect(numberGuard(['Aaj 2,450 rupaye aaye.'], 'আজ ৩,৪৫০ টাকা', false, true).ok).toBe(false);
  });

  it('language switch line is code-made, no banned words', () => {
    const l = langSwitchLine('hi-IN', { input: 'hi', reply: 'ta', screen: 'hi' });
    expect(l).toContain('Tamil');
    expect(l).not.toMatch(/\bwill\b|guaranteed|proof/i);
    expect(langSwitchLine('en-IN', { input: 'en', reply: 'hi', screen: 'en' })).toMatch(/reply in Hindi/);
  });
});
