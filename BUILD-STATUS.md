# Build status

- **Kit version:** 4.3 (merged from `main` on 2026-11-30; Phase 0 below was built against v4.0 and remains valid — only docs changed).
- **Selected release profile (planning target):** BANGALORE-REPAIR (doc 13 default). VENDOR-REFERRALS and STORE-CHECKOUT stay Planned behind their own gates.
- **Current gate:** CORE-FOUNDATION — local implementation done, staging proof and the v4.3 additions listed below still open.
- **Last updated:** 2026-11-30
- **Next step:** AUTH-FOUNDATION (doc 13 / doc 50), which replaces the retired "Gate 0A". OTP is no longer a launch requirement.

## v4.3 gate mapping
| v4.3 gate | Status | Notes |
|---|---|---|
| CORE-FOUNDATION | ◐ local done | Missing from v4.3: typed capability/dependency registry with Planned/Blocked/Ready/Enabled/Paused states and per-feature stop behaviour (doc 61; current `src/lib/flags` is a precursor), configuration/readiness status, idempotency/outbox helpers beyond the tables, and isolated **staging** D1/R2 (needs approval). |
| AUTH-FOUNDATION | Planned (next) | Doc 29 one-time `owner_setup_grants` first-owner setup + reviewed recovery; doc 50 `/admin/settings/authentication` with `auth_policy` / `auth_policy_audit` / provider readiness, desired vs effective, locked controls, recent-MFA versioned saves; customer email/password + verification link + reset (Resend adapter mocked); Google effective only when configured; guest sessions/grants; gating of `/api/auth/*` by effective policy; invite flow; tests for init races, replay, linking, bypass, revocation, guest isolation. Already done: privileged email/password + TOTP with per-session assurance. |
| MONETIZATION-BASELINE | Planned | Docs 51–56: settings + typed policy with fake provider, all channels off, excluded-route tests. |
| Gate 0A (OTP) | **Retired** | Doc 50 supersedes it. Email/SMS/WhatsApp OTP are now AUTH-EMAIL-OTP / AUTH-SMS-OTP / AUTH-WHATSAPP-OTP expansion gates; no MSG91/WhatsApp account is needed for launch. |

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

## Commands run and exact pass/fail summary (2026-11-27, local container, Node 22.23.5)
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
All 23 flags are **off** in every environment (`FEATURE_FLAGS=""`). External-effect flags cannot be enabled in local/test by construction. No staging/production environments are configured.

## Next step
AUTH-FOUNDATION (see gate mapping), plus the CORE-FOUNDATION capability registry from doc 61. Then MONETIZATION-BASELINE and PUBLIC-CATALOGUE (Phase 1).
