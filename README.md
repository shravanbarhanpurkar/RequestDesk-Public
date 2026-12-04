# RequestDesk · team intake workbench

RequestDesk turns copied internal emails or chat messages into local tasks: it routes requests to IT, People, Finance or Operations, spots exact normalized duplicates, flags missing information, and records decisions. It is an industry-oriented, single-user prototype, not a production deployment or an LLM integration.

## Run in Antigravity
Use the built-in terminal with Node.js 22 or newer. No install, dependency download, or API keys are required.

- `npm.cmd test` runs the unit and HTTP integration tests on Windows.
- `npm.cmd start` starts the app at **http://127.0.0.1:8787/**.
- Stop the server with Ctrl+C. To use a different port in PowerShell, run `$env:PORT='8788'; npm.cmd start`.

## 90-second demo
1. Click **Load sample → Triage request**. The VPN example routes to IT with a due date, high priority, and evidence.
2. Paste the same text again. Only one task exists; the audit trail records the blocked duplicate.
3. Use the reimbursement sample. It moves to **Needs details** and generates a draft. Add requester and deadline in the review form to move it forward.
4. Mark a complete request **Done**, then export CSV. Show the audit trail and the stored record.

## Architecture and design limits
- Static browser UI → Node HTTP API → versioned JSON store with atomic replacement (one running writer).
- A deterministic and testable rules engine explains its routing. Classification is English keyword-based; date extraction supports ISO dates, today and tomorrow (UTC). Uncertain requests enter Intake; no details are invented.
- Body limits, same-origin checks, loopback binding, text-only rendering, and CSV formula escaping. Source text remains local and is never automatically sent. The app is not authenticated and must not be exposed publicly.
- Request data is stored under `data/store.json` (ignored by Git). Tests use isolated temporary data.
- Real deployment would need SSO/RBAC, shared transactional storage, policy for retention, and further integration tests.
