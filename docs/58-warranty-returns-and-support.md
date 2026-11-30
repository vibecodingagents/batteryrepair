# 58 — Warranty, returns and customer support cases (V4.3)

## 1. One case system

Add a canonical case workflow inside the existing CRM for complaints, warranty assessment, order returns and repair rework. Reuse customers/contacts, orders/items, bookings/jobs, warranties, assets, quotes, payments, tasks, communications and private attachments. Do not build separate helpdesk, warranty and complaint customer databases. A case is neither a sales opportunity nor a refund; creating one must not change revenue, stock, warranty eligibility or repair completion.

Use a simple staffed queue from the first live service release. Warranty/return execution is enabled only when the associated repair/store feature and approved policies are ready. Refer to docs 13/60 for the launch matrix. No new SaaS subscription, OTP method, automatic vendor disclosure or external integration is required.

## 2. Records and relationships

Use doc 05 D1 conventions and actual foreign keys. Proposed logical records:

| Record | Fields and invariants |
|---|---|
| `support_cases` | id, unique public_reference, type complaint/warranty/return/rework/general, customer_id nullable or existing guest/contact ownership reference, branch_id, assigned_owner_id, responsibility in_house/external_vendor/under_review, state, severity, safe subject, private description reference, policy_version, next_response_at, opened/resolved/closed timestamps, reopen_count, version |
| `support_case_links` | Logical family of typed case-to-order/item, booking/job, warranty, asset and vendor_assignment links with FKs and unique pairs; no unvalidated polymorphic ID or arbitrary resource access |
| `support_case_events` | case_id, sequence, actor, event_type, previous/new state, reason, customer-safe summary nullable, occurred_at, evidence_ref; immutable ordered history |
| `case_assessments` | case_id, version, reviewer, evidence references, applicable original warranty/terms version, finding, eligibility approved/declined/more_evidence/needs_review, explanation, created_at; preserve superseded assessments |
| `case_remedies` | case_id, type information/repair/replacement/return/refund/other_reviewed, state proposed/approved/in_progress/completed/cancelled, decision actor, customer agreement ref when required, linked original/new job/order/refund references, amount_paise nullable, version |
| `case_return_authorizations` | case_id, state requested/approved/in_transit/received/assessed/completed/rejected/cancelled/exception, safety_review_ref, approved_transport_ref, receipt/evidence refs, version |
| `case_return_items` | return_authorization_id, order_item_id, quantity positive, asset_id nullable, received quantity, assessed condition, resulting hold/movement reference; enforce cumulative return limits |

Reuse `crm_tasks` for reminders and `communication_threads/messages` for correspondence; add typed `support_case_id` links rather than copied text histories. Reuse existing warranties, invoice/credit-note/refund records and doc 59 cost/stock records. Nullable unknown eligibility/cost must not default to approved or zero. Index owner/branch/state/next_response_at and resource links. Store policy and decision snapshots so later terms changes cannot rewrite an earlier agreement.

Public references are not credentials. Guest cases retain canonical guest/contact ownership; do not manufacture a verified user. Linking a submitted order number, serial or phone to a case never proves that the sender owns that order.

## 3. Intake, ownership and duties

Verified customers open a case from their own order/repair/warranty screen. Staff can record an inbound telephone, email or in-person complaint using existing communication tools. Initially unverified submissions receive a neutral acknowledgment and review task, with no confirmation of another person's order or private details. Keep an unverified inquiry separate until an authorized reviewer establishes the link. Public contact forms may collect requests without becoming a private lookup API.

Minimize required fields: issue category, relevant owned item if known, summary, preferred reachable channel and optional private evidence. Urgent heat/fire/damage indicators route to the existing trained safety process, with ordinary return/pickup actions disabled. Do not provide pack-opening or shipping instructions in forms, templates or automated replies.

The intake owner verifies responsibility, scope, original terms and available evidence; the technical reviewer assesses warranty/rework where needed; finance alone approves and executes financial remedies. The case owner coordinates, maintains the next response date and communicates a reviewed explanation. Proposed internal first-human-response target: one business day using the configured Asia/Kolkata calendar, subject to approved policy and any applicable obligations. Safety escalation is immediate to the designated trained owner. Targets are configurable operational measures, not invented statutory deadlines or promises of resolution.

No-email customers use doc 50 §6.1 assisted ownership and acknowledgment, normally in person with job/custody evidence. A staff member records customer assent through an explicit assisted action; they cannot impersonate the customer, issue a session or approve on the customer's behalf without evidence. Do not require SMS/email OTP to use this staff process.

## 4. State and decision workflow

| State | Permitted progress and evidence |
|---|---|
| new | Intake -> triage after assigning owner; no automatic financial or inventory action |
| triage | -> needs_information, assessing, externally_pending, rejected or cancelled with reason |
| needs_information | -> triage/assessing when reviewed evidence arrives; retain response owner and due date |
| assessing | -> remedy_proposed, rejected or needs_information; versioned reviewer finding required |
| externally_pending | -> triage/assessing or resolved on reviewed outcome; internal oversight remains assigned |
| remedy_proposed | -> remedy_approved or assessing; current policy/authority and required customer acknowledgment |
| remedy_approved | -> in_progress; create or link the separately authorized remedy workflow |
| in_progress | -> resolved with completion evidence, or assessing on changed scope/failure |
| resolved | -> closed after approved notice/closure policy, or assessing when disputed |
| closed / rejected / cancelled | Explicit authorized reopen -> triage with reason, new deadline and preserved history |

Changing type, linked item, remedy amount or assessment after approval invalidates the affected approval and requires review. Do not silently overwrite a closed case or erase its original resolution. Reviewed duplicates link to one canonical case while retaining correspondence and evidence; unrelated issues are not merged by contact similarity. Cases can be recorded even when evidence is incomplete; automatic rules must not finally deny a disputed entitlement solely because a field or date is missing.

## 5. Warranty, return and refund rules

Assess against the original sold/repaired item, warranty scope/version, dates, installation/service record, condition and permitted evidence. Show the customer a clear reviewed outcome and next step; no universal repair warranty duration is invented here. An exchange/replacement does not silently reset or extend coverage: record the approved resulting terms and link old/new assets under doc 57.

Return request, transport approval, physical receipt, stock release and refund are separate events. A case owner cannot generate an ordinary courier shipment for a damaged battery. Approved personnel review current risk class, accepted transport/receiver, location and applicable operating rules before any movement. Receipt goes into the appropriate doc 59 hold/inspection process. Receipt alone never increases sellable stock; a reviewed disposition and existing stock movement service control any restock. Track partial item quantities and original serialized unit where applicable. Open approved/received quantities plus completed returns cannot exceed fulfilled quantity or claim the same unit twice; rejected/cancelled authorizations release only their unused allocation. Unreviewed requests do not reserve inventory or execute a remedy.

A proposed refund references the existing captured payment and amount. It creates no money movement. Finance invokes the existing refund service with its permission, idempotency, captured/refunded limits and provider reconciliation; case status reflects verified refund state, never a browser success message. Invoice/credit-note adjustments follow approved finance/tax rules and remain separate from cash repayment. Failed or uncertain refunds stay pending/review, never complete from a scheduled task alone.

Rework creates a new booking/job pair with `job_kind=rework`, `parent_job_id` pointing to the job being remedied and `support_case_id` pointing to this canonical case. Preserve `repair_jobs.booking_id` uniqueness; never create a second job under the original booking or copy its unique lead link (the rework booking normally has `lead_id=null`). Verify customer/asset entitlement and branch scope, and make creation idempotent by remedy/action identity. The new job has current inspection, quote/customer approval, cost entries and QA. The original completion, quotes, issues and cost snapshots remain unchanged. An audited factual correction to an old record appends evidence; it cannot authorize further work or replay prior movements.

Record whether rework is covered or chargeable and obtain the required customer approval before added charges. Receipt of the customer's original asset is custody intake, not a new purchase or stock credit; link it to the new job without allocating business stock for that same customer-owned unit. New replacement parts consume their own authorized allocation once. Applicable asset/stock holds, approved safe transport and reviewed disposition remain mandatory. Closing or reopening the case cannot bypass those controls or reset the original repair completion metric.

## 6. External vendor responsibility

Record the actual provider responsible for quote, payment, warranty and complaint handling. BatteryRepair.in can retain an oversight case for a referral without claiming it performed the repair or can refund money collected by that vendor. Vendor-reported resolution remains unverified until reviewed evidence/customer confirmation, according to the applicable policy.

Existing vendor lead access does not grant support-case, diagnostic or attachment access. No new vendor case API is introduced. Staff can use approved scoped communications where current purpose, recipient authorization and agreement permit. Closed/revoked referral consent cannot be reused to reopen contact access; additional disclosures need the applicable reviewed permission and minimum-field handling. Do not automatically synchronize cases or evidence to vendor CRM, partner APIs or MCP. Escalate repeated substantiated complaints to vendor review without automatically treating allegations as findings.

## 7. UI and API

Admin `/admin/crm/cases`: open/overdue/my/unassigned queues; filters by type, owner, branch, responsibility, state and age. Detail shows linked records, safe/customer versus internal timeline, tasks, evidence, assessment and remedy progress. Existing order/repair screens link to the same case. `/my-account/support` shows only the authenticated owner's reviewed summaries and permitted messages/uploads. Staff job screens expose the assigned rework task, not global complaints. Empty/error/loading and accessible table alternatives are required.

Proposed internal base `/api/v1`:

| Endpoint | Contract |
|---|---|
| GET/POST `/me/cases`; GET `/me/cases/{id}` | Verified ownership of case and all supplied resource links; safe projection; creation is not eligibility approval |
| POST `/me/cases/{id}/messages` | Owned case, bounded text/approved attachment references, no status/financial override |
| GET/POST `/admin/cases`; GET `/admin/cases/{id}` | Scoped support intake/read, canonical contact or restricted unverified inquiry handling |
| POST `/admin/cases/{id}/transition` | Expected version/state, allowed transition, reason and required evidence |
| POST `/admin/cases/{id}/assessments` or `/remedies` | Separate assessment/proposal permission; snapshot/version references |
| POST `/admin/case-remedies/{id}/approve` | Correct authority, current case/assessment/terms and required customer authorization |
| POST `/admin/cases/{id}/return-authorizations` | Reviewed item/quantity/risk/transport eligibility; no carrier side effect |
| POST `/admin/case-returns/{id}/transition` | Current state/versions and required approval/release/closure evidence; no unrestricted state override |
| POST `/admin/case-returns/{id}/receive` or `/assess` | Scoped receiver/reviewer, current versions, actual quantity/asset and evidence |
| POST `/admin/cases/{id}/reopen` | Authorized owner/reviewer, reason, next response date; preserve history |

The existing `/me/orders/{id}/return-request` creates/links this same case and authorization request; it is not a second returns system. Keep finance refund execution at the existing payment endpoint. Typed shared services enforce `case.read/create/manage/assess`, `case.remedy.approve` and existing inventory/QA/finance grants plus current branch/record scope. All private responses are no-store. Customer, technician or sales access cannot imply finance authority.

## 8. Integrity, evidence and acceptance

Mutations require expected versions, scoped idempotency keys, schema validation and CSRF/origin checks. Recheck role, ownership, current terms/approval and state inside guarded D1 batches with case history, audit and outbox; abort all writes on failed predicates (doc 28). Concurrent return quantity/remedy claims must not over-allocate an order item or duplicate a refund/job. External sends occur through approved outbox channels after commit and permission recheck.

Evidence uses private R2 attachments, quarantine and per-resource reauthorization. Limit access to required staff/customer-safe documents; hide internal allegations, supplier costs and unrelated customer/vendor data. Record internal business events for counts, response time, resolution age, reopens and verified remedy outcomes; no case text, serial, contact, attachment URL or private identifier in GA4/GTM, advertising or ordinary logs. Retention/legal holds follow docs 14/60.

Acceptance covers cross-customer/branch reads and uploads, guest/reference impersonation, missing/expired assisted authority, stale assessment changes, duplicate returns/partial quantities, unsafe transport denial, quarantined receipt, stock/refund replay, unverified vendor outcomes, overdue escalation, reopened history, failed provider recovery and zero external disclosure while integrations are off. Repeated rework creation produces one new booking/job pair, preserves one job per booking and the original completion, and does not copy the unique lead link or duplicate costs/stock. Demonstrate that case closure cannot bypass QA, finance, active holds or customer approval. Record actual implementation test results later; no execution is claimed by this specification.

## 9. Expansion boundary

Retain stable case/resource IDs, original branch/provider responsibility and separate event history when adding branches, languages, service categories or future channels. Existing tasks, communications and the canonical outbox provide integration points; cases are not copied into separate CRM masters. Add new case/reason types and transitions through reviewed policy/schema changes and tests, not arbitrary automation. A later external helpdesk connector must receive its own scoped, redacted field contract and release gate. No partner/MCP case access, public marketplace, chatbot diagnosis or automatic refund is implied by expansion readiness.
