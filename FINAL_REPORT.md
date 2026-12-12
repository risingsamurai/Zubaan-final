# Zubaan: final build report (11 Dec 2026)

For the team before the 13 Dec finale. It covers what was built in the final build and the UI redesign, what was
tested and how, the real-key numbers, the risks, and what still needs a real microphone and phone.

Rules that held throughout:
- The hash chain, order creation and the order-confirmation gate were not changed.
- Every write still waits for the owner's "haan".
- Numbers and dates come from code.
- Keys stay in server/.env.
- Migrations are additive.
- eval/golden.json was not touched.
- Tests ran on our own ports (4393, 4471, 4473, 4475) with temp database copies.

## 1. Parts

| Part | What | Status | Commit(s) | Evidence |
|---|---|---|---|---|
| 1 | Gemini only by default, one Live session for the app, Gemini · Aoede, tools for every feature, propose-only writes, report_owner_reply gate, reconnect, guards | Done | b619e3f, 100a672 | test-gemini-only (mock socket) passes; real key: reads 20/20 through Gemini, browser voice 0 |
| 2 | One app language (default English, saved per owner), customer page keeps its own language | Done | 6633909 | test-part2-language, language purity en + hi |
| 3 | Flexible conversation: server VAD from env, talk while acting (NON_BLOCKING reads), barge-in, echo check, struck-through corrections, pending-proposal correction, show_visual | Done (barge-in end-to-end not measured, see 3) | cab0b36, a25529b | test-command-live [3b], correction and barge-in checks |
| 4 | ChalkTalk-style pill | Done | 6633909 | test-pill-overlap at 3 sizes |
| 5 | Command Center layout and ghost cursor | Done | 454e078 | test-design, test-gemini-only ghost checks |
| 6 | Live Brain card | Done | f367f7d | test-command-live (pause, replay, collapse, wait/saved chips) |
| 7 | Meaning search: embeddings, additive vectors table, search_by_meaning, resolve_reference, "basic search" fallback, strong/possible | Done | 19fc967 | server/meaning.test.ts (6); real key: "Sharmaji" → both Sharma ji orders strong (0.787, 0.776) |
| 8 | Memory: owner_memory (additive, not hash-chained), learned by code, told only after "haan", hints in the read-back, Memory card, forget after "haan", demo seed, MEMORY tag | Done | 10466f6 | server/memory.test.ts (10), test-command-live [4b] |
| 9 | Model router: env names, probed defaults, fallback chain, 5-minute pause, per-model counts and p50/p90 on /voice-test | Done | 19fc967 | server/meaning.test.ts router test |
| 10 | Three-language moment: customer link fixed (one "ji", one script per line), send_to_customer and ui_copy_link as Live tools (WhatsApp one tap), test | Done | b3d4168 | server/guestText.test.ts (4), server/threeLanguages.test.ts (4), test-customer-link-suite, command-live [6] |
| 11 | Home and look: dark theme, nothing over 40 px, Live Brain and Memory on home, axe contrast | Done | bd3cdaa (rows) | test-contrast: 0 AA failures on home and /command; test-design: no text over 40 px |
| 12 | Tests, real-key runs, screenshots, key scan | Done | e9d8111, 306789a, d2b8a99 | section 4 |
| 13 | DEMO_SCRIPT.md, this report | Done | this commit | |

## 2. UI redesign (look only)

| Step | What | Commit |
|---|---|---|
| R1 | No emoji; line icons (client/ui/Icon.tsx); UPPERCASE mono labels | 6b46d13 |
| R2 | Slim command header | 6b46d13 |
| R3 | Geometric robot | 6b46d13 |
| R4 | Orbit nodes, labels wrap instead of cutting off | 6b46d13 |
| R5 | Right column: Live Brain, chart card, Memory card, result panel | f367f7d, 10466f6 |
| R6 | Home: one long row per feature (/0.x), real database numbers, working first, then in progress; architecture section below | bd3cdaa |
| R7 | Test updates (design, pill-overlap, purity), screenshots | 6b46d13, d2b8a99 |

Every data-voice id was kept or moved to the new element. Voice coverage stays at 100%.

## 3. Real-key numbers (11 Dec, gemini-3.8-live, Gemini-only mode, temp DB copies, port 4475)

Each run of scripts/live-gemini-only-20.ts types 20 reads (Hindi, English, Kannada, Tamil, across 5 pages) plus 2
payments confirmed with "haan". Typed text goes into the same Live session as speech, so these numbers have no
microphone or server-VAD delay in them.

| Measure | Run 1 | Run 2 |
|---|---|---|
| Reads that reached a Gemini tool | 20/20 | 20/20 |
| Browser voice (TTS / speech recognition) | 0 / 0 | 0 / 0 |
| Typed turn → first tool call, p50 / p90 | 1134 / 1729 ms | 1102 / 1364 ms |
| Typed turn → first audio, p50 / p90 | 802 / 1014 ms | 744 / 1102 ms |
| Writes saved after "haan" | 0/2 | 2/2 |
| Errors | none | none |

**Writes over 8 runs: 15 of 18 saved.** The 3 misses were all the same thing. The "haan" arrived before the app had
marked the read-back as spoken, so the gate answered "Yes or no?" and saved nothing. In run 1 the second payment was
then refused (WAITING_FOR_OWNER) because the first one was still waiting. **No write was ever saved without a yes, and
none was saved wrongly.** I could not prove that the memory hint is related: 6/6 saved on three runs that also had
hints. The cause is not fixed. See risks.

Also measured earlier in this build:
- Meaning search, real key: 6 embedding calls, p50 648 ms, p90 1094 ms.
- Earlier typed-turn runs: first audio p50 1225 ms, p90 1950 ms (before the VAD and NON_BLOCKING change).

Not measured with the real key:
- **Interruption stop time end to end.** The local stop is 0 ms on the mock socket. A real interruption also includes the server's VAD (LIVE_VAD_SILENCE_MS 700, prefix 300), so the under-150 ms target is unproven until it is tried on a real mic.
- **Language switch time.**
- **Per-model counts during the runs.** The /voice-test table shows them live, from real events, in the same tab.

### Models (probed with the project key, 11 Dec)

| Role | Env name | Default chain |
|---|---|---|
| Live voice | GEMINI_BROWSER_LIVE_MODEL | gemini-3.8-live (also offered: gemini-4-live, gemini-3.1-flash-live-preview) |
| Lite (UI text translation) | GEMINI_LITE_MODEL | gemini-3.5-flash-lite → gemini-3.1-flash-lite → gemini-flash-lite-latest |
| Strong | GEMINI_STRONG_MODEL | gemini-3.8-flash → gemini-3.5-flash → gemini-flash-latest |
| Embeddings | GEMINI_EMBED_MODEL | gemini-embedding-2 → gemini-embedding-001 (256 dims; 815 ms and 407 ms on the probe) |

A model that returns 429, or fails 3 times in a row, is skipped for 5 minutes.

### Fallback places removed (Gemini-only mode)

These are gone in the default mode. The hybrid mode (ZUBAAN_VOICE_MODE=hybrid) keeps the older behaviour as an emergency switch.
- No browser voice (speechSynthesis).
- No browser speech recognition.
- No Classic rules takeover when Gemini is slow.
- A number guard or language guard cuts her audio and shows the line on screen instead of speaking it with the device voice.

## 4. Tests run (11 Dec, after the last code change unless noted)

| Suite | Result |
|---|---|
| test:shared | 35 files pass (includes the new shared/i18nCompleteness.test.ts) |
| test:server | 29 files pass (includes memory, guestText, threeLanguages) |
| test:command-live | 70/70 |
| test:command (hybrid) | pass |
| test-gemini-only | pass |
| test:voice-coverage | 100% |
| test:nav | 105/105 |
| test-design, test-pill-overlap, test-help-cards | pass |
| test-contrast (axe) | 0 AA failures on home and /command |
| test-customer-link-suite, test-connected-story | pass |
| test-apni-bhasha, test-part1-clean-start, test-part2-language, test:browser | pass (hybrid server, before the last two commits) |
| language purity, English and Hindi | every owner screen clean; **fails only on the developer pages /checklist and /voice-test** (English test phrases and diagnostics; not fixed) |
| Key scan | no key pattern in client/dist, server/dist, shared/dist, tracked files or git history; server/.env is gitignored |

The Hindi purity check used to count every Roman-Hindi line as English, because the Hindi UI is written in Latin
letters. It now looks for English sentences instead.

## 5. Screenshots (docs/screens, 375×812, 1366×768, 1920×1080)

- final-home-{en,hi}-*, final-command-{en,hi}-*, final-ledger-{en,hi}-*, final-customer-{en,hi}-* (24 files)
- redesign-home-top-*, redesign-home-rows-*, redesign-command-idle-*, redesign-command-busy-*, redesign-command-waiting-* (15 files)

In the busy state, the Live Brain is driven by events sent from the test, not a microphone. The waiting state shows a
real memory.forget proposal, which was rejected afterwards. Script: scripts/shoot-final.ts. I looked at the key shots
before committing.

## 6. Risks

1. **About 1 in 6 spoken yeses may be ignored** (3/18 in real-key runs) when "haan" comes before her read-back ends. Nothing is saved wrongly. The owner has to repeat "haan". The demo script has a backup line for it.
2. **Barge-in under 150 ms is unproven.** VAD time is not included in the 0 ms local figure.
3. **No real microphone or phone test.** All voice numbers come from typed turns.
4. **Embeddings send customer names and order items to Google** when a key is set. Without a key, search is keyword-only and is labelled "basic search".
5. **Mixed scripts remain in two places.**
   - On the Hindi customer page, a summary with a Latin name is Roman Hindi while the page buttons are Devanagari.
   - Stored Baatcheet slips keep Devanagari text around Latin names (only the double "ji" was fixed there).
6. **Developer pages /checklist and /voice-test mix languages.**
7. **kn and mr lines are unreviewed** machine drafts. That includes the new memory and WhatsApp lines.
8. **After a yes from the Command Center, the app opens Promise Ledger**, even for a memory entry. This is existing confirm-flow behaviour; it was left alone because the gate is not to be changed.

## 7. Conflicts and disclosures

- **Default mode.** CLAUDE.md says Classic rules mode is the default with no key. The final-build brief made Gemini-only the default (Part 1).
  - With no key the app still starts. The pill shows OFFLINE, and search falls back to basic.
  - The voice session does not run, and Classic does not take over. Judges without a key see an offline voice pill.
- **New proposal kinds in the gate path.** memory.remember and memory.forget were added to executeProposal as new branches; existing kinds are untouched.
  - The memory hint is said before a read-back, but the stored readback_text and the payload are unchanged.
  - A hint containing a digit is never said.
- **The line after a yes changed** ("New order added" was said for every kind; it now says "Saved" unless it is a new order). Only the spoken line and caption changed, not the confirm request.
- **send_to_customer changed from pressing the WhatsApp button to pointing at it.** Browsers block opening it from speech, and the rule is one tap by the owner.

## 8. Hand-test list (needs a real mic and phone, before 13 Dec)

1. A spoken order end to end: order, read-back, "haan", the row appears, the balance is right.
2. Saying "haan" right after the read-back (risk 1): how often does she ask again?
3. Interrupt her mid-sentence ("ruko"): she stops, and how fast.
4. Kannada speech while the app is in Hindi: she answers in Hindi.
5. "Gupta ji ko link bhejo": WhatsApp pulses; tap; the message opens in WhatsApp on the phone.
6. The customer page on Android Chrome through the tunnel: English and Hindi, tap Haan, record a clip, the owner screen updates, replay the clip.
7. Memory: "remember that …", then "haan", then it appears on the card; Forget, then "haan", then it is gone.
8. "Show me how you work": the Live Brain replays.
9. Reconnect: turn wifi off for 10 s; the pill goes amber, then recovers.
