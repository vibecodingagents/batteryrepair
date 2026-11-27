# 01 — Product requirements

## Product definition
BatteryRepair.in is an India-focused EV battery repair, diagnostics, replacement and component retail platform. It operates its own services and store; approved external vendors may receive selected referrals through a private portal when the customer explicitly agrees. Customers must know when an external vendor, rather than BatteryRepair.in, will provide service.

**Proposed tagline:** Repair. Replace. Recharge.

## Users and goals
| User | Primary goal |
|---|---|
| EV owner | Identify model/variant, find a suitable battery/part or request repair |
| Fleet manager | Submit multi-vehicle maintenance inquiries |
| Customer with account | Track repairs, approve quote, pay, view invoice/warranty |
| Intake staff | Qualify inbound requests, create jobs, route leads |
| Technician | Inspect assigned jobs, document findings and tests, request parts |
| Store staff | Manage products, stock and fulfillment |
| Admin | Manage catalogue, branches, roles, leads, orders, content, audit |
| Vendor manager/user | Receive authorized assignments, accept/decline, follow up and report outcomes |

## Scope and sequencing
- MVP: public site, state/city service lookup, vehicle catalogue, finder, quote/repair requests, customer status, admin catalogue and intake, service records, vendor onboarding and manual single-vendor lead assignment, scoped vendor inbox. Enable only confirmed Bangalore coverage. All other locations are draft.
- Next: verified stock and checkout, diagnostic/quotation workflows, workshop inventory, optional payment gateway and notifications, qualified partner routing automation, fleet inquiry workflow. These are within the build kit; order is in the roadmap.
- Later: additional states/cities, warehouses, automated lead distribution, optional partner billing, mobile apps. Do not require these for the first release.
- Out of scope initially: open marketplace, public vendor profiles, vendor self-publishing products, battery design tools, DIY repair instructions, automated fitment guesses, third-party dropshipping marketplace, lending, paid lead auction, automatic commissions.

## Public functionality
- State/city/PIN availability selector; distinguish workshop services from shipping coverage. Location choice persists without forcing a location redirect.
- Find vehicle by category, brand, model, year and variant, and select repair / replacement / spare parts / diagnosis.
- National, reusable vehicle and product pages; local service pages only for confirmed offerings.
- Product search by name, aliases, SKU, OEM part number, verified compatibility and typed technical attributes. Show price/stock only from actual published records.
- Book service or request fitment quote; guests may submit with abuse controls. Account access requires identity verification. Provide clear reference and next step.
- Customer can approve/reject versioned quotes, view allowed repair updates, track orders, invoices and warranties. No sensitive internal technician or vendor notes exposed.
- Explicit optional referral permission with scope and consent evidence; refusal does not block the in-house inquiry. For an unserved location, explain availability and offer a referral only if an approved matching vendor exists or explicitly offer a consented future contact option.

## Admin and operational functionality
Catalogue CRUD with validation, CSV import staging, verification and publish workflow; inventory and quote controls; service region configuration; lead inbox, dedup review, manual vendor assignment, SLA monitoring; customer requests, technician job tracking and audits; vendor approval and scope; notifications and reports.

## Success criteria
A real user can find their vehicle or select unknown model, see safe relevant actions, submit a request, receive a reference, and track it after verification. Staff can process the request end to end. A vendor can see only their own assigned redacted leads; approved acceptance with valid consent reveals authorized contact data; expiry/revocation removes future access. No public claims of service, stock or fitment are made without evidence. All flows work on mobile and desktop, including empty, error and loading states.

## Open business decisions (do not invent)
Legal company name, GST and billing details, workshop address/operating hours, service radius/PINs, categories and certified capability, inventory/suppliers, pricing and diagnosis fees, collection/shipping policies, warranty and returns, customer support numbers, vendor agreements, lead sharing consent text and retention, monetization, production domain DNS. Keep launch gated on the relevant approvals.

## Required analytics (v3)
Admin has centralized business and website analytics under `/admin/analytics`, covering all public pages, finder/search, inquiries, service coverage, repairs, sales, inventory, vendors, SEO and marketing. All source attribution, privacy and access restrictions in docs 16–21 are launch requirements. Reporting integration can be unconfigured without blocking the business website. Do not claim real numbers from fixtures.

## V4 functional extension
Implement customer mobile/email OTP, optional Google sign-in and privileged MFA (29–32); internal CRM including pipeline, tasks, communication, contacts, reporting and permission-based campaigns (33–39); scoped partner REST/OpenAPI, signed webhooks, provider adapters, synchronization, developer portal and remote MCP (40–49). This extends, not replaces, the first-party store and private vendor referral model. Optional integrations are not required for internal operations to launch. P1 connectors are prioritized; remaining connectors are staged backlog. All live side effects and external credentials require separate release approval.
