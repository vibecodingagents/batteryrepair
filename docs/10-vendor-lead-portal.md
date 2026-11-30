# 10 — Private vendor portal and lead distribution (required)

## Purpose and boundary
BatteryRepair.in is a first-party repair/store brand, not an open marketplace. Add a separate private portal at `/vendor` (future optional `vendors.batteryrepair.in`) for approved service or parts vendors. Intake/admin can route overflow, out-of-coverage, category-specialist or customer-requested referrals. Vendors do not list products publicly or browse all customer leads. A vendor referral does not imply BatteryRepair.in performs the service. Tell the customer the named external provider and who is responsible for quote, payment, warranty and complaint handling. Do not auto-forward contacts to a distribution list.

## Portal pages
| Route | Vendor capability |
|---|---|
| `/vendor/login` | Invite-only verified email/password sign-in with mandatory TOTP (doc 29) |
| `/vendor/dashboard` | Counts of own offered, accepted, in-progress, closed and overdue assignments |
| `/vendor/leads` | Own redacted inbox, filters category/city/status/age; paginated |
| `/vendor/leads/[assignmentId]` | Preview, accept/decline, authorized contact reveal, follow-up and outcome updates |
| `/vendor/profile` | Business details, verified coverage/capabilities, hours and capacity (changes require admin review as applicable) |
| `/vendor/settings` | Authorized users, notification preferences; owner cannot self-approve or expand scope |
| `/vendor/help` | Referral rules, privacy obligations, support/dispute reporting |

Admin counterparts: `/admin/leads`, `/admin/leads/[id]`, `/admin/vendors`, `/admin/vendors/[id]`. Display qualification status, consent, eligible vendor candidates, capacity, SLA, routing reason, timeline, revocation and outcome. Manual assignment is default. No public vendor directory and no lead search beyond own assignments.

## Vendor onboarding and verification
Invite -> application/draft -> business review -> approved/active -> suspended/archived. Confirm legal business identity, contact, service areas/PINs, vehicle/service categories, training and safety capability, required insurance/compliance where applicable, data-processing/referral agreement, permitted use and retention/deletion terms, response expectations, complaint process and service responsibility. Do not label a vendor verified before checks. Keep sensitive onboarding evidence private. Approve specific service coverage, not blanket city capability. Suspension immediately blocks new offers and contact access; review open assignments and notify affected customers where appropriate.

## Lead lifecycle (one canonical lead per inquiry)
| Lead stage | Definition / required action | Owner |
|---|---|---|
| new | Request received; contact and source recorded | Intake |
| needs_info | Missing contact, location, vehicle or intent; collect only needed fields | Intake |
| qualified | Contact verified or confirmed, service intent and scope known, duplicate/spam ruled out, safety triage complete | Intake |
| in_house | Accepted into own repair/quote workflow | Intake/operations |
| referral_pending | Candidate identified; specific consent/coverage check in progress | Intake |
| referred | Active approved external assignment | Intake oversight |
| won | Verified booking/order or recorded vendor outcome; distinguish in-house and referred revenue | Intake/vendor outcome review |
| lost | No service, declined, unreachable, alternative or expired; reason required | Intake |
| closed / duplicate / spam | Completed lifecycle/admin closure, merged duplicate or invalid | Intake |

Track assignment state separately from lead status and repair job. Referred does not equal won. Close as won only from substantiated outcome, not just vendor acceptance. Maintain one source of truth; merge duplicates only after review (e.g. normalized contact + vehicle + intent + time window), preserve original events and consent records.

## Qualification and routing rules
Proposed configurable lead score (0–100): valid verified contact 25, known service/category 25, valid location/PIN 20, actionable vehicle/part details 15, clear timeframe/intent 15. Candidate threshold 70; contact verification, explicit need, location and safety triage remain mandatory regardless of score. Missing fitment does not block a repair/inspection inquiry. Spam and unsafe handling cases are manual triage, not automatic referrals. Do not use sensitive personal characteristics. Record scoring inputs and policy version; calibrate after real data.

Routing algorithm:
```text
on qualified lead:
  check safety restrictions; if unsafe -> trained manual triage
  if own service is available and customer wants it -> in-house queue
  else -> build candidate list: approved + active + verified service/category
          + matching city/area/PIN + actual capacity + authorized data terms
  rank exact area/PIN, capability match, availability, then fair round-robin
  intake selects one vendor (automation disabled by default)
  obtain specific recipient referral authorization; if absent, do not release contact
  create one active assignment transactionally and send safe offer notification
  if no candidate, consent absent, or offer expires -> intake follow-up queue
```
Do not assign to a vendor that lacks the relevant high-voltage or safety capability. MVP uses exclusive offers to one vendor at a time; no multi-vendor broadcast. Capacity count includes offered and active accepted assignments. Vendor selection reason, actor and policy version logged. Use a partial unique index plus conditional SQL and guarded atomic D1 batch (doc 28) to avoid races; no row locks. Future auto-routing must use the same checks, and specific recipient authorization is still required.

## Assignment lifecycle
```mermaid
stateDiagram-v2
 [*] --> offered
 offered --> accepted: authorized accept
 offered --> declined
 offered --> expired
 offered --> revoked
 accepted --> contacted
 accepted --> revoked
 accepted --> closed_lost
 contacted --> in_progress
 contacted --> closed_lost
 contacted --> revoked
 in_progress --> closed_won
 in_progress --> closed_lost
 in_progress --> revoked
 declined --> [*]
 expired --> [*]
 revoked --> [*]
 closed_won --> [*]
 closed_lost --> [*]
```
Offer includes safe structured fields: reference, vehicle category/brand/model (if nonidentifying), broad city/area, service category, urgency bucket, offer expiry. No name, phone, email, exact address, plate/VIN, photos, free-text notes or identifiable attachment. Accept requires active membership, assignment, vendor approval, deadline, valid specific named-vendor consent and capacity; perform atomically and audit. If awaiting consent, do not offer a lead that can be accepted into contact release; use internal pending stage instead. On acceptance, disclose only contact name + selected contact channel + necessary vehicle/requirement details authorized by customer. Exact address separately authorized if pickup necessary. No attachment access by default. Vendor can record contacted, follow-up, quote outcome, booked/completed/lost and minimal notes; no access to unrelated lead, order or diagnostic data. Validate transition on server; outcome amount optional, explicitly vendor-reported and unverified until reviewed. Decline/lost reason required.

## Proposed SLA and follow-up
Configurable business-hour clock, timezone Asia/Kolkata; default offer expiry 60 business minutes; accepted contact attempt within 2 business hours; outcome update within 2 business days or documented follow-up. These are internal targets, not customer guarantees. Scheduler expires overdue offers idempotently, alerts intake, and places lead back into review. Never automatically resend to a new named vendor using old recipient consent. Escalate overdue accepted leads to intake; reassignment after closure/revocation and renewed authorization. Notifications show only reference, generic need and portal link; no PII in email/WhatsApp/SMS previews or logs. Vendor receives in-app inbox even if delivery fails.

## Consent and data access (critical)
- Record service inquiry processing separately from optional referral permission and marketing permission. General willingness to be referred is not authorization for an unnamed recipient to get contact data.
- Before named transfer, show vendor name, purpose, data fields shared, responsibility, contact expectations, withdrawal method, notice version and expiry; record specific affirmative action and verified evidence. Example copy for legal review: "I agree that BatteryRepair.in may share my name, selected contact details and vehicle/service request with [vendor name] so that this vendor can contact me about this request. I can withdraw permission from my account or by contacting support." No prechecked box.
- Enforce contact reveal server-side on every request, not merely hide on client. Never grant vendor SELECT on lead/contact/consent/customer base tables. Use narrowly scoped authorized DTO, no-store responses, restricted memberships. Audit actual release/views with actor, vendor, assignment, time, consent ID (no contact values in logs).
- Revocation/expiry/suspension immediately blocks future reads and assignments; vendor notified to stop use and delete data according to agreement/retention obligations. Access already disclosed cannot be technically recalled; document and handle contractually. Closed assignment historical view is redacted, contact unavailable. No bulk contact download, no onward sharing/resale, no unrelated marketing, no scraping. Prevent PII in vendor free-text notes as far as possible with validation and moderation.
- Maintain customer-facing status/consent history and withdrawal flow; intake can resolve duplicate contacts, consent disputes and deletion requests. Review all notices, processing basis, retention and vendor agreements with India-qualified privacy counsel before live launch.

## Reports and future monetization
Admin KPIs: unique qualified leads, own vs external route share, offered/accepted/declined/expired, contact SLA, time to first contact, outcomes, complaints, repeat vendor quality. Use the doc 17 canonical IDs and doc 20 presentation: vendor_offer_acceptance_rate, vendor_verified_lead_conversion_rate and assignment_to_first_attempt_ms (vendor anchor accepted_at). Preserve their exact cohort, observation cutoff, clock/calendar and pending/exclusion rules. Company totals are recomputed from canonical leads, not summed across vendor rows; an attempted contact is not automatically a meaningful customer response. Filter date, category, city/vendor. Vendor sees own aggregate metrics only. No fee assumption: initially free/manual referral. Future optional fixed fee per qualified accepted lead, subscription, or success fee after policy approval; separate billing ledger, dispute/refund rules and tax review before enabling. Never charge customer/vendor or sell personal data by default.

## Acceptance tests
- Vendor A cannot read vendor B assignment via URL/API/RPC or query filter.
- Offered lead contains no PII; forged acceptance, stale offer or missing/expired/wrong-vendor consent fails.
- Concurrent acceptance/assignment cannot disclose one lead to two vendors.
- Revoked or suspended vendor cannot read even previously accepted contacts; caches do not leak.
- Decline/expire returns to intake queue; reassignment needs matching fresh authorization.
- Vendor cannot bulk export, approve itself, extend territory, edit customer contact or change internal booking/payment state.
- Notification includes only generic metadata; outcome and audit events recorded; contact read audited; customer withdrawal takes effect immediately.

## Reporting extension (v3)
Use doc 20 for cohort definitions, verified vs vendor-reported outcomes, SLA metrics, scoped dashboards and optional approved fee ledger. Existing consent/assignment rules remain unchanged. Do not send vendor/lead events to GA4 or replay tools.

## V4 vendor CRM connector boundary
Vendor integration settings may connect only its own approved CRM account. Sync only active accepted assignments with valid named-recipient consent and allowed fields; generic webhooks contain redacted references, not contact details. Contact reveal remains explicit POST and independently audited. Revocation/closure/suspension blocks subsequent reads, queued sync and disclosure, and triggers agreed downstream stop/delete request. No bulk customer export, external vendor marketing or arbitrary lead access. See 40–49 for adapter, partner API, webhook, OAuth/MCP, synchronization and test rules.


## V4.3 release and after-sales scope
The complete private portal remains a required product capability, activated through VENDOR-REFERRALS under doc 13 when actual readiness exists; it need not block an earlier in-house enquiry/repair release. Docs 57–59 add no new vendor access to customer assets, purchase costs or internal support records. Doc 58 records referral-related complaints and responsibility in the shared CRM, releasing only specifically permitted information through existing scoped services. Future cities/vendors/integrations follow doc 61 and the same current consent/capability/assignment checks.
