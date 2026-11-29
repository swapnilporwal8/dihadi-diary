# Dihadi Diary · दिहाड़ी डायरी

A voice-first wage diary for India's daily-wage workers. The worker says, in Hindi or Hinglish, where he worked, for which contractor, what was agreed and what he was paid. Dihadi reads it back by voice, takes corrections by voice, and keeps a ledger that can become a dated record for a wage dispute. The contractor can confirm an entry by saying "haan", which turns it into a verified entry.

Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon (theme: Livelihoods / civic services).

## Why voice

Wage deals at labour chowks are spoken, never written. Many workers send voice notes but rarely type, least of all in Devanagari. When a contractor doesn't pay, the worker has no dates, sites or amounts to show. Dihadi records the deal the way it was made: by speaking.

## Run it (one command, no keys)

```bash
docker compose up
```

Then open **http://localhost:3000 in Google Chrome** and allow the microphone.

- No API keys or `.env` file are needed. `.env.example` lists the only two settings (`PORT`, `DATA_DIR`).
- Voice input and spoken replies use the browser's Web Speech API, so use **Chrome** (desktop or Android). Chrome's speech recognition needs an internet connection.
- No microphone? Type the same sentence in the box at the bottom, or tap one of the example lines above it.
- Without Docker: `node server.js` (Node 18+). There are no npm dependencies.

## The core flow (try these lines)

| Say | Dihadi replies |
|---|---|
| "आज सेक्टर 62 वाली साइट पे पप्पू ठेकेदार के साथ शटरिंग किया, 700 तय था, 300 मिला" | "लिख लिया: …, 700 तय, 300 मिले, 400 बाकी। सही है?" |
| "सात सौ नहीं, छह सौ" | Reads the entry back with 600 |
| "हाँ" | Saves it and offers to send it to the contractor |
| "हाँ" | Gives a WhatsApp link; the contractor opens it, hears the entry and says "हाँ, सही है" → Verified |
| "पप्पू पे कितना बाकी है?" | "पप्पू ठेकेदार पर 9 दिन का 3,600 रुपये बाकी है, … से" |
| "लेबर कार्ड के लिए कितने दिन हुए?" | Work days in the last year, toward the 90 needed for a construction-worker (BOCW) card |
| "पैसा नहीं मिल रहा" → "हाँ" | Builds a printable record (Hindi + English) for India Labourline or the labour office |

It also handles a missing detail ("कितना तय हुआ था?"), a likely mishearing ("70 या 700?"), empty or unclear audio ("आवाज़ साफ़ नहीं आई…"), dates said as "कल" or "परसों", advances, and "पिछली एंट्री हटाओ" (delete, after a spoken "हाँ").

The demo starts with sample data for a worker named Ramesh (8 days with contractor Pappu, ₹700 agreed and ₹300 paid per day). Reset it from the ⋯ menu.

## How it works

```
Chrome mic ──► Web Speech API (hi-IN) ──► text (Devanagari or Roman Hinglish)
            └► MediaRecorder ──► original voice clip, stored with the entry
text ──► Node server ──► rule-based parser (src/parser.js)
                         · Devanagari → Latin transliteration + consonant-skeleton matching
                         · Hindi number words ("सात सौ पचास" = 750), corrections ("X नहीं Y")
                     ──► dialogue state machine (src/dialog.js): ask missing field, read back, confirm
                     ──► JSON store (data/db.json) + voice clips (data/audio)
reply (Hindi + English subtitle) ──► browser speechSynthesis (hi-IN) speaks it
```

- `server.js`: HTTP server using only Node's built-in modules.
- `src/parser.js`: understanding of wage notes, questions, yes/no and corrections.
- `src/dialog.js`: conversation logic, balances, labour-card day count, contractor confirmation.
- `public/`: worker app (`index.html`, `app.js`), contractor confirmation page (`contractor.html`).
- `test/`: 42 automated tests (`npm test`).

## Docs

- `docs/DEMO_VIDEO_SCRIPT.md`: the 3-minute demo script.
- `docs/TESTING.md`: microphone checklist and real-user test.
- `docs/screenshots/`: screens from a real browser run.

## Tests

```bash
npm test
```

42 tests cover Devanagari and Roman Hinglish sentences, Hindi number words, corrections, intents, and full conversations (log → correct → save → contractor confirms → balance → dispute record).

## Limits of this prototype (honest)

- Understanding is rule-based and tuned for Hindi / Hinglish wage notes. Other languages (Bhojpuri, Bengali, Odia) need a stronger Indic speech-to-text model such as Sarvam or Bhashini, which is the next step.
- Speech recognition depends on Chrome's Web Speech API (Google servers). It is not available offline, and quality drops in heavy noise.
- One demo worker, no login. A real product needs per-worker accounts (WhatsApp number), encryption and consent records.
- A self-recorded entry supports mediation; it is not legal proof.

## License

MIT

## Live demo

**https://swapnilporwal8.github.io/dihadi-diary/** (open in Chrome, allow the microphone, tap the orange mic). It is the same parser and dialogue code as the Docker app, built into one page by `node web/build.js`, with the diary kept in your browser.

## Browser-only demo (no install)

`web/index.html` is the same app in a single file: the parser and dialogue engine run in the browser and the diary is kept in the browser's local storage. Open it in Chrome to try it without Docker or Node. Voice input needs Chrome, a working internet connection and microphone permission; typing works everywhere.

Rebuild it after changing the app with `node web/build.js`.
