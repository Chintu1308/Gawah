# Gawah (गवाह — "Witness")

> **India Runs on Voice Hackathon Submission** · **Tracks**: Civic Services / Everyday Access  
> **Live Demo (Worker App)**: https://tile-hill-concentration-soldiers.trycloudflare.com  
> **Live Demo (Union Dashboard)**: https://tile-hill-concentration-soldiers.trycloudflare.com/union  
> **GitHub Repository**: https://github.com/Chintu1308/Gawah

A mobile-first, voice-first record of days worked, wages, and advances for migrant construction workers in India, with a consent-gated Union Representative Dashboard and tamper-evident PDF statements.

---

## Key Features

- **Language-First Onboarding (11 Indian Languages)**: Opens on a neutral language picker with sequential multi-language audio playback (**English, Hindi, Bengali, Odia, Telugu, Tamil, Malayalam, Kannada, Marathi, Gujarati, Punjabi**). Every UI label, button, tab, and voice prompt adapts to the selected language.
- **Native Voice Input & Output**:
  - **Voice Output (TTS)**: Server-side `/api/tts` proxy (with Odia phonetic Devanagari mapping) speaks every prompt in native Indian voices across all 11 languages, with `Repeat` and `Slower (0.7x)` controls and offline `speechSynthesis` fallback.
  - **Voice Input (STT)**: Tap-to-talk or hold-to-talk thumbprint microphone using **Groq `whisper-large-v3`** / **OpenAI `whisper-1`** (`POST /api/transcribe`) when API keys are set, automatically falling back to the browser's **Web Speech API** + **Numeric/Day Keypad** when running keylessly.
- **Deterministic Backend Ledger (Zero AI Hallucinations)**: All rupee amounts, advances, balances, and rolling 90-day counts are computed strictly by backend SQLite ledger code (`server/ledger.js`).
- **Safety Rails & Error Recovery**:
  - Nothing is saved until confirmed (`Yes` / key `1`).
  - Confidence gating (`< 0.45` retry → keypad after 2 failures; `< 0.6` spoken yes rejected).
  - High-advance double confirmation (`> 3x` daily wage).
  - Ambiguity resolution (`"Teen sau liya"` → advance vs. payment; conflicting number alternatives).
  - Versioned corrections (`v1`, `v2` with `supersedes_id` and raw transcripts preserved).
  - Idempotency keys + dropped-call draft recovery + offline `localStorage` queue.
- **Tamper-Evident Statements & 90-Day Union Review**:
  - `POST /api/worker/:id/statement` generates a dated PDF via `pdfkit` with a **SHA-256 fingerprint** over canonical JSON and the disclaimer: *"This is a worker-kept record, not proof of eligibility."*
  - At 90 distinct workdays in a rolling 365 days, Gawah prompts to send a review request to the consent-gated `/union` dashboard.

---

## Quick Start (Zero Keys, Zero `.env` Required)

```bash
git clone https://github.com/Chintu1308/Gawah.git
cd Gawah
docker compose up --build
```

Open **http://localhost:3000** (Worker App) or **http://localhost:3000/union** (Union Dashboard).

The application starts and works with **no secret keys** and **no `.env` file**. All environment variables have safe code defaults (`PORT=3000`, `DB_PATH=/data/gawah.db` in Docker or `./data/gawah.db` locally). To enable server-side Whisper transcription, copy `.env.example` to `.env` and add `GROQ_API_KEY` or `OPENAI_API_KEY`.

### Local Development & Tests

```bash
npm install
npm --prefix client install
npm --prefix client run build
npm test        # Runs 63 Vitest unit & integration tests
npm start       # Serves API + built client on http://localhost:3000
```

---

## Architecture

- **Client**: React 18 + Vite + Tailwind CSS (`360px` mobile-first Worker App + responsive Union Dashboard + collapsible Demo Panel)
- **Server**: Node 20 + Express + `better-sqlite3` + `zod` + `pdfkit`
- **Multilingual Rule-Based Parser** (`server/parser/`): Supports 11 Indic/Latin scripts, native digits (`०-९`, `০-৯`, `୦-୯`, `౦-౯`, `௦-௯`, `൦-൯`, `೦-೯`, `૦-૯`, `੦-੯`), Indian number forms (`saade chhe sau` = 650, `dedh hazaar` = 1500, `dhai sau` = 250, `tinsho` = 300, `tees sau` = 3000, `six fifty` = 650), `kal` vs `kal se`, future-date refusal, and phonetic contractor key matching (`Ramesh` / `रमेश` / `রমেশ` / `ରମେଶ`).

## What Is Simulated

1. **Telephony**: "Give a missed call", 7 PM evening calls, and Sunday summaries are simulated in-browser rather than via a live PSTN/IVR gateway (`TELEPHONY_API_KEY` is optional).
2. **Offline Sync**: The Demo Panel includes an Offline toggle that queues turns in `localStorage` with idempotency keys and flushes them to `/api/turn` when back online.
3. **Simulated Clock**: `app_clock` in SQLite allows advancing dates (`+1 Day` or `Set Date`) to test 90-day rolling workdays and Sunday summaries.

## Assumptions

- **Deductions**: Stored as positive integers in `entries` (`kind = 'deduction'`) and subtracted from the contractor balance (`earned - advances - payments - deductions`).
- **90-Day Rolling Window**: Counts distinct `work_date` values with `full` or `half` work entries in the rolling 365-day window ending on `app_clock.today`.
- **Single-Service Container**: Both the built React SPA and the Express API are served from port `3000` inside one `node:20-slim` container.
