# 26 — Scheduled jobs, outbox and Google API synchronization

Create a separate small scheduled Worker with required D1 bindings and least-privilege integration secrets. Keep public app HTTP APIs separate; do not expose a public job-trigger endpoint. Use Cloudflare scheduled handler and UTC cron configuration; interpret business hours in Asia/Kolkata. Confirm installed runtime CPU and wall-time limits. Execute bounded tasks, checkpoint cursors and continue next invocation; no indefinite background process. Default integrations off until credentials and operator approval.

| Task | Proposed cadence | Source / output |
|---|---|---|
| Offer/stock reservation expiry | Every 5 min | D1 conditional expiry; no duplicate release |
| Outbox delivery and follow-up queue | Every 5 min | D1 leased batch; in-app notifications first |
| Payment reconciliation | Every 15 min when enabled | Verify provider records, handle late/duplicate payments |
| GA4 standard reporting | Hourly when enabled | Cache whitelisted aggregate reports |
| GA4 live view | On admin demand, 2–5 min shared cache | No polling when not viewed |
| Search Console | Daily | Re-fetch recent incomplete dates, preserve provider timezone |
| Google Ads | Every 4h only if approved | Optional cost/performance reports |
| Daily internal analytics rollups | Daily IST boundary + recent repair | Versioned D1 facts, reconcile source totals |
| Retention, orphan uploads, backups | Daily bounded review | Legal hold respected; restore tests |

These are operational defaults, not guaranteed exact execution times or SLAs. Job registry stores enabled, schedule, run ID, lease owner/until, cursor, attempt, last success, error category. Acquire lease with conditional update or insert, check affected rows and fencing token; only current owner may update checkpoint/finish. Expired leases recover safely. Use unique idempotency keys for notifications and effects, bounded exponential retry, dead-letter state and admin alert. A successful external send followed by DB failure can duplicate unless provider idempotency/reconciliation supports it; record uncertainty and do not blindly retry irreversible actions. Use atomic batches for expiry state, stock movement, business outbox, and lead transitions per doc 28.

## Google integration
Use Workers-compatible REST fetch or tested SDK; restricted service account or OAuth with property/site access, credentials in Worker secrets. Use compatible token signing/refresh, server-only. No PII or raw search query text from customers transmitted. Quota budgets and shared cache prevent per-admin amplification. Provider outage must not block bookings or payments; show source, last success, stale/incomplete status and retry information, never fake zeros. Keep Google sync separate from financial source of truth. Manual admin refresh enqueues a bounded job after role check/cooldown, not arbitrary provider calls. Read docs 16–21 for metric definitions and consent. Optional Cloudflare Web Analytics provides supplemental public performance/traffic, not interchangeable with GA4; no private page injection.

## Tests
Cron local event simulation; duplicate invocation; lease expiry and fencing; rollback on failed guarded batch; quota 429/backoff; no config; cursor resumes after timeout; late payment; consent revoke before retry; invalid recipient; aggregate idempotency; stale reporting; logs no credentials/PII. Verify production-like scheduled event in staging before enabling.

References: https://developers.cloudflare.com/workers/configuration/cron-triggers/ ; https://developers.google.com/analytics/devguides/reporting/data/v1 ; https://developers.google.com/webmaster-tools/v1/api_reference_index

## V4 scheduled jobs
Extend existing job registry with CRM overdue tasks, campaign/delivery batches, webhook retry/dead letters, connector token refresh, sync cursors and reconciliation. Defaults: bounded 5-minute outbox/task checks, provider sync frequency per connection and quota; enable only approved jobs. Recheck active assignment, named consent, grant and suppression immediately before every external disclosure/send. OTP challenges never use general delayed outbox. Use leases/fencing, bounded batches and per-provider spend/rate budgets, no unbounded retry. Optional Cloudflare Queues may be adopted after runtime and cost review (docs 32, 35, 39, 42, 47).

## V4.2 optional monetization jobs
AdSense daily aggregate sync, bounded correction window and finance reconciliation per doc 54; disabled until authorized read-only connection. Optional sponsor expiry cleanup/report rollups, affiliate statement imports and readiness review tasks; current eligibility checks enforce end date even if cron fails. Use existing leases/outbox/idempotency, no unbounded retries or live activation as scheduled side effect. No mandatory new worker.


## V4.3 operational jobs and expansion
Add bounded catalogue-evidence review reminders and affected-item tasks (06), support response deadlines (58), receipt/cost-review reminders (59) and health/backup evidence checks (60). The authoritative request/fulfillment checks enforce source expiry, current holds and permissions even when cron fails; a background reminder is not the safety gate. Never automatically clear a hold, approve a warranty remedy, dispose of a battery, authorize stock release or pay/refund because a task is overdue. Provider reporting jobs belong to REPORTS-ADVANCED or their independent approved capability. Doc 61 registry exposes last success/dependency state without duplicating domain policy. Test an independent alert path when this Worker itself fails.
