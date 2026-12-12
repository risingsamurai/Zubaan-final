# Zubaan: 5-minute demo script (finale, 13 Dec 2026)

For the presenter on stage. Starts in English, then moves to Hindi, Kannada and an English customer page.

What has been checked: every line below ran with the real Gemini key, typed into the same Live session the
microphone uses (scripts/live-gemini-only-20.ts, 11 Dec). Reads reached Gemini 20/20 on both runs; browser voice was 0.
What has not been checked: none of this has run on a real microphone in the hall, or with the customer page on a
real phone. Rehearse both once before going on stage (see "Before you start").

## Before you start (10 minutes before)

1. Start the app from a fresh demo: Settings → Demo data → Reset, or `POST /api/demo-reset`. The app starts in English with 4 memory entries.
2. Open Chrome or Edge (not Brave). Allow the microphone.
3. Click once anywhere on the page. This warms up the Live session; the pill should read **Gemini · Aoede**.
4. Put the customer page on a second screen or phone: open an order → **Copy link**. On a phone the link needs `PUBLIC_BASE_URL` (a tunnel), never localhost.
5. Say one test line ("open the promise ledger"). If the pill shows **OFFLINE** or **RECONNECTING** for more than 30 s, use the backup at the end.

## 0:00 to 0:30: the problem (no app yet)

> "A tailor takes twenty orders a day by word of mouth. Amounts get misheard, dates get forgotten, and when the
> customer says 'I never agreed to that', there is nothing to show. Zubaan lets the owner just speak."

## 0:30 to 1:30: English, read only

| Say | What the audience sees |
|---|---|
| "Open Zubaan Command." | The Command Center: robot in the middle, feature circles around it, Live Brain card on the right. |
| "How much does Sharma ji still owe?" | Live Brain lights You → Model → Plan check → Tool → Database. The answer is spoken; the amount comes from the database, not the model. |
| "Show me the balances as a chart." | A bar chart appears, one bar per order with money due. Every number is from the records. |
| "Find the blue kurta order." | Matching orders appear, marked strong or possible. Without a key it says "basic search". |

Line to say: *"The AI plans. Code looks up every name, amount and date."*

## 1:30 to 2:30: a write needs the owner's yes

| Say | What the audience sees |
|---|---|
| "Sharma ji paid 200 rupees." | She reads it back. It starts with a memory hint ("Note: likes a slim collar.") and ends with "Record it?". The robot turns amber; chip 05 says **NEEDS YES**. Nothing is saved yet. |
| (wait for her to finish) "Haan." | The payment is saved. She says "Saved". The balance drops by 200 on screen. |

Line to say: *"Money, dates, sending and deleting are never saved until the owner says yes. The model cannot say yes for him."*

Memory (optional, 20 s): "Remember that Gupta ji likes a loose fit." → read-back → "Haan." → it appears on the Memory card.
Point out that memory only suggests. It never fills an amount or a date.

## 2:30 to 3:30: three languages at once

| Say | What the audience sees |
|---|---|
| (top bar) switch the app to **हिं (Hindi)** | The screen and her voice switch to Hindi. |
| (in Kannada, no switch needed) "ಇಂದಿನ ಹಿಸಾಬ್ ತೋರಿಸಿ" (show today's accounts) | Daily Hisaab opens; she answers in Hindi, the app language. She understands Hindi, English, Kannada, Marathi and Tamil speech whatever the app language is. |
| "Gupta ji ko link bhejo." | The order opens and the **WhatsApp** button pulses. She says one tap is needed. **Tap it yourself**: the app never sends by itself. |
| On the customer screen, choose **English** | The customer sees "Gupta ji, Sherwani, total …, delivery 10 December 2026. Is this correct?" in English only. |

Line to say: *"The owner speaks Kannada, hears Hindi, and the customer reads English. Amounts and dates are filled in by code on every side."*

## 3:30 to 4:30: the customer answers

| Do | What the audience sees |
|---|---|
| On the customer page, tap **Haan** (or say "haan") | The owner's screen updates live. A clip of the customer's voice is attached to the order. |
| Owner: "Play the customer's voice." | The clip plays back. |
| Owner: "Verify this record." | The chain check runs on the order's history. |

Line to say: *"Each confirmed step is added to a hash-chained history: a timestamped record that supports a claim."*

## 4:30 to 5:00: close

> "Show me how you work." (Hindi: "dikhao kaise kaam karti ho")

The Live Brain replays the last real run, step by step, with times.

> "Zubaan: the owner speaks, code checks, the customer confirms. No install for the customer."

## New feature: Counter Interpreter (was Do Zubaan, Ek Sauda), about 60 s

Use it in place of "three languages at once", or as an extra minute. You need a second person who speaks Tamil or Kannada (or read the customer lines from a phone).

| Say / do | What the judges see |
|---|---|
| Owner: "Do zubaan kholo." (English: "Start interpreter.") | The Ek Sauda page opens. The consent line shows. |
| Owner: "Grahak Tamil bolta hai." | The customer language is set to Tamil, and the consent line shows in Tamil too. The pill reads "INTERPRETER · HI ⇄ TA". |
| Customer (Tamil): "எனக்கு 3 சட்டைகள் வேண்டும்" | The line appears in the customer column, with the Hindi translation under it. She says the Hindi line to the owner. |
| Owner: "Teen shirt 1800 rupaye mein ban jayengi." | The Tamil translation appears and she speaks it to the customer. Every number is checked by code before anything is spoken. |
| Owner: "Deal pakka." | The deal card is built by code. Anything missing is asked one question at a time, to the right person. |
| Customer: "ஆமாம்" | The customer status turns to confirmed. |
| Owner: "Haan." | The order is saved through the same yes gate as every other write. She offers WhatsApp in Tamil; it opens only after "haan", and the owner presses send. |

Line to say: *"Gemini only translates. Code checks every number in both directions, works out the deal and reads it back to both sides. Nothing is saved until both say yes."*

Real-key result to quote, if asked: 20 text turns (Hindi⇄Tamil, English⇄Kannada), 0 numbers changed, median 0.6 s per translation.

## New feature: Voice Note Orders (was Awaaz Ka Order), about 45 s

Have 1 or 2 synthetic notes on the laptop (scripts/fixtures/voice-notes/hi-meena.wav, ta-suresh.wav). Never use a real customer's voice.

| Say / do | What the judges see |
|---|---|
| Owner: "Check this voice note." | Voice Note Orders opens; the ghost cursor points at "Choose voice note". |
| Tap it, pick hi-meena.wav and ta-suresh.wav | Two queue rows: "Listening", then "Ready to confirm". |
| Tap "Show transcript" | The Hindi original and the English translation. Fields carry "heard" or "check this". "Friday tak" shows as a real date, worked out by code from the note's received date. Total ₹1,200 = 2 × ₹600, by code. |
| Owner: "Make the order." | The usual read-back card. Nothing is saved yet. |
| Owner: "Haan." | The order is saved through the same yes gate. She offers the customer link on WhatsApp; it opens only after "haan". |
| Drop hi-meena.wav again | "You already added this voice note." |

Line to say: *"Customers already send voice notes. Gemini only listens and extracts; code works out the date and the total, she asks only what is missing, and the audio itself is never kept."*

Backup line if the model is slow or down: the page shows "Can't process voice notes right now" with Retry. Say: *"Gemini is busy; the note is not lost, Retry sends it again, and it never makes up a draft."*

## Backup lines (if something goes wrong)

| Problem | What to do or say |
|---|---|
| Pill stays **RECONNECTING** | Keep talking to the audience. It retries at 0.5, 1, 2 and 4 s, then every 5 s. After 30 s a red banner appears: reload the page and click once. |
| She asks "Yes or no?" after your "haan" | Your yes came before her read-back finished. Say "haan" again once she stops. (In the real-key runs, 3 of 18 yeses were ignored like this. None were saved wrongly.) |
| She misheard a number | Say the correction: "200 nahi 250". She reads the new amount back; nothing is saved until "haan". |
| A wrong page opened | "Go back." Or press **Back** in the top bar. |
| Microphone does not work in the hall | Type the same lines in the box at the top ("Speak or type …"). They go to the same Live session. |
| No internet or no key | Say: "Without a key, Zubaan still starts; meaning search becomes basic search and the voice session shows OFFLINE." Do not run the voice part. |
| Interpreter shows "a number changed" | That is the number check working: nothing was spoken to the other side. Say: "Code stopped a translation that changed a number." Then say the line again, slowly. |
| Interpreter asks "who said that?" | Tap **Owner** or **Customer** under the line. |
| Customer page cannot open on the phone | Show it on the laptop in a second tab. Tunnel addresses change on every restart, so copy the link again. |

## Do not say

- "proof", "legally binding", "guaranteed", "will". Say "a timestamped record that supports a claim"; say "may" or "anumaan" for forecasts.
- "verified" unless the check ran on stage.
- That WhatsApp sends automatically. It needs one tap.
- 22 languages, or Wispr or Sarvam support. The demo uses Hindi, English and Kannada.

## New feature: Bill Check (was Bill Jaanch), about 45 s
| Say | Judges see |
|---|---|
| Owner: "Check this bill." (or "Bill Jaanch karo") | Bill Check opens; the camera starts; the ghost cursor points at "Open camera". |
| Hold a printed bill flat for about 1 s | The photo is taken by itself; tap "Check this photo". Progress shows "Reading… N s" with Stop. |
| (result) | The table with amber/red cells; one line such as "1 thing to check · ₹240 more than expected"; she speaks it and the top findings. All maths by code. |
| Owner: "Message the supplier about the difference." | The WhatsApp card with a polite message listing the ₹ difference; WhatsApp opens only after "haan"; the owner presses send. |
| Owner: "Save this bill." → "Haan." | Read-back, then the bill and its item rates are saved; the next bill from this supplier flags a price rise. |
| Backup line | If Gemini is slow: "Bill upload karo" with the same photo used in rehearsal returns the earlier result at once (cache, labelled "Earlier result"). |

## New feature: Worker Wages (was Karigar Hisaab), about 60 s
| Say | Judges see |
|---|---|
| Owner: "Add worker Ramesh, phone 98765 43210, speaks Bengali." → "Haan." | Read-back, then Ramesh appears in Worker Wages. |
| Owner: "Blouse stitching is 150 per piece." → "Haan." / "Alteration is 50." → "Haan." | Each rate is read back and saved after yes. |
| Owner: "Ramesh did 6 blouses and 2 alterations today." | Read-back "6 × ₹150 + 2 × ₹50 = ₹1,000" (code); "Haan" saves it. |
| Owner: "Gave Ramesh 500 advance." → "Haan." then "What do I owe Ramesh this week?" | "Work ₹1,000, advance ₹500, paid ₹0. You owe ₹500." The week sheet opens. |
| Owner: "Send Ramesh his week." → "Haan." | WhatsApp opens with the /w/ link; on the second phone the page is in Bengali (unreviewed badge) with Correct / Not correct. Tap "Not correct", type "5 blouses". The owner's row turns "Worker disputed" with the note. |
| Owner: "Ramesh did 5 blouses today, not 6." → "Haan." | A new correcting entry (−1 × ₹150); nothing earlier is erased. |
| Backup line | If the second phone has no network: open the /w/ link on the laptop in a new tab and tap there. |

## New: Records (the main database), about 40 s
| Say | Judges see |
|---|---|
| Owner: "Open database." (or "Records dikhao") | Records opens: six cards (Total earned, To collect, Overdue, Spent, Net, Orders), two charts, the record-chain strip "Record chain checked · intact · <time>". |
| Owner: "How much did I earn this month?" | She says the code-made amount ("You received ₹… this month."); the Total earned card is highlighted and the Payments tab opens. |
| Owner: "Kitna paisa baaki hai?" / "Who owes the most?" | "₹… is still to collect." / "<name> owes the most: ₹…", with the matching card and the Customers tab sorted by balance. |
| Owner: "Show overdue orders." | The table filters to Overdue; click a row: the side drawer shows the full order with "Open in module". |
| Owner: "Export this." | The CSV of the current view downloads (every row, not just the page). |
| Owner: "Word mein export karo." | A .docx downloads: cover page, summary, every tab, bill photos, page numbers. |
| Backup line | Click the Overdue card, then a row, then "Export CSV" by hand: the same results without voice. |

## New: Updates briefing, about 20 s
| Say | Judges see |
|---|---|
| Owner: "What are the updates?" (or "Kya update hai?") | She answers at once, with no model: "5 updates. 2 payments are overdue: ₹1,300 … ." The Updates panel lists the same items. |
| Tap "2 payments are overdue" | Records opens filtered to Overdue. |
| Backup line | Press "Updates" in the top bar: the same panel. On an empty shop it shows "Everything is okay". |

## New: Scan to confirm (QR), about 30 s
Before the demo: start the server, then in a second terminal `npm run share` (prints the address and a QR).
| Say | Judges see |
|---|---|
| Save a deal as usual ("haan") | The customer-link card shows a "Scan to confirm" QR and "Waiting for the customer". |
| Owner: "QR dikhao" (or "show the QR") | The QR gets bigger. |
| Customer scans it with their phone and presses yes | The owner's card flips to "✓ Customer confirmed" by itself. |
| Backup line | Through the share address, only the customer page opens: the owner app answers 403. |

## New: the 8 features in Zubaan Command, about 2 minutes
Open Zubaan Command: 8 glowing orbs sit around the robot (Smart Cut, Design Lock, Picture Bill, Sign Speak on the left; Blindfold Mode, Deaf Mode, Head Control, No-Text Mode on the right). Every line below also works typed into the command box, and every feature has a home row.
Before the demo: use Chrome or Edge on `localhost` or the https share address (the camera and mic open only there); allow the camera once; the Gemini key on the server is needed only for reading a note and for translation.
| Say | Judges see |
|---|---|
| "Smart cut blouse bust 36, waist 30" | Smart Cut opens beside the robot: "Buy 1.00 m of 44-inch cloth", the pattern pieces, the pieces laid on the cloth. Press "Print full size": A4 sheets at 1:1 with a 5 cm test square. |
| "Design lock boat neck, puff sleeves, Sunita ke liye, bhej do" | Front and back sketches; the read-back asks for the yes. "Haan" saves it with a fingerprint and opens the WhatsApp link card. On a phone the customer presses "Haan, yahi mera design hai": the owner's list turns to Approved with the seal. |
| "Picture bill dikhao" | The bill as notes, coins, the item and moons for the nights left; the big speaker reads it in the customer's language. |
| "Deaf mode chalu karo" | Big captions of every line, on every screen; type a reply and the phone says it in the customer's language. |
| "Blindfold mode chalu karo", then "365 ka bill, 500 diye, kitna wapas" | Every screen is read aloud; the change: ₹135, drawn as notes. Hold a note to the webcam and press Space: it says which note (with the key). |
| "Sign speak chalu karo" | The webcam opens; show 3 fingers, then 5 + 2, then thumb + little finger: ₹37 shows and is said aloud in the customer's language. |
| "Head control chalu karo" | Turn your head: the pointer follows; blink on a button to tap it; smile on a yes card. |
| "No text mode chalu karo" | Big picture tiles, no words; each says its name. |
| Backup line | Every orb and home row opens its screen by tap; every mode has a switch on the Access screen ("access kholo"). |
Say: "Sign Speak uses simple counting signs, not full sign language." Do not claim note reading or translation accuracy: they were not tested with a real key.
