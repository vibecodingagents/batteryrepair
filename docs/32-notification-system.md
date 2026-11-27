# 32 — Transactional, in-app and optional marketing notifications

## Channels and routing
In-app inbox is canonical operational notification; email (Resend), SMS (MSG91), WhatsApp Business Cloud API are optional providers. Customer preferences choose allowed verified channels; consent for marketing is separate from necessary service communications. Verify WhatsApp opt-in, current approved template/category rules and fees. Do not treat an inquiry or vendor referral as marketing permission. Auth OTP uses separate short-lived path (docs 29–31).

| Business event | Audience | Default delivery |
|---|---|---|
| booking.created / confirmed | Customer, intake | In-app; opted/configured email |
| repair.quote_ready / status_changed | Customer | In-app; approved transactional template |
| order.paid / dispatched / refunded | Customer | In-app; transactional email |
| assignment.offered / expiring | Assigned vendor member | In-app; redacted alert |
| assignment.revoked | Vendor, intake | In-app; safe stop-processing alert |
| task.due / lead.sla_breached | Scoped staff | In-app digest |
| campaign.approved | Eligible opted-in recipient | Approved campaign, channel-specific consent |

## Data model and reliability
Reuse doc 26 atomic outbox. Add `notification_templates(key, version, channel, purpose, status)`, `notification_preferences(user_id, channel, purpose, enabled)`, `notification_inbox(id, user_id, event_id, template_key, read_at, created_at)`, `delivery_attempts(id, outbox_id, recipient_ref, provider, state, provider_id, attempt, next_attempt_at, error_category)` and unique delivery key `(event_id, recipient_ref, channel, template_version)`. Store safe refs, resolve destination and consent at dispatch; avoid contact copies and unnecessary text. Atomic lease/fencing for bounded workers; retry only transient errors with jitter and cap; dead letter/manual review for uncertainty; provider idempotency and reconciliation where supported. Provider outages never roll back committed booking/payment. Revocation or membership suspension cancels unsent disclosures. Do not retry indefinitely. Quiet hours and rate/budget limits for nonurgent communication; exact rules owner-configurable.

## UI / admin
Notification bell, unread count, filters, mark read, preferences; admin template review/preview, delivery status, opt-in audit, budget and failure alert. No bulk send from vendor portal; external vendor lead alerts never include customer name, phone, exact address, free text or diagnostics. Click takes authenticated user to authorized record. Marketing uses doc 39 approvals and opt-out. Sandbox uses no-send adapter and synthetic recipients.

## Tests
Duplicate event, worker restart, uncertain provider acceptance, out-of-order callback, unsubscribed contact, suspended vendor, consent withdrawal before dispatch, channel disabled, budget exceeded, DST/timezone (IST), and no PII in logs. Provider docs: https://developers.facebook.com/docs/whatsapp/cloud-api/ ; https://resend.com/docs ; https://docs.msg91.com/
