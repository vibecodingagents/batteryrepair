# 25 — Astro rendering, caching and performance

Goal: low JavaScript and low Worker/D1 usage while maintaining correct live commerce and access control. Stable content may be static; public catalogue on-demand pages may be cached only with carefully defined invalidation. Do not prerender private pages or assume automatic ISR support.

| Route family | Rendering / cache policy |
|---|---|
| Homepage, public legal/blog | Prerender when safe; rebuild for changes |
| State/city/service/area and vehicle hubs | SSR with bounded public cache, or approved static snapshot |
| Model/variant and product pages | SSR public metadata with short TTL/versioning; verify live stock/price/service before action |
| Finder/filter/search | React island + indexed server endpoint, bounded query; optional safe cache only for canonical nonsensitive lookups |
| Cart, checkout, account, quote, repair tracking | On-demand, private no-store |
| Admin/staff/vendor, analytics, auth | On-demand, private no-store |
| Sitemap/robots | Public, bounded TTL; only published canonical URLs |
| Public hashed images and CSS/JS | Static asset cache, long TTL |

## Cache strategy
Keep public cache responses independent of cookies, customer data, consent state, session, vendor or individual prices. Bypass shared caching if any personalized response, authentication or Set-Cookie is involved. Never cache authorization decisions in KV. Explicit allowlist of GET/HEAD routes and normalized safe parameters; exclude arbitrary search terms, private identifiers and signed URLs. Use appropriate `Cache-Control` and Vary only for supported dimensions. Prefer CDN/static assets for immutable files. Cloudflare Cache API is location-local; KV is eventually consistent. Do not promise global instantaneous invalidation. On publish/archive/price change, commit durable outbox invalidation task, bump a public catalogue version, purge supported cache keys or rebuild affected snapshot. For urgent removal or safety changes, fail closed and verify globally with purge/rebuild; never sell based on cached data. Test age/stale behavior.

## Search and database
Use exact normalized SKU/OEM, verified model variant filters, alias tables and SQLite FTS5. Do not concatenate MATCH input; escape operators/limit token count; bind values and bound page size. Use deterministic indexes/keyset pagination where appropriate, select only required columns, avoid N+1 and query fan-out. Examine EXPLAIN QUERY PLAN and D1 rows-read/write metadata. FTS index update/rebuild must be tested on publication and withdrawal. Keep autocomplete short, debounced and cancellable. Full-text hit does not mean compatible or available.

## Frontend
React islands only on interactive finder, search, cart/forms and dashboards. Avoid hydrating all public content. Render core text/links server side. Responsive width/height images, offline optimized variants, lazy load below-fold, avoid third-party script waterfall; load optional analytics only after consent. Respect keyboard navigation and reduced motion. Aim for good Core Web Vitals at mobile p75 (LCP <=2.5s, INP <=200ms, CLS <=0.1), measure real field data and report unavailable where sample is insufficient. Test slow network/mobile and large catalogue synthetic fixture. Keep private dashboard lazy-loaded and bounded.

## Acceptance
No private payload served from cache across two users; inactive location and revoked product removed; price/stock rechecked on write; stale browse never causes oversell; 404 not generic soft 200; public pages indexable without JS; assets do not invoke Worker unnecessarily when configured; measure actual CPU, queries, response size and latency. Record budget and test evidence before scaling.

References: https://docs.astro.build/en/guides/on-demand-rendering/ ; https://developers.cloudflare.com/workers/runtime-apis/cache/ ; https://developers.cloudflare.com/kv/concepts/how-kv-works/

## V4.2 monetization cache and performance
Cache only inert ad placeholders/content, never consent decisions, private report data or active paid URLs that bypass current policy. Current effective state fetched no-store; if unavailable no monetization. Enforce pause on new loads; refresh/reload as supported for existing pages, no promise to recall prior network requests. Reserve responsive space, limit two ads initially and measure mobile CWV. Doc 53 placement rules.


## V4.3 evidence, assets and capability caches
Catalogue evidence holds/review deadlines (doc 06), asset/case/receiving authorization (57–59), assisted authorization (50) and current capability dependencies (61) are server authority, not public cache state. Recheck at read/mutation/fulfillment; a stale product page cannot authorize a sale or override a withdrawn source. Keep new operations screens/files private and no-store. Public taxonomy/region growth reuses bounded cache keys and publish/alias invalidation. Preserve approved domain policy versions on upgrade; new content/page kinds default to denied optional tracking/monetization until classified.
