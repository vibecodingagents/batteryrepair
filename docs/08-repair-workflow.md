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
| awaiting_approval | Customer -> approved, rejected; staff -> expired, new quote version |
| approved | Technician -> repair_in_progress, parts_pending, safety_hold |
| parts_pending | Staff -> repair_in_progress, safety_hold |
| repair_in_progress | Technician -> quality_check, parts_pending, safety_hold |
| quality_check | Authorized reviewer -> ready, repair_in_progress, safety_hold |
| ready | Staff -> completed after handover/payment policy |
| safety_hold | Authorized supervisor -> permitted prior/next state or declined with reason; no automatic transition |
| completed / cancelled / declined / rejected / expired / no_show | terminal or explicit audited reopen by authorized role |

Model actual job state separately from booking UI if needed; validate transition against current DB row in transaction. External referral is not a completed internal repair; show clear service provider identity. For repair cancellation after approval, staff records terms/charges and customer acknowledgement as applicable.

## Workshop tasks
Technician sees only assigned/authorized branch jobs, required checklist, diagnostic report entry with measurement units, evidence uploads, suspected cause, work recommendation, safety decision, parts request and quality-check result. Technical instructions and procedures are maintained internally by qualified professionals, outside this build kit. Staff publishes customer-safe report version, records approved quote, parts movements and QA signoff. No work on a quote revision without explicit approval; change of scope invalidates previous approval for additional work and requires new quote version. Capture terms, approved price snapshot/hash and approval event.

## Customer account
Show booking status, confirmed appointment, customer-safe diagnostic summary, quote version and expiry, approve/reject, payment (if configured), timeline, pickup/return information, invoice and warranty. Use verified session ownership; reference ID alone is insufficient. Customer may withdraw external referral consent and request privacy action. Record warranty terms as approved policy snapshot; avoid broad promises.

## SLA defaults (proposed and configurable)
During confirmed business hours: acknowledge incoming lead immediately in-app; intake review within 2 business hours; update customer when diagnostic plan changes; reminders before appointment and quote expiry via authorized channels. No guaranteed time-to-repair until diagnostic assessment. Escalate overdue requests to intake manager. Test transitions, quote expiry, stale version, payment replay, concurrent updates and technician permissions.

## Analytics extension (v3)
Record authoritative booking, approval, QA/completion and warranty transition timestamps for analytics (docs 16–17); private diagnostic/customer content stays out of external analytics.
