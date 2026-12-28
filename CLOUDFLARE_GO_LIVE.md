# PrimeConnect Cloudflare go-live guide

This repository now includes a Wrangler configuration for the existing Worker and D1 database. It does not contain any API secrets.

## Before deployment

1. Open a terminal in a fresh clone of this repository and install/use Node.js 20 or later.
2. Confirm you are logged in to the correct Cloudflare account: `npx wrangler whoami`.
3. Confirm the D1 database name and ID in Cloudflare match `primeconnect-orders` and the ID in `wrangler.toml`.
4. Export a D1 backup before changing schema:
   `npx wrangler d1 export primeconnect-orders --remote --output=primeconnect-orders-backup.sql`
5. Confirm the Worker name is exactly `cool-tree-83c5`. Do not deploy if Cloudflare shows a different production Worker name or database.

## Apply database migrations

Run this from the repository root:

```bash
npx wrangler d1 migrations list primeconnect-orders --remote
npx wrangler d1 migrations apply primeconnect-orders --remote
npx wrangler d1 migrations list primeconnect-orders --remote
```

The migration directory contains 001–005. Apply them in numeric order. Do not manually recreate tables if Wrangler reports a migration failure; stop and inspect the error first.

## Secrets and deployment

The following values must be set as Worker secrets in the correct Cloudflare environment. Never put secret values in this repository, a browser page, or a message:

- `ADMIN_API_KEY`
- `QIKINK_CLIENT_ID`
- `QIKINK_CLIENT_SECRET`

If a secret is missing, set it interactively with `npx wrangler secret put SECRET_NAME` (repeat for each missing secret). Existing secrets should not be pasted into source files.

Then deploy:

```bash
npx wrangler deploy
```

The config binds D1 as `DB`. It intentionally does not set Qikink production ordering, payment gateway credentials, R2 storage, or any production fulfilment flags.

## Post-deploy smoke checks

1. Open `https://cool-tree-83c5.primeconnectservices1k.workers.dev/health`.
2. Confirm the JSON reports `database_binding: true`, `admin_key_configured: true`, and `qikink_credentials_configured: true`. This is a configuration/liveness check only; it does not prove that migrations or fulfilment work.
3. Create a test customer account and verify login, logout, profile and saved address.
4. Add a test item to cart, submit an enquiry checkout, then confirm it appears in My Orders.
5. In Admin, confirm order details, customer list, quote history and manual payment verification controls load. Use a test transaction reference only; never mark a real order paid without checking the actual bank/UPI receipt.
6. Test the public order enquiry once and verify the saved order remains Pending with a zero total until an admin quote is saved.
7. Confirm five rapid public enquiry attempts from the same IP trigger a temporary rate limit. Do not run this test against real customer traffic.

## What this deployment does not complete

- GitHub Pages storefront publishing is separate from Worker deployment.
- The 200–250 product catalogue is not populated with verified Qikink SKU records.
- The browser design picker is local preview only; artwork is not uploaded or stored.
- PhonePe gateway/webhook, automatic payment confirmation, COD fulfilment, Qikink production order creation and tracking are not enabled.
- The one T-shirt price shown on the storefront is indicative only. The server remains enquiry-only and ignores browser-supplied prices.

Do not run paid advertising that promises instant payment, automatic COD or confirmed production fulfilment until those integrations are implemented and tested.
