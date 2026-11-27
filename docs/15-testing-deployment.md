# 15 — QA, deployment and operations

## Test architecture
Unit tests for pure domain rules and validation, integration tests against isolated D1 in workerd with real migrations, session identities and server scope checks, E2E browser tests (e.g. Playwright) for public and private flows. Choose stable compatible versions and document actual setup. Synthetic fixtures only: two customers, two branches/staff, two unrelated vendors, approved/suspended vendors, consent granted/revoked/expired, published/draft regions/products, verified/unknown/rejected fitment, low-stock SKU. Never use real customer data in staging or screenshots.

## Required coverage matrix
| Area | Test |
|---|---|
| Routes | Bangalore alias, parent-child mismatch, reserved root slug, inactive state/city/area 404, no draft sitemap entries |
| Responsive UX | 360px mobile, tablet, desktop; keyboard finder, filters, forms, focus, empty/error states |
| Catalogue | Duplicate import dry-run, invalid units/year, missing evidence, unverified fitment cannot publish as verified, no fake availability |
| Search | Exact SKU, model aliases, unknown variant, pagination, no unpublished/private hits |
| Intake | Valid/invalid PIN, unknown model, safety flags, guest abuse/rate limit, repeated submission idempotency, contact verification |
| Customer privacy | Customer A cannot read B's booking/order/attachment; reference alone insufficient; expired signed URLs |
| Staff | Branch/job scoping, role change/suspension, invalid transitions, quote version mismatch, QA gate |
| Vendor | A cannot read B, anonymous access denied, safe preview, named consent required, expired/revoked/suspended deny, contact release audited, closed preview redacted, no bulk export |
| Vendor race/SLA | Concurrent assign/accept, expiry worker idempotency, fallback queue, fresh consent before reassignment, sanitized notification |
| Commerce | Concurrent last stock, quote-only restrictions, changed price, non-deliverable PIN, restricted battery shipping, reservation expiry |
| Payments | Invalid signature, altered amount, duplicate/out-of-order event, late payment after reservation expiry, refund limit, reconciliation |
| SEO | Canonical redirects, metadata, index rules, sitemap, breadcrumbs, no private data in HTML/JSON-LD |
| Security | direct API and repository authorization, binding exposure, CSRF/origin, injection, XSS, upload validation, PII-free logs, client bundle secret scan |
| Recovery | Backup restore in nonproduction, worker retry/dead letter, provider outage, migration rollback/forward-fix plan |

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
Metrics: request error rate/latency, public search performance, failed DB operations, queue age/dead letters, overdue leads/jobs, stock reservation errors, payment reconciliation anomalies, vendor contact reveal denials and suspicious access. Logs have request IDs and sanitized event IDs, not contact details. Assign alert owner and response playbook. Keep audit access restricted. Define backup retention and RPO/RTO after checking actual plan capabilities; test restore. Schedule expiry/reconciliation jobs using approved infrastructure, use scheduled handler and D1 lease/conditional claims against duplicate workers. Monitor costs and resource limits; no estimated costs asserted here. Review dependency/security updates, role memberships, vendors, catalogue evidence, consent/retention and coverage regularly.

## Release report format
Commit SHA, migrations applied, environment, flags, test results, browser/device checks, known defects, verified catalogue/location counts, signoffs, external integration state, rollback plan and support owner. Block launch with unresolved high-risk access/safety issues or missing required business approvals. Deployment is a separate explicitly approved action, not implied by successful local build.

## Analytics acceptance tests (v3)
Add tests for all route groups, consent default/withdrawal, network requests on public/private navigation, sanitized query/referrer/form values, event deduplication, successful vs failed lead/purchase, authoritative refund/revenue reconciliation, date/timezone and cohort semantics, missing COGS, cross-vendor/branch report and cache isolation, provider no credentials/empty/stale/quota failure, export injection and no production fixture leakage. Test GA4/GSC with authorized staging/test credentials only after approval; record untested integrations. Verify scheduler capabilities before enabling cadence; cache and throttle to fit approved plan. No paid API/billing activation. Docs 16–21 contain precise requirements.

## V4 integration acceptance
Doc 49 expands the test matrix for OTP and privileged MFA, CRM pipeline races, vendor connector scope, REST/OpenAPI, OAuth/API keys, webhooks, sync, notifications and MCP. Mock providers in CI; actual supported runtime and provider sandbox before enabling each flag. Test all supported login paths against privileged direct API bypass. Release independently; untested adapters remain planned. Stage separate MCP OAuth issuer/audience and sandbox data. Never require live provider credentials to run local tests.
