# Zubaan: project summary

## 1. The problem
Small shop and workshop owners in India (tailors, mechanics, carpenters, printers) take orders, advances and promises by word of mouth, often with their hands busy. Notebooks get lost and typing apps are slow and English-first. When a customer later disputes a price or a date, there is no record either side trusts.

## 2. What Zubaan is
Zubaan is a voice-first shop assistant. The owner speaks in Hindi or English: an order, a payment, a question. Zubaan shows what it understood on screen and reads it back. Nothing is saved until the owner says "haan" (yes). The customer gets a no-install link where they hear the order and confirm by voice. Every confirmed record joins a timestamped, hash-chained history that supports a claim if a dispute comes up. Voice does the work here, not a chat box. Every button in the app can also be reached by voice.

## 3. Features
Status is taken from FEATURES_CHECK.md and HANDOFF.md. "Working (mock)" means tested with a stand-in for Gemini or Twilio, not the real service.

**Voice & Command Center**
- Gemini Live voice on every page (one session, voice Aoede): Working
- Command Center with the Live Brain, step cards and ghost cursor: Working
- Voice core (mic, hotkeys, live caption): Partly (a test broke on a new selector)
- Brain modes AI / Auto / Classic: Partly (live sample 48/60 = 80%, below the 90% target)
- Help cards ("madad", "yeh kya hai"): Working
- Voice coverage (every control has a voice id): Working, 100%
- Language switch en / hi / kn / mr: Working
- Voice trace panel and Voice Test page: Working

**Orders & Money**
- Voice order with read-back and "haan": Working
- Promise Ledger and payments: Working
- Home stats, Daily Hisaab, Ask your shop: Working
- ChainMind (parts and delays) and FutureSight (orders that may be late, with the reason): Working
- Visual Promise (measurements) and Service DNA (service history): Working
- Baat Pakki (a haggle becomes an order): Working (mock); live text-only 21/23
- Galla Milan (cash count by voice): Partly (navigation is blocked while counting)
- Bolo Aur Becho (shop window from a photo and voice): Working (mock)
- Saakh (income report and share link): Working
- Phone Karega (calls a supplier by voice): Working (mock); not run live

**Customer trust**
- Customer link `/c/<token>` (hear the order, reply haan/nahi): Working; not checked on a real phone
- Baatcheet (searchable slip of customer replies): Working
- Dispute Twin (both versions side by side): Working
- Panch (dispute mediation; both sides must say yes): Working
- Hash chain and chain check: Working
- Live screen updates (SSE): Working

**New features**
- Feature 1, Do Zubaan, Ek Sauda (counter interpreter): Working. Real key, text turns 20/20; not tested with a real mic
- Feature 2, Awaaz Ka Order (customer voice notes become draft orders): Working (mock); real key run on 2 synthetic notes, prompt fix not re-run yet
- Anuvaad (older live translation page): Working (mock); not run live
- Feature 3, Bill Jaanch (check a bill with the camera): Not built
- Feature 4, Karigar Hisaab (piece-rate wages for workers): Not built

## 4. Architecture

```
 Owner's browser (React)                         Server (Node + Express)
 ┌──────────────────────────┐   tool call   ┌─────────────────────────────────┐
 │ Gemini Live (Aoede)      │ ────────────▶ │ /api/command/tool               │
 │  hears speech, picks a   │               │  validatePlan → executePlan     │
 │  tool, speaks code lines │ ◀──────────── │  write? → pending proposal (60s)│
 │ Action Registry          │  read-back    │  read-back from code templates  │
 │  (data-voice ids)        │               │ confirm gate (owner yes, 30s)   │
 │ Ghost cursor, screens    │ ◀── SSE ───── │  → SQLite + hash chain (events) │
 └──────────────────────────┘ /api/stream   │ Model router (lite/strong/embed)│
            ▲  single-use token             │  fallback chain + breaker       │
            └──── /api/voice/live-token ─── │ Key only in server/.env         │
                                            └──────────────┬──────────────────┘
 Customer's phone: /c/<token> link  ◀── WhatsApp (owner presses send) ──┘
```

- **Browser client:** runs one Gemini Live session on every page. Gemini acts only through tools, never speaks first, and says only lines the code wrote.
- **Action Registry:** every control has a `data-voice` id mapped to an action, so voice can press anything on screen.
- **Plan → executor → proposal → gate:** reads and page moves run at once. Writes become a pending proposal; only the owner's yes, checked by code, saves them.
- **Model router:** picks a model per task with a fallback chain. A circuit breaker pauses a model for 5 minutes after a rate limit or 3 failures in a row.
- **Database and hash chain:** SQLite with additive migrations. Each confirmed event's hash covers the previous hash, the payload, the audio fingerprint and the time.
- **Customer link and WhatsApp:** the owner is asked, says yes, WhatsApp opens with the message, and the owner presses send.

## 5. How one voice command works
Example: the owner says **"Ravi ji se 500 mile"** ("I got 500 from Ravi ji").
1. Gemini Live hears the sentence and calls the payment tool with Ravi and 500.
2. The browser sends the tool call to the server, which checks the plan and finds Ravi's open order.
3. Because this is a money write, the server creates a pending proposal (it lasts 60 seconds). Nothing is saved yet.
4. Code builds the read-back from a template, with the new balance computed by code. Gemini speaks that exact line, and the screen shows the same card. The number guard checks she says only the numbers in the line.
5. The owner says "haan". The confirm gate checks it is a real yes inside the 30-second window.
6. The server applies the payment and appends a hash-chained event.
7. A live update over SSE refreshes the Promise Ledger and Daily Hisaab on screen, and the ghost cursor points at what changed.

## 6. Safety and trust
- The AI only proposes. Nothing is saved without the owner's spoken yes, checked by code.
- Code, not AI, does every total, balance and date. Every number the AI extracts is read back.
- Number guard: if the voice says a number that is not in the code's line, the audio is cut and the line is re-sent. After two failures it is shown on screen.
- The Gemini key stays in `server/.env`. The browser gets only single-use, short-lived tokens.
- The hash chain makes later edits detectable; records are never rewritten.
- No audio is stored for helpers, workers or third parties. Voice notes keep only text and a fingerprint.
- WhatsApp never sends by itself; the owner presses send.

## 7. Languages
- **App screen and her voice:** one app language at a time, English by default. Hindi, Kannada and Marathi are also available. Only English and Hindi have been checked for language purity on every page; Kannada and Marathi text is machine-written and unreviewed.
- **Owner input:** Hindi and English (including Roman Hindi).
- **Customer side (interpreter and customer messages):** Hindi, English, Tamil, Telugu, Kannada, Marathi, Bengali, Gujarati, Malayalam, Punjabi and Odia.
- **What was tested:** most suites use typed or fed text. The interpreter was run with a real key on 20 typed turns (Hindi ⇄ Tamil, English ⇄ Kannada). A real-key speed run timed 20 spoken commands on 12 Dec. Real-mic tests in a noisy shop, and a real phone for the customer link, are still to do.

## 8. Tech stack
- **Client:** React, Vite, TypeScript, Tailwind.
- **Server:** Node, Express, TypeScript, better-sqlite3.
- **Shared logic:** pure TypeScript with zod; tests with vitest; browser tests with Playwright.
- **Gemini models by task:**
  - live voice: gemini-3.8-live
  - lite: gemini-3.5-flash-lite, falling back to gemini-3.1-flash-lite and gemini-flash-lite-latest
  - strong: gemini-3.8-flash, falling back to gemini-3.5-flash and gemini-flash-latest
  - embed (meaning search): gemini-embedding-2, falling back to gemini-embedding-001

## 9. Testing
Latest counts (12 Dec):
- Shared unit tests: 1,257. Server tests: 330 (+3 skipped).
- Voice coverage: 271/271.
- Command-live: 78/78. Interpreter browser test: 46/46. Voice-notes browser test: 14/14.
- From the polish pass: acceptance 10/10, browser 7/7, navigation 105/105, top bar 30/30, order card 49/49, connected story 8/8, language purity in English and Hindi.

**Real-key speed** (20 spoken commands, from the end of speech; p50 is the middle value, p90 the slow end): tool call p50 1,075 ms, screen change p50 1,163 ms, first audio p50 1,501 ms.

## 10. What's different
- **Propose, never act:** the AI cannot save, send or change money by itself. A code gate and the owner's yes decide.
- **Both sides confirm:** the customer confirms by voice on a no-install link, or in their own language at the counter. The result is a shared, timestamped record that supports a claim.
- **Built for one trade:** parts delays, measurements, haggling, cash counting and Indian languages, instead of general chat.

## 11. Limitations and what's next
- Bill Jaanch and Karigar Hisaab are designed but not built.
- No real-mic tests in a noisy shop, no customer link on a real phone, and no live phone call yet.
- The live AI planner scored 80% on a 60-case sample, below the 90% target.
- Gemini speed varies. Voice notes took 68–108 seconds each under heavy load. First audio is about 1.5 s; a fallback line is needed for the demo.
- Galla Milan blocks navigation while counting. Some older browser tests fail on outdated selectors.
- Next: Feature 3, then Feature 4, then the final test pass, screenshots and report.
