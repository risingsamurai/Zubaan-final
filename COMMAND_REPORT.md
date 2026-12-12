# Command Center report (10 Dec 2026)

Zubaan Command: one full-screen section (/command) where a Gemini Live assistant runs the app's Working features through tools, in 19 languages, with separate input, reply and screen languages.

"Run" below means I ran it. Nothing here was tested with a real microphone, real speakers or a phone (see "Hand tests still needed").

## 00. Update, 10 Dec night: names, "Grahak", English lead-in, text-brain speed, contrast

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Name parser keeps the whole name | Fixed (0a34f1b) | "Meena Joshi ka 5000 ka order" → "Meena Joshi". shared/nameParser.test.ts covers two-word names, ji, single names, "Ravi 500", "Ravi teen hazaar" and मीना जोशी. Only extractCustomerName changed. |
| 2 | Never save "Grahak" | Fixed (075a56e, 6b4beca) | AI mode with no key falls back to Classic (LLM_NO_KEY). On Gemini 429, timeout or breaker open, Classic runs and keeps the real name. A "Grahak" from the model is replaced by the owner's words. With no name at all the app asks "Grahak ka naam boliye." and saves nothing. server/grahak.test.ts 9/9. The voice-control browser check (AI mode, no key) shows "Meena Joshi". Each suite sets its own brain mode (scripts/lib/brainMode.ts). The askName line was shortened to fit the 5-word voice-ack limit. |
| 3 | No English lead-in in a Hindi reply | Fixed (b62737c) | Persona: "Speak ONLY in <reply language>… No preamble and no English lead-in." Code: the client reads Gemini's first words; if they are English it cuts the audio and the device voice says the app's own line (logged as a `language` guard, no text). The app's own code-made lines are never flagged. Real Live, 10 Hindi turns: **2/10 English lead-ins before, 0/10 after** (scripts/live-leadin.ts). One wording made Gemini say "SAY:" aloud; reworded, now 0/10. test-command-live 49/49. |
| 4 | Text-brain model and timeout | Partly: timeout set, default unchanged (ee5d262) | 20 real requests each (scripts/probe-brain.ts, real context pack, temp DB): see table below. The default stays gemini-3.5-flash-lite: 2.5 is unavailable, and 3.1 had 25% errors and 50% on the eval. Timeout = max(3000, 7587+500) capped → **5000 ms**. Neither model reaches 90% on the 60-case live eval sample. |
| 5 | AA contrast on home and /command at 1366×768 | Fixed (f4fc64b) | axe-core (@axe-core/playwright), rule color-contrast: **38 failures → 0** (home 260 elements pass, /command 40). Not-ready cards are still greyed (grayscale and a dashed border, no opacity). test-design, test-pill-overlap and voice coverage (214/214) pass. Run with `BASE_URL=… npx tsx scripts/test-contrast.ts`. |

Text-brain models (10 Dec, real key, Hindi context, 10 cases × 2):

| Model | Answered | Correct tool | p50 | p90 | Errors | Live eval (60-case sample, 20 s timeout) |
|---|---|---|---|---|---|---|
| gemini-2.5-flash-lite | 0/20 | – | – | – | 20× HTTP 404 "no longer available to new users" | not run |
| gemini-3.1-flash-lite | 15/20 | 14 | 1233 ms | 1381 ms | 5× 429 (an earlier run: all 503 "high demand") | 30/60 (50%): 18 timeouts, 1× 429, 10 wrong tool, 1 injection case; p50 4752 ms |
| gemini-3.5-flash-lite (default) | 20/20 | 18 | 1266 ms | 7587 ms | 0 (4 answers over 3000 ms) | 47/60 (78%): 11 wrong tool, 2 network/timeout; p50 4137 ms |

The 3.1 latency is the fastest when it answers, but on this key it fails a quarter of requests or more. Recheck it when its quota and demand settle. A command the text brain does not answer within 5 s is still handled by Classic.

Tests this round (own servers on 4397/4393/4385, temp DBs; 4000/4100 not used): test:shared 1176/1176; test:server 214 pass, 3 skipped; test-command-live 49/49; test-design, test-pill-overlap, test-contrast pass; voice coverage 100%. The suite run in 0.6 (no resets between suites) passed after item 2. **test-readbacks fails 2 checks, and fails the same way before these changes** (the Service DNA read-back shows the Visual Promise read-back). It was not fixed here.
## 0. Update, 10 Dec evening: Gemini failures, one voice control, design system, Home and Command Center

### 0.1 Why Gemini was failing (cause, from real requests)

- **Text brain** (generateContent, `gemini-3.5-flash-lite`, used by the planner outside /command): I sent 8 real plan requests with `scripts/probe-brain.ts`. Results: p50 1310 ms, p90 4189 ms. **2 of the 8 took longer than the 3000 ms timeout**, so the app reported `GEMINI_TIMEOUT` and fell back. A direct generateContent probe took 6.7 s on a cold start, then 1.0–2.2 s. Earlier today the same key also got **HTTP 429** (quota exhausted) on this API. The failures were slow answers that ran past the timeout, plus 429s. The model name and the key were fine.
- **Live on port 4000**: the dev server on 4000 is an old process, started before the `/api/voice/live-token` route existed. One read-only probe (`POST /api/voice/live-token` with a wrong Origin, no data) returned **404**. The page therefore never got a token, and the pill stayed on CONNECTING. **Fix: restart the server on 4000.** I did not restart or touch it.
- **What changed:**
  - /command sends every typed or spoken command to Gemini Live tools, never to the text brain.
  - A circuit breaker sits on the text brain: after a 429 or 3 failures it pauses Gemini for 5 minutes (`GEMINI_BREAKER_PAUSE_MS`). During the pause Classic answers at once, and the app shows the chip "Classic mode · Gemini paused".
  - `GEMINI_BRAIN_MODEL` sets the text model.
  - Live gives up after 5 s and shows "OFFLINE · browser voice". The test shows OFFLINE at 4129 ms when the token never answers.
- **Lighter models:** the key's model list includes `gemini-3.1-flash-lite`, `gemini-2.5-flash-lite`, `gemini-flash-lite-latest` and `gemini-3.8-flash`. I checked the list only, not their quotas or results, and switched to none of them. To try one, set `GEMINI_BRAIN_MODEL`.

### 0.2 Real key: 10 commands in a row on /command (run)

`scripts/live-command-10.ts`:
- Setup: a real Chromium page on my own server (port 4398, temp DB copy), the real key from server/.env, typed commands. The browser's Live socket was watched for `toolCall` frames.
- The page connected in 2138 ms, and the top bar showed **"Provider: Gemini · Aoede"**.
- **10 of 10 went through Gemini Live** (each answered by a tool call):
  - nav_open ×5
  - read_daily_hisaab
  - order_open
  - read_risk_list ×2
  - read_balance_summary
- Typed turn → first tool call: **p50 1060 ms, p90 1331 ms**.
- **Errors: none.** One Live socket for all 10, no page errors.
- Screenshot: docs/screens/command-real-key-10.png.
- Seen in that screenshot: Gemini sometimes says an English sentence before the Hindi one ("Opening the Promise Ledger…Promise Ledger khol raha hoon") even when the reply language is Hindi. Not fixed.

### 0.3 Warm socket: end of typed turn → first tool call (run, real key)

`scripts/live-warm-latency.ts`: one Live socket, 20 typed turns in a row.
- **20/20 turns produced a tool call.**
- **p50 893 ms, p90 1272 ms** (min 563, max 1377).
- No errors.
- Pre-warm: opening /command fetches the token and opens the Live socket at once.
- Not measured: spoken turns on a real mic.

### 0.4 Gemini text API: what each feature does when the quota runs out (429)

| Feature | Uses | When the quota is exhausted (tested with a simulated 429 in server/quota.test.ts, geminiBreaker.test.ts) |
|---|---|---|
| Planner / brain (outside /command) | generateContent | Breaker opens: Classic rules answer at once; chip "Classic mode · Gemini paused" for 5 min |
| Natural yes/no for a pending write | generateContent (restricted classifier) | **Only the fixed words count** (haan, yes, nahi…) or the Haan/Nahi buttons; a free-form yes is never accepted on its own |
| Anuvaad | generateContent | ANUVAAD_RATE_LIMIT message; nothing is translated or invented |
| Baat Pakki extractor | generateContent | Shows the browser transcript; code rules only |
| Panch | generateContent | Code rules and the record check only |
| Shop photo (Bolo Aur Becho) | generateContent (vision) | The owner's spoken words are used; no photo reading |
| Command screen text (other languages) | generateContent | English shown, with the note "translation not available, English shown" |
| Gemini TTS | TTS endpoint | The browser voice speaks |
| Zubaan Command (Live) | Live API (separate from the text API) | Not affected by the text quota; if Live fails, OFFLINE · browser voice within 5 s |

### 0.5 Other items in these briefs

- **Search "डिलीवरी"**:
  - Cause: rows of cleared orders were still in the search index and filled the top-50 limit before the owner filter ran. There was no fallback when the index found nothing.
  - Fixed: the owner filter now runs before the limit, a LIKE fallback runs when the index finds nothing, and Hindi matches across scripts by sound (डिलीवरी = delivery).
- **dispute_propose**: removed from the Live tools. It only opened the screen and recorded nothing. Dispute Twin is greyed "Not ready yet" on the ring.
- **Banned words**: `shared/bannedWords.test.ts` scans every string in i18n, the Command text, the feature list and the hidden-tool reasons. The hits ("will", "verified") were reworded.
- **Contacts by voice**: add or remove a phone contact by voice. The number comes from code and is read back; it is saved only after "haan". "likho" focuses the shop page text box.
- **Clean start test**: now uses "Gupta ji" from the current demo seed. **Parser bug found, not fixed:** "Meena Joshi ka 5000 ka order" saves the name as "Joshi", and "Ramesh Patel" as "Patel" (two-word names lose the first word). The bug is in order creation, which I may not change without asking.
- **One voice control**:
  - The old bottom recorder bar is gone. Its caption, cancel, confirm, level meter and Esc/Enter keys live in the pill and use the same handlers.
  - The pill is always on /command. Pages keep `--pill-space` free, so Haan/Nahi are never covered (pill-overlap test at 3 sizes).
  - The pill's ✓ is registered as consequential, so it can never be pressed by name.
- **Brand names**:
  - Cause of "Tongue Command" and "Go out": Chrome's page auto-translation (the page is `lang="hi"`).
  - Fixed: the page is now marked `translate="no"` with a google notranslate meta tag.
  - A do-not-translate list (`shared/brandNames.ts`) is used by the screen translation and by the Live rules, with tests.
  - "Go out" is now "Back".
  - Also fixed: an empty English string made every screen translation fall back to English.
- **Languages**:
  - One tag, "input → reply · screen", is shared by the header, the pill and the top bar.
  - On /command, the top-bar dropdown sets all three languages.
  - The transcript tag comes from the script and words of each line, so English is tagged EN.
  - Test: test-command-live [9]: the three tags are equal, and an English line under a Hindi input is tagged EN.
- **Design system**:
  - One theme file, `client/src/theme.css`: near-black #0B0F14, one teal accent, amber only for haan, red only for errors, 12px radius, buttons and focus rings.
  - Type is capped at 40px; Home stats are at most 24px.
  - The giant decorative text is gone.
- **Home**:
  - Small hero with two buttons: Open Zubaan Command, and Start talking (Ctrl+Space).
  - An "All features" grid with **one card per FEATURES_CHECK.md row (39)**: icon, name, line, status tag (30 Working, 9 In progress, greyed, never hidden), Open button with a voice id, and a voice phrase. Stats sit on their cards.
  - Grid is 3/2/1 columns.
  - The architecture section is behind "How it works".
- **Command Center**:
  - Layout: 55/45 on desktop. The module screen sits exactly over the right column and stops above the pill. On a phone it is a bottom sheet that opens when a screen is opened.
  - Robot (SVG): it blinks and its eyes look toward the active step. Listening glows with the mic, thinking has an orbiting dot, speaking moves the mouth bar, waiting is amber with "Say haan to save", done is a green tick, error is a red shake. Reduced-motion is respected.
  - Step circles: at most 4, in fixed slots, with pulse lines to running steps. Labels are human: "Heard you", "Opening Promise Ledger", "Promise Ledger opened".
  - Below: a step timeline with times, and a caption strip (2 lines, owner muted, Zubaan bright, language tags, older line faded). A Transcript button opens a drawer.
  - Header chips wrap. The panel shows "Speak: the screen you ask for opens here." while no screen is open.
  - Idle ring: circle size follows the ring length, so the 16 feature circles never touch. Names show at 1920; at smaller sizes the circles show icons only (names as tooltips and for screen readers).
- **Promise Ledger in the panel**: all 8 columns, with horizontal scrolling inside the table, at 1920, 1366 and 375.
- **Screenshots** (docs/screens/): `before-*` and `after-*` of home and /command (idle, and after "Promise Ledger kholo") at 1920×1080, 1366×768 and 375×812, compared before committing.

### 0.6 Test results (run 10 Dec evening; own server on 4397 with a temp DB copy, or the suite's own port)

| Suite | Result |
|---|---|
| test:shared | 1165/1165 pass (30 files) |
| test:server | 205 pass, 3 skipped (24 files) |
| test:command (own port 4390) | all checks pass |
| test:command-live (own port 4393) | 44/44 pass, incl. the 5 s OFFLINE timeout, the same tag in header/pill/top bar, English tagged EN |
| test:voice-coverage | 100% |
| test-part2-language | pass |
| test:browser | 7/7 pass (after moving its cancel press to the pill's ✕) |
| test-connected-story | 8/8 steps pass |
| test:help-cards | pass |
| test:nav | 105/105 |
| test-pill-overlap | pass at 1366×768, 1280×720, 375×812 on / and /command |
| test:voice-contacts | pass |
| test-apni-bhasha | pass (incl. "डिलीवरी") |
| test-part1-clean-start | pass |
| voice-reachability | 0 unexplained gaps |
| test-design (new) | pass: 39 cards = 39 FEATURES_CHECK rows, 3/2/1 columns, no overlaps on /command at 3 sizes, no text over 40px, ledger table scrolls inside the panel |

Notes from the run:
- **test-part2-language leaves the server in brain_mode "ai".** With no key, AI mode uses the fake adapter, which names every customer "Grahak". Suites that run after it on the same server then fail to find their order. I reset the mode to Classic between suites. The suite itself was not changed.
- **test-browser-voice changes the server's PUBLIC_BASE_URL** to an example tunnel address. That was harmless on my own server; never run it against 4000.
- **Ports 4000 and 4100 were not used by any suite.**
- No key is in client/dist or in any tracked file, and server/.env is gitignored.


## 1. Phases and commits

| Phase | What | Commit |
|---|---|---|
| Plan | PLAN_COMMAND.md: tools from Working features, hidden tools with reasons, Live API options from the docs | 4efdccf |
| A | /api/voice/live-token: same-origin check (403 LIVE_TOKEN_ORIGIN), 10 per minute per client (429 LIVE_TOKEN_TOO_MANY), single-use token (`uses: 1`), setup locked into the token; `probe:live` | dadb41b |
| B, C, E | Live tool mode (32 BLOCKING tools; the tool response goes back only after the app has acted), persona and rules in brain-prompt.ts, number guard, 19 languages, input/reply/screen switches, resumption, screen translation with an "unreviewed translation" badge, Command UI (tool circles from real events, transcript with language tags, help card, language tag on the pill) | f7b3fdf |
| D | Natural yes/no for a pending write in 19 languages (restricted classifier; the confirm gate itself is unchanged) | dd85848 |
| E | Ring fits the stage (desktop and phone), Command header no longer hidden under the top bar, screenshots in docs/screens/ | d94d756 |
| F | p50/p90 voice speed on /voice-test, from real events | 23e4353 |
| Tests | Suites take BASE_URL (own port), selector and text drift fixed, server integration checks no longer call port 4000, data-reading suites follow ZUBAAN_DATA_DIR | 29bdc8a, 2a07cca |
| G | Inner-module look polish: **skipped** (P2; time went to the test run and the layout fixes) | – |

Earlier in this session (previous brief): 6ee8939, 5b43375, 4018e3f, fef5137, 6ce97d6, 25bc39f (natural confirmation, Part 2), 259e93b (Command Center, Parts 1+3).

## 2. Model and voice

- Model: **gemini-3.8-live** (default; `GEMINI_BROWSER_LIVE_MODEL`). gemini-4-live also connected in the probe.
- Voice: **Aoede** (`GEMINI_BROWSER_LIVE_VOICE`).
- Checked with the server key by `npm run probe:live` and `scripts/live-tool-probe.ts`: both models connect; the Command setup was accepted in all 19 languages; real tool calls arrive, and Gemini speaks the line the app returns.
- The browser gets only a short-lived, single-use token. The key stays in server/.env.
- Thinking is off in the setup (`includeThoughts: false`). No thought text is shown, spoken or logged.

## 3. Languages

Enabled (all 19 asked for are in the Live API language list; none dropped): hi Hindi, en English, bn Bengali, mr Marathi, te Telugu, ta Tamil, gu Gujarati, kn Kannada, ml Malayalam, or Odia, pa Punjabi, es Spanish, fr French, ar Arabic, pt Portuguese, ru Russian, de German, ja Japanese, zh Chinese.

What was tested, per language:
- **Live setup accepted:** all 19 (probe).
- **Typed turns through real Gemini Live** (`npm run eval:command -- --live`, eval/command-multilingual.json, 46 cases, run twice):
  - First run: tool 46/46, reply script 46/46, number guard 42/46. The 4 misses were false alarms in the guard ("2 450", "2.450", Portuguese "do" read as Hindi "2", Bengali digits).
  - Fixed in code, then rerun: all 46/46 on tool, reply script and number guard.
  - This is a small typed sample, not an accuracy figure.
- **Not tested:** any language with a real microphone. Speech recognition quality per language is unknown.
- **Screen language:** hi and en are reviewed. Every other screen language is a Gemini translation, shown with an "unreviewed translation" badge. If the translation fails, English is shown with a note.
- **No voice:** when Command is offline (browser voice) and the reply language is not hi/en/kn/mr, the speaker goes text-only. The screen shows "voice not available for <language>". Hindi is never spoken in its place.

## 4. Tools

**Given to Gemini (28 server tools, all from Working features):**
nav_open, nav_back, order_open, read_order_lookup, read_balance_summary, read_due_this_week, read_order_history, read_blocked_orders, read_risk_list, read_daily_hisaab, read_latest_customer_clip, list_slips, search_slips, open_slip, get_slip_summary, latest_customer_reply, ui_search, ui_scroll, ui_verify_record, ui_play_voice, and the writes order_create, order_record_payment, order_change_date, dependency_add, dependency_report_delay, spec_create, dispute_propose, service_add_record.

**Client tools (4):** open_command_center, exit_command_center, set_language, stop.

How a tool runs:
- Every call goes POST /api/command/tool → validatePlan → executePlan.
- The browser then runs the same UI steps as the normal voice path.
- Only after that does the tool response go back to Gemini.
- A write only creates the normal pending proposal; it is saved after the owner says yes, through the existing gate.
- While a write is pending, other tool calls are refused (WAITING_FOR_OWNER).
- Arguments the model might compute (order balance, the hisaab date) are dropped on the server; code works them out.

**Hidden, with the reason shown in the app:**

| Tool | Why |
|---|---|
| ui_open_whatsapp | Replaced by send_to_customer: WhatsApp needs one tap by the owner. |
| settings_change_brain_mode | Brain modes are Partly. |
| settings_change_language | Replaced by set_language. |
| session_stop | Replaced by local stop. |
| session_help | The Command Center explains its own features. |
| session_undo | Undo of a pending write is the existing "nahi". |
| ui_press | Free button presses are not given to the Live model. |
| Others | payment_record, read_business_query, nav_screen, nav_home, nav_row and get_slip duplicate tools that are listed above. |

**Greyed on the Command ring:** Galla Milan (while counting, other commands are refused). Customer link is no longer greyed (fixed 11 Dec: one "ji", one script per line; send_to_customer and ui_copy_link are Live tools, WhatsApp needs one tap).

## 5. Number guard
- Every number Gemini says is compared with the numbers in the app's own line for that turn.
- Digit grouping and any-script digits are normalised. Replies not in Hindi or English are compared on digits only.
- On a mismatch, Gemini's audio is cut and the device voice repeats the app's line.
- Only the numbers are logged (POST /api/command/guard), never the text.

## 6. Tests (all on my own servers or the suites' own ports, temp databases)

"Before" is the first run in this brief, on my own server, before the fixes. "–" means it was not run before.

| Suite | Before | After |
|---|---|---|
| test:shared | 1151 passed (before the commandLive tests) | 1151 passed, 25 files (includes commandLive 19 and the new confirmIntent cases) |
| test:server | – | 195 passed, 3 skipped (the HTTP checks that need ZUBAAN_TEST_BASE; they pass, 7/7, against my own server) |
| test:voice, nav (105/105), resolver (105/105), secret-scan | – | pass |
| test:voice-coverage | 100% | **100%**, 0 unregistered ids |
| test:command (mock Gemini) | – | pass. On the way it caught a bug I had made: a read-back called itself, so the steps waiting behind a write never ran. Fixed. |
| test:command-live (mock Live socket) | 30/39 on its first run | **39/39** |
| eval:command mock | – | pass (46 cases, structure) |
| eval:command --live (real Gemini Live, typed) | tool 46/46, script 46/46, guard 42/46 | **46/46** on all three |
| eval:ai mock | 429 cases, 99.8% | 99.3%: 3 misses, all "internal setup expired token" trace cases from eval/golden.json, which has someone else's uncommitted changes |
| eval:deal, shop, call, galla, deal, panch, ravi-day | – | pass |
| readbacks | – | first run failed (it read a late "saved" line in place of the read-back); the test now waits for the read-back line; **passed twice** |
| ask, saakh | 11 ok; 19 ok / 3 fail | pass, pass |
| language, voice-pill, live-voice-mock | pass | pass |
| acceptance | 11 ok | 10/10 |
| browser | failed (voice-pill selector) | pass |
| connected-story | failed (old selector and text) | **8/8 steps** |
| customer-link-suite | 8 ok / 1 fail | pass |
| post-creation-suite | 16 ok / 1 fail | pass |
| help-cards, voice-control, voice-story (they reset the demo DB: temp copy only) | pass | pass |
| latency-panel (new) | – | pass |
| test-ai-brain (had no npm script) | never run | pass |
| voice-reachability | – | **fails**: 3 gaps outside Command (contact-add, contact-remove, shop-pub-input have no voice intent) |
| test-part2-language (no npm script) | failed | **fails**: the fixed voice pill sits over the proposal card's "Nahi" button, so the click is blocked. This may be a real overlap on small screens: check it by hand. |
| test-apni-bhasha (no npm script) | never run | **fails** at step 5: a Baatcheet search for "डिलीवरी" finds nothing (steps 1–4 pass) |
| test-part1-clean-start (no npm script; clears demo data) | never run | **fails**: waits for a "Ramesh Patel" row that the current demo data does not show |

Scripts changed so every suite can run on your own port: BASE_URL in all browser suites, and ZUBAAN_DATA_DIR where a suite reads the database file.


## 7. Speeds

| Measure | p50 | p90 | How |
|---|---|---|---|
| First Command circle after end of speech | 3–13 ms | 19 ms | mock Gemini, headless browser (test:command) |
| Reply shown | 16–17 ms | 22–45 ms | mock (test:command) |
| "ruko" → voice stopped (barge-in) | 0 ms | 0–1 ms | mock Live socket; local stop words, no model call |
| Language switch with resumption | 283 ms | – | mock Live socket (test:command-live) |
| Real Gemini Live: first tool call, from socket open | 2457 ms | 2922 ms | 46 typed turns, includes setup; not a mic |
| /voice-test panel, end of speech → action done | 388 ms | – | 1 sample, own server, typed command |

- Real numbers from speech need a real mic.
- After using the app, open /voice-test in the same tab to see p50/p90 for: action done, first Command circle, and "ruko".

## 8. Hand tests still needed (real mic, speakers, phone)
1. Open /command on Chrome desktop with the key. Say "Ravi ka order dikhao". Check that the circles light, Gemini speaks one short line, and the order panel opens.
2. Say "Ravi ji se 500 mile". The amber "say haan" appears and nothing is saved. Say "haan", "sahi hai" or "ಹೌದು" and check that the row appears.
3. Say "haan par 500 nahi 600": it is a change, not a yes.
4. Say "ruko" while Gemini is speaking: speech stops at once. With speakers (not headphones), check that Gemini does not hear itself (echo).
5. Say "ab Tamil mein bolo", then "screen English mein karo": the reply language, the screen language and the pill tag change.
6. Test one non-Indian language (es or fr) and one Indic script (bn or ta) with a native speaker: check the recognition and that the numbers are said right.
7. Turn off the network mid-sentence: check the switch to the browser voice and the "OFFLINE · browser voice" chip.
8. Phone (Android Chrome): open /command, check the layout matches docs/screens/command-phone.png, and that the mic works.
9. A reply language with no device voice (offline): check the note shows and nothing is spoken in Hindi.

## 9. Risks
- **Echo:** without headphones, Gemini may hear its own voice. The guard plays audio only after the owner has spoken, and drops a not-yet-started line on barge-in. Speakers were not tested.
- **Recognition per language** is untested with a mic. A wrong-script transcript is refused (NOT_UNDERSTOOD) rather than guessed.
- **Translated screen text** for 17 languages is machine-made and unreviewed (badge shown). The generateContent quota was exhausted on 10 Dec, so new screen translations fall back to English until it resets. The Live API was not affected.
- **Live model names and voices** come from the docs of 10 Dec 2026 and may change; set them by env.
- **Rate limit** is in memory: it resets when the server restarts, and is per client, not per account.
- **Phase G** (inner-module polish) was not done.

## 10. Incident: tests run against the real server (port 4000)
- Earlier in this session (before the rule was restated), suites that default to port 4000 were run against the owner's dev server on 4000.
  - voice-story and help-cards call /api/demo-reset.
  - acceptance and browser create orders.
- I stopped them and copied the database to D:\zubaan-db-backups\. There is an older backup at d:\zubaan\data\zubaan.db.backup-1796888307860.
- **I did not restore anything**, because 4000 must not be touched. Please compare your data with the backup and restore it if needed.
- In this pass, test-apni-bhasha opened d:\zubaan\data\zubaan.db **read-only** (one SELECT; nothing written) before I pointed it at the test server's folder.
- In this pass, `npm run test:server` also sent three read-only plan requests (a nav and "ruko") to 4000 from server/integration.test.ts. Nothing was written. Those checks now run only when ZUBAAN_TEST_BASE names a server, so the default run never calls 4000.
- Every other suite in this pass ran on my own servers (4395 and 4396, temp database copies), or on suites' own ports (43xx). Both servers are stopped. Ports 4000 and 4100 were left running and untouched.

## 11. Keys
- The Gemini key is only in server/.env, which is gitignored.
- Checked on the final build (searched by value; the key was never printed):
  - client/dist: no match for the key value, AIza…, or gsk_….
  - git history, all branches: no match.
  - Test logs in the scratchpad: no match.
