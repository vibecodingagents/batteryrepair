# 49 — Integration testing, release gates and operations

## Test environments
Local workerd + D1/R2 isolated fixtures, CI unit/integration tests, staging Workers with separate resources and approved provider sandbox accounts, production only after signed release. Never use actual customer data or vendor contacts in CI. Pin compatible dependencies, verify official API versions/terms/quota and schema. Provider adapters feature-flagged, no fake pass for untested endpoint. Record evidence, commands, versions, test account/environment and remaining gaps in BUILD-STATUS.md. Phase gates in doc 13.

| Area | Required positive / negative tests |
|---|---|
| Authentication | Phone/email OTP, Google optional, linking, verified contact, expiry/replay/race, rate/budget, privileged MFA on every login path |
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
- [ ] Explicit operator approval for production DNS, live OTP/notifications, referrals, payments, provider sync and MCP write tools separately.

This kit specifies implementation and acceptance; it does not provide tested live credentials, existing deployment or a working application.
