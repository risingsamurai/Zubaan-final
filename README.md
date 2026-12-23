# Zubaan

Voice-first business assistant for shop and workshop owners in India.

**Live app:** https://zubaan-1csb.onrender.com (free hosting: the first visit after it has been idle takes about 50 seconds to wake up)

**Demo video:** https://youtu.be/Wnkfyfpr9a0

## Quick Start

```bash
npm install
npm run build:shared
npm test
```

## Architecture

- **shared/** — Pure TypeScript: router, number/date parsers, i18n, types, fixtures. Zero browser/server imports.
- **server/** — Node.js + Express + SQLite. All third-party API calls happen here.
- **client/** — React + Vite + Tailwind. PWA-ready.

## Environment Variables

Copy `.env.example` to `.env` and fill in as needed. Missing keys never crash the app.

```
PORT=4000
PUBLIC_BASE_URL=http://localhost:4000
SPEECH_PROVIDER=browser      # sarvam | wispr | browser | mock
SARVAM_API_KEY=
WISPR_API_KEY=
LLM_PROVIDER=rules           # openai | rules
OPENAI_API_KEY=
DEMO_MODE=true
TZ=Asia/Kolkata
```

## Testing

```bash
npm run test:voice   # Run all voice/router fixture tests
npm run test:shared  # Run all shared package tests
npm test             # Run all tests
```

## Assumptions

- "kal" in Hindi is interpreted as "tomorrow" (not yesterday) in delivery/payment contexts.
- When "sava do sau" is said, it means 225 (2.25 × 100). "paune teen sau" = 275 (2.75 × 100).
- The first number in "X ka Y advance" is total, the second is advance, unless "advance" comes before the second number.
- Guest tokens scope to exactly one record. Other records return 404.
- All timestamps use Asia/Kolkata timezone.
- This is a "timestamped record that supports a claim", not legally binding proof.

## Known Limitations

- India's data-protection requirements have not been reviewed and must be checked before real use.
- Speech providers (Sarvam, Wispr) and business tools need a network connection (queue-and-sync, not fully offline).
- Browser speech recognition quality varies by device and browser.

## Unbuilt Modules
- **Kiski Jeb?**: Not built. Errand data types and arithmetic exist in shared modules, but no UI or end-to-end errand flows are implemented.
- **Bol Ke Batao**: Not built. Audio readback of orders and commitments is supported, but a standalone Bol Ke Batao interface is not built.

## Phase B: Electron or Tauri Shell (Plan Only)

A desktop shell using Electron or Tauri would enable:
- System-wide global hotkey (e.g., via `uiohook-napi`) for activation from any app
- Native always-on-top floating pill showing session state and transcript
- Background audio capture without browser tab focus requirements

This is not built; it is a plan for post-hackathon development.

## Wording Rule

Never use: "proof", "legally binding", "guaranteed", "will be late", "will definitely".
Records are described as "a timestamped record that supports a claim".
Forecasts use "anumaan" (Hindi) / "may" and always show the reason and the data used.

## Docker (demo / judge run)

One command builds and starts the whole app — frontend, API, guest links and SSE on a single origin:

```bash
docker compose up --build -d
```

Open **http://localhost:3000**. No `.env` or API keys are required — the app runs in rules mode with browser speech fallback. Optional cloud keys (`GROQ_API_KEY`, `SARVAM_API_KEY`, …) can be added under `environment:` in `compose.yaml`.

```bash
docker compose logs -f zubaan   # follow logs
docker compose down            # stop — data is preserved in the zubaan-data volume
docker compose down -v         # stop AND delete data (destructive)
```

SQLite (`/data/zubaan.db`) and recordings (`/data/audio`) live in the named volume `zubaan-data`, so orders and guest links survive restarts. Migrations run automatically on first startup.
