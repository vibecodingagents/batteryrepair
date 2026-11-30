import type { Actor, Membership } from "./actor";
import type { Role } from "../../db/schema";

/**
 * Resolve the actor for an authenticated session using current D1 state:
 * profile status, active memberships and per-session MFA assurance.
 */
export async function resolveActor(
  db: D1Database,
  session: { sessionId: string; userId: string; emailVerified: boolean; twoFactorEnabled: boolean },
): Promise<Actor> {
  const [profileRes, membershipRes, assuranceRes] = await db.batch([
    db.prepare("SELECT status FROM profiles WHERE id = ?").bind(session.userId),
    db
      .prepare(
        "SELECT role, branch_id FROM role_memberships WHERE user_id = ? AND active = 1 ORDER BY role",
      )
      .bind(session.userId),
    db
      .prepare(
        "SELECT verified_at FROM session_assurance WHERE session_id = ? AND user_id = ? AND method = 'totp'",
      )
      .bind(session.sessionId, session.userId),
  ]);
  const profile = profileRes?.results[0] as { status: Actor["profileStatus"] } | undefined;
  const memberships = (
    (membershipRes?.results ?? []) as { role: Role; branch_id: string | null }[]
  ).map((r): Membership => ({ role: r.role, branchId: r.branch_id }));
  return {
    userId: session.userId,
    sessionId: session.sessionId,
    emailVerified: session.emailVerified,
    twoFactorEnabled: session.twoFactorEnabled,
    profileStatus: profile?.status ?? "missing",
    memberships,
    mfaAssured: (assuranceRes?.results.length ?? 0) > 0,
    mfaVerifiedAt:
      (assuranceRes?.results[0] as { verified_at: number } | undefined)?.verified_at ?? null,
  };
}

/** Customer-safe projection of the caller's own profile. */
export async function getOwnProfile(db: D1Database, actor: Actor) {
  return db
    .prepare(
      "SELECT p.display_name AS displayName, p.status AS status, u.email_verified AS emailVerified FROM profiles p JOIN user u ON u.id = p.id WHERE p.id = ?",
    )
    .bind(actor.userId)
    .first<{ displayName: string | null; status: string; emailVerified: number }>();
}

/** Ensure a profile row exists for a newly signed-up user (no roles granted). */
export async function ensureCustomerProfile(db: D1Database, userId: string, now = Date.now()) {
  await db
    .prepare(
      "INSERT INTO profiles (id, display_name, status, is_demo, created_at, updated_at) VALUES (?, NULL, 'active', 0, ?, ?) ON CONFLICT(id) DO NOTHING",
    )
    .bind(userId, now, now)
    .run();
}
