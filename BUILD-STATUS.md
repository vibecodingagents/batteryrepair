# Build status

- **Kit version:** 4.3 (merged from `main` on 2026-11-30; Phase 0 below was built against v4.0 and remains valid — only docs changed).
- **Selected release profile (planning target):** BANGALORE-REPAIR (doc 13 default). VENDOR-REFERRALS and STORE-CHECKOUT stay Planned behind their own gates.
- **Current gate:** PUBLIC-CATALOGUE — local implementation complete (see "PUBLIC-CATALOGUE evidence"); remaining items need owner input or staging. CORE-FOUNDATION, AUTH-FOUNDATION and MONETIZATION-BASELINE are complete locally; staging proof blocked on staging resources, the live Resend adapter and the real Turnstile widget (D-020).
- **Last updated:** 2026-11-30
- **Next step:** INQUIRY-CRM (Phase 2): repair/quote/fleet enquiry forms, guest submission, canonical lead, staff inbox and follow-up.

## v4.3 gate mapping
| v4.3 gate | Status | Notes |
|---|---|---|
| CORE-FOUNDATION | ✅ local · ⏳ staging | Doc 61 capability registry done (see below). Open: isolated **staging** D1/R2/cron proof (needs approval); generic outbox helper arrives with its first producer (INQUIRY-CRM). |
| AUTH-FOUNDATION | ✅ local · ⏳ staging | See "AUTH-FOUNDATION evidence" below. Not yet: live Resend adapter, real Turnstile widget, readiness-approval operator command, remote owner-grant procedure, real Google test (no credentials), reviewed privileged recovery rehearsal (D-020). |
| PUBLIC-CATALOGUE | ✅ local · ⏳ owner input/staging | See "PUBLIC-CATALOGUE evidence". Waiting on: real business details and coverage, policies (owner chose to add privacy policy later), GTM container for a staging test, staging run. |
| MONETIZATION-BASELINE | ✅ local | See "MONETIZATION-BASELINE evidence". Sponsor/affiliate/reporting tables and adapters stay Planned under their own gates. |
| Gate 0A (OTP) | **Retired** | Doc 50 supersedes it. Email/SMS/WhatsApp OTP are now AUTH-EMAIL-OTP / AUTH-SMS-OTP / AUTH-WHATSAPP-OTP expansion gates; no MSG91/WhatsApp account is needed for launch. |

## PUBLIC-CATALOGUE evidence (2026-11-30)
| Requirement (doc 13) | Implementation | Test evidence |
|---|---|---|
| Catalogue and coverage schema; national catalogue separate from service geography | Migrations 0007–0009: location aliases, vehicle categories/brands/models/variants, data sources, battery specs (scaled units; verified only with source + owner + reviewer + review date), services + coverage (explicit local slugs), product categories (real taxonomy names only), products (paise; high-voltage can never be checkout), product compatibility (verified requires evidence), search aliases, FTS5 projection, user permissions, catalogue imports | `catalogue.test.ts` |
| Draft Karnataka/Bangalore and nine areas; synthetic products/vehicles; demo isolated from production | Local seed: fictional brands (Demo Motors, Example EV Co), Bangalore + Whitefield/Koramangala published as demo, others draft; every fitment state. Repositories hide `is_demo` rows in production | integration: production flag returns no demo; E2E demo banner |
| Responsive pages: home, repair hub/services, locations, state/city/service/area, vehicle category/brand/model/variant, battery/parts sections and listings, product, finder, search | `src/pages/**` (data-driven; reserved slugs and drafts 404; alias 301) | E2E `catalogue.spec.ts`, `finder.spec.ts` (360 px + desktop, no horizontal scroll, no-JS menu/search) |
| Unknown/verified/rejected fitment; quote-only restrictions | `effectiveFitment` (expired/withdrawn verified → re-review), doc 07 CTA matrix | unit CTA matrix; integration fitment; E2E pack → "Book inspection", charger → quote, rejected never recommended, unverified specs "Unknown" |
| Search | Exact SKU/OEM first, aliases, escaped FTS5 prefix tokens, published-only, noindex results | integration (operator/SQL injection inert), E2E |
| Admin catalogue/coverage editing, import preview, evidence lifecycle, role separation | Explicit permission grants; status workflow with publish gates; fitment review queue (verify needs source + review ≤ 2 years; reject; withdraw); coverage toggles; CSV import preview/commit (drafts only, once per checksum, formula cells rejected) | `catalogue-admin.test.ts` (9); E2E admin flow |
| Metadata, canonical, sitemap, breadcrumbs | Per-page titles/descriptions, self-canonical only when indexable, BreadcrumbList JSON-LD, DB sitemap (published only), robots lists sitemap in production; no Product/Offer markup (no eligible offers) | E2E sitemap, JSON-LD |
| Route/event coverage registry; consent; no tags on private boundaries | Every route in the analytics registry and monetization page-kind registry (unit-enforced); consent banner (accept/decline/withdraw); cookie-independent HTML; GTM only when flag + ID + consent (cannot be enabled in local/test); first-party intake with consent proof, allowlist, dedupe, rate limit, daily budget | unit (registry coverage, client/server allowlist sync); integration intake (5); E2E analytics (template-only page_view, typed search never sent, withdraw, private pages clean, HTML identical with/without consent cookie) |
| Second synthetic city/model through records only (doc 61) | Admin publishes Mysore via records | E2E (local); staging pending |

| Admin field editing and draft creation | `/admin/catalogue/edit` (models, variants, products, services; optimistic concurrency via `updated_at`; published records need `catalogue.publish`; ₹/V/Ah/kWh converted to scaled integers, empty = unknown), `/admin/catalogue/new` (draft products/services, inactive coverage) | `catalogue-editor.test.ts` (5); E2E edit flow |
| `/admin/analytics` overview with unconfigured provider states | `/admin/analytics` → `/overview`; separate `analytics.read` grant (migration 0010); data-source statuses, consented first-party counts with <5 suppression, doc 16 panels marked "Not available yet" until their modules exist; last 30 completed IST days | `analytics-overview.test.ts` (2), unit IST window, E2E |

**Waiting on owner/staging (not claimed complete):** GTM path untested against a real container (no ID; flag locked off locally); real business, policy and coverage content (doc 60) — the owner will add the privacy policy later, and third-party analytics cannot be enabled in production before a privacy/consent notice exists; staging run. Charts (Recharts) arrive with the first real business metrics.

## MONETIZATION-BASELINE evidence (2026-11-30)
| Requirement (docs 13, 51–53) | Implementation | Test evidence |
|---|---|---|
| Settings + typed policy, all channels off by default; migrations never overwrite operator settings | `monetization_settings`, `monetization_provider_readiness`, `monetization_placements` (3 slots, disabled, no provider IDs), `monetization_content_policy`, append-only `monetization_policy_history` (migrations 0005–0006); `src/domains/monetization/*` | integration: seeded all-off, invalid settings → 503 fail closed |
| One shared policy evaluator, most-restrictive rule, hard-denied page kinds, revision-approved content, ≤2 slots, consent | `evaluateMonetizationPolicy`, `channelEffective` | unit: every denied kind, null kind, unpublished/preview/stale revision, pause, preference off, slot cap, desktop-only sidebar, never live slots |
| Every route classified; none eligible today | `src/domains/monetization/pages.ts` | unit: all `src/pages` files classified, none eligible |
| No provider code / requests anywhere | inert `AdSlot.astro` (non-production preview box only) | unit source scan (no AdSense/DoubleClick hosts, no iframes); E2E network sweep over public/auth/unknown routes and all admin pages → zero ad/analytics requests; `/ads.txt` 404 |
| Permissions, recent MFA, revisions, idempotency, audit | admin read/pause; super_admin + recent MFA for preferences/resume/activate | integration: anon/customer/staff/unassured denied; admin cannot PATCH; stale MFA denied; idempotent replay; 3 concurrent saves → 1; history append-only |
| Fast audited pause; resume is a new decision; activation honest | pause retries against concurrent edits and is idempotent; activate always 422 `channel_not_implemented`; readiness check makes no provider request | integration + E2E pause drill |
| Admin UI | `/admin/settings/monetization`: status, channels desired/effective/reason, preferences, deferred formats locked, locked eligibility matrix, previews, history | E2E |
| Public policy endpoint | `GET /api/v1/monetization/policy` denies all (no content registry yet), no-store, no input reflection | integration + E2E |

## Doc 61 capability registry evidence (2026-11-30)
- `src/domains/capabilities/registry.ts`: 27 typed capabilities (key, label, domain, spec refs, gate, release profiles, dependencies, owner role, lifecycle, implementation version, single mapping to an env flag or auth-policy key, pause behaviour, evidence, next action). States computed — never stored — from the doc 50 policy, env flags and provider configuration: Planned / In development (lifecycle) and Enabled / Ready / Needs configuration / Blocked / Paused / Deprecated (availability).
- Operator stop: `CAPABILITY_PAUSES` (comma list); unknown keys surface as warnings. `assertCapability` enforces at the mutation point: wired into invite create/accept and owner-setup completion.
- `/admin/capabilities` (MFA-assured admins, read-only, no switches) and `GET /api/v1/admin/capabilities`; environment/provider configuration status shown without secrets.
- Tests: `tests/unit/capabilities.test.ts` (9: metadata integrity, single mapping, planned never Enabled, policy-derived states, fail-closed without policy, pause + dependant Blocked, all doc 61 states with fake capabilities, cycle detection); `tests/integration/capabilities.test.ts` (direct API blocked while paused even for a security admin; admin-only view, no secrets); E2E admin capability page.

## AUTH-FOUNDATION evidence (2026-11-30)
| Requirement (doc 13 / 29 / 50) | Implementation | Test evidence |
|---|---|---|
| Authentication Settings: desired vs effective vs readiness, locked controls, versioned saves with reason, recent MFA, audit, history, conflict handling | `auth_policy`, `auth_policy_audit`, `auth_provider_readiness` (migrations 0002–0003); `src/domains/auth-policy/*`; `GET/PATCH /api/v1/admin/settings/authentication`, `/history`; `/admin/settings/authentication` UI | `auth-policy.test.ts` (defaults, emergency stop, seed never overwrites, locked/unknown/unimplemented/last-method/stranding rejected, stale + concurrent saves → one winner, audit append-only, rollback on failed audit/idempotency write, API: anon/customer/non-security-admin/unassured/stale-MFA/bad-origin/no-key/no-reason denied, idempotent replay, 409/422); E2E admin toggles guest checkout and sees history |
| Gate on every Better Auth route; direct library route bypass denied | `src/lib/auth/gate.ts` | Unknown and MFA-weakening routes 404; Google routes 403 while not effective; invalid policy → new sign-ins 503 while session routes still answer; E2E `two-factor/disable` and `delete-user` 404 |
| Customer email/password, verification link, password reset (fake sender), neutral responses | `/register`, `/verify`, `/forgot-password`, `/reset-password`, `/login` | Integration: unverified sign-in blocked, verification link activates, generic errors; E2E: neutral register for new and existing email, unverified sign-in message, neutral reset, invalid reset link |
| Customer sign-in off does not affect privileged login; looks like bad credentials | gate `password_sign_in` | `auth-policy.test.ts` |
| Abuse controls: Turnstile on sign-up/reset/resend, atomic HMAC-keyed rate limits | `src/lib/security/{turnstile,rate-limit}.ts` | missing/forged token → 400; 6th sign-up per IP → 429; 20 concurrent hits / limit 5 → exactly 5; no raw IP stored; Turnstile verifier checks success, hostname, action, freshness, network failure (mocked Siteverify) |
| First-owner setup: one-time, environment/identity bound, impossible before full privileged assurance | `owner_setup_grants`, `environment_initialization`, `src/domains/identity/setup.ts`, `/setup`, `npm run owner:grant:local` | `owner-setup.test.ts`: not signed in, no TOTP, other user, wrong origin, stale MFA all refused; 3 concurrent completions → 1; second grant refused; init record immutable |
| Privileged invites: expiry, single use, email-bound, MFA before membership | `privileged_invites`, invite APIs | duplicate pending refused; invitee can register while customer sign-up is off, stranger cannot; acceptance needs TOTP; 2 concurrent accepts → 1; other user, expired, revoked refused |
| Mandatory privileged MFA, revocation, step-up | D-006 + upserted `session_assurance.verified_at`; `/mfa` step-up mode | `auth-mfa.test.ts` (9 tests) + step-up refresh test; MFA disable route denied |
| Session tokens never reach page scripts | token scrubbing in `src/lib/auth/response.ts`; `revoke-session` denied | integration strip test; E2E `get-session` body contains no `token` |
| Guest sessions/grants isolated | `guest_sessions`, `guest_resource_grants`, `src/domains/identity/guest.ts` | `guest-sessions.test.ts`: hash-only storage, other guest/resource/action/guessed token denied, expiry, revocation, rotation |
| Account security page | `/my-account/security` (methods, sessions, sign out others, change password) | E2E |
| Bounded cleanup job | `auth.cleanup` (migration 0004, cron `17 * * * *`) | `jobs.test.ts` |
| OTP methods Planned and off; no MSG91/WhatsApp needed | `IMPLEMENTED` map; toggles disabled in UI; `not_implemented` on enable | `auth-policy.test.ts`, E2E (SMS switch disabled) |

## Completed with evidence

### Phase 0 checklist (doc 13)
| Item | Status | Evidence |
|---|---|---|
| Package manager, lockfile, strict TS, lint/format, Astro + React + official Cloudflare adapter, shared UI, env validation | ✅ | `package-lock.json`; `tsconfig.json` extends `astro/tsconfigs/strictest`; `eslint.config.js` (includes a no-SQL-interpolation rule); Prettier; `src/lib/env.ts` (zod, fails closed with a 503, never echoes values); design tokens in `src/styles/global.css` with a WCAG contrast test |
| Wrangler local D1, reviewed Drizzle migrations, Better Auth schema, server-only scoped repositories | ✅ | `migrations/0000_foundation.sql` (generated + reviewed), `0001_append_only_audit.sql` (custom); `src/db/schema.ts`; repositories in `src/domains/{identity,files,location,jobs}` use bound SQL with scope predicates |
| Runtime / auth / atomic-batch / R2 / scheduler spike (docs 22–28) | ✅ local · ⏳ staging | See "Spike results" below |
| Synthetic identity and region fixtures | ✅ (vendors deferred, D-017) | `seeds/fixtures.mjs`, `scripts/seed-local.mjs`: 6 demo users (super_admin, staff, technician, 2 customers, 1 suspended), 5 states, 12 cities, 9 Bangalore areas, 2 branches — all `is_demo=1` and **draft** |
| CI for lint, typecheck, unit, build, DB policy tests | ✅ written · ⏳ not yet run on GitHub | `.github/workflows/ci.yml` (secret scan, lint, format, typecheck, unit, workerd integration, clean migration apply, build, dry-run bundle of both Workers, Playwright E2E, `npm audit --audit-level=high`) |
| README setup, status, decisions | ✅ | `README.md` "Local development", this file, `DECISIONS.md` |
| Safe logging, request IDs, error pages, feature flags, no-store authenticated responses | ✅ | `src/lib/logging` (key + pattern redaction, no error messages/stacks); `X-Request-Id` on every response; `404.astro` (real 404), `500.astro` (reference ID only); `src/lib/flags` (23 flags, all off); private roots `Cache-Control: private, no-store` |
| Analytics capability model, optional-consent design, provider interfaces, cost guards, event registry, synthetic report fixtures | ✅ foundation · ◐ permission grants | `src/domains/analytics/{events,routes,consent,sanitize,providers,budget}.ts`; `tests/fixtures/analytics-synthetic-report.json`. Not yet built: the `analytics.*` permission grants (doc 16) and the event intake endpoint — scheduled with the admin analytics UI (Phase 1/6) |

### Spike results (local workerd / Miniflare)
| Capability | Result | Test |
|---|---|---|
| Astro SSR on the Cloudflare adapter, static assets, API endpoints, cookies | ✅ built Worker served by `wrangler dev` | `tests/e2e/foundation.spec.ts` |
| D1 migrations + prepared queries + Drizzle mapping | ✅ | `tests/integration/schema.test.ts` (tables, FKs, CHECKs, UNIQUE, append-only triggers, null-scope uniqueness) |
| Better Auth email/password, verification, sign-in/out, D1 session lookup | ✅ | `auth-mfa.test.ts` |
| Privileged MFA (TOTP): enrollment, wrong-code rejection, 2-step sign-in, per-session assurance, no bypass via a non-TOTP session, immediate revocation of membership/suspension | ✅ | `auth-mfa.test.ts` + E2E admin enrollment flow |
| Guarded atomic batch (`changes()` guard), multi-SKU rollback, concurrent last stock (1 of 5 succeeds), stale version, one active assignment per lead | ✅ | `atomic-batch.test.ts` |
| Private R2 reauthorized stream (owner only, no-store, nosniff, attachment, active types not inline, admin requires MFA, missing = forbidden) | ✅ | `private-files.test.ts` |
| Scheduled Worker: cron → lease → bounded task → fenced finish; duplicate invocation skipped; expired lease taken over and stale owner fenced out; disabled job never runs | ✅ | `jobs.test.ts` |
| Bundling both Workers for deploy | ✅ dry run only (no upload): app 2,830.87 KiB / 629.57 KiB gzip | `wrangler deploy --dry-run` |

## Files/migrations changed
- Config: `package.json`, `package-lock.json`, `astro.config.mjs`, `wrangler.jsonc`, `workers/jobs/wrangler.jsonc`, `tsconfig.json`, `drizzle.config.ts`, `eslint.config.js`, `.prettierrc.json`, `.prettierignore`, `.gitignore`, `.dev.vars.example`, `vitest.unit.config.ts`, `vitest.integration.config.ts`, `playwright.config.ts`, `.github/workflows/ci.yml`
- Migrations: `migrations/0000_foundation.sql`, `migrations/0001_append_only_audit.sql` (+ Drizzle `meta/`)
- App: `src/middleware.ts`, `src/env.d.ts`, `src/db/schema.ts`, `src/lib/**`, `src/domains/**`, `src/layouts/*`, `src/components/**`, `src/pages/**`, `src/styles/global.css`, `public/favicon.svg`
- Jobs: `workers/jobs/index.ts`
- Seeds/scripts: `seeds/fixtures.mjs`, `scripts/seed-local.mjs`, `scripts/reset-local.mjs`, `scripts/e2e-server.sh`
- Tests: `tests/unit/*` (4 files), `tests/integration/*` (6 files + harness), `tests/e2e/foundation.spec.ts`, `tests/helpers/*`, `tests/fixtures/*`
- Docs: `README.md` (setup section appended), `BUILD-STATUS.md`, `DECISIONS.md`

## Commands run — AUTH-FOUNDATION (2026-11-30, local container, Node 22.23.5)
| Command | Result |
|---|---|
| `npm run lint` / `format:check` / `typecheck` | ✅ exit 0; typecheck 0 errors, 0 warnings |
| `npm run test:unit` | ✅ **69 passed** |
| `npm run test:integration` (workerd) | ✅ 18 files, **112 passed** |
| `npx wrangler d1 migrations apply DB --local` | ✅ 0002–0004 applied |
| `npm run build` | ✅ |
| `CI=1 npx playwright test --trace off` | ✅ **42 passed**, 2 skipped by design |
| `wrangler deploy --dry-run` (app / jobs) | ✅ 3,311.41 KiB / 727.58 KiB gzip; 6.22 KiB — nothing uploaded |
| `npm audit --audit-level=high --omit=dev` | ✅ exit 0 |
| `npm run owner:grant:local` | ✅ creates one grant; second attempt and `--remote` refused |

## Commands run and exact pass/fail summary — Phase 0 (2026-11-27, local container, Node 22.23.5)
| Command | Result |
|---|---|
| `rm -rf node_modules && npm ci` (npm 10.9.9) | ✅ installed |
| `npm run lint` | ✅ exit 0, 0 warnings |
| `npm run format:check` | ✅ all files formatted |
| `npm run typecheck` | ✅ 0 errors, 0 warnings (69 files) |
| `npm run test:unit` | ✅ 4 files, **41 passed** |
| `npm run test:integration` (workerd) | ✅ 6 files, **31 passed** |
| `npx wrangler d1 migrations apply DB --local` | ✅ 0000 + 0001 applied |
| `npm run db:seed:local` | ✅ 6 users, 5 states, 9 areas, 3 memberships |
| `npm run build` | ✅ |
| `CI=1 npx playwright test --trace off` | ✅ **13 passed**, 1 skipped by design (stateful admin TOTP enrollment runs on desktop only) — 360px mobile + desktop |
| `wrangler deploy --dry-run` (app + jobs) | ✅ bundles built, nothing uploaded |
| `npm audit --audit-level=high --omit=dev` | ✅ no high/critical; 4 moderate (see risks) |

## Manual review / screenshots
- Headers checked with curl on the workerd preview: hashed CSP plus `frame-ancestors 'none'`, nosniff, DENY, `X-Robots-Tag: noindex`, `/admin` → 303 `/login`, `private, no-store`, real 404.
- No screenshots taken (nothing to review visually beyond a placeholder home page yet).

## Known defects and security risks
- **Concurrency proofs are local only.** Miniflare D1 serializes writes in one process; guard/race behaviour must be re-proven on a real staging D1 (D-012).
- **Better Auth database rate limiter is read-modify-write, not atomic.** Fine as defence in depth; Gate 0A adds the atomic `auth_rate_buckets` limiter (doc 29/30) before any OTP send path.
- Cache classification checks `Set-Cookie` in middleware; cookies set through `Astro.cookies` are appended later by the adapter. Private roots are always no-store, and no public page sets cookies today. Phase 1 must keep public pages cookie-free or route cookie-setting through private paths (follow-up test to add).
- `limits.cpu_ms: 50` is provisional; Better Auth password hashing (scrypt) CPU cost on Workers Paid is unmeasured.
- 4 moderate `npm audit` advisories, all in dev tooling (esbuild dev-server advisory via drizzle-kit's `@esbuild-kit`; eslint-plugin-astro chain). Not shipped in the Worker bundle.
- Local email verification uses an in-memory capture adapter; there is no local UI to read verification links (self-signup is disabled behind `customer_signup` anyway).
- CI workflow has not run on GitHub yet; the first push will be its first execution.

## Blockers and owner decisions needed
1. **Cloudflare foundation gate (staging):** needs operator approval to create staging D1/R2/Workers resources and a least-privilege API token. Without these, "production-like preview", "D1 staging migrations", "private R2 download" and "scheduled Worker lease" are proven locally only.
2. **Two-vendor isolation test** (foundation gate) depends on Phase 3 vendor tables (D-017).
3. Business facts remain unverified (legal entity, branch addresses, coverage, pricing): all location fixtures are draft/demo; nothing is published.

## Feature flags (local / staging / production)
All 19 environment flags are **off** (`FEATURE_FLAGS=""`); external-effect flags cannot be enabled in local/test. Customer auth methods moved to the doc 50 policy: desired defaults seeded per doc 50; effective locally = email/password, verification, reset; Google off (not configured); guest booking/checkout blocked (features not built); all OTP Planned/off. No staging/production environments are configured.

## Next step
INQUIRY-CRM (Phase 2).

## Owner inputs and when they are needed
| Input | Needed for | When |
|---|---|---|
| GTM container ID (`GTM-XXXXXXX`, public) + approval to enable `third_party_analytics` | Consent-gated GA4 collection | Staging test before CORE-RELEASE; production only after the privacy/consent notice exists |
| GA4 property (configured inside GTM; separate staging property or staging disabled) | Collection | Same time as GTM |
| GA4 property ID + read-only service credential (secure form, never chat) | Embedded GA4 reports in `/admin/analytics` | REPORTS-ADVANCED (after core launch) |
| Search Console domain verification (DNS access) | SEO monitoring | At production launch |
| Privacy policy and other policies | Public policy pages; prerequisite for enabling third-party analytics | Owner will add later; before CORE-RELEASE |
| Real business details, coverage, prices (doc 60) | Publishing real pages | Before CORE-RELEASE |
| Resend domain, Turnstile keys, Google OAuth credentials | Customer auth on staging/production | Before staging UAT | Before staging UAT: Resend adapter, Turnstile widget, readiness-approval operator command (D-020).
