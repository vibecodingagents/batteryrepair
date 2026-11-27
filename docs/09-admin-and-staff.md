# 09 — Admin, staff and customer portals

## Roles (least privilege, explicit permissions)
| Role | Allowed scope |
|---|---|
| Super admin | Manage roles, security flags, all business scopes; MFA, audit |
| Operations admin | Branch/service availability, repair pipeline, approved vendor assignment |
| Intake agent | Leads, contact verification, booking and qualification within assigned scope |
| Catalogue editor | Draft/import product, model and spec data; no independent fitment verification unless granted |
| Fitment reviewer | Approve/reject fitment and publish evidence within scope |
| Store/warehouse staff | Stock movements, fulfillment, approved orders; minimum contact/address necessary |
| Technician | Assigned jobs/branch, diagnostics, job updates, parts request; no global contacts |
| QA supervisor | Safety release, inspection review, final quality approval |
| Finance | Invoices, payment reconciliation and approved refunds; no unnecessary lead export |
| Vendor owner/agent | Own vendor memberships, scoped assignments only; never internal admin |
| Customer | Own verified account, vehicles, bookings, orders, quotes, privacy |

Use granular capabilities (e.g. `lead.assign`, `lead.contact.read`, `vendor.approve`, `fitment.verify`, `inventory.adjust`, `payment.refund`). A person may have multiple roles; scope must be checked per action. Only authorized admin grants access; suspended users and vendors lose access immediately on next request. Audit membership changes.

## Admin screens
| Area | Features |
|---|---|
| Dashboard | Open leads, pending bookings, quote approvals, overdue jobs, inventory alerts, referral acceptance and outcomes; filters by date/branch |
| Leads | Unified inbox, contact/consent status, dedup review, priority, in-house vs vendor routing, follow-ups, SLA clock, assignments history |
| Repair | Queue, appointment calendar, branch, technician assignment, inspection, versioned quote, QA, handover |
| Catalogue | Categories, brands, models/variants, evidence, specs, products/SKUs, compatibility matrix, import review, publish/unpublish |
| Locations | State/city/area/PIN, branch info, active services, pickup eligibility, shipping zones; preview and explicit publication |
| Inventory | Warehouse stock, movements, reservations, adjustments and quarantine |
| Orders | Payments, fulfillment, returns, refunds, invoices; restricted by role |
| Vendors | Approval checklist, coverage/capabilities, users, availability, assignment policy, suspension, dispute/outcome review |
| Content/SEO | Pages, metadata, aliases, FAQs, sitemap/index readiness; review workflow |
| Reports | Funnel and repair KPIs, revenue, service capacity, vendor metrics, aggregate exports with permission |
| Users/Audit | Invitations, roles, access review, audit events, security alerts, privacy request queue |
| Settings | Business identity, hours, policy versions, safe feature flags, integrations; secrets not editable/displayed in UI |

Admin table UX: search, server pagination, filters, detail panel, actions with confirmation, validated forms, optimistic UI only where rollback is clear. Status labels derived from backend state; activity events show who, when and why. Audit sensitive views and writes. Export only necessary fields with explicit role and purpose; no vendor contact export.

## Staff portal
`/staff/jobs`: assigned list, urgency/safety flags, due times, check-in, diagnostics, attachments, parts request, job timeline and status. `/staff/calendar`: branch schedule. `/staff/inspections`: reports awaiting review or authored by technician. `/staff/parts`: request and status. Require supervisor approval for safety-sensitive transitions and QA; technicians cannot approve customer quote or mark payment captured. No local offline PII cache initially.

## Customer portal
`/my-account` and subroutes: profile, verified contact, vehicle garage, bookings, quotes, orders, invoices, warranties, privacy. Every resource access uses authenticated customer ownership. Guests can request a secure sign-in/verification flow; never make a booking reference a bearer credential. Account deletion/withdrawal requests flow through privacy review and legally required retention.

## Acceptance
A scoped technician cannot read another branch's job; vendor role cannot open internal pages or call APIs; editor cannot publish unverified fitment; unapproved vendor cannot receive leads; customer cannot view another account via guessed UUID; suspension removes authorization; admin actions record audit evidence; dashboard counts match canonical DB and exclude duplicate/spam leads where specified.

## Full-site analytics (v3)
Implement `/admin/analytics` and `/admin/settings/analytics` per docs 16–21. Add granular reporting grants (business, finance, vendor, marketing, configure, export), branch scope and source-specific restrictions. Vendor dashboards show own assignment aggregates only. Staff activity is measured from actual workflow events, not private session recording.

## V4 CRM and integrations
Add `/admin/crm` and child views (docs 33–39), integration settings (46), developer credential management (44/48), notification and auth policy configuration (29–32). Split permissions for sales, contact access, marketing approval, finance, vendor review and integration management; never infer all from employee role. Staff task views scoped to assignment/branch. Privileged users require verified email/password + TOTP; customer login alternatives do not confer privileged access. Add CRM/partner integration audit and incident controls.
