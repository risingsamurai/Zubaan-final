# ZUBAAN — 90-Second Demo Runbook

**Goal**: Deliver a seamless, real-time voice-driven demonstration of Zubaan in 90 seconds flat. Showcase continuous hands-free voice control, live progressive order drafting, two-party cryptographic commitment sealing over a public link with real audio recording, audio replay verification, and early supply chain risk ripple.

---

## 1. Pre-Demo Checklist (Complete 5 Minutes Before Presentation)

| Check | Item | Verification Command / Step |
| :--- | :--- | :--- |
| [ ] | **Google Chrome Browser** | Launch in Google Chrome or Microsoft Edge (Web Speech API requires Chromium). |
| [ ] | **Microphone Permission** | Open `http://localhost:4000/voice-test`. Confirm green mic level indicator moves when you speak. |
| [ ] | **Public Cloudflare Tunnel** | Confirm tunnel is running (`cloudflared.exe tunnel --url http://localhost:4000`). Verify `PUBLIC_BASE_URL` in Settings (`http://localhost:4000/settings`). |
| [ ] | **Speaker Volume** | Ensure system output volume is $\ge 70\%$. Assistant gives spoken Hindi audio readbacks. |
| [ ] | **Clean Slate Demo Reset** | Say *"demo reset karo"* or click **Settings $\rightarrow$ Reset Demo Data**. This restores seed state (6 promises, 0 disputes). |
| [ ] | **Mobile Test Phone (Optional)** | Keep a phone handy with QR scanner / WhatsApp to open the customer link live on mobile cellular data. |

---

## 2. The 90-Second Demo Timeline

### Segment 1: Activation & Hands-Free Control (0:00 – 0:15)
- **Action**: Focus the Zubaan window. Press **Double CapsLock** (tap CapsLock twice within 400ms) or **Ctrl+Space**.
- **Visual**: The dark floating Voice Pill mounts at bottom center with wave bars and caption: `"Sun rahe hain..."`.
- **What to say to audience**:
  > *"Zubaan is completely hands-free for shop owners. After one gesture — double Caps Lock or Ctrl+Space — you never have to touch the keyboard or mouse again. Zubaan stays listening."*

---

### Segment 2: Progressive Live Drafting & Confirmation (0:15 – 0:35)
- **Spoken Voice Command**:
  > **"Sharma ji, do hazaar ka, ek hazaar advance, char din ke baad pay karna hai"**
- **Live Visuals**:
  1. **Interim streaming**: Watch the `LiveDraftCard` appear field-by-field in real time:
     - Customer: `Sharma ji`
     - Total: `₹2,000`
     - Advance: `₹1,000`
     - Baaqi (Balance): `₹1,000`
  2. **Utterance Finalized**: The giant `EditorialActionCard` appears with readback text.
  3. **Voice Readback**: Assistant reads back: *"Sharma ji ka do hazaar ka order, ek hazaar advance, baaqi ek hazaar. Sahi hai?"*
- **Spoken Voice Command**:
  > **"Haan"**
- **Result**: Card confirms with `"Ho gaya ✓"`. The customer link banner slides in with WhatsApp button and public link: `https://<tunnel-domain>/c/<token>`.

---

### Segment 3: Customer Consent with Real Audio Recording (0:35 – 0:55)
- **Action**: Click or open the customer link in an Incognito tab or scan on mobile phone.
- **Visual on Customer Screen**:
  - Clean bilingual card showing order breakdown: `Total: ₹2,000`, `Advance: ₹1,000`, `Baaqi: ₹1,000`.
  - Notice: *"Aapki awaaz is record mein save hogi (tamper-evident audit)."*
- **Action on Customer Screen**: Tap **"Awaaz se Sunein aur Jawab Dein"** or **"Haan (Sahi Hai)"**.
- **Customer Result**:
  - Phone records the customer's actual voice with `MediaRecorder`.
  - Server saves the audio clip on disk (`server/data/audio/<sha256>.webm`).
  - Screen updates to: **"Pushti Darj Ho Gayi (Dono ne maana)"** with cryptographic **`SHA-256: <hash>`** badge!

---

### Segment 4: Instant Voice Replay Query (0:55 – 1:15)
- **Switch Back to Owner Screen**.
- **Spoken Voice Command**:
  > **"Sharma ji ne kya bola tha"**
- **Live Visuals & Audio**:
  - An audio player card appears: `Awaaz Record • SHA-256: <first-16-chars>...`.
  - The browser immediately plays the actual recorded audio clip from disk!
  - Assistant announces: *"Sharma ji ki clip. Customer reply: Haan sahi hai"*.
- **What to say to audience**:
  > *"When a customer claims they never agreed or disputed the advance, the owner doesn't argue. With one voice query, Zubaan plays back the customer's spoken consent clip, cryptographically bound to the transaction's SHA-256 hash."*

---

### Segment 5: ChainMind Delay Ripple & Tamper-Evident Chain (1:15 – 1:30)
- **Spoken Voice Command**:
  > **"Brake pad nahi aaya"**
- **Result**: ChainMind marks dependency delayed. Assistant asks to confirm $\rightarrow$ say **"Haan"**.
- **Spoken Voice Command**:
  > **"FutureSight kholo"**
- **Visual**: Shows **Anumaan (Estimate)**: Rahul's bike delivery is flagged at risk because brake pad is delayed.
- **Spoken Voice Command**:
  > **"Promise Ledger kholo"**
- **Action**: Click **"History & Verify"** on Sharma ji's row $\rightarrow$ Click **"Verify Hash Chain"**.
- **Visual**: Green banner flashes:
  > **✓ Valid: Tamper-evident record intact. All SHA-256 hashes match.**
- **Closing Punchline**:
  > *"Zubaan: No typing. No paperwork. Zero disputes. Sealed with voice and cryptography."*

---

## 3. Fallback & Failure Recovery Guide

| Problem | Root Cause | Instant Recovery Action |
| :--- | :--- | :--- |
| **Speech recognition stops hearing you** | Chrome dropped mic stream after OS audio interrupt | Press **Ctrl+Space** twice to toggle session off and back on. |
| **No audio output / TTS is silent** | Browser autoplay policy blocked speech synthesis | Click anywhere on the browser window once to grant audio context. |
| **Utterance misinterpreted or low confidence** | Background crowd noise in demo hall | Zubaan will say *"Samjha nahi"* and display top 3 closest actions. Simply say **"Ek"**, **"Do"**, or **"Teen"** to select. |
| **Emergency mic hardware failure** | Laptop microphone disconnects | Click the **Debug button (top right)** or press **`?debug=1`**. Type the Hindi command directly into the input box and press Enter. It follows the exact same pipeline. |
| **Public tunnel expires / drops** | Cloudflare quick tunnel disconnected | Run `cmd /c "npm run tunnel"` or copy new trycloudflare URL into **Settings $\rightarrow$ Public Base URL**. |
| **Undo accidental command** | Spoke wrong amount or name | Say **"Wapas"** or **"Cancel"** to immediately abort the pending proposal. |

---

## 4. Key Pronunciation Cheat Sheet

| Command / Intent | Spoken Words |
| :--- | :--- |
| Start voice session | Double-tap **CapsLock** or press **Ctrl+Space** |
| Create order | *"Sharma ji, do hazaar ka, ek hazaar advance, char din baad"* |
| Confirm action | *"Haan"* or *"Sahi hai"* or *"Confirm karo"* |
| Reject action | *"Nahi"* or *"Galat hai"* or *"Wapas"* |
| Replay customer audio | *"Sharma ji ne kya bola tha"* |
| Supply delay ripple | *"Brake pad nahi aaya"* |
| Navigate modules | *"Promise Ledger kholo"*, *"FutureSight kholiye"*, *"ChainMind pe jao"* |
| Stop session | *"Band karo"* or double-click the (X) button on the pill |

---

## 5. "Ravi ka din" — one tailor's day (demo data, about 4 minutes)

Ravi runs a tailoring shop. Every step below is spoken; every write waits for "haan".

**Setup:** `npm run seed:demo-ravi`, then `npm run start:demo-ravi`, and open http://localhost:4200. This is a separate database (server/data-demo-ravi); the top bar shows the **Demo data** badge. The seeded data:
- Two weeks of orders.
- Imran Khan's order: he said "Nahi" on his customer link ("1200 hi tay hua tha").
- Gopal's sherwani: waiting on delayed cloth from Sharma Textiles.
- Yesterday's galla, closed at ₹1,000.
- Meena's payment and Suresh's kurta from this morning.

**Automated check:** `npm run test:ravi-day` runs the same story in a browser (mock Gemini for Baat Pakki, fake mic) and verifies every order's chain.

| Time | Ravi says | What the judges see |
|---|---|---|
| 11:00 | "sauda suno" | Baat Pakki listens; a banner and timer; Zubaan tells the customer the talk is heard to write the order and the audio is not saved. |
| | (haggle) "do kurta silwane hain", "ek kurta ka 700", "650 kar do", "theek hai, 300 advance" | Nothing is spoken while they talk; the lines are collected. |
| | "sauda khatam" | One question at a time: "Grahak ka naam?" A date answer ("20 tareekh") is refused; "Deepak" is accepted. |
| | "haan" | The read-back ("Deepak, 2 kurta. 650 ek ka, 2 piece. Total 1,300 rupaye, advance 300, baaki 1,000.") was computed by code; the order is saved through the normal "haan". |
| 13:00 | "Imran ke liye panch bulao" | Panch: owner speaks, "bas", customer speaks, "bas". The record is checked with the existing verify and up to 3 ways forward are suggested. Both say "haan" and a new settlement event is added. |
| 20:30 | "galla gino", "500 ke 4", "ho gaya" | The count is added by code, the gap is shown, and likely reasons are suggested (no AI). |
| | "galla chhodo", then "daily hisaab kholo" | Daily Hisaab shows the same receipts as Galla. |

**Needs a real mic or phone:**
- Baat Pakki with two real voices.
- The Panch customer clip.
- The customer link on a real phone.
- The browser voice on speakers.

**Fallbacks:**
- **No Gemini key:** Baat Pakki works from the browser words and says so.
- **Mic fails:** type the same lines in the command box.
- **Known gap:** on the Galla screen after "ho gaya", only "galla chhodo" leaves the count screen.
