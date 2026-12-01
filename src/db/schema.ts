/**
 * Canonical D1 (SQLite) schema — Phase 0 foundation.
 *
 * Conventions (docs 05, 28):
 * - TEXT primary keys (application UUIDs; Better Auth IDs for auth tables).
 * - INTEGER UTC epoch milliseconds for timestamps.
 * - Integer booleans (0/1) with CHECK constraints.
 * - CHECK-constrained status enums, FK constraints, explicit indexes.
 * - NULL means unknown. Nothing here is exposed to browsers; all access goes
 *   through server-side scoped repositories (src/domains/**).
 *
 * Drizzle generates reviewed SQL into ./migrations; Wrangler applies it.
 * Handwritten SQL (guards, partial indexes) lives in custom migrations.
 */
import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const nowMs = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

// ---------------------------------------------------------------------------
// Better Auth core + twoFactor plugin + database rate limit (doc 28/29).
// Field (JS key) names follow Better Auth's model; SQL columns are snake_case.
// ---------------------------------------------------------------------------
export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  twoFactorEnabled: integer("two_factor_enabled", { mode: "boolean" }).default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(nowMs),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(nowMs),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(nowMs),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(nowMs),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    index("account_user_id_idx").on(t.userId),
    uniqueIndex("account_provider_account_uq").on(t.providerId, t.accountId),
  ],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(nowMs),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(nowMs),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const twoFactor = sqliteTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: integer("verified", { mode: "boolean" }).default(true),
    failedVerificationCount: integer("failed_verification_count").default(0),
    lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("two_factor_secret_idx").on(t.secret),
    index("two_factor_user_id_idx").on(t.userId),
  ],
);

export const rateLimit = sqliteTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: integer("last_request").notNull(),
});

// ---------------------------------------------------------------------------
// Application identity: profile, memberships, privileged session assurance.
// ---------------------------------------------------------------------------
export const ROLES = [
  "customer",
  "super_admin",
  "admin",
  "staff",
  "technician",
  "vendor_owner",
  "vendor_agent",
] as const;
export type Role = (typeof ROLES)[number];
export const PRIVILEGED_ROLES = ROLES.filter((r) => r !== "customer");

export const profiles = sqliteTable(
  "profiles",
  {
    id: text("id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    displayName: text("display_name"),
    status: text("status", { enum: ["active", "suspended", "closed"] })
      .notNull()
      .default("active"),
    /** 1 when the row is a synthetic local fixture. Never present in production. */
    isDemo: integer("is_demo").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    check("profiles_status_ck", sql`${t.status} in ('active','suspended','closed')`),
    check("profiles_is_demo_ck", sql`${t.isDemo} in (0,1)`),
  ],
);

export const states = sqliteTable(
  "states",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    type: text("type", { enum: ["state", "ut"] }).notNull(),
    publishStatus: text("publish_status", { enum: ["draft", "review", "published", "archived"] })
      .notNull()
      .default("draft"),
    isDemo: integer("is_demo").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    check("states_type_ck", sql`${t.type} in ('state','ut')`),
    check(
      "states_publish_ck",
      sql`${t.publishStatus} in ('draft','review','published','archived')`,
    ),
    check("states_slug_ck", sql`${t.slug} glob '[a-z0-9]*' and ${t.slug} not glob '*[^a-z0-9-]*'`),
    check("states_is_demo_ck", sql`${t.isDemo} in (0,1)`),
  ],
);

export const cities = sqliteTable(
  "cities",
  {
    id: text("id").primaryKey(),
    stateId: text("state_id")
      .notNull()
      .references(() => states.id),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    publishStatus: text("publish_status", { enum: ["draft", "review", "published", "archived"] })
      .notNull()
      .default("draft"),
    isDemo: integer("is_demo").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("cities_state_slug_uq").on(t.stateId, t.slug),
    check(
      "cities_publish_ck",
      sql`${t.publishStatus} in ('draft','review','published','archived')`,
    ),
    check("cities_slug_ck", sql`${t.slug} glob '[a-z0-9]*' and ${t.slug} not glob '*[^a-z0-9-]*'`),
    check("cities_is_demo_ck", sql`${t.isDemo} in (0,1)`),
  ],
);

export const serviceAreas = sqliteTable(
  "service_areas",
  {
    id: text("id").primaryKey(),
    cityId: text("city_id")
      .notNull()
      .references(() => cities.id),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    publishStatus: text("publish_status", { enum: ["draft", "review", "published", "archived"] })
      .notNull()
      .default("draft"),
    isDemo: integer("is_demo").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("service_areas_city_slug_uq").on(t.cityId, t.slug),
    check(
      "service_areas_publish_ck",
      sql`${t.publishStatus} in ('draft','review','published','archived')`,
    ),
    check(
      "service_areas_slug_ck",
      sql`${t.slug} glob '[a-z0-9]*' and ${t.slug} not glob '*[^a-z0-9-]*'`,
    ),
    check("service_areas_is_demo_ck", sql`${t.isDemo} in (0,1)`),
  ],
);

export const branches = sqliteTable(
  "branches",
  {
    id: text("id").primaryKey(),
    cityId: text("city_id")
      .notNull()
      .references(() => cities.id),
    name: text("name").notNull(),
    /** Unverified operational details remain NULL (unknown). */
    address: text("address"),
    hours: text("hours"),
    contact: text("contact"),
    active: integer("active").notNull().default(0),
    readinessVerifiedAt: integer("readiness_verified_at"),
    isDemo: integer("is_demo").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("branches_city_idx").on(t.cityId),
    check("branches_active_ck", sql`${t.active} in (0,1)`),
    check("branches_is_demo_ck", sql`${t.isDemo} in (0,1)`),
  ],
);

export const roleMemberships = sqliteTable(
  "role_memberships",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: ROLES }).notNull(),
    /** Normalized scope key: '' for global, otherwise branch id (avoids NULL-uniqueness pitfalls). */
    branchScope: text("branch_scope").notNull().default(""),
    branchId: text("branch_id").references(() => branches.id),
    active: integer("active").notNull().default(1),
    grantedBy: text("granted_by"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("role_memberships_scope_uq").on(t.userId, t.role, t.branchScope),
    index("role_memberships_user_active_idx").on(t.userId, t.active),
    check("role_memberships_active_ck", sql`${t.active} in (0,1)`),
    check(
      "role_memberships_role_ck",
      sql`${t.role} in ('customer','super_admin','admin','staff','technician','vendor_owner','vendor_agent')`,
    ),
    check(
      "role_memberships_scope_ck",
      sql`(${t.branchId} is null and ${t.branchScope} = '') or (${t.branchId} is not null and ${t.branchScope} = ${t.branchId})`,
    ),
  ],
);

/**
 * Sessions that completed TOTP verification. Privileged portals require the
 * current session to be listed here, so no passwordless/social/recovery login
 * path can reach a privileged portal without MFA (doc 29).
 */
export const sessionAssurance = sqliteTable(
  "session_assurance",
  {
    sessionId: text("session_id")
      .primaryKey()
      .references(() => session.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    method: text("method", { enum: ["totp"] }).notNull(),
    verifiedAt: integer("verified_at").notNull(),
  },
  (t) => [
    index("session_assurance_user_idx").on(t.userId),
    check("session_assurance_method_ck", sql`${t.method} in ('totp')`),
  ],
);

export const authAuditEvents = sqliteTable(
  "auth_audit_events",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id"),
    eventType: text("event_type").notNull(),
    outcome: text("outcome", { enum: ["success", "failure", "denied"] }).notNull(),
    occurredAt: integer("occurred_at").notNull(),
    requestId: text("request_id"),
  },
  (t) => [
    index("auth_audit_events_occurred_idx").on(t.occurredAt),
    check("auth_audit_events_outcome_ck", sql`${t.outcome} in ('success','failure','denied')`),
  ],
);

export const auditEvents = sqliteTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id"),
    requestId: text("request_id"),
    outcome: text("outcome", { enum: ["success", "failure", "denied"] }).notNull(),
    /** Sanitized JSON only. Never PII, secrets or raw request bodies. */
    metadata: text("metadata"),
    occurredAt: integer("occurred_at").notNull(),
  },
  (t) => [
    index("audit_events_resource_idx").on(t.resourceType, t.resourceId),
    index("audit_events_occurred_idx").on(t.occurredAt),
    check("audit_events_outcome_ck", sql`${t.outcome} in ('success','failure','denied')`),
  ],
);

// ---------------------------------------------------------------------------
// Atomic batch guard (doc 28): accepts only ok = 1, so a guarded UPDATE that
// changed zero rows makes the INSERT fail and rolls back the whole D1 batch.
// ---------------------------------------------------------------------------
export const mutationGuards = sqliteTable(
  "mutation_guards",
  {
    mutationId: text("mutation_id").primaryKey(),
    ok: integer("ok").notNull(),
  },
  (t) => [check("mutation_guards_ok_ck", sql`${t.ok} = 1`)],
);

export const idempotencyKeys = sqliteTable(
  "idempotency_keys",
  {
    key: text("key").primaryKey(),
    scope: text("scope").notNull(),
    resultRef: text("result_ref"),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("idempotency_keys_expires_idx").on(t.expiresAt)],
);

// ---------------------------------------------------------------------------
// Scheduled job registry with lease + fencing token (doc 26).
// ---------------------------------------------------------------------------
export const jobRegistry = sqliteTable(
  "job_registry",
  {
    jobKey: text("job_key").primaryKey(),
    enabled: integer("enabled").notNull().default(0),
    schedule: text("schedule").notNull(),
    leaseOwner: text("lease_owner"),
    leaseUntil: integer("lease_until"),
    fencingToken: integer("fencing_token").notNull().default(0),
    cursor: text("cursor"),
    attempt: integer("attempt").notNull().default(0),
    lastRunId: text("last_run_id"),
    lastSuccessAt: integer("last_success_at"),
    lastErrorCategory: text("last_error_category"),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [check("job_registry_enabled_ck", sql`${t.enabled} in (0,1)`)],
);

export const jobRuns = sqliteTable(
  "job_runs",
  {
    id: text("id").primaryKey(),
    jobKey: text("job_key")
      .notNull()
      .references(() => jobRegistry.jobKey),
    fencingToken: integer("fencing_token").notNull(),
    startedAt: integer("started_at").notNull(),
    finishedAt: integer("finished_at"),
    status: text("status", { enum: ["running", "succeeded", "failed", "lost"] }).notNull(),
    itemsProcessed: integer("items_processed").notNull().default(0),
    errorCategory: text("error_category"),
  },
  (t) => [
    index("job_runs_job_started_idx").on(t.jobKey, t.startedAt),
    check("job_runs_status_ck", sql`${t.status} in ('running','succeeded','failed','lost')`),
  ],
);

// ---------------------------------------------------------------------------
// Private file metadata (doc 23). Blobs live in R2; D1 holds metadata + owner.
// ---------------------------------------------------------------------------
export const fileObjects = sqliteTable(
  "file_objects",
  {
    id: text("id").primaryKey(),
    /** Random immutable key; never derived from filename or contact data. */
    storageKey: text("storage_key").notNull().unique(),
    bucket: text("bucket", { enum: ["private", "public"] }).notNull(),
    ownerUserId: text("owner_user_id").references(() => user.id),
    classification: text("classification", {
      enum: [
        "customer_upload",
        "invoice",
        "diagnostic",
        "vendor_evidence",
        "catalogue_media",
        "system",
      ],
    }).notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    sha256: text("sha256"),
    status: text("status", { enum: ["pending", "quarantined", "ready", "rejected", "deleted"] })
      .notNull()
      .default("pending"),
    downloadName: text("download_name"),
    isDemo: integer("is_demo").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("file_objects_owner_idx").on(t.ownerUserId),
    check("file_objects_bucket_ck", sql`${t.bucket} in ('private','public')`),
    check(
      "file_objects_status_ck",
      sql`${t.status} in ('pending','quarantined','ready','rejected','deleted')`,
    ),
    check("file_objects_size_ck", sql`${t.byteSize} >= 0`),
    check("file_objects_is_demo_ck", sql`${t.isDemo} in (0,1)`),
  ],
);

// ---------------------------------------------------------------------------
// Analytics foundation (doc 17). Optional first-party events + domain outbox.
// ---------------------------------------------------------------------------
export const analyticsEvents = sqliteTable(
  "analytics_events",
  {
    eventId: text("event_id").primaryKey(),
    eventName: text("event_name").notNull(),
    schemaVersion: integer("schema_version").notNull(),
    occurredAt: integer("occurred_at").notNull(),
    receivedAt: integer("received_at").notNull(),
    /** Random consented session key; null when not consented. No IP/fingerprint. */
    sessionKey: text("session_key"),
    routeGroup: text("route_group").notNull(),
    /** Allowlisted, validated JSON of safe dimensions only. */
    dimensions: text("dimensions"),
    resultBucket: text("result_bucket"),
    sourceGroup: text("source_group"),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [
    index("analytics_events_name_time_idx").on(t.eventName, t.occurredAt),
    index("analytics_events_received_idx").on(t.receivedAt),
    check("analytics_events_is_demo_ck", sql`${t.isDemo} in (0,1)`),
  ],
);

export const analyticsDomainOutbox = sqliteTable(
  "analytics_domain_outbox",
  {
    id: text("id").primaryKey(),
    eventKey: text("event_key").notNull().unique(),
    eventType: text("event_type").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    dimensions: text("dimensions"),
    occurredAt: integer("occurred_at").notNull(),
    status: text("status", { enum: ["pending", "processed", "dead"] })
      .notNull()
      .default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: integer("next_attempt_at"),
    leaseUntil: integer("lease_until"),
  },
  (t) => [
    index("analytics_domain_outbox_status_idx").on(t.status, t.nextAttemptAt),
    check("analytics_domain_outbox_status_ck", sql`${t.status} in ('pending','processed','dead')`),
  ],
);

export const analyticsSyncRuns = sqliteTable(
  "analytics_sync_runs",
  {
    id: text("id").primaryKey(),
    provider: text("provider", {
      enum: ["ga4", "gsc", "google_ads", "clarity", "internal"],
    }).notNull(),
    reportKey: text("report_key").notNull(),
    rangeStart: text("range_start").notNull(),
    rangeEnd: text("range_end").notNull(),
    startedAt: integer("started_at").notNull(),
    finishedAt: integer("finished_at"),
    status: text("status", {
      enum: ["running", "succeeded", "failed", "skipped_unconfigured"],
    }).notNull(),
    rowCount: integer("row_count"),
    errorCode: text("error_code"),
    nextRetryAt: integer("next_retry_at"),
  },
  (t) => [
    index("analytics_sync_runs_provider_idx").on(t.provider, t.reportKey, t.startedAt),
    check(
      "analytics_sync_runs_provider_ck",
      sql`${t.provider} in ('ga4','gsc','google_ads','clarity','internal')`,
    ),
    check(
      "analytics_sync_runs_status_ck",
      sql`${t.status} in ('running','succeeded','failed','skipped_unconfigured')`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// AUTH-FOUNDATION (docs 29, 50). Policy is desired state; effective state is
// computed server-side from desired AND implemented AND readiness AND release.
// ---------------------------------------------------------------------------
export const authPolicy = sqliteTable(
  "auth_policy",
  {
    id: text("id").primaryKey(),
    schemaVersion: integer("schema_version").notNull(),
    version: integer("version").notNull(),
    /** Strictly validated JSON of allowlisted desired flags. Never secrets. */
    flagsJson: text("flags_json").notNull(),
    updatedBy: text("updated_by"),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    check("auth_policy_singleton_ck", sql`${t.id} = 'singleton'`),
    check("auth_policy_version_ck", sql`${t.version} >= 1`),
  ],
);

export const authPolicyAudit = sqliteTable(
  "auth_policy_audit",
  {
    id: text("id").primaryKey(),
    version: integer("version").notNull().unique(),
    actorId: text("actor_id"),
    reason: text("reason").notNull(),
    beforeJson: text("before_json").notNull(),
    afterJson: text("after_json").notNull(),
    occurredAt: integer("occurred_at").notNull(),
    requestId: text("request_id"),
  },
  (t) => [index("auth_policy_audit_occurred_idx").on(t.occurredAt)],
);

export const authProviderReadiness = sqliteTable(
  "auth_provider_readiness",
  {
    provider: text("provider", { enum: ["email_sender", "google", "turnstile"] }).primaryKey(),
    implementationVersion: text("implementation_version").notNull(),
    /** Non-secret fingerprint of config refs; any change invalidates approval. */
    configFingerprint: text("config_fingerprint").notNull(),
    status: text("status", { enum: ["ready", "needs_review", "error"] }).notNull(),
    checkedAt: integer("checked_at").notNull(),
    approvedBy: text("approved_by"),
    approvedAt: integer("approved_at"),
    approvalExpiry: integer("approval_expiry"),
    failureCategory: text("failure_category"),
  },
  (t) => [
    check(
      "auth_provider_readiness_provider_ck",
      sql`${t.provider} in ('email_sender','google','turnstile')`,
    ),
    check(
      "auth_provider_readiness_status_ck",
      sql`${t.status} in ('ready','needs_review','error')`,
    ),
  ],
);

/** Atomic fixed-window abuse counters. Keys are HMACs; never raw IP/email. */
export const authRateBuckets = sqliteTable(
  "auth_rate_buckets",
  {
    scopeKeyHash: text("scope_key_hash").notNull(),
    windowStart: integer("window_start").notNull(),
    count: integer("count").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [
    uniqueIndex("auth_rate_buckets_pk").on(t.scopeKeyHash, t.windowStart),
    index("auth_rate_buckets_expires_idx").on(t.expiresAt),
    check("auth_rate_buckets_count_ck", sql`${t.count} >= 1`),
  ],
);

/** One-time, environment-bound first-owner setup grant (doc 29). */
export const ownerSetupGrants = sqliteTable(
  "owner_setup_grants",
  {
    id: text("id").primaryKey(),
    targetEmail: text("target_email").notNull(),
    environmentOrigin: text("environment_origin").notNull(),
    purpose: text("purpose", { enum: ["first_owner"] }).notNull(),
    status: text("status", { enum: ["pending", "consumed", "expired", "revoked"] }).notNull(),
    expiresAt: integer("expires_at").notNull(),
    createdAt: integer("created_at").notNull(),
    createdByRef: text("created_by_ref").notNull(),
    consumedAt: integer("consumed_at"),
    consumedUserId: text("consumed_user_id").references(() => user.id),
  },
  (t) => [
    index("owner_setup_grants_email_idx").on(t.targetEmail, t.status),
    check("owner_setup_grants_purpose_ck", sql`${t.purpose} in ('first_owner')`),
    check(
      "owner_setup_grants_status_ck",
      sql`${t.status} in ('pending','consumed','expired','revoked')`,
    ),
    check(
      "owner_setup_grants_consumed_ck",
      sql`(${t.status} = 'consumed') = (${t.consumedAt} is not null and ${t.consumedUserId} is not null)`,
    ),
  ],
);

/** Immutable environment initialization record: at most one, ever. */
export const environmentInitialization = sqliteTable(
  "environment_initialization",
  {
    id: text("id").primaryKey(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id),
    grantId: text("grant_id")
      .notNull()
      .unique()
      .references(() => ownerSetupGrants.id),
    completedAt: integer("completed_at").notNull(),
  },
  (t) => [check("environment_initialization_singleton_ck", sql`${t.id} = 'singleton'`)],
);

/** Invitation to a privileged role, bound to a verified email (doc 29). */
export const privilegedInvites = sqliteTable(
  "privileged_invites",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    role: text("role", { enum: ["admin", "staff", "technician"] }).notNull(),
    branchScope: text("branch_scope").notNull().default(""),
    branchId: text("branch_id").references(() => branches.id),
    status: text("status", { enum: ["pending", "consumed", "expired", "revoked"] }).notNull(),
    invitedBy: text("invited_by")
      .notNull()
      .references(() => user.id),
    expiresAt: integer("expires_at").notNull(),
    createdAt: integer("created_at").notNull(),
    consumedAt: integer("consumed_at"),
    consumedUserId: text("consumed_user_id").references(() => user.id),
  },
  (t) => [
    index("privileged_invites_email_idx").on(t.email, t.status),
    uniqueIndex("privileged_invites_one_pending_uq")
      .on(t.email, t.role, t.branchScope)
      .where(sql`${t.status} = 'pending'`),
    check("privileged_invites_role_ck", sql`${t.role} in ('admin','staff','technician')`),
    check(
      "privileged_invites_status_ck",
      sql`${t.status} in ('pending','consumed','expired','revoked')`,
    ),
    check(
      "privileged_invites_scope_ck",
      sql`(${t.branchId} is null and ${t.branchScope} = '') or (${t.branchId} is not null and ${t.branchScope} = ${t.branchId})`,
    ),
  ],
);

/** Scoped guest session (doc 50 §6). Not an authenticated user. */
export const guestSessions = sqliteTable(
  "guest_sessions",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    revokedAt: integer("revoked_at"),
  },
  (t) => [index("guest_sessions_expires_idx").on(t.expiresAt)],
);

export const GUEST_RESOURCE_TYPES = ["lead", "booking", "cart", "order"] as const;
export const GUEST_ACTIONS = ["view_confirmation", "update_cart", "create_payment"] as const;

export const guestResourceGrants = sqliteTable(
  "guest_resource_grants",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => guestSessions.id, { onDelete: "cascade" }),
    resourceType: text("resource_type", { enum: GUEST_RESOURCE_TYPES }).notNull(),
    resourceId: text("resource_id").notNull(),
    permittedAction: text("permitted_action", { enum: GUEST_ACTIONS }).notNull(),
    expiresAt: integer("expires_at").notNull(),
    revokedAt: integer("revoked_at"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("guest_resource_grants_scope_uq").on(
      t.sessionId,
      t.resourceType,
      t.resourceId,
      t.permittedAction,
    ),
    index("guest_resource_grants_expires_idx").on(t.expiresAt),
    check(
      "guest_resource_grants_type_ck",
      sql`${t.resourceType} in ('lead','booking','cart','order')`,
    ),
    check(
      "guest_resource_grants_action_ck",
      sql`${t.permittedAction} in ('view_confirmation','update_cart','create_payment')`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// MONETIZATION-BASELINE (docs 51–53). Desired intent only; effective policy is
// computed server-side. All channels default OFF; nothing here can serve ads.
// ---------------------------------------------------------------------------
export const monetizationSettings = sqliteTable(
  "monetization_settings",
  {
    id: text("id").primaryKey(),
    schemaVersion: integer("schema_version").notNull(),
    revision: integer("revision").notNull(),
    desiredFlagsJson: text("desired_flags_json").notNull(),
    updatedBy: text("updated_by"),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    check("monetization_settings_singleton_ck", sql`${t.id} = 'singleton'`),
    check("monetization_settings_revision_ck", sql`${t.revision} >= 1`),
  ],
);

export const monetizationProviderReadiness = sqliteTable(
  "monetization_provider_readiness",
  {
    channel: text("channel", {
      enum: ["adsense", "sponsors", "affiliates", "adsense_reporting"],
    }).primaryKey(),
    state: text("state", {
      enum: ["unconfigured", "pending", "ready", "blocked", "revoked"],
    }).notNull(),
    configRevision: integer("config_revision").notNull(),
    evidenceRef: text("evidence_ref"),
    checkedAt: integer("checked_at").notNull(),
    expiresAt: integer("expires_at"),
    approvedBy: text("approved_by"),
    approvedAt: integer("approved_at"),
  },
  (t) => [
    check(
      "monetization_readiness_channel_ck",
      sql`${t.channel} in ('adsense','sponsors','affiliates','adsense_reporting')`,
    ),
    check(
      "monetization_readiness_state_ck",
      sql`${t.state} in ('unconfigured','pending','ready','blocked','revoked')`,
    ),
  ],
);

export const monetizationPlacements = sqliteTable(
  "monetization_placements",
  {
    id: text("id").primaryKey(),
    key: text("key", { enum: ["article_intro_banner", "article_inline_1", "article_sidebar_1"] })
      .notNull()
      .unique(),
    pageKind: text("page_kind", {
      enum: ["blog_article", "battery_guide", "editorial_news", "vehicle_info_article"],
    }).notNull(),
    format: text("format", { enum: ["responsive_display", "in_article"] }).notNull(),
    enabled: integer("enabled").notNull().default(0),
    desktop: integer("desktop").notNull(),
    mobile: integer("mobile").notNull(),
    /** Public provider slot id; NULL until a real approved unit exists. Never fabricated. */
    providerSlotId: text("provider_slot_id"),
    revision: integer("revision").notNull().default(1),
  },
  (t) => [
    check(
      "monetization_placements_enabled_ck",
      sql`${t.enabled} in (0,1) and ${t.desktop} in (0,1) and ${t.mobile} in (0,1)`,
    ),
  ],
);

export const monetizationContentPolicy = sqliteTable(
  "monetization_content_policy",
  {
    id: text("id").primaryKey(),
    contentType: text("content_type", {
      enum: ["blog_article", "battery_guide", "editorial_news", "vehicle_info_article"],
    }).notNull(),
    contentId: text("content_id").notNull(),
    editorialClass: text("editorial_class").notNull(),
    approvedForAds: integer("approved_for_ads").notNull().default(0),
    approvedBy: text("approved_by").references(() => user.id),
    approvedAt: integer("approved_at"),
    reviewedRevision: integer("reviewed_revision").notNull(),
  },
  (t) => [
    uniqueIndex("monetization_content_policy_identity_uq").on(t.contentType, t.contentId),
    check("monetization_content_policy_approved_ck", sql`${t.approvedForAds} in (0,1)`),
  ],
);

export const monetizationPolicyHistory = sqliteTable(
  "monetization_policy_history",
  {
    id: text("id").primaryKey(),
    priorRevision: integer("prior_revision").notNull(),
    newRevision: integer("new_revision").notNull().unique(),
    action: text("action", { enum: ["save", "pause", "resume", "activate"] }).notNull(),
    changedJson: text("changed_json").notNull(),
    actorId: text("actor_id"),
    reason: text("reason").notNull(),
    requestId: text("request_id"),
    occurredAt: integer("occurred_at").notNull(),
  },
  (t) => [
    check(
      "monetization_history_action_ck",
      sql`${t.action} in ('save','pause','resume','activate')`,
    ),
    index("monetization_history_occurred_idx").on(t.occurredAt),
  ],
);

// ---------------------------------------------------------------------------
// PUBLIC-CATALOGUE (docs 02, 05, 06, 07). National catalogue is independent
// of service geography. NULL = unknown. Publication requires publish_status
// 'published'; demo rows (is_demo = 1) are never visible in production.
// ---------------------------------------------------------------------------
const PUBLISH = ["draft", "review", "published", "archived"] as const;
const publishCheck = (name: string, col: unknown) =>
  check(name, sql`${col} in ('draft','review','published','archived')`);
const slugCheck = (name: string, col: unknown) =>
  check(name, sql`${col} glob '[a-z0-9]*' and ${col} not glob '*[^a-z0-9-]*'`);
const boolCheck = (name: string, col: unknown) => check(name, sql`${col} in (0,1)`);

export const locationAliases = sqliteTable(
  "location_aliases",
  {
    id: text("id").primaryKey(),
    entityType: text("entity_type", { enum: ["state", "city"] }).notNull(),
    /** Parent scope: '' for states, state id for cities. */
    parentScope: text("parent_scope").notNull().default(""),
    aliasSlug: text("alias_slug").notNull(),
    entityId: text("entity_id").notNull(),
    active: integer("active").notNull().default(1),
  },
  (t) => [
    uniqueIndex("location_aliases_scope_uq").on(t.entityType, t.parentScope, t.aliasSlug),
    check("location_aliases_type_ck", sql`${t.entityType} in ('state','city')`),
    slugCheck("location_aliases_slug_ck", t.aliasSlug),
    boolCheck("location_aliases_active_ck", t.active),
  ],
);

export const vehicleCategories = sqliteTable(
  "vehicle_categories",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    /** Slug used in /battery-repair/[service] for this category, e.g. electric-scooter. */
    serviceSlug: text("service_slug").notNull().unique(),
    sortOrder: integer("sort_order").notNull().default(0),
    publishStatus: text("publish_status", { enum: PUBLISH }).notNull().default("draft"),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [
    slugCheck("vehicle_categories_slug_ck", t.slug),
    publishCheck("vehicle_categories_publish_ck", t.publishStatus),
    boolCheck("vehicle_categories_demo_ck", t.isDemo),
  ],
);

export const vehicleBrands = sqliteTable(
  "vehicle_brands",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    publishStatus: text("publish_status", { enum: PUBLISH }).notNull().default("draft"),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [
    slugCheck("vehicle_brands_slug_ck", t.slug),
    publishCheck("vehicle_brands_publish_ck", t.publishStatus),
    boolCheck("vehicle_brands_demo_ck", t.isDemo),
  ],
);

export const vehicleModels = sqliteTable(
  "vehicle_models",
  {
    id: text("id").primaryKey(),
    categoryId: text("category_id")
      .notNull()
      .references(() => vehicleCategories.id),
    brandId: text("brand_id")
      .notNull()
      .references(() => vehicleBrands.id),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    market: text("market").notNull().default("IN"),
    lifecycleStatus: text("lifecycle_status", { enum: ["current", "discontinued", "unknown"] })
      .notNull()
      .default("unknown"),
    summary: text("summary"),
    publishStatus: text("publish_status", { enum: PUBLISH }).notNull().default("draft"),
    isDemo: integer("is_demo").notNull().default(0),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("vehicle_models_scope_uq").on(t.categoryId, t.brandId, t.slug),
    index("vehicle_models_brand_idx").on(t.brandId, t.publishStatus),
    slugCheck("vehicle_models_slug_ck", t.slug),
    publishCheck("vehicle_models_publish_ck", t.publishStatus),
    check(
      "vehicle_models_lifecycle_ck",
      sql`${t.lifecycleStatus} in ('current','discontinued','unknown')`,
    ),
    boolCheck("vehicle_models_demo_ck", t.isDemo),
  ],
);

export const vehicleVariants = sqliteTable(
  "vehicle_variants",
  {
    id: text("id").primaryKey(),
    modelId: text("model_id")
      .notNull()
      .references(() => vehicleModels.id),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    yearFrom: integer("year_from"),
    yearTo: integer("year_to"),
    generation: text("generation"),
    oemVariantCode: text("oem_variant_code"),
    publishStatus: text("publish_status", { enum: PUBLISH }).notNull().default("draft"),
    isDemo: integer("is_demo").notNull().default(0),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("vehicle_variants_scope_uq").on(t.modelId, t.slug),
    slugCheck("vehicle_variants_slug_ck", t.slug),
    publishCheck("vehicle_variants_publish_ck", t.publishStatus),
    check(
      "vehicle_variants_years_ck",
      sql`(${t.yearFrom} is null or ${t.yearFrom} between 1990 and 2100) and (${t.yearTo} is null or ${t.yearTo} between 1990 and 2100) and (${t.yearFrom} is null or ${t.yearTo} is null or ${t.yearFrom} <= ${t.yearTo})`,
    ),
    boolCheck("vehicle_variants_demo_ck", t.isDemo),
  ],
);

export const dataSources = sqliteTable(
  "data_sources",
  {
    id: text("id").primaryKey(),
    sourceType: text("source_type", {
      enum: [
        "oem_manual",
        "oem_catalogue",
        "authorised_parts",
        "supplier_record",
        "technician_evidence",
        "synthetic_demo",
      ],
    }).notNull(),
    reference: text("reference").notNull(),
    retrievedAt: integer("retrieved_at").notNull(),
    licenseStatus: text("license_status", {
      enum: ["permitted", "attribution_only", "internal_only", "unknown"],
    }).notNull(),
    /** Public attribution text only; private notes are not stored here. */
    publicAttribution: text("public_attribution"),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [boolCheck("data_sources_demo_ck", t.isDemo)],
);

export const batterySpecs = sqliteTable(
  "battery_specs",
  {
    id: text("id").primaryKey(),
    variantId: text("variant_id")
      .notNull()
      .references(() => vehicleVariants.id),
    packRole: text("pack_role", { enum: ["traction", "auxiliary"] }).notNull(),
    revision: text("revision").notNull().default(""),
    oemPackNumber: text("oem_pack_number"),
    /** Scaled integers: millivolts, milliamp-hours, watt-hours. NULL = unknown. */
    voltageMv: integer("voltage_mv"),
    capacityMah: integer("capacity_mah"),
    energyWh: integer("energy_wh"),
    chemistry: text("chemistry"),
    connectorProtocol: text("connector_protocol"),
    sourceId: text("source_id").references(() => dataSources.id),
    verificationStatus: text("verification_status", {
      enum: ["unverified", "verified", "withdrawn"],
    })
      .notNull()
      .default("unverified"),
    ownerUserId: text("owner_user_id").references(() => user.id),
    verifiedBy: text("verified_by").references(() => user.id),
    verifiedAt: integer("verified_at"),
    reviewDueAt: integer("review_due_at"),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [
    uniqueIndex("battery_specs_scope_uq").on(t.variantId, t.packRole, t.revision),
    check("battery_specs_role_ck", sql`${t.packRole} in ('traction','auxiliary')`),
    check(
      "battery_specs_status_ck",
      sql`${t.verificationStatus} in ('unverified','verified','withdrawn')`,
    ),
    check(
      "battery_specs_values_ck",
      sql`coalesce(${t.voltageMv},1) > 0 and coalesce(${t.capacityMah},1) > 0 and coalesce(${t.energyWh},1) > 0`,
    ),
    check(
      "battery_specs_verified_ck",
      sql`${t.verificationStatus} <> 'verified' or (${t.sourceId} is not null and ${t.verifiedBy} is not null and ${t.verifiedAt} is not null and ${t.reviewDueAt} is not null and ${t.ownerUserId} is not null)`,
    ),
    boolCheck("battery_specs_demo_ck", t.isDemo),
  ],
);

export const services = sqliteTable(
  "services",
  {
    id: text("id").primaryKey(),
    /** Hub slug: /battery-repair/[slug]. */
    slug: text("slug").notNull().unique(),
    /** Explicit local slug: /[state]/[city]/[localSlug]; never string-concatenated. */
    localSlug: text("local_slug").notNull().unique(),
    name: text("name").notNull(),
    summary: text("summary").notNull(),
    vehicleCategoryId: text("vehicle_category_id").references(() => vehicleCategories.id),
    hazardClass: text("hazard_class", { enum: ["standard", "high_voltage"] }).notNull(),
    publishStatus: text("publish_status", { enum: PUBLISH }).notNull().default("draft"),
    isDemo: integer("is_demo").notNull().default(0),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    slugCheck("services_slug_ck", t.slug),
    slugCheck("services_local_slug_ck", t.localSlug),
    publishCheck("services_publish_ck", t.publishStatus),
    check("services_hazard_ck", sql`${t.hazardClass} in ('standard','high_voltage')`),
    boolCheck("services_demo_ck", t.isDemo),
  ],
);

export const serviceCoverage = sqliteTable(
  "service_coverage",
  {
    id: text("id").primaryKey(),
    serviceId: text("service_id")
      .notNull()
      .references(() => services.id),
    cityId: text("city_id")
      .notNull()
      .references(() => cities.id),
    areaId: text("area_id").references(() => serviceAreas.id),
    areaScope: text("area_scope").notNull().default(""),
    branchId: text("branch_id").references(() => branches.id),
    mode: text("mode", { enum: ["workshop", "pickup"] }).notNull(),
    active: integer("active").notNull().default(0),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [
    uniqueIndex("service_coverage_scope_uq").on(t.serviceId, t.cityId, t.areaScope, t.mode),
    index("service_coverage_city_idx").on(t.cityId, t.active),
    check("service_coverage_mode_ck", sql`${t.mode} in ('workshop','pickup')`),
    check(
      "service_coverage_area_ck",
      sql`(${t.areaId} is null and ${t.areaScope} = '') or (${t.areaId} is not null and ${t.areaScope} = ${t.areaId})`,
    ),
    boolCheck("service_coverage_active_ck", t.active),
    boolCheck("service_coverage_demo_ck", t.isDemo),
  ],
);

export const productCategories = sqliteTable(
  "product_categories",
  {
    id: text("id").primaryKey(),
    parentId: text("parent_id"),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    section: text("section", { enum: ["batteries", "spare-parts"] }).notNull(),
    publishStatus: text("publish_status", { enum: PUBLISH }).notNull().default("draft"),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [
    slugCheck("product_categories_slug_ck", t.slug),
    check("product_categories_section_ck", sql`${t.section} in ('batteries','spare-parts')`),
    publishCheck("product_categories_publish_ck", t.publishStatus),
    boolCheck("product_categories_demo_ck", t.isDemo),
  ],
);

export const products = sqliteTable(
  "products",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    sku: text("sku").notNull().unique(),
    primaryCategoryId: text("primary_category_id")
      .notNull()
      .references(() => productCategories.id),
    manufacturer: text("manufacturer"),
    oemPartNumber: text("oem_part_number"),
    condition: text("condition", { enum: ["new", "refurbished"] }).notNull(),
    riskClass: text("risk_class", { enum: ["low", "medium", "high_voltage"] }).notNull(),
    saleMode: text("sale_mode", { enum: ["checkout", "quote", "installation_only"] }).notNull(),
    pricePaise: integer("price_paise"),
    currency: text("currency").notNull().default("INR"),
    summary: text("summary"),
    voltageMv: integer("voltage_mv"),
    capacityMah: integer("capacity_mah"),
    energyWh: integer("energy_wh"),
    chemistry: text("chemistry"),
    connector: text("connector"),
    publishStatus: text("publish_status", { enum: PUBLISH }).notNull().default("draft"),
    isDemo: integer("is_demo").notNull().default(0),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("products_category_idx").on(t.primaryCategoryId, t.publishStatus),
    index("products_oem_idx").on(t.oemPartNumber),
    slugCheck("products_slug_ck", t.slug),
    check("products_condition_ck", sql`${t.condition} in ('new','refurbished')`),
    check("products_risk_ck", sql`${t.riskClass} in ('low','medium','high_voltage')`),
    check("products_sale_mode_ck", sql`${t.saleMode} in ('checkout','quote','installation_only')`),
    // High-voltage packs are never plain checkout (doc 14).
    check(
      "products_hv_sale_ck",
      sql`${t.riskClass} <> 'high_voltage' or ${t.saleMode} <> 'checkout'`,
    ),
    check(
      "products_price_ck",
      sql`${t.pricePaise} is null or (${t.pricePaise} > 0 and ${t.pricePaise} <= 9007199254740991)`,
    ),
    check("products_currency_ck", sql`${t.currency} = 'INR'`),
    publishCheck("products_publish_ck", t.publishStatus),
    boolCheck("products_demo_ck", t.isDemo),
  ],
);

export const productCompatibility = sqliteTable(
  "product_compatibility",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    variantId: text("variant_id")
      .notNull()
      .references(() => vehicleVariants.id),
    packRole: text("pack_role", { enum: ["traction", "auxiliary"] }).notNull(),
    fitmentStatus: text("fitment_status", { enum: ["unknown", "pending", "verified", "rejected"] })
      .notNull()
      .default("pending"),
    decision: text("decision", { enum: ["current", "withdrawn", "superseded"] })
      .notNull()
      .default("current"),
    sourceId: text("source_id").references(() => dataSources.id),
    /** PRIVATE reviewer notes; never projected publicly. */
    evidenceNotes: text("evidence_notes"),
    /** Customer-facing restrictions (public). */
    restrictions: text("restrictions"),
    verifiedBy: text("verified_by").references(() => user.id),
    verifiedAt: integer("verified_at"),
    reviewDueAt: integer("review_due_at"),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [
    uniqueIndex("product_compatibility_scope_uq").on(t.productId, t.variantId, t.packRole),
    index("product_compatibility_variant_idx").on(t.variantId, t.fitmentStatus),
    check(
      "product_compatibility_status_ck",
      sql`${t.fitmentStatus} in ('unknown','pending','verified','rejected')`,
    ),
    check(
      "product_compatibility_decision_ck",
      sql`${t.decision} in ('current','withdrawn','superseded')`,
    ),
    check(
      "product_compatibility_verified_ck",
      sql`${t.fitmentStatus} <> 'verified' or (${t.sourceId} is not null and ${t.verifiedBy} is not null and ${t.verifiedAt} is not null and ${t.reviewDueAt} is not null)`,
    ),
    boolCheck("product_compatibility_demo_ck", t.isDemo),
  ],
);

export const searchAliases = sqliteTable(
  "search_aliases",
  {
    id: text("id").primaryKey(),
    entityType: text("entity_type", { enum: ["model", "product", "service", "city"] }).notNull(),
    entityId: text("entity_id").notNull(),
    aliasNormalized: text("alias_normalized").notNull(),
  },
  (t) => [
    uniqueIndex("search_aliases_uq").on(t.entityType, t.entityId, t.aliasNormalized),
    index("search_aliases_alias_idx").on(t.aliasNormalized),
    check("search_aliases_type_ck", sql`${t.entityType} in ('model','product','service','city')`),
  ],
);

// ---------------------------------------------------------------------------
// Fine-grained permission grants (docs 06, 16, 52). Explicit per user; never
// implied by the admin role. Portal access still requires an admin role + MFA.
// ---------------------------------------------------------------------------
export const PERMISSIONS = [
  "catalogue.edit",
  "catalogue.publish",
  "fitment.review",
  "coverage.edit",
  "analytics.read",
  "leads.intake",
  // WORKSHOP (docs 08, 57, 58): granular, explicit grants on top of role/branch scope.
  "repairs.manage",
  "repairs.diagnose",
  "repairs.qa",
  "quotes.manage",
  "asset.read",
  "asset.intake",
  "asset.identity.review",
  "asset.hold.place",
  "asset.hold.release",
  "asset.transfer",
  "asset.disposition.approve",
  "cases.manage",
  "cases.remedy.approve",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const userPermissions = sqliteTable(
  "user_permissions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    permission: text("permission", { enum: PERMISSIONS }).notNull(),
    active: integer("active").notNull().default(1),
    grantedBy: text("granted_by"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("user_permissions_uq").on(t.userId, t.permission),
    check(
      "user_permissions_permission_ck",
      sql`${t.permission} in ('catalogue.edit','catalogue.publish','fitment.review','coverage.edit','analytics.read','leads.intake','repairs.manage','repairs.diagnose','repairs.qa','quotes.manage','asset.read','asset.intake','asset.identity.review','asset.hold.place','asset.hold.release','asset.transfer','asset.disposition.approve','cases.manage','cases.remedy.approve')`,
    ),
    check("user_permissions_active_ck", sql`${t.active} in (0,1)`),
  ],
);

/** Staged catalogue imports (doc 06): preview first, commit creates drafts only. */
export const catalogueImports = sqliteTable(
  "catalogue_imports",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: ["models"] }).notNull(),
    checksum: text("checksum").notNull().unique(),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => user.id),
    status: text("status", { enum: ["previewed", "committed"] }).notNull(),
    rowCount: integer("row_count").notNull(),
    errorCount: integer("error_count").notNull(),
    createdAt: integer("created_at").notNull(),
    committedAt: integer("committed_at"),
  },
  (t) => [
    check("catalogue_imports_kind_ck", sql`${t.kind} in ('models')`),
    check("catalogue_imports_status_ck", sql`${t.status} in ('previewed','committed')`),
  ],
);

// ---------------------------------------------------------------------------
// INQUIRY-CRM (docs 08, 10, 33–36). One canonical lead per enquiry. Contact
// details and free text live in separate restricted tables and are never
// part of list projections. Lead status is separate from any future
// booking, assignment or opportunity state.
// ---------------------------------------------------------------------------
export const LEAD_STATUSES = [
  "new",
  "needs_info",
  "qualified",
  "in_house",
  "referral_pending",
  "referred",
  "won",
  "lost",
  "closed",
  "duplicate",
  "spam",
] as const;
export const LEAD_KINDS = ["repair", "quote", "fleet", "unserved"] as const;
export const SYMPTOMS = [
  "not_charging",
  "reduced_range",
  "warning_light",
  "physical_damage",
  "water_exposure",
  "replacement_need",
  "parts_need",
  "fleet_maintenance",
  "other",
] as const;

export const leads = sqliteTable(
  "leads",
  {
    id: text("id").primaryKey(),
    /** Non-sensitive public reference. Never an access credential. */
    reference: text("reference").notNull().unique(),
    kind: text("kind", { enum: LEAD_KINDS }).notNull(),
    source: text("source", { enum: ["web_form", "staff_entry"] }).notNull(),
    serviceId: text("service_id").references(() => services.id),
    vehicleCategoryId: text("vehicle_category_id").references(() => vehicleCategories.id),
    variantId: text("variant_id").references(() => vehicleVariants.id),
    productId: text("product_id").references(() => products.id),
    symptom: text("symptom", { enum: SYMPTOMS }).notNull(),
    /** 1 when the safety screen reported heat/smoke/fire/swelling/flooding. */
    urgentSafety: integer("urgent_safety").notNull().default(0),
    stateId: text("state_id").references(() => states.id),
    cityId: text("city_id").references(() => cities.id),
    areaId: text("area_id").references(() => serviceAreas.id),
    pin: text("pin"),
    serviceMode: text("service_mode", { enum: ["workshop", "pickup", "unsure"] }).notNull(),
    preferredWindow: text("preferred_window", {
      enum: ["asap", "this_week", "flexible"],
    }).notNull(),
    /** 1 when an active published coverage matched at intake time. */
    eligibleAtIntake: integer("eligible_at_intake").notNull(),
    fleetSize: integer("fleet_size"),
    status: text("status", { enum: LEAD_STATUSES }).notNull().default("new"),
    priority: text("priority", { enum: ["urgent", "normal"] })
      .notNull()
      .default("normal"),
    score: integer("score").notNull().default(0),
    ownerUserId: text("owner_user_id").references(() => user.id),
    customerUserId: text("customer_user_id").references(() => user.id),
    duplicateOf: text("duplicate_of"),
    lostReason: text("lost_reason"),
    version: integer("version").notNull().default(1),
    /** Immutable server intake instant (doc 17 lead_received_at). */
    leadReceivedAt: integer("lead_received_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [
    index("leads_status_received_idx").on(t.status, t.leadReceivedAt),
    index("leads_owner_status_idx").on(t.ownerUserId, t.status),
    index("leads_customer_idx").on(t.customerUserId),
    index("leads_city_idx").on(t.cityId),
    check(
      "leads_status_ck",
      sql`${t.status} in ('new','needs_info','qualified','in_house','referral_pending','referred','won','lost','closed','duplicate','spam')`,
    ),
    check("leads_kind_ck", sql`${t.kind} in ('repair','quote','fleet','unserved')`),
    check("leads_source_ck", sql`${t.source} in ('web_form','staff_entry')`),
    check(
      "leads_symptom_ck",
      sql`${t.symptom} in ('not_charging','reduced_range','warning_light','physical_damage','water_exposure','replacement_need','parts_need','fleet_maintenance','other')`,
    ),
    check("leads_mode_ck", sql`${t.serviceMode} in ('workshop','pickup','unsure')`),
    check("leads_window_ck", sql`${t.preferredWindow} in ('asap','this_week','flexible')`),
    check("leads_priority_ck", sql`${t.priority} in ('urgent','normal')`),
    check(
      "leads_flags_ck",
      sql`${t.urgentSafety} in (0,1) and ${t.eligibleAtIntake} in (0,1) and ${t.isDemo} in (0,1)`,
    ),
    check(
      "leads_pin_ck",
      sql`${t.pin} is null or (length(${t.pin}) = 6 and ${t.pin} not glob '*[^0-9]*')`,
    ),
    check("leads_score_ck", sql`${t.score} between 0 and 100`),
    check("leads_lost_ck", sql`${t.status} <> 'lost' or ${t.lostReason} is not null`),
    check("leads_duplicate_ck", sql`${t.status} <> 'duplicate' or ${t.duplicateOf} is not null`),
    check("leads_urgent_pickup_ck", sql`${t.urgentSafety} = 0 or ${t.serviceMode} <> 'pickup'`),
    check("leads_fleet_ck", sql`${t.fleetSize} is null or ${t.fleetSize} between 1 and 100000`),
  ],
);

/** Restricted: contact details. Never in list projections; reveal is audited. */
export const leadContacts = sqliteTable(
  "lead_contacts",
  {
    leadId: text("lead_id")
      .primaryKey()
      .references(() => leads.id),
    name: text("name").notNull(),
    phoneE164: text("phone_e164").notNull(),
    /** Phone is unverified at intake; a staff call confirms the request, not identity. */
    phoneConfirmedAt: integer("phone_confirmed_at"),
    email: text("email"),
    companyName: text("company_name"),
  },
  (t) => [
    index("lead_contacts_phone_idx").on(t.phoneE164),
    check(
      "lead_contacts_phone_ck",
      sql`length(${t.phoneE164}) = 13 and substr(${t.phoneE164}, 1, 4) in ('+916', '+917', '+918', '+919') and substr(${t.phoneE164}, 4) not glob '*[^0-9]*'`,
    ),
  ],
);

/** Restricted: customer's free-text description. Never projected to lists or vendors. */
export const leadPrivateNotes = sqliteTable("lead_private_notes", {
  leadId: text("lead_id")
    .primaryKey()
    .references(() => leads.id),
  customerDescription: text("customer_description"),
  vehicleDescription: text("vehicle_description"),
});

/** Append-only consent/notice evidence. Referral interest alone never permits disclosure. */
export const leadConsents = sqliteTable(
  "lead_consents",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id),
    scope: text("scope", { enum: ["service_notice", "marketing", "referral_interest"] }).notNull(),
    noticeVersion: text("notice_version").notNull(),
    status: text("status", { enum: ["granted", "declined", "revoked"] }).notNull(),
    occurredAt: integer("occurred_at").notNull(),
    evidenceRef: text("evidence_ref").notNull(),
  },
  (t) => [
    index("lead_consents_lead_idx").on(t.leadId, t.scope),
    check(
      "lead_consents_scope_ck",
      sql`${t.scope} in ('service_notice','marketing','referral_interest')`,
    ),
    check("lead_consents_status_ck", sql`${t.status} in ('granted','declined','revoked')`),
  ],
);

/** Append-only lead timeline. Details are sanitized JSON (no contact data). */
export const leadEvents = sqliteTable(
  "lead_events",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id),
    actorId: text("actor_id"),
    type: text("type").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    reason: text("reason"),
    details: text("details"),
    occurredAt: integer("occurred_at").notNull(),
  },
  (t) => [index("lead_events_lead_idx").on(t.leadId, t.occurredAt)],
);

/** Human contact attempts (doc 17 lead_received_to_first_attempt_ms). */
export const leadContactAttempts = sqliteTable(
  "lead_contact_attempts",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    channel: text("channel", {
      enum: ["phone", "email", "whatsapp_manual", "in_person"],
    }).notNull(),
    outcome: text("outcome", {
      enum: ["connected", "no_answer", "voicemail", "wrong_number", "message_sent"],
    }).notNull(),
    /** Internal note (no recordings, no customer PII beyond need). */
    note: text("note"),
    occurredAt: integer("occurred_at").notNull(),
  },
  (t) => [
    index("lead_contact_attempts_lead_idx").on(t.leadId, t.occurredAt),
    check(
      "lead_contact_attempts_channel_ck",
      sql`${t.channel} in ('phone','email','whatsapp_manual','in_person')`,
    ),
    check(
      "lead_contact_attempts_outcome_ck",
      sql`${t.outcome} in ('connected','no_answer','voicemail','wrong_number','message_sent')`,
    ),
  ],
);

export const crmTasks = sqliteTable(
  "crm_tasks",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id),
    kind: text("kind", { enum: ["first_contact", "follow_up", "info_request"] }).notNull(),
    assignedUserId: text("assigned_user_id").references(() => user.id),
    dueAt: integer("due_at").notNull(),
    state: text("state", { enum: ["open", "done", "cancelled"] })
      .notNull()
      .default("open"),
    note: text("note"),
    createdAt: integer("created_at").notNull(),
    completedAt: integer("completed_at"),
    completedBy: text("completed_by"),
    dedupeKey: text("dedupe_key").notNull().unique(),
  },
  (t) => [
    index("crm_tasks_state_due_idx").on(t.state, t.dueAt),
    index("crm_tasks_lead_idx").on(t.leadId),
    check("crm_tasks_kind_ck", sql`${t.kind} in ('first_contact','follow_up','info_request')`),
    check("crm_tasks_state_ck", sql`${t.state} in ('open','done','cancelled')`),
  ],
);

/** Durable notification outbox (doc 32). Live channels stay disabled; in-app only. */
export const notificationOutbox = sqliteTable(
  "notification_outbox",
  {
    id: text("id").primaryKey(),
    eventType: text("event_type").notNull(),
    channel: text("channel", { enum: ["in_app", "email", "sms", "whatsapp"] }).notNull(),
    recipientRef: text("recipient_ref").notNull(),
    templateId: text("template_id").notNull(),
    /** Safe payload: references only, never contact data or free text. */
    payload: text("payload").notNull(),
    dedupeKey: text("dedupe_key").notNull().unique(),
    status: text("status", { enum: ["pending", "delivered", "suppressed", "failed", "dead"] })
      .notNull()
      .default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: integer("next_attempt_at").notNull(),
    leaseUntil: integer("lease_until"),
    createdAt: integer("created_at").notNull(),
    lastErrorCategory: text("last_error_category"),
  },
  (t) => [
    index("notification_outbox_status_idx").on(t.status, t.nextAttemptAt),
    check(
      "notification_outbox_channel_ck",
      sql`${t.channel} in ('in_app','email','sms','whatsapp')`,
    ),
    check(
      "notification_outbox_status_ck",
      sql`${t.status} in ('pending','delivered','suppressed','failed','dead')`,
    ),
  ],
);

export const inAppNotifications = sqliteTable(
  "in_app_notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    linkPath: text("link_path"),
    /** Fan-out source; one notification per (outbox row, recipient). */
    outboxId: text("outbox_id"),
    createdAt: integer("created_at").notNull(),
    readAt: integer("read_at"),
  },
  (t) => [
    index("in_app_notifications_user_idx").on(t.userId, t.readAt),
    uniqueIndex("in_app_notifications_outbox_user_uq").on(t.outboxId, t.userId),
  ],
);

// ---------------------------------------------------------------------------
// WORKSHOP (docs 05, 08, 57). Booking = customer-facing request lifecycle up to
// check-in; job = physical workshop work from check-in. Customer property never
// creates inventory rows. Unknown identifiers stay NULL.
// ---------------------------------------------------------------------------
export const BOOKING_STATUSES = [
  "triage",
  "needs_info",
  "scheduled",
  "checked_in",
  "cancelled",
  "declined",
  "no_show",
] as const;

export const repairBookings = sqliteTable(
  "repair_bookings",
  {
    id: text("id").primaryKey(),
    reference: text("reference").notNull().unique(),
    /** At most one booking per lead; rework bookings have no lead (doc 05). */
    leadId: text("lead_id")
      .unique()
      .references(() => leads.id),
    customerUserId: text("customer_user_id").references(() => user.id),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    serviceId: text("service_id").references(() => services.id),
    variantId: text("variant_id").references(() => vehicleVariants.id),
    status: text("status", { enum: BOOKING_STATUSES }).notNull().default("triage"),
    /** Staff-confirmed appointment (never invented capacity). */
    scheduledAt: integer("scheduled_at"),
    closeReason: text("close_reason"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [
    index("repair_bookings_branch_status_idx").on(t.branchId, t.status),
    index("repair_bookings_customer_idx").on(t.customerUserId),
    check(
      "repair_bookings_status_ck",
      sql`${t.status} in ('triage','needs_info','scheduled','checked_in','cancelled','declined','no_show')`,
    ),
    check(
      "repair_bookings_scheduled_ck",
      sql`${t.status} <> 'scheduled' or ${t.scheduledAt} is not null`,
    ),
    check(
      "repair_bookings_close_ck",
      sql`${t.status} not in ('cancelled','declined','no_show') or ${t.closeReason} is not null`,
    ),
    check("repair_bookings_demo_ck", sql`${t.isDemo} in (0,1)`),
  ],
);

export const JOB_STATUSES = [
  "checked_in",
  "diagnosing",
  "quote_pending",
  "awaiting_approval",
  "approved",
  "parts_pending",
  "repair_in_progress",
  "quality_check",
  "ready",
  "safety_hold",
  "completed",
  "cancelled",
  "declined",
  "rejected",
  "expired",
] as const;

export const repairJobs = sqliteTable(
  "repair_jobs",
  {
    id: text("id").primaryKey(),
    bookingId: text("booking_id")
      .notNull()
      .unique()
      .references(() => repairBookings.id),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    assignedTechnicianId: text("assigned_technician_id").references(() => user.id),
    safetyClass: text("safety_class", { enum: ["high_voltage", "low_voltage", "unknown"] })
      .notNull()
      .default("unknown"),
    status: text("status", { enum: JOB_STATUSES }).notNull().default("checked_in"),
    /** State to return to when a supervisor releases a safety hold. */
    holdReturnStatus: text("hold_return_status", { enum: JOB_STATUSES }),
    jobKind: text("job_kind", { enum: ["original", "rework"] })
      .notNull()
      .default("original"),
    parentJobId: text("parent_job_id"),
    closeReason: text("close_reason"),
    version: integer("version").notNull().default(1),
    checkedInAt: integer("checked_in_at").notNull(),
    completedAt: integer("completed_at"),
    updatedAt: integer("updated_at").notNull(),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [
    index("repair_jobs_branch_status_idx").on(t.branchId, t.status),
    index("repair_jobs_technician_idx").on(t.assignedTechnicianId, t.status),
    check(
      "repair_jobs_status_ck",
      sql`${t.status} in ('checked_in','diagnosing','quote_pending','awaiting_approval','approved','parts_pending','repair_in_progress','quality_check','ready','safety_hold','completed','cancelled','declined','rejected','expired')`,
    ),
    check(
      "repair_jobs_hold_ck",
      sql`(${t.status} = 'safety_hold') = (${t.holdReturnStatus} is not null)`,
    ),
    check("repair_jobs_kind_ck", sql`${t.jobKind} in ('original','rework')`),
    check(
      "repair_jobs_lineage_ck",
      sql`(${t.jobKind} = 'original' and ${t.parentJobId} is null) or (${t.jobKind} = 'rework' and ${t.parentJobId} is not null and ${t.parentJobId} <> ${t.id})`,
    ),
    check(
      "repair_jobs_safety_ck",
      sql`${t.safetyClass} in ('high_voltage','low_voltage','unknown')`,
    ),
    check(
      "repair_jobs_close_ck",
      sql`${t.status} not in ('cancelled','declined','rejected','expired') or ${t.closeReason} is not null`,
    ),
    check("repair_jobs_demo_ck", sql`${t.isDemo} in (0,1)`),
  ],
);

/** Append-only booking/job timeline; public_message is the only customer-visible text. */
export const repairEvents = sqliteTable(
  "repair_events",
  {
    id: text("id").primaryKey(),
    bookingId: text("booking_id")
      .notNull()
      .references(() => repairBookings.id),
    jobId: text("job_id").references(() => repairJobs.id),
    eventType: text("event_type").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    actorId: text("actor_id").references(() => user.id),
    publicMessage: text("public_message"),
    internalNote: text("internal_note"),
    occurredAt: integer("occurred_at").notNull(),
  },
  (t) => [index("repair_events_booking_idx").on(t.bookingId, t.occurredAt)],
);

export const ASSET_CUSTODY_STATES = ["in_custody", "in_transfer", "released", "unknown"] as const;

export const batteryAssets = sqliteTable(
  "battery_assets",
  {
    id: text("id").primaryKey(),
    /** Opaque internal tag; never presented as a manufacturer serial. */
    internalTag: text("internal_tag").notNull().unique(),
    kind: text("kind", { enum: ["pack", "module", "serialized_component"] }).notNull(),
    productId: text("product_id").references(() => products.id),
    variantId: text("variant_id").references(() => vehicleVariants.id),
    manufacturer: text("manufacturer"),
    /** NULL when unreadable/unavailable. Restricted: internal scoped lookup only. */
    serial: text("serial"),
    serialNormalized: text("serial_normalized"),
    identificationStatus: text("identification_status", {
      enum: ["unknown", "recorded", "reviewed", "disputed"],
    }).notNull(),
    ownerKind: text("owner_kind", { enum: ["customer", "business", "unknown"] }).notNull(),
    ownerUserId: text("owner_user_id").references(() => user.id),
    /** Guest owner: canonical lead/contact (no placeholder user). */
    ownerLeadId: text("owner_lead_id").references(() => leads.id),
    custodyState: text("custody_state", { enum: ASSET_CUSTODY_STATES }).notNull(),
    currentBranchId: text("current_branch_id").references(() => branches.id),
    storageLocation: text("storage_location"),
    activeTransferId: text("active_transfer_id"),
    activeDispositionId: text("active_disposition_id"),
    /** Highest custody event sequence; next event = sequence + 1. */
    custodySequence: integer("custody_sequence").notNull().default(0),
    version: integer("version").notNull().default(1),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    isDemo: integer("is_demo").notNull().default(0),
  },
  (t) => [
    index("battery_assets_branch_custody_idx").on(t.currentBranchId, t.custodyState),
    index("battery_assets_serial_idx").on(t.serialNormalized),
    index("battery_assets_owner_user_idx").on(t.ownerUserId),
    index("battery_assets_owner_lead_idx").on(t.ownerLeadId),
    check("battery_assets_kind_ck", sql`${t.kind} in ('pack','module','serialized_component')`),
    check(
      "battery_assets_ident_ck",
      sql`${t.identificationStatus} in ('unknown','recorded','reviewed','disputed')`,
    ),
    check(
      "battery_assets_serial_ck",
      sql`(${t.serial} is null) = (${t.serialNormalized} is null) and (${t.serial} is not null or ${t.identificationStatus} in ('unknown','disputed'))`,
    ),
    check(
      "battery_assets_owner_ck",
      sql`(${t.ownerKind} = 'customer' and ((${t.ownerUserId} is null) <> (${t.ownerLeadId} is null))) or (${t.ownerKind} <> 'customer' and ${t.ownerUserId} is null and ${t.ownerLeadId} is null)`,
    ),
    check(
      "battery_assets_custody_ck",
      sql`${t.custodyState} in ('in_custody','in_transfer','released','unknown')`,
    ),
    check(
      "battery_assets_movement_ck",
      sql`${t.activeTransferId} is null or ${t.activeDispositionId} is null`,
    ),
    check("battery_assets_demo_ck", sql`${t.isDemo} in (0,1)`),
  ],
);

export const assetIntakes = sqliteTable(
  "asset_intakes",
  {
    id: text("id").primaryKey(),
    assetId: text("asset_id")
      .notNull()
      .references(() => batteryAssets.id),
    jobId: text("job_id")
      .notNull()
      .references(() => repairJobs.id),
    receivingBranchId: text("receiving_branch_id")
      .notNull()
      .references(() => branches.id),
    receivedBy: text("received_by")
      .notNull()
      .references(() => user.id),
    receivedAt: integer("received_at").notNull(),
    conditionCode: text("condition_code", {
      enum: [
        "intact",
        "cosmetic_damage",
        "physical_damage",
        "swollen",
        "leaking",
        "burnt",
        "water_exposed",
      ],
    }).notNull(),
    conditionSummary: text("condition_summary"),
    /** JSON array of allowlisted accessory codes. */
    accessories: text("accessories").notNull(),
    handedOverBy: text("handed_over_by", {
      enum: ["customer", "customer_representative", "staff_pickup"],
    }).notNull(),
    ownershipEvidenceRef: text("ownership_evidence_ref"),
    acknowledgementRef: text("acknowledgement_ref"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    index("asset_intakes_asset_idx").on(t.assetId),
    uniqueIndex("asset_intakes_job_asset_uq").on(t.jobId, t.assetId),
    check(
      "asset_intakes_condition_ck",
      sql`${t.conditionCode} in ('intact','cosmetic_damage','physical_damage','swollen','leaking','burnt','water_exposed')`,
    ),
    check(
      "asset_intakes_handover_ck",
      sql`${t.handedOverBy} in ('customer','customer_representative','staff_pickup')`,
    ),
  ],
);

export const assetHolds = sqliteTable(
  "asset_holds",
  {
    id: text("id").primaryKey(),
    assetId: text("asset_id")
      .notNull()
      .references(() => batteryAssets.id),
    type: text("type", { enum: ["safety", "identity", "ownership", "quality"] }).notNull(),
    reasonCode: text("reason_code").notNull(),
    state: text("state", { enum: ["active", "released"] })
      .notNull()
      .default("active"),
    placedBy: text("placed_by").references(() => user.id),
    placedAt: integer("placed_at").notNull(),
    evidenceRef: text("evidence_ref"),
    releasedBy: text("released_by").references(() => user.id),
    releasedAt: integer("released_at"),
    releaseReason: text("release_reason"),
    releaseEvidenceRef: text("release_evidence_ref"),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    index("asset_holds_asset_state_idx").on(t.assetId, t.state),
    check("asset_holds_type_ck", sql`${t.type} in ('safety','identity','ownership','quality')`),
    check("asset_holds_state_ck", sql`${t.state} in ('active','released')`),
    check(
      "asset_holds_release_ck",
      sql`(${t.state} = 'active' and ${t.releasedAt} is null) or (${t.state} = 'released' and ${t.releasedAt} is not null and ${t.releasedBy} is not null and ${t.releaseReason} is not null)`,
    ),
  ],
);

export const assetCustodyEvents = sqliteTable(
  "asset_custody_events",
  {
    id: text("id").primaryKey(),
    assetId: text("asset_id")
      .notNull()
      .references(() => batteryAssets.id),
    sequence: integer("sequence").notNull(),
    eventType: text("event_type", {
      enum: [
        "received",
        "located",
        "hold_placed",
        "hold_released",
        "identity_corrected",
        "released_to_owner",
        "transfer_released",
        "transfer_received",
      ],
    }).notNull(),
    fromCustodian: text("from_custodian"),
    toCustodian: text("to_custodian"),
    actorId: text("actor_id").references(() => user.id),
    occurredAt: integer("occurred_at").notNull(),
    recordedAt: integer("recorded_at").notNull(),
    intakeId: text("intake_id").references(() => assetIntakes.id),
    holdId: text("hold_id").references(() => assetHolds.id),
    evidenceRef: text("evidence_ref"),
    reason: text("reason"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
  },
  (t) => [
    uniqueIndex("asset_custody_events_seq_uq").on(t.assetId, t.sequence),
    check("asset_custody_events_seq_ck", sql`${t.sequence} >= 1`),
  ],
);

export const assetJobLinks = sqliteTable(
  "asset_job_links",
  {
    id: text("id").primaryKey(),
    jobId: text("job_id")
      .notNull()
      .references(() => repairJobs.id),
    assetId: text("asset_id")
      .notNull()
      .references(() => batteryAssets.id),
    role: text("role", {
      enum: ["received", "repaired", "removed", "installed", "returned"],
    }).notNull(),
    linkedAt: integer("linked_at").notNull(),
    actorId: text("actor_id").references(() => user.id),
    eventKey: text("event_key").notNull().unique(),
  },
  (t) => [
    index("asset_job_links_job_idx").on(t.jobId),
    index("asset_job_links_asset_idx").on(t.assetId),
    check(
      "asset_job_links_role_ck",
      sql`${t.role} in ('received','repaired','removed','installed','returned')`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// WORKSHOP slice 2 (docs 05, 08, 50 §6.1): diagnosis, versioned quotes and
// customer decisions. Money in INTEGER paise. Tax treatment is not invented:
// quotes carry the total and the approved terms snapshot only.
// ---------------------------------------------------------------------------
export const diagnosticReports = sqliteTable(
  "diagnostic_reports",
  {
    id: text("id").primaryKey(),
    jobId: text("job_id")
      .notNull()
      .references(() => repairJobs.id),
    version: integer("version").notNull(),
    /** Private technical content: never projected to customers. */
    findings: text("findings").notNull(),
    measurements: text("measurements"),
    suspectedCause: text("suspected_cause"),
    recommendation: text("recommendation", {
      enum: [
        "repair",
        "replace_component",
        "replace_pack",
        "not_economical",
        "not_repairable",
        "no_fault_found",
      ],
    }).notNull(),
    safetyDecision: text("safety_decision", {
      enum: ["safe_to_proceed", "restricted_handling", "unsafe_do_not_proceed"],
    }).notNull(),
    /** Reviewed customer-safe wording; the only text shown to the customer. */
    customerSummary: text("customer_summary").notNull(),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    createdAt: integer("created_at").notNull(),
    publishedAt: integer("published_at"),
    publishedBy: text("published_by").references(() => user.id),
  },
  (t) => [
    uniqueIndex("diagnostic_reports_job_version_uq").on(t.jobId, t.version),
    check(
      "diagnostic_reports_recommendation_ck",
      sql`${t.recommendation} in ('repair','replace_component','replace_pack','not_economical','not_repairable','no_fault_found')`,
    ),
    check(
      "diagnostic_reports_safety_ck",
      sql`${t.safetyDecision} in ('safe_to_proceed','restricted_handling','unsafe_do_not_proceed')`,
    ),
    check(
      "diagnostic_reports_publish_ck",
      sql`(${t.publishedAt} is null) = (${t.publishedBy} is null)`,
    ),
    check("diagnostic_reports_version_ck", sql`${t.version} >= 1`),
  ],
);

export const QUOTE_STATUSES = [
  "draft",
  "sent",
  "approved",
  "rejected",
  "expired",
  "superseded",
] as const;

export const repairQuotes = sqliteTable(
  "repair_quotes",
  {
    id: text("id").primaryKey(),
    bookingId: text("booking_id")
      .notNull()
      .references(() => repairBookings.id),
    jobId: text("job_id")
      .notNull()
      .references(() => repairJobs.id),
    /** Customer-facing quote version (1, 2, …) per booking. */
    quoteVersion: integer("quote_version").notNull(),
    status: text("status", { enum: QUOTE_STATUSES }).notNull().default("draft"),
    totalPaise: integer("total_paise").notNull(),
    termsVersion: text("terms_version").notNull(),
    termsSnapshot: text("terms_snapshot").notNull(),
    customerNote: text("customer_note"),
    expiresAt: integer("expires_at"),
    /** SHA-256 over the exact sent content (items, total, terms, expiry, version). */
    snapshotHash: text("snapshot_hash"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: integer("created_at").notNull(),
    sentAt: integer("sent_at"),
    sentBy: text("sent_by").references(() => user.id),
    /** Optimistic concurrency for the row itself. */
    version: integer("version").notNull().default(1),
  },
  (t) => [
    uniqueIndex("repair_quotes_booking_version_uq").on(t.bookingId, t.quoteVersion),
    index("repair_quotes_job_status_idx").on(t.jobId, t.status),
    check(
      "repair_quotes_status_ck",
      sql`${t.status} in ('draft','sent','approved','rejected','expired','superseded')`,
    ),
    check("repair_quotes_total_ck", sql`${t.totalPaise} between 0 and 1000000000000`),
    check(
      "repair_quotes_sent_ck",
      sql`${t.status} = 'draft' or (${t.sentAt} is not null and ${t.expiresAt} is not null and ${t.snapshotHash} is not null)`,
    ),
  ],
);

export const quoteItems = sqliteTable(
  "quote_items",
  {
    id: text("id").primaryKey(),
    quoteId: text("quote_id")
      .notNull()
      .references(() => repairQuotes.id),
    lineNo: integer("line_no").notNull(),
    kind: text("kind", { enum: ["labour", "part", "diagnostic", "other"] }).notNull(),
    productId: text("product_id").references(() => products.id),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull(),
    unitPaise: integer("unit_paise").notNull(),
    amountPaise: integer("amount_paise").notNull(),
  },
  (t) => [
    uniqueIndex("quote_items_line_uq").on(t.quoteId, t.lineNo),
    check("quote_items_kind_ck", sql`${t.kind} in ('labour','part','diagnostic','other')`),
    check("quote_items_qty_ck", sql`${t.quantity} between 1 and 1000`),
    check("quote_items_unit_ck", sql`${t.unitPaise} between 0 and 100000000000`),
    check("quote_items_amount_ck", sql`${t.amountPaise} = ${t.quantity} * ${t.unitPaise}`),
  ],
);

export const assistedCustomerAuthorizations = sqliteTable(
  "assisted_customer_authorizations",
  {
    id: text("id").primaryKey(),
    resourceType: text("resource_type", { enum: ["repair_quote", "asset_handover"] }).notNull(),
    resourceId: text("resource_id").notNull(),
    action: text("action", { enum: ["quote_approve", "quote_reject", "asset_handover"] }).notNull(),
    ownerUserId: text("owner_user_id").references(() => user.id),
    ownerLeadId: text("owner_lead_id").references(() => leads.id),
    expectedResourceVersion: integer("expected_resource_version").notNull(),
    snapshotHash: text("snapshot_hash").notNull(),
    acknowledgementMethod: text("acknowledgement_method", {
      enum: ["in_person_signature", "in_person_written_acknowledgment"],
    }).notNull(),
    acknowledgedAt: integer("acknowledged_at").notNull(),
    ownershipCheck: text("ownership_check", { enum: ["matched_booking_and_asset"] }).notNull(),
    evidenceRef: text("evidence_ref").notNull(),
    recordedBy: text("recorded_by")
      .notNull()
      .references(() => user.id),
    reviewedBy: text("reviewed_by").references(() => user.id),
    status: text("status", { enum: ["pending", "consumed", "rejected", "revoked", "expired"] })
      .notNull()
      .default("pending"),
    expiresAt: integer("expires_at").notNull(),
    consumedAt: integer("consumed_at"),
    createdAt: integer("created_at").notNull(),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    index("assisted_auth_resource_idx").on(t.resourceType, t.resourceId, t.status),
    check("assisted_auth_resource_ck", sql`${t.resourceType} in ('repair_quote','asset_handover')`),
    check(
      "assisted_auth_action_ck",
      sql`${t.action} in ('quote_approve','quote_reject','asset_handover')`,
    ),
    check("assisted_auth_owner_ck", sql`(${t.ownerUserId} is null) <> (${t.ownerLeadId} is null)`),
    check(
      "assisted_auth_status_ck",
      sql`${t.status} in ('pending','consumed','rejected','revoked','expired')`,
    ),
    check(
      "assisted_auth_consumed_ck",
      sql`(${t.status} = 'consumed') = (${t.consumedAt} is not null and ${t.reviewedBy} is not null)`,
    ),
    check(
      "assisted_auth_reviewer_ck",
      sql`${t.reviewedBy} is null or ${t.reviewedBy} <> ${t.recordedBy}`,
    ),
  ],
);

export const quoteDecisions = sqliteTable(
  "quote_decisions",
  {
    id: text("id").primaryKey(),
    /** One decision per quote version. */
    quoteId: text("quote_id")
      .notNull()
      .unique()
      .references(() => repairQuotes.id),
    decision: text("decision", { enum: ["approved", "rejected"] }).notNull(),
    decidedAt: integer("decided_at").notNull(),
    approvedSnapshotHash: text("approved_snapshot_hash").notNull(),
    approvalMode: text("approval_mode", { enum: ["self_service", "assisted"] }).notNull(),
    /** The customer decision-maker (account) — never a staff member. */
    customerUserId: text("customer_user_id").references(() => user.id),
    ownerLeadId: text("owner_lead_id").references(() => leads.id),
    assistedAuthorizationId: text("assisted_authorization_id")
      .unique()
      .references(() => assistedCustomerAuthorizations.id),
    staffRecorderId: text("staff_recorder_id").references(() => user.id),
    staffReviewerId: text("staff_reviewer_id").references(() => user.id),
  },
  (t) => [
    check("quote_decisions_decision_ck", sql`${t.decision} in ('approved','rejected')`),
    check(
      "quote_decisions_mode_ck",
      sql`(${t.approvalMode} = 'self_service' and ${t.customerUserId} is not null and ${t.assistedAuthorizationId} is null and ${t.staffRecorderId} is null)
          or (${t.approvalMode} = 'assisted' and ${t.assistedAuthorizationId} is not null and ${t.staffRecorderId} is not null and ${t.staffReviewerId} is not null and ${t.staffReviewerId} <> ${t.staffRecorderId})`,
    ),
    check(
      "quote_decisions_owner_ck",
      sql`${t.customerUserId} is not null or ${t.ownerLeadId} is not null`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// WORKSHOP slice 3 (docs 05, 08, 57 §3): work, parts requests, QA and handover.
// Parts are requests only until PARTS-RECEIVING provides stock movements.
// ---------------------------------------------------------------------------
export const jobWorkLogs = sqliteTable(
  "job_work_logs",
  {
    id: text("id").primaryKey(),
    jobId: text("job_id")
      .notNull()
      .references(() => repairJobs.id),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    summary: text("summary").notNull(),
    occurredAt: integer("occurred_at").notNull(),
  },
  (t) => [index("job_work_logs_job_idx").on(t.jobId, t.occurredAt)],
);

export const jobParts = sqliteTable(
  "job_parts",
  {
    id: text("id").primaryKey(),
    jobId: text("job_id")
      .notNull()
      .references(() => repairJobs.id),
    productId: text("product_id").references(() => products.id),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull(),
    status: text("status", { enum: ["requested", "issued", "returned", "cancelled"] })
      .notNull()
      .default("requested"),
    /** Required for issued/returned; stock movements arrive with PARTS-RECEIVING (doc 59). */
    stockMovementId: text("stock_movement_id"),
    requestedBy: text("requested_by")
      .notNull()
      .references(() => user.id),
    requestedAt: integer("requested_at").notNull(),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    index("job_parts_job_idx").on(t.jobId, t.status),
    check("job_parts_status_ck", sql`${t.status} in ('requested','issued','returned','cancelled')`),
    check("job_parts_qty_ck", sql`${t.quantity} between 1 and 1000`),
    check(
      "job_parts_movement_ck",
      sql`${t.status} not in ('issued','returned') or ${t.stockMovementId} is not null`,
    ),
  ],
);

export const qaChecks = sqliteTable(
  "qa_checks",
  {
    id: text("id").primaryKey(),
    jobId: text("job_id")
      .notNull()
      .references(() => repairJobs.id),
    attempt: integer("attempt").notNull(),
    result: text("result", { enum: ["pass", "fail"] }).notNull(),
    /** JSON array of allowlisted checklist codes confirmed by the reviewer. */
    checklist: text("checklist").notNull(),
    notes: text("notes"),
    reviewerId: text("reviewer_id")
      .notNull()
      .references(() => user.id),
    occurredAt: integer("occurred_at").notNull(),
  },
  (t) => [
    uniqueIndex("qa_checks_job_attempt_uq").on(t.jobId, t.attempt),
    check("qa_checks_result_ck", sql`${t.result} in ('pass','fail')`),
    check("qa_checks_fail_notes_ck", sql`${t.result} = 'pass' or ${t.notes} is not null`),
  ],
);

export const assetHandovers = sqliteTable(
  "asset_handovers",
  {
    id: text("id").primaryKey(),
    jobId: text("job_id")
      .notNull()
      .references(() => repairJobs.id),
    outcome: text("outcome", { enum: ["repaired", "returned_unrepaired"] }).notNull(),
    status: text("status", { enum: ["prepared", "completed", "cancelled"] })
      .notNull()
      .default("prepared"),
    /** JSON snapshot: asset tags and accessories being returned. */
    itemsSnapshot: text("items_snapshot").notNull(),
    snapshotHash: text("snapshot_hash").notNull(),
    paymentPolicyConfirmed: integer("payment_policy_confirmed").notNull(),
    preparedBy: text("prepared_by")
      .notNull()
      .references(() => user.id),
    preparedAt: integer("prepared_at").notNull(),
    recipientMode: text("recipient_mode", { enum: ["account_customer", "assisted"] }),
    customerUserId: text("customer_user_id").references(() => user.id),
    assistedAuthorizationId: text("assisted_authorization_id")
      .unique()
      .references(() => assistedCustomerAuthorizations.id),
    completedBy: text("completed_by").references(() => user.id),
    completedAt: integer("completed_at"),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    index("asset_handovers_job_idx").on(t.jobId, t.status),
    // At most one open (prepared) and one completed handover per job.
    uniqueIndex("asset_handovers_open_uq")
      .on(t.jobId)
      .where(sql`status = 'prepared'`),
    uniqueIndex("asset_handovers_completed_uq")
      .on(t.jobId)
      .where(sql`status = 'completed'`),
    check("asset_handovers_outcome_ck", sql`${t.outcome} in ('repaired','returned_unrepaired')`),
    check("asset_handovers_status_ck", sql`${t.status} in ('prepared','completed','cancelled')`),
    check(
      "asset_handovers_completed_ck",
      sql`${t.status} <> 'completed' or (${t.completedAt} is not null and ${t.recipientMode} is not null and ((${t.recipientMode} = 'account_customer' and ${t.customerUserId} is not null) or (${t.recipientMode} = 'assisted' and ${t.assistedAuthorizationId} is not null and ${t.completedBy} is not null)))`,
    ),
    check(
      "asset_handovers_payment_ck",
      sql`${t.paymentPolicyConfirmed} in (0,1) and (${t.outcome} <> 'repaired' or ${t.paymentPolicyConfirmed} = 1)`,
    ),
  ],
);
