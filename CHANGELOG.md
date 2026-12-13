# Changelog

## 6.3 (13 Dec 2026), branch `release/v6.3`

Integrates the 6.2 single-file app (UI rework, cases, crew view, check-in, receipts, parser hardening) into the repository and makes it run on two phones against one server.

Added
- Shared book API in `server.js` (`GET/POST /api/book`): revision + tag, 409 with the current copy on a stale write, 413 over 4 MB, schema check, atomic file writes, light rate limit. The 6.2 app already contained the client for it; there was no server.
- App served in shared mode (`data-server`) with a web app manifest, icons and a service worker, so it can be installed on Android over HTTPS.
- Security headers on every response (CSP, nosniff, frame and referrer policy, permissions policy).
- Forgotten-PIN recovery, now with phone number + the account's own 6-character code, counted toward the five-try lockout. (v3 reset a PIN with the phone number alone; 6.2 had removed recovery.)
- Amount fields accept typed Hindi number words and Devanagari digits ("छह सौ", "६००", "₹1,200").
- Tests: the app's System check (162 checks) runs under `npm test` in Node; shared-book API tests; a two-phone Playwright end-to-end test (41 checks).

Fixed
- First load in shared mode no longer posts its own seed and gets a 409 (console error); it reads first and seeds only an empty server.

Kept
- The Round 2 single-worker app and its API at `/v1` and `docs/v1/`.

## 6.2 (received 13 Dec 2026)
Single-file app produced outside this repository: redesigned UI with role cards, cases (claim, proposal, payment plan, receipts), contractor crew view with check-in/out, worker portraits, manual entry form, two more demo workers, role-specific sign-in, parser hardening (promised vs paid money, duplicate and over-payment guards, "बदलो", cancel), canvas A4 PDF, help centre.

## v3 (12 Dec 2026)
Voice-signed work agreement, pay-date engine, minimum-wage check, spoken codes and numbers, voice navigation, System check (48 checks). Claude artifact only.

## v2 (10 Dec 2026)
Two-phone demo with 6-character linking codes and per-pair rates. Claude artifact only.

## 0.1.0 (30 Nov 2026), `main`
Round 2 submission: Node server, rule-based Hindi/Hinglish parser, dialogue engine, worker app, contractor confirmation page, printable record, 44 tests.
