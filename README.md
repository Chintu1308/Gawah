# Gawah (गवाह — "Witness")

A mobile-first, voice-first record of days worked, wages, and advances for migrant construction workers in India, with a consent-gated Union Representative Dashboard.

## Quick Start (Zero Keys, Zero `.env` Required)

```bash
docker compose up --build
```

Open **http://localhost:3000** (Worker App) or **http://localhost:3000/union** (Union Dashboard).

The application starts and works with **no secret keys** and **no `.env` file**. All environment variables have safe code defaults (`PORT=3000`, `DB_PATH=/data/gawah.db` in Docker or `./data/gawah.db` locally). See `.env.example` for optional placeholders.

### Local Development & Tests

```bash
npm install
npm --prefix client install
npm --prefix client run build
npm test        # Runs 63 Vitest unit & integration tests
npm start       # Serves API + built client on http://localhost:3000
```

## Architecture

- **Client**: React 18 + Vite + Tailwind CSS (`360px` mobile-first Worker App + responsive Union Dashboard + collapsible Demo Panel)
- **Server**: Node 20 + Express + `better-sqlite3` + `zod` + `pdfkit`
- **Deterministic Ledger**: All rupee amounts, balances, and day counts are computed strictly by backend ledger code (`server/ledger.js`), never by an AI model.
- **Multilingual Rule-Based Parser** (`server/parser/`): Supports Devanagari, Bengali, Odia, and Latin scripts, native digits (`०-९`, `০-৯`, `୦-୯`), Indian number forms (`saade chhe sau` = 650, `dedh hazaar` = 1500, `dhai sau` = 250, `tinsho` = 300, `tees sau` = 3000, `six fifty` = 650), `kal` vs `kal se`, future-date refusal, and phonetic contractor key matching (`Ramesh` / `रमेश` / `রমেশ` / `ରମେଶ`).
- **Tamper-Evident Statements**: `POST /api/worker/:id/statement` generates a dated PDF via `pdfkit` with a SHA-256 fingerprint computed over canonical JSON of the same data, stored in SQLite (`statements`), and printed on the PDF with the disclaimer: *"This is a worker-kept record, not proof of eligibility."*

## Browser Support (Web Speech API)

- **Chrome / Edge (Android & Desktop)**: Full `SpeechRecognition` (`hi-IN`, `en-IN`, `bn-IN`) and `speechSynthesis` support.
- **Odia (`or-IN`)**: Marked experimental. Most browsers lack an `or-IN` `SpeechRecognition` engine or TTS voice; Gawah probes support on load and automatically falls back to **Text + Keypad** (or **Text-only** when no TTS voice is present).
- **Firefox / Safari / Headless**: When `SpeechRecognition` is unavailable, the UI displays a banner and enables the numeric/day keypad and Demo Panel typed-input box.

## What Is Simulated

1. **Telephony**: "Give a missed call", 7 PM evening calls, and Sunday summaries are simulated in-browser rather than via a live PSTN/IVR gateway (`TELEPHONY_API_KEY` is optional and not required).
2. **Offline Sync**: The Demo Panel includes an Offline toggle that queues confirmed/typed turns in `localStorage` with idempotency keys and flushes them to `/api/turn` when switched back online.
3. **Simulated Clock**: `app_clock` in SQLite allows advancing dates (`+1 Day` or `Set Date`) to test 90-day rolling workdays and Sunday summaries.

## Assumptions

- **Deductions**: Stored as positive integers in `entries` (`kind = 'deduction'`) and subtracted from the contractor balance (`earned - advances - payments - deductions`).
- **90-Day Rolling Window**: Counts distinct `work_date` values with `full` or `half` work entries in the rolling 365-day window ending on `app_clock.today`.
- **Single-Service Container**: Both the built React SPA and the Express API are served from port `3000` inside one `node:20-slim` container.
