# 38 — CRM analytics, forecasting and performance

## Reporting views
Admin CRM overview, pipeline by stage, lead-source funnel, owner workload, branch/location demand, overdue tasks, conversion cohorts, quotation performance, vendor outcome review and forecast. Use docs 16–21 definitions and D1 canonical records. All dates filter in IST display with UTC boundaries, include comparison period, grain, definitions, last refresh and missing-data status. Financial revenue from payment/accounting facts, not opportunity value or vendor-reported amount.

| Metric | Definition |
|---|---|
| New leads | Distinct canonical lead IDs created in period, exclude reviewed duplicate/spam per declared filter |
| Qualification rate | Cohort qualified / eligible created leads; specify observation window |
| First response time | First valid staff/vendor contact attempt minus assigned/created time (declare clock) |
| Win rate | Verified won / (verified won + lost) for closed cohort; pending excluded |
| Quote acceptance | Accepted unique quote opportunity / issued eligible opportunity; exclude superseded versions |
| Open pipeline | Sum non-null expected paise of open opportunities, missing amounts count separately |
| Weighted forecast | Sum expected paise * reviewed stage probability / 10,000; not guaranteed revenue |
| Overdue tasks | Open tasks due before now; one per unique task |
| Vendor acceptance | Accepted offers / eligible offered assignments; distinguish expired/declined |
| Vendor verified conversion | Verified won assignments / accepted cohort; show reported outcomes separately |

Zero denominator => unavailable, not 0%. Lead created and closed cohort metrics labeled distinctly. Show stage age p50/p90 and sample count, revenue reconciliation and incomplete cost coverage. No ranking workers solely by volume without workload/case complexity context. Avoid speculative financial forecasts; probability defaults configurable and explicitly illustrative until calibrated.

## Architecture
Indexed read models or daily aggregates from doc 17 with versioned metric definitions; no unbounded D1 scans on page load. `GET /api/v1/admin/crm/reports/{report}` validates period/filter/permission and bounds, cache only within authorized scope, private no-store response. Scheduled rollups idempotent and reconcile totals to canonical facts. CSV report export scoped/audited; vendor reports limited to own assignment cohort with suppressed unnecessary contact fields. Recharts/TanStack tables, accessible data alternative.

## Acceptance
Synthetic cohort with duplicates, late conversions, refunds, missing amounts, expired offers, owner reassignment and zero denominator matches manual expected values. Cross-vendor/branch report and export denied. Dashboard shows stale/unconfigured external data, never merges GA4 events with verified sales counts.
