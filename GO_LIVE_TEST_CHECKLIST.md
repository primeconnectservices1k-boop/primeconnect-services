## Audited order price quotation workflow — 28 December 2026

- Added migration `005_order_price_quotes.sql` for an append-only quote history with amount, admin note and timestamp.
- Added protected Worker endpoints: `POST /admin/orders/{id}/quote` and `GET /admin/orders/{id}/quote-history`. Quotes require a positive amount up to ₹10,00,000 and a note; Paid orders cannot be repriced. The order's customer-visible `total_price` is updated, while payment remains Pending.
- Added Admin Panel controls to save/revise a quote and inspect quote history. The customer My Orders page already displays `total_price`, so a saved quote becomes visible there after refresh.
- Commits: migration `ea26535`, Worker `236b1bf`, Admin UI `ce2d352`.
- No payment is collected by this feature. Admin must confirm product/SKU, print, GST, shipping and any COD/gateway charges before saving a quote.
- Live use requires applying migrations 001–005 in order and deploying the latest Worker. Browser/API tests remain pending.

- [ ] After applying migration 005 and deploying the Worker, save a quote on an unpaid test order; confirm the customer My Orders amount updates.
- [ ] Confirm quote history lists each revision and Paid orders reject any new quote.

## Qikink sandbox auth check resilience — 28 December 2026

- The admin-only Qikink authentication check now aborts an unresponsive sandbox token request after 10 seconds and returns the existing safe failure response. It does not create a production order or verify fulfilment.
- Commit: `88261e9`.
- Requires the latest Worker deployment and valid sandbox credentials to test.

## Signup protection and health diagnostics — 28 December 2026

- Worker signup now validates an optional email address and rate-limits all signup requests by a one-way hashed client IP using the existing `auth_rate_limits` table. Five requests within the 15-minute window trigger a temporary block. No raw IP is stored in the table.
- The health endpoint now reports whether the D1 binding, Qikink credentials and admin key are configured without revealing any secret values. It returns HTTP 503 when the required D1 binding is missing.
- Commits: `7623f37`, `0d3e165`, `baed1ff`.
- These checks require migration 004 and the latest Worker deployment. The health endpoint does not prove that migrations are applied or that payment/Qikink fulfilment works.

## Front-end visual and link review — 28 December 2026

- Homepage, POD Store, Account/Cart, Admin, About, Services and Contact have been brought into the PrimeConnect blue/white/navy visual direction in source.
- A static internal HTML link/anchor scan across these seven pages found no broken local HTML links or missing in-page anchors.
- This is a source-level link scan only. It does not verify external image URLs, CSS rendering, JavaScript behavior, GitHub Pages publication, API availability, authentication, D1 migrations, payments or Qikink fulfillment.
- Manual browser checks still required: desktop and mobile layout; category/search interactions; product-to-customisation links; login/signup; address/cart/checkout enquiry; My Orders; admin order/customer/product/payment-history screens.

# PrimeConnect Store — Go-Live Checklist

This checklist is for the customer account, cart, My Orders, and Admin Panel draft.

## Important status
- `worker-next.js` is draft code in GitHub. It is NOT live until it is deployed to the existing Cloudflare Worker.
- Migrations `001_customer_accounts_cart.sql` through `005_order_price_quotes.sql` are NOT applied until run against the existing D1 database.
- Customer checkout currently creates an enquiry only. It does not collect payment and does not create a Qikink production order.
- UPI ID display/copy is not payment verification. Do not mark an order Paid until the payment is independently checked.
- COD is not automatically submitted to Qikink.

## Before deployment
1. Open Cloudflare Dashboard → Workers & Pages → D1 → `primeconnect-orders`.
2. Take/export a database backup before changing the schema.
3. Confirm the existing D1 binding name remains `DB`.
4. Confirm existing Worker secrets remain configured: `ADMIN_API_KEY`, `QIKINK_CLIENT_ID`, and `QIKINK_CLIENT_SECRET`. Never paste secret values into GitHub or chat.

## Apply the database migration
Use the Cloudflare D1 migration workflow for the existing database. If using Wrangler in the project directory:
- Check pending migrations: `npx wrangler d1 migrations list primeconnect-orders --remote`
- Apply after reviewing the pending list: `npx wrangler d1 migrations apply primeconnect-orders --remote`

Apply all five migrations in numeric order to the same existing D1 database: `001_customer_accounts_cart.sql` creates customer, session, address, cart, order-item and customer-order-link tables; `002_admin_product_records.sql` creates the private admin product-research table; `003_payment_verification_audit.sql` creates the manual payment-verification audit table; `004_login_rate_limits.sql` creates the customer login/signup rate-limit table; `005_order_price_quotes.sql` creates the order quote history. They preserve the existing `orders` table. If using Wrangler's migration workflow, confirm all five files are in the configured migrations directory and inspect the pending list before applying.

## Deploy the Worker
1. Open Workers & Pages → Worker `cool-tree-83c5` → Edit Code.
2. Replace the Worker source with the reviewed `worker-next.js` contents from this repository.
3. Keep the existing D1 binding named `DB` and all existing secrets.
4. Deploy only after the migration has succeeded.
5. Check `https://cool-tree-83c5.primeconnectservices1k.workers.dev/health`.

## Connect and test the customer page
1. Publish `account.html` to the same GitHub Pages site.
2. Test account creation with a test mobile number and a password of at least 10 characters.
3. Log out and log in again.
4. Save an address; refresh the page and confirm it remains.
5. Add a test item to cart; refresh and confirm it remains.
6. Submit a test cart enquiry. Confirm the cart clears and an order number is returned.
7. Open My Orders and confirm only that customer's order is shown.
8. Try another customer account and confirm the first customer's order is not visible.

## Customer security and data-isolation checks
- [ ] Confirm a logged-out visitor cannot read profile, addresses, cart, order list or order-item details.
- [ ] Log out, then replay the previous session token; protected customer routes must reject it.
- [ ] Change the password while signed in; confirm the old password no longer works and old sessions are revoked.
- [ ] Try changing the password with an incorrect current password; confirm no account change occurs.
- [ ] Try a malformed mobile number, short password and invalid optional email during signup; each must be rejected.
- [ ] Confirm a customer cannot read, edit or delete another customer's saved address, cart item or order by changing an ID in the request.
- [ ] Confirm signup/login errors do not expose password hashes, salts, session tokens or internal database details.
- [ ] Confirm the customer session token is held only for the current browser session and is cleared on logout.

## Admin checks
1. Open the existing Admin Panel and authenticate with the existing admin key.
2. Confirm the test order appears and its customer, items, quantity and address are correct.
3. Change order status and delivery status; refresh and confirm they persist.
4. Confirm payment status remains Pending until the payment is independently checked.
5. Open payment history and confirm it shows no records before verification.
6. For a small real test payment only, independently confirm receipt in the bank/UPI account. Then enter the exact amount, transaction reference and verification note in Admin. Confirm the order becomes Paid and the audit history is visible. Never use a fabricated UTR or an unreceived payment.
7. Try verifying the same already-Paid test order again; it must be rejected without changing the amount or adding another receipt.
8. Save a price quote on an unpaid test order. Confirm the customer sees “Quoted total (payment pending)” after refreshing My Orders.
9. Open quote history and confirm every revision is listed. Confirm a Paid order rejects any new quote.
10. Confirm the Admin key is not stored in a public page, URL, or GitHub file.

## Payment and production order — still separate work
Before enabling real paid checkout, implement and test:
- Server-side price lookup from a verified SKU catalogue.
- A genuine payment provider integration with server-to-server payment verification/webhook. The current admin UTR entry is a manual audit step only.
- A clear COD approval and fulfilment process.
- Qikink production order creation and shipment/tracking updates.
- Admin customer/product management UI, plus rate limiting and account recovery protections. The private product screen can edit research fields and verification status, but it does not publish products or set checkout prices.

## Release decision
Do not start paid ads or advertise instant checkout until all customer, admin, payment, and delivery tests above pass. Until then, describe the site as an order-enquiry/customisation store, not a fully automated e-commerce checkout.


## Customer account and cart additions — source-only
- [ ] Test profile name/email update through `PATCH /api/account/profile`.
- [ ] Test password change with correct current password; verify the previous sessions are revoked and the current browser receives a fresh token.
- [ ] Test incorrect current password and invalid email rejection.
- [ ] Test repeated failed logins; after five failures from the same IP/mobile pair, login should be temporarily blocked for 15 minutes.
- [ ] Test signup throttling; after five signup requests from the same IP in the 15-minute window, further attempts should receive HTTP 429.
- [ ] Test the health endpoint: it should report database binding status and whether secrets are configured, without returning secret values; missing D1 binding should return HTTP 503.
- [ ] Test address edit/delete with the owning customer; verify another customer's address ID cannot be changed or deleted.
- [ ] Test default-address selection and automatic default reassignment when a default address is deleted.
- [ ] Test cart quantity update for 1–20 and rejection of zero, negative, fractional and above-20 quantities.
- [ ] Test checkout saves the selected payment preference (UPI / Cash on Delivery / To be confirmed) without collecting money. This preference is not proof of payment or COD serviceability.
- [ ] Verify all new routes after deploying the latest `worker-next.js` and publishing the latest `account.html`.

## Still not complete for full automated checkout
- Password recovery by OTP/email is not implemented; it requires a verified SMS/email delivery provider and abuse protection. Customers can change a password only while logged in and after entering the current password.
- Customer-uploaded artwork is previewed locally in the browser, but the file is not uploaded or stored by the server. A secure object-storage binding and upload limits are required.
- Product prices are still enquiry-only; ₹175 is a provisional allowance, not a verified delivery/printing quote or guaranteed profit.
- PhonePe payment gateway/webhook and automated payment confirmation are not implemented. The UPI/COD field records a preference only.
- Actual Qikink production order creation and tracking are not implemented.


Latest security addition: `migrations/004_login_rate_limits.sql` supports login throttling by hashed IP/mobile pair and signup throttling by hashed IP (five attempts trigger a 15-minute lock). Apply migration 004 before deploying this Worker revision. These controls are source-only and still require live verification.

- [ ] In My Orders, expand each order's item details; verify the endpoint only returns items for the authenticated customer's own order.


## Latest checkout hardening — source-only
- Cart summary now shows each product line, variant and quantity; prices remain explicitly pending confirmation.
- Checkout requires a selected saved address and non-empty cart; the button is locked while the request is in progress to reduce accidental duplicate submissions.
- Worker checkout now loads the selected address from D1 and verifies it belongs to the authenticated customer. It does not trust address fields supplied by the browser.
- [ ] After deployment, test checkout with the customer's own saved address.
- [ ] Attempt checkout using another customer's address ID; it must return not found and create no order.
- [ ] Double-click the checkout button during a slow request; confirm only one order is created.

## Homepage and customer navigation smoke check
- Confirm the homepage header includes `POD Store` and `My Account` links.
- Confirm the homepage POD feature links to the collection and to `My Account / My Orders`.
- Confirm About, Services and Contact pages also expose the customer account link in the main navigation.
- These navigation updates are committed to GitHub but still require GitHub Pages publication and a real mobile/desktop browser check.

## Artwork picker validation check
- Select a JPG, PNG, WEBP or PDF file no larger than 10 MB; confirm an image shows only a local preview and a PDF shows its filename.
- Select an unsupported file type and a file larger than 10 MB; confirm each selection is cleared and a visible error appears before submitting.
- Confirm the form still states that the file itself is not uploaded/stored. Client-side validation is not a substitute for a future private server upload service.
