# 28 — D1, Drizzle and Better Auth implementation contract

This document replaces any assumptions about interactive SQL transactions or provider-enforced user row policies. One core D1 SQLite database per environment keeps orders, stock, repairs, lead assignments, consent, identity membership and domain outbox consistent. Use Drizzle D1 adapter for typed SQL and reviewed SQLite migrations; raw bound statements via D1 binding for critical guarded batches. Keep adapter interfaces portable for future database migration. Verify real D1 behavior in staging, not just an in-memory test.

## Schema and migrations
Use TEXT IDs (application UUIDs or library IDs), INTEGER UTC epoch milliseconds, checked INTEGER booleans, integer INR paise within safe JS integer range, scaled integer or decimal text measurements, CHECK-constrained status, foreign keys and unique/partial indexes. `NULL` is unknown; do not assume SQLite nullable uniqueness behaves like business uniqueness. Explicitly test scope keys with null and use normalized scope or appropriate partial indexes. JSON text must be schema-validated. Use Drizzle generated/reviewed migrations; handwritten SQL for FTS5, partial constraints, triggers, guards if required. Keep one migration ledger and avoid running both ORM and Wrangler competing migrators. Enable/test FK behavior, clean apply, upgrade, export and restore. Avoid PostgreSQL-specific SQL syntax and `FOR UPDATE`. D1 has query/parameter/size limits: chunk imports and report queries, no giant SQL or BLOBs.

## Atomic writes and race safety
D1 `batch()` is an atomic SQL transaction if a statement errors; an UPDATE affecting zero rows is NOT an error. Never assume `db.transaction()` with arbitrary asynchronous JS callbacks or multiple sequential requests is atomic. Never SELECT stock then decrement without a conditional write. Use SQL predicates including expected state/version, authorization scope, consent freshness and stock counts at mutation time. Implement guarded multi-statement batches with an explicit SQL failure if a required predicate/row count fails. Pre-generate IDs and bind parameters. One validated business operation + outbox + idempotency record in same database transaction. External HTTP calls outside DB; reconcile their outcomes.

Illustrative stock pattern; adapt and test actual SQLite/D1 driver behavior before adopting:
```sql
-- migration: a guard table that accepts only 1
CREATE TABLE mutation_guards (
  mutation_id TEXT NOT NULL PRIMARY KEY,
  ok INTEGER NOT NULL CHECK (ok = 1)
);
-- all following statements sent in ONE DB.batch() with bound parameters
UPDATE inventory
 SET reserved = reserved + ?, version = version + 1
 WHERE id = ? AND version = ? AND on_hand - reserved >= ?;
INSERT INTO mutation_guards (mutation_id, ok) VALUES (?, changes());
-- then insert reservation, ledger, order/outbox and idempotency rows
DELETE FROM mutation_guards WHERE mutation_id = ?;
```
Quantity must be validated positive and duplicated bound quantities equal. Guard must immediately follow the single-row UPDATE; SQLite `changes()` must report that UPDATE in the same D1 batch (prove on deployed environment). If not reliably supported, implement equivalent tested constraint/trigger or guarded insert pattern. Every mandatory mutation must guard expected effects or roll back. Do not use `INSERT OR IGNORE` to hide a failed guard. Test that a failed second SKU rolls back first SKU and all orders/outbox; two last-stock requests result in at most one success; retry returns same result; stale quote/version rejected. Do not release a hold twice. No external payment captured based solely on a local failed reservation; reconcile late success and approved refund path.

For leads: partial unique index on active assignment, scoped conditional insert/update that rechecks active vendor, service/area capability, assignment state, named consent and expiration. Guard zero inserted/updated rows; log routing/audit in same batch. Concurrent assignments cannot both succeed. Contact reveal SELECT must join current assignment, membership, vendor, lead and named unrevoked unexpired consent; audit authorized reveal, return only permitted fields and no-store. Treat consent change and access ordering explicitly; never assume previously disclosed information can be recalled. Recheck before any further disclosure or outbox delivery.

## Better Auth architecture
Use official Astro integration and supported Drizzle SQLite/D1 adapter for installed versions; verify auth schema generator/CLI and use reviewed migrations. Configure `/api/auth/[...all].ts` handler in server runtime according to official guide. Initialize using Worker environment/bindings, not browser credentials. Verify session via server library; application `profiles` and membership IDs link to actual auth user table. Do not hand-roll password hashing, session token generation, OAuth or MFA. Choose stable supported Better Auth plugins and validate their Workers runtime requirements, crypto CPU cost, email verification/reset and session revocation. If no compatible stable MFA or auth adapter, block privileged production login until resolved; do not silently weaken requirements. Public signup grants customer only; privileged roles via approved invites with one-time expiration and audit. V4: customers may verify phone via SMS OTP or real email via OTP/password; optional verified Google OAuth. Privileged accounts require verified real email/password and TOTP. Use supported Better Auth plugins and reviewed migrations with MSG91/Resend delivery adapters (docs 29–31); no live sends until configured and approved. Prove that passwordless, social and recovery routes cannot bypass privileged MFA. Phone-only synthetic email, if required by library, must not be treated as verified/deliverable.

Session: Secure HttpOnly cookie, appropriate SameSite, explicit trusted origins and canonical base URL, no wildcard origin. Use current membership checks on every protected API and download; do not authorize from cached JWT roles or client state. Session cookie caching (if enabled) must not delay suspension/revocation enforcement; privileged scopes fail closed on current DB checks. Protect auth endpoints from abuse, CSRF and account enumeration. Secrets set with Wrangler; rotate/revoke sessions with documented procedures. Separate staging and production credentials and callbacks.

## Access layer
Suggested typed service APIs: `requireSession`, `requirePermission`, `resolveScope`, `getOwnOrder`, `getBranchJob`, `getAssignedLeadPreview`, `revealAuthorizedContact`, `getAuthorizedFile`, `runScopedReport`. Repositories receive verified actor scope, use bound SQL and explicit joins/predicates, return minimal DTOs. Never pass raw query/filter fields through to SQL. Test all roles incl. anonymous, suspended, revoked, cross-tenant and mismatched resource parent. No browser D1 credential, direct REST proxy or arbitrary SQL admin tool. Server service binding/DB code only.

## Recovery and scale
D1 Paid Time Travel 30-day window and 10GB max database; verify actual plan. Record RPO/RTO, use supported export and secure approved independent backup with retention; restore to test database and reconcile auth, stock, orders, consent and R2 metadata. Never restore live DB casually; use operator-approved incident procedure and reconcile payments/referrals after restore. FTS index rebuild and schema/version integrity tests required. Monitor indexed query duration/rows read/write, contention and storage. If throughput/storage necessitates migration, plan explicit downtime or tested dual-write/cutover with source-of-truth, checksums, reconciliation and rollback; do not assume cross-DB transactions.

References (verify installed versions): https://better-auth.com/docs/integrations/astro ; https://better-auth.com/docs/adapters/drizzle ; https://orm.drizzle.team/docs/connect-cloudflare-d1 ; https://developers.cloudflare.com/d1/worker-api/d1-database/ ; https://developers.cloudflare.com/d1/platform/limits/ ; https://developers.cloudflare.com/d1/reference/time-travel/

## V4 compatibility spike
Verify installed versions and runtime for phone, email OTP, TOTP, Google optional OAuth, identity linking, concurrent OTP challenge consumption, atomic abuse counters and separate partner grants. Do not hand-roll protocol or hash passwords yourself. If any plugin/runtime combination fails, keep that method disabled and document the blocker. Verify same D1 guarded batches for CRM pipeline, sync jobs and one-time MCP approval consumption. OAuth provider selection is an explicit architecture decision pending staging proof (doc 44).
