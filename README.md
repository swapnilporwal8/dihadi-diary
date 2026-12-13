# Dihadi Diary · दिहाड़ी डायरी

**6.4-rc1 • QA review branch • HOLD for production**

A Hindi and Hinglish wage diary for daily-wage workers and contractors. This candidate adds an administrator desk, account-scoped server operations, payment review and persistent notifications. Use fictional data. Nothing is sent to an authority and no money is transferred.

## Choose a mode

| Mode | Entry point | Data and identity |
|---|---|---|
| Authenticated server | `node server.js` then [open locally](http://127.0.0.1:3000/?en=1) | Starts empty. Create worker and contractor accounts. Configure reviewers below. Only completed operations acknowledged by the server are saved. |
| Single-device demo | [GitHub Pages](https://swapnilporwal8.github.io/dihadi-diary/) on the deployed version, or open this branch's `docs/index.html` | One browser with fictional sample accounts and simulated administrators. No remote delivery. A branch commit does not update the deployed site. |
| Legacy shared demo | `DEMO_SHARED=1 node server.js` on loopback | For synthetic local testing only. This explicitly enables the old whole-book protocol, offline replay, sample PIN recovery and Round 2 routes. Never expose it through a tunnel or proxy. |

Use a current Node runtime with built-in Web Crypto. The server has no runtime package dependencies. For Docker, run `docker compose up --build`. The host port is published only on loopback. The server reads process environment variables. Ordinary Node startup does not load a local .env file automatically.

## Run the complaint workflow

1. Set `DIARY_ADMINS` to a JSON object mapping reviewer usernames to distinct private passphrases of at least 16 characters. Provide this only through the process environment. Use two reviewers to exercise reassignment. With no reviewers configured the app warns that review is unavailable. Never commit private settings.
2. In separate browser profiles create fictional worker and contractor accounts. Exchange the linking code. Propose an agreement and accept it on the other account. Enter a shift with ₹700 agreed and ₹200 paid.
3. The worker opens Cases, selects the shift, reviews and confirms a complaint. Open Notifications and Cases on the contractor side. An administrator signs in separately, checks the complaint desk and assigns the case.
4. The worker can request escalation. An administrator can take or transfer ownership. Only the assigned reviewer can propose a resolution. The worker can reopen it. These events leave ₹500 due.
5. The contractor offers payment. The worker can decline or accept. Record ₹200 only after receipt, then ₹300. Both parties and administrators should see zero due and closure after the second receipt. The case record downloads as a PDF.

Review decisions and payment promises are separate from receipts. Escalation puts the complaint back into the review queue. It does not automatically contact a government agency or guarantee a response deadline. Notifications are in-app. They persist until marked read. Missed promises and expired offers are derived from the current India date.

## Verification

```sh
npm test
python3 -m pip install playwright
python3 -m playwright install chromium
npm run e2e
# Or supply an existing Chromium executable
npm run e2e -- /absolute/path/to/chromium
```

The UI runner creates temporary servers and browser profiles. See [test evidence and limits](docs/TESTING.md) and [deployment notes](docs/DEPLOY.md).

## Release gates

The current Pages build cannot run the authenticated API. This branch has no deployed shared environment. Pending work includes verified account ownership and recovery, protected migration of existing records, operational backups, an external access-control review, deployment acceptance, load tests, real-device speech and accessibility checks. The historical Delhi examples are illustrative. Trade mappings and rates require independent validation before any wage-compliance use. The hash chain is a consistency check, not an independent signature or a legal certificate.
