# 14 — Security, privacy, safety and compliance gates

This is an engineering checklist, not legal or technical certification. Applicable Indian law, tax obligations, battery rules and shipping restrictions depend on actual operations, product category and current requirements. Obtain qualified local advice and verify current official sources before production. Do not claim compliance merely because a feature exists.

## Application security
Threat model: cross-customer or cross-vendor IDOR, exposed contacts, role escalation, leaked database binding or account token, public storage, unsafe fitment checkout, stock race, payment spoof/replay, malicious uploads, bot/spam and notification abuse. Default-deny server repository authorization (D1 has no per-user row policies), verified auth session, server-managed memberships, row and field authorization on every operation, strict DTOs, no user-supplied role trust. MFA for privileged accounts, invitation expiry, session revocation, access review, least-privileged service accounts. Validate input, parameterized SQL, CSRF/origin checks, rate limits, safe output encoding, CSP/security headers, HTTPS, secure cookie policy appropriate to framework. Redact logs and error monitoring. Dependency scanning and secret scanning in CI; patch supported dependencies. No production keys in client bundles, commits, prompts or screenshots.

Storage: private buckets for reports, photos, invoices and onboarding evidence; reauthorized private R2 streams (exceptional short-lived signed URLs per doc 23), file size/content validation, quarantine/malware scan, randomized names, no public enumeration. Strip EXIF from images where not needed; do not expose plates, VIN or customer details. Public product images only with rights. No attachments forwarded to vendors by default.

## Privacy and vendor referral controls
Maintain data inventory, purpose, access role, processing/retention policy, deletion/anonymization and data subject request workflow. Collect only necessary contact, location and vehicle details. Separate optional marketing and referral decisions from service intake. Named vendor, purpose, fields, expiry, notice version and withdrawal evidence required before external contact release; refusal must not block own service. Review data-sharing agreement, permitted use, onward-transfer restriction, incident notification, retention/deletion and vendor complaint handling. Revocation blocks future access and triggers vendor notice; previously disclosed data requires contractual handling. No bulk vendor PII export. Mask contact in list screens, reveal only for authorized tasks, audit access without actual PII. Do not send PII to analytics, notification previews or error monitoring. Define documented retention periods after legal/business review; implement configurable rules, verified requests, legal holds and deletion/anonymization audits. Assess applicable India privacy requirements (including current Digital Personal Data Protection framework), processor/vendor responsibilities and notice/consent wording with counsel before go-live.

## EV safety and battery commerce
- High-voltage, damaged, swollen, overheated, leaking, water-exposed or fire-affected packs require appropriate professional assessment; no ordinary customer DIY or shipping flow. Emergency warning when immediate danger. Only enable trained, equipped, approved branch/vendor service categories.
- Verify product identity, fitment, condition, source, applicable safety requirements and installation constraints; never infer compatibility from equal voltage alone. Restrict high-risk products to quote/professional installation or disable sales entirely until safe fulfillment confirmed.
- Require workshop safety procedures, trained technicians, PPE/equipment, handling/storage/fire-response procedures, inspection and QA evidence established by qualified personnel. The software is not a technical repair manual.
- Review current Battery Waste Management Rules, CPCB/SPCB registration and EPR obligations where applicable to producer/importer/refurbisher/recycler activities. Verify waste collection, transport and approved disposal/recycling arrangements. Official starting point: https://eprbattery.cpcb.gov.in/ . Verify applicable BIS/AIS or other product/vehicle requirements for actual products; don't invent certifications.
- Confirm carrier acceptance and hazardous goods rules for each battery risk class, packaging, damaged battery prohibition/approved process, storage and return arrangements. No general promise of nationwide battery shipping.

## Consumer and business requirements to verify
Legal entity, GST/tax and invoicing configuration, applicable consumer/e-commerce disclosures, product labeling, warranties, returns/refunds, service estimates, grievance/support process, responsibility for vendor referrals, payment provider terms, commercial messaging requirements and opt-outs. Use actual contact details and approved policies. Avoid misleading prices, claims of official OEM authorization, unsubstantiated warranty claims and fake reviews. Use licensed brand/product imagery; refer to third-party marks descriptively, do not imply affiliation.

## Production signoff checklist
- [ ] Business identity, service coverage, approved technician capabilities and branch details verified.
- [ ] Catalogue/fitment evidence, approved SKU risk classes, inventory and supplier rights reviewed.
- [ ] Tax/invoices, service/returns/warranty/shipping and customer-facing privacy policies approved.
- [ ] Vendor agreements, verification, specific consent notice and revocation process approved before referral flag.
- [ ] repository authorization and IDOR, auth, storage and secret checks pass; penetration/security review appropriate to risk.
- [ ] Payment sandbox and webhook/reconciliation tests pass before live flag.
- [ ] Incident response, retention/deletion, backups/restore, emergency handling and operational owners documented.
- [ ] Staging UAT and release/rollback approved by owner. No unresolved critical/high security or safety defects.

## Site-wide analytics privacy gate (v3)
Approve purposes, notice, consent UI, vendor processors and retention. No third-party analytics/replay requests before applicable consent; separate analytics, ad and referral consent. No private portal tags. Strip raw URLs, queries, refs, form values, contact/VIN, identifiers and secrets from payloads/logs. Test consent withdrawal and SPA boundary, scoped analytics views and CSV exports, small-cell disclosure and retention cleanup. Keep optional Clarity disabled if route isolation/masking cannot be guaranteed. See docs 16–21.

## V3 implementation note
D1 and R2 are server-only; no public token or query API. Private files use reauthorized streaming by default. Check direct endpoint, scope, stale-session, consent revocation and shared-cache attacks. See docs 23, 24 and 28.

## V4 additional launch gates
Verify mobile/email OTP abuse, consent and recovery, mandatory MFA across all privileged login paths; SMS DLT/template/provider approval and verified transactional email domain. Keep marketing opt-in separate from service/referral consent. For API/CRM/MCP, require least scopes, field/record checks, encrypted credentials, raw signed webhook verification, SSRF protection, bounded delivery, revocation, sandbox isolation, no PII logs, downstream processor review and explicit human action approval for sensitive MCP writes. No live connector, customer referral or campaign without operator approval. See 29–49; independent security and India-qualified compliance review before production.
