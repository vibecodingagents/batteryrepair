# 15 — QA, deployment and operations

## Test architecture
Unit tests for pure domain rules and validation, integration tests against isolated D1 in workerd with real migrations, session identities and server scope checks, E2E browser tests (e.g. Playwright) for public and private flows. Choose stable compatible versions and document actual setup. Synthetic fixtures only: two customers, two branches/staff, two unrelated vendors, approved/suspended vendors, consent granted/revoked/expired, published/draft regions/products, verified/unknown/rejected fitment, low-stock SKU. Never use real customer data in staging or screenshots.

Doc 13 owns release order and profiles; doc 60 owns the operator evidence/runbook. Test the implemented selected scope completely and prove future capabilities are disabled/inaccessible. A `PUBLIC-INQUIRY` release does not require all workshop/store/connector features built; a `BANGALORE-REPAIR` release must pass its minimal workshop, custody and after-sales journeys. Independent `VENDOR-REFERRALS` and `STORE-CHECKOUT` gates add their relevant tests before activation. Preserve the later test requirements without making unused providers prerequisites. Record `NOT-APPLICABLE` only with a genuine scope reason, never to disguise a failed active feature.

## Required coverage matrix
| Area | Test |
|---|---|
| Routes | Bangalore alias, parent-child mismatch, reserved root slug, inactive state/city/area 404, no draft sitemap entries |
| Responsive UX | 360px mobile, tablet, desktop; keyboard finder, filters, forms, focus, empty/error states |
| Catalogue | Duplicate import dry-run, invalid units/year, missing evidence, unverified fitment cannot publish as verified, no fake availability |
| Search | Exact SKU, model aliases, unknown variant, pagination, no unpublished/private hits |
| Intake | Valid/invalid PIN, unknown model, safety flags, guest abuse/rate limit, repeated submission idempotency, contact verification |
| Initial owner | Operator-only setup; correct environment/identity; pending enrollment has no privilege; concurrent consumption/replay/expiry fail; reviewed recovery and no setup reopening after restore |
| Customer privacy | Customer A cannot read B's booking/order/attachment; reference alone insufficient; expired signed URLs |
| Assisted guests | Phone-only inquiry works without OTP; explicit customer assent distinct from staff recorder; evidence mismatch, wrong branch, stale version, expired/replayed authorization fail; no generated customer session |
| Staff | Branch/job scoping, role change/suspension, invalid transitions, quote version mismatch, QA gate |
| Custody and after-sales | Docs 57–58 asset/serial and receipt identity, authorized handover, warranty/support ownership, disputed/duplicate case and approval/evidence handling |
| Vendor | A cannot read B, anonymous access denied, safe preview, named consent required, expired/revoked/suspended deny, contact release audited, closed preview redacted, no bulk export |
| Vendor race/SLA | Concurrent assign/accept, expiry worker idempotency, fallback queue, fresh consent before reassignment, sanitized notification |
| Commerce | Concurrent last stock, quote-only restrictions, changed price, non-deliverable PIN, restricted battery shipping, reservation expiry |
| Procurement | Doc 59 purchase/receiving records, stock movement idempotency, rejected/quarantined receipt and supplier evidence; no duplicate inventory source |
| Payments | Invalid signature, altered amount, duplicate/out-of-order event, late payment after reservation expiry, refund limit, reconciliation |
| SEO | Canonical redirects, metadata, index rules, sitemap, breadcrumbs, no private data in HTML/JSON-LD |
| Security | direct API and repository authorization, binding exposure, CSRF/origin, injection, XSS, upload validation, PII-free logs, client bundle secret scan |
| Uploads | Disabled UI and direct API deny while inquiry works; enabled scanner timeout/unknown/failed result cannot become ready; no staff override of failed validation |
| Recovery | Isolated restore plus D1/R2 integrity; post-snapshot revoked grants, withdrawn consent/deletion, payments and external deliveries reconciled before cutover; no blind replay |
| Operations | Independent alert delivery during app/email outage, stopped scheduler heartbeat, stale health data, backup age, approved usage thresholds and escalation owner |

## Standard local workflow
Provide actual repo scripts (names below are targets; adapt and document):
```bash
npm ci
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run test:e2e
npm run build
```
If repo uses pnpm/yarn, preserve it and use corresponding locked install. Add supported Wrangler local D1 migration and Workers preview/test commands in README after checking installed CLI docs. Test migrations from clean local DB and upgrade path. Do not run local reset commands against production. CI must fail on failing tests; do not mask with forced success. Record exact outputs and any tests skipped with reason.

## Environments and deployment
1. Local: isolated DB, synthetic seeds, mocked integrations, no real external effects.
2. Preview/staging: separate D1 databases, R2 buckets, auth secrets and Worker deployment, sandbox payment keys, test-only vendor accounts and notifications, protected/noindex. Verify production-like build and migration rehearsal. Never reuse production DB for previews.
3. Production: approved business/configuration, separate credentials, real DNS and HTTPS, least privilege, monitoring and backups, no demo seed. Default feature flags off until release checklist approved.

GitHub branch/PR review with CI and protected main. Cloudflare Workers deployment linked to repo using Wrangler or Workers Builds after explicit approval. Configure custom `batteryrepair.in` and chosen canonical www redirect through domain provider using current verified DNS instructions. Do not assume access or DNS record values. Use path-based portals initially; optional subdomains later with explicit auth/cookie review. Apply additive database migrations using controlled deployment process with backup/recovery plan; never auto-destruct on deploy. Rollback previous app deployment only if schema compatible; otherwise tested forward fix. Confirm domain, HTTPS, redirects, auth callback URLs, payment webhook URL/signature, scheduler authorization and outbox. Run production smoke with non-sensitive approved test account; do not generate live charges or real referrals just to test.

## Observability and maintenance
Metrics: request error rate/latency, public search performance, failed DB operations, queue age/dead letters, overdue leads/jobs, stock reservation errors, payment reconciliation anomalies, vendor contact reveal denials and suspicious access. Logs have request IDs and sanitized event IDs, not contact details. Use doc 60's health/incident procedure with named primary/backup owners, approved thresholds and independent alert receipt; an in-app counter is insufficient when the app is down. Keep audit access restricted and stale/missing metrics explicit.

Record approved backup retention, recovery objectives, cadence and independent destination using actual plan capabilities; retain measured restore evidence. Restore starts isolated with external effects disabled outside the restored database. Reconcile current revocations/deletions, custody, stock, financial events and uncertain sends before reopening capabilities. Follow doc 60 rather than treating application rollback or D1 Time Travel as complete incident recovery. Schedule expiry/reconciliation jobs using approved infrastructure, scheduled handler and D1 lease/conditional claims against duplicate workers. Monitor costs and resource limits; no estimated costs asserted here. Review dependencies, memberships, vendors, catalogue evidence, consent/retention and coverage on an owner-approved schedule.

## Release report format
Commit SHA, migrations applied, environment, selected profile and doc 13 gate IDs, desired/effective flags, test results, browser/device checks, known defects, verified catalogue/location counts, signoffs, external integration state, recovery/rollback evidence and named support/technical owners. Link to the private operating record in doc 60; do not put secrets or private customer evidence in repository files. Block the affected launch with unresolved high-risk access/safety issues, mandatory `UNSET` decisions or missing relevant business approvals. Deployment is a separate explicitly approved action, not implied by successful local build.

## Analytics acceptance tests (v3)
For enabled route groups and analytics capabilities, test consent default/withdrawal, network requests on public/private navigation, sanitized query/referrer/form values, event deduplication, successful vs failed lead/purchase, authoritative refund/revenue reconciliation, date/timezone and cohort semantics, missing COGS, cross-vendor/branch report and cache isolation, provider no credentials/empty/stale/quota failure, export injection and no production fixture leakage. Test GA4/GSC with authorized staging/test credentials only after approval; record untested integrations. Verify scheduler capabilities before enabling cadence; cache and throttle to fit approved plan. Future advanced BI remains gated by doc 13; its absence cannot permit PII leakage or tracking without consent. No paid API/billing activation. Docs 16–21 contain precise requirements.

## V4 integration acceptance
Docs 49–50 expand the test matrix for launch authentication/settings, guest ownership, optional future OTP and privileged MFA, CRM pipeline races, vendor connector scope, REST/OpenAPI, OAuth/API keys, webhooks, sync, notifications and MCP. Mock providers in CI; actual supported runtime and provider sandbox before enabling each flag. Test all supported login paths against privileged direct API bypass. Release independently; untested adapters remain planned. Stage separate MCP OAuth issuer/audience and sandbox data. Never require live provider credentials to run local tests.

## V4.2 monetization test gates
Use fake provider/creative fixtures; assert zero actual ad requests during CI, staging, excluded routes, disabled/unconfigured/paused states and missing consent. Test content revision, cache, provider readiness, authorization, atomic concurrent saves, viewport/cap and consent withdrawal, unfilled ads, sponsor date/approval, affiliate disclosure and report reconciliation. No live ad clicks or synthetic traffic. Core release requires off-state tests only; later monetization release requires publisher/program/contract approvals, separate owner approval and rollback procedure. Docs 51–56.
