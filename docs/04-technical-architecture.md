# 04 — Astro + Cloudflare technical architecture

## Approved stack
- Astro with the official `@astrojs/cloudflare` adapter, React islands, strict TypeScript, Tailwind, shadcn/ui React primitives, Zod, TanStack Table and Recharts. Server-render by default; prerender only safe stable public content. Use full-document links across public/private layout boundaries. One app initially.
- Cloudflare Workers Paid, D1 SQLite, Drizzle ORM (D1 adapter), Better Auth, R2 public and private buckets, optional KV for non-sensitive versioned cache, Turnstile, Cron Triggers. GitHub private repository, Wrangler and separate staging/production resources. No external database subscription.
- Razorpay sandbox first; email/SMS/WhatsApp providers disabled until configured and approved. GA4/GTM/Search Console remain free-first, optional Clarity/Ads off; Cloudflare Web Analytics optional public-only, consent-gated. No billing activation by agent.
- Keep all database bindings and service credentials server-only. Use D1 prepared statements or Drizzle; no direct browser database access. SQLite FTS5 + normalized aliases and exact SKU/OEM matches; verify capability locally and in staging.

## Repository layout
```text
src/
  pages/
    index.astro
    battery-repair/index.astro
    battery-repair/[service].astro
    locations/index.astro
    [state]/index.astro
    [state]/[city]/index.astro
    [state]/[city]/[service].astro
    [state]/[city]/areas/[area].astro
    vehicles/[category]/index.astro
    vehicles/[category]/[brand]/index.astro
    vehicles/[category]/[brand]/[model]/index.astro
    vehicles/[category]/[brand]/[model]/[variant].astro
    batteries/[category].astro
    spare-parts/[category].astro
    products/[slug].astro
    find-my-battery/index.astro
    book-repair/index.astro
    request-quote/index.astro
    search/index.astro
    cart/index.astro
    checkout/index.astro
    my-account/...
    admin/...
    staff/...
    vendor/...
    api/auth/[...all].ts
    api/v1/...
    sitemap.xml.ts
    robots.txt.ts
  layouts/{Public,Private}.astro
  components/{astro,react,ui}/
  domains/{catalogue,location,search,commerce,repair,assets,support,purchasing,lead,vendor,identity,content,analytics}/
  lib/{auth,db,validation,security,logging,integrations}/
  db/schema.ts
  middleware.ts
  env.d.ts
workers/jobs/              # separate scheduled Worker; no public mutation API
migrations/                # reviewed SQLite/Drizzle migrations
seeds/                     # synthetic local fixtures only
public/
tests/{unit,integration,e2e}/
docs/
astro.config.mjs
wrangler.jsonc
drizzle.config.ts
package.json
```
Implement all parent routes and legal pages in doc 02. Validate every location/vehicle hierarchy against published records; static reserved paths win; reject invalid paths with 404. Preserve canonical lower-case no-trailing-slash URLs. Astro endpoints and actions must call shared domain services; keep domain rules out of React components. Use same-origin API and server-only cookie sessions.

## Data flow
```mermaid
flowchart TD
 U[Public Astro HTML / React islands] --> A[Astro endpoints on Workers]
 C[Customer / admin / staff / vendor] --> A
 A --> I[Better Auth session and server policy]
 I --> D[(D1 via Drizzle)]
 I --> R[Private R2]
 A --> P[Razorpay sandbox]
 P --> H[Signed webhook]
 H --> D
 J[Scheduled Worker] --> D
 J --> G[GA4 and Search Console APIs]
 J --> N[Approved notification adapter]
```
Keep critical commerce, inventory, repair, lead, consent and outbox records in the same D1 database. Use atomic conditional updates, unique/check/FK constraints and D1 batch transactions; doc 28 specifies how to abort on failed predicates. No interactive transactions or row locks. External payments and notifications are not part of database transactions; use idempotency, reconciliation and durable outbox. Never rely on KV for authoritative data or access decisions.

## Auth and permissions
Better Auth with a supported D1 adapter (prefer Drizzle SQLite adapter after runtime test). Staff, admin and vendors invite-only; customer signup uses email/password with verified email or configured Google OAuth; allow unverified guest intake and eligible checkout without granting private account access. Require verified identity and resource ownership for protected operations; privileged verified email/password + TOTP and recovery/revocation tests before launch (doc 29). Server-managed membership and scope tables remain authoritative for application roles; middleware is only a navigation aid. All queries and mutations require explicit identity, role, ownership/branch/vendor scope and field projection. No per-user D1 row policy is available. See docs 24 and 28. Never ship session secrets or account tokens to clients.

## Configuration
Bindings: `DB`, `PUBLIC_MEDIA`, `PRIVATE_FILES`, optional `PUBLIC_CACHE`; separate resources per environment. Secrets: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (canonical origin configuration), Razorpay secrets, Google OAuth credentials when enabled, Google reporting credentials, Turnstile secret and notification keys. `PUBLIC_GTM_ID`, public Turnstile site key and approved non-secret config can be browser-visible. Use Wrangler secrets and documented installed-version binding access; verify build-time vs runtime variables. Feature flags default off for booking, checkout, external referrals, auto-routing, live notifications, third-party analytics and paid upgrades. No flag bypasses safety or authorization.

## Performance and availability
Use separate public and private layouts, narrow React hydration, accessible responsive images, indexed paginated search, bounded SQL reports, controlled public cache keys and invalidation (doc 25). Sensitive responses, user-specific price/stock and private downloads are never shared-cacheable. Keep logs PII-free. See docs 22–28 for deployment, recovery, runtime compatibility and cost budgets.

## Analytics
Docs 16–21 remain authoritative for events and KPIs. Use D1 as operational source, server-only Google REST/compatible adapters, bounded cron sync, scoped report caches, and Recharts. Cloudflare Web Analytics is optional, not a substitute for GA4 or financial reporting.

## V4 modules and integration boundaries
Add modular auth/delivery adapters, CRM services, partner API, webhook inbox/outbox, sync engine, developer portal and isolated MCP Worker/route. Reuse D1 canonical services and guarded mutations; no direct database access from partners. Store per-connection credentials encrypted, with keys in Worker secrets; use scoped external credentials and explicit OAuth audiences. Provider clients use Workers-compatible HTTP or verified SDK. Flags off by default for `auth_sms`, `auth_email_otp`, `auth_whatsapp_otp`, live external effects, campaigns, partner API, outbound webhooks, each CRM provider, MCP reads and MCP writes. Customer `auth_google` and `auth_email_password` are intended on but effective only after applicable readiness and environment release gates; see doc 50. Separate scheduled Worker leases bounded jobs; optional Queues only after budget/need review. Never use KV for security state. See docs 29–49.

Doc 50 defines canonical D1-backed customer auth policy, server-side gating at the Better Auth handler and domain services, readiness checks and protected configuration writes. No separate identity service or additional hosting is required.

## V4.2 monetization domain
Add modular server-only monetization policy, admin settings, inert Astro placement component, optional consent-gated loader, bounded no-store public policy API, sponsor/affiliate modules and read-only AdSense reporting adapter. Reuse D1/Drizzle, R2 reviewed creative assets, cron and existing analytics/finance/auth domains; no new runtime or mandatory paid service. Docs 51–56 define interfaces and later release; no global ad script or third-party on private routes.


## V4.3 operations and expansion contracts
Add assets/custody, support cases and purchasing services from docs 57–59 in this same modular application. Existing inventory, costs, contact/CRM, auth and finance records remain authoritative. First-owner initialization and assisted guest authorization follow docs 29/50. Expose new fields/routes only through explicit permissions; no automatic partner/MCP entitlement.

Doc 61 is the binding expansion contract: shared location/category/branch templates and stable IDs, a typed capability registry over existing domain settings, versioned API/events/schema, dependency-aware rollout, privacy-safe future metrics and measured scaling. Registry status never overrides auth policy, named consent, fitment/safety, stock, payments or monetization controls. Preserve all planned integrations/languages/mobile options without adding mandatory runtime services. Doc 13 release profiles and doc 60 operating evidence define when each capability can become effective.
