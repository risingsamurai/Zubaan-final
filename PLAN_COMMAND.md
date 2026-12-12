# Plan: Command Center with Gemini Live tools

Written 10 Dec 2026, before coding. The finale is on 13 Dec, and the app must stay demo-ready after every phase.

## Features exposed as tools

These features are marked **Working** in FEATURES_CHECK.md.

| Feature | Read / navigate tools | Write tools (propose only, need "haan") |
|---|---|---|
| Home, Promise Ledger, Commitment Detail | `nav_open`, `nav_home`, `nav_back`, `order_open`, `read_order_lookup`, `read_balance_summary`, `read_due_this_week`, `read_order_history` | `order_create`, `order_record_payment`, `order_change_date`, `payment_record` |
| ChainMind | `read_blocked_orders` | `dependency_add`, `dependency_report_delay` |
| FutureSight | `read_risk_list` | — |
| Visual Promise | `nav_open` | `spec_create` |
| Dispute Twin | `nav_open` | `dispute_propose` |
| Service DNA | `nav_open` | `service_add_record` |
| Daily Hisaab | `read_daily_hisaab` | — |
| Baatcheet slips | `list_slips`, `search_slips`, `open_slip`, `get_slip_summary`, `latest_customer_reply` | — |
| Ask your shop | `read_business_query` | — |
| Screen helpers | `ui_search`, `ui_scroll`, `ui_verify_record`, `ui_play_voice`, `read_latest_customer_clip` | — |
| Command Center only (handled in the browser) | `open_command_center`, `exit_command_center`, `set_language`, `stop` | — |

## Features not exposed

These are greyed out and say "not ready yet". The reason comes from FEATURES_CHECK.md.

| Feature | Verdict | Why not exposed |
|---|---|---|
| Galla Milan | Partly | While counting, every unparsed line is taken as a count. |
| Customer link | Partly | The guest page mixes scripts, so `send_to_customer`, `ui_copy_link` and `ui_open_whatsapp` are not tools. |
| Brain modes, Gemini TTS | Partly | Live accuracy is below the bar. |
| Settings brain-mode change | — | Kept out of the Live tool list on purpose. |

## How a tool call runs

1. Gemini sends a `toolCall`.
2. The browser posts it to `POST /api/command/tool` on the server.
3. The server checks the step with `validatePlan` (zod, at most 4 steps).
4. The server runs it with `executePlan`, the existing executor, which stops at the first write.
5. A write becomes a pending proposal with a code-made read-back. It is saved only through the existing "haan" gate.
6. The browser applies the result with the existing `runBrainSteps`, in quiet mode, which collects the lines instead of speaking them.
7. Only then does the browser send the `toolResponse` to Gemini, carrying `{ok, say, error}` and the real result.
8. Gemini speaks the `say` line. The number guard compares Gemini's output transcript with that line. If a number is wrong or added, the guard cuts the audio and the browser voice says the line instead.
9. While a proposal is pending, tool calls are refused with `WAITING_FOR_OWNER`. The owner's words then go to the existing confirm path, which uses the restricted classifier.

## Live API options confirmed in the docs

These were read on 10 Dec 2026 from ai.google.dev, which redirects to aistudio.google.com/docs.

- **Ephemeral tokens:** `POST v1beta/auth_tokens` with `uses`, `expireTime`, `newSessionExpireTime` and `bidiGenerateContentSetup`. The setup locks the model and config. The browser uses `access_token` on the v1beta constrained endpoint.
- **Function calling is non-blocking by default** on `gemini-3.8-live` and `gemini-4-live`. Every declaration is therefore set to `behavior: "BLOCKING"`, so the model waits for the app's real result. `scheduling` (INTERRUPT / WHEN_IDLE / SILENT) is not used.
- **Session resumption:** `sessionResumption: {}`, then `sessionResumptionUpdate {resumable, newHandle}`. A handle is valid for 2 hours. To resume, pass `sessionResumption: {handle}`. `goAway {timeLeft}` warns before the connection is dropped (about every 10 minutes). The docs show `contextWindowCompression: {slidingWindow: {}}`.
- **Languages:** the Live table lists 99 languages, including hi, bn, mr, te, ta, gu, kn, ml, or, pa, en-IN, es, fr, ar, pt-BR, pt-PT, ru, de, ja, zh-Hans and zh-Hant. `speechConfig.languageCode` is supported on 3.8 and 4.
- **Voices:** 30 preset voices on 3.8. Aoede is described as "Breezy" and Leda as "Youthful".
- **Models:** `gemini-4-live` (current) and `gemini-3.8-live` (previous generation).

## Phase order

1. **Phase A:** model and voice probe; protect the token endpoint.
2. **Phase B:** tools through the executor; tool response sent only after the app acts; number guard.
3. **Phase C:** separate input, reply and screen languages; script restriction.
4. **Phase D:** natural yes in every enabled language.
5. **Phase E:** Command Center UI on top of the existing CommandMode.
6. **Phase F:** speed, pre-warm, fallbacks.
7. **Phase G:** inner-module UI polish, only if A to F pass.
