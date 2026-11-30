# 59 — Supplier receiving, stock evidence and verified costs (V4.3)

## Purpose and release scope
Give store/workshop staff a small, auditable receiving workflow that supplies the existing inventory and margin reports. Reuse products, warehouses, `inventory`, `stock_movements`, `job_parts`, attachments, finance records and the cost records in docs 05, 07 and 17. This is an internal module in the existing Astro/Cloudflare/D1 application. It does not introduce an ERP, accounting ledger, supplier marketplace, automatic purchasing or supplier access to customer data.

Required before using stocked parts in the BANGALORE-REPAIR profile and before STORE-CHECKOUT sells stocked products. A repair intake release that does not consume or sell stock can defer receiving. Owner-approved opening stock may be imported through an equivalent reviewed receipt, with quantity and cost evidence identified as opening balance; unknown acquisition cost remains unknown. No invented supplier agreements, prices, tax settings or stock. Full purchase orders, reorder proposals and integrations remain future capabilities under doc 61.

## People and screens
- `/admin/suppliers`: verified business/contact reference, approved product categories, evidence status, active/suspended, owner and review date. Private supplier information is not part of the public catalogue.
- `/admin/purchasing/receipts`: draft, awaiting review, posted and corrected/reversed receipts; filter by branch/warehouse, supplier and age. Show incomplete costs separately from incomplete quantity checks.
- Receipt detail: supplier reference, delivery date, item rows, received/accepted/held/rejected quantities, evidence, cost allocation, reviewer, discrepancies and movement history. Show actual status after a persisted write, with version-conflict handling.
- `/admin/purchasing/supplier-returns`: authorized return request, held/reserved units, carrier approval, dispatch acknowledgment and supplier credit status. Do not imply a supplier has accepted a return until evidence exists.
- Use existing stock, job-parts and scoped finance views for balances, consumption and margin. Technician screens show required part/availability, not supplier invoice prices unless explicitly permitted.

Permissions are distinct: `supplier.manage`, `receiving.create`, `receiving.post`, `receiving.release_hold`, `supplier_return.manage`, `cost.review` and existing finance read permissions. Require current privileged MFA and branch/warehouse scope; sensitive posting/reversal/cost approval requires recent reauthentication under the common policy. A sole authorized owner may hold several capabilities; record that explicitly instead of inventing a second approver. Vendors, customers, partner credentials and MCP cannot use these administration endpoints.

## Logical records
Exact migrations must reconcile doc 05 and avoid parallel masters. All mutable rows use expected versions; IDs and timestamps follow doc 05. Launch quantities are whole units; fractional units require a separately reviewed unit-of-measure extension.

| Record | Required purpose and fields |
|---|---|
| `suppliers` | Stable id, legal/display identity, private contact reference, status, evidence references, owner, reviewed_at/review_due_at, version |
| `purchase_receipts` | Supplier, branch/warehouse, external invoice/delivery reference, received_at, currency INR, status, version, creator/reviewer, posted_at, document references, idempotency identity |
| `purchase_receipt_lines` | Receipt, product/SKU, supplier item/batch reference if known, received quantity, accepted quantity, held quantity, rejected quantity, verified cost status, unit/asset links where applicable |
| `receipt_cost_allocations` | Line, cost type, integer amount in paise, source document, tax treatment/policy version, verification status, reviewer and timestamp; immutable approved revision |
| `inventory_holds` | Product, warehouse, receipt/return origin, reason, original and remaining quantity, allocated_return_quantity constrained between zero and remaining quantity, optional asset/unit links, status, version and review evidence; these units cannot be sold or reserved |
| `supplier_returns` / `supplier_return_lines` | Supplier, origin receipt/hold, exact selected quantities or units, reason, authorization, movement/dispatch evidence, approved receiver/carrier, status and separate credit status |

Use doc 57 asset/unit IDs for serialized batteries instead of making a second battery register. For ordinary parts, retain receipt-line/batch provenance. A manufacturer serial can be missing or ambiguous; flag duplicates for review without fabricating a replacement serial. Private attachments follow doc 23 scanning and authorized downloads.

Existing `inventory.on_hand` means eligible stock, with `0 <= reserved <= on_hand`. Quarantined/rejected units stay outside that balance in controlled holdings until approved release or disposition. `stock_movements.delta` continues to express the change to eligible on-hand stock; holding transfers also record their source/destination and quantity in the audited operation. Do not count a held receipt both in on_hand and in holds, or add a second ledger whose totals silently diverge. Cost provenance does not create stock by itself.

## Receive and post
1. Create a draft from an actual delivery or a reviewed opening balance. Resolve SKU and destination; unknown items remain unresolved and unavailable. Supplier substitution never establishes fitment or authorizes selling an unreviewed SKU.
2. Record received condition and quantities. Enforce `accepted + held + rejected = received`, all nonnegative. Capture serial/batch information only when relevant and safely available; no instruction to open or dismantle a battery.
3. Attach permitted invoice/delivery evidence or record why it is unavailable. Upload pending/failed checks cannot become approved evidence. An operational delivery reference and a tax invoice are different records.
4. Record actual costs where known. Show missing cost as missing; do not use the retail selling price as purchase cost. Resolve duplicate supplier/reference candidates; do not globally enforce invoice-number uniqueness across unrelated suppliers.
5. An authorized reviewer posts the receipt. One guarded D1 batch verifies actor scope, receipt version/state, accepted quantity, unit uniqueness and all required records; it commits eligible stock movements, held-unit records, provenance, approved cost revisions where available, audit and outbox together. Every required zero-row result aborts the batch under doc 28. No network calls inside the batch.
6. Return the persisted receipt and movements. A retry with the same scoped idempotency key and payload returns the same result; a different payload conflicts. The supplier reference is a duplicate-detection signal, not the idempotency key.

Stock may be physically verified while cost evidence is pending. The owner must select whether such stock can be consumed/sold under the approved business policy; this never bypasses identity, fitment, safety, tax or product release requirements. Reports show cost coverage and suppress unsupported profit claims.

## Holds, corrections and supplier returns
- A held quantity can move to eligible inventory only after authorized inspection/verification and release evidence. Guard remaining held quantity, target stock and exact serialized-unit location together. Receiving staff cannot override a safety hold without the designated authority.
- Once posted, a receipt is immutable as evidence. Correct with a linked adjustment/reversal, reason and audit; do not overwrite historical costs, received quantities or fulfillment snapshots.
- A reversal must account for units already reserved, consumed, transferred or shipped. If they cannot be restored consistently, open an exception for authorized reconciliation; never force inventory negative or erase the original movement.
- Use the inventory-hold path for supplier returns at launch; do not reuse order-only `stock_reservations`. Authorization moves available eligible units into a dedicated return hold with one guarded eligible-stock decrement, protecting existing customer reservations. For units already in a quality/safety hold, allocate only the unallocated remaining held quantity to the supplier-return line; preserve the original hold and do not decrement eligible stock. Guard `allocated_return_quantity <= remaining_quantity` and exact serialized-unit exclusivity to prevent two returns claiming the same units. Physical supplier dispatch consumes the specific held allocation and decreases held remaining/allocated quantities exactly once; eligible stock was already removed when it entered a hold and must not be decremented again at dispatch. Cancelling an unshipped supplier return releases only its return-specific allocation once and restores the pre-return location/eligibility; a pre-existing damage, quarantine or safety hold remains in place. A cancellation cannot restore goods already dispatched: receipt back, condition review and an authorized new movement are required.
- Damaged or restricted batteries require the approved transport/receiver process in docs 14 and 57. A generated return label does not establish carrier eligibility. If no approved route exists, show manual review and no dispatch action.
- Track supplier credit received, pending or disputed independently from goods leaving the workshop. Supplier credit is not a customer refund and does not mark a customer payment refunded.

## Cost basis and margin
Keep supplier amounts, taxes and freight separately identifiable. An owner/accounting reviewer must approve which amounts form the inventory/repair cost basis, including treatment of recoverable taxes. Do not hardcode a universal GST rate or tax treatment.

Proposed simple valuation: specific verified cost for a traceable serialized unit; otherwise a documented receipt-lot allocation such as FIFO. Select and record the actual method before live cost reporting; do not silently alternate methods. Extend the existing quantity allocation service so fulfillment/part consumption records its receipt-line or lot references without double-decrementing aggregate stock. Method changes need versioned migration/reconciliation, not retroactive replacement of posted facts.

Allocate freight/other shared charges by an approved documented basis. Store the exact integer total per line and deterministic remainder allocation so allocated paise equal the verified source total. Avoid floating-point money and premature rounding of fractional unit costs. At the single committed physical issue/dispatch transition for each fulfillment line in doc 07, snapshot the allocated verified cost in `order_item_cost_snapshots` together with the unit/lot allocation, stock decrement, reservation release and custody event. Do not repeat those changes at delivery or order closure. At the committed issue/consumption of a repair part, link its corresponding cost to `repair_cost_entries`; later job completion must not charge or remove that same part again. Do not also add the same purchase invoice as a second expense in that repair/product margin.

Unverified, partially verified and verified are separate cost states. Later supplier adjustments append a dated correction and preserve the original sale/job cost snapshot and report revision policy. Returns reverse only the appropriate verified quantity/cost under the approved method. Missing cost is never zero. Gross margin and cash collected are different measures; doc 17 remains authoritative for KPI definitions and evidence coverage.

## Proposed internal API additions
Base `/api/v1`; common doc 11 response envelopes, no-store private responses, parameter validation, CSRF/origin protection, current permissions and scope apply. Writes require reason where material, expected version and a scoped idempotency key.

| Method/path | Behavior |
|---|---|
| GET/POST `/admin/suppliers` | Scoped list/create; private safe DTO, no arbitrary external URL fetch |
| GET/POST `/admin/purchasing/receipts` | Paginated list or draft creation |
| GET/PATCH `/admin/purchasing/receipts/{id}` | Scope-safe view or draft edit; posted receipts cannot be edited |
| POST `/admin/purchasing/receipts/{id}/post` | Guarded stock/provenance/hold/cost/audit commit |
| POST `/admin/purchasing/receipts/{id}/corrections` | Explicit linked correction; reject impossible stock reversal |
| POST `/admin/inventory/holds/{id}/release` | Authorized review and exact remaining-quantity transition |
| POST `/admin/purchasing/supplier-returns` | Create a reviewed return proposal, no automatic dispatch |
| POST `/admin/purchasing/supplier-returns/{id}/transition` | Allowed state/version and transport/credit evidence checks |

Future supplier/accounting adapters call the same services using separately approved scopes and mapping. Import is staged with preview, row errors and commit; imports never bypass receiving review, unit provenance or stock guards. New event names/schema versions must be registered with the existing outbox contract. No supplier messages or orders are sent automatically by adding this specification.

## Acceptance evidence
- Repeat receipt posting creates exactly one stock/provenance change; concurrent posting has one winner; same key/different payload conflicts.
- Mixed accepted/held/rejected quantities reconcile; held units cannot be reserved; held-unit release cannot exceed remaining quantity or duplicate a serial/unit assignment.
- A failed later line rolls back earlier lines, costs, audit and outbox together. Two allocations cannot consume the same remaining lot units.
- Posted-history edits are rejected; reversal of sold/reserved units opens an exception without corrupting stock. Supplier return cannot use another branch's stock or exceed available quantity.
- Integer freight allocation preserves total paise; missing cost yields partial/unavailable margin; sale/job cost appears once; supplier credit never becomes a customer refund.
- Supplier purchase documents, unit serials and private costs never appear in public search, vendor portals, GA4, exports lacking permission, partner API or MCP.
- Demonstrate receipt, hold release, repair consumption, eligible sale, correction and supplier return with synthetic data in local/staging. These are required implementation tests, not tests performed by this Markdown kit.
