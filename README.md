# Dihadi Diary · दिहाड़ी डायरी

A Hindi voice-first wage diary and voice-signed work agreement for daily-wage construction workers and their contractors. Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon.

The worker can speak but often cannot read. He signs the work agreement by saying "हाँ, मैं सहमत हूँ", speaks each day's work and pay in Hindi or Hinglish, hears it read back, and the contractor confirms it on his own phone. Unpaid wages past the agreed pay date are flagged on both phones, with a reminder, a complaint letter and helplines.

**Current version: 6.3** (see [CHANGELOG.md](CHANGELOG.md)). Branch `release/v6.3`.

## Run it (one command, no keys)

```bash
docker compose up        # or: node server.js   (Node 18+, no npm dependencies)
```

Open **http://localhost:3000** in Chrome. Every phone or tab that opens this server shares one book, so the worker's phone and the contractor's phone see each other's changes within about 3 seconds.

- No API keys, no `.env` needed. `.env.example` lists the optional settings.
- Chrome allows the microphone only on `https://` or `localhost`. For phones, put the server behind HTTPS: see [docs/DEPLOY.md](docs/DEPLOY.md).
- Typing and buttons work everywhere voice does.

## Demo accounts (fictional)

| Name | Role | Phone | PIN | Code |
|---|---|---|---|---|
| रमेश Ramesh | worker | 9876543210 | 1234 | RMSH27 |
| मोहन Mohan | worker | 9123456780 | 1234 | MHN38K |
| आशा Asha | worker | 9765432108 | 1234 | ASHA52 |
| सलीम Salim | worker | 9765432109 | 1234 | SALM86 |
| पप्पू Pappu | contractor | 9811122233 | 1111 | PAPU42 |
| राजू Raju | contractor | 9822233344 | 2222 | RAJU17 |

Tap a name on the sign-in page to open a demo account, or "दोनों का डेमो देखें" to see both roles side by side.

## What it does

- **Voice-signed work agreement (काम का करार):** rate, work, site, hours, daily or weekly pay, start date. Read aloud in Hindi; the worker signs by voice, the contractor accepts by voice or tap. Terms are sealed with a SHA-256 hash, so a silent change is caught. Printable / PDF copy.
- **Daily entry by voice:** "आज पप्पू के साथ लोडिंग किया 300 मिले". The app fills the contractor and agreed rate from the agreement, asks for anything missing, reads it back, takes corrections ("700 नहीं 650"), and saves on "हाँ".
- **Contractor confirms** on his phone (voice or tap): green "पक्की" or red "विवाद" stamp.
- **Pay-date engine:** daily wages due the same evening, weekly by Saturday. Overdue amounts and days late on both phones.
- **Minimum-wage check** against Delhi's notified rates (April 2025 reference, labelled).
- **Cases:** reminder, complaint with payment proposals and plans, receipts, helplines (India Labourline, SAMADHAN).
- **Crew view** for contractors: who is on site today, check-in / check-out, balances per worker.
- **Spoken codes and numbers:** "पी ए पी यू 42" becomes PAPU42; or say the phone number.
- **Sign-in:** phone + 4-digit PIN (by voice too), five-try lockout, forgotten-PIN recovery with phone + account code.
- **System check** (top bar or menu): runs 162 logic checks on the real code, live.
- Works offline for the worker; changes sync when the phone is back online. Installable on Android (Add to Home screen) when served over HTTPS.

## How it is built

```
app/index.html     the whole app in one file: UI, rule-based Hindi/Hinglish parser, dialogue engine,
                   SHA-256 hash-chained ledger, store (accounts, agreements, links, cases), self-test
server.js          Node http server (built-ins only): serves the app in shared mode and the shared book
                   GET/POST /api/book (revision + tag, 409 on a stale write, phones merge or ask)
app/sw.js          service worker (app shell offline), app/manifest.webmanifest (installable)
public/, src/      the Round 2 single-worker app, still served at /v1
docs/index.html    the same app for GitHub Pages (no server: one device, data in the browser)
```

No LLM and no API key: understanding is a rule-based parser (number words like "साढ़े छह सौ" = 650, corrections, misheard amounts, hours not read as rupees). Voice uses Chrome's Web Speech API (hi-IN).

## Tests

```bash
npm test                 # 59 Node tests: the app's System check (162 checks) run in Node,
                         # parser/dialogue tests, shared-book API and route tests
npm run e2e              # two-phone browser test (needs python3 + playwright + Chrome; see docs/TESTING.md)
```

## Limits (honest)

- **Demo-grade security in shared mode.** Every phone receives the whole book, including salted PIN hashes, and the lockout is enforced on the phone. Use fictional data only. A live service needs server-side accounts, per-user access rules and SMS OTP.
- Minimum-wage rates are Delhi only, April 2025 reference.
- Speech recognition depends on Chrome (needs internet); quality drops in heavy noise. Read-back and typing are the fallbacks.
- Not a legal certificate or eSign: a record both sides confirmed, with a tamper-evident seal.
