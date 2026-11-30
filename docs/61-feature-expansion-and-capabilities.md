# 61 — Feature expansion and capability contracts (V4.3)

## Binding expansion requirement
Build the first release so later locations, categories, branches, products, vendors and approved integrations can be added without duplicating the application. Preserve every feature family in docs 01–60. A deferred feature remains documented and visible as Planned to authorized administrators; it is not deleted from scope or presented to customers as working. Doc 13 controls implementation order and release profiles; doc 60 controls operating readiness. This document defines the common expansion rules.

Use the existing modular Astro/React application, D1 domain services, Better Auth, R2 and scheduled Worker. No new database subscription, public marketplace, microservice estate or mobile app is required by this expansion specification. A future change in business model, such as selling this software to unrelated businesses, requires its own tenancy and privacy design; multi-branch support must not be mislabelled as independent-tenant isolation.

## Capability registry and settings
Maintain a typed capability registry with stable machine keys, human labels, specification references, owning domain, declared dependencies, allowed roles, implementation version, applicable environment, release profile, readiness checks and rollback behavior. Example keys: `repair.intake`, `repair.workshop`, `inventory.receiving`, `support.cases`, `referrals.vendor`, `commerce.checkout`, `reports.advanced`, `integrations.partner_api`, `integrations.crm.zoho`, `integrations.mcp.read`, and `monetization.adsense`. Keys are examples until reconciled with existing flags; record a single mapping in the implementation.

Keep this registry as metadata and a computed readiness view over the authoritative domain settings. It does not create a second editable source of authentication, consent, monetization or inventory policy. Docs 50 and 52 remain authoritative for their settings and locked controls. Registry metadata contains no credentials and accepts no arbitrary scripts, SQL, URLs or permission definitions from a browser.

| State | Meaning |
|---|---|
| Planned | Specified, implementation not yet complete; no working public action |
| In development | Local implementation and synthetic tests underway |
| Tested | Relevant runtime and staging evidence exists for a recorded version |
| Needs configuration | Implementation exists but approved environment/provider/business inputs are incomplete |
| Ready | Dependencies, tests, inputs and authorized release decision are recorded |
| Enabled | Current effective policy permits operation in this environment |
| Paused / Blocked | New actions denied due to an operator stop, failed dependency or withdrawn readiness |
| Deprecated | Replacement and migration/recovery plan published; access removed only through that plan |

Separate desired enablement, implementation status and effective availability. Effective availability requires current implementation/readiness, satisfied dependencies, domain authorization, release approval and absence of an applicable stop. A true flag cannot bypass per-record fitment, safe transport, stock, payment, customer ownership or named-vendor consent. Changing state or credentials invalidates affected readiness according to its policy. Re-evaluate sensitive dependencies at the authoritative mutation/read point; public caches and KV are not policy authority.

For each capability document what happens to work already in progress when paused. For example, pausing new checkout must not discard captured-payment reconciliation or the authorized refund path; stopping referrals denies new contact disclosure and invokes the existing handling of previously disclosed data. Disable only the intended operations, preserve recovery/audit and communicate the actual customer state. Never silently switch on a dependency or charge a paid provider to enable a feature.

The admin capability view should show owner, reason blocked, dependency, relevant test evidence, last review and permitted next action. Use the existing domain settings pages for changes. Planned integrations may show documentation but must not have fake Connected badges, fabricated dashboards or enabled customer controls.

## Location, service and branch expansion
The canonical hierarchy remains state -> city -> optional area, with stable database IDs and parent relations. Keep service coverage, workshop branches and delivery zones separate. A new state/city is a data/configuration operation; no copied source folders or separate database per city. Preserve existing `/karnataka/bangalore` routes and Bengaluru aliases.

For each new service area require actual coverage, assigned operational owner, qualified capability, support contact, available service mode and reviewed public content. Store future areas as drafts. Branch-specific hours, holidays, capacity and policies must be explicit; adding a city does not give it every service, vendor, stock item or nationwide shipping entitlement. Use current branch membership checks across records, assets, cases, reports, exports and files. Multi-branch reports require an authorized aggregate scope; do not trust a client-supplied branch ID.

PIN-based delivery eligibility is distinct from repair eligibility. India is the current operating market, INR is the launch currency, and Indian business dates use the configured Asia/Kolkata reporting calendar while timestamps stay UTC. Future countries/currencies require reviewed financial, payment, legal and routing changes; they are not activated by changing a country label.

## Vehicle, product and evidence expansion
Add vehicle categories, brands, models, variants and typed attributes through reviewed taxonomy and imports. Stable IDs survive display-name edits, aliases and discontinued models. Keep model/variant/battery revision distinct. Do not embed a fixed list of brands or cities in form components or authorization rules.

Use doc 06 evidence revisions, owner/review dates and typed dependency links for every fitment-sensitive expansion. New supplier records and cost sources use doc 59; new physical units and service history use doc 57. Expanding the catalogue never automatically expands proven serviceability or stock. Changed safety/fitment evidence can block affected checkout and fulfillment regardless of feature flags.

Extensible attributes must remain typed, unit-aware and validated by category-specific schemas. Never treat arbitrary metadata or equal electrical values as compatibility evidence. New product classes, units of measure, warranty types or fulfillment modes require reviewed validation, authorization and migration tests before they become selectable in production. Business reason codes may be configuration; financial and safety state transitions remain governed domain logic.

## UI, localization and channels
Use reusable service, location, product, case and portal templates with accessible components and explicit empty/error/loading/unconfigured states. Text and formatting are translation-ready for English initially and Kannada/Hindi later. Translation does not verify a technical claim; source/evidence and review state follow the translated record. Decide locale routing, canonical/hreflang and redirect policy in a recorded migration before adding language URL prefixes; keep existing URLs stable.

New customer channels reuse the same typed server services and permissions. A future mobile app can use reviewed versioned APIs, but mobile-specific identity/session storage, push permissions, offline conflict handling and release distribution need a separate implementation gate. No client, including an admin frontend or mobile app, receives direct D1 bindings or server credentials.

## Contracts for API, events and data migrations
- Reuse canonical contacts, leads, bookings, jobs, assets, cases, inventory, quotes and payments. Integrations use external-ID mapping, not a second authoritative business database.
- Stable REST resource IDs and documented response schemas support additive optional fields. Existing clients must not break on additive fields; breaking behavior requires a versioned contract and migration/deprecation window. `/api/v1/partner` remains distinct from internal browser APIs; a new internal field does not automatically become partner-visible.
- Each event has stable event ID, type, schema version, canonical entity ID and committed occurrence time. Use the existing durable outbox, idempotency and reconciliation contracts. Event schema changes need consumers/replay tests; do not place serials, contact details or private documents into general-purpose external events.
- Webhooks, CRM adapters and MCP invoke the same scoped domain services. Start with one actual provider at a time. Third-party availability, licensing, authentication and API limits require current official documentation and the actual configured account. No integration is marked Supported merely because a spec exists.
- Use additive reviewed migrations first, validate old/new code compatibility, backfill in bounded resumable batches, record invariants and only remove obsolete fields after the deprecation plan. Maintain an export/data dictionary and recoverable schema history. Never reset a live database to adopt a new feature.
- Default-deny projection and field permissions apply to every new relation and endpoint. A new asset or support table is private until explicit roles and cases authorize it. Import/export, file access, analytics and integration schemas are included in each feature review.

## Feature families retained for later releases
| Family | Existing plan and future path |
|---|---|
| Geographic growth | Karnataka cities, additional Indian states, verified branches and independently approved vendors |
| Catalogue and commerce | More verified model/revision data, spare categories, receiving, eligible checkout, warehouses and proven fulfillment |
| Workshop and fleet | Asset history, after-sales cases, fleet inquiries, later capacity/appointment planning and approved maintenance workflows |
| CRM and reporting | Deeper pipeline/task reports, cohort analysis, documented margins, Google reporting sync and approved campaigns |
| External integrations | Partner REST/OpenAPI/webhooks, individual CRM adapters, Zapier/Make/n8n recipes and developer portal |
| MCP | Authenticated scoped reads first; only separately approved limited writes with current authorization and exact human approval |
| Authentication/channels | Optional email/SMS/WhatsApp OTP and notification channels after provider, cost and security gates; launch defaults stay unchanged |
| Monetization | Reviewed editorial AdSense, direct sponsorships and affiliates under the existing independent policies |
| Localization/mobile | Translation-ready labels now; language publication and mobile clients after their own reviewed designs |

This table preserves options; it is not a claim of complete code, provider access, demand or revenue. Unapproved commissions, public vendor stores, lending, automatic fitment and hazardous DIY tools remain outside the approved initial scope.

## Measured scaling and costs
Use doc 27 for current account quotas and costs; record actual request/CPU usage, indexed database latency, contention, file volume and queue age. Increase capacity or introduce services because a measured workload and an approved budget justify them. The $5/month base target is not a nationwide full-platform cost guarantee.

Keep core transactional entities in one D1 database while this design meets the measured workload. Reports/search can be derived from canonical records with documented freshness and rebuilds. Do not split order, stock, consent or assignment transactions across databases without a reviewed consistency design. A future database/platform migration needs explicit schema mapping, trial export/restore, reconciliation, cutover, rollback and operator approval; no automatic production dual-write. Additional caches, Queues, Durable Objects, a search service or managed PostgreSQL are options to evaluate, not mandatory V4.3 dependencies.

## Acceptance for expansion readiness
1. Add a synthetic second city, branch and vehicle category in staging using reviewed data/configuration; show correct routes and capability limits without copying page source or exposing draft locations.
2. Prove branch A/B scope for assets, jobs, support, receiving, reports and downloads. Confirm that vendor permissions remain assignment-specific and separate from branch staff.
3. Show Planned, Blocked, Ready, Enabled and Paused for representative fake capabilities. Test missing dependencies, revoked readiness, concurrent settings writes, direct-API attempts and recovery behavior without any real external send.
4. Upgrade one schema/event/API fixture additively and prove existing clients/records still work; recover from an interrupted backfill without duplicates or production resets.
5. Add a typed public page kind and metric through the classification/registry process in docs 16–18; verify privacy, no-PII events, canonical metric grain and default-denied monetization until separately reviewed.
6. Record the next capability, reason, dependencies, accountable owner, cost review, test plan and rollout/reversal plan in BUILD-STATUS/DECISIONS. Passing a static specification check is not passing these implementation tests.
