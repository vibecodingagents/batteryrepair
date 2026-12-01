# Architectural decisions

Format: ID — decision (date) · context · consequence. Business requirements are never changed silently; conflicts are recorded here with a proposed resolution.

## D-001 — npm with committed lockfile (2026-11-27)
The repository was spec-only (no package manager). npm + `package-lock.json` chosen per docs 15/22. npm 10.9.x crashes (`Cannot read properties of null (reading 'edgesOut')`) when resolving vitest's peer set; dependencies are added with `npx npm@11 install`. `npm ci` was verified to work with the stock npm 10.9.

## D-002 — Pinned stack versions (2026-11-27)
astro 7.4.13, @astrojs/cloudflare 14.4.9, @astrojs/react 7.1.9, react 19.3.1, wrangler 4.169.0, drizzle-orm 0.45.4, drizzle-kit 0.31.11, better-auth 1.7.28, tailwindcss 4.3.5, zod 4.6.7, vitest 4.1.12, @cloudflare/vitest-plugin 1.10.0, @playwright/test 1.63.0 (matches the preinstalled Chromium). **TypeScript 6.0.3**, not 7.x: `@astrojs/check` and `typescript-eslint` do not yet support TS 7. Revisit when they do.

## D-003 — Astro sessions disabled; Better Auth owns identity (2026-11-27)
The Cloudflare adapter enables a KV-backed Astro session driver by default. Set `session: false` so no KV namespace is provisioned and KV never holds security state (docs 04, 24). Sessions are Better Auth cookie sessions stored in D1 with `cookieCache` disabled, so suspension/revocation is effective on the next request.

## D-004 — One migration ledger (2026-11-27)
Drizzle generates reviewed SQL into `migrations/` from `src/db/schema.ts`; custom SQL (triggers, guards) via `drizzle-kit generate --custom`. **Wrangler is the only migration runner** (`wrangler d1 migrations apply`, table `d1_migrations`). Drizzle's migrator is never run, avoiding competing ledgers (doc 28).

## D-005 — Better Auth schema mapping (2026-11-27)
Better Auth has no bundled CLI in 1.7; the schema was derived from `getAuthTables()` for the configured plugins (core + `twoFactor` + database rate limit) and written by hand in Drizzle with snake_case SQL columns and Better Auth's model keys. `profiles.id` references `user.id` (doc 05). New users get a profile and **no** role membership via a database hook. Re-derive and diff whenever Better Auth or its plugins are upgraded.

## D-006 — Per-session MFA assurance for privileged portals (2026-11-27)
Doc 29 requires that no passwordless/social/recovery path bypasses MFA. Better Auth does not expose an "authentication methods" claim, so an after-hook on `/two-factor/verify-totp` records the resulting session in `session_assurance`. Admin/staff/vendor portals require: active profile, active membership, verified email, TOTP enrolled **and** the current session present in `session_assurance`. Consequences: the trusted-device cookie is effectively disabled (1 s) and is not honoured anyway; backup-code sessions are **not** assured (privileged recovery must be a reviewed, audited process); any future login method (SMS/email OTP, Google) cannot reach privileged portals. Tested in `tests/integration/auth-mfa.test.ts`.

## D-007 — Session token removed from auth JSON bodies (2026-11-27)
Better Auth returns the session token in sign-in/2FA JSON responses. The app uses only the HttpOnly cookie, so `/api/auth/*` responses have `token` stripped to keep it out of reach of page scripts (doc 28: never ship session secrets to clients).

## D-008 — Email verification required; self-signup behind a flag (2026-11-27)
`requireEmailVerification: true`; signup is disabled unless `customer_signup` is enabled (test env exempt). Customer signup/OTP methods are Gate 0A. Local delivery uses an in-memory capture adapter that never logs recipients, links or codes; live Resend/MSG91 stay off (`live_email`, `live_sms`).

## D-009 — CSP strategy (2026-11-27)
`security.csp: true` makes Astro emit a hashed `script-src`/`style-src` CSP header for SSR pages. In this build path `security.csp.directives` were not applied, so middleware merges header-only/global directives (`default-src`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri`, `form-action`, …) into Astro's header and sets the full policy on non-page responses. Shiki is disabled (inline styles). Phase 1 GTM must add its sources via a reviewed CSP change, only on public routes.

## D-010 — No staging/production Wrangler environments yet (2026-11-27)
Doc 22 forbids inventing resource IDs. `wrangler.jsonc` and `workers/jobs/wrangler.jsonc` contain only local bindings with an all-zero placeholder D1 ID that Miniflare uses locally. `env.staging`/`env.production` blocks (every binding explicit) are added only after the operator approves and provisions resources. A deploy attempt with the current config cannot reach a real database.

## D-011 — Feature flags (2026-11-27)
Typed registry in `src/lib/flags`, all default off, enabled via the `FEATURE_FLAGS` comma list. Unknown flags fail configuration (503, fail closed). Flags marked `externalEffect` (payments, referrals, live messaging, third-party analytics, paid upgrades, …) cannot be enabled in `local`/`test`. A DB-backed admin flag view (doc 09) will layer on top later; enabling a flag never bypasses authorization or safety checks.

## D-012 — Guarded batch pattern adopted (2026-11-27)
The doc 28 `mutation_guards` + `changes()` pattern was proven in workerd D1: a zero-row guarded UPDATE aborts and rolls back the whole `batch()`, five concurrent last-stock reservations yield exactly one success, stale versions are rejected, and a partial unique index allows one active assignment per lead. Implemented as `GuardedBatch` (`src/lib/db/guarded-batch.ts`). Spike tables are test-only. **Must be re-proven against a real staging D1** before Phase 3/5 rely on it.

## D-013 — Non-production is never indexable (2026-11-27)
Only `APP_ENV=production` is indexable. All other environments send `X-Robots-Tag: noindex, nofollow`, `<meta name=robots content=noindex>` and `robots.txt` `Disallow: /`. Private roots are always noindex and `private, no-store`.

## D-014 — E2E runs the built Worker (2026-11-27)
`astro preview` (v7) daemonizes in non-interactive shells, which caused stale-server confusion. E2E uses `wrangler dev -c dist/server/wrangler.json` with an isolated `.wrangler/e2e-state` D1 that is migrated and seeded on every run — closest to a deployment.

## D-015 — Integration test harness (2026-11-27)
`@cloudflare/vitest-pool-workers` is deprecated; using its successor `@cloudflare/vitest-plugin` (`cloudflareTest` + `readD1Migrations`). Storage is isolated per test file (not per test), so files reset their own state.

## D-016 — Role memberships use a normalized scope key (2026-11-27)
SQLite treats NULLs as distinct in unique indexes, so `role_memberships` has `branch_scope TEXT NOT NULL` ('' = global, else branch id) with a CHECK tying it to `branch_id`, and `UNIQUE(user_id, role, branch_scope)` (doc 28 null-scope guidance).

## D-017 — Vendor fixtures deferred to Phase 3 (2026-11-27)
Phase 0 asks for synthetic identity fixtures; doc 15 lists two vendors. Vendor tables (`vendors`, `vendor_memberships`, …) belong to Phase 3, so vendor users/fixtures and the "two-vendor isolation" foundation-gate test are deferred there rather than creating premature tables. Open item in BUILD-STATUS.

## Open questions for the operator (non-blocking for local work)
- Approve creation of staging Cloudflare resources (D1 `br-staging-db`, R2 `br-staging-public`/`br-staging-private`) and a scoped API token, so the foundation gate can be re-run on real D1/R2/cron.
- Confirm the Worker CPU limit (`limits.cpu_ms: 50` is a provisional value pending measurement on Workers Paid).
- Analytics consent copy, retention periods and privacy notice wording need legal review before Phase 1 enables any third-party tag.

## D-018 — Adopt kit v4.3 (2026-11-30)
The owner re-uploaded the kit as v4.3 (61 specs) on `main`; it was merged into the implementation branch. README conflict resolved by keeping all v4.3 text and appending the "Local development" section. Consequences:
- **Doc 50 supersedes the OTP launch requirement.** Former "Gate 0A" (SMS/email OTP) is retired; launch auth is email/password + verification link + reset, Google when configured, guest flows, and mandatory privileged TOTP (already implemented, D-006). OTP methods become expansion gates AUTH-EMAIL-OTP / AUTH-SMS-OTP / AUTH-WHATSAPP-OTP.
- Gate IDs now follow doc 13 v4.3 (CORE-FOUNDATION, AUTH-FOUNDATION, MONETIZATION-BASELINE, …). Planning profile: BANGALORE-REPAIR.
- **D-008 / D-011 to be reconciled in AUTH-FOUNDATION:** customer auth methods move from env flags (`customer_signup`, `auth_sms`, `auth_email_otp`, `auth_google`) to the doc 50 DB-backed `auth_policy` (desired) + provider readiness → effective state. Env flags remain only as environment-level emergency stops and for non-auth features; they can never enable a method the policy/readiness denies.
- Doc 29 first-owner setup (`owner_setup_grants`, one guarded batch, no default password, no public bootstrap) replaces the Phase 0 demo-seeded admin for any non-local environment; the seeded admin stays a local-only synthetic fixture.

## D-019 — AUTH-FOUNDATION design (2026-11-30)
- **Policy authority:** desired state lives in `auth_policy` (singleton, versioned, strictly validated JSON, seeded once by migration 0003 with `ON CONFLICT DO NOTHING`). Effective state is always computed (`desired AND implemented AND provider ready AND not emergency-stopped`); it is never stored. `AUTH_DISABLED_METHODS` is the environment emergency stop. Locked: email verification, password reset, privileged MFA, Turnstile.
- **Readiness:** local/test use synthetic adapters (capture email sender, synthetic Turnstile token) that cannot work elsewhere. Staging/production need configuration plus an `auth_provider_readiness` approval whose non-secret config fingerprint matches and has not expired. Approval rows are written by an operator procedure (not built yet; no UI writes readiness).
- **Gate:** every `/api/auth/*` request goes through `handleAuthRequest`, which allowlists each Better Auth route (unknown = 404). Denied: `two-factor/disable` (MFA can never be turned off), OTP 2FA routes, `change-email`, `delete-user` (privacy-request flow later), `unlink-account`, provider-token routes, `update-session`, `revoke-session` (token-addressed). Customer password sign-in can be switched off without affecting privileged password sign-in (users with an active non-customer membership), and a disabled-method sign-in returns the same body as bad credentials.
- **Tokens:** all `token` fields are scrubbed from auth JSON (top level, `session`, arrays), extending D-007 to `get-session`/`list-sessions`.
- **Rate limits:** atomic single-statement `INSERT … ON CONFLICT DO UPDATE … WHERE count < limit RETURNING` on `auth_rate_buckets`, keys HMACed with the auth secret. Proven: 20 concurrent hits with limit 5 → exactly 5 allowed. Defaults (provisional, review before launch): sign-up 5/IP/10 min and 3/email/h; sign-in 20/IP and 10/email per 10 min; reset request 5/IP/h and 3/email/h; resend verification 5/IP/h and 3/email/h.
- **First owner (doc 29):** `owner_setup_grants` bound to email + environment origin, created only by the local operator command (refuses after initialization or while a live grant exists). Completion requires verified email, TOTP enrolled and TOTP confirmed within 10 minutes, then one guarded batch consumes the grant, grants `super_admin`, writes the immutable `environment_initialization` singleton (UPDATE/DELETE triggers abort) and audits. Concurrent completions → exactly one success.
- **Invites:** email-bound authorization records, not bearer links — the verified email is the proof. Sign-up is allowed for an email with a pending invite/owner grant even if customer sign-up is off. Acceptance has the same assurance requirements and is single-use under a guard. Only `super_admin` (the designated security-admin role) with recent MFA can create/revoke invites or change policy. Invites currently cover `admin`, `staff`, `technician`; vendor roles arrive with VENDOR-REFERRALS.
- **Recent MFA / step-up:** `session_assurance.verified_at` is upserted on every successful `verify-totp` for the current session, so `/mfa` "step-up" refreshes it. Recent = 10 minutes (doc 50 proposal).
- **Guests:** `guest_sessions` (SHA-256 token hash only) and exact `(resource, action)` grants with expiry, revocation and rotation. No route uses them until INQUIRY-CRM; `auth_guest_booking`/`auth_guest_checkout` are therefore `blocked_dependency`.
- **Google:** registered with Better Auth only when credentials exist; implicit account linking is disabled (`disableImplicitLinking`), so an existing email/password account is never silently merged — linking requires a signed-in `link-social`. Untested against real Google (no credentials).

## D-020 — Planned pieces that block staging customer auth (2026-11-30)
- **Live Resend adapter:** not implemented. Outside local/test the email sender reports `planned`, so customer email/password, verification and reset are honestly ineffective in staging/production — and invited staff cannot verify their email there either. Implement and sandbox-test the Resend adapter (doc 31) before staging UAT.
- **Real Turnstile widget:** the server verifier (hostname, action, freshness, fail-closed) is implemented and unit-tested with a mocked Siteverify; the browser widget and its CSP allowance for `challenges.cloudflare.com` are not. Outside local/test, protected forms show "temporarily unavailable" until both keys exist and the widget is added.
- **Operator approval writes for `auth_provider_readiness`** and the remote owner-grant procedure need a reviewed operator command once staging exists.
- **Reviewed privileged recovery** (lost authenticator) is a documented operator process (doc 29); there is intentionally no self-service path. Backup codes do not grant privileged assurance (D-006).

## D-021 — Capability registry is computed metadata (2026-11-30)
Doc 61 registry lives in code (`src/domains/capabilities/registry.ts`), not in D1, because it is metadata over authoritative settings and must not become a second editable policy source. Each env flag or auth-policy key maps to at most one capability (unit-tested). Lifecycle (`planned`/`in_development`/`tested`/`deprecated`) is a reviewed code value; nothing is marked `tested` until staging evidence exists. Availability is computed per request. The only runtime control is the operator stop `CAPABILITY_PAUSES`, which can pause but never enable; enforcement happens at mutation points via `assertCapability`. Capabilities for later gates are listed as Planned so nothing in scope is dropped.

## D-022 — MONETIZATION-BASELINE scope and permissions (2026-11-30)
- Built: doc 52 settings, readiness, placements, content-policy and history tables; one shared `evaluateMonetizationPolicy`; route page-kind registry; admin settings page; pause/resume/activate/readiness/history APIs; public deny-all policy endpoint; inert preview slot. Not built (Planned under their own gates): AdSense loader/CSP, CMP integration, `sponsor_*`, `affiliate_*`, `monetization_report_daily` and reporting sync (docs 54–56).
- Channel master switches and the global pause are never changed by PATCH: pause/resume/activate are separate, audited actions. Activation always refuses (`channel_not_implemented`) until a channel adapter exists, rather than storing a decorative "on".
- Permission mapping (doc 09 roles): MFA-assured `admin`/`super_admin` may read and use the emergency pause (pause should be fast); only `super_admin` with recent MFA may change preferences, resume or activate. Staff, vendors, customers, API clients and MCP have no access.
- Pause retries up to 3 times on a stale revision so a concurrent preference edit can never make an emergency pause fail.
- `/ads.txt` is intentionally absent (404) until a verified publisher record exists; no placeholder seller line is published.
- Preview boxes render only in non-production and only on the admin settings page, since no eligible editorial template exists yet.

## D-023 — PUBLIC-CATALOGUE design choices (2026-11-30)
- **Demo isolation:** demo rows are visible whenever `APP_ENV` ≠ `production`; production repositories bind `is_demo = 0`. Seeds refuse remote targets. Demo brands/models/products are fictional ("Demo Motors (synthetic)") so no real vehicle gets invented specifications.
- **Real taxonomy, no claims:** vehicle and product category names (doc 02) are seeded as published non-demo rows because they are taxonomy, not service/stock claims. Empty listings render honest empty states and are `noindex`.
- **Fitment:** verified only when status verified + current decision + source + reviewer + unexpired review date; otherwise "Fitment verification required". Product pages list verified fitments only; private reviewer notes are never selected by public queries. Product/Offer JSON-LD is omitted until real price/stock/eligibility exist.
- **SQL interpolation rule kept absolute:** query fragments were inlined rather than relaxing the lint rule.
- **Admin mutations:** HTML form POST → endpoint → 303 back (POST/Redirect/GET); messages come from fixed allowlists (no reflected input). Permissions are explicit grants (`user_permissions`), separate from the admin role; MFA-assured admin portal access is still required.
- **Imports:** models/variants CSV only for now (spec and fitment CSV imports later); commit creates drafts only and imported fitment would default to pending.
- **Analytics:** HTML is cookie-independent (cache-safe); the client decides after reading consent. `first_party_analytics` flag added (no external effect; on only in E2E). GTM loading code exists but has never run against a real container — it stays untested until an approved staging container exists. Typed search text is never sent: `search_term` is always `other` plus a result bucket.

## D-024 — Editing live records and analytics permission (2026-12-01)
- No content revision tables yet: editing a **published** record changes live content immediately, so it requires `catalogue.publish` in addition to `catalogue.edit`; editors without publish rights edit drafts/review only. Every edit is audited with the changed field names. Revision history (doc 06 "new content revision") remains Planned.
- `analytics.read` added as an explicit grant (migration 0010 rebuilds `user_permissions` to widen the CHECK). Finance/marketing/vendor/export analytics grants (doc 16) are added with their reports.
- `/admin/analytics` shows sources and panels with honest statuses; no chart library is loaded until there is real business data to chart.

## D-025 — INQUIRY-CRM design choices (2026-12-01)
- **One canonical lead per submission.** Repair, quote and fleet share `leads` with a `kind`; a repair outside active coverage is stored as `unserved` (never silently dropped, never promised). Contact data lives in `lead_contacts` (restricted); free text in `lead_private_notes`; consents and lead events are append-only via triggers.
- **Idempotency before rate limits.** A retried submit with the same key always returns the original reference; concurrent retries race on the unique key and the loser returns the winner. Limits: 5 per IP per 10 minutes, 3 per phone per day (HMACed identifiers).
- **Reference is not a credential.** `BR-XXXXXXXX` is shown to the submitter but the confirmation API also requires the scoped guest grant or account ownership. The reference is kept out of URLs (sessionStorage hand-off) so it never reaches analytics page URLs.
- **`generate_lead`** is pushed to the GTM dataLayer only after the server returns 201, once per submission, and only with analytics consent; first-party lead counts come from D1 (`analytics_domain_outbox`), never from the browser.
- **Permissions:** inbox access is the explicit `leads.intake` grant on an MFA-assured admin session. Doc 09's finer `lead.contact.read`/`lead.assign` split is deferred until there are separate intake and supervisor users; until then every reveal is audited. Intake agents with the `staff` role will need a staff portal route (Planned with WORKSHOP), so the inbox currently lives under `/admin`.
- **Guest booking policy:** marked implemented; its readiness follows abuse protection (Turnstile), so it is effective locally (synthetic) and ineffective in staging/production until real keys exist. The guest toggle never blocks signed-in customers.
- **Notification fan-out:** `in_app_notifications` unique key changed from `outbox_id` to `(outbox_id, user_id)` (migration 0013). Recipients are resolved at delivery time (current grant, active profile, staff/admin membership). External channels are never claimed by the in-app job.
- **Phone CHECK** uses `length`/`substr`/`not glob` because D1 rejects long GLOB character-class patterns ("pattern too complex").

## D-026 — WORKSHOP slice 1 design choices (2026-12-01)
- **Booking vs job:** `repair_bookings` covers the customer request up to check-in; `repair_jobs` (one per booking) starts at physical intake and carries the doc 08 job state machine. `checked_in` is reachable only through the intake service, so a status button cannot fake receipt of a battery.
- **Manual transitions are allowlisted per slice.** Only check-in → diagnosing and decline are manual now; quote, approval, QA and handover transitions will each have their own guarded service.
- **Safety holds own the job pause.** Entering/leaving `safety_hold` happens only through hold placement/release; the job remembers its prior state and returns only when no active safety hold remains on any of its assets (checked inside the release batch).
- **Ownership is canonical, never invented:** an asset belongs to the booking's account user or, for guests, to the canonical lead. Staff choosing "not confirmed" yields owner `unknown` plus an ownership hold.
- **Permissions:** all WORKSHOP/asset/case grants from docs 09/57/58 were added to `user_permissions` in one table rebuild (migration 0014) so later slices need no further rebuilds. Grants are explicit and separate from roles; admin memberships with a branch limit every read/write to that branch.
- **Branch readiness:** bookings require an active branch with `readiness_verified_at`; demo branches are usable only outside production. The `repair.workshop` capability reports "needs configuration" outside local/test until a branch and operating requirements are verified (doc 60).
- **Evidence references are text for now:** acknowledgment, ownership and hold evidence are recorded as references (e.g. a paper form number). Private photo/document uploads to R2 (doc 23) arrive with a later slice; nothing is uploaded or exposed publicly.
- **Staff portal:** workshop screens live under `/admin` for MFA-assured admins with grants. A branch-scoped `/staff` technician portal is Planned with the work/QA slice.

## D-027 — WORKSHOP slice 2: quotes and approvals (2026-12-01)
- **Immutability in the database, not just the UI:** triggers freeze sent quotes, their items and published diagnostic reports; decisions are append-only. Any change is a new quote version.
- **The content hash is the approval anchor.** Sending computes SHA-256 over booking, version, items, total, terms, note and expiry; a decision must present (self-service) or have recorded (assisted) the same hash, and the guarded update re-checks it with the expiry.
- **Assisted decisions use two people.** Doc 50 requires a staff recorder and a required reviewer. With the existing permission set, recording requires `quotes.manage` and executing requires `repairs.manage`, and the executor must differ from the recorder (DB CHECK and guarded update). A dedicated `assisted.record` grant can be split out later if the owner wants recording limited to fewer people.
- **Tax is not invented.** Quotes store a total in paise and the terms snapshot; screens say taxes are not included until the owner provides the tax treatment. Terms text is an explicit DRAFT placeholder.
- **Rejection closes the job** (doc 08: rejected is terminal); returning the battery happens through the handover slice. Expiry is a staff action allowed only after the expiry time; an automatic expiry sweep can be added to the jobs worker later.
- **Guests cannot self-approve.** Their scoped guest session proves only that they submitted the enquiry, not identity, so phone-only/guest customers decide through the assisted in-person process.

## D-028 — WORKSHOP slice 3: work, QA and handover (2026-12-01)
- **Completion only through handover.** A job reaches `completed` solely when a prepared handover is confirmed, which releases each battery to its owner in the same guarded batch. There is no status button for completion.
- **Any active hold blocks handover** (safety, identity, ownership, quality). Doc 57 allows only specifically reviewed restricted movements under a hazard hold; none are implemented, so an unsafe battery stays in custody until a reviewed release.
- **QA independence:** the QA reviewer must hold `repairs.qa` and cannot be the assigned technician or anyone who logged work on the job. The checklist codes are placeholders until qualified staff approve the real checklist.
- **Payments:** online payment is not implemented; preparing a repaired handover requires staff to confirm the payment was handled under the approved policy outside the app. This is recorded on the handover.
- **Assisted handover permissions:** counter staff with `asset.intake` record the signed receipt; a different user with `repairs.manage` confirms. Assisted authorizations were extended (migration 0018 table rebuild) with resource `asset_handover`.
- **Technician portal:** `/staff` requires an MFA-assured technician/staff membership plus `repairs.diagnose`; services enforce branch and assignment (`assignedOnly`) on every read and write. Customer contact data is not projected to technicians.
- **Parts** are requests only. `job_parts` can't be issued without a stock movement reference, which arrives with PARTS-RECEIVING (doc 59).

## D-029 — Owner-delegated payment policy and QA checklist (2026-12-01)
- The owner asked to keep the repair payment policy simple and delegated the QA checklist. Both now live in `src/domains/workshop/policies.ts` as versioned constants.
- **Payment policy 2026-12-01-v1:** no advance payment; the customer pays only the approved quote version's amount, in full at collection, at the counter by cash or UPI; no repair charge if the quote is declined. No prices or fees are defined here. Quote terms (now `2026-12-draft-2`) embed this policy; warranty wording stays DRAFT. Repaired handovers record the policy version in their snapshot, and staff confirm full payment before preparing them.
- **QA checklist 2026-12-01-v1** (8 required items): work matches the approved quote; correct battery (tag matches intake); post-repair checks done to the workshop's approved procedure with results recorded; no new damage/swelling/leakage/overheating versus intake; no active hold; removed parts recorded; accessories match intake; customer summary accurate and published. It records what was verified, never how, so no technical procedure is published; the procedure itself remains with qualified staff. The checklist version is written to the QA audit record.
- Changing either wording requires a new version string.

