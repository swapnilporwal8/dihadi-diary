# Deployment and rollback • 6.4-rc1

This is an undeployed test candidate. Use synthetic data on an isolated machine.

## Server

The default command is `node server.js`. It binds to 127.0.0.1 on port 3000. Use `/?en=1` for English or `/` for Hindi. `/health` reports the server mode. `/demo` serves the independent browser demo. `/dihadi-diary-v6.html` downloads a standalone HTML copy with no server data.

| Environment variable | Behaviour |
|---|---|
| PORT, HOST | Listen on a specific port and interface. Keep the host local while testing. |
| DATA_DIR | Defaults to data/. Keep outside any static public directory. Use a separate disposable directory per test. |
| DIARY_ADMINS | A JSON object mapping reviewer names to private passphrases, each at least 16 characters. Names begin with a letter and contain 2–31 letters, digits, underscores or hyphens. Use separate identities. Restart to rotate credentials. No default reviewer password exists. |
| BOOK_MAX_BYTES | Maximum serialized account file size, 4,000,000 bytes by default. Check available space and back up before raising it. |
| TRUST_PROXY | Leave off. Only use with a trusted proxy that replaces forwarding headers. |
| DEMO_SHARED | Only the value 1 enables the old unauthenticated local demo. Never expose it to other people. |

The server runs a single writer. The scoped API accepts POST requests to /api/diary using JSON. Login returns a short-lived bearer token kept in page memory. Reload requires sign-in. The server derives the actor from the session and projects only the current role's data. Administrator views contain complained shifts. Contractors see only their linked entries. PINs are stored as salted scrypt verifiers. A one-minute attempt limit and 30-minute server session expiry are present. Polls do not extend session lifetime.

## Data separation and rollback

Scoped data lives in accounts.json. Old demo book.json and db.json files remain separate and are never auto-imported. Browser-only demo data stays in that browser. Avoid mixing old and new origins in the same test. An existing offline device may have cached the old shell.

Before any rollout, stop the process, make a protected backup of the entire data directory and test restoration in isolation. A damaged scoped file must be investigated before restart. Never reseed over it. For rollback, stop new writes and preserve the new data. Restore the matching prior build and its matching backup in a separate isolated environment. Do not expose the older whole-book endpoint or overwrite new records.

## Required before production

Provision and review HTTPS, identity verification and recovery, reviewer access, rotation, rate controls, backup retention, migration and privacy handling. Exercise the final public origin with independent accounts and reconcile UI results to server records. Run interruption, offline and real microphone checks on physical phones. Test a realistic daily volume and storage growth. Obtain independent product and security sign-off. GitHub Pages alone does not host the API.
