# 16 — Full-site analytics and admin BI dashboard

## Objective and scope
Track the entire released BatteryRepair.in public website and its business workflows, not just the homepage. Provide actionable analytics in `/admin/analytics`. Use GA4 Standard + GTM + Search Console + Cloudflare D1 + Recharts as the approved stack; build custom reporting incrementally. Public event coverage and tested consent/provider guards are required for every released surface, with optional collection only when effectively enabled and consented. Necessary operational and audit events remain mandatory regardless of optional analytics consent. Optional Microsoft Clarity (public nonsensitive pages only) and Google Ads reporting require their own activation. Do not require paid analytics products, BigQuery, GA360, Maps APIs, or paid data connectors at launch. Infrastructure and ad spend are separate. All third-party integrations fail closed until configured and approved. Doc 17 is authoritative for metric IDs, grains and clocks; docs 18–21 define collection/provider contracts.

## First dashboard and release scope

The selected doc 13 profile controls required reporting. PUBLIC-INQUIRY needs an accurate scoped inquiry inbox and compact overview: new canonical inquiries, unassigned items, overdue intake/contact attempts and follow-ups. Recommended BANGALORE-REPAIR adds quotes awaiting decision, active jobs/safety holds, payments outstanding where billing is enabled, and open warranty/support cases. Link each count to the scoped work queue and explain its date/age basis. Necessary staff work queues are operational views, not optional marketing telemetry. Use doc 17 response/quote metric IDs; show missing contact evidence or missing costs explicitly.

VENDOR-REFERRALS adds the assignment queues/SLA/outcome reports needed to run that channel. STORE-CHECKOUT adds stock/reservation, order/payment/refund and fulfillment exception reporting before payment activation. Docs 57–59 supply custody, aftersales and receiving/cost facts; doc 60 supplies queue/failure owners. Core launch does not require the full panel list below, forecasts, saved reports, embedded GA4/GSC API dashboards or integrations that are still disabled. GA4/Search Console may be reviewed in their authorized provider UI while those reports are deferred. A later report is planned/unavailable, not a synthetic working chart.

## Reporting expansion: navigation and panels

These are the target report inventory, not a requirement to build every screen before the first release. Add each with its domain/profile or a separately tested reporting expansion.
| Route suffix | Metrics / views | Source | Decision |
|---|---|---|---|
| `/overview` | Unique leads, net sales, collections, completed repairs, orders, conversion, changes vs previous period | DB; GA4 separate traffic widgets | Business health |
| `/website` | Active users last 30 min, sessions, views, engaged sessions, channels, device, landing/exit pages where supported, page groups, top pages | GA4 | Improve traffic and UX |
| `/journeys` | Finder starts/completions, browse-to-lead, booking funnel, cart-to-payment, dropoff per step | consented analytics + DB outcomes, separately labeled | Fix friction |
| `/search` | Search count, zero-result rate, filter use, selected vehicle/part, safe normalized catalogue demand, fitment unknown/rejected counts | allowlisted first-party events | Stock and catalogue priorities |
| `/locations` | Service demand by state/city/area, covered vs uncovered demand, booking conversion by branch | DB service geography | Expansion planning |
| `/vehicles` | Category/brand/model/variant demand, fault categories, quotes and fitment gaps | DB + safe events | Repair capabilities |
| `/products` | Product views, adds, checkout, net sales by SKU/category, returns, margin coverage | GA4 + DB | Merchandising |
| `/inventory` | On-hand/reserved/available, low stock, ageing where receipt history exists, missing cost | DB | Replenish |
| `/repairs` | Bookings, attendance, diagnoses, `repair_booking_quote_acceptance_rate`, completed jobs, turnaround p50/p90, warranty issues | DB | Capacity and quality |
| `/leads` | Unique qualified leads, `lead_received_to_first_attempt_ms`, separately `assignment_to_first_attempt_ms`, SLA, own vs referred outcomes, lost reasons | DB | Improve conversion |
| `/vendors` | Offered/accepted/declined/expired, vendor-reported vs verified outcomes, overdue, optional billing | DB | Vendor quality |
| `/staff` | Assigned/completed jobs, turnaround, quality, workload per authorized branch | DB | Staffing; no covert activity monitoring |
| `/customers` | New vs repeat paying customers, repeat booking, retention cohorts | DB | Retention |
| `/finance` | Net sales ex-tax, collected cash, refunds, known COGS, margin coverage, vendor fees when enabled | DB financial records | Profitability |
| `/seo` | Search clicks, impressions, CTR, position, queries and landing pages, indexing diagnostics | Search Console | SEO priorities |
| `/marketing` | Source/medium/campaign, qualified leads, paid customers, spend, CAC, ROAS | GA4, DB attribution, optional Ads | Budget decisions |
| `/reports` | Saved report presets, scoped CSV, integration status, freshness, metric dictionary | Reporting layer | Audit and review |

Default `/admin/analytics` redirects to overview. Current work queues use an explicit as-of time; date-based reports default to last 30 completed IST days, with today, 7/30/90 days, month-to-date and custom presets. Do not apply a reporting date filter to hide an older outstanding task. Compare equal-length preceding periods; support state, city, branch, vehicle type, model, service, SKU, channel, vendor and employee only where supported. Never imply a filter applies to a source that cannot support it. For example GA4 visitor geography is not a customer service location. Show active filters per widget, metric ID/version, cohort, clock type, source, date timezone, last successful fetch, data completeness and status (ready/no_data/stale/unconfigured/error). Never use synthetic data in production or turn missing data into zeros. Zero is only an observed zero. Use accessible Recharts line/bar charts and tables, keyboard controls, readable contrast, text summaries, mobile layout, loading/error/empty states, optional drill-down with server-enforced permission. Never present charts as solely color-coded.

## Site-wide coverage matrix
| Surface | Required measurement |
|---|---|
| Home/header/footer/navigation | Public route views, nav category, CTA intent, location selector; no raw link URLs |
| Service, state/city/area pages | Page group, service/category, published location, availability check, booking/quote CTA |
| Vehicle category, brand, model, variant | Page views, vehicle selection, finder step, safe catalogue IDs, fitment result |
| Batteries/parts category, product pages | List impressions, product selection/view, filters, fitment, quote or cart CTA |
| Search / finder | Search type, normalized known taxonomy ID, results bucket, zero results, abandon steps |
| Book repair / quote / contact | Start, step completion, validation error code, confirmed submission; no field values |
| Cart / checkout | Add/remove/view cart, checkout stages and confirmed purchase; never payment details |
| Blog/FAQ/policies | Public route views and approved CTA click |
| Unserved locations | Availability failure, distinct demand inquiry and region aggregate (not street or PIN sent externally) |
| Account/customer portal | First-party completed actions only; no third-party screen/session tracking |
| Admin/staff/vendor | Server-side workflow events and restricted audit logs; no GA4, GTM or replay scripts |
| 404/error/performance | Sanitized route template and aggregate Web Vitals, error codes; no raw error stack or query |

Track Astro document navigation (and any explicitly enabled client navigation) once per view including back/forward. Do not track hydration twice. Maintain a centrally tested route-to-page-group registry; every new public route needs a tracking coverage entry or explicit exclusion. Use page templates for dynamic or sensitive route segments. Sensitive pages can emit minimal allowlisted events after consent via a restricted first-party adapter; replay is always off. Do not load Google tags on private portal routes, even after SPA navigation (use separate root layouts/full-document navigation where needed). Do not inject tracking globally into private roots. Disable preview/staging data in production analytics properties.

Future services, regions, catalogue types, portals and content kinds use the same registry contract. Unknown/unclassified routes default to no optional external tracking; they must not inherit a public layout's permission. Assign a registry owner and version each page-kind/event change, with explicit data allowlist, consent purpose, route/privacy classification and network tests before that route's release. Expansion retains the full BI, CRM/API/MCP and monetization plan under their own gates; adding a page kind or report never activates an external provider or ad placement. Operational event handlers for an enabled domain remain required regardless of the optional tracking decision.

## Permission and delivery gates
Add `analytics.read` scoped to assigned branches/regions, `analytics.finance.read`, `analytics.marketing.read`, `analytics.vendor.read`, `analytics.export`, `analytics.configure` as independent grants. Company-wide GA/GSC reporting is restricted to explicitly authorized global marketing/admin users. Vendor sees only own assignment statistics, never company analytics. Customer sees own records, not aggregate BI. Small-cell suppression for narrow demand breakdowns (proposed threshold <5) with complementary suppression where totals would reveal cells. No raw contact exports. Exports require purpose, role, audited scope, date/row limits, CSV injection escaping and no shared cache. Test each report against deterministic fixtures and source records; chart labels must match units and denominator definitions in doc 17.

## V4.2 monetization reporting
Add optional Monetization report tab per doc 54: publisher estimated earnings, impressions, provider page views/RPM, sponsor contracts/invoices/collections and affiliate pending/approved/paid commissions. Separate Google Ads spend, estimated vs confirmed money, currency/timezone and date/source freshness. No extra analytics scripts in private portals; compare ad-eligible article cohorts to ad-free baseline, protect verified leads and store conversions.
