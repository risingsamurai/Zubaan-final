// Brief 3 P1/P3/P4: server VAD from env, NON_BLOCKING reads, self-echo, the enabled languages she understands.
import { describe, it, expect } from 'vitest';
import { liveVadFromEnv, buildCommandLiveSetup, commandToolDeclarations, isSelfEcho, transcriptFitsAny, APP_UNDERSTOOD_LANGS, appLangSwitchLine, NON_BLOCKING_TOOLS } from './commandLive.js';

describe('server VAD from env', () => {
  it('tuned defaults when unset', () => {
    expect(liveVadFromEnv({})).toEqual({ silenceDurationMs: 700, prefixPaddingMs: 300, startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH', endOfSpeechSensitivity: 'END_SENSITIVITY_LOW' });
  });
  it('overrides, clamped', () => {
    const v = liveVadFromEnv({ LIVE_VAD_SILENCE_MS: '50', LIVE_VAD_PREFIX_MS: '120', LIVE_VAD_START: 'low', LIVE_VAD_END: 'HIGH' });
    expect(v).toEqual({ silenceDurationMs: 200, prefixPaddingMs: 120, startOfSpeechSensitivity: 'START_SENSITIVITY_LOW', endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH' });
  });
  it('goes into realtimeInputConfig.automaticActivityDetection', () => {
    const s: any = buildCommandLiveSetup({ model: 'm', voice: 'Aoede', input: 'hi', reply: 'hi', systemText: 'x', vad: liveVadFromEnv({}) });
    expect(s.realtimeInputConfig.automaticActivityDetection).toMatchObject({ disabled: false, silenceDurationMs: 700 });
  });
});

describe('talk while acting', () => {
  it('reads and page moves NON_BLOCKING; writes, ui_press and the reply report stay BLOCKING', () => {
    const d = Object.fromEntries(commandToolDeclarations(true).map((x) => [x.name, x.behavior]));
    expect(d.nav_open).toBe('NON_BLOCKING');
    expect(d.read_balance_summary).toBe('NON_BLOCKING');
    for (const w of ['order_create', 'order_record_payment', 'order_change_date', 'ui_press', 'report_owner_reply', 'stop', 'end_session', 'set_language']) expect(d[w]).toBe('BLOCKING');
    expect(NON_BLOCKING_TOOLS).not.toContain('order_record_payment');
  });
  it('all BLOCKING when off', () => {
    expect(commandToolDeclarations(false).every((x) => x.behavior === 'BLOCKING')).toBe(true);
  });
});

describe('self-echo', () => {
  it('her own words coming back are echo', () => {
    expect(isSelfEcho('Ravi ka order khol', 'Theek hai, Ravi ka order khol rahi hoon.')).toBe(true);
  });
  it('the owner talking over her is not echo', () => {
    expect(isSelfEcho('nahi Raju ka', 'Theek hai, Ravi ka order khol rahi hoon.')).toBe(false);
    expect(isSelfEcho('ruko', 'ruko')).toBe(false); // one word is never treated as echo
  });
});

describe('one app language', () => {
  it('understands every enabled language; another script is never run', () => {
    expect(transcriptFitsAny('ರವಿ ಆರ್ಡರ್ ತೆರೆಯಿರಿ', APP_UNDERSTOOD_LANGS)).toBe(true);
    expect(transcriptFitsAny('ரவி ஆர்டர்', APP_UNDERSTOOD_LANGS)).toBe(true);
    expect(transcriptFitsAny('Ravi ka order kholo', APP_UNDERSTOOD_LANGS)).toBe(true);
    expect(transcriptFitsAny('روی کا آرڈر کھولو', APP_UNDERSTOOD_LANGS)).toBe(false);
    expect(transcriptFitsAny('রবির অর্ডার', APP_UNDERSTOOD_LANGS)).toBe(false);
  });
  it('setup transcribes all enabled languages', () => {
    const s: any = buildCommandLiveSetup({ model: 'm', voice: 'Aoede', input: 'hi', reply: 'hi', systemText: 'x', understand: APP_UNDERSTOOD_LANGS });
    expect(s.inputAudioTranscription.languageCodes).toEqual(['hi-IN', 'en-IN', 'kn', 'mr', 'ta']);
  });
  it('she confirms a switch in the new language, without banned words', () => {
    expect(appLangSwitchLine('en')).toBe('Okay, English from now on.');
    expect(appLangSwitchLine('hi')).toMatch(/Hindi/);
    for (const c of APP_UNDERSTOOD_LANGS) expect(appLangSwitchLine(c)).not.toMatch(/\bwill\b|guarantee|proof/i);
  });
});
