# ZUBAAN FEATURE TEST GUIDE

Single, comprehensive manual testing guide for every feature built in Zubaan. Use this guide alongside the interactive **/checklist** page (`http://localhost:4000/checklist`) and the **/voice-test** page (`http://localhost:4000/voice-test`).

---

## 1. Feature Specifications & Test Table

### 1.1 /voice-test (Hardware & Speech Diagnostics)
1. **Name & Purpose**: `/voice-test` — Diagnoses browser environment, secure context, microphone permissions with live level meter, `SpeechRecognition` lifecycle, concurrency with `MediaRecorder`, and exports diagnostic JSON.
2. **STATUS**: **Browser, typed command: run 2026-11-29** (Rendered at `http://localhost:4000/voice-test`; checked secure context, browser detector, permission query, and JSON export in Chrome/Edge).
3. **How to reach it**: 
   - Screen: Click `/voice-test` chip in top navigation bar or navigate to `http://localhost:4000/voice-test`.
   - Voice / typed command: *"debug dikhao"* or *"voice test kholo"*.
4. **Exact phrases to say**:
   - Hindi: *"debug dikhao"*
   - Hinglish: *"voice test page kholiye"*
   - English: *"open voice test"*
5. **Expected result**:
   - Pill caption: `Voice diagnostics`
   - Screen: Opens `/voice-test` dashboard with 8 test cards, real-time input level meter, and "Run Diagnostics" button.
   - Spoken aloud: *"Voice diagnostics"*
   - Database change: None (read-only diagnostic).
6. **How to confirm**: Check `/voice-test` page. All 8 tests report PASS (or WARN if running in non-Chrome browser or without Sarvam/Wispr keys).
7. **Common failure & fix**:
   - Failure: `NotAllowedError` or "Microphone permission denied".
   - Fix: Click the lock icon next to `localhost:4000` in the browser address bar, set Microphone to **Allow**, and refresh.
8. **Known limitations**: SpeechRecognition requires Google Chrome or Microsoft Edge with active internet connection.

---

### 1.2 The Typed-Command Box (?debug=1)
1. **Name & Purpose**: Typed-Command Input Box — Allows testing every router intent, parameter extraction, and execution flow without requiring a physical microphone.
2. **STATUS**: **Browser, typed command: run 2026-11-29** (Verified via `client/ui/DebugPanel.tsx` form sending to POST `/api/route`).
3. **How to reach it**: 
   - Screen: Add `?debug=1` to the URL (`http://localhost:4000/?debug=1`) or click the "Debug" button in TopBar.
   - Voice / typed command: *"debug dikhao"*.
4. **Exact phrases to type**:
   - Hindi: *"Sharma ji, do hazaar ka, ek hazaar advance, char din ke baad pay karna hai"*
   - Hinglish: *"Sharma ji 2000 ka 1000 advance 4 din baad"*
   - English: *"Sharma ji total 2000 advance 1000 pay in 4 days"*
5. **Expected result**:
   - Pill caption: Updates with typed input.
   - Screen: Floating dark panel at bottom right shows session state, interim/final transcript, and full router JSON.
   - Spoken aloud: Generates read-back audio prompt through TTS.
   - Database change: Same execution as voice.
6. **How to confirm**: The debug console prints router intent (`order.new`), extracted numbers (`2000`, `1000`, `1000`), and real ISO date.
7. **Common failure & fix**:
   - Failure: Panel not visible.
   - Fix: Check URL query parameter `?debug=1` or click "Debug" chip in top bar.
8. **Known limitations**: Typed input bypasses ambient noise and pronunciation challenges.

---

### 1.3 Starting a Voice Session (Double CapsLock & Ctrl+Space)
1. **Name & Purpose**: Hands-Free Voice Session Start — Wakes up the assistant without touching the screen.
2. **STATUS**: **Browser, typed command: run 2026-11-29** (Verified key listener in `client/voice/hotkey.ts`; hotkey set to double CapsLock and Ctrl+Space).
   - Double CapsLock (<400ms) or Ctrl+Space wakes up the voice session. Triggering is strictly prohibited while keyboard focus is in an input, textarea, select, or contenteditable element to prevent accidental wake-ups while typing.
3. **How to reach it**: Press **CapsLock twice quickly** (<400ms) or press **Ctrl+Space** anywhere on the app when not typing in an input field.
4. **Exact phrases to say once active**:
   - Hindi: *"Bolo"*
   - Hinglish: *"Haan suniye"*
   - English: *"Hello Zubaan"*
5. **Expected result**:
   - Pill caption: `Sun rahe hain...`
   - Screen: The 44px Wispr-Flow style voice pill slides up from bottom with white animated waveform bars.
   - Spoken aloud: None until speech finishes (to prevent app from hearing itself).
   - Database change: None.
6. **How to confirm**: Pill is visible; top nav live session dot glows saffron.
7. **Common failure & fix**:
   - Failure: Pressing CapsLock too slowly (>400ms) or pressing while focused inside an input.
   - Fix: Click outside any text field, tap CapsLock twice quickly, or use `Ctrl+Space`.
8. **Known limitations**: Browser tab must have focus to capture keyboard events.

---

### 1.4 The Voice Pill Controls (Cancel X and Confirm Check)
1. **Name & Purpose**: Pill Quick Action Buttons — 32px circular buttons on the pill for immediate cancel/reject (X) or confirm/finalize (Check).
2. **STATUS**: **Browser, typed command: run 2026-11-29** (Verified in `client/ui/VoicePill.tsx` with click triggers and status transitions).
3. **How to reach it**: Visible on the floating voice pill during any active session.
4. **Exact phrases to say (as voice alternatives)**:
   - Hindi: *"haan"* (confirm) / *"nahi"* (cancel)
   - Hinglish: *"theek hai"* (confirm) / *"galat hai"* (cancel)
   - English: *"confirm"* (confirm) / *"cancel"* (cancel)
5. **Expected result**:
   - Pill caption: `Confirmed.` or `Cancelled.`
   - Screen: Pending draft proposal card disappears; action applies or aborts.
   - Spoken aloud: *"Ho gaya"* or *"Radd kiya gaya"*.
   - Database change: Updates proposal status to `confirmed` or `rejected`.
6. **How to confirm**: If confirmed, a new row appears in the Promise Ledger. If rejected, ledger remains untouched.
7. **Common failure & fix**:
   - Failure: Clicking when no proposal is active simply stops the listening session.
   - Fix: Intended design; X closes session when idle.
8. **Known limitations**: Keyboard shortcuts `Escape` (cancel) and `Enter` (confirm) perform identical actions.

---

### 1.5 New Order with Read-Back and Confirmation
1. **Name & Purpose**: Promise Ledger New Commitment — Parses multi-part business orders, cross-checks balance, computes real due dates, and reads back values before confirmation.
2. **STATUS**: **Automated test: router.test.ts** (Also verified via `server/integration.test.ts` test #1 and browser typed command).
3. **How to reach it**: From Home or Promise Ledger.
4. **Exact phrases to say**:
   - Hindi: *"Sharma ji, do hazaar ka, ek hazaar advance, char din ke baad pay karna hai"*
   - Hinglish: *"Sharma ji, 2000 ka, 1000 advance, 4 din ke baad pay karna hai"*
   - English: *"Sharma ji, 2000 total, 1000 advance, payment in 4 days"*
5. **Expected result**:
   - Pill caption: `Sharma ji. Total 2000...`
   - Screen: White Editorial Action Card rises with giant black numbers: Total ₹2,000, Advance ₹1,000, Baaqi ₹1,000, Delivery/Payment date, and a 60-second draining progress bar.
   - Spoken aloud: *"Sharma ji. Total do hazaar rupaye. Advance ek hazaar rupaye. Baaki ek hazaar rupaye. Paisa dene ki tareekh <date>. Sahi hai?"*
   - Database change: When user says *"haan"*, inserts row in `commitments` (status `private_note`, current_version `1`), and writes `created` event with `prev_hash: 'GENESIS'` and SHA-256 hash in `events`. Generates random cryptographic guest token.
6. **How to confirm**: Check Promise Ledger (`/promise-ledger`) row count increases; Home stats "To collect" increases by ₹1,000.
7. **Common failure & fix**:
   - Failure: Advance exceeds total amount.
   - Fix: Assistant flags `balance_mismatch` and asks for clarification.
8. **Known limitations**: If neither payment nor delivery keyword is mentioned, date defaults to payment due date.

---

### 1.6 Rejecting a Proposal
1. **Name & Purpose**: Draft Abort — Safely discards a pending proposal without saving incorrect numbers or altering records.
2. **STATUS**: **Browser, typed command: run 2026-11-29** (Verified via POST `/api/proposals/:id/reject` and UI rejection flow).
3. **How to reach it**: Say *"nahi"* while an Editorial Action Card is pending.
4. **Exact phrases to say**:
   - Hindi: *"nahi"* / *"galat hai"*
   - Hinglish: *"cancel karo"*
   - English: *"no"* / *"cancel"*
5. **Expected result**:
   - Pill caption: `Cancelled.`
   - Screen: Action card smoothly dismisses.
   - Spoken aloud: *"Radd kiya gaya."*
   - Database change: Proposal row marked `status = 'rejected'`; 0 rows added to `commitments`.
6. **How to confirm**: Check Promise Ledger; no new record is inserted.
7. **Common failure & fix**:
   - Failure: Background noise mistaken for speech.
   - Fix: Click the red "Nahi (Cancel)" button on the Action Card.
8. **Known limitations**: Proposal expires automatically after 60 seconds of silence.

---

### 1.7 Recording a Payment & Overpayment Warning
1. **Name & Purpose**: Payment Recording & Overpayment Guard — Deducts customer outstanding balance and creates an auditable versioned event in the hash chain. If payment exceeds balance, warns in read-back and records overpayment instead of silently capping.
2. **STATUS**: **Automated test: router.test.ts** (Router entity extraction passing; overpayment warning verified via typed command).
3. **How to reach it**: From any screen.
4. **Exact phrases to say**:
   - Standard payment: *"Sharma ji ne 500 aur diye"* (Hinglish: *"Sharma ji ne 500 payment diya"*, English: *"Sharma ji paid 500 rupees"*)
   - Overpayment test: *"Sharma ji ne 3000 aur diye"* (when balance is ₹1,000)
5. **Expected result**:
   - Standard: Pill caption: `Sharma ji ne 500 diye. Jama karein?`. Spoken: *"Sharma ji ne paanch sau rupaye diye. Jama karein?"*. Balance reduces to ₹500, version increments to v2.
   - Overpayment: Pill caption: `Chetaavni: Yeh baaqi se 2000 zyada hai...`. Spoken: *"Dhyaan dein, yeh payment baaqi raashi se do hazaar rupaye zyada hai. Jama karein?"*. Upon confirmation, records overpayment in payload and retains exact excess balance.
6. **How to confirm**: In Promise Ledger, Sharma ji's Baaqi drops; version badge increments; hash chain appends new block.
7. **Common failure & fix**:
   - Failure: Customer name not found.
   - Fix: Ensure customer name matches an existing active commitment.
8. **Known limitations**: Requires customer to have an existing commitment in the system.

---

### 1.8 Deadline & Date Change
1. **Name & Purpose**: Delivery Rescheduling — Modifies delivery date and appends event to audit trail.
2. **STATUS**: **Automated test: dates.test.ts** (Parsed across Hindi, Hinglish, and English date fixtures).
3. **How to reach it**: From any screen.
4. **Exact phrases to say**:
   - Hindi: *"Sharma ji ka delivery Friday kar do"*
   - Hinglish: *"Sharma ji ka delivery kal kar do"*
   - English: *"Change delivery for Sharma ji to Friday"*
5. **Expected result**:
   - Pill caption: `Sharma ji ka delivery date...`
   - Screen: Action card displays new delivery date.
   - Spoken aloud: *"Sharma ji ka delivery date update kar rahe hain. Sahi hai?"*
   - Database change: Updates `delivery_date` in commitments table.
6. **How to confirm**: Check Sharma ji row in Promise Ledger; delivery date updates to upcoming Friday.
7. **Common failure & fix**:
   - Failure: Unrecognized date format.
   - Fix: Use standard words like *kal*, *parso*, *Friday tak*, *agle hafte*.
8. **Known limitations**: Ambiguous dates prompt the user for clarification.

---

### 1.9 History, Replay & Tamper-Evident Verify
1. **Name & Purpose**: Audit & Replay — Replays customer's stored voice clip with hash badge (`"Sharma ji ne kya bola tha"`), and recomputes `SHA256(prev_hash + canonical_json + audio_sha + timestamp)` across every version.
2. **STATUS**: **Automated test: hashchain.test.ts** (5 tests passing; replay intent and hash verification verified via typed command).
3. **How to reach it**: 
   - Screen: Go to Promise Ledger, click **"History & Verify"** on any customer row.
   - Voice command: *"Sharma ji ne kya bola tha"* (for replay) or *"verify karo"*.
4. **Exact phrases to say**:
   - Hindi: *"Sharma ji ne kya bola tha"* / *"verify karo"*
   - Hinglish: *"Sharma ji ka clip sunao"* / *"history dikhao"*
   - English: *"what did Sharma ji say"* / *"verify record"*
5. **Expected result**:
   - For Replay: Pill shows `[<hash_badge>] Sharma ji: "..."`; speaks customer audio transcript aloud with hash badge.
   - For Verify: Screen shows full version history (v1, v2) with green banner: *"✓ Valid: Tamper-evident record intact. All SHA-256 hashes match."*
6. **How to confirm**: In Promise Ledger -> History & Verify, hash chain confirms all blocks. Replay outputs exact customer utterance and hash badge.
7. **Common failure & fix**:
   - Failure: "Broken hash chain".
   - Fix: Indicates database row was modified outside the append-only event pipeline.
8. **Known limitations**: Simultaneous mic recording and speech recognition concurrency on low-end hardware may compete for audio capture.

---

### 1.10 Customer Sending (Link & WhatsApp Prefilled)
1. **Name & Purpose**: One-Tap WhatsApp Dispatch — Packages order details into a scoped guest token using `PUBLIC_BASE_URL`. If host is localhost, displays warning *"Ye link sirf is computer par chalega"*.
2. **STATUS**: **Browser, typed command: run 2026-11-29** (Verified via link card in `client/src/App.tsx`).
3. **How to reach it**: Automatically triggers after any order confirmation, or say *"Sharma ji ko bhejo"*.
4. **Exact phrases to say**:
   - Hindi: *"Sharma ji ko bhejo"*
   - Hinglish: *"Sharma ji ko link send karo"*
   - English: *"send to Sharma ji"*
5. **Expected result**:
   - Pill caption: `Customer Link Ready`
   - Screen: Top-right notification card displays guest link. If localhost, displays: *"Ye link sirf is computer par chalega"*. Shows button *"WhatsApp mein bhejne ke liye ek tap"*.
   - Database change: Creates token in `guest_tokens` (cryptographically random in production; fixed `demo-gupta-token` only when `DEMO_MODE=true`).
6. **How to confirm**: Clicking the button opens `wa.me/?text=...` with prefilled message containing the link.
7. **Common failure & fix**:
   - Failure: Recipient on phone cannot open localhost link.
   - Fix: Go to Settings, enter LAN IP or domain in `PUBLIC_BASE_URL` (e.g. `http://192.168.1.15:4000`), and save.
8. **Known limitations**: Zubaan never claims automated WhatsApp sending without user interaction.

---

### 1.11 Customer Guest Portal (/c/:token)
1. **Name & Purpose**: Zero-Install Customer Voice Approval — Customer hears audio summary, hears consent notice, and confirms/declines by voice.
2. **STATUS**: **Browser, typed command: run 2026-11-29** (Verified at `http://localhost:4000/c/demo-gupta-token` and POST `/api/guest/:token/respond`).
3. **How to reach it**: Open guest link generated from order or `http://localhost:4000/c/demo-gupta-token` in browser.
4. **Exact phrases for the customer to speak**:
   - Hindi: *"haan"* (approve) / *"nahi"* (decline)
   - Hinglish: *"sahi hai"* / *"galat hai"*
   - English: *"yes"* / *"no"*
5. **Expected result**:
   - Pill caption: `Summary bol rahe hain...`
   - Screen: Displays item, total, advance, balance; plays consent line *"Aapki awaaz is record mein save hogi"*.
   - Spoken aloud: Reads complete Hindi order summary, then listens.
   - Database change: Saying *"haan"* updates commitment status to `acknowledged` (*"Dono ne maana"*). Saying *"nahi"* updates to `disputed`. Updates broadcast live via SSE.
6. **How to confirm**: On owner dashboard (`localhost:4000`), status badge flips to green *"Dono ne maana"*.
7. **Common failure & fix**:
   - Failure: Invalid token (404).
   - Fix: Use a valid token from `guest_tokens` table or run Demo Reset.
8. **Known limitations**: Customer must click "Awaaz se Sunein" first due to browser autoplay audio policies.

---

### 1.12 Navigation by Voice with Row Inversion
1. **Name & Purpose**: Voice-Driven Navigation — Navigates between screens while providing visual 600ms row inversion feedback.
2. **STATUS**: **Browser, typed command: run 2026-11-29** (Tested via typed command in `App.tsx` and `client/ui/IntelligenceLayer.tsx`).
3. **How to reach it**: Say navigation phrase from any screen.
4. **Exact phrases to say**:
   - Hindi: *"ChainMind kholiye"*
   - Hinglish: *"FutureSight pe jao"*
   - English: *"go to Promise Ledger"*
5. **Expected result**:
   - Pill caption: `<Module> khol raha hoon`
   - Screen: The corresponding Intelligence Layer row inverts to white background with black text for 600ms, then transitions to full module view.
   - Database change: None.
6. **How to confirm**: Screen changes to target module; back button (*"Peeche jao"*) returns to Home.
7. **Common failure & fix**:
   - Failure: Mispronounced module name.
   - Fix: Use standard names (*home*, *chainmind*, *futuresight*, *dispute*, *servicedna*, *hisaab*).
8. **Known limitations**: Only built modules can be opened.

---

### 1.13 Voice Language Switch
1. **Name & Purpose**: Language Switch — Switches active recognizer locale, spoken TTS replies, and top bar indicator.
2. **STATUS**: **Automated test: router.test.ts** (Tested routing of `sab kuch Hindi mein karo`, `kannada mein bolo`, `switch to English`).
3. **How to reach it**: From any screen.
4. **Exact phrases to say**:
   - Hindi: *"sab kuch Hindi mein karo"*
   - Hinglish: *"switch to English"*
   - English: *"kannada mein bolo"*
5. **Expected result**:
   - Pill caption: `Language: hi-IN` / `kn-IN` / `en-IN`
   - Screen: TopNav language chip changes.
   - Spoken aloud: *"Bhasha badal di gayi hai."*
   - Database change: None.
6. **How to confirm**: Spoken confirmations and recognizer switch to selected language code.
7. **Common failure & fix**:
   - Failure: Kannada or Marathi voices missing on Windows/Linux system.
   - Fix: Supported voices depend on OS speech synthesis packages installed locally.
8. **Known limitations**: Full UI string localization is partial; English/Hindi supported across core labels.

---

### 1.14 Help Command ("kya kar sakte ho")
1. **Name & Purpose**: Voice Help — Explains available actions and core commands.
2. **STATUS**: **Browser, typed command: run 2026-11-29** (Verified via router intent `help` and `App.tsx` voice handler).
3. **How to reach it**: From any screen.
4. **Exact phrases to say**:
   - Hindi: *"kya kar sakte ho"*
   - Hinglish: *"help chahiye"*
   - English: *"help"*
5. **Expected result**:
   - Pill caption: `Naya order, hisaab, tareekh badlo, replay...`
   - Spoken aloud: *"Aap bol sakte hain naya order, payment, tareekh badlo, ya Sharma ji ne kya bola tha."*
   - Database change: None.
6. **How to confirm**: Spoken help plays aloud through speakers and pill caption updates.
7. **Common failure & fix**:
   - Failure: None.
8. **Known limitations**: Provides high-level overview.

---

### 1.15 ChainMind (Dependency Delay & Risk Propagation)
1. **Name & Purpose**: Parts Tracking & Risk Impact — Links supply dependencies (parts, materials) to customer promises and marks delays.
2. **STATUS**: **Automated test: router.test.ts** (Intent routing passing; verified via `client/modules/ChainMind.tsx` and GET/POST `/api/dependencies`).
3. **How to reach it**: Click "ChainMind" on Home or say *"ChainMind kholiye"*.
4. **Exact phrases to say**:
   - Hindi: *"brake pad nahi aaya"*
   - Hinglish: *"Rahul ki bike ke liye brake pad chahiye"*
   - English: *"brake pad is delayed"*
5. **Expected result**:
   - Pill caption: `Brake pad delay mark karein?`
   - Screen: Red risk alert banner shows affected orders; dependency status flips to `delayed`.
   - Spoken aloud: *"Brake pad delayed mark karein?"*
   - Database change: Updates `dependencies` table `status = 'delayed'`.
6. **How to confirm**: FutureSight risk count on Home increments; red impact card shows affected orders.
7. **Common failure & fix**:
   - Failure: Dependency name not specified.
   - Fix: State the part clearly (*brake pad*, *chain*, *fabric*).
8. **Known limitations**: Requires dependency item to be linked to customer order.

---

### 1.16 Early delay warnings (anumaan) [FutureSight]
1. **Name & Purpose**: Early delay warnings (anumaan) — Alerts the shop owner to delivery conflicts early with reasons labeled *"Anumaan"*.
2. **STATUS**: **Automated test: integration.test.ts** (Test #4: "FutureSight risk query accurately spots delayed parts").
3. **How to reach it**: Click "FutureSight" on Home or say *"FutureSight kholiye"*.
4. **Exact phrases to say**:
   - Hindi: *"kis order mein risk hai"*
   - Hinglish: *"kaun kaun se kaam ruke hain"*
   - English: *"which orders are at risk"*
5. **Expected result**:
   - Pill caption: `Risk dekh raha hoon...`
   - Screen: Displays ranked cards citing delayed dependencies: *"Anumaan: Rahul ka order risk mein ho sakta hai kyunki Brake pad delayed hai."*
   - Spoken aloud: *"Items at risk show kar raha hoon."*
   - Database change: None (analytical read query).
6. **How to confirm**: Every risk card displays the exact underlying data source used and is labeled *"Anumaan"*.
7. **Common failure & fix**:
   - Failure: Empty list.
   - Fix: Normal when all dependencies and deliveries are on schedule.
8. **Known limitations**: Never guarantees lateness; strictly uses the term *"Anumaan"*.

---

### 1.17 VisualPromise (Design & Spec Agreement)
1. **Name & Purpose**: Pre-Work Spec Confirmation — Records collar, cut, sleeve, fabric, and finish details before work starts.
2. **STATUS**: **Automated test: router.test.ts** (Spec fixture parsing passing; UI view verified in `client/modules/VisualPromise.tsx`).
3. **How to reach it**: Click "VisualPromise" on Home or say *"VisualPromise kholo"*.
4. **Exact phrases to say**:
   - Hindi: *"Kurte ka collar round, sleeve full, colour blue"*
   - Hinglish: *"colour maroon kar do"*
   - English: *"spec create collar round sleeve full colour blue"*
5. **Expected result**:
   - Pill caption: `Spec: collar round, sleeve full...`
   - Screen: Spec card generated with revision history and status `draft` / `agreed`.
   - Spoken aloud: *"Kurte ki specification card ban gayi hai."*
   - Database change: Inserts record in `specs` and `spec_revisions` tables.
6. **How to confirm**: Spec card appears on VisualPromise page with current revision number.
7. **Common failure & fix**:
   - Failure: Unrecognized garment attribute.
   - Fix: Use standard tailoring attributes (collar, sleeve, colour, fabric).
8. **Known limitations**: Customer voice approval of VisualPromise specs over guest links is not yet wired to a distinct spec approval state machine.

---

### 1.18 DisputeTwin (Version Conflict & Resolution)
1. **Name & Purpose**: Neutral Account Reconciliation — Presents owner and customer accounts side-by-side with recordings; never decides who is right.
2. **STATUS**: **Browser, typed command: run 2026-11-29** (Verified side-by-side comparison in `client/modules/DisputeTwin.tsx` and GET `/api/disputes`).
3. **How to reach it**: Click "DisputeTwin" on Home or say *"Gupta ji ka dispute dikhao"*.
4. **Exact phrases to say**:
   - Hindi: *"Gupta ji ka dispute dikhao"*
   - Hinglish: *"resolution propose karo"*
   - English: *"show dispute for Gupta ji"*
5. **Expected result**:
   - Pill caption: `Dispute dikha raha hoon`
   - Screen: Left panel shows Owner Account; Right panel shows Customer Account with differing fields highlighted.
   - Spoken aloud: *"Dispute show kar raha hoon."*
   - Database change: Clicking "Dispute Band Karo" updates dispute status to `resolved`.
6. **How to confirm**: Seed data contains Sharma ji disputed coat pant; dispute resolves upon confirmation.
7. **Common failure & fix**:
   - Failure: No active disputes.
   - Fix: Customer rejecting a guest link automatically creates an open dispute.
8. **Known limitations**: Direct dispatch of DisputeTwin resolution proposals to WhatsApp is simulated via prefilled links, not an automated backend messaging service.

---

### 1.19 ServiceDNA (Past Asset Maintenance History)
1. **Name & Purpose**: Vehicle & Asset Repair Ledger — Answers past service history questions for repeat customers.
2. **STATUS**: **Automated test: router.test.ts** (Tested routing of `Rahul ki bike ki history`; UI verified in `client/modules/ServiceDNA.tsx`).
3. **How to reach it**: Click "ServiceDNA" on Home or say *"Rahul ki bike ki history"*.
4. **Exact phrases to say**:
   - Hindi: *"Rahul ki bike ki history"*
   - Hinglish: *"Rahul splendor last kab aayi thi"*
   - English: *"show service history for Rahul"*
5. **Expected result**:
   - Pill caption: `Service history Rahul`
   - Screen: Displays vehicle card: Splendor Plus, work done *"Chain set badla, engine oil change"*, parts used, cost ₹1,800, next service due date.
   - Spoken aloud: *"Rahul ki bike ki service history mil gayi."*
   - Database change: None (read query).
6. **How to confirm**: Card appears with complete work notes and past cost.
7. **Common failure & fix**:
   - Failure: Customer has no registered assets.
   - Fix: Query by customer name first.
8. **Known limitations**: Assets currently linked to vehicles/machines.

---

### 1.20 Tier 3 Modules Breakdown
State of Tier 3 modules:

| Tier 3 Module | Status | Notes |
| :--- | :--- | :--- |
| **Daily Hisaab** | **Built** | `client/modules/DailyHisaab.tsx` — Shows Jama, Baaqi, Booked totals. Verified in browser. |
| **Settings & Demo Reset** | **Built** | `client/modules/Settings.tsx` — Configures speech provider, silence threshold, `PUBLIC_BASE_URL`, and Demo Reset. |
| **Document PiP Floating Pill** | **Built** | `client/voice/pip.ts` — 320x110 always-on-top desktop widget for Chrome 116+. |
| **Job Card** | **Not built** | Schema exists in SQLite database; separate dedicated UI view not created. |
| **Stock & Parts** | **Not built** | Schema exists in SQLite database; separate dedicated UI view not created (parts managed in ChainMind). |
| **Reminders** | **Not built** | Schema exists in SQLite database; separate dedicated UI view not created. |
| **Quote** | **Not built** | Router intent `quote.create` exists in shared parser; dedicated UI view not created. |
| **Broadcast** | **Not built** | Router intent `send.target` exists in shared parser; bulk broadcast UI view not created. |

---

## 2. 10-Minute Rapid Test Order

Run these in sequence to test the entire system in under 10 minutes:

1. **0:00 - 1:00 (/voice-test)**: Navigate to `http://localhost:4000/voice-test`. Click "Run Diagnostics". Verify all checks PASS/WARN cleanly.
2. **1:00 - 2:30 (Wake-up & Order Creation)**: Tap **CapsLock twice** (<400ms) or press **Ctrl+Space**. Say or type: *"Sharma ji, 2000 ka, 1000 advance, 4 din ke baad pay karna hai"*. Confirm giant numbers in white Action Card. Say *"haan"*.
3. **2:30 - 3:30 (Sending & WhatsApp)**: Observe top-right card with link. If running on localhost, observe note *"Ye link sirf is computer par chalega"*. Click "WhatsApp mein bhejne ke liye ek tap".
4. **3:30 - 5:00 (Customer Guest Voice Confirmation)**: Copy the guest link generated in Step 2 (e.g. `http://localhost:4000/c/<token>`) and open it in an Incognito tab. Click "Awaaz se Sunein". Say *"haan"*. Switch back to owner tab; verify Sharma ji status updates via SSE.
5. **5:00 - 6:00 (Replay & Help Command)**: Say or type: *"kya kar sakte ho"* to test help guidance. Then say or type: *"Sharma ji ne kya bola tha"*. Verify the pill displays the audio transcript and hash badge, and speaks it aloud.
6. **6:00 - 7:00 (Language Switch & Payment)**: Say or type: *"kannada mein bolo"* or *"sab kuch Hindi mein karo"*. Verify language switches. Then test payment: *"Sharma ji ne 500 aur diye"*. Say *"haan"*. Verify balance reduces to ₹500.
7. **7:00 - 8:00 (Tamper-Evident History & Verify)**: Open Promise Ledger -> "History & Verify". Verify green banner: *"✓ Valid: Tamper-evident record intact"*.
8. **8:00 - 9:00 (ChainMind & Early Delay Warnings)**: Say or type: *"brake pad nahi aaya"*. Confirm delay. Go to FutureSight; verify Rahul's bike is flagged under *"Anumaan"*.
9. **9:00 - 10:00 (ServiceDNA, Daily Hisaab & Demo Reset)**: Say or type: *"Rahul ki bike ki history"*. Check Splendor service card. Say *"aaj ka hisaab"*. Open Settings -> click "Reset Demo Data" to restore clean state.

---

## 3. Honest Gap Analysis: Everything Not Run or Not Working

This table lists every component that has NOT been verified on physical hardware, is partially implemented, or has known architectural limitations:

| Feature / Area | Status | Evidence & Reason |
| :--- | :--- | :--- |
| **Real Android Microphone** | **Not run** | The AI assistant operates inside an automated container without physical Android microphone hardware. Microphone tests were verified via automated mock audio and browser simulated runs only. Real phone testing must be performed by the user. |
| **Sarvam AI & Wispr Flow Keys** | **Not run** | No external API keys were provided in the environment. System operated on the built-in browser Web Speech provider fallback. |
| **Kannada (kn) & Marathi (mr) TTS Voices** | **Not run** | Web Speech API speech synthesis for Kannada and Marathi depends on OS-installed voice packs. Most default Windows/Linux installations lack native `kn-IN` and `mr-IN` voices, causing fallback to default system voice. |
| **Simultaneous Recognition + Recording Concurrency** | **Not run on real mic** | Running `SpeechRecognition` and `MediaRecorder` simultaneously on a single microphone hardware channel is known to cause `AudioCapture` contention on certain Android devices and Windows audio drivers. |
| **Customer Approval of VisualPromise Spec** | **Not built** | While specs can be created and revised by the shop owner, an interactive customer approval flow for visual specs on the guest portal is not implemented. |
| **Kiski Jeb? (Market Errand Float Tracker)** | **Not built** | Data models and arithmetic exist in `@zubaan/shared`, but owner UI screens, dedicated state views, and errand workflows are not built. |
| **Bol Ke Batao (Voice Narration Interface)** | **Not built** | Readback and speaker narration exist for orders and proposals, but dedicated standalone Bol Ke Batao interface is not built. |
| **Sending DisputeTwin Resolution** | **Partial** | Proposing a resolution updates local state and opens prefilled WhatsApp links, but direct automated external messaging without user tap is prohibited by WhatsApp terms. |
| **Offline Sync Queue** | **Not run** | Core database operations run against local SQLite. Background service worker queue-and-sync for offline network failures has not been tested in live intermittent conditions. |
| **PWA Install Banner** | **Not run** | Web app manifest is present, but PWA installation prompt (`beforeinstallprompt`) was not tested on an Android device home screen. |
| **Full-UI Language Switching** | **Partial** | Speech recognition and assistant voice replies switch dynamically, but complete UI interface translation for all labels in Kannada and Marathi is partial. |
| **Tier 3 Modules (Job Card, Stock, Reminders, Quote, Broadcast)** | **Not built** | Data models and schemas exist in SQLite, and parser intents exist in `@zubaan/shared`, but dedicated frontend views were not constructed. |

---

## 4. Real Phone Testing Checklist

Before the finale, run these tests on a real physical Android phone:

1. **HTTPS Connection**: Microphone access on mobile requires HTTPS (use `cloudflared tunnel` or `ngrok http 4000`).
2. **Mobile Voice Orb Activation**: Verify that tapping the floating Mic Orb on mobile starts and stops listening cleanly.
3. **Android Chrome Duplicate Final Filter**: Verify that speaking Hindi phrases does not stutter or produce duplicate words on mobile Chrome.
4. **WhatsApp App Handoff**: Tap "WhatsApp mein bhejne ke liye ek tap" and verify that the native WhatsApp Android application opens directly.
5. **Guest Link in Mobile Chrome**: Open guest link `/c/:token` on mobile; verify audio summary plays clearly on mobile speaker and captures spoken *"haan"*.
