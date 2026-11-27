# 29 — Authentication, registration and identity lifecycle

## Scope and login policies
Use Better Auth with the supported Drizzle SQLite adapter on Workers and the canonical identity/profile/membership records in docs 05 and 28. Implement mobile SMS OTP (MSG91), email OTP (Resend), verified email/password, password recovery, and optional Google OAuth. All live delivery and OAuth providers require explicit configuration and approval. No custom password hashing or hand-rolled OAuth protocol. Phone-only users may access their own customer account after phone verification; require verified email only for operations that need email. Privileged accounts require verified real email, invite-only membership, password and TOTP; disable alternative paths for privileged accounts unless the full MFA gate has been demonstrated for each path. A passwordless session must never bypass MFA.

| Role | Entry | Allowed methods | Required assurance |
|---|---|---|---|
| Customer | Self signup | Phone OTP, email OTP, email/password, approved Google | Verified contact for associated operation |
| Admin / staff | Expiring invite | Email/password | Verified email + TOTP; step-up for sensitive actions |
| Vendor member | Approved vendor + invite | Email/password | Verified email + TOTP; active membership and consent checks |
| Integration client | Registered application | Scoped key or OAuth | Separate credentials and resource scope, doc 44 |

## Screens and flows
`/login`, `/register`, `/verify`, `/forgot-password`, `/reset-password`, `/my-account/security`, privileged login routes, MFA enrollment/challenge/recovery, invite acceptance and session management. Mobile-first UI with +91 default, edit contact, resend countdown, paste-friendly accessible OTP field, masked destination, generic success/error messages and back navigation. Preserve only validated same-origin return paths. No analytics scripts on auth/reset/MFA routes. Allow guest catalogue and inquiry intake; never let a caller claim an existing repair based on a guessed reference number. Claim by verified contact and explicit ownership match.

- Normalize phone to E.164, verify ownership through OTP, never assume valid format proves ownership. Normalize email conservatively (do not strip aliases or dots indiscriminately). Keep verified phone and verified email uniqueness; recheck at commit.
- One identity can have multiple verified login methods. Account linking requires authenticated recent session plus proof of control of the new method; if it already belongs to another account, use reviewed recovery/merge, not silent reassignment. OAuth issuer/subject is stable identifier; do not auto-link an unverified email. Verify state, PKCE and nonce using supported library mechanisms.
- If Better Auth needs a synthetic email for phone-only signup, use opaque reserved non-deliverable identifier, mark not real/not verified, never send email there, prevent email login and marketing on it. Test library behavior and collisions before enabling phone signup.
- Contact change/recovery requires recent authentication and verification; privileged recovery requires reviewed identity and audit, not SMS fallback. Revoke relevant sessions and notify prior verified channel safely. Recovery codes one-time and securely stored by supported library. No admin viewing OTPs or passwords.
- Enforce application-side assurance in middleware AND server services; compare current membership and revocation on every sensitive operation. TOTP enrollment session grants no portal access until successfully verified. Use secure HttpOnly cookies, CSRF/origin checks and session revocation. Disable trusted-device bypass for privileged roles initially.

## Data and configuration
Library-generated migrations for user/session/account/verification/2FA, reviewed by agent; profile includes actual verified contacts, consent links, status. `auth_rate_buckets(scope_key_hash, window_start, count, expires_at)`, `auth_audit_events(id, actor_id, event_type, outcome, occurred_at, request_id)` with no raw OTP or credentials. Enforce atomic rate limits; minimize retention. Feature flags `auth_sms`, `auth_email_otp`, `auth_google`, `live_email`, `live_sms`; local fake adapters only. No SMS/OTP logging or long-lived plaintext queue payload. Defaults: six digits, five minutes, 60-second resend, maximum three guesses per challenge; rate-limit destination, IP and global spend (doc 30). Validate replay and simultaneous verification against actual library/runtime.

## Acceptance
Customer can sign up, log in, link verified email/phone, recover and revoke sessions without duplicates. Expired/used/guessed codes fail; enumeration, CSRF, redirect, race, OAuth takeover, suspended role and MFA bypass tests pass. Privileged login cannot use customer OTP route to access admin/staff/vendor APIs. Missing provider shows honest unavailable state. No production SMS/email until approved. References: https://better-auth.com/docs/plugins/phone-number ; https://better-auth.com/docs/plugins/email-otp ; https://better-auth.com/docs/plugins/2fa ; https://better-auth.com/docs/integrations/astro
