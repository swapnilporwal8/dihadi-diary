# Deploy and final testing (v6.3)

The two-phone demo needs the Node server (shared book) behind **HTTPS**, because Chrome on a phone only opens the microphone on `https://` (or `localhost`). Pick one.

## Option A: your laptop + a quick HTTPS tunnel (fastest at the venue)

1. Start the app: `docker compose up` (or `node server.js`). Check http://localhost:3000 opens.
2. In a second terminal, open a temporary HTTPS address for it (Cloudflare quick tunnel, no account):
   ```bash
   npx cloudflared tunnel --url http://localhost:3000
   ```
   It prints an address like `https://something.trycloudflare.com`. Open that on both phones.
3. The laptop must stay awake and online. Data lives in the `dihadi-data` Docker volume (or `./data`).

Note: this command was not run during testing (the test environment does not open public tunnels). If it fails, use option B, or `ngrok http 3000` if you have ngrok.

## Option B: Render (free web service, permanent HTTPS address)

1. https://render.com → New → Web Service → connect `swapnilporwal8/dihadi-diary`, branch `release/v6.3`.
2. Runtime: **Docker** (uses the repo's Dockerfile). No build or start command needed.
3. Environment: `TRUST_PROXY=1`. Nothing else; no keys.
4. Deploy. Open the `https://….onrender.com` address on both phones.

On the free plan the disk is temporary: the shared book resets when the service restarts or sleeps (after about 15 minutes idle; the first visit then takes about a minute). Open it a few minutes before the demo. A paid plan with a disk mounted at `/app/data` keeps the book.

## Option C: static hosting (one device only)

`docs/index.html` (GitHub Pages: https://swapnilporwal8.github.io/dihadi-diary/) or Netlify drag-and-drop of `app/index.html` runs the full app with data kept in that browser. Both roles work on one phone ("दोनों का डेमो देखें"), but two phones do not sync.

## Final acceptance test (10 minutes, two Android phones with Chrome)

Before you start: Settings → Text-to-speech → Google, Hindi voice installed. Headphones with a mic help in a noisy hall.

| # | Phone | Do | Expect |
|---|---|---|---|
| 1 | both | Open the HTTPS address | Cloud icon says "सिंक चालू" |
| 2 | A | Worker sign-in → tap मोहन | Mohan's diary |
| 3 | B | Contractor sign-in → tap राजू | Raju's crew |
| 4 | A | करार → ठेकेदार जोड़ें → mic, say "9822233344" → rate: mic, say "छह सौ" → pay: weekly → site → करार सुनें | Agreement read aloud; minimum-wage warning (600 < 710) |
| 5 | A | Say "हाँ, मैं सहमत हूँ" | "भेजा गया" |
| 6 | B | करार → Mohan → say "हाँ, मंज़ूर है" | Agreement active on both phones within 5 s |
| 7 | A | डायरी → mic → "आज लोडिंग किया 300 मिले" | Asks which contractor (two linked) or fills the rate; reads back |
| 8 | A | Say "हाँ" | Entry saved, "जवाब बाकी" |
| 9 | B | इनबॉक्स → "सही है" | Green "पक्की" on phone A within 5 s |
| 10 | A | Airplane mode on, add an entry, airplane mode off | "ऑफ़लाइन", then back to "सिंक चालू"; entry reaches phone B |
| 11 | A | Menu → System check | 162 / 162 logic checks |
| 12 | either | Sign out → PIN भूल गए? → 9876543210, code RMSH27, new PIN | Signs in; old PIN stops working |

To start the demo data fresh: menu → reset demo (or stop the server and delete `data/book.json`).
