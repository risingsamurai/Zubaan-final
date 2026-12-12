// server/voiceMode.ts — ZUBAAN_VOICE_MODE (server/.env only; the browser reads it from GET /api/config and cannot change it).
//   gemini_only (default): Gemini Live is the only ear and the only voice on every page. No browser speech
//     recognition, no browser voice, no automatic Classic takeover. If Gemini drops, the app reconnects and stays usable by tap.
//   hybrid: the older behaviour (browser voice / recognizer and the Classic brain step in when Gemini is not there).
export type VoiceMode = 'gemini_only' | 'hybrid';

export function voiceMode(env: NodeJS.ProcessEnv = process.env): VoiceMode {
  return String(env.ZUBAAN_VOICE_MODE || '').trim().toLowerCase() === 'hybrid' ? 'hybrid' : 'gemini_only';
}
