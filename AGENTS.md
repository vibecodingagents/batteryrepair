# Agent instructions — BatteryRepair.in

## Mission and sources of truth
Build the application defined in all 49 numbered specifications in `docs/` (01–49). Read all files before major changes. The roadmap defines order, and security constraints override convenience. `README.md` records assumptions. If a spec conflicts with the existing repo or provider documentation, record the conflict and propose a safe resolution in `DECISIONS.md`; do not silently change business requirements.

## Working protocol
- Inspect existing files, git status, package manager and lockfile first; preserve user changes. Do not assume a blank repo.
- Use maintained, mutually compatible stable packages; check official documentation for installed versions and integration requirements. Pin versions via lockfile. Do not invent API methods.
- Use strict TypeScript, Astro + React, Cloudflare D1/Drizzle migrations, Tailwind, accessible UI, server-side validation and tests. One application initially; modular domains. Favor simple, tested code over speculative microservices.
- Work in small vertical slices, run commands and tests, and update `BUILD-STATUS.md` with phase, completed work, test evidence, blockers, next step. Keep `DECISIONS.md` for new architectural decisions. Report failures accurately.
- Keep database migrations reproducible and forward-compatible. Never reset, drop or seed a production database. Use local development fixtures clearly tagged as demo. No real customer info in fixtures or logs.
- Every write has server-side identity, role, ownership, schema validation and transaction/idempotency where appropriate. D1 has no per-user row policy layer: enforce default-deny record and field authorization in every server repository and API. Never expose D1 bindings or Cloudflare account tokens, payment secrets or vendor customer details to unauthorized clients.
- Do not publish future location pages or index demo products. Do not invent verified vehicle specs, fitment, service capacity, safety qualifications, certifications, testimonials or prices. Unknown values remain null and visibly unknown. Public store is single-seller; vendors receive scoped leads only.
- Do not transfer lead PII without specific recorded authorization for the intended vendor referral. In-house service is the default. Vendor preview is redacted, contact data is released only on authorized acceptance of an active assignment. Never add bulk customer export for vendors.
- No live payment, external notification, production deployment or real lead sharing without operator approval and configured production credentials. Use sandbox adapters and feature flags first.
- Do not expose DIY high-voltage battery repair instructions. Implement safety warnings, technician verification and restricted SKU checkout.

## Definition of done
A feature is not complete until its UI, authorization, data integrity, error states and relevant automated tests work. Run lint, typecheck, unit/integration tests and the production build; run relevant E2E tests. Document untested integration paths and unresolved decisions. Do not claim a build passes if it has not run.

## Site-wide analytics requirements
Implement docs 16–21 across all public routes and business workflows. Use free-first GA4 Standard, GTM, Search Console, D1 and Recharts; optional Ads/Clarity remain disabled until approval. Instrument public page groups and funnel events from Phase 1. Preserve consent gating, sanitized payloads and no third-party tracking on private portals; record operational state transitions server-side. Never expose credentials, PII, vendor/customer contact, raw search terms or financial details to analytics providers. Use canonical DB revenue and lead metrics, not GA4. Do not automatically activate billing or paid services. Missing/stale data must be visible. Update tests and event coverage registry whenever adding a route or event. Docs 16–21 supersede earlier analytics examples where they conflict.

## Cloudflare platform constraints
Use docs 22–28 for Cloudflare deployment, R2, security, caching, scheduled jobs, budget and D1/Auth integrity. Do not introduce Supabase, Next.js or Vercel as runtime dependencies. Keep core domain records in one D1 database. Use conditional SQL, constraints and atomic D1 batch operations, not interactive transactions or row locks. Test Better Auth, Drizzle and Astro in workerd before implementing business features. No public D1 REST proxy. All portals must authorize every request, including direct object reads, downloads and exports.

## V4 extension constraints
Docs 29–49 are binding for authentication, communications, CRM, integrations, developer REST API, webhooks and MCP. Docs 29 and 44 control identity/assurance and external authorization; docs 40–49 control partner data access. Preserve the original service and store scope, canonical D1 records and named-vendor consent. SMS OTP, email OTP and optional Google login are customer methods; privileged roles require verified email/password and TOTP with no bypass. All provider connections, live notification channels, external referrals and MCP writes are disabled until individually approved. Implement read-only MCP first, then explicit human-approved writes only after tests; never give an agent raw SQL, secrets, unbounded exports or payment control. Planned connectors remain labelled planned until their actual sandbox contract passes. Use doc 13 phase gates and doc 49 tests. The $5/month target is a base hosting cost, not a guarantee of total operating expense.
