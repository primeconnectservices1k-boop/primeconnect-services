## Public enquiry hardening and deployment setup — 28 December 2026

- Hardened the unauthenticated `POST /api/orders` enquiry route: IP-based limit of five requests per 15 minutes using migration 004's rate-limit table, 20 KB request-body cap, required name/product checks, 10-digit mobile validation, optional six-digit PIN validation, bounded stored text fields and a server-enforced zero order price. Client-supplied prices remain ignored. Commit: `fdb0f95`.
- Extended the source validator with regression checks for the public enquiry rate limit, request-size cap, zero-price policy and mobile validation. Commit: `544747a`.
- GitHub Actions run #12 passed for commit `544747a3883087aa8f77a0b3eedebc415175f66e`, including Worker syntax, seven pages' inline scripts, all five migration files and the new order-endpoint safety invariants.
- Added `wrangler.toml` binding the existing Worker name and D1 database ID, with migrations directory configured. Added `CLOUDFLARE_GO_LIVE.md` with backup, migration, secret, deploy and smoke-test steps. Commits: `80ac93c`, `cc769a4`.
- No Cloudflare deployment or live D1/API test was performed. The deployment guide requires the owner to verify the Cloudflare account, database ID and Worker name before running commands. It does not enable payments, R2 artwork storage or Qikink production fulfilment.

## Automated source validation — successful run — 28 December 2026

- Fixed the over-escaped Admin product route matcher in `worker-next.js`; commit: `898b398`.
- GitHub Actions run #7 completed successfully for commit `898b398262a61af77587b3c7c0138504cc3d13f0`. It syntax-checked the Worker as an ES module, all inline JavaScript blocks in the seven storefront/account/admin pages, and confirmed migrations 001–005 are present.
- This confirms source syntax and migration-file presence only. It does not apply D1 migrations, deploy the Worker or Pages site, test live APIs, verify the catalogue, collect payments or fulfil orders.

## Automated source validation workflow — 28 December 2026

- Added `.github/workflows/validate.yml` to run on pushes and pull requests to `main`.
- Added `scripts/validate-source.mjs` to syntax-check `worker-next.js` and inline JavaScript in the seven customer/admin pages, and confirm migrations 001–005 are present.
- The first workflow run caught a regular-expression syntax issue in the validator itself. The validator was corrected in commit `f6e7a36`; a successful run for the corrected revision has not yet been confirmed.
- This is source-level CI only; it does not deploy Cloudflare, run D1 migrations, or test live payments/fulfilment.

## Go-live checklist cleanup — 28 December 2026

- Corrected the Admin checks into a clean numbered sequence, including manual payment verification, duplicate-verification rejection, customer-visible quote confirmation and Paid-order repricing rejection.
- Added explicit customer security/privacy checks for logout token invalidation, password-change session revocation, cross-customer data isolation and sensitive error leakage.
- Updated checklist commits: `928ac35` and `c9434fc`.
- Documentation only. No Cloudflare deployment, D1 migration or live browser/API test was performed.

- Customer My Orders now labels an unpaid saved quote as “Quoted total (payment pending)” and a verified payment as “Paid total”, avoiding confusion between a quote and money received. Commit: `b39281e`.

## Audited order price quotation workflow — 28 December 2026

- Added migration `005_order_price_quotes.sql` for an append-only quote history with amount, admin note and timestamp.
- Added protected Worker endpoints: `POST /admin/orders/{id}/quote` and `GET /admin/orders/{id}/quote-history`. Quotes require a positive amount up to ₹10,00,000 and a note; Paid orders cannot be repriced. The order's customer-visible `total_price` is updated, while payment remains Pending.
- Added Admin Panel controls to save/revise a quote and inspect quote history. The customer My Orders page already displays `total_price`, so a saved quote becomes visible there after refresh.
- Commits: migration `ea26535`, Worker `236b1bf`, Admin UI `ce2d352`.
- No payment is collected by this feature. Admin must confirm product/SKU, print, GST, shipping and any COD/gateway charges before saving a quote.
- Live use requires applying migrations 001–005 in order and deploying the latest Worker. Browser/API tests remain pending.

## Qikink sandbox auth check resilience — 28 December 2026

- The admin-only Qikink authentication check now aborts an unresponsive sandbox token request after 10 seconds and returns the existing safe failure response. It does not create a production order or verify fulfilment.
- Commit: `88261e9`.
- Requires the latest Worker deployment and valid sandbox credentials to test.

## Worker abuse protection and diagnostics — 28 December 2026

- Added per-IP signup throttling using the existing hashed identifier rate-limit table; all signup attempts count toward the 5-per-15-minute threshold. Optional email is validated before account creation. Commits: `7623f37`, `0d3e165`.
- Improved `/` and `/health` diagnostics: response reports D1 binding, Qikink credential presence and admin-key presence as booleans only; returns 503 when D1 binding is missing. No secret values are exposed. Commit: `baed1ff`.
- Still source-only: migration 004 must be applied and latest Worker deployed before these protections/diagnostics are live. Health does not prove migrations, payments or fulfilment.

## Full-site PrimeConnect visual alignment — 28 December 2026

- Restyled the private Admin Panel with the same blue/navy/white brand system, logo, responsive header, panels, inputs, order cards and buttons. Admin API-key handling and dashboard functions were left intact. Commit: `8aa5f0d`.
- Restyled About, Services and Contact pages with the same logo treatment, navigation, typography, blue calls to action, cards and mobile layout. Existing page content and contact links were preserved. Commits: `2a233b1`, `b85b1a4`, `52f6279`.
- The storefront homepage, POD collection page, customer account/cart and admin now share one visual direction in source.
- These are GitHub source commits only. No live deployment, cross-page browser QA, checkout test or real-device screenshot review has been completed in this pass.

## Customer account and cart visual pass — 28 December 2026

- Restyled `account.html` to use the same PrimeConnect blue/white/navy identity as the approved homepage: branded offer strip, P wordmark, store-return link, white panels, blue primary actions, matching fields, status messages and mobile layout.
- Existing login/signup, profile, password, cart, saved-address, checkout-enquiry and My Orders form IDs and JavaScript flows were preserved; this pass changes presentation and the header only.
- Commit: `1caf868`. Source-only; account UI has not yet been browser-tested against the deployed Worker or mobile devices.

## Storefront visual consistency pass — 27 December 2026

- Aligned the existing POD collection page with the new homepage's blue/white/navy PrimeConnect identity: announcement bar, navigation, hero, category shortcuts, product cards, order buttons and payment-information panels.
- Preserved the existing enquiry-first safeguards and verified-product limitations.
- Commit: `a2da545`. Source-only; visual rendering and mobile browser QA remain pending.

## Reference-matched storefront homepage — 27 December 2026

- Rebuilt `index.html` as the customer-facing custom-print storefront based on the owner's supplied reference: navy announcement strip, PrimeConnect wordmark, product search, customer account/cart links, category navigation, blue custom-print hero, eight category tiles, six popular product cards, service-benefit strip and branded footer.
- Added responsive layouts for mobile and desktop and working client-side search across the visible product cards.
- Product links route into the existing POD collection/customisation page or customer account. The homepage does not pretend that an enquiry-only item can be purchased directly.
- Removed unverified discount/free-shipping/payment claims. The T-shirt amount is labelled indicative; all other products remain price-on-request. Shipping and final price are confirmed before order.
- Commits: `80ea537` (storefront homepage), `4b7f0ee` (category image URL fix), `96d1ebc` (pricing and order-term clarity).
- Source-only status: GitHub commits are saved. GitHub Pages publication, image loading, responsive browser review and live click-through testing have not yet been verified.

# PrimeConnect Store Build Status

Updated: 27 December 2026 (homepage customer-navigation pass)

This file distinguishes saved source code from features that have been deployed and tested.

## Latest polish pass — 27 December 2026
- Homepage navigation now exposes `My Account` directly, so returning customers can reach sign-in, saved addresses and My Orders without first opening the POD collection.
- Homepage POD feature now offers both the collection and customer-account/order-history entry points; footer includes direct store/account links.
- Commit: `9cc5abe` (`Add customer account access from homepage`). This is a GitHub source change only; GitHub Pages publication and browser verification are still pending.

## Seven requested workstreams (owner's exact scope)

| # | Workstream | Current status |
|---|---|---|
| 1 | Store Home — all products, categories, search, offers and prices | `pod.html` has the premium storefront, category filters, search and collection cards. Only Male V Neck T-shirt has a verified 36-variant catalogue entry. Other items are enquiry-only; the full 200–250 verified products, live offers and final prices are not ready. |
| 2 | Customer Account — sign up, sign in, profile, saved address and My Orders | Draft UI is in `account.html`; draft Worker routes are in `worker-next.js`; D1 schema is in the migration. Customer profile lookup, signup/login and saved addresses are coded but not deployed or end-to-end tested. The customer My Orders view now also displays order amount (or 'Final price to confirm'), date, variant, quantity, payment method and delivery address; the protected orders API returns those fields. This is source-only and awaits deployment/testing. |
| 3 | Product Customisation — product, size, colour, name/design and T-shirt preview | The POD enquiry form supports product choice, verified T-shirt colour/size options, custom name/text/placement and a local image preview. It is not a production mockup; image bytes are not uploaded/stored, and other products remain enquiry-only. |
| 4 | Cart & Checkout — quantity, auto price, address, delivery and order summary | Draft authenticated cart and enquiry-checkout API exist. Account page now shows cart item/quantity summary and lets the customer choose a saved delivery address. It deliberately does not calculate a payable total yet: server-side SKU pricing, printing/shipping and serviceability are not verified. Enquiry checkout only; not deployed/tested. |
| 5 | Payment — PhonePe UPI QR, UPI app and COD with separate confirmation | Admin now has an audited manual UPI/bank receipt-verification action: it requires a confirmed amount, transaction reference and note, stores an audit row, and updates the order total/payment status. The ordinary status dropdown can no longer set a new order to Paid. A verified Paid order also cannot be downgraded through the generic payment-status API; refunds need a separate audited workflow. This is manual verification only—not a PhonePe gateway, webhook or automatic bank check. The Worker payment-write path now conditionally inserts the audit receipt and changes the order to Paid in one D1 batch, rejecting a second concurrent receipt attempt; this is source-level hardening and still needs live D1 testing. COD fulfilment integration remains incomplete. Requires migrations 001 and 003 and Worker deployment. |
| 6 | My Orders — customer sees Order ID, payment status and delivery status | Draft customer-owned orders API and account view exist in `worker-next.js` and `account.html`. Requires migration, deployment and cross-account access testing. |
| 7 | Admin Panel — orders, customers, payments, statuses and product management | Admin now includes order line-item details, customer directory, and a private product-record screen. New protected product list/create/status APIs and migration `002_admin_product_records.sql` save draft product research (key, name, category, Qikink ID, optional base cost, SKU count and notes). Records stay admin-only; they do not publish products or drive customer checkout. Payment automation and full storefront product management remain incomplete. |

Recent source-only fixes: `account.html` now has a selected saved-address control and cart quantity summary; `worker-next.js` had a literal escaped newline corrected. The POD customisation form now has a “Continue to My Account & Cart” action that carries the selected product, variant/SKU, quantity, name, custom text and placement into the customer cart form for review after login. The account dashboard also displays the logged-in customer's registered name, mobile number and email as profile details. The Admin Panel now has a customer-directory view backed by an admin-key-protected Worker endpoint; it is source-only and not yet deployed or tested. The private product-record editor now supports updating product name, category, description, Qikink product ID, research base cost, SKU count, verification status and admin notes; updates are validated server-side. This remains private research data, not a published product catalogue. These changes are committed to GitHub, not deployed. The customer must still press Add to cart; no order or payment is submitted by this handoff. A follow-up fix limits this button’s validation to product, selected variant and quantity, so customers are not forced to fill the separate enquiry form’s name, address and payment fields just to carry a product into the cart. This code change is committed but has not been browser-tested.


- Latest artwork-input hardening: the POD file picker now advertises only JPG/JPEG, PNG, WEBP and PDF; the browser rejects unsupported MIME types and files over 10 MB immediately, clears invalid selections, and clearly tells the customer that the preview is local-only and the actual file is not uploaded. Commit: `1f12657`. This is client-side validation, not secure server-side file storage.

## Qikink catalogue/API verification — 27 December 2026

- Qikink's official public site currently advertises 350+ base products and 2,750+ SKU combinations across 13 collections.
- Qikink's official help article confirms that a seller must create/save a product in the Qikink dashboard, select its colour/size and print placement, and then obtain the generated Store SKUs from My Products → View Variations.
- Qikink's official API documentation is publicly discoverable at https://server.qikink.com/doc/api/ and lists product, category, colour, size, print-type, design-placement, shipping and order resource groups. The documentation page did not expose readable endpoint schemas in the research view, so no unverified endpoint or response format has been added to the Worker.
- Qikink's public collection page exposes some example product names and listed prices. Six examples have been recorded in `qikink-public-research.json`. This file is research-only: it is not the seller's saved Store SKU list, not a live catalogue and not safe for checkout. The displayed public prices include print charges and GST, but exclude shipping.
- The official pricing page contains product-specific base prices and GST rates; these are not necessarily the final customer price. Printing, shipping, COD, taxes and selected variants must be included before a selling price is published.
- Therefore, catalogue expansion must use the account's actual generated Store SKUs and current pricing, not guessed SKU combinations or generic catalogue imagery.
- The previously uploaded source workbooks remain the source material for the offline catalogue build. The spreadsheet-to-catalogue processing step is currently blocked by a tool availability/quota limit; no substitute executor has been used to bypass that restriction.

## Important files

- `worker-current.js`: snapshot of the current deployed Worker source supplied by the store owner. Keep as a reference.
- `worker-next.js`: draft next Worker version. Do not deploy until the D1 migration has been applied and the code has been reviewed/tested.
- `migrations/001_customer_accounts_cart.sql`: creates customer, session, address, cart, order-item and customer-order-link tables. Back up D1 before applying.
- `account.html`: customer login/signup, cart, saved address and My Orders interface.
- `pod.html`: store page with a My Account navigation link.
- `qikink-catalog.json`: current verified catalogue data.
- `qikink-public-research.json`: public examples for research only; not for customer checkout.
- `QIKINK_SKU_IMPORT_GUIDE.md`: seller-dashboard steps, required import columns, pricing checks and go-live acceptance criteria.

## Safe rollout order

1. Export/backup the existing D1 database.
2. Apply `migrations/001_customer_accounts_cart.sql` to the existing D1 database bound as `DB`.
3. Apply `migrations/002_admin_product_records.sql` to the same D1 database.
4. Review `worker-next.js`, then deploy it to the existing Worker while retaining the same D1 binding and existing secret/variable names.
5. Verify `/health`, signup, login, add/remove cart item, address save, cart checkout enquiry, My Orders, admin order/customer views, order item details and private product records.
6. Only after those tests, add verified catalogue pricing on the server, payment verification, and Qikink order submission/tracking.

## Safety notes

- Never place Qikink credentials or `ADMIN_API_KEY` in website files.
- The new cart checkout saves an enquiry at zero price; it does not claim that payment or a Qikink order has occurred.
- Browser-submitted prices are ignored by the draft Worker until server-side pricing is connected.
- Before public launch, add abuse controls such as signup/login rate limiting and a mobile OTP verification flow.
- A successful GitHub commit does not prove that GitHub Pages or Cloudflare has deployed the latest code.


Latest Admin improvement: order cards can now request their protected `/admin/orders/{id}/items` records and show each stored product line with SKU, variant, quantity, price and customisation details. The endpoint is admin-key protected and handles older orders with no `order_items` rows. This is committed source only; it has not been deployed or browser-tested.


Product management groundwork: migration `002_admin_product_records.sql` creates a private `admin_products` table. Admin can save new records as Draft, load them, and update verification status/notes. No record is exposed publicly, and base cost is explicitly research-only. Apply migrations 001 and 002 and deploy the updated Worker before using this panel. Source code is committed but not live-tested.


Payment safety improvement: migration `003_payment_verification_audit.sql` adds a unique transaction-reference audit table. The Admin Panel now records a manually checked UPI/bank receipt with amount and note before marking an order Paid; direct selection of Paid in the ordinary status dropdown is blocked in the Worker. This is not an automatic payment gateway. Source-only and not yet deployed/tested.


## Customer workstreams 1–5 — source changes on 27 December 2026

The following code-only updates were committed to `main`:
- `fa4621a`: customer profile update and current-password change APIs; password change revokes old sessions and returns a new session token.
- `1719bde`: corrected address-management route matching and input-validation patterns.
- `10ade65`: customer-owned cart quantity update API with server-side 1–20 validation.
- `4cdf541`: checkout now stores a validated payment preference (UPI, Cash on Delivery or To be confirmed) without treating it as a payment.
- `f382059`: account page profile and password forms, address edit/delete controls and default-address handling.
- `79c0b4d`: cart quantity edit control.
- `65e414a`: checkout payment preference selector and explicit note that it does not collect payment.

These commits are source-only. No Cloudflare Worker deployment, D1 migration, GitHub Pages browser test, live payment test, file-upload storage, PhonePe gateway, or Qikink fulfilment test has been completed. The product catalogue remains restricted to the one currently verified T-shirt style; the 200–250-product catalogue expansion remains pending the verified SKU import workflow.


Login security addition — 27 December 2026: `migrations/004_login_rate_limits.sql` adds a D1 rate-limit table. The Worker hashes the connecting IP plus submitted mobile number, increments failed-login attempts, blocks the pair for 15 minutes after five failures, and clears the record after successful login. Apply migration 004 before deploying this Worker version. No live test has been performed.


Customer My Orders detail improvement — 27 December 2026: the account page now has a per-order “View item details” control backed by `GET /api/my/orders/{id}/items`. The Worker checks ownership through `customer_order_links` before returning each order line's product, variant, SKU, quantity and customisation notes. Source-only; apply migrations and test with two separate customer accounts before launch.
