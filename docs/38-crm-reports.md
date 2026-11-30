# 38 — CRM analytics, forecasting and performance

## Reporting views
Start with the doc 16 action dashboard for the selected doc 13 release profile: new/unassigned/overdue inquiries and follow-ups, plus quotes, jobs and aftersales queues when BANGALORE-REPAIR is enabled. The full pipeline, lead-source funnel, owner/branch comparisons, conversion cohorts and forecasts are report expansions, not prerequisites for PUBLIC-INQUIRY. VENDOR-REFERRALS and STORE-CHECKOUT require their own operational exception views before activation. Use doc 17 as the authoritative metric dictionary and D1 canonical records. All dates display IST with UTC boundaries; include cohort, clock/calendar version where applicable, observation cutoff, last refresh and missing-data status. Financial revenue comes from posted invoice/credit-note facts and cash from verified payment/refund facts; neither opportunity value nor vendor-reported amount is recognized revenue.

| Metric | Definition |
|---|---|
| New leads | Distinct canonical lead IDs created in period, exclude reviewed duplicate/spam per declared filter |
| Qualification rate | Cohort qualified / eligible created leads; specify observation window |
| Lead received to first attempt | `lead_received_to_first_attempt_ms`, exactly as defined in doc 17 |
| Assignment to first attempt | `assignment_to_first_attempt_ms`, exactly as defined in doc 17; show assignment kind and clock, separately from lead waiting time |
| Meaningful response, if implemented | `lead_received_to_first_meaningful_response_ms`, only with the doc 17 interaction evidence; never relabel an attempted call or auto-acknowledgment |
| Win rate | Verified won / (verified won + lost) for closed cohort; pending excluded |
| Repair booking quote acceptance | `repair_booking_quote_acceptance_rate` from doc 17; display the booking cohort |
| CRM opportunity quote acceptance | `crm_opportunity_quote_acceptance_rate` from doc 17; display the opportunity cohort; do not add or conflate the two rates |
| Open pipeline | Sum non-null expected paise of open opportunities, missing amounts count separately |
| Weighted forecast | Sum expected paise * reviewed stage probability / 10,000; not guaranteed revenue |
| Overdue tasks | Open tasks due before now; one per unique task |
| Vendor acceptance | `vendor_offer_acceptance_rate` from doc 17; doc 20 defines the scoped presentation and outcome breakdown |
| Vendor verified conversion | `vendor_verified_lead_conversion_rate` from doc 17; canonical lead grain, with reported outcomes separate per doc 20 |

Zero denominator => unavailable, not 0%. Lead received, assignment started, first quote issued and closed cohorts are labeled distinctly. Follow doc 17 attempt/evidence exclusions, waiting-subject counts, working-calendar snapshots and quote-revision rules; do not copy a different formula into this report. Show stage age p50/p90 and sample count, revenue reconciliation and incomplete cost coverage using doc 59 records. No ranking workers solely by volume without workload/case complexity context. Avoid speculative financial forecasts; probability defaults configurable and explicitly illustrative until calibrated. Unimplemented or disabled integrations/reports remain clearly planned/unavailable; optional analytics consent does not disable required CRM audit/workflow events.

## Architecture
Indexed read models or daily aggregates from doc 17 with versioned metric definitions; no unbounded D1 scans on page load. `GET /api/v1/admin/crm/reports/{report}` validates period/filter/permission and bounds, cache only within authorized scope, private no-store response. Scheduled rollups idempotent and reconcile totals to canonical facts. CSV report export scoped/audited; vendor reports limited to own assignment cohort with suppressed unnecessary contact fields. Recharts/TanStack tables, accessible data alternative.

## Acceptance
Before report release, synthetic cohorts with duplicates, late conversions, refunds, missing amounts, expired offers, owner reassignment and zero denominator must match manual expected values and the shared doc 17 metric fixtures. The same metric ID, scope, cohort, cutoff and clock must agree in CRM, overview and vendor views; working hours/holidays, automated messages and quote revisions cannot change meaning between screens. Cross-vendor/branch report and export access must be denied. Dashboard shows stale/unconfigured external data and never merges GA4 events with verified sales counts. These are acceptance criteria; no application execution or passing test result is implied by this specification.
