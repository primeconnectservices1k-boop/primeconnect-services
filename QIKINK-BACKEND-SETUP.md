# PrimeConnect Qikink API bridge (Sandbox starter)

> **Important project status (26 Dec 2026):** This file and `qikink-worker.js` are an older Sandbox starter example, not the source of the currently deployed Worker. The active Worker is `cool-tree-83c5` at `https://cool-tree-83c5.primeconnectservices1k.workers.dev/` and has a separate deployed version with the order API and D1 database binding. **Do not copy this starter over the active Worker or redeploy it**, because doing so would replace the active order endpoints. The active Worker source must be maintained from its Cloudflare dashboard unless it is separately exported and synchronized to this repository.

This repository is a GitHub Pages static site. Qikink credentials must **not** be placed in HTML, JavaScript served by GitHub Pages, or committed to GitHub.

## Hosting choice
Use a Cloudflare Worker on the Free plan for the backend. Cloudflare currently lists 100,000 requests/day on Workers Free; limits can change.

## Deploy
1. Sign in to Cloudflare and open **Workers & Pages**.
2. Create a Worker named `primeconnect-qikink`.
3. Open its editor and replace the starter code with the complete contents of `qikink-worker.js` from this repository.
4. Deploy it.
5. In the Worker, open **Settings → Variables and Secrets** and add these as **Secrets** (not plain text variables):
   - `QIKINK_CLIENT_ID` = your Qikink Sandbox Client ID
   - `QIKINK_CLIENT_SECRET` = your Qikink Sandbox Client Secret
   - `ADMIN_API_KEY` = create a long, random private key of your own
6. Add this plain-text variable:
   - `QIKINK_API_BASE` = `https://sandbox.qikink.com`
7. Save and redeploy.

## Test
- Open `https://YOUR-WORKER-NAME.YOUR-SUBDOMAIN.workers.dev/health`. It should say status ready.
- Use Postman to send a **POST** request to `https://YOUR-WORKER-NAME.YOUR-SUBDOMAIN.workers.dev/admin/test-auth`.
- Add header `X-Admin-Key: YOUR_ADMIN_API_KEY`.
- No request body is required.
- A successful response says `"ok": true`. It never returns the Qikink access token.

## Important
- This is a secure Sandbox authentication starter, not yet a live order integration.
- Do not use Live credentials or submit real orders until Qikink confirms the required Sandbox tests and approves Live API access.
- Confirm the Sandbox API host in the Qikink documentation/dashboard before testing. The code defaults to `https://sandbox.qikink.com`.
- Order creation, product mapping, payment collection, customer data validation, and duplicate-order protection must be implemented only after the exact Qikink endpoint schemas and required fields have been confirmed.
