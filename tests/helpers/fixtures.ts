import { env } from "cloudflare:test";
import type { Actor } from "../../src/domains/identity/actor";
import type { Role } from "../../src/db/schema";

export async function insertUser(key: string, opts: { status?: string } = {}) {
  const id = crypto.randomUUID();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO user (id,name,email,email_verified,created_at,updated_at) VALUES (?,?,?,1,?,?)",
    ).bind(id, `Synthetic ${key}`, `${key}-${id.slice(0, 6)}@example.test`, now, now),
    env.DB.prepare(
      "INSERT INTO profiles (id,display_name,status,is_demo,created_at,updated_at) VALUES (?,NULL,?,1,?,?)",
    ).bind(id, opts.status ?? "active", now, now),
  ]);
  return id;
}

export function actor(userId: string, opts: Partial<Actor> & { roles?: Role[] } = {}): Actor {
  return {
    userId,
    sessionId: crypto.randomUUID(),
    emailVerified: true,
    twoFactorEnabled: opts.twoFactorEnabled ?? false,
    mfaAssured: opts.mfaAssured ?? false,
    mfaVerifiedAt: opts.mfaVerifiedAt ?? (opts.mfaAssured ? Date.now() : null),
    profileStatus: opts.profileStatus ?? "active",
    memberships: (opts.roles ?? []).map((role) => ({ role, branchId: null })),
  };
}
