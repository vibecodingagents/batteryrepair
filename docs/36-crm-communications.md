# 36 — CRM communication history, messaging and call logs

## Customer timeline
Unify inbound/outbound email, SMS, WhatsApp, manual phone notes, repair status, quotation and tasks using typed activity references, not copied sensitive payloads. Internal note vs customer-visible vs vendor-visible fields must be distinct. Access is scoped to assigned lead/branch/customer ownership; vendor sees only own permitted interactions and redacted historical record after closure. Never reveal internal margin, other vendor or diagnostic records in a timeline. No external analytics on private pages.

## Compose and receive
Staff chooses contact and approved channel/purpose/template, sees masked destination and consent state, previews and explicitly sends. Server rechecks ownership, purpose, consent, sender/recipient, suppression and budget; queues through doc 32. No arbitrary sender/recipient or mass broadcast. WhatsApp provider verify template status and actual API policies. Incoming provider webhooks verified per doc 42; map by provider message ID/thread and authorized verified contact, do not auto-link ambiguous sender. Unmatched messages go to restricted intake review. No automatic lead creation from spam or unverified source without review. Manual calls log time, direction, disposition and next task; no call recording by default. Call recordings/transcripts require separate legal basis, notices, controls and approval.

## Tables and UI
`communication_threads(id, contact_id, lead_id, channel, visibility, owner_scope)`; `communication_messages(id, thread_id, direction, channel, purpose, status, provider_id, content_ref nullable, occurred_at, actor_id)`; `call_logs(id, lead_id, actor_id, direction, disposition, duration_sec nullable, occurred_at, note_ref)`; dedup by provider connection/message ID. Sensitive content minimized, encrypted/restricted where appropriate; attachments private R2 with authorized access, type/size scanning. Redact messages from operational logs. UI filters channel/status and supports templates, tasks and error retry review, no bulk customer export to vendors. Retention/erasure and legal holds follow doc 14.

## Acceptance
Consent withdrawn after compose but before send blocks dispatch; unauthorized employee/vendor cannot load thread/attachments; duplicate inbound event does not create duplicate message; spoofed callback rejected; marketing opt-out respected; no delivery status inferred from click alone; provider not configured shows unavailable. All live channels disabled until approved. References: docs 29–32, 42, 44.
