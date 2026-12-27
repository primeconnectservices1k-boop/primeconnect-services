# PrimeConnect — Qikink SKU verification and import checklist

Updated: 27 December 2026

## Purpose

This is the safe handoff between Qikink's seller dashboard and the PrimeConnect storefront. It prevents catalogue inspiration images or public list prices from being mistaken for an orderable seller SKU.

## Important distinction

- A base product name/code is not enough to fulfil an order.
- A sellable variant must map to the exact Qikink SKU for its product, colour and size.
- A seller-created/custom-design product should use the SKU generated under Qikink Dashboard → My Products → View Variations.
- Public Qikink collection prices are research references only. Do not treat them as landed cost or PrimeConnect's final customer price.
- Do not publish a product as buyable until its exact variant SKU, base/print cost, GST treatment and shipping cost are confirmed.

## What to export or collect from Qikink

In the Qikink seller dashboard:

1. Open Products → Create Product.
2. Select a category and a product.
3. Select only the colours and sizes PrimeConnect wants to sell.
4. Select the print placement and print method. For a plain garment, use the plain-product option only if that is the intended item.
5. Save the product so Qikink generates its product SKUs.
6. Open My Products → View Variations and collect the generated SKU for every selected colour/size.
7. Record the current product/variant price, GST, and shipping separately. If the dashboard has a CSV/export option, export it. Otherwise download/copy the product variation list from the dashboard.
8. Do not send API client secrets, passwords, OTPs or admin keys.

Qikink's official help article documents the create → choose variants/placement → save → My Products workflow:
https://qikink.com/help/integrations/push-products-to-your-shopify-or-woo-commerce-store/

## Required import columns

Use one row per sellable variant:

| Column | Required | Meaning |
|---|---|---|
| product_name | Yes | Customer-facing product name |
| qikink_product_code | Yes | Qikink product/style code |
| qikink_product_id | If shown | Qikink product ID |
| store_product_id | Yes for custom design | ID/code from My Products |
| sku | Yes | Exact generated Qikink SKU |
| color | Yes | Exact colour name |
| size | Yes when applicable | Exact size |
| base_price | Yes | Current Qikink variant/product price |
| gst_percent | Yes | Applicable GST rate |
| print_method | Yes | DTG, DTF, AOP, sublimation, etc. |
| print_placement | Yes | Front/back/sleeve/etc. |
| shipping_cost | Yes | Applicable shipping charge or confirmed quote |
| cod_fee | If applicable | COD fee, if any |
| weight_grams | If available | Fulfilment/shipping weight |
| image_url | If available | Actual product/mockup image URL |
| active | Yes | true only after all checks pass |

## PrimeConnect pricing rule

Never calculate a guaranteed profit from base price alone.

For each variant, calculate and review:

- Qikink product/print cost
- GST treatment (avoid double-counting tax if the quoted price already includes it)
- shipping and any COD fee
- payment gateway/platform fee, if applicable
- PrimeConnect margin

Only the final verified total should be shown at checkout. The earlier ₹175 allowance is provisional and is not a confirmed shipping/printing amount or net profit.

## Import acceptance checks

A variant is eligible to go live only when all are true:

- Exact SKU is present and unique.
- Product name, colour and size match the Qikink dashboard.
- Variant is saved/active in the seller's My Products list.
- Price and GST are current.
- Shipping/fulfilment charge is confirmed.
- Customer-facing image represents the same product type.
- Server-side price is configured; browser input is not trusted.
- Test order has been confirmed in Qikink sandbox before production order automation.

If any check fails, keep the item as “Price/availability on request” and do not accept automated payment for it.

## Current PrimeConnect catalogue state

- `qikink-catalog.json`: one verified Male V Neck T-Shirt style with 36 SKU variants.
- `qikink-public-research.json`: six public product examples; research only, not for checkout.
- The full uploaded workbook conversion is still blocked by the current spreadsheet tool availability limit. This guide does not bypass that restriction.
