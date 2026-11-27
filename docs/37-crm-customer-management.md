# 37 — Customer, company and relationship management

## Profiles
Use one customer identity/profile master; contacts can exist before verified account, linked after proof of ownership. B2C profile: display name, verified channels, locality/PIN, contact preferences, vehicles, lead/repair/order/quote/warranty references, consent history. B2B fleet company: legal/trade name, business identifier only when needed, contacts and their relationship roles, service location, billing info restricted to finance, fleet vehicles and active contracts if approved. Do not infer sensitive demographic attributes or enrich with scraped personal data. Allow customers to update own contact via verified auth flow.

## Data relationships
Reuse docs 05/28 customer and vehicle records. Extend `crm_companies(id, name, normalized_name, owner_scope, status)`, `company_contacts(company_id, contact_id, relationship_role, verified_at)`, `customer_tags`, `customer_tag_links`, `customer_merge_requests(id, source_id, target_id, evidence_ref, state, requested_by, reviewed_by)`. Unique keys and scoped joins; preserve source IDs and historical evidence during merge. Company membership does not grant access to another person's private order without documented entitlement. Vendor not owner of shared customer master.

## Features
Global CRM search on normalized identifiers and approved fields; pagination and safe masked search results. Customer 360 timeline, fleet vehicles, consent/preferences, repeat customer count, follow-up tasks. CSV import preview with validation, duplicates, consent provenance and row-level error file accessible only to authorized importer; no auto-marketing opt-in on import. Export requires specific permission, purpose, limited fields/date scope, audit and expiring download; vendor bulk export forbidden. Deletion/rectification process reviews accounting/legal retention and downstream connectors; propagate suppression/withdrawal and track vendor deletion requests without claiming already exported data can be recalled.

## Acceptance
Phone/email duplicate and ownership collision handling; linking does not merge silently; company-role cross-tenant attacks fail; duplicate import idempotent; revoked contact not available to vendor; masked export and deletion workflow audited. Test that customer account history uses verified ID rather than guessed contact string. Privacy notice and retention schedule approved before launch.
