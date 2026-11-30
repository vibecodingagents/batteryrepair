# BatteryRepair.in — AI coding agent build kit

**Version:** 4.3 | **Purpose:** Implementation specifications, not an existing application.

Build a first-party EV battery repair and replacement website, a vehicle-specific battery/spare-parts store, internal repair operations, and a private lead-sharing portal for approved vendors. Launch in Bangalore (Bengaluru), Karnataka; support future expansion across India without changing the URL or database architecture.

## Start here

1. Extract this ZIP into the root of a new private Git repository (or copy into your existing repository without overwriting its code or instructions blindly).
2. Open the repository in Claude Code or a GPT-powered coding agent that has repository and terminal access. `CLAUDE.md` and `AGENTS.md` are the respective project instructions; both are useful to any agent.
3. Send the contents of `START-HERE.md` as the first prompt. Ask the agent to inspect the repository, select the release profile in `docs/13-implementation-roadmap.md`, read the root instructions plus docs 60–61, and then read every specification relevant to the current slice and its dependencies. The complete roadmap remains in scope.
4. Create development and staging environments before configuring production services. Never paste secret API keys into chat or commit them.
5. Review and test each milestone before allowing live payments, vendor lead sharing or public production deployment.

## File index

| File | Scope |
|---|---|
| `AGENTS.md` | Canonical coding-agent instructions and non-negotiable constraints |
| `CLAUDE.md` | Claude Code entry instructions |
| `START-HERE.md` | Copy-ready implementation kickoff prompt |
| `docs/01-product-requirements.md` | Business model, scope, users and acceptance criteria |
| `docs/02-site-architecture.md` | URL hierarchy, location routes, navigation and sitemap |
| `docs/03-ui-ux-design.md` | Design system, public page templates and responsive UX |
| `docs/04-technical-architecture.md` | Astro, React, Cloudflare Workers, D1 and integrations |
| `docs/05-database-schema.md` | Relational schema, indexes, constraints and tenancy |
| `docs/06-vehicle-catalogue.md` | Vehicle model/variant import, battery data and verified fitment |
| `docs/07-search-and-commerce.md` | Finder, product search, checkout, stock and order lifecycle |
| `docs/08-repair-workflow.md` | Repair intake, diagnostics, quotations, technician jobs and warranty |
| `docs/09-admin-and-staff.md` | Admin, technician and customer screens and permissions |
| `docs/10-vendor-lead-portal.md` | Private vendor portal, lead qualification, routing and privacy |
| `docs/11-api-contracts.md` | API boundaries, payloads, authorization and idempotency |
| `docs/12-seo-content.md` | Local SEO, dynamic pages, indexing, structured data and analytics |
| `docs/13-implementation-roadmap.md` | Build order, milestone acceptance and release gates |
| `docs/14-security-compliance.md` | Security, privacy, EV safety and compliance launch checks |
| `docs/15-testing-deployment.md` | Automated tests, CI, environments, operations and rollback |
| `docs/16-analytics-dashboard.md` | Full-site coverage, admin BI reports, dashboard UI and permissions |
| `docs/17-analytics-database.md` | Reporting schema, KPI definitions, cache and analytics API |
| `docs/18-ga4-gtm-tracking.md` | Public site tracking, event register, consent and Google API |
| `docs/19-seo-analytics.md` | Search Console reports and synchronization |
| `docs/20-vendor-performance-analytics.md` | Lead routing, vendor SLA, conversion and optional fee reports |
| `docs/21-marketing-attribution.md` | Attribution, optional Ads/Clarity, site health and cost guardrails |
| `docs/22-cloudflare-deployment.md` | Astro adapter, Workers, Wrangler and GitHub CI |
| `docs/23-cloudflare-r2-storage.md` | Public assets, private attachments and uploads |
| `docs/24-cloudflare-security.md` | WAF, Turnstile, session and authorization gates |
| `docs/25-caching-performance.md` | Static/SSR routes, cache invalidation and search performance |
| `docs/26-cloudflare-cron-jobs.md` | Scheduled tasks, outbox, analytics sync |
| `docs/27-cost-optimization.md` | $5 base hosting target, quotas and usage alerts |
| `docs/28-d1-drizzle-better-auth.md` | SQLite schema, auth, atomic writes and migration escape hatch |

| `docs/29-authentication-login.md` | Authentication, registration and identity lifecycle |
| `docs/30-sms-otp-msg91.md` | Mobile OTP and MSG91 SMS delivery |
| `docs/31-email-resend.md` | Resend email, email OTP and password recovery |
| `docs/32-notification-system.md` | Transactional, in-app and optional marketing notifications |
| `docs/33-crm-system.md` | Custom CRM architecture and lifecycle |
| `docs/34-crm-sales-pipeline.md` | Sales pipeline, opportunities and quotations |
| `docs/35-crm-automation.md` | CRM automation, routing, tasks and SLA |
| `docs/36-crm-communications.md` | CRM communication history, messaging and call logs |
| `docs/37-crm-customer-management.md` | Customer, company and relationship management |
| `docs/38-crm-reports.md` | CRM analytics, forecasting and performance |
| `docs/39-crm-campaign-management.md` | Campaign management and permission-based segmentation |
| `docs/40-crm-integrations.md` | External CRM connector architecture and rollout |
| `docs/41-developer-api.md` | Versioned partner REST API and OpenAPI |
| `docs/42-webhook-system.md` | Incoming and outgoing webhooks |
| `docs/43-mcp-server.md` | BatteryRepair.in remote Model Context Protocol server |
| `docs/44-oauth-api-security.md` | API, OAuth and integration security |
| `docs/45-automation-integrations.md` | Zapier, Make, n8n and custom workflow integrations |
| `docs/46-integration-marketplace.md` | Admin and vendor integration settings |
| `docs/47-data-sync-engine.md` | CRM synchronization, field mapping and reconciliation |
| `docs/48-developer-portal.md` | Developer portal, sandbox and documentation |
| `docs/49-integration-testing.md` | Integration testing, release gates and operations |
| `docs/50-authentication-settings.md` | Admin feature flags, provider readiness, guest flows and rollout gates |
| `docs/51-adsense-integration.md` | Optional AdSense, publisher approval, ads.txt and consent |
| `docs/52-monetization-settings.md` | Admin monetization controls, readiness, permissions and policy |
| `docs/53-ad-placement-management.md` | Content allowlist, locked exclusions and banner placements |
| `docs/54-advertising-analytics.md` | Publisher earnings, RPM, reporting sync and conversion guardrails |
| `docs/55-direct-advertising.md` | Direct sponsor campaign and banner management |
| `docs/56-affiliate-monetization.md` | Disclosed affiliate links and commission reconciliation |
| `docs/57-battery-assets-and-custody.md` | Individual battery identity, intake, custody, handover and disposition |
| `docs/58-warranty-returns-and-support.md` | Canonical after-sales cases, warranty/return assessment and complaints |
| `docs/59-supplier-receiving-and-costs.md` | Supplier receipts, holds, provenance, verified costs and supplier returns |
| `docs/60-launch-readiness-and-operations.md` | Actual owner inputs, operational alerts, recovery and launch evidence |
| `docs/61-feature-expansion-and-capabilities.md` | Future capability registry, geographic/module growth and versioned contracts |

## Decisions made as defaults

- First-party repair and retail brand, with an optional, private approved-vendor referral channel; no public third-party marketplace, paid lead auction or vendor product storefront.
- Bangalore is the only proposed initial service market. Specific service areas, business details, repair capabilities, inventory and supplier relationships are unverified. Start with unpublished draft records and explicit readiness flags.
- Use `bangalore` in canonical location URLs, support `bengaluru` as an alias. Use lowercase hyphenated paths, no trailing slash except `/`.
- Use one Astro + React app with path-based portals and a developer portal initially; optionally map `admin`, `staff` and `vendors` subdomains later. Shared database, strict role and record-level isolation.
- INR; prices stored in integer paise. Start in quote-first mode for uncertain fitment and high-risk products; payment and lead-sharing integrations are disabled until configured and approved.
- No assumption that a model is serviceable, a replacement pack is available, or two variants have compatible parts. No invented reviews, specs, prices, addresses or operational claims.

This kit is a blueprint. It does not include working source code, a verified full Indian EV catalogue, actual vendor contracts, or legal approval. These are implementation and operating prerequisites.

## Site-wide analytics
The complete kit now contains 65 Markdown files (4 root files and 61 specifications). Track the entire public website, including location pages, model pages, search, parts, repair bookings and commerce. Private portals are measured by authorized server-side business events, not third-party session recording. GA4 Standard, GTM, Search Console, DB reporting and Recharts are the launch stack; optional Ads and Clarity are disabled pending configuration and review. No Google credentials, verified live data or production configuration is included. Hosting/database/scheduler and ad costs are separate from analytics software. Docs 16–21 are the current analytics contract and supersede earlier event names/examples.

## Infrastructure decision
The approved target is Astro + React + TypeScript, Cloudflare Workers Paid, D1 (SQLite), Drizzle ORM, Better Auth, R2, optional KV, Turnstile and Cron Triggers. No Supabase subscription is required. All public URLs and business requirements are retained. Start with a single transactional D1 database per environment, private server bindings, and explicit application authorization. Phase 0 must prove the supported runtime and auth adapter before building the portals. $5/month is a base target, not a spending cap; email, payment, messaging, storage and overages are separate.

## V4 additions and implementation boundaries
- Customer launch: email/password, verified Google OAuth, email verification link, password reset, guest booking and eligible guest checkout. Email OTP, mobile SMS OTP and WhatsApp OTP are deferred and disabled by default. Resend supports verification/recovery/transactional email; MSG91 is not required for launch. Invite-only privileged accounts require verified email/password + TOTP. Doc 50 defines settings and activation gates.
- Custom CRM: opportunities, pipeline, task automation, communication timeline, customer and fleet profiles, scoped reporting, optional consent-based campaigns.
- Developer portal: scoped REST/OpenAPI, signed webhooks, OAuth/API keys, integration settings, modular synchronization and authenticated MCP. P1 connectors: Zoho CRM, HubSpot, LeadSquared, Freshsales and custom API/webhooks. Remaining providers are later backlog, not already supported. MCP is read-only first; any allowed write must be explicitly approved by an authorized human.
- Defaults: one core D1 database per environment, first-party service/store, named-vendor referral consent, one active exclusive assignment per lead, no public vendor marketplace. No customer-data disclosure or paid feature activation by default. $5/month Workers base target excludes SMS, email/WhatsApp overages, provider plans, payment fees, taxes and other usage.
- All 32 V3 files are retained with applicable corrections and V4 cross-references. The 21 new documents (29–49) are specifications, not implemented code. Prior phase requirements remain unless explicitly superseded by docs 29–50; doc 13 controls build order and release gates. Doc 50 overrides previous OTP launch requirements. Provider compatibility, real credentials, verified inventory/service data and independent production security review remain prerequisites.

## V4.1 launch authentication decision
All 53 V4 files are retained and harmonized; doc 50 is new. Build `/admin/settings/authentication` in the foundation phase. Launch policy enables email/password, Google (once configured), email verification links, password reset and guest booking/eligible checkout. SMS, email and WhatsApp OTP are future options and must not block launch. No live sends, external OAuth traffic or public checkout until provider/environment readiness and operator release approval. Keep privileged TOTP, verified email, authorization, Turnstile and recovery security mandatory. There is no working application in this archive.

## V4.2 optional monetization decision
All 54 V4.1 files are retained; docs 51–56 add AdSense, admin monetization settings, manual content-only placements, earnings reports, direct sponsored banners and affiliate monetization. Build `/admin/settings/monetization` and the server-side policy gate early; Google AdSense, direct sponsorships, affiliate links and reporting are independent and disabled by default. No Google publisher account, live ads or affiliate agreements are required at launch. Hard-exclude transactional, service-intent, search, product, login and private routes. Use current provider approval and consent checks before any ads; preserve original service/commerce priorities. Manual placements first, max two per eligible article, with Auto ads, sticky and interstitial formats deferred. Doc 52 is the binding monetization policy; doc 50 remains the binding authentication policy. Advertising revenue is supplemental, uncertain and separate from Google Ads acquisition spend. The $5/month base infrastructure target is unchanged, not a total-cost cap. This kit contains specifications, not implemented or deployed integrations.


## V4.3 — Launch, workshop operations and future expansion
All 60 V4.2 files are retained and cross-updated where required; five new specifications (57–61) make this a 65-file Markdown kit. No application code, production data, credentials or completed runtime tests are included.

### What changed
- Individual physical battery records: intake condition, accessories, custody, safe handover, installed/removed unit links and owner-authorized disposition. Private serials/QR destinations never become public tracking credentials.
- One after-sales CRM case system for warranty, returns, complaints and rework, with accountable staff, exact terms, reviewed remedies and separate finance/stock actions.
- Supplier receiving and cost capture: reviewed receipts, accepted/held/rejected quantities, traceable cost evidence, corrections and supplier returns, reusing existing inventory and reporting records.
- First-owner setup and recovery, plus a complete reviewed assisted path for phone-only guests. SMS/email/WhatsApp OTP launch defaults remain OFF; all 11 doc 50 launch-default rows are preserved.
- Ongoing catalogue evidence review, affected-item holds, actual business-profile maintenance and a compact first dashboard. Canonical metric IDs distinguish contact attempts, meaningful responses, assignment clocks and booking/opportunity quote rates.
- Unique roadmap gate IDs replace the ambiguous reused 7A/7B names. Operational checklists cover actual business inputs, independent alerts, supported uploads, retention and tested recovery.
- Future expansion is an explicit requirement: reusable location/branch/category data, stable identities, capability dependencies, supported API/event/schema evolution, later languages/mobile clients and measured infrastructure growth. Deferred features remain Planned and fully represented in the roadmap.

### First release and expansion
The recommended first complete repair profile is **BANGALORE-REPAIR**. **PUBLIC-INQUIRY** is an earlier limited option. **VENDOR-REFERRALS** and **STORE-CHECKOUT** activate independently after their relevant readiness and tests. Full BI, each CRM connector, partner API/webhooks, MCP, additional OTP channels and monetization remain separately gated future releases. No requirement to wait for all integrations or a complete national catalogue before a useful local release; no unfinished feature may be labelled working.

### Decisions preserved
Astro + React + Cloudflare Workers/D1/Drizzle/Better Auth/R2 remains the approved architecture. Supabase is not required. Keep the Karnataka/Bangalore URL hierarchy, single-seller store, private approved-vendor referrals and no-OTP launch. Privileged email verification/TOTP, record authorization, named-vendor consent, stock/fitment/safety and payment checks remain mandatory. All monetization serving/reporting channels remain off initially. The $5/month infrastructure amount remains a base hosting target, not a full bill or a guarantee at future scale.

### Sources of truth and reading order
1. Read AGENTS.md, this index, START-HERE.md and doc 13 for the selected release profile and exact gate.
2. Read doc 60 for actual business/operating inputs and doc 61 for expansion boundaries.
3. Read domain specifications for the current slice and its dependencies. Doc 50 controls authentication/guest assistance, 52 monetization policy, 17 metrics, 06 catalogue evidence, and 57–59 operating records. Doc 05 is the logical schema map, with detailed extension contracts in their owning documents.
4. Update BUILD-STATUS.md with actual evidence and deferred capabilities; record resolved decisions in DECISIONS.md. Existing code and user instructions must be preserved. Unresolved provider/business readiness blocks the relevant live feature, while safe local implementation can continue.

### Package validation
The assembled archive must contain all four root instructions plus each specification 01–61 exactly once. Validate file references, fence structure, unique gate IDs, preserved authentication/monetization defaults and archive/source byte agreement. These checks validate the documentation package only; application build, runtime, security, restore and provider tests must be performed during implementation and must never be inferred from this ZIP.

## Local development (implemented — Phase 0)

The application code now lives alongside these specifications. Current progress, evidence and blockers are in `BUILD-STATUS.md`; architectural decisions in `DECISIONS.md`.

Requirements: Node.js ≥ 22.12 and npm (lockfile committed). Everything runs locally in Cloudflare's `workerd` via Wrangler/Miniflare; no Cloudflare account, remote resource or credential is needed or used.

```bash
npm ci
cp .dev.vars.example .dev.vars   # then set a random local BETTER_AUTH_SECRET (openssl rand -base64 32)
npm run db:migrate:local          # apply migrations to the local D1 (.wrangler/state)
npm run db:seed:local             # SYNTHETIC demo users + DRAFT regions (local only; refuses --remote)
npm run dev                       # http://localhost:4321
```

| Command | Purpose |
|---|---|
| `npm run lint` / `npm run format:check` | ESLint (incl. no-SQL-interpolation rule) / Prettier |
| `npm run typecheck` | `astro check` + `tsc --noEmit` (strictest) |
| `npm run test:unit` | Pure domain/security/analytics unit tests (Node) |
| `npm run test:integration` | Tests inside workerd with real D1/R2 bindings and real migrations (auth + TOTP, authz, guarded batches, R2, job leases) |
| `npm run build` | Production build (`dist/server` Worker + `dist/client` assets) |
| `npm run test:e2e` | Playwright (360px mobile + desktop) against the BUILT Worker in `wrangler dev`, with an isolated freshly-seeded D1 |
| `npm run db:reset:local` | Wipe local Miniflare state and re-apply migrations (local only) |
| `npm run db:generate` | Generate a reviewed migration from `src/db/schema.ts` (Drizzle generates; Wrangler applies) |
| `npm run jobs:dev` | Run the scheduled-jobs Worker locally (`/__scheduled` test endpoint) |
| `npm run owner:grant:local -- --email=<owner email>` | Create the one-time first-owner setup grant in the LOCAL database (doc 29) |

Demo sign-in (local only): `admin@demo.batteryrepair.test`, `customer.a@demo.batteryrepair.test`, etc. — password printed by the seed script. The admin must enroll an authenticator (TOTP) on first sign-in and verify TOTP on every new session.

Authentication (doc 50): customer email/password with verification link and password reset is effective locally through synthetic adapters; Google appears only when `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are configured and approved; all OTP methods are Planned and off. Security admins manage the policy at `/admin/settings/authentication`. Locally, verification/reset emails are captured in memory and never logged or shown in a UI; to verify a locally registered account, run `npx wrangler d1 execute DB --local --command "UPDATE user SET email_verified = 1 WHERE email = '<email>'"`. First-owner setup: create the grant with `npm run owner:grant:local`, register at `/register?next=/setup`, verify, enroll the authenticator at `/mfa`, then activate at `/setup`.

Adding dependencies: use `npx npm@11 install <pkg>` (npm 10.9 has an arborist bug with this dependency graph; `npm ci` works on either). Staging/production Wrangler environments are intentionally not defined until resources are approved (see `DECISIONS.md`). Never run migrations, seeds or deploys against remote resources without operator approval.
