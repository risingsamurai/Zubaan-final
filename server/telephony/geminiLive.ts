// server/telephony/geminiLive.ts — one Gemini Live session per phone call, server to server.
// Docs (checked Dec 2026): https://ai.google.dev/gemini-api/docs/live (now served from aistudio.google.com/docs/live-api)
//   wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=…
//   setup -> setupComplete; realtimeInput.audio (audio/pcm;rate=16000); serverContent.modelTurn audio (PCM 24 kHz);
//   inputTranscription / outputTranscription; toolCall.functionCalls -> toolResponse.functionResponses.
// The key stays on the server (query parameter of a server-side socket; never logged). Customer-link data never goes here.
import WebSocket from 'ws';
import { CALL_TOOLS } from '@zubaan/shared';

export interface LiveCallbacks {
  onReady(): void;
  onAudio(pcm24kB64: string): void;
  onInterrupted(): void;
  onTheirWords(text: string): void;
  onAiWords(text: string): void;
  onToolCall(id: string, name: string, args: Record<string, unknown>): void;
  onClose(reason: string): void;
}

export interface LiveSession {
  sendAudio(pcm16kB64: string): void;
  sendText(text: string): void;
  toolResponse(id: string, name: string, result: Record<string, unknown>): void;
  close(): void;
}

export const LIVE_DEFAULT_MODEL = 'gemini-4-live';

export function liveUrl(env: NodeJS.ProcessEnv = process.env): string {
  const base = env.GEMINI_LIVE_URL || 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
  return `${base}?key=${encodeURIComponent(env.GEMINI_API_KEY || '')}`;
}

/** Only these two tools exist on a call. */
export const CALL_TOOL_DECLARATIONS = [
  {
    name: 'record_answer',
    description: "Save the other person's answer, in their own words. Do not convert or guess dates or amounts.",
    parameters: { type: 'OBJECT', properties: { answer_text: { type: 'STRING', description: 'What they said, word for word' } }, required: ['answer_text'] },
  },
  {
    name: 'end_call',
    description: 'End the call politely (after the answer, or if they are busy, ask to stop, or it is a wrong number).',
    parameters: { type: 'OBJECT', properties: { reason: { type: 'STRING' } } },
  },
];
if (CALL_TOOL_DECLARATIONS.map((t) => t.name).join() !== CALL_TOOLS.join()) throw new Error('call tool list drifted');

export function openLiveSession(opts: { systemText: string; languageCode: string; voice?: string; model?: string; env?: NodeJS.ProcessEnv }, cb: LiveCallbacks): LiveSession {
  const env = opts.env || process.env;
  const ws = new WebSocket(liveUrl(env));
  let ready = false;
  let closed = false;
  const send = (obj: unknown) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); };

  ws.on('open', () => {
    send({
      setup: {
        model: `models/${opts.model || env.GEMINI_LIVE_MODEL || LIVE_DEFAULT_MODEL}`,
        generationConfig: { responseModalities: ['AUDIO'] },
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: opts.voice || env.GEMINI_LIVE_VOICE || 'Leda' } }, languageCode: opts.languageCode },
        systemInstruction: { parts: [{ text: opts.systemText }] },
        tools: [{ functionDeclarations: CALL_TOOL_DECLARATIONS }],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
    });
  });

  ws.on('message', (raw) => {
    let m: any;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (m.setupComplete) { ready = true; cb.onReady(); return; }
    if (m.toolCall?.functionCalls) {
      for (const f of m.toolCall.functionCalls) cb.onToolCall(String(f.id || ''), String(f.name || ''), (f.args || {}) as Record<string, unknown>);
    }
    const sc = m.serverContent;
    if (sc) {
      if (sc.interrupted) cb.onInterrupted();
      for (const p of sc.modelTurn?.parts || []) {
        if (p.inlineData?.data && String(p.inlineData.mimeType || 'audio/pcm').startsWith('audio/')) cb.onAudio(p.inlineData.data);
      }
      if (sc.inputTranscription?.text) cb.onTheirWords(String(sc.inputTranscription.text));
      if (sc.outputTranscription?.text) cb.onAiWords(String(sc.outputTranscription.text));
    }
    if (m.goAway) { /* the 90 s call limit is far below the session limit; nothing to resume */ }
  });

  const finish = (why: string) => { if (!closed) { closed = true; cb.onClose(why); } };
  ws.on('close', (code) => finish(ready ? `closed:${code}` : `setup_failed:${code}`));
  ws.on('error', () => finish('error'));

  return {
    sendAudio: (b64) => { if (ready) send({ realtimeInput: { audio: { data: b64, mimeType: 'audio/pcm;rate=16000' } } }); },
    sendText: (text) => send({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } }),
    toolResponse: (id, name, result) => send({ toolResponse: { functionResponses: [{ id, name, response: result }] } }),
    close: () => { try { ws.close(); } catch { /* already closed */ } finish('closed_by_us'); },
  };
}
