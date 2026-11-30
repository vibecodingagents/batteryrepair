# 13 — Implementation roadmap, release profiles and unique gates (V4.3)

## Rule and sources of truth
Build tested vertical slices against a selected release profile. Keep all 61 specifications as the product roadmap; a deferred capability remains Planned, never silently removed or represented as implemented. Read root instructions, this document, doc 60 operations and doc 61 expansion first, then all relevant domain dependencies before each slice. Track actual commands/results in BUILD-STATUS.md and architectural choices in DECISIONS.md. These documents are specifications, not passing implementation evidence.

This document controls sequencing. Doc 50 controls launch authentication and reviewed guest assistance, doc 52 monetization policy, doc 17 metric definitions, doc 06 catalogue evidence, docs 57–59 operations and doc 61 future capability contracts. Domain safety/privacy/authorization constraints apply to every profile. Resolve conflicts explicitly; do not use a feature flag or a newer appendix to weaken a locked control. All real external effects and production release require their applicable existing approvals and readiness.

## Release profiles: a concrete first finish line
Default planning target: **BANGALORE-REPAIR**. PUBLIC-INQUIRY is a deliberately limited earlier release if the owner chooses it; it accepts enquiries and gives honest next steps without claiming that unfinished workshop, checkout or referral workflows work. These profiles preserve the complete store/vendor/integration plan while making their activation independent.

| Profile | Required implementation and evidence | What it permits |
|---|---|---|
| PUBLIC-INQUIRY | CORE-FOUNDATION, AUTH-FOUNDATION, PUBLIC-CATALOGUE, INQUIRY-CRM, MONETIZATION-BASELINE and CORE-RELEASE applied to this scope | Verified Bangalore service information and useful catalogue, mobile enquiry/quote requests, secure guest submission, staff inbox/follow-up, approved customer access, basic operations dashboard and released-route tracking policy |
| BANGALORE-REPAIR | PUBLIC-INQUIRY plus WORKSHOP; PARTS-RECEIVING before stocked-parts consumption; support cases and approved terms/readiness from docs 57–60 | Actual battery intake/custody, diagnostics, versioned quotations including reviewed assisted approval, technician work/QA, handover, invoices/warranty and after-sales handling for approved capabilities |
| VENDOR-REFERRALS | Common gates plus VENDOR-REFERRALS and relevant vendor/communication tests; actual agreements, capabilities and named consent | Approved private vendor portal, exclusive offers, scoped contact reveal, follow-up and verified outcome/support handling |
| STORE-CHECKOUT | Common gates plus PARTS-RECEIVING, STORE-CHECKOUT and relevant support/payment tests; verified stock/prices/fitment, tax and carrier readiness | Eligible first-party product checkout, payments, fulfillment, returns/refunds and customer support; restricted packs remain inspection/quote only |

"Common gates" means CORE-FOUNDATION, AUTH-FOUNDATION, PUBLIC-CATALOGUE, INQUIRY-CRM, MONETIZATION-BASELINE and CORE-RELEASE for the selected combined scope. Profiles can be combined. Selecting referrals does not require activating retail checkout; selecting checkout does not grant high-voltage workshop capability. Record the selected profiles and every disabled capability. Profile changes require a revised readiness review, not a new copy of the website.

The compact daily dashboard shows new and overdue/unassigned enquiries, quotes needing follow-up, active/blocked/ready jobs, outstanding recorded payments, unresolved cases and system alerts as relevant to enabled profiles. Do not show synthetic zeroes for unimplemented modules. Complete public route classification, consent gating and operational event coverage are required for released features. GA4/GTM tracking can be effective only after configuration/consent; required internal business events remain independent of optional marketing consent. Full embedded GA4/GSC API reporting, forecasts and the larger BI suite are retained under REPORTS-ADVANCED and need not block first release; approved provider consoles can be used initially. Unconfigured provider state must be honest.

## Phase 0 — Foundation
Gate **CORE-FOUNDATION**:
- Inspect repo/status/lockfile and preserve existing work. Configure strict TypeScript, Astro + React, official Cloudflare adapter, accessible shared UI, validation, lint and supported production-like workerd preview.
- Create isolated local/staging D1/R2 resources/configuration and reviewed Drizzle/auth migrations. Record exact compatible versions. Pass doc 22/28 runtime, auth, guarded atomic batch, private file and scheduler spike; never assume a Node-only dev test proves Workers compatibility.
- Establish server-only scoped repositories, role/branch/vendor checks, idempotency, audit/outbox, safe logs/request IDs, no-store private responses and explicit default-deny route classification.
- Build typed domain capability/dependency metadata from doc 61, environment separation, configuration/readiness status, per-feature stop behavior and status/decisions records.
- Reproducible clean local install/migration/seed/build; fixtures synthetic, no secrets/real customer data. CI has relevant unit/integration, typecheck, build, secret/dependency and authorization checks.

Gate **AUTH-FOUNDATION** (before exposing protected operations):
- Implement doc 29/50 first-owner initialization and reviewed owner recovery, verified privileged email/password + TOTP, and customer email/password/link verification/recovery. Google becomes effective only when configured/tested.
- Build Authentication Settings, locked security controls, desired/effective/readiness status, current-policy checks, versioned saves and lockout protection. Guest sessions/grants and claim flows are scoped; phone/email/reference is not a login credential.
- Prove initialization races, invite expiry, verification/reset replay, account linking, direct auth-handler bypass denial, mandatory MFA, revocation and guest isolation. No SMS/email/WhatsApp OTP, MSG91 or WhatsApp account is needed for this gate.

Gate **MONETIZATION-BASELINE** (initial defaults and policy checks on every later release):
- Preserve Monetization Settings and typed policy with fake provider/readiness. Initial deployment and every unapproved channel/reporting integration default off; inert previews only on reviewed editorial templates. Later releases preserve previously authorized effective channels rather than resetting their policy, and revalidate their current readiness, consent, exclusions and pause behavior. Database migrations must not overwrite operator settings. Each newly enabled channel still requires its separate gate.
- Prove no live ad/affiliate/sponsor requests or compensated content on excluded routes, unconfigured/disabled/paused states or without required consent. No publisher account, ads.txt seller entry or agreement needed for this gate.

## Phase 1 — Public website and catalogue
Gate **PUBLIC-CATALOGUE**:
- Mobile-first home, repair/service/location pages, state/city/area hierarchy, vehicle category/brand/model/variant, useful product templates, finder and search with unknown-model path.
- Draft Karnataka/Bangalore and proposed areas; only actual approved coverage/content published. Stable national catalogue separate from service and delivery availability. Real subset of verified models/SKUs is sufficient; no invented data to meet a numeric target.
- Catalogue/coverage admin editing, import preview, evidence lifecycle/ownership/review dates, role separation and sales restrictions. Dynamic data-driven routes and aliases; invalid/draft location 404; no duplicate city/model/SKU page explosion.
- Safe metadata, canonical URLs, sitemap, genuine business/policy content, accessible keyboard/mobile empty/error/loading states. Full public route/event coverage registry, consent/no-PII tests and no tags on private boundaries.
- Staging evidence includes adding a second synthetic city/model through records without source duplication; production remains the approved actual coverage.

## Phase 2 — Enquiries, customer access and CRM
Gate **INQUIRY-CRM**:
- Validated repair/quote/fleet enquiry, location/safety eligibility, minimal contact, purpose/notice, anti-abuse and idempotency. Commit one canonical lead and resource owner; optional photo upload only when the approved scan/validation route is ready.
- Admin scoped inbox, qualification, manual follow-up/tasks, duplicate review, next action, SLA and basic customer-safe status after ownership verification. Phone-only intake has a documented reviewed assistance path; no private reference lookup.
- Canonical CRM contact/lead/opportunity relationships and communication timeline as needed for the profile, mock outbox first. No full campaign engine or external CRM adapter is required.
- Essential operational dashboard uses canonical doc 17 metrics; clocks, pending work, overdue work and evidence coverage explicit. Record every committed transition, even if optional browser analytics consent is declined.
- Prove cross-account/guest reads denied, duplicate retries safe, lost browser session handled through approved ownership/recovery, no unauthorized forwarding, and provider/network failures shown honestly.

PUBLIC-INQUIRY can proceed to CORE-RELEASE when its common gates pass. It cannot accept physical assets, take retail payments or disclose customer leads through unfinished capabilities.

## Phase 3 — Private vendor referrals (independent activation)
Gate **VENDOR-REFERRALS**:
- Approved vendor identities, capability/coverage, scoped memberships, capacity and private onboarding evidence. Manual exclusive routing first; no public marketplace or multi-vendor broadcast.
- Named-vendor consent, redacted preview, offer/accept/decline, separate authorized reveal, expiry/revocation/suspension, safe alerts, follow-up and support responsibility.
- Doc 17/20 vendor metrics, actual versus vendor-reported outcome separation, deadline/clock policy and late/no-response handling.
- Prove Vendor A/B isolation, matching current consent, race/expiry, reauthorization before reveal/sync, revoked access and downstream handling. Confirm real vendor agreements and operating owner before activation. Existing disclosure cannot be magically recalled.

## Phase 4 — Workshop, assets and after-sales
Gate **WORKSHOP**:
- Docs 08/57 intake, individual battery identity, received condition/accessories, custody, assigned technician, safety holds, versioned diagnosis/quote approval, parts/work, QA and handover.
- Complete both verified self-service and reviewed assisted customer approval paths in doc 50. Record actual customer acknowledgment against exact job/quote/terms; staff recorder is not silently the customer identity.
- Doc 58 shared support cases for warranty, returns and complaints, linked to canonical orders/jobs/assets and clear provider responsibility. Customer-safe reports/invoices and approved policy snapshots.
- Old-pack ownership/disposition and approved receiver/transport evidence before exchange or waste handling. Applicable operating requirements reviewed for actual activities; no DIY procedures or invented safety qualifications.
- Prove custody/transfer/serialized-unit races, no double handover, quote change reapproval, cross-branch scope, safety hold restrictions, support case/remedy permissions and audited corrections.

Gate **PARTS-RECEIVING** (before stocked parts consumption or sale):
- Doc 59 actual supplier receipts/opening-stock evidence, accepted/held/rejected quantities, provenance, cost review, correction and supplier-return flows.
- Prove no duplicate stock/cost posting, no reservation of held units, no impossible reversal, correct quantity/paise reconciliation and explicit unknown cost. Reuse existing inventory and margin records.

## Phase 5 — Store and payments
Gate **STORE-CHECKOUT**:
- Eligible published SKUs, current verified fitment/evidence, actual price/tax/stock, warehouse/receipt provenance, protected cart and reservation, approved carrier/risk class and supported customer/guest ownership.
- Sandbox provider order, signed webhooks, amount/currency checking, late/replayed/missed payment reconciliation, receipts/invoices, doc 58 returns and finance-controlled refunds.
- Prove competing last-unit requests, partial multi-line batch rollback, price tampering, fitment withdrawal after reservation, expired reservation with late payment, repeated webhook and refund limits. No live collection from an unfinished implementation.
- Owner approves supplier/stock, applicable tax configuration, warranty/returns and transport policies. Payment provider readiness is a separate condition from the guest-checkout switch.

Repair-invoice online collection may be released as a documented bounded payment capability after the same relevant payment/invoice/reconciliation/refund tests, without implementing retail cart/shipping. Record that exact scope; do not claim STORE-CHECKOUT is complete. Every real collection needs the approved invoice, terms and support process.

## Phase 6 — Core release and operating handover
Gate **CORE-RELEASE**, assessed per selected profile:
- Complete doc 60 actual-business-input and owner checklist: verified identity/contact/coverage/capabilities, approved prices/policies where needed, support/recovery contacts, provider readiness and permitted live flags. Unknown inputs block the affected feature only.
- Record environment resources, DNS/TLS/callbacks, secrets owner, approved release commit/schema, compatible rollback and selected profiles. Never change DNS or production resources blindly.
- Relevant security/authorization/IDOR, ownership/consent, safety, finance, error handling, mobile/accessibility/performance and no-demo-data checks pass. Vendor/store/integration tests are required before their own activation; a disabled future module is marked Deferred, not Passed.
- Test independent alert delivery, job/outbox failures, email delivery where enabled, supported upload path or uploads off, budget alerts, backups and actual nonproduction restore drill. Reconcile restored payments, consent, revoked grants and deletion/suppression before reopening external effects.
- Review retention/deletion/legal-hold policy and operational ownership. Record privacy/provider notice approval for actual use. Staff practice intake, lost-session assistance, complaint escalation, failed payment/notification and recovery as relevant.
- Run staging UAT with appropriate customer/guest/admin/technician/vendor roles. No unresolved high security/safety defects in released scope. Owner approves the concrete release; nothing in this kit itself deploys or enables live services.

## Phase 7 — Expansion gates (all identifiers unique)
Use doc 61 capability registry and doc 60 readiness checklist for each incremental release. Reuse existing records, domains, URLs and permissions.

| Gate ID | Retained capability | Required evidence before activation |
|---|---|---|
| REPORTS-ADVANCED | Full BI, GA4/GSC embedded sync, optional forecast and deeper cohorts | Scoped reports, canonical doc 17 metrics, source/grain/timezone, actual authorized API contract, freshness/quota/reconciliation tests |
| LOCATION-EXPANSION | Additional actual cities/states/branches | Verified service/capacity/owner, correct content, branch isolation, data-driven routes, coverage and delivery kept separate |
| GROWTH-API | Partner REST/OpenAPI/webhooks/developer portal | Docs 41/42/44/48/49; implemented sandbox schemas, scope, replay/SSRF/rate limits and revocation |
| GROWTH-CRM | One P1 CRM connector at a time, later P2/P3 as demanded | Docs 40/46/47/49; provider-specific account/API terms, mapping, consent, reconciliation and tested individual release |
| GROWTH-AUTOMATION | Zapier/Make/n8n recipes and approved campaigns | Docs 35/39/45/49; permissions, dry run, suppression, budget and external-send approval |
| MCP-READ | Authenticated read-only MCP | Docs 43/44/49; current protocol/client compatibility, scoped reads, OAuth/audience and prompt-injection checks |
| MCP-WRITE | Separately allowed limited MCP writes | Read gate plus exact one-time human action approval, reauthorization, replay/race protection; no raw SQL/payment/role/consent control |
| AUTH-EMAIL-OTP | Optional email OTP | Doc 50 future procedure; actual plugin/runtime/provider, challenge abuse/replay and cost tests |
| AUTH-SMS-OTP | Optional MSG91 phone OTP | Above plus applicable sender/template/DLT readiness and explicit budget; not a launch dependency |
| AUTH-WHATSAPP-OTP | Optional WhatsApp OTP | Separately designed approved provider/identity/consent/template delivery and security tests |
| MONETIZATION-ADSENSE | Manual eligible editorial units | Docs 51–53; actual publisher/site approval, verified ads.txt, required consent/CMP, excluded-route tests, mock-ad QA and rollback |
| MONETIZATION-REPORTING | Read-only AdSense earnings sync | Doc 54; authorized OAuth, site/account scope, currency/grain/freshness and reconciliation; independent of ad serving |
| MONETIZATION-SPONSORS | Direct editorial sponsor banners | Doc 55; approved contract/creative, verified invoice/payment or credit, disclosure, dates/cap/expiry and isolation |
| MONETIZATION-AFFILIATES | Reviewed editorial affiliate links | Doc 56; program acceptance, reviewed destinations/content, disclosure, policy/consent and commission reconciliation |

Auto ads, sticky/interstitial formats, automatic routing, provider billing/commission, additional warehouses, scheduling automation, languages and mobile apps remain future proposals with separate scoped designs and release evidence. None is implied active by these gate names. The former reused 7A/7B identifiers are retired; status records must use the unique IDs above and provider-specific child identifiers where appropriate.

## Build and release status template
```markdown
# Build status
- Kit version: 4.3
- Selected release profiles:
- Current unique gate ID and capability/version:
- Completed UI/data/authorization/workflows with evidence:
- Files/migrations/contracts changed:
- Commands run and exact results:
- Staging UAT / restore / alert drill evidence:
- Actual owner inputs still UNSET and affected features:
- Desired / effective / blocked flags by environment:
- Deferred planned capabilities (not marked passed):
- Known defects, risk and recovery limits:
- API/event/schema compatibility and expansion checks:
- Rollout/rollback plan and authorized release record:
- Next scoped slice:
```
