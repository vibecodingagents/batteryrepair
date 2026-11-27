# 33 — Custom CRM architecture and lifecycle

## Objective and boundary
One internal CRM for repair, replacement/parts quote, fleet inquiries and approved vendor referrals. Canonical `leads`, customers, consent, assignment, quotation, order and repair records remain in D1. Do not create parallel lead or customer masters. No public vendor marketplace. Existing `/admin/leads` and `/admin/vendors` routes remain canonical or redirect to the same protected view, not duplicate data.

## Workspace
`/admin/crm` dashboard; leads table and detail/timeline; contacts/companies; opportunities/pipeline; quotations; tasks/calendar; communications; campaign and analytics; settings (fields, stages, scoring, source, SLA); integrate with `/staff` assigned tasks. Vendor CRM view exposes only own active assignment and permitted outcome updates. Customer view shows own request, quote and status. Admin sees scoped branch records; sales lead owners cannot self-grant admin or export permission.

Use canonical lead lifecycle from doc 10: new -> needs_info -> qualified -> in_house or referral_pending -> referred -> won/lost/closed, with spam/duplicate closure. `qualified` requires verified/confirmed contact, service intent, scope and safety triage; not a purchase. Assignment lifecycle and repair/order states separate. Opportunities represent potential commercial outcome, not repair state. See doc 34 for pipeline. Every transition records actor, prior/new state, reason, UTC timestamp, version and source; D1 guarded batches with audit and outbox.

## Data extensions (logical; reconcile existing schema)
`crm_opportunities(id, lead_id, contact_id, company_id nullable, owner_id, branch_id, stage, expected_paise nullable, probability_bps nullable, expected_close_at, version, created_at, closed_at, loss_reason)`; `crm_tasks(id, lead_id nullable, opportunity_id nullable, assigned_user_id, due_at, state, completed_at, reason)`; `crm_activities(id, subject_type, subject_id, actor_id, kind, occurred_at, summary_redacted, visibility)`; `crm_stage_history`, `crm_source_attribution`, `crm_tags`, `crm_tag_links`, `crm_merge_history`. Add indexes by tenant/branch/owner/status/due date and unique external event IDs. Foreign keys use existing IDs. No arbitrary JSON fields can override ownership or consent.

## Qualification and assignment
Use doc 10 scoring weights, threshold 70 proposed, not a substitute for mandatory safety/contact/intent checks. Route own workshop first if suitable and desired. For external route, named-vendor consent, verified capability and active exclusive assignment required; manual default. Set new lead owner or intake fallback, response SLA default 2 business hours with IST calendar; tasks and reminders in doc 35. Review duplicates by normalized verified contact + vehicle/intent + time window; never merge accounts based only on similar names. Maintain original attribution and consent evidence.

## Acceptance
One inquiry creates one canonical lead even on retries; repair/quote/payment and referral statuses stay consistent. Scope checks on lists, detail, search, export, tags, notes and timeline. Unassigned queue cannot lose leads; audit history and manual conflict resolution. No CRM subscription needed; external connectors are optional.
