# Zubaan

## What it is
- Zubaan is a voice-first assistant for small shop and workshop owners in India: tailors, mechanics, carpenters and printers.
- The owner speaks orders, payments and questions. The customer confirms by voice on a no-install link.
- Built for the Wispr voice-first hackathon (Scaler). The on-campus finale is 13 Dec 2026. Judges check, in order:
  1. Is voice essential?
  2. Is it specific?
  3. Does the demo work?
- The customer's clips are kept in a hash-chained history. Describe it only as a "timestamped record that supports a claim".

## Tech stack
- Client: React + Vite + TypeScript + Tailwind.
- Server: Node + Express + TypeScript, with better-sqlite3 and additive migrations (`server/migrations/001..011`).
- Shared: pure TypeScript in `shared/`, with zod and vitest. Playwright drives the browser suites (`scripts/`).
- Voice: Gemini Live (voice Aoede) in the browser, using single-use ephemeral tokens from `POST /api/voice/live-token`. The key never reaches the browser.
- The default voice mode is `gemini_only` (`server/voiceMode.ts`). `ZUBAAN_VOICE_MODE=hybrid` keeps the old browser-speech path.
- Live data updates reach the browser over Server-Sent Events at `/api/stream`.

## Architecture
- **App-level Live session:** one Gemini Live session runs on every page.
  - It is pre-warmed on the first click (`client/voice/liveVoice.ts`, `hybridEar.ts`).
  - Gemini acts only through tools. It never speaks first. It says only lines the code made for it.
- **Tools:**
  - The Tool Registry is `shared/tools.ts`.
  - Live gets the tools listed in `COMMAND_LIVE_TOOLS` plus client tools (`shared/commandLive.ts`).
  - Server tools run through `POST /api/command/tool` → `validatePlan` → `executePlan` (`server/brain/executor.ts`).
  - Reads and page moves are NON_BLOCKING; writes are BLOCKING.
- **Action Registry:**
  - Every interactive element has a `data-voice` id, mapped to an action in `shared/screenActions.ts` or `globalActions.ts`.
  - `ui_press` reaches any of them. `shared/liveToolPaths.ts` maps each control to the tool that reaches it.
  - The voice-coverage audit is static: `data-voice` values must be literals, never ternaries.
- **Writes (propose-only):**
  1. The plan goes to the executor, which calls `createProposal(kind, payload)` (`server/assistant.ts`). This creates a pending proposal that lasts 60 s.
  2. The read-back comes from `shared/readback.ts` templates.
  3. The owner says yes; `report_owner_reply` and the code gate (`decideLiveOwnerReply`, 30 s window) handle it.
  4. The proposal is applied in `server/routes/api.ts`, in the execute-proposal function (`proposalRow.kind === ...`).
  - New write kinds add their own `else if` branch and a read-back template. The gate itself is not changed.
- **Hash chain:** a confirmed order or event is appended to `events`. Its hash covers prev_hash, the payload, the audio sha256 and the time (`server/hashchain.ts`).
- **Model router** (`server/providers/modelRouter.ts`): picks a model per task (live / lite / strong / embed) with a fallback chain.
  - The breaker pauses a model for 5 minutes after a 429 or after 3 failures in a row.
  - Stats are at `GET /api/models/stats`.
- **geminiJson** (`server/providers/geminiJson.ts`, committed in 7afdb56): one structured-output call through the router chain.
  - It takes text, audio or image `inlineData` parts, a responseSchema and an optional `validate()` that moves to the next model.
  - Its codes are NO_KEY, TIMEOUT, RATE_LIMIT, UPSTREAM and BAD_REPLY.
  - Meant for Features 2 and 3, and for translation in Feature 1.
- **Guards:**
  - Number guard: if she says a number that is not in the code line, the audio is cut, the line is re-sent, and after two failures it is shown on screen.
  - English lead-in guard and self-echo filter.
  - Wrong-script speech is never run.
- **Floor-taking controllers:** while one is active (`panchController`, `interpreterController`), `isPaused()` returns true. Gemini's own replies and tools are then dropped, and every heard turn goes to the app.
- **Ghost cursor + spotlight** (`client/ui/ghostCursor.ts`): driven by each tool step on every page.

## Folder map
- `client/src/App.tsx` is the app shell (about 2,900 lines): the Live hooks, `handleVoiceCommand`, the tool runner and screen rendering.
- `client/src/GuestPage.tsx` is the customer link page (`/c/<token>`).
- `client/voice/`: liveVoice (Live engine), hybridEar, speaker (Gemini-only speak and retry), ownerClip, hotkey, pip.
- `client/ui/`:
  - Page.tsx: PageHead, Metrics, SideSheet, Chip, Empty.
  - HelpCard ("?" popover), LiveBrain, LiveVoicePill, PanchOverlay, ghostCursor, topBar, FeatureRows (home rows).
- `client/modules/`: one file per feature page. CommandMode.tsx is `/command`.
- `shared/`:
  - tools, commandLive, commandText (step labels), readback, deal (Baat Pakki terms by code), anuvaad, i18n (help cards: `HELP`, `HELP_COMMANDS`), uiText (`tx()`).
  - homeFeatures, modules (screen registry), screenActions, liveToolPaths.
  - interpreter.ts (Feature 1, new).
- `server/`:
  - routes/: api, command, voice, deal, panch, galla, shop, calls.
  - brain/: executor, dealExtractor, panch.
  - providers/: modelRouter, geminiJson, liveToken, gemini*.
  - assistant.ts, whatsapp.ts, chain.ts, memory.ts, search/meaning.ts.
- Specs and docs: FEATURES_CHECK.md, COMMAND_REPORT.md, FINAL_REPORT.md, DEMO_SCRIPT.md, DEMO_RUNBOOK.md, VOICE_WORKFLOW.md, HANDOFF.md.

## Commands
- Build:
  1. `cd shared && npx tsc`. Rebuild shared first, or the server and client do not see the changes.
  2. `cd client && npx vite build`.
  - Server type check: `cd server && npx tsc --noEmit -p .`
- Tests: `npm run test:shared` (1,207+), `test:server` (282), `test:voice-coverage` (249/249), `test:nav`, `test:acceptance`, `test:browser`, `test:voice-reach`.
- Browser scripts: `npx tsx scripts/<name>.ts`. Each takes BASE_URL or PORT. Examples: test-part10, test-topbar, test-gemini-only, test-language-purity, test-order-card, shoot-polish, shoot-command.
- Real-key speed run: `ZUBAAN_DATA_DIR=<temp copy> PORT=4476 LABEL=after npx tsx scripts/live-speed-20.ts`. It starts its own server; `APP_ROOT=<other checkout>` runs a baseline.
- Docker: a Dockerfile and `.env.example` exist; there is **no docker-compose.yml**. The server defaults to port 4000, but the submission gate wants 3000.

## HARD RULES (all given by the user; never break them)
- **Hash chain:** do not touch the hash chain, the hash format, order creation or the confirm-gate logic. Migrations are additive only; never rewrite events or hashes.
- **Writes are propose-only:** read-back → the owner's yes → save through the existing gate. The LLM can never confirm. Money, dates, sending and deleting always need the owner's yes.
- **Code computes:** money, dates, totals, balances, wages and bill checks are computed only by code. The AI may extract; every extracted number is read back and confirmed. Never show reasoning.
- **Keys:** keys live only in `server/.env`. Never in the client, the repo, git history or logs. Never print or copy the key.
- **Voice and language:**
  - Voice is Gemini-only (Aoede).
  - One app language (English by default) for both the UI and her voice.
  - All UI strings go through `tx()`/i18n. Hindi keys are Roman Hindi, because the key itself is the Hindi display. Language purity must hold in both en and hi on every page.
- **Banned words in UI and messages:** proof, legally binding, guaranteed, will, verified (unless that check actually ran).
  - Forecasts say "anumaan" or "may", with the reason.
  - Never give legal advice; explanations are labelled "explanation, not legal advice".
- **Voice ids:** every control keeps or gets a literal `data-voice` id with a registered action. Voice coverage must stay at 100%.
- **WhatsApp** never sends automatically. The flow is ask → yes → open; the owner presses send.
- **Audio:** none is stored for helpers, workers or third parties, except the existing customer-confirmation flow.
- **Links:** customer, worker and guest links use PUBLIC_BASE_URL, never localhost. Never use double Shift as a hotkey.
- **Testing:**
  - Never run suites on ports 4000/4100; demo-reset wipes real data.
  - Use your own port and a temp DB copy (`ZUBAAN_DATA_DIR`).
  - Pass ZUBAAN_DATA_DIR between suites and reset brain_mode to classic afterwards (part2-language leaves it on ai).
  - Suites that feed `__zubaanRecognizer.feedFinal` need `ZUBAAN_VOICE_MODE=hybrid`.
- **Never stage:** `eval/golden.json`, `screenshots/*`, `docs/screens/command-live-after-exit.png`, `data/ui-text-*.json`.
- **Commits:** commit after each part. No Co-Authored-By and no "Generated with Claude Code" lines.
- Back up the DB to `D:\zubaan-backups` before anything risky.
- **Don't build:** Kiski Jeb? or Bol Ke Batao.
- **Don't claim:** 22 languages, Wispr or Sarvam support, or AI accuracy until tested with real keys.
- Test in Chrome or Edge, not Brave.

## Status of every prompt (as of 12 Dec 2026)
| Prompt / feature | Status | Evidence |
|---|---|---|
| Gemini-only mode (`ZUBAAN_VOICE_MODE`) | done | b619e3f, test-gemini-only |
| App-level Live session (one session on every page, tools for every control) | done | b619e3f, cab0b36, 100a672 |
| Ghost cursor + spotlight | done | 454e078 |
| Bigger stage (robot 180→380 px, 65/35 Command Center, step cards) | done | 454e078, ring fit d94d756 |
| One app language, English default, pill redesign | done | 6633909 |
| Live Brain, meaning search, memory, model router | done | f367f7d, 19fc967, 10466f6 |
| Polish pass parts 1-7 (speed, bugs, WhatsApp by voice, ChainMind→FutureSight, Baatcheet recordings, Panch page, robot done state) | done | da7a15b |
| Polish parts 8-9 (collapsible top bars, dense pages) | done | 64cf1ba |
| Polish part 10 (tests, screenshots, report) | code + screenshots done; **final reply table not yet written** | db5b97a, b64f4d9 |
| Feature 1: Interpreter (Do Zubaan, Ek Sauda) | done (real key 20/20 text turns, p50 584 ms; real mic not tested) | 7afdb56, 8d23259, feature 1 client commit |
| Feature 2: Awaaz Ka Order | not started | — |
| Feature 3: Bill Jaanch | not started | — |
| Feature 4: Karigar Hisaab | not started | — |
| Final docs (FEATURES_CHECK, DEMO_SCRIPT section, NEW_FEATURES_REPORT.md, feat-*.png) | not started | — |
| Docker compose on port 3000, clean-start test, revoke the exposed Groq key | not done (from the earlier plan) | — |

**Polish part 10 suite results** (latest runs):
- All passed: test:shared 1207, test:server 282, voice coverage 249/249, voice-reach 0 unexplained gaps, test:browser 7/7, part10 16/16, topbar 30/30, order-card 49/49, acceptance 10/10, connected-story 8/8, language purity en+hi.
- Every other suite also passed.

**Real-key speed** (20 spoken commands, same set, 12 Dec; p50/p90 ms from the end of speech):

| Stage | Before (84e386e) | After (db5b97a) |
|---|---|---|
| → tool call | 1073 / 1318 | 1075 / 1288 |
| → screen | 1301 / 1899 | 1163 / 1369 |
| → first audio | 1637 / 2537 | 1501 / 1619 |

- The after run changed the screen on 16 of 20 turns and the before run on 18. The 1.5 s first-audio target was missed by 1 ms.
- Results: scratchpad `speed-before2.json` / `speed-after2.json` (temporary).

**Extra bugs found and fixed in the polish pass:**
- Replay showed a fake transcript.
- test:panch was broken at HEAD (needed hybrid mode).
- Duplicate "Afra ji Samaan" orders.
- An acknowledged slip was read as an objection.
- dt-close closed without a yes.
- "hide the top bar" was misrouted to scroll-top.
- vp-share had no handler.
- Baatcheet showed raw status codes.
- read_screen read the page while it was still loading.
- Orphan servers on 4395/4396.
- Duplicate "Listening…" caption.
- The top bar was clipped at 375 px.
- The shop link warning was English-only.
- English empty states quoted Hindi commands.
- The Galla total was 48 px.
- Saakh showed a duplicate title.
- Baat Pakki showed internal rule names.
- The order card and action card showed English in Hindi mode.
- The action card showed unformatted ₹.
- The help popover was clipped in the panel.
- The /command screenshots showed fake states.

## Known bugs, risks, decisions
- The transcript tag guesses "HI" for English lines that contain "hisaab" (a heuristic).
- The legacy `/api/drafts` route ignores `item`. Left alone (order creation is off-limits).
- In Hindi mode, Devanagari (status lines, step labels) and Roman Hindi appear together by design.
- The readbacks suite is flaky under load; it passes when run alone.
- The app clipboard write after an order is created fails headless; tests grant clipboard permissions.
- Gemini-only had intermittent upstream failures earlier. The demo needs a fallback line.
- Kannada, Marathi and all interpreter languages other than hi/en are machine-written and unreviewed.
- **Decisions for Feature 1:**
  - Customer read-backs and WhatsApp lines come from code templates (`CUSTOMER_LINES`), never from model translation.
  - The customer's in-person yes is stored in a new additive table: text + time + language, no audio.
  - Customer languages are the 10 Indian languages Live lists, plus English.
- A worktree `D:\zubaan-before` (at 84e386e, the speed baseline) is still checked out. Remove it with `git worktree remove D:\zubaan-before` when no longer needed.
- Memory files: never run tests on port 4000; suites leave server state behind.

## Next
See HANDOFF.md for the full four-features brief and the exact next step.
