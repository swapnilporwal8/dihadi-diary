# QA acceptance record • 13 December 2026

**Release decision — HOLD.** This branch is a test candidate. The deployed GitHub Pages site is a browser-only demo. It cannot deliver a complaint to another device. No production server or production database was supplied.

## How to reproduce

Run the commands from the repository root. The browser runner requires Python, Playwright and Chromium. It creates temporary application data and browser contexts. Run outside the live service.

```sh
npm test
python3 -m pip install playwright
python3 -m playwright install chromium
npm run e2e
node test/e2e/benchmark.cjs
```

To use an installed Chromium executable run `npm run e2e -- /absolute/path/to/chromium`. The benchmark accepts a different HTML path as its first argument. For the baseline use `git show 249a9c4:app/index.html > /tmp/diary-baseline.html` and pass that path to the benchmark.

## Evidence

| Suite | Before | 6.4-rc1 | What passed in the candidate |
|---|---|---|---|
| Node runner | 59/59 | 73/73 | Parser, diary, internal checks, server commands, isolation, rejection paths, file persistence and benchmark |
| Static UI | 43/51 | 51/51 | Complaint, payment plan, receipt, documents, history, help, layouts |
| Control paths | Not run as a suite | 43/43 | Synthetic speech callbacks, crew, filters, linking, dispute, support, local contact and export |
| Four independent sessions | No admin role | 30/30 | Worker, linked contractor, two reviewers, partial and final payment |
| Two-phone legacy demo | 40/41 | 41/41 | Agreement, approval, offline replay, PIN recovery and layout |
| Concurrent receipts | Not run as a suite | 7/7 | Two offline edits, explicit choice, export and confirmation on a third browser |

The 172 browser checks include repeated assertions across modes. All 117 named cases in the UI action dispatcher were exercised, plus the PDF save callback. A click count does not establish that all data combinations, external integrations or physical devices work. The built-in 162 checks are nested in the Node and UI runs and are not added again.

## Complaint acceptance test

Create independent worker and contractor accounts, link and accept an agreement. Start and end a shift, record ₹700 earned and ₹200 paid, and approve it from the contractor account. Confirm the resulting ₹500 claim. Both reviewers must see it. Assign it to the first reviewer, escalate from the worker side, and reassign to the second reviewer. Propose a resolution. The worker must be able to reopen. Assign again and send a second recommendation. The contractor can now propose ₹500. Acceptance leaves ₹500 due. Only receipts of ₹200 and ₹300 reduce that to ₹300 and then ₹0. All four views must show the settlement. Download the PDF, acknowledge a notification, log out and sign in again. Verify read state and history.

Automated controls also reject a duplicate or stale receipt, an unrelated contractor's offer, an administrator's attempt to collect payment and a recommendation from an unassigned reviewer. The worker's sign-in code is not a recovery method on the server.

## Independent cross-check

ChatGPT and Claude reviewed public baseline 249a9c4 separately. Both reproduced 59/59 Node checks and 40/41 browser checks. Claude independently reproduced the parallel initial writes, inconsistent menu version, missing offline download, malformed negative and comma amounts, and expired-offer behaviour. The decimal 1.5 was rejected on the baseline. ChatGPT checked Claude's reminder, notification, voice, layout and assignment findings against the source and new regression cases. Claude did not certify this candidate.

## Outstanding work

- **Critical** — Pages has no shared server. Stage the authenticated server with approved storage and confirm the final origin from separate physical devices.
- **High** — The phone number is self-asserted. There is no verified ownership, secure account recovery, or approved migration of demo records. Do not use real wage records.
- **High** — Confirm operator access, backups and restore under failure, independent security review, and user acceptance of spoken Hindi in noisy conditions.
- **Medium** — Run Safari, Firefox, Android installation, screen reader, physical printing and external sharing checks. The current suite exercises synthetic transcripts and browser downloads only. Keep historical wage examples clearly identified and review their classification before relying on them.

No help line was called, no WhatsApp dispatch was made, and no external complaint or payment was submitted. The tests do not establish regulatory compliance or real payment.
