# 27 — Low-cost Cloudflare operation and scale plan

Target $5/month base Workers Paid subscription, no Supabase subscription. This is a target, NOT an unlimited fixed invoice or guarantee. Prices below are a planning snapshot checked 2026-11-26; verify actual account pricing, billing currency, taxes, regional eligibility and quotas before enabling resources. Paid services require operator approval. No automatic paid feature activation.

| Service | Launch approach | Planning cost |
|---|---|---|
| Workers Paid | App and scheduled Worker | $5/month base |
| D1 | One core database per environment | Within included usage |
| R2 | Standard storage, public/private buckets | Within free allowance if small |
| KV | Optional public cache only | Within included usage if enabled |
| Better Auth / Drizzle / Astro / React | OSS libraries | No library subscription assumed |
| GA4 Standard / GTM / Search Console | Free-first | No paid analytics plan |
| GitHub | Private repo, approved CI usage | Within free allowance |
| Email, SMS, WhatsApp, payment gateway, domain, external backups, malware scanning | Separate services | Not included; obtain actual quotes |

## Usage budgets
Workers Standard includes 10M requests and 30M CPU-ms per month; overage $0.30/M requests and $0.02/M CPU-ms. D1 includes 25B rows read, 50M rows written and 5 GB-month storage across the paid account; overage $0.001/M read, $1/M written, $0.75/GB-month storage. D1 max 10 GB per paid database, not unlimited; staging and production share account allowances. R2 standard free tier currently includes 10 GB-month and operation allowances; verify current details. Do not confuse D1 row counts with HTTP requests, sessions or visitors. Static asset requests served without a Worker invocation do not consume Worker request allowance. Cache inside a Worker may still invoke/bill Worker requests.

Illustrative formula (not a quotation): base + max(0,requests-10M)/1M*0.30 + max(0,CPUms-30M)/1M*0.02 + D1/R2/KV and other overages. Example 1M Worker requests at 10ms average CPU = 10M CPU-ms, within these Worker inclusions; 1M requests at 50ms = 50M CPU-ms, ~$0.40 CPU overage. Authentication crypto, jobs and serialization may add CPU; use measured usage.

## Cost controls
- Public pages static where safe; SSR safe cache, small images and search pagination. Index frequently filtered columns, avoid full-table scans, N+1, huge exports and duplicate pollers.
- Monitor daily/monthly Workers requests/CPU, errors, D1 reads/writes/storage/latency, R2 operations/storage, KV and CI usage. Use Cloudflare dashboard or supported reporting with restricted token, not browser account tokens. Admin usage page can display verified usage and freshness or unavailable. Budget alert defaults 50/75/90% of included units; notify operator, not auto-upgrade. Review current account spend controls: hard Worker spending limits may interrupt all Workers and do not cover other products. Do not set a destructive stop without operator approval.
- Throttle optional analytics, reduce polling, cap export dates, optimize queries and resize images first. Preserve critical payments, lead consent, audit and recovery. Do not disable security or delete required records to save money.
- Avoid paid image transforms, paid zone plans, advanced analytics, Maps, AI, Queues or Durable Objects until a measured need and approval. Review authentication email delivery and SMS charges separately. D1 Time Travel is not a complete independent backup plan.

## Scale and migration triggers
Measure p95 query latency, CPU, contention, D1 storage and load. Investigate when core database approaches 60–70% of 10GB capacity or sustained latency/queue/retry targets fail. Archive nonessential telemetry according to retention rules; move reporting/telemetry to separate storage only if justified. Do not shard transactional orders, reservations and lead-consent workflow across D1 databases without redesigning consistency. Keep portable repositories, export/recovery and schema mapping for future managed PostgreSQL if necessary. Do not introduce it by default.

Official pricing: https://developers.cloudflare.com/workers/platform/pricing/ ; https://developers.cloudflare.com/d1/platform/pricing/ ; https://developers.cloudflare.com/d1/platform/limits/ ; https://developers.cloudflare.com/r2/pricing/ ; https://developers.cloudflare.com/kv/platform/pricing/

## V4 incremental cost drivers
MSG91 SMS/OTP and possible Indian sender/template fees, Resend email allowance/overages, WhatsApp provider charges, external CRM subscriptions/API access, automation workflow subscriptions or separate n8n host, additional Workers/Queues/storage operations. Verify current account-specific pricing before activation; no fixed price promise. Require operator-defined daily/monthly send and spend budgets, provider quota monitoring, disable switches and approval for paid upgrades. MCP/REST usage shares Workers limits; rate limit per client, cache only safe public/aggregate data, measure integration job CPU and D1 row scans. $5/month remains base hosting target, not total cost.

V4.1 launch excludes MSG91, SMS OTP, email OTP and WhatsApp OTP. No SMS credits or WhatsApp provider subscription are required initially. Use Resend transactional verification links, resets and service email only within verified account quotas; Google OAuth subject to provider setup. $5/month base hosting is a target, not a cap or total cost. Optional OTP providers must remain inactive until budgets, approvals and tests are recorded.

## V4.2 supplemental income and costs
AdSense has no publisher subscription requirement; ads and reporting optional, no added hosting service assumed. $5/month Workers base target still excludes overage, external tools, tax and processing costs. Cap reporting sync and aggregate writes. Never pay for traffic to create ad views. Example hypothetical INR 50 page RPM at 100,000 monetized views = INR 5,000 estimated gross/month, not expected actual earnings. Compare lost service/store contribution and incremental costs. Sponsors/affiliate rates/contracts unverified until approved. No paid plan activated automatically.


## V4.3 release and expansion budget
Asset/custody, support cases and manual supplier receiving reuse the current application/D1/R2; they do not themselves require a new ERP or helpdesk subscription. Their actual storage, scanning, notification and operator costs still need a budget. The first dashboard can use essential canonical DB queries while embedded external reporting follows its gate. Doc 60 records real monetary/usage thresholds and owner, with UNSET values blocking only the affected activation. Doc 61 preserves future states/branches/catalogue, providers, mobile and language options; estimate and approve each increment from measured workload. More users, uploaded evidence or integrations can increase the total bill. No claim that all future India-wide features will remain inside the base amount.
