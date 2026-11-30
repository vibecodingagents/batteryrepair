# 19 — SEO analytics and Search Console integration

## Goals
Display entire public website search performance in `/admin/analytics/seo`. Track clicks, impressions, CTR, average position, top landing pages, search queries, device/country, search appearance where supported, brand/nonbrand classification based on a documented query rule, and page groups: service, state/city/area, vehicle, product/category, content. Prioritize pages with high impressions and low CTR, falling clicks, catalogue gaps and local demand. Do not promise rankings, confuse clicks with sessions or label GSC query counts as full market search volume.

## Integration setup
Verify `batteryrepair.in` domain property via DNS with operator approval; use authorized read-only identity, enable Search Console API in dedicated Google Cloud project, grant property permission. Use server-only `GSC_SITE_URL` (e.g. `sc-domain:batteryrepair.in`) and secure credentials; no browser key. Confirm authorized property listing and actual read-only scopes. API service calls only from server/worker; never fetch on each chart render. Official references: https://developers.google.com/webmaster-tools/v1/searchanalytics/query and https://developers.google.com/webmaster-tools/v1/how-tos/search_analytics .

## Reports and data semantics
Use `searchanalytics.query` for property-level daily totals separately from page/query/device/country report slices. Store each grain and search type separately; default web search. Use finalized data by default, clearly label incomplete/fresh data. Show provider timezone America/Los_Angeles and last available date, not IST alignment. Request bounded intervals with pagination (startRow/rowLimit within current provider limits) and daily rolling refresh/backfill. Search Console top rows are not exhaustive and anonymized/omitted query data may differ from totals; no attempt to reconstruct hidden queries. Avoid mixing by-page and by-property totals, use provider position at exact requested grain (or validated impression weighting only within same grain), calculate CTR from compatible numerator/denominator. Show unavailable if missing. Store sanitized aggregate query labels only, redact possible email, phone, address, VIN or sensitive strings; do not link query to individual user/lead. Apply role restrictions and retention. No raw GSC query in marketing identifiers.

## Admin panels
- Overview: clicks, impressions, CTR, position, comparison period, source date/freshness.
- Search queries and pages: sortable paginated table, filters, approved CSV, CTR opportunities, brand/nonbrand/unknown, internal route group mapping using canonical URL.
- Local and catalogue: state/city service landing page performance, vehicle models, batteries, spare parts; do not claim geographic searcher locality from page path.
- Technical SEO: sitemap submission/status where supported, selected URL Inspection on demand with limits, indexing issues with source and time; no exhaustive crawling guarantee; link to Search Console for unavailable reports.
- Action queue: manual editorial tasks, compare verified canonical pages; no mass generation of unserved location pages.

## Sync and tests
Daily refresh with configurable recent-day backfill, authenticated scheduler, single-worker lease, idempotent cache keys. Use capped retries and freshness labels; do not bill-enable cloud APIs automatically. Unconfigured property displays setup required. Verify totals against Search Console UI using same dates, filters, property and aggregation; test anonymized/partial rows, quota failures, empty data, stale cache, permissions and export escaping. Do not mix provider Pacific date data with IST business-day metrics without a clear caveat.


## V4.3 release scope
The full integration and dashboard above are retained under REPORTS-ADVANCED. For initial PUBLIC-INQUIRY/BANGALORE-REPAIR, publish correct canonical pages/sitemap and configure verified Search Console access when authorized; use its console for initial review. Custom API sync, embedded query tables and inspection automation need not block core release. Show Planned/Not configured rather than zeros when absent. Actual API activation still requires all scope, quota, retention and reconciliation tests above. Expansion uses stable route/region identities, accurate changed dates and the current catalogue evidence policy.
