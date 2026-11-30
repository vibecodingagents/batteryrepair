# 33 — Custom CRM architecture and lifecycle

## Objective and boundary
One internal CRM for repair, replacement/parts quote, fleet inquiries, approved vendor referrals and after-sales cases. Canonical `leads`, customers, consent, assignment, quotation, order, repair and support-case records remain in D1. Do not create parallel lead or customer masters. No public vendor marketplace. Existing `/admin/leads` and `/admin/vendors` routes remain canonical or redirect to the same protected view, not duplicate data. Complaints and warranty work use the single case model in doc 58; they are not automatically new sales leads.

## Workspace
`/admin/crm` dashboard; leads table and detail/timeline; contacts/companies; opportunities/pipeline; quotations; tasks/calendar; communications; support cases; campaign and analytics; settings (fields, stages, scoring, source, SLA); integrate with `/staff` assigned tasks. Vendor CRM view exposes only own active assignment and permitted outcome updates, with no new support-case or asset entitlement. Customer view shows own request, quote, reviewed case and status. Admin sees scoped branch records; sales lead owners cannot self-grant admin, finance, case-assessment or export permission.

Use canonical lead lifecycle from doc 10: new -> needs_info -> qualified -> in_house or referral_pending -> referred -> won/lost/closed, with spam/duplicate closure. `qualified` requires verified/confirmed contact, service intent, scope and safety triage; not a purchase. Assignment, repair/order, support-case and remedy states remain separate. Opportunities represent potential commercial outcome, not repair or complaint state. See doc 34 for pipeline and doc 58 for cases. Every transition records actor, prior/new state, reason, UTC timestamp, version and source; D1 guarded batches with audit and outbox.

## Data extensions (logical; reconcile existing schema)
`crm_opportunities(id, lead_id, contact_id, company_id nullable, owner_id, branch_id, stage, expected_paise nullable, probability_bps nullable, expected_close_at, version, created_at, closed_at, loss_reason)`; `crm_tasks(id, lead_id nullable, opportunity_id nullable, assigned_user_id, due_at, state, completed_at, reason)`; `crm_activities(id, subject_type, subject_id, actor_id, kind, occurred_at, summary_redacted, visibility)`; `crm_stage_history`, `crm_source_attribution`, `crm_tags`, `crm_tag_links`, `crm_merge_history`. Add indexes by tenant/branch/owner/status/due date and unique external event IDs. Foreign keys use existing IDs. No arbitrary JSON fields can override ownership or consent.

## Qualification and assignment
Use doc 10 scoring weights, threshold 70 proposed, not a substitute for mandatory safety/contact/intent checks. Route own workshop first if suitable and desired. For external route, named-vendor consent, verified capability and active exclusive assignment required; manual default. Set new lead owner or intake fallback, response SLA default 2 business hours with IST calendar; tasks and reminders in doc 35. Review duplicates by normalized verified contact + vehicle/intent + time window; never merge accounts based only on similar names. Maintain original attribution and consent evidence.

## Acceptance
One inquiry creates one canonical lead even on retries; repair/quote/payment and referral statuses stay consistent. Scope checks on lists, detail, search, export, tags, notes and timeline. Unassigned queue cannot lose leads; audit history and manual conflict resolution. No CRM subscription needed; external connectors are optional.

## V4.3 cases and operational links

Reuse existing CRM tasks/communications with typed `support_case_id` links; doc 58 owns `support_cases`, assessments, remedies and return authorizations. Contacts/companies are also reused for doc 59 suppliers and doc 57 verified receivers, with purpose-specific role/capability review; being an approved supplier does not make a company an approved battery receiver or lead recipient. Asset, receiving, job and case links use stable IDs, branch scope and private evidence. A customer complaint cannot grant access to another customer's order merely by supplying its reference.

Extend the internal timeline with minimal committed case/custody/receiving event references, not copied serials, contact records or documents. New cases have an owner/fallback and response task; reopening preserves the earlier outcome. Verify that case resolution cannot execute an unapproved refund, stock release or repair. Future branch/channel/CRM expansion reuses canonical services and outbox; any external field mapping/disclosure requires a separate reviewed scope, consent and release gate. Cases and assets stay excluded from partner/MCP by default.
