# 57 — Battery assets, custody and disposition (V4.3)

## 1. Purpose and boundaries

Track the physical battery received, repaired, replaced and returned. A product/SKU describes a type; an asset identifies one physical item. An OEM part number, vehicle model, customer phone or job reference does not uniquely identify that item. Link assets to existing catalogue, customer/contact, vehicle, repair, receipt and inventory records; do not create another customer or stock master. Support packs and significant serialized components initially; ordinary consumables remain quantity-based job parts.

Require this workflow before accepting customer equipment or issuing tracked stock. An inquiry-only release does not need physical intake. Keep unimplemented operations disabled under the launch matrix in docs 13/60. This document specifies business records, not handling, transport, testing or DIY repair instructions. Qualified personnel own those procedures and capability approvals under docs 08/14.

## 2. Logical data model

Use doc 05 conventions: TEXT IDs, INTEGER UTC milliseconds, version columns, actual foreign keys, CHECK constraints and reviewed Drizzle/D1 migrations. The names below are canonical logical additions; reconcile equivalent existing tables first.

| Record | Required fields and relationships |
|---|---|
| `battery_assets` | id, unique internal_tag, kind pack/module/serialized_component, product_id nullable, customer_vehicle_id nullable, manufacturer and serial nullable, identification_status unknown/recorded/reviewed/disputed, owner_kind customer/business/unknown with a typed existing owner reference, current_custody_state, current_branch_id nullable, approved storage-location reference nullable, active_transfer_id/active_disposition_id nullable with at-most-one CHECK, version, created_at |
| `asset_intakes` | id, asset_id, booking/job or purchase_receipt_line_id through typed links, receiving_branch_id, received_by, received_at, condition_code, safe condition summary, accessories checklist, ownership_evidence_ref, intake_acknowledgement_ref, version; unique source intake key |
| `asset_holds` | id, asset_id, type safety/identity/ownership/quality, reason_code, state active/released, blocked_action_policy/version, inventory_hold_id nullable, placed_by/at, evidence_ref, released_by/at nullable, release_reason/evidence nullable, version; no quantity columns |
| `asset_custody_events` | id, asset_id, sequence, event_type, from/to custodian references, actor, occurred_at, recorded_at, transfer/intake/disposition reference, evidence_ref, reason, idempotency_key; append-only, unique(asset_id,sequence) |
| `asset_transfers` | id, asset_id, source/destination branch or approved recipient through typed links, state requested/approved/released/received/cancelled/exception, safety_review_ref, approved_method_ref, released/received timestamps and actors, expected_asset_version, version |
| `asset_allocations` | id, asset_id, exactly one order_item_id or job_part_id, state reserved/issued/released/returned, stock_movement_id nullable, version; partial unique index allows at most one active reserved/issued allocation per physical unit |
| `asset_job_links` | job_id, asset_id, role received/repaired/removed/installed/returned, linked_at, actor, relevant allocation or movement reference; unique business event key |
| `asset_dispositions` | id, asset_id, outcome return_to_owner/approved_exchange/transfer_to_verified_receiver, state proposed/authorized/released/acknowledged/cancelled/exception, owner_authorization_ref, receiver_company/contact reference where relevant, receiver_review_ref, safety/transport review refs, acknowledgment evidence, version |

Implement typed link tables or explicit nullable FK columns with exactly-one checks; arbitrary JSON IDs cannot establish ownership or custody. Receiver details reuse the canonical CRM company/contact records. `purchase_receipt_lines`, `inventory_holds` and receiving costs are defined by doc 59; preserve their supplier-lot/provenance links without copying a new lot ledger. Asset records add traceability, never another stock quantity or financial ledger. An issued allocation can become returned only through verified receipt/review, retaining the original sale/job history; it cannot be released by a generic edit to resell the same physical unit.

An unreadable or unavailable serial stays null. Assign an internal tag without presenting it as a manufacturer serial. Potential serial duplicates need review; do not merge assets based on text similarity. Identity corrections preserve an authorized change record and evidence; a correction cannot silently reassign ownership. Index branch/custody, job links, product, receipt and normalized identifier lookup. Raw serial lookup is internal, scoped, rate-limited and excluded from request logs.

## 3. Intake, work and handover

1. **Before receipt:** verify the branch/service capability and approved intake route. Safety flags send the request to trained review; neither a booking nor a shipping label authorizes physical acceptance.
2. **Record receipt:** select or create the asset, record safely obtainable identifiers, condition and accessories, link the job/receipt and record who handed it over. Preserve private evidence and customer acknowledgment. Staff must distinguish ownership from temporary custody.
3. **Place and hold:** record the approved custodian/location and active `asset_holds` for safety, identity, ownership or quality restrictions. These records have no quantities. For business stock, link the existing doc 59 `inventory_holds` record; for customer property, no inventory record or balance is created. Holds cannot disappear through a generic asset edit.
4. **Perform authorized work:** link received/removed/installed assets and existing `job_parts`. Installation requires current approved quote scope, verified fitment where applicable, suitable released stock and technician/job scope. A serial record is not compatibility evidence.
5. **QA and prepare return:** existing qualified QA signoff remains mandatory. Reconcile removed items, installed replacements, outstanding holds, customer terms, invoice/payment policy and permitted recipient. A job cannot be completed merely because the status button was clicked.
6. **Handover:** record exact item/accessories, recipient entitlement, acknowledgment, time and responsible staff. Customer self-service uses verified resource ownership. Assisted acknowledgment uses the single-use `assisted_customer_authorizations` in doc 50 §6.1; it creates no login or reusable access grant. Remote phone confirmation alone is insufficient.

Changing custody does not transfer legal ownership. Exchange or retention of an old pack needs a specific approved agreement and owner authorization. Do not convert an unclaimed customer item into saleable stock automatically. Record exceptional situations for supervisor resolution under the approved operating policy.

## 4. Transfers and final disposition

A requested or approved transfer does not change the current custodian. Release records the item as in transfer; receipt by the permitted destination completes custody. Allow only one unresolved transfer/disposition movement per asset: insert the proposed movement and claim the asset's active-movement FK through a guarded update requiring both movement references null, in the same batch and valid FK order. A failed claim aborts the insert too. Terminal completion/cancellation releases that claim; an exception keeps it until reviewed. Destination staff can read only the minimal open transfer projection necessary for receipt; a branch ID in the request body grants no access. Missing item, damaged receipt or destination mismatch enters `exception`, preserving the last known custody and escalation owner.

For removed or condemned equipment, record the owner's approved outcome and the safety/transport review before release. A recycler or other receiver must have a current recorded business/capability review for that exact purpose; requirements depend on the approved operating/legal assessment in doc 14. Store receipt or transfer acknowledgment. Marking an item released does not prove it was recycled or destroyed. No automatic pickup booking, disposal order, carrier instruction or external message is introduced here. Any live provider action follows its own approved channel and readiness gates.

New safety evidence can place linked business stock on hold and block allocation/release. Reconcile affected reservations through existing order/job services; never edit paid orders or silently remove customer entitlements. A later recall process can build on these links without exporting customer lists or assuming a serial proves fault.

### Authoritative hold checks

Every asset issue, installation, transfer, handover and disposition checks all applicable active holds inside its guarded D1 batch. Placing/releasing a hold also checks and increments the asset version, records the hold version/reason and commits audit/history together. Release requires `asset.hold.release` plus the designated safety/identity/ownership review authority and evidence; a technician, generic editor or return cancellation cannot clear it. Multiple holds can coexist, and releasing one does not release another.

An active blocking hold denies normal issue/handover and sellable stock release. Only a specific restricted relocation or verified-receiver disposition permitted by a reviewed server policy may proceed while a hazard hold remains active; require action-bound supervisor/transport evidence, preserve the underlying restriction and never infer that the item is safe to sell. For business stock, doc 59 owns quantity movement and return allocation. Linking an asset hold adds no quantity; clearing it alone does not restock anything. Inventory release must also prove no other applicable asset/stock hold or return allocation blocks eligibility. A customer-owned asset under review remains customer property.

## 5. Screens, permissions and private evidence

Use `/admin/repairs/assets` for a branch-scoped asset register and `/admin/repairs/assets/[id]` for identity, linked work, custody, holds and evidence. Job and receiving screens embed these same records. Staff job pages expose only assigned assets and permitted transfer actions. Existing customer repair/order screens show a reviewed handover or service summary; no public asset directory is added.

Capabilities: `asset.read`, `asset.intake`, `asset.identity.review`, `asset.hold.place`, `asset.hold.release`, `asset.transfer`, `asset.receive`, `asset.disposition.approve`, plus existing QA, inventory and finance grants where required. Check current membership, branch/job, entity ownership and action scope on every request. A technician may propose a disposition but cannot approve it merely through job access. Property-owner authorization and operational approval are separate requirements. Vendors, external API clients and MCP receive no new asset permissions.

Photos, labels, acknowledgments and receiver documents use existing private R2 attachments with typed resource links, upload quarantine and authorized streaming (doc 23). Customer visibility is explicit per document; no internal diagnostic evidence is exposed automatically. A QR or printed tag contains only an opaque internal reference and sign-in route, never a secret token, serial, customer name or public record payload. Scanning it still requires authorization. No offline PII cache or public signed file link by default.

## 6. API and atomic writes

Proposed internal base `/api/v1`:

| Endpoint | Contract |
|---|---|
| GET `/admin/assets`, `/admin/assets/{id}` | Scoped minimal list/detail; cursor pagination, no-store |
| POST `/admin/assets/intakes` | Authorized intake and existing source/ownership links, condition/evidence, idempotency key |
| PATCH `/admin/assets/{id}/identity` | Identity-review permission, expected version, evidence and reason; no ownership/custody override |
| POST `/admin/assets/{id}/holds` | Place an active scoped restriction, expected asset version, reviewed reason/policy and evidence; no stock quantity side effect outside the guarded inventory service |
| POST `/admin/asset-holds/{id}/release` | Expected hold/asset versions, designated review authority and evidence; other holds and inventory eligibility remain independently enforced |
| POST `/admin/assets/{id}/transfers` | Creates requested transfer; expected asset version, intended destination/review, reason |
| POST `/admin/asset-transfers/{id}/approve` or `/cancel` | Current versions and scoped approval/cancellation; cannot cancel a released movement to erase custody |
| POST `/admin/asset-transfers/{id}/release` or `/receive` | Current transfer and asset versions; actor authorized for source or destination respectively |
| POST `/staff/jobs/{id}/assets` | Assigned job, allowed link role, approved quote/allocation/fitment references, versions |
| POST `/admin/assets/{id}/dispositions` | Proposal only; exact outcome and references, no release |
| POST `/admin/asset-dispositions/{id}/authorize`, `/release`, `/acknowledge` | Separate scoped actions, required current owner/reviewer evidence and versions |

Use shared domain services, CSRF/origin validation and schema allowlists. Guard current asset/job/transfer versions, role, holds, owner authorization and receipt/allocation state inside the same D1 batch as mutation, custody event, audit and outbox. Failed predicates abort the whole batch per doc 28. Duplicate request/same payload returns its prior result; same key/different payload conflicts. Cross-scope records are denied before projection. No public, partner or MCP endpoints, generic SQL or bypass through UI-only checks.

If assisted customer assent is required, its exact action consumes the single-use authorization atomically. Later release checks the immutable approved disposition snapshot and current conditions rather than reusing that token; changed terms, recipient or asset invalidate approval and require new acknowledgment.

## 7. Acceptance and reporting

Required evidence before enabling physical operations:

- Unknown serial remains unknown; duplicate serial review cannot merge another customer's item; product type and physical asset stay distinct.
- Customer property receipt does not increase stock; receiving a quarantined unit cannot make it sellable; one physical unit cannot be allocated to two orders/jobs.
- Concurrent transfer/handover produces one authorized transition and event sequence; replay is harmless; any failed guard rolls back linked writes.
- Wrong branch, unrelated technician, unverified recipient, expired assisted authorization or missing owner permission cannot read/release the asset.
- QA or safety hold blocks prohibited release; customer-approved extra work cannot be inferred from an old quote version.
- Customer-asset holds work with an unknown SKU and create no business-stock row. Releasing one of two holds does not permit a still-blocked action. Concurrent hold placement and issue/handover have one correctly guarded result; return cancellation cannot erase a safety hold or restore dispatched goods.
- An unverified receiver or missing transport review blocks disposal/exchange release; exception and acknowledgment history remains visible to authorized operators.
- Public QR, guessed ID, customer/other-branch API and private attachment tests reveal no serial, contact or evidence. No PII or raw asset identifier reaches GA4/GTM, ad providers, external webhooks or application logs.

Internal reports may count pending transfers, unresolved holds, missing acknowledgments and traceability completeness from committed events. Display stale/missing information honestly. Retention and restricted audit follow docs 14/60. These are implementation and test requirements; this kit contains no working asset system or executed test results.

## 8. Expansion boundary

Use stable IDs, branch/location foreign keys and receipt-to-lot-to-unit links so additional states, branches, asset types, verified receivers and warranty work can be added without copying records. New state/reason codes require reviewed migrations and explicit transition/permission policies; configurable labels cannot bypass a safety gate. Reuse the canonical outbox for versioned internal events. Future integrations require a separate field/consent/security review and redacted payload contract; no new partner/MCP disclosure is enabled here. Keep this a first-party business system as it expands.
