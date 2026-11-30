# 08 — Repair booking, workshop and customer workflow

## Service taxonomy
Electric car, scooter, bike, e-rickshaw, electric auto, cycle, commercial EV battery service; diagnostics, charging/range fault assessment, BMS-related service, battery replacement, eligible refurbishment, fleet maintenance and exchange. Availability is per approved branch/service/area/capability. Never promise all vehicles or high-voltage services at launch.

## Intake steps
1. Select category, brand/model/year/variant or unknown, pack role where relevant; do not require VIN unless necessary for a specific verified purpose.
2. Choose service and structured symptom (not charging, reduced range, warning, physical damage, water exposure, other). Optional description/photos/fault code; private uploads only.
3. Safety screen: signs of heat, smoke, fire, severe damage or flooding trigger urgent safety warning, disable ordinary pickup/checkout, route to trained assessment or emergency guidance. Advise moving away from danger and contacting local emergency services if there is fire/immediate danger; do not offer hands-on DIY repair or transport instructions.
4. Choose state/city/PIN, available workshop or approved pickup if eligible. Date/time is requested until staff confirms; no invented appointment capacity.
5. Contact and privacy notice; optional marketing consent separate. Optional referral interest, then separate specific recipient authorization if external vendor is proposed. Provide in-house option when available without forcing referral.
6. Submit with idempotency, validate, rate limit, create lead + contact + booking only when service is eligible (otherwise inquiry/triage). Return non-sensitive reference. Verify identity before exposing status/details.

## State machine
| Booking state | Actor and next allowed states |
|---|---|
| requested | Intake -> triage, cancelled |
| triage | Intake -> scheduled, needs_info, declined, cancelled; external referral tracked separately |
| needs_info | Intake/customer response -> triage, cancelled |
| scheduled | Staff -> checked_in, rescheduled (scheduled event), cancelled, no_show |
| checked_in | Staff -> diagnosing, safety_hold |
| diagnosing | Technician -> quote_pending, safety_hold, declined |
| quote_pending | Staff sends versioned quote -> awaiting_approval |
| awaiting_approval | Verified customer, or recorded customer assent through doc 50 §6.1 assisted process -> approved, rejected; staff -> expired, new quote version |
| approved | Technician -> repair_in_progress, parts_pending, safety_hold |
| parts_pending | Staff -> repair_in_progress, safety_hold |
| repair_in_progress | Technician -> quality_check, parts_pending, safety_hold |
| quality_check | Authorized reviewer -> ready, repair_in_progress, safety_hold |
| ready | Staff -> completed after QA, verified recipient and asset/accessory handover evidence (doc 57), approved payment policy and no unresolved release hold |
| safety_hold | Authorized supervisor -> permitted prior/next state or declined with reason; no automatic transition |
| completed | Terminal completion; append authorized factual corrections only; new warranty/rework requires a linked new booking/job pair |
| cancelled / declined / rejected / expired / no_show | Terminal or explicitly audited correction/rebooking under approved policy; never reuse a completed job to perform additional work |

Model actual job state separately from booking UI if needed; validate transition against current DB row using guarded atomic D1 batches (doc 28). External referral is not a completed internal repair; show clear service provider identity. For repair cancellation after approval, staff records terms/charges and customer acknowledgement as applicable. New warranty/rework creates a linked support case and a new booking/job pair with `parent_job_id` and `support_case_id` (docs 05/58). Keep one job per booking; do not copy the original unique lead link. Original completion and cost/parts facts remain intact. Audited record correction appends the factual amendment; it is not a reopened work authorization or permission to replay stock, payment or QA actions.

## Workshop tasks
Technician sees only assigned/authorized branch jobs, required checklist, diagnostic report entry with measurement units, evidence uploads, suspected cause, work recommendation, safety decision, parts request and quality-check result. Technical instructions and procedures are maintained internally by qualified professionals, outside this build kit. Staff publishes customer-safe report version, records approved quote, parts movements and QA signoff. No work on a quote revision without explicit approval; change of scope invalidates previous approval for additional work and requires new quote version. Capture terms, approved price snapshot/hash and approval event.

At physical intake, follow doc 57: identify the actual battery/serialized item without inventing an unreadable serial, record received condition/accessories and owner acknowledgment, link the job, and maintain private custody evidence. Customer property is separate from saleable inventory. Its safety/identity/ownership restrictions use quantity-free `asset_holds`; business-stock holds link existing `inventory_holds` without duplicating quantity. Removed and installed units link to existing job-parts/stock records and verified fitment; receipt, hold, allocation and cost handling follow doc 59. Check all applicable active holds atomically before issuance, handover, transfer or disposition, with only specifically reviewed restricted movement permitted under doc 57. New branches use the same scoped records and reviewed service capability, not copied workflows.

## Customer account
Show booking status, confirmed appointment, customer-safe diagnostic summary, quote version and expiry, approve/reject, payment (if configured), timeline, reviewed handover summary, invoice, warranty and linked support cases. Use verified session ownership; reference ID alone is insufficient. Customer may withdraw external referral consent and request privacy action. Record warranty terms as approved policy snapshot; avoid broad promises. No-email customers receive an explicit assisted staff process under doc 50 §6.1 and doc 60; recording their assent does not create an account or allow staff impersonation. Cases, warranty assessment, returns and remedy approval use doc 58, with finance and safe transport controls remaining separate.

## SLA defaults (proposed and configurable)
During confirmed business hours: acknowledge incoming lead immediately in-app; intake review within 2 business hours; update customer when diagnostic plan changes; reminders before appointment and quote expiry via authorized channels. No guaranteed time-to-repair until diagnostic assessment. Escalate overdue requests to intake manager. Test transitions, quote expiry, stale version, payment replay, concurrent updates and technician permissions.

## Analytics extension (v3)
Record authoritative booking, approval, QA/completion and warranty transition timestamps for analytics (docs 16–17); private diagnostic/customer content stays out of external analytics.

V4.1 permits guest booking from step 1 without OTP or account creation. Collect required name and reachable phone; email is optional for repair inquiry. Mark phone unverified; a staff call is operational confirmation, not proof of login identity. Return a non-sensitive reference in scoped guest session; use verified ownership for private status, documents, quote approval and account claim. No sensitive information in unauthenticated reference lookups.
