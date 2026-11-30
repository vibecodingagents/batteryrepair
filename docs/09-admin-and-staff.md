# 09 — Admin, staff and customer portals

## Roles (least privilege, explicit permissions)
| Role | Allowed scope |
|---|---|
| Super admin | Manage roles, security flags, all business scopes; MFA, audit |
| Operations admin | Branch/service availability, repair pipeline, approved vendor assignment |
| Intake agent | Leads, contact verification, booking and qualification within assigned scope |
| Catalogue editor | Draft/import product, model and spec data; no independent fitment verification unless granted |
| Fitment reviewer | Approve/reject fitment and publish evidence within scope |
| Store/warehouse staff | Receiving, stock movements, approved holds/release, fulfillment and orders; minimum contact/address necessary, no automatic finance or QA approval |
| Technician | Assigned jobs/branch, diagnostics, job updates, parts request; no global contacts |
| QA supervisor | Safety release, inspection review, final quality approval |
| Finance | Invoices, payment reconciliation and approved refunds; no unnecessary lead export |
| Support/case owner | Scoped complaints, warranty/return cases, tasks and customer communications; separate assessment/remedy grants, no implied refund or QA authority |
| Vendor owner/agent | Own vendor memberships, scoped assignments only; never internal admin |
| Customer | Own verified account, vehicles, bookings, orders, quotes, privacy |

Use granular capabilities (e.g. `lead.assign`, `lead.contact.read`, `vendor.approve`, `fitment.verify`, `inventory.adjust`, `payment.refund`, `asset.transfer`, `asset.disposition.approve`, `case.manage`, `case.assess`, `case.remedy.approve`). A person may have multiple roles; scope must be checked per action. Only authorized admin grants access; suspended users and vendors lose access immediately on next request. Audit membership changes. New branches inherit no broad cross-branch access merely because their employees use the same portal.

## Admin screens
| Area | Features |
|---|---|
| Dashboard | Open leads, pending bookings, quote approvals, overdue jobs, inventory alerts, referral acceptance and outcomes; filters by date/branch |
| Leads | Unified inbox, contact/consent status, dedup review, priority, in-house vs vendor routing, follow-ups, SLA clock, assignments history |
| Repair | Queue, appointment calendar, branch, technician assignment, inspection, versioned quote, QA, physical asset/custody register and evidenced handover (doc 57) |
| Catalogue | Categories, brands, models/variants, evidence, specs, products/SKUs, compatibility matrix, import review, publish/unpublish |
| Locations | State/city/area/PIN, branch info, active services, pickup eligibility, shipping zones; preview and explicit publication |
| Inventory | Warehouse stock, supplier receiving, verified costs, movements, reservations, adjustments, held units and reviewed supplier returns (doc 59) |
| Orders | Payments, fulfillment, returns, refunds, invoices; restricted by role |
| Support cases | One CRM queue for complaints/warranty/returns/rework, owner/due date, assessment, remedy progress and reopened history; linked original repair/order (doc 58) |
| Vendors | Approval checklist, coverage/capabilities, users, availability, assignment policy, suspension, dispute/outcome review |
| Content/SEO | Pages, metadata, aliases, FAQs, sitemap/index readiness; review workflow |
| Reports | Funnel and repair KPIs, revenue, service capacity, vendor metrics, aggregate exports with permission |
| Users/Audit | Invitations, roles, access review, audit events, security alerts, privacy request queue |
| Settings | Business identity, hours, policy versions, safe feature flags, integrations; secrets not editable/displayed in UI |

Admin table UX: search, server pagination, filters, detail panel, actions with confirmation, validated forms, optimistic UI only where rollback is clear. Status labels derived from backend state; activity events show who, when and why. Audit sensitive views and writes. Export only necessary fields with explicit role and purpose; no vendor contact export.

## Staff portal
`/staff/jobs`: assigned list, urgency/safety flags, due times, check-in, diagnostics, private asset/custody evidence, attachments, parts request, linked rework task, job timeline and status. `/staff/calendar`: branch schedule. `/staff/inspections`: reports awaiting review or authored by technician. `/staff/parts`: request and status. Require supervisor approval for safety-sensitive transitions and QA; technicians cannot approve customer quote or mark payment captured. Assisted staff actions record evidenced customer assent under doc 50 §6.1, never staff approval disguised as the customer. Destination transfer staff see only the minimum authorized open-transfer details. No local offline PII cache initially.

## Customer portal
`/my-account` and subroutes: profile, verified contact, vehicle garage, bookings, quotes, orders, invoices, warranties, support, privacy. Every resource access uses authenticated customer ownership and an explicitly customer-safe projection. Guests can request a secure claim/verification flow or reviewed assisted service under docs 50/60; never make a booking reference or QR tag a bearer credential. Support cases share the same canonical CRM record (doc 58), without exposing internal allegations, costs or other parties' records. Account deletion/withdrawal requests flow through privacy review and legally required retention.

## Acceptance
A scoped technician cannot read another branch's job; vendor role cannot open internal pages or call APIs; editor cannot publish unverified fitment; unapproved vendor cannot receive leads; customer cannot view another account via guessed UUID; suspension removes authorization; admin actions record audit evidence; dashboard counts match canonical DB and exclude duplicate/spam leads where specified.

## Full-site analytics (v3)
Implement `/admin/analytics` and `/admin/settings/analytics` per docs 16–21. Add granular reporting grants (business, finance, vendor, marketing, configure, export), branch scope and source-specific restrictions. Vendor dashboards show own assignment aggregates only. Staff activity is measured from actual workflow events, not private session recording.

## V4 CRM and integrations
Add `/admin/crm` and child views (docs 33–39), integration settings (46), developer credential management (44/48), notification and auth policy configuration (29–32, 50). Split permissions for sales, contact access, marketing approval, finance, vendor review and integration management; never infer all from employee role. Staff task views scoped to assignment/branch. Privileged users require verified email/password + TOTP; customer login alternatives do not confer privileged access. Add CRM/partner integration audit and incident controls.

Add Settings > Security > Authentication (`/admin/settings/authentication`) with desired/effective flags, provider readiness, audit history and recent-MFA confirmation. Only authorized security administrators may modify policy; locked privileged MFA and recovery rules cannot be weakened. Doc 50 is the implementation contract.

## V4.2 admin monetization
Add Settings > Monetization, Analytics > Monetization and optional Sponsors/Affiliates operations. Explicit scoped permissions and recent MFA for activation; separate draft editorial reviewer, finance and activation authority. Never automatically grant vendor, staff, developer or MCP write access. Audit pause, revisions, approvals and exports. Doc 52 controls settings and locked page policy.

## V4.3 operational screens and acceptance

Use `/admin/repairs/assets` and `/admin/repairs/assets/[id]` for doc 57, `/admin/crm/cases` and its detail views for doc 58, and the existing inventory workspace for doc 59 receiving/cost controls. Avoid parallel copies of repair, order, contact or complaint data. Test branch/job isolation, role suspension, private evidence access, stale-version conflicts, duplicate physical allocation, unauthorized custody/disposition, unsafe return denial, and finance/QA separation. Initial owner setup and assisted customer actions follow docs 29/50/60. No new vendor, partner API or MCP entitlement is created by these screens.
