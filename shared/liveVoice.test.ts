import { describe, it, expect } from 'vitest';
import {
  buildBrowserLiveSetup, liveLanguageCode, liveAudioParts, spokenNumbersMatch, pillStateOf, sayTurn, transcriptFitsLanguage, finalReplyText,
  LIVE_BROWSER_MODEL_DEFAULT, LIVE_BROWSER_VOICE_DEFAULT, LIVE_TURN_TOOL, LIVE_CONSTRAINED_WS,
} from './liveVoice.js';

describe('liveLanguageCode', () => {
  it('passes Hindi and English through', () => {
    expect(liveLanguageCode('hi-IN')).toBe('hi-IN');
    expect(liveLanguageCode('en-IN')).toBe('en-IN');
    expect(liveLanguageCode('hi')).toBe('hi-IN');
  });
  it('has no Live language for Kannada, Marathi or junk', () => {
    expect(liveLanguageCode('kn-IN')).toBeNull();
    expect(liveLanguageCode('mr-IN')).toBeNull();
    expect(liveLanguageCode('')).toBeNull();
    expect(liveLanguageCode(undefined)).toBeNull();
  });
});

describe('buildBrowserLiveSetup', () => {
  it('uses the ChalkTalk model and voice with AUDIO only', () => {
    const s = buildBrowserLiveSetup({ lang: 'hi-IN' });
    expect(s.model).toBe(`models/${LIVE_BROWSER_MODEL_DEFAULT}`);
    expect(LIVE_BROWSER_MODEL_DEFAULT).toBe('gemini-3.8-live');
    expect(s.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe(LIVE_BROWSER_VOICE_DEFAULT);
    expect(LIVE_BROWSER_VOICE_DEFAULT).toBe('Aoede');
    expect(s.generationConfig.responseModalities).toEqual(['AUDIO']);
  });
  it('fixes the language for speech and both transcriptions', () => {
    for (const lang of ['hi-IN', 'en-IN'] as const) {
      const s = buildBrowserLiveSetup({ lang });
      expect(s.generationConfig.speechConfig.languageCode).toBe(lang);
      expect(s.inputAudioTranscription.languageCodes).toEqual([lang]);
      expect(s.outputAudioTranscription.languageCodes).toEqual([lang]);
    }
  });
  it('never asks for thoughts', () => {
    expect(buildBrowserLiveSetup({ lang: 'en-IN' }).generationConfig.thinkingConfig.includeThoughts).toBe(false);
  });
  it('declares only the turn tool, which carries no data', () => {
    const decls = buildBrowserLiveSetup({ lang: 'hi-IN' }).tools[0].functionDeclarations;
    expect(decls.map((d) => d.name)).toEqual([LIVE_TURN_TOOL]);
    expect(decls[0].parameters.properties).toEqual({});
  });
  it('tells the model never to answer by itself and never to change numbers', () => {
    const text = buildBrowserLiveSetup({ lang: 'hi-IN' }).systemInstruction.parts[0].text;
    expect(text).toMatch(/never answer/i);
    expect(text).toMatch(/word for word/i);
    expect(text).toMatch(/Never change, round, convert or add numbers/);
    expect(text).toMatch(/Never speak your reasoning/);
  });
  it('accepts model and voice overrides', () => {
    const s = buildBrowserLiveSetup({ lang: 'en-IN', model: 'models/x-live', voice: 'Leda' });
    expect(s.model).toBe('models/x-live');
    expect(s.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Leda');
  });
  it('connects to the constrained v1beta endpoint', () => {
    expect(LIVE_CONSTRAINED_WS).toMatch(/v1beta\.GenerativeService\.BidiGenerateContentConstrained$/);
  });
});

describe('liveAudioParts', () => {
  it('keeps audio and drops thoughts and text', () => {
    const sc = {
      modelTurn: {
        parts: [
          { thought: true, text: 'I should greet the user' },
          { thought: true, inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'THOUGHT' } },
          { text: 'plain text' },
          { inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAA' } },
          { inlineData: { mimeType: 'image/png', data: 'IMG' } },
        ],
      },
    };
    expect(liveAudioParts(sc)).toEqual(['AAA']);
  });
  it('handles empty content', () => {
    expect(liveAudioParts(undefined)).toEqual([]);
    expect(liveAudioParts({})).toEqual([]);
  });
});

describe('spokenNumbersMatch', () => {
  it('passes when the amount is said as written (digits vs words)', () => {
    expect(spokenNumbersMatch('Ramesh ka 2000 rupaye baaki', 'Ramesh ka do hazaar rupaye baaki').ok).toBe(true);
    expect(spokenNumbersMatch('do hazaar rupaye', '2,000 rupaye').ok).toBe(true);
  });
  it('fails when the model changed an amount', () => {
    const r = spokenNumbersMatch('2000 rupaye baaki', '3000 rupaye baaki');
    expect(r.ok).toBe(false);
    expect(r.missing).toEqual([2000]);
    expect(r.extra).toEqual([3000]);
  });
  it('fails when the model added a number', () => {
    expect(spokenNumbersMatch('Order save karoon?', 'Order 5 save karoon?').ok).toBe(false);
  });
  it('passes lines without numbers', () => {
    expect(spokenNumbersMatch('Haan bolo', 'Haan bolo').ok).toBe(true);
  });
});

describe('pillStateOf', () => {
  it('maps every session state', () => {
    expect(pillStateOf({ sessionState: 'LISTENING', awaitingHaan: false, ended: false })).toBe('listening');
    expect(pillStateOf({ sessionState: 'LISTENING', awaitingHaan: true, ended: false })).toBe('waiting-haan');
    expect(pillStateOf({ sessionState: 'THINKING', awaitingHaan: true, ended: false })).toBe('thinking');
    expect(pillStateOf({ sessionState: 'SPEAKING', awaitingHaan: true, ended: false })).toBe('speaking');
    expect(pillStateOf({ sessionState: 'IDLE', awaitingHaan: false, ended: true })).toBe('ended');
    expect(pillStateOf({ sessionState: 'IDLE', awaitingHaan: false, ended: false })).toBeNull();
  });
});

describe('transcriptFitsLanguage', () => {
  it('accepts Hinglish, Devanagari, English, digits and ₹', () => {
    expect(transcriptFitsLanguage('Ramesh ka order 2000 ka', 'hi-IN')).toBe(true);
    expect(transcriptFitsLanguage('रमेश का ऑर्डर ₹2,000', 'hi-IN')).toBe(true);
    expect(transcriptFitsLanguage('open the ledger, please!', 'en-IN')).toBe(true);
    expect(transcriptFitsLanguage('haan', 'hi-IN')).toBe(true);
  });
  it('rejects speech written in another script', () => {
    expect(transcriptFitsLanguage('رمیش کا آرڈر', 'hi-IN')).toBe(false); // Urdu
    expect(transcriptFitsLanguage('রমেশের অর্ডার', 'hi-IN')).toBe(false); // Bengali
    expect(transcriptFitsLanguage('ರಮೇಶ್', 'en-IN')).toBe(false); // Kannada
    expect(transcriptFitsLanguage('Ramesh ਦਾ order', 'hi-IN')).toBe(false); // mixed Gurmukhi
  });
});

describe('finalReplyText', () => {
  it('drops thought parts', () => {
    expect(finalReplyText([{ thought: true, text: 'The user wants Hindi so I will' }, { text: 'Namaste' }])).toBe('Namaste');
  });
  it('removes inline think blocks, closed or not', () => {
    expect(finalReplyText([{ text: '<think>plan the answer</think>{"a":1}' }])).toBe('{"a":1}');
    expect(finalReplyText([{ text: 'Haan <thinking>hmm' }])).toBe('Haan');
  });
  it('ignores non-text parts and bad input', () => {
    expect(finalReplyText([{ inlineData: { data: 'x' } }, { text: 'ok' }])).toBe('ok');
    expect(finalReplyText(undefined)).toBe('');
  });
});

describe('sayTurn', () => {
  it('prefixes the line', () => {
    expect(sayTurn('Namaste')).toBe('SAY: Namaste');
  });
});
