# 60 — Launch readiness and operating procedures (V4.3)

## Purpose and authority

This document turns launch requirements into an operator-owned checklist. It is a specification and blank decision record, not evidence that a website, provider connection, trained workshop or recovery system exists. Doc 13 owns release profiles, order and gates. This document records their operational evidence; it does not create another phase sequence.

Select `PUBLIC-INQUIRY` for a limited enquiry launch or `BANGALORE-REPAIR` for the recommended first full repair release. `VENDOR-REFERRALS` and `STORE-CHECKOUT` need their independent gates. Advanced BI, external CRM connectors, partner API/MCP, advertising and OTP remain later capabilities unless separately released. Apply requirements to the actual scope and prove unreleased capabilities are inaccessible. A missing mandatory decision is `UNSET`, never silently assumed approved. `NOT-APPLICABLE` needs a scope reason and reviewer.

The smaller initial release preserves the full expansion plan. Doc 61 owns capability dependencies, versioned policies/events/migrations and data-driven branch/state/catalogue expansion. Extend this operating record for each activation with its owner, readiness evidence, adoption/health measures and tested pause procedure; do not create new runtimes or duplicate customer/asset masters merely to add a future feature.

## 1. Owner input and evidence record

Create an access-controlled record using this template. Store evidence/secret-manager references, not secrets or customer documents in repository Markdown. Never fill unknown business facts with example values.

| Decision | Initial value | Evidence required before its affected release |
|---|---|---|
| Release profile, environment, domain and date | UNSET | Doc 13 gate IDs and explicit operator decision |
| Legal/trading entity, business address, public contact | UNSET | Owner-reviewed public disclosures |
| Actual Bangalore coverage, hours and offered services | UNSET | Branch capability, staffing and coverage review |
| Intake, workshop, support and finance owners/backups | UNSET | Named people and escalation contacts |
| Technical, security/privacy and recovery owners/backups | UNSET | Access, recovery custody and escalation test |
| Initial owner setup and recovery procedure | UNSET | Doc 29 bootstrap/recovery rehearsal |
| Guest assisted-authorization policy | UNSET | Doc 50 accepted evidence, trained staff and permissions |
| Diagnostic fees, cancellation and quotation terms | UNSET | Versioned customer-facing policies |
| Warranty, returns, complaints and custody terms | UNSET | Docs 57–58 workflow and approved terms |
| Supplier/fitment evidence, tax and fulfillment rules | UNSET | Relevant catalogue/procurement/commerce approval |
| Email sender, reply-to and delivery support | UNSET | Authorized domain, staged delivery and failure test |
| Upload mode, scanner/validator and limits | UNSET | Doc 23 decision; optional uploads off is permitted |
| Alert destination, escalation and heartbeat | UNSET | Independent notification received by named owner |
| Recovery objectives, backup schedule and retention | UNSET | Actual provider capabilities and measured restore |
| Data retention schedule and request handling | UNSET | Reviewed inventory and deletion rehearsal |
| Monthly budget, usage alerts and send limits | UNSET | Current account pricing and owner-approved limits |

Each decision stores owner, status, value, evidence, approval/review dates and affected capability. Record real vendor/provider/licence scope; never assume all-India service/shipping approval. Monetary thresholds are business limits, not revenue forecasts.

## 2. Release evidence checklist

Use one release record with commit, lockfile, migration version, environment/resource identifiers, relevant doc 13 gates, effective feature flags and rollback owner. Required evidence includes:

- Actual compatible Astro/Workers, D1/Drizzle and Better Auth tests; no runtime claim based only on specifications.
- First-owner setup, verified email/password, privileged TOTP, recovery, guest isolation and disabled OTP tests. Customer/provider capabilities reflect the approved profile.
- Real public business details, location/service readiness, content and fitment evidence; no production demo inventory, prices, reviews or unsupported claims.
- Role/record/file authorization, anti-abuse, privacy and selected customer journeys tested with synthetic identities in staging.
- An inquiry can be submitted and followed up without optional uploads, integrations or analytics. Repair release additionally proves custody, quotation acknowledgment, QA, handover and after-sales handling.
- Appropriate payment, stock, referral, consent and provider tests before enabling those capabilities; disabled routes cannot be activated by UI manipulation.
- Approved notices, terms, retention rules, operating owners and customer support channel for the selected scope.
- Alert receipt, backup completion, restore/reconciliation drill and cost review with dated evidence.
- No high-severity unresolved access, data-integrity or safety defect. Record lower-risk exceptions, owner and due date; do not relabel a failed required gate as an exception.

Operator approval covers concrete evidence. A checkbox or successful build is not provider readiness. Future connectors/advertising are not prerequisites for inquiry launch.

## 3. Daily ownership and operating view

Use existing admin/CRM records for today's unreviewed inquiries, confirmed appointments, overdue follow-ups, safety holds, custody discrepancies, quotes awaiting acknowledgment, unresolved support cases and delivery failures. Show last refresh, scope and missing data. Assign every actionable exception to a person; a dashboard counter alone is not escalation. Doc 58 owns support cases and doc 57 owns battery custody, so do not add parallel case or asset masters here.

Maintain an incident contact list outside the application with the technical owner, business owner and recovery custodian. It must remain accessible during login, D1 or Cloudflare failure. Owner-approved alert delivery must not depend solely on the failing app's inbox, database, cron or transactional sender. Use an independently operated monitor/notification path with minimal payloads, least access and reviewed cost; no particular paid product is mandatory.

## 4. Health checks and alerts

The operational panel should display request failures/latency, intake errors, job last-success and queue age, email failure/suppression, payment reconciliation exceptions, backup age, scanner health and provider usage. Separate unknown/stale from healthy; never replace an unavailable metric with zero.

| Signal | Proposed starting rule; owner must approve | Action |
|---|---|---|
| Public availability | Probe every 5 minutes; two consecutive failures | Independent alert; check public and private dependencies |
| Inquiry submit failure | Sustained errors or failed synthetic staging journey | Triage immediately; publish a verified contact fallback |
| Scheduled work | Last success exceeds two configured intervals | Inspect lease/queue; no blind replay |
| Uncertain payment/refund | Any unresolved reconciliation exception | Finance review; prevent duplicate financial action |
| Backup/scanner failure | Any failed run or approved maximum age exceeded | Alert; hold affected uploads or release |
| Resource usage | Doc 27's proposed 50/75/90% thresholds | Review trend; throttle approved optional work |

These are proposed alert settings, not uptime or response guarantees. Error-rate windows, paging hours, escalation timeout and latency targets remain `UNSET` until measured and approved. Probes use safe reads; live booking/payment/referral writes need separately authorized test procedures. A heartbeat detects a scheduler that stopped without producing an error. Deduplicate alerts, redact payloads and test the escalation destination, including failure of the normal transactional email provider.

## 5. Backup and recovery contract

Record recovery point objective (maximum acceptable lost work), recovery time objective (target restoration time), snapshot/export cadence, attachment-copy cadence, retention, independent destination and owner as `UNSET`. Propose values only after measuring data volume, business impact, supported provider capabilities and budget. Backup frequency does not guarantee a recovery point or recovery duration.

Protect D1 exports, private/public R2 objects as appropriate, object manifests/checksums, schema/migration versions, application commit/configuration and secret-recovery references. Keys must be recoverable by authorized custodians without relying only on the compromised account or failed app. Never place plaintext keys in a backup manifest. Use approved encrypted independent copies; a second bucket in the same account is insufficient for account-loss recovery. Record completion, size/checksum, errors and most recent successful drill. Define consistency checkpoints and reconcile objects written around a DB snapshot; D1 and R2 do not share one transaction.

### Incident and restore runbook

1. **Contain and record.** Assign incident owner, record detection time and affected systems. Pause relevant writes, scheduled senders, referrals and external integrations through a tested operator control outside restored D1 settings. Preserve evidence and the current damaged state securely. Do not overwrite production first.
2. **Select recovery point.** Identify the exact verified backup, schema, code and object manifest. Assess its gap against actual payments, job/custody changes and external disclosures. Record what cannot yet be reconstructed; do not promise zero loss.
3. **Restore in isolation.** Use a new restricted recovery environment with outbound effects off, separate credentials and no public indexing. Validate schema, constraints, counts/checksums, attachments, fitment/search indexes and representative records. Unknown/missing files stay unavailable.
4. **Re-establish identity and authority.** Treat restored sessions, recovery state, API grants and roles as potentially stale. Revoke or invalidate affected sessions/grants and require fresh approved authentication as appropriate. Reapply current suspensions, membership removals and consumed bootstrap state. Restoration must never reopen first-owner setup or privileged MFA bypass.
5. **Reapply privacy decisions.** Reconcile post-snapshot withdrawals, erasures, suppression and legal holds from a separately protected minimal recovery ledger or independently retained verified evidence. Keep affected records inaccessible and external disclosure paused when the latest decision is unknown. Do not resurrect deleted contacts, expired grants or named-vendor consent merely because the backup contains them.
6. **Reconcile business and external effects.** Compare orders, captures/refunds, stock reservations/movements, serial custody, handovers and provider event IDs against authoritative records. Reconcile already-sent messages, webhook deliveries and connector writes. Do not blindly replay an old outbox or issue a refund/send because its success record was lost. Uncertain effects require manual review; no fabricated stock or outcome.
7. **Validate and approve cutover.** Test customer/vendor isolation, current consent, no stale private cache, representative read/write journeys and receipt/document ownership. Obtain technical and business/finance approval for the affected scope, document unresolved records and restore only the proven capabilities. Re-enable each provider independently after fresh authorization and reconciliation.
8. **Close the incident.** Record actual data-loss window, downtime, reconciliations, owner/customer actions and follow-up fixes. Handle any required notices through reviewed policy. Rehearse this process in nonproduction before the affected launch and after material recovery changes; the recurring drill cadence is owner-approved, not assumed.

Record lost/uncertain work. Time Travel, application rollback and independent restore address different failures; none automatically reconciles external payments or disclosures.

## 6. Retention inventory and privacy requests

Set approved retention for each class before collecting it in production. `UNSET` is an unresolved launch decision, not permission to keep everything indefinitely. Record purpose, applicable obligation, owner, systems/processors, duration or review condition, deletion/anonymization method, legal-hold rule and backup expiry behavior.

| Data class | Action to define |
|---|---|
| Abandoned inquiries and unverified guest grants | Expire grants; delete/minimize unused contact data |
| Customer/auth records and verification artifacts | Supported account lifecycle, expiry and necessary audit |
| Repair, asset custody, quotations and warranties | Retain approved service evidence with restricted access |
| Orders, invoices, payments and credits | Approved financial retention; preserve required records |
| Photos, diagnostics, quarantine and orphan objects | Purpose-based expiry, safe deletion and hold exceptions |
| Vendor consent, disclosures and assignments | Preserve necessary authorization evidence; stop access promptly |
| Communications, support cases, logs and analytics | Minimize content; separate service history from telemetry |
| Connector copies, backups and recovery ledger | Track processor actions, expiry and reapplication on restore |

Reuse `privacy_requests` rather than building another ticket system. Workflow: receive request through an accessible channel; verify identity/resource authority without overcollecting documents; record scope and owner; check holds/required retention; restrict affected processing where appropriate; execute idempotent deletion, rectification or anonymization; track downstream notices/results; review completion and respond through a verified channel. Store exceptions and next review date. Never promise that already disclosed vendor copies disappear immediately. Legal time limits and retained periods require current qualified review, not invented constants.

The recovery ledger contains only identifiers/action versions and necessary evidence references, encrypted and narrowly accessible. Its retention and backup coverage must support approved restore windows without becoming a permanent duplicate contact database. Restored data cannot be exposed until applicable erasure/suppression decisions have been reapplied.

## 7. Uploads, costs and business decisions

Choose `uploads_disabled` or an approved enabled pipeline before release. When disabled, both UI and direct upload endpoints deny new uploads; inquiries continue with structured information and a clear alternative. Do not accept files into indefinite quarantine. If a selected repair process requires digital evidence, provide its tested pipeline before that process starts or approve a documented offline evidence process compatible with docs 57–58. Do not bypass validation by emailing unreviewed attachments around the system.

For enabled uploads, record permitted types, size/count limits, validator/scanner/version, processing location, timeout/retry policy, retention, operator and cost. Quarantine unknown, failed or unavailable scans; staff cannot click “safe” to bypass missing technical validation. System-generated documents use trusted templates and their own validation/access policy; imported files remain untrusted. Doc 23 controls implementation.

Approve actual diagnostic/no-repair fees, pickup eligibility, estimate expiry, quote changes, custody/handover, unclaimed assets, warranty exclusions and complaint contact before offering the affected service. Before sales, approve supplier provenance, verified fitment, tax/invoice rules, shipping/returns and refund authority. Doc 59 owns procurement. No software default creates a supplier agreement, waste-handler approval or technician qualification.

Budget records cover hosting, database/storage, sender usage, payment charges, independent backups, scanning, monitoring, domain and optional subscriptions. Set daily/monthly send and spend limits, owner alerts and review dates using current actual accounts. The $5 base hosting target remains a target, not an all-inclusive cap. On pressure, reduce approved optional sync/reporting first; never disable authentication, erase required records or silently upgrade services.

## 8. Acceptance evidence

- Two concurrent bootstrap attempts produce at most one initial owner; replay, expiry, wrong target/environment and post-restore reopening fail. Recovery restores control only with reviewed identity and full privileged assurance.
- A phone-only guest completes the approved assisted quotation/handover route without OTP, staff impersonation or reference-based private access. Stale quote/version, reused acknowledgment and mismatched custody evidence fail.
- A normal email outage, stopped scheduler and unavailable app each reach the independent alert owner. Unknown health data remains visible; error payloads contain no PII.
- A restore drill includes a post-backup consent withdrawal, suspended vendor, deleted contact, completed payment/refund and already-sent message. None is incorrectly revived, charged, disclosed or resent.
- Upload-disabled intake works; direct upload bypass fails. Enabled scan timeout/malicious input remains quarantined and cannot be downloaded as ready.
- Retention cleanup respects holds, removes intended files/records, records downstream uncertainty and remains effective after restore. Cost alarms reach the owner without a paid upgrade.
- The selected profile has actual signoffs and command/test evidence. Unreleased capabilities remain off; no live effects are generated merely to fill the checklist.

Record outcomes in `BUILD-STATUS.md` and the private operating record. Missing owner decisions and failed tests remain explicit blockers for their affected capabilities.
