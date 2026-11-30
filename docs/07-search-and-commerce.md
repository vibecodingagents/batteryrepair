# 07 — Search, compatibility finder, inventory and commerce

## Search
Universal input accepts name, category, aliases (Bangalore/Bengaluru, model variants, BMS), SKU, OEM part number, voltage tokens and location service queries. Normalize case, whitespace, hyphen variants; preserve exact part number as searchable token. Rank exact SKU/OEM match first, then exact model/brand names, verified aliases, FTS and bounded typo similarity. Search only published safe records and public active services. Do not treat a search hit as verified compatibility. Limit autocomplete, debounce, sanitize query, server paginate and rate limit. Avoid leaking customer or vendor data through search indexes.

Finder step order: vehicle category -> brand -> model -> year -> variant -> intent. Optional part number. If any step unknown, allow "not sure" and route to verification; avoid fake default. Return model page, verified products and restrictions, quote/repair action, available service locations by PIN. Separate availability to deliver from availability to install. Saved vehicle and user location can prefill but must be editable. Exact part lookup still requires fitment verification before a fitment-sensitive purchase.

## Listings and product detail
Filter on category, brand/model/variant compatibility, product condition, stock, price range, voltage, Ah, kWh, chemistry, OEM part number, delivery eligibility; use typed fields and applicable units, not string parsing at runtime. Condition new/refurbished/other approved; refurbished products require verification and applicable compliance. Sorting relevance, price (exclude quote-only from price sort or label), recently published. Filter URL query params persist UI state; noindex search/filter permutations. One canonical product page per SKU (variant SKUs can be grouped but each purchase resolves exact SKU).

CTA matrix:
| Eligibility | CTA |
|---|---|
| Published, approved checkout SKU, verified fitment if required, eligible delivery, real price and stock | Add to cart |
| Unknown fitment / missing price / restricted delivery | Request quote or Check compatibility |
| High-voltage or installation-only | Book professional inspection/installation; no unrestricted checkout |
| Unavailable | Notify/request availability only with opt-in; no invented delivery date |
| Draft or unsafe SKU | Not public / no purchase |

## Cart, checkout and stock
- Server calculates current unit prices, tax class, shipping eligibility, quantities, discount rules (if enabled) and totals in integer paise. Client totals are display only. User must review changes before payment.
- For the independently released STORE-CHECKOUT capability, permit authenticated checkout or eligible guest checkout without OTP or registration. Checkout is not required for PUBLIC-INQUIRY or BANGALORE-REPAIR to launch. Collect required contact and shipping address/PIN, mark unverified contacts accurately, enforce all sale/fitment/safety/stock/fraud checks; high-risk or restricted products remain quote/inspection only. Guests use a secure random scoped session, not phone/email as authentication. Keep contact snapshot and guest ownership; merge cart or claim orders only after verified ownership checks (doc 50).
- Revalidate publish status, sale mode, product compatibility scope, restricted-item policy, shipping zone and stock on cart write and checkout. Unverified, high-risk or non-shippable SKU cannot bypass via API.
- Atomic D1 batch reserves stock with conditional updates and an abort-on-failure guard (doc 28); deterministic warehouse selection; reservations expire and release exactly once. Prevent negative stock and oversell. At the single committed physical issue/dispatch transition for each fulfillment line, decrement on_hand and its reservation exactly once and record stock movement, unit/lot allocation, custody change and the verified cost snapshot in the guarded operation. Payment, packing, delivery confirmation and order closure must not decrement stock again. Partial dispatch uses line-level issued quantities; guard their sum against reserved/unissued quantities. If payment arrives after reservation expiry, reconcile and either re-reserve or refund/manual review, not silently oversell.
- Order state: `pending_payment -> paid -> processing -> packed -> shipped -> delivered`; branches `cancelled`, `payment_review`, `return_requested`, `returned`, `refunded` with explicit allowed transitions. Separate payment and fulfillment states internally; do not mark paid on browser redirect. Refund only against actual captured payment and authorized policy.
- Payment adapter creates provider order server-side (Razorpay proposed). Verify signature, event deduplication, amount, currency, order reference and actual provider state; signed webhook is canonical and reconciliation job handles missed events. No raw card data. Use sandbox first. Audit all refunds. Quote/repair payment uses separate invoice reference, same verified payment layer.
- Order snapshots preserve SKU, selected fitment, price, tax, applicable terms and warranty. Invoice generation uses approved tax/business settings and numbering. Shipping only with approved carrier/risk class; display limitations and never mail damaged lithium packs via ordinary delivery. Do not offer default unrestricted shipping of battery packs.

## Inventory administration
Warehouses, stock counts, transfers, reserved quantity, quarantine/damaged stock outside sellable balances, reorder thresholds, movements and supplier reference. Doc 59 defines reviewed supplier receipts, holds, receipt/lot provenance, verified cost allocation, corrections and supplier returns. Existing inventory and stock movements remain canonical; never create stock a second time through cost records. Use doc 57 for serialized battery identity and custody. No arbitrary direct balance edits; adjustments require reason and audit. Product import/export limited to authorized admin; never include customer contacts in catalogue export.

## After-sales and changing evidence
Doc 58 supplies one case workflow for customer returns, warranty and complaints; existing return requests create/link that case rather than parallel tickets. Refund authorization, captured-payment limits and stock restoration remain separate guarded actions. Receipt/inspection and approved transport are required before returned units can re-enter eligible stock. Doc 50 controls verified customer access and reviewed staff assistance for guests.

Doc 06 defines overdue or withdrawn catalogue evidence and affected-product review. Recheck current sale/fitment/safety policy at cart, reservation and fulfillment, not only on the product page. When a safety/fitment withdrawal affects already reserved or paid orders, hold fulfillment and create an authorized review task; do not silently substitute a battery. Customer follow-up and approved cancellation/refund use existing services. Doc 57 traces affected physical units and doc 59 traces receipt/lot evidence.

## Acceptance tests
Exact SKU and model alias search; no unpublished results; unknown variant returns quote; rejected fitment excluded; two customers competing for last unit cannot both reserve; altered client price ignored; failed payment leaves no paid order; repeated webhook applied once; no eligible shipping -> checkout denied; return/refund updates stock only after verified receipt/safety review.

## Analytics extension (v3)
Instrument search, zero results, filter, product, cart, checkout and server-confirmed purchase/refund per doc 18; do not log raw search or payment data.

## V3 implementation note
Use FTS5 with normalized aliases, bound parameters and escaped MATCH tokens; exact SKU/OEM/variant matching takes precedence. Verify search index refresh on publish/archive. All checkout and reservation writes use the doc 28 guard pattern; payment success cannot be inferred from the browser.

Guest payment creation is scoped to that guest order, same server pricing and signed webhook rules. Show a minimal confirmation in the same authorized session. Later private details, returns, invoices and warranty require a verified ownership flow; reference numbers alone never grant access. Guest checkout is a launch policy option, not approval to enable untested live payments.
