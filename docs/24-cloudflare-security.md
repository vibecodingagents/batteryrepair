# 24 — Cloudflare security and access control

Security is a launch gate, not optional optimization. D1 has no per-customer database policy enforcement: enforce identity, role, record and field scope on every server operation. Database and R2 bindings remain private. Cloudflare perimeter controls complement but never replace application authorization (docs 10, 14, 28).

## Edge controls
Use HTTPS, available WAF rules, bot mitigation and rate controls supported by the actual Cloudflare plan; do not assume Workers Paid includes paid zone WAF tiers. Review false positives on checkout and webhook routes. Configure per-endpoint limits for login, password reset, guest inquiries, search, exports, contact reveal and uploads. Use a tested server-side limiter with durable/atomic counters or supported platform rate limiting, not eventually consistent KV for hard caps. Protect admin/staff/vendor sessions with MFA, session revocation and invite-only membership. Optional Cloudflare Access for staff/admin requires explicit architecture and billing review; must not accidentally block customer/vendor routes or auth callbacks.

## Turnstile
Use on abuse-prone public forms and signup/login when appropriate. Submit token to server; validate with Siteverify using the secret before any business write. Check success, expected hostname/action, freshness and replay; do not log token. Missing or invalid validation fails closed for protected forms; accessible retry and service outage messaging. Server-side validation, idempotency and contact verification remain separate. Never treat captcha success as authorization. Staging uses official test keys only.

## Application policy
- Session validated server-side for each operation; look up current memberships and active vendor/assignment/consent, not user-supplied role or stale cookie claims. Enforce resource scope inside SQL and minimal selected fields. Deny by default, audit privileged decisions.
- Admin has granular permissions; staff scoped to branches and jobs; customers own records; vendors only approved active assigned leads. Redacted offer before acceptance; named consent plus active acceptance for contact reveal; no broad export.
- Origin/CSRF protections for unsafe cookie-authenticated requests, strict CORS, secure HttpOnly SameSite cookies, trusted origins, output encoding, CSP, clickjacking protection and no secrets in logs. Follow Better Auth guidance for cookie and OAuth security.
- Payment webhook uses provider signature validation over required raw body; dedupe and reconcile amount/currency/order; do not trust browser redirects. Exclude webhook from Turnstile, not from authentication and abuse checks.
- No third-party analytics or replay on protected layouts; sanitize public analytics; no raw customer input sent to Google or other providers.

## Required threat tests
Direct object URL/API, cross-vendor and cross-branch IDs, unauthorized export, stale membership, changed consent, suspended vendor, forged role, CSRF, XSS, SQL injection, upload malicious type, replayed webhook/captcha, cache poisoning and auth cookie leakage. Test public API returns only ready records. Secrets rotation rehearsal, incident response and backups restore before production. Log request IDs and safe event categories only; restrict audit detail access.

References: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/ ; https://developers.cloudflare.com/waf/ ; https://developers.cloudflare.com/workers/configuration/secrets/

## V4 edge and application security
Apply doc 29–31 rate/budget controls to every auth send path, including automatic library endpoints. Add scoped API and MCP limits, OAuth redirect/issuer/audience checks, webhook raw-body signatures and replay/SSRF tests; use doc 44 current role/consent checks and exact action approvals. No credential caching in KV. Privileged MFA enforced server-side for every login method. WAF is supplemental, not authorization. See doc 49.

Doc 50: gate all customer auth routes and library callbacks server-side; fail closed on absent policy/readiness. Restrict settings mutation to recent-MFA security admins and block lockout. TOTP, recovery, email verification and authorization cannot be disabled to save costs. Guest sessions use narrow grants, rate limits, CSRF and no private record access by reference alone.

## V4.2 optional public advertising
Hard-deny ad initialization on private/transactional/service-intent routes. Fresh no-store eligibility, consent gate, bounded policy endpoint and fail closed. Narrow CSP only for approved eligible content, no global third-party tag, no arbitrary sponsor HTML or unsafe redirects. Admin activation requires explicit authorization and recent MFA; credentials in approved vault. Docs 51–56.
