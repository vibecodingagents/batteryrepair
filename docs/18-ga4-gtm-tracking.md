# 18 — GA4, GTM and complete website event tracking

## Integration defaults
GA4 Standard public website property, separate staging property or disabled staging; GTM single container with a typed dataLayer. Use GA4 recommended ecommerce names where applicable. Do not deploy a second gtag path alongside GTM. Implement consent-gated tag loading (basic consent mode, no optional analytics requests before consent). Default analytics_storage, ad_storage, ad_user_data and ad_personalization denied; advertising consent distinct and advertising tags off by default. Consent UI allows decline/withdraw without blocking service. Prevent tag execution on private routes; use isolated public and private root layouts. Sensitive forms/account/checkout never recorded by replay; emit only approved safe events when allowed. Internal business events use doc 17 independently of optional marketing consent.

## Canonical event register
Use snake_case; GA4 recommended names take precedence over earlier aliases in doc 12. Do not send two equivalent conversion events. Each event has schema, owner and test.
| Event | Trigger / properties (allowlist only) | Destination |
|---|---|---|
| `page_view` | Once per public page navigation, sanitized page path/title, page_group | GA4 |
| `navigation_clicked` | Header/footer/menu selection; nav_id, page_group | GA4 |
| `cta_clicked` | Approved CTA ID, placement, service category | GA4 |
| `location_selected` | State/city slug or unknown, not raw PIN/address | GA4 |
| `availability_checked` | Service/category, coarse location, outcome | GA4 + optional first-party |
| `location_unavailable` | Valid coverage check returns unavailable | GA4 + optional first-party; inquiry DB separately |
| `finder_started` | Vehicle finder opened/first interaction once per attempt | GA4 |
| `vehicle_selected` | Known category/brand/model/variant key | GA4 + optional first-party |
| `finder_step_completed` | Step enum, attempt-local random ID internal only | GA4 |
| `finder_completed` | Valid selection and result returned | GA4 |
| `search` | Valid search completed; search_term only a safe known catalogue taxonomy label or `other`, search_type, result_count_bucket | GA4 + optional first-party |
| `search_no_results` | Same accepted search returns zero; diagnostic only | GA4 + optional first-party |
| `filter_applied` | Approved filter key/value taxonomy, result bucket | GA4 |
| `fitment_checked` | Known product/variant, verified/pending/unknown/rejected | GA4 + optional first-party |
| `view_item_list`, `select_item`, `view_item` | Valid product list/impression/select/detail; items with public SKU/category and verified price if known | GA4 |
| `add_to_cart`, `remove_from_cart`, `view_cart` | Successful cart change/view; items and currency/value where supported | GA4 |
| `begin_checkout`, `add_shipping_info`, `add_payment_info` | Valid flow stage; coarse shipping tier/payment type only, no address/card details | GA4 |
| `purchase` | Server-confirmed paid order; opaque transaction_id, INR, approved value/items/tax/shipping; one producer, dedupe by transaction | GA4 if consented + authoritative DB payment |
| `refund` | Verified refund with original opaque transaction and eligible items/amount; adjust consistently | GA4 if consented and supported + DB |
| `booking_started`, `quote_started` | Form opened/first interaction, service/category | GA4 |
| `form_step_completed`, `form_error` | Form type, step enum or safe error code; never raw inputs/error text | GA4 |
| `generate_lead` | New canonical inquiry successfully committed, one per lead; lead_kind repair/quote/contact/unserved/fleet, no lead reference sent | GA4 if consented + DB lead |
| `repair_booking_created` | Booking committed; diagnostic event, not second acquisition conversion | GA4 if consented + DB |
| `sign_up`, `login` | Optional sanitized success event from approved public auth flow; do not instrument private screens | GA4 if consented |
| `whatsapp_clicked`, `phone_clicked` | Click intent and page group only, no phone or message | GA4; NOT confirmed lead |
| `content_engaged` | Approved blog/category content milestone | GA4 |
| `web_vital`, `page_error` | Optional sampled LCP/INP/CLS or safe route-group error code; no stack or URLs | First-party aggregate or GA4 approved subset |
| `lead_qualified`, `lead_assigned`, `vendor_offer_accepted`, `vendor_outcome_reported`, `lead_converted`, `repair_completed`, `payment_verified` | Actual server transition and scope; only DB/operational outbox | Internal only |

Key events: `generate_lead` (deduplicated), `purchase`; optionally separate confirmed repair booking as secondary KPI, not additive total leads. Phone and WhatsApp clicks are intent metrics. Register low-cardinality custom dimensions page_group, vehicle_category, service_type, search_type, fitment_status, lead_kind, coarse service_city if justified; avoid per-customer IDs as dimensions. Use public catalogue identifiers not VIN/customer references. Validate GA4 event schema/current limits and permitted metric/dimension combinations before deploy. Never place user-entered strings in `search_term`, page_title, page_location, referrer, UTMs, logs or custom dimensions. Strip query strings/fragments except explicitly validated nonpersonal campaign keys; redact referrer to allowlisted origin/path; never send private routes or signed links. Disable automatic site-search/form/outbound click/enhanced page views where they duplicate or leak data. If tag cannot be configured to prevent raw URL or referrer leakage, do not fire on that route. No advertising identifiers without applicable consent.

## Astro implementation plan
Create typed `trackPublicEvent(name, payload)` with strict runtime validation, consent guard, route allowlist, test adapter; no arbitrary property bag. Implement public layout document-load tracking (or Astro navigation lifecycle listener only if client navigation is enabled) that sends page_view after safe route classification and consent, with manual page-view mode disabling automatic/history duplicates. Use canonical route templates for sensitive dynamics. Centralize product event mapping. Commit DB lead/order first; return an opaque success marker and emit once only after confirmation. Purchase use one production delivery path (browser after confirmed payment or consent-gated server Measurement Protocol with durable event dedupe and required client/session context); prefer reliable server path when supported and tested. Never send a test event to a live property. If customer lacks consent, DB conversion still counts but external event does not. Refresh/retry/back navigation must not duplicate; use server outbox for authoritative events and a persisted delivery decision where needed. Avoid client timers as evidence of completion.

## Credentials and report sync
Create GA4 property/stream and GTM container, enable Analytics Data API in dedicated Cloud project, grant restricted reader identity property access. Store property ID and server-only credential via managed secret or approved workload identity; public measurement/container ID is not a secret. Proposed env `PUBLIC_GTM_ID`, `GA4_PROPERTY_ID`, server `GOOGLE_ANALYTICS_CREDENTIALS` (choose secure credential mechanism; no key in repository or browser), `GA4_MEASUREMENT_PROTOCOL_SECRET` only if required. Implement `runReport`/`batchRunReports` for whitelisted traffic, content and acquisition reports; `runRealtimeReport` for active users with source-defined time window and limited dimensions. Check supported metrics via official metadata/compatibility methods. Cache hourly; realtime shared property-level cache 2–5 min on demand, never polling when not viewed. `returnPropertyQuota` where supported, budget limits, capped backoff, timeout, manual refresh cooldown, stale data warning and no quota amplification per admin. Standard GA4 API quotas are shared and token-based; do not hardcode assumption of free unlimited requests. Respect provider reporting delay and thresholds; no zero-filling unknown values.

## Validation
Use GTM Preview, Tag Assistant, GA4 DebugView and automated browser network assertions: consent denied sends zero optional third-party analytics requests; accept/withdraw and route transition tested; public SSR/hydration/history each yields at most one page_view; all page groups covered; private page navigation has no tags; no PII in payloads; duplicate purchase/lead avoided; failure path emits no success; staging separated. Use privacy sentinel strings in test fields/URL/referrer and assert none reach collector, cache, logs or external requests.

## Official implementation references
- https://developers.google.com/analytics/devguides/reporting/data/v1/quotas
- https://developers.google.com/analytics/devguides/reporting/data/v1
- https://developers.google.com/analytics/devguides/collection/ga4/reference/events
- https://developers.google.com/tag-platform/security/guides/consent
Verify installed SDK and provider settings when coding; this is a spec, not live configuration.

## V3 implementation note
Default public Astro navigation is full-document; avoid SPA page-view assumptions. Private layouts never load GTM or optional replay, including after navigation. Optional Cloudflare Web Analytics may run only on approved public pages with appropriate consent; do not use account-wide automatic injection that would include portals. Use server-side REST reporting compatible with Workers runtime.

## V4.2 ad loader separation
Do not deploy AdSense through the global GTM container. Advertising consent independent from analytics consent; doc 51–53 fail-closed policy and hard exclusions apply. Track only approved public article and first-party CTA events with consent and sanitized payload. Never intercept Google ad clicks or send PII; provider reports are source for publisher metrics (doc 54).


## V4.3 release coverage versus reporting expansion
For every released public route, implement typed tracking/exclusion classification, consent/no-PII guards and duplicate-event tests even when Google is not yet configured. Required internal business/audit events always persist independently of optional analytics consent. Actual public GA4/GTM activation needs its configured approved environment; do not send merely to complete a checklist. The embedded Data API reports and scheduled sync above belong to REPORTS-ADVANCED in doc 13, so they can follow the compact first dashboard. This changes reporting sequence, not the complete-site tracking requirement. New public page kinds and event versions follow docs 16–17/61 review; unknown routes deny optional external tracking until classified.
