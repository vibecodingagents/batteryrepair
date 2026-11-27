# 41 — Versioned partner REST API and OpenAPI

## Boundary
Keep existing internal routes in doc 11. Publish only an explicit external contract under `/api/v1/partner/` (public catalogue reads may use existing public endpoints). Browser session endpoints remain separate; partner API uses scoped bearer credentials from doc 44. Public documentation is not public access to private data. Stable versioned resource IDs; no direct D1 proxy or unrestricted query/filter.

| Method / path relative to `/api/v1/partner` | Scope | Semantics |
|---|---|---|
| GET /vehicles, /products | catalog:read | Published verified catalogue DTOs only |
| GET /service-availability | availability:read | Service/PIN eligibility, no claims for inactive areas |
| POST /leads | leads:create | Validated intake; never implicit consent |
| GET /leads/{id} | leads:read | Own authorized record; vendor uses assignment view |
| GET /assignments | assignments:read | Own offers/accepted assignments, redacted by state |
| POST /assignments/{id}/accept | assignments:accept | Explicit eligible consented acceptance |
| POST /assignments/{id}/outcome | assignments:update | Permitted outcome, reported not verified |
| POST /assignments/{id}/contact | assignments:contact | Active accepted + named consent, audited, no-store |
| POST /bookings | bookings:create | Authorized customer intake, no automatic payment |
| GET /bookings/{id} | bookings:read | Authorized ownership only |
| GET /reports | reports:read | Scoped aggregate reports, no PII |

Vendor cannot list central customers/orders/inventory costs/financial reports or arbitrary leads; admin integration can request narrower staff-approved scopes. No payment capture/refund, role changes, customer export, or automatic contact disclosure endpoint for generic AI clients. All handlers call same domain services as UI. No trust in tenant ID from request body. Enforce field allowlist and bounded page limits (default 25, max 100), opaque scoped cursor, strict Zod validation, dates ISO 8601, amounts integer paise/currency INR. No arbitrary sort/SQL. `Idempotency-Key` required on creates and action retries; namespace by client + endpoint, hash request; different payload => 409. Version/If-Match for contested mutations. Atomic D1 guard + audit + outbox. Response conventions align doc 11, stable error code, request ID, 400/401/403/404/409/422/429/503 as appropriate. Do not reveal existence to unauthorized actor.

## OpenAPI and operations
Generate and check `openapi.json` from reviewed schema (OpenAPI 3.1 or supported version); document auth, scopes, request/response examples, errors, pagination, retry and deprecation. Swagger UI or accessible docs with synthetic examples; no production tokens in try-it-out. Separate sandbox origin/resources. Per-client/IP/tenant budgets, 429 Retry-After, revocation, log redacted request ID, latency, status and scopes, never bearer or contact. Maintain backwards compatibility; breaking changes require new version and migration notice. Contract tests for every published route including schema drift. API docs endpoint may be public; developer credentials require approved account/MFA.
