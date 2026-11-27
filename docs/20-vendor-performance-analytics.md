# 20 — Vendor, lead and referral performance analytics

## Scope
Admin analytics must support in-house operations and private vendor referrals without turning the public site into a marketplace. Doc 10 remains authoritative for consent, assignment lifecycle and access. Use canonical `leads`, `vendor_assignments`, `vendor_assignment_events`, `vendor_followups`, consent evidence and verified outcome records. No personal customer data in external analytics or exports. No cross-vendor visibility.

| Metric | Definition |
|---|---|
| Leads offered | Distinct assignment IDs offered during period; separately show unique canonical leads offered |
| Acceptance rate | Assignments from offered cohort accepted by cutoff / all offered assignments in cohort; pending, declined and expired explicit |
| Time to accept | accepted_at - offered_at, median/p90 among accepted; show sample size |
| First contact SLA | Earliest permitted human contact record minus policy-defined start; evaluate against SLA hours/version from doc 10; distinguish vendor claim from independently verified timestamp |
| Active queue | Current offered/accepted/contacted/in_progress states by assigned vendor and branch/region |
| Expiry/rejection rate | Terminal reason counts divided by offered cohort; open offers separately |
| Reported conversion | Vendor reported converted canonical leads / relevant accepted lead cohort; show separately from verified |
| Verified conversion | Independently verified successful outcomes / accepted canonical lead cohort; one canonical lead counted once across reassignments |
| Unserved demand | Unique qualified inquiries that cannot be handled internally, by approved coarse region/service; no automatic sharing |
| Complaints/disputes | Count and rate per fulfilled/accepted cohort where appropriate; resolution time, reason category |
| Vendor fees | Approved posted fees net of credits, ex-tax, only after monetisation launch; customer transaction value is not BatteryRepair revenue |

Define independent verification method with owner (customer confirmation or authorized evidence review); neither vendor self-report nor contact reveal is proof of sale. Version cohort and attribution rules. For a reassigned lead, credit conversion to the verified responsible assignment, while each assignment has its own acceptance and SLA metrics. Keep operational lead lifecycle and assignment lifecycle separate. No sales numbers without records. No paid lead feature by default.

## Dashboard screens
Admin: lead flow, own vs referral, vendor coverage and capacity, offered/accepted/overdue table, rejection reasons, customer complaint rates, performance by category/city, vendor-level drilldown, duplicate/reassignment review, reported vs verified outcomes, financial panel gated by finance permission and approved billing model. Show denominator/sample size; avoid ranking vendors with tiny samples (proposed minimum 10 eligible offers; configurable). Vendor: own assignments only, queue, acceptance, outcomes and due follow-ups; no global comparisons, competitor identities or customer contact in analytics. All contact access remains separate audited endpoint under doc 10.

## Suggested SLA/alerting
Use existing doc 10 configured SLA; no conflicting timer defaults. Notify internal owner for unassigned leads, offers expiring, accepted leads overdue, repeated rejection and complaints. Alerts are in-app operational notifications first. No outbound SMS/email or vendor forwarding without configured approval. Assignment events are server-side and append-only. Report access, export and contact reveals audited separately. Test two unrelated vendors, suspended vendor, branch scope, withdrawn consent, reassignments and multi-offer historical counts; old contact permission must not be reactivated by reporting. Consent withdrawal blocks future personal data reads; aggregate retention subject to approved policy. No tracking pixels/session replay on vendor portal.
