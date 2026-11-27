# 39 — Campaign management and permission-based segmentation

## Scope
Optional marketing module inside admin CRM; not a launch requirement for repair intake. Create campaigns for battery health checks, service reminders, replacement offers and fleet outreach only where appropriate permission exists. Transactional service reminders are classified separately. No purchased/scraped lists, no unsolicited SMS/WhatsApp, no using referral authorization as marketing consent. No vendor marketing campaigns on shared leads. India privacy and telecom/WhatsApp policies must be reviewed before activation.

## Workflow
Draft -> audience preview -> compliance/template review -> approved -> scheduled -> sending -> paused/completed/cancelled. Use filter builder with approved fields (vehicle category/model, service history, broad city, consented channel, last purchase/repair), not arbitrary SQL or sensitive traits. Preview count and sample masked contacts; exclude unsubscribed, invalid/bounced, suppressed, revoked or outside permitted purpose. Freeze approved audience ID snapshot but re-evaluate consent at dispatch. Approval covers exact message, channel, budget, audience policy and schedule; edits invalidate approval. Test send only to authorized staff/sandbox. Frequency caps and quiet hours; easy opt-out per channel; global suppression overrides audience.

## Schema and dispatch
`campaigns(id, name, purpose, channel, template_version, audience_filter_json, state, budget_paise, approved_by, scheduled_at, version)`; `campaign_recipients(campaign_id, contact_id, channel, state, consent_ref, delivery_ref)` unique per recipient/channel; `suppression_entries`, `campaign_events`, `campaign_attribution`. Store contact refs and template vars minimal; no raw audience export by default. Bounded queue through doc 32; idempotent send, pause cancels unsent, callbacks for delivery, bounce, opt-out, verified conversion attribution. Enforce actual provider quota and owner budget. No click tracking in auth email.

## Reports and tests
Show eligible, attempted, accepted/delivered if provider supports, bounced, opt-outs, spend, verified bookings/orders attributed with clear attribution window. Do not claim delivery equals read or campaign caused sale. Test opt-out race, approval invalidation, pause, duplicate recipient, retry ambiguity, budget stop and blocked vendor. Default `campaigns_enabled=false` and all external sends disabled. References docs 14, 21, 32, 35.
