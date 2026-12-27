# PrimeConnect Store Build Status

Updated: 27 December 2026

This file distinguishes saved source code from features that have been deployed and tested.

## Seven requested workstreams

| # | Workstream | Current status |
|---|---|---|
| 1 | Qikink product catalogue | One verified product is currently in `qikink-catalog.json`: Male V Neck T-Shirt, 36 size/colour SKU variants. Other catalogue cards are enquiry-only until exact SKU, price and fulfilment data are verified. |
| 2 | Customer signup/login/profile | Draft Worker API in `worker-next.js` provides signup, login, session, profile lookup and saved-address routes. Account interface is in `account.html`. Not deployed or end-to-end tested. |
| 3 | Multi-product cart/checkout | Draft authenticated cart routes and enquiry-only checkout are in `worker-next.js`; cart table is included in the D1 migration. Account interface has cart and checkout enquiry controls. Not deployed or tested. |
| 4 | Personalisation/design preview | Existing POD page has text/design preview and a local image preview. This is not a Qikink production mockup and uploaded image bytes are not stored in the backend. |
| 5 | Payment | UPI information and payment choices are displayed by the store. No payment gateway verification or automated reconciliation is implemented. Cart checkout is enquiry-only and does not collect payment. |
| 6 | My Orders/Admin | Existing Admin Panel remains in `admin.html`. Draft customer-owned My Orders endpoint and account view are included in the new Worker/account files. Needs deployment and testing. |
| 7 | Qikink order creation/tracking | Sandbox token authentication test exists. Actual Qikink order submission, webhook/status sync and production tracking are not implemented. |

## Important files

- `worker-current.js`: snapshot of the current deployed Worker source supplied by the store owner. Keep as a reference.
- `worker-next.js`: draft next Worker version. Do not deploy until the D1 migration has been applied and the code has been reviewed/tested.
- `migrations/001_customer_accounts_cart.sql`: creates customer, session, address, cart, order-item and customer-order-link tables. Back up D1 before applying.
- `account.html`: customer login/signup, cart, saved address and My Orders interface.
- `pod.html`: store page with a My Account navigation link.
- `qikink-catalog.json`: current verified catalogue data.

## Safe rollout order

1. Export/backup the existing D1 database.
2. Apply `migrations/001_customer_accounts_cart.sql` to the existing D1 database bound as `DB`.
3. Review `worker-next.js`, then deploy it to the existing Worker while retaining the same D1 binding and existing secret/variable names.
4. Verify `/health`, signup, login, add/remove cart item, address save, cart checkout enquiry, My Orders and existing Admin Panel.
5. Only after those tests, add verified catalogue pricing on the server, payment verification, and Qikink order submission/tracking.

## Safety notes

- Never place Qikink credentials or `ADMIN_API_KEY` in website files.
- The new cart checkout saves an enquiry at zero price; it does not claim that payment or a Qikink order has occurred.
- Browser-submitted prices are ignored by the draft Worker until server-side pricing is connected.
- Before public launch, add abuse controls such as signup/login rate limiting and a mobile OTP verification flow.
- A successful GitHub commit does not prove that GitHub Pages or Cloudflare has deployed the latest code.
