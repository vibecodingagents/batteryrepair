import type { ServerConfig } from "../../lib/env";
import { GuardedBatch, GuardFailedError } from "../../lib/db/guarded-batch";
import {
  computeEffective,
  IMPLEMENTED,
  LOCKED_KEYS,
  POLICY_KEYS,
  policyFlagsSchema,
  providerReadiness,
  type EffectivePolicy,
  type PolicyFlags,
  type PolicyKey,
  type ProviderApproval,
  type ProviderKey,
  type Readiness,
} from "./policy";

export class PolicyUnavailableError extends Error {
  constructor() {
    super("Authentication policy is missing or invalid");
    this.name = "PolicyUnavailableError";
  }
}

export interface StoredPolicy {
  version: number;
  desired: PolicyFlags;
  updatedAt: number;
}

export async function loadStoredPolicy(db: D1Database): Promise<StoredPolicy> {
  const row = await db
    .prepare(
      "SELECT version, flags_json, schema_version, updated_at FROM auth_policy WHERE id = 'singleton'",
    )
    .first<{ version: number; flags_json: string; schema_version: number; updated_at: number }>();
  if (!row) throw new PolicyUnavailableError();
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.flags_json);
  } catch {
    throw new PolicyUnavailableError();
  }
  const result = policyFlagsSchema.safeParse(parsed);
  if (!result.success) throw new PolicyUnavailableError(); // fail closed, never fall back to defaults
  return { version: row.version, desired: result.data, updatedAt: row.updated_at };
}

export async function loadReadiness(
  db: D1Database,
  config: ServerConfig,
): Promise<Record<ProviderKey, Readiness>> {
  const { results } = await db
    .prepare(
      "SELECT provider, status, config_fingerprint, approval_expiry, approved_at FROM auth_provider_readiness",
    )
    .all<{
      provider: ProviderKey;
      status: ProviderApproval["status"];
      config_fingerprint: string;
      approval_expiry: number | null;
      approved_at: number | null;
    }>();
  const byProvider = new Map(
    results.map((r) => [
      r.provider,
      {
        status: r.status,
        configFingerprint: r.config_fingerprint,
        approvalExpiry: r.approval_expiry,
        approvedAt: r.approved_at,
      },
    ]),
  );
  const out = {} as Record<ProviderKey, Readiness>;
  for (const p of ["email_sender", "google", "turnstile"] as const) {
    out[p] = await providerReadiness(p, config, byProvider.get(p));
  }
  return out;
}

/** Throws PolicyUnavailableError when policy is missing/invalid (fail closed). */
export async function loadEffectivePolicy(
  db: D1Database,
  config: ServerConfig,
): Promise<EffectivePolicy> {
  const [stored, readiness] = await Promise.all([loadStoredPolicy(db), loadReadiness(db, config)]);
  return computeEffective(stored.version, stored.desired, readiness, config);
}

export type PolicyChangeError =
  | "invalid_change"
  | "locked_key"
  | "not_implemented"
  | "no_change"
  | "last_customer_method"
  | "would_strand_accounts"
  | "stale_version";

export class PolicyChangeRejected extends Error {
  constructor(
    readonly code: PolicyChangeError,
    readonly keys: PolicyKey[] = [],
  ) {
    super(code);
    this.name = "PolicyChangeRejected";
  }
}

/** Validate a proposed change against locks and safety rules. */
export async function validatePolicyChange(
  db: D1Database,
  current: PolicyFlags,
  changes: Record<string, unknown>,
): Promise<PolicyFlags> {
  const next = { ...current };
  const changedKeys: PolicyKey[] = [];
  for (const [key, value] of Object.entries(changes)) {
    if (!(POLICY_KEYS as readonly string[]).includes(key) || typeof value !== "boolean") {
      throw new PolicyChangeRejected("invalid_change");
    }
    const k = key as PolicyKey;
    if (LOCKED_KEYS.has(k)) throw new PolicyChangeRejected("locked_key", [k]);
    if (value && !IMPLEMENTED[k]) throw new PolicyChangeRejected("not_implemented", [k]);
    if (next[k] !== value) changedKeys.push(k);
    next[k] = value;
  }
  if (changedKeys.length === 0) throw new PolicyChangeRejected("no_change");

  // Never remove the last customer sign-in path.
  if (!next.auth_email_password && !next.auth_google) {
    throw new PolicyChangeRejected("last_customer_method", ["auth_email_password", "auth_google"]);
  }
  // Do not strand existing customers whose only login method is being disabled.
  if (current.auth_email_password && !next.auth_email_password) {
    const stranded = await db
      .prepare(
        `SELECT count(*) AS n FROM account a
          WHERE a.provider_id = 'credential'
            AND NOT EXISTS (SELECT 1 FROM account o WHERE o.user_id = a.user_id AND o.provider_id <> 'credential')
            AND NOT EXISTS (SELECT 1 FROM role_memberships m WHERE m.user_id = a.user_id AND m.active = 1 AND m.role <> 'customer')`,
      )
      .first<{ n: number }>();
    if ((stranded?.n ?? 0) > 0)
      throw new PolicyChangeRejected("would_strand_accounts", ["auth_email_password"]);
  }
  if (current.auth_google && !next.auth_google) {
    const stranded = await db
      .prepare(
        `SELECT count(*) AS n FROM account a
          WHERE a.provider_id = 'google'
            AND NOT EXISTS (SELECT 1 FROM account o WHERE o.user_id = a.user_id AND o.provider_id = 'credential')`,
      )
      .first<{ n: number }>();
    if ((stranded?.n ?? 0) > 0)
      throw new PolicyChangeRejected("would_strand_accounts", ["auth_google"]);
  }
  return next;
}

/**
 * Versioned save: one guarded D1 batch updates the policy only if the version
 * still matches, writes the append-only audit row and the idempotency record.
 * Any failure rolls back all three.
 */
export async function savePolicy(
  db: D1Database,
  input: {
    expectedVersion: number;
    next: PolicyFlags;
    before: PolicyFlags;
    actorId: string;
    reason: string;
    requestId: string;
    idempotencyKey: string;
    now?: number;
  },
): Promise<number> {
  const now = input.now ?? Date.now();
  const newVersion = input.expectedVersion + 1;
  const batch = new GuardedBatch(db)
    .guarded(
      db
        .prepare(
          "UPDATE auth_policy SET flags_json = ?1, version = version + 1, updated_by = ?2, updated_at = ?3 WHERE id = 'singleton' AND version = ?4",
        )
        .bind(JSON.stringify(input.next), input.actorId, now, input.expectedVersion),
      "policy_version",
    )
    .add(
      db
        .prepare(
          "INSERT INTO auth_policy_audit (id, version, actor_id, reason, before_json, after_json, occurred_at, request_id) VALUES (?,?,?,?,?,?,?,?)",
        )
        .bind(
          crypto.randomUUID(),
          newVersion,
          input.actorId,
          input.reason,
          JSON.stringify(input.before),
          JSON.stringify(input.next),
          now,
          input.requestId,
        ),
    )
    .add(
      db
        .prepare(
          "INSERT INTO idempotency_keys (key, scope, result_ref, created_at, expires_at) VALUES (?, 'auth_policy.save', ?, ?, ?)",
        )
        .bind(input.idempotencyKey, String(newVersion), now, now + 24 * 3600_000),
    );
  try {
    await batch.run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new PolicyChangeRejected("stale_version");
    throw err;
  }
  return newVersion;
}

export async function findIdempotentResult(db: D1Database, key: string): Promise<number | null> {
  const row = await db
    .prepare(
      "SELECT result_ref FROM idempotency_keys WHERE key = ? AND scope = 'auth_policy.save' AND expires_at > ?",
    )
    .bind(key, Date.now())
    .first<{ result_ref: string }>();
  return row ? Number(row.result_ref) : null;
}

export async function listPolicyHistory(
  db: D1Database,
  opts: { beforeVersion?: number; limit: number },
) {
  const limit = Math.min(Math.max(opts.limit, 1), 50);
  const { results } = await db
    .prepare(
      `SELECT a.version, a.actor_id AS actorId, a.reason, a.before_json AS beforeJson, a.after_json AS afterJson,
              a.occurred_at AS occurredAt, a.request_id AS requestId
         FROM auth_policy_audit a
        WHERE (?1 IS NULL OR a.version < ?1)
        ORDER BY a.version DESC LIMIT ?2`,
    )
    .bind(opts.beforeVersion ?? null, limit + 1)
    .all<{
      version: number;
      actorId: string | null;
      reason: string;
      beforeJson: string;
      afterJson: string;
      occurredAt: number;
      requestId: string | null;
    }>();
  const page = results.slice(0, limit).map((r) => {
    const before = JSON.parse(r.beforeJson) as Record<string, boolean>;
    const after = JSON.parse(r.afterJson) as Record<string, boolean>;
    const changes = Object.keys(after)
      .filter((k) => before[k] !== after[k])
      .map((k) => ({ key: k, from: before[k] ?? null, to: after[k] }));
    return {
      version: r.version,
      actorId: r.actorId,
      reason: r.reason,
      occurredAt: r.occurredAt,
      requestId: r.requestId,
      changes,
    };
  });
  const nextCursor = results.length > limit ? page[page.length - 1]!.version : null;
  return { items: page, nextCursor };
}
