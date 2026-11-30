# 52 — Admin Advertisement & Monetization Settings (binding V4.2 policy)

## Purpose
Add `/admin/settings/monetization` under Admin > Settings > Monetization. It mirrors the intent/readiness/effective approach of doc 50 Authentication Settings without changing any login defaults. All revenue channels are optional. An authorized operator can prepare settings and preview slots, then explicitly activate independently after readiness gates. Ads must never outrank repair inquiries, store sales, privacy or accessibility. The global pause and hard page exclusions cannot be overridden by content editors, external APIs, integrations or MCP.

## Defaults and controls
| Key | Desired launch value | Meaning |
|---|---|---|
| `monetization_paused` | false | Global emergency pause overrides all public ad/affiliate channels |
| `adsense_enabled` | false | Master switch for Google ad serving |
| `blog_ads` | true | Eligible published blog articles only |
| `vehicle_info_ads` | true | Reviewed editorial vehicle information pages only |
| `battery_guide_ads` | true | Reviewed educational battery guides |
| `top_banner` | true | Optional manual banner below intro, not before primary content |
| `sidebar_banner` | true | Desktop-only manual slot |
| `in_article_ads` | true | Manual slot between substantive sections |
| `mobile_anchor_ads` | false | Deferred, separate policy/performance review |
| `vignette_ads` | false | Deferred, separate policy/performance review |
| `auto_ads` | false | Deferred; requires confirmed Google-console exclusions |
| `direct_sponsors_enabled` | false | Independent first-party sponsorship channel |
| `affiliate_enabled` | false | Independent disclosed affiliate links |
| `adsense_reporting_enabled` | false | Independent read-only reporting connection |

True subordinate flags are preferences, not serving authorization. All public monetization is effectively OFF at launch. A switch can show desired enabled but effective blocked. Reporting may remain enabled when ads are paused; global emergency pause affects public rendering, not authorized historical finance reports. Settings are site/environment scoped; no per-user personalized ad targeting or vendor ad controls at launch. No setting may disable required consent, page classification, staff MFA or audit enforcement.

## Admin UX
Use a responsive settings card layout: header and global status (Off/Ready/Active/Blocked/Paused), Google account/site readiness checklist, grouped channel switches, placement preferences, content eligibility matrix (locked exclusions), reporting connection, preview, audit history. Show desired vs effective state, reasons, last verification timestamp and a link to relevant provider console (not an automatic external action). Include Save changes, Cancel, Test configuration (no live ad calls), Activate after approval, and a clear Pause all public monetization button. Confirm risky enablement, display estimated impact, require fresh privileged MFA for activation, credential change and resumption. Pause should be fast and audited; never require external provider uptime to stop local requests. Hide connection secrets, show masked identifiers only. Never let an editor paste raw Javascript, HTML, iframe or tag manager snippet. Use a draft/save/publish process, optimistic revision check and validation errors.

## Authorization
Default-deny `monetization.read`, `monetization.configure`, `monetization.activate`, `monetization.reporting.read`, `monetization.finance`, `monetization.creative.review` permissions. Map these to existing admin roles via doc 09; superadmin/security admin controls activation, assigned editor can propose draft placements/content, finance reads earnings and records reconciliations. Explicitly check session, current role, MFA and environment on server. Staff/vendor/customer/developer API clients have no monetization write access. MCP read-only aggregate report only if later specifically approved, no activation or budget changes. Do not add permissions automatically to all admin roles.

## Canonical data model (D1/Drizzle)
Reuse existing audit, provider connections and role model; these are logical new tables, not a second auth/CRM system. Align with existing ID conventions before migration. UTC integer timestamps, integer booleans with CHECK, foreign keys, explicit NOT NULL/unique constraints. Secrets remain in Worker secret bindings or encrypted integration vault, never public config.
| Table | Required fields and constraints |
|---|---|
| `monetization_settings` | environment PK (one row per env database), desired_flags_json validated against fixed Zod schema, revision integer, updated_by FK, updated_at; default deny if missing/invalid |
| `monetization_provider_readiness` | id, environment, channel, state enum unconfigured/pending/ready/blocked/revoked, config_revision, evidence_ref, checked_at, expires_at nullable, approved_by, approved_at; unique environment/channel |
| `monetization_placements` | id, key unique, page_kind, format, enabled, desktop/mobile rules, provider_slot_id nullable, revision; no user-defined HTML |
| `monetization_content_policy` | content entity type/id, editorial_class, approved_for_ads, approved_by, approved_at, reviewed_revision; unique content identity; missing/changed revision denies |
| `monetization_policy_history` | id, environment, prior/new revision, redacted changed flags, actor_id, action, reason, request_id, timestamp; append-only |
| `monetization_report_daily` | see doc 54 (separate reporting facts) |
| `sponsor_*` and `affiliate_*` | see docs 55–56 |

Use migrations with all channel defaults false as above, then seed subordinate preferences. Fresh deployment cannot be monetized accidentally by old rows or omitted configuration. Atomic D1 batch with conditional revision update and audit record; ensure losing revision cannot commit a misleading success audit. Use validated guarded statements/constraints and test conflict behavior, no PostgreSQL locks or unsupported interactive transactions. Outbox tasks for cache invalidation and provider review reminders; no live activation as an outbox side effect. Compute effective policy server-side; do not store a freely editable effective boolean.

## API contracts (internal, not partner API)
- `GET /api/v1/admin/monetization/settings`: desired/effective flags, version, readiness, locked exclusions and safe provider metadata.
- `PATCH /api/v1/admin/monetization/settings`: validated allowlisted intent fields, expected revision, reason; rejects unknown flags, protected fields, unauthorized activation and stale revisions (409).
- `POST /api/v1/admin/monetization/readiness/check`: internal config validation; optional provider read-only account check after authorization, no live ad fetch.
- `POST /api/v1/admin/monetization/activate`: channel, expected revision, reviewed config and explicit confirmation; recheck readiness and MFA; audit; no auto billing.
- `POST /api/v1/admin/monetization/pause`: channel or all; audit and invalidate; idempotent. Resume is a new activation gate.
- `GET /api/v1/admin/monetization/history`: paginated, scope-filtered redacted audit records.
- `GET /api/v1/monetization/policy?contentKey=...`: same-origin public read-only, no-store, bounded input/rate, only approved published content, safe allowed placements and public provider IDs, no staff/finance/consent information. Return deny on missing/invalid/stale settings, preview, private or unpublished content. Do not reflect arbitrary URL or use query values to bypass classification.

All admin endpoints private no-store, CSRF/session validation for mutations, standardized errors, no raw config dumps. Maintain an explicit settings schema version. Use UI flags as display only; verify the server rejects direct unapproved calls. Consent checked before third-party loading, never derived from admin enablement.

## Effective policy and guardrails
A public channel can be active only when not paused, production approved, relevant channel intent enabled, provider/creative readiness for exact config revision valid, route kind allowed, current published content approved, placement approved, request/context safe, and consent requirements satisfied. Apply most restrictive rule. No ads on private, transactional, service-intent, product/commerce, search, error, developer, auth, or personally identifying routes. Denied routes cannot opt in through admin settings. A signed-in customer on an otherwise public article is not grounds to expose account/session info to ads; use the same anonymous public content and consent policy; deny personalized/account-specific content. Direct banners and affiliate links also follow doc 53. Disable when readiness expires or provider approval is revoked. API outage -> no ad loading; do not use stale KV as authorization. Public cache contains inert markup only.

## Acceptance
Settings UI reflects real state, not decorative toggles. Tests prove all channels off by default, locked route policy and consent gates, permissions/MFA, atomic revisions, audit, readiness invalidation on config changes, concurrent editors, no credential leaks, no ads on excluded routes, global/channel pause and recovery. Use local fakes only. Initial launch can pass with all providers unconfigured; a later monetization release cannot pass without its own checks. No new paid service is required to build these controls.
