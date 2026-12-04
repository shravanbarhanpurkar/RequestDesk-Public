# RequestDesk QA
All example contact details are synthetic. This app takes pasted text; the .txt files are fixtures, not attachments uploaded to the app.

From project root on Windows:
  npm.cmd test
  node.exe qa\browser-smoke.mjs "C:\Program Files\Google\Chrome\Application\chrome.exe"

The API suite and Chrome smoke test use isolated temporary data. Reproduce manually:
1. Paste dummy-vpn-request.txt; expect Rhea, IT, High, 2026-12-05.
2. Paste it again; expect Duplicate blocked and no new task.
3. Paste both distinct-requester files; expect two tasks.
4. Paste dummy-finance-request.txt; expect Needs details. Supply requester and due date, then close it.
5. Verify search, status filters, audit trail and CSV download.