# ChalkTalk voice workflow

This document describes how ChalkTalk's live voice tutor works, in enough detail for another project to copy it. Everything here is taken from the code as of commit `55e3419`.

---

## 1. Gemini API, model, voice and config

| Item | Value | Where |
|---|---|---|
| API | **Gemini Live API** (bidirectional WebSocket `BidiGenerateContent`), not the separate TTS API | `server/services/geminiLiveProxy.ts`, `src/services/liveAudioClient.ts` |
| Model id | `gemini-3.8-live`, overridable with env `GEMINI_LIVE_MODEL` or the Settings field `geminiLiveModel`. If another model is requested and closes before `setupComplete`, the proxy retries once with `gemini-3.8-live`. | `geminiLiveProxy.ts:44`, `:161` |
| Voice | Prebuilt voice **`Aoede`** | `server/services/liveSetup.ts:28` |
| Response modality | `['AUDIO']` only. Text reaches the UI through `outputAudioTranscription`. | `liveSetup.ts:24` |
| Transcription | `inputAudioTranscription: {}` and `outputAudioTranscription: {}` (both on, default options) | `liveSetup.ts:33-34` |
| Language | **Not set.** There is no `speechConfig.languageCode`, so the model detects the language automatically. | — |
| Speed / temperature / thinking | **Not set.** No speaking-rate, temperature or `thinkingConfig` options. | — |
| VAD / turn detection | **Not set in the setup**, so the server's default automatic activity detection is used. The client also sends a small hint of its own (see §3: `audioStreamEnd` after 900 ms of quiet). | `liveAudioClient.ts:997-1004` |
| System prompt | A long "patient human-like teacher" prompt with drawing-coordinate rules, artifact rules, the YouTube URL and up to 24 000 characters of uploaded-document context | `liveSetup.ts:36-58` |
| Tools | 7 function declarations: `draw_on_screen`, `seek_youtube_video`, `create_interactive_artifact`, `control_canvas_artifact`, `switch_workspace_view`, `control_pen_and_canvas`, `manage_canvas_artifacts` | `liveSetup.ts:59-228` |

The setup frame, which is the first message on the socket:

```ts
// server/services/liveSetup.ts
return {
  setup: {
    model: `models/${modelToUse}`,
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Aoede' } },
      },
    },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    systemInstruction: { parts: [{ text: `You are an inspiring, patient, human-like teacher ...` }] },
    tools: [{ functionDeclarations: [ /* 7 tools */ ] }],
  },
};
```

Most of the "excellent" sound comes from three choices: native-audio output from the Live model (not TTS stitched onto text), the `Aoede` voice, and gapless 24 kHz playback (§3).

---

## 2. How the browser connects and where the key lives

There are **three paths**, tried in this order by `GeminiLiveClient.connect()`:

1. **Server WebSocket proxy (default).** The browser opens `ws(s)://<host>/ws/live` and sends `{type:'init', ...}`. The Node server (`attachGeminiLiveProxy`) opens the upstream socket to
   `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=<GEMINI_API_KEY>`
   and relays messages both ways. The key stays on the server.
2. **Ephemeral token (serverless / Vercel).** `GET /api/health` returns `liveProxyAvailable: false` when `VERCEL` is set, and the same path runs if the proxy socket fails before `ready`. The browser `POST`s `/api/live/token`, and the server mints a token with `@google/genai`:
   ```ts
   const ai = new GoogleGenAI({ apiKey: envApiKey, apiVersion: 'v1alpha' });
   const tok = await ai.authTokens.create({ config: {
     uses: 2,
     expireTime: new Date(Date.now() + 30 * 60_000).toISOString(),
     newSessionExpireTime: new Date(Date.now() + 2 * 60_000).toISOString(),
   }});
   ```
   The browser then connects straight to
   `wss://.../v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=<token>` and sends the `setupFrame` the server returned.
3. **Browser API key (Settings).** If the user typed a key in Settings, `/api/live/token` returns `directMode: 'apiKey'`, and the browser connects with `?key=<user key>` in the URL.

**Where the key lives**
- Server: `GEMINI_API_KEY` in `.env` (see `.env.example`), read with `dotenv`.
- Optional user key: stored in `localStorage['atelier_live_settings_v2'].geminiApiKey` (`src/App.tsx:43,386`).

**Is the key in the client bundle?** **No.** There are no `VITE_*` variables and nothing reads `import.meta.env` for a key, so the server key never reaches the JS bundle. Two caveats:
- A key typed into Settings sits in `localStorage` in plain text, goes into the WebSocket URL, and is sent to the server in the `init` message.
- The ephemeral token mint sets no `liveConnectConstraints`, so a token holder can choose any model or setup.

---

## 3. Audio pipeline

### Mic capture — `startMic()` (`liveAudioClient.ts:964`)
```ts
this.micStream = await navigator.mediaDevices.getUserMedia({
  audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
});
this.inputCtx = new AudioContext();                       // device rate, usually 48 kHz
this.processor = this.inputCtx.createScriptProcessor(4096, 1, 1);   // NOT an AudioWorklet
source.connect(processor); processor.connect(silentGain /* gain 0 */); silentGain.connect(destination);
```
- Uses a **ScriptProcessorNode** (deprecated, runs on the main thread) with a 4096-sample buffer, about 85 ms at 48 kHz.
- Each buffer is downsampled to **16 kHz** by box-averaging (`downsampleTo16k`), clamped to **Int16 PCM little-endian**, base64-encoded, and sent as `realtimeInput.audio` with `mimeType: 'audio/pcm;rate=16000'`.
- The mic level for the UI is `min(1, rms*8)` over every 4th sample.
- Client "VAD" hint: when `rms > 0.004` speech is marked active; after **900 ms** below that level the client sends `realtimeInput.audioStreamEnd: true`. Audio frames keep streaming either way; the real turn-taking comes from the server-side VAD.
- The mic starts only after `setupComplete` / `ready`. The client then sends a text turn ("Greet me warmly in one short sentence…") so the teacher speaks first.

### Receiving and playback — `playPcm24k()` (`liveAudioClient.ts:1019`)
```ts
this.outputCtx = new AudioContext({ sampleRate: 24000 });   // created synchronously in the click handler
const buf = outputCtx.createBuffer(1, float32.length, 24000);
const startAt = Math.max(now + 0.02, this.nextPlayTime);    // gapless queue
src.start(startAt);
this.nextPlayTime = startAt + buf.duration;
this.activeSources.push(src);
```
- Input is base64 Int16 PCM, mono, at **24 kHz**, converted to Float32 by dividing by 32768.
- Each chunk becomes its own `AudioBufferSourceNode`, scheduled back to back on a running `nextPlayTime` cursor with a 20 ms lead. That cursor is what keeps the voice smooth.
- `onTeacherSpeaking(true)` fires when a chunk is queued, and `false` when the last active source ends.
- The output context is unlocked inside the user's click by playing a 1-sample silent buffer (`connect()` lines 584-601).

### Interruption / barge-in
- The server sends `serverContent.interrupted`. The client then runs `stopPlayback()`: it calls `.stop()` on every queued source, clears the list, resets `nextPlayTime = 0` and calls `onTeacherSpeaking(false)`.
- Barge-in works because the mic **keeps streaming while the model speaks**, so the server VAD hears the user and cuts the model off.

### Echo handling
- This relies only on the browser's `echoCancellation: true` constraint. The client does no gating or ducking of its own while the model speaks. Playback and capture use separate `AudioContext`s, and Chrome's AEC still treats the page's output as the echo reference.

### Queued text turns ("auto-wake")
`sendTextTurn(text, {waitForSpeechEnd:true})` holds the text until the model finishes speaking (`isServerTurnActive` false and no active sources), then sends it 260 ms after the playback queue drains. This stops tool results from talking over the voice.

---

## 4. The bottom voice pill ("SPEAKING · mic · END")

**File:** `src/components/InteractiveCanvas.tsx`. It is inline JSX, not a separate component, and appears twice:
- the floating pill at the bottom centre of the canvas, `InteractiveCanvas.tsx:1716-1766`
- a smaller copy in the YouTube panel, `:1327-1375`

**States.** There are only three visible states, plus the not-connected button:

| Condition | Dot | Label |
|---|---|---|
| `teacherSpeaking` | green `#4ADE80` + `animate-pulse` | `SPEAKING` |
| `micMuted` | slate | `MUTED` |
| otherwise | coral `#FF5D22` if `micLevel > 0.1`, else slate `#94A3B8` | `LISTENING` + 4-bar level meter |
| `liveStatus !== 'connected'` | — | `SplitSessionButton` "Start the session" / spinner "Connecting..." |

There is **no "thinking" and no "ended" state** in the pill. `isThinking` exists in `App.tsx`, but it only drives the Flash-tutor text panel.

**Animation:**
- The dot uses Tailwind `animate-pulse` while speaking.
- The level meter is 4 bars with thresholds `[0.1, 0.3, 0.55, 0.8]`. Each bar is `h-2.5` coral when `micLevel >= thresh`, else `h-1 white/25`, with `transition-all`.
```tsx
{[0.1, 0.3, 0.55, 0.8].map((thresh, i) => (
  <span key={i} className={`w-[2.5px] rounded-[1px] transition-all ${
    micLevel >= thresh ? 'bg-[#FF5D22] h-2.5' : 'bg-white/25 h-1'}`} />
))}
```
- Pill shell: `rounded-full bg-[#0D1520] text-white px-3.5 py-1.5 shadow-md`. The label is `font-mono text-[10px] uppercase tracking-wider`. The mic button is `bg-white/15` with a `Mic`/`MicOff` icon. END is coral `bg-[#FF5D22]` with a `PhoneOff` icon.

**How it hooks into audio state** (`App.tsx:142-146, 748-763, 1641-1651`):
```ts
const client = new GeminiLiveClient({
  onStatus: (s) => setLiveStatus(s),                    // connecting/connected/disconnected/error
  onMicLevel: (lvl) => setMicLevel(lvl),                // from ScriptProcessor RMS
  onTeacherSpeaking: (sp) => setTeacherSpeaking(sp),    // from playback queue
  ...
});
// props → <InteractiveCanvas liveStatus micMuted micLevel teacherSpeaking
//          onToggleLiveSession={toggleLiveSession}
//          onToggleMicMute={() => { setMicMuted(!m); liveClientRef.current?.setMuted(!m); }} />
```
`setMuted(true)` keeps the mic open but stops sending frames (and sends `audioStreamEnd`). END calls `toggleLiveSession`, which calls `client.disconnect()`.

---

## 5. Tool calls → app actions

1. Gemini sends `toolCall.functionCalls: [{id, name, args}]`.
2. **The proxy (or the direct client) immediately answers** `toolResponse.functionResponses[{id, name, response:{result:{ok:true,status:'rendered_for_student'}}}]`. It does this **before** the app has done anything (`geminiLiveProxy.ts:131-148`, `liveAudioClient.ts:849-864`).
3. The calls are forwarded to the browser (`{type:'tool_call', calls}`), and `onToolCall` in `App.tsx:781-903` dispatches on `call.name`:
   - `draw_on_screen` → clamps coordinates to 0.02–0.98, builds a `CanvasAnnotation` and calls `setAnnotations`.
   - `control_pen_and_canvas` → sets color/tool, clears or removes annotations.
   - `manage_canvas_artifacts` → deletes or clears surfaces.
   - `seek_youtube_video` → sets `ytSeekRequest`.
   - `create_interactive_artifact` → **hands off to a second model** (`askTutor(..., {fromLiveHandoff:true})` → `/api/tutor/explain` → Gemini Flash). When that returns, the result goes back to Live with `sendTextTurn(..., {waitForSpeechEnd:true})`.
   - `control_canvas_artifact` → updates `artifactControlsById`.
   - `switch_workspace_view` → `applyUiAction(args)`.

Other context is pushed in as well: canvas snapshots (`realtimeInput.video`, JPEG) **every 2.5 s** while connected (`App.tsx:398-413`), and document/context updates as `clientContent` with `turnComplete:false`.

---

## 6. File map

| File | Role |
|---|---|
| `server/services/liveSetup.ts` | Builds the setup frame: model, voice, modalities, transcription, system prompt, tools |
| `server/services/geminiLiveProxy.ts` | `ws` server at `/ws/live`; upstream socket, message translation, auto tool responses, model fallback |
| `server/app.ts` | `/api/health` (`liveProxyAvailable`), `/api/live/token` (ephemeral token mint) |
| `server/index.ts` | HTTP server and `attachGeminiLiveProxy(server)` |
| `api/index.ts`, `vercel.json` | Vercel entry (no WebSocket, so the token path is used) |
| `vite.config.ts` | Dev proxy for `/api` and `/ws` (`ws: true`) to `:3000` |
| `src/services/liveAudioClient.ts` | `GeminiLiveClient`: connect paths, mic capture, 24 kHz playback, barge-in, queued text turns |
| `src/App.tsx` | Session toggle, state (`liveStatus`, `micLevel`, `teacherSpeaking`, `micMuted`), tool dispatch, frame loop |
| `src/components/InteractiveCanvas.tsx` | The voice pill markup (two copies) |
| `src/components/SettingsModal.tsx` | Optional browser-side key / model override |
| `.env.example` | `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL=gemini-3.8-live` |

Wire protocol between the browser and the proxy (JSON):
- client → server: `init`, `audio{data}`, `audio_end`, `frame{data}`, `text{text}`, `context_update{contextText,images}`
- server → client: `ready{model}`, `audio{data,mimeType}`, `transcript{role:'student'|'teacher',text}`, `text`, `interrupted`, `turn_complete`, `tool_call{calls}`, `error{code,message}`, `closed{code,reason}`

---

## 7. Known problems seen in the code

1. **ScriptProcessorNode, not AudioWorklet.** It is deprecated and runs on the main thread, so heavy React renders can cause audio glitches.
2. **Crude downsampling.** The box-average has no proper low-pass filter, so a little aliasing is possible.
3. **No `languageCode`.** Speech can be transcribed or answered in the wrong language, which matters for Hindi/Hinglish.
4. **No `thinkingConfig`, and `part.text` is forwarded.** The proxy forwards any `modelTurn.parts[].text` as `{type:'text'}`. With a thinking model those parts can be reasoning text. The client currently ignores `text`, but anything that shows it would leak reasoning.
5. **Tool calls are acknowledged before they run.** The `ok:true` response is fake, so the model cannot learn that an action failed.
6. **No auth on `/ws/live` or `/api/live/token`.** Anyone who can reach the server can use its key or mint tokens.
7. **Unconstrained ephemeral tokens.** There are no `liveConnectConstraints`, and `uses: 2`.
8. **User key in `localStorage` and in URLs.** It is visible to any script on the page and appears in network logs.
9. **Echo depends on browser AEC alone.** On laptop speakers without headphones the model can hear itself and interrupt itself, because nothing gates or ducks the mic while it speaks.
10. **Client `audioStreamEnd` hint.** It fires after 900 ms below a fixed RMS of 0.004, which noise suppression in noisy rooms can defeat. It also fires while frames keep streaming.
11. **No session resumption.** `goAway`, `sessionResumptionUpdate` and context-window compression are not handled, so long sessions just close.
12. **Transcript merging by a 4.5 s heuristic.** Turns can merge or split wrongly.
13. **Pill has no thinking or ended state**, and the pill markup is duplicated in two places.
14. **Model fallback only on close before `setupComplete`.** Errors that happen mid-session are not retried.
