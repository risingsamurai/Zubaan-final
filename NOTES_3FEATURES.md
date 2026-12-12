# Notes before Galla Milan, Baat Pakki and Panch

What exists today (checked in the code on 10 Dec 2026), and what the three features build on.

## Orders and payments
- **Orders** are rows in `commitments`: `total_amount`, `advance_paid`, `balance`, `delivery_date`, `status`, `current_version`. They are created only by `executeProposal()` in `server/routes/api.ts` (kind `order.new`), after the owner says "haan".
- **Payments** are `order.payment` proposals. On "haan", `executeProposal` lowers `balance`, adds the amount to `advance_paid`, and appends a `payment` event with the payload `{action, amount, new_balance, overpayment}`.
- **Daily Hisaab "collected"**:
  - The "all" range is `SUM(advance_paid)`.
  - A date range sums the money in `created` and `payment` events (`eventMoney()` in `server/saakh.ts`, used by `collectedInRange()` in `server/shopQueries.ts`, IST ranges).
  - Galla must use this same function.
- **Payment mode** (cash or UPI) is **not stored anywhere**. Galla adds a nullable `events.mode` column; null means unknown, and nothing writes it yet. A mode the owner confirms later is a *new correction event*. Unknown mode counts as cash in the expected amount, and the screen says how many were unknown.
- **Expenses, owner withdrawals and the opening float** are **not stored anywhere**. Galla adds an insert-only `cash_entries` table (kinds `opening`, `expense`, `withdrawal`), written after "haan".

## Event append (hash chain)
- `events` holds one chain per commitment: `version`, `type`, `actor`, `payload_json`, `audio_id`, `prev_hash`, `hash`, `created_at`.
- The hash is `computeHash(prev_hash, payload, audio_sha256 or '', created_at)` (`server/hashchain.ts`, unchanged). `verifyChain()` accepts any event type.
- There is no shared append helper; each writer appends inline:
  1. read the last hash (`GENESIS` if none)
  2. compute the hash
  3. insert the event
  4. bump `commitments.current_version`
- Corrections in Galla, Baat Pakki and Panch append **new** events (`correction`, `settlement`) the same way, with a payload that names the event they refer to. Existing events are never updated.

## Clips
- Customer clips are `recordings` rows (`actor`, `path`, `mime`, `sha256`, `transcript`, `consent_text`). The file is `server/data/audio/<sha256>.webm`. The event's `audio_id` points to the recording, so its sha256 is inside the hash.
- Bolo Aur Becho keeps the owner's product voice under `data/products/`.
- Phone calls store no audio.
- Baat Pakki keeps haggle audio in memory only; it is never written.

## Translator and Gemini adapter (server only; the key is never sent to the client)

| Use | File | Model (env) |
|---|---|---|
| Brain (function calling) | `server/providers/gemini.ts` | `gemini-3.5-flash-lite` (`GEMINI_MODEL`) |
| Anuvaad / descriptions | `server/providers/geminiTranslate.ts` | same model; `GEMINI_API_BASE` for mocks |
| Voice (TTS) | `server/providers/geminiTts.ts` | `gemini-3.8-flash-lite-tts`, voice Leda |
| Product photo | `server/providers/geminiVision.ts` | same model, structured JSON output |
| Phone calls | `server/telephony/geminiLive.ts` | `gemini-4-live` (`GEMINI_LIVE_MODEL`) |
| Classic fallback | `server/providers/llm.ts` (rules / Groq) | `llama-3.3-70b-versatile` if a Groq key exists |

Docs:
- https://ai.google.dev/gemini-api/docs/structured-output
- https://ai.google.dev/gemini-api/docs/live
- https://ai.google.dev/gemini-api/docs/audio

Rules that carry over:
- The AI only picks tools or returns raw spans; code parses money, quantities and dates (IST).
- Money and date lines come from i18n templates.
- With no key, each feature says "not set up" and offers its fallback.
