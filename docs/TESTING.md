# How to check it works

## v6.3 (current app)

```bash
npm test                                   # 59 Node tests, no dependencies:
                                           #  - app/index.html engine + its System check (162 checks) in Node
                                           #  - shared-book API (/api/book): seed, 409 on stale write, 413, schema, headers, path traversal
                                           #  - Round 2 parser and dialogue tests
DATA_DIR=/tmp/dd-e2e PORT=3000 node server.js &
pip install playwright && python3 -m playwright install chromium
npm run e2e                                # two phones in one browser, 41 checks
```

The end-to-end test opens separate phone-sized browser profiles against one server and checks: both sync; a typed note is read back with the right amounts and saved; it reaches the contractor's inbox and the approval shows as "पक्की" on the worker's phone; a voice agreement (typed Hindi rate) is read back with the minimum-wage warning, signed and accepted on the other phone; offline then online; reload; forgotten-PIN recovery (wrong code refused, new PIN works on another phone, old one stops); markup in a name is not executed; System check passes; layouts at 360, 390 and 1280 px have no sideways scroll; no console errors.

Speech is not simulated in automated tests; the microphone fills the same text box the tests type into. For a real-voice run use the acceptance table in `docs/DEPLOY.md`.

## Round 2 app (/v1)

## 1. Automated (no microphone)

```bash
npm test          # 42 tests: Devanagari + Roman Hinglish sentences, number words, corrections, full conversations
docker compose up # must start with no .env; open http://localhost:3000
```

## 2. Your 10-minute microphone test (Chrome)

Open http://localhost:3000/?en, allow the microphone, then ⋯ → Reset demo. Tap the mic and say each line; tick when it does the right thing.

| # | Say | It should | ✓ |
|---|---|---|---|
| 1 | "आज सेक्टर 62 वाली साइट पे पप्पू ठेकेदार के साथ शटरिंग किया, सात सौ तय था, तीन सौ मिला" | Speak back "…700 तय, 300 मिले, 400 बाकी। सही है?" and show the card | |
| 2 | "सात सौ नहीं, छह सौ" | Read back with 600 तय, 300 बाकी | |
| 3 | "छह सौ नहीं, सात सौ" then "हाँ" | "सेव हो गया… भेजूँ?" | |
| 4 | "हाँ" | Show "व्हाट्सऐप पर भेजें" and "ठेकेदार का पेज (डेमो)" | |
| 5 | Open the contractor page, tap mic, say "हाँ, सही है" | "धन्यवाद, पुष्टि हो गई"; within 5 s Ramesh's tab says Pappu confirmed | |
| 6 | "पप्पू पे कितना बाकी है?" | "9 दिन का 3,600 रुपये बाकी" | |
| 7 | "लेबर कार्ड के लिए कितने दिन हुए?" | "इस साल 74 दिन…" | |
| 8 | "पैसा नहीं मिल रहा" then "हाँ" | Offer, then a "हिसाब देखें / प्रिंट" button that opens the record | |
| 9 | "कल राजू के यहाँ काम किया" | Ask "कितना तय हुआ था?" | |
| 10 | Tap mic and say nothing | "आवाज़ नहीं आई…" | |

All ten ticked: it works. If a line fails, note exactly what the app showed under "आपने कहा" (what it heard); that tells us whether it was the microphone or the understanding.

## 3. Real-user test (the organisers ask for this)

Give the laptop or phone to 2–3 people who do daily-wage or hourly work (a driver, house help, a security guard). Say only: "आज का काम और पैसा इसको बोल के बताओ।" Don't help. Record for each person:

- Did they get a saved entry without help? (yes/no)
- How many tries did it take?
- What confused them?
- One sentence they said about it (their words).

Put the results in the pitch deck as "Early user test (n = 3)". It's small, but it's real.
