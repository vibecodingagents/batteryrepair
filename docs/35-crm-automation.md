# 35 — CRM automation, routing, tasks and SLA

## Default rules
Automation creates internal tasks/alerts by default; external messages, lead assignment and provider sync require separate approvals and configuration. Do not automatically disclose leads based on score alone. Define rule with trigger, typed condition, allowed action, scope, version, dry-run mode, approval, enabled, budget and audit. Avoid arbitrary code/eval or user-supplied SQL. Admin can simulate on synthetic data and pause all automation.

| Trigger | Action | Guard |
|---|---|---|
| lead.created | Assign intake fallback and task | Dedup, active branch |
| lead.qualified | Suggest in-house or vendor candidates | Safety, category/area/capacity |
| new lead idle | Alert owner then manager | Configured business-hour SLA |
| quote.pending | Create follow-up task | No duplicate, current version |
| assignment.offered overdue | Expire, return to intake | Atomic state predicate |
| assignment.accepted overdue | Escalate to intake | Active consent and assignment |
| order/repair completed | Suggest customer follow-up | Purpose and contact preference |
| integration failure | Create integration admin alert | No secrets or contact payload |

Routing filters hard eligibility (active vendor, service/safety capability, geography, capacity, approved terms), then ranks exact area, category expertise, availability, fair rotation. Manual selection default. Obtain recipient-specific authorization before any disclosure and recheck at delivery; expired/revoked offers return to intake, never automatically reuse consent for another vendor. No multi-vendor blast.

## Implementation
`automation_rules(id, scope, trigger, condition_json, action_json, version, status)`, `automation_runs(id, rule_id, rule_version, event_id, state, attempts, next_run_at, result_ref)`, unique `(rule_id, rule_version, event_id, action_index)` for action idempotency. Reuse existing outbox, scheduler and D1 guards. Cap recursion/hops to prevent feedback loops; event origin and causation ID recorded. Configurable calendar Asia/Kolkata, holidays and hours; store UTC timestamps. Task and escalation dedup keyed to subject+policy version+deadline. Never perform irreversible external effect inside DB transaction. Approval checks revalidated at execution.

## Acceptance
Rule dry run previews eligible records, not actual messages; duplicate jobs/race do not double assign; no vendor available falls back to intake; no consent or suspended vendor blocks; missing capability and safety flags block; retries, budget caps, disabled rule, schedule and manual override audit tested. Reports on time-to-first-contact and aged tasks use committed events.
