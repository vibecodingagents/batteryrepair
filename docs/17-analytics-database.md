# 17 — Analytics data model, aggregation and KPI dictionary

## Source-of-truth and grain
Use existing operational tables from doc 05 as the source of truth. Never derive financial totals or lead status from GA4 events. Store immutable status transition timestamps, historical category/location snapshot IDs, monetary snapshots in integer INR paise. Use UTC epoch milliseconds (INTEGER) for events and Asia/Kolkata for DB report-day boundaries. GA4 property timezone should be Asia/Kolkata; Search Console date buckets are provider-defined Pacific dates, shown separately without pretending exact daily alignment. Do not sum unique users over dates or average rates/percentiles. Query the correct date range/grain. Current status and cohort-by-creation reports are distinct from period activity.

## Additional logical tables (migrate, generate types, default-deny server authorization)
| Table | Grain / key fields |
|---|---|
| `analytics_events` | Unique event_id; allowlisted event_name/schema_version, occurred_at/received_at, consented random session key nullable, route_group, safe entity keys, result bucket, source group; no raw query, PII, IP, full URL, contact or VIN |
| `analytics_domain_outbox` | unique event key by entity + transition/version; event_type, entity type/id, safe dimensions, occurred_at, status, attempts, next_attempt_at, lease_until; operational events only, committed with business transaction |
| `analytics_attribution` | Internal lead/order reference, approved first/last non-direct campaign keys, observed_at, consent scope/version, acquisition cohort; no public access, no fingerprinting |
| `analytics_report_cache` | provider/property/report version + canonical filter hash + interval + scope key; payload, provider timezone, fetched_at, expires_at, partial flag, status; unique cache key; service-only |
| `analytics_sync_runs` | provider, report key, range, started/finished, status, row count, safe error code, quota info, next_retry_at |
| `analytics_daily_facts` | business_date, metric version, validated dimensions at explicit grain, additive counts/sums; unique grain key; rebuild from canonical records |
| `analytics_saved_reports` | owner, allowed report id, validated filters, name, created_at; no arbitrary SQL |
| `order_item_cost_snapshots` / `repair_cost_entries` | cost source, verified amount, quantity, posted_at, currency, business reference; nullable unknown cost; no assumed zero |
| `vendor_fee_ledger` | optional phase only; approved fee rule/version, assignment reference, amount ex-tax, state, invoice/refund linkage; unique charge key |
| `marketing_spend_daily` | provider/campaign/date/currency, cost, import source, verified status; normalize INR only with documented FX rate/source when necessary |

Use existing consent/identity system where possible; add purpose-scoped analytics consent evidence independent of referral consent. DB can record necessary operational actions without optional analytics tracking, subject to approved privacy/legal policy. Raw optional events are not operational audits. Proposed configurable retention: 90 days optional raw events, 13 months nonidentifying aggregate analytics, 30 days cache/logs (review before launch; financial/audit obligations separate). Implement cleanup, withdrawal and deletion/anonymization with legal hold handling; do not erase invoices or required audit records indiscriminately.

## KPI dictionary (version each definition)
| Metric | Definition and source |
|---|---|
| Net sales ex-tax | Posted invoice line amounts minus posted credit-note amounts, excluding GST; split repairs/store/vendor fees; invoice and adjustment dates; avoid double-counting a repair part in retail revenue |
| Cash collected | Verified captured/settled payment amounts minus successful refunds by event date; report captured vs settled separately if available; not synonymous with sales |
| Gross profit | Net sales ex-tax minus attributable verified direct cost; return unavailable/partial when COGS incomplete; show cost coverage by net sales or units and define denominator |
| Gross margin | Gross profit / comparable net sales ex-tax; null if denominator <=0 or cost incomplete; no estimate unless explicitly labeled |
| Average order value | Net merchandise sales for selected paid order cohort / distinct paid orders, handling later refunds consistently; exclude repair and vendor fees |
| Orders | Distinct order IDs by verified first paid timestamp; canceled/refunded orders separately |
| Unique leads | Distinct canonical lead IDs created in range, excluding duplicate_of records and spam/test; count booking/quote linked to same lead once |
| Qualified leads | Unique eligible lead cohort that reaches documented qualified state; qualification criteria in doc 10; as-of timestamp shown |
| Lead conversion | Verified converted canonical leads / eligible canonical leads created in same cohort, as-of date; vendor reported conversions separate |
| First response | Earliest qualifying human contact timestamp minus lead received timestamp; median/p90, SLA business-hour clock if enabled; exclude auto acknowledgment |
| Repair completion | Distinct jobs first reaching approved completion; reopening/rework separate |
| Repair turnaround | Completed_at minus agreed job intake timestamp for completed jobs; include waiting time unless separately shown; p50/p90 with sample size |
| Quote acceptance | Accepted unique booking quote decisions / unique eligible bookings issued a quote in cohort; revision counted once |
| Product return rate | Returned units / fulfilled units from same order cohort; date as-of and pending returns stated |
| Stock availability | On-hand minus reserved by product/warehouse; quarantined unavailable; low-stock threshold configurable |
| Zero-result rate | Valid `search` events with zero results / valid `search` events; exclude bots, failed API calls and preview data; optional analytics consent coverage applies |
| Fitment gap rate | Unknown or pending fitment results / completed fitment checks; rejected separate; not evidence of a compatible pack |
| Sessions, active users | GA4 reported metrics for requested interval; never equate with identifiable customers or sum daily unique counts |
| Website conversion | GA4 session key-event rate if supported, or clearly defined consented session funnel; no mixing GA4 visitor denominator with unlinked DB outcomes |
| Search CTR | GSC clicks / impressions at same aggregation grain; position provider-reported; don't average row CTRs/positions blindly |
| CAC | Approved attributable acquisition spend / distinct first-time paying customers from comparable cohort, labeled attribution window; unavailable if spend incomplete |
| ROAS | Attributed net sales ex-tax / comparable ad spend; distinguish provider conversion value ROAS from reconciled internal ROAS |

No claim that a full accounting P&L is implemented. Finance must approve cost/tax/invoice/credit-note handling before calling profit authoritative. Missing accounting data remains unknown. All ratios have null on zero denominator. Compare equal intervals, show absolute and percentage deltas (null previous zero), data date and metric version. Keep cohort/period and event vs entity grains explicit.

## Pipeline and API
Use server-only analytics domain under `src/domains/analytics`. Validate fixed reports (never user-submitted SQL), resolve user scope and query authorized DB views/functions. Resolve and enforce role/record scope in every query; isolate scheduled Worker credentials and audit its bounded tasks. Public optional event intake POST `/api/v1/analytics/events` accepts a small batch of allowlisted fields, requires consent proof/context, validates IDs/routes, rate limits, deduplicates event IDs, rejects unexpected keys and ignores client-derived amounts/statuses for operational metrics. Do not use raw request body in logs. Server events from actual DB commits; outbox retries cannot duplicate counts. Separate audit events from optional product telemetry.

Endpoints under `/api/v1/admin/analytics`: GET `/reports/{reportKey}`, GET `/integrations/status`, POST `/exports`, POST `/saved-reports`, DELETE `/saved-reports/{id}`, POST `/integrations/{provider}/refresh` (authorized, rate-limited enqueue). Query parameters validated date range, timezone, dimensions, allowed filters and page. Return data, metricVersion, scope, source, timezone, interval, lastUpdated, completeness, status, warnings, previousPeriod. Run sync from private scheduled Worker handler (doc 26), with D1 lease and no public mutation endpoint. Bound SQL/query sizes, pagination, cache limits and quota budgets. Index timestamps/report keys, operational foreign keys and `(business_date, scope)`; inspect query plans. Rebuild recent daily facts with idempotent upsert; reconcile to invoices/payments/lead transitions and late refunds. Near-live KPIs may query DB directly with limits; do not require paid realtime infra. Validate cross-scope cache isolation and permission on every export.

## V3 implementation note
Use SQLite-compatible aggregates, explicit IST day boundaries and integer money. Compute percentiles in bounded application reports or tested SQLite queries; do not assume PostgreSQL percentile/date functions. Limit retention, aggregate optional event telemetry daily and keep core transactions independent of high-volume marketing data. Use separate analytics D1 only when measured load justifies it; cross-database writes are not atomic.
