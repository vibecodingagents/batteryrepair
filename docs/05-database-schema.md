# 05 — Cloudflare D1 / SQLite data model

## Conventions
Use TEXT primary keys (UUID generated in application unless natural code explicit; auth IDs follow Better Auth schema), INTEGER UTC epoch milliseconds for created_at/updated_at, FK constraints, NOT NULL and CHECK. Add integer version columns to mutable records with optimistic-concurrency contracts (including leads, assignments, bookings, jobs and inventory). Store money as INTEGER INR paise within JS safe-integer bounds; PIN as six-character TEXT, years INTEGER, measured values as documented scaled integers or validated decimal text. Do not use floating point for money. Use checked enums or reference tables for statuses. Soft archive published catalogue and business entities; never silently delete orders, consent, diagnostic or audit history. Implement retention/anonymization where required. `status` of publishable data is draft, review, published, archived; visibility also depends on verified readiness. Migrations define exact SQLite DDL, indexes, triggers and constraints; server repositories enforce access; this file is the logical schema, not executable SQL.

## Identity, location and coverage
| Table | Required columns / important constraints |
|---|---|
| profiles | id references Better Auth user table ID (use actual generated table name), display_name, contact preferences; private |
| role_memberships | user_id, role, branch_id nullable, active; unique scope; server managed |
| states | id, name, slug unique, type state/UT, publish_status |
| cities | id, state_id, name, slug, publish_status; unique(state_id,slug) |
| service_areas | id, city_id, name, slug, publish_status; unique(city_id,slug) |
| area_pincodes | area_id, pin; unique(area_id,pin); validated source |
| branches | id, city_id, name, address, hours, contact, active, readiness_verified_at |
| services | id, slug unique, category_id nullable, name, description, hazard_class, publish_status |
| service_coverage | branch_id, service_id, area_id, mode workshop/pickup, active; unique per scope |
| shipping_zones | pin, product_risk_class, delivery_mode, carrier_rule, active; independent of service_coverage |
| url_aliases | old_path unique, canonical_path, active; reject loops |

## Catalogue and evidence
| Table | Required columns / constraints |
|---|---|
| vehicle_categories | id, slug unique, name |
| vehicle_brands | id, slug unique, name |
| vehicle_models | id, category_id, brand_id, name, slug, market, lifecycle_status, publish_status; unique(category_id,brand_id,slug) |
| vehicle_variants | id, model_id, name, slug, model_year_from/to nullable, generation, OEM variant code nullable, publish_status; unique(model_id,slug); range valid |
| data_sources | id, source_type, url_or_document_ref, retrieved_at, notes, license_status |
| battery_specs | id, variant_id, pack_role traction/auxiliary, OEM_pack_number nullable, voltage_v, capacity_ah, energy_kwh, chemistry, connector_protocol, revision, source_id, verification_status, verified_by, verified_at; allow multiple variants/revisions, never assume equality |
| product_categories | id, parent_id nullable, slug unique, name, section batteries/spare-parts |
| products | id, slug unique, name, sku unique, primary_category_id, manufacturer, OEM_part_number, condition, risk_class, sale_mode checkout/quote/installation_only, price_paise nullable, currency INR, tax_class, publish_status, verified_at, warranty_policy_id |
| product_category_links | product_id, category_id unique pair |
| product_specs | product_id, voltage_v, capacity_ah, energy_kwh, chemistry, connector, other validated typed attributes |
| product_media | product_id, storage_key, alt, sort_order, license/source_id |
| product_compatibility | product_id, variant_id, pack_role, fitment_status unknown/pending/verified/rejected, source_id, evidence_notes, verified_by/at, restrictions, revision_scope; unique appropriate fitment/revision key |
| search_aliases | entity_type, entity_id, alias_normalized; maintain referential integrity via typed tables or trigger |
| catalogue_imports / import_rows | uploader, file key, checksum, status, raw row, validation errors, resolved ID, review decisions |

Verified fitment requires evidence, reviewer and applicable variant/revision scope. Product publish requires valid category, source/media rights, sale mode and safety review; checkout requires price and permitted fulfillment. Only expose approved public fields; keep proprietary supplier and verification notes private.

## Commerce
| Table | Key fields / constraints |
|---|---|
| warehouses | id, branch_id nullable, name, active |
| inventory | id, warehouse_id, product_id, on_hand, reserved, version; unique pair; 0 <= reserved <= on_hand |
| stock_movements | product_id, warehouse_id, delta, reason, actor, source_type/id, idempotency_key unique |
| stock_reservations | order_id, inventory_id, quantity positive, expires_at, status, idempotency_key unique |
| carts / cart_items | customer_id or protected guest token, product_id, variant_id nullable, quantity, unique cart/product/fitment |
| orders | public_reference unique, customer_id, state, totals_paise, currency, shipping address snapshot private, price_version, payment_mode |
| order_items | order_id, product_id, SKU/name/price/tax/warranty snapshots, quantity, verified_fitment_id nullable |
| payments | order_id or repair_invoice_id (one target), provider_order_id unique, provider_payment_id unique nullable, amount_paise, status, currency |
| payment_events | provider, provider_event_key unique, verified_at, payload_hash, processing status; restricted raw data if required |
| shipments | order_id, approved carrier, tracking reference, status, risk review |
| invoices / invoice_items | unique invoice number, order_id or repair_id, billing/tax snapshot, amount, status, restricted document key |
| warranties | product/repair reference, customer_id, start/end, scope_snapshot, terms_version |
| refunds | payment_id, provider_ref unique, amount, reason, status; enforce total refunded <= captured |

## Repair operations
| Table | Key fields / constraints |
|---|---|
| customer_vehicles | customer_id, variant_id nullable, make/model free text if unknown, serial/VIN optional private |
| repair_bookings | reference unique, customer_id nullable, lead_id unique nullable, branch_id, service_id, vehicle_id nullable, issue summary, preferred slot, status |
| repair_jobs | booking_id unique, branch_id, assigned_technician, safety_class, status, inspection timestamps |
| diagnostic_reports | job_id, version, private measurements/findings, customer_summary, reviewer, published_at; unique(job_id,version) |
| repair_quotes | booking_id, version, status, expires_at, total_paise, terms_snapshot; unique(booking_id,version) |
| quote_items | quote_id, service/product reference nullable, description, quantity, amount_paise |
| quote_decisions | quote_id unique, customer_id, decision, timestamp, approved_snapshot_hash |
| job_parts | job_id, product_id, quantity, status, stock_movement_id |
| repair_events | booking/job_id, event_type, actor, occurred_at, public_message nullable, internal_notes private |
| attachments | owner resource FK (typed join tables), storage_key, classification, uploader, scan_status, retention_until |

## Leads and vendors (see doc 10)
| Table | Key fields / constraints |
|---|---|
| leads | id, reference unique, source, category/service, state_id, city_id nullable, area_id nullable, pin nullable, variant_id nullable, safe structured summary, status, priority, owner_user_id, duplicate_of nullable, created_at |
| lead_contacts | lead_id unique, name, phone_normalized, email, verified_at, restricted contact notes; internal-only |
| lead_consents | lead_id, scope, vendor_id nullable, notice_version, status granted/revoked/expired, granted_at, revoked_at, expires_at, evidence_ref; immutable evidence / append-only changes |
| vendors | id, legal_name, display_name, approval_status, active, business verification metadata, agreement version, max_open_leads |
| vendor_memberships | vendor_id, user_id, role owner/agent, active; unique pair |
| vendor_coverage | vendor_id, city/area or approved pin, service_id, category_id, active, capability_verified_at; require valid location scope |
| vendor_assignments | id, lead_id, vendor_id, state, offered_at, expires_at, accepted_at, contact_released_at, closed_at, consent_id, created_by, routing_reason, policy_version |
| vendor_assignment_events | assignment_id, actor, from_state, to_state, reason, created_at; append-only |
| vendor_followups | assignment_id, actor, outcome_code, next_followup_at, note (PII-minimized) |
| lead_events | lead_id, actor, type, previous/new status, sanitized details, occurred_at |
| privacy_requests | customer/lead ref, action, verification_status, status, completed_at |
| notification_outbox | id, event_type, recipient_ref, template_id, safe payload, dedupe_key unique, status, attempts, next_attempt_at, lease_until |
| audit_events | id, actor, action, resource_type/id, request_id, outcome, sanitized metadata, timestamp; append-only |
| site_settings / content_pages | typed flags, policy version, publication state, change history |

Enforce one active vendor assignment per lead in MVP with a partial unique index on lead_id where state IN ('offered','accepted','contacted','in_progress'). Use the partial unique index and atomic guarded D1 batch writes for offers/acceptance; abort the entire batch on failed preconditions as specified in doc 28. Lead-contact release requires matching active membership, assignment, nonexpired consent explicitly covering that vendor, active vendor, and valid acceptance state. If general referral interest is collected, it is not sufficient for contact release; obtain named vendor authorization first. Vendor reassignment requires fresh consent covering new recipient. Record every release/access and revocation. Never give vendors direct SELECT on `leads`, `lead_contacts`, `lead_consents`, customer tables or attachments. Use carefully authorized projection/endpoint with minimal fields and no-store. Expose no database REST/RPC proxy; enforce scope in every server query and verify direct endpoint bypass tests. Store contact and attachment data separately from redacted lead summaries; do not include free-text customer input in vendor preview.

## Relationships overview
```mermaid
erDiagram
 STATE ||--o{ CITY : contains
 CITY ||--o{ SERVICE_AREA : contains
 VEHICLE_MODEL ||--o{ VEHICLE_VARIANT : includes
 VEHICLE_VARIANT ||--o{ BATTERY_SPEC : has
 VEHICLE_VARIANT ||--o{ PRODUCT_COMPATIBILITY : maps
 PRODUCT ||--o{ PRODUCT_COMPATIBILITY : fits
 LEAD ||--o| LEAD_CONTACT : has
 LEAD ||--o{ LEAD_CONSENT : records
 LEAD ||--o{ VENDOR_ASSIGNMENT : history
 VENDOR ||--o{ VENDOR_ASSIGNMENT : receives
 REPAIR_BOOKING ||--o{ REPAIR_QUOTE : versions
 ORDER ||--o{ ORDER_ITEM : contains
```

## Server authorization, constraints and indexing
Default deny; anonymous access only to explicit public projections filtered to published/ready fields. Customers access own records; staff scoped branch/job; vendor scoped assignment endpoint; admin granular privileges and audit. Do not rely on UUID secrecy. No database binding or account token in the browser. Use server-only repositories with explicit scope predicates, safe DTOs and tests for anonymous, authenticated and other-tenant identities. Index FK columns, (status,created_at), city+service coverage, product category/status, normalized SKU/OEM/alias, fitment (variant_id,fitment_status), inventory product/warehouse, customer order/booking, vendor assignment (vendor_id,state,expires_at), consent scope/status. Use unique idempotency keys for webhooks, stock movements, notification outbox and transactional mutations. Use guarded statements, version checks, constraints and atomic D1 batches for totals, active assignments and state transitions. Migrations and negative authorization/race tests required before production (doc 28).

## Analytics extension (v3)
Use doc 17 for analytics events, outbox, attribution, caches, sync runs, daily facts, cost snapshots and optional fee/spend ledgers. Apply the same server-side authorization, retention, monetary conventions and verified source rules. Do not duplicate or replace canonical order/lead/repair tables.

## V3 implementation note
V3 implementation: use Drizzle SQLite schema and reviewed D1 migrations. Use CHECK + integer booleans (0/1), JSON TEXT with validation where needed, and partial unique indexes (nullable scope requires explicit normalized uniqueness). Never depend on PostgreSQL-only types or stored procedures. See doc 28 for the concrete atomic write pattern and auth tables.

## V4 schema extensions
Integrate doc 29 library-generated auth/plugin migrations and rate buckets; doc 32 notifications; docs 33–39 CRM opportunities, tasks, company links, communications, campaign and activity records; docs 42, 44, 47 integration subscriptions/inbox, connections/grants, encrypted credential refs, action approvals, maps, external links, sync jobs/cursors/conflicts. These are logical extensions, not separate customer/lead masters. Reconcile table/column names with existing schema before generating migrations. Use TEXT IDs, INTEGER UTC milliseconds and paise, SQLite CHECK/FK/unique indexes; index owner/branch/vendor + status/due date. All additions in canonical D1 per environment, use atomic batch guards and audit/outbox in same mutation (doc 28). No raw OTP, plaintext external secrets or unnecessary PII in delivery/sync rows. External scope and consent checked on every read/write. Do not duplicate tables when earlier schema already covers a concept.
