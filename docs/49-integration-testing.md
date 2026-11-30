# 49 — Integration testing, release gates and operations

## Test environments
Local workerd + D1/R2 isolated fixtures, CI unit/integration tests, staging Workers with separate resources and approved provider sandbox accounts, production only after signed release. Never use actual customer data or vendor contacts in CI. Pin compatible dependencies, verify official API versions/terms/quota and schema. Provider adapters feature-flagged, no fake pass for untested endpoint. Record evidence, commands, versions, test account/environment and remaining gaps in BUILD-STATUS.md. Phase gates in doc 13.

| Area | Required positive / negative tests |
|---|---|
| Authentication | Password + verification/reset links, Google readiness, doc 50 desired/effective flags, direct endpoint denial, guest ownership, locked privileged MFA; future OTP tests only before optional activation |
| CRM | Lead dedup, scoring/routing, tasks, pipeline version conflicts, quotation evidence, scope and exports |
| Vendor | A/B tenant isolation, redacted preview, accepted named consent, closure/suspension/revocation and external connector sync denial |
| REST | OpenAPI contract, scope/audience, object/field authorization, validation, pagination, idempotency, version, rate limits |
| OAuth/API keys | PKCE/state/redirect, expiry/revocation, wrong audience, secret rotation, refresh race, no plaintext tokens |
| Webhooks | Raw-body signature, replay, duplicate/out-of-order, SSRF, retry, uncertain send, consent changed while queued |
| CRM adapters | Sandbox discovery/mapping, create/upsert, duplicate prevention, accepted assignment only, inbound allowed field, provider error/429 |
| Sync | Cursor/lease/fencing, crash recovery, external ID reconciliation, loopback, mapping conflict and disconnect |
| MCP | initialize/list/call, transport/auth interoperability, input/output schema, read-only scope, cross-tenant denial, tool approval replay, prompt injection in record text |
| Notifications | Template escaping, OTP separation, opt-out, budget, bounce, invalid callback, no sensitive alerts |
| Analytics | No external PII/private pages, dedup canonical facts, reconciliation and stale provider data |
| Runtime | Production-like Worker build, D1 guarded batch rollback, private R2, queue/cron, cost limits and recovery |

## Release order
Core app and auth test first; CRM and vendor portal tested before referral; API/webhook sandbox contract next; one P1 connector at a time; automation templates; MCP read-only; optional approved writes only after human approval mechanism proven. P2/P3 connectors remain planned until individual proof. Do not require all external providers to launch internal booking/store. Disable/rollback by flag and revoke credential/subscription; preserve audit and canonical records. Never roll back by destructive database reset. Incident runbook: pause deliveries, revoke secrets/grants, identify affected scopes, reconcile external effects, restore using doc 28 approved procedure, document data exposure and required notices with counsel.

## Completion checklist
- [ ] No open critical/high auth, privacy, payment, safety or data integrity defects.
- [ ] Tests on actual staging runtime, not only Node mocks; each enabled connector passes its own sandbox contract.
- [ ] Consent and vendor agreement reviewed, provider permissions and cost limits confirmed.
- [ ] Document unsupported capabilities, pending approvals and rollback/monitoring owners.
- [ ] Explicit operator approval for production DNS, live transactional email, referrals, payments, provider sync, MCP writes and each future OTP channel separately.

This kit specifies implementation and acceptance; it does not provide tested live credentials, existing deployment or a working application.

## V4.2 optional integration tests
Extend mocks with AdSense read-only OAuth, partial/truncated reports, quota and revocation, exact currencies and stale state. No actual ad serving in CI or staging. Negative tests enforce no third-party requests on excluded pages, no ads without valid consent, global/channel off, sponsor/affiliate isolation and denied external/MCP activation. Core launch not blocked by optional provider tests requiring real credentials; each later channel separately gated under docs 51–56.


## V4.3 profile and operations acceptance
Use doc 13 unique gate IDs and selected release profiles; required tests for an enabled feature cannot be skipped, while a deferred adapter is explicitly Planned/Not tested. Extend shared-service contract tests to first-owner setup/recovery, phone-only assisted authorizations, asset/custody/hold races, support/return/remedy/refund separation, reviewed receiving/cost provenance and single physical stock-issue timing (docs 29, 50, 57–59). Prove cross-branch/customer/vendor/partner denial for all new fields and files.

Recovery/alert/retention/upload decisions and actual drill evidence come from doc 60. Doc 61 requires a synthetic second city/branch/category, versioned API/event compatibility, additive/resumable migration and capability dependency/pause tests. Preserve old approved configuration across upgrades; initial defaults are not migration resets. Test subsequent releases with an already authorized monetization/reporting capability using fake providers, retaining its effective policy while still enforcing hard exclusions/consent and all unapproved defaults. No live effects are permitted just to obtain test evidence.
