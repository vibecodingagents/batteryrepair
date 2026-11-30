import { GuardedBatch, GuardFailedError } from "../../lib/db/guarded-batch";
import type { Actor } from "./actor";
import { hasRecentMfa } from "./actor";

/**
 * Doc 29 first-owner setup and privileged invitations.
 *
 * A grant/invite is an AUTHORIZATION record bound to a verified email. It
 * never authenticates anyone: the target signs up through the normal Better
 * Auth flow (no role), proves email ownership, enrolls TOTP and verifies it in
 * the current session. Only then does one guarded D1 batch consume the
 * grant, activate the membership, (for the owner) write the immutable
 * environment initialization record, and audit — all or nothing.
 */
export type SetupFailure =
  | "not_signed_in"
  | "suspended"
  | "email_unverified"
  | "mfa_enrollment_required"
  | "recent_mfa_required"
  | "no_matching_grant"
  | "already_initialized";

export const OWNER_GRANT_TTL_MS = 72 * 3600_000;
export const INVITE_TTL_MS = 7 * 24 * 3600_000;

function readiness(actor: Actor | null): SetupFailure | null {
  if (!actor) return "not_signed_in";
  if (actor.profileStatus !== "active") return "suspended";
  if (!actor.emailVerified) return "email_unverified";
  if (!actor.twoFactorEnabled) return "mfa_enrollment_required";
  if (!hasRecentMfa(actor)) return "recent_mfa_required";
  return null;
}

async function verifiedEmailOf(db: D1Database, userId: string): Promise<string | null> {
  const row = await db
    .prepare(
      "SELECT lower(email) AS email FROM user WHERE id = ? AND email_verified = 1 AND two_factor_enabled = 1",
    )
    .bind(userId)
    .first<{ email: string }>();
  return row?.email ?? null;
}

/** Operator command: create a one-time owner grant (refuses after initialization). */
export async function createOwnerSetupGrant(
  db: D1Database,
  input: {
    email: string;
    environmentOrigin: string;
    createdByRef: string;
    ttlMs?: number;
    now?: number;
  },
): Promise<{ id: string } | { error: "already_initialized" | "pending_grant_exists" }> {
  const now = input.now ?? Date.now();
  const id = crypto.randomUUID();
  const res = await db
    .prepare(
      `INSERT INTO owner_setup_grants (id, target_email, environment_origin, purpose, status, expires_at, created_at, created_by_ref)
       SELECT ?1, ?2, ?3, 'first_owner', 'pending', ?4, ?5, ?6
        WHERE NOT EXISTS (SELECT 1 FROM environment_initialization)
          AND NOT EXISTS (SELECT 1 FROM owner_setup_grants WHERE status = 'pending' AND expires_at > ?5)`,
    )
    .bind(
      id,
      input.email.trim().toLowerCase(),
      input.environmentOrigin,
      now + (input.ttlMs ?? OWNER_GRANT_TTL_MS),
      now,
      input.createdByRef,
    )
    .run();
  if (res.meta.changes === 1) return { id };
  const init = await db.prepare("SELECT 1 FROM environment_initialization").first();
  return { error: init ? "already_initialized" : "pending_grant_exists" };
}

export async function completeOwnerSetup(
  db: D1Database,
  actor: Actor | null,
  ctx: { environmentOrigin: string; requestId: string; now?: number },
): Promise<{ ok: true } | { ok: false; reason: SetupFailure }> {
  const notReady = readiness(actor);
  if (notReady) return { ok: false, reason: notReady };
  const now = ctx.now ?? Date.now();
  const email = await verifiedEmailOf(db, actor!.userId);
  if (!email) return { ok: false, reason: "email_unverified" };
  if (await db.prepare("SELECT 1 FROM environment_initialization").first())
    return { ok: false, reason: "already_initialized" };
  const grant = await db
    .prepare(
      "SELECT id FROM owner_setup_grants WHERE target_email = ? AND environment_origin = ? AND status = 'pending' AND expires_at > ? LIMIT 1",
    )
    .bind(email, ctx.environmentOrigin, now)
    .first<{ id: string }>();
  if (!grant) return { ok: false, reason: "no_matching_grant" };

  const batch = new GuardedBatch(db)
    .guarded(
      db
        .prepare(
          `UPDATE owner_setup_grants SET status = 'consumed', consumed_at = ?1, consumed_user_id = ?2
            WHERE id = ?3 AND status = 'pending' AND expires_at > ?1 AND target_email = ?4 AND environment_origin = ?5
              AND NOT EXISTS (SELECT 1 FROM environment_initialization)`,
        )
        .bind(now, actor!.userId, grant.id, email, ctx.environmentOrigin),
      "owner_grant",
    )
    .add(
      db
        .prepare(
          "INSERT INTO role_memberships (id, user_id, role, branch_scope, branch_id, active, granted_by, created_at, updated_at) VALUES (?, ?, 'super_admin', '', NULL, 1, ?, ?, ?)",
        )
        .bind(crypto.randomUUID(), actor!.userId, `owner_setup:${grant.id}`, now, now),
    )
    .add(
      db
        .prepare(
          "INSERT INTO environment_initialization (id, owner_user_id, grant_id, completed_at) VALUES ('singleton', ?, ?, ?)",
        )
        .bind(actor!.userId, grant.id, now),
    )
    .add(
      db
        .prepare(
          "INSERT INTO audit_events (id, actor_id, action, resource_type, resource_id, request_id, outcome, metadata, occurred_at) VALUES (?, ?, 'owner_setup.completed', 'environment', 'singleton', ?, 'success', ?, ?)",
        )
        .bind(
          crypto.randomUUID(),
          actor!.userId,
          ctx.requestId,
          JSON.stringify({ grantId: grant.id }),
          now,
        ),
    );
  try {
    await batch.run();
    return { ok: true };
  } catch (err) {
    if (err instanceof GuardFailedError) return { ok: false, reason: "already_initialized" };
    if (err instanceof Error && /UNIQUE|PRIMARY KEY/i.test(err.message))
      return { ok: false, reason: "already_initialized" };
    throw err;
  }
}

export interface InviteInput {
  email: string;
  role: "admin" | "staff" | "technician";
  branchId: string | null;
}

export async function createPrivilegedInvite(
  db: D1Database,
  inviter: Actor,
  input: InviteInput,
  ctx: { requestId: string; now?: number },
): Promise<{ id: string; expiresAt: number } | { error: "duplicate_pending" | "invalid_branch" }> {
  const now = ctx.now ?? Date.now();
  const id = crypto.randomUUID();
  const email = input.email.trim().toLowerCase();
  if (input.branchId) {
    const branch = await db
      .prepare("SELECT 1 FROM branches WHERE id = ?")
      .bind(input.branchId)
      .first();
    if (!branch) return { error: "invalid_branch" };
  }
  const expiresAt = now + INVITE_TTL_MS;
  try {
    await db.batch([
      // Expire stale pending invites first so the partial unique index only
      // blocks genuinely live duplicates.
      db
        .prepare(
          "UPDATE privileged_invites SET status = 'expired' WHERE email = ? AND status = 'pending' AND expires_at <= ?",
        )
        .bind(email, now),
      db
        .prepare(
          "INSERT INTO privileged_invites (id, email, role, branch_scope, branch_id, status, invited_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)",
        )
        .bind(
          id,
          email,
          input.role,
          input.branchId ?? "",
          input.branchId,
          inviter.userId,
          expiresAt,
          now,
        ),
      db
        .prepare(
          "INSERT INTO audit_events (id, actor_id, action, resource_type, resource_id, request_id, outcome, metadata, occurred_at) VALUES (?, ?, 'invite.created', 'privileged_invite', ?, ?, 'success', ?, ?)",
        )
        .bind(
          crypto.randomUUID(),
          inviter.userId,
          id,
          ctx.requestId,
          JSON.stringify({ role: input.role, branchScoped: !!input.branchId }),
          now,
        ),
    ]);
  } catch (err) {
    if (err instanceof Error && /UNIQUE/i.test(err.message)) return { error: "duplicate_pending" };
    throw err;
  }
  return { id, expiresAt };
}

export async function listPendingForActor(
  db: D1Database,
  actor: Actor | null,
  environmentOrigin: string,
  now = Date.now(),
) {
  if (!actor || !actor.emailVerified)
    return { ownerGrant: false, invites: [] as { id: string; role: string; expiresAt: number }[] };
  const email = await db
    .prepare("SELECT lower(email) AS email FROM user WHERE id = ?")
    .bind(actor.userId)
    .first<{ email: string }>();
  if (!email) return { ownerGrant: false, invites: [] };
  const [owner, invites] = await db.batch([
    db
      .prepare(
        "SELECT 1 AS ok FROM owner_setup_grants WHERE target_email = ? AND environment_origin = ? AND status = 'pending' AND expires_at > ? AND NOT EXISTS (SELECT 1 FROM environment_initialization)",
      )
      .bind(email.email, environmentOrigin, now),
    db
      .prepare(
        "SELECT id, role, expires_at AS expiresAt FROM privileged_invites WHERE email = ? AND status = 'pending' AND expires_at > ? ORDER BY created_at",
      )
      .bind(email.email, now),
  ]);
  return {
    ownerGrant: (owner?.results.length ?? 0) > 0,
    invites: (invites?.results ?? []) as { id: string; role: string; expiresAt: number }[],
  };
}

export async function acceptPrivilegedInvite(
  db: D1Database,
  actor: Actor | null,
  inviteId: string,
  ctx: { requestId: string; now?: number },
): Promise<{ ok: true } | { ok: false; reason: SetupFailure }> {
  const notReady = readiness(actor);
  if (notReady) return { ok: false, reason: notReady };
  const now = ctx.now ?? Date.now();
  const email = await verifiedEmailOf(db, actor!.userId);
  if (!email) return { ok: false, reason: "email_unverified" };
  const invite = await db
    .prepare(
      "SELECT role, branch_scope, branch_id FROM privileged_invites WHERE id = ? AND email = ? AND status = 'pending' AND expires_at > ?",
    )
    .bind(inviteId, email, now)
    .first<{ role: string; branch_scope: string; branch_id: string | null }>();
  if (!invite) return { ok: false, reason: "no_matching_grant" };
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare(
            "UPDATE privileged_invites SET status = 'consumed', consumed_at = ?1, consumed_user_id = ?2 WHERE id = ?3 AND email = ?4 AND status = 'pending' AND expires_at > ?1",
          )
          .bind(now, actor!.userId, inviteId, email),
        "invite",
      )
      .add(
        db
          .prepare(
            `INSERT INTO role_memberships (id, user_id, role, branch_scope, branch_id, active, granted_by, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?7, ?7)
             ON CONFLICT(user_id, role, branch_scope) DO UPDATE SET active = 1, granted_by = excluded.granted_by, updated_at = excluded.updated_at`,
          )
          .bind(
            crypto.randomUUID(),
            actor!.userId,
            invite.role,
            invite.branch_scope,
            invite.branch_id,
            `invite:${inviteId}`,
            now,
          ),
      )
      .add(
        db
          .prepare(
            "INSERT INTO audit_events (id, actor_id, action, resource_type, resource_id, request_id, outcome, metadata, occurred_at) VALUES (?, ?, 'invite.accepted', 'privileged_invite', ?, ?, 'success', NULL, ?)",
          )
          .bind(crypto.randomUUID(), actor!.userId, inviteId, ctx.requestId, now),
      )
      .run();
    return { ok: true };
  } catch (err) {
    if (err instanceof GuardFailedError) return { ok: false, reason: "no_matching_grant" };
    throw err;
  }
}

export async function revokePrivilegedInvite(
  db: D1Database,
  actor: Actor,
  inviteId: string,
  ctx: { requestId: string; now?: number },
) {
  const now = ctx.now ?? Date.now();
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare(
            "UPDATE privileged_invites SET status = 'revoked' WHERE id = ? AND status = 'pending'",
          )
          .bind(inviteId),
      )
      .add(
        db
          .prepare(
            "INSERT INTO audit_events (id, actor_id, action, resource_type, resource_id, request_id, outcome, metadata, occurred_at) VALUES (?, ?, 'invite.revoked', 'privileged_invite', ?, ?, 'success', NULL, ?)",
          )
          .bind(crypto.randomUUID(), actor.userId, inviteId, ctx.requestId, now),
      )
      .run();
    return true;
  } catch (err) {
    if (err instanceof GuardFailedError) return false;
    throw err;
  }
}
