# 11 — API contracts and service boundaries

Use `/api/v1` for browser/client integrations. Internal server components can call the same typed domain service functions without HTTP. Define schemas in one place (e.g. Zod), use generated DB types, validate route params and body, return only required DTO fields. All state changes must be POST/PATCH/DELETE (no mutation via GET except explicitly audited read access; contact reveal is POST). CSRF/origin protection for cookie-based mutation routes. All endpoints below are proposed contracts; implement exact typed schemas and OpenAPI or equivalent docs during development. IDs are UUID except public reference or slug. Use cursor pagination with stable sort, maximum limit 100 (autocomplete smaller), UTC ISO timestamp, INR paise. Avoid PII in query strings.

## Response conventions
```json
{"data":{"id":"uuid"},"requestId":"uuid"}
```
```json
{"error":{"code":"FITMENT_REQUIRED","message":"Please verify the vehicle variant before purchase.","fieldErrors":{}},"requestId":"uuid"}
```
HTTP 400 bad input, 401 unauthenticated, 403 unauthorized (404 for other-tenant resources where enumeration risk), 404 not found, 409 state/version/idempotency conflict, 422 valid input but business eligibility failed, 429 rate limit, 500 generic error. Never include stack trace, secrets, raw SQL or contact values in errors.

## Public queries and intake
| Method/path | Request | Response / constraints |
|---|---|---|
| GET `/locations/states` | none | Published states with actual active coverage |
| GET `/locations/cities?state=...` | state slug | Published children only |
| GET `/locations/availability?pin=...&service=...` | valid PIN, service slug | Service modes and branch options; no PII |
| GET `/catalogue/categories` | none | Public vehicle categories |
| GET `/catalogue/brands?category=...` | category | Published brands with models |
| GET `/catalogue/models?category=...&brand=...` | parents | Published model summaries |
| GET `/catalogue/variants?modelId=...&year=...` | model, optional year | Known variants and unknown option |
| GET `/catalogue/products` | category, cursor, allowed filters | Published products, safe price/stock eligibility |
| GET `/search?q=...&type=...` | bounded query/type | Grouped safe public results |
| GET `/fitment?variantId=...&productId=...` | exact verified scope inputs; optional pack revision/role | verified/pending/unknown/rejected, restrictions, CTA eligibility; no supplier evidence secrets |
| POST `/leads` | category/service, model/variant or unknown, structured issue, location, contact, notice version, optional referral interest | Reference, status, safe next step; rate-limited guest intake, idempotency |
| POST `/bookings` | lead reference via verified ownership or new intake payload, service, PIN, preferred slot | Booking reference if eligible; creates canonical lead if necessary, no duplicate on retry |
| POST `/quote-requests` | selected product/vehicle or free-text need, contact/location, notice version | Lead reference; cannot create verified fitment |
| POST `/uploads/init` | purpose, allowed file metadata, authorized resource | Short-lived signed upload or controlled upload session; quarantine until validated |

## Customer operations (authenticated + resource ownership)
| Method/path | Request / rule |
|---|---|
| GET `/me/vehicles`, `/me/bookings`, `/me/orders`, `/me/quotes`, `/me/warranties` | Own paginated safe summaries |
| GET `/me/bookings/{id}`, `/me/orders/{id}` | Own safe detail, no internal notes |
| POST `/me/quotes/{id}/decision` | approve/reject, version/hash, terms acknowledgment; transactional |
| POST `/me/referrals/{leadId}/consent` | named vendor ID, exact notice version, scope, affirmative choice; verified user/contact |
| POST `/me/referrals/{leadId}/withdraw` | consent ID/scope; immediate deny of future contact reads, audit |
| POST `/me/privacy-requests` | requested action, verified identity; internal review |
| GET `/me/invoices/{id}/download` | own invoice; authorized private R2 stream (exceptional short-lived signed URL only per doc 23) |
| GET/POST `/me/cases`; GET `/me/cases/{id}` | verified ownership of case and every linked order/repair; customer-safe support projection, no eligibility or remedy approval on creation (doc 58) |
| POST `/me/cases/{id}/messages` | own case, bounded message and approved private attachment links; no financial/state override |

## Commerce
| Method/path | Request / rule |
|---|---|
| GET `/cart` | current user or scoped guest token |
| POST `/cart/items` | SKU/product ID, quantity, exact variant ID/fitment scope when required |
| PATCH/DELETE `/cart/items/{id}` | ownership, valid quantity, revalidation |
| POST `/checkout` | cart ID, required contact for guest, address/PIN, reviewed price version; authenticated or scoped guest session; verify stock, fitment and risk; transactional reservation and order; idempotency |
| POST `/payments/create` | authorized own order/invoice or permitted scoped guest order; server amount only; provider sandbox until enabled |
| POST `/webhooks/razorpay` | raw signed provider body, verify using official current SDK/documentation; replay-safe, reconcile amount/state |
| POST `/me/orders/{id}/return-request` | reason, selected owned items; creates/links canonical doc 58 support case and return request; policy/quantity/risk validation, no automatic transport, restock or refund |

## Internal admin/staff
| Method/path | Permission / behavior |
|---|---|
| GET `/admin/leads` | scoped intake; paginated/filter; masked list, audited contact detail |
| POST `/admin/leads/{id}/transition` | intake capability; allowed next state, expected version, reason |
| GET `/admin/leads/{id}/vendor-candidates` | routing capability; eligible active verified vendors only |
| POST `/admin/leads/{id}/assign` | vendorId, consentId, policy version, reason, idempotency key; transaction, no double assignment |
| POST `/admin/assignments/{id}/revoke` | reason, version; access revoked atomically |
| POST `/admin/vendors/{id}/review` | authorized vendor approver; evidence, scope, approval/suspension |
| POST `/admin/catalogue/imports` | authorized editor; stage, validate, dry-run; separate commit endpoint |
| POST `/admin/fitment/{id}/verify` | reviewer, evidence, scope, decision; revalidate publication |
| POST `/admin/locations/{id}/publish` | confirmed service readiness, permissions and validation |
| POST `/admin/inventory/adjust` | quantity delta, warehouse, reason, idempotency; atomic movement |
| POST `/admin/bookings/{id}/transition` | staff scope, expected state/version, reason |
| POST `/staff/jobs/{id}/diagnostics` | assigned staff, versioned findings, attachments |
| POST `/admin/bookings/{id}/quotes` | authorized role, validated items, expiry, version |
| POST `/staff/jobs/{id}/qa` | supervisor signoff, tests/notes, version |
| POST `/admin/payments/{id}/refund` | finance permission, amount, reason, idempotency, policy and captured limits |
| POST `/admin/assisted-authorizations` | allowlisted action/resource, exact current snapshot, minimal reviewed ownership/acknowledgment evidence, staff recorder; pending one-use record under doc 50 §6.1, not an account/session |
| POST `/admin/bookings/{bookingId}/quotes/{quoteId}/assisted-decision` | `{authorizationId, expectedVersion, decision}`; explicit assisted-action permission, branch and customer/guest ownership proof; atomically consume authorization and record customer decision, staff recorder and audit |

## Vendor-facing (strict tenant and assignment scope)
| Method/path | Request / response |
|---|---|
| GET `/vendor/assignments` | Own paginated redacted records; membership inferred from server, not trusted vendor ID |
| GET `/vendor/assignments/{id}` | Scoped redacted DTO (no contact data ever in generic response) |
| POST `/vendor/assignments/{id}/accept` | expected version + idempotency; active membership, vendor status, expiry, capacity, valid matching consent |
| POST `/vendor/assignments/{id}/decline` | allowed reason, version; return to intake |
| POST `/vendor/assignments/{id}/contact` | explicit reveal action, server checks active authorized acceptance and consent; minimal authorized contact fields, audit, no-store |
| POST `/vendor/assignments/{id}/followups` | outcome code, next followup time, sanitized note; active scope |
| POST `/vendor/assignments/{id}/outcome` | allowed outcome, reason, optional vendor-reported amount; record event, close according to policy |
| PATCH `/vendor/profile` | own editable business fields only; capability/coverage edits require approval |

Example redacted assignment:
```json
{"assignmentId":"uuid","reference":"BR-DEMO-0001","vehicle":{"category":"electric-scooters","brand":"Demo Brand","model":"Demo Model"},"city":"Bangalore","service":"battery-diagnostics","urgency":"normal","state":"offered","expiresAt":"2027-01-01T05:30:00Z"}
```
No customer name, phone, email, exact address, free text, PIN if identifying, VIN or attachments in this payload. Contact reveal is separate and only returns fields permitted by recorded specific recipient consent. Never put contact data in responses to expired/closed offers.

## Concurrency, validation and abuse
Use client-supplied idempotency key scoped to authenticated actor or verified guest/session + endpoint, store request fingerprint and result; same key/different payload -> 409. Validate transition using conditional SQL and an atomic D1 batch with failure guards (doc 28); use optimistic version field for concurrent editing. Verify row ownership and scope before data fetch/release. Rate limit intake/search/login/reveal by suitable server-side identifiers; apply upload MIME/content checks, malware scan/quarantine, size limits. Verify webhook authenticity before parsing/processing according to provider docs. Avoid unrestricted arbitrary query/sort fields. Test direct APIs, Astro actions and server repository scope independently.

## Analytics API extension (v3)
See doc 17 for typed event intake, scoped reports, integration status, saved reports, export and refresh contracts. Do not accept arbitrary SQL/filters. Server-side permission checks, cache partitioning, validation, rate limits, idempotency, consent and no-PII payload rules apply. Internal job endpoint is authenticated and leased.

## V3 implementation note
Astro `src/pages/api/v1` endpoints use `APIRoute` handlers; Better Auth owns `/api/auth/*`. Return 401/403/404 according to scope policy and never leak object existence cross-tenant. Private file download should reauthorize at request time and stream R2 via Worker; presigned URLs are exceptional and time-limited (doc 23).

## V4 external API extensions
Doc 41 defines explicit `/api/v1/partner/*` routes, separate from browser routes above. External bearer credential is scoped and subject to record/field authorization and consent; contact reveal remains POST in both contracts. Docs 42/44 define signed events and API/OAuth grants; doc 43 defines MCP tools calling the same services (no contact reveal tools at launch). Doc 29 extends `/api/auth/*` using installed Better Auth plugin handlers. Docs 33–39 extend scoped internal CRM APIs. OpenAPI only exposes implemented endpoints; test actual contract before enabling partner access.

## V4.1 authentication settings and guest contracts
See doc 50 for `GET /api/v1/auth/capabilities` (safe public effective capabilities), `GET/PATCH /api/v1/admin/settings/authentication` (security permission, recent MFA for writes, expected version, reason), provider readiness check and scoped guest session/claim flows. Guest resource grants allow only defined operations; protected `/me/*`, privileged and partner endpoints are never authorized by guest session. Direct Better Auth `/api/auth/*` routes and callbacks enforce identical server-side feature gating. No generic config API or public secret reads.

## V4.2 internal API extension
Implement doc 52 settings/readiness/activate/pause/history APIs and same-origin no-store public content policy endpoint. Reuse standard validation/error envelope, revision/idempotency, CSRF, RBAC and audit; no partner API access to control ads. Doc 54 extends authorized analytics report and refresh endpoints. Public policy exposes only reviewed placement metadata, never credentials, private records, earnings or sensitive parameters. Excluded route checks authoritative.

## V4.3 physical operations and case contracts

Docs 57–59 define the full proposed internal endpoint contracts; their domain services reuse the same authorization, guarded D1 batches, idempotency and evidence rules. Key route families under `/api/v1`:

| Family | Required boundary |
|---|---|
| `/admin/assets`, `/admin/assets/{id}`, `/admin/assets/intakes` | Scoped identity/receipt, no public serial or QR lookup; doc 57 |
| `/admin/assets/{id}/identity`, `/admin/assets/{id}/transfers`, `/admin/asset-transfers/{id}/{action}` | Typed identity correction or explicit approve/cancel/release/receive action, current versions, source/destination scope and active-movement guard; no arbitrary action string |
| `/admin/assets/{id}/holds`, `/admin/asset-holds/{id}/release` | Asset-scoped restriction and designated reviewed release; expected asset/hold versions, audit and current hold predicates; no quantity duplication or implicit stock release |
| `/staff/jobs/{id}/assets`, `/admin/assets/{id}/dispositions`, `/admin/asset-dispositions/{id}/{action}` | Assigned job/approved quote and fitment or specific owner/receiver/safety evidence; doc 57 enumerates supported actions |
| `/admin/cases`, `/admin/cases/{id}`, `/admin/cases/{id}/{action}` | Scoped canonical case CRUD/allowed transition, assessment, remedy proposal, return authorization or reopen; no private-record access inferred from submitted references; doc 58 |
| `/admin/case-remedies/{id}/approve`, `/admin/case-returns/{id}/{action}` | Correct separate assessment/remedy/receiving authority, item quantity and current terms/transport evidence; finance execution remains the existing refund service |
| Receiving/cost/supplier-return routes in doc 59 | Existing inventory/finance scopes, actual receipt and verified cost, no direct balance edit or duplicate cost ledger |

`{action}` in this index is shorthand only: expose the individually enumerated routes in docs 57–59, never a generic client-controlled method dispatcher. Include only implemented routes in generated contracts. No new partner or MCP method is authorized; no bulk vendor/customer export. Lists and detail/download endpoints return no-store minimal projections and reauthorize every private attachment. Case, asset and supplier records remain absent from public search, third-party analytics payloads and advertising.

Assisted operations consume the doc 50 authorization for its exact resource, version, action and snapshot once; expired/revoked/mismatched evidence fails. They never call `/me/*` as an impersonated customer or create login access. Releasing an already approved asset/remedy later checks the immutable approval and current safety/ownership conditions; it does not reuse a consumed authorization as a general grant. A material change invalidates that approval and requires new evidence.

Starting an approved rework remedy calls the canonical repair service to create one new booking/job pair with `parent_job_id` and `support_case_id`, under expected case/remedy versions and a stable action idempotency key. It does not reuse the original booking's unique job/lead relationship or rewrite original completion. All physical issue/handover/disposition services check applicable active asset/stock holds inside their guarded mutation; a case transition or correction endpoint cannot bypass them.
