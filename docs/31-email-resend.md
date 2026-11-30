# 31 — Resend email, email OTP and password recovery

Use Resend as the proposed launch transactional mail provider with Better Auth verification-link/reset callbacks. Email OTP is a deferred, separately gated method. Verify supported endpoints, sending domain and current quotas before implementation; no plan upgrade without approval. Keep the auth challenge verifier in Better Auth. Never use provider delivery receipts as proof of identity.

## Templates
| Key | Purpose | Required variables |
|---|---|---|
| auth.email_otp (future only) | Optional passwordless login | code, expiry, purpose |
| auth.verify_email | Verify real email | trusted one-use URL, expiry |
| auth.password_reset | Reset password | trusted one-use URL, expiry |
| auth.security_notice | Session/contact changes | action category, time, support link |
| repair.booking / order.confirmed | Transactional status | reference, safe status, portal URL |
| vendor.offer | Safe offer notification | assignment reference, portal link |

Render accessible HTML and plain text; escape all variables; use branded sender and reply-to after domain verification. No sensitive diagnostic reports, attachments, full customer contact details or lead free text in notifications. Keep links canonical, no credentials embedded except intended one-time auth tokens. No click/open tracking on authentication messages. Separate marketing messages and unsubscribe from required service notifications.

## Configuration and delivery
Set API key in Worker secret, validate approved sender, domain DNS (SPF/DKIM, appropriate DMARC and monitoring), template versions, reply-to and environment allowlist. Verify actual free/paid limits, delivery suppression and sender restrictions. Adapter accepts typed templates, rejects arbitrary body or sender. OTP and reset sends must be bounded and timely, with no raw token in general outbox/logs; use verified provider-supported idempotency where available. General service emails use doc 32 outbox. Verify signed Resend webhook on raw bytes according to installed SDK/docs, map event IDs and message IDs, handle bounce/complaint/suppression. Permanent bounce prevents further optional mail; provide verified recovery channel rather than switching to unverified contact. Store only minimal redacted delivery history.

## Acceptance
Test disabled email OTP endpoint, signup/verification, reset expiry/one-time use, neutral unknown-address responses, no open redirect, no takeover via email linking, DNS and provider failure states, duplicate webhook, notification disabled, template escaping, no sensitive email data in analytics. A valid OTP must not elevate a customer into staff or vendor membership. Reference: https://resend.com/docs ; https://better-auth.com/docs/plugins/email-otp

At launch email verification links and password reset are required for password accounts and remain independent of `auth_email_otp`. Use normal transactional links, not numeric OTP. Later email OTP must pass purpose, replay, expiry, rate and linking tests before activation. No need to send any OTP emails at launch.
