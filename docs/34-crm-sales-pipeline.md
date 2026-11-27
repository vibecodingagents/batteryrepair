# 34 — Sales pipeline, opportunities and quotations

## Stage contract
Pipeline is a commercial opportunity projection; it does not replace lead, assignment, repair or payment state. In-house repairs and parts sales may have separate configurable pipelines using the same service logic. MVP stages:

| Stage | Required entry | Exit evidence |
|---|---|---|
| new | Lead linked, owner | Contact attempt recorded |
| contacted | Verified/confirmed channel, timestamp | Need documented |
| qualified | Doc 10 qualification + safety | Inspection or quote planned |
| inspection | Appointment or assessment | Technician/parts findings reviewed |
| quotation | Versioned quotation or product quote | Customer decision |
| negotiation | Pending changes/decision | Approved final quote or loss |
| won | Verified booking/order/outcome evidence | Service handoff |
| lost | Reason and date | Closed; reopen requires audit |

Direct commerce purchase may bypass sales pipeline stages via explicit server event, not UI drag-and-drop. Vendor acceptance does not equal won; vendor-reported outcome stays unverified until approved evidence. Booking won is not automatically earned revenue.

## UI
Kanban and accessible list/table alternatives, filters by date, owner, branch, location, service, source and status. Cards display masked lead ref, model, stage age, next task, expected amount if known. Drag move calls server transition with expected version; on 409 refresh, never silently overwrite. Detail shows linked repair, order, quote version and timeline. Require lost reason, expected close date for forecast, stale-age warnings, task assignment, bulk actions only for authorized non-sensitive operations with preview. No bulk vendor contact disclosure.

## Backend
Use `crm_opportunities` and history from doc 33. Store amounts in paise, probability in basis points; null if unknown. Server verifies state transition, current ownership and evidence. Quote approval stays doc 08/07 source of truth; opportunity view links immutable quote versions. Expected amount is estimate, not accounting revenue. Record transition/audit/outbox in same guarded D1 batch. Reopening creates history, not deletion. API proposed `GET /api/v1/admin/crm/opportunities`, `POST .../opportunities`, `PATCH .../opportunities/{id}/stage` (version required); reuse actual route conventions in doc 11. API and MCP call identical domain service.

## Acceptance
Concurrent stage moves produce one successful transition; won without evidence fails; lost requires reason; vendor status cannot override verified revenue; invalid stage skip, cross-branch access, old quote approval, keyboard-only Kanban alternative and stale reports tested.
