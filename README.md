# BatteryRepair.in — AI coding agent build kit

**Version:** 4.0 | **Purpose:** Implementation specifications, not an existing application.

Build a first-party EV battery repair and replacement website, a vehicle-specific battery/spare-parts store, internal repair operations, and a private lead-sharing portal for approved vendors. Launch in Bangalore (Bengaluru), Karnataka; support future expansion across India without changing the URL or database architecture.

## Start here

1. Extract this ZIP into the root of a new private Git repository (or copy into your existing repository without overwriting its code or instructions blindly).
2. Open the repository in Claude Code or a GPT-powered coding agent that has repository and terminal access. `CLAUDE.md` and `AGENTS.md` are the respective project instructions; both are useful to any agent.
3. Send the contents of `START-HERE.md` as the first prompt. Ask the agent to inspect the repository, read all specifications, and execute the phase gates in `docs/13-implementation-roadmap.md`.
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

## Decisions made as defaults

- First-party repair and retail brand, with an optional, private approved-vendor referral channel; no public third-party marketplace, paid lead auction or vendor product storefront.
- Bangalore is the only proposed initial service market. Specific service areas, business details, repair capabilities, inventory and supplier relationships are unverified. Start with unpublished draft records and explicit readiness flags.
- Use `bangalore` in canonical location URLs, support `bengaluru` as an alias. Use lowercase hyphenated paths, no trailing slash except `/`.
- Use one Astro + React app with path-based portals and a developer portal initially; optionally map `admin`, `staff` and `vendors` subdomains later. Shared database, strict role and record-level isolation.
- INR; prices stored in integer paise. Start in quote-first mode for uncertain fitment and high-risk products; payment and lead-sharing integrations are disabled until configured and approved.
- No assumption that a model is serviceable, a replacement pack is available, or two variants have compatible parts. No invented reviews, specs, prices, addresses or operational claims.

This kit is a blueprint. It does not include working source code, a verified full Indian EV catalogue, actual vendor contracts, or legal approval. These are implementation and operating prerequisites.

## Site-wide analytics
The complete kit now contains 53 Markdown files (4 root files and 49 specifications). Track the entire public website, including location pages, model pages, search, parts, repair bookings and commerce. Private portals are measured by authorized server-side business events, not third-party session recording. GA4 Standard, GTM, Search Console, DB reporting and Recharts are the launch stack; optional Ads and Clarity are disabled pending configuration and review. No Google credentials, verified live data or production configuration is included. Hosting/database/scheduler and ad costs are separate from analytics software. Docs 16–21 are the current analytics contract and supersede earlier event names/examples.

## Infrastructure decision
The approved target is Astro + React + TypeScript, Cloudflare Workers Paid, D1 (SQLite), Drizzle ORM, Better Auth, R2, optional KV, Turnstile and Cron Triggers. No Supabase subscription is required. All public URLs and business requirements are retained. Start with a single transactional D1 database per environment, private server bindings, and explicit application authorization. Phase 0 must prove the supported runtime and auth adapter before building the portals. $5/month is a base target, not a spending cap; email, payment, messaging, storage and overages are separate.

## V4 additions and implementation boundaries
- Customer authentication: phone SMS OTP, email OTP, email/password and optional Google; invite-only privileged accounts with email/password + TOTP. MSG91 and Resend require configured accounts; WhatsApp is optional. Verify provider plans, templates and rules before live traffic.
- Custom CRM: opportunities, pipeline, task automation, communication timeline, customer and fleet profiles, scoped reporting, optional consent-based campaigns.
- Developer portal: scoped REST/OpenAPI, signed webhooks, OAuth/API keys, integration settings, modular synchronization and authenticated MCP. P1 connectors: Zoho CRM, HubSpot, LeadSquared, Freshsales and custom API/webhooks. Remaining providers are later backlog, not already supported. MCP is read-only first; any allowed write must be explicitly approved by an authorized human.
- Defaults: one core D1 database per environment, first-party service/store, named-vendor referral consent, one active exclusive assignment per lead, no public vendor marketplace. No customer-data disclosure or paid feature activation by default. $5/month Workers base target excludes SMS, email/WhatsApp overages, provider plans, payment fees, taxes and other usage.
- All 32 V3 files are retained with applicable corrections and V4 cross-references. The 21 new documents (29–49) are specifications, not implemented code. Prior phase requirements remain unless explicitly superseded by docs 29–49; doc 13 controls build order and release gates. Provider compatibility, real credentials, verified inventory/service data and independent production security review remain prerequisites.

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

Demo sign-in (local only): `admin@demo.batteryrepair.test`, `customer.a@demo.batteryrepair.test`, etc. — password printed by the seed script. The admin must enroll an authenticator (TOTP) on first sign-in and verify TOTP on every new session.

Adding dependencies: use `npx npm@11 install <pkg>` (npm 10.9 has an arborist bug with this dependency graph; `npm ci` works on either). Staging/production Wrangler environments are intentionally not defined until resources are approved (see `DECISIONS.md`). Never run migrations, seeds or deploys against remote resources without operator approval.
