# 13 — Implementation roadmap and release gates

## Rule
Build one tested vertical slice at a time. Mark each item complete only with evidence in `BUILD-STATUS.md`. Keep dependencies and decisions in `DECISIONS.md`. All live side effects disabled until owner approves. Priorities are proposals; adjust after existing repository review, without dropping vendor or safety requirements.

## Phase 0 — Foundation
- [ ] Inspect repo; preserve existing work; initialize/align package manager, lockfile, strict TS, lint/format, Astro + React with official Cloudflare adapter, shared UI and env validation.
- [ ] Set up Wrangler local D1, reviewed Drizzle SQLite migrations, Better Auth schema and server-only scoped repositories; pass the runtime/auth/atomic-batch/R2/scheduler spike in docs 22–28; seed synthetic identity and region fixtures.
- [ ] Add CI for lint, typecheck, unit tests, build, DB policy tests. Create README setup instructions, status and decisions.
- [ ] Establish safe logging, request IDs, error pages, feature flags, no-store authenticated responses.
- [ ] Create analytics capability model, optional-consent design, provider interfaces, cost guards, event registry and local synthetic report fixtures (docs 16–21).
**Gate:** reproducible local install, migration/seed, test and build; no real secrets/PII; anon cannot read private tables.

## Phase 1 — Public website and catalogue foundation
- [ ] Responsive header/home, repair hub, location selection, state/city/area routes, category/brand/model/variant routes, battery/spare-part listings, product template, finder and search.
- [ ] Catalogue and coverage schema, seed draft Karnataka/Bangalore and nine proposed areas, synthetic products/vehicles for local demo. Explicit published demo flags isolated from production.
- [ ] Admin login and basic draft catalogue/coverage editing, safe public DTOs, route validation, alias handling, metadata and sitemap.
- [ ] Search and fitment unknown/verified/rejected demo behavior; quote-only restrictions.
- [ ] Implement public route coverage, consent-gated GA4/GTM adapter, safe search/finder events, initial analytics UI with unconfigured provider states; test no third-party tags on private roots.
**Gate:** functional data-backed responsive browsing, no hardcoded duplicate location pages, missing/unpublished location 404, no unverified public fitment or leaked data, mobile E2E smoke tests.

## Phase 2 — Intake, customer and admin lead CRM
- [ ] Quote and repair request forms, location/safety eligibility, idempotency, contact verification, private uploads, consent evidence, lead/contact split.
- [ ] Customer auth/account, own requests, admin scoped lead inbox, qualification, dedup review, audit and SLA.
- [ ] In-house booking and appointment confirmation, notification outbox with mock delivery.
- [ ] Add canonical lead/booking metrics and consented attribution; deduplicate success events.
**Gate:** guest inquiry creates one canonical lead; contact ownership verified before tracking; cross-account access denied; no external forwarding; errors handled.

## Phase 3 — Private vendor lead portal (required before enabling referrals)
- [ ] Vendor onboarding, approval, category/city/area capability, membership, capacity, admin routing candidate list.
- [ ] Named-vendor consent, exclusive offer and accept/decline, separately audited contact reveal, follow-ups/outcomes and expiry/revocation.
- [ ] Vendor dashboards, admin SLA reporting, safe notifications, consent withdrawal, suspension and reassignment safeguards.
- [ ] Implement doc 20 vendor performance reports with verified vs reported outcome separation and scoped isolation.
**Gate:** test Vendor A/B isolation at API/DB, redacted preview, named consent enforcement, race and revocation tests; operator approves actual agreements, privacy notices, vendor verification before flag enabled.

## Phase 4 — Workshop and staff operations
- [ ] Technician portal, job assignment and scope, diagnostics, quote versions, customer approval, parts requests and stock movement, quality signoff, completion and warranty.
- [ ] Internal/customer event separation, safety hold, audit and escalation.
- [ ] Add repair and staff workload/quality metrics from committed business transitions.
**Gate:** end-to-end repair workflow with approval and QA; forbidden transitions and cross-branch access denied; technical/safety policy reviewed by qualified personnel.

## Phase 5 — Store and payments
- [ ] Complete product import/publish workflow, exact fitment review, warehouse inventory, stock reservations, cart, shipping eligibility, checkout.
- [ ] Sandbox payment order/webhook/reconciliation, returns/refunds, invoices and warranty. Quote-only and installation-only rules enforced across APIs.
- [ ] Implement purchase/refund tracking, inventory, finance and product reports; reconcile amounts with DB and show missing cost coverage.
**Gate:** concurrent stock, payment replay/late-payment, price tampering, restricted shipping, rejected fitment tests pass. Operator approves supplier inventory, actual pricing, tax configuration, policies and carrier/battery restrictions; live payment flag remains off until approved.

## Phase 6 — SEO, operations and release
- [ ] Verified production catalogue and service coverage, real business/contact/policy content, indexing validation, performance/accessibility, analytics privacy, rate limits, backup and recovery.
- [ ] Complete GA4/GSC read-only sync and cached dashboards; validate all route/event coverage, consent/no-PII tests, data reconciliation, stale/quota handling and role isolation. Optional Ads/Clarity disabled unless approved; no paid analytics activation.
- [ ] Security review, server-side authorization and vendor isolation tests, MFA for privileged users, operational handover, notification dry-run, disaster recovery exercise.
- [ ] Staging UAT by admin, customer, technician and vendor test accounts. Confirm production config/DNS, environment segregation and rollback. Production deploy only after approval.
**Gate:** launch checklist in docs 14–15 signed off, no demo data in production, no open high-severity security/safety bugs. Bangalore only when actual coverage is verified. Checkout/referrals can remain disabled for phased launch.

## Phase 7 — Growth (post-launch)
Add Karnataka cities then further states via admin data, not source-code copies; expand reviewed model/SKU catalogue, approved vendors and fleet services. Consider auto-routing, additional warehouses, dedicated search and Expo mobile apps only based on actual demand. Vendor billing/commission requires separate approved terms, privacy/tax design and testing. No automatic nationwide claims.

## Status template
```markdown
# Build status
- Current phase:
- Completed with evidence:
- Files/migrations changed:
- Commands run and exact pass/fail summary:
- Manual review / screenshots:
- Known defects and security risks:
- Blockers and owner decisions needed:
- Feature flags (local/staging/production):
- Next step:
```

## Cloudflare foundation gate
Phase 0 additional V3 release gate: prove Cloudflare adapter production-like preview, D1 local/staging migrations, Better Auth sign-in and privileged MFA, two-vendor isolation, atomic concurrent last-stock/lead assignment tests, private R2 download and scheduled Worker lease. Production requires tested recovery, cost alerts and verified environment isolation. Docs 22–28 are mandatory.

## V4 required phase additions and optional integration sequence
These extend phases 0–7 above. Core launch does not require all integrations; every feature flag has its own release gate. Do not postpone privacy or auth enforcement until the end.

| Gate | Deliverable / dependency | Acceptance |
|---|---|---|
| 0A (before Phase 1) | Doc 29–31 auth/runtime spike: mobile/email OTP sandbox, privileged MFA and account linking; configure flags | OTP expiry/replay/rate/race, no privileged bypass, supported Workers build; unproven methods off |
| 2A (with Phase 2) | CRM core, contacts, qualification, tasks, pipeline and inbox (33–38) | Canonical leads, audited transitions, scope, synthetic end-to-end follow-up |
| 3A (with Phase 3) | Vendor scope and named consent, notification framework (32), redacted vendor alerts | Consent revoke/expiry, race and cross-vendor tests, no live PII transfer |
| 4A/5A (with Phases 4–5) | Communications and timeline, order/repair events, CRM reports | Verified outcomes, distinct payment and opportunity metrics, delivery failure recovery |
| 6A (before core launch) | Auth/notification provider config, actual business review, analytics and full doc 49 core tests | Approved sender/domain, test environment, explicit channel approval; otherwise affected features remain off |
| 7A (optional after core) | Partner REST/OpenAPI, credential grants, signed webhooks, developer portal (41–44, 48) | Sandbox contract, object/field scope, replay/SSRF/rate limits, revocation |
| 7B (optional) | Connector registry, field mapping and sync (40, 46–47); Zoho, HubSpot, LeadSquared, Freshsales, custom webhook/API one at a time | Actual provider sandbox, consent checks, reconciliation, individual approvals |
| 7C (optional) | Zapier/Make/n8n recipes (45), permission-based campaigns (39) | Consent/suppression, budget, dry run, no unauthorized external sends |
| 7D (optional) | Authenticated read-only MCP (43), compatible client tests (49) | Scoped reads only, OAuth, tool schema and prompt-injection tests; no sensitive data |
| 7E (optional) | Approved limited MCP writes, remaining P2/P3 connectors based on demand | Exact human approval, one-time execution, reauthorization, provider-specific tests |

All new modules must pass doc 49 relevant tests. Core launch may precede optional provider integration and MCP; no untested features labelled complete. Update `BUILD-STATUS.md` and `DECISIONS.md` with actual test evidence, costs and approved flags. The proposed technology defaults are not proof of deployability.
