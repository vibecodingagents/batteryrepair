# 20 — Vendor, lead and referral performance analytics

## Scope
Admin analytics must support in-house operations and private vendor referrals without turning the public site into a marketplace. Doc 10 remains authoritative for consent, assignment lifecycle, access and SLA targets; doc 17 is authoritative for metric definitions, anchors and clocks. Use canonical `leads`, `vendor_assignments`, `vendor_assignment_events`, `vendor_followups`, consent evidence and verified outcome records. No personal customer data in external analytics or exports. No cross-vendor visibility. The VENDOR-REFERRALS profile requires accurate queue/expiry/contact-SLA/outcome operations before referrals are enabled; richer comparative reports may follow. PUBLIC-INQUIRY and BANGALORE-REPAIR do not require a live referral channel or full vendor BI.

| Metric | Definition |
|---|---|
| Leads offered | Distinct assignment IDs offered during period; separately show unique canonical leads offered |
| Acceptance rate | `vendor_offer_acceptance_rate` from doc 17; show the offered-assignment cohort and observation cutoff |
| Time to accept | accepted_at - offered_at, median/p90 among accepted; show sample size |
| Assignment contact-attempt SLA | Use `assignment_to_first_attempt_ms` from doc 17 with vendor assignment kind, stated clock/calendar/policy version and evidence quality; doc 10 supplies the deadline, never substitute offer or contact-reveal time |
| End-to-end lead waiting time | Use `lead_received_to_first_attempt_ms` from doc 17 for the canonical lead cohort, separately from assignment response and acceptance delay |
| Active queue | Current offered/accepted/contacted/in_progress states by assigned vendor and branch/region |
| Expiry/rejection rate | Terminal reason counts divided by offered cohort; open offers separately |
| Reported conversion | Vendor reported converted canonical leads / relevant accepted lead cohort; show separately from verified |
| Verified conversion | `vendor_verified_lead_conversion_rate` from doc 17; show vendor/scope, first-accepted canonical-lead cohort and verified responsible assignment |
| Unserved demand | Unique qualified inquiries that cannot be handled internally, by approved coarse region/service; no automatic sharing |
| Complaints/disputes | Count and rate per fulfilled/accepted cohort where appropriate; resolution time, reason category |
| Vendor fees | Approved posted fees net of credits, ex-tax, only after monetisation launch; customer transaction value is not BatteryRepair revenue |

Define independent verification method with owner (customer confirmation or authorized evidence review); neither vendor self-report nor contact reveal is proof of sale or connected conversation. Version cohort and attribution rules. For a reassigned lead, credit conversion to the verified responsible assignment, while each assignment has its own acceptance and SLA metrics. Follow doc 17 for attempts without contact, pending/no-evidence records, due-subject SLA denominators, exclusions, immutable calendars and quote metrics; do not reset lead waiting time on reassignment or contact reveal. Keep operational lead lifecycle and assignment lifecycle separate. No sales numbers without records. No paid lead feature by default. Link complaints and rework to canonical doc 58 cases; avoid counting the same case again merely because it appears in both vendor and aftersales views.

Compute company-wide unique-lead cohorts from canonical records, not by summing vendor rows: one lead can enter more than one vendor's historical accepted cohort after authorized reassignment. Keep unsuccessful/withdrawn and still-open outcomes visible; do not present a premature cohort as final. Future state/city/branch breakdowns retain doc 17 event-time IDs, access scope and small-cell rules rather than changing the metric definition.

## Dashboard screens
Launch channel view: offered/accepted/overdue work, due follow-ups, rejection reasons, complaint escalation and reported versus verified outcomes. Reporting expansion: lead flow, own vs referral, vendor coverage/capacity, category/city comparisons, vendor drilldown and duplicate/reassignment review; financial panel only with finance permission and approved billing model. Show metric ID, cohort, clock/calendar version, evidence quality, denominator and sample size; avoid ranking vendors with tiny samples (proposed minimum 10 eligible offers; configurable). Vendor: own assignments only, queue, acceptance, outcomes and due follow-ups; no global comparisons, competitor identities or customer contact in analytics. All contact access remains separate audited endpoint under doc 10.

## Suggested SLA/alerting
Use existing doc 10 configured SLA; no conflicting timer defaults. Notify internal owner for unassigned leads, offers expiring, accepted leads overdue, repeated rejection and complaints. Alerts are in-app operational notifications first. No outbound SMS/email or vendor forwarding without configured approval. Assignment events are server-side and append-only. Report access, export and contact reveals audited separately. Test two unrelated vendors, suspended vendor, branch scope, withdrawn consent, reassignments and multi-offer historical counts; old contact permission must not be reactivated by reporting. Consent withdrawal blocks future personal data reads; aggregate retention subject to approved policy. No tracking pixels/session replay on vendor portal.
